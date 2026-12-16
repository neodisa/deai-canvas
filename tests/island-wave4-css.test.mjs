import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { countLiterals } from "./_ds-ratchet.mjs";

const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const mine = rules.filter((r) => /\.ds-island|\.island:empty|:has\(.*ds-island/.test(r.sel));
const rule = (sel) => rules.find((r) => r.sel === sel);

test("правила острівця хвилі 4 є й пишуть лише токени (жодного літерала кольору, кегля, радіуса, тіні, часу, кривої)", () => {
  assert.ok(mine.length >= 8, `знайдено лише ${mine.length} правил`);
  const text = mine.map((r) => `${r.sel}{${r.body}}`).join("\n");
  assert.deepEqual(countLiterals(text), { "font-size": 0, radius: 0, shadow: 0, duration: 0, easing: 0, "z-index": 0, color: 0, uppercase: 0 });
});

test("інструменти всередині ds-island: токенні наведення/натиснуте/фокус/роздільник; наведення миттєве (М1)", () => {
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze))').body, /background:var\(--ds-selected\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover').body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
  assert.match(rule(".ds-island .isl-sep").body, /background:var\(--ds-line-2\)/);
  assert.match(rule(".ds-island .isl-btn").body, /width:var\(--ds-h-3\)[^}]*height:var\(--ds-h-3\)/);
  for (const r of mine) assert.doesNotMatch(r.body, /transition/, r.sel);
});

test("«Задачі»: капсула, чипи й жива область сховані, роздільник перед інструментами знято", () => {
  assert.match(rule("body.home-open .ds-island__agent,body.home-open .ds-island__chips,body.home-open .ds-island__live").body, /display:none/);
  assert.match(rule("body.home-open .ds-island__agent+.ds-island__tools").body, /margin-left:0[^}]*padding-left:0[^}]*box-shadow:none/);
});

test("тост і плашка піднімаються на --ds-h-island-chips, поки рядок чипів видно (не в чистому перегляді й не на «Задачах»)", () => {
  const toast = rules.find((r) => /\.cv-toast$/.test(r.sel) && /:has\(/.test(r.sel));
  const notice = rules.find((r) => /\.cv-notice$/.test(r.sel) && /:has\(/.test(r.sel));
  assert.ok(toast && notice, "правил підйому нема");
  assert.match(toast.body, /bottom:calc\(64px \+ var\(--ds-h-island-chips\)\)/);
  assert.match(notice.body, /bottom:calc\(106px \+ var\(--ds-h-island-chips\)\)/);
  assert.match(toast.sel, /:not\(\.cv-clean\)/);
  assert.match(toast.sel, /body:not\(\.home-open\)/);
});

test("база .isl-btn лишилась недоторканою — її вживає смуга превʼю (ext-bar)", () => {
  assert.match(rule(".isl-btn:hover").body, /background:rgba\(255,255,255,\.1\)/);
  assert.match(rule(".isl-sep").body, /width:1px/);
});

test("`.island` — лише розміщення: вигляд дає .ds-island; фону, тіні, радіуса, відступів, переходу нема ніде", () => {
  const b = rule(".island").body;
  assert.match(b, /position:absolute/); assert.match(b, /pointer-events:auto/);
  assert.doesNotMatch(b, /background|box-shadow|border-radius|padding|transition|color:/);
  assert.ok(!rules.some((r) => r.sel === ".island" && r !== rule(".island")), "друге правило `.island`");
});

test("натиснутість кнопок острівця — лише aria-pressed: класу `isl-btn--on` нема в стилях; `:where` лишає вагу класу, тож наведення (`.isl-btn:hover`) сильніше, як було", () => {
  assert.doesNotMatch(css, /isl-btn--on/);
  assert.match(rule('.isl-btn:where([aria-pressed="true"]:not(.isl-freeze))').body, /background:rgba\(255,255,255,\.18\)/, "база смуги превʼю");
});
