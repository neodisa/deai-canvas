import assert from "node:assert/strict";
import test from "node:test";
import { inZone, pickerItems, portPoints, portsOwner, snapSide } from "../app/flow-edit-geom.js";

test("inZone: 44 px навколо — всередині, 45 — ні; кут рахується по обох осях", () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };
  assert.equal(inZone(r, { x: 56, y: 150 }), true);
  assert.equal(inZone(r, { x: 55, y: 150 }), false);
  assert.equal(inZone(r, { x: 56, y: 56 }), true);
  assert.equal(inZone(r, { x: 55, y: 55 }), false);
  assert.equal(inZone(r, { x: 344, y: 244 }), true, "протилежний кут — теж 44");
  assert.equal(inZone(r, { x: 345, y: 244 }), false);
  assert.equal(inZone(r, { x: 344, y: 245 }), false);
});
test("portPoints: 22 px зовні; Фініш без портів; Старт лише R і B; нижній — під анатомією; рішення має чотири; надмалий вузол — без портів", () => {
  const r = { x: 0, y: 0, w: 100, h: 100 };
  assert.deepEqual(portPoints(r, "end", 100), []);
  assert.deepEqual(portPoints(r, "start", 100).map((p) => p.side).sort(), ["B", "R"]);
  const sc = Object.fromEntries(portPoints(r, "screen", 100).map((p) => [p.side, [p.x, p.y]]));
  assert.deepEqual(sc, { R: [122, 50], L: [-22, 50], B: [50, 122], T: [50, -22] }, "22 px ЗОВНІ від кожної сторони");
  assert.equal(portPoints(r, "screen", 180).find((p) => p.side === "B").y, 202, "нижній — 22 px під анатомією (180 + 22)");
  assert.equal(portPoints(r, "screen", 50).find((p) => p.side === "B").y, 122, "анатомія вища за кадр не буває нижчою — лишаємось під кадром");
  assert.equal(portPoints(r, "decision", 100).length, 4);
  assert.deepEqual(portPoints({ x: 0, y: 0, w: 100, h: 17 }, "screen", 17), [], "min(w, h) < 18 — порти не малюємо");
  assert.deepEqual(portPoints({ x: 0, y: 0, w: 17, h: 100 }, "screen", 100), [], "вузький так само");
  assert.equal(portPoints({ x: 0, y: 0, w: 100, h: 18 }, "screen", 18).length, 4, "рівно 18 — малюємо");
});
test("portsOwner: вибраний вузол має пріоритет над наведеним; під час протягування — нікого", () => {
  assert.equal(portsOwner({ selected: "a", hovered: "b", dragging: false }), "a");
  assert.equal(portsOwner({ selected: null, hovered: "b", dragging: false }), "b");
  assert.equal(portsOwner({ selected: "a", hovered: "b", dragging: true }), null);
  assert.equal(portsOwner({ selected: null, hovered: null, dragging: false }), null);
});
test("snapSide (дослівно за прототипом): ≤10 px до середини — вона (включно); зовнішня половина — домінантна вісь; ядро — сторона до джерела", () => {
  const r = { x: 0, y: 0, w: 200, h: 100 };                                     // центр (100, 50)
  assert.equal(snapSide(r, { x: 105, y: 0 }, { x: -50, y: -50 }), "T");        // 5 px від середини верхньої
  assert.equal(snapSide(r, { x: -30, y: 20 }, { x: -50, y: -50 }), "L", "назовні ліворуч: |ox|=1.3 ≥ |oy|=0.6");
  assert.equal(snapSide(r, { x: 190, y: 50 }, { x: -50, y: -50 }), "R", "рівно 10 px від середини правої — ВКЛЮЧНО");
  assert.equal(snapSide(r, { x: 189, y: 50 }, { x: -50, y: -50 }), "R", "11 px — вже не «середина», але зовнішня половина (ox=0.89) дає ту саму R");
  assert.equal(snapSide(r, { x: 100, y: 98 }, { x: -50, y: -50 }), "B");
  assert.equal(snapSide(r, { x: 30, y: 5 }, { x: -50, y: 40 }), "T", "зовнішня половина: |oy|=0.9 > |ox|=0.7 — T, хоч джерело ліворуч (внутрішнє правило тут не діє)");
  assert.equal(snapSide(r, { x: 150, y: 50 }, { x: 150, y: -50 }), "R", "ox рівно 0.5 — вже зовнішня половина");
  assert.equal(snapSide(r, { x: 149, y: 50 }, { x: 150, y: -50 }), "T", "ox 0.49 — ядро: сторона до джерела (джерело зверху)");
  assert.equal(snapSide(r, { x: 60, y: 40 }, { x: -50, y: 40 }), "L", "ядро, джерело зліва");
  assert.equal(snapSide(r, { x: 60, y: 40 }, { x: 60, y: -50 }), "T", "ядро, джерело зверху (|dx|·h=4000 < |dy|·w=20000)");
  assert.equal(snapSide(r, { x: 60, y: 60 }, { x: 60, y: 200 }), "B", "ядро, джерело знизу");
  assert.equal(snapSide(r, { x: 60, y: 60 }, { x: 400, y: 60 }), "R", "ядро, джерело справа");
});
test("snapSide: рівність відстаней до двох середин — виграє пізніша в порядку R, L, B, T (тут B пізніша за R)", () => {
  /* Квадрат 20×20: середини R=(20,10), B=(10,20). Точка (15,15) — рівновіддалена (hypot(5,5)) від обох і від L/T теж 10+: ≤ mid. */
  const r = { x: 0, y: 0, w: 20, h: 20 };
  assert.equal(snapSide(r, { x: 15, y: 15 }, { x: 15, y: -100 }), "B");
});
test("snapSide: рівно 10 px до середини — «середина» (≤, включно), навіть коли точка в ядрі; 11 px — вже ядро й сторона до джерела", () => {
  /* Квадрат 20×20: центр (10, 10) рівновіддалений (10) від усіх чотирьох середин — «≤ 10» віддає останню в порядку (T),
     а при «< 10» центр став би ядром і дав би сторону до джерела (R). */
  const r = { x: 0, y: 0, w: 20, h: 20 };
  assert.equal(snapSide(r, { x: 10, y: 10 }, { x: 100, y: 10 }), "T");
  assert.equal(snapSide(r, { x: 10, y: 10 }, { x: 100, y: 10 }, 9), "R", "mid = 9 → центр уже не «середина»: ядро, джерело справа");
});
test("pickerItems: порожній запит — сторінки й стани та «Нове рішення» останнім; «emp» збігається лише зі станом; без збігу — лише новий екран і рішення", () => {
  const pages = [{ id: "home", name: "Home", kind: "page" }, { id: "home-empty", name: "Home empty", kind: "state" }];
  assert.deepEqual(pickerItems(pages, ""), [{ kind: "page", id: "home", name: "Home" }, { kind: "state", id: "home-empty", name: "Home empty" }, { kind: "decision", name: "" }]);
  assert.deepEqual(pickerItems(pages, "emp"), [{ kind: "state", id: "home-empty", name: "Home empty" }, { kind: "new", name: "emp" }, { kind: "decision", name: "" }]);
  assert.deepEqual(pickerItems(pages, "zzz").map((i) => i.kind), ["new", "decision"]);
  assert.deepEqual(pickerItems(pages, "HOME").map((i) => i.id), ["home", "home-empty", undefined, undefined], "регістр не важить");
  assert.equal(pickerItems(pages, "  ").length, 3, "пробіли — порожній запит");
});
