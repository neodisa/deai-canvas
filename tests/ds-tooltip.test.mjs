/* Тултіп (спека компонентів, 3.1 і 4): плашка, текст з атрибутів, «тепла» група — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { tipHTML, tipText, isTruncated, tipDelay, tipSide, TIP_DELAY, TIP_WARM } from "../app/ds-tooltip.js";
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

/** Підробка предка з `closest`: повертає елемент із `data-tip-side`, якщо він є на шляху вгору. */
const under = (side) => ({ closest: (sel) => (sel === "[data-tip-side]" && side !== undefined ? { getAttribute: (n) => (n === "data-tip-side" ? side : null) } : null) });

test("сторона: `data-tip-side` найближчого предка — above / below; відсутній чи сторонній — undefined (тоді `place` ставить під якорем)", () => {
  assert.equal(tipSide(under("above")), "above");
  assert.equal(tipSide(under("below")), "below");
  assert.equal(tipSide(under("left")), undefined, "невідома сторона не доходить до place (він кидає RangeError)");
  assert.equal(tipSide(under(undefined)), undefined);
  assert.equal(tipSide(null), undefined);
  assert.equal(tipSide({}), undefined, "елемент без closest (текстовий вузол)");
});

test("mountTooltips: плашку ставить `placeEl(tip, el, { align: \"center\", side: tipSide(el) })` — сторона не губиться", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/ds-tooltip.js", import.meta.url), "utf8");
  assert.match(src, /placeEl\(tip, el, \{ align: "center", side: tipSide\(el\) \}\);/);
  assert.equal((src.match(/placeEl\(/g) ?? []).length, 1, "єдиний виклик");
});

test("mountTooltips: `env.skip` — піддерево, яке веде ІНША плашка (композер агента), цей монтаж не чіпає; без `skip` — як було", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/ds-tooltip.js", import.meta.url), "utf8");
  assert.match(src, /return el && \(root === doc \|\| root\.contains\(el\)\) && !\(env\.skip && el\.closest\(env\.skip\)\) \? el : null;/);
  assert.equal((src.match(/env\.skip/g) ?? []).length, 3, "умова й дві згадки в докстрінгу/коментарі");
});
