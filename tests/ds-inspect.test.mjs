/* Поля інспектора (спека компонентів, 3.2): числове поле з літерою осі — підпис для читача екрана, крок і межа для
   скрабу, «змінено» — ще й міткою з підписом (М11); поле токена — зразок лише з безпечного кольору, бейдж «не токен».
   Значення скрабу — чиста функція: поріг 4 px (М9), 3 px на крок, Shift × 10, нижня межа. */
import assert from "node:assert/strict";
import test from "node:test";
import { numFieldHTML, tokenFieldHTML, scrubValue, SCRUB_PX, SCRUB_THRESHOLD } from "../app/ds-inspect.js";
import { textOf } from "./_ds-html.mjs";

test("числове поле: літера осі (не для читача), input з підписом, кроком і межею, одиниця; attrs — на input", () => {
  assert.equal(numFieldHTML({ axis: "W", value: "120", unit: "px", label: "Width", min: 0, attrs: 'data-prop="width"' }),
    '<label class="ds-num"><span class="ds-num__axis" aria-hidden="true">W</span><input class="ds-num__input" type="text" inputmode="decimal"'
    + ' value="120" aria-label="Width" data-step="1" data-min="0" autocomplete="off" spellcheck="false" data-prop="width">'
    + '<span class="ds-num__unit" aria-hidden="true">px</span></label>');
  assert.doesNotMatch(numFieldHTML({ axis: "X", label: "X", step: 0.5 }), /data-min|ds-num__unit/);
  assert.match(numFieldHTML({ axis: "X", label: "X", step: 0.5 }), /data-step="0.5"/);
  assert.throws(() => numFieldHTML({ label: "Width" }), /axis/);
  assert.throws(() => numFieldHTML({ axis: "W" }), /label/);
  assert.throws(() => numFieldHTML({ axis: "W", label: "W", step: 0 }), /step/);
});

test("числове поле: «змінено» — тло й мітка з підписом (М11); без підпису — помилка", () => {
  const html = numFieldHTML({ axis: "H", value: "48", label: "Height", changed: true, changedLabel: "Changed here" });
  assert.match(html, /^<label class="ds-num ds-num--changed">/);
  assert.match(html, /<span class="ds-num__mark" role="img" aria-label="Changed here"><\/span><\/label>$/);
  assert.throws(() => numFieldHTML({ axis: "H", label: "H", changed: true }), /changedLabel/);
});

test("поле токена: зразок лише з безпечного кольору, імʼя, бейдж «не токен»; без зразка — без зразка", () => {
  assert.equal(tokenFieldHTML({ swatch: "#7c6cf0", name: "--ds-pin" }),
    '<div class="ds-tokf"><span class="ds-tokf__sw" style="background:#7c6cf0" aria-hidden="true"></span><span class="ds-tokf__name" data-tip-overflow>--ds-pin</span></div>');
  for (const ok of ["oklch(0.62 0.19 280)", "rgb(12, 34, 56)", "var(--ds-accent)"]) assert.match(tokenFieldHTML({ swatch: ok, name: "x" }), /ds-tokf__sw/);
  assert.match(tokenFieldHTML({ name: "13px", badge: { text: "Not a token" } }), /^<div class="ds-tokf"><span class="ds-tokf__name" data-tip-overflow>13px<\/span><span class="ds-badge ds-badge--warn ds-badge--sm">Not a token<\/span><\/div>$/);
  for (const bad of ["red;color:blue", "url(x)", "#12345g", "expression(1)"]) assert.throws(() => tokenFieldHTML({ swatch: bad, name: "x" }), /swatch/);
  assert.throws(() => tokenFieldHTML({}), /name/);
  assert.equal(textOf(tokenFieldHTML({ name: "<b>" })), "&lt;b&gt;");
});

test("scrubValue: до порогу — як було; далі крок на кожні 3 px, Shift × 10, нижня межа, соті", () => {
  assert.deepEqual([SCRUB_PX, SCRUB_THRESHOLD], [3, 4]);
  assert.equal(scrubValue({ v0: 10, dx: 4 }), 10, "4 px — ще не жест (М9)");
  assert.equal(scrubValue({ v0: 10, dx: -4 }), 10);
  assert.equal(scrubValue({ v0: 10, dx: 6 }), 12);
  assert.equal(scrubValue({ v0: 10, dx: 30, step: 0.5 }), 15);
  assert.equal(scrubValue({ v0: 10, dx: 6, shift: true }), 30);
  assert.equal(scrubValue({ v0: 10, dx: -60, min: 0 }), 0);
  assert.equal(scrubValue({ v0: 0.1, dx: 6, step: 0.1 }), 0.3, "без хвоста плаваючої коми");
});
