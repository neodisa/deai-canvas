/**
 * Т-В5: `host.enterSends` і `openCompose(target)` коментатора. Голий бандл `app/vendor/comment-layer.min.js` на
 * `setContent`, без сервера; сховище — у памʼяті (`ch=local`, нічого в мережу).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUNDLE = readFileSync(path.join(ROOT, "app", "vendor", "comment-layer.min.js"), "utf8");

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function boot({ enterSends } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent('<!doctype html><body><div id="cv" style="position:fixed;inset:0"></div></body>');
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ enterSends }) => {
    const mem = []; window.__mem = mem;
    const store = { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } };
    const anchors = { mount: document.getElementById("cv"), active: () => true, subscribe() {}, place: () => [], reveal() {}, revealKey() {}, hit: () => null };
    window.__cl = window.CommentLayer.create();
    window.__cl.init({ projectId: "t", storage: store, version: "1", anchors, defaultUser: "T",
      host: { ...(enterSends === undefined ? {} : { enterSends }), onReady() {}, onChange() {}, onSelect() {}, onMode() {} } });
  }, { enterSends });
  return page;
}
const TARGET = { key: "k", card: {}, geo: {}, fp: { tag: "button", text: "OK", path: ["div[0]"] }, anchor: { fx: 0.5, fy: 0.5 },
  rect: { left: 100, top: 100, width: 80, height: 30 },
  meta: { url: "http://x/commented?it=it1&page=p", route: "/commented", version: "1/p", viewport: { w: 1280, h: 900 }, anchor: { fx: 0.5, fy: 0.5 }, via: "flow" } };
const ta = (page) => page.locator("[data-comment-layer] .compose textarea");

test("openCompose відкриває форму; Enter надсилає (enterSends), коментар — звичайний, з via:flow", async () => {
  const page = await boot({ enterSends: true });
  assert.equal(await page.evaluate((t) => window.__cl.openCompose(t), TARGET), true);
  await ta(page).fill("Кнопка надто мала");
  await ta(page).press("Enter");
  await page.waitForFunction(() => window.__mem.length === 1);
  const c = await page.evaluate(() => window.__mem[0]);
  assert.deepEqual([c.text, c.meta.via, c.meta.version, c.status], ["Кнопка надто мала", "flow", "1/p", "open"]);
  assert.equal(await page.locator("[data-comment-layer] .compose").count(), 0, "форма закрилась");
  await page.close();
});

test("enterSends-функція: true надсилає, false — ні", async () => {
  const page = await boot({ enterSends: true });
  await page.evaluate(() => { window.__flag = true; window.__cl._hostOpts.enterSends = () => window.__flag; });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await ta(page).fill("a");
  await page.evaluate(() => { window.__flag = false; });
  await ta(page).press("Enter");
  assert.equal(await page.evaluate(() => window.__mem.length), 0);
  await page.evaluate(() => { window.__flag = true; });
  await ta(page).press("Enter");
  await page.waitForFunction(() => window.__mem.length === 1);
  await page.close();
});

test("Shift+Enter — новий рядок, нічого не надіслано; IME-Enter не надсилає", async () => {
  const page = await boot({ enterSends: true });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await ta(page).fill("рядок 1");
  await ta(page).press("Shift+Enter");
  await ta(page).type("рядок 2");
  assert.equal(await ta(page).inputValue(), "рядок 1\nрядок 2");
  await ta(page).evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })));
  assert.equal(await page.evaluate(() => window.__mem.length), 0);
  await page.close();
});

test("Alt+Enter не надсилає (enterSends); ⌘/Ctrl+Enter — надсилають", async () => {
  const page = await boot({ enterSends: true });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await ta(page).fill("текст");
  await ta(page).evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true })));
  assert.equal(await page.evaluate(() => window.__mem.length), 0, "Alt+Enter не надсилає");
  assert.equal(await page.locator("[data-comment-layer] .compose").count(), 1, "форма лишилась");
  await ta(page).press("Enter");
  await page.waitForFunction(() => window.__mem.length === 1);
  await page.close();
});

test("⌘/Ctrl+Enter надсилає з форми полотна й без host.enterSends; під IME — ні", async () => {
  for (const key of ["Meta+Enter", "Control+Enter"]) {
    const page = await boot();
    await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
    await ta(page).fill("текст");
    await ta(page).evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, isComposing: true, bubbles: true, cancelable: true })));
    assert.equal(await page.evaluate(() => window.__mem.length), 0, "IME + ⌘Enter не надсилає");
    await ta(page).press(key);
    await page.waitForFunction(() => window.__mem.length === 1);
    assert.equal(await page.evaluate(() => window.__mem[0].text), "текст", key);
    assert.equal(await page.locator("[data-comment-layer] .compose").count(), 0, `${key}: форма закрилась`);
    await page.close();
  }
});

test("без host.enterSends (Огляд і превʼю) Enter — новий рядок, нічого не надіслано", async () => {
  const page = await boot();
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await ta(page).fill("текст");
  await ta(page).press("Enter");
  assert.equal(await ta(page).inputValue(), "текст\n");
  assert.equal(await page.evaluate(() => window.__mem.length), 0);
  await page.close();
});

test("openCompose без режиму полотна (DOM-режим) чи без цілі — false, форма не зʼявляється", async () => {
  const page = await browser.newPage();
  await page.setContent("<body><main><p>x</p></main></body>");
  await page.addScriptTag({ content: BUNDLE });
  const r = await page.evaluate(() => { const cl = window.CommentLayer.create();
    cl.init({ projectId: "t", storage: { load: () => [], save() {} }, version: "1", defaultUser: "T" });
    return [cl.openCompose({ rect: { left: 1, top: 1, width: 1, height: 1 }, fp: {}, meta: {} }), cl.openCompose(null)]; });
  assert.deepEqual(r, [false, false]);
  assert.equal(await page.locator("[data-comment-layer] .compose").count(), 0);
  await page.close();
});

test("режим полотна, але ціль без rect / не обʼєкт — false", async () => {
  const page = await boot({ enterSends: true });
  const r = await page.evaluate(() => [window.__cl.openCompose(null), window.__cl.openCompose({}), window.__cl.openCompose("x")]);
  assert.deepEqual(r, [false, false, false]);
  await page.close();
});
