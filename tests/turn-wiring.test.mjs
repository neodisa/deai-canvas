/* Дві точки, де контролер режиму агента торкається картинки ходу (C2): відправка й події ходу. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createAgentMode } from "../app/agent-mode.js";

const T = "t-000000000001";

function controller(turnShot, { reply = { turn: { id: T } }, queued = [] } = {}) {
  const posts = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({}),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [], current: "c1", way: "inside" } : { pending: ["p1"], turns: queued }),
    taskPost: async (_t, p, b) => { posts.push([p, b]); if (p !== "send") return {}; return typeof reply === "function" ? reply() : reply; },
    stream: () => () => {},
  };
  return { c: createAgentMode({ client, task: "a", space: "S", sleep: async () => {}, turnShot }), posts };
}

test("відправка знімає «було» паралельно й не чекає на нього; піни — з пачки, для повтору — ще й той", async () => {
  const seen = [], done = [];
  const turnShot = { sending: (ids) => { seen.push([...ids]); return { sent: (t, chatId) => { done.push([t.id, chatId]); return new Promise(() => {}); } }; } };
  const x = controller(turnShot);
  await x.c.init();
  await x.c.act("send");
  await x.c.act("retry", { pin: "p9" });
  assert.deepEqual(seen, [["p1"], ["p1", "p9"]]);
  assert.deepEqual(done, [[T, "c1"], [T, "c1"]]);
  assert.equal(x.posts.filter(([p]) => p === "send").length, 2);
});

test("відправка, що впала, каже це картинці ходу: «було» на неї не чекає", async () => {
  const done = [];
  const x = controller({ sending: () => ({ sent: async (t) => { done.push(t); } }) }, { reply: () => Promise.reject(Object.assign(new Error("no"), { code: "net" })) });
  await x.c.init();
  await x.c.act("send").catch(() => {});
  assert.deepEqual(done, [undefined]);
});

test("оболонка: збережене «було», якого не віддали, — «нема такого» лише на 404", () => {
  assert.ok(APP.includes("if (!res.ok) throw Object.assign(new Error('not-found'), { code: res.status === 404 ? 'not-found' : 'away' });"));
});

/* Проводка в `app.js`: без неї все вище — мертвий код. */
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const wiring = APP.slice(APP.indexOf("const turnShot = createTurnShot({"));

test("оболонка: перезавантаження видимої рамки нічого не чекає; тік іде власним таймером", () => {
  assert.ok(!APP.includes("turnShot.holding"));
  assert.match(wiring, /setInterval\(\(\) => \{ turnShot\.tick\(\); \}, STAMP_EVERY_MS\);/);
  assert.match(APP, /\n    turnShot,\n    contexts: agmContextStore,/);
});

test("оболонка: в «Огляді» й на «Задачах» сторінки для знімка нема; відбиток, журнал і «було» питаються в задачі ЗАПИСУ", () => {
  assert.match(wiring, /if \(mode === 'canvas' \|\| homeOpen \|\| !picked \|\| !currentTaskId\) return null;/);
  for (const part of ["`/t/${encodeURIComponent(e.task)}/api/it-stamp?it=", "agmClient.taskGet(e.task, `turn?chat=", "`/t/${encodeURIComponent(e.task)}/api/local-shots/chg-"]) assert.ok(wiring.includes(part), part);
  assert.match(wiring, /frames: createShotFrames\(\{ win: window \}\),/);
  assert.match(APP, /space: \(\) => spaceNow\(\)\?\.id \?\? null,/);
});

test("знятий із черги хід каже про це картинці ходу", async () => {
  const gone = [];
  const turnShot = { sending: () => ({ sent: async () => {} }), cancelled: (id) => gone.push(id) };
  const x = controller(turnShot, { queued: [{ id: T, state: "queued", pins: [] }] });
  await x.c.init();
  await x.c.act("queue-cancel");
  assert.deepEqual(gone, [T]);
});
