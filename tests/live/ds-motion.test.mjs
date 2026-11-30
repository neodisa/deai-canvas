/**
 * Мікровзаємодії компонентів у браузері (спека компонентів, 5.6): кожен запис `MOTION` вітрини перевіряється на живому
 * екземплярі зі своєї картки — що рухається, з якою тривалістю й кривою токена; клавіші — стрибком (М3); перерване —
 * з поточного місця (М4); наведення — без анімацій (М1); під reduced motion — без переміщень (М10). Плюс покадровий
 * перегляд вітрини. Тривалості міряються з `--ds-motion: 4`: короткі переходи не встигають скінчитися між кроками
 * тесту, а JS-анімації (зникнення тоста) заодно доводять, що беруть множник із CSS (М12).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { MOTION } from "../../app/ds-gallery.js";
import { DURATIONS, cssCurve } from "../../app/motion.js";

const PORT_BASE = 55300;
const SLOW = 4;
let server, browser;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

/** Вітрина з `--ds-motion: 4`; `reduced` — системне «менше руху». */
async function open({ reduced = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${server.base}/ds.html`);
  await page.waitForSelector("[data-motion]");
  await page.evaluate(async (slow) => {
    document.documentElement.style.setProperty("--ds-motion", String(slow));
    document.querySelector(".g-bar").style.position = "static";
    await document.fonts.ready;
  }, SLOW);
  return { page, errors };
}

/**
 * Анімації елемента разом із нащадками й псевдоелементами: властивості, тривалість, крива, і чи стоїть `transform`
 * на місці в усіх ключових кадрах (`still`). `display` і `overlay` — дискретні кроки появи, не рух: їх не беремо.
 */
const anims = (page, selector) => page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).map((a) => {
  const frames = a.effect.getKeyframes();
  const props = a.transitionProperty ? [a.transitionProperty]
    : [...new Set(frames.flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k));
  const still = frames.every((k) => !k.transform || new DOMMatrixReadOnly(k.transform).isIdentity);
  return { props, duration: a.effect.getTiming().duration, easing: a.effect.getTiming().easing.replace(/\s/g, ""), still };
}).filter((a) => !a.props.every((p) => p === "display" || p === "overlay")), selector);

/** Анімації `list` — саме те, що обіцяє картка `m` для фази `phase` (`enter` / `exit`). */
function expectPhase(list, m, phase) {
  assert.ok(list.length > 0, `${m.id} ${phase}: жодної анімації`);
  const want = { duration: DURATIONS[m[phase].d] * SLOW, easing: cssCurve(m[phase].ease).replace(/\s/g, "") };
  for (const a of list) {
    assert.ok(a.props.every((p) => m.animates.includes(p)), `${m.id} ${phase}: рухає ${a.props}, у картці — ${m.animates}`);
    assert.deepEqual({ duration: a.duration, easing: a.easing }, want, `${m.id} ${phase}: ${a.props}`);
  }
}

const card = (id) => MOTION.find((m) => m.id === id);
/** Елемент усередині живого екземпляра картки. */
const at = (id, sel = "") => `#m-${id}${sel ? ` ${sel}` : ""}`;
const settle = (page, sel) => page.waitForFunction((s) => document.querySelector(s).getAnimations({ subtree: true }).length === 0, sel);

/** Перевірка кожного запису `MOTION`; новий запис без перевірки тут — червоний тест нижче. */
const CHECKS = {
  async "button-hover"(page) {
    for (const sel of [at("button-hover", ".ds-btn"), at("button-hover", ".ds-chip")]) {
      await page.hover(sel);
      assert.deepEqual(await anims(page, sel), [], `${sel}: наведення без переходу (М1)`);
    }
  },
  async "button-press"(page, m) {
    const sel = at("button-press", ".ds-btn");
    await page.hover(sel);
    await page.mouse.down();
    expectPhase(await anims(page, sel), m, "enter");
    await settle(page, sel);   // відпущене посередині вертається коротше (М4) — міряємо повне зникнення
    await page.mouse.up();
    expectPhase(await anims(page, sel), m, "exit");
    await settle(page, sel);
    await page.focus(sel);
    await page.keyboard.down(" ");
    expectPhase(await anims(page, sel), m, "enter");
    await page.keyboard.up(" ");
  },
  async "field-focus"(page) {
    await page.click(at("field-focus", "input"));
    assert.deepEqual(await anims(page, at("field-focus")), [], "кільце фокуса — миттєво (М2)");
  },
  async "segment-select"(page, m) {
    const sel = at("segment-select", ".ds-seg__thumb");
    await page.click(at("segment-select", '[data-value="overview"]'));
    expectPhase(await anims(page, sel), m, "enter");
    await settle(page, sel);
    /* М4: перерваний переїзд розвертається з того місця, де бігунок зараз. */
    const [from, x1, x2] = await page.evaluate(async (s) => {
      const thumb = document.querySelector(s);
      const item = (v) => thumb.parentElement.querySelector(`[data-value="${v}"]`);
      const x = () => thumb.getBoundingClientRect().left;
      const start = x();
      item("flow").click();
      for (let i = 0; i < 3; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const mid = x();
      item("overview").click();
      return [start, mid, x()];
    }, sel);
    assert.ok(x1 < from - 1, `бігунок рушив до «flow»: ${from} → ${x1}`);
    assert.ok(Math.abs(x2 - x1) <= 1, `новий вибір веде з поточного місця, без стрибка: ${x1} → ${x2}`);
    await settle(page, sel);
    await page.focus(at("segment-select", '[aria-checked="true"]'));
    await page.keyboard.press("ArrowLeft");
    assert.deepEqual(await anims(page, sel), [], "від клавіші — стрибок (М3)");
  },
  async "menu-open"(page, m) {
    const menu = "#m-menu-open-menu";
    await page.click("#m-menu-open-btn");
    expectPhase(await anims(page, menu), m, "enter");
    await settle(page, menu);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, menu), m, "exit");
    await settle(page, menu);
    await page.focus("#m-menu-open-btn");
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, menu), m, "enter");
    await page.keyboard.press("Escape");
    await settle(page, menu);
  },
  async "menu-highlight"(page) {
    const menu = "#m-menu-highlight-menu";
    await page.focus("#m-menu-highlight-btn");
    await page.keyboard.press("Enter");
    await settle(page, menu);
    for (const key of ["ArrowDown", "ArrowDown", "End", "Home"]) {
      await page.keyboard.press(key);
      assert.deepEqual(await anims(page, menu), [], `${key}: підсвітка стрибає (М3)`);
    }
    await page.hover(`${menu} .ds-menu__item >> nth=2`);
    assert.deepEqual(await anims(page, menu), [], "за курсором — миттєво (М1)");
    await page.keyboard.press("Escape");
    await settle(page, menu);
  },
  async "tooltip-show"(page, m) {
    const btn = at("tooltip-show", ".ds-btn");
    const tip = "body > .ds-tip[popover]";   // живий тултіп; `.ds-tip` у клітинках випадків — статичні
    await page.hover(btn);
    await page.waitForFunction((s) => document.querySelector(s).matches(":popover-open"), tip);
    expectPhase(await anims(page, tip), m, "enter");
    await settle(page, tip);
    await page.mouse.move(4, 4);
    expectPhase(await anims(page, tip), m, "exit");
    await settle(page, tip);
  },
  async toast(page, m) {
    const host = at("toast", ".ds-toasts");
    await page.click(at("toast", "> .ds-btn"));
    expectPhase(await anims(page, host), m, "enter");
    await page.click(at("toast", "> .ds-btn"));
    assert.equal(await page.locator(`${host} .ds-toast`).count(), 1, "новий тост замінює старий");
    await settle(page, host);
    await page.click(`${host} [data-ds-toast="close"]`);
    expectPhase(await anims(page, host), m, "exit");
    await settle(page, host);
  },
  async dialog(page, m) {
    const dlg = "#m-dialog-dlg";
    await page.click(at("dialog", "> .ds-btn"));
    expectPhase(await anims(page, dlg), m, "enter");
    await settle(page, dlg);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, dlg), m, "exit");
    await settle(page, dlg);
  },
  async "palette-highlight"(page) {
    const pal = at("palette-highlight");
    await page.focus(at("palette-highlight", ".ds-pal__input"));
    for (const key of ["ArrowDown", "ArrowDown", "ArrowUp"]) {
      await page.keyboard.press(key);
      assert.deepEqual(await anims(page, pal), [], `${key}: підсвітка стрибає (М3)`);
    }
    await page.hover(`${pal} [role="option"] >> nth=4`);
    assert.deepEqual(await anims(page, pal), [], "за курсором — миттєво (М1)");
  },
  /* ───── Партія 2a ───── */
  async "row-select"(page) {
    const s = at("row-select"), row = (n) => `${s} .ds-row >> nth=${n}`;
    await page.hover(row(1));
    assert.deepEqual(await anims(page, s), [], "наведення — миттєво (М1)");
    await page.click(row(1));
    assert.equal(await page.getAttribute(row(1), "aria-current"), "page");
    await page.click(row(0), { modifiers: ["Shift"] });
    assert.equal(await page.getAttribute(row(0), "aria-selected"), "true");
    assert.deepEqual(await anims(page, s), [], "вибір — миттєво");
  },
  async "row-expand"(page, m) {
    const row = at("row-expand", ".ds-row"), chev = `${row} .ds-row__chev`;
    await page.click(chev);
    assert.equal(await page.getAttribute(row, "aria-expanded"), "true");
    assert.equal(await page.locator(at("row-expand", ".ds-row")).count(), 2, "дитина зʼявляється одразу, висота не анімується (М5)");
    expectPhase(await anims(page, chev), m, "enter");
    await settle(page, chev);
    await page.click(chev);
    expectPhase(await anims(page, chev), m, "exit");
    await settle(page, chev);
    await page.focus(row);
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute(row, "aria-expanded"), "true");
    assert.deepEqual(await anims(page, chev), [], "від клавіші — стрибок (М3)");
  },
  async "row-drag"(page, m) {
    const s = at("row-drag"), ghost = at("row-drag", ".ds-row-ghost"), line = at("row-drag", ".ds-row-line");
    await page.mouse.move(...await rowPoint(page, s, "Budgets", 0.5));
    await page.mouse.down();
    const [x, y] = await rowPoint(page, s, "Budgets", 0.5);
    await page.mouse.move(x + 3, y + 2);
    assert.equal(await gone(page, ghost), true, "до порогу 4 px — ще не жест (М9)");
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    assert.equal(await gone(page, ghost), false);
    assert.deepEqual(await anims(page, ghost), [], "привид іде за вказівником 1:1, без переходу");
    expectPhase(await anims(page, line), m, "enter");
    await settle(page, line);
    await page.mouse.move(...await rowPoint(page, s, "Overview", 0.2));
    assert.deepEqual(await anims(page, line), [], "лінія перескакує, а не їде");
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    await page.mouse.up();
    expectPhase(await anims(page, ghost), m, "exit");
    assert.deepEqual(await names(page, s), ["Overview", "Taxes", "Budgets", "Reports"]);
    await settle(page, ghost);
    assert.equal(await page.$eval(ghost, (g) => getComputedStyle(g).display), "none",
      "згаслий привид виходить із розкладки — не висить невидимим фіксованим шаром над сторінкою");
  },
  async "row-drag-cancel"(page, m) {
    const s = at("row-drag-cancel"), ghost = at("row-drag-cancel", ".ds-row-ghost"), line = at("row-drag-cancel", ".ds-row-line");
    const before = await names(page, s);
    await page.mouse.move(...await rowPoint(page, s, "Budgets", 0.5));
    await page.mouse.down();
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    await settle(page, line);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, ghost), m, "exit");
    assert.equal(await page.$eval(line, (l) => l.classList.contains("ds-row-line--on")), false, "лінія зникає");
    await page.mouse.up();
    assert.deepEqual(await names(page, s), before, "нічого не змінено (М9)");
  },
  async "tabs-switch"(page) {
    const s = at("tabs-switch");
    const widths = () => page.$$eval(`${s} .ds-tab`, (ts) => ts.map((t) => t.getBoundingClientRect().width));
    const w = await widths();
    await page.hover(`${s} [data-tab="m1"]`);
    assert.deepEqual(await anims(page, s), [], "наведення — миттєво (М1)");
    await page.click(`${s} [data-tab="m1"] .ds-tab__main`);
    assert.equal(await page.getAttribute(`${s} [data-tab="m1"] .ds-tab__main`, "aria-current"), "page");
    assert.deepEqual(await anims(page, s), [], "перемикання — миттєво");
    assert.deepEqual(await widths(), w, "вкладки не міняють ширини — сусіди не зсуваються (М7)");
  },
  async "tabs-new"(page, m) {
    const s = at("tabs-new");
    /* З клавіатури (картка: так само): клік мишею дав би ще й стиск кнопки «+» — свій перехід, не цієї картки. */
    await page.focus(`${s} [data-flip="add"]`);
    await page.keyboard.press("Enter");
    const list = await anims(page, s);
    expectPhase(list, m, "enter");
    assert.ok(list.some((a) => a.props.includes("opacity")) && list.some((a) => a.props.includes("transform")), "нова проявляється, «+» доїжджає");
  },
  async "tabs-close"(page, m) {
    const s = at("tabs-close"), tab = (id) => `${s} [data-tab="${id}"]`;
    await page.hover(tab("m1"));
    await page.click(`${tab("m1")} .ds-tab__close`);
    expectPhase(await anims(page, tab("m1")), m, "exit");
    await page.waitForFunction((sel) => !document.querySelector(sel), tab("m1"));
    const slide = await anims(page, s);
    expectPhase(slide, m, "enter");
    assert.ok(slide.length >= 3 && slide.every((a) => a.props.includes("transform")), "сусіди праворуч і «+» доїжджають");
    await settle(page, s);
    const b = await page.locator(tab("m2")).boundingBox();
    await page.mouse.click(b.x + 24, b.y + b.height / 2, { button: "middle" });
    await page.waitForFunction((sel) => !document.querySelector(sel), tab("m2"));
  },
  async "tabs-working"(page, m) {
    const dot = at("tabs-working", ".ds-tab__state--working");
    const list = await page.$eval(dot, (el) => el.getAnimations().map((a) => ({ t: a.effect.getTiming(),
      props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)),
      easing: [...new Set(a.effect.getKeyframes().map((k) => k.easing.replace(/\s/g, "")))] })));
    assert.equal(list.length, 1);
    const [a] = list;
    assert.deepEqual(a.props, m.animates);
    assert.deepEqual({ duration: a.t.duration, iterations: a.t.iterations, direction: a.t.direction },
      { duration: DURATIONS[m.enter.d] * m.loop * SLOW, iterations: Infinity, direction: "alternate" });
    assert.deepEqual(a.easing, [cssCurve(m.enter.ease).replace(/\s/g, "")]);
    assert.equal(await page.getAttribute(dot, "role"), "img", "стан — ще й іконка з підписом (М11)");
  },
  async "tabs-scroll"(page) {
    const list = at("tabs-scroll", ".ds-tabs__list");
    const cut = await page.$eval(list, (l) => {
      const r = l.getBoundingClientRect();
      const t = [...l.querySelectorAll(".ds-tab")].find((x) => { const b = x.getBoundingClientRect(); return b.left < r.right - 16 && b.right > r.right; });
      const b = t.getBoundingClientRect();
      return { x: b.left + 8, y: b.top + b.height / 2 };
    });
    await page.mouse.click(cut.x, cut.y);
    const xs = await page.evaluate(async (sel) => {
      const l = document.querySelector(sel), out = [];
      for (let i = 0; i < 6; i += 1) { await new Promise((r) => requestAnimationFrame(r)); out.push(l.scrollLeft); }
      return out;
    }, list);
    assert.ok(xs[0] > 0 && xs[0] < xs[5], `прокрутка йде кадрами, а не стрибком: ${xs}`);
    const [a, b] = await page.evaluate(async (sel) => {
      const l = document.querySelector(sel);
      l.dispatchEvent(new WheelEvent("wheel"));
      const x = l.scrollLeft;
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      return [x, l.scrollLeft];
    }, list);
    assert.equal(a, b, "колесо зупиняє твін");
    /* Від клавіш — одразу: перша вкладка у фокусі, смугу відкручено в кінець, Enter. */
    await page.focus(`${list} [data-tab="m0"] .ds-tab__main`);
    await page.$eval(list, (l) => { l.scrollLeft = l.scrollWidth; });
    await page.keyboard.press("Enter");
    assert.equal(await page.$eval(list, (l) => l.scrollLeft), 0, "від клавіші — одразу (М3)");
  },
  async "panel-open"(page, m) {
    const s = at("panel-open"), panel = `${s} .ds-panel`, inner = `${panel} > .ds-panel__inner`;
    const width = () => page.$eval(panel, (p) => p.getBoundingClientRect().width);
    assert.deepEqual(await anims(page, panel), [], "відкрита з першої появи сторінки — стоїть, не вʼїжджає (М8)");
    const w = await width();
    await page.click(`${s} > .ds-btn`);
    expectPhase(await anims(page, inner), m, "exit");
    assert.equal(await width(), w, "місце лишається, поки гасне вміст");
    await settle(page, panel);
    assert.equal(await page.$eval(panel, (p) => getComputedStyle(p).display), "none", "потім місце зникає одразу");
    await page.click(`${s} > .ds-btn`);
    assert.equal(await width(), w, "місце зʼявляється одразу — доріжка не анімується (М5)");
    expectPhase(await anims(page, inner), m, "enter");
    await settle(page, panel);
    await page.focus(`${panel} [data-ds-panel="close"]`);
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, inner), m, "exit");
  },
  async "panel-grip"(page, m) {
    const grip = at("panel-grip", ".ds-grip");
    const timing = () => page.$eval(grip, (g) => g.getAnimations({ subtree: true }).map((a) => ({ prop: a.transitionProperty,
      duration: a.effect.getTiming().duration, delay: a.effect.getTiming().delay, easing: a.effect.getTiming().easing.replace(/\s/g, "") })));
    await page.hover(grip);
    assert.deepEqual(await timing(), [{ prop: "opacity", duration: DURATIONS[m.enter.d] * SLOW, delay: (DURATIONS[1] * SLOW * 3) / 5,
      easing: cssCurve(m.enter.ease).replace(/\s/g, "") }], "проявляється після 60 мс спокою (М8)");
    await settle(page, grip);
    await page.mouse.move(4, 4);
    assert.deepEqual(await timing(), [{ prop: "opacity", duration: DURATIONS[m.exit.d] * SLOW, delay: 0,
      easing: cssCurve(m.exit.ease).replace(/\s/g, "") }]);
  },
};

/** Точка всередині рядка `name` живого дерева: `k` — частка висоти рядка. */
const rowPoint = async (page, scope, name, k) => {
  const b = await page.locator(`${scope} [data-name="${name}"]`).boundingBox();
  return [b.x + 40, b.y + b.height * k];
};
const names = (page, scope) => page.$$eval(`${scope} .ds-row`, (rs) => rs.map((r) => r.dataset.name));
const gone = (page, sel) => page.$eval(sel, (g) => g.classList.contains("ds-row-ghost--gone"));

test("кожен запис MOTION має перевірку тут, і навпаки", () => {
  assert.deepEqual(Object.keys(CHECKS), MOTION.map((m) => m.id));
});

for (const m of MOTION) {
  test(`${m.id}: ${m.name} — як у картці`, async () => {
    const { page, errors } = await open();
    await page.locator(`[data-motion="${m.id}"]`).scrollIntoViewIfNeeded();
    await CHECKS[m.id](page, m);
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test("менше руху (М10): переїзди стають стрибками, зсуви й масштаб — на місці, згасання лишаються", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still && !a.props.includes("width"));
  await page.click(at("segment-select", '[data-value="overview"]'));
  assert.deepEqual(await anims(page, at("segment-select", ".ds-seg__thumb")), [], "бігунок стрибає");
  await page.hover(at("button-press", ".ds-btn"));
  await page.mouse.down();
  assert.ok(flat(await anims(page, at("button-press", ".ds-btn"))), "кнопка не стискається");
  await page.mouse.up();
  await page.click("#m-menu-open-btn");
  const menu = await anims(page, "#m-menu-open-menu");
  assert.ok(menu.some((a) => a.props.includes("opacity")) && flat(menu), "меню лише згасає");
  await page.keyboard.press("Escape");
  await page.click(at("toast", "> .ds-btn"));
  assert.ok(flat(await anims(page, at("toast", ".ds-toasts"))), "тост не підіймається");
  await page.click(at("dialog", "> .ds-btn"));
  const dialog = await anims(page, "#m-dialog-dlg");
  assert.ok(dialog.some((a) => a.props.includes("opacity")) && flat(dialog), "діалог лише згасає");
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await page.close();
});

test("покадровий перегляд: Pause зупиняє анімації, повзунок ставить їм час, повторний Pause відпускає", async () => {
  const { page, errors } = await open();
  await page.click("#g-pause");
  assert.equal(await page.getAttribute("#g-pause", "aria-pressed"), "true");
  assert.equal(await page.isEnabled("#g-time"), true);
  await page.click('[data-replay="dialog"]');
  await page.waitForFunction(() => document.getElementById("m-dialog-dlg").getAnimations().length > 0);
  const at128 = await page.evaluate(() => {
    const range = document.getElementById("g-time");
    range.value = "128";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    return { list: document.getElementById("m-dialog-dlg").getAnimations().map((a) => [a.playState, Math.round(a.currentTime)]),
      out: document.getElementById("g-time-out").textContent, max: Number(range.max) };
  });
  assert.ok(at128.list.length > 0 && at128.list.every(([s, t]) => s === "paused" && t === 128), JSON.stringify(at128.list));
  assert.equal(at128.out, "128 ms · frame 8");
  assert.ok(at128.max >= DURATIONS[3] * SLOW, `повзунок сягає кінця найдовшої анімації: ${at128.max}`);
  await page.click("#g-pause");
  assert.equal(await page.getAttribute("#g-pause", "aria-pressed"), "false");
  await page.waitForFunction(() => document.getElementById("m-dialog-dlg").getAnimations().every((a) => a.playState !== "paused"));
  assert.deepEqual(errors, []);
  await page.close();
});

/* ───── 2a: менше руху ───── */
test("менше руху (М10), партія 2a: шеврон стрибає, нова вкладка й панель лише згасають, дихання стоїть, прокрутка — одразу", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still);
  await page.click(at("row-expand", ".ds-row__chev"));
  assert.deepEqual(await anims(page, at("row-expand", ".ds-row__chev")), [], "шеврон повертається одразу");
  const breathe = await page.$eval(at("tabs-working", ".ds-tab__state--working"), (el) => el.getAnimations().map((a) => a.effect.getComputedTiming().activeDuration));
  assert.ok(breathe.every((d) => d === 0), `дихання стоїть: ${breathe}`);
  await page.focus(at("tabs-new", '[data-flip="add"]'));
  await page.keyboard.press("Enter");
  const added = await anims(page, at("tabs-new"));
  assert.ok(added.some((a) => a.props.includes("opacity")) && flat(added), "нова вкладка лише проявляється, «+» стрибає");
  await page.click(at("panel-open", "> .ds-btn"));
  await settle(page, at("panel-open", ".ds-panel"));
  await page.click(at("panel-open", "> .ds-btn"));
  const opened = await anims(page, at("panel-open", ".ds-panel__inner"));
  assert.ok(opened.some((a) => a.props.includes("opacity")) && flat(opened), "панель лише проявляється");
  const list = at("tabs-scroll", ".ds-tabs__list");
  await page.locator(`[data-motion="tabs-scroll"]`).scrollIntoViewIfNeeded();
  const cut = await page.$eval(list, (l) => {
    const r = l.getBoundingClientRect();
    const t = [...l.querySelectorAll(".ds-tab")].find((x) => { const b = x.getBoundingClientRect(); return b.left < r.right - 16 && b.right > r.right; });
    const b = t.getBoundingClientRect();
    return { x: b.left + 8, y: b.top + b.height / 2 };
  });
  await page.mouse.click(cut.x, cut.y);
  const xs = await page.evaluate(async (sel) => {
    const l = document.querySelector(sel), out = [l.scrollLeft];
    for (let i = 0; i < 3; i += 1) { await new Promise((r) => requestAnimationFrame(r)); out.push(l.scrollLeft); }
    return out;
  }, list);
  assert.ok(xs[0] > 0 && xs.every((x) => x === xs[0]), `прокрутка — одразу: ${xs}`);
  assert.deepEqual(errors, []);
  await page.close();
});
