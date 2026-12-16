/* Острівець, етап B1: підказки ДС в оболонці — монтаж на острівці, загальна підказка не втручається (нема двох підказок одночасно). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");

test("app.js: ДС-підказки монтуються на острівці (не на документі), після загальної; імпорт один", () => {
  const src = read("app.js");
  assert.equal((src.match(/^import \{ mountTooltips \} from '\.\/ds-tooltip\.js';$/gm) ?? []).length, 1);
  assert.equal((src.match(/mountTooltips\(/g) ?? []).length, 1, "один виклик");
  assert.match(src, /mountTooltip\(document\);\nmountTooltips\(islandEl\);/, "загальна — на документі, ДС — лише на острівці");
});

test("tooltip.js: загальна підказка пропускає все всередині .island, тож дві підказки разом не бувають", () => {
  const src = read("tooltip.js");
  assert.match(src, /export function legacyTarget\(el\) \{/);
  assert.match(src, /const el = legacyTarget\(ev\.target\.closest\?\.\(TIP_SELECTOR\)\);/);
  assert.doesNotMatch(src, /center: !!el\.closest/, "місце «по центру» для острівця більше не потрібне");
});

test("острівець ДС несе сторону підказок сам: `data-tip-side=\"above\"` на корені; ds-tooltip читає її в найближчого предка", () => {
  assert.match(read("ds-island.js"), /<div class="ds-island" data-tip-side="above"/);
  assert.match(read("ds-tooltip.js"), /export function tipSide\(el\)/);
});
