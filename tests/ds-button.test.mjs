/* Кнопка і кнопка з меню (спека компонентів, 3.1): вид і розмір — модифікатори, стан — ARIA, жодного власного тексту. */
import assert from "node:assert/strict";
import test from "node:test";
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "../app/ds-button.js";
import { textOf, classOf } from "./_ds-html.mjs";

test("кнопка: вид і розмір — модифікатори; типова — без модифікатора; невідоме — помилка", () => {
  assert.equal(classOf(buttonHTML({ label: "A" })), "ds-btn");
  for (const kind of BUTTON_KINDS.filter((k) => k !== "default")) assert.equal(classOf(buttonHTML({ label: "A", kind })), `ds-btn ds-btn--${kind}`);
  assert.equal(classOf(buttonHTML({ label: "A", size: "xs" })), "ds-btn ds-btn--xs");
  assert.throws(() => buttonHTML({ label: "A", kind: "huge" }), RangeError);
  assert.throws(() => buttonHTML({ label: "A", size: "lg" }), RangeError);
  assert.match(buttonHTML({ label: "A" }), /^<button type="button" /);
});
test("кнопка: текст лише від викликача і екранований", () => {
  const html = buttonHTML({ label: "<b>Publish</b>", kbd: "⌘P" });
  assert.equal(textOf(html), "&lt;b&gt;Publish&lt;/b&gt;⌘P");
  assert.equal(textOf(buttonHTML({})), "");
});
test("кнопка лише з іконкою: потрібні іконка і label; label стає aria-label і тултіпом", () => {
  assert.throws(() => buttonHTML({ label: "Search", iconOnly: true }));
  assert.throws(() => buttonHTML({ icon: "search", iconOnly: true }));
  const html = buttonHTML({ label: "Search", icon: "search", iconOnly: true, kbd: "⌘K" });
  assert.match(html, /aria-label="Search" data-tip="Search" data-tip-kbd="⌘K"/);
  assert.equal(textOf(html), "");
  assert.match(classOf(html), /ds-btn--icon/);
});
test("кнопка: pressed / expanded — ARIA, disabled — атрибут, attrs — на кнопку", () => {
  assert.match(buttonHTML({ label: "A", pressed: true }), /aria-pressed="true"/);
  assert.match(buttonHTML({ label: "A", pressed: false }), /aria-pressed="false"/);
  assert.doesNotMatch(buttonHTML({ label: "A" }), /aria-pressed|aria-expanded/);
  assert.match(buttonHTML({ label: "A", expanded: true }), /aria-expanded="true"/);
  assert.match(buttonHTML({ label: "A", disabled: true }), / disabled>/);
  assert.match(buttonHTML({ label: "A", attrs: 'id="pub" data-act="publish"' }), /^<button [^>]*id="pub" data-act="publish">/);
});
test("кнопка з меню: обгортка, кнопка меню з aria-haspopup / aria-expanded і підписом", () => {
  const html = splitButtonHTML({ main: { label: "Publish", kind: "primary", attrs: 'id="pub"' }, menuLabel: "Publish options", attrs: 'data-x="1"' });
  assert.match(html, /^<span class="ds-split" data-x="1">/);
  assert.match(html, /id="pub"/);
  assert.match(html, /aria-label="Publish options"[^>]*aria-expanded="false"[^>]*aria-haspopup="menu"/);
  assert.equal((html.match(/ds-btn--primary/g) || []).length, 2);
  assert.throws(() => splitButtonHTML({ main: { label: "A" } }));
});
