// flow-2g Г1: гейти CSS-блоку — маркер один і стоїть останнім, лише токени, ключові правила (P7, P9; далі P2, P3).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
const at = src.indexOf("/* flow-2g: Г1 */");
const block = at < 0 ? "" : src.slice(at);

test("блок Г1 існує й один", () => {
  assert.ok(at > 0);
  assert.equal(src.split("/* flow-2g: Г1 */").length, 2, "маркер — один");
});
test("у блоці Г1 нема колірних літералів (лише токени)", () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block), "hex");
  assert.ok(!/\b(?:rgba?|hsla?)\(/.test(block), "rgb/hsl");
});
test("P7: порт 24px, хрест двома смужками 10×2, кінець ребра 16px", () => {
  assert.match(block, /\.fv-port\{[^}]*width:24px[^}]*height:24px/);
  assert.match(block, /\.fv-port::before,\.fv-port::after\{[^}]*width:10px[^}]*height:2px/);
  assert.match(block, /\.fv-port::after\{[^}]*width:2px[^}]*height:10px/);
  assert.match(block, /\.fv-ports \.fv-end\{[^}]*width:16px[^}]*height:16px/);
});
test("P9: мінікарта в спокої напівпрозора, на hover/перетягу — повна; вузли темніші за картку", () => {
  assert.match(block, /\.fv-mini\{[^}]*opacity:\.5/);
  assert.match(block, /\.fv-mini:hover,\.fv-mini\.drag\{[^}]*opacity:1/);
  assert.match(block, /\.fv-mini-nodes>i\{[^}]*background:var\(--g500\)/);
});
test("P3: смуга проходу має сегменти пройдено/поточний/гілка", () => {
  for (const c of [".v", ".c", ".brc"]) assert.ok(block.includes(`.fv-walk-seg${c}{`), c);
});
