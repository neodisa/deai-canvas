/**
 * Т-В16: `setAudience(id|null)` коментатора. Голий бандл `app/vendor/comment-layer.min.js` на `setContent`, без сервера;
 * сховище — у памʼяті (`ch=local`, нічого в мережу). Форма полотна (`openCompose`), DOM-форма й форма «Кілька».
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

const AUDS = [{ id: "local", label: "AI", icon: "bot", private: true }, { id: "project", label: "Team", icon: "team" }];
const LABELS = { placeholder: "Що змінити?", placeholderLocal: "Що агенту змінити тут?", placeholderProject: "Напишіть коментар" };

async function boot({ auds = AUDS, labels = LABELS, withHost = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent('<!doctype html><body style="margin:40px"><div id="cv" style="position:fixed;inset:0"></div><main><h1 id="t">Заголовок</h1><p id="p">Абзац</p></main></body>');
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ auds, labels, withHost }) => {
    const mem = []; window.__mem = mem; window.__picked = [];
    const store = { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } };
    const anchors = { mount: document.getElementById("cv"), active: () => true, subscribe() {}, place: () => [], reveal() {}, revealKey() {}, hit: () => null };
    window.__cl = window.CommentLayer.create();
    window.__cl.init({ projectId: "t", storage: store, version: "1", anchors, defaultUser: "T", audiences: auds,
      host: withHost ? { onReady() {}, onChange() {}, onSelect() {}, onMode() {}, onAudiencePick: (id) => window.__picked.push(id),
        ...(labels ? { labels: () => labels } : {}) } : undefined });
  }, { auds, labels, withHost });
  return page;
}
/** DOM-режим (без `anchors`): форми елемента й «Кілька» на справжній сторінці. */
async function bootDom({ auds = AUDS, labels = LABELS, defaultAudience } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent('<!doctype html><body style="margin:40px"><main><h1 id="t">Заголовок</h1><p id="p">Абзац</p></main></body>');
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ auds, labels, defaultAudience }) => {
    const mem = []; window.__mem = mem; window.__picked = [];
    const store = { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } };
    window.CommentLayer.init({ projectId: "t", storage: store, version: "2", user: { name: "T" }, audiences: auds,
      host: { onReady() {}, onChange() {}, onSelect() {}, onMode() {}, onAudiencePick: (id) => window.__picked.push(id), labels: () => labels,
        ...(defaultAudience ? { defaultAudience } : {}) } });
  }, { auds, labels, defaultAudience });
  return page;
}
const TARGET = { key: "k", card: {}, geo: {}, fp: { tag: "button", text: "OK", path: ["div[0]"] }, anchor: { fx: 0.5, fy: 0.5 },
  rect: { left: 100, top: 100, width: 80, height: 30 },
  meta: { url: "http://x/commented?it=it1&page=p", route: "/commented", version: "1/p", viewport: { w: 1280, h: 900 }, anchor: { fx: 0.5, fy: 0.5 }, via: "flow" } };
const form = (page) => page.locator("[data-comment-layer] .compose");
const SH = "document.querySelector('[data-comment-layer]').shadowRoot";

test("без setAudience — чипи є, плейсхолдер звичайний, onAudiencePick шлеться (поведінка до проходу 2)", async () => {
  const page = await boot();
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud-b").count(), 2);
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Що змінити?");
  await form(page).locator("textarea").fill("x"); await form(page).locator(".save").click();
  assert.deepEqual(await page.evaluate(() => window.__picked), ["local"]);
  await page.close();
});

test("setAudience('local'): без чипів, плейсхолдер агента, _aud local, onAudiencePick не шлеться", async () => {
  const page = await boot();
  assert.equal(await page.evaluate(() => window.__cl.setAudience("local")), true);
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud, .caud-b, .caud-note").count(), 0);
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Що агенту змінити тут?");
  await form(page).locator("textarea").fill("Кнопка мала"); await form(page).locator(".save").click();
  await page.waitForFunction(() => window.__mem.length === 1);
  assert.equal(await page.evaluate(() => window.__mem[0]._aud), "local");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.close();
});

test("setAudience('project'): _aud project і плейсхолдер команди; setAudience(null) повертає чипи", async () => {
  const page = await boot();
  await page.evaluate(() => window.__cl.setAudience("project"));
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Напишіть коментар");
  await form(page).locator("textarea").fill("Текст"); await form(page).locator(".save").click();
  await page.waitForFunction(() => window.__mem.length === 1);
  assert.equal(await page.evaluate(() => window.__mem[0]._aud), "project");
  assert.equal(await page.evaluate(() => window.__cl.setAudience(null)), true);
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud-b").count(), 2);
  await page.close();
});

test("невідомий адресат і одна аудиторія — false, форма як була; падіння каналу під час інструмента скидає його дію", async () => {
  const page = await boot();
  assert.equal(await page.evaluate(() => window.__cl.setAudience("nope")), false);
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud-b").count(), 2, "невдала спроба нічого не змінила");
  await page.close();
  const one = await boot({ auds: AUDS.slice(0, 1) });
  assert.equal(await one.evaluate(() => window.__cl.setAudience("local")), false, "одна аудиторія — інструменту нема що вибирати");
  await one.close();
  const down = await boot();
  await down.evaluate(() => { window.__cl.setAudience("project"); window.__cl.opts.audiences = window.__cl.opts.audiences.slice(0, 1); });
  await down.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await form(down).locator("textarea").fill("лише локально"); await form(down).locator(".save").click();
  await down.waitForFunction(() => window.__mem.length === 1);
  assert.equal(await down.evaluate(() => window.__mem[0]._aud), undefined, "канал впав: _aud не ставиться, пін іде локально");
  await down.close();
});

test("без хоста setAudience → false; до init → false", async () => {
  const page = await boot({ withHost: false });
  assert.equal(await page.evaluate(() => window.__cl.setAudience("local")), false);
  assert.equal(await page.evaluate(() => window.CommentLayer.create().setAudience(null)), false, "шар не ініціалізовано");
  await page.close();
});

test("без підписів хоста плейсхолдер — запасний англійський, з підписами без нових ключів — звичайний", async () => {
  const page = await boot({ labels: null });
  await page.evaluate(() => window.__cl.setAudience("local"));
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Leave a change request…");
  await page.close();
  const p2 = await boot({ labels: { placeholder: "Що змінити?" } });
  await p2.evaluate(() => window.__cl.setAudience("project"));
  await p2.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(p2).locator("textarea").getAttribute("placeholder"), "Що змінити?");
  await p2.close();
});

test("DOM-форма елемента: без чипів, плейсхолдер за адресатом, _aud з інструмента, onAudiencePick не шлеться", async () => {
  const page = await bootDom();
  await page.evaluate(() => { window.CommentLayer.setAudience("local"); window.CommentLayer.setCommentMode(true); });
  await page.click("#p");
  await page.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.compose .caud, .compose .caud-b, .compose .caud-note').length`), 0);
  assert.equal(await page.evaluate(`${SH}.querySelector('.compose textarea').getAttribute('placeholder')`), "Що агенту змінити тут?");
  await page.evaluate(`(() => { ${SH}.querySelector('.compose textarea').value = 'dom'; ${SH}.querySelector('.compose .save').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "dom"));
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "dom")._aud), "local");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.close();
});

test("форма «Кілька»: без чипів, плейсхолдер за адресатом, _aud project, onAudiencePick не шлеться", async () => {
  const page = await bootDom();
  await page.evaluate(() => { window.CommentLayer.setAudience("project"); window.CommentLayer.setCommentMode(true); window.CommentLayer.setMode("multi"); });
  await page.click("#t"); await page.click("#p");
  await page.waitForFunction(`${SH}.querySelector('.mccount') && ${SH}.querySelector('.mccount').textContent === '2'`);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.mcompose .caud, .mcompose .caud-b, .mcompose .caud-note').length`), 0);
  assert.equal(await page.evaluate(`${SH}.querySelector('.mcta').getAttribute('placeholder')`), "Напишіть коментар");
  await page.evaluate(`(() => { ${SH}.querySelector('.mcta').value = 'multi'; ${SH}.querySelector('.mcsave').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "multi"));
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "multi")._aud), "project");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.close();
});

test("запис коментаря не містить службового поля інструмента: лише _aud", async () => {
  const page = await boot();
  await page.evaluate(() => window.__cl.setAudience("local"));
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  await form(page).locator("textarea").fill("rec"); await form(page).locator(".save").click();
  await page.waitForFunction(() => window.__mem.length === 1);
  const keys = await page.evaluate(() => Object.keys(window.__mem[0]).filter((k) => /aud/i.test(k)));
  assert.deepEqual(keys, ["_aud"]);
  const snap = await page.evaluate(() => JSON.stringify(window.__cl.snapshot()));
  assert.doesNotMatch(snap, /_pinAud|pinAud/);
  await page.close();
});

test("«Кілька»: форма вже відкрита з чипами, інструмент озброюється — чипи зникають і плейсхолдер міняється одразу; setAudience(null) вертає чипи", async () => {
  const page = await bootDom();
  await page.evaluate(() => { window.CommentLayer.setCommentMode(true); window.CommentLayer.setMode("multi"); });
  await page.click("#t"); await page.click("#p");
  await page.waitForFunction(`${SH}.querySelector('.mccount') && ${SH}.querySelector('.mccount').textContent === '2'`);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.mcompose .caud-b').length`), 2, "до виклику чипи є");
  assert.equal(await page.evaluate(() => window.CommentLayer.setAudience("local")), true);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.mcompose .caud, .mcompose .caud-b, .mcompose .caud-note').length`), 0, "чипи зникли без повторного відкриття");
  assert.equal(await page.evaluate(`${SH}.querySelector('.mcta').getAttribute('placeholder')`), "Що агенту змінити тут?");
  assert.equal(await page.evaluate(() => window.CommentLayer.setAudience(null)), true);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.mcompose .caud-b').length`), 2, "знято — чипи знову");
  assert.equal(await page.evaluate(`${SH}.querySelector('.mcta').getAttribute('placeholder')`), "Що змінити?");
  await page.evaluate(() => window.CommentLayer.setAudience("project"));
  await page.evaluate(`(() => { ${SH}.querySelector('.mcta').value = 'live'; ${SH}.querySelector('.mcsave').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "live"));
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "live")._aud), "project");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.close();
});

test("«Кілька» із закріпленим адресатом поверх іншого типового: без чипів, у памʼять іде закріплений, а не типовий", async () => {
  const page = await bootDom({ defaultAudience: "local" });
  await page.evaluate(() => { window.CommentLayer.setAudience("project"); window.CommentLayer.setCommentMode(true); window.CommentLayer.setMode("multi"); });
  await page.click("#t"); await page.click("#p");
  await page.waitForFunction(`${SH}.querySelector('.mccount') && ${SH}.querySelector('.mccount').textContent === '2'`);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('.mcompose .caud-b').length`), 0);
  await page.evaluate(`(() => { ${SH}.querySelector('.mcta').value = 'pinned'; ${SH}.querySelector('.mcsave').click(); })()`);
  await page.waitForFunction(() => window.__mem.some((c) => c.text === "pinned"));
  assert.equal(await page.evaluate(() => window.__mem.find((c) => c.text === "pinned")._aud), "project");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.close();
});

test("командний канал упав, поки інструмент озброєно: форма без примусового _aud, плейсхолдер звичайний, пін локальний; відновили й зняли — чипи", async () => {
  const page = await boot();
  await page.evaluate(() => window.__cl.setAudience("project"));
  await page.evaluate(() => { window.__cl.opts.audiences = window.__cl.opts.audiences.slice(0, 1); });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud, .caud-b").count(), 0, "одна аудиторія — чипів нема");
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Що змінити?", "плейсхолдер інструмента не діє");
  await form(page).locator("textarea").fill("канал упав"); await form(page).locator(".save").click();
  await page.waitForFunction(() => window.__mem.length === 1);
  assert.equal(await page.evaluate(() => "_aud" in window.__mem[0]), false, "_aud не примусовий");
  assert.deepEqual(await page.evaluate(() => window.__picked), []);
  await page.evaluate(() => { window.__cl.opts.audiences = [{ id: "local", label: "AI", icon: "bot", private: true }, { id: "project", label: "Team", icon: "team" }]; window.__cl.setAudience(null); });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud-b").count(), 2, "канал повернувся, інструмент знято — чипи");
  await page.close();
});

test("setAudience('local') → destroy → init знову: чипи малюються (інструмент не переживає знищення)", async () => {
  const page = await boot();
  await page.evaluate(() => window.__cl.setAudience("local"));
  await page.evaluate(({ auds, labels }) => {
    window.__cl.destroy();
    const mem = []; window.__mem = mem;
    const store = { load: () => mem.slice(), save: (l) => { mem.length = 0; mem.push(...l); } };
    const anchors = { mount: document.getElementById("cv"), active: () => true, subscribe() {}, place: () => [], reveal() {}, revealKey() {}, hit: () => null };
    window.__cl.init({ projectId: "t", storage: store, version: "1", anchors, defaultUser: "T", audiences: auds,
      host: { onReady() {}, onChange() {}, onSelect() {}, onMode() {}, onAudiencePick: (id) => window.__picked.push(id), labels: () => labels } });
  }, { auds: AUDS, labels: LABELS });
  await page.evaluate((t) => window.__cl.openCompose(t), TARGET);
  assert.equal(await form(page).locator(".caud-b").count(), 2, "після destroy+init інструмент скинуто");
  assert.equal(await form(page).locator("textarea").getAttribute("placeholder"), "Що змінити?");
  await page.close();
});
