import assert from "node:assert/strict";
import test from "node:test";
import { A3, PAD, MAX_TILES, MEM_BUDGET, estimateBytes, planFlowPages, planDocument, fitDocumentBudget } from "../app/flow-export-plan.js";
import { thresholds } from "../app/flow-layout.js";

const box = (w, h) => ({ x: 0, y: 0, w, h });
const base = { W: 1280, bytes: 10e6, schemaBox: box(3000, 1200) };

test("малий флоу — одна сторінка кадрами, масштаб не більший за 1", () => {
  const p = planFlowPages({ ...base, framesBox: box(2400, 900) });
  assert.deepEqual([p.level, p.tiles.length, p.why], ["frames", 1, null]);
  assert.ok(p.scale <= 1 && p.scale >= thresholds(1280).T2);
});

test("середній — плитки при T2, по колонках; покривають увесь габарит без дірок", () => {
  const fb = box(14000, 2600);
  const p = planFlowPages({ ...base, framesBox: fb });
  assert.equal(p.level, "frames");
  assert.equal(p.scale, thresholds(1280).T2);
  assert.deepEqual([p.cols, p.rows, p.tiles.length], [3, 1, 3]);
  const tw = (A3.w - 2 * PAD) / p.scale;
  assert.ok(p.tiles[0].x === 0 && Math.abs(p.tiles[1].x - tw) < 1e-6 && p.tiles.at(-1).x + p.tiles.at(-1).w >= fb.w);
});

test("межа плиток: рівно MAX_TILES — кадри; MAX_TILES + 1 — схема з причиною", () => {
  assert.equal(MAX_TILES, 6, "стеля плиток — рішення плану");
  const T2 = thresholds(1280).T2, iw = A3.w - 2 * PAD;
  const at = (n) => planFlowPages({ ...base, framesBox: box((iw / T2) * n - 1, 500) });
  assert.equal(at(MAX_TILES).level, "frames");
  const over = at(MAX_TILES + 1);
  assert.deepEqual([over.level, over.why, over.tiles.length], ["schema", "too-many-tiles", 1]);
});

test("бюджет памʼяті: 40 довгих кадрів → схема, навіть коли габарит малий", () => {
  const frames = Array.from({ length: 40 }, () => ({ srcW: 1280, srcH: 2400 }));
  assert.ok(estimateBytes(frames) > MEM_BUDGET);
  const p = planFlowPages({ ...base, framesBox: box(2400, 900), bytes: estimateBytes(frames) });
  assert.deepEqual([p.level, p.why], ["schema", "memory"]);
});

test("біля порога T2: трохи вужчий габарит — одна сторінка, трохи ширший — дві плитки (рівність на float не міряємо)", () => {
  const T2 = thresholds(1280).T2, iw = A3.w - 2 * PAD;
  assert.deepEqual(((p) => [p.level, p.tiles.length])(planFlowPages({ ...base, framesBox: box(iw / T2 * 0.999, 400) })), ["frames", 1]);
  assert.deepEqual(((p) => [p.level, p.tiles.length])(planFlowPages({ ...base, framesBox: box(iw / T2 * 1.001, 400) })), ["frames", 2]);
});

test("зміст «усіх флоу»: сторінки послідовні від першої після змісту", () => {
  const items = [1, 3, 1].map((n, i) => ({ id: `f${i}`, title: `F${i}`, depth: 0, plan: { tiles: new Array(n).fill({}) } }));
  const d = planDocument(items);
  assert.equal(d.tocPages, 1);
  assert.deepEqual(d.entries.map((e) => e.firstPage), [2, 3, 6]);
  assert.equal(d.total, 6);
  assert.equal(planDocument(items.slice(0, 1)).tocPages, 0, "один флоу — без змісту");
});

test("документ: сума кадрів усіх флоу не перевищує бюджет — найбільші переводяться в схему", () => {
  const mk = (id, bytes) => ({ id, bytes, plan: { level: "frames", why: null, tiles: [{}] }, schemaPlan: { level: "schema", why: "memory", tiles: [{}] } });
  // порядок записів НЕ збігається з порядком за розміром: «за порядком» перевело б b (550−200=350 ≤ 400), «за розміром» — лише a (550−300=250 ≤ 400)
  const out = fitDocumentBudget([mk("b", 200e6), mk("a", 300e6), mk("c", 50e6)], 400e6);
  assert.deepEqual(out.map((e) => [e.id, e.plan.level]), [["b", "frames"], ["a", "schema"], ["c", "frames"]], "лише найбільший у схему; порядок записів збережено");
  assert.deepEqual(fitDocumentBudget([mk("a", 1e6)], 400e6)[0].plan.level, "frames", "у бюджеті — без змін");
});

test("документ: вхід не мутується; записи, що вже схеми, не рахуються в суму", () => {
  const frames = (id, bytes) => ({ id, bytes, plan: { level: "frames", tiles: [{}] }, schemaPlan: { level: "schema", tiles: [{}] } });
  const input = [{ id: "s", bytes: 900e6, plan: { level: "schema", tiles: [{}] } }, frames("f", 100e6)];
  const out = fitDocumentBudget(input, 400e6);
  assert.deepEqual(out.map((e) => e.plan.level), ["schema", "frames"]);
  assert.equal(input[1].plan.level, "frames");
});

test("estimateBytes: повна висота знімка × 4 байти", () => {
  assert.equal(estimateBytes([{ srcW: 10, srcH: 20 }, { srcW: 1, srcH: 1 }]), 804);
  assert.equal(estimateBytes([]), 0);
});

test("planFlowPages: bytes не задано — це 0 (памʼять ОК), а не «схема через памʼять»", () => {
  const box = (w, h) => ({ x: 0, y: 0, w, h });
  const p = planFlowPages({ framesBox: box(800, 500), schemaBox: box(3000, 1200), W: 1280 });
  assert.equal(p.level, "frames");
  assert.equal(p.why, null);
});

test("fitDocumentBudget: запис без bytes не дає NaN і не ламає порядок", () => {
  const e = (id, bytes) => ({ id, bytes, plan: { level: "frames", tiles: [{}] }, schemaPlan: { level: "schema", tiles: [{}] } });
  const out = fitDocumentBudget([e("a"), e("b", 900e6)], 100e6);
  assert.equal(out[1].plan.level, "schema");
  assert.equal(out[0].plan.level, "frames");
});
