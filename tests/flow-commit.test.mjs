import assert from "node:assert/strict";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import { createEditController } from "../app/flow-commit.js";
import { partitionLanded } from "../app/flow-edits-model.js";

const PAGES = [{ id: "welcome", name: "Welcome" }, { id: "home", name: "Home" }];
const clone = (x) => JSON.parse(JSON.stringify(x));
const flowFile = () => ({ version: 3, flows: [{ id: "f", title: "F", nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "welcome", pos: { col: 1, row: 0 } },
  { id: "end", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "start", to: "a" }, { from: "a", to: "end", el: "go", label: "Go" }] }] });
const agentEdit = (n, o = {}) => ({ id: `fe_ag${n}xxx`.slice(0, 9), n, kind: "note", flow: "f", target: { flow: "f" }, text: "чужа", why: "", status: "working", replies: [], by: "owner", at: "2026-11-27T09:00:00Z", prev: null, ...o });

/** Правила сервера для запису власника (дзеркало `validate_owner_write`, Т-Б6a): взятий запис не видаляється; новий запис — `n` більший за найбільший у журналі, статус new, гілка порожня;
 *  наявний — незмінні `n/kind/flow/target/by/at/prev/status` (і `text`, окрім не взятої нотатки), відповіді лише додаються (≤200), `why` — лише на не взятому. → код відмови або `null`. */
const takenRec = (e) => e.status !== "new" || (e.replies || []).some((r) => r && r.agent === true);
function serverRules(old, nw) {
  const olds = new Map(old.map((e) => [e.id, e]));
  const maxOld = old.reduce((m, e) => (Number.isInteger(e.n) && e.n > m ? e.n : m), 0);
  const have = new Set(nw.map((e) => e.id));
  for (const o of old) if (!have.has(o.id) && takenRec(o)) return "forbidden:taken-deleted";
  for (const e of nw) {
    const o = olds.get(e.id);
    if (!o) { if (e.status !== "new" || (e.replies || []).length || e.by !== "owner") return "forbidden:new"; if (!(e.n > maxOld)) return "forbidden:n-must-grow"; continue; }
    if (isDeepStrictEqual(o, e)) continue;
    for (const k of ["n", "kind", "flow", "target", "text", "by", "at", "prev", "status"]) {
      if (k === "text" && o.kind === "note" && !takenRec(o)) continue;                        // текст нотатки — лише поки її не взяли
      if (!isDeepStrictEqual(o[k], e[k])) return "forbidden:immutable-" + k;
    }
    if (!isDeepStrictEqual(o.why, e.why) && takenRec(o)) return "forbidden:why";
    const [or, nr] = [o.replies || [], e.replies || []];
    if (nr.length < or.length || !isDeepStrictEqual(nr.slice(0, or.length), or) || nr.length > 200) return "forbidden:replies";
  }
  return null;
}

/** Фейкова пара файлів (з ПРАВИЛАМИ СЕРВЕРА для журналу: `serverRules`). `st.throwFlow` / `st.throwEdits`: "before" — виняток ДО запису, "after" — запис ліг, відповідь «втрачена»; змінюються по ходу тесту.
 *  `failFlow` — відповідь, яку flowSend повертає замість запису. `st.hook` — разова дія перед записом flow.json, `st.hookEdits` — разова дія перед ПЕРШИМ записом журналу, `st.afterFlow` — разова дія ПІСЛЯ нашого запису flow.json. */
function fake({ flow = flowFile(), flowRev = "r1", edits = [], failFlow = null, failEdits = null, failEditsOn = 0, throwFlow = null, throwEdits = null, failRead = false, failEditsRead = false } = {}) {
  const st = { flow, flowRev, edits, editsRev: "q1", log: [], histories: [], hook: null, hookEdits: null, afterFlow: null, editsCalls: 0, editsReads: 0, throwFlow, throwEdits, failEditsRead, serverRefusals: [] };
  const bump = (k) => { st[k] = `${k === "flowRev" ? "r" : "q"}${(Number(String(st[k]).slice(1)) || 0) + 1}`; };
  const api = {
    async flowSend(f, rev, extra) {
      st.log.push("flow"); st.histories.push(extra?.history ?? null);
      if (st.throwFlow === "before") throw new Error("мережа");
      if (failFlow) return failFlow;
      if (st.hook) { const h = st.hook; st.hook = null; h(); }
      if (rev !== st.flowRev) return { status: 409, body: { ok: false, code: "stale", rev: st.flowRev } };
      st.flow = clone(f); bump("flowRev");
      if (st.afterFlow) { const h = st.afterFlow; st.afterFlow = null; h(); }
      if (st.throwFlow === "after") throw new Error("відповідь втрачено");
      return { status: 200, body: { ok: true, rev: st.flowRev } };
    },
    async flowRead() { if (failRead) throw new Error("мережа"); return { flow: clone(st.flow), rev: st.flowRev }; },
    async editsSend(list, rev) {
      st.log.push("edits"); st.editsCalls += 1;
      if (st.hookEdits && st.editsCalls === 1) { const h = st.hookEdits; st.hookEdits = null; h(); }
      if (st.throwEdits === "before") throw new Error("мережа");
      if (failEdits || (failEditsOn && st.editsCalls === failEditsOn)) return failEdits ?? { status: 500, body: { ok: false, error: "диск" } };
      if (rev !== st.editsRev) return { status: 409, body: { ok: false, code: "stale", rev: st.editsRev } };
      const refusal = serverRules(st.edits, list);
      if (refusal) { st.serverRefusals.push(refusal); return { status: 400, body: { ok: false, code: "forbidden", error: refusal } }; }
      st.edits = clone(list); bump("editsRev");
      if (st.throwEdits === "after") throw new Error("відповідь втрачено");
      return { status: 200, body: { ok: true, rev: st.editsRev } };
    },
    async editsRead() { st.editsReads += 1; if (st.failEditsRead) throw new Error("мережа"); return { edits: clone(st.edits), rev: st.editsRev }; },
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

test("setText: журнал-операція; текст не взятої нотатки лягає; взята → taken (агент забрав між читанням і записом); не нотатка → bad-text", async () => {
  const f = fake();
  f.st.edits.push(agentEdit(1, { status: "new", id: "fe_note01" }), agentEdit(2, { status: "new", id: "fe_edge01", kind: "add-edge", target: { edge: { from: "a", to: "b" } } })); f.st.editsRev = "q9";
  const { ctl } = mkCtl(f);
  const r = await ctl.setText("fe_note01", "  нове завдання  ");
  assert.deepEqual([r.ok, f.st.edits[0].text, f.st.log.at(-1)], [true, "нове завдання", "edits"]);
  assert.equal((await ctl.setText("fe_note01", "   ")).reason, "bad-text");
  assert.equal((await ctl.setText("fe_nope", "x")).reason, "gone");
  assert.equal((await ctl.setText("fe_edge01", "x")).reason, "bad-text");
  f.st.edits[0].status = "working"; f.st.editsRev = "q11";                                   // агент узяв, а оболонка цього ще не бачила
  const t = await ctl.setText("fe_note01", "пізно");
  assert.deepEqual([t.ok, t.reason, f.st.edits[0].text], [false, "taken", "нове завдання"]);
  f.st.edits[0].status = "new"; f.st.edits[0].replies.push({ id: "fr_ag9xxxx", author: "AI", text: "?", ts: "t", agent: true }); f.st.editsRev = "q12";
  assert.equal((await ctl.setText("fe_note01", "пізно")).reason, "taken");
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
import { historyText, sameEntry, REPLIES_MAX } from "../app/flow-commit.js";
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

test("ревʼю Т-Б5b (P1): агент посунув Фініш на ЗАСТАРІЛЕ `now` між журналом і змістом → свіжий prev.shifted інший → changed-meanwhile: файл не пишемо, журнал відкочено (відкат не посунув би вузол агента)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].nodes[2].pos = { col: 3, row: 0 }; f.st.flowRev = "r5"; };      // 3 = `now` першої спроби (розсув 2→3), але ВОНО вже агентське
  const r = await ctl.commit(ADD_SCREEN);
  assert.deepEqual([r.ok, r.reason, f.st.edits, f.st.log, f.st.flowRev], [false, "changed-meanwhile", [], ["edits", "flow", "edits"], "r5"], "жодного запису flow.json нашого");
  assert.deepEqual(f.st.flow.flows[0].nodes[2].pos, { col: 3, row: 0 }, "вузол агента на місці");
  assert.equal(f.st.flow.flows[0].nodes.some((n) => n.draft), false);
});

test("ревʼю Т-Б5b (P1b): на свіжому файлі розсув ІНШИЙ (агент додав вузол у клітинку) → changed-meanwhile; розсув ТОЙ САМИЙ (агент дописав стороннє) → правка ok, журнальний prev = файловий", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows[0].nodes.push({ id: "z", kind: "decision", pos: { col: 2, row: 0 } }); f.st.flowRev = "r5"; };
  const r = await ctl.commit(ADD_SCREEN);
  assert.deepEqual([r.ok, r.reason, f.st.edits], [false, "changed-meanwhile", []]);
  const g = fake(), c2 = mkCtl(g).ctl;
  g.st.hook = () => { g.st.flow.flows.push({ id: "agent-flow", nodes: [], edges: [] }); g.st.flowRev = "r5"; };
  const ok = await c2.commit(ADD_SCREEN);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(g.st.edits[0].prev.shifted.map((x) => x.node), ["end"], "розсув справді був");
  assert.deepEqual(ok.edit, g.st.edits[0], "результат несе ТОЙ САМИЙ запис, що в журналі (prev не розходиться з файлом)");
  const posOf = (id) => g.st.flow.flows[0].nodes.find((n) => n.id === id).pos.col;
  assert.deepEqual([posOf("end"), g.st.flow.flows[0].nodes.find((n) => n.draft).pos.col], [3, 2]);
  assert.equal(g.st.serverRefusals.length, 0);
});

test("ревʼю Т-Б5b: sameEntry — target і ПОВНИЙ prev (shifted теж); text не порівнюється; null ≡ відсутній", () => {
  assert.equal(sameEntry({ target: { a: 1 }, prev: { x: 2, shifted: [] } }, { target: { a: 1 }, prev: { shifted: [], x: 2 } }), true, "порядок ключів неважливий");
  assert.equal(sameEntry({ target: { a: 1 }, prev: { shifted: [1], x: 2 } }, { target: { a: 1 }, prev: { x: 2, shifted: [] } }), false, "shifted тепер у звірці");
  assert.equal(sameEntry({ target: { a: 1 }, prev: { x: 2 } }, { target: { a: 1 }, prev: { x: 3 } }), false);
  assert.equal(sameEntry({ target: { a: 1 }, prev: null }, { target: { a: 2 }, prev: null }), false, "target різний при однаковому prev");
  assert.equal(sameEntry({ target: { a: 1 }, prev: null, text: "x" }, { target: { a: 1 }, text: "y" }), true);
});

test("непевний збій ПІСЛЯ 409-повтору, а запис ЛІГ — edit у результаті = запис журналу (prev не розходиться з файлом)", async () => {
  const f = fake({ throwFlow: "after" }), { ctl } = mkCtl(f);
  f.st.hook = () => { f.st.flow.flows.push({ id: "agent-flow", nodes: [], edges: [] }); f.st.flowRev = "r5"; };      // розсув той самий → повтор пише
  const r = await ctl.commit(ADD_SCREEN);
  assert.deepEqual([r.ok, r.note, r.edit], [true, "lost-response", f.st.edits[0]]);
  assert.equal(f.st.edits[0].prev.shifted.length, 1);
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
  assert.deepEqual([r.reason, r.uncertain, f.st.editsCalls, f.st.log], ["error", undefined, 1, ["edits"]], "5xx без коду: перечитали журнал — запису нема → певно, зміст не пишемо");
  const g = fake({ failEdits: { status: 500, body: { ok: false, error: "диск" } }, failEditsRead: true }), c2 = mkCtl(g).ctl;
  const r2 = await c2.commit(addEdge());
  assert.deepEqual([r2.reason, r2.uncertain], ["error", true], "перечитати не вдалось — лишається непевною");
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
  assert.equal("id" in e.stack, false, "запис стека несе лише editId (ревʼю Т-Б5b)");
  assert.deepEqual([e.stack.type, e.stack.editId, e.stack.intent.op, Object.keys(e.stack.ids).sort()], ["edit", f.st.edits[0].id, "add-edge", ["dec", "edge", "flow", "node", "state", "sub"]]);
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

test("busy(): true, поки черга не порожня (і для undo/redo/restore — вони йдуть тією самою чергою); порожні стеки → reason empty; restore без flowRestore → unsupported", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  assert.equal(ctl.busy(), false);
  const p = ctl.commit(addEdge());
  assert.equal(ctl.busy(), true);
  await p;
  assert.equal(ctl.busy(), false);
  const u = ctl.undo();
  assert.equal(ctl.busy(), true);
  assert.equal((await u).ok, true);
  assert.deepEqual([(await ctl.redo()).ok, (await ctl.redo()).reason, (await ctl.undo()).ok, (await ctl.undo()).reason], [true, "empty", true, "empty"]);
  assert.equal((await ctl.restore("abcdef1")).reason, "unsupported");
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

/* ═══ Ревʼю Т-Б5b: виправлення контролера ═══ */
import { orphansOf } from "../app/flow-mutate.js";
const draftNodeId = (f) => f.st.flow.flows[0].nodes.find((n) => n.draft).id;
const seqRnd = () => { let i = 0; return () => ((i++ % 7) + 1) / 8; };
const mkRaw = (f, over = {}) => ({ ...f.api, pages: () => PAGES, now: () => "2026-11-27T10:00:00Z", rnd: seqRnd(), t: (k) => k,
  state: () => ({ raw: clone(f.st.flow), rev: f.st.flowRev, flowAbsent: false, flowError: null, edits: clone(f.st.edits), editsRev: f.st.editsRev, editsError: null }), accept() {}, ...over });
const agentTook = (rec) => { rec.status = "working"; rec.replies = [{ id: "fr_ag1xxxx", author: "AI", text: "беру", ts: "t", agent: true }]; };

test("undelete: `n` відновленого запису мусить перевищити найбільший n журналу (сервер: n must grow) — перенумерація, note renumbered, запис у кінець; вищий n лишається", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);                                                    // n=1
  await ctl.commit(addEdge("a", "start"));                                         // n=2
  const del = await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  assert.deepEqual(f.st.edits.map((e) => e.n), [2]);
  const back = await ctl.undelete(del.deleted);
  assert.deepEqual([back.ok, back.note, back.edit.n, f.st.serverRefusals], [true, "renumbered", 3, []], "n=1 ≤ max=2 → 3");
  assert.deepEqual(f.st.edits.map((e) => [e.kind, e.n]), [["add-edge", 2], ["add-screen", 3]], "в кінець");
  assert.equal(back.edit.id, del.deleted.record.id, "id той самий");
  const g = fake(), c2 = mkCtl(g).ctl;
  await c2.commit(addEdge("a", "start"));                                          // n=1
  await c2.commit(ADD_SCREEN);                                                     // n=2
  const d2 = await c2.commit({ op: "remove-node", flow: "f", node: draftNodeId(g) });
  const b2 = await c2.undelete(d2.deleted);
  assert.deepEqual([b2.ok, b2.note, g.st.edits.map((e) => e.n)], [true, undefined, [1, 2]], "n=2 > max=1 — лишається без перенумерації");
});

test("undelete: непевний збій змісту, а відновлення ЛІГ → той самий сигнал note — `renumbered` (з перенумерацією) або `lost-response`", async () => {
  for (const [first, expected] of [["edge", "renumbered"], ["screen", "lost-response"]]) {
    const f = fake(), { ctl } = mkCtl(f);
    if (first === "edge") { await ctl.commit(ADD_SCREEN); await ctl.commit(addEdge("a", "start")); } else { await ctl.commit(addEdge("a", "start")); await ctl.commit(ADD_SCREEN); }
    const del = await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
    f.st.throwFlow = "after";
    const back = await ctl.undelete(del.deleted);
    assert.deepEqual([back.ok, back.note, "renumbered" in back, f.st.serverRefusals], [true, expected, false, []], first);
  }
});

test("undelete ідемпотентний (N12): запис уже на місці й не взятий → журнал НЕ пишемо, зміст відновлюється, дубля нема; взятий → taken; блок змісту НЕ прибирає чужий (не вставлений нами) запис", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const del = await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  assert.equal((await ctl.undelete(del.deleted)).ok, true);
  f.st.log.length = 0;
  const again = await ctl.undelete(del.deleted);
  assert.deepEqual([again.ok, f.st.log, f.st.edits.length, f.st.flow.flows[0].nodes.filter((n) => n.draft).length], [true, ["flow"], 1, 1], "журналу не торкались");
  const gone = new Set(["a", draftNodeId(f)]);
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => !gone.has(n.id)); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)); f.st.flowRev = "r60";   // агент прибрав сусіда, наш вузол і ребра
  f.st.log.length = 0;
  const blocked = await ctl.undelete(del.deleted);
  assert.deepEqual([blocked.ok, blocked.reason, blocked.rollbackFailed, f.st.edits.length, f.st.log], [false, "blocked", undefined, 1, []], "запис не наш (уже був) — не прибираємо; блок — до відправки");
  agentTook(f.st.edits[0]); f.st.editsRev = "q60";
  f.st.log.length = 0;
  const taken = await ctl.undelete(del.deleted);
  assert.deepEqual([taken.ok, taken.reason, f.st.edits.length, f.st.edits[0].status, f.st.log], [false, "taken", 1, "working", []], "взятий агентом запис не чіпаємо; змісту не пишемо");
});

test("rollbackJournal не прибирає ВЗЯТИЙ запис (P3b) і зберігає чужі записи (M4): агент устиг взяти наш запис до відкату → rollbackFailed, запис лишається; чужий запис агента цілий", async () => {
  const f = fake();
  f.api.flowSend = async () => { agentTook(f.st.edits[0]); f.st.edits.push(agentEdit(9)); f.st.editsRev = "q50"; return { status: 400, body: { ok: false, code: "bad-flow" } }; };
  const { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.code, r.rollbackFailed, f.st.edits.map((e) => [e.kind, e.status]), f.st.serverRefusals], [false, "bad-flow", true, [["add-edge", "working"], ["note", "working"]], []]);
  const g = fake();
  g.api.flowSend = async () => { g.st.edits.push(agentEdit(9)); g.st.editsRev = "q50"; return { status: 400, body: { ok: false, code: "bad-flow" } }; };
  const r2 = await mkCtl(g).ctl.commit(addEdge());
  assert.deepEqual([r2.ok, r2.rollbackFailed, g.st.edits.map((e) => e.kind)], [false, undefined, ["note"]], "наш запис прибрано, агентський лишився");
});

test("rollbackJournal: запис уже відсутній (M19) → відкат вдалий без запису журналу (rollbackFailed не ставиться)", async () => {
  const f = fake();
  f.api.flowSend = async () => { f.st.edits = []; f.st.editsRev = "q50"; return { status: 400, body: { ok: false, code: "bad-flow" } }; };
  const { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.rollbackFailed, f.st.editsCalls], [false, undefined, 1]);
});

test("R9: зміст відкочено, а запис журналу взято між кроками → {taken, contentReverted:true}, НЕ падаємо в «removing + новий запис» (N16, M13); dropEdit — те саме; запис агента цілий", async () => {
  for (const via of ["remove", "drop"]) {
    const f = fake(), { ctl } = mkCtl(f);
    await ctl.commit(ADD_SCREEN);
    const id = f.st.edits[0].id, nodeId = draftNodeId(f);
    f.st.afterFlow = () => { agentTook(f.st.edits[0]); f.st.editsRev = "q9"; };                 // агент узяв запис після нашого відкату змісту
    const r = via === "remove" ? await ctl.commit({ op: "remove-node", flow: "f", node: nodeId }) : await ctl.dropEdit(id);
    assert.deepEqual([r.ok, r.reason, r.contentReverted, r.which], [false, "taken", true, "edits"], via);
    assert.deepEqual([f.st.edits.length, f.st.edits[0].status, f.st.serverRefusals], [1, "working", []], "запис агента не видалено й не додано нового");
    assert.equal(f.st.flow.flows[0].nodes.some((n) => n.id === nodeId), false, "зміст справді відкочено");
  }
});

test("findOwnCreate не бере ВЗЯТИХ записів (M20): знімок оболонки показує запис взятим → відкату створення (revertRecord) не пробуємо — журнал не перечитується зайвий раз", async () => {
  const f = fake(), { ctl, known } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const nodeId = draftNodeId(f);
  agentTook(f.st.edits[0]); f.st.editsRev = "q9";
  Object.assign(known, { edits: clone(f.st.edits), editsRev: f.st.editsRev });
  f.st.editsReads = 0;
  const r = await ctl.commit({ op: "remove-node", flow: "f", node: nodeId });
  assert.deepEqual([r.ok, r.edit.kind, f.st.flow.flows[0].nodes.find((n) => n.id === nodeId).removing, f.st.editsReads], [true, "remove-node", true, 1], "лише фінальне оновлення знімка");
});

test("предикат «осирота» (N15): removeOrphans знімає add-* без цілі і remove-* без позначки на живій цілі; НЕ знімає взяті, значення, змінене агентом (overridden), відповіді агента; count точний", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const rec = (n, o) => agentEdit(n, { status: "new", id: `fe_o${n}xxxx`, ...o });
  f.st.edits.push(
    rec(1, { kind: "add-edge", target: { edge: { from: "x", to: "y" } } }),
    rec(2, { kind: "add-edge", target: { edge: { from: "p", to: "q" } } }),
    rec(3, { kind: "remove-node", target: { node: "end" } }),                                         // ціль жива, позначки нема → осирота
    rec(4, { kind: "remove-node", target: { node: "a" }, status: "working" }),                          // взятий
    rec(5, { kind: "relabel", target: { edge: { from: "a", to: "end", el: "go" }, field: "label", next: "Чужий" } }),   // значення інше — overridden
    rec(6, { kind: "add-edge", target: { edge: { from: "m", to: "n" } }, replies: [{ id: "fr_a1xxxx", author: "AI", text: "?", ts: "t", agent: true }] }));
  f.st.editsRev = "q50";
  assert.equal(orphansOf(f.st.edits, f.st.flow).length, 3);
  const r = await ctl.removeOrphans();
  assert.deepEqual([r.ok, r.count, f.st.edits.map((e) => e.id)], [true, 3, ["fe_o4xxxx", "fe_o5xxxx", "fe_o6xxxx"]]);
  assert.equal(orphansOf(f.st.edits, f.st.flow).length, 0, "лічильник панелі й «Прибрати» — один предикат");
  const again = await ctl.removeOrphans();
  assert.deepEqual([again.count, f.st.log.filter((x) => x === "edits").length], [0, 1], "порожньо — без запису");
});

test("p5: add-edge a→end при наявному ребрі a→end з el:go, send кидає ДО запису → НЕ lost-response (edgeIn точний): журнал відкочено", async () => {
  const f = fake({ throwFlow: "before" }), { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge("a", "end"));
  assert.deepEqual([r.ok, r.reason, r.note, f.st.edits, f.st.flow.flows[0].edges.length], [false, "error", undefined, [], 2]);
});

test("відповідь-покруч: журнал записано, але відповідь кидає у геттері → перечитали, запис є → успіх; відкат із покрученою відповіддю → rollbackFailed (не голий виняток)", async () => {
  const f = fake();
  const orig = f.api.editsSend;
  f.api.editsSend = async (...a) => { const r = await orig(...a); return { get status() { throw new Error("злий геттер"); }, body: r.body }; };
  const { ctl } = mkCtl(f);
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, f.st.edits.length, f.st.flow.flows[0].edges.at(-1).draft], [true, 1, true], "запис ліг — не дублюємо й не відкочуємо");
  const g = fake();
  g.api.flowSend = async () => ({ status: 400, body: { ok: false, code: "bad-flow" } });
  const og = g.api.editsSend; let calls = 0;
  g.api.editsSend = async (...a) => { calls += 1; const x = await og(...a); return calls === 2 ? { get status() { throw new Error("злий геттер"); }, body: x.body } : x; };
  const r2 = await mkCtl(g).ctl.commit(addEdge());
  assert.deepEqual([r2.ok, r2.reason, r2.code, r2.rollbackFailed], [false, "error", "bad-flow", true], "непевний відкат журналу = rollbackFailed");
});

test("геттер, що кидає, у читанні: на повторі після 409 журналу → unreadable which edits (певна); у знімку → попереднє знання, операція ok", async () => {
  const f = fake();
  f.st.hookEdits = () => { f.st.edits = [agentEdit(5)]; f.st.editsRev = "q9"; };
  let n = 0;
  f.api.editsRead = async () => { n += 1; return n === 1 ? { edits: [], get rev() { throw new Error("злий геттер"); } } : { edits: clone(f.st.edits), rev: f.st.editsRev }; };
  const r = await mkCtl(f).ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.reason, r.which, f.st.log.filter((x) => x === "flow").length], [false, "unreadable", "edits", 0]);
  const g = fake();
  g.api.flowRead = async () => ({ flow: {}, get rev() { throw new Error("злий геттер"); } });
  g.api.editsRead = async () => ({ get edits() { throw new Error("злий геттер"); }, rev: "q1" });
  const r2 = await mkCtl(g).ctl.commit(renameFlow("Z"));
  assert.deepEqual([r2.ok, typeof r2.state.rev, r2.state.flowError], [true, "string", null]);
});

test("непевний запис журналу (note / delegate / reply / add-edge): відповідь втрачено, а запис ЛІГ → перечитали, знайшли за id/rid → успіх, БЕЗ дубля; запис НЕ ліг → певна відмова", async () => {
  const f = fake({ throwEdits: "after" }), { ctl } = mkCtl(f);
  const n = await ctl.commit({ op: "note", flow: "f", node: "a", text: "перевір" });
  assert.deepEqual([n.ok, f.st.edits.length, f.st.editsCalls], [true, 1, 1]);
  const d = await ctl.delegate({ code: "dead-end", flow: "f", ref: "a", text: "глухий кут" });
  assert.deepEqual([d.ok, f.st.edits.length, d.edit.id === f.st.edits.at(-1).id], [true, 2, true]);
  const rp = await ctl.reply(f.st.edits[0].id, "Так", "Я");
  assert.deepEqual([rp.ok, f.st.edits[0].replies.length], [true, 1]);
  const a = await ctl.commit(addEdge());
  assert.deepEqual([a.ok, f.st.edits.filter((e) => e.kind === "add-edge").length, f.st.flow.flows[0].edges.at(-1).draft], [true, 1, true]);
  const g = fake({ throwEdits: "before" }), c2 = mkCtl(g).ctl;
  const x = await c2.commit({ op: "note", flow: "f", node: "a", text: "x" });
  assert.deepEqual([x.ok, x.reason, x.uncertain, g.st.edits.length], [false, "error", undefined, 0]);
  const y = await c2.reply("fe_none", "t", "Я");
  assert.equal(y.reason, "gone");
  g.st.edits.push(agentEdit(3, { status: "new", id: "fe_rep001" })); g.st.editsRev = "q9";
  const z = await mkCtl(g).ctl.reply("fe_rep001", "t", "Я");
  assert.deepEqual([z.ok, z.reason, g.st.edits.find((e) => e.id === "fe_rep001").replies.length], [false, "error", 0], "до запису кинуло — відповіді нема, певно");
});

test("область (setScope) зафіксована на постановці в чергу: змінилась, поки правка летіла → запис у стек НЕ кладемо; без зміни — кладемо; lost-response теж кладе (N13)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  ctl.setScope("it1|f");
  const p = ctl.commit(renameFlow("A")); ctl.setScope("it1|g");
  const r = await p;
  assert.deepEqual([r.ok, r.stack, ctl.stackSize()], [true, undefined, { undo: 0, redo: 0 }]);
  const q = await ctl.commit(renameFlow("B"));
  assert.deepEqual([q.stack.type, ctl.stackSize().undo], ["edit", 1]);
  const g = fake({ throwFlow: "after" }), c2 = mkCtl(g).ctl;
  const l = await c2.commit(addEdge());
  assert.deepEqual([l.note, l.stack.type, c2.stackSize().undo, "id" in l.stack], ["lost-response", "edit", 1, false]);
  const nn = await c2.commit({ op: "note", flow: "f", node: "a", text: "x" });
  assert.deepEqual([nn.stack.type, "id" in nn.stack], ["edit", false], "запис стека несе лише editId і для нотатки");
});

test("id запису лишається тим самим на повторі після 409 журналу (M8, невсталений rnd); при колізії зі свіжим списком — інший (N10)", async () => {
  const f = fake(), sent = [];
  const orig = f.api.editsSend;
  f.api.editsSend = async (list, rev) => { sent.push(list.at(-1).id); if (sent.length === 1) { f.st.edits = [agentEdit(5)]; f.st.editsRev = "q9"; } return orig(list, rev); };
  const r = await createEditController(mkRaw(f)).commit(addEdge());
  assert.deepEqual([r.ok, sent.length, sent[0] === sent[1], f.st.edits.at(-1).id === sent[0], f.st.edits.at(-1).n], [true, 2, true, true, 6]);
  const g = fake(), seen = [];
  const og = g.api.editsSend;
  g.api.editsSend = async (list, rev) => { seen.push(list.at(-1).id); if (seen.length === 1) { g.st.edits = [agentEdit(5, { id: list.at(-1).id })]; g.st.editsRev = "q9"; } return og(list, rev); };
  const r2 = await createEditController(mkRaw(g)).commit(addEdge());
  assert.deepEqual([r2.ok, seen[1] !== seen[0], g.st.edits.length, new Set(g.st.edits.map((e) => e.id)).size, g.st.serverRefusals], [true, true, 2, 2, []], "агентський запис із тим самим id не затерто");
});

test("оновлення знімка в кінці операції (M28): те, що агент записав ПІСЛЯ нашого запису, потрапляє в result.state і в accept; файл без вмісту з непорожнім rev — нечитний, не «порожній» (N9)", async () => {
  const f = fake(), { ctl, known } = mkCtl(f);
  f.st.afterFlow = () => { f.st.flow.flows[0].title = "Агент"; f.st.flowRev = "r77"; };
  const r = await ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.state.rev, r.state.raw.flows[0].title, known.rev], [true, "r77", "Агент", "r77"]);
  const g = fake({ flow: null, flowRev: "r5" }), c2 = mkCtl(g, { raw: null, rev: "r5", flowAbsent: true }).ctl;
  const w = await c2.commit({ op: "add-flow", parent: null, title: "Н" });
  assert.deepEqual([w.ok, w.reason, w.which, g.st.log], [false, "unreadable", "flow", []], "rev непорожній — файл не «відсутній»");
  assert.deepEqual([w.state.flowAbsent, w.state.flowError, w.state.rev], [false, "unreadable", "r5"]);
  const h = fake({ flow: null, flowRev: "" }), c3 = mkCtl(h, { raw: null, rev: "", flowAbsent: true }).ctl;
  const w2 = await c3.commit({ op: "add-flow", parent: null, title: "Н" });
  assert.deepEqual([w2.ok, w2.state.flowAbsent === false, w2.state.flowError], [true, true, null]);
});

test("геттер, що кидає, у ПЕРЕчитуванні на непевному шляху: flowRead → reason unknown (не голий виняток); editsRead при відкаті → rollbackFailed", async () => {
  const f = fake({ throwFlow: "after" });
  f.api.flowRead = async () => ({ flow: {}, get rev() { throw new Error("злий геттер"); } });
  const r = await mkCtl(f).ctl.commit(addEdge());
  assert.deepEqual([r.ok, r.reason, r.uncertain, f.st.edits.length], [false, "unknown", true, 1], "стан невідомий — запис лишається (фільтр Р19)");
  const g = fake();
  g.api.flowSend = async () => ({ status: 400, body: { ok: false, code: "bad-flow" } });
  let n = 0; const orig = g.api.editsRead;
  g.api.editsRead = async () => { n += 1; return { get edits() { throw new Error("злий геттер"); }, rev: "q1" }; };
  const r2 = await mkCtl(g).ctl.commit(addEdge());
  assert.deepEqual([r2.ok, r2.code, r2.rollbackFailed, g.st.edits.length], [false, "bad-flow", true, 1]);
  void orig; void n;
});

/* ═══ Т-Б5c: Cmd+Z / ⇧Cmd+Z, повернення з історії ═══ */
const MOVE = { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 2 } }] };
const restoreApi = (f, over = {}) => { f.api.flowRestore = over.fn ?? (async () => ({ status: 200, body: { ok: true, rev: f.st.flowRev, history: { sha: "b2c3d4e" } } })); };

test("undo: скасовує останню правку (зміст→запис), redo повертає її з ТИМИ САМИМИ id вузлів; нова правка скидає redo", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "B", pageId: "home", name: null });
  const nodeId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "edit"]);
  assert.deepEqual([f.st.edits, f.st.flow.flows[0].nodes.some((n) => n.draft)], [[], false]);
  assert.match(f.st.histories.at(-1), /^↶ /, "історія: «↶ » + текст правки");
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 });
  const r = await ctl.redo();
  assert.deepEqual([r.ok, r.undid], [true, "edit"]);
  assert.deepEqual([f.st.flow.flows[0].nodes.find((n) => n.draft).id, f.st.edits.length], [nodeId, 1]);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 });
  await ctl.undo(); await ctl.commit(addEdge());
  assert.equal((await ctl.redo()).ok, false, "redo після нової правки порожній");
});

test("redo змістової правки: новий запис журналу (новий id і n), але ті самі id вузлів; наступний undo скасовує саме НОВИЙ запис", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const [oldId, nodeId] = [f.st.edits[0].id, draftNodeId(f)];
  await ctl.undo(); await ctl.redo();
  assert.deepEqual([f.st.edits.length, f.st.edits[0].id !== oldId, f.st.edits[0].n, draftNodeId(f), f.st.edits[0].target.node], [1, true, 1, nodeId, nodeId]);
  const again = await ctl.undo();
  assert.deepEqual([again.ok, f.st.edits, f.st.flow.flows[0].nodes.some((n) => n.draft)], [true, [], false], "запис стека вказує на новий editId");
});

test("undo відмовляє на взятій правці й очищує стек (reason taken); зміст не чіпано; історія — єдиний шлях назад", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start")); await ctl.commit({ op: "add-state", flow: "f", node: "a", name: "Помилка" });
  const before = clone(f.st.flow);
  f.st.edits[1].status = "working"; f.st.editsRev = "q9";
  f.st.log.length = 0;
  const r = await ctl.undo();
  assert.deepEqual([r.ok, r.reason, r.undid, f.st.log, f.st.flow], [false, "taken", "edit", [], before], "жодного запису");
  assert.deepEqual([ctl.stackSize(), (await ctl.undo()).reason], [{ undo: 0, redo: 0 }, "empty"], "стек очищено: не скасовуємо «поверх» узятої правки");
  assert.equal(f.st.edits.length, 2);
});

test("undo: запису вже нема в журналі → gone, вершину знято (нижчі записи лишаються); після зміни значення агентом → note changed, стек очищено, зміст не чіпали", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start")); await ctl.commit(renameFlow("Нова"));
  f.st.edits = f.st.edits.filter((e) => e.kind !== "rename-flow"); f.st.editsRev = "q8";
  const g = await ctl.undo();
  assert.deepEqual([g.ok, g.reason, ctl.stackSize().undo], [false, "gone", 1]);
  const h = fake(), c2 = mkCtl(h).ctl;
  await c2.commit(renameFlow("Нова"));
  h.st.flow.flows[0].title = "Агент"; h.st.flowRev = "r8";
  const r = await c2.undo();
  assert.deepEqual([r.ok, r.note, h.st.flow.flows[0].title, h.st.edits, c2.stackSize()], [true, "changed", "Агент", [], { undo: 0, redo: 0 }]);
});

test("undo: blocked (агент прийняв вузол) → стек очищено, reason blocked, нічого не пишемо; невдача мережі стек НЕ чіпає", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  delete f.st.flow.flows[0].nodes.find((n) => n.draft).draft; f.st.flowRev = "r9";
  f.st.log.length = 0;
  const r = await ctl.undo();
  assert.deepEqual([r.ok, r.reason, f.st.log, ctl.stackSize()], [false, "blocked", [], { undo: 0, redo: 0 }]);
  const g = fake(), c2 = mkCtl(g).ctl;
  await c2.commit(renameFlow("Нова"));
  g.st.throwFlow = "before";
  const bad = await c2.undo();
  assert.deepEqual([bad.ok, c2.stackSize().undo], [false, 1], "тимчасовий збій: користувач повторить");
  g.st.throwFlow = null;
  assert.equal((await c2.undo()).ok, true);
});

test("Cmd+Z розкладки: undo повертає pos без журналу й без history (і не кладе в стек); redo знову; на чужу зміну → changed, стек очищено", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(MOVE);
  f.st.log.length = 0; f.st.histories.length = 0;
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid, f.st.flow.flows[0].nodes[1].pos, f.st.log, f.st.histories], [true, "layout", { col: 1, row: 0 }, ["flow"], [null]]);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 }, "скасування розкладки НЕ поповнює undo");
  assert.equal((await ctl.redo()).ok, true);
  assert.deepEqual([f.st.flow.flows[0].nodes[1].pos, ctl.stackSize()], [{ col: 1, row: 2 }, { undo: 1, redo: 0 }]);
  f.st.flow.flows[0].nodes[1].pos = { col: 5, row: 5 }; f.st.flowRev = "r9";                      // агент/власник перемістив ще раз
  const stale = await ctl.undo();
  assert.deepEqual([stale.ok, stale.note, f.st.flow.flows[0].nodes[1].pos], [true, "changed", { col: 5, row: 5 }]);
  assert.deepEqual([(await ctl.undo()).reason, ctl.stackSize()], ["empty", { undo: 0, redo: 0 }], "стек очищено");
});

test("redo розкладки: чужа зміна → changed, стек очищено", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(MOVE); await ctl.undo();
  f.st.flow.flows[0].nodes[1].pos = { col: 4, row: 4 }; f.st.flowRev = "r9";
  const r = await ctl.redo();
  assert.deepEqual([r.ok, r.note, ctl.stackSize(), f.st.flow.flows[0].nodes[1].pos], [true, "changed", { undo: 0, redo: 0 }, { col: 4, row: 4 }]);
});

test("Cmd+Z видалення власної чернетки: undo повертає елемент і запис журналу (ті самі id/n) без history; redo видаляє знову, а наступний undo знову повертає (запис стека оновлено)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const snap = clone({ flow: f.st.flow, edits: f.st.edits });
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  f.st.histories.length = 0;
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid, f.st.flow, f.st.edits, f.st.histories.filter((h) => h !== null)], [true, "delete-draft", snap.flow, snap.edits, []]);
  const r = await ctl.redo();
  assert.deepEqual([r.ok, f.st.edits, f.st.flow.flows[0].nodes.some((n) => n.draft)], [true, [], false]);
  const u2 = await ctl.undo();
  assert.deepEqual([u2.ok, f.st.flow, f.st.edits], [true, snap.flow, snap.edits]);
});

test("змішаний стек LIFO: edit → layout → edit → delete-draft; чотири undo знімають у зворотному порядку (запис журналу, повернутий undelete, знову скасовний)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start"));
  await ctl.commit({ ...MOVE, moves: [{ ...MOVE.moves[0], to: { col: 1, row: 3 } }] });
  await ctl.commit({ op: "add-screen", flow: "f", from: { node: "end", state: null }, side: "B", pageId: "home", name: null });
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  const kinds = []; for (let i = 0; i < 4; i++) kinds.push((await ctl.undo()).undid);
  assert.deepEqual(kinds, ["delete-draft", "edit", "layout", "edit"], "undo повертає тип скасованого запису");
  assert.deepEqual([f.st.flow.flows[0].nodes[1].pos, f.st.flow.flows[0].edges.filter((e) => e.draft).length, f.st.flow.flows[0].nodes.some((n) => n.draft), f.st.edits], [{ col: 1, row: 0 }, 0, false, []]);
});

test("змішаний стек LIFO, redo: чотири redo повертають у прямому порядку", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start"));
  await ctl.commit({ ...MOVE, moves: [{ ...MOVE.moves[0], to: { col: 1, row: 3 } }] });
  await ctl.commit(ADD_SCREEN);
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  for (let i = 0; i < 4; i++) await ctl.undo();
  const kinds = []; for (let i = 0; i < 4; i++) kinds.push((await ctl.redo()).undid);
  assert.deepEqual(kinds, ["edit", "layout", "edit", "delete-draft"]);
  assert.deepEqual([f.st.flow.flows[0].nodes[1].pos, f.st.flow.flows[0].nodes.some((n) => n.draft), f.st.edits.map((e) => e.kind)], [{ col: 1, row: 3 }, false, ["add-edge"]], "після redo видалення чернетка знову видалена, її запис прибрано");
});

test("взята правка ПІД записами layout: undo layout проходить, наступний undo (edit) → taken і стек очищено", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start"));
  await ctl.commit(MOVE);
  f.st.edits[0].status = "working"; f.st.editsRev = "q9";
  assert.equal((await ctl.undo()).ok, true, "розкладку скасувати можна завжди");
  assert.deepEqual([(await ctl.undo()).reason, (await ctl.undo()).reason], ["taken", "empty"]);
});

test("невдалий commit розкладки не потрапляє в стек; зміна scope (флоу/ітерація) очищує записи всіх типів, включно з redo", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const bad = await ctl.commit({ op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 9, row: 9 }, to: { col: 1, row: 2 } }] });
  assert.deepEqual([bad.ok, bad.reason, ctl.stackSize()], [false, "changed", { undo: 0, redo: 0 }]);
  await ctl.commit(renameFlow("Нова")); await ctl.commit(renameFlow("Ще")); await ctl.undo();
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 1 });
  ctl.setScope("it1|f"); ctl.setScope("it1|g");
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 0 });
});

test("scope змінився, поки undo/redo стояли в черзі → scope-changed, нічого не робимо (стек нової області не чіпаємо); змінився посеред виконання → стек очищений і не поповнюється", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  ctl.setScope("it1|f");
  await ctl.commit(renameFlow("A")); await ctl.commit(renameFlow("B"));
  const p = ctl.undo(); ctl.setScope("it1|g");
  const r = await p;
  assert.deepEqual([r.ok, r.reason, f.st.flow.flows[0].title, ctl.stackSize()], [false, "scope-changed", "B", { undo: 0, redo: 0 }], "зміст не чіпали");
  const g = fake(), c2 = mkCtl(g).ctl;
  c2.setScope("it1|f");
  await c2.commit(renameFlow("A")); await c2.undo();
  const q = c2.redo(); c2.setScope("it1|g");
  assert.deepEqual([(await q).reason, c2.stackSize(), g.st.flow.flows[0].title], ["scope-changed", { undo: 0, redo: 0 }, "F"]);
  const h = fake(), c3 = mkCtl(h).ctl;
  c3.setScope("it1|f");
  await c3.commit(renameFlow("A"));
  h.st.hook = () => c3.setScope("it1|g");                          // область міняється ПІД ЧАС undo (у польоті)
  const mid = await c3.undo();
  assert.deepEqual([mid.ok, c3.stackSize()], [true, { undo: 0, redo: 0 }], "запис не перекочував у redo нової області");
});

test("undelete відмовляє (зміст) → undo повертає reason і стек очищено; запис журналу не лишається осиротілим", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  const gone = new Set(["a"]);
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => !gone.has(n.id)); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)); f.st.flowRev = "r9";   // агент прибрав вузол-джерело
  const r = await ctl.undo();
  assert.deepEqual([r.ok, r.undid, f.st.edits, ctl.stackSize()], [false, "delete-draft", [], { undo: 0, redo: 0 }]);
});

test("невдалий redo → redo очищено, reason назовні; undo-частина стека лишається", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(renameFlow("Один")); await ctl.commit(ADD_SCREEN);
  await ctl.undo();
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => n.id !== "a"); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => e.from !== "a" && e.to !== "a"); f.st.flowRev = "r9";
  const r = await ctl.redo();
  assert.deepEqual([r.ok, r.reason, ctl.stackSize()], [false, "no-node", { undo: 1, redo: 0 }]);
  assert.equal((await ctl.redo()).reason, "empty");
});

test("restore: після повернення записи new без цілі зникли, working — лишились, дописано note з target.restore і cancels; стек очищено", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(addEdge("a", "start"));
  const pre = clone(f.st.flow);                                                               // «точка історії»: файл ДО правки
  await ctl.commit({ op: "add-state", flow: "f", node: "a", name: "Помилка" });
  f.st.edits[0].status = "working"; f.st.editsRev = "q40";
  f.api.flowRestore = async ({ sha, rev }) => { f.st.flow = clone(pre); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => !e.draft); f.st.flowRev = "r30"; return { status: 200, body: { ok: true, rev: "r30" } }; };
  const c2 = mkCtl(f).ctl;
  const r = await c2.restore("a1b2c3d4");
  assert.equal(r.ok, true, JSON.stringify(r));
  const note = f.st.edits.find((e) => e.kind === "note" && e.target.restore);
  assert.deepEqual([note.status, note.target.restore.sha, note.target.restore.cancels.length], ["new", "a1b2c3d4", 1], "working-правка add-edge скасована; new add-state без цілі прибрана з журналу");
  assert.equal(f.st.edits.some((e) => e.kind === "add-state"), false);
  assert.equal((await c2.undo()).ok, false, "стек очищено");
  assert.deepEqual([f.st.edits.length, f.st.serverRefusals], [2, []]);
});

test("restore: тіло {sha, rev} зі СВІЖОГО rev; cancels — лише working (done і new із відповіддю агента не входять); n запису більший за найбільший у журналі (включно з прибраними); at за замовчуванням now, або з opts", async () => {
  const f = fake();
  const rec = (n, o) => agentEdit(n, { status: "new", id: `fe_c${n}xxxxx`, kind: "add-edge", target: { edge: { from: `x${n}`, to: "y" } }, ...o });
  f.st.edits = [rec(1, { status: "working" }), rec(2, { status: "done" }), rec(3, { replies: [{ id: "fr_a1xxxx", author: "AI", text: "?", ts: "t", agent: true }] }), rec(7, {}), rec(4, { status: "working" }), rec(5, { status: "working", target: { edge: { from: "start", to: "a" } } })];   // 5: приземлена (ребро є у файлі) — не скасована
  f.st.editsRev = "q5"; f.st.flowRev = "r12";
  let got = null;
  f.api.flowRestore = async (body) => { got = body; return { status: 200, body: { ok: true, rev: "r13" } }; };
  const { ctl } = mkCtl(f);
  const r = await ctl.restore("a1b2c3d4e5", { at: "2026-11-27T09:00:00+01:00" });
  assert.deepEqual(got, { sha: "a1b2c3d4e5", rev: "r12" });
  const note = f.st.edits.at(-1);
  assert.deepEqual([r.ok, note.n, note.target.restore.cancels, note.target.restore.at, f.st.edits.some((e) => e.id === "fe_c7xxxxx"), f.st.edits.length], [true, 8, ["fe_c1xxxxx", "fe_c4xxxxx"], "2026-11-27T09:00:00+01:00", false, 6], "new без цілі (n=7) прибрано; n запису = 8 (> 7)");
  assert.deepEqual(f.st.serverRefusals, []);
  const g = fake(), seenAt = [];
  g.api.flowRestore = async () => ({ status: 200, body: { ok: true, rev: g.st.flowRev } });
  await mkCtl(g).ctl.restore("a1b2c3d4");
  assert.equal(g.st.edits[0].target.restore.at, "2026-11-27T10:00:00Z", "без opts.at — час повернення (now)");
  void seenAt;
});

test("restore: відмови сервера → reason = код, журнал і стек не чіпаємо; непевний збій (виняток, 5xx без коду, покручена відповідь) → error+uncertain", async () => {
  for (const [resp, reason] of [[{ status: 409, body: { ok: false, code: "downgrade", rev: "r1" } }, "downgrade"], [{ status: 400, body: { ok: false, code: "bad-sha" } }, "bad-sha"],
    [{ status: 404, body: { ok: false, code: "sha-not-found" } }, "sha-not-found"], [{ status: 409, body: { ok: false, code: "stale", rev: "r9" } }, "stale"],
    [{ status: 400, body: { ok: false, code: "missing-rev" } }, "missing-rev"], [{ status: 400, body: { ok: false, code: "bad-flow" } }, "bad-flow"], [{ status: 503, body: { ok: false, code: "busy" } }, "busy"]]) {
    const f = fake(), { ctl } = mkCtl(f);
    await ctl.commit(addEdge());
    f.api.flowRestore = async () => resp;
    const c2 = mkCtl(f).ctl;
    const r = await c2.restore("a1b2c3d4");
    assert.deepEqual([r.ok, r.reason, r.uncertain, f.st.edits.length], [false, reason, undefined, 1], reason);
  }
  for (const fn of [async () => { throw new Error("мережа"); }, async () => ({ status: 500, body: null }), async () => ({ get status() { throw new Error("злий геттер"); } }), async () => ({ status: 200, body: { ok: false } })]) {
    const f = fake(); f.api.flowRestore = fn;
    const r = await mkCtl(f).ctl.restore("a1b2c3d4");
    assert.deepEqual([r.ok, r.reason, r.uncertain, f.st.edits], [false, "error", true, []]);
  }
  const f = fake(); let calls = 0; f.api.flowRestore = async () => { calls += 1; return { status: 200, body: { ok: true, rev: "r1" } }; };
  const bad = await mkCtl(f).ctl.restore("не-sha");
  assert.deepEqual([bad.ok, bad.reason, calls], [false, "bad-sha", 0], "очевидно хибний sha — на сервер не йдемо");
});

test("restore: запис-нотатка не вдався → повернення НЕ скасовується: ok:true, note journal-note-failed, стек очищено, журнал не змінено; нечитний журнал — теж", async () => {
  const f = fake(), toggle = { fail: false };
  f.api.flowRestore = async () => ({ status: 200, body: { ok: true, rev: f.st.flowRev, history: { sha: "b2c3d4e" } } });
  const ctl = createEditController(mkRaw(f, { flowRestore: f.api.flowRestore, editsSend: async (l, r) => (toggle.fail ? { status: 400, body: { ok: false, code: "forbidden" } } : f.api.editsSend(l, r)) }));
  await ctl.commit(renameFlow("Нова")); await ctl.commit(renameFlow("Ще"));
  assert.equal(ctl.stackSize().undo, 2);
  toggle.fail = true;
  const before = clone(f.st.edits);
  const r = await ctl.restore("a1b2c3d4");
  assert.deepEqual([r.ok, r.note, r.history, r.edit, ctl.stackSize(), f.st.edits], [true, "journal-note-failed", { sha: "b2c3d4e" }, undefined, { undo: 0, redo: 0 }, before]);
  const g = fake();
  let reads = 0;                                                                                // перше читання (перед сервером) вдається, перечитування ПІСЛЯ повернення — ні
  g.api.flowRestore = async () => ({ status: 200, body: { ok: true, rev: g.st.flowRev } });
  const c5 = createEditController(mkRaw(g, { flowRestore: g.api.flowRestore, editsRead: async () => { reads += 1; if (reads > 1) throw new Error("мережа"); return { edits: [], rev: g.st.editsRev }; } }));
  const r5 = await c5.restore("a1b2c3d4");
  assert.deepEqual([r5.ok, r5.note, g.st.edits.length], [true, "journal-note-failed", 0]);
});

test("restore: стек скасування очищується при успіху (навіть якщо запис нотатки не вдався)", async () => {
  const f = fake();
  f.api.flowRestore = async () => ({ status: 200, body: { ok: true, rev: f.st.flowRev } });
  const { ctl } = mkCtl(f);
  await ctl.commit(renameFlow("A")); await ctl.commit(renameFlow("B")); await ctl.undo();
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 1 });
  assert.equal((await ctl.restore("a1b2c3d4")).ok, true);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 0 });
});

/* ═══ Т-Б5c, ревʼю: F1–F5 і дрібні нотатки ═══ */
test("F1 restore: rev у flowRestore — зі СВІЖОГО читання, а не зі знімка оболонки (агент записав, оболонка ще не прийняла)", async () => {
  const f = fake(), { ctl, known } = mkCtl(f);
  f.st.flowRev = "r7";                                                                          // агент записав flow.json; знімок оболонки лишився r1
  assert.equal(known.rev, "r1");
  let got = null;
  f.api.flowRestore = async (b) => { got = b; return { status: 200, body: { ok: true, rev: "r8" } }; };
  const r = await mkCtl(f, { rev: "r1" }).ctl.restore("a1b2c3d4");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(got, { sha: "a1b2c3d4", rev: "r7" });
  void ctl;
});

test("F2 delete-draft: тимчасовий збій undo (журнал нечитний) стек НЕ очищує; повтор проходить; нетимчасова відмова — очищує", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  assert.deepEqual(ctl.stackSize(), { undo: 2, redo: 0 });
  f.st.failEditsRead = true;
  const bad = await ctl.undo();
  assert.deepEqual([bad.ok, bad.reason, bad.undid, ctl.stackSize()], [false, "unreadable", "delete-draft", { undo: 2, redo: 0 }]);
  f.st.failEditsRead = false;
  const ok = await ctl.undo();
  assert.deepEqual([ok.ok, ctl.stackSize()], [true, { undo: 1, redo: 1 }]);
  // нетимчасова відмова (такий запис уже в журналі й узятий агентом → taken) очищує стек — поведінка не змінилась
  const g = fake(), c2 = mkCtl(g).ctl;
  await c2.commit(ADD_SCREEN);
  const rec = clone(g.st.edits[0]);
  await c2.commit({ op: "remove-node", flow: "f", node: draftNodeId(g) });
  g.st.edits = [{ ...rec, status: "working" }]; g.st.editsRev = "q99";
  const t = await c2.undo();
  assert.deepEqual([t.ok, t.reason, c2.stackSize()], [false, "taken", { undo: 0, redo: 0 }]);
});

test("F2 redo: тимчасовий збій redo лишає запис у redo; повтор проходить", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(MOVE); await ctl.undo();
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 });
  f.st.throwFlow = "before";
  const bad = await ctl.redo();
  assert.deepEqual([bad.ok, ctl.stackSize()], [false, { undo: 0, redo: 1 }]);
  f.st.throwFlow = null;
  assert.equal((await ctl.redo()).ok, true);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 });
});

test("F3 layout undo: відмова саме цього запису (no-node: вузол видалено) знімає ЛИШЕ вершину, нижчий запис лишається", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(renameFlow("Нова")); await ctl.commit(MOVE);
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => n.id !== "a"); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => e.from !== "a" && e.to !== "a"); f.st.flowRev = "r9";
  const r = await ctl.undo();
  assert.deepEqual([r.ok, r.reason, r.undid, ctl.stackSize()], [false, "no-node", "layout", { undo: 1, redo: 0 }]);
  assert.equal((await ctl.undo()).undid, "edit", "нижній запис ще доступний");
});

test("F4 restore: журнал нечитний ДО повернення → відмова unreadable/edits, flowRestore НЕ викликано, стек не чіпано (кидає, error, не список)", async () => {
  for (const editsRead of [async () => { throw new Error("мережа"); }, async () => ({ error: "побитий json", rev: "q1" }), async () => ({ edits: "не список", rev: "q1" })]) {
    const f = fake(); let calls = 0;
    f.api.flowRestore = async () => { calls += 1; return { status: 200, body: { ok: true, rev: "r9" } }; };
    const ctl = createEditController(mkRaw(f, { flowRestore: f.api.flowRestore, editsRead }));
    const r = await ctl.restore("a1b2c3d4");
    assert.deepEqual([r.ok, r.reason, r.which, calls], [false, "unreadable", "edits", 0]);
  }
});

test("F5 undo: покручений запис журналу (bad-intent) знімає вершину — Cmd+Z не блокується назавжди", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(renameFlow("Нова")); await ctl.commit(addEdge("a", "start"));
  f.st.edits[1].target = {}; f.st.editsRev = "q9";                                              // add-edge без target.edge
  const r = await ctl.undo();
  assert.deepEqual([r.ok, r.reason, ctl.stackSize()], [false, "bad-intent", { undo: 1, redo: 0 }]);
  assert.equal((await ctl.undo()).ok, true, "наступний запис скасовується");
});

test("redo видалення чернетки без нового запису (надгробка нема) → стек очищено, застарілий запис не вертається в undo", async () => {
  const f = fake(), { ctl, known } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  await ctl.commit({ op: "remove-node", flow: "f", node: draftNodeId(f) });
  await ctl.undo();
  const stale = { ...known, raw: clone(known.raw), edits: clone(known.edits) };                  // знімок оболонки (чернетка ще є) — далі її прибирають поза нашим знімком
  f.st.flow.flows[0].nodes = f.st.flow.flows[0].nodes.filter((n) => !n.draft); f.st.flow.flows[0].edges = f.st.flow.flows[0].edges.filter((e) => !e.draft); f.st.flowRev = "r9";
  assert.equal(stale.raw.flows[0].nodes.some((n) => n.draft), true);
  Object.assign(known, stale);                                                                  // оболонка ще не прийняла зміну
  const r = await ctl.redo();
  assert.deepEqual([r.ok, r.deleted === undefined ? null : r.deleted.removed, ctl.stackSize()], [true, null, { undo: 0, redo: 0 }], JSON.stringify(r).slice(0, 300));
});

test("публічний результат commit: stack — заморожена копія, а не внутрішній запис стека", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const r = await ctl.commit(renameFlow("Нова"));
  assert.equal(Object.isFrozen(r.stack), true);
  assert.throws(() => { r.stack.type = "layout"; });
  assert.equal((await ctl.undo()).undid, "edit", "внутрішній запис не зачеплено");
});

test("undoDepthOf: глибина правки в стеку (розкладка між правками рахується); після undo — 0 / зсув; невідомий id — 0", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const a = await ctl.commit(addEdge("a", "start"));
  const layout = { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 2 } }] };
  await ctl.commit(layout);
  const b = await ctl.commit(addEdge("a", "end"));
  const idA = a.stack.editId, idB = b.stack.editId;
  assert.deepEqual([ctl.undoDepthOf(idB), ctl.undoDepthOf(idA), ctl.undoDepthOf("nope")], [1, 3, 0]);
  assert.equal((await ctl.undo()).ok, true);
  assert.deepEqual([ctl.undoDepthOf(idB), ctl.undoDepthOf(idA)], [0, 2]);
});

test("add-screen без from (Т-Б21e, D8): commit → журнал+файл; ⌘Z прибирає лише вузол-чернетку; ⇧⌘Z повертає ТОЙ САМИЙ вузол; без ребер", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const free = { op: "add-screen", flow: "f", pageId: "home", name: null, cell: { col: 7, row: 4 } };
  const before = clone(f.st.flow);
  const r = await ctl.commit(free);
  assert.equal(r.ok, true, r.reason);
  const node = f.st.flow.flows[0].nodes.find((n) => n.draft);
  assert.deepEqual([node.page, node.pos, f.st.flow.flows[0].edges.length], ["home", { col: 7, row: 4 }, 2], "вузол є, ребер не додано");
  assert.deepEqual([f.st.edits.length, f.st.edits[0].kind, f.st.edits[0].target.edge], [1, "add-screen", undefined]);
  assert.equal(partitionLanded(f.st.edits, f.st.flow).orphans.length, 0, "приземлилось — не осирота");
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "edit"]);
  assert.deepEqual([f.st.flow, f.st.edits], [before, []], "відкат: файл як до, запис знято");
  const rd = await ctl.redo();
  assert.equal(rd.ok, true, rd.reason);
  assert.deepEqual(f.st.flow.flows[0].nodes.find((n) => n.draft).id, node.id, "redo — ті самі id");
  assert.equal(f.st.edits.length, 1);
});

/* ── flow-2g Г3: група намірів одним кроком ⌘Z ── */
const RM_EDGE = { op: "remove-edge", flow: "f", edge: { from: "start", to: "a" } };
const RM_A = { op: "remove-node", flow: "f", node: "a" };
const marks = (f) => [f.st.flow.flows[0].edges[0].removing ?? null, f.st.flow.flows[0].nodes[1].removing ?? null];

test("Г3: commitMany — N намірів дають N записів журналу й ОДИН запис стека; ⌘Z повертає все, ⇧⌘Z прибирає знову, ⌘Z знову повертає", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const r = await ctl.commitMany([RM_EDGE, RM_A]);
  assert.equal(r.ok, true);
  assert.deepEqual([r.count, r.of], [2, 2]);
  assert.deepEqual(f.st.log, ["edits", "flow", "edits", "flow"], "другий намір — на свіжому знімку: жодного 409 stale і повторного запису");
  assert.deepEqual(f.st.edits.map((e) => [e.kind, e.n]), [["remove-edge", 1], ["remove-node", 2]]);
  assert.deepEqual(marks(f), [true, true]);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 });
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "batch"]);
  assert.deepEqual(f.st.edits, []);
  assert.deepEqual(marks(f), [null, null]);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 });
  const rd = await ctl.redo();
  assert.deepEqual([rd.ok, rd.undid], [true, "batch"]);
  assert.deepEqual(f.st.edits.map((e) => e.kind), ["remove-edge", "remove-node"]);
  assert.deepEqual(marks(f), [true, true]);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 });
  assert.equal((await ctl.undo()).ok, true);
  assert.deepEqual(f.st.edits, []);
  assert.deepEqual(f.st.serverRefusals, [], "сервер не відмовив жодного разу");
});
test("Г3: commitMany приймає лише remove-node/remove-edge (інакше bad-intent, нічого не записано); порожній список — empty", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  assert.equal((await ctl.commitMany([RM_A, { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "x" }])).reason, "bad-intent");
  assert.equal((await ctl.commitMany([])).reason, "empty");
  assert.deepEqual([f.st.log, f.st.edits], [[], []]);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 0 });
});
test("Г3: відмова одного наміру не зупиняє решту; результат — перша відмова з count; у стек — лише вдалі (один — звичайним записом)", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  const r = await ctl.commitMany([{ op: "remove-node", flow: "f", node: "start" }, RM_A]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "bad-intent", "Старт не прибирається");
  assert.deepEqual([r.count, r.of], [1, 2]);
  assert.deepEqual(f.st.edits.map((e) => e.kind), ["remove-node"]);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 });
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "edit"], "один вдалий — звичайний запис edit, не група");
});
test("Г3: член групи, знятий ↶ картки (dropEdit), груповий ⌘Z пропускає; redo повторює лише скасоване", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commitMany([RM_EDGE, RM_A]);
  const edgeRec = f.st.edits.find((e) => e.kind === "remove-edge").id;
  assert.equal((await ctl.dropEdit(edgeRec)).ok, true);
  assert.deepEqual(marks(f), [null, true]);
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "batch"]);
  assert.deepEqual([f.st.edits, marks(f)], [[], [null, null]]);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 });
  assert.equal((await ctl.redo()).ok, true);
  assert.deepEqual(f.st.edits.map((e) => e.kind), ["remove-node"], "повторено лише те, що скасував ⌘Z");
  assert.deepEqual(marks(f), [null, true]);
});
test("Г3: групу взяв агент (запис working) → ⌘Z відмовляє taken, стек очищено, зміст не чіпано", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commitMany([RM_EDGE, RM_A]);
  f.st.edits = f.st.edits.map((e) => (e.kind === "remove-node" ? { ...e, status: "working" } : e));
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.reason, u.undid], [false, "taken", "batch"]);
  assert.deepEqual(marks(f), [true, true]);
  assert.equal(f.st.edits.length, 2);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 0 });
});
test("Г3: тимчасовий збій посеред групового ⌘Z — вершина стає групою з решти, redo чиститься; наступний ⌘Z довершує", async () => {
  /* `mkCtl` розгортає `f.api` при створенні контролера, тож обгортку ставимо ДО нього. `failAt` — номер наступного виклику flowSend, що відповість 503 busy
     (певна, але тимчасова відмова: TRANSIENT). Груповий ⌘Z іде у зворотному порядку: виклик 1 — відкат `remove-node a`, виклик 2 — відкат `remove-edge`. */
  const f = fake(), send0 = f.api.flowSend;
  let failAt = 0;
  f.api.flowSend = async (...a) => (failAt && --failAt === 0 ? { status: 503, body: { ok: false, code: "busy" } } : send0(...a));
  const { ctl } = mkCtl(f);
  await ctl.commitMany([RM_EDGE, RM_A]);
  failAt = 2;
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.reason, u.undid], [false, "busy", "batch"]);
  assert.deepEqual(marks(f), [true, null], "вузол повернуто, ребро ще ні");
  assert.deepEqual(f.st.edits.map((e) => e.kind), ["remove-edge"]);
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 0 }, "вершина — решта групи (один запис); redo не тримає половини");
  assert.deepEqual((await ctl.undo()).ok, true);
  assert.deepEqual([f.st.edits, marks(f)], [[], [null, null]]);
  assert.deepEqual(ctl.stackSize(), { undo: 0, redo: 1 }, "у redo — лише те, що скасував другий ⌘Z (запис edit, не група)");
});
test("Г3: група зі змішаними членами — видалення власної чернетки (delete-draft, Р9) + звичайне remove-edge: ОДИН запис стека; ⌘Z повертає чернетку з її записом і знімає «прибрати», ⇧⌘Z робить обоє знову", async () => {
  const f = fake(), { ctl } = mkCtl(f);
  await ctl.commit(ADD_SCREEN);
  const draftId = f.st.flow.flows[0].nodes.find((n) => n.draft).id;
  const snapFlow = clone(f.st.flow), snapEdits = clone(f.st.edits);
  assert.equal(snapEdits.length, 1, "у журналі лише запис створення чернетки");
  const r = await ctl.commitMany([{ op: "remove-node", flow: "f", node: draftId }, RM_EDGE]);
  assert.deepEqual([r.ok, r.count, r.of], [true, 2, 2]);
  assert.deepEqual(ctl.stackSize(), { undo: 2, redo: 0 }, "ADD_SCREEN + одна група");
  const after = () => [f.st.flow.flows[0].nodes.some((n) => n.id === draftId), f.st.edits.map((e) => e.kind), f.st.flow.flows[0].edges[0].removing ?? null];
  assert.deepEqual(after(), [false, ["remove-edge"], true], "чернетку прибрано фізично разом із записом; ребро — «прибрати» + запис");
  const u = await ctl.undo();
  assert.deepEqual([u.ok, u.undid], [true, "batch"]);
  assert.deepEqual(f.st.flow, snapFlow, "чернетка повернута, «прибрати» знято");
  assert.deepEqual(f.st.edits, snapEdits, "запис створення чернетки повернуто, запису remove-edge нема");
  assert.deepEqual(ctl.stackSize(), { undo: 1, redo: 1 });
  const rd = await ctl.redo();
  assert.deepEqual([rd.ok, rd.undid], [true, "batch"]);
  assert.deepEqual(after(), [false, ["remove-edge"], true], "redo прибирає обоє знову");
  assert.deepEqual(ctl.stackSize(), { undo: 2, redo: 0 });
  assert.deepEqual(f.st.serverRefusals, [], "сервер не відмовив жодного разу");
});
