// Проводка чипа «Контекст» (D2). Сам `app.js` у вузлі не запускається, тож це вихідний текст; поведінку стережуть
// `tests/context-chip.test.mjs` і живі тести. Місце чипа в композері — чисті будівники, їх кличемо.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { panelHTML, newUiState } from "../app/flow-edits-view.js";
import { setLang, t } from "../app/i18n.js";

const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const SRC = read("app.js");
const CHIP = '<button class="ds-chip ag-ctx"></button>';

test("панель: чип стоїть окремим рядком одразу під шапкою, перед вкладками й поза прокруткою; без нього розмітка та сама", () => {
  setLang("uk");
  const model = { scope: null, sections: { awaiting: [], queue: [], checks: [], done: [], orphans: 0 }, counts: { checks: 0 }, empty: "none", markState: "idle" };
  const html = panelHTML(model, t, { ...newUiState(), ctxHTML: CHIP, statusHTML: "<i>tabs</i>", tab: "chat" });
  assert.match(html, /<\/div><div class="ag-ctxbar"><button class="ds-chip ag-ctx"><\/button><\/div><div class="agc-statusbar"><i>tabs<\/i><\/div><div class="ag-body">/);
  assert.doesNotMatch(panelHTML(model, t, newUiState()), /ag-ctxbar/);
});

test("app.js: чип в обох способах лише в шапці — не в композері; поки відкритий перелік розмов, його нема; поповер — поза панеллю", () => {
  assert.match(SRC, /agentUi\.ctxHTML = agm\?\.loaded\(\) && !agm\.historyOpen\(\) \? chipHTML\(agmChipData\(\), 'ag-ctxpop'\) : '';/);
  assert.equal(SRC.match(/chipHTML\(/g).length, 1);
  assert.match(SRC, /const sig = `[^`]*\$\{agentUi\.ctxHTML\}[^`]*`;/, "зміна чипа перемальовує шапку");
  assert.match(SRC, /agentUi\.lead = ''; agentUi\.statusHTML = ''; agentUi\.ctxHTML = '';/);
  assert.match(read("index.html"), /<\/aside>\n<div id="ag-ctxpop" class="ag-ctxpop" popover="auto" role="dialog"/, "Escape і натиск поза ним закриває сам браузер");
});

test("app.js: дані читаються з перемальовкою й тіком, зміна перемальовує обидва місця й відкритий поповер", () => {
  assert.match(SRC, /onChange: \(\) => \{ paintAgent\(\); agmChipPaint\(\); \},/);
  assert.match(SRC, /agm\.poll\(\); agmChipSync\(\);/);
  assert.match(SRC, /ctxChip\.stale\(\); agmChipSync\(\);/);
  assert.match(SRC, /agmPress\.settle\(\);[^\n]*\n {2}agmChipSync\(\);/);
  assert.match(SRC, /task: currentTaskId, chat: agm\.state\.chatId \|\| '', way: agm\.way\(\)/);
  assert.match(SRC, /const agmChipData = \(\) => \(agm && ctxChip\.key === agm\.key \? ctxChip\.data : null\);/, "дані іншої задачі не показуються й до першого читання");
});

test("app.js: вернувся з налаштувань — читає одразу, не чекаючи свого часу", () => {
  const leave = SRC.slice(SRC.indexOf("async function leaveHome()"), SRC.indexOf("let homeRefreshedAt"));
  assert.match(leave, /if \(homeOpen\) return;\n[^]*?ctxChip\.stale\(\); agmChipSync\(\);/);
});

test("app.js: фокус вертається на чип, «Налаштувати» веде в розділ контексту, поповер — шириною панелі вниз від чипа й не переживає задачу", () => {
  assert.match(SRC, /if \(!document\.activeElement \|\| document\.activeElement === document\.body\) agmChipButton\(\)\?\.focus/);
  assert.match(SRC, /setConnSec\('ctx'\);\n {2}navigating\(\(\) => enterConnections\(\)\);/);
  assert.match(SRC, /ctxPop\.style\.width = `\$\{Math\.round\(panel\.right - at\.left - \(at\.left - panel\.left\)\)\}px`;\n {2}placeEl\(ctxPop, btn, \{ side: 'below' \}\);/);
  assert.match(SRC, /if \(ctxPop\.matches\(':popover-open'\)\) ctxPop\.hidePopover\(\);/);
});

test("стилі: рядок чипа не стискається; поповер — токени ДС, довга назва теки — трикрапкою", () => {
  const rules = read("styles.css").split("\n").filter((l) => /\.ag-ctx/.test(l)).join("\n");
  assert.match(rules, /\.ag-ctxbar\{flex:none;padding:var\(--ds-g-4\) var\(--ds-g-5\)\}/);
  assert.match(rules, /\.ag-ctxrow__n\{[^}]*text-overflow:ellipsis/);
  assert.doesNotMatch(rules, /ds-composer|#[0-9a-f]{3}|var\(--(s\d|hi|dim|line|ok|warn)\)/);
});
