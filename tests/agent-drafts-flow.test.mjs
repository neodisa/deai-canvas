// Чернетки й контролер: дві відправки однієї задачі в дорозі (повільна знятого контролера й нова), пізня невдача (F-1) і відповідь на першу (K-4). Справжні `agent-drafts.js`
// і `agent-mode.js` над підробним клієнтом, відправка якого висить, доки тест її не вирішить.
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { createDrafts, DRAFT_PREFIX } from "../app/agent-drafts.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("en");
const tick = () => new Promise((r) => setImmediate(r));
const mkStore = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };

/** Клієнт: усе, крім `send`, відповідає одразу; `send` висить у `waits`. */
function slowClient() {
  const waits = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async (p, b) => (p === "way" ? { way: b.way } : {}),
    taskGet: async (t, p) => (p === "chats" ? { chats: [{ id: "c1" }], current: "c1", way: "inside" } : { pending: ["p1"], turns: [] }),
    taskPost: (t, p, b) => (p === "send" ? new Promise((res, rej) => { waits.push({ text: b.text, res, rej }); }) : Promise.resolve(p === "chat" ? { chat: { id: "c1" } } : {})),
    stream: () => () => {},
  };
  return { client, waits };
}
const mk = (client, extra) => createAgentMode({ client, task: "a", space: "S", key: "S|a", sleep: async () => {}, ...extra });
const fail = (w) => { const e = new Error("x"); e.code = "busy"; w.rej(e); };

test("F-1: відправка знятого контролера не вдалась, а контролер тієї ж задачі вже новий і сам відправляє — втрачений текст лягає в його поле перед відправлюваним, ніщо не губиться", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const { client, waits } = slowClient();
  let living = null;
  const lost = (text) => { if (living) living.prefill(text); else drafts.sendFailed("S|a", text); };   // те, що робить сторінка (`agmLostText`)
  const old = mk(client, { drafts, onLostText: lost });
  await old.init(); old.setText("old");
  const p1 = old.act("send"); await tick(); old.dispose();
  living = mk(client, { drafts, onLostText: lost });
  await living.init(); living.setText("new");
  const p2 = living.act("send"); await tick();
  assert.equal(waits.length, 2, "обидві відправки в дорозі");
  living.setText("new more");
  fail(waits[0]); await p1;                                                    // стара не вдалась
  assert.equal(living.state.text, "old\nnew more", "втрачений текст — ПЕРЕД відправлюваним");
  drafts.flush();
  assert.equal(store.m.get(DRAFT_PREFIX + "S|a"), "old\nmore", "у сховищі втрачене й дописане, відправлюваного нема");
  waits[1].res({}); await p2;                                                  // нова вдалась
  assert.equal(living.state.text, "old\nmore", "відправлене зникло з поля, де б воно не стояло");
  drafts.flush();
  assert.equal(store.m.get(DRAFT_PREFIX + "S|a"), "old\nmore");
});

test("K-4: відповідь на першу з двох відправок однієї задачі не знімає охорони з другої", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const { client, waits } = slowClient();
  const old = mk(client, { drafts });
  await old.init(); old.setText("one");
  const p1 = old.act("send"); await tick(); old.dispose();
  const cur = mk(client, { drafts });
  await cur.init(); cur.setText("two");
  const p2 = cur.act("send"); await tick();
  waits[0].res({}); await p1;                                                  // перша вдалась
  cur.setText("two more"); drafts.flush();
  assert.equal(store.m.get(DRAFT_PREFIX + "S|a"), "more", "друга ще в дорозі: її текст у сховищі не лежить");
  waits[1].res({}); await p2;
  assert.equal(cur.state.text, "more");
});
