/**
 * Запит на приціл (M-1), проводка в `app/app.js`, яку юніти `aim-request.js` не бачать: натискання до готовності шару не губиться.
 * Поведінку наживо — `tests/live/aim-polish.test.mjs` (7, 8, 9) і `tests/live/pin-tools.test.mjs`; тут — що кожен охоронець на місці.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("M-1: app.js бере чисті правила з aim-request.js", () => {
  assert.match(src, /^import \{ AIM_WAIT_MS, alive, createAimScheduler, pendingView, press, pressKind, requestKey, shownAim, take, takeBlocked \} from '\.\/aim-request\.js';$/m);
});

test("M-1: ключ запиту — вид + задача + простір; строк — з AIM_WAIT_MS і гачка живих тестів", () => {
  const c = fn("aimReqCtx");
  assert.match(c, /requestKey\(\{ surface: cmtSurface\(\), task: currentTaskId, space: spaceNow\(\)\?\.id \?\? null \}\)/);
  assert.match(c, /wait: aimWaitMs\(\)/);
  assert.match(src, /^const aimWaitMs = \(\) => \(Number\.isFinite\(window\.__dcAimWaitMs\) \? window\.__dcAimWaitMs : AIM_WAIT_MS\);/m);
});

test("M-1: toggleAim без шару запамʼятовує запит (press), а не виходить мовчки; кнопки малюються одразу", () => {
  const t = fn("toggleAim");
  const i = t.indexOf("typeof L.setCommentMode !== 'function'");
  assert.ok(i > 0);
  const lay = t.slice(i, t.indexOf("if (!fromReady)", i));
  assert.match(lay, /aimReqSet\(press\(aimReq, \{ aud, want, key: aimReqCtx\(\)\.key, now: Date\.now\(\) \}\)\)/);
  assert.match(lay, /now: Date\.now\(\) \}\)\);\s*paintCmtAdd\(\);\s*paintIsland\(\);\s*return;/, "кнопка відповідає одразу");
  assert.doesNotMatch(lay, /^\s*return;\s*\/\/ шар ще не готовий/m);
});

test("M-1: запит, що чекає, готує поле так само, як озброєння: прохід «Флоу» стоп, інспектор вимкнено (пізніша дія перемагає)", () => {
  const t = fn("toggleAim");
  const before = t.slice(0, t.indexOf("aimReqSet(press("));
  assert.match(before, /walkStop\(\)/);
  assert.match(before, /api0\.set\(false\)/);
});

test("M-1: явне натискання при готовому шарі скасовує запит; повторне озброєння з `ready` (fromReady) його не чіпає", () => {
  const t = fn("toggleAim");
  assert.match(src, /^function toggleAim\(aud, \{ fromReady = false \} = \{\}\) \{/m);
  assert.match(t, /if \(!fromReady\) aimReqSet\(null\);/);
});

test("M-1: усе, що знімає приціл, скидає й запит (aimOff, зміна виду)", () => {
  assert.match(fn("aimOff"), /^\s*const had = aimReqDrop\(\);/m);
  assert.match(fn("cmtViewSwitch"), /aimReqDrop\(\)/);
  const a = fn("aimOff");
  assert.match(a, /if \(!cmtAim\) \{ if \(had\) \{ paintCmtAdd\(\); paintIsland\(\); \} return; \}/, "кнопка повертається й тоді, коли шару не було");
});

test("M-1: `ready` виду бере запит (aimReqOnReady); подія `mode` без прицілу скидає залишок", () => {
  const ev = fn("onCommentsEvent");
  const r = ev.slice(ev.indexOf("m.ev === 'ready'"), ev.indexOf("m.ev === 'change'"));
  assert.match(r, /aimReqOnReady\(\);/);
  assert.ok(r.indexOf("cmtAim = !!L.commentMode") < r.indexOf("aimReqOnReady()"), "після того, як стан прицілу прочитано з шару");
  const mode = ev.slice(ev.indexOf("m.ev === 'mode'"));
  assert.match(mode, /if \(!cmtAim\) \{ cmtAimAud = null; if \(aimReq\?\.taken\) aimReqSet\(null\); \}/, "коментар поставлено / Esc: залишок не повертає приціл");
});

test("M-1: aimReqOnReady — взяти запит; інспектор, інструмент модуля, чистий перегляд, прохід «Флоу», екран «Задачі» запит скасовують", () => {
  const f = fn("aimReqOnReady");
  assert.match(f, /take\(aimReq, aimReqCtx\(\)\)/);
  assert.match(f, /takeBlocked\(\{ inspector: !!inspectorApi\(\)\?\.on, tool: !!modOpen, clean: cleanView, walk: !!walk, home: homeOpen \}\)/);
  assert.match(f, /toggleAim\(r\.aud, \{ fromReady: true \}\)/);
  assert.match(f, /!cmtAim/, "приціл, що вже горить, не перемикається назад");
  assert.match(f, /aimReqSet\(blocked \? null : r\.state\)/);
});

test("AR-1: таймер і опитування — лише через планувальник aim-request.js; app.js його проводить", () => {
  assert.match(src, /^const aimSched = createAimScheduler\(\{ setTimeout: \(f, ms\) => window\.setTimeout\(f, ms\), clearTimeout: \(i\) => window\.clearTimeout\(i\), setInterval: \(f, ms\) => window\.setInterval\(f, ms\), clearInterval: \(i\) => window\.clearInterval\(i\), ctx: \(\) => aimReqCtx\(\), expire: \(\) => aimReqExpire\(\) \}\);/m);
  const s = fn("aimReqSet");
  assert.match(s, /aimReq = next;\s*aimSched\.sync\(aimReq\);/, "кожна зміна запиту синхронізує планувальник");
  assert.doesNotMatch(src, /aimReqTimer|aimReqWatch|setTimeout\(aimReqExpire/, "власних таймерів у app.js нема");
  const e = fn("aimReqExpire");
  assert.match(e, /aimReqSet\(null\);\s*paintCmtAdd\(\);\s*paintIsland\(\);/, "кінець очікування повертає кнопку");
  assert.match(src, /^window\.__dcAimTimers = \(\) => aimSched\.timers\(\);/m);
});

test("AR-2: клавіші полотна «Флоу» читають показаний приціл (запит, що чекає, теж приціл)", () => {
  assert.match(fn("flowKeysEnabled"), /&& !aimShown\(\)\.aim && !ev\.repeat/);
});

test("AR-3: без шару натискання діє на те, що показує кнопка: приціл «вручну» чи залишок — вимкнути, запиту не створювати", () => {
  const t = fn("toggleAim");
  const i = t.indexOf("aimReqSet(press(");
  assert.ok(i > 0);
  const before = t.slice(0, i);
  assert.match(before, /const want = cmtStartAud\(aud\);\s*\n\s*const kind = pressKind\(\{ aim: cmtAim, aud: cmtAimAud, residual: aimReq\?\.taken \? aimReq : null, want, explicit: !!aud \}\);/);
  assert.match(before, /if \(kind === 'off'\) \{ cmtAim = false; cmtAimAud = null; cmtTool = null; aimReqSet\(null\); paintCmtAdd\(\); paintIsland\(\); return; \}/);
  assert.match(before, /cmtAim = false; cmtAimAud = null; cmtTool = null;   \/\/ дзеркало прицілу без шару застаріле/, "запит, що замінює застаріле дзеркало, його скидає");
});

test("M-1: «живий» запит — це запит свого ключа: paint чужий скидає (зміна задачі/виду/простору)", () => {
  const sh = fn("aimShown");
  assert.match(src, /^const aimReqShown = \(\) => \(aimReq \? pendingView\(aimReq, aimReqCtx\(\)\) : null\);/m);
  assert.match(sh, /aimReqShown\(\)/);
  assert.match(sh, /shownAim\(\{ aim: cmtAim, aud: cmtAimAud \}/);
  assert.match(sh, /aimReq && !aimReqLive\(\)/, "запит чужого ключа скидається при перемальовці");
});

test("M-1: острівець і «+» малюються з aimShown(), а не з голого cmtAim; пігулка прицілу не несе (B2a)", () => {
  assert.match(fn("paintIsland"), /aim: aimShown\(\)\.aim,/);
  assert.doesNotMatch(fn("paintIslandAgent"), /aim: (?:aimShown|cmtAim)/, "B2a: пігулка відкриває агента й прицілу не показує; приціл показують острівець, «+» і Esc");
  assert.match(fn("paintCmtAdd"), /addPressed\(aimShown\(\)\)/);
  assert.match(fn("paintComments"), /addPressed\(aimShown\(\)\)/);
  assert.match(fn("paintComments"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.match(fn("cmtToolWanted"), /\(cmtAim \|\| cmtOpen\) && !homeOpen/, "режими коментатора — лише коли шар справді озброєний (cmtAim, не показаний приціл) або панель відкрита (C4)");
  assert.doesNotMatch(fn("cmtToolWanted"), /aimShown|aimReq/, "запит, що чекає шар, інструмента не дає: шару нема");
});

test("M-1: Esc скасовує й запит, що чекає", () => {
  assert.match(src, /if \(cmtFree && \(cmtAim \|\| aimReqShown\(\)\) && ev\.key === 'Escape'\) \{ ev\.preventDefault\(\); aimOff\(\); return; \}/);
});

test("M-1: гачок живих тестів — `__dcAimPending` і `__dcAimWaitMs`", () => {
  assert.match(src, /^window\.__dcAimPending = \(\) => aimReqShown\(\);/m);
});
