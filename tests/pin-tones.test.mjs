/**
 * Тони пінів «Тут» (B2b, Task 4): чиста `pinTones` з пачки агента → { batch, work, done }. Четвертий тон, бурштин «чекає», тут не живе (його дає `paintPinStates`).
 * Правила: у роботі > пачка > зроблено; зроблені — лише з ОСТАННЬОГО ходу задачі й лише коли він завершився, і лише ті, що мають результат `done`; наступна відправка їх знімає.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { pinTones } from "../app/pin-tones.js";

const T = (state, pins, results = {}) => ({ id: `t-${state}-${pins.join("")}`, state, pins, results });

test("без пачки й ходів — усе порожнє; сміття не кидає", () => {
  assert.deepEqual(pinTones(), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones({ pending: null, turns: "x" }), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones({ pending: [1, null, "", "a"], turns: [null, 3, { state: "running", pins: [7, "b"] }] }), { batch: ["a"], work: ["b"], done: [] });
});

test("пачка = піни, ще не відправлені, плюс піни ходу в черзі; у роботі = піни ходу, що йде", () => {
  const r = pinTones({ pending: ["a", "b"], turns: [T("queued", ["c"]), T("running", ["d", "e"])] });
  assert.deepEqual([r.batch.sort(), r.work.sort()], [["a", "b", "c"], ["d", "e"]]);
});

test("один пін — один тон: у роботі витісняє пачку (пін, що й у пачці, й у ході, що йде — «у роботі»)", () => {
  const r = pinTones({ pending: ["a", "b"], turns: [T("running", ["b"])] });
  assert.deepEqual([r.batch, r.work], [["a"], ["b"]]);
});

test("зроблені: лише результат `done` останнього завершеного ходу; `question`, `deleted`, `back` галочки не мають", () => {
  const r = pinTones({ turns: [T("done", ["a", "b", "c", "d"], { a: "done", b: "question", c: "deleted", d: "back" })] });
  assert.deepEqual(r.done, ["a"]);
});

test("зроблені зникають із наступною відправкою: новий хід (в черзі чи йде) — і галочок нема; пін у новій пачці — вже «пачка»", () => {
  const prev = T("done", ["a", "b"], { a: "done", b: "done" });
  assert.deepEqual(pinTones({ turns: [prev] }).done, ["a", "b"]);
  assert.deepEqual(pinTones({ turns: [prev, T("running", ["x"])] }).done, [], "новий хід іде");
  assert.deepEqual(pinTones({ turns: [prev, T("queued", ["x"])] }).done, [], "новий хід у черзі");
  const again = pinTones({ pending: ["a"], turns: [prev] });
  assert.deepEqual([again.batch, again.done], [["a"], ["b"]], "пін знову в пачці — вже не «зроблений»");
});

test("зроблені — лише з ОСТАННЬОГО ходу: старіший завершений хід галочок не дає", () => {
  const r = pinTones({ turns: [T("done", ["a"], { a: "done" }), T("done", ["b"], { b: "done" })] });
  assert.deepEqual(r.done, ["b"]);
});

test("хід зупинено, збійний чи скасований — галочок нема; частковий (`partial`) показує лише свої `done`", () => {
  for (const state of ["cancelled", "failed"]) assert.deepEqual(pinTones({ turns: [T(state, ["a"], { a: "done" })] }).done, [], state);
  assert.deepEqual(pinTones({ turns: [T("partial", ["a", "b"], { a: "done", b: "question" })] }).done, ["a"]);
});

test("без `results` або з чужими ключами (`constructor`, `__proto__`) нічого не падає й нічого не зʼявляється", () => {
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["constructor", "__proto__", "a"] }] }).done, []);
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["a"], results: { a: "done" } }] }).done, ["a"]);
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["constructor"], results: {} }] }).done, []);
});

test("повтори в списках не множаться", () => {
  const r = pinTones({ pending: ["a", "a"], turns: [T("queued", ["a", "b"]), T("running", ["c", "c"])] });
  assert.deepEqual([r.batch.sort(), r.work], [["a", "b"], ["c"]]);
});

test("успадкована властивість об'єкта результатів не робить пін «зробленим»", () => {
  Object.prototype.c9 = "done";
  try {
    assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["c9", "a"], results: { a: "done" } }] }).done, ["a"]);
  } finally { delete Object.prototype.c9; }
});

test("форма відповіді сервера: `turns` — лише живі ходи, завершений — окремо в `last`; галочки лише коли живих ходів нема", () => {
  const prev = T("done", ["a", "b"], { a: "done", b: "question" });
  assert.deepEqual(pinTones({ turns: [], last: prev }).done, ["a"], "хід завершився: галочка з `last`");
  assert.deepEqual(pinTones({ turns: [T("running", ["x"])], last: prev }).done, [], "новий хід іде — галочок нема");
  assert.deepEqual(pinTones({ turns: [T("queued", ["x"])], last: prev }).done, [], "новий хід у черзі — галочок нема");
  const again = pinTones({ pending: ["a"], turns: [], last: prev });
  assert.deepEqual([again.batch, again.done], [["a"], []], "пін знову в пачці — вже не «зроблений»");
  assert.deepEqual(pinTones({ turns: [], last: T("partial", ["a", "b"], { a: "done", b: "back" }) }).done, ["a"]);
  for (const state of ["cancelled", "failed"]) assert.deepEqual(pinTones({ turns: [], last: T(state, ["a"], { a: "done" }) }).done, [], state);
  for (const junk of [null, "x", 3, []]) assert.deepEqual(pinTones({ turns: [], last: junk }), { batch: [], work: [], done: [] }, `сміття в last: ${JSON.stringify(junk)}`);
});

test("tidy: `pinTones` не падає на `null` (пачка ще не прийшла): порожній результат", () => {
  assert.deepEqual(pinTones(null), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones(undefined), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones(), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones("x"), { batch: [], work: [], done: [] });
});
