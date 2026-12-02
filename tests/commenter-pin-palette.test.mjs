/* Пін коментатора (спека пінів 2.2): своя палітра — принцип 6, коментатор не імпортує tokens.css, — але значення ті самі, що в
   дизайн-системі: папір `--ds-pin-paper`, чорнило `--ds-pin-ink`, бурштин «агент чекає» `--ds-warn`. Коментатор живе на чужих
   сторінках, тож копія — у hex (oklch є не в кожному браузері рецензента); тут вона звіряється з токенами. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";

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
