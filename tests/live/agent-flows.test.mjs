/**
 * Режим агента «Тут» (A4): наскрізні сценарії спеки A9 проти ПІДРОБНОГО `claude` з A1: жодного справжнього `claude` чи мережі. Кожен тест піднімає свою ізольовану машину (`boot` з `_agent-kit.mjs`: тимчасові `HOME` і `DEAI_HOME`,
 * заглушка `claude` перша в `PATH`, порти 42000+; ні 8765, ні 4317, ні справжній `~/.deai`). Стан середовища «`claude` не знайдено» дає шов `DEAI_AGENT_RUNTIME_FAKE` (без проби `claude`). `guardRealDeai()` стоїть ОСТАННІМ у файлі.
 *   1 пачка → відправка → результати → пін закрито на макеті (агент закриває його через MCP, поки хід іде)      12 видалення задачі з ходом, що йде: нащадків підробного `claude` не лишається
 *   2 «Зупинити»: хід скасовано, у чаті «Зупинено»                                                              13 оновлення стоїть на агентах: число задач, дві дії, «Оновити, коли закінчать», відмова з текстом
 *   3 збій процесу: картка «Перезапустити», після неї картки нема                                               14 те саме, новий процес: без самоперезавантаження, тост «Оновити сторінку»
 *   4 `claude` не знайдено: «Тут» обирається, картка замість чату, відправка відмовлена, процес не стартує         15 «Зупинити й оновити» відмовлено: текст коду в діалозі, текст черги в полі й зник зі сховища
 *   5 черга: три задачі працюють, четвертий хід чекає й стартує сам                                              16 «Зупинити й оновити», новий процес: текст у полі одразу й після перезавантаження
 *   6 справжній запит у задачі без вкладки: тост з назвою й «Відкрити», без повтору, бейдж, та сама картка       17 охоронці: без boot запиту нема; справжні маршрути відмовляють і нічого не зупиняють
 *   7 запити (підміна): один тост на кілька, спізніла відповідь бейдж не скидає, закритий тост не вертається     18 налаштування: читання при вході й кліку, порядок відповідей, без зайвих перемальовок
 *   8 приховане вікно: бейдж є, тоста нема; чужий простір — без дії                                              19 піни пачки: `inBatch` для зовнішнього агента, три рядки стану їх не лічать
 *   9 застарілий токен зупиняє опит запитів                                                                     20 налаштування: читання не вдалось; вхід не виконано — команда й «Скопіювати команду»
 *  10 агент у вікні дизайнера (удар MCP) → попередження біля кнопки відправки                                   21 наглядач оновлення: ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити
 *  11 «Зовні» під час ходу: хід живий, «Тут» повертає працюючий чат                                             22 стани сервера: `restarting`, невідомий код відмови (без коду в тексті), `restart-failed`
 *  23 «Зупинити» і відразу нова відправка: старий `claude` пішов, новий — з `--resume` тієї ж сесії, кожна відправка один раз
 *  24 два вікна одного канваса: картка в обох, відповідь в одному закриває її в другому, один потік на вікно, одна відправка
 *  25 другий чат у задачі, де йде хід: стає в чергу з назвою першого чату й стартує сам, коли перший зупинено
 * Ходи, що мусять тривати до команди тесту, тримає дія `hold` сценарію `hold_release` (файл `<журнал>.release`), а не годинник. Оновлення в тестах 13–16, 21 і 22 ніколи не застосовується: сервер ізольований, а `apply` без шва `DEAI_UPDATE_TEST_APPLY` відмовляє; відповіді `GET /api/update`, легкого `GET runtime?busy=1` і POST-маршрутів оновлення підміняє `page.route`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { LOGIN_CMD } from "../../app/agent-views.js";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { addToChat, toChat, COUNTER, FAKE, P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

const RESULTS_PORT_BASE = 42000;
const STOP_PORT_BASE = 42100;
const CRASH_PORT_BASE = 42200;
const MISSING_PORT_BASE = 42300;
const SLOTS_PORT_BASE = 42400;
const ASKS_PORT_BASE = 42500;
const EXTERNAL_PORT_BASE = 42600;
const MIDWAY_PORT_BASE = 42700;
const DELETE_PORT_BASE = 42800;
const IDLE_PORT_BASE = 42900;
const UPDSTOP_PORT_BASE = 43000;
const SETTINGS_PORT_BASE = 43100;

const UK = DICT.uk;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
const boot = (...a) => bootKit(browser, ...a);

const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
/** Виклик інструмента справжнього `bin/deai-mcp.py` (stdio) — так агент закриває пін чи подає удар. Порт канваса задано ЯВНО (порт цього сервера): без нього при зникненні `canvas.json` інструмент
 *  пішов би на 8765, у справжній канвас розробника. */
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.id === 2).result;
}
const tokenOf = () => document.querySelector('meta[name="deai-ui"]')?.content ?? "";
/** Піни задачі, як їх тримає сервер (`GET local-comments`): стан на макеті. */
const pinsOf = async (page, task = "t1") => page.evaluate(async ([t, tokenSrc]) => {
  const j = await (await fetch(`/t/${t}/api/local-comments`, { headers: { "X-Deai-UI": new Function(`return (${tokenSrc})()`)() } })).json();
  return Array.isArray(j) ? j : j.comments ?? [];
}, [task, tokenOf.toString()]);
/** Запит маршруту агента ЗІ СТОРІНКИ (токен UI з мети оболонки): так само, як це робить сама панель. → `{status, body}`. */
const apiRaw = (page, task, method, route, body) => page.evaluate(async ([t, m, r, b, tokenSrc]) => {
  const res = await fetch(t ? `/t/${t}/api/agent/${r}` : `/api/agent/${r}`, { method: m, headers: { "X-Deai-UI": new Function(`return (${tokenSrc})()`)(), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { status: res.status, body: await res.json() };
}, [task, method, route, body ?? null, tokenOf.toString()]);
const api = async (page, task, method, route, body) => (await apiRaw(page, task, method, route, body)).body;
/** Нащадки підробного `claude` цього сервера: за батьківським pid (не за шаблоном імені: чужих процесів не зачіпаємо). */
const kids = (server) => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
  .filter((l) => l.includes("fake_claude.py") && l.trim().split(/\s+/)[1] === String(server.child.pid));
const typeAndSend = async (page, text) => { await field(page).fill(text); await send(page).click(); };
const working = (page) => page.locator(`${P} .agc-work`);
const toastText = (page) => page.locator(".ds-toast .ds-toast__text");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Pid-и нащадків підробного `claude` цього сервера (рядки `kids`). */
const pidsOf = (server) => kids(server).filter((l) => !l.includes("--no-session-persistence")).map((l) => l.trim().split(/\s+/)[0]);
/** Підробний `claude` із відомим журналом: `cmd` — значення `DEAI_AGENT_CLAUDE_CMD` (його дають `boot` з `scenario` `null` і `env`), `rows(kind)` — рядки журналу підробного (`argv` кожного запуску, `user`, `pid`),
 *  `release()` створює файл `<журнал>.release`, якого чекає дія `hold` сценарію `hold_release`. */
function fakeWithLog(scenario) {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  const rows = (kind) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.kind === kind) : []);
  return { cmd, log, rows, release: () => writeFileSync(`${log}.release`, "") };
}
/** Бейдж Dock перехоплюється на сторінці: усе, що виклали в `navigator.setAppBadge`/`clearAppBadge`, лягає в `window.__badge` (`"dot"` — без аргументу). */
const spyBadge = (page) => page.evaluate(() => {
  window.__badge = [];
  navigator.setAppBadge = (n) => { window.__badge.push(n === undefined ? "dot" : n); return Promise.resolve(); };
  navigator.clearAppBadge = () => { window.__badge.push("clear"); return Promise.resolve(); };
});
const badgeNow = (page) => page.evaluate(() => window.__badge.at(-1));
/** Опит запитів «зараз»: те саме, що робить повернення до вікна (`visibilitychange`). */
const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const askStub = (space, task, request, type = "permission", chat = `c-${task}`) => ({ space, task, chat, request, type, title: "" });
const rtRow = (page) => page.locator(".set-main .set-row[data-state]");
const rtState = (page) => page.evaluate(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state ?? null);

test("1: пачка з двох пінів → відправка → результати по пінах → закритий агентом пін закритий на макеті, незакритий вертається з «Повторити»", async (t) => {
  const fake = fakeWithLog("hold_release");                                                       // хід стоїть, доки тест не створить файл-мітку: годинник нічого не вирішує
  const { server, page } = await boot(t, RESULTS_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  await addPin(page, "Перша правка", 60);
  await addPin(page, "Друга правка", 160);
  await persisted(page, "Перша правка"); await persisted(page, "Друга правка");
  await addToChat(page, "Перша правка"); await addToChat(page, "Друга правка");
  assert.equal((await batchOf(page)).length, 2);
  await send(page).click();
  await working(page).waitFor({ timeout: 20000 });
  const first = (await pinsOf(page)).find((c) => String(c.text).includes("Перша"));
  const r = mcpCall(server, "comment_resolve", { ids: [String(first.id).slice(0, 8)], reason: "готово" });          // агент закриває пін, поки хід іде
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();                                                                                  // агент закінчив: хід може завершитись
  await page.waitForSelector(`${P} .agc-res--done`, { timeout: 40000 });
  assert.equal(await page.locator(`${P} .agc-res--done`).count(), 1);
  const back = page.locator(`${P} .agc-res--back`);
  await back.waitFor();
  assert.match(await back.textContent(), /Друга правка/);
  await back.locator('[data-agm-act="retry"]').waitFor();
  assert.equal(await working(page).count(), 0, "хід закінчився");
  const saved = await pinsOf(page);
  assert.deepEqual([saved.find((c) => String(c.text).includes("Перша")).status, saved.find((c) => String(c.text).includes("Друга")).status], ["resolved", "open"], "на макеті закритий лише перший");
  assert.deepEqual(page.__errors, []);
});

test("2: «Зупинити» поруч із відправкою — хід скасовано, у чаті «Зупинено», «Працює…» зникло", async (t) => {
  const { page } = await boot(t, STOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "роби");
  await working(page).waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/);
  await working(page).waitFor({ state: "detached", timeout: 10000 });
  assert.equal(await page.locator(`${P} [data-agm-act="cancel"]`).count(), 0, "кнопка «Зупинити» зникла разом з ходом");
  assert.deepEqual(page.__errors, []);
});

test("3: `claude` упав посеред ходу — картка «Агент зупинився» з «Перезапустити»; після перезапуску картки нема", async (t) => {
  const { page } = await boot(t, CRASH_PORT_BASE, "crash");
  await openInside(page);
  await typeAndSend(page, "почни");
  const card = page.locator(`${P} .agc-card--crash`);
  await card.waitFor({ timeout: 25000 });
  await card.locator('[data-agm-act="restart"]').click();
  await card.waitFor({ state: "detached", timeout: 25000 });
  assert.deepEqual(page.__errors, []);
});

test("4: `claude` не знайдено — «Тут» обирається й показує картку замість чату; відправку відмовлено, процес не стартує; у налаштуваннях та сама картка з однією дією, розділ у групі простору", async (t) => {
  const { server, page } = await boot(t, MISSING_PORT_BASE, "turn_text", ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "no-claude" });
  await openInsideRaw(page);
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), false, "«Тут» вибирається в будь-якому стані середовища");
  await page.waitForSelector(`${P} .agc-rt[data-state="no-claude"]`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).count(), 0, "замість чату й поля — картка");
  const sent = await apiRaw(page, "t1", "POST", "send", { text: "x" });
  assert.equal(sent.status, 409, JSON.stringify(sent.body));
  assert.equal(sent.body.ok, false);
  assert.equal(sent.body.error, "runtime-not-ready");
  await sleep(1500);
  assert.equal(kids(server).length, 0, "`claude` не стартував, хоча підробний `claude` у цьому сервері налаштовано");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  const row = rtRow(page);
  await row.waitFor({ timeout: 15000 });
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "no-claude", null, { timeout: 15000 });   // перехід у розділ читає середовище на кліку (до відповіді рядок «Перевіряю…»)
  assert.equal(await row.getAttribute("data-state"), "no-claude");
  assert.deepEqual(await row.locator("[data-agm-act]").evaluateAll((els) => els.map((e) => e.dataset.agmAct)), ["rt-recheck"], "одна дія, що пасує; ні вузла, ні адаптера, ні встановлення");
  assert.doesNotMatch(await row.textContent(), /Node|npm|adapter|адаптер|Встановити/i);
  const order = await page.evaluate(() => [...document.querySelectorAll(".set-nav > *")].map((e) => (e.tagName === "H6" ? `h:${e.textContent.trim()}` : e.dataset.v)));
  assert.ok(order.indexOf("agents") + 1 === order.indexOf("agent") && order.indexOf("agent") < order.findIndex((x) => String(x).startsWith("h:Застосунок")), `розділ у групі простору після AGENTS.md: ${order.join()}`);
  await row.locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForTimeout(800);
  assert.equal(await row.getAttribute("data-state"), "no-claude");
  assert.deepEqual(page.__errors, []);
});

test("5: три задачі працюють, четвертий хід чекає вільного місця («Чекає вільного місця») і стартує сам, щойно одна закінчилась", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "long", ["t1", "t2", "t3", "t4"]);
  await openInside(page);
  for (const id of ["t1", "t2", "t3"]) {
    const c = await api(page, id, "POST", "chat", { action: "new" });
    const s = await api(page, id, "POST", "send", { text: `хід ${id}`, chat: c.chat.id });
    assert.equal(s.ok, true, JSON.stringify(s));
  }
  await goTask(page, "t4");
  await typeAndSend(page, "четвертий");
  const queue = page.locator(`${P} .agc-queue`);
  await queue.waitFor({ timeout: 20000 });
  assert.match(await queue.textContent(), /Чекає вільного місця/);
  assert.equal(await working(page).count(), 0, "четвертий ще не працює");
  const stopped = await api(page, "t1", "POST", "cancel", {});
  assert.equal(stopped.ok, true);
  await working(page).waitFor({ timeout: 30000 });
  await queue.waitFor({ state: "detached", timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("6: справжній запит у задачі без вкладки — один тост з назвою задачі й «Відкрити»; повтору нема; наступний запит — новий тост; Dock-бейдж рахує запит; картка запиту в панелі задачі та сама", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "perm_two_writes", ["t1", "t2"]);
  await spyBadge(page);
  const polled = [];
  page.on("request", (r) => { if (/\/api\/agent\/asks$/.test(r.url())) polled.push(r.url()); });
  const c = await api(page, "t2", "POST", "chat", { action: "new" });                              // вкладка t2 не відкрита, вкладка одна: запит однаково видно
  const s = await api(page, "t2", "POST", "send", { text: "дай команду", chat: c.chat.id });
  assert.equal(s.ok, true, JSON.stringify(s));
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 30000 });
  assert.equal(await toastText(page).textContent(), UK.agmAskPerm("Задача t2"), "назва задачі зі списку задач, не сирий id");
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').textContent(), UK.agmAskGo);
  assert.equal(await badgeNow(page), 1, "Dock-бейдж рахує запит");
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  const before = polled.length;
  for (let i = 0; i < 2; i++) { await poll(page); await page.waitForTimeout(700); }                // два опити поспіль: той самий запит удруге тосту не дає
  assert.ok(polled.length >= before + 2, "опит справді ішов");
  assert.equal(await page.locator(".ds-toast").count(), 0, "повтору нема");
  const asks = (await api(page, null, "GET", "asks")).asks;
  assert.equal(asks.length, 1);
  assert.deepEqual([asks[0].space, asks[0].task, asks[0].type], ["studio", "t2", "permission"], "форма запиту з A2");
  const ans = await api(page, "t2", "POST", "permission", { chat: asks[0].chat, request: asks[0].request, option: "allow_once" });
  assert.equal(ans.ok, true, JSON.stringify(ans));
  const until = Date.now() + 30000;                                                                // сценарій шле наступний запит: новий ключ — новий тост
  while (!(await page.locator(".ds-toast").count()) && Date.now() < until) { await poll(page); await page.waitForTimeout(1200); }
  assert.equal(await toastText(page).textContent(), UK.agmAskPerm("Задача t2"));
  const second = (await api(page, null, "GET", "asks")).asks[0].request;
  assert.notEqual(second, asks[0].request, "це вже другий запит");
  await page.locator('.ds-toast [data-ds-toast="action"]').click();
  await page.waitForFunction(() => document.querySelector("#tabs [data-act='tab'][data-val='t2'][aria-selected='true'], #tabs [data-act='tab'][data-val='t2'].on, #tabs [data-act='tab'][data-val='t2'][aria-current]") !== null, null, { timeout: 20000 });
  await openInside(page);
  await page.locator(`${P} .agc-card--perm[data-request="${second}"]:not(:has(.agc-card__done))`).waitFor({ timeout: 20000 });   // запит тосту = відкрита картка панелі (її сіє `pending` рядка чатів)
  await page.click("#tabs [data-act='tab'][data-val='t1']");                                      // дизайнер дивиться на іншу задачу, а запит у t2 ще чекає: вкладка t2 світить «Чекає» (серцебиття ходу `waiting`)
  await poll(page);
  await page.waitForSelector("#tabs [data-act='tab'][data-val='t2'] .tab-claude--waiting", { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("7: кілька свіжих запитів — ОДИН тост із числом; спізніла відповідь бейдж не скидає; закритий тост не вертається; запитів нема — бейдж знято", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1", "t2", "t3"]);
  await spyBadge(page);
  await page.route(/\/api\/claude-status$/, (route) => route.fulfill({ json: { state: "working" } }));   // відкрита задача «в роботі»: бейдж без запитів — крапка
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === "dot", null, { timeout: 15000 });
  let mode = "none", held = false, release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/\/api\/agent\/asks$/, async (route) => {
    const mine = mode;                                                                             // вміст відповіді визначає момент ЗАПИТУ
    if (!held) { held = true; await gate; }                                                        // перший запит затримано: його відповідь прийде ОСТАННЬОЮ
    await route.fulfill({ json: { ok: true, asks: mine === "two" ? [askStub("studio", "t2", "r2"), askStub("studio", "t3", "r3", "ask")] : [] } });
  });
  await poll(page);                                                                                // запит 1: затримано, відповідь «нічого»
  await page.waitForTimeout(300);
  mode = "two";
  await poll(page);                                                                                // запит 2: два запити
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 15000 });
  assert.equal(await toastText(page).textContent(), UK.agmAskMany(2), "один тост на кілька запитів");
  assert.equal(await badgeNow(page), 2);
  release();                                                                                       // тепер прийшла СТАРША відповідь («нічого»)
  await page.waitForTimeout(700);
  assert.equal(await badgeNow(page), 2, "спізніла відповідь не скидає бейдж");
  assert.equal(await page.locator(".ds-toast").count(), 1);
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  await poll(page);
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".ds-toast").count(), 0, "ті самі запити удруге тосту не дають");
  mode = "none";
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === "dot", null, { timeout: 10000 });          // запитів нема — бейдж повертається до удару задачі, його ставить ТЕ САМЕ місце
  assert.deepEqual(page.__errors, []);
});

test("8: приховане вікно рахує бейдж, але не показує тост; коли вікно знову видиме — тост; запит у чужому просторі — нейтральний текст без дії, навіть з id відкритої вкладки; запит відкритої задачі тосту не дає, лише поки панель відкрита на «Тут»: цієї розмови — карткою, іншої — рядком", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  const shown = (await api(page, "t1", "POST", "chat", { action: "new" })).chat.id;                // чат, який покаже панель: його запити — «картка перед очима»
  await page.evaluate(() => {                                                                      // вкладка ЧУЖОГО простору з id, що збігається з id задачі цього простору: її назву для запиту тут не беремо
    const raw = JSON.parse(localStorage.getItem("dc-tabs") ?? '{"v":1,"tabs":[]}');
    raw.tabs.push({ id: "t55", space: "other-space", title: "Чужа вкладка" });
    localStorage.setItem("dc-tabs", JSON.stringify(raw));
  });
  const firstPoll = page.waitForRequest((r) => /\/api\/agent\/asks$/.test(r.url()), { timeout: 4000 });   // перший опит іде, щойно простір відомий, а не з інтервалом у 5 с
  await Promise.all([firstPoll, (async () => { await page.reload(); await waitBarReady(page, 15000); })()]);   // контролер читає чати при завантаженні: перечитати, щоб панель показала цей чат
  await spyBadge(page);
  let asksNow = [askStub("other-space", "t9", "r9")];
  await page.route(/\/api\/agent\/asks$/, (route) => route.fulfill({ json: { ok: true, asks: asksNow } }));
  const toast = page.locator(".ds-toast");
  const closeToast = async () => { await page.locator('.ds-toast [data-ds-toast="close"]').click(); await toast.waitFor({ state: "detached" }); };
  const toastIs = (txt) => page.waitForFunction((x) => document.querySelector(".ds-toast__text")?.textContent === x, txt, { timeout: 15000 });
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }));
  await page.waitForFunction(() => window.__badge.at(-1) === 1, null, { timeout: 15000 });         // опит йде й у прихованому вікні (інтервал 5 с)
  assert.equal(await toast.count(), 0, "у прихованому вікні тосту нема");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await toastIs(UK.agmAskAway);                                                                    // назви задачі з чужого простору нема — нейтральний текст, не id
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 0, "у чужий простір «Відкрити» не веде");
  await closeToast();
  asksNow = [askStub("other-space", "t1", "r8")];                                                  // id чужої задачі збігається з відкритою вкладкою й із задачею цього простору: їхню назву не беремо
  await poll(page);
  await toastIs(UK.agmAskAway);
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 0);
  await closeToast();
  asksNow = [askStub("studio", "t77", "r7")];                                                      // задача ЦЬОГО простору, назви якої ніде нема (ні вкладки, ні списку): нейтральний текст, не id, а «Відкрити» є
  await poll(page);
  await toastIs(UK.agmAskAway);
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 1, "задача цього простору: «Відкрити» є");
  await closeToast();
  asksNow = [askStub("studio", "t55", "r55")];                                                     // id збігається з вкладкою ІНШОГО простору: її назва («Чужа вкладка») не береться
  await poll(page);
  await toastIs(UK.agmAskAway);
  await closeToast();
  asksNow = [askStub("studio", "t1", "r1")];                                                       // запит ВІДКРИТОЇ задачі при закритій панелі: картки перед очима нема, тост потрібен
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await openInside(page);                                                                          // панель відкрита на «Тут» цієї задачі: картка перед очима, тост зайвий
  asksNow = [askStub("studio", "t1", "r2", "permission", shown)];
  await poll(page);
  await page.waitForTimeout(1500);
  assert.equal(await toast.count(), 0, "картка видна в панелі: тосту нема");
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);                               // «Зовні»: чату з карткою перед очима нема
  await field(page).waitFor({ state: "detached", timeout: 10000 });
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await toChat(page);                                                                              // картка дозволу — в «Чаті»
  await field(page).waitFor({ timeout: 10000 });
  asksNow = [askStub("studio", "t1", "r3", "permission", shown)];
  await poll(page);
  await page.waitForTimeout(1500);
  assert.equal(await toast.count(), 0, "знову «Тут»: картка видна, тосту нема");
  asksNow = [askStub("studio", "t1", "r6", "permission", "other-chat")];                           // запит ІНШОГО чату тієї ж задачі: відкрита панель «Тут» називає його рядком, тосту нема
  await poll(page);
  const elsewhere = page.locator(`${P} .agc-elsewhere:visible`);
  await elsewhere.waitFor({ timeout: 15000 });
  assert.match(await elsewhere.innerText(), /чекає на вашу відповідь[\s\S]*Відкрити/);
  await page.waitForTimeout(1500);
  assert.equal(await toast.count(), 0, "панель сама називає запит: тосту нема");
  asksNow = [];
  await poll(page);
  await elsewhere.waitFor({ state: "detached", timeout: 15000 });                                  // запиту нема — нема й рядка
  await page.locator(COUNTER).click();                                                             // панель закрито, а спосіб лишився «Тут»: картка перед очима нема, тост є
  await page.locator(P).waitFor({ state: "hidden", timeout: 10000 });
  asksNow = [askStub("studio", "t1", "r5", "permission", shown)];
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await page.click('[data-act="home"]');                                                           // екран «Задачі»: панелі нема, запит тієї ж задачі — свіжий
  asksNow = [askStub("studio", "t1", "r4")];
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  assert.deepEqual(page.__errors, []);
});

test("9: застарілий токен зупиняє опит запитів: один тост «Оновити сторінку», запитів більше нема, число запитів знято з Dock-бейджа, а рядок середовища в налаштуваннях не висить на «Перевіряю…»", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  await spyBadge(page);
  let dead = false, n = 0;
  await page.route(/\/api\/agent\/asks$/, (route) => {
    n += 1;
    return dead ? route.fulfill({ status: 403, json: { ok: false, error: "ui-token" } })
      : route.fulfill({ json: { ok: true, asks: [askStub("studio", "t2", "r2"), askStub("studio", "t3", "r3", "ask")] } });
  });
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === 2, null, { timeout: 15000 });         // два запити: у Dock число
  dead = true;                                                                                     // канвас перезапущено: токен застарів
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, (route) => route.fulfill({ status: 403, json: { ok: false, error: "ui-token" } }));
  const before = n;
  await poll(page);
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 15000 });
  const after = n;
  assert.ok(after - before >= 1 && after - before <= 2, `запитів до зупинки: ${after - before}`);
  assert.equal(await badgeNow(page), "clear", "число запитів знято з бейджа: опит, що його годував, більше не прийде");
  await page.waitForTimeout(11000);                                                                // два періоди опиту
  assert.equal(n, after, "після застарілого токена опит мовчить");
  assert.equal(await page.locator(".ds-toast").count(), 1, "тост один");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "failed", null, { timeout: 15000 });
  assert.equal(await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').count(), 1, "замість вічного «Перевіряю…» — «Перевірити знову»");
  assert.deepEqual(page.__errors, []);
});

test("10: агент у вікні дизайнера (удар MCP) — біля кнопки відправки з'являється попередження, а хід не блокується", async (t) => {
  const { server, page } = await boot(t, EXTERNAL_PORT_BASE, "turn_text");
  await openInside(page);
  assert.doesNotMatch(await send(page).evaluate((e) => e.outerHTML), /у вашому вікні/);
  const hb = mcpCall(server, "heartbeat", { task: "t1", status: "in_progress", phase: "design" });
  assert.equal(hb.isError, undefined, hb.content?.[0]?.text);
  await page.waitForFunction(() => /у вашому вікні/.test(document.querySelector('#agent-panel [data-agm-act="send"]')?.outerHTML ?? ""), null, { timeout: 20000 });
  await typeAndSend(page, "все одно відправ");
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("11: «Зовні» під час ходу не зупиняє його; повернення в «Тут» вертає ту вкладку, що була («Чат» чи «Картки»), і працюючий хід", async (t) => {
  const { page } = await boot(t, MIDWAY_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-work").length === 0);
  const view = await api(page, "t1", "GET", "batch");
  assert.ok(view.turns.some((x) => x.state === "running"), "сервер тримає хід живим");
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="chat"][aria-checked="true"]`);      // пішли з «Чату» — вернулись у «Чат»
  await working(page).waitFor({ timeout: 20000 });
  await page.click(`${P} [data-agm="tabs"] [data-value="cards"]`);
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForSelector(`${P} [data-agm="tabs"]`, { state: "detached" }).catch(() => {});
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"][aria-checked="true"]`);     // пішли з «Карток» — вернулись у «Картки»
  await toChat(page);
  await working(page).waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("12: видалення задачі з ходом, що йде — хід зупинено, нащадків підробного `claude` не лишилось, відповідь успішна", async (t) => {
  const { server, page } = await boot(t, DELETE_PORT_BASE, "long", ["t1", "t2"]);
  await openInside(page);
  await typeAndSend(page, "працюй");
  await working(page).waitFor({ timeout: 20000 });
  assert.equal(kids(server).length, 1, "`claude` працює");
  const del = await page.evaluate(async () => (await fetch("/api/task-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "t1" }) })).json());
  assert.equal(del.ok, true, JSON.stringify(del));
  const until = Date.now() + 15000;
  while (kids(server).length && Date.now() < until) await sleep(250);
  assert.equal(kids(server).length, 0, "після видалення задачі її агента нема");
});

/** Підміна відповідей оновлення. Об'єкт `u` міняється посеред тесту: `boot` (інший = новий процес), `noBoot`, `idle` (слово сервера про застосування), `post` (відповідь маршрутів оновлення), `status`. */
const updState = (o = {}) => ({ boot: "stub-boot", noBoot: false, idle: { state: "waiting", code: null }, post: { ok: true, waiting: true, back: [] }, ...o });
async function stubUpdate(page, u) {
  await page.route("**/api/update", (route) => (route.request().method() === "GET"
    ? route.fulfill({ json: { ok: true, current: "0.43.1", latest: "99.0.0", available: true, state: "ok", reason: "", checked_at: 1760000000, blocked: "busy", ...(u.noBoot ? {} : { boot: u.boot }), restart_failed: false } })
    : route.continue()));
  await page.route(/\/api\/agent\/runtime\?busy=1$/, (route) => route.fulfill({ json: { ok: true, busy: 1, tasks: [{ space: "studio", task: "t1" }], idleUpdate: u.idle } }));
  await page.route(/\/api\/agent\/update-(when-idle|stop)$/, (route) => route.fulfill({ status: u.status ?? 200, json: u.post }));
}
async function openUpdate(page, u) {
  await stubUpdate(page, u);                                                                       // ПІСЛЯ завантаження оболонки: з перехопленням запитів навігація втрачає токен UI
  await page.evaluate(() => window.__dcWhatsNewCheck());                                           // той самий опит оновлення, що й на старті
  await page.waitForSelector("#tabs .upd-pill", { timeout: 20000 });
  await page.click("#tabs .upd-pill");
  const form = page.locator(".cv-ask-pop form.up");
  await form.waitFor({ timeout: 15000 });
  return form;
}
/** Скільки разів наглядач читав легке `runtime?busy=1` (його одне читання на крок). */
const lightGets = (page) => { const c = { n: 0 }; page.on("request", (r) => { if (r.method() === "GET" && /\/api\/agent\/runtime\?busy=1$/.test(r.url())) c.n += 1; }); return c; };
const refusedText = (code) => UK[`upCode_${code}`];                                              // лише речення: команду, на яку воно посилається, діалог малює окремим елементом

test("13: оновлення стоїть на агентах — число задач, безпечна дія першою, «Оновити, коли закінчать» закриває діалог, хід не зупинено, відмова сервера показується текстом і наглядач зупиняється", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  assert.equal((await form.locator(".up-why").textContent()).trim(), UK.upAgents_why(1), "число задач з легкого `runtime?busy=1`");
  const acts = await form.locator("[data-up-act]").evaluateAll((els) => els.map((e) => [e.dataset.upAct, e.className, e.type]));
  assert.deepEqual(acts.map((a) => a[0]), ["idle", "stop"], "безпечна дія першою");
  assert.match(acts[1][1], /cv-ask-danger/);
  assert.equal(await form.locator('button[data-a="ok"]').isVisible(), false, "глуха «Оновити» схована");
  assert.equal(await form.locator("[data-agm-act]").count(), 0, "діалог не пропонує відправки: хаб відмовляє в ній, поки оновлення застосовується");
  const [fb, sb] = [await form.boundingBox(), await form.locator('[data-up-act="stop"]').boundingBox()];
  assert.ok(sb.x >= fb.x && sb.x + sb.width <= fb.x + fb.width + 1, "кнопки не вилазять за картку");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(new URL(r.url()).pathname); });
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  assert.deepEqual(posts, ["/api/agent/update-when-idle"]);
  assert.equal(await toastText(page).textContent(), UK.upAgents_waiting);
  assert.ok((await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running"), "хід досі йде");
  const gets = lightGets(page);
  u.idle = { state: "failed", code: "dirty" };                                                     // сервер не зміг застосувати: наглядач каже це текстом
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  const seen = gets.n;
  await page.waitForTimeout(7000);
  assert.ok(gets.n - seen <= 1, "після результату наглядач зупиняється");
  assert.deepEqual(page.__errors, []);
});

test("14: те саме, але з'явився новий процес — сторінка САМА не перезавантажується, є тост «Оновити сторінку», клік перезавантажує", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  await page.evaluate(() => { window.__marker = 1; });
  u.boot = "new-boot";
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 15000 });
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').textContent(), UK.agmReload);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__marker), 1, "сторінка сама не перезавантажена: у полі міг бути текст");
  await Promise.all([page.waitForEvent("load"), page.locator('.ds-toast [data-ds-toast="action"]').click()]);
  assert.equal(await page.evaluate(() => window.__marker), undefined, "клік перезавантажив сторінку");
});

test("15: «Зупинити й оновити» відмовлено сервером — текст коду в діалозі, текст черги вже в полі й зник зі сховища", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ status: 409, post: { ok: false, code: "dirty" }, idle: { state: "failed", code: "dirty" } });
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="stop"]').click();                                              // відмова ДО зупинки (409): речення коду в діалозі, нічого не повернулось і не лежить
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await form.locator("[data-up-fail-cmd] code").textContent(), "git stash", "команда — окремим елементом, не в реченні");
  assert.equal(await form.locator("[data-up-fail-cmd] [data-copy]").getAttribute("data-copy"), "git stash");
  assert.doesNotMatch(await form.locator("[data-form-error]").textContent(), /git stash/);
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null);
  assert.equal(await field(page).inputValue(), "");
  u.status = 200; u.post = { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] };   // тепер сервер зупинив чергу, а застосування потім відмовило
  const posted = page.waitForRequest((r) => r.method() === "POST" && /\/api\/agent\/update-stop$/.test(r.url()));
  await form.locator('[data-up-act="stop"]').click();
  await posted;
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 15000 });
  assert.match(await field(page).inputValue(), /другий у черзі/, "текст черги повернувся в поле живої задачі, не чекаючи перезавантаження");
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await form.locator("[data-up-fail-cmd]").count(), 1, "команда відмови одна: нова дія зняла стару й показала свою");
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "сторінка лишилась — зі сховища текст зник");
  assert.equal(await form.isVisible(), true, "діалог лишився відкритим");
  assert.deepEqual(page.__errors, []);
});

test("16: «Зупинити й оновити», новий процес — текст у полі одразу, у сховищі до перезавантаження й у полі своєї задачі після нього", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ post: { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] } });
  const form = await openUpdate(page, u);                                                          // діалог відкрито в `waiting`: оновлення, що вже пішло далі, дій не показує (K2)
  await page.evaluate(() => {                                                                      // діалог закривається одразу після останнього статусу: записуємо, що вписано в `[data-up-status]`
    window.__upStatus = [];
    new MutationObserver((recs) => { for (const r of recs) if (r.target.matches?.("[data-up-status]")) for (const n of r.addedNodes) window.__upStatus.push(n.textContent); }).observe(document.body, { subtree: true, childList: true });
  });
  await form.locator('[data-up-act="stop"]').click();
  u.idle = { state: "restarting", code: null };                                                    // після кліку сервер уже за межами `waiting`
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 10000 });
  assert.match(await page.evaluate(() => localStorage.getItem("deai.agentBack") ?? ""), /другий у черзі/, "поки перезавантаження попереду, текст лежить і в сховищі");
  await page.evaluate(() => { window.__marker = 1; });
  await sleep(1500); u.boot = "new-boot";                                                          // діалогове очікування бачить новий процес: сторінку сам НЕ перезавантажує, а ставить той самий тост «Оновити сторінку», що й наглядач
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 20000 });
  const said = await page.evaluate(() => window.__upStatus);
  assert.ok(!said.includes(UK.upDone), `діалог не каже, що перезавантажує сторінку, якої він не перезавантажує: ${JSON.stringify(said)}`);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__marker), 1, "сторінка сама не перезавантажена");
  assert.match(await page.evaluate(() => localStorage.getItem("deai.agentBack") ?? ""), /другий у черзі/, "текст лежить у сховищі до перезавантаження, яке робить людина");
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.locator('.ds-toast [data-ds-toast="action"]').click()]);
  await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "новий контролер забрав текст");
  assert.deepEqual(page.__errors, []);
});

test("17: охоронці — без свіжого boot запиту нема; справжні маршрути відмовляють (409), нічого не зупиняють, а `update-apply` не відповідає 202", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(r.url()); });
  u.noBoot = true;                                                                                 // свіжого boot нема
  await form.locator('[data-up-act="idle"]').click();
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upErrNoAnswer, { timeout: 15000 });
  assert.deepEqual(posts, [], "без свіжого boot запит оновлення не йде");
  await page.click('.cv-ask-pop [data-a="cancel"]');
  await page.unrouteAll({ behavior: "ignoreErrors" });                                             // далі — СПРАВЖНІ маршрути ізольованого сервера
  for (const route of ["update-stop", "update-when-idle"]) {
    const r = await apiRaw(page, null, "POST", route);
    assert.equal(r.status, 409, `${route}: ${JSON.stringify(r.body)}`);
    assert.equal(typeof r.body.code, "string");
  }
  assert.ok((await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running"), "відмова не зупинила хід");
  const applied = await page.evaluate(async (tokenSrc) => {
    const res = await fetch("/api/update-apply", { method: "POST", headers: { "Content-Type": "application/json", "X-Deai-UI": new Function(`return (${tokenSrc})()`)() }, body: "{}" });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, tokenOf.toString());
  assert.notEqual(applied.status, 202, `update-apply: ${JSON.stringify(applied.body)}`);
  assert.notEqual(applied.body?.ok, true);
  assert.deepEqual(page.__errors, []);
});

test("18: «Режим агента» в налаштуваннях — читається при вході й кліку; спізніла відповідь не затирає свіжу; рядок не перемальовується, поки нічого не змінилось; при повторному вході перечитується", async (t) => {
  const { page } = await boot(t, SETTINGS_PORT_BASE, "turn_text");
  await page.evaluate(() => localStorage.setItem("deai.settingsSec", "agent"));                    // розділ памʼятається: вхід у налаштування сам читає середовище (розділ береться зі сховища один раз, при завантаженні)
  await page.reload();
  await waitBarReady(page, 15000);                                                                 // і перезавантаження, і очікування — ДО `page.route`: читання при завантаженні не з'їдає `slowFirst`
  let phase = "ready", slowFirst = true, calls = 0, warn = null;
  const snap = (state) => ({ ok: true, busy: 0, state, ready: state === "ready", ...(warn ? { warning: warn } : {}), claude: { found: state !== "no-claude", path: "/x/claude", version: "9.9.9", tested: warn ? "2.1.0" : "9.9.9" }, auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null } });
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, async (route) => {
    calls += 1;
    if (slowFirst && route.request().url().includes("fresh=1")) {                                  // вхід у налаштування: повільна СТАРА відповідь «не знайдено»
      slowFirst = false;
      await sleep(2500);
      return route.fulfill({ json: snap("no-claude") });
    }
    return route.fulfill({ json: snap(phase) });
  });
  const entry = page.waitForRequest((r) => /\/api\/agent\/runtime\?fresh=1$/.test(r.url()));     // `loadConn` дивиться на розділ лише ПІСЛЯ `await loadSpaces()`: швидкий клік по «mods» пропустив би читання при вході
  await page.click('[data-act="settings"]');                                                       // читання №1 (вхід із памʼятним розділом «Режим агента»): затримане
  await entry;                                                                                     // читання №1 уже пішло: лише тепер міняємо розділ
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agent"]');                                                   // читання №2 (клік по розділу): одразу «готово»
  const row = rtRow(page);
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "ready", null, { timeout: 1500 });   // читання №2 — одразу; повільне №1 ще в дорозі
  await page.waitForTimeout(3300);                                                                 // повільна старша відповідь уже прийшла
  assert.equal(await row.getAttribute("data-state"), "ready", "спізніла відповідь не затирає свіжу");
  assert.match(await row.textContent(), /9\.9\.9/);
  await row.evaluate((e) => { e.dataset.mark = "1"; });
  const at = calls;
  await row.locator('[data-agm-act="rt-recheck"]').click();                                        // «Перевірити знову»: читання є, а стан той самий — рядок не перемальовується
  await sleep(1200);
  assert.ok(calls > at, "кнопка «Перевірити знову» читає ще раз");
  assert.equal(await row.getAttribute("data-mark"), "1", "стан не змінився — рядок не перемальовується");
  phase = "not-logged-in";
  await row.locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-logged-in", null, { timeout: 10000 });
  await page.click('[data-act="settings"]');                                                       // вийти з налаштувань
  await page.waitForSelector(".set-nav", { state: "hidden" });
  phase = "no-claude";
  await page.click('[data-act="settings"]');                                                       // знову: розділ памʼятається, кліку по ньому нема — перечитується сам при вході
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "no-claude", null, { timeout: 10000 });
  const warnLine = page.locator(".set-main .set-row .agc-rt__warn");
  assert.equal(await warnLine.count(), 0, "без `warning` рядка нема");
  warn = "newer"; phase = "ready";                                                                  // знімок A1: `claude` новіший за перевірений — тихе попередження, відправка не заблокована
  await rtRow(page).locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row .agc-rt__warn"), null, { timeout: 10000 });
  assert.equal(await warnLine.textContent(), UK.agmRtWarnNewer("9.9.9", "2.1.0"));
  assert.equal(await rtRow(page).getAttribute("data-state"), "ready", "попередження не міняє стан");
  assert.equal(await warnLine.locator("button").count(), 0, "у попередження нема кнопок");
  assert.deepEqual(page.__errors, []);
});

test("19: піни пачки позначені `inBatch` для зовнішнього агента й не лічаться «очікує агента» в трьох рядках стану; вийняті з пачки — повертаються", async (t) => {
  const { server, page } = await boot(t, RESULTS_PORT_BASE, "long");
  await openInside(page);
  await addPin(page, "Перша правка", 60);
  await persisted(page, "Перша правка");
  await addToChat(page, "Перша правка");
  const inBatch = () => mcpCall(server, "comments", { open: true }).structuredContent?.comments ?? JSON.parse(mcpCall(server, "comments", { open: true }).content[0].text).comments;   // `open`: невіддані картки перелік без прохання не показує
  const line2 = async () => {
    const res = await fetch(`${server.url}/api/agent-state/claude/prompt/studio`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: "s-live", prompt: "x" }) });
    return (await res.json()).hookSpecificOutput.additionalContext.split("\n")[1] ?? "";
  };
  const pin = () => inBatch().find((c) => String(c.text).includes("Перша"));
  assert.equal(pin().inBatch, true, "агент канваса веде пін: зовнішній лишає його");
  assert.match(await line2(), /^Nothing is waiting for you in this task/, "пін у пачці не лічиться очікуваним");
  const id = pin().id;
  const out = await api(page, "t1", "POST", "batch", { remove: [id] });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(pin().inBatch, false, "вийнятий з пачки пін знову доступний зовнішньому агентові");
  assert.doesNotMatch(await line2(), /^Nothing is waiting for you in this task/, "…і знову лічиться очікуваним");
  assert.deepEqual(page.__errors, []);
});

test("20: «Режим агента»: читання не вдалось без знімка — «Стан невідомий» і «Перевірити знову»; вхід не виконано — команда входу й «Скопіювати команду», що кладе в буфер ТУ САМУ команду, що й панель", async (t) => {
  const { page, context } = await boot(t, SETTINGS_PORT_BASE, "long");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let fail = true;
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, (route) => (fail ? route.abort()
    : route.fulfill({ json: { ok: true, busy: 0, state: "not-logged-in", ready: false, claude: { found: true, path: "/x/claude", version: "9.9.9", tested: "9.9.9" }, auth: { state: "logged-out", method: null } } })));
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "failed", null, { timeout: 15000 });
  assert.equal(await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').count(), 1, "«Перевірити знову» є");
  assert.match(await rtRow(page).textContent(), new RegExp(UK.agmRtUnknown));
  fail = false;
  await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-logged-in", null, { timeout: 15000 });
  assert.match(await rtRow(page).textContent(), new RegExp(LOGIN_CMD), "команда входу видна");
  assert.deepEqual(await rtRow(page).locator("[data-agm-act]").evaluateAll((els) => els.map((e) => e.dataset.agmAct)), ["rt-copy", "rt-recheck"]);
  await page.locator('.set-main .set-row [data-agm-act="rt-copy"]').click();
  await page.waitForFunction((txt) => document.getElementById("cv-toast")?.textContent?.includes(txt), UK.upCopied, { timeout: 10000 });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), LOGIN_CMD, "та сама команда, що в панелі");
  assert.deepEqual(page.__errors, []);
});

test("21: наглядач оновлення — ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  await page.click("#tabs .upd-pill");                                                             // діалог знову: друге «Оновити, коли закінчать» наглядача не плодить
  await page.locator(".cv-ask-pop form.up").waitFor({ timeout: 15000 });
  await page.locator('.cv-ask-pop [data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  const gets = lightGets(page);
  await page.waitForTimeout(7000);
  assert.ok(gets.n <= 3, `один наглядач опитує раз на 3 с: ${gets.n} за 7 с`);
  u.idle = { state: "manual-restart", code: null };
  const manualToast = (txt) => page.waitForFunction((x) => [...document.querySelectorAll(".ds-toast__text")].some((e) => e.textContent === x), txt, { timeout: 15000 });
  await manualToast(UK.upRestartManual);
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  await page.click("#tabs .upd-pill");                                                             // сервер досі каже `manual-restart`: діалог не пропонує жодної дії й каже «перезапустіть вручну» (K2, пункт 1 «must honour»)
  const blocked = page.locator(".cv-ask-pop form.up");
  await blocked.waitFor({ timeout: 15000 });
  assert.equal(await blocked.locator("[data-up-act]:not([hidden])").count(), 0, "після ручного перезапуску дій оновлення нема");
  assert.equal(await blocked.locator('button[data-a="ok"]:not([hidden])').count(), 0);
  assert.equal((await blocked.locator(".up-why").textContent()).trim(), UK.upRestartManual, "речення заблокованого діалогу");
  await page.click('.cv-ask-pop [data-a="cancel"]');
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  u.idle = { state: "waiting", code: null };                                                       // сервер знову чекає: діалог знову пропонує дії
  await page.click("#tabs .upd-pill");                                                             // наглядач уже сказав своє й завершився: третє «Оновити, коли закінчать» запускає НОВОГО
  await page.locator(".cv-ask-pop form.up").waitFor({ timeout: 15000 });
  await page.locator('.cv-ask-pop [data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  u.idle = { state: "manual-restart", code: null };
  await manualToast(UK.upRestartManual);                                                           // новий наглядач знову читає слово сервера й каже те саме
  assert.deepEqual(page.__errors, []);
});

test("22: інші слова сервера — `restarting` має речення в діалозі; відмова з невідомим кодом дає ОДНЕ загальне речення БЕЗ коду; `restart-failed` дає «перезапустіть вручну» і ховає дії", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ post: { ok: true, waiting: false, back: [] } });
  const form = await openUpdate(page, u);                                                          // діалог відкрито в `waiting` (K2: далі за `waiting` дій нема)
  await form.locator('[data-up-act="idle"]').click();
  u.idle = { state: "restarting", code: null };                                                    // після кліку сервер застосовує оновлення
  await page.waitForFunction((txt) => document.querySelector("[data-up-status]")?.textContent === txt, UK.upIdleRestarting, { timeout: 15000 });
  u.idle = { state: "failed", code: "brand-new-code" };                                            // код, якого інтерфейс не знає: загальне речення, код не друкується
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upIdleFailed, { timeout: 15000 });
  assert.doesNotMatch(await page.locator("[data-form-error]").textContent(), /brand-new-code/);
  assert.equal(await form.isVisible(), true, "діалог лишився відкритим");
  u.idle = { state: "failed", code: "restart-failed" };                                            // оновлення на диску, перезапуск не вдався: ручний перезапуск
  await form.locator('[data-up-act="idle"]').click();
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upRestartManual, { timeout: 15000 });
  assert.equal(await form.locator("[data-up-act]:not([hidden])").count(), 0, "дії оновлення сховано");
  assert.equal(await form.locator('button[data-a="ok"]:not([hidden])').count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("23: «Зупинити» і відразу нова відправка — старий `claude` пішов, новий стартує з `--resume` тієї ж сесії, кожна відправка дійшла один раз", async (t) => {
  const fake = fakeWithLog("long");
  const { server, page } = await boot(t, STOP_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  /* «Працює…» стоїть раніше, ніж `claude` стартував: «Зупинити» тут убило б процес до першого слова. Чекаємо самих слів ходу. */
  await page.waitForFunction(() => /start/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(pidsOf(server).length, 1, "`claude` працює");
  const old = pidsOf(server)[0];
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 1, null, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/, "хід закінчився текстом «Зупинено»");
  await working(page).waitFor({ state: "detached", timeout: 10000 });
  const until = Date.now() + 15000;
  while (pidsOf(server).includes(old) && Date.now() < until) await sleep(250);
  assert.equal(pidsOf(server).includes(old), false, "процес зупиненого ходу пішов");
  await typeAndSend(page, "другий");                                                               // та сама розмова: новий процес
  await working(page).waitFor({ timeout: 20000 });
  /* «Працює…» і процес видно раніше, ніж підробний `claude` допише свій перший рядок (Python ще стартує): журналу чекаємо, а не читаємо одразу. */
  for (const by = Date.now() + 20000; fake.rows("argv").length < 2 && Date.now() < by;) await sleep(100);
  const now = pidsOf(server);
  assert.equal(now.length, 1);
  assert.notEqual(now[0], old, "це новий процес, не старий");
  const starts = fake.rows("argv").map((r) => r.msg);
  assert.equal(starts.length, 2, "два запуски `claude`");
  assert.equal(starts[0].includes("--resume"), false, "перший — нова розмова");
  const at = starts[1].indexOf("--resume");
  assert.ok(at >= 0 && /^[0-9a-f-]{36}$/.test(starts[1][at + 1]), `другий запуск продовжує сесію першого: ${starts[1].join(" ")}`);
  assert.equal(fake.rows("user").length, 2, "кожна відправка дійшла до `claude` один раз");
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 2, null, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/, "і другий хід — «Зупинено»");
  assert.deepEqual(page.__errors, []);
});

test("24: два вікна одного канваса — картка дозволу в обох, друге вікно перезавантажено посеред ходу й нічого не відправило, відповідь в одному закриває картку в другому, потік один на завантаження, відправка пішла один раз", async (t) => {
  const fake = fakeWithLog("perm_write");
  const { server, page: a, context } = await boot(t, MIDWAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  const streams = { a: 0, b: 0 };
  const watch = (p, k) => p.on("request", (r) => { if (/\/api\/agent\/events\?/.test(r.url())) streams[k] += 1; });
  watch(a, "a");
  await openInside(a);
  await typeAndSend(a, "пиши");
  const open = (p) => p.locator(`${P} .agc-card--perm:not(:has(.agc-card__done))`);
  await open(a).first().waitFor({ timeout: 25000 });
  const request = await open(a).first().getAttribute("data-request");
  const b = await context.newPage();                                                               // друге вікно того ж канваса (той самий контекст: той самий localStorage)
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  watch(b, "b");
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await openInside(b);
  await open(b).first().waitFor({ timeout: 25000 });
  assert.equal(await open(b).first().getAttribute("data-request"), request, "та сама картка в обох вікнах");
  assert.equal(await b.locator(`${P} .agc-card--perm`).count(), 1, "у другому вікні картка одна (рядок чату й повтор потоку не множать її)");
  assert.deepEqual([streams.a, streams.b], [1, 1], "один потік подій на вікно");
  streams.b = 0;                                                                                   // потоки рахуємо на завантаження сторінки: після перезавантаження B — його новий потік
  await b.reload();                                                                                // ход A ще йде: B не мусить ні відновити й відправити чужий текст (`deai.agentBack`), ні відправити щось сам
  await waitBarReady(b, 15000);
  await openInside(b);
  await open(b).first().waitFor({ timeout: 25000 });
  assert.equal(await open(b).first().getAttribute("data-request"), request, "після перезавантаження B та сама картка");
  assert.equal(streams.b, 1, "одне завантаження B — один потік");
  assert.equal(fake.rows("user").length, 1, "перезавантаження B нічого не відправило");
  await open(a).first().locator('[data-option="allow_once"]').click();
  await b.locator(`${P} .agc-card--perm[data-request="${request}"] .agc-card__done`).waitFor({ timeout: 15000 });   // відповідь у вікні A закрила картку у вікні B
  for (const p of [a, b]) await p.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 25000 });
  assert.equal(fake.rows("user").length, 1, "відправка пішла один раз: друге вікно (і після перезавантаження) нічого не відправляло");
  await b.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 1, null, { timeout: 20000 });   // B показує результат ходу, не відправляючи
  assert.deepEqual([streams.a, streams.b], [1, 1], "потоки не перевідкривались");
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("25: другий чат у задачі, де йде хід, стає в чергу за ним — рядок називає перший чат; коли перший хід зупинено, другий стартує сам", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "long");
  await openInside(page);
  const c1 = await api(page, "t1", "POST", "chat", { action: "new" });
  const s1 = await api(page, "t1", "POST", "send", { text: "перший чат", chat: c1.chat.id });
  assert.equal(s1.ok, true, JSON.stringify(s1));
  // Передумова: другий чат стає в чергу за ХОДОМ, ЩО ВЖЕ ЙДЕ. У вікні старту сховище ще каже `queued`, і друга відправка зливається в цей хід (гонка хаба, її виправлено окремо).
  const until = Date.now() + 15000;
  let started = false;
  while (Date.now() < until && !started) {
    started = (await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running" && x.chat === c1.chat.id);
    if (!started) await sleep(100);
  }
  assert.ok(started, "перший хід чату мав стати running за 15 с");
  const c2 = await api(page, "t1", "POST", "chat", { action: "new" });
  assert.notEqual(c2.chat.id, c1.chat.id);
  const s2 = await api(page, "t1", "POST", "send", { text: "другий чат", chat: c2.chat.id });
  assert.equal(s2.ok, true, JSON.stringify(s2));
  const view = await api(page, "t1", "GET", "batch");
  const queued = view.turns.find((x) => x.state === "queued");
  assert.ok(queued, JSON.stringify(view.turns));
  assert.equal(queued.reason, "task", "причина — задача зайнята, а не вільних місць нема");
  assert.equal(queued.waitingFor.chat, c1.chat.id, "чекає чат, чий хід тримає задачу");
  await page.reload();                                                                             // поточний чат — другий: панель читає його чергу з пачки
  await waitBarReady(page, 15000);
  await openInside(page);
  const queue = page.locator(`${P} .agc-queue`);
  await queue.waitFor({ timeout: 20000 });
  assert.match(await queue.locator(".agc-queue__why").textContent(), /^У черзі після розмови «[^»]+»$/, "рядок називає розмову");
  assert.equal(await working(page).count(), 0, "другий хід ще не працює");
  const stopped = await api(page, "t1", "POST", "cancel", {});
  assert.equal(stopped.ok, true);
  await working(page).waitFor({ timeout: 30000 });
  await queue.waitFor({ state: "detached", timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
