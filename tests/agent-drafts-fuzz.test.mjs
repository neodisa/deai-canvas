// Випадковий тест чернеток: справжній `agent-drafts.js` і справжній контролер над підробними клієнтом, сховищем і таймерами (чистий, без DOM, фіксовані зерна, швидкий).
// Дії в довільному порядку: набір, відправка, успіх, збій, закриття контролера (скид), зміна задачі й повернення, таймер відкладеного запису, перезавантаження.
// ОРАКУЛ (перевіряється після КОЖНОЇ дії):
//   1 надісланий (вдало) текст не повертається ні в полі, ні у сховищі;
//   2 текст, що відправляється (запит у дорозі), у сховищі не лежить;
//   3 жодного тексту двічі (ні в полі, ні у сховищі);
//   4 неотправлений текст не губиться (його видно в полі чи в чернетці своєї задачі).
// Два варіанти: відправки однієї задачі НЕ перекриваються, і перекриваються (повільна відправка знятого контролера й нова відправка нового).
import assert from "node:assert/strict";
import test from "node:test";
import { createDrafts } from "../app/agent-drafts.js";
import { createAgentMode } from "../app/agent-mode.js";

const imm = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 6; i++) await imm(); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const toks = (s) => (String(s).match(/t\d+/g) || []);

async function run(seed, steps, { overlap }) {
  const R = rng(seed);
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  let timers = [];
  const mkDrafts = () => createDrafts({ storage, setTimer: (f) => { const h = { f }; timers.push(h); return h; }, clearTimer: (h) => { timers = timers.filter((x) => x !== h); } });
  let drafts = mkDrafts();
  let reqs = [];   // {id, task, text, toks, state:'wait'|'ok'|'fail'|'dead', res, rej}
  let nid = 0, ntok = 0;
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async (p, b) => (p === "way" ? { way: b.way } : {}),
    taskGet: async (t, p) => (p === "chats" ? { chats: [{ id: "c1" }], current: "c1", way: "inside" } : { pending: ["p1"], turns: [] }),
    taskPost: (t, p, b) => {
      if (p !== "send") return Promise.resolve(p === "chat" ? { chat: { id: "c1" } } : {});
      return new Promise((res, rej) => { reqs.push({ id: nid++, task: t, text: b.text, toks: toks(b.text), state: "wait", res, rej }); });
    },
    stream: () => () => {},
  };
  let agm = null;
  const log = [];
  const KEY = (t) => `S|${t}`;
  const lost = (key, text) => { if (agm && agm.key === key) agm.prefill(text); else drafts.sendFailed(key, text); };
  const ensure = async (t) => {
    if (agm && agm.key !== KEY(t)) drop();
    if (agm) return;
    const key = KEY(t);
    agm = createAgentMode({ client, task: t, space: "S", key, sleep: async () => {}, drafts, onLostText: (text) => lost(key, text) });
    await agm.init(); await settle();
  };
  const drop = () => { if (agm) { agm.dispose(); agm = null; } };
  const visible = (t) => (agm && agm.key === KEY(t) ? agm.state.text : drafts.get(KEY(t)));
  const stored = (t) => store.get(`dc-agm-draft:${KEY(t)}`) ?? "";
  const tasks = ["A", "B"];
  let cur = "A";
  await ensure(cur);
  const allTypedFor = new Map();   // token -> task
  const fail = (msg) => { throw new Error(`seed ${seed}: ${msg}\n` + log.join("\n")); };

  const check = (phase) => {
    for (const t of tasks) {
      const vis = visible(t), sto = stored(t);
      const vt = toks(vis), st = toks(sto);
      for (const r of reqs) if (r.task === t) {
        if (r.state === "dead") continue;
        if (r.state === "ok") for (const k of r.toks) { if (vt.includes(k)) fail(`${phase}: sent token ${k} (req ${r.id}) back in visible(${t})="${vis}"`); if (st.includes(k)) fail(`${phase}: sent token ${k} back in storage(${t})="${sto}"`); }
        if (r.state === "wait") for (const k of r.toks) { if (st.includes(k)) fail(`${phase}: in-flight token ${k} in storage(${t})="${sto}"`); }
      }
      // duplicates
      const seen = new Set(); for (const k of vt) { if (seen.has(k)) fail(`${phase}: dup ${k} in visible(${t})="${vis}"`); seen.add(k); }
      const seen2 = new Set(); for (const k of st) { if (seen2.has(k)) fail(`${phase}: dup ${k} in storage(${t})="${sto}"`); seen2.add(k); }
    }
    // loss
    for (const [k, t] of allTypedFor) {
      const rs = reqs.filter((r) => r.toks.includes(k));
      const vis = toks(visible(t));
      if (rs.some((r) => r.state === "ok" || r.state === "dead")) continue;
      if (rs.some((r) => r.state === "wait")) continue;
      if (!vis.includes(k)) fail(`${phase}: token ${k} (task ${t}) lost; visible="${visible(t)}" storage="${stored(t)}"; reqs=${JSON.stringify(rs.map((r) => [r.id, r.state]))}`);
    }
  };
  const ops = ["type", "type", "type", "send", "ok", "failr", "close", "change", "back", "tick", "reload"];
  for (let i = 0; i < steps; i++) {
    const op = ops[Math.floor(R() * ops.length)];
    if (op === "type") {
      if (!agm) { log.push("type(skip: no controller)"); continue; }
      const k = `t${ntok++}`; allTypedFor.set(k, cur);
      agm.setText(agm.state.text ? `${agm.state.text} ${k}` : k); log.push(`type ${k} @${cur}`);
    } else if (op === "send") {
      if (!agm) continue;
      if (!overlap && reqs.some((r) => r.state === "wait" && r.task === cur)) { log.push("send(skip: one in flight)"); continue; }
      log.push(`send @${cur} text="${agm.state.text}"`);
      agm.act("send").catch(() => {}); await settle();
    } else if (op === "ok" || op === "failr") {
      const w = reqs.filter((r) => r.state === "wait"); if (!w.length) continue;
      const r = w[Math.floor(R() * w.length)];
      log.push(`${op === "ok" ? "success" : "failure"} req${r.id} ${r.task} [${r.toks}]`);
      if (op === "ok") { r.state = "ok"; r.res({}); } else { r.state = "fail"; const e = new Error("x"); e.code = "busy"; r.rej(e); }
      await settle();
    } else if (op === "close") { log.push("close(drop controller)"); drop(); }
    else if (op === "change") { cur = cur === "A" ? "B" : "A"; log.push(`change -> ${cur}`); await ensure(cur); }
    else if (op === "back") { log.push(`ensure ${cur}`); await ensure(cur); }
    else if (op === "tick") { log.push("timers"); const ts = timers; timers = []; ts.forEach((h) => h.f()); }
    else if (op === "reload") {
      log.push("reload"); drafts.flush(); for (const r of reqs) if (r.state === "wait") r.state = "dead";
      drop(); drafts = mkDrafts(); reqs = reqs.filter((r) => r.state !== "wait" || true);
      await ensure(cur);
    }
    check(`after ${op}`);
  }
}


const SEEDS = 300, STEPS = 40;
async function many(overlap) {
  const bad = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    try { await run(seed, STEPS, { overlap }); } catch (e) { bad.push(e.message.split("\n").slice(0, 12).join("\n")); }
  }
  return bad;
}
test("випадкові порядки подій: відправки однієї задачі не перекриваються — 0 збоїв оракула", async () => {
  const bad = await many(false);
  assert.equal(bad.length, 0, `${bad.length} із ${SEEDS} зерен; перший збій:\n${bad[0] ?? ""}`);
});
test("випадкові порядки подій: відправки однієї задачі ПЕРЕКРИВАЮТЬСЯ — 0 збоїв оракула", async () => {
  const bad = await many(true);
  assert.equal(bad.length, 0, `${bad.length} із ${SEEDS} зерен; перший збій:\n${bad[0] ?? ""}`);
});
