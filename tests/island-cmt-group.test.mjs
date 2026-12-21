/* Група «Коментарі» + меню режимів в острівці (стадія B2b, Task 1): модель меню (`islandMenuModel`), розмітка групи й тригера, що лишилось у рядку,
   і що в ньому більше нема (кнопки режимів, заморозка, роздільники навколо них). Сам вузол меню — `island-cmt-menu.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { CMT_MENU_ID, islandMenuModel, islandToolsHTML } from "../app/island.js";

const TOOL = { mode: "text", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
const acts = (h) => [...h.matchAll(/data-act="([a-z]+)"/g)].map((m) => m[1]);
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const bare = (h) => h.replace(/<svg.*?<\/svg>/g, "");   // без значків: перевіряємо порядок і роздільники

test("меню показується, поки коментарі відкриті АБО приціл ввімкнено (C4), і лише на екрані задачі", () => {
  setLang("uk");
  const base = { screen: "task", mode: "layout", commentTool: TOOL };
  assert.equal(islandMenuModel({ ...base }).show, false, "ні панелі, ні прицілу");
  assert.equal(islandMenuModel({ ...base, aim: true }).show, true);
  assert.equal(islandMenuModel({ ...base, commentsOn: true }).show, true, "панель відкрита, приціл ні: меню є");
  assert.equal(islandMenuModel({ ...base, commentsOn: true, aim: true }).show, true);
  assert.equal(islandMenuModel({ ...base, aim: true, screen: "home" }).show, false);
  assert.equal(islandMenuModel({ ...base, aim: true, commentTool: null }).show, false, "шар ще не дав інструмента: пунктів нема, тригера нема");
  assert.equal(islandMenuModel({}).show, false);
});

test("пункти: радіо режимів (назва без опису), заморозка — check; вибраний і стан — за інструментом; опис лишається лише для читача екрана", () => {
  setLang("uk");
  const m = islandMenuModel({ aim: true, commentTool: TOOL });
  assert.deepEqual(m.items.map((i) => [i.type, i.label, i.checked]), [["radio", "Елемент", false], ["radio", "Текст", true], ["radio", "Кілька", false], ["radio", "Область", false], ["check", "Заморозити сторінку", true]]);
  assert.deepEqual(m.items.slice(0, 4).map((i) => i.group), ["mode", "mode", "mode", "mode"]);
  assert.match(m.items[0].attrs, /^data-cmt="mode" data-value="element" aria-description="коментар до одного елемента"$/);
  assert.match(m.items[4].attrs, /^data-cmt="freeze" aria-description="меню й підказки не закриваються, поки коментуєте"$/);
  assert.equal(m.id, CMT_MENU_ID);
  assert.equal(m.label, "Режим коментування");
  assert.equal(m.icon, "text", "іконка тригера — поточний режим");
  setLang("en");
  assert.deepEqual(islandMenuModel({ aim: true, commentTool: TOOL }).items.map((i) => i.label), ["Element", "Text", "Multi", "Area", "Freeze the page"]);
  setLang("uk");
});

test("крапка «не заморожено» — лише коли заморозку ВИМКНЕНО; її текст стоїть у назві тригера, а не лише кольором", () => {
  setLang("uk");
  assert.equal(islandMenuModel({ aim: true, commentTool: TOOL }).dot, "");
  assert.equal(islandMenuModel({ aim: true, commentTool: { ...TOOL, freeze: false } }).dot, "сторінку не заморожено");
  assert.equal(islandMenuModel({ aim: true, commentTool: { ...TOOL, freeze: false, canFreeze: false } }).dot, "", "заморозки нема — крапки нема");
  const h = islandToolsHTML({ aim: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(h, /<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="isl-cmt-menu" aria-label="Режим коментування, сторінку не заморожено" data-tip="Режим коментування">/);
  assert.match(h, /<span class="isl-menu__dot" aria-hidden="true"><\/span><\/button>/);
  assert.doesNotMatch(islandToolsHTML({ aim: true, commentTool: TOOL }), /isl-menu__dot/);
});

test("невідомі режими відкидаються (лише власні ключі MODE_ICON), поріг > 1 — після фільтра; на «Огляді» режимів нема, заморозки теж", () => {
  const mk = (modes, over = {}) => islandMenuModel({ aim: true, commentTool: { ...TOOL, modes, canFreeze: false }, ...over });
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty"]) assert.deepEqual(mk(["element", bad, "text"]).items.map((i) => i.label), ["Елемент", "Текст"], bad);
  assert.equal(mk(["element", "bogus"]).show, false, "один відомий режим — вибирати нема з чого");
  assert.equal(mk(["constructor", "__proto__"]).show, false);
  assert.equal(mk(["element", 7, null, {}, "text"]).items.length, 2);
  const ov = islandMenuModel({ aim: true, mode: "overview", commentTool: TOOL });
  assert.equal(ov.show, false, "на «Огляді» режим один, заморозки нема");
  assert.deepEqual(ov.items, []);
});

test("рядок: кнопка й тригер — в одній групі без роздільника; кнопок режимів і заморозки в рядку більше нема", () => {
  setLang("uk");
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentsOn: true, commentsCount: 3, commentTool: TOOL });
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі"><button class="isl-btn" data-act="cmtaim"[^>]*>.*<\/button><button class="isl-btn isl-menu" data-act="cmtmenu"[^>]*>.*<\/button><\/div>/);
  const grp = /<div class="isl-group"[^>]*>(.*?)<\/div>/.exec(h)[1];
  assert.doesNotMatch(grp, /isl-sep/, "усередині групи роздільника нема");
  assert.deepEqual(acts(h), ["cmtaim", "cmtmenu", "inspector", "feedback"]);
  for (const gone of ["cmtmode", "cmtfreeze", "isl-modes", "isl-freeze"]) assert.equal(h.includes(gone), false, gone);
  assert.equal(h.includes('aria-controls="isl-cmt-menu"'), true);
});

test("роздільники: після групи — лише перед інспектором; на «Огляді» один, перед «Баг / ідея»; без групи (без каналу і прицілу) розмітка як була", () => {
  setLang("uk");
  const lay = bare(islandToolsHTML({ screen: "task", mode: "layout" }));
  assert.equal(lay.match(/<div class="isl-group"[^>]*>.*?<\/div>(.{0,60})<button class="isl-btn" data-act="inspector"/)[1], SEP);
  const ov = islandToolsHTML({ screen: "task", mode: "overview" });
  assert.equal((ov.match(/isl-sep/g) ?? []).length, 1);
  assert.deepEqual(acts(ov), ["cmtaim", "feedback"]);
  const none = islandToolsHTML({ screen: "task", mode: "layout", team: false });
  assert.match(none, /^<div class="isl-group"[^>]*><button class="isl-btn" data-act="cmtaim"/, "без командного каналу група все одно є: приціл на агента");
  assert.doesNotMatch(none, /cmtmenu/, "без прицілу й панелі меню нема");
  assert.equal((none.match(/isl-sep/g) ?? []).length, 2, "між групою й інспектором, між інспектором і «Баг / ідея»");
});

test("превʼю й «Задачі» групи й меню не мають", () => {
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"], commentsOn: true, aim: true, commentTool: TOOL }), /isl-group|isl-menu|cmtmenu/);
  assert.doesNotMatch(islandToolsHTML({ screen: "home", aim: true, commentTool: TOOL }), /isl-group|isl-menu|cmtmenu/);
});

test("екранування: опис пункту не пускає розмітку", () => {
  setLang("uk");
  const m = islandMenuModel({ aim: true, commentTool: TOOL });
  for (const i of m.items) assert.doesNotMatch(i.attrs, /[<>]/);
});
