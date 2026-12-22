// `setIslandTop`: вузол, що вже стоїть деінде на сторінці (композер з панелі), переїздить `moveBefore`, де він є; без нього — звичайна вставка (B2a).
import assert from "node:assert/strict";
import test from "node:test";
import { setIslandTop } from "../app/ds-island.js";
import { fakeIsland } from "./_fake-island.mjs";

/** Секція, яку створює `setIslandTop`, вміє (чи не вміє) `moveBefore` і «підключена до документа»; вузол — «стоїть в іншому місці». */
function setup({ moveBefore = true, nodeConnected = true } = {}) {
  const f = fakeIsland();
  const log = [], make = f.doc.createElement;
  f.doc.createElement = (...a) => {
    const el = make(...a);
    Object.defineProperty(el, "isConnected", { value: true });
    if (moveBefore) el.moveBefore = (n, before) => { log.push(["moveBefore", n.name, before]); el.nodes = [n]; };
    return el;
  };
  const old = { name: "old", removed: 0, remove() { this.removed++; } };
  const node = { name: "composer", isConnected: nodeConnected, parentNode: nodeConnected ? {} : null, remove() {} };
  return { f, log, node, old };
}
const topOf = (f) => f.island.children.find((c) => c.className === "ds-island__top");

test("вузол з іншого місця сторінки: `moveBefore` (стан не губиться), а не `replaceChildren`", () => {
  const { f, log, node } = setup();
  setIslandTop(f.island, node, f.env);
  assert.deepEqual(log, [["moveBefore", "composer", null]]);
  assert.equal(topOf(f).puts, 0, "жодного replaceChildren/innerHTML: вузол не знімали й не вставляли заново");
  assert.equal(topOf(f).firstChild, node);
});

test("без `moveBefore` у браузері чи для вузла, що ніде не стоїть: звичайна вставка", () => {
  const a = setup({ moveBefore: false });
  setIslandTop(a.f.island, a.node, a.f.env);
  assert.deepEqual(a.log, []); assert.equal(topOf(a.f).firstChild, a.node); assert.equal(topOf(a.f).puts, 1);
  const b = setup({ nodeConnected: false });
  setIslandTop(b.f.island, b.node, b.f.env);
  assert.deepEqual(b.log, [], "відʼєднаний вузол — вставка"); assert.equal(topOf(b.f).puts, 1);
});

test("`moveBefore` кидає (інший документ): вставка, не виняток; старий вміст секції знято", () => {
  const { f, node } = setup();
  const make = f.doc.createElement;
  f.doc.createElement = (...a) => { const el = make(...a); el.moveBefore = () => { throw new Error("DOMException"); }; return el; };
  assert.doesNotThrow(() => setIslandTop(f.island, node, f.env));
  assert.equal(topOf(f).firstChild, node);
});
