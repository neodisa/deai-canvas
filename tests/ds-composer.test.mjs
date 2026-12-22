// Композер ДС (`app/ds-composer.js`, правила `.ds-composer*` у `ds.css`): складання з готових шматків, порожніх шматків нема, текст екранується.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COMPOSER_PARTS, composerChipsHTML, composerNoteHTML, composerShellHTML, NOTE_TONES, paintComposerParts, relabelComposer, syncComposerValue } from "../app/ds-composer.js";
import { itemChipHTML } from "../app/ds-tag.js";
import { CASES } from "../app/ds-gallery.js";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => { const i = CSS.indexOf(`\n${sel}{`); assert.ok(i >= 0, `нема правила ${sel}`); return CSS.slice(i + sel.length + 2, CSS.indexOf("}", i)); };
const FIELD = '<div class="ds-reply"></div>';

test("слоти стоять завжди (порожній слот ховається в CSS): лише поле й смуга — без чипів, кнопок, примітки, лівого шматка", () => {
  const h = composerShellHTML({ fieldHTML: FIELD, rightHTML: "<b>R</b>" });
  assert.equal(h, `<div class="ds-composer"><div class="ds-composer__head"><div class="ds-composer__lead" data-cp="chips"></div><div class="ds-composer__top" data-cp="top"></div></div>`
    + `<div class="ds-composer__notes" data-cp="note"></div><div class="ds-composer__field">${FIELD}</div>`
    + `<div class="ds-composer__bar"><div class="ds-composer__l" data-cp="left"></div><div class="ds-composer__r" data-cp="right"><b>R</b></div></div></div>`);
});

test("з чипами: група з назвою для читача; кнопки місця — окремий слот праворуч; чипи без назви групи — помилка; без чипів група не оголошується", () => {
  const chips = itemChipHTML({ label: "A", pin: 1, agent: true, removeLabel: "Remove: A" });
  const h = composerShellHTML({ chipsHTML: chips, chipsLabel: "Pin batch", headHTML: "<i>H</i>", fieldHTML: FIELD, leftHTML: "<u>L</u>" });
  assert.match(h, /data-cp="chips"><div class="ds-composer__chips" role="group" aria-label="Pin batch">/);
  assert.match(h, /<div class="ds-composer__top" data-cp="top"><i>H<\/i><\/div><\/div>/);
  assert.match(h, /<div class="ds-composer__l" data-cp="left"><u>L<\/u><\/div><div class="ds-composer__r" data-cp="right"><\/div>/);
  assert.throws(() => composerShellHTML({ chipsHTML: chips, fieldHTML: FIELD }), /chipsLabel/);
  assert.equal(composerChipsHTML("", "Pin batch"), "");
  assert.doesNotMatch(composerShellHTML({ headHTML: "<i>H</i>", fieldHTML: FIELD }), /role="group"/);
});

test("весь композер — група з назвою (`label`), без назви ролі нема", () => {
  assert.match(composerShellHTML({ fieldHTML: FIELD, label: "Agent composer" }), /^<div class="ds-composer" role="group" aria-label="Agent composer">/);
  assert.doesNotMatch(composerShellHTML({ fieldHTML: FIELD }), /^<div class="ds-composer" role/);
});

/** Підробка кореня композера: слоти з лічильником записів і одне текстове поле (справжнього DOM у Node нема). */
function fakeRoot() {
  const slots = Object.fromEntries(COMPOSER_PARTS.map((n) => [n, { writes: 0, _h: "", set innerHTML(v) { this._h = v; this.writes++; }, get innerHTML() { return this._h; } }]));
  const ta = { value: "" };
  return { slots, ta, touched: [], querySelector(sel) { const m = /^\[data-cp="(\w+)"\]$/.exec(sel); if (m) return slots[m[1]]; if (sel === ".ds-reply__ta") return ta; this.touched.push(sel); return null; } };
}
const PARTS = { queue: "", chips: "<c/>", top: "<t/>", note: "", left: "", right: "<r/>" };

test("малювання шматків: лише змінені слоти; ті самі шматки удруге не пишуть нічого; відсутній ключ — слот не чіпаємо", () => {
  const r = fakeRoot();
  assert.deepEqual(paintComposerParts(r, PARTS), [...COMPOSER_PARTS], "перше малювання пише всі слоти");
  const w0 = COMPOSER_PARTS.map((n) => r.slots[n].writes);
  assert.deepEqual(paintComposerParts(r, PARTS), [], "нічого не змінилось — нічого не записано");
  assert.deepEqual(COMPOSER_PARTS.map((n) => r.slots[n].writes), w0);
  assert.deepEqual(paintComposerParts(r, { right: "<r2/>" }), ["right"]);
  assert.equal(r.slots.chips.writes, w0[0], "ключ не передано: слот не чіпаємо");
});

test("ПОЛЕ НІКОЛИ не перемальовується: його нема серед шматків, десять перемальовок поспіль не шукають його й не пишуть у нього", () => {
  assert.ok(!COMPOSER_PARTS.includes("field"));
  const r = fakeRoot();
  for (let i = 0; i < 10; i++) paintComposerParts(r, { ...PARTS, right: `<r${i}/>`, chips: i % 2 ? "<c/>" : "" });
  assert.deepEqual(r.touched, [], "жодного звернення до поля чи іншого вузла");
  assert.equal(r.ta.value, "");
});

test("значення поля: пишеться лише коли відрізняється й не йде IME; збіг — нуль записів (чернетка, набрана людиною, не чіпається)", () => {
  const r = fakeRoot(); let writes = 0;
  Object.defineProperty(r.ta, "value", { get() { return this._v ?? ""; }, set(v) { this._v = v; writes++; } });
  assert.equal(syncComposerValue(r, "abc"), true); assert.equal(r.ta.value, "abc");
  assert.equal(syncComposerValue(r, "abc"), false); assert.equal(writes, 1, "те саме значення — без запису");
  assert.equal(syncComposerValue(r, "xyz", { composing: true }), false); assert.equal(r.ta.value, "abc", "IME: не пишемо");
  assert.equal(syncComposerValue(r, ""), true); assert.equal(r.ta.value, "", "відправлене зникло з поля");
  assert.equal(syncComposerValue({ querySelector: () => null }, "x"), false, "поля нема — нічого");
});

test("поле обов'язкове; атрибути кореня — довірені, сталі викликача", () => {
  assert.throws(() => composerShellHTML({}), /needs a field/);
  assert.match(composerShellHTML({ fieldHTML: FIELD, attrs: 'data-agm="composer"' }), /^<div class="ds-composer" data-agm="composer">/);
});

test("примітка: тони лише з NOTE_TONES, текст екранується, порожній текст — нічого", () => {
  assert.deepEqual([...NOTE_TONES], ["warn", "quiet"]);
  assert.equal(composerNoteHTML({ text: "" }), "");
  assert.equal(composerNoteHTML({ text: "A <b>&", tone: "warn" }), '<div class="ds-composer__note" data-tone="warn">A &lt;b&gt;&amp;</div>');
  assert.equal(composerNoteHTML({ text: "x" }), '<div class="ds-composer__note">x</div>');
  assert.equal(composerNoteHTML({ text: "x", tone: "warn", alert: true }), '<div class="ds-composer__note" data-tone="warn" role="alert">x</div>', "помилка — для читача екрана");
  assert.doesNotMatch(composerNoteHTML({ text: "x", alert: "yes" }), /role/, "лише булеве true");
  assert.throws(() => composerNoteHTML({ text: "x", tone: "loud" }), RangeError);
});

test("вітрина: порожній, з пачкою, «Стоп» поруч із відправкою, ліве місце, три примітки; шапка з кнопками місця", () => {
  const rows = CASES.filter((c) => c.component === "composer").map((c) => `${c.variant}/${c.state}`);
  assert.deepEqual(rows, ["empty/rest", "batch/rest", "busy/rest", "left/rest", "note/warn", "note/quiet", "note/plain"]);
  const busy = CASES.find((c) => c.component === "composer" && c.variant === "busy").html;
  assert.ok(busy.indexOf("ds-icon-stop") >= 0 || busy.indexOf("#i-stop") >= 0, "«Стоп» є");
  assert.match(CASES.find((c) => c.variant === "batch" && c.component === "composer").html, /#i-dockpanel/);
});

test("правила: поле без рамки (і на hover, і на фокусі), кнопки смуги круглі, «Стоп» і відправка в одному рядку, нота з бурштиновою крапкою", () => {
  assert.match(rule('.ds-composer__field .ds-reply,.ds-composer__field .ds-reply:is(:hover,[data-ds-force~="hover"]),.ds-composer__field .ds-reply:is(:focus-within,[data-ds-force~="focus"])'), /background:none;box-shadow:none/);
  assert.match(rule(".ds-composer__field .ds-reply__foot"), /display:none/, "власний підвал поля сховано: відправка — у смузі");
  assert.match(rule(".ds-composer__bar .ds-btn"), /border-radius:var\(--ds-r-full\)/);
  assert.match(rule(".ds-composer__r"), /margin-inline-start:auto/);
  assert.match(rule(".ds-composer__head"), /display:none/, "порожня шапка (ні чипів, ні кнопок місця) прихована");
  assert.match(rule(".ds-composer__head:has(>:not(:empty))"), /display:flex/, "з чипами чи кнопками — показана");
  assert.match(rule(".ds-composer__notes:empty,.ds-composer__l:empty"), /display:none/, "порожні слоти примітки й лівої частини смуги не займають місця");
  assert.match(rule('.ds-composer__note[data-tone="warn"]::before'), /background:var\(--ds-warn\)/);
  assert.match(rule(".ds-composer__chips"), /max-height:calc\(var\(--ds-h-1\)\*var\(--_rows\) \+ var\(--ds-g-2\)\*var\(--_gaps\)\);overflow:auto/);
});

test("перша побудова вже поклала розмітку: paintComposerParts з `prime` лише запамʼятовує, нічого не пише; далі пише тільки змінене", () => {
  const r = fakeRoot();
  assert.deepEqual(paintComposerParts(r, PARTS, { prime: true }), [], "запису нема");
  assert.deepEqual(COMPOSER_PARTS.map((n) => r.slots[n].writes), COMPOSER_PARTS.map(() => 0));
  assert.deepEqual(paintComposerParts(r, PARTS), [], "ті самі шматки — нічого");
  assert.deepEqual(paintComposerParts(r, { ...PARTS, right: "<r2/>" }), ["right"]);
});

test("каретка тримає місце З КІНЦЯ тексту, коли програма пише значення (відправлений початок зник, дописане лишилось)", () => {
  const ta = { _v: "abc xyz", selectionStart: 7, selectionEnd: 7, calls: [], get value() { return this._v; }, set value(v) { this._v = v; this.selectionStart = this.selectionEnd = v.length; }, setSelectionRange(a, b) { this.calls.push([a, b]); this.selectionStart = a; this.selectionEnd = b; } };
  const root = { querySelector: (sel) => (sel === ".ds-reply__ta" ? ta : null) };
  ta.selectionStart = 5; ta.selectionEnd = 6;           // каретка в «xyz» після «x»... (позиція 5 з 7: два знаки до кінця)
  assert.equal(syncComposerValue(root, "xyz"), true);
  assert.deepEqual(ta.calls.at(-1), [1, 2], "від кінця: було 2 і 1 знак до кінця, лишилось так само");
  ta.selectionStart = 0; ta.selectionEnd = 0;
  syncComposerValue(root, "xyz and more");
  assert.deepEqual(ta.calls.at(-1), [Math.max(0, 12 - 3), Math.max(0, 12 - 3)], "каретка на початку лишається на тому ж відступі від кінця, не вище нуля");
  const bare = { value: "a" };                          // без виділення — просто значення
  assert.equal(syncComposerValue({ querySelector: () => bare }, "b"), true); assert.equal(bare.value, "b");
});

test("мова: назви групи й поля міняються на місці, без нового вузла; порожня назва нічого не міняє", () => {
  const attrs = { g: { "aria-label": "Композер агента" }, t: { "aria-label": "Повідомлення" } };
  const el = (a) => ({ setAttribute(k, v) { a[k] = v; } });
  const g = el(attrs.g), t = el(attrs.t);
  const root = { querySelector: (sel) => (sel === '.ds-composer[role="group"]' ? g : sel === ".ds-reply__ta" ? t : null) };
  relabelComposer(root, { label: "Agent composer", fieldLabel: "Message" });
  assert.equal(attrs.g["aria-label"], "Agent composer"); assert.equal(attrs.t["aria-label"], "Message");
  relabelComposer(root, { label: "", fieldLabel: "" });
  assert.equal(attrs.g["aria-label"], "Agent composer");
  relabelComposer({ querySelector: () => null }, { label: "x", fieldLabel: "y" });   // нічого не падає
});
