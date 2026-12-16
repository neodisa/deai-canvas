/* Правила `app/ds.css` (спека компонентів, 2.4–2.5): лише токени, простір `.ds-*`, стани парою з примусом вітрини,
   переміщення множаться на `--ds-move`. Кожне правило спершу ловиться на зразку — щоб зелений результат на справжньому
   файлі щось означав. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { braceViolation, cssViolations, literals } from "./_ds-css.mjs";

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

/* ───── 1c: що можна переводити (спека компонентів, 5.1 М1, М2, М5) ───── */
import { TRANSITION_EXCEPTIONS } from "./_ds-css.mjs";

test("зразки: transition — лише transform, opacity, display, overlay; інше — лише названим винятком", () => {
  assert.deepEqual(kinds(".ds-a{transition:background-color var(--ds-d-1) var(--ds-ease-out)}"), ["transition"], "плавне наведення (М1)");
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) var(--ds-ease-out),box-shadow var(--ds-d-1) var(--ds-ease-out)}"), ["transition"], "плавне кільце (М2)");
  assert.deepEqual(kinds(".ds-a{transition-property:color}"), ["transition"]);
  assert.deepEqual(kinds(".ds-a{transition:all var(--ds-d-1) var(--ds-ease-out)}"), ["transition"]);
  assert.deepEqual(kinds(".ds-a{transition:width var(--ds-d-2) var(--ds-ease-out)}"), ["transition"], "ширина — лише як названий виняток (М5)");
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) var(--ds-ease-in),transform var(--ds-d-1) var(--ds-ease-in),"
    + "display var(--ds-d-1) allow-discrete,overlay var(--ds-d-1) allow-discrete}"), []);
  assert.deepEqual(kinds(".ds-a{transition:none}"), []);
  assert.deepEqual(kinds(".ds-seg__thumb{transition:transform var(--ds-d-2) var(--ds-ease-out),width var(--ds-d-2) var(--ds-ease-out)}"), []);
  assert.deepEqual(kinds(".ds-reply__ta{transition:min-height calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)}"), []);
  assert.deepEqual(kinds(".ds-reply{transition:min-height var(--ds-d-2) var(--ds-ease-out)}"), ["transition"], "виняток — лише для свого селектора");
});

test("винятки М5 названо поіменно й лише для класів компонентів", () => {
  assert.deepEqual(Object.keys(TRANSITION_EXCEPTIONS), [".ds-seg__thumb", ".ds-reply__ta", ".ds-reply__foot"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-seg__thumb"], ["width"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-reply__ta"], ["min-height"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-reply__foot"], ["grid-template-rows"]);
});

/* ───── 2a: кроки @keyframes (дихання стану агента на вкладці) ───── */
test("зразки: кроки @keyframes — значення перевіряються, простір і примус ні; назва анімації — лише ds-*", () => {
  assert.deepEqual(kinds("@keyframes ds-a{to{opacity:var(--_low)}}"), []);
  assert.deepEqual(kinds("@keyframes ds-a{from,50%{opacity:1}to{opacity:.4}}"), ["literal"]);
  assert.deepEqual(kinds("@keyframes ds-a{to{transform:translateX(var(--_x))}}"), ["move"]);
  assert.deepEqual(kinds("@keyframes spin{to{opacity:0}}"), ["keyframes"]);
  assert.deepEqual(kinds("from{color:var(--ds-fg-1)}.x{color:var(--ds-fg-1)}"), ["scope"], "поза @keyframes крок не рятує сусіда");
});

/* ───── дужки: зайва `}` у правилі парсер правил читає як кінець блоку, і жодне правило не скаржиться, а браузер губить решту файлу ───── */
test("зразки: braceViolation — зайва `}` з номером рядка, незакрита `{`; дужки в коментарях і рядках не рахуються", () => {
  assert.equal(braceViolation(".ds-a{color:var(--ds-fg-1)}"), null);
  assert.equal(braceViolation(".ds-a{color:var(--ds-fg-1)}}"), "stray } at line 1");
  assert.equal(braceViolation(".ds-a{color:var(--ds-fg-1)}\n.ds-b{color:var(--ds-fg-1)}\n}"), "stray } at line 3");
  assert.equal(braceViolation("/* зайва }\nу коментарі */\n.ds-a{color:var(--ds-fg-1)}\n}"), "stray } at line 4");
  assert.equal(braceViolation(".ds-a{color:var(--ds-fg-1)}\n/* не закрито }"), "unterminated comment at line 2");
  assert.equal(braceViolation(".ds-a{color:var(--ds-fg-1)"), "1 unclosed {");
  assert.equal(braceViolation("@media (min-width:1px){.ds-a{color:var(--ds-fg-1)}"), "1 unclosed {");
  assert.equal(braceViolation("/* { } } { */.ds-a::after{content:\"}{\"}.ds-b::after{content:'}'}"), null);
  assert.equal(braceViolation(".ds-a::after{content:\"\\\"{\"}"), null, "екранована лапка не закриває рядок");
});

test("app/ds.css, app/styles.css, app/agent-mode.css і app/tokens.css: фігурні дужки збалансовані, коментарі закриті", () => {
  for (const file of ["ds.css", "styles.css", "agent-mode.css", "tokens.css"]) assert.equal(braceViolation(readFileSync(new URL(`../app/${file}`, import.meta.url), "utf8")), null, file);
});
