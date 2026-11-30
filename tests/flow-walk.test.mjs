import assert from "node:assert/strict";
import test from "node:test";
import { readFlows } from "../app/flow-model.js";
import { walkable, walkInit, walkAt, walkChoices, walkNext, walkPick, walkPrev, walkView, walkBarModel, walkRebase } from "../app/flow-walk.js";
import { t } from "../app/i18n.js";

const PAGES = ["welcome", "signup-taken", "home"].map((id) => ({ id, name: id }));
const NODES = [{ id: "s", kind: "start" }, { id: "a", page: "welcome" }, { id: "d", kind: "decision", label: "Зайнято?" },
  { id: "t", page: "signup-taken" }, { id: "h", page: "home" }, { id: "e", kind: "end" }];
const EDGES = [{ from: "s", to: "a" }, { from: "a", to: "d" },
  { from: "d", to: "t", kind: "branch", label: "Так" }, { from: "d", to: "h", kind: "branch", label: "Ні" },   // основна — ДРУГА гілка
  { from: "t", to: "a", kind: "back" }, { from: "h", to: "e" }];
const mk = (extra = {}, nodes = NODES, edges = EDGES) =>
  readFlows({ version: 3, flows: [{ id: "f", nodes, edges, path: ["s", "a", "d", "h", "e"], ...extra }] }, PAGES).flows[0];

test("walkable: шлях ≥ 3 вузлів; без шляху чи Старт→Фініш — ні", () => {
  assert.equal(walkable(mk()), true);
  assert.equal(walkable(mk({ path: ["s", "e"] })), false);
  assert.equal(walkInit(mk({ path: ["s", "e"] })), null);
});

test("основний шлях: Далі йде за path, на рішенні — гілкою основного шляху (не першою за порядком)", () => {
  const f = mk(); let s = walkInit(f);
  assert.equal(walkAt(s), "s");
  s = walkNext(f, walkNext(f, s));
  assert.equal(walkAt(s), "d");
  assert.deepEqual(walkChoices(f, s).map((c) => [c.to, c.label, c.main]), [["t", "Так", false], ["h", "Ні", true]]);
  s = walkNext(f, s);
  assert.equal(walkAt(s), "h");
  assert.deepEqual(walkView(f, s).counter, { i: 4, n: 5 });
});

test("бічна гілка: вибір → слід; ребро back спадкоємцем не є → глухий кут; Назад повертає на рішення", () => {
  const f = mk(); let s = walkInit(f);
  s = walkNext(f, walkNext(f, s));
  s = walkPick(f, s, "t");
  assert.equal(walkAt(s), "t");
  const v = walkView(f, s);
  assert.deepEqual(v.counter, { side: true, via: "Так", j: 1 });
  assert.equal(v.canNext, false, "з t веде лише back — далі йти нікуди");
  assert.equal(walkNext(f, s), s, "стан не змінився");
  s = walkPrev(s);
  assert.equal(walkAt(s), "d");
  assert.equal(walkView(f, s).side, false);
});

test("повернення: бічний слід, що впирається у вузол основного шляху, вертає в основний шлях", () => {
  const f = mk({}, NODES, [...EDGES, { from: "t", to: "h" }]);
  let s = walkNext(f, walkNext(f, walkInit(f)));
  s = walkPick(f, s, "t");
  s = walkNext(f, s);                                      // t → h: h є на шляху
  assert.deepEqual([walkAt(s), s.trail.length, s.i], ["h", 0, 3]);
});

test("walkPick: чужий `to` ігнорується; walkView — номери кроків, ребра шляху, поточне ребро", () => {
  const f = mk(); let s = walkNext(f, walkNext(f, walkInit(f)));
  assert.equal(walkPick(f, s, "e"), s);
  const v = walkView(f, s);
  assert.deepEqual([...v.mainEdges].sort(), [0, 1, 3, 5]);        // s→a, a→d, d→h, h→e
  assert.equal(v.curEdge, 3);
  assert.equal(v.steps.get("d"), 3);
});

test("вузол із removing пропускається; на кінці шляху Далі — той самий стан, canNext false", () => {
  const f = mk({}, NODES.map((n) => (n.id === "a" ? { ...n, removing: true } : n)));
  assert.deepEqual(walkInit(f).main, ["s", "d", "h", "e"]);
  const g = mk(); let s = walkInit(g);
  for (let i = 0; i < 9; i++) s = walkNext(g, s);
  assert.equal(walkAt(s), "e");
  assert.equal(walkView(g, s).canNext, false);
});

test("walkBarModel: назва кроку, лічильник, чипи гілок лише на розвилці, «Макет» лише для екрана зі сторінкою", () => {
  const f = mk(), atD = walkNext(f, walkNext(f, walkInit(f)));
  const m = walkBarModel(f, atD, { t });
  assert.deepEqual([m.title, m.counter, m.choices.length, m.openPage], ["Зайнято?", t("fwkStep", 3, 5), 2, null]);
  const atH = walkNext(f, atD), mh = walkBarModel(f, atH, { t });
  assert.deepEqual([mh.openPage, mh.choices.length], ["home", 0]);
  assert.equal(walkBarModel(f, walkPick(f, atD, "t"), { t }).counter, t("fwkBranch", "Так", 1));
});

const plain = (nodes, edges, path) => ({ id: "f", nodes, edges, path });
const N = (id, o = {}) => ({ id, kind: "screen", page: id, ...o });
const E = (from, to, o = {}) => ({ from, to, kind: "go", ...o });
const BASE = () => plain([{ id: "s", kind: "start" }, N("a"), N("b"), N("c"), { id: "e", kind: "end" }],
  [E("s", "a"), E("a", "b"), E("b", "c"), E("c", "e")], ["s", "a", "b", "c", "e"]);

test("walkRebase: без змін — той самий стан; вузол кроку зник — null; вузол ДО кроку зник — індекс перераховано за id; шлях < 3 — null", () => {
  const f = BASE(), s = walkNext(f, walkNext(f, walkInit(f)));                                  // на «b», i = 2
  assert.deepEqual(walkRebase(f, s), s);
  assert.equal(walkRebase({ ...f, nodes: f.nodes.filter((n) => n.id !== "b") }, s), null);
  const g = { ...f, nodes: f.nodes.filter((n) => n.id !== "a"), edges: [E("s", "b"), E("b", "c"), E("c", "e")], path: ["s", "b", "c", "e"] };
  assert.equal(walkAt(walkRebase(g, s)), "b");
  assert.equal(walkRebase(g, s).i, 1, "індекс зсунувся на 1");
  assert.equal(walkRebase(plain(f.nodes.slice(0, 2), [E("s", "a")], ["s", "a"]), s), null);
});

test("walkRebase: бічний слід обрізається до останнього живого вузла; порожній слід — повернення на розвилку", () => {
  const f = plain([{ id: "s", kind: "start" }, N("a"), { id: "d", kind: "decision", label: "Q" }, N("t"), N("t2"), N("h"), { id: "e", kind: "end" }],
    [E("s", "a"), E("a", "d"), E("d", "h", { kind: "branch", label: "Ні" }), E("d", "t", { kind: "branch", label: "Так" }), E("t", "t2"), E("h", "e")], ["s", "a", "d", "h", "e"]);
  let st = walkNext(f, walkNext(f, walkInit(f)));                                                // на «d»
  st = walkPick(f, st, "t"); st = walkNext(f, st);                                               // слід [t, t2]
  assert.deepEqual(st.trail, ["t", "t2"]);
  const cut = walkRebase({ ...f, nodes: f.nodes.filter((n) => n.id !== "t2") }, st);
  assert.deepEqual(cut.trail, ["t"]);
  const none = walkRebase({ ...f, nodes: f.nodes.filter((n) => n.id !== "t" && n.id !== "t2") }, st);
  assert.deepEqual([none.trail.length, walkAt(none)], [0, "d"]);
});

test("прохід: ребра зі стану екрана не є кроками; чипи гілок лише на вузлі-рішенні, не на екрані з двома виходами", () => {
  const f = plain([{ id: "s", kind: "start" }, N("a"), N("b"), N("x"), { id: "e", kind: "end" }],
    [E("s", "a"), E("a", "b"), E("a", "x", { fromState: "err" }), E("b", "e")], ["s", "a", "b", "e"]);
  assert.deepEqual(walkChoices(f, walkNext(f, walkInit(f))).map((c) => c.to), ["b"], "ребро зі стану `err` не береться");
  const g = plain([{ id: "s", kind: "start" }, N("a"), N("b"), N("c"), { id: "e", kind: "end" }],
    [E("s", "a"), E("a", "b"), E("a", "c"), E("b", "e")], ["s", "a", "b", "e"]);
  const m = walkBarModel(g, walkNext(g, walkInit(g)), { t });
  assert.equal(walkChoices(g, walkNext(g, walkInit(g))).length, 2);
  assert.equal(m.choices.length, 0, "екран із двома виходами: чипів нема (прототип v4 лінійний)");
});

// flow-2c: pass2 — імена Старт/Фініш з `label` вузла; removing і pending пропускаються
test("Старт/Фініш: назва кроку — `label` вузла, типова — flowStart/flowEnd; `title` не береться", () => {
  const nodes = NODES.map((n) => (n.id === "s" ? { ...n, label: "Вхід", title: "ХИБА" } : n.id === "e" ? { ...n, label: "Готово", title: "ХИБА" } : n));
  const f = mk({}, nodes);
  assert.equal(walkBarModel(f, walkInit(f), { t }).title, "Вхід");
  let s = walkInit(f);
  for (let i = 0; i < 9; i++) s = walkNext(f, s);
  assert.equal(walkBarModel(f, s, { t }).title, "Готово");
  let s2 = walkInit(mk());
  for (let i = 0; i < 9; i++) s2 = walkNext(mk(), s2);
  assert.equal(walkBarModel(mk(), s2, { t }).title, t("flowEnd"), "порожній label — типове імʼя");
  assert.equal(walkBarModel(mk(), walkInit(mk()), { t }).title, t("flowStart"));
  const bare = { id: "f", nodes: [{ id: "s", kind: "start" }, { id: "a", kind: "screen", page: "a" }, { id: "e", kind: "end" }],
    edges: [], path: ["s", "a", "e"] };
  assert.equal(walkBarModel(bare, walkInit(bare), { t }).title, t("flowStart"), "вузол без label — i18n");
});

test("pending-вузол (екран-чернетка без сторінки) пропускається в шляху, ходах і розвилці", () => {
  const f = mk({}, NODES.map((n) => (n.id === "a" ? { id: "a", draft: true, label: "Нова" } : n)));
  assert.equal(f.nodes.find((n) => n.id === "a").pending, true);
  assert.deepEqual(walkInit(f).main, ["s", "d", "h", "e"]);
  const g = mk({}, [...NODES, { id: "p", draft: true }], [...EDGES, { from: "d", to: "p", kind: "branch", label: "Чернетка" }]);
  assert.equal(g.nodes.find((n) => n.id === "p").pending, true);
  const atD = walkNext(g, walkNext(g, walkInit(g)));
  assert.deepEqual(walkChoices(g, atD).map((c) => c.to), ["t", "h"], "гілка в pending-вузол не є ходом");
});

test("removing-вузол не стає ходом гілки; слід не зациклюється", () => {
  const f = mk({}, NODES.map((n) => (n.id === "t" ? { ...n, removing: true } : n)));
  const atD = walkNext(f, walkNext(f, walkInit(f)));
  assert.deepEqual(walkChoices(f, atD).map((c) => c.to), ["h"]);
  const loop = plain([{ id: "s", kind: "start" }, N("a"), { id: "d", kind: "decision" }, N("x"), N("y"), { id: "e", kind: "end" }],
    [E("s", "a"), E("a", "d"), E("d", "e"), E("d", "x", { kind: "branch" }), E("x", "y"), E("y", "x")], ["s", "a", "d", "e"]);
  let s = walkPick(loop, walkNext(loop, walkNext(loop, walkInit(loop))), "x");
  s = walkNext(loop, s);
  assert.deepEqual(s.trail, ["x", "y"]);
  assert.equal(walkNext(loop, s), s, "y→x: x уже в сліді — ходу нема");
  assert.equal(walkView(loop, s).curEdge, 4, "x→y — ребро в поточний вузол сліду з двох");
});

test("walkView: nodes = шлях + слід; steps лише для шляху; curEdge у сліді — ребро в поточний вузол", () => {
  const f = mk(), atD = walkNext(f, walkNext(f, walkInit(f)));
  const v = walkView(f, atD);
  assert.deepEqual([...v.nodes].sort(), ["a", "d", "e", "h", "s"]);
  assert.deepEqual([...v.steps], [["s", 1], ["a", 2], ["d", 3], ["h", 4], ["e", 5]]);
  const w = walkView(f, walkPick(f, atD, "t"));
  assert.ok(w.nodes.has("t") && !w.steps.has("t") && w.side);
  assert.equal(w.curEdge, 2, "d→t");
  assert.deepEqual([w.canPrev, walkView(f, walkInit(f)).canPrev], [true, false]);
});

test("walkRebase зі слідом: `i` перераховується й тоді, коли вузол ДО розвилки зник", () => {
  const f = plain([{ id: "s", kind: "start" }, N("a"), { id: "d", kind: "decision", label: "Q" }, N("t"), N("h"), { id: "e", kind: "end" }],
    [E("s", "a"), E("a", "d"), E("d", "h", { kind: "branch" }), E("d", "t", { kind: "branch", label: "Так" }), E("h", "e")], ["s", "a", "d", "h", "e"]);
  const st = walkPick(f, walkNext(f, walkNext(f, walkInit(f))), "t");
  const g = { ...f, nodes: f.nodes.filter((n) => n.id !== "a"), edges: [E("s", "d"), E("d", "h", { kind: "branch" }), E("d", "t", { kind: "branch", label: "Так" }), E("h", "e")], path: ["s", "d", "h", "e"] };
  const r = walkRebase(g, st);
  assert.deepEqual([r.i, walkAt(r), r.via], [1, "t", "Так"]);
});

// ── ревʼю доріжки Д: одне правило основних ребер, живий шлях, стійкий прохід ──
import { mainEdgeIndices, livePath, alive as aliveM, pathOf as pathOfM } from "../app/flow-model.js";
import { mainEdgeSet } from "../app/flow-layout.js";
import { alive as aliveW, pathOf as pathOfW } from "../app/flow-walk.js";
import { flowMarkdown } from "../app/flow-export-md.js";

const P3 = ["a", "b", "c", "e"].map((id) => ({ id, name: id }));
const N3 = [{ id: "s", kind: "start" }, { id: "a", page: "a", states: [{ id: "x", state: { x: "1" }, label: "Стан" }] }, { id: "b", page: "b" }, { id: "c", page: "c" }, { id: "e", kind: "end" }];
const fl3 = (edges, extra = {}, nodes = N3) => readFlows({ version: 3, flows: [{ id: "f", nodes, edges, path: ["s", "a", "b", "c", "e"], ...extra }] }, P3).flows[0];
const LINE = [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "e" }];

test("mainEdgeIndices: ребро зі стану, раніше за справжнє a→b, ні підписом кроку, ні основним ребром не стає", () => {
  const f = fl3([{ from: "a#x", to: "b", label: "ЗІ СТАНУ" }, ...LINE]);
  const idx = mainEdgeIndices(f, ["s", "a", "b", "c", "e"]);
  assert.deepEqual(idx, [1, 2, 3, 4], "ребро 0 (fromState) пропущено");
  assert.deepEqual([...mainEdgeSet(f)].sort(), [1, 2, 3, 4]);
  assert.ok(!flowMarkdown({ flows: [f] }, "f", { t }).includes("ЗІ СТАНУ"));
});

test("mainEdgeIndices: паралельні go → лише перше; back і when між сусідніми не беруться", () => {
  const f = fl3([{ from: "a", to: "b", kind: "back" }, { from: "a", to: "b", kind: "when", when: "якщо" }, ...LINE, { from: "a", to: "b", label: "дубль" }]);
  assert.deepEqual(mainEdgeIndices(f, ["a", "b"]), [3]);
  assert.deepEqual([...mainEdgeSet(f)].sort(), [2, 3, 4, 5]);
  assert.ok(!flowMarkdown({ flows: [f] }, "f", { t }).includes("дубль"));
  assert.deepEqual(mainEdgeIndices(f, ["a"]), [], "шлях з одного вузла — порожньо");
});

test("mainEdgeSet збігається з mainEdges проходу (без вузлів removing)", () => {
  const f = fl3([{ from: "a#x", to: "b" }, ...LINE, { from: "a", to: "b", label: "дубль" }, { from: "a", to: "c", kind: "back" }]);
  assert.deepEqual([...walkView(f, walkInit(f)).mainEdges].sort(), [...mainEdgeSet(f)].sort());
});

test("alive/pathOf живуть у flow-model; flow-walk реекспортує ті самі функції", () => {
  assert.equal(aliveW, aliveM); assert.equal(pathOfW, pathOfM); assert.equal(pathOfM, livePath);
});

test("шлях із повторним id: livePath лишає перше входження; прохід і Markdown не нумерують вузол двічі", () => {
  const f = fl3(LINE, { path: ["s", "a", "b", "a", "b", "c", "e"] });
  assert.deepEqual(livePath(f), ["s", "a", "b", "c", "e"]);
  assert.deepEqual(walkInit(f).main, ["s", "a", "b", "c", "e"]);
  const md = flowMarkdown({ flows: [f] }, "f", { t });
  assert.equal((md.match(/^\d+\. /gm) || []).length, 5);
});

test("walkBarModel: поточний вузол зник — null, без винятку", () => {
  const f = fl3(LINE); let s = walkInit(f);
  s = walkNext(f, walkNext(f, s));
  const gone = { ...f, nodes: f.nodes.filter((n) => n.id !== "b") };
  assert.equal(walkAt(s), "b");
  assert.equal(walkBarModel(gone, s, { t }), null);
  assert.ok(walkBarModel(f, s, { t }));
});

test("walkRebase: мертвий вузол СЕРЕДИНИ сліду ріже слід там (а не пропускається)", () => {
  const nodes = [...N3, { id: "t1", page: "p1" }, { id: "t2", page: "p2" }, { id: "t3", page: "p3" }, { id: "d", kind: "decision" }];
  const edges = [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "t1", kind: "branch" }, { from: "d", to: "b", kind: "branch" },
    { from: "t1", to: "t2" }, { from: "t2", to: "t3" }, { from: "b", to: "c" }, { from: "c", to: "e" }];
  const f = readFlows({ version: 3, flows: [{ id: "f", nodes, edges, path: ["s", "a", "d", "b", "e"] }] }, [...P3, ...["p1", "p2", "p3"].map((id) => ({ id, name: id }))]).flows[0];
  const s = { main: ["s", "a", "d", "b", "e"], i: 2, trail: ["t1", "t2", "t3"], via: "v" };
  const withDead = { ...f, nodes: f.nodes.map((n) => (n.id === "t2" ? { ...n, removing: true } : n)) };
  assert.deepEqual(walkRebase(withDead, s).trail, ["t1"], "t2 мертвий — t3 після нього теж відрізано");
  assert.deepEqual(walkRebase(f, s).trail, ["t1", "t2", "t3"]);
  const noEdge = { ...f, edges: f.edges.filter((e) => !(e.from === "t1" && e.to === "t2")) };
  assert.deepEqual(walkRebase(noEdge, s).trail, ["t1"], "немає ребра t1→t2 — слід обрізано");
  assert.deepEqual(walkRebase(noEdge, { ...s, trail: ["t2"] }).trail, [], "перший ход без ребра від вузла шляху");
});

test("walkRebase: мертвий вузол посередині ріже слід, навіть коли далі є ребро «в обхід» (t1→t3)", () => {
  const nodes = [...N3, { id: "t1", page: "p1" }, { id: "t2", page: "p2" }, { id: "t3", page: "p3" }, { id: "d", kind: "decision" }];
  const edges = [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "t1", kind: "branch" }, { from: "d", to: "b", kind: "branch" },
    { from: "t1", to: "t2" }, { from: "t2", to: "t3" }, { from: "t1", to: "t3" }, { from: "b", to: "c" }, { from: "c", to: "e" }];
  const f = readFlows({ version: 3, flows: [{ id: "f", nodes, edges, path: ["s", "a", "d", "b", "e"] }] }, [...P3, ...["p1", "p2", "p3"].map((id) => ({ id, name: id }))]).flows[0];
  const dead = { ...f, nodes: f.nodes.map((n) => (n.id === "t2" ? { ...n, removing: true } : n)) };
  assert.deepEqual(walkRebase(dead, { main: ["s", "a", "d", "b", "e"], i: 2, trail: ["t1", "t2", "t3"], via: "v" }).trail, ["t1"]);
});

test("Markdown, рішення: гілка зі СТАНУ (fromState) у перелік рішень не потрапляє", () => {
  const N = [{ id: "s", kind: "start" }, { id: "d", kind: "decision", label: "Рішення" }, { id: "a", page: "a" }, { id: "b", page: "b" }, { id: "e", kind: "end" }];
  const E = [{ from: "s", to: "d" }, { from: "d", to: "a", kind: "branch", label: "ТАК" }, { from: "d", to: "b", kind: "branch", label: "СТАН" }, { from: "a", to: "e" }];
  const parsed = readFlows({ version: 3, flows: [{ id: "f", nodes: N, edges: E, path: ["s", "d", "a", "e"] }] }, P3);
  parsed.flows[0].edges[2].fromState = "x";   // читач станів у рішення не пускає — тож ребро зі стану збираємо руками
  const md = flowMarkdown(parsed, "f", { t });
  assert.ok(md.includes("ТАК") && !md.includes("СТАН"), md);
});

// flow-2g Г1 Т-Г1.8 (P3): нові поля моделі панельки.
const atDecision = (f) => walkNext(f, walkNext(f, walkInit(f)));
test("P3 модель: основний крок — kind=main, смуга v/c/a за порядком шляху, без тегу й «Кінець шляху»", () => {
  const f = mk(), m = walkBarModel(f, walkNext(f, walkInit(f)), { t });
  assert.equal(m.kind, "main");
  assert.deepEqual(m.seg, ["v", "c", "a", "a", "a"]);
  assert.deepEqual([m.tag, m.done, m.choices.length], ["", "", 0]);
});
test("P3 модель: рішення — чипи, головна гілка першою (у файлі вона друга); порядок walkChoices не змінено", () => {
  const f = mk(), m = walkBarModel(f, atDecision(f), { t });
  assert.equal(m.kind, "decision");
  assert.deepEqual(m.choices.map((c) => [c.to, c.main]), [["h", true], ["t", false]]);
  assert.ok(m.choices.every((c) => "to" in c && "label" in c && "sub" in c));
  assert.deepEqual(walkChoices(f, atDecision(f)).map((c) => c.to), ["t", "h"]);
});
test("P3 модель: гілка поза шляхом — kind=branch, тег, сегмент brc одразу після поточного основного", () => {
  const f = mk(), m = walkBarModel(f, walkPick(f, atDecision(f), "t"), { t });
  assert.equal(m.kind, "branch");
  assert.equal(m.tag, t("fgWalkOffPath"));
  assert.deepEqual(m.seg, ["v", "v", "v", "brc", "a", "a"]);
  assert.equal(m.counter, t("fwkBranch", "Так", 1));
});
test("P3 модель: останній крок — kind=last, «Кінець шляху», смуга пройдена", () => {
  const f = mk(); let s = walkInit(f);
  for (let i = 0; i < 9; i++) s = walkNext(f, s);
  const m = walkBarModel(f, s, { t });
  assert.equal(m.kind, "last");
  assert.equal(m.done, t("fgWalkDone"));
  assert.deepEqual(m.seg, ["v", "v", "v", "v", "c"]);
});
