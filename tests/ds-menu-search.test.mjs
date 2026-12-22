/* Меню ДС із пошуком (D1): клавіші — чиста функція; рядки — ролі, вибране, активне, екранування. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { searchKey, searchListHTML, searchMenuHTML } from "../app/ds-menu.js";

const GROUPS = [
  { title: "Мої · 2", items: [{ label: "<a>", why: "\"b\" & c", checked: true, attrs: 'data-n="0"' }, { label: "d" }] },
  { title: "repo · 1", items: [{ label: "e", checked: false }] },
];

test("клавіші: стрілки по колу, Enter перемикає активний, Esc і Tab закривають, решта — полю", () => {
  const s = { count: 3, index: 0 };
  assert.deepEqual(searchKey(s, "ArrowDown"), { focus: 1 });
  assert.deepEqual(searchKey(s, "ArrowUp"), { focus: 2 });
  assert.deepEqual(searchKey({ count: 3, index: 2 }, "ArrowDown"), { focus: 0 });
  assert.deepEqual(searchKey({ count: 3, index: 1 }, "Enter"), { run: 1 });
  assert.deepEqual(searchKey(s, "Escape"), { close: "esc" });
  assert.deepEqual(searchKey(s, "Tab"), { close: "tab" });
  for (const key of ["a", " ", "Home", "End", "ArrowLeft"]) assert.equal(searchKey(s, key), null, key);
  assert.equal(searchKey({ count: 0 }, "Enter"), null);
  assert.deepEqual(searchKey({ count: 0 }, "Escape"), { close: "esc" });
});

test("список: групи, наскрізні номери, вибране й активне; чужий текст екранований", () => {
  const html = searchListHTML({ id: "m", groups: GROUPS, active: 2, notes: ["<b>"] });
  assert.equal((html.match(/role="option"/g) || []).length, 3);
  assert.match(html, /id="m-0" [^>]*aria-selected="true" data-n="0">/);
  assert.match(html, /id="m-2" [^>]*aria-selected="false" data-active>/);
  assert.equal((html.match(/data-active/g) || []).length, 1);
  assert.match(html, /&lt;a&gt;<span class="ds-menu__why">&quot;b&quot; &amp; c<\/span>/);
  assert.match(html, /role="status">&lt;b&gt;</);
  assert.equal((html.match(/ds-menu__sep/g) || []).length, 1);
  assert.throws(() => searchListHTML({}));
});

test("позначку видно лише у вибраного, активний пункт — підсвічений", () => {
  const css = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  assert.match(css, /\.ds-menu__item\[aria-selected="false"\] \.ds-menu__check\{visibility:hidden\}/);
  assert.match(css, /\.ds-menu__item\[data-active\]\{background:var\(--ds-hover\)\}/);
});

test("поповер: поле — combobox, що керує списком; без id чи підпису — відмова", () => {
  const html = searchMenuHTML({ id: "m", label: "Скіли", inputId: "q", placeholder: "Знайти", value: '"x', listHTML: "<i></i>" });
  assert.match(html, /^<div class="ds-menu ds-menu--search" id="m" popover="auto" role="dialog" aria-label="Скіли">/);
  assert.match(html, /id="q" type="search" value="&quot;x"[^>]*role="combobox"[^>]*aria-controls="m-list"/);
  assert.match(html, /id="m-list" role="listbox" aria-multiselectable="true"[^>]*><i><\/i><\/div><\/div>$/);
  assert.doesNotMatch(searchMenuHTML({ id: "m", label: "Скіли", inputId: "q", popover: false }), /popover=/);
  assert.throws(() => searchMenuHTML({ label: "a", inputId: "q" }));
  assert.throws(() => searchMenuHTML({ id: "m", inputId: "q" }));
});
