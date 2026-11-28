import assert from "node:assert/strict";
import test from "node:test";
import { createEditController } from "../app/flow-commit.js";
import { partitionLanded } from "../app/flow-edits-model.js";

const PAGES = [{ id: "welcome", name: "Welcome" }, { id: "home", name: "Home" }];
const clone = (x) => JSON.parse(JSON.stringify(x));
const flowFile = () => ({ version: 3, flows: [{ id: "f", title: "F", nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "welcome", pos: { col: 1, row: 0 } },
  { id: "end", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "start", to: "a" }, { from: "a", to: "end", el: "go", label: "Go" }] }] });
const agentEdit = (n, o = {}) => ({ id: `fe_ag${n}xxx`.slice(0, 9), n, kind: "note", flow: "f", target: { flow: "f" }, text: "чужа", why: "", status: "working", replies: [], by: "owner", at: "2026-11-27T09:00:00Z", prev: null, ...o });

/** Фейкова пара файлів. `failFlow` — відповідь, яку flowSend повертає замість запису; `throwFlow`: "before" — виняток ДО запису, "after" — запис ліг, відповідь «втрачена».
 *  `hook` — разова дія перед записом flow.json, `hookEdits` — разова дія перед ПЕРШИМ записом журналу. */
function fake({ flow = flowFile(), flowRev = "r1", edits = [], failFlow = null, failEdits = null, failEditsOn = 0, throwFlow = null, failRead = false } = {}) {
  const st = { flow, flowRev, edits, editsRev: "q1", log: [], histories: [], hook: null, hookEdits: null, editsCalls: 0 };
  const bump = (k) => { st[k] = `${k === "flowRev" ? "r" : "q"}${(Number(String(st[k]).slice(1)) || 0) + 1}`; };
  const api = {
    async flowSend(f, rev, extra) {
      st.log.push("flow"); st.histories.push(extra?.history ?? null);
      if (throwFlow === "before") throw new Error("мережа");
      if (failFlow) return failFlow;
      if (st.hook) { const h = st.hook; st.hook = null; h(); }
      if (rev !== st.flowRev) return { status: 409, body: { ok: false, code: "stale", rev: st.flowRev } };
      st.flow = clone(f); bump("flowRev");
      if (throwFlow === "after") throw new Error("відповідь втрачено");
      return { status: 200, body: { ok: true, rev: st.flowRev } };
    },
    async flowRead() { if (failRead) throw new Error("мережа"); return { flow: clone(st.flow), rev: st.flowRev }; },
    async editsSend(list, rev) {
      st.log.push("edits"); st.editsCalls += 1;
      if (st.hookEdits && st.editsCalls === 1) { const h = st.hookEdits; st.hookEdits = null; h(); }
      if (failEdits || (failEditsOn && st.editsCalls === failEditsOn)) return failEdits ?? { status: 500, body: { ok: false, error: "диск" } };
      if (rev !== st.editsRev) return { status: 409, body: { ok: false, code: "stale", rev: st.editsRev } };
      st.edits = clone(list); bump("editsRev"); return { status: 200, body: { ok: true, rev: st.editsRev } };
    },
    async editsRead() { return { edits: clone(st.edits), rev: st.editsRev }; },
  };
  return { st, api };
}

/** Контролер + «оболонка»: `known` — знімок, який оболонка тримає; `accept` оновлює його ДО resolve операції. */
function mkCtl(f, over = {}) {
  const known = { raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: clone(f.st.edits), editsRev: f.st.editsRev, editsError: null, ...over };
  let i = 0;
  const ctl = createEditController({ ...f.api, pages: () => PAGES, now: () => "2026-11-27T10:00:00Z", rnd: () => ((i++ % 7) + 1) / 8, t: (k) => k, state: () => known, accept: (s) => Object.assign(known, s) });
  return { known, ctl };
}
const addEdge = (from = "a", to = "start") => ({ op: "add-edge", flow: "f", from: { node: from, state: null }, to: { node: to, state: null }, fromSide: "B", toSide: "B" });

test("додавання: журнал (new) ПЕРШИМ, зміст другим, history = текст правки; запис n=1, статус new", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.equal(r.ok, true);
  assert.deepEqual(f.st.log, ["edits", "flow"]);
  assert.deepEqual([f.st.edits[0].status, f.st.edits[0].n, f.st.edits[0].kind, f.st.edits[0].replies], ["new", 1, "add-edge", []]);
  assert.equal(f.st.flow.flows[0].edges.at(-1).draft, true);
  assert.equal(f.st.histories[0], f.st.edits[0].text);
});

test("C2: нечитний/побитий файл ≠ порожній — відмова unreadable БЕЗ жодного запису (flow, edits, v1, порожній v1)", async () => {
  const cases = [
    [{ flowError: "flow.json не читається" }, "flow"], [{ editsError: "побитий json" }, "edits"],
    [{ raw: { flows: [{ id: "f", nodes: [], edges: [] }] } }, "flow"],                                    // v1 з вмістом
    [{ raw: { flows: [] } }, "flow"],                                                                       // порожній v1 — теж v1, Р2
    [{ raw: [] }, "flow"],
  ];
  for (const [over, which] of cases) {
    const f = fake(), { ctl } = mkCtl(f, over);
    const r = await ctl.commit({ op: "rename-flow", flow: "f", title: "Y" });
    assert.deepEqual([r.ok, r.reason === "unreadable" || r.reason === "v1", f.st.log], [false, true, []], JSON.stringify(over));
    if (over.flowError || over.editsError) assert.equal(r.which, which);
  }
  const f = fake({ flow: null, flowRev: "" }), { ctl } = mkCtl(f, { raw: null, rev: "", flowAbsent: true });
  const made = await ctl.commit({ op: "add-flow", parent: null, title: "Новий" });
  assert.deepEqual([made.ok, f.st.flow.version], [true, 3], "файла справді нема (rev '') — перший запис створює v3");
});

test("журнал не записався → зміст НЕ пишемо", async () => {
  const f = fake({ failEdits: { status: 500, body: { ok: false, error: "диск" } } }), { ctl } = mkCtl(f);
  const r = await ctl.commit({ op: "add-flow", parent: null, title: "Новий" });
  assert.equal(r.ok, false);
  assert.deepEqual(f.st.log, ["edits"], "до flow не дійшло");
});

test("певна відмова змісту (вузол зник між читанням і записом) → журнал ВІДКОТЕНО; файл агента цілий", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => n.id !== "a"); f.st.flowRev = "r7"; };
  const r = await ctl.commit(addEdge("a", "end"));
  assert.deepEqual([r.ok, r.reason, f.st.edits, f.st.flowRev], [false, "no-node", [], "r7"]);
});

test("downgrade від сервера → журнал відкочено, повтору немає", async () => {
  const f = fake({ failFlow: { status: 409, body: { ok: false, code: "downgrade", rev: "r1" } } }), { ctl } = mkCtl(f);
  const r = await ctl.commit({ op: "rename-flow", flow: "f", title: "Y" });
  assert.deepEqual([r.ok, r.reason, f.st.edits, f.st.log], [false, "downgrade", [], ["edits", "flow", "edits"]]);
});

test("відкат журналу не вдався → ok:false + rollbackFailed; запис лишається, але фільтр «приземлилось» його ховає (Р19)", async () => {
  const f = fake({ failEditsOn: 2 }), { ctl } = mkCtl(f);
  f.st.hook = () => { const fl = f.st.flow.flows[0]; fl.nodes = fl.nodes.filter((n) => n.id !== "a"); fl.edges = fl.edges.filter((e) => e.from !== "a" && e.to !== "a"); f.st.flowRev = "r7"; };   // і ребра вузла: інакше a→end лишилось би й правка «приземлилась» б
  const r = await ctl.commit(addEdge("a", "end"));
  assert.deepEqual([r.ok, r.reason, r.rollbackFailed, f.st.edits.length], [false, "no-node", true, 1]);
  assert.deepEqual(partitionLanded(f.st.edits, f.st.flow).orphans.map((e) => e.id), [f.st.edits[0].id]);
});

test("C3: відповідь втрачено, а запис ЛІГ → перечитали, landed → запис лишається, ok:true note:lost-response", async () => {
  const f = fake({ throwFlow: "after" }), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.note, f.st.edits.length, f.st.flow.flows[0].edges.at(-1).draft], [true, "lost-response", 1, true]);
});

test("C3: виняток ДО запису (не лягло) → перечитали, не landed → журнал відкочено; перечитати не вдалось → запис лишається, reason unknown", async () => {
  const f = fake({ throwFlow: "before" }), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.reason, f.st.edits], [false, "error", []]);
  const g = fake({ throwFlow: "before", failRead: true }), c2 = mkCtl(g).ctl;
  const r2 = await c2.commit(addEdge());
  assert.deepEqual([r2.ok, r2.reason, g.st.edits.length], [false, "unknown", 1], "стан невідомий — не відкочуємо наосліп; фільтр Р19 сховає запис, поки не зʼясується");
});

test("агент дописав НЕСУМІЖНЕ між журналом і змістом → 409 stale, один повтор на свіжому файлі: правка ok, дописане агентом ціле", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows.push({ id: "agent-flow", nodes: [], edges: [] }); f.st.flowRev = "r5"; };
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, f.st.flow.flows.some((x) => x.id === "agent-flow"), f.st.flow.flows[0].edges.at(-1).draft, f.st.edits.length], [true, true, true, 1]);
});

test("C1: агент змінив ціль ПІСЛЯ журналу й ДО запису (relabel: prev інший) → changed-meanwhile, журнал відкочено, файл не писано нами", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].edges[1].label = "Агент"; f.st.flowRev = "r5"; };
  const r = await ctl.commit({ op: "relabel", flow: "f", target: { edge: { rawFlow: 0, rawEdge: 1, flowId: "f", from: "a", to: "end", el: "go" } }, field: "label", value: "Далі" });
  assert.deepEqual([r.ok, r.reason, f.st.edits, f.st.flow.flows[0].edges[1].label], [false, "changed-meanwhile", [], "Агент"]);
});

test("C1: два жести поспіль — одна черга: n=1,2; обидві позначки в файлі; журнал і зміст не перемішуються", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const [r1, r2] = await Promise.all([ctl.commit(addEdge("a", "start")), ctl.commit({ op: "add-state", flow: "f", node: "a", name: "Помилка" })]);
  assert.deepEqual([r1.ok, r2.ok], [true, true]);
  assert.deepEqual(f.st.log, ["edits", "flow", "edits", "flow"], "друга операція стартувала лише після першої");
  assert.deepEqual(f.st.edits.map((e) => [e.n, e.kind]), [[1, "add-edge"], [2, "add-state"]]);
  assert.equal(new Set(f.st.edits.map((e) => e.id)).size, 2);
  assert.deepEqual([f.st.flow.flows[0].edges.filter((e) => e.draft).length, f.st.flow.flows[0].nodes.find((n) => n.id === "a").states.length], [2, 1]);
});

test("C1: на 409 журналу n перераховується від свіжого списку, id лишається", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hookEdits = () => { f.st.edits = [agentEdit(5)]; f.st.editsRev = "q9"; };
  const r = await ctl.commit(addEdge());
  assert.equal(r.ok, true);
  const mine = f.st.edits.find((e) => e.kind === "add-edge");
  assert.deepEqual([mine.n, f.st.edits.length, f.st.edits[0].n], [6, 2, 5], "агентський запис n=5 збережено, наш — n=6");
  assert.match(mine.id, /^fe_[a-z0-9]{6}$/);
});

test("скасування правки: ЗМІСТ першим, запис другим; history починається з ↶; після відкату записи new без цілі прибрано", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  f.st.log.length = 0; f.st.histories.length = 0;
  const r = await ctl.dropEdit(f.st.edits[0].id);
  assert.deepEqual([r.ok, f.st.log, f.st.edits, f.st.flow.flows[0].nodes.some((n) => n.draft)], [true, ["flow", "edits"], [], false]);
  assert.match(f.st.histories[0], /^↶ /);
});

test("взяту правку (working, або з відповіддю агента) скасувати не можна: reason taken, нічого не пишемо — рішення на СВІЖОМУ журналі", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge());
  const id = f.st.edits[0].id;
  f.st.edits[0].status = "working"; f.st.editsRev = "q9";                                       // агент узяв, оболонка ще не знає
  f.st.log.length = 0;
  const r = await ctl.dropEdit(id);
  assert.deepEqual([r.ok, r.reason, f.st.log.filter((x) => x === "flow")], [false, "taken", []], "контролер сам перечитав журнал і зміст не чіпав");
  f.st.edits[0].status = "new"; f.st.edits[0].replies = [{ id: "fr_ag1xxxx", author: "AI", text: "питання", ts: "t", agent: true }]; f.st.editsRev = "q10";
  assert.equal((await ctl.dropEdit(id)).reason, "taken", "відповідь агента в гілці = взято");
});

test("«прибрати» власний новий елемент = відкат створювальної правки (Р9); елемент, що вже взято, = removing + нова правка", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  const id = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  await ctl.commit({ op: "remove-node", flow: "f", node: id });
  assert.deepEqual(f.st.edits, [], "створювальна правка була new — просто відкат");
  await ctl.commit({ op: "remove-node", flow: "f", node: "a" });
  assert.deepEqual([f.st.edits[0].kind, f.st.flow.flows[0].nodes[1].removing], ["remove-node", true]);
});

test("розкладка через ту саму чергу: node-layout — лише flow.json (без журналу й history), inverse у результаті; черга зберігає порядок із змістовою правкою", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const layout = { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 2 } }] };
  const [r1, r2] = await Promise.all([ctl.commit(layout), ctl.commit(addEdge("a", "start"))]);
  assert.deepEqual([r1.ok, r1.edit, r2.ok], [true, null, true]);
  assert.deepEqual(r1.inverse.moves[0], { node: { id: "a", page: "welcome" }, from: { col: 1, row: 2 }, to: { col: 1, row: 0 } });
  assert.deepEqual(f.st.log, ["flow", "edits", "flow"], "розкладка: лише flow; потім правка: журнал, зміст");
  assert.equal(f.st.histories[0], null, "розкладка історії не пише");
  assert.equal(f.st.edits.length, 1, "розкладка журналу не створює");
  const stale = await ctl.commit({ ...layout, moves: [{ ...layout.moves[0], from: { col: 7, row: 7 } }] });
  assert.deepEqual([stale.ok, stale.reason], [false, "changed"]);
});

test("видалення власної чернетки: без історії й без нового запису; deleted = {record, removed}; undelete повертає журнал першим і файл структурно, ті самі id і n", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  const before = { flow: clone(f.st.flow), edits: clone(f.st.edits) };
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  f.st.log.length = 0; f.st.histories.length = 0;
  const del = await ctl.commit({ op: "remove-node", flow: "f", node: nodeId });
  assert.deepEqual([del.ok, f.st.edits, f.st.histories.filter((h) => h !== null)], [true, [], []], "без запису в історію");
  assert.deepEqual([del.deleted.record.id, del.deleted.record.n, typeof del.deleted.removed], [before.edits[0].id, 1, "object"]);
  f.st.log.length = 0;
  const back = await ctl.undelete(del.deleted);
  assert.deepEqual([back.ok, f.st.log, f.st.histories.filter((h) => h !== null)], [true, ["edits", "flow"], []], "журнал першим, історії немає");
  assert.deepEqual([f.st.flow, f.st.edits.map((e) => [e.id, e.n])], [before.flow, [[before.edits[0].id, 1]]]);
});

test("undelete: n зайнятий новішою правкою → renumbered; змістова відмова (вузол-сусід зник) → запис журналу знову прибрано", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const del = await ctl.commit({ op: "remove-node", flow: "f", node: nodeId });
  await ctl.commit(addEdge("a", "start"));                                                                  // n=1 знову зайнято (журнал спорожнів)
  const back = await ctl.undelete(del.deleted);
  assert.deepEqual([back.ok, back.note, f.st.edits.map((e) => e.n).sort()], [true, "renumbered", [1, 2]]);
  const g = fake(), c2 = mkCtl(g).ctl;
  await c2.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  const id2 = g.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const d2 = await c2.commit({ op: "remove-node", flow: "f", node: id2 });
  g.st.flow.flows[0].nodes = g.st.flow.flows[0].nodes.filter((n) => n.id !== "a"); g.st.flowRev = "r9";   // агент прибрав a: надгробок нема куди повернути
  const r2 = await c2.undelete(d2.deleted);
  assert.deepEqual([r2.ok, g.st.edits], [false, []], "зміст не вдався — журнал не лишається з осиротілим записом");
});

test("відповідь власника в гілці: лише журнал; на 409 накладається на свіжий список, відповідь агента не губиться", async () => {
  const f = fake({ edits: [agentEdit(1, { status: "new" })] }), { ctl, known } = mkCtl(f);
  f.st.edits[0].replies.push({ id: "fr_ag1xxxx", author: "AI", text: "Прибрати й крок?", ts: "2026-11-27T09:30:00Z", agent: true });
  f.st.editsRev = "q9";                                                                      // оболонка цього ще не бачила
  const r = await ctl.reply(f.st.edits[0].id, "Так, прибрати", "Я");
  assert.equal(r.ok, true);
  assert.deepEqual(f.st.edits[0].replies.map((x) => [x.agent === true, x.text]), [[true, "Прибрати й крок?"], [false, "Так, прибрати"]]);
  assert.equal(f.st.log.at(-1), "edits");
  assert.equal(known.edits[0].replies.length, 2);
});

test("setWhy, delegate, removeOrphans: журнал-операції; setWhy відмовляє на взятій; removeOrphans прибирає лише осиротілі new", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge());
  assert.equal((await ctl.setWhy(f.st.edits[0].id, "бо так")).ok, true);
  assert.equal(f.st.edits[0].why, "бо так");
  const d = await ctl.delegate({ code: "dead-end", flow: "f", ref: "a", text: "глухий кут" });
  assert.deepEqual([d.ok, f.st.edits.at(-1).kind, f.st.edits.at(-1).target.check], [true, "note", { code: "dead-end", ref: "a" }]);
  f.st.edits.push(agentEdit(9, { status: "new", kind: "add-edge", target: { edge: { from: "x", to: "y" } }, id: "fe_orph01" }));
  f.st.editsRev = "q99";
  const o = await mkCtl(f).ctl.removeOrphans();
  assert.deepEqual([o.ok, f.st.edits.some((e) => e.id === "fe_orph01"), f.st.edits.length], [true, false, 2]);
});

test("інваріант версії: після КОЖНОГО змістового наміру на диску version === 3; контролер не кидає навіть коли state() кидає", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  for (const intent of [{ op: "rename-flow", flow: "f", title: "A" }, { op: "remove-node", flow: "f", node: "a" }, { op: "add-flow", parent: "f", title: "B" }]) {
    await ctl.commit(intent);
    assert.equal(f.st.flow.version, 3, intent.op);
  }
  const boom = createEditController({ ...f.api, pages: () => PAGES, now: () => "t", rnd: Math.random, t: (k) => k, state: () => { throw new Error("state"); }, accept() {} });
  const r = await boom.commit(addEdge());
  assert.deepEqual([r.ok, typeof r.reason], [false, "string"]);
});

/* ═══ Додатки виконавця: мутантні дірки плану, класифікація збоїв, історія, стек, відповіді ═══ */
import { historyText, sameStable, REPLIES_MAX } from "../app/flow-commit.js";
const ADD_SCREEN = { op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "R", pageId: "home", name: null };
const renameFlow = (title = "Y") => ({ op: "rename-flow", flow: "f", title });

test("accept викликається ДО resolve: наступна операція черги стартує на знімку попередньої (state() бачить 0, потім 1 запис журналу)", async () => {
  const f = fake();
  const seen = [];
  const known = { raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: [], editsRev: f.st.editsRev, editsError: null };
  const ctl = createEditController({ ...f.api, pages: () => PAGES, now: () => "2026-11-27T10:00:00Z", rnd: () => 0.3, t: (k) => k,
    state: () => { seen.push([known.edits.length, known.rev]); return known; }, accept: (s) => Object.assign(known, s) });
  const [a, b] = await Promise.all([ctl.commit(addEdge()), ctl.commit({ op: "add-state", flow: "f", node: "a", name: "Е" })]);
  assert.deepEqual([a.ok, b.ok], [true, true]);
  assert.deepEqual(seen, [[0, "r1"], [1, "r2"]], "друга операція бачить результат першої");
  assert.equal(a.state.edits.length, 1, "результат несе знімок на момент ЙОГО завершення");
  assert.equal(b.state.edits.length, 2);
});

test("запис журналу будується з `applied` — тієї спроби, що ЛЕГЛА: prev.shifted у результаті — зі свіжого файла (агент посунув Фініш між журналом і змістом); звірка ігнорує shifted", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].nodes[2].pos = { col: 5, row: 0 }; f.st.flowRev = "r5"; };
  const r = await ctl.commit(ADD_SCREEN);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.edit.prev.shifted, [], "на свіжому файлі колонка (2,0) вільна — розсуву нема");
  assert.equal(f.st.edits[0].prev.shifted.length, 1, "у журналі лишився prev першої спроби: відкат безпечний лише за pos === now (Т-Б4c)");
  const nodes = Object.fromEntries(f.st.flow.flows[0].nodes.map((n) => [n.id, n.pos.col]));
  assert.deepEqual([nodes.end, f.st.flow.flows[0].nodes.find((n) => n.draft).pos.col], [5, 2]);
  assert.equal(sameStable({ target: { a: 1 }, prev: { shifted: [1], x: 2 } }, { target: { a: 1 }, prev: { x: 2, shifted: [] } }), true);
  assert.equal(sameStable({ target: { a: 1 }, prev: { x: 2 } }, { target: { a: 1 }, prev: { x: 3 } }), false);
  assert.equal(sameStable({ target: { a: 1 }, prev: null }, { target: { a: 1 } }), true);
});

test("непевний збій ПІСЛЯ 409-повтору, а запис ЛІГ — edit несе prev з applied (тієї спроби, що ліг), а не першої", async () => {
  const f = fake({ throwFlow: "after" }), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].nodes[2].pos = { col: 5, row: 0 }; f.st.flowRev = "r5"; };
  const r = await ctl.commit(ADD_SCREEN);
  assert.deepEqual([r.ok, r.note, r.edit.id === f.st.edits[0].id, r.edit.prev.shifted], [true, "lost-response", true, []]);
});

test("409 unreadable і 503 busy ЖУРНАЛУ — певні відмови, не повторюються як stale; зміст не пишемо", async () => {
  for (const [resp, reason] of [[{ status: 409, body: { ok: false, code: "unreadable", error: "битий" } }, "unreadable"], [{ status: 503, body: { ok: false, code: "busy" } }, "busy"],
    [{ status: 400, body: { ok: false, code: "invalid" } }, "invalid"]]) {
    const f = fake({ failEdits: resp }), { ctl } = mkCtl(f);
    const r = await ctl.commit(addEdge());
    assert.deepEqual([r.ok, r.reason, r.which, r.uncertain, f.st.editsCalls, f.st.log], [false, reason, "edits", undefined, 1, ["edits"]], reason);
  }
  const f = fake({ failEdits: { status: 500, body: { ok: false, error: "диск" } } }), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.reason, r.uncertain, f.st.editsCalls], ["error", true, 1], "5xx без коду — непевна");
});

test("409 unreadable і 503 busy ЗМІСТУ — певні: журнал відкочено, reason = код, зміст не повторюється", async () => {
  for (const [resp, reason] of [[{ status: 409, body: { ok: false, code: "unreadable", rev: "r1" } }, "unreadable"], [{ status: 503, body: { ok: false, code: "busy" } }, "busy"]]) {
    const f = fake({ failFlow: resp }), { ctl } = mkCtl(f);
    const r = await ctl.commit(addEdge());
    assert.deepEqual([r.ok, r.reason, r.uncertain, r.rollbackFailed, f.st.edits, f.st.log.filter((x) => x === "flow").length], [false, reason, undefined, undefined, [], 1], reason);
  }
});

test("певна відмова 4xx із кодом на змісті → журнал відкочено; 5xx без коду, на який запис НЕ ліг → теж відкочено (перечитали, не landed)", async () => {
  const f = fake({ failFlow: { status: 400, body: { ok: false, code: "bad-flow" } } }), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.reason, r.code, f.st.edits], [false, "error", "bad-flow", []]);
  const g = fake({ failFlow: { status: 502, body: null } }), c2 = mkCtl(g).ctl;
  const r2 = await c2.commit(addEdge());
  assert.deepEqual([r2.ok, r2.reason, g.st.edits], [false, "error", []]);
});

test("journal-409 двічі поспіль → reason stale (певна), зміст не пишемо; id запису лишається однаковим на обох спробах", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const sent = [];
  const orig = f.api.editsSend;
  f.api.editsSend = async (list, rev) => { sent.push([list.at(-1)?.id, rev]); return { status: 409, body: { ok: false, code: "stale", rev: "q9" } }; };
  const ctl2 = createEditController({ ...f.api, pages: () => PAGES, now: () => "t", rnd: () => 0.2, t: (k) => k, state: () => ({ raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: [], editsRev: "q1", editsError: null }), accept() {} });
  const r = await ctl2.commit(addEdge());
  assert.deepEqual([r.ok, r.reason, r.which, f.st.log.filter((x) => x === "flow").length, sent.length], [false, "stale", "edits", 0, 2]);
  assert.equal(sent[0][0], sent[1][0], "id однаковий");
  void orig; void ctl;
});

test("ids (id вузлів) — раз на намір: на 409 змісту повторне накладання створює той самий вузол, що в записі журналу", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows.push({ id: "agent-flow", nodes: [], edges: [] }); f.st.flowRev = "r5"; };
  const r = await ctl.commit(ADD_SCREEN);
  assert.equal(r.ok, true);
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  assert.equal(f.st.edits[0].target.node, nodeId, "target журналу = вузол у файлі");
});

test("історія: до 120 кодових точок, довший — 119 + «…», без одинокого сурогата; undo — «↶ » + текст; розкладка й видалення чернетки без історії", async () => {
  assert.equal(historyText("abc"), "abc");
  assert.equal(historyText("x".repeat(120)), "x".repeat(120), "рівно 120 — без обрізання");
  assert.equal(historyText("x".repeat(121)), "x".repeat(119) + "…");
  const astral = "😀".repeat(150);
  const h = historyText(astral);
  assert.deepEqual([Array.from(h).length, h.endsWith("…"), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(h)], [120, true, false]);
  assert.equal(historyText("текст", "↶ "), "↶ текст");
  assert.equal(Array.from(historyText("😀".repeat(200), "↶ ")).length, 120);
  const f = fake(), { ctl } = mkCtl(f);
  const long = "Я".repeat(150);
  const r = await ctl.commit({ op: "rename-flow", flow: "f", title: long }, { t: (k, ...a) => `${k} ${a.join(" ")}` });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([Array.from(f.st.histories[0]).length, f.st.histories[0].endsWith("…")], [120, true]);
  assert.ok(Array.from(f.st.edits[0].text).length > 120, "у журналі — повний текст (не обрізаний до 120)");
  f.st.histories.length = 0;
  await ctl.dropEdit(f.st.edits[0].id);
  assert.deepEqual([Array.from(f.st.histories[0]).length, f.st.histories[0].startsWith("↶ ")], [120, true]);
});

test("відмова застосування до змісту: reason і node з applyIntent; журнал не чіпаємо (пробний applyIntent раніше за журнал)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const dup = await ctl.commit({ op: "add-screen", flow: "f", from: { node: "start", state: null }, side: "R", pageId: "welcome", name: null });
  assert.deepEqual([dup.ok, dup.reason, dup.node, f.st.log], [false, "dup-screen", "a", []]);
  const bad = await ctl.commit({ op: "teleport" });
  assert.deepEqual([bad.ok, bad.reason, f.st.log], [false, "bad-intent", []]);
  const none = await ctl.commit(null);
  assert.deepEqual([none.ok, none.reason], [false, "bad-intent"]);
});

test("нотатка: лише журнал (flow.json не пишемо, історії нема); запис n=1 kind note", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const r = await ctl.commit({ op: "note", flow: "f", node: "a", text: "перевір" });
  assert.deepEqual([r.ok, f.st.log, f.st.edits[0].kind, f.st.histories], [true, ["edits"], "note", []]);
});

test("розкладка: C2 вимагає лише flow.json (журнал нечитний — розкладка працює); flow нечитний — відмова; на v1 — працює (edge-layout), змістові — v1", async () => {
  const layout = { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 2 } }] };
  const f = fake(), { ctl } = mkCtl(f, { editsError: "битий" });
  assert.equal((await ctl.commit(layout)).ok, true);
  const g = fake(), c2 = mkCtl(g, { flowError: "нечитний" }).ctl;
  assert.deepEqual([(await c2.commit(layout)).reason, g.st.log], ["unreadable", []]);
});

test("запис у стек Cmd+Z: edit / layout / delete-draft; fromRedo і noStack — без запису; відмова стека не поповнює; setScope чистить", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const e = await ctl.commit(addEdge());
  assert.deepEqual([e.stack.type, e.stack.editId, e.stack.id, e.stack.intent.op, Object.keys(e.stack.ids).sort()], ["edit", f.st.edits[0].id, f.st.edits[0].id, "add-edge", ["dec", "edge", "flow", "node", "state", "sub"]]);
  const layout = { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 2 } }] };
  const l = await ctl.commit(layout);
  assert.deepEqual([l.stack.type, l.stack.intent === layout, l.stack.inverse === l.inverse], ["layout", true, true]);
  await ctl.commit(ADD_SCREEN);
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const d = await ctl.commit({ op: "remove-node", flow: "f", node: nodeId });
  assert.deepEqual([d.stack.type, d.stack.record.id === d.deleted.record.id, d.stack.removed === d.deleted.removed], ["delete-draft", true, true]);
  assert.deepEqual(ctl.stackSize(), { undo: 4, redo: 0 });
  await ctl.commit(addEdge("a", "end"), { fromRedo: true });
  await ctl.commit({ ...layout, moves: [{ ...layout.moves[0], from: { col: 1, row: 2 }, to: { col: 1, row: 0 } }] }, { noStack: true });
  assert.equal(ctl.stackSize().undo, 4, "fromRedo / noStack стека не поповнюють");
  const bad = await ctl.commit({ op: "rename-flow", flow: "zzz", title: "Q" });
  assert.equal(bad.ok, false); assert.equal(bad.stack, undefined); assert.equal(ctl.stackSize().undo, 4);
  ctl.setScope("it1|f"); assert.equal(ctl.stackSize().undo, 0, "перший scope чистить");
  await ctl.commit({ op: "add-state", flow: "f", node: "a", name: "Е" }); ctl.setScope("it1|f"); assert.equal(ctl.stackSize().undo, 1, "той самий scope — не чіпає");
  ctl.setScope("it1|g"); assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 0 });
});

test("«видалення чернетки»: edit без надгробка (extract) стека delete-draft не дає; відкат при R9-«взято» — звичайне removing + запис", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  f.st.edits[0].status = "working"; f.st.editsRev = "q9";                                        // агент узяв запис; оболонка не знає
  const r = await ctl.commit({ op: "remove-node", flow: "f", node: nodeId });
  assert.deepEqual([r.ok, r.deleted, r.edit.kind, f.st.edits.length, f.st.flow.flows[0].nodes.find((n) => n.id === nodeId).removing], [true, undefined, "remove-node", 2, true]);
});

test("dropEdit: блокований відкат (агент прийняв вузол) → reason blocked, нічого не пишемо, запис лишається; зникла ціль → запис видалено без змісту (note skipped)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const id = f.st.edits[0].id, nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  delete f.st.flow.flows[0].nodes.find((n) => n.id === nodeId).draft; f.st.flowRev = "r9";
  f.st.log.length = 0;
  const b = await ctl.dropEdit(id);
  assert.deepEqual([b.ok, b.reason, f.st.log, f.st.edits.length], [false, "blocked", [], 1]);
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => n.id !== nodeId); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => e.to !== nodeId); f.st.flowRev = "r10";
  f.st.log.length = 0;
  const s = await ctl.dropEdit(id);
  assert.deepEqual([s.ok, s.note, f.st.log, f.st.edits], [true, "skipped", ["edits"], []], "змісту не пишемо");
  assert.deepEqual((await ctl.dropEdit("fe_nonexist")).reason, "gone");
});

test("dropEdit: значення змінив агент → note changed, запис видалено, змісту не чіпали; нотатка — без note", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "relabel", flow: "f", target: { edge: { rawFlow: 0, rawEdge: 1, flowId: "f", from: "a", to: "end", el: "go" } }, field: "label", value: "Далі" });
  f.st.flow.flows[0].edges[1].label = "Агент"; f.st.flowRev = "r9";
  const r = await ctl.dropEdit(f.st.edits[0].id);
  assert.deepEqual([r.ok, r.note, f.st.edits, f.st.flow.flows[0].edges[1].label], [true, "changed", [], "Агент"]);
  const n = await ctl.commit({ op: "note", flow: "f", node: "a", text: "x" });
  const d = await ctl.dropEdit(n.edit.id);
  assert.deepEqual([d.ok, d.note, f.st.edits], [true, undefined, []]);
});

test("dropEdit: відповідь змісту втрачено, а відкат ЛІГ → перечитали, уже в початковому стані → запис видалено, note lost-response", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const flowSend = f.api.flowSend;
  const c2 = createEditController({ ...f.api, flowSend: async (fl, rev, ex) => { const r = await flowSend(fl, rev, ex); throw new Error("відповідь втрачено"); }, pages: () => PAGES, now: () => "t", rnd: () => 0.2, t: (k) => k, state: () => ({ raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: clone(f.st.edits), editsRev: f.st.editsRev, editsError: null }), accept() {} });
  const r = await c2.dropEdit(f.st.edits[0].id);
  assert.deepEqual([r.ok, r.note, f.st.edits, f.st.flow.flows[0].nodes.some((n) => n.draft)], [true, "lost-response", [], false]);
  const g = fake(), c3 = mkCtl(g).ctl;
  await c3.commit(ADD_SCREEN);
  g.api.flowSend = async () => { throw new Error("мережа"); };
  const c4 = createEditController({ ...g.api, pages: () => PAGES, now: () => "t", rnd: () => 0.2, t: (k) => k, state: () => ({ raw: clone(g.st.flow), rev: g.st.flowRev, flowAbsent: false, flowError: null, edits: clone(g.st.edits), editsRev: g.st.editsRev, editsError: null }), accept() {} });
  const bad = await c4.dropEdit(g.st.edits[0].id);
  assert.deepEqual([bad.ok, bad.uncertain, g.st.edits.length], [false, true, 1], "відкат не ліг — запис лишається");
});

test("відповіді: 200 відповідей — вже ліміт: reason too-many-replies, нічого не пишемо; порожній текст/автор — bad-reply без винятку; нема запису — gone", async () => {
  assert.equal(REPLIES_MAX, 200);
  const many = Array.from({ length: 200 }, (_, i) => ({ id: `fr_${String(i).padStart(6, "0")}`, author: i % 2 ? "AI" : "Я", text: "t", ts: "t", ...(i % 2 ? { agent: true } : {}) }));
  const f = fake({ edits: [agentEdit(1, { status: "new", replies: many.slice(0, 199) })] }), { ctl } = mkCtl(f);
  assert.equal((await ctl.reply(f.st.edits[0].id, "двохсота", "Я")).ok, true, "200-та проходить");
  f.st.log.length = 0;
  const r = await ctl.reply(f.st.edits[0].id, "двохсот перша", "Я");
  assert.deepEqual([r.ok, r.reason, f.st.log], [false, "too-many-replies", []]);
  f.st.edits.push(agentEdit(2, { status: "new", id: "fe_other1" })); f.st.editsRev = "q70";
  const c2 = mkCtl(f).ctl;
  const b = await c2.reply("fe_other1", "   ", "Я");
  assert.deepEqual([b.ok, b.reason], [false, "bad-reply"]);
  assert.equal((await c2.reply("fe_other1", "x", "")).reason, "bad-reply");
  assert.equal((await ctl.reply("fe_nonexist", "x", "Я")).reason, "gone");
});

test("setWhy: взята правка → reason taken, нічого не пишемо; delegate і reply при нечитному журналі → unreadable which edits без запису", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge());
  f.st.edits[0].status = "working"; f.st.editsRev = "q9"; f.st.log.length = 0;
  assert.deepEqual([(await ctl.setWhy(f.st.edits[0].id, "x")).reason, f.st.log.length], ["taken", 1], "на 409 зчитали свіжий журнал і побачили «взято» (один запит розбіжної ревізії)");
  const g = fake();
  const c2 = createEditController({ ...g.api, pages: () => PAGES, now: () => "t", rnd: () => 0.3, t: (k) => k, state: () => ({ raw: clone(g.st.flow), rev: g.st.flowRev, flowAbsent: false, flowError: null, edits: [], editsRev: "q1", editsError: "битий" }), accept() {} });
  for (const op of [() => c2.delegate({ code: "c", flow: "f", ref: "a", text: "t" }), () => c2.reply("x", "y", "Я"), () => c2.setWhy("x", "y")]) {
    const r = await op();
    assert.deepEqual([r.ok, r.reason, r.which], [false, "unreadable", "edits"]);
  }
  assert.deepEqual(g.st.log, []);
});

test("removeOrphans: нічого осиротілого → без запису; нечитний flow → відмова; не прибирає взяті й не осиротілі", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge());
  f.st.log.length = 0;
  const none = await ctl.removeOrphans();
  assert.deepEqual([none.ok, none.count, f.st.log], [true, 0, []]);
  f.st.edits.push(agentEdit(9, { status: "working", kind: "add-edge", target: { edge: { from: "x", to: "y" } }, id: "fe_orph02" }), agentEdit(10, { status: "new", kind: "add-edge", target: { edge: { from: "x", to: "y" } }, id: "fe_orph03", replies: [{ id: "fr_x", author: "AI", text: "?", ts: "t", agent: true }] }));
  f.st.editsRev = "q50";
  const r = await ctl.removeOrphans();
  assert.deepEqual([r.ok, r.count, f.st.edits.length], [true, 0, 3], "working і new із відповіддю агента — не осироти");
});

test("контролер не кидає: flowSend/editsSend/flowRead/editsRead/accept/pages/now/rnd кидають — завжди {ok:false, reason:string} або ok, без винятку; busy() скидається", async () => {
  const boom = () => { throw new Error("boom"); };
  const f = fake();
  const mk = (over) => createEditController({ ...f.api, pages: () => PAGES, now: () => "t", rnd: () => 0.3, t: (k) => k,
    state: () => ({ raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: [], editsRev: "q1", editsError: null }), accept() {}, ...over });
  for (const over of [{ flowSend: boom }, { editsSend: boom }, { flowRead: boom }, { editsRead: boom }, { accept: boom }, { pages: boom }, { now: boom }, { rnd: boom },
    { t: boom }, { flowSend: async () => ({ get status() { throw new Error("s"); } }) }, { editsSend: async () => undefined }, { editsSend: async () => ({ status: 200, body: { get ok() { throw new Error("b"); } } }) }]) {
    const ctl = mk(over);
    const r = await ctl.commit(addEdge());
    assert.equal(typeof r.ok, "boolean", JSON.stringify(Object.keys(over)));
    if (!r.ok) assert.equal(typeof r.reason, "string", JSON.stringify(Object.keys(over)));
    assert.equal(ctl.busy(), false);
    for (const call of [() => ctl.dropEdit("x"), () => ctl.reply("x", "y", "z"), () => ctl.setWhy("x", "y"), () => ctl.delegate({}), () => ctl.removeOrphans(), () => ctl.undelete(null), () => ctl.undelete({ record: {}, removed: {} })]) {
      const x = await call();
      assert.equal(typeof x.ok, "boolean");
    }
  }
});

test("busy(): true, поки черга не порожня; undo/redo/restore (Т-Б5c) — поки reason unsupported, через ту саму чергу й без винятків", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  assert.equal(ctl.busy(), false);
  const p = ctl.commit(addEdge());
  assert.equal(ctl.busy(), true);
  await p;
  assert.equal(ctl.busy(), false);
  for (const op of ["undo", "redo"]) assert.deepEqual([(await ctl[op]()).ok, (await ctl[op]()).reason], [false, "unsupported"]);
  assert.equal((await ctl.restore("abc")).reason, "unsupported");
});

test("результат: state — свіжий знімок обох файлів і при відмові; перечитування, що не вдалось, лишає попереднє знання (не позначає файл помилкою)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const bad = await ctl.commit({ op: "rename-flow", flow: "zzz", title: "Q" });
  assert.deepEqual([bad.ok, bad.state.rev, bad.state.editsRev, bad.state.flowError, bad.state.editsError], [false, "r1", "q1", null, null]);
  const ok = await ctl.commit(renameFlow("Новий"));
  assert.deepEqual([ok.state.rev, ok.state.editsRev, ok.state.raw.flows[0].title, ok.state.edits.length], ["r2", "q2", "Новий", 1]);
  const g = fake(), c2 = mkCtl(g).ctl;
  g.api.flowRead = async () => { throw new Error("мережа"); };
  const r = await createEditController({ ...g.api, flowRead: async () => { throw new Error("мережа"); }, pages: () => PAGES, now: () => "t", rnd: () => 0.3, t: (k) => k,
    state: () => ({ raw: clone(g.st.flow), rev: g.st.flowRev, flowAbsent: false, flowError: null, edits: [], editsRev: "q1", editsError: null }), accept() {} }).commit(renameFlow("Z"));
  assert.equal(r.ok, true);
  assert.deepEqual([r.state.flowError, r.state.rev, r.state.raw.flows[0].title], [null, "r2", "Z"], "знання з успішного запису");
  void c2;
});

test("dropEdit: після відкату знімає й записи new, чия ціль зникла разом із відкатом (ребро нового вузла), але не взяті й не чужі; ОДИН запис журналу", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const first = f.st.edits[0].id;
  await ctl.commit({ op: "add-edge", flow: "f", from: { node: nodeId, state: null }, to: { node: "start", state: null }, fromSide: "B", toSide: "B" });
  f.st.edits.push(agentEdit(9, { status: "working" }));                         // чужа взята — не чіпаємо
  f.st.editsRev = "q90"; f.st.log.length = 0;
  const r = await ctl.dropEdit(first);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([f.st.log, f.st.edits.map((e) => e.status + ":" + e.kind)], [["flow", "edits"], ["working:note"]], "ребро нового вузла осиротіло й знято; запис агента лишився");
});
