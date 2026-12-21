/* Пін коментатора (спека пінів 2.2): своя палітра — принцип 6, коментатор не імпортує tokens.css, — але значення ті самі, що в
   дизайн-системі: папір `--ds-pin-paper`, чорнило `--ds-pin-ink`, бурштин «агент чекає» `--ds-warn`. Коментатор живе на чужих
   сторінках, тож копія — у hex (oklch є не в кожному браузері рецензента); тут вона звіряється з токенами. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, dsTheme, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";
import { LOGO_BODY_Y, LOGO_TIP_X } from "../app/logo.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SRC = read("commenter/src/comment-layer.js");
const TOKENS = declarations(stripMedia(stripComments(read("app/tokens.css"))), [":root"]);
const ROOT = SRC.match(/\n\s*\.root\{position:fixed;inset:0;[^}]*\}/)[0];
const own = (name) => (ROOT.match(new RegExp(`--${name}:(#[0-9A-Fa-f]{6})`)) || [])[1]?.toLowerCase();
const hexOf = (token) => toHex(oklchToRgb(...oklchArgs(TOKENS.get(token))));

test("копія кольорів піна в .root коментатора дорівнює токенам ДС (папір, чорнило, бурштин)", () => {
  assert.deepEqual({ pp: own("pp"), pi: own("pi"), pa: own("pa") },
    { pp: hexOf("--ds-pin-paper"), pi: hexOf("--ds-pin-ink"), pa: hexOf("--ds-warn") });
});

test("пін стоїть гострим кутом у точці; колір адресата пін більше не фарбує (фіолетового нема)", () => {
  assert.match(SRC, /\.pin\{--pt:var\(--pi\);position:fixed;transform:translate\(0,-100%\);transform-origin:0 100%;/);
  assert.doesNotMatch(SRC, /_audColor|#7C6CF0/i);
});

test("пін агента (спека пінів 2.1) стоїть кінчиком хвоста в точці: --tip і тіло --lb — частки контуру логотипа, на телефоні — від 30 px", () => {
  const r = (v) => String(Math.round(v * 100) / 100);
  assert.ok(SRC.includes(`.pin.lg{--tip:${r(LOGO_TIP_X * 24 / 283)}px;--lh:24px;--lb:${r(LOGO_BODY_Y * 24 / 283)}px;`), "24 px");
  assert.ok(SRC.includes(`.pin.lg{--tip:${r(LOGO_TIP_X * 30 / 283)}px;--lh:30px;--lb:${r(LOGO_BODY_Y * 30 / 283)}px}`), "телефон, 30 px");
  assert.match(SRC, /transform:translate\(calc\(0px - var\(--tip\)\),-100%\);transform-origin:var\(--tip\) 100%;/);
  assert.equal((SRC.match(/transform:translate\(calc\(0px - var\(--tip\)\),-100%\)/g) || []).length, 3, "спокій, ховер і вибір — довкола кінчика");
  assert.match(SRC, /\.pin\.lg \.lgf\{fill:var\(--pi\);stroke:var\(--pp\);/, "чорнило з кільцем паперу");
  assert.match(SRC, /\.pin\.lg\.ask \.lgf\{fill:var\(--pa\)\}/, "бурштин, коли агент чекає");
});

test("менше руху (спека пінів 2.3, рішення контролера 04.12.2026): пін лишає згасання тону — фон, колір і заливку силуету, — зникає лише transform", () => {
  assert.ok(SRC.includes("@media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}"), "transform прибрано, кольори згасають");
  assert.match(SRC, /\.pin\.lg \.lgf\{[^}]*transition:fill \.32s ease-out\}/, "заливка силуету згасає, як фон круглого піна");
  assert.doesNotMatch(SRC, /\.lgf\{[^}]*transition:none/, "заливку не вимикають і під «менше руху»");
});

test("підказка піна (спека пінів 2.7) — картка ДС: поверхня, текст і рамка — копії токенів; номер — бульбашка 20 у тоні й формі піна; стану нема", () => {
  const t = dsTheme(read("app/tokens.css"));
  const POP = SRC.match(/\n\s*\.pinpop\{[^}]*\}/)[0];
  const copy = (name) => (POP.match(new RegExp(`--${name}:(#[0-9a-f]{6})`)) || [])[1];
  assert.deepEqual({ ov: copy("ov"), f1: copy("f1") }, { ov: toHex(t.rgb("--ds-bg-overlay")), f1: toHex(t.rgb("--ds-fg-1")) });
  assert.ok(POP.includes(`inset 0 0 0 1px rgba(${t.rgb("--ds-fg-1").join(",")},.1)`), "рамка — --ds-line-1: fg-1 на 7 % + 6 % × контраст 0.5");
  assert.match(SRC, /\.pinpop \.bub\{flex:none;display:inline-flex;[^}]*min-width:20px;height:20px;padding:0 3px;\s*border-radius:999px 999px 999px 2px;/, "кругла — як .ds-bubble");
  assert.ok(SRC.includes(`justify-content:center;height:${Math.round(LOGO_BODY_Y * 20 / 283 * 100) / 100}px}`), "номер силуету — у тілі логотипа (20 px)");
  const pop = SRC.slice(SRC.indexOf("_showPinPop(pin, c) {"), SRC.indexOf("_hidePinPop() {"));
  assert.match(pop, /pin\.classList\.contains\('ask'\) \? ' ask' : pin\.classList\.contains\('fresh'\) \|\| pin\.classList\.contains\('agent'\) \|\| pin\.classList\.contains\('work'\) \? ' ink' : ''/, "тон — з класів піна");
  assert.match(pop, /pin\.classList\.contains\('lg'\) \? `<span class="bub lg\$\{tone\}">\$\{bubbleSVG\(n\)\}/, "форма — з піна: силует у агента");
  assert.doesNotMatch(pop, /badge|'open'|>open<|resolved|class="seq"/, "бейджа стану й старого номера нема");
});
