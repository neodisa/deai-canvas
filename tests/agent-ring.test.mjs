/* Дані кільця контексту в браузері (C1): подія без числа не стирає відоме, стиснення стирає лічильник, інша модель — розмір вікна. */
import assert from "node:assert/strict";
import test from "node:test";
import { applyEvent, newChat, partsFor } from "../app/agent-chat-model.js";

const feed = (...evs) => evs.reduce((c, ev) => applyEvent(c, ev), newChat());
const U = (used, size, more = {}) => ({ type: "usage", used, size, ...more });
const C = (model) => ({ type: "config", model, mode: "plan", held: {}, pending: {} });
const ring = (c) => [c.usage?.used ?? null, c.usage?.size ?? null];

test("подія без числа (ліміт плану до першої відповіді) не стирає відомих", () => {
  const c = feed(U(1000, 200000), U(null, null, { rate: { status: "allowed_warning" } }));
  assert.deepEqual(ring(c), [1000, 200000]);
  assert.deepEqual(c.usage.rate, { status: "allowed_warning" });
  assert.equal(feed(U(1000, 200000, { rate: { status: "x" } }), U(1100, 200000)).usage.rate, null, "ліміт, якого нова подія не назвала, не тягнеться далі");
});

test("після стиснення лічильник невідомий, доки потік не принесе новий; композер перемальовується", () => {
  const c = feed(U(150000, 200000), { type: "compacted" });
  assert.deepEqual(ring(c), [null, 200000]);
  assert.deepEqual(ring(feed(U(150000, 200000), { type: "compacted" }, U(null, 200000), U(30000, 200000))), [30000, 200000]);
  assert.deepEqual(partsFor("compacted"), ["chat", "composer"]);
});

test("інша модель — старий розмір вікна недійсний; та сама чи ще не відома — лишається", () => {
  assert.deepEqual(ring(feed(C("sonnet"), U(1000, 200000), C("opus"))), [1000, null]);
  assert.deepEqual(ring(feed(C("sonnet"), U(1000, 200000), C("sonnet"))), [1000, 200000]);
  assert.deepEqual(ring(feed(U(1000, 200000), C("opus"))), [1000, 200000]);
  assert.deepEqual(ring(feed(C(null), U(1000, 1000000), C("haiku"))), [1000, null], "з моделі за замовчуванням: старе вікно теж чуже");
  assert.deepEqual(ring(feed(C("haiku"), U(1000, 200000), C(null))), [1000, null]);
  assert.deepEqual(ring(feed(C("sonnet"), U(1000, 200000), C("opus"), U(1100, null))), [1100, null], "розмір вертається лише з потоку");
});
