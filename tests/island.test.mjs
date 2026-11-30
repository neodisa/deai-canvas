import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { islandToolsHTML, PREVIEW_TOOLS } from "../app/island.js";
import { ICONS, ico } from "../app/icons.js";

setLang("uk");
const acts = (h) => [...h.matchAll(/data-act="([a-z]+)"/g)].map((m) => m[1]);

test("«Макет»: інспектор, роздільник, баг — баг останній", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: false });
  assert.deepEqual(acts(h), ["agent", "askagent", "comments", "inspector", "feedback"]);
  assert.ok(h.lastIndexOf("isl-sep") > h.indexOf('data-act="inspector"'), "роздільник між інспектором і багом");
  assert.ok(h.indexOf("isl-sep") > h.indexOf('data-act="agent"') && h.indexOf("isl-sep") < h.indexOf('data-act="comments"'), "роздільник одразу після пігулки агента");
});

test("«Огляд»: коментарі є, інспектора нема (знімки, не живий DOM)", () => {
  assert.deepEqual(acts(islandToolsHTML({ screen: "task", mode: "overview" })), ["agent", "askagent", "comments", "feedback"]);
});

test("«Задачі» / «Налаштування»: лише баг", () => {
  assert.deepEqual(acts(islandToolsHTML({ screen: "home", mode: "layout" })), ["feedback"]);
});

test("інспектор — перемикач: aria-pressed за станом; імена й підказки з клавішею", () => {
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" title="Баг \/ ідея"/);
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

test("режими: лише коли коментування ввімкнено, є інструмент і режимів > 1; на «Огляді», «Задачах», без інструмента — нема", () => {
  const base = { screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL };
  assert.deepEqual(modeActs(islandToolsHTML(base)), ["element", "text", "multi", "area"]);
  assert.equal(islandToolsHTML({ ...base, commentsOn: false }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base, commentTool: null }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base }).includes("cmtmode"), true);
  const ov = islandToolsHTML({ ...base, mode: "overview", commentTool: { mode: "element", freeze: false, modes: ["element"], canFreeze: false } });
  assert.equal(ov.includes("cmtmode") || ov.includes("cmtfreeze"), false, "на «Огляді» режимів і заморозки нема");
  assert.equal(islandToolsHTML({ ...base, screen: "home" }).includes("cmtmode"), false);
});

test("режими: натиснутий — за mode; невідомий режим у modes відкидається; тільки відомі іконки", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true,
    commentTool: { ...TOOL, mode: "multi", modes: ["element", "bogus", "multi"] } });
  assert.deepEqual(modeActs(h), ["element", "multi"]);
  assert.match(h, /data-act="cmtmode" data-val="multi" aria-pressed="true"/);
  assert.match(h, /isl-btn isl-btn--on" data-act="cmtmode" data-val="multi"/);
  assert.match(h, /data-act="cmtmode" data-val="element" aria-pressed="false"/);
  for (const id of [...h.matchAll(/#i-([a-z]+)/g)].map((m) => m[1])) assert.ok(ICONS[id], `іконки «${id}» нема у спрайті`);
});

test("режими: лише власні ключі MODE_ICON; фільтр перед порогом > 1; на «Огляді» без режимів", () => {
  const mk = (modes, over = {}) => islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, modes }, ...over });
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
  const on = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL });
  assert.match(on, /isl-freeze isl-freeze--on" data-act="cmtfreeze" aria-pressed="true"/);
  const off = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(off, /data-act="cmtfreeze" aria-pressed="false"/);
  assert.equal(off.includes("isl-freeze--on"), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, canFreeze: false } });
  assert.equal(none.includes("cmtfreeze"), false);
  assert.ok(none.includes("cmtmode"));
});

test("порядок: коментарі, режими, заморозка, інспектор, баг; режими в групі з aria-label", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL });
  assert.deepEqual(acts(h), ["agent", "askagent", "comments", "cmtmode", "cmtmode", "cmtmode", "cmtmode", "cmtfreeze", "inspector", "feedback"]);
  assert.match(h, /<div class="isl-modes" role="group" aria-label="Режим коментування">/);
});

/* ---- 0.32.0 Task 2: острівець превʼю (набір кнопок) ---- */
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${on}"${title === "Коментар · C" ? ' aria-keyshortcuts="c"' : ""} aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const ASK_BTN = (on = false) => `<button class="isl-btn isl-agent-add${on ? " isl-btn--on" : ""}" data-act="askagent" aria-pressed="${on}" aria-label="Запитати агента · G" title="Запитати агента · G"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-plus"/></svg></button>`;
const INSP_BTN = (on) => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-inspect"/></svg></button>`;
const AGENT_BTN = (extra = "", on = false) => `<button class="isl-btn isl-agent${on ? " on isl-btn--on" : ""}" data-act="agent" aria-pressed="${on}" aria-label="Агент" data-tip="Агент"><span class="am-slot" data-am-slot data-am-state="idle" data-am-size="22" data-am-key="island"></span><span class="ap-t">Агент</span>${extra}</button>`;
const GRP = (extra = "", on = false, armed = false) => `<div class="isl-agentgrp${on ? " on" : ""}${armed ? " armed" : ""}" role="group" aria-label="Агент">${AGENT_BTN(extra, on)}${ASK_BTN(armed)}</div>`;
const BUG_BTN = '<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" title="Баг / ідея"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-bug"/></svg></button>';
const CLEAN_BTN = '<button class="isl-btn" data-act="clean" aria-label="Сховати інтерфейс" title="Сховати інтерфейс (⇧⌘\\)"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-clean"/></svg></button>';

test("Deai без опції `tools` — розмітка байт у байт (flow-2c: П Т-В21 — C із title ptCommentTip, після нього G)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    GRP() + SEP + CMT_BTN(true, 3, "Коментар · C") + INSP_BTN(true) + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    GRP() + SEP + `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-keyshortcuts="c" aria-label="Коментарі: нових від команди — 2" title="Коментар · C"><svg class="ico" width="16" height="16" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "home" }), BUG_BTN);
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
  assert.deepEqual(acts(h), ["agent", "askagent", "comments", "inspector", "modtool", "modtool", "feedback"]);
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" title="Probe &lt;b&gt; \(J\)"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" title="Other"/);
  assert.equal(h.includes("Probe <b>"), false);
  assert.match(h, /class="isl-btn isl-btn--on" data-act="modtool"/);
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
const pill = (h) => h.match(/<button[^>]*data-act="agent"[\s\S]*?<\/button>/)?.[0] ?? "";

test("пігулка «Агент»: є у «Флоу», «Макеті» й «Огляді»; перша; розмітка слота марки й підпису", () => {
  for (const [mode, flow] of [["layout", false], ["overview", false], ["overview", true]]) {
    const h = islandToolsHTML({ screen: "task", mode, flow });
    assert.equal(acts(h)[0], "agent", `${mode}${flow ? "/flow" : ""}: пігулка першою`);
    assert.equal((h.match(/data-act="agent"/g) || []).length, 1);
  }
  assert.equal(pill(islandToolsHTML({ screen: "task", mode: "layout" })), AGENT_BTN());
});

test("пігулка «Агент»: на екрані «Задачі» й у зовнішньому превʼю (`tools`) її нема", () => {
  assert.equal(islandToolsHTML({ screen: "home", mode: "layout" }).includes('data-act="agent"'), false);
  assert.equal(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }).includes('data-act="agent"'), false);
  assert.equal(islandToolsHTML({ tools: ["clean"] }).includes("am-slot"), false);
});

test("пігулка «Агент»: відкрита панель — aria-pressed=true і клас `on`; закрита — false без `on`", () => {
  const on = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { on: true } }));
  assert.match(on, /aria-pressed="true"/);
  assert.match(on, /class="isl-btn isl-agent on isl-btn--on"/);
  const off = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { on: false } }));
  assert.match(off, /aria-pressed="false"/);
  assert.doesNotMatch(off, /\bon\b/);
});

test("пігулка «Агент»: бурштиновий `.ap-q` = очікують відповіді; без них — нейтральний `.ap-n` = відкриті; нуль — бейджа нема", () => {
  const q = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { open: 5, awaiting: 2 } }));
  assert.match(q, /<span class="ap-q">2<\/span>/);
  assert.doesNotMatch(q, /ap-n/, "число одне, не два: бурштин важливіший");
  const n = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { open: 5, awaiting: 0 } }));
  assert.match(n, /<span class="ap-n">5<\/span>/);
  assert.doesNotMatch(n, /ap-q/);
  const none = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { open: 0, awaiting: 0 } }));
  assert.doesNotMatch(none, /ap-q|ap-n/);
});

test("пігулка «Агент»: червона крапка `.ap-w` — лише коли red; не залежить від числа бейджа", () => {
  assert.match(pill(islandToolsHTML({ screen: "task", mode: "overview", flow: true, agent: { red: true } })), /<span class="ap-w"><\/span>/);
  assert.doesNotMatch(pill(islandToolsHTML({ screen: "task", mode: "overview", flow: true, agent: { red: false, open: 3 } })), /ap-w/);
  assert.doesNotMatch(pill(islandToolsHTML({ screen: "task", mode: "overview", flow: true })), /ap-w/, "за замовчуванням крапки нема");
});

test("пігулка «Агент»: aria-label і data-tip = назва панелі (UK/EN); слот марки — ключ `island`, розмір 22, стан із summary", () => {
  const h = pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { markState: "ask" } }));
  assert.match(h, /aria-label="Агент" data-tip="Агент"/);
  assert.match(h, /data-am-state="ask" data-am-size="22" data-am-key="island"/);
  assert.match(pill(islandToolsHTML({ screen: "task", mode: "layout", agent: { markState: "work" } })), /data-am-state="work"/);
  setLang("en");
  try { assert.match(pill(islandToolsHTML({ screen: "task", mode: "layout" })), /aria-label="Agent" data-tip="Agent"/); } finally { setLang("uk"); }
});

/* ---- flow-2b: Т-Б17a — інструменти V S D A і ↶/↷ у «Флоу» ---- */
const FE = (o = {}) => ({ tool: "select", canUndo: false, canRedo: false, ...o });
const btn = (h, act, val) => h.match(new RegExp(`<button[^>]*data-act="${act}"${val ? ` data-val="${val}"` : ""}[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

test("«Флоу» з редагуванням: порядок острівця — пігулка | V H | S D A | коментарі | баг (Г3)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE() });
  assert.deepEqual(acts(h), ["agent", "askagent", "fxtool", "fxtool", "fxtool", "fxtool", "fxtool", "comments", "feedback"]);
  assert.deepEqual([...h.matchAll(/data-act="fxtool" data-val="([a-z]+)"/g)].map((m) => m[1]), ["select", "hand", "screen", "decision", "transition"]);
  const sep = (s) => (s.match(/isl-sep/g) || []).length;
  assert.ok(sep(h.slice(h.indexOf('data-act="agent"'), h.indexOf('data-act="fxtool"'))) >= 1, "роздільник між пігулкою й інструментами");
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
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення · D" title="Рішення · D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука · H" title="Рука · H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник · V"/);
  assert.match(btn(h, "fxtool", "screen"), /<use href="#i-fxscreen"\/>/);
  assert.match(btn(h, "fxtool", "decision"), /<use href="#i-fxdecision"\/>/);
  assert.match(btn(h, "fxtool", "transition"), /<use href="#i-fxtransition"\/>/);
  assert.match(btn(h, "fxtool", "decision"), /isl-btn--on/);
  assert.doesNotMatch(btn(h, "fxtool", "select"), /isl-btn--on/);
  setLang("en");
  try { assert.match(btn(islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE() }), "fxtool", "screen"), /aria-label="Screen · S"/); } finally { setLang("uk"); }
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
test("острівець: «+» («Запитати агента · G») — усередині групи пігулки «Агент», окремої кнопки G поруч із C нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: { tool: "select" }, team: true, gArmed: false, commentsCount: 3 });
  const g0 = h.indexOf('<div class="isl-agentgrp'), g1 = h.indexOf("</div>", g0), iG = h.indexOf('data-act="askagent"');
  assert.ok(g0 === 0 && iG > g0 && iG < g1, "askagent усередині .isl-agentgrp");
  assert.equal((h.match(/data-act="askagent"/g) || []).length, 1, "рівно один askagent");
  assert.ok(h.indexOf('data-act="agent"') < iG, "пігулка передує «+»");
  assert.ok(h.indexOf('data-act="comments"') > g1, "C — поза групою агента");
  assert.equal(h.slice(g0, g1).includes(ico("plus")), true, "«+» з іконкою plus");
  assert.ok(!/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/.test(h), "кнопка в кнопці не вкладена");
  assert.match(h, /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(h, /data-act="comments"[^>]*title="Коментар · C"/);
  assert.match(h, /data-act="askagent"[^>]*title="Запитати агента · G"/);
  const solo = islandToolsHTML({ screen: "task", mode: "layout", team: false });
  assert.doesNotMatch(solo, /data-act="comments"/);
  assert.match(solo, /data-act="askagent"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout" }), /data-act="comments"/, "без прапорця `team` команда є (як було)");
});
test("острівець: G озброєно → «+» .isl-btn--on і aria-pressed; не озброєно — false; набір превʼю не змінений", () => {
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: true }), /class="isl-btn isl-agent-add isl-btn--on" data-act="askagent" aria-pressed="true"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: false }), /class="isl-btn isl-agent-add" data-act="askagent" aria-pressed="false"/);
  assert.deepEqual(PREVIEW_TOOLS, ["cmt", "insp", "clean"]);
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }), /askagent/, "превʼю G не отримує");
  assert.doesNotMatch(islandToolsHTML({ screen: "home" }), /askagent/);
});
test("острівець: режими коментатора видно й під озброєним G (панель «Коментарі» закрита)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", gArmed: true, commentTool: TOOL });
  assert.equal(modeActs(h).length, 4);
});

test("flow-2c Т-В22: `flowEdit.locked` вимикає V S D A (навіть коли стеки непорожні); без нього — як було", () => {
  const on = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true, locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.match(btn(on, "fxtool", id), / disabled/, `${id} мусить бути вимкнений під проходом`);
  const off = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.doesNotMatch(btn(off, "fxtool", id), / disabled/);
});

test("кнопка «Коментарі»: Deai передає клавішу C через aria-keyshortcuts, превʼю — без нього (UI-07c)", () => {
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments" aria-pressed="false" aria-keyshortcuts="c" aria-label=/);
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
});

test("UI-07: пігулка «Агент» з «+» — розмітка не змінена (марка 22, «+» 16); зміна лише в CSS", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: false });
  assert.ok(h.includes(ASK_BTN(false)), "кнопка «+» байт у байт");
  assert.ok(islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: true }).includes(ASK_BTN(true)));
});
