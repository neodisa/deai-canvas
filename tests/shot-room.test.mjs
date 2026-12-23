/* Кімната прихованого кадру (C2): сховище іншого імені стирається дочиста й наповнюється лише на слово оболонки. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ROOM_MARK, fill, startRoom } from "../app/shot-room.js";

function store(log, name, entries) {
  const map = new Map(Object.entries(entries));
  return { map, get length() { return map.size; }, clear: () => { log.push(`${name}.clear`); map.clear(); }, setItem: (k, v) => map.set(k, String(v)) };
}
/** Сховище іншого імені: за замовчуванням наше (мітка є) і з чимось у кожному відсіку. */
function room({ top = false, broken = false, local = { old: "1" }, session = { old: "1" }, dbs = [ROOM_MARK, "app", "cart"], cached = ["v1"], workers = 1, opfs = ["notes"] } = {}) {
  const log = [], sent = [], listeners = [];
  const parent = { postMessage: (data, origin) => sent.push([data, origin]) };
  const held = new Set(dbs);
  const request = (run) => { const r = {}; queueMicrotask(() => { r.result = run(); if (broken) r.onerror(); else r.onsuccess(); }); return r; };
  const win = {
    location: { port: "8766" },
    localStorage: store(log, "local", local),
    sessionStorage: store(log, "session", session),
    indexedDB: {
      databases: async () => [...held].map((name) => ({ name })),
      open: (name) => request(() => { log.push(`open:${name}`); held.add(name); return { close: () => log.push(`close:${name}`) }; }),
      deleteDatabase: (name) => request(() => { log.push(`db:${name}`); held.delete(name); }),
    },
    caches: { keys: async () => cached, delete: async (k) => log.push(`cache:${k}`) },
    navigator: {
      serviceWorker: { getRegistrations: async () => Array.from({ length: workers }, () => ({ unregister: async () => log.push("worker") })) },
      storage: { getDirectory: async () => {
        if (opfs === null) throw new Error("denied");
        return { keys: async function* () { yield* [...opfs]; }, removeEntry: async (name, { recursive }) => { log.push(`file:${name}:${recursive}`); } };
      } },
    },
    addEventListener: (t, f) => listeners.push([t, f]),
  };
  win.parent = top ? win : parent;
  const say = async (data, { source = parent, origin = "http://localhost:8766" } = {}) => { for (const [, f] of listeners) await f({ data, source, origin }); };
  return { win, log, sent, say, listeners, held };
}
const EMPTY = { local: {}, session: {}, dbs: [], cached: [], workers: 0, opfs: [] };

test("порожнє: кімната ставить свою мітку ДО знімка й кладе його", async () => {
  const x = room(EMPTY);
  assert.equal(await fill(x.win, { local: [["todo", "open"]] }), true);
  assert.deepEqual(x.log, [`open:${ROOM_MARK}`, `close:${ROOM_MARK}`, "local.clear", "session.clear"]);
  assert.deepEqual([[...x.win.localStorage.map], [...x.held]], [[["todo", "open"]], [ROOM_MARK]]);
});

test("своє після `localStorage.clear()` макета: мітка лишилась, решта стирається", async () => {
  const x = room({ local: {}, session: {} });
  assert.equal(await fill(x.win, {}), true);
  assert.deepEqual([...x.held], [ROOM_MARK]);
});

test("чуже — що завгодно без мітки: нічого не зачеплено, оболонка чує `foreign`", async () => {
  for (const some of [{ local: { mine: "1" } }, { session: { mine: "1" } }, { dbs: ["mine"] }, { cached: ["mine"] }, { workers: 1 }, { opfs: ["mine"] }]) {
    const x = room({ ...EMPTY, ...some });
    startRoom(x.win);
    await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] });
    assert.deepEqual([x.log, x.sent[1][0]], [[], { dc: "filled", nonce: "n", ok: false, foreign: true }], JSON.stringify(some));
    assert.equal(x.win.localStorage.map.has("a"), false);
  }
});

test("заповнення: стерти сховища, бази, кеші й воркери, тоді покласти знімок", async () => {
  const x = room();
  await fill(x.win, { local: [["todo", "open"]], session: [["tab", "2"]] });
  assert.deepEqual(x.log, ["local.clear", "session.clear", "db:app", "db:cart", "cache:v1", "worker", "file:notes:true"]);
  assert.deepEqual([[...x.win.localStorage.map], [...x.win.sessionStorage.map]], [[["todo", "open"]], [["tab", "2"]]]);
  await fill(x.win, {});
  assert.deepEqual([x.win.localStorage.map.size, x.win.sessionStorage.map.size], [0, 0]);
});

test("кімната слухає лише батьківську сторінку з точного походження оболонки й відповідає їй тим самим nonce", async () => {
  const x = room();
  startRoom(x.win);
  assert.deepEqual(x.sent, [[{ dc: "room" }, "http://localhost:8766"]]);
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] }, { source: {} });
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] }, { origin: "http://127.0.0.1:8766" });
  await x.say({ dc: "other" });
  assert.deepEqual([x.log, x.sent.length], [[], 1]);
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] });
  assert.deepEqual(x.sent[1], [{ dc: "filled", nonce: "n", ok: true }, "http://localhost:8766"]);
  assert.equal(x.win.localStorage.map.get("a"), "1");
});

test("збій стирання — відповідь `ok: false`; верхня сторінка не робить нічого; на сторінці кімнати — жодного чужого скрипта", async () => {
  const x = room({ broken: true });
  startRoom(x.win);
  await x.say({ dc: "fill", nonce: "n" });
  assert.equal(x.sent[1][0].ok, false);
  const top = room({ top: true });
  startRoom(top.win);
  assert.deepEqual([top.listeners, top.sent], [[], []]);
  const html = readFileSync(new URL("../app/shot-room.html", import.meta.url), "utf8");
  assert.deepEqual(html.match(/<script[^>]*>/g), ['<script type="module" src="shot-room.js">']);
});

test("браузер без приватної файлової системи — кімната працює без неї", async () => {
  const x = room({ ...EMPTY, opfs: null });
  assert.equal(await fill(x.win, { local: [["a", "1"]] }), true);
});
