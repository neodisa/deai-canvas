/* Рядок дерева (спека компонентів, 3.2): treeitem з рівнем, вибором і розгорнутістю лише коли є діти; відступ не глибше
   MAX_INDENT; дії — кнопки лише з іконкою; екранування; жодного власного тексту. Дерево, привид і лінія вставки;
   `setExpanded` — стрибок від клавіш (5.4, М3). */
import assert from "node:assert/strict";
import test from "node:test";
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded, MAX_INDENT } from "../app/ds-row.js";
import { textOf } from "./_ds-html.mjs";

test("рядок: treeitem, рівень з 1, вибір, відкрита сторінка, шеврон лише з дітьми, attrs на корені", () => {
  const html = rowHTML({ name: "Budgets", depth: 2, chevron: "open", chevronLabel: "Collapse", selected: true, attrs: 'data-page="p1"' });
  assert.match(html, /^<div class="ds-row" role="treeitem" aria-level="3" aria-selected="true" aria-current="page" aria-expanded="true" tabindex="-1" style="--_d:2" data-page="p1">/);
  assert.match(html, /<button type="button" class="ds-row__chev" tabindex="-1" aria-label="Collapse" data-tip="Collapse">/);
  const leaf = rowHTML({ name: "Leaf" });
  assert.doesNotMatch(leaf, /aria-expanded/);
  assert.match(leaf, /<span class="ds-row__chev ds-row__chev--none" aria-hidden="true"><\/span>/);
  assert.match(rowHTML({ name: "A", tabbable: true }), /tabindex="0"/);
  assert.throws(() => rowHTML({ name: "A", chevron: "closed" }), /chevronLabel/);
  assert.throws(() => rowHTML({ name: "A", chevron: "half", chevronLabel: "x" }));
});

test("рядок: вибраний серед кількох — модифікатор і aria-selected; відступ не глибше MAX_INDENT", () => {
  assert.match(rowHTML({ name: "A", multi: true }), /^<div class="ds-row ds-row--multi" role="treeitem" aria-level="1" aria-selected="true" tabindex/);
  assert.match(rowHTML({ name: "A", multi: true, selected: true }), /^<div class="ds-row" /);
  assert.match(rowHTML({ name: "A", depth: 12 }), new RegExp(`aria-level="13"[^>]*style="--_d:${MAX_INDENT}"`));
  assert.match(rowHTML({ name: "A", depth: "x" }), /aria-level="1"/);
});

test("рядок: назва екранується, тултіп лише коли обрізана; бейджі вкладені; лічильник; дії під курсором", () => {
  const html = rowHTML({ name: "<b>", badges: [{ text: "3", tone: "warn" }], count: 12,
    actions: [{ label: "Page actions", icon: "dots", attrs: 'data-act="pagemenu"' }] });
  assert.match(html, /<span class="ds-row__name" data-tip-overflow>&lt;b&gt;<\/span>/);
  assert.match(html, /class="ds-badge ds-badge--warn ds-badge--sm"/);
  assert.match(html, /<span class="ds-row__count">12<\/span>/);
  assert.match(html, /<span class="ds-row__acts"><button type="button" class="ds-btn ds-btn--ghost ds-btn--xs ds-btn--icon" aria-label="Page actions" data-tip="Page actions" data-act="pagemenu">/);
  assert.equal(textOf(rowHTML({ name: "Budgets", count: 2 })), "Budgets2", "жодного власного тексту");
});

test("дерево, привид і лінія: підпис дерева обовʼязковий; привид і лінія — aria-hidden", () => {
  assert.equal(treeHTML({ label: "Pages", rowsHTML: "<i></i>" }), '<div class="ds-tree" role="tree" aria-label="Pages"><i></i></div>');
  assert.throws(() => treeHTML({}));
  assert.match(rowGhostHTML({ name: "A & B", count: 3 }), /^<div class="ds-row-ghost" aria-hidden="true">.*A &amp; B.*ds-badge--accent/);
  assert.equal(rowLineHTML(), '<div class="ds-row-line" aria-hidden="true"></div>');
});

test("setExpanded: від клавіш — стрибок (перехід шеврона вимкнено на одну зміну стилю), від миші — перехід; рядок без дітей не змінюється", () => {
  const log = [];
  const icon = { style: { set transition(v) { log.push(`transition=${v}`); } }, getBoundingClientRect() { log.push("flush"); } };
  const attrs = { "aria-expanded": "false" };
  const chev = { querySelector: () => icon, setAttribute: (k, v) => log.push(`${k}=${v}`) };
  const row = { hasAttribute: (k) => k in attrs, setAttribute: (k, v) => { attrs[k] = v; log.push(`row ${k}=${v}`); }, querySelector: () => chev };
  setExpanded(row, true, { how: "key", label: "Collapse" });
  assert.deepEqual(log, ["transition=none", "row aria-expanded=true", "aria-label=Collapse", "data-tip=Collapse", "flush", "transition="]);
  log.length = 0;
  setExpanded(row, false);
  assert.deepEqual(log, ["row aria-expanded=false"]);
  setExpanded({ hasAttribute: () => false, setAttribute: () => { throw new Error("leaf changed"); } }, true);
});
