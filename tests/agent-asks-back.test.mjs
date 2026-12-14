// Тост про запит у фонових задачах, число для бейджа й тексти черги, що повертаються після «Зупинити й оновити» (A4): чисті функції моделі чату.
import assert from "node:assert/strict";
import test from "node:test";
import { askToastPlan, askToasts, stashBack, takeBack } from "../app/agent-chat-model.js";

const A = (space, task, request, type = "permission") => ({ space, task, request, type, chat: "c", title: "T" });

test("тост: запити не з поточної задачі, кожен один раз; запит, що зник, забувається", () => {
  const cur = { space: "s", task: "t1" };
  const r1 = askToasts([A("s", "t1", "r0"), A("s", "t2", "r1")], cur, new Set());
  assert.deepEqual(r1.fresh.map((x) => x.key), ["s/t2/r1"], "запит поточної задачі тосту не дає");
  const r2 = askToasts([A("s", "t2", "r1")], cur, r1.seen);
  assert.deepEqual(r2.fresh, [], "той самий запит удруге тосту не дає");
  const r3 = askToasts([], cur, r2.seen);
  assert.equal(r3.seen.size, 0, "запит зник — ключ забуто");
  const r4 = askToasts([A("s", "t2", "r1")], cur, r3.seen);
  assert.equal(r4.fresh.length, 1, "той самий ключ після зникнення — знову новий");
});

test("тост: без поточної задачі (екран «Задачі», «Огляд», «Флоу») не виключається нічого", () => {
  const r = askToasts([A("s", "t1", "r0"), A("s", "t2", "r1")], null, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["s/t1/r0", "s/t2/r1"]);
});

test("тост: картка видна лише для чату, який показує панель: запит ІНШОГО чату тієї ж задачі тост дає, запит показаного чату — ні", () => {
  const asks = [{ ...A("s", "t1", "r0"), chat: "shown" }, { ...A("s", "t1", "r1"), chat: "other" }];
  const r = askToasts(asks, { space: "s", task: "t1", chat: "shown" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["s/t1/r1"]);
  const none = askToasts(asks, { space: "s", task: "t1", chat: "" }, new Set());      // панель без чату: жодна картка не видна
  assert.equal(none.fresh.length, 2);
});

test("тост: однакові id задач у різних просторах — різні запити", () => {
  const r = askToasts([A("a", "t1", "r1"), A("b", "t1", "r1")], { space: "a", task: "t1" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["b/t1/r1"]);
});

test("тост: однакові id задач у двох ЧУЖИХ просторах — два запити, не один", () => {
  const r = askToasts([A("a", "t1", "r1"), A("b", "t1", "r1")], { space: "z", task: "t9" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["a/t1/r1", "b/t1/r1"]);
});

test("тост: сміття замість списку не падає", () => {
  assert.deepEqual(askToasts(null, null, new Set()).fresh, []);
  assert.deepEqual(askToasts([null, 3, "x"], { space: "s", task: "t" }, new Set()).fresh.length, 0);
});

test("текст тосту: один запит називає задачу, питання — «відповіді», невідома назва — нейтрально, кілька — одним рядком із числом", () => {
  const titleOf = (a) => ({ t2: "Головна", t3: "  " }[a.task] ?? "");
  const fresh = (...xs) => xs.map((a) => ({ key: "k", ...a }));
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r")), { here: "s", titleOf }), { key: "agmAskPerm", arg: "Головна", go: "t2" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r", "ask")), { here: "s", titleOf }), { key: "agmAskQuest", arg: "Головна", go: "t2" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t3", "r")), { here: "s", titleOf }), { key: "agmAskAway", arg: undefined, go: "t3" }, "порожня назва — нейтральний текст, не id");
  assert.deepEqual(askToastPlan(fresh(A("s", "t9", "r")), { here: "s", titleOf }), { key: "agmAskAway", arg: undefined, go: "t9" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r"), A("s", "t3", "r")), { here: "s", titleOf }), { key: "agmAskMany", arg: 2, go: "t2" });
  assert.equal(askToastPlan([], { here: "s", titleOf }), null);
  assert.equal(askToastPlan(null, { here: "s", titleOf }), null);
  assert.equal(askToastPlan([null, 3], { here: "s", titleOf }), null);
});

test("тост: «Відкрити» — лише в задачу ЦЬОГО простору; з кількох береться перша своя", () => {
  const titleOf = () => "Задача";
  assert.equal(askToastPlan([A("other", "t9", "r")], { here: "s", titleOf }).go, null, "чужий простір — без дії");
  assert.equal(askToastPlan([A("other", "t9", "r"), A("s", "t4", "r")], { here: "s", titleOf }).go, "t4");
  assert.equal(askToastPlan([A("other", "t9", "r"), A("other", "t8", "r")], { here: "s", titleOf }).go, null);
});

test("тексти черги: складаються по задачах, забираються лише своєю задачею (ключ `простір|задача`), порожні відкидаються", () => {
  let raw = stashBack(null, [{ space: "s", task: "t1", text: "перше" }, { space: "s", task: "t2", text: "інше" }, { space: "s", task: "t3", text: "  " }]);
  raw = stashBack(raw, [{ space: "s", task: "t1", text: "друге" }]);
  const a = takeBack(raw, "s|t1");
  assert.equal(a.text, "перше\nдруге");
  const b = takeBack(a.rest, "s|t2");
  assert.equal(b.text, "інше");
  assert.equal(b.rest, null, "нічого не лишилось — ключ зі сховища прибирається");
  assert.equal(takeBack(raw, "x|t1").text, "", "чужий простір із тим самим id задачі нічого не забирає");
  assert.equal(takeBack(raw, "s|t3").text, "");
});

test("тексти черги: дві задачі в сховищі, забрано одну — друга лишається", () => {
  const raw = stashBack(null, [{ space: "s", task: "t1", text: "а" }, { space: "s", task: "t2", text: "б" }]);
  const got = takeBack(raw, "s|t2");
  assert.equal(got.text, "б");
  assert.deepEqual(JSON.parse(got.rest).map((x) => x.task), ["t1"]);
});

test("тексти черги: зіпсований вміст сховища не валить", () => {
  assert.equal(takeBack("{not json", "s|t").text, "");
  assert.equal(takeBack("42", "s|t").text, "");
  assert.equal(JSON.parse(stashBack("{oops", [{ space: "s", task: "t", text: "x" }]))[0].text, "x");
});
