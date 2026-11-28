// Генератор спільної фікстури `landed`: tests/fixtures/gen-flow-edit-landed.mjs → tests/fixtures/flow-edit-landed.json
import { writeFileSync } from "node:fs";

const KINDS = ["add-flow", "add-screen", "add-edge", "add-state", "add-decision", "extract", "redirect", "relabel", "rename-flow",
  "move-flow", "remove-node", "remove-edge", "remove-flow", "anat", "note"];
const v3 = (flows, pages = {}) => ({ version: 3, pages, flows });
const fl = (nodes = [], edges = [], extra = {}) => ({ id: "f", title: "F", nodes, edges, ...extra });
const ed = (kind, target, o = {}) => ({ id: "fe_aaaaaa", n: 1, kind, flow: "f", target, status: "new", replies: [], ...o });
const cases = [];
// Кожен випадок нумерується (`#N` у назві) — Т-Б6a мапить їх на Python-тест; групи позначені «Ф<k>» у коментарях.
const add = (name, edit, raw, expect, edits) => cases.push({ name: `#${cases.length + 1} ${name}`, edit, raw, expect, ...(edits !== undefined ? { edits } : {}) });

// add-flow
add("add-flow: є", ed("add-flow", { flow: "g" }), v3([fl(), { id: "g", title: "G", nodes: [], edges: [] }]), true);
add("add-flow: нема", ed("add-flow", { flow: "g" }), v3([fl()]), false);
// add-screen / add-decision
add("add-screen: вузол є у флоу правки", ed("add-screen", { node: "n1" }), v3([fl([{ id: "n1", label: "Нова", draft: true }])]), true);
add("add-screen: вузол лише в іншому флоу", ed("add-screen", { node: "n1" }), v3([fl(), { id: "g", nodes: [{ id: "n1" }], edges: [] }]), false);
add("add-decision: є", ed("add-decision", { node: "d1" }), v3([fl([{ id: "d1", kind: "decision", draft: true }])]), true);
add("add-decision: нема", ed("add-decision", { node: "d1" }), v3([fl()]), false);
// add-edge
add("add-edge: є", ed("add-edge", { edge: { from: "a", to: "b" } }), v3([fl([], [{ from: "a", to: "b", draft: true }])]), true);
add("add-edge: ребра нема", ed("add-edge", { edge: { from: "a", to: "b" } }), v3([fl()]), false);
add("add-edge: el не збігається", ed("add-edge", { edge: { from: "a", to: "b", el: "btn" } }), v3([fl([], [{ from: "a", to: "b", el: "link" }])]), false);
add("add-edge: kind ребра ігнорується", ed("add-edge", { edge: { from: "a", to: "b" } }), v3([fl([], [{ from: "a", to: "b", kind: "back" }])]), true);
// add-state
add("add-state: стан є", ed("add-state", { node: "n1", state: "st1" }), v3([fl([{ id: "n1", states: [{ id: "st1", draft: true }] }])]), true);
add("add-state: стану нема", ed("add-state", { node: "n1", state: "st1" }), v3([fl([{ id: "n1", states: [] }])]), false);
// extract
const ex = ed("extract", { node: "n1", sub: "s1", flow: "g" });
add("extract: флоу й sub є", ex, v3([fl([{ id: "s1", kind: "sub" }]), { id: "g", nodes: [], edges: [] }]), true);
add("extract: флоу є, sub нема", ex, v3([fl(), { id: "g", nodes: [], edges: [] }]), false);
add("extract: sub є, флоу нема", ex, v3([fl([{ id: "s1", kind: "sub" }])]), false);
// redirect
add("redirect to: кінець змінено", ed("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } }), v3([fl([], [{ from: "a", to: "c" }])]), true);
add("redirect to: кінець старий", ed("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } }), v3([fl([], [{ from: "a", to: "b" }])]), false);
add("redirect from: кінець змінено", ed("redirect", { edge: { from: "a", to: "b" }, end: "from", to: { node: "c", state: null } }), v3([fl([], [{ from: "c", to: "b" }])]), true);
add("redirect: перекрито пізнішим redirect того ж ребра — true",
  ed("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } }), v3([fl([], [{ from: "a", to: "d" }])]), true,
  [ed("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } }),
    ed("redirect", { edge: { from: "a", to: "c" }, end: "to", to: { node: "d", state: null } }, { id: "fe_bbbbbb", n: 2 })]);
// relabel (значення: поточне == next АБО є пізніший запис того ж target)
const rl = (t) => ed("relabel", t);
add("relabel: значення збігається з next", rl({ edge: { from: "a", to: "b" }, field: "label", next: "Далі" }), v3([fl([], [{ from: "a", to: "b", label: "Далі" }])]), true);
add("relabel: значення інше (запис втрачено)", rl({ edge: { from: "a", to: "b" }, field: "label", next: "Далі" }), v3([fl([], [{ from: "a", to: "b", label: "Go" }])]), false);
add("relabel: підпис вузла збігається", rl({ node: "n1", field: "label", next: "Вхід" }), v3([fl([{ id: "n1", label: "Вхід" }])]), true);
add("relabel: підпис вузла інший", rl({ node: "n1", field: "label", next: "Вхід" }), v3([fl([{ id: "n1", label: "Home" }])]), false);
add("relabel kind: вид збігається", rl({ edge: { from: "a", to: "b" }, field: "kind", next: "back" }), v3([fl([], [{ from: "a", to: "b", kind: "back" }])]), true);
add("relabel kind: вид інший", rl({ edge: { from: "a", to: "b" }, field: "kind", next: "back" }), v3([fl([], [{ from: "a", to: "b", kind: "go" }])]), false);
const rl1 = rl({ edge: { from: "a", to: "b" }, field: "label", next: "Далі" });
const rl2 = ed("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "Готово" }, { id: "fe_bbbbbb", n: 2 });
add("relabel: перекрито пізнішим relabel того ж target — true", rl1, v3([fl([], [{ from: "a", to: "b", label: "Готово" }])]), true, [rl1, rl2]);
add("relabel: пізніший запис ДРУГОГО поля не перекриває — false", rl1, v3([fl([], [{ from: "a", to: "b", label: "Готово", when: "x" }])]), false,
  [rl1, ed("relabel", { edge: { from: "a", to: "b" }, field: "when", next: "x" }, { id: "fe_bbbbbb", n: 2 })]);
add("relabel: ранішній запис (менший n) не перекриває — false", rl2, v3([fl([], [{ from: "a", to: "b", label: "Інше" }])]), false, [rl1, rl2]);
// rename-flow
add("rename-flow: збігається", ed("rename-flow", { flow: "f", next: "Нова" }), v3([fl([], [], { title: "Нова" })]), true);
add("rename-flow: інша назва", ed("rename-flow", { flow: "f", next: "Нова" }), v3([fl()]), false);
add("rename-flow: перекрито пізнішим — true", ed("rename-flow", { flow: "f", next: "Нова" }), v3([fl([], [], { title: "Ще" })]), true,
  [ed("rename-flow", { flow: "f", next: "Нова" }), ed("rename-flow", { flow: "f", next: "Ще" }, { id: "fe_bbbbbb", n: 2 })]);
// move-flow
add("move-flow: parent збігається", ed("move-flow", { flow: "f", parent: "p", after: null }), v3([fl([], [], { parent: "p" }), { id: "p", nodes: [], edges: [] }]), true);
add("move-flow: parent інший", ed("move-flow", { flow: "f", parent: "p", after: null }), v3([fl()]), false);
add("move-flow: parent null (корінь)", ed("move-flow", { flow: "f", parent: null, after: null }), v3([fl()]), true);
add("move-flow: перекрито пізнішим — true", ed("move-flow", { flow: "f", parent: "p", after: null }), v3([fl([], [], { parent: "q" })]), true,
  [ed("move-flow", { flow: "f", parent: "p", after: null }), ed("move-flow", { flow: "f", parent: "q", after: null }, { id: "fe_bbbbbb", n: 2 })]);
// remove-*
add("remove-node: removing", ed("remove-node", { node: "x" }), v3([fl([{ id: "x", page: "p", removing: true }])]), true);
add("remove-node: елемент зник (агент видалив)", ed("remove-node", { node: "x" }), v3([fl()]), true);
add("remove-node: елемент є без removing — запис втрачено", ed("remove-node", { node: "x" }), v3([fl([{ id: "x", page: "p" }])]), false);
add("remove-edge: removing", ed("remove-edge", { edge: { from: "a", to: "b" } }), v3([fl([], [{ from: "a", to: "b", removing: true }])]), true);
add("remove-edge: ребро зникло", ed("remove-edge", { edge: { from: "a", to: "b" } }), v3([fl()]), true);
add("remove-edge: ребро без removing", ed("remove-edge", { edge: { from: "a", to: "b" } }), v3([fl([], [{ from: "a", to: "b" }])]), false);
add("remove-flow: removing", ed("remove-flow", { flow: "f" }), v3([fl([], [], { removing: true })]), true);
add("remove-flow: флоу зникло", ed("remove-flow", { flow: "f" }), v3([{ id: "g", nodes: [], edges: [] }]), true);
add("remove-flow: флоу без removing", ed("remove-flow", { flow: "f" }), v3([fl()]), false);
// anat
const an = (o = {}) => ed("anat", { page: "home", layer: "inplace", text: "X", ...o });
add("anat: пункт є", an(), v3([], { home: { anat: [{ layer: "inplace", text: "X", draft: true }] } }), true);
add("anat: пункту нема", an(), v3([], { home: { anat: [] } }), false);
add("anat remove: пункту нема", an({ remove: true }), v3([], { home: { anat: [] } }), true);
add("anat remove: пункт removing", an({ remove: true }), v3([], { home: { anat: [{ layer: "inplace", text: "X", removing: true }] } }), true);
add("anat remove: пункт є без removing", an({ remove: true }), v3([], { home: { anat: [{ layer: "inplace", text: "X" }] } }), false);
// note і нечитний raw
add("note: завжди (raw null)", ed("note", { flow: "f" }), null, true);
add("note: завжди (v1)", ed("note", { flow: "f" }), { flows: [] }, true);
add("будь-який вид, raw v1 — false", ed("add-edge", { edge: { from: "a", to: "b" } }), { flows: [fl([], [{ from: "a", to: "b" }])] }, false);
add("будь-який вид, raw null — false", ed("add-flow", { flow: "g" }), null, false);


/* ═══ Ф1 (I1): ціль `relabel`/`redirect` лише в межах флоу правки; `rename-flow`/`move-flow` — глобальні id флоу ═══ */
const g2 = (nodes = [], edges = []) => ({ id: "g", title: "G", nodes, edges });
const xa = ed("relabel", { node: "n1", field: "label", next: "A" });
const xb = ed("relabel", { node: "n1", field: "label", next: "B" }, { id: "fe_bbbbbb", n: 2, flow: "g" });
const xrawCross = v3([fl([{ id: "n1", label: "X" }]), g2([{ id: "n1", label: "B" }])]);
add("Ф1 relabel вузла: пізніший запис ІНШОГО флоу не перекриває", xa, xrawCross, false, [xa, xb]);
add("Ф1 relabel вузла: пізніший запис ТОГО Ж флоу перекриває", xa, xrawCross, true, [xa, { ...xb, flow: "f" }]);
const xe1 = ed("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "A" });
add("Ф1 relabel ребра: пізніший запис іншого флоу не перекриває", xe1, v3([fl([], [{ from: "a", to: "b", label: "X" }]), g2([], [{ from: "a", to: "b", label: "B" }])]), false,
  [xe1, ed("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "B" }, { id: "fe_bbbbbb", n: 2, flow: "g" })]);
const xs1 = ed("relabel", { node: "n1", state: "st1", field: "label", next: "A" });
add("Ф1 relabel стану: пізніший запис іншого флоу не перекриває", xs1, v3([fl([{ id: "n1", states: [{ id: "st1", label: "X" }] }])]), false,
  [xs1, ed("relabel", { node: "n1", state: "st1", field: "label", next: "B" }, { id: "fe_bbbbbb", n: 2, flow: "g" })]);
const xr1 = ed("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } });
add("Ф1 redirect: пізніший redirect того ж ребра в іншому флоу не перекриває", xr1, v3([fl([], [{ from: "a", to: "d" }]), g2([], [{ from: "a", to: "d" }])]), false,
  [xr1, ed("redirect", { edge: { from: "a", to: "c" }, end: "to", to: { node: "d", state: null } }, { id: "fe_bbbbbb", n: 2, flow: "g" })]);
add("Ф1 rename-flow: глобальний id — запис з іншим edit.flow, але тим самим target.flow перекриває",
  ed("rename-flow", { flow: "f", next: "Нова" }), v3([fl([], [], { title: "Ще" })]), true,
  [ed("rename-flow", { flow: "f", next: "Нова" }), ed("rename-flow", { flow: "f", next: "Ще" }, { id: "fe_bbbbbb", n: 2, flow: "g" })]);
add("Ф1 move-flow: глобальний id — те саме", ed("move-flow", { flow: "f", parent: "p", after: null }), v3([fl([], [], { parent: "q" })]), true,
  [ed("move-flow", { flow: "f", parent: "p", after: null }), ed("move-flow", { flow: "f", parent: "q", after: null }, { id: "fe_bbbbbb", n: 2, flow: "g" })]);
add("Ф1 relabel без edit.flow: цілі нема — false", { ...xa, flow: undefined }, v3([fl([{ id: "n1", label: "A" }])]), false);

/* ═══ Ф2 (I2): redirect кінця `from` видаляє `el`/`gesture` ребра — `el` ігнорується; для `to` — береться ═══ */
const rdFrom = ed("redirect", { edge: { from: "a", to: "b", el: "btn" }, end: "from", to: { node: "c", state: null } });
add("Ф2 redirect from: ребро після правки без el — true", rdFrom, v3([fl([], [{ from: "c", to: "b" }])]), true);
add("Ф2 redirect from: el у файлі ігнорується — true", rdFrom, v3([fl([], [{ from: "c", to: "b", el: "other" }])]), true);
add("Ф2 redirect from: кінець старий — false", rdFrom, v3([fl([], [{ from: "a", to: "b" }])]), false);
const rdTo = ed("redirect", { edge: { from: "a", to: "b", el: "btn" }, end: "to", to: { node: "c", state: null } });
add("Ф2 redirect to: el зберігається, збігається — true", rdTo, v3([fl([], [{ from: "a", to: "c", el: "btn" }])]), true);
add("Ф2 redirect to: у файлі ребро без el — false", rdTo, v3([fl([], [{ from: "a", to: "c" }])]), false);
add("Ф2 redirect to: el інший — false", rdTo, v3([fl([], [{ from: "a", to: "c", el: "other" }])]), false);
add("Ф2 redirect to: el:\"\" ≡ без el (будь-який el у файлі)", ed("redirect", { edge: { from: "a", to: "b", el: "" }, end: "to", to: { node: "c", state: null } }),
  v3([fl([], [{ from: "a", to: "c", el: "btn" }])]), true);
add("Ф2 redirect from: перекрито пізнішим redirect (ребро без el після правки) — true", rdFrom, v3([fl([], [{ from: "d", to: "b" }])]), true,
  [rdFrom, ed("redirect", { edge: { from: "c", to: "b" }, end: "from", to: { node: "d", state: null } }, { id: "fe_bbbbbb", n: 2 })]);
add("Ф2 redirect: end поза {from,to} — false", ed("redirect", { edge: { from: "a", to: "b" }, end: "up", to: { node: "c", state: null } }), v3([fl([], [{ from: "a", to: "c" }])]), false);
add("Ф2 redirect: end відсутній — false", ed("redirect", { edge: { from: "a", to: "b" }, to: { node: "c", state: null } }), v3([fl([], [{ from: "a", to: "c" }])]), false);

/* ═══ Ф3 (M6): правка ребра за ідентичністю, коли ребра вже нема, приземлилась, якщо ПІЗНІШИЙ запис того ж флоу — redirect ТОГО Ж ребра (один крок) ═══ */
const e_ab = { from: "a", to: "b" };
const rdLater = (o = {}) => ed("redirect", { edge: e_ab, end: "to", to: { node: "c", state: null } }, { id: "fe_bbbbbb", n: 2, ...o });
const rawMoved = v3([fl([], [{ from: "a", to: "c" }])]);
const rlE = ed("relabel", { edge: e_ab, field: "label", next: "Далі" });
add("Ф3 relabel ребра, потім redirect того ж ребра — true", rlE, rawMoved, true, [rlE, rdLater()]);
const aeE = ed("add-edge", { edge: e_ab });
add("Ф3 add-edge, потім redirect того ж ребра — true", aeE, rawMoved, true, [aeE, rdLater()]);
add("Ф3 relabel ребра, потім redirect ІНШОГО ребра — false", rlE, rawMoved, false, [rlE, rdLater({ target: { edge: { from: "x", to: "y" }, end: "to", to: { node: "c", state: null } } })]);
add("Ф3 add-edge, потім redirect ІНШОГО ребра — false", aeE, rawMoved, false, [aeE, rdLater({ target: { edge: { from: "x", to: "y" }, end: "to", to: { node: "c", state: null } } })]);
add("Ф3 redirect раніший (менший n) — false", ed("relabel", { edge: e_ab, field: "label", next: "Далі" }, { n: 3 }), rawMoved, false, [rdLater(), { ...rlE, n: 3 }]);
add("Ф3 redirect у іншому флоу — false", rlE, rawMoved, false, [rlE, rdLater({ flow: "g" })]);
add("Ф3 redirect із нецілим n — false", rlE, rawMoved, false, [rlE, rdLater({ n: 2.5 })]);
add("Ф3 ребро ще є (з іншим підписом): redirect не рятує — false", rlE, v3([fl([], [{ from: "a", to: "b", label: "Інше" }])]), false, [rlE, rdLater()]);
add("Ф3 редірект іншого виду (relabel того ж ребра) не рятує add-edge — false", aeE, rawMoved, false,
  [aeE, ed("relabel", { edge: e_ab, field: "label", next: "Z" }, { id: "fe_bbbbbb", n: 2 })]);
add("Ф3 без ланцюжків: redirect ребра ПІСЛЯ першого redirect не рятує — false", rlE, v3([fl([], [{ from: "a", to: "d" }])]), false,
  [rlE, ed("redirect", { edge: { from: "a", to: "c" }, end: "to", to: { node: "d", state: null } }, { id: "fe_bbbbbb", n: 2 })]);

add("Ф3 relabel ребра: пізніший redirect, чиє ребро з el:\"\" ≡ без el — true", rlE, rawMoved, true,
  [rlE, rdLater({ target: { edge: { from: "a", to: "b", el: "" }, end: "to", to: { node: "c", state: null } } })]);
add("Ф3 relabel ребра: пізніший redirect, чиє ребро з el:null ≡ без el — true", rlE, rawMoved, true,
  [rlE, rdLater({ target: { edge: { from: "a", to: "b", el: null }, end: "to", to: { node: "c", state: null } } })]);
add("Ф3 relabel ребра: пізніший redirect ребра з іншим el — false", rlE, rawMoved, false,
  [rlE, rdLater({ target: { edge: { from: "a", to: "b", el: "btn" }, end: "to", to: { node: "c", state: null } } })]);

/* ═══ Ф4: relabel — одна форма цілі стану `{node, state, field, next}`; поля лише label|question|when|kind ═══ */
const rlS = (t) => ed("relabel", { node: "n1", state: "st1", field: "label", next: "Порожньо", ...t });
add("Ф4 relabel стану: збігається — true", rlS(), v3([fl([{ id: "n1", states: [{ id: "st1", label: "Порожньо" }] }])]), true);
add("Ф4 relabel стану: значення інше — false", rlS(), v3([fl([{ id: "n1", states: [{ id: "st1", label: "X" }] }])]), false);
add("Ф4 relabel стану: стану нема — false", rlS(), v3([fl([{ id: "n1", states: [] }])]), false);
add("Ф4 relabel стану: той самий id стану в ІНШОМУ вузлі — false", rlS(), v3([fl([{ id: "n1" }, { id: "n2", states: [{ id: "st1", label: "Порожньо" }] }])]), false);
add("Ф4 relabel: голий {state} без node — false (id станів унікальні лише в межах вузла)", ed("relabel", { state: "st1", field: "label", next: "Порожньо" }),
  v3([fl([{ id: "n1", states: [{ id: "st1", label: "Порожньо" }] }])]), false);
add("Ф4 relabel флоу: label читається з title — true", ed("relabel", { flow: "f", field: "label", next: "Нова" }), v3([fl([], [], { title: "Нова" })]), true);
add("Ф4 relabel флоу: властивість label не рахується (підпис живе в title) — false", ed("relabel", { flow: "f", field: "label", next: "Нова" }),
  v3([fl([], [], { label: "Нова" })]), false);
add("Ф4 relabel question: збігається — true", ed("relabel", { node: "d1", field: "question", next: "Так?" }), v3([fl([{ id: "d1", question: "Так?" }])]), true);
add("Ф4 relabel question: нема — false", ed("relabel", { node: "d1", field: "question", next: "Так?" }), v3([fl([{ id: "d1" }])]), false);
add("Ф4 relabel when: ребро — true", ed("relabel", { edge: e_ab, field: "when", next: "якщо ок" }), v3([fl([], [{ from: "a", to: "b", when: "якщо ок" }])]), true);
add("Ф4 relabel when: інше — false", ed("relabel", { edge: e_ab, field: "when", next: "якщо ок" }), v3([fl([], [{ from: "a", to: "b", when: "ні" }])]), false);
add("Ф4 relabel: поле поза label|question|when|kind — false", ed("relabel", { node: "n1", field: "id", next: "n1" }), v3([fl([{ id: "n1" }])]), false);
add("Ф4 relabel: поле text — false", ed("relabel", { node: "n1", field: "text", next: "T" }), v3([fl([{ id: "n1", text: "T" }])]), false);
add("Ф4 relabel: поле відсутнє — false", ed("relabel", { node: "n1", next: "" }), v3([fl([{ id: "n1" }])]), false);
// очищення до порожнього: відсутнє ≡ null ≡ ""
const clr = (t = {}) => ed("relabel", { node: "n1", field: "label", next: "", ...t });
add("Ф4 очищення next:\"\": поле відсутнє — true", clr(), v3([fl([{ id: "n1" }])]), true);
add("Ф4 очищення next:\"\": поле null — true", clr(), v3([fl([{ id: "n1", label: null }])]), true);
add("Ф4 очищення next:\"\": поле \"\" — true", clr(), v3([fl([{ id: "n1", label: "" }])]), true);
add("Ф4 очищення next:\"\": поле непорожнє — false", clr(), v3([fl([{ id: "n1", label: "X" }])]), false);
add("Ф4 очищення next:null: поле відсутнє — true", clr({ next: null }), v3([fl([{ id: "n1" }])]), true);
add("Ф4 очищення: вузла нема — false", clr(), v3([fl()]), false);
// kind ребра: за замовчуванням go (null/відсутній), але "" — не go
const rk = (next) => ed("relabel", { edge: e_ab, field: "kind", next });
add("Ф4 kind: відсутній ≡ go — true", rk("go"), v3([fl([], [{ from: "a", to: "b" }])]), true);
add("Ф4 kind: null ≡ go — true", rk("go"), v3([fl([], [{ from: "a", to: "b", kind: null }])]), true);
add("Ф4 kind: \"\" ≠ go — false", rk("go"), v3([fl([], [{ from: "a", to: "b", kind: "" }])]), false);
add("Ф4 kind: back ≠ go — false", rk("go"), v3([fl([], [{ from: "a", to: "b", kind: "back" }])]), false);
add("Ф4 kind: відсутній, next back — false", rk("back"), v3([fl([], [{ from: "a", to: "b" }])]), false);

/* ═══ Ф5: redirect зі станом; add-state; remove-node зі станом; rename/move ═══ */
const rdSt = (state) => ed("redirect", { edge: e_ab, end: "to", to: { node: "c", state } });
add("Ф5 redirect до c#st1: у файлі c#st1 — true", rdSt("st1"), v3([fl([], [{ from: "a", to: "c#st1" }])]), true);
add("Ф5 redirect до c#st1: у файлі c — false", rdSt("st1"), v3([fl([], [{ from: "a", to: "c" }])]), false);
add("Ф5 redirect до c (state null): у файлі c#st1 — false", rdSt(null), v3([fl([], [{ from: "a", to: "c#st1" }])]), false);
add("Ф5 redirect до c (state \"\"): у файлі c — true", rdSt(""), v3([fl([], [{ from: "a", to: "c" }])]), true);
add("Ф5 redirect: state не рядок (1) — недійсна ціль — false", rdSt(1), v3([fl([], [{ from: "a", to: "c#1" }])]), false);
add("Ф5 add-state: стан на ІНШОМУ вузлі — false", ed("add-state", { node: "n1", state: "st1" }), v3([fl([{ id: "n1" }, { id: "n2", states: [{ id: "st1" }] }])]), false);
const rmS = (extra = {}) => ed("remove-node", { node: "n1", state: "st1", ...extra });
add("Ф5 remove-node зі станом: стан removing — true", rmS(), v3([fl([{ id: "n1", states: [{ id: "st1", removing: true }] }])]), true);
add("Ф5 remove-node зі станом: стану нема — true", rmS(), v3([fl([{ id: "n1", states: [] }])]), true);
add("Ф5 remove-node зі станом: стан є без removing — false", rmS(), v3([fl([{ id: "n1", states: [{ id: "st1" }] }])]), false);
add("Ф5 remove-node зі станом: вузол removing, стан — ні — false", rmS(), v3([fl([{ id: "n1", removing: true, states: [{ id: "st1" }] }])]), false);
add("Ф5 remove-node: state null — це ВЕСЬ вузол: вузол є без removing — false", ed("remove-node", { node: "n1", state: null }), v3([fl([{ id: "n1" }])]), false);
add("Ф5 remove-node: state null, вузол removing — true", ed("remove-node", { node: "n1", state: null }), v3([fl([{ id: "n1", removing: true }])]), true);
add("Ф5 remove-node: state \"\" — недійсна ціль — false", ed("remove-node", { node: "n1", state: "" }), v3([fl([{ id: "n1" }])]), false);
add("Ф5 move-flow: parent у цілі відсутній, у флоу нема — true", ed("move-flow", { flow: "f", after: null }), v3([fl()]), true);
add("Ф5 move-flow: parent у цілі відсутній, у флоу p — false", ed("move-flow", { flow: "f", after: null }), v3([fl([], [], { parent: "p" })]), false);
add("Ф5 move-flow: parent null у цілі, у флоу нема — true", ed("move-flow", { flow: "f", parent: null }), v3([fl()]), true);
add("Ф5 rename-flow: next \"\" ≡ title відсутній — true", ed("rename-flow", { flow: "f", next: "" }), v3([{ id: "f", nodes: [], edges: [] }]), true);
add("Ф5 rename-flow: next null ≡ title \"\" — true", ed("rename-flow", { flow: "f", next: null }), v3([fl([], [], { title: "" })]), true);
add("Ф5 rename-flow: флоу нема — false", ed("rename-flow", { flow: "zz", next: "" }), v3([fl()]), false);

/* ═══ Ф6: дублі id — перемагає перший ═══ */
add("Ф6 дубль id флоу: перший виграє (вузол лише в другому) — false", ed("add-screen", { node: "n1" }), v3([fl([]), fl([{ id: "n1" }])]), false);
add("Ф6 дубль id флоу: перший виграє (вузол у першому) — true", ed("add-screen", { node: "n1" }), v3([fl([{ id: "n1" }]), fl([])]), true);
add("Ф6 дубль id вузла: перший без removing — false", ed("remove-node", { node: "n1" }), v3([fl([{ id: "n1" }, { id: "n1", removing: true }])]), false);
add("Ф6 дубль id вузла: перший removing — true", ed("remove-node", { node: "n1" }), v3([fl([{ id: "n1", removing: true }, { id: "n1" }])]), true);
add("Ф6 дубль id флоу, remove-flow: перший removing — true", ed("remove-flow", { flow: "f" }), v3([fl([], [], { removing: true }), fl()]), true);

/* ═══ Ф7: відсутні id не збігаються з відсутніми ═══ */
add("Ф7 add-flow {} проти флоу без id — false", ed("add-flow", {}), v3([{ nodes: [], edges: [] }]), false);
add("Ф7 add-flow {flow:\"\"} проти флоу з id \"\" — false", ed("add-flow", { flow: "" }), v3([{ id: "", nodes: [] }]), false);
add("Ф7 add-screen {} проти вузла без id — false", ed("add-screen", {}), v3([fl([{ label: "X" }])]), false);
add("Ф7 add-edge {edge:{}} проти ребра без from/to — false", ed("add-edge", { edge: {} }), v3([fl([], [{ label: "X" }])]), false);
add("Ф7 add-state {} проти стану без id — false", ed("add-state", {}), v3([fl([{ states: [{}] }])]), false);
add("Ф7 add-state {node} без state проти стану без id — false", ed("add-state", { node: "n1" }), v3([fl([{ id: "n1", states: [{}] }])]), false);
add("Ф7 extract {} — false", ed("extract", {}), v3([fl([{ kind: "sub" }])]), false);
add("Ф7 remove-node {} — false (ціль без id не «зникла»)", ed("remove-node", {}), v3([fl([{ label: "X" }])]), false);
add("Ф7 remove-edge {edge:{}} — false", ed("remove-edge", { edge: {} }), v3([fl()]), false);
add("Ф7 remove-edge без edge — false", ed("remove-edge", {}), v3([fl()]), false);
add("Ф7 remove-flow {} — false", ed("remove-flow", {}), v3([fl()]), false);
add("Ф7 relabel {field,next} без цілі — false", ed("relabel", { field: "label", next: "" }), v3([fl([{ id: "n1" }])]), false);
add("Ф7 anat без page/layer/text — false", ed("anat", {}), v3([], { home: { anat: [{ draft: true }] } }), false);
add("Ф7 anat remove без page — false", ed("anat", { remove: true }), v3([], { home: { anat: [] } }), false);
add("Ф7 move-flow {} — false", ed("move-flow", {}), v3([{ nodes: [] }]), false);
add("Ф7 rename-flow {} — false", ed("rename-flow", { next: "" }), v3([{ nodes: [] }]), false);
add("Ф7 edit.flow відсутній, remove-node — false", { ...ed("remove-node", { node: "x" }), flow: undefined }, v3([fl()]), false);
add("Ф7 edit.flow відсутній, add-screen у флоу без id — false", { ...ed("add-screen", { node: "n1" }), flow: undefined }, v3([{ nodes: [{ id: "n1" }] }]), false);

/* ═══ Ф8: «removing» — лише булеве true; те саме для anat.remove ═══ */
for (const [lab, v] of [["\"true\"", "true"], ["1", 1], ["{}", {}], ["[]", []]]) {
  add(`Ф8 remove-node: removing ${lab} — false`, ed("remove-node", { node: "x" }), v3([fl([{ id: "x", removing: v }])]), false);
}
add("Ф8 remove-edge: removing \"true\" — false", ed("remove-edge", { edge: e_ab }), v3([fl([], [{ from: "a", to: "b", removing: "true" }])]), false);
add("Ф8 remove-flow: removing 1 — false", ed("remove-flow", { flow: "f" }), v3([fl([], [], { removing: 1 })]), false);
add("Ф8 remove-node зі станом: removing 1 на стані — false", ed("remove-node", { node: "n1", state: "st1" }), v3([fl([{ id: "n1", states: [{ id: "st1", removing: 1 }] }])]), false);
add("Ф8 anat remove:1, пункту нема — false (не remove)", an({ remove: 1 }), v3([], { home: { anat: [] } }), false);
add("Ф8 anat remove:\"true\", пункту нема — false", an({ remove: "true" }), v3([], { home: { anat: [] } }), false);
add("Ф8 anat remove:1, пункт є — true (як звичайна)", an({ remove: 1 }), v3([], { home: { anat: [{ layer: "inplace", text: "X" }] } }), true);
add("Ф8 anat remove:true, пункт removing:1 — false", an({ remove: true }), v3([], { home: { anat: [{ layer: "inplace", text: "X", removing: 1 }] } }), false);
add("Ф8 anat remove:false, пункту нема — false", an({ remove: false }), v3([], { home: { anat: [] } }), false);

/* ═══ Ф9: суворість типів ═══ */
add("Ф9 relabel next:1 проти підпису \"1\" — false", ed("relabel", { node: "n1", field: "label", next: 1 }), v3([fl([{ id: "n1", label: "1" }])]), false);
add("Ф9 relabel next:\"1\" проти підпису 1 — false", ed("relabel", { node: "n1", field: "label", next: "1" }), v3([fl([{ id: "n1", label: 1 }])]), false);
add("Ф9 relabel next:0 проти відсутнього — false", ed("relabel", { node: "n1", field: "label", next: 0 }), v3([fl([{ id: "n1" }])]), false);
add("Ф9 relabel next:false проти відсутнього — false", ed("relabel", { node: "n1", field: "label", next: false }), v3([fl([{ id: "n1" }])]), false);
add("Ф9 rename-flow next:1 проти title \"1\" — false", ed("rename-flow", { flow: "f", next: 1 }), v3([fl([], [], { title: "1" })]), false);
add("Ф9 {version:true} — false", ed("add-flow", { flow: "f" }), { version: true, pages: {}, flows: [fl()] }, false);
add("Ф9 {version:\"3\"} — false", ed("add-flow", { flow: "f" }), { version: "3", pages: {}, flows: [fl()] }, false);
add("Ф9 {version:4} — false", ed("add-flow", { flow: "f" }), { version: 4, pages: {}, flows: [fl()] }, false);
add("Ф9 {version:3.0} — true (JSON-число 3)", ed("add-flow", { flow: "f" }), { version: 3.0, pages: {}, flows: [fl()] }, true);
add("Ф9 {version:3} але flows не список — false", ed("add-flow", { flow: "f" }), { version: 3, pages: {}, flows: "f" }, false);
add("Ф9 id флоу в правці число 1 проти \"1\" — false", ed("add-flow", { flow: 1 }), v3([{ id: "1", nodes: [] }]), false);
add("Ф9 id флоу в правці \"1\" проти 1 — false", ed("add-flow", { flow: "1" }), v3([{ id: 1, nodes: [] }]), false);
add("Ф9 id вузла 1 проти \"1\" — false", ed("add-screen", { node: 1 }), v3([fl([{ id: "1" }])]), false);
add("Ф9 edit.flow 1 проти флоу \"1\" — false", { ...ed("add-screen", { node: "n1" }), flow: 1 }, v3([{ id: "1", nodes: [{ id: "n1" }] }]), false);
const ovBase = (o) => ({ ...rlE2(), ...o });
function rlE2() { return ed("relabel", { edge: e_ab, field: "label", next: "Далі" }); }
const rawDone = v3([fl([], [{ from: "a", to: "b", label: "Готово" }])]);
const ovLater = ed("relabel", { edge: e_ab, field: "label", next: "Готово" }, { id: "fe_bbbbbb", n: 2 });
add("Ф9 перекриття: edit.n цілий — true (контроль)", ovBase({}), rawDone, true, [ovBase({}), ovLater]);
add("Ф9 перекриття: edit.n \"1\" — false (не ціле)", ovBase({ n: "1" }), rawDone, false, [ovBase({ n: "1" }), ovLater]);
add("Ф9 перекриття: edit.n true — false", ovBase({ n: true }), rawDone, false, [ovBase({ n: true }), ovLater]);
add("Ф9 перекриття: edit.n відсутній — false", ovBase({ n: undefined }), rawDone, false, [ovBase({ n: undefined }), ovLater]);
add("Ф9 перекриття: edit.n 1.5 — false", ovBase({ n: 1.5 }), rawDone, false, [ovBase({ n: 1.5 }), ovLater]);
add("Ф9 перекриття: пізніший n \"2\" — false", ovBase({}), rawDone, false, [ovBase({}), { ...ovLater, n: "2" }]);
add("Ф9 перекриття: пізніший n 2.5 — false", ovBase({}), rawDone, false, [ovBase({}), { ...ovLater, n: 2.5 }]);
add("Ф9 перекриття: пізніший n true — false (true > 0)", ovBase({ n: 0 }), rawDone, false, [ovBase({ n: 0 }), { ...ovLater, n: true }]);
add("Ф9 перекриття: пізніший n відсутній — false", ovBase({}), rawDone, false, [ovBase({}), { ...ovLater, n: undefined }]);
add("Ф9 перекриття: рівний n — false", ovBase({}), rawDone, false, [ovBase({}), { ...ovLater, n: 1 }]);
add("Ф9 перекриття: раніший запис ІНШОГО виду (remove-edge) — false", ovBase({}), rawDone, false,
  [ovBase({}), { ...ovLater, kind: "remove-edge", target: { edge: e_ab } }]);
add("Ф9 перекриття: пізніший запис без target — false", ovBase({}), rawDone, false, [ovBase({}), { ...ovLater, target: null }]);
add("Ф9 перекриття: edits не список (рядок) — false", ovBase({}), rawDone, false, "ab");
add("Ф9 перекриття: edits обʼєкт — false", ovBase({}), rawDone, false, {});
add("Ф9 перекриття: edits зі сміттям (null, число, рядок) — true, коли є справжній пізніший", ovBase({}), rawDone, true, [null, 5, "x", [], ovLater]);

/* ═══ Ф10: точні рядки — без нормалізації ═══ */
const nfc = "é", nfd = "é";
add("Ф10 NFC проти NFD — false", ed("relabel", { node: "n1", field: "label", next: nfc }), v3([fl([{ id: "n1", label: nfd }])]), false);
add("Ф10 NFD проти NFD — true", ed("relabel", { node: "n1", field: "label", next: nfd }), v3([fl([{ id: "n1", label: nfd }])]), true);
add("Ф10 регістр відрізняється — false", ed("relabel", { node: "n1", field: "label", next: "Далі" }), v3([fl([{ id: "n1", label: "далі" }])]), false);
add("Ф10 кінцевий пробіл — false", ed("relabel", { node: "n1", field: "label", next: "Далі" }), v3([fl([{ id: "n1", label: "Далі " }])]), false);
add("Ф10 id вузла з іншим регістром — false", ed("add-screen", { node: "N1" }), v3([fl([{ id: "n1" }])]), false);
add("Ф10 id вузла NFC проти NFD — false", ed("add-screen", { node: nfc }), v3([fl([{ id: nfd }])]), false);
add("Ф10 anat: text з кінцевим пробілом — false", an({ text: "X " }), v3([], { home: { anat: [{ layer: "inplace", text: "X" }] } }), false);
add("Ф10 rename-flow: кінцевий пробіл — false", ed("rename-flow", { flow: "f", next: "Нова " }), v3([fl([], [], { title: "Нова" })]), false);

/* ═══ Ф11: сміття у структурі ═══ */
for (const [lab, junk] of [["рядок", "x"], ["обʼєкт", {}], ["число", 5], ["null", null]]) {
  add(`Ф11 nodes — ${lab}: add-screen — false`, ed("add-screen", { node: "n1" }), v3([{ id: "f", nodes: junk, edges: [] }]), false);
  add(`Ф11 edges — ${lab}: add-edge — false`, ed("add-edge", { edge: e_ab }), v3([{ id: "f", nodes: [], edges: junk }]), false);
  add(`Ф11 states — ${lab}: add-state — false`, ed("add-state", { node: "n1", state: "st1" }), v3([fl([{ id: "n1", states: junk }])]), false);
}
add("Ф11 null/число/рядок у nodes пропускаються — true", ed("add-screen", { node: "n1" }), v3([fl([null, 5, "x", [], { id: "n1" }])]), true);
add("Ф11 null/число у edges пропускаються — true", ed("add-edge", { edge: e_ab }), v3([fl([], [null, 5, { from: "a", to: "b" }])]), true);
add("Ф11 null/число у states пропускаються — true", ed("add-state", { node: "n1", state: "st1" }), v3([fl([{ id: "n1", states: [null, 7, { id: "st1" }] }])]), true);
add("Ф11 null у flows пропускається — true", ed("add-flow", { flow: "g" }), v3([null, 5, "x", g2()]), true);
add("Ф11 pages — список: anat — false", an(), v3([], []), false);
add("Ф11 pages — список з ключем-рядком: anat — false", an({ page: "0" }), v3([], [{ anat: [{ layer: "inplace", text: "X" }] }]), false);
add("Ф11 pages — null: anat remove з валідною ціллю — true (пункту нема)", an({ remove: true }), { version: 3, pages: null, flows: [] }, true);
add("Ф11 pages без ключа: anat — false", an(), { version: 3, flows: [] }, false);
add("Ф11 anat — рядок: anat — false", an(), v3([], { home: { anat: "X" } }), false);
add("Ф11 anat — обʼєкт: anat — false", an(), v3([], { home: { anat: {} } }), false);
add("Ф11 сторінка — null: anat — false", an(), v3([], { home: null }), false);
add("Ф11 anat з null-елементами: пункт є — true", an(), v3([], { home: { anat: [null, 5, { layer: "inplace", text: "X" }] } }), true);
add("Ф11 назва сторінки constructor — false", an({ page: "constructor" }), v3([], {}), false);
add("Ф11 назва сторінки __proto__ — false", an({ page: "__proto__" }), v3([], {}), false);
add("Ф11 raw — масив — false", ed("add-flow", { flow: "f" }), [fl()], false);
add("Ф11 raw — рядок — false", ed("add-flow", { flow: "f" }), "x", false);
add("Ф11 raw — число — false", ed("add-flow", { flow: "f" }), 3, false);
for (const k of KINDS.filter((x) => x !== "note")) {
  add(`Ф11 target null: ${k} — false`, ed(k, null), v3([fl([{ id: "n1" }], [{ from: "a", to: "b" }])]), false);
  add(`Ф11 target масив: ${k} — false`, ed(k, []), v3([fl([{ id: "n1" }], [{ from: "a", to: "b" }])]), false);
  add(`Ф11 target рядок: ${k} — false`, ed(k, "x"), v3([fl([{ id: "n1" }], [{ from: "a", to: "b" }])]), false);
}
add("Ф11 note: target null — true", ed("note", null), v3([fl()]), true);
add("Ф11 edit — null: false (не кидає)", null, v3([fl()]), false);
add("Ф11 edit — рядок: false", "x", v3([fl()]), false);
add("Ф11 edit — масив: false", [], v3([fl()]), false);
add("Ф11 невідомий вид — false", { ...ed("add-flow", { flow: "f" }), kind: "teleport" }, v3([fl()]), false);
add("Ф11 вид — не рядок — false", { ...ed("add-flow", { flow: "f" }), kind: 5 }, v3([fl()]), false);
add("Ф11 вид __proto__ — false", { ...ed("add-flow", { flow: "f" }), kind: "__proto__" }, v3([fl()]), false);

/* ═══ Ф12 (re-review Т-Б3): межі правила «перекрито пізнішим redirect» і relabel з edge: null ═══ */
add("Ф3 remove-edge: ребро ще є без removing, пізніший redirect його — false (redirect не рятує існувальне ребро)", ed("remove-edge", { edge: e_ab }), v3([fl([], [{ from: "a", to: "b" }])]), false,
  [ed("remove-edge", { edge: e_ab }), rdLater()]);
add("Ф3 edit.n — рядок \"1\", ребра нема, пізніший redirect n:2 — false (n мусить бути цілим)", ed("relabel", { edge: e_ab, field: "label", next: "Далі" }, { n: "1" }), rawMoved, false, [rlE, rdLater()].map((x, i) => (i === 0 ? { ...x, n: "1" } : x)));
add("Ф3 relabel {edge: null, node}: падає в гілку вузла — true", ed("relabel", { edge: null, node: "n1", field: "label", next: "Вхід" }), v3([fl([{ id: "n1", label: "Вхід" }])]), true);
add("Ф3 relabel {edge: null, node}: падає в гілку вузла, підпис інший — false", ed("relabel", { edge: null, node: "n1", field: "label", next: "Вхід" }), v3([fl([{ id: "n1", label: "Home" }])]), false);
/* ═══ Ф13 (ревʼю Т-Б5b): `edgeIn` ТОЧНИЙ за `el` — порожній `el` посилання ≡ ребро БЕЗ `el`, а не «будь-яке ребро from→to» ═══ */
add("Ф13 add-edge: ref без el, у файлі лише ребро з el:go — false (інше ребро, не наше)", ed("add-edge", { edge: { from: "a", to: "b" } }), v3([fl([], [{ from: "a", to: "b", el: "go", label: "Go" }])]), false);
add("Ф13 add-edge: ref з el:go, у файлі ребро з el:go — true", ed("add-edge", { edge: { from: "a", to: "b", el: "go" } }), v3([fl([], [{ from: "a", to: "b", el: "go" }])]), true);
add("Ф13 add-edge: ref el:null ≡ ребро з el:\"\" — true", ed("add-edge", { edge: { from: "a", to: "b", el: null } }), v3([fl([], [{ from: "a", to: "b", el: "" }])]), true);
add("Ф13 add-edge: ref без el, у файлі є і ребро з el:go, і ребро без el — true (наше знайдено)", ed("add-edge", { edge: { from: "a", to: "b" } }),
  v3([fl([], [{ from: "a", to: "b", el: "go" }, { from: "a", to: "b", draft: true }])]), true);
add("Ф13 relabel ребра: ref без el, значення збігається в ребра з el:go — false (інше ребро)", rl({ edge: { from: "a", to: "b" }, field: "label", next: "Далі" }),
  v3([fl([], [{ from: "a", to: "b", el: "go", label: "Далі" }])]), false);
add("Ф13 remove-edge: ref без el, у файлі лише ребро з el:go без removing — true (ребра з таким ref нема)", ed("remove-edge", { edge: { from: "a", to: "b" } }),
  v3([fl([], [{ from: "a", to: "b", el: "go" }])]), true);
// Ф14 (Т-Б21e, D8): `add-screen` із вільним розміщенням — `target` без `edge`, вузол-чернетка в клітинці без ребра
const freeScreen = (o = {}) => ed("add-screen", { node: "n1", page: "home", name: null, ...o });
add("Ф14 add-screen без ребра (cell без from): вузол є — true", freeScreen(), v3([fl([{ id: "n1", page: "home", pos: { col: 3, row: 1 }, draft: true }])]), true);
add("Ф14 add-screen без ребра: вузла нема — false", freeScreen(), v3([fl([{ id: "n2", page: "home", draft: true }])]), false);
add("Ф14 add-screen без ребра, за назвою: вузол є — true", freeScreen({ page: null, name: "Чек" }), v3([fl([{ id: "n1", label: "Чек", draft: true }])]), true);
// охоронець повноти: кожен вид має випадок «так», усі, крім note, — і «ні»
for (const k of KINDS) {
  if (!cases.some((c) => c.edit?.kind === k && c.expect === true)) throw new Error("немає випадку «так» для " + k);
  if (k !== "note" && !cases.some((c) => c.edit?.kind === k && c.expect === false)) throw new Error("немає випадку «ні» для " + k);
}
writeFileSync(new URL("./flow-edit-landed.json", import.meta.url), JSON.stringify(cases, null, 1) + "\n");
console.log(cases.length);
