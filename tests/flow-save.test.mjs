import assert from "node:assert/strict";
import test from "node:test";
import { applyCells, locate, locateEdge, locateFlow, locateNode, locateState, saveWithRev } from "../app/flow-save.js";

const raw = () => ({ version: 3, flows: [
  { id: "f", nodes: [{ id: "a", page: "x", pos: { col: 0, row: 0 }, extra: 1 }, { id: "b", page: "y" }], edges: [], keep: "me" },
  { id: "g", nodes: [{ id: "a", page: "x" }], edges: [] }] });
const REF_FB = { rawFlow: 0, rawNode: 1, flowId: "f", nodeId: "b", page: "y", synth: false };
const REF_FA = { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "a", page: "x", synth: false };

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
  const bad = applyCells(raw(), [{ ref: REF_FB, cell: { col: 5, row: 5 } }, { ref: { ...REF_FB, rawNode: 7, nodeId: "zzz", page: "y" }, cell: { col: 0, row: 0 } }]);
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
  assert.ok(locate(r, { rawFlow: 0, rawNode: 0, flowId: "lane-1", nodeId: "a", page: "x", synth: true }));
  assert.equal(locate(r, { rawFlow: 0, rawNode: 0, flowId: "lane-1", nodeId: "q", page: "x", synth: true }), null);
});

test("locate: смуга v1 з ПОВТОРНИМ id (вигаданий `lane-3`) — лише за індексом смуги; без synth не знайти", () => {
  const r = { flows: [{ id: "x", nodes: [{ id: "a", page: "p" }] }, { id: "x", nodes: [{ id: "b", page: "q" }] }] };
  const ref = { rawFlow: 1, rawNode: 0, flowId: "lane-3", nodeId: "b", page: "q", synth: true };
  assert.equal(locate(r, ref).node, r.flows[1].nodes[0]);
  assert.equal(locate(r, { ...ref, synth: false }), null, "без synth з readFlows запис у такі смуги тихо не працював би (C1)");
});

test("locate: вузол без сторінки (Старт/Фініш/рішення) — ref.page === null знаходить його; page undefined — «поле забули», null", () => {
  const r = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end", page: null }, { id: "p", page: "x" }], edges: [] }] };
  const ref = (nodeId, page) => ({ rawFlow: 0, rawNode: 0, flowId: "f", nodeId, page, synth: false });
  assert.equal(locate(r, ref("s", null)).node, r.flows[0].nodes[0]);
  assert.equal(locate(r, ref("e", null)).node, r.flows[0].nodes[1], "page: null у файлі — теж «без сторінки»");
  assert.equal(locate(r, ref("s", undefined)), null, "undefined — забуте поле, відмова");
  assert.equal(locate(r, ref("p", null)), null, "вузол ЗІ сторінкою не знаходиться як безсторінковий");
  assert.equal(locate(r, ref("s", "x")), null, "безсторінковий не знаходиться за чужою сторінкою");
});

test("locate: безсторінковий вузол із повторним id — двозначність, null", () => {
  const r = { flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "s", kind: "end" }], edges: [] }] };
  assert.equal(locate(r, { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "s", page: null, synth: false }), null);
});

test("applyCells пише pos у безсторінковий вузол", () => {
  const r = applyCells({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }], edges: [] }] },
    [{ ref: { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "s", page: null, synth: false }, cell: { col: 3, row: 1 } }]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.raw.flows[0].nodes[0].pos, { col: 3, row: 1 });
});

test("v1-файл лишається v1: applyCells НЕ додає version", () => {
  const r = applyCells({ flows: [{ id: "f", nodes: [{ id: "a", page: "x" }] }] },
    [{ ref: { rawFlow: 0, rawNode: 0, flowId: "f", nodeId: "a", page: "x", synth: false }, cell: { col: 1, row: 1 } }]);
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

/* Особа вузла — id ТА page, а не індекс: агент дописує флоу й вузли попереду (J1). */
test("locate J1: цілий флоу дописано НА ПОЧАТОК — вузол знайдено в своїй смузі, а не в тій, що стала на старий індекс", () => {
  const r = raw();
  // Дописаний попереду флоу має вузол із ТИМ САМИМ id й page: за індексом (rawFlow 0, rawNode 1) це «b»/«y» чужої смуги.
  r.flows.unshift({ id: "intruder", nodes: [{ id: "x0", page: "p" }, { id: "b", page: "y" }], edges: [] });
  const hit = locate(r, REF_FB);
  assert.equal(hit.flow.id, "f");
  const ap = applyCells(r, [{ ref: REF_FB, cell: { col: 3, row: 3 } }]);
  assert.deepEqual(ap.raw.flows[1].nodes[1].pos, { col: 3, row: 3 });
  assert.equal(ap.raw.flows[0].nodes[1].pos, undefined, "позиція не мусить лягти в чужу смугу на старому індексі");
});

test("locate: той самий id вузла, але ІНША сторінка — відмова, не запис у чужий вузол", () => {
  const r = raw();
  r.flows[0].nodes[1].page = "other";
  assert.equal(locate(r, REF_FB), null);
});

test("locate: дубль id смуги — двозначність, відмова (навіть якщо індекс збігається)", () => {
  const r = raw();
  r.flows.unshift({ id: "f", nodes: [{ id: "b", page: "y" }], edges: [] });
  assert.equal(locate(r, REF_FB), null);
});

test("locate: дубль id вузла в смузі — відмова", () => {
  const r = raw();
  r.flows[0].nodes.push({ id: "b", page: "y" });
  assert.equal(locate(r, REF_FB), null);
});

test("locate: nodeId чи page не задано — відмова (undefined не збігається з відсутнім полем)", () => {
  const r = { version: 3, flows: [{ id: "f", nodes: [{ page: "y" }, { id: "b" }], edges: [] }] };
  assert.equal(locate(r, { ...REF_FB, nodeId: undefined }), null);
  assert.equal(locate(r, { ...REF_FB, page: undefined }), null);
  assert.equal(applyCells(r, [{ ref: { ...REF_FB, nodeId: undefined }, cell: { col: 1, row: 1 } }]).ok, false);
});

test("locate: synth-смуга — індекс смуги, але id+page вузла мусять збігтись", () => {
  const r = { flows: [{ nodes: [{ id: "a", page: "x" }] }] };
  const ref = { rawFlow: 0, rawNode: 0, flowId: "lane-1", nodeId: "a", page: "x", synth: true };
  assert.ok(locate(r, ref));
  assert.equal(locate(r, { ...ref, page: "other" }), null);
  assert.equal(locate(r, { ...ref, rawFlow: 3 }), null);
});

/* J8: повтор лише на `409 stale`. */
test("saveWithRev J8: інший 409 (не stale) і інші статуси з code stale — без повтору", async () => {
  const base = { raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }] };
  for (const resp of [
    { status: 409, body: { ok: false, code: "other", error: "x" } },
    { status: 409, body: { ok: false, error: "x" } },
    { status: 500, body: { ok: false, code: "stale", rev: "r9" } },
    { status: 400, body: { ok: false, code: "missing-rev" } },
  ]) {
    let sends = 0, reads = 0;
    const r = await saveWithRev({ ...base, send: async () => { sends += 1; return resp; }, read: async () => { reads += 1; return { flow: raw(), rev: "r9" }; } });
    assert.deepEqual([r.ok, r.reason, sends, reads], [false, "error", 1, 0], JSON.stringify(resp));
  }
});

/* ═══ Т-Б4a: особа цілі (locateFlow / locateNode / locateEdge / locateState) ═══ */
const raw3 = () => ({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "a", page: "welcome" }, { id: "d", kind: "decision", label: "?" },
  { id: "n1", label: "Нова", draft: true }, { id: "dup", kind: "end" }, { id: "dup", kind: "end" }, { id: "b", page: "home", states: [{ id: "s1", page: "x" }] }],
  edges: [{ from: "x", to: "y" }, { from: "a", to: "b", el: "go" }, { from: "a", to: "b", el: "go", kind: "when" }] }, { id: "f", nodes: [], edges: [] }] });

test("б: locateNode — вузол без сторінки знаходиться за id+kind; з page — за id+page; дубль id і невідповідність → null", () => {
  const r = raw3(); r.flows.pop();
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "s", kind: "start" }).node, r.flows[0].nodes[0]);
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "d", kind: "decision" }).node, r.flows[0].nodes[2]);
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "n1", kind: "screen" }).node, r.flows[0].nodes[3], "вузол-чернетка без page: kind=screen");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a", page: "welcome" }).node, r.flows[0].nodes[1]);
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a", page: "home" }), null, "id збігся, page — ні: чужий вузол");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "s", kind: "end" }), null);
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "dup", kind: "end" }), null, "дубль id — двозначність");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a" }), null, "ні page, ні kind — не шукаємо");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a", kind: "screen" }), null, "вузол ІЗ сторінкою за самим kind не знаходиться");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a", page: "welcome", kind: "decision" }), null, "kind, якщо заданий, мусить збігтись і зі сторінкою");
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "", kind: "start" }), null);
  assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: undefined, kind: "start" }), null);
  assert.equal(locateNode(r, { flowId: "zzz", rawFlow: 0, nodeId: "s", kind: "start" }), null, "флоу з таким id нема");
});

test("б: locateNode і locate (етап А) однаково знаходять вузол для КОЖНОГО вузла з page (паритет); page:null — як у locate", () => {
  const r = raw3(); r.flows.pop();
  r.flows[0].nodes = r.flows[0].nodes.filter((n) => n.id !== "dup");
  for (const [i, n] of r.flows[0].nodes.entries()) {
    for (const page of [n.page, "other", null, undefined, 5, 0, false, {}, [], ""]) {
      const ref = { flowId: "f", rawFlow: 0, rawNode: i, nodeId: n.id, page, synth: false };
      const a = locate(r, ref), b = locateNode(r, ref);
      if (page === undefined) { assert.equal(a, null); assert.equal(b, null); continue; }
      assert.equal(b?.node ?? null, a?.node ?? null, `${n.id}/${JSON.stringify(page)}`);
    }
  }
});

test("б: locateFlow — рівно один; дубль id → null; смуга v1 без id — за індексом", () => {
  assert.equal(locateFlow(raw3(), { flowId: "f", rawFlow: 0 }), null, "в raw3 два флоу з id f");
  const r = raw3(); r.flows.pop();
  assert.equal(locateFlow(r, { flowId: "f", rawFlow: 0 }), r.flows[0]);
  assert.equal(locateFlow(r, { flowId: "g", rawFlow: 0 }), null);
  const v1 = { flows: [{ nodes: [], edges: [] }, { nodes: [], edges: [] }] };
  assert.equal(locateFlow(v1, { flowId: "lane-2", rawFlow: 1, synth: true }), v1.flows[1]);
  assert.equal(locateFlow(v1, { flowId: "lane-2", rawFlow: 5, synth: true }), null);
});

test("б: locateEdge — за індексом із перевіркою from/to/el; зсув індексів — за ними ж; kind ігнорується; нема — null", () => {
  const r = raw3(); r.flows.pop();
  const ref = { flowId: "f", rawFlow: 0, rawEdge: 1, from: "a", to: "b", el: "go" };
  assert.equal(locateEdge(r, ref).edge, r.flows[0].edges[1]);
  r.flows[0].edges.unshift({ from: "new", to: "n" });
  assert.equal(locateEdge(r, ref).edge, r.flows[0].edges[2], "індекс зсунувся — знайшли за from/to/el");
  assert.equal(locateEdge(r, { ...ref, kind: "when" }).edge, r.flows[0].edges[2], "kind не входить у особу: це поле, яке править сама правка");
  assert.equal(locateEdge(r, { ...ref, el: "other" }), null);
  assert.equal(locateEdge(r, { ...ref, from: undefined }), null);
  assert.equal(locateEdge(r, { ...ref, rawEdge: 99, from: "x", to: "y", el: undefined }).edge, r.flows[0].edges[1], "індекс поза межами — знайшли за from/to");
  assert.equal(locateEdge(r, { ...ref, rawEdge: 99, from: "q", to: "y", el: undefined }), null);
  assert.equal(locateEdge(r, { ...ref, rawEdge: 0, from: "new", to: "n", el: "" }).edge, r.flows[0].edges[0], "el:\"\" ≡ без el");
});

test("б: locateState — рівно один стан у вузлі; page, якщо задано, мусить збігтись", () => {
  const r = raw3(); r.flows.pop();
  const base = { flowId: "f", rawFlow: 0, nodeId: "b", page: "home", stateId: "s1" };
  assert.equal(locateState(r, base).state, r.flows[0].nodes[6].states[0]);
  assert.equal(locateState(r, { ...base, page: "zzz" }), null);
  assert.equal(locateState(r, { ...base, stateId: "nope" }), null);
  assert.equal(locateState(r, { ...base, stateId: undefined }), null);
  r.flows[0].nodes[6].states.push({ id: "s1", page: "y" });
  assert.equal(locateState(r, base), null, "дубль id стану — двозначність");
});

test("б: locateEdge — два однакові ребра: індекс rawEdge розрізняє їх (без індексу — перше)", () => {
  const r = { version: 3, flows: [{ id: "f", nodes: [], edges: [{ from: "a", to: "b" }, { from: "a", to: "b" }] }] };
  const ref = { flowId: "f", rawFlow: 0, from: "a", to: "b" };
  assert.equal(locateEdge(r, { ...ref, rawEdge: 1 }).index, 1);
  assert.equal(locateEdge(r, { ...ref, rawEdge: 0 }).index, 0);
  assert.equal(locateEdge(r, ref).index, 0, "без індексу — перше ребро");
});

test("б: locateNode — не рядкова непорожня page (5, 0, false, {}, []) — це «задана сторінка», а не «сторінки нема» (паритет із locate)", () => {
  const r = raw3(); r.flows.pop();
  for (const page of [5, 0, false, {}, []]) {
    assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "s", page, kind: "start" }), null, `вузол без сторінки не знаходиться за page=${JSON.stringify(page)}`);
    assert.equal(locateNode(r, { flowId: "f", rawFlow: 0, nodeId: "a", page }), null);
  }
  const w = raw3(); w.flows.pop(); w.flows[0].nodes[1].page = 0;
  assert.equal(locateNode(w, { flowId: "f", rawFlow: 0, nodeId: "a", page: 0 })?.node, w.flows[0].nodes[1], "збіг за значенням — знайдено, як у locate");
});

test("M11: locateEdge — застарілий rawEdge вказує на ребро з тим самим from, але іншим to → не збігається, шукаємо далі за from/to", () => {
  const r = { version: 3, flows: [{ id: "f", nodes: [], edges: [{ from: "a", to: "x" }, { from: "a", to: "b" }] }] };
  const hit = locateEdge(r, { flowId: "f", rawFlow: 0, rawEdge: 0, from: "a", to: "b" });
  assert.equal(hit.index, 1);
  assert.equal(hit.edge, r.flows[0].edges[1]);
  assert.equal(locateEdge(r, { flowId: "f", rawFlow: 0, rawEdge: 0, from: "a", to: "zzz" }), null, "жодного a→zzz");
});

/* ═══ Т-Б5a: saveWithRev({apply, history}) — запис із наміром, історією й чесною класифікацією збою ═══ */
const FLOW_A = () => ({ version: 3, flows: [{ id: "f", nodes: [], edges: [] }] });

test("б: saveWithRev з apply — на 409 той самий apply накладається на СВІЖИЙ файл; history їде в обох спробах; failure apply → reason, нічого не пишемо", async () => {
  const fresh = { version: 3, flows: [{ id: "f", nodes: [], edges: [] }, { id: "agent", nodes: [], edges: [] }] };
  const sent = [];
  const apply = (raw) => ({ ok: true, raw: { ...raw, marker: raw.flows.length } });
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply, history: "підпис ребра",
    send: async (flow, rev, extra) => { sent.push([flow.marker, rev, extra.history]); return sent.length === 1 ? { status: 409, body: { ok: false, code: "stale", rev: "r9" } } : { status: 200, body: { ok: true, rev: "r10" } }; },
    read: async () => ({ flow: fresh, rev: "r9" }) });
  assert.deepEqual([r.ok, sent], [true, [[1, "r1", "підпис ребра"], [2, "r9", "підпис ребра"]]], "друга спроба бачить файл агента (2 флоу)");
  const bad = await saveWithRev({ raw: {}, rev: "r1", apply: () => ({ ok: false, reason: "no-node" }), send: async () => { throw new Error("не мало слати"); }, read: async () => null });
  assert.deepEqual([bad.ok, bad.reason, bad.uncertain], [false, "no-node", false]);
});

test("б: класифікація збою — певні (uncertain:false) і непевні (true); send/read, що кидають, не вилітають", async () => {
  const run = (send, read = async () => null) => saveWithRev({ raw: { version: 3, flows: [] }, rev: "r", apply: (raw) => ({ ok: true, raw }), send, read });
  const u = async (send, read) => { const r = await run(send, read); return [r.ok, r.reason, r.uncertain]; };
  assert.deepEqual(await u(async () => ({ status: 409, body: { ok: false, code: "downgrade", rev: "r" } })), [false, "downgrade", false]);
  assert.deepEqual(await u(async () => ({ status: 409, body: { ok: false, code: "stale", rev: "r2" } }), async () => ({ flow: { version: 3, flows: [] }, rev: "r2" })), [false, "stale", false], "двічі stale → певна відмова");
  assert.deepEqual(await u(async () => ({ status: 400, body: { ok: false, code: "missing-rev" } })), [false, "error", false], "4xx із кодом — сервер сказав «ні»");
  assert.deepEqual(await u(async () => { throw new Error("мережа"); }), [false, "error", true], "виняток fetch — НЕ знаємо, чи ліг запис");
  assert.deepEqual(await u(async () => ({ status: 502, body: null })), [false, "error", true]);
  assert.deepEqual(await u(async () => ({ status: 200, body: { ok: false, error: "диск" } })), [false, "error", true], "ok:false без коду від сервера, що міг частково записати");
  assert.deepEqual(await u(async () => ({ status: 409, body: { ok: false, code: "stale", rev: "r2" } }), async () => { throw new Error("мережа"); }), [false, "unreadable", true]);
});

test("б: непевні межі — 5xx із кодом, 409 без коду, status 0 із кодом (мережа), тіло не обʼєкт, send без відповіді; 4xx з іншим кодом — певна", async () => {
  const run = async (resp) => { const r = await saveWithRev({ raw: FLOW_A(), rev: "r", apply: (raw) => ({ ok: true, raw }), send: async () => resp, read: async () => null }); return [r.ok, r.reason, r.uncertain]; };
  assert.deepEqual(await run({ status: 500, body: { ok: false, code: "stale", rev: "r9" } }), [false, "error", true], "5xx навіть із кодом — сервер міг упасти після запису");
  assert.deepEqual(await run({ status: 409, body: { ok: false, error: "x" } }), [false, "error", true], "409 без коду — не знаємо, що це");
  assert.deepEqual(await run({ status: 0, body: { ok: false, code: "ECONN", error: "мережа" } }), [false, "error", true], "status 0 (fetch кинув) — навіть із кодом");
  assert.deepEqual(await run({ status: 200, body: "html" }), [false, "error", true], "тіло не обʼєкт");
  assert.deepEqual(await run({ status: 200, body: null }), [false, "error", true]);
  assert.deepEqual(await run(undefined), [false, "error", true], "send повернув нічого");
  assert.deepEqual(await run({ status: 400, body: { ok: false, code: "bad-flow" } }), [false, "error", false]);
  assert.deepEqual(await run({ status: 409, body: { ok: false, code: "other", error: "x" } }), [false, "error", false]);
  assert.deepEqual(await run({ status: 409, body: { ok: false, code: "downgrade" } }), [false, "downgrade", false]);
  assert.deepEqual(await run({ status: 200, body: { ok: true, rev: "r2" } }).then((x) => x.slice(0, 1)), [true], "контроль: успіх лишається успіхом");
});

test("б: другий apply — на СВІЖОМУ файлі, і саме його результат (edit/prev) повертається; успіх несе applied з усіма полями apply", async () => {
  const fresh = { version: 3, flows: [{ id: "f", nodes: [], edges: [] }, { id: "agent", nodes: [], edges: [] }] };
  let n = 0;
  const apply = (raw) => { n += 1; return { ok: true, raw: { ...raw, tag: `a${n}` }, edit: { kind: "add-edge", prev: { shifted: raw.flows.length } }, focus: { type: "edge", id: "e" } }; };
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply, history: "h",
    send: async (flow) => (flow.tag === "a1" ? { status: 409, body: { ok: false, code: "stale", rev: "r9" } } : { status: 200, body: { ok: true, rev: "r10" } }),
    read: async () => ({ flow: fresh, rev: "r9" }) });
  assert.deepEqual([r.ok, r.rev, r.raw.tag, r.applied.edit.prev, r.applied.focus], [true, "r10", "a2", { shifted: 2 }, { type: "edge", id: "e" }], "запис журналу будується з ДРУГОЇ спроби (prev.shifted за свіжим файлом)");
});

test("б: apply, що відмовив на СВІЖОМУ файлі після 409 — певна відмова з усіма полями відмови (напр. node), записано нічого", async () => {
  let writes = 0, calls = 0;
  const apply = (raw) => { calls += 1; return calls === 1 ? { ok: true, raw } : { ok: false, reason: "dup-screen", node: "n7", message: "m" }; };
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply,
    send: async () => { writes += 1; return { status: 409, body: { ok: false, code: "stale", rev: "r9" } }; }, read: async () => ({ flow: FLOW_A(), rev: "r9" }) });
  assert.deepEqual([r.ok, r.reason, r.node, r.message, r.uncertain, writes], [false, "dup-screen", "n7", "m", false, 1]);
});

test("б: apply, що кидає, не вилітає — певна відмова, send не викликано", async () => {
  let sends = 0;
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply: () => { throw new Error("бум"); }, send: async () => { sends += 1; return { status: 200, body: { ok: true, rev: "x" } }; }, read: async () => null });
  assert.deepEqual([r.ok, r.reason, r.uncertain, sends], [false, "bad-intent", false, 0]);
});

test("б: apply без reason → reason bad-intent (не undefined)", async () => {
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply: () => ({ ok: false }), send: async () => { throw new Error("x"); }, read: async () => null });
  assert.deepEqual([r.ok, r.reason, r.uncertain], [false, "bad-intent", false]);
});

test("б: коли є apply — changes ігнорується (клітинки не накладаються)", async () => {
  const seen = [];
  const r = await saveWithRev({ raw: raw(), rev: "r1", apply: (x) => ({ ok: true, raw: x }), changes: [{ ref: REF_FB, cell: { col: 9, row: 9 } }],
    send: async (flow) => { seen.push(flow.flows[0].nodes[1].pos); return ok("r2"); }, read: async () => null });
  assert.deepEqual([r.ok, seen], [true, [undefined]]);
});

test("б: history — лише коли задано непорожній рядок; без нього send отримує обʼєкт без ключа history; шлях changes (етап А) без змін", async () => {
  const extras = [];
  const send = async (flow, rev, extra) => { extras.push(extra); return ok("r2"); };
  const ap = (x) => ({ ok: true, raw: x });
  await saveWithRev({ raw: raw(), rev: "r", apply: ap, send, read: async () => null });
  await saveWithRev({ raw: raw(), rev: "r", apply: ap, history: "", send, read: async () => null });
  await saveWithRev({ raw: raw(), rev: "r", apply: ap, history: 5, send, read: async () => null });
  await saveWithRev({ raw: raw(), rev: "r", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }], history: "h", send, read: async () => null });
  assert.deepEqual(extras.map((e) => Object.keys(e)), [[], [], [], ["history"]]);
  const r = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }], send: async () => ok("r2"), read: async () => null });
  assert.deepEqual(Object.keys(r).sort(), ["ok", "raw", "rev"], "результат успіху етапу А — як і був");
  const miss = await saveWithRev({ raw: raw(), rev: "r1", changes: [{ ref: { ...REF_FB, nodeId: "zzz" }, cell: { col: 1, row: 1 } }], send: async () => { throw new Error("x"); }, read: async () => null });
  assert.deepEqual([miss.ok, miss.reason, miss.uncertain, "missing" in miss && typeof miss.missing], [false, "missing", false, false], "шлях changes: missing, певна, без витоку ref");
});

test("б: send/read, що кидають, — і на шляху changes (етап А) не вилітають", async () => {
  const base = { raw: raw(), rev: "r", changes: [{ ref: REF_FB, cell: { col: 2, row: 0 } }] };
  const a = await saveWithRev({ ...base, send: async () => { throw new Error("мережа"); }, read: async () => null });
  assert.deepEqual([a.ok, a.reason, a.uncertain, a.message], [false, "error", true, "мережа"]);
  const b = await saveWithRev({ ...base, send: async () => stale("r9"), read: async () => { throw new Error("диск"); } });
  assert.deepEqual([b.ok, b.reason, b.uncertain], [false, "unreadable", true]);
});

test("б: read повернув не-обʼєкт після 409 — unreadable, певна (409 = сервер не писав)", async () => {
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r", apply: (x) => ({ ok: true, raw: x }), send: async () => stale("r9"), read: async () => ({ flow: null, rev: "r9", error: "битий" }) });
  assert.deepEqual([r.ok, r.reason, r.uncertain, r.message], [false, "unreadable", false, "битий"]);
});

test("б: рівно два send на два 409 з apply; повідомлення сервера й applied несе відмова після відправленої спроби", async () => {
  let sends = 0;
  const apply = (x) => ({ ok: true, raw: x, edit: { kind: "k", n: ++sends } });
  let s2 = 0;
  const r = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply, send: async () => { s2 += 1; return stale(`r${s2}`); }, read: async () => ({ flow: FLOW_A(), rev: "r5" }) });
  assert.deepEqual([r.ok, r.reason, r.uncertain, s2, r.applied.edit.n], [false, "stale", false, 2, 2], "applied — з ОСТАННЬОЇ відправленої спроби (для landed контролера)");
  const e = await saveWithRev({ raw: FLOW_A(), rev: "r1", apply: (x) => ({ ok: true, raw: x, edit: { kind: "k" } }), send: async () => { throw new Error("мережа"); }, read: async () => null });
  assert.deepEqual([e.reason, e.uncertain, e.applied.edit.kind], ["error", true, "k"], "непевна відмова теж несе, що саме слали");
});

test("б: порожній code не робить 4xx певним; downgrade поза 4xx — непевний; applied є на відмові із 4xx", async () => {
  const run = async (resp) => saveWithRev({ raw: FLOW_A(), rev: "r", apply: (x) => ({ ok: true, raw: x, edit: { kind: "k" } }), send: async () => resp, read: async () => null });
  const e = await run({ status: 400, body: { ok: false, code: "" } });
  assert.deepEqual([e.reason, e.uncertain], ["error", true], "code:\"\" — коду нема");
  const d = await run({ status: 200, body: { ok: false, code: "downgrade" } });
  assert.deepEqual([d.reason, d.uncertain], ["downgrade", true], "downgrade не з 4xx — не віримо");
  const c = await run({ status: 400, body: { ok: false, code: "bad-flow", error: "x" } });
  assert.deepEqual([c.uncertain, c.applied.edit.kind, c.message], [false, "k", "x"], "applied і message — на певній відмові сервера");
});
/* Еквівалентні мутанти (задокументовано, тест не дописуємо):
   — `attempt < 2` → `attempt < 3`: межу повторів тримає ЯВНА гілка `attempt === 1` (друге 409 → `stale`); цикл до 3 нічого не змінює. Мутація самої гілки
     (`attempt === 1` → `=== 2`) червона: тест «рівно ДВА запити на два 409 поспіль».
   — `const body = resp?.body` без перевірки на обʼєкт: рядок/число не мають ні `ok`, ні `code`, ні `error`, тож усі гілки йдуть так само (`null` теж безпечний через `?.`). */

/* ═══ Ревʼю Т-Б5a ═══ */
const THROWS = () => { throw new Error("boom"); };
const hostile = (over) => new Proxy({}, { get: THROWS, ownKeys: THROWS, has: THROWS, getOwnPropertyDescriptor: THROWS, ...over });
const okAp = (x) => ({ ok: true, raw: x, edit: { kind: "k" } });
const swr = (o) => saveWithRev({ raw: FLOW_A(), rev: "r", apply: okAp, send: async () => ok("r2"), read: async () => ({ flow: FLOW_A(), rev: "r9" }), ...o });
const stale409 = { status: 409, body: { ok: false, code: "stale", rev: "r9" } };

test("Р1: saveWithRev не кидає на покручених результатах — apply (геттер, Proxy, spread) → певна відмова, send не викликано", async () => {
  for (const [name, res] of [
    ["геттер ok", { get ok() { throw new Error("ok"); } }],
    ["геттер raw", { ok: true, get raw() { throw new Error("raw"); } }],
    ["Proxy", hostile()],
    ["відмова зі spread, що кидає", { ok: false, reason: "x", get extra() { throw new Error("spread"); } }],
  ]) {
    let sends = 0;
    const r = await swr({ apply: () => res, send: async () => { sends += 1; return ok("r2"); } });
    assert.deepEqual([r.ok, r.reason, r.uncertain, sends], [false, "error", false, 0], name);
    assert.equal(typeof r.message, "string", name);
  }
});

test("Р1: send, що повернув покручену відповідь (геттер body/status, Proxy) → непевна відмова; applied лишається", async () => {
  for (const [name, resp] of [["геттер body", { status: 200, get body() { throw new Error("body"); } }], ["геттер status", { get status() { throw new Error("s"); }, body: null }], ["Proxy", hostile()],
    ["body.ok кидає", { status: 200, body: { get ok() { throw new Error("ok"); } } }]]) {
    const r = await swr({ send: async () => resp });
    assert.deepEqual([r.ok, r.reason, r.uncertain, r.applied?.edit.kind], [false, "error", true, "k"], name);
  }
});

test("Р1: read, що повернув покручений обʼєкт (геттер flow/rev, Proxy) → відмова без винятку, непевна (виняток після відправлення)", async () => {
  for (const [name, fresh, reason] of [["геттер flow", { get flow() { throw new Error("f"); }, rev: "r9" }, "error"], ["геттер rev", { flow: FLOW_A(), get rev() { throw new Error("r"); } }, "error"],
    ["Proxy (кидає вже на `await`, тобто це виняток read)", hostile(), "unreadable"]]) {
    const r = await swr({ send: async () => stale409, read: async () => fresh });
    assert.deepEqual([r.ok, r.reason, r.uncertain], [false, reason, true], name);
  }
});

test("Р1: помилка з геттером message, що кидає (send і apply) — не вилітає; виклик без аргумента й з null — теж", async () => {
  const bad = { get message() { throw new Error("m"); } };
  const a = await swr({ send: async () => { throw bad; } });
  assert.deepEqual([a.ok, a.reason, a.uncertain, a.message], [false, "error", true, undefined]);
  const b = await swr({ apply: () => { throw bad; } });
  assert.deepEqual([b.ok, b.reason, b.uncertain], [false, "bad-intent", false]);
  const c = await swr({ send: async () => stale409, read: async () => { throw bad; } });
  assert.deepEqual([c.reason, c.uncertain], ["unreadable", true]);
  for (const args of [[], [null], [undefined], [5]]) {
    const r = await saveWithRev(...args);
    assert.deepEqual([r.ok, typeof r.reason, r.uncertain], [false, "string", false], JSON.stringify(args));
  }
  const d = await swr({ send: undefined });
  assert.deepEqual([d.ok, d.reason], [false, "error"], "send не функція");
});

test("Р2: нема apply й нема (масиву) changes → bad-intent, певна, send не викликано; missing — лише коли вузла справді нема", async () => {
  for (const changes of [undefined, null, "", "x", {}, 5]) {
    let sends = 0;
    const r = await saveWithRev({ raw: raw(), rev: "r", changes, send: async () => { sends += 1; return ok("r2"); }, read: async () => null });
    assert.deepEqual([r.ok, r.reason, r.uncertain, sends], [false, "bad-intent", false, 0], String(changes));
  }
  const bad = await saveWithRev({ raw: raw(), rev: "r", changes: [{ cell: { col: 1, row: 1 } }], send: async () => ok("r2"), read: async () => null });
  assert.deepEqual([bad.reason, bad.uncertain], ["bad-intent", false], "елемент без ref — не «вузла нема»");
  const miss = await saveWithRev({ raw: raw(), rev: "r", changes: [{ ref: { ...REF_FB, nodeId: "zzz" }, cell: { col: 1, row: 1 } }], send: async () => ok("r2"), read: async () => null });
  assert.deepEqual([miss.reason, miss.uncertain], ["missing", false]);
});

test("Р3: кожна спроба send отримує СВІЙ обʼєкт extra: мутація третього аргумента в спробі 1 не псує спробу 2", async () => {
  const seen = [];
  const r = await swr({ history: "h", send: async (_f, _r, extra) => { seen.push({ ...extra }); extra.history = "ЗІПСОВАНО"; extra.junk = 1; return seen.length === 1 ? stale409 : ok("r10"); } });
  assert.equal(r.ok, true);
  assert.deepEqual(seen, [{ history: "h" }, { history: "h" }]);
});

test("Р4: body.ok === true без рядкового rev → ok:true, rev:\"\" (ніколи undefined/число)", async () => {
  for (const body of [{ ok: true }, { ok: true, rev: 5 }, { ok: true, rev: null }, { ok: true, rev: ["r"] }]) {
    const r = await swr({ send: async () => ({ status: 200, body }) });
    assert.deepEqual([r.ok, r.rev], [true, ""], JSON.stringify(body));
  }
  assert.equal((await swr({ send: async () => ({ status: 200, body: { ok: true, rev: "q7" } }) })).rev, "q7");
});

test("Р5: після 409 read повернув флоу без рядкового rev → unreadable, певна, другого send нема", async () => {
  for (const fresh of [{ flow: FLOW_A() }, { flow: FLOW_A(), rev: 5 }, { flow: FLOW_A(), rev: null }]) {
    let sends = 0;
    const r = await swr({ send: async () => { sends += 1; return stale409; }, read: async () => fresh });
    assert.deepEqual([r.ok, r.reason, r.uncertain, sends], [false, "unreadable", false, 1], JSON.stringify(fresh));
  }
  const empty = await swr({ send: async (_f, rev) => (rev === "r" ? stale409 : ok("r5")), read: async () => ({ flow: FLOW_A(), rev: "" }) });
  assert.equal(empty.ok, true, "rev \"\" — це рядок (файл зник): пишемо");
});

test("Р6a: відмова apply, що несе й raw, send НЕ викликає", async () => {
  let sends = 0;
  const r = await swr({ apply: () => ({ ok: false, reason: "x", raw: FLOW_A(), node: "n1" }), send: async () => { sends += 1; return ok("r2"); } });
  assert.deepEqual([r.ok, r.reason, r.node, r.uncertain, sends, "raw" in r], [false, "x", "n1", false, 0, false]);
  const r2 = await swr({ apply: () => ({ ok: "yes", raw: FLOW_A() }), send: async () => { sends += 1; return ok("r2"); } });
  assert.deepEqual([r2.ok, r2.reason, sends], [false, "bad-intent", 0], "ok не рівно true — не успіх");
});

test("Р6b/c: downgrade зі статусом 500 чи 399 — непевний; 200 {ok:false, code} — непевний; 4xx із кодом — певна", async () => {
  const run = async (status, body) => { const r = await swr({ send: async () => ({ status, body }) }); return [r.reason, r.uncertain]; };
  assert.deepEqual(await run(500, { ok: false, code: "downgrade" }), ["downgrade", true]);
  assert.deepEqual(await run(399, { ok: false, code: "downgrade" }), ["downgrade", true]);
  assert.deepEqual(await run(400, { ok: false, code: "downgrade" }), ["downgrade", false]);
  assert.deepEqual(await run(499, { ok: false, code: "downgrade" }), ["downgrade", false]);
  assert.deepEqual(await run(200, { ok: false, code: "x" }), ["error", true], "200 з кодом — не 4xx: непевна");
  assert.deepEqual(await run(399, { ok: false, code: "x" }), ["error", true]);
  assert.deepEqual(await run(500, { ok: false, code: "x" }), ["error", true]);
  assert.deepEqual(await run(499, { ok: false, code: "x" }), ["error", false]);
  assert.deepEqual(await run(400, { ok: false, code: "x" }), ["error", false]);
});

test("Р7: 503 busy — певна відмова (замок не взято); 503 без/з іншим кодом, 500 busy — непевні; загальна відмова несе code сервера", async () => {
  const run = async (status, body) => { const r = await swr({ send: async () => ({ status, body }) }); return [r.reason, r.uncertain, r.code]; };
  assert.deepEqual(await run(503, { ok: false, code: "busy" }), ["error", false, "busy"]);
  assert.deepEqual(await run(503, { ok: false, code: "other" }), ["error", true, "other"]);
  assert.deepEqual(await run(503, { ok: false }), ["error", true, undefined]);
  assert.deepEqual(await run(500, { ok: false, code: "busy" }), ["error", true, "busy"]);
  assert.deepEqual(await run(502, { ok: false, code: "busy" }), ["error", true, "busy"]);
  assert.deepEqual(await run(409, { ok: false, code: "unreadable" }), ["error", false, "unreadable"], "409 unreadable — певна, НЕ stale, без повтору");
  let sends = 0;
  await swr({ send: async () => { sends += 1; return { status: 409, body: { ok: false, code: "unreadable" } }; } });
  assert.equal(sends, 1);
  assert.deepEqual(await run(400, { ok: false, code: "" }), ["error", true, undefined], "порожній code — коду нема");
});
