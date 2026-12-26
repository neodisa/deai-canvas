// U1 «картки й чат», те, що не потребує нового сервера: значки замість підписів на кнопках місця, значки режимів, тихе «↑»,
// вкладки на всю ширину, пошук на весь рядок шапки, межі ширини правої панелі агента. Поведінку в браузері міряє живий
// `agent-cards-u1`.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang, t } from "../app/i18n.js";
import { modeMenuHTML, modelMenuHTML, placeButtonsHTML, composerParts, statusHTML } from "../app/agent-views.js";
import { segmentHTML } from "../app/ds-segment.js";
import { menuHTML } from "../app/ds-menu.js";
import { ico } from "../app/icons.js";
import { panelHTML, newUiState } from "../app/flow-edits-view.js";
import { AGENT_W_DEFAULT, AGENT_W_MIN, AGENT_W_MAX, STAGE_MIN, agentWBounds, clampAgentW, parseStoredAgentW } from "../app/panel-width.js";

setLang("en");
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const CONFIG = { sessionId: "s1", model: "opus", mode: "plan", effort: "high", held: {}, pending: {}, tools: [] };
const symbol = (name) => ico(name, 16).match(/#i-[\w-]+/)[0];
const triggerOf = (html) => html.slice(0, html.indexOf("</button>"));

test("кнопки місця — лише значки: назва лишається для читача й тултіпа", () => {
  const html = placeButtonsHTML({ place: "island" }) + placeButtonsHTML({ place: "panel", canIsland: true });
  assert.doesNotMatch(html, /ds-btn__label/);
  for (const key of ["agmToPanel", "agmCollapse", "agmToIsland"]) assert.match(html, new RegExp(`aria-label="${t(key)}" data-tip="${t(key)}"`), key);
});

test("режим має значок на кнопці й у кожному пункті меню; модель — лише слова, без жодного логотипа", () => {
  const icons = { manual: "help", acceptEdits: "pencil", plan: "doc", auto: "bolt" };
  for (const [mode, icon] of Object.entries(icons)) {
    const html = modeMenuHTML({ ...CONFIG, mode });
    assert.ok(triggerOf(html).includes(symbol(icon)), `кнопка: ${mode}`);
    const items = html.match(/<button [^>]*role="menuitemcheckbox"[\s\S]*?<\/button>/g);
    assert.equal(items.length, 4);
    for (const [other, name] of Object.entries(icons)) {
      const item = items.find((x) => x.includes(`data-value="${other}"`));
      assert.ok(item.includes(symbol(name)), `меню: ${other}`);
      assert.ok(item.includes("ds-menu__check"), "галочка обраного лишається");
    }
  }
  assert.doesNotMatch(triggerOf(modeMenuHTML({ ...CONFIG, mode: null })), /#i-/, "режиму ще нема — значка не вигадуємо");
  assert.doesNotMatch(modelMenuHTML(CONFIG).replace(/<span class="ds-menu__check">[\s\S]*?<\/span>/g, ""), /<svg|<img/);
});

test("меню ДС: пункт із галочкою може мати ще й значок; без `icon` — розмітка як була", () => {
  const one = (extra) => menuHTML({ id: "m", label: "M", items: [{ type: "check", label: "A", checked: true, ...extra }] });
  assert.match(one({ icon: "pencil" }), /ds-menu__check">[\s\S]*?<\/span><svg[\s\S]*?<\/svg><span class="ds-menu__label">A/);
  assert.match(one({}), /ds-menu__check">(?:(?!<\/span>)[\s\S])*<\/span><span class="ds-menu__label">A/);
});

test("порядок низу: ліворуч «вибрати», режим, модель; праворуч кнопка місця перед «↑»", () => {
  const p = composerParts({ config: CONFIG, ready: true, place: "island", pick: { on: false, can: true } });
  const at = (html, s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at(p.left, 'data-agm-act="pick"') < at(p.left, 'data-agm-menu="mode"'));
  assert.ok(at(p.left, 'data-agm-menu="mode"') < at(p.left, 'data-agm-menu="model"'));
  assert.ok(at(p.right, 'data-place="panel"') < at(p.right, 'data-agm-act="send"'));
  assert.doesNotMatch(p.right, /data-agm-menu="(mode|model)"/);
  assert.equal(p.top, "", "окремого рядка під одну кнопку більше нема");
});

test("«↑» тихе, поки надсилати нічого: порожнє поле — ghost і вимкнене, з текстом чи пачкою — головне", () => {
  const cls = (o) => { const s = composerParts({ ready: true, ...o }).right; const i = s.lastIndexOf("<button "); return s.slice(i, s.indexOf(">", i)); };
  assert.match(cls({}), /ds-btn--ghost/); assert.match(cls({}), / disabled/);
  assert.match(cls({ text: "hi" }), /ds-btn--primary/); assert.doesNotMatch(cls({ text: "hi" }), / disabled/);
  assert.match(cls({ pins: [{ id: "a", n: 1, text: "x" }] }), /ds-btn--primary/);
  assert.match(cls({ command: true }), /ds-btn--primary/);
  assert.match(cls({ command: true, ready: false }), /ds-btn--ghost/);
});

test("сегмент на всю ширину — форма ДС: модифікатор, рівні частки; вкладки панелі беруть саме її", () => {
  const items = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
  assert.match(segmentHTML({ label: "L", items, value: "a", full: true }), /^<div class="ds-seg ds-seg--full" /);
  assert.match(segmentHTML({ label: "L", items, value: "a", size: "sm", full: true }), /^<div class="ds-seg ds-seg--sm ds-seg--full" /);
  assert.doesNotMatch(segmentHTML({ label: "L", items, value: "a" }), /ds-seg--full/);
  const css = read("app/ds.css");
  assert.match(css, /\.ds-seg--full\{display:flex;width:100%\}/);
  assert.match(css, /\.ds-seg--full>\.ds-seg__item\{flex:1 1 auto;justify-content:center;min-width:0\}/);
  assert.match(statusHTML({ tab: "chat", counts: {} }), /class="ds-seg ds-seg--sm ds-seg--full"/);
});

test("пошук забирає весь рядок шапки: у полі є ×, а решту шапки стиль ховає (вузли лишаються з їхніми слухачами)", () => {
  const model = { markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } };
  const ui = newUiState();
  const idle = panelHTML(model, t, ui);
  assert.doesNotMatch(idle, /ag-top--search|data-ag="search-off"/);
  ui.searching = true;
  const html = panelHTML(model, t, ui);
  assert.match(html, /class="ag-top ag-top--search"/);
  assert.match(html, /<div class="ag-search"><svg[^>]*><use href="#i-search"\/><\/svg><input class="ag-q"[^>]*><button class="ag-ib" type="button" data-ag="search-off"[^>]*aria-label="[^"]+"/);
  assert.match(read("app/styles.css"), /\.ag-top--search>:not\(\.ag-search\)\{display:none\}/);
});

test("ширина панелі агента: 280…560, типова 308; сцена не вужча за 420, поки панель може віддавати", () => {
  assert.deepEqual([AGENT_W_DEFAULT, AGENT_W_MIN, AGENT_W_MAX], [308, 280, 560]);
  assert.deepEqual(agentWBounds({ vw: 1440, leftW: 246 }), { min: 280, max: 560 });
  assert.deepEqual(agentWBounds({ vw: 1024, leftW: 246 }), { min: 280, max: 1024 - 246 - STAGE_MIN });
  assert.deepEqual(agentWBounds({ vw: 900, leftW: 246 }), { min: 280, max: 280 });
  assert.equal(clampAgentW(100, { vw: 1440 }), 280);
  assert.equal(clampAgentW(900, { vw: 1440 }), 560);
  assert.equal(clampAgentW(400.6, { vw: 1440 }), 401);
  assert.equal(parseStoredAgentW("420"), 420);
  for (const bad of ["279", "561", "4e2", "", null]) assert.equal(parseStoredAgentW(bad), null, String(bad));
});

test("змінна ширини діє лише для панелі агента: решта правих панелей лишаються на --insp-w", () => {
  const css = read("app/styles.css");
  assert.match(css, /--agent-w:var\(--insp-w\);/);
  assert.match(css, /\nbody\.with-agent\{--insp-w:var\(--agent-w\)\}/);
  assert.equal((css.match(/var\(--agent-w\)/g) || []).length, 1);
});

test("набір у полі міняє «↑» цілком: і вимкненість, і тихий вигляд; те саме — після малювання, бо кеш шматків про набір не знає", async () => {
  const { syncSendButton } = await import("../app/ds-composer.js");
  const classes = new Set(["ds-btn", "ds-btn--ghost"]);
  const b = { disabled: true, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  syncSendButton(b, true);
  assert.equal(b.disabled, false); assert.deepEqual([...classes].sort(), ["ds-btn", "ds-btn--primary"]);
  syncSendButton(b, false);
  assert.equal(b.disabled, true); assert.deepEqual([...classes].sort(), ["ds-btn", "ds-btn--ghost"]);
  assert.doesNotThrow(() => syncSendButton(null, true));
  const app = read("app/app.js");
  assert.equal((app.match(/syncSendButton\(composerEl\.querySelector\('\[data-agm-act="send"\]'\), agm\.canSendNow\(\)\)/g) || []).length, 1);
  assert.match(app, /onDraft: \(_id, text\) => \{ agm\?\.setText\(text\); agmSyncSend\(\); \}/);
  assert.match(app, /syncComposerValue\(slot, agm\.state\.text, \{ composing: agmComposing \}\);\n  agmSyncSend\(\);/);
});

/* ── після рецензії bbf857c6 ── */
const rule = (css, selector) => { const i = css.indexOf(`\n${selector}{`); assert.ok(i >= 0, `нема правила ${selector}`); return css.slice(i + 1, css.indexOf("}", i) + 1); };

test("ліва група композера переноситься й не налазить на праву: кнопка, ширша за групу, стискається трикрапкою", () => {
  const ds = read("app/ds.css");
  assert.match(ds, /\n\.ds-composer__l\{flex-wrap:wrap\}/);
  assert.match(ds, /\n\.ds-composer__l:not\(:empty\)\+\.ds-composer__r\{flex:none\}/);
  assert.match(rule(ds, ".ds-composer__l>.ds-btn"), /max-width:100%;min-width:0/);
  assert.match(rule(ds, ".ds-composer__l>.ds-btn>.ds-btn__label"), /overflow:hidden;text-overflow:ellipsis/);
  const later = modeMenuHTML({ ...CONFIG, held: { mode: "auto" } });
  assert.match(triggerOf(later), new RegExp(`data-tip="Auto · ${t("agmAfterTurn")}"`), "обрізаний підпис читається в підказці");
  assert.match(triggerOf(modeMenuHTML(CONFIG)), /data-tip="Plan"/, "режим зі значком має назву в підказці завжди: під час ходу у вузькій панелі слова нема");
});

test("широка панель не накриває острівець: він відсувається лівіше рівно настільки, скільки треба; з картками міряється ширшим", () => {
  const css = read("app/agent-mode.css");
  const sel = "body:is(.with-agent,.with-insp,.with-cmt,.with-mod,.with-hist):not(.home-open) .island";
  assert.match(rule(css, sel), /transform:translateX\(calc\(-50% \+ min\(0%,50vw - var\(--insp-w\) - var\(--ds-g-8\) \/ 2 - 50%\)\)\)/);
  assert.match(rule(css, `${sel}:has(>.isl-cards:not(:empty))`), /- max\(50%,min\(var\(--ds-w-top\),max\(var\(--ds-w-top-min\),calc\(100vw - var\(--insp-w\) \* 2 - var\(--ds-g-8\)\)\)\) \/ 2\)/);
  assert.doesNotMatch(read("app/styles.css"), /\.agc-host \.ds-composer__l/, "правила вузького вікна про кнопку вибору більше не потрібні: острівець туди не заходить");
});

test("пошук: фокус пішов за межі поля з ×, а запит порожній — пошук закривається; фокус на кнопці пошуку переживає перемальовку", () => {
  const src = read("app/flow-edits-view.js");
  assert.match(src, /find: act\.matches\('\[data-ag="search"\]'\)/);
  assert.match(src, /keep\.find \? "search"/);
});

test("поведінка відходу фокуса: у межах поля — лишається, назовні з порожнім запитом — закрито, з текстом — лишається", async () => {
  const { bindAgentPanel } = await import("../app/flow-edits-view.js");
  const run = ({ value, inside, tab = false, from = "q" }) => {
    const on = {};
    const el = { addEventListener: (k, f) => (on[k] ||= []).push(f), removeEventListener() {}, contains: () => true, querySelector: () => null, querySelectorAll: () => [] };
    const ui = newUiState(); ui.searching = true; ui.query = value;
    bindAgentPanel(el, { ui, onEvent: () => {}, rerender: () => {} });
    const input = { value }, x = {};
    const box = { contains: (n) => n === input || n === x, querySelector: () => input };
    const is = (self) => ({ closest: (s) => (s === ".ag-search" ? box : null), matches: (s) => s.includes(self) });
    Object.assign(input, is(".ag-q")); Object.assign(x, is('[data-ag="search-off"]'));
    const tg = from === "q" ? input : x;
    if (tab) for (const f of on.keydown) f({ target: tg, key: "Tab", stopPropagation() {} });
    for (const f of on.focusout) f({ target: tg, relatedTarget: inside ? (from === "q" ? x : input) : null });
    return ui;
  };
  assert.equal(run({ value: "", inside: true }).searching, true);
  assert.equal(run({ value: "", inside: false }).searching, false);
  assert.equal(run({ value: "", inside: false, from: "x" }).searching, false, "з × далі Tab-ом — теж закрито");
  assert.equal(run({ value: "abc", inside: false, from: "x" }).searching, true);
  assert.equal(run({ value: "", inside: false, from: "x" }).wantFocus, null, "клік деінде фокуса не тягне");
  assert.equal(run({ value: "", inside: false, from: "x", tab: true }).wantFocus, "search", "Tab-ом вийшли — фокус на кнопці пошуку, а не ніде");
});

test("назви ручок ширини міняються разом із мовою", async () => {
  const { relabelResizeHandles } = await import("../app/panel-resize.js");
  const made = {};
  const doc = { getElementById: (id) => (made[id] ||= { setAttribute: (k, v) => { made[id][k] = v; } }) };
  setLang("uk"); relabelResizeHandles(doc);
  assert.equal(made["agent-resize"]["aria-label"], t("agentResize"));
  assert.equal(made["panel-resize"]["aria-label"], t("panelResize"));
  setLang("en"); relabelResizeHandles(doc);
  assert.equal(made["agent-resize"]["aria-label"], "Agent panel width");
  assert.doesNotThrow(() => relabelResizeHandles({ getElementById: () => null }));
  assert.match(read("app/app.js"), /relabelResizeHandles\(document\);/);
});

/* ── після перегляду знімків ── */
test("«з наступного ходу» — не в тексті кнопки: на ній нове значення, а пояснення в підказці й назві", () => {
  const held = { ...CONFIG, held: { mode: "auto", model: "haiku" } };
  const label = (html) => /<span class="ds-btn__label">([^<]*)<\/span>/.exec(triggerOf(html))[1];
  const after = t("agmAfterTurn");
  assert.equal(label(modeMenuHTML(held)), t("agmModeAuto"));
  assert.match(triggerOf(modeMenuHTML(held)), new RegExp(`aria-label="${t("agmModeMenu")}: ${t("agmModeAuto")} · ${after}"`));
  assert.match(triggerOf(modeMenuHTML(held)), new RegExp(`data-tip="${t("agmModeAuto")} · ${after}"`));
  const model = modelMenuHTML(held), name = label(model);
  assert.doesNotMatch(name, /·/);
  assert.match(triggerOf(model), new RegExp(`data-tip="${name} · ${after}"`));
  assert.match(triggerOf(model), new RegExp(`aria-label="${name} · ${after}"`));
  assert.doesNotMatch(triggerOf(modelMenuHTML(CONFIG)), /aria-label|data-tip/);
});

test("пошук: у полі ліворуч лупа; натиск повз поле вводу не забирає фокус, а веде в нього", async () => {
  const model = { markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } };
  const ui = newUiState(); ui.searching = true;
  assert.match(panelHTML(model, t, ui), /<div class="ag-search"><svg[^>]*><use href="#i-search"\/><\/svg><input class="ag-q"/);
  assert.match(read("app/styles.css"), /\.ag-search>\.ico\{flex:none;/);
  const { bindAgentPanel } = await import("../app/flow-edits-view.js");
  const on = {};
  const el = { addEventListener: (k, f) => (on[k] ||= []).push(f), removeEventListener() {}, contains: () => true, querySelector: () => null, querySelectorAll: () => [] };
  bindAgentPanel(el, { ui: newUiState(), onEvent: () => {}, rerender: () => {} });
  let focused = 0, stopped = 0;
  const box = { querySelector: () => ({ focus: () => { focused += 1; } }) };
  const press = (own) => { for (const f of on.mousedown) f({ target: { closest: (s) => (s === ".ag-search" ? box : s === "input,button" ? own : null) }, preventDefault: () => { stopped += 1; } }); };
  press(null); assert.deepEqual([focused, stopped], [1, 1], "лупа чи поле навколо вводу");
  press({}); assert.deepEqual([focused, stopped], [1, 1], "саме поле вводу й × живуть як завжди");
});

test("порожнє поле чату каже «Напишіть агенту»; назва для читача лишається, мова міняє обидві", async () => {
  const p = composerParts({ ready: true });
  assert.match(p.field, new RegExp(`placeholder="${t("agmInputPh")}"`));
  assert.match(p.field, new RegExp(`aria-label="${t("agmInputLabel")}"`));
  const { composerLabels } = await import("../app/agent-views.js");
  const { relabelComposer } = await import("../app/ds-composer.js");
  setLang("uk");
  try {
    assert.equal(t("agmInputPh"), "Напишіть агенту");
    const made = {};
    const node = (k) => ({ setAttribute: (a, v) => { made[`${k}:${a}`] = v; } });
    relabelComposer({ querySelector: (s) => (s === ".ds-composer" ? node("group") : node("field")) }, composerLabels());
    assert.equal(made["field:placeholder"], "Напишіть агенту");
    assert.equal(made["field:aria-label"], t("agmInputLabel"));
  } finally { setLang("en"); }
});

test("вузька панель: смуга — один ряд; назву режиму ховає лише тіснота (кільце чи «Зупинити»), коротшає тільки кнопка моделі", () => {
  const css = read("app/agent-mode.css");
  assert.match(css, /\n\.agc-host \.agc-cwrap\{container:agc-composer \/ inline-size\}/);
  assert.match(css, /\n\.agc-host \.ds-composer__l\{flex-wrap:nowrap\}\n\.agc-host \.ds-composer__l>\.ds-btn\{flex:none\}\n\.agc-host \.ds-composer__l>\.ds-btn\[data-agm-menu="model"\]\{flex:0 1 auto\}/);
  const hide = String.raw` \[data-agm-mode\]:not\(\[data-agm-mode=""\]\)>\.ds-btn__label`;
  assert.match(css, new RegExp(String.raw`\n@container agc-composer \(max-width:18rem\)\{\.ds-composer__bar:has\(\.agc-ring,\[data-agm-act="cancel"\]\)` + hide + String.raw`\{display:none\}\}`));
  assert.match(css, new RegExp(String.raw`\n@container agc-composer \(max-width:22\.5rem\)\{\.ds-composer__bar:has\(\.agc-ring\):has\(\[data-agm-act="cancel"\]\)` + hide + String.raw`\{display:none\}`));
  assert.equal([...css.matchAll(/data-agm-mode=""\]\)>\.ds-btn__label/g)].length, 2, "інших правил, що ховають назву режиму, нема");
});
