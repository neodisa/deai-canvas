import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import zlib from "node:zlib";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { segHits } from "../../app/flow-route.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
let browser, srv, base;
/* Однотонний PNG `w×h` без зовнішніх залежностей: CRC лише по стисненому шматку (малий), сирий буфер — один раз на розмір. */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC_T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngChunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const STUBS = new Map();
function stubPng(w, h) {
  const key = `${w}x${h}`;
  if (!STUBS.has(key)) {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.alloc(1 + w * 3, 0xd8); row[0] = 0;
    const raw = Buffer.alloc(row.length * h);
    for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
    STUBS.set(key, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]));
  }
  return STUBS.get(key);
}
test.before(async () => {
  browser = await chromium.launch();
  srv = http.createServer(async (req, res) => {
    try {
      const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const stub = /^\/__stub\/(\d+)x(\d+)\.png$/.exec(pn);          // знімки-заглушки потрібного розміру (T10b): `/__stub/1280x2400.png`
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
  await page.evaluate(() => { window.fe.destroy(); window.fv.destroy(); });          // модуль редагування (Т-Б21e: інструменти слухають і root) знімає свої слухачі в `fe.destroy()`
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

/* ── T9: стрілки з елементів, підписи, ховер і вибір ── */

/* Екранний прямокутник елемента відносно root (root стоїть у (0,0), але віднімаємо його явно). */
const rectOf = (page, sel) => page.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect(), b = document.querySelector("#flow-root").getBoundingClientRect();
  return { x: r.x - b.x, y: r.y - b.y, w: r.width, h: r.height, r: r.right - b.x, b: r.bottom - b.y };
}, sel);
const frameOf = (page, id) => rectOf(page, `.fv-node[data-node="${id}"] > .fv-frame`);
/* Точки шляху `d` (усі пари чисел: кінці відрізків і керувальні точки заокруглень — вони лежать на кутах). */
const ptsOf = (page, i) => page.evaluate((n) => {
  const d = document.querySelector(`.fv-edges path.e[data-e="${n}"]`).getAttribute("d");
  const nums = d.match(/-?\d+(?:\.\d+)?/g).map(Number), out = [];
  for (let k = 0; k + 1 < nums.length; k += 2) out.push([nums[k], nums[k + 1]]);
  return out;
}, i);
/* Початок шляху в координатах root З УРАХУВАННЯМ зсуву шару (чисте панорамування лише зсуває шар, `d` лишається від останнього повного малювання). */
const startOf = (page, i) => page.evaluate((n) => {
  const p = document.querySelector(`.fv-edges path.e[data-e="${n}"]`), pt = p.getPointAtLength(0), m = p.getScreenCTM(), b = document.querySelector("#flow-root").getBoundingClientRect();
  return [m.a * pt.x + m.c * pt.y + m.e - b.x, m.b * pt.x + m.d * pt.y + m.f - b.y];
}, i);
/* Геометрія кадрів: `welcome` має кнопку `next`. Ключ кадру екрана `a` — `welcome`. */
const GEO_NEXT = { v: 3, flow: { next: { r: [1000, 100, 200, 50], role: "" }, extra: { r: [100, 500, 300, 60], role: "" } }, links: [] };
const withGeo = (page, geo) => page.evaluate((g) => window.setDeps({ geoOf: (k) => Promise.resolve(k === "welcome" ? g : null) }), geo);
const rawT9 = (edges, nodes) => ({ version: 3, flows: [{ id: "f",
  nodes: nodes ?? [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } },
    { id: "b", page: "signup", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "signup-taken" }] }],
  edges }] });
/* Свій `scope` на кожен показ: той самий scope лишив би камеру від попереднього флоу (схема замість кадрів). */
const showRaw = (page, raw, patch = {}) => page.evaluate(([r, p]) =>
  window.show({ parsed: window.mkParsed(r), scope: window.__lastScope = p.scope ?? `t9-${window.__sc = (window.__sc ?? 0) + 1}|f|1280`, ...p }), [raw, patch]);
const edgeD = (page, i) => page.locator(`.fv-edges path.e[data-e="${i}"]`).getAttribute("d");

test("T9: стрілка з кнопки — початок на правому краї елемента next (масштаб вузла), геометрія приходить після show()", async () => {
  const page = await open();
  await withGeo(page, GEO_NEXT);
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next" }]));
  assert.equal(await stageHas(page, "schema"), false, "кадри, а не схема");
  const f = await frameOf(page, "a"), k = f.w / 1280;
  const want = [f.x + 1200 * k, f.y + 125 * k];
  await page.waitForFunction(([x, y]) => {
    const m = document.querySelector('.fv-edges path.e[data-e="0"]')?.getAttribute("d")?.match(/^M(-?[\d.]+),(-?[\d.]+)/);
    return m && Math.abs(+m[1] - x) <= 2 && Math.abs(+m[2] - y) <= 2;
  }, want, { timeout: 3000 });
  await page.close();
});

test("T9: прямокутник елемента масштабується до ширини вузла: shotSize 2560 для кадру 1280; кадр стану вдвічі вужчий за екран", async () => {
  const page = await open();
  await page.evaluate(() => window.setDeps({
    shotSize: (k) => (k === "welcome" ? { w: 2560, h: 1600 } : { w: 1280, h: 800 }),
    geoOf: (k) => Promise.resolve(k === "welcome" ? { v: 3, flow: { next: { r: [2000, 200, 400, 100], role: "" } }, links: [] }
      : k === "signup-taken" ? { v: 3, flow: { retry: { r: [1000, 100, 200, 50], role: "" } }, links: [] } : null),
  }));
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next" }, { from: "b#s1", to: "a", el: "retry" }]));
  const f = await frameOf(page, "a"), st = await rectOf(page, '.fv-state[data-ref="b#s1"] > .fv-frame');
  const want0 = [f.x + 2400 * (f.w / 2560), f.y + 250 * (f.w / 2560)];
  const want1 = [st.x + 1000 * (st.w / 1280), st.y + 125 * (st.w / 1280)];      // ціль зліва — вихід з лівого краю елемента
  await page.waitForFunction(([x0, y0, x1, y1]) => {
    const q = (i) => document.querySelector(`.fv-edges path.e[data-e="${i}"]`)?.getAttribute("d")?.match(/^M(-?[\d.]+),(-?[\d.]+)/);
    const a = q(0), b = q(1);
    return a && b && Math.abs(+a[1] - x0) <= 2 && Math.abs(+a[2] - y0) <= 2 && Math.abs(+b[1] - x1) <= 2 && Math.abs(+b[2] - y1) <= 2;
  }, [...want0, ...want1], { timeout: 3000 });
  await page.close();
});

test("T9: r: null і ім'я елемента з прототипа — початок на середині сторони кадру; Object.hasOwn, не geo.flow[el]", async () => {
  const page = await open();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await withGeo(page, { v: 3, flow: { hidden: { r: null, role: "" } }, links: [] });
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "hidden" }, { from: "a", to: "b", el: "toString" }]));
  const f = await frameOf(page, "a");
  await page.waitForTimeout(150);
  for (const i of [0, 1]) {
    const p = await ptsOf(page, i);
    near(p[0][0], f.r, 2, `ребро ${i}: початок на правому краї кадру`);
    near(p[0][1], f.y + f.h / 2, 2, `ребро ${i}: на середині сторони`);
  }
  /* Той, хто читає `geo.flow[el]`, прочитав би успадковане `r` з Object.prototype для `toString`. */
  /* Забруднення прототипа — і показ, і читання результату в ОДНОМУ виклику (серіалізація Playwright на забрудненому Object ламається). */
  const d0 = await page.evaluate(async (r) => {
    Object.prototype.r = [0, 0, 10, 10];
    try {
      window.show({ parsed: window.mkParsed(r), scope: "proto|f|1280" });
      await new Promise((res) => setTimeout(res, 200));
      return document.querySelector('.fv-edges path.e[data-e="0"]').getAttribute("d");
    } finally { delete Object.prototype.r; }
  }, rawT9([{ from: "a", to: "b", el: "toString" }]));
  near(Number(d0.match(/^M(-?[\d.]+)/)[1]), f.r, 2, "успадковане r не береться за прямокутник елемента");
  assert.deepEqual(errors, []);
  await page.close();
});

test("T9: стрілка до стану під своїм екраном — кадр не перетинає, іде праворуч від нього, у стан заходить згори", async () => {
  const page = await open();
  await withGeo(page, null);
  await page.evaluate(() => window.setDeps({ geoOf: (k) => Promise.resolve(k === "signup" ? { v: 3, flow: { more: { r: [900, 300, 200, 50], role: "" } }, links: [] } : null) }));
  await showRaw(page, rawT9([{ from: "b", to: "b#s1", el: "more" }, { from: "b", to: "b#s1" }]));
  await page.waitForTimeout(150);
  const f = await frameOf(page, "b");
  const st = await rectOf(page, '.fv-state[data-ref="b#s1"] > .fv-frame');
  for (const i of [0, 1]) {
    const p = await ptsOf(page, i);
    for (const q of p.slice(1, -1)) assert.ok(q[0] > f.r + 1 || q[0] < f.x - 1 || q[1] < f.y - 1 || q[1] > f.b + 1, `ребро ${i}: точка ${q} у кадрі ${JSON.stringify(f)}`);
    assert.ok(Math.max(...p.map((q) => q[0])) > f.r + 5, `ребро ${i}: іде праворуч від кадру`);
    const [pen, last] = [p[p.length - 2], p[p.length - 1]];
    assert.ok(Math.abs(pen[0] - last[0]) < 0.6 && last[1] > pen[1], `ребро ${i}: остання ланка вертикальна, донизу`);
    assert.ok(last[0] > st.x && last[0] < st.r, `ребро ${i}: у межах ширини кадру стану (дві стрілки в одну сторону розходяться, а не злипаються)`);
    near(last[1], st.y, 2, `ребро ${i}: на верхній край кадру стану`);
  }
  await page.close();
});

test("T9: toSide: T — вхід згори, L — зліва; без поля — за домінантною віссю (зліва)", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b", toSide: "T" }, { from: "a", to: "b", toSide: "L" }, { from: "a", to: "b" }, { from: "a", to: "b", toSide: "B" }]));
  await page.waitForTimeout(100);
  const f = await frameOf(page, "b");
  const end = async (i) => (await ptsOf(page, i)).at(-1);
  const t = await end(0), l = await end(1), auto = await end(2), bt = await end(3);
  near(t[1], f.y, 2, "T: верхній край"); near(t[0], f.x + f.w / 2, 3, "T: по центру");
  near(l[0], f.x, 2, "L: лівий край"); near(l[1], f.y + f.h / 2, 3, "L: на середині");
  near(auto[0], f.x, 2, "без поля: лівий край"); near(auto[1], f.y + f.h / 2, 3, "без поля: на середині");
  near(bt[1], f.b, 2, "B: нижній край");
  await page.close();
});

test("T9: fromSide: L — початок на лівому краї кадру-джерела", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b", fromSide: "L" }, { from: "a", to: "b", fromSide: "T" }]));
  await page.waitForTimeout(100);
  const f = await frameOf(page, "a");
  const p0 = (await ptsOf(page, 0))[0], p1 = (await ptsOf(page, 1))[0];
  near(p0[0], f.x, 2, "fromSide L"); near(p0[1], f.y + f.h / 2, 3, "посередині");
  near(p1[1], f.y, 2, "fromSide T"); near(p1[0], f.x + f.w / 2, 3, "по центру");
  await page.close();
});

test("T9: здалеку (schema) ребра back — у шарі під картками; у кадрах — у верхньому шарі", async () => {
  const page = await open();
  const nodes = Array.from({ length: 10 }, (_, i) => ({ id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: i, row: 0 } }));
  const edges = [...Array.from({ length: 9 }, (_, i) => ({ from: "n" + i, to: "n" + (i + 1) })), { from: "n6", to: "n2", kind: "back" }];
  await showRaw(page, { version: 3, flows: [{ id: "f", nodes, edges }] }, { width: 375, scope: "bk|f|375" });
  assert.equal(await stageHas(page, "schema"), true, "схема");
  assert.equal(await page.locator('svg.fv-edges-under path.e[data-e="9"]').count(), 1, "back під картками");
  assert.equal(await page.locator('svg.fv-edges:not(.fv-edges-under) path.e[data-e="9"]').count(), 0);
  assert.equal(await page.locator('svg.fv-edges-under path.e[data-e="0"]').count(), 0, "прямі — над картками");
  assert.equal(await page.evaluate(() => {
    const u = document.querySelector("svg.fv-edges-under"), w = document.querySelector(".fv-world");
    return !!(u.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), true, "svg.fv-edges-under стоїть у DOM перед .fv-world");
  const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".fv-node")].map((n) => n.getBoundingClientRect().bottom)));
  const back = await ptsOf(page, 9);
  assert.ok(Math.max(...back.map((q) => q[1])) > bottom + 10, "назад у схемі — U під усіма картками, а не вздовж їхніх нижніх країв");
  await showRaw(page, rawT9([{ from: "b#s1", to: "b", kind: "back" }, { from: "a", to: "b" }]), { scope: "fr|f|1280" });
  assert.equal(await stageHas(page, "schema"), false);
  assert.equal(await page.locator('svg.fv-edges:not(.fv-edges-under) path.e[data-e="0"]').count(), 1, "у кадрах back — над картками");
  await page.close();
});

test("T9: крива (route: curve), що різала б кадр між кінцями, йде дугою над ним", async () => {
  const page = await open();
  const nodes = ["a", "b", "c"].map((id, i) => ({ id, page: ["welcome", "signup", "home"][i], pos: { col: i, row: 0 } }));
  await showRaw(page, { version: 3, flows: [{ id: "f", nodes, edges: [{ from: "a", to: "c", route: "curve" }] }] });
  const fb = await frameOf(page, "b");
  const inside = await page.evaluate((f) => {
    const p = document.querySelector('.fv-edges path.e[data-e="0"]'), L = p.getTotalLength(), m = p.getScreenCTM();
    let hit = 0;
    for (let i = 1; i < 40; i++) { const q = p.getPointAtLength(L * i / 40), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (x > f.x && x < f.r && y > f.y && y < f.b) hit++; }
    return hit;
  }, fb);
  assert.equal(inside, 0, "крива не заходить у кадр b");
  await page.close();
});

test("T9: ховер ребра — клас hl на ребрі, onHover вузла не кличеться", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const mid = await page.evaluate(() => {
    const p = document.querySelector('.fv-edges g[data-e="0"] .fv-hit'), q = p.getPointAtLength(p.getTotalLength() / 2), m = p.getScreenCTM();
    return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.move(mid.x - 20, mid.y - 60);
  await page.mouse.move(mid.x, mid.y, { steps: 3 });
  await page.waitForSelector('.fv-edges g[data-e="0"].hl');
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "hover" && e.id !== null)), []);
  await page.close();
});

test("T9: ховер вузла — клас hov, onHover(id), підписи всіх його ребер видно; указівник пішов — знято й onHover(null)", async () => {
  const page = await open();
  await withGeo(page, GEO_NEXT);
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next", label: "Далі" }, { from: "b", to: "a", el: "x", label: "Назад", kind: "back" }]));
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.fv-labels .fv-lbl[data-e="0"].off').count(), 1, "ребро з кнопкою без ховера мовчить");
  const f = await frameOf(page, "a");
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.move(f.x + f.w / 2, f.y + f.h / 2, { steps: 3 });
  await page.waitForSelector('.fv-node[data-node="a"].hov');
  assert.ok(await page.evaluate(() => window.events.some((e) => e.type === "hover" && e.id === "a")), "deps.onHover('a')");
  assert.equal(await page.locator('.fv-labels .fv-lbl[data-e="0"]:not(.off):not(.cull):not(.dim)').count(), 1, "підпис ребра 0 видно");
  /* Т-Б21c: ребро `back` типово сховане — ховер вузла його не відкриває (лише вибір, чернетка чи опція `back`). */
  assert.equal(await page.locator('.fv-labels .fv-lbl[data-e="1"].off').count(), 1, "підпис схованого back-ребра мовчить");
  await page.mouse.move(5, 880, { steps: 3 });
  await page.waitForSelector('.fv-node[data-node="a"]:not(.hov)');
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "hover").at(-1)), { type: "hover", id: null });
  await page.close();
});

test("T9: гістерезис 44 px — за межами кадру на 30 px ховер лишається, на 70 px — знято", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const f = await frameOf(page, "a");
  assert.ok(f.x > 80, `місце ліворуч від кадру (x=${f.x})`);
  await page.mouse.move(f.x + f.w / 2, f.y + f.h / 2, { steps: 2 });
  await page.waitForSelector('.fv-node[data-node="a"].hov');
  await page.mouse.move(f.x - 30, f.y + f.h / 2, { steps: 4 });
  assert.equal(await page.locator('.fv-node[data-node="a"].hov').count(), 1, "30 px — ще біля вузла");
  await page.mouse.move(f.x - 70, f.y + f.h / 2, { steps: 4 });
  await page.waitForSelector('.fv-node[data-node="a"]:not(.hov)');
  await page.close();
});

test("T9: клік по вузлу — вибір: sel, чотири ручки 8×8 у кутах, onSelect; readonly — ручок немає; Esc знімає вибір", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const f = await frameOf(page, "a");
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.click(f.x + f.w / 2, f.y + f.h / 2);
  await page.waitForSelector('.fv-node[data-node="a"].sel');
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select")), [{ type: "select", sel: { type: "node", id: "a" } }]);
  const hs = await page.locator('.fv-node[data-node="a"] > .fv-handle').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }));
  assert.equal(hs.length, 4);
  for (const h of hs) { near(h.w, 8, 0.6, "ширина ручки"); near(h.h, 8, 0.6, "висота ручки"); }
  const corners = [[f.x, f.y], [f.r, f.y], [f.x, f.b], [f.r, f.b]];
  for (const [cx, cy] of corners) assert.ok(hs.some((h) => Math.abs(h.x - cx) <= 1.5 && Math.abs(h.y - cy) <= 1.5), `ручка в куті ${cx},${cy}`);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".fv-node.sel", { state: "detached" });
  assert.equal(await page.locator(".fv-handle").count(), 0);
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select").at(-1)), { type: "select", sel: null });
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: window.__lastScope, readonly: true }), rawT9([{ from: "a", to: "b" }]));
  await page.mouse.click(f.x + f.w / 2, f.y + f.h / 2);
  await page.waitForSelector('.fv-node[data-node="a"].sel');
  assert.equal(await page.locator(".fv-handle").count(), 0, "у readonly ручок немає");
  await page.close();
});

test("T9: Esc споживається лише коли keysEnabled і вибір є; інакше подію не чіпаємо", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const f = await frameOf(page, "a");
  await page.evaluate(() => { window.__esc = []; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__esc.push(e.defaultPrevented); }); });
  await page.keyboard.press("Escape");                                   // вибору немає
  await page.mouse.click(f.x + f.w / 2, f.y + f.h / 2);
  await page.waitForSelector('.fv-node[data-node="a"].sel');
  await page.evaluate(() => window.setDeps({ keysEnabled: () => false }));
  await page.keyboard.press("Escape");                                   // keysEnabled = false
  assert.equal(await page.locator('.fv-node[data-node="a"].sel').count(), 1, "вибір лишився");
  await page.evaluate(() => window.setDeps({ keysEnabled: () => true }));
  await page.keyboard.press("Escape");
  await page.waitForSelector(".fv-node.sel", { state: "detached" });
  assert.deepEqual(await page.evaluate(() => window.__esc), [false, false, true]);
  await page.close();
});

test("T9: клік по стрілці — вибір ребра (onSelect {edge, індекс}); клік по тлу знімає; подвійний клік по sub — onOpenFlow", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const mid = await page.evaluate(() => {
    const p = document.querySelector('.fv-edges g[data-e="0"] .fv-hit'), L = p.getTotalLength(), q = p.getPointAtLength(L / 2);
    const m = p.getScreenCTM(); return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.click(mid.x, mid.y);
  await page.waitForSelector('.fv-edges g[data-e="0"].sel');
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select")), [{ type: "select", sel: { type: "edge", id: 0 } }]);
  await page.mouse.click(700, 880);
  await page.waitForSelector(".fv-edges g.sel", { state: "detached" });
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select").at(-1)), { type: "select", sel: null });
  await page.evaluate(() => window.show({}));                            // типовий флоу: є вкладений x → g
  const c = await rectOf(page, '.fv-node[data-node="x"] > .fv-sub-card');
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.dblclick(c.x + c.w / 2, c.y + c.h / 2);
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "openFlow")), [{ type: "openFlow", id: "g" }]);
  await page.close();
});

test("T9: focus(id, {pulse}) — клас pulse є й знімається; без pulse — немає", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.focus("a", { pulse: true }));
  await page.waitForSelector('.fv-node[data-node="a"].pulse');
  await page.waitForSelector('.fv-node[data-node="a"]:not(.pulse)', { timeout: 3000 });
  await page.evaluate(() => window.fv.focus("b"));
  assert.equal(await page.locator(".fv-node.pulse").count(), 0);
  await page.close();
});

test("T9: select({node, id:'b#s1'}) підсвічує кадр стану без onSelect", async () => {
  const page = await open();
  await page.evaluate(() => { window.events.length = 0; window.fv.select({ type: "node", id: "b#s1" }); });
  assert.equal(await page.locator('.fv-state[data-ref="b#s1"].sel').count(), 1);
  assert.equal(await page.evaluate(() => window.events.filter((e) => e.type === "select").length), 0);
  await page.close();
});

test("T9: focus() повертає Promise, що вирішується по закінченні польоту камери; без польоту — одразу", async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const out = {};
    const t0 = performance.now();
    const p = window.fv.focus("b");
    out.isPromise = typeof p?.then === "function";
    await p;
    out.ms = performance.now() - t0;
    const c1 = window.fv.camera();
    await new Promise((res) => setTimeout(res, 120));
    const c2 = window.fv.camera();
    out.moved = Math.abs(c1.x - c2.x) + Math.abs(c1.y - c2.y) + Math.abs(c1.s - c2.s);
    const t1 = performance.now();
    await window.fv.focus("немає-такого");
    out.noFlight = performance.now() - t1;
    return out;
  });
  assert.equal(r.isPromise, true);
  assert.ok(r.ms > 200, `політ дійшов до кінця (${r.ms.toFixed(0)} мс)`);
  assert.ok(r.moved < 0.01, `після resolve камера стоїть (зсув ${r.moved})`);
  assert.ok(r.noFlight < 60, `без польоту — одразу (${r.noFlight.toFixed(0)} мс)`);
  await page.close();
});

test("T9: focus() перерваний новим польотом чи жестом — Promise усе одно вирішується", async () => {
  const page = await open();
  const r = await page.evaluate(async () => {
    const first = window.fv.focus("a");
    const second = window.fv.focus("b");
    const both = await Promise.race([Promise.all([first, second]).then(() => "ok"), new Promise((res) => setTimeout(() => res("hang"), 2500))]);
    return both;
  });
  assert.equal(r, "ok");
  await page.close();
});

test("T9: текст — текстом: підпис ребра, when і маркер жесту з розміткою не виконуються; kind не стає класом", async () => {
  const page = await open();
  const raw = window_evil(EVIL);
  await page.evaluate(([r, evil]) => {
    r.flows[0].edges.push({ from: "b", to: "a", gesture: evil, label: "x" });
    window.show({ parsed: window.mkParsed(r) });
  }, [raw, EVIL]);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator("#flow-root .fv-labels img, #flow-root .fv-labels b").count(), 0);
  const txt = await page.locator("#flow-root .fv-labels").textContent();
  assert.ok(txt.includes(EVIL), "розмітка — лише текст");
  await page.evaluate(() => {
    const p = window.mkParsed({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "signup" }], edges: [{ from: "a", to: "b", label: "L" }] }] });
    p.flows[0].edges[0].kind = "go evil-class";
    window.show({ parsed: p, scope: "k|f|1280" });
  });
  assert.equal(await page.locator(".fv-edges .evil-class, .fv-labels .evil-class").count(), 0);
  assert.equal(await page.locator('.fv-edges path.e.k-go[data-e="0"]').count(), 1, "невідомий kind — звичайне go");
  await page.close();
});
const window_evil = (evil) => ({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "welcome" }, { id: "b", page: "signup" }],
  edges: [{ from: "a", to: "b", label: evil, kind: "when", when: evil }] }] });

test("T9: маркер жесту на підписі ребра — «ПКМ» для context, невідоме значення текстом, без gesture — немає", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b", gesture: "context", label: "Видалити", kind: "when", when: "є права" },
    { from: "a", to: "b", gesture: "swipe", label: "Далі", kind: "when", when: "є права" }, { from: "b", to: "a", label: "Назад", kind: "when", when: "ні" }]));
  const t = (i) => page.locator(`.fv-labels .fv-lbl[data-e="${i}"]`).textContent();
  assert.match(await t(0), /^ПКМ/);
  assert.match(await t(1), /^swipe/);
  assert.doesNotMatch(await t(2), /ПКМ|swipe/);
  assert.equal(await page.locator('.fv-labels .fv-lbl[data-e="2"] .fv-gs').count(), 0);
  await page.evaluate(() => window.setDeps({ t: (k, ...a) => (k === "fvGestureContext" ? "Right-click" : k) }));
  await page.evaluate(() => window.show({}));
  await showRaw(page, rawT9([{ from: "a", to: "b", gesture: "context", label: "Del", kind: "when", when: "x" }]));
  assert.match(await t(0), /^Right-click/);
  await page.close();
});

test("T9: геометрія, що відхилила (reject) або кинула, не валить полотно — стрілка від середини кадру", async () => {
  const page = await open();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluate(() => window.setDeps({ geoOf: () => Promise.reject(new Error("збій")) }));
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next" }]));
  await page.waitForTimeout(100);
  await page.evaluate(() => window.setDeps({ geoOf: () => { throw new Error("синхронно"); } }));
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next" }]), { scope: "g|f|1280" });
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.fv-edges path.e[data-e="0"]').count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});

test("T9: чисте панорамування — стрілки й підписи їдуть разом із вузлами (±0.5 px), без стрибків", async () => {
  const page = await open();
  await withGeo(page, GEO_NEXT);
  await showRaw(page, rawT9([{ from: "a", to: "b", el: "next", label: "Далі", kind: "when", when: "так" }]));
  await page.waitForTimeout(150);
  const before = { f: await frameOf(page, "b"), e: await rectOf(page, '.fv-edges path.e[data-e="0"]'), l: await rectOf(page, '.fv-labels .fv-lbl[data-e="0"]') };
  await page.mouse.move(600, 850);
  await page.mouse.down();
  await page.mouse.move(640, 870, { steps: 4 });
  await page.mouse.up();
  const after = { f: await frameOf(page, "b"), e: await rectOf(page, '.fv-edges path.e[data-e="0"]'), l: await rectOf(page, '.fv-labels .fv-lbl[data-e="0"]') };
  for (const k of ["f", "e", "l"]) {
    near(after[k].x - before[k].x, 40, 0.5, `${k}: зсув x`);
    near(after[k].y - before[k].y, 20, 0.5, `${k}: зсув y`);
  }
  await page.close();
});

test("T9: маршрутизуються лише видимі ребра; решта не малюється", async () => {
  const page = await open();
  const n = 40;
  const nodes = Array.from({ length: n }, (_, i) => ({ id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: i, row: 0 } }));
  const edges = Array.from({ length: n - 1 }, (_, i) => ({ from: "n" + i, to: "n" + (i + 1) }));
  await showRaw(page, { version: 3, flows: [{ id: "f", nodes, edges }] }, { scope: "long|f|1280" });
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 700, box.y + 450);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -430); await page.keyboard.up("Meta");
  await page.waitForTimeout(200);
  assert.equal(await stageHas(page, "schema"), false, "кадри");
  const drawn = await page.locator(".fv-edges path.e[d]").evaluateAll((els) => els.filter((e) => e.closest("g")?.style.display !== "none" && e.getAttribute("d")).length);
  assert.ok(drawn > 0 && drawn < n - 1, `намальовано ${drawn} із ${n - 1}`);
  await page.close();
});

/* Розкидані кадри (26 вузлів у сітці 8×4, 14 довгих ребер) — на такому стелю коридорів `elbow` (24 кандидати) вичерпано, і порядок
   `boxes` вирішує, які коридори взагалі розглядаються. Генератор — сталий (LCG), тож тест відтворюваний. */
const scatter = (seed) => {
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const cells = [];
  for (let c = 0; c < 8; c++) for (let r = 0; r < 4; r++) cells.push([c, r]);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const nodes = cells.slice(0, 26).map(([c, r], i) => (i % 3 === 2 ? { id: "d" + i, kind: "decision", pos: { col: c, row: r } }
    : { id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: c, row: r } }));
  const ids = nodes.map((n) => n.id), edges = [];
  for (let k = 0; k < 14; k++) {
    const a = ids[Math.floor(rnd() * ids.length)], b = ids[Math.floor(rnd() * ids.length)];
    if (a !== b) edges.push({ from: a, to: b, kind: a[0] === "d" ? "branch" : "go" });
  }
  return { nodes, edges };
};

test("T9: порядок вузлів у файлі не міняє маршрути (кадри для маршрутизатора — за id)", async () => {
  const page = await open();
  const paths = async (nodes, edges, scope) => {
    await showRaw(page, { version: 3, flows: [{ id: "f", nodes, edges }] }, { scope });
    return page.evaluate(() => [...document.querySelectorAll(".fv-edges path.e")].sort((a, b) => a.dataset.e - b.dataset.e)
      .map((p) => (p.closest("g").style.display === "none" ? "-" : p.getAttribute("d"))));
  };
  for (const seed of [11, 17, 23]) {
    const { nodes, edges } = scatter(seed);
    const a = await paths(nodes, edges, `o${seed}a|f|1280`);
    const b = await paths(nodes.slice().reverse(), edges, `o${seed}b|f|1280`);
    assert.ok(a.length > 5 && a.every((d) => d && d !== "-"), "усі ребра намальовано");
    assert.deepEqual(b, a, `seed ${seed}: зворотний порядок вузлів дав інші маршрути`);
  }
  await page.close();
});

test("T9: destroy() знімає слухача keydown з document (облік додавань і зняттів)", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    window.__dk = new Set();
    const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (t, f, o) { if (this === document && t === "keydown") window.__dk.add(f); return add.call(this, t, f, o); };
    EventTarget.prototype.removeEventListener = function (t, f, o) { if (this === document && t === "keydown") window.__dk.delete(f); return rem.call(this, t, f, o); };
  });
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  assert.equal(await page.evaluate(() => window.__dk.size), 4, "полотно слухає Esc на document, модуль редагування — F2/Delete (Т-Б12a) і клавіші інструментів V/S/D/A (Т-Б21e): міст Tab/Esc до панелі дій (UI-16, Т-Г1u.7) — ще один; по одному слухачу");
  await page.evaluate(() => window.fe.destroy());
  assert.equal(await page.evaluate(() => window.__dk.size), 1, "destroy() модуля редагування знімає свій слухач, полотнів лишається");
  await page.evaluate(() => window.fv.destroy());
  assert.equal(await page.evaluate(() => window.__dk.size), 0, "після destroy слухача keydown не лишилось");
  await page.close();
});

test("T9: destroy() знімає слухача клавіатури: Esc після destroy нічого не робить", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  await page.evaluate(() => { window.fv.select({ type: "node", id: "a" }); });
  await page.evaluate(() => { window.__esc = []; document.addEventListener("keydown", (e) => window.__esc.push(e.defaultPrevented)); window.fv.destroy(); });
  await page.keyboard.press("Escape");
  assert.deepEqual(await page.evaluate(() => window.__esc), [false]);
  await page.close();
});

/* ── T10a: анатомія під кадром і стани ── */

/* Екран `a` (сторінка welcome): дані, перехід з елемента (+ПКМ), «нікуди», умова, поле, дія на місці, вихід. */
const AN_GEO = { v: 3, links: [], flow: {
  add: { r: [100, 100, 200, 50], role: "" }, more: { r: [100, 200, 200, 50], role: "" }, q: { r: [100, 300, 200, 50], role: "input" },
  sort: { r: [100, 400, 200, 50], role: "inplace" }, close: { r: [100, 500, 200, 50], role: "exit" } } };
const anRaw = (extra = {}) => ({ version: 3, pages: { welcome: { data: ["balance", "transactions[]"] }, signup: { data: ["email", "password"] } }, flows: [
  { id: "f", nodes: [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } },
    { id: "b", page: "signup", label: "Реєстрація", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "signup-taken", label: "Зайнято" }] },
    { id: "x", kind: "sub", flow: "g", pos: { col: 2, row: 0 } }],
    edges: [{ from: "a", to: "b", el: "add", label: "Додати", gesture: "context" }, { from: "a", to: "b", kind: "when", when: "сесія скінчилась" },
      { from: "a", to: "b", kind: "back", label: "Скасувати" }, { from: "a", to: "x", label: "Далі" }, ...(extra.edges ?? [])] },
  { id: "g", title: "Підтвердження", parent: "f", nodes: [], edges: [] }] });
const withAnGeo = (page) => page.evaluate((g) => window.setDeps({ geoOf: (k) => Promise.resolve(/^welcome/.test(k) ? g : null),
  flowTitle: (id) => (id === "g" ? "Підтвердження" : id) }), AN_GEO);
/* Шари «Дані» й «Переходи» типово сховані: тести, що дивляться на них, вмикають їх явно. */
const showAn = async (page, raw = anRaw(), patch = {}) => {
  await showRaw(page, raw, patch);
  await page.evaluate(() => window.fv.setOptions({ els: true, an: { go: true, data: true } }));
  await page.waitForFunction(() => document.querySelector('.fv-node[data-node="a"] .fv-els .fv-row.nowhere'), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(100);
};
const groupsOf = (page, id = "a") => page.locator(`.fv-node[data-node="${id}"] .fv-els > .fv-ag`).evaluateAll((l) => l.map((g) => g.dataset.g));

test("T10a: групи анатомії — у порядку LAYERS, порожніх у DOM немає; кегль 19px на кадрі 375 і 26px на 1280", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  assert.deepEqual(await groupsOf(page), ["data", "input", "go", "inplace", "exit"]);
  assert.deepEqual(await groupsOf(page, "b"), ["data"], "в b — лише дані (елементів і ребер нема)");
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-els').count(), 0, "не екран — анатомії нема");
  const heads = await page.locator('.fv-node[data-node="a"] .fv-els > .fv-ag > .fv-ah > span').allTextContents();
  assert.deepEqual(heads, ["Що показуємо", "Що вводять", "Куди ведуть кліки", "Що змінюється тут", "Як вийти"]);
  const chips = await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="data"] .fv-chip').allTextContents();
  assert.deepEqual(chips, ["balance", "transactions[]"]);
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag').first().evaluate((e) => getComputedStyle(e).fontSize), "26px", "1280");
  await showAn(page, anRaw(), { width: 375, scope: "w375|f|375" });
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag').first().evaluate((e) => getComputedStyle(e).fontSize), "19px", "375");
  await page.close();
});

test("T10a: рядки переходів — ціль, маркер жесту, «нікуди не веде», «⚡ якщо …»; кнопка з ребром не дублюється", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  const go = page.locator('.fv-node[data-node="a"] .fv-ag[data-g="go"] .fv-row');
  const rows = await go.evaluateAll((l) => l.map((r) => ({ e: r.dataset.e ?? null, nowhere: r.classList.contains("nowhere"), gs: r.querySelector(".fv-gs")?.textContent ?? null,
    lb: r.querySelector(".fv-lb")?.textContent ?? null, wh: r.querySelector(".fv-wh")?.textContent ?? null, tg: r.querySelector(".fv-tg")?.textContent ?? null,
    order: [...r.children].map((c) => c.className).filter((c) => /fv-(gs|lb|tg)/.test(c)).join(",") })));
  assert.equal(rows.length, 4, JSON.stringify(rows));
  assert.deepEqual(rows[0], { e: "0", nowhere: false, gs: "ПКМ", lb: "Додати", wh: null, tg: "Реєстрація", order: "fv-gs,fv-lb,fv-tg" }, "маркер ПЕРЕД підписом");
  assert.deepEqual([rows[1].lb, rows[1].tg], ["Далі", "Підтвердження"], "ціль — екран іншого флоу: назва того флоу");
  assert.equal(rows[2].nowhere, true);
  assert.deepEqual([rows[2].lb, rows[2].tg, rows[2].e], ["more", "нікуди не веде", null], "елемент без ребра");
  assert.deepEqual([rows[3].wh, rows[3].lb, rows[3].gs, rows[3].e], ["⚡ якщо сесія скінчилась", null, null, "1"]);
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="go"] .fv-row:has-text("add")').count(), 0, "add має ребро — другим рядком не йде");
  const exit = await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="exit"] .fv-row').evaluateAll((l) => l.map((r) => [r.querySelector(".fv-lb").textContent, r.querySelector(".fv-tg")?.textContent ?? null]));
  assert.deepEqual(exit, [["Скасувати", "Реєстрація"], ["close", null]]);
  await page.evaluate(() => window.setDeps({ t: (k, ...a) => (k === "fvGestureContext" ? "Right-click" : k === "fvWhen" ? `if ${a[0]}` : k) }));
  await page.evaluate(() => window.show({}));
  await showAn(page, anRaw(), { scope: "gs-en|f|1280" });
  const gs = await page.locator('.fv-node[data-node="a"] .fv-row .fv-gs').allTextContents();
  assert.deepEqual(gs, ["Right-click"]);
  await page.close();
});

test("T10a: ребро без gesture не має маркера, невідоме значення — ним самим; маркер — текст, не розмітка", async () => {
  const page = await open();
  await showAn(page, anRaw({ edges: [{ from: "b", to: "a", gesture: "swipe", label: "Свайп" }, { from: "b", to: "a", gesture: EVIL, label: "Зло" }, { from: "b", to: "a", label: "Просто" }] }));
  const rows = await page.locator('.fv-node[data-node="b"] .fv-ag[data-g="go"] .fv-row').evaluateAll((l) => l.map((r) => r.querySelector(".fv-gs")?.textContent ?? null));
  assert.deepEqual(rows, ["swipe", EVIL, null]);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator('.fv-node[data-node="b"] .fv-els img, .fv-node[data-node="b"] .fv-els b').count(), 0);
  await page.close();
});

test("T10a: клік по рядку ребра виділяє ребро; наведення підсвічує стрілку; ціль в іншому флоу — клік по цілі відкриває той флоу", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  await page.evaluate(() => window.fv.focus("a", {}));
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.events.length = 0; });
  const row = page.locator('.fv-node[data-node="a"] .fv-ag[data-g="go"] .fv-row[data-e="0"] .fv-lb');
  await row.hover();
  assert.equal(await page.locator('.fv-edges g[data-e="0"].hl').count(), 1, "стрілка підсвічена з рядка");
  await row.click();
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select").map((e) => e.sel)), [{ type: "edge", id: 0 }]);
  assert.equal(await page.locator('.fv-edges g[data-e="0"].sel').count(), 1);
  await page.evaluate(() => { window.events.length = 0; });
  await page.locator('.fv-node[data-node="a"] .fv-row[data-e="3"] .fv-tg').click();
  assert.deepEqual(await page.evaluate(() => window.events), [{ type: "openFlow", id: "g" }]);
  await page.close();
});

test("T10a: вимкнений шар зникає з усіх екранів і переживає show() та перезавантаження; els вимкнено — анатомії немає", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  await page.evaluate(() => window.fv.setOptions({ an: { input: false } }));
  assert.deepEqual(await groupsOf(page), ["data", "go", "inplace", "exit"]);
  assert.deepEqual(await groupsOf(page, "b"), ["data"]);
  await page.evaluate(() => window.fv.setOptions({ an: { data: false } }));
  assert.deepEqual(await groupsOf(page, "b"), [], "в b лишились самі дані — анатомії нема взагалі");
  assert.equal(await page.locator('.fv-node[data-node="b"] .fv-els').evaluate((e) => getComputedStyle(e).display), "none");
  await showRaw(page, anRaw(), { scope: "again|f|1280" });   // без showAn: він знову ввімкнув би шари
  await page.waitForTimeout(200);
  assert.deepEqual(await groupsOf(page), ["go", "inplace", "exit"], "show() не скинув");
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem("dc-flow-opt")));
  assert.deepEqual(stored.an, { data: false, input: false, go: true, inplace: true, exit: true });
  await page.reload();
  await page.waitForFunction(() => window.fv && window.show);
  assert.deepEqual(await page.evaluate(() => window.fv.options().an), stored.an, "після перезавантаження");
  await page.evaluate(() => { window.fv.setOptions({ els: false }); });
  await page.evaluate(() => window.show({}));
  assert.equal(await page.locator(".fv-els .fv-ag").count(), 0);
  await page.close();
});

test("T10a: стани стоять рядком під анатомією, кожен своїм кадром; «Стани» вимкнено — їх не видно", async () => {
  const page = await open();
  await withShots(page);
  await withAnGeo(page);
  await showAn(page, { ...anRaw(), flows: [{ ...anRaw().flows[0], nodes: anRaw().flows[0].nodes.map((n) => (n.id === "a" ? { ...n, states: [{ id: "s1", page: "signup-taken" }, { id: "s2", page: "home" }] } : n)) }, anRaw().flows[1]] });
  const els = await rectOf(page, '.fv-node[data-node="a"] .fv-els'), fr = await frameOf(page, "a");
  const s1 = await rectOf(page, '.fv-node[data-node="a"] .fv-state[data-ref="a#s1"] > .fv-frame'), s2 = await rectOf(page, '.fv-node[data-node="a"] .fv-state[data-ref="a#s2"] > .fv-frame');
  assert.ok(els.y >= fr.b - 1, "анатомія під кадром");
  assert.ok(s1.y >= els.b - 1 && s2.y >= els.b - 1, `стани під анатомією: ${s1.y} проти ${els.b}`);
  near(s1.y, s2.y, 1, "один рядок");
  assert.ok(s2.x >= s1.r - 1, "кожен — окремим кадром, поруч");
  await page.evaluate(() => window.fv.setOptions({ states: false }));
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-sts').evaluate((e) => getComputedStyle(e).display), "none");
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-state').first().isVisible(), false);
  await page.evaluate(() => window.fv.setOptions({ states: true }));
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-state').first().isVisible(), true);
  await page.close();
});

test("T10a: розкладка резервує місце під анатомію й стани — наступний ряд не налазить (і підтягується, коли їх вимкнено)", async () => {
  const page = await open();
  await withAnGeo(page);
  const raw = { version: 3, pages: { welcome: { data: ["a", "b"] } }, flows: [{ id: "f", nodes: [
    { id: "a", page: "welcome", pos: { col: 0, row: 0 }, states: [{ id: "s1", page: "signup-taken" }] }, { id: "b", page: "signup", pos: { col: 0, row: 1 } }],
    edges: [{ from: "a", to: "b", el: "add" }] }] };
  await showAn(page, raw);
  const geom = () => page.evaluate(() => {
    const top = (id) => parseFloat(document.querySelector(`.fv-node[data-node="${id}"]`).style.top);
    return { a: top("a"), b: top("b"), below: document.querySelector('.fv-node[data-node="a"] .fv-below').offsetHeight };
  });
  let g = await geom();
  assert.ok(g.below > 400, `під екраном a є анатомія й стани: ${g.below}`);
  assert.ok(g.b - (g.a + 800 + g.below) >= 300, `між низом стану a і кадром b лишається зазор рядів (320): ${JSON.stringify(g)}`);
  const full = g.b;
  await page.evaluate(() => window.fv.setOptions({ els: false }));
  g = await geom();
  assert.ok(g.b < full - 20, "анатомію вимкнено — ряд піднявся");
  assert.ok(g.b - (g.a + 800 + g.below) >= 300, JSON.stringify(g));
  await page.evaluate(() => window.fv.setOptions({ states: false }));
  g = await geom();
  assert.equal(g.below, 0);
  near(g.b - g.a, 800 + 320, 1, "лишився кадр + зазор");
  await page.close();
});

test("T10a: анатомія міняє висоту — стрілка в стан іде за кадром стану (±2 px), а при вимкненні «Стани» веде на сам екран", async () => {
  const page = await open();
  await withShots(page);
  await withAnGeo(page);
  const raw = { version: 3, pages: { welcome: { data: ["x"] }, signup: { data: ["email", "password", "token"] } }, flows: [{ id: "f", nodes: [
    { id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "signup-taken" }] }],
    edges: [{ from: "a", to: "b#s1", el: "add" }] }] };
  await showAn(page, raw);
  const end = async () => { const p = await ptsOf(page, 0); return p[p.length - 1]; };
  const st = () => rectOf(page, '.fv-state[data-ref="b#s1"] > .fv-frame');
  const follows = async (why) => {
    const s = await st(), e = await end();
    /* Бік входу залежить від того, де стоїть стан відносно джерела (піднявся — з лівого боку замість верхнього), тож перевіряємо
       саме межу кадру стану: застаріла стрілка лишилась би на старому місці, а не на краю. */
    const onTop = Math.abs(e[1] - s.y) <= 2 && e[0] >= s.x - 2 && e[0] <= s.r + 2;
    const onLeft = Math.abs(e[0] - s.x) <= 2 && e[1] >= s.y - 2 && e[1] <= s.b + 2;
    assert.ok(onTop || onLeft, `${why}: кінець стрілки ${JSON.stringify(e)} не на межі кадру стану ${JSON.stringify(s)}`);
  };
  await follows("початок");
  const y0 = (await st()).y;
  await page.evaluate(() => window.fv.setOptions({ els: false }));
  const y1 = (await st()).y;
  assert.ok(y0 - y1 > 40, `анатомію вимкнено — кадр стану піднявся: ${y0} → ${y1}`);
  await follows("анатомію вимкнено");
  await page.evaluate(() => window.fv.setOptions({ els: true }));
  near((await st()).y, y0, 1, "анатомію повернуто");
  await follows("анатомію повернуто");
  await page.evaluate(() => window.fv.setOptions({ an: { data: false } }));
  await follows("шар даних вимкнено");
  await page.evaluate(() => window.fv.setOptions({ states: false }));
  /* Кадру стану немає в DOM-розкладці — стрілка веде на сам екран, а не висить там, де стан стояв. */
  const fb = await frameOf(page, "b"), e = await end();
  const onFrame = (Math.abs(e[0] - fb.x) <= 2 || Math.abs(e[0] - fb.r) <= 2) && e[1] >= fb.y - 2 && e[1] <= fb.b + 2
    || (Math.abs(e[1] - fb.y) <= 2 || Math.abs(e[1] - fb.b) <= 2) && e[0] >= fb.x - 2 && e[0] <= fb.r + 2;
  assert.ok(onFrame, `«Стани» вимкнено: кінець стрілки ${JSON.stringify(e)} не на кадрі екрана ${JSON.stringify(fb)}`);
  await page.close();
});

test("T10a: текст — текстом: pages.data, label ребра, when, імʼя елемента з розміткою не виконуються", async () => {
  const page = await open();
  await page.evaluate((evil) => {
    const raw = window.evilRaw(evil);
    raw.pages = { welcome: { data: [evil] } };
    window.show({ parsed: window.mkParsed(raw) });
    window.fv.setOptions({ els: true, an: { go: true, data: true } });
  }, EVIL);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.locator('#flow-root .fv-node[data-node="a"] .fv-els img, #flow-root .fv-node[data-node="a"] .fv-els b').count(), 0);
  assert.ok((await page.locator('#flow-root .fv-node[data-node="a"] .fv-els').textContent()).includes(EVIL));
  await page.evaluate((evil) => window.setDeps({ geoOf: (k) => Promise.resolve(k === "welcome" ? { v: 3, links: [], flow: { [evil]: { r: [1, 1, 5, 5], role: "inplace" } } } : null) }), EVIL);
  await page.evaluate((evil) => { const raw = window.evilRaw(evil); raw.pages = { welcome: { data: [evil] } }; window.show({ parsed: window.mkParsed(raw), scope: "evil-el2|f|1280" }); }, EVIL);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.__xss), undefined, "імʼя елемента з розміткою");
  assert.equal(await page.locator('#flow-root .fv-els img, #flow-root .fv-els b').count(), 0);
  assert.ok((await page.locator('#flow-root .fv-node[data-node="a"] .fv-ag[data-g="inplace"]').textContent()).includes(EVIL), "імʼя елемента — дослівно");
  await page.close();
});

test("T10a: елемент nowhere — не звичайний перехід: без data-e, з позначкою «нікуди не веде»", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  const row = page.locator('.fv-node[data-node="a"] .fv-row.nowhere');
  assert.equal(await row.count(), 1);
  assert.equal(await row.getAttribute("data-e"), null);
  assert.equal(await row.locator(".fv-tg").textContent(), "нікуди не веде");
  await page.close();
});

test("T10a: типово «Дані» й «Переходи» сховані, «Поля» видно; збережене налаштування перекриває типове", async () => {
  const page = await open();
  await withAnGeo(page);
  await showRaw(page, anRaw());
  await page.waitForTimeout(300);
  const gs = await groupsOf(page);
  assert.ok(!gs.includes("data") && !gs.includes("go"), JSON.stringify(gs));
  assert.ok(gs.includes("input"), JSON.stringify(gs));
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="data"], .fv-node[data-node="a"] .fv-ag[data-g="go"]').count(), 0);
  await page.evaluate(() => window.fv.setOptions({ an: { go: true } }));
  assert.ok((await groupsOf(page)).includes("go"), "збережене налаштування вмикає шар");
  await page.close();
});

/* ── Ревʼю T9: мультитач, злиття відповідей геометрії, проби мутантів ── */

const wheelAt = (page, dy, meta, dx = 0) => page.evaluate(([dy, meta, dx]) => document.querySelector("#flow-root").dispatchEvent(
  new WheelEvent("wheel", { deltaY: dy, deltaX: dx, metaKey: meta, clientX: 700, clientY: 400, bubbles: true, cancelable: true })), [dy, meta, dx]);
const edgeDs = (page) => page.evaluate(() => [...document.querySelectorAll(".fv-edges path.e")].map((p) => `${p.getAttribute("d")}|${p.parentNode.style.display}`));
/* Чи збігається те, що намальовано (можливо, лише зсувом шарів), із свіжим повним малюванням: `setOptions({})` → buildNodes → ver++. */
async function staleness(page) {
  const live = await edgeDs(page);
  await page.evaluate(() => window.fv.setOptions({}));
  const fresh = await edgeDs(page);
  return JSON.stringify(live) === JSON.stringify(fresh) ? null : { live, fresh };
}
const selEvents = (page) => page.evaluate(() => window.events.filter((e) => e.type === "select"));
const midOfEdge = (page, i) => page.evaluate((n) => {
  const p = document.querySelector(`.fv-edges g[data-e="${n}"] .fv-hit`), q = p.getPointAtLength(p.getTotalLength() / 2), m = p.getScreenCTM();
  return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
}, i);
const T9_EDGES = [{ from: "a", to: "b#s1", kind: "when", when: "x" }, { from: "b#s1", to: "b", kind: "back" }, { from: "a", to: "b", label: "L", kind: "branch" }];

test("T9 ревʼю: мультитач — другий палець не перекриває перший: ні вибору під ним, ні пана, ні скидання жесту", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const a = await frameOf(page, "a");
  const fire = (steps) => page.evaluate((st) => {
    const root = document.querySelector("#flow-root");
    const na = document.querySelector('.fv-node[data-node="a"] > .fv-frame');
    const tgt = { na, root };
    for (const [type, id, x, y, t] of st) tgt[t].dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, steps);
  const x = a.x + 50, y = a.y + 50;
  await fire([["pointerdown", 1, x, y, "na"], ["pointerup", 1, x, y, "na"]]);     // a вибрано
  assert.equal(await page.locator('.fv-node[data-node="a"].sel').count(), 1);
  await page.evaluate(() => { window.events.length = 0; });
  /* Палець 1 лежить на a, палець 2 торкається тла, палець 1 піднято: вибір лишається a (а не тло, що під пальцем 2). */
  await fire([["pointerdown", 1, x, y, "na"], ["pointerdown", 2, 700, 880, "root"], ["pointerup", 1, x, y, "root"]]);
  assert.deepEqual(await selEvents(page), [], "палець 2 не мусить знімати вибір");
  assert.equal(await page.locator('.fv-node[data-node="a"].sel').count(), 1);
  /* Рух і відпускання ЧУЖОГО пальця не пан і не кінець жесту. */
  await fire([["pointerdown", 1, 700, 880, "root"], ["pointerdown", 2, 300, 300, "root"], ["pointermove", 2, 500, 500, "root"]]);
  const before = await cam(page);
  assert.deepEqual(await cam(page), before);
  await fire([["pointerup", 2, 500, 500, "root"]]);
  assert.notEqual(await page.evaluate(() => window.fv.pointerTarget()), null, "палець 2 відпущено — жест пальця 1 живий");
  await fire([["pointermove", 1, 790, 880, "root"]]);
  const after = await cam(page);
  assert.ok(Math.abs(after.x - before.x - 90) <= 1, `палець 1 панорамує на 90: ${before.x} → ${after.x}`);
  await fire([["pointerup", 1, 790, 880, "root"]]);
  assert.equal(await page.evaluate(() => window.fv.pointerTarget()), null);
  await page.close();
});

test("T9 ревʼю: зум у кадрах — стрілки збігаються зі свіжим малюванням (швидкий шлях не діє, коли змінився масштаб)", async () => {
  const page = await open();
  await showRaw(page, rawT9(T9_EDGES));
  for (let i = 0; i < 4; i++) await wheelAt(page, -20, true);
  assert.equal(await staleness(page), null);
  await page.close();
});

test("T9 ревʼю: перетин схема↔кадри колесом — стрілки збігаються зі свіжим малюванням (t у швидкому шляху)", async () => {
  const page = await open();
  await showRaw(page, rawT9(T9_EDGES));
  const t0 = await page.evaluate(() => document.querySelector(".fv-world").style.getPropertyValue("--t"));
  for (let i = 0; i < 12; i++) await wheelAt(page, 40, true);
  assert.notEqual(await page.evaluate(() => document.querySelector(".fv-world").style.getPropertyValue("--t")), t0, "морф справді відбувся");
  assert.equal(await staleness(page), null);
  await page.close();
});

test("T9 ревʼю: великий зсув (понад запас) не лишає сховані ребра сховани́ми — швидкий шлях має межу PAN_FAST", async () => {
  const page = await open();
  const nodes = Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, page: ["welcome", "signup", "home", "long", "signup-taken"][i], pos: { col: i * 4, row: 0 } }));
  await showRaw(page, rawT9(Array.from({ length: 4 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })), nodes));
  for (let i = 0; i < 20; i++) await wheelAt(page, -30, true);
  const hidden = (await edgeDs(page)).map((x) => x.endsWith("|none"));
  assert.ok(hidden.some(Boolean), `передумова: до зсуву якесь ребро сховане за запасом ${JSON.stringify(hidden)}`);
  await wheelAt(page, 0, false, -1500);
  const after = (await edgeDs(page)).map((x) => x.endsWith("|none"));
  assert.notDeepEqual(after, hidden, "зсув на 1500 px відкрив інші ребра — це повне малювання, а не зсув шару");
  assert.equal(await staleness(page), null);
  await page.close();
});

test("T9 ревʼю: перетягування понад поріг не вибирає; клік після перетягування — вибирає; права й середня кнопки не вибирають", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const f = await frameOf(page, "a");
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.move(f.x + 50, f.y + 50); await page.mouse.down(); await page.mouse.move(f.x + 90, f.y + 50, { steps: 5 }); await page.mouse.up();
  assert.deepEqual(await selEvents(page), [], "перетягування — це пан, а не клік");
  await page.mouse.click(f.x + 90, f.y + 50, { button: "right" });
  await page.mouse.click(f.x + 90, f.y + 50, { button: "middle" });
  assert.deepEqual(await selEvents(page), [], "права й середня кнопки");
  const f2 = await frameOf(page, "a");
  await page.mouse.click(f2.x + 50, f2.y + 50);
  assert.equal((await selEvents(page)).length, 1, "наступний клік — звичайний вибір (перетягування не лишило жест «поза кліком»)");
  await page.close();
});

test("T9 ревʼю: подвійний клік по sub — лише по тому самому вузлу й поруч; повторний клік по вибраному onSelect не кличе", async () => {
  const page = await open();
  await page.evaluate(() => window.show({}));
  const c = await rectOf(page, '.fv-node[data-node="x"] > .fv-sub-card'), a = await frameOf(page, "a");
  const opens = () => page.evaluate(() => window.events.filter((e) => e.type === "openFlow").length);
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.click(a.x + 20, a.y + 20); await page.mouse.click(c.x + 20, c.y + 20);
  assert.equal(await opens(), 0, "два кліки по різних вузлах — не подвійний");
  await page.waitForTimeout(450);
  await page.mouse.click(c.x + 5, c.y + 5); await page.mouse.click(c.x + c.w - 5, c.y + c.h - 5);
  assert.equal(await opens(), 0, "два кліки далеко один від одного — не подвійний");
  await page.waitForTimeout(450);
  await page.evaluate(() => { window.events.length = 0; });
  await page.mouse.click(c.x + 20, c.y + 20);
  assert.equal((await selEvents(page)).length, 0, "x уже вибраний (попередній клік): onSelect не повторюється");
  await page.close();
});

test("T9 ревʼю: два кліки в одній точці, але по різних цілях (ребро, потім sub), — не подвійний клік по sub", async () => {
  const page = await open();
  await page.evaluate(() => window.show({}));
  const c = await rectOf(page, '.fv-node[data-node="x"] > .fv-sub-card');
  await page.evaluate(([x, y]) => {
    window.events.length = 0;
    const click = (el) => { for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })); };
    click(document.querySelector('.fv-edges g[data-e="4"] .fv-hit'));          // b → x: ребро
    click(document.querySelector('.fv-node[data-node="x"] > .fv-sub-card'));   // тут же, за 0 мс, — інша ціль
  }, [c.x + 30, c.y + 30]);
  assert.equal(await page.evaluate(() => window.events.filter((e) => e.type === "openFlow").length), 0, "інший ключ цілі — не подвійний клік");
  await page.close();
});

for (const [name, edge, tMap, want] of [
  ["маркер жесту", { from: "a", to: "b", gesture: "context", label: "L" }, (k) => (k === "fvGestureContext" ? "RMB" : k), /RMB/],
  ["умова", { from: "a", to: "b", kind: "when", when: "q" }, (k, ...a) => (k === "fvWhen" ? `IF ${a[0]}` : k), /IF q/],
]) {
  test(`T9 ревʼю: підпис ребра перебудовується зі зміною мови (${name} — переклад входить у підпис ребер)`, async () => {
    const page = await open();
    const raw = rawT9([edge]);
    await showRaw(page, raw, { scope: "lang|f|1280" });
    const t0 = await page.locator(".fv-lbl").first().textContent();
    await page.evaluate((src) => window.setDeps({ t: eval(`(${src})`) }), tMap.toString());
    await showRaw(page, raw, { scope: "lang|f|1280" });
    const t1 = await page.locator(".fv-lbl").first().textContent();
    assert.notEqual(t0, t1);
    assert.match(t1, want);
    await page.close();
  });
}

test("T9 ревʼю: пізня відповідь геометрії не затирає свіжішу (номер запиту)", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.__res = [];
    window.setDeps({ geoOf: (k) => (k !== "welcome" ? Promise.resolve(null) : new Promise((r) => window.__res.push(r))) });
  });
  const raw = rawT9([{ from: "a", to: "b", el: "next" }]);
  await showRaw(page, raw, { scope: "seq|f|1280" });
  await showRaw(page, raw, { scope: "seq|f|1280" });
  const old = { v: 3, flow: { next: { r: [100, 100, 100, 50], role: "" } }, links: [] }, nw = { v: 3, flow: { next: { r: [1000, 100, 200, 50], role: "" } }, links: [] };
  await page.evaluate((g) => window.__res[1](g), nw);
  await page.waitForTimeout(80);
  const d1 = await edgeDs(page);
  await page.evaluate((g) => window.__res[0](g), old);
  await page.waitForTimeout(80);
  assert.deepEqual(await edgeDs(page), d1, "стара відповідь затерла нову");
  await page.close();
});

test("T9 ревʼю: гістерезис ховера діє й над кадром стану", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }]));
  const st = await rectOf(page, '.fv-state[data-ref="b#s1"] > .fv-frame');
  await page.mouse.move(st.x + st.w / 2, st.y + st.h / 2, { steps: 2 });
  await page.waitForSelector('.fv-state[data-ref="b#s1"].hov');
  await page.mouse.move(st.x + st.w / 2, st.b + 30, { steps: 4 });
  assert.equal(await page.locator('.fv-state[data-ref="b#s1"].hov').count(), 1, "30 px під кадром стану — ховер лишається");
  await page.close();
});

test("T9 ревʼю: вибране ребро не тьмяніє, коли ховериш інше; ховер ребра гасить ховер вузла (onHover(null))", async () => {
  const page = await open();
  await showRaw(page, rawT9([{ from: "a", to: "b" }, { from: "a", to: "b#s1" }]));
  const p0 = await midOfEdge(page, 0);
  await page.mouse.click(p0.x, p0.y);
  const p1 = await midOfEdge(page, 1);
  await page.mouse.move(p1.x, p1.y, { steps: 3 });
  await page.waitForSelector('.fv-edges g[data-e="1"].hl');
  assert.equal(await page.locator('.fv-edges g[data-e="0"].dim').count(), 0, "вибране ребро не мусить тьмяніти");
  assert.equal(await page.locator('.fv-edges g[data-e="0"].sel').count(), 1);
  await page.close();

  const pg = await open();
  await showRaw(pg, rawT9([{ from: "a", to: "b" }]));
  const a = await frameOf(pg, "a");
  await pg.mouse.move(a.x + 50, a.y + 50, { steps: 2 });
  await pg.waitForSelector('.fv-node[data-node="a"].hov');
  await pg.evaluate(() => { window.events.length = 0; });
  const m = await midOfEdge(pg, 0);
  await pg.mouse.move(m.x, m.y, { steps: 5 });
  await pg.waitForSelector('.fv-edges g[data-e="0"].hl');
  assert.equal(await pg.locator(".fv-node.hov").count(), 0, "ховер вузла знято, коли ховер перейшов на ребро");
  assert.deepEqual(await pg.evaluate(() => window.events.filter((e) => e.type === "hover")), [{ type: "hover", id: null }]);
  await pg.close();
});

test("T9 ревʼю: відповідь геометрії малюється в наступному кадрі, а не синхронно; рівна за вмістом (інший обʼєкт) нічого не перемальовує", async () => {
  const page = await open();
  const raw = rawT9([{ from: "a", to: "b", el: "next" }]);
  await page.evaluate(() => {
    window.__res = [];
    window.setDeps({ geoOf: (k) => (k !== "welcome" ? Promise.resolve(null) : new Promise((r) => window.__res.push(r))) });
  });
  await showRaw(page, raw, { scope: "co|f|1280" });
  const geo = () => ({ v: 3, flow: { next: { r: [1000, 100, 200, 50], role: "" } }, links: [] });
  const d0 = await edgeDs(page);
  const syncSame = await page.evaluate((g) => {
    window.__res[0](g);
    return Promise.resolve().then(() => Promise.resolve()).then(() => [...document.querySelectorAll(".fv-edges path.e")].map((p) => `${p.getAttribute("d")}|${p.parentNode.style.display}`));
  }, geo());
  assert.deepEqual(syncSame, d0, "до кадру rAF стрілка ще стара: відповіді не малюють синхронно");
  await page.waitForFunction((d) => JSON.stringify([...document.querySelectorAll(".fv-edges path.e")].map((p) => `${p.getAttribute("d")}|${p.parentNode.style.display}`)) !== d, JSON.stringify(d0));
  const d1 = await edgeDs(page);
  await page.evaluate(() => { window.__res.length = 0; });
  await showRaw(page, raw, { scope: "co|f|1280" });                   // той самий scope: камера та сама
  const mut = await page.evaluate(async (g) => {
    const p = document.querySelector(".fv-edges path.e");
    let n = 0;
    const mo = new MutationObserver((l) => { n += l.length; });
    mo.observe(p, { attributes: true });
    window.__res[0](g);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    mo.disconnect();
    return n;
  }, geo());
  assert.equal(mut, 0, "геометрія рівна за вмістом: стрілки не перемальовуються");
  assert.deepEqual(await edgeDs(page), d1);
  await page.close();
});

/* ── Ревʼю T10a: камера бачить зону під кадром, приїзд геометрії, шрифти, налаштування, зона кліку ── */

const topOf = (page, id) => page.evaluate((i) => parseFloat(document.querySelector(`.fv-node[data-node="${i}"]`).style.top), id);
const belowOf = (page, id) => page.evaluate((i) => document.querySelector(`.fv-node[data-node="${i}"] .fv-below`).offsetHeight, id);
/* Два ряди: екран `a` з даними, елементами й станом над екраном `b` (ребро a→b із кнопки `add`). */
const T10_RAW = { version: 3, pages: { welcome: { data: ["a", "b"] } }, flows: [{ id: "f", nodes: [
  { id: "a", page: "welcome", pos: { col: 0, row: 0 }, states: [{ id: "s1", page: "signup-taken" }] }, { id: "b", page: "signup", pos: { col: 0, row: 1 } }],
  edges: [{ from: "a", to: "b", el: "add" }] }] };
const endOnFrame = async (page, id, why) => {
  const p = await ptsOf(page, 0), e = p[p.length - 1], fb = await frameOf(page, id);
  const onSide = (Math.abs(e[0] - fb.x) <= 2 || Math.abs(e[0] - fb.r) <= 2) && e[1] >= fb.y - 2 && e[1] <= fb.b + 2
    || (Math.abs(e[1] - fb.y) <= 2 || Math.abs(e[1] - fb.b) <= 2) && e[0] >= fb.x - 2 && e[0] <= fb.r + 2;
  assert.ok(onSide, `${why}: кінець стрілки ${JSON.stringify(e)} не на межі кадру ${JSON.stringify(fb)}`);
};

test("T10a ревʼю: fit() вписує й зону під кадром — низ анатомії й нижнього стану в межах екрана", async () => {
  const page = await open({ width: 1600, height: 1000 });
  await withShots(page); await withAnGeo(page);
  const raw = { version: 3, pages: { welcome: { data: ["a", "b"] } }, flows: [{ id: "f", nodes: [
    { id: "a", page: "welcome", pos: { col: 0, row: 0 }, states: [{ id: "s1", page: "signup-taken" }, { id: "s2", page: "home" }] }], edges: [] }] };
  await showAn(page, raw);
  await page.evaluate(() => window.fv.fit());
  const r = await page.evaluate(() => {
    const root = document.querySelector("#flow-root").getBoundingClientRect();
    const rel = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { t: b.top - root.top, b: b.bottom - root.top, l: b.left - root.left, r: b.right - root.left }; };
    return { H: root.height, W: root.width, t: parseFloat(document.querySelector(".fv-world").style.getPropertyValue("--t")),
      head: rel('.fv-node[data-node="a"] > .fv-head'), els: rel('.fv-node[data-node="a"] .fv-els'),
      s1: rel('.fv-state[data-ref="a#s1"] > .fv-frame'), s2: rel('.fv-state[data-ref="a#s2"] > .fv-frame') };
  });
  assert.equal(r.t, 1, "один екран на 1600×1000 вписується в кадрах");
  for (const k of ["els", "s1", "s2"]) assert.ok(r[k].b <= r.H && r[k].t >= 0, `${k} у межах екрана: ${JSON.stringify(r[k])} (висота ${r.H})`);
  assert.ok(r.s2.r <= r.W && r.head.l >= 0, `рядок станів по ширині в межах екрана: ${JSON.stringify(r)}`);
  await page.close();
});

test("T10a ревʼю: fit() вписує й ширину рядка станів, коли він ширший за вузол", async () => {
  const page = await open({ width: 1600, height: 1000 });
  await withShots(page);
  const pg = ["signup-taken", "home", "long", "signup", "welcome"];
  const raw = { version: 3, flows: [{ id: "f", nodes: [
    { id: "a", page: "welcome", pos: { col: 0, row: 0 }, states: pg.map((p, i) => ({ id: "s" + i, page: p })) }], edges: [] }] };
  await showRaw(page, raw);
  await page.evaluate(() => window.fv.fit());
  const r = await page.evaluate(() => {
    const root = document.querySelector("#flow-root").getBoundingClientRect();
    const last = document.querySelector('.fv-state[data-ref="a#s4"] > .fv-frame').getBoundingClientRect();
    return { W: root.width, right: last.right - root.left, left: last.left - root.left, t: parseFloat(document.querySelector(".fv-world").style.getPropertyValue("--t")) };
  });
  assert.equal(r.t, 1, "вписано в кадрах");
  assert.ok(r.right <= r.W && r.left >= 0, `останній стан у межах екрана: ${JSON.stringify(r)}`);
  await page.close();
});

test("T10a ревʼю: геометрія, що приїхала ПІСЛЯ show(), збільшує «під кадром», опускає наступний ряд і переприв'язує стрілку (без setOptions)", async () => {
  const page = await open();
  await withShots(page);
  await page.evaluate((g) => window.setDeps({ geoOf: (k) => (/^welcome/.test(k) ? new Promise((r) => setTimeout(() => r(g), 120)) : Promise.resolve(null)) }), AN_GEO);
  await showRaw(page, T10_RAW);
  const b0 = await belowOf(page, "a"), y0 = await topOf(page, "b");
  await page.waitForFunction(([h]) => document.querySelector('.fv-node[data-node="a"] .fv-els .fv-row'), [0], { timeout: 3000 });
  await page.waitForTimeout(60);
  const b1 = await belowOf(page, "a"), y1 = await topOf(page, "b");
  assert.ok(b1 > b0 + 40, `анатомія з'явилась — «під кадром» виросло: ${b0} → ${b1}`);
  assert.ok(y1 - y0 >= b1 - b0 - 1, `ряд b опустився на приріст: ${y0} → ${y1}`);
  const a = await topOf(page, "a");
  assert.ok(y1 - (a + 800 + b1) >= 300, "між низом зони a і кадром b лишається зазор рядів");
  await endOnFrame(page, "b", "стрілка йде за переставленим кадром b");
  await page.close();
});

test("T10a ревʼю: шрифти догрузились (loadingdone) — висота «під кадром» перемірюється, ряди й стрілки переставляються", async () => {
  const page = await open();
  await withShots(page); await withAnGeo(page);
  await showRaw(page, T10_RAW);
  await page.waitForFunction(() => document.querySelector('.fv-node[data-node="a"] .fv-els .fv-row'));
  await page.waitForTimeout(80);
  const b0 = await belowOf(page, "a"), y0 = await topOf(page, "b");
  await endOnFrame(page, "b", "до зміни");
  /* «Догрузився шрифт»: рядки анатомії стали вищими, а подія полотну прийшла від FontFaceSet. */
  await page.evaluate(() => {
    const st = document.createElement("style"); st.id = "fonts-fake"; st.textContent = ".fv-row{height:3.4em !important}";
    document.head.append(st);
    document.fonts.dispatchEvent(new Event("loadingdone"));
  });
  await page.waitForFunction((b) => document.querySelector('.fv-node[data-node="a"] .fv-below').offsetHeight > b + 30 && true, b0);
  await page.waitForFunction((y) => parseFloat(document.querySelector('.fv-node[data-node="b"]').style.top) > y + 30, y0);
  await endOnFrame(page, "b", "після догрузки шрифтів");
  await page.close();
});

test("T10a ревʼю: відповідь геометрії одного екрана перемальовує анатомію лише його, а не всіх (без O(N²))", async () => {
  const page = await open({ width: 1600, height: 1000 });
  await page.evaluate(() => {
    window.__res = new Map();
    window.setDeps({ geoOf: (k) => new Promise((r) => window.__res.set(k, r)) });
  });
  await showChain(page, 40, 1280, "own|f|1280");
  await page.evaluate(() => { for (const r of window.__res.values()) r(null); window.__res.clear(); });
  await page.waitForTimeout(100);
  await showChain(page, 40, 1280, "own|f|1280");                    // ті самі ключі: кеш уже має null
  const calls = await page.evaluate(async () => {
    const first = [...window.__res.keys()][0];
    let n = 0; const orig = JSON.stringify;
    JSON.stringify = function (...a) { n++; return orig.apply(this, a); };
    try {
      for (const [k, r] of window.__res) r(k === first ? { v: 3, links: [], flow: { q: { r: [1, 1, 5, 5], role: "input" } } } : null);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    } finally { JSON.stringify = orig; }
    return { n, rows: document.querySelectorAll(".fv-els .fv-row").length };
  });
  assert.equal(calls.rows, 1, "геометрія приїхала до одного екрана — рядок лише в ньому");
  assert.ok(calls.n <= 6, `перемальовано лише власника ключа (підписів моделі: ${calls.n}), а не всі 40`);
  await page.close();
});

test("T10a ревʼю: налаштування — білий список: ворожий збережений JSON ігнорується; нерозпізнані значення не міняють нічого; options() — копія", async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => localStorage.setItem("dc-flow-opt", '{"__proto__":{"states":false,"zz":1},"constructor":{"x":1},"an":[1],"states":"no","evil":"<b>","els":null}'));
  await page.goto(`${base}/tests/live/fixtures/flow-view.html`);
  await page.waitForFunction(() => window.fv && window.show);
  const r = await page.evaluate(() => { const o = window.fv.options(); return { o, proto: Object.getPrototypeOf(o) === Object.prototype, zz: "zz" in o, keys: Object.keys(o).sort() }; });
  assert.deepEqual(r.o, { states: true, els: true, back: false, nav: false, an: { data: false, input: true, go: false, inplace: true, exit: true } });
  assert.equal(r.proto, true);
  assert.equal(r.zz, false, "__proto__ зі збереженого не потрапляє в прототип");
  assert.deepEqual(r.keys, ["an", "back", "els", "nav", "states"]);
  await page.evaluate(() => window.fv.setOptions({ an: { go: "yes", data: 1, input: null }, states: "false", zzz: { a: 1 }, evil: 1, constructor: { a: 1 } }));
  const o2 = await page.evaluate(() => window.fv.options());
  assert.equal(o2.an.go, false, "не булеве значення не вмикає шар");
  assert.equal(o2.an.data, false);
  assert.equal(o2.an.input, true);
  assert.equal(o2.states, true);
  assert.equal(await page.evaluate(() => "zzz" in window.fv.options() || "evil" in window.fv.options()), false);
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem("dc-flow-opt")));
  assert.deepEqual(Object.keys(stored).sort(), ["an", "back", "els", "nav", "states"], "у сховище йдуть лише відомі ключі");
  /* options() віддає копію: правка результату не чіпає внутрішній стан */
  const iso = await page.evaluate(() => { const o = window.fv.options(); o.an.data = true; o.states = false; o.extra = 1; return window.fv.options(); });
  assert.deepEqual(iso, o2);
  await page.close();
});

test("T10a ревʼю: зона кліку — рядки анатомії клікабельні лише на кадрах повністю; у схемі й на проміжному t нічого не перехоплюють", async () => {
  const page = await open({ width: 1600, height: 1000 });
  await withShots(page); await withAnGeo(page);
  await showAn(page);
  await page.evaluate(() => window.fv.fit());
  const stageCls = () => page.evaluate(() => document.querySelector(".fv-stage").className);
  const pe = () => page.evaluate(() => {
    const out = {};
    for (const [k, sel] of [["edge", ".fv-node[data-node=a] .fv-row[data-e]"], ["plain", ".fv-node[data-node=a] .fv-row:not([data-e])"], ["tg", ".fv-node[data-node=a] .fv-tg[data-flow]"]]) {
      const el = document.querySelector(sel);
      out[k] = el ? getComputedStyle(el).pointerEvents : null;
    }
    return out;
  });
  assert.match(await stageCls(), /at-frames/);
  assert.deepEqual(await pe(), { edge: "auto", plain: "none", tg: "auto" }, "кадри: рядок із ребром клікабельний, без ребра — ні");
  /* Центр шапки групи й чипа даних: елемент під указівником — полотно, а не анатомія (вона не ловить нічого, крім рядків). */
  const under = await page.evaluate(() => {
    const out = {};
    for (const [k, sel] of [["head", ".fv-node[data-node=a] .fv-ah"], ["chip", ".fv-node[data-node=a] .fv-chip"]]) {
      const r = document.querySelector(sel).getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      out[k] = { inEls: !!el?.closest(".fv-els"), cls: el?.className ?? null };
    }
    return out;
  });
  assert.equal(under.head.inEls, false, JSON.stringify(under));
  assert.equal(under.chip.inEls, false, JSON.stringify(under));
  /* Проміжний морф: рядки вже напівпрозорі, але клікабельними ще не стали. */
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 800, box.y + 500);
  let mid = false;
  for (let k = 0; k < 80 && !mid; k++) {
    await wheelAt(page, 6, true);
    mid = !/at-frames|at-schema/.test(await stageCls());
  }
  assert.ok(mid, "дійшли до проміжного t");
  assert.deepEqual(await pe(), { edge: "none", plain: "none", tg: "none" }, "проміжний t");
  for (let k = 0; k < 120 && !/at-schema/.test(await stageCls()); k++) await wheelAt(page, 40, true);
  assert.match(await stageCls(), /at-schema/);
  assert.deepEqual(await pe(), { edge: "none", plain: "none", tg: "none" }, "схема");
  await page.close();
});

test("T10a ревʼю: show() у прихований root (display:none) — після появи вимірюється «під кадром» і ряди стоять із зазором", async () => {
  const page = await open();
  await withShots(page); await withAnGeo(page);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await showRaw(page, T10_RAW);
  await page.waitForTimeout(100);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => document.querySelector('.fv-node[data-node="a"] .fv-below')?.offsetHeight > 100, null, { timeout: 3000 });
  const below = await belowOf(page, "a"), a = await topOf(page, "a"), b = await topOf(page, "b");
  assert.ok(below > 100, `після появи міряється: ${below}`);
  assert.ok(b - (a + 800 + below) >= 300, `зазор рядів після появи: a=${a} b=${b} below=${below}`);
  await page.close();
});

test("T10a ревʼю: повторний show() із тими самими даними лишає ті самі DOM-вузли рядків анатомії (дифимо, не перебудовуємо)", async () => {
  const page = await open();
  await withShots(page); await withAnGeo(page);
  await showAn(page);
  await page.evaluate(() => { window.__row = document.querySelector(".fv-node[data-node=a] .fv-row[data-e]"); window.__ag = document.querySelector(".fv-node[data-node=a] .fv-ag"); });
  assert.equal(await page.evaluate(() => !!window.__row), true);
  await showRaw(page, anRaw(), { scope: "it1|f|1280" });
  await showRaw(page, anRaw(), { scope: "it1|f|1280" });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.__row === document.querySelector(".fv-node[data-node=a] .fv-row[data-e]")), true, "рядок — той самий елемент");
  assert.equal(await page.evaluate(() => window.__ag === document.querySelector(".fv-node[data-node=a] .fv-ag")), true, "група — та сама");
  await page.close();
});

test("T10a ревʼю: ховер на рядок анатомії підсвічує його (hl), клік — вибирає (sel); лічильник групи даних — кількість чипів", async () => {
  const page = await open({ width: 1600, height: 1000 });
  await withShots(page); await withAnGeo(page);
  await showAn(page);
  await page.evaluate(() => window.fv.fit());
  const row = '.fv-node[data-node="a"] .fv-row[data-e="0"]';
  const r = await rectOf(page, row);
  await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2, { steps: 3 });
  await page.waitForSelector(`${row}.hl`);
  assert.equal(await page.locator(`${row}.sel`).count(), 0);
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  await page.waitForSelector(`${row}.sel`);
  assert.deepEqual(await page.evaluate(() => window.events.filter((e) => e.type === "select").pop()?.sel), { type: "edge", id: 0 });
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="data"] .fv-ah i').textContent(), "2", "дві сутності даних — лічильник «2»");
  assert.equal(await page.locator('.fv-node[data-node="a"] .fv-ag[data-g="data"] .fv-chip').count(), 2);
  await page.close();
});

/* ── T10b: довгі сторінки й меню «Показати» ── */

/* Екран `a` на сторінці `long` (знімок 1280×H), поруч у ряду `b`; ребро a→b іде з кнопки `next`. Додаткові вузли — `more`. */
const longRaw = (more = [], edges = [{ from: "a", to: "b", el: "next" }]) => ({ version: 3, flows: [{ id: "f",
  nodes: [{ id: "a", page: "long", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 1, row: 0 } }, ...more], edges }] });
const longDeps = (page, h = 2400, geo = null) => page.evaluate(([px, h, geo]) => window.setDeps({
  shotSrc: (k) => (k === "long" || k === "home" ? `/__stub/1280x${h}.png` : px),
  shotSize: (k) => ({ w: 1280, h: k === "long" || k === "home" ? h : 800 }),
  geoOf: (k) => Promise.resolve(k === "long" ? geo : null) }), [PX, h, geo]);
const NEXT_AT = (top) => ({ v: 3, flow: { next: { r: [100, top, 200, 50], role: "" } }, links: [] });
const moreOf = (id = "a") => `.fv-node[data-node="${id}"] .fv-more`;
const frameSel = (id = "a") => `.fv-node[data-node="${id}"] > .fv-frame`;
const waitH = (page, id, h) => page.waitForFunction(([sel, h]) => Math.abs(document.querySelector(sel).getBoundingClientRect().height - h) < 2, [frameSel(id), h], { timeout: 4000 });
const storedFull = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const openLong = async (scope, { h = 2400, geo = null, raw = longRaw(), viewport = { width: 1600, height: 1500 } } = {}) => {
  const page = await open(viewport);
  await longDeps(page, h, geo);
  await showRaw(page, raw, { scope });
  return page;
};

test("T10b: довгий кадр — плашка «Уся сторінка · 2400 px»; клік розгортає на повну висоту, «Згорнути» повертає; вибір вузла не міняється", async () => {
  const page = await openLong("lp1|f|1280");
  const more = page.locator(moreOf());
  await more.waitFor();
  assert.equal((await more.textContent()).trim(), "Уся сторінка · 2400 px");
  assert.equal(await page.locator(moreOf("b")).count(), 0, "короткий кадр плашки не має");
  const s = (await cam(page)).s;
  near((await frameOf(page, "a")).h, 800 * s, 1.5, "згорнутий кадр = перший екран");
  await page.evaluate(() => { window.events.length = 0; });
  await more.click();
  await waitH(page, "a", 2400 * s);
  assert.equal((await more.textContent()).trim(), "Згорнути");
  assert.equal((await selEvents(page)).length, 0, "клік по плашці не вибирає вузол");
  await more.click();
  await waitH(page, "a", 800 * s);
  assert.equal((await more.textContent()).trim(), "Уся сторінка · 2400 px");
  await page.close();
});

test("T10b: поріг довгої сторінки — вище FOLD + 24 px; 820 px — звичайна, 830 px — довга", async () => {
  for (const [h, long] of [[820, false], [830, true]]) {
    const page = await openLong(`th${h}|f|1280`, { h });
    await page.waitForTimeout(150);
    assert.equal(await page.locator(moreOf()).count(), long ? 1 : 0, `висота ${h}`);
    await page.close();
  }
});

test("T10b: розгортання зсуває ряд нижче рівно на приріст висоти й резервує місце під анатомією", async () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "long", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 0, row: 1 } }], edges: [] }] };
  const page = await openLong("lp2|f|1280", { raw });
  await page.locator(moreOf()).waitFor();
  const t0 = (await topOf(page, "b")) - (await topOf(page, "a"));
  await page.locator(moreOf()).click();
  await page.waitForFunction(([t0]) => {
    const top = (i) => parseFloat(document.querySelector(`.fv-node[data-node="${i}"]`).style.top);
    return Math.abs(top("b") - top("a") - t0 - 1600) < 0.6;
  }, [t0], { timeout: 4000 });
  const below = await belowOf(page, "a"), fr = await frameOf(page, "a"), bb = await rectOf(page, '.fv-node[data-node="a"] .fv-below');
  near(bb.y, fr.b, 1.5, "«під кадром» починається під розгорнутим кадром");
  assert.ok(below >= 0);
  await page.close();
});

test("T10b: розгорнутість переживає show() і перезавантаження (dc-flow-full:<ітерація>:<флоу> — список вузлів)", async () => {
  const page = await openLong("keep|f|1280");
  await page.locator(moreOf()).click();
  await waitH(page, "a", 2400 * (await cam(page)).s);
  assert.deepEqual(JSON.parse(await storedFull(page, "dc-flow-full:keep:f")), ["a"]);
  await showRaw(page, longRaw(), { scope: "keep|f|1280" });
  await page.waitForTimeout(150);
  near((await frameOf(page, "a")).h, 2400 * (await cam(page)).s, 1.5, "show() не згорнув");
  await page.reload();
  await page.waitForFunction(() => window.fv && window.show);
  await longDeps(page);
  await showRaw(page, longRaw(), { scope: "keep|f|1280" });
  await page.waitForFunction((sel) => document.querySelector(sel)?.classList.contains("full"), ".fv-node[data-node=a]", { timeout: 4000 });
  await showRaw(page, longRaw(), { scope: "other|f|1280" });
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".fv-node[data-node=a].full").count(), 0, "інша ітерація — окремий список");
  await page.close();
});

test("flow-2c fix2-4: `deps.scope` (простір:задача) входить у ключ dc-flow-full — дві задачі з однаковою ітерацією й флоу не ділять список розгорнутих", async () => {
  const page = await openLong("keep|f|1280");
  await page.evaluate(() => window.setDeps({ scope: () => "sp:taskA" }));
  await showRaw(page, longRaw(), { scope: "keep|f|1280" });                      // ключ змінився (з'явився простір:задача) — список читається наново
  await page.locator(moreOf()).click();
  await waitH(page, "a", 2400 * (await cam(page)).s);
  assert.deepEqual(JSON.parse(await storedFull(page, "dc-flow-full:sp:taskA:keep:f")), ["a"]);
  assert.equal(await storedFull(page, "dc-flow-full:keep:f"), null, "без задачі в ключі — той самий старий ключ не пишеться");
  await page.evaluate(() => window.setDeps({ scope: () => "sp:taskB" }));
  await showRaw(page, longRaw(), { scope: "other|f|1280" });
  await showRaw(page, longRaw(), { scope: "keep|f|1280" });
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".fv-node[data-node=a].full").count(), 0, "інша задача з тією ж ітерацією й флоу не успадкувала список");
  assert.equal(await storedFull(page, "dc-flow-full:sp:taskB:keep:f"), null);
  await page.close();
});

test("T10b: збережене розгортання — не довірене: не масив, не рядки й порожні значення ігноруються", async () => {
  const page = await open({ width: 1600, height: 1500 });
  await longDeps(page);
  for (const [raw, full] of [['{"a":true}', false], ['["a",5,{"x":1},null]', true], ["{{", false], ['["__proto__"]', false]]) {
    const errs = [];
    const onErr = (e) => errs.push(e.message);
    page.on("pageerror", onErr);
    await page.evaluate((r) => localStorage.setItem("dc-flow-full:hs:f", r), raw);
    await showRaw(page, longRaw(), { scope: "hs|f|1280" });       // ключ зберігання — ітерація «hs»: перший show() з неї читає
    await page.waitForTimeout(200);
    assert.equal((await page.locator(".fv-node[data-node=a].full").count()) === 1, full, raw);
    assert.deepEqual(errs, [], raw);
    page.off("pageerror", onErr);
    await page.evaluate(() => localStorage.removeItem("dc-flow-full:hs:f"));
    await showRaw(page, longRaw(), { scope: "zz|f|1280" });
  }
  await page.close();
});

test("T10b: елемент-джерело ребра нижче 760 px — кадр розгорнуто відразу; на 760 і вище — згорнуто", async () => {
  for (const [top, full] of [[900, true], [761, true], [760, false], [700, false]]) {
    const page = await openLong(`au${top}|f|1280`, { geo: NEXT_AT(top) });
    await page.waitForTimeout(250);
    assert.equal(await page.locator(`.fv-node[data-node=a].full`).count(), full ? 1 : 0, `елемент на ${top}`);
    assert.equal(await page.locator(moreOf()).count(), 1);
    await page.close();
  }
});

test("T10b: авторозгортання — лише для ребра, що виходить із ЦЬОГО екрана й з відомого елемента", async () => {
  const raw = longRaw([], [{ from: "b", to: "a", el: "next" }, { from: "a", to: "b", el: "ghost" }, { from: "a", to: "b" }]);
  const page = await openLong("au-no|f|1280", { geo: NEXT_AT(1500), raw });
  await page.waitForTimeout(250);
  assert.equal(await page.locator(".fv-node[data-node=a].full").count(), 0);
  await page.close();
});

test("T10b: стрілка переприв'язується після розгортання і згортання: біля краю кадру з позначкою ↔ на самій кнопці", async () => {
  const page = await openLong("re|f|1280", { geo: NEXT_AT(1500) });
  await page.waitForFunction(() => document.querySelector(".fv-node[data-node=a].full"), null, { timeout: 4000 });
  const onButton = async (why) => {
    await camSettled(page);                            // авторозгортання перевписує камеру (політ ~520 мс): міряємо, коли вона стала
    const s = (await cam(page)).s;
    const fr = await frameOf(page, "a"), p = await startOf(page, 0);
    near(p[1], fr.y + 1525 * s, 2.5, `${why}: початок на кнопці (y)`);
    near(p[0], fr.x + 300 * s, 2.5, `${why}: початок на правому краї кнопки (x)`);
    assert.equal(await page.locator(".fv-edges circle.org.below").count(), 0, why);
  };
  await onButton("авторозгорнуто");
  await page.locator(moreOf()).click();
  await page.waitForFunction(() => document.querySelector(".fv-edges circle.org.below"), null, { timeout: 4000 });
  const s = (await cam(page)).s, fr = await frameOf(page, "a"), p = await startOf(page, 0);
  assert.ok(Math.abs(p[1] - fr.b) < 40 * s + 40, `згорнуто: початок біля нижнього краю кадру (${p[1]} проти ${fr.b})`);
  await page.locator(moreOf()).click();
  await page.waitForFunction(() => !document.querySelector(".fv-edges circle.org.below"), null, { timeout: 4000 });
  await onButton("розгорнуто вручну");
  await page.close();
});

test("T10b: fit() вписує повну висоту розгорнутого кадру", async () => {
  const page = await openLong("fit|f|1280");
  await page.locator(moreOf()).click();
  await waitH(page, "a", 2400 * (await cam(page)).s);
  await page.evaluate(() => window.fv.fit());
  const c = await cam(page), fr = await frameOf(page, "a");
  assert.ok(fr.h > 800 * c.s * 2, "кадр справді високий");
  assert.ok(fr.y >= 0 && fr.b <= c.H, `розгорнутий кадр у межах екрана: ${fr.y}…${fr.b} із ${c.H}`);
  await page.close();
});

test("T10b: плашка ловить указівник лише на кадрах повністю; у схемі й на проміжному t — ні; під її центром саме вона", async () => {
  const page = await openLong("pe|f|1280");
  const more = page.locator(moreOf());
  await more.waitFor();
  const pe = () => page.evaluate((s) => getComputedStyle(document.querySelector(s)).pointerEvents, moreOf());
  assert.equal(await pe(), "auto");
  const hit = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".fv-more"); }, moreOf());
  assert.equal(hit, true, "під центром плашки — вона");
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 800, box.y + 500);
  const stageCls = () => page.evaluate(() => document.querySelector(".fv-stage").className);
  let mid = false;
  for (let k = 0; k < 80 && !mid; k++) { await wheelAt(page, 6, true); mid = !/at-frames|at-schema/.test(await stageCls()); }
  assert.ok(mid, "проміжний t");
  assert.equal(await pe(), "none", "проміжний t");
  for (let k = 0; k < 120 && !/at-schema/.test(await stageCls()); k++) await wheelAt(page, 40, true);
  assert.equal(await pe(), "none", "схема");
  assert.equal(await page.evaluate((s) => getComputedStyle(document.querySelector(s)).visibility, moreOf()), "hidden", "у схемі плашку не видно");
  await page.close();
});

/* Меню «Показати». */
const legendOpen = async (page) => { await page.locator(".fv-show-btn").click(); await page.locator(".fv-legend").waitFor({ state: "visible" }); };
const lgBox = (page, k) => page.locator(`.fv-legend input[data-opt="${k}"], .fv-legend input[data-an="${k}"]`);

test("T10b: «Показати» відкриває легенду; клік по тлу її закриває; клік усередині не тягне полотно й не вибирає", async () => {
  const page = await open();
  assert.equal(await page.locator(".fv-legend").isVisible(), false, "закрита");
  await legendOpen(page);
  const before = await cam(page);
  const lb = await page.locator(".fv-legend").boundingBox();
  await page.mouse.move(lb.x + 20, lb.y + 12);
  await page.mouse.down(); await page.mouse.move(lb.x + 80, lb.y + 70, { steps: 4 }); await page.mouse.up();
  assert.deepEqual(await cam(page), before, "перетягування по легенді не панорамує");
  assert.equal(await page.locator(".fv-legend").isVisible(), true);
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.click(box.x + 40, box.y + box.height - 40);
  assert.equal(await page.locator(".fv-legend").isVisible(), false, "клік по тлу закрив");
  await page.close();
});

test("T10b: легенда — типові прапорці (Дані й Переходи вимкнені), чотири види ліній, три секції; тексти — з i18n", async () => {
  const page = await open();
  await legendOpen(page);
  const st = {};
  for (const k of ["states", "els", "data", "input", "go", "inplace", "exit"]) st[k] = await lgBox(page, k).isChecked();
  assert.deepEqual(st, { states: true, els: true, data: false, input: true, go: false, inplace: true, exit: true });
  assert.equal(await page.locator(".fv-legend .fv-lg-line").count(), 5);
  assert.deepEqual(await page.locator(".fv-legend .fv-lg-line").evaluateAll((l) => l.map((e) => e.textContent.trim())),
    ["Головний шлях", "Інші переходи", "Назад і скасування", "Ще не створено", "Буде прибрано"]);
  assert.deepEqual(await page.locator(".fv-legend h6").allTextContents(), ["Стрілки", "Шари", "Довгі сторінки"]);
  assert.equal((await page.locator(".fv-show-btn").textContent()).trim(), "Показати");
  await page.close();
});

test("T10b: шари легенди — «Поля» знімаються на всіх екранах; «Стани» ховає стани; «Анатомія екрана» гасить п'ять прапорців; усе переживає перезавантаження", async () => {
  const page = await open();
  await withAnGeo(page);
  await showAn(page);
  assert.ok((await groupsOf(page)).includes("input"));
  await legendOpen(page);
  await lgBox(page, "data").check(); await lgBox(page, "go").check();     // `showAn` ввімкнув їх через API; легенда має це показувати
  await lgBox(page, "input").uncheck();
  for (const id of ["a", "b"]) assert.ok(!(await groupsOf(page, id)).includes("input"), `екран ${id}`);
  assert.equal((await page.evaluate(() => window.fv.options())).an.input, false);
  await lgBox(page, "input").check();
  assert.ok((await groupsOf(page)).includes("input"));
  await lgBox(page, "states").uncheck();
  assert.equal(await page.locator(".fv-world.no-states").count(), 1);
  assert.equal(await page.locator(".fv-sts").first().evaluate((e) => getComputedStyle(e).display), "none");
  await lgBox(page, "states").check();
  await lgBox(page, "els").uncheck();
  assert.equal(await page.locator(".fv-els .fv-ag").count(), 0);
  assert.equal(await page.locator(".fv-lg-an.off").count(), 1, "п'ять прапорців погашено");
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem("dc-flow-opt")));
  assert.equal(stored.els, false);
  await page.reload();
  await page.waitForFunction(() => window.fv && window.show);
  await page.evaluate(() => window.show({}));
  await legendOpen(page);
  assert.equal(await lgBox(page, "els").isChecked(), false, "легенда читає збережене");
  await page.close();
});

test("T10b: «Згорнути всі» / «Розгорнути всі» діють на всі довгі кадри флоу, короткі не чіпають; список переживає show()", async () => {
  const raw = longRaw([{ id: "c", page: "home", pos: { col: 2, row: 0 } }]);
  const page = await openLong("all|f|1280", { raw, viewport: { width: 1800, height: 1500 } });
  await page.locator(moreOf("c")).waitFor();
  const s = (await cam(page)).s;
  await legendOpen(page);
  await page.getByRole("button", { name: "Розгорнути всі", exact: true }).click();
  await waitH(page, "a", 2400 * s); await waitH(page, "c", 2400 * s);
  near((await frameOf(page, "b")).h, 800 * s, 1.5, "короткий не змінився");
  assert.deepEqual(JSON.parse(await storedFull(page, "dc-flow-full:all:f")).sort(), ["a", "c"]);
  await showRaw(page, raw, { scope: "all|f|1280" });
  await page.waitForTimeout(150);
  near((await frameOf(page, "c")).h, 2400 * s, 1.5, "show() не згорнув");
  await page.getByRole("button", { name: "Згорнути всі", exact: true }).click();
  await waitH(page, "a", 800 * s); await waitH(page, "c", 800 * s);
  assert.deepEqual(JSON.parse(await storedFull(page, "dc-flow-full:all:f")), []);
  await page.close();
});

/* ───────── T11: мінікарта, клавіші, перетягування вузла ───────── */
const dgFace = (page, id) => page.locator(`.fv-node[data-node="${id}"] :is(.fv-frame,.fv-dec,.fv-term,.fv-sub-card)`).first();
const dgHead = (page, id) => page.locator(`.fv-node[data-node="${id}"] > .fv-head`);
const dgMid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const dgSaves = (page) => page.evaluate(() => window.events.filter((e) => e.type === "savePos"));
const dgClear = (page) => page.evaluate(() => { window.events.length = 0; });
async function dgDrag(page, from, to, { steps = 12, release = true } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  if (release) await page.mouse.up();
}
/** Камера на рівень «кадри» (s ≈ 0.3), `a` і `b` повністю в кадрі: колесо шле ті самі події, що й жест. */
async function dgFrames(page) {
  await page.evaluate(() => {
    const root = document.querySelector("#flow-root"), c = window.fv.camera();
    root.dispatchEvent(new WheelEvent("wheel", { deltaY: -Math.log(0.3 / c.s) / 0.005, metaKey: true, clientX: 720, clientY: 450, bubbles: true, cancelable: true }));
  });
  const a = await page.locator('.fv-node[data-node="a"]').boundingBox();
  await page.evaluate((dx) => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: -dx, bubbles: true, cancelable: true })), 60 - a.x);
  const c = await cam(page);
  assert.ok(Math.abs(c.s - 0.3) < 0.01, `s=${c.s}`);
  assert.equal(await page.locator(".fv-stage.at-frames").count(), 1, "рівень «кадри»");
}
/** Свій флоу з двома екранами в далеких колонках (порожні колонки між ними пропущено розкладкою). */
const dgSparse = (page) => page.evaluate(() => {
  const raw = structuredClone(window.BASE);
  const f = raw.flows[0];
  f.nodes = [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 7, row: 0 } }];
  f.edges = [{ from: "a", to: "b" }];
  window.show({ parsed: window.mkParsed(raw), scope: "sparse|f|1280" });
  window.fv.fit();
});

test("T11: перетягування екрана НА СХЕМІ (за картку) в зайняту клітинку — ОДИН onSavePos з обміном; вибору немає", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  assert.equal(await page.locator(".fv-stage.at-schema").count(), 1, "fit() фікстури лягає в схему");
  const A = dgMid(await dgFace(page, "a").boundingBox()), B = dgMid(await dgFace(page, "b").boundingBox());
  await dgClear(page);
  await dgDrag(page, B, A);
  const sv = await dgSaves(page);
  assert.equal(sv.length, 1, "обмін — ОДИН виклик, не два");
  assert.equal(sv[0].flowId, "f");
  assert.deepEqual(sv[0].changes, [{ nodeId: "b", cell: { col: 0, row: 0 } }, { nodeId: "a", cell: { col: 1, row: 0 } }]);
  assert.equal((await page.evaluate(() => window.events.filter((e) => e.type === "select"))).length, 0, "кінець перетягування не вибирає");
  await page.close();
});

test("T11: перетягування на рівні «кадри» — і за кадр, і за підпис; на тій самій клітинці — жодного виклику", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  const A = dgMid(await dgFace(page, "a").boundingBox()), B = dgMid(await dgFace(page, "b").boundingBox());
  await dgClear(page);
  await dgDrag(page, B, A);                                         // за кадр
  let sv = await dgSaves(page);
  assert.equal(sv.length, 1);
  assert.deepEqual(sv[0].changes, [{ nodeId: "b", cell: { col: 0, row: 0 } }, { nodeId: "a", cell: { col: 1, row: 0 } }]);
  await dgClear(page);
  const h = await dgHead(page, "a").boundingBox();
  await dgDrag(page, { x: h.x + 8, y: h.y + h.height / 2 }, B);        // за підпис (на кадрах він видимий і ловить указівник)
  sv = await dgSaves(page);
  assert.equal(sv.length, 1);
  assert.deepEqual(sv[0].changes[0], { nodeId: "a", cell: { col: 1, row: 0 } });
  await dgClear(page);
  const B2 = dgMid(await dgFace(page, "b").boundingBox());
  await dgDrag(page, B2, { x: B2.x + 3, y: B2.y + 2 });                // менше порога — це клік
  await dgDrag(page, B2, { x: B2.x + 40, y: B2.y + 30 });              // далі порога, але та сама клітинка
  assert.equal((await dgSaves(page)).length, 0);
  await page.close();
});

test("T11: підпис на схемі невидимий і не ловить указівник: потяг за нього — це пан, а не перетягування вузла", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const h = await dgHead(page, "a").boundingBox(), p = { x: h.x + 6, y: h.y + h.height / 2 };
  const hit = await page.evaluate(({ x, y }) => document.elementsFromPoint(x, y).some((e) => e.classList.contains("fv-head")), p);
  assert.equal(hit, false, "невидимий підпис не в стеку під указівником");
  const c0 = await cam(page);
  await dgClear(page);
  await dgDrag(page, p, { x: p.x + 80, y: p.y });
  const c1 = await cam(page);
  assert.ok(Math.abs(c1.x - c0.x - 80) <= 1, "камера поїхала за рукою");
  assert.equal((await dgSaves(page)).length, 0);
  await page.close();
});

test("T11: безекранні вузли (Старт, ромб, підфлоу) теж тягнуться: onSavePos(flowId, [{nodeId, cell}]) із їхнім id", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const free = { x: 700, y: 820 };                                    // нижче всіх рядків — віртуальний ряд
  for (const id of ["s", "d", "x", "e"]) {
    await dgClear(page);
    await dgDrag(page, dgMid(await dgFace(page, id).boundingBox()), free);
    const sv = await dgSaves(page);
    assert.equal(sv.length, 1, `${id}: один виклик`);
    assert.equal(sv[0].flowId, "f");
    assert.equal(sv[0].changes[0].nodeId, id, `${id}: id вузла, а не сторінки`);
    assert.ok(Number.isInteger(sv[0].changes[0].cell.col) && Number.isInteger(sv[0].changes[0].cell.row));
  }
  await page.close();
});

test("T11: Старт у порожню клітинку — ОДИН виклик без обміну, клітинка за номерами, а не за індексом масиву", async () => {
  const page = await open();
  await dgSparse(page);
  await page.waitForTimeout(100);
  /* Віддаляємо камеру: віртуальна клітинка за останньою колонкою має бути в межах стадії (відпускання за її межами скасовує). */
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaY: 250, metaKey: true, clientX: 300, clientY: 450, bubbles: true, cancelable: true })));
  const sc = (await cam(page)).s;
  const A = dgMid(await dgFace(page, "a").boundingBox()), B = dgMid(await dgFace(page, "b").boundingBox());
  await dgClear(page);
  await dgDrag(page, A, B);                                           // колонки 1…6 порожні: індекс масиву 1 ≠ номер клітинки 7
  let sv = await dgSaves(page);
  assert.deepEqual(sv[0].changes, [{ nodeId: "a", cell: { col: 7, row: 0 } }, { nodeId: "b", cell: { col: 0, row: 0 } }]);
  await dgClear(page);
  const A2 = dgMid(await dgFace(page, "a").boundingBox());
  await dgDrag(page, A2, { x: B.x + 1830 * sc, y: B.y });              // правіше за останню колонку — віртуальна нова
  sv = await dgSaves(page);
  assert.equal(sv.length, 1);
  assert.deepEqual(sv[0].changes, [{ nodeId: "a", cell: { col: 8, row: 0 } }], "віртуальна колонка = max+1, обміну нема");
  await dgClear(page);
  await dgDrag(page, A2, { x: A2.x, y: A2.y + 1030 * sc });            // нижче останнього ряду
  sv = await dgSaves(page);
  assert.deepEqual(sv[0].changes, [{ nodeId: "a", cell: { col: 0, row: 1 } }], "віртуальний ряд = max+1");
  await page.close();
});

test("T11: onSavePos → false: вузол лишається, де відпустили, поки відповіді нема, і плавно вертається; true — зсув знято", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.__pend = [];
    window.setDeps({ onSavePos: (f, c) => { window.events.push({ type: "savePos", flowId: f, changes: c }); return new Promise((r) => window.__pend.push(r)); } });
    window.fv.fit();
  });
  const box = () => page.locator('.fv-node[data-node="b"]').boundingBox();
  const b0 = await box();
  const from = dgMid(await dgFace(page, "b").boundingBox());
  await dgDrag(page, from, { x: from.x, y: from.y + 400 });
  assert.equal((await dgSaves(page)).length, 1);
  const moved = await box();
  assert.ok(moved.y - b0.y > 300, "до відповіді вузол стоїть там, де його відпустили");
  await page.evaluate(() => window.__pend.shift()(false));
  await page.waitForTimeout(400);
  assert.deepEqual(await box(), b0, "відмова — вузол на місці");
  await dgDrag(page, from, { x: from.x, y: from.y + 400 });
  await page.evaluate(() => window.__pend.shift()(true));
  await page.waitForTimeout(100);
  assert.deepEqual(await box(), b0, "успіх — зсув знято (нову клітинку малює оболонка наступним show())");
  await page.close();
});

test("T11: readonly — драг не починається (на обох рівнях), ручок нема; потяг за вузол їде полотном", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.select({ type: "node", id: "b" }); });
  assert.equal(await page.locator(".fv-handle").count(), 4, "поза readonly ручки є");
  await page.evaluate(() => window.show({ readonly: true }));
  assert.equal(await page.locator(".fv-handle").count(), 0);
  for (const tier of ["schema", "frames"]) {
    if (tier === "frames") await dgFrames(page);
    else await page.evaluate(() => window.fv.fit());
    const from = dgMid(await dgFace(page, "b").boundingBox()), c0 = await cam(page);
    await dgClear(page);
    await dgDrag(page, from, { x: from.x - 120, y: from.y + 20 });
    assert.equal((await dgSaves(page)).length, 0, `${tier}: readonly не зберігає`);
    assert.equal(await page.locator(".fv-node.dragging").count(), 0);
    const c1 = await cam(page);
    assert.ok(Math.abs(c1.x - c0.x + 120) <= 1, `${tier}: камера поїхала`);
    assert.equal(await page.locator(".fv-handle").count(), 0, `${tier}: ручок нема`);
  }
  await page.close();
});

test("T11: права й середня кнопки не тягнуть вузол і не панорамують", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const from = dgMid(await dgFace(page, "b").boundingBox()), c0 = await cam(page);
  await dgClear(page);
  for (const button of ["right", "middle"]) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button });
    await page.mouse.move(from.x + 150, from.y + 60, { steps: 6 });
    await page.mouse.up({ button });
  }
  assert.equal((await dgSaves(page)).length, 0);
  assert.deepEqual(await cam(page), c0);
  assert.equal(await page.locator(".fv-node.dragging").count(), 0);
  await page.close();
});

test("T11: другий палець під час перетягування його не ламає: той самий указівник доводить жест до кінця", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const A = dgMid(await dgFace(page, "a").boundingBox()), B = dgMid(await dgFace(page, "b").boundingBox());
  await dgClear(page);
  await page.mouse.move(B.x, B.y);
  await page.mouse.down();
  await page.mouse.move(B.x - 60, B.y, { steps: 5 });
  await page.evaluate(({ x, y }) => {
    const root = document.querySelector("#flow-root"), o = { pointerId: 77, isPrimary: false, button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true };
    root.dispatchEvent(new PointerEvent("pointerdown", o));
    root.dispatchEvent(new PointerEvent("pointermove", { ...o, clientX: x + 200 }));
    root.dispatchEvent(new PointerEvent("pointerup", { ...o, clientX: x + 200 }));
  }, { x: 900, y: 700 });
  assert.equal(await page.locator(".fv-node.dragging").count(), 1, "перший жест живий");
  await page.mouse.move(A.x, A.y, { steps: 6 });
  await page.mouse.up();
  const sv = await dgSaves(page);
  assert.equal(sv.length, 1);
  assert.deepEqual(sv[0].changes[0], { nodeId: "b", cell: { col: 0, row: 0 } });
  await page.close();
});

test("T11: автопан — біля краю стадії (ближче 24 px) камера їде сама; зупиняється відпусканням і pointercancel (нічого не зберігає)", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.fit(); document.querySelector("#flow-root").addEventListener("pointerdown", (e) => { window.__pid = e.pointerId; }, true); });
  const B = dgMid(await dgFace(page, "b").boundingBox());
  const c0 = await cam(page);
  await dgClear(page);
  await dgDrag(page, B, { x: 4, y: B.y }, { release: false });          // 4 px від лівого краю
  await page.waitForTimeout(400);
  const c1 = await cam(page);
  assert.ok(c1.x - c0.x > 60, `камера мусить їхати вправо (показати лівіше): ${c1.x - c0.x}`);
  await page.waitForTimeout(150);
  assert.ok((await cam(page)).x > c1.x + 10, "їде й далі, поки рука стоїть");
  await page.mouse.up();
  const c2 = await cam(page);
  await page.waitForTimeout(350);
  assert.deepEqual(await cam(page), c2, "після відпускання автопан стоїть");
  await dgClear(page);
  /* pointercancel посеред автопану */
  const B2 = dgMid(await dgFace(page, "b").boundingBox());
  await dgDrag(page, B2, { x: B2.x, y: 896 }, { release: false });      // низ стадії
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new PointerEvent("pointercancel", { pointerId: window.__pid, bubbles: true })));
  const c3 = await cam(page);
  await page.waitForTimeout(350);
  assert.deepEqual(await cam(page), c3, "pointercancel зупиняє автопан");
  assert.equal(await page.locator(".fv-node.dragging").count(), 0);
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "", "скасований жест повертає вузол");
  await page.mouse.up();
  assert.equal((await dgSaves(page)).length, 0, "скасований жест нічого не зберігає");
  await page.close();
});

const kdown = (page, init) => page.evaluate((i) => document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...i })), init);
const dgSel = (page) => page.evaluate(() => window.events.filter((e) => e.type === "select").map((e) => e.sel?.id ?? null));
const dgAway = async (page) => {                                        // відвести камеру, щоб було видно, що клавіша її повертає
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 400, deltaY: 300, bubbles: true, cancelable: true })));
};

test("T11: Shift+1 / Shift+2 / Shift+0 — за КОДОМ клавіші (key може бути будь-яким), fit / до вибраного / масштаб 100%", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const fitted = await cam(page);
  await dgAway(page);
  assert.notDeepEqual(await cam(page), fitted);
  await kdown(page, { code: "Digit1", key: "&", shiftKey: true });      // розкладка, де Shift+1 не «!»
  await page.waitForTimeout(700);
  assert.deepEqual(await cam(page), fitted, "Shift+1 = fit()");
  await kdown(page, { code: "Digit2", key: "2", shiftKey: true });
  await page.waitForTimeout(100);
  assert.deepEqual(await cam(page), fitted, "нема вибору — Shift+2 нічого не робить");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b" }));
  await kdown(page, { code: "Digit2", key: "é", shiftKey: true });
  await page.waitForTimeout(700);
  const b = dgMid(await page.locator('.fv-node[data-node="b"]').boundingBox());
  assert.ok(Math.abs(b.x - 720) < 60 && Math.abs(b.y - 450) < 120, `вибраний вузол у центрі: (${b.x}, ${b.y})`);
  await kdown(page, { code: "Digit0", key: "à", shiftKey: true });
  await page.waitForTimeout(500);
  assert.equal((await cam(page)).s, 1, "Shift+0 — масштаб 1");
  await page.close();
});

test("T11: N / Shift+N ходять основним шляхом (Старт → … → Фініш) по колу, обирають вузол і везуть до нього камеру", async () => {
  const page = await open();
  await dgClear(page);
  const press = async (init) => { await kdown(page, init); await page.waitForTimeout(60); };
  await press({ code: "KeyN", key: "n" });
  await press({ code: "KeyN", key: "n" });
  await press({ code: "KeyN", key: "N", shiftKey: true });
  await press({ code: "KeyN", key: "N", shiftKey: true });
  await press({ code: "KeyN", key: "N", shiftKey: true });
  assert.deepEqual(await dgSel(page), ["s", "a", "s", "e", "x"], "шлях s,a,d,b,x,e: уперед, назад і по колу");
  await page.waitForTimeout(700);
  const x = dgMid(await page.locator('.fv-node[data-node="x"]').boundingBox());
  assert.ok(Math.abs(x.x - 720) < 80, "камера привезена до вибраного");
  await page.close();
});

test("T11: кирилична розкладка (key «т», code KeyN) теж ходить шляхом; Dvorak-«b» на фізичній KeyN — ні", async () => {
  const page = await open();
  await dgClear(page);
  await kdown(page, { code: "KeyN", key: "т" });
  assert.deepEqual(await dgSel(page), ["s"]);
  await kdown(page, { code: "KeyN", key: "Т", shiftKey: true });
  assert.deepEqual(await dgSel(page), ["s", "e"]);
  await dgClear(page);
  await kdown(page, { code: "KeyN", key: "b" });
  assert.deepEqual(await dgSel(page), []);
  await page.close();
});

test("T11: шлях порожній (нема Старту) — N, Shift+N нічого не роблять", async () => {
  const page = await open();
  await page.evaluate(() => {
    const raw = structuredClone(window.BASE);
    raw.flows[0].nodes = raw.flows[0].nodes.filter((n) => n.kind !== "start");
    raw.flows[0].edges = raw.flows[0].edges.filter((e) => e.from !== "s");
    window.show({ parsed: window.mkParsed(raw) });
  });
  const c0 = await cam(page);
  await dgClear(page);
  await kdown(page, { code: "KeyN", key: "n" });
  await kdown(page, { code: "KeyN", key: "N", shiftKey: true });
  await page.waitForTimeout(150);
  assert.deepEqual(await dgSel(page), []);
  assert.deepEqual(await cam(page), c0);
  await page.close();
});

test("T11: keysEnabled=false глушить КОЖНУ клавішу; ctrl/meta/alt — теж", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgAway(page);
  const c0 = await cam(page);
  await dgClear(page);
  await page.evaluate(() => window.setDeps({ keysEnabled: () => false }));
  for (const init of [{ code: "Digit1", key: "!", shiftKey: true }, { code: "Digit0", key: ")", shiftKey: true }, { code: "KeyN", key: "n" }, { code: "KeyN", key: "N", shiftKey: true }])
    await kdown(page, init);
  await page.evaluate(() => window.fv.select({ type: "node", id: "b" }));
  await kdown(page, { code: "Digit2", key: "@", shiftKey: true });
  await page.waitForTimeout(700);
  assert.deepEqual(await cam(page), c0, "камера не рушила");
  assert.deepEqual(await dgSel(page), [], "вибору немає");
  await page.evaluate(() => window.setDeps({ keysEnabled: () => true }));
  for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    await kdown(page, { code: "KeyN", key: "n", ...mod });
    await kdown(page, { code: "Digit1", key: "!", shiftKey: true, ...mod });
  }
  await page.waitForTimeout(700);
  assert.deepEqual(await cam(page), c0, "із модифікатором — не наша клавіша");
  assert.deepEqual(await dgSel(page), []);
  await page.close();
});

test("T11: Esc знімає вибір лише коли він є й клавіші дозволені (T10b не зламано)", async () => {
  const page = await open();
  await dgClear(page);
  await kdown(page, { key: "Escape", code: "Escape" });
  assert.deepEqual(await dgSel(page), [], "нема вибору — Esc не споживаємо");
  await kdown(page, { code: "KeyN", key: "n" });
  await kdown(page, { key: "Escape", code: "Escape" });
  assert.deepEqual(await dgSel(page), ["s", null]);
  await page.close();
});

const miniVp = (page) => page.locator(".fv-mini .fv-mini-vp").boundingBox();

test("T11: мінікарта ВИДИМА й має розмір: рамка видимої області не нульова, лежить у мінікарті й їде за камерою", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  assert.equal(await page.locator(".fv-mini").isVisible(), true, "мінікарта видима, а не лише в DOM");
  const m = await page.locator(".fv-mini").boundingBox();
  assert.ok(m.width > 100 && m.height > 60, `розмір мінікарти ${m.width}×${m.height}`);
  assert.ok(await page.locator(".fv-mini .fv-mini-nodes > i").count() >= 6, "вузли намальовано");
  for (const r of await page.locator(".fv-mini .fv-mini-nodes > i").evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; })))
    assert.ok(r[0] >= 2 && r[1] >= 2, "кожен вузол має розмір");
  const v0 = await miniVp(page);
  assert.ok(v0.width > 4 && v0.height > 4, `рамка ${v0.width}×${v0.height}`);
  assert.ok(v0.x >= m.x - 1 && v0.y >= m.y - 1 && v0.x + v0.width <= m.x + m.width + 1 && v0.y + v0.height <= m.y + m.height + 1, "рамка в межах мінікарти");
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 200, deltaY: 0, bubbles: true, cancelable: true })));
  const v1 = await miniVp(page);
  assert.ok(v1.width > 4 && v1.height > 4);
  assert.ok(Math.abs(v1.x - v0.x) > 1 || Math.abs(v1.y - v0.y) > 1, "рамка зсунулась разом із камерою");
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaY: -600, metaKey: true, clientX: 720, clientY: 450, bubbles: true, cancelable: true })));
  const v2 = await miniVp(page);
  assert.ok(v2.width > 4 && v2.width < v1.width - 1, "наближення стискає рамку");
  await page.close();
});

test("T11: клік по мінікарті переносить камеру (точка під указівником стає центром); перетягування по ній веде камеру", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const nodes = page.locator(".fv-mini .fv-mini-nodes > i");
  const nb = await nodes.nth(await page.evaluate(() => [...document.querySelectorAll(".fv-mini-nodes > i")].length - 1)).boundingBox();   // останній вузол (Фініш)
  const c0 = await cam(page);
  await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2);
  const c1 = await cam(page);
  assert.equal(c1.s, c0.s, "масштаб не міняється");
  assert.ok(Math.abs(c1.x - c0.x) > 20, "камера зсунулась");
  const e = dgMid(await page.locator('.fv-node[data-node="e"]').boundingBox());
  assert.ok(Math.abs(e.x - 720) < 12 && Math.abs(e.y - 450) < 12, `Фініш у центрі стадії: (${e.x}, ${e.y})`);
  const m = await page.locator(".fv-mini").boundingBox();
  await page.mouse.move(m.x + 20, m.y + m.height / 2);
  await page.mouse.down();
  const cA = await cam(page);
  await page.mouse.move(m.x + m.width - 20, m.y + m.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.ok((await cam(page)).x < cA.x - 50, "потяг праворуч по мінікарті веде камеру до правої частини флоу");
  await page.close();
});

test("T11: мінікарта не краде колесо й панораму: колесо над нею їде полотном, права кнопка її не рухає, стадія під нею не панорамується кліком", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const m = await page.locator(".fv-mini").boundingBox(), c0 = await cam(page);
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.wheel(0, 150);
  await page.waitForFunction((y) => window.fv.camera().y !== y, c0.y);
  const c1 = await cam(page);
  assert.ok(c1.y < c0.y, "колесо над мінікартою панорамує стадію");
  await page.mouse.down({ button: "right" });
  await page.mouse.move(m.x + 10, m.y + 10, { steps: 4 });
  await page.mouse.up({ button: "right" });
  assert.deepEqual(await cam(page), c1, "права кнопка мінікарту не чіпає");
  await page.close();
});

test("T11: мінікарту не показано, коли показувати нічого: порожній флоу чи root без розміру", async () => {
  const page = await open();
  assert.equal(await page.locator(".fv-mini").isVisible(), true);
  await page.evaluate(() => {
    const raw = structuredClone(window.BASE);
    raw.flows[0].nodes = []; raw.flows[0].edges = [];
    window.show({ parsed: window.mkParsed(raw), scope: "empty|f|1280" });
  });
  assert.equal(await page.locator(".fv-mini").isVisible(), false, "нема вузлів — нема мінікарти");
  await page.evaluate(() => window.show({}));
  await page.evaluate(() => window.fv.fit());
  assert.equal(await page.locator(".fv-mini").isVisible(), true);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".fv-mini").isVisible(), false, "root без розміру");
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => window.fv.camera().W > 0);
  await page.waitForTimeout(100);
  assert.equal(await page.locator(".fv-mini").isVisible(), true, "розмір повернувся — мінікарта теж");
  await page.close();
});

/* ───────── T10b: правки за ревʼю ───────── */
const strokeContrast = (page, sel) => page.evaluate((s) => {
  const rgb = (css) => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.fillStyle = "#000"; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const el = document.querySelector(s), bg = rgb(getComputedStyle(document.querySelector(".fv-legend")).backgroundColor), fg = rgb(getComputedStyle(el).stroke);
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}, sel);

test("T10b-fix I1: сховище, що кидає на читанні й записі (приватний режим), не ламає show() і розгортання", async () => {
  const page = await open({ width: 1600, height: 1500 });
  await longDeps(page);
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.evaluate(() => window.setDeps({ storage: { get: () => { throw new Error("SecurityError"); }, set: () => { throw new Error("QuotaExceeded"); } } }));
  await showRaw(page, longRaw(), { scope: "thr|f|1280" });
  assert.equal(await page.locator(".fv-node").count() >= 2, true, "вузли намальовано");
  await page.locator(moreOf()).click();
  await waitH(page, "a", 2400 * (await cam(page)).s);
  assert.deepEqual(errs, []);
  await page.close();
});

test("T10b-fix I2: сховище — без id видалених вузлів і не-рядків; стеля читання 500", async () => {
  const page = await open({ width: 1600, height: 1500 });
  await longDeps(page);
  await page.evaluate(() => localStorage.setItem("dc-flow-full:gc:f", JSON.stringify(["a", "gone", 5, { x: 1 }])));
  await showRaw(page, longRaw(), { scope: "gc|f|1280" });
  await page.locator(moreOf()).click();                        // згорнути
  await page.locator(moreOf()).click();                        // розгорнути
  const stored = JSON.parse(await storedFull(page, "dc-flow-full:gc:f"));
  assert.deepEqual(stored, ["a"], "лише наявні вузли, лише рядки");
  const many = Array.from({ length: 600 }, (_, i) => (i === 550 ? "a" : `n${i}`));
  await page.evaluate((m) => localStorage.setItem("dc-flow-full:cap:f", JSON.stringify(m)), many);
  await showRaw(page, longRaw(), { scope: "cap|f|1280" });
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".fv-node[data-node=a].full").count(), 0, "понад 500 записів не читаємо");
  await page.close();
});

test("T10b-fix I3: авторозгортання після приходу геометрії перевписує камеру; після жесту користувача — ні", async () => {
  const geoLate = (page) => page.evaluate((g) => window.setDeps({ geoOf: (k) => (k === "long" ? new Promise((r) => setTimeout(() => r(g), 250)) : Promise.resolve(null)) }), NEXT_AT(900));
  let page = await open({ width: 1600, height: 640 });
  await longDeps(page); await geoLate(page);
  await showRaw(page, longRaw(), { scope: "rf1|f|1280" });
  await page.waitForFunction(() => document.querySelector(".fv-node[data-node=a].full"), null, { timeout: 4000 });
  await page.waitForTimeout(900);
  let c = await cam(page), fr = await frameOf(page, "a");
  assert.ok(fr.y >= -1 && fr.b <= c.H + 1, `розгорнутий кадр у межах стадії: ${fr.y}…${fr.b} із ${c.H}`);
  await page.close();
  page = await open({ width: 1600, height: 640 });
  await longDeps(page); await geoLate(page);
  await showRaw(page, longRaw(), { scope: "rf2|f|1280" });
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 30, deltaY: 20, bubbles: true, cancelable: true })));
  const touched = await cam(page);
  await page.waitForFunction(() => document.querySelector(".fv-node[data-node=a].full"), null, { timeout: 4000 });
  await page.waitForTimeout(900);
  assert.deepEqual(await cam(page), touched, "користувач уже рухав камеру — не відбираємо її");
  await page.close();
});

test("T10b-fix: зразки ліній у легенді контрастні на темній панелі (≥ 3:1)", async () => {
  const page = await open();
  await legendOpen(page);
  for (const k of ["sc", "k-go", "k-back", "draft", "removing"]) assert.ok(await strokeContrast(page, `.fv-lg-s .e.${k}`) >= 3, `лінія ${k}`);
  await page.close();
});

test("T10b-fix: плашка — кнопка (role, tabindex, aria-expanded) з клавіатури: Enter і Пробіл перемикають", async () => {
  const page = await openLong("ax|f|1280");
  const more = page.locator(moreOf());
  await more.waitFor();
  assert.equal(await more.getAttribute("role"), "button");
  assert.equal(await more.getAttribute("tabindex"), "0");
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  await more.focus();
  await page.keyboard.press("Enter");
  await waitH(page, "a", 2400 * (await cam(page)).s);
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Space");
  await waitH(page, "a", 800 * (await cam(page)).s);
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  await page.close();
});

test("T10b-fix: легенда — dialog з назвою; кнопка має aria-haspopup/aria-controls; aria-expanded іде за станом (відкрито кліком, закрито кліком по тлу)", async () => {
  const page = await open();
  const btn = page.locator(".fv-show-btn"), lg = page.locator(".fv-legend");
  assert.equal(await lg.getAttribute("role"), "dialog");
  assert.equal(await lg.getAttribute("aria-label"), "Показати");
  assert.equal(await btn.getAttribute("aria-haspopup"), "dialog");
  const id = await lg.getAttribute("id");
  assert.ok(id && (await btn.getAttribute("aria-controls")) === id, "aria-controls указує на легенду");
  assert.equal(await btn.getAttribute("aria-expanded"), "false");
  await btn.click();
  assert.equal(await btn.getAttribute("aria-expanded"), "true");
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.click(box.x + 40, box.y + box.height - 40);
  assert.equal(await btn.getAttribute("aria-expanded"), "false", "клік по тлу закрив і зняв aria-expanded");
  await page.close();
});

test("T10b-fix: «Анатомія» вимкнена — прапорці п'яти шарів disabled (а не лише pointer-events:none)", async () => {
  const page = await open();
  await legendOpen(page);
  await lgBox(page, "els").uncheck();
  assert.equal(await page.locator(".fv-lg-an input:not(:disabled)").count(), 0);
  await lgBox(page, "els").check();
  assert.equal(await page.locator(".fv-lg-an input:disabled").count(), 0);
  await page.close();
});

test("T10b-fix: на низькому root легенда не виходить за нього й прокручується", async () => {
  const page = await open({ width: 1440, height: 300 });
  await legendOpen(page);
  const r = await page.evaluate(() => { const l = document.querySelector(".fv-legend"), b = l.getBoundingClientRect(); return { b: b.bottom, sh: l.scrollHeight, ch: l.clientHeight, oy: getComputedStyle(l).overflowY }; });
  assert.ok(r.b <= 300, `низ легенди ${r.b}`);
  assert.ok(r.sh > r.ch && r.oy === "auto", "прокручується");
  await page.close();
});

test("T10b-fix: стрілка від елемента нижче згину згорнутого кадру починається НАД плашкою, а не на ній", async () => {
  const page = await openLong("pill|f|1280", { geo: NEXT_AT(1500) });
  await page.waitForFunction(() => document.querySelector(".fv-node[data-node=a].full"), null, { timeout: 4000 });
  await page.locator(moreOf()).click();
  await page.waitForFunction(() => document.querySelector(".fv-edges circle.org.below"), null, { timeout: 4000 });
  const pill = await rectOf(page, moreOf()), p = await startOf(page, 0);
  assert.ok(p[1] < pill.y, `початок стрілки ${p[1]} над верхом плашки ${pill.y}`);
  await page.close();
});

test("T10b-fix: Esc спершу закриває відкриту легенду (і не знімає вибір); закрита — Esc знімає вибір, як і раніше", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.select({ type: "node", id: "b" }); window.__esc = []; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__esc.push(e.defaultPrevented); }); });
  await legendOpen(page);
  await dgClear(page);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-legend").isVisible(), false, "легенду закрито");
  assert.equal(await page.locator(".fv-show-btn").getAttribute("aria-expanded"), "false");
  assert.deepEqual(await dgSel(page), [], "вибір не знято");
  assert.deepEqual(await page.evaluate(() => window.__esc), [true], "подію спожито");
  await page.keyboard.press("Escape");
  assert.deepEqual(await dgSel(page), [null], "легенди нема — Esc знімає вибір");
  await page.evaluate(() => window.fv.select({ type: "node", id: "b" }));
  await legendOpen(page);
  await page.evaluate(() => window.setDeps({ keysEnabled: () => false }));
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-legend").isVisible(), true, "keysEnabled=false — Esc легенди не чіпає");
  await page.close();
});

test("T10b-fix: ховер тримається в HYST від НИЗУ розгорнутого кадру, а не від коробки вузла", async () => {
  const page = await openLong("hy|f|1280");
  await page.locator(moreOf()).click();
  await waitH(page, "a", 2400 * (await cam(page)).s);
  let fr = await frameOf(page, "a");
  await page.evaluate((dy) => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaY: dy, bubbles: true, cancelable: true })), fr.b - 900);   // низ кадру в межах вікна
  fr = await frameOf(page, "a");
  assert.ok(fr.b + 100 < 1500 && fr.b > 300, `низ кадру у вікні: ${fr.y}…${fr.b}`);
  await page.mouse.move(fr.x + fr.w / 2, Math.max(fr.y, 0) + 100, { steps: 3 });
  await page.waitForSelector(".fv-node[data-node=a].hov");
  await page.mouse.move(fr.x + fr.w / 2, fr.b + 20, { steps: 3 });
  assert.equal(await page.locator(".fv-node[data-node=a].hov").count(), 1, "20 px під розгорнутим кадром — ховер лишається");
  await page.mouse.move(fr.x + fr.w / 2, fr.b + 90, { steps: 3 });
  assert.equal(await page.locator(".fv-node[data-node=a].hov").count(), 0, "далі за HYST — зникає");
  await page.close();
});

test("T10b-fix: зміна мови з відкритою легендою + show() — кнопка, плашка й заголовки англійською", async () => {
  const page = await openLong("lang|f|1280");
  await page.locator(moreOf()).waitFor();
  await legendOpen(page);
  await page.evaluate(async () => { (await import("/app/i18n.js")).setLang("en"); });
  await showRaw(page, longRaw(), { scope: "lang|f|1280" });
  try {
    assert.equal((await page.locator(".fv-show-btn").textContent()).trim(), "Show");
    assert.equal((await page.locator(moreOf()).textContent()).trim(), "Full page · 2400 px");
    assert.deepEqual(await page.locator(".fv-legend h6").allTextContents(), ["Arrows", "Layers", "Long pages"]);
  } finally { await page.evaluate(async () => { (await import("/app/i18n.js")).setLang("uk"); }); }
  await page.close();
});

/* ───────── зміна розміру root: неторкана камера вписується наново ───────── */
const insideRoot = (page) => page.evaluate(() => {
  const r = document.querySelector("#flow-root").getBoundingClientRect();
  return [...document.querySelectorAll(".fv-node")].map((n) => { const b = n.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1; });
});

test("resize: вписана й неторкана камера слідує за розміром root — усі вузли в межах після звуження", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  assert.ok((await insideRoot(page)).every(Boolean), "спершу все вписано");
  await page.evaluate(() => { document.querySelector("#flow-root").style.width = "700px"; });
  await page.waitForFunction(() => window.fv.camera().W === 700);
  await page.waitForTimeout(150);
  const ins = await insideRoot(page);
  assert.ok(ins.length >= 6 && ins.every(Boolean), `вузли в межах root після звуження: ${ins}`);
  await page.close();
});

test("resize: камеру, яку людина зрушила (колесо), зміна розміру не відбирає", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 90, deltaY: 40, bubbles: true, cancelable: true })));
  const before = await cam(page), wBefore = await page.evaluate(() => window.fv.camera().W);
  await page.evaluate(() => { document.querySelector("#flow-root").style.width = "700px"; });
  await page.waitForFunction(() => window.fv.camera().W === 700);
  await page.waitForTimeout(150);
  const after = await cam(page);
  /* UI-14: камеру не «вписуємо» наново (масштаб і вертикаль ті самі), але центр виду лишається на місці — x зсувається на пів різниці ширин */
  assert.deepEqual({ y: after.y, s: after.s }, { y: before.y, s: before.s }, "масштаб і вертикаль ті самі");
  assert.ok(Math.abs(after.x - (before.x + (700 - wBefore) / 2)) <= 1, `центр виду лишився: x ${before.x} → ${after.x}, ширина ${wBefore} → 700`);
  await page.close();
});

/* UI-14 (ревʼю I-1/I-2): центр виду лишається й на МИТТЄВИХ змінах розміру — коли `show()` (render оболонки) біжить раніше за `ResizeObserver`. */
const touchCam = async (page) => {
  await page.evaluate(() => window.fv.fit());
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 90, deltaY: 40, bubbles: true, cancelable: true })));
  return camSettled(page);
};
const centreWorld = (c) => ({ x: (c.W / 2 - c.x) / c.s, y: (c.H / 2 - c.y) / c.s });

test("UI-14 I-1: торкана камера → root сховали (display:none) → показали з тим самим розміром: камера не змінилась", async () => {
  const page = await open();
  const before = await touchCam(page);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await page.waitForFunction(() => window.fv.camera().W === 0);
  await page.evaluate(() => window.show({}));              // render() оболонки при схованому полотні
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => window.fv.camera().W === 1440);
  await page.evaluate(() => window.show({}));
  await page.waitForTimeout(150);
  const after = await cam(page);
  assert.deepEqual({ x: after.x, y: after.y, s: after.s }, { x: before.x, y: before.y, s: before.s }, "камера лишилась як була");
  await page.close();
});

test("UI-14 I-1: торкана камера → сховали → доступна ширина змінилась, поки схований → показали: центр виду — та сама світова точка (±1 px)", async () => {
  const page = await open();
  const before = await touchCam(page), w0 = centreWorld(before);
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = "none"; });
  await page.waitForFunction(() => window.fv.camera().W === 0);
  await page.evaluate(() => { document.querySelector("#flow-root").style.width = "1000px"; });   // «панель» відкрили, поки полотно сховане
  await page.evaluate(() => window.show({}));
  await page.evaluate(() => { document.querySelector("#flow-root").style.display = ""; });
  await page.waitForFunction(() => window.fv.camera().W === 1000);
  await page.evaluate(() => window.show({}));
  await page.waitForTimeout(150);
  const after = await cam(page), w1 = centreWorld(after);
  assert.ok(Math.abs(w1.x - w0.x) * after.s <= 1 && Math.abs(w1.y - w0.y) * after.s <= 1, `центр зсунувся: ${JSON.stringify(w0)} → ${JSON.stringify(w1)}`);
  await page.close();
});

test("UI-14 I-2: розмір змінився й render() (show) прийшов у ТІЙ САМІЙ задачі до ResizeObserver: центр лишився (±1 px) і колбек не зсуває вдруге", async () => {
  const page = await open();
  const before = await touchCam(page), w0 = centreWorld(before);
  const sync = await page.evaluate(() => {
    document.querySelector("#flow-root").style.width = "900px";
    window.show({});                                        // синхронно: ResizeObserver ще не стрільнув
    return window.fv.camera();
  });
  const ws = centreWorld(sync);
  assert.equal(sync.W, 900);
  assert.ok(Math.abs(ws.x - w0.x) * sync.s <= 1 && Math.abs(ws.y - w0.y) * sync.s <= 1, `центр зсунувся одразу після show(): ${JSON.stringify(w0)} → ${JSON.stringify(ws)}`);
  await page.waitForTimeout(250);                           // ResizeObserver відпрацював
  const after = await cam(page);
  assert.deepEqual({ x: after.x, y: after.y, s: after.s }, { x: sync.x, y: sync.y, s: sync.s }, "ResizeObserver зсунув удруге");
  await page.close();
});

/* ───────── T11: правки за ревʼю (перетягування переживає контекст) ───────── */
const pendDeps = (page) => page.evaluate(() => {
  window.__pend = [];
  window.setDeps({ onSavePos: (f, c) => { window.events.push({ type: "savePos", flowId: f, changes: c }); return new Promise((r) => window.__pend.push(r)); } });
});
const dgNodeBox = (page, id) => page.locator(`.fv-node[data-node="${id}"]`).boundingBox();
const FLOW2 = { version: 3, flows: [{ id: "f2", nodes: [{ id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 1, row: 0 } }, { id: "c", page: "home", pos: { col: 2, row: 0 } }], edges: [] }] };

test("T11-fix I1: show() ІНШОГО флоу посеред перетягування скасовує його — 0 збережень, вузол вдома, .dragging знято", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox()), A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x - 50, B.y, { steps: 4 });
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw), flowId: "f2", scope: "it1|f2|1280" }), FLOW2);
  assert.equal(await page.locator(".fv-node.dragging").count(), 0);
  assert.equal(await page.locator(".fv-stage.moving").count(), 0);
  await page.mouse.move(A.x, A.y, { steps: 6 });
  await page.mouse.up();
  assert.equal((await dgSaves(page)).length, 0, "у флоу f2 нічого не збережено");
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "");
  await page.close();
});

test("T11-fix I1: show({readonly:true}) посеред перетягування скасовує його", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox()), A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x - 50, B.y, { steps: 4 });
  await page.evaluate(() => window.show({ readonly: true }));
  assert.equal(await page.locator(".fv-node.dragging").count(), 0);
  await page.mouse.move(A.x, A.y, { steps: 5 }); await page.mouse.up();
  assert.equal((await dgSaves(page)).length, 0);
  await page.close();
});

test("T11-fix I2: оптимістичний зсув знімається, коли show() уже поставив вузол у нову клітинку; нейтральний show() зсув лишає", async () => {
  const page = await open();
  await pendDeps(page);
  await page.evaluate(() => window.fv.fit());
  const b0 = await dgNodeBox(page, "b"), B = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x, B.y + 300, { steps: 6 }); await page.mouse.up();
  const sv = await dgSaves(page), cell = sv[0].changes[0].cell;
  const moved = await dgNodeBox(page, "b");
  await page.evaluate(() => window.show({}));                         // нейтральний: дані ті самі
  assert.deepEqual(await dgNodeBox(page, "b"), moved, "нейтральний show() зсув лишає");
  await page.evaluate((c) => { const raw = structuredClone(window.BASE); raw.flows[0].nodes.find((n) => n.id === "b").pos = { col: c.col, row: c.row }; window.show({ parsed: window.mkParsed(raw) }); }, cell);
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "", "розкладка вже в новій клітинці — старого зсуву нема");
  const placed = await dgNodeBox(page, "b");
  await page.evaluate(() => window.__pend.shift()(true));
  await page.waitForTimeout(100);
  assert.deepEqual(await dgNodeBox(page, "b"), placed, "відповідь нічого не міняє");
  assert.ok(Math.abs(placed.y - b0.y) > 50, "вузол справді в новій клітинці");
  await page.close();
});

test("T11-fix I2: повторне схоплення вузла з очікуваним збереженням стартує з його ПОТОЧНОЇ позиції (без стрибка)", async () => {
  const page = await open();
  await pendDeps(page);
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x, B.y + 300, { steps: 6 }); await page.mouse.up();
  const y1 = (await dgNodeBox(page, "b")).y;
  const B2 = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B2.x, B2.y); await page.mouse.down(); await page.mouse.move(B2.x, B2.y + 6, { steps: 2 });
  const y2 = (await dgNodeBox(page, "b")).y;
  assert.ok(Math.abs(y2 - y1 - 6) < 3, `стрибок при схопленні: ${y2 - y1}`);
  await page.mouse.up();
  await page.close();
});

test("T11-fix: Esc скасовує перетягування (вдома, без збереження, спожито); інші клавіші полотна під час перетягування ігноруються", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.fit(); window.__esc = []; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.__esc.push(e.defaultPrevented); }); });
  const B = dgMid(await dgFace(page, "b").boundingBox()), A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x - 80, B.y, { steps: 4 });
  const c0 = await cam(page);
  await kdown(page, { code: "KeyN", key: "n" });
  await kdown(page, { code: "Digit1", key: "!", shiftKey: true });
  await page.waitForTimeout(700);
  assert.deepEqual(await cam(page), c0, "N і Shift+1 під час перетягування — не діють");
  assert.deepEqual(await dgSel(page), []);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-node.dragging").count(), 0);
  assert.deepEqual(await page.evaluate(() => window.__esc), [true], "Esc спожито");
  await page.mouse.move(A.x, A.y, { steps: 5 }); await page.mouse.up();
  assert.equal((await dgSaves(page)).length, 0);
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "");
  await page.close();
});

test("T11-fix: втрата вказівника (lostpointercapture) і blur вікна скасовують перетягування; те саме — перетягування мінікарти", async () => {
  const page = await open();
  await page.evaluate(() => { window.fv.fit(); document.querySelector("#flow-root").addEventListener("pointerdown", (e) => { window.__pid = e.pointerId; }, true); });
  const B = dgMid(await dgFace(page, "b").boundingBox()), A = dgMid(await dgFace(page, "a").boundingBox());
  for (const how of ["lost", "blur"]) {
    await dgClear(page);
    await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(4, B.y, { steps: 4 });
    await page.waitForTimeout(150);
    await page.evaluate((h) => { if (h === "lost") document.querySelector("#flow-root").dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: window.__pid, bubbles: true })); else window.dispatchEvent(new Event("blur")); }, how);
    assert.equal(await page.locator(".fv-node.dragging").count(), 0, how);
    const c = await cam(page);
    await page.waitForTimeout(300);
    assert.deepEqual(await cam(page), c, `${how}: автопан зупинено`);
    await page.mouse.move(A.x, A.y, { steps: 3 }); await page.mouse.up();
    assert.equal((await dgSaves(page)).length, 0, how);
    await page.evaluate(() => window.fv.fit());
  }
  const m = await page.locator(".fv-mini").boundingBox();
  await page.mouse.move(m.x + 20, m.y + 20); await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const c1 = await cam(page);
  await page.mouse.move(m.x + m.width - 10, m.y + 40, { steps: 4 });
  assert.deepEqual(await cam(page), c1, "після blur мінікарта більше не веде камеру");
  await page.mouse.up();
  await page.close();
});

test("T11-fix: відпускання за межами стадії, над мінікартою чи легендою скасовує (вдома, без збереження)", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const m = await page.locator(".fv-mini").boundingBox();
  const spots = { "над мінікартою": { x: m.x + m.width / 2, y: m.y + m.height / 2 }, "за лівим краєм": { x: -300, y: 400 }, "під стадією": { x: 600, y: 1100 } };
  for (const [name, to] of Object.entries(spots)) {
    const B = dgMid(await dgFace(page, "b").boundingBox());
    await dgClear(page);
    await dgDrag(page, B, to);
    assert.equal((await dgSaves(page)).length, 0, name);
    assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "", name);
    await page.evaluate(() => window.fv.fit());
  }
  await page.close();
});

test("T11-fix: мінікарта — масштаб від вмісту: панорама не перемальовує прямокутники вузлів, зсувається лише рамка", async () => {
  const page = await open();
  await page.evaluate(() => {
    window.fv.fit(); window.__mr = 0;
    new MutationObserver((r) => { window.__mr += r.length; }).observe(document.querySelector(".fv-mini-nodes"), { attributes: true, subtree: true, childList: true });
  });
  const rects = () => page.locator(".fv-mini-nodes > i").evaluateAll((l) => l.map((e) => e.getAttribute("style")));
  const r0 = await rects(), v0 = await miniVp(page);
  for (let i = 0; i < 6; i++) await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaX: 400, deltaY: 250, bubbles: true, cancelable: true })));
  await page.waitForTimeout(100);
  assert.deepEqual(await rects(), r0, "вузли мінікарти не змінились");
  assert.equal(await page.evaluate(() => window.__mr), 0, "жодного запису DOM у вузлах мінікарти");
  const v1 = await miniVp(page);
  assert.ok(Math.abs(v1.x - v0.x) > 3 || Math.abs(v1.y - v0.y) > 3, "рамка зсунулась");
  await page.close();
});

test("T11-fix M14: швидкість автопану обмежена (≤ 600 px/с): курсор далеко за краєм не жене камеру стрімголов", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox()), c0 = await cam(page);
  await dgDrag(page, B, { x: -2000, y: B.y }, { release: false, steps: 4 });
  await page.waitForTimeout(300);
  const c1 = await cam(page);
  await page.mouse.up();
  assert.ok(Math.abs(c1.x - c0.x) <= 600 * 0.3 * 1.3 + 5, `Δ=${c1.x - c0.x}`);
  assert.ok(c1.x - c0.x > 20, "але їде");
  await page.close();
});

test("T11-fix M21: потяг за СТАН і за плашку «Уся сторінка» — пан, а не перетягування вузла", async () => {
  let page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  let from = dgMid(await page.locator('.fv-node[data-node="b"] .fv-state > .fv-frame').boundingBox()), c0 = await cam(page);
  await dgClear(page);
  await dgDrag(page, from, { x: from.x - 70, y: from.y });
  assert.equal((await dgSaves(page)).length, 0, "стан");
  assert.ok(Math.abs((await cam(page)).x - c0.x + 70) <= 1, "стан: камера поїхала");
  await page.close();
  page = await openLong("m21|f|1280");
  await page.locator(moreOf()).waitFor();
  from = dgMid(await page.locator(moreOf()).boundingBox()); c0 = await cam(page);
  await dgClear(page);
  await dgDrag(page, from, { x: from.x - 70, y: from.y });
  assert.equal((await dgSaves(page)).length, 0, "плашка");
  assert.ok(Math.abs((await cam(page)).x - c0.x + 70) <= 1, "плашка: камера поїхала");
  assert.equal(await page.locator(".fv-node[data-node=a].full").count(), 0, "потяг не розгорнув кадр");
  await page.close();
});

test("T11-fix M22: застаріла відповідь першого збереження (false) не чіпає вже ДРУГИЙ жест того ж вузла", async () => {
  const page = await open();
  await pendDeps(page);
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x, B.y + 300, { steps: 6 }); await page.mouse.up();
  const B2 = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B2.x, B2.y); await page.mouse.down(); await page.mouse.move(B2.x - 40, B2.y + 20, { steps: 4 });
  await page.evaluate(() => window.__pend.shift()(false));
  await page.waitForTimeout(350);
  assert.equal(await page.locator(".fv-node[data-node=b].dragging").count(), 1, "другий жест живий");
  assert.notEqual(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "", "зсув другого жесту на місці");
  await page.mouse.up();
  await page.close();
});

test("T11-fix M23: масштаб мінікарти заморожений, поки її тягнуть (show() посеред жесту не перебудовує вузли)", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const m = await page.locator(".fv-mini").boundingBox();
  const rects = () => page.locator(".fv-mini-nodes > i").evaluateAll((l) => l.map((e) => e.getAttribute("style")));
  const r0 = await rects();
  await page.mouse.move(m.x + 30, m.y + 30); await page.mouse.down();
  await page.evaluate(() => { const raw = structuredClone(window.BASE); raw.flows[0].nodes.push({ id: "z", page: "home", pos: { col: 9, row: 3 } }); window.show({ parsed: window.mkParsed(raw) }); });
  await page.mouse.move(m.x + 60, m.y + 40, { steps: 3 });
  assert.deepEqual((await rects()).slice(0, r0.length), r0, "масштаб не змінився посеред жесту");
  await page.mouse.up();
  await page.close();
});

test("T11-fix M24: pointermove ЧУЖОГО pointerId посеред перетягування не рухає вузол", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox());
  await page.mouse.move(B.x, B.y); await page.mouse.down(); await page.mouse.move(B.x - 40, B.y, { steps: 4 });
  const t0 = await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform);
  await page.evaluate(() => document.querySelector("#flow-root").dispatchEvent(new PointerEvent("pointermove", { pointerId: 77, isPrimary: false, clientX: 900, clientY: 800, bubbles: true })));
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), t0);
  await page.mouse.up();
  await page.close();
});

test("T11-fix M29/M30: синхронний onSavePos, що повернув undefined, — успіх (без «назад»); що кинув — відмова, вузол вдома", async () => {
  const page = await open();
  await page.evaluate(() => { window.setDeps({ onSavePos: (f, c) => { window.events.push({ type: "savePos", flowId: f, changes: c }); } }); window.fv.fit(); });
  const b0 = await dgNodeBox(page, "b"), B = dgMid(await dgFace(page, "b").boundingBox());
  await dgDrag(page, B, { x: B.x, y: B.y + 300 });
  await page.waitForTimeout(40);
  assert.equal(await page.locator(".fv-node.back").count(), 0, "undefined — успіх: повернення нема");
  assert.equal(await page.locator('.fv-node[data-node="b"]').evaluate((e) => e.style.transform), "");
  await page.evaluate(() => window.setDeps({ onSavePos: (f, c) => { window.events.push({ type: "savePos", flowId: f, changes: c }); throw new Error("sync"); } }));
  await dgClear(page);
  const B2 = dgMid(await dgFace(page, "b").boundingBox());
  await dgDrag(page, B2, { x: B2.x, y: B2.y + 300 });
  assert.equal((await dgSaves(page)).length, 1);
  assert.equal(await page.locator(".fv-node[data-node=b].back").count(), 1, "відмова: клас «назад» (плавне повернення)");
  await page.waitForTimeout(400);
  assert.deepEqual(await dgNodeBox(page, "b"), b0, "кинуло — вузол вдома");
  await page.close();
});

/* ───────── подвійний клік відкриває сторінку (`deps.onOpenPage`) ───────── */
const opens = (page) => page.evaluate(() => window.events.filter((e) => e.type === "openPage").map((e) => ({ page: e.page, state: e.state })));
const PARAM_RAW = () => { const raw = structuredClone(window.BASE); raw.flows[0].nodes.find((n) => n.id === "b").states.push({ id: "p1", state: { q: "x" } }); return raw; };

test("dblclick: екран на рівні «кадри» відкриває його сторінку — ОДИН openPage {welcome, null}", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  const A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.dblclick(A.x, A.y);
  assert.deepEqual(await opens(page), [{ page: "welcome", state: null }]);
  await page.close();
});

test("dblclick: на СХЕМІ екран не відкривається — камера летить до нього", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  const B = dgMid(await dgFace(page, "b").boundingBox()), c0 = await cam(page);
  await dgClear(page);
  await page.mouse.dblclick(B.x, B.y);
  await page.waitForTimeout(700);
  assert.deepEqual(await opens(page), []);
  const c1 = await cam(page);
  assert.ok(c1.s !== c0.s || Math.abs(c1.x - c0.x) > 5 || Math.abs(c1.y - c0.y) > 5, "камера полетіла до вузла");
  await page.close();
});

test("dblclick: кадр стану відкриває його сторінку; параметричний стан — сторінку екрана + id стану", async () => {
  const page = await open();
  await page.evaluate((raw) => window.show({ parsed: window.mkParsed(raw) }), await page.evaluate(PARAM_RAW));
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  const frames = page.locator('.fv-node[data-node="b"] .fv-state > .fv-frame');
  assert.equal(await frames.count(), 2);
  /* Кут кадру, а не центр: у центрі лежить хіт зворотної стрілки b#s1 → b (клік по ній вибирає ребро). */
  const corner = async (i) => { const b = await frames.nth(i).boundingBox(); return { x: b.x + 14, y: b.y + 14 }; };
  const y0 = (await corner(0)).y;                                   // кадри станів під екраном — підтягуємо їх у вікно
  await page.evaluate((dy) => document.querySelector("#flow-root").dispatchEvent(new WheelEvent("wheel", { deltaY: dy, bubbles: true, cancelable: true })), y0 - 450);
  const refAtPt = ({ x, y }) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".fv-state")?.dataset.ref, { x, y });
  const s1 = await corner(0), p1 = await corner(1);
  assert.equal(await refAtPt(s1), "b#s1"); assert.equal(await refAtPt(p1), "b#p1");
  await dgClear(page);
  await page.mouse.dblclick(s1.x, s1.y);
  assert.deepEqual(await opens(page), [{ page: "signup-taken", state: null }]);
  await dgClear(page);
  await page.mouse.dblclick(p1.x, p1.y);
  assert.deepEqual(await opens(page), [{ page: "signup", state: "p1" }]);
  await page.close();
});

test("dblclick: Старт, ромб (і Фініш) нічого не відкривають", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgClear(page);
  for (const id of ["s", "d", "e"]) { const m = dgMid(await dgFace(page, id).boundingBox()); await page.mouse.dblclick(m.x, m.y); }
  assert.deepEqual(await opens(page), []);
  await page.close();
});

test("dblclick: два одиночні кліки далі 6 px один від одного — не подвійний", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  const A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.click(A.x, A.y);
  await page.mouse.click(A.x + 40, A.y);
  assert.deepEqual(await opens(page), []);
  await page.close();
});

test("dblclick: кінець перетягування не відкриває (і не рахується першим кліком)", async () => {
  const page = await open();
  await page.evaluate(() => window.fv.fit());
  await dgFrames(page);
  const A = dgMid(await dgFace(page, "a").boundingBox());
  await dgClear(page);
  await page.mouse.click(A.x, A.y);
  await dgDrag(page, A, { x: A.x + 5, y: A.y });                  // жест > 4 px — перетягування, та сама клітинка
  await page.mouse.click(A.x + 5, A.y);
  assert.deepEqual(await opens(page), []);
  await page.close();
});


/* ── Т-Б21d: сторона виходу з кнопки (I1), прямі замінники при русі й запас на далекому зумі (I4) ── */

/* Інші елементи кадру `a` (ключ `welcome`): праворуч і/або ліворуч від кнопки `next` ([500, 100, 200, 50], смуга стрілки y = 125). */
const I1_NEXT = { r: [500, 100, 200, 50], role: "" };
const I1_RIGHT = { r: [800, 95, 200, 60], role: "" }, I1_LEFT = { r: [100, 95, 200, 60], role: "" };
const geoWith = (extra) => ({ v: 3, flow: { next: I1_NEXT, ...extra }, links: [] });
/* Ламана ребра `i`, обрізана кадром `f` (екранні px root), проти прямокутників інших елементів (масштаб кадру k = f.w / 1280). */
async function i1Crossings(page, i, f, others) {
  const p = await ptsOf(page, i), k = f.w / 1280, hits = [];
  const boxes = others.map((r, j) => ({ id: j, x0: f.x + r[0] * k, y0: f.y + r[1] * k, x1: f.x + (r[0] + r[2]) * k, y1: f.y + (r[1] + r[3]) * k }));
  for (let n = 1; n < p.length; n++) {
    let [x0, y0] = p[n - 1], [x1, y1] = p[n];
    if (Math.abs(y1 - y0) < 0.5) { if (y0 < f.y || y0 > f.b) continue; x0 = Math.max(f.x, Math.min(f.r, x0)); x1 = Math.max(f.x, Math.min(f.r, x1)); }
    else if (Math.abs(x1 - x0) < 0.5) { if (x0 < f.x || x0 > f.r) continue; y0 = Math.max(f.y, Math.min(f.b, y0)); y1 = Math.max(f.y, Math.min(f.b, y1)); }
    for (const B of boxes) if (segHits([x0, y0], [x1, y1], B)) hits.push([n, B.id]);
  }
  return hits;
}
const i1Show = async (page, geo, edges = [{ from: "a", to: "b", el: "next", label: "x" }]) => {
  await withGeo(page, geo);
  await showRaw(page, rawT9(edges));
  await page.waitForTimeout(200);
};

test("Т-Б21d: сусід справа в смузі стрілки — вихід з лівого краю кнопки, ламана не перетинає інших елементів кадру", async () => {
  const page = await open();
  await i1Show(page, geoWith({ right: I1_RIGHT }));
  const f = await frameOf(page, "a"), k = f.w / 1280, p = await ptsOf(page, 0);
  near(p[0][0], f.x + 500 * k, 2, "початок на лівому краї кнопки");
  near(p[0][1], f.y + 125 * k, 2, "на середині кнопки");
  assert.deepEqual(await i1Crossings(page, 0, f, [I1_RIGHT.r]), [], "ламана не різає сусіда");
  await page.close();
});

test("Т-Б21d: сусід зліва — вихід лишається правим; обидва боки зайняті — з середини краю кадру, підпис гучний", async () => {
  const page = await open();
  await i1Show(page, geoWith({ left: I1_LEFT }));
  let f = await frameOf(page, "a"), k = f.w / 1280, p = await ptsOf(page, 0);
  near(p[0][0], f.x + 700 * k, 2, "вільний правий бік — як було");
  await i1Show(page, geoWith({ left: I1_LEFT, right: I1_RIGHT }));
  f = await frameOf(page, "a"); k = f.w / 1280; p = await ptsOf(page, 0);
  near(p[0][0], f.r, 2, "початок на правому краї кадру");
  near(p[0][1], f.y + f.h / 2, 3, "посередині краю");
  assert.equal(await page.locator(".fv-lbl").first().evaluate((el) => el.classList.contains("off")), false, "підпис без елемента — гучний");
  await page.close();
});

test("Т-Б21d: сусід поза смугою стрілки (над/під кнопкою) і за краєм кадру не блокує", async () => {
  const page = await open();
  await i1Show(page, geoWith({ up: { r: [800, 20, 200, 60], role: "" }, down: { r: [800, 170, 200, 60], role: "" }, far: { r: [1300, 95, 100, 60], role: "" } }));
  const f = await frameOf(page, "a"), k = f.w / 1280, p = await ptsOf(page, 0);
  near(p[0][0], f.x + 700 * k, 2, "правий бік вільний");
  await page.close();
});

test("Т-Б21d: контейнер кнопки (охоплює її) не блокує", async () => {
  const page = await open();
  await i1Show(page, geoWith({ wrap: { r: [400, 80, 500, 100], role: "" } }));
  const f = await frameOf(page, "a"), k = f.w / 1280, p = await ptsOf(page, 0);
  near(p[0][0], f.x + 700 * k, 2, "вихід правий");
  await page.close();
});

test("Т-Б21d: стан↔свій екран тримається правого боку, навіть коли він зайнятий", async () => {
  const page = await open();
  await withGeo(page, null);
  await page.evaluate(() => window.setDeps({ geoOf: (k) => Promise.resolve(k === "signup" ? { v: 3, flow: { more: { r: [900, 300, 200, 50], role: "" }, blk: { r: [1150, 295, 100, 60], role: "" } }, links: [] } : null) }));
  await showRaw(page, rawT9([{ from: "b", to: "b#s1", el: "more" }]));
  await page.waitForTimeout(200);
  const f = await frameOf(page, "b"), k = f.w / 1280, p = await ptsOf(page, 0);
  near(p[0][0], f.x + 1100 * k, 2, "початок на правому краї кнопки");
  await page.close();
});

test("Т-Б21d: під час зуму — прямі замінники (stats.straight > 0), після затишшя — справжні маршрути (straight = 0, routed = усі видимі)", async () => {
  const page = await open();
  await camSettled(page);
  await page.waitForFunction(() => window.fv.stats().straight === 0 && window.fv.stats().visible > 0);
  const during = await page.evaluate(() => {
    const root = document.querySelector("#flow-root"), r = root.getBoundingClientRect();
    root.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, metaKey: true, clientX: r.left + 400, clientY: r.top + 300, bubbles: true, cancelable: true }));
    return window.fv.stats();
  });
  assert.ok(during.straight > 0, `під час зуму замінники: ${JSON.stringify(during)}`);
  assert.equal(during.routed + during.straight, during.visible);
  await page.waitForFunction(() => window.fv.stats().straight === 0, null, { timeout: 3000 });
  const after = await page.evaluate(() => window.fv.stats());
  assert.ok(after.visible > 0 && after.routed === after.visible, `після осідання усі справжні: ${JSON.stringify(after)}`);
  await page.close();
});

test("Т-Б21d: політ камери — замінники в русі, на фініші справжні маршрути; перерваний політ теж осідає", async () => {
  const page = await open();
  await camSettled(page);
  await page.waitForFunction(() => window.fv.stats().straight === 0 && window.fv.stats().visible > 0);
  await page.waitForTimeout(300);                                   // зуму «нещодавно» нема: замінники лише від польоту
  const fly = (dir) => page.evaluate(async (d) => {
    const root = document.querySelector("#flow-root");
    let max = 0;
    window.fv.focus("b");
    for (let i = 0; i < 12; i++) { await new Promise((res) => requestAnimationFrame(res)); max = Math.max(max, window.fv.stats().straight); }
    if (d === "cancel") root.dispatchEvent(new WheelEvent("wheel", { deltaX: 10, deltaY: 0, bubbles: true, cancelable: true }));
    return max;
  }, dir);
  assert.ok(await fly("end") > 0, "під час польоту були замінники");
  await camSettled(page);
  await page.waitForFunction(() => window.fv.stats().straight === 0, null, { timeout: 3000 });
  await page.evaluate(() => window.fv.fit());
  await camSettled(page);
  await page.waitForTimeout(300);
  assert.ok(await fly("cancel") > 0, "і при перериванні польоту панорамою");
  await page.waitForFunction(() => window.fv.stats().straight === 0, null, { timeout: 3000 });
  const st = await page.evaluate(() => window.fv.stats());
  assert.equal(st.routed, st.visible, "перерваний політ осів на справжніх маршрутах");
  await page.close();
});

test("Т-Б21d: запас EDGE_MARGIN — 150 на далекому зумі (< 0.12), 600 зблизька", async () => {
  const page = await open();
  await camSettled(page);
  const zoom = (dy) => page.evaluate((d) => {
    const root = document.querySelector("#flow-root"), r = root.getBoundingClientRect();
    root.dispatchEvent(new WheelEvent("wheel", { deltaY: d, metaKey: true, clientX: r.left + 400, clientY: r.top + 300, bubbles: true, cancelable: true }));
    return window.fv.camera().s;
  }, dy);
  let s = (await cam(page)).s;
  for (let i = 0; i < 60 && s >= 0.11; i++) s = await zoom(200);
  assert.ok(s < 0.12, `далекий зум: ${s}`);
  await page.waitForFunction(() => window.fv.stats().straight === 0 && window.fv.stats().margin === 150, null, { timeout: 3000 });
  for (let i = 0; i < 60 && s <= 0.5; i++) s = await zoom(-200);
  assert.ok(s > 0.5, `зблизька: ${s}`);
  await page.waitForFunction(() => window.fv.stats().straight === 0 && window.fv.stats().margin === 600, null, { timeout: 3000 });
  await page.close();
});

test("Т-Б21d: далекий зум — панорама менше за пів-запасу лише зсуває шар, більша — перемальовує (стрілка, що вийшла в запас, з'являється)", async () => {
  const page = await open();
  const nodes = Array.from({ length: 30 }, (_, i) => ({ id: "n" + i, page: "welcome", state: { q: String(i) }, pos: { col: i, row: 0 } }));
  const edges = Array.from({ length: 29 }, (_, i) => ({ from: "n" + i, to: "n" + (i + 1) }));
  await showRaw(page, { version: 3, flows: [{ id: "f", nodes, edges }] }, { scope: "far|f|1280" });
  await camSettled(page);
  await page.waitForFunction(() => window.fv.stats().straight === 0 && window.fv.stats().margin === 150, null, { timeout: 3000 });
  const d0 = await page.evaluate(() => window.fv.stats().draws);
  await page.evaluate(() => { const r = document.querySelector("#flow-root"); r.dispatchEvent(new WheelEvent("wheel", { deltaX: 40, deltaY: 0, bubbles: true, cancelable: true })); });
  assert.equal(await page.evaluate(() => window.fv.stats().draws), d0, "40 px < 75 — лише зсув шару");
  await page.evaluate(() => { const r = document.querySelector("#flow-root"); r.dispatchEvent(new WheelEvent("wheel", { deltaX: 80, deltaY: 0, bubbles: true, cancelable: true })); });
  assert.equal(await page.evaluate(() => window.fv.stats().draws), d0 + 1, "сумарно 120 px > 75 — повне малювання");
  await page.close();
});

/* ───────── Т-Б21c: два види стрілок, стани правок, чіпи, легенда ───────── */
const MARK_RAW = () => ({ version: 3, flows: [{ id: "f", title: "Ф", nodes: [
  { id: "s", kind: "start" }, { id: "a", page: "welcome", pos: { col: 0, row: 0 } }, { id: "b", page: "signup", pos: { col: 1, row: 0 } },
  { id: "c", page: "home", pos: { col: 2, row: 0 } }, { id: "e", kind: "end" }],
  edges: [
    { from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "e" },       // 0..2 — основний шлях s→a→b→e
    { from: "a", to: "c", kind: "when", when: "якщо так" },                        // 3
    { from: "c", to: "a", kind: "back" },                                          // 4
    { from: "b", to: "c", draft: true },                                           // 5
    { from: "c", to: "e", removing: true },                                        // 6
    { from: "c", to: "b", kind: "go", label: "інший" }] }] });                     // 7
async function openMark(extra = {}) {
  const page = await open({ width: 1600, height: 900 });
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "m|f|1280" }), MARK_RAW());
  await page.waitForSelector('.fv-edges g[data-e="7"]', { state: "attached" });
  await page.evaluate(() => window.fv.fit?.());
  await page.waitForTimeout(150);
  return page;
}
const edgeCss = (page, i, prop, part = "path.e") => page.evaluate(([k, p, q]) => {
  const el = document.querySelector(`.fv-edges g[data-e="${k}"] ${q}`);
  return el ? getComputedStyle(el)[p] : null;
}, [i, prop, part]);

test("Т-Б21c: основний шлях `sc` — 2.6, решта видів (go/when) — 1.4 без штрихів", async () => {
  const page = await openMark();
  assert.equal(await page.evaluate(() => [...document.querySelectorAll(".fv-edges g.sc")].map((g) => g.dataset.e).join()), "0,1,2");
  for (const i of [0, 1, 2]) assert.equal(await edgeCss(page, i, "strokeWidth"), "2.6px", `sc ${i}`);
  for (const i of [3, 7]) {
    assert.equal(await edgeCss(page, i, "strokeWidth"), "1.4px", `інше ${i}`);
    assert.equal(await edgeCss(page, i, "strokeDasharray"), "none", `без штрихів ${i}`);
  }
  await page.close();
});

test("Т-Б21c: ховер (`hl`) — 2.6 кольору --fv-hi; `cur` — 3.4", async () => {
  const page = await openMark();
  const hi = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = getComputedStyle(document.querySelector(".fv-stage")).getPropertyValue("--fv-hi"); document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  await page.evaluate(() => document.querySelector('.fv-edges g[data-e="7"]').classList.add("hl"));
  assert.equal(await edgeCss(page, 7, "strokeWidth"), "2.6px");
  assert.equal(await edgeCss(page, 7, "stroke"), hi);
  assert.equal(await edgeCss(page, 7, "fill", "path.head"), hi, "наконечник — того ж кольору");
  await page.evaluate(() => document.querySelector('.fv-edges g[data-e="1"]').classList.add("cur"));
  assert.equal(await edgeCss(page, 1, "strokeWidth"), "3.4px");
  await page.close();
});

test("Т-Б21c: чернетка — штрих 7 5, ширина 2, колір --local-pin; «буде прибрано» — штрих 4 5, --bad-ink; стан сильніший за ховер", async () => {
  const page = await openMark();
  const col = (v) => page.evaluate((n) => { const d = document.createElement("i"); d.style.color = `var(${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, v);
  assert.equal(await edgeCss(page, 5, "strokeDasharray"), "7px, 5px");
  assert.equal(await edgeCss(page, 5, "strokeWidth"), "2px");
  assert.equal(await edgeCss(page, 5, "stroke"), await col("--local-pin"));
  assert.equal(await edgeCss(page, 6, "strokeDasharray"), "4px, 5px");
  assert.equal(await edgeCss(page, 6, "stroke"), await col("--bad-ink"));
  await page.evaluate(() => { for (const i of [5, 6]) document.querySelector(`.fv-edges g[data-e="${i}"]`).classList.add("hl"); });
  assert.equal(await edgeCss(page, 5, "stroke"), await col("--local-pin"), "ховер не перебиває колір чернетки");
  assert.equal(await edgeCss(page, 6, "stroke"), await col("--bad-ink"), "ховер не перебиває «буде прибрано»");
  await page.close();
});

test("Т-Б21c: ребра `back` сховані типово; видимі, коли вибрані; чернетка-back видима; опція back їх вмикає", async () => {
  const page = await openMark();
  const shown = () => page.evaluate(() => { const g = document.querySelector('.fv-edges g[data-e="4"]'); return getComputedStyle(g).display !== "none"; });
  assert.equal(await shown(), false, "back схований типово");
  await page.evaluate(() => window.fv.select({ type: "edge", id: 4 }));
  await page.waitForTimeout(50);
  assert.equal(await shown(), true, "вибране back видно");
  await page.evaluate(() => window.fv.select(null));
  await page.waitForTimeout(50);
  assert.equal(await shown(), false);
  await page.evaluate(() => window.fv.setOptions({ back: true }));
  assert.equal(await shown(), true, "опція back");
  const raw = MARK_RAW(); raw.flows[0].edges[4].draft = true;
  await page.evaluate(() => window.fv.setOptions({ back: false }));
  await page.evaluate((r) => window.show({ parsed: window.mkParsed(r), scope: "m2|f|1280" }), raw);
  await page.waitForTimeout(100);
  assert.equal(await shown(), true, "back-чернетка видима");
  await page.close();
});

test("Т-Б21c: типові опції — an.data і an.go вимкнені, back і nav вимкнені; back/nav — лише булеві", async () => {
  const page = await open();
  const o = await page.evaluate(() => window.fv.options());
  assert.equal(o.an.data, false); assert.equal(o.an.go, false);
  assert.equal(o.back, false); assert.equal(o.nav, false);
  await page.evaluate(() => window.fv.setOptions({ back: "yes", nav: 1 }));
  const o2 = await page.evaluate(() => window.fv.options());
  assert.equal(o2.back, false); assert.equal(o2.nav, false);
  await page.close();
});

test("Т-Б21c: чіпи — білі, з рамкою --fv-chip-border, вага 500, без курсиву й бурштину; умова — приглушена", async () => {
  const page = await openMark();
  await page.evaluate(() => window.fv.select({ type: "edge", id: 3 }));
  await page.waitForTimeout(80);
  const info = await page.evaluate(() => {
    const one = (q) => { const el = document.querySelector(q); if (!el) return null; const c = getComputedStyle(el); return { fs: c.fontStyle, fw: c.fontWeight, bg: c.backgroundColor, bc: c.borderTopColor, color: c.color }; };
    const tok = (n) => { const d = document.createElement("i"); d.style.color = `var(${n})`; document.querySelector(".fv-stage").append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
    return { when: one('.fv-lbl[data-e="3"]'), other: one('.fv-lbl[data-e="7"]'), draft: one('.fv-lbl[data-e="5"]'), chip: tok("--fv-chip-border"), muted: tok("--muted"), ink: tok("--text") };
  });
  for (const k of ["when", "other"]) {
    const c = info[k];
    assert.ok(c, `чіп ${k} є`);
    assert.notEqual(c.fs, "italic", `${k}: без курсиву`);
    assert.equal(c.fw, "500", `${k}: вага`);
    assert.equal(c.bg, "rgb(255, 255, 255)", `${k}: білий фон`);
    assert.equal(c.bc, info.chip, `${k}: рамка з токена`);
  }
  assert.equal(info.other.color, info.ink);
  assert.equal(info.when.color, info.muted, "умова — приглушеним чорнилом");
  await page.close();
});

test("Т-Б21c: легенда — рівно 5 рядків без підписів-підказок; типові стрілки без штрихів, чернетка/прибирання — зі штрихами", async () => {
  const page = await open();
  await legendOpen(page);
  const rows = await page.locator(".fv-legend .fv-lg-line").evaluateAll((l) => l.map((e) => ({ t: e.textContent.trim(), kids: e.children.length, small: e.querySelectorAll("small,i,em").length })));
  assert.equal(rows.length, 5);
  for (const r of rows) { assert.equal(r.kids, 2, "зразок + один підпис"); assert.equal(r.small, 0); }
  assert.deepEqual(rows.map((r) => r.t), ["Головний шлях", "Інші переходи", "Назад і скасування", "Ще не створено", "Буде прибрано"]);
  const sw = await page.locator(".fv-legend .fv-lg-line").evaluateAll((l) => l.map((e) => { const p = e.querySelector("path.e"); const c = getComputedStyle(p); return [c.strokeWidth, c.strokeDasharray]; }));
  assert.deepEqual(sw[0][1], "none"); assert.deepEqual(sw[1][1], "none");
  assert.notEqual(sw[3][1], "none"); assert.notEqual(sw[4][1], "none");
  assert.ok(parseFloat(sw[0][0]) > parseFloat(sw[1][0]), "головна товща за решту");
  await page.close();
});

/* ── Т-Б21a: підпис вкладеного блоку на далекому зумі ── */
/* 8 екранів у ряду (далекий зум), вкладений блок x під третім екраном, екран y ще нижче; g має 12 екранів — довгий підпис. */
/* 20 колонок: масштаб такий малий, що підпис («флоу · 12 екранів») ширший за сам блок */
const CAP_N = 20;
const capRaw = (extraEdges = []) => ({ version: 3, flows: [
  { id: "f", nodes: [
    ...Array.from({ length: CAP_N }, (_, i) => ({ id: `n${i}`, page: "welcome", state: { q: String(i) }, pos: { col: i, row: 0 } })),
    { id: "x", kind: "sub", flow: "g", pos: { col: 3, row: 1 } }, { id: "y", page: "signup", pos: { col: 3, row: 2 } }],
  edges: [...Array.from({ length: CAP_N - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })), { from: "n3", to: "x" }, { from: "x", to: "y" }, ...extraEdges] },
  { id: "g", title: "g", parent: "f", nodes: Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, page: "home", state: { q: String(i) }, pos: { col: i, row: 0 } })), edges: [] }] });
/* Кожне ребро: скільки точок його ламаної (екранні px) потрапляє в прямокутник підпису блоку x (±1 px). */
async function capHits(page) {
  return page.evaluate(() => {
    const c = document.querySelector('.fv-node[data-node="x"] .fv-sub-out').getBoundingClientRect(), hits = [];
    document.querySelectorAll(".fv-edges path.e").forEach((p) => {
      if (p.closest("g").style.display === "none") return;
      const L = p.getTotalLength(), m = p.getScreenCTM();
      let n = 0;
      for (let i = 0; i <= 200; i++) { const q = p.getPointAtLength(L * i / 200), x = q.x * m.a + m.e, y = q.y * m.d + m.f; if (x > c.left - 1 && x < c.right + 1 && y > c.top - 1 && y < c.bottom + 1) n++; }
      hits.push([p.dataset.e, n]);
    });
    return { cap: { w: c.width, h: c.height }, hits };
  });
}
async function openCap(raw) {
  const page = await open({ width: 1440, height: 900 });
  await showRaw(page, raw, { width: 375, scope: `cap${Math.random()}|f|375` });
  await page.waitForFunction((n) => window.fv.stats().straight === 0 && window.fv.stats().visible >= n, raw.flows[0].edges.length);
  await page.waitForTimeout(250);
  assert.equal(await stageHas(page, "schema"), true, "далекий зум — схема");
  return page;
}

test("Т-Б21a: автовибір порту sub уникає низу — ребро з блоку вниз виходить збоку, лінії не зачіпають підпису", async () => {
  const page = await openCap(capRaw());
  const { cap, hits } = await capHits(page);
  assert.ok(cap.w > 0 && cap.h > 0, "підпис видно");
  assert.deepEqual(hits.filter(([, n]) => n > 0), [], "жодна лінія не лягає на підпис");
  const [x0, y0] = await startOf(page, CAP_N);
  const box = await page.locator('.fv-node[data-node="x"] > .fv-sub-card').boundingBox(), root = await page.locator("#flow-root").boundingBox();
  assert.ok(Math.abs(y0 - (box.y - root.y + box.height)) > 3, `ребро x→y не стартує з нижнього краю блоку (${y0})`);
  assert.equal(await page.locator('.fv-node[data-node="x"] .fv-sub-out').evaluate((e) => e.classList.contains("fv-cap-hide")), false, "підпис не ховається");
  void x0;
  await page.close();
});

test("Т-Б21a: явна сторона B на блоці — підпис отримує fv-cap-hide і не видимий; без неї — видимий", async () => {
  const page = await openCap(capRaw([{ from: "x", to: "n6", fromSide: "B" }]));
  const out = page.locator('.fv-node[data-node="x"] .fv-sub-out');
  assert.equal(await out.evaluate((e) => e.classList.contains("fv-cap-hide")), true);
  assert.equal(await out.evaluate((e) => getComputedStyle(e).visibility), "hidden");
  await page.close();
});

test("Т-Б21a: підпис — перешкода маршрутизації: ребро повз блок не перетинає його підпису", async () => {
  /* n3→y із правого боку в правий: вертикаль біля правого краю n3 лежить поза блоком x, але в межах довшого за нього підпису */
  const page = await openCap(capRaw([{ from: "n3", to: "y", fromSide: "R", toSide: "R" }]));
  const { hits } = await capHits(page);
  assert.ok(hits.some(([e]) => e === String(CAP_N + 1)), "ребро n3→y є серед намальованих");
  assert.deepEqual(hits.filter(([, n]) => n > 0), [], "жодна лінія не лягає на підпис");
  await page.close();
});

/* ── Т-Б21b: іменовані Старт/Фініш ── */
const TERM_NAMES = { s: "Вхід у кабінет", e: "Оплачено" };
async function openTerm(names = TERM_NAMES) {
  const page = await open();
  await page.evaluate((nm) => {
    const f = window.BASE.flows[0];
    for (const n of f.nodes) if (nm[n.id] !== undefined) n.label = nm[n.id];
    window.show({});
  }, names);
  await page.evaluate(() => window.fv.fit());
  await camSettled(page);
  return page;
}
const termBox = (page, id) => page.evaluate((i) => { const r = document.querySelector(`.fv-node[data-node="${i}"]`).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100); }, id);
const termOp = (page, id, sel) => page.evaluate(([i, s]) => Number(getComputedStyle(document.querySelector(`.fv-node[data-node="${i}"] ${s}`)).opacity), [id, sel]);

test("Т-Б21b: власна назва — пілюля з кікером над іменем, крапка й підпис; типова назва — лише кікер (без імені)", async () => {
  const page = await openTerm({ s: "Вхід у кабінет", e: "Finish" });
  const txt = (id, sel) => page.locator(`.fv-node[data-node="${id}"] ${sel}`).first().textContent();
  assert.equal(await txt("s", ".fv-tn small"), "Старт");
  assert.equal(await txt("s", ".fv-tn .fv-tname"), "Вхід у кабінет");
  assert.equal(await txt("s", ".fv-tcap small"), "Старт");
  assert.equal(await txt("s", ".fv-tcap span"), "Вхід у кабінет");
  assert.equal(await page.locator('.fv-node[data-node="s"] .fv-tdot').count(), 1);
  assert.equal(await page.locator('.fv-node[data-node="s"] .fv-tn .fv-tname').evaluate((e) => getComputedStyle(e).display), "block", "ім'я видно");
  assert.equal(await txt("e", ".fv-tn small"), "Фініш");
  for (const sel of [".fv-tn .fv-tname", ".fv-tcap span"]) assert.equal(await page.locator(`.fv-node[data-node="e"] ${sel}`).evaluate((e) => getComputedStyle(e).display), "none", `Фініш з типовою англ. назвою «Finish»: ${sel} сховано`);
  const small = await page.locator('.fv-node[data-node="s"] .fv-tn small').evaluate((e) => { const c = getComputedStyle(e); return [c.textTransform, c.opacity, c.letterSpacing !== "normal"]; });
  assert.deepEqual(small, ["uppercase", "0.72", true], "кікер: капс, opacity .72");
  const b = await page.locator('.fv-node[data-node="s"] .fv-tn .fv-tname').evaluate((e) => { const c = getComputedStyle(e); return [c.fontWeight, c.textOverflow, c.whiteSpace]; });
  assert.deepEqual(b, ["700", "ellipsis", "nowrap"], "ім'я: жирне, з трикрапкою");
  await page.close();
});

test("Т-Б21b: ім'я змінюється разом із label (перемальовка), а скидання на типове ховає ім'я", async () => {
  const page = await openTerm();
  await page.evaluate(() => { window.BASE.flows[0].nodes[0].label = "Інше"; window.show({}); });
  assert.equal(await page.locator('.fv-node[data-node="s"] .fv-tn .fv-tname').textContent(), "Інше");
  await page.evaluate(() => { delete window.BASE.flows[0].nodes[0].label; window.show({}); });
  assert.equal(await page.locator('.fv-node[data-node="s"] .fv-tn .fv-tname').evaluate((e) => getComputedStyle(e).display), "none");
  assert.equal(await page.locator('.fv-node[data-node="s"] .fv-tn small').textContent(), "Старт");
  await page.close();
});

test("Т-Б21b: кросфейд за --t — далеко видно лише крапку з підписом, зблизька лише пілюлю", async () => {
  const page = await openTerm();
  const far = await page.evaluate(() => window.fv.stats?.().t ?? null);
  void far;
  assert.equal(await stageHas(page, "schema"), true, "вписано далеко — схема");
  assert.equal(await termOp(page, "s", ".fv-tn"), 0, "t=0: пілюлі не видно");
  assert.equal(await termOp(page, "s", ".fv-tdot"), 1, "t=0: крапку видно");
  assert.equal(await termOp(page, "s", ".fv-tcap"), 1, "t=0: підпис видно");
  await page.evaluate(() => window.fv.focus("a")); await camSettled(page);
  assert.equal(await stageHas(page, "schema"), false, "зблизька — кадри");
  assert.equal(await termOp(page, "s", ".fv-tn"), 1, "t=1: пілюлю видно");
  assert.equal(await termOp(page, "s", ".fv-tdot"), 0, "t=1: крапки нема");
  assert.equal(await termOp(page, "s", ".fv-tcap"), 0, "t=1: підпису нема");
  assert.equal(await termOp(page, "e", ".fv-tn"), 1);
  assert.equal(await termOp(page, "e", ".fv-tdot"), 0);
  await page.close();
});

test("Т-Б21b: крапка 13 px екранного розміру на будь-якому зумі; Старт заповнений, Фініш — біле коло з кільцем 3 px; підпис під крапкою", async () => {
  const page = await openTerm();
  const dot = (id) => page.evaluate((i) => {
    const d = document.querySelector(`.fv-node[data-node="${i}"] .fv-tdot`), r = d.getBoundingClientRect(), c = getComputedStyle(d);
    const cap = document.querySelector(`.fv-node[data-node="${i}"] .fv-tcap`).getBoundingClientRect();
    return { w: r.width, h: r.height, cw: parseFloat(c.width), bg: c.backgroundColor, shadow: c.boxShadow, capTop: cap.top, dotBottom: r.bottom, capMid: cap.left + cap.width / 2, dotMid: r.left + r.width / 2 };
  }, id);
  const s1 = await dot("s"), e1 = await dot("e");
  const k1 = (await cam(page)).s;
  await page.evaluate(() => window.fv.focus("a")); await camSettled(page);
  const s2 = await dot("s"), k2 = (await cam(page)).s;
  assert.notEqual(k1, k2, "масштаб камери змінився");
  for (const [n, d] of [["Старт, далеко", s1], ["Фініш, далеко", e1], ["Старт, зблизька", s2]]) assert.ok(Math.abs(d.w - 13) < 0.6 && Math.abs(d.h - 13) < 0.6, `${n}: 13 px, а вийшло ${d.w}×${d.h}`);
  assert.equal(s1.shadow, "none", "Старт заповнений без кільця");
  assert.match(e1.shadow, /inset/, "Фініш — внутрішнє кільце");
  assert.notEqual(e1.bg, s1.bg, "Фініш не заповнений кольором Старту");
  const ring = Number(/(\d+(?:\.\d+)?)px inset/.exec(e1.shadow)?.[1]), sz = e1.cw;
  assert.ok(Math.abs(ring / sz - 3 / 13) < 0.01, `кільце 3 з 13 px: ${ring}/${sz}`);
  assert.ok(s1.capTop > s1.dotBottom - 1 && s1.capTop - s1.dotBottom < 12, `підпис просто під крапкою (${s1.capTop - s1.dotBottom})`);
  assert.ok(Math.abs(s1.capMid - s1.dotMid) < 1, "підпис по центру під крапкою");
  await page.close();
});

test("Т-Б21b: коробка вузла Старт/Фініш не залежить від назви (ширина, висота, місце — ті самі)", async () => {
  const a = await openTerm({}), b = await openTerm({ s: "Дуже довга назва початку флоу, що не вміщується в пілюлю", e: "Фініш" });
  for (const id of ["s", "e"]) assert.deepEqual(await termBox(b, id), await termBox(a, id), `${id}: коробка та сама`);
  await a.close(); await b.close();
});
