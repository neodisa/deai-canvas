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
