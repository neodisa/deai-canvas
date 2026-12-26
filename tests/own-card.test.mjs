/* Картка «агент у вашому вікні» («Зовні», B3a Task 4, O5): чиста модель, розмітка в обох місцях і станах, проводка в app.js. */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setLang } from "../app/i18n.js";
import { ownCardModel, OWN_ITEMS_MAX } from "../app/outside-model.js";
import { ownCardHTML } from "../app/agent-views.js";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const AGENTS = [{ id: "claude", name: "Claude Code", state: "missing" }, { id: "codex", name: "Codex", state: "ok" }];
/* Відповіді справжнього `agent_clients.agents` + `claude_hook.status` на теках кожного стану (домівка тимчасова). */
const REAL = `
import json, os, subprocess, sys, tempfile
sys.path.insert(0, sys.argv[1])
import agent_clients, claude_hook
home, out = os.environ['HOME'], {}
c = agent_clients.ctx(1, os.path.dirname(sys.argv[1]), 'studio')
def answer(name, found, connect=(), after=None, inside=None):
    for d in ('.claude', '.codex'):
        p = os.path.join(home, d)
        if d in found: os.makedirs(p, exist_ok=True)
        elif os.path.isdir(p): os.rmdir(p)
    folder = tempfile.mkdtemp(dir=inside or home)
    for a in connect: agent_clients.connect(folder, a, c)
    if after: after(folder)
    out[name] = {'hook': claude_hook.status(folder, 1)['state'], 'agents': [{k: r[k] for k in ('id', 'name', 'state')} for r in agent_clients.agents(folder, c)]}
def track(folder):
    subprocess.run(['git', 'init', '-q', folder], check=True)
    subprocess.run(['git', '-C', folder, 'add', '-f', '.codex/hooks.json'], check=True)
def write(rel, text):
    def go(folder):
        with open(os.path.join(folder, rel), 'w') as f: f.write(text)
    return go
other = agent_clients.ctx(2, tempfile.mkdtemp(dir=home), 'studio')   # інша установка й порт
def moved(folder): agent_clients.connect(folder, 'codex', other)
answer('codex', ['.codex'], ['codex'])
answer('shared', ['.codex'], ['codex'], track)
answer('both', ['.claude', '.codex'], ['claude', 'codex'])
answer('stale', ['.codex'], [], moved)
answer('unreadable', ['.codex'], ['codex'], write('.codex/hooks.json', '{'))
repo = tempfile.mkdtemp(dir=home)
subprocess.run(['git', 'init', '-q', repo], check=True)
answer('elsewhere', ['.claude'], inside=repo)
print(json.dumps(out))
`;
const Q = [{ key: "pin:a", source: "pin", n: 1, title: "Додати витрату", state: "working" }, { key: "pin:b", source: "pin", n: 2, title: "<b>x</b>", state: "new" }, { key: "pin:c", source: "pin", n: 3, title: "Готове", state: "done" }];

const OFF = AGENTS.map((a) => ({ ...a, state: "missing" }));
test("модель: без підключених рядків підключено лише коли хук `ok`; будь-що інше, зокрема «ще не читали», — не підключено і з рядками агентів", () => {
  assert.equal(ownCardModel({ hook: "ok", agents: OFF }).state, "connected");
  for (const h of ["missing", "stale", "elsewhere", "unreadable", null, undefined, "OK", true]) {
    const m = ownCardModel({ hook: h, agents: OFF });
    assert.equal(m.state, "missing", String(h));
    assert.equal(m.rows.length, 2, "рядки агентів для «Підключити»");
  }
  assert.deepEqual(ownCardModel({ hook: "ok", agents: AGENTS }).rows, [], "підключено — рядків нема");
  assert.deepEqual(ownCardModel({ hook: null, agents: null }).rows, [], "агентів ще не прочитано: рядків нема, нічого не вигадуємо");
});

test("модель: назви — усіх підключених, у порядку рядків; хук `ok` без рядка `claude` — «Claude Code»; пачка «Тут» на картку не йде", () => {
  assert.equal(ownCardModel({ hook: "ok", agents: AGENTS }).name, "Claude Code, Codex", "хук каже за Claude, хоч його рядок не `ok`");
  assert.equal(ownCardModel({ hook: "ok", agents: [{ id: "codex", name: "Codex", state: "shared" }] }).name, "Claude Code, Codex");
  assert.equal(ownCardModel({ hook: "missing", agents: AGENTS }).name, "Codex");
  const q = [{ key: "a", source: "pin", n: 1, title: "в пачці", state: "new", inBatch: true }, { key: "b", source: "pin", n: 2, title: "чекає", state: "new", inBatch: false }];
  assert.deepEqual(ownCardModel({ queue: q }).items.map((i) => i.key), ["b"]);
});
test("справжні відповіді `agent_clients.agents`: лише Codex, Codex `shared`, Claude і Codex — підключено; `stale`, `elsewhere`, `unreadable` — ні", () => {
  const run = spawnSync("python3", ["-B", "-c", REAL, fileURLToPath(new URL("../app", import.meta.url))], { encoding: "utf8", env: { ...process.env, HOME: mkdtempSync(path.join(tmpdir(), "own-card-")), CODEX_HOME: "", CLAUDE_CONFIG_DIR: "" } });
  assert.equal(run.status, 0, run.stderr);
  const real = JSON.parse(run.stdout);
  const got = Object.fromEntries(Object.entries(real).map(([k, v]) => { const m = ownCardModel({ hook: v.hook, agents: v.agents }); return [k, [m.state, m.state === "connected" ? m.name : ""]]; }));
  assert.deepEqual(Object.fromEntries(Object.entries(real).map(([k, v]) => [k, v.agents.map((a) => `${a.id}:${a.state}`).join(" ")])),
    { codex: "codex:ok", shared: "codex:shared", both: "claude:ok codex:ok", stale: "codex:stale", unreadable: "codex:unreadable", elsewhere: "claude:elsewhere" });
  assert.deepEqual(got, { codex: ["connected", "Codex"], shared: ["connected", "Codex"], both: ["connected", "Claude Code, Codex"], stale: ["missing", ""], unreadable: ["missing", ""], elsewhere: ["missing", ""] });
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
    const h = ownCardHTML(ownCardModel({ hook: "missing", agents: OFF, place: "island" }));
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
  assert.match(p, /if \(!at\) \{ outShown = false; outFocusDrop\(\); return; \}/, "R2-4: закрита картка забуває невиконане прохання про фокус");
  assert.doesNotMatch(p, /outFocusSel = 'button'/, "R2-5: фокус із малювання не просимо");
  assert.match(p, /outShown = false; outFocusDrop\(\);\n    return;/);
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
/* Перше читання простору (`ensureHookState`) іде при завантаженні сторінки. Коли його відповідь спізнюється за свіжішу (картку вже відкрили чи
   натиснули «Підключити»), вона не сміє повернути старий перелік: рядок «Підключити» зникав із відкритої картки сам. */
function firstRead() {
  const body = (name) => fn(name);
  const calls = [], painted = [];
  const hookSt = { ...new Function(`return ${/const hookSt = (\{[^}]*\});/.exec(SRC)[1]};`)() };
  let space = "s1";
  const m = new Function("deps", `const { spaceNow, api, hookSt, paintIslandAgent, offersTick } = deps; const HOOK_RETRY_MS = 30000; let hookReread = 0;
    ${body("ensureHookState")}\n${body("adoptHookState")}\n${body("refreshHookState")}\nreturn { ensureHookState, adoptHookState, refreshHookState };`)({
    spaceNow: () => ({ id: space }), hookSt, paintIslandAgent: () => painted.push("island"), offersTick: () => painted.push("offers"),
    api: () => new Promise((ok, bad) => calls.push({ ok, bad })),
  });
  const settle = async () => { for (let i = 0; i < 4; i += 1) await Promise.resolve(); };
  return { ...m, calls, painted, hookSt, settle, go: (id) => { space = id; } };
}
const FOUND = { hook: { state: "missing" }, agents: AGENTS }, NONE = { hook: { state: "missing" }, agents: [] };
test("перше читання: пізня відповідь не затирає свіжішу (картку вже відкрили), а пропозиції все одно прокидаються", async () => {
  const h = firstRead();
  h.ensureHookState(); h.refreshHookState();
  h.calls[1].ok(FOUND); await h.settle();
  h.calls[0].ok(NONE); await h.settle();
  assert.deepEqual(h.hookSt.agents, AGENTS, "рядки агентів лишаються");
  assert.equal(h.painted.at(-1), "offers", "пропозиція «Підключити» чекає саме на перше читання");
});
test("перше читання: пізній збій після свіжої відповіді не скидає стан і не просить читати знову", async () => {
  const h = firstRead();
  h.ensureHookState(); h.refreshHookState();
  h.calls[1].ok(FOUND); await h.settle();
  h.calls[0].bad(new Error("net")); await h.settle();
  assert.deepEqual([h.hookSt.sid, h.hookSt.agents, h.hookSt.retryAt], ["s1", AGENTS, 0]);
  h.ensureHookState();
  assert.equal(h.calls.length, 2, "нового читання нема");
});
test("перше читання: без свіжішої відповіді його беруть — і коли друге ще летить, і коли воно не вдалося", async () => {
  const h = firstRead();
  h.ensureHookState(); h.refreshHookState();
  h.calls[1].bad(new Error("net")); await h.settle();
  h.calls[0].ok(FOUND); await h.settle();
  assert.deepEqual([h.hookSt.state, h.hookSt.agents], ["missing", AGENTS]);
  const g = firstRead();
  g.ensureHookState(); g.calls[0].bad(new Error("net")); await g.settle();
  assert.equal(g.hookSt.sid, null, "збій єдиного читання: повтор після паузи");
  assert.ok(g.hookSt.retryAt > 0);
});
test("перше читання: простір 1 → 2 → 1: відповідь першого заходу не затирає другого", async () => {
  const h = firstRead();
  h.ensureHookState(); h.go("s2"); h.ensureHookState(); h.go("s1"); h.ensureHookState();
  h.calls[2].ok(FOUND); await h.settle();
  h.calls[0].ok(NONE); await h.settle();
  assert.deepEqual(h.hookSt.agents, AGENTS);
});

/* ── Обробник «Підключити» й малювання картки: поведінка на справжньому коді `app.js` ── */
const HANDLER = SRC.slice(SRC.indexOf("outEl.addEventListener('click'"), SRC.indexOf("/* ═══ Композер над острівцем"));
function connectHarness() {
  const nodes = {}, docOn = {}, log = [];
  const node = (sel) => (nodes[sel] ??= { sel, focus() { doc.activeElement = this; log.push(`focus:${sel}`); } });
  const row = { dataset: { agent: "codex", button: "connect", connect: "1" } };
  const rowSel = '[data-v="agent"][data-agent="codex"]';
  let onClick, resolve, reject, space = { id: "s1" }, rows = [rowSel, "[data-agm-act]"];
  const inCard = new Set([row]);
  const outEl = { addEventListener: (t, f) => { onClick = f; }, contains: (x) => inCard.has(x) || Object.values(nodes).includes(x), querySelector: (s) => (rows.includes(s) ? node(s) : null) };
  const doc = { activeElement: row, addEventListener: (t, f) => (docOn[t] ??= new Set()).add(f), removeEventListener: (t, f) => docOn[t]?.delete(f) };
  const busy = new Function("outEl", "document", "post", "spaceNow", "hookSt", "adoptHookState", "toast", "t", "agentToastKey", "paintOutCard", "agmShellAct", "CSS",
    `let outBusy = false, outMove = false;\n${HANDLER}\nreturn () => outBusy;`)(
    outEl, doc, (url, body) => { log.push(`post:${body.space}`); return new Promise((a, b) => { resolve = a; reject = b; }); }, () => space, { agents: [] },
    (sid) => log.push(`adopt:${sid}`), (x) => log.push(`toast:${x}`), (k) => k, () => "ok", () => {}, () => {}, { escape: (s) => s });
  const click = () => onClick({ target: { closest: (s) => (s.startsWith('[data-th="ag"]') ? row : null) } });
  return { click, busy, log, doc, docOn, set space(v) { space = v; }, set rows(v) { rows = v; }, reply: (v) => resolve(v), fail: () => reject(new Error("net")), elsewhere: () => { const o = {}; doc.activeElement = o; for (const f of docOn.focusin ?? []) f({ target: o }); } };
}
test("«Підключити»: другий клік під час запиту нічого не робить; відповідь для іншого простору не береться; «зайнято» знімається й після збою", async () => {
  let h = connectHarness();
  const p = h.click(); await h.click();
  assert.equal(h.log.filter((x) => x.startsWith("post:")).length, 1);
  h.space = { id: "s2" }; h.reply({ agents: [] }); await p;
  assert.ok(!h.log.some((x) => x.startsWith("adopt:")), "чужий простір");
  h = connectHarness();
  const q = h.click(); h.fail(); await q;
  assert.equal(h.busy(), false);
  assert.ok(h.log.includes("toast:frAgentFailed"));
  assert.deepEqual([h.docOn.focusin.size, h.docOn.pointerdown.size], [0, 0], "слухачі зняті");
});
test("«Підключити»: фокус — на ту саму кнопку, без неї на «Скопіювати», далі на кнопку місця; пішов із картки — не повертаємо", async () => {
  for (const [rows, want] of [[['[data-v="agent"][data-agent="codex"]', "[data-prompt-copy]"], '[data-v="agent"][data-agent="codex"]'], [["[data-agm-act]", "[data-prompt-copy]"], "[data-prompt-copy]"], [["[data-agm-act]"], "[data-agm-act]"]]) {
    const h = connectHarness(); h.rows = rows;
    const p = h.click(); h.doc.activeElement = null; h.reply({ agents: [] }); await p;
    assert.deepEqual(h.log.filter((x) => x.startsWith("focus:")), [`focus:${want}`]);
  }
  const h = connectHarness();
  const p = h.click(); h.elsewhere(); h.reply({ agents: [] }); await p;
  assert.ok(!h.log.some((x) => x.startsWith("focus:")));
});
test("малювання картки: попередній слухач «Скопіювати» знімається, а зі зміною способу вузол порожніє", () => {
  const log = [];
  const outEl = { innerHTML: "", isConnected: false, parentNode: null, contains: () => false, querySelector: (s) => (s === ".ds-prompt" ? {} : null), replaceChildren() { this.innerHTML = ""; log.push("empty"); }, remove() {} };
  let way = true, hook = "ok", n = 0;
  const paint = new Function("deps", `const { outEl, agentEl, outWay, agentAt, ownCardHTML, ownCardModel, hookSt, agentModel, agm, agmIslandCards, attachPrompt, outFocusKey, outFocusNow, outFocusDrop, refreshHookState, document } = deps;
    let outHtml = "", outPrompt = null, outShown = false, outFocusSel = null, outBusy = false;\n${fn("paintOutCard")}\nreturn paintOutCard;`)({
    outEl, agentEl: { append() {} }, outWay: () => way, agentAt: () => "island", ownCardHTML: () => `<i>${hook}</i>`, ownCardModel: () => ({}), hookSt: {}, agentModel: () => ({ sections: { queue: [] } }), agm: { batch: () => ({ listener: "nobody" }), cards: () => null }, agmIslandCards: () => null,
    attachPrompt: () => { const id = ++n; return { destroy: () => log.push(`destroy:${id}`) }; }, outFocusKey: () => null, outFocusNow() {}, outFocusDrop() {}, refreshHookState() {}, document: {} });
  paint(); hook = "x"; paint();
  assert.deepEqual(log, ["destroy:1"]);
  way = false; paint();
  assert.deepEqual(log, ["destroy:1", "destroy:2", "empty"]);
  way = true; paint();
  assert.equal(outEl.innerHTML, "<i>x</i>", "після повернення способу картка малюється знову");
});

test("M1: пакет тюнера на картку не йде", () => {
  const q = [{ key: "tuner:pkg", source: "tuner", state: "new", title: "Правки тюнера" }, { key: "pin:a", source: "pin", n: 1, state: "new", title: "Пін" }];
  assert.deepEqual(ownCardModel({ queue: q }).items.map((i) => i.key), ["pin:a"]);
});

/* ── Прохання про фокус картки живе, поки `focus()` не взяв: справжні `outFocus*` з `app.js`, кадри вручну ── */
function focusHarness({ takesOn = 1, visible = true } = {}) {
  const block = SRC.slice(SRC.indexOf("function outFocusDrop"), SRC.indexOf("function paintOutCard"));
  const on = {}, frames = new Map();
  let n = 0, asked = 0, id = 0;
  const doc = { activeElement: null, addEventListener: (t, f) => (on[t] ??= new Set()).add(f), removeEventListener: (t, f) => on[t]?.delete(f) };
  const button = { focus() { asked += 1; n += 1; if (n >= takesOn) { doc.activeElement = button; for (const f of on.focusin ?? []) f({ target: button }); } } };
  const outEl = { isConnected: true, offsetParent: {}, getClientRects: () => [], querySelector: () => (visible ? button : null) };
  const h = new Function("outEl", "document", "requestAnimationFrame", "cancelAnimationFrame",
    `let outFocusSel = null, outFocusWait = null;\n${block}\nreturn { want: (s) => { outFocusSel = s; outFocusNow(); }, now: outFocusNow, sel: () => outFocusSel };`)(
    outEl, doc, (f) => { frames.set(++id, f); return id; }, (x) => frames.delete(x));
  const frame = () => { const run = [...frames]; frames.clear(); for (const [, f] of run) f(); return run.length; };
  const fire = (t) => { for (const f of [...(on[t] ?? [])]) f({ target: {} }); };
  return { ...h, frame, fire, doc, button, on, frames, asked: () => asked };
}
const listeners = (h) => (h.on.focusin?.size ?? 0) + (h.on.pointerdown?.size ?? 0);
test("фокус картки: `focus()` взяв лише з третьої спроби — прохання дожило; зайвих кадрів і слухачів не лишилось", () => {
  const h = focusHarness({ takesOn: 3 });
  h.want("button");
  h.now();   // друге малювання в тому ж кадрі нового кадру не замовляє
  assert.equal(h.frames.size, 1);
  h.frame(); h.frame();
  assert.equal(h.doc.activeElement, h.button);
  assert.deepEqual([h.sel(), listeners(h), h.frames.size], [null, 0, 0]);
  const q = focusHarness(); q.want("button");
  assert.deepEqual([q.sel(), listeners(q), q.frames.size], [null, 0, 0], "взяв одразу — нічого не висить");
});
test("фокус картки: людина взяла фокус чи натиснула деінде — досить одразу; не бере — щонайбільше десять кадрів", () => {
  for (const type of ["focusin", "pointerdown"]) {
    const h = focusHarness({ takesOn: 99 });
    h.want("button"); h.fire(type);
    assert.deepEqual([h.sel(), listeners(h), h.frames.size], [null, 0, 0], type);
    h.now(); h.frame();
    assert.equal(h.asked(), 1, `${type}: більше не чіпаємо`);
  }
  const h = focusHarness({ takesOn: 99 });
  h.want("button");
  let ran = 0;
  while (h.frame()) ran += 1;
  assert.deepEqual([ran, h.asked(), h.sel(), listeners(h)], [10, 11, null, 0]);
});

test("«Зовні» з картками: острівець називає лише віддані агентові (взята — «в роботі»), панель переліку не повторює; правки флоу лишаються", () => {
  const queue = [{ key: "pin:a", source: "pin", n: 1, title: "A", state: "new" }, { key: "pin:b", source: "pin", n: 2, title: "B", state: "new" },
    { key: "pin:c", source: "pin", n: 3, title: "C", state: "new" }, { key: "fe1", source: "flow", title: "F", state: "new" }];
  const cards = { groups: [{ id: "work", rows: [{ item: { key: "pin:a" }, state: "taken" }, { item: { key: "pin:b" }, state: "queued" }] }, { id: "open", rows: [{ item: { key: "pin:c" }, state: "open" }] }] };
  const island = ownCardModel({ queue, cards });
  assert.deepEqual(island.items.map((i) => [i.key, i.working]), [["pin:a", true], ["pin:b", false], ["fe1", false]]);
  assert.deepEqual(ownCardModel({ queue, cards, place: "panel" }).items, []);
});

test("слухач: чекає — «Стежить за канвасом», зайнятий — «Підключено»; імʼя лише з відповіді сервера, ніколи з налаштованих клієнтів; обидва без фрази й рядків", () => {
  const html = (o) => ownCardHTML(ownCardModel(o));
  const off = [{ id: "codex", name: "Codex", state: "off" }];
  setLang("uk");
  const listening = html({ listener: "listening", hook: "ok" });
  assert.match(listening, />Стежить за канвасом</);
  assert.match(html({ listener: { state: "listening", who: "Codex" }, hook: "ok" }), />Стежить за канвасом · Codex</);
  assert.match(html({ listener: { state: "busy", who: null }, hook: "ok" }), />Підключено</);
  assert.match(html({ listener: { state: "nobody", who: null }, hook: "ok" }), />Підключено · Claude Code</);   // ніхто не слухає: це про налаштування, а не про слухача
  assert.doesNotMatch(listening, /data-own="prompt"|agc-own__line/);
  const busy = html({ listener: "busy", agents: off });
  assert.match(busy, />Підключено</);
  assert.doesNotMatch(busy, /data-own="prompt"|agc-own__rows/);
  assert.equal(ownCardModel({ listener: "busy", agents: off }).state, "connected");
  assert.match(html({ listener: "nobody", hook: "ok" }), /data-own="prompt"/);
  assert.match(html({ listener: "nobody", agents: off }), /data-own="missing"/);
});
