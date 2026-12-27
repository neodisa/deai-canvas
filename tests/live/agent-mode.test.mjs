/**
 * Режим агента «Тут» (A3, панель) проти ПІДРОБНОГО `claude` з A1 (stream-json): жодного справжнього `claude` чи мережі. Кожен тест піднімає ізольовану
 * машину (`startServer(…, { spaces })`: тимчасові `HOME` і `DEAI_HOME`, інакше шов `DEAI_AGENT_CLAUDE_CMD` ігнорується й під ногами був би справжній
 * `~/.deai`) і відкриває `/app/` звичайного простору з однією задачею.
 *   1 хід: у порожньому полі «Напишіть агенту», «Відправити» вимкнено без тексту → текст → «Працює…» → відповідь сценарію, службові рядки в «Деталях»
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
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { VIEW, guardRealDeai, quietAgentsOffer, stop, waitBarReady } from "./_spaces-kit.mjs";
import { addToChat, toChat, COUNTER, MODE, MOCKUP, P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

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

test("1: хід — порожнє поле каже «Напишіть агенту», «Відправити» вмикається текстом, відповідь сценарію в чаті, службові рядки згорнуті", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await field(page).getAttribute("placeholder"), "Напишіть агенту");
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

const GUARD = 500;   // `GUARD_MS` карток (`app/island-cards.js`)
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
    await page.waitForTimeout(GUARD + 100);                            // після відповіді й зміни набору картки пів секунди не приймають кліку (13d)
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

test("4: «Зовні» ховає чат і вкладки; у «Тут» вкладка «Картки» показує картки без поля, «Чат» повертає; у «Огляді» ті самі способи й композер", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).getAttribute("aria-checked"), "true");
  await page.click(`${P} [data-agm="tabs"] [data-value="cards"]`);
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "cards");
  assert.equal(await field(page).isVisible(), false, "на «Картках» поля нема");
  assert.equal(await page.locator(`${P} [data-agm-menu="mode"]`).isVisible(), true, "режим і модель лишаються внизу");
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true);
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await field(page).waitFor({ state: "visible" });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && !document.querySelector('#agent-panel [data-agm="tabs"]'));
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true, "«Зовні» — звичайна панель правок");
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await page.waitForSelector(`${P} [data-agm="composer"]`);
  const tab = await page.locator("#agent-panel").getAttribute("data-agc-tab");
  await page.click(MODE("overview"));
  await page.waitForSelector(`${MODE("overview")}[aria-pressed="true"]`);
  await page.waitForTimeout(500);
  assert.equal(await page.locator(`${P} [data-agm="ways"]`).count(), 1, "крок 6: спосіб той самий у всіх видах");
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).count(), 1, "і композер «Тут»");
  assert.equal(await page.locator("#agent-panel").getAttribute("data-agc-tab"), tab, "вкладка та сама, що в «Макеті»");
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

test("9: пін, залишений у «Тут», сам у поле чату не лягає; «Додати в чат» ставить чип із ×; × лишає його відкритим коментарем і вдруге не додає", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  const chips = page.locator(`${P} [data-agm-act="batch-remove"]`);
  assert.equal(await chips.count(), 0, "пачка порожня, чипів нема");
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  await addPin(page, "Перша правка", Math.round(h1.y - box.y + h1.height / 2));      // клік по заголовку макета: пін має елемент, до якого прив'язується
  await persisted(page, "Перша правка");
  await page.waitForTimeout(1500);
  assert.equal(await chips.count(), 0, "сам у поле пін не лягає");
  await addToChat(page, "Перша правка");
  /* Carry-over 14: маркер піна в рамці є — це НЕ прогалина A3. Шар коментатора живе в shadow-DOM (`[data-comment-layer]`), тому `querySelectorAll` зі сторінки його не бачить, а локатор Playwright бачить.
     Маркера нема лише в піна, поставленого в порожнє місце сторінки (без елемента, до якого прив'язати), — так само й поза режимом «Тут»; решта цього тесту ставить саме такі піни. */
  await page.locator("#frame").contentFrame().locator("[data-comment-layer] .pin:not(.draft)").first().waitFor({ state: "attached", timeout: 10000 });
  await addPin(page, "Друга правка", 160);
  await persisted(page, "Друга правка");
  await addToChat(page, "Друга правка");
  assert.equal((await batchOf(page)).length, 2, "сервер тримає обидва піни в пачці");
  assert.match((await chips.first().getAttribute("aria-label")), /Перша правка/);   // B2a: × — окрема кнопка чипа (номер-бульбашка, початок тексту й ×), текст чипа в її назві
  assert.equal(await page.locator(`${P} [data-agm-act="send"]`).getAttribute("aria-label"), "Відправити", "числа на «↑» нема: піни видно чипами");
  assert.equal(await page.locator(`${P} [data-agm-act="send"] .ds-btn__label`).count(), 0);
  assert.equal(await page.locator('#hud [data-island="send"]').count(), 0, "панель відкрита — торця нема");
  await chips.first().click();                                   // × на першому чипі
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 1);
  assert.equal((await batchOf(page)).length, 1);
  await page.click(`${P} [data-agm="tabs"] [data-value="cards"]`);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]').length === 2);
  assert.match(await page.locator(`${P} [data-card-all]`).textContent(), /2/, "знятий чип лишається карткою з «↑»: віддати можна обидві");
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
  await page.waitForTimeout(GUARD + 100);
  await card.locator('[data-option="allow_once"]').click();
  await card.locator(".agc-card__done").waitFor({ timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("13b: довга розмова, перезавантаження з відкритим запитом: картка стоїть після повідомлення, що її викликало, і видна без прокрутки (H-1)", async (t) => {
  const para = (n) => ({ op: "text", chunks: [`Абзац ${n}: ` + "довгий рядок відповіді агента ".repeat(14)] });
  const write = { op: "tool", id: "toolu_1", name: "Write", input: { file_path: "<TASK>/a.css", content: "x" }, permission: true, result: "File created" };
  const { page } = await boot(t, PERM_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [Array.from({ length: 40 }, (_, i) => para(i + 1)), [write, { op: "wait" }]] }) });
  await openInside(page);
  await field(page).fill("long"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await field(page).fill("write it"); await send(page).click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  const placed = () => page.evaluate(() => {
    const chat = document.querySelector('#agent-panel [data-agm="chat"]'), card = chat.querySelector(".agc-card--perm");
    const said = [...chat.querySelectorAll("*")].filter((n) => !n.children.length && n.textContent.trim() === "write it").at(-1);
    const c = chat.getBoundingClientRect(), k = card.getBoundingClientRect();
    return { cards: chat.querySelectorAll(".agc-card--perm").length, afterMessage: !!said && !!(said.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING),
      seen: k.top >= c.top - 1 && k.bottom <= c.bottom + 1, long: chat.scrollHeight > chat.clientHeight + 200 };
  });
  const want = { cards: 1, afterMessage: true, seen: true, long: true };
  assert.deepEqual(await placed(), want, "до перезавантаження");
  for (let i = 1; i <= 3; i += 1) {
    await page.reload();
    await page.waitForSelector(COUNTER, { timeout: 15000 });
    await openInside(page);
    await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
    await page.getByText("Абзац 40:").first().waitFor({ state: "attached", timeout: 20000 });
    await page.waitForTimeout(700);                        // потік дочитано, усе домальовано
    assert.deepEqual(await placed(), want, `після перезавантаження ${i}`);
  }
  assert.deepEqual(page.__errors, []);
});

test("13c: чат тримає місце читача: угорі він лишається після вкладки «Картки» й перемальовки за нею, унизу — лишається внизу, хоч поле під ним росте (ревʼю H, K-3)", async (t) => {
  const para = (n) => ({ op: "text", chunks: [`Абзац ${n}: ` + "довгий рядок відповіді агента ".repeat(14)] });
  const { page } = await boot(t, PERM_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [Array.from({ length: 30 }, (_, i) => para(i + 1))] }) });
  await openInside(page);
  await field(page).fill("long"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  const at = () => page.evaluate(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return { top: Math.round(c.scrollTop), left: Math.round(c.scrollHeight - c.scrollTop - c.clientHeight), h: c.clientHeight }; });
  const tab = (v) => page.locator(`${P} [data-agm="tabs"] [data-value="${v}"]`).click();
  const away = async () => {
    await tab("cards"); await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="chat"]').clientHeight);
    await page.evaluate(() => window.__dcAgmChat());                              // агент пише далі, поки вкладка чужа
    await tab("chat"); await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="chat"]').clientHeight > 0); await page.waitForTimeout(300);
  };
  assert.ok((await at()).left <= 1, "після ходу — унизу");
  await away(); assert.ok((await at()).left <= 1, "був унизу — і лишився");
  const low = (await at()).h;
  await field(page).fill("рядок\n".repeat(6)); await page.waitForTimeout(300);
  const grown = await at();
  assert.ok(grown.h < low - 20, `поле виросло, чат нижчий: ${low} → ${grown.h}`); assert.ok(grown.left <= 1, `останній рядок видно: ${grown.left}`);
  await field(page).fill(""); await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('#agent-panel [data-agm="chat"]').scrollTop = 500; }); await page.waitForTimeout(200);
  await away(); assert.equal((await at()).top, 500, "читав вище — місце не загублено");
  await field(page).fill("рядок\n".repeat(6)); await page.waitForTimeout(300);
  assert.equal((await at()).top, 500, "і ріст поля його не зсуває");
  assert.deepEqual(page.__errors, []);
});

test("13d: подвійний клік по «Дозволити» в панелі дозволяє ОДНУ команду, хоч наступна картка стає під той самий курсор (ревʼю H2)", async (t) => {
  const { page } = await boot(t, PERM_PORT_BASE, "perm_two_writes");
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST" && /allow_once/.test(r.postData() ?? "")) sent.push(r.postData()); });
  await openInside(page);
  await field(page).fill("write"); await send(page).click();
  const allow = page.locator(`${P} .agc-card--perm:not(:has(.agc-card__done)) [data-option="allow_once"]`);
  await allow.first().waitFor({ timeout: 20000 });
  const first = await allow.first().evaluate((b) => b.closest("[data-request]").dataset.request);
  await page.waitForTimeout(600);
  await allow.first().click();
  await page.waitForFunction((r) => { const c = [...document.querySelectorAll("#agent-panel .agc-card--perm")].find((x) => !x.querySelector(".agc-card__done")); return !!c && c.dataset.request !== r && !!c.querySelector("[data-option]"); }, first, { timeout: 15000, polling: "raf" });
  await allow.first().evaluate((b) => b.click());                                  // друга картка щойно стала під курсор
  await page.waitForTimeout(250);
  const early = sent.length;
  assert.equal(early, 1, `наосліп дозволено: ${early}`);
  await page.waitForTimeout(500);
  await allow.first().click();
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-card--perm .agc-card__done").length === 2, null, { timeout: 15000 });
  assert.equal(sent.length, 2, "після утримання — звичайний клік");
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

test("11: фокус чи скоуп у «Тут» вмикає «Картки» — вибір піна в макеті показує його картку без ручного перемикання", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  await addPin(page, "Скоуп-пін", 60);
  await persisted(page, "Скоуп-пін");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="chat"]')?.getAttribute("aria-checked") === "true");
  const id = await page.evaluate(() => window.__dcCmtSnap()?.comments?.find((c) => /Скоуп-пін/.test(c.text))?.id);
  assert.ok(id, "пін у знімку коментарів оболонки");
  await page.evaluate((pin) => document.querySelector("#frame").contentWindow.eval(`parent.postMessage({ type: "dc-comments", ev: "select", id: ${JSON.stringify(pin)} }, location.origin)`), id);   // той самий лист, що шле шар коментатора при виборі піна
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="cards"]')?.getAttribute("aria-checked") === "true", null, { timeout: 8000 });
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
  await page.waitForSelector(`${P} [data-agm="tabs"]`, { timeout: 20000 });
  await toChat(page);
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
});

/* ── Phase C (fixes of the Task 10 review): the shell glue in app.js ─────────────────────────────── */
const FAKE_DOC = (doc) => {                                         // власний сценарій підробного `claude` (JSON) замість названого
  const dir = mkdtempSync(path.join(tmpdir(), "deai-a3-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], json.loads(sys.argv[3])), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(doc)], { encoding: "utf8" }).trim();
};
/* Запити до агента цієї задачі. `/api/agent/asks` не рахується: це опит усієї машини для бейджа Dock, він іде своїм кроком у будь-якому способі й екрані. */
const agentReqs = (page) => { const reqs = []; page.on("request", (r) => { if (/\/api\/agent\//.test(r.url()) && new URL(r.url()).pathname !== "/api/agent/asks") reqs.push(`${r.method()} ${new URL(r.url()).pathname}`); }); return reqs; };
const turnDone = (page) => page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 20000 });
const chatCount = (page, task) => page.evaluate(async (tk) => {
  const r = await fetch(`/t/${tk}/api/agent/chats`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
  return (await r.json()).chats.length;
}, task);

test("17: підтвердження видалення розмови стосується свого контролера й чату: задачу перемкнули, поки діалог відкритий, — запиту delete нема, обидві розмови на місці (C-I1)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("from t1"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await goTask(page, "t2");
  await field(page).fill("from t2"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await goTask(page, "t1");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/chat$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  // кнопка «Видалити» живе в рядку помилки `gone`; вузол з тим самим `data-agm-act` у хості проходить ТІЄЮ САМОЮ делегованою дорогою
  await page.evaluate(() => { const b = document.createElement("button"); b.setAttribute("data-agm-act", "chat-delete-ask"); b.textContent = "x"; document.querySelector('#agent-panel [data-agm="chat"]').append(b); b.click(); });   // вузол і клік — в одному кроці: перемальовка чату не встигає його зняти
  await page.waitForSelector(".cv-ask [data-a='ok']");
  await page.evaluate(() => {                                       // перемикання задачі при відкритому діалозі (клік у DOM: підкладка діалогу перехоплює вказівник)
    document.querySelector('#tabs [data-act="home"]').click();
  });
  await page.waitForSelector('#tasks-home .th-card[data-id="t2"]');
  await page.evaluate(() => document.querySelector('#tasks-home .th-card[data-id="t2"]').click());
  await page.waitForFunction(() => window.__dcAgm?.()?.task === "t2", null, { timeout: 15000 });
  await page.locator(".cv-ask [data-a='ok']").click();
  await page.waitForTimeout(1200);
  assert.deepEqual(posts.filter((p) => /delete/.test(p)), [], "видалення не пішло: діалог питав про іншу розмову");
  assert.equal(await chatCount(page, "t1"), 1, "розмова першої задачі на місці");
  assert.equal(await chatCount(page, "t2"), 1, "розмова другої задачі на місці");
  assert.deepEqual(page.__errors, []);
});

test("18: непослана чернетка переживає «Огляд» і перемикання задачі туди й назад — лише в памʼяті сторінки (C-I2)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await field(page).fill("чернетка, яку не послано");
  await page.click(MODE("overview"));
  await page.waitForSelector(`${MODE("overview")}[aria-pressed="true"]`);
  await page.waitForTimeout(500);
  assert.equal(await field(page).inputValue(), "чернетка, яку не послано", "в «Огляді» чернетка в тому самому полі");
  await page.click(MODE("layout"));
  await openInside(page);
  assert.equal(await field(page).inputValue(), "чернетка, яку не послано", "після «Огляду» чернетка на місці");
  assert.equal(await send(page).isDisabled(), false, "і «Відправити» вмикається нею");
  await goTask(page, "t2");
  await goTask(page, "t1");
  assert.equal(await field(page).inputValue(), "чернетка, яку не послано", "після перемикання задачі туди й назад");
  /* B2a (S5): чернетка живе в памʼяті сторінки та в `sessionStorage` вкладки (ключ `dc-agm-draft:`; перезавантаження її повертає, а надісланий текст — ні); у постійне сховище (`localStorage`) вона не потрапляє. */
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  assert.equal(stored.includes("чернетка"), false, "у постійне сховище браузера чернетка не пишеться");
  assert.deepEqual(page.__errors, []);
});

test("19: клавіатурний фокус на сегменті вкладок статусу переживає перемальовку шапки (C-I4)", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  const tabs = `${P} [data-agm="tabs"]`;
  await page.locator(`${tabs} [data-value="chat"]`).focus();
  const onSegment = (want) => page.evaluate((w) => { const a = document.activeElement; return !!a?.closest?.('#agent-panel [data-agm="tabs"]') && a.classList.contains("ds-seg__item") && a.dataset.value === w; }, want);
  const mark = () => page.evaluate(() => { window.__oldSeg = document.activeElement; });
  const repainted = () => page.waitForFunction(() => window.__oldSeg && !window.__oldSeg.isConnected, null, { timeout: 8000 });   // шапку перемальовано: старий вузол знято з DOM
  await mark();
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "cards", null, { timeout: 8000 });
  await repainted();
  assert.equal(await onSegment("cards"), true, "після ArrowLeft фокус на пункті «Картки»");
  await mark();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "chat", null, { timeout: 8000 });
  await repainted();
  assert.equal(await onSegment("chat"), true, "і назад на «Чат»");
  assert.deepEqual(page.__errors, []);
});

test("20: фокус на кнопці меню переживає перемальовку композера (кінець ходу), а вибір пункту з клавіатури лишає його на кнопці (C-I4)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "slow_turn");
  await openInside(page);
  const trigger = page.locator(`${P} [data-agm-menu="mode"]`);
  const onTrigger = () => page.evaluate(() => !!document.activeElement?.matches?.('#agent-panel [data-agm-menu="mode"]'));
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-work`, { timeout: 20000 });
  await trigger.focus();                                            // фокус на кнопці меню, поки йде хід: його кінець перемалює композер
  assert.equal(await onTrigger(), true);
  const mark = () => page.evaluate(() => { window.__oldTrg = document.querySelector('#agent-panel [data-agm-menu="mode"]'); });
  const repainted = () => page.waitForFunction(() => window.__oldTrg && !window.__oldTrg.isConnected, null, { timeout: 8000 });   // композер перемальовано: старий вузол знято з DOM
  await mark();
  await turnDone(page);
  await repainted();
  assert.equal(await onTrigger(), true, "після перемальовки композера фокус на кнопці меню, а не на body");
  await page.keyboard.press("Enter");                               // відкриття меню з клавіатури, вибір пункту — теж
  await mark();
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  await menu.locator('[data-value="plan"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await repainted();
  assert.equal(await onTrigger(), true, "після вибору пункту з клавіатури фокус на кнопці меню");
  assert.deepEqual(page.__errors, []);
});

test("21: композиція IME, що не скінчилась (поле зняли), не глушить композер після «Зовні» й назад (C-M2; види поле вже не знімають)", async (t) => {
  const { page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).focus();
  await page.evaluate(() => document.querySelector("#agent-panel .ds-reply__ta").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);                                    // поле знімають посеред композиції
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]'), null, { timeout: 10000 });
  await openInside(page);
  await field(page).fill("hi");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  assert.equal(await field(page).inputValue(), "", "композер перемальовано після відправки (поле очищено)");
  assert.deepEqual(page.__errors, []);
});

test("22: повторне відкриття панелі показує чат прокрученим до кінця (C-M5)", async (t) => {
  const para = (n) => ({ op: "text", chunks: [`Абзац ${n}: ` + "довгий рядок відповіді агента ".repeat(14)] });
  const { page } = await boot(t, TURN_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [Array.from({ length: 40 }, (_, i) => para(i + 1))] }) });
  await openInside(page);
  await field(page).fill("long"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  const atEnd = () => page.evaluate(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return { over: c.scrollHeight > c.clientHeight + 200, bottom: c.scrollHeight - c.scrollTop - c.clientHeight < 8 }; });
  await page.waitForFunction(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return c.scrollHeight > c.clientHeight + 200; }, null, { timeout: 10000 });
  assert.deepEqual(await atEnd(), { over: true, bottom: true }, "після ходу чат внизу");
  await page.locator(COUNTER).click();
  await page.locator(P).waitFor({ state: "hidden" });
  await page.locator(COUNTER).click();
  await page.locator(P).waitFor({ state: "visible" });
  await page.waitForTimeout(500);
  assert.deepEqual(await atEnd(), { over: true, bottom: true }, "після закриття й відкриття панелі останній рядок на виду");
  assert.deepEqual(page.__errors, []);
});

test("23: застарілий токен на першому читанні чатів: рядок «оновіть сторінку» видно навіть у «Зовні», без «Перевірити знову» й без нових запитів (C-M3b)", async (t) => {
  const { page } = await boot(t, TOKEN_PORT_BASE, "turn_text");
  await page.route(/\/t\/[^/]+\/api\/agent\/chats/, (route) => route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ ok: false, error: "ui-token" }) }));
  const reqs = agentReqs(page);
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();
  const line = page.locator(`${P} .agc-turn--err`);
  await line.waitFor({ state: "visible", timeout: 12000 });
  assert.match(await line.textContent(), /оновіть сторінку/i);
  assert.equal(await page.locator(`${P} [data-agm-act="rt-recheck"]`).count(), 0, "картки повтору нема: токен повтором не лікується");
  await page.waitForTimeout(800);
  const seen = reqs.length;
  await page.waitForTimeout(3000);
  assert.equal(reqs.length, seen, `нових запитів до агента нема: ${reqs.slice(seen).join()}`);
});

test("24: Shift+Enter вставляє новий рядок і нічого не відправляє", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) posts.push(1); });
  await field(page).fill("перший");
  await field(page).press("Shift+Enter");
  await field(page).pressSequentially("другий");
  await page.waitForTimeout(700);
  assert.equal(await field(page).inputValue(), "перший\nдругий");
  assert.equal(posts.length, 0, "запиту send нема");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("25: два швидкі Enter дають рівно один запит send", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await field(page).fill("once");
  await field(page).focus();
  await Promise.all([page.keyboard.press("Enter"), page.keyboard.press("Enter")]);
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.waitForTimeout(800);
  assert.equal(posts.length, 1, "один запит на два Enter");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("26: у «Зовні» потік не відкривається; читаються лише перелік карток і пачка", async (t) => {
  const { page, context } = await boot(t, WAY_PORT_BASE, "turn_text");
  await context.addInitScript(() => { window.__es = 0; const E = window.EventSource; window.EventSource = class extends E { constructor(...a) { super(...a); window.__es += 1; } }; });
  await page.reload();
  await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P} [data-agm="ways"]`, { timeout: 15000 });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && window.__dcAgm?.()?.way === "outside");
  await page.waitForTimeout(1200);
  const reqs = agentReqs(page);
  const es = await page.evaluate(() => window.__es);
  // опит пачки живе на `paintClaude` (його викликає зміна стану Claude чи лист каналу бейджа): б'ємо в нього явно, інакше без зміни стану опит не настає ніколи
  await page.evaluate(() => { const ch = new BroadcastChannel("deai-canvas-badge"); ch.postMessage("tick"); setTimeout(() => ch.close(), 1000); });
  await page.waitForTimeout(3500);
  assert.deepEqual(reqs.filter((r) => !/^GET \/t\/t1\/api\/agent\/(batch|cards)$/.test(r)), [], "у «Зовні» з агентських — лише читання переліку карток і пачки");
  assert.equal(await page.evaluate(() => window.__es), es, "нових EventSource нема");
  assert.deepEqual(page.__errors, []);
});

test("27: «Огляд» не питає агента частіше, ніж «Макет», і нічого нового", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  await page.waitForTimeout(1500);
  const reqs = agentReqs(page);
  const window_ = async () => { const n = reqs.length; await page.waitForTimeout(12000); return reqs.slice(n); };
  const layout = await window_();
  await page.click(MODE("overview"));
  await page.waitForSelector(`${MODE("overview")}[aria-pressed="true"]`);
  await page.waitForTimeout(1500);
  const overview = await window_();
  assert.deepEqual(overview.filter((r) => !layout.includes(r) && r !== "GET /api/agent/asks"), [], "нових маршрутів нема");
  assert.ok(overview.length <= layout.length + 2, `не частіше: ${JSON.stringify(layout)} проти ${JSON.stringify(overview)}`);
  assert.deepEqual(page.__errors, []);
});

test("28: у неявному просторі (без шару просторів) запитів до /api/agent/ нема", async (t) => {
  const { dir } = taskFixture({ html: MOCKUP });
  const legacy = await startServer(dir, { portBase: WAY_PORT_BASE, env: { DEAI_HOME: "", HOME: mkdtempSync(path.join(tmpdir(), "deai-a3-home-")) } });   // `DC_TASKS_FILE` без `DEAI_HOME` — шар просторів вимкнено: неявний простір (`spaceNow()` без `path`)
  t.after(() => stop(legacy.child));
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  await quietAgentsOffer(context);                                  // пропозиція «Підключити агента» не накриває сторінку (як у `boot`)
  const page = await context.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  const reqs = agentReqs(page);
  await page.goto(`${legacy.url}/app/`);
  await waitBarReady(page, 15000);
  assert.equal((await (await fetch(`${legacy.url}/api/spaces`)).json()).off, true, "шар просторів справді вимкнено");
  await page.locator(COUNTER).click();
  await page.waitForTimeout(6500);
  assert.deepEqual(reqs, [], "без простору «Тут» не пропонується й агента не питають");
  assert.deepEqual(page.__errors, []);
});

test("29: розмітка в тексті агента лишається текстом: кнопка з data-agm-act не зʼявляється, клік по ній нічого не робить", async (t) => {
  const evil = '<button data-agm-act="chat-delete-ask" id="evil">x</button><img src=x onerror="window.__pwn=1">';
  const { page } = await boot(t, TURN_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [[{ op: "text", chunks: [`Привіт ${evil} кінець`] }]] }) });
  await openInside(page);
  await field(page).fill("go"); await send(page).click();
  const msg = page.locator(`${P} .agc-msg--agent`);
  await msg.waitFor({ timeout: 20000 }); await turnDone(page);
  assert.ok((await msg.textContent()).includes("<button"), "розмітка надрукована як текст");
  assert.equal(await page.locator(`${P} #evil, ${P} [data-agm-act="chat-delete-ask"]`).count(), 0, "справжньої кнопки нема");
  assert.equal(await page.locator(`${P} .agc-msg--agent img`).count(), 0);
  await msg.click({ position: { x: 20, y: 10 } });
  await page.waitForTimeout(600);
  assert.equal(await page.locator(".cv-ask").count(), 0, "діалог видалення не відкрився");
  assert.equal(await page.evaluate(() => window.__pwn), undefined);
  assert.deepEqual(page.__errors, []);
});


test("30: композиція IME, що не скінчилась, не глушить композер і після «Зовні» (хост замінено, поле зняли) (C-M2)", async (t) => {
  const { page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).focus();
  await page.evaluate(() => document.querySelector("#agent-panel .ds-reply__ta").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && window.__dcAgm?.()?.way === "outside");
  await openInside(page);
  await field(page).fill("hi");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  assert.equal(await field(page).inputValue(), "", "композер перемальовано після відправки (поле очищено)");
  assert.deepEqual(page.__errors, []);
});

test("31: вибір пункту меню режиму з клавіатури (ArrowDown, Enter) шле рівно один запит config (a11y); мишею — теж один (тест 7)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));   // кінець ходу перемалював композер за подією: дочекатися кадру, а не спати
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await page.locator(`${P} [data-agm-menu="mode"]`).focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  /* Меню видно раніше, ніж його `toggle` (асинхронний) переносить фокус на перший пункт: стрілка, що прийшла в це вікно, їде з кнопки й знову відкриває меню з першого пункту — послідовність зсувається (причина збою 3 з 100 прогонів). Чекаємо фокуса на пункті. */
  await page.waitForFunction(() => !!document.activeElement?.closest?.("#agent-panel #agc-menu-mode"), null, { timeout: 5000 });
  const onValue = () => page.evaluate(() => document.activeElement?.dataset?.value ?? null);
  for (let i = 0; i < 4 && (await onValue()) !== "plan"; i++) await page.keyboard.press("ArrowDown");
  assert.equal(await onValue(), "plan", "фокус на пункті «План»");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await page.waitForTimeout(900);
  assert.equal(posts.length, 1, "рівно один запит config на один вибір з клавіатури");
  assert.equal(JSON.parse(posts[0]).value, "plan");
  assert.equal(JSON.parse(posts[0]).configId, "mode");
  assert.deepEqual(page.__errors, []);
});

test("32: текст, що саме відправляється, не стає чернеткою: перемкнули в «Огляд» і назад посеред відправки — поле порожнє, повідомлення одне", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "slow_turn", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("перше");
  let release; const gate = new Promise((r) => { release = r; });
  let held = false; const sends = [];
  await page.route("**/api/agent/send", async (route) => { held = true; sends.push(1); await gate; await route.continue(); });
  await send(page).click();
  await page.waitForFunction(() => true);
  const until = Date.now() + 8000;
  while (!held && Date.now() < until) await page.waitForTimeout(50);
  assert.equal(held, true, "запит відправки утримано: відправка триває");
  const midway = await field(page).inputValue();
  await page.click(MODE("overview"));
  await page.waitForSelector(`${MODE("overview")}[aria-pressed="true"]`);
  await page.waitForTimeout(500);
  assert.equal(await field(page).inputValue(), midway, "посеред відправки «Огляд» показує те саме поле, що «Макет»");
  await page.click(MODE("layout"));
  await goTask(page, "t2");                                           // контролер задачі знімається й створюється знову: чернетку читають зі сховища
  await goTask(page, "t1");
  assert.equal(await field(page).inputValue(), "", "відправлюваний текст не став чернеткою");
  release();                                                        // маршрут лишається: після `gate` він лише пропускає запити
  await openInside(page);
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.waitForTimeout(600);
  assert.equal(await field(page).inputValue(), "", "відправлений текст у поле не повернувся");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1, "у чаті одне повідомлення дизайнера");
  assert.equal(sends.length, 1, "один запит відправки");
  assert.deepEqual(page.__errors, []);
});

test("33: чернетка видаленої задачі не оживає, коли її повертають з кошика", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await goTask(page, "t2");
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await field(page).fill("чернетка видаленої");
  await goTask(page, "t1");                                         // вихід із t2 зберігає чернетку під ключем `studio|t2`
  await page.click('#tabs [data-act="home"]');
  const card = '#tasks-home .th-card[data-id="t2"]';
  await page.waitForSelector(card);
  await page.focus(card);
  await page.keyboard.press("Delete");
  await page.waitForSelector(`${card} .cfm-yes`);
  await page.click(`${card} .cfm-yes`);
  await page.waitForSelector('#cv-toast.show [data-act="undo"]');
  await page.click('#cv-toast [data-act="undo"]');
  await page.waitForSelector(card);
  await goTask(page, "t2");
  assert.equal(await field(page).inputValue(), "", "чернетка видаленої й повернутої задачі не повернулась");
  assert.deepEqual(page.__errors, []);
});

test("34: підтвердження видалення стосується свого ЧАТУ: поки діалог відкритий, розмову замінили на сервері й контролер це побачив — запиту delete нема, нова розмова на місці (C-I1)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  const call = (body) => page.evaluate(async (b) => {
    const r = await fetch("/t/t1/api/agent/chat", { method: "POST", headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "", "Content-Type": "application/json" }, body: JSON.stringify(b) });
    return r.json();
  }, body);
  const chats = () => page.evaluate(async () => (await (await fetch("/t/t1/api/agent/chats", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } })).json()));
  const before = await chats();
  const oldId = before.current;
  assert.ok(oldId, "є поточна розмова");
  await page.evaluate(() => { const b = document.createElement("button"); b.setAttribute("data-agm-act", "chat-delete-ask"); b.textContent = "x"; document.querySelector('#agent-panel [data-agm="chat"]').append(b); b.click(); });
  await page.waitForSelector(".cv-ask [data-a='ok']");
  await call({ action: "delete", chat: oldId });                    // «друге вікно» замінило розмову: стару видалено, нову створено
  const fresh = await call({ action: "new" });
  const newId = fresh.chat.id;
  assert.notEqual(newId, oldId);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/chat$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  // контролер дізнається про зміну, коли його запит упирається в зниклу розмову: відправка з кроком у DOM (підкладка діалогу перехоплює вказівник)
  await page.evaluate(() => { const ta = document.querySelector("#agent-panel .ds-reply__ta"); ta.value = "again"; ta.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector('#agent-panel [data-agm-act="send"]').click(); });
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-user").length === 0, null, { timeout: 10000 });
  await page.locator(".cv-ask [data-a='ok']").click();
  await page.waitForTimeout(1200);
  assert.deepEqual(posts.filter((p) => /delete/.test(p)), [], "видалення не пішло: діалог питав про розмову, якої вже нема");
  assert.equal((await chats()).chats.some((c) => c.id === newId), true, "нова розмова на місці");
  assert.deepEqual(page.__errors, []);
});

test("35: меню режиму, відкрите з клавіатури, поки агент працює, переживає кінець ходу (J1): те саме меню, фокус на «План»; Esc доганяє відкладену перемальовку, Enter шле рівно один запит config", async (t) => {
  const turn = [{ op: "text", chunks: ["x"] }, { op: "sleep", s: 2.5 }];
  const { page } = await boot(t, MENU_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [turn, turn] }) });
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  const onValue = () => page.evaluate(() => document.activeElement?.dataset?.value ?? null);
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const composerIdle = () => page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm-act="cancel"]') && !!document.querySelector('#agent-panel [data-agm-act="send"]'), null, { timeout: 8000 });
  /** Хід іде; меню режиму відкрито з клавіатури на «План»; хід закінчується сам — його кінець перемальовує чат і композер. */
  const menuAcrossTurnEnd = async () => {
    await field(page).fill("hi"); await send(page).click();
    await page.waitForSelector(`${P} .agc-work`, { timeout: 20000 });
    await page.locator(`${P} [data-agm-menu="mode"]`).focus();
    await page.keyboard.press("ArrowDown");
    await page.locator(`${P} #agc-menu-mode`).waitFor({ state: "visible" });
    await page.waitForFunction(() => !!document.activeElement?.closest?.("#agent-panel #agc-menu-mode"), null, { timeout: 5000 });   // `toggle` переносить фокус на пункт асинхронно
    for (let i = 0; i < 4 && (await onValue()) !== "plan"; i++) await page.keyboard.press("ArrowDown");
    assert.equal(await onValue(), "plan", "фокус на пункті «План»");
    await page.evaluate(() => { window.__oldMenu = document.querySelector("#agent-panel #agc-menu-mode"); });
    assert.equal(await page.locator(`${P} .agc-work`).count(), 1, "хід ще йде, поки меню відкрите (передумова)");
    await turnDone(page);
    await frames();
    assert.equal(await page.evaluate(() => window.__oldMenu.isConnected && window.__oldMenu.matches(":popover-open")), true, "кінець ходу не знищив відкрите меню");
    assert.equal(await onValue(), "plan", "фокус лишився на пункті меню");
  };
  await menuAcrossTurnEnd();
  await page.keyboard.press("Escape");                              // закриття без вибору: відкладена перемальовка виконується
  await page.waitForFunction(() => window.__oldMenu && !window.__oldMenu.isConnected, null, { timeout: 5000 });
  await composerIdle();                                              // композер показує стан після ходу: «Зупинити» зникла, «Відправити» є
  assert.deepEqual(posts, [], "Esc нічого не шле");
  await menuAcrossTurnEnd();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__oldMenu && !window.__oldMenu.isConnected, null, { timeout: 5000 });
  await composerIdle();
  await page.waitForTimeout(600);
  assert.equal(posts.length, 1, "рівно один запит config на один вибір");
  assert.equal(JSON.parse(posts[0]).value, "plan");
  assert.deepEqual(page.__errors, []);
});

test("36: дві вкладки в «Тут» вміщуються в панель: лічильник карток ненульовий, сегмент у межах вмісту панелі, жоден підпис не обрізано (J2)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await page.evaluate(async () => {                                  // справжня розмітка смуги з лічильниками у два знаки (гірший випадок), справжній CSS панелі
    const m = await import("/app/agent-views.js");
    document.querySelector("#agent-panel .agc-statusbar").innerHTML = m.statusHTML({ tab: "chat", counts: { count: 12 } });
  });
  const m = await page.evaluate(() => {
    const panel = document.querySelector("#agent-panel");
    const bar = panel.querySelector(".agc-statusbar");
    const seg = bar.querySelector(".ds-seg");
    const cs = getComputedStyle(bar);
    const pr = panel.getBoundingClientRect(), br = bar.getBoundingClientRect(), sr = seg.getBoundingClientRect();
    const items = [...seg.querySelectorAll(".ds-seg__item")].map((i) => ({ value: i.dataset.value, badge: i.querySelector(".ds-badge")?.textContent.trim() ?? null, sw: i.scrollWidth, cw: i.clientWidth,
      labelClipped: [...i.querySelectorAll("span")].some((x) => x.scrollWidth > x.clientWidth + 0.5) }));
    return { panelL: pr.left, panelR: pr.right, innerL: br.left + parseFloat(cs.paddingLeft), innerR: br.right - parseFloat(cs.paddingRight), segL: sr.left, segR: sr.right, segW: sr.width, items };
  });
  assert.deepEqual(m.items.map((i) => i.badge), ["12", null], "лічильник у «Картках»; у «Чат» його нема");
  assert.ok(m.segL >= m.innerL - 0.5 && m.segR <= m.innerR + 0.5, `сегмент у межах вмісту панелі: ${JSON.stringify({ segL: m.segL, segR: m.segR, innerL: m.innerL, innerR: m.innerR })}`);
  assert.ok(m.segL >= m.panelL && m.segR <= m.panelR, "і в межах самої панелі");
  for (const i of m.items) assert.ok(i.sw <= i.cw + 0.5 && !i.labelClipped, `підпис «${i.value}» не обрізано: ${JSON.stringify(i)}`);
  assert.deepEqual(page.__errors, []);
});

test("37: пошук, набраний на вкладці «Чат», переносить на «Картки» (і показує збіг із «Готових»); без збігів — теж «Картки»; очищення назад не вертає (J3)", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  const tabOn = (v) => page.waitForFunction((x) => document.querySelector(`#agent-panel [data-agm="tabs"] [data-value="${x}"]`)?.getAttribute("aria-checked") === "true", v, { timeout: 8000 });
  await addPin(page, "Альфа-пін", 60);
  await persisted(page, "Альфа-пін");
  await addPin(page, "Омега-пін", 160);
  await persisted(page, "Омега-пін");
  await page.click(`${P} [data-agm="tabs"] [data-value="cards"]`);
  const omega = page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Омега-пін" });
  await omega.waitFor({ timeout: 8000 });
  await omega.hover();
  await omega.locator("[data-close]").click();                       // «Омега» закрито: вона готова, «Альфа» відкрита
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="cards"] .ds-badge')?.textContent.trim() === "1", null, { timeout: 8000 });
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("Альфа");
  await tabOn("cards");
  await page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Альфа-пін" }).waitFor({ timeout: 8000 });
  assert.equal(await page.locator(`${P} .ag-q`).evaluate((e) => document.activeElement === e), true, "поле пошуку лишилось у фокусі: набір триває");
  await page.locator(`${P} .ag-q`).press("Escape");                  // очищення запиту
  await page.waitForTimeout(300);
  await tabOn("cards");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("Омега");
  await tabOn("cards");
  await page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Омега-пін" }).waitFor({ timeout: 8000 });
  await page.locator(`${P} .ag-q`).press("Escape");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("нічого-такого");
  await tabOn("cards");                                               // збігів нема ніде: все одно «Картки»
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля: справжній `~/.deai` не зʼявився і не змінився
