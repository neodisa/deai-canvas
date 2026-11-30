/* Діалог (спека компонентів, 3.1 і 4): нативний <dialog>, доступна назва, дії з data-ds-value, ширини 440 / 560. */
import assert from "node:assert/strict";
import test from "node:test";
import { dialogHTML } from "../app/ds-dialog.js";
import { textOf } from "./_ds-html.mjs";

const ACTIONS = [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }];

test("діалог: заголовок дає aria-labelledby, хрестик — data-ds-value порожнє, дії — у підвалі", () => {
  const html = dialogHTML({ id: "d1", title: "Delete <page>?", bodyHTML: "<p>Gone for good.</p>", actions: ACTIONS, closeLabel: "Close" });
  assert.match(html, /^<dialog class="ds-dialog" id="d1" aria-labelledby="d1-title">/);
  assert.match(html, /<h2 class="ds-dialog__title" id="d1-title">Delete &lt;page&gt;\?<\/h2>/);
  assert.match(html, /aria-label="Close" data-tip="Close" data-ds-value="">/);
  assert.match(html, /<div class="ds-dialog__body"><p>Gone for good.<\/p><\/div>/, "bodyHTML — довірена розмітка, без екранування");
  assert.match(html, /<footer class="ds-dialog__foot"><button [^>]*data-ds-value="cancel">.*<button type="button" class="ds-btn ds-btn--danger" data-ds-value="delete">/);
  assert.equal(textOf(html), "Delete &lt;page&gt;?Gone for good.CancelDelete");
});

test("діалог без заголовка: aria-label, без шапки й підвалу; широкий — модифікатор", () => {
  const html = dialogHTML({ id: "d2", label: "Command palette", bodyHTML: "x", width: 560 });
  assert.equal(html, '<dialog class="ds-dialog ds-dialog--wide" id="d2" aria-label="Command palette"><div class="ds-dialog__body">x</div></dialog>');
});

test("діалог: id, назва, ширина зі списку, значення кожної дії — обовʼязкові", () => {
  assert.throws(() => dialogHTML({ title: "A" }));
  assert.throws(() => dialogHTML({ id: "d" }));
  assert.throws(() => dialogHTML({ id: "d", title: "A", width: 500 }), RangeError);
  assert.throws(() => dialogHTML({ id: "d", title: "A", actions: [{ label: "OK" }] }));
});
