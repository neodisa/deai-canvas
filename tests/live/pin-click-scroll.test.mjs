/**
 * Клік по піну не губиться, коли макет скролиться (0.39.1) — живе проведення.
 *
 * `_placePins` раніше на кожну подію scroll/resize робив `innerHTML = ''` і створював усі піни наново: перебудова між mousedown і
 * mouseup віддавала mouseup новому елементу, клік зникав. Макет із анімацією скролу (подія кожні ~30 мс) і клік зі швидкістю людини
 * відтворювали це стабільно. Тепер піни ключовані за id: елемент живий, змінюється лише позиція.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { taskFixture } from "./fixture.mjs";
import { startServerWithTeamChannel, toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

const PAGE = () => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:40px">
<main><h1 id="t">Заголовок</h1><p id="p">Абзац для коментаря</p></main></body></html>`;
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`умова не виконалась за ${ms} мс`);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const fp = { tag: "p", stableId: null, text: "Абзац для коментаря", textHash: "x", structHash: "x", styleHash: "x", path: ["p[0]"] };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

test("клік по піну влучає, хоча макет шле scroll кожні 30 мс; після кліку картка піна агента розгорнута в «Агенті» (DВ9)", async (t) => {
  const { dir } = taskFixture({ html: PAGE, pages: ["kartka"] });
  writeFileSync(path.join(dir, ".dc-local-comments.json"), JSON.stringify([
    { id: "k1", author: "Клод", status: "open", text: "Піну не можна губити клік", fp, htmlSnapshot: null, bornV: 1, ts: "13.11.2026 10:00",
      meta: { iteration: "1", version: "1/kartka", seq: 1, viewport: { w: 1440, h: 900 } } }]));
  const server = await startServerWithTeamChannel(dir, { portBase: 49500 });   // картка піна в «Агенті» — з шаром просторів, як працюють дизайнери; команда — для входу в список
  const { url } = server;
  t.after(() => server.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${url}/app/`);
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  const frame = await (await page.$("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel .ag-top");   // Т-В20b: рядкова панель; пін локальний — картка pin:k1 живе в «Агенті» (DВ9)
  await until(() => frame.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin")));
  await frame.evaluate(() => { setInterval(() => window.dispatchEvent(new Event("scroll")), 30); });
  const box = async () => frame.evaluate(() => {
    const p = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin"); const r = p.getBoundingClientRect();
    const f = parent.document.getElementById("frame").getBoundingClientRect();
    return { x: f.x + r.x + r.width / 2, y: f.y + r.y + r.height / 2 };
  });
  for (let i = 0; i < 5; i++) {
    /* Кожна спроба — із закритою панеллю: лише клік, що дійшов, відкриває її знову (клас на картці руками не знімаємо — незмінний рядок перелік не переписує). */
    if (i) { await page.click('#agent-panel [data-ag="close"]'); await page.waitForSelector("#agent-panel", { state: "hidden" }); await pause(300); }
    const b = await box();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await pause(120);
    await page.mouse.down(); await pause(150); await page.mouse.up();
    await until(async () => (await page.$$('#agent-panel:not([hidden]) .ag-it.on[data-key="pin:k1"]')).length > 0, 3000)
      .catch(() => assert.fail(`спроба ${i + 1}: клік по піну загубився під скролом`));
  }
});
