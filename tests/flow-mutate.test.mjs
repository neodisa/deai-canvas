import assert from "node:assert/strict";
import test from "node:test";
import { INTENTS, applyIntent, newIds, revertEdit, reinstate, pruneOrphans, isOrphan, orphansOf, isOverridden, REVERT_KINDS } from "../app/flow-mutate.js";
import { readFlows } from "../app/flow-model.js";
import { newEdit, landed, JSON_MAX, PREV_MAX, KINDS } from "../app/flow-edits-model.js";
import { DICT } from "../app/i18n.js";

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
    { pageId: "ghost" }, { cell: { col: -1, row: 0 } }, { cell: { col: 0, row: -1 } }, { cell: { col: 10001, row: 0 } }, { cell: { col: 0, row: 1e21 } }, { from: "a" }, { from: null }, { from: { node: "", state: null } }, { flow: "" }, { name: "x".repeat(201), pageId: null }]) {
    const r = mk(o);
    assert.deepEqual([r.ok, r.reason], [false, "bad-intent"], JSON.stringify(o));
  }
  assert.equal(mk({ state: { q: "1" } }).raw.flows[0].nodes.find((n) => n.id === "n-new").state.q, "1", "state — параметри кадру сторінки");
  assert.equal(mk({ state: "x" }).reason, "bad-intent");
  assert.equal(mk({ cell: { col: 10000, row: 10000 } }).ok, true, "межа клітинки включно");
  assert.equal(mk({ cell: { col: 0, row: 0 } }).ok, true);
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
  assert.equal(applyIntent({ version: 3, flows: {} }, { op: "add-flow", parent: null, title: "X" }, ctx()).reason, "no-flow", "M5: v3 із зламаним flows — файл без флоу, не «v1»");
  assert.equal(applyIntent({ version: 3, flows: null }, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx()).reason, "no-flow");
  assert.equal(applyIntent({ version: 2, flows: {} }, { op: "add-flow", parent: null, title: "X" }, ctx()).reason, "v1", "не v3 — v1, навіть зі зламаним flows");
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
  const zero = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "L", pageId: "home", name: null, cell: { col: 0, row: 0 } }, ctx());
  assert.deepEqual(zero.raw.flows[0].nodes.find((n) => n.id === "n-new").pos, { col: 0, row: 1 }, "(0,0) зайнято Стартом → перша вільна нижче");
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
  assert.equal(mk({ from: A("start"), to: A("a") }).reason, "dup-edge", "такий перехід start→a (без el) уже є: ціль правки була б двозначною");
  assert.equal(mk({ from: A("a"), to: A("b") }).ok, true, "M1: наявне a→b має el (перехід за кнопкою) — це не дубль");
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

/* ═══ Ревʼю Т-Б4a: dup-screen, межі розміру, особа вузла, невідомі ключі, контракт «edit → newEdit → landed» ═══ */
const SCREEN = { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null };

test("I1: add-screen сторінки, що вже є вузлом флоу → dup-screen (із id наявного вузла); інший стан або екран без сторінки — не дубль", () => {
  const r = applyIntent(base(), { ...SCREEN, pageId: "signup" }, ctx());
  assert.deepEqual([r.ok, r.reason, r.node], [false, "dup-screen", "b"]);
  const st = base(); st.flows[0].nodes[2].state = { q: "1" };
  assert.equal(applyIntent(st, { ...SCREEN, pageId: "signup" }, ctx()).ok, true, "той самий page, але наявний вузол має стан — інший кадр");
  assert.equal(applyIntent(st, { ...SCREEN, pageId: "signup", state: { q: "1" } }, ctx()).reason, "dup-screen", "page+state збігаються з наявним");
  assert.equal(applyIntent(st, { ...SCREEN, pageId: "signup", state: { q: "2" } }, ctx()).ok, true);
  const pend = base(); pend.flows[0].nodes.push({ id: "p", label: "Нова", draft: true, pos: { col: 5, row: 0 } });
  assert.equal(applyIntent(pend, SCREEN, ctx()).ok, true, "екран-чернетка без сторінки кадру не займає");
  const rm = base(); rm.flows[0].nodes[2].removing = true;
  assert.equal(applyIntent(rm, { ...SCREEN, pageId: "signup" }, ctx()).reason, "dup-screen", "«прибираний» вузол теж тримає кадр: читач відхилив би дубль");
  assert.equal(applyIntent(base(), { ...SCREEN, pageId: "ghost" }, ctx()).reason, "bad-intent", "загальна страховка читача лишається для інших випадків");
});

test("M1: dup-edge — лише наявне ребро без el і не removing; ребро з el чи «прибране» дублем не є", () => {
  const E = { op: "add-edge", flow: "f", from: A("start"), to: A("a"), fromSide: "R", toSide: "L" };
  assert.equal(applyIntent(base(), E, ctx()).reason, "dup-edge");
  const rm = base(); rm.flows[0].edges[0].removing = true;
  assert.equal(applyIntent(rm, E, ctx()).ok, true, "наявне ребро прибирається — нове дозволено");
  const el = base(); el.flows[0].edges[0].el = "go";
  assert.equal(applyIntent(el, E, ctx()).ok, true, "наявне ребро — за кнопкою, нове — звичайний перехід");
  const emptyEl = base(); emptyEl.flows[0].edges[0].el = "";
  assert.equal(applyIntent(emptyEl, E, ctx()).reason, "dup-edge", "el:\"\" ≡ без el");
});

test("I2: довгий ряд вузлів — add-screen R від першого дає prev.shifted > 4 КБ, але ok і newEdit-валідно; безглуздо великий target → too-large", () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 0 } },
    ...Array.from({ length: 65 }, (_, i) => ({ id: `d${i}`, kind: "decision", label: "?", pos: { col: i + 1, row: 0 } }))], edges: [] }] };
  const r = applyIntent(raw, { ...SCREEN, from: A("start"), pageId: "home" }, ctx());
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  assert.equal(r.edit.prev.shifted.length, 65);
  const sz = new TextEncoder().encode(JSON.stringify(r.edit.prev)).length;
  assert.ok(sz > JSON_MAX && sz <= PREV_MAX, `prev ${sz} байт: більший за target-межу, у межах prev-межі`);
  assert.doesNotThrow(() => newEdit({ id: "fe_x", n: 1, now: "t", ...r.edit }));
  const big = { version: 3, flows: [{ id: "f", nodes: [{ id: "x".repeat(5000), page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "home", pos: { col: 1, row: 0 } }], edges: [] }] };
  const huge = applyIntent(big, { op: "add-edge", flow: "f", from: A("x".repeat(5000)), to: A("b"), fromSide: "R", toSide: "L" }, ctx());
  assert.deepEqual([huge.ok, huge.reason], [false, "too-large"]);
  const t = applyIntent(big, { op: "add-state", flow: "f", node: "x".repeat(5000), name: "S" }, ctx());
  assert.equal(t.reason, "too-large", "і для add-state: target.node несе агентський id");
});

test("I2: prev понад PREV_MAX (тисячі зсунутих вузлів) → too-large, файл не пишеться", () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 0 } },
    ...Array.from({ length: 1300 }, (_, i) => ({ id: `d${i}`, kind: "decision", label: "?", pos: { col: i + 1, row: 0 } }))], edges: [] }] };
  const r = applyIntent(raw, { ...SCREEN, from: A("start"), pageId: "home" }, ctx());
  assert.deepEqual([r.ok, r.reason], [false, "too-large"]);
});

test("I3: невідомі ключі агента на зсунутих вузлах і на вузлі, що приймає стан, переживають запис (усе, крім pos/states)", () => {
  const raw = base();
  raw.flows[0].nodes[1].extra = "x"; raw.flows[0].nodes[1].note = { by: "agent", n: [1, 2] };
  raw.flows[0].nodes[2].extra2 = { deep: [1] }; raw.flows[0].nodes[3].tag = "end-tag";
  const snap = copy(raw);
  const rest = (n, drop) => { const c = { ...n }; for (const k of drop) delete c[k]; return c; };
  const sh = applyIntent(raw, { ...SCREEN, from: A("a"), side: "L" }, ctx());
  for (const i of [1, 2, 3]) assert.deepEqual(rest(sh.raw.flows[0].nodes[i], ["pos"]), rest(snap.flows[0].nodes[i], ["pos"]), `зсунутий вузол ${snap.flows[0].nodes[i].id}`);
  const host = applyIntent(raw, { op: "add-state", flow: "f", node: "b", name: "Err" }, ctx());
  assert.deepEqual(rest(host.raw.flows[0].nodes[2], ["states"]), rest(snap.flows[0].nodes[2], ["states"]), "вузол-господар стану");
  assert.deepEqual(host.raw.flows[0].nodes[2].states.slice(0, 1), snap.flows[0].nodes[2].states);
});

test("M2: state add-screen клонується (не аліас вхідного); циклічний → bad-intent; завеликий → too-large", () => {
  const st = { q: { z: 1 } };
  const r = applyIntent(base(), { ...SCREEN, pageId: "signup-taken", state: st }, ctx());
  const n = r.raw.flows[0].nodes.find((x) => x.id === "n-new");
  assert.deepEqual(n.state, st);
  assert.notEqual(n.state, st);
  st.q.z = 2;
  assert.equal(n.state.q.z, 1, "наступна зміна вхідного обʼєкта запис не зачіпає");
  const cyc = {}; cyc.c = cyc;
  assert.equal(applyIntent(base(), { ...SCREEN, pageId: "signup-taken", state: cyc }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { ...SCREEN, pageId: "signup-taken", state: { k: "x".repeat(JSON_MAX) } }, ctx()).reason, "too-large");
});

test("M4: ctx.ids — лише [A-Za-z0-9_-]: #, __proto__, пробіл, порожній, не рядок → bad-intent", () => {
  for (const bad of ["x#y", "__proto__!", "a b", "", "я", 5, null, "a.b"]) {
    const r = applyIntent(base(), { op: "add-decision", flow: "f", cell: { col: 5, row: 5 } }, ctx({ ids: { ...ids(), dec: bad } }));
    assert.deepEqual([r.ok, r.reason], [false, "bad-intent"], String(bad));
  }
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f", cell: { col: 5, row: 5 } }, ctx({ ids: { ...ids(), dec: "__proto__" } })).ok, true, "__proto__ — дозволені символи, але це звичайний рядок-id; небезпечне лише з #");
  assert.equal(applyIntent(base(), { op: "add-decision", flow: "f", cell: { col: 5, row: 5 } }, ctx({ ids: { ...ids(), state: "s#1" } })).reason, "bad-intent", "перевіряються всі id контексту");
});

test("M7: текст правки обрізається за кодовими точками — одинокого сурогата не лишається", () => {
  const raw = base(); raw.flows[0].nodes[1].label = "x" + "😀".repeat(2000);
  const r = applyIntent(raw, { op: "add-edge", flow: "f", from: A("a"), to: A("end"), fromSide: "R", toSide: "L" }, ctx({ t: (k, a) => a }));
  assert.equal(r.ok, true);
  assert.ok(r.edit.text.length <= 2000);
  assert.doesNotMatch(r.edit.text, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  assert.equal(r.edit.text.length, 1999, "пара не розрізана: 1 + 999 емодзі");
  assert.doesNotThrow(() => newEdit({ id: "fe_x", n: 1, now: "t", ...r.edit }));
});

test("M12: назва з пробілами по краях зберігається обрізаною", () => {
  assert.equal(applyIntent(base(), { op: "add-flow", parent: null, title: "  X  " }, ctx()).raw.flows[2].title, "X");
  assert.equal(applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "  X  " }, ctx()).raw.flows[0].nodes[2].states.at(-1).label, "X");
  assert.equal(applyIntent(base(), { ...SCREEN, pageId: null, name: "  X  " }, ctx()).raw.flows[0].nodes.find((n) => n.id === "n-new").label, "X");
});

// Контракт: кожна форма наміру, яку вміє applyIntent, дає `edit`, що проходить newEdit і для якого landed(результат) істинний.
// Т-Б4b дописує сюди свої форми.
const CONTRACT = [
  ["add-flow корінь", null, { op: "add-flow", parent: null, title: "T" }],
  ["add-flow вкладений", null, { op: "add-flow", parent: "f", title: "T" }],
  ["add-screen зі сторінкою", null, { ...SCREEN }],
  ["add-screen зі станом кадру", null, { ...SCREEN, pageId: "signup-taken", state: { q: "1" } }],
  ["add-screen за назвою", null, { ...SCREEN, pageId: null, name: "Чек" }],
  ["add-screen з cell", null, { ...SCREEN, cell: { col: 7, row: 4 } }],
  ["add-decision з from", null, { op: "add-decision", flow: "f", from: A("a"), side: "B" }],
  ["add-decision з cell", null, { op: "add-decision", flow: "f", cell: { col: 2, row: 2 } }],
  ["add-edge", null, { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" }],
  ["add-edge у стан", null, { op: "add-edge", flow: "f", from: A("a"), to: A("b", "s1"), fromSide: "R", toSide: "L" }],
  ["add-state", null, { op: "add-state", flow: "f", node: "b", name: "Err" }],
];
test("контракт: edit кожного наміру проходить newEdit, а landed(результат, edit) істинний", () => {
  for (const [name, mod, intent] of CONTRACT) {
    const raw = base(); if (mod) mod(raw);
    const r = applyIntent(raw, intent, ctx());
    assert.equal(r.ok, true, `${name}: ${JSON.stringify(r)}`);
    if (r.edit === null) continue;
    let e;
    assert.doesNotThrow(() => { e = newEdit({ id: "fe_x", n: 1, now: "2026-11-28T00:00:00Z", ...r.edit }); }, name);
    assert.equal(landed(r.raw, e, []), true, `${name}: landed`);
    assert.equal(landed(raw, e, []), intent.op === "note", `${name}: до запису — не приземлилось`);
  }
});

// Еквівалентні мутанти Т-Б4a (перевірено вручну, мутація не червоніє — і не повинна):
//  • «немає краєвого зсуву col при target.col < 0»: гілка R/L далі бачить, що клітинка зайнята самим джерелом (col 0), бере at = S.col і зсуває
//    ті самі вузли — результат і prev.shifted ті самі; краєвий зсув для col лишено дослівно за прототипом (для row він суттєвий — є тест).
//  • «was перераховується при повторному зсуві того самого вузла»: після краєвого зсуву цільова клітинка завжди вільна, тож другого зсуву
//    одного вузла в межах одного наміру не буває; злиття записів лишено як захист.
//  • «немає перевірки самопосилання» / «add-state не лише екран» / «ids не перевіряються»: те саме ловить страховка читача (нова проблема → bad-intent);
//    явні перевірки дають точніше повідомлення, тест на bad-intent лишається червоним лише разом зі страховкою.

/* ═══ Т-Б4b: наміри зміни, видалення, анатомії, нотатки, розкладки, «У підфлоу» ═══ */
const AB = { rawFlow: 0, rawEdge: 1, flowId: "f", from: "a", to: "b", el: "go", kind: "go" };   // посилання на ребро a→b з base()
const F = (r) => r.raw.flows[0];
const CASES = [
  { name: "add-edge", intent: { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" },
    check: (r) => { assert.deepEqual(F(r).edges.at(-1), { from: "b", to: "a", draft: true, fromSide: "T", toSide: "T" }); assert.equal(r.edit.kind, "add-edge"); } },
  { name: "add-edge у стан", intent: { op: "add-edge", flow: "f", from: A("a"), to: A("b", "s1"), fromSide: "R", toSide: "L" },
    check: (r) => assert.equal(F(r).edges.at(-1).to, "b#s1") },
  { name: "add-state", intent: { op: "add-state", flow: "f", node: "b", name: "Помилка" },
    check: (r) => { assert.deepEqual(F(r).nodes.find((n) => n.id === "b").states.at(-1), { id: "st-new", label: "Помилка", draft: true });
      assert.deepEqual(F(r).edges.at(-1), { from: "b", to: "b#st-new", kind: "when", when: "", draft: true }); assert.equal(r.edit.target.state, "st-new"); } },
  { name: "add-decision без from", intent: { op: "add-decision", flow: "f", cell: { col: 2, row: 1 } },
    check: (r) => { const d = F(r).nodes.find((n) => n.id === "d-new"); assert.deepEqual([d.kind, d.draft, d.pos], ["decision", true, { col: 2, row: 1 }]); assert.equal(r.edit.kind, "add-decision"); } },
  { name: "redirect кінця to", intent: { op: "redirect", flow: "f", edge: AB, end: "to", to: { node: "end", state: null } },
    check: (r) => { assert.deepEqual(F(r).edges[1], { from: "a", to: "end", el: "go", label: "Go", agentField: 1 }); assert.deepEqual(r.edit.prev, { node: "b", state: null }); assert.deepEqual(r.edit.target.to, { node: "end", state: null }); } },
  { name: "redirect кінця from: el і gesture знімаються, prev їх зберігає", mod: (raw) => { raw.flows[0].edges[1].gesture = "swipe"; },
    intent: { op: "redirect", flow: "f", edge: AB, end: "from", to: { node: "start", state: null } },
    check: (r) => { assert.deepEqual(F(r).edges[1], { from: "start", to: "b", label: "Go", agentField: 1 }); assert.deepEqual(r.edit.prev, { node: "a", state: null, el: "go", gesture: "swipe" });
      assert.deepEqual(r.edit.target, { edge: { from: "a", to: "b", el: "go" }, end: "from", to: { node: "start", state: null } }); } },
  { name: "relabel підпису ребра", intent: { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Далі" },
    check: (r) => { assert.equal(F(r).edges[1].label, "Далі"); assert.deepEqual([r.edit.prev, r.edit.target.next], [{ value: "Go" }, "Далі"]); } },
  { name: "relabel виду ребра go→when потребує when", intent: { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "мережа впала" },
    check: (r) => assert.deepEqual([F(r).edges[1].kind, F(r).edges[1].when], ["when", "мережа впала"]) },
  { name: "relabel виду ребра go→back", intent: { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "back" },
    check: (r) => assert.equal(F(r).edges[1].kind, "back") },
  { name: "relabel підпису вузла", intent: { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Вітання" },
    check: (r) => assert.equal(F(r).nodes[1].label, "Вітання") },
  { name: "relabel стану", intent: { op: "relabel", flow: "f", target: { node: "b", state: "s1" }, field: "label", value: "Зайнято" },
    check: (r) => assert.equal(F(r).nodes[2].states[0].label, "Зайнято") },
  { name: "rename-flow", intent: { op: "rename-flow", flow: "f", title: "Нова назва" }, check: (r) => assert.deepEqual([F(r).title, r.edit.prev], ["Нова назва", { value: "F" }]) },
  { name: "remove-edge", intent: { op: "remove-edge", flow: "f", edge: AB }, check: (r) => { assert.equal(F(r).edges[1].removing, true); assert.equal(F(r).edges.length, 3); } },
  { name: "remove стану", intent: { op: "remove-node", flow: "f", node: "b", state: "s1" }, check: (r) => assert.equal(F(r).nodes[2].states[0].removing, true) },
  { name: "anat-add нова сторінка в pages", intent: { op: "anat-add", page: "welcome", layer: "inplace", text: "перемкнути мову" },
    check: (r) => { assert.deepEqual(r.raw.pages.welcome.anat, [{ layer: "inplace", text: "перемкнути мову", draft: true }]); assert.deepEqual(r.edit.target, { page: "welcome", layer: "inplace", text: "перемкнути мову" }); } },
  { name: "anat-add у наявну сторінку лишає data й чужі поля", intent: { op: "anat-add", page: "home", layer: "go", text: "Експорт" },
    check: (r) => assert.deepEqual(r.raw.pages.home, { data: ["balance"], agentNote: "x", anat: [{ layer: "go", text: "Експорт", draft: true }] }) },
  { name: "note — файл не змінюється", intent: { op: "note", flow: "f", node: "a", text: "перевір кнопку" },
    check: (r) => { assert.deepEqual(r.raw, base()); assert.equal(r.edit.kind, "note"); assert.equal(r.edit.target.node, "a"); } },
  { name: "edge-layout — лише route/сторони, правки немає, inverse видаляє ключі, яких не було", intent: { op: "edge-layout", flow: "f", edge: AB, route: "curve", fromSide: "B" },
    check: (r) => { assert.deepEqual(F(r).edges[1], { from: "a", to: "b", el: "go", label: "Go", agentField: 1, route: "curve", fromSide: "B" }); assert.equal(r.edit, null);
      assert.deepEqual(r.inverse, { op: "edge-layout", flow: "f", edge: { rawFlow: 0, rawEdge: 1, flowId: "f", from: "a", to: "b", el: "go" }, route: null, fromSide: null, expect: { route: "curve", fromSide: "B" } }); } },
  { name: "node-layout — pos вузла; edit=null; inverse міняє from/to", intent: { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] },
    check: (r) => { assert.deepEqual(F(r).nodes[1].pos, { col: 1, row: 1 }); assert.equal(r.edit, null);
      assert.deepEqual(r.inverse, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 1 }, to: { col: 1, row: 0 } }] }); } },
  { name: "node-layout вузла без сторінки (Старт) — через id+kind", intent: { op: "node-layout", flow: "f", moves: [{ node: { id: "start", kind: "start" }, from: { col: 0, row: 0 }, to: { col: 0, row: 2 } }] },
    check: (r) => assert.deepEqual(F(r).nodes[0].pos, { col: 0, row: 2 }) },
];
for (const c of CASES) test(`намір ${c.name}: нічого зайвого не зачеплено, чернетки читаються без проблем`, () => {
  const before = base();
  if (c.mod) c.mod(before);
  const snap = copy(before);
  const r = applyIntent(before, c.intent, ctx());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(before, snap, "вхід не мутовано");
  assert.equal(r.raw.version, 3);
  assert.equal(r.raw.topExtra, 1);
  assert.equal(F(r).keep, "me");
  assert.equal(r.raw.pages.home.agentNote, "x");
  assert.deepEqual(readFlows(r.raw, PAGES).problems, [], "чернетки власника читає той самий читач, що бачить власник");
  c.check(r);
});

test("відмови: ребро в себе, redirect у себе, kind=when без when, дубль anat, невідомий op, невідомий флоу/вузол/ребро", () => {
  const bad = (intent) => applyIntent(base(), intent, ctx());
  assert.equal(bad({ op: "add-edge", flow: "f", from: A("a"), to: A("a"), fromSide: "R", toSide: "L" }).reason, "bad-intent");
  assert.equal(bad({ op: "redirect", flow: "f", edge: AB, end: "to", to: A("a") }).reason, "bad-intent");
  assert.equal(bad({ op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when" }).reason, "bad-intent");
  assert.equal(bad({ op: "teleport" }).reason, "bad-intent");
  assert.equal(bad({ op: "rename-flow", flow: "zzz", title: "x" }).reason, "no-flow");
  assert.equal(bad({ op: "remove-node", flow: "f", node: "zzz" }).reason, "no-node");
  assert.equal(bad({ op: "remove-edge", flow: "f", edge: { ...AB, from: "zzz" } }).reason, "no-edge");
  const once = applyIntent(base(), { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx());
  assert.equal(applyIntent(once.raw, { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx()).reason, "bad-intent");
  // еквівалентний мутант: прибрати явну перевірку дубля в opAnat — дубль усе одно ловить страховка читача (flowAnatDup → bad-intent)
});

test("remove-node: лише removing:true; вузол і ребра на місці; remove-flow не чіпає вкладених (похідно)", () => {
  const r = applyIntent(base(), { op: "remove-node", flow: "f", node: "a" }, ctx());
  assert.equal(r.raw.flows[0].nodes[1].removing, true);
  assert.equal(r.raw.flows[0].edges.length, 3);
  const g = applyIntent(base(), { op: "remove-flow", flow: "f" }, ctx());
  assert.equal(g.raw.flows[0].removing, true);
  assert.equal(g.raw.flows[1].removing, undefined, "вкладений g не мічено: полотно малює його «прибираним» похідно");
});

test("extract: вузол стає підфлоу, ребра перепідвішено, path оновлено", () => {
  const r = applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  assert.equal(r.ok, true, JSON.stringify(r));
  const parent = r.raw.flows[0], sub = r.raw.flows.find((x) => x.id === "f-new");
  assert.deepEqual(parent.nodes[1], { id: "s-new", kind: "sub", flow: "f-new", pos: { col: 1, row: 0 }, draft: true });
  assert.deepEqual(parent.edges.map((e) => [e.from, e.to]), [["start", "s-new"], ["s-new", "b"], ["b", "end"]]);
  assert.equal(parent.edges[1].el, undefined, "el кнопки внутрішнього екрана не лишається на блоці");
  assert.deepEqual(parent.path, ["start", "s-new", "b", "end"]);
  assert.deepEqual([sub.parent, sub.draft, sub.nodes.map((n) => n.id), sub.edges.map((e) => [e.from, e.to])], ["f", true, ["start", "a", "end"], [["start", "a"], ["a", "end"]]]);
  assert.deepEqual(readFlows(r.raw, PAGES).problems, []);
});

test("extract: prev = {node, nodeIndex, edges:[{index, before}], path}; edit.target = {node, flow, sub}; увесь файл навколо цілий", () => {
  const raw = base(); raw.flows[0].nodes[1].extraKey = { x: 1 };
  const snap = copy(raw);
  const r = applyIntent(raw, { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  assert.deepEqual(r.edit.prev, { node: snap.flows[0].nodes[1], nodeIndex: 1, edges: [{ index: 0, before: snap.flows[0].edges[0] }, { index: 1, before: snap.flows[0].edges[1] }], path: snap.flows[0].path });
  assert.deepEqual(r.edit.target, { node: "a", flow: "f-new", sub: "s-new" });
  assert.equal(r.edit.flow, "f");
  assert.deepEqual(r.raw.flows.find((x) => x.id === "f-new").nodes[1].extraKey, { x: 1 }, "невідомі поля вузла їдуть із ним");
  assert.deepEqual(r.raw.flows[1], snap.flows[1], "чужий флоу не зачеплено");
  assert.deepEqual(r.focus, { type: "node", id: "s-new" });
});

test("extract: ребро всередині (a → a#стан) їде в підфлоу; ребро в стан ззовні веде в блок; вихід зі стану теж дає вузол → end", () => {
  const raw = base();
  raw.flows[0].nodes[2].states = [{ id: "s1", page: "signup-taken" }];
  raw.flows[0].edges = [{ from: "start", to: "b#s1" }, { from: "b", to: "b#s1", kind: "when", when: "x" }, { from: "b#s1", to: "end", el: "go", gesture: "tap" }, { from: "start", to: "b" }];
  const r = applyIntent(raw, { op: "extract", flow: "f", node: "b", title: "Реєстрація" }, ctx());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(F(r).edges, [{ from: "start", to: "s-new" }, { from: "s-new", to: "end" }, { from: "start", to: "s-new" }], "вихід зі стану → блок (без el/gesture), входи → блок");
  const sub = r.raw.flows.find((x) => x.id === "f-new");
  assert.deepEqual(sub.edges, [{ from: "start", to: "b" }, { from: "b", to: "b#s1", kind: "when", when: "x" }, { from: "b", to: "end" }]);
  assert.deepEqual(sub.nodes[1].states, [{ id: "s1", page: "signup-taken" }]);
  assert.deepEqual(readFlows(r.raw, PAGES).problems, []);
});

test("extract: кілька виходів із вузла — у підфлоу рівно ОДНЕ ребро вузол → end; усі виходи в батька ведуть із блока", () => {
  const raw = base(); raw.flows[0].edges.push({ from: "a", to: "end", el: "skip" });
  const r = applyIntent(raw, { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  assert.deepEqual(r.raw.flows.find((x) => x.id === "f-new").edges.map((e) => [e.from, e.to]), [["start", "a"], ["a", "end"]]);
  assert.deepEqual(F(r).edges.filter((e) => e.from === "s-new").map((e) => e.to), ["b", "end"]);
  assert.equal(F(r).edges.some((e) => e.el !== undefined), false, "el знято на обох виходах");
});

test("extract: не екран / нема вузла / id-clash / порожня назва → відмови; path без вузла лишається без змін", () => {
  const mk = (o, c) => applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "T", ...o }, c ?? ctx());
  assert.equal(mk({ node: "start" }).reason, "bad-intent");
  assert.equal(mk({ node: "zzz" }).reason, "no-node");
  assert.equal(mk({}, ctx({ ids: { ...ids(), flow: "g" } })).reason, "id-clash", "новий флоу з таким id вже є");
  assert.equal(mk({}, ctx({ ids: { ...ids(), sub: "b" } })).reason, "id-clash", "блок з таким id вже є");
  assert.equal(mk({ title: "  " }).reason, "bad-intent");
  assert.equal(mk({}, ctx({ ids: { flow: "f-new" } })).reason, "bad-intent", "потрібні обидва id: flow і sub");
  const np = base(); np.flows[0].path = ["start", "b", "end"];
  const r = applyIntent(np, { op: "extract", flow: "f", node: "a", title: "T" }, ctx());
  assert.deepEqual(r.raw.flows[0].path, ["start", "b", "end"]);
  assert.equal(Object.hasOwn(r.raw.flows.find((x) => x.id === "f-new"), "path"), false);
  const noPath = base(); delete noPath.flows[0].path;
  assert.equal(Object.hasOwn(applyIntent(noPath, { op: "extract", flow: "f", node: "a", title: "T" }, ctx()).raw.flows[0], "path"), false, "path не вигадуємо");
});

test("relabel: prev — сире значення; kind несе {value, when}; move-flow: after — id сестри, перенос у нащадка → cycle", () => {
  const k = applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "мережа впала" }, ctx());
  assert.deepEqual([k.edit.prev, k.edit.target.next], [{ value: null, when: null }, "when"]);
  const l = applyIntent(base(), { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Вітання" }, ctx());
  assert.equal(l.edit.prev.value, null, "поля label не було — відкат його видалить");
  const raw = base(); raw.flows.push({ id: "h", title: "H", nodes: [], edges: [] });
  const m = applyIntent(raw, { op: "move-flow", flow: "h", parent: "g", after: null }, ctx());
  assert.deepEqual([m.raw.flows.find((x) => x.id === "h").parent, m.edit.prev], ["g", { parent: null, after: "f", index: 2 }]);
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "f", parent: "g", after: null }, ctx()).reason, "cycle");
});

test("relabel: вид — прев несе попередні kind/when; ребро branch не міняє вид; той самий вид → bad-intent; порожній підпис ребра знімає ключ", () => {
  const raw = base(); raw.flows[0].edges[1].kind = "when"; raw.flows[0].edges[1].when = "стара";
  const k = applyIntent(raw, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "back" }, ctx());
  assert.deepEqual([k.edit.prev, F(k).edges[1].kind, F(k).edges[1].when], [{ value: "when", when: "стара" }, "back", "стара"]);
  const w = applyIntent(raw, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "нова" }, ctx());
  assert.deepEqual([w.ok, F(w).edges[1].when, w.edit.target.when], [true, "нова", "нова"], "той самий вид when, але інша умова — зміна");
  assert.equal(applyIntent(raw, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "стара" }, ctx()).reason, "no-change");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "go" }, ctx()).reason, "no-change", "kind відсутній ≡ go");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "branch" }, ctx()).reason, "bad-intent");
  const br = base(); br.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } }); br.flows[0].edges.push({ from: "d1", to: "b", kind: "branch" });
  assert.equal(applyIntent(br, { op: "relabel", flow: "f", target: { edge: { from: "d1", to: "b" } }, field: "kind", value: "back" }, ctx()).reason, "bad-intent");
  const clear = applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "  " }, ctx());
  assert.deepEqual([clear.ok, Object.hasOwn(F(clear).edges[1], "label"), clear.edit.prev, clear.edit.target.next], [true, false, { value: "Go" }, ""]);
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: " " }, ctx()).reason, "bad-intent", "підпис вузла не порожній");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Go" }, ctx()).reason, "no-change", "без зміни — не правка");
});

test("relabel: форми цілі — вузол (текст рішення — це label; поля question НЕМА), стан (лише label), підпис флоу; невідомі цілі й поля → відмови", () => {
  const raw = base(); raw.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } });
  const q = applyIntent(raw, { op: "relabel", flow: "f", target: { node: "d1" }, field: "label", value: "Оплата пройшла?" }, ctx());
  assert.deepEqual([F(q).nodes[4].label, Object.hasOwn(F(q).nodes[4], "question"), q.edit.target, q.edit.prev], ["Оплата пройшла?", false, { node: "d1", field: "label", next: "Оплата пройшла?" }, { value: "?" }]);
  for (const t of [{ node: "d1" }, { node: "a" }]) assert.equal(applyIntent(raw, { op: "relabel", flow: "f", target: t, field: "question", value: "x" }, ctx()).reason, "bad-intent", "question не існує: ні для рішення, ні для екрана");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "a" }, field: "kind", value: "go" }, ctx()).reason, "bad-intent");
  const st = applyIntent(base(), { op: "relabel", flow: "f", target: { node: "b", state: "s1" }, field: "label", value: "Зайнято" }, ctx());
  assert.deepEqual(st.edit.target, { node: "b", state: "s1", field: "label", next: "Зайнято" });
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "b", state: "nope" }, field: "label", value: "x" }, ctx()).reason, "no-state");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { state: "s1" }, field: "label", value: "x" }, ctx()).reason, "bad-intent", "голий {state} — без вузла цілі нема");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "zzz" }, field: "label", value: "x" }, ctx()).reason, "no-node");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: { ...AB, to: "zzz" } }, field: "label", value: "x" }, ctx()).reason, "no-edge");
  const fl = applyIntent(base(), { op: "relabel", flow: "f", target: { flow: "g" }, field: "label", value: "Інша G" }, ctx());
  assert.deepEqual([fl.raw.flows[1].title, fl.edit.target, fl.edit.prev], ["Інша G", { flow: "g", field: "label", next: "Інша G" }, { value: "G" }]);
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { flow: "zzz" }, field: "label", value: "x" }, ctx()).reason, "no-flow");
  for (const t of [{}, { edge: AB, node: "a" }, { node: "a", flow: "f" }, { edge: { from: "a" } }, "a", null]) {
    assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: t, field: "label", value: "x" }, ctx()).reason, "bad-intent", JSON.stringify(t));
  }
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "a" }, field: "colour", value: "x" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: 5 }, ctx()).reason, "bad-intent");
});

test("redirect: дубль ребра / те саме місце / недійсний кінець / branch від не-рішення → відмови; el кінця to лишається; kind і чужі поля цілі", () => {
  const raw = base(); raw.flows[0].edges.push({ from: "a", to: "end", el: "go" });
  assert.equal(applyIntent(raw, { op: "redirect", flow: "f", edge: AB, end: "to", to: A("end") }, ctx()).reason, "dup-edge", "a→end з тим самим el уже є");
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("b") }, ctx()).reason, "no-change", "кінець уже там");
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("zzz") }, ctx()).reason, "no-node");
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("end", "nope") }, ctx()).reason, "no-state");
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: { ...AB, to: "zzz" }, end: "to", to: A("end") }, ctx()).reason, "no-edge");
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "middle", to: A("end") }, ctx()).reason, "bad-intent");
  assert.deepEqual(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: { node: "end" } }, ctx()).edit.target.to, { node: "end", state: null }, "відсутній state → null (єдина форма цілі)");
  const inState = applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("b", "s1") }, ctx());
  assert.deepEqual([F(inState).edges[1].to, inState.edit.target.to, inState.edit.prev], ["b#s1", { node: "b", state: "s1" }, { node: "b", state: null }]);
  const fromState = base(); fromState.flows[0].edges.push({ from: "b#s1", to: "end" });
  const back = applyIntent(fromState, { op: "redirect", flow: "f", edge: { from: "b#s1", to: "end" }, end: "from", to: A("a") }, ctx());
  assert.deepEqual([F(back).edges[3], back.edit.prev], [{ from: "a", to: "end" }, { node: "b", state: "s1", el: null, gesture: null }]);
  const br = base(); br.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } }); br.flows[0].edges.push({ from: "d1", to: "b", kind: "branch" });
  assert.equal(applyIntent(br, { op: "redirect", flow: "f", edge: { from: "d1", to: "b" }, end: "from", to: A("a") }, ctx()).reason, "bad-intent", "branch мусить іти з рішення");
  assert.deepEqual(applyIntent(br, { op: "redirect", flow: "f", edge: { from: "d1", to: "b" }, end: "to", to: A("end") }, ctx()).raw.flows[0].edges[3], { from: "d1", to: "end", kind: "branch" });
});

test("rename-flow / move-flow / remove-*: без зміни, подвійне прибирання, Старт і Фініш, позиція в списку", () => {
  assert.equal(applyIntent(base(), { op: "rename-flow", flow: "f", title: "F" }, ctx()).reason, "no-change");
  assert.equal(applyIntent(base(), { op: "rename-flow", flow: "f", title: " " }, ctx()).reason, "bad-intent");
  for (const id of ["start", "end"]) assert.equal(applyIntent(base(), { op: "remove-node", flow: "f", node: id }, ctx()).reason, "bad-intent", id);
  const once = applyIntent(base(), { op: "remove-node", flow: "f", node: "a" }, ctx());
  assert.equal(applyIntent(once.raw, { op: "remove-node", flow: "f", node: "a" }, ctx()).reason, "no-change");
  assert.equal(applyIntent(base(), { op: "remove-node", flow: "f", node: "b", state: "nope" }, ctx()).reason, "no-state");
  assert.deepEqual(applyIntent(base(), { op: "remove-node", flow: "f", node: "b", state: "s1" }, ctx()).edit.target, { node: "b", state: "s1" });
  const e1 = applyIntent(base(), { op: "remove-edge", flow: "f", edge: AB }, ctx());
  assert.deepEqual(e1.edit.target, { edge: { from: "a", to: "b", el: "go" } });
  assert.equal(applyIntent(e1.raw, { op: "remove-edge", flow: "f", edge: AB }, ctx()).reason, "no-change");
  const rf = applyIntent(base(), { op: "remove-flow", flow: "f" }, ctx());
  assert.equal(applyIntent(rf.raw, { op: "remove-flow", flow: "f" }, ctx()).reason, "no-change");
  // move-flow: позиція в `flows` — після сестри / першим серед сестер / без сестер у кінець; prev.after — попередня сестра ДО переносу
  const raw = { version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "b", nodes: [], edges: [] }, { id: "c", nodes: [], edges: [] }, { id: "k", parent: "a", nodes: [], edges: [] }] };
  const ord = (r) => r.raw.flows.map((f) => f.id).join("");
  const m1 = applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: "a" }, ctx());
  assert.deepEqual([ord(m1), m1.edit.prev], ["acbk", { parent: null, after: "b", index: 2 }]);
  const m2 = applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: null }, ctx());
  assert.deepEqual([ord(m2), m2.edit.prev], ["cabk", { parent: null, after: "b", index: 2 }]);
  const m3 = applyIntent(raw, { op: "move-flow", flow: "k", parent: null, after: "b" }, ctx());
  assert.deepEqual([ord(m3), Object.hasOwn(m3.raw.flows[3], "parent"), m3.edit.prev], ["abkc", false, { parent: "a", after: null, index: 3 }], "кореневий — без ключа parent");
  const m4 = applyIntent(raw, { op: "move-flow", flow: "c", parent: "b", after: null }, ctx());
  assert.deepEqual([ord(m4), m4.raw.flows[2].parent], ["abck", "b"], "батько без дітей — одразу після нього");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: "b" }, ctx()).reason, "no-change", "c уже стоїть після b: без зміни");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: "zzz" }, ctx()).reason, "no-flow");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: "k" }, ctx()).reason, "bad-intent", "k не сестра кореня");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "c", parent: "c", after: null }, ctx()).reason, "cycle");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "a", parent: "k", after: null }, ctx()).reason, "cycle", "у нащадка");
  assert.equal(applyIntent(raw, { op: "move-flow", flow: "c", parent: "zzz", after: null }, ctx()).reason, "no-flow");
});

test("anat: remove ставить removing на пункт, тримає text дослівно; відмови: невідома сторінка/шар/пункт, подвійне, порожній текст", () => {
  const raw = base(); raw.pages.home.anat = [{ layer: "go", text: "Експорт" }];
  const r = applyIntent(raw, { op: "anat-remove", page: "home", layer: "go", text: "Експорт" }, ctx());
  assert.deepEqual([r.raw.pages.home.anat, r.edit.target, r.edit.flow, r.edit.kind], [[{ layer: "go", text: "Експорт", removing: true }], { page: "home", layer: "go", text: "Експорт", remove: true }, "", "anat"]);
  assert.equal(applyIntent(r.raw, { op: "anat-remove", page: "home", layer: "go", text: "Експорт" }, ctx()).reason, "no-change");
  assert.equal(applyIntent(raw, { op: "anat-remove", page: "home", layer: "go", text: "Немає" }, ctx()).reason, "no-node");
  assert.equal(applyIntent(raw, { op: "anat-remove", page: "welcome", layer: "go", text: "Експорт" }, ctx()).reason, "no-node");
  for (const o of [{ page: "ghost" }, { layer: "zzz" }, { text: "  " }, { text: "x".repeat(201) }, { page: "" }]) {
    assert.equal(applyIntent(raw, { op: "anat-add", page: "home", layer: "input", text: "T", ...o }, ctx()).reason, "bad-intent", JSON.stringify(o));
  }
  assert.equal(applyIntent(raw, { op: "anat-add", page: "home", layer: "input", text: "  Рядок  " }, ctx()).raw.pages.home.anat.at(-1).text, "Рядок", "текст пункту обрізається");
  const noPages = { version: 3, flows: base().flows };
  assert.deepEqual(applyIntent(noPages, { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx()).raw.pages, { home: { anat: [{ layer: "go", text: "X", draft: true }] } }, "pages створюється, коли його не було");
  for (const bad of [5, [], "x"]) { const b = base(); b.pages = bad; assert.equal(applyIntent(b, { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx()).reason, "bad-intent"); }
  const badAnat = base(); badAnat.pages.home.anat = "x";
  assert.equal(applyIntent(badAnat, { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx()).reason, "bad-intent");
  const prevDraft = base(); prevDraft.pages.home.anat = [{ layer: "go", text: "Експорт", removing: true }];
  assert.equal(applyIntent(prevDraft, { op: "anat-add", page: "home", layer: "go", text: "Експорт" }, ctx()).reason, "bad-intent", "дубль (навіть removing): читач би його викинув");
});

test("note: нічого не пише; target несе flow/node|edge/check; текст — слова власника; node+edge разом, невідоме посилання → відмови", () => {
  const n = applyIntent(base(), { op: "note", flow: "f", text: "  загальна думка  " }, ctx());
  assert.deepEqual([n.raw, n.edit.target, n.edit.text, n.edit.prev, n.edit.flow], [base(), { flow: "f" }, "загальна думка", null, "f"]);
  const e = applyIntent(base(), { op: "note", flow: "f", edge: AB, text: "кнопка" }, ctx());
  assert.deepEqual(e.edit.target, { flow: "f", edge: { from: "a", to: "b", el: "go" } });
  const c = applyIntent(base(), { op: "note", flow: "f", text: "перевір", check: { code: "flow-draft", ref: "a" } }, ctx());
  assert.deepEqual(c.edit.target, { flow: "f", check: { code: "flow-draft", ref: "a" } });
  assert.deepEqual(applyIntent(base(), { op: "note", flow: "f", text: "x", check: { code: "c" } }, ctx()).edit.target.check, { code: "c", ref: null });
  assert.equal(applyIntent(base(), { op: "note", flow: "f", node: "a", edge: AB, text: "x" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "note", flow: "f", node: "zzz", text: "x" }, ctx()).reason, "no-node");
  assert.equal(applyIntent(base(), { op: "note", flow: "f", edge: { ...AB, to: "zzz" }, text: "x" }, ctx()).reason, "no-edge");
  assert.equal(applyIntent(base(), { op: "note", flow: "zzz", text: "x" }, ctx()).reason, "no-flow");
  for (const text of ["", "   ", 5, "x".repeat(2001)]) assert.equal(applyIntent(base(), { op: "note", flow: "f", text }, ctx()).reason, "bad-intent", String(text).slice(0, 5));
  assert.equal(applyIntent(base(), { op: "note", flow: "f", text: "x", check: { code: 5 } }, ctx()).reason, "bad-intent");
});

test("файл v1: edge-layout (розкладка) дозволено й версію не додає, змістові — v1", () => {
  const v1 = { flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "home" }], edges: [{ from: "a", to: "b" }] }] };
  const fid = readFlows(v1, PAGES).flows[0].id;
  const lay = applyIntent(v1, { op: "edge-layout", flow: fid, edge: { rawFlow: 0, rawEdge: 0, flowId: fid, from: "a", to: "b", synth: true }, route: "curve" }, ctx());
  assert.equal(lay.ok, true, JSON.stringify(lay));
  assert.deepEqual([lay.raw.flows[0].edges[0].route, lay.raw.version], ["curve", undefined]);
  for (const intent of [{ op: "add-flow", parent: null, title: "X" }, { op: "rename-flow", flow: fid, title: "Y" }, { op: "note", flow: fid, text: "n" },
    { op: "relabel", flow: fid, target: { node: "a" }, field: "label", value: "x" }]) assert.equal(applyIntent(v1, intent, ctx()).reason, "v1", intent.op);
  const nl = applyIntent(v1, { op: "node-layout", flow: fid, moves: [{ node: { id: "a", page: "welcome" }, from: null, to: { col: 1, row: 1 } }] }, ctx());
  assert.deepEqual([nl.ok, nl.raw.flows[0].nodes[0].pos, nl.raw.version], [true, { col: 1, row: 1 }, undefined], "node-layout на v1 дозволено");
  assert.equal(applyIntent({ version: 3, flows: null }, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "x" }, from: null, to: { col: 0, row: 0 } }] }, ctx()).reason, "no-flow");
  assert.equal(applyIntent(5, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "x" }, from: null, to: { col: 0, row: 0 } }] }, ctx()).reason, "v1");
  assert.equal(applyIntent(null, { op: "edge-layout", flow: "f", edge: AB, route: "curve" }, ctx()).reason, "no-flow");
});

test("node-layout / edge-layout: застаріле from/expect → changed, файл не змінено; from:null → inverse видаляє ключ pos", () => {
  const stale = applyIntent(base(), { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 5, row: 5 }, to: { col: 1, row: 1 } }] }, ctx());
  assert.deepEqual([stale.ok, stale.reason], [false, "changed"]);
  const staleEdge = applyIntent(base(), { op: "edge-layout", flow: "f", edge: AB, route: "curve", expect: { route: "elbow" } }, ctx());
  assert.deepEqual([staleEdge.ok, staleEdge.reason], [false, "changed"]);
  const raw = base(); delete raw.flows[0].nodes[1].pos;
  const go = applyIntent(raw, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: null, to: { col: 1, row: 3 } }] }, ctx());
  assert.equal(go.ok, true);
  assert.deepEqual(go.inverse.moves[0], { node: { id: "a", page: "welcome" }, from: { col: 1, row: 3 }, to: null });
  const back = applyIntent(go.raw, go.inverse, ctx());
  assert.equal("pos" in back.raw.flows[0].nodes[1], false, "ключа pos не було — скасування його видаляє, а не пише null");
  assert.deepEqual(back.raw, raw);
  assert.equal(applyIntent(base(), { op: "node-layout", flow: "f", moves: [{ node: { id: "zzz", kind: "screen" }, from: null, to: { col: 0, row: 0 } }] }, ctx()).reason, "no-node");
});

test("розкладка: усе або нічого (друга розбіжність не лишає першої зміни); дубль вузла, порожні/зайві поля, клітинка поза межами → bad-intent; inverse — круговий", () => {
  const mv = (id, page, from, to) => ({ node: { id, page }, from, to });
  const half = applyIntent(base(), { op: "node-layout", flow: "f", moves: [mv("a", "welcome", { col: 1, row: 0 }, { col: 1, row: 1 }), mv("b", "signup", { col: 9, row: 9 }, { col: 2, row: 1 })] }, ctx());
  assert.deepEqual([half.ok, half.reason], [false, "changed"]);
  const both = applyIntent(base(), { op: "node-layout", flow: "f", moves: [mv("a", "welcome", { col: 1, row: 0 }, { col: 1, row: 1 }), mv("b", "signup", { col: 2, row: 0 }, { col: 2, row: 1 })] }, ctx());
  assert.deepEqual([both.ok, F(both).nodes[1].pos, F(both).nodes[2].pos], [true, { col: 1, row: 1 }, { col: 2, row: 1 }]);
  assert.deepEqual(applyIntent(both.raw, both.inverse, ctx()).raw, base());
  assert.deepEqual(applyIntent(applyIntent(base(), both.inverse === undefined ? {} : { op: "node-layout", flow: "f", moves: [mv("a", "welcome", { col: 1, row: 0 }, { col: 1, row: 1 })] }, ctx()).raw, { op: "node-layout", flow: "f", moves: [mv("a", "welcome", { col: 1, row: 0 }, { col: 1, row: 1 })] }, ctx()).reason, "changed", "повтор поверх уже застосованого");
  for (const moves of [[], [mv("a", "welcome", null, { col: 1, row: 1 }), mv("a", "welcome", null, { col: 1, row: 2 })], [mv("a", "welcome", { col: 1.5, row: 0 }, { col: 1, row: 1 })],
    [mv("a", "welcome", { col: 1, row: 0 }, { col: -1, row: 1 })], [mv("a", "welcome", { col: 1, row: 0 }, { col: 10001, row: 1 })], [mv("a", "welcome", { col: 1, row: 0 }, undefined)], "x", [null]]) {
    assert.equal(applyIntent(base(), { op: "node-layout", flow: "f", moves }, ctx()).reason, "bad-intent", JSON.stringify(moves).slice(0, 60));
  }
  assert.equal(applyIntent(base(), { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "signup" }, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] }, ctx()).reason, "no-node", "чужа сторінка — чужий вузол");
  const edgeBack = applyIntent(applyIntent(base(), { op: "edge-layout", flow: "f", edge: AB, route: "straight", toSide: "T" }, ctx()).raw, { op: "edge-layout", flow: "f", edge: AB, route: null, toSide: null, expect: { route: "straight", toSide: "T" } }, ctx());
  assert.deepEqual(edgeBack.raw, base(), "inverse edge-layout повертає файл структурно");
  for (const o of [{}, { route: "zigzag" }, { fromSide: "X" }, { toSide: 5 }, { route: "curve", expect: "x" }, { route: "curve", expect: { label: "x" } }, { route: "curve", expect: { route: 5 } }]) {
    assert.equal(applyIntent(base(), { op: "edge-layout", flow: "f", edge: AB, ...o }, ctx()).reason, "bad-intent", JSON.stringify(o));
  }
  assert.equal(applyIntent(base(), { op: "edge-layout", flow: "f", edge: { ...AB, to: "zzz" }, route: "curve" }, ctx()).reason, "no-edge");
  assert.equal(applyIntent(base(), { op: "edge-layout", flow: "f", edge: AB, route: "curve", expect: { fromSide: "R" } }, ctx()).reason, "changed");
});

const N_4A = CONTRACT.length;
CONTRACT.push(
  ["extract", null, { op: "extract", flow: "f", node: "a", title: "Вхід" }],
  ["redirect to", null, { op: "redirect", flow: "f", edge: AB, end: "to", to: A("end") }],
  ["redirect from", (r) => { r.flows[0].edges[1].gesture = "swipe"; }, { op: "redirect", flow: "f", edge: AB, end: "from", to: A("start") }],
  ["relabel ребро label", null, { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Далі" }],
  ["relabel ребро kind when", null, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "умова" }],
  ["relabel ребро label очищення", null, { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "" }],
  ["relabel вузол", null, { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Вітання" }],
  ["relabel рішення label", (r) => { r.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } }); }, { op: "relabel", flow: "f", target: { node: "d1" }, field: "label", value: "Так?" }],
  ["relabel стан", null, { op: "relabel", flow: "f", target: { node: "b", state: "s1" }, field: "label", value: "Зайнято" }],
  ["relabel флоу", null, { op: "relabel", flow: "f", target: { flow: "g" }, field: "label", value: "Інша" }],
  ["rename-flow", null, { op: "rename-flow", flow: "f", title: "Нова назва" }],
  ["move-flow", (r) => { r.flows.push({ id: "h", title: "H", nodes: [], edges: [] }); }, { op: "move-flow", flow: "h", parent: "g", after: null }],
  ["remove-node", null, { op: "remove-node", flow: "f", node: "a" }],
  ["remove-node стан", null, { op: "remove-node", flow: "f", node: "b", state: "s1" }],
  ["remove-edge", null, { op: "remove-edge", flow: "f", edge: AB }],
  ["remove-flow", null, { op: "remove-flow", flow: "f" }],
  ["anat-add", null, { op: "anat-add", page: "welcome", layer: "inplace", text: "перемкнути мову" }],
  ["anat-remove", (r) => { r.pages.home.anat = [{ layer: "go", text: "Експорт" }]; }, { op: "anat-remove", page: "home", layer: "go", text: "Експорт" }],
  ["note вузол", null, { op: "note", flow: "f", node: "a", text: "перевір кнопку" }],
  ["note ребро + check", null, { op: "note", flow: "f", edge: AB, text: "x", check: { code: "c", ref: null } }],
);
test("контракт (4b): усі наміри Т-Б4b дають edit (його перевіряє спільний тест вище, бо CONTRACT доповнено); layout — edit:null з inverse", () => {
  for (const [name, mod, intent] of CONTRACT.slice(N_4A)) {
    const raw = base(); if (mod) mod(raw);
    const r = applyIntent(raw, intent, ctx());
    assert.equal(r.ok, true, `${name}: ${JSON.stringify(r)}`);
    assert.equal(r.edit === null, false, name);
  }
  for (const intent of [{ op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 2, row: 2 } }] },
    { op: "edge-layout", flow: "f", edge: AB, route: "curve" }]) {
    const r = applyIntent(base(), intent, ctx());
    assert.deepEqual([r.ok, r.edit, typeof r.inverse.op], [true, null, "string"], intent.op);
  }
});

test("тотальність (4b): жоден намір не кидає на покручених raw; результат — ok або {ok:false, reason}", () => {
  const raws = [null, undefined, 0, "x", [], {}, { version: 3 }, { version: 3, flows: null }, { version: 3, flows: [null, 5, { nodes: "x" }, { id: "f", nodes: [null, 7], edges: [1, { from: null }] }] },
    { version: 3, flows: [{ id: "f", nodes: [{ id: "a" }], edges: [] }], pages: 5 }, { flows: [{ nodes: [{ id: "a", page: "welcome" }], edges: "x" }] }];
  const intents = [...CASES.map((c) => c.intent), ...CONTRACT.map((c) => c[2])];
  for (const raw of raws) for (const intent of intents) {
    let r;
    assert.doesNotThrow(() => { r = applyIntent(raw, intent, ctx()); }, `${JSON.stringify(raw)} / ${intent.op}`);
    assert.ok(r.ok === true || typeof r.reason === "string");
  }
  for (const intent of [{ op: "relabel" }, { op: "relabel", flow: "f", target: { edge: null }, field: "label", value: "x" }, { op: "extract", flow: "f", node: {}, title: 5 }, { op: "node-layout", flow: "f", moves: [{ node: null }] }, { op: "note", flow: "f", text: "x", check: null }, { op: "move-flow", flow: "f", parent: 1, after: null }]) {
    assert.doesNotThrow(() => applyIntent(base(), intent, ctx()), JSON.stringify(intent));
    assert.equal(applyIntent(base(), intent, ctx()).ok, false);
  }
});

/* ═══ Виправлення ревʼю Т-Б4b ═══ */
test("I1: поля question НЕМА — текст рішення це label; i18n-ключа feTextRelabelQuestion більше нема", () => {
  const raw = base(); raw.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 1 } });
  assert.equal(applyIntent(raw, { op: "relabel", flow: "f", target: { node: "d1" }, field: "question", value: "Так?" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(raw, { op: "relabel", flow: "f", target: { node: "d1" }, field: "label", value: "Так?" }, ctx()).ok, true);
  for (const lang of ["uk", "en"]) assert.equal(Object.hasOwn(DICT[lang], "feTextRelabelQuestion"), false, lang);
});

test("I2: node-layout не губить невідомі ключі pos; inverse повертає файл структурно", () => {
  const raw = base(); raw.flows[0].nodes[1].pos = { col: 1, row: 0, agentHint: "keep", z: 2 };
  const go = applyIntent(raw, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 4, row: 2 } }] }, ctx());
  assert.deepEqual(F(go).nodes[1].pos, { col: 4, row: 2, agentHint: "keep", z: 2 });
  assert.deepEqual(applyIntent(go.raw, go.inverse, ctx()).raw, raw);
  const odd = base(); odd.flows[0].nodes[1].pos = "x";                       // `pos` не обʼєкт: from:null не збігається, перезапис — чистий обʼєкт
  assert.equal(applyIntent(odd, { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] }, ctx()).reason, "changed");
});

test("I3: inverse розкладки будується лише з білого списку полів посилання", () => {
  const edge = { ...AB, junk: { deep: 1 }, kind: "go" }, node = { id: "a", page: "welcome", kind: "screen", junk: [1] };
  const e = applyIntent(base(), { op: "edge-layout", flow: "f", edge, route: "curve" }, ctx());
  assert.deepEqual(e.inverse.edge, { rawFlow: 0, rawEdge: 1, flowId: "f", from: "a", to: "b", el: "go" });
  const n = applyIntent(base(), { op: "node-layout", flow: "f", moves: [{ node, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] }, ctx());
  assert.deepEqual(n.inverse.moves[0].node, { id: "a", kind: "screen", page: "welcome" });
  const objy = applyIntent(base(), { op: "edge-layout", flow: "f", edge: { ...AB, synth: { x: 1 }, flowId: ["f"] }, route: "curve" }, ctx());
  assert.deepEqual([objy.ok, objy.inverse.edge], [true, { rawFlow: 0, rawEdge: 1, from: "a", to: "b", el: "go" }], "обʼєктні значення білих ключів не переходять у inverse");
});

test("I3: applyIntent не кидає на цикл, BigInt, геттер, що кидає, Proxy — у намірі й у ctx", () => {
  const cyc = { ...AB }; cyc.self = cyc;
  const cycNode = { id: "a", page: "welcome" }; cycNode.self = cycNode;
  const thrower = (o) => Object.defineProperty(o, "boom", { enumerable: true, get() { throw new Error("getter"); } });
  const proxy = (o) => new Proxy(o, { get() { throw new Error("proxy get"); }, ownKeys() { throw new Error("proxy keys"); }, has() { throw new Error("proxy has"); }, getOwnPropertyDescriptor() { throw new Error("proxy gopd"); } });
  const intents = [
    { op: "edge-layout", flow: "f", edge: cyc, route: "curve" },
    { op: "node-layout", flow: "f", moves: [{ node: cycNode, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] },
    { op: "edge-layout", flow: "f", edge: { ...AB, el: 10n }, route: "curve" },
    { op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: 10n }, from: { col: 1, row: 0 }, to: { col: 1, row: 1 } }] },
    { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "x", when: 10n },
    { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, state: { n: 10n } },
    { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, state: thrower({}) },
    thrower({ op: "rename-flow", flow: "f", title: "T" }),
    { op: "edge-layout", flow: "f", edge: thrower({ ...AB }), route: "curve" },
    proxy({ op: "rename-flow", flow: "f", title: "T" }),
    { op: "edge-layout", flow: "f", edge: proxy({ from: "a", to: "b" }), route: "curve" },
    { op: "node-layout", flow: "f", moves: proxy([]) },
    { op: "note", flow: "f", text: "x", check: proxy({ code: "c" }) },
  ];
  intents.forEach((intent, i) => {
    let r;
    assert.doesNotThrow(() => { r = applyIntent(base(), intent, ctx()); }, `намір №${i}`);
    assert.ok(r.ok === true || typeof r.reason === "string");
  });
  for (const c of [proxy({}), { get ids() { throw new Error("ids"); } }, { t: () => { throw new Error("t"); }, ids: ids(), pages: PAGES }]) {
    let r;
    assert.doesNotThrow(() => { r = applyIntent(base(), { op: "rename-flow", flow: "f", title: "Нова" }, c); });
    assert.equal(r.ok, false);
  }
  assert.equal(applyIntent(base(), { op: "edge-layout", flow: "f", edge: cyc, route: "curve" }, ctx()).ok, true, "цикл у зайвих полях посилання не шкодить: inverse — з білого списку");
  assert.deepEqual(applyIntent(base(), thrower({ op: "rename-flow", flow: "f", title: "T" }), ctx()), { ok: false, reason: "bad-intent" });
  assert.deepEqual(applyIntent(base(), { op: "note", flow: "f", text: "x", check: proxy({ code: "c" }) }, ctx()), { ok: false, reason: "bad-intent" });
});

test("I3: одинокий сурогат у будь-якому рядку наміру → bad-intent (у flow.json він би зламав запис на сервері)", () => {
  const lone = "a\ud800b", pair = "a\ud83d\ude00b";
  assert.equal(applyIntent(base(), { op: "rename-flow", flow: "f", title: lone }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "note", flow: "f", text: lone }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "anat-add", page: "home", layer: "go", text: lone }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null, state: { q: lone } }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "rename-flow", flow: "f", title: pair }, ctx()).ok, true, "коректна пара — не сурогат-сирота");
});

test("I4: extract — вузол в іншій клітинці або без pos: у підфлоу Старт (0,0), вузол (1,0), Фініш (2,0); у батьківському блок займає клітинку вузла", () => {
  const far = base(); far.flows[0].nodes[1].pos = { col: 5, row: 3 };
  const r = applyIntent(far, { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  const sub = r.raw.flows.find((x) => x.id === "f-new");
  assert.deepEqual(sub.nodes.map((n) => [n.id, n.pos]), [["start", { col: 0, row: 0 }], ["a", { col: 1, row: 0 }], ["end", { col: 2, row: 0 }]]);
  assert.deepEqual(r.raw.flows[0].nodes[1].pos, { col: 5, row: 3 });
  const none = base(); delete none.flows[0].nodes[1].pos;
  const r2 = applyIntent(none, { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  assert.deepEqual(r2.raw.flows.find((x) => x.id === "f-new").nodes.map((n) => n.pos), [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]);
});

test("I4: подвійне прибирання стану й вузла-стану → no-change; anat-add дубль — message duplicate", () => {
  const once = applyIntent(base(), { op: "remove-node", flow: "f", node: "b", state: "s1" }, ctx());
  assert.deepEqual([once.ok, applyIntent(once.raw, { op: "remove-node", flow: "f", node: "b", state: "s1" }, ctx())], [true, { ok: false, reason: "no-change" }]);
  const raw = base(); raw.pages.home.anat = [{ layer: "go", text: "Експорт" }];
  assert.deepEqual(applyIntent(raw, { op: "anat-add", page: "home", layer: "go", text: "Експорт" }, ctx()), { ok: false, reason: "bad-intent", message: "duplicate" });
});

test("no-change: relabel / rename-flow / move-flow без зміни й remove-* по вже removing; Старт і Фініш лишаються bad-intent", () => {
  const nc = { ok: false, reason: "no-change" };
  assert.deepEqual(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Go" }, ctx()), nc);
  assert.deepEqual(applyIntent(base(), { op: "relabel", flow: "f", target: { flow: "g" }, field: "label", value: "G" }, ctx()), nc);
  assert.deepEqual(applyIntent(base(), { op: "rename-flow", flow: "f", title: "F" }, ctx()), nc);
  assert.deepEqual(applyIntent(base(), { op: "move-flow", flow: "g", parent: "f", after: null }, ctx()), nc);
  for (const intent of [{ op: "remove-node", flow: "f", node: "a" }, { op: "remove-edge", flow: "f", edge: AB }, { op: "remove-flow", flow: "f" }]) {
    const once = applyIntent(base(), intent, ctx());
    assert.deepEqual(applyIntent(once.raw, intent, ctx()), nc, intent.op);
  }
  assert.equal(applyIntent(base(), { op: "remove-node", flow: "f", node: "start" }, ctx()).reason, "bad-intent");
  assert.equal(applyIntent(base(), { op: "remove-node", flow: "f", node: "end" }, ctx()).reason, "bad-intent");
});

test("cycle: перенос флоу в нього самого чи в нащадка → cycle (blocked лишається лише для відкату)", () => {
  const raw = base(); raw.flows.push({ id: "h", title: "H", parent: "g", nodes: [], edges: [] });
  for (const [flow, parent] of [["f", "f"], ["f", "g"], ["f", "h"], ["g", "h"]]) assert.deepEqual(applyIntent(raw, { op: "move-flow", flow, parent, after: null }, ctx()), { ok: false, reason: "cycle" }, `${flow}→${parent}`);
});

test("M2: anat-add записує в prev, що саме створив (pages / запис сторінки / стан ключа anat)", () => {
  const mk = (mod, page) => { const r = base(); mod(r); return applyIntent(r, { op: "anat-add", page, layer: "go", text: "X" }, ctx()).edit.prev; };
  assert.deepEqual(mk((r) => { delete r.pages; }, "home"), { pages: true, page: true, anat: "absent" });
  assert.deepEqual(mk(() => {}, "welcome"), { pages: false, page: true, anat: "absent" });
  assert.deepEqual(mk(() => {}, "home"), { pages: false, page: false, anat: "absent" });
  assert.deepEqual(mk((r) => { r.pages.home.anat = null; }, "home"), { pages: false, page: false, anat: "null" });
  assert.deepEqual(mk((r) => { r.pages.home.anat = [{ layer: "input", text: "Q" }]; }, "home"), { pages: false, page: false, anat: "list" });
  // prev лишається в межах журналу
  assert.doesNotThrow(() => newEdit({ id: "fe_x", n: 1, now: "t", ...applyIntent(base(), { op: "anat-add", page: "home", layer: "go", text: "X" }, ctx()).edit }));
});

test("M3: move-flow prev несе index — початкову позицію у flows", () => {
  const raw = { version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "b", nodes: [], edges: [] }, { id: "c", nodes: [], edges: [] }] };
  assert.deepEqual(applyIntent(raw, { op: "move-flow", flow: "b", parent: null, after: null }, ctx()).edit.prev, { parent: null, after: "a", index: 1 });
});

test("M5: тексти — «Прибрати «x»» нейтральне; зняття підпису має власну форму (обидві мови)", () => {
  for (const [lang, rm, cleared] of [["uk", "Прибрати «Welcome»", "Підпис «Welcome → Signup» знято"], ["en", "Remove “Welcome”", "Label of “Welcome → Signup” removed"]]) {
    const T = (k, ...a) => (typeof DICT[lang][k] === "function" ? DICT[lang][k](...a) : DICT[lang][k]);
    assert.equal(applyIntent(base(), { op: "remove-node", flow: "f", node: "a" }, ctx({ t: T })).edit.text, rm, lang);
    assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "" }, ctx({ t: T })).edit.text, cleared, lang);
  }
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "" }, ctx()).edit.text, "feTextRelabelCleared");
  assert.equal(applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Далі" }, ctx()).edit.text, "feTextRelabel");
});

/* ═══ Т-Б4c: відкат правок, чистка осиротілих, тотальність ═══ */
// Допоміжні: `ap` — застосувати намір до base() (з модифікатором), `rv` — відкат за записом.
const ap = (intent, mod) => { const before = base(); if (mod) mod(before); const r = applyIntent(before, intent, ctx()); assert.equal(r.ok, true, JSON.stringify(r)); return { before, r }; };
const rv = (raw, edit) => revertEdit(raw, edit, ctx());
const FLOW = (raw, id = "f") => raw.flows.find((x) => x.id === id);
const NODE = (raw, id) => FLOW(raw).nodes.find((n) => n.id === id);
const D = { op: "add-decision", flow: "f", from: A("a"), side: "R" };

// Вставка «на зайняте» (Т-Б4a, правило plusClick): зсув колонок несе prev.shifted; відкат мусить його повернути.
CASES.push(
  { name: "add-screen R від зайнятої клітинки (зсув b, end)", intent: { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null },
    check: (r) => assert.deepEqual(r.edit.prev.shifted.map((x) => x.node).sort(), ["b", "end"]) },
  { name: "add-decision R від зайнятої клітинки (зсув b, end)", intent: { ...D },
    check: (r) => assert.deepEqual(r.edit.prev.shifted.map((x) => x.node).sort(), ["b", "end"]) },
  { name: "add-state, другий стан у вузлі, що вже має стан s1", intent: { op: "add-state", flow: "f", node: "b", name: "Таймаут" },
    check: (r) => assert.deepEqual(F(r).nodes[2].states.map((x) => x.id), ["s1", "st-new"]) },
);

// Усі наміри з обома формами базового файла й додатковими фікстурами: [назва, модифікатор вхідного файла, намір].
const WITH_SHIFT = (r) => { const n = r.flows[0].nodes; n[2].pos = { col: 2, row: 0, hint: "keep" }; delete n[3].pos; };    // зсунутий вузол із невідомим ключем pos, інший — без pos
const ALL = [
  ...CASES.map((c) => [c.name, c.mod, c.intent]),
  ...CONTRACT,
  ["add-screen: зсув вузла з невідомим ключем pos і вузла без pos", WITH_SHIFT, { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }],
  ["add-screen B без зсуву", null, { op: "add-screen", flow: "f", from: A("a"), side: "B", pageId: "home", name: null }],
  ["add-screen T (краєвий зсув рядків)", null, { op: "add-screen", flow: "f", from: A("a"), side: "T", pageId: "home", name: null }],
  ["add-screen L від крайнього зліва", null, { op: "add-screen", flow: "f", from: A("start"), side: "L", pageId: "home", name: null }],
  ["add-screen від рішення (branch)", (r) => { r.flows[0].nodes.push({ id: "d1", kind: "decision", label: "?", pos: { col: 1, row: 2 } }); }, { op: "add-screen", flow: "f", from: A("d1"), side: "B", pageId: "home", name: null }],
  ["add-state на вузол без states", null, { op: "add-state", flow: "f", node: "a", name: "Помилка" }],
  ["add-edge без сторін-колізій", null, { op: "add-edge", flow: "f", from: A("end"), to: A("start"), fromSide: "L", toSide: "R" }],
  ["extract без path", (r) => { delete r.flows[0].path; }, { op: "extract", flow: "f", node: "a", title: "Вхід" }],
  ["extract вузла з кількома виходами й внутрішнім ребром до стану", (r) => { const f = r.flows[0]; f.edges.push({ from: "b", to: "a" }, { from: "b#s1", to: "a", el: "x" }); f.nodes[2].agent = { k: 1 }; },
    { op: "extract", flow: "f", node: "b", title: "Підрозділ" }],
  ["extract вузла зі станом і ребром усередині", (r) => { r.flows[0].edges.push({ from: "b", to: "b#s1", kind: "when", when: "x" }); }, { op: "extract", flow: "f", node: "b", title: "T" }],
  ["extract вузла з двома суміжними внутрішніми ребрами, за якими стороннє", (r) => { r.flows[0].edges.push({ from: "b", to: "b#s1", kind: "when", when: "x" }, { from: "b#s1", to: "b", el: "back" }, { from: "start", to: "end" }); },
    { op: "extract", flow: "f", node: "b", title: "T" }],
  ["redirect to: паралельне ребро з іншим el раніше в списку", (r) => { r.flows[0].edges.unshift({ from: "a", to: "end", el: "other" }); }, { op: "redirect", flow: "f", edge: AB, end: "to", to: A("end") }],
  ["extract вузла без pos", (r) => { delete r.flows[0].nodes[1].pos; }, { op: "extract", flow: "f", node: "a", title: "T" }],
  ["redirect to у стан", null, { op: "redirect", flow: "f", edge: AB, end: "to", to: A("b", "s1") }],
  ["redirect from без el/gesture у ребра", (r) => { delete r.flows[0].edges[1].el; }, { op: "redirect", flow: "f", edge: { ...AB, el: undefined }, end: "from", to: A("start") }],
  ["relabel kind when→back зберігає when", (r) => { r.flows[0].edges[1].kind = "when"; r.flows[0].edges[1].when = "стара"; }, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "back" }],
  ["relabel kind back→go", (r) => { r.flows[0].edges[1].kind = "back"; }, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "go" }],
  ["relabel when ребра", (r) => { r.flows[0].edges[1].kind = "when"; r.flows[0].edges[1].when = "стара"; }, { op: "relabel", flow: "f", target: { edge: AB }, field: "when", value: "нова" }],
  ["relabel when зняття", (r) => { r.flows[0].edges[1].kind = "when"; r.flows[0].edges[1].when = "стара"; }, { op: "relabel", flow: "f", target: { edge: AB }, field: "when", value: "" }],
  ["relabel підпис ребра: зняття", null, { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "" }],
  ["move-flow першим серед сестер", (r) => { r.flows.push({ id: "h", title: "H", parent: "f", nodes: [], edges: [] }); }, { op: "move-flow", flow: "h", parent: "f", after: null }],
  ["move-flow на корінь", null, { op: "move-flow", flow: "g", parent: null, after: "f" }],
  ["move-flow: батько без дітей", (r) => { r.flows.push({ id: "h", title: "H", nodes: [], edges: [] }); }, { op: "move-flow", flow: "g", parent: "h", after: null }],
  ["remove-flow", null, { op: "remove-flow", flow: "g" }],
  ["add-flow вкладений у вкладений", null, { op: "add-flow", parent: "g", title: "Нижче" }],
  ["anat-add: pages є, сторінки нема", null, { op: "anat-add", page: "signup", layer: "go", text: "T" }],
  ["anat-add: pages нема", (r) => { delete r.pages; }, { op: "anat-add", page: "home", layer: "go", text: "T" }],
  ["anat-add: anat уже список", (r) => { r.pages.home.anat = [{ layer: "input", text: "Q" }]; }, { op: "anat-add", page: "home", layer: "go", text: "T" }],
  ["anat-add: anat null", (r) => { r.pages.home.anat = null; }, { op: "anat-add", page: "home", layer: "go", text: "T" }],
  ["note без цілі", null, { op: "note", flow: "f", text: "загальне" }],
];
const LAYOUT_OPS = new Set(["edge-layout", "node-layout"]);

test("відкат: revertEdit(applyIntent(x)) структурно дорівнює вхідному — для КОЖНОГО випадку (інваріант, без винятків)", () => {
  let n = 0;
  for (const [name, mod, intent] of ALL) {
    const before = base(); if (mod) mod(before);
    const r = applyIntent(before, intent, ctx());
    assert.equal(r.ok, true, `${name}: ${JSON.stringify(r)}`);
    if (!r.edit) continue;                                           // розкладка: журналу немає; її зворотний намір перевіряє окремий тест
    const back = revertEdit(r.raw, r.edit, ctx());
    assert.equal(back.ok, true, name + " " + JSON.stringify(back));
    assert.equal(back.skipped, r.edit.kind === "note" ? true : undefined, name + ": це перший відкат, не пропуск (нотатка — завжди skipped: змісту не торкається)");
    assert.deepEqual(back.raw, before, `${name}: відкат повертає файл структурно (порядок масивів, невідомі поля, відсутні ключі)`);
    assert.deepEqual(r.raw === before, false, "вхід не мутовано і не повернуто як є");
    n += 1;
  }
  assert.ok(n >= 60, "фікстур достатньо: " + n);
});

test("відкат ідемпотентний: другий відкат — skipped, файл не змінюється", () => {
  for (const [name, mod, intent] of ALL) {
    const before = base(); if (mod) mod(before);
    const r = applyIntent(before, intent, ctx());
    if (!r.edit || r.edit.kind === "note") continue;
    const once = rv(r.raw, r.edit), twice = rv(once.raw, r.edit);
    assert.deepEqual([twice.ok, twice.skipped === true], [true, true], name + " " + JSON.stringify(twice));
    assert.equal(twice.note, undefined, name + ": повторний відкат — просто «вже в початковому стані», не «changed»");
    assert.deepEqual(twice.raw, once.raw, name);
  }
});

test("тотальність: кожен вид правок і кожен намір словника має відкат (або inverse для розкладки)", () => {
  assert.deepEqual([...REVERT_KINDS].sort(), [...KINDS].sort(), "кожен вид правки має гілку відкату");
  const seen = new Set(ALL.map(([, , i]) => i.op));
  for (const op of Object.keys(INTENTS)) assert.equal(seen.has(op) || LAYOUT_OPS.has(op), true, `для наміру ${op} нема фікстури відкату — додайте її до ALL`);
  // кожен намір, що дає запис, відкочується; намір, що дає лише розкладку, дає inverse, який повертає файл
  for (const [name, mod, intent] of ALL) {
    const before = base(); if (mod) mod(before);
    const r = applyIntent(before, intent, ctx());
    if (r.edit === null && LAYOUT_OPS.has(intent.op)) assert.deepEqual(applyIntent(r.raw, r.inverse, ctx()).raw, before, name + ": inverse");
    else assert.equal(REVERT_KINDS.includes(r.edit.kind), true, name);
  }
  for (const intent of [{ op: "node-layout", flow: "f", moves: [{ node: { id: "a", page: "welcome" }, from: { col: 1, row: 0 }, to: { col: 4, row: 4 } }] }, { op: "edge-layout", flow: "f", edge: AB, route: "straight", fromSide: "B", toSide: "T" }]) {
    const r = applyIntent(base(), intent, ctx());
    assert.deepEqual(applyIntent(r.raw, r.inverse, ctx()).raw, base(), intent.op);
  }
});

test("M1: явні null/\"\"/removing:false не відновлюються точно — ключ ВИДАЛЯЄТЬСЯ (прийнято: читач їх не розрізняє)", () => {
  const raw = base(); raw.flows[0].nodes[1].label = null;
  const r = applyIntent(raw, { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Вітання" }, ctx());
  const back = rv(r.raw, r.edit);
  assert.equal(Object.hasOwn(NODE(back.raw, "a"), "label"), false, "null → ключа нема");
  const e2 = base(); e2.flows[0].nodes[1].removing = false;
  const rr = applyIntent(e2, { op: "remove-node", flow: "f", node: "a" }, ctx());
  assert.equal(Object.hasOwn(NODE(rv(rr.raw, rr.edit).raw, "a"), "removing"), false);
  const st = base(); st.flows[0].nodes[1].states = [];
  const rs = applyIntent(st, { op: "add-state", flow: "f", node: "a", name: "S" }, ctx());
  assert.equal(Object.hasOwn(NODE(rv(rs.raw, rs.edit).raw, "a"), "states"), false, "порожній states, який був, не відновлюється");
});

test("extract: відкат повертає файл структурно (включно з path); змінений агентом підфлоу → blocked", () => {
  const before = base();
  const r = applyIntent(before, { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  assert.deepEqual(rv(r.raw, r.edit).raw, before);
  const edited = copy(r.raw); edited.flows.find((x) => x.id === "f-new").nodes.push({ id: "agentAdded", page: "home" });                     // агент дописав у підфлоу
  assert.deepEqual([rv(edited, r.edit).ok, rv(edited, r.edit).reason], [false, "blocked"]);
  const moved = copy(r.raw); moved.flows.find((x) => x.id === "f-new").nodes[1].pos = { col: 4, row: 4 }; moved.flows[0].nodes[1].pos = { col: 8, row: 8 };   // розкладка — не зміст
  assert.equal(rv(moved, r.edit).ok, true);
  assert.equal(rv(moved, r.edit).skipped, undefined);
  const stray = copy(r.raw); stray.flows[0].edges.push({ from: "s-new", to: "end" });                                                        // агент додав ребро з блока: стороннє, але блок змінився не сам
  assert.equal(rv(stray, r.edit).reason, "blocked", "ребро агента з блока: після відкату висіло б у повітрі (I2)");
  const rewired = copy(r.raw); rewired.flows[0].edges[0].to = "b";                                                                           // агент перепідвісив ребро start→блок
  assert.deepEqual([rv(rewired, r.edit).ok, rv(rewired, r.edit).reason], [false, "blocked"]);
  const pathChanged = copy(r.raw); pathChanged.flows[0].path = ["start", "s-new", "end"];
  assert.equal(rv(pathChanged, r.edit).reason, "blocked");
  const blockEdited = copy(r.raw); blockEdited.flows[0].nodes[1].draft = false;
  assert.equal(rv(blockEdited, r.edit).reason, "blocked");
  const child = copy(r.raw); child.flows.push({ id: "kid", parent: "f-new", nodes: [], edges: [] });
  assert.equal(rv(child, r.edit).reason, "blocked", "у підфлоу вже є дочірній флоу");
  const half = copy(r.raw); half.flows = half.flows.filter((x) => x.id !== "f-new");
  assert.equal(rv(half, r.edit).reason, "blocked", "підфлоу зникло, а блок лишився");
  assert.equal(rv(base(), r.edit).skipped, true, "цілі нема взагалі — пропуск");
  const noSub = applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "T" }, ctx());
  const tampered = copy(noSub.raw); tampered.flows[0].nodes.splice(1, 1);
  assert.equal(rv(tampered, noSub.edit).reason, "blocked", "блока нема, підфлоу є");
});

test("change-guard: значення змінилось після правки → changed, змісту не торкаємось", () => {
  const { r } = ap({ op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "Далі" });
  const edited = copy(r.raw); edited.flows[0].edges[1].label = "Агент перейменував";
  const back = rv(edited, r.edit);
  assert.deepEqual([back.ok, back.skipped, back.note], [true, true, "changed"]);
  assert.equal(back.raw.flows[0].edges[1].label, "Агент перейменував");
  assert.equal(rv(r.raw, r.edit).raw.flows[0].edges[1].label, "Go");
  assert.equal(rv(r.raw, r.edit).note, undefined);
  // вид ребра: інший вид / інша умова → changed
  const k = applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "when", when: "мережа" }, ctx());
  const kk = copy(k.raw); kk.flows[0].edges[1].kind = "back";
  assert.equal(rv(kk, k.edit).note, "changed");
  const kw = copy(k.raw); kw.flows[0].edges[1].when = "інша";
  assert.equal(rv(kw, k.edit).note, "changed");
  const gone = copy(r.raw); gone.flows[0].edges.splice(1, 1);
  assert.deepEqual([rv(gone, r.edit).ok, rv(gone, r.edit).skipped, rv(gone, r.edit).note], [true, true, undefined], "ребра нема — просто пропуск");
  // rename-flow і підпис флоу
  const rn = applyIntent(base(), { op: "rename-flow", flow: "f", title: "Нова" }, ctx());
  const rne = copy(rn.raw); rne.flows[0].title = "Чужа";
  assert.equal(rv(rne, rn.edit).note, "changed");
  assert.equal(rv(rn.raw, rn.edit).raw.flows[0].title, "F");
  const rl = applyIntent(base(), { op: "relabel", flow: "f", target: { flow: "g" }, field: "label", value: "Інша" }, ctx());
  assert.equal(rv(rl.raw, rl.edit).raw.flows[1].title, "G");
  assert.equal(rv(rl.raw, { ...rl.edit, target: { ...rl.edit.target, field: "label" } }).ok, true);
});

test("relabel: стан, вузол, зняття підпису; відкат пише prev, а не null; when лишається агентським, коли намір його не писав", () => {
  const st = applyIntent(base(), { op: "relabel", flow: "f", target: { node: "b", state: "s1" }, field: "label", value: "Зайнято" }, ctx());
  assert.deepEqual(rv(st.raw, st.edit).raw, base());
  const cleared = applyIntent(base(), { op: "relabel", flow: "f", target: { edge: AB }, field: "label", value: "" }, ctx());
  assert.equal(rv(cleared.raw, cleared.edit).raw.flows[0].edges[1].label, "Go", "знятий підпис повертається");
  const raw = base(); raw.flows[0].edges[1].kind = "when"; raw.flows[0].edges[1].when = "стара";
  const back = applyIntent(raw, { op: "relabel", flow: "f", target: { edge: AB }, field: "kind", value: "back" }, ctx());
  const agentWhen = copy(back.raw); agentWhen.flows[0].edges[1].when = "агентська";
  assert.equal(rv(agentWhen, back.edit).raw.flows[0].edges[1].when, "агентська", "намір when не писав — і відкат його не чіпає");
  assert.equal(rv(agentWhen, back.edit).raw.flows[0].edges[1].kind, "when");
  // дубль id вузла/стану, покручені цілі
  const dup = copy(st.raw); dup.flows[0].nodes.push({ id: "b", page: "signup" });
  assert.equal(rv(dup, st.edit).reason, "blocked");
  assert.equal(rv(base(), { ...st.edit, target: { node: "b", state: "s1", field: "colour", next: "x" } }).reason, "bad-intent");
});

test("redirect: відкат повертає кінець (і el/gesture для from); чужа зміна → changed; повернення, що дало б дубль → blocked", () => {
  const to = applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("end") }, ctx());
  assert.deepEqual(rv(to.raw, to.edit).raw, base());
  const agent = copy(to.raw); agent.flows[0].edges[1].to = "start";
  assert.deepEqual([rv(agent, to.edit).skipped, rv(agent, to.edit).note], [true, "changed"]);
  const dupTo = copy(to.raw); dupTo.flows[0].edges.push({ from: "a", to: "b", el: "go" });                         // агент уже створив a→b з тим самим el
  assert.equal(rv(dupTo, to.edit).reason, "blocked");
  const raw = base(); raw.flows[0].edges[1].gesture = "swipe";
  const from = applyIntent(raw, { op: "redirect", flow: "f", edge: AB, end: "from", to: A("start") }, ctx());
  assert.deepEqual(rv(from.raw, from.edit).raw, raw, "el і gesture повернулись");
  const withEl = copy(from.raw); withEl.flows[0].edges[1].el = "agent";                                           // для from `el` ігнорується (амендмент 8)
  assert.equal(rv(withEl, from.edit).skipped, undefined);
  assert.equal(rv(base(), { ...to.edit, target: { ...to.edit.target, end: "middle" } }).reason, "bad-intent");
});

test("move-flow: відкат повертає батька й позицію (за index, без нього — за after); чужий перенос → changed; цикл і зниклий батько → blocked", () => {
  const raw0 = () => ({ version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "b", nodes: [], edges: [] }, { id: "c", nodes: [], edges: [] }, { id: "k", parent: "a", nodes: [], edges: [] }] });
  const ord = (r) => r.flows.map((f) => f.id).join("");
  for (const [flow, parent, after] of [["c", null, "a"], ["c", null, null], ["k", null, "b"], ["c", "b", null], ["b", "a", "k"], ["k", "c", null]]) {
    const before = raw0();
    const r = applyIntent(before, { op: "move-flow", flow, parent, after }, ctx());
    assert.equal(r.ok, true, JSON.stringify([flow, parent, after, r]));
    assert.deepEqual(rv(r.raw, r.edit).raw, before, `${flow}→${parent}/${after}: ${ord(r.raw)} → ${ord(before)}`);
    const noIdx = copy(r.edit); delete noIdx.prev.index;
    assert.deepEqual(rv(r.raw, noIdx).raw.flows.map((f) => [f.id, f.parent ?? null]).sort().join(), before.flows.map((f) => [f.id, f.parent ?? null]).sort().join(), "без index — той самий склад і батьки");
    assert.equal(rv(rv(r.raw, r.edit).raw, r.edit).skipped, true);
  }
  const m = applyIntent(raw0(), { op: "move-flow", flow: "c", parent: "b", after: null }, ctx());
  const agent = copy(m.raw); agent.flows.find((f) => f.id === "c").parent = "a";
  assert.deepEqual([rv(agent, m.edit).skipped, rv(agent, m.edit).note], [true, "changed"]);
  const mk = applyIntent(raw0(), { op: "move-flow", flow: "k", parent: null, after: "b" }, ctx());
  const goneParent = copy(mk.raw); goneParent.flows = goneParent.flows.filter((f) => f.id !== "a");
  assert.equal(rv(goneParent, mk.edit).reason, "blocked", "старого батька нема");
  const cyc = copy(mk.raw); cyc.flows.find((f) => f.id === "a").parent = "k";                                   // агент підвісив a під k: повернення k під a зробило б цикл
  assert.equal(rv(cyc, mk.edit).reason, "blocked");
  assert.equal(rv(raw0(), mk.edit).skipped, true, "k уже під a, позиція та сама → пропуск");
});

test("add-flow: відкат прибирає флоу; дочірній флоу → has-children; цілі нема → skipped; надгробок містить флоу з індексом", () => {
  const { before, r } = ap({ op: "add-flow", parent: "g", title: "Нижче" });
  const back = rv(r.raw, r.edit);
  assert.deepEqual([back.raw, back.removed.flows.map((x) => [x.at, x.raw.id])], [before, [[2, "f-new"]]]);
  const kid = copy(r.raw); kid.flows.push({ id: "kid", parent: "f-new", nodes: [], edges: [] });
  assert.deepEqual([rv(kid, r.edit).ok, rv(kid, r.edit).reason], [false, "has-children"]);
  assert.equal(rv(before, r.edit).skipped, true);
  const twice = copy(r.raw); twice.flows.push(copy(twice.flows[2]));
  assert.equal(rv(twice, r.edit).reason, "blocked", "дубль id флоу — двозначність");
});

test("add-screen: відкат прибирає вузол і чернеткові ребра; недрафтове ребро до вузла → blocked; цілі вже нема → skipped", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx());
  const ok = rv(r.raw, r.edit);
  assert.deepEqual(ok.raw.flows[0].nodes.map((n) => n.id), ["start", "a", "b", "end"]);
  assert.equal(ok.raw.flows[0].edges.length, 3);
  const tangled = copy(r.raw); tangled.flows[0].edges.push({ from: "n-new", to: "end" });                          // агент привʼязав без draft
  assert.deepEqual([rv(tangled, r.edit).ok, rv(tangled, r.edit).reason], [false, "blocked"]);
  assert.equal(rv(base(), r.edit).skipped, true);
  const dupNode = copy(r.raw); dupNode.flows[0].nodes.push({ id: "n-new", page: "home" });
  assert.equal(rv(dupNode, r.edit).reason, "blocked", "дубль id вузла");
  const drafts = copy(r.raw); drafts.flows[0].edges.push({ from: "n-new", to: "end", draft: true });               // ще одне чернеткове ребро від власника
  assert.equal(rv(drafts, r.edit).ok, true);
  assert.equal(rv(drafts, r.edit).raw.flows[0].edges.length, 3, "усі чернеткові ребра вузла прибрано");
  assert.deepEqual(rv(drafts, r.edit).removed.edges.length, 2);
});

test("відкат add-screen повертає зсунуті вузли з prev.shifted; уже переміщений вузол пропускається з приміткою", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx());
  assert.deepEqual(rv(r.raw, r.edit).raw, base());
  const moved = copy(r.raw); moved.flows[0].nodes.find((n) => n.id === "b").pos = { col: 9, row: 9 };      // власник/агент вже перемістив b
  const back = rv(moved, r.edit);
  assert.equal(back.ok, true);
  assert.deepEqual(back.raw.flows[0].nodes.find((n) => n.id === "b").pos, { col: 9, row: 9 }, "переміщений вузол не чіпаємо");
  assert.deepEqual(back.raw.flows[0].nodes.find((n) => n.id === "end").pos, { col: 3, row: 0 }, "решта повернулась");
  assert.ok(back.notes.includes("shift-skipped:b"));
  assert.deepEqual(back.removed.shifted.map((x) => x.node), ["end"], "надгробок містить лише реально повернуте");
  const gone = copy(r.raw); gone.flows[0].nodes = gone.flows[0].nodes.filter((n) => n.id !== "end");
  assert.ok(rv(gone, r.edit).notes.includes("shift-skipped:end"), "зсунутого вузла вже нема");
});

test("add-edge / add-state: відкат прибирає створене; недрафтове — blocked; зникле — skipped; порожній states зникає", () => {
  const e = applyIntent(base(), { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" }, ctx());
  assert.deepEqual(rv(e.raw, e.edit).raw, base());
  const adopted = copy(e.raw); delete adopted.flows[0].edges.at(-1).draft;
  assert.equal(rv(adopted, e.edit).reason, "blocked");
  assert.equal(rv(base(), e.edit).skipped, true);
  const s = applyIntent(base(), { op: "add-state", flow: "f", node: "a", name: "Помилка" }, ctx());
  assert.equal(Object.hasOwn(NODE(rv(s.raw, s.edit).raw, "a"), "states"), false);
  const stray = copy(s.raw); stray.flows[0].edges.push({ from: "a#st-new", to: "end" });                          // ребро зі стану без draft
  assert.equal(rv(stray, s.edit).reason, "blocked");
  assert.equal(rv(base(), s.edit).skipped, true);
  const noNode = copy(s.raw); noNode.flows[0].nodes = noNode.flows[0].nodes.filter((n) => n.id !== "a");
  assert.equal(rv(noNode, s.edit).skipped, true);
});

test("remove-*: відкат знімає removing; позначки нема → skipped; ціль зникла → skipped", () => {
  for (const intent of [{ op: "remove-node", flow: "f", node: "a" }, { op: "remove-node", flow: "f", node: "b", state: "s1" }, { op: "remove-edge", flow: "f", edge: AB }, { op: "remove-flow", flow: "g" }]) {
    const r = applyIntent(base(), intent, ctx());
    assert.deepEqual(rv(r.raw, r.edit).raw, base(), intent.op);
    assert.equal(rv(base(), r.edit).skipped, true, intent.op + ": позначки нема");
  }
  const r = applyIntent(base(), { op: "remove-node", flow: "f", node: "a" }, ctx());
  const gone = copy(r.raw); gone.flows[0].nodes.splice(1, 1);
  assert.equal(rv(gone, r.edit).skipped, true);
});

test("anat: відкат add прибирає пункт і створене (pages/сторінка/ключ); remove знімає removing; чернетка, прийнята агентом → blocked", () => {
  const raw = base(); raw.pages.home.anat = [{ layer: "go", text: "Експорт" }];
  const rm = applyIntent(raw, { op: "anat-remove", page: "home", layer: "go", text: "Експорт" }, ctx());
  assert.deepEqual(rv(rm.raw, rm.edit).raw, raw);
  const add = applyIntent(base(), { op: "anat-add", page: "welcome", layer: "go", text: "T" }, ctx());
  assert.deepEqual(rv(add.raw, add.edit).raw, base(), "створена сторінка в pages прибрана");
  const adopted = copy(add.raw); delete adopted.pages.welcome.anat[0].draft;
  assert.equal(rv(adopted, add.edit).reason, "blocked");
  const other = copy(add.raw); other.pages.welcome.agentNote = "x";
  assert.deepEqual(rv(other, add.edit).raw.pages.welcome, { agentNote: "x" }, "сторінка з чужими ключами лишається");
  assert.equal(rv(base(), add.edit).skipped, true);
  const none = { version: 3, flows: base().flows };
  const created = applyIntent(none, { op: "anat-add", page: "home", layer: "go", text: "T" }, ctx());
  assert.deepEqual(rv(created.raw, created.edit).raw, none, "створений pages теж прибрано");
  const noPrev = { ...add.edit, prev: null };
  assert.equal(Object.hasOwn(rv(add.raw, noPrev).raw.pages.welcome ?? {}, "anat"), false, "старий запис без prev: порожній anat прибирається");
});

test("note: відкат змісту не торкається", () => {
  const { r } = ap({ op: "note", flow: "f", node: "a", text: "перевір" });
  const back = rv(r.raw, r.edit);
  assert.deepEqual([back.ok, back.skipped, back.raw], [true, true, base()]);
});

test("надгробок: reinstate(revertEdit(x).raw, removed) структурно дорівнює файлу до відкату — для всіх, що видаляють (add-flow/screen/decision/edge/state)", () => {
  let n = 0;
  for (const [name, mod, intent] of ALL) {
    const before = base(); if (mod) mod(before);
    const r = applyIntent(before, intent, ctx());
    if (!r.edit || !["add-flow", "add-screen", "add-decision", "add-edge", "add-state"].includes(r.edit.kind)) continue;
    const back = rv(r.raw, r.edit);
    assert.ok(back.removed, name + ": надгробок є");
    assert.deepEqual(reinstate(back.raw, back.removed), r.raw, name + ": reinstate повертає файл, як він був ПЕРЕД відкатом");
    assert.deepEqual(reinstate(reinstate(back.raw, back.removed), back.removed), r.raw, name + ": reinstate ідемпотентний");
    n += 1;
  }
  assert.ok(n >= 25, "перевірено: " + n);
  for (const junk of [null, undefined, 5, "x", [], { flow: 5 }, { flow: "f", nodes: "x", edges: [null], states: [{}], shifted: [5, { node: 1 }] }]) {
    assert.doesNotThrow(() => reinstate(base(), junk), JSON.stringify(junk));
    assert.deepEqual(reinstate(base(), junk), base(), JSON.stringify(junk));
  }
  assert.equal(reinstate(null, { flow: "f" }), null);
});

test("pruneOrphans (I-1): існувальні види з щезлою ціллю знімаються; значеннєві (relabel/rename-flow/move-flow/redirect) НІКОЛИ; working/done і приземлені лишаються", () => {
  const e = (id, status, from, el) => ({ id, status, kind: "add-edge", flow: "f", target: { edge: { from, to: "b", ...(el ? { el } : {}) } }, replies: [] });
  const out = pruneOrphans([e("fe_a", "new", "x"), e("fe_b", "working", "x"), e("fe_c", "new", "a", "go"), e("fe_d", "done", "x")], base());
  assert.deepEqual(out.map((x) => x.id), ["fe_b", "fe_c", "fe_d"]);
  const val = (id, kind, target, n) => ({ id, n, status: "new", kind, flow: "f", target, replies: [] });
  const values = [
    val("fe_r", "relabel", { edge: { from: "a", to: "b", el: "go" }, field: "label", next: "Чужий текст" }, 1),   // значення в файлі інше (агент перейменував)
    val("fe_n", "rename-flow", { flow: "f", next: "Інша назва" }, 2),
    val("fe_m", "move-flow", { flow: "f", parent: "g", after: null }, 3),
    val("fe_d2", "redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "end", state: null } }, 4),
    val("fe_rm", "remove-edge", { edge: { from: "a", to: "b", el: "go" } }, 5),                                    // removing не стоїть, ребро живе: ревʼю Т-Б5b — осирота
  ];
  assert.deepEqual(pruneOrphans(values, base()).map((x) => x.id), ["fe_r", "fe_n", "fe_m", "fe_d2"], "значеннєві (значення змінив агент) не знімаються; remove-* без позначки на живій цілі — знімається");
  // існувальні всіх видів: щезла ціль → знімаємо
  const gone = [val("a1", "add-flow", { flow: "zz" }), val("a2", "add-screen", { node: "zz" }), val("a3", "add-decision", { node: "zz" }), val("a4", "add-state", { node: "a", state: "zz" }),
    val("a5", "extract", { node: "a", flow: "zz", sub: "zz" }), val("a6", "anat", { page: "home", layer: "go", text: "нема" })];
  assert.deepEqual(pruneOrphans(gone, base()), [], "жоден не приземлений");
  assert.deepEqual(pruneOrphans(gone.map((x) => ({ ...x, status: "working" })), base()).length, 6, "working не чіпаємо");
  assert.equal(pruneOrphans(gone.map((x) => ({ ...x, replies: [{ id: "fr_1", author: "AI", text: "?", ts: "t", agent: true }] })), base()).length, 6, "new із відповіддю агента — не осирота");
});

test("pruneOrphans: нечитний raw (v1, null, побитий) НІКОЛИ нічого не видаляє; нетипові елементи й не-масив не кидають", () => {
  const edits = [{ id: "fe_a", n: 1, status: "new", kind: "add-screen", flow: "f", target: { node: "zz" }, replies: [] }, null, 5, { id: "fe_b" }];
  for (const raw of [null, undefined, 0, "x", [], {}, { flows: [] }, { version: 3 }, { version: 3, flows: null }, { version: 2, flows: [] }]) {
    const out = pruneOrphans(edits, raw);
    assert.equal(out.length, edits.length, JSON.stringify(raw));
    assert.notEqual(out, edits, "копія, не той самий масив");
  }
  assert.deepEqual(pruneOrphans(edits, base()), [null, 5, { id: "fe_b" }], "осироту знято, решта на місці (нетипові елементи не чіпаємо)");
  for (const bad of [null, undefined, 5, "x", {}]) assert.deepEqual(pruneOrphans(bad, base()), []);
});

test("тотальність (4c): applyIntent і revertEdit на покручених raw та edit не кидають — або ok, або {ok:false, reason}", () => {
  const raws = [null, undefined, 0, "x", [], {}, { version: 3 }, { version: 3, flows: null }, { version: 3, flows: [null, 5, { nodes: "x" }, { id: "f", nodes: [null, 7], edges: [1, { from: null }] }] },
    { version: 3, flows: [{ id: "f", nodes: [{ id: "a" }], edges: [] }], pages: 5 }, { version: 3, flows: [{ id: "f", nodes: [{ id: "a", states: 5 }], edges: {} }], pages: { home: 5 } },
    { version: 3, flows: [{ id: "f", nodes: [{ id: "a", states: [null] }, { id: "a" }], edges: [null] }, { id: "f" }], pages: { home: { anat: "x" } } }];
  for (const raw of raws) for (const [name, , intent] of ALL) {
    let r;
    assert.doesNotThrow(() => { r = applyIntent(raw, intent, ctx()); }, `${JSON.stringify(raw)} / ${name}`);
    assert.ok(r.ok === true || typeof r.reason === "string");
  }
  const edits = ALL.map(([, mod, intent]) => { const b = base(); if (mod) mod(b); return applyIntent(b, intent, ctx()).edit; }).filter(Boolean);
  for (const raw of raws) for (const edit of edits) {
    let r;
    assert.doesNotThrow(() => { r = revertEdit(raw, edit, ctx()); }, `${JSON.stringify(raw)} / ${edit.kind}`);
    assert.ok(r.ok === true || typeof r.reason === "string");
    assert.equal(r.ok === false && r.raw !== undefined, false, "відмова не несе файла");
  }
  const poison = [{}, { kind: "relabel" }, { kind: "extract", target: null, prev: 5 }, { kind: "add-screen", flow: "f", target: { node: null } }, null, 5, "x", [], { kind: "teleport", target: {} },
    ...KINDS.flatMap((kind) => [{ kind, flow: "f", target: {} }, { kind, flow: "f", target: { node: 5, edge: 5, flow: 5, page: 5, state: 5 }, prev: 5 }, { kind, flow: 5, target: { flow: "f", node: "a", edge: { from: "a", to: "b" }, end: "to", to: {}, page: "home", layer: "go", text: "x" }, prev: { shifted: 5, edges: 5, node: 5 } },
      { kind, flow: "f", target: { flow: "f", node: "a", state: "s1", edge: { from: "a", to: "b" }, end: "from", to: { node: "end" }, field: "label", next: "x", sub: "s", page: "home", layer: "go", text: "x" }, prev: { shifted: [5, { node: "b" }], edges: [5, { index: "x" }, { index: 0, before: 5 }], node: { id: "a" }, nodeIndex: "x", path: 5 } }])];
  for (const edit of poison) {
    let r;
    assert.doesNotThrow(() => { r = revertEdit(base(), edit, ctx()); }, JSON.stringify(edit));
    assert.ok(r.ok === true || typeof r.reason === "string");
    assert.doesNotThrow(() => revertEdit(base(), edit), "без ctx");
  }
  // геттер, що кидає, і Proxy у edit
  const evil = { get kind() { throw new Error("kind"); } };
  assert.deepEqual(revertEdit(base(), evil, ctx()), { ok: false, reason: "bad-intent" });
  assert.equal(revertEdit(base(), new Proxy({}, { get() { throw new Error("p"); }, has() { throw new Error("p"); }, ownKeys() { throw new Error("p"); } }), ctx()).ok, false);
  // не v1/no-flow
  assert.equal(revertEdit(null, edits[0], ctx()).reason, "v1");
  assert.equal(revertEdit({ version: 3, flows: null }, edits[0], ctx()).reason, "no-flow");
  assert.equal(revertEdit({ flows: [] }, edits[0], ctx()).reason, "v1");
});

test("відкат не мутує вхід і не повертає його ж", () => {
  for (const [name, mod, intent] of ALL) {
    const before = base(); if (mod) mod(before);
    const r = applyIntent(before, intent, ctx());
    if (!r.edit) continue;
    const snap = copy(r.raw);
    const back = rv(r.raw, r.edit);
    assert.deepEqual(r.raw, snap, name + ": вхід відкату не змінено");
    assert.notEqual(back.raw, r.raw, name);
  }
});

test("extract: сторонні зміни підфлоу (ребра, path) і відсутній батько → blocked, а не виняток", () => {
  const r = applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  const edge = copy(r.raw); edge.flows.find((x) => x.id === "f-new").edges.push({ from: "a", to: "start" });
  assert.equal(rv(edge, r.edit).reason, "blocked", "агент дописав ребро в підфлоу");
  const path = copy(r.raw); path.flows.find((x) => x.id === "f-new").path = ["start", "end"];
  assert.equal(rv(path, r.edit).reason, "blocked", "агент змінив path підфлоу");
  const lost = copy(r.raw); lost.flows = lost.flows.filter((x) => x.id !== "f");
  assert.deepEqual(rv(lost, r.edit), { ok: false, reason: "blocked" }, "батьківського флоу нема, підфлоу є");
});

test("reinstate: зсув не повторюється, якщо вузол уже не на `was`; move-flow: сестри, після якої стояв флоу, вже нема → blocked", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx());
  const back = rv(r.raw, r.edit);
  const moved = copy(back.raw); moved.flows[0].nodes.find((n) => n.id === "end").pos = { col: 7, row: 7 };
  assert.deepEqual(reinstate(moved, back.removed).flows[0].nodes.find((n) => n.id === "end").pos, { col: 7, row: 7 }, "чуже переміщення не перетираємо");
  const raw = { version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "b", nodes: [], edges: [] }, { id: "c", nodes: [], edges: [] }] };
  const m = applyIntent(raw, { op: "move-flow", flow: "c", parent: null, after: "a" }, ctx());
  const noSister = copy(m.raw); noSister.flows = noSister.flows.filter((f) => f.id !== "b");
  assert.equal(rv(noSister, m.edit).reason, "blocked");
});

/* ═══ Ревʼю Т-Б4c: відкат створення — лише недоторканий чернетковий елемент власника (C1) ═══ */
const unchanged = (raw, edit) => { const before = copy(raw), res = rv(raw, edit); assert.deepEqual(raw, before, "вхід не змінено"); return res; };

test("C1: add-screen / add-decision — агент зняв `draft` з вузла (або дописав page) → blocked, нічого не видалено", () => {
  for (const intent of [{ op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: null, name: "Новий" }, { op: "add-decision", flow: "f", cell: { col: 5, row: 5 } }]) {
    const r = applyIntent(base(), intent, ctx());
    const id = r.edit.target.node;
    assert.equal(rv(r.raw, r.edit).ok, true, "контроль: недоторканий вузол відкочується");
    const done = copy(r.raw); delete NODE(done, id).draft; NODE(done, id).agentContent = "built";
    for (const e of FLOW(done).edges) delete e.draft;                         // агент прийняв і ребра
    const back = unchanged(done, r.edit);
    assert.deepEqual([back.ok, back.reason], [false, "blocked"], intent.op);
    const falseDraft = copy(r.raw); NODE(falseDraft, id).draft = false;
    assert.equal(rv(falseDraft, r.edit).reason, "blocked", "draft: false — теж не чернетка");
  }
});

test("C1: add-state — агент зняв `draft` зі стану → blocked, стан і ребро цілі", () => {
  const r = applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "Err" }, ctx());
  assert.equal(rv(r.raw, r.edit).ok, true);
  const done = copy(r.raw); const st = NODE(done, "b").states.find((s) => s.id === "st-new"); st.page = "home"; delete st.draft;
  const back = unchanged(done, r.edit);
  assert.deepEqual([back.ok, back.reason], [false, "blocked"]);
});

test("C1: add-flow — агент зняв `draft`, додав вузол чи ребро → blocked; порожній чернетковий флоу відкочується", () => {
  const r = applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, ctx());
  assert.equal(rv(r.raw, r.edit).ok, true, "контроль");
  const mutations = [
    ["draft знято", (f) => { delete f.draft; }],
    ["draft: false", (f) => { f.draft = false; }],
    ["додано вузол", (f) => { f.nodes.push({ id: "z", page: "home" }); }],
    ["додано ребро", (f) => { f.edges.push({ from: "start", to: "end" }); }],
    ["чужий вузол замість start", (f) => { f.nodes[0] = { id: "start", kind: "screen", page: "home" }; }],
    ["третій вузол із id end", (f) => { f.nodes.push({ id: "end", kind: "end" }); }],
    ["edges нема, але вузлів більше", (f) => { delete f.edges; f.nodes.push({ id: "y" }); }],
  ];
  for (const [name, mut] of mutations) {
    const done = copy(r.raw); mut(FLOW(done, "f-new"));
    const back = unchanged(done, r.edit);
    assert.deepEqual([back.ok, back.reason], [false, "blocked"], name);
  }
  const moved = copy(r.raw); FLOW(moved, "f-new").nodes[0].pos = { col: 4, row: 4 };                       // розкладка — не зміст
  assert.equal(rv(moved, r.edit).ok, true, "зсув start/end не блокує");
});

test("C1: відкат extract / anat не має тієї ж сліпої плями (extract — блок і підфлоу вже звіряються; anat — draft)", () => {
  const r = applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "S" }, ctx());
  const done = copy(r.raw); delete NODE(done, "s-new").draft;
  assert.equal(unchanged(done, r.edit).reason, "blocked");
  const a = applyIntent(base(), { op: "anat-add", page: "home", layer: "go", text: "T" }, ctx());
  const acc = copy(a.raw); delete acc.pages.home.anat[acc.pages.home.anat.length - 1].draft;
  assert.equal(unchanged(acc, a.edit).reason, "blocked");
});

/* ═══ I1: сирота без цілі ═══ */
const mkRec = (r, n) => ({ id: "fe_" + n, n, status: "new", kind: r.edit.kind, flow: r.edit.flow, target: r.edit.target, text: r.edit.text, why: "", replies: [], by: "owner", at: "t", prev: r.edit.prev });

test("I1: relabel вузла, якого вже нема (відкат add-screen за Р9) — осирота, «Прибрати» знімає; add-screen теж знято", () => {
  const r1 = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: null, name: "Новий" }, ctx());
  const r2 = applyIntent(r1.raw, { op: "relabel", flow: "f", target: { node: "n-new" }, field: "label", value: "Інший" }, ctx());
  const e1 = mkRec(r1, 1), e2 = mkRec(r2, 2);
  const back = rv(r2.raw, r1.edit);
  assert.equal(back.ok, true);
  assert.deepEqual(pruneOrphans([e1, e2], back.raw).map((x) => x.id), [], "обидва осироти");
  assert.deepEqual(pruneOrphans([e1, { ...e2, status: "working" }], back.raw).map((x) => x.id), ["fe_2"], "working не чіпаємо");
  assert.deepEqual(pruneOrphans([e1, { ...e2, replies: [{ id: "fr_1", author: "AI", text: "?", ts: "t", agent: true }] }], back.raw).map((x) => x.id), ["fe_2"], "із відповіддю агента — не осирота");
});

test("I1: rename-flow / move-flow / redirect / relabel стану й ребра з щезлою ціллю знімаються; ціль є, значення інше — лишається (I-1)", () => {
  const f1 = applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, ctx());
  const f2 = applyIntent(f1.raw, { op: "rename-flow", flow: "f-new", title: "Y" }, ctx());
  const f3 = applyIntent(f2.raw, { op: "move-flow", flow: "f-new", parent: "f", after: null }, ctx());
  const bf = rv(f3.raw, f1.edit);
  assert.equal(bf.ok, true, JSON.stringify(bf));
  assert.deepEqual(pruneOrphans([mkRec(f1, 1), mkRec(f2, 2), mkRec(f3, 3)], bf.raw).map((x) => x.id), []);
  // ребро: relabel ребра, що зникло (відкат add-edge); redirect по ньому
  const e1 = applyIntent(base(), { op: "add-edge", flow: "f", from: A("b"), to: A("a"), fromSide: "T", toSide: "T" }, ctx());
  const e2 = applyIntent(e1.raw, { op: "relabel", flow: "f", target: { edge: { from: "b", to: "a" } }, field: "label", value: "Назад" }, ctx());
  const be = rv(e2.raw, e1.edit);
  assert.deepEqual(pruneOrphans([mkRec(e1, 1), mkRec(e2, 2)], be.raw).map((x) => x.id), []);
  // стан
  const s1 = applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "Err" }, ctx());
  const s2 = applyIntent(s1.raw, { op: "relabel", flow: "f", target: { node: "b", state: "st-new" }, field: "label", value: "Помилка" }, ctx());
  const bs = rv(s2.raw, s1.edit);
  assert.deepEqual(pruneOrphans([mkRec(s1, 1), mkRec(s2, 2)], bs.raw).map((x) => x.id), []);
  // цілі нема взагалі
  const gone = (kind, target) => ({ id: "fe_g", n: 9, status: "new", kind, flow: "f", target, replies: [] });
  assert.deepEqual(pruneOrphans([gone("move-flow", { flow: "zz", parent: "f", after: null }), gone("redirect", { edge: { from: "zz", to: "yy" }, end: "to", to: { node: "end", state: null } }),
    { ...gone("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "end", state: null } }), flow: "zz" }], base()), [], "ребра нема, а також флоу нема");
  // ціль є, значення в файлі інше → лишається
  const keep = [
    { ...gone("relabel", { edge: { from: "a", to: "b", el: "go" }, field: "label", next: "Чужий" }) },
    { ...gone("relabel", { node: "a", field: "label", next: "Чужий" }) },
    { ...gone("rename-flow", { flow: "f", next: "Інша" }) },
    { ...gone("move-flow", { flow: "f", parent: "g", after: null }) },
  ];
  keep.push({ ...gone("redirect", { edge: { from: "a", to: "b", el: "go" }, end: "to", to: { node: "start", state: null } }) });        // ребро є в початковому вигляді — агент ще не перепідключив
  assert.equal(pruneOrphans(keep, base()).length, 5);
  // недійсне посилання (без id флоу) не вважаємо щезлим
  assert.equal(pruneOrphans([{ id: "fe_x", n: 1, status: "new", kind: "relabel", flow: "", target: { node: "a", field: "label", next: "Z" }, replies: [] }], base()).length, 1);
});

/* ═══ I2: відкат extract не лишає висячих ребер і дублів id ═══ */
test("I2: extract — ребро агента до/з блока або вузол із id витягнутого в батька → blocked, файл без змін", () => {
  const r = applyIntent(base(), { op: "extract", flow: "f", node: "a", title: "Вхід" }, ctx());
  for (const [name, mut] of [
    ["ребро ДО блока", (x) => FLOW(x).edges.push({ from: "b", to: "s-new", label: "agent" })],
    ["ребро З блока", (x) => FLOW(x).edges.push({ from: "s-new", to: "end" })],
    ["ребро до стану блока", (x) => FLOW(x).edges.push({ from: "b", to: "s-new#x" })],
    ["дубль id витягнутого вузла в батька", (x) => FLOW(x).nodes.push({ id: "a", page: "home" })],
  ]) {
    const raw = copy(r.raw); mut(raw);
    const back = unchanged(raw, r.edit);
    assert.deepEqual([back.ok, back.reason], [false, "blocked"], name);
  }
  assert.equal(rv(r.raw, r.edit).ok, true, "контроль");
});

/* ═══ M1: reinstate не повертає ребра до зниклих вузлів ═══ */
test("M1: reinstate пропускає ребра надгробка, кінці яких зникли з флоу (вузол чи стан)", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: "home", name: null }, ctx());
  const back = rv(r.raw, r.edit);
  const agent = copy(back.raw); agent.flows[0].nodes = agent.flows[0].nodes.filter((n) => n.id !== "a"); agent.flows[0].edges = agent.flows[0].edges.filter((e) => e.from !== "a" && e.to !== "a");
  const ids = (x) => new Set(FLOW(x).nodes.map((n) => n.id));
  const ri = reinstate(agent, back.removed);
  assert.deepEqual(FLOW(ri).edges.filter((e) => !ids(ri).has(e.from) || !ids(ri).has(e.to)), [], "висячих ребер нема");
  assert.ok(FLOW(ri).nodes.some((n) => n.id === "n-new"), "сам вузол повернуто");
  // стан: агент видалив стан, ребро-тільки до стану
  const s = applyIntent(base(), { op: "add-state", flow: "f", node: "b", name: "Err" }, ctx());
  const bs = rv(s.raw, s.edit);
  const noNode = copy(bs.raw); noNode.flows[0].nodes = noNode.flows[0].nodes.filter((n) => n.id !== "b");
  const rs = reinstate(noNode, bs.removed);
  assert.equal(FLOW(rs).edges.some((e) => e.to === "b#st-new"), false, "ребро до стану зниклого вузла не повертається");
  // ребро-надгробок із кінцем у стані, який агент прибрав: вузол є, стану нема → не повертаємо
  const fromState = applyIntent(base(), { op: "add-screen", flow: "f", from: A("b", "s1"), side: "R", pageId: "home", name: null }, ctx());
  const bf = rv(fromState.raw, fromState.edit);
  assert.ok(bf.removed.edges.some((e) => e.raw.from === "b#s1"));
  const noState = copy(bf.raw); delete NODE(noState, "b").states;
  const rf = reinstate(noState, bf.removed);
  assert.equal(FLOW(rf).edges.some((e) => e.from === "b#s1" && e.to === "n-new"), false, "ребро зі зниклого стану не повертається");
  assert.ok(NODE(rf, "n-new"), "вузол повернуто");
});

/* ═══ M2: pruneOrphans не кидає ═══ */
test("M2: pruneOrphans на Proxy / геттерах не кидає: повертає копію журналу; не масив → []", () => {
  const boom = new Proxy({}, { get() { throw new Error("boom"); }, has() { throw new Error("boom"); }, ownKeys() { throw new Error("boom"); } });
  const getter = { get kind() { throw new Error("g"); } };
  const edits = [boom, getter, { id: "fe_a", n: 1, status: "new", kind: "add-screen", flow: "f", target: { node: "zz" }, replies: [] }];
  let out;
  assert.doesNotThrow(() => { out = pruneOrphans(edits, base()); });
  assert.equal(Array.isArray(out), true);
  assert.notEqual(out, edits);
  assert.ok(out.includes(boom), "запис, на якому впала перевірка, не знімаємо");
  assert.ok(out.includes(getter));
  const proxyList = new Proxy([], { get() { throw new Error("x"); } });
  assert.doesNotThrow(() => pruneOrphans(proxyList, base()));
  assert.deepEqual(pruneOrphans({ length: 3 }, base()), []);
  assert.deepEqual(pruneOrphans(null, base()), []);
});

/* ═══ M3: edit, який віддає applyIntent, — той самий, що прийме newEdit ═══ */
test("M3: applyIntent перевіряє edit як newEdit: одинокий сурогат із файла → bad-intent; flow > 200 → too-large; text/target/prev у межах", () => {
  const lone = base(); lone.flows[0].nodes[1].label = "\uD800bad";
  assert.equal(applyIntent(lone, { op: "remove-node", flow: "f", node: "a" }, ctx({ t: (k, ...a) => k + a.join("|") })).reason, "bad-intent");
  const lone2 = base(); lone2.flows[0].edges[2].label = "\uDC00";
  assert.equal(applyIntent(lone2, { op: "relabel", flow: "f", target: { edge: { from: "b", to: "end" } }, field: "label", value: "New" }, ctx()).reason, "bad-intent", "у prev");
  const big = base(); big.flows[0].id = "F".repeat(250);
  assert.equal(applyIntent(big, { op: "remove-node", flow: "F".repeat(250), node: "a" }, ctx()).reason, "too-large");
  const ok = base(); ok.flows[0].id = "F".repeat(200);
  const good = applyIntent(ok, { op: "remove-node", flow: "F".repeat(200), node: "a" }, ctx());
  assert.equal(good.ok, true, "рівно 200 — межа включно");
  assert.doesNotThrow(() => newEdit({ id: "fe_1", n: 1, kind: good.edit.kind, flow: good.edit.flow, target: good.edit.target, text: good.edit.text, prev: good.edit.prev, now: "t" }));
  // довга підпис із файла: text обрізається, а не відмовляє
  const long = base(); long.flows[0].nodes[1].label = "x".repeat(3000);
  const lr = applyIntent(long, { op: "remove-node", flow: "f", node: "a" }, ctx({ t: (k, ...a) => a.join("|") }));
  assert.equal(lr.ok, true);
  assert.ok(lr.edit.text.length <= 2000);
  // дочірній батько довший за 200 → add-flow також too-large
  const par = base(); par.flows[0].id = "P".repeat(250);
  assert.equal(applyIntent(par, { op: "add-flow", parent: "P".repeat(250), title: "X" }, ctx()).reason, "too-large");
});

/* ═══ Відкрита нота А: redirect на те саме місце ═══ */
test("redirect на те саме місце → no-change (не bad-intent)", () => {
  for (const end of ["to", "from"]) {
    const to = end === "to" ? A("b") : A("a");
    const r = applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end, to }, ctx());
    assert.deepEqual([r.ok, r.reason], [false, "no-change"], end);
  }
  assert.equal(applyIntent(base(), { op: "redirect", flow: "f", edge: AB, end: "to", to: A("a") }, ctx()).reason, "bad-intent", "само-посилання — як було");
});

/* ═══ M4: belongs() — префікс id ═══ */
test("M4: відкат add-screen для n1 не блокується недрафтовим ребром вузла n10 (префікс id не збігається); n1#стан — належить n1", () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [{ id: "start", kind: "start" }, { id: "n1", page: "welcome", draft: true }, { id: "n10", page: "signup" }, { id: "end", kind: "end" }],
    edges: [{ from: "start", to: "n1", draft: true }, { from: "n1", to: "n10", draft: true }, { from: "n10", to: "end" }] }] };
  const edit = { kind: "add-screen", flow: "f", target: { node: "n1" }, prev: null };
  const back = rv(raw, edit);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.deepEqual(back.raw.flows[0].edges, [{ from: "n10", to: "end" }]);
  const withState = copy(raw); withState.flows[0].edges.push({ from: "n1#s", to: "end" });                       // недрафтове ребро зі стану n1 — блокує
  assert.equal(rv(withState, edit).reason, "blocked");
});

/* ═══ Повторне ревʼю Т-Б4c: pruneOrphans(redirect), isPristineFlow, межі editProblem, стани вузла, note ═══ */
const REDIR = { op: "redirect", flow: "f", edge: { from: "a", to: "b", el: "go" }, end: "to", to: A("end") };
test("R1: pruneOrphans(redirect): флоу з дублем id → лишається; флоу нема → знято; ребра нема → знято; ребро в початковому вигляді → лишається", () => {
  const r = applyIntent(base(), REDIR, ctx());
  assert.equal(r.ok, true, JSON.stringify(r));
  const rec = mkRec(r, 1);
  const prune = (mut, src = r.raw) => { const raw = copy(src); mut(raw); return pruneOrphans([rec], raw).length; };
  assert.equal(prune(() => {}), 1, "контроль: приземлилось — лишається");
  assert.equal(prune((raw) => { raw.flows.push({ id: "f" }); raw.flows[0].edges = []; }), 1, "дубль id флоу — двозначність, не «цілі нема»");
  assert.equal(prune((raw) => { raw.flows = raw.flows.filter((x) => x.id !== "f"); }), 0, "флоу нема");
  assert.equal(prune((raw) => { raw.flows[0].edges = raw.flows[0].edges.filter((e) => e.from !== "a"); }), 0, "ребра нема");
  assert.equal(prune(() => {}, base()), 1, "ребро ще в початковому вигляді (агент не перепідключав) — лишається");
});

test("R2: isPristineFlow: зайвий ключ у start/end або draft на вузлі → відкат add-flow blocked; контроль — чистий флоу відкочується", () => {
  const r = applyIntent(base(), { op: "add-flow", parent: null, title: "X" }, ctx());
  const nodeOf = (raw, id) => FLOW(raw, "f-new").nodes.find((n) => n.id === id);
  assert.equal(rv(r.raw, r.edit).ok, true, "контроль");
  const cases = [
    ["start із зайвим ключем", (raw) => { nodeOf(raw, "start").label = "Агент"; }],
    ["end із зайвим ключем", (raw) => { nodeOf(raw, "end").agentField = 1; }],
    ["start із draft: true", (raw) => { nodeOf(raw, "start").draft = true; }],
    ["end із draft: false", (raw) => { nodeOf(raw, "end").draft = false; }],
  ];
  for (const [name, mut] of cases) {
    const done = copy(r.raw); mut(done);
    const back = unchanged(done, r.edit);
    assert.deepEqual([back.ok, back.reason], [false, "blocked"], name);
  }
});

test("R3: межі editProblem рівно: flow 200/201, target 4096/4097 байт, prev 65536/65537 байт", () => {
  const withFlow = (k) => { const raw = base(); raw.flows[0].id = "F".repeat(k); return applyIntent(raw, { op: "remove-node", flow: "F".repeat(k), node: "a" }, ctx()); };
  assert.deepEqual([withFlow(200).ok, withFlow(201).reason], [true, "too-large"]);
  const withNode = (k) => { const raw = base(); raw.flows[0].nodes[1].id = "n".repeat(k); raw.flows[0].edges = []; return applyIntent(raw, { op: "remove-node", flow: "f", node: "n".repeat(k) }, ctx()); };
  const t = withNode(4085);
  assert.equal(t.ok, true, "target 4096 байт");
  assert.equal(new TextEncoder().encode(JSON.stringify(t.edit.target)).length, 4096);
  assert.equal(withNode(4086).reason, "too-large", "target 4097 байт");
  const withLabel = (k) => { const raw = base(); raw.flows[0].nodes[1].label = "x".repeat(k); return applyIntent(raw, { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "N" }, ctx()); };
  const p = withLabel(65524);
  assert.equal(p.ok, true, "prev 65536 байт");
  assert.equal(new TextEncoder().encode(JSON.stringify(p.edit.prev)).length, 65536);
  assert.equal(withLabel(65525).reason, "too-large", "prev 65537 байт");
});

test("R4: відкат add-screen: стани вузла, не всі draft:true → blocked (агент прийняв вузол зі станами); усі draft → відкочується", () => {
  const r = applyIntent(base(), { op: "add-screen", flow: "f", from: A("a"), side: "R", pageId: null, name: "Новий" }, ctx());
  const id = r.edit.target.node;
  const withStates = (states) => { const raw = copy(r.raw); NODE(raw, id).states = states; return raw; };
  assert.equal(rv(withStates([{ id: "s1", draft: true }]), r.edit).ok, true, "усі стани — чернетки власника");
  for (const states of [[{ id: "s1", page: "home" }], [{ id: "s1", draft: true }, { id: "s2", draft: false }], [{ id: "s1", draft: true }, "x"]]) {
    const back = unchanged(withStates(states), r.edit);
    assert.deepEqual([back.ok, back.reason], [false, "blocked"], JSON.stringify(states));
  }
});

test("R5: відкат note — завжди skipped (змісту нема що відкочувати), файл той самий; повторний відкат теж skipped", () => {
  const { r } = ap({ op: "note", flow: "f", node: "a", text: "перевір" });
  const once = rv(r.raw, r.edit), twice = rv(once.raw, r.edit);
  assert.deepEqual([once.ok, once.skipped, once.raw], [true, true, r.raw]);
  assert.deepEqual([twice.ok, twice.skipped, twice.note], [true, true, undefined]);
});

test("ревʼю Т-Б5b: isOrphan/orphansOf — ОДИН предикат; remove-* без позначки на живій цілі — осирота; на зниклій/позначеній/недійсній — ні; значеннєві зі зміненим значенням — ні (isOverridden)", () => {
  const rec = (id, kind, target, o = {}) => ({ id, n: 1, status: "new", kind, flow: "f", target, replies: [], ...o });
  const raw = base();
  raw.flows[0].nodes[1].removing = true;                       // a — позначений
  raw.flows[0].edges[2].removing = true;                       // b→end — позначене
  const cases = [
    ["remove-node живий без позначки (end)", rec("r1", "remove-node", { node: "end" }), true],
    ["remove-node з позначкою (a)", rec("r2", "remove-node", { node: "a" }), false],
    ["remove-node вузла нема", rec("r3", "remove-node", { node: "zz" }), false],
    ["remove-node стан живий без позначки", rec("r4", "remove-node", { node: "b", state: "s1" }), true],
    ["remove-node стану нема", rec("r5", "remove-node", { node: "b", state: "zz" }), false],
    ["remove-node без flow — недійсне посилання", rec("r6", "remove-node", { node: "end" }, { flow: "" }), false],
    ["remove-edge живе без позначки", rec("r7", "remove-edge", { edge: { from: "a", to: "b", el: "go" } }), true],
    ["remove-edge з позначкою", rec("r8", "remove-edge", { edge: { from: "b", to: "end" } }), false],
    ["remove-edge: el інший — ребра нема", rec("r9", "remove-edge", { edge: { from: "a", to: "b", el: "other" } }), false],
    ["remove-edge недійсне посилання", rec("r10", "remove-edge", { edge: { from: "a" } }), false],
    ["remove-flow живий без позначки", rec("r11", "remove-flow", { flow: "g" }), true],
    ["remove-flow флоу нема", rec("r12", "remove-flow", { flow: "zz" }), false],
    ["remove-flow взятий (working) — не осирота", rec("r13", "remove-flow", { flow: "g" }, { status: "working" }), false],
    ["remove-node із відповіддю агента — не осирота", rec("r14", "remove-node", { node: "end" }, { replies: [{ id: "fr_1", author: "AI", text: "?", ts: "t", agent: true }] }), false],
    ["add-edge без цілі", rec("r15", "add-edge", { edge: { from: "x", to: "y" } }), true],
    ["note — ніколи", rec("r16", "note", { flow: "f" }), false],
    ["relabel: ціль є, значення інше", rec("r17", "relabel", { edge: { from: "a", to: "b", el: "go" }, field: "label", next: "Чужий" }), false],
    ["relabel: цілі нема", rec("r18", "relabel", { edge: { from: "q", to: "w" }, field: "label", next: "X" }), true],
  ];
  const list = cases.map((c) => c[1]);
  for (const [name, e, expect] of cases) assert.equal(isOrphan(e, raw, list), expect, name);
  assert.deepEqual(orphansOf(list, raw).map((e) => e.id), cases.filter((c) => c[2]).map((c) => c[1].id), "orphansOf = фільтр предиката");
  assert.deepEqual(pruneOrphans(list, raw).map((e) => e.id), list.filter((e) => !orphansOf(list, raw).includes(e)).map((e) => e.id), "pruneOrphans = доповнення orphansOf");
  assert.deepEqual([isOrphan(null, raw, []), isOrphan(rec("x", "add-edge", { edge: { from: "x", to: "y" } }), null, []), orphansOf(null, raw), orphansOf(list, { flows: [] })], [false, false, [], []], "не кидає; не v3 — нічого");
  // isOverridden: значеннєвий, не приземлений, ціль жива, не взятий
  assert.equal(isOverridden(cases[16][1], raw, list), true);
  assert.equal(isOverridden(cases[17][1], raw, list), false, "цілі нема — це осирота");
  assert.equal(isOverridden(rec("o1", "relabel", { edge: { from: "a", to: "b", el: "go" }, field: "label", next: "Go" }), raw, list), false, "приземлений");
  assert.equal(isOverridden({ ...cases[16][1], status: "working" }, raw, list), false, "взятий");
  assert.equal(isOverridden(cases[0][1], raw, list), false, "remove-* — не значеннєвий");
  assert.equal(isOverridden(cases[9][1], raw, list), false, "remove-edge з недійсним посиланням — не осирота й не «перекрито»");
  assert.equal(isOverridden(rec("u1", "teleport", { x: 1 }), raw, list), false, "невідомий вид — ні");
});

/* ═══ Т-Б21e (крок 1, D8): add-screen з вільним розміщенням — `cell` без `from` ═══ */
const FREE = { op: "add-screen", flow: "f", pageId: "home", name: null, cell: { col: 7, row: 4 } };
const nodeNew = (r) => r.raw.flows[0].nodes.find((n) => n.id === "n-new");

test("add-screen без from: словник (req/opt) і вузол-чернетка в cell без ребра", () => {
  assert.deepEqual(INTENTS["add-screen"], { req: ["flow", "pageId", "name"], opt: ["from", "side", "state", "cell"] });
  const before = base();
  const r = applyIntent(before, FREE, ctx());
  assert.equal(r.ok, true, r.reason);
  const f = r.raw.flows[0];
  assert.equal(f.nodes.length, before.flows[0].nodes.length + 1, "рівно один новий вузол");
  assert.deepEqual(nodeNew(r), { id: "n-new", page: "home", pos: { col: 7, row: 4 }, draft: true });
  assert.deepEqual(f.edges, before.flows[0].edges, "ребер не додано");
  assert.deepEqual([r.edit.kind, r.edit.target, r.edit.prev], ["add-screen", { node: "n-new", page: "home", name: null }, { shifted: [] }]);
  assert.deepEqual(r.focus, { type: "node", id: "n-new" });
  const named = applyIntent(base(), { ...FREE, pageId: null, name: "Чек" }, ctx());
  assert.deepEqual(nodeNew(named), { id: "n-new", label: "Чек", pos: { col: 7, row: 4 }, draft: true });
  assert.equal(named.raw.flows[0].edges.length, 3);
});

test("add-screen без from: зайнята клітинка → перша вільна цієї колонки, без розсуву", () => {
  const r = applyIntent(base(), { ...FREE, cell: { col: 3, row: 0 } }, ctx());          // (3,0) — Фініш
  assert.deepEqual([nodeNew(r).pos, r.edit.prev.shifted, posOf(r.raw).end], [{ col: 3, row: 1 }, [], [3, 0]]);
});

test("add-screen: from і side — разом або жодного; без from обовʼязкова cell (bad-intent «cell»); cell — цілі 0..10000", () => {
  const bad = (o) => applyIntent(base(), { ...FREE, ...o }, ctx());
  const noCell = { ...FREE }; delete noCell.cell;
  const r0 = applyIntent(base(), noCell, ctx());
  assert.deepEqual([r0.ok, r0.reason, r0.message], [false, "bad-intent", "cell"], "без from і без cell");
  assert.deepEqual([bad({ from: A("a") }).reason, bad({ from: A("a") }).message], ["bad-intent", "side"], "from без side");
  assert.deepEqual([bad({ side: "R" }).reason, bad({ side: "R" }).message], ["bad-intent", "from"], "side без from");
  assert.equal(bad({ from: A("a"), side: "R" }).ok, true, "from+side+cell — як раніше");
  assert.equal(applyIntent(base(), { ...noCell, from: A("a"), side: "R" }, ctx()).ok, true, "from+side без cell — як раніше");
  for (const cell of [{ col: -1, row: 0 }, { col: 10001, row: 0 }, { col: 1.5, row: 0 }, { col: 0, row: "1" }, null, {}]) assert.equal(bad({ cell }).message, "cell", JSON.stringify(cell));
  assert.equal(bad({ cell: { col: 10000, row: 10000 } }).ok, true);
  assert.equal(bad({ cell: { col: 0, row: 0 } }).ok, true);
  assert.equal(bad({ from: A("a"), side: "R", cell: { col: -1, row: 0 } }).message, "cell");
  assert.equal(bad({ side: "X", from: A("a") }).message, "side");
  assert.equal(bad({ from: "a", side: "R" }).message, "from");
});

test("add-screen без from: життєвий цикл запису — newEdit, landed, відкат лише чернеткового вузла, осирота", () => {
  const r = applyIntent(base(), FREE, ctx());
  const e = newEdit({ ...r.edit, id: "fe_aaaaaa", n: 1, by: "owner", now: "2026-11-27T10:00:00Z" });
  assert.equal(landed(r.raw, e, [e]), true, "вузол є → приземлилось");
  assert.equal(landed(base(), e, [e]), false);
  assert.equal(isOrphan(e, r.raw, [e]), false);
  assert.equal(isOrphan(e, base(), [e]), true, "вузла нема — осирота");
  const rv = revertEdit(r.raw, e, ctx());
  assert.equal(rv.ok, true);
  assert.deepEqual(rv.raw, base(), "відкат прибирає лише вузол-чернетку; решта файла побайтово та сама");
  assert.deepEqual(rv.removed?.edges ?? [], [], "ребер для відновлення нема");
  const accepted = copy(r.raw); delete nodeNew({ raw: accepted }).draft;                // агент прийняв вузол (зняв draft)
  assert.equal(revertEdit(accepted, e, ctx()).reason, "blocked", "недрафтовий вузол не видаляється");
  const withEdge = copy(r.raw); withEdge.flows[0].edges.push({ from: "a", to: "n-new" });   // агент привʼязав вузол недрафтовим ребром
  assert.equal(revertEdit(withEdge, e, ctx()).reason, "blocked", "чуже ребро блокує відкат");
  const back = reinstate(rv.raw, rv.removed);
  assert.deepEqual(back.raw ?? back, r.raw, "надгробок повертає вузол");
});

test("Т-Б21b: relabel Старту/Фінішу пише `label` (не `title`); порожнє — bad-intent; remove-node лишається відмовою «protected»", () => {
  for (const [id, idx] of [["start", 0], ["end", 3]]) {
    const r = applyIntent(base(), { op: "relabel", flow: "f", target: { node: id }, field: "label", value: "Вхід" }, ctx());
    assert.ok(r.edit, `${id}: relabel дозволено`);
    assert.equal(r.raw.flows[0].nodes[idx].label, "Вхід", `${id}: назва лежить у label`);
    assert.equal(Object.hasOwn(r.raw.flows[0].nodes[idx], "title"), false, `${id}: title не з'являється`);
    assert.equal(r.edit.target.node, id);
    const empty = applyIntent(base(), { op: "relabel", flow: "f", target: { node: id }, field: "label", value: "" }, ctx());
    assert.equal(empty.reason, "bad-intent", `${id}: порожня назва не пишеться`);
    assert.equal(empty.message, "value");
    const rm = applyIntent(base(), { op: "remove-node", flow: "f", node: id }, ctx());
    assert.equal(rm.reason, "bad-intent"); assert.equal(rm.message, "protected", `${id}: прибрати не можна`);
  }
});
