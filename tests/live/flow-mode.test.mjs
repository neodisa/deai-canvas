/**
 * Режим «Флоу» в оболонці (Flow 2а, T13c-1 — каркас): стан трьох режимів, адреса `m=f`/`fl=`, `dc-mode`, порожній `#flow-root`,
 * ⌥M між «Макетом» і останнім режимом полотна, коментарі у «Флоу» (flc, Т-В10b). Наповнення полотна — T13c-2/T13c-3.
 */
import assert from "node:assert/strict";
import { chmodSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

import { runShoot } from "../../bin/shoot.mjs";

import { startServer, taskFixture } from "./fixture.mjs";
import { pickTemplate } from "./_vp.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryEnabled, teamCommentsEntryState } from "./_comments-entry.mjs";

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

  await t.test("fl з адреси — недовірене: невідомий → перший флоу; dc-flow-last:<простір>:<задача>:<it> — запасний", async () => {
    const page = await openApp(browser, url);
    await put(page, { version: 3, flows: [flowOf("f"), flowOf("g")] });
    await page.goto(`${url}/app/#it=it1&m=f&fl=zzz`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => /fl=f(&|$)/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=zzz/);
    await page.evaluate(() => localStorage.setItem("dc-flow-last:-:fixture:it1", "g"));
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

  await t.test("у «Флоу» кнопка «Коментарі» відкриває/закриває лише панель, а C — одноразовий приціл без панелі (0.42); кнопка острівця жива (flow-2c Т-В10b)", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    const btn = page.locator(TEAM_COMMENTS_ENTRY);
    assert.equal(await teamCommentsEntryEnabled(page), true);
    assert.doesNotMatch((await btn.getAttribute("title")) ?? "", /етап С/);
    await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 10000 });   // C без шару — нікуди цілитись
    await page.keyboard.press("c");
    await page.waitForSelector("#flow-root .fv-lock-comment");
    assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
    assert.equal(await teamCommentsEntryState(page), "pressed", "кнопка острівця і є приціл (B2b): озброєний C її тисне, зі списком чи без");
    await page.keyboard.press("c");
    await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
    await toggleTeamComments(page);                                  // B2b: список команди — пункт меню групи; кнопка групи — приціл (C)
    await page.waitForSelector("#cmt-panel:not([hidden])");
    assert.equal(await teamCommentsEntryState(page), "idle", "список команди приціл не вмикає, кнопка групи не натиснута");
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "список команди приціл не вмикає");
    await toggleTeamComments(page);
    await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
    await page.close();
  });
  /* DВ4 (0.42): без командного каналу C — той самий приціл, що й з каналом (адресата в полі нема, пін агентський): `flow-comments.test.mjs` — «без командного каналу клавіша C у «Флоу»…». */

  await t.test("геометрія: #flow-root закінчується там само, де #canvas, за КОЖНОЇ комбінації правих панелей", async () => {
    const page = await openApp(browser, url);
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForSelector("#flow-root:not([hidden])");
    const combos = [];
    for (const right of ["", "with-insp", "with-cmt", "with-mod", "with-hist", "with-agent"])
      for (const left of [[], ["with-panel"], ["with-panel", "panel-collapsed"]])
        combos.push([...left, ...(right ? [right] : [])]);
    for (const cls of combos) {
      const r = await page.evaluate((cls) => {
        const b = document.body, all = ["with-panel", "panel-collapsed", "with-insp", "with-cmt", "with-mod", "with-hist", "with-agent"];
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

  await t.test("панель коментарів, відкрита в «Макеті», лишається відкритою при вході у «Флоу» (там свій коментатор) і при поверненні; приціл на вхід не озброюється (0.42)", async () => {
    const page = await openApp(browser, url);
    await toggleTeamComments(page);
    await page.waitForSelector("#cmt-panel:not([hidden])");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 1, "панель не закривається");
    await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 10000 });
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "замка полотна `comment` нема: відкрита панель приціл не озброює (0.42, раніше озброювала при вході)");
    await page.locator('[data-act="mode"][data-val="layout"]').click();
    await pressedIs(page, "layout");
    assert.equal(await page.locator("#cmt-panel:visible").count(), 1);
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
    await page.close();
  });

  await t.test("рівень «кадри»: справжній знімок видно (img.fv-img з розміром і naturalWidth > 0)", async () => {
    const page = await fresh(FLOW3, "#it=it1&m=f&fl=f");
    await settledFlowCam(page);
    await zoomToFrames(page);
    await page.waitForFunction(() => [...document.querySelectorAll("#flow-root img.fv-img")].some((i) => i.naturalWidth > 0 && i.getBoundingClientRect().width > 20), null, { timeout: 8000 });
    const img = page.locator("#flow-root .fv-node[data-node=a] img.fv-img").first();
    await sizedBox(img, "знімок екрана a");
    assert.equal(await img.evaluate((i) => i.naturalWidth > 0 && getComputedStyle(i).visibility !== "hidden" && Number(getComputedStyle(i).opacity) > 0), true);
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
    /* У «Флоу» панель — дерево флоу без поля фільтра: поле вводу беремо будь-яке (захист `typingIn` не залежить від того, чиє воно) */
    await page.evaluate(() => { const i = document.createElement("input"); i.id = "t-typing"; document.body.appendChild(i); i.focus(); });
    await page.keyboard.press("Escape");
    assert.equal(await sel(), 1, "Escape у полі вводу не знімає вибір");
    await page.evaluate(() => document.getElementById("t-typing").remove());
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

/* ── T13c-3: запис pos з ревізією, панель, звʼязок вид ↔ панель, «Назад», чистий перегляд ── */
const FACE = ":is(.fv-frame,.fv-dec,.fv-term,.fv-sub-card)";
const faceOf = (page, id) => page.locator(`#flow-root .fv-node[data-node="${id}"] ${FACE}`).first();
const midOf = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Бокс елемента: видимий і з розміром (а не просто присутній у DOM). */
async function sizedBox(loc, what) {
  const b = await loc.boundingBox();
  assert.ok(b && b.width > 5 && b.height > 5, `${what}: видимий і з розміром (${JSON.stringify(b)})`);
  return b;
}
const hostRect = (page) => page.evaluate(() => { const r = document.querySelector("#flow-root .fv-host").getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; });
/** Камера полотна «Флоу» стоїть (вписування й політ анімуються). */
async function settledFlowCam(page) {
  let prev = null, same = 0;
  for (let i = 0; i < 60; i++) {
    const cur = await page.evaluate(() => document.querySelector("#flow-root .fv-world")?.style.transform ?? "");
    same = cur && cur === prev ? same + 1 : 0;
    if (same >= 3) return cur;
    prev = cur; await page.waitForTimeout(120);
  }
  throw new Error("камера «Флоу» не заспокоїлась");
}
async function dragTo(page, from, to, steps = 14) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
}
const diskFlow = (page) => page.evaluate(async () => (await (await fetch("/api/flow?it=it1", { cache: "no-store" })).json()).flow);
/** Дочекатись, поки файл на диску задовольнить `pred(flow)` (опитуємо з Node: без залежності від того, як браузер чекає проміс). */
async function waitDisk(page, pred, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const f = await diskFlow(page);
    if (f && pred(f)) return f;
    if (Date.now() > end) throw new Error(`файл на диску не став таким, як чекали: ${JSON.stringify(f)}`);
    await page.waitForTimeout(100);
  }
}
const SE = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "e", kind: "end", pos: { col: 1, row: 0 } }], edges: [{ from: "s", to: "e" }] }] };
/** ⌘ + колесо на хості «Флоу»: збільшити в `k` разів і дочекатись, поки камера стане. */
async function zoomFlow(page, k) {
  await page.evaluate((k) => {
    document.querySelector("#flow-root .fv-host").dispatchEvent(new WheelEvent("wheel", { deltaY: -Math.log(k) / 0.005, metaKey: true, clientX: 700, clientY: 450, bubbles: true, cancelable: true }));
  }, k);
  await settledFlowCam(page);
}
/** Збільшувати, доки полотно не стане на рівні «кадри». */
async function zoomToFrames(page) {
  for (let i = 0; i < 8 && !(await page.locator(".fv-stage.at-frames").count()); i++) await zoomFlow(page, 1.6);
  assert.equal(await page.locator(".fv-stage.at-frames").count(), 1, "рівень «кадри»");
}

/** Подвійний клік по кадру. Файл v3 — полотно правиться (етап Б): екран, що ще не «зблизька», подвійний клік лише веде камеру до нього (`dblAction` → focus), а наступний
 *  уже відкриває «Макет»; стан діє лише на рівні «кадри» і відкривається одразу. Тож без повторів навмання: `focusFirst` (екран) — клік, камера стала, «Макет» ще НЕ відкрито
 *  (це й є перевірка `dblAction`), далі рівно один клік за свіжими координатами; стан — один клік. */
async function openByDbl(page, loc, what, dy, { focusFirst = false } = {}) {
  const layoutOn = async () => (await page.locator('[data-act="mode"][data-val="layout"]').getAttribute("aria-pressed")) === "true";
  const dbl = async () => {
    let b = await sizedBox(loc, what);
    const vh = page.viewportSize().height, cy0 = b.y + dy(b);
    if (cy0 > vh - 40 || cy0 < 40) {                                     // кадр поза екраном (стан під екраном): колесо без модифікатора панорамує полотно
      await page.mouse.move(700, vh / 2); await page.mouse.wheel(0, cy0 - vh / 2); await settledFlowCam(page);
      b = await sizedBox(loc, what);
    }
    await page.mouse.dblclick(b.x + b.width / 2, b.y + dy(b));
  };
  if (focusFirst) {
    await dbl();
    await settledFlowCam(page);
    assert.equal(await layoutOn(), false, `${what}: перший подвійний клік лише фокусує`);
  }
  await dbl();
}

test("«Флоу»: запис pos, панель, звʼязок, чистий перегляд", async (t) => {
  const { dir, it1 } = taskFixture({ html: PAGE, pages: ["holovna", "poshuk", "dovidka"] });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + 800 });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const fresh = async (flow, hash = "#it=it1&m=f&fl=f", vp = VIEW, init = null) => {
    const page = await browser.newPage({ viewport: vp });
    if (init) await page.addInitScript(init);
    await page.goto(`${url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    if (flow) await put(page, flow);
    await page.goto(`${url}/app/${hash}`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await settledFlowCam(page);
    return page;
  };
  /** Агент пише ПЕРЕД нашим першим запитом `flow-save`: `edit(flow) → новий flow`. */
  const agentBefore = async (page, edit) => {
    let injected = false;
    await page.route("**/api/flow-save", async (route) => {
      if (!injected) {
        injected = true;
        await page.evaluate(async (src) => {
          const g = await (await fetch("/api/flow?it=it1")).json();
          const edit = new Function(`return (${src})`)();
          await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ it: "it1", flow: edit(g.flow), rev: g.rev }) });
        }, edit.toString());
      }
      await route.continue();
    });
  };
  const swapSE = async (page) => {      // s тягнемо за кадр у клітинку e (обмін)
    const a = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, a, e); await page.mouse.up();
  };

  await t.test("«Назад» (0.40) повертає попередній флоу: дерево → a → b → Назад", async () => {
    const page = await fresh({ version: 3, flows: [
      { id: "a", title: "A", nodes: [{ id: "s", kind: "start" }], edges: [] },
      { id: "b", title: "B", parent: "a", nodes: [{ id: "s", kind: "start" }], edges: [] }] }, "#it=it1&m=f&fl=b");
    await page.waitForSelector("#flow-head");
    const row = page.locator('[data-flow-row="a"]');
    await sizedBox(row, "рядок дерева a");
    await row.click();
    await page.waitForFunction(() => /fl=a/.test(location.hash));
    await page.click('[data-act="navback"]');
    await page.waitForFunction(() => /fl=b/.test(location.hash));
    await page.close();
  });

  await t.test("запис pos: файл дописано між читанням і записом — позиція лягла (Старт↔Фініш), дописане не загублено", async () => {
    const page = await fresh(SE);
    await agentBefore(page, (f) => ({ ...f, flows: [...f.flows, { id: "agent-added", nodes: [], edges: [] }] }));
    await swapSE(page);
    await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    const disk = await diskFlow(page);
    assert.ok(disk.flows.some((f) => f.id === "agent-added"), "дописане агентом не загублено: " + JSON.stringify(disk));
    assert.deepEqual(disk.flows.find((f) => f.id === "f").nodes.find((n) => n.id === "s").pos, { col: 1, row: 0 });
    assert.deepEqual(disk.flows.find((f) => f.id === "f").nodes.find((n) => n.id === "e").pos, { col: 0, row: 0 });
    await page.close();
  });

  await t.test("після запису вузли на новому місці — видимі, з розміром, у межах хоста; Старт правіше Фініша", async () => {
    const page = await fresh(SE);
    await swapSE(page);
    await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    await page.waitForFunction(() => {
      const s = document.querySelector('#flow-root .fv-node[data-node="s"] :is(.fv-term)'), e = document.querySelector('#flow-root .fv-node[data-node="e"] :is(.fv-term)');
      return s && e && s.getBoundingClientRect().left > e.getBoundingClientRect().left;
    });
    const H = await hostRect(page);
    for (const id of ["s", "e"]) {
      const b = await sizedBox(faceOf(page, id), id);
      assert.ok(b.x >= H.x - 1 && b.x + b.width <= H.r + 1 && b.y >= H.y - 1 && b.y + b.height <= H.b + 1, `${id} у межах хоста`);
    }
    assert.equal(await page.locator(".fv-node.dragging").count(), 0);
    await page.close();
  });

  await t.test("вузол не мигає: відповідь onSavePos приходить ПІСЛЯ нової розкладки — жодного кадру зі старим місцем", async () => {
    const page = await fresh(SE);
    await page.route("**/api/flow-save", async (r) => { await new Promise((x) => setTimeout(x, 150)); await r.continue(); });
    const x0 = (await sizedBox(faceOf(page, "s"), "s")).x;
    await page.evaluate(() => {
      window.__rec = { on: false, xs: [] };
      const tick = () => { const el = document.querySelector('#flow-root .fv-node[data-node="s"] .fv-term'); if (window.__rec.on && el) window.__rec.xs.push(el.getBoundingClientRect().left); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      /* Кадри rAF не ловлять відкладення відповіді на `setTimeout(0)`; мікротаск-спостерігач ловить: у мить, коли зсув зняли, `left` вузла МУСИТЬ уже бути новим. */
      window.__clears = [];
      new MutationObserver((recs) => {
        for (const r of recs) {
          const el = r.target;
          if (el.matches?.('.fv-node[data-node="s"]') && /transform/.test(r.oldValue ?? "") && !el.style.transform) window.__clears.push(el.style.left);
        }
      }).observe(document.querySelector("#flow-root"), { subtree: true, attributes: true, attributeFilter: ["style"], attributeOldValue: true });
    });
    const a = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, a, e);
    await page.evaluate(() => { window.__rec.on = true; });
    await page.mouse.up();
    await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    await page.waitForTimeout(500);
    const xs = await page.evaluate(() => window.__rec.xs);
    const x1 = xs.at(-1);
    assert.ok(xs.length > 10 && Math.abs(x1 - x0) > 100, `записали кадри (${xs.length}), вузол переїхав (${x0} → ${x1})`);
    const flash = xs.filter((x) => Math.abs(x - x1) > 40);
    assert.deepEqual(flash, [], "жодного кадру поблизу старого місця");
    const finalLeft = await page.evaluate(() => document.querySelector('#flow-root .fv-node[data-node="s"]').style.left);
    const clears = await page.evaluate(() => window.__clears);
    assert.ok(clears.length >= 1, "зсув вузла зняли");
    assert.deepEqual(clears.filter((l) => l !== finalLeft), [], "у мить зняття зсуву нова розкладка вже стоїть у DOM (відповідь не відкладено)");
    await page.close();
  });

  await t.test("вузол зник між читанням і записом — тост, файл не затерто, вузол не висить у повітрі", async () => {
    const page = await fresh(SE);
    await agentBefore(page, (g) => { const f = g.flows[0]; return { ...g, flows: [{ ...f, nodes: f.nodes.filter((n) => n.id !== "e"), edges: [] }] }; });
    const s = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, e, s); await page.mouse.up();
    await page.waitForSelector("#cv-toast.show");
    assert.match(await page.locator("#cv-toast").textContent(), /Цього запису вже немає/);   // розкладка йде через контролер запису: єдина мапа тостів `toastKeyFor` (agErrGone)
    const disk = await diskFlow(page);
    assert.deepEqual(disk.flows[0].nodes.map((n) => n.id), ["s"], "правку агента не перезаписано");
    assert.deepEqual(disk.flows[0].nodes[0].pos, { col: 0, row: 0 }, "наша позиція не лягла");
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node").length === 1);
    await sizedBox(faceOf(page, "s"), "s лишився на місці");
    await page.close();
  });

  await t.test("вузол зі зміненою сторінкою відмовляє: агент підмінив page — тост, файл агента цілий", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "holovna", pos: { col: 0, row: 0 } }, { id: "b", page: "poshuk", pos: { col: 1, row: 0 } }], edges: [{ from: "a", to: "b" }] }] });
    await agentBefore(page, (g) => { const f = g.flows[0]; return { ...g, flows: [{ ...f, nodes: f.nodes.map((n) => (n.id === "a" ? { ...n, page: "dovidka" } : n)) }] }; });
    const a = midOf(await sizedBox(faceOf(page, "a"), "a")), b = midOf(await sizedBox(faceOf(page, "b"), "b"));
    await dragTo(page, a, b); await page.mouse.up();
    await page.waitForSelector("#cv-toast.show");
    const disk = await diskFlow(page);
    assert.equal(disk.flows[0].nodes[0].page, "dovidka", "підміна агента на диску");
    assert.deepEqual(disk.flows[0].nodes.map((n) => n.pos), [{ col: 0, row: 0 }, { col: 1, row: 0 }], "позиції не чіпали");
    await page.close();
  });

  await t.test("агент ДОПИСАВ на початок флоу з тими самими id вузлів: позиція лягає у свій флоу (за id), чужий не чіпано байт у байт", async () => {
    const page = await fresh(SE);
    await agentBefore(page, (f) => ({ ...f, flows: [{ id: "agent-first", title: "Чужий", nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }, ...f.flows] }));
    await swapSE(page);
    const disk = await waitDisk(page, (f) => f.flows.find((x) => x.id === "f")?.nodes.find((n) => n.id === "s")?.pos?.col === 1);
    const mine = disk.flows.find((x) => x.id === "f");
    assert.deepEqual(mine.nodes.find((n) => n.id === "s").pos, { col: 1, row: 0 });
    assert.deepEqual(mine.nodes.find((n) => n.id === "e").pos, { col: 0, row: 0 });
    assert.equal(JSON.stringify(disk.flows.find((x) => x.id === "agent-first")),
      JSON.stringify({ id: "agent-first", title: "Чужий", nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }),
      "чужий флоу змінено (позицію записано не туди, куди треба)");
    assert.deepEqual(disk.flows.map((x) => x.id), ["agent-first", "f"], "нічого не втрачено й порядок агента лишився");
    await page.close();
  });

  await t.test("збій запису на диск ВИДНО: тост «Не вийшло — спробуйте ще раз», вузол вертається в свою клітинку, файл цілий", async () => {
    const page = await fresh(SE);
    const s0 = midOf(await sizedBox(faceOf(page, "s"), "s"));
    const wasFile = readFileSync(path.join(it1, "flow.json"), "utf8");
    /* Запис атомарний (заміна файла), тож 0444 на САМОМУ файлі збій не дав би: знімаємо право писати з теки ітерації. */
    chmodSync(it1, 0o500);
    try {
      await swapSE(page);
      await page.waitForSelector("#cv-toast.show", { timeout: 10000 });
      assert.match(await page.locator("#cv-toast").textContent(), /Не вийшло — спробуйте ще раз/);   // agErrGeneric: розкладка йде через контролер запису
      assert.ok(await page.locator("#cv-toast").isVisible(), "тост невидимий");
      await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node").length === 2);
      await page.waitForTimeout(400);
      const s1 = midOf(await sizedBox(faceOf(page, "s"), "s після збою"));
      assert.ok(Math.abs(s1.x - s0.x) < 3 && Math.abs(s1.y - s0.y) < 3, `вузол не повернувся: ${JSON.stringify(s0)} → ${JSON.stringify(s1)}`);
    } finally {
      chmodSync(it1, 0o700);          // інакше тека лишається битою для наступних
    }
    assert.equal(readFileSync(path.join(it1, "flow.json"), "utf8"), wasFile, "файл на диску змінився, хоч запис мусив упасти");
    await page.close();
  });

  await t.test("смуга v1 без id (synth): запис pos лягає, `version` не зʼявляється", async () => {
    /* v1 не можна покласти поверх v3 (охоронець зниження): окрема задача зі свіжим файлом */
    const own = taskFixture({ html: PAGE, pages: ["holovna", "poshuk"] });
    const srv = await startServer(own.dir, { portBase: PORT_BASE + 900 });
    t.after(() => srv.child.kill());
    const page = await browser.newPage({ viewport: VIEW });
    await page.goto(`${srv.url}/app/`);
    await page.waitForSelector('[data-act="mode"][data-val="flow"]');
    await put(page, { flows: [{ nodes: [{ id: "a", page: "holovna", pos: { col: 0, row: 0 } }, { id: "b", page: "poshuk", pos: { col: 1, row: 0 } }], edges: [] }] });
    await page.goto(`${srv.url}/app/#it=it1&m=f`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await settledFlowCam(page);
    const a = midOf(await sizedBox(faceOf(page, "a"), "a")), b = midOf(await sizedBox(faceOf(page, "b"), "b"));
    await dragTo(page, a, b); await page.mouse.up();
    const disk = await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    assert.equal("version" in disk, false, "v1 лишається v1");
    assert.deepEqual(disk.flows[0].nodes.map((n) => n.pos), [{ col: 1, row: 0 }, { col: 0, row: 0 }]);
    await page.close();
  });

  await t.test("чернетка й «Поза флоу» не пишуться: перетягування нічого не шле", async () => {
    const page = await fresh({ version: 3, flows: [] }, "#it=it1&m=f");
    await page.waitForSelector("#flow-head .fv-draft-badge");
    let posts = 0;
    page.on("request", (r) => { if (/\/api\/flow-save/.test(r.url())) posts++; });
    const ids = await page.$$eval("#flow-root .fv-node", (ns) => ns.map((n) => n.dataset.node));
    assert.ok(ids.length >= 2, `вузлів чернетки: ${ids.length}`);
    const a = midOf(await sizedBox(faceOf(page, ids[0]), ids[0])), b = midOf(await sizedBox(faceOf(page, ids[1]), ids[1]));
    await dragTo(page, a, b); await page.mouse.up();
    await page.waitForTimeout(600);
    assert.equal(posts, 0);
    await page.close();
  });

  await t.test("вид → панель: клік по вузлу підсвічує рядок шару (без перемальовки), ховер синхронний; панель → вид: клік по рядку вибирає вузол без спалаху", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }] });
    await sizedBox(page.locator('[data-layer-ref="s"]'), "рядок шару s");
    await sizedBox(page.locator('[data-layer-ref="e"]'), "рядок шару e");
    await page.evaluate(() => { window.__row = document.querySelector('[data-layer-ref="s"]'); });
    // ховер з полотна
    await page.mouse.move(...Object.values(midOf(await sizedBox(faceOf(page, "s"), "s"))));
    await page.waitForSelector('[data-layer-ref="s"].hv');
    // клік по вузлу
    await faceOf(page, "s").click();
    await page.waitForSelector('[data-layer-ref="s"].sel');
    assert.equal(await page.evaluate(() => document.querySelector('[data-layer-ref="s"]') === window.__row), true, "вибір/ховер із полотна не перемальовують панель (той самий вузол DOM)");
    // клік по рядку шару
    await page.locator('[data-layer-ref="e"]').click();
    await page.waitForSelector('#flow-root .fv-node[data-node="e"].sel');
    assert.equal(await page.locator("#flow-root .fv-node.pulse").count(), 0, "вибір із панелі — без спалаху");
    await page.waitForSelector('[data-layer-ref="e"].sel');
    // ховер з панелі
    await page.mouse.move(...Object.values(midOf(await sizedBox(page.locator('[data-layer-ref="s"]'), "s"))));
    await page.waitForSelector('#flow-root .fv-node[data-node="s"].hov');
    assert.equal(await page.evaluate(() => document.querySelector('[data-layer-ref="s"]') === window.__row), true, "ховер із панелі не перемальовує панель");
    await page.close();
  });

  await t.test("згортання в панелі переживає render(): дерево флоу й шари з станами", async () => {
    const page = await fresh({ version: 3, flows: [
      { id: "f", title: "F", nodes: [{ id: "a", page: "holovna", states: [{ id: "st1", page: "dovidka" }] }], edges: [] },
      { id: "g", title: "G", parent: "f", nodes: [{ id: "s", kind: "start" }], edges: [] }] });
    await sizedBox(page.locator('[data-flow-row="g"]'), "дочірній флоу");
    await sizedBox(page.locator('[data-layer-ref="a#st1"]'), "стан");
    await page.locator('[data-chev="f"]').click();
    await page.locator('[data-lchev="a"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-flow-row="g"]') && !document.querySelector('[data-layer-ref="a#st1"]'));
    // повний render() через «Огляд» і назад
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForSelector('[data-flow-row="f"]');
    assert.equal(await page.locator('[data-flow-row="g"]').count(), 0, "дерево лишилось згорнутим");
    assert.equal(await page.locator('[data-layer-ref="a#st1"]').count(), 0, "стани лишились згорнутими");
    await page.close();
  });

  await t.test("крапка перевірки на рядку шару — з ТОГО Ж переліку, що й бейдж ⚠; «Показати» веде до вузла зі спалахом", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", page: "holovna" }, { id: "e", kind: "end" }], edges: [{ from: "s", to: "e" }] }] });
    await page.waitForSelector("#flow-head .fv-checks");
    const lis = await page.$$eval("#flow-head .fv-checks-list li", (l) => l.map((x) => x.textContent));
    const badge = Number((await page.locator("#flow-head .fv-checks").textContent()).replace(/\D/g, ""));
    assert.equal(lis.length, badge, "бейдж = кількість пунктів переліку");
    const dots = await page.$$eval("[data-layer-ref] .ft-w", (ds) => ds.map((d) => ({ ref: d.closest("[data-layer-ref]").dataset.layerRef, lines: d.title.split("\n") })));
    assert.ok(dots.length >= 1 && dots.some((d) => d.ref === "x"), `крапка на рядку x: ${JSON.stringify(dots)}`);
    for (const d of dots) for (const l of d.lines) assert.ok(lis.includes(l), `текст крапки «${l}» є в переліку`);
    await sizedBox(page.locator('[data-layer-ref="x"] .ft-w'), "крапка");
    // «Показати»
    await page.locator("#flow-head .fv-checks").click();
    const item = page.locator("#flow-head .fv-checks-list li[data-ref]").first();
    await sizedBox(item, "пункт із посиланням на вузол");
    const ref = await item.getAttribute("data-ref");
    await item.click();
    await page.waitForSelector(`#flow-root .fv-node.pulse[data-node="${ref}"]`);
    await sizedBox(page.locator(`#flow-root .fv-node.pulse[data-node="${ref}"] ${FACE}`).first(), "вузол зі спалахом");
    assert.equal(await page.locator("#flow-head .fv-checks-list").isVisible(), false, "перелік закрито");
    await page.close();
  });

  await t.test("панель «Флоу»: видима, з розміром, замість дерева сторінок; ⟵ згортає в рейку й повертає; «Макет»/«Огляд» мають своє дерево", async () => {
    const page = await fresh(SE);
    await sizedBox(page.locator("#pages-panel .ft-sec").first(), "секція панелі");
    assert.equal(await page.locator('#pages-panel [data-act="newfolder"]').count(), 0, "дерева сторінок у «Флоу» нема");
    await page.locator('#pages-panel .panel-top [data-act="panel"]').click();
    await page.waitForSelector("body.panel-collapsed", { state: "attached" });
    await page.locator('#pages-panel [data-act="panel"]').first().click();
    await page.waitForFunction(() => !document.body.classList.contains("panel-collapsed"));
    await sizedBox(page.locator("#pages-panel .ft-sec").first(), "секція після повернення");
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await page.waitForSelector("#pages-panel #pp-filter");
    assert.equal(await page.locator("#pages-panel .ft-sec").count(), 0, "в «Огляді» панель флоу зникає");
    await page.close();
  });

  await t.test("подвійний клік по екрану на кадрах відкриває його в «Макеті»; по параметричному стану — з запитом стану; на схемі — лише політ", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "holovna", states: [{ id: "q", state: { mode: "empty" } }, { id: "p2", page: "poshuk" }] }], edges: [] }] });
    const zoomTo = async (k) => {
      await page.evaluate((k) => {
        const root = document.querySelector("#flow-root .fv-host"), c = window.__fvCam?.();
        root.dispatchEvent(new WheelEvent("wheel", { deltaY: -Math.log(k) / 0.005, metaKey: true, clientX: 700, clientY: 450, bubbles: true, cancelable: true }));
      }, k);
      await settledFlowCam(page);
    };
    // на схемі: подвійний клік лише летить до вузла — режим не міняється
    await faceOf(page, "a").dblclick();
    assert.equal(await page.locator('[data-act="mode"][data-val="layout"]').getAttribute("aria-pressed"), "false");
    // кадри: екран → «Макет» на його сторінці
    for (let i = 0; i < 6 && !(await page.locator(".fv-stage.at-frames").count()); i++) await zoomTo(1.6);
    assert.equal(await page.locator(".fv-stage.at-frames").count(), 1, "рівень «кадри»");
    await openByDbl(page, page.locator('#flow-root .fv-node[data-node="a"] .fv-frame').first(), "кадр екрана", () => 6, { focusFirst: true });
    await pressedIs(page, "layout");
    await page.waitForFunction(() => /p=holovna/.test(location.hash));
    await page.waitForFunction(() => /page=holovna/.test(document.getElementById("frame").getAttribute("src") ?? ""));
    // параметричний стан: сторінка батька + запит стану в кадрі
    await page.locator('[data-act="mode"][data-val="flow"]').click();
    await pressedIs(page, "flow");
    await page.waitForSelector('#flow-root [data-ref="a#q"]');
    await zoomToFrames(page);
    await openByDbl(page, page.locator('#flow-root [data-ref="a#q"]'), "кадр стану", (b) => b.height / 2);
    await pressedIs(page, "layout");
    await page.waitForFunction(() => /page=holovna/.test(document.getElementById("frame").getAttribute("src") ?? "") && /[?&]mode=empty/.test(document.getElementById("frame").getAttribute("src") ?? ""));
    await page.close();
  });

  await t.test("«Поза флоу»: рядок відкриває читальний флоу вільних сторінок (видимі вузли, без запису)", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "holovna" }], edges: [] }] });
    const loose = page.locator("[data-loose]");
    await sizedBox(loose, "рядок «Поза флоу»");
    await loose.click();
    await page.waitForSelector("[data-loose].sel");
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node").length >= 2);
    assert.doesNotMatch(await page.evaluate(() => location.hash), /fl=/, "службовий флоу в адресу не пишемо");
    let posts = 0;
    page.on("request", (r) => { if (/\/api\/flow-save/.test(r.url())) posts++; });
    const ids = await page.$$eval("#flow-root .fv-node", (ns) => ns.map((n) => n.dataset.node));
    const a = midOf(await sizedBox(faceOf(page, ids[0]), ids[0])), b = midOf(await sizedBox(faceOf(page, ids[1]), ids[1]));
    await dragTo(page, a, b); await page.mouse.up();
    await page.waitForTimeout(500);
    assert.equal(posts, 0, "читальний флоу не пишеться");
    await page.close();
  });

  await t.test("перезавантаження з панеллю на 1400×900: усі вузли — у межах хоста полотна", async () => {
    const page = await fresh(FLOW3, "#it=it1&m=f&fl=f");
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-node").length === 4);
    await settledFlowCam(page);
    const H = await hostRect(page);
    for (const n of await page.$$("#flow-root .fv-node")) {
      const b = await n.boundingBox();
      assert.ok(b && b.width > 5 && b.height > 5, "вузол видимий і з розміром");
      assert.ok(b.x >= H.x - 1 && b.x + b.width <= H.r + 1 && b.y >= H.y - 1 && b.y + b.height <= H.b + 1, `вузол у межах хоста: ${JSON.stringify(b)} / ${JSON.stringify(H)}`);
    }
    await page.close();
  });

  await t.test("чистий перегляд (⇧⌘\\) ховає #flow-head, мінікарту, зум і легенду; жести камери лишаються; вихід повертає все", async () => {
    const page = await fresh(FLOW3, "#it=it1&m=f&fl=f");
    const parts = ["#flow-head", "#flow-root .fv-mini", "#flow-root .fv-zoom", "#flow-root .fv-legend"];
    await page.waitForFunction(() => !document.querySelector("#flow-root .fv-mini")?.classList.contains("off"));
    await page.locator("#flow-root .fv-show-btn").click();                       // легенда видима лише відкритою
    await page.waitForSelector("#flow-root .fv-legend.open");
    for (const sel of parts) await sizedBox(page.locator(sel), `до чистого: ${sel}`);
    await page.keyboard.press("Shift+Meta+Backslash");
    await page.waitForFunction(() => document.documentElement.classList.contains("cv-clean"));
    for (const sel of parts) assert.equal(await page.locator(sel).isVisible(), false, `у чистому: ${sel}`);
    const tf = () => page.locator("#flow-root .fv-world").evaluate((e) => e.style.transform);
    const before = await tf();
    const box = await page.locator("#flow-root").boundingBox();
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, -500); await page.keyboard.up("Meta");
    await page.waitForFunction((b) => document.querySelector("#flow-root .fv-world").style.transform !== b, before);   // жести камери лишились
    await page.keyboard.press("Shift+Meta+Backslash");
    await page.waitForFunction(() => !document.documentElement.classList.contains("cv-clean"));
    for (const sel of parts) await sizedBox(page.locator(sel), `після виходу: ${sel}`);
    await page.close();
  });
  await t.test("після запису й reload вузол у новій клітинці (файл — джерело правди)", async () => {
    const page = await fresh(SE);
    await swapSE(page);
    await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await settledFlowCam(page);
    const s = await sizedBox(faceOf(page, "s"), "s"), e = await sizedBox(faceOf(page, "e"), "e");
    assert.ok(s.x > e.x, `Старт правіше Фініша після reload: ${s.x} проти ${e.x}`);
    await page.close();
  });

  await t.test("два швидкі перетягування при запису 500 мс: одна черга (200 / 200, без 409); файл і вид правильні, без тосту", async () => {
    const N = (id, col, kind) => ({ id, kind, pos: { col, row: 0 }, label: id });
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [N("s", 0, "start"), N("a", 1, "decision"), N("b", 2, "decision"), N("e", 3, "end")], edges: [] }] });
    const statuses = [];
    page.on("response", (r) => { if (/\/api\/flow-save/.test(r.url())) statuses.push(r.status()); });
    await page.route("**/api/flow-save", async (r) => { await new Promise((x) => setTimeout(x, 500)); await r.continue(); });
    const swap = async (x, y) => {
      const a = midOf(await sizedBox(faceOf(page, x), x)), b = midOf(await sizedBox(faceOf(page, y), y));
      await dragTo(page, a, b); await page.mouse.up();
    };
    await swap("s", "a");
    await swap("b", "e");                 // перший запис ще летить: другий стає в чергу контролера й іде на свіжій ревізії
    const disk = await waitDisk(page, (f) => f.flows[0].nodes.find((n) => n.id === "e")?.pos?.col === 2 && f.flows[0].nodes.find((n) => n.id === "s")?.pos?.col === 1, 12000);
    assert.deepEqual(Object.fromEntries(disk.flows[0].nodes.map((n) => [n.id, n.pos.col])), { s: 1, a: 0, b: 3, e: 2 });
    assert.deepEqual(statuses, [200, 200], "запис розкладки — через чергу контролера: другий іде після першого на свіжій ревізії, без 409");
    await page.waitForFunction(() => {
      const x = (id) => document.querySelector(`#flow-root .fv-node[data-node="${id}"]`)?.getBoundingClientRect().left;
      return x("a") < x("s") && x("e") < x("b");
    });
    assert.equal(await page.locator("#cv-toast.show").count(), 0, "без тосту");
    await page.close();
  });

  /** Відмова запису, підроблена на мережі: тост із потрібним текстом, вузол вертається у свою клітинку. */
  const refusal = (name, mock, re) => t.test(name, async () => {
    const page = await fresh(SE);
    const s0 = midOf(await sizedBox(faceOf(page, "s"), "s"));
    await page.route("**/api/flow-save", (r) => r.fulfill({ status: mock.status, contentType: "application/json", body: JSON.stringify(mock.body) }));
    await swapSE(page);
    await page.waitForSelector("#cv-toast.show");
    assert.match((await page.locator("#cv-toast").textContent()).trim(), re);
    assert.equal(await page.evaluate(() => window.__xss ?? null), null, "текст сервера не став розміткою");
    assert.equal(await page.locator("#cv-toast img").count(), 0);
    await page.waitForTimeout(400);
    const s1 = midOf(await sizedBox(faceOf(page, "s"), "s після відмови"));
    assert.ok(Math.abs(s1.x - s0.x) < 3 && Math.abs(s1.y - s0.y) < 3, "вузол повернувся");
    await page.close();
  });
  await refusal("відмова «новіша версія формату» (downgrade) — свій тост", { status: 409, body: { ok: false, code: "downgrade", error: "x" } }, /новіша версія/);
  /* Розкладка йде через контролер запису: тост — з єдиної мапи `toastKeyFor` (відмова без відомого коду = `agErrGeneric`); текст сервера в тост не потрапляє (ні розміткою, ні текстом). */
  await refusal("відмова сервера з розміткою в тексті — загальний тост, розмітка не потрапляє на сторінку", { status: 200, body: { ok: false, error: evil } }, /^Не вийшло — спробуйте ще раз$/);
  await refusal("відмова 500 з поясненням — загальний тост без тексту сервера", { status: 500, body: { ok: false, error: "boom" } }, /^Не вийшло — спробуйте ще раз$/);
  await refusal("відмова без пояснення — загальний тост", { status: 200, body: { ok: false } }, /^Не вийшло — спробуйте ще раз$/);

  await t.test("відмова «файл флоу не читається» (unreadable) — свій тост", async () => {
    const page = await fresh(SE);
    await page.route("**/api/flow-save", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ ok: false, code: "stale", error: "changed", rev: "zz" }) }));
    await page.route("**/api/flow?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ flow: null, rev: "zz", error: "flow.json не читається" }) }));
    await swapSE(page);
    await page.waitForSelector("#cv-toast.show");
    assert.match(await page.locator("#cv-toast").textContent(), /не читається/);
    await page.close();
  });

  await t.test("запис удався, а перемальовка кинула: вузол лишається на новому місці, тосту й помилки сторінки нема", async () => {
    const page = await fresh(SE);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.evaluate(() => {
      const orig = HTMLElement.prototype.append;
      HTMLElement.prototype.append = function (...a) {
        if (window.__throwOnce && this.id === "flow-head") { window.__throwOnce = false; throw new Error("boom"); }
        return orig.apply(this, a);
      };
      window.__throwOnce = true;
    });
    await swapSE(page);
    await waitDisk(page, (f) => f.flows[0].nodes[0].pos?.col === 1);
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => window.__throwOnce), false, "перемальовка таки кинула");
    assert.equal(await page.locator("#cv-toast.show").count(), 0, "файл збережено — тосту про невдачу нема");
    const s = await sizedBox(faceOf(page, "s"), "s"), e = await sizedBox(faceOf(page, "e"), "e");
    assert.ok(s.x > e.x, "вид показує те, що на диску");
    assert.deepEqual(errors, [], "жодної необробленої помилки");
    await page.close();
  });

  await t.test("стан у адресі: подвійний клік по параметричному стану → без «[object Object]»; reload зберігає запит стану в кадрі", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "a", page: "holovna", pos: { col: 0, row: 0 }, states: [{ id: "q", state: { mode: "empty", x: "а&б" } }] }], edges: [] }] });
    await zoomToFrames(page);
    await page.waitForSelector('#flow-root [data-ref="a#q"]');
    await settledFlowCam(page);
    await openByDbl(page, page.locator('#flow-root [data-ref="a#q"]'), "кадр стану", (b) => b.height / 2);
    await pressedIs(page, "layout");
    await page.waitForFunction(() => /[#&]st=/.test(location.hash));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /object/i);
    // Назад → Вперед: той самий стан приходить зі стека (`goTo` читає `st` з адреси), а не лише з перезавантаження
    await page.click('[data-act="navback"]');
    await pressedIs(page, "flow");
    await page.click('[data-act="navfwd"]');
    await pressedIs(page, "layout");
    await page.waitForFunction(() => /[?&]mode=empty/.test(document.getElementById("frame").getAttribute("src") ?? ""));
    assert.doesNotMatch(await page.evaluate(() => location.hash), /object/i);
    await page.reload();
    const src = await (await page.waitForFunction(() => { const v = document.getElementById("frame").getAttribute("src") ?? ""; return /[?&]mode=empty/.test(v) ? v : false; })).jsonValue();
    assert.match(src, /x=%D0%B0%26%D0%B1/, "значення зі «&» дійшло цілим");
    assert.doesNotMatch(src, /object/i);
    await page.close();
  });

  const checksFlow = { version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "x", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "s", to: "e" }] }] };
  await t.test("клік по рядку шару веде камеру до вузла", async () => {
    const page = await fresh(checksFlow);
    const cam = () => page.locator("#flow-root .fv-world").evaluate((e) => e.style.transform);
    for (let i = 0; i < 5; i++) await page.evaluate(() => document.querySelector("#flow-root .fv-host").dispatchEvent(new WheelEvent("wheel", { deltaY: -400, metaKey: true, clientX: 100, clientY: 450, bubbles: true, cancelable: true })));
    await settledFlowCam(page);
    const c0 = await cam();
    await page.locator('[data-layer-ref="e"]').click();
    await page.waitForFunction((c) => document.querySelector("#flow-root .fv-world").style.transform !== c, c0, { timeout: 3000 });
    await page.close();
  });

  await t.test("Enter на пункті переліку ⚠ з клавіатури веде до вузла зі спалахом", async () => {
    const page = await fresh(checksFlow);
    await page.locator("#flow-head .fv-checks").click();
    const item = page.locator("#flow-head .fv-checks-list li[data-ref]").first();
    const ref = await item.getAttribute("data-ref");
    await item.focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(`#flow-root .fv-node.pulse[data-node="${ref}"]`);
    await page.close();
  });

  await t.test("«Поза флоу» не стає «останнім» флоу (dc-flow-last лишається на справжньому)", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "x", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "s", to: "e" }] }] });
    const last = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /flow-last/.test(k))));
    await page.locator('[data-flow-row="f"]').click();
    await page.waitForFunction(() => Object.values(localStorage).includes("f"));
    assert.deepEqual(Object.values(await last()), ["f"]);
    await page.locator("[data-loose]").click();
    await page.waitForSelector("[data-loose].sel");
    assert.deepEqual(Object.values(await last()), ["f"], "службовий флоу не стає «останнім»");
    assert.equal(Object.values(await last()).includes("__loose"), false);
    await page.close();
  });

  const foldFlows = { version: 3, flows: [
    { id: "f", title: "F", nodes: [{ id: "a", page: "holovna", pos: { col: 0, row: 0 }, states: [{ id: "st1", page: "poshuk", label: "st1" }] }], edges: [] },
    { id: "g", title: "G", parent: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }], edges: [] }] };
  const throughOverview = async (page) => {          // повний render() через «Огляд» і назад
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await pressedIs(page, "overview");
    await flowBtn(page).click();
    await pressedIs(page, "flow");
    await page.waitForSelector('[data-flow-row="f"]');
    await page.waitForTimeout(400);
  };
  await t.test("вибір рядка шару переживає повну перемальовку панелі", async () => {
    const page = await fresh(foldFlows);
    await page.locator('[data-layer-ref="a"]').click();
    await page.waitForSelector('[data-layer-ref="a"].sel');
    await throughOverview(page);
    assert.equal(await page.locator('[data-layer-ref="a"].sel').count(), 1, "вибір лишається в панелі після повної перемальовки");
    await page.close();
  });

  await t.test("згортання працює в памʼяті й без localStorage (setItem кидає): переживає render()", async () => {
    const init = () => { Storage.prototype.setItem = function () { throw new Error("quota"); }; };
    const page = await fresh(foldFlows, "#it=it1&m=f&fl=f", VIEW, init);
    await page.locator('[data-chev="f"]').click();
    await page.locator('[data-lchev="a"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-flow-row="g"]') && !document.querySelector('[data-layer-ref="a#st1"]'));
    await throughOverview(page);
    assert.equal(await page.locator('[data-flow-row="g"]').count(), 0, "дерево лишилось згорнутим у памʼяті");
    assert.equal(await page.locator('[data-layer-ref="a#st1"]').count(), 0, "стани лишились згорнутими у памʼяті");
    await page.close();
  });

  await t.test("панель «Флоу» перемальовується один раз на render() (відкриття флоу)", async () => {
    const page = await fresh({ version: 3, flows: [
      { id: "a", title: "A", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }], edges: [] },
      { id: "b", title: "B", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }], edges: [] }] }, "#it=it1&m=f&fl=a");
    await page.evaluate(() => {
      window.__rebuilds = 0;
      new MutationObserver((recs) => { for (const r of recs) if (r.addedNodes.length) window.__rebuilds++; }).observe(document.querySelector("#pages-panel > .ft-root"), { childList: true });
      /* Адресу `render()` пише наприкінці (`nav.sync()`), коли обидві перемальовки вже позаду: рахуємо до цього моменту (пізніші такти опитування зʼємки — не `render()`). */
      const tick = () => { if (window.__atHash === undefined && /fl=b/.test(location.hash)) window.__atHash = window.__rebuilds; else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await page.locator('[data-flow-row="b"]').click();
    await page.waitForFunction(() => window.__atHash !== undefined);
    assert.equal(await page.evaluate(() => window.__atHash), 1, "повна перебудова innerHTML на один render() — одна");
    await page.close();
  });

  await t.test("чистий перегляд закриває перелік ⚠: перший Escape не ковтається схованим переліком", async () => {
    const page = await fresh({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "x", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "s", to: "e" }] }] });
    await faceOf(page, "x").click();
    await page.waitForSelector('#flow-root .fv-node[data-node="x"].sel');
    await page.locator("#flow-head .fv-checks").click();
    await page.waitForSelector("#flow-head .fv-checks-list:not([hidden])");
    await page.keyboard.press("Shift+Meta+Backslash");
    await page.waitForFunction(() => document.documentElement.classList.contains("cv-clean"));
    assert.equal(await page.locator("#flow-head .fv-checks-list").getAttribute("hidden") !== null, true, "перелік закрито");
    assert.equal(await page.locator("#flow-head .fv-checks").getAttribute("aria-expanded"), "false");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector('#flow-root .fv-node.sel'), null, { timeout: 2000 });
    await page.close();
  });
});

/* ── T13c-3 (ревʼю): пізня відповідь запису не малює чужу задачу/ітерацію; згортання — окремо на задачу ── */
test("«Флоу»: пізня відповідь запису й згортання по задачах", async (t) => {
  const A = taskFixture({ html: PAGE, pages: ["holovna", "poshuk", "dovidka"] });
  const B = taskFixture({ html: PAGE, pages: ["holovna", "poshuk"] });
  cpSync(A.it1, path.join(A.dir, "iterations", "it2"), { recursive: true });         // друга ітерація задачі A зі своїм флоу
  writeFileSync(path.join(A.dir, "iterations.json"), JSON.stringify({ iterations: [
    { id: "it1", date: "24.08.2026 12:00", note: "a", published: true }, { id: "it2", date: "25.08.2026 12:00", note: "b", published: true }] }));
  const { child, url } = await startServer(A.dir, { portBase: PORT_BASE + 1000, extraTasks: { tb: { dir: B.dir, title: "Задача B" } } });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const N = (id, col) => ({ id, kind: id === "s" ? "start" : id === "e" ? "end" : "decision", pos: { col, row: 0 }, label: id });
  const sw = (page, id) => page.evaluate((id) => fetch("/api/task-switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).then((r) => r.status), id);
  const putIt = (page, flow, it) => page.evaluate(async ([flow, it]) => {
    const g = await (await fetch(`/api/flow?it=${it}`)).json();
    return (await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ it, flow, rev: g.rev }) })).json();
  }, [flow, it]);
  /** Флоу в задачу `task` (поточна задача сервера лишається `fixture`). */
  const putTo = async (page, task, flow, it = "it1") => { await sw(page, task); await putIt(page, flow, it); await sw(page, "fixture"); };
  const openAt = async (hash) => {
    const page = await openApp(browser, url);
    await sw(page, "fixture");                                        // попередній тест міг лишити поточною задачу B (перехід по адресі перемикає її й на сервері)
    await page.goto(`${url}/app/${hash}`);
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await settledFlowCam(page);
    return page;
  };
  const heldSave = async (page) => {          // запит доходить до сервера й записується, а ВІДПОВІДЬ тримаємо
    let release; const gate = new Promise((r) => { release = r; });
    await page.route("**/api/flow-save", async (r) => { const resp = await r.fetch(); await gate; await r.fulfill({ response: resp }); });
    return release;
  };
  const seed = await openApp(browser, url);
  await putTo(seed, "tb", { version: 3, flows: [{ id: "bf", title: "B-ONLY", nodes: [N("q", 0), N("r", 1)], edges: [] }] });
  await putIt(seed, { version: 3, flows: [{ id: "f", title: "A-ONLY", nodes: [N("s", 0), N("e", 1)], edges: [] }] }, "it1");
  await putIt(seed, { version: 3, flows: [{ id: "g", title: "IT2-ONLY", nodes: [N("q", 0), N("r", 1)], edges: [] }] }, "it2");
  await seed.close();

  await t.test("відповідь запису приходить ПІСЛЯ переходу в іншу ЗАДАЧУ (та сама it1): її полотно не малює чужий граф", async () => {
    const page = await openAt("#t=fixture&it=it1&m=f&fl=f");
    const release = await heldSave(page);
    const a = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, a, e); await page.mouse.up();
    await page.waitForTimeout(400);                                   // запит дійшов до сервера й записаний у A
    await page.evaluate(() => { location.hash = "#t=tb&it=it1&m=f"; });
    await page.waitForFunction(() => /B-ONLY/.test(document.querySelector("#flow-head")?.textContent ?? ""), null, { timeout: 8000 });
    await page.evaluate(() => { window.__heads = []; const tick = () => { window.__heads.push(document.querySelector("#flow-head")?.textContent ?? ""); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    release();
    await page.waitForTimeout(1500);
    const heads = await page.evaluate(() => window.__heads);
    assert.ok(heads.length > 10 && heads.every((h) => /B-ONLY/.test(h)), `голова B жодного кадру не показувала чужий граф: ${[...new Set(heads)].map((h) => h.slice(0, 30)).join(" | ")}`);
    assert.deepEqual((await page.$$eval("#flow-root .fv-node", (ns) => ns.map((n) => n.dataset.node))).sort(), ["q", "r"]);
    await page.close();
  });

  await t.test("відповідь запису приходить ПІСЛЯ переходу в іншу ІТЕРАЦІЮ: її полотно не чіпаємо, жодного кадру з чужим графом", async () => {
    const page = await openAt("#t=fixture&it=it1&m=f&fl=f");
    const release = await heldSave(page);
    const a = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, a, e); await page.mouse.up();
    await page.waitForTimeout(400);
    await page.evaluate(() => { location.hash = "#t=fixture&it=it2&m=f"; });
    await page.waitForFunction(() => /IT2-ONLY/.test(document.querySelector("#flow-head")?.textContent ?? ""), null, { timeout: 8000 });
    await page.evaluate(() => { window.__heads = []; const tick = () => { window.__heads.push(document.querySelector("#flow-head")?.textContent ?? ""); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    release();
    await page.waitForTimeout(1200);
    const heads = await page.evaluate(() => window.__heads);
    assert.ok(heads.length > 10 && heads.every((h) => /IT2-ONLY/.test(h)), `голова it2 жодного кадру не показувала чужий граф: ${[...new Set(heads)].map((h) => h.slice(0, 30)).join(" | ")}`);
    assert.deepEqual((await page.$$eval("#flow-root .fv-node", (ns) => ns.map((n) => n.dataset.node))).sort(), ["q", "r"]);
    await page.close();
  });

  await t.test("згортання дерева й шарів — окремо на задачу: ключі з id задачі; згорнуте в A не згортає B і навпаки", async () => {
    const two = { version: 3, flows: [
      { id: "f", title: "F", nodes: [{ id: "a", page: "holovna", pos: { col: 0, row: 0 }, states: [{ id: "st1", page: "poshuk", label: "st1" }] }], edges: [] },
      { id: "g", title: "G", parent: "f", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }], edges: [] }] };
    const seed2 = await openApp(browser, url);
    await putTo(seed2, "tb", two); await putIt(seed2, two, "it1");
    await seed2.close();
    const page = await openAt("#t=fixture&it=it1&m=f&fl=f");
    await page.locator('[data-chev="f"]').click();
    await page.locator('[data-lchev="a"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-flow-row="g"]') && !document.querySelector('[data-layer-ref="a#st1"]'));
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => /flow-fold/.test(k)).sort());
    assert.deepEqual(keys, ["dc-flow-fold-layers:-:fixture:it1:f", "dc-flow-fold:-:fixture"]);
    assert.equal(await page.evaluate(() => window.__dcFvScope()), "-:fixture", "flow-2c fix2-4: полотно знає простір і задачу (ключ dc-flow-full)");
    await page.evaluate(() => { location.hash = "#t=tb&it=it1&m=f&fl=f"; });
    await page.waitForFunction(() => /t=tb/.test(location.hash));
    await page.waitForFunction(() => window.__dcFvScope() === "-:tb");
    assert.equal(await page.evaluate(() => window.__dcFvScope()), "-:tb", "flow-2c fix2-4: інша задача — інший власник ключа dc-flow-full, хоч ітерація й флоу ті самі");
    await page.waitForSelector('[data-flow-row="g"]');
    await page.waitForSelector('[data-layer-ref="a#st1"]');
    await page.evaluate(() => { location.hash = "#t=fixture&it=it1&m=f&fl=f"; });
    await page.waitForFunction(() => /t=fixture/.test(location.hash));
    await page.waitForSelector('[data-flow-row="f"]');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-flow-row="g"]').count(), 0, "у A дерево лишилось згорнутим");
    assert.equal(await page.locator('[data-layer-ref="a#st1"]').count(), 0, "у A стани лишились згорнутими");
    await page.close();
  });
});

/* ── T16: наскрізний сценарій «Флоу» — ОДНА реалістична прогулянка: задача з чотирма сторінками (одна довга, дві з розміченими елементами),
   `flow.json` v3 з двома флоу (`b` вкладений у `a`), справжні знімки (`runShoot`). Кроки — за пунктами плану; порядок — за залежностями:
   спершу те, що лише читає файл, потім записи (п. 6), потім перезапис файла (п. 11, п. 9, п. 5). ── */
const T16_HTML = (id) => {
  const el = id === "holovna"
    ? `<a data-flow-el="more" href="../poshuk/index.html" style="position:absolute;left:100px;top:1900px;width:200px;height:50px;background:#18a;color:#fff">Далі</a>`
    : id === "poshuk"
      ? `<a data-flow-el="go" href="../dovidka/index.html" style="position:absolute;left:100px;top:140px;width:200px;height:50px;background:#e11;color:#fff">Знайти</a>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;position:relative;height:${id === "holovna" ? 3000 : 800}px">
<div style="height:100px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px,#2c3 20px 30px,#fd0 30px 40px)"></div><h1>${id}</h1>${el}</body></html>`;
};
const T16_FLOWS = { version: 3, flows: [
  { id: "a", title: "A", nodes: [
    { id: "s", kind: "start", pos: { col: 0, row: 0 } },
    { id: "h", page: "holovna", pos: { col: 1, row: 0 } },
    { id: "p", page: "poshuk", pos: { col: 2, row: 0 } },
    { id: "d", page: "dovidka", pos: { col: 3, row: 0 } },
    { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "h" }, { from: "h", to: "p", el: "more" }, { from: "p", to: "d", el: "go" }, { from: "d", to: "e" }] },
  { id: "b", title: "B", parent: "a", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "k", page: "kontakty", pos: { col: 1, row: 0 } }],
    edges: [{ from: "s", to: "k" }] },
] };

test("наскрізний сценарій «Флоу»: чотири сторінки, два флоу, справжні знімки", async (t) => {
  const { dir, it1 } = taskFixture({ html: T16_HTML, pages: ["holovna", "poshuk", "dovidka", "kontakty"] });
  cpSync(it1, path.join(dir, "iterations", "it2"), { recursive: true });                 // it2 — без flow.json (п. 5, п. 9)
  writeFileSync(path.join(dir, "iterations.json"), JSON.stringify({ iterations: [
    { id: "it1", date: "24.08.2026 12:00", note: "a", published: true }, { id: "it2", date: "25.08.2026 12:00", note: "b", published: true }] }));
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + 1100 });
  t.after(() => child.kill());
  const shoot = (vp) => runShoot({ dir: it1, it: "it1", url, all: true, now: "26.11.2026 12:00", launch: () => chromium.launch(), onProgress: () => {}, ...(vp ? { vp } : {}) });
  assert.deepEqual((await shoot()).failed, [], "знімки 1280");
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  t.after(() => page.close());
  const putIt = (flow, it) => page.evaluate(async ([flow, it]) => {
    const g = await (await fetch(`/api/flow?it=${it}`)).json();
    return (await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ it, flow, rev: g.rev }) })).json();
  }, [flow, it]);
  const revOf = (it = "it1") => page.evaluate(async (it) => (await (await fetch(`/api/flow?it=${it}`, { cache: "no-store" })).json()).rev, it);
  const hash = () => page.evaluate(() => location.hash);
  const crumbs = () => page.locator("#flow-head .fv-crumbs").evaluate((el) => [...el.querySelectorAll(".ft-crumb, b")].map((e) => e.textContent.trim()).join("/"));
  const openAt = async (h) => {
    await page.goto(`${url}/app/${h}`);
    await page.reload();
    await page.waitForSelector("#flow-head");
  };
  await page.goto(`${url}/app/`);
  await page.waitForSelector('[data-act="mode"][data-val="flow"]');
  await putIt(T16_FLOWS, "it1");

  /* п. 1: адреса відкриває «Флоу» з флоу b; перемикач показує «Флоу» активним */
  await openAt("#it=it1&m=f&fl=b");
  await page.waitForSelector("#flow-root .fv-node");
  await pressedIs(page, "flow");
  assert.equal(await flowBtn(page).getAttribute("aria-pressed"), "true");
  assert.match(await crumbs(), /A\s*\/\s*B/, "крихти «A / B»");
  assert.equal(await page.locator('[data-flow-row="b"].sel').count(), 1, "відкритий флоу b у дереві");

  /* п. 2: дерево — b під a з відступом; каретка згортає й розгортає; клік по a; «Назад» повертає b */
  const nmX = async (id) => (await page.locator(`[data-flow-row="${id}"] .ft-nm`).boundingBox()).x;
  assert.ok(await nmX("b") > await nmX("a") + 5, "b зі відступом під a");
  await page.locator('[data-chev="a"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-flow-row="b"]'));
  await page.locator('[data-chev="a"]').click();
  await page.waitForSelector('[data-flow-row="b"]');
  await page.locator('[data-flow-row="a"]').click();
  await page.waitForFunction(() => /fl=a/.test(location.hash));
  await page.waitForFunction(() => document.querySelector("#flow-head .fv-crumbs")?.innerText.trim() === "A");
  await page.click('[data-act="navback"]');
  await page.waitForFunction(() => /fl=b/.test(location.hash));
  await page.waitForFunction(() => [...document.querySelectorAll("#flow-head .fv-crumbs .ft-crumb, #flow-head .fv-crumbs b")].map((e) => e.textContent.trim()).join("/") === "A/B");

  /* п. 3: «Вписати» на малому флоу — кадри; ⌘ + колесо від себе до кінця — схема */
  await page.locator("#flow-root .fv-zoom-pct").click();
  await settledFlowCam(page);
  assert.equal(await page.locator(".fv-stage.at-frames").count(), 1, "мале флоу після «Вписати» — на рівні «кадри»");
  for (let i = 0; i < 14 && !(await page.locator(".fv-stage.at-schema").count()); i++) await zoomFlow(page, 1 / 1.6);
  assert.equal(await page.locator(".fv-stage.at-schema.schema").count(), 1, "далеко — схема");

  /* п. 4: зблизька стрілка з розміченої кнопки починається на її правому краї; довга сторінка з джерелом нижче першого екрана — розгорнута */
  await page.locator('[data-flow-row="a"]').click();
  await page.waitForFunction(() => /fl=a/.test(location.hash));
  await page.waitForSelector('#flow-root .fv-node[data-node="p"]');
  await settledFlowCam(page);
  await zoomToFrames(page);
  const pct = async () => Number((await page.locator("#flow-root .fv-zoom-pct").textContent()).replace(/\D/g, ""));
  const pct1280 = await pct();
  await page.locator('[data-layer-ref="p"]').click();                      // камера до p: сусідні ребра в межах екрана
  await settledFlowCam(page);
  await page.waitForSelector('#flow-root .fv-node[data-node="h"].full', { state: "attached", timeout: 8000 });
  const frameBox = async (id) => { const b = await page.locator(`#flow-root .fv-node[data-node="${id}"] > .fv-frame`).boundingBox(); return { ...b, s: b.width / 1280 }; };
  const startOf = (i) => page.evaluate((n) => {
    const p = document.querySelector(`#flow-root .fv-edges path.e[data-e="${n}"]`);
    if (!p) return null;
    const pt = p.getPointAtLength(0), m = p.getScreenCTM();
    return [m.a * pt.x + m.c * pt.y + m.e, m.b * pt.x + m.d * pt.y + m.f];
  }, i);
  const fp = await frameBox("p"), st = await startOf(2);                    // ребро p → d з елемента `go` (100…300 × 140…190)
  assert.ok(st, "стрілка p → d намальована");
  assert.ok(Math.abs(st[0] - (fp.x + 300 * fp.s)) < 3, `початок на правому краї кнопки: ${st[0]} проти ${fp.x + 300 * fp.s}`);
  assert.ok(Math.abs(st[1] - (fp.y + 165 * fp.s)) < 3, `початок на висоті кнопки: ${st[1]} проти ${fp.y + 165 * fp.s}`);

  /* п. 7 і п. 8: «Огляд» — сітка кадрів без вибору «сітка / флоу»; колесо над «Флоу» не рухає прихований світ «Огляду»; назад у «Флоу» — той самий флоу */
  await page.locator('[data-act="mode"][data-val="overview"]').click();
  await pressedIs(page, "overview");
  await page.waitForSelector("#canvas:not([hidden]) .cv-card");
  assert.ok(await page.locator("#canvas .cv-card").count() >= 4, "сітка кадрів");
  assert.equal(await page.locator('#bar [data-act="canvasview"], #bar [data-act="cview"]').count(), 0, "вибору «сітка / флоу» нема");
  assert.doesNotMatch(await page.locator("#bar").innerText(), /Сітка/);
  await page.waitForFunction(() => document.getElementById("world").style.transform);
  const camOverview = await settledCam(page);
  await flowBtn(page).click();
  await pressedIs(page, "flow");
  await page.waitForSelector("#flow-root .fv-node");
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.keyboard.down("Meta"); await page.mouse.wheel(0, -600); await page.keyboard.up("Meta");
  await page.waitForTimeout(300);
  await page.locator('[data-act="mode"][data-val="overview"]').click();
  await pressedIs(page, "overview");
  await page.waitForSelector("#canvas:not([hidden])");
  assert.equal(await worldCam(page), camOverview, "п. 8: камера «Огляду» не змінилась");
  await flowBtn(page).click();
  await pressedIs(page, "flow");
  await page.waitForFunction(() => /fl=a/.test(location.hash));

  /* п. 10: перевірки рівня флоу — бейдж «⚠ N» у заголовку; перевірки вузлів — крапка на рядку шару з текстом у title */
  assert.deepEqual(await page.locator("#flow-head .fv-checks-list li").allTextContents(), [], "повний флоу a — без перевірок і бейджа");
  await page.locator('[data-flow-row="b"]').click();
  await page.waitForFunction(() => /fl=b/.test(location.hash));
  await page.waitForSelector("#flow-head .fv-checks");
  assert.match(await page.locator("#flow-head .fv-checks").textContent(), /⚠\s*[1-9]/);
  await page.locator("#flow-head .fv-checks").click();
  const items = await page.$$eval("#flow-head .fv-checks-list li", (l) => l.map((x) => x.textContent));
  assert.ok(items.length >= 2, `перелік: ${JSON.stringify(items)}`);
  const dotTitle = await page.locator('[data-layer-ref="k"] .ft-w').getAttribute("title");
  assert.ok(dotTitle && items.includes(dotTitle.split("\n")[0]), `крапка на рядку k з текстом перевірки в title: ${dotTitle}`);
  await page.keyboard.press("Escape");

  /* п. 13: ⌘F не перехоплюється; кнопка «Коментарі» відкриває й закриває панель, C — приціл (flow-2c Т-В10b, 0.42); чистий перегляд ховає #flow-head */
  const prevented = await page.evaluate(() => {
    const ev = new KeyboardEvent("keydown", { code: "KeyF", key: "f", metaKey: /Mac/.test(navigator.platform), ctrlKey: !/Mac/.test(navigator.platform), bubbles: true, cancelable: true });
    document.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  assert.equal(prevented, false, "⌘F лишається рідним пошуком браузера");
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 10000 });
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await toggleTeamComments(page);
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
  await page.keyboard.press("Shift+Meta+Backslash");
  await page.waitForFunction(() => document.documentElement.classList.contains("cv-clean"));
  assert.equal(await page.locator("#flow-head").isVisible(), false, "чистий перегляд ховає #flow-head");
  await page.keyboard.press("Shift+Meta+Backslash");
  await page.waitForFunction(() => !document.documentElement.classList.contains("cv-clean"));

  /* п. 12: перемикач пристрою 1280 → 375: полотно перебудовується з кадрами 375, пороги зуму інші; знімків 375 ще нема — `.fv-noshot`, після зйомки — кадри */
  await page.locator('[data-flow-row="a"]').click();
  await page.waitForFunction(() => /fl=a/.test(location.hash));
  await page.locator("#flow-root .fv-zoom-pct").click();
  await settledFlowCam(page);
  assert.equal(await page.locator(".fv-stage.schema").count(), 1, "1280: п'ять екранів у вписаному вигляді — схема");
  const srcs1280 = await page.$$eval("#flow-root img.fv-img", (is) => is.map((i) => i.getAttribute("src")));
  assert.ok(srcs1280.length && srcs1280.every((s) => !/%40375|@375/.test(s)), `знімки 1280: ${JSON.stringify(srcs1280)}`);
  await pickTemplate(page, "mobile");
  await page.waitForFunction(() => localStorage.getItem("dc-canvas-viewport") === "375");
  await page.waitForSelector("#flow-root .fv-noshot", { state: "attached" });
  assert.equal(await page.locator("#flow-root img.fv-img").count(), 0, "знімків 375 ще нема — лише заглушки");
  await settledFlowCam(page);
  await zoomToFrames(page);
  const pct375 = await pct();
  assert.ok(pct375 > pct1280 * 1.5, `пороги зуму від ширини кадру: «кадри» на 375 з ${pct375}% проти ${pct1280}% на 1280`);
  assert.deepEqual((await shoot(375)).failed, [], "знімки 375");
  await page.reload();
  await page.waitForSelector("#flow-root .fv-node");
  await settledFlowCam(page);
  await zoomToFrames(page);
  await page.waitForFunction(() => [...document.querySelectorAll("#flow-root img.fv-img")].some((i) => /%40375|@375/.test(i.getAttribute("src") ?? "") && i.naturalWidth > 0), null, { timeout: 8000 });
  const w375 = await page.$$eval("#flow-root img.fv-img", (is) => is.filter((i) => i.naturalWidth > 0).map((i) => i.naturalWidth));
  assert.ok(w375.length && w375.every((w) => w === 375), `кадри 375 мають ширину 375: ${JSON.stringify(w375)}`);
  await pickTemplate(page, "desktop");
  await page.waitForFunction(() => localStorage.getItem("dc-canvas-viewport") !== "375");

  /* п. 6: перетягування вузла в іншу клітинку — новий `pos` на диску й нова `rev`; файл дописано між читанням і записом — позиція лягла, дописане не загублено;
     вузол прибрано між читанням і записом — тост, файл не затерто */
  await page.locator('[data-flow-row="a"]').click();
  await page.waitForFunction(() => /fl=a/.test(location.hash));
  await page.locator("#flow-root .fv-zoom-pct").click();
  await settledFlowCam(page);
  const swapSE = async () => {
    const a = midOf(await sizedBox(faceOf(page, "s"), "s")), e = midOf(await sizedBox(faceOf(page, "e"), "e"));
    await dragTo(page, a, e); await page.mouse.up();
  };
  const rev0 = await revOf();
  await swapSE();
  let disk = await waitDisk(page, (f) => f.flows[0].nodes.find((n) => n.id === "s")?.pos?.col === 4);
  assert.deepEqual(disk.flows[0].nodes.find((n) => n.id === "e").pos, { col: 0, row: 0 });
  assert.notEqual(await revOf(), rev0, "rev змінилась");
  let injected = false;
  await page.route("**/api/flow-save", async (route) => {                     // агент дописує флоу ПЕРЕД нашим записом
    if (!injected) {
      injected = true;
      await page.evaluate(async () => {
        const g = await (await fetch("/api/flow?it=it1")).json();
        await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ it: "it1", flow: { ...g.flow, flows: [...g.flow.flows, { id: "agent-added", nodes: [], edges: [] }] }, rev: g.rev }) });
      });
    }
    await route.continue();
  });
  await swapSE();                                                             // назад: s → col 0
  disk = await waitDisk(page, (f) => f.flows[0].nodes.find((n) => n.id === "s")?.pos?.col === 0);
  assert.ok(disk.flows.some((f) => f.id === "agent-added"), "дописане агентом не загублено");
  await page.unroute("**/api/flow-save");
  injected = false;
  await page.route("**/api/flow-save", async (route) => {                     // агент прибирає вузол d ПЕРЕД нашим записом
    if (!injected) {
      injected = true;
      await page.evaluate(async () => {
        const g = await (await fetch("/api/flow?it=it1")).json();
        const f = g.flow.flows[0];
        await fetch("/api/flow-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ it: "it1", flow: { ...g.flow, flows: [{ ...f, nodes: f.nodes.filter((n) => n.id !== "d"), edges: f.edges.filter((x) => x.from !== "d" && x.to !== "d") }, ...g.flow.flows.slice(1)] }, rev: g.rev }) });
      });
    }
    await route.continue();
  });
  const dd = midOf(await sizedBox(faceOf(page, "d"), "d")), ee = midOf(await sizedBox(faceOf(page, "e"), "e"));
  await dragTo(page, dd, ee); await page.mouse.up();
  await page.waitForSelector("#cv-toast.show");
  assert.match(await page.locator("#cv-toast").textContent(), /Цього запису вже немає/);   // розкладка — через контролер запису: єдина мапа тостів (agErrGone)
  disk = await diskFlow(page);
  assert.equal(disk.flows[0].nodes.some((n) => n.id === "d"), false, "правку агента не перезаписано");
  await page.unroute("**/api/flow-save");

  /* п. 11: XSS — назва флоу, підпис вузла, підпис стану й підпис ребра з `<img onerror>` лише текстом: дерево, шари, крихти, заголовок, полотно */
  await putIt({ version: 3, flows: [
    { id: "x", title: evil, nodes: [{ id: "s", kind: "start", label: evil, pos: { col: 0, row: 0 } }, { id: "n", page: "poshuk", label: evil, pos: { col: 1, row: 0 }, states: [{ id: "q", label: evil, state: { mode: "empty" } }] }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }],
      edges: [{ from: "s", to: "n", label: evil }, { from: "n", to: "e" }] }] }, "it1");
  await openAt("#it=it1&m=f&fl=x");
  await page.waitForSelector("#flow-root .fv-node");
  await settledFlowCam(page);
  await zoomToFrames(page);
  await page.locator("#flow-head .fv-checks").click().catch(() => {});
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__xss ?? null), null, "обробник не виконався");
  for (const sel of ["#pages-panel", "#flow-head", "#flow-root"]) assert.equal(await page.locator(`${sel} img[src="x"]`).count(), 0, `${sel}: розмітка не зʼявилась`);
  assert.ok((await page.locator("#pages-panel").innerText()).includes("<img"), "у дереві й шарах — лише текст");
  assert.ok((await page.locator("#flow-head").innerText()).includes("<img"), "у заголовку — лише текст");

  /* п. 5 і п. 9: ітерація без flow.json — чернетка з бейджем, адреса без fl; побитий файл — перелік проблем без чернетки; flows:[] — чернетка з бейджем */
  await openAt("#it=it2&m=f");
  await page.waitForSelector("#flow-head .fv-draft-badge");
  assert.ok(await page.locator("#flow-root .fv-node").count() >= 4, "чернетка з посилань: Старт і сторінки");
  assert.doesNotMatch(await hash(), /fl=/);
  await putIt({ version: 3, flows: [{ nodes: [] }] }, "it2");
  await openAt("#it=it2&m=f");
  await page.waitForSelector("#flow-root #cv-flow-problems");
  assert.equal(await page.locator("#flow-head .fv-draft-badge").count(), 0, "п. 9: побитий файл — без бейджа чернетки");
  assert.equal(await page.locator("#flow-root .fv-node").count(), 0, "п. 9: без чернетки");
  await putIt({ version: 3, flows: [] }, "it2");
  await openAt("#it=it2&m=f");
  await page.waitForSelector("#flow-head .fv-draft-badge");
});
