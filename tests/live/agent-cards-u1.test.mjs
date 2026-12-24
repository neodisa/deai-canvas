/**
 * U1 «картки й чат» у справжньому браузері — те, що видно лише там:
 *   1 панель «Агент» тягнеться за лівий край у межах 280…560 і запамʼятовує ширину; клавіші й подвійний клік; сцена зсувається разом із нею;
 *     інша права панель ширину не міняє
 *   2 пошук забирає весь рядок шапки; × і Esc вертають значки, фокус — на кнопці пошуку
 *   3 вкладки на всю ширину; низ композера на 280 не вилазить за панель; кнопки місця — значки
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { boot, openInside, P } from "./_agent-kit.mjs";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";

const PORT_BASE = 31100;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const widths = (page) => page.evaluate(() => {
  const w = (s) => document.querySelector(s)?.getBoundingClientRect().width ?? 0;
  const stage = [...document.querySelectorAll(".cv-stage, .cv-canvas")].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
  return { panel: w("#agent-panel"), stageRight: Math.round(stage.right), view: innerWidth, handle: getComputedStyle(document.getElementById("agent-resize")).display };
});
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1, `${msg}: ${a} і ${b}`);
const fits = async (page, width) => {
  const g = await widths(page);
  near(g.panel, width, "ширина панелі");
  near(g.stageRight, g.view - width, "сцена кінчається там, де починається панель");
};

test("1: ширина панелі агента — клавіші, миша, межі, пам’ять, скидання; інші праві панелі лишаються на 308", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE, "handshake");
  await openInside(page);
  await fits(page, 308);
  const handle = page.locator("#agent-resize");
  await handle.focus();
  await handle.press("ArrowLeft"); await fits(page, 324);
  await handle.press("ArrowRight"); await handle.press("ArrowRight"); await handle.press("ArrowRight"); await fits(page, 280);
  const drag = async (dx) => {
    const b = await handle.boundingBox();
    await page.mouse.move(b.x + 4, b.y + 200); await page.mouse.down(); await page.mouse.move(b.x + 4 + dx, b.y + 200, { steps: 5 }); await page.mouse.up();
  };
  await drag(-600); await fits(page, 560);
  await drag(120); await fits(page, 440);
  assert.equal(await handle.getAttribute("aria-valuenow"), "440");
  await page.reload(); await waitBarReady(page, 15000); await openInside(page);
  await fits(page, 440);
  await page.locator(`${P} [data-ag="close"]`).click();
  assert.equal((await page.evaluate(() => getComputedStyle(document.getElementById("agent-resize")).display)), "none", "панель закрита — ручки нема");
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--insp-w").trim()), "308px", "без панелі агента — типова ширина");
  await openInside(page);
  await handle.dblclick(); await fits(page, 308);
  await handle.focus(); await handle.press("ArrowLeft"); await handle.press("Enter"); await fits(page, 308);
  assert.equal(await page.evaluate(() => localStorage.getItem("dc-agent-w")), null, "скинуте не зберігаємо");
  await handle.press("ArrowLeft");
  await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(300);
  await fits(page, 280);
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300);
  await fits(page, 324);
  assert.deepEqual(page.__errors, []);
});

test("2: пошук забирає весь рядок; × і Esc вертають значки, фокус — на кнопці пошуку; Tab веде на ×", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 100, "handshake");
  await openInside(page);
  const head = () => page.evaluate(() => {
    const top = document.querySelector("#agent-panel .ag-top");
    const shown = [...top.children].filter((e) => e.getClientRects().length);
    const s = top.querySelector(".ag-search")?.getBoundingClientRect();
    return { shown: shown.length, free: s ? Math.round(top.getBoundingClientRect().width - s.width) : null, focus: document.activeElement?.dataset?.ag ?? document.activeElement?.className };
  });
  const open = async () => { await page.locator(`${P} [data-ag="search"]`).click(); await page.waitForSelector(`${P} .ag-q`); };
  assert.ok((await head()).shown > 3);
  await open();
  let h = await head();
  assert.equal(h.shown, 1); assert.ok(h.free <= 12, `поле на весь рядок: лишилось ${h.free}`); assert.equal(h.focus, "ag-q");
  await page.keyboard.press("Escape");
  h = await head();
  assert.ok(h.shown > 3); assert.equal(h.focus, "search");
  await open();
  await page.locator(`${P} [data-ag="search-off"]`).click();
  h = await head();
  assert.ok(h.shown > 3); assert.equal(h.focus, "search");
  await open();
  await page.keyboard.press("Tab");
  assert.equal((await head()).focus, "search-off", "порожнє поле: Tab на × пошуку не закриває");
  await page.keyboard.press("Escape");
  assert.equal((await head()).focus, "search");
  assert.ok(await page.locator(P).isVisible(), "Esc закрив пошук, а не панель");
});

test("3: вкладки на всю ширину; на 280 низ композера й шапка не вилазять; «↑» тихе, поки поле порожнє", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 200, "handshake");
  await openInside(page);
  await page.waitForSelector(`${P} [data-agm-menu="mode"][data-agm-mode]`, { timeout: 15000 });
  await page.locator("#agent-resize").focus();
  for (const width of [280, 308]) {
    if (width === 280) { await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); }
    else await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const g = await page.evaluate(() => {
      const panel = document.getElementById("agent-panel"), p = panel.getBoundingClientRect();
      const bar = panel.querySelector(".agc-statusbar"), seg = bar.querySelector(".ds-seg"), cs = getComputedStyle(bar);
      const items = [...seg.querySelectorAll(".ds-seg__item")];
      const out = [...panel.querySelectorAll(".ds-composer__bar .ds-btn, .ag-top > *, .ds-seg__item")].filter((e) => e.getClientRects().length)
        .filter((e) => { const r = e.getBoundingClientRect(); return r.right > p.right + 0.5 || r.left < p.left - 0.5; }).map((e) => e.outerHTML.slice(0, 80));
      return { seg: seg.getBoundingClientRect().width, room: bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), out, clipped: items.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent) };
    });
    near(g.seg, g.room, `${width}: вкладки на всю ширину`);
    assert.deepEqual(g.out, [], `${width}: за краєм панелі`);
    assert.deepEqual(g.clipped, [], `${width}: обрізані вкладки`);
  }
  const send = page.locator(`${P} [data-agm-act="send"]`);
  assert.equal(await send.isDisabled(), true);
  assert.match(await send.getAttribute("class"), /ds-btn--ghost/);
  await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).fill("привіт");
  assert.equal(await send.isDisabled(), false);
  assert.match(await send.getAttribute("class"), /ds-btn--primary/);
  assert.equal(await page.locator(`${P} [data-agm-act="place"] .ds-btn__label`).count(), 0);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
