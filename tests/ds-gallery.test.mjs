/* Повнота вітрини: кожен будівник `*HTML` з `app/ds-*.js` і кожен варіант зі спеки (3.1) є серед `CASES`. Новий будівник
   без випадку у вітрині — червоний тест: компонент, якого не видно, ніхто не перевірить очима. */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { CASES } from "../app/ds-gallery.js";
import { BUTTON_KINDS } from "../app/ds-button.js";
import { TONES } from "../app/ds-tag.js";
import { BUBBLE_TONES } from "../app/ds-bubble.js";

const APP = new URL("../app/", import.meta.url);
/** Будівник → компонент у `CASES`. Новий будівник додається сюди разом зі своїми випадками. */
const BUILDER_OF = {
  buttonHTML: "button", splitButtonHTML: "split", badgeHTML: "badge", kbdHTML: "kbd", chipHTML: "chip",
  fieldHTML: "field", segmentHTML: "segment",
  menuHTML: "menu", searchMenuHTML: "menu", searchListHTML: "menu", tipHTML: "tooltip", toastHTML: "toast", toastHostHTML: "toast", dialogHTML: "dialog",
  paletteHTML: "palette", paletteListHTML: "palette",
  rowHTML: "row", treeHTML: "tree", rowGhostHTML: "tree", rowLineHTML: "tree",
  tabsHTML: "tabs", tabListHTML: "tabs", panelHTML: "panel", gripHTML: "grip",
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
  bubbleHTML: "bubble", replyFieldHTML: "reply", itemChipHTML: "chip", promptHTML: "prompt",
  composerShellHTML: "composer", composerNoteHTML: "composer", composerChipsHTML: "composer",
};
const has = (component, variant, state) => CASES.some((c) => c.component === component
  && (variant == null || c.variant === variant) && (state == null || c.state === state));

test("кожен будівник з app/ds-*.js має компонент у вітрині", async () => {
  const files = readdirSync(APP).filter((f) => /^ds-.+\.js$/.test(f) && f !== "ds-gallery.js");
  const builders = [];
  for (const f of files) builders.push(...Object.keys(await import(new URL(f, APP))).filter((k) => k.endsWith("HTML")));
  assert.deepEqual(builders.filter((b) => !BUILDER_OF[b]).sort(), [], "будівник без запису в BUILDER_OF");
  assert.deepEqual(builders.filter((b) => !has(BUILDER_OF[b])).sort(), [], "будівник без випадку у вітрині");
});

test("кнопка: кожен вид у кожному стані, розміри, лише іконка, клавіша, pressed, expanded", () => {
  for (const kind of BUTTON_KINDS) for (const state of ["rest", "hover", "active", "focus", "disabled"]) {
    assert.ok(has("button", kind, state), `button ${kind} ${state}`);
  }
  for (const v of ["sm", "xs", "icon", "kbd", "pressed", "expanded"]) assert.ok(has("button", v), `button ${v}`);
  assert.ok(has("split", "primary"));
});

test("бейдж — кожен тон у двох розмірах; клавіша; чип у станах", () => {
  for (const tone of TONES) { assert.ok(has("badge", tone, "rest")); assert.ok(has("badge", tone, "sm")); }
  assert.ok(has("kbd"));
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("chip", null, s), `chip ${s}`);
});

test("поле і сегмент — усі стани зі спеки", () => {
  for (const [v, s] of [["empty", "rest"], ["empty", "hover"], ["empty", "focus"], ["filled", "rest"], ["kbd", "rest"], ["invalid", "rest"], ["disabled", "rest"]]) {
    assert.ok(has("field", v, s), `field ${v} ${s}`);
  }
  for (const v of ["text", "why", "icons", "sm"]) assert.ok(has("segment", v), `segment ${v}`);
  assert.ok(has("segment", "text", "focus"));
});

test("оверлеї: меню в станах, тултіп, тост (з дією, у ведучому), діалог (звичайний, небезпечний, широкий), палітра", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("menu", "items", s), `menu ${s}`);
  for (const v of ["plain", "kbd"]) assert.ok(has("tooltip", v), `tooltip ${v}`);
  for (const v of ["plain", "action", "in host"]) assert.ok(has("toast", v), `toast ${v}`);
  for (const v of ["default", "danger", "wide"]) assert.ok(has("dialog", v), `dialog ${v}`);
  for (const v of ["results", "query", "empty"]) assert.ok(has("palette", v), `palette ${v}`);
});

test("жоден випадок не має `title` — тултіп і `title` разом дали б дві підказки", () => {
  assert.deepEqual(CASES.filter((c) => /\stitle="/.test(c.html)).map((c) => `${c.component}/${c.variant}`), []);
});

test("id у вітрині унікальні — поповери, діалоги й палітри шукаються за id", () => {
  const ids = CASES.flatMap((c) => [...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});

/* ───── 1c: мікровзаємодії (спека компонентів, 5.2–5.3) ───── */
import { MOTION, motionHTML } from "../app/ds-gallery.js";
import { TRANSITION_PROPS, TRANSITION_EXCEPTIONS } from "./_ds-css.mjs";

/** Рядки таблиці 5.3 спеки — по запису `MOTION` на кожен. Новий рядок спеки додається сюди й у `MOTION` разом. */
const ROWS_5_3 = ["button-hover", "button-press", "field-focus", "segment-select", "menu-open", "menu-highlight",
  "tooltip-show", "toast", "dialog", "palette-highlight"];

/** Рядки таблиці 5.4: партія 2a, партія 2b і піни (поле відповіді). Марка агента острівця — анімація Флоу (`agent-mark.js`), картки нема. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip",
  "island-status", "island-chips", "number-scrub", "number-changed", "comment-new", "comment-resolve", "comment-reply",
  "reply-open"];

test("MOTION: по запису на кожен рядок таблиць 5.3 і 5.4 — без зайвих і без повторів", () => {
  assert.deepEqual(MOTION.map((m) => m.id), [...ROWS_5_3, ...ROWS_5_4]);
});

test("MOTION: поля картки за 5.2 — кроки 1…4, криві токенів, словники keyboard / interrupt / reduced", () => {
  for (const m of MOTION) {
    for (const t of [m.enter, m.exit].filter(Boolean)) {
      assert.ok(Number.isInteger(t.d) && t.d >= 1 && t.d <= 4, `${m.id}: крок ${t.d}`);
      assert.ok(["out", "inOut", "in"].includes(t.ease), `${m.id}: крива ${t.ease}`);
    }
    assert.ok(["jump", "same", "none"].includes(m.keyboard), `${m.id}: keyboard ${m.keyboard}`);
    assert.ok(["retarget", "replace", "none"].includes(m.interrupt), `${m.id}: interrupt ${m.interrupt}`);
    assert.ok(["fade", "jump", "none"].includes(m.reduced), `${m.id}: reduced ${m.reduced}`);
    assert.equal(m.animates.length === 0, m.enter == null && m.exit == null, `${m.id}: нічого не рухається ⇔ немає ні появи, ні зникнення`);
    assert.ok(m.loop === undefined || (Number.isInteger(m.loop) && m.loop >= 2 && m.enter), `${m.id}: loop — ціле ≥ 2 разом із появою`);
    assert.ok(m.component && m.name && m.trigger && m.note, `${m.id}: тексти картки`);
  }
});

test("MOTION називає лише те, що пропускає охоронець ds.css (М5)", () => {
  /* `scroll` — прокрутку веде твін на годиннику (вкладки), а не перехід CSS: охоронець ds.css її не бачить. */
  const allowed = [...TRANSITION_PROPS, ...Object.values(TRANSITION_EXCEPTIONS).flat(), "scroll"];
  assert.deepEqual(MOTION.flatMap((m) => m.animates.filter((p) => !allowed.includes(p)).map((p) => `${m.id}: ${p}`)), []);
});

test("розділ Motion: картка, живий екземпляр і «Replay» на кожен запис; id унікальні разом із випадками", () => {
  const html = motionHTML();
  for (const m of MOTION) {
    for (const attr of [`data-motion="${m.id}"`, `id="m-${m.id}"`, `data-replay="${m.id}"`]) assert.ok(html.includes(attr), `${m.id}: ${attr}`);
  }
  const ids = [...CASES, { html }].flatMap((c) => [...c.html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});

/* ───── 2a: складені — рядок дерева, вкладки, панель ───── */
test("рядок дерева й дерево: стани зі спеки, тека, листок, бейджі, глибина, «всередину», перетягування", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("row", "page", s), `row page ${s}`);
  for (const s of ["current", "multi"]) assert.ok(has("row", "selected", s), `row selected ${s}`);
  for (const v of ["folder", "leaf", "badges", "deep", "drop"]) assert.ok(has("row", v), `row ${v}`);
  assert.ok(has("tree", "pages"));
  for (const s of ["line", "ghost", "gone"]) assert.ok(has("tree", "drag", s), `tree drag ${s}`);
});

test("вкладки: смуга з усіма станами агента, вкладка в станах, заблокований агент", () => {
  const strip = CASES.find((c) => c.component === "tabs" && c.variant === "strip").html;
  for (const s of ["working", "waiting", "done"]) assert.match(strip, new RegExp(`ds-tab__state--${s}`), `strip ${s}`);
  assert.ok(has("tabs", "state", "blocked"));
  for (const s of ["hover", "focus"]) assert.ok(has("tabs", "tab", s), `tab ${s}`);
});

test("панель з обох боків і ручка ширини в станах", () => {
  for (const v of ["right", "left"]) assert.ok(has("panel", v), `panel ${v}`);
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("grip", "width", s), `grip ${s}`);
});

/* ───── 2b: острівець, поля інспектора, картка коментаря ───── */
test("острівець: лише інструменти, агент у станах (зокрема з бейджем і крапкою, панель відкрита), done — з чипами змінених сторінок", () => {
  assert.ok(has("island", "tools", "rest"));
  for (const s of ["idle", "reading", "checking", "off"]) assert.ok(has("island", "agent", s), `island ${s}`);
  for (const s of ["working", "waiting", "stopped"]) assert.ok(has("island", "signals", s), `island ${s}`);
  assert.ok(has("island", "pressed", "open"));
  const html = (s) => CASES.find((c) => c.component === "island" && c.state === s).html;
  assert.match(html("working"), /ds-badge/);
  assert.match(html("waiting"), /ds-island__alert/);
  assert.match(html("open"), /aria-pressed="true" aria-label="Agent"/);
  assert.match(CASES.find((c) => c.component === "island" && c.variant === "done").html, /ds-island__chips/);
  const keys = CASES.filter((c) => c.component === "island").map((c) => (c.html.match(/data-am-key="([^"]+)"/) ?? [])[1]).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length, "у кожного острівця свій годинник марки");
});

test("поля інспектора: число в станах, змінене, без одиниці; токен і «не токен», без зразка", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("number", "axis", s), `number ${s}`);
  for (const v of ["changed", "plain"]) assert.ok(has("number", v), `number ${v}`);
  for (const s of ["token", "off"]) assert.ok(has("token", "colour", s), `token ${s}`);
  assert.ok(has("token", "spacing"));
});

test("бульбашка (спека пінів 3.1, 2.1): кожен тон, дві цифри; агентська — силует логотипа в трьох тонах, дві цифри, без номера", () => {
  for (const tone of BUBBLE_TONES) assert.ok(has("bubble", "tone", tone), `bubble ${tone}`);
  for (const s of ["ink", "ask", "done"]) assert.ok(has("bubble", "agent", s), `bubble agent ${s}`);
  for (const v of ["agent-wide", "agent-logo", "wide"]) assert.ok(has("bubble", v), `bubble ${v}`);
  assert.ok(!has("bubble", "mark") && !has("bubble", "mark-only"), "марки в бульбашці більше нема");
});

test("поле відповіді (спека пінів 3.3): у станах, відкрите, з чернеткою, вісім рядків, Enter для агента", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("reply", "field", s), `reply ${s}`);
  for (const v of ["draft", "long", "enter"]) assert.ok(has("reply", v), `reply ${v}`);
});

test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями, агентська й «агент чекає»", () => {
  for (const s of ["rest", "hover"]) assert.ok(has("comment", "card", s), `comment ${s}`);
  for (const v of ["new", "resolved", "replies"]) assert.ok(has("comment", v), `comment ${v}`);
  for (const s of ["open", "ask"]) assert.ok(has("comment", "agent", s), `comment agent ${s}`);
});
