/* Кільце контексту (C1): коли малюється, що в його меню, «Стиснути зараз» і «Стискати автоматично». */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { ringHTML, ringModel } from "../app/agent-ring.js";
import { composerParts } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("uk");
const USED = (used, size = 200000) => ({ used, size });
const html = (o = {}) => ringHTML({ usage: USED(84000), config: { autoCompact: "on", held: {} }, ownOff: false, canShrink: { ok: true }, ...o });

test("без відомих числа й розміру кільця нема", () => {
  for (const u of [null, {}, { used: null, size: 200000 }, { used: 100, size: null }, { used: 0, size: 200000 }, { used: 100, size: 0 }, { used: "5", size: 10 }]) {
    assert.equal(ringModel(u), null, JSON.stringify(u));
    assert.equal(ringHTML({ usage: u }), "");
  }
  assert.deepEqual(ringModel(USED(84000)), { pct: 42, used: 84, size: 200, hot: false });
  assert.equal(ringModel(USED(900000)).pct, 100);
  assert.deepEqual([ringModel(USED(158000)).hot, ringModel(USED(160000)).hot], [false, true], "попереджає з 80%");
});

test("кнопка без цифр: назва й тултіп кажуть відсоток; шапка меню — відсоток і тисячі", () => {
  const h = html();
  const trigger = h.match(/<button[^>]*data-agm-menu="ring"[^>]*>.*?<\/button>/s)[0];
  assert.match(trigger, /aria-label="Контекст заповнено на 42%"/);
  assert.match(trigger, /data-tip="Контекст заповнено на 42%"/);
  assert.doesNotMatch(trigger.replace(/<[^>]*>/g, ""), /\d/);
  assert.match(trigger, /popovertarget="agc-menu-ring"/);
  assert.match(trigger, /stroke-dasharray="42 100"/);
  assert.doesNotMatch(trigger, /data-hot/);
  assert.match(html({ usage: USED(170000) }), /data-hot="1"/);
  assert.match(h, /ds-menu__head[^>]*>Контекст заповнено на 42% · 84 з 200 тис\.</);
});

test("«Стиснути зараз»: вимкнена з причиною, коли не можна", () => {
  assert.match(html(), /role="menuitem"[^>]*data-agm-act="shrink"/);
  const busy = html({ canShrink: { ok: false, why: "agmShrinkBusy" } }).match(/<button[^>]*data-agm-act="shrink".*?<\/button>/s)[0];
  assert.match(busy, /aria-disabled="true"/);
  assert.match(busy, /Дочекайтесь кінця ходу/);
});

test("«Стискати автоматично»: галочка розмови, відкладена зміна сказана, власне вимкнення дизайнера назване", () => {
  const check = (o) => html(o).match(/<button[^>]*data-config="autoCompact".*?<\/button>/s)[0];
  assert.match(check(), /aria-checked="true"[^>]*data-value="off"|data-value="off"[^>]*aria-checked="true"/);
  assert.match(check({ config: { autoCompact: "off", held: {} } }), /aria-checked="false".*data-value="on"/s);
  assert.match(check({ config: { autoCompact: "on", held: { autoCompact: "off" } } }), /aria-checked="false".*з наступного ходу/s);
  assert.match(check({ config: null }), /aria-checked="true"/);
  /* Подія `config`, яку шле справжній сервер після зміни між ходами: поточне ще старе, нове — у `pending`. Простій процес перезапуститься перед першим же повідомленням, тож «з наступного ходу» нема. */
  const real = { config: { autoCompact: "on", held: {}, pending: { autoCompact: "off" } } };
  assert.match(check(real), /aria-checked="false"/);
  assert.doesNotMatch(check(real), /з наступного ходу/);
  assert.match(check(real), /data-value="on"/);
  assert.doesNotMatch(check({ config: { autoCompact: "on", held: {}, pending: { autoCompact: "on" } } }), /з наступного ходу/);
  assert.match(check({ config: { autoCompact: "on", held: { autoCompact: "on" }, pending: { autoCompact: "off" } } }), /aria-checked="true"/, "відкладене під час ходу — найсвіжіше");
  assert.match(check({ ownOff: true }), /Вимкнено у ваших налаштуваннях Claude Code/);
  assert.doesNotMatch(check({ ownOff: true, config: { autoCompact: "off", held: {} } }), /налаштуваннях Claude Code/);
});

test("кільце стоїть лівіше кнопок моделі й режиму в обох місцях композера", () => {
  for (const place of ["panel", "island"]) {
    const left = composerParts({ config: { model: "sonnet", mode: "plan", held: {}, pending: {} }, ready: true, place, usage: USED(84000), canShrink: { ok: true } }).left;
    assert.ok(left.indexOf('data-agm-menu="ring"') >= 0, place);
    assert.ok(left.indexOf('data-agm-menu="ring"') < left.indexOf('data-agm-menu="mode"'), place);
  }
});

// ---------- контролер ----------
function fake({ ownCompactOff = false, failSend = null } = {}) {
  const calls = [];
  let cb = null;
  const chat = { id: "c1", title: "T", preview: "", updatedAt: 1, sessionId: "s", busy: null, pending: [], autoCompact: "off", model: "sonnet", mode: "plan" };
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [chat], current: "c1", way: "inside", commands: [{ name: "zip", hint: "shrink" }, { name: "context", hint: "usage" }], ownCompactOff } : { pending: ["p1"], turns: [] }),
    taskPost: async (_t, p, b) => { calls.push([p, b]); if (p === "send" && failSend) { const e = new Error("x"); e.code = failSend; throw e; } return {}; },
    stream: (_t, _c, f) => { cb = f; return () => {}; },
  };
  return { client, calls, emit: (ev) => cb(ev) };
}
async function boot(f) {
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} });
  await c.init();
  return c;
}
const say = (f) => { f.emit({ type: "user", text: "hi", turn: "t1", pins: [] }); f.emit({ type: "usage", used: 84000, size: 200000 }); };
const right = (c) => c.composerParts({}).left;   // кільце й меню — у лівій частині смуги

test("«Стиснути зараз» шле лише команду з переліку сервера: пачка, вибране й чернетка лишаються", async () => {
  const f = fake();
  const c = await boot(f);
  assert.doesNotMatch(right(c), /data-agm-menu="ring"/);
  say(f);
  assert.match(right(c), /data-agm-menu="ring"/);
  c.setText("draft");
  await c.act("shrink");
  assert.deepEqual(f.calls.at(-1), ["send", { text: "/zip", chat: "c1" }]);
  assert.equal(c.state.text, "draft");
  assert.deepEqual(c.state.batch.pending, ["p1"]);
});

test("під час ходу й без розмови команда не йде; невдача названа в примітці композера", async () => {
  const f = fake({ failSend: "limit" });
  const c = await boot(f);
  await c.act("shrink");
  assert.equal(f.calls.length, 0, "стискати ще нічого");
  say(f);
  f.emit({ type: "turn", phase: "start", id: "t2" });
  assert.match(right(c), /Дочекайтесь кінця ходу/);
  await c.act("shrink");
  assert.equal(f.calls.length, 0);
  f.emit({ type: "turn", phase: "end", id: "t2", state: "idle" });
  await c.act("shrink");
  assert.equal(c.state.sendError, "limit");
});

test("галочка бере значення з рядка розмови; власне вимкнення — з відповіді chats; зміна під час ходу чекає", async () => {
  const f = fake({ ownCompactOff: true });
  const c = await boot(f);
  say(f);
  assert.match(right(c), /data-config="autoCompact" data-value="on"/);
  await c.act("config", { config: "autoCompact", value: "on" });
  assert.deepEqual(f.calls.at(-1), ["config", { chat: "c1", configId: "autoCompact", value: "on" }]);
  f.emit({ type: "config", model: "sonnet", mode: "plan", autoCompact: "on", held: {}, pending: {} });
  assert.match(right(c), /налаштуваннях Claude Code/);
  await c.act("config", { config: "autoCompact", value: "off" });
  f.emit({ type: "config", model: "sonnet", mode: "plan", autoCompact: "on", held: {}, pending: { autoCompact: "off" } });
  assert.match(right(c), /data-config="autoCompact" data-value="on"/);
  assert.doesNotMatch(right(c), /налаштуваннях Claude Code/);
  f.emit({ type: "config", model: "sonnet", mode: "plan", autoCompact: "off", held: {}, pending: {} });
  assert.match(right(c), /data-config="autoCompact" data-value="on"/, "подія `config` несе вибір");
});

test("веб-код не пише назви команди: вона лише з переліку сервера", () => {
  for (const f of ["agent-mode.js", "agent-ring.js", "agent-views.js", "app.js"]) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8"), /\/compact/, f);
});

test("поки розмова перемикається, «Стиснути зараз» не йде в ту, яку лишають", async () => {
  const f = fake();
  let release = null;
  const post = f.client.taskPost;
  f.client.taskPost = async (t, p, b) => { if (p === "chat") await new Promise((r) => { release = r; }); return p === "chat" ? {} : post(t, p, b); };
  const c = await boot(f);
  say(f);
  await c.act("history");
  const opening = c.act("chat-open", { chat: "c2" });
  await c.act("shrink");
  assert.deepEqual(f.calls.filter((x) => x[0] === "send"), []);
  release(); await opening;
});
