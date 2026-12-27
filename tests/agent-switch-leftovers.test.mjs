// Решта перевірки виправлень C1 (S-1…S-5): примітка композера при перемиканні, відправка, що не пройшла мовчки, меню налаштувань без «порожнього» миготіння, дві охорони без тесту й запізнілий `open` закритої розмови.
import test from "node:test";
import assert from "node:assert/strict";
import { setLang } from "../app/i18n.js";
import { createAgentMode } from "../app/agent-mode.js";
import { newChat, applyEvent } from "../app/agent-chat-model.js";

setLang("en");
const tick = () => new Promise((r) => setImmediate(r));
const gate = () => { let open, fail; const p = new Promise((a, b) => { open = a; fail = (code) => b(Object.assign(new Error("x"), { code })); }); return { p, open, fail }; };
const row = (id, more = {}) => ({ id, title: id, preview: "p", updatedAt: 1, live: "idle", sessionId: "s-" + id, ...more });

async function boot({ rows = [row("c1"), row("c2")], current = "c1", stream = () => () => {} } = {}) {
  const posts = [], holds = {}, told = [];
  let list = rows;
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (t, p) => { if (holds[p]) await holds[p].p; return p === "chats" ? { chats: structuredClone(list), current, way: "inside" } : { pending: [], turns: [] }; },
    taskPost: async (t, p, b) => { posts.push([p, b]); if (holds[p]) await holds[p].p; return p === "chat" && b.action === "new" ? { chat: { id: "c9" } } : {}; },
    stream,
  };
  const ctl = createAgentMode({ client, task: "a", space: "S", key: "S|a", tab: "chat", sleep: async () => {}, onSendError: (code) => told.push(code) });
  await ctl.init();
  await tick();
  return { ctl, posts, holds, told, drop: (id) => { list = list.filter((r) => r.id !== id); } };
}
/** Інша розмова на екрані: модель зі своїм налаштуванням. */
function otherOnScreen(ctl) {
  const other = newChat();
  applyEvent(other, { type: "config", mode: "auto", held: {}, pending: {} });
  Object.assign(ctl.state, { chatId: "c2", chat: other });
  return other;
}

test("S-1: примітка про невдалу відправку не переходить в іншу розмову", async () => {
  const { ctl } = await boot();
  ctl.state.sendError = "busy";
  await ctl.act("chat-open", { chat: "c2" });
  assert.equal(ctl.state.chatId, "c2");
  assert.equal(ctl.state.sendError, null);
});

test("S-2: розмову прибрано в іншому вікні, поки відправка йшла: текст у полі, примітка каже причину", async () => {
  const { ctl, holds, told, drop } = await boot();
  const g = (holds.send = gate());
  ctl.setText("important");
  const done = ctl.act("send", {});
  await tick();
  drop("c1");
  ctl.onEvent({ type: "closed", reason: "deleted" });
  await tick();
  g.fail("no-chat");
  await done;
  assert.equal(ctl.state.chatId, null);
  assert.equal(ctl.state.text, "important");
  assert.equal(ctl.state.sendError, "no-chat");
  assert.deepEqual(told, ["no-chat"]);
  assert.equal(ctl.state.error, null);
});

test("S-2/S-4: поки створювалась розмова, на екрані зʼявилась інша: нічого не шле, текст у полі, примітка є", async () => {
  const { ctl, posts, holds, told } = await boot({ rows: [row("c2")], current: null });
  const g = (holds.chat = gate());
  ctl.setText("important");
  const done = ctl.act("send", {});
  await tick();
  ctl.state.chatId = "c2";
  holds.chat = null;
  g.open();
  await done;
  assert.ok(!posts.some((x) => x[0] === "send"), "у жодну розмову нічого не пішло");
  assert.equal(ctl.state.text, "important");
  assert.equal(ctl.state.sendError, "busy");
  assert.deepEqual(told, ["busy"]);
});

test("S-3: меню налаштувань нової на екрані розмови має значення з її рядка ще до того, як її дочитано", async () => {
  const { ctl, holds } = await boot({ rows: [row("c1", { model: "opus", mode: "plan" }), row("c2", { model: "haiku", mode: "auto" })] });
  const menus = () => ctl.composerParts({}).left;
  const onA = menus();
  holds.chats = gate();
  const done = ctl.act("chat-open", { chat: "c2" });
  await tick(); await tick();
  const loading = menus();
  holds.chats.open();
  holds.chats = null;
  await done;
  assert.equal(loading, menus(), "під час читання — те саме, що після нього");
  assert.notEqual(loading, onA);
});

test("S-4: перечитаний після вибору налаштування рядок не засіває вже іншу розмову", async () => {
  const { ctl, holds } = await boot({ stream: () => null });
  holds.chats = gate();
  const done = ctl.act("config", { config: "mode", value: "plan" });
  await tick(); await tick();
  const other = otherOnScreen(ctl);
  const config = other.config;
  holds.chats.open();
  await done;
  assert.equal(other.config, config);
});

for (const screen of ["та сама", "інша"]) {
  test(`S-5: \`open\` закритої розмови не вдався, на екрані ${screen} розмова`, async () => {
    const { ctl, holds } = await boot({ rows: [row("c1", { live: "closed" }), row("c2")] });
    const g = (holds.chat = gate());
    ctl.setShown(true);
    await tick();
    if (screen === "інша") otherOnScreen(ctl);
    g.fail("busy");
    await tick(); await tick();
    assert.equal(ctl.state.error, screen === "інша" ? null : "busy");
  });
}
