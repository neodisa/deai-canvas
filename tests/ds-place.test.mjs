/* Розміщення поповерів (спека компонентів, 4): під якорем за початком або центром, зсув від країв, переворот угору. */
import assert from "node:assert/strict";
import test from "node:test";
import { place, PLACE_GAP, PLACE_PAD } from "../app/ds-place.js";

const VW = 1000, VH = 800;
const at = (left, top, w = 100, h = 32) => ({ left, top, right: left + w, bottom: top + h });

test("під якорем, вирівняно за початком; центр — за бажанням", () => {
  assert.deepEqual(place({ anchor: at(100, 100), w: 240, h: 200, vw: VW, vh: VH }), { left: 100, top: 132 + PLACE_GAP, side: "below" });
  assert.equal(place({ anchor: at(100, 100), w: 60, h: 28, vw: VW, vh: VH, align: "center" }).left, 120);
});

test("біля правого й лівого краю — зсув усередину, не ближче PLACE_PAD", () => {
  assert.equal(place({ anchor: at(900, 100), w: 240, h: 200, vw: VW, vh: VH }).left, VW - 240 - PLACE_PAD);
  assert.equal(place({ anchor: at(-50, 100), w: 240, h: 200, vw: VW, vh: VH }).left, PLACE_PAD);
  assert.equal(place({ anchor: at(10, 100, 20), w: 200, h: 28, vw: VW, vh: VH, align: "center" }).left, PLACE_PAD);
});

test("знизу не влазить, згори влазить — над якорем; ніде — притиснуто", () => {
  assert.deepEqual(place({ anchor: at(100, 700), w: 240, h: 200, vw: VW, vh: VH }), { left: 100, top: 700 - PLACE_GAP - 200, side: "above" });
  assert.equal(place({ anchor: at(100, 50), w: 240, h: 200, vw: VW, vh: VH, side: "above" }).side, "below");
  const huge = place({ anchor: at(100, 300), w: 240, h: 790, vw: VW, vh: VH });
  assert.equal(huge.top, PLACE_PAD);
});

test("невідомі сторона й вирівнювання — помилка", () => {
  assert.throws(() => place({ anchor: at(0, 0), w: 1, h: 1, vw: VW, vh: VH, side: "left" }), RangeError);
  assert.throws(() => place({ anchor: at(0, 0), w: 1, h: 1, vw: VW, vh: VH, align: "end" }), RangeError);
});
