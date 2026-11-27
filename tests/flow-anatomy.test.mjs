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
