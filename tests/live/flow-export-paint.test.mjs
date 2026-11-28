// flow-2c: П Т-В9 — живий малювальник PNG і друк: фікстура-сторінка без застосунку, рукописна сцена, справжній `page.pdf()`.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { openPaintFixture, setupFlowFixture, teardownFlowFixture } from "./_flow-fixture.mjs";

test.before(async () => { await setupFlowFixture({ portBase: 57900, pages: ["welcome"], shoot: false }); });
test.after(async () => { await teardownFlowFixture(); });

/** Стаб-токени: чисті кольори, щоб піксель можна було впізнати. */
const TOK = { main: "rgb(0,160,0)", other: "rgb(0,160,0)", back: "rgb(0,160,0)", draft: "rgb(0,160,0)", removing: "rgb(200,0,0)", ink: "rgb(0,0,255)", muted: "rgb(120,120,120)", chip: "rgb(250,240,200)" };
const SAMPLE = process.env.FLOW_EXPORT_SAMPLE_DIR;   // за потреби зберегти приклад PNG/PDF (лише для ручного огляду)

test("paintPng: прямокутник Старту має колір палітри, кадр малюється з /shot-заглушки, стрілка торкається пікселів; поза видимим — не малюється", async () => {
  const page = await openPaintFixture();
  const px = await page.evaluate(async (tokens) => {
    const blob = await window.paint({ w: 800, h: 400, t: 1, level: "frames", items: [
      { type: "term", id: "s", x: 20, y: 20, w: 120, h: 40, text: "Start" },
      { type: "edge", d: "M140 40H300", head: "M300 40l-10-5v10z", kind: "main" },
      { type: "frame", id: "f", x: 20, y: 100, w: 200, h: 100, src: "/shot?k=f", srcW: 200, srcH: 400, k: 1 },        // ДОВГИЙ кадр: знімок 200×400, видима область 100
      { type: "frame", id: "farf", x: 90000, y: 90000, w: 200, h: 100, src: "/shot?k=far", srcW: 200, srcH: 100, k: 1 },
      { type: "term", id: "far", x: 90000, y: 90000, w: 120, h: 40, text: "far" }] }, { cam: { x: 0, y: 0, s: 1 }, W: 800, H: 400, dpr: 1, loadImage: window.__spyLoad, tokens });
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    c.drawImage(bmp, 0, 0);
    return { loads: window.__loads.slice(), frameIn: [...c.getImageData(100, 150, 1, 1).data], frameBelow: [...c.getImageData(100, 230, 1, 1).data], size: [bmp.width, bmp.height], start: [...c.getImageData(30, 30, 1, 1).data], edge: [...c.getImageData(200, 40, 1, 1).data], bg: [...c.getImageData(700, 350, 1, 1).data] };
  }, TOK);
  assert.deepEqual(px.size, [800, 400]);
  assert.deepEqual(px.loads, ["/shot?k=f"], "завантажено лише видимий кадр: far-кадр не вантажиться (шпигун на loadImage)");
  assert.deepEqual(px.frameIn.slice(0, 3), [255, 0, 0], "реальний кадр (стаб-PNG 10×10 червоний) намальовано");
  assert.deepEqual(px.frameBelow, [255, 255, 255, 255], "довгий кадр обрізано видимою висотою: піксель нижче h білий");
  assert.deepEqual(px.start.slice(0, 3), [250, 240, 200], "Старт замальовано кольором чипа з токенів");
  assert.deepEqual(px.edge.slice(0, 3), [0, 160, 0], "стрілка пройшла кольором main з токенів");
  assert.deepEqual(px.bg, [255, 255, 255, 255]);
  await page.close();
});

test("paintPng: src поза білим списком (/shot?…) не вантажиться — кадр-заглушка, а не мережевий запит", async () => {
  const page = await openPaintFixture();
  const r = await page.evaluate(async (tokens) => {
    const bad = ["https://evil/x", "//evil/x", "javascript:1", "/shot?a=<b>", "/other.png"];
    const blob = await window.paint({ w: 800, h: 400, t: 1, level: "frames", items: bad.map((src, i) => ({ type: "frame", id: `b${i}`, x: 20 + i * 150, y: 100, w: 120, h: 80, src, srcW: 120, srcH: 80, k: 1 })) },
      { cam: { x: 0, y: 0, s: 1 }, W: 800, H: 400, dpr: 1, loadImage: window.__spyLoad, tokens });
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    c.drawImage(bmp, 0, 0);
    return { loads: window.__loads.slice(), ph: bad.map((_, i) => [...c.getImageData(30 + i * 150, 140, 1, 1).data]) };
  }, TOK);
  assert.deepEqual(r.loads, [], "жоден поганий src не дійшов до loadImage");
  for (const p of r.ph) assert.deepEqual(p.slice(0, 3), [250, 240, 200], "на місці кадру — заглушка (чип)");
  await page.close();
});

test("paintPng: `size` тексту сцени поважається — великий текст займає багато пікселів ink, типовий 14 — мало", async () => {
  const page = await openPaintFixture();
  const r = await page.evaluate(async (tokens) => {
    const count = async (size) => {
      const it = { type: "term", id: "t", x: 10, y: 10, w: 560, h: 160, text: "HHHH" };
      if (size) it.size = size;
      const blob = await window.paint({ w: 600, h: 200, t: 1, level: "frames", items: [it] }, { cam: { x: 0, y: 0, s: 1 }, W: 600, H: 200, dpr: 1, loadImage: window.__spyLoad, tokens });
      const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
      c.drawImage(bmp, 0, 0);
      const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 200 && d[i] < 60) n++;
      return n;
    };
    return { big: await count(100), def: await count(0) };
  }, TOK);
  assert.ok(r.big > 4 * r.def && r.big > 2000, `size 100 → ${r.big} пікселів, типовий → ${r.def}`);
  await page.close();
});

test("paintPng: далекий масштаб — текст картки з `size` (екранні px / s) лишається видимим", async () => {
  const page = await openPaintFixture();
  const n = await page.evaluate(async (tokens) => {
    const s = 0.1, blob = await window.paint({ w: 3000, h: 1600, t: 0, s, level: "schema", items: [{ type: "card", id: "c", x: 100, y: 100, w: 1400, h: 700, title: "HHHH", size: 11 / s }] },
      { cam: { x: 0, y: 0, s }, W: 300, H: 160, dpr: 1, loadImage: window.__spyLoad, tokens });
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    c.drawImage(bmp, 0, 0);
    const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
    let k = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 2] > d[i] + 40 && d[i + 2] > d[i + 1] + 40) k++;
    return k;
  }, TOK);
  assert.ok(n > 40, `текст 11 px на екрані: ${n} пікселів ink`);
  await page.close();
});

test("друк: buildPrintRoot → page.pdf() — рівно стільки сторінок, скільки в плані; шапка й підвал є; нічого не виходить за поля", async () => {
  const page = await openPaintFixture();
  await page.evaluate(() => window.mountPrint({ pages: 3 }));                   // фікстура: три плитки однієї сцени
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const n = (pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g) || []).length;
  assert.equal(n, 3);
  const geo = await page.evaluate(() => [...document.querySelectorAll("#fx-print .fx-page")].map((p) => {
    const r = p.getBoundingClientRect(), s = p.querySelector("svg").getBoundingClientRect(), f = p.querySelector(".fx-f").getBoundingClientRect(), h = p.querySelector(".fx-h").getBoundingClientRect();
    return { w: Math.round(r.width), hh: h.height > 0, ff: f.height > 0, textH: p.querySelector(".fx-h").textContent, textF: p.querySelector(".fx-f").textContent, svgIn: s.top >= h.bottom - 0.5 && s.bottom <= f.top + 0.5 };
  }));
  assert.equal(geo.length, 3);
  for (const g of geo) { assert.ok(g.hh && g.ff && g.svgIn, JSON.stringify(g)); }
  assert.match(geo[0].textF, /1/); assert.match(geo[2].textF, /3/);
  if (SAMPLE) { mkdirSync(SAMPLE, { recursive: true }); }
  await page.close();
});

test("друк: 1 сторінка — рівно один аркуш у PDF (без зайвої порожньої)", async () => {
  const page = await openPaintFixture();
  await page.evaluate(() => window.mountPrint({ pages: 1 }));
  const pdf = await page.pdf({ preferCSSPageSize: true });
  assert.equal((pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g) || []).length, 1);
  if (SAMPLE) { mkdirSync(SAMPLE, { recursive: true }); writeFileSync(path.join(SAMPLE, "sample.pdf"), pdf); }
  await page.close();
});

test("друк: підпис вузла й шапка з розміткою лишаються текстом (XSS)", async () => {
  const page = await openPaintFixture();
  await page.evaluate(() => window.mountPrint({ pages: 1, evil: '<img src=x onerror="window.__xss=1">' }));   // evil — у підписі кадру й назві флоу
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator("#fx-print img, #fx-print script, #fx-print foreignObject").count(), 0);
  assert.ok((await page.locator("#fx-print").textContent()).includes("<img src=x"));
  await page.close();
});

test("друк: print() ставить body.fx-printing, кличе window.print, прибирає корінь і клас на afterprint І після повернення; повторно — ідемпотентно", async () => {
  const page = await openPaintFixture();
  const r = await page.evaluate(async () => {
    const seen = {};
    window.print = () => {
      seen.during = { root: !!document.getElementById("fx-print"), cls: document.body.classList.contains("fx-printing") };
      window.dispatchEvent(new Event("afterprint"));
      seen.afterEvent = { root: !!document.getElementById("fx-print"), cls: document.body.classList.contains("fx-printing") };
    };
    await window.mountPrint({ pages: 1, viaPrint: true });
    seen.after = { root: !!document.getElementById("fx-print"), cls: document.body.classList.contains("fx-printing") };
    window.dispatchEvent(new Event("afterprint"));        // зайвий afterprint — не кидає
    return seen;
  });
  assert.deepEqual(r.during, { root: true, cls: true });
  assert.deepEqual(r.afterEvent, { root: false, cls: false }, "afterprint прибрав корінь і клас");
  assert.deepEqual(r.after, { root: false, cls: false });
  await page.close();
});

test("друк: print() без window.print — тост fexPrintFail, у DOM нічого не лишається", async () => {
  const page = await openPaintFixture();
  const r = await page.evaluate(async () => {
    window.print = undefined;
    const toasts = [];
    await window.mountPrint({ pages: 1, viaPrint: true, toast: (m) => toasts.push(m) });
    return { toasts, root: !!document.getElementById("fx-print"), cls: document.body.classList.contains("fx-printing") };
  });
  assert.equal(r.toasts.length, 1);
  assert.deepEqual([r.root, r.cls], [false, false]);
  await page.close();
});

test("PNG: приклад зберігається за потреби (sample.png)", async () => {
  if (!SAMPLE) return;
  const page = await openPaintFixture();
  const b64 = await page.evaluate(async (tokens) => {
    const blob = await window.paint({ w: 800, h: 400, t: 1, level: "frames", items: [
      { type: "term", id: "s", x: 20, y: 20, w: 220, h: 60, text: "Start", size: 28 },
      { type: "edge", d: "M240 50H420", head: "M420 50l-12-6v12z", kind: "main" },
      { type: "frame", id: "f", x: 440, y: 40, w: 300, h: 200, src: "/shot?k=f", srcW: 300, srcH: 200, k: 1, caption: { text: "welcome", size: 16 } }] },
      { cam: { x: 0, y: 0, s: 1 }, W: 800, H: 400, dpr: 1, loadImage: window.__spyLoad, tokens });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (const x of buf) s += String.fromCharCode(x);
    return btoa(s);
  }, TOK);
  mkdirSync(SAMPLE, { recursive: true });
  writeFileSync(path.join(SAMPLE, "sample.png"), Buffer.from(b64, "base64"));
  await page.close();
});
