// Клієнт режиму агента: токен у заголовку, одне повторення після `ui-token`, шляхи задачі й машини, потік SSE.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createClient, AgentError, BACKOFF_BASE_MS, BACKOFF_MAX_MS, MAX_RECONNECTS, HIDDEN_PARK_MS, EVENT_TYPES } from "../app/agent-client.js";

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

function rig(responses, token = "tok-1") {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return responses.shift(); };
  let stale = 0;
  const client = createClient({ fetchFn, EventSourceCtor: FakeES, readToken: () => token, onStale: () => { stale += 1; }, doc: null });
  return { client, calls, stale: () => stale };
}

class FakeES {
  static last = null;
  static all = [];
  constructor(url) { this.url = url; this.handlers = {}; this.closed = false; this.readyState = 1; FakeES.last = this; FakeES.all.push(this); }
  addEventListener(t, f) { this.handlers[t] = f; }
  close() { this.closed = true; }
}

test("запит несе X-Deai-UI, POST — JSON-тіло", async () => {
  const { client, calls } = rig([reply(200, { ok: true, chats: [] })]);
  await client.taskPost("t1", "send", { text: "go" });
  assert.equal(calls[0].url, "/t/t1/api/agent/send");
  assert.equal(calls[0].init.headers["X-Deai-UI"], "tok-1");
  assert.equal(calls[0].init.body, '{"text":"go"}');
});

test("шлях задачі кодує імʼя, шлях машини — без префікса", async () => {
  const { client, calls } = rig([reply(200, { ok: true }), reply(200, { ok: true })]);
  await client.taskGet("a b/c", "batch");
  await client.machineGet("runtime");
  assert.equal(calls[0].url, "/t/a%20b%2Fc/api/agent/batch");
  assert.equal(calls[1].url, "/api/agent/runtime");
});

test("ui-token: `onStale` кличеться один раз, запит НЕ повторюється, помилка — `ui-token` (новий токен дає лише навігація)", async () => {
  const { client, calls, stale } = rig([reply(403, { ok: false, error: "ui-token" }), reply(403, { ok: false, error: "ui-token" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e instanceof AgentError && e.code === "ui-token" && e.status === 403);
  assert.equal(calls.length, 1, "жодного другого запиту");
  assert.equal(stale(), 1);
  await assert.rejects(() => client.taskPost("t", "send", {}), (e) => e.code === "ui-token");
  assert.equal(calls.length, 2, "кожен запит іде один раз");
  assert.equal(stale(), 1, "тост про застарілу сторінку — один, а не по одному на кожен запит");
});

test("чужа відмова (foreign-origin) не веде до `onStale` і не повторюється", async () => {
  const { client, calls, stale } = rig([reply(403, { ok: false, error: "foreign-origin" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e.status === 403 && e.code === "foreign-origin");
  assert.equal(calls.length, 1);
  assert.equal(stale(), 0);
});

test("`onStale`, що кидає виняток, запит не валить: помилка все одно `ui-token`", async () => {
  const client = createClient({ fetchFn: async () => reply(403, { ok: false, error: "ui-token" }), EventSourceCtor: FakeES, readToken: () => "t", onStale: () => { throw new Error("toast"); }, doc: null });
  await assert.rejects(() => client.machineGet("runtime"), (e) => e.code === "ui-token");
});

test("ok:false у тілі з кодом 200 теж помилка з кодом сервера", async () => {
  const { client } = rig([reply(200, { ok: false, error: "busy" })]);
  await assert.rejects(() => client.taskPost("t", "chat", {}), (e) => e.code === "busy");
});

test("потік: токен і чат у рядку запиту, події розібрані, close закриває", () => {
  const { client } = rig([]);
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const es = FakeES.last;
  assert.equal(es.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
  es.handlers.text({ data: '{"type":"text","text":"hi"}' });
  es.handlers.reset({ data: '{"type":"reset"}' });
  es.handlers.history({ data: '{"type":"history","phase":"reload"}' });         // без слухача `history` EventSource ці кадри мовчки губить
  es.handlers.text({ data: "{зіпсовано" });                      // не падає
  assert.deepEqual(got.map((e) => e.type), ["text", "reset", "history"]);
  close();
  assert.equal(es.closed, true);
});

// ── відновлення потоку (F15): токен у рядку запиту, після рестарту канваса 403 закриває EventSource назавжди ──
function streamRig({ probe = () => reply(200, { ok: true, busy: 0 }), doc = null } = {}) {
  FakeES.all = [];
  const timers = [];
  const probes = [];
  let stale = 0;
  const client = createClient({
    fetchFn: async (url) => { probes.push(url); return probe(); }, EventSourceCtor: FakeES, readToken: () => "tok-1", onStale: () => { stale += 1; }, doc,
    setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: (h) => { timers[h].live = false; },
  });
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const fire = async () => { const t = timers.filter((x) => x.live).pop(); t.live = false; await t.fn(); };
  return { got, close, timers, fire, probes, stale: () => stale };
}

test("потік: закрито назавжди (readyState 2) → легка проба `runtime?busy=1`, локальне reset, новий потік", async () => {
  const r = streamRig();
  const es = FakeES.last;
  es.readyState = 2;
  es.onerror();
  assert.equal(es.closed, true);
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, BACKOFF_BASE_MS);
  await r.fire();
  assert.deepEqual(r.probes, ["/api/agent/runtime?busy=1"], "перед повтором — легка проба, не важка перевірка середовища");
  assert.equal(FakeES.all.length, 2);
  assert.equal(FakeES.last.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
});

test("потік: проба відповіла `ui-token` → подія `stale`, нових спроб і нового потоку нема (токен застарів, лише перезавантаження допоможе)", async () => {
  const r = streamRig({ probe: () => reply(403, { ok: false, error: "ui-token" }) });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  assert.deepEqual(r.got, [{ type: "stale" }], "жодного reset і жодної картки збою");
  assert.equal(FakeES.all.length, 1, "новий потік не відкривається");
  assert.equal(r.timers.filter((x) => x.live).length, 0, "нового таймера повтору нема");
  assert.equal(r.stale(), 1, "`onStale` — один раз (через пробу)");
});

test("потік: проба не дійшла (канвас ще піднімається) → повтор іде далі, як було", async () => {
  const r = streamRig({ probe: () => { throw new TypeError("network"); } });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  assert.equal(FakeES.all.length, 2);
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
});

test("потік: readyState 0 — браузер перепідключається сам, ми не втручаємось", () => {
  const r = streamRig();
  FakeES.last.readyState = 0;
  FakeES.last.onerror();
  assert.equal(r.timers.length, 0);
  assert.equal(FakeES.all.length, 1);
});

test("потік: затримка подвоюється до стелі, спроб не більше MAX_RECONNECTS, далі — state error", async () => {
  const r = streamRig();
  const delays = [];
  for (let i = 0; i < MAX_RECONNECTS; i++) {
    FakeES.last.readyState = 2;
    FakeES.last.onerror();
    delays.push(r.timers[r.timers.length - 1].ms);
    await r.fire();
  }
  assert.equal(delays[1], BACKOFF_BASE_MS * 2);
  assert.ok(delays.every((d) => d <= BACKOFF_MAX_MS));
  assert.equal(delays[delays.length - 1], Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (MAX_RECONNECTS - 1)));
  const before = r.timers.length;
  FakeES.last.readyState = 2;
  FakeES.last.onerror();
  assert.equal(r.timers.length, before, "після ліміту нового таймера нема");
  assert.deepEqual(r.got.at(-1), { type: "state", state: "error", local: true });
});

test("потік: успішна подія скидає лічильник спроб", async () => {
  const r = streamRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  FakeES.last.handlers.text({ data: '{"type":"text","text":"x"}' });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  assert.equal(r.timers.at(-1).ms, BACKOFF_BASE_MS);
});

test("потік: close() скасовує запланований повтор і не відкриває новий потік", async () => {
  const r = streamRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  r.close();
  assert.equal(r.timers[0].live, false);
  const n = FakeES.all.length;
  await r.timers[0].fn();                                        // навіть якщо таймер таки спрацював
  assert.equal(FakeES.all.length, n);
});


// ── вкладка, прихована довше HIDDEN_PARK_MS, не тримає зʼєднання (браузер дає лише 6 на адресу); видима — відкриває потік знову ──
function fakeDoc(hidden = false) {
  const d = { hidden, fn: null, removed: 0, addEventListener(t, f) { if (t === "visibilitychange") d.fn = f; }, removeEventListener() { d.removed += 1; } };
  return d;
}

test("прихована вкладка: через HIDDEN_PARK_MS потік закрито; видима — потік відкрито знову з локальним reset (оболонка перечитає пачку й острівець)", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  const es = FakeES.last;
  doc.hidden = true; doc.fn();
  assert.equal(r.timers.at(-1).ms, HIDDEN_PARK_MS);
  assert.equal(es.closed, false, "до спливу часу потік живий");
  r.timers.at(-1).live = false; r.timers.at(-1).fn();
  assert.equal(es.closed, true);
  assert.equal(FakeES.all.length, 1);
  doc.hidden = false; doc.fn();
  assert.equal(FakeES.all.length, 2);
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
  assert.equal(FakeES.last.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
});

test("прихована вкладка, що повернулась до спливу часу: потік не чіпали, таймер знято", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  doc.hidden = true; doc.fn();
  const t = r.timers.at(-1);
  doc.hidden = false; doc.fn();
  assert.equal(t.live, false);
  assert.equal(FakeES.all.length, 1);
  assert.deepEqual(r.got, []);
});

test("потік відкрито в прихованій вкладці: відлік починається одразу; close() знімає слухача й таймер", () => {
  const doc = fakeDoc(true);
  const r = streamRig({ doc });
  assert.equal(r.timers.at(-1).ms, HIDDEN_PARK_MS);
  r.close();
  assert.equal(doc.removed, 1);
  assert.equal(r.timers.at(-1).live, false);
  assert.equal(FakeES.last.closed, true);
});

test("закритий потік на видимість не реагує", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  r.close();
  doc.hidden = true; doc.fn();
  doc.hidden = false; doc.fn();
  assert.equal(FakeES.all.length, 1);
});

test("кожен тип події, який віддає сервер, має слухача EventSource (кадр без слухача браузер мовчки губить)", () => {
  const src = ["agent_hub.py", "agent_events.py", "agent_routes.py"].map((f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8")).join("\n");
  const sent = new Set([...src.matchAll(/'type': '([a-z.]+)'/g)].map((m) => m[1]));
  for (const t of ["text", "thought", "state", "closed", "permission", "ask", "permission.done", "ask.done"]) sent.add(t);   // ці типи збираються не літералом (`feed`, `_emit`, `typ + '.done'`)
  assert.ok(sent.size >= 15, "розбір джерел знайшов типи: " + [...sent].join());
  assert.deepEqual([...sent].filter((t) => !EVENT_TYPES.includes(t)), []);
  assert.deepEqual(EVENT_TYPES.filter((t) => !sent.has(t) && t !== "reset"), [], "слухач для типу, якого сервер не шле, — це лишній слух: перевірте A2");
});

// ── пробне читання, що ще летить, коли вкладку паркують (I-1): його відповідь не має права відкривати потік ──
function pendingProbeRig() {
  FakeES.all = [];
  const timers = [];
  const doc = fakeDoc();
  let resolveProbe = null;
  let stale = 0;
  const client = createClient({
    fetchFn: () => new Promise((resolve) => { resolveProbe = () => resolve(reply(200, { ok: true, busy: 0 })); }), EventSourceCtor: FakeES, readToken: () => "tok-1", onStale: () => { stale += 1; }, doc,
    setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: (h) => { timers[h].live = false; },
  });
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const fireLast = () => { const t = timers.filter((x) => x.live).pop(); t.live = false; return t.fn(); };
  return { got, close, doc, timers, fireLast, resolve: () => resolveProbe() };
}

test("пробне читання, що летить, поки вкладку паркують, потоку не відкриває", async () => {
  const r = pendingProbeRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  const retrying = r.fireLast();                                 // таймер повтору спрацював: проба летить
  r.doc.hidden = true; r.doc.fn();
  r.fireLast();                                                  // таймер паркування
  r.resolve();
  await retrying;
  assert.equal(FakeES.all.length, 1, "новий потік не відкрито");
  assert.deepEqual(r.got, [], "після паркування reset не йде");
  assert.ok(FakeES.all.every((e) => e.closed));
});

test("після паркування й повернення вкладки старе пробне читання другого потоку не відкриває", async () => {
  const r = pendingProbeRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  const retrying = r.fireLast();
  r.doc.hidden = true; r.doc.fn();
  r.fireLast();
  r.doc.hidden = false; r.doc.fn();
  assert.equal(FakeES.all.length, 2, "повернення відкрило рівно один потік");
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
  r.resolve();
  await retrying;
  assert.equal(FakeES.all.length, 2, "старе пробне читання нового потоку не відкрило");
  assert.equal(FakeES.all.filter((e) => !e.closed).length, 1);
  assert.deepEqual(r.got, [{ type: "reset", local: true }], "другого reset нема");
});

test("відповідь 200 без JSON — збій `bad-body`, а не успіх", async () => {
  let stale = 0;
  const client = createClient({ fetchFn: async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError("no json"); } }), EventSourceCtor: FakeES, readToken: () => "t", onStale: () => { stale += 1; }, doc: null });
  await assert.rejects(() => client.machineGet("runtime"), (e) => e instanceof AgentError && e.code === "bad-body" && e.status === 200);
  assert.equal(stale, 0);
});

test("відмова простору `ambiguous-task` несе код у `code`, а в `error` — речення сервера: помилка дістає код", async () => {
  const fetchFn = async () => ({ ok: false, status: 409, json: async () => ({ ok: false, code: "ambiguous-task", error: "task 't1' exists in several spaces — rename one of them" }) });
  const client = createClient({ fetchFn, EventSourceCtor: class {}, readToken: () => "t", doc: null });
  await assert.rejects(client.taskGet("t1", "chats"), (e) => e.code === "ambiguous-task");
});
