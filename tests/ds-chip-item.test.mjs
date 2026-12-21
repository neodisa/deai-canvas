/* Чип-елемент ДС (етап B1): із «×» (вміст композера) і лише для читання (очікувані піни «Зовні»). Розмітка, перевірки, екранування, CSS (24 px, зона натискання 28,
   кільце ДС усередині, без наведення на чипі), вітрина. Фокус і натискання в зоні — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { itemChipHTML } from "../app/ds-tag.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("із «×»: чип-не-кнопка, текст із підказкою на обрізання, «×» — кнопка з назвою й підказкою", () => {
  const html = itemChipHTML({ label: "Header", icon: "element", removeLabel: "Remove: Header", attrs: 'data-id="c1"', removeAttrs: 'data-act="rm"' });
  assert.match(html, /^<span class="ds-chip ds-chip--item" data-id="c1"><svg class="ico" width="14" height="14"[^>]*><use href="#i-element"\/><\/svg><span class="ds-chip__label" data-tip-overflow>Header<\/span>/);
  assert.match(html, /<button type="button" class="ds-chip__x" aria-label="Remove: Header" data-tip="Remove: Header" data-act="rm"><svg class="ico" width="14" height="14"[^>]*><use href="#i-x"\/><\/svg><\/button><\/span>$/);
  assert.equal(textOf(html), "Header");
});

test("для читання: без кнопки, клас `ds-chip--ro`; номер піна — бульбашка ДС замість іконки", () => {
  const html = itemChipHTML({ label: "Make it sticky", pin: 3 });
  assert.match(html, /^<span class="ds-chip ds-chip--item ds-chip--ro"><span class="ds-bubble"><span class="ds-bubble__n">3<\/span><\/span><span class="ds-chip__label"/);
  assert.doesNotMatch(html, /<button|ds-chip__x/);
  assert.doesNotMatch(itemChipHTML({ label: "A" }), /<svg/, "без іконки й піна — лише текст");
});

test("перевірки й екранування: без назви — помилка; текст, назви й атрибути не пускають розмітку", () => {
  assert.throws(() => itemChipHTML({}), /label/);
  const raw = itemChipHTML({ label: "<b>", removeLabel: "<i>" });
  assert.doesNotMatch(raw, /<(b|i)>/);
});

test("CSS чипа: 24 px (--ds-h-1), не кнопка (курсор типовий, наведення не міняє тла), довгий текст — за змінною; для читання — симетричні відступи", () => {
  const r = rule(".ds-chip--item");
  assert.match(r, /--_h:var\(--ds-h-1\)/);
  assert.match(r, /background-color:var\(--ds-selected\)/);
  assert.match(r, /cursor:default/);
  assert.match(rule('.ds-chip--item:is(:hover,[data-ds-force~="hover"])'), /background-color:var\(--ds-selected\)/);
  assert.match(rule(".ds-chip--item .ds-chip__label"), /max-width:var\(--_w\)/);
  assert.match(rule(".ds-chip--ro"), /padding-right:var\(--ds-g-3\)/);
});

test("«×»: 24 px (--ds-h-1), зона натискання 28 px — `::before` виходить на --ds-g-1 (2 px) з кожного боку; кільце ДС усередині (відступ −2 px, не менший за товщину)", () => {
  const x = rule(".ds-chip__x");
  assert.match(x, /width:var\(--ds-h-1\);height:var\(--ds-h-1\)/);
  assert.match(x, /--_hit:calc\(var\(--ds-g-1\) \* -1\)/);
  assert.match(rule(".ds-chip__x::before"), /content:"";position:absolute;inset:var\(--_hit\)/);
  const ring = rule('.ds-chip__x:is(:focus-visible,[data-ds-force~="focus"])');
  assert.match(ring, /outline:2px solid var\(--ds-focus\);outline-offset:var\(--_in\)/);
  const inset = Number(/--_in:(-\d+)px/.exec(x)[1]);
  assert.ok(inset < 0 && -inset >= 2, "кільце лежить усередині кнопки");
  assert.match(rule('.ds-chip__x:is(:hover,[data-ds-force~="hover"])'), /background:var\(--ds-hover\);color:var\(--ds-fg-1\)/);
});

test("геометрія зони з токенів: кнопка 24, зона 24 + 2 × 2 = 28 (WCAG 2.5.8: ≥ 24)", () => {
  const tokens = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
  const px = (n) => Number(new RegExp(`--${n}:(\\d+)px`).exec(tokens)[1]);
  assert.equal(px("ds-h-1"), 24);
  assert.equal(px("ds-h-1") + 2 * px("ds-g-1"), 28);
});

test("`agent: true` — бульбашка силуетом логотипа; без нього кругла, як було; без номера прапорець нічого не міняє", () => {
  assert.match(itemChipHTML({ label: "A", pin: 2, agent: true }), /<span class="ds-bubble ds-bubble--agent"><svg/);
  assert.match(itemChipHTML({ label: "A", pin: 2 }), /^<span class="ds-chip ds-chip--item ds-chip--ro"><span class="ds-bubble"><span class="ds-bubble__n">2<\/span><\/span>/);
  assert.equal(itemChipHTML({ label: "A", icon: "element", agent: true }), itemChipHTML({ label: "A", icon: "element" }));
});

test("вітрина: чип-елемент — rest, «×» у hover і focus (примус на кнопці), з піном, довгий, для читання", () => {
  const item = CASES.filter((c) => c.component === "chip" && c.variant.startsWith("item"));
  assert.deepEqual(item.map((c) => `${c.variant}/${c.state}`), ["item/rest", "item-x/hover", "item-x/focus", "item/pin", "item/long", "item/read-only", "item/agent-pin"]);
  assert.match(item[1].html, /class="ds-chip__x" data-ds-force="hover"/);
  assert.match(item[2].html, /class="ds-chip__x" data-ds-force="focus"/);
  assert.doesNotMatch(item[5].html, /<button/);
});

test("«×» чипа називає чип: у кожному випадку вітрини `aria-label` кнопки містить текст чипа («Remove: Header»), а не лише дію", () => {
  const withX = CASES.filter((c) => c.component === "chip" && c.variant.startsWith("item") && /class="ds-chip__x"/.test(c.html));
  assert.ok(withX.length >= 4, `випадків із «×»: ${withX.length}`);
  for (const c of withX) {
    const label = c.html.match(/<span class="ds-chip__label"[^>]*>([^<]*)<\/span>/)[1], x = c.html.match(/class="ds-chip__x"[^>]*aria-label="([^"]*)"/)[1];
    assert.ok(x.includes(label) && x.length > label.length, `${c.variant}/${c.state}: «${x}» не називає чип «${label}»`);
  }
});
