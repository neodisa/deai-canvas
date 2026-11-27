/**
 * Режим «Флоу» в оболонці (Flow 2а, T13c-1 — каркас): стан трьох режимів, адреса `m=f`/`fl=`, `dc-mode`, порожній `#flow-root`,
 * ⌥M між «Макетом» і останнім режимом полотна, коментарі у «Флоу» вимкнені. Наповнення полотна — T13c-2/T13c-3.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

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
    await page.waitForSelector("#flow-root .fv-world", { state: "attached" });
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
    await page.waitForSelector("#flow-root .fv-world", { state: "attached" });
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
    await page.waitForSelector("#flow-root .fv-world", { state: "attached" });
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
    await page.waitForSelector("#flow-root .fv-world", { state: "attached" });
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
