/**
 * Режим агента «Тут» (A3, панель) проти ПІДРОБНОГО `claude` з A1 (stream-json): жодного справжнього `claude` чи мережі. Кожен тест піднімає ізольовану
 * машину (`startServer(…, { spaces })`: тимчасові `HOME` і `DEAI_HOME`, інакше шов `DEAI_AGENT_CLAUDE_CMD` ігнорується й під ногами був би справжній
 * `~/.deai`) і відкриває `/app/` звичайного простору з однією задачею.
 *   1 хід: поле без плейсхолдера, «Відправити» вимкнено без тексту → текст → «Працює…» → відповідь сценарію, службові рядки в «Деталях»
 *   2 дозвіл: ЦИКЛ по всіх картках сценарію `perm_two_writes` (їх кілька підряд): лише запропоновані кнопки, кожну закрито, хід завершено
 *   3 питання: картка → вибір варіанта (переживає перемальовку чату) → «Відповісти» → картка закрита
 *   4 спосіб і вкладки: «Зовні» ховає чат, вкладка «Відкриті» показує картки правок, «Чат» повертає; «Огляд» не має способів зовсім
 *   5 токен: КОЖНА відправка отримує `403 ui-token` (page.route) → рівно один запит, один тост «Оновити сторінку», сторінка сама не перезавантажена; після кліку по дії відправка працює
 *   7 меню налаштувань: пункт «План» шле ОДИН запит `config` (меню без `onSelect`), меню закривається, режим називають наші підписи, а не імена адаптера
 *   8 перемикання задачі: контролер (ключ `простір|задача`) і чат — НОВОЇ задачі (чат попередньої не лишається, відправка йде маршрутом нової)
 *   6 ізоляція: `DEAI_HOME` лежить під тимчасовою теку, жодного нащадка підробного агента після зупинки сервера
 *  10 середовище не готове: «Тут» не вимкнено, картка рантайму замість чату, команда входу копіюється
 *  11 вибір піна в макеті вмикає вкладку статусу; 12 збій читання чатів — картка з «Перевірити знову»
 *  14 фікстура герметична: заглушка `claude` на початку `PATH` не викликана, діалог «Підключити агента» не накриває сторінку (carry-over 15, F-6); 15 явний порожній шов і тимчасова домівка `.deai` (F-5)
 *  13 перезавантаження з відкритим запитом: картка лишається одна й відповідь доходить (охоронець засіву `pending` — одиничні тести: потік сам повторює запит із кільця, тож живий тест його не вбиває)
 *   9 пачка: пін, залишений у «Тут», лягає в пачку з ОБОЛОНКИ (рамка коментатора токена не має), чип із ×; × лишає пін відкритим коментарем і вдруге його не додає; пін у пачці не «чекає агента» на острівці
 * Кожен тест чекає поля відправки (вкладка «Тут» не вимикається ніколи). Файл закінчується `guardRealDeai()`: це ОСТАННІЙ тест модуля (carry-over 18).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, MODE, P, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

const TURN_PORT_BASE = 40000;
const PERM_PORT_BASE = 40100;
const ASK_PORT_BASE = 40200;
const WAY_PORT_BASE = 40300;
const TOKEN_PORT_BASE = 40400;
const ISO_PORT_BASE = 40500;
const MENU_PORT_BASE = 40600;
const SWITCH_PORT_BASE = 40700;
const CHIPS_PORT_BASE = 40800;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
const boot = (...a) => bootKit(browser, ...a);

test("1: хід — поле без плейсхолдера, «Відправити» вмикається текстом, відповідь сценарію в чаті, службові рядки згорнуті", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await field(page).getAttribute("placeholder"), null, "підказок у полі нема: лише aria-label");
  assert.ok(await field(page).getAttribute("aria-label"));
  assert.equal(await send(page).isDisabled(), true, "без тексту й пачки відправка вимкнена");
  // Меню налаштувань видно ДО першого ходу й до створення чату (F-2); перше відкриття меню створює чат рівно один раз, ходу при цьому нема
  const chatsOf = () => page.evaluate(async () => {
    const r = await fetch("/t/t1/api/agent/chats", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).chats.length;
  });
  assert.equal(await page.locator(`${P} [data-agm-menu="model"]`).isVisible(), true, "меню моделі видно до першого ходу");
  assert.equal(await page.locator(`${P} [data-agm-menu="mode"]`).isVisible(), true, "меню режиму видно до першого ходу");
  assert.equal(await chatsOf(), 0, "відкриття панелі чату не створює");
  await page.locator(`${P} [data-agm-menu="model"]`).click();
  const until = Date.now() + 8000;
  while (Date.now() < until && (await chatsOf()) !== 1) await page.waitForTimeout(100);
  assert.equal(await chatsOf(), 1, "перше відкриття меню створило чат");
  await page.keyboard.press("Escape");
  await field(page).fill("do it");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  assert.ok((await page.textContent(`${P} .agc-msg--agent`)).trim().length > 0);
  await page.waitForSelector(`${P} .agc-user`);
  assert.equal(await field(page).inputValue(), "", "текст очищено після відправки");
  assert.equal(page.__warns.filter((w) => /seam/.test(w)).length, 1, "шов тест-режиму: одне попередження в консолі на завантаження сторінки");
  assert.equal(await page.locator(`${P} .agc-rt`).count(), 0, "готове середовище картки не показує (шов тексту не має)");
  assert.deepEqual(page.__errors, []);
});

test("2: дозволи — цикл по всіх картках сценарію: лише запропоновані кнопки, кожну закрито, хід завершується", async (t) => {
  const { page } = await boot(t, PERM_PORT_BASE, "perm_two_writes");
  await openInside(page);
  await field(page).fill("run it");
  await send(page).click();
  const open = `${P} .agc-card--perm:not(:has(.agc-card__done))`;
  let answered = 0;
  for (let i = 0; i < 8; i++) {
    const card = page.locator(open).first();
    try { await card.waitFor({ timeout: i === 0 ? 20000 : 6000 }); } catch { break; }
    const kinds = await card.locator("[data-agm-act='perm']").evaluateAll((els) => els.map((e) => e.dataset.option));
    assert.ok(kinds.length > 0 && kinds.every((o) => ["allow_once", "allow_always", "reject_once"].includes(o)), kinds.join());
    const request = await card.getAttribute("data-request");           // `card` — вибірка «ще не закрита»: після кліку вона вже інша, тож далі тримаємось id запиту
    await card.locator(`[data-option="${kinds.includes("reject_once") && i % 2 ? "reject_once" : "allow_once"}"]`).click();
    await page.locator(`${P} .agc-card--perm[data-request="${request}"] .agc-card__done`).waitFor({ timeout: 10000 });
    answered += 1;
  }
  assert.ok(answered >= 2, `картки пройдено: ${answered}`);
  assert.equal(await page.locator(open).count(), 0, "незакритих карток не лишилось");
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("3: питання — картка з двома питаннями (одне з вибором, одне з кількома), «Відповісти» не йде, поки не відповіли на обидва; тоді картка закрита", async (t) => {
  const { page } = await boot(t, ASK_PORT_BASE, "ask");
  await openInside(page);
  await field(page).fill("ask me");
  await send(page).click();
  const card = page.locator(`${P} .agc-card--ask`).first();
  await card.waitFor({ timeout: 20000 });
  await card.locator('input[type="radio"]').first().check();
  await page.evaluate(() => window.__dcAgmChat());                 // перемальовка чату (так діє будь-яка подія потоку): недообраний варіант її переживає
  assert.equal(await card.locator('input[type="radio"]').first().isChecked(), true, "вибір радіо не зник після перемальовки чату");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/answer$/.test(new URL(r.url()).pathname)) posts.push(JSON.parse(r.postData())); });
  await card.locator('[data-agm-act="ask-accept"]').click();       // друге питання без відповіді: сервер відхилив би, тож запит не йде, лишається один рядок
  await page.waitForTimeout(600);
  assert.equal(posts.length, 0, "не на всі питання відповіли: запиту нема");
  assert.match(await page.locator(`${P} .agc-turn--err`).textContent(), /Дайте відповідь на кожне питання/);
  await card.locator('input[type="checkbox"]').first().check();
  await card.locator('[data-agm-act="ask-accept"]').click();
  await page.waitForFunction(() => true);
  await card.locator(".agc-card__done").waitFor({ timeout: 10000 });
  assert.equal(posts.length, 1);
  assert.deepEqual(Object.keys(posts[0].answers), ["question_0", "question_1"], "ключі як в A1 `build_answers`");
  assert.equal(posts[0].answers.question_0, "accent", "значення — підпис варіанта");
  assert.deepEqual(posts[0].answers.question_1, ["header"]);
  assert.deepEqual(page.__errors, []);
});

test("4: «Зовні» ховає чат, вкладка «Відкриті» показує картки, «Чат» повертає; в «Огляді» способів нема", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).getAttribute("aria-checked"), "true");
  await page.click(`${P} [data-agm="tabs"] [data-value="open"]`);
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "open");
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).isVisible(), false, "на вкладці «Відкриті» композера не видно");
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true);
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await page.waitForSelector(`${P} [data-agm="composer"]`, { state: "visible" });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && !document.querySelector('#agent-panel [data-agm="tabs"]'));
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true, "«Зовні» — звичайна панель правок");
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await page.waitForSelector(`${P} [data-agm="composer"]`);
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "в «Огляді» агента «Тут» нема");
  assert.deepEqual(page.__errors, []);
});

test("5: застарілий токен — кожна відправка отримує 403 ui-token: один запит, один тост із дією, жодного автоперезавантаження; після «Оновити сторінку» усе працює", async (t) => {
  const { page } = await boot(t, TOKEN_PORT_BASE, "turn_text");
  await openInside(page);
  const sends = [];
  let navs = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
  await page.route("**/api/agent/send", async (route) => {
    sends.push(route.request().headers()["x-deai-ui"]);
    await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ ok: false, error: "ui-token" }) });
  });
  await field(page).fill("again");
  await field(page).press("Enter");                                 // Enter без Shift відправляє (`replyKey` з `enterSends`)
  const toast = page.locator(".ds-toasts .ds-toast");
  await toast.waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);                                  // жодного другого запиту й жодного тихого повтору
  assert.equal(sends.length, 1, "рівно один запит: токен застарів, повторювати нічого");
  assert.equal(await toast.count(), 1, "один тост");
  assert.match(await toast.textContent(), /оновіть сторінку/i);
  assert.equal(await toast.locator('[data-ds-toast="action"]').textContent().then((x) => x.trim()), "Оновити сторінку");
  assert.equal(navs, 0, "сторінку само не перезавантажено (у полі може бути текст)");
  assert.equal(await field(page).inputValue(), "again", "текст у полі лишився");
  await page.unroute("**/api/agent/send");
  await page.evaluate(() => { window.__beforeReload = true; });
  await toast.locator('[data-ds-toast="action"]').click();         // «Оновити сторінку» → location.reload(): нова навігація несе свіжий токен
  await page.waitForFunction(() => window.__beforeReload === undefined, null, { timeout: 15000 });   // сторінка справді перезавантажилась (мітка зникла)
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await openInside(page);
  await field(page).fill("after reload");
  await field(page).press("Enter");
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  assert.equal(page.__errors.filter((e) => !/ui-token/.test(e)).length, 0, "інших помилок сторінки нема");
});

test("6: ізоляція — після зупинки сервера нащадків підробного claude немає", async (t) => {
  const { server, page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  const pid = server.child.pid;
  const kids = () => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
    .filter((l) => /fake_claude\.py/.test(l) && new RegExp(`^\\s*\\d+\\s+${pid}\\s`).test(l));
  assert.ok(kids().length >= 1, "поки сервер живий, підробний claude — його дитина");
  /* A2 Task 6: SIGTERM і SIGHUP — нормальний вихід сервера (дітей зупиняє `atexit`); підробний claude, чий батько зник, виходить сам (код 96) — тому чекаємо, а не припускаємо. */
  await stop(server.child);
  let left = kids();
  for (let i = 0; i < 40 && left.length; i++) { await new Promise((r) => setTimeout(r, 250)); left = kids(); }
  assert.deepEqual(left, [], "після зупинки сервера нащадків claude не лишилось");
});

test("7: меню режиму — пункт шле один запит config, меню закривається, підписи режимів наші (без bypass)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi");
  await send(page).click();
  const trigger = page.locator(`${P} [data-agm-menu="mode"]`);
  await trigger.waitFor({ timeout: 20000 });
  // Меню видно від самого початку (F-2), а кінець ходу перемальовує композер і закрив би відкрите меню: чекаємо кінця ходу, потім відкриваємо.
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await trigger.click();
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  const labels = await menu.locator(".ds-menu__label").allTextContents();
  assert.deepEqual(labels, ["Питати", "Правки", "План", "Авто"], "наші підписи, без bypassPermissions");
  await menu.locator('[data-value="plan"]').click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await page.waitForTimeout(800);
  assert.equal(posts.length, 1, "рівно один запит config на один клік по пункту");
  assert.deepEqual(JSON.parse(posts[0]), { chat: JSON.parse(posts[0]).chat, configId: "mode", value: "plan" });
  assert.deepEqual(page.__errors, []);
});

test("8: перемикання задачі — чат попередньої зникає, відправка йде маршрутом нової", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("from t1");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  await goTask(page, "t2");
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-user").length === 0, null, { timeout: 10000 });
  assert.deepEqual(await page.evaluate(() => window.__dcAgm()), { key: "studio|t2", task: "t2", way: "inside" }, "контролер під ключем «простір|задача» нової задачі (I1)");
  const urls = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) urls.push(new URL(r.url()).pathname); });
  await field(page).fill("from t2");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  assert.deepEqual(urls, ["/t/t2/api/agent/send"], "відправка пішла маршрутом ПОТОЧНОЇ задачі");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1, "у чаті лише повідомлення нової задачі");
  assert.deepEqual(page.__errors, []);
});

test("9: пін, залишений у «Тут», сам лягає в пачку (чип із ×); × лишає його відкритим коментарем і вдруге не додає; на острівці він не «чекає агента»", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  const chips = page.locator(`${P} [data-agm-act="batch-remove"]`);
  assert.equal(await chips.count(), 0, "пачка порожня, чипів нема");
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  await addPin(page, "Перша правка", Math.round(h1.y - box.y + h1.height / 2));      // клік по заголовку макета: пін має елемент, до якого прив'язується
  await chips.first().waitFor({ timeout: 15000 });
  /* Carry-over 14: маркер піна в рамці є — це НЕ прогалина A3. Шар коментатора живе в shadow-DOM (`[data-comment-layer]`), тому `querySelectorAll` зі сторінки його не бачить, а локатор Playwright бачить.
     Маркера нема лише в піна, поставленого в порожнє місце сторінки (без елемента, до якого прив'язати), — так само й поза режимом «Тут»; решта цього тесту ставить саме такі піни. */
  await page.locator("#frame").contentFrame().locator("[data-comment-layer] .pin:not(.draft)").first().waitFor({ state: "attached", timeout: 10000 });
  await addPin(page, "Друга правка", 160);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 2, null, { timeout: 15000 });
  assert.equal((await batchOf(page)).length, 2, "сервер тримає обидва піни в пачці");
  assert.match((await chips.first().textContent()), /Перша правка/);
  assert.match((await page.locator(`${P} [data-agm-act="send"]`).getAttribute("aria-label")), /2$/, "число пачки всередині кнопки");
  assert.equal((await page.locator(`${P} [data-agm-act="send"] .ds-btn__label`).textContent()).trim(), "2");
  const counter = (want, timeout = 10000) => page.waitForFunction(([sel, w]) => document.querySelector(sel)?.textContent.trim() === w, [`${COUNTER} .ds-badge`, want], { timeout });
  await counter("0", 3000);                                      // піни в пачці не рахуються «очікує агента»
  await chips.first().click();                                   // × на першому чипі
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 1);
  assert.equal((await batchOf(page)).length, 1);
  await page.click(`${P} [data-agm="tabs"] [data-value="open"]`);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]').length === 2);
  await counter("1");                                            // знятий з пачки пін знову «чекає агента»
  await page.waitForTimeout(1500);
  assert.equal((await batchOf(page)).length, 1, "× не відміняється наступним знімком коментарів");
  await persisted(page, "Друга правка");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  // the panel repaints right after a tab switch; the focus only counts once it stays on the field
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="chat"]')?.getAttribute("aria-checked") === "true");
  for (let i = 0; i < 20; i++) {
    await field(page).focus();
    await page.waitForTimeout(150);
    if (await page.evaluate(() => document.activeElement?.classList?.contains("ds-reply__ta"))) break;
  }
  await field(page).press("Enter");                              // Enter у ПОРОЖНЬОМУ полі відправляє пачку (перехоплювач, `attachReplyField` без тексту мовчить)
  await page.waitForSelector(`${P} .agc-ubr`, { timeout: 12000 });
  assert.match(await page.locator(`${P} .agc-ubr__t`).first().textContent(), /Друга правка/, "повідомлення дизайнера показує піни рядками з текстом");
  const back = page.locator(`${P} .agc-res--back`);
  await back.waitFor({ timeout: 20000 });                        // підроблений агент пін не закрив: він повертається в пачку з «Повторити»
  assert.match(await back.textContent(), /Повернуто в пачку/);
  await back.locator('[data-agm-act="retry"]').waitFor();
  assert.equal((await batchOf(page)).length, 1, "повернений пін знову в пачці");
  assert.deepEqual(page.__errors, []);
});

test("13: сторінку перезавантажили, поки агент чекає дозволу: відкрита картка лишається одна (кільце потоку й рядок чату `pending` її не дублюють); відповідь доходить, хід завершується", async (t) => {
  const { page } = await boot(t, PERM_PORT_BASE, "long_perm");
  await openInside(page);
  await field(page).fill("write it");
  await send(page).click();
  const open = `${P} .agc-card--perm:not(:has(.agc-card__done))`;
  await page.locator(open).first().waitFor({ timeout: 20000 });
  const request = await page.locator(open).first().getAttribute("data-request");
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await openInside(page);
  const card = page.locator(`${P} .agc-card--perm[data-request="${request}"]`);
  await card.waitFor({ timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-card--perm`).count(), 1, "одна картка: рядок чату й кільце потоку не дублюють її");
  await card.locator('[data-option="allow_once"]').click();
  await card.locator(".agc-card__done").waitFor({ timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("14: фікстура герметична: завантаження сторінки не запускає `claude` (заглушка на початку `PATH` не викликана, домівка без `.claude`), рантайм каже `no-claude`, діалог «Підключити агента» не зʼявляється (carry-over 15, F-6)", async (t) => {
  const { page, server } = await boot(t, WAY_PORT_BASE, null, ["t1"], {}, { quiet: false });   // БЕЗ `quietAgentsOffer` і без шва: так відкривають сторінку всі старі тести
  await page.reload();                                                    // друге завантаження: саме на ньому спрацьовувала пропозиція
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(".cv-ask-scrim").count(), 0, "пропозиція «Підключити агента» не накриває сторінку");
  const calls = path.join(server.claudeBin, "calls.log");
  assert.equal(existsSync(calls) ? readFileSync(calls, "utf8") : "", "", "заглушка `claude` не викликана жодного разу: рантайм її навіть не шукав");
  assert.equal(existsSync(path.join(server.home, ".claude")), false, "тека `.claude` у домівці прогону не зʼявилась");
  assert.equal(existsSync(path.join(server.home, ".claude.json")), false);
  const state = await page.evaluate(async () => {                         // з сторінки: сервер вимагає `Origin` і токен оболонки
    const r = await fetch("/api/agent/runtime", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).state;
  });
  assert.equal(state, "no-claude", "стан задає шов фікстури, а не машина розробника");
  // заглушка — ПЕРША в `PATH` дочірнього процесу: `command -v claude` у такому `PATH` знаходить саме її (A1 `_find_claude_now` бере перший збіг із `PATH`)
  const found = spawnSync("sh", ["-c", "command -v claude"], { env: { PATH: server.childPath }, encoding: "utf8" }).stdout.trim();
  assert.equal(found, path.join(server.claudeBin, "claude"));
  assert.ok(server.childPath.startsWith(server.claudeBin + path.delimiter));
});

test("15: порожній шов, переданий явно, виконується саме так (не «правдивість»); сервер без ізоляції має тимчасову домівку `.deai`, а не справжню (F-5)", async (t) => {
  const { page, server } = await boot(t, WAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "" }, { quiet: true });
  const state = await page.evaluate(async () => {
    const r = await fetch("/api/agent/runtime?fresh=1", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).state;
  });
  assert.notEqual(state, "no-claude", "явний порожній шов не підміняється типовим: рантайм шукав `claude` — і знайшов заглушку");
  const calls = path.join(server.claudeBin, "calls.log");
  assert.ok(existsSync(calls) && readFileSync(calls, "utf8").length > 0, "саме заглушка (а не справжній `claude`) відповіла на пошук");
  const { dir } = taskFixture({ html: (title) => `<!DOCTYPE html><html><body><h1>${title}</h1></body></html>` });
  const saved = process.env.DEAI_HOME;
  delete process.env.DEAI_HOME;                                           // як запуск без `DEAI_HOME`: сервер без ізоляції мусить дістати тимчасову домівку, а не успадкувати чужу
  let legacy;
  try { legacy = await startServer(dir, { portBase: WAY_PORT_BASE }); } finally { if (saved !== undefined) process.env.DEAI_HOME = saved; }   // без `spaces`/`liga`/`supabase`/`machine`
  t.after(() => stop(legacy.child));
  assert.ok(path.resolve(legacy.deaiHome).startsWith(path.resolve(tmpdir())) || path.resolve(legacy.deaiHome).startsWith("/private" + path.resolve(tmpdir())), "домівка `.deai` — у тимчасовій теці");
  assert.notEqual(path.resolve(legacy.deaiHome), path.resolve(os.homedir(), ".deai"), "це не справжній `~/.deai`");
  assert.ok(existsSync(legacy.deaiHome) && readdirSync(legacy.deaiHome).length > 0, "сервер справді пише в цю домівку");
});

test("10: середовище не готове — «Тут» не вимкнено, замість чату й поля стоїть картка рантайму; команда входу лежить у картці й копіюється; «Перевірити знову» перечитує", async (t) => {
  const { page, context } = await boot(t, WAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "not-logged-in" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await openInsideRaw(page);
  const card = page.locator(`${P} .agc-rt`);
  await card.waitFor({ timeout: 15000 });
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), false, "«Тут» не вимикається");
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "поля відправки нема, поки середовище не готове");
  assert.match(await card.textContent(), /claude auth login/, "команда входу в картці");
  await page.locator(`${P} [data-agm-act="rt-copy"]`).click();
  const until = Date.now() + 5000;                                 // опит у Node: `waitForFunction` з async-предикатом не чекає проміса
  let clip = "";
  while (Date.now() < until && clip !== "claude auth login") { clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => "")); if (clip !== "claude auth login") await page.waitForTimeout(100); }
  assert.equal(clip, "claude auth login", "команду входу скопійовано в буфер");
  assert.doesNotMatch(await card.textContent(), /not-logged-in|logged-out|ENOENT/, "сирих кодів стану в картці нема");
  const rechecks = [];
  page.on("request", (r) => { if (/\/api\/agent\/runtime/.test(r.url())) rechecks.push(r.url()); });
  await page.locator(`${P} [data-agm-act="rt-recheck"]`).click();
  await page.waitForFunction(() => true);
  await page.waitForTimeout(800);
  assert.ok(rechecks.length >= 1, "«Перевірити знову» питає рантайм");
  assert.deepEqual(page.__errors, []);
});

test("11: фокус чи скоуп у «Тут» вмикає вкладку статусу — вибір піна в макеті показує його картку без ручного перемикання", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  await addPin(page, "Скоуп-пін", 60);
  await page.locator(`${P} [data-agm-act="batch-remove"]`).first().waitFor({ timeout: 15000 });
  await persisted(page, "Скоуп-пін");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="chat"]')?.getAttribute("aria-checked") === "true");
  const id = await page.evaluate(() => window.__dcCmtSnap()?.comments?.find((c) => /Скоуп-пін/.test(c.text))?.id);
  assert.ok(id, "пін у знімку коментарів оболонки");
  await page.evaluate((pin) => document.querySelector("#frame").contentWindow.eval(`parent.postMessage({ type: "dc-comments", ev: "select", id: ${JSON.stringify(pin)} }, location.origin)`), id);   // той самий лист, що шле шар коментатора при виборі піна
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="open"]')?.getAttribute("aria-checked") === "true", null, { timeout: 8000 });
  await page.waitForSelector(`${P} .ag-it[data-src="pin"]`, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
});

test("12: збій завантаження чатів — картка з «Перевірити знову», не порожній чат; після відновлення мережі чат зʼявляється", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await page.route(/\/t\/[^/]+\/api\/agent\/chats/, (route) => route.abort());
  await page.reload();                                             // контролер створюється при вході на задачу: нове читання чатів упирається в обрив
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();                             // спосіб невідомий (чати не прочитано) — «Зовні»: рядок помилки мусить бути видно й там
  const again = page.locator(`${P} [data-agm-act="rt-recheck"]`);
  await again.waitFor({ timeout: 25000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "без чатів поля нема");
  await page.unroute(/\/t\/[^/]+\/api\/agent\/chats/);
  await again.click();
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля: справжній `~/.deai` не зʼявився і не змінився
