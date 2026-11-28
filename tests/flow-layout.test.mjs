import assert from "node:assert/strict";
import test from "node:test";
import * as FL from "../app/flow-layout.js";

test("старий flowLayout і LANE_H видалено", () => {
  assert.equal("flowLayout" in FL, false);
  assert.equal("LANE_H" in FL, false);
});

/* ═══ v2: сітка, ранги, зум ═══ */
import { dims, placeCells, ranksOf, gridLayout, zoomT, thresholds, fitBest } from "../app/flow-layout.js";
import { readFlows } from "../app/flow-model.js";

const P2 = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase() }));
const flowOf = (nodes, edges) => readFlows({ version: 3, flows: [{ id: "f", nodes, edges }] }, P2).flows[0];

test("v2: пороги зуму залежать від ширини кадру", () => {
  assert.deepEqual(thresholds(1280), { T1: 0.17, T2: 0.17 * 1.38 });
  const m = thresholds(375);
  assert.ok(Math.abs(m.T1 - 130 / 375) < 1e-9 && Math.abs(m.T2 - 1.38 * 130 / 375) < 1e-9);
  assert.equal(zoomT(0.1, 1280), 0);
  assert.equal(zoomT(1, 1280), 1);
  assert.ok(zoomT(0.2, 1280) > 0 && zoomT(0.2, 1280) < 1);
});

test("v2: ранги — найдовший шлях без зворотних ребер; петля не валить", () => {
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "b", page: "b" }, { id: "e", kind: "end" }],
    [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "a" }, { from: "b", to: "e" }, { from: "s", to: "b" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { s: 0, a: 1, b: 2, e: 3 });
});

test("v2: kind back не тягне ціль праворуч", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }], [{ from: "a", to: "b" }, { from: "b", to: "a", kind: "back" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

test("v2: ребра станів рахуються від їхнього екрана", () => {
  const f = flowOf([{ id: "a", page: "a", states: [{ id: "x", state: { e: "1" } }] }, { id: "b", page: "b" }],
    [{ from: "a#x", to: "b" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

test("v2: pos головніший за ранг; зайнята клітинка — наступний вільний ряд у колонці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 0, row: 0 } }, { id: "c", page: "c" }],
    [{ from: "a", to: "c" }]);
  const c = placeCells(f);
  assert.deepEqual(c.get("b"), { col: 0, row: 0 });
  assert.deepEqual(c.get("a"), { col: 0, row: 1 });
  assert.deepEqual(c.get("c"), { col: 1, row: 0 });
});

test("v2: частковий pos {row} — колонка з рангу", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { row: 2 } }], [{ from: "a", to: "b" }]);
  assert.deepEqual(placeCells(f).get("b"), { col: 1, row: 2 });
});

test("v2: частковий pos {col} — перший вільний ряд у колонці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 0 } }, { id: "c", page: "c" }], []);
  const c = placeCells(f);
  assert.deepEqual(c.get("a"), { col: 0, row: 0 });
  assert.deepEqual(c.get("b"), { col: 0, row: 1 });
});

test("v2: частковий {col} не витісняє чужу ЯВНУ клітинку, навіть якщо стоїть у файлі раніше", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 3 } }, { id: "b", page: "b", pos: { col: 3, row: 0 } }], []);
  const c = placeCells(f);
  assert.deepEqual(c.get("b"), { col: 3, row: 0 });
  assert.deepEqual(c.get("a"), { col: 3, row: 1 });
});

test("v2: у схемі всі ряди однакової висоти, у кадрах — найвищий вузол ряду", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }], [{ from: "a", to: "b" }]);
  const d = dims(1280);
  const L = gridLayout(f, placeCells(f), d, (id) => (id === "a" ? 2000 : d.FOLD));
  const A = L.at.get("a"), C = L.at.get("c");
  assert.equal(A.sm.h, d.kh.screen);
  assert.equal(C.sm.y, d.kh.screen + d.GY_SM);
  assert.equal(C.sc.y, 2000 + d.GY_SC);
  assert.equal(L.at.get("b").sc.x, d.kw.screen + d.GX);
});

test("v2: fitBest не зупиняється в смузі морфу", () => {
  const W = 1280, { T1, T2 } = thresholds(W);
  const small = () => ({ x: 0, y: 0, w: 1000, h: 600 });
  assert.ok(fitBest(small, { W: 1600, H: 900 }, W).s >= T2, "маленький флоу — одразу кадрами");
  const huge = () => ({ x: 0, y: 0, w: 60000, h: 9000 });
  assert.ok(fitBest(huge, { W: 1600, H: 900 }, W).s <= T1, "великий — схемою");
});

test("v2: fitBest, смуга морфу — стає на край T1", () => {
  const W = 1280, { T1 } = thresholds(W);
  // схема вписується на s в (T1, T2), кадри — менше T2: має бути рівно T1
  const b = (t) => (t === 0 ? { x: 0, y: 0, w: 1840 / 0.2, h: 10 } : { x: 0, y: 0, w: 1840 / 0.2 * 1.5, h: 10 });
  assert.equal(fitBest(b, { W: 1900, H: 900 }, W).s, T1);
});

test("v2: cols/rowsSM/rowsSC — зайняті плюс ОДИН віртуальний запис у кінці", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }], [{ from: "a", to: "b" }]);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols.length, 3);
  assert.equal(L.rowsSM.length, 3);
  assert.equal(L.rowsSC.length, 3);
  assert.ok(L.cols[2].x > L.cols[1].x && L.rowsSM[2].y > L.rowsSM[1].y);
});

test("v2: порожні колонки й ряди між зайнятими пропускаються", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 5, row: 4 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols.length, 3);
  assert.equal(L.rowsSM.length, 3);
});

test("v2: неекран центрується на висоті кадру", () => {
  const f = flowOf([{ id: "s", kind: "start" }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.at.get("s").sm.y, (d.kh.screen - d.kh.start) / 2);
});

test("v2: ребро kind back НЕ тягне ціль, навіть коли DFS його не вважає зворотним (джерело поза стеком)", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }],
    [{ from: "a", to: "b" }, { from: "c", to: "a", kind: "back" }]);
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1, c: 0 });
});

test("v2: сире ребро `екран#стан` рахується від екрана (для викликачів повз readFlows)", () => {
  const f = { nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a#x", to: "b" }, { from: "a", to: "a#x" }] };
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 0, b: 1 });
});

/* ═══ v2: ревʼю 2d6e9ec ═══ */
test("v2: nearH 0/undefined/NaN не прибирає ряд і не кидає", () => {
  for (const bad of [() => 0, () => undefined, () => NaN]) {
    const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }], []);   // a(0,0) b(0,1)
    const d = dims(1280), L = gridLayout(f, placeCells(f), d, bad);
    assert.equal(L.rowsSC.length, 3);
    assert.equal(L.at.get("b").sc.y, d.kh.screen + d.GY_SC, "висота ряду — не менше кадру");
  }
});

test("v2: величезний pos не крутить цикл по всіх індексах", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 1e9, row: 1e9 } }], []);
  const d = dims(1280), t0 = Date.now(), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.ok(Date.now() - t0 < 200);
  assert.deepEqual(L.cols.map((c) => c.c), [1e9, 1e9 + 1]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [1e9, 1e9 + 1]);
});

test("v2: порожній флоу — віртуальні запис c:0 / r:0", () => {
  const f = flowOf([], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.deepEqual(L.cols.map((c) => c.c), [0]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [0]);
  assert.deepEqual(L.rowsSC.map((r) => r.r), [0]);
});

test("v2: kind з прототипу обʼєкта не дає NaN", () => {
  const f = flowOf([{ id: "a", page: "a" }], []);
  f.nodes[0].kind = "constructor";
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.at.get("a").sm.w, d.kw.screen);
});

test("v2: вузька/нульова ширина лишає числа скінченними", () => {
  assert.ok(Number.isFinite(dims(100).GX) && Number.isFinite(dims(0).F));
  assert.ok(dims(0).kw.screen > 0 && dims(0).W > 0);
  assert.ok(Number.isFinite(thresholds(0).T1) && Number.isFinite(zoomT(0.5, 0)));
});

test("v2: контракт T11 — записи з розривами несуть c/r і virt, позиція віртуального", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b", pos: { col: 5, row: 4 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.deepEqual(L.cols.map((c) => c.c), [0, 5, 6]);
  assert.deepEqual(L.rowsSM.map((r) => r.r), [0, 4, 5]);
  assert.deepEqual(L.rowsSC.map((r) => r.r), [0, 4, 5]);
  for (const arr of [L.cols, L.rowsSM, L.rowsSC]) {
    assert.deepEqual(arr.map((r) => !!r.virt), [false, false, true]);
  }
  assert.equal(L.cols[2].x, L.cols[1].x + L.cols[1].w + d.GX);
  assert.equal(L.rowsSM[2].y, L.rowsSM[1].y + L.rowsSM[1].h + d.GY_SM);
  assert.equal(L.rowsSC[2].y, L.rowsSC[1].y + L.rowsSC[1].h + d.GY_SC);
});

test("v2: колонка має ширину найширшого вузла, хоч би яким був останній", () => {
  const f = flowOf([{ id: "a", page: "a", pos: { col: 0, row: 0 } }, { id: "s", kind: "start", pos: { col: 0, row: 1 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  assert.equal(L.cols[0].w, d.kw.screen);
  const g = flowOf([{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "a", pos: { col: 0, row: 1 } }], []);
  assert.equal(gridLayout(g, placeCells(g), d, () => d.FOLD).cols[0].w, d.kw.screen);
});

test("v2: nearH стосується лише екранів; неекран у кадрах — своя висота", () => {
  const f = flowOf([{ id: "d", kind: "decision" }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => 5000);
  assert.equal(L.at.get("d").sc.h, d.kh.decision);
  assert.equal(L.rowsSC[0].h, d.kh.screen);
});

test("v2: у схемі ряд з неекрана має висоту кадру", () => {
  const f = flowOf([{ id: "s", kind: "start" }, { id: "t", kind: "end", pos: { col: 0, row: 1 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => 5000);
  assert.equal(L.rowsSM[0].h, d.kh.screen);
  const g = flowOf([{ id: "a", page: "a" }], []);
  assert.equal(gridLayout(g, placeCells(g), d, () => 5000).rowsSM[0].h, d.kh.screen, "схема: кадр, не nearH");
  assert.equal(L.rowsSM[1].y, d.kh.screen + d.GY_SM);
});

test("v2: ранги — start береться першим, хоч стоїть не першим у файлі, і при циклі", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "s", kind: "start" }],
    [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "s", to: "b" }]);
  // від start: s→b→a, ребро a→b зворотне; від першого у файлі вийшло б a→b, b→a зворотне
  assert.deepEqual(Object.fromEntries(ranksOf(f)), { a: 2, b: 1, s: 0 });
});

test("v2: fitBest — кадри вписуються між T1 і T2: беремо край смуги, а не кадри", () => {
  const W = 1280, { T1, T2 } = thresholds(W), mid = (T1 + T2) / 2;
  const b = (t) => (t === 0 ? { x: 0, y: 0, w: 100 / T1, h: 10 } : { x: 0, y: 0, w: 1000 / mid, h: 10 });
  const r = fitBest(b, { W: 1100, H: 900 }, W);
  assert.equal(r.s, T1);
});

test("v2: cols іде за зростанням c, хоч вузол вищої колонки стоїть у файлі раніше", () => {
  const f = flowOf([{ id: "z", page: "c", pos: { col: 5, row: 0 } }, { id: "a", page: "a", pos: { col: 1, row: 0 } },
    { id: "m", page: "b", pos: { col: 3, row: 0 } }], []);
  const d = dims(1280), L = gridLayout(f, placeCells(f), d, () => d.FOLD);
  const cs = L.cols.map((c) => c.c);
  assert.deepEqual(cs, [1, 3, 5, 6], "порядок за номером клітинки, не за порядком у файлі (6 — віртуальна)");
  assert.ok(L.cols.every((c, i, a) => i === 0 || c.x > a[i - 1].x), "x теж зростає");
});

/* ═══ Т-Б21c: ребра основного шляху ═══ */
import { mainEdgeSet } from "../app/flow-layout.js";

test("mainEdgeSet: ребра між сусідніми вершинами шляху; A→C навпростець не входить", () => {
  const fl = flowOf(
    [{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }],
    [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "a", to: "c" }]);
  fl.path = ["a", "b", "c"];
  assert.deepEqual([...mainEdgeSet(fl)].sort(), [0, 1]);
});

test("mainEdgeSet: шляху немає — порожня множина; шлях з файла має пріоритет над BFS", () => {
  const none = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }], [{ from: "a", to: "b" }]);
  assert.equal(mainEdgeSet(none).size, 0);
  const bfs = flowOf(
    [{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "e", kind: "end" }],
    [{ from: "s", to: "a" }, { from: "a", to: "e" }, { from: "s", to: "e", kind: "back" }]);
  assert.deepEqual([...mainEdgeSet(bfs)].sort(), [0, 1], "BFS-шлях s→a→e; зворотне s→e не входить");
});

/* ═══ Т-Б21a: лінійна розкладка головного шляху ═══ */
const cellsOf = (f) => Object.fromEntries([...placeCells(f)].map(([id, c]) => [id, [c.col, c.row]]));

test("Т-Б21a: вузли шляху — в одному ряду, col росте з рангом; гілки на mainRow±1", () => {
  /* ранги: s0 a1; b,d,q — 2; c3; e4. У колонці 2 двоє поза шляхом (d, q) → слотів «вгору» floor(2/2)=1 → mainRow=1.
     Слоти колонки: +1 → ряд 2 (d, перший у файлі), −1 → ряд 0 (q). */
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }, { id: "e", kind: "end" },
    { id: "d", page: "d" }, { id: "q", kind: "decision" }],
  [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "e" }, { from: "a", to: "d" }, { from: "a", to: "q" }]);
  assert.deepEqual(cellsOf(f), { s: [0, 1], a: [1, 1], b: [2, 1], c: [3, 1], e: [4, 1], d: [2, 2], q: [2, 0] });
});

test("Т-Б21a: слоти колонки чергуються +1, −1, +2, −2, а mainRow = floor(n/2) тримає ряди ≥ 0", () => {
  /* колонка 2: e (шлях) + 4 гілки → mainRow = 2; гілки: 3, 1, 4, 0 */
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "e", kind: "end" },
    { id: "q1", kind: "decision" }, { id: "q2", kind: "decision" }, { id: "q3", kind: "decision" }, { id: "q4", kind: "decision" }],
  [{ from: "s", to: "a" }, { from: "a", to: "e" }, ...["q1", "q2", "q3", "q4"].map((to) => ({ from: "a", to }))]);
  assert.deepEqual(cellsOf(f), { s: [0, 2], a: [1, 2], e: [2, 2], q1: [2, 3], q2: [2, 1], q3: [2, 4], q4: [2, 0] });
});

test("Т-Б21a: без шляху (немає Старт чи досяжного Фініша) — стара розкладка без змін", () => {
  const f = flowOf([{ id: "a", page: "a" }, { id: "b", page: "b" }, { id: "c", page: "c" }], [{ from: "a", to: "b" }, { from: "a", to: "c" }]);
  assert.deepEqual(cellsOf(f), { a: [0, 0], b: [1, 0], c: [1, 1] });
  const noEnd = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a" }, { id: "b", page: "b" }], [{ from: "s", to: "a" }, { from: "s", to: "b" }]);
  assert.deepEqual(cellsOf(noEnd), { s: [0, 0], a: [1, 0], b: [1, 1] });
});

test("Т-Б21a: явний pos не змінюється; mainRow — ряд першого явного вузла шляху", () => {
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a", pos: { col: 1, row: 5 } }, { id: "b", page: "b", pos: { col: 2, row: 2 } },
    { id: "e", kind: "end" }, { id: "d", page: "d", pos: { col: 0, row: 0 } }],
  [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "e" }]);
  assert.deepEqual(cellsOf(f), { s: [0, 5], a: [1, 5], b: [2, 2], e: [3, 5], d: [0, 0] });
});

test("Т-Б21a: частковий pos — {row:3}: col = ранг; {col:4}: row = mainRow", () => {
  const g = (pos) => flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a", pos }, { id: "e", kind: "end" }], [{ from: "s", to: "a" }, { from: "a", to: "e" }]);
  assert.deepEqual(cellsOf(g({ row: 3 })), { s: [0, 0], a: [1, 3], e: [2, 0] });
  assert.deepEqual(cellsOf(g({ col: 4 })), { s: [0, 0], a: [4, 0], e: [2, 0] });
});

test("Т-Б21a: гілка без вільного +1 займає −1, далі +2", () => {
  /* a явний (1,3) → mainRow 3; z явний (2,4) займає слот +1 колонки 2 (там e на шляху, ряд 3) */
  const f = flowOf([{ id: "s", kind: "start" }, { id: "a", page: "a", pos: { col: 1, row: 3 } }, { id: "e", kind: "end" },
    { id: "d", page: "d" }, { id: "q", kind: "decision" }, { id: "z", page: "b", pos: { col: 2, row: 4 } }],
  [{ from: "s", to: "a" }, { from: "a", to: "e" }, { from: "a", to: "d" }, { from: "a", to: "q" }]);
  assert.deepEqual(cellsOf(f), { s: [0, 3], a: [1, 3], e: [2, 3], z: [2, 4], d: [2, 2], q: [2, 5] });
});

test("Т-Б21a: властивість (seed 1..200) — жодних двох вузлів в одній клітинці, усі col/row ≥ 0, усі вузли розставлені", () => {
  for (let seed = 1; seed <= 200; seed++) {
    let st = seed * 2654435761 >>> 0;
    const rnd = (n) => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return (st >>> 8) % n; };
    const n = 2 + rnd(11), ids = Array.from({ length: n }, (_, i) => `n${i}`);
    const nodes = ids.map((id, i) => {
      const o = i === 0 ? { id, kind: "start" } : i === n - 1 && rnd(3) ? { id, kind: "end" } : rnd(5) === 0 ? { id, kind: "decision" } : { id, page: P2[rnd(4)].id };
      const k = rnd(8);
      if (k === 0) o.pos = { col: rnd(3), row: rnd(3) }; else if (k === 1) o.pos = { row: rnd(3) }; else if (k === 2) o.pos = { col: rnd(3) };
      return o;
    });
    const edges = [];
    for (let i = rnd(2 * n); i >= 0; i--) edges.push({ from: ids[rnd(n)], to: ids[rnd(n)], kind: ["go", "go", "branch", "back"][rnd(4)] });
    const f = flowOf(nodes, edges), cells = placeCells(f), seen = new Set();
    for (const nd of f.nodes) {
      const c = cells.get(nd.id);
      assert.ok(c, `seed ${seed}: вузол ${nd.id} без клітинки`);
      assert.ok(c.col >= 0 && c.row >= 0, `seed ${seed}: від'ємна клітинка ${nd.id}`);
      const k = `${c.col}:${c.row}`;
      assert.ok(!seen.has(k), `seed ${seed}: дві клітинки ${k}`);
      seen.add(k);
    }
  }
});
