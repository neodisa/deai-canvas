// flow-2c: П Т-В9 — юніти експорту: стеля площі PNG, імʼя файла, розмір тексту сцени.
import assert from "node:assert/strict";
import test from "node:test";
import { PNG_MAX_PX, pngSize } from "../app/flow-export-png.js";
import { safeName } from "../app/flow-export.js";
import { sceneToSvg, textRuns } from "../app/flow-export-svg.js";

test("safeName: лише [A-Za-z0-9_-]; послідовності решти → «-», краї обрізано; порожнє → flow", () => {
  assert.equal(safeName("Перший запуск / v2"), "v2");
  assert.equal(safeName("a b/c:d"), "a-b-c-d");
  assert.equal(safeName("../../etc"), "etc");
  assert.equal(safeName("Вхід"), "flow");
  assert.equal(safeName(""), "flow");
});
test("pngSize: scale = min(dpr, 2); дрібне не збільшується", () => {
  assert.deepEqual(pngSize(1000, 600, 2), { scale: 2, cw: 2000, ch: 1200 });
  assert.deepEqual(pngSize(1000, 600, 3), { scale: 2, cw: 2000, ch: 1200 });
  assert.equal(pngSize(1000, 600, 1).scale, 1);
});
test("pngSize: площа не перевищує стелю — масштаб знижується, співвідношення сторін зберігається", () => {
  const r = pngSize(8000, 5000, 2);
  assert.ok(r.cw * r.ch <= PNG_MAX_PX * 1.001 && r.scale < 2);
  assert.ok(Math.abs(r.cw / r.ch - 8000 / 5000) < 0.01);
});
test("pngSize: сміттєвий dpr → 1", () => {
  assert.equal(pngSize(100, 100, NaN).scale, 1);
  assert.equal(pngSize(100, 100, 0).scale, 1);
});

/* ── розмір тексту: сцена несе `size` (світові px), малювальники його поважають; без `size` — старі типові ── */
test("textRuns: типові розміри без `size` (термінал 14, рішення 13, картка 16/12)", () => {
  assert.equal(textRuns({ type: "term", x: 0, y: 0, w: 100, h: 40, text: "a" })[0].size, 14);
  assert.equal(textRuns({ type: "decision", x: 0, y: 0, w: 100, h: 40, text: "a" })[0].size, 13);
  const c = textRuns({ type: "card", x: 0, y: 0, w: 100, h: 60, title: "t", sub: "s", more: 2 });
  assert.deepEqual(c.map((r) => r.size), [16, 12, 12]);
});
test("textRuns: `size` сцени масштабує текст і відступи (картка: підзаголовок 0.75, відступ пропорційний)", () => {
  const t = textRuns({ type: "term", x: 0, y: 0, w: 400, h: 100, text: "a", size: 40 })[0];
  assert.equal(t.size, 40); assert.equal(t.y, 50 + 40 * 5 / 14);
  const c = textRuns({ type: "card", x: 10, y: 20, w: 400, h: 200, title: "t", sub: "s", size: 160 });
  assert.equal(c[0].size, 160); assert.equal(c[1].size, 120); assert.equal(c[0].x, 10 + 140);
});
test("textRuns: сміттєвий `size` (NaN, 0, мінус, рядок-сміття) → типовий", () => {
  for (const size of [NaN, 0, -5, "abc", Infinity]) assert.equal(textRuns({ type: "term", x: 0, y: 0, w: 1, h: 1, text: "a", size })[0].size, 14, String(size));
});
test("sceneToSvg: `size` елемента потрапляє в font-size (далекий масштаб не губить текст)", () => {
  const sc = { w: 100, h: 100, s: 0.05, items: [{ type: "term", id: "s", x: 0, y: 0, w: 100, h: 40, text: "Start", size: 280 }] };
  assert.match(sceneToSvg(sc, {}), /font-size="280"/);
});
