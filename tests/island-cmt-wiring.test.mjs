/**
 * Меню групи «Коментарі», проводка в `app/app.js` і `app/island-host.js`, яку юніти не бачать (B2b, Task 1): постійний вузол меню, що живе поза рядком
 * інструментів, пункти й тригер малюються з однієї моделі, вибір пункту веде в ті самі дії, що були в кнопок режимів і заморозки.
 * Поведінка наживо — `tests/live/island-cmt.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("меню створюється РАЗ, поруч із рядком інструментів (а не в ньому), і вибір пункту — ті самі дії режиму й заморозки", () => {
  assert.match(src, /^import \{ islandMenuModel, islandToolsHTML \} from '\.\/island\.js';$/m);
  assert.match(src, /^import \{ createCmtMenu \} from '\.\/island-cmt-menu\.js';$/m);
  const m = /const cmtMenu = createCmtMenu\(\{[\s\S]*?\}\);/.exec(src);
  assert.ok(m, "cmtMenu");
  assert.match(m[0], /mount: \(el\) => islTools\.after\(el\)/, "поруч із рядком, не всередині: рядок переписується");
  assert.match(m[0], /kind === 'mode'\) BAR_ACTIONS\.cmtmode\(value\)/);
  assert.match(m[0], /kind === 'freeze'\) BAR_ACTIONS\.cmtfreeze\(\)/);
  assert.equal((src.match(/createCmtMenu\(/g) ?? []).length, 1, "меню створюється один раз");
});

test("paintIsland: модель одна на розмітку й меню; після запису рядка пункти — на місці, тригер — новий", () => {
  const p = fn("paintIsland");
  assert.match(p, /const toolOpts = \{/);
  assert.match(p, /const html = islandToolsHTML\(toolOpts\);/);
  assert.match(p, /commentsCount: teamOpenCount\(cmtSnap\)/, "число відкритих командних — з знімка");
  assert.match(p, /teamCount: toolOpts\.commentsCount/, "меню бере те саме число під своїм іменем `teamCount` (без цього пункт «Коментарі команди» завжди показував би 0)");
  const w = p.indexOf("writeKeepFocus(islTools, html, islHtmlLast)");
  const s = p.indexOf("cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }))");
  const b = p.indexOf("cmtMenu.bind(islTools.querySelector('[data-act=\"cmtmenu\"]'))");
  assert.ok(w > 0 && s > w && b > s, "порядок: запис рядка → пункти → тригер (тригер існує лише після запису)");
  assert.match(p, /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.ok(p.indexOf("cmtTool = cmtToolWanted()") < p.indexOf("const toolOpts"), "інструмент читається ДО розмітки");
});

test("інструмент коментатора читається, поки приціл (справжній, не очікуваний) АБО панель відкрита; не на «Задачах»", () => {
  assert.match(fn("cmtToolWanted"), /return \(cmtAim \|\| cmtOpen\) && !homeOpen;/);
});

test("дії режиму й заморозки лишились і читають інструмент: заморозка — з поточного `cmtTool`", () => {
  assert.match(src, /cmtmode: \(m\) => \{\n    const L = cmtLayer\(\);\n    if \(!L \|\| typeof L\.setMode !== 'function'\) return;\n[\s\S]*?if \(L\.setMode\(m\)\) cmtTool = readTool\(L\);\n    paintIsland\(\);[^\n]*\n  \},/);
  assert.match(src, /cmtfreeze: \(\) => \{ const L = cmtLayer\(\); if \(cmtTool && L && typeof L\.setFreeze === 'function'\) \{ if \(L\.setFreeze\(!cmtTool\.freeze\)\) cmtTool = readTool\(L\); paintIsland\(\); \} \},/);
});

test("tidy: режим і заморозка перемальовують острівець і коли шар ВІДМОВИВ (пункт меню лишається з тим станом, що був, а не з тим, що людина вибрала)", () => {
  const mode = /\n  cmtmode: \(m\) => \{([\s\S]*?)\n  \},/.exec(src)?.[1] ?? "";
  assert.ok(mode.lastIndexOf("paintIsland()") > mode.indexOf("L.setMode(m)"), "cmtmode: paintIsland після спроби, не лише в гілці успіху");
  assert.doesNotMatch(mode, /\{ cmtTool = readTool\(L\); paintIsland\(\); \}/, "cmtmode: paintIsland не лише всередині `if`");
  const frz = /\n  cmtfreeze: \(\) => \{([^\n]*)\},\n/.exec(src)?.[1] ?? "";
  assert.match(frz, /if \(L\.setFreeze\(!cmtTool\.freeze\)\) cmtTool = readTool\(L\); paintIsland\(\);/, "cmtfreeze: paintIsland поза гілкою успіху");
});

test("перебудова острівця (зміна мови) переносить і вузол меню разом із рядком інструментів", () => {
  assert.match(host, /const menu = host\.querySelector\("#isl-cmt-menu"\);/);
  assert.match(host, /if \(tools\) host\.querySelector\("#isl-tools"\)\?\.replaceWith\(tools\);\n  if \(tools && menu\) tools\.after\(menu\);/);
});

test("кнопка групи (B2b): `cmtaim` — клавіша C за планом кліку; список команди — пункт меню `team`; вид — з `CMT_ENTRY`, не літерал", () => {
  assert.match(src, /^import \{ CMT_ENTRY, clickPlan \} from '\.\/cmt-entry\.js';$/m);
  const m = /\n  cmtaim: \(\) => \{([\s\S]*?)\n  \},/.exec(src);
  assert.ok(m, "BAR_ACTIONS.cmtaim");
  assert.match(m[1], /if \(homeOpen \|\| cleanView\) return;/);
  assert.match(m[1], /clickPlan\(\{ variant: CMT_ENTRY, aimOn: aimShown\(\)\.aim, panelOpen: cmtOpen, team: !noTeamComments\(\) \}\)/, "приціл — показаний (`aimShown`, з очікуваним), не голий cmtAim");
  assert.ok(m[1].indexOf("clickPlan") < m[1].indexOf("toggleAim()"), "план — ДО перемикання (інакше дивимось на вже змінений приціл)");
  assert.match(m[1], /plan\.panel === 'open'\) setCommentsOpen\(true\); else if \(plan\.panel === 'close'\) setCommentsOpen\(false\)/);
  assert.match(src, /else if \(kind === 'team'\) \{ BAR_ACTIONS\.comments\(\); if \(aimShown\(\)\.aim\) aimOff\(\); \}/, "пункт «Коментарі команди» — той самий перемикач панелі, що й був; приціл, що був, знімається (список для читання)");
  assert.ok(src.indexOf("BAR_ACTIONS.comments(); if (aimShown().aim) aimOff();") !== -1, "приціл знімається ПІСЛЯ перемикання панелі");
  assert.match(src, /aim: aimShown\(\)\.aim, entry: CMT_ENTRY,/, "острівець малюється з того ж вибору");
  assert.match(/\n  comments: \(\) => \{[\s\S]*?setCommentsOpen\(!cmtOpen\);/.exec(src)?.[0] ?? "", /noTeamComments\(\)\) return;/, "перемикач панелі без каналу не працює, як і раніше");
});

test("F-1: фокус клавіатури на тригері меню не падає на body, коли тригер зник (приціл знято, панель закрита): його приймає кнопка групи `cmtaim`", () => {
  const p = fn("paintIsland");
  const note = p.indexOf("const menuFocus = document.activeElement?.dataset?.act === 'cmtmenu' || !!cmtMenu.node()?.contains(document.activeElement);");   // F-15: і фокус на пункті відкритого меню
  const w = p.indexOf("writeKeepFocus(islTools, html, islHtmlLast)");
  const fb = p.indexOf("if (menuFocus && !islTools.querySelector('[data-act=\"cmtmenu\"]')) islTools.querySelector('[data-act=\"cmtaim\"]')?.focus({ preventScroll: true });");
  assert.ok(note > 0, "перед записом рядка запамʼятовано, чи фокус був на тригері");
  assert.ok(w > note, "запамʼятовуємо ДО запису (запис знищує вузол і фокус)");
  assert.ok(fb > w, "запасний фокус — ПІСЛЯ запису, коли тригера в новій розмітці нема");
});

test("F-3: вибір режиму при вимкненому прицілі вмикає приціл ТИМ САМИМ шляхом, що C (`toggleAim`: проход і інспектор зупинено, адресат за правилом C), потім ставить режим; при ввімкненому — приціл не перемикає", () => {
  const m = /\n  cmtmode: \(m\) => \{([\s\S]*?)\n  \},/.exec(src);
  assert.ok(m, "BAR_ACTIONS.cmtmode");
  assert.match(m[1], /if \(!\(L\.commentMode \?\? cmtAim\)\) toggleAim\(\);/, "лише коли приціл вимкнено, і тим самим входом, що C; рішення — за ПРАВДОЮ шару (`L.commentMode`, її читає й `toggleAim`), дзеркало `cmtAim` — лише коли шар її не віддає (F-16: подія `mode` приходить через postMessage, тож дзеркало може відставати)");
  assert.doesNotMatch(m[1], /if \(!cmtAim\)/, "дзеркало саме не вирішує");
  assert.equal((m[1].match(/toggleAim\(/g) ?? []).length, 1);
  assert.ok(m[1].indexOf("toggleAim()") < m[1].indexOf("L.setMode(m)"), "приціл — ДО режиму: `setMode` сам озброїв би шар повз оболонку");
});

test("tidy: JSDoc `readTool` стоїть ПРЯМО над `readTool` (а `cmtToolWanted` — окремо над ним, не між докою й функцією)", () => {
  const i = src.indexOf("function readTool(L)");
  assert.ok(i > 0);
  const before = src.slice(0, i);
  assert.match(before.slice(before.lastIndexOf("/**")), /^\/\*\* Інструмент коментатора поточного виду[\s\S]*?\*\/\n$/, "доку `readTool` завершує `*/` одразу перед функцією");
  assert.ok(src.indexOf("function cmtToolWanted()") < before.lastIndexOf("/** Інструмент коментатора поточного виду"), "cmtToolWanted — до доки readTool");
});
