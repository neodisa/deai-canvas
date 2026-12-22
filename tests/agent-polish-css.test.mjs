/* Оздоблення картки питання й рядка черги (C1): варіант — ціла клікабельна смужка з видимими вибором і фокусом; довгий текст не виштовхує «×». Вигляд наживо — ручна перевірка. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => { const at = css.indexOf(`\n${sel}{`); assert.ok(at >= 0, `нема правила ${sel}`); return css.slice(at, css.indexOf("}", at)); };

test("варіант відповіді — смужка з обвідкою на всю ширину; вибраний і у фокусі видно", () => {
  assert.match(rule(".agc-opt"), /border:1px solid var\(--ds-line-2\)/);
  assert.match(rule(".agc-opt"), /cursor:pointer/);
  assert.match(rule(".agc-opt:has(input:checked)"), /border-color:var\(--ds-accent\)/);
  assert.match(rule(".agc-opt:has(input:focus-visible)"), /outline:2px solid var\(--ds-focus\)/);
  assert.match(rule(".agc-opt span"), /overflow-wrap:anywhere/);
  assert.match(rule(".agc-q legend"), /font-weight:var\(--ds-fw-2\)/);
});

test("рядок черги: причина переноситься, кнопка лишається в рядку", () => {
  assert.match(rule(".agc-queue__why"), /overflow-wrap:anywhere/);
  assert.match(rule(".agc-queue__h>.ds-btn"), /flex:none/);
});

test("рядок переліку — на всю ширину: кошик лежить у його правому кутку поверх часу, а не поруч", () => {
  assert.match(rule(".agc-hrow"), /position:relative/);
  assert.match(rule(".agc-hrow>.ds-btn"), /position:absolute;[^}]*right:var\(--ds-g-2\)/);
  assert.match(rule(".agc-hrow>.ds-btn"), /opacity:0/);
  assert.match(rule(".agc-hrow:is(:hover,:focus-within)>.ds-btn"), /opacity:1/);
  assert.match(rule(".agc-hrow:is(:hover,:focus-within) .agc-hrow__time"), /opacity:0/);
  assert.doesNotMatch(rule(".agc-hrow:is(:hover,:focus-within) .agc-hrow__time"), /visibility|display/, "лише від ока: у доступному імені рядка час лишається");
});

test("без наведення кошик видно завжди, час під ним не ховається: рядок лишає йому місце", () => {
  const touch = css.slice(css.indexOf("@media (hover:none),(pointer:coarse){.agc-hrow"));
  const block = touch.slice(0, touch.indexOf("\n}"));
  assert.match(block, /\.agc-hrow>\.ds-btn\{opacity:1;min-width:var\(--ds-h-3\);min-height:var\(--ds-h-3\)\}/);
  assert.match(block, /\.agc-hrow__b\{padding-right:calc\(var\(--ds-h-3\) \+ var\(--ds-g-3\)\)\}/);
  assert.match(block, /\.agc-hrow:is\(:hover,:focus-within\) \.agc-hrow__time\{opacity:1\}/);
});
