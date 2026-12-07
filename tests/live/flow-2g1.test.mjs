/**
 * Живий тест етапу Г1 (flow-2g, Т-Г1.11): P1…P21 проти справжнього сервера й Chromium (`_flow-fixture.mjs`).
 * Стани ловлять справжні гачки (`__dcFlowUndo`, `aria-pressed`, `data-more`, лічильник правок журналу), а не знімки пікселів.
 * Номери тестів — як у плані: 1 P1 · 2 P2 · 3 P3 · 4 P4 · 5 P6 · 6 P7 · 7 P8 · 8 P9 · 9 P14/P19 · 10 P18 · 11 P20/P21.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { until } from "./_team-env.mjs";
import {
  clickAt, elementPoint, openFlowSolo, openFlowWithTeam, openFlowMode, page0, readJson, setupFlowFixture, settleFlow, teardownFlowFixture,
} from "./_flow-fixture.mjs";

const NODE = (id, o = {}) => ({ id, ...o });
/** `s → a → d → (Так: t | Ні: h=підфлоу g) → e`; шлях `s a d h e`; `t` — бічна гілка. Підфлоу `g` без підпису вузла: рядок шарів бере назву дочірнього флоу. */
const decisionFlow = (lang = "uk") => {
  const uk = lang === "uk";
  return { version: 3, flows: [
    { id: "f", title: uk ? "Новини" : "News", nodes: [
      NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "poshuk", label: uk ? "Стан" : "State" }] }),
      NODE("d", { kind: "decision", label: uk ? "Є запит?" : "Query?", pos: { col: 2, row: 0 } }), NODE("t", { page: "poshuk", pos: { col: 3, row: 0 } }),
      NODE("h", { kind: "sub", flow: "g", pos: { col: 3, row: 1 } }), NODE("e", { kind: "end", pos: { col: 4, row: 1 } })],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "t", kind: "branch", label: uk ? "Так" : "Yes" },
      { from: "d", to: "h", kind: "branch", label: uk ? "Ні" : "No" }, { from: "h", to: "e" }], path: ["s", "a", "d", "h", "e"] },
    { id: "g", title: uk ? "Вкладений" : "Nested", parent: "f", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
      edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };
};
const FLOW = decisionFlow();
const FLOW_EN = decisionFlow("en");

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const ICON = '#bar button[data-dd="export"]';
const ITEM = (k) => `#bar [data-act="export"][data-val="${k}"]`;
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';
/* 0.42: капсула агента — пігулка `AIM` (`askagent`: приціл на один коментар) і ПОРУЧ окрема кнопка-лічильник `PILL` (`agent`: панель «Агент»). Старі клики по `PILL` — відкриття/закриття панелі. */
const PILL = '#hud [data-island="count"][data-act="agent"]';
const AIM = '#hud [data-act="askagent"]';
const WALK = ".fv-walk:not([hidden])";
const WALKBTN = "#flow-head #walkbtn";
const CYR = /[Ѐ-ӿ]/;

test.before(async () => { await setupFlowFixture({ portBase: 60300 }); });
test.after(async () => { await teardownFlowFixture(); });

const flowEdit = (page) => page.evaluate(() => window.__dcFlowUndo());
const startWalk = async (page) => { await page.locator(WALKBTN).click(); await page.waitForSelector(WALK); };
const walkGone = (page) => page.waitForFunction(() => !document.querySelector(".fv-walk") && !document.querySelector("#flow-root .fv-lock-walk"));
const centreX = (page, sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; });
const select = (page, s) => page.evaluate((x) => window.__dcFvSelect(x), s);
const actsOf = async (page, s) => { await select(page, s); await page.waitForSelector(".fv-act"); return page.locator(".fv-act > [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act)); };
/** Вільна точка полотна «Флоу»: під нею лише тло (не вузол, не ребро, не власна поверхня, не ліва панель). */
const freePoint = (page) => page.evaluate(() => {
  const root = document.querySelector("#flow-root").getBoundingClientRect();
  for (let y = root.bottom - 160; y > root.top + 80; y -= 24) for (let x = root.right - 240; x > root.left + 40; x -= 24) {
    const e = document.elementFromPoint(x, y);
    if (e && e.closest("#flow-root") && !e.closest(".fv-node, .fv-mini, .fv-zoom, .fv-legend, .fv-show-btn, .fv-act, .fv-walk, svg path, [data-comment-layer]")) return { x, y };
  }
  return null;
});
/** Вузол, центр якого не прикрито чужим шаром (ліва панель лежить поверх полотна). */
const freeNode = (page) => page.evaluate(() => {
  for (const n of document.querySelectorAll("#flow-root .fv-node")) {
    const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 40));
    if (e && n.contains(e)) return n.dataset.node;
  }
  return null;
});
async function reflow(page) {
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
}

test("1 (P1): острівець без ↶↷; ⌘Z/⇧⌘Z; ПКМ на полотні — меню «Скасувати/Повторити» (disabled, але присутні); над .fv-act меню нема", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  assert.equal(await page.locator('#isl-tools [data-act="undo"], #isl-tools [data-act="redo"]').count(), 0, "кнопок ↶↷ в острівці нема");
  assert.deepEqual(await flowEdit(page), { canUndo: false, canRedo: false });
  const at = await freePoint(page);
  assert.ok(at, "є вільна точка полотна");
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx.fg-flow");
  assert.equal(await page.locator('#cv-ctx.fg-flow [role="menuitem"]').count(), 2);
  assert.deepEqual(await page.locator("#cv-ctx.fg-flow [role=menuitem]").evaluateAll((els) => els.map((e) => e.disabled)), [true, true], "стеки порожні: обидва disabled, але присутні");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  // правка: перейменування флоу → стек скасування
  await page.evaluate(() => window.__dcFvIntent({ op: "rename-flow", flow: "f", title: "Нова" }));
  await page.waitForFunction(() => window.__dcFlowUndo().canUndo === true);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx.fg-flow");
  assert.deepEqual(await page.locator("#cv-ctx.fg-flow [role=menuitem]").evaluateAll((els) => els.map((e) => e.disabled)), [false, true], "є що скасовувати, повторювати нічого");
  await page.locator('#cv-ctx [data-ctx="undo"]').click();                 // клік по увімкненому «Скасувати» виконує скасування
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return !u.canUndo && u.canRedo; });
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await page.waitForFunction(() => window.__dcFlowUndo().canUndo === true);
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return !u.canUndo && u.canRedo; });
  // Esc закриває меню
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx");
  await page.keyboard.press("Escape");                                     // одразу, без очікування: keydown вішається синхронно
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  // Esc меню не доходить до полотна: виділення лишається
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector(".fv-act");
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx");
  await page.evaluate(() => document.activeElement?.blur());               // фокус із пункту прибрано: клавіші полотна інакше не вважали б це полем вводу
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  assert.equal(await page.locator('.fv-node.sel[data-node="a"]').count(), 1, "Esc закрив меню, але виділення вузла лишилось");
  // клік поза меню закриває його
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx");
  await page.waitForTimeout(50);
  await page.mouse.click(at.x - 300, at.y);
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  // друге ПКМ замінює меню: у DOM рівно одне
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx");
  await page.mouse.click(at.x - 300, at.y, { button: "right" });
  await page.waitForTimeout(100);
  assert.equal(await page.locator("#cv-ctx").count(), 1, "рівно одне меню після другого ПКМ");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  // клавіатура: фокус на першому увімкненому пункті, ↑/↓ ходять по увімкнених, Enter виконує сфокусований
  await page.evaluate(() => window.__dcFvIntent({ op: "rename-flow", flow: "f", title: "Одна" }));
  await page.evaluate(() => window.__dcFvIntent({ op: "rename-flow", flow: "f", title: "Двічі" }));
  await page.waitForFunction(() => window.__dcFlowUndo().canUndo === true);
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return u.canUndo && u.canRedo; });
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.waitForSelector("#cv-ctx");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.ctx), "undo", "фокус — на першому увімкненому пункті");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.ctx), "redo", "↓ — наступний увімкнений");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.ctx), "undo", "↓ з останнього — по колу");
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.ctx), "redo", "↑ — назад");
  await page.keyboard.press("Enter");                                      // Enter виконує сфокусований «Повторити»
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return u.canUndo && !u.canRedo; });
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  // над панеллю дій меню не відкривається
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector(".fv-act");
  const pb = await page.locator(".fv-act").boundingBox();
  await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2, { button: "right" });
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#cv-ctx").count(), 0, "над .fv-act меню не відкривається");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2 (P2): острівець по центру ВІКНА в «Флоу» (з правою панеллю теж); центр панельки проходу = центр острівця у трьох станах", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const win = () => page.evaluate(() => document.documentElement.clientWidth / 2);
  const island = () => centreX(page, "#hud .island, #hud #island, .island");
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 2, `${what}: ${a} vs ${b}`);
  near(await island(), await win(), "острівець без правої панелі");
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  near(await island(), await win(), "острівець із «Коментарями»");
  await page.click(PILL);
  await page.waitForSelector("#agent-panel:not([hidden])");
  near(await island(), await win(), "острівець з «Агентом»");
  await page.click(PILL);                                                  // закрити «Агент»
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.hidden !== false);
  // прохід: без правої панелі
  await startWalk(page);
  near(await centreX(page, ".fv-walk"), await island(), "прохід без правої панелі");
  // під замком проходу власне меню полотна не відкривається
  const lockedAt = await freePoint(page);
  assert.ok(lockedAt, "є вільна точка полотна");
  await page.mouse.click(lockedAt.x, lockedAt.y, { button: "right" });
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#cv-ctx").count(), 0, "під проходом ПКМ меню не відкриває");
  // «Коментарі» й прохід взаємовиключні (DВ5): відкриття панелі зупиняє прохід — тож третій стан перевіряємо лише на острівці
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await walkGone(page);
  near(await island(), await win(), "острівець після відкриття «Коментарів» поверх проходу");
  await page.click(BTN_COMMENTS);
  await page.waitForFunction(() => document.querySelector("#cmt-panel")?.hidden !== false);
  // «Агент» відкритий, потім стартує прохід: панель стискає #flow-root, а центр панельки лишається на острівці
  await page.click(PILL);
  await page.waitForSelector("#agent-panel:not([hidden])");
  await startWalk(page);
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => { const e = document.querySelector("#agent-panel"); return !!e && !e.hidden; }), true, "«Агент» лишився відкритим під проходом");
  near(await centreX(page, ".fv-walk"), await island(), "прохід з «Агентом»");
  near(await island(), await win(), "острівець у проході з «Агентом»");
  // вузьке вікно: «Агент» + ліва панель стискають #flow-root вужче за панельку — вона має лишитись цілою всередині кореня
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.setViewportSize({ width: 900, height: 900 });
  await settleFlow(page);
  await startWalk(page);
  const inside = () => page.evaluate(() => {
    const w = document.querySelector(".fv-walk").getBoundingClientRect(), r = document.querySelector("#flow-root").getBoundingClientRect();
    return { l: w.left - r.left, r: r.right - w.right, rootW: r.width, barW: w.width };
  });
  const box = await inside();
  assert.ok(box.l >= -0.5 && box.r >= -0.5, `панелька цілком у #flow-root (ліворуч ${box.l}, праворуч ${box.r}, корінь ${box.rootW}, панелька ${box.barW})`);
  assert.ok(box.rootW < 560 + 28 || box.l >= 0, "сценарій і справді вузький або запас є");
  await page.locator('.fv-walk [data-act="close"]').click();             // ✕ не обрізано й клікабельний
  await walkGone(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3 (P3): панелька проходу — один aria-live, смуга прогресу, чипи (перший main), гілка з тегом і brc, «Кінець шляху»; EN без кирилиці", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await startWalk(page);
  assert.equal(await page.locator(`${WALK}[role=toolbar]`).count(), 1);
  assert.equal(await page.locator('.fv-walk [aria-live="polite"]').count(), 1, "рівно один aria-live");
  assert.match(await page.locator('.fv-walk [aria-live="polite"]').textContent(), /Крок 1 з 5.*/);
  assert.ok(await page.locator(".fv-walk i.fv-walk-seg.c").count() === 1, "поточний сегмент");
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");      // → рішення d
  assert.match(await page.locator('.fv-walk [aria-live="polite"]').textContent(), /Крок 3 з 5/);
  assert.ok(await page.locator(".fv-walk i.fv-walk-seg.v").count() >= 2, "пройдені сегменти");
  const chips = await page.locator(".fv-walk [data-pick]").evaluateAll((els) => els.map((e) => e.classList.contains("main")));
  assert.equal(chips.length, 2, "чипи гілок на рішенні");
  assert.equal(chips[0], true, "перший чип — основна гілка");
  const other = await page.locator(".fv-walk [data-pick]:not(.main)").getAttribute("data-pick");
  await page.locator(`.fv-walk [data-pick="${other}"]`).click();
  await page.waitForFunction(() => { const t = document.querySelector(".fv-walk-tag"); return !!t && !t.hidden && t.textContent.trim() !== ""; });
  assert.equal(await page.locator(".fv-walk i.fv-walk-seg.brc").count(), 1, "сегмент гілки");
  await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < 8 && !(await page.locator(".fv-walk-done").count()); i++) await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(".fv-walk-done").count(), 1, "на останньому кроці — «Кінець шляху»");
  await page.keyboard.press("Escape");
  await walkGone(page);
  // EN
  const en = await openFlowMode(page0({ flow: FLOW_EN }));
  await en.evaluate(() => { localStorage.setItem("dc-lang", "en"); });
  await reflow(en);
  await startWalk(en);
  await en.keyboard.press("ArrowRight");
  /* Назви сторінок фікстури («Головна», «Пошук») — ВМІСТ задачі з її знімків, а не підписи інтерфейсу: їх не рахуємо. */
  const text = (await en.locator(".fv-walk").evaluate((el) => [el.textContent, ...[el, ...el.querySelectorAll("*")].flatMap((x) => ["aria-label", "title"].map((a) => x.getAttribute(a) ?? ""))].join(" "))).replace(/Головна|Пошук/g, "");
  assert.ok(!CYR.test(text), `EN: кирилиця в панельці проходу: ${text}`);
  assert.match(text, /Step \d+ of \d+/);
  await en.keyboard.press("Escape");
  await walkGone(en);
  assert.deepEqual(page.__errors, []);
  assert.deepEqual(en.__errors, []);
  await en.evaluate(() => { localStorage.removeItem("dc-lang"); });
  await page.close();
  await en.close();
});

test("4 (P4, 0.42): пігулка «Агент» озброює одноразовий приціл (aria-pressed, жодної панелі); лічильник поруч — окрема кнопка панелі; «+» нема; повторний клік і Esc знімають; у формі піна адресат «Агент» за замовчуванням, Tab і чип міняють, кнопка «Надіслати»", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  assert.equal(await page.locator('#hud [data-act="askagent"]').count(), 1, "рівно один askagent — пігулка");
  assert.equal(await page.locator(`${AIM}.ds-island__pill`).count(), 1, "askagent — сама пігулка «Агент»");
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» нема (0.42)");
  assert.equal(await page.locator(`${AIM} [data-island="count"], ${AIM} .ds-island__count`).count(), 0, "лічильник — не всередині пігулки");
  assert.equal(await page.locator(PILL).count(), 1, "лічильник — окрема кнопка панелі «Агент»");
  assert.match((await page.locator(PILL).innerText()).trim(), /^\d+$/, "лічильник завжди показує число («0», коли нічого)");
  assert.equal(await page.locator("#isl-tools button button").count(), 0, "кнопка в кнопці не вкладена");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  const hidden = (sel) => page.locator(sel).evaluate((e) => e.hidden);
  // пігулка → приціл, жодної панелі
  await page.locator(AIM).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "true", "приціл озброєно");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false", "лічильник від прицілу не натискається");
  assert.equal(await hidden("#agent-panel"), true, "пігулка «Агент» панель не відкриває");
  assert.equal(await hidden("#cmt-panel"), true);
  assert.equal(await page.locator('#agent-panel [data-ag="add"]').count(), 0, "у шапці «Агента» «+» нема");
  // повторний клік знімає
  await page.locator(AIM).click();
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", AIM);
  // Esc знімає
  await page.locator(AIM).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", AIM);
  // лічильник — панель «Агент» (aria-pressed = панель), приціл не чіпає
  await page.locator(PILL).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true", "панель відкрита");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "лічильник приціл не вмикає");
  await page.locator(PILL).click();
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.hidden !== false);
  // пін: приціл → клік по кадру → форма; приціл витрачено
  await page.locator(AIM).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.waitForTimeout(450);
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  const SUB = (e) => e.tag === "button" && /підписатися/i.test(e.text);
  await clickAt(page, await elementPoint(page, "a", SUB));
  await page.waitForSelector("[data-comment-layer] .compose textarea");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "форму відкрито — приціл витрачено (одноразовий)");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  const chip = (aud) => page.locator(`[data-comment-layer] .compose .caud-b[data-pick="${aud}"]`);
  assert.equal(await chip("local").getAttribute("aria-pressed"), "true", "адресат за замовчуванням — «Агент»");
  assert.equal((await chip("local").innerText()).trim(), "Агент");
  assert.equal((await chip("project").innerText()).trim(), "Коментарі");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна з маркою агента");
  assert.equal(await page.locator("[data-comment-layer] .compose textarea").getAttribute("placeholder"), "Що змінити?");
  assert.equal((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Надіслати агенту", "кнопка каже адресата (0.42 доводка)");
  // Tab у полі — «Коментарі»: плейсхолдер і чернетка слідують; Shift+Tab — назад
  await page.locator("[data-comment-layer] .compose textarea").focus();
  await page.keyboard.press("Tab");
  assert.equal(await chip("project").getAttribute("aria-pressed"), "true", "Tab → «Коментарі»");
  assert.equal(await page.locator("[data-comment-layer] .compose textarea").getAttribute("placeholder"), "Коментар");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1);
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка команди — без марки агента");
  assert.equal((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Коментувати", "кнопка слідує за адресатом (0.42 доводка)");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await chip("local").getAttribute("aria-pressed"), "true", "Shift+Tab → «Агент»");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-comment-layer] .compose"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 0, "Esc: чернетка зникла разом із формою");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtnew"]').count(), 0, "у шапці «Коментарів» «+» нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
  const solo = await openFlowSolo(FLOW);
  await settleFlow(solo);
  assert.equal(await solo.locator('[data-act="cmtnew"]').count(), 0);
  assert.equal(await solo.locator(BTN_COMMENTS).count(), 0, "без команди нема й самих «Коментарів»");
  assert.equal(await solo.locator(AIM).count(), 1, "пігулка «Агент» лишається");
  assert.deepEqual(solo.__errors, []);
  await solo.close();
});

test("5 (P6): експорт у правій зоні #bar .zone-3, відкриває меню; у .zone-2x його нема; пункту «В Figma» у «Флоу» нема", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const order = await page.evaluate(() => [...document.querySelectorAll("#bar .zone-3 > *")].map((e) => (e.querySelector('[data-dd="export"]') ? "export" : e.dataset.act ?? e.className)));
  assert.ok(order.includes("export"), `експорт у правій зоні: ${order}`);
  assert.ok(!order.includes("figma"), `«В Figma» у смузі «Флоу» нема: ${order}`);
  assert.equal(await page.locator('#bar .zone-2x [data-dd="export"]').count(), 0, "у .zone-2x експорту нема");
  await page.locator(ICON).click();
  assert.equal(await page.locator(ITEM("md")).count(), 1, "меню експорту відкрилось");
  await page.keyboard.press("Escape");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6 (P7): порт 24×24, хрест 10 px, центр порту — ціле; кінець ребра 16×16", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const free = await freeNode(page);
  await page.locator(`.fv-node[data-node="${free}"]`).hover();
  await page.waitForSelector(".fv-port");
  const r = await page.locator(".fv-port").first().evaluate((p) => {
    const b = p.getBoundingClientRect(), b4 = getComputedStyle(p, "::before"), af = getComputedStyle(p, "::after");
    return { w: p.offsetWidth, h: p.offsetHeight, bw: b.width, bh: b.height, before: b4.width, after: af.height, left: parseFloat(p.style.left), top: parseFloat(p.style.top) };
  });
  assert.deepEqual([r.w, r.h], [24, 24]);
  assert.deepEqual([r.bw, r.bh], [24, 24]);
  assert.equal(r.before, "10px");
  assert.equal(r.after, "10px");
  assert.ok(Number.isInteger(r.left) && Number.isInteger(r.top), `центр порту ціле: ${r.left},${r.top}`);
  await select(page, { type: "edge", id: 1 });
  await page.waitForSelector(".fv-ports .fv-end");
  const ends = await page.locator(".fv-ports .fv-end").evaluateAll((els) => els.map((e) => [e.offsetWidth, e.offsetHeight]));
  assert.ok(ends.length >= 1 && ends.every(([w, h]) => w === 16 && h === 16), `кінець ребра 16×16: ${JSON.stringify(ends)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7 (P8): крихти вкладеного флоу — кнопка без рамки/тла, шеврон-розділювач, поточний жирний", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await page.goto(`${new URL(page.url()).origin}/app/#it=it1&m=f&fl=g`);
  await page.reload();
  await page.waitForSelector("#flow-head .fv-crumbs .ft-crumb");
  const c = await page.locator("#flow-head .fv-crumbs .ft-crumb").first().evaluate((e) => { const s = getComputedStyle(e); return { bt: s.borderTopWidth, bg: s.backgroundColor }; });
  assert.equal(c.bt, "0px");
  assert.match(c.bg, /^rgba\(0, 0, 0, 0\)|transparent$/);
  assert.ok(await page.locator("#flow-head .fv-crumbs .ft-sep svg").count() >= 1, "між крихтами — svg-шеврон");
  assert.ok(!/\//.test(await page.locator("#flow-head .fv-crumbs").innerText()), "«/» у крихтах нема");
  assert.ok(Number(await page.locator("#flow-head .fv-crumbs b").evaluate((e) => getComputedStyle(e).fontWeight)) >= 600, "поточний — жирний");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8 (P9): мінікарта 0.7 у спокої (UI-17: було 0.5, зроблено виразнішою), 1 на hover; на перетягу клас drag", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.waitForSelector(".fv-mini:not(.off)");
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".fv-mini")).opacity === "0.7");
  const box = await page.locator(".fv-mini").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".fv-mini")).opacity === "1");
  await page.mouse.down();
  assert.equal(await page.locator(".fv-mini.drag").count(), 1, "під час перетягу — клас drag");
  await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2 + 4, { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector(".fv-mini.drag"));
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9 (P14/P19): набори кнопок ребра й вузла, «Ще» (групи, один виклик дії, Esc), без «Ще» у рішення/старту/фініша", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  assert.deepEqual(await actsOf(page, { type: "edge", id: 1 }), ["label", "go", "when", "back", "more", "remove"]);
  assert.equal(await page.locator('.fv-act [data-act="when"]').getAttribute("aria-label"), "Подія");
  const writes = [];                                                       // розкладка (форма лінії) пише лише flow.json, без журналу: «один раз» = один запис
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/flow-(save|edits|restore)/.test(r.url())) writes.push(r.url()); });
  await page.locator('.fv-act [data-act="more"]').click();
  const heads = await page.locator(".fv-act-menu--more .fv-menu-h").allTextContents();
  assert.deepEqual(heads, ["Форма лінії", "Агенту"]);
  const shapes = await page.locator('.fv-act-menu--more [data-more]').evaluateAll((els) => els.map((e) => [e.dataset.more, e.getAttribute("aria-pressed")]));
  assert.deepEqual(shapes.filter(([, p]) => p !== null).map(([k]) => k), ["elbow", "curve", "straight"], "«Форма лінії» — три пункти");
  assert.equal(shapes.filter(([, p]) => p === "true").length, 1, "поточний — aria-pressed=true");
  assert.ok(shapes.some(([k]) => k === "note"), "«Агенту» — Нотатка");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fv-act-menu--more").count(), 0, "Esc закриває меню");
  assert.equal(await page.locator(".fv-act").count(), 1, "…але не знімає виділення");
  await page.locator('.fv-act [data-act="more"]').click();
  await page.locator('.fv-act-menu--more [data-more="straight"]').click();
  await until(() => readJson("it1", "flow.json").flows[0].edges[1].route === "straight", "форма лінії лягла у flow.json");
  await page.waitForTimeout(600);
  assert.equal(writes.length, 1, `форма лінії змінилась РІВНО один раз (записів: ${writes.length})`);
  assert.deepEqual(await actsOf(page, { type: "node", id: "a" }), ["layout", "comment", "state", "anatomy", "name", "more", "remove"], "справжня оболонка додає «Коментар» (deps.onComment)");
  await page.locator('.fv-act [data-act="more"]').click();
  assert.deepEqual(await page.locator(".fv-act-menu--more [data-more]").evaluateAll((els) => els.map((e) => e.dataset.more)), ["extract"], "вузол-екран: єдиний пункт «У підфлоу»");
  assert.equal(await page.locator(".fv-act-menu--more").innerText().then((s) => s.includes("У підфлоу")), true);
  await page.keyboard.press("Escape");
  await page.locator('.fv-act [data-act="anatomy"]').click();             // «Анатомія» при відкритому «Ще»: закриває чуже меню й відкриває своє
  await page.waitForSelector('.fv-act-menu [data-layer="data"]');
  assert.equal(await page.locator(".fv-act-menu--more").count(), 0, "меню «Ще» закрилось");
  await page.keyboard.press("Escape");
  for (const id of ["d", "s", "e"]) assert.equal((await actsOf(page, { type: "node", id })).includes("more"), false, `${id}: кнопки «Ще» нема`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10 (P18): меню «Анатомія» — п’ять пунктів із новими назвами й title; голова групи: svg перед span й title; легенда — іконка й title", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="anatomy"]');
  await page.locator('.fv-act [data-act="anatomy"]').click();
  const items = await page.locator(".fv-act [data-layer]").evaluateAll((els) => els.map((e) => ({ t: e.textContent.trim().replace(/\s+\d+$/, ""), title: e.title, svg: !!e.querySelector("svg") })));
  assert.deepEqual(items.map((i) => i.t), ["Що показуємо", "Що вводять", "Куди ведуть кліки", "Що змінюється тут", "Як вийти"]);
  assert.ok(items.every((i) => i.title.length > 0 && i.svg), "кожен пункт — з title та іконкою");
  await page.locator('.fv-act [data-layer="data"]').click();
  const head = '.fv-node[data-node="a"] .fv-ag[data-g="data"] .fv-ah';
  await page.waitForSelector(head);
  const hs = await page.locator(head).first().evaluate((h) => ({ first: h.firstElementChild?.tagName.toLowerCase(), second: h.children[1]?.tagName.toLowerCase(), title: h.title }));
  assert.equal(hs.first, "svg", "svg ПЕРЕД span");
  assert.equal(hs.second, "span");
  assert.ok(hs.title.length > 0, "голова групи має title");
  await page.locator(".fv-show-btn").click();
  await page.locator(".fv-legend").waitFor({ state: "visible" });
  const lg = await page.locator(".fv-lg-an label").evaluateAll((els) => els.map((e) => ({ svg: !!e.querySelector(".fv-lg-ic svg"), title: e.title })));
  assert.equal(lg.length, 5);
  assert.ok(lg.every((l) => l.svg && l.title.length > 0), `легенда: іконка й title біля кожного шару: ${JSON.stringify(lg)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11 (P20/P21): «Шари» — інлайн-svg (без use) на кожному рядку; підфлоу без підпису — назва дочірнього флоу; рядок флоу — іконка", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.waitForSelector("[data-layer-ref]");
  const rows = await page.locator("[data-layer-ref]").evaluateAll((els) => els.map((e) => ({ ref: e.dataset.layerRef, svg: !!e.querySelector(".ft-ic > svg"), use: !!e.querySelector(".ft-ic use"), nm: e.querySelector(".ft-nm")?.textContent ?? "" })));
  for (const ref of ["s", "a", "d", "h", "e", "a#s1"]) {
    const r = rows.find((x) => x.ref === ref);
    assert.ok(r, `рядок ${ref} є`);
    assert.ok(r.svg && !r.use, `${ref}: інлайн-svg без use`);
  }
  assert.equal(rows.find((x) => x.ref === "h").nm, "Вкладений", "підфлоу без підпису — назва дочірнього флоу");
  assert.ok(await page.locator('[data-flow-row] .ft-ic > svg').count() >= 1, "рядок флоу в дереві — іконка");
  assert.equal(await page.locator('[data-flow-row] .ft-ic use').count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
  // з підписом — підпис
  const labelled = structuredClone(FLOW); labelled.flows[0].nodes.find((n) => n.id === "h").label = "Мій підпис";
  const p2 = await openFlowMode(page0({ flow: labelled }));
  await p2.waitForSelector('[data-layer-ref="h"]');
  assert.equal(await p2.locator('[data-layer-ref="h"] .ft-nm').textContent(), "Мій підпис");
  await p2.close();
});
