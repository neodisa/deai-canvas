/* Меню ДС, етап B1: пункти `radio` (вибір одного в групі) і сторона відкриття `side` (острівець відкриває меню над собою). Клавіші й виконання в DOM —
   живий `island-b1`; тут — розмітка, чиста `radioChecks`, перевірки входу, вітрина, джерело. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { menuHTML, radioChecks, MENU_TYPES, MENU_SIDES } from "../app/ds-menu.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const MODES = [
  { type: "radio", label: "Element", checked: true, group: "mode", attrs: 'data-value="element"' },
  { type: "radio", label: "Text", group: "mode" },
  { type: "sep" },
  { type: "check", label: "Freeze" },
  { type: "radio", label: "Other", group: "other", checked: true },
];

test("`radio` — тип пункту; сторони — above / below", () => {
  assert.deepEqual([...MENU_TYPES], ["item", "check", "radio", "header", "sep"]);
  assert.deepEqual([...MENU_SIDES], ["above", "below"]);
});

test("пункт radio: role=menuitemradio, aria-checked, група в data-group, позначка в тому самому слоті, що в check; attrs — після групи", () => {
  const html = menuHTML({ id: "m", label: "Mode", items: MODES });
  assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 3);
  assert.match(html, /<button type="button" role="menuitemradio" class="ds-menu__item" tabindex="-1" aria-checked="true" data-group="mode" data-value="element"><span class="ds-menu__check"><svg/);
  assert.match(html, /role="menuitemradio" class="ds-menu__item" tabindex="-1" aria-checked="false" data-group="mode"><span class="ds-menu__check">/);
  assert.match(html, /role="menuitemcheckbox" class="ds-menu__item" tabindex="-1" aria-checked="false"><span class="ds-menu__check">/, "check — як було, без data-group");
  assert.equal(textOf(html), "ElementTextFreezeOther");
  const noGroup = menuHTML({ id: "m", label: "Mode", items: [{ type: "radio", label: "A" }] });
  assert.doesNotMatch(noGroup, /data-group/);
});

test("сторона: `side` пише `data-side`; без неї меню як було; невідома — помилка", () => {
  assert.match(menuHTML({ id: "m", label: "Mode", items: [], side: "above" }), /^<div class="ds-menu" id="m" popover="auto" role="menu" aria-label="Mode" data-side="above">/);
  assert.doesNotMatch(menuHTML({ id: "m", label: "Mode", items: [] }), /data-side/);
  assert.match(menuHTML({ id: "m", label: "Mode", items: [], side: "below", attrs: 'data-x="1"' }), /data-side="below" data-x="1">/);
  assert.throws(() => menuHTML({ id: "m", label: "Mode", side: "left" }), RangeError);
});

test("radioChecks: вибраний — true, решта його групи — false, інша група й не-радіо — null; без `group` — одна група на все меню", () => {
  const list = MODES.map((it) => ({ radio: it.type === "radio", group: it.group }));
  assert.deepEqual(radioChecks(list, 1), [false, true, null, null, null]);
  assert.deepEqual(radioChecks(list, 0), [true, false, null, null, null]);
  assert.deepEqual(radioChecks(list, 4), [null, null, null, null, true], "інша група: одна позначка лишається своєю");
  const one = [{ radio: true }, { radio: true }, { radio: false }, { radio: true }];
  assert.deepEqual(radioChecks(one, 3), [false, false, null, true]);
});

test("attachMenu: вибір radio знімає позначку з групи через `radioChecks` і віддає `checked: true`; меню ставиться з `data-side` (без — як було)", () => {
  const src = readFileSync(new URL("../app/ds-menu.js", import.meta.url), "utf8");
  assert.match(src, /radioChecks\(list\.map\(\(o\) => \(\{ radio: o\.getAttribute\("role"\) === "menuitemradio", group: o\.dataset\.group \}\)\), list\.indexOf\(b\)\)/);
  assert.match(src, /\.forEach\(\(v, i\) => \{ if \(v !== null\) list\[i\]\.setAttribute\("aria-checked", String\(v\)\); \}\);\n      checked = true;/);
  assert.match(src, /placeEl\(menu, trigger, \{ side: menu\.getAttribute\("data-side"\) \?\? undefined \}\);/);
  assert.match(src, /const ITEMS = '\[role="menuitem"\],\[role="menuitemcheckbox"\],\[role="menuitemradio"\]';/);
});

test("вітрина: режими коментування — radio з вибраним і «Заморозити» як check; меню над острівцем; примус фокуса на першому пункті", () => {
  const radio = CASES.filter((c) => c.component === "menu" && c.variant === "radio");
  assert.deepEqual(radio.map((c) => c.state), ["rest", "focus"]);
  for (const c of radio) {
    assert.match(c.html, /data-side="above"/);
    assert.equal((c.html.match(/role="menuitemradio"/g) ?? []).length, 4);
    assert.equal((c.html.match(/role="menuitemradio"[^>]*aria-checked="true"/g) ?? []).length, 1, "вибраний один");
    assert.match(c.html, /role="menuitemcheckbox"/);
    assert.doesNotMatch(c.html, / popover="auto"/, "у вітрині меню в потоці сторінки");
  }
  assert.match(radio[1].html, /tabindex="-1" data-ds-force="focus"/);
});
