/**
 * Відповідь на картці з нитки піна — у справжньому браузері: набрана → записується → записана.
 *   1 запис не вдався: репліки нема ні у файлі, ні в шарі коментарів, набране в полі; друга спроба пише її один раз
 *   2 задачу змінили під час запису: повернувшись, дизайнер бачить набране в полі
 *   3 «Зовні», картка після самих слів: стрілка під час запису не віддає картку без слів
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, P, addPin, boot, openInsideRaw, persisted } from "./_agent-kit.mjs";

const PORT_BASE = 30500;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser?.close(); });

const rowOf = (page) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: "Альфа" });
const field = (page) => rowOf(page).locator(".ds-reply__ta");
const comments = (page, body) => page.evaluate(async (rows) => {
  const headers = { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", "Content-Type": "application/json" };
  if (rows) return (await fetch("/t/t1/api/local-comments", { method: "POST", headers, body: JSON.stringify({ comments: rows }) })).status;
  const j = await (await fetch("/t/t1/api/local-comments", { headers })).json();
  return j.comments ?? j;
}, body ?? null);
const replies = async (page) => (await comments(page))[0].replies.map((r) => r.text);
function watch(page) {
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/cards\/send$/.test(new URL(r.url()).pathname)) sent.push(1); });
  return sent;
}
const onSave = (page, fn) => page.route("**/api/local-comments", (route) => (route.request().method() === "POST" ? fn(route) : route.continue()));
const slow = (page, ms) => onSave(page, async (route) => { await new Promise((r) => setTimeout(r, ms)); return route.continue().catch(() => {}); });

async function asked(t, port, tasks = ["t1"]) {
  const { page } = await boot(browser, t, PORT_BASE + port, "long", tasks);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, "Альфа", 80);
  await persisted(page, "Альфа");
  const rows = await comments(page);
  rows[0].replies = [{ id: "r1", author: "AI", agent: true, text: "Який?", ts: "25.12.2026 12:00" }];
  await comments(page, rows);
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await field(page).waitFor({ timeout: 20000 });
  return page;
}

test("1: запис не вдався — репліки ніде нема, набране в полі; друга спроба пише її один раз", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 0);
  const sent = watch(page);
  await onSave(page, (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await field(page).fill("вісім");
  await field(page).press("Enter");
  await page.getByText(/не зберігся|could not be saved/).first().waitFor({ timeout: 20000 });
  assert.equal(await field(page).inputValue(), "вісім");
  assert.deepEqual([await replies(page), sent.length], [["Який?"], 0]);
  assert.equal(await page.evaluate(() => document.querySelector("#frame").contentWindow.CommentLayer.comments[0].replies.length), 1, "шар коментарів репліки не тримає");
  await page.unroute("**/api/local-comments");
  await field(page).press("Enter");
  for (const by = Date.now() + 20000; !sent.length && Date.now() < by;) await page.waitForTimeout(200);
  assert.deepEqual([await replies(page), sent.length], [["Який?", "вісім"], 1]);
  assert.deepEqual(page.__errors, []);
});

test("2: задачу змінили під час запису — набране чекає в полі, картка не віддана", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 100, ["t1", "t2"]);
  const sent = watch(page);
  await slow(page, 4000);
  await field(page).fill("вісім");
  await field(page).press("Enter");
  await page.waitForTimeout(700);
  const open = async (id) => {
    await page.click('#tabs [data-act="home"]');
    await page.click(`#tasks-home .th-card[data-id="${id}"]`);
    await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id);
    await page.waitForSelector(COUNTER);
  };
  await open("t2");
  await page.waitForTimeout(6000);
  await open("t1");
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await field(page).waitFor({ timeout: 20000 });
  assert.equal(await field(page).inputValue(), "вісім");
  assert.equal(sent.length, 0);
});

test("3: «Зовні», картка після самих слів — стрілка під час запису не віддає без слів", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 200);
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await page.waitForTimeout(2000);
  const sent = watch(page);
  await slow(page, 2500);
  await field(page).fill("вісім");
  await field(page).press("Enter");
  await page.waitForTimeout(500);
  assert.equal(await field(page).inputValue(), "вісім", "доки пишеться, набране в полі");
  const up = rowOf(page).locator("[data-card-send]");
  if (await up.count()) await up.click({ force: true });
  await page.waitForTimeout(500);
  assert.equal(sent.length, 0, "стрілка під час запису нічого не віддає");
  for (const by = Date.now() + 20000; !sent.length && Date.now() < by;) await page.waitForTimeout(200);
  await page.waitForTimeout(1000);
  assert.deepEqual([await replies(page), sent.length], [["Який?", "вісім"], 1]);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
