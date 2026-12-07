/**
 * «Що нового» після оновлення (0.42, доводка) — живе проведення: сервер у тимчасовій домівці, `update.json` із `last_update`.
 * Юніти (`offers-model`, `offers-view`, `whats-new-data`) стережуть правила, розмітку й дані; тут — що діалог справді зʼявляється один
 * раз на версію, не зʼявляється на свіжій установці, відкривається з ⌘K і не лягає поверх іншого діалогу.
 *
 * Мапа «сценарій → запобіжник»: 1 `whatsNewPlan` + `whatsNewAfterUpdate` (`last_update`); 2 свіжа установка; 3 `dc-version-seen`;
 * 4 ⌘K `whatsnew` + `paletteState().whatsNew`; 5 охоронець «нема запису → нема пункту»; 6 черга за `shellModalOpen()`.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { VIEW, waitBarReady } from "./_spaces-kit.mjs";

const PORT_BASE = 64900;
const REAL = JSON.parse(readFileSync(new URL("../../app/whats-new.json", import.meta.url), "utf8"));
const DLG = ".cv-ask-scrim .wn";

async function boot(t) {
  const { dir } = taskFixture({ html: () => "<!doctype html><h1>Фікстура</h1>" });
  const server = await startServer(dir, {
    portBase: PORT_BASE,
    spaces: [{ name: "Alpha", id: "alpha", color: "space-2", tasks: { fixture: { dir, title: "Фікстура" } } }],
  });
  t.after(() => server.child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const current = (await (await fetch(`${server.url}/api/update`)).json()).current;
  const lastUpdate = (to = current) => writeFileSync(path.join(server.deaiHome, "update.json"), JSON.stringify({ last_update: { from: "0.0.1", to, at: 1760000000 } }));
  /* Записи в підміненому JSON — під ПОТОЧНОЮ версією з сервера (у `package.json` її ще нема в `whats-new.json`): перевіряємо проводку, а не версію. */
  const data = { [current]: REAL["0.43.0"] };
  const open = async (init = null) => {
    const context = await browser.newContext({ viewport: VIEW });
    t.after(() => context.close());
    await context.route("**/app/whats-new.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(data) }));
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    page.__errors = [];
    page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
    await page.goto(`${server.url}/app/`);
    await waitBarReady(page, 15000);
    return page;
  };
  return { ...server, current, lastUpdate, open };
}
const ls = (page, k) => page.evaluate((x) => localStorage.getItem(x), k);

test("1: last_update.to = поточна → діалог із групами; Esc закриває; після перезавантаження нема", async (t) => {
  const s = await boot(t);
  s.lastUpdate();
  const page = await s.open();
  await page.waitForSelector(DLG, { timeout: 15000 });
  assert.match(await page.locator(`${DLG} h2`).textContent(), /Що нового в Deai/);
  assert.deepEqual(await page.locator(`${DLG} .wn-sec-h`).allTextContents(), ["Нове"]);
  assert.equal(await page.locator(`${DLG} .wn-lead`).count(), 1);
  assert.equal((await page.locator(`${DLG} button[data-a="ok"]`).textContent()).trim(), "Зрозуміло");
  await page.keyboard.press("Escape");
  await page.waitForSelector(DLG, { state: "detached" });
  assert.equal(await ls(page, "dc-whatsnew-seen"), s.current);
  assert.equal(await ls(page, "dc-version-seen"), s.current);
  await page.reload();
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(DLG).count(), 0, "після перезавантаження діалог не повертається");
  assert.deepEqual(page.__errors, []);
});

test("2: свіжа установка (нема ні last_update, ні ключів) — нічого; ключ версії записано", async (t) => {
  const s = await boot(t);
  const page = await s.open();
  await page.waitForTimeout(3000);
  assert.equal(await page.locator(DLG).count(), 0);
  await page.waitForFunction((v) => localStorage.getItem("dc-version-seen") === v, s.current, { timeout: 10000 });
});

test("3: оновили вручну — dc-version-seen нижча за поточну без last_update → діалог", async (t) => {
  const s = await boot(t);
  const page = await s.open(() => { try { localStorage.setItem("dc-version-seen", "0.0.1"); } catch (e) { /* без сховища */ } });
  await page.waitForSelector(DLG, { timeout: 15000 });
  await page.click(`${DLG} button[data-a="ok"]`);
  await page.waitForSelector(DLG, { state: "detached" });
});

test("4: ⌘K «Що нового в цій версії» показує запис і після того, як його закрито", async (t) => {
  const s = await boot(t);
  const page = await s.open(() => { try { localStorage.setItem("dc-whatsnew-seen", "x"); } catch (e) { /* */ } });
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible" });
  await page.fill("#palq", "Що нового в цій");
  await page.waitForFunction(() => document.querySelectorAll(".pal-it").length === 1, null, { timeout: 5000 });
  await page.keyboard.press("Enter");
  await page.waitForSelector(DLG, { timeout: 8000 });
  await page.click(`${DLG} button[data-a="ok"]`);
  await page.waitForSelector(DLG, { state: "detached" });
});

test("5: запису поточної версії нема — пункту ⌘K нема, діалогу нема", async (t) => {
  const s = await boot(t);
  s.lastUpdate();
  const context = await (await chromium.launch()).newContext({ viewport: VIEW });
  t.after(() => context.browser().close());
  await context.route("**/app/whats-new.json", (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await context.newPage();
  await page.goto(`${s.url}/app/`);
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(DLG).count(), 0);
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(500);
  assert.equal(await page.getByText("Що нового в цій версії").count(), 0);
});

test("6: діалог чекає, поки закрито палітру", async (t) => {
  const s = await boot(t);
  const page = await s.open();
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(400);
  s.lastUpdate();
  await page.evaluate(() => window.__dcWhatsNewCheck?.());
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(DLG).count(), 0, "поверх палітри не відкривається");
  await page.keyboard.press("Escape");
  await page.waitForSelector(DLG, { timeout: 10000 });
});
