/* Ширина верхньої секції острівця (B3a, Task 1): композер, картка «агент у вашому вікні» і картки запитів беруть ОДНУ ширину з токена ДС `--ds-w-top`;
   поряд із правою панеллю вона вужчає (C15), але не нижче `--ds-w-top-min`. Геометрію в браузері міряє живий `island-here` (Task 8). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const TOKENS = read("app/tokens.css"), DS = read("app/ds.css"), AGENT = read("app/agent-mode.css");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const PANELS = "body:is(.with-agent,.with-insp,.with-cmt,.with-mod,.with-hist)";
const CLAMP = "min(var(--ds-w-top),max(var(--ds-w-top-min),calc(100vw - var(--insp-w) * 2 - var(--ds-g-8))))";

test("токени ширини живуть у tokens.css: 560 px і нижня межа 320 px", () => {
  assert.match(strip(TOKENS), /--ds-w-top:560px;--ds-w-top-min:320px;/);
});

test("секція острівця й картки запитів беруть ширину з токена, а не з власного літерала (немає ні 560px, ні 35rem)", () => {
  assert.match(strip(DS), /\.ds-island\[data-top\]\{--_top-w:var\(--ds-w-top\);width:var\(--_top-w\)\}/);
  assert.match(strip(AGENT), /\.island>\.isl-cards\{[^}]*width:min\(var\(--ds-w-top\),calc\(100vw - var\(--ds-g-8\)\)\)/);
  assert.doesNotMatch(strip(DS), /--_top-w:\s*\d/, "літерала в `--_top-w` нема");
  assert.doesNotMatch(strip(AGENT), /35rem|560px/, "в `agent-mode.css` нема ні 35rem, ні 560px");
});

test("C15: при відкритій правій панелі секція й картки вужчають до «вікно − 2 панелі − відступ», не нижче `--ds-w-top-min`; острівець по центру вікна, тож панель не накриває жодного краю", () => {
  const css = strip(AGENT);
  assert.ok(css.includes(`${PANELS} .island>.ds-island[data-top]{--_top-w:${CLAMP}}`), "секція");
  assert.ok(css.includes(`${PANELS} .island>.isl-cards{width:${CLAMP}}`), "картки");
  for (const k of ["with-agent", "with-insp", "with-cmt", "with-mod", "with-hist"]) assert.match(css, new RegExp(`\\.${k}[,)]`), `панель ${k}`);
});

test("правила секції — лише токени ДС і змінні оболонки (`--insp-w`): літералів довжини нема", () => {
  const css = strip(AGENT);
  const rule = css.split("\n").filter((l) => l.startsWith(PANELS)).join("\n");
  assert.ok(rule.length > 100);
  assert.doesNotMatch(rule, /(?<![\w-])\d+(?:\.\d+)?(?:px|rem|em)\b/, "жодного літерала довжини в клампі");
});

test("токен не загубився з вітрини й охоронця токенів: `ds-tokens` знає обидва", () => {
  assert.match(read("tests/ds-tokens.test.mjs"), /"--ds-w-top": "560px", "--ds-w-top-min": "320px"/);
});
