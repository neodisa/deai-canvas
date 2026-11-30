// flow-2g Г3 Т-Г3.1: чиста модель вибору полотна «Флоу» (DГ6).
import test from "node:test";
import assert from "node:assert/strict";
import { addsToSel, groupBox, marqueeSel, normRect, pointerOf, rectsHit, removeOrder, selHas, selKey, selNorm, selOne, selSame, selToggle, spaceKey } from "../app/flow-select.js";

const N = (id) => ({ type: "node", id }), E = (id) => ({ type: "edge", id });

test("selNorm: лише справжні елементи, без дублів, порядок першого приходу; вхід не чіпаємо", () => {
  const src = [N("a"), E(2), N("a"), { type: "node", id: "" }, { type: "edge", id: -1 }, { type: "edge", id: 1.5 }, null, "a", { type: "x", id: "a" }, N("b#s1")];
  assert.deepEqual(selNorm(src), [N("a"), E(2), N("b#s1")]);
  assert.equal(src.length, 10);
  assert.deepEqual(selNorm(null), []);
  assert.equal(selKey(N("a")) === selKey(E(0)), false);
  assert.notEqual(selKey(N("1")), selKey(E(1)), "вузол «1» і ребро 1 — різні елементи");
});
test("selToggle: Shift+клік додає в кінець, повторний — знімає; ребро й вузол з тим самим id не плутаються", () => {
  let s = selToggle([], N("a"));
  s = selToggle(s, E(0));
  s = selToggle(s, N("b"));
  assert.deepEqual(s, [N("a"), E(0), N("b")]);
  s = selToggle(s, N("a"));
  assert.deepEqual(s, [E(0), N("b")]);
  assert.deepEqual(selToggle(s, null), s, "не елемент — нічого");
  assert.equal(selHas(s, E(0)), true); assert.equal(selHas(s, N("0")), false);
});
test("selSame / selOne: порядок не важить; одиночний — елемент, група й порожньо — null", () => {
  assert.equal(selSame([N("a"), E(1)], [E(1), N("a")]), true);
  assert.equal(selSame([N("a")], [N("a"), N("b")]), false);
  assert.deepEqual(selOne([N("a")]), N("a"));
  assert.equal(selOne([N("a"), N("b")]), null);
  assert.equal(selOne([]), null);
});
test("normRect і rectsHit: будь-який напрямок тягнення; дотик краєм — перетин", () => {
  assert.deepEqual(normRect({ x: 50, y: 10 }, { x: 5, y: 40 }), { x0: 5, y0: 10, x1: 50, y1: 40 });
  const r = { x0: 0, y0: 0, x1: 10, y1: 10 };
  assert.equal(rectsHit(r, { x0: 10, y0: 10, x1: 20, y1: 20 }), true, "дотик кутом");
  assert.equal(rectsHit(r, { x0: 11, y0: 0, x1: 20, y1: 10 }), false);
  assert.equal(rectsHit(r, { x0: 2, y0: 2, x1: 3, y1: 3 }), true, "усередині");
});
test("marqueeSel: без Shift — лише влучені вузли; з Shift — база плюс влучені (знятих рамка не знімає, ребра бази лишаються)", () => {
  const boxes = [{ id: "a", x0: 0, y0: 0, x1: 10, y1: 10 }, { id: "b", x0: 20, y0: 0, x1: 30, y1: 10 }, { id: "c", x0: 60, y0: 0, x1: 70, y1: 10 }];
  const rect = { x0: 5, y0: 5, x1: 25, y1: 25 };
  assert.deepEqual(marqueeSel([N("c"), E(3)], rect, boxes, false), [N("a"), N("b")]);
  assert.deepEqual(marqueeSel([N("c"), E(3)], rect, boxes, true), [N("c"), E(3), N("a"), N("b")]);
  assert.deepEqual(marqueeSel([N("a")], rect, boxes, true), [N("a"), N("b")], "без дублів");
  assert.deepEqual(marqueeSel([], { x0: 40, y0: 0, x1: 50, y1: 10 }, boxes, false), []);
});
test("groupBox: обгортка прямокутників; порожньо — null", () => {
  assert.deepEqual(groupBox([{ x0: 5, y0: 8, x1: 10, y1: 20 }, { x0: -3, y0: 9, x1: 7, y1: 30 }]), { x0: -3, y0: 8, x1: 10, y1: 30 });
  assert.equal(groupBox([]), null);
  assert.equal(groupBox(null), null);
});
test("pointerOf: V → select, H → hand, S/D/A → pan; без правки (читання, замок) — завжди pan", () => {
  assert.equal(pointerOf("select", true), "select");
  assert.equal(pointerOf("hand", true), "hand");
  for (const t of ["screen", "decision", "transition", "щось"]) assert.equal(pointerOf(t, true), "pan", t);
  for (const t of ["select", "hand", "screen"]) assert.equal(pointerOf(t, false), "pan", `${t} без правки`);
});
test("spaceKey і addsToSel: пробіл (code чи key) без ⌘/ctrl/alt і не під IME; Shift — додати до вибору", () => {
  assert.equal(spaceKey({ code: "Space", key: " " }), true);
  assert.equal(spaceKey({ key: " " }), true, "без code");
  assert.equal(spaceKey({ code: "Space", key: " ", shiftKey: true }), true, "Shift не заважає");
  for (const m of ["metaKey", "ctrlKey", "altKey", "isComposing"]) assert.equal(spaceKey({ code: "Space", key: " ", [m]: true }), false, m);
  assert.equal(spaceKey({ code: "Space", key: " ", keyCode: 229 }), false);
  assert.equal(spaceKey({ code: "KeyH", key: "h" }), false);
  assert.equal(spaceKey(null), false);
  assert.equal(addsToSel({ shiftKey: true }), true);
  assert.equal(addsToSel({ shiftKey: false }), false);
  assert.equal(addsToSel(null), false);
});
test("removeOrder: ребра → стани → вузли, усередині — порядок вибору; дублі й сміття геть", () => {
  const got = removeOrder([N("a"), E(4), N("b#s1"), N("c"), E(1), N("a")]);
  assert.deepEqual(got, [E(4), E(1), N("b#s1"), N("a"), N("c")]);
});
