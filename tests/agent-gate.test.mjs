// Одні двері для дій розмови (ревʼю C1, R-1, R-2, R-5): поки розмова перемикається, жодна дія нічого не шле; запізніла відповідь дії розмови A нічого не міняє в B;
// картка запиту несе свою розмову. Кожна дія контролера перелічена тут: нова, не віднесена ні до тих, ні до тих, валить перший тест.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { createAgentMode, CHAT_ACTIONS } from "../app/agent-mode.js";
import { newChat, applyEvent } from "../app/agent-chat-model.js";
import { permissionCardHTML, askCardHTML } from "../app/agent-views.js";
import { cardsHTML, islandCards } from "../app/island-cards.js";

setLang("en");

/** Дії, що розмови не стосуються: перелік розмов, задача цілком (пачка, вибране, спосіб), середовище, вкладки. */
const NOT_CHAT = ["card-team-reply", "card-resolve", "cards-reload", "history", "history-back", "chat-new", "chat-open", "hist-del", "hist-del-no", "hist-del-yes", "hist-more", "context-remove", "batch-add", "batch-remove", "way", "rt-recheck", "tab", "silent-wait", "card-send", "card-cancel", "card-chat", "card-open", "card-close", "card-answer", "drop-note", "forget-always", "forget-chat", "card-note", "card-reply", "card-draft"];
const tick = () => new Promise((r) => setImmediate(r));
const gate = () => { let open, fail; const p = new Promise((a, b) => { open = a; fail = b; }); return { p, open, fail: (code) => fail(Object.assign(new Error("x"), { code })) }; };

test("кожна дія контролера віднесена: або до дій розмови, або до решти", () => {
  const src = readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8");
  const named = new Set([...src.matchAll(/case "([a-z-]+)":/g), ...src.matchAll(/name === "([a-z-]+)"/g)].map((m) => m[1]));
  for (const name of named) assert.ok(CHAT_ACTIONS.has(name) !== NOT_CHAT.includes(name), `дія «${name}» не віднесена (чи віднесена двічі)`);
  for (const name of CHAT_ACTIONS) assert.ok(named.has(name), `«${name}» у переліку, а дії нема`);
});

const ROWS = () => ["c1", "c2"].map((id) => ({ id, title: id, live: "idle", updatedAt: 1, preview: "x" }));
/* Для кожної дії: що треба, щоб вона СПРАВДІ щось слала (інакше тест був би порожнім), її дані й маршрут. */
const user = { type: "user", text: "hi", pins: [] };
const perm = { type: "permission", request: "r1", tool: "Bash", what: "run", target: "ls", options: ["allow_once", "reject_once"] };
const ask = { type: "ask", request: "r2", questions: [{ key: "q", label: "Q", options: [{ value: "a", label: "A" }], multi: false }] };
const CASES = {
  send: { route: "send", text: "hello" },
  retry: { route: "send", data: { pin: "p9" }, first: "batch" },
  cancel: { route: "cancel" },
  "queue-cancel": { route: "queue", batch: { pending: [], turns: [{ id: "t1", state: "queued", chat: "c1", text: "later", pins: [] }] }, reply: { back: null } },
  config: { route: "config", data: { config: "mode", value: "plan" }, reply: { held: true } },
  perm: { route: "permission", events: [perm], data: { request: "r1", option: "allow_once", conversation: "c1" } },
  "ask-accept": { route: "answer", events: [ask], data: { request: "r2", answers: { q: "a" }, conversation: "c1" } },
  "ask-decline": { route: "answer", events: [ask], data: { request: "r2", conversation: "c1" } },
  shrink: { route: "send", events: [user] },
  restart: { route: "chat", reply: {} },
  "chat-delete": { route: "chat", reply: {} },
  "menu-open": { route: "chat", noChat: true, reply: { chat: { id: "c9" } } },
};
test("перелік випадків цього файла — рівно перелік дій розмови", () => assert.deepEqual(Object.keys(CASES).sort(), [...CHAT_ACTIONS].sort()));

async function boot(spec) {
  const posts = [], gets = [], holds = {};
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async (p, b) => ({ way: b.way }),
    taskGet: async (t, p) => { gets.push(p); return p === "chats" ? { chats: ROWS(), current: spec.noChat ? null : "c1", way: "inside", commands: [{ name: "compact", hint: "shrink" }] } : structuredClone(spec.batch || { pending: ["p1"], turns: [] }); },
    taskPost: async (t, p, b) => { posts.push([p, b]); if (holds[p]) await holds[p].p; return p === spec.route ? spec.reply || {} : p === "chat" && b.action === "new" ? { chat: { id: "c9" } } : {}; },
    stream: () => () => {},
  };
  const ctl = createAgentMode({ client, task: "a", space: "S", key: "S|a", sleep: async () => {} });
  await ctl.init();
  await tick();
  for (const ev of spec.events || []) applyEvent(ctl.state.chat, ev);
  if (spec.text) ctl.setText(spec.text);
  return { ctl, posts, gets, holds };
}
const sentOn = (posts, route) => posts.filter((x) => x[0] === route);

for (const [name, spec] of Object.entries(CASES)) {
  test(`«${name}»: поки перемикаємось — нічого не йде; без перемикання — іде в розмову з екрана`, async () => {
    const free = await boot(spec);
    await free.ctl.act(name, { ...(spec.data || {}) });
    assert.ok(sentOn(free.posts, spec.route).length >= 1, "без перемикання дія щось шле (інакше перевірка порожня)");
    if (!spec.noChat) for (const [route, body] of free.posts) if (body.chat !== undefined) assert.equal(body.chat, "c1", route);
    const held = await boot(spec);
    held.ctl.state.switching = true;
    await held.ctl.act(name, { ...(spec.data || {}) });
    assert.equal(held.posts.length, 0, "під перемиканням жодного запиту");
  });

  for (const outcome of ["ok", "no-chat", "busy"]) {
    test(`«${name}»: відповідь (${outcome}), що прийшла, коли на екрані вже інша розмова, її не чіпає`, async () => {
      const { ctl, posts, gets, holds } = await boot(spec);
      const g = (holds[spec.first || spec.route] = gate());
      const done = ctl.act(name, { ...(spec.data || {}) });
      await tick(); await tick();
      assert.equal(posts.length >= 1, true, "запит у дорозі");
      /* На екрані тепер інша розмова (чат A прибрано в іншому вікні, дизайнер відкрив B). */
      const other = newChat();
      applyEvent(other, { type: "user", text: "B", pins: [] });
      applyEvent(other, perm);
      applyEvent(other, { type: "config", mode: "auto", held: {}, pending: {} });
      let closed = 0;
      Object.assign(ctl.state, { chatId: "c2", chat: other, error: null, sendError: null, stop: () => { closed += 1; } });
      const rows = JSON.stringify(other.rows), before = gets.filter((p) => p === "chats").length;
      if (outcome === "ok") g.open(); else g.fail(outcome);
      await done; await tick();
      assert.equal(ctl.state.chatId, "c2");
      assert.equal(ctl.state.chat, other, "модель чату B та сама");
      assert.equal(JSON.stringify(other.rows), rows, "рядки B не змінились");
      assert.equal(other.config?.held?.mode, undefined, "утримане налаштування A не лягло на B");
      assert.equal(ctl.state.error, null);
      /* Композер належить задачі: невдала відправка лишає причину й тоді, коли на екрані вже інша розмова (S-2). */
      assert.equal(ctl.state.sendError, outcome !== "ok" && ["send", "retry", "shrink"].includes(name) ? outcome : null);
      assert.equal(closed, 0, "потік B не закрито");
      for (const [route, body] of posts) if (body.chat !== undefined) assert.notEqual(body.chat, "c2", `${route} не пішов у B`);
      assert.ok(gets.filter((p) => p === "chats").length > before, "перелік перечитано");
    });
  }
}

test("картка несе свою розмову, і натиск із чужою нічого не шле", async () => {
  const { ctl, posts } = await boot(CASES.perm);
  applyEvent(ctl.state.chat, ask);
  const html = ctl.bodyHTML();
  assert.match(html, /data-agm-act="perm"[^>]*data-conversation="c1"/);
  assert.match(html, /data-agm-act="ask-accept"[^>]*data-conversation="c1"/);
  assert.match(html, /data-agm-act="ask-decline"[^>]*data-conversation="c1"/);
  for (const [name, data] of [["perm", { request: "r1", option: "allow_once" }], ["ask-accept", { request: "r2", answers: { q: "a" } }], ["ask-decline", { request: "r2" }]]) await ctl.act(name, { ...data, conversation: "c2" });
  assert.equal(posts.length, 0);
  const model = islandCards({ rows: [...ctl.state.chat.byId.values()].filter((r) => r.kind === "permission" || r.kind === "ask"), chatVisible: false, allowed: true, scope: "s" });
  for (const act of ["perm", "ask-accept", "ask-decline"]) assert.match(cardsHTML(model, "x", "c1"), new RegExp(`data-agm-act="${act}"[^>]*data-conversation="c1"`));
  assert.match(readFileSync(new URL("../app/app.js", import.meta.url), "utf8"), /cardsHTML\(model, t\('islCardsLabel'\), agm\?\.state\.chatId\)/);
  assert.doesNotMatch(permissionCardHTML({ request: "r1", options: ["allow_once"], answered: null }), /data-conversation/);
  assert.doesNotMatch(askCardHTML({ request: "r2", questions: [], answered: null }), /data-conversation/);
});

test("перемикання одразу малює нову розмову: під її іменем не лишається нічого з попередньої", async () => {
  const holds = {};
  let ctl = null;
  const painted = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (t, p) => { if (p === "chats" && holds.chats) await holds.chats.p; return p === "chats" ? { chats: ROWS(), current: "c1", way: "inside" } : { pending: [], turns: [] }; },
    taskPost: async () => ({}), stream: () => () => {},
  };
  ctl = createAgentMode({ client, task: "a", space: "S", sleep: async () => {}, onChange: (parts) => { if (parts.includes("chat")) painted.push([ctl.state.chatId, ctl.state.chat.rows.length]); } });
  await ctl.init();
  await tick();
  applyEvent(ctl.state.chat, perm);
  holds.chats = gate();                                       // перечитування перед потоком триває
  painted.length = 0;
  const done = ctl.act("chat-open", { chat: "c2" });
  await tick(); await tick();
  assert.deepEqual(painted[0], ["c2", 0], "чат B намальовано порожнім ще до відповіді");
  holds.chats.open();
  await done;
});

test("чат, створений ліниво, не накриває розмову, відкриту тим часом, і не лишається в переліку порожнім", async () => {
  const { ctl, posts, holds } = await boot(CASES["menu-open"]);
  const g = (holds.chat = gate());
  const done = ctl.act("menu-open");
  await tick();
  ctl.state.chatId = "c2";
  holds.chat = null;
  g.open();
  await done;
  assert.equal(ctl.state.chatId, "c2");
  assert.ok(!ctl.state.chats.some((c) => c.id === "c9"));
  assert.deepEqual(posts.map((x) => [x[1].action, x[1].chat]), [["new", undefined], ["delete", "c9"]]);
});

test("«Стоп» називає розмову з екрана", async () => {
  const { ctl, posts } = await boot(CASES.cancel);
  await ctl.act("cancel");
  assert.deepEqual(posts, [["cancel", { chat: "c1" }]]);
});
