import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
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

async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 600, height: 500 } });
  await page.goto(`${base}/tests/live/fixtures/flow-tree.html`);
  await page.waitForFunction(() => window.mount);
  await page.evaluate((o) => window.mount(o), opts);
  return page;
}
const ev = (page) => page.evaluate(() => window.events.map((e) => ({ ...e })));

test("згортання переживає повторний рендер без наборів у опціях", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  await page.evaluate(() => window.mount({}));
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0, "набір згорнутих загубився");
  await page.close();
});

test("folded: undefined не кидає і не стирає набір", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  await page.evaluate(() => window.mount({ folded: undefined, foldedLayers: undefined }));
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  assert.ok(await page.locator('[data-flow-row="a"]').count());
  await page.close();
});

test("fold-change: подія з kind/id для флоу й шару", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  await page.locator('[data-layer-ref="n"] [data-lchev]').click();
  const e = (await ev(page)).filter((x) => x.type === "fold-change");
  assert.deepEqual(e.map((x) => `${x.kind}:${x.id}`), ["flow:a", "layer:n"]);
  assert.equal(await page.locator('[data-layer-ref="n#e"]').count(), 0, "стан сховано");
  await page.close();
});

test("прокрутка списку переживає повний рендер", async () => {
  const page = await open();
  await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => { l.scrollTop = 120; });
  const before = await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => l.scrollTop);
  assert.ok(before > 0, "фікстура мусить прокручуватись");
  await page.evaluate(() => window.mount({}));
  assert.equal(await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => l.scrollTop), before);
  await page.close();
});

test("setPanelHighlight: класи міняються, вузли ті самі, без перерендеру", async () => {
  const page = await open();
  await page.evaluate(() => { window.tag = document.querySelector('[data-layer-ref="n"]'); window.tag2 = document.querySelector('[data-layer-ref="z"]'); window.tag.__m = 1; });
  await page.evaluate(() => window.hl({ sel: "n", hover: "z" }));
  assert.ok(await page.evaluate(() => document.querySelector('[data-layer-ref="n"]') === window.tag && window.tag.__m === 1), "вузол замінено");
  assert.ok(await page.evaluate(() => window.tag.classList.contains("sel") && window.tag2.classList.contains("hv")));
  await page.evaluate(() => window.hl({ sel: "z", hover: null }));
  assert.ok(await page.evaluate(() => !window.tag.classList.contains("sel") && window.tag2.classList.contains("sel") && !window.tag2.classList.contains("hv")));
  await page.evaluate(() => window.hl({ flowId: "b" }));
  assert.ok(await page.evaluate(() => document.querySelector('[data-flow-row="b"]').classList.contains("sel") && !document.querySelector('[data-flow-row="a"]').classList.contains("sel")));
  await page.close();
});

test("підсвітка переживає повний рендер (стан тримає панель)", async () => {
  const page = await open();
  await page.evaluate(() => window.hl({ sel: "n" }));
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  assert.equal(await page.locator('[data-layer-ref="n"].sel').count(), 1);
  await page.close();
});

test("layer-hover: той самий рядок — одна подія; вихід скидає", async () => {
  const page = await open();
  const row = page.locator('[data-layer-ref="n"]');
  const hv = async () => (await ev(page)).filter((x) => x.type === "layer-hover").map((x) => x.ref);
  await row.hover();
  await page.evaluate(() => window.mount({}));                 // перемальовка під курсором
  await page.mouse.move(...(await row.evaluate((r) => { const b = r.getBoundingClientRect(); return [b.x + 40, b.y + 10]; })));
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n"], "перемальовка під курсором не повторює");
  await page.locator('[data-layer-ref="n"] .ft-nm').hover();
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n"], "рух усередині рядка не повторює");
  await page.mouse.move(500, 450);
  assert.equal((await hv()).at(-1), null);
  await row.hover();
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n", "n"], "після виходу — знову");
  await page.close();
});

test("Поза флоу: sel для __loose, не для реального флоу з id loose", async () => {
  const page = await open({ flowId: "__loose" });
  assert.equal(await page.locator(".ft-loose.sel").count(), 1);
  assert.equal(await page.locator('[data-flow-row="loose"].sel').count(), 0);
  await page.evaluate(() => window.mount({ flowId: "loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 0);
  assert.equal(await page.locator('[data-flow-row="loose"].sel').count(), 1);
  await page.evaluate(() => window.mount({ flowId: "a" }));
  await page.evaluate(() => window.hl({ flowId: "__loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 1, "setPanelHighlight знає __loose");
  await page.evaluate(() => window.hl({ flowId: "loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 0);
  await page.locator(".ft-loose").click();
  assert.ok((await ev(page)).some((x) => x.type === "loose-open"));
  await page.close();
});

test("клавіатура: Enter/Space на рядку — як клік; на шевроні — згортання; на заголовку — секція", async () => {
  const page = await open();
  await page.locator('[data-flow-row="b"]').focus();
  await page.keyboard.press("Enter");
  await page.locator('[data-layer-ref="z"]').focus();
  await page.keyboard.press("Space");
  const e = await ev(page);
  assert.ok(e.some((x) => x.type === "flow-open" && x.id === "b"));
  assert.ok(e.some((x) => x.type === "layer-select" && x.ref === "z"));
  await page.locator('[data-flow-row="a"] [data-chev]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  assert.ok(!(await ev(page)).some((x) => x.type === "flow-open" && x.id === "a"), "шеврон не відкриває флоу");
  await page.locator('[data-ft-sec="flows"] [data-ft-head]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-ft-head]').getAttribute("aria-expanded"), "false");
  await page.close();
});

test("фокус переживає перемальовку: шеврон і заголовок секції", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-chev")), "a", "фокус шеврона загублено");
  await page.locator('[data-layer-ref="n"] [data-lchev]').focus();
  await page.keyboard.press("Space");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-lchev")), "n");
  await page.locator("[data-ft-head]").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-ft-head")), true, "фокус заголовка загублено");
  await page.close();
});

test("фокус рядка переживає повний рендер оболонки", async () => {
  const page = await open();
  await page.locator('[data-layer-ref="z"]').focus();
  await page.evaluate(() => window.mount({ sel: "z" }));
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-layer-ref")), "z");
  await page.close();
});
