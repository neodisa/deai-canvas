/**
 * Меню шаблонів кадру — живі потоки (frame templates, T10/T11/T12): створити, застосувати, змінити на місці,
 * скинути, видалити, межі, ⌘K, перелік в «Огляді». Ніякої підказки-тексту в меню: перевіряється її ВІДСУТНІСТЬ.
 *   M1 create/apply/persist · M2 межі й помилки · M3 правка активного/неактивного без перезавантаження · M4 скинути
 *   M5 видалити · M6 Esc/Enter · M7 без вкладених кнопок, підказки лише data-tip · M8 видимий на всіх ширинах
 *   M9 ⌘K · M10 перелік «Огляду»
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";
import { activeTpl, createTemplate, openVpMenu, pickTemplate, vpBtn } from "./_vp.mjs";

const PORT_BASE = 64600;
const VIEW = { width: 1400, height: 900 };

const PAGE = (title) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head>`
  + `<body style="margin:0;height:1200px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px)">`
  + `<h1 style="margin:0;font:700 40px system-ui">${title}</h1></body></html>`;

async function open(browser, url, view = VIEW) {
  const page = await browser.newPage({ viewport: view });
  await page.goto(`${url}/app/`);
  await vpBtn(page).waitFor();
  await page.waitForFunction(() => document.getElementById("frame")?.contentDocument?.body);
  return page;
}
const innerW = (page) => page.evaluate(() => document.getElementById("frame").contentWindow.innerWidth);
const store = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);
const rowText = (page, id) => page.locator(`#bar .tpl-row[data-tpl="${id}"] .dd-sub`).innerText();

test("шаблони кадру: меню", async (t) => {
  const { dir } = taskFixture({ html: PAGE, pages: ["holovna", "poshuk"] });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("M1. створити, застосувати, зберегти", async () => {
    const page = await open(browser, url);
    const id = await createTemplate(page, { name: "Вузький", w: 640, h: 900 });
    assert.equal(id, "t1");
    assert.equal(await innerW(page), 640);
    assert.equal(await activeTpl(page), "t1");
    assert.deepEqual(JSON.parse(await store(page, "dc-frames")), { b: {}, own: [{ id: "t1", name: "Вузький", w: 640, h: 900 }] });
    assert.equal(await store(page, "dc-viewport"), "640");
    assert.equal(await store(page, "dc-viewport-h"), "900");
    await page.reload();
    await vpBtn(page).waitFor();
    await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.innerWidth === 640);
    await openVpMenu(page);
    assert.equal(await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpl"]').getAttribute("aria-current"), "true");
    await page.close();
  });

  await t.test("M2. межі й помилки", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Межі", w: 100, h: 9999 });
    await openVpMenu(page);
    assert.equal(await rowText(page, "t1"), "240 × 4000");
    await page.waitForFunction(() => /поза межами/.test(document.getElementById("cv-toast")?.textContent || ""));
    await page.keyboard.press("Escape");

    await openVpMenu(page);
    await page.locator('#bar .dd--tpl [data-act="tplnew"]').click();
    const ed = page.locator("#bar .tpl-ed");
    assert.equal(await ed.locator('[data-f="name"]').getAttribute("maxlength"), "24");
    await ed.locator('[data-f="name"]').fill("Хибний");
    await ed.locator('[data-f="w"]').fill("abc");
    await ed.locator('[data-f="name"]').press("Enter");
    assert.equal(await ed.locator('[data-f="w"]').getAttribute("aria-invalid"), "true");
    assert.match(await page.locator("#bar .tpl-err").innerText(), /число пікселів/);
    assert.equal(JSON.parse(await store(page, "dc-frames")).own.length, 1, "хибне нічого не зберегло");

    await ed.locator('[data-f="w"]').fill("500");
    await ed.locator('[data-f="name"]').fill("");
    await ed.locator('[data-f="w"]').press("Enter");
    assert.match(await page.locator("#bar .tpl-err").innerText(), /назву/);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.f), "name");
    await page.close();
  });

  await t.test("M3. правка активного й неактивного без перезавантаження", async () => {
    const page = await open(browser, url);
    await pickTemplate(page, "tablet");
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { document.getElementById("frame").contentWindow.__alive = 1; });
    await openVpMenu(page);
    /* Мерехтіння «закрити → відкрити»: спостерігач — кожна перемальовка смуги вставляє НОВИЙ `.vp-dd`; якщо в ньому нема
       `.dd--tpl`, меню на мить було закрите (дії редагування мусять лишати його відкритим, `TPL_KEEP`). */
    await page.evaluate(() => {
      window.__closedPaints = 0;
      new MutationObserver((recs) => {
        for (const r of recs) for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          const dd = n.matches(".vp-dd") ? n : n.querySelector(".vp-dd");
          if (dd && !dd.querySelector(".dd--tpl")) window.__closedPaints++;
        }
      }).observe(document.getElementById("bar"), { childList: true, subtree: true });
    });
    await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="w"]').fill("800");
    await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.innerWidth === 800);
    assert.equal(await page.evaluate(() => window.__closedPaints), 0, "меню не закривалось між діями редагування");
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.__alive), 1, "iframe не перезавантажено");
    assert.equal(await rowText(page, "tablet"), "800 × 1024");
    assert.deepEqual(JSON.parse(await store(page, "dc-frames")).b.tablet, { w: 800 });
    await page.locator('#bar .tpl-row[data-tpl="mobile"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="name"]').fill("iPhone SE");
    await page.locator('#bar .tpl-ed [data-f="name"]').press("Enter");
    await page.locator('#bar .tpl-row[data-tpl="mobile"]').waitFor();
    assert.equal(await innerW(page), 800, "неактивний шаблон розміру кадру не міняє");
    await page.close();
  });

  await t.test("M4. скинути активний вбудований", async () => {
    const page = await open(browser, url);
    await pickTemplate(page, "tablet");
    await page.evaluate(() => { document.getElementById("frame").contentWindow.__alive = 1; });
    await openVpMenu(page);
    await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="w"]').fill("800");
    await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.innerWidth === 800);
    await page.locator('#bar .tpl-row[data-tpl="tablet"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-act="tplreset"]').click();
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.innerWidth === 768);
    assert.equal("tablet" in JSON.parse(await store(page, "dc-frames")).b, false);
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.__alive), 1);
    await page.close();
  });

  await t.test("M5. видалити власний: розмір лишається", async () => {
    const page = await open(browser, url);
    const id = await createTemplate(page, { name: "Тимчасовий", w: 600, h: 700 });
    await openVpMenu(page);
    await page.locator(`#bar .tpl-row[data-tpl="${id}"] [data-act="tpldel"]`).click();
    await page.locator(`#bar .tpl-row[data-tpl="${id}"]`).waitFor({ state: "detached" });
    assert.equal(JSON.parse(await store(page, "dc-frames")).own.length, 0);
    assert.equal(await innerW(page), 600);
    assert.equal(await activeTpl(page), "");
    await page.close();
  });

  await t.test("M6. Esc закриває лише редактор, другий Esc — меню", async () => {
    const page = await open(browser, url);
    await openVpMenu(page);
    await page.locator('#bar .tpl-row[data-tpl="mobile"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="name"]').fill("Інше");
    await page.locator('#bar .tpl-ed [data-f="name"]').press("Escape");
    await page.locator("#bar .tpl-ed").waitFor({ state: "detached" });
    await page.locator("#bar .dd--tpl").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.act), "tpledit");
    assert.equal(await page.locator('#bar .tpl-row[data-tpl="mobile"] .dd-t').innerText(), "Мобайл");
    await page.keyboard.press("Escape");
    await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
    await page.close();
  });

  await t.test("M7. без вкладених кнопок; підказки лише data-tip", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Власний", w: 500, h: 600 });
    await openVpMenu(page);
    assert.equal(await page.evaluate(() => document.querySelectorAll("#bar .dd--tpl button button").length), 0);
    const bad = await page.evaluate(() => [...document.querySelectorAll('#bar [data-act="tpledit"],#bar [data-act="tpldel"]')]
      .filter((b) => !b.dataset.tip || b.hasAttribute("title")).length);
    assert.equal(bad, 0);
    await page.close();
  });

  await t.test("M8. кнопка шаблонів видима й клікабельна на всіх ширинах", async () => {
    for (const width of [1024, 1100, 1180, 1300, 1440, 1920]) {
      const page = await open(browser, url, { width, height: 900 });
      /* Смуга перемальовується після завантаження (перший `paintBar`): чекаємо, поки кнопка стане видимою, а не міряємо мить. */
      await vpBtn(page).waitFor({ state: "visible" });
      await page.waitForTimeout(500);
      const box = await vpBtn(page).boundingBox();
      assert.ok(box && box.width > 0, `видима на ${width}`);
      await openVpMenu(page);
      await page.keyboard.press("Escape");
      await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
      assert.equal(await page.locator("#bar .view-more").count(), 0, `без «⋯» на ${width}`);
      await page.close();
    }
  });

  await t.test("M9. ⌘K: запис на кожен шаблон", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Вузький", w: 640, h: 900 });
    await page.keyboard.press("Control+k");
    await page.locator("#palq").fill("мобайл");
    const items = page.locator(".pal-it");
    assert.equal(await items.count(), 1);
    assert.match(await items.first().innerText(), /Шаблон: Мобайл · 375 × 812/);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.innerWidth === 375);
    assert.equal(await activeTpl(page), "mobile");
    assert.equal(await page.locator("#palq").count(), 0, "палітру закрито");
    await page.keyboard.press("Control+k");
    await page.locator("#palq").fill("Вузький");
    assert.match(await page.locator(".pal-it").first().innerText(), /Шаблон: Вузький · 640 × 900/);
    await page.keyboard.press("Escape");
    await page.close();
  });

  await t.test("M10. «Огляд»: той самий перелік, лише ширини, без редагування й підказок", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Вузький", w: 640, h: 900 });
    await createTemplate(page, { name: "Двійник", w: 375, h: 700 });
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await page.waitForFunction(() => !document.getElementById("canvas").hidden, null, { timeout: 15000 });
    await openVpMenu(page);
    const rows = await page.locator("#bar .dd--tpl .tpl-row").evaluateAll((els) => els.map((e) => [e.dataset.tpl, e.querySelector(".dd-sub").textContent]));
    assert.deepEqual(rows, [["desktop", "1280"], ["tablet", "768"], ["mobile", "375"], ["t1", "640"]]);
    for (const sel of ['[data-act="tpledit"]', '[data-act="tpldel"]', '[data-act="tplnew"]', ".tpl-ed", ".dd-note"]) {
      assert.equal(await page.locator(`#bar .dd--tpl ${sel}`).count(), 0, `немає ${sel}`);
    }
    await page.locator('#bar .dd--tpl [data-act="tpl"][data-val="t1"]').click();
    await page.waitForFunction(() => localStorage.getItem("dc-canvas-viewport") === "640");
    await page.waitForFunction(() => [...document.querySelectorAll("#world .cv-card")].every((c) => Math.round(parseFloat(c.style.width)) === 640));
    await page.close();
  });

  const cardWidths = (page) => page.evaluate(() => [...document.querySelectorAll("#world .cv-card")].map((c) => Math.round(parseFloat(c.style.width))));
  const toOverview = async (page) => {
    await page.locator('[data-act="mode"][data-val="overview"]').click();
    await page.waitForFunction(() => !document.getElementById("canvas").hidden, null, { timeout: 15000 });
  };

  await t.test("M11. збережена ширина полотна: власний шаблон переживає перезавантаження, випадкове число — ні", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Вузький", w: 640, h: 900 });
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "640"));
    await page.reload();
    await vpBtn(page).waitFor();
    await toOverview(page);
    assert.deepEqual([...new Set(await cardWidths(page))], [640]);
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "391"));
    await page.reload();
    await vpBtn(page).waitFor();
    await toOverview(page);
    assert.deepEqual([...new Set(await cardWidths(page))], [1280], "випадкова ширина не стає шириною полотна");
    await page.close();
  });

  await t.test("M12. правка ширини вбудованого, на якій стоїть «Огляд», веде «Огляд» за нею", async () => {
    const page = await open(browser, url);
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "375"));
    await page.reload();
    await vpBtn(page).waitFor();
    await openVpMenu(page);
    await page.locator('#bar .tpl-row[data-tpl="mobile"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="w"]').fill("400");
    await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
    await page.locator('#bar .tpl-row[data-tpl="mobile"]').waitFor();
    assert.equal(await store(page, "dc-canvas-viewport"), "400");
    await toOverview(page);
    assert.deepEqual([...new Set(await cardWidths(page))], [400]);
    await page.close();
  });

  await t.test("M13. «Огляд» не тікає, коли ширину тримає інший шаблон; видалення єдиного — повертає до 1280", async () => {
    const page = await open(browser, url);
    await createTemplate(page, { name: "Двійник", w: 768, h: 700 });
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "768"));
    await page.reload();
    await vpBtn(page).waitFor();
    await openVpMenu(page);
    await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpledit"]').click();
    await page.locator('#bar .tpl-ed [data-f="w"]').fill("900");
    await page.locator('#bar .tpl-ed [data-f="w"]').press("Enter");
    await page.locator('#bar .tpl-row[data-tpl="t1"]').waitFor();
    assert.equal(await store(page, "dc-canvas-viewport"), "768", "планшет ще тримає 768 — «Огляд» лишився");
    // t1 тепер 900: ставимо «Огляд» на 900 і видаляємо t1 — ширини 900 більше нема ні в кого
    await page.evaluate(() => localStorage.setItem("dc-canvas-viewport", "900"));
    await page.reload();
    await vpBtn(page).waitFor();
    await openVpMenu(page);
    await page.locator('#bar .tpl-row[data-tpl="t1"] [data-act="tpldel"]').click();
    await page.locator('#bar .tpl-row[data-tpl="t1"]').waitFor({ state: "detached" });
    assert.equal(await store(page, "dc-canvas-viewport"), "1280");
    await page.close();
  });
});
