/* Сегмент (спека компонентів, 3.1 і 4): radiogroup, один обраний, видима причина вимкненого; клавіші APG — `segKey`. */
import assert from "node:assert/strict";
import test from "node:test";
import { segmentHTML, segKey } from "../app/ds-segment.js";
import { textOf } from "./_ds-html.mjs";

test("сегмент: radiogroup з підписом, рівно один обраний із tabindex 0, причина вимкненого видима", () => {
  const html = segmentHTML({ label: "Mode", items: [{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C", disabled: true, why: "one page" }], value: "b", attrs: 'id="mode"' });
  assert.match(html, /^<div class="ds-seg" role="radiogroup" aria-label="Mode" id="mode">/);
  assert.equal((html.match(/aria-checked="true"/g) || []).length, 1);
  assert.match(html, /aria-checked="true" tabindex="0" data-value="b"/);
  assert.equal((html.match(/tabindex="-1"/g) || []).length, 2);
  assert.match(html, /data-value="c" disabled>/);
  assert.equal(textOf(html), "ABCone page");
  assert.throws(() => segmentHTML({ items: [] }));
  assert.throws(() => segmentHTML({ label: "D", items: [{ value: "x", icon: "desktop" }] }));
  assert.match(segmentHTML({ label: "D", items: [{ value: "x", icon: "desktop", tip: "Desktop" }] }), /ds-seg__item--icon"[^>]*aria-label="Desktop" data-tip="Desktop"/);
});
test("segKey: стрілки по колу, повз вимкнені, Home / End, інші клавіші — null", () => {
  const items = [{ value: "a" }, { value: "b", disabled: true }, { value: "c" }];
  assert.equal(segKey(items, "a", "ArrowRight"), "c");
  assert.equal(segKey(items, "c", "ArrowRight"), "a");
  assert.equal(segKey(items, "a", "ArrowLeft"), "c");
  assert.equal(segKey(items, "c", "ArrowUp"), "a");
  assert.equal(segKey(items, "c", "Home"), "a");
  assert.equal(segKey(items, "a", "End"), "c");
  assert.equal(segKey(items, null, "ArrowRight"), "a");
  assert.equal(segKey(items, null, "ArrowLeft"), "c");
  assert.equal(segKey(items, "a", "Enter"), null);
  assert.equal(segKey([{ value: "a", disabled: true }], "a", "ArrowRight"), null);
});
