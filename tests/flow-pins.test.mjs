import assert from "node:assert/strict";
import test from "node:test";
import { readFlows } from "../app/flow-model.js";
import { flowsShowing, stateFrames } from "../app/flow-pins.js";
import { pinTarget } from "../app/overview-pins.js";

const PAGES = ["welcome", "signup", "signup-taken", "home"].map((id) => ({ id, name: id }));
const parsed = readFlows({ version: 3, flows: [
  { id: "f", nodes: [{ id: "a", page: "welcome" },
    { id: "b", page: "signup", states: [{ id: "taken", page: "signup-taken" }, { id: "err", state: { error: "1" } }] }], edges: [] },
  { id: "g", nodes: [{ id: "x", page: "signup" }, { id: "y", page: "home", state: { s: "empty" } }], edges: [] }] }, PAGES);
const tg = (version, url = "") => pinTarget({ meta: { version, url } });

test("flowsShowing: сторінка на кількох вузлах і флоу; відкритий флоу першим", () => {
  assert.deepEqual(flowsShowing(parsed, tg("1/signup")), [{ flowId: "f", ref: "b" }, { flowId: "g", ref: "x" }]);
  assert.deepEqual(flowsShowing(parsed, tg("1/signup"), "g")[0], { flowId: "g", ref: "x" });
});

test("flowsShowing: стан-сторінка й стан-параметри знаходяться як `вузол#стан`", () => {
  // Фікстура: стан-параметри мають page === null (інакше тест не відрізнив би `s.page ?? n.page` від `s.page`).
  assert.equal(parsed.flows[0].nodes[1].states[1].page, null);
  assert.deepEqual(flowsShowing(parsed, tg("1/signup-taken")), [{ flowId: "f", ref: "b#taken" }]);
  assert.deepEqual(flowsShowing(parsed, tg("1/signup", "http://x/commented?it=it1&page=signup&error=1")), [{ flowId: "f", ref: "b#err" }]);
});

test("flowsShowing: вузол зі станом-параметрами не збігається зі сторінкою без стану; нема — порожньо", () => {
  assert.deepEqual(flowsShowing(parsed, tg("1/home")), []);
  assert.deepEqual(flowsShowing(parsed, tg("1/home", "http://x/commented?it=it1&page=home&s=empty")), [{ flowId: "g", ref: "y" }]);
  assert.deepEqual(flowsShowing(parsed, tg("1/ghost")), []);
  assert.deepEqual(flowsShowing(parsed, null), []);
});

/* Прохід 2: pending-стан і removing-вузол. */
const parsed2 = readFlows({ version: 3, flows: [
  { id: "f", nodes: [
    { id: "a", page: "welcome", states: [{ id: "p", draft: true }, { id: "ok", page: "signup-taken" }] },
    { id: "r", page: "home", removing: true }], edges: [] }] }, PAGES);

test("flowsShowing/stateFrames: стан-чернетка (pending, без ключа) кадру не має й у члени не йде", () => {
  const a = parsed2.flows[0].nodes[0];
  assert.equal(a.states[0].pending, true, "фікстура справді дає pending");
  assert.deepEqual(stateFrames(a), [{ ref: "a#ok", page: "signup-taken", state: null }]);
  // pending не успадковує сторінку вузла: пін екрана лишається лише на вузлі, а не двічі
  assert.deepEqual(flowsShowing(parsed2, tg("1/welcome")), [{ flowId: "f", ref: "a" }]);
});

test("flowsShowing: вузол із removing кадр і піни має (видно червоним пунктиром)", () => {
  assert.equal(parsed2.flows[0].nodes[1].removing, true);
  assert.deepEqual(flowsShowing(parsed2, tg("1/home")), [{ flowId: "f", ref: "r" }]);
});

test("flowsShowing: вузол-чернетка без сторінки й не-екран кадру не мають", () => {
  const p = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "n1", label: "Нова", draft: true }, { id: "s", kind: "start" },
    { id: "h", page: "home" }], edges: [] }] }, PAGES);
  assert.deepEqual(flowsShowing(p, tg("1/home")), [{ flowId: "f", ref: "h" }]);
});
