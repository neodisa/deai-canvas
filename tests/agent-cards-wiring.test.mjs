// Проводка карток у `app/app.js`, якої не бачить жоден інший unit-файл: функції вирізаються з файла й виконуються на заглушках.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { waitingCount } from "../app/agent-cards.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const cut = (head) => { const i = SRC.indexOf(head); assert.ok(i >= 0, `у app.js нема «${head}»`); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const run = (deps, code) => new Function(...Object.keys(deps), code)(...Object.values(deps));

test("вкладка задачі памʼятається: новий контролер стартує з тієї, що була", () => {
  const made = [];
  const deps = { agmAllowed: () => true, spaceNow: () => ({ id: "s" }), currentTaskId: "t", isStale: () => false, agmDrop() {}, agmClient: {}, agmPinInfo() {}, agmPinIds() {}, cmtSnap: null,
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

test("відповідь на картці, де агент чекає, іде `card-reply` (репліка й віддача — в контролері); не лягла — набране лишається", async () => {
  const sent = [], drafts = {};
  let ok = true;
  const on = run({ closeAgent() {}, islandEl: {}, agmSearchTab() {}, agmCardAct() {}, cardUndo() {}, paintAgent() {}, agm: { act: async (n, d) => { sent.push([n, d.key]); return ok; } },
    agentUi: { drafts, cards: { groups: [{ rows: [{ item: { key: "pin:a" }, state: "waiting", key: "local:a" }, { item: { key: "pin:b" }, state: "open", key: "local:b" }] }] } },
    routePanelEvent: async () => ({ ok: true }), editCtlNow() {}, agentCtx: {}, myName: () => "x", OWNER_AUTHOR: "owner" }, `${cut("async function onAgentEvent(ev) {")}return onAgentEvent;`);
  await on({ type: "fe-reply", source: "pin", key: "pin:a", text: "так" });
  await on({ type: "fe-reply", source: "pin", key: "pin:b", text: "ні" });
  ok = false;
  await on({ type: "fe-reply", source: "pin", key: "pin:a", text: "ще" });
  assert.deepEqual([sent, drafts], [[["card-reply", "local:a"], ["card-reply", "local:a"]], { "pin:a": "ще" }]);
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
