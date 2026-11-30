import assert from "node:assert/strict";
import test from "node:test";
import { readFlows } from "../app/flow-model.js";
import { anatomyOf, LAYERS } from "../app/flow-anatomy.js";

const PAGES = [{ id: "home", name: "Home" }, { id: "add", name: "Add" }, { id: "set", name: "Settings" }];
const parsed = readFlows({ version: 3, pages: { home: { data: ["balance", "transactions[]"] } }, flows: [{ id: "f",
  nodes: [{ id: "h", page: "home" }, { id: "a", page: "add" }, { id: "s", page: "set" }],
  edges: [{ from: "h", to: "a", el: "add", label: "Add transaction" }, { from: "h", to: "s", kind: "when", when: "сесія скінчилась" },
          { from: "a", to: "h", el: "cancel", kind: "back", label: "Cancel" }] }] }, PAGES);
const flow = parsed.flows[0];
const geoH = { flow: { add: { r: [0, 0, 1, 1], role: "" }, sort: { r: [0, 0, 1, 1], role: "inplace" },
                       more: { r: [0, 0, 1, 1], role: "" }, q: { r: [0, 0, 1, 1], role: "input" } } };

test("пʼять шарів у фіксованому порядку", () => {
  assert.deepEqual(LAYERS, ["data", "input", "go", "inplace", "exit"]);
});

test("екран із даними, полем, переходами, дією на місці", () => {
  const an = anatomyOf(flow, { node: "h", state: null }, geoH, parsed.pages.home);
  assert.deepEqual(an.data.map((x) => x.text), ["balance", "transactions[]"]);
  assert.deepEqual(an.input.map((x) => x.el), ["q"]);
  assert.deepEqual(an.inplace.map((x) => x.el), ["sort"]);
  const go = an.go.map((x) => `${x.type}:${x.text}${x.nowhere ? "!" : ""}`);
  assert.deepEqual(go, ["edge:Add transaction", "el:more!", "when:сесія скінчилась"]);
  assert.deepEqual(an.exit, []);
});

test("ребро back — у «Вихід», навіть без геометрії", () => {
  const an = anatomyOf(flow, { node: "a", state: null }, null, undefined);
  assert.deepEqual(an.exit.map((x) => x.text), ["Cancel"]);
  assert.deepEqual(an.go, []);
});

test("gesture ребра іде в рядок переходу; без жесту поля немає; невідоме значення — рядком", () => {
  const p = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "h", page: "home" }, { id: "a", page: "add" }, { id: "s", page: "set" }],
    edges: [{ from: "h", to: "a", el: "add", label: "Add", gesture: "context" }, { from: "h", to: "s", label: "Settings" },
            { from: "h", to: "s", label: "Hold", gesture: "longpress" }] }] }, PAGES);
  const go = anatomyOf(p.flows[0], { node: "h", state: null }, null, undefined).go;
  assert.deepEqual(go.map((x) => [x.text, x.gesture ?? null]), [["Add", "context"], ["Settings", null], ["Hold", "longpress"]]);
});

test("без геометрії — лише ребра, без «нікуди не веде»", () => {
  const an = anatomyOf(flow, { node: "h", state: null }, null, parsed.pages.home);
  assert.ok(an.go.every((x) => !x.nowhere));
  assert.deepEqual(an.input, []);
});

test("pages.<id>.anat і чужі поля не ламають; елемент ролі exit без ребра — у «Вихід»; сторінка без даних", () => {
  const info = { ...parsed.pages.home, anat: [{ type: "x" }], draft: true };
  const geo = { flow: { bye: { r: [0, 0, 1, 1], role: "exit" }, odd: { r: [0, 0, 1, 1], role: "weird" } } };
  const an = anatomyOf(flow, { node: "h", state: null }, geo, info);
  assert.deepEqual(an.data.map((x) => x.text), ["balance", "transactions[]"]);
  assert.deepEqual(an.exit.map((x) => x.el), ["bye"]);
  assert.ok(an.go.some((x) => x.el === "odd" && x.nowhere));
  assert.deepEqual(anatomyOf(flow, { node: "h", state: null }, { flow: null }, {}).data, []);
});

test("елемент, з якого є ребро, не дублюється; ребро несе індекс і ціль", () => {
  const an = anatomyOf(flow, { node: "h", state: null }, geoH, parsed.pages.home);
  assert.equal(an.go.filter((x) => x.el === "add").length, 1);
  const add = an.go.find((x) => x.el === "add");
  assert.equal(add.edge, 0);
  assert.deepEqual(add.to, { node: "a", state: null });
});

test("ребра стану не змішуються з ребрами екрана", () => {
  const p = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "h", page: "home", states: [{ id: "empty", state: { empty: "1" }, label: "Empty" }] }, { id: "a", page: "add" }],
    edges: [{ from: "h", to: "a", label: "Screen" }, { from: "h#empty", to: "a", label: "FromState" }] }] }, PAGES);
  assert.equal(p.problems?.length ?? 0, 0, JSON.stringify(p.problems));
  const f = p.flows[0];
  assert.deepEqual(anatomyOf(f, { node: "h", state: null }, null, undefined).go.map((x) => x.text), ["Screen"]);
  assert.deepEqual(anatomyOf(f, { node: "h", state: "empty" }, null, undefined).go.map((x) => x.text), ["FromState"]);
});

const mk = (edges, nodes = [{ id: "h", page: "home", states: [{ id: "empty", state: { empty: "1" }, label: "Empty" }] }, { id: "a", page: "add" }]) =>
  readFlows({ version: 3, flows: [{ id: "f", nodes, edges }] }, PAGES).flows[0];
const V = { node: "h", state: null };
const g = (o) => ({ flow: Object.fromEntries(Object.entries(o).map(([k, role]) => [k, { r: null, role }])) });

test("ребро в стан: to:a#empty → {node, state}", () => {
  const f = mk([{ from: "a", to: "h#empty", label: "L" }]);
  assert.deepEqual(anatomyOf(f, { node: "a", state: null }, null, undefined).go[0].to, { node: "h", state: "empty" });
});

test("when із el — клік-ребро (не when-рядок), несе when; елемент не дублюється", () => {
  const f = mk([{ from: "h", to: "a", kind: "when", when: "X", el: "btn", label: "B" }]);
  const go = anatomyOf(f, V, g({ btn: "" }), undefined).go;
  assert.equal(go.length, 1);
  assert.deepEqual(go[0], { type: "edge", text: "B", edge: 0, to: { node: "a", state: null }, el: "btn", when: "X" });
});

test("when без el — рядок when без поля when на ребрі", () => {
  const f = mk([{ from: "h", to: "a", kind: "when", when: "X" }]);
  assert.deepEqual(anatomyOf(f, V, null, undefined).go, [{ type: "when", text: "X", edge: 0, to: { node: "a", state: null } }]);
});

test("підпис ребра: label → el → порожньо", () => {
  const f = mk([{ from: "h", to: "a", el: "add" }, { from: "h", to: "a" }]);
  assert.deepEqual(anatomyOf(f, V, null, undefined).go.map((x) => x.text), ["add", ""]);
});

test("back з el: елемент у «Вихід» ребром, а не «нікуди не веде»", () => {
  const f = mk([{ from: "h", to: "a", kind: "back", el: "cancel", label: "Cancel" }]);
  const an = anatomyOf(f, V, g({ cancel: "" }), undefined);
  assert.deepEqual(an.exit.map((x) => x.text), ["Cancel"]);
  assert.deepEqual(an.go, []);
});

test("повна форма: input, nowhere, індекс третього (back) ребра", () => {
  const f = mk([{ from: "h", to: "a", label: "One" }, { from: "h", to: "a", label: "Two" }, { from: "h", to: "a", kind: "back", label: "Back" }]);
  const an = anatomyOf(f, V, g({ q: "input", free: "" }), undefined);
  assert.deepEqual(an.input, [{ type: "el", text: "q", el: "q" }]);
  assert.deepEqual(an.go.filter((x) => x.nowhere), [{ type: "el", text: "free", el: "free", nowhere: true }]);
  assert.equal(an.exit[0].edge, 2);
});

test("input-with-edge: елемент ролі input із вихідним ребром — лише клік-рядок у «go», не в «input»", () => {
  const f = mk([{ from: "h", to: "a", el: "q", label: "Search" }]);
  const an = anatomyOf(f, V, g({ q: "input" }), undefined);
  assert.deepEqual(an.input, []);
  assert.deepEqual(an.go.map((x) => x.el), ["q"]);
});

test("data: нерядки й порожні відсіюються", () => {
  assert.deepEqual(anatomyOf(flow, V, null, { data: [1, null, "", "ok"] }).data.map((x) => x.text), ["ok"]);
});

test("geo.flow-масив — це «без геометрії»; vertex без вузла не падає", () => {
  const an = anatomyOf(flow, { node: "h", state: null }, { flow: [{ role: "input" }] }, undefined);
  assert.deepEqual(an.input, []);
  assert.ok(an.go.every((x) => !x.nowhere));
  assert.doesNotThrow(() => anatomyOf(flow, undefined, null, undefined));
});

// ═══ Т-Б2: пункти власника (pages.anat) ═══

test("б: пункти власника з pages.anat — у своєму шарі, після виведених; draft/removing несуться; для стану-URL їх немає", () => {
  const p = readFlows({ version: 3, pages: { home: { data: ["balance"], anat: [{ layer: "inplace", text: "перемкнути мову", draft: true },
    { layer: "go", text: "Експорт", removing: true }] } }, flows: [{ id: "f", nodes: [{ id: "h", page: "home", states: [{ id: "u", state: { e: "1" } }] },
    { id: "a", page: "add" }], edges: [{ from: "h", to: "a", el: "add", label: "Add" }] }] }, PAGES);
  const an = anatomyOf(p.flows[0], { node: "h", state: null }, geoH, p.pages.home);
  assert.deepEqual(an.inplace.map((x) => [x.type, x.text, x.draft === true]), [["el", "sort", false], ["anat", "перемкнути мову", true]]);
  assert.deepEqual(an.go.at(-1), { type: "anat", text: "Експорт", draft: false, removing: true, anat: 1 });
  assert.deepEqual(an.data.map((x) => x.type), ["data"], "пункт власника не дублюється в шарі даних");
  assert.deepEqual(anatomyOf(p.flows[0], { node: "h", state: "u" }, geoH, p.pages.home).inplace.filter((x) => x.type === "anat"), []);
});

test("б: стан-сторінка має свої пункти (pageInfo стану); стан-чернетка — ні; сміття в anat пропускається", () => {
  const p = readFlows({ version: 3, pages: { set: { anat: [{ layer: "exit", text: "Закрити" }] } }, flows: [{ id: "f",
    nodes: [{ id: "h", page: "home", states: [{ id: "pg", page: "set" }, { id: "dr", label: "Чернетка", draft: true }] }], edges: [] }] }, PAGES);
  const f = p.flows[0];
  assert.deepEqual(anatomyOf(f, { node: "h", state: "pg" }, null, p.pages.set).exit.map((x) => [x.type, x.text]), [["anat", "Закрити"]]);
  assert.deepEqual(anatomyOf(f, { node: "h", state: "dr" }, null, p.pages.set).exit, [], "стан-чернетка не бере пунктів");
  const junk = { anat: [null, { layer: "nope", text: "x" }, { layer: "go", text: "" }, { layer: "go", text: "ok" }] };
  assert.deepEqual(anatomyOf(f, { node: "h", state: null }, null, junk).go.map((x) => x.text), ["ok"]);
});

import { LAYER_META as LM2, LAYERS as LAYERS2 } from "../app/flow-anatomy.js";
test("P18: LAYER_META покриває рівно п’ять шарів у порядку LAYERS", () => {
  assert.deepEqual(Object.keys(LM2), LAYERS2);
});
