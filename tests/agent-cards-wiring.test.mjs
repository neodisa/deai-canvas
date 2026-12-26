// Проводка карток у `app/app.js`, якої не бачить жоден інший unit-файл: функції вирізаються з файла й виконуються на заглушках.
import assert from "node:assert/strict";
import { waitingRows } from "../app/agent-cards.js";
import { doneSnapshot } from "../app/island-agent.js";
import test from "node:test";
import { readFileSync } from "node:fs";
import { waitingCount } from "../app/agent-cards.js";
import { young } from "../app/island-cards.js";
import { askToasts, askToastPlan } from "../app/agent-chat-model.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const cut = (head) => { const i = SRC.indexOf(head); assert.ok(i >= 0, `у app.js нема «${head}»`); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const run = (deps, code) => new Function(...Object.keys(deps), code)(...Object.values(deps));

test("вкладка задачі памʼятається: новий контролер стартує з тієї, що була", () => {
  const made = [];
  const deps = { agmAllowed: () => true, spaceNow: () => ({ id: "s" }), currentTaskId: "t", isStale: () => false, agmDrop() {}, agmScreen: () => null, agmClient: {}, agmPinInfo() {}, agmPinIds() {}, cmtSnap: null,
    agmOpened: new Set(), agmTabs: new Map([["s|t", "chat"]]), createAgentMode: (o) => { made.push(o.tab); return { init() {}, openChat() {} }; }, agmSchedule() {}, agmSendFailed() {},
    pollAgentAsks() {}, turnShot: null, agmContextStore: null, agmDraftStore: null, agmLostText() {}, agmApplyBack() {} };
  run(deps, `let agm = null, agmWant = null;\n${cut("function agmEnsure() {")}agmEnsure();`);
  assert.deepEqual(made, ["chat"]);
});

test("піни перечитуються, коли сервер бачить інший файл пінів, — і лише тоді", () => {
  let reads = 0, view = null;
  const sync = run({ agm: { cards: () => view }, cmtRefreshLocal: () => { reads += 1; } }, `let agmPinsSeen = '';\n${cut("function agmSyncPins() {")}return agmSyncPins;`);
  sync();
  view = { pins: "a" }; sync(); sync();
  assert.equal(reads, 1);
  view = { pins: "b" }; sync();
  assert.equal(reads, 2);
  assert.match(cut("function agmPaintParts("), /^function agmPaintParts\(\w+\) \{\n  agmSyncPins\(\);/);
});

test("«У панель» з композера відкриває вкладку «Чат»: поле живе там", () => {
  const did = [];
  run({ closeIslandComposer() {}, PLACES: ["island", "panel"], writePlace() {}, localStorage: {}, agm: { act: (n, d) => did.push([n, d.value]) }, openAgent: () => did.push(["open"]),
    composerEl: { querySelector: () => null }, agmOffersIsland: () => true, openIslandComposer() {} }, `${cut("function agmShellAct(")}agmShellAct('place', { place: 'panel' });`);
  assert.deepEqual(did, [["tab", "chat"], ["open"]]);
});

test("число пілюлі: картки, що чекають, і чати із запитом; запит із чату картки лічиться один раз", () => {
  const model = { groups: [{ id: "waiting", rows: [{ askChat: "c1" }, { askChat: null }] }, { id: "work", rows: [{ askChat: null }] }] };
  assert.equal(waitingCount(model, new Set()), 2);
  assert.equal(waitingCount(model, new Set(["c1"])), 2);
  assert.equal(waitingCount(model, new Set(["c1", "c2"])), 3);
  assert.equal(waitingCount({ groups: [] }, new Set(["c2"])), 1);
  assert.match(cut("function paintIslandAgent() {"), /waitingCount\(islCards, agm\.askingChats\(\)\)/);
});

test("область оголошень існує з самого початку, а не народжується разом із першим словом", () => {
  assert.match(SRC, /\nconst agLive = document\.createElement\('div'\);\nagLive\.className = 'ag-live';[^\n]*setAttribute\('aria-live', 'polite'\);[^\n]*agentEl\.append\(agLive\);/);
  assert.doesNotMatch(cut("function agmAnnounce() {"), /createElement|append/);
  assert.match(cut("function agmAnnounce() {"), /agLive\.textContent = lines\.join/);
});

test("пачку читає таймер: поки вікно видно, задачу відкрито й «Задач» на екрані нема; повернення у вікно читає одразу; смуга статусу Claude сама пачку не читає", () => {
  assert.match(SRC, /const agmPoller = createPoller\(\{\n  active: \(\) => document\.visibilityState === 'visible' && !!agm && !homeOpen,/);
  assert.match(SRC, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'visible'\) agmPoller\.kick\(\); \}\);/);
  assert.match(SRC, /\nagmPoller\.kick\(\);/);
  assert.doesNotMatch(cut("function agmExternalSync() {"), /poll/);
});

test("таймер читає перелік контролера; пілюля «Працює» — за карткою в роботі, а не за способом", () => {
  assert.match(SRC, /run: \(\) => agm\.poll\(\),/);
  const atWork = cut("function paintIslandAgent() {").match(/const atWork = [^\n]*/)[0];
  assert.match(atWork, /c\.state === 'working' && !c\.gone/);
  assert.doesNotMatch(atWork, /outWay/);
});

test("пілюля: картка, що чекає на дизайнера, сильніша за «Готово» (і за «Працює» після нього); нічого не чекає — «Готово», як було", () => {
  const body = cut("function paintIslandAgent() {");
  const code = body.slice(body.indexOf("  const waits = cards.show"), body.indexOf("\n", body.indexOf("  const state = (")) + 1);
  const rows = (...r) => ({ groups: [{ id: "waiting", rows: r }] });
  const state = ({ state0, islCards, working = false }) => run({ cards: { show: false }, state0, agm: { asking: () => null, askingChats: () => new Set(), batch: () => ({ turns: working ? [{ state: "running" }] : [] }), cards: () => ({ cards: [] }) },
    agmIslandCards: () => islCards, waitingRows }, `${code}return state;`);
  assert.equal(state({ state0: "done", islCards: rows({ key: "local:a", state: "waiting" }) }), "waiting");
  assert.equal(state({ state0: "done", islCards: rows({ key: "local:a", state: "waiting" }), working: true }), "waiting", "і поки інша картка в роботі");
  assert.equal(state({ state0: "done", islCards: rows() }), "done", "ніщо не чекає");
  assert.equal(state({ state0: "done", islCards: rows({ key: "local:a", state: "said" }) }), "waiting", "відповідь словами теж чекає на нього");
  assert.equal(state({ state0: "done", islCards: rows({ key: "team:t", state: "made" }) }), "done", "«Агент зробив» на коментарі команди в число не йде");
  assert.equal(state({ state0: "done", islCards: null }), "done");
  assert.equal(state({ state0: "idle", islCards: rows({ key: "local:a", state: "waiting" }) }), "idle", "без завершеного ходу — число на пілюлі, як було");
  assert.equal(state({ state0: "stopped", islCards: rows({ key: "local:a", state: "waiting" }) }), "stopped");
});

test("клік у запиті переліку: другий клік подвійного й клік у щойно підставлену картку не відповідають", () => {
  const acted = [];
  let now = 1000, rows = "a:r1", listen = null;
  const agentCards = { querySelectorAll: () => [{ dataset: { key: rows.split(":")[0] }, querySelector: () => ({ dataset: { request: rows.split(":")[1] } }) }], addEventListener: (type, fn) => { listen = fn; } };
  const el = { disabled: false, dataset: { agmAct: "perm", request: "r1", conversation: "c", option: "allow_once" }, closest: () => null };
  const i = SRC.indexOf("let agmListAsks = "), j = SRC.indexOf("\n});\n", i) + 5;
  const stamp = run({ agentCards, agm: { act: (n, d) => acted.push(d.option) }, CARD_ACTS: new Set(["perm"]), GUARD_MS: 400, young, readAnswers: () => ({}), Date: { now: () => now } }, `${SRC.slice(i, j)}return agmStampList;`);
  const click = (detail = 1) => listen({ detail, target: { closest: () => el } });
  stamp(now);
  click(); assert.equal(acted.length, 0, "щойно намальована картка");
  now += 500; click(2); assert.equal(acted.length, 0, "другий клік подвійного");
  click(); assert.equal(acted.length, 1);
  click(); assert.equal(acted.length, 1, "повторний одразу");
});

test("Esc із набраним у полі відповіді картку не закриває; з порожнім — закриває", () => {
  let listen = null, closed = 0;
  const i = SRC.indexOf("agentEl.addEventListener('keydown', (e) => {\n  /* Своя відповідь"), j = SRC.indexOf("\n}, true);\n", i) + 11;
  run({ agentEl: { addEventListener: (type, fn) => { listen = fn; } }, agm: { openedCard: () => "local:a" }, document: { querySelector: () => null }, agmCloseCard: () => { closed += 1; } }, SRC.slice(i, j));
  const press = (cls, value) => listen({ key: "Escape", defaultPrevented: false, preventDefault() {}, stopPropagation() {}, target: { value, blur() {}, matches: (s) => s === cls } });
  press(".ds-reply__ta", "набране"); press(".agc-custom", "своє");
  assert.equal(closed, 0);
  press(".ds-reply__ta", ""); press(".agc-custom", "");
  assert.equal(closed, 2);
});

test("набране в картці питання: після перемальовки переліку — з контролера; введене в одній картці одразу стоїть у решті", () => {
  const seq = [];
  const redraw = run({ agentCards: {}, agentUi: {}, t: null, renderAgentPanel: () => seq.push("draw"), agmFillAnswers: () => seq.push("fill"), agmStampList() {} }, `${cut("function agmRedrawList(model) {")}return agmRedrawList;`);
  redraw({});
  assert.deepEqual(seq, ["draw", "fill"]);
  assert.match(cut("function paintAgent("), /agmRedrawList\(model\);/);
  const card = (request, conversation) => ({ dataset: { request, ...(conversation ? { conversation } : {}) }, snap: null });
  const cards = [card("q1", "c1"), card("q1"), card("q2", "c2")], kept = new Map(), on = {};
  const g = run({ document: { querySelectorAll: () => cards, addEventListener: (type, fn) => { on[type] = fn; } }, agm: { state: { chatId: "c1" }, keepAnswers: (c, r, s) => kept.set(`${c}/${r}`, s), answersOf: (c, r) => kept.get(`${c}/${r}`) ?? null },
    snapshotCard: (c) => c.typed, fillCard: (c, s) => { c.snap = s; } }, `${SRC.slice(SRC.indexOf("const agmAskedIn = "), SRC.indexOf("/** Чат: прокрутка вниз лише коли"))}return { on: null };`);
  assert.ok(g);
  cards[1].typed = { "q0|c": "своє" };
  on.input({ target: { closest: () => cards[1] } });
  assert.deepEqual(cards.map((c) => c.snap), [{ "q0|c": "своє" }, { "q0|c": "своє" }, null]);
  assert.equal(typeof on.change, "function");
  assert.match(cut("function agmPaintChat("), /el\.firstChild\) \{ agmFillAnswers\(\); /, "чат не перемальовувався, а набрати могли в іншій картці");
});

test("«щойно закрита»: відкрита знову й закрита ще раз картка — знову свіжа, хоч складку вже бачили", () => {
  const agentUi = { seenDone: null, doneOpen: false };
  const list = run({ agm: { loaded: () => true }, agentUi, agmCardsData: () => ({}), cardsModel: (x) => [...x.recent] }, `${cut("function agmCardList(model) {")}return agmCardList;`);
  const model = (done, queue = []) => ({ sections: { awaiting: [], queue: queue.map((key) => ({ key })), done: done.map((key) => ({ key })) } });
  assert.deepEqual(list(model(["a", "b"])), []);
  assert.deepEqual(list(model(["b"], ["a"])), []);
  assert.deepEqual(list(model(["a", "b"])), ["a"]);
  assert.deepEqual(list(model([])), []);
  assert.deepEqual(list(model(["b"])), [], "на мить порожній знімок пінів нічого свіжим не робить");
});

/* Набране в рядку картки: функції оболонки на заглушках. */
function answerShell({ stored = {}, typed = {}, fields = {} } = {}) {
  const grown = [], cleared = [];
  const agentUi = { drafts: { ...typed }, cards: { groups: [{ rows: [{ item: { key: "pin:a" }, state: "waiting", key: "local:a" }, { item: { key: "pin:b" }, state: "open", key: "local:b" }, { item: { key: "pin:e" }, state: "open", key: "local:e" }] }],
    done: [{ item: { key: "pin:d" }, state: "done", recent: true, key: "local:d" }, { item: { key: "pin:o" }, state: "done", recent: false, key: "local:o" }] } };
  const agm = { cardDraft: (k) => stored[k] || "", act: (n, d) => { if (n === "card-draft") stored[d.key] = d.text; } };
  const agentCards = { querySelectorAll: () => Object.entries(fields).map(([key, ta]) => ({ dataset: { key }, querySelector: () => ta })) };
  const i = SRC.indexOf("const agmAnswerRows = "), j = SRC.indexOf("\n}\n", SRC.indexOf("function agmSyncFields(")) + 3;
  const api = run({ agentUi, agm, agentCards, growReply: (ta) => grown.push(ta), clearReply: (field) => cleared.push(field) }, `${SRC.slice(i, j)}return { agmAnswerRows, agmAdoptDrafts, agmSyncFields };`);
  return { ...api, agentUi, grown, cleared, stored };
}

test("поле рядка картки: чернетку дає й приймає контролер; не картка — своя; відповідь-рядки — ті, що чекають, свіжоготові й із набраним", () => {
  const sh = answerShell({ stored: { "local:e": "не пішло" } });
  assert.deepEqual(sh.agmAnswerRows().map((r) => r.key), ["local:a", "local:e", "local:d"]);
  assert.equal(sh.agentUi.cardDraft("pin:e"), "не пішло");
  assert.equal(sh.agentUi.cardDraft("pin:a"), "");
  assert.equal(sh.agentUi.cardDraft("pin:b"), undefined);
  assert.equal(sh.agentUi.onDraft("pin:a", "так"), true);
  assert.equal(sh.agentUi.onDraft("pin:b", "в нитку"), false);
  assert.deepEqual(sh.stored, { "local:e": "не пішло", "local:a": "так" });
});

test("набране в нитці до того, як агент спитав, переходить у чернетку картки; свою чернетку картки не перетирає", () => {
  const sh = answerShell({ typed: { "pin:a": "пів слова", "pin:b": "в нитку", "pin:e": "старе" }, stored: { "local:e": "нове" } });
  sh.agmAdoptDrafts();
  assert.deepEqual([sh.stored, sh.agentUi.drafts], [{ "local:e": "нове", "local:a": "пів слова" }, { "pin:b": "в нитку" }]);
});

test("після перемальовки поле картки показує чернетку, хоч би було під фокусом: пішла — порожнє, набрана деінде — зʼявилась", () => {
  const field = (value) => { const send = { disabled: true }, box = { querySelector: () => send }; return { value, send, box, closest: () => box }; };
  const fields = { "pin:a": field("вісім"), "pin:e": field(""), "pin:b": field("в нитку"), "pin:o": field("пішло") };
  const sh = answerShell({ stored: { "local:e": "з картки" }, typed: { "pin:b": "в нитку" }, fields });
  sh.agmSyncFields();
  assert.deepEqual([sh.cleared, fields["pin:e"].value, fields["pin:e"].send.disabled, fields["pin:b"].value], [[fields["pin:a"].box, fields["pin:o"].box], "з картки", false, "в нитку"]);
  assert.deepEqual(sh.grown, [fields["pin:e"]], "однакове не чіпаємо");
  assert.match(cut("function paintAgent("), /agmAdoptDrafts\(\);[^]*agmRedrawList\(model\);\n  if \(agm\) agmSyncFields\(\);/);
});

test("відповідь із рядка картки йде одним `card-say`; відкрита правка без набраного — у нитку, як була", async () => {
  const acted = [], plain = [];
  const on = run({ agm: { act: async (n, d) => { acted.push([n, d.key, d.text]); } }, agmAnswerRow: (k) => (k === "pin:a" ? { key: "local:a" } : null), routePanelEvent: async (ev) => { plain.push(ev.key); },
    editCtlNow() {}, agentCtx: {}, myName: () => "x", OWNER_AUTHOR: "owner" }, `${cut("async function onAgentEvent(ev) {")}return onAgentEvent;`);
  for (const key of ["pin:a", "pin:b"]) await on({ type: "fe-reply", source: "pin", key, text: "так" });
  assert.deepEqual([acted, plain], [[["card-say", "local:a", "так"]], ["pin:b"]]);
});

test("поле картки команди: слова йдуть `card-say`; у переліку карток у нитку команди з нього не пишеться нічого", async () => {
  const acted = [], plain = [], ui = { cards: {} };
  const on = run({ agm: { act: async (n, d) => { acted.push([n, d.key, d.text]); } }, agentUi: ui, agmAnswerRow: (k) => (k === "team:a" ? { key: "team:a" } : null), routePanelEvent: async (ev) => { plain.push(ev.key); },
    editCtlNow() {}, agentCtx: {}, myName: () => "x", OWNER_AUTHOR: "owner" }, `${cut("async function onAgentEvent(ev) {")}return onAgentEvent;`);
  for (const key of ["team:a", "team:b"]) await on({ type: "fe-reply", source: "team", key, text: "так" });
  assert.deepEqual([acted, plain], [[["card-say", "team:a", "так"]], []]);
  ui.cards = null;                                                          // без карток — нитка команди, як була
  await on({ type: "fe-reply", source: "team", key: "team:b", text: "так" });
  assert.deepEqual(plain, ["team:b"]);
});

test("контролер забирає набране в рядку, коли картка відкривається", () => {
  assert.match(SRC, /agm = createAgentMode\(\{[^\n]*takeRowDraft: \(k\) => agmTakeRowDraft\(k\),/);
});

test("контролер знає коментар команди й екран; назва й місце рядка входять у відбиток", () => {
  assert.match(SRC, /agm = createAgentMode\(\{[^\n]*teamComment: \(id\) => agmTeamComment\(id\),[^\n]*screen: agmScreen,/);
  let title = "а", where = "x";
  const at = SRC.indexOf("const agmCardSig = ");
  const sig = run({ agm: { cardDraft: () => "" }, agmAnswerRows: () => [], agentUi: { get cards() { return { groups: [{ id: "team", rows: [{ item: { key: "team:a", title, where } }] }], done: [] }; } } },
    `${SRC.slice(at, SRC.indexOf(";\n", at))};\nreturn agmCardSig;`);
  const a = sig(); title = "б"; const b = sig(); where = "y";
  assert.equal(new Set([a, b, sig()]).size, 3);
});

test("чернетки карток і картинка входять у відбиток переліку: пішла чи змінилась — перемальовка", () => {
  let draft = "а", turn = "t1";
  const at = SRC.indexOf("const agmCardSig = ");
  const sig = run({ agm: { cardDraft: () => draft }, agmAnswerRows: () => [{ key: "local:a" }], agentUi: { get cards() { return { groups: [], done: [{ item: { key: "pin:a" }, recent: true, picture: { turn } }] }; } } },
    `${SRC.slice(at, SRC.indexOf(";\n", at))};\nreturn agmCardSig;`);
  const a = sig(); draft = "б"; const b = sig(); turn = "t2"; const c = sig();
  assert.equal(new Set([a, b, c]).size, 3);
});

test("відмова слів картки — тост, хоч композер видно; інші відмови — як були", () => {
  const toasts = [];
  const fail = run({ agm: "me", composerVisible: () => true, toast: (x) => toasts.push(x), errorText: (c) => c }, `${cut("function agmSendFailed(")}return agmSendFailed;`);
  fail("me", "a"); fail("me", "b", true);
  assert.deepEqual(toasts, ["b"]);
  assert.match(cut("function agmEnsure() {"), /settled: \(\) => cmtLayer\(\)\?\.store\?\.settled\?\.\(\), author: \(\) => myName\(\), onSaid: \(\) => cmtRefreshLocal\(\),/);
});

test("набране в рядку, що ще не відповідь картці: відкриття картки забирає його звідси", () => {
  const agentUi = { drafts: { "pin:w": "з рядка" }, cards: { groups: [{ rows: [{ item: { key: "pin:w" }, state: "working", key: "local:w" }] }], done: [] } };
  const take = run({ agentUi }, `${cut("function agmTakeRowDraft(")}return agmTakeRowDraft;`);
  assert.deepEqual([take("local:x"), take("local:w"), agentUi.drafts, take("local:w")], ["", "з рядка", {}, ""]);
  assert.match(cut("function agmEnsure() {"), /takeRowDraft: \(k\) => agmTakeRowDraft\(k\),/);
});

test("«Назад» з картки вертає фокус на заголовок її рядка — місцевої й командної", () => {
  for (const [card, want] of [["local:p1", "card:pin:p1"], ["team:t9", "card:team:t9"]]) {
    const agentUi = {}, did = [];
    run({ agm: { openedCard: () => card, act: (n) => did.push(n) }, agentUi }, `${cut("function agmCloseCard() {")}agmCloseCard();`);
    assert.deepEqual([agentUi.wantFocus, did], [want, ["card-close"]]);
  }
});

test("у відкритій картці кнопка, що зникла, не кидає фокус на body: поле картки, а без нього — «Назад»", () => {
  for (const [field, opened, want] of [[true, "local:p1", "field"], [false, "local:p1", "back"], [true, null, ""]]) {
    let got = "";
    const node = (name) => ({ focus: () => { got = name; } });
    const body = {}, composerEl = { hidden: false, contains: () => false, querySelector: (s) => (s === ".ds-reply__ta" && field ? node("field") : null) };
    const agentEl = { contains: () => false, querySelector: (s) => (s === '[data-agm-act="card-close"]' ? node("back") : null) };
    run({ document: { activeElement: body, body }, composerEl, agentEl, agm: { openedCard: () => opened } }, `let agmFocusIn = agentEl;\n${cut("function agmRefocus(key) {")}agmRefocus('[data-agm-act="drop-note"]');`);
    assert.equal(got, want, `${field} ${opened}`);
  }
});

test("відкрита картка знімає вибір елемента: кнопки вибору в її полі нема", () => {
  for (const [opened, want] of [[null, { on: true, can: true }], ["local:p1", null]]) {
    let pick, cancelled = 0;
    run({ composerEl: {}, agm: { openedCard: () => opened, hostWanted: () => true, composerParts: (o) => { pick = o.pick; return null; } }, composerPlaced: () => true, islandCmpOpen: false,
      agmOffersIsland: () => false, mode3: () => "layout", composerPick: { active: true, cancel: () => { cancelled += 1; } }, composerPickBlocked: () => false },
    `let composerPickCan = null;\n${cut("function agmPaintComposer() {").split("  if (!parts) composerPick?.cancel();")[0]}}\nagmPaintComposer();`);
    assert.deepEqual([pick, cancelled], [want, want ? 0 : 1], String(opened));
  }
});

test("у полі відкритої картки меню команд «/» не відкривається: там слова картці", () => {
  for (const [opened, want] of [[null, 1], ["local:p1", 0]]) {
    let asked = 0;
    const ta = { value: "/c", selectionStart: 2 };
    run({ slashField: () => ta, agm: { openedCard: () => opened, state: { chat: { commands: [] } } }, document: { activeElement: ta }, slashMatches: () => { asked += 1; return []; }, slashDescribed: (x) => x, t: (k) => k,
      slashOpen: () => false, slashEl: { isConnected: false }, slashClose() {} }, `${cut("function slashSync() {")}slashSync();`);
    assert.equal(asked, want);
  }
});

test("тост про запит: агент задачі на екрані — жодного про її запити; тост, що вже стоїть, зникає, щойно він неправда", async () => {
  const src = `let agmAskToast = null, agmAsksOpen = new Set(), agmAskSeen = new Set(), agmAsksSeq = 0, agmAsksTotal = 0;\n${cut("function agmAskToastDrop() {")}async ${cut("function pollAgentAsks() {")}`;
  const env = { asks: [], visible: false, panel: true, notes: [], gone: 0 };
  const make = () => run({ spacesResp: null, spaceNow: () => ({ id: "S" }), agmUiStale: false, agmClient: { machineGet: async () => ({ asks: env.asks }) }, agm: { setAsks() {}, state: { chatId: "c1" } },
    paintIslandAgent() {}, asksByTask: () => ({ total: env.asks.length }), paintBadge() {}, document: { visibilityState: "visible" }, agmCardVisible: () => env.visible, env, currentTaskId: "t",
    askToasts, askToastPlan, agmAskTitle: () => "Т", t: (k) => k, agmNote: (text) => { env.notes.push(text); return { dismiss: () => { env.gone += 1; } }; }, agmGoToAsk() {}, ASK_TOAST_MS: 1 },
  `${src.replaceAll("agentOpen", "env.panel")}return pollAgentAsks;`);
  const a = { space: "S", task: "t", chat: "cc", request: "r1", type: "permission" }, b = { space: "S", task: "u", chat: "d", request: "r2", type: "ask" };
  let poll = make();
  env.visible = true; env.asks = [a]; await poll();
  assert.deepEqual(env.notes, [], "картка іншої розмови тієї ж задачі — панель показує її сама");
  env.panel = false; await poll();
  assert.equal(env.notes.length, 1, "лише картки над острівцем (розмова «Чату»): запит картки не видно");
  env.panel = true; await poll();
  assert.equal(env.gone, 1, "агент задачі зʼявився на екрані");
  for (const [next, gone] of [[[], 1], [[b], 0]]) {
    poll = make(); env.visible = false; env.gone = 0; env.asks = [a, b]; await poll();
    env.asks = next; await poll();
    assert.equal(env.gone, gone, "кілька запитів: тост стоїть, доки хоч один відкритий");
  }
});

test("мертвого ключа «Відкрити чат» у словнику нема", () => {
  assert.doesNotMatch(readFileSync(new URL("../app/i18n.js", import.meta.url), "utf8"), /\bagkOpenChat:/);
});

test("«Картки»: рядок про запит рахує показаними лише розмови, чия картка запиту стоїть під рядком", () => {
  let got = null;
  const row = (askChat, ask = { chat: askChat }) => ({ state: "ask", ask, askChat });
  const agentUi = { cards: { groups: [{ rows: [row("a"), row("broken"), { state: "working", ask: null, askChat: null }] }] } };
  const out = run({ agentUi, agm: { askCardFor: (a) => (a.chat === "a" ? "<div>" : ""), askLine: (shown) => { got = shown; return "L"; } } }, `${cut("function agmAskLine() {")}return agmAskLine();`);
  assert.deepEqual([out, got], ["L", ["a"]]);
  assert.match(cut("function agmHead(model) {"), /agentUi\.elsewhereHTML = listed \? agmAskLine\(\) : '';/);
  assert.match(SRC, /\$\{agentUi\.elsewhereHTML\}[^\n]*agmCardSig/);
});

test("клік «Відкрити» в рядку панелі веде в розмову; кнопка композера йде своїм шляхом", () => {
  let listen = null;
  const i = SRC.indexOf("agentCards.addEventListener('click', (e) => {\n  const b = e.target.closest?.('.agc-elsewhere"), j = SRC.indexOf("\n});\n", i) + 5;
  assert.ok(i >= 0, "слухач рядка");
  const did = [];
  const host = { contains: (el) => el.inHost };
  run({ agentCards: { addEventListener: (t, fn) => { listen = fn; } }, agentHost: host, composerEl: host, agm: { openAsk: (c) => did.push(c) } }, SRC.slice(i, j));
  for (const inHost of [false, true]) listen({ target: { closest: () => ({ inHost, dataset: { chat: "c7" } }) } });
  assert.deepEqual(did, ["c7"]);
});

test("картка запиту над острівцем: яку розмову вона показує, і перемальовка панелі, коли вона зʼявляється чи зникає", () => {
  const env = { on: true, scope: "t|c1", rects: 1, painted: [], open: true };
  const sync = run({ env, agm: { state: { chatId: "c1" } }, currentTaskId: "t", scopeOf: ({ task, chat }) => `${task}|${chat}`, islCards: { getClientRects: () => ({ length: env.rects }) }, agmSchedule: (p) => env.painted.push(p.join()) },
    `let islCardsOn = true, islCardsScope = "t|c1", agmIslandShown = null;\n${cut("function agmIslandChat() {")}${cut("function agmIslandSync() {")}return { chat: agmIslandChat, sync: agmIslandSync };`);
  sync.sync(); sync.sync();
  assert.deepEqual([sync.chat(), env.painted], ["c1", ["head,composer"]], "зʼявилась — раз");
  env.rects = 0;                                                  // не вміщається чи схована
  sync.sync();
  assert.deepEqual([sync.chat(), env.painted.length], [null, 2]);
  assert.match(SRC, /onIsland: \(\) => agmIslandChat\(\),/);
  assert.match(SRC, /new ResizeObserver\(\(\) => agmIslandSync\(\)\)\.observe\(islCards\);/);
  assert.match(cut("function paintIslandCards() {"), /islCardsOn = model\.show;\n  agmIslandSync\(\);/);
});

const KEPT = () => `${cut("function cmtKeyNow()")}${/^const cmtOwner = .*\nlet cmtKept = .*\nconst cmtWaits = .*$/m.exec(SRC)[0]}\n${cut("function cmtKeep(")}${cut("function cmtHeld() {")}`;

test("знімок коментарів для агента: поки новий шар не прочитав — останній відомий цього самого простору, задачі й ітерації; чужого не беремо", () => {
  const env = { space: "s1", task: "t1", it: "a" }, L1 = {}, L2 = {};
  const h = run({ env, spaceNow: () => ({ id: env.space }) }, `let currentTaskId, picked, cmtSnap = null;\n${KEPT()}
    return { put(L, snap) { currentTaskId = env.task; picked = env.it; cmtSnap = snap; cmtKeep(L); }, drop() { currentTaskId = env.task; picked = env.it; cmtSnap = null; return cmtHeld(); } };`);
  assert.equal(h.drop(), null, "ще нічого не читали");
  h.put(L1, "S1");
  assert.equal(h.drop(), "S1");
  env.it = "b";
  assert.equal(h.drop(), null, "інша ітерація");
  h.put(L1, "пізній знімок старого шару");                       // шар памʼятає, чий він
  assert.equal(h.drop(), null);
  h.put(L2, "S2");
  assert.equal(h.drop(), "S2");
  env.space = "s2";
  assert.equal(h.drop(), null, "інший простір з тими самими id задачі й ітерації");
  env.space = "s1"; env.task = "t2";
  assert.equal(h.drop(), null, "інша задача");
  h.put(null, null);
  assert.equal(h.drop(), null);
});

test("зміна простору викидає збережену копію, зміна задачі — відкладену дію; ключ — один на всіх", () => {
  assert.match(cut("async function resetSpaceState("), /\n  cmtKept = null;/);
  assert.match(cut("function agentResetState() {"), /cmtWaitDrop\(\);/);
  for (const head of ["function cmtKeep(", "function cmtHeld() {", "function cmtSearchedOut("]) {
    assert.match(cut(head), /cmtKeyNow\(\)/, head);
    assert.doesNotMatch(cut(head), /currentTaskId/, head);
  }
});

/** Кнопки коментаря проти збереженої копії: `cmtActFresh` з реальними `cmtKeep`/`cmtHeld`/`cmtAct`. */
function waiter() {
  const env = { space: "s", timers: [], done: [], snap: null };
  const layer = { resolveComment: (id) => env.done.push(id), snapshot: () => env.snap };
  const h = run({ env, layer, spaceNow: () => ({ id: env.space }), setTimeout: (f, ms) => { env.timers.push({ f, ms }); return env.timers.length; }, clearTimeout: (n) => { if (n) env.timers[n - 1].cleared = true; } },
    `let currentTaskId = "t", picked = "a", cmtSnap = null; const CMT_SEARCH_MS = 8000; const cmtLayer = () => layer;
    ${KEPT()}${cut("const cmtAct = (")}${cut("function cmtWaitDrop(")}${cut("function cmtWaited(")}${cut("function cmtActFresh(")}
    return { read(snap) { cmtSnap = snap; cmtKeep(layer); }, forget() { cmtSnap = null; }, resolve: (id) => cmtActFresh(id, (L) => { L.resolveComment(id); return true; }) };`);
  h.read({ comments: [{ id: "c1" }] }); h.forget();   // лишилась тільки копія
  return { env, h };
}

test("✓, «Відкрити знову», «Забрати» поки лише копія: клік чекає читання й діє на СВІЖОМУ коментарі, раз", async () => {
  const { env, h } = waiter();
  const first = h.resolve("c1"), second = h.resolve("c1");
  assert.deepEqual([env.done, env.timers.at(-1).ms], [[], 8000], "з копії нічого не роблять");
  assert.deepEqual(await first, { ok: false, reason: "no-change" }, "раніший клік знято мовчки");
  h.read({ comments: [{ id: "c1" }] });
  assert.deepEqual(await second, { ok: true });
  assert.deepEqual(env.done, ["c1"]);
});

test("відкладена дія: коментаря вже нема — «вже нема», 8 с без читання — «не прочитались»; інший простір — мовчки", async () => {
  let w = waiter();
  let p = w.h.resolve("c1"); w.h.read({ comments: [] });
  assert.deepEqual(await p, { ok: false, code: "gone" });
  w = waiter(); p = w.h.resolve("c1"); w.env.timers.at(-1).f();
  assert.deepEqual(await p, { ok: false, code: "unread" }, "читання так і не було — про коментар нічого не відомо");
  w = waiter(); p = w.h.resolve("c1"); w.env.space = "s2"; w.env.timers.at(-1).f();
  assert.deepEqual(await p, { ok: false, reason: "no-change" });
  assert.deepEqual(w.env.done, []);
  assert.deepEqual(w.h.resolve("zz"), { ok: false, code: "gone" }, "нема й у копії — одразу");
  for (const name of ["resolve", "reopen", "takeback"]) assert.match(SRC, new RegExp(`${name}: \\(id\\) => cmtActFresh\\(id,`), name);
});

test("кожен знімок шару запамʼятовується, а агент читає його через `cmtHeld`", () => {
  assert.equal((SRC.match(/cmtSnap = [^;\n]*\.snapshot\(\)[^;\n]*;(\n\s*| )cmtKeep\(/g) ?? []).length, 4, "зміна виду (три) і `ready`");
  assert.match(SRC, /cmtSnap = m\.snapshot; cmtKeep\(cmtLayer\(\)\);/);
  assert.match(SRC, /commentItems\(cmtHeld\(\), \{/);
  assert.match(SRC, /k\.push\(cmtHeld\(\)\);/);
  assert.match(SRC, /const agmTeamComment = \(id\) => cmtHeld\(\)\?\./);
  assert.match(SRC, /setTeamComments\(\(\) => \{ const s = cmtHeld\(\)[^\n]*read: !!s \|\|/);
});

test("«Чекає» і відповідь чекає в переліку: один клік — панель «Картки», картка на екрані, фокус у полі; розмова «Тут» веде старим шляхом", () => {
  const did = [];
  const field = { focus: () => did.push("focus field") };
  const node = { dataset: { key: "pin:p1" }, scrollIntoView: () => did.push("scroll"), querySelector: (s) => (s === ".ds-reply__ta" ? env.field : s === "button.ag-t" ? { focus: () => did.push("focus title") } : null) };
  const env = { at: null, state: "waiting", way: "outside", asking: null, rows: [{ state: "made", item: { key: "team:x" } }, { state: "waiting", item: { key: "pin:p1" } }], field };
  const h = run({ env, did, node, waitingRows }, `let islandPrevState; const agentUi = {}, agentSeenOpen = () => did.push("seen " + agentUi.open), paintAgent = (force) => did.push("paint " + force);
    const agentAt = () => env.at, agm = { way: () => env.way, asking: () => env.asking, act: (n, d) => did.push(n + ":" + d.value) }, openAgent = () => did.push("open"), agentCards = { querySelectorAll: () => [node] };
    const agmIslandCards = () => ({ groups: [{ id: "waiting", rows: env.rows }] });
    ${/^const agmWaitingRow = .*$/m.exec(SRC)[0]}
    ${cut("function agmListWaits(")}${cut("function agmFocusWaiting(")}${cut("function agmGoWaiting() {")}
    return () => { islandPrevState = env.state; did.length = 0; return [agmGoWaiting(), ...did]; };`);
  assert.deepEqual(h(), [true, "tab:cards", "open", "paint true", "scroll", "focus field", "seen pin:p1"], "картку спершу розгорнуто й намальовано, тоді фокус і «побачено»");
  env.field = null;
  assert.deepEqual(h(), [true, "tab:cards", "open", "paint true", "scroll", "focus title", "seen pin:p1"]);
  env.field = field;
  env.way = "inside";
  assert.equal(h()[0], true, "«Тут» без запиту розмови — те саме");
  env.asking = { chat: "c1" };
  assert.deepEqual(h(), [false]);
  env.way = "outside";
  assert.equal(h()[0], true);
  for (const change of [{ at: "panel" }, { at: "island" }, { state: "working" }, { rows: [{ state: "made", item: { key: "team:x" } }] }]) {
    const was = { ...env };
    Object.assign(env, change);
    assert.deepEqual(h(), [false], JSON.stringify(change));
    Object.assign(env, was);
  }
  assert.match(SRC, /if \(capLock\.held\(\) \|\| agmRevealWaiting\(\)\) return; if \(agmGoWaiting\(\)\) return;/);
  assert.match(SRC, /place: agmListWaits\(islCards\) \? 'panel' : agentPlaceNow\(\),/);
  assert.match(cut("function agmRevealWaiting() {"), /agmFocusWaiting\(agmWaitingRow\(\)\);\n  return true;/);
});

test("«Шукаю коментар…» не вічне: без завершеного читання за 8 с — «нема», пізнє читання все одно замінює", () => {
  const env = { task: "t", it: "a" }, timers = [], painted = [];
  const h = run({ env, painted, spaceNow: () => ({ id: env.space }), setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (n) => { if (n) timers[n - 1].cleared = true; } },
    `let currentTaskId, picked; const agmSearchRepaint = () => painted.push(1);
    ${cut("function cmtKeyNow()")}
    ${/^const CMT_SEARCH_MS = .*\nlet cmtSearch = .*$/m.exec(SRC)[0]}\n${cut("function cmtSearchedOut(")}
    return (read) => { currentTaskId = env.task; picked = env.it; return cmtSearchedOut(read); };`);
  assert.equal(h(false), false);
  assert.equal(h(false), false);
  assert.deepEqual([timers.length, timers[0].ms], [1, 8000]);
  timers[0].f();
  assert.deepEqual([h(false), painted.length], [true, 1]);
  env.it = "b";
  assert.equal(h(false), false, "інша ітерація шукає наново");
  env.space = "s2";
  assert.equal(h(false), false);
  assert.equal(timers.length, 3, "інший простір з тими самими id шукає наново");
  assert.equal(h(true), false);
  assert.equal(timers[2].cleared, true, "прочитали — таймер знято");
  assert.equal(h(false), false);
  assert.equal(timers.length, 4);
  assert.match(SRC, /read: !!s \|\| cmtSearchedOut\(!!s\) \}; \}\);/);
});

test("«які рядки чекають на дизайнера» — одна функція для числа, слова й кліку: відповідь словами й пропущені слова теж, «зроблено» — ні", () => {
  const rows = [{ state: "made", item: { key: "team:x" } }, { state: "said", item: { key: "pin:p1" } }, { state: "missed", item: { key: "pin:p2" } }];
  const model = { groups: [{ id: "waiting", rows }] };
  assert.deepEqual(waitingRows(model).map((r) => r.state), ["said", "missed"]);
  assert.equal(waitingCount(model, []), 2);
  const pick = run({ waitingRows }, `const agmIslandCards = () => null; ${/^const agmWaitingRow = .*$/m.exec(SRC)[0]}\n return agmWaitingRow;`);
  assert.equal(pick(model).state, "said");
  assert.equal(pick({ groups: [{ id: "waiting", rows: rows.slice(0, 1) }] }), null);
  assert.match(cut("function paintIslandAgent() {"), /const owed = state0 === 'done' && waitingRows\(islCards\)\.length > 0;/);
  assert.match(cut("function agmRevealWaiting() {"), /const waiting = waitingRows\(agmIslandCards\(\)\);/);
});

test("рядка на екрані нема — картку не розгорнуто, нічого не «побачено»", () => {
  const did = [];
  const h = run({ did }, `const agentUi = {}, agentSeenOpen = () => did.push("seen"), paintAgent = () => did.push("paint"), agentCards = { querySelectorAll: () => [] };
    ${cut("function agmFocusWaiting(")} return (row) => { agmFocusWaiting(row); return agentUi.open ?? null; };`);
  assert.equal(h({ item: { key: "pin:p9" } }), null);
  assert.deepEqual(did, ["paint"]);
});

test("✓ на A, потім ✓ на B, поки читається: виконуються обидва — одна відкладена дія на коментар", async () => {
  const { env, h } = waiter();
  h.read({ comments: [{ id: "c1" }, { id: "c2" }] }); h.forget();
  const a = h.resolve("c1"), b = h.resolve("c2");
  h.read({ comments: [{ id: "c1" }, { id: "c2" }] });
  assert.deepEqual([await a, await b], [{ ok: true }, { ok: true }]);
  assert.deepEqual(env.done, ["c1", "c2"]);
});

test("«Чекає» лише через стару картку: знімок змінених сторінок живе так, ніби стан «done»; чекає запит — знімка нема", () => {
  const body = cut("function paintIslandAgent() {");
  const line = (head) => body.match(new RegExp(`^  ${head}[^\\n]*$`, "m"))[0];
  const code = [line("const owed = "), line("const state = "), line("const finished = "), line("islandSnap = ")].join("\n");
  const snap = (waits) => run({ state0: "done", waits, busy: false, islCards: { groups: [{ id: "waiting", rows: [{ state: "said" }] }] }, waitingRows, recentPages: new Set(["home"]), recentAt: 1, freshRecent: (s) => s, doneSnapshot },
    `let islandSnap = null, islandPrevState = "working";\n${code}\nreturn [state, finished, islandSnap && [...islandSnap]];`);
  assert.deepEqual(snap(false), ["waiting", true, ["home"]]);
  assert.deepEqual(snap(true), ["waiting", false, null]);
});
