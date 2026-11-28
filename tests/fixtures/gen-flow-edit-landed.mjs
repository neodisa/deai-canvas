// Генератор спільної фікстури `landed`: tests/fixtures/gen-flow-edit-landed.mjs → tests/fixtures/flow-edit-landed.json
import { writeFileSync } from "node:fs";

const KINDS = ["add-flow", "add-screen", "add-edge", "add-state", "add-decision", "extract", "redirect", "relabel", "rename-flow",
  "move-flow", "remove-node", "remove-edge", "remove-flow", "anat", "note"];
const v3 = (flows, pages = {}) => ({ version: 3, pages, flows });
const fl = (nodes = [], edges = [], extra = {}) => ({ id: "f", title: "F", nodes, edges, ...extra });
const ed = (kind, target, o = {}) => ({ id: "fe_aaaaaa", n: 1, kind, flow: "f", target, status: "new", replies: [], ...o });
const cases = [];
const add = (name, edit, raw, expect, edits) => cases.push({ name, edit, raw, expect, ...(edits ? { edits } : {}) });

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

// охоронець повноти: кожен вид має випадок «так», усі, крім note, — і «ні»
for (const k of KINDS) {
  if (!cases.some((c) => c.edit.kind === k && c.expect === true)) throw new Error("немає випадку «так» для " + k);
  if (k !== "note" && !cases.some((c) => c.edit.kind === k && c.expect === false)) throw new Error("немає випадку «ні» для " + k);
}
writeFileSync(new URL("./flow-edit-landed.json", import.meta.url), JSON.stringify(cases, null, 1) + "\n");
console.log(cases.length);
