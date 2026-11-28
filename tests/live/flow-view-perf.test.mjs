/* Т-Б21d (I4): 200 вузлів / 300 ребер. Поріг не абсолютний (залежить від машини): крок зуму з прямими замінниками порівнюється з вартістю
   справжнього повного малювання тих самих стрілок, виміряною в самому тесті (`fv.stats().lastMs` на осіданні). */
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

/** Сітка 20 × 10 вузлів; 199 ребер уздовж шляху + 101 вертикальне (з іншими «полосами» через індекс) = 300. */
function bigRaw() {
  const nodes = Array.from({ length: 200 }, (_, i) => ({ id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: i % 20, row: Math.floor(i / 20) } }));
  const edges = [];
  for (let i = 0; i < 199; i++) edges.push({ from: "n" + i, to: "n" + (i + 1) });
  for (let i = 0; i < 101; i++) edges.push({ from: "n" + i, to: "n" + (i + 20) });
  return { version: 3, flows: [{ id: "f", nodes, edges }] };
}

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "perf|f|1280" }), bigRaw());
  await settled(page);
  return page;
}
/** Камера стоїть, замінників нема, стрілки намальовано. */
async function settled(page) {
  let prev = null, same = 0;
  for (let i = 0; i < 80; i++) {
    const r = await page.evaluate(() => { const c = window.fv.camera(), s = window.fv.stats(); return { k: `${c.x}|${c.y}|${c.s}`, s }; });
    same = r.k === prev && r.s.straight === 0 && r.s.visible > 0 ? same + 1 : 0;
    if (same >= 3) return r.s;
    prev = r.k; await page.waitForTimeout(100);
  }
  throw new Error("полотно не заспокоїлось");
}
/** Кроки зуму навколо точки: синхронні `wheel` (⌘) — кожен кличе `zoomAt` → `apply` → повне малювання. Повертає тривалість кожного кроку (мс) і
 *  внутрішній час малювання після нього (`stats().lastMs`; при `real` він хибний — годинник підмінено). `real`: годинник, що за виклик стрибає на секунду вперед, — «зум нещодавно» ніколи не істинне,
 *  усі кроки малюють справжні маршрути (так було до Т-Б21d); власний замір — через збережений справжній `performance.now`. */
const burst = (page, deltas, real = false) => page.evaluate(([ds, rl]) => {
  const root = document.querySelector("#flow-root"), r = root.getBoundingClientRect(), out = [], draw = [];
  const orig = performance.now.bind(performance);
  if (rl) { let n = 0; performance.now = () => (n += 1000); }
  try {
    for (const d of ds) {
      const t0 = orig();
      root.dispatchEvent(new WheelEvent("wheel", { deltaY: d, metaKey: true, clientX: r.left + 700, clientY: r.top + 400, bubbles: true, cancelable: true }));
      out.push(orig() - t0); draw.push(window.fv.stats().lastMs);
    }
  } finally { performance.now = orig; }
  return { out, draw, stats: window.fv.stats() };
}, [deltas, real]);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const STEPS = [...Array(12).fill(-25), ...Array(12).fill(25)];     // туди й назад: камера лишається в тому ж режимі й повертається

test("перф: зум 200/300 — з замінниками крок і малювання у рази дешевші за справжній маршрут (базовий крок вимірюється в самому тесті)", async (t) => {
  const page = await open();
  const st0 = await page.evaluate(() => window.fv.stats());
  assert.equal(st0.visible, 300, "усі 300 ребер у кадрі після вписування");
  const realStep = [], realDraw = [], fastStep = [], fastDraw = [];
  for (let i = 0; i < 3; i++) {
    const r = await burst(page, STEPS, true);
    assert.equal(r.stats.straight, 0, "базовий замір — справжні маршрути");
    realStep.push(...r.out);
    await settled(page);
    const f = await burst(page, STEPS);
    assert.ok(f.stats.straight > 0, `під час зуму — замінники: ${JSON.stringify(f.stats)}`);
    fastStep.push(...f.out); fastDraw.push(...f.draw);
    realDraw.push((await settled(page)).lastMs);        // осідання після замінників малює справжні маршрути на справжньому годиннику
  }
  const k = { step: median(fastStep) / median(realStep), draw: median(fastDraw) / median(realDraw) };
  t.diagnostic(`крок зуму: справжній ${median(realStep).toFixed(1)} мс → замінники ${median(fastStep).toFixed(1)} мс (відношення ${k.step.toFixed(2)}); `
    + `малювання стрілок: ${median(realDraw).toFixed(1)} → ${median(fastDraw).toFixed(1)} мс (${k.draw.toFixed(2)})`);
  assert.ok(k.draw <= 0.5, `малювання стрілок з замінниками мусить бути ≤ 50 % справжнього, а вийшло ${k.draw.toFixed(2)}`);
  assert.ok(k.step <= 0.75, `крок зуму з замінниками мусить бути ≤ 75 % справжнього, а вийшло ${k.step.toFixed(2)}`);
  const after = await settled(page);
  assert.equal(after.straight, 0);
  assert.equal(after.routed, after.visible, "після осідання — справжні маршрути всіх видимих ребер");
  t.diagnostic(`коробок ${after.boxes}, у середньому на маршрут ${after.nearAvg.toFixed(1)}`);
  assert.ok(after.boxes >= 200 && after.nearAvg <= after.boxes * 0.6, `ліктьовий маршрут бачить лише близькі коробки: ${after.nearAvg.toFixed(1)} з ${after.boxes}`);
  await page.close();
});

test("перф: у спокої маршрути ті самі, що дав би повний маршрут без замінників (еталон — сторінка, де час для замінників не настає)", async () => {
  const run = async (noStandIns) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
    await page.waitForFunction(() => window.fv && window.show);
    await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "perf|f|1280" }), bigRaw());
    await settled(page);
    const sBurst = (await burst(page, [-25, -25, 25, -25, 25, 25], noStandIns)).stats;
    const s = await settled(page);
    const out = await page.evaluate(() => ({ cam: window.fv.camera(), d: [...document.querySelectorAll(".fv-edges path.e")].map((p) => `${p.dataset.e}:${p.getAttribute("d")}`).sort() }));
    await page.close();
    return { out, sBurst, s };
  };
  const real = await run(true), subject = await run(false);
  assert.equal(real.sBurst.straight, 0, "в еталоні замінників не було");
  assert.ok(subject.sBurst.straight > 0, "у випробовуваному були");
  for (const k of ["x", "y", "s"]) assert.ok(Math.abs(real.out.cam[k] - subject.out.cam[k]) < 1e-6, `камера ${k} збіглась`);
  assert.equal(subject.out.d.length, real.out.d.length);
  assert.deepEqual(subject.out.d, real.out.d, "у спокої кожен шлях рівно той, що дає повне маршрутизування");
});
