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

test("картинка ходу, що прийшла пізно, зсуває відкриту картку — утримання", () => {
  const s = shell(), id = "t-000000000001";
  for (const ev of [{ type: "user", text: "a", turn: id }, { type: "turn", phase: "start", id }, { type: "turn", phase: "end", id, results: {} }]) applyEvent(s.chat, ev);
  s.stamp(0); s.card("a"); s.stamp(10000);
  applyEvent(s.chat, { type: "picture", turn: id }); s.stamp(20000);
  assert.equal(s.click("a", 20100), false); assert.equal(s.click("a", 20000 + GUARD_MS), true);
});

test("дві відкриті картки: клік відповів на другу — той самий курсор на першій ще GUARD_MS нічого не дозволяє", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.stamp(10000); s.card("b"); s.stamp(20000);
  assert.equal(s.click("b", 30000), true);
  assert.equal(s.click("a", 30080), false, "другий клік подвійного, ще до перемальовки");
  markAnswering(s.chat, "permission", "b"); s.stamp(30100);
  assert.equal(s.click("a", 30000 + GUARD_MS - 1), false, "відповідь у дорозі нічого не зсунула: утримання йде від кліку");
  assert.equal(s.click("b", 40000), false, "відповідь уже в дорозі");
  assert.equal(s.click("a", 30000 + GUARD_MS), true);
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

test("підсумок прийшов пізно: відповіджена картка стає вище, відкрита з'їжджає — утримання, хоч набір відкритих той самий", () => {
  const s = shell();
  s.stamp(0); s.card("a"); s.card("b"); s.stamp(10000);
  assert.equal(s.click("b", 20000), true); markAnswering(s.chat, "permission", "b"); s.stamp(20010);
  applyEvent(s.chat, { type: "permission.done", request: "b", outcome: "allow_once" }); s.stamp(23000);
  assert.equal(s.click("a", 23100), false); assert.equal(s.click("a", 23000 + GUARD_MS), true);
  for (let k = 0; k < 50; k++) { applyEvent(s.chat, { type: "text", id: "m", text: "x" }); s.stamp(24000 + k * 100); }
  const t = shell(); t.stamp(0); t.card("a"); t.stamp(10000);
  for (let k = 0; k < 50; k++) { applyEvent(t.chat, { type: "text", id: "m", text: "x" }); t.stamp(10100 + k * 100); }
  assert.equal(t.click("a", 15100), true, "текст, що друкується, утримання не продовжує");
});

test("повільний подвійний клік системи — теж подвійний: другий клік на картку не діє", () => {
  const go = (act, detail) => {
    let sent = 0;
    const el = { dataset: { agmAct: act }, closest: () => null }, host = { contains: () => true };
    const click = new Function("agm", "agentHost", "composerEl", "agmCardOk", "agmDispatch", `${part("const CARD_ACTS = ", ";\n")} ${part("const agmOnClick = (host) => (e) => {", "\n};\n")} return agmOnClick;`)({}, null, null, () => true, () => { sent += 1; });
    click(host)({ target: { closest: () => el }, detail });
    return sent;
  };
  assert.equal(go("perm", 1), 1); assert.equal(go("perm", 0), 1, "клавіатура"); assert.equal(go("perm", 2), 0); assert.equal(go("ask-accept", 3), 0);
  assert.equal(go("send", 2), 1, "решта дій подвійного не боїться");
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
  assert.match(click, /if \(CARD_ACTS\.has\(el\.dataset\.agmAct\) && \(e\.detail > 1 \|\| !agmCardOk\(el, Date\.now\(\)\)\)\) return;[^\n]*\n\s*agmDispatch\(el\);/);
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
  const paint = (state, agmPainted, body = "", listed = false) => new Function("agentHost", "agm", "agmPainted", `${fn("agmPaintChat").replace("const opened", "return 'painted'; const opened")} return agmPaintChat();`)({ querySelector: () => ({ querySelector: () => (listed ? {} : null) }) }, { state, bodyHTML: () => body }, agmPainted);
  const chat = newChat(); applyEvent(chat, { type: "text", id: "m", text: "a" }); applyEvent(chat, { type: "reset" });
  assert.equal(paint({ chat }, chat), undefined, "старе лишається на екрані");
  assert.equal(paint({ chat }, chat, "<div>Агент зупинився</div>"), "painted", "аркуш чистий, а сказати є що: картка збою, рядок помилки, середовище");
  assert.equal(paint({ chat }, chat, '<div class="agc-hist"></div>'), "painted", "просять перелік — він малюється");
  assert.equal(paint({ chat }, chat, "", true), "painted", "на екрані перелік, а просять чат");
  assert.equal(paint({ chat }, null), "painted", "інша розмова: старого на екрані нема чого тримати");
  applyEvent(chat, { type: "text", id: "m", text: "a" }); assert.equal(paint({ chat }, chat), "painted");
  assert.equal(paint({ chat: newChat() }, null), "painted");
});
