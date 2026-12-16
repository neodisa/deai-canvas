import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { islandToolsHTML, PREVIEW_TOOLS, splitTip } from "../app/island.js";
import { ICONS } from "../app/icons.js";

setLang("uk");
const acts = (h) => [...h.matchAll(/data-act="([a-z]+)"/g)].map((m) => m[1]);

test("«Макет»: інспектор, роздільник, баг — баг останній", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: false });
  assert.deepEqual(acts(h), ["comments", "inspector", "feedback"]);
  assert.ok(h.lastIndexOf("isl-sep") > h.indexOf('data-act="inspector"'), "роздільник між інспектором і багом");
});

test("«Огляд»: коментарі є, інспектора нема (знімки, не живий DOM)", () => {
  assert.deepEqual(acts(islandToolsHTML({ screen: "task", mode: "overview" })), ["comments", "feedback"]);
});

test("«Задачі» / «Налаштування»: лише баг", () => {
  assert.deepEqual(acts(islandToolsHTML({ screen: "home", mode: "layout" })), ["feedback"]);
});

test("інспектор — перемикач: aria-pressed за станом; імена й підказки з клавішею", () => {
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" data-tip="Баг \/ ідея"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: false }), /aria-pressed="false"/);
});

test("кнопка «Коментарі» — у задачі в обох видах, перед інспектором; число відкритих", () => {
  const lay = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentsCount: 3 });
  assert.match(lay, /data-act="comments" aria-pressed="true"/);
  assert.ok(lay.indexOf('data-act="comments"') < lay.indexOf('data-act="inspector"'));
  assert.match(lay, /<span class="isl-count" aria-hidden="true">3<\/span>/);
  const ov = islandToolsHTML({ screen: "task", mode: "overview", commentsCount: 0 });
  assert.match(ov, /data-act="comments" aria-pressed="false"/);
  assert.equal(ov.includes("isl-count"), false);
  assert.equal(ov.includes('data-act="inspector"'), false);
  assert.equal(islandToolsHTML({ screen: "home" }).includes('data-act="comments"'), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsCount: 120 }), />99\+</);
});

test("нові від команди: isl-count--new із числом нових і своїм aria-label; без нових — як було", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", commentsCount: 5, commentsNew: 2 });
  assert.match(h, /<span class="isl-count isl-count--new" aria-hidden="true">2<\/span>/);
  assert.match(h, /aria-label="Коментарі: нових від команди — 2"/);
  assert.equal(/class="isl-count"/.test(h), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", commentsCount: 5, commentsNew: 0 });
  assert.match(none, /<span class="isl-count" aria-hidden="true">5<\/span>/);
  assert.equal(none.includes("isl-count--new"), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsNew: 150 }), /isl-count--new" aria-hidden="true">99\+</);
});

/* ---- T11: режими коментування в острівці ---- */
const TOOL = { mode: "element", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
const modeActs = (h) => [...h.matchAll(/data-act="cmtmode" data-val="([a-z]+)"/g)].map((m) => m[1]);

test("режими (0.42): лише поки приціл (aim), є інструмент і режимів > 1; на «Огляді», «Задачах», без інструмента — нема", () => {
  const base = { screen: "task", mode: "layout", aim: true, commentTool: TOOL };
  assert.deepEqual(modeActs(islandToolsHTML(base)), ["element", "text", "multi", "area"]);
  assert.equal(islandToolsHTML({ ...base, aim: false }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base, aim: false, commentsOn: true }).includes("cmtmode"), false, "0.42: відкрита панель «Коментарі» режимів не дає — лише приціл");
  assert.equal(islandToolsHTML({ ...base, commentTool: null }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base }).includes("cmtmode"), true);
  const ov = islandToolsHTML({ ...base, mode: "overview", commentTool: { mode: "element", freeze: false, modes: ["element"], canFreeze: false } });
  assert.equal(ov.includes("cmtmode") || ov.includes("cmtfreeze"), false, "на «Огляді» режимів і заморозки нема");
  assert.equal(islandToolsHTML({ ...base, screen: "home" }).includes("cmtmode"), false);
});

test("режими: натиснутий — за mode; невідомий режим у modes відкидається; тільки відомі іконки", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true,
    commentTool: { ...TOOL, mode: "multi", modes: ["element", "bogus", "multi"] } });
  assert.deepEqual(modeActs(h), ["element", "multi"]);
  assert.match(h, /data-act="cmtmode" data-val="multi" aria-pressed="true"/);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
  assert.match(h, /data-act="cmtmode" data-val="element" aria-pressed="false"/);
  for (const id of [...h.matchAll(/#i-([a-z]+)/g)].map((m) => m[1])) assert.ok(ICONS[id], `іконки «${id}» нема у спрайті`);
});

test("режими: лише власні ключі MODE_ICON; фільтр перед порогом > 1; на «Огляді» без режимів", () => {
  const mk = (modes, over = {}) => islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, modes }, ...over });
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.deepEqual(modeActs(mk(["element", bad, "text"])), ["element", "text"], bad);
  }
  /* один відомий + сміття: самотньої кнопки й зайвих роздільників нема */
  const lone = mk(["element", "bogus"]);
  assert.equal(lone.includes("cmtmode"), false);
  assert.equal(lone.includes("isl-modes"), false);
  assert.equal(mk(["constructor", "__proto__"]).includes("cmtmode"), false);
  assert.equal(mk(["element", 7, null, {}, "text"]).includes('data-val="7"'), false);
  /* явно «Огляд»: режими не малюються, навіть якщо інструмент каже 4 */
  assert.equal(mk(["element", "text", "multi", "area"], { mode: "overview" }).includes("cmtmode"), false);
  assert.equal(mk(["element", "text", "multi", "area"], { mode: "overview" }).includes("cmtfreeze"), false);
});

test("заморозка: aria-pressed і isl-freeze--on за freeze; canFreeze:false — кнопки нема", () => {
  const on = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.match(on, /isl-freeze isl-freeze--on" data-act="cmtfreeze" aria-pressed="true"/);
  const off = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(off, /data-act="cmtfreeze" aria-pressed="false"/);
  assert.equal(off.includes("isl-freeze--on"), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, canFreeze: false } });
  assert.equal(none.includes("cmtfreeze"), false);
  assert.ok(none.includes("cmtmode"));
});

test("порядок: коментарі, режими, заморозка, інспектор, баг; режими в групі з aria-label", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.deepEqual(acts(h), ["comments", "cmtmode", "cmtmode", "cmtmode", "cmtmode", "cmtfreeze", "inspector", "feedback"]);
  assert.match(h, /<div class="isl-modes" role="group" aria-label="Режим коментування">/);
});

/* ---- 0.32.0 Task 2: острівець превʼю (набір кнопок) ---- */
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const INSP_BTN = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-inspect"/></svg></button>`;
const CLEAN_BTN = '<button class="isl-btn" data-act="clean" aria-label="Сховати інтерфейс" title="Сховати інтерфейс (⇧⌘\\)"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-clean"/></svg></button>';
/* Оболонка Deai: підказку веде ДС (`data-tip`, клавіша — `data-tip-kbd`, довідка — `aria-description`); превʼю (`tools`) лишає `title` — у ньому DS-підказок нема. */
const SVG = (id) => `<svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const DS_CMT = (on, n) => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі">${SVG("comment")}${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const DS_INSP = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід">${SVG("inspect")}</button>`;
const DS_BUG = `<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" data-tip="Баг / ідея">${SVG("bug")}</button>`;

test("Deai без опції `tools` — розмітка байт у байт (0.42: кнопка «Коментарі» з title cmtTitle, без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    DS_CMT(true, 3) + DS_INSP(true) + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "home" }), DS_BUG);
});

test("превʼю: `tools: ['clean']` — одна кнопка, без «баг», без AI і без зайвих роздільників", () => {
  const h = islandToolsHTML({ tools: ["clean"] });
  assert.equal(h, CLEAN_BTN);
  assert.deepEqual(acts(h), ["clean"]);
  assert.equal(h.includes("isl-sep"), false);
});

test("превʼю: `tools: ['cmt','insp','clean']` — три кнопки по порядку, роздільник лише між групами", () => {
  const h = islandToolsHTML({ tools: ["cmt", "insp", "clean"], commentsCount: 2, inspectorOn: true });
  assert.deepEqual(acts(h), ["comments", "inspector", "clean"]);
  assert.equal(h, CMT_BTN(false, 2) + INSP_BTN(true) + SEP + CLEAN_BTN);
  assert.equal(h.includes('data-act="feedback"'), false);
  assert.equal(h.includes("claude"), false);
  assert.equal(h.endsWith(SEP), false);
  assert.deepEqual(acts(islandToolsHTML({ tools: ["insp", "clean"] })), ["inspector", "clean"]);
});

test("превʼю: невідомі імена в `tools` ігноруються; порожній набір — порожній рядок", () => {
  assert.deepEqual(acts(islandToolsHTML({ tools: ["clean", "bug", "zzz"] })), ["clean"]);
  assert.equal(islandToolsHTML({ tools: [] }), "");
});

test("превʼю: без `clean` роздільника нема (нічого після нього — хвостового роздільника не буває)", () => {
  assert.equal(islandToolsHTML({ tools: ["cmt", "insp"] }), CMT_BTN(false, 0) + INSP_BTN(false));
});

/* ---- Інструменти модулів (api 2) ---- */
const MT = [
  { key: "m1/probe", label: "Probe <b>", icon: "puzzle", letter: "J", on: true },
  { key: "m1/other", label: "Other", icon: "no-such-icon", letter: null, on: false },
];

test("modTools: кнопки одразу після інспектора, aria-pressed, назва екранована, літера в підказці", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", modTools: MT });
  assert.deepEqual(acts(h), ["comments", "inspector", "modtool", "modtool", "feedback"]);
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" data-tip="Probe &lt;b&gt;" data-tip-kbd="J" aria-keyshortcuts="J"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" data-tip="Other"/);
  assert.equal(h.includes("Probe <b>"), false);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
});

test("modTools: невідома іконка → puzzle, без винятку; «Огляд» і «Задачі» без модульних кнопок", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", modTools: [{ key: "a/b", label: "X", icon: "constructor" }, { key: "c/d", label: "Y" }] });
  assert.equal((h.match(/#i-puzzle/g) || []).length, 2);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", modTools: MT }).includes("modtool"), false);
  assert.equal(islandToolsHTML({ screen: "home", mode: "layout", modTools: MT }).includes("modtool"), false);
});

test("modTools порожній/відсутній — розмітка байт у байт як без нього", () => {
  const base = { screen: "task", mode: "layout", inspectorOn: true, commentsCount: 2 };
  const plain = islandToolsHTML(base);
  assert.equal(islandToolsHTML({ ...base, modTools: [] }), plain);
  assert.equal(islandToolsHTML({ ...base, modTools: null }), plain);
  assert.equal(islandToolsHTML({ ...base, modTools: undefined }), plain);
});

test("«Флоу»: кнопка коментарів жива (flow-2c Т-В10b) — так само, як у «Макеті» й «Огляді»", () => {
  for (const o of [{ mode: "overview", flow: true }, { mode: "overview" }, { mode: "overview", flow: false }, { mode: "layout" }]) {
    const h = islandToolsHTML({ screen: "task", ...o });
    const btn = h.match(/<button[^>]*data-act="comments"[^>]*>/)[0];
    assert.doesNotMatch(btn, / disabled/, JSON.stringify(o));
    assert.doesNotMatch(btn, /етап С|come later/, JSON.stringify(o));
    assert.doesNotMatch(h, /dd-why/);
  }
});

/* ---- flow-2b: Т-Б16 — пігулка «Агент» ---- */
test("острівець застосунку: капсулу «Агент» малює ds-island — в інструментах її нема (хвиля 4)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: true, agent: { on: true, open: 3, awaiting: 1, markState: "work", red: true } });
  for (const gone of ['data-act="agent"', 'data-act="askagent"', "isl-agent", "isl-agentgrp", "ap-q", "ap-n", "ap-w", "data-am-slot"]) assert.ok(!h.includes(gone), gone);
  assert.ok(h.startsWith('<button class="isl-btn'), "після капсули одразу «Коментарі»; роздільник дає ds-island");
});

test("пігулка «Агент»: на екрані «Задачі» й у зовнішньому превʼю (`tools`) її нема", () => {
  assert.equal(islandToolsHTML({ screen: "home", mode: "layout" }).includes('data-act="agent"'), false);
  assert.equal(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }).includes('data-act="agent"'), false);
  assert.equal(islandToolsHTML({ tools: ["clean"] }).includes("am-slot"), false);
});

/* ---- flow-2b: Т-Б17a — інструменти V S D A і ↶/↷ у «Флоу» ---- */
const FE = (o = {}) => ({ tool: "select", canUndo: false, canRedo: false, ...o });
const btn = (h, act, val) => h.match(new RegExp(`<button[^>]*data-act="${act}"${val ? ` data-val="${val}"` : ""}[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

test("«Флоу» з редагуванням: порядок острівця — V H | S D A | коментарі | баг (Г3)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE() });
  assert.deepEqual(acts(h), ["fxtool", "fxtool", "fxtool", "fxtool", "fxtool", "comments", "feedback"]);
  assert.deepEqual([...h.matchAll(/data-act="fxtool" data-val="([a-z]+)"/g)].map((m) => m[1]), ["select", "hand", "screen", "decision", "transition"]);
  const sep = (s) => (s.match(/isl-sep/g) || []).length;
  assert.ok(h.startsWith('<button class="isl-btn'), "V H — першими: роздільник після капсули дає ds-island");
  assert.equal(sep(h.slice(h.indexOf('data-val="hand"'), h.indexOf('data-val="screen"'))), 1, "роздільник між навігацією (V H) і створенням (S D A) — прототип v8 P15");
  assert.equal(sep(h.slice(h.indexOf('data-val="select"'), h.indexOf('data-val="hand"'))), 0);
  assert.ok(sep(h.slice(h.indexOf('data-act="comments"'), h.indexOf('data-act="feedback"'))) >= 1, "роздільник перед багом");
});

test("«Флоу» без редагування (v1, нечитний файл, «Макет», «Огляд», «Задачі»): ні інструментів, ні ↶ ↷", () => {
  for (const o of [{ mode: "overview", flow: true }, { mode: "overview", flow: true, flowEdit: null }, { mode: "layout" }, { mode: "overview" }]) {
    const h = islandToolsHTML({ screen: "task", ...o });
    assert.equal(/data-act="(fxtool|undo|redo)"/.test(h), false, JSON.stringify(o));
  }
  assert.equal(/data-act="(fxtool|undo|redo)"/.test(islandToolsHTML({ screen: "home", mode: "layout", flowEdit: FE() })), false);
  assert.equal(/data-act="(fxtool|undo|redo)"/.test(islandToolsHTML({ tools: ["cmt", "insp", "clean"], flowEdit: FE() })), false, "зовнішнє превʼю");
});

test("інструменти: aria-pressed лише в активного; назва й підказка — fxTool* (UK/EN); у кнопці іконка (без літери)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ tool: "decision" }) });
  const pressed = [...h.matchAll(/data-act="fxtool" data-val="([a-z]+)" aria-pressed="(true|false)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(pressed, [["select", "false"], ["hand", "false"], ["screen", "false"], ["decision", "true"], ["transition", "false"]]);
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення" data-tip="Рішення" data-tip-kbd="D" aria-keyshortcuts="D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука" data-tip="Рука" data-tip-kbd="H" aria-keyshortcuts="H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник" data-tip="Вказівник"/);
  assert.match(btn(h, "fxtool", "screen"), /<use href="#i-fxscreen"\/>/);
  assert.match(btn(h, "fxtool", "decision"), /<use href="#i-fxdecision"\/>/);
  assert.match(btn(h, "fxtool", "transition"), /<use href="#i-fxtransition"\/>/);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
  setLang("en");
  try { assert.match(btn(islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE() }), "fxtool", "screen"), /aria-label="Screen" data-tip="Screen"/); } finally { setLang("uk"); }
});

test("Г1/P1: ↶ ↷ з острівця прибрано за будь-якого стану стеків (⌘Z і контекстне меню полотна лишаються)", () => {
  for (const fe of [FE(), FE({ canUndo: true }), FE({ canRedo: true }), FE({ canUndo: true, canRedo: true, locked: true })]) {
    for (const mac of [true, false, undefined]) {
      const h = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: fe, mac });
      assert.doesNotMatch(h, /data-act="(undo|redo)"|#i-undo|#i-redo/, JSON.stringify([fe, mac]));
    }
  }
});

/* ---- flow-2c: П Т-В21 — C і G, інструменти піна ---- */
test("острівець: приціл (aim) не міняє набір кнопок; набір превʼю не змінений й «+» не отримує (хвиля 4)", () => {
  for (const aim of [true, false]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim }), /askagent/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*data-tip="Коментарі"(?! data-tip-kbd)/, "0.42: підказка — cmtTitle без клавіші, не «Коментарі · C»");
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="comments"/);
  assert.deepEqual(PREVIEW_TOOLS, ["cmt", "insp", "clean"]);
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }), /askagent/, "превʼю G не отримує");
  assert.doesNotMatch(islandToolsHTML({ screen: "home" }), /askagent/);
});
test("острівець (0.42): режими коментатора видно, поки приціл (панель «Коментарі» закрита); без прицілу — нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.equal(modeActs(h).length, 4);
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL }).includes("cmtmode"), false, "лише панель — без режимів");
  assert.match(h, /<div class="isl-modes" role="group"/);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }).includes("cmtmode"), false, "на «Огляді» режимів нема й під прицілом");
});

test("flow-2c Т-В22: `flowEdit.locked` вимикає V S D A (навіть коли стеки непорожні); без нього — як було", () => {
  const on = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true, locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.match(btn(on, "fxtool", id), / aria-disabled="true"/, `${id} мусить бути вимкнений під проходом`);
  const off = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.doesNotMatch(btn(off, "fxtool", id), / (?:aria-)?disabled/);
});

test("кнопка «Коментарі» (0.42): без aria-keyshortcuts і в Deai, і в превʼю; підказка Deai — cmtTitle (data-tip), превʼю — cmtKey (title)", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі">/);
  assert.doesNotMatch(deai.match(/<button[^>]*data-act="comments"[^>]*>/)[0], /aria-keyshortcuts/, "C тепер приціл, а не ця кнопка");
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /title="Коментарі · C"/, "превʼю лишає cmtKey");
});

/* ---- Stage B1: підказки ДС в острівці (назва + клавіша ДС), довідка — в aria-description ---- */
test("splitTip: «Назва · K» → назва й клавіша; третя частина — довідка; «Назва (K)» — клавіша в дужках; решта — лише назва", () => {
  assert.deepEqual(splitTip("Коментарі · C"), { name: "Коментарі", kbd: "C", help: "" });
  assert.deepEqual(splitTip("Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"),
    { name: "Інспектор", kbd: "I", help: "Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід" });
  assert.deepEqual(splitTip("Сховати інтерфейс (⇧⌘\\)"), { name: "Сховати інтерфейс", kbd: "⇧⌘\\", help: "" });
  assert.deepEqual(splitTip("Баг / ідея"), { name: "Баг / ідея", kbd: "", help: "" });
  assert.deepEqual(splitTip("Заморозити сторінку — меню й підказки не закриваються, поки коментуєте"),
    { name: "Заморозити сторінку — меню й підказки не закриваються, поки коментуєте", kbd: "", help: "" }, "тире — не роздільник клавіші");
  assert.deepEqual(splitTip("Назва · довге слово"), { name: "Назва · довге слово", kbd: "", help: "" }, "клавіша — не більше трьох знаків");
  assert.deepEqual(splitTip("Назва · Escape"), { name: "Назва · Escape", kbd: "", help: "" }, "одне довге слово після «·» — не клавіша");
  assert.deepEqual(splitTip("Назва · Esc"), { name: "Назва", kbd: "Esc", help: "" }, "три знаки — ще клавіша");
});

test("підказки інструментів у двох мовах: назва, клавіша й довідка разом дають увесь рядок — нічого не губиться мовчки", () => {
  const keys = ["cmtTitle", "cmtKey", "inspectorKey", "fxToolSelect", "fxToolScreen", "fxToolDecision", "fxToolTransition", "fgToolHand",
    "islandCleanKey", "fbIsland", "islMode_element", "islMode_text", "islMode_multi", "islMode_area", "islFreeze"];
  for (const lang of ["uk", "en"]) for (const k of keys) {
    const str = DICT[lang][k], { name, kbd, help } = splitTip(str);
    assert.ok(name, `${lang}.${k}: назва`);
    for (const part of [name, kbd, help].filter(Boolean)) assert.ok(str.includes(part), `${lang}.${k}: «${part}» є в рядку`);
    assert.equal(str.length <= name.length + kbd.length + help.length + 8, true, `${lang}.${k}: поза трьома частинами лишились лише роздільники`);
    if (/ · [A-Z]\b|\(/.test(str)) assert.ok(kbd, `${lang}.${k}: клавішу знайдено`);
  }
  assert.equal(splitTip(DICT.uk.inspectorKey).help.startsWith("Alt"), true, "довге довідкове — єдине, що йде не в підказку");
});

test("оболонка Deai: жодного `title`, кожна кнопка має data-tip; превʼю (`tools`) лишає `title` і data-tip не ставить", () => {
  const FE = { tool: "select", locked: false };
  const shell = [
    islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsCount: 2, aim: true, commentTool: TOOL, team: true }),
    islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE }),
    islandToolsHTML({ screen: "task", mode: "layout", modTools: [{ key: "m1/p", label: "Probe", letter: "J", icon: "puzzle", on: false }] }),
    islandToolsHTML({ screen: "home", mode: "layout" }),
  ];
  for (const h of shell) {
    assert.equal(h.includes("title="), false, "title зникає: дві підказки одночасно");
    assert.equal((h.match(/<button /g) ?? []).length, (h.match(/ data-tip="/g) ?? []).length, "кожна кнопка має data-tip");
  }
  const prev = islandToolsHTML({ tools: ["cmt", "insp", "clean"] });
  assert.equal((prev.match(/<button /g) ?? []).length, (prev.match(/ title="/g) ?? []).length);
  assert.equal(prev.includes("data-tip"), false, "у превʼю DS-підказок нема");
});

test("англійська: ті самі підказки — назва в data-tip, клавіша в data-tip-kbd", () => {
  setLang("en");
  try {
    const h = islandToolsHTML({ screen: "task", mode: "layout", team: true });
    assert.match(h, /data-act="comments" aria-pressed="false" aria-label="Comments" data-tip="Comments">/);
    assert.match(h, /data-act="inspector" aria-pressed="false" aria-label="Inspector" data-tip="Inspector" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — distances/);
  } finally { setLang("uk"); }
});
