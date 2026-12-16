/* Блок промпта ДС (етап B1, «Зовні»): розмітка, копіювання через буфер із запасним виділенням тексту, підміна назви кнопки, CSS, вітрина. Підроблене
   середовище — лише те, чого торкається `attachPrompt`; справжній буфер і виділення — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { promptHTML, copyPrompt, attachPrompt, PROMPT_COPIED_MS } from "../app/ds-prompt.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const PROMPT = { text: "Take <open> comments & work.", copyLabel: "Copy", copiedLabel: "Copied" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("блок: код із текстом (екранованим) і кнопка «Скопіювати» (ghost, xs, іконка copy); назви — у data-атрибутах для підміни", () => {
  const html = promptHTML(PROMPT);
  assert.match(html, /^<div class="ds-prompt" data-copy-label="Copy" data-copied-label="Copied"><code class="ds-prompt__text">Take &lt;open&gt; comments &amp; work\.<\/code><button type="button" class="ds-btn ds-btn--ghost ds-btn--xs" data-prompt-copy aria-live="polite"><svg/);
  assert.match(html, /<span class="ds-btn__label">Copy<\/span><\/button><\/div>$/);
  assert.equal(textOf(html), "Take &lt;open&gt; comments &amp; work.Copy");
  assert.match(promptHTML({ ...PROMPT, attrs: 'id="p1"' }), /^<div class="ds-prompt" id="p1" data-copy-label/);
});

test("перевірки входу: без тексту чи без назв кнопки — помилка", () => {
  assert.throws(() => promptHTML({ ...PROMPT, text: "" }), /text/);
  assert.throws(() => promptHTML({ ...PROMPT, copyLabel: "" }), /copyLabel/);
  assert.throws(() => promptHTML({ ...PROMPT, copiedLabel: "" }), /copiedLabel/);
});

test("copyPrompt: true, коли буфер прийняв; false — без буфера, без writeText, при відмові; нічого не кидає", async () => {
  const got = [];
  assert.equal(await copyPrompt("x", { writeText: async (s) => { got.push(s); } }), true);
  assert.deepEqual(got, ["x"]);
  assert.equal(await copyPrompt("x", undefined), false);
  assert.equal(await copyPrompt("x", {}), false);
  assert.equal(await copyPrompt("x", { writeText: async () => { throw new Error("denied"); } }), false);
  assert.equal(await copyPrompt("x", { writeText() { throw new Error("sync"); } }), false);
});

/** Підробка кореня блока: кнопка, підпис кнопки, код, виділення, таймери. */
function fakeRoot() {
  const label = { textContent: "Copy" }, code = { textContent: "the prompt" };
  const listeners = {}, ranges = [], selection = { removed: 0, added: [], removeAllRanges() { this.removed += 1; }, addRange(r) { this.added.push(r); } };
  const btn = { querySelector: () => label, addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: (t) => { delete listeners[t]; } };
  const timers = [];
  const win = { getSelection: () => selection, navigator: {}, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; } };
  const root = {
    ownerDocument: { defaultView: win, createRange: () => { const r = { node: null, selectNodeContents(n) { r.node = n; } }; ranges.push(r); return r; } },
    querySelector: (sel) => (sel === "[data-prompt-copy]" ? btn : code),
    getAttribute: (n) => ({ "data-copy-label": "Copy", "data-copied-label": "Copied" })[n],
  };
  return { root, label, code, listeners, selection, ranges, timers, win };
}

test("attachPrompt: вдале копіювання — назва кнопки «Copied» на PROMPT_COPIED_MS, потім «Copy»; буфер дістає текст коду", async () => {
  const f = fakeRoot(), got = [];
  attachPrompt(f.root, { clipboard: { writeText: async (s) => { got.push(s); } }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click();
  assert.deepEqual(got, ["the prompt"]);
  assert.equal(f.label.textContent, "Copied");
  assert.equal(f.timers.at(-1).ms, PROMPT_COPIED_MS);
  f.timers.at(-1).f();
  assert.equal(f.label.textContent, "Copy");
  assert.equal(f.selection.added.length, 0, "вдало — виділення не чіпаємо");
});

test("attachPrompt: буфер недоступний чи відмовив — виділяється текст коду (⌘C доводить справу), назва кнопки не мінялась", async () => {
  const f = fakeRoot();
  attachPrompt(f.root, { clipboard: { writeText: async () => { throw new Error("denied"); } }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click();
  assert.equal(f.label.textContent, "Copy");
  assert.equal(f.ranges.length, 1);
  assert.equal(f.ranges[0].node, f.code);
  assert.equal(f.selection.removed, 1);
  assert.equal(f.selection.added[0], f.ranges[0]);
});

test("attachPrompt: повторний клік скидає таймер; destroy знімає слухач, таймер і повертає назву", async () => {
  const f = fakeRoot();
  const api = attachPrompt(f.root, { clipboard: { writeText: async () => {} }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click(); await f.listeners.click();
  assert.equal(f.timers.filter((t) => t.dead).length, 1, "перший таймер скасовано");
  api.destroy();
  assert.equal(f.listeners.click, undefined);
  assert.equal(f.label.textContent, "Copy");
});

test("attachPrompt після destroy: ні назва, ні таймер, ні виділення, коли буфер відповів пізніше (вдало чи відмовою) — і повторний destroy нічого не псує", async () => {
  for (const ok of [true, false]) {
    const f = fakeRoot();
    let answer;
    const clipboard = { writeText: () => new Promise((res, rej) => { answer = ok ? res : () => rej(new Error("denied")); }) };
    const api = attachPrompt(f.root, { clipboard, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
    const click = f.listeners.click();
    api.destroy();
    answer();
    await click;
    assert.equal(f.label.textContent, "Copy", `ok=${ok}: назву не чіпаємо`);
    assert.equal(f.timers.length, 0, `ok=${ok}: таймер не ставимо`);
    assert.equal(f.selection.added.length, 0, `ok=${ok}: нічого не виділяємо`);
    assert.equal(f.ranges.length, 0);
    api.destroy();
    assert.equal(f.label.textContent, "Copy");
  }
});

test("CSS: блок — вдавлене поле (--ds-bg-sunken, шов --ds-line-1); текст — моноширинний, виділяється одним кліком й переноситься будь-де; кнопка не стискається", () => {
  assert.match(CSS, /\.ds-prompt\{display:flex;align-items:flex-start;gap:var\(--ds-g-4\);padding:var\(--ds-g-4\);border-radius:var\(--ds-r-2\);background:var\(--ds-bg-sunken\);\s*box-shadow:inset 0 0 0 1px var\(--ds-line-1\)\}/);
  const t = CSS.match(/\.ds-prompt__text\{([^}]*)\}/)[1];
  assert.match(t, /font-family:var\(--ds-mono\)/);
  assert.match(t, /overflow-wrap:anywhere;user-select:all/);
  assert.match(CSS, /\.ds-prompt>\.ds-btn\{flex:none\}/);
});

test("вітрина: блок промпта є, одним випадком", () => {
  assert.equal(CASES.filter((c) => c.component === "prompt").length, 1);
  assert.match(CASES.find((c) => c.component === "prompt").html, /^<div class="ds-prompt"/);
});
