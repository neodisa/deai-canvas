/* Острівець, етап B1: підказки ДС в оболонці — монтаж на острівці, загальна підказка не втручається (нема двох підказок одночасно). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");

test("app.js: ДС-підказки монтуються на острівці й на композері (не на документі), після загальної; імпорт один; острівцева композер пропускає", () => {
  const src = read("app.js");
  assert.equal((src.match(/^import \{ mountTooltips \} from '\.\/ds-tooltip\.js';$/gm) ?? []).length, 1);
  assert.equal((src.match(/mountTooltips\(/g) ?? []).length, 2, "два виклики: острівець і композер агента (B2a)");
  assert.match(src, /mountTooltip\(document\);\nmountTooltips\(islandEl, \{ skip: '\.agc-cmp' \}\);/, "загальна — на документі, ДС — на острівці (без композера)");
});

test("tooltip.js: загальна підказка пропускає все всередині .island і композер агента, тож дві підказки разом не бувають", () => {
  const src = read("tooltip.js");
  assert.match(src, /export function legacyTarget\(el\) \{/);
  assert.match(src, /const el = legacyTarget\(ev\.target\.closest\?\.\(TIP_SELECTOR\)\);/);
  assert.doesNotMatch(src, /center: !!el\.closest/, "місце «по центру» для острівця більше не потрібне");
});

test("острівець ДС несе сторону підказок сам: `data-tip-side=\"above\"` на корені; ds-tooltip читає її в найближчого предка", () => {
  assert.match(read("ds-island.js"), /<div class="ds-island" data-tip-side="above"/);
  assert.match(read("ds-tooltip.js"), /export function tipSide\(el\)/);
});

/* R-4: заблокований інструмент (`aria-disabled="true"`) клікається й фокусується, тож його відмовляє вже делегат кліку смуги й острівця (`onChromeClick`), не лише `flowEdit`.
   Справжній код делегата, вирізаний з app.js, на заглушках. */
const APP = read("app.js");
const CHROME_SRC = APP.slice(APP.indexOf("function onChromeClick(ev) {"), APP.indexOf("\n}\n", APP.indexOf("function onChromeClick(ev) {")) + 3);
const makeChrome = new Function("BAR_ACTIONS", `${CHROME_SRC}\nreturn onChromeClick;`);
const clickOn = (attrs, calls) => {
  const el = { dataset: { act: "fxtool", val: "decision" }, disabled: !!attrs.disabled, getAttribute: (n) => attrs[n] ?? null };
  makeChrome({ fxtool: (val) => calls.push(val) })({ target: { closest: (sel) => (sel === "[data-act]" ? el : null) } });
};
test("делегат кліку острівця: `aria-disabled=\"true\"` відмовляє так само, як `disabled`; вільна кнопка діє", () => {
  assert.ok(CHROME_SRC.startsWith("function onChromeClick") && CHROME_SRC.length > 80, "функцію вирізано");
  const calls = [];
  clickOn({}, calls);
  assert.deepEqual(calls, ["decision"], "вільна кнопка діє");
  clickOn({ disabled: true }, calls);
  clickOn({ "aria-disabled": "true" }, calls);
  assert.deepEqual(calls, ["decision"], "заблокована — ні");
  clickOn({ "aria-disabled": "false" }, calls);
  assert.deepEqual(calls, ["decision", "decision"], "aria-disabled=false — не замок");
});
