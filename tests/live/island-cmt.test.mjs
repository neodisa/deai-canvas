/**
 * Меню групи «Коментарі» наживо (B2b, Task 1): справжній сервер і Chromium (`_flow-fixture.mjs`), тимчасовий HOME, середовище з командним каналом.
 * Мапа «перевірка → запобіжник»:
 *   1 меню з'являється з прицілом і зникає без нього; пункти — режими й заморозка — `islandMenuModel`, `cmtMenu.sync`/`bind`.
 *   2 мишею: тригер → пункт «Текст» → режим шару змінився; тригер переписано (іконка) — меню відкривається знову — `bind` на новий тригер.
 *   3 заморозка: пункт-прапорець → шар, крапка «не заморожено» на тригері й у його назві.
 *   4 лише клавіатурою: Enter відкриває, стрілки ходять, Enter вибирає, Esc закриває меню (приціл лишається), другий Esc знімає приціл.
 *   5 меню відкривається ПЕРЕД тригером, над острівцем (`data-side="above"`), в оболонці немає двох меню.
 *   6 відкрита панель «Коментарі» без прицілу — меню теж є (C4).
 *   7 клік мишею по «Коментарі» = клавіша C: приціл, кнопка натиснута, меню зʼявилось; другий клік знімає; панель команди НЕ відкривається (5a).
 *   8 C ДО готовності шару: кнопка групи натиснута одразу (`aimShown()`), а шар озброюється, щойно готовий; повторний C скасовує.
 *   9 список команди: пункт меню з числом, відкриває й закриває панель; приціл лишається таким, яким був (`_comments-entry.mjs`).
 *  12 приціл знято клавішею C при фокусі на ПУНКТІ меню: фокус — на кнопці групи (F-15)
 *  10 без командного каналу: група й кнопка є (приціл на агента), пункту «Коментарі команди» нема.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import test from "node:test";

import { openFlowSolo, openFlowWithTeam, resetComments, setupFlowFixture, teardownFlowFixture } from "./_flow-fixture.mjs";
import { CMT_AIM_BTN, closeTeamComments, openTeamComments, teamCommentsCount, teamCommentsOpen, teamEntryPresent } from "./_comments-entry.mjs";
import { aimOn, armAim } from "./_island-pill.mjs";

const PORT_BASE = 48100;
const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const TRIGGER = '#hud [data-act="cmtmenu"]';
const MENU = "#isl-cmt-menu";
const ITEM = (kind, value) => `${MENU} [data-cmt="${kind}"]${value ? `[data-value="${value}"]` : ""}`;
const toolOf = (frame) => frame.evaluate(() => { const t = window.CommentLayer.tool(); return { mode: t.mode, freeze: t.freeze }; });

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

async function open() {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  return { page, frame };
}
const aimIs = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });

test("1: меню з'являється з прицілом і зникає без нього; пункти — чотири режими й заморозка", async () => {
  const { page } = await open();
  assert.equal(await page.locator(TRIGGER).count(), 0, "без прицілу й панелі тригера нема");
  await armAim(page);
  await aimIs(page, true);
  await page.waitForSelector(TRIGGER);
  assert.equal(await page.getAttribute(TRIGGER, "aria-haspopup"), "menu");
  assert.equal(await page.getAttribute(TRIGGER, "aria-expanded"), "false");
  await page.click(TRIGGER);
  assert.equal(await page.locator(`${MENU} [role="menuitemradio"]`).count(), 4);
  assert.equal(await page.locator(`${MENU} [role="menuitemcheckbox"]`).count(), 1);
  assert.equal(await page.getAttribute(TRIGGER, "aria-expanded"), "true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: мишею — пункт «Текст» міняє режим шару; тригер переписано, меню відкривається знову", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("mode", "element"), "aria-checked"), "true");
  await page.click(ITEM("mode", "text"));
  assert.equal((await toolOf(frame)).mode, "text");
  await page.waitForFunction(() => document.querySelector('#hud [data-act="cmtmenu"] use')?.getAttribute("href") === "#i-text");
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), false, "після вибору меню закрито");
  await page.click(TRIGGER);
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), true, "тригер новий — меню зв'язано з ним");
  assert.equal(await page.getAttribute(ITEM("mode", "text"), "aria-checked"), "true");
  assert.equal(await page.getAttribute(ITEM("mode", "element"), "aria-checked"), "false");
  assert.equal(await page.locator(MENU).count(), 1, "одне меню, не нове на кожну перемальовку");
  await page.keyboard.press("Escape");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: заморозка — пункт-прапорець: шар, крапка на тригері й у його назві", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  assert.equal(await page.locator(`${TRIGGER} .isl-menu__dot`).count(), 0, "заморожено типово — крапки нема");
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("freeze"), "aria-checked"), "true");
  await page.click(ITEM("freeze"));
  assert.equal((await toolOf(frame)).freeze, false);
  await page.waitForSelector(`${TRIGGER} .isl-menu__dot`);
  assert.match(await page.getAttribute(TRIGGER, "aria-label"), /сторінку не заморожено|the page is not frozen/);
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("freeze"), "aria-checked"), "false");
  await page.click(ITEM("freeze"));
  assert.equal((await toolOf(frame)).freeze, true);
  await page.waitForFunction((sel) => !document.querySelector(sel), `${TRIGGER} .isl-menu__dot`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: лише клавіатурою — Enter відкриває, стрілки ходять, Enter вибирає; Esc закриває меню, приціл лишається; другий Esc знімає приціл", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.focus(TRIGGER);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-value")), "element", "фокус — на першому пункті");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal((await toolOf(frame)).mode, "text");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act")), "cmtmenu", "фокус повернувся на тригер");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), false);
  assert.equal(await aimOn(page), true, "перший Esc закрив лише меню");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act")), "cmtaim", "тригер зник разом із прицілом: фокус — на кнопці групи, а не на body");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: меню відкривається над острівцем, не під ним; в оболонці одне меню коментарів", async () => {
  const { page } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.click(TRIGGER);
  const g = await page.evaluate(() => ({ menu: document.querySelector("#isl-cmt-menu").getBoundingClientRect().bottom, island: document.querySelector(".ds-island").getBoundingClientRect().top,
    side: document.querySelector("#isl-cmt-menu").getAttribute("data-side"), n: document.querySelectorAll("[id=isl-cmt-menu]").length }));
  assert.equal(g.side, "above");
  assert.ok(g.menu <= g.island + 1, `меню нижче верху острівця: ${g.menu} > ${g.island}`);
  assert.equal(g.n, 1);
  await page.keyboard.press("Escape");
  await page.close();
});

test("6: панель «Коментарі» відкрита, приціл ні — меню теж є (C4)", async () => {
  const { page } = await open();
  await openTeamComments(page);                                // пункт списку: панель відкрита, приціл знято (список для читання)
  await page.waitForSelector(TRIGGER);
  assert.equal(await aimOn(page), false);
  await closeTeamComments(page);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7: клік по «Коментарі» = клавіша C — приціл, кнопка натиснута, меню зʼявилось; другий клік знімає; панель команди не відкривається", async () => {
  const { page } = await open();
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false");
  await page.click(CMT_AIM_BTN);
  await aimIs(page, true);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true");
  await page.waitForSelector(TRIGGER);
  assert.equal(await teamCommentsOpen(page), false, "5a: клік по кнопці панелі не відкриває");
  await page.click(CMT_AIM_BTN);
  await aimIs(page, false);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false");
  assert.equal(await page.locator(TRIGGER).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8: C до готовності шару «Огляду» — кнопка групи натиснута одразу; шар озброюється, щойно готовий; повторний C скасовує", async () => {
  const { page } = await open();
  let release = () => {};
  const gate = new Promise((r) => { release = r; });
  await page.route("**/api/comment-config*", async (route) => { await gate; await route.continue().catch(() => {}); });
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  assert.equal(await aimOn(page), false, "шар ще не готовий");
  await page.evaluate(() => { document.getElementById("frame")?.blur?.(); window.focus(); });
  await page.keyboard.press("c");
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true", "кнопка відповідає одразу — без цього людина тисне вдруге й скасовує");
  assert.equal(await aimOn(page), false, "шар ще не озброєно");
  await page.keyboard.press("c");
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false", "другий C скасував запит");
  await page.keyboard.press("c");
  release();
  await aimIs(page, true);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9: список команди — пункт меню з числом; відкриває й закриває панель; приціл, що був, знімається (список для читання), без прицілу — лишається знятим", async () => {
  const { page } = await open();
  assert.equal(await aimOn(page), false);
  const n = await teamCommentsCount(page);
  assert.equal(typeof n, "number", "вхід у список є, число — число");
  assert.equal(await aimOn(page), false, "читання числа приціл не лишило озброєним");
  await openTeamComments(page);
  assert.equal(await teamCommentsOpen(page), true);
  assert.equal(await aimOn(page), false);
  await closeTeamComments(page);
  assert.equal(await teamCommentsOpen(page), false);
  await armAim(page);
  await aimIs(page, true);
  await openTeamComments(page);
  assert.equal(await aimOn(page), false, "приціл, озброєний до відкриття списку, знято: список — для читання, C чи клік по «Коментарі» озброює знову");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: без командного каналу — група й кнопка є (приціл на агента), пункту «Коментарі команди» нема", async () => {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  resetComments(page);
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  await page.waitForSelector(CMT_AIM_BTN);
  assert.equal(await page.getAttribute("#hud .isl-group", "aria-label"), "Коментарі");
  assert.equal(await teamEntryPresent(page), false);
  assert.equal(await aimOn(page), false, "перевірка входу приціл не лишила озброєним");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11: F-3 — панель відкрита, приціл ні: вибір режиму в меню ввімкнув приціл так само, як C (адресат команди, «+» натиснутий)", async () => {
  const { page, frame } = await open();
  await openTeamComments(page);
  await page.waitForSelector(TRIGGER);
  assert.equal(await aimOn(page), false);
  const cAud = await page.evaluate(() => window.__dcCmtStartAud());
  assert.equal(cAud, "project", "правило C при відкритій панелі — адресат команди");
  await page.click(TRIGGER);
  await page.click(ITEM("mode", "text"));
  await aimIs(page, true);
  assert.equal((await toolOf(frame)).mode, "text");
  const layerAud = await frame.evaluate(() => window.CommentLayer._aimAud);
  assert.equal(layerAud, cAud, `адресат піна, яким шар озброївся від вибору режиму (виміряно: ${layerAud})`);
  assert.equal(await page.getAttribute('#cmt-panel [data-act="cmtadd"]', "aria-pressed"), "true", "оболонка знає адресата прицілу: «+» натиснутий, як після C");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("12: F-15 — приціл знімається клавішею C, поки ФОКУС У МЕНЮ (на пункті): тригер зникає, фокус іде на кнопку групи, а не на body", async () => {
  const { page } = await open();
  await armAim(page);
  await page.waitForSelector(TRIGGER);
  await page.focus(TRIGGER);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m?.matches(":popover-open") && m.contains(document.activeElement); });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act") ?? null), null, "фокус на ПУНКТІ меню, не на тригері");
  await page.keyboard.press("c");
  await aimIs(page, false);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER, { timeout: 5000 });
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-act") === "cmtaim", null, { timeout: 5000 }).catch(() => {});
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act") ?? document.activeElement?.tagName), "cmtaim", "фокус на кнопці групи, а не на body");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
