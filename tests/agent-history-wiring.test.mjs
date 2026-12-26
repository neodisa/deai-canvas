/* Історія розмов у оболонці (C1): кнопка в шапці, Escape, фокус, картки над острівцем під переліком. Поведінка наживо — `tests/live/agent-history.test.mjs`. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { panelHTML, newUiState } from "../app/flow-edits-view.js";
import { openAsks } from "../app/agent-chat-model.js";
import { pickedStillValid, printsOf } from "../app/island-cards.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

test("кнопка режиму агента стоїть у шапці між пошуком і «Закрити»", () => {
  const model = { sections: { awaiting: [], queue: [], done: [], checks: [] }, empty: "none", markState: "idle", scope: null };
  const h = panelHTML(model, (k) => k, { ...newUiState(), tail: '<button data-agm-act="history"></button>' });
  const top = h.slice(h.indexOf('class="ag-top"'));
  assert.ok(top.indexOf('data-ag="search"') < top.indexOf('data-agm-act="history"'));
  assert.ok(top.indexOf('data-agm-act="history"') < top.indexOf('data-ag="close"'));
});

test("оболонка: шапка бере кнопку в контролера, кнопка й Escape ведуть у нього", () => {
  assert.match(src, /agentUi\.tail = agm \? agm\.headHTML\(\) : '';/);
  assert.match(src, /const sig = `\$\{agentUi\.lead\}\|\$\{agentUi\.statusHTML\}\|\$\{agentUi\.tab\}\|\$\{agentUi\.tail\}\|\$\{agentUi\.ctxHTML\}\|\$\{agentUi\.elsewhereHTML\}\|\$\{agmCardSig\(\)\}\|\$\{JSON\.stringify\(agmScreen\(\)\)\}`;/);
  assert.match(src, /agentCards\.addEventListener\('click', \(e\) => \{ if \(agm && e\.target\.closest\?\.\('\[data-agm-act="history"\]'\)\) agm\.act\('history'\); \}\);/);
  assert.match(src, /if \(e\.key !== 'Escape' \|\| !agm\?\.historyOpen\(\) \|\| composerEl\.contains\(e\.target\)\) return;/);
});

test("під переліком чат не на екрані: картки запитів стають над острівцем; фокус і прокрутка — за переліком", () => {
  assert.match(src, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat' && !agm\.historyOpen\(\);/);
  assert.match(src, /agmTakeFocus\(\);/);
  assert.match(src, /if \(isHist\) \{[^\n]*\n    if \(!wasHist\) el\.scrollTop = 0;/);
});

/* Фокус у переліку переживає перемальовку: функції оболонки беремо з `app.js` і виконуємо на маленькому фальшивому DOM. */
const fnSrc = (name) => { const i = src.indexOf(`function ${name}(`); return src.slice(i, src.indexOf("\n}\n", i) + 3); };
function dom(list) {
  const doc = { activeElement: null, body: {} };
  const button = ([act, chat]) => {
    const b = { dataset: { agmAct: act, ...(chat ? { chat } : {}) }, isConnected: true, matches: () => false,
      closest: (sel) => (sel === "[data-agm-act]" ? b : null), focus() { doc.activeElement = b; } };
    return b;
  };
  const box = (items) => {
    const els = items.map(button);
    const match = (sel) => els.filter((b) => [...sel.matchAll(/\[data-([a-z-]+)(?:="([^"]*)")?\]/g)]
      .every(([, k, v]) => { const got = b.dataset[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())]; return v === undefined ? got !== undefined : got === v; }));
    return { els, contains: (x) => els.includes(x), querySelector: (s) => match(s)[0] || null, querySelectorAll: match, drop: () => els.forEach((b) => { b.isConnected = false; }) };
  };
  return { doc, box };
}
function refocus(before, after, at, beside = []) {
  const { doc, box } = dom();
  const empty = box(beside), old = box(before);
  const run = (agentEl) => new Function("document", "agentEl", "composerEl", `let agmFocusIn = null;\n${fnSrc("agmFocusKey")}\n${fnSrc("agmRefocus")}\nreturn { agmFocusKey, agmRefocus };`)(doc, agentEl, empty);
  const panel = { current: old, contains: (x) => panel.current.contains(x), querySelector: (s) => panel.current.querySelector(s), querySelectorAll: (s) => panel.current.querySelectorAll(s) };
  const { agmFocusKey, agmRefocus } = run(panel);
  doc.activeElement = old.els[at];
  const key = agmFocusKey();
  old.drop(); doc.activeElement = doc.body;
  panel.current = box(after);
  agmRefocus(key);
  if (beside.length) return panel.current.contains(doc.activeElement);
  return doc.activeElement === doc.body ? null : [doc.activeElement.dataset.agmAct, doc.activeElement.dataset.chat ?? ""];
}
const LIST = [["chat-new"], ["chat-open", "c1"], ["hist-del", "c1"], ["chat-open", "c2"], ["hist-del", "c2"], ["chat-open", "c3"], ["hist-del", "c3"], ["chat-open", "c4"], ["hist-del", "c4"]];

test("перемальовка переліку лишає фокус на тому самому рядку; зниклий рядок віддає його наступному, далі — «Новій розмові»", () => {
  assert.deepEqual(refocus(LIST, LIST, 6), ["hist-del", "c3"]);
  assert.deepEqual(refocus(LIST, LIST, 5), ["chat-open", "c3"]);
  assert.deepEqual(refocus(LIST, LIST.filter((x) => x[1] !== "c3"), 6), ["chat-open", "c4"]);
  assert.deepEqual(refocus(LIST, LIST.slice(0, 7), 8), ["chat-new", ""]);
  const beside = [["chat-new"]];                                             // та сама кнопка і в композері, і в панелі
  assert.equal(refocus(LIST, LIST, 0, beside), true, "фокус вертається в контейнер, де був");
});

test("поле композера, про яке просить контролер, шукають і в композері", () => {
  assert.match(fnSrc("agmTakeFocus"), /composerEl\.querySelector\(sel\) \|\| agentEl\.querySelector\(sel\)/);
});

/* Наполовину вибрані відповіді переживають перелік розмов: `agmPaintChat` з `app.js` на фальшивій панелі, де «перемальовка» губить вибір, як справжня. */
const agmAtEnd = new Function("el", `${fnSrc("agmAtEnd").split("\n")[0]}\nreturn agmAtEnd(el);`);
function chatPanel() {
  const ask = (q) => ({ kind: "ask", request: "r1", answered: null, message: q, questions: [] });
  const panel = { picks: {}, hist: false, html: "", scrollTop: 0, scrollHeight: 0, clientHeight: 0, dataset: {}, querySelectorAll: () => [], querySelector: () => (panel.hist ? {} : null),
    set innerHTML(v) { panel.picks = {}; panel.hist = v === "hist"; } };
  const model = { open: false, chat: { rows: [ask("Колір?")] }, chatId: "c1" };
  const agm = { historyOpen: () => model.open, bodyHTML: () => (model.open ? "hist" : "chat"), state: { get chatId() { return model.chatId; }, get chat() { return model.chat; } } };
  const given = { agm, agentHost: { querySelector: () => panel }, agmKeptAsks: null, agmPainted: null, agmLeft: null, agmAtEnd, agmCards: {}, agmStampCards: () => {}, attachPictures: () => {}, agmSides: new Map(), agmShotView: () => ({}), agmFocusKey: () => null, agmRefocus: () => {}, openAsks, printsOf, pickedStillValid,
    snapshotAsks: () => ({ ...panel.picks }), restoreAsks: (_el, snap) => { if (!panel.hist) panel.picks = { ...panel.picks, ...snap }; } };      // у переліку карток нема: повертати вибір нікуди
  const scope = new Proxy(given, { has: (t, k) => typeof k === "string" && (k in t || !(k in globalThis)), get: (t, k) => t[k] });
  const paint = new Function("__s", `with (__s) { ${fnSrc("agmPaintChat")}\nreturn agmPaintChat; }`)(scope);
  return { panel, model, ask, paint: (open = model.open) => { model.open = open; paint(); return panel.picks; } };
}
const PICK = { "r1|q|v|red": true };

test("вибране в картці питання повертається, коли перелік розмов закрили", () => {
  const p = chatPanel();
  p.paint(); p.panel.picks = { ...PICK };
  p.paint(true); p.paint(true);
  assert.deepEqual(p.paint(false), PICK);
});

test("збережений вибір не переходить у чужу картку: інша розмова чи інший зміст під тим самим id", () => {
  for (const change of [(p) => { p.model.chatId = "c2"; }, (p) => { p.model.chat = { rows: [p.ask("Видалити все?")] }; }]) {
    const p = chatPanel();
    p.paint(); p.panel.picks = { ...PICK };
    p.paint(true); change(p);
    assert.deepEqual(p.paint(false), {});
  }
});

/* Одне правило місця: інша розмова — з кінця; та сама — там, де читали. */
const tall = () => { const p = chatPanel(); Object.assign(p.panel, { dataset: {}, clientHeight: 400, scrollHeight: 3000 }); p.paint(); return p; };

test("перелік і назад у ту саму розмову: читач вище лишається на своєму місці, читач унизу — внизу; перелік стоїть згори", () => {
  const p = tall();
  assert.equal(p.panel.scrollTop, 3000, "перше малювання — кінець");
  p.panel.scrollTop = 500; p.panel.dataset.up = "1";
  p.paint(true);
  assert.equal(p.panel.scrollTop, 0);
  p.panel.scrollTop = 40; p.paint(true);
  assert.equal(p.panel.scrollTop, 40, "перемальовка переліку його не рухає");
  p.paint(false);
  assert.equal(p.panel.scrollTop, 500);
  p.panel.scrollTop = 2600; p.paint(true); p.paint(false);
  assert.equal(p.panel.scrollTop, 3000);
});

test("з переліку в іншу розмову — з кінця, хоч попередню читали вище", () => {
  const p = tall();
  p.panel.scrollTop = 500; p.panel.dataset.up = "1";
  p.paint(true);
  p.model.chatId = "c2"; p.model.chat = { rows: [] };
  p.paint(false);
  assert.equal(p.panel.scrollTop, 3000);
  assert.equal(p.panel.dataset.up, undefined, "позначка «читає вище» була про попередню розмову");
});

test("перелік, відкритий зі схованого чату: місце береться з останньої видимої прокрутки", () => {
  const p = tall();
  Object.assign(p.panel, { clientHeight: 0, scrollTop: 0, dataset: { up: "1", top: "700" } });
  p.paint(true);
  p.panel.clientHeight = 400;
  p.paint(false);
  assert.equal(p.panel.scrollTop, 700);
});

test("перелік, намальований схованим, не чекає на кінець; чат після нього — чекає, якщо читали внизу", () => {
  const p = tall();
  p.panel.scrollTop = 2600;
  p.paint(true);
  p.panel.clientHeight = 0; p.panel.dataset.unseen = "1"; p.paint(true);
  assert.equal(p.panel.dataset.unseen, undefined);
  p.paint(false);
  assert.equal(p.panel.dataset.unseen, "1");
});
