/* Історія розмов задачі (C1): розмітка переліку й дії контролера («Нова розмова», відкриття, видалення з питанням). */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang, t } from "../app/i18n.js";
import { HISTORY_PAGE, historyHTML, listed } from "../app/agent-history.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("uk");
const at = (y, m, d, h = 12, min = 5) => Math.floor(new Date(y, m - 1, d, h, min).getTime() / 1000);
const NOW = new Date(2026, 11, 21, 15, 0).getTime();
const row = (id, more = {}) => ({ id, title: `T ${id}`, preview: `P ${id}`, updatedAt: at(2026, 12, 21), sessionId: "s", busy: null, pending: [], ...more });
const html = (o) => historyHTML({ rows: [], current: null, confirm: null, shown: HISTORY_PAGE, now: NOW, ...o });
const ids = (h) => [...h.matchAll(/class="agc-hrow__b"[^>]*data-chat="([^"]*)"/g)].map((m) => m[1]);

test("перелік: групи за датою, час чи дата, один рядок прев'ю, мітка поточної; порожня розмова не показана", () => {
  const h = html({ current: "a", rows: [row("a"), row("empty", { title: "", sessionId: null }), row("b", { updatedAt: at(2026, 12, 20, 9, 7) }), row("c", { updatedAt: at(2026, 12, 2) })] });
  assert.deepEqual(ids(h), ["a", "b", "c"]);
  assert.deepEqual([...h.matchAll(/class="agc-hist__day">([^<]*)</g)].map((m) => m[1]), ["Сьогодні", "Вчора", "Раніше"]);
  for (const x of ["12:05", "09:07", "02.12.2026", "T a", "P b"]) assert.ok(h.includes(x), x);
  assert.equal((h.match(/Поточна/g) || []).length, 1);
  assert.match(h, /data-chat="a"[^>]*aria-current="true"/);
  assert.match(h, /data-agm-act="history-back"/);
  assert.match(h, /data-agm-act="chat-new"/);
});

test("текст з чужих рядків екранується; розмова без назви, але зайнята, має запасну назву", () => {
  const h = html({ rows: [row("x", { title: "<img src=x>", preview: "\"><b>" }), row("y", { title: "", sessionId: null, busy: "queued" })] });
  assert.doesNotMatch(h, /<img|<b>/);
  assert.match(h, /&lt;img/);
  assert.match(h, /Без назви/);
  assert.equal(listed({ title: "", sessionId: null, busy: null }), false);
});

test("стан рядка сказано; зайнятий рядок не видаляється й каже чому", () => {
  const h = html({ rows: [row("run", { busy: "running" }), row("q", { busy: "queued" }), row("ask", { busy: "running", pending: [{ type: "permission" }] }), row("idle")] });
  for (const x of ["Працює", "У черзі", "Чекає на вас"]) assert.ok(h.includes(x), x);
  const del = (id) => h.match(new RegExp(`<button[^>]*data-agm-act="hist-del"[^>]*data-chat="${id}"[^>]*>`))[0];
  for (const id of ["run", "q", "ask"]) assert.match(del(id), /aria-disabled="true"/, id);
  assert.match(del("run"), /data-tip="[^"]+"/);
  assert.doesNotMatch(del("idle"), /aria-disabled/);
  assert.doesNotMatch(del("run"), /\sdisabled[\s>=]/, "кнопка лишається в порядку Tab, щоб причину можна було прочитати");
});

test("питання перед видаленням стоїть у рядку; безпечна кнопка перша", () => {
  const h = html({ rows: [row("a"), row("b")], confirm: "b" });
  assert.match(h, /<div class="cfm" role="group" aria-label="Видалити «T b»\?">/, "питання й група називають розмову");
  assert.ok(h.indexOf('data-agm-act="hist-del-no"') < h.indexOf('data-agm-act="hist-del-yes"'));
  assert.match(h, /data-agm-act="hist-del-yes" data-chat="b"/);
  assert.equal((h.match(/data-agm-act="hist-del"/g) || []).length, 1, "у рядку з питанням кошика нема");
});

test("порожній перелік і великий перелік: нічого не ховається мовчки", () => {
  assert.match(html({}), /Розмов ще немає/);
  const rows = Array.from({ length: HISTORY_PAGE + 7 }, (_, i) => row("r" + i));
  const h = html({ rows });
  assert.equal(ids(h).length, HISTORY_PAGE);
  assert.match(h, /data-agm-act="hist-more"[^>]*>(?:(?!<\/button>).)*7/s);
  assert.equal(ids(html({ rows, shown: HISTORY_PAGE * 2 })).length, HISTORY_PAGE + 7);
});

test("кошик і питання називають розмову, довга назва ріжеться кодовими точками; «Поточна» — бейдж ДС", () => {
  const long = "😀".repeat(50);
  const h = html({ current: "a", rows: [row("a", { title: "Оплата" }), row("b", { title: long })], confirm: "b" });
  assert.match(h, /aria-label="Видалити «Оплата»"/);
  assert.ok(h.includes(`Видалити «${"😀".repeat(40)}…»?`), "пів емодзі не лишається");
  assert.match(h, /<span class="ds-badge ds-badge--sm">Поточна<\/span>/);
});

test("подвійний клік по кошику не влучає в іншу дію: у рядку з питанням є лише «Скасувати» й «Видалити»", () => {
  const h = html({ rows: [row("a"), row("b")], confirm: "b" });
  const li = h.slice(h.indexOf('data-confirm="1"'), h.indexOf("</li>", h.indexOf('data-confirm="1"')));
  assert.doesNotMatch(li, /data-agm-act="(?:chat-open|hist-del)"/);
  assert.deepEqual([...li.matchAll(/data-agm-act="([^"]*)"/g)].map((m) => m[1]), ["hist-del-no", "hist-del-yes"]);
  assert.equal((li.match(/<button/g) || []).length, 2, "питання займає весь рядок: місця під кошик нема");
});

// ---------- контролер ----------
function fake({ chats = [], current = "c1", failOn = null, failCode = "busy", pending = ["p1"] } = {}) {
  const calls = [];
  const rows = chats.map((c) => ({ ...c }));
  const held = {};
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => { calls.push(["get", p]); return p === "chats" ? { chats: rows.map((c) => ({ ...c })), current, way: "inside" } : { pending, turns: [] }; },
    taskPost: async (_t, p, b) => {
      calls.push(["post", p, b]);
      if (held[`${p}:${b.action || ""}`]) await new Promise((r) => { held[`${p}:${b.action || ""}`] = r; });
      if (failOn === `${p}:${b.action || ""}`) { const e = new Error("x"); e.code = failCode; throw e; }
      if (p === "chat" && b.action === "new") return { chat: row("new", { title: "", preview: "", sessionId: null }) };
      if (p === "chat" && b.action === "delete") rows.splice(rows.findIndex((c) => c.id === b.chat), 1);
      return {};
    },
    stream: (_t, c) => { calls.push(["stream", c]); return () => { calls.push(["closed", c]); }; },
  };
  return { client, calls, rows, held, posts: () => calls.filter((x) => x[0] === "post").map((x) => [x[1], x[2].action || "", x[2].chat || ""]) };
}
const boot = async (f, extra = {}) => { const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, ...extra }); await c.init(); c.setShown(true); return c; };
const CHATS = [row("c1"), row("c2"), row("c3", { busy: "running" })];

test("кнопка відкриває перелік замість чату, композер лишається; друге натискання й «Назад» вертають чат", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  assert.match(c.headHTML(), /data-agm-act="history"[^>]*aria-pressed="false"/);
  await c.act("history");
  assert.equal(c.historyOpen(), true);
  assert.match(c.headHTML(), /aria-pressed="true"/);
  assert.match(c.bodyHTML(), /agc-hist/);
  assert.match(c.composerHTML({}), /data-agm="composer"/);
  assert.equal(c.state.focus, '[data-agm-act="history-back"]');
  await c.act("history-back");
  assert.doesNotMatch(c.bodyHTML(), /agc-hist/);
  assert.equal(c.state.focus, '[data-agm-act="history"]');
  await c.act("history"); await c.act("history");
  assert.equal(c.historyOpen(), false);
  await c.act("history"); await c.act("tab", { value: "open" });
  assert.equal(c.historyOpen(), false, "інша вкладка закриває перелік");
});

test("«Нова розмова»: нова — лише коли поточна вже має повідомлення; пачка й чернетка лишаються", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  c.setText("draft");
  await c.act("history");
  await c.act("chat-new");
  assert.deepEqual(f.posts().at(-1), ["chat", "new", ""]);
  assert.equal(c.state.chatId, "new");
  assert.equal(c.historyOpen(), false);
  assert.equal(c.state.text, "draft");
  assert.deepEqual(c.state.batch.pending, ["p1"]);
  assert.ok(f.calls.some((x) => x[0] === "closed" && x[1] === "c1"), "потік старої розмови закрито");
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "new"));
  const before = f.posts().length;
  await c.act("history"); await c.act("chat-new");
  assert.equal(f.posts().length, before, "порожня поточна розмова переюзана: порожні не плодяться");
  assert.equal(c.historyOpen(), false);
});

test("відкрити іншу розмову: сервер робить її поточною, потік перемикається; та сама — лише закрити перелік", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  await c.act("chat-open", { chat: "c1" });
  assert.equal(c.historyOpen(), false);
  const n = f.posts().length;
  await c.act("history");
  await c.act("chat-open", { chat: "c2" });
  assert.deepEqual(f.posts().slice(n), [["chat", "open", "c2"]]);
  assert.equal(c.state.chatId, "c2");
  assert.equal(f.calls.filter((x) => x[0] === "stream").at(-1)[1], "c2");
  assert.equal(c.historyOpen(), false);
});

test("відкрити вже видалену в іншому вікні: перелік лишається й перечитується, причину названо", async () => {
  const f = fake({ chats: CHATS, failOn: "chat:open", failCode: "not-found" });
  const c = await boot(f);
  await c.act("history");
  await c.act("chat-open", { chat: "c2" });
  assert.equal(c.historyOpen(), true);
  assert.equal(c.state.chatId, "c1", "поточна не змінилась");
  assert.equal(c.state.error, "not-found");
});

test("видалення: спершу питання; «Скасувати» нічого не шле; підтвердження шле id названого рядка; зайнятий не питається", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  await c.act("hist-del", { chat: "c3" });
  assert.equal(c.state.histConfirm, null, "зайнята розмова");
  await c.act("hist-del", { chat: "c2" });
  assert.equal(c.state.histConfirm, "c2");
  assert.equal(c.state.focus, ".cfm-no");
  await c.act("hist-del-no", { chat: "c2" });
  assert.equal(c.state.histConfirm, null);
  assert.equal(c.state.focus, '[data-agm-act="hist-del"][data-chat="c2"]');
  const n = f.posts().length;
  await c.act("hist-del-yes", { chat: "c2" });
  assert.equal(f.posts().length, n, "без питання — нічого");
  await c.act("hist-del", { chat: "c2" }); await c.act("hist-del-yes", { chat: "c2" });
  assert.deepEqual(f.posts().at(-1), ["chat", "delete", "c2"]);
  assert.equal(c.historyOpen(), true);
  assert.equal(c.state.chatId, "c1");
  assert.equal(c.state.focus, '[data-agm-act="chat-open"][data-chat="c3"]', "фокус — на наступний рядок");
});

test("видалити поточну: панель лишається без розмови; відмова «busy» названа й поточну не скидає", async () => {
  const f = fake({ chats: [row("c1")] });
  const c = await boot(f);
  await c.act("history");
  await c.act("hist-del", { chat: "c1" }); await c.act("hist-del-yes", { chat: "c1" });
  assert.equal(c.state.chatId, null);
  assert.equal(c.state.focus, '[data-agm-act="chat-new"]');
  const g = fake({ chats: CHATS, failOn: "chat:delete" });
  const d = await boot(g);
  await d.act("history");
  await d.act("hist-del", { chat: "c1" }); await d.act("hist-del-yes", { chat: "c1" });
  assert.equal(d.state.chatId, "c1");
  assert.equal(d.state.error, "busy");
  assert.equal(d.state.histConfirm, null);
});

const painted = async (extra = {}) => {
  const f = fake({ chats: CHATS, ...extra });
  const parts = [];
  const c = await boot(f, { onChange: (p) => parts.push(...p) });
  await new Promise((r) => setImmediate(r));
  return { f, c, parts, after: async (fn) => { parts.length = 0; const done = fn(); const now = [...new Set(parts)]; await done; return now; } };
};

test("перелік, закритий вкладкою, відправкою чи перемикачем способу, одразу перемальовує чат і композер", async () => {
  const { c, after } = await painted({ pending: [] });
  for (const [name, data] of [["tab", { value: "open" }], ["send", {}]]) {       // відправляти нічого: `send` виходить одразу
    await c.act("history");
    const now = await after(() => c.act(name, data));
    assert.equal(c.historyOpen(), false, name);
    for (const part of ["chat", "composer"]) assert.ok(now.includes(part), `${name}: ${part}`);
    await c.act("tab", { value: "chat" });
  }
  const g = await painted();
  g.f.held["send:"] = true;
  g.c.setText("go");
  const sending = g.c.act("send");
  await g.c.act("history");
  const now = await g.after(() => g.c.act("way", { value: "outside" }));         // відправка в дорозі: перемикач відмовляє раннім виходом
  for (const part of ["chat", "composer"]) assert.ok(now.includes(part), `way: ${part}`);
  g.f.held["send:"](); await sending;
});

test("поки розмова перемикається, повідомлення не йде; чернетка лишається", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  c.setText("for c2");
  await c.act("history");
  f.held["chat:open"] = true;
  const opening = c.act("chat-open", { chat: "c2" });
  await c.act("send", {});
  assert.deepEqual(f.posts().filter((x) => x[0] === "send"), []);
  f.held["chat:open"](); await opening;
  assert.equal(c.state.chatId, "c2");
  assert.equal(c.state.text, "for c2");
});

test("поки відправка в дорозі, розмову не перемикають", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  c.setText("go");
  f.held["send:"] = true;
  const sending = c.act("send");
  await c.act("history");
  await c.act("chat-open", { chat: "c2" });
  assert.equal(c.state.chatId, "c1");
  assert.deepEqual(f.posts().filter((x) => x[0] === "chat"), []);
  f.held["send:"](); await sending;
});

test("після «Нової розмови» й відкриття розмови фокус — у полі композера", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  for (const [name, data] of [["chat-new", {}], ["chat-new", {}], ["chat-open", { chat: "c2" }], ["chat-open", { chat: "c2" }]]) {   // нова, переюзана порожня, інша, та сама
    await c.act("history");
    c.state.focus = null;
    await c.act(name, data);
    assert.equal(c.state.focus, ".ds-reply__ta", `${name} ${data.chat || ""}`);
  }
});

test("відправка з відкритим переліком показує чат", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  c.setText("go");
  await c.act("send");
  assert.equal(c.historyOpen(), false);
});

test("стан розмови стоїть у другому рядку, а не поруч із назвою: інакше від назви лишається кілька літер", () => {
  setLang("uk");
  const h = historyHTML({ rows: [{ id: "c1", title: "Переробити картку тарифу", preview: "p", updatedAt: 1, busy: "running" }], current: "c1", now: 1000 });
  assert.match(h, /<span class="agc-hrow__p"><span class="agc-hrow__tag" data-kind="state">Працює<\/span>p<\/span>/);
  assert.doesNotMatch(h.slice(h.indexOf("agc-hrow__m"), h.indexOf("agc-hrow__p")), /agc-hrow__tag/);
});

test("шапка переліку й рядок черги кажуть «розмова», і коротко", () => {
  for (const [lang, head, queued] of [["uk", "Розмови", "У черзі після розмови «Х»"], ["en", "Conversations", "Queued after the conversation “Х”"]]) {
    setLang(lang);
    assert.equal(t("agmHistHead"), head);
    assert.equal(t("agmQueueTaskChat", "Х"), queued);
  }
  setLang("uk");
});

test("H-5: другий рядок розмови — звичайний текст, без знаків розмітки; екранований", () => {
  setLang("uk");
  const h = historyHTML({ rows: [{ id: "c1", title: "T", preview: "## Підсумок\nзробив **it2** <img>", updatedAt: 1, sessionId: "s" }], now: 1000 });
  assert.match(h, /<span class="agc-hrow__p">Підсумок зробив it2 &lt;img&gt;<\/span>/);
});

test("рядок зник в іншому вікні, поки стояло питання про нього: питання знімається, тож перший Escape закриває перелік", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history"); await c.act("hist-del", { chat: "c2" });
  await c.poll();
  assert.equal(c.state.histConfirm, "c2", "рядок на місці — питання стоїть");
  f.rows.splice(f.rows.findIndex((x) => x.id === "c2"), 1);
  const g = await boot(f, { now: () => 1e9 });
  await g.act("history"); await g.act("hist-del", { chat: "c3" });
  await g.act("hist-del", { chat: "c1" });
  f.rows.splice(f.rows.findIndex((x) => x.id === "c1"), 1);
  await g.poll();
  assert.equal(g.state.histConfirm, null);
});
