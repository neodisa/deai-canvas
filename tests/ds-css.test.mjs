/* Правила `app/ds.css` (спека компонентів, 2.4–2.5): лише токени, простір `.ds-*`, стани парою з примусом вітрини,
   переміщення множаться на `--ds-move`. Кожне правило спершу ловиться на зразку — щоб зелений результат на справжньому
   файлі щось означав. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { cssViolations, literals } from "./_ds-css.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
const kinds = (css) => cssViolations(css).map((v) => v.split(":")[0].split(" ")[0]);

test("зразки: кожне правило ловить своє порушення", () => {
  assert.deepEqual(kinds(".x{color:var(--ds-fg-1)}"), ["scope"]);
  assert.deepEqual(kinds(".ds-a{color:#fff}"), ["color"]);
  assert.deepEqual(kinds(".ds-a{color:oklch(.5 .1 30)}"), ["color", "literal", "literal", "literal"]);
  assert.deepEqual(kinds(".ds-a{height:30px}"), ["literal"]);
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) ease}"), ["easing"]);
  assert.deepEqual(kinds(".ds-a{transition:opacity .2s var(--ds-ease-out)}"), ["literal"]);
  assert.deepEqual(kinds(".ds-a:hover{color:var(--ds-fg-1)}"), ["force"]);
  assert.deepEqual(kinds(".ds-a:focus-within{color:var(--ds-fg-1)}"), ["force"]);
  assert.deepEqual(kinds(".ds-a{transform:translateY(var(--_lift))}"), ["move"]);
  assert.deepEqual(kinds(".ds-a{--ds-fg-1:red}"), ["token-def"]);
  assert.deepEqual(kinds(".ds-a{--_c:#fff}"), ["private-type"]);
  assert.deepEqual(kinds(".ds-a{--_t:120ms}"), ["private-type"]);
});

test("зразки: дозволене не ловиться", () => {
  assert.deepEqual(cssViolations(
    ".ds-a{--_h:220px;--_mix:40%;height:var(--_h);padding:0 var(--ds-g-4);box-shadow:inset 0 0 0 1px var(--ds-line-1);"
    + "outline:2px solid var(--ds-focus);outline-offset:-1px;width:100%;"
    + "background:color-mix(in oklch,var(--ds-accent) var(--_mix),transparent);transform:scale(calc(1 - var(--_p)*var(--ds-move)))}"
    + '.ds-a:is(:hover,[data-ds-force~="hover"]){color:var(--ds-fg-1)}'
    + '.ds-a:is(:focus-within,[data-ds-force~="focus"]){color:var(--ds-fg-1)}'), []);
  assert.deepEqual(literals("calc(var(--ds-r-2) + var(--_pad))"), []);
});

test("app/ds.css дотримується правил", () => {
  assert.match(CSS, /\.ds-[a-z][^{]*\{/, "у ds.css немає жодного правила `.ds-*` — охоронцю нічого стерегти");
  assert.deepEqual(cssViolations(CSS), []);
});

test("зразки: правила всередині @starting-style і @media перевіряються так само", () => {
  assert.deepEqual(kinds("@starting-style{.ds-a:popover-open{transform:translateY(var(--_lift))}}"), ["move"]);
  assert.deepEqual(kinds("@media (prefers-reduced-motion:reduce){.ds-a{color:#000}}"), ["color"]);
  assert.deepEqual(kinds("@starting-style{.ds-a:popover-open{opacity:0;transform:translateY(calc(var(--_lift)*var(--ds-move)))}}"), []);
});
