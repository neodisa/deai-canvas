import assert from "node:assert/strict";
import test from "node:test";
import { applyCells, locate, saveWithRev } from "../app/flow-save.js";

const raw = () => ({ version: 3, flows: [
  { id: "f", nodes: [{ id: "a", page: "x", pos: { col: 0, row: 0 }, extra: 1 }, { id: "b", page: "y" }], edges: [], keep: "me" },
  { id: "g", nodes: [{ id: "a", page: "x" }], edges: [] }] });
const REF_FB = { rawFlow: 0, rawNode: 1, flowId: "f", nodeId: "b", synth: false };
const REF_FA = { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "a", synth: false };

test("applyCells пише pos у ПОТРІБНИЙ вузол (а не в однойменний з іншого флоу) і не чіпає решту", () => {
  const r = applyCells(raw(), [{ ref: REF_FB, cell: { col: 2, row: 1 } }]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.raw.flows[0].nodes[1].pos, { col: 2, row: 1 });
  assert.equal(r.raw.flows[1].nodes[0].pos, undefined);
  assert.equal(r.raw.flows[0].keep, "me");
  assert.equal(r.raw.flows[0].nodes[0].extra, 1);
});

test("applyCells не мутує вхід (глибока копія): невдалий запис не лишає привида", () => {
  const input = raw();
  applyCells(input, [{ ref: REF_FB, cell: { col: 2, row: 1 } }]);
  assert.equal(input.flows[0].nodes[1].pos, undefined);
});

test("applyCells: обмін — обидві клітинки лягають разом; вузол, якого нема, — нічого не пишеться", () => {
  const r = applyCells(raw(), [{ ref: REF_FA, cell: { col: 1, row: 0 } }, { ref: REF_FB, cell: { col: 0, row: 0 } }]);
  assert.deepEqual([r.raw.flows[0].nodes[0].pos, r.raw.flows[0].nodes[1].pos], [{ col: 1, row: 0 }, { col: 0, row: 0 }]);
  const bad = applyCells(raw(), [{ ref: REF_FB, cell: { col: 5, row: 5 } }, { ref: { ...REF_FB, rawNode: 7, nodeId: "zzz" }, cell: { col: 0, row: 0 } }]);
  assert.equal(bad.ok, false);
  assert.equal(bad.raw, null);
});

test("locate: індекс зсунувся (агент дописав вузол попереду) — знаходимо за id", () => {
  const r = raw();
  r.flows[0].nodes.unshift({ id: "new", page: "z" });
  assert.deepEqual(locate(r, REF_FB), { flow: r.flows[0], node: r.flows[0].nodes[2] });
});

test("locate: смуга v1 без id (synth) шукається за індексом смуги й id вузла", () => {
  const r = { flows: [{ nodes: [{ id: "a", page: "x" }] }] };
  assert.ok(locate(r, { rawFlow: 0, rawNode: 0, flowId: "lane-1", nodeId: "a", synth: true }));
  assert.equal(locate(r, { rawFlow: 0, rawNode: 0, flowId: "lane-1", nodeId: "q", synth: true }), null);
});

test("locate: смуга v1 з ПОВТОРНИМ id (вигаданий `lane-3`) — лише за індексом смуги; без synth не знайти", () => {
  const r = { flows: [{ id: "x", nodes: [{ id: "a", page: "p" }] }, { id: "x", nodes: [{ id: "b", page: "q" }] }] };
  const ref = { rawFlow: 1, rawNode: 0, flowId: "lane-3", nodeId: "b", synth: true };
  assert.equal(locate(r, ref).node, r.flows[1].nodes[0]);
  assert.equal(locate(r, { ...ref, synth: false }), null, "без synth з readFlows запис у такі смуги тихо не працював би (C1)");
});

test("v1-файл лишається v1: applyCells НЕ додає version", () => {
  const r = applyCells({ flows: [{ id: "f", nodes: [{ id: "a", page: "x" }] }] },
    [{ ref: { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "a", synth: false }, cell: { col: 1, row: 1 } }]);
  assert.equal("version" in r.raw, false);
});

const ok = (rev) => ({ status: 200, body: { ok: true, rev } });
const stale = (rev) => ({ status: 409, body: { ok: false, code: "stale", rev } });

test("saveWithRev: успіх з першого разу — новий rev, один запит", async () => {
  const sent = [];
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }],
    send: async (flow, rev) => { sent.push(rev); return ok("r2"); }, read: async () => { throw new Error("не мало читати"); } });
  assert.deepEqual([r.ok, r.rev, sent], [true, "r2", ["r1"]]);
});

test("saveWithRev: 409 → перечитати → накласти на СВІЖИЙ файл → записати з новим rev; дописане агентом не губиться", async () => {
  const fresh = raw();
  fresh.flows.push({ id: "agent-added", nodes: [], edges: [] });
  const sent = [];
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }],
    send: async (flow, rev) => { sent.push({ rev, ids: flow.flows.map((f) => f.id), pos: flow.flows[0].nodes[1].pos }); return sent.length === 1 ? stale("r9") : ok("r10"); },
    read: async () => ({ flow: fresh, rev: "r9" }) });
  assert.equal(r.ok, true);
  assert.deepEqual(sent[1], { rev: "r9", ids: ["f", "g", "agent-added"], pos: { col: 2, row: 0 } });
});

test("saveWithRev: вузол зник між читанням і записом — reason missing, файл не пишемо", async () => {
  const fresh = raw(); fresh.flows[0].nodes.pop();
  let writes = 0;
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }],
    send: async () => { writes += 1; return stale("r9"); }, read: async () => ({ flow: fresh, rev: "r9" }) });
  assert.deepEqual([r.ok, r.reason, writes], [false, "missing", 1]);
});

test("saveWithRev: другий 409 поспіль — reason stale; файл нечитний — reason unreadable; downgrade — без повтору", async () => {
  const base = { raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }] };
  assert.equal((await saveWithRev({ ...base, send: async () => stale("r9"), read: async () => ({ flow: raw(), rev: "r9" }) })).reason, "stale");
  assert.equal((await saveWithRev({ ...base, send: async () => stale("r9"), read: async () => ({ flow: null, rev: "r9", error: "битий" }) })).reason, "unreadable");
  let reads = 0;
  const d = await saveWithRev({ ...base, send: async () => ({ status: 409, body: { ok: false, code: "downgrade", rev: "r1" } }), read: async () => { reads += 1; } });
  assert.deepEqual([d.reason, reads], ["downgrade", 0]);
});

test("saveWithRev: помилка диска (ok:false без code) — reason error з текстом сервера", async () => {
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }],
    send: async () => ({ status: 200, body: { ok: false, error: "диск повний" } }), read: async () => null });
  assert.deepEqual([r.ok, r.reason, r.message], [false, "error", "диск повний"]);
});

test("saveWithRev: рівно ДВА запити на два 409 поспіль — третього шансу немає, навіть якщо він пройшов би", async () => {
  let sends = 0;
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }],
    send: async () => { sends += 1; return sends < 3 ? stale(`r${sends}`) : ok("r9"); },
    read: async () => ({ flow: raw(), rev: "r5" }) });
  assert.deepEqual([r.ok, r.reason, sends], [false, "stale", 2]);
});
