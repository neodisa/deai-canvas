/* Острівець, етап B1: торець капсули (`agent.send`, рішення 07.12 «Зрощена») — розмітка, перевірки входу, доступність, кільце фокуса всередині
   торця (контраст із токенів у двох темах), зона натискання, CSS без літералів поза приватними змінними. Оновлення на місці — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, SEND_KINDS } from "../app/ds-island.js";
import { CASES } from "../app/ds-gallery.js";
import { dsTheme, contrast, declarations, stripComments, stripMedia } from "./_ds-eval.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const SEND = { text: 3, label: "Send the batch: 3 edits", tip: "Send · 3" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];
const BTN = (cls, rest) => `<button type="button" class="ds-btn ds-island__send${cls}" data-island="send"${rest}</button>`;
const UP = '<svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-up"/></svg>';

test("торець: остання кнопка капсули, світлий primary; капсула позначена `data-cap=\"send\"`; число — окремим елементом", () => {
  const html = islandHTML({ agent: agent("idle", { send: SEND }), toolsHTML: "<b>T</b>" });
  assert.match(html, /<div class="ds-island__agent" role="group" aria-label="Agent" data-cap="send">/);
  assert.ok(html.includes(BTN(" ds-btn--primary", ` aria-label="Send the batch: 3 edits" data-tip="Send · 3">${UP}<span class="ds-island__send-n">3</span>`)), html);
  assert.match(html, /<\/span><\/button><\/div><div class="ds-island__tools"><b>T<\/b><\/div>/, "торець — у капсулі, після пігулки, перед інструментами");
  assert.deepEqual(SEND_KINDS, ["primary", "default"]);
});

test("`pressed`: нема — звичайна дія; false — можна поставити в чергу; true — у черзі. Іконка й підказка з клавішею — від викликача", () => {
  const at = (send) => islandHTML({ agent: agent("working", { send }) }).match(/<button type="button" class="ds-btn ds-island__send[^>]*>/)[0];
  assert.doesNotMatch(at(SEND), /aria-pressed/);
  assert.match(at({ ...SEND, pressed: false }), / aria-pressed="false" aria-label=/);
  assert.match(at({ ...SEND, pressed: true, icon: "clock" }), / aria-pressed="true" aria-label=/);
  assert.match(islandHTML({ agent: agent("working", { send: { ...SEND, pressed: true, icon: "clock" } }) }), /<use href="#i-clock"\/>/);
  assert.match(at({ ...SEND, kbd: "⌘↵" }), / data-tip="Send · 3" data-tip-kbd="⌘↵" aria-keyshortcuts="(?:Meta|Control)\+Enter">/);
  assert.equal(at({ label: "Send" }).includes('data-tip="Send"'), true, "підказка за замовчуванням — назва");
});

test("вид default — без primary; без числа — лише іконка; текст і назва екрануються", () => {
  const def = islandHTML({ agent: agent("idle", { send: { ...SEND, kind: "default" } }) });
  assert.match(def, /<button type="button" class="ds-btn ds-island__send" data-island="send"/);
  const round = islandHTML({ agent: agent("idle", { send: { label: "Send" } }) });
  assert.doesNotMatch(round, /ds-island__send-n/);
  const raw = islandHTML({ agent: agent("idle", { send: { text: "<3>", label: "<b>", tip: "<t>" } }) });
  assert.doesNotMatch(raw, /<(3|b|t)>/);
  assert.match(raw, /aria-label="&lt;b&gt;" data-tip="&lt;t&gt;">.*&lt;3&gt;/);
});

test("перевірки входу: невідомий вид, нема назви, торець разом із «+», лічильником чи бейджем — помилка (число несе сам торець)", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { ...SEND, kind: "ghost" } }) }), RangeError);
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { text: 1 } }) }), /label/);
  for (const other of [{ add: { label: "Ask" } }, { counter: { label: "Panel" } }, { count: { text: 1 } }]) {
    assert.throws(() => islandHTML({ agent: agent("idle", { send: SEND, ...other }) }), /count itself/, Object.keys(other)[0]);
  }
});

test("без `send` розмітка без `data-cap` і без торця — капсула як була", () => {
  const html = islandHTML({ agent: agent("idle", { add: { label: "Ask", kbd: "G" } }) });
  assert.doesNotMatch(html, /data-cap|ds-island__send/);
});

test("оновлення на місці: `setIslandAgent` кличе `syncSend`; новий торець вставляється, а не перестворюється (фокус при зникненні торця — поведінковий тест `ds-island-review`)", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const set = src.slice(src.indexOf("export function setIslandAgent("));
  assert.match(set, /syncSend\(island, agent\);/);
  const sync = src.slice(src.indexOf("function syncSend("), src.indexOf("export function setIslandAgent(") - 1);
  assert.match(sync, /group\.insertAdjacentHTML\("beforeend", sendHTML\(agent\.send\)\);/, "новий торець вставляється, острівець не перебудовується");
  assert.doesNotMatch(sync, /innerHTML|outerHTML|replaceWith/, "жодного перестворення вузла торця");
});

test("вітрина: торець у станах — вільний (rest, hover, focus), звичайний (rest, focus), зайнятий, у черзі (rest, hover, focus); `data-ds-force` лише на торці", () => {
  const send = CASES.filter((c) => c.component === "island" && c.variant === "send");
  assert.deepEqual(send.map((c) => c.state), ["rest", "hover", "focus", "default", "default-focus", "busy", "queued", "queued-hover", "queued-focus"]);
  for (const c of send) {
    const forced = c.html.match(/data-ds-force="([a-z]+)"/)?.[1];
    assert.equal(forced, { hover: "hover", focus: "focus", "default-focus": "focus", "queued-hover": "hover", "queued-focus": "focus" }[c.state], c.state);
    if (forced) assert.match(c.html, /data-island="send" data-ds-force=/, "примус — на торці, не на корені");
  }
  assert.match(send.find((c) => c.state === "queued").html, /aria-pressed="true"/);
  assert.match(send.find((c) => c.state === "busy").html, /aria-pressed="false"/);
});

test("CSS торця: капсула обрізає (overflow), пігулка округлена лише зліва, торець — лише справа; у черзі — порожній із контуром --ds-accent", () => {
  assert.match(rule('.ds-island__agent[data-cap="send"]'), /overflow:hidden/);
  assert.match(rule('.ds-island__agent[data-cap="send"]>.ds-island__pill'), /border-radius:var\(--ds-r-full\) 0 0 var\(--ds-r-full\)/);
  assert.match(rule(".ds-island__send.ds-btn"), /border-radius:0 var\(--ds-r-full\) var\(--ds-r-full\) 0/);
  assert.match(rule(".ds-island__send.ds-btn"), /--_h:var\(--ds-h-3\)/, "висота капсули, 32");
  assert.match(rule(".ds-island__send.ds-btn--primary"), /box-shadow:none/);
  const q = rule('.ds-island__send.ds-btn[aria-pressed="true"]');
  assert.match(q, /background-color:transparent;background-image:none;box-shadow:inset 0 0 0 var\(--_edge\) var\(--ds-accent\);color:var\(--ds-fg-1\)/);
  assert.match(rule('.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-force~="hover"])'), /background-color:var\(--ds-hover\)/);
});

test("кільце фокуса торця — всередині (відʼємний відступ не менший за товщину); колір за видом: темне на світлому primary, звичайне `--ds-focus` на звичайному й на порожньому", () => {
  const ring = rule('.ds-island__send.ds-btn:is(:focus-visible,[data-ds-force~="focus"])');
  assert.match(ring, /outline:2px solid var\(--ds-focus\);outline-offset:var\(--_in\)/, "основне правило — звичайне кільце");
  assert.match(rule('.ds-island__send.ds-btn--primary:not([aria-pressed="true"]):is(:focus-visible,[data-ds-force~="focus"])'), /outline-color:var\(--ds-on-accent\)/);
  assert.match(rule('.ds-island__send.ds-btn[aria-pressed="true"]:is(:focus-visible,[data-ds-force~="focus"])'), /outline-color:var\(--ds-focus\)/);
  const inset = Number(/--_in:(-\d+)px/.exec(rule(".ds-island__send.ds-btn"))[1]);
  assert.ok(inset < 0 && -inset >= 2, `кільце 2 px лежить усередині: відступ ${inset}px`);
  assert.equal(inset, -4);
});

/* колір кільця — з тих самих правил, що малюють торець (primary, звичайний, порожній «у черзі»), а не з пам'яті про те, яке правило де; тло під кільцем — заливка primary чи тло капсули */
const SEND_RINGS = (() => {
  const colour = (sel) => /outline(?:-color)?:(?:2px solid )?var\((--ds-[a-z0-9-]+)\)/.exec(rule(sel))?.[1];
  const F = ':is(:focus-visible,[data-ds-force~="focus"])';
  const base = colour(`.ds-island__send.ds-btn${F}`);
  return {
    primary: { ring: colour(`.ds-island__send.ds-btn--primary:not([aria-pressed="true"])${F}`) ?? base, surface: "--ds-accent" },
    default: { ring: base, surface: "--ds-bg-raised" },
    hollow: { ring: colour(`.ds-island__send.ds-btn[aria-pressed="true"]${F}`) ?? base, surface: "--ds-bg-raised" },
  };
})();

test("контраст кільця з токенів — у всіх просторах, контрастах і обох темах: у трьох видах торця (primary, звичайний, порожній «у черзі») — 3:1 і більше (WCAG 1.4.11) проти тла, на якому кільце лежить", () => {
  assert.equal(SEND_RINGS.primary.ring, "--ds-on-accent");
  assert.equal(SEND_RINGS.default.ring, "--ds-focus");
  assert.equal(SEND_RINGS.hollow.ring, "--ds-focus");
  let min = Infinity;
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    for (const [kind, { ring, surface }] of Object.entries(SEND_RINGS)) {
      const ratio = contrast(t.rgb(ring), t.rgb(surface));
      min = Math.min(min, ratio);
      assert.ok(ratio >= 3, `space ${space} contrast ${c} ${scene}: ${kind}: кільце ${ring} на ${surface} ${ratio.toFixed(2)}`);
    }
  }
  assert.ok(Number.isFinite(min));
});

test("зона натискання торця: висота — --ds-h-3 (32), ширина — іконка 16 + відступи з токенів — не менше 24×24 (WCAG 2.5.8)", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  const px = (name) => parseFloat(root.get(name));
  assert.ok(px("--ds-h-3") >= 24);
  const pad = rule(".ds-island__send.ds-btn").match(/padding:0 var\(--(ds-g-\d)\) 0 var\(--(ds-g-\d)\)/);
  assert.ok(pad, "відступи — токени");
  assert.ok(16 + px(`--${pad[1]}`) + px(`--${pad[2]}`) >= 24);
});
