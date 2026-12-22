/**
 * «Показати» веде до коментаря, де б він не жив (0.39.1; Т-В20b — на командних рядках v6) — живе проведення.
 *
 * `focus(id)` коментатора скролить лише в ЦЬОМУ документі, тож для піна з іншої сторінки/ітерації `focus` повертає `false`, а оболонка
 * веде на ітерацію й сторінку з тегу версії тими ж кроками, що й клік користувача, і доводить показ на `ready` нового коментатора.
 * Після DВ10 «Показати» є лише в командних рядках «Коментарів» (`cmtrow`) і в плашці «нового коментаря»; піни агента живуть в «Агенті».
 *
 * Фікстура: командне оточення `_team-env.mjs` (простір з `memo`), дві ітерації (it1, it2), дві сторінки (holovna, poshuk); пін —
 * командний, у `memo`. Міжітераційний перехід (старий сценарій 2) — з плашки: піни ранішої ітерації в згорнутому «З попередніх
 * ітерацій» «Показати» не мають, тож шлях до них — лише новина.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { bootTeam, frameOf, openShell, fpOf, seedTeam, seenKey, until, sleep } from "./_team-env.mjs";
import { pickTemplate } from "./_vp.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

const PORT_BASE = 49000;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const src = (page) => page.getAttribute("#frame", "src");
const lsGet = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);
const onRows = (page) => page.$$eval("#cmt-panel .cmt-row.on", (e) => e.map((x) => x.dataset.cid));
const toastText = (page) => page.evaluate(() => { const el = document.getElementById("cv-toast"); return el && el.classList.contains("show") ? el.textContent : null; });
/** Цільовий елемент у вікні рамки видно (після плавного скролу). */
const inView = async (page, sel) => (await frameOf(page)).evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sel);
const openRows = async (page) => {
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");
};
/** Відкрита оболонка з базою маркера «бачив»: піни, що з'являться після, — «нові». */
async function shell(t, portOff, opts = {}) {
  const env = await bootTeam(t, browser, { portBase: PORT_BASE + portOff, twoIt: true, ...opts });
  await openShell(env);
  await until(async () => (await lsGet(env.page, seenKey())) !== null, "маркер-база dc-seen");
  return env;
}
const notice = (page) => page.locator('.cv-notice[data-notice="cmt-news"] [data-act="cmtshownew"]');

test("1: клік по рядку піна з іншої сторінки тієї ж ітерації веде на цю сторінку; рядок вибраний, панель відкрита", async (t) => {
  const env = await bootTeam(t, browser, { portBase: PORT_BASE, twoIt: true });
  const { page } = env;
  await seedTeam(env, { id: "p1", text: "На пошуку", pageId: "poshuk", sel: "#q", it: "2", seq: 1 });
  await openShell(env);
  await openRows(page);
  await page.waitForSelector('#cmt-panel .cmt-row[data-cid="p1"]');
  assert.match(await src(page), /it=it2/);
  assert.doesNotMatch(await src(page), /page=poshuk/);
  await page.click('#cmt-panel .cmt-row[data-cid="p1"] .ag-t');
  await until(async () => /page=poshuk/.test(await src(page)), "перехід на сторінку пошуку");
  assert.match(await src(page), /it=it2/);
  await until(async () => (await onRows(page)).includes("p1"), "рядок вибраний після переходу");
  await until(() => inView(page, "#q"), "елемент у кадрі");
  assert.equal(await page.evaluate(() => !document.getElementById("cmt-panel").hidden), true, "панель коментарів лишилась відкритою");
});

test("2: плашка нового коментаря з ранішої ітерації: «Показати» веде на її ітерацію й сторінку, зберігаючи ширину мобайла", async (t) => {
  const env = await shell(t, 100);
  const { page } = env;
  await pickTemplate(page, "mobile");
  await until(async () => (await page.evaluate(() => document.getElementById("frame").getBoundingClientRect().width)) < 500, "мобайл");
  const w0 = await page.evaluate(() => document.getElementById("frame").getBoundingClientRect().width);
  await seedTeam(env, { id: "p2", text: "З першої ітерації", pageId: "poshuk", sel: "#q", it: "1", seq: 1 }, { replace: true });
  await notice(page).waitFor({ timeout: 8000 });
  await notice(page).click();
  await until(async () => /it=it1/.test(await src(page)) && /page=poshuk/.test(await src(page)), "перехід на it1/poshuk");
  await until(() => inView(page, "#q"), "елемент у кадрі");
  assert.equal(await page.evaluate(() => document.getElementById("frame").getBoundingClientRect().width), w0, "ширина вьюпорта збережена");
  assert.equal(await page.evaluate(() => !document.getElementById("cmt-panel").hidden), true);
});

test("3: ціль без розбору — мовчки; ітерації чи сторінки в цілі нема — тост; рамка не рухається ні в одному випадку", async (t) => {
  const env = await shell(t, 200);
  const { page } = env;
  const before = await src(page);
  const hide = async () => {   // «Показати» відкриває «Коментарі», а при відкритій панелі нові коментарі плашки не дають — закриваємо
    await page.evaluate(() => document.getElementById("cv-toast")?.classList.remove("show"));
    if (await page.evaluate(() => !document.getElementById("cmt-panel").hidden)) await toggleTeamComments(page);
  };
  const fp = await fpOf(env, "holovna", "h1");
  for (const [spec, text] of [[{ id: "g1", pageId: "zzz", it: "99" }, "Зниклий"], [{ id: "g3", pageId: "zzz", it: "2" }, "Нема сторінки"]]) {
    await seedTeam(env, { ...spec, text, fp, seq: 1 }, { replace: true });
    await notice(page).waitFor({ timeout: 8000 }).catch((e) => { throw new Error(`${spec.id}: ${e.message}`); });
    await notice(page).click();
    await until(async () => /Не вдалося знайти/.test((await toastText(page)) || ""), `тост для ${spec.id}`);
    assert.equal(await src(page), before, `${spec.id}: рамка не мусить рухатись`);
    await hide();
  }
  await seedTeam(env, { id: "g2", text: "Без тегу", fp, noTag: true, seq: 2 }, { replace: true });
  await notice(page).waitFor({ timeout: 8000 });
  await notice(page).click();
  await sleep(1200);
  assert.equal(await toastText(page), null, "нерозбірлива ціль — без нового повідомлення");
  assert.equal(await src(page), before);
});

test("4: клік по рядку піна на тій самій сторінці скролить до елемента без переходу", async (t) => {
  const env = await bootTeam(t, browser, { portBase: PORT_BASE + 300, twoIt: true });
  const { page } = env;
  await seedTeam(env, { id: "s1", text: "Тут же", pageId: "holovna", sel: "footer p", it: "2", seq: 1 });
  await openShell(env);
  await openRows(page);
  const before = await src(page);
  await page.click('#cmt-panel .cmt-row[data-cid="s1"] .ag-t');
  await until(() => inView(page, "footer p"), "елемент у кадрі");
  await until(async () => (await onRows(page)).includes("s1"), "рядок вибраний");
  assert.equal(await src(page), before);
});

test("5: плашка «нового коментаря» на іншій сторінці: «Показати» веде туди й вибирає рядок", async (t) => {
  const env = await shell(t, 400);
  const { page } = env;
  const fp = await fpOf(env, "poshuk", "#q", "it2");
  await seedTeam(env, { id: "nw", text: "Нове від Олени", author: "Олена", pageId: "poshuk", it: "2", fp, seq: 1 }, { replace: true });
  await notice(page).waitFor({ timeout: 8000 });
  await notice(page).click();
  await until(async () => /page=poshuk/.test(await src(page)), "перехід на сторінку пошуку");
  await until(async () => (await onRows(page)).includes("nw"), "рядок вибраний");
  await until(() => inView(page, "#q"), "елемент у кадрі");
});
