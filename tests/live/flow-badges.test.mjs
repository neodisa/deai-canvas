// Т-Б16: бейджі об'єктів на полотні «Флоу» — живо, на фікстурі полотна (`fixtures/flow-view.html`): склад, позиція біля кута вузла, клік → `onScope(flow, node)`, камера.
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

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show && window.badges);
  await page.evaluate(() => window.show({}));
  await page.waitForSelector("#flow-root .fv-node");
  return page;
}
const BY = { "f:a": { n: 2, awaiting: false }, "f:d": { n: 1, awaiting: true }, "g:a": { n: 5, awaiting: true } };
const badges = (page) => page.locator("#flow-root .fv-obadge");

test("бейджі: кількість = вузли поточного флоу з byNode (чужий флоу — ні); панель закрита — лише awaiting", async () => {
  const page = await open();
  try {
    await page.evaluate((by) => window.badges.update({ byNode: by, open: true }), BY);
    assert.equal(await badges(page).count(), 2);
    assert.deepEqual(await badges(page).evaluateAll((els) => els.map((e) => e.dataset.node).sort()), ["a", "d"]);
    await page.evaluate((by) => window.badges.update({ byNode: by, open: false }), BY);
    assert.deepEqual(await badges(page).evaluateAll((els) => els.map((e) => e.dataset.node)), ["d"]);
    assert.equal(await page.locator("#flow-root .fv-obadge.ask").count(), 1, "бурштинова рамка лише там, де чекають");
    await page.evaluate(() => window.badges.update({ byNode: {}, open: true }));
    assert.equal(await badges(page).count(), 0);
  } finally { await page.close(); }
});

test("бейдж: клік викликає onScope(flow, node) з правильними аргументами й не знімає вибір полотна; число й марка всередині", async () => {
  const page = await open();
  try {
    await page.evaluate((by) => window.badges.update({ byNode: by, open: true }), BY);
    await page.evaluate(() => { window.events.length = 0; });
    await page.locator('#flow-root .fv-obadge[data-node="d"]').click();
    const ev = await page.evaluate(() => window.events.filter((e) => e.type === "scope"));
    assert.deepEqual(ev, [{ type: "scope", flow: "f", node: "d" }]);
    assert.equal(await page.evaluate(() => window.events.some((e) => e.type === "select")), false, "клік по бейджу не виділяє вузол полотна");
    assert.equal((await badges(page).first().locator("b").textContent()).trim(), "2");
    assert.equal(await badges(page).first().locator("svg.am").count(), 1, "марка змонтована");
    assert.equal(await page.locator('#flow-root .fv-obadge[data-node="a"]').getAttribute("aria-label"), await page.evaluate(() => "f/a: 2 для агента"));
  } finally { await page.close(); }
});

test("бейдж стоїть біля лівого верхнього кута вузла і їде разом із камерою", async () => {
  const page = await open();
  try {
    await page.evaluate((by) => window.badges.update({ byNode: by, open: true }), BY);
    const near = async () => page.evaluate(() => {
      const n = document.querySelector('#flow-root .fv-node[data-node="a"]').getBoundingClientRect(), b = document.querySelector('#flow-root .fv-obadge[data-node="a"]').getBoundingClientRect();
      return { dx: b.left + b.width * 0.3 - n.left, dy: b.top + b.height * 0.55 - n.top };
    });
    const a = await near();
    assert.ok(Math.abs(a.dx) < 3 && Math.abs(a.dy) < 3, `кут бейджа не на куті вузла: ${JSON.stringify(a)}`);
    const box = await page.locator("#flow-root").boundingBox();
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(400);
    const b = await near();
    assert.ok(Math.abs(b.dx) < 3 && Math.abs(b.dy) < 3, `після пана бейдж відстав: ${JSON.stringify(b)}`);
  } finally { await page.close(); }
});

test("бейджі переживають повне перемалювання полотна (show) і зникають із destroy", async () => {
  const page = await open();
  try {
    await page.evaluate((by) => window.badges.update({ byNode: by, open: true }), BY);
    await page.evaluate(() => window.show({}));
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-obadge").length === 2);
    await page.evaluate(() => window.badges.destroy());
    assert.equal(await badges(page).count(), 0);
  } finally { await page.close(); }
});
