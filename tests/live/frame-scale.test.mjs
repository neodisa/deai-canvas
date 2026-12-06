
/**
 * Геометрія оболонки при масштабі кадру < 1 (frame templates, T6). Аудит і правило — див. план
 * `docs/superpowers/plans/2026-12-01-frame-templates.md`, розділ T6. Коротко:
 *   · код УСЕРЕДИНІ iframe (коментатор, інспектор, page-agent, «В Figma») міряє внутрішні CSS px, браузер сам
 *     переводить вказівник крізь transform — тут лише доводимо це живцем;
 *   · оболонка, що міряє `#frame` і несе довжину ВСЕРЕДИНУ (`__dcIslandInset`), мусить ділити на масштаб.
 * Стан масштабу задаємо тими самими CSS-змінними, що ставить `applyViewport` (через `frameGeometry`), тож тест не залежить
 * від проводки й лишається чинним після неї.
 *
 * Аудит споживачів геометрії (grep по app.js, serve.py, коментатору, інспектору; перевірено після острівця хвилі 4):
 *   · коментатор: підсвітка, пін, форма — усередині iframe, вказівник мапить браузер ................ не чіпає (тести A, B)
 *   · інспектор (.o-hov, виділення, лінійки) — усередині iframe .................................. не чіпає (тест C)
 *   · агентський пін G, мітки page-agent (win/doc iframe) ........................................ не чіпає (тест A)
 *   · «В Figma» (figma-capture у вікні iframe; документ лишається у W px) ....................... не чіпає (тест D)
 *   · /api/shoot, /api/shots (свій headless з --vp) ............................................... не чіпає
 *   · Флоу-бейджі, піни «Огляду», флоу-вигляд (#stage прихований) ................................. не чіпає
 *   · __dcIslandInset → bottomInset коментатора: px оболонки йдуть у px документа ................. ДЕФЕКТ, виправлено (тест B)
 *   · bottomInset полотна/флоу (islandInsetOver над canvasEl/flowRootEl): обидва в оболонці, без масштабу ... не чіпає
 *
 * Мапа «перевірка → запобіжник» (мутація — прибери охорону, подивись, чи червоніє):
 *   A (пін і підсвітка G)   — відображення вказівника крізь transform. Мутація: у gated-правилі `.cv-frame` прибрати `transform`
 *                             → образ не стиснуто (k = 1), охорона `k < 1` у A, B, C червоніє.
 *   B (форма над острівцем) — `__dcIslandInset`: `innerInset(...)`. Мутація: повернути `islandInsetOver(...)` без ділення → форма
 *                             заходить під острівець, червоно.
 *   C (підсвітка інспектора) — те саме відображення для оверлея інспектора.
 *   D (документ у W px)     — iframe не перераховує розкладку під масштаб (`contentWindow.innerWidth === W`).
 *   E (злітна смуга)        — padding-bottom сцени й діапазон прокрутки в режимі заповнення; низ кадру над острівцем.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 64500;
const VIEW = { width: 1400, height: 900 };

const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;font:16px system-ui}
#target{position:absolute;left:300px;top:120px;width:260px;height:90px;background:#cde}
/* Високий елемент: форма піна не вміщається ні під ним, ні над ним, тож ставиться нижньою межею впритул до підлоги над острівцем
   (composeTop у коментаторі) — саме так перевіряється відступ __dcIslandInset. Зліва, щоб острівець у режимі коментування його не накривав. */
#tall{position:fixed;left:2%;top:10px;bottom:20px;width:160px;background:#fdd}
</style></head><body><h1>${id}</h1><div id="target">target</div><div id="tall">tall</div></body></html>`;

async function open(browser, url) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForFunction(() => {
    const f = document.getElementById("frame");
    return f && f.contentDocument && f.contentDocument.getElementById("target") && f.contentWindow.CommentLayer?._inited;
  }, null, { timeout: 20000 });
  return page;
}

/** Ставить ті самі змінні, що `applyViewport`: геометрію дає справжній `frameGeometry`. */
async function emulate(page, w, h) {
  return page.evaluate(async ({ w, h }) => {
    const { frameGeometry } = await import("/app/viewport.js");
    const st = document.getElementById("stage");
    const g = frameGeometry({ w, h, stageW: st.clientWidth, stageH: st.clientHeight });
    const b = document.body;
    b.classList.add("dc-tpl");
    /* Підпис над кадром (його додасть applyViewport, T7): без нього заповнення не збирає висоту сцени. */
    if (!st.querySelector(".cv-flabel")) { const l = document.createElement("div"); l.className = "cv-flabel"; l.textContent = `${w} × ${h ?? ""}`; st.insertBefore(l, document.getElementById("frame")); }
    b.classList.toggle("vp-fixed", g.fixed);
    b.style.setProperty("--cv-vpw", g.width === null ? "100%" : `${g.width}px`);
    b.style.setProperty("--cv-vph", `${g.height}px`);
    b.style.setProperty("--cv-vps", String(g.scale));
    b.style.setProperty("--cv-vpl", g.left === null ? "auto" : `${g.left}px`);
    b.style.setProperty("--cv-vpmb", `${g.marginBottom}px`);
    return g;
  }, { w, h });
}

/** Внутрішній прямокутник елемента рамки → екранні координати оболонки (масштаб і початок кадру). */
const screenRect = (page, sel) => page.evaluate((s) => {
  const f = document.getElementById("frame");
  const fr = f.getBoundingClientRect();
  const k = fr.width / f.offsetWidth;
  const r = f.contentDocument.querySelector(s).getBoundingClientRect();
  return { x: fr.left + r.left * k, y: fr.top + r.top * k, w: r.width * k, h: r.height * k, k };
}, sel);
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

test("геометрія оболонки при масштабі < 1", async (t) => {
  const { dir } = taskFixture({ html: PAGE });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("A. пін під G: підсвітка й форма стають біля елемента, по якому клікнули на екрані", async () => {
    const page = await open(browser, url);
    const g = await emulate(page, 2000, null);
    assert.ok(g.scale < 1 && g.scale > 0.3, `масштаб ${g.scale}`);
    await page.keyboard.press("g");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode === true);
    const r0 = await screenRect(page, "#target");
    assert.ok(r0.k < 1, `образ кадру не стиснуто: k=${r0.k}`);   // без transform усе нижче тривіально «влучає»
    const c = center(r0);
    await page.mouse.move(c.x, c.y);
    await page.frameLocator("#frame").locator("#target.cl-hl").waitFor({ timeout: 5000 });   // підсвітка влучила саме в #target
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    // 0.42: приціл одноразовий — форма відкрилась, режиму нема; чернетка піна стоїть у точці кліку (центр #target) крізь масштаб
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode), false, "приціл знято після відкриття форми");
    await page.frameLocator("#frame").locator(".pin.draft").waitFor({ state: "attached" });
    const m = await page.evaluate(() => {
      const d = document.getElementById("frame").contentDocument;
      const tr = d.getElementById("target").getBoundingClientRect();
      const cr = d.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect();
      return { tl: tr.left, cl: cr.left };
    });
    assert.ok(Math.abs(m.cl - m.tl) <= 2, `форма не біля елемента: ліво ${m.cl} проти ${m.tl}`);
    await page.close();
  });

  await t.test("B. форма піна, що впирається в підлогу, не заходить під острівець", async () => {
    const page = await open(browser, url);
    await emulate(page, 2000, null);
    await page.keyboard.press("g");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode === true);
    const c = center(await screenRect(page, "#tall"));
    await page.mouse.move(c.x, c.y);
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    const m = await page.evaluate(() => {
      const f = document.getElementById("frame");
      const fr = f.getBoundingClientRect();
      const k = fr.width / f.offsetWidth;
      const cr = f.contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect();
      return { composeBottom: fr.top + cr.bottom * k, islandTop: document.querySelector("#hud .island").getBoundingClientRect().top, k };
    });
    assert.ok(m.k < 1);
    /* Справжній відступ дає ≈13 px зазору, а недільований — заходить на ≈2 px під острівець; поріг −4 лишає запас з обох боків. */
    assert.ok(m.composeBottom <= m.islandTop - 4, `форма під острівцем: низ ${m.composeBottom.toFixed(1)} проти верху острівця ${m.islandTop.toFixed(1)}`);
    await page.close();
  });

  await t.test("C. підсвітка інспектора лягає на елемент під вказівником", async () => {
    const page = await open(browser, url);
    await emulate(page, 2000, null);
    await page.waitForFunction(() => !!document.getElementById("frame").contentWindow.CanvasInspector);
    await page.click('#hud [data-act="inspector"]');
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CanvasInspector.on === true);
    const r = await screenRect(page, "#target");
    assert.ok(r.k < 1, `образ кадру не стиснуто: k=${r.k}`);
    const c = center(r);
    await page.mouse.move(c.x - 3, c.y - 3);
    await page.mouse.move(c.x, c.y);
    await page.waitForFunction(() => {
      const h = document.getElementById("frame").contentDocument.querySelector("[data-canvas-inspector]")?.shadowRoot?.querySelector(".o-hov");
      return !!h && !h.classList.contains("hidden");
    }, null, { timeout: 5000 });
    const o = await page.evaluate(() => {
      const f = document.getElementById("frame");
      const fr = f.getBoundingClientRect();
      const k = fr.width / f.offsetWidth;
      const h = f.contentDocument.querySelector("[data-canvas-inspector]").shadowRoot.querySelector(".o-hov").getBoundingClientRect();
      return { x: fr.left + h.left * k, y: fr.top + h.top * k, w: h.width * k, h: h.height * k };
    });
    for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(o[k] - r[k]) <= 3, `підсвітка ${k}: ${o[k].toFixed(1)} проти ${r[k].toFixed(1)}`);
    await page.close();
  });

  await t.test("D. документ усередині кадру лишається у W CSS px", async () => {
    const page = await open(browser, url);
    const g = await emulate(page, 2000, null);
    assert.ok(g.scale < 1);
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.innerWidth), 2000);
    await page.close();
  });

  await t.test("E. злітна смуга: діапазон прокрутки в заповненні = 100 px, внизу кадр над острівцем", async () => {
    const page = await open(browser, url);
    await emulate(page, 1000, null);          // заповнення по висоті, без стиснення
    const m = await page.evaluate(() => {
      const st = document.getElementById("stage");
      const cs = getComputedStyle(st);
      st.scrollTop = st.scrollHeight;
      const fr = document.getElementById("frame").getBoundingClientRect();
      return { pad: cs.paddingBottom, range: st.scrollHeight - st.clientHeight, frameBottom: fr.bottom, islandTop: document.querySelector("#hud .island").getBoundingClientRect().top };
    });
    assert.equal(m.pad, "100px", "36 + 40 + 2·12 за запасними значеннями токенів");
    assert.equal(m.range, 100, "прокрутка рівно на смугу");
    /* Якщо тут не виходить на кілька px, НЕ чіпайте 12/36/40: це число власника, а справжні висоти острівця дасть партія 2b. Зупиніться й повідомте. */
    assert.ok(m.frameBottom <= m.islandTop - 40, `низ кадру ${m.frameBottom} має бути вище острівця ${m.islandTop} мінус рядок чипів (40)`);
    await page.close();
  });
});
