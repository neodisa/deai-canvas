// Оновлення, що стоїть на працюючих агентах (A4): код діалогу `agents`, дві дії замість глухої «Оновити», крок опиту після відкладеного оновлення, розкладка кнопок.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DICT, setLang, t } from "../app/i18n.js";
import { AGENTS_CODE, IDLE_WAIT_MS, KNOWN_CODES, RESTART_DEADLINE_MS, agentTasks, agentsBusy, blockedHelp, effectiveBlocked, idleBlocksActions, idleFailHelp, idlePhase, idleStep } from "../app/update-model.js";
import { updateDialogHTML } from "../app/update-view.js";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const appJs = readFileSync(path.join(APP, "app.js"), "utf8");
const css = readFileSync(path.join(APP, "styles.css"), "utf8");
test.beforeEach(() => setLang("uk"));

test("`busy` від сервера стає кодом `agents` лише коли працюють агенти; інші коди й інше `busy` — як є", () => {
  assert.equal(effectiveBlocked("busy", true), AGENTS_CODE);
  assert.equal(effectiveBlocked("busy", false), "busy");
  assert.equal(effectiveBlocked("dirty", true), "dirty", "інша причина не підміняється");
  assert.equal(effectiveBlocked(null, true), null);
  assert.ok(!KNOWN_CODES.includes(AGENTS_CODE), "це код діалогу, не контракту сервера");
});

test("легке читання `runtime?busy=1` (`{busy, tasks, idleUpdate}`): агенти працюють, лише коли `busy` > 0; задач — не менше однієї", () => {
  assert.equal(agentsBusy({ ok: true, busy: 2, tasks: [{}, {}] }), true);
  for (const x of [{ busy: 0 }, { busy: "2" }, { busy: -1 }, null, undefined, {}, "busy"]) assert.equal(agentsBusy(x), false, JSON.stringify(x));
  assert.equal(agentTasks({ busy: 3, tasks: [{ space: "s", task: "a" }, { space: "s", task: "b" }] }), 2);
  assert.equal(agentTasks({ busy: 1, tasks: [] }), 1, "хід є, а список порожній — одна задача, не нуль");
  assert.equal(agentTasks(null), 1);
  assert.equal(agentTasks({ busy: 1, tasks: "x" }), 1);
});

test("довідка до `agents`: свій ключ у обох словниках, без команди", () => {
  const h = blockedHelp(AGENTS_CODE, "0.2.0");
  assert.deepEqual([h.key, h.command], ["upAgents_why", undefined]);
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "upIdleLate", "upIdleRestarting", "upIdleFailed", "agmAskPerm", "agmAskQuest", "agmAskAway", "agmAskMany", "agmAskGo"]) assert.ok(DICT[lang][k] !== undefined, `${lang}.${k}`);
});

test("діалог агентів не каже, що перезавантажує сторінку: ключ `upInstalled` є в обох словниках одного типу й відрізняється від `upDone`", () => {
  for (const lang of ["uk", "en"]) {
    assert.equal(typeof DICT[lang].upInstalled, "string", lang);
    assert.notEqual(DICT[lang].upInstalled, DICT[lang].upDone, lang);
    assert.doesNotMatch(DICT[lang].upInstalled, /перезавант|reload/i, `${lang}: без «перезавантажую»`);
  }
  assert.equal(typeof DICT.uk.upInstalled, typeof DICT.en.upInstalled);
});

test("текст «Агенти працюють у N задачах» — за правилами числівника", () => {
  assert.equal(t("upAgents_why", 1), "Агенти працюють у 1 задачі");
  assert.equal(t("upAgents_why", 2), "Агенти працюють у 2 задачах");
  assert.equal(t("upAgents_why", 5), "Агенти працюють у 5 задачах");
  assert.equal(t("upAgents_why", 21), "Агенти працюють у 21 задачі");
  assert.equal(t("agmAskMany", 3), "Агенти чекають у 3 задачах");
  setLang("en");
  assert.equal(t("upAgents_why", 1), "Agents are working in 1 task");
  assert.equal(t("upAgents_why", 4), "Agents are working in 4 tasks");
});

const dlg = (o = {}) => updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked: AGENTS_CODE, agentTasks: 3, ...o });

test("діалог при `agents`: число задач, безпечна дія ПЕРШОЮ, руйнівна — у стилі небезпеки, глуха «Оновити» схована", () => {
  const h = dlg();
  assert.ok(h.includes("Агенти працюють у 3 задачах"));
  const idle = h.indexOf('data-up-act="idle"');
  const stop = h.indexOf('data-up-act="stop"');
  assert.ok(idle > 0 && stop > idle, "«Оновити, коли закінчать» стоїть перед «Зупинити й оновити»");
  assert.match(h, /<button type="submit" data-up-act="idle">Оновити, коли закінчать</);
  assert.match(h, /<button type="submit" class="cv-ask-danger" data-up-act="stop">Зупинити й оновити</);
  assert.ok(idle < h.indexOf('data-a="ok"'), "перша кнопка відправки форми (її бере Enter) — безпечна");
  assert.match(h, /data-a="ok"[^>]*hidden/, "«Оновити» не показується: замість неї дві дії");
  assert.match(h, /data-a="ok"[^>]*disabled/);
  assert.ok(/<div class="cv-ask-row"><button type="submit" data-up-act="idle">/.test(h), "дві дії — на власному рядку, безпечна перша");
});

test("діалог: без числа задач читається «в 1 задачі»; при звичайному `busy`, без блоку й при `dirty` дій нема", () => {
  assert.ok(dlg({ agentTasks: undefined }).includes("Агенти працюють у 1 задачі"));
  for (const blocked of ["busy", null, "dirty"]) assert.doesNotMatch(updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked }), /data-up-act/, String(blocked));
  assert.doesNotMatch(dlg({ restartFailed: true }), /data-up-act/, "після невдалого перезапуску лишається лише порада");
  assert.doesNotMatch(dlg({ applying: true }), /data-up-act/, "поки оновлюється, дій нема");
});

test("розкладка: рядок кнопок діалогу оновлення переноситься, а не вилазить за картку", () => {
  assert.match(css, /\.up \.cv-ask-row\{flex-wrap:wrap\}/);
  assert.match(css, /\.cv-ask button\.cv-ask-danger\{background:var\(--bad\)/, "стиль небезпеки, який бере «Зупинити й оновити», існує");
});

test("крок після оновлення: новий boot — перезавантаження; відмова сервера — з кодом; ручний перезапуск; дедлайн; інакше чекаємо", () => {
  const ctx = (now, limit) => ({ prevBoot: "a", startedAt: 0, now, ...(limit ? { limit } : {}) });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "b" }, null), { step: "reload" });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "waiting", code: null }), { step: "wait" }, "той самий процес, оновлення чекає");
  assert.deepEqual(idleStep(ctx(1000), { ok: false }, null), { step: "wait" }, "сервер лежить: рестарт іде");
  assert.deepEqual(idleStep(ctx(1000), null, undefined), { step: "wait" });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: "dirty" }), { step: "refused", code: "dirty" }, "відмову бачимо одразу, не через 30 хв");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: null }), { step: "refused", code: "error" }, "код невідомий — `error`");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "manual-restart", code: null }), { step: "manual" }, "Windows: оновлення на диску, перезапуск вручну");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: "restart-failed" }), { step: "manual" }, "перезапуск не вдався: оновлення на диску, той самий текст «перезапустіть вручну», а не код відмови");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a", restart_failed: true }, { state: "restarting", code: null }), { step: "manual" }, "execv не вдався в тому ж процесі");
  for (const state of ["none", "applying", "restarting"]) assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state, code: null }), { step: "wait" }, state);
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "a" }, { state: "waiting" }), { step: "give-up" });
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "b" }, null), { step: "reload" }, "новий процес важливіший за дедлайн");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1, RESTART_DEADLINE_MS), { ok: true, boot: "a" }, null), { step: "give-up" }, "у відкритому діалозі своя, коротка стеля");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1), { ok: true, boot: "a" }, null), { step: "wait" }, "без `limit` — 30 хвилин");
});

test("фаза опиту: `applying` і `restarting` називаються, решта (`none`, `waiting`, сміття) — «чекаємо»", () => {
  assert.equal(idlePhase({ state: "applying", code: null }), "applying");
  assert.equal(idlePhase({ state: "restarting", code: null }), "restarting");
  for (const x of [{ state: "waiting" }, { state: "none" }, { state: "failed", code: "dirty" }, { state: "manual-restart" }, {}, null, undefined, "restarting", { state: 3 }]) assert.equal(idlePhase(x), "waiting", JSON.stringify(x));
});

test("відмова відкладеного оновлення: відомий код — свій текст (з командою для `dirty` і `diverged`), решта — ОДНЕ загальне речення без коду", () => {
  assert.deepEqual([idleFailHelp("dirty", "0.2.0").key, idleFailHelp("dirty", "0.2.0").command], ["upCode_dirty", "git stash"]);
  assert.equal(idleFailHelp("diverged", "0.2.0").command, "git merge v0.2.0");
  for (const code of KNOWN_CODES) assert.equal(idleFailHelp(code, "0.2.0").key, `upCode_${code.replace(/-/g, "_")}`, code);
  for (const code of ["no-git", "restart-failed", "brand-new-code", "", null, undefined, 7, "constructor", "__proto__"]) {
    const h = idleFailHelp(code, "0.2.0");
    assert.equal(h.key, "upIdleFailed", String(code));
    assert.equal(h.command, undefined);
  }
  for (const lang of ["uk", "en"]) { setLang(lang); assert.doesNotMatch(t("upIdleFailed"), /код|code/i, lang); }
});

test("діалог не пропонує відправку, поки оновлення чекає чи застосовується: жодної дії відправки, жодного «все одно», лише дві дії оновлення", () => {
  const h = dlg();
  assert.doesNotMatch(h, /data-agm-act|data-act="send"/);
  assert.doesNotMatch(h.replace(/<[^>]*>/g, " "), /відправ|надіслат|send anyway|\bsend\b|все одно/i, "ні кнопки, ні речення «відправити все одно»");
  assert.deepEqual([...h.matchAll(/data-up-act="(\w+)"/g)].map((m) => m[1]), ["idle", "stop"]);
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "upIdleLate", "upIdleRestarting", "upIdleFailed"]) {
    const text = typeof DICT[lang][k] === "function" ? DICT[lang][k](2) : DICT[lang][k];
    assert.doesNotMatch(text, /відправ|надіслат|send anyway|\bsend\b/i, `${lang}.${k}`);
  }
});

test("крок після оновлення: без відомого `prevBoot` («новий процес» не вгадується) перезавантаження й «перезапуск не вдався» не спрацьовують", () => {
  for (const prevBoot of [null, undefined, "", 5]) {
    const ctx = { prevBoot, startedAt: 0, now: 1000 };
    assert.deepEqual(idleStep(ctx, { ok: true, boot: "x" }, null), { step: "wait" }, `reload без boot: ${String(prevBoot)}`);
    assert.deepEqual(idleStep(ctx, { ok: true, boot: prevBoot, restart_failed: true }, null), { step: "wait" }, `restart_failed без boot: ${String(prevBoot)}`);
  }
  assert.deepEqual(idleStep({ prevBoot: "a", startedAt: 0, now: 1000 }, { ok: true, boot: "b" }, null), { step: "reload" });
  assert.deepEqual(idleStep({ prevBoot: "a", startedAt: 0, now: 1000 }, { ok: true, boot: "a", restart_failed: true }, null), { step: "manual" });
});

test("дії діалогу блокуються, коли оновлення пішло далі за «чекає»: `applying`, `restarting`, `manual-restart`, `failed` + `restart-failed`; решта — ні", () => {
  for (const x of [{ state: "applying" }, { state: "restarting" }, { state: "manual-restart" }, { state: "failed", code: "restart-failed" }]) assert.equal(idleBlocksActions(x), true, JSON.stringify(x));
  for (const x of [{ state: "none" }, { state: "waiting" }, { state: "failed", code: "dirty" }, { state: "failed" }, {}, null, undefined, "applying", { state: 3 }]) assert.equal(idleBlocksActions(x), false, JSON.stringify(x));
});

test("сервер не бреше про «рестарт загублено»: відмова й ручний перезапуск мають окремі кроки, а `app.js` їх розрізняє (діалог і наглядач)", () => {
  assert.match(appJs, /out\.step === 'refused'/);
  assert.match(appJs, /out\.step === 'manual'/);
  const dialog = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  const watcher = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  for (const [name, fn] of [["діалог", dialog], ["наглядач", watcher]]) {
    assert.match(fn, /out\.step === 'refused'/, name);
    assert.match(fn, /out\.step === 'manual'/, name);
  }
});

test("проводка в app.js: діалог питає ЛЕГКЕ `runtime?busy=1`, дві дії йдуть маршрутами оновлення, свіжий boot — перед запитом, 409 не мовчить і не друкує код", () => {
  assert.match(appJs, /info\.blocked === 'busy'[^\n]*machineGet\('runtime\?busy=1'\)/);
  assert.match(appJs, /return code \? idleErrText\(code, info\.latest\) : t\('upErrNoAnswer'\)/);
  assert.match(appJs, /machinePost\(kind === 'stop' \? 'update-stop' : 'update-when-idle', \{\}\)/);
  assert.match(appJs, /if \(!prevBoot\) return t\('upErrNoAnswer'\);\n {2}let r;\n {2}try \{ r = await agmClient\.machinePost/);
  assert.match(appJs, /e\?\.status === 409 \? codeOfBody\(e\.body\)/);
});

test("проводка в app.js: тексти черги — у сховище й одразу в поле живого контролера; у сховищі лишаються лише поки йде перезавантаження", () => {
  assert.match(appJs, /if \(kind === 'stop'\)[^\n]*stashBack\(/);
  assert.match(appJs, /agmApplyBack\(agm, true\)/);
  assert.match(appJs, /agmDropBack\(agm\)/);
  assert.match(appJs, /agmApplyBack\(agm\);\n {2}return agm;/);
});

test("проводка в app.js: фоновий наглядач не перезавантажує сторінку сам — лише тост «Оновити сторінку»; кожен стан сервера має своє речення", () => {
  const fn = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /agmStale\(\)/);
  assert.doesNotMatch(fn, /location\.reload/);
  assert.match(fn, /upIdleRestarting/);
  assert.match(fn, /out\.step === 'manual'[^\n]*upRestartManual/);
  assert.match(fn, /idleErrText\(out\.code, latest\)/);
  assert.match(fn, /else agmNote\(t\('upIdleLate'\)\)/, "стеля в 30 хвилин має своє речення (оновлення ще чекає), а не мовчання");
  assert.match(fn, /finally \{ idleWatching = false; \}/, "після результату прапор знято: нове «Оновити, коли закінчать» запускає нового наглядача");
});

test("проводка в app.js: крок наглядача читає `idleUpdate` з ЛЕГКОГО `runtime?busy=1` (без проби `claude`), а не з повного `runtime`", () => {
  const fn = /async function idleProbe[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /machineGet\('runtime\?busy=1'\)\)\?\.idleUpdate/);
  assert.doesNotMatch(fn, /machineGet\('runtime'\)/);
});

test("проводка в app.js: діалог показує фазу застосування й ховає дії після ручного перезапуску", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /idleLoop\(prevBoot, 1000, RESTART_DEADLINE_MS, \(p\) => status\(t\(p === 'restarting' \? 'upIdleRestarting' : 'upApplying'\)\)\)/);
  assert.match(fn, /out\.step === 'manual'[\s\S]*?setAttribute\('hidden', ''\)/);
  assert.match(fn, /idleErrText\(out\.code, info\.latest\)/);
  assert.doesNotMatch(fn, /updateErrText/, "сире слово коду сюди не потрапляє: `updateErrText` друкує невідомий код");
});

test("проводка в app.js: речення відмови й команда — окремо: речення без команди, команда окремим елементом `.up-cmd` із кнопкою копіювання, і нова дія знімає стару команду", () => {
  const sentence = /function idleErrText[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(sentence, /command/, "команда в речення не вклеюється");
  const show = /function idleCmdShow[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(show, /class="up-cmd" data-up-fail-cmd><code>\$\{esc\(command\)\}<\/code><button type="button" data-copy="\$\{esc\(command\)\}">/);
  assert.match(show, /\[data-form-error\]'\)\?\.insertAdjacentHTML\('afterend'/);
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /idleCmdShow\(ctl, ''\);/, "нова дія знімає команду попередньої відмови");
  assert.match(fn, /if \(code\) idleCmdShow\(ctl, idleErrCmd\(code, info\.latest\)\);/, "409: команда — під рядком помилки");
  assert.match(fn, /idleCmdShow\(ctl, idleErrCmd\(out\.code, info\.latest\)\); return idleErrText\(out\.code, info\.latest\);/, "відмова наглядача: те саме");
  const watcher = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(watcher, /idleErrCmd|idleCmdShow/, "тост — лише речення: діалог, відкритий знову, покаже причину з командою");
});

test("проводка в app.js: один письменник бейджа з обох входів; опит запитів лише кличе його", () => {
  assert.match(appJs, /function paintBadge\(force = false\) \{\n {2}const kind = badgeFor\(claudeView, agmAsksTotal\);/);
  assert.equal((appJs.match(/applyBadge\(navigator,/g) || []).length, 2, "`paintBadge` і скидання в `pagehide`");
  assert.doesNotMatch(/async function pollAgentAsks[\s\S]*?\n}\n/.exec(appJs)[0], /applyBadge|badgeFor/);
});

test("проводка в app.js: застарілий токен знімає число запитів і перемальовує бейдж (Dock не лишає останнє число зупиненого опиту)", () => {
  const line = /const agmUiDead = [^\n]*\n/.exec(appJs)[0];
  assert.match(line, /agmUiStale = true;/);
  assert.match(line, /if \(agmAsksTotal\) \{ agmAsksTotal = 0; paintBadge\(\); \}/);
});

test("проводка в app.js: тост про запит ВІДКРИТОЇ задачі глушиться лише коли її картка видна: панель відкрита на «Тут» цієї задачі", () => {
  const poll = /async function pollAgentAsks[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(poll, /^async function pollAgentAsks\(\) \{\n  if \(spacesResp\?\.off \|\| !spaceNow\(\)\) return;/, "опит питає, лише коли шар просторів не вимкнено й простір відомий: перший рядок тіла");
  const first = /function agmAsksFirstPoll[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(first, /agmAsksFirst \|\| spacesResp\?\.off \|\| !spaceNow\(\)/);
  assert.match(first, /agmAsksFirst = true;\n  pollAgentAsks\(\);/, "один раз, одразу");
  assert.match(appJs, /applyBootPlace\(loc\);\n    await render\(\);\n    agmAsksFirstPoll\(\);/, "перший опит — одразу після першого render() сторінки");
  assert.match(poll, /agmCardVisible\(\) \? \{ space: sp, task: currentTaskId, chat: agm\.state\.chatId \|\| '' \} : null/);
  const vis = /function agmCardVisible[^\n]*\n/.exec(appJs)[0];
  assert.match(vis, /agentOpen/);
  assert.match(vis, /agm\.way\(\) === 'inside'/);
  assert.match(vis, /!homeOpen/);
  assert.match(vis, /agmAllowed\(\)/);
});

test("діалог при відкритті читає `idleUpdate` з легкого `runtime?busy=1`: коли оновлення пішло далі за «чекає», жодних дій (як `restartFailed`/`applying`)", () => {
  assert.match(appJs, /const idleBlocked = idleBlocksActions\(light\?\.idleUpdate\);/);
  assert.match(appJs, /const idleManual = idleBlocked && /);
  assert.match(appJs, /sections: null, restartFailed: info\.restart_failed === true \|\| idleManual, applying: idleBusy,/);
  assert.match(appJs, /const agentsMode = agentsDialog && !idleBlocked;/);
  assert.match(appJs, /info\.blocked === 'busy' \|\| agmAllowed\(\)\) \{ try \{ light = await agmClient\.machineGet\('runtime\?busy=1'\)/, "легке читання — і без голого `busy`, але лише де агентні запити дозволені");
});

test("кнопки «Оновити, коли закінчать» і «Зупинити й оновити» — submit: відправка без кліку (Enter, `requestSubmit()`) ніколи не стає «Зупинити», а старий маршрут `update-apply` для діалогу агентів не запускається", () => {
  const i = appJs.indexOf("if (clicked || agentsMode) { return agentsUpdate(clicked || 'idle', info, status, ctl); }");
  assert.ok(i > 0, "без кліку — як «Оновити, коли закінчать»");
  const j = appJs.indexOf("if (agentsDialog) return idleManual ? t('upRestartManual') : t('upApplying');", i);
  assert.ok(j > i, "діалог агентів без дій не йде в старий шлях");
  assert.ok(j < appJs.indexOf("'/api/update-apply'", i), "перевірка стоїть ПЕРЕД старим маршрутом");
  assert.match(appJs, /const agentsDialog = effectiveBlocked\(info\.blocked, agentsBusy\(light\)\) === 'agents';/);
});

test("назва задачі для тосту: лише поточний простір шукає назву (вкладки й списки), чужий простір дає порожньо", () => {
  const fn = /function agmAskTitle[\s\S]*?\n}\n/.exec(appJs)[0];
  const i = fn.indexOf("if (!mine) return '';");
  assert.ok(i > 0, "чужий простір — одразу порожньо");
  assert.ok(i < fn.indexOf("tabs.find"), "перед пошуком по вкладках");
});

test("діалог агентів сторінку сам НЕ перезавантажує: новий процес — «Оновлення встановлено» й той самий тост «Оновити сторінку», що в наглядача; текст лишається в сховищі", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(fn, /location\.reload\(/);
  assert.match(fn, /if \(out\.step === 'reload'\) \{ status\(t\('upInstalled'\)\); agmStale\(\); return undefined; \}/);
  assert.match(fn, /agmApplyBack\(agm, true\);/, "текст лишається в сховищі до перезавантаження, яке робить сама людина");
});

test("тексти черги не губляться, коли сховища нема: свій текст іде просто в поле живого контролера", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /catch \(e\) \{[^\n]*`\$\{x\.space\}\|\$\{x\.task\}` === agm\?\.key[^\n]*if \(b\?\.text\) agm\.prefill\(b\.text\);/);
});

test("вибір дії не лишається «Зупинити»: `agentsAct` скидається на вході в `onSubmit`, до будь-якого `await`", () => {
  const i = appJs.indexOf("async onSubmit(_values, ctl) {\n");
  assert.ok(i > 0);
  const body = appJs.slice(i, appJs.indexOf("if (clicked || agentsMode)", i));
  assert.match(body, /const clicked = agentsAct;\n\s*agentsAct = '';/);
  assert.match(appJs, /if \(clicked \|\| agentsMode\) \{ return agentsUpdate\(clicked \|\| 'idle', info, status, ctl\); \}/);
});
