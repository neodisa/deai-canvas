import assert from "node:assert/strict";
import test from "node:test";
import { INTENTS, applyIntent, newIds } from "../app/flow-mutate.js";
import { readFlows } from "../app/flow-model.js";

// Еквівалентний мутант: перенесення поля з `req` у `opt` цей тест НЕ ловить (форма лишається без перетину).
// Тому applyIntent (Т-Б4a) має власний тест «намір без req-поля → bad-intent», де такий мутант червоніє.
test("словник намірів закритий: 18 операцій, кожна з обовʼязковими й необовʼязковими полями без перетину", () => {
  assert.deepEqual(Object.keys(INTENTS), ["add-flow", "add-screen", "add-decision", "add-edge", "add-state", "extract", "redirect", "relabel", "rename-flow",
    "move-flow", "remove-node", "remove-edge", "remove-flow", "anat-add", "anat-remove", "note", "edge-layout", "node-layout"]);
  for (const [op, d] of Object.entries(INTENTS)) assert.deepEqual(d.req.filter((k) => d.opt.includes(k)), [], op);
  assert.deepEqual(INTENTS["node-layout"].req, ["flow", "moves"]);
  assert.ok(INTENTS["edge-layout"].opt.includes("expect"));
});

test("newIds: префікси, 6 символів, детермінованість від генератора, різні значення на різних викликах", () => {
  let i = 0;
  const a = newIds(() => ((i++ % 9) + 1) / 10), b = newIds(() => 0.123456);
  assert.match(a.flow, /^f-[a-z0-9]{6}$/);
  assert.match(a.node, /^n-[a-z0-9]{6}$/);
  assert.match(a.sub, /^s-[a-z0-9]{6}$/);
  assert.match(a.state, /^st-[a-z0-9]{6}$/);
  assert.match(a.dec, /^d-[a-z0-9]{6}$/);
  assert.match(a.edge, /^e-[a-z0-9]{6}$/);
  assert.notEqual(newIds(() => 0.1).node, newIds(() => 0.9).node, "різні джерела випадковості — різні id");
  assert.equal(b.node, newIds(() => 0.123456).node);
});

/* ═══ Т-Б4a: applyIntent — наміри додавання ═══ */
const PAGES = [{ id: "welcome", name: "Welcome" }, { id: "signup", name: "Signup" }, { id: "signup-taken", name: "Taken" }, { id: "home", name: "Home" }];
const base = () => ({ version: 3, topExtra: 1, pages: { home: { data: ["balance"], agentNote: "x" } }, flows: [
  { id: "f", title: "F", keep: "me", nodes: [
    { id: "start", kind: "start", pos: { col: 0, row: 0 }, extra: "s" },
    { id: "a", page: "welcome", pos: { col: 1, row: 0 } },
    { id: "b", page: "signup", pos: { col: 2, row: 0 }, states: [{ id: "s1", page: "signup-taken" }] },
    { id: "end", kind: "end", pos: { col: 3, row: 0 } }],
    edges: [{ from: "start", to: "a" }, { from: "a", to: "b", el: "go", label: "Go", agentField: 1 }, { from: "b", to: "end" }],
    path: ["start", "a", "b", "end"] },
  { id: "g", title: "G", parent: "f", nodes: [], edges: [] }] });
const ids = () => ({ flow: "f-new", node: "n-new", edge: "e-new", sub: "s-new", state: "st-new", dec: "d-new" });
const ctx = (o = {}) => ({ pages: PAGES, ids: ids(), t: (k) => k, ...o });
const copy = (x) => JSON.parse(JSON.stringify(x));
const A = (node, state = null) => ({ node, state });
const posOf = (raw) => Object.fromEntries(raw.flows[0].nodes.map((n) => [n.id, [n.pos?.col, n.pos?.row]]));

test("намір без обовʼязкового поля словника → bad-intent (мутант «req → opt» з Т-Б0b червоніє тут)", () => {
  assert.equal(applyIntent(base(), { op: "rename-flow", flow: "f" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "teleport" }, ctx()).reason, "bad-intent");
  // кожне обовʼязкове поле кожного наміру, який реалізовано в Т-Б4a, по черзі (мутант «поле з req у opt» червоніє)
  const full = {
    "add-flow": { op: "add-flow", parent: null, title: "X" },
    "add-screen": { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null },
    "add-decision": { op: "add-decision", flow: "f", cell: { col: 5, row: 5 } },
    "add-edge": { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" },
    "add-state": { op: "add-state", flow: "f", node: "b", name: "Err" },
  };
  for (const [op, intent] of Object.entries(full)) {
    assert.equal(applyIntent(base(), intent, ctx()).ok, true, op + " повний намір — ок");
    for (const k of INTENTS[op].req) {
      const cut = { ...intent }; delete cut[k];
      assert.equal(applyIntent(base(), cut, ctx()).reason, "bad-intent", `${op} без ${k}`);
    }
  }
  assert.equal(applyIntent(null, null, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), "add-flow", ctx()).reason, "bad-intent");
});

test("add-screen праворуч від зайнятої клітинки розсуває колонки; невідомі поля й версія не зачеплено; вхід не мутовано", () => {
  const before = base(), snap = copy(before);
  const r = applyIntent(before, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx());
  assert.equal(r.ok, true);
  assert.deepEqual(before, snap, "вхід не мутовано");
  const f = r.raw.flows[0];
  assert.deepEqual(posOf(r.raw), { start: [0, 0], a: [1, 0], "n-new": [2, 0], b: [3, 0], end: [4, 0] }, "b і end зсунулись, нова — на місці вставки");
  assert.deepEqual(f.nodes.find((n) => n.id === "n-new"), { id: "n-new", page: "home", pos: { col: 2, row: 0 }, draft: true });
  assert.deepEqual(f.edges.at(-1), { from: "a", to: "n-new", draft: true, fromSide: "R", toSide: "L" });
  assert.equal(r.raw.version, 3);
  assert.equal(r.raw.topExtra, 1);
  assert.equal(f.keep, "me");
  assert.equal(f.nodes[0].extra, "s");
  assert.equal(f.edges[1].agentField, 1);
  assert.equal(r.raw.pages.home.agentNote, "x");
  assert.deepEqual(r.raw.flows[1], before.flows[1], "чужий флоу не зачеплено");
  assert.deepEqual([r.edit.kind, r.edit.flow, r.edit.target.node, r.edit.target.edge, r.edit.target.page, r.edit.target.name], ["add-screen", "f", "n-new", { from: "a", to: "n-new" }, "home", null]);
  assert.equal(typeof r.edit.text, "string");
  assert.ok(r.edit.text.length > 0 && r.edit.text.length <= 2000);
  assert.deepEqual(r.focus, { type: "edge", id: 3 }, "focus — розібраний індекс нового ребра");
});

test("add-screen: екран без сторінки (за назвою) — вузол {label, draft} без page (Р1)", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("b"), side: "B", pageId: null, name: "Перегляд чека" }, ctx());
  const n = r.raw.flows[0].nodes.find((x) => x.id === "n-new");
  assert.deepEqual(n, { id: "n-new", label: "Перегляд чека", pos: { col: 2, row: 1 }, draft: true });
  assert.equal(r.edit.target.name, "Перегляд чека");
  assert.equal(r.edit.target.page, null);
  assert.deepEqual(readFlows(r.raw, PAGES).problems, []);
  // нi сторінки, ні назви — відмова; порожня назва — відмова
  assert.equal(applyIntent(base(), { op: "add-screen", flow: "f", from: A("b"), side: "B", pageId: null, name: null }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-screen", flow: "f", from: A("b"), side: "B", pageId: null, name: "   " }, ctx()).reason, "bad-intent");
});

test("add-screen від рішення — ребро kind=branch; зайнятий id → id-clash, файл не змінено", () => {
  const raw = base();
  raw.flows[0].nodes.push({ id: "d1", kind: "decision", label: "Є акаунт?", pos: { col: 1, row: 1 } });
  const r = applyIntent(raw, { op: "add-screen", flow: "f", from: A("d1"), side: "R", pageId: "home", name: null }, ctx());
  assert.equal(r.raw.flows[0].edges.at(-1).kind, "branch");
  assert.equal(r.raw.flows[0].edges.at(-1).draft, true);
  assert.equal(r.raw.flows[0].nodes.find((n) => n.id === "n-new").draft, true, "новий вузол — чернетка");
  const clash = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx({ ids: { ...ids(), node: "a" } }));
  assert.deepEqual([clash.ok, clash.reason], [false, "id-clash"]);
});

test("add-screen: відсутній флоу / вузол-джерело / стан → no-flow / no-node / no-state; дубль id вузла-джерела → no-node", () => {
  const mk = (o) => applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, ...o }, ctx());
  assert.equal(mk({ flow: "zzz" }).reason, "no-flow");
  assert.equal(mk({ from: A("nope") }).reason, "no-node");
  assert.equal(mk({ from: A("b", "nope") }).reason, "no-state");
  assert.equal(mk({ from: A("b", "s1") }).ok, true, "існувальний стан — ок; ребро йде з b#s1");
  assert.equal(mk({ from: A("b", "s1") }).raw.flows[0].edges.at(-1).from, "b#s1");
  const dup = base(); dup.flows[0].nodes.push({ id: "a", page: "home", pos: { col: 7, row: 7 } });
  assert.equal(applyIntent(dup, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx()).reason, "no-node");
});

test("add-screen: некоректні значення (сторона, клітинка, назва сторінки, повтор сторінки у флоу) → bad-intent, файл не змінено", () => {
  const mk = (o) => applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, ...o }, ctx());
  for (const o of [{ side: "X" }, { side: "r" }, { side: null }, { cell: { col: 1.5, row: 0 } }, { cell: { col: "1", row: 0 } }, { cell: null },
    { pageId: "ghost" }, { pageId: "signup" }, { from: "a" }, { from: null }, { from: { node: "", state: null } }, { flow: "" }, { name: "x".repeat(201), pageId: null }]) {
    const r = mk(o);
    assert.deepEqual([r.ok, r.reason], [false, "bad-intent"], JSON.stringify(o));
  }
  assert.equal(mk({ state: { q: "1" } }).raw.flows[0].nodes.find((n) => n.id === "n-new").state.q, "1", "state — параметри кадру сторінки");
  assert.equal(mk({ state: "x" }).reason, "bad-intent");
  assert.equal(mk({ pageId: "signup", state: { q: "1" } }).ok, true, "та сама сторінка з іншим станом — інший кадр");
});

test("файл v1: усі змістові наміри відмовляють reason=v1 (розкладку v1 дозволено — окремий тест у Т-Б4b)", () => {
  const v1 = { flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }], edges: [{ from: "a", to: "b" }] }] };
  for (const intent of [{ op: "add-flow", parent: null, title: "X" }, { op: "rename-flow", flow: "f", title: "Y" },
    { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }]) {
    const r = applyIntent(v1, intent, ctx());
    assert.deepEqual([r.ok, r.reason], [false, "v1"], intent.op);
  }
  const empty = applyIntent({ flows: [] }, { op: "add-flow", parent: null, title: "X" }, ctx());
  assert.deepEqual([empty.ok, empty.reason], [false, "v1"], "порожній v1 — теж v1 (Р2)");
  assert.equal(applyIntent({ version: 1, flows: [] }, { op: "add-flow", parent: null, title: "X" }, ctx()).reason, "v1");
  assert.equal(applyIntent({ version: 3, flows: {} }, { op: "add-flow", parent: null, title: "X" }, ctx()).reason, "v1", "flows не список — не v3");
});

test("жоден намір не «знижує» формат: результат завжди version 3; без файла (raw=null) add-flow створює v3, інші наміри → no-flow", () => {
  const r = applyIntent(null, { op: "add-flow", parent: null, title: "Новий" }, ctx());
  assert.equal(r.ok, true);
  assert.equal(r.raw.version, 3);
  assert.deepEqual(r.raw.flows[0], { id: "f-new", title: "Новий", draft: true, nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 1 } },
    { id: "end", kind: "end", pos: { col: 1, row: 1 } }], edges: [] });
  assert.equal(applyIntent(null, { op: "rename-flow", flow: "f", title: "Z" }, ctx()).reason, "no-flow");
  assert.equal(applyIntent(null, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx()).reason, "no-flow");
});

test("add-flow: вкладений — parent і в КІНЕЦЬ flows; edit.flow = parent; focus на флоу; невідомий parent → no-flow; зайнятий id → id-clash; порожня назва → bad-intent", () => {
  const r = applyIntent(base(), { op: "add-flow", parent: "f", title: "Вкладений" }, ctx());
  assert.deepEqual(r.raw.flows.map((f) => f.id), ["f", "g", "f-new"]);
  assert.equal(r.raw.flows[2].parent, "f");
  assert.equal(r.raw.flows[2].draft, true);
  assert.deepEqual([r.edit.kind, r.edit.flow, r.edit.target, r.edit.prev], ["add-flow", "f", { flow: "f-new" }, null]);
  assert.deepEqual(r.focus, { type: "flow", id: "f-new" });
  assert.equal(applyIntent(base(), { op: "add-flow", parent: "zzz", title: "X" }, ctx()).reason, "no-flow");
  assert.equal(applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, ctx({ ids: { ...ids(), flow: "g" } })).reason, "id-clash");
  assert.equal(applyIntent(base(), { op: "add-flow", parent: null, title: "  " }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-flow", parent: 5, title: "X" }, ctx()).reason, "bad-intent");
  const root = applyIntent(base(), { op: "add-flow", parent: null, title: "Кореневий" }, ctx());
  assert.equal(Object.hasOwn(root.raw.flows[2], "parent"), false, "кореневий флоу — без ключа parent");
  assert.equal(root.edit.flow, "");
  assert.deepEqual(readFlows(r.raw, PAGES).problems, []);
});

const sideCase = (side, from, positions, shifted) => test(`add-screen сторона ${side} від ${from}: клітинка й зсув за правилом plusClick`, () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A(from), side, pageId: "home", name: null }, ctx());
  assert.equal(r.ok, true);
  assert.deepEqual(posOf(r.raw), Object.fromEntries(Object.entries(positions)));
  const e = r.raw.flows[0].edges.at(-1);
  assert.deepEqual([e.fromSide, e.toSide], [side, { L: "R", R: "L", T: "B", B: "T" }[side]]);
  assert.deepEqual(r.edit.prev.shifted.map((x) => x.node).sort(), shifted.slice().sort(), "prev.shifted — рівно ті, що зсунулись");
});
// L від a: цільова (0,0) зайнята Стартом → at = S.col = 1; col ≥ 1 на +1; новий у колонці 1, той самий рядок (Старт не рухається)
sideCase("L", "a", { start: [0, 0], "n-new": [1, 0], a: [2, 0], b: [3, 0], end: [4, 0] }, ["a", "b", "end"]);
// L від start: цільова col −1 → усі +1, новий у 0
sideCase("L", "start", { "n-new": [0, 0], start: [1, 0], a: [2, 0], b: [3, 0], end: [4, 0] }, ["start", "a", "b", "end"]);
// T від a: цільовий row −1 → усі рядки +1, новий у (1,0)
sideCase("T", "a", { start: [0, 1], a: [1, 1], b: [2, 1], end: [3, 1], "n-new": [1, 0] }, ["start", "a", "b", "end"]);
// B від a: (1,1) вільна → без зсуву
sideCase("B", "a", { start: [0, 0], a: [1, 0], b: [2, 0], end: [3, 0], "n-new": [1, 1] }, []);
// R від b: (3,0) зайнята Фінішем → at = target.col = 3; end на +1; новий у (3,0)
sideCase("R", "b", { start: [0, 0], a: [1, 0], b: [2, 0], "n-new": [3, 0], end: [4, 0] }, ["end"]);
// R від end: (4,0) вільна → без зсуву
sideCase("R", "end", { start: [0, 0], a: [1, 0], b: [2, 0], end: [3, 0], "n-new": [4, 0] }, []);

test("add-screen B на зайняту клітинку нижче: БЕЗ зсуву, перший вільний рядок у колонці цілі", () => {
  // x, y — інші кадри, ніж «home»: нова сторінка не повинна дублювати кадр (див. тест страховки)
  const raw = base(); raw.flows[0].nodes.push({ id: "x", page: "signup-taken", pos: { col: 1, row: 1 } }, { id: "y", page: "welcome", state: { z: "1" }, pos: { col: 3, row: 2 } });
  const r = applyIntent(raw, { op: "add-screen", flow: "f", from: A("a"), side: "B", pageId: "home", name: null }, ctx());
  const pos = posOf(r.raw);
  assert.deepEqual([pos.x, pos.y, pos["n-new"], pos.a], [[1, 1], [3, 2], [1, 2], [1, 0]]);
  assert.deepEqual(r.edit.prev.shifted, [], "T/B ніколи нічого не зсувають");
});

test("зсунутий вузол без pos отримує явний pos; prev.shifted.was — null для нього, обʼєкт для решти", () => {
  const raw = base(); delete raw.flows[0].nodes[2].pos;   // b без pos: займає клітинку за порядком/рангом
  const r = applyIntent(raw, { op: "add-screen", flow: "f", from: A("a"), side: "L", pageId: "home", name: null }, ctx());
  const b = r.raw.flows[0].nodes.find((n) => n.id === "b");
  assert.ok(b.pos && Number.isInteger(b.pos.col) && Number.isInteger(b.pos.row), "явний pos після зсуву");
  assert.equal(r.edit.prev.shifted.find((x) => x.node === "b").was, null);
  assert.deepEqual(r.edit.prev.shifted.find((x) => x.node === "b").now, b.pos);
  assert.deepEqual(r.edit.prev.shifted.find((x) => x.node === "a").was, { col: 1, row: 0 });
  assert.deepEqual(r.edit.prev.shifted.find((x) => x.node === "a").now, { col: 2, row: 0 });
});

test("краєвий зсув + зсув колонок разом: вузол у prev.shifted один раз, was — вихідний, now — підсумковий", () => {
  const raw = base();
  raw.flows[0].nodes[0].pos = { col: 0, row: 0 };
  const r = applyIntent(raw, { op: "add-screen", flow: "f", from: A("start"), side: "L", pageId: "home", name: null }, ctx());
  const s = r.edit.prev.shifted.filter((x) => x.node === "start");
  assert.deepEqual(s, [{ node: "start", was: { col: 0, row: 0 }, now: { col: 1, row: 0 } }]);
  assert.equal(new Set(r.edit.prev.shifted.map((x) => x.node)).size, r.edit.prev.shifted.length);
});

test("add-decision з from+side — та сама вставка й prev.shifted; з cell на зайняту клітинку: перша вільна, без зсуву", () => {
  const r = applyIntent(base(), { op: "add-decision", flow: "f", from: A("a"), side: "R" }, ctx());
  assert.equal(r.raw.flows[0].nodes.find((n) => n.id === "d-new").pos.col, 2);
  assert.deepEqual(r.edit.prev.shifted.map((x) => x.node).sort(), ["b", "end"]);
  assert.deepEqual(r.raw.flows[0].nodes.find((n) => n.id === "d-new"), { id: "d-new", kind: "decision", label: "?", pos: { col: 2, row: 0 }, draft: true });
  assert.deepEqual(r.raw.flows[0].edges.at(-1), { from: "a", to: "d-new", draft: true, fromSide: "R", toSide: "L" });
  assert.deepEqual([r.edit.kind, r.edit.target.node, r.edit.target.edge], ["add-decision", "d-new", { from: "a", to: "d-new" }]);
  const onCell = applyIntent(base(), { op: "add-decision", flow: "f", cell: { col: 1, row: 0 } }, ctx());
  assert.deepEqual([onCell.ok, onCell.raw.flows[0].nodes.find((n) => n.id === "d-new").pos, onCell.edit.prev.shifted], [true, { col: 1, row: 1 }, []]);
  assert.equal(onCell.raw.flows[0].edges.length, 3, "без from ребра нема");
  assert.equal(onCell.edit.target.edge, undefined);
  assert.deepEqual(onCell.focus, { type: "node", id: "d-new" });
  // без місця: ні from+side, ні cell — відмова; from без side і без cell — відмова
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f", from: A("a") }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f", from: A("a"), side: "Q" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f", from: A("a"), side: "R" }, ctx({ ids: { ...ids(), dec: "a" } })).reason, "id-clash");
  const withEdge = applyIntent(base(), { op: "add-decision", flow: "f", from: A("a"), side: "R", cell: { col: 5, row: 2 } }, ctx());
  assert.deepEqual(withEdge.raw.flows[0].edges.at(-1), { from: "a", to: "d-new", draft: true, fromSide: "R" }, "cell + from: ребро без toSide");
  assert.deepEqual(withEdge.raw.flows[0].nodes.find((n) => n.id === "d-new").pos, { col: 5, row: 2 });
});

test("add-screen з cell (відпускання стрілки в порожнечі): без розсуву; перша вільна клітинка колонки; toSide не пишеться; clamp на відʼємні", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, cell: { col: 3, row: 0 } }, ctx());
  const pos = posOf(r.raw);
  assert.deepEqual([pos["n-new"], pos.end, r.edit.prev.shifted], [[3, 1], [3, 0], []], "(3,0) зайнято Фінішем — вузол стає в (3,1), нічого не зсунуто");
  assert.deepEqual(r.raw.flows[0].edges.at(-1), { from: "a", to: "n-new", draft: true, fromSide: "R" });
  const neg = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "L", pageId: "home", name: null, cell: { col: -2, row: -1 } }, ctx());
  assert.deepEqual(neg.raw.flows[0].nodes.find((n) => n.id === "n-new").pos, { col: 0, row: 1 }, "відʼємна клітинка → 0,0; зайнято Стартом → перша вільна нижче");
  const free = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, cell: { col: 7, row: 4 } }, ctx());
  assert.deepEqual(free.raw.flows[0].nodes.find((n) => n.id === "n-new").pos, { col: 7, row: 4 }, "вільна клітинка — рівно та, що вказано");
});

test("add-decision, add-edge, add-state: форма запису й read-back без проблем читача", () => {
  const dec = applyIntent(base(), { op: "add-decision", flow: "f", cell: { col: 2, row: 1 } }, ctx());
  assert.deepEqual([dec.ok, dec.raw.flows[0].nodes.find((n) => n.id === "d-new").kind, dec.edit.kind], [true, "decision", "add-decision"]);
  const edge = applyIntent(base(), { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" }, ctx());
  assert.deepEqual(edge.raw.flows[0].edges.at(-1), { from: "b", to: "a", draft: true, fromSide: "T", toSide: "T" });
  assert.deepEqual([edge.edit.kind, edge.edit.target, edge.edit.prev], ["add-edge", { edge: { from: "b", to: "a" } }, null]);
  assert.deepEqual(edge.focus, { type: "edge", id: 3 });
  const st = applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "Помилка" }, ctx());
  assert.deepEqual(st.raw.flows[0].edges.at(-1), { from: "b", to: "b#st-new", kind: "when", when: "", draft: true });
  assert.deepEqual(st.raw.flows[0].nodes[2].states.at(-1), { id: "st-new", label: "Помилка", draft: true });
  assert.deepEqual([st.edit.kind, st.edit.target], ["add-state", { node: "b", state: "st-new", edge: { from: "b", to: "b#st-new" } }]);
  for (const r of [dec, edge, st]) assert.deepEqual(readFlows(r.raw, PAGES).problems, [], "чернетки читає той самий читач, що бачить власник");
});

test("add-edge: від рішення — kind=branch; зі стану й до стану; відсутні вузли/стани, самопосилання, дубль, сторони — відмови", () => {
  const raw = base(); raw.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } });
  const br = applyIntent(raw, { op: "add-edge", flow: "f", from: A("d1"), to: A("b"), fromSide: "R", toSide: "L" }, ctx());
  assert.deepEqual(br.raw.flows[0].edges.at(-1), { from: "d1", to: "b", kind: "branch", draft: true, fromSide: "R", toSide: "L" });
  const mk = (o) => applyIntent(base(), { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T", ...o }, ctx());
  assert.equal(mk({ from: A("b", "s1") }).raw.flows[0].edges.at(-1).from, "b#s1");
  assert.equal(mk({ to: A("b", "s1"), from: A("a") }).raw.flows[0].edges.at(-1).to, "b#s1");
  assert.equal(mk({ flow: "zzz" }).reason, "no-flow");
  assert.equal(mk({ from: A("nope") }).reason, "no-node");
  assert.equal(mk({ to: A("nope") }).reason, "no-node");
  assert.equal(mk({ from: A("b", "nope") }).reason, "no-state");
  assert.equal(mk({ to: A("a", "nope") }).reason, "no-state");
  assert.equal(mk({ to: A("b") }).reason, "bad-intent", "самопосилання вузла");
  assert.equal(mk({ from: A("a"), to: A("b") }).reason, "bad-intent", "такий перехід a→b уже є: ціль правки була б двозначною");
  for (const o of [{ fromSide: "X" }, { toSide: "x" }, { fromSide: null }, { toSide: undefined }]) assert.equal(mk(o).reason, "bad-intent", JSON.stringify(o));
});

test("add-state: другий стан у вузлі; вузол не-екран, без станів-списку, id-clash, порожня назва → відмови", () => {
  const second = applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "Таймаут" }, ctx());
  assert.deepEqual(second.raw.flows[0].nodes[2].states.map((x) => x.id), ["s1", "st-new"]);
  const first = applyIntent(base(), { op: "add-state", flow: "f", node: "a", name: "Порожній" }, ctx());
  assert.deepEqual(first.raw.flows[0].nodes[1].states, [{ id: "st-new", label: "Порожній", draft: true }], "вузол без states отримує список");
  const mk = (o) => applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "N", ...o }, ctx());
  assert.equal(mk({ flow: "zzz" }).reason, "no-flow");
  assert.equal(mk({ node: "nope" }).reason, "no-node");
  assert.equal(mk({ node: "start" }).reason, "bad-intent", "стани бувають лише в екрана");
  assert.equal(mk({ name: "  " }).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "N" }, ctx({ ids: { ...ids(), state: "s1" } })).reason, "id-clash");
  const bad = base(); bad.flows[0].nodes[2].states = "x";
  assert.equal(applyIntent(bad, { op: "add-state", flow: "f", node: "b", name: "N" }, ctx()).reason, "bad-intent");
});

test("страховка запису: якщо результат дав би НОВУ проблему читача — відмова (раніші проблеми файла не заважають)", () => {
  const raw = base(); raw.flows[0].nodes.push({ id: "broken", page: "nope-page" });   // давня проблема файла (flowNoPage)
  assert.ok(readFlows(raw, PAGES).problems.length > 0);
  assert.equal(applyIntent(raw, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx()).ok, true);
  assert.equal(applyIntent(raw, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "ghost", name: null }, ctx()).reason, "bad-intent");
});

test("ctx без ids / з неповними ids не кидає: bad-intent; ctx.t за замовчуванням — i18n інтерфейсу", () => {
  assert.equal(applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, { pages: PAGES }).reason, "bad-intent");
  const r = applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, { pages: PAGES, ids: ids() });
  assert.equal(r.ok, true);
  assert.match(r.edit.text, /X/);
});

// Еквівалентні мутанти Т-Б4a (перевірено вручну, мутація не червоніє — і не повинна):
//  • «немає краєвого зсуву col при target.col < 0»: гілка R/L далі бачить, що клітинка зайнята самим джерелом (col 0), бере at = S.col і зсуває
//    ті самі вузли — результат і prev.shifted ті самі; краєвий зсув для col лишено дослівно за прототипом (для row він суттєвий — є тест).
//  • «was перераховується при повторному зсуві того самого вузла»: після краєвого зсуву цільова клітинка завжди вільна, тож другого зсуву
//    одного вузла в межах одного наміру не буває; злиття записів лишено як захист.
//  • «немає перевірки самопосилання» / «add-state не лише екран» / «ids не перевіряються»: те саме ловить страховка читача (нова проблема → bad-intent);
//    явні перевірки дають точніше повідомлення, тест на bad-intent лишається червоним лише разом зі страховкою.
