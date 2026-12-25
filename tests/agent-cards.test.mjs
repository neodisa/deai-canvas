/** Картки режиму агента: стан рядка, групи, «Віддати всі». Чиста модель (`app/agent-cards.js`). */
import assert from "node:assert/strict";
import test from "node:test";
import { cardsModel, cardKey, cardChanges } from "../app/agent-cards.js";

const pin = (id, state = "new", extra = {}) => ({ key: `pin:${id}`, source: "pin", id, n: 1, state, thread: [], title: id, ...extra });
const other = (source, id, state = "new") => ({ key: `${source}:${id}`, source, id, state, thread: [], title: id });
const sections = (items) => ({ awaiting: items.filter((i) => i.state === "awaiting"), queue: items.filter((i) => i.state === "new" || i.state === "working"), done: items.filter((i) => i.state === "done" || i.state === "withdrawn") });
const turn = (pins, state = "queued", extra = {}) => ({ id: "t-" + pins.join(""), pins, state, chat: "c1", ...extra });
const run = (items, o = {}) => cardsModel({ sections: sections(items), batch: { turns: [], pending: [], handed: [], listener: "nobody", ...o.batch }, asking: o.asking, recent: o.recent });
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

test("хід картки: у черзі й у роботі — «В роботі» зі своїм ×; хід чату — без ×; відкритий запит — «Чекають на вас»", () => {
  const items = [pin("a"), pin("b"), pin("c"), pin("d")];
  const m = run(items, { batch: { turns: [turn(["a"], "running", { card: "local:a", chat: "c2" }), turn(["b"], "queued", { card: "local:b" }), turn(["c"], "queued"), turn(["d"], "running", { card: "local:d", chat: "c9" })] }, asking: new Set(["c9"]) });
  assert.deepEqual(group(m, "work"), ["a", "b", "c"]);
  assert.deepEqual(["a", "b", "c"].map((id) => [row(m, id).state, row(m, id).cancel, row(m, id).send]), [["working", true, false], ["queued", true, false], ["queued", false, false]]);
  assert.deepEqual(group(m, "waiting"), ["d"]);
  assert.equal(row(m, "d").askChat, "c9");
  assert.deepEqual(m.sendKeys, []);
});

test("відповідь агента останньою — «Чекають на вас»; закрита — «Готові», щойно закрита видима при згорнутій складці", () => {
  const m = run([pin("a", "awaiting"), pin("b", "done"), pin("c", "done")], { recent: new Set(["pin:c"]) });
  assert.deepEqual(group(m, "waiting"), ["a"]);
  assert.equal(row(m, "a").send, false);
  assert.deepEqual(m.done.map((r) => [r.item.id, r.recent]), [["b", false], ["c", true]]);
  assert.equal(m.count, 1);
});

test("«Зовні»: віддана чекає агента (ніхто не слухає — лишається у «Відкриті» з ×), слухає — у черзі, взята — в роботі, тримач зник — знову «↑»", () => {
  const h = (card, taken = null, gone = false) => ({ card, n: 1, at: 1, taken, gone });
  const by = { by: { who: "Claude Code" }, at: 1, replies: 0 };
  const nobody = run([pin("a")], { batch: { handed: [h("local:a")] } });
  assert.deepEqual([group(nobody, "open"), row(nobody, "a").state, row(nobody, "a").send, row(nobody, "a").cancel, nobody.sendKeys], [["a"], "unheard", false, true, []]);
  const heard = run([pin("a")], { batch: { handed: [h("local:a")], listener: "listening" } });
  assert.deepEqual([group(heard, "work"), row(heard, "a").state], [["a"], "queued"]);
  const taken = run([pin("a"), pin("b")], { batch: { handed: [h("local:a", by), h("local:b", by, true)] } });
  assert.deepEqual([row(taken, "a").state, row(taken, "a").who, row(taken, "a").since, row(taken, "a").cancel], ["taken", "Claude Code", 1, true]);
  assert.equal(row(run([pin("a")], { batch: { handed: [h("local:a", { ...by, by: { who: "mcp-0a1b2c3d4e5f" } })] } }), "a").who, "", "внутрішній номер сервера замість імені не показуємо");
  assert.deepEqual([row(taken, "b").state, row(taken, "b").send, row(taken, "b").cancel, taken.sendKeys], ["gone", true, true, ["local:b"]]);
  const asked = run([pin("a", "awaiting", { thread: [{ who: "agent", text: "?" }] })], { batch: { handed: [h("local:a", by)] } });
  assert.deepEqual(group(asked, "waiting"), ["a"]);
});

test("чип у полі чату позначає картку, а не знімає «↑»; чужі форми даних не валять модель", () => {
  const m = run([pin("a")], { batch: { pending: ["a"], turns: [null, {}, { pins: 1 }], handed: [null, {}] } });
  assert.deepEqual([row(m, "a").inChat, row(m, "a").send], [true, true]);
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

test("поки картку хтось тримає, її можна забрати — і коли агент уже відповів на ній; імʼя тримача з `who` картки, номер MCP не показуємо", () => {
  const h = (o = {}) => ({ card: "local:a", n: 1, at: 1, taken: { by: { who: "mcp-0a1b" }, at: 5, replies: 0 }, gone: false, ...o });
  const item = { key: "pin:a", source: "pin", type: "pin", id: "a", n: 1, state: "awaiting", thread: [{ who: "agent" }], title: "a" };
  const first = (handed) => cardsModel({ sections: { awaiting: [item], queue: [], done: [] }, batch: { handed, listener: "nobody" } }).groups[0];
  for (const gone of [false, true]) {
    const g = first([h({ gone })]);
    assert.deepEqual([g.id, g.rows[0].state, g.rows[0].cancel, g.rows[0].send], ["waiting", "waiting", true, false]);
  }
  assert.equal(first([]).rows[0].cancel, false);
  const open = { ...item, state: "new", thread: [] };
  const taken = (handed) => cardsModel({ sections: { awaiting: [], queue: [open], done: [] }, batch: { handed } }).groups[0].rows[0].who;
  assert.equal(taken([h()]), "");
  assert.equal(taken([h({ who: "Codex" })]), "Codex");
  assert.equal(taken([h({ who: null })]), "");
});
