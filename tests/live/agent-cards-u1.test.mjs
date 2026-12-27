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
  await page.locator(`${P} .ag-search > .ico`).click();
  assert.equal((await head()).focus, "ag-q", "натиск по лупі не закриває порожній пошук");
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
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).getAttribute("placeholder"), "Напишіть агенту");
  assert.match(await send.getAttribute("class"), /ds-btn--ghost/);
  await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).fill("привіт");
  assert.equal(await send.isDisabled(), false);
  assert.match(await send.getAttribute("class"), /ds-btn--primary/);
  assert.equal(await page.locator(`${P} [data-agm-act="place"] .ds-btn__label`).count(), 0);
  assert.deepEqual(page.__errors, []);
});

const boxes = (page) => page.evaluate(() => {
  const r = (el) => el.getBoundingClientRect();
  const panel = document.getElementById("agent-panel");
  const btns = (sel) => [...panel.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => { const b = r(e); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; });
  const p = r(panel), isl = r(document.querySelector(".island"));
  return { left: btns('.ds-composer__l > .ds-btn'), right: btns('.ds-composer__r > .ds-btn'), panel: { l: p.left, r: p.right }, island: { l: isl.left, r: isl.right }, view: innerWidth };
});
const overlap = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

test("4: на 280 під час ходу з обома відкладеними значеннями смуга — один ряд; довший підпис обрізається й не налазить", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 300, "long");
  await openInside(page);
  await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).fill("почни");
  await page.locator(`${P} [data-agm-act="send"]`).click();
  await page.waitForSelector(`${P} [data-agm-act="cancel"]`, { timeout: 20000 });
  for (const [menu, value] of [["mode", "auto"], ["model", "opus[1m]"]]) {
    await page.locator(`${P} [data-agm-menu="${menu}"]`).click();
    await page.locator(`#agc-menu-${menu} [data-value="${value}"]`).click();
    await page.waitForFunction((m) => document.querySelector(`#agent-panel [data-agm-menu="${m}"]`)?.dataset.tip?.includes("·"), menu);
  }
  await page.locator("#agent-resize").focus();
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  const clear = (g) => {
    for (const a of g.left) for (const b of g.right) assert.ok(!overlap(a, b), `налазять: ${JSON.stringify([a, b])}`);
    for (const a of [...g.left, ...g.right]) assert.ok(a.l >= g.panel.l - 0.5 && a.r <= g.panel.r + 0.5, `за краєм панелі: ${JSON.stringify(a)}`);
  };
  const lines = (g) => new Set(g.left.map((x) => Math.round(x.t))).size;
  const g = await boxes(page);
  assert.ok(g.left.length >= 3 && g.right.length >= 2, JSON.stringify(g));
  assert.equal(lines(g), 1, `один ряд: ${JSON.stringify(g)}`);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#agent-panel .ds-composer__bar .ds-btn__label")].filter((e) => e.scrollWidth > e.clientWidth).length), 0, "жоден підпис не обрізаний");
  clear(g);
  await page.evaluate(() => { document.querySelector('#agent-panel [data-agm-menu="model"] .ds-btn__label').textContent = "Дуже довга назва моделі, якої ще нема, і вона довша за всю панель агента"; });
  const long = await boxes(page);
  assert.equal(lines(long), 1, `довший підпис обрізається в тому ж ряду: ${JSON.stringify(long)}`);
  clear(long);
});

const hitsOwn = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s), b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); }, sel);

test("5: 1024, ліву панель згорнуто, панель агента на максимумі: «↑» і острівець клікаються; без тісноти острівець по центру", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 400, "handshake");
  await openInside(page);
  const centre = (g) => (g.island.l + g.island.r) / 2 - g.view / 2;
  assert.ok(Math.abs(centre(await boxes(page))) < 1, "1440 і 308: по центру вікна");
  await page.evaluate(() => localStorage.setItem("dc-panel-collapsed", "1"));
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.reload(); await waitBarReady(page, 15000); await openInside(page);
  const h = await page.locator("#agent-resize").boundingBox();
  await page.mouse.move(h.x + 4, h.y + 200); await page.mouse.down(); await page.mouse.move(20, h.y + 200, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const g = await boxes(page);
  assert.ok(g.panel.r - g.panel.l > 500, `панель на максимумі: ${g.panel.r - g.panel.l}`);
  assert.ok(g.island.r <= g.panel.l - 15, `острівець лівіше панелі з проміжком: ${g.island.r} і ${g.panel.l}`);
  await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).fill("привіт");
  const send = `${P} [data-agm-act="send"]`, pill = '#hud [data-island="agent"][data-act="agent"]';
  assert.ok(await hitsOwn(page, send), "«↑» нічим не накрита");
  assert.ok(await hitsOwn(page, pill), "пілюля острівця нічим не накрита");
  const b = await page.locator(send).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="composer"] .ds-reply__ta').value === "");
  const i = await page.locator(pill).boundingBox();
  await page.mouse.click(i.x + i.width / 2, i.y + i.height / 2);
  await page.waitForSelector(P, { state: "hidden" });
});

test("6: композер над острівцем відступає від правої панелі так само", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 500, "handshake", ["t1"], {}, { place: "island" });
  await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  await page.waitForSelector("#hud .ds-island__top .ds-reply__ta", { timeout: 20000 });
  await page.setViewportSize({ width: 800, height: 800 });
  await page.evaluate(() => document.body.classList.add("with-cmt"));   // права панель 308: геометрію визначає лише клас
  await page.waitForTimeout(400);
  const box = () => page.evaluate(() => { const r = document.querySelector("#hud .island").getBoundingClientRect(); return { l: r.left, r: r.right, view: innerWidth }; });
  const tight = await box();
  assert.ok(Math.abs(tight.r - (tight.view - 308 - 16)) <= 1, `рівно стільки, скільки треба: ${JSON.stringify(tight)}`);
  await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(400);
  const wide = await box();
  assert.ok(Math.abs((wide.l + wide.r) / 2 - wide.view / 2) < 1, `без тісноти — по центру: ${JSON.stringify(wide)}`);
});

guardRealDeai();

const bar = (page) => page.evaluate(() => {
  const panel = document.getElementById("agent-panel");
  const btns = [...panel.querySelectorAll(".ds-composer__bar .ds-btn")].filter((e) => e.getClientRects().length);
  const mode = panel.querySelector('[data-agm-menu="mode"]'), label = mode.querySelector(".ds-btn__label");
  return {
    rows: new Set(btns.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); })).size,
    count: btns.length, barW: panel.querySelector(".ds-composer__bar").getBoundingClientRect().width, gaps: [".ds-composer__bar", ".ds-composer__l", ".ds-composer__r"].map((q) => getComputedStyle(panel.querySelector(q)).columnGap),
    w: btns.map((e) => [e.dataset.agmMenu || e.dataset.agmAct || "?", Math.round(e.getBoundingClientRect().width * 10) / 10]), ring: !!panel.querySelector(".ds-composer__bar .agc-ring"), stop: !!panel.querySelector('[data-agm-act="cancel"]'),
    modeWord: label.getClientRects().length > 0, name: mode.getAttribute("aria-label"), tip: mode.dataset.tip,
    cut: [...panel.querySelectorAll(".ds-composer__bar .ds-btn__label")].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth).length,
  };
});
const choose = async (page, menu, value) => {
  await page.locator(`${P} [data-agm-menu="${menu}"]`).click();
  await page.locator(`#agc-menu-${menu} [data-value="${value}"]`).click();
  await page.waitForTimeout(250);
};

test("7: на 280 під час ходу низ композера з кільцем — один ряд: режим лишає значок, назва — у підказці й для читача екрана", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 600, "long_second");
  await openInside(page);
  const ta = page.locator(`${P} [data-agm="composer"] .ds-reply__ta`), send = page.locator(`${P} [data-agm-act="send"]`);
  await ta.fill("раз"); await send.click();
  await page.waitForSelector(`${P} .ds-composer__bar .agc-ring`, { timeout: 20000 });
  await page.locator("#agent-resize").focus();
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  assert.equal((await bar(page)).modeWord, false, "вузько режим — значок і без ходу");
  await ta.fill("два"); await send.click();
  await page.waitForSelector(`${P} [data-agm-act="cancel"]`, { timeout: 20000 });
  for (const [mode, word] of [["acceptEdits", "Правки"], ["manual", "Питати"], ["plan", "План"], ["auto", "Авто"]]) {
    await choose(page, "mode", mode);
    for (const model of ["opus[1m]", "default"]) {
      await choose(page, "model", model);
      const g = await bar(page);
      assert.ok(g.ring && g.stop, JSON.stringify(g));
      t.diagnostic(`${mode}/${model}: ряд ${g.barW}, кнопки ${g.w.map(([, w]) => w).join("+")}, проміжки ${g.gaps.join("/")}`);
      /* Ряд один; «· 1M» — найдовша назва: у найтіснішому стані (кільце й «Зупинити») її обрізає трикрапка, а ціла — в підказці. */
      assert.deepEqual([g.rows, g.modeWord], [1, false], `${mode}/${model}: ${JSON.stringify(g)}`);
      if (model === "default") assert.equal(g.cut, 0, `звичайна назва ціла: ${JSON.stringify(g)}`);
      else assert.match(await page.locator(`${P} [data-agm-menu="model"]`).getAttribute("data-tip"), /Opus 5\.6 · 1M/);
      assert.ok(g.name.startsWith(`Режим: ${word}`), g.name);
      assert.ok(g.tip.startsWith(word), g.tip);
    }
  }
  await page.keyboard.press("Escape");
  await page.locator("#agent-resize").focus();
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(400);
  const wide = await bar(page);
  assert.deepEqual([wide.rows, wide.modeWord, wide.stop], [1, true, true], `широка панель: ${JSON.stringify(wide)}`);
});
