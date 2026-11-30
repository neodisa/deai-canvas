/* Тултіп (спека компонентів, 3.1 і 4): плашка, текст з атрибутів, «тепла» група — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { tipHTML, tipText, isTruncated, tipDelay, TIP_DELAY, TIP_WARM } from "../app/ds-tooltip.js";
import { textOf } from "./_ds-html.mjs";

/** Підробка елемента: лише те, що читають `tipText` і `isTruncated`. */
const fake = ({ attrs = {}, text = "", scroll = 10, client = 10 }) => ({
  getAttribute: (n) => attrs[n] ?? null,
  hasAttribute: (n) => n in attrs,
  textContent: text,
  scrollWidth: scroll,
  clientWidth: client,
});

test("плашка: role=tooltip, текст екранований, клавіша — ds-kbd", () => {
  const html = tipHTML({ text: "<Search>", kbd: "⌘K" });
  assert.match(html, /^<div class="ds-tip" role="tooltip"><span class="ds-tip__text">&lt;Search&gt;<\/span><kbd class="ds-kbd">⌘K<\/kbd><\/div>$/);
  assert.equal(textOf(tipHTML({ text: "A" })), "A");
});

test("текст: data-tip; data-tip-overflow — лише коли обрізано; інакше порожньо", () => {
  assert.equal(tipText(fake({ attrs: { "data-tip": "Search" } })), "Search");
  assert.equal(tipText(fake({ attrs: { "data-tip-overflow": "" }, text: " Budgets 2026 ", scroll: 200, client: 120 })), "Budgets 2026");
  assert.equal(tipText(fake({ attrs: { "data-tip-overflow": "" }, text: "Short" })), "");
  assert.equal(tipText(fake({})), "");
  assert.equal(tipText(null), "");
  assert.equal(isTruncated(fake({ scroll: 11, client: 10 })), true);
});

test("затримка: перший показ — TIP_DELAY; поки видно або ще TIP_WARM після — одразу", () => {
  assert.equal(TIP_DELAY, 500);
  assert.equal(TIP_WARM, 300);
  assert.equal(tipDelay({ now: 1000 }), TIP_DELAY);
  assert.equal(tipDelay({ now: 1000, visible: true }), 0);
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 + 1 }), 0);
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 }), TIP_DELAY, "межа: тепло скінчилось");
});
