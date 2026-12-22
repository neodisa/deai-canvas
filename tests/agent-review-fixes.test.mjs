/* Виправлення після холодного ревʼю B3b: черга показує, що чекає ще щось (V-4); чипи, чия відправка дійшла, не вертаються після перезавантаження (V-5). Контролер справжній, клієнт — заглушка. */
import assert from "node:assert/strict";
import test from "node:test";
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
