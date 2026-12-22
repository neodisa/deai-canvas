/**
 * Верхня секція острівця у справжньому браузері (рев'ю R3): тінь не стрибає (R-3) і фокус не блимає, поки закриття міряє (R-7).
 * R-3: `clip-path` на острівці зрізає його зовнішню тінь на весь рух і повертає її одразу в кінці; тому, поки маска йде, тінь малює обгортка
 * острівця (`filter: drop-shadow` — слід за видимою формою); кадри руху на світлому тлі мають тінь, а стрибок між останнім кадром руху й спокоєм
 * не перевищує допуск, виміряний на цих самих двох стилях. R-7: у справжньому Chromium міряння малої рамки (секцію на мить сховано) не шле ні
 * `blur`, ні `focusout`, фокус і виділення в полі лишаються.
 * Сторінка — порожня, зі стилями ДС зі статичного сервера (`_ds-static.mjs`); жодного сервера застосунку й жодного справжнього `~/.deai`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";

const ISLAND_TOP_PORT_BASE = 46300;

let server, browser, base, decoder;
test.before(async () => {
  server = await serveApp(await freePort(ISLAND_TOP_PORT_BASE));
  base = server.base;
  browser = await chromium.launch();
  decoder = await browser.newPage();
  await decoder.setContent("<body></body>");
});
test.after(async () => { await browser?.close(); await server?.close(); });

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing", editing: "Editing",
  waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const blank = (bg) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="ds.css">'
  + `<style>body{margin:0;background:${bg};color:var(--ds-fg-1);font-family:var(--ds-font)}</style></head><body></body></html>`;

/** Сторінка зі світлим (чи заданим) тлом і острівцем у `#host` (обгортка острівця — `#host`, як `.island` у оболонці). */
async function open({ bg = "#f2f2f5", reducedMotion = "no-preference" } = {}) {
  const page = await browser.newPage({ viewport: { width: 900, height: 420 }, reducedMotion });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(`${base}/top.html`, (route) => route.fulfill({ contentType: "text/html", body: blank(bg) }));
  await page.goto(`${base}/top.html`);
  await page.evaluate(async (words) => {
    const isl = await import("/ds-island.js"), mo = await import("/motion.js");
    document.body.insertAdjacentHTML("beforeend", '<div id="host" style="position:fixed;left:50%;bottom:60px;transform:translateX(-50%)"></div>');
    const host = document.getElementById("host");
    host.innerHTML = isl.islandHTML({ agent: { state: "idle", words, name: "Agent", live: "Agent", key: "t", add: { label: "Ask", kbd: "G" } }, toolsHTML: "" });
    const island = host.querySelector(".ds-island");
    isl.attachIsland(island);
    window.__t = { isl, island, host, env: mo.browserEnv(window) };
  }, WORDS);
  return { page, errors };
}

/** Піксельна карта знімка: розкодування у сторінці-декодері. */
async function pixels(buf) {
  const r = await decoder.evaluate(async (b64) => {
    const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(im.width, im.height), g = c.getContext("2d");
    g.drawImage(im, 0, 0);
    return { w: im.width, h: im.height, data: Array.from(g.getImageData(0, 0, im.width, im.height).data) };
  }, buf.toString("base64"));
  return r;
}

const PAD = 56;
/** Знімок острівця з полем навколо (де лежить тінь) і межі острівця в координатах знімка (за межами — лише тло й тінь). `like` — знімок, чия рамка й вікно беруться
 *  замість поточних: видима форма під маскою дорівнює малому острівцю, хоча сам острівець уже (чи ще) великий. */
async function shot(page, like = null) {
  const b = await page.evaluate(() => { const r = window.__t.island.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const clip = like ? like.clip : { x: Math.max(0, b.x - PAD), y: Math.max(0, b.y - PAD), width: b.w + 2 * PAD, height: b.h + 2 * PAD };
  const img = await pixels(await page.screenshot({ clip }));
  return { img, box: like ? like.box : { x: b.x - clip.x, y: b.y - clip.y, w: b.w, h: b.h }, clip };
}
/** Найтемніший піксель серед тих, що ПОЗА межами острівця (тінь), і середня темрява цього поля. */
function outside(s) {
  const { img, box } = s;
  let min = 255, sum = 0, n = 0;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const px = x / 1, py = y / 1;   // deviceScaleFactor 1
    if (px >= box.x && px < box.x + box.w && py >= box.y && py < box.y + box.h) continue;
    const v = img.data[(y * img.w + x) * 4];
    min = Math.min(min, v); sum += 255 - v; n++;
  }
  return { min, mean: sum / n };
}
/** Найбільша різниця між двома знімками ПОЗА межами острівця (однакові розміри). */
function diffOutside(a, b) {
  assert.deepEqual([a.img.w, a.img.h], [b.img.w, b.img.h], "знімки однакового розміру");
  let max = 0;
  for (let y = 0; y < a.img.h; y++) for (let x = 0; x < a.img.w; x++) {
    if (x >= a.box.x && x < a.box.x + a.box.w && y >= a.box.y && y < a.box.y + a.box.h) continue;
    const i = (y * a.img.w + x) * 4;
    for (let c = 0; c < 3; c++) max = Math.max(max, Math.abs(a.img.data[i + c] - b.img.data[i + c]));
  }
  return max;
}
const at = (page, t) => page.evaluate((t) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, t);
const finish = async (page) => { await page.evaluate(async () => { for (const a of document.getAnimations()) a.finish(); await window.__t.last?.done; }); await page.waitForTimeout(80); };
const COMPOSER = '<div style="height:96px;padding:12px;box-sizing:border-box">composer</div>';

/** Допуск стрибка тіні між останнім кадром руху (тінь малює фільтр обгортки) і спокоєм (власна тінь острівця): виміряний на двох стилях, не «ледь помітно». */
const JUMP_MAX = 14;

test("R-3 відкриття: тінь є в кожному кадрі руху (не зникає на весь рух) і від першого кадру до спокою не стрибає понад допуск", async () => {
  const { page, errors } = await open();
  const rest0Shot = await shot(page), rest0 = outside(rest0Shot);
  assert.ok(rest0.min < 235, `у спокої тінь видно на світлому тлі (${rest0.min})`);
  await page.evaluate((html) => { window.__t.last = window.__t.isl.setIslandTop(window.__t.island, html, window.__t.env); }, COMPOSER);
  const frames = {};
  for (const t of [0, 60, 120, 180, 239]) { await at(page, t); frames[t] = await shot(page, t === 0 ? rest0Shot : null); }
  for (const [t, s] of Object.entries(frames)) assert.ok(outside(s).min < 235, `кадр ${t} мс: тінь є (найтемніший піксель поза острівцем ${outside(s).min})`);
  assert.ok(diffOutside(rest0Shot, frames[0]) <= JUMP_MAX, `спокій → перший кадр руху: стрибок тіні ${diffOutside(rest0Shot, frames[0])} > ${JUMP_MAX}`);
  await finish(page);
  const end = await shot(page);
  const filterAfter = await page.evaluate(() => document.getElementById("host").style.filter);
  assert.equal(filterAfter, "", "після руху фільтр обгортки знято");
  assert.ok(diffOutside(frames[239], end) <= JUMP_MAX, `стрибок тіні між останнім кадром руху й спокоєм ${diffOutside(frames[239], end)} > ${JUMP_MAX}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("R-3 закриття: тінь є в кожному кадрі; останній кадр руху (маска = мала рамка) і спокій після кінця не відрізняються понад допуск; фільтр знято", async () => {
  const { page, errors } = await open();
  const small = await shot(page);
  await page.evaluate(async (html) => { await window.__t.isl.setIslandTop(window.__t.island, html, window.__t.env).done; }, COMPOSER);
  await page.waitForTimeout(400);
  const full = await shot(page);
  assert.ok(outside(full).min < 235);
  await page.evaluate(() => { window.__t.last = window.__t.isl.setIslandTop(window.__t.island, null, window.__t.env); });
  const frames = {};
  for (const t of [0, 60, 120, 180, 239]) { await at(page, t); frames[t] = await shot(page, t === 239 ? small : null); }
  for (const [t, s] of Object.entries(frames)) assert.ok(outside(s).min < 235, `кадр ${t} мс: тінь є (${outside(s).min})`);
  await finish(page);
  const rest = await shot(page, small);
  assert.equal(await page.evaluate(() => document.getElementById("host").style.filter), "", "фільтр обгортки знято");
  assert.ok(outside(rest).min < 235, "у спокої тінь острівця на місці");
  assert.ok(diffOutside(frames[239], rest) <= JUMP_MAX, `останній кадр руху → спокій: стрибок тіні ${diffOutside(frames[239], rest)} > ${JUMP_MAX}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("R-3 «менше руху»: фільтр обгортки не ставиться взагалі; перерване відкриття→закриття знімає фільтр у кінці", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  const seen = await page.evaluate(async (html) => {
    const t = window.__t, host = document.getElementById("host"), out = [];
    const o = t.isl.setIslandTop(t.island, html, t.env); out.push(host.style.filter);
    await o.done; out.push(host.style.filter);
    return out;
  }, COMPOSER);
  assert.deepEqual(seen, ["", ""], "рух зведено до згасання, маски нема — тінь не підміняємо");
  await page.close();
  const m = await open();
  const r = await m.page.evaluate(async (html) => {
    const t = window.__t, host = document.getElementById("host"), out = {};
    host.style.filter = "none";                                   // власний фільтр обгортки: мусить повернутись, а не стертись
    const a = t.isl.setIslandTop(t.island, html, t.env); out.open = host.style.filter;
    const b = t.isl.setIslandTop(t.island, null, t.env); out.mid = host.style.filter;
    await b.done; out.end = host.style.filter;
    return out;
  }, COMPOSER);
  assert.equal(r.open.includes("--ds-e-2-cast"), true);
  assert.equal(r.mid.includes("--ds-e-2-cast"), true);
  assert.equal(r.end, "none", "власний фільтр обгортки повернуто");
  await m.page.close();
});

test("R-7 міряння закриття не шле blur і focusout: поле з фокусом лишається у фокусі, виділення збережено, до кінця руху подій нуль", async () => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { page, errors } = await open({ reducedMotion });
    const r = await page.evaluate(async () => {
      const t = window.__t;
      await t.isl.setIslandTop(t.island, '<textarea id="f" style="width:300px;height:60px"></textarea>', t.env).done;
      const f = document.getElementById("f"); f.focus(); f.value = "typed"; f.setSelectionRange(1, 3);
      const ev = [];
      for (const n of ["blur", "focusout"]) document.addEventListener(n, (e) => ev.push(`${n}:${e.target.id}`), true);
      const c = t.isl.setIslandTop(t.island, null, t.env);
      const sync = [...ev], focusSync = document.activeElement === f;
      await new Promise((x) => setTimeout(x, 40));
      const mid = [...ev], focusMid = document.activeElement === f, sel = [f.selectionStart, f.selectionEnd];
      await c.done;
      return { sync, mid, focusSync, focusMid, sel, end: [...ev] };
    });
    assert.deepEqual(r.sync, [], `${reducedMotion}: під час міряння подій нема`);
    assert.deepEqual(r.mid, [], `${reducedMotion}: до кінця руху подій нема`);
    assert.equal(r.focusSync && r.focusMid, true, `${reducedMotion}: фокус на полі`);
    assert.deepEqual(r.sel, [1, 3], `${reducedMotion}: виділення`);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
