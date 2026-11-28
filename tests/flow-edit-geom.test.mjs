import assert from "node:assert/strict";
import test from "node:test";
import { CELL_MAX, clampCell, connectIntent, dropCellPlan, inZone, pickerIntent, pickerItems, portPoints, portsOwner, redirectIntent, sidePoint, snapSide, targetOk, tmpPath } from "../app/flow-edit-geom.js";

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

/* ── Т-Б11: протягування стрілок ── */
const R = { x: 100, y: 100, w: 200, h: 100 };
const CP = (o) => connectIntent({ flow: "f", from: { node: "a", state: null }, p: { x: 40, y: 140 }, fromSide: "R", srcPoint: { x: 0, y: 0 }, ...o });
test("connectIntent: null, коли ціль порожня, це той самий вузол (і той самий стан) або Старт; інакше add-edge із toSide за snapSide", () => {
  const from = { node: "a", state: null };
  assert.equal(CP({ over: null }), null);
  assert.equal(CP({ over: { ref: "a", rect: R } }), null, "ребро в себе");
  assert.equal(CP({ over: { ref: "s", kind: "start", rect: R } }), null, "у Старт стрілок не буває");
  assert.deepEqual(CP({ over: { ref: "b", rect: R } }), { op: "add-edge", flow: "f", from, to: { node: "b", state: null }, fromSide: "R", toSide: "L" });
  assert.deepEqual(CP({ over: { ref: "b#s1", rect: R } }).to, { node: "b", state: "s1" });
  assert.notEqual(CP({ over: { ref: "a#s1", rect: R } }), null, "інший стан того самого вузла — не той самий кінець");
  assert.equal(CP({ from: { node: "b", state: "s1" }, over: { ref: "b#s1", rect: R } }), null, "той самий стан — в себе");
  assert.notEqual(CP({ from: { node: "b", state: "s1" }, over: { ref: "b", rect: R } }), null, "зі стану на свій екран — законне «назад»");
});
test("connectIntent: toSide береться за snapSide від точки відпускання, а не від сторони порта", () => {
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 200, y: 99 } }).toSide, "T");
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 200, y: 201 } }).toSide, "B");
  assert.equal(CP({ over: { ref: "b", rect: R }, p: { x: 299, y: 150 } }).toSide, "R");
});
test("targetOk: порожньо, Старт і заборонені кінці — ні; Фініш і решта — так", () => {
  assert.equal(targetOk(null, []), false);
  assert.equal(targetOk({ ref: "s", kind: "start" }, []), false);
  assert.equal(targetOk({ ref: "a" }, ["a"]), false);
  assert.equal(targetOk({ ref: "e", kind: "end" }, ["a"]), true);
  assert.equal(targetOk({ ref: "b#s1" }, ["b"]), true, "стан — не той самий кінець, що екран");
});
test("redirectIntent: один redirect із сирими from/to ребра; null на Старт, на той самий кінець, на протилежний і на порожнечу", () => {
  const E = { rawEdge: 2, rawFrom: "a", rawTo: "b#s1", from: "a", fromState: null, to: "b", toState: "s1", el: null };
  const RI = (o) => redirectIntent({ flow: "f", edge: E, end: "to", over: { ref: "c", rect: R }, ...o });
  assert.deepEqual(RI({}), { op: "redirect", flow: "f", edge: { from: "a", to: "b#s1" }, end: "to", to: { node: "c", state: null } });
  assert.deepEqual(RI({ end: "from" }).end, "from");
  assert.equal(RI({ over: null }), null);
  assert.equal(RI({ over: { ref: "s", kind: "start", rect: R } }), null, "у Старт — ні");
  assert.equal(RI({ over: { ref: "b#s1", rect: R } }), null, "той самий кінець");
  assert.equal(RI({ over: { ref: "a", rect: R } }), null, "протилежний кінець — петля");
  assert.equal(RI({ end: "from", over: { ref: "a", rect: R } }), null, "той самий кінець from");
  assert.equal(RI({ end: "from", over: { ref: "b#s1", rect: R } }), null, "протилежний для from — це to");
  assert.notEqual(RI({ over: { ref: "b", rect: R } }), null, "той самий вузол, інший стан — не петля");
  assert.deepEqual(RI({ edge: { ...E, el: "go" } }).edge, { from: "a", to: "b#s1", el: "go" }, "el, якщо є, іде в посилання на ребро");
  assert.equal(RI({ edge: { ...E, rawFrom: null, rawTo: null, rawEdge: null } }), null, "ребро без сирого запису перепідключити не можна");
});
test("відпускання в порожнечі: dropCellPlan і pickerIntent дають ОДИН намір із cell; вибір «Нове рішення» — add-decision з cell", () => {
  const from = { node: "a", state: null }, plan = dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: 3, row: 2 } });
  assert.deepEqual(plan, { flow: "f", from, side: "R", cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "page", id: "home", name: "Home" }, plan), { op: "add-screen", flow: "f", from, side: "R", pageId: "home", name: null, cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "new", name: "Нова тема" }, plan), { op: "add-screen", flow: "f", from, side: "R", pageId: null, name: "Нова тема", cell: { col: 3, row: 2 } });
  assert.deepEqual(pickerIntent({ kind: "decision", name: "" }, plan), { op: "add-decision", flow: "f", from, side: "R", cell: { col: 3, row: 2 } });
  assert.equal(dropCellPlan({ flow: "f", from, fromSide: "R", cell: null }), null, "поза полотном (cellAt → null) — нічого");
  const noCell = { flow: "f", from, side: "L" };
  assert.deepEqual(pickerIntent({ kind: "decision", name: "" }, noCell), { op: "add-decision", flow: "f", from, side: "L" }, "порт без cell — намір без cell (Т-Б10)");
  assert.equal("cell" in pickerIntent({ kind: "page", id: "p", name: "P" }, noCell), false);
});
test("clampCell: цілі в 0..10000; NaN, Infinity і не-числа — null; дробові округлюються вниз", () => {
  assert.deepEqual(clampCell({ col: 3, row: 2 }), { col: 3, row: 2 });
  assert.deepEqual(clampCell({ col: -5, row: 1e9 }), { col: 0, row: CELL_MAX });
  assert.deepEqual(clampCell({ col: 2.9, row: 0.2 }), { col: 2, row: 0 });
  for (const bad of [null, undefined, {}, { col: NaN, row: 1 }, { col: 1, row: Infinity }, { col: "1", row: 1 }, { col: 1 }]) assert.equal(clampCell(bad), null, JSON.stringify(bad));
  assert.equal(CELL_MAX, 10000);
  const from = { node: "a", state: null };
  assert.deepEqual(dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: -3, row: 99999 } }).cell, { col: 0, row: 10000 }, "далеко за межами вмісту");
  assert.equal(dropCellPlan({ flow: "f", from, fromSide: "R", cell: { col: NaN, row: 1 } }), null);
});
test("sidePoint: середина сторони прямокутника", () => {
  assert.deepEqual([sidePoint(R, "R"), sidePoint(R, "L"), sidePoint(R, "T"), sidePoint(R, "B")], [{ x: 300, y: 150 }, { x: 100, y: 150 }, { x: 200, y: 100 }, { x: 200, y: 200 }]);
});
test("tmpPath: крива від a до b; головка — трикутник на кінці, що дивиться вздовж дотичної до b", () => {
  const r = tmpPath({ x: 0, y: 0 }, [1, 0], { x: 100, y: 0 }, [-1, 0]);
  assert.match(r.d, /^M0,0C[-\d.,]+ [-\d.,]+ 100,0$/);
  assert.match(r.head, /^M100,0L[-\d.]+,[-\d.]+L[-\d.]+,[-\d.]+Z$/);
  const nums = r.head.match(/-?\d+(\.\d+)?/g).map(Number);
  assert.ok(nums[2] < 100 && nums[4] < 100, "головка за стрілкою (вістря справа, основа лівіше)");
  const free = tmpPath({ x: 0, y: 0 }, [1, 0], { x: 50, y: 50 }, null);
  assert.match(free.d, /^M0,0C/, "без нормалі цілі — крива до курсора без падіння");
  assert.ok(!/NaN/.test(tmpPath({ x: 5, y: 5 }, [1, 0], { x: 5, y: 5 }, [-1, 0]).d + tmpPath({ x: 5, y: 5 }, [1, 0], { x: 5, y: 5 }, [-1, 0]).head), "нульова довжина — без NaN");
});
