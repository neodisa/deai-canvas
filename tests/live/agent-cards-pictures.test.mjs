/**
 * Картинки «було / стало» на картці — у справжньому браузері з підробним `claude` (сторінку править сам тест, поки хід чекає дозволу):
 *   1 дві картки одна за одною: у кожної своя пара; панель, закрита під час знімка, пару не губить; мініатюра в «Готових» і картка «Що змінилось» у відкритій
 *   2 картинка, що не завантажується, зникає разом із кнопкою
 * Браузер — як у дизайнера (розділені сховища, пригальмовані фонові вкладки); оболонка на `localhost` (див. `agent-turn-picture`).
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, P, addPin, boot as bootKit, openInsideRaw, persisted } from "./_agent-kit.mjs";

const PORT_BASE = 30300;
const OFF = ["AvoidUnnecessaryBeforeUnloadCheckSync", "BoundaryEventDispatchTracksNodeRemoval", "DestroyProfileOnBrowserClose", "DialMediaRouteProvider",
  "GlobalMediaControls", "HttpsUpgrades", "LensOverlay", "MediaRouter", "PaintHolding", "ThirdPartyStoragePartitioning", "BlockOriginHeaderModificationOnRedirect",
  "Translate", "AutoDeElevate", "OptimizationHints", "msForceBrowserSignIn", "msEdgeUpdateLaunchServicesPreferredVersion"];
let browser;
test.before(async () => {
  browser = await chromium.launch({ channel: "chromium", ignoreDefaultArgs: ["--disable-features=" + OFF.join(","), "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-popup-blocking", "--disable-ipc-flooding-protection"] });
});
test.after(async () => { await browser?.close(); });

async function boot(t, port, scenario) {
  const kit = await bootKit(browser, t, port, scenario);
  await kit.context.addInitScript(() => { if (["/app/shot-room.html", "/app/shot-hold.html"].includes(location.pathname)) localStorage.removeItem("dc-agent-place"); });
  await kit.page.goto(`${kit.server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(kit.page, 15000);
  return kit;
}
const rowOf = (page, text) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: text });
const side = (page, name) => page.waitForResponse((r) => /\/api\/agent\/picture$/.test(new URL(r.url()).pathname) && JSON.parse(r.request().postData() || "{}").side === name, { timeout: 60000 });
/** Картка: «↑» → «було» лягло → сторінку змінено, поки агент чекає дозволу → дозволено. */
async function change(page, dirs, text, color) {
  const before = side(page, "before");
  await rowOf(page, text).locator("[data-card-send]").click();
  await before;
  const allow = rowOf(page, text).locator('[data-option="allow_once"]');
  await allow.waitFor({ timeout: 30000 });
  writeFileSync(path.join(dirs.t1, "iterations", "it1", "holovna", "index.html"), `<!doctype html><html><body><h1 style="color:${color};font-size:56px">holovna</h1></body></html>`);
  await page.waitForTimeout(800);
  await allow.click();
}

test("1: дві картки одна за одною — у кожної своя пара; мініатюра в «Готових», «Що змінилось» у відкритій", { timeout: 240000 }, async (t) => {
  const { page, dirs } = await boot(t, PORT_BASE, "perm_two_turns");
  await page.frameLocator("#frame").locator("h1").waitFor();
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, "Альфа", 30, 40);
  await persisted(page, "Альфа");
  await addPin(page, "Бета", 40, 330);   // другий пін — теж на заголовку, осторонь від першого: пін на `body` після правки файла свого місця не знаходить
  await persisted(page, "Бета");
  assert.deepEqual(await page.evaluate(() => document.querySelector("#frame").contentWindow.CommentLayer.comments.map((c) => c.fp?.tag)), ["h1", "h1"]);
  const first = side(page, "after");
  await change(page, dirs, "Альфа", "#c00");
  await first;
  const second = side(page, "after");
  await change(page, dirs, "Бета", "#070");
  await page.locator(`${P} [data-ag="close"]`).click();                   // панель закрито, поки знімається «стало»
  await second;
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "visible" });
  for (const text of ["Альфа", "Бета"]) {
    await rowOf(page, text).hover();
    await rowOf(page, text).locator("[data-close]").click();
  }
  await page.locator(`${P} [data-ag="fold-done"]`).click();
  const minis = page.locator(`${P} .ag-done .ag-mini`);
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .ag-done .ag-mini img").length === 2, null, { timeout: 20000 });
  const imgs = await minis.locator("img").evaluateAll((all) => Promise.all(all.map(async (i) => { i.scrollIntoView(); await i.decode(); return { lazy: i.loading, w: i.naturalWidth, src: i.getAttribute("src") }; })));
  assert.deepEqual(imgs.map((i) => [i.lazy, i.w > 0]), [["lazy", true], ["lazy", true]]);
  assert.notEqual(imgs[0].src, imgs[1].src, "у кожної картки своя пара");
  await rowOf(page, "Альфа").locator(".ag-mini").click();
  const shot = page.locator(`${P} .agc-shot`);
  await shot.waitFor({ timeout: 20000 });
  assert.equal(await shot.count(), 1);
  await shot.locator('[data-value="before"]').click();
  assert.equal(await shot.getAttribute("data-v"), "before");
  assert.deepEqual(page.__errors, []);

  await page.route(/\/api\/local-shots\/chg-.*-a\d\.jpg/, (route) => route.abort());
  await page.reload();
  await page.waitForSelector(`#hud [data-island="agent"][data-act="agent"]`, { timeout: 20000 });
  await openInsideRaw(page);
  if (await page.locator(`${P} .agc-cardhead`).count()) await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.locator(`${P} [data-ag="fold-done"]`).click();
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(`${P} .ag-mini:visible`).count(), 0, "картинка, що не завантажилась, не показує порожньої кнопки");
});

guardRealDeai();
