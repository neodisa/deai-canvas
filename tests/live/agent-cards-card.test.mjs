/**
 * Відкрита картка й запит агента в переліку — у справжньому браузері з підробним `claude`:
 *   1 картка в роботі відкривається своєю розмовою: голова з «До карток», поле з номером коментаря, «↑» вимкнена з причиною; Esc вертає в перелік і фокус
 *   2 дозвіл відповідається прямо в картці; «Завжди» за правкою — за інструментом
 *   3 питання: вибране переживає опит, відповідь іде розмові картки
 *   4 картка, що повернулась: у розмові видно хід, дописане поле шле картку знову
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { boot, openInsideRaw, addPin, persisted, field, send, P } from "./_agent-kit.mjs";
import { guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 27700;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const rowOf = (page, text) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: text });
async function handed(t, port, scenario, text) {
  const { page } = await boot(browser, t, port, scenario);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, text, 80);
  await persisted(page, text);
  await rowOf(page, text).locator("[data-card-send]").click();
  return page;
}

test("1: картка в роботі відкривається своєю розмовою; дописане тримає сервер і × його забирає; Esc вертає в перелік і фокус на заголовок", async (t) => {
  const page = await handed(t, PORT_BASE, "long", "Альфа");
  await page.waitForFunction(() => /працює/.test(document.querySelector("#agent-panel .ag-body .ag-w")?.textContent ?? ""), null, { timeout: 20000 });
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await page.waitForFunction(() => /start/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 20000 });
  assert.equal(await field(page).getAttribute("placeholder"), "Відповісти по коментарю 1");
  await field(page).fill("ще слово");
  await send(page).click();                                                  // картка в роботі: слова тримає сервер
  await page.waitForFunction(() => /ще слово/.test(document.querySelector("#agent-panel .agc-kept")?.textContent ?? ""), null, { timeout: 20000 });
  assert.equal(await field(page).inputValue(), "");
  await page.locator(`${P} .agc-kept button`).click();
  await page.locator(`${P} .agc-kept`).waitFor({ state: "detached", timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="tabs"]`).count(), 0);
  await field(page).press("Escape");
  await page.waitForSelector(`${P} [data-agm="tabs"]`);
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 0);
  await page.waitForFunction(() => document.activeElement?.matches("#agent-panel button.ag-t"), null, { timeout: 5000 });
  assert.deepEqual(page.__errors, []);
});

test("2: дозвіл відповідається прямо в картці переліку", async (t) => {
  const page = await handed(t, PORT_BASE + 100, "perm_write", "Бета");
  const row = rowOf(page, "Бета");
  await row.locator(".agc-card--perm").waitFor({ timeout: 20000 });
  assert.equal(await row.locator('[data-option="allow_always"]').getAttribute("data-tip"), "Завжди для цього");
  assert.equal(await page.evaluate(() => { const p = document.querySelector("#agent-panel").getBoundingClientRect(); return [...document.querySelectorAll("#agent-panel .ag-it .agc-card button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; }); }), true, "кнопки запиту не виходять за панель");
  await page.waitForTimeout(700);
  await row.locator('[data-option="allow_once"]').click();
  await row.locator(".agc-card--perm").waitFor({ state: "detached", timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 0, "клік у запиті картку не відкриває");
  assert.deepEqual(page.__errors, []);
});

test("3: питання — вибране переживає опит, відповідь іде розмові картки", async (t) => {
  const page = await handed(t, PORT_BASE + 200, "ask", "Гама");
  const row = rowOf(page, "Гама");
  await row.locator(".agc-card--ask").waitFor({ timeout: 20000 });
  for (const fs of await row.locator("fieldset").all()) await fs.locator(".agc-opt").first().click();
  await page.waitForTimeout(2500);
  assert.equal(await row.locator("input:checked").count(), await row.locator("fieldset").count());
  await row.locator('[data-agm-act="ask-accept"]').click();
  await row.locator(".agc-card--ask").waitFor({ state: "detached", timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("4: картка, що повернулась, показує хід і шле дописане разом із собою", async (t) => {
  const page = await handed(t, PORT_BASE + 300, "two_turns", "Дельта");
  await rowOf(page, "Дельта").locator("[data-card-send]").waitFor({ state: "attached", timeout: 30000 });
  await rowOf(page, "Дельта").locator("button.ag-t").click();
  await page.waitForFunction(() => /one/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 20000 });
  await field(page).fill("ще раз, будь ласка");
  await send(page).click();
  await page.waitForFunction(() => /two/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await field(page).inputValue(), "");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
