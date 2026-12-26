/* Інша розмова тієї ж задачі (C1): її запит і її хід у черзі видно з розмови, що на екрані, і до них одна кнопка. */
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { composerParts, queueRowHTML } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";
import { islandAgentModel } from "../app/island-agent.js";

setLang("uk");
const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const row = (id, title) => ({ id, title, preview: "", updatedAt: 1, sessionId: "s", busy: null, pending: [] });
const ask = (chat, more = {}) => ({ space: "S", task: "a", chat, request: "r1", type: "permission", title: "x", ...more });

function fake({ turns = [] } = {}) {
  const calls = [], bodies = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [row("c1", "Перша"), row("c2", "Друга <b>")], current: "c1", way: "inside" } : { pending: [], turns }),
    taskPost: async (_t, p, b) => { calls.push([p, b.action || "", b.chat || ""]); bodies.push([p, b]); return {}; },
    stream: () => () => {},
  };
  return { client, calls, bodies };
}
const boot = async (f) => { const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} }); await c.init(); return c; };
const queueOf = (c) => c.composerParts({}).queue;

test("запит іншої розмови тієї ж задачі названо над композером, і кнопка відкриває саме її", async () => {
  const f = fake();
  const c = await boot(f);
  assert.equal(queueOf(c), "");
  c.setAsks([ask("c2")]);
  const h = queueOf(c);
  assert.match(h, /Друга &lt;b&gt;/);
  assert.doesNotMatch(h, /<b>/);
  assert.match(h, /role="status"/);
  assert.match(h, /data-agm-act="chat-open" data-chat="c2"/);
  await c.act("chat-open", { chat: "c2" });
  assert.equal(c.state.chatId, "c2");
  assert.equal(queueOf(c), "", "вона вже на екрані: картка в чаті");
});

test("свій запит, чужа задача й чужий простір банера не дають", async () => {
  const c = await boot(fake());
  c.setAsks([ask("c1"), ask("c2", { task: "other" }), ask("c2", { space: "other" })]);
  assert.equal(queueOf(c), "");
});

test("розмова, якої вже нема в переліку, однаково відкривається з банера", async () => {
  const c = await boot(fake());
  c.setAsks([ask("c9")]);
  assert.match(queueOf(c), /data-chat="c9"/);
});

test("довга назва обрізається за кодовими точками", async () => {
  const f = fake();
  f.client.taskGet = async (_t, p) => (p === "chats" ? { chats: [row("c1", "a"), row("c2", "x".repeat(38) + "😀😀😀")], current: "c1", way: "inside" } : { pending: [], turns: [] });
  const c = await boot(f);
  c.setAsks([ask("c2")]);
  assert.ok(queueOf(c).includes("x".repeat(38) + "😀…"));
});

const turn = (chat, id, more = {}) => ({ id, state: "queued", reason: "task", chat, pins: [], text: id, waitingFor: null, ...more });

test("рядок черги й його × — про хід розмови на екрані; решту пораховано", async () => {
  const f = fake({ turns: [turn("c1", "mine", { command: "compact" }), turn("c2", "theirs", { command: "context" })] });
  const c = await boot(f);
  const h = queueOf(c);
  assert.match(h, /agc-q-row__t">mine</);
  assert.doesNotMatch(h, /theirs/);
  assert.match(h, />Чекають в інших розмовах: 1</);
  await c.act("queue-cancel");
  assert.deepEqual(f.bodies.find((x) => x[0] === "queue")[1], { cancel: true, chat: "c1" });
  const d = await boot(fake({ turns: [turn("c2", "theirs")] }));
  assert.match(queueOf(d), />Чекають в інших розмовах: 1</);
  assert.doesNotMatch(queueOf(d), /queue-cancel|theirs/, "чужий хід звідси не знімається: до нього ведуть через його розмову");
  assert.doesNotMatch(queueRowHTML(turn("c1", "t9")), /agc-queue__more/);
});

test("черга цієї розмови й інших: один рядок з обома числами, а не два схожі; підказка — лише про свої повідомлення", async () => {
  const mine = [turn("c1", "перше"), turn("c1", "друге")];
  const only = queueOf(await boot(fake({ turns: mine })));
  assert.match(only, /<span class="agc-queue__more" data-tip="перше">ще 1</, "без інших розмов — як було");
  const both = queueOf(await boot(fake({ turns: [turn("c2", "чуже"), ...mine] })));
  assert.match(both, /<div class="agc-queue__more" data-tip="перше">Чекають: ще 1 у цій розмові, 1 в інших</);
  assert.equal(both.split("agc-queue__more").length, 2, "рахунок один");
  assert.doesNotMatch(both, /чуже/);
  setLang("en");
  assert.match(queueOf(await boot(fake({ turns: [turn("c2", "чуже"), ...mine] }))), />Waiting: 1 more in this conversation, 1 in others</);
  setLang("uk");
});

test("новий запит іншої розмови одразу перемальовує композер і кільце уваги", async () => {
  const parts = [];
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, onChange: (p) => parts.push(...p) });
  await c.init();
  parts.length = 0;
  c.setAsks([ask("c2")]);
  assert.ok(parts.includes("composer"));
  assert.deepEqual(c.asking(), { chat: "c2", here: false });
  parts.length = 0;
  c.setAsks([ask("c2")]);
  assert.deepEqual(parts, [], "той самий перелік нічого не малює");
  c.setAsks([]);
  assert.ok(parts.includes("composer"));
  assert.equal(c.asking(), null);
});

test("запит розмови на екрані теж називається: пілюля каже «Чекає» і про нього", async () => {
  const f = fake();
  let push = null;
  f.client.stream = (_t, _c, cb) => { push = cb; return () => {}; };
  const c = await boot(f);
  await new Promise((r) => setImmediate(r));
  push({ type: "permission", request: "r9", title: "x", options: [] });
  assert.deepEqual(c.asking(), { chat: "c1", here: true });
});

/* Функції оболонки з `app.js` виконуємо із заглушками на все, чого вони не визначають самі. */
const fnSrc = (head) => { const i = app.indexOf(head); assert.ok(i >= 0, head); return app.slice(i, app.indexOf("\n}\n", i) + 3); };
function shell(head, name, given) {
  const stubs = new Proxy(given, { has: (t, k) => typeof k === "string" && k !== "__src" && (k in t || !(k in globalThis)), get: (t, k) => (k in t ? t[k] : () => undefined) });
  return new Function("__scope", `with (__scope) { ${fnSrc(head)}\nreturn ${name}; }`)(stubs);
}

test("пілюля: запит БУДЬ-ЯКОЇ розмови задачі на екрані — «Чекає» з бурштиновою крапкою, без сигналу хуків", () => {
  const paint = (asking, show = false) => {
    let got = null;
    shell("function paintIslandAgent()", "paintIslandAgent", {
      islandReady: true, composerPick: null, agm: { asking: () => asking, state: { loaded: true }, way: () => "inside" }, agentSummary: () => ({ awaiting: 0, markState: "idle", redDot: false }),
      paintIslandCards: () => ({ show }), islandStateOf: () => "idle", agmAllowed: () => true, outsideModel: () => ({ count: 0 }), freshRecent: () => [], recentPages: new Set(), recentCtx: "", islandSnap: null,
      islandAgentModel, t: (k) => k, performance: { now: () => 1e9 }, islandBoot: 0, INTRO_MS: 1, agentPlaceNow: () => "panel", islandAgentKey: "", updateIsland: (_el, m) => { got = m; }, flattenPages: () => [], doneSnapshot: () => null,
    })();
    return [got.state, got.wait];
  };
  assert.deepEqual(paint(null), ["idle", false]);
  assert.deepEqual(paint({ chat: "c2", here: false }), ["waiting", true]);
  assert.deepEqual(paint({ chat: "c1", here: true }), ["waiting", true]);
});

test("пілюля: клік відкриває розмову, що чекає; коли вона вже на екрані — пілюля працює як раніше", () => {
  const click = (asking, open, island = false, revealed = false) => {
    const did = [];
    const i = app.indexOf("\n  agent: () => {");
    const body = app.slice(app.indexOf("() =>", i), app.indexOf("\n", i + 1)).replace(/,\s*(\/\/.*)?$/, "");
    const scope = { capLock: { held: () => false }, agmRevealWaiting: () => revealed, agmGoWaiting: () => false, agm: { asking: () => asking, openChat: (id) => did.push(["chat", id]) }, agentAt: () => (island ? "island" : open ? "panel" : null), toggleAgent: () => did.push(["toggle"]) };
    new Function(...Object.keys(scope), `return ${body}`)(...Object.values(scope))();
    return did;
  };
  assert.deepEqual(click(null, true), [["toggle"]]);
  assert.deepEqual(click({ chat: "c1", here: true }, true), [["toggle"]]);
  assert.deepEqual(click({ chat: "c2", here: false }, true), [["toggle"]], "відкриту панель клік закриває й розмову під набраним не міняє");
  assert.deepEqual(click({ chat: "c2", here: false }, false, true), [["toggle"]], "композер над острівцем — так само");
  assert.deepEqual(click({ chat: "c2", here: false }, false), [["chat", "c2"], ["toggle"]]);
  assert.deepEqual(click({ chat: "c2", here: false }, true, false, true), [], "картку, що чекає, ховали пошук чи скоуп: клік веде до неї й панель не закриває");
});

test("опит запитів перемальовує пілюлю сам, а не чекає на інший сигнал", async () => {
  const did = [];
  await shell("async function pollAgentAsks()", "pollAgentAsks", {
    spacesResp: null, spaceNow: () => ({ id: "S" }), agmUiStale: false, agmAsksSeq: 0, agmClient: { machineGet: async () => ({ asks: [] }) },
    agm: { setAsks: () => did.push("asks") }, paintIslandAgent: () => did.push("pill"), asksByTask: () => ({ total: 0 }), agmAsksTotal: 0, document: { visibilityState: "hidden" },
  })();
  assert.deepEqual(did, ["asks", "pill"]);
});

test("«Відкрити» з тоста перемикає на задачу, що питає, і несе її розмову", () => {
  for (const key of ["S|a", "S|other"]) {
    const did = [];
    const scope = { agm: { key, openChat: (c) => did.push(["chat", c]) }, spaceNow: () => ({ id: "S" }), agmWant: null, BAR_ACTIONS: { tab: (x) => did.push(["tab", x]) } };
    shell("function agmGoToAsk(", "agmGoToAsk", scope)("a", "c2");
    assert.deepEqual(did, key === "S|a" ? [["chat", "c2"], ["tab", "a"]] : [["tab", "a"]]);
    if (key !== "S|a") assert.deepEqual(scope.agmWant, { key: "S|a", chat: "c2" });
  }
});

test("«Відкрити» з тоста й клік пілюлі показують вкладку «Чат»", async () => {
  const c = await boot(fake());
  await c.act("tab", { value: "open" });
  c.openChat("c2");
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([c.tab(), c.state.chatId], ["chat", "c2"]);
});

test("«Відкрити» з тоста чекає на перше читання й відкриває названу розмову", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} });
  c.openChat("c2");
  await c.init();
  await new Promise((r) => setImmediate(r));
  assert.equal(c.state.chatId, "c2");
  const n = f.calls.length;
  c.openChat("c2");
  assert.equal(f.calls.length, n);
});

test("оболонка: опит запитів віддає їх контролеру, тост веде в розмову, що питає", () => {
  assert.match(app, /agm\?\.setAsks\(asks\);/);
  assert.match(app, /const want = plan\?\.go \? out\.fresh\.find\(\(a\) => a\.space === sp && a\.task === plan\.go\)\?\.chat : null;/);
  assert.match(app, /\(\) => agmGoToAsk\(plan\.go, want\), ASK_TOAST_MS\)/);
  assert.match(app, /if \(agmWant && agmWant\.key === key\) \{ agm\.openChat\(agmWant\.chat\); agmWant = null; \}/);
});

test("× рядка черги, якого вже нема, не знімає хід чужої розмови", async () => {
  let turns = [turn("c2", "theirs"), turn("c1", "mine")];
  const f = fake();
  const get = f.client.taskGet;
  f.client.taskGet = async (t, p) => (p === "chats" ? get(t, p) : { pending: [], turns });
  let clock = 0;
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, now: () => (clock += 10000) });
  await c.init();
  turns = [turns[0]];                       // мій хід щойно вийшов із черги, а × ще на екрані
  await c.poll();
  await c.act("queue-cancel");
  assert.deepEqual(f.bodies.filter((x) => x[0] === "queue"), []);
});

/* Клас вад: вкладку, перелік чи розмову змінили, а чат і композер лишились намальованими по-старому (картка ніде). Кожна така дія контролера мусить
   намалювати обидва ВЖЕ після зміни, а коли змінилась вкладка чи перелік — і шапку (сегмент і кнопка історії живуть у ній). `menu-open` поза списком: перше відкриття меню створює порожню розмову й навмисно нічого не малює (перемальовка закрила б меню). */
const tick = () => new Promise((r) => setImmediate(r));
async function watched({ failSend = null, create = createAgentMode } = {}) {
  let cb = null, release = null, hold = false, c = null;
  const rows = [row("c1", "Перша"), row("c2", "Друга"), row("c3", "Третя")];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async (_p, b) => ({ way: b.way }),
    taskGet: async (_t, p) => (p === "chats" ? { chats: rows.map((x) => ({ ...x })), current: "c1", way: "inside" } : { pending: ["p1"], turns: [] }),
    taskPost: async (_t, p, b) => {
      if (p === "send" && hold) await new Promise((r) => { release = r; });
      if (p === "send" && failSend) { const e = new Error("x"); e.code = failSend; throw e; }
      if (p === "chat" && b.action === "new") return { chat: row("c4", "") };
      if (p === "chat" && b.action === "delete") rows.splice(rows.findIndex((x) => x.id === b.chat), 1);
      return {};
    },
    stream: (_t, _c, f) => { cb = f; return () => {}; },
  };
  const seen = {};
  const state = () => JSON.stringify([c.tab(), c.historyOpen(), c.state.chatId]);
  c = create({ tab: "chat", client, task: "a", space: "S", sleep: async () => {}, onChange: (parts) => { if (c) for (const p of parts) seen[p] = state(); } });
  await c.init(); c.setShown(true); await tick();
  const painted = async (name, fn) => {
    const before = state();
    const done = fn();
    if (!hold) await done;
    await tick();
    assert.notEqual(state(), before, `${name}: дія нічого не змінила, перевіряти нема чого`);
    const [tab0, list0] = JSON.parse(before), [tab1, list1] = JSON.parse(state());
    const parts = tab0 !== tab1 || list0 !== list1 ? ["head", "chat", "composer"] : ["chat", "composer"];
    for (const part of parts) assert.equal(seen[part], state(), `${name}: ${part}`);
  };
  return { c, painted, emit: (ev) => cb(ev), holdSend: () => { hold = true; }, release: () => release() };
}

test("кожна дія, що міняє вкладку, перелік чи розмову, малює чат і композер уже після зміни", async () => {
  const w = await watched();
  const { c, painted } = w;
  const act = (name, data) => painted(`${name} ${JSON.stringify(data || {})}`, () => c.act(name, data));
  const toast = (id, why) => painted(`openChat ${why}`, () => c.openChat(id));
  await act("tab", { value: "cards" });
  await toast("c1", "та сама розмова з вкладки «Картки»");
  await act("history");
  await toast("c1", "та сама розмова з відкритого переліку");
  await act("history");
  await act("tab", { value: "cards" });
  await act("tab", { value: "chat" });
  await act("history");
  await act("history");
  await act("history");
  await act("history-back");
  await act("history");
  await act("chat-open", { chat: "c2" });
  await act("tab", { value: "cards" });
  await toast("c1", "інша розмова з вкладки «Картки»");
  await act("history");
  await act("chat-new");
  await act("history");
  await act("send");
  await act("history");
  await act("way", { value: "outside" });
  await c.act("tab", { value: "chat" });
  await act("way", { value: "inside" });
  await act("history");
  await act("chat-open", { chat: "c3" });
  await act("history");
  await c.act("hist-del", { chat: "c3" });
  await act("hist-del-yes", { chat: "c3" });
  await act("chat-open", { chat: "c2" });
  await act("chat-delete");
  await act("chat-open", { chat: "c1" });
  await act("chat-open", { chat: "c2" });
  await painted("closed: deleted", async () => { w.emit({ type: "closed", reason: "deleted" }); await tick(); });
  w.holdSend();
  c.setText("go");
  const sending = c.act("send");
  await tick();                                                   // відправка з порожньої панелі спершу заводить розмову (вона порожня, малювати в ній нема чого)
  await act("tab", { value: "cards" });
  await toast("c3", "відправка в дорозі: розмову не міняють, вкладка стає «Чат»");
  w.release(); await sending;
});

/* Клас закритий у коді, а не переліком дій: у копію контролера додається дія, яка міняє вкладку й нічого не малює, — екран однаково має встигнути за станом. */
test("нова дія, що міняє вкладку й сама нічого не малює: шапка, чат і композер однаково намальовані", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agm-probe-"));
  t.after(() => rmSync(dir, { recursive: true }));
  cpSync(fileURLToPath(new URL("../app/", import.meta.url)), dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  const file = join(dir, "agent-mode.js"), at = '      if (name === "tab") {', parts = readFileSync(file, "utf8").split(at);
  assert.equal(parts.length, 2, "куди додати дію-пробу");
  writeFileSync(file, parts.join(`      if (name === "probe") { st.tab = "cards"; return; }\n${at}`));
  const copy = await import(pathToFileURL(file).href);
  const w = await watched({ create: copy.createAgentMode });
  await w.painted("probe", () => w.c.act("probe"));
});

test("перше відкриття меню створює розмову й нічого не малює: перемальовка закрила б меню", async () => {
  const f = fake();
  const get = f.client.taskGet, post = f.client.taskPost;
  f.client.taskGet = async (t, p) => (p === "chats" ? { chats: [], current: null, way: "inside" } : get(t, p));
  f.client.taskPost = async (t, p, b) => (p === "chat" ? { chat: row("c9", "") } : post(t, p, b));
  const painted = [];
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, onChange: (parts) => painted.push(...parts) });
  await c.init(); await tick();
  painted.length = 0;
  await c.act("menu-open");
  assert.equal(c.state.chatId, "c9");
  assert.deepEqual(painted, []);
});

test("розмова зникла посеред відправки: чат і композер намальовані без неї", async () => {
  const w = await watched({ failSend: "no-chat" });
  w.c.setText("go");
  await w.painted("send no-chat", () => w.c.act("send"));
});

test("«Відкрити» з тоста іншої задачі: після першого читання вкладка, чат і композер намальовані", async () => {
  const f = fake();
  const seen = {};
  let c = null;
  const state = () => JSON.stringify([c.tab(), c.historyOpen(), c.state.chatId]);
  c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, onChange: (parts) => { for (const p of parts) seen[p] = state(); } });
  c.openChat("c2");
  await c.init();
  await tick();
  assert.equal(c.state.chatId, "c2");
  for (const part of ["head", "chat", "composer"]) assert.equal(seen[part], state(), part);
});

test("«Відкрити» про розмову, що вже на екрані, але закрита, піднімає її", async () => {
  const f = fake();
  const get = f.client.taskGet;
  f.client.taskGet = async (t, p) => (p === "chats" ? { chats: [{ ...row("c1", "Перша"), live: "closed" }], current: "c1", way: "inside" } : get(t, p));
  const c = await boot(f);
  c.setShown(false);
  await c.act("tab", { value: "open" });
  c.setShown(true);
  const n = f.calls.filter((x) => x[0] === "chat").length;
  assert.equal(n, 0, "з вкладки «Відкриті» закриту розмову ще не піднімали");
  c.openChat("c1");
  await tick();
  assert.deepEqual(f.calls.filter((x) => x[0] === "chat"), [["chat", "open", "c1"]]);
});
