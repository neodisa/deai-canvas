/* Поле вводу (спека компонентів, 3.1): `aria-label` обовʼязковий, стани invalid / disabled, `attrs` — на `<input>`. */
import assert from "node:assert/strict";
import test from "node:test";
import { fieldHTML } from "../app/ds-field.js";

test("поле: aria-label обовʼязковий; invalid / disabled; attrs — на input; тип — з переліку", () => {
  assert.throws(() => fieldHTML({ placeholder: "Filter" }));
  assert.throws(() => fieldHTML({ label: "A", type: "date" }), RangeError);
  const html = fieldHTML({ label: "Filter pages", value: '"x"', placeholder: "<p>", attrs: 'id="flt"' });
  assert.match(html, /<input class="ds-field__input" type="text" value="&quot;x&quot;" placeholder="&lt;p&gt;" aria-label="Filter pages" id="flt">/);
  const bad = fieldHTML({ label: "Name", invalid: true });
  assert.match(bad, /class="ds-field ds-field--invalid"/);
  assert.match(bad, /aria-invalid="true"/);
  const off = fieldHTML({ label: "Name", disabled: true });
  assert.match(off, /^<label class="ds-field" aria-disabled="true">/);
  assert.match(off, / disabled>/);
});
