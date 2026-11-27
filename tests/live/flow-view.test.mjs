import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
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

async function open(viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => window.show({}));
  return page;
}
const cam = (page) => page.evaluate(() => window.fv.camera());

test("⌘+колесо: світова точка під курсором лишається на місці (±1 px)", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const at = { x: 400, y: 300 };                                   // відносно root
  const before = await cam(page);
  const world = { x: (at.x - before.x) / before.s, y: (at.y - before.y) / before.s };
  await page.mouse.move(box.x + at.x, box.y + at.y);
  await page.keyboard.down("Meta");
  await page.mouse.wheel(0, -400);
  await page.keyboard.up("Meta");
  await page.waitForFunction((s) => window.fv.camera().s !== s, before.s);
  const after = await cam(page);
  assert.notEqual(after.s, before.s);
  assert.ok(Math.abs(world.x * after.s + after.x - at.x) <= 1 && Math.abs(world.y * after.s + after.y - at.y) <= 1,
    "точка під курсором зсунулась — у zoomAt забули компенсацію зсуву");
  await page.close();
});

test("колесо без модифікатора — пан: зсув є, масштаб той самий", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.wheel(0, 200);
  await page.waitForFunction((y) => window.fv.camera().y !== y, before.y);
  const after = await cam(page);
  assert.equal(after.s, before.s);
  await page.close();
});

test("Shift + колесо — пан по горизонталі", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 200);
  await page.keyboard.up("Shift");
  await page.waitForFunction((x) => window.fv.camera().x !== x, before.x);
  const after = await cam(page);
  assert.equal(after.s, before.s);
  assert.equal(after.y, before.y, "по вертикалі не їде");
  await page.close();
});

test("перетягування тла — пан; дрібний рух (<4 px) — клік, не пан", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 702, box.y + 801);
  await page.mouse.up();
  assert.deepEqual(await cam(page), before, "2 px — це ще клік");
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 760, box.y + 840, { steps: 4 });
  await page.mouse.up();
  const after = await cam(page);
  assert.equal(after.s, before.s);
  assert.ok(Math.abs(after.x - before.x - 60) <= 1 && Math.abs(after.y - before.y - 40) <= 1, `пан на (60, 40), а вийшло (${after.x - before.x}, ${after.y - before.y})`);
  await page.close();
});

test("show() у root без розмірів не кидає; каркас у DOM; перший розмір вписує камеру", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await page.evaluate(() => window.show({}));
  assert.equal(await page.locator("#flow-root .fv-stage .fv-world").count(), 1);
  assert.deepEqual(errors, []);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => window.fv.camera().W > 0);
  const c = await cam(page);
  assert.ok(c.s > 0.03 && c.s <= 1, "після першого розміру камера вписана, а не лишилась нульовою");
  assert.deepEqual(errors, []);
  await page.close();
});

test("той самий scope між show() зберігає камеру; інший — вписує; fit() вписує завжди", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 400, box.y + 300);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -500); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const zoomed = await cam(page);
  await page.evaluate(() => window.show({}));                         // той самий scope «it1|f|1280»
  assert.deepEqual(await cam(page), zoomed, "render() оболонки не має відбирати зум");
  await page.evaluate(() => window.show({ scope: "it1|f|375" }));     // інший scope
  assert.notDeepEqual(await cam(page), zoomed, "інший scope — камера вписана наново");
  await page.evaluate(() => window.show({}));
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -500); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const z2 = await cam(page);
  await page.evaluate(() => window.fv.fit());
  assert.notDeepEqual(await cam(page), z2, "fit() вписує завжди");
  await page.close();
});

test("root змінив розмір — ResizeObserver перекликає apply(): камера знає новий розмір", async () => {
  const page = await open();
  await page.evaluate(() => { document.querySelector("#flow-root").style.width = "700px"; });
  await page.waitForFunction(() => window.fv.camera().W === 700);   // без ResizeObserver W лишається 1440
  await page.close();
});

test("destroy() знімає слухачі: після нього колесо нічого не міняє", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.evaluate(() => window.fv.destroy());
  const before = await cam(page).catch(() => null);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(100);
  assert.deepEqual(await cam(page).catch(() => null), before);
  await page.close();
});

/* Флоу з кількома рядами: у схемі й у кадрах ряди стоять на різній висоті (`GY_SM` ≠ `GY_SC`), тож перехід морфу зсуває вузли. */
const MULTI = `(() => {
  const nodes = [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 1, row: 1 } },
    { id: "c", page: "home", pos: { col: 2, row: 2 } }];
  for (let i = 0; i < 9; i++) nodes.push({ id: "d" + i, kind: "decision", pos: { col: i % 3, row: Math.floor(i / 3) } });
  return { version: 3, flows: [{ id: "f", nodes, edges: [] }] };
})()`;
const showMulti = (page, scope = "m|f|1280") =>
  page.evaluate(([raw, sc]) => window.show({ parsed: window.mkParsed(eval(raw)), scope: sc }), [MULTI, scope]);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} проти ${b}`);

test("кінець польоту без компенсації якоря: zoom-in → fit() = свіжий fit нового scope (±0.5 px)", async () => {
  const page = await open();
  await showMulti(page);
  const fresh = await cam(page);
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 720, box.y + 450);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -900); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  assert.ok((await cam(page)).s > fresh.s, "наблизились");
  await page.evaluate(() => window.fv.fit());
  const back = await cam(page);
  for (const k of ["x", "y", "s"]) near(back[k], fresh[k], 0.5, `fit() промахнувся по ${k}`);
  await page.close();
});

test("show() із тим самим scope не рве політ камери; вибір переживає show()", async () => {
  const page = await open();
  await showMulti(page);
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 720, box.y + 450);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -900); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const zoomed = await cam(page);
  await page.evaluate(() => window.fv.select({ type: "node", id: "a" }));
  await page.locator(".fv-zoom-pct").click();                       // політ до вписаного вигляду
  await page.waitForTimeout(150);
  await showMulti(page);                                            // render() оболонки посеред польоту, той самий scope
  assert.equal(await page.locator('.fv-node[data-node="a"].sel').count(), 1, "вибір пережив show()");
  await page.waitForTimeout(900);
  const end = await cam(page);
  assert.ok(end.s < zoomed.s / 2, `політ дійшов до кінця, а не завмер (s=${end.s})`);
  await showMulti(page, "m2|f|1280");                               // вписуємо наново — політ мусив лягти саме сюди
  const target = await cam(page);
  for (const k of ["x", "y", "s"]) near(end[k], target[k], 1, `ціль польоту, ${k}`);
  await page.close();
});

test("морф за один зум: якір (вузол під курсором) лишається там, де був би при чистому зумі (±1 px)", async () => {
  const page = await open();
  await showMulti(page);
  const rect = () => page.evaluate(() => {
    const r = document.querySelector('.fv-node[data-node="c"]').getBoundingClientRect(), b = document.querySelector("#flow-root").getBoundingClientRect();
    return { x: r.x - b.x, y: r.y - b.y, cx: r.x - b.x + r.width / 2, cy: r.y - b.y + r.height / 2 };
  });
  const c0 = await cam(page), r0 = await rect();
  assert.ok(await page.evaluate(() => document.querySelector(".fv-stage").classList.contains("schema")), "старт — схема");
  const box = await page.locator("#flow-root").boundingBox();
  /* Курсор — ЦІЛИЙ піксель: `clientX` події цілий, а зум ×9 множить піврозбіжність у кілька px. */
  const cx = Math.round(r0.cx), cy = Math.round(r0.cy);
  await page.mouse.move(box.x + cx, box.y + cy);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -900); await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  const c1 = await cam(page), r1 = await rect(), k = c1.s / c0.s;
  assert.ok(!(await page.evaluate(() => document.querySelector(".fv-stage").classList.contains("schema"))), "прийшли в кадри");
  near(r1.x, cx + (r0.x - cx) * k, 1, "x якоря");
  near(r1.y, cy + (r0.y - cy) * k, 1, "y якоря");
  await page.close();
});

test("після destroy() перетягування root камеру не рухає", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.evaluate(() => window.fv.destroy());
  const before = await cam(page);
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 780, box.y + 860, { steps: 4 });
  await page.mouse.up();
  assert.deepEqual(await cam(page), before);
  await page.close();
});

test("перетягування на 10 px зсуває рівно на 10 px (поріг не їсть початок руху)", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  const before = await cam(page);
  await page.mouse.move(box.x + 700, box.y + 800);
  await page.mouse.down();
  await page.mouse.move(box.x + 710, box.y + 800, { steps: 5 });
  await page.mouse.up();
  const after = await cam(page);
  near(after.x - before.x, 10, 0.01, "зсув по x");
  assert.equal(after.y, before.y);
  await page.close();
});

test("колесо: preventDefault викликано (перевірка з document), у т.ч. ⌘+колесо", async () => {
  const page = await open();
  await page.evaluate(() => { window.__dp = []; document.addEventListener("wheel", (e) => window.__dp.push(e.defaultPrevented)); });
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.wheel(0, 100);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -100); await page.keyboard.up("Meta");
  await page.waitForFunction(() => window.__dp.length >= 2);
  assert.deepEqual(await page.evaluate(() => window.__dp), [true, true]);
  await page.close();
});

test("ctrl + колесо (щипок) масштабує з фактором 0.012, ⌘ + колесо — 0.005", async () => {
  const page = await open();
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 300, box.y + 300);
  const s0 = (await cam(page)).s;
  await page.keyboard.down("Control"); await page.mouse.wheel(0, -50); await page.keyboard.up("Control");
  await page.waitForFunction((s) => window.fv.camera().s !== s, s0);
  const s1 = (await cam(page)).s;
  near(s1 / s0, Math.exp(50 * 0.012), 0.01, "ctrl: відношення масштабів");
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -50); await page.keyboard.up("Meta");
  await page.waitForFunction((s) => window.fv.camera().s !== s, s1);
  near((await cam(page)).s / s1, Math.exp(50 * 0.005), 0.01, "⌘: відношення масштабів");
  await page.close();
});

/* ── Step 0 (T8b): прогалини, через які виживали мутації T8a ── */

test("show() іншого scope скидає вибір, ховер і пульс: той самий id на іншому флоу не воскресає", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.select({ type: "node", id: "a" }); window.fv.hover("a"); window.fv.focus("a", { pulse: true }); });
  assert.equal(await page.locator('.fv-node[data-node="a"].sel.hov.pulse').count(), 1, "стартова умова");
  await page.evaluate(() => window.show({ scope: "it1|f|375" }));
  assert.equal(await page.locator(".fv-node.sel, .fv-node.hov, .fv-node.pulse").count(), 0, "на іншому scope нічого не підсвічено");
  await page.evaluate(() => window.show({ scope: "it1|f|1280" }));     // і назад — теж не воскресає
  assert.equal(await page.locator(".fv-node.sel, .fv-node.hov, .fv-node.pulse").count(), 0);
  await page.close();
});

test("після destroy() публічні методи нічого не армують і не кидають", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.__armed = 0;
    for (const k of ["setTimeout", "requestAnimationFrame"]) {
      const orig = window[k].bind(window);
      window[k] = (...a) => { window.__armed++; return orig(...a); };
    }
    window.fv.destroy();
  });
  const err = await page.evaluate(() => {
    try {
      window.fv.focus("a", { pulse: true }); window.fv.select({ type: "node", id: "a" }); window.fv.hover("a");
      window.fv.setOptions({ x: 1 }); window.fv.fit(); window.show({});
      return null;
    } catch (e) { return String(e); }
  });
  assert.equal(err, null);
  assert.equal(await page.evaluate(() => window.__armed), 0, "після destroy заведено таймер чи політ");
  await page.close();
});

test("ptr.target — елемент під указівником у мить натискання", async () => {
  const page = await open();
  const r = await page.locator('.fv-node[data-node="a"]').boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  const same = await page.evaluate(([x, y]) => document.elementFromPoint(x, y) === window.fv.pointerTarget(),
    [r.x + r.width / 2, r.y + r.height / 2]);
  await page.mouse.up();
  assert.ok(same, "pointerTarget не збігається з елементом під курсором");
  assert.equal(await page.evaluate(() => window.fv.pointerTarget()), null, "після відпускання — порожньо");
  await page.close();
});

test("мову змінено через setDeps — show() оновлює підказку кнопки «вписати»", async () => {
  const page = await open();
  assert.equal(await page.locator(".fv-zoom-pct").getAttribute("title"), "Показати весь флоу");
  await page.evaluate(() => { const t0 = window.fv && null; window.setDeps({ t: (k, ...a) => (k === "fvFit" ? "FIT-XYZ" : k) }); window.show({}); });
  assert.equal(await page.locator(".fv-zoom-pct").getAttribute("title"), "FIT-XYZ");
  await page.close();
});

test("пульс, запущений до show() того самого scope, лишається одразу після нього", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.focus("a", { pulse: true }));
  await page.evaluate(() => window.show({}));
  assert.equal(await page.locator('.fv-node[data-node="a"].pulse').count(), 1);
  await page.close();
});

test("⌘/ctrl + колесо над .fv-legend — preventDefault (інакше масштабується сторінка); без модифікатора — ні", async () => {
  const page = await open();
  await page.evaluate(() => {
    const lg = document.querySelector(".fv-legend");
    lg.style.display = "block"; lg.textContent = "legend";           // порожня легенда прихована — подія до неї не дійде
    window.__dp = [];
    document.addEventListener("wheel", (e) => window.__dp.push(e.defaultPrevented));
  });
  const r = await page.locator(".fv-legend").boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.wheel(0, 50);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -50); await page.keyboard.up("Meta");
  await page.waitForFunction(() => window.__dp.length >= 2);
  assert.deepEqual(await page.evaluate(() => window.__dp), [false, true]);
  await page.close();
});

test("destroy() знімає ВСІ слухачі root, зокрема обидва вказівникові", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    window.__ls = new Map();
    const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
    const mine = (el) => el instanceof Element && el.id === "flow-root";
    EventTarget.prototype.addEventListener = function (t, f, o) {
      if (mine(this)) { const k = t + (o && (o === true || o.capture) ? "c" : ""); (window.__ls.get(k) ?? window.__ls.set(k, new Set()).get(k)).add(f); }
      return add.call(this, t, f, o);
    };
    EventTarget.prototype.removeEventListener = function (t, f, o) {
      if (mine(this)) window.__ls.get(t + (o && (o === true || o.capture) ? "c" : ""))?.delete(f);
      return rem.call(this, t, f, o);
    };
  });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  const live = () => page.evaluate(() => [...window.__ls].filter(([, v]) => v.size).map(([k]) => k).sort());
  const before = await live();
  for (const k of ["wheel", "pointerdown", "pointermove", "pointerup", "pointercancel"]) assert.ok(before.includes(k), `слухач ${k} мусить бути`);
  await page.evaluate(() => window.fv.destroy());
  assert.deepEqual(await live(), [], "після destroy лишились слухачі root");
  await page.close();
});

/* ── T8b: вузли, семантичний зум, кадри без знімка ── */

const PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const EVIL = '<img src=x onerror="window.__xss=1">Порожньо & <b>жирно</b>';
/* Ланцюг із n екранів: одна сторінка, різні стани — ключі кадрів різні, дублів немає. */
const CHAIN = `((n, firstStates, labels) => ({ version: 3, flows: [{ id: "f",
  nodes: Array.from({ length: n }, (_, i) => ({ id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: i, row: 0 },
    ...(labels ? { label: labels[i % labels.length] } : {}),
    ...(i === 0 && firstStates ? { states: [{ id: "s1", page: "signup-taken" }, { id: "s2", page: "home" }] } : {}) })),
  edges: Array.from({ length: n - 1 }, (_, i) => ({ from: "n" + i, to: "n" + (i + 1) })) }] }))`;
const SMALL = { version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "signup" }], edges: [{ from: "a", to: "b" }] }] };
const withShots = (page) => page.evaluate((px) => window.setDeps({ shotSrc: () => px }), PX);
const showChain = (page, n, width, scope, firstStates = false, labels = null) =>
  page.evaluate(([c, n, w, sc, fs, lb]) => window.show({ parsed: window.mkParsed(eval(c)(n, fs, lb)), width: w, scope: sc }), [CHAIN, n, width, scope, firstStates, labels]);
const LONG = ["Автентифікація", "Підтвердження", "Перенаправлення користувача", "Авторизаційний"];
const stageHas = (page, cls) => page.evaluate((c) => document.querySelector(".fv-stage").classList.contains(c), cls);

test("T8b: по вузлу на кожен верхній вузол флоу; стан екрана вкладений у свій екран, а не окремий вузол", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate(() => window.show({}));
  assert.equal(await page.locator("#flow-root .fv-node").count(), 6, "s, a, b, d, x, e");
  assert.equal(await page.locator('#flow-root .fv-node[data-node="b#s1"]').count(), 0, "стан не є вузлом");
  assert.equal(await page.locator('#flow-root .fv-node[data-node="b"] .fv-sts .fv-state[data-ref="b#s1"]').count(), 1);
  assert.equal(await page.locator('#flow-root .fv-node[data-node="b"] .fv-state[data-ref="b#s1"] img.fv-img').count(), 1, "кадр стану");
  for (const [id, cls] of [["s", "fv-start"], ["a", "fv-screen"], ["d", "fv-decision"], ["x", "fv-sub"], ["e", "fv-end"]])
    assert.equal(await page.locator(`.fv-node.${cls}[data-node="${id}"]`).count(), 1, `${id} — ${cls}`);
  await page.evaluate(() => { window.setDeps({ flowTitle: (id) => (id === "g" ? "Підтвердження" : id) }); window.show({}); });
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-t').textContent(), "Підтвердження", "назва вкладеного флоу — з flowTitle");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-k').textContent(), "Флоу");
  await page.close();
});

test("T8b: малий флоу на 1440×900 — кадри (t=1, <img> видно); десяток екранів шириною 375 — схема (<img> прихований, .fv-sc видно)", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }), SMALL);
  assert.equal(await stageHas(page, "schema"), false);
  assert.ok(await page.locator('.fv-node[data-node="a"] img.fv-img').isVisible(), "кадр видно");
  assert.ok(!(await page.locator('.fv-node[data-node="a"] .fv-sc').isVisible()), "картку схеми приховано");
  await showChain(page, 10, 375, "c10|f|375");
  assert.equal(await stageHas(page, "schema"), true);
  assert.ok(!(await page.locator('.fv-node[data-node="n0"] img.fv-img').isVisible()), "<img> схеми прихований");
  assert.ok(await page.locator('.fv-node[data-node="n0"] .fv-sc').isVisible(), "картка схеми видна");
  await page.close();
});

test("T8b: найдальший зум — клас micro; назви карток не розірвані посеред слова; «+N стани» ховається на micro", async () => {
  const page = await open();
  await withShots(page);
  /* 6 екранів на 375: схема, але не micro — лічильник станів видно */
  await showChain(page, 6, 375, "c6|f|375", true);
  assert.equal(await stageHas(page, "schema"), true);
  assert.equal(await stageHas(page, "micro"), false, "W·s ≥ 90 — ще не micro");
  assert.equal((await page.locator('.fv-node[data-node="n0"] .fv-sc-n').textContent()), "+2 стани");
  assert.ok(await page.locator('.fv-node[data-node="n0"] .fv-sc-n').isVisible());
  assert.equal(await page.locator('.fv-node[data-node="n3"] .fv-sc-s').textContent(), "q=3", "URL-стан екрана на картці схеми");
  assert.ok(await page.locator('.fv-node[data-node="n3"] .fv-sc-s').isVisible());
  for (const [n, w] of [[10, 375], [20, 375], [12, 1280]]) {
    await showChain(page, n, w, `c${n}|f|${w}`, true);
    const c = await cam(page);
    assert.ok(w * c.s < 90, `стартова умова: W·s=${w * c.s}`);
    assert.equal(await stageHas(page, "micro"), true, `micro на ${w}`);
    assert.ok(!(await page.locator('.fv-node[data-node="n0"] .fv-sc-n').isVisible()), "на micro лічильник станів прихований");
    const broken = await page.evaluate(() => [...document.querySelectorAll(".fv-sc-t")].filter((e) => e.scrollWidth > e.clientWidth).length);
    assert.equal(broken, 0, `назви не лізуть за картку (${w})`);
  }
  await page.close();
});

test("T8b: shotSrc === null — .fv-noshot із текстом і причиною замість <img>; stale — бейдж на підписі", async () => {
  const page = await open();
  await page.evaluate((px) => window.setDeps({
    shotSrc: (k) => (k === "signup" ? null : px),
    shotInfo: (k) => (k === "signup" ? { problem: "timeout 30s" } : k === "welcome" ? { stale: true } : null),
  }), PX);
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }), SMALL);
  const b = page.locator('.fv-node[data-node="b"]');
  assert.equal(await b.locator("img.fv-img").count(), 0, "кадру немає — і <img> немає");
  assert.equal(await b.locator(".fv-noshot").count(), 1);
  const txt = await b.locator(".fv-noshot").textContent();
  assert.ok(txt.includes("кадру цієї ширини ще немає") && txt.includes("timeout 30s"), txt);
  const a = page.locator('.fv-node[data-node="a"]');
  assert.equal(await a.locator(".fv-noshot").count(), 0);
  assert.equal(await a.locator(".fv-head .fv-bdg").textContent(), "застаріло");
  assert.equal(await b.locator(".fv-head .fv-bdg").count(), 0, "бейдж лише там, де stale");
  /* кадр зʼявився — noshot зникає, <img> стає; stale минув — бейдж зникає (елемент той самий) */
  await page.evaluate(([px, raw]) => { window.setDeps({ shotSrc: () => px, shotInfo: () => null }); window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }); }, [PX, SMALL]);
  assert.equal(await b.locator(".fv-noshot").count(), 0);
  assert.equal(await b.locator("img.fv-img").count(), 1);
  assert.equal(await a.locator(".fv-bdg").count(), 0);
  await page.close();
});

test("T8b: show() перевикористовує елементи вузлів і <img> (без мигання); deps читаються в момент виклику", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate(() => window.show({}));
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".fv-node")) el.__keep = el.dataset.node;
    for (const el of document.querySelectorAll(".fv-node img")) el.__keep = "img";
    window.__srcMuts = 0;
    new MutationObserver((r) => { window.__srcMuts += r.length; }).observe(document.querySelector("#flow-root"), { subtree: true, attributes: true, attributeFilter: ["src"] });
  });
  await page.evaluate(() => window.show({}));
  await page.waitForTimeout(50);
  const kept = await page.evaluate(() => [...document.querySelectorAll(".fv-node")].filter((e) => e.__keep === e.dataset.node).length);
  assert.equal(kept, 6, "усі вузли ті самі елементи");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".fv-node img")].every((e) => e.__keep === "img")), true, "<img> ті самі");
  assert.equal(await page.evaluate(() => window.__srcMuts), 0, "src не переписано тим самим значенням");
  /* інший URL у deps → той самий <img>, новий src */
  await page.evaluate(() => { window.setDeps({ shotSrc: () => "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" }); window.show({}); });
  assert.equal(await page.evaluate(() => document.querySelector('.fv-node[data-node="a"] img').__keep), "img");
  assert.ok((await page.locator('.fv-node[data-node="a"] img').getAttribute("src")).startsWith("data:image/svg"));
  /* вузол зник із флоу — елемент прибрано; зʼявився — створено */
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw) }), SMALL);
  assert.equal(await page.locator(".fv-node").count(), 2);
  assert.equal(await page.evaluate(() => document.querySelector('.fv-node[data-node="a"]').__keep), "a", "спільний вузол пережив");
  await page.close();
});

test("T8b: текст — текстом: підпис вузла, назва sub, підпис стану й мітка рішення з розміткою не виконуються", async () => {
  const page = await open();
  await page.evaluate(([px, evil]) => window.setDeps({ shotSrc: (k) => (k === "home" ? null : px), shotInfo: (k) => (k === "home" ? { problem: evil } : null) }), [PX, EVIL]);
  await page.evaluate((evil) => window.show({ parsed: window.mkParsed(window.evilRaw(evil)) }), EVIL);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__xss), undefined, "onerror виконався — рядок пішов у innerHTML");
  assert.equal(await page.locator("#flow-root .fv-head img, #flow-root .fv-head b").count(), 0);
  assert.equal(await page.locator("#flow-root .fv-sc b, #flow-root .fv-sub b, #flow-root .fv-sts b").count(), 0);
  assert.ok((await page.locator('#flow-root .fv-node[data-node="a"] > .fv-head').textContent()).includes(EVIL), "рядок лишився дослівно");
  assert.ok((await page.locator('#flow-root .fv-state[data-ref="a#s1"] .fv-head').textContent()).includes(EVIL), "підпис стану");
  assert.ok((await page.locator('#flow-root .fv-node[data-node="x"]').textContent()).includes(EVIL), "назва sub");
  assert.equal(await page.locator('#flow-root .fv-node[data-node="b"] .fv-ns-p').textContent(), EVIL, "причина збою зйомки — текстом");
  assert.equal(await page.locator('#flow-root .fv-node[data-node="b"] .fv-ns-p b, #flow-root .fv-node[data-node="b"] .fv-ns-p img').count(), 0);
  for (const id of ["d", "t"]) {
    assert.equal(await page.locator(`#flow-root .fv-node[data-node="${id}"] b, #flow-root .fv-node[data-node="${id}"] img`).count(), 0, `${id}: розмітка не виконана`);
    assert.ok((await page.locator(`#flow-root .fv-node[data-node="${id}"]`).textContent()).includes(EVIL), `${id}: рядок дослівно`);
  }
  await page.close();
});

/* ── T8b, правки ревʼю ── */

test("T8b: підпис над кадром прозорий у схемі й непрозорий у кадрах (інакше назва двічі); у середині переходу — обидва шари проявлені", async () => {
  const page = await open();
  await withShots(page);
  await showChain(page, 10, 375, "c10|f|375");
  const op = (sel) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).opacity);
  assert.equal(await op('.fv-node[data-node="n0"] > .fv-head'), "0", "схема: підпис прихований");
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }), SMALL);
  assert.equal(await op('.fv-node[data-node="a"] > .fv-head'), "1", "кадри: підпис видно");
  /* підпис лишається ціллю указівника в кадрах (за нього тягатимуть вузол) */
  const r = await page.locator('.fv-node[data-node="a"] > .fv-head').boundingBox();
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".fv-head")?.parentElement?.dataset.node, [r.x + 4, r.y + r.height / 2]), "a");
  /* зум крізь смугу переходу: 0 < t < 1 */
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "sm2|f|1280" }), SMALL);
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 700, box.y + 450);
  const tNow = () => page.evaluate(() => Number(getComputedStyle(document.querySelector(".fv-world")).getPropertyValue("--t")));
  const wheel = async (dy) => { await page.keyboard.down("Meta"); await page.mouse.wheel(0, dy); await page.keyboard.up("Meta"); await page.waitForTimeout(20); };
  /* спершу далеко (t<0.5, схема переважає), потім ближче (t>0.5): жодне крайнє положення не мусить «залипати» */
  let t = await tNow();
  for (let i = 0; i < 80 && !(t > 0.1 && t < 0.4); i++) { await wheel(t >= 0.4 ? 6 : -6); t = await tNow(); }
  assert.ok(t > 0.1 && t < 0.4, `потрапили в нижню частину переходу (t=${t})`);
  for (const [lo, hi] of [[0.1, 0.4], [0.6, 0.9]]) {
    for (let i = 0; i < 80 && !(t > lo && t < hi); i++) { await wheel(t <= lo ? -6 : 6); t = await tNow(); }
    assert.ok(t > lo && t < hi, `t=${t} у (${lo}, ${hi})`);
    assert.equal(await stageHas(page, "at-schema"), false, `at-schema при t=${t}`);
    assert.equal(await stageHas(page, "at-frames"), false, `at-frames при t=${t}`);
    assert.ok(await page.locator('.fv-node[data-node="a"] img.fv-img').isVisible(), "<img> проявляється вже в переході");
    assert.ok(await page.locator('.fv-node[data-node="a"] .fv-sc').isVisible(), "картка схеми ще є");
  }
  await page.close();
});

test("T8b: порожня частина коробки вузла пропускає указівник на полотно (схема: під карткою; ромб: кути)", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate(() => window.show({}));
  assert.equal(await stageHas(page, "at-schema"), true, "стартова умова: схема");
  const r = await page.locator('.fv-node[data-node="b"] > .fv-frame').boundingBox();
  const hit = (x, y) => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return { node: !!e?.closest(".fv-node"), cls: e?.className?.baseVal ?? e?.className }; }, [x, y]);
  assert.equal((await hit(r.x + r.width / 2, r.y + r.height / 2)).node, true, "лице вузла — ціль");
  const below = await hit(r.x + r.width / 2, r.y + r.height + 20);
  assert.equal(below.node, false, `під карткою мертва зона: ${below.cls}`);
  /* тягання з порожнього місця під карткою — це пан полотна, а не вузла */
  const c0 = await cam(page);
  await page.mouse.move(r.x + r.width / 2, r.y + r.height + 20);
  await page.mouse.down();
  assert.equal(await page.evaluate(() => window.fv.pointerTarget()?.closest(".fv-node") ?? null), null);
  await page.mouse.move(r.x + r.width / 2 + 50, r.y + r.height + 20, { steps: 3 });
  await page.mouse.up();
  assert.ok((await cam(page)).x - c0.x > 40, "полотно поїхало");
  /* ромб: куток коробки поза фігурою — наскрізь */
  const d = await page.locator('.fv-node[data-node="d"]').boundingBox();
  assert.equal((await hit(d.x + 2, d.y + 2)).node, false, "куток коробки ромба — наскрізь");
  await page.close();
});

test("T8b: довгі назви на картках схеми влізають цілими (без переносу посеред слова) на 375 і 1280", async () => {
  const page = await open();
  for (const [n, w] of [[10, 375], [20, 375], [12, 1280]]) {
    await showChain(page, n, w, `l${n}|f|${w}`, false, LONG);
    assert.equal(await stageHas(page, "schema"), true);
    /* `anywhere` — лише запас; перевіряємо, що без нього кегль уже влазить */
    const bad = await page.evaluate(() => [...document.querySelectorAll(".fv-sc-t")].filter((e) => {
      e.style.overflowWrap = "normal"; return e.scrollWidth > e.clientWidth; }).map((e) => e.textContent));
    assert.deepEqual(bad, [], `слова не влізли цілими (${w}, n=${n})`);
  }
  await page.close();
});

test("T8b: кадр, що не завантажився (404), — одноразово .fv-noshot, без значка биття; новий URL пробується знову", async () => {
  const page = await open();
  await page.evaluate((raw) => { window.setDeps({ shotSrc: () => "/tests/live/fixtures/no-such-shot.png" }); window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }); }, SMALL);
  await page.waitForSelector('.fv-node[data-node="a"] .fv-noshot');
  assert.equal(await page.locator('.fv-node[data-node="a"] img').count(), 0);
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), scope: "sm|f|1280" }), SMALL);
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.fv-node[data-node="a"] img').count(), 0, "той самий битий URL не пробується в циклі show()");
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-noshot').count(), 1);
  await page.evaluate((px) => { window.setDeps({ shotSrc: () => px }); window.show({ scope: "sm|f|1280", parsed: window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "signup" }], edges: [] }] }) }); }, PX);
  assert.equal(await page.locator('.fv-node[data-node="a"] img').count(), 1, "новий URL — знову кадр");
  await page.close();
});

test("T8b: стани, переставлені у файлі, переставляються без перезавантаження <img>", async () => {
  const page = await open();
  await withShots(page);
  const raw = (ids) => ({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "welcome",
    states: ids.map((id) => ({ id, page: id === "s1" ? "signup-taken" : id === "s2" ? "home" : "long" })) }], edges: [] }] });
  const showRaw = (ids) => page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "o|f|1280" }), raw(ids));
  const order = () => page.evaluate(() => [...document.querySelectorAll('.fv-node[data-node="a"] .fv-state')].map((e) => e.dataset.ref));
  await showRaw(["s1", "s2", "s3"]);
  assert.deepEqual(await order(), ["a#s1", "a#s2", "a#s3"]);
  await page.evaluate(() => { for (const e of document.querySelectorAll(".fv-state")) e.__k = e.dataset.ref; });
  await page.evaluate(() => { window.__mut = 0; new MutationObserver((r) => { window.__mut += r.length; }).observe(document.querySelector('.fv-node[data-node="a"] .fv-sts'), { childList: true }); });
  await showRaw(["s1", "s2", "s3"]);
  await page.waitForTimeout(30);
  assert.equal(await page.evaluate(() => window.__mut), 0, "той самий порядок — DOM не чіпаємо");
  await showRaw(["s3", "s1", "s2"]);
  assert.deepEqual(await order(), ["a#s3", "a#s1", "a#s2"]);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".fv-state")].every((e) => e.__k === e.dataset.ref)), true, "ті самі елементи");
  await showRaw(["s1", "s3"]);
  assert.deepEqual(await order(), ["a#s1", "a#s3"], "зайвий стан прибрано");
  await page.close();
});

test("T8b: вузол, що змінив kind при тому самому id, — новий елемент; кадр→немає кадру: <img> прибрано, зʼявився .fv-noshot", async () => {
  const page = await open();
  await withShots(page);
  const one = (kind) => ({ version: 3, flows: [{ id: "f", nodes: [kind === "screen" ? { id: "a", page: "welcome" } : { id: "a", kind: "decision", label: "?" }], edges: [] }] });
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "k|f|1280" }), one("screen"));
  await page.evaluate(() => { document.querySelector('.fv-node[data-node="a"]').__old = 1; });
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "k|f|1280" }), one("decision"));
  assert.equal(await page.evaluate(() => document.querySelector('.fv-node[data-node="a"]').__old), undefined, "новий елемент");
  assert.equal(await page.locator('.fv-node[data-node="a"].fv-decision').count(), 1);
  assert.equal(await page.locator('.fv-node[data-node="a"]').count(), 1, "старий прибрано");
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "k|f|1280" }), one("screen"));
  assert.equal(await page.locator('.fv-node[data-node="a"] img.fv-img').count(), 1);
  await page.evaluate((r) => { window.setDeps({ shotSrc: () => null }); window.show({ parsed: window.mkParsed(r), scope: "k|f|1280" }); }, one("screen"));
  assert.equal(await page.locator('.fv-node[data-node="a"] img').count(), 0, "кадр зник — <img> прибрано");
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-noshot').count(), 1);
  await page.close();
});

test("T8b: виділення вузла не обводить вкладені кадри його станів; кадр стану обводиться лише власним sel", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate(() => { window.show({}); window.fv.select({ type: "node", id: "b" }); });
  const outline = (sel) => page.locator(sel).evaluate((e) => getComputedStyle(e).outlineStyle);
  assert.equal(await outline('.fv-node[data-node="b"] > .fv-frame'), "solid");
  assert.equal(await outline('.fv-state[data-ref="b#s1"] > .fv-frame'), "none", "кадр стану не успадковує обведення вузла");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b#s1" }));
  assert.equal(await outline('.fv-state[data-ref="b#s1"] > .fv-frame'), "solid");
  assert.equal(await outline('.fv-node[data-node="b"] > .fv-frame'), "none");
  await page.close();
});

test("T8b: підфлоу — кроки перемальовуються зі зміною вмісту флоу; кількість екранів на картці й під нею; кадр стану = 0.5·FW × 0.5·FOLD", async () => {
  const page = await open();
  await withShots(page);
  const raw = (kids) => ({ version: 3, flows: [{ id: "f", nodes: [{ id: "x", kind: "sub", flow: "g" }], edges: [] },
    { id: "g", parent: "f", nodes: kids, edges: [] }] });
  const showRaw = (kids) => page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "g|f|1280" }), raw(kids));
  const steps = () => page.locator('.fv-node[data-node="x"] .fv-sub-steps i').count();
  await showRaw([]);
  assert.equal(await steps(), 0);
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-m').textContent(), "порожній");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-out').textContent(), "флоу");
  await showRaw([{ id: "p", page: "welcome" }, { id: "q", kind: "decision" }, { id: "r", page: "signup" }]);
  assert.equal(await steps(), 3, "кроки перемальовано");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-steps i.d').count(), 1, "ромб серед кроків");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-m').textContent(), "2 екрани");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-out').textContent(), "флоу · 2 екрани");
  await showRaw([{ id: "p", page: "welcome" }, { id: "q", kind: "decision" }]);
  assert.equal(await steps(), 2, "кроки перемальовано й вдруге (непорожній → непорожній)");
  await page.evaluate(() => window.show({}));
  const sz = await page.locator('.fv-state[data-ref="b#s1"]').evaluate((e) => [e.offsetWidth, e.offsetHeight]);
  assert.deepEqual(sz, [640, 400], "половина кадру 1280×800");
  await page.close();
});
