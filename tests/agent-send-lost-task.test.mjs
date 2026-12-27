// S-6: дизайнер перейшов до іншої задачі, поки відправка йшла, і вона не вдалась. Примітку старого контролера вже нема де намалювати, а композер нової задачі зазвичай на екрані:
// тост показується завжди, коли контролер, що не відправив, уже не поточний.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAgentMode } from "../app/agent-mode.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const run = ({ current, visible }) => {
  const told = [];
  const failed = {};
  new Function("agm", "composerVisible", "toast", "errorText", "ctl", `${fn("agmSendFailed")}\nagmSendFailed(ctl, "busy");`)(current === "own" ? failed : current, () => visible, (m) => told.push(m), (c) => `text:${c}`, failed);
  return told;
};

test("S-6: тост про невдалу відправку — коли композера нема на екрані, і завжди, коли контролер уже не поточний", () => {
  assert.deepEqual(run({ current: "own", visible: true }), [], "причина вже в примітці композера");
  assert.deepEqual(run({ current: "own", visible: false }), ["text:busy"]);
  assert.deepEqual(run({ current: {}, visible: true }), ["text:busy"], "композер іншої задачі");
  assert.deepEqual(run({ current: null, visible: true }), ["text:busy"], "контролер знято");
});

test("S-6: проводка — кожен контролер повідомляє про свій збій сам за себе", () => {
  assert.match(fn("agmEnsure"), /onSendError: \(code, always\) => agmSendFailed\(own, code, always\),/);
  assert.match(fn("agmEnsure"), /\n  own = agm;\n/);
});

test("S-6: контролер, який уже знято, про невдалу відправку все одно повідомляє", async () => {
  let fail;
  const gate = new Promise((_, b) => { fail = () => b(Object.assign(new Error("x"), { code: "busy" })); });
  const told = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }), machinePost: async () => ({}),
    taskGet: async (t, p) => (p === "chats" ? { chats: [{ id: "c1", live: "idle", updatedAt: 1 }], current: "c1", way: "inside" } : { pending: [], turns: [] }),
    taskPost: async () => gate, stream: () => () => {},
  };
  const ctl = createAgentMode({ client, task: "a", space: "S", key: "S|a", sleep: async () => {}, onSendError: (code) => told.push(code), onLostText: () => {} });
  await ctl.init();
  ctl.setText("important");
  const done = ctl.act("send", {});
  await new Promise((r) => setImmediate(r));
  ctl.dispose();
  fail();
  await done;
  assert.deepEqual(told, ["busy"]);
});
