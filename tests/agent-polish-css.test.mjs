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

test("місце кошика в рядку з питанням порожнє, але тримає свій розмір", () => {
  assert.match(readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8"), /\.agc-hrow__keep\{visibility:hidden\}/);
});
