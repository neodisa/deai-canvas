/**
 * Живі тести редагування на полотні (етап Б, доріжка А): хуки `edit`/`kit()`/`on()`/`onDblClick`/`onIntent`, поле правки на місці
 * (`flow-inline.js`), рендер чернеток. Каркас — як у `flow-view.test.mjs`: та сама фікстура `flow-view.html`.
 * Правило видимості (урок етапу А): кожен елемент UI перевіряється на ВИДИМІСТЬ і ненульовий розмір, а не лише на наявність у DOM.
 */
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { INTENTS } from "../../app/flow-mutate.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
/* 1×1 прозорий PNG: заглушка для запитів знімків, яких тест не просить (запит усе одно видно в `page.on('request')`). */
const PNG1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
let browser, srv, base;
test.before(async () => {
  browser = await chromium.launch();
  srv = http.createServer(async (req, res) => {
    try {
      const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (pn.startsWith("/__stub/")) { res.setHeader("Content-Type", "image/png"); return res.end(PNG1); }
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

async function open(viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => window.show({}));
  return page;
}
const cam = (page) => page.evaluate(() => window.fv.camera());
/** Камера стоїть: три підряд однакові зразки (політ і вписування анімуються). */
async function camSettled(page) {
  let prev = null, same = 0;
  for (let i = 0; i < 60; i++) {
    const c = await cam(page), cur = `${c.x}|${c.y}|${c.s}`;
    same = cur === prev ? same + 1 : 0;
    if (same >= 3) return c;
    prev = cur; await page.waitForTimeout(100);
  }
  throw new Error("камера не заспокоїлась");
}
/** Елемент ВИДИМИЙ: має ненульову коробку, не прозорий (добуток `opacity` предків) і не `visibility:hidden`. Повертає коробку. */
async function visibleBox(loc) {
  const b = await loc.boundingBox();
  assert.ok(b && b.width > 0 && b.height > 0, "елемент без розміру");
  const st = await loc.evaluate((el) => {
    let o = 1, who = "";
    for (let e = el; e; e = e.parentElement) { const x = Number(getComputedStyle(e).opacity); if (x < 1 && !who) who = `${e.tagName}.${e.className}`; o *= x; }
    return { o, vis: getComputedStyle(el).visibility, who };
  });
  assert.ok(st.o > 0.5, `елемент прозорий (opacity ${st.o}, винен ${st.who})`);
  assert.equal(st.vis, "visible");
  return b;
}
const eventsOf = (page, type) => page.evaluate((t) => window.events.filter((e) => e.type === t), type);

/* ── edit / kit / on ── */

test("edit:false — позначки редагування на полотні нема; edit:true — є; readonly перебиває edit", async () => {
  /* Порти й панелі дій — Т-Б10/Т-Б12b: тут перевіряється САМ прапорець (клас стадії й `kit().editable()`), на якому вони триматимуться. */
  const page = await open();
  const st = () => page.evaluate(() => ({ cls: document.querySelector(".fv-stage").classList.contains("editing"), ed: window.fv.kit().editable() }));
  assert.deepEqual(await st(), { cls: false, ed: false }, "за замовчуванням edit = false");
  await page.evaluate(() => window.show({ edit: true }));
  assert.deepEqual(await st(), { cls: true, ed: true });
  await page.evaluate(() => window.show({ edit: true, readonly: true }));
  assert.deepEqual(await st(), { cls: false, ed: false }, "readonly перебиває edit");
  await page.evaluate(() => window.show({ edit: true }));
  await page.evaluate(() => window.show({}));
  assert.deepEqual(await st(), { cls: false, ed: false }, "наступний show() без edit знімає прапорець");
  await page.close();
});

test("kit().rectOf і cellAt узгоджені з вузлами; refAt знаходить кадр стану", async () => {
  const page = await open();
  const k = await page.evaluate(() => { const kit = window.fv.kit(); const r = kit.rectOf("b"); return { r, c: kit.cellAt(r.x + 5, r.y + 5), s: !!kit.rectOf("b#s1") }; });
  assert.deepEqual(k.c, { col: 1, row: 0 });
  assert.ok(k.r.w > 0 && k.r.h > 0);
  assert.equal(k.s, true, "кадр стану має прямокутник");
  const refs = await page.evaluate(() => {
    const kit = window.fv.kit();
    return { st: kit.refAt(document.querySelector('.fv-state[data-ref="b#s1"] .fv-frame')), nd: kit.refAt(document.querySelector('.fv-node[data-node="a"] .fv-frame')),
      none: kit.refAt(document.body), edge: kit.edgeAt(document.querySelector('g[data-e="0"] .fv-hit')), noEdge: kit.edgeAt(document.body) };
  });
  assert.deepEqual(refs, { st: "b#s1", nd: "a", none: null, edge: 0, noEdge: null });
  await page.close();
});

test("kit().rectOf: withAnatomy додає висоту «під кадром» (лише на кадрах); невідомий вузол — null", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.focus("b"));
  await camSettled(page);
  const r = await page.evaluate(() => { const kit = window.fv.kit(); return { a: kit.rectOf("b"), b: kit.rectOf("b", { withAnatomy: true }), none: kit.rectOf("nope"), t: kit.t() }; });
  assert.equal(r.t, 1, "на кадрах t = 1");
  assert.equal(r.none, null);
  assert.deepEqual([r.a.x, r.a.y, r.a.w], [r.b.x, r.b.y, r.b.w]);
  assert.ok(r.b.h > r.a.h, `з анатомією вище (${r.b.h} проти ${r.a.h}): стани й рядки анатомії під кадром`);
  await page.close();
});

test("kit().cellAt: клітинка за rec.c/rec.r, а не за індексом масиву (порожня колонка між зайнятими); віртуальна — з virt", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [
    { id: "p", page: "welcome", pos: { col: 0, row: 0 } }, { id: "q", page: "signup", pos: { col: 3, row: 0 } }], edges: [] }] }) }));
  const r = await page.evaluate(() => {
    const kit = window.fv.kit(), rq = kit.rectOf("q"), rp = kit.rectOf("p");
    return { q: kit.cellAt(rq.x + 5, rq.y + 5), p: kit.cellAt(rp.x + 5, rp.y + 5), virt: kit.cellAt(rq.x + rq.w + 5000, rq.y + 5), below: kit.cellAt(rq.x + 5, rq.y + 90000) };
  });
  assert.deepEqual(r.q, { col: 3, row: 0 }, "друга колонка за індексом була б 1");
  assert.deepEqual(r.p, { col: 0, row: 0 });
  assert.deepEqual(r.virt, { col: 4, row: 0, virt: true }, "за останньою колонкою — віртуальна");
  assert.deepEqual(r.below, { col: 3, row: 1, virt: true }, "під останнім рядом — віртуальна");
  await page.close();
});

test("kit(): toWorld/toScreen взаємно обернені й узгоджені з камерою; scale/width/flow/parsed/selection/hoverRef", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  const k = await page.evaluate(() => {
    const kit = window.fv.kit(), c = window.fv.camera(), root = document.querySelector("#flow-root").getBoundingClientRect();
    const w = kit.toWorld(root.left + 300, root.top + 200), s = kit.toScreen(w.x, w.y);
    return { w, s, c, scale: kit.scale(), width: kit.width(), flow: kit.flow().id, parsed: kit.parsed().flows.length, sel: kit.selection(), hov: kit.hoverRef(),
      stage: kit.stage.classList.contains("fv-stage"), world: kit.world.classList.contains("fv-world"), ports: kit.ports.classList.contains("fv-ports"), labels: kit.labels.classList.contains("fv-labels") };
  });
  assert.ok(Math.abs(k.s.x - 300) < 0.01 && Math.abs(k.s.y - 200) < 0.01, "toScreen(toWorld(p)) = p (відносно стадії)");
  assert.ok(Math.abs(k.w.x - (300 - k.c.x) / k.c.s) < 0.01 && Math.abs(k.w.y - (200 - k.c.y) / k.c.s) < 0.01, "світова точка за камерою");
  assert.equal(k.scale, k.c.s);
  assert.equal(k.width, 1280);
  assert.equal(k.flow, "f");
  assert.equal(k.parsed, 2);
  assert.deepEqual(k.sel, { type: "node", id: "a" });
  assert.equal(k.hov, null);
  assert.deepEqual([k.stage, k.world, k.ports, k.labels], [true, true, true, true]);
  await page.close();
});

test("kit().edgeAnchor(i): екранна середина ребра збігається з центром його підпису — і після панорами", async () => {
  const page = await open();
  const centre = (i) => page.evaluate((i) => {
    const l = document.querySelector(`.fv-lbl[data-e="${i}"]`).getBoundingClientRect(), r = document.querySelector("#flow-root").getBoundingClientRect();
    return { lbl: { x: l.left + l.width / 2 - r.left, y: l.top + l.height / 2 - r.top }, a: window.fv.kit().edgeAnchor(i) };
  }, i);
  let c = await centre(2);                        // d → b «ні»: підпис гілки видно завжди
  assert.ok(c.a, "ребро з підписом має точку");
  assert.ok(Math.abs(c.a.x - c.lbl.x) < 2 && Math.abs(c.a.y - c.lbl.y) < 2, `${JSON.stringify(c)}`);
  const y0 = (await cam(page)).y;
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 120);                 // чисте панорамування: лише зсув шарів
  await page.waitForFunction((y) => window.fv.camera().y !== y, y0);
  c = await centre(2);
  assert.ok(Math.abs(c.a.x - c.lbl.x) < 2 && Math.abs(c.a.y - c.lbl.y) < 2, `після панорами: ${JSON.stringify(c)}`);
  assert.equal(await page.evaluate(() => window.fv.kit().edgeAnchor(99)), null, "немає такого ребра — null");
  await page.close();
});

test("view.on: camera ({x,y,s}) на кожен рух камери, render після show()/setOptions; off() відписує; невідомий тип — не кидає", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.__cam = []; window.__ren = 0;
    window.__offCam = window.fv.on("camera", (c) => window.__cam.push(c));
    window.fv.on("render", () => { window.__ren++; });
  });
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(() => window.__cam.length > 0);
  const c0 = await cam(page), got = await page.evaluate(() => window.__cam.at(-1));
  assert.deepEqual([got.x, got.y, got.s], [c0.x, c0.y, c0.s], "подія несе поточну камеру");
  assert.deepEqual(Object.keys(got).sort(), ["s", "x", "y"]);
  const r0 = await page.evaluate(() => window.__ren);
  await page.evaluate(() => window.show({ edit: true }));
  assert.equal(await page.evaluate(() => window.__ren), r0 + 1, "show() — рівно один render");
  await page.evaluate(() => window.fv.setOptions({ els: false }));
  assert.equal(await page.evaluate(() => window.__ren), r0 + 2, "перебудова вузлів через setOptions — теж render");
  await page.evaluate(() => window.__offCam());
  const n = await page.evaluate(() => window.__cam.length);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__cam.length), n, "після off() камера мовчить");
  assert.equal(await page.evaluate(() => typeof window.fv.on("нема-такої", () => {})), "function", "невідомий тип — відписувач-порожняк, без винятку");
  await page.close();
});

test("view.autopan(pt): біля краю стадії камера їде сама; autopan(null) зупиняє", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const c0 = await cam(page);
  await page.evaluate(([x, y]) => window.fv.autopan({ clientX: x, clientY: y }), [box.x + 3, box.y + box.height / 2]);   // лівий край → камера їде праворуч
  await page.waitForFunction((x) => window.fv.camera().x > x + 40, c0.x);
  await page.evaluate(() => window.fv.autopan(null));
  const c1 = await cam(page);
  await page.waitForTimeout(200);
  const c2 = await cam(page);
  assert.equal(c2.x, c1.x, "після autopan(null) камера стоїть");
  await page.evaluate(([x, y]) => window.fv.autopan({ clientX: x, clientY: y }), [box.x + box.width / 2, box.y + box.height / 2]);   // посередині — стоїть
  await page.waitForTimeout(200);
  assert.equal((await cam(page)).x, c2.x, "далеко від краю автопан не рухає");
  await page.evaluate(() => window.fv.autopan(null));
  await page.close();
});

/* ── подвійний клік і намір ── */

test("deps.onDblClick(info): true — оболонка обробила, типової дії етапу А нема; false/нема залежності — типова дія; подія dbl приходить завжди", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.__dbl = [];
    window.fv.on("dbl", (i) => window.__dbl.push({ type: i.type, id: i.id, hasEv: !!i.ev }));
    window.setDeps({ onDblClick: (info) => { window.events.push({ type: "dep-dbl", info: { type: info.type, id: info.id } }); return true; } });
  });
  const sub = page.locator('.fv-node[data-node="x"] .fv-sub-card');
  await sub.dblclick();
  assert.deepEqual(await eventsOf(page, "dep-dbl"), [{ type: "dep-dbl", info: { type: "node", id: "x" } }]);
  assert.deepEqual(await eventsOf(page, "openFlow"), [], "оболонка обробила — типового відкриття підфлоу нема");
  assert.deepEqual(await page.evaluate(() => window.__dbl), [{ type: "node", id: "x", hasEv: true }], "подія dbl теж йде");
  await page.evaluate(() => { window.events.length = 0; window.setDeps({ onDblClick: () => false }); });
  await sub.dblclick();
  assert.deepEqual(await eventsOf(page, "openFlow"), [{ type: "openFlow", id: "g" }], "false — типова дія етапу А");
  await page.evaluate(() => { window.events.length = 0; window.setDeps({ onDblClick: undefined }); });
  await sub.dblclick();
  assert.deepEqual(await eventsOf(page, "openFlow"), [{ type: "openFlow", id: "g" }], "залежності нема — типова дія");
  await page.close();
});

test("dbl: тип цілі — підпис ребра (label + id ребра), підпис кадру (label + ref), тіло екрана (frame)", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.setDeps({ onDblClick: (info) => { window.events.push({ type: "dep-dbl", info: { type: info.type, id: info.id, of: info.of ?? null } }); return true; } });
  });
  const lbl = page.locator('.fv-lbl[data-e="2"]');       // підпис гілки «ні»: перший, поки ховер не затемнив решту
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.fv-lbl[data-e="2"]')).opacity) > 0.9);   // transition прозорості
  await visibleBox(lbl);
  await lbl.dblclick();
  assert.deepEqual((await eventsOf(page, "dep-dbl")).map((e) => e.info), [{ type: "label", id: 2, of: "edge" }]);
  await page.evaluate(() => { window.events.length = 0; window.fv.focus("a"); });
  await camSettled(page);
  await page.locator('.fv-node[data-node="a"] .fv-head').dblclick();
  await page.locator('.fv-node[data-node="a"] .fv-frame').dblclick();
  assert.deepEqual((await eventsOf(page, "dep-dbl")).map((e) => e.info), [{ type: "label", id: "a", of: "node" }, { type: "frame", id: "a", of: null }]);
  await page.close();
});

test("kit().intent: наміри йдуть у deps.onIntent (відповідь повертається); без залежності — відмова без винятку", async () => {
  const page = await open();
  const r = await page.evaluate(async () => ({ ok: await window.fv.kit().intent({ op: "relabel", value: "X" }) }));
  assert.deepEqual(r.ok, { ok: true });
  assert.deepEqual(await eventsOf(page, "intent"), [{ type: "intent", intent: { op: "relabel", value: "X" } }]);
  const none = await page.evaluate(async () => { window.setDeps({ onIntent: undefined }); return window.fv.kit().intent({ op: "x" }); });
  assert.equal(none.ok, false);
  assert.equal(none.reason, "no-handler");
  const thrown = await page.evaluate(async () => { window.setDeps({ onIntent: () => { throw new Error("бум"); } }); return window.fv.kit().intent({ op: "x" }); });
  assert.equal(thrown.ok, false, "залежність кинула — наміри не валять полотно");
  await page.close();
});

/* ── виділення ребра (I-5: етап А вже дав; тест фіксує) ── */

test("виділення ребра: select({type:'edge'}) малює .sel на path.e; клік по ребру → selection і onSelect; клік у порожнє — знімає", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.select({ type: "edge", id: 1 }));
  assert.equal(await page.locator("path.e.sel").count(), 1, "виділене ребро має клас .sel");
  assert.deepEqual(await page.evaluate(() => window.fv.kit().selection()), { type: "edge", id: 1 });
  await page.evaluate(() => window.fv.select(null));
  assert.equal(await page.locator("path.e.sel").count(), 0);
  const hit = await page.evaluate(() => {
    const p = document.querySelector('g[data-e="0"] .fv-hit'), len = p.getTotalLength(), q = p.getPointAtLength(len / 2), m = p.getScreenCTM();
    return { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f };
  });
  await page.mouse.click(hit.x, hit.y);
  assert.equal((await page.evaluate(() => window.fv.kit().selection())).type, "edge", "клік по ребру виділяє його");
  assert.equal(await page.locator("path.e.sel").count(), 1);
  assert.ok((await page.evaluate(() => window.events)).some((e) => e.type === "select" && e.sel?.type === "edge"), "onSelect отримав {type:'edge'}");
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.click(box.x + 700, box.y + 820);
  assert.equal(await page.evaluate(() => window.fv.kit().selection()), null, "клік у порожнє знімає виділення");
  assert.equal(await page.locator("path.e.sel").count(), 0);
  await page.close();
});

/* ── чернетки ── */

const DRAFTS = {
  version: 3, flows: [{ id: "f", draft: true, nodes: [
    { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", label: "Нова тема", draft: true, pos: { col: 1, row: 0 } },
    { id: "a", page: "welcome", removing: true, pos: { col: 2, row: 0 }, states: [{ id: "x", label: "Помилка", draft: true }] }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "n1", draft: true }, { from: "n1", to: "a" }, { from: "a", to: "e" }] }],
};

test("чернетки на полотні: вузол без сторінки — заглушка .fv-pending; стан draft — чип; ребра прибираного вузла — клас похідно; флоу draft — бейдж", async () => {
  const page = await open();
  await page.evaluate((raw) => window.show({ edit: true, parsed: window.mkParsed(raw) }), DRAFTS);
  assert.equal(await page.locator('.fv-node[data-node="n1"] .fv-pending').count(), 1, "заглушка замість кадру");
  assert.ok((await page.locator('.fv-node[data-node="n1"]').innerText()).includes("Нова тема"));
  assert.equal(await page.locator(".fv-state-pending").count(), 1, "стан без сторінки — чип «чекає на агента»");
  assert.equal(await page.locator('.fv-node[data-node="a"].fv-removing').count(), 1);
  assert.equal(await page.locator('.fv-node[data-node="n1"].fv-removing').count(), 0, "не прибирається — класу нема");
  assert.ok((await page.locator("path.e.fv-removing").count()) >= 2, "ребра прибираного вузла малюються прибраними похідно (n1→a, a→e)");
  assert.equal(await page.locator('path.e.fv-removing[data-e="0"]').count(), 0, "s→n1 не торкається прибираного вузла");
  assert.equal(await page.locator(".fv-draft-badge").count(), 1, "флоу з draft — бейдж із ключем fvFlowDraft");
  await page.close();
});

test("чернетки видно: на схемі — картка з назвою й «чекає на агента»; на кадрах — заглушка й чип стану (видимі, з розміром, не перекриті)", async () => {
  const page = await open();
  await page.evaluate((raw) => window.show({ edit: true, parsed: window.mkParsed(raw) }), DRAFTS);
  await camSettled(page);
  const t0 = await page.evaluate(() => window.fv.kit().t());
  assert.ok(t0 < 0.5, `спершу схема (t=${t0})`);
  const card = page.locator('.fv-node[data-node="n1"] .fv-sc');
  const cb0 = await card.boundingBox();           // картка схеми: на проміжному `t` вона напівпрозора, тож лише розмір і текст
  assert.ok(cb0 && cb0.width > 0 && cb0.height > 0);
  const txt = await card.innerText();
  assert.ok(txt.includes("Нова тема") && txt.includes("чекає на агента"), `картка схеми: ${txt}`);
  const badge = page.locator(".fv-draft-badge");
  await visibleBox(badge);
  await page.evaluate(() => window.fv.focus("n1"));
  await camSettled(page);
  assert.equal(await page.evaluate(() => window.fv.kit().t()), 1);
  const stub = page.locator('.fv-node[data-node="n1"] .fv-pending');
  const b = await visibleBox(stub);
  assert.ok(b.width > 80 && b.height > 40, `заглушка завелика/мала: ${b.width}×${b.height}`);
  const stxt = await stub.innerText();
  assert.ok(stxt.includes("Нова тема") && stxt.includes("чекає на агента"), `заглушка: ${stxt}`);
  assert.equal(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.fv-node[data-node="n1"] .fv-pending'), [b.x + b.width / 2, b.y + b.height / 2]), true,
    "заглушка не перекрита чимось іншим");
  await page.evaluate(() => window.show({ edit: true, parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [
    { id: "k", page: "welcome", pos: { col: 0, row: 0 }, states: [{ id: "x", label: "Помилка", draft: true }] }], edges: [] }] }) }));
  await page.evaluate(() => window.fv.focus("k"));
  await camSettled(page);
  const chip = page.locator(".fv-state-pending");
  const cb = await visibleBox(chip);
  assert.ok(cb.width > 40 && cb.height > 10, `чип стану: ${cb.width}×${cb.height}`);
  assert.ok((await chip.innerText()).includes("чекає на агента"));
  await page.close();
});

test("вкладені флоу прибираного флоу: усе в такому флоу прибрано, підфлоу-вузол, чий флоу прибирається, — теж", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ parsed: window.mkParsed({ version: 3, flows: [
    { id: "f", nodes: [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "x", kind: "sub", flow: "g", pos: { col: 1, row: 0 } }, { id: "y", kind: "sub", flow: "h", pos: { col: 2, row: 0 } }],
      edges: [{ from: "a", to: "x" }, { from: "x", to: "y" }] },
    { id: "g", parent: "f", removing: true, nodes: [], edges: [] },
    { id: "h", parent: "g", nodes: [], edges: [] }] }) }));
  assert.equal(await page.locator('.fv-node[data-node="x"].fv-removing').count(), 1, "флоу g прибирається → його підфлоу-вузол");
  assert.equal(await page.locator('.fv-node[data-node="y"].fv-removing').count(), 1, "h вкладений у g, що прибирається");
  assert.equal(await page.locator('.fv-node[data-node="a"].fv-removing').count(), 0);
  assert.equal(await page.locator('path.e.fv-removing[data-e="0"]').count(), 1, "a→x торкається прибираного x");
  await page.evaluate(() => window.show({ flowId: "g", parsed: window.mkParsed({ version: 3, flows: [
    { id: "f", nodes: [], edges: [] },
    { id: "g", parent: "f", removing: true, nodes: [{ id: "k", page: "home", pos: { col: 0, row: 0 } }, { id: "m", page: "long", pos: { col: 1, row: 0 } }], edges: [{ from: "k", to: "m" }] }] }) }));
  assert.equal(await page.locator(".fv-node.fv-removing").count(), 2, "відкритий флоу прибирається — усі його вузли");
  assert.equal(await page.locator("path.e.fv-removing").count(), 1);
  await page.close();
});

test("вузол-чернетка без сторінки: рендериться, без <img>, жодного запиту й жодного виклику shotSrc/shotInfo/shotSize/geoOf з null", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const reqs = [];
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => {
    window.__calls = [];
    const spy = (name, ret) => (key, ...rest) => { window.__calls.push([name, key === null ? "null" : key === undefined ? "undefined" : String(key)]); return typeof ret === "function" ? ret(key, ...rest) : ret; };
    window.setDeps({
      shotSrc: spy("shotSrc", (key) => `/__stub/${encodeURIComponent(String(key))}.png`),
      shotInfo: spy("shotInfo", null), shotSize: spy("shotSize", { w: 1280, h: 800 }), geoOf: spy("geoOf", () => Promise.resolve(null)),
    });
    window.show({ edit: true, parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [
      { id: "n1", kind: "screen", draft: true, pos: { col: 0, row: 0 }, states: [{ id: "st", draft: true }] },
      { id: "a", page: "welcome", pos: { col: 1, row: 0 } }], edges: [{ from: "n1", to: "a" }] }] }) });
  });
  await page.evaluate(() => window.fv.focus("n1"));
  await camSettled(page);
  const node = page.locator('.fv-node[data-node="n1"]');
  await visibleBox(node.locator(".fv-pending"));
  assert.equal(await node.locator("img").count(), 0, "у чернетки нема <img>");
  assert.equal(await node.locator(".fv-noshot").count(), 0, "і «кадру ще немає» — теж: це не кадр, що не знято");
  assert.ok((await node.innerText()).includes("Новий екран"), "назва за замовчуванням з читача");
  const calls = await page.evaluate(() => window.__calls);
  assert.deepEqual(calls.filter(([, k]) => k === "null" || k === "undefined"), [], `чернетка не питає кадр/геометрію: ${JSON.stringify(calls)}`);
  assert.deepEqual(calls.filter(([n, k]) => n === "shotSrc" && k === "welcome").length > 0, true, "справжній екран знімок питає (спостерігач живий)");
  assert.deepEqual(reqs.filter((u) => /null|undefined/.test(decodeURIComponent(u))), [], "жодного запиту на «null»");
  /* Агент побудував сторінку: pending → справжній екран — кадр з'являється (заглушка зникає). */
  await page.evaluate(() => window.show({ edit: true, parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [
    { id: "n1", kind: "screen", page: "signup", pos: { col: 0, row: 0 } }, { id: "a", page: "welcome", pos: { col: 1, row: 0 } }], edges: [] }] }) }));
  assert.equal(await page.locator('.fv-node[data-node="n1"] .fv-pending').count(), 0, "заглушки більше нема");
  await page.waitForFunction(() => document.querySelector('.fv-node[data-node="n1"] img.fv-img'));
  await page.close();
});

test("подвійний клік по чернетці без сторінки на кадрах не відкриває «Макет» (onOpenPage не кличеться); справжній екран — відкриває", async () => {
  const page = await open();
  await page.evaluate((raw) => window.show({ edit: true, parsed: window.mkParsed(raw) }), DRAFTS);
  await page.evaluate(() => window.fv.focus("n1"));
  await camSettled(page);
  assert.equal(await page.evaluate(() => window.fv.kit().t()), 1);
  const fr = page.locator('.fv-node[data-node="n1"] .fv-pending');
  await visibleBox(fr);
  await fr.dblclick();
  assert.deepEqual(await eventsOf(page, "openPage"), [], "чернетка без сторінки: нічого не відкриваємо");
  await page.evaluate(() => window.fv.focus("a"));
  await camSettled(page);
  await page.locator('.fv-node[data-node="a"] > .fv-frame').dblclick();
  assert.deepEqual(await eventsOf(page, "openPage"), [{ type: "openPage", page: "welcome", state: null }], "справжній екран відкривається як раніше");
  await page.close();
});

test("сторінка з id «null»: чернетка (вузол і стан) її знімок НЕ показує, а справжній вузол цієї сторінки — показує", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.PAGES.push({ id: "null", name: "null" });
    window.__calls = [];
    window.setDeps({
      shotSrc: (key) => { window.__calls.push(["shotSrc", key]); return key === null || key === undefined ? null : `/__stub/${encodeURIComponent(String(key))}.png`; },
      shotInfo: (key) => { window.__calls.push(["shotInfo", key]); return null; },
      shotSize: (key) => { window.__calls.push(["shotSize", key]); return { w: 1280, h: 800 }; },
      geoOf: (key) => { window.__calls.push(["geoOf", key]); return Promise.resolve(null); },
    });
    window.show({ edit: true, parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [
      { id: "d1", kind: "screen", draft: true, pos: { col: 0, row: 0 }, states: [{ id: "ds", draft: true }] },
      { id: "real", page: "null", pos: { col: 1, row: 0 } }], edges: [] }] }) });
  });
  await page.evaluate(() => window.fv.focus("d1"));
  await camSettled(page);
  assert.equal(await page.locator('.fv-node[data-node="d1"] img').count(), 0, "у чернетки нема <img>");
  assert.equal(await page.locator('.fv-node[data-node="d1"] .fv-frame[data-key]').count(), 0, "dataset.key не виставлено (ні null, ні «null»)");
  assert.equal(await page.locator('.fv-node[data-node="d1"] .fv-state[data-ref="d1#ds"] img').count(), 0);
  assert.equal(await page.locator('.fv-node[data-node="d1"] .fv-state[data-ref="d1#ds"] .fv-frame[data-key]').count(), 0);
  await page.waitForFunction(() => document.querySelector('.fv-node[data-node="real"] img.fv-img'));
  const calls = await page.evaluate(() => window.__calls);
  assert.deepEqual(calls.filter(([, k]) => k === null || k === undefined), [], "жодного виклику з null/undefined");
  await page.close();
});

/* ── поле правки на місці ── */

const openIed = (page, opts = {}) => page.evaluate(async (opts) => {
  const { openInline } = await import("../../../app/flow-inline.js");
  window.__out = [];
  window.__ied = openInline(document.querySelector("#flow-root"), { x: 50, y: 50, w: 200, h: 28 }, { value: "Назва", maxLen: 200, onCommit: (v) => window.__out.push(["ok", v]), onCancel: () => window.__out.push(["no"]), ...opts });
}, opts);
const outOf = (page) => page.evaluate(() => window.__out);

test("openInline: поле видиме, має розмір у вказаному місці, у фокусі й з виділеним значенням", async () => {
  const page = await open(); await openIed(page);
  const root = await page.locator("#flow-root").boundingBox();
  const b = await visibleBox(page.locator(".fv-ied input"));
  assert.ok(b.width >= 150 && b.height >= 20, `${b.width}×${b.height}`);
  const w = await visibleBox(page.locator(".fv-ied"));
  assert.ok(Math.abs(w.x - (root.x + 50)) <= 2 && Math.abs(w.y - (root.y + 50)) <= 2, `місце: (${w.x - root.x}, ${w.y - root.y})`);
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector(".fv-ied input")), true, "фокус у полі");
  assert.equal(await page.evaluate(() => { const i = document.querySelector(".fv-ied input"); return i.value.slice(i.selectionStart, i.selectionEnd); }), "Назва", "значення виділено для заміни");
  const top = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".fv-ied"), [b.x + b.width / 2, b.y + b.height / 2]);
  assert.equal(top, true, "поле над усіма шарами полотна (не перекрите ні мінікартою, ні сіткою)");
  await page.close();
});

test("openInline: Enter зберігає значення; розмітка лишається текстом (XSS)", async () => {
  const page = await open(); await openIed(page);
  await page.locator(".fv-ied input").fill('<img src=x onerror="window.__xss=1">'); await page.locator(".fv-ied input").press("Enter");
  assert.deepEqual(await outOf(page), [["ok", '<img src=x onerror="window.__xss=1">']]);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрилось після Enter");
  await page.close();
});

test("openInline: підказка/чип/плейсхолдер — лише текст (XSS) і не виконуються", async () => {
  const page = await open();
  await openIed(page, { value: "", placeholder: '<b onclick="window.__xss=2">p</b>', chips: [{ label: '<img src=x onerror="window.__xss=3">', value: "v" }] });
  assert.equal(await page.locator(".fv-ied img, .fv-ied b").count(), 0, "розмітки в DOM нема");
  assert.ok((await page.locator(".fv-ied .fv-chip").innerText()).includes("<img"), "мітка чипа — текст");
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  await page.close();
});

test("openInline: Esc скасовує (onCancel, без commit); blur зберігає змінене; незмінене значення — onCancel і на Enter, і на blur", async () => {
  const page = await open(); await openIed(page);
  await page.locator(".fv-ied input").fill("Інша"); await page.locator(".fv-ied input").press("Escape");
  assert.deepEqual(await outOf(page), [["no"]]);
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await openIed(page); await page.locator(".fv-ied input").fill("Нова"); await page.locator(".fv-ied input").blur();
  assert.deepEqual(await outOf(page), [["ok", "Нова"]]);
  await openIed(page); await page.locator(".fv-ied input").press("Enter");
  assert.deepEqual(await outOf(page), [["no"]], "Enter без змін");
  await openIed(page); await page.locator(".fv-ied input").blur();
  assert.deepEqual(await outOf(page), [["no"]], "blur без змін");
  await openIed(page); await page.locator(".fv-ied input").fill("   "); await page.locator(".fv-ied input").press("Enter");
  assert.deepEqual(await outOf(page), [["no"]], "порожній (самі пробіли) — скасування");
  await page.close();
});

test("openInline: чип зберігає одразу на pointerdown (без Enter), рівно один onCommit; blur після чипа не дублює", async () => {
  const page = await open(); await openIed(page, { chips: [{ label: "Так", value: "Так" }, { label: "Ні", value: "Ні" }], value: "" });
  await visibleBox(page.locator(".fv-ied .fv-chip", { hasText: "Ні" }));
  await page.locator(".fv-ied .fv-chip", { hasText: "Ні" }).dispatchEvent("pointerdown");
  assert.deepEqual(await outOf(page), [["ok", "Ні"]]);
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрито");
  await page.evaluate(() => document.body.click());
  assert.deepEqual(await outOf(page), [["ok", "Ні"]], "ніякого другого commit");
  await page.close();
});

test("openInline: справжній клік мишею по чипу зберігає значення чипа (а не те, що в полі), поле не встигає віддати blur-commit", async () => {
  const page = await open(); await openIed(page, { chips: [{ label: "Так", value: "Так" }, { label: "Ні", value: "Ні" }], value: "" });
  await page.locator(".fv-ied input").fill("введене");
  await page.locator(".fv-ied .fv-chip", { hasText: "Так" }).click();
  assert.deepEqual(await outOf(page), [["ok", "Так"]], "чип, а не введений текст: pointerdown випередив blur");
  await page.close();
});

test("openInline: Enter під час IME-композиції не зберігає; maxLen обрізає значення при збереженні; Shift+Enter у multiline — новий рядок", async () => {
  const page = await open(); await openIed(page);
  await page.evaluate(() => { const i = document.querySelector(".fv-ied input"); i.value = "ка"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })); });
  assert.deepEqual(await outOf(page), []);
  assert.equal(await page.locator(".fv-ied").count(), 1, "поле лишилось відкритим");
  await page.locator(".fv-ied input").fill("x".repeat(300)); await page.locator(".fv-ied input").press("Enter");
  assert.equal((await outOf(page))[0][1].length, 200);
  await openIed(page, { multiline: true, value: "" });
  await visibleBox(page.locator(".fv-ied textarea"));
  await page.locator(".fv-ied textarea").fill("а"); await page.locator(".fv-ied textarea").press("Shift+Enter"); await page.keyboard.type("б"); await page.locator(".fv-ied textarea").press("Enter");
  assert.deepEqual(await outOf(page), [["ok", "а\nб"]]);
  await page.close();
});

test("openInline: close() закриває без жодного колбека; повторний close і подія після закриття безпечні", async () => {
  const page = await open(); await openIed(page);
  await page.locator(".fv-ied input").fill("Інша");
  await page.evaluate(() => { window.__ied.close(); window.__ied.close(); });
  assert.equal(await page.locator(".fv-ied").count(), 0);
  assert.deepEqual(await outOf(page), [], "ні commit, ні cancel");
  await page.close();
});

test("показ вже відкритого поля: show() його не закриває й не псує (render() оболонки — на кожну подію)", async () => {
  const page = await open();
  await page.evaluate(async () => { const { openInline } = await import("../../../app/flow-inline.js");
    window.__ied = openInline(document.querySelector("#flow-root"), { x: 20, y: 20, w: 200, h: 28 }, { value: "X", onCommit() {}, onCancel() {} }); });
  const c0 = await cam(page);
  await page.evaluate(() => window.show({ edit: true }));
  await page.evaluate(() => window.show({ edit: true, parsed: window.mkParsed(window.BASE) }));
  assert.equal(await page.locator(".fv-ied").count(), 1);
  await visibleBox(page.locator(".fv-ied input"));
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector(".fv-ied input")), true, "фокус лишився в полі");
  assert.deepEqual(await cam(page), c0, "камеру show() із тим самим scope не чіпає");
  await page.close();
});

/* Мутації: захист від пану/гарячих клавіш у полі двошаровий (охоронець `UI`/`onKey` у flow-view + `stopPropagation` у самому полі), тож кожен шар ОКРЕМО —
   еквівалентний мутант (виживає: інший шар тримає). Прибрані ОБИДВА шари — тест червоніє (перевірено: C1 для pointerdown, C2 для клавіш). */
test("поле правки всередині полотна: перетягування від поля не рухає камеру, клавіші полотна (N) у полі не виділяють вузол", async () => {
  const page = await open(); await openIed(page, { value: "" });
  const input = page.locator(".fv-ied input");
  const b = await visibleBox(input);
  const c0 = await cam(page);
  await page.mouse.move(b.x + 20, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 120, b.y + 90, { steps: 5 });
  await page.mouse.up();
  assert.deepEqual(await cam(page), c0, "pointerdown у полі не починає пан тла");
  await input.focus();
  await page.keyboard.type("nn");
  assert.equal(await input.inputValue(), "nn", "літери потрапили в поле");
  assert.deepEqual(await eventsOf(page, "select"), [], "N у полі не рухає вибір вузла полотна");
  await page.close();
});

/* ── Т-Б10: «+»-порти й вибір екрана ── */

/** Форма наміру — за ЗАКРИТИМ словником `INTENTS`: відомий `op`, усі обовʼязкові поля є, зайвих нема. */
function assertShape(intent) {
  const spec = INTENTS[intent.op];
  assert.ok(spec, `невідомий op «${intent.op}»`);
  const keys = Object.keys(intent).filter((k) => k !== "op");
  for (const k of spec.req) assert.ok(keys.includes(k), `${intent.op}: бракує обовʼязкового «${k}»`);
  for (const k of keys) assert.ok(spec.req.includes(k) || spec.opt.includes(k), `${intent.op}: зайве поле «${k}»`);
}
const intents = (page) => page.evaluate(() => window.events.filter((e) => e.type === "intent").map((e) => e.intent));
/** Камера наближена до вузла (кадри, t = 1): без цього вузли на схемі надто малі для портів. */
async function zoomTo(page, ref) { await page.evaluate((r) => window.fv.focus(r), ref); await camSettled(page); }
const portsOf = (page) => page.locator(".fv-port");
const sidesOf = async (page) => (await page.locator(".fv-port").evaluateAll((els) => els.map((e) => e.dataset.side))).sort();
/** Центр лиця вузла (кадр/ромб/пігулка) на сторінці. */
const faceOf = (page, id) => page.locator(`.fv-node[data-node="${id}"] > :is(.fv-frame,.fv-dec,.fv-term,.fv-sub-card)`).first();

test("порти: edit:false — їх нема; наведення на екран при edit:true — чотири, видимі й з розміром, на сторонах кадру за 22 px зовні; readonly — нема", async () => {
  const page = await open();
  await zoomTo(page, "a");
  const fb = await visibleBox(faceOf(page, "a"));
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  assert.equal(await portsOf(page).count(), 0, "edit:false — портів нема, хоч вузол наведено");
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const fb2 = await visibleBox(faceOf(page, "a"));
  await page.mouse.move(fb2.x + fb2.width / 2, fb2.y + fb2.height / 2);
  assert.ok((await portsOf(page).count()) >= 3, "наведення на вузол показує щонайменше три порти");
  assert.deepEqual(await sidesOf(page), ["B", "L", "R", "T"]);
  const pos = {};
  for (const side of ["L", "R", "T", "B"]) {
    const b = await visibleBox(page.locator(`.fv-port[data-side="${side}"]`));
    pos[side] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }
  const near = (a, b) => assert.ok(Math.abs(a - b) <= 1.5, `${a} ≉ ${b}`);
  near(pos.R.x, fb2.x + fb2.width + 22); near(pos.R.y, fb2.y + fb2.height / 2);
  near(pos.L.x, fb2.x - 22); near(pos.L.y, fb2.y + fb2.height / 2);
  near(pos.T.y, fb2.y - 22); near(pos.T.x, fb2.x + fb2.width / 2);
  assert.ok(pos.B.y > fb2.y + fb2.height + 22 - 1.5, "нижній порт — не вище, ніж 22 px під кадром");
  await page.evaluate(() => window.show({ edit: true, readonly: true }));
  await zoomTo(page, "a");
  const fb3 = await visibleBox(faceOf(page, "a"));
  await page.mouse.move(fb3.x + fb3.width / 2 + 3, fb3.y + fb3.height / 2 + 3);
  assert.equal(await portsOf(page).count(), 0, "readonly — портів нема");
  await page.close();
});

test("порт B лежить під анатомією (нижче `.fv-els`), а не під кадром", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true, parsed: window.mkParsed({ ...window.BASE, pages: { welcome: { data: ["balance", "limit", "owner"], anat: [] } } }) }));
  await page.evaluate(() => window.fv.setOptions({ an: { data: true } }));      // шар «Дані» типово сховано: вмикаємо, щоб під кадром були рядки
  await zoomTo(page, "a");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  const els = await visibleBox(page.locator('.fv-node[data-node="a"] .fv-els'));
  const fb = await visibleBox(faceOf(page, "a"));
  const pb = await visibleBox(page.locator('.fv-port[data-side="B"]'));
  assert.ok(els.y + els.height > fb.y + fb.height + 4, "фікстура: анатомія справді нижча за кадр");
  assert.ok(pb.y > els.y + els.height - 1, `низ анатомії ${els.y + els.height}, порт починається на ${pb.y}`);
  await page.close();
});

test("порти Старту — лише R і B; Фініш — жодного; вузол-ціль без портів не ламає шар", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "s");
  await page.evaluate(() => window.fv.hover("s"));
  assert.deepEqual(await sidesOf(page), ["B", "R"], "Старт: лише R і B");
  for (const l of await portsOf(page).all()) await visibleBox(l);
  await zoomTo(page, "e");
  await page.evaluate(() => window.fv.hover("e"));
  assert.equal(await portsOf(page).count(), 0, "Фініш — без портів");
  await page.close();
});

test("порти на ВИБРАНОМУ вузлі й без наведення; вибраний має пріоритет над наведеним; зняли вибір і курсор пішов — зникли", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await page.mouse.move(2, 2);
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  assert.ok((await portsOf(page).count()) >= 3);
  for (const l of await portsOf(page).all()) await visibleBox(l);
  await page.evaluate(() => window.fv.hover("b"));
  const owners = await page.locator(".fv-port").evaluateAll((els) => [...new Set(els.map((e) => e.dataset.owner))]);
  assert.deepEqual(owners, ["a"], "виділення нема що перебити: порти навколо вибраного, а не наведеного");
  await page.evaluate(() => { window.fv.select(null); window.fv.hover(null); });
  assert.equal(await portsOf(page).count(), 0);
  await page.close();
});

test("порти зникають під час протягування стрілки (`setDragging`) і повертаються після", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  assert.ok((await portsOf(page).count()) >= 3);
  await page.evaluate(() => window.fe.setDragging(true));
  assert.equal(await portsOf(page).count(), 0, "протягування — портів джерела нема");
  await page.evaluate(() => window.fe.setDragging(false));
  assert.ok((await portsOf(page).count()) >= 3);
  await page.close();
});

test("вузол, зменшений камерою до min(w, h) < 18 px, портів не має (екран на тому ж масштабі ще має)", async () => {
  /* Екран на мінімальному масштабі камери (0.03) — 38×24 px, ромб — 13×13, тож «дрібним» стає саме ромб. */
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "d");
  await page.evaluate(() => window.fv.select({ type: "node", id: "d" }));
  assert.ok((await portsOf(page).count()) >= 3, "близько — у рішення порти є");
  const side = (id) => page.evaluate((r) => { const k = window.fv.kit(), x = k.rectOf(r); return Math.min(x.w, x.h) * k.scale(); }, id);
  await page.mouse.move(700, 450);
  for (let i = 0; i < 40 && (await side("d")) >= 18; i++) {
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, 400); await page.keyboard.up("Meta");
    await page.waitForTimeout(80);
  }
  assert.ok((await side("d")) < 18, `фікстура: ромб зменшено до ${await side("d")} px`);
  assert.equal(await portsOf(page).count(), 0, "дрібний ромб — без портів");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  assert.ok((await side("a")) >= 18, "фікстура: екран на цьому ж масштабі ≥ 18 px");
  assert.ok((await portsOf(page).count()) >= 3, "екран тієї ж камери порти має");
  for (const l of await portsOf(page).all()) await visibleBox(l);
  await page.close();
});

test("курсор іде до порта за межею вузла, але в зоні 44 px — порти не зникають; далеко — зникають", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const fb = await visibleBox(faceOf(page, "a"));
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  const r = await visibleBox(page.locator('.fv-port[data-side="R"]'));
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 8 });
  assert.ok((await portsOf(page).count()) >= 3, "курсор на порті, поза кадром — порти лишились");
  await page.mouse.move(fb.x + fb.width + 200, fb.y - 120, { steps: 8 });
  assert.equal(await portsOf(page).count(), 0, "далеко — зникли");
  await page.close();
});

/** Відкрити вибір екрана від порта `side` вузла `id` (наведення + клік по порту). */
async function openPick(page, id, side) {
  const fb = await visibleBox(faceOf(page, id));
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await page.locator(`.fv-port[data-side="${side}"]`).click();
  await visibleBox(page.locator(".fv-pick"));
  return page.locator(".fv-pick input");
}

test("клік по порту R → поле вибору з пошуком (видиме, у фокусі); «Hom» → Enter → add-screen зі сторінкою home", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  await visibleBox(input);
  assert.equal(await page.evaluate(() => document.activeElement?.className), "fv-pick-in", "фокус у полі пошуку");
  await input.fill("Hom");
  await visibleBox(page.locator(".fv-pick-i").first());
  await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "R", pageId: "home", name: null }]);
  assertShape(got[0]);
  assert.equal(await page.locator(".fv-pick").count(), 0, "після вибору поле закрито");
  await page.close();
});

test("«Нова тема» → останній рядок «Новий екран «Нова тема»» → name без pageId", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  await input.fill("Нова тема");
  const rows = page.locator(".fv-pick-i");
  assert.equal(await rows.count(), 2, "збігів за назвою нема: «Новий екран» і «Нове рішення»");
  assert.equal(await rows.first().textContent(), "Новий екран «Нова тема»");
  await visibleBox(rows.first());
  await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "add-screen", flow: "f", from: { node: "a", state: null }, side: "R", pageId: null, name: "Нова тема" }]);
  assertShape(got[0]);
  await page.close();
});

test("«Нове рішення» — завжди останній рядок (і з порожнім запитом); клік по ньому → add-decision без pageId/name; стрілка вниз міняє вибраний рядок", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "B");
  const last = page.locator(".fv-pick-i").last();
  assert.equal(await last.textContent(), "Нове рішення");
  assert.equal(await page.locator(".fv-pick-i").first().getAttribute("class"), "fv-pick-i page on", "перший рядок вибраний");
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await page.locator(".fv-pick-i").evaluateAll((els) => els.map((e) => e.classList.contains("on")).slice(0, 3)), [false, true, false], "ArrowDown пересунув вибір на другий рядок");
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");
  assert.equal(await page.locator(".fv-pick-i").last().evaluate((e) => e.classList.contains("on")), true, "ArrowUp з першого рядка — циклом на останній («Нове рішення»)");
  await page.keyboard.press("ArrowDown");
  await input.fill("Hom");
  assert.equal(await page.locator(".fv-pick-i").last().textContent(), "Нове рішення", "із запитом теж останній");
  await visibleBox(page.locator(".fv-pick-i").last());
  await page.locator(".fv-pick-i").last().dispatchEvent("pointerdown");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "add-decision", flow: "f", from: { node: "a", state: null }, side: "B" }]);
  assertShape(got[0]);
  await page.close();
});

test("Esc закриває вибір без наміру; клік повз — теж; порт лишається «увімкненим», доки вибір відкрито", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  assert.equal(await page.locator('.fv-port[data-side="R"]').evaluate((e) => e.classList.contains("on")), true, "порт, від якого відкрито вибір, підсвічено");
  await input.fill("Hom");                                  // є що «вибрати»: перший рядок без фільтра — сама сторінка джерела (no-op), тож Esc, що вибирав би, лишився б непоміченим
  await input.press("Escape");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), [], "Esc — наміру нема (навіть коли фільтр уже дав збіг)");
  await openPick(page, "a", "L");
  await page.mouse.click(5, 5);
  assert.equal(await page.locator(".fv-pick").count(), 0, "клік повз закриває вибір");
  assert.deepEqual(await intents(page), [], "клік повз — наміру нема");
  await page.close();
});

test("порт стану: вибір від кадру стану дає from {node, state}", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "b#s1");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b#s1" }));
  assert.ok((await portsOf(page).count()) >= 3, "стан має порти");
  await page.locator('.fv-port[data-side="R"]').click();
  await visibleBox(page.locator(".fv-pick"));
  await page.locator(".fv-pick input").fill("Hom");
  await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got[0].from, { node: "b", state: "s1" });
  assertShape(got[0]);
  await page.close();
});

test("екран, що вже є у флоу, позначений у виборі, але не прихований; стан — теж із позначкою", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await openPick(page, "a", "R");
  const rows = await page.locator(".fv-pick-i").evaluateAll((els) => els.map((e) => e.textContent));
  assert.ok(rows.some((r) => r.startsWith("welcome") && r.includes("уже у флоу")), `welcome вже у флоу: ${rows}`);
  assert.ok(rows.some((r) => r.startsWith("home") && !r.includes("уже у флоу")), "home ще не у флоу — без позначки");
  assert.ok(rows.some((r) => r.startsWith("signup empty") && r.includes("стан")));
  await page.close();
});

test("порт рішення → вибір екрана → add-screen (гілка) → одразу поле підпису з чипами «Так / Ні»; чип (pointerdown) → relabel нового ребра", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "d");
  await openPick(page, "d", "R");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  await page.waitForSelector(".fv-ied");
  await visibleBox(page.locator(".fv-ied input"));
  await visibleBox(page.locator(".fv-ied .fv-chip", { hasText: "Так" }));
  await visibleBox(page.locator(".fv-ied .fv-chip", { hasText: "Ні" }));
  await page.locator(".fv-ied .fv-chip", { hasText: "Ні" }).dispatchEvent("pointerdown");      // чип зберігає одразу (без Enter)
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.op), ["add-screen", "relabel"]);
  for (const g of got) assertShape(g);
  assert.deepEqual([got[1].field, got[1].value, got[1].target.edge.from, got[1].flow], ["label", "Ні", "d", "f"]);
  assert.equal(got[1].target.edge.to, "n-6", "ребро — до щойно створеного вузла");
  await page.close();
});

test("з рішення «Нове рішення» теж просить підпис гілки; зі звичайного екрана підпис не просять", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await openPick(page, "a", "R");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".fv-ied").count(), 0, "екран → екран: підпису не просимо");
  await zoomTo(page, "d");
  await openPick(page, "d", "B");
  await page.locator(".fv-pick-i").last().dispatchEvent("pointerdown");
  await page.waitForSelector(".fv-ied");
  await page.close();
});

test("наміри портів не йдуть, коли залежності `onIntent` нема, і не валять полотно", async () => {
  const page = await open();
  await page.evaluate(() => { window.setDeps({ onIntent: undefined }); window.show({ edit: true }); });
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  await input.fill("Hom"); await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("порти не пересоздаються під час руху камери (клік по порту не губиться), а йдуть за вузлом", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await page.evaluate(() => { window.fv.select({ type: "node", id: "a" }); document.querySelector('.fv-port[data-side="R"]').dataset.mark = "keep"; });
  const before = await visibleBox(page.locator('.fv-port[data-side="R"]'));
  await page.mouse.move(700, 450);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, 100); await page.keyboard.up("Meta");
  await page.waitForTimeout(200);
  const after = await visibleBox(page.locator('.fv-port[data-side="R"]'));
  assert.equal(await page.locator('.fv-port[data-side="R"]').getAttribute("data-mark"), "keep", "той самий елемент: його не перебудовано");
  assert.ok(Math.abs(after.x - before.x) + Math.abs(after.y - before.y) > 2, "камера зрушилась — порт пішов за вузлом");
  const fb = await visibleBox(faceOf(page, "a"));
  assert.ok(Math.abs(after.x + after.width / 2 - (fb.x + fb.width + 22 * 1)) <= 2 || after.x > fb.x + fb.width, "порт і далі зовні від правої сторони");
  await page.close();
});

test("порти й вибір не зникають, коли курсор зайшов у саме поле вибору (воно саме ловить указівник)", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await openPick(page, "a", "R");
  const pb = await visibleBox(page.locator(".fv-pick"));
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 5 });
  assert.equal(await page.locator('.fv-port[data-side="R"]').count(), 1, "порти джерела лишились, поки вибір відкрито");
  assert.equal(await page.locator('.fv-port[data-side="R"]').evaluate((e) => e.classList.contains("on")), true);
  await page.close();
});

test("клавіші в полі вибору не доходять до гарячих клавіш полотна (N не виділяє вузол); перетягування від поля не рухає камеру", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  const c0 = await cam(page);
  await page.keyboard.type("nn");
  assert.equal(await input.inputValue(), "nn");
  assert.deepEqual(await eventsOf(page, "select"), [], "N у полі вибору не рухає вибір вузла");
  const b = await visibleBox(page.locator(".fv-pick"));
  await page.mouse.move(b.x + 10, b.y + 6);
  await page.mouse.down(); await page.mouse.move(b.x + 110, b.y + 80, { steps: 4 }); await page.mouse.up();
  assert.deepEqual(await cam(page), c0, "пан тла від поля вибору не починається");
  await page.close();
});

test("fe.enable(false) ховає порти й закриває вибір, enable(true) повертає; destroy() прибирає все й відписується", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await openPick(page, "a", "R");
  await page.evaluate(() => window.fe.enable(false));
  assert.equal(await portsOf(page).count(), 0);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await page.evaluate(() => window.fe.enable(true));
  assert.ok((await portsOf(page).count()) >= 3);
  await openPick(page, "a", "R");
  await page.evaluate(() => window.fe.destroy());
  assert.equal(await portsOf(page).count(), 0);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await page.evaluate(() => { window.fv.select(null); window.fv.select({ type: "node", id: "a" }); });
  assert.equal(await portsOf(page).count(), 0, "після destroy полотно порти більше не малює");
  await page.close();
});

test("сторона порта потрапляє в намір: з портів L, T, B — add-screen із side L, T, B", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  for (const side of ["L", "T", "B"]) {
    const input = await openPick(page, "a", side);
    await input.fill(`Тема ${side}`); await page.keyboard.press("Enter");       // нова назва: наявну сторінку було б розпізнано як ребро (add-edge)
  }
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.side), ["L", "T", "B"]);
  assert.deepEqual(got.map((i) => i.op), ["add-screen", "add-screen", "add-screen"]);
  await page.close();
});

test("сторінка, що вже є вузлом флоу, дає add-edge до нього (а не add-screen); стан сторінки — до {node, state}; сторона цілі — протилежна", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  let input = await openPick(page, "a", "R");
  await input.fill("signup"); await page.keyboard.press("Enter");                  // перший збіг — сторінка `signup` (вузол b)
  await page.waitForTimeout(100);
  await zoomTo(page, "a");
  input = await openPick(page, "a", "T");
  await input.fill("signup-taken"); await page.keyboard.press("Enter");            // сторінка стану s1 екрана b
  const got = await intents(page);
  assert.deepEqual(got, [
    { op: "add-edge", flow: "f", from: { node: "a", state: null }, to: { node: "b", state: null }, fromSide: "R", toSide: "L" },
    { op: "add-edge", flow: "f", from: { node: "a", state: null }, to: { node: "b", state: "s1" }, fromSide: "T", toSide: "B" },
  ]);
  for (const g of got) assertShape(g);
  assert.ok(!got.some((g) => g.op === "add-screen"), "add-screen не йде");
  await page.close();
});

test("вибір власної ж сторінки (ціль = джерело) наміру не дає; вибір нової сторінки лишається add-screen", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  const input = await openPick(page, "a", "R");
  await input.fill("welcome"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [], "ребро екрана на самого себе не створюємо");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await page.close();
});

test("add-edge від кадру стану: from несе {node, state}; колесо над полем вибору не зумить полотно", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "b#s1");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b#s1" }));
  await page.locator('.fv-port[data-side="L"]').click();
  await visibleBox(page.locator(".fv-pick"));
  const c0 = await cam(page);
  const pb = await page.locator(".fv-pick").boundingBox();
  await page.mouse.move(pb.x + 20, pb.y + 20);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -300); await page.keyboard.up("Meta");
  await page.waitForTimeout(150);
  assert.deepEqual(await cam(page), c0, "колесо над полем вибору не рухає камеру");
  await page.locator(".fv-pick input").fill("welcome"); await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "add-edge", flow: "f", from: { node: "b", state: "s1" }, to: { node: "a", state: null }, fromSide: "L", toSide: "R" }]);
  assertShape(got[0]);
  await page.close();
});

/* ══════════ Т-Б11: протягування стрілок, прилипання, перепідключення кінців, чипи гілок ══════════ */

/** Центр вузла (лице) в екранних px сторінки. */
const centre = (page, ref) => page.evaluate((r) => { const k = window.fv.kit(), q = k.rectOf(r), s = k.toScreen(q.x + q.w / 2, q.y + q.h / 2), b = k.stage.getBoundingClientRect(); return { x: b.left + s.x, y: b.top + s.y }; }, ref);
/** Центр порта `side` вузла `node` (наводимо на вузол, тоді читаємо порт). */
const portAt = async (page, node, side) => {
  const c = await centre(page, node);
  await page.mouse.move(c.x, c.y);
  const b = await page.locator(`.fv-port[data-side="${side}"]`).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
};
/** Почати протягування й лишити кнопку натиснутою (на `to`). */
async function hold(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
}
const edit11 = async (page) => { await page.evaluate(() => window.show({ edit: true })); await camSettled(page); };
const noTrace = async (page) => {
  assert.equal(await page.locator(".fv-tmp").count(), 0, "тимчасова стрілка прибрана");
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "підсвітка клітинки прибрана");
  assert.equal(await page.locator(".fv-tport").count(), 0, "цільові точки прибрані");
};
const endHandle = async (page, end) => { const b = await visibleBox(page.locator(`.fv-end[data-end="${end}"]`)); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const selectEdge = async (page, id) => { await page.evaluate((i) => { window.fv.select({ type: "edge", id: i }); window.events.length = 0; }, id); await page.waitForSelector('.fv-end[data-end="to"]'); };

test("протяг із порта R вузла a на b → один add-edge; toSide за точкою відпускання; під час жесту — тимчасова стрілка, порти джерела сховано, цільові точки на b", async () => {
  const page = await open();
  await edit11(page);
  const from = await portAt(page, "a", "R"), to = await centre(page, "b");
  await hold(page, from, { x: to.x - 90, y: to.y });                        // у лівій половині b, не в центрі
  assert.equal(await page.locator(".fv-tmp").count(), 1, "тимчасова стрілка");
  await visibleBox(page.locator(".fv-tmp"));
  assert.equal(await portsOf(page).count(), 0, "порти джерела сховано під час протягування");
  assert.equal(await page.locator(".fv-tport").count(), 4, "цільові точки на сторонах b");
  assert.equal(await page.locator(".fv-tport.on").count(), 1, "одна — сторона, до якої прилипає курсор");
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "над вузлом клітинку не підсвічено");
  await page.mouse.up();
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from.node, i.to.node, i.fromSide, i.toSide]), [["add-edge", "a", "b", "R", "L"]]);
  assertShape(got[0]);
  await noTrace(page);
  assert.ok((await portsOf(page).count()) >= 3, "порти повернулись");
  await page.close();
});

test("сторона цілі — за snapSide від точки відпускання: згори від центра b → T, знизу → B", async () => {
  const page = await open();
  await edit11(page);
  const from = await portAt(page, "a", "R"), b = await page.evaluate(() => { const k = window.fv.kit(), q = k.rectOf("b"), s = k.toScreen(q.x, q.y), r = k.stage.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y, w: q.w * k.scale(), h: q.h * k.scale() }; });
  await drag(page, from, { x: b.x + b.w / 2, y: b.y + 3 });
  await drag(page, await portAt(page, "a", "R"), { x: b.x + b.w / 2, y: b.y + b.h - 3 });
  assert.deepEqual((await intents(page)).map((i) => i.toSide), ["T", "B"]);
  await page.close();
});

test("ціль — стан під екраном: to несе {node, state}", async () => {
  const page = await open({ width: 1440, height: 1400 });             // кадр стану лежить під екраном: висоти 900 не вистачає
  await edit11(page);
  await zoomTo(page, "b");
  await page.evaluate(() => { window.events.length = 0; });
  const st = await centre(page, "b#s1");
  await drag(page, await portAt(page, "b", "T"), st);
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from, i.to]), [["add-edge", { node: "b", state: null }, { node: "b", state: "s1" }]]);
  await page.close();
});

test("відпустити в ПОРОЖНЕЧІ: dropcell під час жесту; на відпусканні — вибір екрана біля курсора; вибір → один add-screen з цілим cell; Esc → нічого", async () => {
  const page = await open();
  await edit11(page);
  const from = await portAt(page, "a", "R");
  await hold(page, from, { x: from.x + 5, y: from.y + 300 });
  assert.equal(await page.locator(".fv-dropcell").count(), 1, "клітинка під курсором підсвічена");
  await visibleBox(page.locator(".fv-dropcell"));
  assert.equal(await page.locator(".fv-tport").count(), 0, "цільових точок нема: цілі нема");
  await page.mouse.up();
  await page.waitForSelector(".fv-pick");
  const pb = await visibleBox(page.locator(".fv-pick"));
  assert.ok(Math.abs(pb.x - (from.x + 5)) < 40 && Math.abs(pb.y - (from.y + 300)) < 40, "вибір відкрито біля курсора");
  assert.deepEqual(await intents(page), [], "до вибору наміру нема: екран-осирота не створюється");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.pageId, i.side, Number.isInteger(i.cell?.col) && Number.isInteger(i.cell?.row)]), [["add-screen", "home", "R", true]]);
  assertShape(got[0]);
  await noTrace(page);
  await page.evaluate(() => { window.events.length = 0; });
  await drag(page, await portAt(page, "a", "R"), { x: from.x + 5, y: from.y + 300 });
  await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("Hom");                      // є що «вибрати»: Esc, що вибирав би перший рядок, дав би add-screen
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), [], "Esc у виборі — нічого");
  await page.close();
});

test("порожнеча: клік повз вибір — нічого; «Нове рішення» → add-decision із cell; нова назва → add-screen із name і cell; наявна у флоу сторінка → add-edge без cell", async () => {
  const page = await open();
  await edit11(page);
  const spot = async () => { const f = await portAt(page, "a", "R"); return { f, to: { x: f.x + 5, y: f.y + 300 } }; };
  let s = await spot();
  await drag(page, s.f, s.to);
  await page.waitForSelector(".fv-pick");
  await page.mouse.click(40, 40);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), [], "клік повз — нічого");
  s = await spot(); await drag(page, s.f, s.to); await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick-i.decision").dispatchEvent("pointerdown");
  s = await spot(); await drag(page, s.f, s.to); await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("Нова тема"); await page.keyboard.press("Enter");
  s = await spot(); await drag(page, s.f, s.to); await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("signup"); await page.keyboard.press("Enter");       // signup уже вузол b
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.op), ["add-decision", "add-screen", "add-edge"]);
  assert.ok(Number.isInteger(got[0].cell.col) && got[0].side === "R");
  assert.deepEqual([got[1].pageId, got[1].name, Number.isInteger(got[1].cell.row)], [null, "Нова тема", true]);
  assert.deepEqual([got[2].to, got[2].fromSide, got[2].toSide, "cell" in got[2]], [{ node: "b", state: null }, "R", "L", false]);
  for (const g of got) assertShape(g);
  await page.close();
});

test("порожнеча: вибір власної сторінки джерела — нічого", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await drag(page, f, { x: f.x + 5, y: f.y + 300 }); await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("welcome"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("cell: відпускання далеко за межами вмісту (кут вікна) дає цілі col/row у 0..10000, не NaN і не від'ємні", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "L");
  await drag(page, f, { x: 6, y: 892 });
  await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick-i.decision").dispatchEvent("pointerdown");
  const got = await intents(page);
  assert.equal(got.length, 1);
  const { col, row } = got[0].cell;
  for (const v of [col, row]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 10000, `cell ${col},${row}`);
  await page.close();
});

test("стрілка на Старт, на самого себе — жодного наміру, жодного вибору; наведення на них не підсвічує цільових точок; на Фініш — можна", async () => {
  const page = await open();
  await edit11(page);
  const s = await centre(page, "s");
  await hold(page, await portAt(page, "a", "R"), s);
  assert.equal(await page.locator(".fv-tport").count(), 0, "Старт — не ціль: точок нема");
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "і клітинки під Стартом теж нема");
  await page.mouse.up();
  assert.equal(await page.locator(".fv-pick").count(), 0);
  const a = await centre(page, "a");
  await hold(page, await portAt(page, "a", "R"), a);
  assert.equal(await page.locator(".fv-tport").count(), 0, "сам джерело — не ціль");
  await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await noTrace(page);
  await drag(page, await portAt(page, "a", "R"), await centre(page, "e"));
  assert.deepEqual((await intents(page)).map((i) => [i.op, i.to.node]), [["add-edge", "e"]]);
  await page.close();
});

test("жест менший за 4 px — це клік по порту (вибір екрана), а не протягування", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await page.mouse.move(f.x, f.y); await page.mouse.down(); await page.mouse.move(f.x + 2, f.y + 1); await page.mouse.up();
  await page.waitForSelector(".fv-pick");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("з рішення d на b → add-edge, одразу поле підпису з чипами; чип «Так» (pointerdown) → relabel нового ребра з target.edge", async () => {
  const page = await open();
  await edit11(page);
  await drag(page, await portAt(page, "d", "R"), await centre(page, "b"));
  await page.waitForSelector(".fv-ied");
  await visibleBox(page.locator(".fv-ied .fv-chip", { hasText: "Так" }));
  await visibleBox(page.locator(".fv-ied .fv-chip", { hasText: "Ні" }));
  await page.locator(".fv-ied .fv-chip", { hasText: "Так" }).dispatchEvent("pointerdown");       // одразу, без Enter
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.op), ["add-edge", "relabel"]);
  for (const g of got) assertShape(g);
  assert.deepEqual([got[1].field, got[1].value, got[1].target.edge.from, got[1].target.edge.to, got[1].flow], ["label", "Так", "d", "b", "f"]);
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрилось");
  await page.close();
});

test("гілка з рішення в порожнечу (вибір → add-screen із cell) теж просить підпис; Esc у полі — ребро лишається без підпису, нічого зайвого", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "d", "R");
  await drag(page, f, { x: f.x + 5, y: f.y + 300 }); await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  await page.waitForSelector(".fv-ied");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-ied").count(), 0);
  assert.deepEqual((await intents(page)).map((i) => i.op), ["add-screen"], "Esc не створює relabel");
  await page.close();
});

test("зі звичайного екрана підпис не просять; якщо onIntent не дав focus ребра — підпис не відкривається", async () => {
  const page = await open();
  await edit11(page);
  await drag(page, await portAt(page, "a", "R"), await centre(page, "b"));
  await page.waitForTimeout(250);
  assert.equal(await page.locator(".fv-ied").count(), 0, "екран → екран: підпису нема");
  await page.evaluate(() => window.setDeps({ onIntent: (i) => { window.events.push({ type: "intent", intent: i }); return Promise.resolve({ ok: true }); } }));
  await drag(page, await portAt(page, "d", "R"), await centre(page, "e"));
  await page.waitForTimeout(250);
  assert.equal(await page.locator(".fv-ied").count(), 0, "без focus ребра — поле не відкриваємо");
  assert.deepEqual((await intents(page)).map((i) => i.op), ["add-edge", "add-edge"]);
  await page.close();
});

test("ручки кінців: на вибраному ребрі `.fv-end[data-end=from|to]` видимі, на кінцях стрілки; на невибраному і при readonly — нема", async () => {
  const page = await open();
  await edit11(page);
  assert.equal(await page.locator(".fv-ports .fv-end").count(), 0, "без вибору ребра ручок нема");
  await selectEdge(page, 4);                                                // b → x
  const fh = await endHandle(page, "from"), th = await endHandle(page, "to");
  const bx = await centre(page, "b"), xx = await centre(page, "x");
  assert.ok(Math.hypot(fh.x - bx.x, fh.y - bx.y) < Math.hypot(th.x - bx.x, th.y - bx.y), "from ближче до b, to — до x");
  assert.ok(Math.hypot(th.x - xx.x, th.y - xx.y) < Math.hypot(fh.x - xx.x, fh.y - xx.y));
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  assert.equal(await page.locator(".fv-ports .fv-end").count(), 0, "вибрали вузол — ручок нема");
  await page.evaluate(() => { window.fv.select({ type: "edge", id: 4 }); window.show({ edit: true, readonly: true }); window.fv.select({ type: "edge", id: 4 }); });
  assert.equal(await page.locator(".fv-ports .fv-end").count(), 0, "readonly — ручок нема");
  await page.close();
});

test("кінець `to` вибраного ребра на інший вузол → один redirect із сирими from/to ребра; кінець `from` — теж; решта цілей — нічого", async () => {
  const page = await open();
  await edit11(page);
  await selectEdge(page, 4);                                                // b → x
  await drag(page, await endHandle(page, "to"), await centre(page, "e"));
  let got = await intents(page);
  assert.deepEqual(got, [{ op: "redirect", flow: "f", edge: { from: "b", to: "x" }, end: "to", to: { node: "e", state: null } }]);
  assertShape(got[0]);
  await noTrace(page);
  await selectEdge(page, 4);
  await drag(page, await endHandle(page, "from"), await centre(page, "a"));
  got = await intents(page);
  assert.deepEqual(got, [{ op: "redirect", flow: "f", edge: { from: "b", to: "x" }, end: "from", to: { node: "a", state: null } }]);
  await page.close();
});

test("перепідключення: на той самий кінець, на протилежний, на Старт, у порожнечу — нічого (і вибору екрана нема, і підсвітки клітинки нема)", async () => {
  const page = await open();
  await edit11(page);
  for (const [end, target] of [["to", "x"], ["to", "b"], ["to", "s"], ["from", "b"], ["from", "x"], ["from", "s"]]) {
    await selectEdge(page, 4);                                              // b → x
    const h = await endHandle(page, end);
    await hold(page, h, await centre(page, target));
    assert.equal(await page.locator(".fv-dropcell").count(), 0);
    assert.equal(await page.locator(".fv-tport").count(), 0, `${end}→${target}: недопустима ціль — цільових точок нема`);
    await page.mouse.up();
  }
  await selectEdge(page, 4);
  const h = await endHandle(page, "to");
  await hold(page, h, { x: h.x + 5, y: h.y + 300 });
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "підсвітка клітинки — лише для нової стрілки");
  await page.mouse.up();
  assert.equal(await page.locator(".fv-pick").count(), 0, "перепідключення в порожнечу вибору екрана не відкриває");
  assert.deepEqual(await intents(page), []);
  await noTrace(page);
  await page.close();
});

test("перепідключення: під час жесту — тимчасова стрілка від протилежного кінця, цільові точки на валідній цілі", async () => {
  const page = await open();
  await edit11(page);
  await selectEdge(page, 4);
  await hold(page, await endHandle(page, "to"), await centre(page, "e"));
  assert.equal(await page.locator(".fv-tmp").count(), 1);
  assert.equal(await page.locator(".fv-tport").count(), 4);
  assert.equal(await page.locator(".fv-ports .fv-end").count(), 0, "ручки на час жесту сховано");
  await page.mouse.up();
  await page.close();
});

test("скасування жесту: Esc, pointercancel, blur вікна — стрілку, клітинку й цільові точки прибрано, порти повернулись, наміру нема; Esc не знімає вибір", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await page.evaluate(() => { window.fv.select({ type: "node", id: "a" }); window.events.length = 0; });
  for (const how of ["esc", "cancel", "blur"]) {
    await hold(page, f, { x: f.x + 5, y: f.y + 300 });
    assert.equal(await page.locator(".fv-tmp").count(), 1, how);
    assert.equal(await page.locator(".fv-dropcell").count(), 1, how);
    if (how === "esc") await page.keyboard.press("Escape");
    else if (how === "cancel") await page.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true })));
    else await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await noTrace(page);
    assert.ok((await portsOf(page).count()) >= 3, `${how}: порти повернулись`);
    await page.mouse.up();
    assert.equal(await page.locator(".fv-pick").count(), 0, `${how}: відпускання після скасування вибору не відкриває`);
    assert.deepEqual(await intents(page), [], how);
    await page.mouse.move(f.x, f.y);
  }
  assert.deepEqual(await page.evaluate(() => window.fv.kit().selection()), { type: "node", id: "a" }, "Esc жесту не знімає вибір");
  await page.close();
});

test("destroy() посеред жесту: стрілку прибрано, слухачі знято (відпускання нічого не робить, клавіші не глушаться)", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await hold(page, f, { x: f.x + 5, y: f.y + 300 });
  await page.evaluate(() => { window.__keys = 0; window.addEventListener("keydown", () => { window.__keys++; }); window.fe.destroy(); });
  await noTrace(page);
  await page.mouse.up();
  await page.keyboard.press("x");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), []);
  assert.equal(await page.evaluate(() => window.__keys), 1, "клавіша дійшла до решти слухачів");
  await page.close();
});

test("readonly посеред жесту скасовує його; readonly/edit:false — протягнути нічого (портів нема)", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await hold(page, f, { x: f.x + 5, y: f.y + 300 });
  await page.evaluate(() => window.show({ edit: true, readonly: true }));
  await noTrace(page);
  await page.mouse.up();
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), []);
  const c = await centre(page, "a");
  await drag(page, c, await centre(page, "b"));
  assert.deepEqual(await intents(page), [], "readonly: ні портів, ні жестів");
  await page.close();
});

test("клавіші під час протягування не доходять до гарячих клавіш полотна (камера не летить, слухач вікна мовчить)", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await hold(page, f, { x: f.x + 5, y: f.y + 300 });
  const c0 = await cam(page);
  await page.evaluate(() => { window.__k = []; window.addEventListener("keydown", (e) => window.__k.push(e.key)); });
  await page.keyboard.press("f"); await page.keyboard.press("n"); await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.deepEqual(await cam(page), c0, "камера не рушилась");
  assert.deepEqual(await page.evaluate(() => window.__k), [], "жодна клавіша жесту не дійшла до слухачів вікна");
  await page.mouse.up();
  await page.close();
});

test("камера під час протягування: колесо/пан не ламають стрілку (початок лишається на стороні джерела); автопан біля краю везе камеру й стрілка тягнеться за курсором", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await hold(page, f, { x: f.x + 5, y: f.y + 300 });
  const startOf = () => page.evaluate(() => { const d = document.querySelector(".fv-tmp path:not(.fv-tmp-head)").getAttribute("d"), m = /^M([-\d.]+),([-\d.]+)/.exec(d); return { x: +m[1], y: +m[2] }; });
  const srcSide = () => page.evaluate(() => { const k = window.fv.kit(), q = k.rectOf("a"), p = k.toScreen(q.x + q.w, q.y + q.h / 2); return { x: p.x, y: p.y }; });
  const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 2, `${JSON.stringify(a)} ≉ ${JSON.stringify(b)}`);
  near(await startOf(), await srcSide());
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(250);
  near(await startOf(), await srcSide());
  const c1 = await cam(page);
  await page.mouse.move(8, 400, { steps: 4 });                              // біля лівого краю: автопан
  await page.waitForTimeout(500);
  const c2 = await cam(page);
  assert.ok(c2.x > c1.x + 5, `автопан поїхав (x ${c1.x} → ${c2.x})`);
  near(await startOf(), await srcSide());
  await page.mouse.up();
  await page.waitForTimeout(100);
  const c3 = await cam(page); await page.waitForTimeout(250);
  assert.deepEqual((await cam(page)).x, c3.x, "після відпускання автопан зупинено");
  await page.close();
});

test("відпускання поза стадією (над мінікартою) — нічого", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  const mb = await page.locator(".fv-mini:not(.off)").first().boundingBox().catch(() => null);
  if (!mb) { await page.close(); return; }
  await drag(page, f, { x: mb.x + mb.width / 2, y: mb.y + mb.height / 2 });
  assert.equal(await page.locator(".fv-pick").count(), 0);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("жест починає лише головна кнопка: тягти порт правою кнопкою — ні стрілки, ні наміру", async () => {
  const page = await open();
  await edit11(page);
  const f = await portAt(page, "a", "R");
  await page.mouse.move(f.x, f.y); await page.mouse.down({ button: "right" });
  await page.mouse.move(f.x + 5, f.y + 120, { steps: 4 });
  assert.equal(await page.locator(".fv-tmp").count(), 0, "правою кнопкою стрілку не тягнуть");
  await page.mouse.up({ button: "right" });
  assert.deepEqual(await intents(page), []);
  await page.close();
});

/* Мутації Т-Б11 (30 мутантів на запобіжниках: 29 червоніють, 1 еквівалентний; двічі спіймано саме цим): Esc у виборі, що вибирав би перший рядок, виживав, поки перший
   рядок був власною сторінкою джерела (вибір самого себе — теж «нічого»), тому Esc-тест вводить «Hom» перед Escape; blur без фільтра `target === window` ловив
   blur знятого порта й гасив жест на першому русі (червоніє майже все).
   Еквівалентні мутанти (виживають, і це добре): прибрана перевірка `!kit.editable()` у `startGesture` — порти й ручки при readonly/edit:false і так не малюються
   (`refreshPorts`/`refreshEnds`), тож жест нема з чого почати, а readonly ПОСЕРЕД жесту скасовує `refresh()` (мутант «readonly не скасовує» червоніє);
   `isPrimary === false` — Playwright-миша завжди первинна, перевірка потрібна лише для багатопальцевого дотику. */

/* ══ Т-Б12a: подвійний клік і клавіші F2 / Delete / Backspace ══ */

/** Редагування з поправкою ребра `i` (`edgePatch`) і/чи вузла `id` (`nodePatch`, `statePatch` — стан `b#s1`); `readonly` — для перевірки навігації. */
const edit12 = (page, { edges = {}, nodes = {}, states = {}, readonly = false, edit = true } = {}) => page.evaluate(([edges, nodes, states, readonly, edit]) => window.show({
  edit, readonly,
  parsed: window.mkParsed({ ...window.BASE, flows: window.BASE.flows.map((f) => (f.id !== "f" ? f : { ...f,
    edges: f.edges.map((e, k) => (edges[k] ? { ...e, ...edges[k] } : e)),
    nodes: f.nodes.map((n) => (nodes[n.id] || n.id === "b" ? { ...n, ...(nodes[n.id] ?? {}), states: n.id === "b" ? n.states.map((s) => ({ ...s, ...(states[s.id] ?? {}) })) : n.states } : n)) })) }),
}), [edges, nodes, states, readonly, edit]);
const fieldIn = (page) => page.locator(".fv-ied input");
const kinds = (page) => intents(page).then((l) => l.map((i) => i.op));
const lblVisible = async (page, i) => {
  await page.waitForSelector(`.fv-lbl[data-e="${i}"]`);
  await page.waitForFunction((k) => Number(getComputedStyle(document.querySelector(`.fv-lbl[data-e="${k}"]`)).opacity) > 0.9, i);
};
const NO_LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test("Б12a: подвійний клік по підпису ребра → поле з поточним підписом → Enter → relabel(label) із target.edge {from,to,el}; Esc нічого не шле", async () => {
  const page = await open();
  await edit12(page, { edges: { 0: { label: "Почати", el: "go" } } });
  await pick(page, { type: "edge", id: 0 });                                  // підпис звичайного ребра видно лише на вибраному (чи наведеному)
  await lblVisible(page, 0);
  await page.locator('.fv-lbl[data-e="0"]').dblclick();
  await visibleBox(fieldIn(page));
  assert.equal(await fieldIn(page).inputValue(), "Почати", "поле починається з поточного підпису");
  await fieldIn(page).fill("Старт"); await fieldIn(page).press("Enter");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "relabel", flow: "f", target: { edge: { from: "s", to: "a", el: "go" } }, field: "label", value: "Старт" }], "el ребра — у посиланні");
  assertShape(got[0]);
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрилось");
  await page.evaluate(() => { window.events.length = 0; });
  await pick(page, { type: "edge", id: 0 });
  await page.locator('.fv-lbl[data-e="0"]').dblclick();
  await fieldIn(page).fill("Інше"); await fieldIn(page).press("Escape");
  assert.deepEqual(await intents(page), [], "Esc нічого не шле");
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.close();
});

test("Б12a: ребро без el — у target.edge ключа el нема; гілка рішення (d→b) — той самий шлях; подвійний клік по самій лінії ребра теж відкриває поле підпису", async () => {
  const page = await open();
  await edit12(page);
  await lblVisible(page, 2);
  await page.locator('.fv-lbl[data-e="2"]').dblclick();
  await fieldIn(page).fill("так"); await fieldIn(page).press("Enter");
  let got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.field, i.value, i.target.edge]), [["relabel", "label", "так", { from: "d", to: "b" }]]);
  assert.equal("el" in got[0].target.edge, false, "порожнього el не несемо");
  await page.evaluate(() => { window.events.length = 0; });
  const a = await page.evaluate(() => window.fv.kit().edgeAnchor(4)), sb = await page.locator(".fv-stage").boundingBox();
  await page.mouse.dblclick(sb.x + a.x, sb.y + a.y);
  await visibleBox(fieldIn(page));
  await fieldIn(page).fill("далі"); await fieldIn(page).press("Enter");
  got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.field, i.target.edge]), [["relabel", "label", { from: "b", to: "x" }]], "лінія ребра b→x");
  await page.close();
});

test("Б12a: ребро виду when — поле умови (поточна умова в полі) → relabel(field: when)", async () => {
  const page = await open();
  await edit12(page, { edges: { 1: { kind: "when", when: "мережа" } } });
  await pick(page, { type: "edge", id: 1 });
  await lblVisible(page, 1);
  await page.locator('.fv-lbl[data-e="1"]').dblclick();
  assert.equal(await fieldIn(page).inputValue(), "мережа");
  await fieldIn(page).fill("мережа впала"); await fieldIn(page).press("Enter");
  assert.deepEqual((await intents(page)).map((i) => [i.op, i.field, i.value, i.target.edge]), [["relabel", "when", "мережа впала", { from: "a", to: "d" }]]);
  await page.close();
});

test("Б12a: подвійний клік по рішенню → поле → relabel(label, target.node) — поля `question` нема", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.fit(); });
  await page.waitForTimeout(700);
  await page.locator('.fv-node[data-node="d"]').dblclick();
  assert.equal(await fieldIn(page).inputValue(), "Є акаунт?");
  await fieldIn(page).fill("Чи є акаунт?"); await fieldIn(page).press("Enter");
  const got = await intents(page);
  assert.deepEqual(got, [{ op: "relabel", flow: "f", target: { node: "d" }, field: "label", value: "Чи є акаунт?" }]);
  assertShape(got[0]);
  await page.close();
});

test("Б12a: подвійний клік по підпису кадру → relabel(label, target.node); по тілу екрана — наближення, а не поле", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");                                                     // підпис кадру є лише на кадрах (на схемі `.fv-head` прозорий)
  await page.locator('.fv-node[data-node="a"] .fv-head').dblclick();
  await fieldIn(page).fill("Вітання"); await fieldIn(page).press("Enter");
  assert.deepEqual((await intents(page)).map((i) => [i.op, i.field, i.value, i.target.node]), [["relabel", "label", "Вітання", "a"]]);
  await page.evaluate(() => window.fv.fit()); await page.waitForTimeout(700);
  const s0 = (await cam(page)).s;
  await page.locator('.fv-node[data-node="b"] .fv-frame, .fv-node[data-node="b"] .fv-sc-body').first().dblclick();
  assert.equal(await page.locator(".fv-ied").count(), 0, "тіло екрана поля не відкриває");
  await page.waitForFunction((s) => window.fv.camera().s > s * 1.3, s0);
  await page.close();
});

test("Б12a: подвійний клік по екрану: спершу наближення, вже зблизька — onOpenPage; по sub — onOpenFlow('g'); по кадру стану — його сторінка", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.fit(); });
  await page.waitForTimeout(700);
  const s0 = (await cam(page)).s;
  const body = (id) => page.locator(`.fv-node[data-node="${id}"] .fv-frame, .fv-node[data-node="${id}"] .fv-sc-body`).first();
  await body("a").dblclick();
  await page.waitForFunction((s) => window.fv.camera().s > s * 1.3, s0);
  assert.deepEqual(await eventsOf(page, "openPage"), [], "перший подвійний клік лише наближає");
  await camSettled(page);
  const near = await page.evaluate(() => { const k = window.fv.kit(); return { t: k.t(), s: k.scale(), f: k.focusScale("a") }; });
  assert.equal(near.t, 1); assert.ok(near.s >= 0.98 * near.f, `після наближення камера на масштабі фокуса (${near.s} проти ${near.f}): стеля фокуса 0.55 не дає 60 % ширини сцени`);
  await body("a").dblclick();
  await page.waitForFunction(() => window.events.some((e) => e.type === "openPage" && e.page === "welcome"));
  assert.deepEqual(await eventsOf(page, "openPage"), [{ type: "openPage", page: "welcome", state: null }], "рівно один");
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.evaluate(() => { window.events.length = 0; window.fv.fit(); }); await page.waitForTimeout(700);
  await page.locator('.fv-node[data-node="x"]').dblclick();
  await page.waitForFunction(() => window.events.some((e) => e.type === "openFlow" && e.id === "g"));
  assert.equal(await page.locator(".fv-ied").count(), 0, "підфлоу не перейменовується подвійним кліком");
  await page.evaluate(() => { window.events.length = 0; window.fv.focus("b#s1"); }); await camSettled(page);
  await page.locator('.fv-node[data-node="b"] .fv-state[data-ref="b#s1"] .fv-frame').dblclick();
  await page.waitForFunction(() => window.events.some((e) => e.type === "openPage"));
  assert.deepEqual(await eventsOf(page, "openPage"), [{ type: "openPage", page: "signup-taken", state: null }]);
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.evaluate(() => { window.events.length = 0; });
  await page.locator('.fv-node[data-node="b"] .fv-state[data-ref="b#s1"] .fv-head').dblclick();
  assert.equal(await page.locator(".fv-ied").count(), 0, "підпис кадру СТАНУ поля не відкриває: «Назви» в стану нема");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б12a (+Т-Б21b): Старт і Фініш — подвійний клік відкриває поле назви; прибраний (removing) елемент — поле не відкривається, а екран усе ще навігує", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.fit(); }); await page.waitForTimeout(700);
  for (const id of ["s", "e"]) {
    await page.locator(`.fv-node[data-node="${id}"]`).dblclick();
    await page.waitForSelector(".fv-ied input");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".fv-ied").count(), 0, `${id}: Esc закриває`);
  }
  assert.deepEqual(await intents(page), [], "Esc — без наміру");
  await edit12(page, { nodes: { a: { removing: true }, d: { removing: true } }, edges: { 0: { label: "Почати", removing: true } } });
  await page.evaluate(() => window.fv.fit()); await page.waitForTimeout(700);
  await page.locator('.fv-node[data-node="d"]').dblclick();
  await pick(page, { type: "edge", id: 0 });
  await lblVisible(page, 0);
  await page.locator('.fv-lbl[data-e="0"]').dblclick();
  assert.equal(await page.locator(".fv-ied").count(), 0, "прибране ребро і рішення: поля нема");
  await zoomTo(page, "a");
  await page.locator('.fv-node[data-node="a"] .fv-head').dblclick();
  assert.equal(await page.locator(".fv-ied").count(), 0, "прибраний екран: підпис кадру поля не відкриває");
  await page.waitForFunction(() => window.events.some((e) => e.type === "openPage"));                    // а навігація (кадри → «Макет») працює
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б12a: readonly і edit:false — подвійний клік лише навігує (наближення, «Макет», підфлоу), поле не відкривається, намірів нема", async () => {
  for (const mode of [{ readonly: true }, { edit: false }]) {
    const page = await open();
    await edit12(page, mode);
    await page.evaluate(() => window.fv.fit()); await page.waitForTimeout(700);
    const s0 = (await cam(page)).s;
    await page.locator('.fv-node[data-node="a"] > .fv-frame').dblclick();                  // схема: наближення
    await page.waitForFunction((s) => window.fv.camera().s > s * 1.3, s0);
    await camSettled(page);
    await page.locator('.fv-node[data-node="a"] .fv-head').dblclick();                     // підпис кадру без права на правку — не поле, а «Макет»
    assert.equal(await page.locator(".fv-ied").count(), 0, `${JSON.stringify(mode)}: поля нема`);
    await page.waitForFunction(() => window.events.some((e) => e.type === "openPage" && e.page === "welcome"));
    await page.evaluate(() => { window.events.length = 0; window.fv.fit(); }); await page.waitForTimeout(700);
    await page.locator('.fv-node[data-node="x"]').dblclick();
    await page.waitForFunction(() => window.events.some((e) => e.type === "openFlow" && e.id === "g"));
    await page.locator('.fv-node[data-node="d"]').dblclick();
    assert.equal(await page.locator(".fv-ied").count(), 0, "рішення: поля нема");
    assert.deepEqual(await intents(page), [], "жодного наміру");
    await page.close();
  }
});

test("Б12a: подвійний клік у readonly по підпису ребра — поля нема", async () => {
  const page = await open();
  await edit12(page, { readonly: true, edges: { 0: { label: "Почати" } } });
  await pick(page, { type: "edge", id: 0 });
  await lblVisible(page, 0);
  await page.locator('.fv-lbl[data-e="0"]').dblclick();
  assert.equal(await page.locator(".fv-ied").count(), 0);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

/* ── клавіші ── */
const pick = (page, sel) => page.evaluate((x) => window.fv.select(x), sel);        // вибір без чищення журналу подій
const selectNode = (page, id) => page.evaluate((i) => { window.fv.select({ type: "node", id: i }); window.events.length = 0; }, id);
const selectEdgeK = (page, id) => page.evaluate((i) => { window.fv.select({ type: "edge", id: i }); window.events.length = 0; }, id);

test("Б12a: F2 перейменовує вибране (екран, рішення, підфлоу, ребро), Delete/Backspace прибирають (вузол, стан, ребро) — форма намірів за словником", async () => {
  const page = await open();
  await edit12(page, { edges: { 0: { el: "go" } } });
  await pick(page, { type: "node", id: "a" }); await page.evaluate(() => { window.events.length = 0; });
  await page.keyboard.press("F2");
  assert.equal(await fieldIn(page).inputValue(), "welcome");
  await fieldIn(page).fill("Нове"); await fieldIn(page).press("Enter");
  await page.keyboard.press("Delete");
  await pick(page, { type: "node", id: "b" });
  await page.keyboard.press("Backspace");
  await pick(page, { type: "node", id: "d" });
  await page.keyboard.press("F2"); await fieldIn(page).fill("Умова?"); await fieldIn(page).press("Enter");
  await pick(page, { type: "node", id: "x" });
  await page.keyboard.press("F2"); await fieldIn(page).fill("Підтвердити"); await fieldIn(page).press("Enter");
  await page.keyboard.press("Delete");
  await pick(page, { type: "node", id: "b#s1" });
  await page.keyboard.press("Delete");
  await pick(page, { type: "edge", id: 0 });
  await page.keyboard.press("F2"); await fieldIn(page).fill("Далі"); await fieldIn(page).press("Enter");
  await page.keyboard.press("Delete");
  const got = await intents(page);
  for (const g of got) assertShape(g);
  assert.deepEqual(got, [
    { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Нове" },
    { op: "remove-node", flow: "f", node: "a" },
    { op: "remove-node", flow: "f", node: "b" },
    { op: "relabel", flow: "f", target: { node: "d" }, field: "label", value: "Умова?" },
    { op: "relabel", flow: "f", target: { node: "x" }, field: "label", value: "Підтвердити" },
    { op: "remove-node", flow: "f", node: "x" },
    { op: "remove-node", flow: "f", node: "b", state: "s1" },
    { op: "relabel", flow: "f", target: { edge: { from: "s", to: "a", el: "go" } }, field: "label", value: "Далі" },
    { op: "remove-edge", flow: "f", edge: { from: "s", to: "a", el: "go" } },
  ]);
  await page.close();
});

test("Б12a: Delete на екрані й Backspace на іншому — по одному remove-node; F2 на екрані → relabel", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.select({ type: "node", id: "a" }); window.events.length = 0; });
  await page.keyboard.press("F2");
  await fieldIn(page).fill("Нове"); await fieldIn(page).press("Enter");
  await page.keyboard.press("Delete");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b" }));
  await page.keyboard.press("Backspace");
  assert.deepEqual((await intents(page)).map((i) => [i.op, i.node ?? i.target.node]), [["relabel", "a"], ["remove-node", "a"], ["remove-node", "b"]]);
  await page.close();
});

test("Б12a (+Т-Б21b): Старт і Фініш — F2 відкриває назву, Delete/Backspace нічого; стан — F2 нічого, Delete прибирає", async () => {
  const page = await open();
  await edit12(page, { nodes: { e: { page: "home" } } });
  for (const id of ["s", "e"]) {
    await selectNode(page, id);
    for (const k of ["Delete", "Backspace"]) await page.keyboard.press(k);
    assert.equal(await page.locator(".fv-ied").count(), 0, `${id}: Delete не відкриває поле`);
    assert.deepEqual(await intents(page), [], `${id}: наміру нема`);
    await page.keyboard.press("F2");
    await page.waitForSelector(".fv-ied input");
    await page.keyboard.press("Escape");
    assert.deepEqual(await intents(page), [], `${id}: Esc — без наміру`);
  }
  await selectNode(page, "b#s1");
  await page.keyboard.press("F2");
  assert.equal(await page.locator(".fv-ied").count(), 0, "стан: «Назви» нема");
  assert.deepEqual(await intents(page), []);
  await page.keyboard.press("Delete");
  assert.deepEqual(await intents(page), [{ op: "remove-node", flow: "f", node: "b", state: "s1" }]);
  await page.close();
});

test("Б12a: прибраний (removing) вузол, ребро і стан — F2/Delete/Backspace нічого", async () => {
  const page = await open();
  await edit12(page, { nodes: { a: { removing: true } }, edges: { 0: { removing: true } }, states: { s1: { removing: true } } });
  for (const sel of [{ type: "node", id: "a" }, { type: "edge", id: 0 }, { type: "node", id: "b#s1" }]) {
    await page.evaluate((s) => { window.fv.select(s); window.events.length = 0; }, sel);
    for (const k of ["F2", "Delete", "Backspace"]) await page.keyboard.press(k);
    assert.equal(await page.locator(".fv-ied").count(), 0, JSON.stringify(sel));
    assert.deepEqual(await intents(page), [], JSON.stringify(sel));
  }
  await page.close();
});

test("Б12a: keysEnabled=false чи його нема, нема вибору, readonly, edit:false — клавіші нічого", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.select({ type: "node", id: "a" }); window.events.length = 0; window.setDeps({ keysEnabled: () => false }); });
  await page.keyboard.press("Delete"); await page.keyboard.press("F2");
  await page.evaluate(() => window.setDeps({ keysEnabled: undefined }));
  await page.keyboard.press("Backspace"); await page.keyboard.press("F2");
  assert.deepEqual(await intents(page), []); assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.evaluate(() => window.setDeps({ keysEnabled: () => true, }));
  await page.evaluate(() => { window.fv.select(null); window.events.length = 0; });
  await page.keyboard.press("Delete"); await page.keyboard.press("F2");
  assert.deepEqual(await intents(page), [], "вибору нема");
  for (const mode of [{ readonly: true }, { edit: false }]) {
    await edit12(page, mode);
    await selectNode(page, "a");
    await page.keyboard.press("Delete"); await page.keyboard.press("F2");
    assert.deepEqual(await intents(page), [], JSON.stringify(mode));
    assert.equal(await page.locator(".fv-ied").count(), 0, JSON.stringify(mode));
  }
  await page.close();
});

test("Б12a: фокус у полі вводу (чужому, у полі правки, у виборі екрана, contenteditable) — Delete/Backspace/F2 не діють", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.show({ edit: true });
    const i = document.createElement("input"); i.id = "alien"; document.body.append(i);
    const c = document.createElement("div"); c.id = "ce"; c.contentEditable = "true"; c.tabIndex = 0; document.body.append(c);
  });
  await selectNode(page, "a");
  await page.locator("#alien").focus();
  for (const k of ["Delete", "Backspace", "F2"]) await page.keyboard.press(k);
  await page.locator("#ce").focus();
  for (const k of ["Delete", "Backspace", "F2"]) await page.keyboard.press(k);
  assert.deepEqual(await intents(page), [], "чужі поля");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("F2");                                          // відкрили поле правки: далі клавіші належать йому
  await fieldIn(page).fill("abc");
  await page.keyboard.press("Backspace"); await page.keyboard.press("Delete"); await page.keyboard.press("F2");
  assert.equal(await fieldIn(page).inputValue(), "ab", "Backspace стер символ у полі");
  assert.deepEqual(await intents(page), [], "поле правки: вузол не прибрано");
  await fieldIn(page).press("Escape");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await zoomTo(page, "a");
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await openPick(page, "a", "R");
  await page.keyboard.type("x"); await page.keyboard.press("Backspace"); await page.keyboard.press("Delete");
  assert.deepEqual(await intents(page), [], "вибір екрана: вузол не прибрано");
  await page.close();
});

test("Б12a: автоповтор Delete (repeat) не дає другого наміру; Cmd/Ctrl/Alt/Shift+Delete й Cmd+Z — нічого; defaultPrevented лише коли діяли", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.__dp = []; window.addEventListener("keydown", (e) => window.__dp.push([e.key, e.defaultPrevented])); });
  await selectNode(page, "a");
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", repeat: true, bubbles: true, cancelable: true })));
  assert.deepEqual(await intents(page), [], "repeat: нічого");
  await page.keyboard.press("Delete");
  assert.deepEqual((await intents(page)).map((i) => i.op), ["remove-node"], "один справжній натиск — один намір");
  await page.evaluate(() => { window.events.length = 0; window.__dp.length = 0; });
  for (const k of ["Meta+Backspace", "Control+Delete", "Alt+Delete", "Shift+Delete", "Meta+z", "Meta+Shift+z"]) await page.keyboard.press(k);
  assert.deepEqual(await intents(page), []);
  const keys = () => page.evaluate(() => window.__dp.filter(([k]) => !["Meta", "Control", "Alt", "Shift"].includes(k)));
  assert.ok((await keys()).length >= 6 && (await keys()).every(([, p]) => p === false), "не наше — не глушимо");
  await page.evaluate(() => { window.__dp.length = 0; });
  await page.keyboard.press("Delete");
  assert.deepEqual(await keys(), [["Delete", true]], "діяли — подію погашено");
  await page.close();
});

test("Б12a: під час протягування стрілки з порта клавіші Delete/F2 мовчать; Esc скасовує жест, потім Delete знову діє", async () => {
  const page = await open();
  await edit11(page);
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  const from = await portAt(page, "a", "R"), to = await centre(page, "b");
  await hold(page, from, { x: to.x - 90, y: to.y });
  assert.equal(await page.locator(".fv-tmp").count(), 1, "жест іде");
  await page.evaluate(() => { window.events.length = 0; });
  await page.keyboard.press("Delete"); await page.keyboard.press("Backspace"); await page.keyboard.press("F2");
  assert.deepEqual(await intents(page), []);
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await page.keyboard.press("Delete");
  assert.deepEqual((await intents(page)).map((i) => i.op), ["remove-node"]);
  await page.close();
});

test("Б12a: поки вузол тягнуть, Delete/F2 мовчать (не прибираємо вузол з-під руки)", async () => {
  const page = await open();
  await edit11(page);
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  const c = await centre(page, "a");
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y + 10, { steps: 5 });
  assert.equal(await page.evaluate(() => window.fv.kit().nodeDragging()), true, "вузол справді тягнуть");
  await page.evaluate(() => { window.events.length = 0; });
  await page.keyboard.press("Delete"); await page.keyboard.press("F2");
  assert.deepEqual(await intents(page), []);
  assert.equal(await page.locator(".fv-ied").count(), 0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.close();
});

test("Б12a: довжина поля — до 200 кодових точок без розірваного сурогата (підпис, назва, гілка); коротше 200 — як є", async () => {
  const page = await open();
  await edit12(page, { edges: { 0: { label: "Почати" } } });
  const long = "а".repeat(199) + "😀😀😀";                                   // 202 кодові точки, 205 одиниць UTF-16
  await pick(page, { type: "edge", id: 0 });
  await lblVisible(page, 0);
  await page.locator('.fv-lbl[data-e="0"]').dblclick();
  await fieldIn(page).fill(long); await fieldIn(page).press("Enter");
  await pick(page, { type: "node", id: "a" });
  await page.keyboard.press("F2"); await fieldIn(page).fill(long); await fieldIn(page).press("Enter");
  await pick(page, { type: "node", id: "d" });
  await page.keyboard.press("F2"); await fieldIn(page).fill("б".repeat(150)); await fieldIn(page).press("Enter");
  const got = await intents(page);
  assert.equal(got.length, 2 + 1);
  const vals = got.map((i) => i.value);
  for (const v of vals.slice(0, 2)) {
    assert.equal([...v].length, 200, "рівно 200 кодових точок");
    assert.ok(v.endsWith("😀") && !NO_LONE.test(v), "сурогат не розірвано");
  }
  assert.equal(vals[2], "б".repeat(150), "коротше стелі — без змін");
  await page.close();
});

test("Б12a: підпис нової гілки (чипи) теж має стелю 200, а target.edge несе el ребра", async () => {
  const page = await open();
  await edit12(page, { edges: { 2: { el: "go" } } });
  await page.evaluate(() => window.setDeps({ onIntent: (i) => { window.events.push({ type: "intent", intent: i }); return Promise.resolve(i.op === "add-edge" ? { ok: true, focus: { type: "edge", id: 2 } } : { ok: true }); } }));
  await camSettled(page);
  await drag(page, await portAt(page, "d", "R"), await centre(page, "e"));
  await page.waitForSelector(".fv-ied");
  await fieldIn(page).fill("в".repeat(260)); await fieldIn(page).press("Enter");
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.op), ["add-edge", "relabel"]);
  assert.deepEqual(got[1].target.edge, { from: "d", to: "b", el: "go" }, "посилання з el");
  assert.equal([...got[1].value].length, 200, "не 80 і не 260");
  await page.close();
});

/* Мутації Т-Б12a (22 мутанти на запобіжниках; кожен червоніє юнітом чи живим тестом, 18 — обома):
   Старт/Фініш прибираються, removing не блокує Delete/F2, F2 на стані, ev.repeat, клавіші в полях вводу, readonly відкриває поле, поріг NEAR_W, `el` губиться
   в `edgeRef`, стеля 200→80, `question` замість `label` для рішення, Esc у полі комітить, `keysEnabled` ігнорується, клавіші під час перетягування вузла, відсутній
   `focus` / `onOpenFlow`, `remove-node` без `state`, прибраний `preventDefault`, `node-label` без `canRename`, «зблизька» за масштабом фокуса, `t === 1`.
   Виживають лише в живому файлі (їх ловить юніт `tests/flow-edit-geom.test.mjs`, це свідомо): поріг `NEAR_W` і вимога `t === 1` у `closeUp` — у живому прогоні
   вузол завжди або на схемі (`t < 1`), або вже на масштабі фокуса, тож жоден з них сам по собі рішення не міняє.
   Еквівалентний: прибрати `gest?.started` з `onKey` — жест протягування стрілки й так глушить клавіші на `window` у фазі захоплення (`startGesture`), до `document`
   подія не доходить; тест «під час протягування стрілки» лишається як контракт, а перетягування ВУЗЛА (де такого глушіння нема) ловить `nodeDragging`. */

/* ── Т-Б12b: панелі дій вузла й ребра ── */
const actsOf = (page) => page.locator(".fv-act [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
const sel12 = (page, s) => page.evaluate((x) => window.fv.select(x), s);
const panelCount = (page) => page.locator(".fv-act").count();
const actsFor = async (page, s) => { await sel12(page, s); await page.waitForSelector(".fv-act"); return actsOf(page); };
const clearEvents = (page) => page.evaluate(() => { window.events.length = 0; window.removeAsked.length = 0; });
/* flow-2g Г1 — «Ще»: дії ребра/вузла, що переїхали в меню, клікаються через нього. Пункти меню мають `data-more`, НЕ `data-act` (інакше клік панелі `.fv-act` виконав би дію вдруге). */
const MORE_ACTS = new Set(["elbow", "curve", "straight", "note", "extract"]);
async function clickAct(page, act) {
  if (!MORE_ACTS.has(act)) { await page.locator(`.fv-act [data-act="${act}"]`).click(); return; }
  await page.locator('.fv-act [data-act="more"]').click();
  await page.locator(`.fv-act-menu--more [data-more="${act}"]`).click();
}
/** Що натиснуто: форма лінії — з меню «Ще» (відкриваємо й закриваємо), вид — з панелі; порядок «лінія, вид» — як раніше. */
async function pressedActs(page) {
  await page.locator('.fv-act [data-act="more"]').click();
  const route = await page.locator('.fv-act-menu--more [aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.more));
  await page.locator('.fv-act [data-act="more"]').click();
  const kind = await page.locator('.fv-act > button[aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.act));
  return [...route, ...kind];
}
/** Коробки `.fv-end` ручок і панелі дій у координатах сторінки. */
const boxesOverlap = (a, b, pad = 0) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;

test("Б12b (+Т-Б21b): панель дій — набір кнопок за видом вузла (screen/decision/sub/state; Старт і Фініш — лише «Назва»)", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  assert.deepEqual(await actsFor(page, { type: "node", id: "a" }), ["layout", "state", "anatomy", "name", "more", "remove"]);
  assert.deepEqual(await actsFor(page, { type: "node", id: "d" }), ["name", "remove"], "рішення");
  assert.deepEqual(await actsFor(page, { type: "node", id: "b#s1" }), ["layout", "remove"], "стан: Макет і Прибрати, без «Назва»");
  assert.deepEqual(await actsFor(page, { type: "node", id: "x" }), ["open", "name", "remove"], "підфлоу");
  for (const id of ["s", "e"]) assert.deepEqual(await actsFor(page, { type: "node", id }), ["name"], `${id}: лише «Назва»`);
  await page.close();
});

test("Б12b: кнопки панелі видимі, мають розмір, підписи й назви на мові інтерфейсу; іконки-кнопки мають title/aria-label", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" });
  const panel = await visibleBox(page.locator(".fv-act"));
  for (const act of ["layout", "state", "anatomy", "name", "more", "remove"]) {
    const b = await visibleBox(page.locator(`.fv-act [data-act="${act}"]`));
    assert.ok(b.x >= panel.x - 1 && b.x + b.width <= panel.x + panel.width + 1, `${act} усередині панелі`);
    /* «Ще» — лише іконка (title/aria-label). Вузол фікстури вужчий за 300 px на екрані → панель «compact» (UI-16): текст у span прихований, назва лишається в aria-label. */
    if (act !== "more") { const l = page.locator(`.fv-act [data-act="${act}"]`); assert.ok((await l.locator("span").evaluate((e) => e.textContent.trim())).length > 0, `${act}: текст підпису в span (textContent не залежить від display:none у compact)`); assert.ok(((await l.getAttribute("aria-label")) || "").length > 0, `${act}: aria-label`); }
  }
  await actsFor(page, { type: "edge", id: 0 });
  for (const act of ["label", "go", "when", "back", "more"]) {
    const loc = page.locator(`.fv-act [data-act="${act}"]`);
    await visibleBox(loc);
    assert.ok((await loc.getAttribute("aria-label"))?.length > 0 && (await loc.getAttribute("title"))?.length > 0, `${act}: іконка має title й aria-label`);
  }
  await page.close();
});

test("Б12b: «Стан» → поле → add-state; «У підфлоу» → поле → extract; «Прибрати» → remove-node; після змістової дії панель закрита", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" }); await clearEvents(page);
  await page.locator('.fv-act [data-act="state"]').click();
  assert.equal(await panelCount(page), 1, "поки поле відкрите, панель лишається");
  await fieldIn(page).fill("Помилка"); await fieldIn(page).press("Enter");
  assert.equal(await panelCount(page), 0, "після add-state панель закрита");
  await sel12(page, { type: "node", id: "a" });
  await clickAct(page, "extract");
  await fieldIn(page).fill("Вхід"); await fieldIn(page).press("Enter");
  await sel12(page, { type: "node", id: "a" });
  await page.locator('.fv-act [data-act="remove"]').click();
  assert.equal(await panelCount(page), 0, "після remove-node панель закрита");
  const got = await intents(page);
  for (const g of got) assertShape(g);
  assert.deepEqual(got, [{ op: "add-state", flow: "f", node: "a", name: "Помилка" }, { op: "extract", flow: "f", node: "a", title: "Вхід" }, { op: "remove-node", flow: "f", node: "a" }]);
  await page.close();
});

test("Б12b: «Прибрати» на стані → remove-node зі state; «Назва» на екрані, рішенні й підфлоу → relabel(label) (рішення — label, не question)", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await sel12(page, { type: "node", id: "b#s1" }); await page.waitForSelector(".fv-act"); await clearEvents(page);
  await page.locator('.fv-act [data-act="remove"]').click();
  for (const id of ["a", "d", "x"]) {
    await sel12(page, { type: "node", id }); await page.waitForSelector(".fv-act");
    await page.locator('.fv-act [data-act="name"]').click();
    await fieldIn(page).fill(`Нова ${id}`); await fieldIn(page).press("Enter");
  }
  const got = await intents(page);
  for (const g of got) assertShape(g);
  assert.deepEqual(got, [
    { op: "remove-node", flow: "f", node: "b", state: "s1" },
    { op: "relabel", flow: "f", target: { node: "a" }, field: "label", value: "Нова a" },
    { op: "relabel", flow: "f", target: { node: "d" }, field: "label", value: "Нова d" },
    { op: "relabel", flow: "f", target: { node: "x" }, field: "label", value: "Нова x" },
  ]);
  await page.close();
});

test("В10c: «Коментар» — лише з deps.onComment, лише екран і рядок стану, одразу після «Макет»; клік кличе onComment(ref) і нічого не пише; «Нотатка» ребра лишається", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  assert.equal((await actsFor(page, { type: "node", id: "a" })).includes("comment"), false, "без onComment кнопки нема");
  await page.evaluate(() => window.setDeps({ onComment: (ref) => window.events.push({ type: "comment", ref }) }));
  await sel12(page, { type: "node", id: "b#s1" });                       // перезбираємо панель: набір кнопок рахується на вибір
  await sel12(page, { type: "node", id: "a" });
  const a = await actsOf(page);
  assert.deepEqual(a.slice(0, 2), ["layout", "comment"], "«Коментар» стоїть одразу після «Макет»");
  assert.deepEqual(await actsFor(page, { type: "node", id: "b#s1" }), ["layout", "comment", "remove"], "рядок стану");
  assert.deepEqual(await actsFor(page, { type: "node", id: "d" }), ["name", "remove"], "рішення: кадру нема");
  assert.deepEqual(await actsFor(page, { type: "node", id: "x" }), ["open", "name", "remove"], "підфлоу: кадру нема");
  for (const id of ["s", "e"]) assert.deepEqual(await actsFor(page, { type: "node", id }), ["name"], `${id}: Старт/Фініш без «Коментар»`);
  await actsFor(page, { type: "edge", id: 0 });
  assert.ok((await actsOf(page)).includes("more") && !(await actsOf(page)).includes("comment"), "ребро: «Ще» (з «Нотаткою» для агента) є, «Коментар» нема");
  await actsFor(page, { type: "node", id: "a" }); await clearEvents(page);
  await page.locator('.fv-act [data-act="comment"]').click();
  assert.deepEqual(await page.evaluate(() => window.events), [{ type: "comment", ref: "a" }], "дія оболонки: без намірів і без «Макета»");
  assert.equal(await panelCount(page), 1, "навігація панель не закриває");
  await sel12(page, { type: "node", id: "b#s1" });
  await page.locator('.fv-act [data-act="comment"]').click();
  assert.deepEqual((await page.evaluate(() => window.events)).slice(-1), [{ type: "comment", ref: "b#s1" }]);
  await page.close();
});

test("Б12b: «Макет» → onOpenPage(сторінка, null); «Макет» стану → його сторінка; «Відкрити» підфлоу → onOpenFlow; обидві не пишуть намірів і не закривають панель", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" }); await clearEvents(page);
  await page.locator('.fv-act [data-act="layout"]').click();
  assert.equal(await panelCount(page), 1, "навігація панель не закриває");
  await sel12(page, { type: "node", id: "b#s1" });
  await page.locator('.fv-act [data-act="layout"]').click();
  await sel12(page, { type: "node", id: "x" });
  await page.locator('.fv-act [data-act="open"]').click();
  assert.deepEqual(await page.evaluate(() => window.events), [
    { type: "openPage", page: "welcome", state: null }, { type: "openPage", page: "signup-taken", state: null }, { type: "openFlow", id: "g" }]);
  await page.close();
});

test("Б12b: панель ребра — Ламана/Крива/Пряма шлють edge-layout БЕЗ змістових наміров і панель не закривають; Клік/Умова/Назад — relabel(kind); «Умова» просить when", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "edge", id: 0 }); await clearEvents(page);
  await clickAct(page, "curve");
  assert.equal(await panelCount(page), 1, "розкладка панель не закриває");
  await page.locator('.fv-act [data-act="back"]').click();
  assert.equal(await panelCount(page), 0, "relabel(kind) — змістова дія: панель закрита");
  await sel12(page, { type: "edge", id: 0 });
  await page.locator('.fv-act [data-act="when"]').click();
  await fieldIn(page).fill("мережа впала"); await fieldIn(page).press("Enter");
  const got = await intents(page);
  for (const g of got) assertShape(g);
  const ref = { from: "s", to: "a" };
  assert.deepEqual(got, [
    { op: "edge-layout", flow: "f", edge: ref, route: "curve" },
    { op: "relabel", flow: "f", target: { edge: ref }, field: "kind", value: "back" },
    { op: "relabel", flow: "f", target: { edge: ref }, field: "kind", value: "when", when: "мережа впала" },
  ]);
  await page.close();
});

test("Б12b: Ламана/Пряма й Клік дають свої наміри; поточний вид/лінія позначені (aria-pressed); Клік на вже звичайному ребрі — нічого", async () => {
  const page = await open();
  await edit12(page, { edges: { 0: { route: "straight", el: "go" }, 1: { kind: "when", when: "якщо" } } });
  await actsFor(page, { type: "edge", id: 0 });
  const pressed = () => pressedActs(page);
  assert.deepEqual(await pressed(), ["straight", "go"]);
  await clearEvents(page);
  await page.locator('.fv-act [data-act="go"]').click();
  assert.deepEqual(await intents(page), [], "ребро вже «go» — намір не шлеться");
  await clickAct(page, "elbow");
  assert.deepEqual(await intents(page), [{ op: "edge-layout", flow: "f", edge: { from: "s", to: "a", el: "go" }, route: "elbow" }], "el ребра — у посиланні");
  await actsFor(page, { type: "edge", id: 1 });
  assert.deepEqual(await pressed(), ["elbow", "when"], "без route — ламана; kind when — «Умова»");
  await page.locator('.fv-act [data-act="go"]').click();
  assert.deepEqual((await intents(page)).at(-1), { op: "relabel", flow: "f", target: { edge: { from: "a", to: "d" } }, field: "kind", value: "go" });
  await page.close();
});

test("Б12b: у `branch` немає Клік/Умова/Назад; є Підпис, Нотатка, Прибрати; звичайне ребро має все", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  const bi = await page.evaluate(() => window.fv.kit().flow().edges.findIndex((e) => e.kind === "branch"));
  assert.ok(bi >= 0, "у фікстурі є гілка рішення");
  assert.deepEqual(await actsFor(page, { type: "edge", id: bi }), ["label", "more", "remove"], "branch: без виду");
  assert.deepEqual(await actsFor(page, { type: "edge", id: 0 }), ["label", "go", "when", "back", "more", "remove"]);
  await page.close();
});

test("Б12b: «Прибрати» ребра → remove-edge із посиланням edgeRef (як Delete); «Нотатка» → поле → note; «Підпис» → relabel(label)", async () => {
  const page = await open();
  await edit12(page, { edges: { 0: { el: "go" } } });
  await actsFor(page, { type: "edge", id: 0 }); await clearEvents(page);
  await clickAct(page, "note");
  await fieldIn(page).fill("перевір кнопку"); await fieldIn(page).press("Enter");
  await sel12(page, { type: "edge", id: 0 });
  await page.locator('.fv-act [data-act="label"]').click();
  await fieldIn(page).fill("Почати"); await fieldIn(page).press("Enter");
  await sel12(page, { type: "edge", id: 0 });
  await page.locator('.fv-act [data-act="remove"]').click();
  assert.equal(await panelCount(page), 0);
  const viaButtons = await intents(page);
  for (const g of viaButtons) assertShape(g);
  const ref = { from: "s", to: "a", el: "go" };
  assert.deepEqual(viaButtons, [
    { op: "note", flow: "f", edge: ref, text: "перевір кнопку" },
    { op: "relabel", flow: "f", target: { edge: ref }, field: "label", value: "Почати" },
    { op: "remove-edge", flow: "f", edge: ref },
  ]);
  await clearEvents(page);
  await sel12(page, { type: "edge", id: 0 }); await page.keyboard.press("Delete");
  assert.deepEqual(await intents(page), [viaButtons[2]], "Delete шле той самий намір, що кнопка");
  await page.close();
});

test("Б12b: «Прибрати» вузла/стану шле той самий намір, що Delete", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  const viaButton = [], viaKey = [];
  for (const id of ["a", "d", "x", "b#s1"]) {
    await sel12(page, { type: "node", id }); await page.waitForSelector(".fv-act"); await clearEvents(page);
    await page.locator('.fv-act [data-act="remove"]').click();
    viaButton.push(...await intents(page));
    await sel12(page, { type: "node", id }); await clearEvents(page);
    await page.keyboard.press("Delete");
    viaKey.push(...await intents(page));
  }
  assert.equal(viaButton.length, 4);
  assert.deepEqual(viaButton, viaKey);
  assert.deepEqual(viaButton[3], { op: "remove-node", flow: "f", node: "b", state: "s1" });
  await page.close();
});

const rmShow = (page, { nodes = [], edges = [], states = [] } = {}) => page.evaluate(([nodes, edges, states]) => window.show({
  edit: true,
  parsed: window.mkParsed({ ...window.BASE, flows: window.BASE.flows.map((f) => (f.id !== "f" ? f : { ...f,
    edges: f.edges.map((e, k) => (edges.includes(k) ? { ...e, removing: true } : e)),
    nodes: f.nodes.map((n) => ({ ...n, ...(nodes.includes(n.id) ? { removing: true } : {}), ...(n.states ? { states: n.states.map((s) => ({ ...s, ...(states.includes(s.id) ? { removing: true } : {}) })) } : {}) })) })) }),
}), [nodes, edges, states]);

test("Б12b: «Не прибирати» (I-11): removing із записом → кнопка → onUnremove(editId), жодного наміру, панель закрита; ref — {node}/{edge}/{state}", async () => {
  const page = await open();
  await rmShow(page, { nodes: ["a"], edges: [0] });
  await page.evaluate(() => { window.removeEdits = { "node:a": "fe_aaaaaa", "edge:s>a": "fe_bbbbbb" }; });
  await actsFor(page, { type: "node", id: "a" }); await clearEvents(page);
  assert.deepEqual((await actsOf(page)).filter((x) => x === "remove" || x === "unremove"), ["unremove"], "замість «Прибрати»");
  assert.equal(await page.locator('.fv-act [data-act="name"], .fv-act [data-act="state"]').count(), 0, "прибраний вузол не правиться");
  { const u = page.locator('.fv-act [data-act="unremove"]'); assert.ok((await u.locator("span").evaluate((e) => e.textContent.trim())).length > 0, "текст підпису в span (textContent не залежить від compact)"); assert.ok(((await u.getAttribute("aria-label")) || "").length > 0, "aria-label"); }
  await page.locator('.fv-act [data-act="unremove"]').click();
  assert.deepEqual(await page.evaluate(() => window.events), [{ type: "unremove", id: "fe_aaaaaa" }], "лише скасування запису: ні remove-, ні змістового наміру");
  assert.equal(await panelCount(page), 0);
  await actsFor(page, { type: "edge", id: 0 }); await clearEvents(page);
  assert.deepEqual(await actsOf(page), ["unremove"], "прибране ребро: лише «Не прибирати»");
  await page.locator('.fv-act [data-act="unremove"]').click();
  assert.deepEqual(await page.evaluate(() => ({ ev: window.events, ask: [...new Set(window.removeAsked.map((r) => JSON.stringify(r)))] })), { ev: [{ type: "unremove", id: "fe_bbbbbb" }], ask: [JSON.stringify({ edge: { from: "s", to: "a" } })] });
  await page.close();
});

test("Б12b: «Не прибирати» немає, коли запису немає чи його взято (removeEditOf → null), і коли removeEditOf немає взагалі; повернути можна лише історією", async () => {
  const page = await open();
  await rmShow(page, { nodes: ["a", "b"], edges: [0] });
  await page.evaluate(() => { window.removeEdits = { "node:a": "fe_aaaaaa" }; });
  await sel12(page, { type: "node", id: "b" });
  assert.deepEqual(await actsOf(page), ["layout"], "запису для b нема: лише Макет (він не пише), ні Прибрати, ні Не прибирати");
  await sel12(page, { type: "edge", id: 0 });
  assert.equal(await panelCount(page), 0, "прибране ребро без запису: кнопок нема — панелі нема");
  await page.evaluate(() => window.setDeps({ removeEditOf: undefined }));
  await sel12(page, { type: "node", id: "a" });
  assert.equal(await page.locator('.fv-act [data-act="unremove"], .fv-act [data-act="remove"]').count(), 0, "без removeEditOf — без кнопки");
  await page.evaluate(() => window.setDeps({ removeEditOf: () => { throw new Error("збій оболонки"); } }));
  await sel12(page, { type: "node", id: "a" });
  assert.equal(await page.locator('.fv-act [data-act="unremove"]').count(), 0, "збій залежності — без кнопки, полотно живе");
  await page.close();
});

test("Б12b: «Не прибирати» не показано на звичайному елементі, навіть якщо оболонка щось повернула; стан прибраного вузла питає про вузол, власний removing стану — про стан", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await page.evaluate(() => { window.removeEdits = { "node:a": "fe_aaaaaa", "edge:s>a": "fe_bbbbbb", "state:b#s1": "fe_cccccc", "node:b": "fe_dddddd" }; });
  assert.equal((await actsFor(page, { type: "node", id: "a" })).includes("unremove"), false);
  assert.equal((await actsFor(page, { type: "edge", id: 0 })).includes("unremove"), false);
  await rmShow(page, { nodes: ["b"] });
  await actsFor(page, { type: "node", id: "b#s1" }); await clearEvents(page);
  assert.deepEqual(await actsOf(page), ["layout", "unremove"]);
  await page.locator('.fv-act [data-act="unremove"]').click();
  assert.deepEqual(await page.evaluate(() => ({ ev: window.events, ask: [...new Set(window.removeAsked.map((r) => JSON.stringify(r)))] })), { ev: [{ type: "unremove", id: "fe_dddddd" }], ask: [JSON.stringify({ node: "b" })] }, "стан прибраний через хазяїна — запис хазяїна");
  await rmShow(page, { states: ["s1"] });
  await actsFor(page, { type: "node", id: "b#s1" }); await clearEvents(page);
  await page.locator('.fv-act [data-act="unremove"]').click();
  assert.deepEqual(await page.evaluate(() => window.events), [{ type: "unremove", id: "fe_cccccc" }]);
  assert.deepEqual(await page.evaluate(() => window.removeAsked.at(-1)), { state: "b#s1" });
  await page.close();
});

test("Б12b: панель стоїть над вибраним у межах полотна і йде за камерою (колесо зрушує вузол — зсувається й панель)", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await actsFor(page, { type: "node", id: "a" });
  const host = await page.locator("#flow-root").boundingBox();
  const b0 = await visibleBox(page.locator(".fv-act"));
  const f0 = await visibleBox(faceOf(page, "a"));
  assert.ok(b0.y + b0.height <= f0.y + 1, "над вузлом, а не поверх");
  assert.ok(b0.x >= host.x && b0.x + b0.width <= host.x + host.width && b0.y >= host.y, "у межах полотна");
  await page.locator(".fv-act").evaluate((el) => { el.dataset.mark = "keep"; });
  await page.mouse.move(700, 450);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, 100); await page.keyboard.up("Meta");
  await page.waitForTimeout(250);
  const b1 = await visibleBox(page.locator(".fv-act")), f1 = await visibleBox(faceOf(page, "a"));
  assert.equal(await page.locator(".fv-act").getAttribute("data-mark"), "keep", "панель не пересоздається під час руху камери");
  assert.ok(Math.abs(b1.x - b0.x) + Math.abs(b1.y - b0.y) > 2, "камера зрушилась — панель пішла");
  assert.ok(b1.y + b1.height <= f1.y + 1, "і далі над вузлом");
  await page.close();
});

test("Б12b: панель ребра не перекриває ручок кінців (ані на горизонтальних, ані на вертикальних ребрах); панель завжди в межах полотна", async () => {
  const page = await open();
  await edit11(page);
  const n = await page.evaluate(() => window.fv.kit().flow().edges.length);
  const host = await page.locator("#flow-root").boundingBox();
  for (let i = 0; i < n; i++) {
    await sel12(page, { type: "edge", id: i });
    if (!(await panelCount(page))) continue;
    const p = await visibleBox(page.locator(".fv-act"));
    for (const end of ["from", "to"]) {
      const h = await page.locator(`.fv-end[data-end="${end}"]`).boundingBox();
      if (h) assert.equal(boxesOverlap(p, h), false, `ребро ${i}: панель не лягає на ручку ${end}`);
    }
    assert.ok(p.x >= host.x - 0.5 && p.x + p.width <= host.x + host.width + 0.5, `ребро ${i}: у межах по ширині`);
  }
  await page.close();
});

test("Б12b: панель не показано: readonly, edit:false, fe.enable(false), під час протягування стрілки; повертається після", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await zoomTo(page, "a");
  await actsFor(page, { type: "node", id: "a" });
  await page.evaluate(() => { window.show({ edit: true, readonly: true }); window.fv.select({ type: "node", id: "a" }); });
  assert.equal(await panelCount(page), 0, "readonly");
  await page.evaluate(() => { window.show({ edit: false }); window.fv.select({ type: "node", id: "a" }); });
  assert.equal(await panelCount(page), 0, "edit:false");
  await page.evaluate(() => { window.show({ edit: true }); window.fv.select({ type: "node", id: "a" }); });
  assert.equal(await panelCount(page), 1);
  await page.evaluate(() => window.fe.enable(false));
  assert.equal(await panelCount(page), 0, "fe.enable(false)");
  await page.evaluate(() => window.fe.enable(true));
  assert.equal(await panelCount(page), 1);
  await page.evaluate(() => window.fe.setDragging(true));
  assert.equal(await panelCount(page), 0, "setDragging");
  await page.evaluate(() => window.fe.setDragging(false));
  assert.equal(await panelCount(page), 1);
  await page.close();
});

test("Б12b: під час справжнього протягування стрілки з порта панелі нема; після відпускання вона повертається", async () => {
  const page = await open();
  await edit11(page);
  await zoomTo(page, "a");
  await actsFor(page, { type: "node", id: "a" });
  const from = await portAt(page, "a", "R");
  await hold(page, from, { x: from.x + 120, y: from.y + 60 });
  assert.equal(await page.locator(".fv-act:visible").count(), 0, "стрілку тягнуть — панелі нема");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForSelector(".fv-act");
  await page.close();
});

test("Б12b: під час перетягування вузла панель прихована, після відпускання повертається", async () => {
  const page = await open();
  await edit11(page);
  await actsFor(page, { type: "node", id: "a" });
  const c = await centre(page, "a");
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y + 10, { steps: 5 });
  assert.equal(await page.evaluate(() => window.fv.kit().nodeDragging()), true);
  assert.equal(await page.locator(".fv-act:visible").count(), 0, "вузол тягнуть — панель не видно");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await page.locator(".fv-act:visible").count(), 1, "відпустили — панель знову видно");
  await page.close();
});

test("Б12b: клік у панелі не знімає вибір і не дає жестів полотна: порожнє місце панелі, роздільник, перетягування від панелі не рухають камеру й вузол", async () => {
  const page = await open();
  await edit11(page);
  await actsFor(page, { type: "node", id: "a" });
  await page.evaluate(() => { window.events.length = 0; });
  const b = await visibleBox(page.locator(".fv-act"));
  const cam0 = await cam(page);
  await page.mouse.click(b.x + 2, b.y + 2);                                        // поле панелі, не кнопка
  await page.mouse.move(b.x + 2, b.y + 2); await page.mouse.down(); await page.mouse.move(b.x + 90, b.y + 60, { steps: 5 }); await page.mouse.up();
  await page.mouse.dblclick(b.x + 2, b.y + 2);
  assert.deepEqual(await cam(page), cam0, "камера не рухалась");
  assert.deepEqual(await page.evaluate(() => window.fv.kit().selection()), { type: "node", id: "a" }, "вибір лишився");
  assert.equal(await panelCount(page), 1);
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type !== "hover")), [], "жодних select/savePos/intent/openPage");
  await page.close();
});

test("Б12b: Esc у полі «Стан» нічого не шле; клавіші поля (Delete, Backspace, F2) не прибирають і не перейменовують вузол", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" }); await clearEvents(page);
  await page.locator('.fv-act [data-act="state"]').click();
  await fieldIn(page).fill("abc");
  await page.keyboard.press("Backspace"); await page.keyboard.press("Delete"); await page.keyboard.press("F2");
  assert.equal(await fieldIn(page).inputValue(), "ab", "Backspace стер символ у полі");
  assert.deepEqual(await intents(page), [], "ні remove-node, ні relabel");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрите");
  assert.deepEqual(await intents(page), [], "Esc нічого не шле");
  assert.equal(await panelCount(page), 1, "скасування панелі не закриває");
  await clickAct(page, "extract");
  await fieldIn(page).fill("xyz"); await page.keyboard.press("Escape");
  await page.locator('.fv-act [data-act="remove"]').focus();
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б12b: поле «Стан», «У підфлоу», «Нотатка», «Умова» мають стелю 200 кодових точок", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  const long = "в".repeat(260);
  for (const [s, act] of [[{ type: "node", id: "a" }, "state"], [{ type: "node", id: "a" }, "extract"], [{ type: "edge", id: 0 }, "note"], [{ type: "edge", id: 0 }, "when"]]) {
    await actsFor(page, s); await clearEvents(page);
    await clickAct(page, act);
    await fieldIn(page).fill(long); await fieldIn(page).press("Enter");
    const [it] = await intents(page);
    const text = it.name ?? it.title ?? it.text ?? it.when;
    assert.equal([...text].length, 200, `${act}: не 260 і не менше`);
  }
  await page.close();
});

test("Б12b: єдине джерело — клавіші й кнопки не розходяться: F2 і Delete діють на елементі рівно тоді, коли на панелі є «Назва/Підпис» і «Прибрати»", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  const sels = [{ type: "node", id: "a" }, { type: "node", id: "d" }, { type: "node", id: "x" }, { type: "node", id: "s" }, { type: "node", id: "e" }, { type: "node", id: "b#s1" }, { type: "edge", id: 0 }, { type: "edge", id: 2 }];
  for (const s of sels) {
    await sel12(page, s);
    const acts = await page.locator(".fv-act [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
    await clearEvents(page);
    await page.keyboard.press("F2");
    const opened = (await page.locator(".fv-ied").count()) === 1;
    await page.keyboard.press("Escape");
    assert.equal(opened, acts.includes("name") || acts.includes("label"), `${JSON.stringify(s)}: F2 ↔ кнопка`);
    await sel12(page, s); await clearEvents(page);
    await page.keyboard.press("Delete");
    assert.equal((await kinds(page)).length === 1, acts.includes("remove"), `${JSON.stringify(s)}: Delete ↔ «Прибрати»`);
  }
  await page.close();
});

test("Б12b: destroy() прибирає панель; зміна вибору на Старт — панель перемальована, зняття вибору — зникає; show() іншого флоу — теж", async () => {
  const page = await open();
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" });
  assert.deepEqual(await actsFor(page, { type: "node", id: "s" }), ["name"], "Старт: панель лише з «Назва» (Т-Б21b)");
  await actsFor(page, { type: "node", id: "a" });
  await page.evaluate(() => window.fv.select(null));
  assert.equal(await panelCount(page), 0, "вибору нема");
  await actsFor(page, { type: "node", id: "a" });
  await page.evaluate(() => window.show({ edit: true, flowId: "g" }));
  assert.equal(await panelCount(page), 0, "вузла в іншому флоу нема");
  await page.evaluate(() => window.show({ edit: true }));
  await actsFor(page, { type: "node", id: "a" });
  await page.evaluate(() => window.fe.destroy());
  assert.equal(await panelCount(page), 0, "destroy");
  await page.close();
});

/* Мутації Т-Б12b (30 мутантів + 3 парних; кожен червоніє юнітом чи живим тестом, 5 — обома):
   Старт має панель, Фініш без сторінки має «Макет», стан має «Назва», Клік/Умова/Назад на `branch`, «Не прибирати» без запису / коли запис взято / на нормальному
   елементі (останній — лише юніт `actionsFor`: оболонка про не-removing елемент не питається), `edge-layout` як змістова правка, «Прибрати» з іншим наміром, ніж Delete,
   `edgeRef` обійдено, панель не закривається, панель у readonly/edit:false, під час протягування стрілки й перетягування вузла (CSS), Esc у полі шле намір, стеля 200→1000,
   рішення з `question`, «Умова» без поля, Клік на ребрі виду go, «Не прибирати» шле remove-намір, ref стану, панель не йде за камерою й лягає на ручки, Нотатка як relabel,
   «Стан» на рішенні, змістові кнопки на прибраному.
   Еквівалентні (виживають свідомо): (1) `!kit.nodeDragging()` у JS `refreshPanel` — перетягування вузла ховає панель правило CSS `.fv-stage.moving .fv-act`, і жоден живий шлях не доходить до
   JS-перевірки раніше; без обох (парний мутант) тест червоніє; (2) `pointerdown` у списку `stopPropagation` панелі — `.fv-act` ще й у `UI` полотна (`closest(UI)` у `onDown`),
   два шари на одне; без обох (парний мутант) червоніє 12 тестів; (3) перевірка `st.acts.includes(act)` в `onAct` — панель перебудовується синхронно на кожен `select`/`render`, застарілої
   кнопки з набору, якого вже нема, у живому прогоні не буває (запобіжник на випадок гонки). */

/* ── Т-Б14: додавання в анатомію — «+» шару й «Анатомія» ── */
/* Типово «Дані» й «Переходи» сховані: тест вмикає всі шари, щоб бачити групи. */
const showAnat = (page, anat) => page.evaluate((anat) => { window.fv.setOptions({ an: { data: true, input: true, go: true, inplace: true, exit: true } }); window.show({ edit: true, parsed: window.mkParsed({ ...window.BASE, pages: { welcome: { data: ["balance"], anat } } }) }); window.fv.focus("a"); }, anat);
/* Усі екрани мають свої групи; тест працює з екраном `a` (сторінка welcome). Курсор ставимо в кут групи: посередині її перетинає ребро (`.fv-hit` над анатомією). */
const A = '[data-node="a"] ';
const hoverIn = (loc) => loc.hover({ position: { x: 10, y: 5 } });
const anatIntents = (page) => page.evaluate(() => window.events.filter((e) => e.type === "intent").map((e) => e.intent));

test("Б14: «+» на шарі «На місці» → поле в групі → текст → Enter → один anat-add (page welcome, layer inplace)", async () => {
  const page = await open();
  /* порожнього шару в DOM нема (порожні групи не малюються): «+» стоїть на групі, що вже є */
  await showAnat(page, [{ layer: "inplace", text: "перший" }]); await page.waitForTimeout(700);
  await page.evaluate(() => { window.events.length = 0; });
  await hoverIn(page.locator(A + '.fv-an-group[data-layer="inplace"]'));
  await page.locator(A + '.fv-an-group[data-layer="inplace"] [data-act="anat-add"]').click();
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="inplace"] .fv-ied').count(), 1, "поле — усередині групи");
  await visibleBox(page.locator(".fv-ied input"));
  await page.locator(".fv-ied input").fill("перемкнути мову"); await page.locator(".fv-ied input").press("Enter");
  assert.deepEqual(await anatIntents(page), [{ op: "anat-add", page: "welcome", layer: "inplace", text: "перемкнути мову" }]);
  assert.equal(await page.locator(".fv-ied").count(), 0, "поле закрилось");
  await page.close();
});

test("Б14: «Анатомія» вмикає прихований шар і відкриває поле в його групі; дубль — без наміру, поле відкрите з помилкою", async () => {
  const page = await open();
  await showAnat(page, [{ layer: "go", text: "Експорт", draft: true }]); await page.waitForTimeout(700);
  await page.evaluate(() => { window.fv.setOptions({ an: { inplace: false } }); window.fv.select({ type: "node", id: "a" }); window.events.length = 0; });
  await page.locator('.fv-act [data-act="anatomy"]').click();
  const menu = (await page.locator(".fv-act [data-layer]").allTextContents()).map((x) => x.trim());   // інлайн-іконка лишає пробіли навколо тексту
  assert.deepEqual(menu, ["Що показуємо 1", "Що вводять 0", "Куди ведуть кліки 2", "Що змінюється тут 0", "Як вийти 0"], "меню шарів із лічильниками");
  await page.locator('.fv-act [data-layer="inplace"]').click();
  assert.equal(await page.evaluate(() => window.fv.options().an.inplace), true);
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="inplace"] .fv-ied').count(), 1);
  assert.equal(await page.locator(".fv-act [data-layer]").count(), 0, "меню закрилось після вибору");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="inplace"]').count(), 0, "порожню групу малюють лише на час поля");
  await hoverIn(page.locator(A + '.fv-an-group[data-layer="go"]'));
  await page.locator(A + '.fv-an-group[data-layer="go"] [data-act="anat-add"]').click();
  await page.locator(".fv-ied input").fill("Експорт"); await page.locator(".fv-ied input").press("Enter");
  assert.deepEqual(await anatIntents(page), [], "дубль (layer,text) — намір не шлеться");
  assert.equal(await page.locator(".fv-ied").count(), 1, "поле лишилось відкритим із помилкою");
  assert.equal(await page.locator(".fv-an-err").count(), 1);
  await page.close();
});

test("Б14: пункт draft — клас fv-an-draft; removing — fv-an-removing; «✕» лише на власному пункті й шле anat-remove", async () => {
  const page = await open();
  await showAnat(page, [{ layer: "go", text: "Експорт", draft: true }, { layer: "exit", text: "Esc", removing: true }]); await page.waitForTimeout(700);
  assert.equal(await page.locator(".fv-an-draft", { hasText: "Експорт" }).count(), 1);
  assert.equal(await page.locator(".fv-an-draft", { hasText: "Експорт" }).locator(".fv-an-pend").count(), 1, "маркер «чекає на агента»");
  assert.equal(await page.locator(".fv-an-removing", { hasText: "Esc" }).count(), 1);
  assert.equal(await page.locator(".fv-an-removing [data-act=\"anat-remove\"]").count(), 0, "уже прибираний — без «✕»");
  await page.evaluate(() => { window.events.length = 0; });
  await hoverIn(page.locator(".fv-an-draft", { hasText: "Експорт" }));
  await page.locator(".fv-an-draft [data-act=\"anat-remove\"]").click();
  assert.deepEqual((await anatIntents(page)).map((i) => [i.op, i.page, i.layer, i.text]), [["anat-remove", "welcome", "go", "Експорт"]]);
  assert.ok((await page.locator('.fv-an-row[data-derived="1"]').count()) >= 0);
  assert.equal(await page.locator('.fv-an-row[data-derived="1"] [data-act="anat-remove"]').count(), 0, "виведений пункт кнопки не має");
  await page.close();
});

test("Б14: текст пункту — лише текст (XSS); «+» лише в режимі редагування й не на стані-URL; пункт у шарі даних — чіп з «✕»", async () => {
  const page = await open();
  await showAnat(page, [{ layer: "go", text: '<img src=x onerror="window.__xss=1">' }, { layer: "data", text: "власний", draft: true }]); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator(".fv-an-group img").count(), 0);
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="go"]', { hasText: "<img" }).count(), 1, "текст видно як текст");
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="data"] .fv-chip.fv-an-draft [data-act="anat-remove"]').count(), 1, "anat у шарі data — чіп із «✕»");
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="data"] .fv-chip[data-derived="1"] [data-act="anat-remove"]').count(), 0, "виведений чіп без «✕»");
  assert.ok((await page.locator('.fv-an-group [data-act="anat-add"]').count()) > 0, "у режимі редагування «+» є");
  assert.equal(await page.locator('.fv-state [data-act="anat-add"], .fv-state .fv-an-group').count(), 0, "стан-URL — без «+»");
  /* екран-чернетка без сторінки: група переходів є (ребро), але писати анатомію нікуди — «+» нема */
  await page.evaluate(() => {
    const raw = structuredClone(window.BASE);
    raw.flows[0].nodes.push({ id: "p", kind: "screen", draft: true, pos: { col: 2, row: 0 } });
    raw.flows[0].edges.push({ from: "p", to: "e", draft: true });
    window.show({ edit: true, parsed: window.mkParsed(raw) });
  });
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-node="p"] .fv-an-group[data-layer="go"]').count(), 1, "група переходів чернетки є");
  assert.equal(await page.locator('[data-node="p"] [data-act="anat-add"]').count(), 0, "екран без сторінки — без «+»");
  await page.evaluate(() => window.show({ edit: false, parsed: window.mkParsed({ ...window.BASE, pages: { welcome: { data: ["balance"], anat: [] } } }) })); await page.waitForTimeout(200);
  assert.equal(await page.locator('.fv-an-group [data-act="anat-add"]').count(), 0, "без edit «+» нема");
  assert.equal(await page.locator('.fv-an-group [data-act="anat-remove"]').count(), 0, "без edit «✕» нема");
  await page.close();
});

test("Б14: поле переживає перемальовування анатомії (набраний текст лишається), Escape закриває без наміру, show() без edit закриває поле", async () => {
  const page = await open();
  await showAnat(page, [{ layer: "go", text: "Експорт" }]); await page.waitForTimeout(700);
  await hoverIn(page.locator(A + '.fv-an-group[data-layer="go"]'));
  await page.locator(A + '.fv-an-group[data-layer="go"] [data-act="anat-add"]').click();
  await page.locator(".fv-ied input").fill("чернетка");
  await page.evaluate(() => window.show({ edit: true, parsed: window.mkParsed({ ...window.BASE, pages: { welcome: { data: ["balance"], anat: [{ layer: "go", text: "Експорт" }, { layer: "go", text: "ще один" }] } } }) }));
  await page.waitForTimeout(100);
  assert.equal(await page.locator(A + '.fv-an-group[data-layer="go"] .fv-ied').count(), 1, "поле на місці після перемальовування");
  assert.equal(await page.locator(".fv-ied input").inputValue(), "чернетка");
  await page.locator(".fv-ied input").press("Escape");
  assert.deepEqual(await anatIntents(page), []);
  await hoverIn(page.locator(A + '.fv-an-group[data-layer="go"]'));
  await page.locator(A + '.fv-an-group[data-layer="go"] [data-act="anat-add"]').click();
  await page.evaluate(() => window.show({ edit: false }));
  assert.equal(await page.locator(".fv-ied").count(), 0, "без edit поле закрилось");
  await page.evaluate(() => window.show({ edit: true }));
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".fv-ied").count(), 0, "повернення edit не воскрешає поле");
  await page.close();
});

/* ══ Т-Б21e: інструменти створення V / S / D / A (D8) ══ */
const toolOf = (page) => page.evaluate(() => window.fe.tool());
const stageCls = (page) => page.evaluate(() => [...document.querySelector(".fv-stage").classList].filter((c) => c.startsWith("fv-tool-")));
/** Екранна точка над порожнечею полотна в межах сітки (не вузол, не ребро, не UI): сюди клікають S і D. */
const emptyPoint = (page) => page.evaluate(() => {
  const k = window.fv.kit(), b = k.host.getBoundingClientRect(), ui = ".fv-mini,.fv-zoom,.fv-legend,.fv-show-btn,.fv-port,.fv-act,.fv-pick,.fv-badge-host";
  for (let y = b.top + 140; y < b.bottom - 100; y += 30) for (let x = b.left + 160; x < b.right - 160; x += 30) {
    const el = document.elementFromPoint(x, y);
    if (!el || !k.host.contains(el) || el.closest(ui) || k.refAt(el) || k.edgeAt(el) !== null) continue;
    const w = k.toWorld(x, y);
    if (k.cellAt(w.x, w.y)) return { x, y };
  }
  return null;
});
const clickAt = async (page, p) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); };
const toasts = (page) => page.evaluate(() => window.events.filter((e) => e.type === "toast").map((e) => e.msg));
const toolEvents = (page) => page.evaluate(() => window.toolLog);
async function tool21(page, to, opts = { edit: true }) {
  await page.evaluate((o) => { window.show(o); window.toolLog = []; window.offToolLog?.(); window.offToolLog = window.fe.on("tool", (e) => window.toolLog.push(e)); }, opts);
  await camSettled(page);
  await page.evaluate(() => { window.events.length = 0; });
  if (to) assert.equal(await page.evaluate((x) => window.fe.setTool(x), to), true);
}

test("Б21e: S → клік у порожню клітинку → вибір екрана → ОДИН add-screen з cell і БЕЗ from/side; інструмент лишається", async () => {
  const page = await open();
  await tool21(page, "screen");
  const p = await emptyPoint(page);
  assert.ok(p, "є порожня клітинка");
  await clickAt(page, p);
  await visibleBox(page.locator(".fv-pick"));
  assert.deepEqual(await intents(page), [], "до вибору наміру нема");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].op, got[0].pageId, "from" in got[0], "side" in got[0]], ["add-screen", "home", false, false]);
  assert.ok(Number.isInteger(got[0].cell.col) && Number.isInteger(got[0].cell.row), "cell — цілі");
  assertShape(got[0]);
  assert.equal(await toolOf(page), "screen", "інструмент лишається після створення (як у Figma)");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await page.close();
});

test("Б21e: S → вибір «Новий екран» і «Нове рішення» теж без from; сам клік до вибору нічого не пише", async () => {
  const page = await open();
  await tool21(page, "screen");
  const p = await emptyPoint(page);
  await clickAt(page, p);
  await page.locator(".fv-pick input").fill("Нова тема"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.evaluate(() => { window.events.length = 0; });
  await clickAt(page, p);
  await page.locator(".fv-pick-i.decision").click();
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, "from" in i, Number.isInteger(i.cell?.col)]), [["add-decision", false, true]]);
  assertShape(got[0]);
  await page.close();
});

test("Б21e: S → вибір сторінки, що ВЖЕ є у флоу, → жодного наміру й тост fxAlreadyInFlow; вибір нового екрана за назвою — add-screen", async () => {
  const page = await open();
  await tool21(page, "screen");
  const p = await emptyPoint(page);
  await clickAt(page, p);
  await page.locator(".fv-pick input").fill("welcome"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [], "дубль не створюється");
  assert.deepEqual(await toasts(page), ["Цей екран уже є у флоу"]);
  assert.equal(await page.locator(".fv-pick").count(), 0, "вибір закрито");
  await clickAt(page, p);
  await page.locator(".fv-pick input").fill("Нова тема"); await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.pageId, i.name]), [["add-screen", null, "Нова тема"]]);
  await page.close();
});

test("Б21e: D → клік у порожню клітинку → ОДИН add-decision {flow, cell} без from; інструмент лишається, другий клік — другий намір", async () => {
  const page = await open();
  await tool21(page, "decision");
  const p = await emptyPoint(page);
  await clickAt(page, p);
  let got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.flow, "from" in i, "side" in i]), [["add-decision", "f", false, false]]);
  assert.ok(Number.isInteger(got[0].cell.col) && Number.isInteger(got[0].cell.row));
  assertShape(got[0]);
  assert.equal(await toolOf(page), "decision");
  await page.waitForTimeout(150);
  const q = await emptyPoint(page);
  await clickAt(page, q);
  got = await intents(page);
  assert.equal(got.length, 2, "інструмент лишився: другий клік — другий намір");
  assert.equal(await toolOf(page), "decision");
  await page.close();
});

test("Б21e: cell у намірі обрізається clampCell: колонка за стелею → 10000, рядок < 0 → 0 (S і D)", async () => {
  const page = await open();
  await tool21(page, "decision");
  const p = await emptyPoint(page);
  await page.evaluate(() => { window.fv.kit().cellAt = () => ({ col: 99999, row: -7 }); });
  await clickAt(page, p);
  await page.evaluate(() => window.fe.setTool("screen"));
  await page.evaluate(() => { window.fv.kit().cellAt = () => ({ col: 3.9, row: 20000 }); });
  await clickAt(page, p);
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  const got = await intents(page);
  assert.deepEqual(got.map((i) => i.cell), [{ col: 10000, row: 0 }, { col: 3, row: 10000 }]);
  await page.close();
});

test("Б21e: клітинка без розкладки (cellAt → null чи NaN) — наміру нема", async () => {
  const page = await open();
  await tool21(page, "decision");
  const p = await emptyPoint(page);
  await page.evaluate(() => { window.fv.kit().cellAt = () => null; });
  await clickAt(page, p);
  await page.evaluate(() => { window.fv.kit().cellAt = () => ({ col: NaN, row: 1 }); });
  await clickAt(page, p);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б21e: S і D кліком по вузлу (екран, рішення, Старт, стан), по ребру — нічого: ні наміру, ні вибору, ні вибору екрана", async () => {
  const page = await open({ width: 1440, height: 1400 });
  await tool21(page, "screen");
  for (const tool of ["screen", "decision"]) {
    await page.evaluate((x) => window.fe.setTool(x), tool);
    for (const ref of ["a", "d", "s", "e"]) { await clickAt(page, await centre(page, ref)); }
    await zoomTo(page, "b");
    await page.evaluate(() => { window.events.length = 0; });
    await clickAt(page, await centre(page, "b#s1"));
    await clickAt(page, await centre(page, "b"));
    assert.deepEqual(await intents(page), [], `${tool}: вузли`);
    assert.equal((await page.evaluate(() => window.events.filter((e) => e.type === "select").length)), 0, `${tool}: вузол не вибрано`);
    assert.equal(await page.locator(".fv-pick").count(), 0);
    await page.evaluate(() => window.fv.fit());
    await camSettled(page);
  }
  const ep = await page.evaluate(() => { const a = window.fv.kit().edgeAnchor(4), b = document.querySelector(".fv-stage").getBoundingClientRect(); return { x: b.left + a.x, y: b.top + a.y }; });   // лінія ребра b→x
  assert.equal(await page.evaluate((p) => window.fv.kit().edgeAt(document.elementFromPoint(p.x, p.y)) !== null, ep), true, "точка справді на ребрі");
  await clickAt(page, ep);
  assert.deepEqual(await intents(page), [], "ребро");
  assert.equal(await page.locator(".fv-pick").count(), 0);
  await page.close();
});

test("Б21e: A → протягування з вузла a на b → один add-edge (як з порта); тимчасова стрілка під час жесту; інструмент лишається", async () => {
  const page = await open();
  await tool21(page, "transition");
  const a = await centre(page, "a"), b = await centre(page, "b");
  await hold(page, a, { x: b.x - 20, y: b.y });
  assert.equal(await page.locator(".fv-tmp").count(), 1, "тимчасова стрілка");
  await visibleBox(page.locator(".fv-tmp"));
  assert.ok((await page.locator(".fv-tport").count()) === 4, "цільові точки на b");
  await page.mouse.up();
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from, i.to.node, i.to.state]), [["add-edge", { node: "a", state: null }, "b", null]]);
  assert.ok(["R", "L", "B", "T"].includes(got[0].fromSide) && ["R", "L", "B", "T"].includes(got[0].toSide));
  assert.equal(got[0].fromSide, "R", "вихід — стороною, що дивиться на ціль");
  assertShape(got[0]);
  await noTrace(page);
  assert.equal(await toolOf(page), "transition");
  await page.close();
});

test("Б21e: A → на Старт, на самого себе, з Фінішу — нічого; ні вибору, ні пересування вузла", async () => {
  const page = await open();
  await tool21(page, "transition");
  const a = await centre(page, "a"), s = await centre(page, "s"), e = await centre(page, "e");
  await drag(page, a, s);
  await drag(page, a, { x: a.x + 6, y: a.y + 6 });
  await drag(page, e, a);
  assert.deepEqual(await intents(page), [], "Старт і сам початок — заборонені, Фініш виходів не має");
  assert.deepEqual(await page.evaluate(() => window.events.filter((x) => x.type === "select" || x.type === "savePos")), [], "жест не вибирає й не тягне вузол");
  await noTrace(page);
  const after = await centre(page, "a");
  assert.deepEqual(after, a, "вузол стоїть");
  await page.close();
});

test("Б21e: A зі Старту на a працює (Старт виходить через R/B); A з рішення на екран — add-edge; A у порожнечу — той самий вибір екрана з from", async () => {
  const page = await open();
  await tool21(page, "transition");
  await drag(page, await centre(page, "s"), await centre(page, "b"));
  await drag(page, await centre(page, "d"), await centre(page, "a"));
  let got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from.node, i.to.node]), [["add-edge", "s", "b"], ["add-edge", "d", "a"]]);
  assert.ok(["R", "B"].includes(got[0].fromSide), "Старт виходить лише R чи B");
  await page.evaluate(() => { window.events.length = 0; });
  const a = await centre(page, "a"), p = await emptyPoint(page);
  await drag(page, a, p);
  await page.waitForSelector(".fv-pick");
  await page.locator(".fv-pick input").fill("Hom"); await page.keyboard.press("Enter");
  got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from?.node, i.pageId, Number.isInteger(i.cell?.col)]), [["add-screen", "a", "home", true]]);
  assertShape(got[0]);
  await page.close();
});

test("Б21e: A кліком без протягування по вузлу і в порожнечі — нічого; у порожнечі пан тла працює (камера їде)", async () => {
  const page = await open();
  await tool21(page, "transition");
  await clickAt(page, await centre(page, "a"));
  const p = await emptyPoint(page);
  await clickAt(page, p);
  assert.deepEqual(await intents(page), []);
  assert.equal(await page.locator(".fv-pick").count(), 0);
  const c0 = await cam(page);
  await drag(page, p, { x: p.x + 60, y: p.y + 40 });
  const c1 = await cam(page);
  assert.ok(Math.abs(c1.x - c0.x - 60) < 2 && Math.abs(c1.y - c0.y - 40) < 2, "пан тла лишився");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б21e: S і D: пан тла (протяг у порожнечі) не створює; рух більше 4 px — не клік", async () => {
  const page = await open();
  for (const tool of ["screen", "decision"]) {
    await tool21(page, tool);
    const p = await emptyPoint(page), c0 = await cam(page);
    await drag(page, p, { x: p.x + 40, y: p.y });
    const c1 = await cam(page);
    assert.ok(Math.abs(c1.x - c0.x - 40) < 2, `${tool}: камера поїхала`);
    assert.deepEqual(await intents(page), [], tool);
    assert.equal(await page.locator(".fv-pick").count(), 0);
    await page.evaluate(() => window.fv.fit()); await camSettled(page);
  }
  await page.close();
});

test("Б21e: клавіші V/S/D/A міняють інструмент; Esc і V повертають «Вибір»; подія tool — {tool} лише на справжню зміну", async () => {
  const page = await open();
  await tool21(page);
  assert.equal(await toolOf(page), "select");
  for (const [key, want] of [["s", "screen"], ["d", "decision"], ["a", "transition"], ["v", "select"], ["S", "screen"]]) {
    await page.keyboard.press(key);
    assert.equal(await toolOf(page), want, `клавіша ${key}`);
  }
  await page.keyboard.press("s");                                          // вже screen — подій більше нема
  await page.keyboard.press("Escape");
  assert.equal(await toolOf(page), "select", "Esc → Вибір");
  await page.keyboard.press("Escape");                                     // у «Вибір» Esc нічого не міняє
  assert.deepEqual((await toolEvents(page)).map((e) => e.tool), ["screen", "decision", "transition", "select", "screen", "select"]);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("Б21e: Esc при інструменті лише повертає «Вибір» (вибір вузла лишається); наступний Esc знімає вибір — драбинка", async () => {
  const page = await open();
  await tool21(page);
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await page.keyboard.press("d");
  await page.keyboard.press("Escape");
  assert.equal(await toolOf(page), "select");
  assert.deepEqual(await page.evaluate(() => window.fv.kit().selection()), { type: "node", id: "a" }, "перший Esc вибір не чіпає");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.fv.kit().selection()), null, "другий Esc знімає вибір");
  await page.close();
});

test("Б21e: курсор — клас fv-tool-<tool> на стадії (screen, decision, transition), для «Вибір» класу нема; crosshair обчислюється", async () => {
  const page = await open();
  await tool21(page);
  assert.deepEqual(await stageCls(page), []);
  for (const t of ["screen", "decision", "transition"]) {
    await page.evaluate((x) => window.fe.setTool(x), t);
    assert.deepEqual(await stageCls(page), [`fv-tool-${t}`]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".fv-stage")).cursor), "crosshair", t);
  }
  await page.evaluate(() => window.fe.setTool("select"));
  assert.deepEqual(await stageCls(page), []);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector(".fv-stage")).cursor), "crosshair");
  await page.close();
});

test("Б21e: .fv-dropcell під указівником для S і D над порожнечею, видима й слідує; над вузлом, для A і V — нема; після кліку S (вибір відкритий) — нема", async () => {
  const page = await open();
  await tool21(page);
  const p = await emptyPoint(page), a = await centre(page, "a");
  await page.mouse.move(p.x, p.y);
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "Вибір — без підсвітки");
  for (const tool of ["screen", "decision"]) {
    await page.evaluate((x) => window.fe.setTool(x), tool);
    await page.mouse.move(p.x + 3, p.y + 3);
    assert.equal(await page.locator(".fv-dropcell").count(), 1, `${tool}: клітинку підсвічено`);
    await visibleBox(page.locator(".fv-dropcell"));
    await page.mouse.move(a.x, a.y);
    assert.equal(await page.locator(".fv-dropcell").count(), 0, `${tool}: над вузлом нема`);
    await page.mouse.move(p.x, p.y);
  }
  await page.evaluate(() => window.fe.setTool("transition"));
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "Перехід — нема");
  await page.evaluate(() => window.fe.setTool("screen"));
  await page.mouse.move(p.x + 2, p.y + 2);
  await clickAt(page, p);
  await page.waitForSelector(".fv-pick");
  assert.equal(await page.locator(".fv-dropcell").count(), 0, "поки вибір екрана відкритий — підсвітки нема");
  await page.keyboard.press("Escape");
  await page.close();
});

test("Б21e: клавіші в полі вводу (чужому, у виборі екрана, у полі правки, contenteditable) інструмент не міняють", async () => {
  const page = await open();
  await tool21(page);
  await page.evaluate(() => {
    const i = document.createElement("input"); i.id = "alien"; document.body.append(i);
    const c = document.createElement("div"); c.id = "ce"; c.contentEditable = "true"; c.tabIndex = 0; document.body.append(c);
  });
  await page.locator("#alien").focus();
  for (const k of ["s", "d", "a", "v"]) await page.keyboard.press(k);
  assert.equal(await page.locator("#alien").inputValue(), "sdav", "текст вписався в поле");
  await page.locator("#ce").focus();
  for (const k of ["s", "d", "a"]) await page.keyboard.press(k);
  assert.equal(await toolOf(page), "select");
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => window.fe.setTool("screen"));
  await clickAt(page, await emptyPoint(page));
  await page.waitForSelector(".fv-pick input");
  for (const k of ["d", "a", "v"]) await page.keyboard.press(k);
  assert.equal(await page.locator(".fv-pick input").inputValue(), "dav", "у виборі екрана клавіші — для поля");
  assert.equal(await toolOf(page), "screen");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-pick").count(), 0, "Esc закрив лише вибір");
  assert.equal(await toolOf(page), "screen", "інструмент не зачеплено");
  await page.evaluate(() => window.fe.setTool("select"));
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await page.keyboard.press("F2");
  await page.locator(".fv-ied input").fill("");
  for (const k of ["s", "d", "a", "v"]) await page.keyboard.press(k);
  assert.equal(await page.locator(".fv-ied input").inputValue(), "sdav");
  assert.equal(await toolOf(page), "select", "у полі правки клавіші не міняють інструмент");
  await page.close();
});

test("Б21e: keysEnabled=false чи його нема, модифікатори (⌘/Ctrl/Alt/Shift), автоповтор — клавіші не діють; preventDefault лише коли діяли", async () => {
  const page = await open();
  await tool21(page);
  await page.evaluate(() => window.setDeps({ keysEnabled: () => false }));
  await page.keyboard.press("s");
  assert.equal(await toolOf(page), "select", "keysEnabled=false");
  await page.evaluate(() => window.setDeps({ keysEnabled: undefined }));
  await page.keyboard.press("s");
  assert.equal(await toolOf(page), "select", "keysEnabled відсутній");
  await page.evaluate(() => window.setDeps({ keysEnabled: () => true }));
  for (const mod of ["Meta", "Control", "Alt", "Shift"]) { await page.keyboard.down(mod); await page.keyboard.press("d"); await page.keyboard.up(mod); }
  assert.equal(await toolOf(page), "select", "з модифікаторами");
  const res = await page.evaluate(() => {
    const mk = (init) => { const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }); document.body.dispatchEvent(e); return e.defaultPrevented; };
    const rep = mk({ key: "s", code: "KeyS", repeat: true });
    const tool1 = window.fe.tool();
    const x = mk({ key: "x", code: "KeyX" });
    const ime = mk({ key: "s", code: "KeyS", isComposing: true });
    const ok = mk({ key: "a", code: "KeyA" });
    return { rep, tool1, x, ime, ok, tool2: window.fe.tool() };
  });
  assert.deepEqual(res, { rep: false, tool1: "select", x: false, ime: false, ok: true, tool2: "transition" });
  await page.close();
});

test("Б21e: під час протягування стрілки чи вузла клавіші V/S/D/A мовчать; Esc скасовує жест, інструмент лишається", async () => {
  const page = await open();
  await tool21(page, "transition");
  const a = await centre(page, "a"), b = await centre(page, "b");
  await hold(page, a, { x: b.x - 20, y: b.y });
  await page.keyboard.press("v"); await page.keyboard.press("s");
  assert.equal(await toolOf(page), "transition", "під рукою жест — клавіші мовчать");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-tmp").count(), 0, "Esc скасував жест");
  assert.equal(await toolOf(page), "transition", "перший Esc лише жест");
  await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  await page.keyboard.press("Escape");
  assert.equal(await toolOf(page), "select", "наступний Esc — Вибір");
  await tool21(page);
  const a2 = await centre(page, "a");
  await page.mouse.move(a2.x, a2.y); await page.mouse.down(); await page.mouse.move(a2.x + 30, a2.y + 30, { steps: 4 });
  await page.keyboard.press("s");
  assert.equal(await toolOf(page), "select", "поки вузол тягнуть — клавіші мовчать");
  await page.mouse.up();
  await page.close();
});

test("Б21e: readonly і edit:false — setTool не вмикає (false), клавіші не діють, клас курсора не ставиться; show() у readonly посеред інструмента повертає «Вибір»", async () => {
  const page = await open();
  for (const opts of [{ edit: true, readonly: true }, { edit: false }, {}]) {
    await tool21(page, null, opts);
    assert.equal(await page.evaluate(() => window.fe.setTool("screen")), false, JSON.stringify(opts));
    await page.keyboard.press("d");
    assert.equal(await toolOf(page), "select", JSON.stringify(opts));
    assert.deepEqual(await stageCls(page), []);
  }
  await tool21(page, "decision");
  await page.evaluate(() => window.show({ edit: true, readonly: true }));
  assert.equal(await toolOf(page), "select", "readonly посеред інструмента");
  assert.deepEqual(await stageCls(page), []);
  assert.deepEqual((await toolEvents(page)).map((e) => e.tool), ["decision", "select"]);
  await page.evaluate(() => window.show({ edit: true }));
  assert.equal(await toolOf(page), "select", "повернення edit інструмента не воскрешає");
  await tool21(page, "screen");
  await page.evaluate(() => window.show({ edit: false }));
  assert.equal(await toolOf(page), "select", "edit:false посеред інструмента");
  await page.close();
});

test("Б21e: fe.enable(false) повертає «Вибір», setTool з невідомим іменем — false і без змін; enable(true) інструмента не воскрешає", async () => {
  const page = await open();
  await tool21(page, "screen");
  assert.equal(await page.evaluate(() => window.fe.setTool("zzz")), false);
  assert.equal(await toolOf(page), "screen");
  assert.equal(await page.evaluate(() => window.fe.setTool(undefined)), false);
  await page.evaluate(() => window.fe.enable(false));
  assert.equal(await toolOf(page), "select");
  assert.equal(await page.evaluate(() => window.fe.setTool("decision")), false, "вимкнено");
  await page.evaluate(() => window.fe.enable(true));
  assert.equal(await toolOf(page), "select");
  assert.equal(await page.evaluate(() => window.fe.setTool("decision")), true);
  await page.close();
});

test("Б21e: зміна інструмента закриває вибір екрана, відкритий S; відписка від on('tool') працює; невідомі події — порожня відписка", async () => {
  const page = await open();
  await tool21(page, "screen");
  await clickAt(page, await emptyPoint(page));
  await page.waitForSelector(".fv-pick");
  await page.evaluate(() => window.fe.setTool("decision"));
  assert.equal(await page.locator(".fv-pick").count(), 0);
  const n = await page.evaluate(() => {
    const got = []; const off = window.fe.on("tool", (e) => got.push(e.tool));
    window.fe.setTool("transition"); off(); window.fe.setTool("select");
    return { got, other: typeof window.fe.on("select", () => {}) };
  });
  assert.deepEqual(n, { got: ["transition"], other: "function" });
  await page.close();
});

test("Б21e: destroy() знімає клас курсора, підсвітку й слухачі: після нього клавіші й кліки нічого", async () => {
  const page = await open();
  await tool21(page, "decision");
  const p = await emptyPoint(page);
  await page.mouse.move(p.x, p.y);
  await page.evaluate(() => window.fe.destroy());
  assert.deepEqual(await stageCls(page), []);
  assert.equal(await page.locator(".fv-dropcell").count(), 0);
  await clickAt(page, p); await page.keyboard.press("s");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

/* ── Т-Б21b: іменовані Старт/Фініш — перейменування на полотні ── */
test("Т-Б21b: подвійний клік по Старту/Фінішу → поле з поточною назвою; Enter → relabel {node, label}; F2 те саме", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.fit(); }); await page.waitForTimeout(700);
  await page.evaluate(() => { window.events.length = 0; });
  await page.locator('.fv-node[data-node="s"]').dblclick();
  await page.waitForSelector(".fv-ied input");
  assert.equal(await fieldIn(page).inputValue(), "Старт", "у полі — поточна назва");
  await fieldIn(page).fill("Вхід"); await fieldIn(page).press("Enter");
  await pick(page, { type: "node", id: "e" });
  await page.keyboard.press("F2");
  await page.waitForSelector(".fv-ied input");
  await fieldIn(page).fill("Готово"); await fieldIn(page).press("Enter");
  const got = await intents(page);
  for (const g of got) assertShape(g);
  assert.deepEqual(got, [
    { op: "relabel", flow: "f", target: { node: "s" }, field: "label", value: "Вхід" },
    { op: "relabel", flow: "f", target: { node: "e" }, field: "label", value: "Готово" }]);
  await page.close();
});

test("Т-Б21b: порожня назва Старту — скасування (наміру нема); Esc теж; кнопка «Назва» панелі відкриває те саме поле; Delete на Старті нічого", async () => {
  const page = await open();
  await page.evaluate(() => { window.show({ edit: true }); window.fv.fit(); }); await page.waitForTimeout(700);
  await page.evaluate(() => { window.events.length = 0; });
  await page.locator('.fv-node[data-node="s"]').dblclick();
  await page.waitForSelector(".fv-ied input");
  await fieldIn(page).fill(""); await fieldIn(page).press("Enter");
  assert.deepEqual(await intents(page), [], "порожня назва — без наміру");
  await pick(page, { type: "node", id: "s" });
  await page.keyboard.press("Delete"); await page.keyboard.press("Backspace");
  assert.deepEqual(await intents(page), [], "Старт не прибирається");
  await page.waitForSelector('.fv-act [data-act="name"]');
  await page.locator('.fv-act [data-act="name"]').click();
  await page.waitForSelector(".fv-ied input");
  await fieldIn(page).fill("Вхід"); await fieldIn(page).press("Enter");
  assert.deepEqual(await intents(page), [{ op: "relabel", flow: "f", target: { node: "s" }, field: "label", value: "Вхід" }]);
  await page.close();
});

/* ══ Ревʼю доріжки UI: клавіші лише з фокусом на полотні; бейдж не краде влучання ══ */
test("ревʼю: клавіші полотна (Backspace/Delete/F2, V/S/D/A) НЕ діють, поки фокус на картці бічної панелі; фокус на полотні чи ніде — діють", async () => {
  const page = await open();
  await tool21(page, null);
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "side"; d.tabIndex = 0; document.body.append(d); window.fv.select({ type: "node", id: "a" }); window.events.length = 0; });
  await page.locator("#side").focus();
  assert.equal(await page.evaluate(() => document.activeElement.id), "side");
  for (const k of ["Backspace", "Delete", "F2", "s", "d", "a"]) await page.keyboard.press(k);
  assert.deepEqual(await intents(page), [], "вузол не прибрано з-під фокусу в панелі");
  assert.equal(await page.locator(".fv-ied").count(), 0, "F2 не відкрив поле");
  assert.equal(await toolOf(page), "select", "інструмент не змінився");
  assert.deepEqual(await toolEvents(page), []);
  await page.evaluate(() => document.activeElement.blur());                  // фокус нікуди (body) — полотно
  await page.keyboard.press("s");
  assert.equal(await toolOf(page), "screen", "фокус ніде — клавіша працює");
  await page.keyboard.press("v");
  await page.keyboard.press("Backspace");
  assert.deepEqual((await intents(page)).map((i) => [i.op, i.node]), [["remove-node", "a"]], "Backspace на полотні прибирає вибране");
  await page.evaluate(() => { const h = document.createElement("button"); h.id = "inhost"; window.fv.kit().host.append(h); window.events.length = 0; });
  await page.locator("#inhost").focus();                                      // фокус усередині полотна — теж полотно
  await page.keyboard.press("d");
  assert.equal(await toolOf(page), "decision");
  await page.close();
});

/** Точка всередині І бейджа, І вузла (бейдж виступає за кут вузла: стоїть лише частково над ним). */
async function badgeOverNode(page, node) {
  return page.evaluate((n) => {
    const b = document.querySelector(`#flow-root .fv-obadge[data-node="${n}"]`).getBoundingClientRect();
    const r = window.fv.kit().rectOf(n), k = window.fv.kit(), st = k.stage.getBoundingClientRect();
    const a = k.toScreen(r.x, r.y), z = k.toScreen(r.x + r.w, r.y + r.h);
    const x0 = Math.max(b.left, st.left + a.x), x1 = Math.min(b.right, st.left + z.x), y0 = Math.max(b.top, st.top + a.y), y1 = Math.min(b.bottom, st.top + z.y);
    return x1 - x0 > 4 && y1 - y0 > 4 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : null;
  }, node);
}

test("ревʼю: стрілку, відпущену над бейджем вузла, прикріплено до самого вузла — вибір екрана не відкривається", async () => {
  const page = await open();
  await edit11(page);
  await page.evaluate(() => window.badges.update({ byNode: { "f:b": { n: 2, awaiting: true } }, open: true }));
  await page.waitForSelector("#flow-root .fv-obadge");
  const over = await badgeOverNode(page, "b");
  assert.ok(over, "бейдж перекриває кут вузла b");
  assert.equal(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y).closest(".fv-obadge"), over), true, "у цій точці зверху справді бейдж");
  await page.evaluate(() => { window.events.length = 0; });
  const from = await portAt(page, "a", "R");
  await hold(page, from, over);
  await page.mouse.up();
  const got = await intents(page);
  assert.deepEqual(got.map((i) => [i.op, i.from.node, i.to.node]), [["add-edge", "a", "b"]], "ребро a→b, а не add-screen");
  assert.equal(await page.locator(".fv-pick").count(), 0, "вибору екрана нема");
  await page.close();
});

test("ревʼю: інструмент S, клік по бейджу вузла — ні вибору екрана, ні наміру; onScope бейджа спрацьовує один раз", async () => {
  const page = await open();
  await tool21(page, "screen");
  await page.evaluate(() => window.badges.update({ byNode: { "f:b": { n: 2, awaiting: true } }, open: true }));
  await page.waitForSelector("#flow-root .fv-obadge");
  const over = await badgeOverNode(page, "b");
  assert.ok(over);
  await page.evaluate(() => { window.events.length = 0; });
  await clickAt(page, over);
  assert.equal(await page.locator(".fv-pick").count(), 0, "вибору екрана нема");
  assert.deepEqual(await intents(page), []);
  assert.equal((await page.evaluate(() => window.events.filter((e) => e.type === "scope"))).length, 1, "клік по бейджу відкрив його скоуп");
  const out = await page.evaluate(() => {                                 // верхній лівий куток бейджа — ПОЗА вузлом, над порожнечею полотна
    const b = document.querySelector("#flow-root .fv-obadge").getBoundingClientRect(), k = window.fv.kit(), r = k.rectOf("b"), st = k.stage.getBoundingClientRect(), a = k.toScreen(r.x, r.y);
    const p = { x: b.left + 3, y: b.top + 3 };
    return { p, outside: p.x < st.left + a.x || p.y < st.top + a.y, onBadge: !!document.elementFromPoint(p.x, p.y)?.closest(".fv-obadge") };
  });
  assert.equal(out.outside && out.onBadge, true, "точка на бейджі й поза вузлом");
  await clickAt(page, out.p);
  assert.equal(await page.locator(".fv-pick").count(), 0, "над порожнечею під бейджем вибір екрана теж не відкривається");
  assert.deepEqual(await intents(page), []);
  assert.equal((await page.evaluate(() => window.events.filter((e) => e.type === "scope"))).length, 2);
  await page.close();
});
