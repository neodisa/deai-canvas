import assert from "node:assert/strict";
import test from "node:test";
import { batchOf, createUndoStack, UNDO_MAX } from "../app/flow-undo.js";

const E = (id) => ({ type: "edit", editId: id, intent: {}, ids: {} });

test("стек: push очищує redo; undo→redo→undo; межа 50; зміна scope очищує обидва", () => {
  const s = createUndoStack();
  s.push(E("a")); s.push(E("b"));
  assert.equal(s.peekUndo().editId, "b");
  s.moveToRedo(); assert.deepEqual([s.peekUndo().editId, s.peekRedo().editId], ["a", "b"]);
  s.push(E("c")); assert.equal(s.peekRedo(), null, "нова правка скидає redo");
  for (let i = 0; i < 60; i++) s.push(E("x" + i));
  assert.equal(UNDO_MAX, 50);
  assert.equal(s.size().undo, 50);
  assert.equal(s.peekUndo().editId, "x59");
  s.setScope("it1|f"); s.push(E("d")); s.setScope("it1|f");
  assert.equal(s.peekUndo().editId, "d", "той самий scope — нічого не чіпає");
  s.setScope("it1|g"); assert.deepEqual(s.size(), { undo: 0, redo: 0 });
});

test("стек: три типи записів (edit/layout/delete-draft) живуть разом, LIFO; невідомий тип — кидає", () => {
  const s = createUndoStack();
  s.push({ type: "edit", editId: "a", intent: {}, ids: {} });
  s.push({ type: "layout", intent: { op: "node-layout" }, inverse: { op: "node-layout" } });
  s.push({ type: "delete-draft", intent: { op: "remove-node" }, record: { id: "fe_x", n: 1 }, removed: {} });
  const seen = []; for (let k = 0; k < 3; k++) { seen.push(s.peekUndo().type); s.moveToRedo(); }
  assert.deepEqual(seen, ["delete-draft", "layout", "edit"]);
  assert.throws(() => s.push({ type: "teleport" }));
  assert.throws(() => s.push({ editId: "a" }), "запис без type");
  assert.throws(() => s.push(null));
  assert.throws(() => s.push("edit"));
  assert.deepEqual(s.size(), { undo: 0, redo: 3 }, "відмовлений push нічого не змінив");
});

test("moveToUndo: без аргументу повертає той самий запис, із replacement — оновлений (redo дає новий editId); replacement невідомого типу кидає й не губить запис; порожній redo → null", () => {
  const s = createUndoStack();
  assert.deepEqual([s.moveToUndo(), s.moveToRedo(), s.dropUndo()], [null, null, null]);
  s.push(E("a")); s.push(E("b"));
  s.moveToRedo(); s.moveToRedo();
  assert.equal(s.moveToUndo().editId, "a", "redo — LIFO: першим повертається те, що скасовано останнім");
  assert.equal(s.moveToUndo(E("b2")).editId, "b2");
  assert.deepEqual([s.peekUndo().editId, s.size()], ["b2", { undo: 2, redo: 0 }]);
  s.moveToRedo();
  assert.throws(() => s.moveToUndo({ type: "nope" }));
  assert.equal(s.peekRedo().editId, "b2", "запис не загубився");
});

test("dropUndo знімає вершину без redo; clearRedo чистить лише redo; clear — обидва; межа діє й при moveToUndo", () => {
  const s = createUndoStack();
  s.push(E("a")); s.push(E("b")); s.moveToRedo();
  assert.equal(s.dropUndo().editId, "a");
  assert.deepEqual(s.size(), { undo: 0, redo: 1 });
  s.clearRedo(); assert.deepEqual(s.size(), { undo: 0, redo: 0 });
  s.push(E("c")); s.moveToRedo(); s.push(E("d")); s.clear(); assert.deepEqual(s.size(), { undo: 0, redo: 0 });
  for (let i = 0; i < UNDO_MAX; i++) s.push(E("y" + i));
  s.moveToRedo(); s.push(E("z")); s.moveToRedo();
  s.moveToUndo(); for (let i = 0; i < 5; i++) s.push(E("w" + i));
  assert.ok(s.size().undo <= UNDO_MAX);
});

test("depthOf: 1-based від вершини, розкладка й видалення чернетки рахуються, відсутнього — 0; redo не рахується", () => {
  const s = createUndoStack();
  s.push(E("e1"));
  s.push({ type: "layout", intent: {}, inverse: {} });
  s.push({ type: "delete-draft", intent: {}, record: { id: "fe_x" }, removed: {} });
  s.push(E("e2"));
  assert.equal(s.depthOf("e2"), 1);
  assert.equal(s.depthOf("e1"), 4, "шар і видалення чернетки між ними рахуються");
  assert.equal(s.depthOf("nope"), 0);
  assert.equal(s.depthOf(undefined), 0);
  assert.equal(s.depthOf("fe_x"), 0, "id запису видаленої чернетки — не editId");
  s.moveToRedo();
  assert.equal(s.depthOf("e2"), 0, "скасована (у redo) — глибини в undo нема");
  assert.equal(s.depthOf("e1"), 3);
});

/* ── flow-2g Г3: група як ОДИН запис стека ── */
test("Г3: batch — лише з ≥ 2 записів edit/delete-draft; batchOf з одного — сам запис; вкладена група й розкладка в групі — кидає", () => {
  const s = createUndoStack(), D = { type: "delete-draft", intent: { op: "remove-node" }, record: { id: "fe_x", n: 1 }, removed: {} };
  assert.throws(() => s.push({ type: "batch", entries: [E("a")] }), /batch/);
  assert.throws(() => s.push({ type: "batch", entries: [E("a"), { type: "layout", intent: {}, inverse: {} }] }), /batch/);
  assert.throws(() => s.push({ type: "batch", entries: [E("a"), { type: "batch", entries: [E("b"), E("c")] }] }), /batch/);
  assert.throws(() => s.push({ type: "batch" }), /batch/);
  assert.deepEqual(batchOf([E("a")]), E("a"));
  s.push(batchOf([E("a"), D]));
  assert.deepEqual(s.peekUndo(), { type: "batch", entries: [E("a"), D] });
  assert.equal(s.size().undo, 1, "група — один запис");
  assert.equal(s.depthOf("a"), 0, "член групи не вершина: ↶ картки знімає лише свій запис (dropEdit)");
});
test("Г3: moveToRedo(заміна) кладе в redo заміну; replaceUndo міняє вершину, не чіпаючи redo; відмовлена заміна не губить вершину", () => {
  const s = createUndoStack();
  s.push(E("a")); s.push(E("b"));
  assert.deepEqual(s.moveToRedo(E("y")), E("y"));
  assert.deepEqual([s.peekUndo().editId, s.peekRedo().editId], ["a", "y"]);
  assert.deepEqual(s.replaceUndo(E("z")), E("z"));
  assert.deepEqual([s.peekUndo().editId, s.peekRedo().editId], ["z", "y"], "redo не чіпано");
  assert.throws(() => s.moveToRedo({ type: "teleport" }));
  assert.throws(() => s.replaceUndo({ type: "teleport" }));
  assert.equal(s.peekUndo().editId, "z");
  assert.equal(s.moveToRedo().editId, "z", "без аргументу — як було");
  assert.equal(s.replaceUndo(E("q")), null, "порожній undo — нічого");
});
