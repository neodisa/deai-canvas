// flow-2g Г3: CSS-блок вибору й «Руки» — маркер один, останній, лише токени, ключові правила.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
const at = src.indexOf("/* flow-2g: Г3 */");
const block = at < 0 ? "" : src.slice(at);

test("блок Г3 існує, один і стоїть після блоку Г1", () => {
  assert.ok(at > 0);
  assert.equal(src.split("/* flow-2g: Г3 */").length, 2);
  assert.ok(at > src.indexOf("/* flow-2g: Г1 */"));
});
test("у блоці Г3 нема колірних літералів", () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block), "hex");
  assert.ok(!/\b(?:rgba?|hsla?)\(/.test(block), "rgb/hsl");
});
test("курсори: V — стрілка, H/пробіл — долоня, під час пану — стиснута; рамка — контур і заливка кольору вибору", () => {
  assert.match(block, /\.fv-stage\.fv-ptr-select\{cursor:default\}/);
  assert.match(block, /\.fv-stage\.fv-ptr-hand[^{]*\{cursor:grab\}/);
  assert.match(block, /\.fv-stage\.fv-ptr-hand\.panning[^{]*\{cursor:grabbing\}/);
  assert.match(block, /\.fv-marq\{[^}]*border:1px solid var\(--sel-ink\)[^}]*background:color-mix\(in oklch,var\(--sel-ink\) 10%,transparent\)/);
  assert.match(block, /\.fv-marq\{[^}]*pointer-events:none/);
  assert.match(block, /\.fv-stage\.marquee :is\(\.fv-act,\.fv-port,\.fv-end\)\{display:none\}/, "під рамкою панель дій і порти не блимають");
});

test("група: пунктирна рамка кольору вибору з квадратиками в кутах; плашка — родина .fv-act; під час рамки й перетягу групи не видно", () => {
  assert.match(block, /\.fv-gbox\{[^}]*border:1\.5px dashed var\(--sel-ink\)[^}]*pointer-events:none/);
  assert.match(block, /\.fv-gbox i\{[^}]*width:8px[^}]*height:8px[^}]*background:var\(--card\)/);
  assert.match(block, /\.fv-selbar b\{[^}]*font-weight:600/);
  assert.match(block, /\.fv-stage\.marquee \.fv-gbox,\.fv-stage\.moving \.fv-gbox\{display:none\}/);
});
