// flow-2g Г1 Т-Г1.7: модель контекстного меню полотна «Флоу».
import test from "node:test";
import assert from "node:assert/strict";
import { flowCtxItems } from "../app/flow-ctx.js";

const t = (k) => ({ fgCtxUndo: "Скасувати", fgCtxRedo: "Повторити", fgCtxRemoveSel: "Прибрати вибране" })[k];
test("Mac: ⌘Z / ⇧⌘Z; недоступні — disabled, але ПРИСУТНІ (меню не порожнє)", () => {
  const it = flowCtxItems({ canUndo: true, canRedo: false, mac: true, t });
  assert.deepEqual(it.map((x) => x.id), ["undo", "redo"]);
  assert.equal(it[0].label, "Скасувати"); assert.equal(it[0].kbd, "⌘Z"); assert.equal(it[0].disabled, false);
  assert.equal(it[1].kbd, "⇧⌘Z"); assert.equal(it[1].disabled, true);
});
test("нема що скасовувати й повторювати — обидва на місці й disabled", () => {
  const it = flowCtxItems({ mac: true, t });
  assert.equal(it.length, 2); assert.ok(it.every((x) => x.disabled));
});
test("не-Mac: Ctrl+Z / Ctrl+Shift+Z", () => {
  const it = flowCtxItems({ canUndo: true, canRedo: true, mac: false, t });
  assert.equal(it[0].kbd, "Ctrl+Z"); assert.equal(it[1].kbd, "Ctrl+Shift+Z");
});
test("замкнене полотно (іде прохід) — обидва disabled", () => {
  assert.ok(flowCtxItems({ canUndo: true, canRedo: true, mac: true, locked: true, t }).every((x) => x.disabled));
});

test("Г3: «Прибрати вибране» — лише коли у вибраному є що прибрати; під проходом — disabled; підказка ⌫", () => {
  assert.deepEqual(flowCtxItems({ mac: true, t }).map((x) => x.id), ["undo", "redo"]);
  assert.deepEqual(flowCtxItems({ removable: 0, mac: true, t }).map((x) => x.id), ["undo", "redo"]);
  const it = flowCtxItems({ removable: 3, mac: true, t });
  assert.deepEqual(it.map((x) => x.id), ["undo", "redo", "remove-sel"]);
  assert.deepEqual([it[2].label, it[2].kbd, it[2].disabled], ["Прибрати вибране", "⌫", false]);
  assert.equal(flowCtxItems({ removable: 3, locked: true, mac: true, t })[2].disabled, true);
});
