// Картки запитів у чаті панелі: клік проходить той самий `clickGuard`, що й над острівцем. Відповіджена картка стає перед рештою відкритих (`agent-chat-model`), і під нерухомим
// курсором опиняється ІНША: без утримання другий клік подвійного дозволив би команду, якої дизайнер не читав.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as cards from "../app/island-cards.js";
import { applyEvent, markAnswering, newChat, openAsks } from "../app/agent-chat-model.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const part = (from, to) => { const i = SRC.indexOf(from); assert.ok(i >= 0, from); const j = SRC.indexOf(to, i); assert.ok(j > i, to); return SRC.slice(i, j + to.length); };
const fn = (name) => part(`function ${name}(`, "\n}\n");
const { GUARD_MS } = cards;

/** Справжні функції оболонки над справжньою моделлю чату. `click` повертає, чи пішла дія; відповідь `answers` потрібна лише формі питання. */
function shell() {
  const chat = newChat(), agm = { state: { chat, chatId: "c1" } };
  const dep = { ...cards, openAsks, agm, readAnswers: (c) => c.answers };
  const code = `let currentTaskId = "t1"; ${part("let agmCards = {", ";\n")} ${part("const agmScope = ", ";\n")} ${fn("agmStampCards")} ${fn("agmCardOk")}
    return { stamp: agmStampCards, ok: agmCardOk, task: (v) => { currentTaskId = v; }, until: () => agmCards.until, list: () => { ${part("agmCards = { ...agmCards", ";")} } };`;
  const s = new Function(...Object.keys(dep), code)(...Object.values(dep));
  const card = (request, type = "permission") => applyEvent(chat, { type, request, title: request, options: [], questions: [{ key: "q", label: "?", options: [{ value: "a", label: "a" }] }] });
  const click = (request, at, act = "perm", answers = {}) => s.ok({ dataset: { agmAct: act, request }, closest: () => ({ answers }) }, at);
  return { ...s, agm, chat, card, click };
}

test("дві відкриті картки: клік відповів на другу — той самий курсор на першій ще GUARD_MS нічого не дозволяє", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.stamp(10000); s.card("b"); s.stamp(20000);
  assert.equal(s.click("b", 30000), true);
  assert.equal(s.click("a", 30080), false, "другий клік подвійного, ще до перемальовки");
  markAnswering(s.chat, "permission", "b"); s.stamp(30100);
  assert.equal(s.click("a", 30100 + GUARD_MS - 1), false, "набір змінився — утримання від перемальовки");
  assert.equal(s.click("b", 40000), false, "відповідь уже в дорозі");
  assert.equal(s.click("a", 30100 + GUARD_MS), true);
});

test("перша картка на чистому місці приймає клік одразу; нова поряд із відкритою зсуває її — утримання", () => {
  const s = shell();
  s.stamp(0); s.stamp(10000); s.card("a"); s.stamp(10050);
  assert.equal(s.click("a", 10060), true);
  const q = shell();
  q.stamp(0); q.card("a"); q.stamp(10000); q.card("b"); q.stamp(10300);
  assert.equal(q.click("a", 10400), false); assert.equal(q.click("a", 10300 + GUARD_MS), true);
});

test("наступна картка того самого ходу стає на місце відповідженої: утримання йде від самого кліку", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.stamp(10000); assert.equal(s.click("a", 11000), true);
  applyEvent(s.chat, { type: "permission.done", request: "a", outcome: "allow_once" }); s.stamp(11020);
  s.card("b"); s.stamp(11100);
  assert.equal(s.click("b", 11000 + GUARD_MS - 1), false); assert.equal(s.click("b", 11000 + GUARD_MS), true);
});

test("інша розмова чи задача під курсором: намальоване не відповідає, а свіжо намальоване має своє утримання", () => {
  const s = shell();
  s.card("a"); s.stamp(10000);
  assert.equal(s.click("a", 10100), false, "відкрили розмову з карткою — не наосліп");
  s.agm.state.chatId = "c2"; assert.equal(s.click("a", 20000), false, "картка ще з попередньої розмови");
  s.stamp(20000); assert.equal(s.click("a", 20100), false); assert.equal(s.click("a", 20000 + GUARD_MS), true);
  s.task("t2"); assert.equal(s.click("a", 30000), false);
});

test("під тим самим id уже інший запит — намальоване не діє", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.stamp(10000);
  s.chat.byId.get("permission:a").title = "інша команда";
  assert.equal(s.click("a", 20000), false);
  s.stamp(20000); assert.equal(s.click("a", 20000 + GUARD_MS - 1), false); assert.equal(s.click("a", 20000 + GUARD_MS), true);
});

test("«Відповісти» без вибору показує помилку й утримання не починає", () => {
  const s = shell();
  s.stamp(0); s.card("q", "ask"); s.stamp(10000);
  assert.equal(s.click("q", 11000, "ask-accept"), true, "контролер покаже «дайте відповідь»"); assert.ok(s.until() <= 10000 + GUARD_MS);
  assert.equal(s.click("q", 11050, "ask-accept", { q: "a" }), true); assert.equal(s.until(), 11050 + GUARD_MS);
});

test("проводка: клік у чаті проходить охорону лише для дій карток; перемальовка ставить мітку", () => {
  const click = part("const agmOnClick = (host) => (e) => {", "\n};\n");
  assert.match(click, /if \(CARD_ACTS\.has\(el\.dataset\.agmAct\) && !agmCardOk\(el, Date\.now\(\)\)\) return;\s*agmDispatch\(el\);/);
  assert.match(SRC, /const CARD_ACTS = new Set\(\['perm', 'ask-accept', 'ask-decline'\]\);/);
  assert.match(fn("agmPaintChat"), /agmStampCards\(Date\.now\(\)\);/);
  assert.match(fn("agmPaintChat"), /if \(isHist\) \{[\s\S]*?agmCards = \{ \.\.\.agmCards, scope: '' \};[\s\S]*?\} else \{/, "перелік: картка з-під рядка має своє утримання");
});

test("подвійний клік по рядку переліку: картка, що стала під курсор, пів секунди не відповідає — і в тій самій розмові", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.stamp(10000); s.list();
  assert.equal(s.click("a", 20000), false, "поки стоїть перелік");
  s.stamp(20000); assert.equal(s.click("a", 20080), false); assert.equal(s.click("a", 20000 + GUARD_MS), true);
});

test("порожній аркуш після `reset` тієї самої розмови не малюється: повтор іде слідом, а місце читача губилось би", () => {
  const paint = (state, agmPainted, listed = false) => new Function("agentHost", "agm", "agmPainted", `${fn("agmPaintChat").replace("const opened", "return 'painted'; const opened")} return agmPaintChat();`)({ querySelector: () => ({ querySelector: () => (listed ? {} : null) }) }, { state, historyOpen: () => !!state.history }, agmPainted);
  const chat = newChat(); applyEvent(chat, { type: "text", id: "m", text: "a" }); applyEvent(chat, { type: "reset" });
  assert.equal(paint({ chat }, chat), undefined, "старе лишається на екрані");
  assert.equal(paint({ chat, history: true }, chat), "painted", "просять перелік — він малюється");
  assert.equal(paint({ chat }, chat, true), "painted", "на екрані перелік, а просять чат");
  assert.equal(paint({ chat }, null), "painted", "інша розмова: старого на екрані нема чого тримати");
  applyEvent(chat, { type: "text", id: "m", text: "a" }); assert.equal(paint({ chat }, chat), "painted");
  assert.equal(paint({ chat: newChat() }, null), "painted");
});
