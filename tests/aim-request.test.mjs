import assert from "node:assert/strict";
import test from "node:test";
import { AIM_WAIT_MS, pendingView, press, remaining, requestKey, shownAim, take, takeBlocked } from "../app/aim-request.js";

const KEY = requestKey({ surface: "overview", task: "t1", space: "s1" });
const at = (now, extra = {}) => ({ key: KEY, now, wait: 1000, ...extra });
const req = (over = {}) => ({ aud: undefined, want: "local", key: KEY, at: 0, taken: false, ...over });

test("requestKey: вид, задача й простір — три різні ключі; порожні значення не склеюються з сусідами", () => {
  const k = (o) => requestKey({ surface: "frame", task: "t", space: "s", ...o });
  assert.notEqual(k({}), k({ surface: "flow" }));
  assert.notEqual(k({}), k({ task: "u" }));
  assert.notEqual(k({}), k({ space: "z" }));
  assert.notEqual(requestKey({ surface: "frame", task: "a|b", space: "c" }), requestKey({ surface: "frame", task: "a", space: "b|c" }), "роздільник у значенні не підміняє поле");
  assert.equal(requestKey({ surface: "frame" }), requestKey({ surface: "frame", task: null, space: null }));
});

test("press: перше натискання — запит; той самий адресат — скасовує; інший — замінює", () => {
  const a = press(null, { aud: undefined, want: "local", key: KEY, now: 5 });
  assert.deepEqual(a, { aud: undefined, want: "local", key: KEY, at: 5, taken: false });
  assert.equal(press(a, { aud: "local", want: "local", key: KEY, now: 6 }), null, "C, потім пігулка «Агент»: той самий рід — скасувати");
  const b = press(a, { aud: "project", want: "project", key: KEY, now: 7 });
  assert.equal(b.want, "project", "C, потім «+»: хочуть приціл команди, а не нічого");
  assert.equal(b.at, 7, "заміна починає очікування заново");
  assert.equal(press(b, { aud: "project", want: "project", key: KEY, now: 8 }), null);
});

test("press: запит з ІНШОГО виду/задачі/простору не скасовується новим натисканням, а замінюється", () => {
  const old = req({ key: requestKey({ surface: "frame", task: "t0", space: "s1" }) });
  const n = press(old, { aud: undefined, want: "local", key: KEY, now: 9 });
  assert.equal(n?.key, KEY);
});

test("press: залишок після взяття (`taken`) — теж запит: те саме натискання його скасовує", () => {
  assert.equal(press(req({ taken: true }), { aud: undefined, want: "local", key: KEY, now: 1 }), null);
});

test("pendingView: кнопка відповідає одразу — лише для живого, ще не взятого запиту свого ключа", () => {
  assert.deepEqual(pendingView(req(), at(10)), { aim: true, aud: "local" });
  assert.equal(pendingView(req({ want: "project" }), at(10)).aud, "project");
  assert.equal(pendingView(null, at(10)), null);
  assert.equal(pendingView(req(), at(1000)), null, "строк вийшов (рівно `wait` — вже ні)");
  assert.deepEqual(pendingView(req(), at(999)), { aim: true, aud: "local" });
  assert.equal(pendingView(req(), at(10, { key: requestKey({ surface: "overview", task: "t2", space: "s1" }) })), null, "інша задача");
  assert.equal(pendingView(req(), at(10, { key: requestKey({ surface: "flow", task: "t1", space: "s1" }) })), null, "інший вид");
  assert.equal(pendingView(req(), at(10, { key: requestKey({ surface: "overview", task: "t1", space: "s2" }) })), null, "інший простір");
  assert.equal(pendingView(req({ taken: true }), at(10)), null, "взятий запит — шар уже є, кнопку малює сам приціл");
});

test("take: перший ready виду — взяти (адресат, `taken`); другий ready (перезавантаження рамки) — ще раз і кінець", () => {
  const r1 = take(req({ aud: "project", want: "project" }), at(10));
  assert.equal(r1.aud, "project");
  assert.equal(r1.arm, true);
  assert.equal(r1.state.taken, true);
  assert.equal(r1.state.at, 10, "вікно залишку — від моменту взяття");
  const r2 = take(r1.state, at(500));
  assert.equal(r2.arm, true, "рамка перезавантажилась до коментаря: приціл вмикається знову");
  assert.equal(r2.state, null, "але лише раз");
  assert.equal(take(r2.state, at(501)).arm, false);
});

test("take: чужий ключ чи прострочений запит нічого не вмикає й зникає", () => {
  assert.deepEqual(take(req(), at(1000)), { state: null, arm: false, aud: undefined });
  const other = requestKey({ surface: "overview", task: "t2", space: "s1" });
  assert.deepEqual(take(req(), at(10, { key: other })), { state: null, arm: false, aud: undefined });
  assert.deepEqual(take(null, at(10)), { state: null, arm: false, aud: undefined });
  assert.equal(take(req({ taken: true, at: 0 }), at(1000)).arm, false, "залишок теж живе лише `wait`");
});

test("remaining: скільки чекати таймеру; прострочений — 0", () => {
  assert.equal(remaining(req({ at: 100 }), { now: 400, wait: 1000 }), 700);
  assert.equal(remaining(req({ at: 100 }), { now: 5000, wait: 1000 }), 0);
  assert.equal(remaining(null, { now: 0, wait: 1000 }), 0);
});

test("shownAim: показаний приціл = справжній АБО очікуваний; справжній адресат не перекривається", () => {
  assert.deepEqual(shownAim({ aim: false, aud: null }, { aim: true, aud: "project" }), { aim: true, aud: "project" });
  assert.deepEqual(shownAim({ aim: true, aud: "local" }, { aim: true, aud: "project" }), { aim: true, aud: "local" });
  assert.deepEqual(shownAim({ aim: false, aud: null }, null), { aim: false, aud: null });
  assert.deepEqual(shownAim({ aim: true, aud: "local" }, null), { aim: true, aud: "local" });
});

test("takeBlocked: інспектор, інструмент модуля, чистий перегляд, прохід «Флоу», екран «Задачі» — запит не стартує", () => {
  assert.equal(takeBlocked({}), false);
  for (const k of ["inspector", "tool", "clean", "walk", "home"]) assert.equal(takeBlocked({ [k]: true }), true, k);
  assert.equal(takeBlocked(), false);
});

test("AIM_WAIT_MS: число в розумних межах (виміряне, не вгадане)", () => {
  assert.ok(Number.isInteger(AIM_WAIT_MS) && AIM_WAIT_MS >= 5000 && AIM_WAIT_MS <= 15000);
});
