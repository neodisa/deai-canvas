/**
 * Режим «Флоу» в оболонці (Flow 2а, T13c-1 — каркас): стан трьох режимів, адреса `m=f`/`fl=`, `dc-mode`, порожній `#flow-root`,
 * ⌥M між «Макетом» і останнім режимом полотна, коментарі у «Флоу» вимкнені. Наповнення полотна — T13c-2/T13c-3.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { runShoot } from "../../bin/shoot.mjs";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 56500;
const VIEW = { width: 1400, height: 900 };
const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

async function openApp(browser, url) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForSelector('[data-act="mode"][data-val="flow"]');
  return page;
}
/** Камера «Огляду» (transform `#world`), коли вона перестала рухатись (вписування й зум анімуються). */
async function settledCam(page) {
  let prev = null;
  for (let i = 0; i < 40; i++) {
    const cur = await page.evaluate(() => document.getElementById("world").style.transform);
    if (cur && cur === prev) return cur;
    prev = cur; await page.waitForTimeout(150);
  }
  throw new Error("камера не заспокоїлась");
}
const flowBtn = (page) => page.locator('[data-act="mode"][data-val="flow"]');
const pressedIs = (page, v) => page.waitForFunction((x) => document.querySelector(`[data-act="mode"][data-val="${x}"]`)?.getAttribute("aria-pressed") === "true", v);

const put = (page, flow) => page.evaluate(async (flow) => {
  const g = await (await fetch("/api/flow?it=it1")).json();
  return (await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ it: "it1", flow, rev: g.rev }) })).json();
}, flow);
const evil = '<img src=x onerror="window.__xss=1">';
const flowOf = (id, nodes = [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges = [{ from: "s", to: "e" }], extra = {}) => ({ id, nodes, edges, ...extra });
const worldCam = (page) => page.evaluate(() => document.getElementById("world").style.transform);

test("режим «Флоу» в оболонці", async (t) => {
  const { dir } = taskFixture({ html: PAGE, pages: ["holovna", "poshuk"] });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("клік «Флоу»: m=f в адресі, #flow-root видно, #canvas і рамка приховані; reload лишає «Флоу»", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForFunction(() => /m=f/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /v=flow|m=o/);
    assert.equal(await page.locator("#flow-root").isVisible(), true);
    assert.equal(await page.locator("#flow-head").count(), 1);
    assert.equal(await page.locator("#canvas").isVisible(), false);
    assert.equal(await page.locator("#stage").isVisible(), false);
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "true");
    await page.close();
  });

  await t.test("старе посилання m=o&v=flow відкриває «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.goto(`${url}/app/#m=o&v=flow`);
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    await page.waitForFunction(() => /m=f/.test(location.hash));   // перший render переписує адресу — не читати хеш раніше
    assert.match(await page.evaluate(() => location.hash), /m=f/);
    await page.close();
  });

  await t.test("dc-mode читається ЛИШЕ при порожній адресі: «Макет» з місцем в адресі reload не міняє", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "flow"));
    await page.goto(`${url}/app/#it=it1&p=holovna`);
    await page.reload();
    await page.waitForSelector("#bar");
    await pressedIs(page, "layout");
    assert.doesNotMatch(await page.evaluate(() => location.hash), /m=f/, "dc-mode не мав перебити адресу");
    assert.equal(await page.locator("#flow-root").isVisible(), false);
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "false");
    await page.close();
  });

  await t.test("порожня адреса + dc-mode=flow → «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "flow"));
    await page.goto(`${url}/app/`);
    await page.evaluate(() => history.replaceState(null, "", location.pathname));   // перший render міг уже записати місце в адресу
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    await page.waitForFunction(() => /m=f/.test(location.hash));
    assert.match(await page.evaluate(() => location.hash), /m=f/);
    assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#canvas").isVisible(), false);
    await page.close();
  });

  await t.test("fl не переноситься з відкинутого посилання: невідома ітерація лишає m=f, але не fl", async () => {
    const page = await openApp(browser, url);
    await page.goto(`${url}/app/#it=ghost-it&m=f&fl=zzz`);
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    await page.waitForFunction(() => !/fl=zzz/.test(location.hash) && /m=f/.test(location.hash));   // перший render ще не переписав адресу
    const hash = await page.evaluate(() => location.hash);
    assert.match(hash, /m=f/);
    assert.doesNotMatch(hash, /fl=zzz/, "fl належить ітерації відкинутого посилання");
    await page.close();
  });

  await t.test("відкинуте посилання (інша задача при reload): m=f лишається, fl — ні", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => history.replaceState(null, "", "#t=no-such-task&it=it1&m=f&fl=zzz"));
    await page.reload();
    await page.waitForSelector("#flow-root:not([hidden])");
    await page.waitForFunction(() => /m=f/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=zzz/);
    await page.close();
  });

  await t.test("⌘K «Макет / Полотно»: з «Макета» веде в останній режим полотна («Флоу»)", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.removeItem("dc-mode"));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await pressedIs(page, "layout");
    await page.keyboard.press("Control+k");
    await page.locator("#palq").waitFor({ state: "visible" });
    await page.fill("#palq", "Полотно");
    await page.waitForFunction(() => document.querySelectorAll(".pal-it").length === 1, null, { timeout: 3000 });
    await page.keyboard.press("Enter");
    await pressedIs(page, "flow");
    await page.close();
  });

  await t.test("без flow.json і з flows:[] — чернетка з бейджем; адреса без fl", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForSelector("#flow-head .fv-draft-badge");
    assert.ok(await page.locator("#flow-head .fv-draft-badge").isVisible(), "бейдж «агент ще не описав»");
    assert.ok(await page.locator("#flow-root .fv-node").count() >= 2, "чернетка малює вузли (Старт + сторінки)");
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=/);
    await put(page, { version: 3, flows: [] });
    await page.reload();
    await page.waitForSelector("#flow-head .fv-draft-badge");
    await page.close();
  });

  await t.test("побитий/весь-викинутий flow.json — перелік проблем, чернетки й бейджа НЕМАЄ", async () => {
    const page = await openApp(browser, url);
    await put(page, { version: 3, flows: [{ nodes: [] }] });
    await flowBtn(page).click();
    await page.waitForSelector("#flow-root #cv-flow-problems");
    assert.equal(await page.locator("#flow-head .fv-draft-badge").count(), 0);
    assert.equal(await page.locator("#flow-root .fv-node").count(), 0);
    await page.close();
  });

  await t.test("перевірки: рівень флоу — бейдж «⚠ N» у заголовку з текстами; текст — текстом", async () => {
    const page = await openApp(browser, url);
    await put(page, { version: 3, flows: [{ id: "f", title: evil, nodes: [{ id: "s", kind: "start" }], edges: [] }] });
    await flowBtn(page).click();
    await page.waitForSelector("#flow-head .fv-checks");
    assert.match(await page.locator("#flow-head .fv-checks").textContent(), /[1-9]/);
    await page.locator("#flow-head .fv-checks").click();
    assert.ok(await page.locator("#flow-head .fv-checks-list li").count() >= 1, "перелік текстів перевірок");
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator("#flow-head img").count(), 0);
    assert.equal(await page.locator("#flow-root img[src=x]").count(), 0);
    await page.close();
  });

  await t.test("колесо над полотном «Флоу» НЕ рухає прихований світ «Огляду» (#flow-root — сусід #canvas)", async () => {
    const page = await openApp(browser, url);
    await put(page, { version: 3, flows: [flowOf("f")] });
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await page.waitForSelector("#canvas:not([hidden])");
    await page.waitForFunction(() => document.getElementById("world").style.transform);
    const before = await worldCam(page);
    await flowBtn(page).click();
    await page.waitForSelector("#flow-root .fv-node");
    const box = await page.locator("#flow-root").boundingBox();
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, -600); await page.keyboard.up("Meta");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await page.waitForSelector("#canvas:not([hidden])");
    assert.equal(await worldCam(page), before, "камера «Огляду» не змінилась");
    await page.close();
  });

  await t.test("fl з адреси — недовірене: невідомий → перший флоу; dc-flow-last:<задача>:<it> — запасний", async () => {
    const page = await openApp(browser, url);
    await put(page, { version: 3, flows: [flowOf("f"), flowOf("g")] });
    await page.goto(`${url}/app/#it=it1&m=f&fl=zzz`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => /fl=f(&|$)/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=zzz/);
    await page.evaluate(() => localStorage.setItem("dc-flow-last:fixture:it1", "g"));
    await page.evaluate(() => history.replaceState(null, "", "#it=it1&m=f&fl=nope"));
    await page.reload();
    await page.waitForFunction(() => /fl=g(&|$)/.test(location.hash));
    await page.close();
  });

  await t.test("геометрія для перевірок — лише типової ширини (без @), навіть коли полотно на 375", async () => {
    const page = await openApp(browser, url);
    const urls = [];
    page.on("request", (r) => { if (/\/shot-geo\?/.test(r.url())) urls.push(decodeURIComponent(r.url())); });
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "375"));
    await put(page, { version: 3, flows: [flowOf("f", [{ id: "s", kind: "start" }, { id: "a", page: "holovna" }, { id: "e", kind: "end" }], [{ from: "s", to: "a" }, { from: "a", to: "e" }])] });
    await page.reload();
    await flowBtn(page).click();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => /shot-geo/.test(e.name)));
    assert.ok(urls.some((u) => /node=holovna&/.test(u)), `запиту геометрії типової ширини нема: ${urls.join(" | ")}`);
    await page.close();
  });

  await t.test("⌥M: з «Флоу» → «Макет» → знову «Флоу» (запамʼятований режим полотна); з «Огляду» → «Макет» → «Огляд»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.removeItem("dc-mode"));
    const altM = () => page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true })));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await altM(); await pressedIs(page, "layout");
    await altM(); await pressedIs(page, "flow");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await altM(); await pressedIs(page, "layout");
    await altM(); await pressedIs(page, "overview");
    await page.close();
  });

  await t.test("«Флоу» ↔ «Огляд» напряму: перемикач не ковтає перехід між режимами полотна", async () => {
    const page = await openApp(browser, url);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.locator("#flow-root").isVisible(), true);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await page.waitForSelector("#canvas:not([hidden])");
    assert.equal(await page.locator("#flow-root").isVisible(), false);
    await page.close();
  });

  await t.test("у «Флоу» C і кнопка «Коментарі» не відкривають панель; кнопка острівця disabled", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.keyboard.press("c");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 0);
    assert.equal(await page.locator('#isl-tools [data-act="comments"]').isDisabled(), true);
    await page.close();
  });

  await t.test("геометрія: #flow-root закінчується там само, де #canvas, за КОЖНОЇ комбінації правих панелей", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForSelector("#flow-root:not([hidden])");
    const combos = [];
    for (const right of ["", "with-insp", "with-cmt", "with-mod", "with-hist"])
      for (const left of [[], ["with-panel"], ["with-panel", "panel-collapsed"]])
        combos.push([...left, ...(right ? [right] : [])]);
    for (const cls of combos) {
      const r = await page.evaluate((cls) => {
        const b = document.body, all = ["with-panel", "panel-collapsed", "with-insp", "with-cmt", "with-mod", "with-hist"];
        const before = all.filter((c) => b.classList.contains(c));
        for (const c of all) b.classList.toggle(c, cls.includes(c));
        const cv = document.getElementById("canvas"), fr = document.getElementById("flow-root");
        const was = cv.hidden; cv.hidden = false;
        const out = { cv: cv.getBoundingClientRect(), fr: fr.getBoundingClientRect() };
        cv.hidden = was;
        for (const c of all) b.classList.toggle(c, before.includes(c));
        return { cvL: out.cv.left, cvR: out.cv.right, frL: out.fr.left, frR: out.fr.right };
      }, cls);
      assert.deepEqual([r.frL, r.frR], [r.cvL, r.cvR], `#flow-root має збігатися з #canvas при ${cls.join(".") || "(без панелей)"}`);
    }
    await page.close();
  });

  await t.test("Назад/Вперед і зміна хеша вручну (hashchange) доходять до «Флоу» і ставлять id флоу", async () => {
    const page = await openApp(browser, url);
    await page.waitForFunction(() => /it=it1/.test(location.hash));
    await put(page, { version: 3, flows: [flowOf("aaa"), flowOf("bbb")] });
    await page.evaluate(() => { location.hash = "#it=it1&m=f&fl=aaa"; });
    await pressedIs(page, "flow");
    await page.waitForFunction(() => /fl=aaa/.test(location.hash));
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await page.waitForFunction(() => /m=o/.test(location.hash));
    await page.click('[data-act="navback"]');
    await pressedIs(page, "flow");
    await page.waitForFunction(() => /m=f/.test(location.hash) && /fl=aaa/.test(location.hash));
    await page.click('[data-act="navfwd"]');
    await pressedIs(page, "overview");
    await page.close();
  });

  await t.test("dc-mode=overview + порожня адреса → «Огляд»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "overview"));
    await page.goto(`${url}/app/`);
    await page.evaluate(() => history.replaceState(null, "", location.pathname));
    await page.reload();
    await pressedIs(page, "overview");
    await page.waitForSelector("#canvas:not([hidden])");
    assert.equal(await page.locator("#flow-root").isVisible(), false);
    await page.close();
  });

  await t.test("клік «Флоу» пише dc-mode; reload з порожньою адресою → «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.removeItem("dc-mode"));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.evaluate(() => localStorage.getItem("dc-mode")), "flow");
    await page.evaluate(() => history.replaceState(null, "", location.pathname));
    await page.reload();
    await pressedIs(page, "flow");
    await page.close();
  });

  await t.test("dc-mode=flow при місці в адресі: ⌥M веде в «Флоу» (lastCanvas відновлено з dc-mode)", async () => {
    const page = await openApp(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-mode", "flow"));
    await page.goto(`${url}/app/#it=it1&p=holovna`);
    await page.reload();
    await pressedIs(page, "layout");
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true })));
    await pressedIs(page, "flow");
    await page.close();
  });

  await t.test("вхід у «Флоу» з «Огляду» вимикає режим коментування «Огляду»", async () => {
    const page = await openApp(browser, url);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await page.waitForSelector("#canvas [data-comment-layer]", { state: "attached", timeout: 10000 });
    await page.keyboard.press("c");
    await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "режим коментування «Огляду» вимкнено");
    await page.close();
  });

  await t.test("камера «Огляду» переживає перемикання «Огляд» ↔ «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    const fitted = await settledCam(page);
    await page.evaluate(() => { document.getElementById("canvas").dispatchEvent(new WheelEvent("wheel", { deltaY: -300, deltaX: 0, ctrlKey: true, clientX: 600, clientY: 400, bubbles: true, cancelable: true })); });
    const cam = await settledCam(page);
    assert.notEqual(cam, fitted, "зум мусить зрушити камеру (інакше тест нічого не доводить)");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    assert.equal(await settledCam(page), cam, "камера «Огляду» не скинута");
    await page.close();
  });

  await t.test("панель коментарів, відкрита в «Макеті», закривається при вході у «Флоу»", async () => {
    const page = await openApp(browser, url);
    await page.locator('#isl-tools [data-act="comments"]').click();
    await page.waitForSelector("#cmt-panel:not([hidden])");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 0);
    await page.close();
  });
});

test("флоу не переходить між задачами з однаковим id ітерації (it1 в обох)", async (t) => {
  const A = taskFixture({ html: PAGE });
  const B = taskFixture({ html: PAGE });
  const { child, url } = await startServer(null, { portBase: PORT_BASE + 300, spaces: [
    { name: "Studio", id: "studio", color: "space-2", tasks: { ta: { dir: A.dir, title: "Задача A" }, tb: { dir: B.dir, title: "Задача B" } } },
  ] });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  const sw = (id) => page.evaluate((id) => fetch("/api/task-switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).then((r) => r.status), id);
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#bar");
  const both = { version: 3, flows: [flowOf("aaa"), flowOf("bbb")] };
  await sw("ta"); await put(page, both);
  await sw("tb"); await put(page, both);      // у задачі B ті самі id флоу, і та сама ітерація it1
  await sw("ta");
  await page.goto(`${url}/app/#sp=studio&t=ta&it=it1&m=f&fl=bbb`);
  await pressedIs(page, "flow");
  await page.waitForFunction(() => /t=ta/.test(location.hash) && /fl=bbb/.test(location.hash));
  await page.click('#tabs [data-act="home"]');
  await page.click('#th-grid .th-card[data-id="tb"]');
  /* Проміжний `render()` під час перемикання може на мить лишити стару адресу — важить усталений стан. */
  await page.waitForFunction(() => /t=tb/.test(location.hash) && /m=f/.test(location.hash) && /fl=aaa/.test(location.hash), null, { timeout: 8000 });
  assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=bbb/, "у задачі B — її перший флоу, а не вибраний у задачі A");
  await page.close();
});

/* ── «Флоу» зі справжніми знімками: геометрія, камера, заголовок, клавіші ── */
const SPAGE = (id, extra = "") => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:20px;height:1200px">
<div style="height:180px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px,#2c3 20px 30px,#fd0 30px 40px)"></div><h1>${id}</h1>${extra}</body></html>`;
const LINKS = (id) => SPAGE(id, id === "holovna" ? `<a href="../poshuk/index.html">До пошуку</a>` : `<a href="../holovna/index.html">Назад</a>`);
const FLOW3 = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "a", page: "holovna" }, { id: "b", page: "poshuk" }, { id: "e", kind: "end" }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "e" }] }] };
const FLOW2 = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }] };

test("«Флоу» зі знімками", async (t) => {
  const { dir, it1 } = taskFixture({ html: (id) => SPAGE(id) });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + 400 });
  t.after(() => child.kill());
  const shoot = () => runShoot({ dir: it1, it: "it1", url, all: true, now: "26.11.2026 12:00", launch: () => chromium.launch(), onProgress: () => {} });
  assert.deepEqual((await shoot()).failed, []);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const fresh = async (flow, hash = "#it=it1&m=f", vp = VIEW) => {
    const page = await browser.newPage({ viewport: vp });
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    if (flow) await put(page, flow);
    await page.goto(`${url}/app/${hash}`);
    await page.reload();
    return page;
  };
  const rects = (page) => page.evaluate(() => {
    const h = document.querySelector("#flow-head").getBoundingClientRect(), o = document.querySelector("#flow-root .fv-host").getBoundingClientRect(), r = document.querySelector("#flow-root").getBoundingClientRect();
    return { hb: h.bottom, ot: o.top, ob: o.bottom, rb: r.bottom, oh: o.height };
  });

  await t.test("C1: хост полотна — під заголовком на всю решту; вузли видно; камера вписана; кадри з &v=", async () => {
    const page = await fresh(FLOW3, "#it=it1&m=f&fl=f");
    await page.waitForSelector("#flow-root img.fv-img", { state: "attached" });   // на схемі кадри приховані навмисно (видно з рівня «кадри»)
    const srcs = await page.$$eval("#flow-root img.fv-img", (is) => is.map((i) => i.getAttribute("src")));
    assert.ok(srcs.length && srcs.every((s) => /[?&]v=[0-9a-f]+/.test(s)), JSON.stringify(srcs));
    const rr = await rects(page);
    assert.ok(rr.oh > 300 && Math.abs(rr.ot - rr.hb) < 1 && Math.abs(rr.ob - rr.rb) < 1, `хост: ${JSON.stringify(rr)}`);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#flow-root .fv-host")).position), "absolute");
    const vis = await page.$$eval("#flow-root .fv-node", (ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 5 && b.height > 5; }).length);
    assert.ok(vis >= 2, `видимих вузлів: ${vis}`);
    assert.notEqual(await page.evaluate(() => document.querySelector("#flow-root .fv-world").style.transform), "translate(0px, 0px) scale(1)", "камера вписана");
    await page.screenshot({ path: "/private/tmp/claude-502/flow-t13c/flow-visible.png" });
    await page.close();
  });

  await t.test("геометрія кадру тягнеться раз; перезйомка → нова геометрія (кеш за sha)", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    const geo = [];
    page.on("request", (r) => { if (/\/shot-geo\?/.test(r.url())) geo.push(r.url()); });
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, FLOW3);
    await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
    await page.reload();
    await page.waitForSelector("#flow-root img.fv-img", { state: "attached" });
    await page.waitForTimeout(800);
    for (const k of ["holovna", "poshuk"]) assert.equal(geo.filter((u) => new RegExp(`node=${k}&`).test(u)).length, 1, `геометрія ${k} тягнеться раз: ${geo.join(" | ")}`);
    const before = geo.filter((u) => /node=holovna&/.test(u)).length;
    const fs = await import("node:fs"), path = await import("node:path");
    fs.writeFileSync(path.join(it1, "holovna", "index.html"), SPAGE("holovna", `<a href="../poshuk/index.html">Далі</a>`));
    assert.deepEqual((await shoot()).failed, []);
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await page.locator('[data-act="mode"][data-val="flow"]').click();
    await page.waitForFunction((n) => performance.getEntriesByType("resource").filter((e) => /shot-geo.*node=holovna&/.test(e.name)).length > n, before, { timeout: 8000 });
    const vs = new Set(geo.filter((u) => /node=holovna&/.test(u)).map((u) => new URL(u).searchParams.get("v")));
    assert.ok(vs.size >= 2, `друга геометрія з іншим v: ${[...vs]}`);
    await page.close();
  });

  await t.test("збій геометрії не кешується: перерваний /shot-geo → при наступній побудові другий запит", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    let n = 0;
    await page.route("**/shot-geo?*node=holovna*", (r) => (n++ === 0 ? r.abort() : r.continue()));
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, FLOW3);
    await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => true);
    const base = n;
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await page.locator('[data-act="mode"][data-val="flow"]').click();
    await page.waitForFunction((b) => performance.getEntriesByType("resource").length > 0 && b > 0, base);
    await page.waitForTimeout(800);
    assert.ok(n >= 2, `другий запит після збою: ${n}`);
    await page.close();
  });

  await t.test("перелік перевірок: Escape закриває ЛИШЕ його (вибір вузла лишається); клік поза ним закриває; aria; стан переживає приїзд геометрії", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    let release; const gate = new Promise((r) => { release = r; });
    await page.route("**/shot-geo?*", async (r) => { await gate; await r.continue(); });
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, { version: 3, flows: [{ id: "g", nodes: [{ id: "s", kind: "start" }, { id: "a", page: "holovna" }, { id: "e", kind: "end" }, { id: "x", kind: "decision" }], edges: [{ from: "s", to: "a" }] }] });
    await page.goto(`${url}/app/#it=it1&m=f&fl=g`);
    await page.reload();
    await page.waitForSelector("#flow-head .fv-checks");
    const btn = page.locator("#flow-head .fv-checks"), list = page.locator("#flow-head .fv-checks-list");
    assert.equal(await btn.getAttribute("aria-expanded"), "false");
    assert.equal(await btn.getAttribute("aria-controls"), "fv-checks-list");
    const b = await page.locator('#flow-root .fv-node[data-node="s"]').boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node.sel").length === 1);
    await btn.click();
    assert.equal(await list.isVisible(), true);
    assert.equal(await btn.getAttribute("aria-expanded"), "true");
    release();   // геометрія приїздить → заголовок перемальовується з відкритим переліком
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => /shot-geo/.test(e.name)));
    await page.waitForTimeout(800);
    assert.equal(await list.isVisible(), true, "перемальовування заголовка не закриває перелік");
    await page.evaluate(() => document.activeElement?.blur());   // фокус на кнопці перелік гасив би й сам; з body вибір знімав би обробник полотна
    await page.keyboard.press("Escape");
    assert.equal(await list.isVisible(), false);
    assert.equal(await page.locator("#flow-root .fv-node.sel").count(), 1, "Escape закрив лише перелік");
    await btn.click();
    assert.equal(await list.isVisible(), true);
    await page.mouse.click(700, 600);
    assert.equal(await list.isVisible(), false, "клік поза переліком його закриває");
    await page.close();
  });

  await t.test("перелік перевірок на 375 не вилазить за екран", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "g", nodes: [{ id: "s", kind: "start" }], edges: [] }] }, "#it=it1&m=f&fl=g", { width: 375, height: 800 });
    await page.waitForSelector("#flow-head .fv-checks");
    await page.locator("#flow-head .fv-checks").click();
    const r = await page.locator("#flow-head .fv-checks-list").boundingBox();
    assert.ok(r.x >= 0 && r.x + r.width <= 375, JSON.stringify(r));
    await page.close();
  });

  await t.test("клавіші: Escape у полі вводу й при палітрі не знімає вибір; поза «Флоу» подію не гасимо", async () => {
    const page = await fresh(FLOW2, "#it=it1&m=f&fl=f");
    await page.waitForSelector("#flow-root .fv-node");
    const sel = () => page.locator("#flow-root .fv-node.sel").count();
    const b = await page.locator('#flow-root .fv-node[data-node="s"]').boundingBox();
    assert.ok(b && b.height > 0);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node.sel").length === 1);
    await page.locator('input[placeholder^="Фільтр"]').first().focus();
    await page.keyboard.press("Escape");
    assert.equal(await sel(), 1, "Escape у полі вводу не знімає вибір");
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Meta+k");
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    assert.equal(await sel(), 1, "Escape при палітрі не знімає вибір");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await page.waitForSelector("#canvas:not([hidden])");
    const dp = await page.evaluate(() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
    assert.equal(dp, false, "поза «Флоу» Escape не гасимо");
    await page.close();
  });

  await t.test("pagesError: помилка, а не сітка; без вузлів", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    await page.route("**/api/iteration-pages*", (r) => r.abort());
    await page.goto(`${url}/app/#it=it1&m=f`);
    await page.waitForSelector("#flow-root .fv-err", { timeout: 8000 });
    assert.equal(await page.locator("#flow-root .fv-node").count(), 0);
    await page.close();
  });

  await t.test("стара геометрія не перемальовує новий файл (gen)", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    let release; const gate = new Promise((r) => { release = r; });
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, FLOW3);
    await page.route("**/shot-geo?*node=poshuk*", async (r) => { await gate; await r.continue(); });
    await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    assert.equal(await page.locator('#flow-root .fv-node[data-node="b"]').count(), 1);
    await put(page, { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "a", page: "holovna" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }] }] });
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await page.locator('[data-act="mode"][data-val="flow"]').click();
    await page.waitForFunction(() => !document.querySelector('#flow-root .fv-node[data-node="b"]'));
    release();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#flow-root .fv-node[data-node="b"]').count(), 0, "застарілий paint не воскресив вузол b");
    await page.close();
  });

  await t.test("чернетка з посилань: ребра домальовуються, камера користувача лишається (той самий scope); чернетка readonly", async () => {
    const fs = await import("node:fs"), path = await import("node:path");
    for (const id of ["holovna", "poshuk"]) fs.writeFileSync(path.join(it1, id, "index.html"), LINKS(id));
    assert.deepEqual((await shoot()).failed, []);
    const page = await browser.newPage({ viewport: VIEW });
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, { version: 3, flows: [] });
    let release; const gate = new Promise((r) => { release = r; });
    await page.route("**/shot-geo?*", async (r) => { await gate; await r.continue(); });
    await page.goto(`${url}/app/#it=it1&m=f`);
    await page.reload();
    await page.waitForSelector("#flow-head .fv-draft-badge");
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForTimeout(600);
    const box = await page.locator("#flow-root .fv-host").boundingBox();
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.keyboard.down("Control"); await page.mouse.wheel(0, -500); await page.keyboard.up("Control");
    await page.waitForTimeout(600);
    const tr = () => page.evaluate(() => document.querySelector("#flow-root .fv-world").style.transform);
    const before = await tr();
    const edgesBefore = await page.locator("#flow-root .fv-edges path:not(.fv-hit)").count();
    release();
    await page.waitForFunction((n) => document.querySelectorAll("#flow-root .fv-edges path:not(.fv-hit)").length > n, edgesBefore, { timeout: 8000 });
    await page.waitForTimeout(500);
    assert.equal(await tr(), before, "камера не стрибнула");
    const nb = await page.locator("#flow-root .fv-node").first().boundingBox();
    await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2);
    assert.equal(await page.locator("#flow-root .fv-handle").count(), 0, "чернетка — лише для читання: ручок нема");
    await page.close();
    for (const id of ["holovna", "poshuk"]) fs.writeFileSync(path.join(it1, id, "index.html"), SPAGE(id));
    assert.deepEqual((await shoot()).failed, []);
  });

  await t.test("перевірка вузла (екран без ребер) рахується в бейджі «⚠ N»", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", page: "holovna" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }] }, "#it=it1&m=f&fl=f");
    await page.waitForSelector("#flow-head .fv-checks", { timeout: 6000 });
    assert.match(await page.locator("#flow-head .fv-checks").textContent(), /[2-9]/, "рівень флоу + вузол");
    await page.close();
  });

  await t.test("клік по ⚠ двічі: відкрив → закрив → знову відкрив (pointerdown на самій кнопці не «поза»)", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "g", nodes: [{ id: "s", kind: "start" }], edges: [] }] }, "#it=it1&m=f&fl=g");
    await page.waitForSelector("#flow-head .fv-checks");
    const btn = page.locator("#flow-head .fv-checks"), open = () => page.locator("#flow-head .fv-checks-list").isVisible();
    await btn.click(); assert.equal(await open(), true);
    await btn.click(); assert.equal(await open(), false);
    await btn.click(); assert.equal(await open(), true);
    await page.close();
  });

  await t.test("вихід із «Флоу» з відкритим переліком: наступний Escape не гаситься", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "g", nodes: [{ id: "s", kind: "start" }], edges: [] }] }, "#it=it1&m=f&fl=g");
    await page.waitForSelector("#flow-head .fv-checks");
    await page.locator("#flow-head .fv-checks").click();
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", key: "µ", altKey: true, bubbles: true })));
    await pressedIs(page, "layout");
    const dp = await page.evaluate(() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
    assert.equal(dp, false, "Escape у «Макеті» не проковтнуто прихованим переліком");
    await page.close();
  });

  await t.test("500 на /shot-geo не кешується: наступна побудова робить другий запит", async () => {
    const page = await browser.newPage({ viewport: VIEW });
    let n = 0;
    await page.route("**/shot-geo?*node=holovna*", (r) => (n++ === 0 ? r.fulfill({ status: 500, body: "boom" }) : r.continue()));
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, FLOW3);
    await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => /shot-geo.*node=holovna/.test(e.name)));
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await page.locator('[data-act="mode"][data-val="flow"]').click();
    await page.waitForTimeout(1000);
    assert.ok(n >= 2, `другий запит після 500: ${n}`);
    await page.close();
  });

  await t.test("елемент, якого нема в геометрії (el-missing) дає «⚠» і на типовій ширині, і при dc-canvas-viewport=375", async () => {
    const flow = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "a", page: "holovna" }, { id: "e", kind: "end" }],
      edges: [{ from: "s", to: "a" }, { from: "a", to: "e", el: "no-such-el" }] }] };
    for (const vp of [null, "375"]) {
      const page = await browser.newPage({ viewport: VIEW });
      await page.goto(`${url}/app/`);
      await page.waitForSelector('[data-act="mode"][data-val="flow"]');
      if (vp) await page.evaluate((v) => localStorage.setItem("dc-canvas-viewport", v), vp);
      await put(page, flow);
      await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
      await page.reload();
      await page.waitForFunction(() => /⚠/.test(document.querySelector("#flow-head .fv-checks")?.textContent ?? "") && /no-such-el/.test(document.querySelector("#flow-head .fv-checks-list")?.textContent ?? ""), null, { timeout: 8000 });
      await page.close();
    }
  });
});

test("геометрія кадрів: не більше 4 запитів одночасно", async (t) => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
  const { dir, it1 } = taskFixture({ html: (id) => SPAGE(id), pages: ids });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + 500 });
  t.after(() => child.kill());
  assert.deepEqual((await runShoot({ dir: it1, it: "it1", url, all: true, now: "26.11.2026 12:00", launch: () => chromium.launch(), onProgress: () => {} })).failed, []);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForSelector('[data-act="mode"][data-val="flow"]');
  await put(page, { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, ...ids.map((p) => ({ id: p, page: p })), { id: "e", kind: "end" }], edges: [{ from: "s", to: "p1" }] }] });
  let cur = 0, max = 0, total = 0;
  await page.route("**/shot-geo?*", async (r) => { cur++; total++; max = Math.max(max, cur); await new Promise((x) => setTimeout(x, 250)); cur--; await r.continue(); });
  await page.goto(`${url}/app/#it=it1&m=f&fl=f`);
  await page.reload();
  await page.waitForSelector("#flow-root .fv-node");
  await page.waitForFunction((n) => performance.getEntriesByType("resource").filter((e) => /shot-geo/.test(e.name)).length >= n, 8, { timeout: 10000 });
  await page.waitForTimeout(500);
  assert.equal(total, 8);
  assert.ok(max <= 4, `паралельних: ${max}`);
});

test("кеш геометрії не тече між задачами: відповідь, що летіла зі старої, не потрапляє в нову", async (t) => {
  const LNK = (id) => SPAGE(id, id === "holovna" ? `<a href="../poshuk/index.html">далі</a>` : "");
  const A = taskFixture({ html: (id) => LNK(id) });
  const B = taskFixture({ html: (id) => SPAGE(`B ${id}`).replace("#e11", "#0a5") });
  const { child, url } = await startServer(A.dir, { portBase: PORT_BASE + 600, extraTasks: { tb: { dir: B.dir, title: "Задача B" } } });
  t.after(() => child.kill());
  const sw = (id) => fetch(`${url}/api/task-switch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
  const shootOf = (it1) => runShoot({ dir: it1, it: "it1", url, all: true, now: "26.11.2026 12:00", launch: () => chromium.launch(), onProgress: () => {} });
  await sw("tb"); assert.deepEqual((await shootOf(B.it1)).failed, []);
  await sw("fixture"); assert.deepEqual((await shootOf(A.it1)).failed, []);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  const seen = [];
  page.on("request", (r) => { if (/\/shot-geo\?/.test(r.url())) seen.push(new URL(r.url()).searchParams.get("v")); });
  let release; const gate = new Promise((r) => { release = r; });
  let held = false;
  await page.route("**/shot-geo?*node=holovna*", async (r) => { if (!held) { held = true; await gate; } await r.continue(); });
  await page.goto(`${url}/app/#t=fixture&it=it1&m=f`);
  await page.waitForSelector("#flow-head .fv-draft-badge");
  while (!held) await new Promise((x) => setTimeout(x, 50));   // запит A завис
  await page.click('#tabs [data-act="home"]');
  await page.click('#th-grid .th-card[data-id="tb"]');
  await page.waitForFunction(() => /t=tb/.test(location.hash) && /m=f/.test(location.hash));
  await page.waitForSelector("#flow-head .fv-draft-badge");
  release();
  await page.waitForTimeout(1500);
  const shas = new Set(seen.filter(Boolean));
  assert.ok(shas.size >= 2, `геометрію запитали і в A, і в B (різні sha): ${[...shas]}`);
  const edgesOf = (pg) => pg.locator("#flow-root .fv-edges path:not(.fv-hit)").count();
  const switched = await edgesOf(page);
  // еталон: B, відкрита з нуля (без жодного сліду A)
  const ref = await browser.newPage({ viewport: VIEW });
  await ref.goto(`${url}/app/#t=tb&it=it1&m=f`);
  await ref.waitForSelector("#flow-head .fv-draft-badge");
  await ref.waitForTimeout(1500);
  assert.equal(switched, await edgesOf(ref), "ребра чернетки B після переходу з A збігаються з чистим відкриттям B (посилання з A не просочились)");
});
