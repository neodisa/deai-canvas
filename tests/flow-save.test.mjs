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
