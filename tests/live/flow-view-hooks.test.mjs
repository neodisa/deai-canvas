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
      const k = window.fv.kit(), c = k.frames().find((f) => f.id === "a"), el = document.querySelector('.fv-node[data-node="a"] > .fv-frame').getBoundingClientRect();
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

/* ── Т-В7b: замок полотна, розгортання кадру, гачок кліку поза екранами ── */
const evCount = (page, type) => page.evaluate((type) => window.events.filter((e) => e.type === type).length, type);
const clearEv = (page) => page.evaluate(() => { window.events.length = 0; });
const centerOf = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const focusA = async (page) => { await page.evaluate(() => window.fv.focus("a")); await page.waitForTimeout(150); };
const clickAt = async (page, sel) => { const p = await centerOf(page, sel); await page.mouse.click(p.x, p.y); };

test("unfold: vis < h до розгортання, vis === h після; повтор і не-довга сторінка — false; Promise — після перебудови; камера не рушилась; згортання — назад", async () => {
  const page = await open();
  await page.evaluate(() => window.__setT(1));
  await page.waitForTimeout(250);
  const get = () => page.evaluate(() => { const c = window.fv.kit().frames().find((f) => f.id === "l"); return [c.vis, c.h]; });
  const [v0, h0] = await get();
  assert.ok(v0 < h0, `довга сторінка згорнута: vis ${v0} < h ${h0}`);
  const cam0 = await cam(page);
  const r = await page.evaluate(async () => {
    const first = await window.fv.unfold("l", true);
    const k = window.fv.kit(), c = k.frames().find((f) => f.id === "l"), dom = document.querySelector('.fv-node[data-node="l"]').style.getPropertyValue("--xh");
    return { first, vis: c.vis, h: c.h, dom, again: await window.fv.unfold("l", true), notLong: await window.fv.unfold("a", true), unknown: await window.fv.unfold("zzz", true) };
  });
  assert.equal(r.first, true);
  assert.equal(r.vis, r.h, "після розгортання vis === h вже на момент, коли Promise вирішився");
  assert.ok(parseFloat(r.dom) > 800, `розгорнутий кадр виступає з коробки: --xh=${r.dom}`);
  assert.deepEqual([r.again, r.notLong, r.unknown], [false, false, false]);
  assert.deepEqual(await cam(page), cam0, "камера не рушилась");
  assert.equal(await page.evaluate(() => window.fv.unfold("l", false)), true);
  const [v2, h2] = await get();
  assert.ok(v2 < h2, "згорнули — vis знову менший за h");
  assert.equal(await page.evaluate(() => window.fv.unfold("l", false)), false);
  await page.evaluate(() => window.fv.unfold("l", true));
  const saved = await page.evaluate(() => window.localStorage.getItem(Object.keys(window.localStorage).find((k) => k.startsWith("dc-flow-full:")) ?? "") ?? "");
  assert.ok(saved.includes('"l"'), "рішення записане в `dc-flow-full:*`");
  await page.close();
});

test("setLock('comment'): порти й панель дій не зʼявляються, вузол не тягнеться, клік не вибирає; show() замок не скидає; невідомий режим = null; зняття повертає порти й панель", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await focusA(page);
  await page.locator('.fv-node[data-node="a"] > .fv-frame').hover();
  assert.ok(await page.locator(".fv-port").count() >= 1, "без замка порти є (контроль тесту)");
  await clickAt(page, '.fv-node[data-node="a"] > .fv-frame');
  assert.ok(await page.locator(".fv-act").count() >= 1, "без замка після вибору є панель дій (контроль тесту)");
  await page.evaluate(() => window.fv.select(null));
  await page.evaluate(() => { window.fv.setLock("comment"); window.show({ edit: true }); });
  assert.equal(await page.evaluate(() => window.fv.kit().locked()), "comment", "show() замок не скидає");
  assert.ok(await page.evaluate(() => document.querySelector(".fv-stage").classList.contains("fv-lock-comment")));
  await clearEv(page);
  await page.locator('.fv-node[data-node="a"] > .fv-frame').hover();
  assert.equal(await page.locator(".fv-port").count(), 0, "під замком порти не зʼявляються");
  await clickAt(page, '.fv-node[data-node="a"] > .fv-frame');
  assert.equal(await evCount(page, "select"), 0, "клік під comment вузла не вибирає");
  assert.equal(await page.locator(".fv-act").count(), 0, "панелі дій нема");
  const A = await page.locator('.fv-node[data-node="a"] > .fv-frame').boundingBox();
  await page.mouse.move(A.x + 40, A.y + 40); await page.mouse.down(); await page.mouse.move(A.x + 400, A.y + 40, { steps: 10 });
  assert.equal(await page.locator(".fv-node.dragging").count(), 0, "вузол не береться в перетягування");
  await page.mouse.up();
  assert.equal(await evCount(page, "savePos"), 0, "перетягування вузла під замком не пише pos");
  await page.evaluate(() => window.fv.setLock("bogus"));
  assert.equal(await page.evaluate(() => window.fv.kit().locked()), null, "невідомий режим = знято");
  await page.locator('.fv-node[data-node="a"] > .fv-frame').hover();
  assert.ok(await page.locator(".fv-port").count() >= 1, "після зняття порти вернулись");
  await clickAt(page, '.fv-node[data-node="a"] > .fv-frame');
  assert.ok(await page.locator(".fv-act").count() >= 1, "після зняття панель дій вернулась");
  await page.close();
});

test("setLock('walk'): вибір і ховер працюють, порти, панель дій і перетягування — ні; подія `lock` лише на справжню зміну", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.__lock = 0; window.fv.on("lock", () => { window.__lock += 1; }); window.fv.setLock("walk"); window.fv.setLock("walk"); });
  assert.equal(await page.evaluate(() => window.__lock), 1, "повторний замок — без події");
  await focusA(page);
  await clearEv(page);
  await clickAt(page, '.fv-node[data-node="a"] > .fv-frame');
  assert.equal(await evCount(page, "select"), 1, "у проході вибір працює");
  assert.equal(await page.locator(".fv-port").count(), 0, "порти під walk не зʼявляються");
  assert.equal(await page.locator(".fv-act").count(), 0, "панелі дій під walk нема");
  const A = await page.locator('.fv-node[data-node="a"] > .fv-frame').boundingBox();
  await page.mouse.move(A.x + 40, A.y + 40); await page.mouse.down(); await page.mouse.move(A.x + 400, A.y + 40, { steps: 10 });
  assert.equal(await page.locator(".fv-node.dragging").count(), 0, "вузол не береться в перетягування");
  await page.mouse.up();
  assert.equal(await evCount(page, "savePos"), 0, "перетягування під walk не пише pos");
  await page.evaluate(() => window.fv.setLock(null));
  assert.equal(await page.evaluate(() => window.__lock), 2);
  await page.close();
});

test("onLockedClick: під comment клік по Старту/рішенню/Фінішу/ребру кличе гачок рівно раз; по екрану (кадр і підпис) — ні; без замка і під walk — ні", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({}); window.setDeps({ onLockedClick: (ref) => window.events.push({ type: "locked", ref }) }); window.fv.setLock("comment"); });
  const hits = () => page.evaluate(() => window.events.filter((e) => e.type === "locked").map((e) => e.ref));
  await clearEv(page);
  await clickAt(page, '.fv-node[data-node="s"] .fv-term');
  assert.deepEqual(await hits(), ["s"], "Старт — один виклик з ref вузла");
  await clickAt(page, '.fv-node[data-node="d"] .fv-dec');
  await clickAt(page, '.fv-node[data-node="e"] .fv-term');
  assert.deepEqual(await hits(), ["s", "d", "e"]);
  await clearEv(page);
  await clickAt(page, '.fv-node[data-node="a"] > .fv-frame');
  await clickAt(page, '.fv-node[data-node="a"] .fv-head');
  await clickAt(page, '.fv-node[data-node="b"] > .fv-frame');
  assert.deepEqual(await hits(), [], "екран — гачок не кличеться (його бере коментатор)");
  assert.equal(await evCount(page, "select"), 0);
  const edge = await page.evaluate(() => { const g = document.querySelector("#flow-root .fv-hit"); if (!g) return null; const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  assert.ok(edge, "у фікстурі є ребро з зоною кліку");
  await page.mouse.click(edge.x, edge.y);
  const hs = await hits();
  assert.equal(hs.length, 1, "ребро — один виклик"); assert.match(hs[0], /^edge:\d+$/);
  await clearEv(page);
  await page.evaluate(() => window.fv.setLock("walk"));
  await clickAt(page, '.fv-node[data-node="s"] .fv-term');
  assert.deepEqual(await hits(), [], "під walk гачок не кличеться");
  await page.evaluate(() => window.fv.setLock(null));
  await clickAt(page, '.fv-node[data-node="s"] .fv-term');
  assert.deepEqual(await hits(), [], "без замка — теж ні");
  await page.evaluate(() => { window.setDeps({ onLockedClick: () => { throw new Error("boom"); } }); window.fv.setLock("comment"); });
  await clickAt(page, '.fv-node[data-node="s"] .fv-term');                       // гачок, що кинув, полотна не ламає
  assert.equal(await page.evaluate(() => window.fv.kit().locked()), "comment");
  await page.close();
});

test("I1: під setLock('comment') шар коментатора `[data-comment-layer]` не перехоплюється полотном — клік по бейджу, «Зберегти», колесо й клавіші в формі", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({}); window.mkLayer(); window.fv.setLock("comment"); });
  await clearEv(page);
  await page.locator("#cl-badge").click();
  assert.equal(await evCount(page, "layer-badge"), 1, "клік по бейджу кластера дійшов до шару (не з'їдений захопленням вказівника)");
  await page.locator("#cl-text").fill("правка");
  await page.locator("#cl-save").click();
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "layer-save").map((e) => e.text)), ["правка"], "«Зберегти» зберегло форму");
  await clearEv(page);
  const c0 = await cam(page);
  const box = await page.locator("#cl-text").boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.wheel(0, 120);
  await page.locator("#cl-text").focus(); await page.keyboard.press("n");
  await page.waitForTimeout(150);
  const ev = await page.evaluate(() => window.events.filter((e) => e.type === "layer-wheel" || e.type === "layer-keydown"));
  assert.ok(ev.some((e) => e.type === "layer-wheel") && ev.some((e) => e.type === "layer-keydown"), "події дійшли");
  assert.ok(ev.every((e) => e.prevented === false), `полотно не забрало колесо/клавішу з форми: ${JSON.stringify(ev)}`);
  assert.deepEqual(await cam(page), c0, "камера не їздила");
  await page.close();
});

/* ── Т-В7c: сцена `sceneAt(t, s)`, готовність `settled()`, режим `lite` ── */
/** Флоу тестів сцени: основний шлях s>a>b>d>l>e, ребро «поза шляхом» a>l, «назад» a#s1>a, чернетка «назад» b>a, ребро в стан a>a#p1. */
const SCENE_FLOW = () => {
  const raw = FLOW(), f = raw.flows[0];
  f.edges.push({ from: "a", to: "l" }, { from: "a#s1", to: "a", kind: "back" }, { from: "b", to: "a", kind: "back", draft: true }, { from: "a", to: "a#p1" });
  return raw;
};
async function openScene({ back = false, noDraftState = false } = {}) {
  const page = await open();
  await page.evaluate(([raw, back, nd]) => {
    if (nd) {       // порівняння з DOM: стан-чернетка на екрані — перешкода, а в сцені кадру нема; екран-чернетку прибираємо з ряду, щоб не було рівноцінних обходів «зверху/знизу»
      const f = raw.flows[0], a = f.nodes.find((n) => n.id === "a");
      a.states = a.states.filter((x) => x.id !== "dr");
      f.nodes.find((n) => n.id === "pn").pos = { col: 3, row: 1 };
    }
    window.BASE = raw;
    window.setDeps({ shotSrc: (k) => `/shot?page=${k}` });
    window.fv.setOptions({ back });
    window.show({});
  }, [SCENE_FLOW(), back, noDraftState]);
  await page.evaluate(() => window.__setT(1));
  await page.waitForTimeout(300);
  return page;
}
const sceneOf = (page, t, s) => page.evaluate(([t, s]) => JSON.parse(JSON.stringify(window.fv.sceneAt(t, s))), [t ?? null, s ?? null]);
const edgesOf = (sc) => sc.items.filter((i) => i.type === "edge");

test("sceneAt: форма сцени — {w,h,t,s,level,items}; на кадрах — frame зі src/srcW/srcH/k/caption, чернетка без знімка — noshot, стан-чернетка без кадру пропущена; рішення, Старт/Фініш, вкладений", async () => {
  const page = await openScene();
  const sc = await sceneOf(page, 1, 0.5);
  assert.equal(sc.level, "frames"); assert.equal(sc.t, 1); assert.equal(sc.s, 0.5);
  assert.ok(sc.w > 1000 && sc.h > 700, `розміри сцени: ${sc.w}×${sc.h}`);
  const by = (id) => sc.items.find((i) => i.id === id && i.type !== "edge");
  const fa = by("a");
  assert.equal(fa.type, "frame");
  assert.match(fa.src, /^\/shot\?/); assert.equal(fa.srcW, 1280); assert.equal(fa.srcH, 800); assert.equal(fa.k, 1); assert.equal(fa.caption.text, "welcome", "підпис — назва вузла, як над кадром на екрані");
  assert.ok(fa.w === 1280 && fa.h === 800 && !fa.noshot);
  assert.equal(by("l").srcH, 2400);
  assert.ok(by("l").h === 800 && by("l").k === 1, "довга сторінка згорнута: рамка — перший екран, k — масштаб знімка");
  assert.ok(by("a#s1") && by("a#p1"), "стани — окремими кадрами");
  assert.equal(by("a#dr"), undefined, "стан-чернетка без ключа кадру не має");
  assert.equal(by("pn").type, "frame"); assert.equal(by("pn").noshot, true); assert.equal(by("pn").src, null);
  assert.deepEqual([by("s").type, by("s").end, by("e").type, by("e").end, by("d").type, by("d").text], ["term", undefined, "term", true, "decision", "Так?"]);
  assert.ok(sc.items.every((i) => i.type === "edge" || (Number.isFinite(i.x) && Number.isFinite(i.y) && i.w > 0 && i.h > 0)));
  assert.ok(by("a#s1").y >= by("a").y + by("a").h, "ряд станів стоїть під вузлом");
  await page.close();
});

test("sceneAt: `size` тексту — як на екрані при цьому масштабі: термінал/рішення/підфлоу у світових px (× F), картка схеми й підпис кадру — екранні px / s", async () => {
  const page = await openScene();
  for (const s of [1, 0.05]) {
    const fr = await sceneOf(page, 1, s);
    const by = (id) => fr.items.find((i) => i.id === id && i.type !== "edge");
    for (const id of ["s", "d"]) assert.ok(by(id).size > 0 && Number.isFinite(by(id).size), `${id}: size є`);
    assert.ok(by("s").size <= 34 && by("d").size <= 32, "не більше екранного розміру в світових px");
    assert.equal(by("a").caption.size, Math.max(14, 13 / s));
    const sch = await sceneOf(page, 0, s), card = sch.items.find((i) => i.type === "card");
    assert.ok(Math.abs(card.size - Math.min(11 / s, 0.09 * card.w)) < 1e-6, `картка при s=${s}: ${card.size}`);
  }
  const near = (await sceneOf(page, 0, 1)).items.find((i) => i.type === "card").size, far = (await sceneOf(page, 0, 0.05)).items.find((i) => i.type === "card").size;
  assert.ok(far > near * 3, `далеко текст картки більший у світових px: ${near} → ${far}`);
  await page.close();
});

test("sceneAt: схема (t<0.5) — картки зі `members`, БЕЗ окремих карток станів і без frame; рівень міняється рівно на 0.5", async () => {
  const page = await openScene();
  const sc = await sceneOf(page, 0, 0.1);
  assert.equal(sc.level, "schema");
  assert.ok(!sc.items.some((i) => i.type === "frame"), "кадрів у схемі нема");
  const card = sc.items.find((i) => i.id === "a");
  assert.equal(card.type, "card"); assert.equal(card.title, "welcome");
  assert.deepEqual(card.members.map((m) => m.id), ["a#s1", "a#p1"]); assert.equal(card.more, 2);
  assert.ok(!sc.items.some((i) => i.id === "a#s1" || i.id === "a#p1" || i.id === "a#dr"), "окремих карток станів нема");
  assert.deepEqual([(await sceneOf(page, 0.4999, 1)).level, (await sceneOf(page, 0.5, 1)).level], ["schema", "frames"]);
  await page.close();
});

test("sceneAt(t, s): детермінована для фіксованої пари і НЕ залежить від cam.x/cam.y; масштаб s міняє товщину (екранні px / s)", async () => {
  const page = await openScene();
  const a = await page.evaluate(() => JSON.stringify(window.fv.sceneAt(1, window.fv.camera().s)));
  assert.equal(await page.evaluate(() => JSON.stringify(window.fv.sceneAt(1, window.fv.camera().s))), a, "повтор той самий");
  await page.evaluate(() => window.__setCam({ x: 777, y: -333 }));
  assert.equal(await page.evaluate(() => JSON.stringify(window.fv.sceneAt(1, window.fv.camera().s))), a, "cam.x/cam.y не впливають");
  const hi = await sceneOf(page, 1, 2), lo = await sceneOf(page, 1, 0.5);
  const e0 = (sc) => edgesOf(sc).find((e) => e.kind === "main");
  assert.ok(e0(hi).stroke < e0(lo).stroke, `товщина — функція s: ${e0(hi).stroke} проти ${e0(lo).stroke}`);
  assert.ok(Math.abs(e0(lo).stroke * 0.5 - 2.6) < 0.01, "екранна товщина основного ребра 2.6");
  const def = await page.evaluate(() => JSON.stringify(window.fv.sceneAt()));
  assert.equal(JSON.parse(def).t, 1); assert.equal(JSON.parse(def).s, (await cam(page)).s, "типово t = kit().t(), s = camera().s");
  await page.close();
});

test("sceneAt: ребра збігаються з тим, що намалював DOM (±1px): шлях сцени × s + камера = d у DOM; кінці й вістря на тому самому місці", async () => {
  const page = await openScene({ back: true, noDraftState: true });
  const r = await page.evaluate(() => {
    const c = window.fv.camera(), sc = window.fv.sceneAt(window.fv.kit().t(), c.s);
    const dom = [...document.querySelectorAll("#flow-root g[data-e]")].filter((g) => g.style.display !== "none").map((g) => ({ i: Number(g.dataset.e), d: g.querySelector("path.e").getAttribute("d"), head: g.querySelector("path.head").getAttribute("d") }));
    return { c, edges: sc.items.filter((i) => i.type === "edge"), dom };
  });
  const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);
  const toScr = (arr, c) => arr.map((v, k) => v * c.s + (k % 2 ? c.y : c.x));
  const same = new Set([0, 1, 2, 3, 4, 6, 8]);      // s>a, a>b, b>d, d>l, l>e, a#s1>a (назад), a>a#p1: без рівноцінних обходів, кадри станів — теж на тому ж місці; a>l (обхід через b) — на межі рівноцінних, не порівнюємо
  let compared = 0;
  for (const x of r.dom) {
    if (!same.has(x.i)) continue;
    const sc = r.edges[x.i] && r.edges.find((e) => e.d && nums(e.d).length === nums(x.d).length && toScr(nums(e.d), r.c).every((v, k) => Math.abs(v - nums(x.d)[k]) <= 1));
    assert.ok(sc, `ребро ${x.i}: у сцені нема шляху, що збігається з DOM ${x.d}`);
    assert.ok(toScr(nums(sc.head), r.c).every((v, k) => Math.abs(v - nums(x.head)[k]) <= 1), `вістря ребра ${x.i}`);
    compared++;
  }
  assert.equal(compared, 7, `порівняно ребер: ${compared}`);
  await page.close();
});

test("sceneAt: вид ребра — main лише для ребер основного шляху (mainEdgeSet), back — для «назад», решта other; draft/removing як на екрані; кожне ребро має box", async () => {
  const page = await openScene({ back: true });
  const sc = await sceneOf(page, 1, 0.5);
  const es = edgesOf(sc);
  const kinds = await page.evaluate(() => { const f = window.fv.kit().flow(); return f.edges.map((e, i) => [i, e.kind]); });
  assert.equal(es.length, 9, "усі дев'ять ребер (back уключено)");
  assert.deepEqual(es.map((e) => e.kind), ["main", "main", "main", "main", "main", "other", "back", "back", "other"], "порядок — як у файлі (ребро 5 — поза шляхом, 6–7 — назад)");
  assert.deepEqual(kinds.filter(([, k]) => k === "back").map(([i]) => i), [6, 7]);
  assert.ok(es[7].draft === true && !es[6].draft, "draft — лише чернеткове");
  for (const e of es) {
    assert.ok(e.box && e.box.w > 0 && e.box.h > 0, "box є");
    const n = e.d.match(/-?\d+(\.\d+)?/g).map(Number);
    for (let k = 0; k < n.length; k += 2) assert.ok(n[k] >= e.box.x - 0.01 && n[k] <= e.box.x + e.box.w + 0.01 && n[k + 1] >= e.box.y - 0.01 && n[k + 1] <= e.box.y + e.box.h + 0.01, "точка маршруту всередині box");
  }
  assert.equal(es[3].label.text, "так", "підпис гілки");
  await page.close();
});

test("sceneAt: «назад» — лише за опцією `back` (чернетка видна завжди, як на екрані)", async () => {
  const off = await openScene({ back: false });
  const e = edgesOf(await sceneOf(off, 1, 0.5));
  assert.equal(e.filter((x) => x.kind === "back").length, 1, "лише чернеткове «назад»");
  assert.ok(e.find((x) => x.kind === "back").draft);
  assert.equal(e.length, 8);
  await off.evaluate(() => window.fv.setOptions({ back: true }));
  assert.equal(edgesOf(await sceneOf(off, 1, 0.5)).filter((x) => x.kind === "back").length, 2);
  await off.close();
});

test("sceneAt → sceneToSvg: валідний SVG на обох рівнях; зафіксована товщина збігається з тією, що рахує малювальник (дзеркало KIND)", async () => {
  const page = await openScene({ back: true });
  const r = await page.evaluate(async () => {
    const { sceneToSvg } = await import("/app/flow-export-svg.js");
    const TOK = { main: "#111", other: "#222", back: "#333", draft: "#444", removing: "#555", ink: "#000", muted: "#777", chip: "#fff" };
    const out = {};
    for (const [name, t, s] of [["frames", 1, 0.5], ["schema", 0, 0.1]]) {
      const sc = window.fv.sceneAt(t, s), svg = sceneToSvg(sc, TOK, { scale: 0.5 });
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const bare = JSON.parse(JSON.stringify(sc)); bare.items.forEach((i) => { if (i.type === "edge") delete i.stroke; });
      out[name] = { ok: !doc.querySelector("parsererror"), paths: doc.querySelectorAll("path[data-kind]").length, edges: sc.items.filter((i) => i.type === "edge").length, same: svg === sceneToSvg(bare, TOK, { scale: 0.5 }),
        frames: doc.querySelectorAll("[data-frame]").length, cards: doc.querySelectorAll("[data-card]").length, tile: sceneToSvg(sc, TOK, { tile: { x: 0, y: 0, w: 400, h: 300 } }).length < svg.length };
    }
    return out;
  });
  assert.ok(r.frames.ok && r.schema.ok, "XML розбирається");
  assert.ok(r.frames.paths >= r.frames.edges && r.schema.paths >= r.schema.edges, "кожне ребро намальоване");
  assert.ok(r.frames.same && r.schema.same, "stroke сцени = stroke малювальника");
  assert.ok(r.frames.frames >= 5 && r.schema.cards >= 3 && r.schema.frames === 0);
  assert.ok(r.frames.tile, "плитка відсікає елементи (box працює)");
  await page.close();
});

test("settled(): вирішується лише коли всі `geoOf` відкритого флоу відповіли й розкладку перебудовано; без запитів — одразу", async () => {
  const page = await open();
  assert.equal(await page.evaluate(() => window.fv.settled().then(() => "ok")), "ok", "без очікуваних відповідей — готово");
  await page.evaluate(() => {
    window.__geo = []; window.__done = false;
    window.setDeps({ geoOf: (k) => new Promise((res) => window.__geo.push({ k, res })) });
    window.show({});
    window.fv.settled().then(() => { window.__done = true; });
  });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__done), false, "геометрії ще нема — не готово");
  const n = await page.evaluate(() => window.__geo.length);
  assert.ok(n >= 3, `запитано ключів: ${n}`);
  await page.evaluate(() => { for (const g of window.__geo.slice(1)) g.res(null); });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__done), false, "одна відповідь ще висить");
  await page.evaluate(() => window.__geo[0].res({ flow: {} }));
  await page.waitForFunction(() => window.__done === true);
  await page.close();
});

test("settled(): знищений вид не висить; відповідь, що кинула, не блокує", async () => {
  const page = await open();
  await page.evaluate(() => { window.setDeps({ geoOf: () => Promise.reject(new Error("збій")) }); window.show({}); });
  assert.equal(await page.evaluate(() => window.fv.settled().then(() => "ok")), "ok", "відхилена відповідь не блокує");
  const r = await page.evaluate(() => { window.setDeps({ geoOf: () => new Promise(() => {}) }); window.show({}); const p = window.fv.settled().then(() => "done"); window.fv.destroy(); return Promise.race([p, new Promise((res) => setTimeout(() => res("hang"), 800))]); });
  assert.equal(r, "done", "destroy() вирішує очікувачів");
  await page.close();
});

test("show({lite}): без <img> (жодного запиту знімка), без мінікарти й легенди; сцена несе src кадрів; show() без lite повертає знімки", async () => {
  const page = await open();
  await page.evaluate(() => window.setDeps({ shotSrc: () => "/__stub/1280x800.png" }));
  const reqs = [];
  page.on("request", (rq) => { if (/__stub\//.test(rq.url())) reqs.push(rq.url()); });
  await page.evaluate(() => window.show({ lite: true }));
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#flow-root img").count(), 0, "жодного <img>");
  assert.equal(await page.locator("#flow-root .fv-mini").count(), 0, "мінікарти нема");
  assert.equal(await page.locator("#flow-root .fv-legend").count(), 0, "легенди нема");
  assert.deepEqual(reqs, [], "жодного запиту знімка");
  assert.ok((await sceneOf(page, 1, 0.5)).items.some((i) => i.type === "frame" && i.src), "сцена все одно несе src");
  assert.ok(await page.evaluate(() => window.fv.kit().frames().length > 0), "кадри в kit() є");
  await page.evaluate(() => window.show({}));
  await page.waitForTimeout(400);
  assert.ok(await page.locator("#flow-root img").count() >= 2, "без lite знімки повернулись");
  assert.ok(await page.locator("#flow-root .fv-mini").count() === 1 && await page.locator("#flow-root .fv-legend").count() === 1, "мінікарта й легенда повернулись");
  assert.ok(reqs.length >= 1, "шпигун справді ловить запити");
  await page.close();
});

/* ── Т-В7c Step 0: `edgeGeoms` винесено з `draw` — те, що малює DOM, дає той самий код ── */
test("edgeGeoms: геометрія, яку віддає `kit().edgeGeomsNow()`, збігається зі шляхами, що намалював draw — на схемі, посередині морфу й на кадрах", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.setOptions({ back: true }));
  for (const target of [0, 0.3, 0.6, 1]) {
    await page.evaluate((t) => window.__setT(t), target);
    await page.waitForTimeout(300);                                  // затишшя: справжні маршрути замість прямих замінників
    const r = await page.evaluate(() => {
      const geoms = window.fv.kit().edgeGeomsNow();
      const dom = [...document.querySelectorAll("#flow-root g[data-e]")].map((g) => ({ i: Number(g.dataset.e), d: g.querySelector("path.e").getAttribute("d"), head: g.querySelector("path.head").getAttribute("d"), shown: g.style.display !== "none" }));
      return { geoms, dom };
    });
    const shown = r.dom.filter((x) => x.shown);
    assert.ok(shown.length >= 5, `t=${target}: у кадрі мають бути стрілки (${shown.length})`);
    for (const x of shown) {
      const g = r.geoms.find((q) => q.i === x.i);
      assert.ok(g && !g.hidden, `t=${target}: ребро ${x.i} є в геометрії`);
      assert.equal(g.d, x.d, `t=${target}: шлях ребра ${x.i}`);
      assert.equal(g.head, x.head, `t=${target}: вістря ребра ${x.i}`);
    }
    assert.equal(r.geoms.filter((g) => !g.hidden).length, shown.length, `t=${target}: приховані збігаються`);
  }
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
  await page.waitForSelector('.fv-node[data-node="a"] > .fv-frame img');
  const at = await FX.elementPoint(page, "a", (e) => e.tag === "button" && /підписатися/.test(e.text));
  const hit = await page.evaluate(({ x, y }) => { const r = document.querySelector('.fv-node[data-node="a"] > .fv-frame').getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }, at);
  assert.equal(hit, true, `точка кнопки ${JSON.stringify(at)} лежить на кадрі «a»`);
  await FX.putFlow(page, FX.withTitle(FLOW_LIVE, "Інша назва"));
  assert.equal(FX.readJson("it1", "flow.json").flows[0].title, "Інша назва");
  assert.deepEqual(FX.withoutNode(FLOW_LIVE, "b").flows[0].nodes.map((n) => n.id), ["s", "a", "e"]);
  assert.deepEqual(FX.withoutNode(FLOW_LIVE, "b").flows[0].edges.map((e) => `${e.from}>${e.to}`), ["s>a"], "ребра зниклого вузла прибрано");
  assert.deepEqual(FX.readComments(), [], "журнал порожній");
  assert.ok(env.url.startsWith("http://127.0.0.1:"));
  await page.close();
});

/* ── Т-В8: `view.setWalk(visual | null)` — підсвітка проходу на полотні (окремий шар від замка `walk`) ── */
const walkVisual = (page, pick) => page.evaluate(async (pick) => {
  const { walkInit, walkView, walkPick } = await import("/app/flow-walk.js");
  const flow = window.mkParsed(window.BASE).flows[0];
  let s = walkInit(flow);
  for (let k = 0; k < pick; k++) s = { ...s, i: s.i + 1 };
  const v = walkView(flow, s);
  window.fv.setWalk({ at: s.main[s.i], nodes: v.nodes, steps: v.steps, mainEdges: v.mainEdges, curEdge: v.curEdge });
  return { main: s.main, curEdge: v.curEdge, mainEdges: [...v.mainEdges] };
}, pick);
const wstate = (page) => page.evaluate(() => ({
  dim: [...document.querySelectorAll(".fv-node.dim")].map((e) => e.dataset.node).sort(),
  steps: Object.fromEntries([...document.querySelectorAll(".fv-node > .fv-step")].map((e) => [e.parentElement.dataset.node, e.textContent])),
  cur: [...document.querySelectorAll(".fv-node.cur")].map((e) => e.dataset.node),
  curStep: [...document.querySelectorAll(".fv-node > .fv-step.cur")].map((e) => e.parentElement.dataset.node),
  edgeDim: [...document.querySelectorAll(".fv-edges g.dim")].map((g) => Number(g.dataset.e)).sort((a, b) => a - b),
  edgeCur: [...document.querySelectorAll(".fv-edges g.cur")].map((g) => Number(g.dataset.e)),
  pulse: [...document.querySelectorAll(".fv-edges g.go-pulse")].map((g) => Number(g.dataset.e)),
  nSteps: document.querySelectorAll(".fv-step").length,
}));

test("setWalk: вузол поза шляхом приглушено, вузли шляху мають номери 1…n, поточний — .cur, поточна стрілка — cur + go-pulse", async () => {
  const page = await open();
  const w = await walkVisual(page, 2);                         // поточний — «b» (третій у шляху s,a,b,d,l,e)
  const st = await wstate(page);
  assert.deepEqual(st.dim, ["pn"], "приглушено лише вузол поза шляхом");
  assert.deepEqual(st.steps, { s: "1", a: "2", b: "3", d: "4", l: "5", e: "6" });
  assert.deepEqual(st.cur, ["b"]);
  assert.deepEqual(st.curStep, ["b"]);
  assert.ok(w.curEdge !== null);
  assert.deepEqual(st.edgeCur, [w.curEdge]);
  assert.deepEqual(st.pulse, [w.curEdge]);
  assert.deepEqual(st.edgeDim, [], "усі ребра фікстури лежать на шляху");
  await page.close();
});

test("setWalk: стрілка поза шляхом приглушена, поточна — ніколи (навіть коли її нема в mainEdges)", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.setWalk({ at: "a", nodes: new Set(["s", "a"]), steps: new Map([["s", 1], ["a", 2]]), mainEdges: new Set([0]), curEdge: 1 }));
  const st = await wstate(page);
  assert.deepEqual(st.edgeDim, [2, 3, 4], "ребро 0 на шляху, 1 — поточне, решта приглушені");
  assert.deepEqual(st.edgeCur, [1]);
  assert.deepEqual(st.dim, ["b", "d", "e", "l", "pn"]);
  assert.deepEqual(st.steps, { s: "1", a: "2" });
  await page.close();
});

test("setWalk: show() не скидає, крок рухається без перебудови DOM, setWalk(null) прибирає все", async () => {
  const page = await open();
  await walkVisual(page, 1);
  await page.evaluate(() => { window.__nodeA = document.querySelector('.fv-node[data-node="a"]'); window.__badge = window.__nodeA.querySelector(":scope > .fv-step"); });
  await page.evaluate(() => window.show({}));
  let st = await wstate(page);
  assert.deepEqual(st.dim, ["pn"]);
  assert.equal(st.nSteps, 6);
  assert.deepEqual(st.cur, ["a"]);
  await walkVisual(page, 3);
  st = await wstate(page);
  assert.deepEqual(st.cur, ["d"]);
  assert.equal(await page.evaluate(() => window.__nodeA === document.querySelector('.fv-node[data-node="a"]') && window.__badge === window.__nodeA.querySelector(":scope > .fv-step")), true, "вузол і значок — ті самі елементи");
  await page.evaluate(() => window.fv.setWalk(null));
  st = await wstate(page);
  assert.deepEqual(st, { dim: [], steps: {}, cur: [], curStep: [], edgeDim: [], edgeCur: [], pulse: [], nSteps: 0 });
  await page.close();
});

test("setWalk: розмітка в назві вузла не виконується; значки несуть лише числа", async () => {
  const page = await open();
  const EV = '<img src=x onerror="window.__xss=1">';
  await page.evaluate((evil) => { window.show({ parsed: window.mkParsed(window.evilRaw(evil)) }); }, EV);
  await page.evaluate(() => window.fv.setWalk({ at: "a", nodes: new Set(["a", "b"]), steps: new Map([["a", 1], ["b", 2]]), mainEdges: new Set([0]), curEdge: 0 }));
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator('#flow-root img[src="x"]').count(), 0);
  assert.deepEqual(await page.locator(".fv-step").allTextContents(), ["1", "2"]);
  await page.close();
});

/* ── flow-2c: П Т-В9 — оркестратор експорту над справжнім видом (оболонка — стаби `deps`) ── */
async function exportRun(page, kind, over = {}) {
  return page.evaluate(async ([kind, over]) => {
    const { createFlowExport } = await import("/app/flow-export.js");
    const { createFlowView } = await import("/app/flow-view.js");
    const log = { toasts: [], downloads: [], printed: null, lite: 0 };
    const parsed = window.mkParsed(window.BASE);
    const live = { t: (k, ...a) => (typeof k === "string" ? k + (a.length ? `(${a.join(",")})` : "") : k), view: () => window.fv, parsed: () => parsed, flowId: () => "f", width: () => 1280, iteration: () => "it3",
      now: () => new Date(2026, 10, 28), toast: (m) => log.toasts.push(m), copy: async () => !over.copyFails, download: (b, n) => log.downloads.push([n, b.type, b.size]),
      print: async (root) => { log.printed = { pages: root.querySelectorAll(".fx-page").length, foot: [...root.querySelectorAll(".fx-f")].map((e) => e.textContent), head: [...root.querySelectorAll(".fx-h")].map((e) => e.textContent), images: root.querySelectorAll("image").length }; },
      mkLiteView: (host) => { log.lite++; return createFlowView(host, { storage: null, shotSrc: () => "/__stub/1280x800.png", shotSize: () => ({ w: 1280, h: 800 }), geoOf: () => Promise.resolve(null), flowTitle: (id) => id }); } };
    const fx = createFlowExport({ ...live, t: undefined });
    const p = fx.run(kind);
    log.busyDuring = fx.busy(); if (over.second) { await fx.run(kind); }
    await p;
    log.busyAfter = fx.busy(); log.items = fx.items().map((i) => i.kind);
    return log;
  }, [kind, over]);
}
test("createFlowExport: png — файл `flow-<flowId>-<iteration>.png` через download; md — у буфер, а при відмові — файл <flowId>.md; повторний запуск під час роботи — тост fexBusy", async () => {
  const page = await open({ stubs: true });
  await page.evaluate(() => window.__setT(1));
  await page.waitForTimeout(300);
  const png = await exportRun(page, "png");
  assert.equal(png.downloads.length, 1); assert.equal(png.downloads[0][0], "flow-f-it3.png"); assert.equal(png.downloads[0][1], "image/png"); assert.ok(png.downloads[0][2] > 1000);
  assert.deepEqual(png.items, ["pdf1", "pdfall", "png", "md"]); assert.equal(png.busyAfter, false);
  const md = await exportRun(page, "md");
  assert.equal(md.downloads.length, 0); assert.match(md.toasts[0], /^Скопійовано|^fexToastCopied/);
  const md2 = await exportRun(page, "md", { copyFails: true });
  assert.equal(md2.downloads[0][0], "f.md");
  const busy = await exportRun(page, "md", { second: true });
  assert.ok(busy.busyDuring, "під час роботи busy() = true"); assert.ok(busy.toasts.some((m) => /fexBusy|ще триває/.test(m)));
  await page.close();
});

test("createFlowExport: pdf1 — сторінки з шапкою (шлях · ітерація · дата) і підвалом; pdfall — порожні флоу пропущено, офскрін-вид по одному й знищується", async () => {
  const page = await open({ stubs: true });
  await page.evaluate(() => window.__setT(1));
  await page.waitForTimeout(300);
  const one = await exportRun(page, "pdf1");
  assert.ok(one.printed.pages >= 1); assert.match(one.printed.head[0], /it3 · 28\.11\.2026$/); assert.match(one.printed.foot[0], /^Сторінка 1 з /);
  assert.equal(one.lite, 0, "pdf1 не створює офскрін-вид");
  const all = await exportRun(page, "pdfall");
  assert.equal(all.lite, 1, "флоу `g` порожній — пропущено, офскрін-вид один");
  assert.ok(all.printed.pages >= 1);
  assert.equal(await page.evaluate(() => document.querySelectorAll(".fv-root").length), 1, "офскрін-вид знищено, контейнер прибрано");
  await page.close();
});
