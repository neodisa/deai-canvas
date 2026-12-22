/* Виправлення після холодного ревʼю B3b: черга показує, що чекає ще щось (V-4); чипи, чия відправка дійшла, не вертаються після перезавантаження (V-5). Контролер справжній, клієнт — заглушка. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { createAgentMode } from "../app/agent-mode.js";
import { createContextStore } from "../app/context-store.js";
import { createDrafts } from "../app/agent-drafts.js";

async function boot({ turns = [], drafts = createDrafts(), contexts = createContextStore(), send = async () => ({}) } = {}) {
  const sent = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (task, p) => (p === "chats" ? { chats: [], current: "c1", way: "inside", commands: [{ name: "compact" }] } : { pending: [], turns }),
    taskPost: async (task, path, body) => { sent.push([path, body]); return path === "send" ? send(body) : {}; },
    stream: () => () => {},
  };
  const ctl = createAgentMode({ client, task: "t1", space: "s", key: "s|t1", drafts, contexts, sleep: async () => {}, onChange: () => {} });
  await ctl.init();
  return { ctl, drafts, contexts, sent };
}
const queued = (id, over) => ({ id, state: "queued", reason: "slot", pins: [], text: "", ...over });

for (const [lang, more] of [["uk", "ще 2"], ["en", "2 more"]]) test(`${lang}: черга показує останній хід і каже, скільки чекає ще, з першими словами в підказці`, async () => {
  setLang(lang);
  const turns = [queued("t-1", { text: "зроби <шапку> меншою, будь ласка, і прибери все зайве з лівого краю" }), queued("t-2", { context: [{ selector: "#a", label: "p «А»", page: "it1" }] }),
    queued("t-3", { command: "compact", text: "/compact" })];
  const { ctl } = await boot({ turns });
  const q = ctl.composerParts({}).queue;
  assert.match(q, /agc-q-row__t">\/compact</, "показаний — останній: саме його зніме ×");
  assert.match(q, new RegExp(`class="agc-queue__more" data-tip="зроби &lt;шапку&gt; меншою, будь ласка, і при… · p «А»">${more}<`));
});

test("один хід у черзі — без лічильника", async () => {
  setLang("uk");
  const { ctl } = await boot({ turns: [queued("t-1", { text: "зроби меншою" })] });
  assert.match(ctl.composerParts({}).queue, /class="agc-queue"/);
  assert.doesNotMatch(ctl.composerParts({}).queue, /agc-queue__more/);
});

/* V-5: чипи у сховищі тримаються того самого правила, що й текст чернетки. */
const item = (n) => ({ selector: `#a${n}`, label: `p «${n}»`, page: "it1", html: "<p></p>" });
const memory = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const kept = (storage) => JSON.parse(storage.getItem("dc-agm-context:s|t1") || "[]").map((x) => x.selector);
const hang = () => { let release; const wait = new Promise((ok, no) => { release = { ok, no }; }); return { send: () => wait, release }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

test("поки відправка в дорозі, її чипів у сховищі нема; сторінка йде — вони там знову, разом із текстом", async () => {
  const storage = memory(), h = hang();
  const contexts = createContextStore({ storage });
  const { ctl } = await boot({ contexts, send: h.send });
  ctl.addContext(item(1));
  ctl.setText("x");
  const done = ctl.act("send", {});
  await tick();
  assert.deepEqual(kept(storage), [], "перезавантаження без `pagehide` не поверне чипів, чию відправку сервер міг уже прийняти");
  assert.deepEqual(contexts.get("s|t1").map((x) => x.selector), ["#a1"], "у композері чип лишається, поки відповіді нема");
  ctl.addContext(item(2));
  assert.deepEqual(kept(storage), ["#a2"], "вибране під час запиту зберігається як завжди");
  contexts.flush();
  assert.deepEqual(kept(storage), ["#a2"]);
  contexts.flush({ keepFlying: true });
  assert.deepEqual(kept(storage), ["#a1", "#a2"], "сторінка йде: те саме, що з текстом (найгірше — видимий дубль, не втрата)");
  h.release.ok({});
  await done;
  assert.deepEqual(kept(storage), ["#a2"], "прийняте зникає й зі сховища");
});

for (const [name, finish] of [["відмова", (r) => r.no(Object.assign(new Error("no"), { code: "x" }))], ["сервер назвав хід командою", (r) => r.ok({ turn: { command: "compact" } })]]) {
  test(`${name}: чипи вертаються у сховище`, async () => {
    const storage = memory(), h = hang();
    const contexts = createContextStore({ storage });
    const { ctl, sent } = await boot({ contexts, send: h.send });
    ctl.addContext(item(1));
    ctl.setText("x");
    const done = ctl.act("send", {});
    await tick();
    assert.equal(sent.length, 1);
    assert.deepEqual(kept(storage), [], "у дорозі");
    finish(h.release);
    await done.catch(() => {});
    assert.deepEqual(kept(storage), ["#a1"]);
  });
}

test("проводка: сторінка, що йде чи ховається, пише чипи там само, де чернетки", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(app, /addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'hidden'\) agmContextStore\.flush\(\{ keepFlying: true \}\); \}\);/);
  assert.match(app, /agmDraftStore\.flush\(\{ keepFlying: true \}\);[^\n]*\n  agmContextStore\.flush\(\{ keepFlying: true \}\);/);
});
