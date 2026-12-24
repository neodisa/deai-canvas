/* Чипи вибраних елементів (B3b): показ, відправка, зняття, повернення. Контролер тут справжній, клієнт — заглушка. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";
import { applyEvent, newChat } from "../app/agent-chat-model.js";
import { chatHTML, composerParts, queueRowHTML } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";
import { createContextStore } from "../app/context-store.js";
import { createDrafts } from "../app/agent-drafts.js";

const item = (n, over = {}) => ({ selector: `#a${n}`, label: `p «${n}»`, page: "it1", html: "<p></p>", ...over });

for (const lang of ["uk", "en"]) test(`${lang}: чип із назвою, повною назвою в підказці й ✕; скорочений — позначений`, () => {
  setLang(lang);
  const long = `p «${"довга назва ".repeat(5).trim()}»`;
  const p = composerParts({ context: [item(1, { label: long }), item(2, { trimmed: true, label: "<b>" })], ready: true });
  assert.ok(p.chipsHTML.includes(`data-tip="${long}"`), "підказка довгого чипа — вся назва, не обрізана");
  assert.match(p.chipsHTML, new RegExp(`data-tip="&lt;b&gt; · ${t("agmContextTrimmed")}"`));
  assert.doesNotMatch(p.chipsHTML, /#a1|#a2/, "селектор дизайнерові не показують");
  assert.match(p.chipsHTML, new RegExp(`aria-label="${t("agmContextRemove")}: p «довга[^"]*"[^>]*data-agm-act="context-remove" data-i="0"`));
  assert.doesNotMatch(p.chipsHTML, /<b>/);
});

test("черга й відправлене повідомлення показують назви елементів", () => {
  setLang("uk");
  assert.match(queueRowHTML({ state: "queued", reason: "slot", context: [item(1)] }, []), /agc-q-row__t">p «1»</);
  const h = chatHTML(applyEvent(newChat(), { type: "user", text: "go", context: [{ selector: "#a1", label: "p «<1>»", page: "it1" }] }));
  assert.match(h, /agc-ubr__t">p «&lt;1&gt;»</);
});

async function boot({ fail = null, back = null, pending = [], answer = {}, turns = [] } = {}) {
  const sent = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (task, p) => (p === "chats" ? { chats: [], current: "c1", way: "inside", commands: [{ name: "compact" }] } : { pending, turns }),
    taskPost: async (task, path, body) => { sent.push([path, body]); if (path === "send" && fail) throw Object.assign(new Error("no"), { code: fail }); if (path === "queue") return { back }; return answer; },
    stream: () => () => {},
  };
  const contexts = createContextStore();
  const ctl = createAgentMode({ client, task: "t1", space: "s", key: "s|t1", drafts: createDrafts(), contexts, sleep: async () => {}, onChange: () => {} });
  await ctl.init();
  return { ctl, contexts, sent };
}
const sends = (sent) => sent.filter(([p]) => p === "send").map(([, b]) => b);

test("відправка з композера несе елементи й прибирає їх після прийняття", async () => {
  const { ctl, contexts, sent } = await boot();
  ctl.addContext(item(1));
  ctl.setText("зроби більшою");
  await ctl.act("send", {});
  assert.deepEqual(sends(sent)[0].context, [item(1)]);
  assert.deepEqual(contexts.get("s|t1"), []);
});

test("відмова лишає чипи; торець капсули їх не бере; команда їх не бере й не прибирає", async () => {
  const bad = await boot({ fail: "context-total" });
  bad.ctl.addContext(item(1));
  bad.ctl.setText("x");
  await bad.ctl.act("send", {});
  assert.equal(bad.contexts.get("s|t1").length, 1);
  const { ctl, contexts, sent } = await boot({ pending: ["p1"] });
  ctl.addContext(item(1));
  await ctl.act("send", { noText: true });
  assert.equal("context" in sends(sent)[0], false);
  assert.equal(contexts.get("s|t1").length, 1);
  ctl.setText("/compact");
  await ctl.act("send", {});
  assert.equal("context" in sends(sent)[1], false);
  assert.equal(contexts.get("s|t1").length, 1);
});

test("зняття чипа; зняти чергу — елементи вертаються", async () => {
  const { ctl, contexts } = await boot({ back: { id: "t-1", text: "", pins: [], context: [item(7)] }, turns: [{ state: "queued", pins: [] }] });
  ctl.addContext(item(1));
  ctl.addContext(item(2));
  await ctl.act("context-remove", { i: "0" });
  assert.deepEqual(contexts.get("s|t1").map((x) => x.selector), ["#a2"]);
  await ctl.act("queue-cancel", {});
  assert.deepEqual(contexts.get("s|t1").map((x) => x.selector), ["#a7", "#a2"]);
});

test("проводка оболонки: одне сховище на сторінку, чистка з задачею, повернення після «Зупинити й оновити»", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /createContextStore\(\{ storage: \(\(\) => \{ try \{ return sessionStorage;/);
  assert.match(src, /contexts: agmContextStore,\n    drafts: agmDraftStore,/);
  assert.match(src, /agmContextStore\.drop\(`\$\{spaceId\}\|\$\{id\}`\)/);
  assert.match(src, /agmContextStore\.restore\(`\$\{b\.space\}\|\$\{b\.task\}`, b\.context\)/);
});

test("сервер вирішив, що це команда, — чипи лишаються: елементів вона не взяла", async () => {
  const { ctl, contexts } = await boot({ answer: { turn: { id: "t-1", command: "compact" } } });
  ctl.addContext(item(1));
  ctl.setText("\u200b /compact");
  await ctl.act("send", {});
  assert.equal(contexts.get("s|t1").length, 1);
});

for (const lang of ["uk", "en"]) test(`${lang}: коли елементи вже чекають у черзі, відмова називає, скільки їх`, () => {
  setLang(lang);
  const queued = { state: "queued", reason: "slot", context: [item(1), item(2), item(3)] };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [error, key] of [["context-count", "agmErrContextCountQueued"], ["context-total", "agmErrContextBigQueued"]]) {
    assert.match(composerParts({ ready: true, error, queued }).note, new RegExp(esc(t(key, 3))), error);
    assert.doesNotMatch(composerParts({ ready: true, error }).note, new RegExp(esc(t(key, 3))), `без черги: ${error}`);
  }
  assert.match(composerParts({ ready: true, error: "context-count", queued }).note, /3/);
});

for (const lang of ["uk", "en"]) test(`${lang}: відмова самого вибору називає межу композера, а не чергу`, async () => {
  setLang(lang);
  const { ctl } = await boot({ turns: [{ id: "t-0", state: "queued", reason: "slot", context: [item(9)] }] });
  for (let i = 0; i < 6; i++) ctl.addContext(item(i));
  const { note } = ctl.composerParts({ place: "panel" });
  assert.ok(note.includes(t("agmErrContextCount")), note);
  assert.ok(!note.includes(t("agmErrContextCountQueued", 1)), note);
});

for (const lang of ["uk", "en"]) test(`${lang}: тіло понад 64 КіБ — названа відмова, запит не йде, набране й чипи лишаються`, async () => {
  setLang(lang);
  const { ctl, contexts, sent } = await boot();
  ctl.addContext(item(1));
  const long = "ї".repeat(33000);
  ctl.setText(long);
  await ctl.act("send", {});
  assert.deepEqual(sends(sent), []);
  assert.ok(ctl.composerParts({ place: "panel" }).note.includes(t("agmErrTooLarge")));
  assert.deepEqual([ctl.state.text, contexts.get("s|t1").length], [long, 1]);
  ctl.setText("ї".repeat(20000));
  await ctl.act("send", {});
  assert.equal(sends(sent).length, 1, "чесне повідомлення проходить");
});

test("межа тіла та сама, що на сервері", () => {
  const num = (src, re) => Function(`return ${re.exec(src)[1]}`)();
  const py = readFileSync(new URL("../app/agent_routes.py", import.meta.url), "utf8");
  const js = readFileSync(new URL("../app/agent-mode.js", import.meta.url), "utf8");
  assert.equal(num(js, /const BODY_MAX = ([0-9 *]+);/), num(py, /^BODY_MAX = ([0-9 *]+)$/m));
});
