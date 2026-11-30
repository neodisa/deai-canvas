// flow-2g1u Т-Г1u.3: гейти нового CSS-блоку Г1-ui.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tokenRgb } from "./_oklch.mjs";

const src = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
const MARK = "/* flow-2g: Г1-ui */";
const at = src.indexOf(MARK);
const next = at < 0 ? -1 : src.indexOf("/* flow-2g:", at + MARK.length);
const block = at < 0 ? "" : src.slice(at, next < 0 ? undefined : next);   // до наступного блоку (Г3 може лежати після нашого)
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("блок Г1-ui існує, маркер один, без колірних літералів", () => {
  assert.ok(at > 0);
  assert.equal(src.split(MARK).length, 2);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block) && !/\b(?:rgba?|hsla?)\(/.test(block));
});
test("UI-03: відкритий перелік ⚠ піднімає шапку над кластером «Показати»/зум", () => {
  assert.match(block, /\.flow-head:has\(\.fv-checks-list:not\(\[hidden\]\)\)\{[^}]*z-index:9/);
});
test("UI-04: кружок кроку — у правому верхньому куті, не над заголовком", () => {
  assert.match(block, /\.fv-step\{[^}]*left:auto[^}]*right:calc\(-11px\*var\(--k\)\)/);
});
test("UI-19: крихти на світлій шапці — контраст ≥ 4,5:1 (за токеном, який справді стоїть у правилі)", () => {
  const m = /\.fv-crumbs \.ft-crumb\{[^}]*color:var\(--([a-z0-9-]+)\)/.exec(block);
  assert.ok(m, "правило крихт у блоці");
  const bg = tokenRgb(src, "bg"), fg = tokenRgb(src, m[1]);        // `tokenRgb` резолвить аліаси (`--bg:var(--g100)`)
  assert.ok(bg && fg, "токени не розв'язались");
  assert.ok(ratio(fg, bg) >= 4.5, `контраст --${m[1]} на --bg = ${ratio(fg, bg).toFixed(2)}`);   // мутація на `--dim` червоніє ТУТ, а не лише за регексом
});
test("UI-17: рамка видимої області мінікарти виразна й у спокої", () => {
  assert.match(block, /\.fv-mini-vp\{[^}]*border-color:var\(--g700\)/);
  assert.match(block, /\.fv-mini\{[^}]*opacity:\.7/);
});

test("UI-11: шари анатомії — сітка з двох колонок у розширеній легенді; «Назад» штрихом в легенді й на полотні", () => {
  assert.match(block, /\.fv-legend\{[^}]*width:340px/);
  assert.match(block, /\.fv-lg-an\{[^}]*display:grid[^}]*grid-template-columns:1fr 1fr/);
  assert.match(block, /\.fv-lg-s \.e\.k-back\{[^}]*stroke-dasharray:/);
  assert.match(block, /\.fv-edges \.e\.k-back\{[^}]*stroke-dasharray:/);
});
test("UI-16: панель дій і її меню непрозорі; compact ховає підписи ЛИШЕ прямих кнопок панелі (не меню)", () => {
  assert.match(block, /\.fv-act,\.fv-act-menu\{[^}]*background:var\(--g900\)/);
  assert.match(block, /\.fv-act\.compact>button>span\{[^}]*display:none/);
  assert.match(block, /\.fv-act\.compact>button\{[^}]*width:30px/);
  assert.ok(!/\.fv-act\.compact button/.test(block), "селектор без `>` зачепив би меню «Анатомія»/«Ще»");
});

test("іконки: «Поза флоу» — колір тексту сусідів (іконка лишається --dim); іконки «Показати» — 14 px", () => {
  assert.match(block, /\.ft-loose\{[^}]*color:var\(--mid\)/);
  assert.match(block, /\.fv-lg-ic svg\{[^}]*width:14px[^}]*height:14px/);
  assert.ok(!/\.ft-ic\{[^}]*color:var\(--mid\)/.test(block), "іконка рядка лишається --dim");
});

test("UI-07/09: «+» в пігулці без кільця, острівець непрозорий; порт — 1,7 px", () => {
  assert.match(block, /\.isl-btn\.isl-agent-add\{[^}]*width:36px[^}]*height:36px[^}]*border:0/);
  assert.match(block, /\.isl-btn\.isl-agent-add:not\(\.isl-btn--on\):hover\{/, "озброєний стан не перебивається наведенням");
  assert.match(block, /\.island\{[^}]*background:var\(--s1\)/);
  assert.match(block, /\.fv-port\{[^}]*border-width:0[^}]*box-shadow:inset 0 0 0 1\.7px var\(--sel-ink\)/);
  assert.match(block, /\.fv-port\.on\{[^}]*box-shadow:inset 0 0 0 1\.7px var\(--sel-ink\)/);   // старе `.fv-port.on` (2 класи) інакше перебило б кільце
});

test("UI-15: аркуш клавіш — світлий колір тексту, три розділи в сітці; контраст --mid на --s1 ≥ 4,5:1", () => {
  assert.match(block, /\.keysheet\{[^}]*color:var\(--hi\)/);
  assert.match(block, /\.keysheet-grid\{[^}]*repeat\(auto-fit/);
  assert.match(block, /\.keysheet h3\{color:var\(--hi\)\}/);
  assert.match(block, /\.keysheet h6\{color:var\(--mid\)\}/);
  const bg = tokenRgb(src, "s1"), fg = tokenRgb(src, "mid");
  if (bg && fg) assert.ok(ratio(fg, bg) >= 4.5, `контраст --mid на --s1 = ${ratio(fg, bg).toFixed(2)}`);
});

test("UI-16 (M-4): класи якоря меню біля краю — в блоці Г1-ui, до Г3", () => {
  assert.match(block, /\.fv-act-menu\.fv-act-menu--end\{left:auto;right:0\}/);
  assert.match(block, /\.fv-act-menu\.fv-act-menu--start\{left:0;right:auto\}/);
  assert.ok(src.indexOf("/* flow-2g: Г3 */") > at + block.length - 1, "Г3 лежить після Г1-ui");
});
