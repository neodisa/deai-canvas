/** Картки режиму агента: стан рядка, групи, «Віддати всі». Чиста модель (`app/agent-cards.js`). */
import assert from "node:assert/strict";
import test from "node:test";
import { cardsModel, cardKey, cardChanges } from "../app/agent-cards.js";

const pin = (id, state = "new", extra = {}) => ({ key: `pin:${id}`, source: "pin", id, n: 1, state, thread: [], title: id, ...extra });
const other = (source, id, state = "new") => ({ key: `${source}:${id}`, source, id, state, thread: [], title: id });
const sections = (items) => ({ awaiting: items.filter((i) => i.state === "awaiting"), queue: items.filter((i) => i.state === "new" || i.state === "working"), done: items.filter((i) => i.state === "done" || i.state === "withdrawn") });
const card = (id, state, extra = {}) => ({ card: `local:${id}`, state, ...extra });
const run = (items, o = {}) => cardsModel({ sections: sections(items), cards: o.cards, pending: o.pending, listener: o.listener, recent: o.recent });
const group = (m, id) => m.groups.find((g) => g.id === id)?.rows.map((r) => r.item.id) ?? [];
const row = (m, id) => [...m.groups.flatMap((g) => g.rows), ...m.done].find((r) => r.item.id === id);

test("відкритий коментар — рядок «Відкриті» з «↑», і тільки він іде у «Віддати всі»", () => {
  const m = run([pin("a"), pin("b"), other("flow", "fe_1"), other("tuner", "pkg"), other("team", "t1")]);
  assert.deepEqual(group(m, "open"), ["a", "b"]);
  assert.deepEqual(group(m, "flow"), ["fe_1", "pkg"]);
  assert.deepEqual(group(m, "team"), ["t1"]);
  assert.deepEqual(m.sendKeys, ["local:a", "local:b"]);
  assert.equal(m.count, 5);
  assert.equal(row(m, "a").send, true);
  for (const id of ["fe_1", "pkg", "t1"]) assert.equal(row(m, id).send, false, id);
  assert.equal(cardKey("a"), "local:a");
});

test("хід картки: у черзі й у роботі — «В роботі» зі своїм ×; хід чату — без ×; запит агента — «Чекають на вас» із самим запитом і чатом, якому відповідати", () => {
  const request = { request: "r1", type: "permission", chat: "c9" };
  const step = { kind: "edit", title: "Edit", where: "a.css" };
  const m = run([pin("a"), pin("b"), pin("c"), pin("d")], { cards: [card("a", "working", { step, chat: "c2" }), card("b", "queued", { wait: "slot" }), card("c", "queued", { via: "chat" }), card("d", "waiting", { on: "permission", request })] });
  assert.deepEqual(group(m, "work"), ["a", "b", "c"]);
  assert.deepEqual(["a", "b", "c"].map((id) => [row(m, id).state, row(m, id).cancel, row(m, id).send]), [["working", true, false], ["queued", true, false], ["queued", false, false]]);
  assert.deepEqual([row(m, "a").step, row(m, "a").chat, row(m, "b").wait], [step, "c2", "slot"]);
  assert.deepEqual([group(m, "waiting"), row(m, "d").state, row(m, "d").ask, row(m, "d").askChat, row(m, "d").cancel], [["d"], "ask", request, "c9", true]);
  assert.deepEqual(m.sendKeys, []);
});

test("повернута й знята з причиною — «Відкриті» з «↑»; непрочитане, недонесене й слова агента їдуть у рядок", () => {
  const m = run([pin("a"), pin("b", "new", { n: 2 })], { cards: [card("a", "returned", { reason: "failed", words: "не вийшло" }), card("b", "open", { reason: "limit", resetsAt: 5, unheard: true, unsent: "ще слово" })] });
  assert.deepEqual([group(m, "open"), row(m, "a").state, row(m, "a").reason, row(m, "a").words, row(m, "a").send], [["a", "b"], "returned", "failed", "не вийшло", true]);
  assert.deepEqual([row(m, "b").reason, row(m, "b").resetsAt, row(m, "b").unread, row(m, "b").unsent], ["limit", 5, true, "ще слово"]);
});

test("відповідь агента останньою — «Чекають на вас»; закрита — «Готові», щойно закрита видима при згорнутій складці", () => {
  const m = run([pin("a", "awaiting"), pin("b", "done"), pin("c", "done")], { recent: new Set(["pin:c"]) });
  assert.deepEqual(group(m, "waiting"), ["a"]);
  assert.equal(row(m, "a").send, false);
  assert.deepEqual(m.done.map((r) => [r.item.id, r.recent]), [["b", false], ["c", true]]);
  assert.equal(m.count, 1);
});

test("«Зовні»: віддана чекає агента (ніхто не слухає — лишається у «Відкриті» з ×), слухає — у черзі, взята — в роботі, тримач зник — знову «↑»", () => {
  const nobody = run([pin("a")], { cards: [card("a", "handed", { since: 1 })] });
  assert.deepEqual([group(nobody, "open"), row(nobody, "a").state, row(nobody, "a").send, row(nobody, "a").cancel, nobody.sendKeys], [["a"], "unheard", false, true, []]);
  const heard = run([pin("a")], { cards: [card("a", "handed")], listener: { state: "listening", who: null } });
  assert.deepEqual([group(heard, "work"), row(heard, "a").state], [["a"], "queued"]);
  const held = (extra) => card("a", "working", { by: "outside", since: 7, who: "Claude Code", ...extra });
  const taken = run([pin("a")], { cards: [held()] });
  assert.deepEqual([row(taken, "a").state, row(taken, "a").who, row(taken, "a").since, row(taken, "a").cancel, row(taken, "a").send], ["taken", "Claude Code", 7, true, false]);
  assert.equal(row(run([pin("a")], { cards: [held({ who: "mcp-0a1b2c3d4e5f" })] }), "a").who, "", "внутрішній номер сервера замість імені не показуємо");
  assert.equal(row(run([pin("a")], { cards: [held({ who: null })] }), "a").who, "");
  const gone = run([pin("a")], { cards: [held({ gone: true })] });
  assert.deepEqual([row(gone, "a").state, row(gone, "a").send, row(gone, "a").cancel, gone.sendKeys], ["gone", true, true, ["local:a"]]);
  const asked = run([pin("a", "awaiting")], { cards: [card("a", "waiting", { on: "reply", who: null })] });
  assert.deepEqual([group(asked, "waiting"), row(asked, "a").cancel], [["a"], true], "поки картку тримають, її можна забрати");
  assert.equal(row(run([pin("a", "awaiting")], { cards: [card("a", "waiting", { on: "reply" })] }), "a").cancel, false);
});

test("чип у полі чату позначає картку, а не знімає «↑»; чужі форми даних не валять модель; картка, якої ще нема у відповіді, — відкрита", () => {
  const m = run([pin("a")], { pending: ["a"], cards: [null, {}, 7] });
  assert.deepEqual([row(m, "a").inChat, row(m, "a").send, row(m, "a").state], [true, true, "open"]);
});

test("для читача екрана: лише зміна стану відомої картки, перший показ мовчить", () => {
  const t = (k, ...a) => [k, ...a].join(" ");
  const first = cardChanges(null, run([pin("a", "new", { n: 3 })]), t);
  assert.deepEqual(first.lines, []);
  const next = cardChanges(first.states, run([pin("a", "awaiting", { n: 3 }), pin("b", "done", { n: 4 })]), t);
  assert.deepEqual(next.lines, ["agkSay 3 agkSayWaiting"]);
  assert.deepEqual(cardChanges(next.states, run([pin("a", "awaiting", { n: 3 })]), t).lines, []);
});

test("піни в групі стоять за номером — і в такому ж порядку їх віддає «Віддати всі»", () => {
  const m = run([pin("b", "new", { n: 2 }), pin("a", "new", { n: 1 })]);
  assert.deepEqual([group(m, "open"), m.sendKeys], [["a", "b"], ["local:a", "local:b"]]);
});

test("закрита картка з недонесеними словами — «Чекають на вас» із «↑», а не «Готові»; `next` і `unsent` їдуть у рядок", () => {
  const m = run([pin("a", "done"), pin("b", "new", { n: 2 })], { cards: [card("a", "done", { unsent: "ще слово" }), card("b", "queued", { next: "і ще" })] });
  assert.deepEqual([group(m, "waiting"), row(m, "a").state, row(m, "a").send, m.sendKeys, m.done.length], [["a"], "missed", true, [], 0]);
  assert.equal(row(m, "b").next, "і ще");
});

test("агент сказав і не закрив (`on: \"words\"`) — «Чекають на вас» зі своєю «↑», зі словами; це не картка запиту", () => {
  const m = run([pin("a")], { cards: [card("a", "waiting", { on: "words", words: "чи так?" })] });
  assert.deepEqual([group(m, "waiting"), row(m, "a").state, row(m, "a").send, row(m, "a").ask, row(m, "a").words], [["a"], "said", true, null, "чи так?"]);
});

test("S1: «Віддати всі» бере лише рядки «Відкритих»: ні недонесені слова закритої картки, ні слова агента без закриття", () => {
  const m = run([pin("a"), pin("b"), pin("c", "done")], { cards: [card("a", "open"), card("b", "waiting", { on: "words" }), card("c", "done", { unsent: "ще" })] });
  assert.deepEqual([m.sendKeys, row(m, "b").send, row(m, "c").send], [["local:a"], true, true]);
});

test("картинка картки їде в рядок", () => {
  const m = run([pin("a", "done")], { cards: [card("a", "done", { picture: { turn: "t-1" } })] });
  assert.equal(row(m, "a").picture.turn, "t-1");
});

test("картка, на чий готовий рядок саме відповідають, лишається готовою й свіжою, хоч пін уже відкрито, і з тією ж картинкою", () => {
  const sections = { awaiting: [], queue: [{ id: "p1", key: "pin:p1", source: "pin", n: 1, state: "new" }], done: [] };
  const pic = { turn: "t-000000000002", after: "a.jpg" };
  const m = cardsModel({ sections, cards: [{ card: "local:p1", state: "open" }], held: new Map([["local:p1", pic]]) });
  assert.deepEqual([m.groups, m.done.map((r) => [r.state, r.recent, r.send, r.picture])], [[], [["done", true, false, pic]]]);
  assert.equal(cardsModel({ sections, cards: [{ card: "local:p1", state: "open" }] }).groups[0].id, "open");
});
