/**
 * Живий тест пакета UI-правок Г1-ui (flow-2g, Т-Г1u.9): справжній сервер і Chromium (`_flow-fixture.mjs`), реальний DOM, не знімки пікселів.
 * Номери — як у плані: 1 UI-03 · 2 UI-04 · 3 UI-14 · 4 UI-10 · 5 UI-11 · 6 UI-16 · 7 UI-17/19 · 8 UI-21 · 9 UI-06 · 11 UI-13 · 12 UI-07c · 13/14 іконки · 15 UI-09/«+»/порт.
 * Тест 10 (аркуш клавіш) — Т-Г1u.6.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  armTool, clickAt, elementPoint, openFlowMode, openFlowWithTeam, page0, setupFlowFixture, settleFlow, teardownFlowFixture,
} from "./_flow-fixture.mjs";

const PORT_BASE = 63400;

const NODE = (id, o = {}) => ({ id, ...o });
/** `s → a → d →(Так) h(підфлоу g) → e`: рішення з ОДНІЄЮ гілкою (перевірка `decision-branches` дає ⚠), сторінка `poshuk` ніде не вжита (підфлоу теж на `holovna`) — є рядок «Поза флоу». */
const FLOW = { version: 3, flows: [
  { id: "f", title: "Новини", nodes: [
    NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }),
    NODE("d", { kind: "decision", label: "Є запит?", pos: { col: 2, row: 0 } }), NODE("h", { kind: "sub", flow: "g", pos: { col: 3, row: 0 } }),
    NODE("e", { kind: "end", pos: { col: 4, row: 0 } })],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "h", kind: "branch", label: "Так" }, { from: "h", to: "e" }], path: ["s", "a", "d", "h", "e"] },
  { id: "g", title: "Вкладений", parent: "f", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "holovna", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };

const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const WALKBTN = "#flow-head #walkbtn";
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

const select = (page, s) => page.evaluate((x) => window.__dcFvSelect(x), s);
const freeNode = (page) => page.evaluate(() => {
  for (const n of document.querySelectorAll("#flow-root .fv-node")) {
    const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 40));
    if (e && n.contains(e)) return n.dataset.node;
  }
  return null;
});
/** Мова оболонки через ⌘K (як це робить людина): пункт «Мова інтерфейсу: English/українська». */
async function langPalette(page, which) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.waitForSelector(".pal");
  const q = which === "en" ? "English" : "Ukrainian|українська";
  await page.fill("#palq", which === "en" ? "English" : "lang");
  await page.locator(".pal-it", { hasText: new RegExp(q) }).first().click();
  await page.waitForFunction(() => !document.querySelector(".pal"));
}

test("1 (UI-03): перелік ⚠ лежить над «Показати»/зумом — точка біля правого краю першого рядка належить переліку", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.waitForSelector("#flow-head .fv-checks");
  await page.locator("#flow-head .fv-checks").click();
  await page.locator("#flow-head .fv-checks-list").waitFor({ state: "visible" });
  const owner = await page.evaluate(() => {
    const list = document.querySelector("#flow-head .fv-checks-list"), li = list.querySelector("li").getBoundingClientRect(), l = list.getBoundingClientRect();
    const e = document.elementFromPoint(l.right - 30, li.top + li.height / 2);
    return { inList: !!e?.closest(".fv-checks-list"), zoom: !!e?.closest(".fv-zoom"), tag: e?.tagName };
  });
  assert.deepEqual([owner.inList, owner.zoom], [true, false], `у точці біля правого краю рядка лежить чужий шар: ${JSON.stringify(owner)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2 (UI-04): кружок кроку проходу — у правому куті вузла й не накриває заголовок, для екрана, Старту/Фінішу й рішення", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.locator(WALKBTN).click();
  await page.waitForSelector(".fv-walk:not([hidden])");
  await page.waitForSelector(".fv-node .fv-step");
  const rows = await page.evaluate(() => [...document.querySelectorAll(".fv-node")].filter((n) => n.querySelector(":scope > .fv-step")).map((n) => {
    const st = n.querySelector(":scope > .fv-step"), s = st.getBoundingClientRect(), r = n.getBoundingClientRect(), h = n.querySelector(":scope > .fv-head")?.getBoundingClientRect() ?? null;
    return { id: n.dataset.node, right: getComputedStyle(st).right, sx: s.left + s.width / 2, nx: r.left + r.width / 2, hit: !!h && s.left < h.right && s.right > h.left && s.top < h.bottom && s.bottom > h.top, head: !!h };
  }));
  const ids = rows.map((r) => r.id);
  for (const id of ["s", "a", "d", "e"]) assert.ok(ids.includes(id), `кружок кроку є на вузлі ${id}: ${ids}`);
  assert.ok(rows.some((r) => r.head), "серед вузлів є екран із заголовком кадру");
  for (const r of rows) {
    assert.notEqual(r.right, "auto", `${r.id}: right заданий`);
    assert.ok(r.sx > r.nx, `${r.id}: кружок правіше центру вузла (${r.sx} > ${r.nx})`);
    assert.equal(r.hit, false, `${r.id}: кружок не перетинає заголовок кадру`);
  }
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3 (UI-14): відкриття правої панелі «Коментарі» лишає вибраний кадр у тому ж місці відносно центру полотна (±2 px)", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.locator('[data-layer-ref="a"]').first().click();            // політ до кадру: вибір + камера
  await settleFlow(page);
  const off = () => page.evaluate(() => {
    const n = document.querySelector('.fv-node[data-node="a"]').getBoundingClientRect(), r = document.querySelector("#flow-root").getBoundingClientRect();
    return { dx: n.left + n.width / 2 - (r.left + r.width / 2), dy: n.top + n.height / 2 - (r.top + r.height / 2), rw: r.width };
  });
  const before = await off();
  await page.locator(BTN_COMMENTS).click();                              // 0.42: панель відкриває лише кнопка «Коментарі» (C — приціл)
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForTimeout(600);                                       // панель виїхала, ResizeObserver відпрацював
  await settleFlow(page);
  const after = await off();
  assert.ok(after.rw < before.rw - 50, `панель стиснула полотно: ${before.rw} → ${after.rw}`);
  assert.ok(Math.abs(after.dx - before.dx) <= 2 && Math.abs(after.dy - before.dy) <= 2, `центр кадру зсунувся: до ${JSON.stringify(before)}, після ${JSON.stringify(after)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4 (UI-10, охорона): меню експорту від кнопки Експорт — права межа та сама, під кнопкою не далі 10 px", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.locator('#bar button[data-dd="export"]').click();
  await page.locator("#bar .dd--export").waitFor({ state: "visible" });
  const g = await page.evaluate(() => {
    const b = document.querySelector('#bar button[data-dd="export"]').getBoundingClientRect(), m = document.querySelector("#bar .dd--export").getBoundingClientRect();
    return { br: b.right, mr: m.right, gap: m.top - b.bottom };
  });
  assert.ok(Math.abs(g.br - g.mr) <= 1, `права межа меню ≠ кнопки: ${JSON.stringify(g)}`);
  assert.ok(g.gap >= 0 && g.gap <= 10, `меню не під кнопкою: ${JSON.stringify(g)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5 (UI-11): «Показати» — два рівні стовпці шарів, підписи не обрізані в UK і EN, «Назад» штрихом", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.locator(".fv-show-btn").click();
  await page.locator(".fv-legend").waitFor({ state: "visible" });
  const els = page.locator('.fv-legend input[data-opt="els"]');
  if (!(await els.isChecked())) await els.check();                       // шари анатомії видно лише при увімкненому «Елементи»
  await page.locator(".fv-lg-an").waitFor({ state: "visible" });
  const check = async (lang) => {
    const r = await page.evaluate(() => {
      const labs = [...document.querySelectorAll(".fv-lg-an label")], w = labs.map((l) => l.getBoundingClientRect());
      return {
        n: labs.length, w0: w[0].width, w1: w[1].width, sameRow: Math.abs(w[0].top - w[1].top) < 2,
        clipped: labs.filter((l) => l.scrollWidth > l.clientWidth + 1 || [...l.querySelectorAll("span")].some((s) => s.getBoundingClientRect().right > l.getBoundingClientRect().right + 1)).map((l) => l.textContent.trim()),
      };
    });
    assert.equal(r.n, 5, lang);
    assert.ok(r.sameRow && Math.abs(r.w0 - r.w1) <= 1, `${lang}: перші два лейбли в рядку мають рівну ширину: ${r.w0} / ${r.w1}`);
    assert.deepEqual(r.clipped, [], `${lang}: підписи обрізані`);
  };
  await check("uk");
  assert.notEqual(await page.locator(".fv-lg-s .e.k-back").first().evaluate((e) => getComputedStyle(e).strokeDasharray), "none", "зразок «Назад» — штрих");
  // EN: мову читає й перемальовує всю оболонку при завантаженні (перемальовка «Флоу» на льоту — поза цим пакетом), тож перезавантажуємо
  await page.evaluate(() => { localStorage.setItem("dc-lang", "en"); });
  await page.reload();
  await page.click('#bar [data-act="mode"][data-val="flow"]');
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  assert.match(await page.locator(".fv-show-btn").textContent(), /Show/);
  await page.locator(".fv-show-btn").click();
  await page.locator(".fv-legend").waitFor({ state: "visible" });
  await page.locator(".fv-lg-an").waitFor({ state: "visible" });
  await check("en");
  await page.evaluate(() => { localStorage.removeItem("dc-lang"); });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6 (UI-16): на ~10% панель дій компактна (лише іконки), меню «Анатомія» з текстом і непрозоре, Tab → панель, Esc → полотно з виділенням", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  // справжній масштаб ~10 % недосяжний колесом з кроком 40 (зашкалює повз ±6 %): крутимо, поки екран «a» не стане вужчим за 280 px
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 80; i++) {
    const w = await page.locator('.fv-node[data-node="a"]').evaluate((e) => e.getBoundingClientRect().width);
    if (w < 280) break;
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, 30); await page.keyboard.up("Meta");
    await page.waitForTimeout(30);
  }
  await settleFlow(page);
  assert.ok(await page.locator('.fv-node[data-node="a"]').evaluate((e) => e.getBoundingClientRect().width) < 300, "вузол «a» вужчий за 300 px на екрані");
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector(".fv-act.compact");
  const m = await page.locator(".fv-act").evaluate((p) => ({
    w: p.getBoundingClientRect().width, n: p.querySelectorAll(":scope > button").length, sep: p.querySelectorAll(":scope > .sep").length,
    spans: [...p.querySelectorAll(":scope > button > span")].map((s) => getComputedStyle(s).display),
  }));
  assert.ok(m.n >= 4, `кнопок у панелі: ${m.n}`);
  assert.ok(m.w <= m.n * 30 + m.sep * 7 + (m.n + m.sep - 1) * 2 + 6 + 1,   // кнопки 30 + розділювачі (1 px + поля 2×3) + проміжок 2 між усіма дітьми + поля панелі 2×3
     `панель надто широка для іконок: ${JSON.stringify(m)}`);
  assert.ok(m.spans.every((d) => d === "none"), `у compact підписи кнопок мають бути приховані: ${m.spans}`);
  await page.locator('.fv-act [data-act="anatomy"]').click();
  await page.waitForSelector(".fv-act-menu [data-layer]");
  const menu = await page.locator(".fv-act-menu").evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    items: [...el.querySelectorAll("[data-layer]")].map((b) => ({ txt: b.innerText.trim(), spans: [...b.querySelectorAll("span")].map((s) => getComputedStyle(s).display) })),
  }));
  assert.ok(menu.items.length >= 5, `пунктів меню: ${menu.items.length}`);
  assert.ok(menu.items.every((i) => i.txt.length > 0 && i.spans.every((d) => d !== "none")), `у меню «Анатомія» підписи мають бути видимі: ${JSON.stringify(menu.items)}`);
  assert.ok(!/\/\s*[\d.]+\s*\)/.test(menu.bg) && !/rgba\([^)]*,\s*0(\.\d+)?\)/.test(menu.bg) && menu.bg !== "transparent", `фон меню напівпрозорий: ${menu.bg}`);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-act-menu"));
  assert.equal(await page.locator(".fv-act-menu").count(), 0, "меню «Анатомія» закрилось на Esc");
  assert.equal(await page.locator("#flow-root .fv-node.sel").count(), 1, "Esc при відкритому меню не зняв виділення");
  // Tab із вибраного вузла веде на панель, Esc повертає назад і виділення не знімає
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!document.activeElement?.closest(".fv-act"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement === document.body);
  assert.equal(await page.locator("#flow-root .fv-node.sel").count(), 1, "Esc із панелі не зняв виділення");
  assert.equal(await page.locator(".fv-act").count(), 1, "Esc із панелі не закрив панель");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("16 (ревʼю M-2): Tab → панель → «Ще» → Tab у пункт меню → Esc: меню нема, фокус на кнопці «Ще», вибір цілий", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="more"]');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!document.activeElement?.closest(".fv-act"));
  await page.locator('.fv-act [data-act="more"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".fv-act-menu [data-more]");
  for (let i = 0; i < 12 && !(await page.evaluate(() => !!document.activeElement?.closest(".fv-act-menu"))); i++) await page.keyboard.press("Tab");
  assert.ok(await page.evaluate(() => !!document.activeElement?.closest(".fv-act-menu")), "фокус потрапив у меню");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-act-menu"));
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.act ?? null), "more", "фокус повернувся на кнопку «Ще»");
  assert.equal(await page.locator("#flow-root .fv-node.sel").count(), 1, "Esc із меню не зняв виділення");
  assert.equal(await page.locator(".fv-act").count(), 1, "панель лишилась");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("16b (ревʼю M-2): панель перебудована, поки фокус у ній, — фокус на кнопці з тим самим data-act у новій панелі", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await select(page, { type: "edge", id: 0 });
  await page.waitForSelector('.fv-act [data-act="more"]');
  await page.locator('.fv-act [data-act="more"]').focus();
  // перебудова: вибір іншого ребра міняє ключ панелі (`sel.id`); «Ще» є в обох
  await select(page, { type: "edge", id: 1 });
  await page.waitForFunction(() => { const f = document.activeElement; return f?.dataset?.act === "more" && !!f.closest(".fv-act") && f.isConnected; });
  assert.equal(await page.locator(".fv-act").count(), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("17 (ревʼю M-4): вузька панель біля правого краю — меню «Анатомія» не виходить за правий край полотна; «Ще» біля лівого — не виходить ліворуч", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await select(page, { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="anatomy"]');
  // панель, ширша за вміст меню, меню не перевищить; тому ставимо ВУЗЬКУ (110 px) панель впритул до краю — так, як це робить compact на дрібному вузлі
  const pin = (side) => page.evaluate((sd) => {
    const p = document.querySelector(".fv-act"), host = document.querySelector("#flow-root").getBoundingClientRect();
    p.style.width = "110px"; p.style.left = sd === "right" ? `${host.width - 114}px` : "4px";
  }, side);
  const geo = () => page.evaluate(() => {
    const r = document.querySelector("#flow-root").getBoundingClientRect(), e = document.querySelector(".fv-act-menu").getBoundingClientRect();
    return { right: e.right, limit: r.right, left: e.left, limitL: r.left, w: e.width };
  });
  await pin("right");
  await page.locator('.fv-act [data-act="anatomy"]').evaluate((b) => b.click());
  await page.waitForSelector(".fv-act-menu [data-layer]");
  const m = await geo();
  assert.ok(m.w > 110, `меню ширше за вузьку панель (інакше тест нічого не міряє): ${m.w}`);
  assert.ok(m.right <= m.limit + 1 && m.left >= m.limitL - 1, `меню «Анатомія» вийшло за полотно: ${JSON.stringify(m)}`);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-act-menu"));
  await pin("left");
  await page.locator('.fv-act [data-act="more"]').evaluate((b) => b.click());
  await page.waitForSelector(".fv-act-menu [data-more]");
  const l = await geo();
  assert.ok(l.left >= l.limitL - 1 && l.right <= l.limit + 1, `меню «Ще» вийшло за полотно: ${JSON.stringify(l)}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("18 (ревʼю E): вибрано два вузли — Tab веде на «Прибрати» плашки групи, Esc повертає на полотно, вибір цілий", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await select(page, { type: "node", id: "a" });
  await page.locator('.fv-node[data-node="d"]').click({ modifiers: ["Shift"], force: true });
  await page.waitForSelector(".fv-selbar");
  const all = () => page.evaluate(() => window.__dcFvSelectionAll().map((x) => `${x.type}:${x.id}`).sort());
  assert.equal((await all()).length, 2, "вибрано два");
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!document.activeElement?.closest(".fv-selbar"));
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.act), "remove", "фокус на «Прибрати» плашки");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement === document.body);
  assert.equal((await all()).length, 2, "Esc із плашки не зняв вибір");
  assert.equal(await page.locator(".fv-selbar").count(), 1, "плашка лишилась");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7 (UI-17/19): рамка видимої області мінікарти не прозора; крихти підфлоу мають контраст ≥ 4,5 на шапці", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.waitForSelector(".fv-mini:not(.off)");
  const vp = await page.locator(".fv-mini-vp").evaluate((e) => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    c.clearRect(0, 0, 1, 1); c.fillStyle = getComputedStyle(e).borderTopColor; c.fillRect(0, 0, 1, 1);
    // еталон: токен, який Г1-ui задає рамці (--g700), розв'язаний у сторінці через computed color зонда
    const probe = document.createElement("i"); probe.style.color = "var(--g700)"; document.body.appendChild(probe);
    const want = getComputedStyle(probe).color; probe.remove();
    return { alpha: c.getImageData(0, 0, 1, 1).data[3], w: e.getBoundingClientRect().width, border: getComputedStyle(e).borderTopColor, want };
  });
  assert.ok(vp.alpha > 0, `рамка мінікарти прозора: α=${vp.alpha}`);
  assert.equal(vp.border, vp.want, "рамка видимої області мінікарти — токен --g700, не старий --g500");
  assert.ok(vp.w > 0, "рамка видимої області має ширину");
  await page.goto(`${new URL(page.url()).origin}/app/#it=it1&m=f&fl=g`);
  await page.reload();
  await page.waitForSelector("#flow-head .fv-crumbs .ft-crumb");
  const ratio = await page.locator("#flow-head .fv-crumbs .ft-crumb").first().evaluate((crumb) => {
    const rgba = (css) => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.clearRect(0, 0, 1, 1); c.fillStyle = css; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    let bg = [255, 255, 255];                                              // знизу вгору: складаємо фони предків на білому
    const chain = []; for (let e = crumb; e; e = e.parentElement) chain.push(e);
    for (const e of chain.reverse()) { const [r, g, b, a] = rgba(getComputedStyle(e).backgroundColor); if (a > 0) bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]; }
    const fg = rgba(getComputedStyle(crumb).color), lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const f = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3])), L1 = lum(f), L2 = lum(bg);
    return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  });
  assert.ok(ratio >= 4.5, `контраст крихт ${ratio.toFixed(2)} < 4,5`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8 (UI-21): підказка пігулки «Агент» — ДС, над острівцем, по центру пігулки (±2 px); загальна підказка в острівці мовчить", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const pill = page.locator("#hud .ds-island__pill");
  const box = await pill.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector(".ds-tip:popover-open");
  await page.waitForTimeout(100);
  const c = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip").getBoundingClientRect(), p = document.querySelector("#hud .ds-island__pill").getBoundingClientRect();
    return { tip: t.left + t.width / 2, pill: p.left + p.width / 2, above: t.bottom <= p.top, legacy: document.getElementById("dc-tip")?.classList.contains("on") ?? false };
  });
  assert.ok(Math.abs(c.tip - c.pill) <= 2, `підказка не по центру пігулки: ${JSON.stringify(c)}`);
  assert.equal(c.above, true, "підказка острівця — над ним");
  assert.equal(c.legacy, false, "загальна підказка в острівці мовчить: дві не показуються разом");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9 (UI-06, aria): панель історії ітерації — aria-label «Історія ітерації» (UK) і \"Iteration history\" після перемикання на EN", async () => {
  const page = await page0({ flow: FLOW });
  assert.equal(await page.locator("#hist-panel").getAttribute("aria-label"), "Історія ітерації");
  await langPalette(page, "en");
  await page.waitForFunction(() => document.getElementById("hist-panel").getAttribute("aria-label") === "Iteration history");
  await langPalette(page, "uk");
  await page.waitForFunction(() => document.getElementById("hist-panel").getAttribute("aria-label") === "Історія ітерації");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10 (UI-15): аркуш `?` має три розділи, середній — «Флоу» з усіма рядками KEYS; заголовки h3/h6 мають контраст ≥ 4,5 з фоном аркуша", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("?");
  await page.waitForSelector(".keysheet");
  const m = await page.evaluate(() => {
    const sheet = document.querySelector(".keysheet");
    // oklch/color-mix повертаються як `oklch(...)`/`color(...)`: канва нормалізує будь-який колір у sRGB-байти
    const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const bg = getComputedStyle(sheet).backgroundColor;
    const cols = [...sheet.querySelectorAll(".keysheet-grid > div")];
    return {
      heads: cols.map((c) => c.querySelector("h6").textContent.trim()),
      rows: cols.map((c) => c.querySelectorAll("dt").length),
      h3: ratio(getComputedStyle(sheet.querySelector("h3")).color, bg),
      h6: cols.map((c) => ratio(getComputedStyle(c.querySelector("h6")).color, bg)),
      flowKbd: [...cols[1].querySelectorAll("kbd")].map((k) => k.textContent),
    };
  });
  assert.equal(m.heads.length, 3, `розділів: ${m.heads}`);
  assert.equal(m.heads[1], "Флоу");
  assert.ok(m.rows[1] >= 16, `рядків у «Флоу»: ${m.rows[1]}`);
  for (const k of ["H", "␣", "Tab"]) assert.ok(m.flowKbd.includes(k), `у «Флоу» нема ${k}: ${m.flowKbd}`);
  assert.ok(m.h3 >= 4.5, `контраст h3: ${m.h3.toFixed(2)}`);
  assert.ok(m.h6.every((r) => r >= 4.5), `контраст h6: ${m.h6.map((r) => r.toFixed(2))}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11 (UI-13): форма піна на кнопці називає її «кнопка», без чипа <code> і сирого тега", async () => {
  const page = await openFlowWithTeam(FLOW);
  await armTool(page, "C");                                              // 0.42: приціл без панелі
  await page.waitForTimeout(450);
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, "a", SUBSCRIBE));
  await page.waitForSelector("[data-comment-layer] .compose .csel");
  const csel = await page.locator("[data-comment-layer] .compose .csel").evaluate((e) => ({ html: e.innerHTML, text: e.textContent }));
  assert.ok(!/<code/i.test(csel.html), `у цілі форми лишився чип <code>: ${csel.html}`);
  assert.ok(!/&lt;button&gt;|<button>/i.test(csel.html + csel.text), `у цілі форми сирий тег: ${csel.text}`);
  assert.match(csel.text, /кнопка/i, `ціль форми: ${csel.text}`);
  await page.keyboard.press("Escape");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("12 (UI-07c, 0.42): кнопка «Коментарі» острівця — aria-label із числом, без aria-keyshortcuts (C — приціл, не панель), підказка ДС «Коментарі» (data-tip, без title)", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const b = await page.locator(BTN_COMMENTS).evaluate((e) => ({ label: e.getAttribute("aria-label"), ks: e.getAttribute("aria-keyshortcuts"), title: e.getAttribute("title"), tip: e.getAttribute("data-tip") }));
  assert.match(b.label, /^Коментарі(, відкритих: \d+)?$/, `aria-label: ${b.label}`);
  assert.equal(b.ks, null, "0.42: кнопка — лише панель, гарячої клавіші нема");
  assert.equal(b.tip, "Коментарі");
  assert.equal(b.title, null, "дві підказки одночасно: title на кнопці острівця нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("13 (іконки): іконки шарів у «Показати» 14 px; «Старт» і «Фініш» у «Шарах» мають різні іконки", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.locator(".fv-show-btn").click();
  await page.locator(".fv-legend").waitFor({ state: "visible" });
  const els = page.locator('.fv-legend input[data-opt="els"]');
  if (!(await els.isChecked())) await els.check();
  await page.locator(".fv-lg-an").waitFor({ state: "visible" });
  assert.equal(await page.locator(".fv-lg-ic svg").first().evaluate((e) => getComputedStyle(e).width), "14px");
  const [start, end] = await Promise.all(["s", "e"].map((id) => page.locator(`[data-layer-ref="${id}"] .ft-ic svg`).first().innerHTML()));
  assert.ok(start.length > 0 && end.length > 0 && start !== end, "іконки Старт і Фініш збігаються");
  /* Набір іконок B малює кола контурами `<path>`, тож рахуємо фігури й заливку, а не теги `<circle>`. */
  const shapes = (h) => h.match(/<(?:path|circle|ellipse)\b[^>]*>/g) || [];
  const filled = (h) => shapes(h).filter((x) => /fill="currentColor"/.test(x)).length;
  assert.deepEqual([shapes(start).length, filled(start)], [1, 1], "Старт: одна заливна крапка");
  assert.deepEqual([shapes(end).length, filled(end)], [2, 1], "Фініш: кільце + крапка");
  assert.ok(!/<rect/.test(start) && !/<rect/.test(end), "Старт і Фініш без капсули (rect)");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("14 (іконки): рядок «Поза флоу» — колір тексту як у сусіднього шару, іконка лишається приглушеною", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.waitForSelector(".ft-loose");
  const c = await page.evaluate(() => {
    const loose = document.querySelector(".ft-loose"), nb = document.querySelector('[data-layer-ref="s"]');
    return { loose: getComputedStyle(loose).color, neighbour: getComputedStyle(nb).color, ic: getComputedStyle(loose.querySelector(".ft-ic")).color };
  });
  assert.equal(c.loose, c.neighbour, "текст «Поза флоу» іншого кольору, ніж у сусіднього шару");
  assert.notEqual(c.ic, c.loose, "іконка «Поза флоу» не має зливатись із текстом (лишається --dim)");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("15 (UI-09/лічильник/порт): острівець непрозорий, «+» нема (0.42), лічильник агента — кнопка без рамки, обвідка порту 1,7 px", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const bg = await page.locator(".ds-island").first().evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.ok(bg !== "transparent" && !/rgba\([^)]*,\s*0(\.\d+)?\)/.test(bg) && !/\/\s*[\d.%]+\s*\)/.test(bg), `фон острівця прозорий або з альфою: ${bg}`);
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» прибрано з острівця (0.42)");
  const cnt = await page.locator('#hud [data-island="count"]').evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, bt: getComputedStyle(e).borderTopWidth }; });
  assert.equal(cnt.bt, "0px", `лічильник без рамки: ${JSON.stringify(cnt)}`);
  assert.ok(cnt.w >= 20 && cnt.h >= 20, `лічильник — кнопка не менше 20 px: ${JSON.stringify(cnt)}`);
  const free = await freeNode(page);
  await page.locator(`.fv-node[data-node="${free}"]`).hover();
  await page.waitForSelector(".fv-port");
  assert.match(await page.locator(".fv-port").first().evaluate((p) => getComputedStyle(p).boxShadow), /1\.7px/, "обвідка порту має бути 1,7 px");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
