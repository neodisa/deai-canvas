import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { readFlows, LOOSE_ID } from "../app/flow-model.js";
import { t, setLang } from "../app/i18n.js";
import {
  flowTree, treeRows, layerRows, flowCrumbs, flowChecks, rowHTML, layerHTML, crumbsHTML,
  menuItems, menuHTML, layerRenamable, topMove,
  dropZone, isInside, canDrop, planMove, isNoopMove, dropPlan,
} from "../app/flow-tree.js";
import { icoInline, KIND_ICON } from "../app/icons.js";

const parsed = readFlows({ version: 3, flows: [
  { id: "a", title: "A", nodes: [{ id: "s", kind: "start" }], edges: [] },
  { id: "b", title: "B", parent: "a", nodes: [], edges: [] },
  { id: "c", title: "C", parent: "b", nodes: [], edges: [] },
  { id: "d", title: "D", nodes: [], edges: [] }] }, []);

test("дерево будь-якої глибини, порядок — як у файлі", () => {
  const rows = treeRows(flowTree(parsed), new Set());
  assert.deepEqual(rows.map((r) => `${r.depth}:${r.id}`), ["0:a", "1:b", "2:c", "0:d"]);
});

test("згорнутий вузол ховає всіх нащадків", () => {
  assert.deepEqual(treeRows(flowTree(parsed), new Set(["a"])).map((r) => r.id), ["a", "d"]);
});

test("рядок дерева: hasKids, open, steps (кількість вузлів)", () => {
  const rows = treeRows(flowTree(parsed), new Set(["b"]));
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.a.hasKids, true);
  assert.equal(by.a.open, true);
  assert.equal(by.a.steps, 1);
  assert.equal(by.b.open, false);
  assert.equal(by.d.hasKids, false);
  assert.equal(by.c, undefined, "нащадок згорнутого b схований");
});

const P = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" },
  { id: "n", page: "x", states: [{ id: "e", state: { e: "1" }, label: "Err" }] }, { id: "z", kind: "end" }],
  edges: [{ from: "s", to: "n" }, { from: "n", to: "z" }], path: ["s", "n", "z"] }] }, [{ id: "x", name: "X" }]);

test("шари: вузли шляху мають номер кроку, стани вкладені", () => {
  assert.deepEqual(layerRows(P.flows[0]).map((r) => `${r.depth}:${r.ref}:${r.step ?? "-"}`),
    ["0:s:1", "0:n:2", "1:n#e:-", "0:z:3"]);
});

test("шари: вузол поза шляхом без номера; нумерація шляху не зсувається", () => {
  const p = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" },
    { id: "side", page: "x" }, { id: "n", page: "y" }, { id: "z", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "z" }], path: ["s", "n", "z"] }] },
  [{ id: "x", name: "X" }, { id: "y", name: "Y" }]);
  const rows = layerRows(p.flows[0]);
  const step = Object.fromEntries(rows.map((r) => [r.ref, r.step]));
  assert.deepEqual(step, { s: 1, n: 2, z: 3, side: null });
});

test("шари: згорнутий вузол ховає свої стани", () => {
  const rows = layerRows(P.flows[0], new Set(["n"]));
  assert.deepEqual(rows.map((r) => r.ref), ["s", "n", "z"]);
  assert.equal(rows.find((r) => r.ref === "n").open, false);
  assert.equal(rows.find((r) => r.ref === "n").hasKids, true);
});

test("шари: тип і підпис рядків", () => {
  const rows = layerRows(P.flows[0]);
  assert.deepEqual(rows.map((r) => `${r.kind}:${r.label}`), ["start:Старт", "screen:X", "state:Err", "end:Фініш"]);
});

test("крихти: від кореня до флоу; невідомий — порожньо", () => {
  assert.deepEqual(flowCrumbs(parsed, "c").map((x) => x.title), ["A", "B", "C"]);
  assert.deepEqual(flowCrumbs(parsed, "d").map((x) => x.id), ["d"]);
  assert.deepEqual(flowCrumbs(parsed, "zzz"), []);
});

test("flowChecks: перевірки рівня флоу (ref null) окремо від перевірок вузлів; чужий флоу не мішає", () => {
  const checks = [{ code: "no-end", flow: "a", ref: null, text: "нема Фініша" },
    { code: "dead-end", flow: "a", ref: "n", text: "глухий кут" },
    { code: "dead-end", flow: "a", ref: "n#e", text: "стан" },
    { code: "no-start", flow: "b", ref: null, text: "чуже" }];
  const r = flowChecks(checks, "a");
  assert.deepEqual(r.flowLevel.map((c) => c.code), ["no-end"]);
  assert.deepEqual([...r.byRef.keys()].sort(), ["n", "n#e"]);
});

test("flowChecks: кілька перевірок на один ref збираються разом", () => {
  const r = flowChecks([{ code: "x", flow: "a", ref: "n", text: "1" }, { code: "y", flow: "a", ref: "n", text: "2" }], "a");
  assert.deepEqual(r.byRef.get("n").map((c) => c.code), ["x", "y"]);
});

test("порожні входи: нема флоу, нема перевірок", () => {
  const empty = readFlows({ version: 3, flows: [] }, []);
  assert.deepEqual(flowTree(empty), []);
  assert.deepEqual(treeRows([], new Set()), []);
  assert.deepEqual(flowCrumbs(empty, "a"), []);
  const r = flowChecks([], "a");
  assert.deepEqual(r.flowLevel, []);
  assert.equal(r.byRef.size, 0);
});

test("цикл батьків у сирому вході не зациклює дерево й крихти", () => {
  const bad = { flows: [{ id: "x", title: "X", parent: "y", nodes: [] }, { id: "y", title: "Y", parent: "x", nodes: [] }] };
  const rows = treeRows(flowTree(bad), new Set());
  assert.deepEqual(rows.map((r) => r.id).sort(), ["x", "y"]);
  assert.ok(flowCrumbs(bad, "x").length <= 2);
  const self = { flows: [{ id: "s", title: "S", parent: "s", nodes: [] }] };
  assert.deepEqual(treeRows(flowTree(self), new Set()).map((r) => r.id), ["s"]);
  assert.deepEqual(flowCrumbs(self, "s").map((x) => x.id), ["s"]);
});

test("батько, якого нема, — флоу стає коренем", () => {
  const orphan = { flows: [{ id: "x", title: "X", parent: "nope", nodes: [] }] };
  assert.deepEqual(treeRows(flowTree(orphan), new Set()).map((r) => `${r.depth}:${r.id}`), ["0:x"]);
});

const evil = '<img src=x onerror="window.__xss=1">';

test("розмітка з даних — текстом: назва флоу, підпис шару, текст проблеми, крихта", () => {
  const rh = rowHTML({ id: "a", title: evil, depth: 0, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false });
  const lh = layerHTML({ ref: "n", label: evil, kind: "screen", depth: 0, step: null }, { problems: [{ text: evil }], sel: false, hover: false });
  const ch = crumbsHTML([{ id: "a", title: evil }]);
  for (const h of [rh, lh, ch]) {
    assert.doesNotMatch(h, /<img/);
    assert.match(h, /&lt;img/);
  }
});

test("id і ref з лапками не виходять з атрибута", () => {
  const id = 'a" onmouseover="x';
  const rh = rowHTML({ id, title: "t", depth: 0, hasKids: true, open: true, steps: 0 }, { sel: false, hover: false });
  const lh = layerHTML({ ref: id, label: "t", kind: "screen", depth: 0, step: 1, hasKids: true, open: true }, { problems: [], sel: false, hover: false });
  const ch = crumbsHTML([{ id, title: "p" }, { id: "z", title: "z" }]);
  for (const h of [rh, lh, ch]) {
    assert.doesNotMatch(h, /" onmouseover="/);
    assert.match(h, /&quot; onmouseover=/);
  }
});

test("крапка проблеми: тексти — у title, екрановані; без проблем крапки немає", () => {
  const dot = layerHTML({ ref: "n", label: "N", kind: "screen", depth: 0, step: null }, { problems: [{ text: 'a"b' }, { text: "c" }], sel: false, hover: false });
  assert.match(dot, /class="ft-w"[^>]*title="a&quot;b\nc"/);
  const none = layerHTML({ ref: "n", label: "N", kind: "screen", depth: 0, step: null }, { problems: [], sel: false, hover: false });
  assert.doesNotMatch(none, /ft-w/);
});

test("рядок: відступ за глибиною, вибраний і ховер — класами, крок показано", () => {
  const rh = rowHTML({ id: "a", title: "A", depth: 2, hasKids: false, open: true, steps: 3 }, { sel: true, hover: true });
  assert.match(rh, /--d:2/);
  assert.match(rh, /class="ft-row[^"]*\bsel\b/);
  assert.doesNotMatch(rh, /\bon\b/);
  assert.match(rh, /class="ft-row[^"]*\bhv\b/);
  assert.match(rh, /data-flow-row="a"/);
  const lh = layerHTML({ ref: "n", label: "N", kind: "screen", depth: 0, step: 7 }, { problems: [], sel: false, hover: false });
  assert.match(lh, /ft-mt[^>]*>7</);
  assert.match(lh, /data-layer-ref="n"/);
  const noStep = layerHTML({ ref: "n", label: "N", kind: "screen", depth: 0, step: null }, { problems: [], sel: false, hover: false });
  assert.doesNotMatch(noStep, /ft-mt/);
});

test("крихти: останній — поточний (не кнопка), попередні — кнопки", () => {
  const h = crumbsHTML([{ id: "a", title: "A" }, { id: "b", title: "B" }]);
  assert.match(h, /<button[^>]*data-flow="a"[^>]*>A</);
  assert.doesNotMatch(h, /<button[^>]*data-flow="b"/);
  assert.match(h, /<b>B<\/b>/);
  assert.equal(crumbsHTML([]), "");
});

const L = (row, o = {}) => layerHTML({ ref: "n", label: "N", kind: "screen", depth: 0, step: null, ...row }, { problems: [], sel: false, hover: false, ...o });

test("LOOSE_ID — зарезервований `__loose`", () => { assert.equal(LOOSE_ID, "__loose"); });

test("контракт для T13c: атрибути й клас sel; без застарілих data-flow/data-ref на рядках", () => {
  const rh = rowHTML({ id: "a", title: "A", depth: 0, hasKids: true, open: true, steps: 1 }, { sel: true, hover: false });
  assert.match(rh, /^<div class="ft-row sel" data-flow-row="a"/);
  assert.doesNotMatch(rh, / data-flow="/);
  const lh = L({}, { sel: true });
  assert.match(lh, /data-layer-ref="n"/);
  assert.doesNotMatch(lh, / data-ref="/);
  assert.match(lh, /class="[^"]*\bsel\b/);
});

test("клавіатура: рядки й шеврони фокусні, aria-expanded лише для рядків із дітьми", () => {
  const kids = rowHTML({ id: "a", title: "A", depth: 0, hasKids: true, open: false, steps: 1 }, { sel: false, hover: false });
  assert.match(kids, /role="treeitem" tabindex="0" aria-expanded="false"/);
  assert.match(kids, /class="ft-chev shut"[^>]*role="button" tabindex="0" aria-label="/);
  const leaf = rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false });
  assert.doesNotMatch(leaf, /aria-expanded/);
  assert.match(leaf, /class="ft-chev none"/);
  assert.doesNotMatch(leaf, /class="ft-chev none"[^>]*tabindex/);
  assert.match(L({}), /role="treeitem" tabindex="0"/);
});

test("ft-chev none — лише для рядків без дітей", () => {
  assert.doesNotMatch(L({ hasKids: true, open: true }), /ft-chev none/);
  assert.match(L({ hasKids: false }), /ft-chev none/);
  assert.doesNotMatch(rowHTML({ id: "a", title: "A", depth: 0, hasKids: true, open: true, steps: 1 }, { sel: false, hover: false }), /ft-chev none/);
});

test("kind із прототипного ланцюга не дає функції в розмітці: запасна іконка", () => {
  for (const kind of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
    const h = L({ kind });
    assert.doesNotMatch(h, /function|\[native|undefined/);
    assert.ok(h.includes(icoInline(KIND_ICON.screen, 14)), kind);   // запасна — «екран» з єдиного набору
  }
});

test("шари поза шляхом: спершу вузли шляху (за порядком шляху), потім решта — як у файлі", () => {
  const p = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "q1", page: "x" }, { id: "z", kind: "end" },
    { id: "q2", page: "y" }, { id: "s", kind: "start" }], edges: [{ from: "s", to: "z" }], path: ["s", "z"] }] },
  [{ id: "x", name: "X" }, { id: "y", name: "Y" }]);
  assert.deepEqual(layerRows(p.flows[0]).map((r) => r.ref), ["s", "z", "q1", "q2"]);
});

test("depth: від’ємне й нечислове стискається до 0", () => {
  assert.match(rowHTML({ id: "a", title: "A", depth: -3, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false }), /--d:0/);
  assert.match(L({ depth: "abc" }), /--d:0/);
  assert.match(L({ depth: 2 }), /--d:2/);
});

test("title лічильника кроків — тільки екранований текст ftSteps; нуль кроків — без числа", () => {
  const h = rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 0 }, { sel: false, hover: false });
  assert.match(h, /<span class="ft-mt" title="[^"]*"><\/span>/);
  const h2 = rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 3 }, { sel: false, hover: false });
  assert.ok(h2.includes(`title="${t("ftSteps", 3)}"`));
  assert.match(h2, /ft-mt" title="[^"]*">3</);
});

test("шар без open у рядку вважається відкритим: aria-expanded=true", () => {
  assert.match(L({ hasKids: true }), /aria-expanded="true"/);
  assert.match(L({ hasKids: true, open: false }), /aria-expanded="false"/);
});

test("flowChecks: undefined ref — рівень флоу, не byRef", () => {
  const r = flowChecks([{ code: "x", flow: "a", text: "t" }], "a");
  assert.equal(r.flowLevel.length, 1);
  assert.equal(r.byRef.size, 0);
});

test("крихти: без title — id", () => {
  const p = { flows: [{ id: "q", nodes: [] }] };
  assert.deepEqual(flowCrumbs(p, "q"), [{ id: "q", title: "q" }]);
  assert.equal(treeRows(flowTree(p), new Set())[0].title, "q");
});

test("«Поза флоу» (`__loose`) не потрапляє в дерево флоу: у нього власний рядок", () => {
  const withLoose = { ...parsed, flows: [...parsed.flows, { id: LOOSE_ID, title: "Поза флоу", parent: null, nodes: [], edges: [] }] };
  assert.deepEqual(treeRows(flowTree(withLoose), new Set()).map((r) => r.id), ["a", "b", "c", "d"]);
});

/* flow-2b: Т-Б13a — меню «⋯», правила перейменування */
const P4 = readFlows({ version: 3, flows: [
  { id: "a", nodes: [], edges: [] }, { id: "b", parent: "a", nodes: [], edges: [] },
  { id: "c", parent: "b", nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }] }, []);

test("menuItems: «На верхній рівень» лише для вкладених", () => {
  assert.deepEqual(menuItems(P4, "a").map((m) => m.act), ["new", "rename", "remove"]);
  assert.deepEqual(menuItems(P4, "b").map((m) => m.act), ["new", "rename", "top", "remove"]);
  assert.deepEqual(menuItems(P4, "c").map((m) => m.act), ["new", "rename", "top", "remove"]);
  assert.deepEqual(menuItems(P4, "__loose"), [], "«Поза флоу» меню не має");
  assert.deepEqual(menuItems(P4, "nope"), []);
});

test("menuItems: пункти мають підписи, без пояснювального рядка; прибране й не-сирe флоу меню не мають", () => {
  for (const m of menuItems(P4, "b")) { assert.equal(typeof m.label, "string"); assert.ok(m.label.length > 0); assert.deepEqual(Object.keys(m).sort(), ["act", "label"]); }
  assert.equal(menuItems(P4, "b").find((m) => m.act === "remove").label, t("ftRemove"));
  const rm = readFlows({ version: 3, flows: [{ id: "a", removing: true, nodes: [], edges: [] }] }, []);
  assert.deepEqual(menuItems(rm, "a"), []);
  const synth = { flows: [{ id: "x", title: "X", parent: null, rawFlow: -1, nodes: [] }] };
  assert.deepEqual(menuItems(synth, "x"), []);
});

test("розмітка меню — текстом: назва флоу з розміткою", () => {
  const evil = '<img src=x onerror="window.__xss=1">';
  const p = readFlows({ version: 3, flows: [{ id: "a", title: evil, nodes: [], edges: [] }] }, []);
  const html = menuHTML(menuItems(p, "a"), p.flows[0]);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
  const q = 'a" onmouseover="x';
  const h2 = menuHTML(menuItems(P4, "a"), { id: q, title: "t" });
  assert.doesNotMatch(h2, /" onmouseover="/);
});

test("menuHTML: пункти — кнопки з data-act, без підпису-наслідку", () => {
  const h = menuHTML(menuItems(P4, "b"), P4.flows[1]);
  assert.deepEqual([...h.matchAll(/data-act="(\w+)"/g)].map((m) => m[1]), ["new", "rename", "top", "remove"]);
  assert.doesNotMatch(h, /<small|ft-hint|лишаються/);
});

test("topMove: після кореня ланцюга; без циклу", () => {
  assert.deepEqual(topMove(P4, "c"), { parent: null, after: "a" });
  assert.deepEqual(topMove(P4, "b"), { parent: null, after: "a" });
});

test("layerRenamable: екран, рішення, підфлоу, Старт і Фініш — так; стан, прибране, без сирого запису — ні", () => {
  const f = readFlows({ version: 3, flows: [{ id: "f", nodes: [
    { id: "s", kind: "start" }, { id: "n", page: "x", states: [{ id: "e", state: { e: "1" } }] }, { id: "q", kind: "decision" },
    { id: "u", kind: "sub", flow: "g" }, { id: "z", kind: "end" }, { id: "r", page: "x", removing: true }], edges: [] }] }, [{ id: "x", name: "X" }]).flows[0];
  const yes = (ref) => layerRenamable(f, ref);
  assert.equal(yes("n"), true); assert.equal(yes("q"), true); assert.equal(yes("u"), true);
  assert.equal(yes("s"), true, "Старт іменується (Т-Б21b)"); assert.equal(yes("z"), true, "Фініш теж"); assert.equal(yes("n#e"), false); assert.equal(yes("r"), false); assert.equal(yes("zzz"), false);
  const virt = { id: "v", nodes: [{ id: "n", kind: "screen", rawNode: null }] };
  assert.equal(layerRenamable(virt, "n"), false, "без сирого запису — ні");
});

test("rowHTML: «⋯» лише коли дозволено; aria-expanded відбиває відкрите меню", () => {
  const row = { id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 0 };
  assert.doesNotMatch(rowHTML(row, { sel: false, hover: false }), /data-act/);
  const h = rowHTML(row, { sel: false, hover: false, more: true });
  assert.match(h, /<button[^>]*class="ft-more"[^>]*data-act="menu"/);
  assert.match(h, /aria-expanded="false"/);
  assert.match(rowHTML(row, { sel: false, hover: false, more: true, menuOpen: true }), /data-act="menu"[^>]*aria-expanded="true"|aria-expanded="true"[^>]*data-act="menu"/);
});

test("i18n: ключі меню є в обох мовах", () => {
  const keys = ["ftNewFlow", "ftNewNested", "ftRename", "ftToTop", "ftRemove", "ftMenu", "ftNameField"];
  try {
    for (const lang of ["uk", "en"]) { setLang(lang); for (const k of keys) { assert.ok(t(k)); assert.notEqual(t(k), k, `${lang}:${k}`); } }
  } finally { setLang("uk"); }
});

/* ── flow-2b: Т-Б13b — перетягування: чиста частина ── */
test("dropZone: чверті рядка; межі й вироджена висота", () => {
  assert.equal(dropZone(2, 30), "before"); assert.equal(dropZone(15, 30), "inside"); assert.equal(dropZone(28, 30), "after");
  assert.equal(dropZone(7.5, 30), "inside", "рівно чверть — вже середина");
  assert.equal(dropZone(22.5, 30), "inside", "рівно три чверті — ще середина");
  assert.equal(dropZone(5, 0), "inside", "нульова висота не ділить на нуль");
});
test("isInside: власний нащадок (на будь-якій глибині); не сам; не предок; кільце не зациклює", () => {
  assert.equal(isInside(P4, "c", "a"), true); assert.equal(isInside(P4, "b", "a"), true);
  assert.equal(isInside(P4, "a", "a"), false); assert.equal(isInside(P4, "a", "c"), false); assert.equal(isInside(P4, "d", "a"), false);
  const ring = { flows: [{ id: "a", parent: "b", nodes: [] }, { id: "b", parent: "a", nodes: [] }] };       // розбір кільця розриває; сирий вхід — ні
  assert.equal(isInside(ring, "a", "b"), true); assert.equal(isInside(ring, "x", "a"), false);
});
test("canDrop: не на себе й не у власного нащадка; нащадок нащадка теж не годиться; службові — ні", () => {
  assert.equal(canDrop(P4, "a", "a"), false); assert.equal(canDrop(P4, "a", "c"), false); assert.equal(canDrop(P4, "a", "b"), false);
  assert.equal(canDrop(P4, "c", "d"), true); assert.equal(canDrop(P4, "c", "a"), true);
  assert.equal(canDrop(P4, "__loose", "a"), false); assert.equal(canDrop(P4, "a", "__loose"), false);
  assert.equal(canDrop(P4, "zz", "a"), false, "невідоме джерело"); assert.equal(canDrop(P4, "a", "zz"), false, "невідома ціль");
});
test("canDrop: «прибирається» й синтетичні (без сирого запису) — ні джерело, ні ціль", () => {
  const P = readFlows({ version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "r", removing: true, nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }] }, []);
  assert.equal(P.flows.find((f) => f.id === "r").removing, true, "фікстура: removing доходить до розбору");
  assert.equal(canDrop(P, "r", "a"), false); assert.equal(canDrop(P, "a", "r"), false);
  const synth = { flows: [{ id: "a", rawFlow: 0, nodes: [], edges: [] }, { id: "s", nodes: [], edges: [] }] };
  assert.equal(canDrop(synth, "s", "a"), false, "без rawFlow не тягнеться"); assert.equal(canDrop(synth, "a", "s"), false, "без rawFlow не приймає");
});
test("planMove: after — єдина форма порядку; inside — після останньої дитини цілі; before — після попередньої сестри; верхній рівень — parent null", () => {
  assert.deepEqual(planMove(P4, "d", "a", "inside"), { parent: "a", after: "b" });
  assert.deepEqual(planMove(P4, "d", "b", "before"), { parent: "a", after: null }, "b — перша серед дітей a");
  assert.deepEqual(planMove(P4, "c", "d", "after"), { parent: null, after: "d" });
  assert.deepEqual(planMove(P4, "c", "d", "before"), { parent: null, after: "a" }, "попередня сестра d на верхньому рівні — a");
  assert.deepEqual(planMove(P4, "c", "a", "before"), { parent: null, after: null });
  assert.deepEqual(planMove(P4, "d", "c", "inside"), { parent: "c", after: null }, "у флоу без дітей — перша дитина");
  assert.equal(planMove(P4, "a", "c", "inside"), null, "у власного нащадка — плану нема");
});
test("planMove: сам перетягуваний не рахується сестрою (after ніколи не він сам)", () => {
  const P = readFlows({ version: 3, flows: [{ id: "x", nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }, { id: "e", nodes: [], edges: [] }] }, []);
  assert.deepEqual(planMove(P, "d", "e", "before"), { parent: null, after: "x" }, "перед e, коли d і так стоїть перед ним: попередня сестра e без d — x");
  assert.deepEqual(planMove(P, "x", "e", "before"), { parent: null, after: "d" });
  const Q = readFlows({ version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "k", parent: "a", nodes: [], edges: [] }, { id: "m", parent: "a", nodes: [], edges: [] }] }, []);
  assert.deepEqual(planMove(Q, "m", "a", "inside"), { parent: "a", after: "k" }, "m уже остання, ціль-«остання дитина» — k, не m");
});
test("planMove inside: after — ОСТАННЯ дитина цілі (а не перша), коли дітей кілька", () => {
  const P = readFlows({ version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "k", parent: "a", nodes: [], edges: [] }, { id: "m", parent: "a", nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }] }, []);
  assert.deepEqual(planMove(P, "d", "a", "inside"), { parent: "a", after: "m" });
  assert.deepEqual(planMove(P, "k", "a", "inside"), { parent: "a", after: "m" }, "k переходить в кінець: після m");
});
test("isNoopMove / dropPlan: те саме місце — нічого; інше — план", () => {
  const P = readFlows({ version: 3, flows: [{ id: "x", nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }, { id: "e", nodes: [], edges: [] }, { id: "k", parent: "e", nodes: [], edges: [] }] }, []);
  assert.equal(dropPlan(P, "d", "e", "before"), null, "d і так стоїть перед e");
  assert.equal(dropPlan(P, "d", "x", "after"), null, "d і так стоїть після x");
  assert.equal(dropPlan(P, "k", "e", "inside"), null, "k і так остання дитина e");
  assert.equal(dropPlan(P, "x", "x", "inside"), null, "на себе");
  assert.deepEqual(dropPlan(P, "d", "e", "after"), { parent: null, after: "e" });
  assert.deepEqual(dropPlan(P, "d", "x", "before"), { parent: null, after: null });
  assert.deepEqual(dropPlan(P, "d", "e", "inside"), { parent: "e", after: "k" });
  assert.equal(dropPlan(P, "d", "k", "inside")?.parent, "k");
  assert.equal(isNoopMove(P, "d", { parent: null, after: "x" }), true);
  assert.equal(isNoopMove(P, "x", { parent: null, after: null }), true, "перший лишається першим");
  assert.equal(isNoopMove(P, "d", { parent: "e", after: null }), false);
});

/* ── flow-2g Г1 ── */
test("P21: підфлоу в «Шарах» — власний підпис, інакше назва дочірнього флоу, інакше типова", () => {
  const p = readFlows({ version: 3, flows: [
    { id: "f", title: "F", nodes: [{ id: "s", kind: "start" }, { id: "a", kind: "sub", flow: "child" }, { id: "b", kind: "sub", flow: "child", label: "Свій підпис" },
      { id: "c", kind: "sub", flow: "nope" }], edges: [{ from: "s", to: "a" }], path: ["s", "a"] },
    { id: "child", title: "Дочірній", parent: "f", nodes: [], edges: [] }] }, []);
  const titles = new Map(p.flows.map((f) => [f.id, f.title]));
  const by = Object.fromEntries(layerRows(p.flows[0], new Set(), { flowTitle: (id) => titles.get(id) ?? null, fallback: "Підфлоу" }).map((r) => [r.ref, r.label]));
  assert.deepEqual([by.a, by.b, by.c], ["Дочірній", "Свій підпис", "Підфлоу"]);
  assert.equal(layerRows(p.flows[0]).find((r) => r.ref === "a").label, "", "без третього аргументу — як було");
});
test("P8: роздільник крихт — іконка-шеврон, а не «/»; поточна — <b>; попередні — кнопки", () => {
  const h = crumbsHTML([{ id: "r", title: "Корінь" }, { id: "c", title: "Дитина" }]);
  assert.ok(!h.includes(">/<"));
  assert.match(h, /<span class="ft-sep" aria-hidden="true"><svg [^>]*viewBox="0 0 16 16"/);
  assert.match(h, /<b>Дитина<\/b>/);
  assert.match(h, /<button[^>]*data-flow="r"/);
});
test("P20: рядки «Шарів» і «Флоу» малюють іконки єдиного набору (інлайн, без спрайта) для кожного типу вузла", () => {
  for (const kind of ["screen", "state", "decision", "sub", "start", "end"]) {
    const h = layerHTML({ ref: "n", label: "N", kind, depth: 0, step: null }, { problems: [], sel: false, hover: false });
    assert.ok(h.includes(icoInline(KIND_ICON[kind], 14)), kind);
    assert.ok(!h.includes("<use"), `${kind}: без <use>`);
  }
  assert.ok(rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false }).includes(icoInline(KIND_ICON.flow, 14)));
});

test("шеврон, «⋯» і «+» дерева — набір ядра (icoInline): шеврон 14, як у рядку ДС; «⋯» 14; «+» 12", () => {
  const h = rowHTML({ id: "a", title: "A", depth: 0, hasKids: true, open: true, steps: 1 }, { sel: false, hover: false, more: true });
  assert.ok(h.includes(icoInline("chevright", 14)), "шеврон");
  assert.ok(h.includes(icoInline("dots", 14)), "«⋯»");
  const src = readFileSync(new URL("../app/flow-tree.js", import.meta.url), "utf8");
  assert.match(src, /^const PLUS = icoInline\("plus", 12\);$/m, "«+» нового флоу");
  assert.doesNotMatch(src, /viewBox="0 0 1[024] 1[024]"/, "власних SVG у дереві не лишилось");
});
