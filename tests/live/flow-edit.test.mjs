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
