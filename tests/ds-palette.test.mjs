/* Палітра ⌘K (спека компонентів, 3.1 і 4): combobox + listbox, обраний рядок — aria-activedescendant, порожньо —
   emptyText; курсор — чиста palMove. */
import assert from "node:assert/strict";
import test from "node:test";
import { paletteHTML, paletteListHTML, palMove } from "../app/ds-palette.js";
import { textOf } from "./_ds-html.mjs";

const GROUPS = [
  { label: "Go to", items: [{ id: "page", label: "Open page…", icon: "page", kbd: "⌘P" }, { id: "flow", label: "Flow", icon: "flow" }] },
  { label: "Empty", items: [] },
  { label: "Publish", items: [{ id: "pub", label: "<Publish>", icon: "up", hint: "to Vercel" }] },
];

test("палітра: combobox керує listbox, обраний — aria-activedescendant; id і label обовʼязкові", () => {
  const html = paletteHTML({ id: "p", label: "Commands", query: '"x"', placeholder: "Type a command", groups: GROUPS, cursor: 2 });
  assert.match(html, /role="combobox" aria-expanded="true" aria-controls="p-list" aria-autocomplete="list" aria-label="Commands" aria-activedescendant="p-opt-2" value="&quot;x&quot;" placeholder="Type a command"/);
  assert.match(html, /<div class="ds-pal__list" id="p-list" role="listbox" aria-label="Commands">/);
  assert.throws(() => paletteHTML({ label: "A" }));
  assert.throws(() => paletteHTML({ id: "p" }));
});

test("список: групи з заголовками (порожні пропущено), рядки з наскрізними id, один обраний; окремого шару підсвітки нема", () => {
  const html = paletteListHTML({ id: "p", groups: GROUPS, cursor: 1 });
  assert.match(html, /^<div class="ds-pal__group"/, "підсвітка — тло обраного рядка, без руху (спека 5.3)");
  assert.equal((html.match(/role="group"/g) || []).length, 2);
  assert.deepEqual([...html.matchAll(/id="(p-opt-\d)"/g)].map((m) => m[1]), ["p-opt-0", "p-opt-1", "p-opt-2"]);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(html, /id="p-opt-1" aria-selected="true" data-id="flow"/);
  assert.equal(textOf(html), "Go toOpen page…⌘PFlowPublish&lt;Publish&gt;to Vercel");
});

test("нічого не знайдено — лише emptyText, без підсвітки й без activedescendant", () => {
  assert.equal(paletteListHTML({ id: "p", groups: [], emptyText: "No <results>" }), '<div class="ds-pal__empty">No &lt;results&gt;</div>');
  assert.doesNotMatch(paletteHTML({ id: "p", label: "C", groups: [] }), /aria-activedescendant/);
});

test("palMove: ↓ ↑ по колу; інші клавіші й порожній список — null", () => {
  assert.equal(palMove(3, 0, "ArrowDown"), 1);
  assert.equal(palMove(3, 2, "ArrowDown"), 0);
  assert.equal(palMove(3, 0, "ArrowUp"), 2);
  assert.equal(palMove(3, 0, "Home"), null);
  assert.equal(palMove(0, 0, "ArrowDown"), null);
});
