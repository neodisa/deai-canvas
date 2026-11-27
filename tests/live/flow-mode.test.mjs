/**
 * Режим «Флоу» в оболонці (Flow 2а, T13c-1 — каркас): стан трьох режимів, адреса `m=f`/`fl=`, `dc-mode`, порожній `#flow-root`,
 * ⌥M між «Макетом» і останнім режимом полотна, коментарі у «Флоу» вимкнені. Наповнення полотна — T13c-2/T13c-3.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 56500;
const VIEW = { width: 1400, height: 900 };
const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

async function openApp(browser, url) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForSelector('[data-act="mode"][data-val="flow"]');
  return page;
}
const flowBtn = (page) => page.locator('[data-act="mode"][data-val="flow"]');
const pressedIs = (page, v) => page.waitForFunction((x) => document.querySelector(`[data-act="mode"][data-val="${x}"]`)?.getAttribute("aria-pressed") === "true", v);

test("режим «Флоу» в оболонці", async (t) => {
  const { dir } = taskFixture({ html: PAGE, pages: ["holovna", "poshuk"] });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("клік «Флоу»: m=f в адресі, #flow-root видно, #canvas і рамка приховані; reload лишає «Флоу»", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForFunction(() => /m=f/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /v=flow|m=o/);
    assert.equal(await page.locator("#flow-root").isVisible(), true);
    assert.equal(await page.locator("#flow-head").count(), 1);
    assert.equal(await page.locator("#canvas").isVisible(), false);
    assert.equal(await page.locator("#stage").isVisible(), false);
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "true");
    await page.close();
  });

  await t.test("старе посилання m=o&v=flow відкриває «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.goto(`${url}/app/#m=o&v=flow`);
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    assert.match(await page.evaluate(() => location.hash), /m=f/);
    await page.close();
  });

  await t.test("dc-mode читається ЛИШЕ при порожній адресі: «Макет» з місцем в адресі reload не міняє", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "flow"));
    await page.goto(`${url}/app/#it=it1&p=holovna`);
    await page.reload();
    await page.waitForSelector("#bar");
    await pressedIs(page, "layout");
    assert.doesNotMatch(await page.evaluate(() => location.hash), /m=f/, "dc-mode не мав перебити адресу");
    assert.equal(await page.locator("#flow-root").isVisible(), false);
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "false");
    await page.close();
  });

  await t.test("порожня адреса + dc-mode=flow → «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "flow"));
    await page.goto(`${url}/app/`);
    await page.evaluate(() => history.replaceState(null, "", location.pathname));   // перший render міг уже записати місце в адресу
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    assert.match(await page.evaluate(() => location.hash), /m=f/);
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#canvas").isVisible(), false);
    await page.close();
  });

  await t.test("fl не переноситься з відкинутого посилання: невідома ітерація лишає m=f, але не fl", async () => {
    const page = await openApp(browser, url);
    await page.goto(`${url}/app/#it=ghost-it&m=f&fl=zzz`);
    await page.reload();
    await page.waitForSelector("#bar");
    const hash = await page.evaluate(() => location.hash);
    assert.match(hash, /m=f/);
    assert.doesNotMatch(hash, /fl=zzz/, "fl належить ітерації відкинутого посилання");
    await page.close();
  });

  await t.test("відкинуте посилання (інша задача при reload): m=f лишається, fl — ні", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => history.replaceState(null, "", "#t=no-such-task&it=it1&m=f&fl=zzz"));
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    await page.waitForFunction(() => /m=f/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=zzz/);
    await page.close();
  });

  await t.test("⌘K «Макет / Полотно»: з «Макета» веде в останній режим полотна («Флоу»)", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.removeItem("dc-mode"));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await pressedIs(page, "layout");
    await page.keyboard.press("Control+k");
    await page.locator("#palq").waitFor({ state: "visible" });
    await page.fill("#palq", "Полотно");
    await page.waitForFunction(() => document.querySelectorAll(".pal-it").length === 1, null, { timeout: 3000 });
    await page.keyboard.press("Enter");
    await pressedIs(page, "flow");
    await page.close();
  });

  await t.test("⌥M: з «Флоу» → «Макет» → знову «Флоу» (запамʼятований режим полотна); з «Огляду» → «Макет» → «Огляд»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.removeItem("dc-mode"));
    const altM = () => page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true })));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await altM(); await pressedIs(page, "layout");
    await altM(); await pressedIs(page, "flow");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await altM(); await pressedIs(page, "layout");
    await altM(); await pressedIs(page, "overview");
    await page.close();
  });

  await t.test("«Флоу» ↔ «Огляд» напряму: перемикач не ковтає перехід між режимами полотна", async () => {
    const page = await openApp(browser, url);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.locator("#flow-root").isVisible(), true);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await page.waitForSelector("#canvas:not([hidden])");
    assert.equal(await page.locator("#flow-root").isVisible(), false);
    await page.close();
  });

  await t.test("у «Флоу» C і кнопка «Коментарі» не відкривають панель; кнопка острівця disabled", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.keyboard.press("c");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 0);
    assert.equal(await page.locator('#isl-tools [data-act="comments"]').isDisabled(), true);
    await page.close();
  });

  await t.test("панель коментарів, відкрита в «Макеті», закривається при вході у «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.locator('#isl-tools [data-act="comments"]').click();
    await page.waitForSelector("#cmt-panel:not([hidden])");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 0);
    await page.close();
  });
});
