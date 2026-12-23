/* Що з відповіді прихованого кадру оболонка бере (C2): у ньому виконується сторінка макета. */
import assert from "node:assert/strict";
import test from "node:test";

import { FULL_MAX, NEVER, RETRY, cleanShot } from "../app/shot-wire.js";

const mark = { tag: "button", stableId: null, ids: 0, text: "buy", path: ["button"], ctx: "", twins: 1, exact: 1 };
const shot = (more = {}) => ({ dc: "shot", full: "data:image/jpeg;base64,AAAA", box: { x: 0, y: 1.5, w: 10, h: 10 }, selector: "body > button",
  resources: { "http://c/a.png": true }, rel: [{ level: 0, dx: -16, dy: -16 }], chain: [{ mark }], inside: 1, extra: "<script>", ...more });

test("«було» несе якір, «стало» — ні; зайве відкидається", () => {
  const before = cleanShot(shot(), "before");
  assert.deepEqual(Object.keys(before), ["full", "box", "selector", "resources", "rel", "chain", "inside"]);
  assert.deepEqual([before.chain, before.rel, before.box.y], [[{ mark }], [{ level: 0, dx: -16, dy: -16 }], 1.5]);
  assert.deepEqual(Object.keys(cleanShot(shot(), "after")), ["full", "box", "selector", "resources"]);
});

test("відомий код проходить, невідомий чи чуже повідомлення — `capture`", () => {
  for (const code of [...NEVER, ...RETRY]) assert.deepEqual(cleanShot({ dc: "miss", code }, "before"), { miss: code });
  for (const data of [null, "shot", { dc: "miss", code: "evil" }, { dc: "x" }]) assert.deepEqual(cleanShot(data, "before"), { miss: "capture" });
  assert.ok(RETRY.every((c) => !NEVER.includes(c)));
});

test("мітки проходять простими даними з усіма своїми полями, і лише в `mark`", () => {
  const got = cleanShot(shot({ chain: [{ mark: { ...mark, known: ["a"] }, el: "x" }] }), "before");
  assert.deepEqual(got.chain, [{ mark: { ...mark, known: ["a"] } }]);
});

test("тип, розмір і вигляд кожного поля", () => {
  const bad = [
    { full: "data:text/html,x" }, { full: 5 }, { full: "data:image/jpeg;base64," + "A".repeat(FULL_MAX) }, { box: null }, { box: { x: -1, y: 0, w: 1, h: 1 } },
    { box: { x: 0, y: 0, w: "1", h: 1 } }, { box: { x: 0, y: 0, w: Infinity, h: 1 } }, { selector: "a".repeat(501) }, { resources: { a: "yes" } },
    { resources: Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`u${i}`, true])) }, { rel: null }, { rel: [{ level: -1, dx: 0, dy: 0 }] },
    { chain: [{}] }, { chain: [{ mark: "x" }] }, { chain: "x" },
    { chain: Array.from({ length: 17 }, () => ({ mark })) }, { chain: [{ mark: { ...mark, text: "a".repeat(1_000_000) } }] }, { inside: 1.5 },
  ];
  for (const more of bad) assert.deepEqual(cleanShot(shot(more), "before"), { miss: "capture" }, JSON.stringify(more).slice(0, 80));
});
