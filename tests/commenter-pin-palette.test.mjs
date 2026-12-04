/* Пін коментатора (спека пінів 2.2): своя палітра — принцип 6, коментатор не імпортує tokens.css, — але значення ті самі, що в
   дизайн-системі: папір `--ds-pin-paper`, чорнило `--ds-pin-ink`, бурштин «агент чекає» `--ds-warn`. Коментатор живе на чужих
   сторінках, тож копія — у hex (oklch є не в кожному браузері рецензента); тут вона звіряється з токенами. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";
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
