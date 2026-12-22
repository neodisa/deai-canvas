/**
 * Історія розмов і кільце контексту (C1) проти ПІДРОБНОГО `claude`. Тут лише те, що показує браузер; логіка — у `tests/agent-history.test.mjs`, `agent-elsewhere`, `agent-ring-ui`.
 *   1 кнопка в шапці → перелік; «Нова розмова»; відкрити стару; Escape; фокус
 *   2 видалення з клавіатури: питання, «Скасувати», «Видалити розмову», фокус на сусідній рядок
 *   3 картка дозволу під переліком — над острівцем; з іншої розмови — банер «Відкрити»
 *   4 кільце після ходу: назва, меню, «Стиснути зараз», «Стискати автоматично»
 *   5 Tab на кошик третього рядка переживає перемальовку переліку; подвійний клік по кошику нічого не робить крім питання
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { P, boot, field, openInside, send } from "./_agent-kit.mjs";

const LIST_PORT_BASE = 65200;
const DELETE_PORT_BASE = 65300;
const ASK_PORT_BASE = 65400;
const RING_PORT_BASE = 65100;
const FOCUS_PORT_BASE = 64400;
const PLACE_PORT_BASE = 58800;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const HIST = `${P} [data-agm-act="history"]`;
const LIST = `${P} .agc-hist`;
const rows = (page) => page.locator(`${LIST} .agc-hrow__b`);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-agm-act") || document.activeElement?.className || "");
async function say(page, text) {
  await field(page).fill(text);
  await send(page).click();
  await page.locator(`${P} .agc-msg--agent`).first().waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).waitFor({ state: "detached", timeout: 20000 });
}
async function newConversation(page) {
  await page.locator(HIST).click();
  await page.locator(`${LIST} [data-agm-act="chat-new"]`).click();
  await page.locator(LIST).waitFor({ state: "detached" });
}

test("1: перелік замість чату; «Нова розмова»; стара відкривається зі своєю історією; Escape вертає фокус на кнопку", async (t) => {
  const { page } = await boot(browser, t, LIST_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "перша розмова");
  await newConversation(page);
  assert.equal(await page.getByText("перша розмова").count(), 0, "чат нової розмови порожній");
  await say(page, "друга розмова");
  await page.locator(HIST).click();
  await page.locator(LIST).waitFor();
  assert.equal(await page.locator(HIST).getAttribute("aria-pressed"), "true");
  assert.equal(await focused(page), "history-back", "фокус — на «Назад»");
  assert.equal(await field(page).isVisible(), true, "композер лишається під переліком");
  assert.equal(await rows(page).count(), 2);
  assert.equal(await rows(page).first().getAttribute("aria-current"), "true");
  await rows(page).nth(1).click();
  await page.locator(LIST).waitFor({ state: "detached" });
  await page.getByText("перша розмова").first().waitFor({ timeout: 20000 });
  assert.equal(await page.getByText("друга розмова").count(), 0);
  await page.locator(HIST).click();
  await page.locator(LIST).waitFor();                                    // без цього «перелік зник» правдиве ще до того, як його намалювали
  assert.equal(await focused(page), "history-back");
  await page.keyboard.press("Escape");
  await page.locator(LIST).waitFor({ state: "detached" });
  assert.equal(await focused(page), "history");
  assert.equal(await page.locator(P).isVisible(), true, "Escape закрив перелік, а не панель");
  assert.deepEqual(page.__errors, []);
});

test("2: видалення з клавіатури — спершу питання, «Скасувати» в фокусі; після видалення фокус на сусідньому рядку", async (t) => {
  const { page } = await boot(browser, t, DELETE_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "одна");
  await newConversation(page);
  await say(page, "дві");
  await page.locator(HIST).click();
  const trash = page.locator(`${LIST} [data-agm-act="hist-del"]`).nth(1);
  await trash.focus();
  assert.equal(await trash.evaluate((el) => getComputedStyle(el).opacity), "1", "кошик видно з клавіатури");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} .cfm`).waitFor();
  assert.equal(await focused(page), "hist-del-no");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} .cfm`).waitFor({ state: "detached" });
  assert.equal(await focused(page), "hist-del");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} [data-agm-act="hist-del-yes"]`).click();
  await page.locator(`${LIST} .cfm`).waitFor({ state: "detached" });      // з відкритим питанням кнопка-рядок і так одна: рахувати рядки можна лише після нього
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 1, `${LIST} .agc-hrow__b`);
  assert.equal(await focused(page), "chat-open");
  assert.deepEqual(page.__errors, []);
});

test("3: запит лишається видимим: під переліком — над острівцем, з іншої розмови — банером «Відкрити»", async (t) => {
  const { page } = await boot(browser, t, ASK_PORT_BASE, "long_perm");
  await openInside(page);
  await field(page).fill("зміни файл");
  await send(page).click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  await page.locator(HIST).click();
  await page.locator(LIST).waitFor();
  await page.locator("#isl-cards .agc-card--perm").waitFor({ timeout: 10000 });
  await page.locator(`${LIST} [data-agm-act="chat-new"]`).click();
  const banner = page.locator(`${P} .agc-elsewhere`);
  await banner.waitFor({ timeout: 15000 });
  await banner.locator('[data-agm-act="chat-open"]').click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  await banner.waitFor({ state: "detached" });
  await page.locator(`${P} .agc-card--perm [data-option="reject_once"]`).click();
  assert.deepEqual(page.__errors, []);
});

test("4: кільце зʼявляється після відповіді; меню: відсоток, «Стиснути зараз», «Стискати автоматично»", async (t) => {
  const { page } = await boot(browser, t, RING_PORT_BASE, "turn_text");
  await openInside(page);
  const ring = page.locator(`${P} [data-agm-menu="ring"]`);
  assert.equal(await ring.count(), 0, "до першої відповіді кільця нема");
  await say(page, "привіт");
  await ring.waitFor();
  assert.match(await ring.getAttribute("aria-label"), /^Контекст заповнено на \d+%$/);
  const box = await ring.boundingBox();
  const mode = await page.locator(`${P} [data-agm-menu="mode"]`).boundingBox();
  assert.ok(box.x + box.width <= mode.x + 1, "лівіше кнопки режиму");
  await ring.click();
  const menu = page.locator(`${P} #agc-menu-ring`);
  await menu.locator('[role="menuitemcheckbox"]').click();
  await ring.click();
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-checked") === "false", `${P} #agc-menu-ring [role="menuitemcheckbox"]`);
  await menu.locator('[data-agm-act="shrink"]').click();
  await page.locator(`${P} .agc-sep`).waitFor({ timeout: 20000 });
  assert.equal(await ring.count(), 0, "після стиснення старе число не показується");
  assert.equal(await field(page).inputValue(), "");
  assert.deepEqual(page.__errors, []);
});

test("5: фокус на кошику третього рядка переживає перемальовку; другий клік подвійного кліку не влучає в іншу дію", async (t) => {
  const { page } = await boot(browser, t, FOCUS_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "одна");
  await newConversation(page);
  await say(page, "дві");
  await newConversation(page);
  await say(page, "три");
  await page.locator(HIST).click();
  const third = page.locator(`${LIST} [data-agm-act="hist-del"]`).nth(2);
  const id = await third.getAttribute("data-chat");
  await rows(page).nth(2).focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("data-chat")), id);
  await third.evaluate((el) => { el.dataset.mark = "1"; });
  const other = await page.context().newPage();                       // друге вікно пише в ту саму розмову: її події перемальовують перелік тут
  await other.goto(page.url());
  await openInside(other);
  await say(other, "з другого вікна");
  await page.waitForFunction((s) => !document.querySelector(`${s} [data-mark]`), LIST, { timeout: 20000 });
  assert.deepEqual(await page.evaluate(() => [document.activeElement.getAttribute("data-agm-act"), document.activeElement.getAttribute("data-chat")]), ["hist-del", id]);
  await third.dblclick();
  await page.locator(`${LIST} .cfm`).waitFor();
  assert.equal(await page.locator(LIST).count(), 1, "перелік лишився: другий клік нікуди не повів");
  assert.equal(await page.locator(`${LIST} .agc-hrow`).count(), 3, "і нічого не видалив");
  assert.equal(await page.locator(`${LIST} .cfm`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("6: місце читача в чаті переживає перелік; ріст поля не рухає переліку, а перелік не вирішує, де відкриється чат", async (t) => {
  const { page } = await boot(browser, t, PLACE_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "стара розмова");
  await newConversation(page);
  for (let i = 1; i <= 8; i += 1) {
    await field(page).fill(`довге повідомлення ${i} ` + "слово ".repeat(120));
    await send(page).click();
    await page.locator(`${P} [data-agm-act="cancel"]`).waitFor({ state: "detached", timeout: 20000 });
    await page.getByText(`довге повідомлення ${i} `).first().waitFor({ state: "attached", timeout: 20000 });
  }
  const at = () => page.evaluate(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return { top: Math.round(c.scrollTop), left: Math.round(c.scrollHeight - c.scrollTop - c.clientHeight), h: c.clientHeight, long: c.scrollHeight - c.clientHeight }; });
  const openList = async () => { await page.locator(HIST).click(); await page.locator(LIST).waitFor(); await rows(page).first().waitFor(); };
  const back = async () => { await page.locator(`${LIST} [data-agm-act="history-back"]`).click(); await page.locator(LIST).waitFor({ state: "detached" }); await page.waitForTimeout(300); };
  assert.ok((await at()).long > 700, `розмова довга: ${(await at()).long}`);
  await page.evaluate(() => { document.querySelector('#agent-panel [data-agm="chat"]').scrollTop = 300; }); await page.waitForTimeout(200);
  await openList();
  assert.equal((await at()).top, 0, "перелік — згори");
  const low = (await at()).h;
  await field(page).fill("рядок\n".repeat(6)); await page.waitForTimeout(300);
  assert.ok((await at()).h < low - 20, "поле виросло під переліком");
  assert.equal((await at()).top, 0, "перелік не поїхав");
  await field(page).fill(""); await page.waitForTimeout(300);
  await back();
  assert.equal((await at()).top, 300, "та сама розмова — там, де читали");
  await openList(); await rows(page).filter({ hasText: "стара розмова" }).click(); await page.locator(LIST).waitFor({ state: "detached" });
  await page.getByText("стара розмова").first().waitFor({ state: "attached" }); await page.waitForTimeout(300);
  await openList(); await rows(page).filter({ hasText: "довге повідомлення 1" }).click(); await page.locator(LIST).waitFor({ state: "detached" });
  await page.getByText("довге повідомлення 8 ").first().waitFor({ state: "attached" }); await page.waitForTimeout(500);
  assert.ok((await at()).left <= 1, `інша розмова — з кінця: ${(await at()).left}`);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
