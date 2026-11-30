/* Панель і ручка ширини (спека компонентів, 3.2): aside з підписом-заголовком, `hidden` — закрита, хрестик лише з
   підписом; ручка — фокусований separator зі значенням (ARIA). */
import assert from "node:assert/strict";
import test from "node:test";
import { panelHTML, gripHTML, setPanelOpen } from "../app/ds-panel.js";
import { textOf } from "./_ds-html.mjs";

test("панель: aside з підписом-заголовком, hidden коли закрита, хрестик лише з підписом, attrs на корені, лівий бік", () => {
  const html = panelHTML({ title: "Comments", bodyHTML: "<p>x</p>", closeLabel: "Close panel", attrs: 'id="p"' });
  assert.match(html, /^<aside class="ds-panel" aria-label="Comments" id="p"><div class="ds-panel__inner"><div class="ds-panel__head"><h2 class="ds-panel__title">Comments<\/h2>/);
  assert.match(html, /aria-label="Close panel" data-tip="Close panel" data-ds-panel="close">/);
  assert.match(html, /<div class="ds-panel__body"><p>x<\/p><\/div>/);
  assert.match(panelHTML({ title: "A", open: false }), /^<aside class="ds-panel" aria-label="A" hidden>/);
  assert.match(panelHTML({ title: "A", side: "left" }), /^<aside class="ds-panel ds-panel--left"/);
  assert.doesNotMatch(panelHTML({ title: "A" }), /ds-btn/);
  assert.throws(() => panelHTML({}));
  assert.throws(() => panelHTML({ title: "A", side: "top" }));
  assert.equal(textOf(panelHTML({ title: "<A>" })), "&lt;A&gt;", "лише текст викликача, екранований");
});

test("ручка ширини: separator зі значенням, фокусована; без підпису чи числа — помилка", () => {
  assert.equal(gripHTML({ label: "Panel width", now: 246, min: 200, max: 480 }),
    '<div class="ds-grip" role="separator" aria-orientation="vertical" aria-label="Panel width" tabindex="0" aria-valuenow="246" aria-valuemin="200" aria-valuemax="480"></div>');
  assert.throws(() => gripHTML({ now: 1, min: 0, max: 2 }));
  assert.throws(() => gripHTML({ label: "x", now: 1, min: 0 }));
});

test("setPanelOpen: відкриття — з появою (data-ds-enter лише на мить зміни стилю), закриття — лише hidden, той самий стан — нічого", () => {
  const log = [];
  const panel = { hidden: true, attrs: new Set(),
    setAttribute(k) { this.attrs.add(k); }, removeAttribute(k) { this.attrs.delete(k); },
    querySelector: (s) => (s === ".ds-panel__inner" ? inner : null) };
  const inner = { getBoundingClientRect: () => { log.push(`flush enter=${panel.attrs.has("data-ds-enter")} hidden=${panel.hidden}`); return {}; } };
  setPanelOpen(panel, true);
  assert.deepEqual(log, ["flush enter=true hidden=false"], "стиль береться з атрибутом і вже без hidden");
  assert.deepEqual([panel.hidden, [...panel.attrs]], [false, []], "атрибут знято одразу");
  setPanelOpen(panel, true);
  assert.equal(log.length, 1, "уже відкрита — нічого");
  setPanelOpen(panel, false);
  assert.deepEqual([panel.hidden, log.length], [true, 1], "закриття — без примусового стилю");
  setPanelOpen(panel, false);
  assert.equal(panel.hidden, true);
});
