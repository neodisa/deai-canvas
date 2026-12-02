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
    assert.ok(slide.length >= 2 && slide.every((a) => a.props.includes("transform")), "сусіди праворуч і «+» доїжджають");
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
  /* ───── Партія 2b ───── */
  /* Острівець (3.2, правило контролера 3): марка отримує позу стану з таблиці спеки; жива область — одне оголошення на
     справжню зміну, текстом стану; рухаються лише марка (свій годинник, rAF — не WAAPI) і слово; ширина капсули — та
     сама в кожному стані англійською й українською; рядок заввишки з `--ds-h-island`. */
  async "island-status"(page, m) {
    const stg = at("island-status"), isl = at("island-status", ".ds-island"), word = `${isl} .ds-island__word`;
    const live = `${word} > .ds-island__w:not([data-reserve]):not([data-leaving])`, leaving = `${word} > [data-leaving]`;
    assert.deepEqual(await page.$eval(isl, (el) => [el.getBoundingClientRect().height,
      parseFloat(getComputedStyle(el).getPropertyValue("--ds-h-island"))]).then(([h, t]) => [Math.round(h), t]),
    [36, 36], "рядок острівця заввишки з --ds-h-island (договір із полотном)");
    /* Звʼязка: кожен стан → поза марки з таблиці спеки (не з модуля: зламана таблиця теж червона). */
    for (const [state, mark] of Object.entries(MARK_OF)) {
      await setIsland(page, isl, agentOf(state));
      assert.deepEqual(await page.$eval(isl, (el) => [el.querySelector("[data-am-slot]").dataset.amState, el.querySelector("svg.am").dataset.amState]),
        [mark, mark], `${state} → ${mark}`);
    }
    await setIsland(page, isl, agentOf("working", { intro: true }));
    assert.equal(await page.$eval(isl, (el) => el.querySelector("svg.am").dataset.amState), "appear", "початок сесії — appear");
    /* Оголошення: та сама перемальовка — нічого, справжня зміна — рівно одне, текстом стану. */
    const said = await page.evaluate(async ([sel, a, b]) => {
      const { setIslandAgent } = await import("./ds-island.js");
      const { browserEnv } = await import("./motion.js");
      const el = document.querySelector(sel), region = el.querySelector(".ds-island__live[role=status]");
      let n = 0;
      const mo = new MutationObserver((recs) => { n += recs.length; });
      mo.observe(region, { childList: true, characterData: true, subtree: true });
      const step = async (ag) => { setIslandAgent(el, ag, browserEnv()); await new Promise((r) => setTimeout(r, 0)); return n; };
      const counts = [await step(a), await step(a), await step(b)];
      mo.disconnect();
      return { counts, text: region.textContent };
    }, [isl, agentOf("finishing"), agentOf("checking")]);
    assert.deepEqual(said, { counts: [1, 1, 2], text: LIVE.checking }, "одне оголошення на зміну, текст стану — не назва стану");
    /* Лише марка й слово рухаються, ширина капсули стала — для обох мов. */
    for (const [lang, words] of [["en", WORDS], ["uk", UK]]) {
      await page.evaluate(async ([sel, ag]) => {
        const { islandHTML } = await import("./ds-island.js");
        const { mountMarks } = await import("./agent-mark.js");
        const s = document.querySelector(sel);
        s.innerHTML = islandHTML({ agent: ag, toolsHTML: "" });
        mountMarks(s);
      }, [stg, agentOf("idle", { words })]);
      const widths = [];
      for (const state of Object.keys(MARK_OF)) {
        await setIsland(page, isl, agentOf(state, { words }));
        const [w, stray] = await page.$eval(isl, (el) => [el.querySelector(".ds-island__agent").getBoundingClientRect().width,
          el.getAnimations({ subtree: true }).filter((a) => !a.effect.target.closest(".ds-island__word")
            || a.effect.getKeyframes().some((k) => Object.keys(k).some((p) => !["offset", "computedOffset", "easing", "composite", "opacity", "transform"].includes(p))))
            .map((a) => `${a.effect.target.className}: ${a.transitionProperty ?? Object.keys(a.effect.getKeyframes()[0])}`)]);
        assert.deepEqual(stray, [], `${lang} ${state}: рухається лише слово (і марка своїм годинником)`);
        widths.push(w);
      }
      assert.equal(new Set(widths).size, 1, `${lang}: ширина капсули однакова в кожному стані (М7): ${widths}`);
    }
    /* Рух слова — як у картці; М4: перерване веде з того кадру, де слово зараз. */
    await setIsland(page, isl, agentOf("done", { words: UK }));
    expectPhase(await anims(page, live), m, "enter");
    expectPhase(await anims(page, leaving), m, "exit");
    await settle(page, isl);
    assert.equal(await page.locator(leaving).count(), 0, "старе слово прибрано");
    const [y1, y2] = await page.evaluate(async ([sel, a, b]) => {
      const { setIslandAgent } = await import("./ds-island.js");
      const { browserEnv } = await import("./motion.js");
      const el = document.querySelector(sel);
      setIslandAgent(el, a, browserEnv());
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const t = el.querySelector(".ds-island__w:not([data-reserve]):not([data-leaving])");
      const y = t.getBoundingClientRect().top;
      setIslandAgent(el, b, browserEnv());
      return [y, t.getBoundingClientRect().top];
    }, [isl, agentOf("waiting", { words: UK }), agentOf("stopped", { words: UK })]);
    assert.ok(Math.abs(y2 - y1) <= 1, `новий рух веде з поміряного місця: ${y1} → ${y2}`);
  },
  async "island-chips"(page, m) {
    const isl = at("island-chips", ".ds-island");
    const chipsOf = (labels, chipsLabel) => agentOf("done", { chips: labels.map((label) => ({ label })), chipsLabel });
    const box = () => page.$eval(isl, (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const [w0] = await box();
    await setIsland(page, isl, chipsOf(["Home", "Budgets", "Taxes"], "Changed 3 pages"));
    const chips = await page.$$eval(`${isl} .ds-chip`, (els) => els.map((el) => el.getAnimations().map((a) => ({
      props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)).sort(),
      duration: a.effect.getTiming().duration, delay: a.effect.getTiming().delay, easing: a.effect.getTiming().easing.replace(/\s/g, "") }))));
    assert.deepEqual(chips, [0, 1, 2].map((i) => [{ props: ["opacity", "transform"], duration: DURATIONS[m.enter.d] * SLOW,
      delay: i * 24 * SLOW, easing: cssCurve(m.enter.ease).replace(/\s/g, "") }]), "кожен чип підіймається по черзі, крок 24 мс");
    await settle(page, isl);
    /* Договір із полотном (запас під рамкою прототипу статичний): рядок чипів заввишки з --ds-h-island-chips і завжди в
       один рядок — зайві прокручуються вбік; острівець у done — рядок + рядок чипів; чипи не розширюють острівець (М7). */
    const many = ["Home", "Budgets", "Taxes", "Reports", "Settings", "Profile", "Billing", "Help"];
    await setIsland(page, isl, chipsOf(many, "Changed 8 pages"));
    const tok = (name) => page.evaluate((n) => { const d = document.createElement("div"); d.style.height = `var(${n})`;
      document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; }, name);
    const [rowH, chipsH] = [await tok("--ds-h-island"), await tok("--ds-h-island-chips")];
    assert.deepEqual(await page.$eval(`${isl} > .ds-island__chips`, (el) => [Math.round(el.getBoundingClientRect().height),
      el.scrollHeight <= el.clientHeight, el.scrollWidth > el.clientWidth]), [chipsH, true, true],
    "рядок чипів заввишки з --ds-h-island-chips, в один рядок; зайві — прокруткою вбік");
    assert.deepEqual(await box(), [w0, rowH + chipsH], "острівець у done: та сама ширина, висота — рядок + рядок чипів");
    await setIsland(page, isl, chipsOf(["Home"], "Changed 1 page"));
    assert.deepEqual(await anims(page, isl), [], "done → done: заміна одразу");
    await setIsland(page, isl, agentOf("working"));
    expectPhase(await anims(page, `${isl} > .ds-island__chips[data-leaving]`), m, "exit");
    await settle(page, isl);
    assert.equal(await page.locator(`${isl} .ds-island__chips`).count(), 0, "чипи пішли разом і зникли");
  },
  async "number-scrub"(page) {
    const s = at("number-scrub"), axis = `${s} .ds-num__axis >> nth=0`, input = `${s} .ds-num__input >> nth=0`;
    const value = () => page.inputValue(input);
    const logged = () => page.getAttribute(s, "data-g-log");
    const b = await page.locator(axis).boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 4, y);
    assert.equal(await value(), "120", "до порогу 4 px — ще не жест (М9)");
    await page.mouse.move(x + 9, y);
    assert.equal(await value(), "123", "3 px — крок, значення за вказівником 1:1");
    assert.deepEqual(await anims(page, s), [], "нічого не анімується");
    await page.keyboard.down("Shift");
    await page.mouse.move(x + 12, y);
    assert.equal(await value(), "160", "Shift — × 10");
    await page.keyboard.up("Shift");
    await page.keyboard.press("Escape");
    assert.equal(await value(), "120", "Esc повертає початкове");
    await page.mouse.up();
    assert.equal(await logged(), "cancel:120", "і нічого не пише (М9)");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 30, y);
    await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })), `${s} .ds-num__axis`);
    assert.equal(await value(), "120", "pointercancel повертає початкове (сьогодні застосунок зберігає — свідома зміна)");
    assert.equal(await logged(), "cancel:120");
    await page.mouse.up();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 18, y);
    await page.mouse.up();
    assert.deepEqual([await value(), await logged()], ["126", "commit:126"], "відпускання пише один раз");
    await page.focus(input);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Shift+ArrowDown");
    assert.deepEqual([await value(), await logged()], ["117", "commit:117"], "↑ ↓ — крок, Shift × 10");
    assert.deepEqual(await anims(page, s), [], "від клавіш — стрибком (М3)");
    await page.mouse.click(x, y);
    assert.equal(await page.evaluate(() => document.activeElement.className), "ds-num__input", "натиск без руху — фокус у поле");
  },
  async "number-changed"(page) {
    const s = at("number-changed");
    await page.click('[data-replay="number-changed"]');
    assert.equal(await page.locator(`${s} .ds-num--changed .ds-num__mark[role="img"]`).count(), 1, "змінено — ще й міткою з підписом (М11)");
    assert.equal(await page.locator(`${s} .ds-tokf .ds-badge`).count(), 1);
    assert.deepEqual(await anims(page, s), [], "мітка й бейдж — одразу");
  },
  async "comment-new"(page, m) {
    const card = at("comment-new", ".ds-cmt"), ink = () => page.$eval(`${card} .ds-bubble`, (b) => b.classList.contains("ds-bubble--ink"));
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 1, "нова — ще й бейджем (М11)");
    assert.equal(await ink(), true, "номер нової — чорнилом");
    await page.click(`${card} .ds-cmt__text`);
    const list = await anims(page, card);
    expectPhase(list, m, "exit");
    assert.equal(list.length, 2, "гаснуть двоє: шар «нове» і чорнило номера");
    assert.equal(await ink(), false, "номер переходить у папір");
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 0, "бейдж знято одразу");
    assert.equal(await page.$eval(card, (c) => c.hasAttribute("data-new")), false);
  },
  async "comment-resolve"(page, m) {
    const s = at("comment-resolve"), btn = (id) => `${s} [data-g-id="${id}"]`, card = (id) => `${s} [data-cmt="${id}"]`;
    await page.click(btn("mc1"));
    const moved = await anims(page, s);
    expectPhase(moved, m, "enter");
    assert.ok(moved.length >= 2 && moved.every((a) => a.props.includes("transform")), "картка й сусіди переїжджають FLIP");
    assert.equal(await page.$eval(card("mc1"), (c) => c.classList.contains("ds-cmt--resolved")), true);
    await settle(page, s);
    await page.focus(btn("mc1"));
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, s), m, "enter");
    await settle(page, s);
    /* М4: перерваний FLIP веде з видимого місця. */
    const [y1, y2] = await page.evaluate(async ([b, c]) => {
      document.querySelector(b).click();
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const y = document.querySelector(c).getBoundingClientRect().top;
      document.querySelector(b).click();
      return [y, document.querySelector(c).getBoundingClientRect().top];
    }, [btn("mc2"), card("mc2")]);
    assert.ok(Math.abs(y2 - y1) <= 1, `новий FLIP веде з поміряного місця: ${y1} → ${y2}`);
  },
  async "comment-reply"(page, m) {
    const s = at("comment-reply");
    await page.click(`${s} [data-g-act="reply"]`);
    const last = `${s} .ds-cmt__reply:last-child`;
    assert.equal(await page.getAttribute(last, "data-reply"), "mr2");
    const list = await anims(page, last);
    expectPhase(list, m, "enter");
    assert.ok(list.some((a) => a.props.includes("transform")) && list.some((a) => a.props.includes("opacity")), "відповідь підіймається й проявляється");
  },
  async "reply-open"(page, m) {
    const field = at("reply-open", '[data-reply-for="team"]'), ta = `${field} .ds-reply__ta`;
    const open = () => page.$eval(field, (f) => f.hasAttribute("data-open"));
    const height = () => page.$eval(ta, (t) => t.getBoundingClientRect().height);
    const h0 = await height();
    await page.click(ta);
    expectPhase(await anims(page, field), m, "enter");
    assert.equal(await open(), true);
    await settle(page, field);
    assert.ok(await height() - h0 >= 30, `відкрите — три рядки: ${h0} → ${await height()}`);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, field), m, "exit");
    assert.equal(await open(), false, "порожнє поле Esc закриває");
    await settle(page, field);
    await page.focus(ta);
    expectPhase(await anims(page, field), m, "enter");
  },
};

/** Стани острівця → пози марки: таблиця спеки 3.2 (марка v4). */
const MARK_OF = { idle: "idle", reading: "scan", thinking: "think", working: "work", checking: "search", finishing: "write",
  editing: "fix", waiting: "ask", done: "done", stopped: "error", off: "off" };
const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const UK = { idle: "Агент", reading: "Читає", thinking: "Думає", working: "Працює", checking: "Перевіряє", finishing: "Завершує",
  editing: "Редагує", waiting: "Чекає", done: "Готово", stopped: "Зупинено", off: "Вимкнено" };
const LIVE = Object.fromEntries(Object.keys(WORDS).map((k) => [k, `Agent: ${WORDS[k].toLowerCase()} (live)`]));
const agentOf = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: LIVE[state], ...more });

/** Змінити агента острівця в сторінці тим самим контролером, що й застосунок. */
const setIsland = (page, sel, agent) => page.evaluate(async ([s, a]) => {
  const { setIslandAgent } = await import("./ds-island.js");
  const { browserEnv } = await import("./motion.js");
  setIslandAgent(document.querySelector(s), a, browserEnv());
}, [sel, agent]);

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

/* ───── 2b: менше руху ───── */
test("менше руху (М10), партія 2b: слово острівця й чипи, нова відповідь — лише згасання; вирішена картка стрибає й проявляється кроком 1", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still);
  const isl = at("island-status", ".ds-island");
  await setIsland(page, isl, agentOf("done", { chips: [{ label: "Home" }], chipsLabel: "Changed 1 page" }));
  const swap = await anims(page, isl);
  assert.ok(swap.length >= 3 && swap.every((a) => a.props.every((p) => p === "opacity")) && flat(swap), "острівець: перехресне згасання й чипи без підйому");
  await page.click(at("comment-reply", '[data-g-act="reply"]'));
  const reply = await anims(page, at("comment-reply", ".ds-cmt__reply:last-child"));
  assert.ok(reply.length === 1 && reply[0].props.every((p) => p === "opacity"), "відповідь лише проявляється");
  await page.click(at("comment-resolve", '[data-g-id="mc1"]'));
  const moved = await anims(page, at("comment-resolve"));
  assert.ok(moved.length >= 2 && moved.every((a) => a.props.every((p) => p === "opacity") && a.duration === DURATIONS[1] * SLOW), "стрибок і згасання кроку 1 (fadeMoved)");
  assert.deepEqual(errors, []);
  await page.close();
});

test("менше руху (М10), піни: поле відповіді відкривається й закривається стрибком", async () => {
  const { page, errors } = await open({ reduced: true });
  const field = at("reply-open", '[data-reply-for="team"]');
  await page.click(`${field} .ds-reply__ta`);
  assert.equal(await page.$eval(field, (f) => f.hasAttribute("data-open")), true);
  assert.deepEqual(await anims(page, field), [], "відкриття — стрибок");
  await page.keyboard.press("Escape");
  assert.deepEqual(await anims(page, field), [], "закриття — стрибок");
  assert.deepEqual(errors, []);
  await page.close();
});
