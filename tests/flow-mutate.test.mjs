import assert from "node:assert/strict";
import test from "node:test";
import { INTENTS, newIds } from "../app/flow-mutate.js";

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
