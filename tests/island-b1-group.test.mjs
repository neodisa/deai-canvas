/* Острівець, етап B1: група «Коментарі» + меню режимів (`isl-group`, `isl-menu`) — розмітка й стилі. B1 лишав вихід острівця без змін; з B2b (Task 1)
   `islandToolsHTML` групу й тригер уживає (`island-cmt-group.test.mjs`). Перелік пунктів меню — `menuHTML` ДС (`ds-menu-radio.test.mjs`). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { islGroupHTML, islMenuTriggerHTML, islandToolsHTML } from "../app/island.js";

setLang("uk");
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("група: role=group з назвою, без роздільника всередині; вміст — як передано", () => {
  assert.equal(islGroupHTML({ label: "Коментування", innerHTML: "<i>x</i>" }), '<div class="isl-group" role="group" aria-label="Коментування"><i>x</i></div>');
  assert.doesNotMatch(islGroupHTML({ label: "A", innerHTML: "" }), /isl-sep/);
});

test("тригер меню: aria-haspopup=menu, aria-expanded, aria-controls; іконка режиму й шеврон; підказка ДС — назва без крапки", () => {
  const h = islMenuTriggerHTML({ label: "Режим коментування", icon: "element", controls: "cmt-menu" });
  assert.match(h, /^<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="cmt-menu" aria-label="Режим коментування" data-tip="Режим коментування">/);
  assert.match(h, /<use href="#i-element"\/>.*<use href="#i-chevdown"\/>/);
  assert.doesNotMatch(h, /isl-menu__dot/);
  assert.match(islMenuTriggerHTML({ label: "L", icon: "text", controls: "c", expanded: true }), /aria-expanded="true"/);
});

test("крапка «не заморожено»: у розмітці лише декоративна (aria-hidden), а в НАЗВІ кнопки — текстом; підказка її не несе (М11)", () => {
  const h = islMenuTriggerHTML({ label: "Режим коментування", icon: "element", controls: "c", dot: "сторінку не заморожено" });
  assert.match(h, /<span class="isl-menu__dot" aria-hidden="true"><\/span><\/button>$/);
  assert.match(h, /aria-label="Режим коментування, сторінку не заморожено" data-tip="Режим коментування"/);
});

test("екранування: назва, іконка-ключ і id не пускають розмітку", () => {
  const h = islMenuTriggerHTML({ label: "<b>", icon: "element", controls: '"x', dot: "<i>" });
  assert.doesNotMatch(h, /<(b|i)>/);
  assert.match(h, /aria-controls="&quot;x"/);
  assert.doesNotMatch(islGroupHTML({ label: "<b>", innerHTML: "" }), /<b>/);
});

test("з B2b `islandToolsHTML` групу й тригер вживає: група — з кнопкою «Коментарі», тригер — поки приціл, з назвою й крапкою; «Задачі» й превʼю — без них", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, team: true, commentTool: { mode: "element", freeze: false, modes: ["element", "text"], canFreeze: true } });
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі">/);
  assert.match(h, /<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="isl-cmt-menu" aria-label="Режим коментування, сторінку не заморожено"/);
  for (const o of [{ screen: "home" }, { tools: ["cmt", "insp", "clean"], aim: true }]) assert.doesNotMatch(islandToolsHTML(o), /isl-group|isl-menu|cmtmenu/);
});

test("CSS: група — рядок із проміжком у токен, без роздільника; тригер — кнопка з автоматичною шириною й відступами з токенів; крапка — токен `--ds-warn` на кільці `raised`", () => {
  assert.match(rule(".ds-island .isl-group"), /display:inline-flex;align-items:center;gap:var\(--ds-g-1\)/);
  assert.match(rule(".ds-island .isl-btn.isl-menu"), /width:auto;padding:0 var\(--ds-g-3\) 0 var\(--ds-g-4\)/);
  assert.match(rule(".ds-island .isl-menu>.ico:last-of-type"), /color:var\(--ds-fg-3\)/);
  const dot = rule(".ds-island .isl-menu__dot");
  assert.match(dot, /background:var\(--ds-warn\)/);
  assert.match(dot, /box-shadow:0 0 0 2px var\(--ds-bg-raised\)/);
  assert.match(dot, /width:var\(--ds-g-3\);height:var\(--ds-g-3\)/);
});
