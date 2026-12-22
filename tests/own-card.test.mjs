/* Картка «агент у вашому вікні» («Зовні», B3a Task 4, O5): чиста модель, розмітка в обох місцях і станах, проводка в app.js. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { ownCardModel, OWN_ITEMS_MAX } from "../app/outside-model.js";
import { ownCardHTML } from "../app/agent-views.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const AGENTS = [{ id: "claude", name: "Claude Code", state: "missing" }, { id: "codex", name: "Codex", state: "ok" }];
const Q = [{ key: "pin:a", source: "pin", n: 1, title: "Додати витрату", state: "working" }, { key: "pin:b", source: "pin", n: 2, title: "<b>x</b>", state: "new" }, { key: "pin:c", source: "pin", n: 3, title: "Готове", state: "done" }];

test("модель: підключено лише коли хук `ok`; будь-що інше, зокрема «ще не читали», — не підключено і з рядками агентів", () => {
  assert.equal(ownCardModel({ hook: "ok", agents: AGENTS }).state, "connected");
  for (const h of ["missing", "stale", "elsewhere", "unreadable", null, undefined, "OK", true]) {
    const m = ownCardModel({ hook: h, agents: AGENTS });
    assert.equal(m.state, "missing", String(h));
    assert.equal(m.rows.length, 2, "рядки агентів для «Підключити»");
  }
  assert.deepEqual(ownCardModel({ hook: "ok", agents: AGENTS }).rows, [], "підключено — рядків нема");
  assert.deepEqual(ownCardModel({ hook: null, agents: null }).rows, [], "агентів ще не прочитано: рядків нема, нічого не вигадуємо");
});

test("модель: назва — з рядка `claude`, інакше «Claude Code»; черга — лише нові й у роботі, мітки в один рядок, номер лише в піна", () => {
  assert.equal(ownCardModel({ hook: "ok", agents: [{ id: "claude", name: "Claude" }] }).name, "Claude");
  assert.equal(ownCardModel({ hook: "ok", agents: null }).name, "Claude Code");
  const m = ownCardModel({ hook: "ok", queue: [...Q, { key: "fe1", source: "flow", state: "new", title: "  два\n рядки " }, null, { state: "new", source: "pin", n: 0, where: "Шапка" }] });
  assert.deepEqual(m.items.map((i) => [i.label, i.n, i.working]), [["Додати витрату", 1, true], ["<b>x</b>", 2, false], ["два рядки", null, false], ["Шапка", null, false]]);
  assert.equal(ownCardModel({ hook: "ok", queue: Array.from({ length: 500 }, (_, i) => ({ key: `k${i}`, source: "pin", n: i + 1, title: "x", state: "new" })) }).items.length, OWN_ITEMS_MAX);
  assert.deepEqual([ownCardModel({ place: "panel" }).place, ownCardModel({ place: "whatever" }).place, ownCardModel({}).canIsland, ownCardModel({ canIsland: 1 }).canIsland], ["panel", "island", false, false]);
});

for (const lang of ["uk", "en"]) {
  test(`розмітка ${lang}: підключено над острівцем — крапка, один рядок, фраза з «Скопіювати», чипи без «×», кнопки «У панель» і «Згорнути»`, () => {
    setLang(lang);
    const h = ownCardHTML(ownCardModel({ hook: "ok", agents: AGENTS, queue: Q, place: "island" }));
    assert.match(h, /data-own="connected" data-place="island"/);
    assert.match(h, /agc-own__dot/);
    assert.equal((h.match(/data-prompt-copy/g) || []).length, 1);
    assert.equal((h.match(/ds-chip--item ds-chip--ro/g) || []).length, 2, "лише нові й у роботі, без «×» (read-only)");
    assert.doesNotMatch(h, /ds-chip__x|data-agm-act="remove|ds-reply|<textarea|data-agm-act="send/, "поля й відправки нема");
    assert.match(h, /data-place="panel"/);
    assert.match(h, /data-agm-act="collapse"/);
    assert.doesNotMatch(h, /<b>x<\/b>/, "назва елемента екранується");
    assert.match(h, /ds-bubble--live/, "елемент у роботі має крапку");
    assert.doesNotMatch(h, /data-th="ag"/, "підключено — рядків «Підключити» нема");
  });
  test(`розмітка ${lang}: у панелі — рядки з бейджами «в роботі / чекає» й «В острівець» тільки коли можна`, () => {
    setLang(lang);
    const on = ownCardHTML(ownCardModel({ hook: "ok", agents: AGENTS, queue: Q, place: "panel", canIsland: true }));
    assert.match(on, /<ul class="agc-own__list"/);
    assert.doesNotMatch(on, /<b>x<\/b>/, "назва в рядку панелі екранується");
    assert.equal((on.match(/agc-own__item"/g) || []).length, 2);
    assert.match(on, new RegExp(lang === "uk" ? "в роботі" : "in progress"));
    assert.match(on, new RegExp(lang === "uk" ? "чекає" : "waiting"));
    assert.match(on, /data-place="island"/);
    assert.doesNotMatch(ownCardHTML(ownCardModel({ hook: "ok", place: "panel", canIsland: false })), /data-place="island"/);
  });
  test(`розмітка ${lang}: не підключено — рядки агентів із «Підключити», БЕЗ фрази і без слів про підключення, якого нема`, () => {
    setLang(lang);
    const h = ownCardHTML(ownCardModel({ hook: "missing", agents: AGENTS, place: "island" }));
    assert.match(h, /data-own="missing"/);
    assert.match(h, /data-th="ag"/);
    assert.doesNotMatch(h, /ds-prompt|data-prompt-copy/, "фрази нема");
    assert.doesNotMatch(h, new RegExp(lang === "uk" ? "Підключено ·" : "Connected ·"));
    const none = ownCardHTML(ownCardModel({ hook: null, agents: null }));
    assert.doesNotMatch(none, /ds-prompt|data-th="ag"|Connected|Підключено/, "стан невідомий: лише «очікує підключення»");
  });
}

test("проводка: «Зовні» — це `agm.way() === 'outside'` на сторінці задачі; Флоу, Огляд, Дім і «Тут» картки не мають", () => {
  assert.match(SRC, /const outWay = \(\) => !!agm && agmAllowed\(\) && agm\.state\.loaded && agm\.way\(\) === 'outside';/);
  assert.match(fn("paintIslandTop"), /const wantOut = islandCmpOpen && !homeOpen && !cleanView && outWay\(\);/);
  assert.match(fn("paintOutCard"), /if \(!outWay\(\)\) \{/);
});
test("проводка: картка нічого не відправляє — клік веде лише в дії місця й підключення, а підключення — той самий запис, що в діалозі", () => {
  const c = SRC.slice(SRC.indexOf("outEl.addEventListener('click'"), SRC.indexOf("/* ═══ Композер над острівцем"));
  assert.match(c, /agmShellAct\(pl\.dataset\.agmAct, \{ place: pl\.dataset\.place \}\)/);
  assert.match(c, /post\('\/api\/agents-md', \{ space: sid, agent: id, connect: b\.dataset\.connect === '1' \}\)/);
  assert.match(c, /adoptHookState\(sid, data\)/);
  assert.doesNotMatch(c, /agm\.act\('send|sendNow|\/api\/agent-chat|\/api\/agent-turn/, "жодної відправки");
  assert.match(c, /frAgentFailed/, "збій запису — тост, не тиша");
});
test("проводка: копіювання фрази — зі шару ДС (`attachPrompt`): без діалогів браузера", () => {
  assert.match(fn("paintOutCard"), /outPrompt = attachPrompt\(block\)/);
  assert.doesNotMatch(SRC.slice(SRC.indexOf("function paintOutCard"), SRC.indexOf("outEl.addEventListener('click'")), /\bprompt\(|alert\(|window\.prompt/);
});
test("проводка: «В острівець» у панелі пропонується і для «Зовні» (картка теж може стояти над острівцем)", () => {
  assert.match(SRC, /const agmOffersIsland = \(\) => \(!!agm && agmAllowed\(\) && agm\.canCompose\(\)\) \|\| outWay\(\);/);
});

/* Хук перечитується щоразу, коли картка відкривається; до відповіді лишається останній відомий стан; збій чи застаріла відповідь нічого не міняють. */
test("хук: `refreshHookState` бере свіжий стан, не блимає «не підключено» і не слухає застарілу чи чужу відповідь", async () => {
  const body = fn("refreshHookState");
  const make = new Function("deps", `const { spaceNow, api, adoptHookState } = deps; let hookReread = 0;\n${body}\nreturn refreshHookState;`);
  const log = [];
  let space = { id: "s1" }, resolve, reject;
  const refresh = make({ spaceNow: () => space, api: () => new Promise((a, b) => { resolve = a; reject = b; }), adoptHookState: (sid, r) => log.push([sid, r.hook.state]) });
  refresh(); resolve({ hook: { state: "ok" } }); await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(log, [["s1", "ok"]]);
  refresh(); reject(new Error("net")); await Promise.resolve(); await Promise.resolve();
  assert.equal(log.length, 1, "збій: останній відомий стан лишається");
  refresh(); const first = resolve; refresh(); first({ hook: { state: "missing" } }); await Promise.resolve(); await Promise.resolve();
  assert.equal(log.length, 1, "стара відповідь, яку обігнала нова, відкидається");
  resolve({ hook: { state: "stale" } }); await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(log.at(-1), ["s1", "stale"]);
  refresh(); space = { id: "s2" }; resolve({ hook: { state: "ok" } }); await Promise.resolve(); await Promise.resolve();
  assert.equal(log.length, 2, "простір змінився: відповідь чужого простору не береться");
  space = null; refresh(); assert.equal(log.length, 2, "без простору — нічого");
});
test("хук: картка перечитує його при відкритті (перехід «закрито → відкрито»), а не на кожне малювання", () => {
  const p = fn("paintOutCard");
  assert.match(p, /if \(!outShown\) \{ outShown = true; refreshHookState\(\); \}/);
  assert.match(p, /if \(!at\) \{ outShown = false; outFocusSel = null; return; \}/, "R2-4: закрита картка забуває невиконане прохання про фокус");
  assert.doesNotMatch(p, /outFocusSel = 'button'/, "R2-5: фокус із малювання не просимо");
  assert.match(p, /outShown = false; outFocusSel = null;\n    return;/);
});
test("фокус: відкриття — на першу кнопку; перемальовка тримає той самий елемент за ключем `data-`; переїзд — на кнопку місця; після секції острівця фокус просять ще раз", () => {
  assert.match(fn("paintOutCard"), /const keep = outFocusKey\(\);/);
  assert.match(fn("paintOutCard"), /if \(keep && !outFocusSel\) outEl\.querySelector\(keep\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.match(fn("paintOutCard"), /outFocusNow\(\);/);
  assert.match(SRC, /outMove = true; try \{ agmShellAct\(pl\.dataset\.agmAct, \{ place: pl\.dataset\.place \}\); \} finally \{ outMove = false; \}/);
  const p = fn("paintIslandAgent");
  assert.ok(p.indexOf("paintIslandTop();") < p.lastIndexOf("outFocusNow();"), "фокус просять після `setIslandTop`, коли вузол уже в секції");
  const k = SRC.slice(SRC.indexOf("const outFocusKey = () =>"), SRC.indexOf("function outFocusNow"));
  assert.ok(k.length > 50);
  for (const key of ["[data-prompt-copy]", "data-agm-act", "[data-v=\"agent\"][data-agent="]) assert.ok(k.includes(key), key);
});
test("вузол картки й її стан оголошено ДО першого малювання острівця (TDZ): поруч із `hookSt`", () => {
  assert.ok(SRC.indexOf("const outEl = document.createElement('div');") < SRC.indexOf("function ensureHookState()"));
  assert.ok(SRC.indexOf("let outHtml = ''") < SRC.indexOf("function paintOutCard()"));
});

test("зелена крапка «у роботі» — лише в елемента з номером піна; правка флоу в роботі в чипах без крапки (правило), у панелі — з бейджем «в роботі»", () => {
  setLang("uk");
  const q = [{ key: "fe1", source: "flow", state: "working", title: "Кнопка" }, { key: "pin:a", source: "pin", n: 1, title: "Пін", state: "working" }];
  const chips = ownCardHTML(ownCardModel({ hook: "ok", queue: q, place: "island" }));
  assert.equal((chips.match(/ds-bubble--live/g) || []).length, 1, "крапка лише в піна");
  assert.equal((chips.match(/ds-chip--item/g) || []).length, 2);
  const rows = ownCardHTML(ownCardModel({ hook: "ok", queue: q, place: "panel" }));
  assert.equal((rows.match(/>в роботі</g) || []).length, 2, "рядки панелі кажуть словом (крапка — друга мова поруч зі словом)");
});

test("R2-5: фокус просять лише ті, хто ВІДКРИВ картку (`openAgent`, `openIslandComposer`); переїзд просить кнопку місця; малювання й зміна способу — ні", () => {
  const want = /if \(outWay\(\)\) outFocusSel = outMove \? '\[data-agm-act="place"\]' : 'button';/;
  assert.match(fn("openAgent"), /const wasOpen = agentOpen;/, "R3-3: фокус просить лише виклик, що відкрив панель");
  assert.match(fn("openAgent"), /if \(!wasOpen && outWay\(\)\) outFocusSel = outMove \? '\[data-agm-act="place"\]' : 'button';/);
  assert.ok(fn("openAgent").indexOf("const wasOpen = agentOpen;") < fn("openAgent").indexOf("agentOpen = true;"), "`wasOpen` читається ДО того, як панель позначено відкритою");
  assert.match(fn("openIslandComposer"), want);
  const all = [...SRC.matchAll(/outFocusSel = (?!null)[^;]*;/g)].map((m) => m[0]);
  assert.equal(all.length, 2, `лише два місця виставляють прохання: ${all.join(" | ")}`);
  for (const name of ["paintOutCard", "paintIslandAgent", "agmSyncCap", "agmPlaceComposer"]) assert.doesNotMatch(fn(name), /outFocusSel = (?!null)/, name);
  assert.ok(fn("openAgent").indexOf("islandCmpOpen = false") < fn("openAgent").indexOf("outFocusSel ="), "прохання ставиться після проміжного малювання, яке закриту картку очищає");
});
test("R2-6: відповідь дії «Підключити» скасовує читання, що ще летить: порядок GET-початок → POST-ок → GET-«не підключено» не перепише «Підключено»", async () => {
  const adopt = fn("adoptHookState");
  assert.match(adopt, /hookReread \+= 1;/);
  const refreshBody = fn("refreshHookState");
  const adoptBody = adopt.replace(/paintIslandAgent\(\);/, "");
  const make = new Function("deps", `const { spaceNow, api, hookSt } = deps; let hookReread = 0;\n${adoptBody}\n${refreshBody}\nreturn { refreshHookState, adoptHookState };`);
  const hookSt = { sid: null, state: null, agents: null };
  let resolve;
  const m = make({ spaceNow: () => ({ id: "s1" }), api: () => new Promise((a) => { resolve = a; }), hookSt });
  m.refreshHookState();                                        // GET летить
  m.adoptHookState("s1", { hook: { state: "ok" }, agents: [] }); // POST «Підключити» відповів
  resolve({ hook: { state: "missing" } });                      // пізній GET
  await Promise.resolve(); await Promise.resolve();
  assert.equal(hookSt.state, "ok", "«Підключено» не переписано");
});
