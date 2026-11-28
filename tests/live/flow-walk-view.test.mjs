// Т-В8: панелька проходу `createWalkBar` — живо, на фікстурі полотна (`fixtures/flow-view.html`: `window.mkBar`, `window.calls`, `window.inset`).
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let browser, srv, base;
test.before(async () => {
  browser = await chromium.launch();
  srv = http.createServer(async (req, res) => {
    try {
      const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
      res.setHeader("Content-Type", TYPES[path.extname(p)] ?? "application/octet-stream");
      res.end(await readFile(p));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(async () => { await browser.close(); srv.close(); });

async function openBar() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.mkBar);
  await page.evaluate(() => window.mkBar());
  return page;
}
const MODEL = (over = {}) => ({ title: "Екран", counter: "Крок 2 з 5", canPrev: true, canNext: true, choices: [], openPage: null, openSub: null, ...over });

test("панелька: чипи лише на розвилці, клік по чипу кличе onPick(to); Далі вимкнено на кінці; назва — текстом", async () => {
  const page = await openBar();
  await page.evaluate(() => window.bar.show({ title: '<img src=x onerror="window.__xss=1">', counter: "Крок 3 з 5", canPrev: true, canNext: false,
    choices: [{ to: "t", label: "Так", main: false }, { to: "h", label: "Ні", main: true }], openPage: "home", openSub: null }));
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator('#flow-root img[src="x"]').count(), 0);
  assert.equal(await page.locator('.fv-walk [data-act="next"]').isDisabled(), true);
  assert.equal(await page.locator('.fv-walk [data-act="prev"]').isDisabled(), false);
  await page.locator('.fv-walk [data-pick="t"]').click();
  assert.deepEqual(await page.evaluate(() => window.calls), [["pick", "t"]]);
  assert.equal(await page.locator('.fv-walk [data-act="page"]').count(), 1);
  assert.equal(await page.locator('.fv-walk [data-act="sub"]').count(), 0);
  await page.close();
});

test("панелька: без розвилки чипів нема; кнопки кличуть свої гачки з аргументами; підфлоу замість макета", async () => {
  const page = await openBar();
  await page.evaluate((m) => window.bar.show(m), MODEL());
  assert.equal(await page.locator(".fv-walk [data-pick]").count(), 0);
  await page.evaluate((m) => window.bar.show(m), MODEL({ choices: [{ to: "t", label: "Так", main: true }] }));
  assert.equal(await page.locator(".fv-walk [data-pick]").count(), 0, "один вибір — не розвилка");
  await page.locator('.fv-walk [data-act="prev"]').click();
  await page.locator('.fv-walk [data-act="next"]').click();
  await page.locator('.fv-walk [data-act="close"]').click();
  await page.evaluate((m) => window.bar.show(m), MODEL({ openPage: "home" }));
  await page.locator('.fv-walk [data-act="page"]').click();
  await page.evaluate((m) => window.bar.show(m), MODEL({ openSub: "g" }));
  assert.equal(await page.locator('.fv-walk [data-act="page"]').count(), 0);
  await page.locator('.fv-walk [data-act="sub"]').click();
  assert.deepEqual(await page.evaluate(() => window.calls), [["prev"], ["next"], ["close"], ["page", "home"], ["sub", "g"]]);
  await page.close();
});

test("панелька: role=toolbar, кнопки з aria-label, підпис кроку — aria-live=polite, лічильник і назва текстом", async () => {
  const page = await openBar();
  await page.evaluate((m) => window.bar.show(m), MODEL({ title: "Привіт", openPage: "home" }));
  const bar = page.locator(".fv-walk");
  assert.equal(await bar.getAttribute("role"), "toolbar");
  assert.ok(await bar.getAttribute("aria-labelledby") || await bar.getAttribute("aria-label"), "панелька має імʼя");
  assert.equal(await page.locator(".fv-walk [aria-live=polite]").count(), 1);
  assert.match(await page.locator(".fv-walk [aria-live=polite]").innerText(), /Крок 2 з 5.*Привіт/s);
  for (const b of await page.locator(".fv-walk button").all()) assert.ok(await b.getAttribute("aria-label") || (await b.innerText()).trim(), "кнопка без імені");
  assert.equal(await page.locator(".fv-walk > button, .fv-walk button").evaluateAll((els) => els.every((e) => e.tagName === "BUTTON" && e.type === "button")), true);
  await page.close();
});

test("панелька стоїть над острівцем: bottom = bottomInset() + 16, і перераховується на resize", async () => {
  const page = await openBar();
  await page.evaluate((m) => window.bar.show(m), MODEL({ counter: "1", canPrev: false }));
  assert.equal(await page.locator(".fv-walk").evaluate((e) => parseFloat(getComputedStyle(e).bottom)), 86);
  await page.evaluate(() => { window.inset = 120; window.dispatchEvent(new Event("resize")); });
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".fv-walk")).bottom) === 136);
  await page.close();
});

test("панелька: hide() ховає, show() знову показує; повторний show не множить кнопки", async () => {
  const page = await openBar();
  await page.evaluate((m) => { window.bar.show(m); window.bar.show(m); }, MODEL({ openPage: "home" }));
  assert.equal(await page.locator(".fv-walk").count(), 1);
  assert.equal(await page.locator('.fv-walk [data-act="page"]').count(), 1);
  assert.equal(await page.locator(".fv-walk").isVisible(), true);
  await page.evaluate(() => window.bar.hide());
  assert.equal(await page.locator(".fv-walk").isVisible(), false);
  await page.evaluate((m) => window.bar.show(m), MODEL());
  assert.equal(await page.locator(".fv-walk").isVisible(), true);
  await page.close();
});
