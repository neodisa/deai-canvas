/**
 * Композер над острівцем (B2a), проводка в `app/app.js` (`app.js` у Node не імпортується; поведінку наживо — `tests/live/agent-island-composer.test.mjs`).
 * Тут — що проводка саме така: один вузол композера, що переїжджає; пілюля відкриває й закриває агента на його місці; торець шле лише пачку.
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
const act = (key) => { const i = src.search(new RegExp(`^  ${key}: `, "m")); assert.ok(i >= 0, key); return src.slice(i, src.indexOf("\n  /*", i)); };

/* ── Задача 4: один вузол ── */
test("композер — ОДИН вузол на сторінку: створюється раз, перенесення `moveInto`, жодного `innerHTML` з порожнім слотом", () => {
  assert.equal((src.match(/document\.createElement\('div'\);\ncomposerEl\.className/g) ?? []).length, 1);
  assert.equal((src.match(/const composerEl = /g) ?? []).length, 1);
  assert.doesNotMatch(src, /<div data-agm="composer-slot"><\/div>/, "слот більше не пишеться рядком у хост");
  assert.match(fn("agmPlaceComposer"), /moveInto\(agentHost, composerEl\)/);
  assert.match(fn("agmMountHost"), /agmPlaceComposer\(\)/);
});

test("слухачі композера — на його вузлі, а не на хості панелі; клік у чаті не дублюється: хост пропускає все, що в композері", () => {
  for (const re of [/composerEl\.addEventListener\('click', agmOnClick\(composerEl\)\)/, /attachReplyField\(composerEl, \{/, /composerEl\.addEventListener\('keydown'/,
    /composerEl\.addEventListener\('compositionstart'/, /composerEl\.addEventListener\('compositionend'/, /composerEl\.addEventListener\('toggle'/]) assert.match(src, re, String(re));
  assert.doesNotMatch(src, /attachReplyField\(agentHost/);
  assert.doesNotMatch(src, /agentHost\.addEventListener\('(compositionstart|compositionend|keydown)'/);
  assert.match(src, /if \(host === agentHost && composerEl\.contains\(el\)\) return;/);
});

test("ПОЛЕ НІКОЛИ не перемальовується: `innerHTML` композера пишеться один раз — перша побудова; далі шматки й значення; IME відкладає лише запис значення, відкрите меню — лише смугу", () => {
  const p = fn("agmPaintComposer");
  assert.equal((p.match(/\.innerHTML\s*=/g) ?? []).length, 1, "одне присвоєння innerHTML — перша побудова");
  assert.match(p, /if \(!slot\.querySelector\('\.ds-composer'\)\) \{\n    slot\.innerHTML = agm\.composerHTML\(opts\);\n    paintComposerParts\(slot, parts, \{ prime: true \}\);/, "перша побудова заповнює памʼять малювальника");
  assert.match(p, /\} else \{/);
  assert.match(p, /paintComposerParts\(slot, parts\)/);
  assert.match(p, /syncComposerValue\(slot, agm\.state\.text, \{ composing: agmComposing \}\)/, "IME: значення не пишеться");
  assert.match(p, /delete parts\.left; delete parts\.right; agmParts\.add\('composer'\)/, "відкрите меню відкладає лише смугу (меню моделі й режиму — ліворуч, кільця теж)");
  assert.doesNotMatch(p, /agmComposing \|\|/, "IME не відкладає решту шматків");
  assert.match(p, /if \(!parts\) \{ if \(slot\.firstElementChild\) slot\.hidden = true; return; \}/, "середовище не готове: ховаємо, не знищуємо");
  assert.match(p, /agmFocusKey\(\)/); assert.match(p, /agmRefocus\(fk\)/);
  assert.match(fn("agmFocusKey"), /agentEl\.contains\(a\) \|\| composerEl\.contains\(a\)/);
  assert.match(fn("agmRefocus"), /composerEl\.contains\(a\)/);
  assert.match(p, /if \(agmMenuBound\.has\(trg\)\) continue;/, "тригер меню підключається один раз");
});

test("переїзд міняє лише батька й кнопки місця: `agmPlaceComposer` — `moveInto` і шматки, без перебудови; не місце, поки панель закрита (S2)", () => {
  const m = fn("agmPlaceComposer");
  assert.match(m, /islandCmpOpen \|\| !agentOpen\) return;/);
  assert.match(m, /moveInto\(agentHost, composerEl\); agmPaintComposer\(\);/);
  assert.doesNotMatch(m, /innerHTML|replaceChildren/);
});

test("одна відповідь на «агента видно і де» (N1): `agentAt`, `composerVisible`; відкриття одного місця закриває інше, сусіди ті самі", () => {
  assert.match(src, /const agentAt = \(\) => \(islandCmpOpen \? 'island' : agentOpen \? 'panel' : null\);/);
  assert.match(src, /const composerVisible = \(\) => composerVisibleOf\(\{ hidden: composerEl\.hidden, islandOpen: islandCmpOpen, panelOpen: agentOpen, inPanel: composerEl\.parentNode === agentHost, tab: agm\?\.tab\(\) \}\);/, "одне місце істини, чиста функція");
  const o = fn("openIslandComposer");
  assert.match(o, /closeModTool\(\); closeHistory\(\); closeAgentRivals\(\);/);
  assert.match(o, /islandCmpOpen = true;\n  if \(outWay\(\)\) outFocusSel = [^\n]*\n  if \(agentOpen\) closeAgent\(\);/);
  assert.match(fn("openAgent"), /if \(islandCmpOpen\) \{ islandCmpOpen = false; paintIslandAgent\(\); \}/);
});

test("секція над острівцем слухається сторінки (S1): лише «Тут», не Дім, не чистий перегляд; `agentSync` закриває композер там, де його нема", () => {
  assert.match(fn("paintIslandTop"), /const want = islandCmpOpen && agmAllowed\(\) && !homeOpen && !cleanView && !!agm && agm\.canCompose\(\);/);
  assert.match(fn("agentSync"), /if \(islandCmpOpen && \(homeOpen \|\| cleanView \|\| !agmAllowed\(\)\)\) closeIslandComposer\(\);/);
});

test("чернетка (S5, S4): ОДИН власник — контролер; малювальник її не веде; сторінка лише передає сховище, `pagehide` дописує, видалена задача чернетки не лишає", () => {
  assert.match(src, /const agmDraftStore = createDrafts\(\{ storage:/);
  assert.match(fn("agmEnsure"), /drafts: agmDraftStore,\n    onLostText: \(text\) => agmLostText\(key, text\) \}\);/);
  assert.doesNotMatch(fn("agmEnsure"), /readDraft|agm\.setText\(draft\)/, "чернетку бере сам контролер");
  assert.match(fn("agmSendFailed"), /if \(always \|\| agm !== ctl \|\| !composerVisible\(\)\) toast\(errorText\(code\)\);/);
  assert.match(src, /onDraft: \(_id, text\) => \{ agm\?\.setText\(text\); agmSyncSend\(\)/, "правка йде в контролер, а він пише чернетку");
  assert.doesNotMatch(src, /agmSaveDraft|agmKeepDraft|agmDraftSig|agmDrafts\b/, "жодного шляху чернетки повз контролер");
  assert.match(src, /agmDraftStore\.drop\(`\$\{spaceId\}\|\$\{id\}`\)/, "видалена задача чернетки не лишає ніде");
  assert.match(fn("agmLostText"), /if \(agm && agm\.key === key\) \{ agm\.prefill\(text\); return; \}[^\n]*\n  agmDraftStore\.sendFailed\(key, text\);/, "втрачений текст зливається: у живий контролер тієї ж задачі, інакше в збережену чернетку");
  assert.match(src, /addEventListener\('pagehide', \(\) => \{\n  agmDraftStore\.flush\(/, "відкладені записи не пропадають із сторінкою");
  assert.match(fn("agmPaintParts"), /composerEl\.remove\(\); agmComposing = false;/, "хост знято: прапорець IME скинуто");
  assert.match(fn("agmPaintComposer"), /agmRefocus\(fk\);\n\}/, "фокус повертається після перемальовки; нічого про чернетку");
});

test("інша задача чи простір: `agmDrop` закриває композер над острівцем і нічого не пише в чернетку (її вже написав контролер)", () => {
  const d = fn("agmDrop");
  assert.match(d, /if \(islandCmpOpen\) \{ islandCmpOpen = false; paintIslandTop\(\); \}/);
  assert.match(d, /agm\.dispose\(\)/);
});

test("панель показана, коли відкрито ЩОСЬ із двох: контролер вважає себе «показаним» за панеллю чи композером", () => {
  assert.match(fn("paintAgent"), /agm\.setShown\(agentOpen \|\| islandCmpOpen\)/);
  assert.match(fn("closeAgent"), /agm\.setShown\(islandCmpOpen\)/);
  assert.match(fn("closeIslandComposer"), /if \(agm && !agentOpen\) agm\.setShown\(false\)/);
});

test("DS-підказки: композер веде своя плашка (`mountTooltips(composerEl)`), острівцева його пропускає (`skip`), загальна теж", () => {
  assert.match(src, /mountTooltips\(islandEl, \{ skip: '\.agc-cmp' \}\);/);
  assert.match(src, /mountTooltips\(composerEl\);/);
  assert.match(readFileSync(new URL("../app/tooltip.js", import.meta.url), "utf8"), /closest\?\.\("\.island, \.agc-cmp"\)/);
});

/* ── Задача 5: відкрити, закрити, перенести, запамʼятати ── */
test("пілюля: відкрито де завгодно — закрити й повернути фокус на пілюлю; закрито — відкрити там, де агент був востаннє (одна відповідь `agentAt`)", () => {
  const t = fn("toggleAgent");
  assert.match(t, /const at = agentAt\(\);/);
  assert.match(t, /if \(at === 'panel'\) \{ closeAgent\(\); focusPill\(\); \}/);
  assert.match(t, /else if \(at === 'island'\) closeIslandComposer\(\{ focus: true \}\);/);
  assert.match(t, /else openAgentAtPlace\(\);/);
  assert.match(fn("openAgentAtPlace"), /agmOpenNow\(\);/);   // поки місце невідоме, натискання чекає (`press-wait.test.mjs`)
  assert.match(fn("agmOpenNow"), /if \(agentPlaceNow\(\) === 'island'\) openIslandComposer\(\); else openAgent\(\);/);
  assert.match(src, /const focusPill = \(\) => islandEl\.querySelector\('\[data-island="agent"\]'\)\?\.focus/);
});

test("місце: збережене на машині, але панель — де «Тут» не пропонується чи середовище не готове; читання не пише у сховище", () => {
  const p = fn("agentPlaceNow");
  assert.match(p, /placeOf\(\{ stored: agmSavedPlace\(\), offered: inside \|\| outWay\(\), usable: \(inside && agm\.canCompose\(\)\) \|\| outWay\(\) \}\)/);
  assert.match(fn("agmSavedPlace"), /readPlace\(localStorage\)/);
  assert.doesNotMatch(fn("agmSavedPlace"), /writePlace/);
  assert.doesNotMatch(p, /writePlace/);
  assert.match(fn("agmShellAct"), /writePlace\(localStorage, place\)/);
  assert.match(src, /window\.addEventListener\('storage', \(ev\) => \{ if \(isPlaceEvent\(ev\)\) paintIslandAgent\(\); \}\);/, "друга вкладка: пілюля читає нове місце");
});

test("порядок кадру: `setIslandAgent` (через `updateIsland`) ПЕРШИЙ, `setIslandTop` ДРУГИЙ; секцію передають ВУЗЛОМ, а не рядком", () => {
  const p = fn("paintIslandAgent");
  assert.ok(p.indexOf("updateIsland(islandEl, agent, islandEnv)") >= 0 && p.indexOf("updateIsland(") < p.indexOf("paintIslandTop()"));
  assert.match(fn("paintIslandTop"), /setIslandTop\(isl, want \? composerEl : wantOut \? outEl : null, islandEnv\)/);
  assert.match(fn("paintIslandTop"), /!!agm && agm\.canCompose\(\);/, "секція без готового середовища не показується");
  assert.doesNotMatch(fn("paintIslandTop"), /composerHTML|innerHTML/, "стан у секцію не передається рядком");
});

test("Esc: спершу приціл, потім композер над острівцем — і з поля, і з оболонки; відкрите меню закривається своїм Esc", () => {
  const g = src.indexOf("if (cmtFree && (cmtAim || aimReqShown()) && ev.key === 'Escape')");
  const c = src.indexOf("if (cmtFree && islandCmpOpen && ev.key === 'Escape' && !composerEl.querySelector('.ds-menu:popover-open'))");
  assert.ok(g > 0 && c > g, "приціл раніше композера");
  assert.match(src, /composerEl\.addEventListener\('keydown', \(e\) => \{\n  if \(e\.defaultPrevented\) return;[^\n]*\n  if \(e\.key === 'Escape' && !e\.isComposing && !composerEl\.querySelector\('\.ds-menu:popover-open'\)\)/);
  const k = src.slice(src.indexOf("composerEl.addEventListener('keydown'"));
  assert.ok(k.indexOf("if (cmtAim || aimReqShown())") >= 0 && k.indexOf("if (cmtAim || aimReqShown())") < k.indexOf("if (islandCmpOpen)"), "в полі теж: приціл раніше (і він є)");
});

test("запит на приціл (M-1): пілюля, торець і композер його не чіпають; ключ запиту — вид, задача й простір, тож зміна задачі скидає його й без закриття композера", () => {
  for (const a of ["agent", "agentcap"]) if (a === "agent" || /^  agentcap: /m.test(src)) assert.doesNotMatch(act(a), /aimReq|toggleAim|aimOff/, `${a}: пілюля й торець приціл і запит на нього не вмикають, не скасовують і не підтверджують`);   // торець (`agentcap`) з'являється в задачі 5: у задачі 4 його ще нема
  for (const f of ["openIslandComposer", "closeIslandComposer", "toggleAgent", "openAgentAtPlace"]) assert.doesNotMatch(fn(f), /aimReq|toggleAim|aimOff/, `${f}: відкриття й закриття композера запиту не чіпає`);
  assert.match(fn("aimReqCtx"), /requestKey\(\{ surface: cmtSurface\(\), task: currentTaskId, space: spaceNow\(\)\?\.id \?\? null \}\)/, "запит належить виду, задачі й простору: зміна задачі чи простору (з нею й закриття композера) скидає його, `aimShown()` більше не показує");
});

test("відкрити: той самий кадр — композер малюється ДО секції, фокус у поле; не «Тут» чи не готово — панель; закрити: текст лишається в контролері, фокус на пілюлю лише за вимогою", () => {
  const o = fn("openIslandComposer");
  assert.ok(o.indexOf("agmPaintComposer()") < o.indexOf("paintIslandAgent()"));
  assert.match(o, /if \(!agm \|\| !\(agm\.canCompose\(\) \|\| outWay\(\)\)\) \{ openAgent\(\); return; \}/);
  assert.match(o, /\.ds-reply__ta'\)\?\.focus\(\{ preventScroll: true \}\)/);
  const c = fn("closeIslandComposer");
  assert.match(c, /if \(focus\) focusPill\(\);/); assert.doesNotMatch(c, /setText|prefill|replaceChildren/, "чернетку закриття не чіпає");
});

test("«У панель»: секція закривається, панель відкривається, вузол ТОЙ САМИЙ (його ставить `agmPlaceComposer`), фокус у поле; «В острівець» — лише де можливо; «Згорнути» — закрити з фокусом на пілюлю", () => {
  const a = fn("agmShellAct");
  assert.match(a, /if \(name === 'collapse'\) \{ closeIslandComposer\(\{ focus: true \}\); return; \}/);
  assert.match(a, /if \(!PLACES\.includes\(place\)\) return|!PLACES\.includes\(place\)\) return;/);
  assert.match(a, /else if \(agmOffersIsland\(\)\) \{/);
  assert.match(a, /openAgent\(\);\s+\/\/[^\n]*\n    composerEl\.querySelector\('\.ds-reply__ta'\)\?\.focus/);
  assert.match(fn("agmDispatch"), /if \(isShellAct\(el\.dataset\.agmAct\)\) \{ agmShellAct\(el\.dataset\.agmAct, el\.dataset\); return; \}/);
});

test("середовище перестало бути готовим, поки композер був над острівцем: перехід у панель (текст лишається), а не мовчазна зупинка", () => {
  assert.match(fn("agmPaintParts"), /if \(islandCmpOpen && !agm\.canCompose\(\) && !outWay\(\)\) \{ agmFallToPanel\(\); return; \}/);
  assert.match(fn("agmFallToPanel"), /islandCmpOpen = false;\n  paintIslandTop\(\);\n  openAgent\(\);/);
});

/* ── Задача 6: торець ── */
test("торець: віддає всі картки з «↑»; агент не готовий чи віддача не пішла — відкрити агента; стан читається на кліку; замок 500 мс", () => {
  const a = act("agentcap");
  assert.match(a, /agentcap: async \(\) => \{\n    if \(capLock\.held\(\)\) return;\n    const cards = agmIslandCards\(\), m = agmCapModel\(cards\);/, "замок — до читання стану");
  assert.match(a, /if \(!m\) return;\n    capLock\.hold\(\);/, "замок ставиться лише на справжню дію");
  assert.match(a, /if \(m\.action === 'send'\) \{ await agm\.act\('card-send', \{ keys: cards\.sendKeys \}\); if \(!agm\?\.state\.sendError\) return; \}\n    openAgentAtPlace\(\);/);
  assert.doesNotMatch(a, /setText|\.value\b|state\.text|batch-/, "чернетку й чипи торець не чіпає");
  assert.match(act("agent"), /agent: \(\) => \{ if \(capLock\.held\(\) \|\| agmRevealWaiting\(\)\) return; [^\n]*toggleAgent\(\); \},/, "пілюля теж чекає замка");
  assert.match(src, /const capLock = createClickLock\(\);/);
});

test("модель торця: картки ітерації без пошуку й скоупу; нема, поки відкрита панель чи видно композер; «Зовні» теж", () => {
  const m = fn("agmCapModel");
  assert.match(m, /if \(!cards \|\| agentOpen \|\| composerVisible\(\)\) return null;/);
  assert.match(m, /n: cards\.sendKeys\.length, ready: agm\.way\(\) !== 'inside' \|\| agm\.canCompose\(\)/);
  assert.doesNotMatch(m, /draft|state\.text/);
  const c = fn("agmIslandCards");
  assert.match(c, /!agentUi\.query && !agentUi\.scope \? agentModel\(\) : panelModel\(/);
});

test("торець у капсулі: `send` з моделі, число пілюлі — картки, що чекають, і запити чатів; кадр капсули не міняється без змін моделі", () => {
  const p = fn("paintIslandAgent");
  assert.match(p, /const cap = capOf\(agmCapModel\(islCards\)\);/);
  assert.match(p, /g\.id === 'waiting'[^]*agm\.askingChats\(\)/);
  assert.match(p, /const atWork = [^\n]*turns\.some\(\(x\) => x\.state === 'running'\)/, "хід картки іншої ітерації — теж «Працює»");
  assert.match(p, /c\.state === 'working' && !c\.gone && !asked\.has\(c\.card\)/, "«Зовні»: взята картка без питання — теж «Працює»");
  assert.match(p, /send: cap, count: out\.count/, "B3a: число пілюлі дає модель, а не вираз у проводці");
  assert.match(p, /if \(key !== islandAgentKey\) \{\n    islandAgentKey = key;\n    updateIsland\(islandEl, agent, islandEnv\);\n  \}/);
});

test("чернетка торця не стосується: набір тексту не перемальовує капсулу (торець не читає поля), `onDraft` лише веде текст у контролер і кнопку відправки", () => {
  assert.match(src, /onDraft: \(_id, text\) => \{ agm\?\.setText\(text\); agmSyncSend\(\); \},/);
});

/* ── Перемальовка ряду інструментів не губить фокус (договір B1 → B2a) ── */
test("`writeKeepFocus`: перемальовка ряду інструментів повертає фокус на ту саму кнопку (`data-act` + `data-val`); без змін розмітки нічого не пише; фокус поза рядом не чіпає", () => {
  const i = src.indexOf("function writeKeepFocus(");
  const body = src.slice(i, src.indexOf("\n}\n", i) + 3);
  const make = (state) => new Function("document", `${body}\nreturn writeKeepFocus;`)(state.document)(state.el, state.html, state.prev);
  const btn = (act, val) => ({ dataset: { act, val }, focused: 0, focus() { this.focused += 1; state.document.activeElement = this; } });
  const state = { html: "<new>", prev: "<old>", document: { activeElement: null, body: {} } };
  const old = btn("inspector", undefined);
  const fresh = [btn("comments", undefined), btn("inspector", undefined), btn("fxtool", "select")];
  state.el = { contains: (x) => x === old, querySelectorAll: () => fresh, set innerHTML(v) { this.written = v; } };
  state.document.activeElement = old;
  assert.equal(make(state), true);
  assert.equal(state.el.written, "<new>");
  assert.deepEqual(fresh.map((b) => b.focused), [0, 1, 0], "фокус на новій кнопці того самого `data-act`");
  const sel = btn("fxtool", "hand"), others = [btn("fxtool", "select"), sel];
  const s2 = { html: "<new>", prev: "<old>", document: { activeElement: sel, body: {} }, el: { contains: () => true, querySelectorAll: () => others, set innerHTML(v) {} } };
  make(s2);
  assert.deepEqual(others.map((b) => b.focused), [0, 1], "той самий `data-act` з іншим `data-val` — інша кнопка");
  const same = { html: "<x>", prev: "<x>", document: { activeElement: old, body: {} }, el: { contains: () => true, querySelectorAll: () => [], set innerHTML(v) { throw new Error("не мало писати"); } } };
  assert.equal(make(same), false);
  const outside = { html: "<new>", prev: "<old>", document: { activeElement: { dataset: { act: "x" } }, body: {} }, el: { contains: () => false, querySelectorAll: () => { throw new Error("не мало шукати"); }, set innerHTML(v) {} } };
  assert.equal(make(outside), true);
  assert.match(fn("paintIsland"), /writeKeepFocus\(islTools, html, islHtmlLast\)/, "ряд пише лише `writeKeepFocus`");
});

test("порядок малювання: зміна видимості композера перемальовує торець капсули в тому ж кадрі (`agmSyncCap`), а `paintIslandAgent` запамʼятовує видимість", () => {
  assert.match(src, /let capSeenVisible = null;\nfunction agmSyncCap\(\) \{ if \(composerVisible\(\) !== capSeenVisible \|\| \(agentOpen && agm\?\.tab\(\) === 'chat'\) !== islCardsSeenChat\) paintIslandAgent\(\); \}/);
  assert.match(fn("paintIslandAgent"), /capSeenVisible = composerVisible\(\);/);
  assert.match(fn("agmSchedule"), /agmPaintParts\(ps\);\n    agmSyncCap\(\);/, "після кожного кадру малювання");
  assert.match(fn("agmPlaceComposer"), /agmPaintComposer\(\); agmSyncCap\(\);/, "після переїзду вузла");
});

test("мова: `switchLang` міняє назви групи й поля композера на місці й домальовує шматки; перша побудова заповнює памʼять малювальника", () => {
  assert.match(fn("switchLang"), /relabelComposer\(composerEl, composerLabels\(\)\);/);
  assert.match(fn("switchLang"), /if \(agm\) agmSchedule\(\['head', 'chat', 'composer'\]\);/);
});

/* ── Огляд Tasks 1–5, F-1: IME-композиція не ховає результат відправки ── */
test("F-1: пропущений через IME запис значення ставить `composer` у чергу знову; `compositionend` перемальовує без умови; прапорець IME скидається, коли вузол зачинено чи переїхав", () => {
  const p = fn("agmPaintComposer");
  assert.match(p, /else if \(ta && agmComposing && ta\.value !== agm\.state\.text\) agmParts\.add\('composer'\);/, "значення пропущено через IME: шматок `composer` лишається в черзі");
  assert.match(src, /composerEl\.addEventListener\('compositionend', \(\) => \{ agmComposing = false; agmSchedule\(\['composer'\]\); \}\);/, "`compositionend` без умови `agmParts.size`");
  assert.match(fn("closeIslandComposer"), /agmComposing = false;/);
  assert.match(fn("agmPlaceComposer"), /agmComposing = false;/);
});

test("F-5: відкладені записи чернеток пишуться й тоді, коли вкладка стала прихованою (Safari не завжди шле `pagehide` при вивантаженні вкладки)", () => {
  assert.match(src, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'hidden'\) agmDraftStore\.flush\(/);
});

test("F-3: `pagehide` і прихована вкладка пишуть чернетки з `keepFlying`: текст відправки, що не дійшла до сервера, не губиться", () => {
  assert.match(src, /addEventListener\('pagehide', \(\) => \{\n  agmDraftStore\.flush\(\{ keepFlying: true \}\);/);
  assert.match(src, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'hidden'\) agmDraftStore\.flush\(\{ keepFlying: true \}\); \}\);/);
});

test("число пілюлі: спершу ті, хто чекає; нові правки флоу — лише поза «Макетом» і лише коли ніхто не чекає", () => {
  const p = fn("paintIslandAgent");
  assert.match(p, /const flowNew = mode3\(\) === 'layout' \? 0 : summaryOfSources\(\[agentSources\(\)\[0\]\], \[\], flowId, agentLookup, t\)\.fresh;/);
  assert.match(p, /out\.count = agentOpen \|\| islandCmpOpen \? 0 : waitingCount\(islCards, agm\.askingChats\(\)\) \|\| flowNew;/);
});
