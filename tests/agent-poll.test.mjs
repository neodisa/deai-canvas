// Опит пачки за таймером (`app/agent-poll.js`): раз на 2 с, поки вікно видно й задачу відкрито; ніколи два запити разом; наступний рахується від відповіді; після збоїв — рідше.
import assert from "node:assert/strict";
import test from "node:test";
import { createPoller, POLL_EVERY_MS, POLL_MAX_MS } from "../app/agent-poll.js";

const tick = () => new Promise((r) => setImmediate(r));
function setup({ active = true, results = [] } = {}) {
  const st = { active, runs: 0, waits: [], cleared: 0, finish: null };
  let due = null;
  const poller = createPoller({
    active: () => st.active,
    run: () => { st.runs += 1; const r = results.shift(); return new Promise((done, fail) => { st.finish = () => (r === "throw" ? fail(new Error("x")) : done(r ?? true)); }); },
    later: (fn, ms) => { st.waits.push(ms); due = fn; return st.waits.length; },
    clear: () => { st.cleared += 1; due = null; },
  });
  return { st, poller, fire: () => { const f = due; due = null; f?.(); }, pending: () => !!due };
}

test("старт — одразу один запит; наступний призначається лише ПІСЛЯ відповіді, через 2 с", async () => {
  const e = setup();
  e.poller.kick();
  assert.equal(e.st.runs, 1);
  assert.equal(e.pending(), false, "поки запит у дорозі, таймера нема");
  e.poller.kick();
  assert.equal(e.st.runs, 1, "двох запитів разом не буває");
  e.st.finish(); await tick();
  assert.deepEqual(e.st.waits, [POLL_EVERY_MS]);
  assert.equal(POLL_EVERY_MS, 2000);
  e.fire();
  assert.equal(e.st.runs, 2);
});

test("вікно сховане чи задачі нема — запиту нема, таймер живе; повернення (`kick`) читає одразу й знімає старий таймер", async () => {
  const e = setup({ active: false });
  e.poller.kick();
  assert.equal(e.st.runs, 0);
  e.fire();
  assert.equal(e.st.runs, 0);
  assert.equal(e.pending(), true);
  e.st.active = true;
  e.poller.kick();
  assert.equal(e.st.runs, 1);
  assert.ok(e.st.cleared >= 1);
});

test("збої розріджують опит удвічі до стелі; перша вдала відповідь повертає 2 с", async () => {
  const e = setup({ results: [false, "throw", false, false, false, false, true] });
  e.poller.kick();
  for (let i = 0; i < 7; i += 1) { e.st.finish(); await tick(); e.fire(); }
  assert.deepEqual(e.st.waits.slice(0, 7), [4000, 8000, 16000, POLL_MAX_MS, POLL_MAX_MS, POLL_MAX_MS, POLL_EVERY_MS]);
  assert.equal(POLL_MAX_MS, 30000);
});

test("запит, який не відповідає, не спиняє опит: через 10 с це збій, далі йде наступний; пізня відповідь нічого не ламає", async () => {
  const gives = [];
  const st = { runs: 0, waits: [], due: null, late: null };
  const poller = createPoller({ active: () => true, run: () => { st.runs += 1; return new Promise((done) => { st.late ??= done; }); },
    later: (fn, ms) => { st.waits.push(ms); st.due = fn; return st.waits.length; }, clear: () => {},
    arm: (fn, ms) => { gives.push([fn, ms]); return gives.length; }, disarm: () => {} });
  poller.kick();
  assert.equal(gives[0][1], 10000);
  assert.equal(st.waits.length, 0);
  gives[0][0](); await tick();
  assert.deepEqual(st.waits, [4000]);
  st.due(); assert.equal(st.runs, 2);
  st.late(true); await tick();
  assert.equal(st.waits.length, 1, "пізня відповідь першого запиту другого таймера не ставить");
});
