// Відповіді картки питання: вільний текст у `<ключ>_custom`, невибране не йде, множинний вибір — масивом.
import assert from "node:assert/strict";
import test from "node:test";
import { answerOf, answersComplete, readAnswers, snapshotAsks, restoreAsks } from "../app/agent-answers.js";

test("вибір одного: РІВНО одне з двох (A1 `build_answers`): значення варіанта або власний текст у `<ключ>_custom`; вписаний текст перемагає позначений радіо", () => {
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: ["a"], custom: "" }), { q0: "a" });
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: ["a"], custom: "  my own " }), { q0_custom: "my own" }, "обидва разом сервер відхилив би (`bad-answer`)");
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: [], custom: "only text" }), { q0_custom: "only text" });
});

test("множинний вибір: масив значень + власний текст разом (A1 дописує «Інше» до підписів)", () => {
  assert.deepEqual(answerOf({ key: "question_1", multi: true, selected: ["h", "f"], custom: "ще й це" }), { question_1: ["h", "f"], question_1_custom: "ще й це" });
  assert.deepEqual(answerOf({ key: "question_1", multi: true, selected: [], custom: "лише своє" }), { question_1_custom: "лише своє" });
});

test("значення поля — ПЕРВІСНИЙ підпис варіанта (`value`), а не очищений `label`: відповідь іде тим, що звіряє claude", () => {
  const card = { querySelectorAll: () => [{ dataset: { key: "question_0", multi: "0" }, querySelectorAll: () => [{ value: "Round\u202e (rec.)" }], querySelector: () => null }] };
  assert.deepEqual(readAnswers(card), { question_0: "Round\u202e (rec.)" });
});

test("answersComplete: кожне питання має вибір чи власний текст; порожні питання сервер відхилив би", () => {
  const qs = [{ key: "question_0" }, { key: "question_1" }];
  assert.equal(answersComplete(qs, { question_0: "a", question_1_custom: "x" }), true);
  assert.equal(answersComplete(qs, { question_0: "a" }), false);
  assert.equal(answersComplete(qs, { question_0: "a", question_1: [] }), false, "порожній масив — не відповідь");
  assert.equal(answersComplete([], {}), false, "питань нема — відповідати нічого");
  assert.equal(answersComplete(null, {}), false);
});

test("нічого не вибрано й тексту нема — питання в тілі немає (а не порожній рядок)", () => {
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: [], custom: "" }), {});
  assert.deepEqual(answerOf({ key: "q0", multi: true, selected: [], custom: "   " }), {});
});

test("множинний вибір — масив; одиночний бере перше значення", () => {
  assert.deepEqual(answerOf({ key: "q1", multi: true, selected: ["h", "f"] }), { q1: ["h", "f"] });
  assert.deepEqual(answerOf({ key: "q1", multi: false, selected: ["h", "f"] }), { q1: "h" });
});

// підробне дерево: лише те, що читає `readAnswers`
const fs = (key, multi, values, custom) => ({
  dataset: { key, multi: multi ? "1" : "0" },
  querySelectorAll: () => values.map((v) => ({ value: v })),
  querySelector: () => (custom === undefined ? null : { value: custom }),
});

test("readAnswers збирає всі набори картки", () => {
  const card = { querySelectorAll: () => [fs("question_0", false, ["ghost"], "but round"), fs("question_1", true, ["header"]), fs("question_2", false, [], "")] };
  assert.deepEqual(readAnswers(card), { question_0_custom: "but round", question_1: ["header"] }, "питання 0: вписаний текст перемагає позначене");
  assert.deepEqual(readAnswers(null), {});
});

// підробне дерево для знімка: картка → набори → поля
const inp = (value, checked = false) => ({ value, checked });
const set = (key, inputs, custom = null) => ({ dataset: { key }, querySelectorAll: () => inputs, querySelector: () => custom });
const ask = (request, sets) => ({ dataset: { request }, querySelectorAll: () => sets });
const tree = (cards) => ({ querySelectorAll: () => cards });

test("знімок і відновлення: вибране й вписане переживають перемальовку; картки двох запитів не плутаються", () => {
  const before = tree([
    ask("r1", [set("question_0", [inp("a", true), inp("b")], { value: "my own" }), set("question_1", [inp("x", true), inp("y", true)])]),
    ask("r2", [set("question_0", [inp("a"), inp("b", true)], { value: "" })]),
  ]);
  const snap = snapshotAsks(before);
  assert.deepEqual(snap, { "r1|question_0|v|a": true, "r1|question_0|c": "my own", "r1|question_1|v|x": true, "r1|question_1|v|y": true, "r2|question_0|v|b": true });
  const fresh = [[inp("a"), inp("b")], [inp("x"), inp("y")], [inp("a"), inp("b")]];
  const custom = { value: "" };
  restoreAsks(tree([ask("r1", [set("question_0", fresh[0], custom), set("question_1", fresh[1])]), ask("r2", [set("question_0", fresh[2], { value: "" })])]), snap);
  assert.deepEqual(fresh.map((l) => l.map((i) => i.checked)), [[true, false], [true, true], [false, true]]);
  assert.equal(custom.value, "my own");
});

test("знімок без дерева, без карток чи без знімка не падає й нічого не міняє", () => {
  assert.deepEqual(snapshotAsks(null), {});
  assert.deepEqual(snapshotAsks(tree([])), {});
  const i = inp("a");
  assert.doesNotThrow(() => restoreAsks(tree([ask("r1", [set("q", [i])])]), null));
  restoreAsks(null, {});
  assert.equal(i.checked, false);
});

test("власний текст із самих керівних і форматних знаків — не відповідь (як `clean_text` сервера: без Cc/Cf, крім \\n і \\t)", () => {
  assert.deepEqual(answerOf({ key: "q", multi: false, selected: [], custom: "‮​ " }), {});
  assert.equal(answersComplete([{ key: "q" }], answerOf({ key: "q", multi: false, selected: [], custom: "‮​ " })), false);
  assert.deepEqual(answerOf({ key: "q", multi: false, selected: [], custom: " ‮так " }), { q_custom: "так" });
});
