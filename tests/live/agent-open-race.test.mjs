/**
 * Пілюля «Агент» до першого читання чатів (гонка за «нестабільними» тестами): поки спосіб і середовище невідомі, місце агента вгадати нема з чого. Натискання
 * запамʼятовується, пілюля натиснута, а агент відкривається там, де відкривається, щойно читання скінчиться. Кожен тест сам ТРИМАЄ (чи валить) відповідь,
 * тож гонка відтворюється щоразу, а не «коли машина повільна».
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { COUNTER, MODE, P, boot as bootKit } from "./_agent-kit.mjs";

const HERE_PORT_BASE = 39000;
const RUNTIME_PORT_BASE = 39100;
const OUTSIDE_PORT_BASE = 39200;
const FAIL_PORT_BASE = 39300;
const SLOW_PORT_BASE = 39400;
const AGAIN_PORT_BASE = 39500;
const BOOT_PORT_BASE = 39600;
const RETURN_PORT_BASE = 39700;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, port) => bootKit(browser, t, port, "turn_text", ["t1"], {}, { place: null });

const TOP = "#hud .ds-island__top";
const FIELD = '[data-agm="composer"] .ds-reply__ta';
const CHATS = /\/api\/agent\/chats(\?|$)/;
const RUNTIME = /\/api\/agent\/runtime(\?|$)/;
const pressed = (page) => page.locator(COUNTER).getAttribute("aria-pressed");
const panelShown = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden);
const nothingOpen = async (page) => ({ panel: await panelShown(page), top: await page.locator(TOP).count() });

/** Обрати спосіб і місце «над острівцем» та перезавантажити сторінку (спосіб зберігає сервер). */
async function prepare(page, way) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
  if (way === "outside") {
    await page.locator(COUNTER).click();                                   // місця ще нема — над острівцем
    await page.waitForSelector(`${TOP} ${FIELD}`);
    await page.locator('[data-agm-act="place"][data-place="panel"]').click();
    await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
    await page.waitForFunction(() => window.__dcAgm?.()?.way === "outside", null, { timeout: 10000 });
    await page.locator(COUNTER).click();
    await page.waitForSelector(P, { state: "hidden" });
  }
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
}

/** Відповіді за шаблоном чекають `release()`; `hit` — запит уже в дорозі. */
async function hold(page, pattern) {
  let release, seen;
  const gate = new Promise((r) => { release = r; });
  const hit = new Promise((r) => { seen = r; });
  await page.route(pattern, async (route) => { seen(); await gate; await route.continue(); });
  return { release, hit };
}
const reload = async (page) => { await page.reload(); await page.waitForSelector(COUNTER, { timeout: 15000 }); await page.waitForFunction(() => !!window.__dcAgm?.(), null, { timeout: 15000 }); };

test("«Тут»: натискання, поки чати не прочитані, чекає; пілюля натиснута; потім — композер над острівцем, не панель", async (t) => {
  const { page } = await boot(t, HERE_PORT_BASE);
  await prepare(page, "inside");
  const gate = await hold(page, CHATS);
  await reload(page);
  await gate.hit;
  await page.locator(COUNTER).click();
  assert.equal(await pressed(page), "true", "натискання видно одразу");
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 }, "поки спосіб невідомий, нічого не відкривається");
  gate.release();
  await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 });
  assert.equal(await panelShown(page), false);
  assert.equal(await pressed(page), "true");
  await page.waitForFunction(() => document.activeElement?.matches?.(".ds-reply__ta"), null, { timeout: 5000 });   // правила фокуса цього місця
  assert.deepEqual(page.__errors, []);
});

test("«Тут»: чати вже прочитані, а середовище ще ні — натискання чекає й середовища", async (t) => {
  const { page } = await boot(t, RUNTIME_PORT_BASE);
  await prepare(page, "inside");
  const gate = await hold(page, RUNTIME);
  await reload(page);
  await gate.hit;
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
  await page.locator(COUNTER).click();
  assert.equal(await pressed(page), "true");
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  gate.release();
  await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 });
  assert.equal(await panelShown(page), false);
  assert.deepEqual(page.__errors, []);
});

test("«Зовні»: натискання до читання чатів — картка над острівцем, не панель", async (t) => {
  const { page } = await boot(t, OUTSIDE_PORT_BASE);
  await prepare(page, "outside");
  const gate = await hold(page, CHATS);
  await reload(page);
  await gate.hit;
  await page.locator(COUNTER).click();
  assert.equal(await pressed(page), "true");
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  gate.release();
  await page.waitForSelector(`${TOP} .agc-own`, { timeout: 10000 });
  assert.equal(await panelShown(page), false);
  await page.waitForFunction(() => !!document.activeElement?.closest(".agc-own") && document.activeElement.tagName === "BUTTON", null, { timeout: 5000 });
  assert.deepEqual(page.__errors, []);
});

test("читання впало: відкривається панель із рядком помилки; коли читання згодом вдається, ніщо не переїжджає", async (t) => {
  const { page } = await boot(t, FAIL_PORT_BASE);
  await prepare(page, "inside");
  let fail = true, release;
  const gate = new Promise((r) => { release = r; });
  await page.route(CHATS, async (route) => {
    if (!fail) return route.continue();
    await gate;
    await route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' });
  });
  await reload(page);
  await page.locator(COUNTER).click();
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  release();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm-act="rt-recheck"]`, { timeout: 10000 });   // рядок помилки читання з «Перевірити знову»
  assert.equal(await page.locator(TOP).count(), 0);
  fail = false;
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 30000 });   // повтор читання вдався
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="tabs"]`, { timeout: 20000 });   // панель відкривається на «Картках»
  assert.equal(await page.locator(TOP).count(), 0, "агент лишився там, де відкрився");
});

test("читання довше за 1 с: відкривається панель, і пізня відповідь нічого не переносить", async (t) => {
  const { page } = await boot(t, SLOW_PORT_BASE);
  await prepare(page, "inside");
  const gate = await hold(page, CHATS);
  await reload(page);
  await gate.hit;
  const t0 = Date.now();
  await page.locator(COUNTER).click();
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 }, "спершу чекає");
  await page.waitForSelector(`${P}:not([hidden])`, { timeout: 5000 });
  assert.ok(Date.now() - t0 >= 900, "панель — не раніше за секунду");
  gate.release();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="tabs"]`, { timeout: 20000 });
  assert.equal(await page.locator(TOP).count(), 0);
  assert.equal(await panelShown(page), true);
  assert.deepEqual(page.__errors, []);
});

test("друге натискання (і Esc) скасовує те, що чекає: після читання нічого не відкривається", async (t) => {
  const { page } = await boot(t, AGAIN_PORT_BASE);
  await prepare(page, "inside");
  const gate = await hold(page, CHATS);
  await reload(page);
  await gate.hit;
  await page.locator(COUNTER).click();
  await page.locator(COUNTER).click();
  assert.equal(await pressed(page), "false", "друге натискання зняло");
  await page.locator(COUNTER).click();
  await page.keyboard.press("Escape");
  assert.equal(await pressed(page), "false", "Esc зняв");
  gate.release();
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
  await page.waitForTimeout(1500);                                          // і таймер очікування, і все, що могло б відкритися саме
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  assert.equal(await pressed(page), "false");
  assert.deepEqual(page.__errors, []);
});

test("натискання ще до даних задачі (простір невідомий, контролера нема) теж чекає", async (t) => {
  const { page } = await boot(t, BOOT_PORT_BASE);
  await prepare(page, "inside");
  const gate = await hold(page, /\/api\/task(\?|$)/);
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await gate.hit;
  await page.locator(COUNTER).click();
  assert.equal(await pressed(page), "true");
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  gate.release();
  await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 });
  assert.equal(await panelShown(page), false);
  assert.deepEqual(page.__errors, []);
});

test("назад у «Макет» з «Флоу»: контролер створюється наново й читає чати ще раз; ⌘K «Панель агента» в цю мить — картка над острівцем, а не панель", async (t) => {
  const { page } = await boot(t, RETURN_PORT_BASE);
  await prepare(page, "outside");
  await page.locator(MODE("flow")).click();
  await page.waitForSelector(`${MODE("flow")}[aria-pressed="true"]`);
  await page.waitForFunction(() => window.__dcAgm?.() === null, null, { timeout: 10000 });   // у «Флоу» контролера нема
  const gate = await hold(page, CHATS);
  await page.locator(MODE("layout")).click();
  await page.waitForSelector(`${MODE("layout")}[aria-pressed="true"]`);
  await gate.hit;                                                                            // нове читання після повернення
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible" });
  await page.fill("#palq", "Панель агента");
  await page.keyboard.press("Enter");
  assert.equal(await pressed(page), "true");
  assert.deepEqual(await nothingOpen(page), { panel: false, top: 0 });
  gate.release();
  await page.waitForSelector(`${TOP} .agc-own`, { timeout: 10000 });
  assert.equal(await panelShown(page), false);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
