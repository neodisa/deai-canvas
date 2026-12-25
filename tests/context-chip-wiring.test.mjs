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

test("app.js: вигляд чипа зібраний з живих джерел оболонки; чип лише в шапці; поповер — поза панеллю", () => {
  assert.match(SRC, /get: \(task, path\) => agmClient\.taskGet\(task, path\), agm: \(\) => agm, task: \(\) => currentTaskId, open: \(\) => agentOpen,/);
  assert.match(SRC, /doc: document, pop: document\.getElementById\('ag-ctxpop'\), panel: agentEl, cards: agentCards, place: placeEl, repaint: \(\) => paintAgent\(\),/);
  assert.match(SRC, /onSetup: \(\) => \{ setConnSec\('ctx'\); navigating\(\(\) => enterConnections\(\)\); \},/);
  assert.match(SRC, /agentUi\.ctxHTML = ctxView\.html\(\);/);
  assert.match(SRC, /const sig = `[^`]*\$\{agentUi\.ctxHTML\}[^`]*`;/, "зміна чипа перемальовує шапку");
  assert.match(SRC, /agentUi\.lead = ''; agentUi\.statusHTML = ''; agentUi\.ctxHTML = '';/);
  assert.match(read("index.html"), /<\/aside>\n<div id="ag-ctxpop" class="ag-ctxpop" popover="auto" role="dialog"/, "Escape і натиск поза ним закриває сам браузер");
});

test("app.js: читання чипа — з перемальовкою, тіком і відкриттям панелі", () => {
  assert.match(SRC, /agmPress\.settle\(\);[^\n]*\n {2}ctxView\.sync\(\);/);
  assert.match(SRC, /agm\.poll\(\);\n[^\n]*\n  if \(agentOpen\) ctxView\.sync\(\);/);
  const open = SRC.slice(SRC.indexOf("function openAgent("), SRC.indexOf("function closeAgentRivals("));
  assert.ok(open.indexOf("ctxView.sync();") > open.indexOf("agentOpen = true;"));
});

/** `closeAgent` з `app.js` з підставними вузлами. */
function closing(agentOpen) {
  const i = SRC.indexOf("function closeAgent()"), j = SRC.indexOf("\n}\n", i);
  const left = [];
  const noop = () => {};
  const deps = { agentOpen, disposeAgentPanel: noop, agentCards: {}, agmDestroySegs: noop, agm: null, islandCmpOpen: false, agentEl: {}, agentPainted: 1,
    document: { body: { classList: { remove: noop } } }, agentBadges: noop, paintIsland: noop, paintIslandAgent: noop, ctxView: { leave: () => left.push(1) } };
  new Function(...Object.keys(deps), `${SRC.slice(i, j + 3)}closeAgent();`)(...Object.values(deps));
  return left.length;
}

test("app.js: панель закрили — поповер закривається; і клавішею чи пілюлею, і виходом на «Задачі»", () => {
  assert.equal(closing(true), 1);
  assert.equal(closing(false), 0);
  const part = (from, len) => SRC.slice(SRC.indexOf(from), SRC.indexOf(from) + len);
  assert.match(part("function toggleAgent()", 300), /if \(at === 'panel'\) \{ closeAgent\(\); focusPill\(\); \}/);
  assert.match(part("function enterHome(", 900), /\n  closeAgent\(\);/);
});

test("стилі: рядок чипа не стискається; поповер — токени ДС, довга назва теки — трикрапкою", () => {
  const rules = read("styles.css").split("\n").filter((l) => /\.ag-ctx/.test(l)).join("\n");
  assert.match(rules, /\.ag-ctxbar\{flex:none;padding:var\(--ds-g-4\) var\(--ds-g-5\)\}/);
  assert.match(rules, /\.ag-ctxrow__n\{[^}]*text-overflow:ellipsis/);
  assert.match(rules, /\.ag-ctxrow__v\{display:flex;justify-content:flex-end;min-width:0;/);
  assert.match(rules, /\.ag-ctxrow__cut\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/, "довга назва ріжеться, а не підпис рядка");
  assert.match(rules, /\.ag-ctxrow__keep\{flex:none;white-space:pre\}/, "слово стану — ціле, з пробілом перед крапкою");
  assert.match(rules, /\.ag-ctx__dot\[data-tone="idle"\]\{background:var\(--ds-fg-3\)\}/);
  assert.match(rules, /\.ag-ctxpop:popover-open\{display:flex;flex-direction:column\}/, "закритий поповер `display` не отримує");
  assert.match(rules, /\.ag-ctxpop__b\{min-height:0;overflow:auto\}/);
  assert.match(rules, /\.ag-ctxpop__b:focus-visible\{outline:2px solid var\(--ds-focus\);outline-offset:-2px\}/);
  assert.match(rules, /\.ag-ctxrow\{display:grid;grid-template-columns:18px minmax\(0,1fr\) fit-content\(60%\);column-gap:var\(--ds-g-4\);[^}]*min-height:var\(--ds-h-2\);padding:0 var\(--ds-g-5\)\}/, "сітка рядка — як у прототипі");
  assert.doesNotMatch(rules, /ds-composer|#[0-9a-f]{3}|var\(--(s\d|hi|dim|line|ok|warn)\)/);
});
