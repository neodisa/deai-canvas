/* Меню (спека компонентів, 3.1 і 4): ролі APG, позначка, причина вимкненого, екранування; клавіші — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { menuHTML, triggerKey, menuKey } from "../app/ds-menu.js";
import { textOf } from "./_ds-html.mjs";

const ITEMS = [
  { type: "header", label: "Page" },
  { label: "Rename", icon: "pencil", kbd: "F2", attrs: 'data-value="rename"' },
  { type: "check", label: "Show grid", checked: true },
  { type: "check", label: "Snap", checked: false },
  { type: "sep" },
  { label: "Publish", disabled: true, why: "Nothing changed" },
  { label: "<Delete>", icon: "trash", danger: true },
];

test("меню: popover, role=menu з підписом, attrs на корінь; id і label обовʼязкові", () => {
  const html = menuHTML({ id: "m1", label: "Page actions", items: ITEMS, attrs: 'data-x="1"' });
  assert.match(html, /^<div class="ds-menu" id="m1" popover="auto" role="menu" aria-label="Page actions" data-x="1">/);
  assert.throws(() => menuHTML({ label: "A" }));
  assert.throws(() => menuHTML({ id: "m" }));
  assert.throws(() => menuHTML({ id: "m", label: "A", items: [{ type: "link", label: "x" }] }), RangeError);
});

test("меню: пункти — кнопки з roving tabindex, позначка — menuitemcheckbox, вимкнений — aria-disabled з причиною", () => {
  const html = menuHTML({ id: "m1", label: "Page actions", items: ITEMS });
  assert.equal((html.match(/role="menuitem"/g) || []).length, 3);
  assert.equal((html.match(/role="menuitemcheckbox"/g) || []).length, 2);
  assert.equal((html.match(/<button type="button" role="menuitem[^"]*" class="ds-menu__item[^"]*" tabindex="-1"/g) || []).length, 5);
  assert.match(html, /role="menuitemcheckbox" class="ds-menu__item" tabindex="-1" aria-checked="true"/);
  assert.match(html, /aria-checked="false"/);
  assert.match(html, /tabindex="-1" aria-disabled="true">/);
  assert.match(html, /class="ds-menu__item ds-menu__item--danger"/);
  assert.match(html, /data-value="rename">/);
  assert.match(html, /<div class="ds-menu__sep" role="separator"><\/div>/);
  assert.match(html, /<div class="ds-menu__head" role="presentation">Page<\/div>/);
  assert.equal(textOf(html), "PageRenameF2Show gridSnapPublishNothing changed&lt;Delete&gt;");
});

test("triggerKey: Enter / Space / ↓ — перший пункт, ↑ — останній, без пунктів чи інша клавіша — null", () => {
  assert.equal(triggerKey("Enter", 4), 0);
  assert.equal(triggerKey(" ", 4), 0);
  assert.equal(triggerKey("ArrowDown", 4), 0);
  assert.equal(triggerKey("ArrowUp", 4), 3);
  assert.equal(triggerKey("a", 4), null);
  assert.equal(triggerKey("ArrowDown", 0), null);
});

test("menuKey: ↑ ↓ по колу, Home / End, літера, Enter виконує лише живий пункт, Esc і Tab закривають", () => {
  const s = { labels: ["Rename", "Show grid", "Snap", "Publish"], disabled: [false, false, false, true], index: 0 };
  assert.deepEqual(menuKey(s, "ArrowDown"), { focus: 1 });
  assert.deepEqual(menuKey({ ...s, index: 3 }, "ArrowDown"), { focus: 0 });
  assert.deepEqual(menuKey(s, "ArrowUp"), { focus: 3 });
  assert.deepEqual(menuKey({ ...s, index: 2 }, "Home"), { focus: 0 });
  assert.deepEqual(menuKey(s, "End"), { focus: 3 });
  assert.deepEqual(menuKey(s, "s"), { focus: 1 });
  assert.deepEqual(menuKey({ ...s, index: 1 }, "S"), { focus: 2 }, "наступний на ту саму літеру");
  assert.deepEqual(menuKey(s, "z"), null);
  assert.deepEqual(menuKey(s, "Enter"), { run: 0 });
  assert.deepEqual(menuKey({ ...s, index: 3 }, " "), null, "вимкнений не виконується");
  assert.deepEqual(menuKey(s, "Escape"), { close: "esc" });
  assert.deepEqual(menuKey(s, "Tab"), { close: "tab" });
  assert.deepEqual(menuKey(s, "Shift"), null);
});
