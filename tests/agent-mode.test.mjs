// Контролер режиму агента проти підробного клієнта: кожна дія — маршрут і тіло запиту; потік, черга відправки, перевірка середовища, дві фази стану.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { errorLineHTML, errorText, sentChoice } from "../app/agent-views.js";
import { cardsModel } from "../app/agent-cards.js";
import { createDrafts, DRAFT_PREFIX } from "../app/agent-drafts.js";
import { cardNotesHTML } from "../app/agent-views.js";
import { createAgentMode, isStale, BATCH_EVERY, POLL_MIN_MS, INIT_TRIES, INIT_RETRY_MS } from "../app/agent-mode.js";

setLang("en");

// Підробний клієнт у формі справжніх відповідей A2: `chat {action:new}` → `{chat:<рядок індексу>}`, `runtime` → знімок A1.
function fake({ runtime = [{ state: "ready", ready: true }], way = "inside", current = "c1", chats = [], batch = { pending: ["p1"], turns: [] }, commands = null, failOn = null, failCode = "busy", failTimes = Infinity, replies = {}, runtimeFails = false, chatsFail = 0 } = {}) {
  const calls = [];
  const rt = [...runtime];
  let streamCb = null, stopped = 0, chatsLeft = chatsFail;
  let failLeft = failTimes;
  const client = {
    machineGet: async (p) => { calls.push(["mget", p]); if (runtimeFails) throw new Error("probe"); return rt.length > 1 ? rt.shift() : rt[0]; },
    machinePost: async (p, b) => { calls.push(["mpost", p, b]); return p === "way" ? { way: b.way } : p in replies ? replies[p] : {}; },
    taskGet: async (t, p) => {
      calls.push(["get", p]);
      if (p === "chats" && chatsLeft > 0) { chatsLeft -= 1; throw new Error("down"); }
      return p === "chats" ? { chats, current, way, ...(commands ? { commands } : {}) } : { ...batch };
    },
    taskPost: async (t, p, b) => {
      calls.push(["post", p, b]);
      if (failOn === p && failLeft > 0) { failLeft -= 1; const e = new Error("x"); e.code = failCode; throw e; }
      return p in replies ? replies[p] : p === "chat" ? { chat: { id: "c9" } } : {};
    },
    stream: (t, c, cb) => { calls.push(["stream", c]); streamCb = cb; return () => { stopped += 1; }; },
  };
  return { client, calls, batch, replies, emit: (ev) => streamCb(ev), stopped: () => stopped, body: (route) => (calls.find((x) => x[0] === "post" && x[1] === route) || [])[2], count: (kind, route) => calls.filter((x) => x[0] === kind && x[1] === route).length };
}
const tick = () => new Promise((r) => setImmediate(r));
/* Більшість випадків — про чат: контролер тесту стартує з його вкладки (типова — «Картки», її перевіряють окремі випадки). */
const mk = (f, extra = {}) => createAgentMode({ client: f.client, task: "a", space: "S", tab: "chat", sleep: async () => {}, ...extra });

test("init: читає середовище, спосіб, чат і пачку; потік відкриває лише коли «Тут» і середовище готове", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  assert.equal(c.state.way, "inside");
  assert.equal(c.pendingCount(), 1);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"));
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g);
  await d.init();
  assert.ok(!g.calls.some((x) => x[0] === "stream"), "без готового середовища потоку нема");
  assert.match(d.bodyHTML(), /agc-rt/);
  assert.doesNotMatch(d.bodyHTML(), /agc-msg|agc-work/, "картка середовища стоїть ЗАМІСТЬ чату");
  assert.equal(d.composerHTML(), "", "композера нема, поки середовище не готове");
  const h = fake({ way: "outside" });
  await mk(h).init();
  assert.ok(!h.calls.some((x) => x[0] === "stream"), "«Зовні» — потоку нема");
});

test("потік не готується, поки середовище не готове: перемикання на «Тут» не перечитує чати й не скидає модель чату", async () => {
  const f = fake({ way: "outside", runtime: [{ state: "no-claude", ready: false }] });
  const c = mk(f);
  await c.init();
  const chatsBefore = f.count("get", "chats");
  const chat = c.state.chat;
  await c.act("way", { value: "inside" });
  await tick();
  assert.equal(c.state.way, "inside");
  assert.equal(f.count("get", "chats"), chatsBefore, "без готового середовища `openStream` не стартує: зайвого читання чатів нема");
  assert.equal(c.state.chat, chat, "модель чату не скинуто");
  assert.ok(!f.calls.some((x) => x[0] === "stream"));
});

test("частини розмітки: «Зовні» — порожні тіло й композер, смуга статусів лише для «Тут»", async () => {
  const f = fake({ way: "outside" });
  const c = mk(f);
  await c.init();
  assert.equal(c.bodyHTML(), ""); assert.equal(c.composerHTML(), ""); assert.equal(c.statusBarHTML(), "");
  assert.match(c.leadHTML(), /data-agm="ways"/);
  const g = fake();
  const d = mk(g);
  await d.init();
  assert.match(d.statusBarHTML(), /data-agm="tabs"/); assert.match(d.composerHTML(), /data-agm="composer"/);
});

test("send: чат створюється, коли його нема (id з `.chat.id`), потік відкривається з цим id, текст очищається", async () => {
  const f = fake({ current: null });
  const c = mk(f);
  await c.init();
  c.setText("do it");
  await c.act("send");
  assert.deepEqual(f.calls.filter((x) => x[0] === "post").map((x) => x[1]), ["chat", "send"]);
  assert.deepEqual(f.body("chat"), { action: "new" });
  assert.deepEqual(f.body("send"), { text: "do it", chat: "c9" });
  assert.deepEqual(f.calls.find((x) => x[0] === "stream"), ["stream", "c9"]);
  assert.equal(c.state.text, "");
});

test("send: гілки canSend — порожньо без пачки, не готове середовище, пачка без тексту", async () => {
  const empty = fake({ batch: { pending: [], turns: [] } });
  const a = mk(empty); await a.init(); a.setText("   "); await a.act("send");
  assert.equal(empty.count("post", "send"), 0, "нема що слати");
  const notReady = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const b = mk(notReady); await b.init(); b.setText("go"); await b.act("send");
  assert.equal(notReady.count("post", "send"), 0, "середовище не готове");
  const batchOnly = fake();
  const c = mk(batchOnly); await c.init(); await c.act("send");
  assert.deepEqual(batchOnly.body("send"), { text: "", chat: "c1" });
  const queuedOnly = fake({ batch: { pending: [], turns: [{ state: "queued", pins: [] }] } });
  const d = mk(queuedOnly); await d.init(); await d.act("send");
  assert.equal(queuedOnly.count("post", "send"), 0, "хід у черзі сам по собі не «будиться» відправкою: його знімає лише `queue-cancel` (F-2)");
});

test("F-2: хід у черзі без пачки й без тексту — одне правило для кнопки, Enter і `onDraft`: нічого слати", async () => {
  const f = fake({ batch: { pending: [], turns: [{ state: "queued", pins: [], reason: "task", waitingFor: { chat: "c2", title: "Other" } }] } });
  const c = mk(f); await c.init();
  assert.equal(c.canSendNow(), false, "порожнє поле, хід у черзі: кнопка вимкнена, як у моделі");
  await c.act("send");
  assert.equal(f.count("post", "send"), 0, "Enter у порожньому полі запиту не шле (черга не переїжджає в цей чат)");
  c.setText("x"); assert.equal(c.canSendNow(), true, "є текст — можна");
  c.setText(""); assert.equal(c.canSendNow(), false, "текст стерто: `onDraft` не вмикає кнопку, яку модель вимикає");
  await c.act("send");
  assert.equal(f.count("post", "send"), 0, "після стирання теж нічого");
});

test("відправка двічі підряд: другий клік, поки перший у дорозі, запиту не шле (`sending`)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  const first = c.act("send");
  await c.act("send");
  await first;
  assert.equal(f.count("post", "send"), 1);
});

test("`canCompose`: лише «Тут» І середовище готове — від нього залежать композер над острівцем і торець капсули", async () => {
  const ready = mk(fake()); await ready.init();
  assert.equal(ready.canCompose(), true);
  const notReady = mk(fake({ runtime: [{ state: "no-claude", ready: false }] })); await notReady.init();
  assert.equal(notReady.canCompose(), false, "середовище не готове");
  const outside = mk(fake({ way: "outside" })); await outside.init();
  assert.equal(outside.canCompose(), false, "«Зовні»");
});

test("під час ходу відправка не заблокована (ставить наступну пачку в чергу), «Стоп» іде в cancel", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "turn", phase: "start" });
  assert.equal(c.running(), true);
  c.setText("next");
  await c.act("send");
  assert.deepEqual(f.body("send"), { text: "next", chat: "c1" });
  await c.act("cancel");
  assert.equal(f.count("post", "cancel"), 1);
});

test("дії карток: дозвіл, відповідь на питання (answers), пропуск, налаштування — маршрут і тіло", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "permission", request: "r1", options: ["allow_once"], what: "run", target: "ls" });
  assert.equal(c.asks(), 1);
  await c.act("perm", { request: "r1", option: "allow_once" });
  assert.deepEqual(f.body("permission"), { chat: "c1", request: "r1", option: "allow_once" });
  f.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "a", label: "A" }], multi: false, custom: true }] });
  await c.act("ask-accept", { request: "q1", answers: { question_0: "a" } });
  assert.deepEqual(f.body("answer"), { chat: "c1", request: "q1", action: "accept", answers: { question_0: "a" } });
  await c.act("ask-decline", { request: "q2" });
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "answer").at(-1)[2], { chat: "c1", request: "q2", action: "decline" });
  await c.act("config", { config: "mode", value: "plan" });
  assert.deepEqual(f.body("config"), { chat: "c1", configId: "mode", value: "plan" });
});

test("пачка: додати, зняти (чип), зняти з черги, повторити (додає пін і відправляє без тексту)", async () => {
  const f = fake({ batch: { pending: ["p1"], turns: [{ state: "queued", pins: [] }] } });      // × знімає лише свій хід, тож він мусить бути
  const c = mk(f);
  await c.init();
  await c.act("batch-add", { ids: ["p7"] });
  assert.deepEqual(f.body("batch"), { add: ["p7"] });
  await c.act("batch-remove", { pin: "p1" });
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "batch").at(-1)[2], { remove: ["p1"] });
  await c.act("queue-cancel");
  assert.deepEqual(f.body("queue"), { cancel: true });
  await c.act("retry", { pin: "p3" });
  const posts = f.calls.filter((x) => x[0] === "post").map((x) => x.slice(1));
  assert.deepEqual(posts.at(-2), ["batch", { add: ["p3"] }]);
  assert.deepEqual(posts.at(-1), ["send", { text: "", chat: "c1" }]);
});

test("чипи пачки беруть дані пінів із довідника, `inBatch` знає пачку й ходи", async () => {
  const f = fake({ batch: { pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }] } });
  const c = mk(f, { pinInfo: (ids) => ids.map((id) => ({ id, n: 5, text: "Hello" })) });
  await c.init();
  assert.match(c.composerHTML(), /#5 Hello/);
  assert.equal(c.inBatch("p1"), true); assert.equal(c.inBatch("p2"), true); assert.equal(c.inBatch("p9"), false);
});

test("перезапуск: чат відкривається знову й потік перевідкривається; «Чекати далі» знімає кнопки без запиту", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "silent", minutes: 20 });
  assert.match(c.bodyHTML(), /silent-wait/);
  await c.act("silent-wait");
  assert.doesNotMatch(c.bodyHTML(), /silent-wait/);
  f.emit({ type: "state", state: "error" });
  assert.match(c.bodyHTML(), /data-agm-act="restart"/);
  const streams = f.count("stream", "c1") || f.calls.filter((x) => x[0] === "stream").length;
  await c.act("restart");
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, streams + 1);
});

test("спосіб: машинний маршрут із простором; «Зовні» закриває потік, «Тут» відкриває; вкладка — локально, без запиту", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  await c.act("way", { value: "outside" });
  assert.deepEqual(f.calls.find((x) => x[0] === "mpost" && x[1] === "way")[2], { space: "S", way: "outside" });
  assert.equal(f.stopped(), 1);
  const before = f.calls.length;
  await c.act("tab", { value: "cards" });
  assert.equal(c.tab(), "cards"); assert.equal(f.calls.length, before);
  await c.act("tab", { value: "__proto__" });
  assert.equal(c.tab(), "cards", "невідома вкладка (і стара «open») читається як «Картки»");
  await c.act("tab", { value: "chat" });
  await c.act("way", { value: "inside" });
  assert.equal(c.tab(), "chat", "вертаючись у «Тут», дизайнер бачить вкладку, що була");
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 2);
});

test("події: хід і скидання перечитують пачку, текст — ні; перемальовка іде частинами", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  const gets = () => f.count("get", "batch");
  const n0 = gets();
  f.emit({ type: "text", id: "m", text: "hi" });
  assert.equal(gets(), n0);
  assert.equal(parts.at(-1), "chat");
  f.emit({ type: "turn", phase: "end", results: {} });
  await tick();
  assert.equal(gets(), n0 + 1);
  f.emit({ type: "reset" });
  await tick();
  assert.equal(gets(), n0 + 2);
  assert.ok(parts.includes("chat+composer"));
});

test("помилка сервера лишає код і текст з i18n (сирого коду немає), а не кидає виняток", async () => {
  const f = fake({ failOn: "send" });
  const c = mk(f);
  await c.init();
  c.setText("x");
  await c.act("send");
  assert.equal(c.state.error, null, "K-2: помилка відправки стоїть в одному місці — не в рядку чату");
  assert.doesNotMatch(c.bodyHTML(), /already working/);
  assert.match(c.composerParts({}).note, /already working/); assert.doesNotMatch(c.composerParts({}).note, />busy</);
  const g = fake({ failOn: "cancel" }); const d = mk(g);
  await d.init(); await d.act("cancel");
  assert.equal(d.state.error, "busy", "інша помилка (зупинка) лишається в рядку чату");
  assert.match(d.bodyHTML(), /already working/);
  assert.equal(d.composerParts({}).note, "", "…і не дублюється в примітці");
});

// ── середовище: знімок A1 + `busy` A2; шов `seam` — лише `console.warn`; встановлення й опитування нема (carry-over 3, 4, 10 застаріли) ──
test("середовище: ні `runtime/install`, ні опитування: жодної дії встановлення, жодного таймера; стан `error` (claude не запускається) — картка з «Перевірити знову»", async () => {
  const f = fake({ runtime: [{ state: "error", ready: false, claude: { found: true } }] });
  const c = mk(f);
  await c.init();
  assert.match(c.bodyHTML(), /Claude Code does not start/); assert.match(c.bodyHTML(), /rt-recheck/);
  assert.equal(f.count("mpost", "runtime/install"), 0);
  await c.act("rt-install");                                    // чужої дії контролер не знає: нічого не шле
  assert.equal(f.calls.filter((x) => x[0] === "mpost").length, 0);
  assert.equal(c.state.error, null);
});

test("середовище: рядок зайнятості `busy` із знімка (A2) видно в картці; без нього — нема", async () => {
  const f = fake({ runtime: [{ state: "no-claude", ready: false, busy: 2 }] });
  const c = mk(f); await c.init();
  assert.match(c.bodyHTML(), /Agents are working right now: 2/);
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g); await d.init();
  assert.doesNotMatch(d.bodyHTML(), /working right now/);
});

test("шов `seam`: ОДИН `console.warn` на завантаження сторінки (для всіх контролерів і для перевірки знову), на картці лише `data-seam`, жодного видимого тексту", async () => {
  const warns = [];
  const warned = new Set();
  const f = fake({ runtime: [{ state: "no-claude", ready: false }, { state: "no-claude", ready: false, seam: true }] });
  const c = mk(f, { warn: (...a) => warns.push(a.join(" ")), warned });
  await c.init();
  assert.equal(warns.length, 0, "знімок без шва — без попередження");
  await c.act("rt-recheck");
  assert.equal(warns.length, 1, "шов зʼявився при «Перевірити знову»: попередження");
  assert.match(warns[0], /seam/);
  await c.act("rt-recheck");
  assert.equal(warns.length, 1, "повторне читання не пише вдруге");
  const d = mk(fake({ runtime: [{ state: "ready", ready: true, seam: true }] }), { warn: (...a) => warns.push(a.join(" ")), warned });
  await d.init();
  assert.equal(warns.length, 1, "новий контролер тієї ж сторінки теж мовчить");
  assert.match(c.bodyHTML(), /data-seam="1"/); assert.doesNotMatch(c.bodyHTML().replace(/data-seam="1"/, ""), /seam/i);
  const own = [];
  await mk(fake({ runtime: [{ state: "ready", ready: true, seam: true }] }), { warn: (...a) => own.push(a.join(" ")), warned: new Set() }).init();
  assert.equal(own.length, 1, "перше читання теж пише попередження");
});

test("rt-recheck перечитує без кешу; після dispose зміни більше не малюються, потік закрито", async () => {
  const f = fake({ runtime: [{ state: "no-claude", ready: false }, { state: "ready", ready: true }] });
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  await c.act("rt-recheck");
  assert.ok(f.calls.some((x) => x[0] === "mget" && x[1] === "runtime?fresh=1"));
  assert.equal(c.state.runtime.ready, true);
  const g = fake();
  const seen = [];
  const d = mk(g, { onChange: (p) => seen.push(p) });
  await d.init();
  d.dispose();
  assert.equal(g.stopped(), 1);
  const n = seen.length;
  g.emit({ type: "text", id: "x", text: "late" });
  assert.equal(seen.length, n, "після dispose перемальовки нема");
  await d.act("batch-remove", { pin: "p1" });                      // дія, що застала dispose посеред шляху, теж не малює
  assert.equal(seen.length, n, "запізніла дія після dispose перемальовки не дає");
});

test("F-9: підпис пачки бачить результати й піни ОСТАННЬОГО завершеного ходу (той самий id і стан, інші результати — інший підпис), але не інші поля", async () => {
  const last = (results, pins = ["p1"]) => ({ id: "t9", state: "done", results, pins, usage: 1 });
  const f = fake({ batch: { pending: [], turns: [], last: last({ p1: "done" }) } });
  const c = mk(f);
  await c.init();
  const a = c.batchSig();
  f.batch.last = last({ p1: "failed" });
  await c.act("batch-add", { ids: ["p1"] });
  const b = c.batchSig();
  assert.notEqual(b, a, "ті самі id і state, інші результати: без цього галочка не зʼявилась би до перезавантаження");
  f.batch.last = last({ p1: "failed" }, ["p1", "p2"]);
  await c.act("batch-add", { ids: ["p1"] });
  assert.notEqual(c.batchSig(), b, "інший набір пінів ходу");
  const e = c.batchSig();
  f.batch.last = { ...last({ p1: "failed" }, ["p1", "p2"]), usage: 99 };
  await c.act("batch-add", { ids: ["p1"] });
  assert.equal(c.batchSig(), e, "поля, що пінів не стосуються, підпис не міняють");
});

test("batchSig міняється з пачкою; canSendNow іде за текстом і середовищем", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  const c = mk(f);
  await c.init();
  const a = c.batchSig();
  assert.equal(c.canSendNow(), false);
  c.setText("x");
  assert.equal(c.canSendNow(), true);
  f.batch.pending = ["p1"];                                      // сервер тепер віддає пачку з піном
  await c.act("batch-add", { ids: ["p1"] });
  assert.notEqual(c.batchSig(), a);
  const turn = (title) => ({ id: "t1", state: "queued", reason: "task", pins: ["p1"], waitingFor: { chat: "c2", title } });
  f.batch.turns = [turn("One")];
  await c.act("batch-add", { ids: ["p1"] });
  const w1 = c.batchSig();
  f.batch.turns = [turn("Two")];
  await c.act("batch-add", { ids: ["p1"] });
  assert.notEqual(c.batchSig(), w1, "інший чат, якого чекає хід, міняє підпис (рядок черги називає його)");
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g);
  await d.init();
  d.setText("x");
  assert.equal(d.canSendNow(), false);
});

test("події, що міняють кнопки й меню (state, config, user, turn), перемальовують композер; текст — лише чат; commands, plan, closed — нічого; usage — лише композер (рядок про ліміт, B3a)", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  for (const [ev, want] of [[{ type: "state", state: "running" }, "chat+composer"], [{ type: "config", model: "opus", mode: "plan", effort: null, held: {}, pending: {} }, "composer"],
    [{ type: "user", text: "x", pins: [] }, "chat+composer"], [{ type: "text", id: "t", text: "x" }, "chat"], [{ type: "thought", id: "u", text: "x" }, "chat"], [{ type: "usage", used: 1, size: 9 }, "composer"]]) {
    f.emit(ev);
    assert.equal(parts.at(-1), want, ev.type);
  }
  for (const ev of [{ type: "commands", commands: [] }, { type: "plan", entries: [] }]) {
    const n = parts.length;
    f.emit(ev);
    assert.equal(parts.length, n, `${ev.type}: нічого не перемальовується (інакше недообрана картка питання зникала б)`);
  }
});

// ── відправка, що не губить набране; черга з поверненням тексту; відкладені налаштування; чужий агент; нові піни; видалення чату ──
test("відправка: збій лишає текст у полі; успіх очищає лише те, що відправили (дописане за цей час лишається)", async () => {
  const bad = fake({ failOn: "send" });
  const a = mk(bad); await a.init(); a.setText("keep me"); await a.act("send");
  assert.equal(a.state.text, "keep me", "відправка не вдалась — набране не пропало");
  const f = fake();
  const c = mk(f); await c.init(); c.setText("one");
  const done = c.act("send");
  c.setText("one and more");                                    // дописано, поки запит у дорозі
  await done;
  assert.equal(c.state.text, "and more", "відправлене зникає, дописане лишається (A-M4)");
});

test("подвійний клік «Відправити»: другий запит не йде, поки перший у дорозі", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  const c = mk(f); await c.init(); c.setText("go");
  const first = c.act("send"), second = c.act("send");
  await Promise.all([first, second]);
  assert.equal(f.count("post", "send"), 1);
  assert.equal(c.canSendNow(), false, "поле порожнє й пачка пуста — нічого слати");
});

test("× на рядку черги: текст знятого ходу повертається в поле (перед набраним), пачка перечитується", async () => {
  const mineQueued = { pending: ["p1"], turns: [{ state: "queued", pins: [] }] };
  const f = fake({ batch: mineQueued, replies: { queue: { back: { id: "t2", text: "second batch note", pins: ["p5"] } } } });
  const c = mk(f); await c.init();
  c.setText("typing");
  const n0 = f.count("get", "batch");
  await c.act("queue-cancel");
  assert.equal(c.state.text, "second batch note\ntyping");
  assert.equal(f.count("get", "batch"), n0 + 1);
  const g = fake({ batch: mineQueued, replies: { queue: { back: null } } });
  const d = mk(g); await d.init(); d.setText("keep");
  await d.act("queue-cancel");
  assert.equal(d.state.text, "keep", "нічого не було в черзі — поле не чіпаємо");
});

test("налаштування під час ходу (held:true): показано як «після ходу», а не як збій; без held — стан не міняється; подія `config` — істина", async () => {
  const f = fake({ replies: { config: { held: true } } });
  const c = mk(f); await c.init();
  f.emit({ type: "config", sessionId: "s1", model: "opus", mode: "plan", effort: "high", held: {}, pending: {}, tools: ["Bash"] });
  await c.act("config", { config: "model", value: "sonnet" });
  assert.equal(c.state.error, null);
  assert.equal(c.state.chat.config.held.model, "sonnet");
  assert.match(c.composerHTML(), /Sonnet · from the next turn/);
  f.emit({ type: "config", sessionId: "s1", model: "sonnet", mode: "plan", effort: "high", held: {}, pending: {} });
  assert.doesNotMatch(c.composerHTML(), /from the next turn/, "сервер застосував: позначки нема");
  const g = fake({ replies: { config: { held: false } } });
  const d = mk(g); await d.init();
  g.emit({ type: "config", model: "opus", mode: "plan", effort: "high", held: {}, pending: {} });
  await d.act("config", { config: "model", value: "opus" });
  assert.deepEqual(d.state.chat.config.held, {});
  assert.deepEqual(g.body("config"), { chat: "c1", configId: "model", value: "opus" });
});

test("чужий агент у вікні дизайнера: прапорець приходить із пачки сервера, опит міняє композер лише коли щось змінилось", async () => {
  const f = fake({ batch: { pending: [], turns: [], external: false } });
  const parts = [];
  let clock = 0;
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")), now: () => clock });
  await c.init();
  assert.doesNotMatch(c.composerHTML(), /already working/);
  f.batch.external = true;
  parts.length = 0;
  await c.poll();
  assert.deepEqual(parts, ["head+composer"]);   // S3: з прапорцем змінюється й підказка торця капсули (рядок голови)
  assert.equal(c.external(), true);
  const gets = f.count("get", "batch");
  await c.poll();
  assert.equal(f.count("get", "batch"), gets, "частіше, ніж раз на POLL_MIN_MS, сервер не опитуємо");
  clock += POLL_MIN_MS;
  await c.poll();
  assert.deepEqual(parts, ["head+composer"], "нічого не змінилось — нічого не малюємо (лишився лише перший виклик)");
  f.batch.pending = ["p9"];                                      // пачку змінили в іншому вікні
  clock += POLL_MIN_MS;
  await c.poll();
  assert.equal(parts.at(-1), "head+chat+composer"); assert.equal(c.pendingCount(), 1);
  c.dispose();
  const n = f.calls.length;
  clock += POLL_MIN_MS;
  await c.poll();
  assert.equal(f.calls.length, n, "після dispose опиту нема");
});

test("history reload і reset перечитують пачку й перемальовують усі частини; історія чату скидається", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "user", text: "old", pins: [] });
  const n0 = f.count("get", "batch");
  f.emit({ type: "history", phase: "reload" });
  await tick();
  assert.equal(c.state.chat.rows.length, 0);
  assert.equal(f.count("get", "batch"), n0 + 1);
  assert.equal(parts.at(-1), "head+chat+composer");
});

test("розмови вже нема (gone): «Видалити» шле delete, потік закрито, чат порожній і новий чат створиться при відправці", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "error", kind: "gone", text: "x" }); f.emit({ type: "state", state: "error" });
  await c.act("chat-delete");
  assert.deepEqual(f.body("chat"), { action: "delete", chat: "c1" });
  assert.equal(f.stopped(), 1); assert.equal(c.state.chatId, null); assert.equal(c.state.chat.rows.length, 0);
  c.setText("again");
  await c.act("send");
  assert.deepEqual(f.calls.filter((x) => x[0] === "post").slice(-2).map((x) => x[1]), ["chat", "send"]);
  assert.equal(f.calls.filter((x) => x[0] === "post" && x[1] === "chat").at(-1)[2].action, "new");
});

test("запис про чат на помилці process: рядок «агент зупинився» один, «Перезапустити» один", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "turn", phase: "start" });
  f.emit({ type: "error", kind: "process", text: "claude stopped" });
  f.emit({ type: "turn", phase: "end", error: "process", state: "failed", results: {} });
  f.emit({ type: "state", state: "error" });
  const h = c.bodyHTML();
  assert.equal((h.match(/role="alert"/g) || []).length, 2, "один рядок збою ходу й одна картка перезапуску");
  assert.equal((h.match(/data-agm-act="restart"/g) || []).length, 1);
});

test("перше читання: середовище, чати й пачка йдуть паралельно; збій середовища не блокує чати й пачку (`loaded` — від них)", async () => {
  const order = [];
  const f = fake({ runtimeFails: true });
  const base = f.client;
  const slow = { ...base, machineGet: async (p) => { order.push("rt-start"); await new Promise((r) => setTimeout(r, 15)); order.push("rt-end"); return base.machineGet(p); },
    taskGet: async (t, p) => { order.push(p + "-start"); await new Promise((r) => setTimeout(r, 5)); order.push(p + "-end"); return base.taskGet(t, p); } };
  const c = createAgentMode({ client: slow, task: "a", space: "S", tab: "chat", sleep: async () => {} });
  await c.init();
  assert.equal(c.loaded(), true, "`loaded` не чекає проби середовища (A-I3)");
  await new Promise((r) => setTimeout(r, 40));                  // проба закінчується вже ПІСЛЯ init
  assert.deepEqual(order.slice(0, 4), ["rt-start", "cards?rev=-start", "chats-start", "batch-start"], "усі читання стартують разом, не по черзі");
  assert.ok(order.indexOf("chats-start") < order.indexOf("rt-end") && order.indexOf("batch-start") < order.indexOf("rt-end"), "чати й пачка не чекають кінця читання середовища (I4: Promise.all)");
  assert.ok(order.indexOf("batch-start") < order.indexOf("chats-end"), "чати й пачка теж читаються разом, не по черзі");
  assert.equal(c.loaded(), true); assert.equal(c.pendingCount(), 1); assert.equal(c.way(), "inside");
  assert.match(c.bodyHTML(), /State unknown/); assert.match(c.bodyHTML(), /rt-recheck/);
});

test("перше читання не вдалось: до INIT_TRIES спроб із паузою INIT_RETRY_MS; поки не вдалось — рядок помилки й «Перевірити знову»; потім усе як звичайно", async () => {
  const f = fake({ chatsFail: 2 });
  const sleeps = [], seen = [];
  const c = mk(f, { sleep: async (ms) => { sleeps.push(ms); seen.push(c.bodyHTML()); }, onChange: () => {} });
  await c.init();
  assert.deepEqual(sleeps, [INIT_RETRY_MS, INIT_RETRY_MS], "дві паузи між трьома спробами");
  assert.equal(c.loaded(), true);
  assert.ok(seen.every((h) => /The action failed/.test(h) && /data-agm-act="rt-recheck"/.test(h)), "між спробами видно помилку й кнопку");
  assert.equal(f.count("get", "chats"), INIT_TRIES);
  assert.doesNotMatch(c.bodyHTML(), /The action failed/);
});

test("перше читання не вдалось остаточно: повторів не більше INIT_TRIES; «Перевірити знову» повторює читання й відкриває потік", async () => {
  const f = fake({ chatsFail: 3 });
  const c = mk(f);
  await c.init();
  assert.equal(f.count("get", "chats"), INIT_TRIES);
  assert.equal(c.loaded(), false);
  assert.match(c.bodyHTML(), /The action failed/); assert.equal(c.composerHTML(), "", "без чатів нічого відправляти");
  assert.equal(c.hostWanted(), true, "спосіб невідомий, але хост із рядком помилки потрібен"); assert.equal(c.loadFailed(), true);
  await c.act("rt-recheck");
  assert.equal(c.loaded(), true);
  assert.equal(f.count("get", "chats"), INIT_TRIES + 1);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"));
  assert.doesNotMatch(c.bodyHTML(), /The action failed/);
  assert.equal(c.loadFailed(), false); assert.equal(c.hostWanted(), true, "«Тут» — хост лишається");
});

// ── «Тут» обирається в будь-якому стані середовища ──
test("середовище не готове: «Тут» обирається (спосіб запамʼятовується), замість чату — картка, композера нема, потік закрито; готовність відкриває потік", async () => {
  const f = fake({ way: "outside", runtime: [{ state: "no-claude", ready: false }, { state: "ready", ready: true }] });
  const c = mk(f);
  await c.init();
  await c.act("way", { value: "inside" });
  assert.deepEqual(f.calls.find((x) => x[0] === "mpost" && x[1] === "way")[2], { space: "S", way: "inside" });
  assert.equal(c.way(), "inside");
  assert.match(c.bodyHTML(), /agc-rt/); assert.doesNotMatch(c.bodyHTML(), /agc-msg/); assert.equal(c.composerHTML(), "");
  assert.match(c.statusBarHTML(), /data-agm="tabs"/);
  assert.ok(!f.calls.some((x) => x[0] === "stream"));
  await c.act("rt-recheck");
  assert.equal(c.ready(), true);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"), "після готовності потік чату відкрито");
  assert.match(c.composerHTML(), /data-agm="composer"/);
});

test("налаштування видно ДО першої події `config`: з рядка чату; події `config` замінюють засів (F-2)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "idle", model: "sonnet", mode: "acceptEdits", effort: "high" }] });
  const c = mk(f);
  await c.init();
  assert.deepEqual(c.state.chat.config, { sessionId: null, model: "sonnet", mode: "acceptEdits", effort: "high", held: {}, pending: {} });
  assert.match(c.composerHTML(), /data-agm-menu="model"/); assert.match(c.composerHTML(), /data-agm-mode="acceptEdits"/);
  f.emit({ type: "config", sessionId: "s1", model: "opus", mode: "plan", effort: "low", held: {}, pending: {} });
  assert.equal(c.state.chat.config.mode, "plan", "подія замінює засів");
});

test("свіжа задача без чату: меню видно без значень; ПЕРШЕ відкриття меню створює чат рівно один раз і засіває з повернутого рядка (F-2)", async () => {
  const f = fake({ current: null, chats: [], replies: { chat: { chat: { id: "c9", model: "sonnet", mode: "plan", effort: "medium" } } } });
  const c = mk(f);
  await c.init();
  const h = c.composerHTML();
  assert.match(h, /data-agm-menu="model"/); assert.match(h, /data-agm-menu="mode"/);
  assert.doesNotMatch(h, /data-agm-mode="(manual|plan|auto|acceptEdits)"/, "типових значень інтерфейс не вигадує");
  assert.equal(f.count("post", "chat"), 0, "відкриття сторінки чату не створює");
  await Promise.all([c.act("menu-open"), c.act("menu-open")]);
  await c.act("menu-open");
  assert.equal(f.count("post", "chat"), 1, "чат створено один раз");
  assert.deepEqual(f.body("chat"), { action: "new" });
  assert.equal(c.state.chatId, "c9");
  assert.equal(c.state.chat.config.mode, "plan", "засів із повернутого рядка");
  assert.ok(!f.calls.some((x) => x[0] === "post" && x[1] === "send"), "жодного ходу: процес не стартує");
});

test("чат зник (`no-chat`, `not-found` на маршруті чату): `chats` перечитано, `chatId` скинуто, потік закрито, застряглого повідомлення нема; `not-found` картки — як було (F-3)", async () => {
  const f = fake({ failOn: "send", failCode: "no-chat" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  const before = f.count("get", "chats");
  await c.act("send");
  assert.equal(c.state.chatId, null); assert.equal(f.stopped(), 1, "потік закрито");
  assert.ok(f.count("get", "chats") > before, "список чатів перечитано");
  assert.equal(c.state.error, null); assert.doesNotMatch(c.bodyHTML(), /role="alert"/);
  const g = fake({ failOn: "config", failCode: "not-found" });
  const d = mk(g);
  await d.init();
  await d.act("config", { config: "mode", value: "plan" });
  assert.equal(d.state.chatId, null, "`not-found` на маршруті чату — чату вже нема");
  const h = fake({ failOn: "permission", failCode: "not-found" });
  const e = mk(h);
  await e.init();
  h.emit({ type: "permission", request: "r1", what: "run", target: "ls", options: ["allow_once"] });
  await e.act("perm", { request: "r1", option: "allow_once" });
  assert.equal(e.state.chatId, "c1", "`not-found` картки — запит уже закритий, чат на місці");
});

test("видалення чату з `busy` (хаб не видаляє чат із ходом у черзі чи в роботі): потік і чат на місці, людина бачить речення про зайнятість (F-3)", async () => {
  const f = fake({ failOn: "chat", failCode: "busy" });
  const c = mk(f);
  await c.init();
  await c.act("chat-delete");
  assert.equal(c.state.chatId, "c1"); assert.equal(f.stopped(), 0, "потік не закрито");
  assert.equal(c.state.error, "busy");
  assert.match(c.bodyHTML(), /role="alert"/);
});

test("повтор журналу не перечитує пачку (100 повторених ходів — не більше 2 запитів), а живі події зливаються в один запит у польоті й один відкладений (F-4)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  const base = f.count("get", "batch");
  for (let i = 0; i < 100; i++) f.emit({ type: "turn", phase: "end", state: "idle", replay: true });
  f.emit({ type: "reset", replay: true }); f.emit({ type: "history", phase: "reload", replay: true });
  await tick();
  assert.ok(f.count("get", "batch") - base <= 2, `повтор: ${f.count("get", "batch") - base}`);
  assert.equal(f.count("get", "batch"), base, "повтор не читає пачку взагалі (а не лише зливає читання)");
  assert.equal(f.count("get", "chats"), 1, "повтор не перечитує чати");
  let gate; const wait = new Promise((r) => { gate = r; });
  const orig = f.client.taskGet;
  f.client.taskGet = async (t, p) => { if (p === "batch") { f.calls.push(["get", "batch"]); await wait; return { pending: [], turns: [] }; } return orig(t, p); };
  const live = f.count("get", "batch");
  for (let i = 0; i < 100; i++) f.emit({ type: "turn", phase: "end", state: "idle" });
  gate(); await tick(); await tick(); await tick();
  assert.ok(f.count("get", "batch") - live <= 2, `живі: ${f.count("get", "batch") - live}`);
});

test("потік, що відкривається знову, засівається зі СВІЖИХ чатів, а не з рядка в пам'яті (F-7)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "idle", pending: [] }] });
  const c = mk(f);
  await c.init();
  const orig = f.client.taskGet;
  f.client.taskGet = async (t, p) => (p === "chats" ? { chats: [{ id: "c1", live: "idle", pending: [{ request: "r9", type: "permission", what: "run", target: "ls", options: ["allow_once"] }] }], current: "c1", way: "inside" } : orig(t, p));
  await c.act("restart");
  assert.match(c.bodyHTML(), /data-request="r9"/, "картка зі свіжого рядка чату");
});

test("невдалий `chat open` повторюється: чат потрапляє в `openedChats` лише після успіху (F-8)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s1" }] });
  const orig = f.client.taskPost; let n = 0;
  f.client.taskPost = async (t, p, b) => { if (p === "chat" && b.action === "open" && n++ === 0) { f.calls.push(["post", p, b]); throw new Error("net"); } return orig(t, p, b); };
  const opened = new Set();
  const c = mk(f, { openedChats: opened });
  await c.init();
  c.setShown(true);
  await tick(); await tick();
  assert.equal(n, 1); assert.equal(opened.has("c1"), false, "невдачу не відмічено як відкриту");
  await c.act("tab", { value: "chat" });
  await tick(); await tick();
  assert.equal(n, 2, "наступний показ повторює `open`"); assert.equal(opened.has("c1"), true);
  await c.act("tab", { value: "chat" }); await tick();
  assert.equal(n, 2, "після успіху — вже не повторюємо");
});

test("відправка під час оновлення канвасу (`409 updating`): текст лишається в полі, в історію нічого не додається, людина бачить одне коротке речення (A2 Task 7)", async () => {
  const f = fake({ failOn: "send", failCode: "updating" });
  const c = mk(f);
  await c.init();
  c.setText("keep me");
  const rows = c.state.chat.rows.length;
  await c.act("send");
  assert.equal(c.state.text, "keep me", "текст не втрачено");
  assert.equal(c.state.chat.rows.length, rows, "в історію нічого не додано");
  assert.equal(c.state.error, null, "K-2: у рядку чату цього речення вже нема");
  assert.match(c.composerParts({}).note, /canvas is updating/); assert.doesNotMatch(c.composerParts({}).note, />updating</);
  assert.equal(c.state.chatId, "c1", "чат на місці: це не `no-chat`");
});

test("вибір у меню ДО першої відправки видно: чати перечитано й налаштування засіяно зі свіжого рядка, потоку не відкрито, значення локально не пишемо (I-1)", async () => {
  const f = fake({ current: null, chats: [], replies: { chat: { chat: { id: "c9", model: "sonnet", mode: "plan", effort: "medium" } } } });
  const row = { id: "c9", live: "idle", model: "sonnet", mode: "plan", effort: "medium" };
  const orig = f.client.taskGet, post = f.client.taskPost;
  f.client.taskGet = async (t, p) => { if (p === "chats" && f.count("post", "chat")) { f.calls.push(["get", p]); return { chats: [{ ...row }], current: "c9", way: "inside" }; } return orig(t, p); };
  f.client.taskPost = async (t, p, b) => { if (p === "config") { f.calls.push(["post", p, b]); row[b.configId] = b.value; return { held: false }; } return post(t, p, b); };
  const c = mk(f);
  await c.init();
  await c.act("menu-open");
  const before = f.count("get", "chats");
  await c.act("config", { config: "mode", value: "auto" });
  assert.match(c.composerHTML(), /data-agm-mode="auto"/, "кнопка показує вибране значення");
  assert.equal(f.count("get", "chats") - before, 1, "одне перечитування чатів на вибір");
  await c.act("config", { config: "model", value: "opus" });
  assert.match(c.composerHTML(), /<span class="ds-btn__label">Opus/, "друга зміна теж");
  assert.equal(f.count("get", "chats") - before, 2);
  assert.equal(f.count("post", "config"), 2); assert.ok(!f.calls.some((x) => x[0] === "stream"), "потік не відкривався");
});

test("два тригери одночасно (`setShown` і `tab`) відкривають закритий чат ОДИН раз (I-2); невдалий `open` усе одно повторюється", async () => {
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s1" }] });
  const orig = f.client.taskPost; let gate; const wait = new Promise((r) => { gate = r; });
  f.client.taskPost = async (t, p, b) => { if (p === "chat" && b.action === "open") { f.calls.push(["post", p, b]); await wait; return {}; } return orig(t, p, b); };
  const c = mk(f, { openedChats: new Set() });
  await c.init();
  c.setShown(true); const a = c.act("tab", { value: "chat" });
  gate(); await a; await tick();
  assert.equal(f.calls.filter((x) => x[0] === "post" && x[1] === "chat").length, 1, "рівно один `chat open`");
});

test("`closed` з причиною `deleted` (чат видалило інше вікно): чати перечитано, `chatId` скинуто, потік закрито, тексту немає; `task-moved` лишається тихим (M-2)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  const before = f.count("get", "chats");
  f.emit({ type: "closed", reason: "deleted" });
  await tick(); await tick();
  assert.equal(c.state.chatId, null); assert.equal(f.stopped(), 1);
  assert.ok(f.count("get", "chats") > before); assert.equal(c.state.error, null); assert.doesNotMatch(c.bodyHTML(), /role="alert"/);
  const g = fake();
  const d = mk(g);
  await d.init();
  g.emit({ type: "closed", reason: "deleted", replay: true });
  await tick();
  assert.equal(d.state.chatId, "c1", "повтор журналу чат не скидає");
});

test("«Відповісти» без відповіді на кожне питання нічого не шле (сервер відхилив би `bad-answer`): один людський рядок; повна відповідь іде; «Пропустити» не вимагає відповіді", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }, { key: "question_1", label: "B?", options: [{ value: "y", label: "Y" }], multi: true, custom: true }] });
  await c.act("ask-accept", { request: "q1", answers: { question_0: "x" } });
  assert.equal(f.count("post", "answer"), 0); assert.equal(c.state.error, "answer-incomplete");
  assert.match(c.bodyHTML(), /Answer every question/); assert.match(c.bodyHTML(), /data-agm-act="ask-accept"/, "картка лишилась відкритою");
  await c.act("ask-accept", { request: "q1", answers: { question_0: "x", question_1: ["y"] } });
  assert.deepEqual(f.body("answer"), { chat: "c1", request: "q1", action: "accept", answers: { question_0: "x", question_1: ["y"] } });
  assert.equal(c.state.error, null);
  f.emit({ type: "ask", request: "q2", questions: [{ key: "question_0", label: "C?", options: [], multi: false, custom: true }] });
  await c.act("ask-decline", { request: "q2" });
  assert.deepEqual(f.calls.filter((x) => x[1] === "answer").at(-1)[2], { chat: "c1", request: "q2", action: "decline" });
});

test("окрема помилка `protocol` (не завершила хід) — лише `console.warn` один раз: ні рядка в чаті, ні перемальовки; повтор журналу не пише нічого", async () => {
  const warns = [];
  const f = fake();
  const parts = [];
  const c = mk(f, { warn: (...a) => warns.push(a.join(" ")), onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  const n = parts.length;
  f.emit({ type: "error", kind: "protocol" });
  assert.equal(warns.length, 1); assert.match(warns[0], /protocol/);
  assert.equal(c.state.chat.rows.length, 0); assert.doesNotMatch(c.bodyHTML(), /Communication error/);
  f.emit({ type: "error", kind: "protocol", replay: true });
  assert.equal(warns.length, 1, "повтор — історія");
  assert.equal(parts.length, n, "нічого не перемальовано");
});

// ── відкриті картки з рядка чату (`pending`), журнал Deai, `closed task-moved` ──
const PEND = [{ request: "r1", type: "permission", what: "run", target: "ls", options: ["allow_once", "allow_always", "reject_once"], tool: "Bash", outside: false, toolUseId: "tu1", truncated: false },
  { request: "q1", type: "ask", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }], toolUseId: "tu2" }];

test("перезавантажена вкладка: відкриті картки беруться з рядка чату (`pending`); ті самі запити з кільця потоку не дублюють їх", async () => {
  const f = fake({ chats: [{ id: "c1", sessionId: "s", live: "waiting", pending: PEND }] });
  const c = mk(f); await c.init();
  assert.equal(c.asks(), 2);
  assert.match(c.bodyHTML(), /data-agm-act="perm"/); assert.match(c.bodyHTML(), /data-agm-act="ask-accept"/);
  f.emit({ type: "permission", request: "r1", what: "run", target: "ls", options: ["allow_once"] });
  assert.equal(c.asks(), 2, "один запит — одна картка");
  await c.act("perm", { request: "r1", option: "allow_always" });
  assert.deepEqual(f.body("permission"), { chat: "c1", request: "r1", option: "allow_always" });
});

test("`reset` і `history reload` перечитують чати й відновлюють відкриті картки; `.done`, що встиг раніше, їх не воскрешає", async () => {
  const chats = [{ id: "c1", sessionId: "s", live: "waiting", pending: PEND }];
  const f = fake({ chats });
  const c = mk(f); await c.init();
  const reads = f.count("get", "chats");
  f.emit({ type: "reset" });
  assert.equal(c.asks(), 0, "reset стер усе: картки повернуться після читання");
  await tick();
  assert.equal(f.count("get", "chats"), reads + 1); assert.equal(c.asks(), 2);
  f.emit({ type: "history", phase: "reload" }); await tick();
  assert.equal(c.asks(), 2);
  f.emit({ type: "reset" });
  f.emit({ type: "permission.done", request: "r1", outcome: "allow_once" });          // `.done` приходить раніше за відповідь читання, яка ще бачить запит відкритим
  await tick();
  assert.deepEqual([c.asks(), c.state.chat.rows.some((r) => r.request === "r1")], [1, false]);
});

test("повтор журналу: помилка з `replay` — історія (чат не стає «впалим», `gone` не ставиться); незавершений хід приходить закритим хабом і малюється як збій", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  for (const ev of [{ type: "history", phase: "reload" }, { type: "error", kind: "gone", replay: true }, { type: "user", text: "go", turn: "t1", replay: true, pins: [] }, { type: "turn", phase: "start", id: "t1", replay: true },
    { type: "tool", id: "x", kind: "edit", title: "Edit", status: "stopped", replay: true },
    { type: "turn", phase: "end", id: "t1", state: "failed", error: "process", results: {}, replay: true }]) f.emit(ev);
  assert.equal(c.state.chat.gone, false); assert.equal(c.running(), false);
  assert.doesNotMatch(c.bodyHTML(), /data-agm-act="restart"|chat-delete-ask|Working…/, "ні «Перезапустити», ні «Видалити»: це історія");
  assert.match(c.bodyHTML(), /The agent stopped/); assert.match(c.bodyHTML(), /can no longer be opened/);
});

test("`closed` з причиною `task-moved`: чат тихо відкривається наново один раз (без тексту); інша причина — лише закриття, панель мовчить", async () => {
  const chats = [{ id: "c1", sessionId: "s", live: "idle" }];
  const f = fake({ chats });
  const c = mk(f, { openedChats: new Set(["c1"]) });
  await c.init(); c.setShown(true);
  f.emit({ type: "closed", reason: "closed" }); await tick();
  assert.equal(f.count("post", "chat"), 0, "інша причина — не перевідкриваємо");
  f.emit({ type: "closed", reason: "task-moved" }); await tick();
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  assert.doesNotMatch(c.bodyHTML(), /moved|task-moved/);
  assert.equal(c.state.error, null);
  const g = fake({ chats: [{ id: "c1", sessionId: "s", live: "idle" }], failOn: "chat", failCode: "task-missing" });
  const d = mk(g, { openedChats: new Set() }); await d.init(); d.setShown(true);
  g.emit({ type: "closed", reason: "task-moved" }); await tick();
  assert.equal(d.state.error, "task-missing"); assert.match(d.bodyHTML(), /The task folder was not found/);
});

// ── картка запиту закривається одразу; повторний клік не шле другого запиту; not-found — успіх ──
test("«Дозволити» двічі: кнопки зникають одразу, запит один; невдача повертає картку; `not-found` — успіх (запит уже закрито)", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "permission", request: "r1", options: ["allow_once"], what: "run", target: "ls" });
  parts.length = 0;
  const first = c.act("perm", { request: "r1", option: "allow_once" });
  assert.equal(parts[0], "chat", "картку перемальовано ДО відповіді сервера");
  assert.doesNotMatch(c.bodyHTML(), /data-agm-act="perm"/);
  await c.act("perm", { request: "r1", option: "allow_once" });
  await first;
  assert.equal(f.count("post", "permission"), 1, "другий клік другого запиту не шле");
  const bad = fake({ failOn: "permission", failCode: "process" });
  const d = mk(bad); await d.init();
  bad.emit({ type: "permission", request: "r2", options: ["allow_once"], what: "run", target: "ls" });
  await d.act("perm", { request: "r2", option: "allow_once" });
  assert.equal(d.state.error, "process");
  assert.match(d.bodyHTML(), /data-agm-act="perm"/, "запит не вдався: кнопки повернулися");
  const gone = fake({ failOn: "answer", failCode: "not-found" });
  const e = mk(gone); await e.init();
  gone.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }] });
  await e.act("ask-accept", { request: "q1", answers: { question_0: "x" } });
  assert.equal(e.state.error, null, "`not-found` для картки — не помилка");
  assert.doesNotMatch(e.bodyHTML(), /data-agm-act="ask-accept"/, "картка лишається закритою до події `.done`");
  gone.emit({ type: "ask.done", request: "q1", outcome: "accept" });
  assert.match(e.bodyHTML(), /Answer sent/);
  const other = fake({ failOn: "cancel", failCode: "not-found" });
  const g = mk(other); await g.init(); await g.act("cancel");
  assert.equal(g.state.error, "not-found", "поза картками `not-found` лишається помилкою");
});

// ── ключ контролера (I1), знімок коментарів (I6), застарілий токен, потік, закритий чат ──
test("контролер має ключ простір|задача; `isStale` каже, коли він чужий", () => {
  const f = fake();
  const c = mk(f, { key: "S|a" });
  assert.equal(c.key, "S|a");
  assert.equal(isStale(c, "S|a"), false); assert.equal(isStale(c, "S|b"), true); assert.equal(isStale(c, "T|a"), true); assert.equal(isStale(null, "S|a"), false);
});

test("застарілий токен: подія `stale` — рядок «оновіть сторінку», потік закрито, картки збою нема; відправка відкриє потік наново", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "stale" });
  assert.equal(c.state.error, "ui-token"); assert.equal(f.stopped(), 1);
  assert.match(c.bodyHTML(), /reload the page/); assert.doesNotMatch(c.bodyHTML(), /data-agm-act="restart"|The agent stopped/);
  assert.equal(c.state.chat.state, "closed");
});

test("потік здався після всіх спроб (локальний `state: error`): `st.stop` не лишається «живим» — відправка відкриє потік наново (M5); подія сервера `state: error` потік не закриває", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "state", state: "error" });
  assert.equal(f.stopped(), 0, "збій процесу — потік лишається (картка «Перезапустити»)");
  f.emit({ type: "state", state: "error", local: true });
  assert.equal(f.stopped(), 1);
  c.setText("again");
  await c.act("send");
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 2, "потік відкрито знову");
});

// ── закрита розмова, на яку дивляться, відкривається наново (власний журнал Deai: `history reload`, далі повтор з `replay:true`) ──
test("«Чат» у «Тут» дивиться на закриту розмову з `sessionId`: `chat open` один раз на чат за завантаження сторінки; інакше — ні", async () => {
  const chats = [{ id: "c1", sessionId: "sess", live: "closed" }];
  const opened = new Set();
  const f = fake({ chats });
  const c = mk(f, { openedChats: opened });
  await c.init();
  assert.equal(f.count("post", "chat"), 0, "панель ще не видима");
  c.setShown(true);
  await tick();
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  c.setShown(false); c.setShown(true);
  await tick();
  assert.equal(f.count("post", "chat"), 1, "вдруге той самий чат не відкривається");
  const g = fake({ chats });
  const d = mk(g, { openedChats: opened });
  await d.init(); d.setShown(true); await tick();
  assert.equal(g.count("post", "chat"), 0, "набір відкритих живе в оболонці — і новий контролер тієї ж сторінки його знає");
  const h = fake({ chats: chats.map((r) => ({ ...r, live: "closed" })), failOn: "chat" });                    // відкриття не вдалось: чат лишається закритим, але повторювати його при кожній перемальовці не можна
  const e = mk(h, { openedChats: new Set() });
  await e.init();
  e.setShown(true); await tick();
  assert.equal(h.count("post", "chat"), 1, "один показ — один запит: без цикла повторів");
  e.setShown(false); e.setShown(true); await tick();
  assert.equal(h.count("post", "chat"), 2, "невдалий `open` повторюється при наступному показі (F-8)");
});

test("закриту розмову не відкриваємо: без сесії, жива, не «Чат», не «Тут», середовище не готове, панель закрита", async () => {
  const none = async (opts, setup) => {
    const f = fake(opts.f || {});
    const c = mk(f, opts.c || {});
    await c.init();
    if (setup) await setup(c);
    c.setShown(true); await tick();
    return f.count("post", "chat");
  };
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: null, live: "closed" }] } }), 0, "чат ще без розмови (`sessionId` порожній): нічого відкривати");
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: "s", live: "idle" }] } }), 0, "чат живий");
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }, (c) => c.act("tab", { value: "open" })), 0, "дивляться на іншу вкладку, не на «Чат»");
  assert.equal(await none({ f: { way: "outside", chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }), 0, "«Зовні»");
  assert.equal(await none({ f: { runtime: [{ state: "no-claude", ready: false }], chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }), 0, "середовище не готове");
  const f = fake({ chats: [{ id: "c1", sessionId: "s", live: "closed" }] });
  const c = mk(f); await c.init(); await c.act("tab", { value: "open" });
  c.setShown(true); await tick();
  await c.act("tab", { value: "chat" });
  assert.equal(f.count("post", "chat"), 1, "повернулись на «Чат» — тоді відкриваємо");
});

// ── пачка: змінений пін і чат, який чекає ──
test("`edited` із пачки: впливає на підпис і малюється в повідомленні ходу, що йде; зміна пачки при опиті перемальовує й чат", async () => {
  const f = fake({ batch: { pending: [], turns: [], edited: [] } });
  const parts = [];
  let clock = 0;
  const c = mk(f, { now: () => clock, onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "user", text: "go", turn: "t1", pins: [{ id: "a", n: 1, text: "One" }] });
  f.emit({ type: "turn", phase: "start" });
  const sig = c.batchSig();
  assert.doesNotMatch(c.bodyHTML(), /agc-ubr__edit/);
  f.batch.edited = ["a"];
  clock += POLL_MIN_MS; parts.length = 0;
  await c.poll();
  assert.notEqual(c.batchSig(), sig, "підпис пачки знає про змінені піни");
  assert.match(c.bodyHTML(), /agc-ubr__edit">edited after sending</);
  assert.equal(parts.at(-1), "head+chat+composer");
});

test("рядок черги за задачею називає чат із `waitingFor` (назва; без назви — «Без назви»); за слотом — як було", async () => {
  const f = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "task", pins: ["p2"], waitingFor: { chat: "c0", title: "Fix the header" } }] } });
  const c = mk(f);
  await c.init();
  assert.match(c.composerHTML(), /Queued after the conversation “Fix the header”/);
  const g = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "task", pins: [], waitingFor: { chat: "c0", title: "" } }] } });
  const d = mk(g); await d.init();
  assert.match(d.composerHTML(), /Queued after the conversation “Untitled”/);
  const h = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "slot", pins: [], waitingFor: null }] } });
  const e = mk(h); await e.init();
  assert.match(e.composerHTML(), /free slot/);
  const sig = (x) => x.batchSig();
  assert.notEqual(sig(c), sig(d), "назва чату входить у підпис");
});

// ---- Виправлення після ревʼю (F1–F8): гонки й життєвий цикл. Клієнт із «воротами»: відповідь затримується ПІСЛЯ того, як підробка її порахувала й записала виклик.
function defer() { let res; const p = new Promise((a) => { res = a; }); return Object.assign(p, { res }); }
function gated(f) {
  const gates = {}, fails = {};
  for (const [m, pre] of [["machinePost", "mpost:"], ["taskGet", "get:"], ["taskPost", "post:"]]) {
    const o = f.client[m];
    f.client[m] = async (...a) => {
      const k = pre + (m === "machinePost" ? a[0] : a[1]);
      const g = gates[k];
      const r = await o(...a);
      if (g) await g;
      if (fails[k]) throw Object.assign(new Error("net"), typeof fails[k] === "string" ? { code: fails[k] } : {});
      return r;
    };
  }
  f.hold = (k) => (gates[k] = defer());
  f.unhold = (k) => { delete gates[k]; };
  f.fail = (k, on = true) => { fails[k] = on; };
  f.live = () => f.calls.filter((x) => x[0] === "stream").length - f.stopped();
  return f;
}
const openPosts = (f) => f.calls.filter((x) => x[0] === "post" && x[1] === "chat" && x[2] && x[2].action === "open").length;

test("F1: потік не відкривається, якщо поки читали чати, дизайнер перемкнув на «Зовні»", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  assert.equal(f.live(), 1);
  const g = f.hold("get:chats");
  const r = c.act("restart");
  await tick(); await tick();
  f.unhold("get:chats");
  await c.act("way", { value: "outside" });
  g.res();
  await r; await tick();
  assert.equal(c.state.way, "outside");
  assert.equal(f.live(), 0, "після «Зовні» живих потоків нема");
});

test("F2: два перемикання «способу» підряд — один запит", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("mpost:way");
  const a = c.act("way", { value: "outside" }), b = c.act("way", { value: "inside" });
  await tick();
  g.res();
  await Promise.all([a, b]);
  assert.equal(f.count("mpost", "way"), 1);
});

test("F2: перемикання не йде, поки відправка в дорозі", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("hi");
  const g = f.hold("post:send");
  const s = c.act("send");
  await tick();
  const w = c.act("way", { value: "outside" });
  await tick();
  g.res();
  await Promise.all([s, w]);
  assert.equal(f.count("mpost", "way"), 0);
});

test("F3: відправка не йде, поки перемикання «способу» в дорозі", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("mpost:way");
  const w = c.act("way", { value: "outside" });
  await tick();
  c.setText("hi");
  const s = c.act("send");
  await tick();
  g.res();
  await Promise.all([w, s]);
  assert.equal(f.count("post", "send"), 0);
});

test("F3: у «Зовні» відправка не йде, а «Відправити» неактивна", async () => {
  const f = fake({ way: "outside" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  assert.equal(c.canSendNow(), false);
  await c.act("send");
  assert.equal(f.count("post", "send"), 0);
});

test("F4: пізніша відповідь старішого читання пачки не затирає новішу", async () => {
  const f = gated(fake());
  let t = 0;
  const c = mk(f, { now: () => (t += 10000) });
  await c.init();
  const g = f.hold("get:batch");
  const pl = c.poll();
  await tick();
  f.unhold("get:batch");
  f.batch.pending = [];
  f.batch.turns = [{ id: "t1", state: "running", pins: ["p1"] }];
  c.setText("go");
  await c.act("send");
  assert.equal(c.pendingCount(), 0);
  g.res();
  await pl;
  assert.equal(c.pendingCount(), 0, "старіша відповідь (pending [p1]) не повертає пін");
});

test("F5: прийнята відправка, а перечитування пачки не вдалось — без помилки, текст очищено", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("go");
  f.fail("get:batch");
  await c.act("send");
  assert.equal(f.count("post", "send"), 1);
  assert.equal(c.state.error, null);
  assert.equal(c.state.text, "");
});

test("F5: перемикання на «Зовні» прийнято, перечитування пачки впало — потік усе одно закрито", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  assert.equal(f.live(), 1);
  f.fail("get:batch");
  await c.act("way", { value: "outside" });
  assert.equal(c.state.way, "outside");
  assert.equal(f.live(), 0);
});

test("F6: подвійне «Перезапустити» — один `open`", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("post:chat");
  const a = c.act("restart"), b = c.act("restart");
  await tick();
  g.res();
  await Promise.all([a, b]);
  assert.equal(openPosts(f), 1);
});

test("F6: невдалий «Перезапустити» не позначає чат відкритим — наступний показ повторює `open`", async () => {
  const oc = new Set();
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s", pending: [] }], failOn: "chat", failCode: "busy" });
  const c = mk(f, { openedChats: oc });
  await c.init();
  await c.act("restart");
  assert.ok(!oc.has("c1"));
  c.setShown(true);
  await tick(); await tick();
  assert.equal(openPosts(f), 2, "restart і повтор при показі");
});

test("F7: після `stale` контролер нічого не просить у сервера", async () => {
  const f = fake();
  let t = 0, ids = ["x"];
  const c = mk(f, { now: () => (t += 10000), openPins: () => ids });
  await c.init();
  f.emit({ type: "stale" });
  const n0 = f.calls.length;
  ids = ["x", "y"];
  await c.poll();
  f.emit({ type: "turn", phase: "end", state: "done" });
  await tick(); await tick();
  c.setText("hi");
  await c.act("send");
  assert.deepEqual(f.calls.slice(n0), []);
  assert.equal(c.state.error, "ui-token");
});

test("F7: після 403 `ui-token` наступна дія нічого не шле й не стирає рядок", async () => {
  const f = fake({ failOn: "send", failCode: "ui-token" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  await c.act("send");
  assert.equal(c.state.error, "ui-token");
  await c.act("cancel");
  assert.equal(f.count("post", "cancel"), 0);
  assert.equal(c.state.error, "ui-token");
});

test("F8: після `reset` стан чату береться з рядка чату (події `state` могло не бути)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "error", sessionId: "s", pending: [] }] });
  const c = mk(f);
  await c.init();
  f.emit({ type: "reset" });
  await tick(); await tick();
  assert.equal(c.state.chat.state, "error");
  assert.match(c.bodyHTML(), /agc-card--crash/);
});

test("F8: нова подія `state` після `reset` сильніша за старіший рядок із запізнілого читання чатів", async () => {
  const f = gated(fake({ chats: [{ id: "c1", live: "idle", sessionId: "s", pending: [] }] }));
  const c = mk(f);
  await c.init();
  const g = f.hold("get:chats");
  f.emit({ type: "reset" });
  await tick();
  f.unhold("get:chats");
  f.emit({ type: "state", state: "running" });
  g.res();
  await tick(); await tick();
  assert.equal(c.state.chat.state, "running");
});

test("G1: ігноровану кнопку «способу» (відправка в дорозі) перемальовано в шапці, спосіб не змінився", async () => {
  const f = gated(fake());
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  c.setText("hi");
  const g = f.hold("post:send");
  const s = c.act("send");
  await tick();
  parts.length = 0;
  await c.act("way", { value: "outside" });
  assert.ok(parts.some((p) => p.includes("head")), "шапку перемальовано");
  assert.equal(c.way(), "inside");
  assert.equal(f.count("mpost", "way"), 0);
  g.res();
  await s;
});

test("G1: після `stale` кнопка «способу» теж перемальовує шапку й нічого не шле", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  f.emit({ type: "stale" });
  parts.length = 0;
  const n0 = f.calls.length;
  await c.act("way", { value: "outside" });
  assert.ok(parts.some((p) => p.includes("head")));
  assert.deepEqual(f.calls.slice(n0), []);
});

test("G2: `ui-token` на читанні пачки робить контролер мертвим", async () => {
  const f = gated(fake());
  let t = 0, ids = ["x"];
  const c = mk(f, { now: () => (t += 10000), openPins: () => ids });
  await c.init();
  f.fail("get:batch", "ui-token");
  await c.poll();
  assert.equal(c.state.error, "ui-token");
  const n0 = f.calls.length;
  ids = ["x", "y"];
  await c.poll();
  c.setText("hi");
  await c.act("send");
  assert.deepEqual(f.calls.slice(n0), []);
  assert.equal(c.state.error, "ui-token");
});

// ---- Виправлення після ревʼю Task 10 (фаза A): перше читання не чекає проби середовища; застарілий токен на першому читанні — остаточний; відправка прибирає лише відправлене.
function gateRuntime(f) {
  const g = defer(), o = f.client.machineGet;
  f.client.machineGet = async (...a) => { const r = await o(...a); await g; return r; };
  return g;
}

test("A-I3: чати й пачка застосовуються без очікування проби середовища; вкладки способу не бреше до цього", async () => {
  const f = fake({ way: "inside" });
  const g = gateRuntime(f);
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  assert.equal(c.leadHTML(), "", "поки чати не прочитано, спосіб невідомий — вкладок нема");
  const p = c.init();
  await tick(); await tick(); await tick();
  assert.equal(c.loaded(), true);
  assert.equal(c.way(), "inside");
  assert.equal(c.pendingCount(), 1);
  assert.ok(parts.length > 0, "перемальовка без проби середовища");
  assert.match(c.leadHTML(), /data-agm="ways"/);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 0, "потоку ще нема: середовище не готове");
  parts.length = 0;
  g.res(); await p; await tick();
  assert.equal(c.state.runtime.ready, true);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 1, "прихід середовища відкриває потік");
  assert.ok(parts.length > 0, "і перемальовує");
});

test("A-I3: після dispose пізня відповідь середовища нічого не міняє й не викликає", async () => {
  const f = fake();
  const g = gateRuntime(f);
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  const p = c.init();
  await tick(); await tick(); await tick();
  c.dispose();
  parts.length = 0;
  g.res(); await p; await tick();
  assert.equal(c.state.runtime, null);
  assert.deepEqual(parts, []);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 0);
});

test("A-M3: `ui-token` на першому читанні робить контролер мертвим: без повторів і без картки «Перевірити знову»", async () => {
  const f = gated(fake());
  f.fail("get:chats", "ui-token");
  const c = mk(f);
  await c.init();
  assert.equal(f.count("get", "chats"), 1, "жодних повторів");
  assert.equal(c.state.error, "ui-token");
  assert.equal(c.hostWanted(), true, "хост із рядком про застарілий токен видно");
  assert.doesNotMatch(c.bodyHTML(), /agc-fail|rt-recheck/, "картки повтору нема");
  assert.equal(c.bodyHTML(), errorLineHTML("ui-token"));
  const n0 = f.calls.length;
  await c.act("rt-recheck");
  assert.deepEqual(f.calls.slice(n0), [], "мертвий контролер нічого не просить");
});

test("A-M4: відправка прибирає лише відправлений початок; дописане за час запиту лишається", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("привіт");
  const g = f.hold("post:send");
  const a = c.act("send");
  await tick(); await tick();
  c.setText("привіт ще");
  g.res(); await a;
  assert.equal(c.state.text, "ще");
});

test("A-M4: змінений (не на початку) текст лишається як є; звичайна відправка очищає поле", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("привіт");
  const g = f.hold("post:send");
  const a = c.act("send");
  await tick(); await tick();
  c.setText("інакше");
  g.res(); await a;
  assert.equal(c.state.text, "інакше");
  const f2 = fake();
  const d = mk(f2);
  await d.init();
  d.setText("привіт"); await d.act("send");
  assert.equal(d.state.text, "");
});

test("prefill: текст, що повернувся з черги, лягає в поле ПЕРЕД набраним; порожній нічого не міняє; поле перемальовується", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  c.prefill("   ");
  assert.equal(c.state.text, "");
  c.prefill("з черги");
  assert.equal(c.state.text, "з черги");
  assert.equal(parts.at(-1), "composer");
  assert.ok(c.composerHTML().includes("з черги"), "поле малюється зі стану контролера: перемальовка, яку оболонка відклала через відкрите меню композера (A3, раунд 6), доставить текст, коли меню закриється");
  c.setText("моє");
  c.prefill("ще");
  assert.equal(c.state.text, "ще\nмоє");
});

test("з двома ходами `queued` рядок черги показує ОСТАННІЙ (новий), а не той, що вже стартує", async () => {
  const f = fake({ batch: { pending: [], turns: [
    { id: "t1", state: "queued", reason: "slot", pins: [], waitingFor: null },
    { id: "t2", state: "queued", reason: "task", pins: [], waitingFor: { chat: "c0", title: "Fix the header" } },
  ] } });
  const c = mk(f);
  await c.init();
  assert.match(c.composerHTML(), /Queued after the conversation “Fix the header”/);
  assert.doesNotMatch(c.composerHTML(), /free slot/);
});

test("відправка після збою: примітка знята вже з початку нової відправки й не повертається, коли вона вдалась", async () => {
  const f = fake({ failOn: "send", failCode: "busy", failTimes: 1 });
  const c = mk(f);
  await c.init();
  c.setText("again");
  await c.act("send");
  assert.match(c.composerParts({}).note, /already working/);
  const p = c.act("send");                                         // нова відправка: примітка зникає одразу, а не з відповіддю
  assert.equal(c.composerParts({}).note, "");
  await p;
  assert.equal(c.composerParts({}).note, "", "вдала відправка: помилки нема");
});

test("помилка відправки живе в примітці композера (обидва місця) до наступної правки чи відправки; про неї сповіщено викликача; текст у полі лишається (B2a)", async () => {
  const f = fake({ failOn: "send", failCode: "runtime-not-ready" });
  const seen = [];
  const c = mk(f, { onSendError: (code) => seen.push(code) });
  await c.init();
  c.setText("keep me");
  await c.act("send");
  assert.deepEqual(seen, ["runtime-not-ready"]);
  assert.equal(c.state.text, "keep me", "невдала відправка текст не забирає");
  assert.match(c.composerParts({}).note, /not ready/); assert.match(c.composerHTML({ place: "island" }), /role="alert"[^>]*>The agent is not ready/);
  c.setText("keep me!");                                              // нова правка: речення зникає
  assert.equal(c.composerParts({}).note, "");
  await c.act("send");
  assert.match(c.composerParts({}).note, /not ready/);
});

test("успішна відправка й відправка без помилки: примітки нема; помилка не пов'язаного з відправкою запиту в примітку не йде", async () => {
  const f = fake();
  const seen = [];
  const c = mk(f, { onSendError: (code) => seen.push(code) });
  await c.init();
  c.setText("hi"); await c.act("send");
  assert.deepEqual(seen, []); assert.equal(c.composerParts({}).note, "");
  const g = fake({ failOn: "chat", failCode: "busy" }); const d = mk(g, { onSendError: (code) => seen.push(code) });
  await d.init(); await d.act("chat-delete");
  assert.deepEqual(seen, [], "видалення чату — не відправка"); assert.equal(d.composerParts({}).note, "");
  /* K-6 (охоронець A3 `mode-send-ok-batch-fail-errors`): запит прийнято, а перечитування пачки впало — це не помилка відправки: ні примітки в композері, ні сповіщення викликача.
     Раніше це тримала лише рівність `state.error === null` (F5), яку тепер завжди дає зняття помилки відправки (K-2): без цього рядка мутація `loadBatch()` без `catch(swallow)` вижила б. */
  const h = gated(fake()); const hc = mk(h, { onSendError: (code) => seen.push(code) });
  await hc.init(); hc.setText("go"); h.fail("get:batch"); await hc.act("send");
  assert.equal(h.count("post", "send"), 1);
  assert.deepEqual(seen, [], "прийнята відправка помилки відправки не дає"); assert.equal(hc.composerParts({}).note, ""); assert.equal(hc.state.sendError, null);
});

test("композер без «Тут» чи без готового середовища — `null` (показувати нічого), а шматки й перша побудова — одне й те саме джерело", async () => {
  const off = fake({ way: "outside" }); const a = mk(off); await a.init();
  assert.equal(a.composerParts({}), null); assert.equal(a.composerHTML({}), "");
  const nr = fake({ runtime: [{ state: "no-claude", ready: false }] }); const b = mk(nr); await b.init();
  assert.equal(b.composerParts({}), null);
  const ok = fake(); const c = mk(ok); await c.init(); c.setText("draft");
  const p = c.composerParts({ place: "island", canIsland: true });
  assert.ok(c.composerHTML({ place: "island", canIsland: true }).includes(p.right));
  assert.equal(p.text, "draft");
});

test("S4: задачу змінили (контролер знято), поки відправка йшла, і вона не вдалась — текст повертається викликачу, а не пропадає", async () => {
  const f = fake({ failOn: "send", failCode: "busy" });
  const lost = [];
  const c = mk(f, { onLostText: (t) => lost.push(t) });
  await c.init();
  c.setText("do not lose");
  const p = c.act("send");
  c.dispose();                                                     // `agmDrop` під час запиту
  await p;
  assert.deepEqual(lost, ["do not lose"]);
  const g = fake({ failOn: "send" }); const lost2 = []; const d = mk(g, { onLostText: (t) => lost2.push(t) });
  await d.init(); d.setText("x"); await d.act("send");
  assert.deepEqual(lost2, [], "контролер живий — текст у його полі, чернетка не потрібна");
});

// ── чернетки: власник — контролер (`drafts`), не малювальник; той самий текст не йде двічі
const mkStore = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };

test("чернетки: набране пишеться в чернетку контролером (без кадру й малювальника); новий контролер тієї ж задачі підхоплює її", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const c = mk(fake(), { key: "S|a", drafts });
  c.setText("hello"); drafts.flush();
  assert.equal(store.m.get(DRAFT_PREFIX + "S|a"), "hello");
  const d = mk(fake(), { key: "S|a", drafts });
  assert.equal(d.state.text, "hello", "контролер бере чернетку сам");
});

test("чернетки: відправка прибирає текст зі сховища ДО запиту; перезавантаження посеред відправки текст не повертає", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const f = fake(); let seenAtRequest = "unset";
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "send") seenAtRequest = store.m.get(DRAFT_PREFIX + "S|a") ?? ""; return post(t, p, b); };
  const c = mk(f, { key: "S|a", drafts });
  await c.init();
  c.setText("abc"); drafts.flush();
  await c.act("send");
  assert.equal(seenAtRequest, "", "у мить запиту у сховищі чернетки вже нема");
  assert.equal(createDrafts({ storage: store }).get("S|a"), "", "після успіху теж");
});

test("чернетки: контролер знято посеред відправки (зміна задачі), і вона вдалась — надісланий текст не повертається", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const c = mk(fake(), { key: "S|a", drafts });
  await c.init();
  c.setText("abc"); drafts.flush();
  const p = c.act("send");
  c.dispose();
  await p; drafts.flush();
  assert.equal(drafts.get("S|a"), ""); assert.equal(store.m.has(DRAFT_PREFIX + "S|a"), false);
});

test("чернетки: відправка не вдалась, контролер живий — чернетка = поле (весь текст); дописане не губиться", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const f = fake({ failOn: "send", failTimes: 1 });
  const c = mk(f, { key: "S|a", drafts });
  await c.init();
  c.setText("abc");
  await c.act("send");
  assert.equal(c.state.text, "abc"); assert.equal(drafts.get("S|a"), "abc");
  c.setText("abc xyz");
  assert.equal(drafts.get("S|a"), "abc xyz");
});

test("чернетки: пізня невдача зі зміненою задачею зливається, а не пише поверх (abc падає, поки в новому контролері набрано xyz)", async () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const f = fake({ failOn: "send" }); const lost = [];
  const c = mk(f, { key: "S|a", drafts, onLostText: (t) => lost.push(t) });
  await c.init();
  c.setText("abc");
  const p = c.act("send");
  c.dispose();                                    // задачу змінили
  const n = mk(fake(), { key: "S|a", drafts });   // та сама задача відкрита знову: чернетка порожня (abc пішло), набрано нове
  n.setText("xyz");
  await p;
  assert.deepEqual(lost, ["abc"], "хазяїн отримав втрачений текст");
  assert.equal(drafts.sendFailed("S|a", lost[0]), "abc\nxyz", "злито: втрачений ПЕРШИМ, набране за ним");
});

test("чернетки: `dispose` дописує відкладене в сховище; текст, що повернувся з черги (`prefill`), теж чернетка", () => {
  const store = mkStore(); const drafts = createDrafts({ storage: store });
  const c = mk(fake(), { key: "S|a", drafts });
  c.setText("typed");
  c.dispose();
  assert.equal(store.m.get(DRAFT_PREFIX + "S|a"), "typed", "без жодного кадру й без flush ззовні");
  const d = mk(fake(), { key: "S|b", drafts });
  d.prefill("back");
  assert.equal(drafts.get("S|b"), "back");
});

/* B3a (R3-1): свіжа задача не має чату, потоку й кільця, тож перелік для меню «/» іде у відповіді `chats`; власна подія `commands` (справжній `init`) його заміняє. */
const OPEN_CMDS = [{ name: "compact", description: "", hint: "shrink" }, { name: "context", description: "", hint: "usage" }];
test("перелік команд для меню «/» береться з відповіді `chats`, поки чату й потоку нема; `init` його заміняє; новий чат його не губить", async () => {
  const f = fake({ way: "inside", current: null, commands: OPEN_CMDS });
  const c = mk(f);
  await c.init();
  assert.ok(!f.calls.some((x) => x[0] === "stream"), "потоку нема: чату нема");
  assert.deepEqual(c.state.chat.commands, OPEN_CMDS.map((x) => ({ ...x })), "перелік уже в чаті контролера");
  const g = fake({ way: "inside", current: "c1", commands: OPEN_CMDS });
  const d = mk(g);
  await d.init();
  assert.deepEqual(d.state.chat.commands.map((x) => x.name), ["compact", "context"], "відкриття потоку створює чат наново, перелік із `chats` лишається");
  g.emit({ type: "commands", commands: [{ name: "context", description: "", hint: "usage" }] });
  assert.deepEqual(d.state.chat.commands.map((x) => x.name), ["context"], "справжній `init` заміняє відкривальний перелік");
  g.emit({ type: "history", phase: "reload" });                  // чати перечитано (`reloadChats`): власний перелік чату відкривальним не перекривається
  await tick(); await tick();
  assert.deepEqual(d.state.chat.commands.map((x) => x.name), ["context"], "перечитання чатів не стирає перелік, який прислав чат");
  g.emit({ type: "reset", head: 1, last: 1 });
  assert.deepEqual(d.state.chat.commands, [], "після `reset` засів не повертається: справжній `init` цього чату вже був (перелік прийде з кільця)");
  const h = fake({ way: "inside", current: null });
  const e = mk(h);
  await e.init();
  assert.deepEqual(e.state.chat.commands, [], "без переліку в відповіді — порожньо, нічого не вигадуємо");
});

test("R4-2: після справжнього `init` перелік чату не засівається знову, навіть порожній перетин; відкривальна подія хабу (`opening`) остаточною не вважається", async () => {
  const f = fake({ way: "inside", current: "c1", commands: OPEN_CMDS });
  const c = mk(f);
  await c.init();
  f.emit({ type: "commands", commands: OPEN_CMDS, opening: true });
  f.emit({ type: "reset", head: 1, last: 1 });
  assert.deepEqual(c.state.chat.commands.map((x) => x.name), ["compact", "context"], "відкривальна подія хабу не робить перелік остаточним: `reset` його повертає");
  f.emit({ type: "commands", commands: [] });                      // справжній `init`: у CLI немає жодної з трьох
  assert.deepEqual(c.state.chat.commands, []);
  f.emit({ type: "history", phase: "reload" });                    // `reloadChats`
  await tick(); await tick();
  assert.deepEqual(c.state.chat.commands, [], "перечитання чатів не засіває порожній перелік");
  f.emit({ type: "reset", head: 2, last: 2 });
  assert.deepEqual(c.state.chat.commands, [], "`reset` теж");
});

test("B3a: розмову видалено — перелік меню «/» засівається знову (чату й потоку вже нема)", async () => {
  const f = fake({ way: "inside", current: "c1", commands: OPEN_CMDS });
  const c = mk(f);
  await c.init();
  await c.act("chat-delete");
  assert.deepEqual(c.state.chat.commands.map((x) => x.name), ["compact", "context"]);
});

/* ── картки (крок 1) ── */
const cardBatch = (o = {}) => ({ pending: [], turns: [], handed: [], listener: "nobody", ...o });
const posts = (f, route) => f.calls.filter((x) => x[0] === "post" && x[1] === route).map((x) => x[2]);

test("типова вкладка — «Картки»; набране в полі чату її не ховає; повернутий текст теж веде в «Чат»", async () => {
  const f = fake({ batch: cardBatch({ pending: ["p1"] }) });
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} });
  await c.init();
  assert.equal(c.tab(), "cards");
  c.prefill("повернулось");
  assert.equal(c.tab(), "chat");
  const drafts = createDrafts();
  drafts.set("S|a", "недописане");
  const d = createAgentMode({ client: fake({ batch: cardBatch({ pending: ["p1"] }) }).client, task: "a", space: "S", key: "S|a", drafts, sleep: async () => {} });
  assert.equal(d.tab(), "chat"); assert.equal(d.state.text, "недописане");
});

test("«↑»: cards/send з ключами, режимом, моделлю й зусиллям; подвійний натиск — один запит", async () => {
  const f = fake({ chats: [{ id: "c1", mode: "plan", model: "opus", effort: "high", live: "idle" }], batch: cardBatch() });
  const c = mk(f);
  await c.init();
  await Promise.all([c.act("card-send", { keys: ["local:p1"] }), c.act("card-send", { keys: ["local:p1"] })]);
  assert.deepEqual(posts(f, "cards/send"), [{ cards: ["local:p1"], mode: "plan", model: "opus", effort: "high", modes: {} }]);
});

test("«Віддати всі» шле те, що перелік показує з «↑»: другого відбору в клієнті нема (вже віддане пропускає сервер), а після відповіді пачка перечитується", async () => {
  const f = fake({ batch: cardBatch() });
  const c = mk(f);
  await c.init();
  f.batch.turns = [{ id: "t1", state: "queued", card: "local:p1", pins: ["p1"], chat: "c1" }];
  const gets = f.count("get", "batch");
  await c.act("card-send", { keys: ["local:p1", "local:p3"] });
  assert.deepEqual(posts(f, "cards/send").map((b) => b.cards), [["local:p1", "local:p3"]]);
  assert.ok(f.count("get", "batch") > gets);
});

test("«Зовні»: cards/send без режиму й моделі", async () => {
  const f = fake({ way: "outside", batch: cardBatch() });
  const c = mk(f);
  await c.init();
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual(posts(f, "cards/send"), [{ cards: ["local:p1"], modes: {} }]);
});

test("відмова віддачі названа (примітка й сповіщення), рядок лишається відкритим; відповідь після зняття контролера нічого не малює", async () => {
  const said = [];
  const f = fake({ batch: cardBatch(), failOn: "cards/send", failCode: "no-card" });
  const c = mk(f, { onSendError: (code) => said.push(code) });
  await c.init();
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual(said, ["no-card"]);
  assert.match(c.composerParts().note, /role="alert"/);
  let drawn = 0;
  const g = fake({ batch: cardBatch() });
  const d = mk(g, { onChange: () => { drawn += 1; } });
  await d.init();
  const sending = d.act("card-send", { keys: ["local:p1"] });
  d.dispose();
  const at = drawn;
  await sending;
  assert.equal(drawn, at);
  const late = [];
  const h = fake({ batch: cardBatch(), failOn: "cards/send", failCode: "no-card" });
  const e = mk(h, { onSendError: (code) => late.push(code) });
  await e.init();
  const failing = e.act("card-send", { keys: ["local:p1"] });
  e.dispose();
  await failing;
  assert.deepEqual(late, [], "відмова для знятої задачі не кличе тост у новій");
});

test("×: cards/cancel за карткою; хід картки з черги чату не знімається: його × — на картці", async () => {
  const f = fake({ batch: cardBatch({ turns: [{ id: "t1", state: "queued", card: "local:p1", pins: ["p1"], chat: "c1" }] }) });
  const c = mk(f);
  await c.init();
  await c.act("card-cancel", { key: "local:p1" });
  await c.act("queue-cancel");
  assert.deepEqual(posts(f, "cards/cancel"), [{ card: "local:p1" }]);
  assert.equal(posts(f, "queue").length, 0);
});

test("новий пін сам у поле чату не лягає; видалений коментар вікно саме не знімає — хід спиняє сервер", async () => {
  const f = fake({ batch: cardBatch({ turns: [{ id: "t1", state: "queued", card: "local:p1", pins: ["p1"], chat: "c1" }] }) });
  let ids = ["p1", "p2"], t = 0;
  const c = mk(f, { pinIds: () => ids, now: () => (t += 10000) });
  await c.init();
  ids = ["p3"];
  await c.poll(); await c.poll();
  assert.deepEqual([posts(f, "batch").length, posts(f, "cards/cancel").length, typeof c.reconcile], [0, 0, "undefined"]);
});

test("«↑» на картці, в нитці якої зовнішній агент уже відповів: позначка ще у `handed`, але віддати можна — запит іде", async () => {
  const f = fake({ way: "outside", batch: cardBatch({ handed: [{ card: "local:p1", taken: { by: { who: "a" }, at: 1, replies: 0 }, gone: false }] }) });
  const c = mk(f);
  await c.init();
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual(posts(f, "cards/send"), [{ cards: ["local:p1"], modes: {} }]);
});

test("натиск «↑», поки міняється спосіб, не мовчить: сказано, чому нічого не пішло", async () => {
  const said = [];
  const f = fake({ batch: cardBatch() });
  const c = mk(f, { onSendError: (code) => said.push(code) });
  await c.init();
  const switching = c.act("way", { value: "outside" });
  await c.act("card-send", { keys: ["local:p1"] });
  await switching;
  assert.deepEqual(said, ["way-changed"]);
  assert.deepEqual(posts(f, "cards/send"), []);
});

test("poll(): збій читання пачки — `false` (єдиний знак для рідшого ритму), вдале читання й пропуск — `true`", async () => {
  const f = fake();
  let clock = 0, broken = false;
  const get = f.client.taskGet.bind(f.client);
  f.client.taskGet = async (task, route, ...rest) => { if (broken && route === "batch") throw Object.assign(new Error("net"), { code: "error" }); return get(task, route, ...rest); };
  const c = mk(f, { now: () => clock });
  await c.init();
  clock += POLL_MIN_MS; assert.equal(await c.poll(), true);
  assert.equal(await c.poll(), true);
  broken = true; clock += POLL_MIN_MS; assert.equal(await c.poll(), false);
  broken = false; clock += POLL_MIN_MS; assert.equal(await c.poll(), true);
  c.dispose();
});

test("`listener` приймається рядком і `{state, who}`: у пачці лишаються стан і імʼя (невідоме — порожнє)", async () => {
  for (const [sent, want] of [["busy", ["busy", ""]], [{ state: "listening", who: "Codex" }, ["listening", "Codex"]], [{ state: "busy", who: null }, ["busy", ""]], [undefined, ["nobody", ""]]]) {
    const c = mk(fake({ batch: { pending: [], turns: [], listener: sent } }));
    await c.init();
    assert.deepEqual([c.batch().listener, c.batch().listenerWho], want);
    c.dispose();
  }
});

test("опит: перелік карток щоразу з `rev`; незмінений — пачка лише раз на BATCH_EVERY; змінений — пачка й перемальовка", async () => {
  const f = fake();
  let answer = { rev: "r1", cards: [], listener: { state: "nobody", who: null }, pins: "a" }, clock = 0;
  const get = f.client.taskGet.bind(f.client), asked = [];
  f.client.taskGet = async (task, route) => { if (!route.startsWith("cards?")) return get(task, route); asked.push(route); return route === `cards?rev=${answer.rev}` ? { rev: answer.rev, same: true } : answer; };
  const parts = [];
  const c = mk(f, { now: () => clock, onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  assert.deepEqual([asked, c.cards().pins], [["cards?rev="], "a"]);
  parts.length = 0;
  const gets = () => f.count("get", "batch");
  const g0 = gets();
  for (let i = 0; i < BATCH_EVERY; i += 1) { clock += POLL_MIN_MS; assert.equal(await c.poll(), true); }
  assert.deepEqual([asked.at(-1), gets() - g0, parts], ["cards?rev=r1", 1, []]);
  answer = { ...answer, rev: "r2", pins: "b" };
  clock += POLL_MIN_MS; await c.poll();
  assert.deepEqual([c.cards().pins, gets() - g0, parts], ["b", 2, ["head+chat+composer"]]);
  c.dispose();
});

test("застаріла відповідь переліку новішу не перетирає", async () => {
  const f = fake();
  const held = [];
  const get = f.client.taskGet.bind(f.client);
  let hold = false;
  f.client.taskGet = (task, route) => (!route.startsWith("cards?") ? get(task, route) : hold ? new Promise((done) => held.push(done)) : Promise.resolve({ rev: "r0", cards: [], pins: "0" }));
  let clock = 0;
  const c = mk(f, { now: () => clock });
  await c.init();
  hold = true;
  clock += POLL_MIN_MS; const a = c.poll();
  await tick();
  clock += POLL_MIN_MS; const b = c.poll();
  await tick();
  held[1]({ rev: "r2", cards: [], pins: "2" }); await b;
  held[0]({ rev: "r1", cards: [], pins: "1" }); await a;
  assert.equal(c.cards().pins, "2");
});

/* ── Відкрита картка ── */
const withCards = (f, view, row = { id: "cc", card: "local:p1", sessionId: "s", live: "closed", pending: [] }) => {
  const get = f.client.taskGet.bind(f.client);
  f.client.taskGet = async (task, route) => (route.startsWith("cards/chat?") ? { chat: view.row === null ? null : row } : route.startsWith("cards?") ? { rev: view.rev ?? "r", cards: view.cards, pins: "a" } : get(task, route));
  return f;
};

test("картка відкривається своєю розмовою з власною чернеткою; «назад» вертає розмову «Чату» й її чернетку", async () => {
  const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open", chat: "cc" }] });
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 3, text: "заголовок" })), pinThread: () => [{ name: "Агент", text: "питання?" }] });
  await c.init();
  c.setText("для чату");
  await c.act("card-open", { key: "local:p1" });
  assert.deepEqual([c.openedCard(), c.state.chatId, c.tab(), c.state.text, posts(f, "chat")], ["local:p1", "cc", "chat", "", [{ action: "open", chat: "cc" }]]);
  assert.match(c.statusBarHTML(), /data-agm-act="card-close"[^]*заголовок/);
  assert.match(c.bodyHTML(), /agc-user">заголовок<[^]*agc-msg--agent">питання\?/);
  assert.equal(c.headHTML(), "", "історії розмов у картці нема");
  c.setText("для картки");
  await c.act("card-close");
  assert.deepEqual([c.openedCard(), c.state.chatId, c.tab(), c.state.text], [null, "c1", "cards", "для чату"]);
  await c.act("card-open", { key: "local:p1" });
  assert.equal(c.state.text, "для картки");
  c.dispose();
});

test("«↑» поля картки — `cards/say`, і в черзі та в роботі теж: сервер тримає слова, поле порожніє; пропущену картку — ні; закриту спершу відкриває знову", async () => {
  const view = { cards: [{ card: "local:p1", state: "open" }], row: null };
  const f = withCards(fake(), view);
  const c = mk(f, { key: "S|a", newId: ids() });
  await c.init();
  await c.act("card-open", { key: "local:p1" });
  assert.equal(c.state.chatId, null);
  assert.match(c.bodyHTML(), /agc-cardempty/);
  await c.act("menu-open");
  await c.act("config", { config: "mode", value: "plan" });
  c.setText("ще слово");
  await c.act("send");
  assert.deepEqual(posts(f, "cards/say"), [{ card: "local:p1", text: "ще слово", id: "say-00000001", author: "", mode: "plan" }]);
  assert.deepEqual([c.state.text, posts(f, "chat").length, posts(f, "send").length], ["", 0, 0]);
  let n = 1;
  for (const state of ["queued", "working"]) {
    view.cards = [{ card: "local:p1", state, next: "почекай" }]; view.rev = state;
    await c.act("card-close"); await c.act("card-open", { key: "local:p1" });
    c.setText("почекай");
    assert.equal(c.canSendNow(), true, state);
    await c.act("send");
    assert.deepEqual([posts(f, "cards/say").length, c.state.text], [n += 1, ""], state);
    assert.match(c.bodyHTML(), /agc-kept[^]*Queued:<\/b> почекай/, state);
  }
  view.cards = [{ card: "local:p1", state: "done" }]; view.rev = "done";
  await c.act("card-close"); await c.act("card-open", { key: "local:p1" });
  c.setText("і ще");
  await c.act("send");
  assert.deepEqual([posts(f, "cards/say").length, posts(f, "cards/send").length], [n + 1, 0], "закриту відкриває сервер");
  f.replies["cards/say"] = { turns: [], skipped: { "local:p1": "taken" }, said: "note" };
  c.setText("не лягло");
  await c.act("send");
  assert.equal(c.state.text, "не лягло");
  c.dispose();
});

test("зі схованою панеллю, іншою вкладкою чи тостом запиту картка закривається сама", async () => {
  for (const leave of [(c) => c.setShown(false), (c) => c.act("tab", { value: "chat" }), (c) => c.openChat("c1")]) {
    const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open", chat: "cc" }] });
    const c = mk(f);
    await c.init();
    c.setShown(true);
    await c.act("card-open", { key: "local:p1" });
    await leave(c);
    assert.deepEqual([c.openedCard(), c.state.chatId], [null, "c1"]);
    c.dispose();
  }
});

test("запит агента в картці переліку: відповідь іде його розмові, повторна — ні; невдала повертає кнопки; «Завжди» за командою названо як є", async () => {
  const perm = { type: "permission", request: "r1", chat: "cc", tool: "Bash", what: "run", target: "ls", options: ["allow_once", "allow_always", "reject_once"] };
  const f = withCards(fake(), { cards: [{ card: "local:p1", state: "waiting", on: "permission", request: perm }] });
  const c = mk(f);
  await c.init();
  const html = c.askCardFor(perm);
  assert.match(html, /data-option="allow_always" data-conversation="cc" data-tip="Always this exact command" aria-label="Always this exact command"[^]*>Always</);
  assert.match(c.askCardFor({ ...perm, tool: "Edit", what: "edit" }), /data-tip="Always for this"/);
  assert.match(c.askCardFor({ ...perm, tool: "mcp__a__b", what: "other", server: "a" }), /data-tip="Always for this"/);
  assert.match(c.askCardFor({ ...perm, tool: "Task", what: "other" }), /data-tip="Always this exact command"/);
  await c.act("card-answer", { act: "perm", request: "r1", conversation: "інша", option: "allow_once" });
  assert.deepEqual(posts(f, "permission"), []);
  const first = c.act("card-answer", { act: "perm", request: "r1", conversation: "cc", option: "allow_once" });
  assert.doesNotMatch(c.askCardFor(perm), /data-agm-act/, "відповідь у дорозі — кнопок нема");
  await c.act("card-answer", { act: "perm", request: "r1", conversation: "cc", option: "reject_once" });
  await first;
  assert.deepEqual(posts(f, "permission"), [{ chat: "cc", request: "r1", option: "allow_once" }]);
  c.dispose();
});

test("питання з картки переліку без вибору не йде; з вибором — `answer`", async () => {
  const ask = { type: "ask", request: "r2", chat: "cc", questions: [{ key: "q", label: "Q", options: [{ value: "a", label: "A" }], multi: false }] };
  const f = withCards(fake(), { cards: [{ card: "local:p1", state: "waiting", on: "question", request: ask }] });
  const said = [];
  const c = mk(f, { onSendError: (code) => said.push(code) });
  await c.init();
  assert.match(c.askCardFor(ask), /name="agc-q-list-r2-0"/);
  await c.act("card-answer", { act: "ask-accept", request: "r2", conversation: "cc", answers: {} });
  assert.deepEqual([posts(f, "answer"), said], [[], ["answer-incomplete"]]);
  await c.act("card-answer", { act: "ask-accept", request: "r2", conversation: "cc", answers: { q: "a" } });
  assert.deepEqual(posts(f, "answer"), [{ chat: "cc", request: "r2", action: "accept", answers: { q: "a" } }]);
  c.dispose();
});

test("«↑» закритої картки спершу відкриває пін; × на словах і «Забрати» ідуть своїми маршрутами", async () => {
  const view = { cards: [{ card: "local:p1", state: "done", unsent: "ще", chat: "cc" }] };
  const f = withCards(fake(), view, { id: "cc", card: "local:p1", sessionId: "s", live: "closed", pending: [], always: { tools: ["Edit"], commands: 2 } });
  const order = [];
  const c = mk(f, { onReopen: async (id) => { order.push([id, posts(f, "cards/send").length]); view.cards = [{ card: "local:p1", state: "open", unsent: "ще", chat: "cc" }]; view.rev = "o"; return true; } });
  await c.init();
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual([order, posts(f, "cards/send").length], [[["p1", 0]], 1]);
  await c.act("drop-note", { key: "local:p1" });
  await c.act("forget-always");
  await c.act("card-open", { key: "local:p1" });
  assert.match(c.bodyHTML(), /agc-kept[^]*ще[^]*data-agm-act="drop-note"[^]*“Always” permissions: 3[^]*data-agm-act="forget-chat"/);
  await c.act("forget-chat");
  assert.deepEqual([posts(f, "cards/drop-note"), posts(f, "cards/forget-always"), posts(f, "config")], [[{ card: "local:p1" }], [{}], [{ chat: "cc", configId: "always", value: [] }]]);
  c.dispose();
});

test("«Чат» показує чергу лише своїх ходів: черга карток туди не потрапляє; без чату меню бере типові", async () => {
  const f = fake({ batch: cardBatch({ turns: [{ id: "t1", state: "queued", card: "local:p1", pins: ["p1"], chat: "c1", reason: "task" }, { id: "t2", state: "queued", card: "local:p2", pins: ["p2"], chat: "c9", reason: "slot" }] }) });
  const c = mk(f);
  await c.init();
  const parts = c.composerParts({});
  assert.doesNotMatch(parts.queue, /agc-queue/);
  c.dispose();
});

test("рядки під карткою: причина з часом, слова наступним ходом і недонесені з ×, непрочитана відповідь", () => {
  const h = cardNotesHTML({ reason: "limit", resetsAt: 1766660400, next: "<далі>", unread: true }, { drop: "data-x" });
  assert.match(h, /Limit reached · resets at \d\d:\d\d[^]*Queued:<\/b> &lt;далі&gt;[^]*data-x/);
  assert.doesNotMatch(h, /has not read/);
  assert.match(cardNotesHTML({ unread: true }), /has not read/);
  assert.equal(cardNotesHTML({ reason: "constructor" }), "");
});

test("«Чат» чекає, поки робиться картка: рядок «Зараз: картка #n» із «Відкрити»; у «Картках» — ходи чату", async () => {
  const f = withCards(fake({ batch: cardBatch({ turns: [{ id: "t1", state: "running", card: "local:p1", pins: ["p1"], chat: "cc" }, { id: "t2", state: "queued", chat: "c1", text: "потім це", pins: [] }] }) }), { cards: [{ card: "local:p1", n: 7, state: "working" }] });
  const c = mk(f, { pinInfo: (ids) => ids.map((id) => ({ id, n: 7, text: "шапка" })) });
  await c.init();
  assert.match(c.bodyHTML(), /Now: card #7 “шапка”[^]*data-agm-act="card-open" data-key="local:p1"/);
  assert.deepEqual(c.chatJobs(), [{ state: "queued", text: "потім це" }]);
  c.dispose();
});

/* ── Зауваження ревʼю кроку 4 ── */
const P1 = "local:p1";
const late = () => { let open; const promise = new Promise((r) => { open = r; }); return { promise, open }; };
/** Пін, що відкривається із запізненням: `cards` каже «done» ще `reads` читань після кнопки «Відкрити знову». */
const slowPin = (view, after = { card: P1, state: "open" }, reads = 3) => {
  let left = -1;
  const onReopen = async () => { left = reads; return true; };
  const wrap = (f) => {
    const get = f.client.taskGet;
    f.client.taskGet = async (task, route) => { if (route.startsWith("cards?") && left >= 0 && left-- === 0) { view.cards = [after]; view.rev = "opened"; } return get(task, route); };
    return f;
  };
  return { onReopen, wrap };
};

test("B1: розмова картки відкривається лише карткою — з пілюлі, тоста, банера чи `chat-open`; «Чат» її не показує", async () => {
  const perm = { space: "S", task: "a", chat: "cc", request: "r1", card: P1 };
  for (const go of [(c) => c.openChat("cc"), (c) => c.act("chat-open", { chat: "cc" })]) {
    for (const via of ["asks", "cards"]) {
      const f = withCards(fake(), { cards: [{ card: P1, state: "waiting", chat: via === "cards" ? "cc" : null }] });
      const c = mk(f);
      await c.init();
      if (via === "asks") c.setAsks([perm]);
      await go(c);
      for (let i = 0; i < 6; i++) await tick();
      assert.deepEqual([c.openedCard(), c.state.chatId], [P1, "cc"], via);
      await c.act("card-close");
      assert.equal(c.state.chatId, "c1");
      c.dispose();
    }
  }
});

test("B1: розмова, про яку перелік ще не знав, спершу перечитує картки", async () => {
  const view = { cards: [], rev: "a" };
  const f = withCards(fake(), view);
  const c = mk(f);
  await c.init();
  view.cards = [{ card: P1, state: "waiting", chat: "cc" }]; view.rev = "b";
  c.openChat("cc");
  for (let i = 0; i < 8; i++) await tick();
  assert.deepEqual([c.openedCard(), c.state.chatId], [P1, "cc"]);
  c.dispose();
});

test("S5: що показує кнопка, те й іде: вибір картки без розмови не переживає появу розмови", async () => {
  const view = { cards: [{ card: P1, state: "open" }], row: null };
  const f = withCards(fake(), view);
  const c = mk(f, { key: "S|a" });
  await c.init();
  await c.act("card-open", { key: P1 });
  await c.act("config", { config: "mode", value: "plan" });
  view.row = undefined; view.cards = [{ card: P1, state: "open", chat: "cc" }]; view.rev = "n";
  c.setText("перше"); await c.act("send");
  assert.equal(c.state.chatId, "cc", "картка пішла за своєю новою розмовою");
  c.setText("друге"); await c.act("send");
  assert.deepEqual(posts(f, "cards/say").map((b) => [b.card, b.text]), [[P1, "перше"], [P1, "друге"]]);
  c.dispose();
});

test("S6: повернутий із черги чату текст лягає в чернетку «Чату», не в поле картки", async () => {
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
  const c = mk(f, { key: "S|a" });
  await c.init();
  await c.act("card-open", { key: P1 });
  c.setText("для картки");
  c.prefill("з черги");
  assert.deepEqual([c.openedCard(), c.state.text], [P1, "для картки"]);
  await c.act("card-close");
  assert.equal(c.state.text, "з черги");
  c.dispose();
});

test("пізнє відкриття розмови після виходу з картки нічого не перемикає", async () => {
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
  const gate = late();
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "chat") await gate.promise; return post(t, p, b); };
  const c = mk(f);
  await c.init();
  const opening = c.act("card-open", { key: P1 });
  for (let i = 0; i < 6; i++) await tick();
  await c.act("card-close");
  gate.open(); await opening;
  assert.deepEqual([c.openedCard(), c.state.chatId], [null, "c1"]);
  assert.ok(!f.calls.some((x) => x[0] === "stream" && x[1] === "cc"));
  c.dispose();
});

test("вихід із картки, поки її відправка в дорозі: чужих полів не чіпає", async () => {
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
  const gate = late();
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "cards/send") await gate.promise; return post(t, p, b); };
  const c = mk(f, { key: "S|a" });
  await c.init();
  c.setText("чатове");
  await c.act("card-open", { key: P1 });
  c.setText("картці");
  const sending = c.act("send");
  await c.act("card-close");
  gate.open(); await sending;
  assert.deepEqual([c.state.text, c.state.chatId], ["чатове", "c1"]);
  await c.act("card-open", { key: P1 });
  assert.equal(c.state.text, "", "відправлене в картці не лишилось");
  c.dispose();
});

test("`not-found` на вже відповіданому запиті — не помилка: кнопки не вертаються", async () => {
  const perm = { type: "permission", request: "r1", chat: "cc", tool: "Bash", what: "run", target: "ls", options: ["allow_once", "reject_once"] };
  const f = withCards(fake({ failOn: "permission", failCode: "not-found" }), { cards: [{ card: P1, state: "waiting", on: "permission", request: perm }] });
  const said = [];
  const c = mk(f, { onSendError: (x) => said.push(x) });
  await c.init();
  await c.act("card-answer", { act: "perm", request: "r1", conversation: "cc", option: "allow_once" });
  assert.deepEqual(said, []);
  assert.doesNotMatch(c.askCardFor(perm), /data-agm-act/);
  c.dispose();
});

test("ще не віддана картка переходить у свою нову розмову на опиті; після `allow_always` «Завжди» перечитано", async () => {
  const view = { cards: [{ card: P1, state: "open" }], row: null, rev: "a" };
  const row = { id: "cc", card: P1, sessionId: "s", live: "closed", pending: [], always: { tools: [], commands: 0 } };
  const f = withCards(fake(), view, row);
  let clock = 0;
  const c = mk(f, { now: () => clock });
  await c.init();
  await c.act("card-open", { key: P1 });
  assert.equal(c.state.chatId, null);
  view.row = undefined; view.rev = "b";
  view.cards = [{ card: P1, state: "waiting", on: "permission", chat: "cc", request: { type: "permission", request: "r1", chat: "cc", tool: "Edit", what: "edit", target: "a.css", options: ["allow_once", "allow_always"] } }];
  clock += POLL_MIN_MS; await c.poll();
  assert.equal(c.state.chatId, "cc");
  row.always = { tools: ["Edit"], commands: 0 };
  await c.act("card-answer", { act: "perm", request: "r1", conversation: "cc", option: "allow_always" });
  assert.match(c.bodyHTML(), /“Always” permissions: 1/);
  c.dispose();
});

/* ───── перелік моделей і хто відповів ───── */
const MODEL_LIST = (name) => ({ state: "ready", list: [{ value: "opus", id: "claude-opus-5-6", name, about: "", efforts: null }] });

test("перелік моделей приходить із `chats` і з `cards`; останній прочитаний — на кнопці, і зміна переліку карток перемальовує композер", async () => {
  const f = fake({ chats: [{ id: "c1", model: "opus" }] });
  const orig = f.client.taskGet;
  let cards = { rev: "1", cards: [], models: { state: "pending", list: [] } };
  f.client.taskGet = async (t, p) => {
    if (p === "chats") return { ...(await orig(t, p)), models: { state: "pending", list: [] } };
    if (p.startsWith("cards")) return cards;
    return orig(t, p);
  };
  const painted = [];
  let clock = 0;
  const c = mk(f, { now: () => (clock += 5000), onChange: (parts) => painted.push(...parts) });
  await c.init();
  assert.match(c.composerHTML(), /<span class="ds-btn__label">Opus<\/span>/, "переліку ще нема — псевдонім");
  cards = { rev: "2", cards: [], models: MODEL_LIST("Opus 5.6") };
  painted.length = 0;
  await c.poll();
  assert.ok(painted.includes("composer"));
  assert.match(c.composerHTML(), /<span class="ds-btn__label">Opus 5\.6<\/span>/);
});

test("хто відповів: з рядка чату, а кінець ходу — новіший за нього; кнопка лишається тим, що вибрано", async () => {
  const f = fake({ chats: [{ id: "c1", model: "opus", answered: { id: "claude-opus-5-5", name: "Opus 5.5" } }] });
  const c = mk(f);
  await c.init();
  assert.match(c.composerHTML(), /data-tip="Answered: Opus 5\.5"/);
  f.emit({ type: "turn", phase: "start", id: "t1" });
  f.emit({ type: "turn", phase: "end", id: "t1", state: "done", results: {}, model: { id: "claude-opus-5-6", name: "Opus 5.6" } });
  assert.match(c.composerHTML(), /data-tip="Answered: Opus 5\.6"/);
  assert.match(c.composerHTML(), /<span class="ds-btn__label">Opus<\/span>/);
  f.emit({ type: "turn", phase: "start", id: "t2" });
  f.emit({ type: "turn", phase: "end", id: "t2", state: "failed", results: {}, model: null });
  assert.match(c.composerHTML(), /data-tip="Answered: Opus 5\.6"/, "хід без відповіді нічого не стирає");
});

test("картка команди: «Відповісти» й «Закрити» — лише в «Агент зробив» і лише поки коментар відкритий; закритий коментар агент не відкриває знову", async () => {
  const view = { cards: [{ card: "team:t1", state: "made" }], row: null };
  const f = withCards(fake(), view);
  let status = "open";
  const reopened = [];
  const c = mk(f, { teamComment: () => ({ id: "t1", text: "x", status }), onReopen: async (id) => { reopened.push(id); return true; } });
  await c.init();
  await c.act("card-open", { key: "team:t1" });
  const buttons = () => ["card-team-reply", "card-resolve"].map((a) => c.bodyHTML().includes(`data-agm-act="${a}"`));
  assert.deepEqual(buttons(), [true, true]);
  status = "resolved";
  assert.deepEqual(buttons(), [false, false]);
  status = "open";
  view.cards = [{ card: "team:t1", state: "open" }]; view.rev = "o";
  await c.act("cards-reload");
  assert.deepEqual(buttons(), [false, false]);
  view.cards = [{ card: "team:t1", state: "done" }]; view.rev = "d";
  await c.act("cards-reload");
  await c.act("card-send", { keys: ["team:t1"] });
  assert.deepEqual(reopened, []);
  c.dispose();
});

test("«Повторити»: один запит на читання, перелік питаємо, доки сервер читає, — і перестаємо", async () => {
  let reads = 2;
  const f = withCards(fake(), { cards: [], row: null });
  const c = mk(f);
  await c.init();
  const get = f.client.taskGet.bind(f.client), post = f.client.taskPost.bind(f.client);
  let posts = 0, gets = 0;
  f.client.taskPost = async (task, path, body) => { if (path === "cards/team-again") { posts += 1; return { reading: true }; } return post(task, path, body); };
  f.client.taskGet = async (task, path) => {
    if (!String(path).startsWith("cards?")) return get(task, path);
    gets += 1; reads -= 1;
    return { rev: `v${gets}`, cards: [], pins: "a", team: { state: "unavailable", at: 1, ...(reads > 0 ? { reading: true } : {}) } };
  };
  await c.act("cards-reload");
  assert.deepEqual([posts, gets], [1, 2]);
  c.dispose();
});

/* ── Відповідь із рядка переліку чекає запису нитки ── */
/* ── «Чат», поки робиться картка ── */
test("повідомлення з «Чату» за карткою в роботі стоїть у розмові бульбашкою «у черзі» з ×; рядка черги над полем тоді нема", async () => {
  const batch = cardBatch({ turns: [{ id: "t1", state: "running", card: P1, pins: ["p1"], chat: "cc" }, { id: "t2", state: "queued", chat: "c1", reason: "task", text: "чи всюди однаково?", pins: [] }] });
  const f = withCards(fake({ batch }), { cards: [{ card: P1, n: 1, state: "working" }] });
  const c = mk(f, { pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: "шапка" })) });
  await c.init();
  assert.match(c.bodyHTML(), /agc-user">чи всюди однаково\?<[^]*Queued[^]*data-agm-act="queue-cancel"[^]*Now: card #1/i);
  assert.match(c.bodyHTML(), /aria-label="Remove from the queue"|data-agm-act="queue-cancel"[^>]*aria-label="[^"]+"/);
  assert.doesNotMatch(c.composerParts({}).queue, /agc-queue/);
  await c.act("queue-cancel");
  assert.deepEqual(posts(f, "queue"), [{ cancel: true, chat: "c1" }]);
  c.dispose();
});

/* ── Картинки «було / стало» на картці ── */
const PIC = { turn: "t-000000000002", it: "it1", page: "", before: "chg-t-000000000002-b.jpg", after: "chg-t-000000000002-a0.jpg", box: { w: 200, h: 100, y: 0 } };

test("відкрита картка показує картинку лише свого останнього ходу; `pictureOff` — жодної", async () => {
  const view = { cards: [{ card: P1, state: "done", chat: "cc", picture: PIC }] };
  const f = withCards(fake(), view);
  const c = mk(f);
  await c.init();
  await c.act("card-open", { key: P1 });
  for (const id of ["t-000000000001", "t-000000000002"]) for (const ev of [{ type: "user", text: "go", turn: id }, { type: "turn", phase: "start", id }, { type: "turn", phase: "end", id, results: {} }]) f.emit(ev);
  for (const turn of ["t-000000000001", "t-000000000002"]) f.emit({ type: "picture", seq: turn.endsWith("1") ? 1 : 2, task: "a", turn, total: 1, pins: 1, it: "it1", page: "", before: `chg-${turn}-b.jpg`, after: `chg-${turn}-a0.jpg`, box: { w: 200, h: 100 } });
  assert.deepEqual([...c.bodyHTML().matchAll(/<section class="agc-shot" data-turn="([^"]+)"/g)].map((m) => m[1]), [PIC.turn]);
  view.cards = [{ card: P1, state: "done", chat: "cc", pictureOff: "chat" }]; view.rev = "b";
  await c.act("card-close"); await c.act("card-open", { key: P1 });
  for (const ev of [{ type: "user", text: "go", turn: PIC.turn }, { type: "turn", phase: "start", id: PIC.turn }, { type: "turn", phase: "end", id: PIC.turn, results: {} }]) f.emit(ev);
  f.emit({ type: "picture", seq: 1, task: "a", turn: PIC.turn, total: 1, pins: 1, it: "it1", page: "", before: PIC.before, after: PIC.after, box: PIC.box });
  assert.doesNotMatch(c.bodyHTML(), /agc-shot/);
  c.dispose();
});

test("віддача картки: знімок «було» готується першим піном до запиту; `sent` дістає хід із `picture`, інакше й на збої — `null`", async () => {
  for (const [reply, fail, want] of [[{ turns: [{ id: "t-1", chat: "cc", card: P1, picture: true }] }, null, ["t-1", "cc"]],
    [{ turns: [{ id: "t-1", chat: "cc", card: P1, picture: false }] }, null, [null, "cc"]],
    [{ turns: [{ id: "t-1", chat: "cc", card: "local:p2", picture: true }] }, null, [null, "cc"]],
    [null, "cards/", [null, undefined]]]) {
    for (const way of ["card-send", "send"]) {
      const log = [];
      const route = way === "send" ? "cards/say" : "cards/send";
      const f = withCards(fake({ failOn: fail && route, replies: reply ? { [route]: reply } : {} }), { cards: [{ card: P1, state: "open" }, { card: "local:p2", state: "open" }], row: null });
      const post = f.client.taskPost;
      f.client.taskPost = async (t, p, b) => { if (p === route) log.push("post"); return post(t, p, b); };
      const turnShot = { sendingCard: (id) => { log.push(["before", id]); return { sent: (turn, chat) => log.push(["sent", turn?.id ?? null, chat]) }; }, sending: () => null, cancelled: () => {} };
      const c = mk(f, { turnShot, key: "S|a" });
      await c.init();
      if (way === "send") { await c.act("card-open", { key: P1 }); c.setText("x"); await c.act("send"); }
      else await c.act("card-send", { keys: [P1, "local:p2"] });
      assert.deepEqual(log, [["before", "p1"], "post", ["sent", ...want]], `${way} ${fail ?? reply.turns[0].card + reply.turns[0].picture}`);
      c.dispose();
    }
  }
});


test("вихід із картки, поки відправка в дорозі: чернетка «Чату», що починається так само, лишається цілою", async () => {
  const gate = late();
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "cards/say") await gate.promise; return post(t, p, b); };
  const c = mk(f, { key: "S|a" });
  await c.init();
  c.setText("так і ще");
  await c.act("card-open", { key: P1 });
  c.setText("так");
  const sending = c.act("send");
  for (let i = 0; i < 6; i++) await tick();
  await c.act("card-close");
  gate.open(); await sending;
  assert.equal(c.state.text, "так і ще");
  await c.act("card-open", { key: P1 });
  assert.equal(c.state.text, "", "відправлене в картці не лишилось");
  c.dispose();
});

test("після «Завжди» з відкритої картки дозволи перечитано — з кнопки розмови й з картки запиту", async () => {
  const perm = { type: "permission", request: "r1", chat: "cc", tool: "Edit", what: "edit", target: "a.css", options: ["allow_once", "allow_always"] };
  for (const act of ["perm", "card-answer"]) {
    const counted = {};
    for (const option of ["allow_once", "allow_always"]) {
      const f = withCards(fake(), { cards: [{ card: P1, state: "waiting", on: "permission", chat: "cc", request: perm }] });
      const c = mk(f);
      await c.init();
      await c.act("card-open", { key: P1 });
      let reads = 0;
      const get = f.client.taskGet;
      f.client.taskGet = async (t, r) => { if (r.startsWith("cards/chat?")) reads += 1; return get(t, r); };
      f.emit({ ...perm, seq: 1 });
      await c.act(act, act === "perm" ? { request: "r1", option } : { act: "perm", request: "r1", conversation: "cc", option });
      counted[option] = reads;
      c.dispose();
    }
    assert.ok(counted.allow_always > counted.allow_once, `${act} ${JSON.stringify(counted)}`);
  }
});


test("рядок черги над полем ховається лише там, де бульбашка на екрані: «Картки» й острівець його мають", async () => {
  const batch = cardBatch({ turns: [{ id: "t1", state: "running", card: P1, pins: ["p1"], chat: "cc" }, { id: "t2", state: "queued", chat: "c1", reason: "task", text: "чи всюди однаково?", pins: [] }] });
  const f = withCards(fake({ batch }), { cards: [{ card: P1, n: 1, state: "working" }] });
  const c = mk(f);
  await c.init();
  const row = (o) => (c.composerParts(o)?.queue || "").includes("agc-queue");
  await c.act("tab", { value: "cards" });
  assert.equal(row(), true, "«Картки»");
  await c.act("tab", { value: "chat" });
  assert.equal(row(), false, "«Чат»");
  assert.equal(row({ place: "island" }), true, "острівець");
  c.dispose();
});



/* ── Слова картці: один виклик `cards/say` ── */
function ids() { let n = 0; return () => `say-${String(++n).padStart(8, "0")}`; }
const SAY = (more = {}) => ({ cards: [{ card: P1, state: "waiting", on: "words", ...more }], row: null });
/** Контролер і те, що він каже назовні: тости, перечитування шару. */
async function sayer(f, extra = {}) {
  const said = [], fresh = [];
  const c = mk(f, { key: "S|a", newId: ids(), author: () => "Оля", onSendError: (code, always) => said.push([code, always === true]), onSaid: () => fresh.push(1), ...extra });
  await c.init();
  return { c, said, fresh };
}
const bodies = (f) => posts(f, "cards/say").map((b) => [b.text, b.id]);

test("рядок: набране йде одним `cards/say` із `id` і автором, «Тут» і «Зовні» однаково; поле порожніє, шар перечитано, перемальовка є", async () => {
  for (const way of ["inside", "outside"]) {
    const f = withCards(fake({ way }), SAY());
    let paints = 0;
    const { c, said, fresh } = await sayer(f, { onChange: () => { paints += 1; } });
    const before = paints;
    assert.equal(await c.act("card-say", { key: P1, text: "так" }), true);
    assert.deepEqual([posts(f, "cards/say"), posts(f, "cards/send"), c.cardDraft(P1), fresh, said], [[{ card: P1, text: "так", id: "say-00000001", author: "Оля", modes: {} }], [], "", [1], []], way);
    assert.ok(paints > before, "після відповіді — перемальовка");
    c.dispose();
  }
});

test("те саме слово двічі поспіль — два `id`; відмова — текст і `id` лишаються; змінений текст — новий `id`", async () => {
  const f = withCards(fake({ failOn: "cards/say", failCode: "pin-unsaved", failTimes: 2 }), SAY());
  const { c, said } = await sayer(f);
  await c.act("card-say", { key: P1, text: "ні" });
  assert.deepEqual([c.cardDraft(P1), said], ["ні", [["pin-unsaved", true]]], "одне повідомлення, хоч би що на екрані");
  await c.act("card-say", { key: P1 });
  await c.act("card-say", { key: P1 });
  await c.act("card-say", { key: P1, text: "ні" });
  assert.deepEqual(bodies(f), [["ні", "say-00000001"], ["ні", "say-00000001"], ["ні", "say-00000001"], ["ні", "say-00000002"]]);
  const g = withCards(fake({ failOn: "cards/say", failCode: "x", failTimes: 1 }), SAY());
  const two = await sayer(g);
  await two.c.act("card-say", { key: P1, text: "ні" });
  await two.c.act("card-say", { key: P1, text: "ні, не так" });
  assert.deepEqual(bodies(g).map((b) => b[1]), ["say-00000001", "say-00000002"]);
  c.dispose(); two.c.dispose();
});

test("`id` переживає новий контролер тієї ж задачі: відповіді не було — повтор іде з тим самим", async () => {
  const drafts = createDrafts({ storage: mkStore() });
  const f = withCards(fake({ failOn: "cards/say", failCode: "error", failTimes: 1 }), SAY());
  const a = await sayer(f, { drafts });
  await a.c.act("card-say", { key: P1, text: "так" });
  a.c.dispose();
  const b = await sayer(f, { drafts, newId: () => "say-new-0000" });
  await b.c.act("card-say", { key: P1 });
  assert.deepEqual(bodies(f).map((x) => x[1]), ["say-00000001", "say-00000001"]);
  b.c.dispose();
});

test("поки слова йдуть, картка зайнята для всіх виходів; дописане за цей час лишається, відправлене — зникає", async () => {
  const gate = late();
  const f = withCards(fake(), SAY({ state: "open" }));
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "cards/say") await gate.promise; return post(t, p, b); };
  const { c } = await sayer(f);
  const going = c.act("card-say", { key: P1, text: "вісім" });
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(await c.act("card-say", { key: P1 }), null, "другий Enter");
  await c.act("card-send", { keys: [P1] });
  await c.act("card-open", { key: P1 });
  await c.act("send");
  await c.act("card-draft", { key: P1, text: "вісім і дев'ять" });
  assert.equal(c.state.text, "вісім і дев'ять", "поле відкритої картки — та сама чернетка");
  gate.open(); await going;
  assert.deepEqual([posts(f, "cards/say").length, posts(f, "cards/send"), c.cardDraft(P1), c.state.text], [1, [], "і дев'ять", "і дев'ять"]);
  c.dispose();
});

test("черга записів шару: віддача чекає на неї; не дочекались чи вона впала — `pin-unsaved`, нічого не йде", async () => {
  const gate = late();
  const f = withCards(fake(), SAY());
  const { c } = await sayer(f, { settled: () => gate.promise });
  const going = c.act("card-say", { key: P1, text: "так" });
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(posts(f, "cards/say").length, 0);
  gate.open(); await going;
  assert.equal(posts(f, "cards/say").length, 1);
  for (const settled of [() => new Promise(() => {}), async () => { throw new Error("x"); }]) {
    const g = withCards(fake(), SAY());
    const x = await sayer(g, { settled, settleMs: 5 });
    assert.equal(await x.c.act("card-say", { key: P1, text: "так" }), false);
    assert.deepEqual([posts(g, "cards/say"), x.said, x.c.cardDraft(P1)], [[], [["pin-unsaved", true]], "так"]);
    x.c.dispose();
  }
  c.dispose();
});

test("задачу змінили: під час черги — нічого не йде; під час виклику — без тосту, а вдале все одно знімає чернетку", async () => {
  for (const [stage, fail] of [["settle", false], ["call", false], ["call", true]]) {
    const gate = late();
    const drafts = createDrafts();
    const f = withCards(fake(fail ? { failOn: "cards/say", failCode: "no-card" } : {}), SAY());
    const post = f.client.taskPost;
    f.client.taskPost = async (t, p, b) => { if (p === "cards/say" && stage === "call") await gate.promise; return post(t, p, b); };
    const x = await sayer(f, { drafts, ...(stage === "settle" ? { settled: () => gate.promise } : {}) });
    const going = x.c.act("card-say", { key: P1, text: "так" });
    for (let i = 0; i < 6; i++) await tick();
    x.c.dispose(); gate.open(); await going;
    assert.deepEqual([posts(f, "cards/say").length, x.said, x.fresh, drafts.get(`S|a|${P1}`)], [stage === "settle" ? 0 : 1, [], [], stage === "call" && !fail ? "" : "так"], `${stage} ${fail}`);
  }
});

test("спосіб саме перемикають — не йде; зайнята картка з `note` без `kept` — `card-busy`, а репліка в нитці — пішла", async () => {
  const f = withCards(fake(), SAY());
  const x = await sayer(f);
  x.c.state.waying = true;
  assert.equal(await x.c.act("card-say", { key: P1, text: "так" }), false);
  assert.deepEqual([posts(f, "cards/say"), x.said], [[], [["way-changed", true]]]);
  x.c.state.waying = false;
  f.replies["cards/say"] = { turns: [], skipped: { [P1]: "busy" }, said: "note" };
  assert.equal(await x.c.act("card-say", { key: P1 }), false);
  f.replies["cards/say"] = { turns: [], skipped: { [P1]: "busy" }, said: "reply" };
  assert.equal(await x.c.act("card-say", { key: P1 }), true);
  assert.equal(x.c.cardDraft(P1), "");
  x.c.dispose();
});

test("«↑» без слів на картці, чий пін агент закрив: пін спершу відкрито й записано", async () => {
  const view = { cards: [{ card: P1, state: "done" }], row: null };
  const f = withCards(fake(), view);
  const said = [];
  const c = mk(f, { onReopen: async () => true, onSendError: (x) => said.push(x) });
  await c.init();
  await c.act("card-send", { keys: [P1] });
  assert.deepEqual([said, posts(f, "cards/send")], [["pin-unsaved"], []]);
  c.dispose();
});

test("рядок черги: під переліком розмов бульбашки нема — рядок є", async () => {
  const batch = cardBatch({ turns: [{ id: "t1", state: "running", card: P1, pins: ["p1"], chat: "cc" }, { id: "t2", state: "queued", chat: "c1", reason: "task", text: "чи всюди?", pins: [] }] });
  const c = mk(withCards(fake({ batch }), { cards: [{ card: P1, n: 1, state: "working" }] }));
  await c.init();
  await c.act("history");
  assert.equal(c.state.history, true);
  assert.equal((c.composerParts({})?.queue || "").includes("agc-queue"), true);
  c.dispose();
});

test("картинка картки — лише «Тут»: у «Зовні» знімка «було» не готуємо", async () => {
  const log = [];
  const turnShot = { sendingCard: () => { log.push("before"); return { sent() {} }; }, sending: () => null, cancelled: () => {} };
  const { c } = await sayer(withCards(fake({ way: "outside" }), SAY()), { turnShot });
  await c.act("card-say", { key: P1, text: "так" });
  assert.deepEqual(log, []);
  c.dispose();
});

test("самі пропуски — не слова; `way-changed` перечитує спосіб; після віддачі перечитано пачку", async () => {
  const f = withCards(fake(), SAY());
  const x = await sayer(f);
  assert.equal(await x.c.act("card-say", { key: P1, text: "  \n" }), false);
  assert.equal(posts(f, "cards/say").length, 0);
  const batches = () => f.calls.filter((c) => c[0] === "get" && c[1] === "batch").length;
  const before = batches();
  await x.c.act("card-say", { key: P1, text: "так" });
  assert.ok(batches() > before, "пачка");
  x.c.dispose();
  const g = withCards(fake({ failOn: "cards/say", failCode: "way-changed" }), SAY());
  const y = await sayer(g);
  const chats = () => g.calls.filter((c) => c[0] === "get" && c[1] === "chats").length;
  const was = chats();
  await y.c.act("card-say", { key: P1, text: "так" });
  assert.ok(chats() > was, "спосіб перечитано");
  y.c.dispose();
});

/* ── Репліка, яку несе хід, стоїть у розмові картки раз ── */
const HEARD = (replies, rest = "") => ({ type: "user", text: [...replies.map((r) => r.text), rest].filter(Boolean).join("\n"), turn: "t", card: P1, pins: [{ id: "p1", n: 1, text: "заголовок" }], replies, rest });
async function opened(events, thread) {
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: "заголовок" })), pinThread: () => thread });
  await c.init();
  await c.act("card-open", { key: P1 });
  for (const ev of events) f.emit(ev);
  const html = c.bodyHTML();
  c.dispose();
  return [...html.matchAll(/<div class="agc-user">([^<]*)<|<div class="agc-msg agc-msg--agent">(?:<b>([^<]*)<\/b> )?(?:<p[^>]*>)?([^<]*)/g)].map((m) => (m[1] !== undefined ? `me:${m[1]}` : `${m[2] ?? "agent"}:${m[3]}`));
}
const ME = (id, text) => ({ id, who: "me", name: "Ви", text }), BOT = (id, text) => ({ id, who: "agent", name: "Агент", text });

test("репліка, з якої почався хід, і пізніше слово того ж ходу — по одній, у порядку; коментар-запит стоїть перший", async () => {
  const thread = [BOT("q", "Який?"), ME("r1", "вісім")];
  assert.deepEqual(await opened([HEARD([{ id: "r1", text: "вісім" }], "і ще")], thread), ["me:заголовок", "agent:Який?", "me:вісім", "me:і ще"]);
});

test("той самий текст двічі навмисно — дві бульбашки; хід, що повторив недослухане, другої не додає; нитка довша за перенесене лишає своє", async () => {
  const thread = [ME("r0", "давнє"), ME("r1", "ні"), ME("r2", "ні")];
  assert.deepEqual(await opened([HEARD([{ id: "r1", text: "ні" }]), HEARD([{ id: "r1", text: "ні" }, { id: "r2", text: "ні" }])], thread), ["me:заголовок", "me:давнє", "me:ні", "me:ні"]);
});

test("репліка іншої людини — з іменем і раз; прибрана з коментаря — те, що поніс хід; другий хід після відповіді агента — нижче неї", async () => {
  const thread = [{ id: "o1", who: "other", name: "Анна", text: "я теж" }, ME("r2", "друге")];
  const events = [HEARD([{ id: "o1", text: "я теж" }, { id: "gone", text: "стерте" }]), { type: "text", id: "m", text: "Зроблено" }, HEARD([{ id: "r2", text: "друге" }])];
  assert.deepEqual(await opened(events, thread), ["me:заголовок", "Анна:я теж", "me:стерте", "agent:Зроблено", "me:друге"]);
});

test("відкрита картка бере набране в її рядку, коли своєї чернетки нема; свою не перетирає", async () => {
  for (const [kept, want] of [["", "з рядка"], ["з картки", "з картки"]]) {
    const f = withCards(fake(), { cards: [{ card: P1, state: "working", chat: "cc" }] });
    const taken = [];
    const c = mk(f, { key: "S|a", takeRowDraft: (k) => { taken.push(k); return "з рядка"; } });
    await c.init();
    if (kept) await c.act("card-draft", { key: P1, text: kept });
    await c.act("card-open", { key: P1 });
    assert.deepEqual([c.state.text, c.cardDraft(P1), taken], [want, want, kept ? [] : [P1]]);
    c.dispose();
  }
});

test("два кола й третє питання читаються розмовою: репліка стоїть у своєму ході, все раніше з нитки — перед нею, найновіше — в кінці", async () => {
  const thread = [BOT("q1", "перше?"), ME("a1", "так"), BOT("q2", "друге?"), ME("a2", "ні"), BOT("q3", "третє?")];
  const said = (text) => ({ type: "text", id: text, text });
  const events = [HEARD([]), said("один")];
  assert.deepEqual(await opened(events, thread.slice(0, 1)), ["me:заголовок", "agent:один", "agent:перше?"], "перший хід: лише слова піна, питання — в кінці");
  events.push(HEARD([{ id: "a1", text: "так" }]), said("два"));
  assert.deepEqual(await opened(events, thread.slice(0, 3)), ["me:заголовок", "agent:один", "agent:перше?", "me:так", "agent:два", "agent:друге?"]);
  events.push(HEARD([{ id: "a2", text: "ні" }]), said("три"));
  assert.deepEqual(await opened(events, thread), ["me:заголовок", "agent:один", "agent:перше?", "me:так", "agent:два", "agent:друге?", "me:ні", "agent:три", "agent:третє?"]);
});

/* Порядок у самій розмітці: чим що стоїть відносно запиту, «Працює…» й картинки. */
async function markup(events, thread, card = { state: "working" }) {
  const f = withCards(fake(), { cards: [{ card: P1, chat: "cc", ...card }] });
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: "заголовок" })), pinThread: () => thread });
  await c.init();
  await c.act("card-open", { key: P1 });
  for (const ev of events) f.emit(ev);
  const html = c.bodyHTML();
  c.dispose();
  return html;
}
const inOrder = (html, ...marks) => {
  const at = marks.map((m) => html.indexOf(m));
  assert.ok(at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), `${marks.join(" < ")}: ${at.join(",")}`);
};

test("поки хід іде: питання й репліка, написана під час роботи, — після слів ходу, перед «Працює…»; запит, що чекає, лишається останнім над полем", async () => {
  const thread = [BOT("q1", "перше?"), ME("a1", "так"), BOT("q2", "друге?"), ME("late", "і ще це")];
  const events = [{ type: "turn", phase: "start", id: "t" }, HEARD([{ id: "a1", text: "так" }]), { type: "text", id: "m", text: "роблю" }];
  inOrder(await markup(events, thread), "перше?", ">так<", "роблю", "друге?", "і ще це", 'class="agc-work"');
  for (const ask of [{ type: "permission", request: "r1", what: "run", target: "ls", options: ["allow_once"] }, { type: "ask", request: "r1", questions: [{ key: "k", label: "що?", options: [] }] }]) {
    const html = await markup([...events, ask], thread);
    inOrder(html, "роблю", "друге?", "і ще це", 'data-request="r1"');
    assert.ok(!html.includes('class="agc-work"'), "поки запит чекає, «Працює…» нема");
    assert.equal(html.split("друге?").length, 2, "раз");
  }
});

test("старий журнал і репліки без id лишають нитку вгорі, як було", async () => {
  const thread = [BOT("q1", "перше?"), { who: "me", name: "Ви", text: "так" }];
  const old = { type: "user", text: "так", turn: "t", card: P1, pins: [{ id: "p1", n: 1, text: "заголовок" }] };
  for (const events of [[old, { type: "text", id: "m", text: "слова" }], [HEARD([]), { type: "text", id: "m", text: "слова" }]]) {
    const html = await markup(events, thread);
    inOrder(html, "перше?", ">так<", "слова");
    assert.equal(html.split("перше?").length, 2, "нитка раз");
  }
  const gone = HEARD([{ id: "gone", text: "стерте" }]);                       // прибрану репліку несе й наступний хід — вона теж раз
  assert.equal((await markup([gone, gone], thread)).split("стерте").length, 2);
});

test("мішані старі й нові ходи, чужий між репліками; картинка «Що змінилось» лишається зі своїм ходом", async () => {
  const thread = [{ who: "me", name: "Ви", text: "давнє без id" }, BOT("q1", "перше?"), { id: "o1", who: "other", name: "Анна", text: "а я проти" }, ME("a1", "так"), BOT("q2", "друге?")];
  const old = { type: "user", text: "", turn: "t0", card: P1, pins: [{ id: "p1", n: 1, text: "заголовок" }] };
  const events = [old, { type: "text", id: "m0", text: "давній хід" }, { ...HEARD([{ id: "a1", text: "так" }]), turn: PIC.turn }, { type: "text", id: "m1", text: "новий хід" }, { type: "turn", phase: "end", id: PIC.turn, results: {} },
    { type: "picture", seq: 1, task: "a", turn: PIC.turn, total: 1, pins: 1, it: "it1", page: "", before: PIC.before, after: PIC.after, box: PIC.box }];
  const html = await markup(events, thread, { state: "done", picture: PIC });
  inOrder(html, "давній хід", "давнє без id", "перше?", "а я проти", ">так<", "новий хід", PIC.before, "друге?");
});

/* ───── відкрита картка КОМАНДИ: два кола «репліка колеги → слова дизайнера» ───── */
test("картка команди: нитка колеги — один раз у своєму блоці, слова дизайнера — по одному в своїх ходах, запит останній; місцевий пін із тим самим id сюди не вплітається", async () => {
  const key = "team:p1";
  const comment = { id: "p1", author: "Колега", text: "комент", status: "open", replies: [{ id: "c1", author: "Колега", text: "репліка-один" }, { id: "c2", author: "Колега", text: "репліка-два" }] };
  const f = withCards(fake(), { cards: [{ card: key, state: "working", chat: "cc" }] });
  const c = mk(f, { key: "S|a", teamComment: () => comment, pinThread: () => [ME("x", "чужа-місцева")] });
  await c.init();
  await c.act("card-open", { key });
  const turn = (id, text) => [{ type: "turn", phase: "start", id }, { type: "user", text, turn: id, card: key, pins: [] }, { type: "text", id: `a-${id}`, text: `агент-${id}` }];
  for (const ev of [...turn("t1", "слова-перші"), { type: "turn", phase: "end", id: "t1", results: {} }, ...turn("t2", "слова-другі"), { type: "permission", request: "r9", what: "run", target: "ls", options: ["allow_once"] }]) f.emit(ev);
  const html = c.bodyHTML();
  inOrder(html, "комент", "репліка-один", "репліка-два", "слова-перші", "агент-t1", "слова-другі", "агент-t2", 'data-request="r9"');
  for (const word of ["репліка-один", "репліка-два", "слова-перші", "слова-другі"]) assert.equal(html.split(word).length, 2, word);
  assert.ok(!html.includes("чужа-місцева"));
  assert.ok(!html.includes('class="agc-work"'));
  c.dispose();
});

/* ── «Зовні»: лише перелік ── */
const listedOnly = (c) => [c.openedCard(), c.tab(), c.historyOpen()];

test("«Зовні»: вкладка «Чат» і відкрита картка закриваються, набране лишається; «Тут» вертає ту вкладку, що була", async () => {
  for (const from of ["chat", "card"]) {
    const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] });
    const c = mk(f, { key: "S|a", tab: from === "chat" ? "chat" : "cards" });
    await c.init();
    if (from === "card") await c.act("card-open", { key: P1 });
    c.setText("набране");
    await c.act("way", { value: "outside" });
    assert.deepEqual(listedOnly(c), [null, "cards", false], from);
    await c.act("way", { value: "inside" });
    assert.equal(c.tab(), from === "chat" ? "chat" : "cards", from);
    if (from === "card") { await c.act("card-open", { key: P1 }); assert.equal(c.state.text, "набране"); }
    else assert.equal(c.state.text, "набране");
    c.dispose();
  }
});

test("«Зовні» на завантаженні з набраним у «Чаті» — перелік; `way-changed` з відкритої картки чи з «↑» переліку — теж", async () => {
  const drafts = createDrafts();
  drafts.set("S|a", "набране");
  const a = mk(fake({ way: "outside" }), { key: "S|a", tab: "cards", drafts });
  await a.init();
  assert.deepEqual(listedOnly(a), [null, "cards", false]);
  await a.act("way", { value: "inside" });
  assert.deepEqual([a.tab(), a.state.text], ["chat", "набране"]);
  a.dispose();
  for (const act of [["card-say", { key: P1, text: "так" }], ["card-send", { keys: [P1] }]]) {
    const f = withCards(fake({ failOn: act[0] === "card-say" ? "cards/say" : "cards/send", failCode: "way-changed" }), SAY());
    const get = f.client.taskGet.bind(f.client);
    let way = "inside";
    f.client.taskGet = async (t, p) => { const v = await get(t, p); return p === "chats" ? { ...v, way } : v; };
    const { c } = await sayer(f);
    if (act[0] === "card-say") await c.act("card-open", { key: P1 }); else await c.act("tab", { value: "chat" });
    way = "outside";
    await c.act(...act);
    assert.deepEqual([c.way(), ...listedOnly(c)], ["outside", null, "cards", false], act[0]);
    c.dispose();
  }
});

/* ── Картка, що не відкрилась ── */
const ROW = { id: "cc", card: P1, sessionId: "s", mode: "plan", model: "opus", effort: "high", live: "closed", pending: [] };

test("`cards/chat` відмовив: помилка видна одразу тостом і не виринає потім у «Чаті»; другий клік відкриває", async () => {
  const f = withCards(fake(), { cards: [{ card: P1, state: "open", chat: "cc" }] }, ROW);
  const get = f.client.taskGet.bind(f.client);
  let down = true;
  f.client.taskGet = async (t, p) => { if (down && p.startsWith("cards/chat?")) { const e = new Error("x"); e.code = "boom"; throw e; } return get(t, p); };
  const toasts = [], painted = [];
  const c = mk(f, { key: "S|a", tab: "cards", onSendError: (code, always) => toasts.push([code, always]), onChange: (parts) => painted.push(parts) });
  await c.init();
  await c.act("card-open", { key: P1 });
  assert.deepEqual([c.openedCard(), toasts, c.state.error], [null, [["boom", true]], null]);
  down = false;
  await c.act("card-open", { key: P1 });
  assert.equal(c.openedCard(), P1);
  c.dispose();
});

test("`chat open` відмовив: помилка на екрані, картка не каже «ще не брався», «↑» несе налаштування її розмови, опит пробує ще раз", async () => {
  const f = withCards(fake({ failOn: "chat", failCode: "boom", failTimes: 2 }), { cards: [{ card: P1, state: "open", chat: "cc" }] }, ROW);
  const get = f.client.taskGet.bind(f.client);
  f.client.taskGet = async (t, p) => (p === "cards?rev=r" ? { rev: "r", same: true } : get(t, p));          // перелік не міняється: повтор іде не через нього
  let clock = 0;
  const painted = [];
  const c = mk(f, { key: "S|a", now: () => (clock += 10000), onChange: (parts) => painted.push(parts.includes("chat") ? c.bodyHTML() : "") });
  await c.init();
  await c.act("card-open", { key: P1 });
  assert.equal(c.openedCard(), P1);
  assert.match(painted.findLast(Boolean), /agc-turn--err/, "помилку намальовано, а не лише записано в стані");
  assert.match(c.bodyHTML(), /agc-turn--err|agc-err/);
  assert.doesNotMatch(c.bodyHTML(), /agc-cardempty/);
  assert.deepEqual([c.composerParts({}) !== null, c.state.chatId], [true, null]);
  await c.act("card-draft", { key: P1, text: "так" });
  await c.act("send");
  assert.deepEqual([posts(f, "cards/say")[0].mode, posts(f, "cards/say")[0].model, posts(f, "cards/say")[0].effort], ["plan", "opus", "high"]);
  await c.poll();
  assert.equal(c.state.chatId, "cc", "повтор удався");
  assert.doesNotMatch(c.bodyHTML(), /agc-turn--err/);
  c.dispose();
});

test("розмова картки, що чекає, називається карткою, а не «Без назви»", async () => {
  const f = withCards(fake(), { cards: [{ card: P1, state: "waiting", chat: "cc" }] });
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: "Заголовок зробити більшим" })) });
  await c.init();
  setLang("uk");
  c.setAsks([{ space: "S", task: "a", chat: "cc", card: P1, request: "r1", type: "permission" }]);
  assert.match(c.composerParts({}).queue + c.composerParts({}).top, /Картка «Заголовок зробити більшим» чекає на вашу відповідь/);
  c.setAsks([{ space: "S", task: "a", chat: "nameless", request: "r2", type: "permission" }]);
  assert.match(c.composerParts({}).queue + c.composerParts({}).top, /Розмова «Без назви» чекає/);
  setLang("en");
  c.dispose();
});

test("довгі слова й зайнята картка мають свій текст відмови, а набране лишається в полі", async () => {
  for (const code of ["note-too-long", "card-busy"]) {
    const lines = errorLineHTML(code);
    assert.notEqual(lines, errorLineHTML("unknown-code"), code);
    const f = withCards(fake(code === "card-busy" ? { replies: { "cards/say": { said: "note", turns: [], skipped: { [P1]: "live" } } } } : { failOn: "cards/say", failCode: code }), SAY());
    const { c, said } = await sayer(f);
    await c.act("card-say", { key: P1, text: "довгі слова" });
    assert.deepEqual([said.map((x) => x[0]), c.cardDraft(P1)], [[code], "довгі слова"]);
    c.dispose();
  }
});

/* ── Жоден запит задачі не чекає без імені ── */
const ASK = (chat, card, n = chat) => ({ space: "S", task: "a", chat, request: `r-${n}`, type: "permission", ...(card ? { card } : {}) });
const P2 = "local:p2";
async function two() {
  const view = { cards: [{ card: P1, state: "waiting", chat: "cc", n: 1 }, { card: P2, state: "waiting", chat: "dd", n: 2 }] };
  const f = withCards(fake({ chats: [{ id: "c1", title: "Моя" }, { id: "c2", title: "Інша" }] }), view);
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: id === "p2" ? "Друга картка" : "Перша картка" })) });
  await c.init();
  return { f, c };
}
const lineOf = (html) => /agc-elsewhere__t">([^<]*)<[^]*?data-chat="([^"]*)"/.exec(html)?.slice(1) ?? null;

test("відкрита картка називає запит іншої картки й розмови; свій — на екрані, тож рядка нема", async () => {
  const { c } = await two();
  setLang("uk");
  await c.act("card-open", { key: P1 });
  c.setAsks([ASK("cc", P1)]);
  assert.equal(lineOf(c.composerParts({}).queue), null);
  c.setAsks([ASK("cc", P1), ASK("dd", P2), ASK("c2")]);
  assert.deepEqual(lineOf(c.composerParts({}).queue), ["Картка «Друга картка» чекає на вашу відповідь", "dd"], "один рядок — про найдавніший");
  c.setAsks([ASK("c1")]);
  assert.deepEqual(lineOf(c.composerParts({}).queue), ["Розмова «Моя» чекає на вашу відповідь", "c1"], "розмова «Чату», з якої відкрили картку");
  setLang("en");
  c.dispose();
});

test("«Картки»: запит розмови «Чату», зокрема поточної, і картки без показаного рядка називає рядок; показаний під рядком — ні", async () => {
  const { c } = await two();
  setLang("uk");
  await c.act("tab", { value: "cards" });
  c.setAsks([ASK("cc", P1)]);
  assert.equal(c.askLine(["cc"]), "");
  assert.deepEqual(lineOf(c.askLine([])), ["Картка «Перша картка» чекає на вашу відповідь", "cc"], "рядок картки сховано пошуком");
  c.setAsks([ASK("cc", P1), ASK("c1")]);
  assert.deepEqual(lineOf(c.askLine(["cc"])), ["Розмова «Моя» чекає на вашу відповідь", "c1"]);
  await c.act("way", { value: "outside" });
  assert.equal(c.askLine([]), "", "«Зовні» рядка не має");
  setLang("en");
  c.dispose();
});

test("перелік розмов закриває чат: запит поточної розмови теж названо; зміна запитів перемальовує «Картки»", async () => {
  const painted = [];
  const { c } = await two();
  await c.act("history");
  c.setAsks([ASK("c1")]);
  assert.ok(lineOf(c.composerParts({}).queue), "поточна розмова схована переліком");
  c.dispose();
  const f = fake();
  const d = mk(f, { onChange: (p) => painted.push(p.join()) });
  await d.init();
  d.setAsks([ASK("c1")]);
  painted.length = 0;
  d.setAsks([ASK("c2"), ASK("c1")]);
  assert.ok(painted.some((p) => p.includes("head")), "перелік перемальовано");
  d.dispose();
});

test("«Відкрити» з рядка на «Картках» веде в ту розмову й ставить фокус у поле", async () => {
  const { c } = await two();
  await c.act("tab", { value: "cards" });
  c.openAsk("c1");
  await tick();
  assert.deepEqual([c.tab(), c.state.chatId, c.state.focus], ["chat", "c1", ".ds-reply__ta"]);
  c.dispose();
});

/* ── Картка, що не відкривається знову й знову ── */
async function stuck(extra = {}) {
  const env = { fail: true, opens: 0, clock: 0, row: { card: P1, state: "open", chat: "cc", n: 1 }, posts: [] };
  const f = withCards(fake(), { cards: [env.row] }, ROW);
  const get = f.client.taskGet.bind(f.client), post = f.client.taskPost.bind(f.client);
  f.client.taskGet = async (t, p) => (p.startsWith("cards?") ? { rev: String(env.clock), cards: [{ ...env.row }], pins: "a" } : get(t, p));
  f.client.taskPost = async (t, p, b) => {
    env.posts.push([p, b]);
    if (p === "chat" && b.chat === "cc") { env.opens += 1; if (env.fail) throw Object.assign(new Error(), { code: "process" }); }
    if (p === "config") await env.during?.();
    return post(t, p, b);
  };
  const c = mk(f, { key: "S|a", now: () => env.clock, ...extra });
  await c.init();
  await c.act("card-open", { key: P1 });
  const polls = async (n) => { for (let i = 0; i < n; i += 1) { env.clock += 10000; await c.poll(); } };
  return { env, c, polls };
}

test("картка, що не відкривається: три спроби й досить; рядок помилки стоїть; клік і зміна її рядка в переліку починають наново", async () => {
  const { env, c, polls } = await stuck();
  await polls(30);
  assert.equal(env.opens, 3);
  assert.match(c.bodyHTML(), /agc-turn--err/);
  await c.act("card-open", { key: P1 });
  await polls(30);
  assert.equal(env.opens, 6, "клік");
  await c.act("chat-open", { chat: "cc" });                         // тост чи рядок про запит ведуть у ту саму відкриту картку
  await polls(30);
  assert.equal(env.opens, 9, "перехід у неї ж");
  env.row.state = "returned";
  await polls(30);
  assert.equal(env.opens, 12, "рядок змінився");
  env.row.state = "open"; env.fail = false;
  await polls(3);
  assert.equal(c.state.chatId, "cc");
  c.dispose();
});

test("картка, що не відкривається: рядок працюючої картки міняється з кожним кроком — нових спроб це не дає, лише `state` чи `chat`", async () => {
  const { env, c, polls } = await stuck();
  await polls(30);
  assert.equal(env.opens, 3);
  for (let i = 0; i < 8; i += 1) { env.row.step = `крок ${i}`; env.row.at = i; await polls(4); }
  assert.equal(env.opens, 3, "кроки");
  env.row.chat = "cc2";
  await polls(30);
  assert.equal(env.opens, 6, "інша розмова");
  c.dispose();
});

test("вибір режиму й моделі, зроблений до того, як картка відкрилась, лягає в розмову після вдалого повтору", async () => {
  const { env, c, polls } = await stuck();
  await c.act("config", { config: "mode", value: "edit" });
  await c.act("config", { config: "model", value: "sonnet" });
  await c.act("config", { config: "mode", value: "default" });
  assert.equal(env.posts.filter(([p]) => p === "config").length, 0, "розмови ще нема");
  env.fail = false;
  env.during = () => { env.during = null; return c.act("config", { config: "effort", value: "low" }); };   // вибір, поки попередні ще пишуться
  await polls(1);
  env.posts.splice(env.posts.findIndex(([p, b]) => p === "config" && b.configId === "effort"), 1);
  assert.deepEqual(env.posts.filter(([p]) => p === "config").map(([, b]) => [b.chat, b.configId, b.value]), [["cc", "mode", "default"], ["cc", "model", "sonnet"]]);
  const config = c.composerParts({}).left;
  assert.match(config, /sonnet/i);
  await polls(3);
  assert.equal(env.posts.filter(([p]) => p === "config").length, 2, "раз");
  c.dispose();
});

test("запит, чия картка стоїть над острівцем, рядком не дублюється; картки нема — рядок є", async () => {
  let above = null;
  const f = withCards(fake({ chats: [{ id: "c1", title: "Моя" }] }), { cards: [] });
  const c = mk(f, { key: "S|a", onIsland: () => above });
  await c.init();
  setLang("uk");
  c.setAsks([ASK("c1")]);
  await c.act("tab", { value: "cards" });
  above = "c1";
  assert.equal(c.askLine([]), "");
  await c.act("history");
  assert.equal(c.composerParts({}).queue.includes("agc-elsewhere"), false, "і під переліком розмов");
  above = "інша";
  assert.ok(lineOf(c.composerParts({}).queue));
  await c.act("history-back");
  above = null;
  assert.equal(lineOf(c.askLine([]))?.[1], "c1");
  setLang("en");
  c.dispose();
});

test("розмова без назви називається першими словами першого повідомлення; нема й їх — «Без назви»", async () => {
  const turns = [{ id: "t1", state: "running", chat: "n1", pins: [], text: "зроби кнопку більшою, а заголовок прибери зовсім, будь ласка" }, { id: "t2", state: "queued", chat: "n1", pins: [], text: "потім" },
    { id: "t3", state: "running", chat: "n3", pins: ["p9"], text: "" }];
  const f = fake({ chats: [{ id: "c1", title: "" }], batch: { pending: [], turns } });
  const c = mk(f, { key: "S|a", pinInfo: (ids) => ids.map((id) => ({ id, n: 1, text: "слова піна" })) });
  await c.init();
  setLang("uk");
  await c.act("tab", { value: "cards" });
  const name = (chat) => { c.setAsks([ASK(chat)]); return lineOf(c.askLine([]))[0]; };
  assert.equal(name("n1"), "Розмова «зроби кнопку більшою, а заголовок прибе…» чекає на вашу відповідь");
  assert.equal(name("n3"), "Розмова «слова піна» чекає на вашу відповідь");
  assert.equal(name("n2"), "Розмова «Без назви» чекає на вашу відповідь");
  f.emit({ type: "user", text: "перше повідомлення", turn: "u1" });
  f.emit({ type: "user", text: "друге", turn: "u2" });
  assert.equal(name("c1"), "Розмова «перше повідомлення» чекає на вашу відповідь");
  setLang("en");
  c.dispose();
});

const QA = (chat, request = "q1", extra = {}) => ({ type: "ask", request, chat, message: "Що?", questions: [{ key: "q0", label: "Котрий?", multi: false, custom: true, options: [{ value: "a", label: "А" }] }], ...extra });

test("недозаповнена відповідь на питання — одна на запит, у контролері; забувається, коли запит відповіли чи забрали", async () => {
  const card = { card: "cc", chat: "c1", state: "waiting", request: QA("c1") };
  const f = withCards(fake(), { cards: [card] });
  const c = mk(f, { key: "S|a" });
  await c.init();
  await c.act("tab", { value: "cards" });
  const typed = { "q0|v|a": true, "q0|c": "своє" };
  assert.equal(c.answersOf("c1", "q1"), null);
  c.keepAnswers("c1", "q1", typed);
  assert.deepEqual(c.answersOf("c1", "q1"), typed);
  assert.equal(c.answersOf("c2", "q1"), null, "id `q1` є в кожній розмові");
  c.keepAnswers("c1", "q1", {});
  assert.equal(c.answersOf("c1", "q1"), null, "стерте — забуте");

  c.keepAnswers("c1", "q1", typed);                                  // відповіли з картки переліку
  await c.act("card-answer", { act: "ask-decline", conversation: "c1", request: "q1" });
  assert.equal(c.answersOf("c1", "q1"), null);

  const g = withCards(fake(), { cards: [{ ...card, request: QA("c1", "q2") }] });
  const d = mk(g, { key: "S|a" });
  await d.init();
  await d.act("tab", { value: "cards" });
  d.setAsks([ASK("c1", undefined, "q2")].map((a) => ({ ...a, request: "q2" })));
  d.keepAnswers("c1", "q2", typed);
  d.setAsks([]);                                                     // запит забрали
  assert.equal(d.answersOf("c1", "q2"), null);
  d.keepAnswers("c1", "q2", typed);                                  // опитування ще не бачило запиту — набране не чіпає
  d.setAsks([]);
  assert.deepEqual(d.answersOf("c1", "q2"), typed);
  c.dispose(); d.dispose();
});

test("той самий id з іншим питанням набраного не отримує", async () => {
  const view = { cards: [{ card: "cc", chat: "c1", state: "waiting", request: QA("c1") }] };
  const f = withCards(fake(), view);
  const c = mk(f, { key: "S|a" });
  await c.init();
  await c.act("tab", { value: "cards" });
  c.keepAnswers("c1", "q1", { "q0|c": "своє" });
  view.cards[0].request = QA("c1", "q1", { message: "Інше?" });
  await c.act("cards-reload");
  assert.equal(c.answersOf("c1", "q1"), null);
  c.dispose();
});

/* ── Що намальовано на кнопках, те й іде з ходом і карткою (режим, модель, зусилля) ── */
const KEYS3 = ["mode", "model", "effort"];
/** Позначені пункти меню композера — те, що кнопки показують. Чого не позначено, того й не шлемо. */
const painted = (c) => {
  const html = Object.values(c.composerParts({}) ?? {}).filter((x) => typeof x === "string").join("");
  const out = {};
  for (const tag of html.match(/<button[^>]*>/g) ?? []) {
    const key = /data-config="(\w+)"/.exec(tag)?.[1];
    if (key && /aria-checked="true"/.test(tag)) out[key] = /data-value="([^"]*)"/.exec(tag)[1];
  }
  return out;
};
const sentKeys = (body) => Object.fromEntries(KEYS3.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
const VALUES = { held: { mode: "plan", model: "haiku", effort: "low" }, pending: { mode: "auto", model: "sonnet", effort: "max" }, current: { mode: "acceptEdits", model: "opus", effort: "high" } };
const COMBOS = [];
for (const h of [0, 1]) for (const p of [0, 1]) for (const c of [0, 1]) COMBOS.push({ held: h ? VALUES.held : {}, pending: p ? VALUES.pending : {}, ...(c ? VALUES.current : { mode: null, model: null, effort: null }) });
/* Після прийнятого плану й після «План» під час ходу: вибір уже лише в `pending`. */
COMBOS.push({ held: {}, pending: { mode: "plan" }, mode: "acceptEdits", model: "opus", effort: "high" }, { held: {}, pending: { mode: "acceptEdits" }, mode: "plan", model: "opus", effort: "high" });
const PLACES3 = {
  "поле відкритої картки": async (c) => { c.setText("слово"); await c.act("send"); return "cards/say"; },
  "поле рядка": async (c) => { await c.act("card-draft", { key: "local:p1", text: "слово" }); await c.act("card-say", { key: "local:p1" }); return "cards/say"; },
  "«↑» рядка": async (c) => { await c.act("card-send", { keys: ["local:p1"] }); return "cards/send"; },
  "«Віддати всі» й «↑ N» острівця": async (c) => { await c.act("card-send", { keys: ["local:p1", "local:p2"] }); return "cards/send"; },
};
for (const [place, go] of Object.entries(PLACES3)) {
  test(`намальоване = надіслане: ${place}, усі поєднання held × pending × поточне`, async () => {
    const bad = [];
    for (const config of COMBOS) {
      const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open", chat: "cc" }, { card: "local:p2", state: "open" }] });
      const c = mk(f, { key: "S|a", newId: () => "say-00000001" });
      await c.init();
      if (place === "поле відкритої картки") await c.act("card-open", { key: "local:p1" });
      c.state.chat.config = { sessionId: "s", ...config };
      const shown = painted(c);
      const route = await go(c);
      const sent = sentKeys(posts(f, route)[0] ?? { mode: "нічого не надіслано" });
      if (JSON.stringify(sent) !== JSON.stringify(shown)) bad.push({ config, shown, sent });
      c.dispose();
    }
    assert.deepEqual(bad.slice(0, 3), [], `розбіжностей: ${bad.length}`);
  });
}

test("намальоване = надіслане: відправка з поля «Чату» (й острівця) та повтор після помилки своїх налаштувань не несуть — їх тримає розмова", async () => {
  for (const config of COMBOS) {
    const f = fake();
    const c = mk(f, { key: "S|a" });
    await c.init();
    c.state.chat.config = { sessionId: "s", ...config };
    c.setText("слово");
    await c.act("send");
    await c.act("retry", { pin: "p1" });
    assert.deepEqual(posts(f, "send").map(sentKeys), [{}, {}]);
    c.dispose();
  }
});

test("порядок held → pending → поточне написано в одному місці: `shownOf`", () => {
  const dir = new URL("../app/", import.meta.url);
  const hits = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".js")) continue;
    for (const line of readFileSync(new URL(name, dir), "utf8").split("\n")) {
      if (/\b(config|cfg)\??\.(held|pending)\b/.test(line) && !/^\s*(\/\/|\/?\*)/.test(line)) hits.push(`${name}: ${line.trim().slice(0, 60)}`);
    }
  }
  assert.deepEqual(hits.map((x) => x.split(":")[0]), ["agent-chat-model.js", "agent-chat-model.js", "agent-mode.js"], hits.join("\n"));
  assert.match(hits[2], /st\.chat\.config = \{ \.\.\.st\.chat\.config, held:/, "третє — запис, а не читання порядку");
});

test("рядок розмови з `held` (вибір чекає кінця ходу): кнопка каже «з наступного ходу», і з карткою йде саме він; булеве `held` — не те", async () => {
  for (const [held, mode] of [[{ mode: "plan" }, "plan"], [undefined, "acceptEdits"], [true, "acceptEdits"]]) {
    const row = { id: "cc", card: "local:p1", sessionId: "s", live: "closed", pending: [], mode: "acceptEdits", model: "opus", effort: "high", ...(held === undefined ? {} : { held }) };
    const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open", chat: "cc" }] }, row);
    const c = mk(f, { key: "S|a", newId: () => "say-00000001" });
    await c.init();
    await c.act("card-open", { key: "local:p1" });
    assert.equal(painted(c).mode, mode, `held=${JSON.stringify(held)}`);
    assert.equal(/· з наступного ходу|· from the next turn/.test(c.composerParts({}).left), typeof held === "object", "позначка");
    c.setText("слово");
    await c.act("send");
    assert.equal(posts(f, "cards/say")[0].mode, mode);
    c.dispose();
  }
});

test("перше читання відмовило `ambiguous-task`: панель каже саме це", async () => {
  const f = fake();
  f.client.taskGet = async () => { throw Object.assign(new Error("x"), { code: "ambiguous-task" }); };
  const c = mk(f);
  await c.init();
  assert.match(c.bodyHTML(), /exists in two spaces|є у двох просторах/);
  c.dispose();
});

test("порядок: вибір під час ходу (`held`) сильніший за `pending`; рівень, якого вибрана модель не має, ні намальований, ні не їде", async () => {
  assert.deepEqual(sentChoice({ held: { mode: "plan" }, pending: { mode: "auto" }, mode: "manual" }), { mode: "plan" });
  const models = { list: [{ value: "haiku", name: "Haiku", efforts: ["low"] }, { value: "default", name: "Типова", efforts: ["low", "max"] }] };
  assert.deepEqual(sentChoice({ model: "haiku", effort: "high" }, models), { model: "haiku" });
  assert.deepEqual(sentChoice({ effort: "max" }, models), { effort: "max" });
  assert.deepEqual(sentChoice({ effort: "high" }, models), {}, "без моделі — рівні рядка `default`");
  assert.deepEqual(sentChoice({ model: "nova", effort: "high" }, models), { model: "nova", effort: "high" }, "модель поза переліком — усі рівні");
  const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open" }] });
  const c = mk(f, { key: "S|a" });
  await c.init();
  c.state.models = models;
  c.state.chat.config = { sessionId: "s", model: "haiku", effort: "high", mode: "plan", held: {}, pending: {} };
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual([painted(c), sentKeys(posts(f, "cards/send")[0])], [{ mode: "plan", model: "haiku" }, { mode: "plan", model: "haiku" }]);
  c.dispose();
});

/* ── Картка, віддана з переліку, іде суворішим із двох режимів: підвалу й власного ── */
const ORDER = ["plan", "manual", "acceptEdits", "auto"];
const stricter = (footer, own) => (own && ORDER.indexOf(own) < ORDER.indexOf(footer) ? own : footer);
const LIST_PLACES = {
  "«↑» рядка": { keys: ["local:p1"], go: async (c, keys) => { await c.act("card-send", { keys }); return "cards/send"; } },
  "«Віддати всі» й «↑ N» острівця": { keys: ["local:p1", "local:p2", "local:p3"], go: async (c, keys) => { await c.act("card-send", { keys }); return "cards/send"; } },
  "поле рядка": { keys: ["local:p1"], go: async (c) => { await c.act("card-draft", { key: "local:p1", text: "слово" }); await c.act("card-say", { key: "local:p1" }); return "cards/say"; } },
};
for (const [place, { keys, go }] of Object.entries(LIST_PLACES)) {
  test(`з переліку суворіший режим: ${place}, власний (чи жодного) × режим підвалу — надіслане й слово в рядку`, async () => {
    const bad = [];
    for (const footer of ORDER) for (const own of [undefined, ...ORDER]) {
      const cards = [{ card: "local:p1", state: "open", chat: "cc", ...(own ? { mode: own } : {}) }, { card: "local:p2", state: "open", chat: "c2", mode: "plan" }, { card: "local:p3", state: "open" }];
      const f = withCards(fake(), { cards });
      const c = mk(f, { key: "S|a", newId: () => "say-00000001" });
      await c.init();
      c.state.chat.config = { sessionId: "s", mode: footer, held: {}, pending: {} };
      const route = await go(c, keys);
      const body = posts(f, route)[0] ?? {};
      for (const card of cards.filter((x) => keys.includes(x.card))) {
        const want = stricter(footer, card.mode), sent = body.modes?.[card.card] ?? body.mode;
        const sections = { awaiting: [], queue: [{ key: `pin:${card.card.slice(6)}`, source: "pin", id: card.card.slice(6), n: 1, state: "new" }], done: [] };
        const word = cardsModel({ sections, cards: [card], footer: c.footerMode() }).groups[0].rows[0].mode ?? null;
        if (sent !== want || word !== (want === footer ? null : want)) bad.push({ footer, card: card.card, own: card.mode, sent, word, want });
      }
      c.dispose();
    }
    assert.deepEqual(bad.slice(0, 4), [], `розбіжностей: ${bad.length}`);
  });
}

test("з переліку суворіший режим: власний режим картки читається свіжим у мить натиску, а режим підвалу — той, що був на кнопці", async () => {
  const view = { cards: [{ card: "local:p1", state: "open", chat: "cc", mode: "acceptEdits" }] };
  const f = withCards(fake(), view);
  const c = mk(f, { key: "S|a" });
  await c.init();
  c.state.chat.config = { sessionId: "s", mode: "acceptEdits", held: {}, pending: {} };
  view.cards = [{ card: "local:p1", state: "open", chat: "cc", mode: "plan" }]; view.rev = "r2";   // щойно вибрано в картці, перелік вікна ще старий
  await c.act("card-send", { keys: ["local:p1"] });
  assert.equal(posts(f, "cards/send")[0].modes?.["local:p1"], "plan");
  c.dispose();
});

/* ── Вибране на картці, в якої ще нема розмови, живе в контролері за ключем картки ── */
const fresh = async ({ footer = "acceptEdits", defaults = "acceptEdits" } = {}) => {
  const view = { defaults: { mode: defaults }, cards: [{ card: "local:p1", state: "open", chat: null }] };
  const f = withCards(fake(), view, null);
  view.row = null;
  const get = f.client.taskGet;
  f.client.taskGet = async (task, route) => (route.startsWith("cards?") ? { ...(await get(task, route)), defaults: view.defaults } : get(task, route));
  const c = mk(f, { key: "S|a", newId: () => "say-00000001" });
  await c.init();
  c.state.chat.config = { sessionId: "s", mode: footer, held: {}, pending: {} };
  const button = () => c.composerHTML({}).match(/data-agm-mode="([^"]*)"/)?.[1];
  const sent = async () => { await c.act("card-send", { keys: ["local:p1"] }); const b = posts(f, "cards/send").at(-1); return b.modes?.["local:p1"] ?? b.mode; };
  const word = () => cardsModel({ sections: { awaiting: [], queue: [{ key: "pin:p1", source: "pin", id: "p1", n: 1, state: "new" }], done: [] }, cards: c.cards().cards, footer: c.footerMode() }).groups[0].rows[0].mode ?? null;
  const listNow = (cards) => { view.cards = cards; view.rev = `r${Math.random()}`; return c.act("cards-reload"); };
  return { c, f, button, sent, word, listNow };
};

test("картка без розмови: вибраний «План» переживає «назад» — його несуть «↑», слово в рядку й повторне відкриття; віддана — забирає з собою", async () => {
  const { c, button, sent, word } = await fresh();
  await c.act("card-open", { key: "local:p1" });
  await c.act("config", { config: "mode", value: "plan" });
  await c.act("card-close");
  assert.equal(word(), "plan", "рядок каже режим картки");
  await c.act("card-open", { key: "local:p1" });
  assert.equal(button(), "plan", "повторно відкрита картка");
  await c.act("card-close");
  assert.equal(await sent(), "plan");
  assert.equal(word(), null, "вибір пішов із карткою: далі його тримає розмова");
  c.dispose();
});

test("картка без розмови: вибране забувається, коли коментар закрили чи видалили", async () => {
  for (const after of [[], [{ card: "local:p1", state: "done", chat: null }]]) {
    const { c, word, listNow } = await fresh();
    await c.act("card-open", { key: "local:p1" });
    await c.act("config", { config: "mode", value: "plan" });
    await c.act("card-close");
    await listNow(after);
    await listNow([{ card: "local:p1", state: "open", chat: null }]);
    assert.equal(word(), null, JSON.stringify(after));
    c.dispose();
  }
});

test("картка без розмови й без свого вибору показує й шле значення підвалу — те саме, що «↑» на рядку", async () => {
  const { c, f, button, sent } = await fresh({ footer: "plan", defaults: "acceptEdits" });
  await c.act("card-open", { key: "local:p1" });
  assert.equal(button(), "plan");
  c.setText("зроби");
  await c.act("send");
  assert.equal(posts(f, "cards/say").at(-1).mode, "plan");
  await c.act("card-close");
  c.state.chat.config = { sessionId: "s", mode: "plan", held: {}, pending: {} };   // розмова «Чату» знову на екрані: у справжнього вікна це подія її потоку
  assert.equal(await sent(), "plan");
  c.dispose();
});

test("віддача з переліку завжди несе `modes` (хай порожній), з відкритої картки — ніколи", async () => {
  const f = withCards(fake(), { cards: [{ card: "local:p1", state: "open", chat: "cc" }] });
  const c = mk(f, { key: "S|a", newId: () => "say-00000001" });
  await c.init();
  c.state.chat.config = { sessionId: "s", mode: "acceptEdits", held: {}, pending: {} };
  await c.act("card-send", { keys: ["local:p1"] });
  assert.deepEqual(posts(f, "cards/send").at(-1).modes, {});
  await c.act("card-draft", { key: "local:p1", text: "слово" });
  await c.act("card-say", { key: "local:p1" });
  assert.deepEqual(posts(f, "cards/say").at(-1).modes, {});
  await c.act("card-open", { key: "local:p1" });
  c.setText("з картки");
  await c.act("send");
  assert.equal("modes" in posts(f, "cards/say").at(-1), false);
  c.dispose();
});

test("урвана чи знята з причиною картка: «↑» відкритої картки жива й з порожнім полем і віддає без `modes`; відкрита без причини — ні", async () => {
  for (const [card, again] of [[{ state: "returned", reason: "limit" }, true], [{ state: "returned" }, true], [{ state: "open", reason: "auth" }, true], [{ state: "open", unsent: "ще" }, true],
    [{ state: "open" }, false], [{ state: "waiting", on: "reply" }, false], [{ state: "working" }, false]]) {
    const f = withCards(fake(), { cards: [{ card: "local:p1", chat: "cc", ...card }] });
    const c = mk(f, { key: "S|a" });
    await c.init();
    await c.act("card-open", { key: "local:p1" });
    assert.equal(c.canSendNow(), again, JSON.stringify(card));
    assert.equal(/data-agm-act="send"[^>]*disabled|disabled[^>]*data-agm-act="send"/.test(c.composerHTML()), !again, JSON.stringify(card));
    await c.act("send");
    assert.deepEqual(posts(f, "cards/send").map((b) => [b.cards, "modes" in b]), again ? [[["local:p1"], false]] : [], JSON.stringify(card));
    assert.equal(posts(f, "cards/say").length, 0);
    c.dispose();
  }
});

test("вибране картки без розмови поступається, щойно сервер показує для неї інший режим", async () => {
  const { c, word, listNow } = await fresh();
  await c.act("card-open", { key: "local:p1" });
  await c.act("config", { config: "mode", value: "plan" });
  await c.act("card-close");
  await listNow([{ card: "local:p1", state: "open", chat: "other", mode: "manual" }]);
  c.state.chat.config = { sessionId: "s", mode: "acceptEdits", held: {}, pending: {} };
  assert.equal(word(), "manual");
  c.dispose();
});

/* ── `cards-unreadable` і `cards-unwritable` приходять і від нової розмови, відправки та налаштування: скрізь свій текст, набране лишається ── */
for (const code of ["cards-unreadable", "cards-unwritable"]) {
  const said = errorText(code);
  const shown = (c) => [c.bodyHTML(), c.composerHTML({})].join("").includes(said);
  test(`${code}: поле «Чату» (наявна й нова розмова), меню режиму, поле картки й поле рядка, «↑» переліку`, async () => {
    assert.notEqual(said, errorText("щось-нове"), "власний текст");
    for (const [name, f, chats] of [["відправка", fake({ failOn: "send", failCode: code }), "c1"], ["нова розмова", fake({ failOn: "chat", failCode: code, current: "" }), ""]]) {
      const toasts = [], c = mk(f, { key: `S|${name}`, onSendError: (x) => toasts.push(x) });
      await c.init();
      c.setText("мої слова");
      await c.act("send");
      assert.deepEqual([c.state.text, shown(c)], ["мої слова", true], `${name} ${chats}`);
      c.dispose();
    }
    const conf = mk(fake({ failOn: "config", failCode: code }), { key: "S|conf" });
    await conf.init();
    conf.setText("набране");
    await conf.act("config", { config: "mode", value: "plan" });
    assert.deepEqual([conf.state.text, shown(conf)], ["набране", true], "меню режиму");
    conf.dispose();
    const toasts = [], f = withCards(fake({ failOn: "cards/say", failCode: code }), { cards: [{ card: "local:p1", state: "open", chat: "cc" }] });
    const c = mk(f, { key: "S|card", onSendError: (x) => toasts.push(x), newId: () => "say-00000001" });
    await c.init();
    await c.act("card-draft", { key: "local:p1", text: "у рядку" });
    await c.act("card-say", { key: "local:p1" });
    assert.deepEqual([c.cardDraft("local:p1"), toasts.splice(0)], ["у рядку", [code]], "поле рядка");
    await c.act("card-open", { key: "local:p1" });
    c.setText("у картці");
    await c.act("send");
    assert.deepEqual([c.state.text, toasts.splice(0)], ["у картці", [code]], "поле картки");
    c.dispose();
    const list = withCards(fake({ failOn: "cards/send", failCode: code }), { cards: [{ card: "local:p1", state: "open", chat: null }] });
    const l = mk(list, { key: "S|list", onSendError: (x) => toasts.push(x) });
    await l.init();
    await l.act("card-send", { keys: ["local:p1"] });
    assert.deepEqual(toasts, [code], "«↑» переліку");
    l.dispose();
  });
}

/* ── Дві вкладки: вибране на картці без розмови пишеться в розмову, лише коли її почало це вікно ── */
for (const [mine, theirs] of [["auto", "plan"], ["plan", "acceptEdits"]]) {
  for (const seenFirst of ["перелік", "лише рядок розмови"]) {
    test(`дві вкладки: тут вибрано «${mine}», інша віддала картку з «${theirs}» (спершу видно ${seenFirst}) — у її розмову нічого не пишеться`, async () => {
      let at = 0;
      const view = { defaults: { mode: "acceptEdits" }, cards: [{ card: "local:p1", state: "open", chat: null }] };
      const f = withCards(fake(), view, null);
      view.row = null;
      const get = f.client.taskGet;
      const row = { id: "k1", card: "local:p1", mode: theirs, live: "closed", pending: [] };
      f.client.taskGet = async (task, route) => (route.startsWith("cards?") ? { ...(await get(task, route)), defaults: view.defaults }
        : route.startsWith("cards/chat?") ? { chat: view.row === null ? null : row } : get(task, route));
      const c = mk(f, { key: "S|a", now: () => at });
      await c.init();
      await c.act("card-open", { key: "local:p1" });
      await c.act("config", { config: "mode", value: mine });
      view.row = row;
      view.cards = [{ card: "local:p1", state: "open", chat: "k1", ...(seenFirst === "перелік" ? { mode: theirs } : {}) }];
      view.rev = "r2";
      for (let i = 0; i < 2; i += 1) { at += 5000; await c.poll(); }
      assert.deepEqual(posts(f, "config"), [], "чужа розмова тримає свій режим");
      assert.equal(c.composerHTML({}).match(/data-agm-mode="([^"]*)"/)?.[1], theirs, "кнопка відкритої картки показує його");
      assert.notEqual(c.cards().cards[0].mode, mine, "і в переліку старий вибір не лишився");
      c.dispose();
    });
  }
}

/* ── Відповіді приходять пізно й у будь-якому порядку: кнопка картки не називає чужого режиму, а слова чекають на її власний ── */
const HELD = ["chats", "cards", "cards/chat"];
const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x) => orders(list.filter((y) => y !== x)).map((rest) => [x, ...rest])));
/** Сервер, чиї відповіді на читання стоять, доки тест їх не пустить (`release(name)`; `fail` — відмовою). `hold` вмикає затримку. */
function slow(view, row) {
  const f = withCards(fake(), view, row);
  const get = f.client.taskGet.bind(f.client), held = [];
  let on = false;
  f.client.taskGet = (task, route) => {
    const name = route.startsWith("cards/chat?") ? "cards/chat" : route.startsWith("cards?") ? "cards" : route;
    if (!on || !HELD.includes(name)) return get(task, route);
    return new Promise((res, rej) => held.push({ name, go: (fail) => (fail ? rej(Object.assign(new Error("x"), { code: fail })) : res(get(task, route))) }));
  };
  const release = async (name, fail) => { for (const h of held.splice(0).filter((h) => h.name === name ? (h.go(fail), false) : true)) held.push(h); await tick(); await tick(); };
  /** Пускає відповіді по колу в порядку `order` (`fail` — відмовою), доки дію не доведено; `note` — після кожної. */
  const drive = async (work, order = HELD, { fail = {}, note = () => {} } = {}) => {
    let done = false;
    const over = work.finally(() => { done = true; });
    for (let i = 0; i < 40 && !done; i += 1) { for (const name of order) { await release(name, fail[name]); note(); } await tick(); }
    assert.ok(done, `дія не скінчилась, чекає: ${held.map((h) => h.name)}`);
    return over;
  };
  return { f, hold: () => { on = true; }, release, drive, held: () => held.map((h) => h.name) };
}
const shownMode = (c) => c.composerHTML({}).match(/data-agm-mode="([^"]*)"/)?.[1];
const BOTH = [["acceptEdits", "plan"], ["plan", "acceptEdits"]];   // [свій режим картки, підвал]

test("картка з розмовою: у кожному порядку відповідей після перезавантаження кнопка або мовчить, або називає її власний режим, і «↑» шле його", async () => {
  for (const [own, footer] of BOTH) for (const order of orders(HELD)) {
    const row = { id: "cc", card: "local:p1", sessionId: "s", mode: own, live: "closed", pending: [] };
    const s = slow({ cards: [{ card: "local:p1", state: "open", chat: "cc", mode: own }], defaults: { mode: footer } }, row);
    const c = mk(s.f, { key: "S|a", newId: () => "say-00000001" });
    await c.init();
    c.state.chat.config = { sessionId: "s", mode: footer, held: {}, pending: {} };
    s.hold();
    const seen = [], note = () => { if (c.openedCard() && shownMode(c)) seen.push(shownMode(c)); };
    const opening = c.act("card-open", { key: "local:p1" });
    await s.drive(opening, order, { note }); note();
    assert.deepEqual([...new Set(seen)], [own], `${own} / ${footer}: ${order}`);
    c.setText("слово"); await s.drive(c.act("send"), order);
    assert.equal(posts(s.f, "cards/say").at(-1)?.mode, own, `${own} / ${footer}: ${order}`);
    c.dispose();
  }
});

test("розмову картки почали звідси, а її рядок ще в дорозі: кнопка каже віддане, а не підвал; наступні слова чекають рядка й ідуть із ним; не прийшов — нічого не йде", async () => {
  for (const [own, footer] of BOTH) for (const fail of [null, "busy"]) {
    const view = { cards: [{ card: "local:p1", state: "open", chat: null }], defaults: { mode: footer } };
    const s = slow(view, null);
    let n = 0;
    const errors = [];
    const c = mk(s.f, { key: "S|a", newId: () => `say-0000000${++n}`, onSendError: (code) => errors.push(code) });
    await c.init();
    c.state.chat.config = { sessionId: "s", mode: footer, held: {}, pending: {} };
    await c.act("card-open", { key: "local:p1" });
    await c.act("config", { config: "mode", value: own });
    assert.equal(shownMode(c), own);
    s.hold();
    view.row = { id: "cc", card: "local:p1", sessionId: "s", mode: own, live: "closed", pending: [] };
    c.setText("перші");
    const first = c.act("send");
    for (let i = 0; i < 6; i += 1) { await s.release("chats"); await s.release("cards"); await tick(); }
    assert.equal(posts(s.f, "cards/say").at(-1).mode, own);
    assert.ok(s.held().includes("cards/chat"), "рядок ще не прийшов");
    assert.equal(shownMode(c), own, `${own} / ${footer}: кнопка не вертається до підвалу`);
    await s.drive(first, HELD, { fail: { "cards/chat": "busy" } });      // перше читання рядка не вдалось
    assert.equal(shownMode(c), own, "і після невдалого читання");
    c.setText("другі");
    const second = c.act("send");
    await tick(); await tick();
    assert.equal(posts(s.f, "cards/say").length, 1, "чекаємо відповіді");
    assert.equal(c.state.text, "другі");
    await s.drive(second, HELD, { fail: { "cards/chat": fail } });
    if (fail) { assert.equal(posts(s.f, "cards/say").length, 1, "нічого не пішло"); assert.equal(c.state.text, "другі"); assert.ok(errors.includes("busy")); }
    else assert.equal(posts(s.f, "cards/say").at(-1).mode, own, `${own} / ${footer}`);
    c.dispose();
  }
});

test("розмова картки є за переліком, а рядка нема: кнопка каже лише режим із переліку (чи нічого), слова не йдуть із підвалом", async () => {
  for (const [own, footer] of BOTH) {
    const s = slow({ cards: [{ card: "local:p1", state: "open", chat: "cc", mode: own }], defaults: { mode: footer } }, null);
    const errors = [];
    const c = mk(s.f, { key: "S|a", onSendError: (code) => errors.push(code) });
    await c.init();
    c.state.chat.config = { sessionId: "s", mode: footer, held: {}, pending: {} };
    await c.act("card-open", { key: "local:p1" });
    assert.equal(shownMode(c), own);
    c.setText("слово"); await c.act("send");
    assert.equal(posts(s.f, "cards/say").length, 0);
    assert.deepEqual([c.state.text, errors.at(-1)], ["слово", "no-chat"]);
    c.dispose();
  }
});
