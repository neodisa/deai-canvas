/**
 * Відкрита картка й переліки — те, що тримає лише справжній браузер:
 *   1 пілюля, коли картка питає дозвіл, відкриває саму картку, а не її розмову на «Чаті»
 *   2 своя відповідь на питання у відкритій картці: фокус, набране й виділене переживають зміну іншої картки; Esc із набраним лише знімає фокус
 *   3 перелік: клік у запиті картку не відкриває; вибране переживає перемальовку
 *   4 слова закритій картці: пін відкривається, і лише тоді віддача
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { COUNTER, boot, openInsideRaw, addPin, persisted, field, send, P } from "./_agent-kit.mjs";
import { guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 33100;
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
/** Інший коментар міняється (відповідь у його нитці): перелік карток нова ревізія, панель перемальовується; фокус і виділення не чіпаємо. */
async function anotherChanges(page, text) {
  await page.evaluate((text) => { const L = document.querySelector("#frame").contentWindow.CommentLayer; L.reply(L.snapshot().comments.find((c) => c.text === "Віта").id, text); }, text);
  await page.waitForTimeout(3500);
}

test("1: пілюля при запиті картки відкриває картку, а не її розмову на «Чаті»", async (t) => {
  const page = await handed(t, PORT_BASE, "perm_write", "Альфа");
  await rowOf(page, "Альфа").locator(".agc-card--perm").waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-ag="close"]`).click();
  await page.waitForSelector(P, { state: "hidden" });
  await page.waitForTimeout(3000);
  await page.locator(COUNTER).click();
  await page.locator(`${P} .agc-cardhead`).waitFor({ timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="tabs"]`).count(), 0);
  await page.waitForTimeout(800);
  await page.locator(`${P} .agc-chat [data-option="allow_once"]`).click();
  await page.locator(`${P} .agc-chat [data-option="allow_once"]`).waitFor({ state: "detached", timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("2: своя відповідь у відкритій картці переживає зміну іншої; Esc із набраним лише знімає фокус", async (t) => {
  const page = await handed(t, PORT_BASE + 100, "ask", "Бета");
  await rowOf(page, "Бета").locator(".agc-card--ask").waitFor({ timeout: 20000 });
  await addPin(page, "Віта", 220);
  await persisted(page, "Віта");
  await rowOf(page, "Бета").locator("button.ag-t").click();
  const custom = page.locator(`${P} .agc-chat .agc-custom`).first();
  await custom.waitFor({ timeout: 20000 });
  await custom.click();
  await custom.pressSequentially("мій");
  await anotherChanges(page, "раз");
  await page.keyboard.type(" колір");
  assert.equal(await custom.inputValue(), "мій колір", "фокус лишився в полі");
  await page.evaluate(() => { const l = document.querySelector("#agent-panel .agc-chat legend"); const r = document.createRange(); r.selectNodeContents(l); getSelection().removeAllRanges(); getSelection().addRange(r); });
  const picked = await page.evaluate(() => String(getSelection()));
  assert.notEqual(picked, "");
  await anotherChanges(page, "два");
  assert.equal(await page.evaluate(() => String(getSelection())), picked, "виділене не зникло");
  await custom.focus();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 1, "картка лишається відкритою");
  assert.equal(await custom.inputValue(), "мій колір");
  assert.equal(await page.evaluate(() => document.activeElement?.matches(".agc-custom")), false);
  await field(page).fill("чернетка");
  await field(page).press("Escape");
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("3: перелік: клік у запиті картку не відкриває; вибране переживає перемальовку", async (t) => {
  const page = await handed(t, PORT_BASE + 200, "ask", "Ера");
  const row = rowOf(page, "Ера");
  await row.locator(".agc-card--ask").waitFor({ timeout: 20000 });
  await row.locator("legend").first().click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 0);
  for (const fs of await row.locator("fieldset").all()) await fs.locator(".agc-opt").first().click();
  await addPin(page, "Жар", 220);
  await persisted(page, "Жар");
  await page.waitForTimeout(3500);
  assert.equal(await row.locator("input:checked").count(), await row.locator("fieldset").count());
  assert.deepEqual(page.__errors, []);
});

test("4: слова закритій картці відкривають пін і лише тоді йдуть", async (t) => {
  const page = await handed(t, PORT_BASE + 300, "two_turns", "Зоря");
  await rowOf(page, "Зоря").locator("[data-card-send]").waitFor({ state: "attached", timeout: 30000 });
  await rowOf(page, "Зоря").hover();
  await rowOf(page, "Зоря").locator("[data-close]").click();
  await page.locator(`${P} [data-ag="fold-done"]`).click();
  await rowOf(page, "Зоря").locator("button.ag-t").click();
  await field(page).waitFor();
  await field(page).fill("ще раз, будь ласка");
  const sent = [];
  page.on("response", (r) => { if (/\/agent\/cards\/send$/.test(new URL(r.url()).pathname)) sent.push(r.status()); });
  await send(page).click();
  await page.waitForFunction(() => document.querySelector("#agent-panel .ds-composer__field textarea")?.value === "", null, { timeout: 30000 });
  assert.deepEqual(sent, [200]);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
