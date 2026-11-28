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

async function open(reducedMotion = "no-preference") {
  const page = await browser.newPage({ reducedMotion });
  await page.goto(`${base}/tests/live/fixtures/agent-mark.html`);
  await page.waitForFunction(() => window.ready);
  return page;
}
const eyeT = (page) => page.evaluate(() => document.querySelector(".aml-eye").getAttribute("transform"));
const state = (page) => page.evaluate(() => window.AM.__animState());

test("слот → марка 18×18, аніматор підключено, поза рухається", async () => {
  const page = await open();
  try {
    await page.evaluate(() => window.paint(window.AM.agentMarkSlot("work", 18, "a")));
    const r = await page.evaluate(() => { const b = document.querySelector(".am").getBoundingClientRect(); return [b.width, b.height]; });
    assert.deepEqual(r, [18, 18]);
    assert.equal((await state(page)).attached, true);
    const e0 = await eyeT(page);
    await page.evaluate(() => { window.offset += 700; });
    await page.waitForFunction((e) => document.querySelector(".aml-eye").getAttribute("transform") !== e, e0, { timeout: 3000 });
  } finally { await page.close(); }
});

test("повторний mountMarks не торкається змонтованого слота", async () => {
  const page = await open();
  try {
    const n = await page.evaluate(async () => {
      const h = window.paint(window.AM.agentMarkSlot("idle", 20, "same-slot"));
      let seen = 0;
      const mo = new MutationObserver((l) => { seen += l.length; });
      mo.observe(h, { childList: true, subtree: true });
      window.AM.mountMarks(h); window.AM.mountMarks(document);
      await new Promise((r) => setTimeout(r, 30));
      mo.disconnect();
      return seen;
    });
    assert.equal(n, 0);
  } finally { await page.close(); }
});

test("перемальовування innerHTML з тією ж key не скидає годинник", async () => {
  const page = await open();
  try {
    const out = await page.evaluate(async () => {
      const slot = window.AM.agentMarkSlot("work", 18, "a");
      window.paint(slot);
      const a = JSON.stringify(window.AM.__clocks().a);
      window.offset += 400;
      await new Promise((r) => setTimeout(r, 50));
      window.paint(slot); window.paint(slot);              // три перемальовування підряд
      return [a, JSON.stringify(window.AM.__clocks().a), document.querySelectorAll(".am").length];
    });
    assert.equal(out[0], out[1]);
    assert.equal(out[2], 1);
  } finally { await page.close(); }
});

test("слот знято: dispose зупиняє аніматор без слухачів і таймерів", async () => {
  const page = await open();
  try {
    await page.evaluate(() => window.paint(window.AM.agentMarkSlot("work", 18, "a")));
    assert.equal((await state(page)).listeners, 2);
    await page.evaluate(() => { const h = document.getElementById("host"); window.AM.disposeAgentMarks(h); h.innerHTML = ""; });
    const s = await state(page);
    assert.deepEqual([s.attached, s.listeners, s.raf, s.timer], [false, 0, false, false]);
    assert.deepEqual(await page.evaluate(() => window.AM.__clocks()), {});
  } finally { await page.close(); }
});

test("слот прибрано без dispose: порожні тики самі зупиняють аніматор", async () => {
  const page = await open();
  try {
    await page.evaluate(() => window.paint(window.AM.agentMarkSlot("idle", 18, "b")));
    await page.evaluate(() => { document.getElementById("host").innerHTML = ""; });
    await page.waitForFunction(() => !window.AM.__animState().attached, null, { timeout: 8000 });
    const s = await state(page);
    assert.deepEqual([s.listeners, s.raf, s.timer], [0, false, false]);
  } finally { await page.close(); }
});

test("prefers-reduced-motion: статична поза, час не рухає марку", async () => {
  const still = await open("reduce");
  try {
    await still.evaluate(() => window.paint(window.AM.agentMarkSlot("work", 18, "r")));
    const e0 = await eyeT(still);
    await still.evaluate(() => { window.offset += 900; });
    await still.waitForTimeout(700);                         // понад період опитування статичного режиму (250 мс)
    assert.equal(await eyeT(still), e0);
  } finally { await still.close(); }
  const moving = await open("no-preference");               // контроль: без reduce та сама марка рухається
  try {
    await moving.evaluate(() => window.paint(window.AM.agentMarkSlot("work", 18, "r")));
    const e0 = await eyeT(moving);
    await moving.evaluate(() => { window.offset += 900; });
    await moving.waitForFunction((e) => document.querySelector(".aml-eye").getAttribute("transform") !== e, e0, { timeout: 3000 });
  } finally { await moving.close(); }
});

test("кольори: рамка й око йдуть за currentColor і гачками --am-*", async () => {
  const page = await open();
  try {
    const r = await page.evaluate(() => {
      const h = window.paint(window.AM.agentMarkSlot("idle", 22, "c"));
      h.style.color = "rgb(10, 20, 30)";
      const eye = document.querySelector(".aml-eye"), fr = document.querySelector(".aml-frame");
      const a = [getComputedStyle(eye).fill, getComputedStyle(fr).fill];
      h.style.setProperty("--am-eye", "rgb(200, 0, 0)");
      h.style.setProperty("--am-frame-opacity", "0.25");
      return [a, getComputedStyle(eye).fill, getComputedStyle(document.querySelector(".aml-fr")).opacity];
    });
    assert.deepEqual(r[0], ["rgb(10, 20, 30)", "rgb(10, 20, 30)"]);
    assert.equal(r[1], "rgb(200, 0, 0)");
    assert.equal(r[2], "0.25");
  } finally { await page.close(); }
});
