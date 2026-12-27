/* Меню «/» у полі композера (B3a, T6): збіги, розмітка, проводка. Браузерні дії (клавіші, фокус, мишка) — у живому файлі `live/agent-outside.live.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { slashMatches, slashStep, slashInsert, slashDescribed, HINT_KEYS, SLASH_MAX } from "../app/slash-menu.js";
import { DICT } from "../app/i18n.js";
import { slashMenuHTML } from "../app/agent-views.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const CMDS = [{ name: "context", description: "" }, { name: "compact", description: "Shrink the chat" }, { name: "Review", description: "" }];
const m = (text, extra = {}) => slashMatches({ text, commands: CMDS, ...extra }).map((c) => c.name);

test("меню є лише на тексті, що ПОЧИНАЄТЬСЯ з «/», у першому слові; «/» — усі, далі за початком назви без регістру", () => {
  assert.deepEqual(m("/"), ["context", "compact", "Review"]);
  assert.deepEqual(m("/co"), ["context", "compact"]);
  assert.deepEqual(m("/CON"), ["context"]);
  assert.deepEqual(m("/re"), ["Review"]);
  assert.deepEqual(m("/ont"), [], "за початком, не за входженням");
  for (const t of ["", "co", " /co", "a /co", "/co x", "/context ", "/zzz", null, undefined]) assert.deepEqual(m(t), [], JSON.stringify(t));
});
test("курсор поза першим словом меню не відкриває; в кінці слова чи всередині — відкриває", () => {
  assert.deepEqual(m("/co", { caret: 0 }), []);
  assert.deepEqual(m("/co", { caret: 3 }), ["context", "compact"]);
  assert.deepEqual(m("/co", { caret: 2 }), ["context", "compact"]);
  assert.deepEqual(m("/co", { caret: 9 }), []);
  assert.deepEqual(m("/co", { caret: 1.5 }), []);
});
test("невалідні назви, дублі й не-рядки відкидаються; перелік обмежено", () => {
  const bad = [null, 5, {}, { name: 5 }, { name: "a b" }, { name: "x\n" }, { name: "ok" }, { name: "ok", description: "dup" }, { name: "<b>" }];
  assert.deepEqual(slashMatches({ text: "/", commands: bad }).map((c) => c.name), ["ok"]);
  assert.deepEqual(slashMatches({ text: "/", commands: "nope" }), []);
  assert.equal(slashMatches({ text: "/", commands: Array.from({ length: 50 }, (_, i) => ({ name: `c${i}` })) }).length, SLASH_MAX);
  assert.equal(slashMatches({ text: "/c", commands: [{ name: "c", description: "  a \n b " }] })[0].description, "a b");
});
test("стрілки ходять по колу в обидва боки; порожній перелік — 0", () => {
  assert.deepEqual([slashStep(0, 1, 3), slashStep(2, 1, 3), slashStep(0, -1, 3), slashStep(1, -1, 3), slashStep(0, 1, 0), slashStep(undefined, 1, 3), slashStep(NaN, -1, 3)], [1, 0, 2, 0, 0, 1, 2]);
});
test("вибір кладе `/назва ` — з пропуском; після нього меню вже не відкривається (команду вибрано)", () => {
  assert.equal(slashInsert("context"), "/context ");
  assert.deepEqual(m(slashInsert("context")), []);
});

for (const lang of ["uk", "en"]) test(`розмітка ${lang}: список із role=listbox, пункти role=option з aria-selected лише в активного; назви екрануються; опис — лише коли він є`, () => {
  setLang(lang);
  const h = slashMenuHTML({ items: [{ name: "context", description: "" }, { name: "a\"<i>", description: "<b>d</b>" }], active: 1, label: "Commands" });
  assert.match(h, /role="listbox" aria-label="Commands"/);
  assert.equal((h.match(/role="option"/g) || []).length, 2);
  assert.match(h, /id="agc-slash-0" role="option" aria-selected="false" data-slash="context"/);
  assert.match(h, /id="agc-slash-1" role="option" aria-selected="true"/);
  assert.doesNotMatch(h, /<i>|<b>/);
  assert.equal((h.match(/agc-slash__d/g) || []).length, 1);
  assert.equal(slashMenuHTML({ items: [] }), "");
});

const fnSrc = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
test("проводка: вибір лише кладе текст у поле й шле `input`; жодної відправки ні з миші, ні з клавіатури", () => {
  const pick = fnSrc("slashPick");
  assert.match(pick, /ta\.value = slashInsert\(name\);/);
  assert.match(pick, /dispatchEvent\(new Event\('input', \{ bubbles: true \}\)\)/);
  const block = SRC.slice(SRC.indexOf("/* ═══ Меню «/»"), SRC.indexOf("composerEl.addEventListener('keydown', (e) => {\n  if (e.defaultPrevented) return;"));
  assert.doesNotMatch(block, /agm\.act\(|onSend|sendNow|post\(/, "меню нічого не відправляє");
});
test("проводка: клавіші меню — у фазі занурення й ДО Esc композера; Esc спершу закриває меню і не йде далі", () => {
  const i = SRC.indexOf("if (e.key === 'Escape') { stop(); slashClose(); }");
  assert.ok(i > 0);
  assert.ok(i < SRC.indexOf("if (islandCmpOpen) { e.preventDefault(); e.stopPropagation(); closeIslandComposer({ focus: true }); return; }"), "обробник меню стоїть раніше за закриття секції");
  const head = SRC.slice(SRC.lastIndexOf("composerEl.addEventListener('keydown'", i), i);
  assert.match(head, /if \(!slashOpen\(\) \|\| e\.isComposing \|\| !e\.target\.matches\?\.\('\.ds-reply__ta'\)\) return;/);
  assert.match(SRC.slice(i, i + 700), /\}, true\);/, "фаза занурення");
  assert.match(SRC, /e\.key === 'ArrowDown' \|\| e\.key === 'ArrowUp'/);
  assert.match(SRC, /\(e\.key === 'Enter' && !e\.shiftKey && !e\.metaKey && !e\.ctrlKey\) \|\| \(e\.key === 'Tab' && !e\.shiftKey\)/);
});
test("проводка: миша вибирає на `mousedown` (фокус лишається в полі), поле — комбобокс лише поки меню відкрите", () => {
  assert.match(SRC, /slashEl\.addEventListener\('mousedown', \(e\) => \{[\s\S]*?e\.preventDefault\(\);[\s\S]*?slashPick\(o\.dataset\.slash\);/);
  const sync = fnSrc("slashSync"), close = fnSrc("slashClose");
  assert.doesNotMatch(sync + close, /combobox|aria-expanded/, "роль combobox на <textarea> не ставимо");
  assert.match(sync, /setAttribute\('aria-controls', 'agc-slash'\); ta\.setAttribute\('aria-autocomplete', 'list'\)/);
  assert.match(sync, /setAttribute\('aria-activedescendant', `agc-slash-\$\{slashAt\}`\)/);
  assert.match(close, /\['aria-controls', 'aria-activedescendant', 'aria-autocomplete'\]/);
});
test("проводка: меню читає команди з чату контролера (`chat.commands`) і показується лише з фокусом у полі", () => {
  assert.match(fnSrc("slashSync"), /document\.activeElement === ta \? slashMatches\(\{ text: ta\.value, caret: ta\.selectionStart, commands: slashDescribed\(agm\.state\.chat\.commands, t\) \}\)/);
});

test("описи: власний опис події, інакше переклад ключа підказки (uk і en), інакше лише назва; невідомий ключ чи сміття — без опису", () => {
  const t = (k) => DICT.uk[k];
  const out = slashDescribed([{ name: "a", description: "own", hint: "usage" }, { name: "b", description: "", hint: "usage" }, { name: "c", description: "", hint: "nope" }, { name: "d", description: "", hint: "constructor" }, null], t);
  assert.deepEqual(out.map((c) => c && c.description), ["own", DICT.uk.agSlashDUsage, "", "", null]);
  assert.deepEqual(slashDescribed("x", t), []);
  for (const lang of ["uk", "en"]) for (const key of Object.values(HINT_KEYS)) assert.ok(typeof DICT[lang][key] === "string" && DICT[lang][key].length > 3, `${lang} ${key}`);
  assert.deepEqual(Object.keys(HINT_KEYS).sort(), ["shrink", "usage"]);
});
test("проводка: меню описує команди через `slashDescribed`; назв команд у веб-коді нема (охоронець стадії A)", () => {
  assert.match(fnSrc("slashSync"), /commands: slashDescribed\(agm\.state\.chat\.commands, t\) \}\)/);
});

/* Esc: меню закриває Esc першим і другий слухач на тому самому вузлі (Esc секції) НЕ спрацьовує. Перший слухач — з app.js дослівно; другий — заглушка з тією самою першою
   строкою-охоронцем, яку pin нижче ставить на справжній. */
test("Esc при відкритому меню: перший слухач гасить подію `stopImmediatePropagation`, другий (у тому самому вузлі й тій самій фазі) не запускається", () => {
  const i = SRC.indexOf("composerEl.addEventListener('keydown', (e) => {\n  if (!slashOpen()");
  const j = SRC.indexOf("\n}, true);", i);
  assert.ok(i > 0 && j > i);
  const body = SRC.slice(i + "composerEl.addEventListener('keydown', ".length, j + 2);
  const state = { open: true, closed: 0, picked: [], sectionClosed: 0, at: 0, items: [{ name: "context" }] };
  const make = new Function("deps", `const { slashOpen, slashClose, slashStep, slashPick, slashSync, slashItems, composerEl, slashEl } = deps; let slashAt = 0, slashHtml = '';\nreturn ${body};`);
  const first = make({ slashOpen: () => state.open, slashClose: () => { state.open = false; state.closed += 1; }, slashStep, slashPick: (n) => state.picked.push(n), slashSync: () => {}, slashItems: state.items, composerEl: { contains: () => true }, slashEl: {} });
  const et = new EventTarget();
  et.matches = () => true;
  const second = (e) => { if (e.defaultPrevented) return; state.sectionClosed += 1; };
  et.addEventListener("keydown", first, true);
  et.addEventListener("keydown", second, true);
  const esc = new Event("keydown", { cancelable: true }); esc.key = "Escape";
  et.dispatchEvent(esc);
  assert.deepEqual([state.closed, state.sectionClosed, esc.defaultPrevented], [1, 0, true], "меню закрито, секція — ні");
  const esc2 = new Event("keydown", { cancelable: true }); esc2.key = "Escape";
  et.dispatchEvent(esc2);
  assert.equal(state.sectionClosed, 1, "меню вже закрито — другий Esc доходить до секції");
});
test("проводка Esc: слухач меню стоїть ПЕРЕД слухачем секції, гасить `stopImmediatePropagation`, а слухач секції починається з `if (e.defaultPrevented) return;`", () => {
  const a = SRC.indexOf("composerEl.addEventListener('keydown', (e) => {\n  if (!slashOpen()");
  const b = SRC.indexOf("composerEl.addEventListener('keydown', (e) => {\n  if (e.defaultPrevented) return;");
  assert.ok(a > 0 && b > a, "порядок: меню, потім секція");
  assert.match(SRC.slice(a, b), /e\.preventDefault\(\); e\.stopImmediatePropagation\(\);/);
  assert.doesNotMatch(SRC.slice(a, b), /e\.stopPropagation\(\)/);
  assert.match(SRC.slice(b, b + 700), /if \(e\.key === 'Escape' && !e\.isComposing/);
});

/* ── Меню йде за полем: справжній блок «Меню /» і `agmPaintComposer` з `app.js`, поле й композер — заглушки ── */
function menuHarness() {
  const block = SRC.slice(SRC.indexOf("const slashEl = document.createElement"), SRC.indexOf("composerEl.addEventListener('keydown', (e) => {\n  if (e.defaultPrevented) return;"));
  const on = {}, attrs = {};
  const sendBtn = {};
  const slashEl = { isConnected: false, nextSibling: null, innerHTML: "", addEventListener() {}, replaceChildren() { this.innerHTML = ""; }, remove() { this.isConnected = false; this.nextSibling = null; }, querySelector: () => null };
  const reply = { before() { slashEl.isConnected = true; slashEl.nextSibling = reply; } };
  const ta = { value: "", selectionStart: 0, selectionEnd: 0, setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }, matches: () => true, closest: () => reply,
    setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, focus() {}, dispatchEvent() {} };
  let built = true;
  const composerEl = { hidden: false, firstElementChild: {}, addEventListener: (t, f) => (on[t] ||= []).push(f), contains: (x) => x === ta || x === sendBtn || (x === slashEl && built && slashEl.isConnected),
    querySelector: (s) => (s === ".ds-reply__ta" ? ta : s === ".ds-composer" ? {} : s === ".ds-menu:popover-open" ? null : null), querySelectorAll: () => [] };
  const document = { createElement: () => slashEl, activeElement: ta };
  const agm = { hostWanted: () => true, openedCard: () => null, composerParts: () => ({}), state: { text: "", chat: { commands: [{ name: "compact" }, { name: "context" }] } } };
  const syncComposerValue = (slot, v) => { if (ta.value === v) return false; ta.value = v; ta.selectionStart = ta.selectionEnd = v.length; return true; };
  const paint = new Function("document", "composerEl", "agm", "t", "slashMatches", "slashStep", "slashInsert", "slashDescribed", "slashMenuHTML", "Event", "syncComposerValue",
    `const agmParts = new Set(), agmMenuBound = new WeakSet(); let agmComposing = false, islandCmpOpen = false;
     const mode3 = () => 'layout', composerPick = null, composerPickBlocked = () => true, composerPlaced = () => true, agmOffersIsland = () => false, agmFocusKey = () => null, agmRefocus = () => {}, paintComposerParts = () => {}, growReply = () => {}, agmSyncSend = () => {};
     ${block}\n${fnSrc("agmPaintComposer")}\nreturn agmPaintComposer;`)(
    document, composerEl, agm, (k) => k, slashMatches, slashStep, slashInsert, slashDescribed, slashMenuHTML, class {}, syncComposerValue);
  const fire = (t, e) => { for (const f of on[t] ?? []) { f(e); if (e.stopped) break; } return e; };
  const type = (v) => { ta.value = v; ta.selectionStart = ta.selectionEnd = v.length; agm.state.text = v; fire("input", { target: ta }); };
  const key = (k, extra = {}) => fire("keydown", { key: k, target: ta, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra });
  return { type, key, paint, fire, ta, agm, attrs, document, sendBtn, open: () => slashEl.isConnected, rebuild: () => { built = false; ta.value = ""; }, chosen: () => ta.value };
}
test("меню: ⌘Enter меню не бере; відправка очистила поле — меню закрите, а наступний Enter меню не чіпає (піде пачка)", () => {
  const h = menuHarness();
  h.type("/co");
  assert.equal(h.open(), true);
  assert.notEqual(h.key("Enter", { metaKey: true }).defaultPrevented, true);
  h.agm.state.text = ""; h.paint();
  assert.deepEqual([h.open(), h.attrs["aria-controls"]], [false, undefined]);
  assert.notEqual(h.key("Enter").defaultPrevented, true);
  assert.equal(h.ta.value, "");
});
test("меню: текст, що прийшов у поле кодом (чернетка, черга), його й відкриває; інша розмова перемальовує перелік", () => {
  const h = menuHarness();
  h.agm.state.text = "/con"; h.paint();
  assert.equal(h.open(), true);
  h.agm.state.text = "звичайний текст"; h.paint();
  assert.equal(h.open(), false);
  h.type("/co");
  h.agm.state.chat = { commands: [] }; h.paint();
  assert.equal(h.open(), false, "у цій розмові команд нема");
});
test("меню: композер перебудовано (інша задача) — Enter у новому полі меню не перехоплює", () => {
  const h = menuHarness();
  h.type("/co"); h.rebuild();
  assert.notEqual(h.key("Enter").defaultPrevented, true);
  assert.equal(h.ta.value, "");
  assert.equal(h.open(), false);
});
test("меню: фокус пішов із поля на іншу кнопку композера — меню закрите", async () => {
  const h = menuHarness();
  h.type("/co");
  h.document.activeElement = h.sendBtn;
  h.fire("focusout", { target: h.ta });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(h.open(), false);
});
test("меню: стрілки ведуть `aria-activedescendant`", () => {
  const h = menuHarness();
  h.type("/co");
  assert.equal(h.attrs["aria-activedescendant"], "agc-slash-0");
  h.key("ArrowDown");
  assert.equal(h.attrs["aria-activedescendant"], "agc-slash-1");
});
