// Т-В7a: гачки полотна для коментарів, проходу й експорту — `kit().frames/framesAt/imageOf`, публічна `flyTo`, `focus(ref, {withNext, minS})`,
// `focus('n#st')` (кадр стану), подія `camera` (регресія: раз на кадр і лише на зміну). Каркас — `flow-view.test.mjs` (фікстура-сторінка без застосунку).
// Другий блок — дим-тест спільної живої фікстури `_flow-fixture.mjs` (справжній сервер, справжня зʼємка): `openFlow`, `elementPoint`, `putFlow`, `readComments`.
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { stubPng } from "./_flow-fixture.mjs";
import * as FX from "./_flow-fixture.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
let browser, srv, base;
test.before(async () => {
  browser = await chromium.launch();
  srv = http.createServer(async (req, res) => {
    try {
      const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const stub = /^\/__stub\/(\d+)x(\d+)\.png$/.exec(pn);
      if (stub) { res.setHeader("Content-Type", "image/png"); return res.end(stubPng(Number(stub[1]), Number(stub[2]))); }
      const p = path.join(ROOT, pn);
      if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
      res.setHeader("Content-Type", TYPES[path.extname(p)] ?? "application/octet-stream");
      res.end(await readFile(p));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(async () => { await browser.close(); srv.close(); });

/** Флоу тестів: екран `a` із трьома станами (сторінка, параметр, чернетка без ключа), `b`, довга сторінка `l`, екран-чернетка `pn`, рішення, Старт і Фініш. */
const FLOW = () => ({ version: 3, flows: [{ id: "f", title: "Хуки", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } },
  { id: "a", page: "welcome", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "signup-taken" }, { id: "p1", state: { q: "x" } }, { id: "dr", draft: true }] },
  { id: "b", page: "signup", pos: { col: 2, row: 0 } },
  { id: "pn", kind: "screen", draft: true, label: "Нова", pos: { col: 3, row: 0 } },
  { id: "d", kind: "decision", label: "Так?", pos: { col: 4, row: 0 } },
  { id: "l", page: "long", pos: { col: 5, row: 0 } },
  { id: "e", kind: "end", pos: { col: 6, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "d" }, { from: "d", to: "l", kind: "branch", label: "так" }, { from: "l", to: "e" }], path: ["s", "a", "b", "d", "l", "e"] }] });

async function open({ viewport = { width: 1440, height: 900 }, stubs = false } = {}) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate((raw) => {
    window.BASE = raw;
    /* Довга сторінка — 1280×2400; решта — 1280×800. */
    window.setDeps({ shotSize: (k) => (k === "long" ? { w: 1280, h: 2400 } : { w: 1280, h: 800 }) });
  }, FLOW());
  if (stubs) await page.evaluate(() => window.setDeps({ shotSrc: () => "/__stub/1280x800.png" }));
  await page.evaluate(() => window.show({}));
  return page;
}
const cam = (page) => page.evaluate(() => window.fv.camera());
const ids = (cards) => cards.map((c) => c.id);

test("frames(): область кадру збігається з `.fv-frame` у DOM — на t=1 і посередині морфу; x/y/w як `rectOf`", async () => {
  const page = await open();
  for (const target of [1, 0.6]) {
    await page.evaluate((t) => window.__setT(t), target);
    const r = await page.evaluate(() => {
      const k = window.fv.kit(), c = k.frames().find((f) => f.id === "a"), el = document.querySelector('.fv-node[data-node="a"] .fv-frame').getBoundingClientRect();
      const w = k.toWorld(el.left, el.top), rect = k.rectOf("a");
      return { card: { x: c.x, y: c.y, w: c.w }, dom: { x: w.x, y: w.y, w: el.width / k.scale() }, rect, t: k.t() };
    });
    assert.ok(Math.abs(r.t - target) < 0.02, `камера не стала на t=${target}: ${r.t}`);
    for (const key of ["x", "y", "w"]) assert.ok(Math.abs(r.card[key] - r.dom[key]) <= 1, `t=${target}: ${key} картка ${r.card[key]} ≠ DOM ${r.dom[key]}`);
    for (const key of ["x", "y", "w"]) assert.ok(Math.abs(r.card[key] - r.rect[key]) <= 0.01, `t=${target}: ${key} картка ≠ rectOf`);
  }
  await page.close();
});

test("framesAt: схема (t<0.5) — картки зі `members`, без кадрів станів і чернеток; t≥0.5 — плоско; межа рівно на 0.5", async () => {
  const page = await open();
  await page.evaluate(() => window.__setT(1));
  const r = await page.evaluate(() => {
    const k = window.fv.kit(), s = k.framesAt(0), f = k.framesAt(1);
    return { s: s.map((c) => [c.id, c.schema, c.page, c.state, (c.members || []).map((m) => [m.id, m.page, m.state])]), f: f.map((c) => [c.id, c.schema, c.page, c.state, c.key]),
      below: k.framesAt(0.4999).every((c) => c.schema === true), at: k.framesAt(0.5).every((c) => c.schema === false), clamp: [k.framesAt(-3).length, k.framesAt(7).length, k.framesAt(NaN).length] };
  });
  assert.deepEqual(r.s.map((c) => c[0]), ["a", "b", "l"], "схема: екрани з кадром, без Старту, Фінішу, рішення й екрана-чернетки");
  assert.deepEqual(r.s.find((c) => c[0] === "a"), ["a", true, "welcome", null, [["a#s1", "signup-taken", null], ["a#p1", "welcome", { q: "x" }]]], "стан-чернетка без ключа в `members` не входить");
  assert.deepEqual(r.f.map((c) => c[0]), ["a", "a#s1", "a#p1", "b", "l"], "t=1: стани окремими кадрами, чернетки й рішення пропущено");
  assert.deepEqual(r.f.find((c) => c[0] === "a#s1").slice(1, 4), [false, "signup-taken", null], "стан-сторінка: page зі стану, state — null");
  assert.deepEqual(r.f.find((c) => c[0] === "a#p1").slice(1, 4), [false, "welcome", { q: "x" }], "стан-параметр: page вузла, state зі стану");
  assert.equal(r.below, true, "0.4999 — ще схема");
  assert.equal(r.at, true, "рівно 0.5 — уже кадри");
  assert.deepEqual(r.clamp, [3, 5, 0], "t затискається до [0,1]; NaN — порожньо");
  await page.close();
});

test("framesAt(0) на t=0 збігається з rectOf (коробка схеми); довга сторінка: h — висота знімка, vis — лише перший екран, k — масштаб знімка", async () => {
  const page = await open();
  await page.evaluate(() => window.__setT(0));
  const r = await page.evaluate(() => {
    const k = window.fv.kit(), a = k.framesAt(0).find((c) => c.id === "a"), rect = k.rectOf("a"), l = k.framesAt(1).find((c) => c.id === "l"), b = k.framesAt(1).find((c) => c.id === "b");
    return { a: { x: a.x, y: a.y, w: a.w }, rect, l: { h: l.h, vis: l.vis, k: l.k, w: l.w }, b: { h: b.h, vis: b.vis, k: b.k } };
  });
  for (const key of ["x", "y", "w"]) assert.ok(Math.abs(r.a[key] - r.rect[key]) <= 0.01, `${key}: ${r.a[key]} ≠ ${r.rect[key]}`);
  assert.equal(r.l.h, 2400);
  assert.ok(Math.abs(r.l.vis - 800) < 1, `згорнута довга: видимі 800 px знімка, а не ${r.l.vis}`);
  assert.ok(Math.abs(r.l.k - r.l.w / 1280) < 1e-9);
  assert.equal(r.b.vis, r.b.h, "коротка сторінка видна цілком");
  await page.close();
});

test("imageOf: <img> кадру вузла й стану; чернетки, не-екрани й зайвий ref — null", async () => {
  const page = await open({ stubs: true });
  const r = await page.evaluate(() => {
    const k = window.fv.kit(), src = (ref) => k.imageOf(ref)?.getAttribute("src") ?? null;
    return { a: src("a"), s1: src("a#s1"), dr: src("a#dr"), pn: src("pn"), d: src("d"), none: src("zzz"), odd: src(42), isImg: k.imageOf("a") instanceof HTMLImageElement,
      same: k.imageOf("a") === document.querySelector('.fv-node[data-node="a"] > .fv-frame img') };
  });
  assert.deepEqual([r.a, r.s1], ["/__stub/1280x800.png", "/__stub/1280x800.png"]);
  assert.deepEqual([r.dr, r.pn, r.d, r.none, r.odd], [null, null, null, null, null]);
  assert.equal(r.isImg && r.same, true);
  const bare = await open();
  assert.equal(await bare.evaluate(() => window.fv.kit().imageOf("a")), null, "знімка нема — <img> нема");
  await bare.close(); await page.close();
});

test("on('camera'): регресія — рівно одна подія на зміну камери за один кадр, жодної на show() без зміни", async () => {
  const page = await open();
  await page.evaluate(() => { window.__cam = []; window.fv.on("camera", (c) => window.__cam.push(c)); });
  await page.evaluate(() => window.show({}));
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__cam.length), 0, "show() без зміни камери мовчить");
  const c0 = await cam(page);
  await page.evaluate((c) => window.fv.flyTo({ x: c.x + 50, y: c.y + 20, s: c.s }, 0), c0);
  const ev = await page.evaluate(() => window.__cam.slice());
  assert.equal(ev.length, 1, `миттєвий політ — один apply, одна подія, а не ${ev.length}`);
  assert.deepEqual([ev[0].x, ev[0].y, ev[0].s], [c0.x + 50, c0.y + 20, c0.s], "подія несе нову камеру");
  await page.evaluate((c) => window.fv.flyTo({ x: c.x + 50, y: c.y + 20, s: c.s }, 0), c0);
  assert.equal(await page.evaluate(() => window.__cam.length), 1, "та сама камера вдруге — без події");
  await page.close();
});

test("flyTo: Promise вирішується по приземленню; новий політ скасовує біжучий (його Promise вирішується одразу), камера лягає на другу ціль", async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const c = window.fv.camera(), A = { x: c.x + 300, y: c.y + 100, s: c.s }, B = { x: c.x - 120, y: c.y + 40, s: c.s * 1.4 };
    let first = false, second = false;
    const p1 = window.fv.flyTo(A, 900).then(() => { first = true; });
    await new Promise((r) => setTimeout(r, 120));
    const mid = window.fv.camera();
    const p2 = window.fv.flyTo(B, 200).then(() => { second = true; });
    await Promise.resolve(); await Promise.resolve();
    const cancelled = { first, second };
    await p2; await p1;
    const end = window.fv.camera();
    const bad = await window.fv.flyTo({ x: NaN, y: 0, s: 1 });
    const inf = await window.fv.flyTo({ x: 0, y: 0, s: Infinity }, 100);
    const instant = await window.fv.flyTo({ x: end.x, y: end.y, s: end.s }, 0);
    return { cancelled, mid: { moved: mid.x !== c.x, x: mid.x }, end, B, A, afterBad: window.fv.camera(), bad, inf, instant };
  });
  assert.equal(r.mid.moved, true, "політ справді почався");
  assert.deepEqual(r.cancelled, { first: true, second: false }, "перший Promise вирішено скасуванням одразу, другий ще летить");
  assert.ok(Math.abs(r.end.x - r.B.x) < 0.5 && Math.abs(r.end.y - r.B.y) < 0.5 && Math.abs(r.end.s - r.B.s) < 1e-6, `камера лягла на другу ціль, а не на ${JSON.stringify(r.end)}`);
  assert.deepEqual([r.afterBad.x, r.afterBad.s], [r.end.x, r.end.s], "нескінченна й NaN-ціль камеру не рухають");
  await page.close();
});

test("focus(withNext): обидва вузли в кадрі — камера по центру пари; minS вище за масштаб пари — лише перший; без withNext — як раніше", async () => {
  const page = await open({ viewport: { width: 1800, height: 900 } });
  const mid = (ref) => page.evaluate((ref) => { const k = window.fv.kit(), r = k.rectOf(ref), c = window.fv.camera();
    return { cx: (c.W / 2 - c.x) / c.s, cy: (c.H / 2 - c.y) / c.s, s: c.s, r }; }, ref);
  await page.evaluate(() => window.fv.focus("a", { withNext: "b", minS: 0.05 }));
  const pair = await mid("a");
  const b = await page.evaluate(() => window.fv.kit().rectOf("b"));
  const midX = (pair.r.x + b.x + b.w) / 2;
  assert.ok(Math.abs(pair.cx - midX) < 1, `центр пари ${midX}, камера дивиться в ${pair.cx}`);
  await page.evaluate(() => window.fv.focus("a", { withNext: "b", minS: 0.99 }));
  const one = await mid("a");
  assert.ok(Math.abs(one.cx - (one.r.x + one.r.w / 2)) < 1, "minS недосяжний — камера на першому вузлі");
  assert.ok(Math.abs(one.cx - pair.cx) > 100, "центр лише першого ≠ центр пари");
  await page.evaluate(() => window.fv.focus("a"));
  const solo = await mid("a");
  assert.ok(Math.abs(solo.cx - one.cx) < 1 && Math.abs(solo.s - one.s) < 1e-9, "без withNext — те саме, що з недосяжним minS");
  const p = await page.evaluate(() => { const r = window.fv.focus("a", { withNext: "b" }); return r instanceof Promise; });
  assert.equal(p, true, "focus повертає Promise");
  await page.close();
});

test("focus('n#st'): камера вписує кадр СТАНУ (його центр — по центру екрана), а не вузол", async () => {
  const page = await open();
  await page.evaluate(() => { const c = window.fv.camera(); return window.fv.flyTo({ s: 0.55, x: c.x, y: c.y }, 0); });
  await page.waitForTimeout(250);                                    // розкладка під кадрами (вимір місця станів) встигає осістись
  const ref = "a#s1";
  const r = await page.evaluate(async (ref) => {
    await window.fv.focus(ref);
    const k = window.fv.kit(), st = k.rectOf(ref), node = k.rectOf("a"), c = window.fv.camera();
    const mid = (b) => ({ x: c.x + (b.x + b.w / 2) * c.s, y: c.y + (b.y + b.h / 2) * c.s });
    return { st: mid(st), node: mid(node), W: c.W, H: c.H, stBox: { l: c.x + st.x * c.s, t: c.y + st.y * c.s, r: c.x + (st.x + st.w) * c.s, b: c.y + (st.y + st.h) * c.s } };
  }, ref);
  /* Поля фокуса — 140/170/280/290 (над кадром місце під підпис, тож кадр стоїть на 25 світових px нижче середини): 25 × 0.55 ≈ 14 px. */
  assert.ok(Math.abs(r.st.x - r.W / 2) <= 6 && Math.abs(r.st.y - (r.H / 2 + 25 * 0.55)) <= 6, `центр стану ${JSON.stringify(r.st)} ≠ центр екрана ${r.W / 2},${r.H / 2}`);
  assert.ok(Math.abs(r.node.y - r.H / 2) > 100, "а вузол — не в центрі (інакше тест не відрізнив би стан від вузла)");
  assert.ok(r.stBox.l >= 0 && r.stBox.t >= 0 && r.stBox.r <= r.W && r.stBox.b <= r.H, "кадр стану цілком у вікні");
  const none = await page.evaluate(async () => { const c0 = window.fv.camera(); await window.fv.focus("zzz#s1"); const c1 = window.fv.camera(); return [c0.x, c0.y, c0.s].join() === [c1.x, c1.y, c1.s].join(); });
  assert.equal(none, true, "нема вузла — камера на місці");
  await page.close();
});

/* ── спільна жива фікстура `_flow-fixture.mjs`: дим-тест на справжньому сервері ── */
const live = process.env.FLOW_FIXTURE_SMOKE === "0" ? test.skip : test;
live("_flow-fixture: openFlow піднімає «Флоу» зі знімками, elementPoint знаходить кнопку на кадрі, putFlow оновлює файл, readComments читає журнал", async (t) => {
  const env = await FX.setupFlowFixture({ portBase: 20700 });
  t.after(() => FX.teardownFlowFixture());
  const FLOW_LIVE = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
    { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
    { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };
  const page = await FX.openFlow(FLOW_LIVE);
  assert.equal(await page.locator("#flow-root .fv-node").count() >= 4, true);
  await FX.zoomTo(page, 1);
  await page.waitForSelector('.fv-node[data-node="a"] .fv-frame img');
  const at = await FX.elementPoint(page, "a", (e) => e.tag === "button" && /підписатися/.test(e.text));
  const hit = await page.evaluate(({ x, y }) => { const r = document.querySelector('.fv-node[data-node="a"] .fv-frame').getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }, at);
  assert.equal(hit, true, `точка кнопки ${JSON.stringify(at)} лежить на кадрі «a»`);
  await FX.putFlow(page, FX.withTitle(FLOW_LIVE, "Інша назва"));
  assert.equal(FX.readJson("it1", "flow.json").flows[0].title, "Інша назва");
  assert.deepEqual(FX.withoutNode(FLOW_LIVE, "b").flows[0].nodes.map((n) => n.id), ["s", "a", "e"]);
  assert.deepEqual(FX.withoutNode(FLOW_LIVE, "b").flows[0].edges.map((e) => `${e.from}>${e.to}`), ["s>a"], "ребра зниклого вузла прибрано");
  assert.deepEqual(FX.readComments(), [], "журнал порожній");
  assert.ok(env.url.startsWith("http://127.0.0.1:"));
  await page.close();
});
