// Прогалини, які знайшло холодне ревʼю C1 (R-3, R-6, R-7): кожен тест тут ловить мутацію, що виживала.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { createAgentMode, POLL_MIN_MS } from "../app/agent-mode.js";
import { createContextStore } from "../app/context-store.js";
import { applyEvent } from "../app/agent-chat-model.js";

setLang("en");
const tick = () => new Promise((r) => setImmediate(r));
const err = (code) => Object.assign(new Error("x"), { code });
const row = (id, more = {}) => ({ id, title: id, preview: "p", updatedAt: 1, live: "idle", sessionId: "s-" + id, ...more });

async function boot({ rows = [row("c1"), row("c2")], way = "inside", batch = { pending: [], turns: [] }, fail = {}, contexts, extra = {} } = {}) {
  const posts = [], gets = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async (p, b) => ({ way: b.way }),
    taskGet: async (t, p) => { gets.push(p); return p === "chats" ? { chats: structuredClone(rows), current: "c1", way, commands: [{ name: "compact", hint: "shrink" }] } : structuredClone(batch); },
    taskPost: async (t, p, b) => { posts.push([p, b]); const code = fail[`${p}:${b.action || ""}`] || fail[p]; if (code) throw err(code); return p === "chat" ? { chat: { id: "c9" } } : {}; },
    stream: () => () => {},
  };
  const ctl = createAgentMode({ client, task: "a", space: "S", key: "S|a", sleep: async () => {}, ...(contexts ? { contexts } : {}), ...extra });
  await ctl.init();
  await tick();
  const reads = () => gets.filter((p) => p === "chats").length;
  return { ctl, posts, gets, reads };
}

test("R-3: відмова `no-chat` на відправку лишає текст і чипи в композері", async () => {
  const contexts = createContextStore({ storage: null });
  const { ctl } = await boot({ fail: { send: "no-chat" }, contexts });
  ctl.addContext({ page: "index.html", selector: "#a", label: "A", html: "<i></i>" });
  ctl.setText("не загуби");
  await ctl.act("send", {});
  assert.equal(ctl.state.text, "не загуби");
  assert.equal(contexts.get("S|a").length, 1);
});

test("переліку вже відкритого: опит, кінець ходу й новий запит перечитують його", async () => {
  let clock = 0;
  const { ctl, reads } = await boot({ extra: { now: () => clock } });
  await ctl.act("history");
  let n = reads();
  clock += POLL_MIN_MS;
  await ctl.poll();
  assert.ok(reads() > n, "опит");
  n = reads();
  ctl.onEvent({ type: "turn", phase: "end", id: "t1", stopReason: "end_turn" });
  await tick(); await tick();
  assert.ok(reads() > n, "подія ходу");
  n = reads();
  ctl.setAsks([{ space: "S", task: "a", chat: "c2", request: "r9" }]);
  await tick(); await tick();
  assert.ok(reads() > n, "новий запит");
});

test("відмова відкрити розмову перечитує перелік і лишає причину", async () => {
  const { ctl, reads } = await boot({ fail: { "chat:open": "not-found" } });
  await ctl.act("history");
  const n = reads();
  await ctl.act("chat-open", { chat: "c2" });
  assert.ok(reads() > n);
  assert.equal(ctl.state.error, "not-found");
  assert.equal(ctl.state.chatId, "c1");
});

test("розмову вже прибрано в іншому вікні: для нас це прибрано, без помилки", async () => {
  const { ctl } = await boot({ fail: { "chat:delete": "not-found" } });
  await ctl.act("history");
  await ctl.act("hist-del", { chat: "c2" });
  ctl.state.chats = ctl.state.chats.slice();
  await ctl.act("hist-del-yes", { chat: "c2" });
  assert.equal(ctl.state.error, null);
  assert.equal(ctl.state.focus, '[data-agm-act="chat-open"][data-chat="c1"]');
});

test("перелік розмов поза «Тут» не відкривається", async () => {
  const { ctl } = await boot({ way: "outside" });
  await ctl.act("history");
  assert.equal(ctl.state.history, false);
});

for (const close of ["history", "history-back"]) {
  test(`закрили перелік (${close}) — закрита розмова на екрані відкривається`, async () => {
    const { ctl, posts } = await boot({ rows: [row("c1", { live: "closed" })] });
    await ctl.act("history");
    ctl.state.shown = true;
    assert.equal(posts.length, 0);
    await ctl.act(close);
    await tick();
    assert.deepEqual(posts.map((p) => [p[0], p[1].action, p[1].chat]), [["chat", "open", "c1"]]);
  });
}

const queuedTurn = { id: "t1", state: "queued", chat: "c1", text: "пізніше", pins: [] };
for (const [name, batch, rows] of [
  ["коли в розмови вже є хід у черзі", { pending: [], turns: [queuedTurn] }, [{ type: "user", text: "hi", pins: [] }]],
  ["після самих команд", { pending: [], turns: [] }, [{ type: "user", text: "/context", pins: [], command: "context" }]],
]) {
  test(`«Стиснути зараз» не пропонується ${name}`, async () => {
    const { ctl, posts } = await boot({ batch });
    for (const ev of rows) applyEvent(ctl.state.chat, ev);
    assert.match(ctl.composerParts({}) ? JSON.stringify(ctl.composerParts({})) : "", /./);
    await ctl.act("shrink");
    assert.deepEqual(posts.filter((p) => p[0] === "send"), []);
  });
}

test("Escape з питання про видалення знімає лише питання", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const from = src.indexOf("agentEl.addEventListener('keydown', (e) => {\n  if (e.key !== 'Escape' || !agm?.historyOpen()");
  const code = src.slice(from, src.indexOf("\n});\n", from) + 5);
  let handler;
  const did = [];
  const agm = { historyOpen: () => true, state: { histConfirm: "c2" }, act: (...a) => did.push(a) };
  new Function("agentEl", "agm", "composerEl", code)({ addEventListener: (_t, fn) => { handler = fn; } }, agm, { contains: () => false });
  handler({ key: "Escape", target: {}, preventDefault() {}, stopPropagation() {} });
  agm.state.histConfirm = null;
  handler({ key: "Escape", target: {}, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(did, [["hist-del-no", { chat: "c2" }], ["history-back", {}]]);
});

const perm = { type: "permission", request: "r7", tool: "Bash", what: "run", target: "ls", options: ["allow_once"] };
const asked = [{ space: "S", task: "a", chat: "c1", request: "r7" }];
test("R-6: відповідь із цього вікна прибирає запит одразу, а опит, що спізнився, його не повертає", async () => {
  let told = 0;
  const { ctl } = await boot({ extra: { onAnswered: () => { told += 1; } } });
  applyEvent(ctl.state.chat, perm);
  ctl.setAsks(asked);
  await ctl.act("perm", { request: "r7", option: "allow_once" });
  assert.equal(told, 1);
  await ctl.act("chat-open", { chat: "c2" });
  assert.equal(ctl.asking(), null, "про розмову c1 вже нічого не чекає");
  ctl.setAsks(asked);
  assert.equal(ctl.asking(), null, "запізнілий перелік");
  ctl.setAsks([]);
  ctl.setAsks(asked);
  assert.deepEqual(ctl.asking(), { chat: "c1", here: false }, "сервер перестав його називати — забуваємо; той самий номер знову означає новий запит");
});

test("R-6: відповідь, яка не пройшла, нічого не прибирає", async () => {
  let told = 0;
  const { ctl } = await boot({ fail: { permission: "busy" }, extra: { onAnswered: () => { told += 1; } } });
  applyEvent(ctl.state.chat, perm);
  ctl.setAsks(asked);
  await ctl.act("perm", { request: "r7", option: "allow_once" });
  assert.equal(told, 0);
  assert.equal(ctl.state.asks.length, 1);
});

test("R-6: оболонка після відповіді одразу опитує запити всієї машини", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /onAnswered: \(\) => pollAgentAsks\(\),/);
});
