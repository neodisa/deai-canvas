// H-1: чат, намальований схованим (панель ще не зʼявилась), після появи стоїть у кінці: там відкрита картка, яка чекає на дизайнера.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const line = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n", i)); };      // функція в один рядок
const shown = (el, was = 0) => { new Function("el", "was", `${fn("agmChatShown")}\nagmChatShown(el, was);`)(el, was); return el; };

test("поява схованого чату ставить його в кінець, один раз; видимий чат, який читають, не чіпається", () => {
  const el = { querySelector: () => null, dataset: { unseen: "1" }, clientHeight: 0, scrollHeight: 0, scrollTop: 0 };
  assert.equal(shown(el).scrollTop, 0);
  Object.assign(el, { clientHeight: 500, scrollHeight: 8000 });
  assert.equal(shown(el).scrollTop, 8000);
  el.scrollTop = 100;
  assert.equal(shown(el).scrollTop, 100, "прокручене дизайнером лишається");
});

test("чат, що стояв у кінці, лишається в кінці, коли поле під ним виросло чи переїхало в панель; прокручений угору не рухається", () => {
  const el = (scrollTop) => ({ querySelector: () => null, dataset: {}, clientHeight: 400, scrollHeight: 1000, scrollTop });
  assert.equal(shown(el(500), 500).scrollTop, 1000, "був у кінці за старої висоти 500");
  assert.equal(shown(el(460), 500).scrollTop, 1000, "майже в кінці — той самий поріг, що й у малюванні");
  assert.equal(shown(el(300), 500).scrollTop, 300, "читає вище");
  assert.equal(shown(el(0), 0).scrollTop, 0, "попередньої висоти нема: перше вимірювання нічого не рухає");
  assert.equal(shown({ ...el(500), clientHeight: 0 }, 500).scrollTop, 500, "панель сховано");
});

test("чат за вкладкою чи в закритій панелі міри не має (усе нулі): чи стояв читач у кінці, пам'ятає остання видима прокрутка", () => {
  const atEnd = (el) => new Function("el", `${line("agmAtEnd")}\nreturn agmAtEnd(el);`)(el);
  const el = (o) => ({ querySelector: () => null, dataset: {}, clientHeight: 500, scrollHeight: 3000, scrollTop: 2500, ...o });
  assert.equal(atEnd(el()), true); assert.equal(atEnd(el({ scrollTop: 2460 })), true, "поріг");
  assert.equal(atEnd(el({ scrollTop: 500 })), false);
  assert.equal(atEnd(el({ scrollTop: 2500, dataset: { up: "1" } })), true, "видимий міряється наживо");
  const hidden = { clientHeight: 0, scrollHeight: 0, scrollTop: 0 };
  assert.equal(atEnd(el(hidden)), true, "ще не показаний — у кінець");
  assert.equal(atEnd(el({ ...hidden, dataset: { up: "1" } })), false, "читав вище й перейшов на іншу вкладку: місце не губиться");
  const read = (el) => { new Function("el", `${line("agmAtEnd")}\n${fn("agmChatRead")}\nagmChatRead(el);`)(el); return el.dataset.up; };
  assert.equal(read(el({ scrollTop: 500 })), "1"); assert.equal(read(el({ dataset: { up: "1" } })), undefined);
  assert.equal(read(el({ ...hidden, dataset: { up: "1" } })), "1", "схований нічого не змінює");
});

test("проводка: малювання схованого чату це памʼятає, а кожен новий чат має спостерігача за розміром", () => {
  assert.match(fn("agmPaintChat"), /const end = agm\.state\.chat !== agmPainted \|\| !place \|\| place\.end;\s*agmPainted = agm\.state\.chat;/, "інша розмова відкривається з кінця");
  assert.match(fn("agmPaintChat"), /if \(end && !el\.clientHeight\) el\.dataset\.unseen = '1';/);
  assert.match(fn("agmMountHost"), /chat\.addEventListener\('scroll', \(\) => agmChatRead\(chat\), \{ passive: true \}\);/);
  assert.match(fn("agmMountHost"), /let was = 0;\s*new ResizeObserver\(\(\) => \{ agmChatShown\(chat, was\); was = chat\.clientHeight; \}\)\.observe\(chat\);/);
});

/* Перелік розмов стоїть у тому самому елементі, що й чат. */
test("перелік: ріст поля його не рухає, а його прокрутка не міняє запамʼятаного місця чату", () => {
  const list = (o) => ({ querySelector: (s) => (s === ".agc-hist" ? {} : null), dataset: {}, clientHeight: 400, scrollHeight: 420, scrollTop: 0, ...o });
  assert.equal(shown(list(), 500).scrollTop, 0, "короткий перелік завжди «в кінці» — і все одно стоїть");
  const read = (el) => { new Function("el", `${line("agmAtEnd")}\n${fn("agmChatRead")}\nagmChatRead(el);`)(el); return el.dataset; };
  assert.deepEqual(read(list({ dataset: { up: "1", top: "500" } })), { up: "1", top: "500" }, "чат читали вище: перелік цього не стирає");
  assert.deepEqual(read(list({ scrollHeight: 3000, scrollTop: 100 })), {}, "і не записує свого");
});
