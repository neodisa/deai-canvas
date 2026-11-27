import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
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

async function open(viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => window.show({}));
  return page;
}
const cam = (page) => page.evaluate(() => window.fv.camera());

test("⌘+колесо: світова точка під курсором лишається на місці (±1 px)", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const at = { x: 400, y: 300 };                                   // відносно root
  const before = await cam(page);
  const world = { x: (at.x - before.x) / before.s, y: (at.y - before.y) / before.s };
  await page.mouse.move(box.x + at.x, box.y + at.y);
  await page.keyboard.down("Meta");
  await page.mouse.wheel(0, -400);
  await page.keyboard.up("Meta");
  await page.waitForFunction((s) => window.fv.camera().s !== s, before.s);
  const after = await cam(page);
  assert.notEqual(after.s, before.s);
  assert.ok(Math.abs(world.x * after.s + after.x - at.x) <= 1 && Math.abs(world.y * after.s + after.y - at.y) <= 1,
    "точка під курсором зсунулась — у zoomAt забули компенсацію зсуву");
  await page.close();
});

test("колесо без модифікатора — пан: зсув є, масштаб той самий", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction((y) => window.fv.camera().y !== y, before.y);
  const after = await cam(page);
  assert.equal(after.s, before.s);
  await page.close();
});

test("Shift + колесо — пан по горизонталі", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 200);
  await page.keyboard.up("Shift");
  await page.waitForFunction((x) => window.fv.camera().x !== x, before.x);
  const after = await cam(page);
  assert.equal(after.s, before.s);
  assert.equal(after.y, before.y, "по вертикалі не їде");
  await page.close();
});

test("перетягування тла — пан; дрібний рух (<4 px) — клік, не пан", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 702, box.y + 801);
  await page.mouse.up();
  assert.deepEqual(await cam(page), before, "2 px — це ще клік");
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 760, box.y + 840, { steps: 4 });
  await page.mouse.up();
  const after = await cam(page);
  assert.equal(after.s, before.s);
  assert.ok(Math.abs(after.x - before.x - 60) <= 1 && Math.abs(after.y - before.y - 40) <= 1, `пан на (60, 40), а вийшло (${after.x - before.x}, ${after.y - before.y})`);
  await page.close();
});

test("show() у root без розмірів не кидає; каркас у DOM; перший розмір вписує камеру", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await page.evaluate(() => window.show({}));
  assert.equal(await page.locator("#flow-root .fv-stage .fv-world").count(), 1);
  assert.deepEqual(errors, []);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => window.fv.camera().W > 0);
  const c = await cam(page);
  assert.ok(c.s > 0.03 && c.s <= 1, "після першого розміру камера вписана, а не лишилась нульовою");
  assert.deepEqual(errors, []);
  await page.close();
});

test("той самий scope між show() зберігає камеру; інший — вписує; fit() вписує завжди", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 400, box.y + 300);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -500); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const zoomed = await cam(page);
  await page.evaluate(() => window.show({}));                         // той самий scope «it1|f|1280»
  assert.deepEqual(await cam(page), zoomed, "render() оболонки не має відбирати зум");
  await page.evaluate(() => window.show({ scope: "it1|f|375" }));     // інший scope
  assert.notDeepEqual(await cam(page), zoomed, "інший scope — камера вписана наново");
  await page.evaluate(() => window.show({}));
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -500); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const z2 = await cam(page);
  await page.evaluate(() => window.fv.fit());
  assert.notDeepEqual(await cam(page), z2, "fit() вписує завжди");
  await page.close();
});

test("root змінив розмір — ResizeObserver перекликає apply(): камера знає новий розмір", async () => {
  const page = await open();
  await page.evaluate(() => { document.querySelector("#flow-root").style.width = "700px"; });
  await page.waitForFunction(() => window.fv.camera().W === 700);   // без ResizeObserver W лишається 1440
  await page.close();
});

test("destroy() знімає слухачі: після нього колесо нічого не міняє", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.evaluate(() => window.fv.destroy());
  const before = await cam(page).catch(() => null);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(100);
  assert.deepEqual(await cam(page).catch(() => null), before);
  await page.close();
});
