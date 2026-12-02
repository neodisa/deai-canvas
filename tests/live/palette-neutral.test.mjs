/**
 * Нейтраль + Mono (рішення власника 01.12.2026): на просторі 1 (зеленуватому) сірі оболонки й вітрини без тону — хрома
 * OKLCH ≈ 0 (поріг 0,004: колишній тон сцени був 0,009, панелей — 0,016); колір лишається лише в маркері простору.
 * Колір беремо таким, яким його малює браузер: обчислене значення фарбуємо в canvas 1×1 і читаємо піксель (sRGB).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";

const PORT_BASE = 58700;
const GREY = 0.004;
const COLOUR = 0.03;
const html = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

/** Хрома OKLab пікселя sRGB [r, g, b]. */
function chroma([R, G, B]) {
  const lin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [R, G, B].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

/** У сторінці: `{ назва: селектор | [селектор, властивість] | ["--змінна"] }` → `{ назва: [r, g, b, a] }`. Пурпурова
 *  заглушка перед кожним кольором: значення, якого canvas не розібрав, дасть пурпур і впаде як «з тоном», а не пройде. */
function sample(page, probes) {
  return page.evaluate((probes) => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const px = (css) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#ff00ff";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const out = {};
    for (const [name, [sel, prop = "background-color"]] of Object.entries(probes)) {
      if (sel.startsWith("--")) { out[name] = px(getComputedStyle(document.documentElement).getPropertyValue(sel).trim()); continue; }
      const el = document.querySelector(sel);
      if (!el) throw new Error(`нема ${sel}`);
      out[name] = px(getComputedStyle(el).getPropertyValue(prop));
    }
    return out;
  }, probes);
}

function verdict(got, colour) {
  const bad = [];
  for (const [name, [r, g, b, a]] of Object.entries(got)) {
    const c = chroma([r, g, b]);
    if (a !== 255) bad.push(`${name}: прозорий (альфа ${a}) — не той елемент`);
    else if (colour.includes(name) ? !(c > COLOUR) : !(c < GREY)) bad.push(`${name}: rgb(${r}, ${g}, ${b}), хрома ${c.toFixed(4)}`);
  }
  return bad;
}

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

test("нейтраль (01.12.2026): оболонка на просторі 1 — сцена, панель, смуга, межа, обрана кнопка й острівець без тону; маркер простору кольоровий", async (t) => {
  const { dir } = taskFixture({ html });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${url}/app/`);
  await page.waitForSelector('#bar [data-act="mode"][aria-pressed="true"]');
  await page.waitForFunction(() => document.documentElement.dataset.spaceColor === "space-1");
  const got = await sample(page, {
    "сцена (.cv-stage)": [".cv-stage"],
    "панель шарів (.panel)": [".panel"],
    "смуга (#bar .bar)": ["#bar .bar"],
    "межа під смугою": ["#bar .bar", "border-bottom-color"],
    "обрана кнопка «Макет»": ['#bar [data-act="mode"][aria-pressed="true"]'],
    "острівець (.ds-island)": [".ds-island"],
    "маркер простору (--sp-mark)": ["--sp-mark"],
  });
  assert.deepEqual(verdict(got, ["маркер простору (--sp-mark)"]), []);
});

test("нейтраль (01.12.2026): вітрина на просторі 1 — головна кнопка й панель без тону; маркер вкладки кольоровий", async (t) => {
  const server = await serveApp(await freePort(PORT_BASE + 50));
  t.after(() => server.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${server.base}/ds.html`);
  await page.waitForSelector(".ds-btn--primary:not(:disabled)");
  await page.evaluate(() => { document.documentElement.dataset.spaceColor = "space-1"; });
  const got = await sample(page, {
    "головна кнопка (.ds-btn--primary)": [".ds-btn--primary:not(:disabled)"],
    "панель розділу (--ds-bg-panel)": [".g-main>section"],
    "маркер вкладки (.ds-tab__marker)": [".ds-tab__marker"],
  });
  assert.deepEqual(verdict(got, ["маркер вкладки (.ds-tab__marker)"]), []);
});
