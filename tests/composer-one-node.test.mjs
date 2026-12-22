// ПОЛЕ ніколи не перемальовується (B2a): той самий вузол текстового поля після переїзду в обидва боки, після десяти перемальовок потоку й після невдалої відправки.
// Справжнього DOM у Node нема: корінь композера — підробка зі слотами й одним полем; переїзд — справжній `moveInto`, перемальовка — справжні `paintComposerParts` і `syncComposerValue`.
import assert from "node:assert/strict";
import test from "node:test";
import { moveInto } from "../app/composer-host.js";
import { COMPOSER_PARTS, paintComposerParts, syncComposerValue } from "../app/ds-composer.js";

function composer() {
  const slots = Object.fromEntries(COMPOSER_PARTS.map((n) => [n, { name: n, writes: 0, _h: "", set innerHTML(v) { this._h = v; this.writes += 1; }, get innerHTML() { return this._h; } }]));
  let writes = 0;
  const ta = { name: "textarea", _v: "", set value(v) { this._v = v; writes += 1; }, get value() { return this._v; } };
  const root = { name: "composer", parentNode: null, isConnected: true, slots, ta, get nextSibling() { return null; }, querySelector(sel) { const m = /^\[data-cp="(\w+)"\]$/.exec(sel); return m ? slots[m[1]] : sel === ".ds-reply__ta" ? ta : null; } };
  return { root, slots, ta, valueWrites: () => writes };
}
function place({ moveBefore }) {
  const kids = [];
  const p = { isConnected: true, get lastChild() { return kids.at(-1) ?? null; }, insertBefore(n) { if (n.parentNode) n.parentNode.kids.splice(n.parentNode.kids.indexOf(n), 1); kids.push(n); n.parentNode = p; }, kids };
  if (moveBefore) p.moveBefore = (n) => p.insertBefore(n);
  return p;
}
const PARTS = (i = 0) => ({ queue: "", chips: "<c/>", top: `<t${i % 2}/>`, note: "", left: "", right: `<r${i}/>` });

for (const moveBefore of [true, false]) {
  test(`переїзд панель → острівець → панель (${moveBefore ? "moveBefore" : "вставка"}): те саме поле й ті самі слоти; міняються лише кнопки місця`, () => {
    const c = composer(), panel = place({ moveBefore }), island = place({ moveBefore });
    moveInto(panel, c.root); paintComposerParts(c.root, PARTS(0)); syncComposerValue(c.root, "draft");
    const before = { ta: c.root.querySelector(".ds-reply__ta"), slots: { ...c.slots } }, writes = c.valueWrites();
    for (const to of [island, panel, island, panel]) { moveInto(to, c.root); paintComposerParts(c.root, { top: to === island ? "<island-buttons/>" : "<panel-buttons/>" }); }
    assert.equal(c.root.querySelector(".ds-reply__ta"), before.ta, "поле — той самий вузол");
    for (const n of COMPOSER_PARTS) assert.equal(c.root.querySelector(`[data-cp="${n}"]`), before.slots[n], `слот ${n}`);
    assert.equal(c.valueWrites(), writes, "значення поля на переїзді не писалось");
    assert.equal(c.slots.top.innerHTML, "<panel-buttons/>");
  });
}

test("десять перемальовок потоку з тим самим текстом: поле не чіпається, слоти без змін не пишуться; змінена смуга — пишеться", () => {
  const c = composer(); paintComposerParts(c.root, PARTS(0)); syncComposerValue(c.root, "typed by hand");
  const ta = c.ta, w = c.valueWrites(), chipWrites = c.slots.chips.writes;
  for (let i = 0; i < 10; i++) { paintComposerParts(c.root, { ...PARTS(0), right: `<r${i < 5 ? 1 : 2}/>` }); assert.equal(syncComposerValue(c.root, "typed by hand"), false); }
  assert.equal(c.root.querySelector(".ds-reply__ta"), ta); assert.equal(c.valueWrites(), w, "жодного запису в поле");
  assert.equal(c.slots.chips.writes, chipWrites, "чипи не змінились — не переписані");
  assert.equal(c.slots.right.innerHTML, "<r2/>");
});

test("невдала відправка: текст у стані лишився, поле не чіпається; успішна: відправлене зникає з поля одним записом", () => {
  const c = composer(); paintComposerParts(c.root, PARTS(0)); syncComposerValue(c.root, "keep");
  const w = c.valueWrites();
  paintComposerParts(c.root, { ...PARTS(0), note: "<div>failed</div>" });          // помилка відправки — лише шматок-примітка
  assert.equal(syncComposerValue(c.root, "keep"), false); assert.equal(c.valueWrites(), w);
  assert.equal(c.slots.note.innerHTML, "<div>failed</div>");
  assert.equal(syncComposerValue(c.root, ""), true); assert.equal(c.ta.value, ""); assert.equal(c.valueWrites(), w + 1);
});
