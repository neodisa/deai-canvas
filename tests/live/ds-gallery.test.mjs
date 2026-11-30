/**
 * Вітрина дизайн-системи Visual v2 у браузері (спека компонентів, 6–7): сторінка `app/ds.html` піднімається будь-яким
 * статичним сервером — тут власним мінімальним, без `serve.py` і без `~/.deai`. Перевіряє: усі випадки намальовано, без
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє акцент;
 * примус стану змінює вигляд; «менше руху» (системне і перемикач вітрини) обнуляє `--ds-move`.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55100;
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "app");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

let server, browser, base;
test.before(async () => {
  const port = await freePort(PORT_BASE);
  server = createServer(async (req, res) => {
    const file = path.normalize(path.join(APP, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!file.startsWith(APP + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await new Promise((r) => server?.close(r)); });

async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}/ds.html`);
  await page.waitForFunction((n) => document.querySelectorAll("[data-case]").length === n, CASES.length);
  return { page, errors };
}

test("усі випадки намальовано, у консолі чисто", async () => {
  const { page, errors } = await open();
  assert.equal(await page.locator("[data-case]").count(), CASES.length);
  assert.equal(await page.locator("[data-case] .ds-btn").first().isVisible(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("шрифт: Inter завантажено з app/fonts, компоненти ним пишуть", async () => {
  const { page } = await open();
  assert.equal(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('13px "Inter"'); }), true);
  assert.match(await page.locator("[data-case] .ds-btn").first().evaluate((el) => getComputedStyle(el).fontFamily), /^"?Inter"?/);
  await page.close();
});

test("сегмент: → обирає наступний, повз вимкнений; бігунок переїжджає; фокус іде за вибором", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  const thumbLeft = () => seg.locator(".ds-seg__thumb").evaluate((el) => el.style.left);
  const before = await thumbLeft();
  await seg.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await seg.locator('[aria-checked="true"]').getAttribute("data-value"), "overview");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), "overview");
  assert.notEqual(await thumbLeft(), before);
  const why = page.locator('[data-case] .ds-seg:has(.ds-seg__why)').first();
  await why.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await why.locator('[aria-checked="true"]').getAttribute("data-value"), "flow", "вимкнений «overview» пропущено");
  await page.close();
});

test("бігунок іде за розміром пунктів: пізній шрифт, інша мова", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  await seg.evaluate((el) => {
    el.querySelector('[data-value="flow"] span').textContent = "Потік даних сторінки";
    el.querySelector('[aria-checked="true"] span').textContent = "Розкладка";
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const [left, width, wantLeft, wantWidth] = await seg.evaluate((el) => {
    const t = el.querySelector(".ds-seg__thumb");
    const b = el.querySelector('[aria-checked="true"]');
    return [t.style.left, t.style.width, `${b.offsetLeft}px`, `${b.offsetWidth}px`];
  });
  assert.deepEqual([left, width], [wantLeft, wantWidth]);
  await page.close();
});

test("простір 4 міняє акцент основної кнопки", async () => {
  const { page } = await open();
  const primary = page.locator("[data-case] .ds-btn--primary").first();
  const bg = () => primary.evaluate((el) => getComputedStyle(el).backgroundColor);
  const first = await bg();
  await page.locator('#g-space [data-value="space-4"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-4");
  assert.notEqual(await bg(), first);
  await page.close();
});

test("примус стану змінює вигляд (hover ≠ спокій)", async () => {
  const { page } = await open();
  const look = (i) => page.locator(`[data-case="${i}"] .ds-btn, [data-case="${i}"] > .ds-btn`).first()
    .evaluate((el) => getComputedStyle(el).backgroundImage);
  const rest = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "rest");
  const hover = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "hover");
  assert.notEqual(await look(hover), await look(rest));
  await page.close();
});

const move = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ds-move").trim());
const motion = (page, value) => page.locator(`#g-motion [data-value="${value}"]`).click();

test("рух: «No movement» обнуляє `--ds-move`, «Normal» повертає токен", async () => {
  const { page } = await open();
  assert.equal(await move(page), "1");
  await motion(page, "still");
  assert.equal(await move(page), "0");
  await motion(page, "normal");
  assert.equal(await move(page), "1");
  await page.close();
});

test("системне «менше руху»: `--ds-move` = 0, і перемикач вітрини його не перебиває", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  assert.equal(await move(page), "0");
  await motion(page, "slow");
  await motion(page, "normal");
  assert.equal(await move(page), "0");
  await page.close();
});
