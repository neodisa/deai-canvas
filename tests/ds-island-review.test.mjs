/* Острівець ДС, етап B1, після ревʼю: перевірка значка торця до будь-якої зміни вузла (S5); `agent.tip` і `agent.description` пігулки, на місці (S7); контраст
   перелива на справжніх тлах пігулки (S3); `forced-colors` (S9); поведінка `syncSend` і `syncCount` на підробному DOM (S8): той самий вузол, кожен атрибут, число, значок,
   зникнення й фокус. Справжній браузер — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, setIslandAgent, syncSend, syncCount } from "../app/ds-island.js";
import { dsTheme, contrast } from "./_ds-eval.mjs";
import { isMacPlatform } from "../app/key-hint.js";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const SRC = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");

/* ---- S5: значок валідується до будь-якої зміни ---- */
test("значок торця: невідомий — помилка в розмітці й у `setIslandAgent` ДО першої зміни вузла острівця", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { label: "Send", icon: "no-such-icon" } }) }), /icon/);
  const writes = [];
  const island = new Proxy({}, { get: (_, k) => (...a) => { writes.push([k, ...a]); } });
  assert.throws(() => setIslandAgent(island, agent("working", { send: { label: "Send", icon: "no-such-icon" } }), {}), /icon/);
  assert.deepEqual(writes, [], "острівець не чіпано");
  assert.doesNotThrow(() => islandHTML({ agent: agent("idle", { send: { label: "Send", icon: "clock" } }) }));
});

/* ---- S7: підказка й опис пігулки ---- */
test("пігулка: `agent.tip` — підказка (типово назва), `agent.description` — `aria-description`; без них розмітка як була", () => {
  const pill = (a) => islandHTML({ agent: a }).match(/<button type="button" class="ds-island__pill"[^>]*>/)[0];
  assert.match(pill(agent("idle")), / aria-label="Agent" data-tip="Agent">$/);
  assert.match(pill(agent("idle", { tip: "Open the agent above the island", description: "Opens the composer" })), / data-tip="Open the agent above the island" aria-description="Opens the composer">$/);
  assert.match(pill(agent("idle", { tip: "<b>", description: "<i>" })), /data-tip="&lt;b&gt;" aria-description="&lt;i&gt;"/);
});

test("`setIslandAgent` міняє підказку й опис пігулки на місці: ставить, міняє, повертає назву й знімає опис", () => {
  const set = SRC.slice(SRC.indexOf("export function setIslandAgent("));
  assert.match(set, /pill\.setAttribute\("data-tip", agent\.tip \?\? agent\.name\);/);
  assert.match(set, /if \(agent\.description\) pill\.setAttribute\("aria-description", agent\.description\); else pill\.removeAttribute\("aria-description"\);/);
});

/* ---- S3: контраст перелива на справжніх тлах ---- */
const over = (bg, fg, a) => bg.map((b, i) => Math.round(b + (fg[i] - b) * a));
test("контраст перелива: обидва кольори градієнта й рівний колір «менше руху» ≥ 4,5:1 на справжніх тлах пігулки — капсула, наведення, натиснута (обидві теми, усі простори й контрасти)", () => {
  assert.match(CSS, /linear-gradient\(to right,var\(--ds-fg-2\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-2\) var\(--_b\)\)/);
  let min = Infinity;
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    const raised = t.rgb("--ds-bg-raised"), fg1 = t.rgb("--ds-fg-1");
    const capsule = over(raised, fg1, 0.06);                                   // `--ds-hover` = fg-1 на 6 %
    const bgs = { capsule, hover: over(capsule, fg1, 0.06), pressed: over(capsule, fg1, 0.11) };
    for (const [bn, bg] of Object.entries(bgs)) for (const name of ["--ds-fg-2", "--ds-fg-1"]) {
      const r = contrast(t.rgb(name), bg);
      min = Math.min(min, r);
      assert.ok(r >= 4.5, `space ${space} contrast ${c} ${scene} ${bn} ${name}: ${r.toFixed(2)}`);
    }
  }
  assert.ok(Number.isFinite(min));
});

test("токен тла пігулки справді такий: `--ds-hover` — fg-1 на 6 %, `--ds-selected` — на 11 %, капсула — `--ds-hover` (інакше контрастний тест рахує не те)", () => {
  assert.match(TOKENS, /--ds-hover:color-mix\(in oklch,var\(--ds-fg-1\) 6%,transparent\)/);
  assert.match(TOKENS, /--ds-selected:color-mix\(in oklch,var\(--ds-fg-1\) 11%,transparent\)/);
  assert.match(CSS, /\.ds-island__agent\{[^}]*background:var\(--ds-hover\)\}/);
  assert.match(CSS, /\.ds-island__pill:is\(:hover,\[data-ds-force~="hover"\]\)\{background:var\(--ds-hover\)\}/);
  assert.match(CSS, /\.ds-island__pill\[aria-pressed="true"\]\{background:var\(--ds-selected\)\}/);
});

/* ---- резерв: слово, яке ділять кілька станів «у роботі» ---- */
test("резерв ширини: два стани «у роботі» з одним словом дають в резерві одне слово з трикрапкою, не два", () => {
  const html = islandHTML({ agent: agent("idle", { shimmer: true, words: { ...WORDS, thinking: "Working" } }) });
  const reserve = [...html.matchAll(/<span class="ds-island__w" data-reserve>([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.equal(reserve.filter((w) => w === "Working…").length, 1);
  assert.equal(new Set(reserve).size, reserve.length, "жодного повтору в резерві");
});

/* ---- S9: forced-colors ---- */
test("`forced-colors: active`: градієнта в тексті нема, шов торців і контур порожнього торця — справжні рамки (токен товщини, системні кольори)", () => {
  const m = CSS.match(/@media \(forced-colors:active\)\{([\s\S]*?)\n\}/);
  assert.ok(m, "блок forced-colors є");
  const b = m[1];
  assert.match(b, /\.ds-island__w--busy\{animation:none;color:CanvasText;background-image:none\}/);
  assert.match(b, /\.ds-island__send\.ds-btn\{border-left:1px solid ButtonText\}/);
  assert.match(b, /\.ds-island__send\.ds-btn\[aria-pressed="true"\]\{border:var\(--_edge\) solid Highlight\}/);
  assert.match(b, /\.ds-island__tally\{border-left:1px solid ButtonText\}/);
});

/* ---- S8: syncSend і syncCount на підробному DOM ---- */
class Fake {
  constructor(tag, doc, attrs = {}) { this.tag = tag; this.doc = doc; this.ownerDocument = doc; this.attrs = new Map(Object.entries(attrs)); this.kids = []; this.classes = new Set((attrs.class ?? "").split(" ").filter(Boolean)); this.text = ""; this.removed = false; }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  get classList() { const s = this.classes; return { toggle: (c, on) => { if (on) s.add(c); else s.delete(c); return on; }, contains: (c) => s.has(c) }; }
  contains(el) { return el === this || this.kids.some((k) => k.contains(el)); }
  focus() { this.doc.activeElement = this; }
  remove() { this.removed = true; }
  get textContent() { return this.text; }
  set textContent(v) { this.text = String(v); }
}
/** Розбір розмітки торця (`sendHTML`) у підробні вузли: кнопка з атрибутами, `svg > use`, `span.ds-island__send-n`. */
function parseSend(html, doc) {
  const open = /^<button([^>]*)>/.exec(html);
  const attrs = Object.fromEntries([...open[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const btn = new Fake("button", doc, attrs);
  btn.kids = [...html.slice(open[0].length).matchAll(/<svg[^>]*><use href="([^"]*)"\/><\/svg>|<span class="ds-island__send-n">([^<]*)<\/span>/g)]
    .map((m) => (m[1] ? Object.assign(new Fake("svg", doc), { use: new Fake("use", doc, { href: m[1] }) }) : Object.assign(new Fake("span", doc, { class: "ds-island__send-n" }), { text: m[2] })));
  return btn;
}
function fakeCapsule({ withSend = null, focusSend = false } = {}) {
  const doc = { activeElement: null };
  const pill = new Fake("pill", doc, { class: "ds-island__pill" });
  const group = new Fake("group", doc, {});
  group.kids = [pill];
  group.writes = 0;
  group.querySelector = (sel) => {
    if (sel === '.ds-island__pill') return pill;
    if (sel === ':scope > [data-island="send"]') return group.kids.find((k) => k.tag === "button" && !k.removed) ?? null;
    throw new Error(`fake: ${sel}`);
  };
  group.insertAdjacentHTML = (pos, html) => { group.writes += 1; group.kids.push(parseSend(html, doc)); };
  const island = { querySelector: (sel) => { if (sel === ".ds-island__agent") return group; throw new Error(`fake: ${sel}`); } };
  const patch = (btn) => {
    btn.querySelector = (sel) => {
      if (sel === ":scope > .ds-island__send-n") return btn.kids.find((k) => k.tag === "span" && !k.removed) ?? null;
      if (sel === ":scope > svg use") return btn.kids.find((k) => k.tag === "svg" && !k.removed)?.use ?? null;
      if (sel === ":scope > svg") return btn.kids.find((k) => k.tag === "svg" && !k.removed) ?? null;
      throw new Error(`fake: ${sel}`);
    };
    btn.insertAdjacentHTML = (pos, html) => {
      const frag = parseSend(`<button>${html}</button>`, doc).kids;
      btn.kids = pos === "afterbegin" ? [...frag, ...btn.kids] : [...btn.kids, ...frag];
    };
    btn.kids.forEach((k) => { if (k.tag === "svg") k.remove = () => { k.removed = true; }; });
    return btn;
  };
  const origInsert = group.insertAdjacentHTML;
  group.insertAdjacentHTML = (pos, html) => { origInsert(pos, html); patch(group.kids.at(-1)); };
  if (withSend) { const b = patch(parseSend(withSend, doc)); b.setAttribute("data-island", "send"); group.kids.push(b); group.setAttribute("data-cap", "send"); if (focusSend) b.focus(); }
  return { island, group, pill, doc, send: () => group.kids.find((k) => k.tag === "button" && !k.removed) ?? null };
}
const SEND_HTML = '<button type="button" class="ds-btn ds-island__send ds-btn--primary" data-island="send" aria-label="Send 3" data-tip="Send · 3" data-tip-kbd="K" aria-keyshortcuts="K"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-up"/></svg><span class="ds-island__send-n">3</span></button>';

test("syncSend: торець зʼявляється вставкою (одна), група стає `data-cap=\"send\"`; повторний виклик із тим самим торцем нічого не вставляє", () => {
  const f = fakeCapsule();
  syncSend(f.island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }));
  assert.equal(f.group.writes, 1);
  assert.equal(f.group.getAttribute("data-cap"), "send");
  const cur = f.send();
  assert.equal(cur.getAttribute("aria-label"), "Send 3");
  syncSend(f.island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }));
  assert.equal(f.group.writes, 1, "не вставлено вдруге");
  assert.equal(f.send(), cur, "той самий вузол");
});

test("syncSend: той самий вузол міняє вид, чергу, назву, підказку, клавішу (і `aria-keyshortcuts`), число й значок; кожне — окремо", () => {
  const f = fakeCapsule({ withSend: SEND_HTML });
  const cur = f.send();
  const call = (send) => syncSend(f.island, agent("working", { send }));
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", kind: "default" });
  assert.equal(cur.classList.contains("ds-btn--primary"), false, "вид");
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", pressed: true });
  assert.equal(cur.getAttribute("aria-pressed"), "true", "у черзі");
  assert.equal(cur.classList.contains("ds-btn--primary"), true);
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", pressed: false });
  assert.equal(cur.getAttribute("aria-pressed"), "false");
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" });
  assert.equal(cur.getAttribute("aria-pressed"), null, "не черга — атрибута нема");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "K" });
  assert.deepEqual([cur.getAttribute("aria-label"), cur.getAttribute("data-tip")], ["Queue 3", "Next · 3"], "назва й підказка");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "⌘↵" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], ["⌘↵", `${isMacPlatform() ? "Meta" : "Control"}+Enter`], "клавіша");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "Ф" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], ["Ф", null], "кириличної клавіші в ARIA нема");
  call({ text: "3", label: "Queue 3", tip: "Next · 3" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], [null, null], "клавішу знято");
  call({ text: "4", label: "Queue 4", tip: "Next · 4" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n").textContent, "4", "число");
  const n = cur.querySelector(":scope > .ds-island__send-n");
  call({ text: "5", label: "Queue 5", tip: "Next · 5" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n"), n, "число — той самий вузол");
  call({ text: "", label: "Queue", tip: "Next" });
  assert.equal(n.removed, true, "числа нема — вузол знято");
  call({ text: "2", label: "Queue 2", tip: "Next · 2" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n").textContent, "2", "число повернулось");
  call({ text: "2", label: "Queue 2", tip: "Next · 2", icon: "clock" });
  assert.equal(cur.querySelector(":scope > svg use").getAttribute("href"), "#i-clock", "значок");
  const use = cur.querySelector(":scope > svg use");
  call({ text: "2", label: "Queue 2", tip: "Next · 2", icon: "clock" });
  assert.equal(cur.querySelector(":scope > svg use"), use, "той самий значок не міняється");
  assert.equal(f.send(), cur, "увесь цей час — один вузол");
  assert.equal(f.group.writes, 0, "нічого не вставлено в групу");
});

test("syncSend: торець зникає — вузол знято і `data-cap` знято; фокус із торця йде на пігулку, фокус деінде лишається", () => {
  const a = fakeCapsule({ withSend: SEND_HTML, focusSend: true });
  syncSend(a.island, agent("idle"));
  assert.equal(a.send(), null);
  assert.equal(a.group.getAttribute("data-cap"), null);
  assert.equal(a.doc.activeElement, a.pill, "фокус на пігулці");
  const b = fakeCapsule({ withSend: SEND_HTML });
  const other = new Fake("input", b.doc); other.focus();
  syncSend(b.island, agent("idle"));
  assert.equal(b.doc.activeElement, other, "чужий фокус не чіпаємо");
  const c = fakeCapsule();
  syncSend(c.island, agent("idle"));
  assert.equal(c.group.writes, 0);
  assert.equal(c.group.getAttribute("data-cap"), null);
});

test("syncCount: торець-число — той самий вузол, міняється лише текст; ті самі цифри нічого не пишуть; поява й зникнення — через `innerHTML`", () => {
  let textWrites = 0, t = "2";
  const node = { get textContent() { return t; }, set textContent(v) { textWrites += 1; t = v; } };
  const b2 = { writes: 0, html: "", querySelector: () => node, set innerHTML(v) { this.writes += 1; this.html = v; } };
  syncCount(b2, { text: 2, cap: true, label: "2 waiting" });
  assert.deepEqual([textWrites, b2.writes], [0, 0], "те саме число — жодного запису");
  syncCount(b2, { text: 3, cap: true, label: "3 waiting" });
  assert.deepEqual([t, textWrites, b2.writes], ["3", 1, 0], "інше число — лише текст того самого вузла");
  const empty = { writes: 0, html: "", querySelector: () => null, set innerHTML(v) { this.writes += 1; this.html = v; } };
  syncCount(empty, { text: 1, cap: true, label: "1 waiting" });
  assert.match(empty.html, /<span class="ds-island__tally">1<\/span>/, "поява — розмітка");
  syncCount(b2, null);
  assert.equal(b2.html, "", "зникнення — порожньо");
  syncCount(b2, { text: 4, tone: "warn" });
  assert.match(b2.html, /ds-badge/, "бейдж без cap — як було");
});
