// Набір іконок Deai (ICONS.md, bin/icons-set.mjs): правила малюнка, імена-API і звірка згенерованих файлів.
import assert from "node:assert/strict";
import test from "node:test";

import { APP_MARKS, APP_NAMES, COMMENTER_NAMES, ROOT, SET, SW, appBlock } from "../bin/icons-set.mjs";

/* Імена ядра на 02.12.2026 — до набору B. Це API (маніфести модулів, docs/modules/authoring.md): жодне не зникає. */
const NAMES_0212 = ["task", "iter", "page", "folder", "folderplus", "state", "layout", "overview", "grid", "flow", "desktop", "tablet",
  "mobile", "inspect", "clean", "ruler", "sliders", "pin", "ask", "comment", "cloud", "up", "down", "download", "ext", "link", "plus",
  "dots", "chevdown", "chevright", "chevleft", "camera", "refresh", "stop", "lock", "warn", "check", "x", "bug", "gear", "search",
  "help", "panel", "pencil", "copy", "trash", "eye", "dot", "globe", "figma", "element", "text", "layers", "area", "freeze", "lang",
  "palette", "keyboard", "puzzle", "code", "doc", "agent", "undo", "redo", "clock", "flowedit", "revert", "fxselect", "fxscreen",
  "fxdecision", "fxtransition", "hand", "kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"];

/* Один елемент малюнка: тіло (без fill), лінія (fill="none") або суцільне (fill="currentColor" stroke="none"); отвори — evenodd. */
const PART = /<path d="([^"]+)"(?: fill-rule="evenodd")?(?: fill="none"| fill="currentColor" stroke="none")?\/>/g;

test("кожен обʼєкт набору — лише <path> трьох видів, без власної товщини й кольору", () => {
  assert.ok(Object.keys(SET).length >= 80, `обʼєктів лише ${Object.keys(SET).length}`);
  for (const [name, inner] of Object.entries(SET)) {
    assert.equal(inner.replace(PART, ""), "", `${name}: є щось, крім дозволених <path>`);
    assert.ok(!/stroke-width|#[0-9a-f]{3}|rgb/i.test(inner), `${name}: власна товщина чи колір`);
  }
});

test("усі точки в полотні 16 × 16", () => {
  for (const [name, inner] of Object.entries(SET)) {
    for (const [, d] of inner.matchAll(PART)) {
      for (const v of d.match(/-?\d+(?:\.\d+)?/g)) assert.ok(+v >= 0 && +v <= 16, `${name}: ${v} поза полотном`);
    }
  }
});

test("жодне імʼя ядра на 02.12.2026 не зникло, і кожне веде до обʼєкта набору чи марки", () => {
  for (const name of NAMES_0212) assert.ok(name in APP_NAMES, `зникло імʼя «${name}»`);
  for (const [name, obj] of Object.entries(APP_NAMES)) {
    assert.match(name, /^[a-z][a-zA-Z0-9]*$/, `«${name}» не пройде core_icons у deai_modules.py`);
    assert.ok(obj === null ? name in APP_MARKS : obj in SET, `«${name}» → «${obj}»: немає в наборі`);
  }
});

test("імена коментатора ведуть до обʼєктів набору; кожен обʼєкт хтось кличе", () => {
  for (const [name, obj] of Object.entries(COMMENTER_NAMES)) assert.ok(obj in SET, `коментатор «${name}» → «${obj}»`);
  const named = new Set([...Object.values(APP_NAMES), ...Object.values(COMMENTER_NAMES)]);
  for (const obj of Object.keys(SET)) assert.ok(named.has(obj), `обʼєкт «${obj}» ніхто не кличе`);
});

test("блок ICONS: рядок на імʼя, сітка 16, лінія набору, symbol без fill (крім марок)", () => {
  assert.equal(SW, 1.25);
  assert.match(ROOT, /^viewBox="0 0 16 16" stroke="currentColor" stroke-width="1\.25" stroke-linecap="round" stroke-linejoin="round"$/);
  const block = appBlock();
  const names = [...block.matchAll(/^ {2}([a-z][a-zA-Z0-9]*): `/gm)].map((m) => m[1]);
  assert.deepEqual(names, Object.keys(APP_NAMES));
  for (const m of block.matchAll(/^ {2}([a-z][a-zA-Z0-9]*): `(<symbol[^>]*>)/gm)) {
    if (m[1] in APP_MARKS) continue;
    assert.ok(!/ fill=/.test(m[2]), `«${m[1]}»: fill на symbol не дасть CSS-заливці дійти до тіла`);
    assert.ok(m[2].includes(`id="i-${m[1]}"`), m[1]);
  }
});

test("app/icons.js: блок ICONS — рівно те, що малює генератор (node bin/icons.mjs)", async () => {
  const { readFileSync } = await import("node:fs");
  const { spliceApp } = await import("../bin/icons-set.mjs");
  const text = readFileSync(new URL("../app/icons.js", import.meta.url), "utf8");
  assert.equal(spliceApp(text), text, "розійшовся з набором — node bin/icons.mjs");
});

test("коментатор: commenter/src/icons.js — рівно те, що малює генератор; свій малюнок у comment-layer — лише марка агента", async () => {
  const { readFileSync } = await import("node:fs");
  const { commenterModule } = await import("../bin/icons-set.mjs");
  const read = (f) => readFileSync(new URL(`../commenter/src/${f}`, import.meta.url), "utf8");
  assert.equal(read("icons.js"), commenterModule(), "розійшовся з набором — node bin/icons.mjs");
  const src = read("comment-layer.js");
  assert.match(src, /^import \{ ICONS as SET_ICONS, ICON_ATTRS \} from '\.\/icons\.js';$/m);
  assert.match(src, /^ {2}const ICONS = \{ \.\.\.SET_ICONS, \.\.\.MARKS \};$/m);
  const marks = /^ {2}const MARKS = \{\n([\s\S]*?)\n {2}\};$/m.exec(src);
  assert.ok(marks, "блок MARKS");
  assert.deepEqual([...marks[1].matchAll(/^ {4}(\w+): '/gm)].map((m) => m[1]), ["agent"], "свій малюнок — лише марка агента");
});

test("ds.css: вибраний стан фарбує тіло іконки — рядок поточної сторінки, вибраний сегмент, натиснута кнопка", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  const rule = /^\.ds-row\[aria-current="page"\]>\.ico,\.ds-seg__item\[aria-checked="true"\]>\.ico,\.ds-btn\[aria-pressed="true"\]>\.ico\{(.*)\}$/m.exec(css);
  assert.ok(rule, "немає правила вибраного стану іконки");
  assert.equal(rule[1], "--_tint:22%;fill:color-mix(in oklch,currentColor var(--_tint),transparent)");
});
