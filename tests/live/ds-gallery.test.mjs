/**
 * Вітрина дизайн-системи Visual v2 у браузері (спека компонентів, 6–7): сторінка `app/ds.html` піднімається будь-яким
 * статичним сервером — тут `tests/live/_ds-static.mjs`, без `serve.py` і без `~/.deai`. Перевіряє: усі випадки намальовано, без
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє лише маркер;
 * примус стану змінює вигляд; «менше руху» (системне і перемикач вітрини) обнуляє `--ds-move`. Партія 1b: меню, тултіп,
 * тост, діалог і палітра — клавіатура, фокус, час (підроблений годинник `page.clock`), «менше руху».
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55100;

let server, browser, base;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  base = server.base;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}/ds.html`);
  await page.waitForFunction((n) => document.querySelectorAll("[data-case]").length === n, CASES.length);
  return { page, errors };
}

test("усі випадки намальовано, у консолі чисто", async () => {
  const { page, errors } = await open();
  assert.equal(await page.locator("[data-case]").count(), CASES.length);
  assert.equal(await page.locator("[data-case] .ds-btn").first().isVisible(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("шрифт: Inter під власною назвою «Deai Inter» завантажено з app/fonts, компоненти ним пишуть", async () => {
  const { page } = await open();
  /* `fonts.check` каже true і для назви, якої в наборі немає зовсім, — тож шукаємо саму гарнітуру та її стан. */
  assert.deepEqual(await page.evaluate(async () => { await document.fonts.ready;
    return [...document.fonts].filter((f) => f.family.replace(/"/g, "") === "Deai Inter").map((f) => f.status); }), ["loaded"]);
  assert.match(await page.locator("[data-case] .ds-btn").first().evaluate((el) => getComputedStyle(el).fontFamily), /^"Deai Inter",/);
  await page.close();
});

test("сегмент: → обирає наступний, повз вимкнений; бігунок стрибає (клавіші — М3); фокус іде за вибором", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  await seg.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await seg.locator('[aria-checked="true"]').getAttribute("data-value"), "overview");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), "overview");
  const [moving, transform, want] = await seg.evaluate((el) => {
    const t = el.querySelector(".ds-seg__thumb");
    return [t.getAnimations().length, t.style.transform, `translateX(${el.querySelector('[aria-checked="true"]').offsetLeft}px)`];
  });
  assert.equal(moving, 0, "від клавіші бігунок не анімується");
  assert.equal(transform, want, "і одразу стоїть під обраним пунктом");
  const why = page.locator('[data-case] .ds-seg:has(.ds-seg__why)').first();
  await why.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await why.locator('[aria-checked="true"]').getAttribute("data-value"), "flow", "вимкнений «overview» пропущено");
  await page.close();
});

test("бігунок іде за розміром пунктів: пізній шрифт, інша мова", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  await seg.evaluate((el) => {
    el.querySelector('[data-value="flow"] span').textContent = "Потік даних сторінки";
    el.querySelector('[aria-checked="true"] span').textContent = "Розкладка";
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const [left, width, wantLeft, wantWidth] = await seg.evaluate((el) => {
    const t = el.querySelector(".ds-seg__thumb");
    const b = el.querySelector('[aria-checked="true"]');
    return [t.style.transform, t.style.width, `translateX(${b.offsetLeft}px)`, `${b.offsetWidth}px`];
  });
  assert.deepEqual([left, width], [wantLeft, wantWidth]);
  await page.close();
});

test("простір 4 міняє маркер вікна, а основну кнопку — ні (акцент Mono, рішення власника 01.12.2026)", async () => {
  const { page } = await open();
  const primary = () => page.locator("[data-case] .ds-btn--primary").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const marker = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ds-marker").trim());
  const [p1, m1] = [await primary(), await marker()];
  await page.locator('#g-space [data-value="space-4"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-4");
  assert.equal(await primary(), p1, "акцент від простору не залежить");
  assert.notEqual(await marker(), m1, "маркер — колір простору");
  await page.close();
});

test("примус стану змінює вигляд (hover ≠ спокій)", async () => {
  const { page } = await open();
  const look = (i) => page.locator(`[data-case="${i}"] .ds-btn, [data-case="${i}"] > .ds-btn`).first()
    .evaluate((el) => getComputedStyle(el).backgroundImage);
  const rest = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "rest");
  const hover = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "hover");
  assert.notEqual(await look(hover), await look(rest));
  await page.close();
});

const move = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ds-move").trim());
const motion = (page, value) => page.locator(`#g-motion [data-value="${value}"]`).click();

test("рух: «No movement» обнуляє `--ds-move`, «Normal» повертає токен", async () => {
  const { page } = await open();
  assert.equal(await move(page), "1");
  await motion(page, "still");
  assert.equal(await move(page), "0");
  await motion(page, "normal");
  assert.equal(await move(page), "1");
  await page.close();
});

test("системне «менше руху»: `--ds-move` = 0, і перемикач вітрини його не перебиває", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  assert.equal(await move(page), "0");
  await motion(page, "slow");
  await motion(page, "normal");
  assert.equal(await move(page), "0");
  await page.close();
});

/* ───── Партія 1b: оверлеї ───── */

/** Сторінка з підробленим годинником, зупиненим після завантаження: таймери йдуть лише від `page.clock.runFor`. */
async function openPaused() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.clock.install();
  await page.goto(`${base}/ds.html`);
  await page.locator("#g-out").waitFor({ state: "attached" });
  await page.locator("#g-menu-btn").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);   // справжня пауза: подія прокрутки ховає тултіп — нехай пройде до наведення
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  return page;
}
const activeName = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a.querySelector?.(".ds-menu__label")?.firstChild?.textContent ?? a.id;
});
const isOpen = (page, id) => page.evaluate((x) => document.getElementById(x).matches(":popover-open, :modal"), id);

test("меню: APG — ↓ відкриває на першому, по колу, End, літера, вимкнений не виконується, Enter, ↑ на останньому, Esc повертає фокус", async () => {
  const { page, errors } = await open();
  const btn = page.locator("#g-menu-btn");
  const inMenu = () => page.waitForFunction(() => document.getElementById("g-menu").contains(document.activeElement));
  await btn.focus();
  await page.keyboard.press("ArrowDown");
  await inMenu();
  assert.equal(await btn.getAttribute("aria-expanded"), "true");
  assert.equal(await activeName(page), "Rename");
  const [m, t, vh] = await page.evaluate(() => [document.getElementById("g-menu").getBoundingClientRect().toJSON(),
    document.getElementById("g-menu-btn").getBoundingClientRect().toJSON(), innerHeight]);
  assert.ok(m.top >= 8 && m.bottom <= vh - 8, "меню в межах вікна");
  assert.ok(m.bottom <= t.top || m.top >= t.bottom, "меню не накриває кнопку");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeName(page), "Duplicate");
  await page.keyboard.press("End");
  assert.equal(await activeName(page), "Delete");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeName(page), "Rename", "по колу");
  await page.keyboard.press("p");
  assert.equal(await activeName(page), "Publish", "перша літера");
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(page, "g-menu"), true, "вимкнений пункт не виконується й меню не закриває");
  await page.keyboard.press("s");
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(page, "g-menu"), false);
  assert.equal(await page.locator("#g-out").textContent(), "Menu: grid false");
  assert.equal(await page.locator('#g-menu [data-value="grid"]').getAttribute("aria-checked"), "false");
  assert.equal(await activeName(page), "g-menu-btn", "після вибору фокус — на кнопці");
  assert.equal(await btn.getAttribute("aria-expanded"), "false");
  await page.keyboard.press("ArrowUp");
  await inMenu();
  assert.equal(await activeName(page), "Delete", "↑ відкриває на останньому");
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(page, "g-menu"), false);
  assert.equal(await activeName(page), "g-menu-btn", "Esc повертає фокус на кнопку");
  assert.deepEqual(errors, []);
  await page.close();
});

test("тултіп: перший показ через 500 мс, сусідній — одразу, «тепла» група 300 мс, Esc ховає, обрізана назва — повністю", async () => {
  const page = await openPaused();
  const tip = () => page.evaluate(() => {
    const el = document.querySelector(".ds-tip[popover]");
    return el.matches(":popover-open") ? el.textContent : null;
  });
  await page.locator("#g-tip-btn").hover();
  await page.clock.runFor(400);
  assert.equal(await tip(), null, "ще рано");
  await page.clock.runFor(150);
  assert.equal(await tip(), "InspectI");
  await page.locator("#g-trunc").hover();
  assert.equal(await tip(), "Quarterly budget review — final numbers for the board", "сусід — одразу, обрізаний текст — повністю");
  await page.mouse.move(5, 300);
  assert.equal(await tip(), null);
  await page.clock.runFor(200);
  await page.locator("#g-tip-btn").hover();
  assert.equal(await tip(), "InspectI", "через 200 мс група ще тепла");
  await page.keyboard.press("Escape");
  assert.equal(await tip(), null, "Esc ховає");
  await page.mouse.move(5, 300);
  await page.clock.runFor(400);
  await page.locator("#g-tip-btn").hover();
  assert.equal(await tip(), null, "через 400 мс група холодна — знову затримка");
  await page.clock.runFor(550);
  assert.equal(await tip(), "InspectI");
  await page.close();
});

test("тост: жива область role=status; живе 4 с, пауза під курсором; дія виконується й ховає; новий замінює старий", async () => {
  const page = await openPaused();
  const host = page.locator("#g-toasts");
  const toast = host.locator(".ds-toast");
  assert.equal(await host.getAttribute("role"), "status");
  await page.locator("#g-toast-btn").click();
  assert.equal(await toast.count(), 1);
  await page.clock.runFor(3500);
  assert.equal(await toast.count(), 1, "ще живий");
  await toast.hover();
  await page.clock.runFor(5000);
  await page.waitForTimeout(400);   // справжній час: якби тост зникав, його згасання (WAAPI) вже скінчилося б
  assert.equal(await toast.count(), 1, "пауза, поки курсор над тостом");
  await page.mouse.move(5, 5);
  await page.clock.runFor(600);
  await toast.waitFor({ state: "detached" });
  await page.locator("#g-toast-act").click();
  await host.locator('[data-ds-toast="action"]').click();
  await toast.waitFor({ state: "detached" });
  assert.equal(await page.locator("#g-out").textContent(), "Toast: undo");
  await page.locator("#g-toast-btn").click();
  await page.locator("#g-toast-act").click();
  assert.equal(await toast.count(), 1, "один на екрані");
  assert.equal(await host.locator(".ds-toast__text").textContent(), "Page deleted");
  await page.close();
});

test("діалог: модальний, фокус не тікає на сторінку, Esc → null і фокус назад; дія повертає своє значення", async () => {
  const { page, errors } = await open();
  const out = (text) => page.waitForFunction((x) => document.getElementById("g-out").textContent === x, text);
  await page.locator("#g-dialog-btn").click();
  await page.waitForFunction(() => document.getElementById("g-dialog").matches(":modal"));
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => {
      const a = document.activeElement;
      return a === document.body || document.getElementById("g-dialog").contains(a);
    }), true, "фокус не потрапляє на сторінку під діалогом");
  }
  await page.keyboard.press("Escape");
  await out("Dialog: null");
  assert.equal(await activeName(page), "g-dialog-btn", "фокус — назад ініціатору");
  await page.locator("#g-dialog-btn").click();
  await page.locator('#g-dialog [data-ds-value="delete"]').click();
  await out("Dialog: delete");
  assert.deepEqual(errors, []);
  await page.close();
});

test("палітра: ⌘K — фокус у полі; ↓ ↑ ведуть activedescendant і підсвітку по колу, стрибком; фільтр; Enter запускає; Esc — фокус назад", async () => {
  const { page, errors } = await open();
  const modal = () => page.waitForFunction(() => document.getElementById("g-pal-dialog").matches(":modal"));
  const state = () => page.evaluate(() => {
    const input = document.querySelector("#g-pal-dialog .ds-pal__input");
    const o = document.getElementById(input.getAttribute("aria-activedescendant"));
    const other = document.querySelector('#g-pal-dialog [role="option"][aria-selected="false"]');
    return { label: o.querySelector(".ds-pal__label").textContent, selected: o.getAttribute("aria-selected"),
      lit: getComputedStyle(o).backgroundColor !== getComputedStyle(other).backgroundColor,
      moving: document.querySelector("#g-pal-dialog .ds-pal__list").getAnimations({ subtree: true }).length };
  });
  await page.keyboard.press("ControlOrMeta+k");
  await modal();
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("ds-pal__input")), true);
  let s = await state();
  assert.deepEqual([s.label, s.selected, s.lit], ["Flow", "true", true]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  s = await state();
  assert.deepEqual([s.label, s.selected, s.lit, s.moving], ["Overview", "true", true, 0], "підсвічено обраний рядок, нічого не їде (М3)");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowUp");
  assert.equal((await state()).label, "Publish", "по колу вгору");
  await page.keyboard.type("dup");
  assert.equal(await page.locator("#g-pal-dialog [role=option]").count(), 1);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("g-out").textContent === "Palette: duplicate");
  assert.equal(await isOpen(page, "g-pal-dialog"), false);
  await page.locator("#g-pal-btn").click();
  await modal();
  assert.equal(await page.locator("#g-pal-dialog .ds-pal__input").inputValue(), "", "знову відкривається з порожнім запитом");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("g-pal-dialog").open);
  assert.equal(await activeName(page), "g-pal-btn", "Esc — фокус назад");
  assert.deepEqual(errors, []);
  await page.close();
});

test("менше руху: меню з'являється без зсуву (лише згасання); у звичайному режимі — з'їжджає на 4 px", async () => {
  const shifts = async (opts) => {
    const { page } = await open(opts);
    await page.locator("#g-menu-btn").click();
    const t = await page.evaluate(() => document.getElementById("g-menu").getAnimations()
      .flatMap((a) => a.effect.getKeyframes()).map((k) => k.transform).filter((x) => x && x !== "none"));
    await page.close();
    return t;
  };
  assert.ok((await shifts()).some((x) => /-4px/.test(x)), "звичайний рух: є зсув");
  assert.deepEqual((await shifts({ reducedMotion: "reduce" })).filter((x) => !/^translateY\(0px\)$/.test(x)), [], "менше руху: зсуву немає");
});

test("поле відповіді (спека пінів 3.3): Ctrl+↵ надсилає й очищає; Esc із чернеткою лише знімає фокус, порожнє закриває; «Скасувати»; росте до 8 рядків; агентові — Enter", async () => {
  const { page, errors } = await open();
  const team = '#m-reply-open [data-reply-for="team"]', agent = '#m-reply-open [data-reply-for="agent"]';
  const ta = (f) => `${f} .ds-reply__ta`, sendBtn = (f) => `${f} [data-reply-act="send"]`;
  const log = () => page.getAttribute("#m-reply-open", "data-g-log");
  const forget = () => page.$eval("#m-reply-open", (s) => { delete s.dataset.gLog; });
  const isOpen = (f) => page.$eval(f, (x) => x.hasAttribute("data-open"));
  const focused = () => page.evaluate(() => document.activeElement.classList.contains("ds-reply__ta"));
  const height = (f) => page.$eval(ta(f), (t) => t.getBoundingClientRect().height);

  await page.click(ta(team));
  assert.equal(await isOpen(team), true, "фокус відкриває");
  assert.equal(await page.isDisabled(sendBtn(team)), true, "порожнє — «Надіслати» вимкнена");
  await page.keyboard.type("Sticky only on desktop");
  assert.equal(await page.isDisabled(sendBtn(team)), false);
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue(ta(team)), "Sticky only on desktop\n", "Enter у полі команди — новий рядок");
  await page.keyboard.press("Control+Enter");
  assert.equal(await log(), "send:team:Sticky only on desktop", "надіслано обрізаний текст");
  assert.equal(await page.inputValue(ta(team)), "");
  assert.equal(await isOpen(team), false, "прийняте — поле очищене й закрите");

  await page.click(ta(team));
  await page.keyboard.type("Draft");
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue(ta(team)), "Draft", "Esc із текстом — чернетка лишається");
  assert.equal(await isOpen(team), true, "чернетка тримає поле відкритим");
  assert.equal(await focused(), false, "фокус знято");
  await forget();
  await page.click(`${team} [data-reply-act="cancel"]`);
  assert.equal(await log(), "cancel:team");
  assert.equal(await page.inputValue(ta(team)), "");
  assert.equal(await isOpen(team), false, "«Скасувати» очищає й закриває");
  await forget();
  await page.click(ta(team));
  await page.keyboard.press("Escape");
  assert.equal(await log(), "cancel:team", "Esc у порожньому — як «Скасувати»");
  assert.equal(await isOpen(team), false);

  await page.click(ta(team));
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Enter");
  assert.ok(Math.abs(await height(team) - (6 * 18 + 14)) <= 1, `шість рядків: ${await height(team)}`);
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Enter");
  assert.ok(Math.abs(await height(team) - (8 * 18 + 14)) <= 1, `не вище восьми: ${await height(team)}`);
  assert.equal(await page.$eval(ta(team), (t) => t.hasAttribute("data-scroll")), true, "далі — прокрутка");
  assert.equal(await page.isDisabled(sendBtn(team)), true, "самі переноси — не текст");
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(team), false);

  await page.click(ta(agent));
  await page.keyboard.type("1024");
  await page.keyboard.press("Shift+Enter");
  assert.equal(await page.inputValue(ta(agent)), "1024\n", "Shift+Enter — новий рядок");
  await page.keyboard.press("Enter");
  assert.equal(await log(), "send:agent:1024", "агентові — Enter");
  assert.deepEqual(errors, []);
  await page.close();
});

/* Острівець 2c: край рядка чипів гасне лише тоді, коли за ним сховано чип. Ширину острівця задає розпірка в слоті
   інструментів: спершу міряємо переповнення, потім ставимо рівно 5 px (менше за поле рядка, 12 px). */
test("острівець 2c: майже вміщений рядок чипів — без згасань; довгий — гасне лише там, де сховано чип", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { islandHTML, attachIsland } = await import("./ds-island.js");
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0";
    document.body.append(host);
    const chips = Array.from({ length: 8 }, (_, i) => ({ label: `Page ${i + 1}` }));
    const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const make = async (w, n) => {
      host.innerHTML = islandHTML({ agent: { state: "done", words: { idle: "Agent", done: "Done" }, name: "Agent", live: "Agent: Done" },
        toolsHTML: `<span style="display:inline-block;width:${w}px"></span>`, chips: chips.slice(0, n), chipsLabel: "Changed pages" });
      attachIsland(host.firstElementChild);
      await frame();
      return host.querySelector(".ds-island__chips");
    };
    const state = (row) => ({ more: row.getAttribute("data-ds-more"), mask: getComputedStyle(row).maskImage });
    const scroll = async (row, x) => { row.scrollLeft = x; await frame(); return state(row); };
    let row = await make(100, 2);
    const w = 100 + (row.scrollWidth - row.clientWidth) - 5;
    row = await make(w, 2);
    const near = { over: row.scrollWidth - row.clientWidth, ...state(row) };
    const nearEnd = await scroll(row, 1e6);
    row = await make(100, 8);
    const rest = state(row);
    const mid = await scroll(row, 40);
    const end = await scroll(row, 1e6);
    host.remove();
    return { near, nearEnd, rest, mid, end };
  });
  assert.equal(r.near.over, 5, "калібрування: рядок переповнений рівно на 5 px");
  assert.deepEqual([r.near.more, r.near.mask], [null, "none"], "майже вміщений рядок у спокої — без згасань, рамка останнього чипа ціла");
  assert.deepEqual([r.nearEnd.more, r.nearEnd.mask], [null, "none"], "і прокручений до кінця — теж без згасань");
  assert.equal(r.rest.more, "end", "довгий рядок у спокої — гасне кінець");
  assert.equal(r.mid.more, "start end", "посередині — обидва краї");
  assert.equal(r.end.more, "start", "у кінці — гасне початок");
  /* Котрий край гасне — за прозорою зупинкою маски: на початку градієнта — початок, у кінці — кінець. */
  const T = "rgba(0, 0, 0, 0)";
  const edges = (m) => [m.startsWith(`linear-gradient(to right, ${T},`), m.endsWith(`, ${T})`)];
  assert.deepEqual(edges(r.rest.mask), [false, true], "у спокої маска гасить лише кінець");
  assert.deepEqual(edges(r.mid.mask), [true, true], "посередині — обидва краї");
  assert.deepEqual(edges(r.end.mask), [true, false], "у кінці — лише початок");
  assert.deepEqual(errors, []);
  await page.close();
});

/* Острівець 2c: тон вибраного стану (ICONS.md, ds.css `--_tint`) — лише власна іконка елемента: рядок поточної сторінки,
   вибраний сегмент, натиснута кнопка. Шеврон рядка й іконки його кнопок дій (вкладені глибше) не тоне. */
test("тон вибраного стану: власна іконка рядка, сегмента й кнопки тоне; шеврон і дії рядка — ні", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { rowHTML } = await import("./ds-row.js");
    const { buttonHTML } = await import("./ds-button.js");
    const { segmentHTML } = await import("./ds-segment.js");
    const host = document.createElement("div");
    host.innerHTML = rowHTML({ name: "Budgets", icon: "page", chevron: "closed", chevronLabel: "Expand", selected: true,
      actions: [{ label: "Page actions", icon: "dots" }] })
      + buttonHTML({ label: "Freeze", icon: "freeze", iconOnly: true, pressed: true })
      + buttonHTML({ label: "Comments", icon: "comment", iconOnly: true })
      + segmentHTML({ label: "View", items: [{ value: "a", label: "Desktop", icon: "desktop" }, { value: "b", label: "Mobile", icon: "mobile" }], value: "a" });
    document.body.append(host);
    const fill = (sel) => getComputedStyle(host.querySelector(sel)).fill;
    const out = {
      row: fill('.ds-row[aria-current="page"]>.ico'), chev: fill(".ds-row__chev .ico"), act: fill(".ds-row__acts .ico"),
      pressed: fill('.ds-btn[aria-pressed="true"]>.ico'), plain: fill('.ds-btn:not([aria-pressed]):not(.ds-row__acts .ds-btn)>.ico'),
      seg: fill('.ds-seg__item[aria-checked="true"]>.ico'), segOff: fill('.ds-seg__item[aria-checked="false"]>.ico'),
    };
    host.remove();
    return out;
  });
  for (const k of ["row", "pressed", "seg"]) assert.notEqual(r[k], "none", `${k}: тіло іконки має тонути`);
  for (const k of ["chev", "act", "plain", "segOff"]) assert.equal(r[k], "none", `${k}: тон лише для власної іконки вибраного елемента`);
  assert.deepEqual(errors, []);
  await page.close();
});

/* Острівець 2c після ревʼю: шлях застосунку. Острівець монтується без чипів (`app.js` — у спокої), `done` вставляє рядок
   через `setIslandAgent`, а `done` → `done` його замінює. Обидва рядки стежать і за розміром (ResizeObserver), а не лише
   за прокруткою: острівець поширшав — згасання зникає без жодного scroll. */
test("острівець 2c: setIslandAgent вставляє й замінює рядок чипів, що стежить за розміром (ResizeObserver)", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { islandHTML, attachIsland, setIslandAgent } = await import("./ds-island.js");
    const { browserEnv } = await import("./motion.js");
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0";
    document.body.append(host);
    const words = { idle: "Agent", working: "Working", done: "Done" };
    const agent = (state, chips = []) => ({ state, words, name: "Agent", live: `Agent: ${words[state]}`, chips, chipsLabel: "Changed pages" });
    const pages = (p) => Array.from({ length: 8 }, (_, i) => ({ label: `${p} ${i + 1}` }));
    const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    host.innerHTML = islandHTML({ agent: agent("working"), toolsHTML: '<span data-spacer style="display:inline-block;width:100px"></span>' });
    const island = host.firstElementChild;
    const spacer = host.querySelector("[data-spacer]");
    attachIsland(island);
    const more = () => island.querySelector(":scope > .ds-island__chips:not([data-leaving])").getAttribute("data-ds-more");
    const width = async (w) => { spacer.style.width = `${w}px`; await frame(); return more(); };
    setIslandAgent(island, agent("done", pages("Page")), browserEnv());
    await frame();
    const inserted = more();
    const wide = await width(2000);
    const narrow = await width(100);
    setIslandAgent(island, agent("done", pages("Screen")), browserEnv());
    await frame();
    const replaced = more();
    const replacedWide = await width(2000);
    host.remove();
    return { inserted, wide, narrow, replaced, replacedWide };
  });
  assert.equal(r.inserted, "end", "вставлений рядок (прихід done) стежить: гасне кінець");
  assert.equal(r.wide, null, "острівець поширшав без прокрутки — ResizeObserver зняв згасання");
  assert.equal(r.narrow, "end", "звузився — згасання повернулось");
  assert.equal(r.replaced, "end", "замінений рядок (done → done) теж стежить");
  assert.equal(r.replacedWide, null, "і за розміром теж");
  assert.deepEqual(errors, []);
  await page.close();
});

/* Пункт 11 черги острівця: `setIslandAgent` ідемпотентний щодо чипів. Застосунок перемальовує острівець на будь-яку зміну
   моделі (бейдж, натиснута пігулка, крапка, «+»); у `done` той самий набір чипів і підпис не перестворюють рядок —
   прокрутка, фокус чипа й `data-ds-more` лишаються, а рядок під наглядом. Інші чипи — навіть ті самі підписи з іншими
   `data-val` (інша сторінка з тією самою назвою) — чи інший підпис рядка: новий рядок з початку. Чипи — форми застосунку
   (`changedChips`: `data-act="page" data-val=…`). */
test("острівець: ті самі чипи й підпис — рядок лишається з прокруткою й фокусом; інші — новий рядок з початку", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { islandHTML, attachIsland, setIslandAgent } = await import("./ds-island.js");
    const { browserEnv } = await import("./motion.js");
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0";
    document.body.append(host);
    const words = { idle: "Agent", working: "Working", done: "Done" };
    const pages = (label, id = label) => Array.from({ length: 8 }, (_, i) => ({ label: `${label} ${i + 1}`, icon: "page",
      attrs: `data-act="page" data-val="${id}-${i + 1}"` }));
    const agent = (state, chips = [], more = {}) => ({ state, words, name: "Agent", live: `Agent: ${words[state]}`, chips, chipsLabel: "Changed pages", ...more });
    const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const row = () => host.querySelector(".ds-island__chips:not([data-leaving])");
    const look = (was) => ({ same: row() === was, scroll: row().scrollLeft, more: row().getAttribute("data-ds-more") });
    const scrolled = async () => { const el = row(); el.scrollLeft = 40; await frame(); return el; };
    const tools = '<span style="display:inline-block;width:100px"></span>';
    const out = {};
    /* а) рядок вставив setIslandAgent (застосунок монтує острівець у спокої) */
    host.innerHTML = islandHTML({ agent: agent("working"), toolsHTML: tools });
    const island = host.firstElementChild;
    attachIsland(island);
    setIslandAgent(island, agent("done", pages("Page")), browserEnv());
    await frame();
    const chip = row().querySelectorAll(".ds-chip")[1];
    chip.focus();
    let was = await scrolled();
    setIslandAgent(island, agent("done", pages("Page"), { count: { text: 2, tone: "warn" }, pressed: true, alert: "Noticed" }), browserEnv());
    await frame();
    const pill = island.querySelector(".ds-island__pill");
    out.kept = { ...look(was), chip: row().querySelectorAll(".ds-chip")[1] === chip, focus: document.activeElement === chip,
      count: pill.querySelector(".ds-island__count").textContent, pressed: pill.getAttribute("aria-pressed"),
      alert: !!pill.querySelector(".ds-island__alert") };
    setIslandAgent(island, agent("done", pages("Page", "other")), browserEnv());
    await frame();
    out.otherIds = { ...look(was), val: row().querySelector(".ds-chip").getAttribute("data-val") };
    was = await scrolled();
    setIslandAgent(island, agent("done", pages("Screen")), browserEnv());
    await frame();
    out.changed = look(was);
    was = await scrolled();
    setIslandAgent(island, agent("done", pages("Screen"), { chipsLabel: "Changed 8 pages" }), browserEnv());
    await frame();
    out.relabeled = look(was);
    /* б) рядок намалював islandHTML, а викликач підключив його (`attachIsland`) */
    host.innerHTML = islandHTML({ agent: agent("done"), toolsHTML: tools, chips: pages("Page"), chipsLabel: "Changed pages" });
    attachIsland(host.firstElementChild);
    await frame();
    was = await scrolled();
    setIslandAgent(host.firstElementChild, agent("done", pages("Page"), { pressed: true }), browserEnv());
    await frame();
    out.first = look(was);
    /* в) рядок намалював islandHTML, і ніхто його не підключив: після setIslandAgent у done рядок під наглядом */
    host.innerHTML = islandHTML({ agent: agent("done"), toolsHTML: tools, chips: pages("Page"), chipsLabel: "Changed pages" });
    was = row();
    setIslandAgent(host.firstElementChild, agent("done", pages("Page"), { pressed: true }), browserEnv());
    await frame();
    out.unattached = look(was);
    host.remove();
    return out;
  });
  assert.deepEqual(r.kept, { same: true, scroll: 40, more: "start end", chip: true, focus: true, count: "2", pressed: "true", alert: true },
    "бейдж, пігулка й крапка оновились, а рядок, чипи, фокус, прокрутка й згасання — ті самі");
  assert.deepEqual(r.otherIds, { same: false, scroll: 0, more: "end", val: "other-1" },
    "ті самі назви, інші сторінки (data-val) — новий рядок: клік веде на нову сторінку");
  assert.deepEqual(r.changed, { same: false, scroll: 0, more: "end" }, "інші чипи — новий рядок з початку");
  assert.deepEqual(r.relabeled, { same: false, scroll: 0, more: "end" }, "інший підпис — теж новий рядок");
  assert.deepEqual(r.first, { same: true, scroll: 40, more: "start end" }, "рядок, який намалював islandHTML, теж лишається");
  assert.deepEqual(r.unattached, { same: true, scroll: 0, more: "end" }, "непідключений рядок лишається й стає під нагляд");
  assert.deepEqual(errors, []);
  await page.close();
});

/* ───── Етап B1: торець капсули, число «Зовні», перелив, чип-елемент — стани в справжньому браузері ───── */
const caseAt = (component, variant, state) => CASES.findIndex((c) => c.component === component && c.variant === variant && c.state === state);
const styleOf = (page, i, sel, props) => page.locator(`[data-case="${i}"] ${sel}`).first()
  .evaluate((el, ps) => { const cs = getComputedStyle(el); return Object.fromEntries(ps.map((p) => [p, cs.getPropertyValue(p)])); }, props);

test("B1 · торець: кільце фокуса ВСЕРЕДИНІ торця (відступ −4 px), темне на світлому й світле на порожньому «у черзі»; порожній — без заливки, з контуром", async () => {
  const { page, errors } = await open();
  const probe = (name) => page.evaluate((n) => { const d = document.createElement("i"); d.style.color = `var(${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, name);
  const filled = await styleOf(page, caseAt("island", "send", "focus"), '[data-island="send"]', ["outline-offset", "outline-width", "outline-color", "outline-style"]);
  assert.deepEqual([filled["outline-offset"], filled["outline-width"], filled["outline-style"]], ["-4px", "2px", "solid"]);
  assert.equal(filled["outline-color"], await probe("--ds-on-accent"), "кільце на світлому торці — темне");
  const queued = await styleOf(page, caseAt("island", "send", "queued-focus"), '[data-island="send"]', ["outline-color", "background-color", "box-shadow"]);
  assert.equal(queued["outline-color"], await probe("--ds-focus"), "кільце на порожньому торці — світле");
  assert.equal(queued["background-color"], "rgba(0, 0, 0, 0)", "порожній торець без заливки");
  assert.match(queued["box-shadow"], /1\.5px/, "контур 1,5 px");
  const rest = await styleOf(page, caseAt("island", "send", "rest"), '[data-island="send"]', ["border-top-right-radius", "border-top-left-radius", "height"]);
  assert.equal(rest.height, "32px");
  assert.equal(rest["border-top-left-radius"], "0px", "торець округлений лише справа");
  assert.notEqual(rest["border-top-right-radius"], "0px");
  assert.deepEqual(errors, []);
  await page.close();
});

test("B1 · капсула з торцем обрізає (overflow hidden), пігулка округлена лише зліва; торець праворуч від пігулки й до самого краю капсули", async () => {
  const { page } = await open();
  const i = caseAt("island", "send", "rest");
  const g = await page.locator(`[data-case="${i}"] .ds-island__agent`).evaluate((el) => {
    const r = el.getBoundingClientRect(), s = el.querySelector('[data-island="send"]').getBoundingClientRect(), p = el.querySelector(".ds-island__pill").getBoundingClientRect();
    return { overflow: getComputedStyle(el).overflow, pillRadius: getComputedStyle(el.querySelector(".ds-island__pill")).borderTopRightRadius, edge: Math.abs(r.right - s.right), after: s.left >= p.right - 0.5 };
  });
  assert.deepEqual([g.overflow, g.pillRadius, g.after], ["hidden", "0px", true]);
  assert.ok(g.edge <= 0.5, `торець до самого краю капсули: ${g.edge}`);
  await page.close();
});

test("B1 · число «Зовні»: нейтральний торець пігулки (--ds-press), нема кнопки й окремої підказки; пігулка без правого відступу", async () => {
  const { page } = await open();
  const i = caseAt("island", "tally", "rest");
  const r = await page.locator(`[data-case="${i}"]`).evaluate((cell) => {
    const t = cell.querySelector(".ds-island__tally"), pill = cell.querySelector(".ds-island__pill");
    const probe = document.createElement("i"); probe.style.background = "var(--ds-press)"; document.body.append(probe);
    const press = getComputedStyle(probe).backgroundColor; probe.remove();
    return { bg: getComputedStyle(t).backgroundColor, press, padRight: getComputedStyle(pill).paddingRight, inButton: !!t.closest("button"), buttons: cell.querySelectorAll(".ds-island__agent button").length, h: t.getBoundingClientRect().height, ph: pill.getBoundingClientRect().height };
  });
  assert.equal(r.bg, r.press);
  assert.deepEqual([r.padRight, r.inButton, r.buttons], ["0px", true, 1]);
  assert.equal(r.h, r.ph, "торець на всю висоту пігулки");
  await page.close();
});

test("B1 · перелив слова «у роботі»: градієнт у тексті, анімація `ds-island-shimmer`; під «менше руху» — рівний fg-2, анімації нема", async () => {
  const i = caseAt("island", "shimmer", "working");
  const live = await open();
  const w = `[data-case="${i}"] .ds-island__w--busy`;
  assert.deepEqual(await live.page.locator(w).evaluate((el) => { const cs = getComputedStyle(el); return [cs.animationName, cs.webkitBackgroundClip, cs.backgroundImage.startsWith("linear-gradient")]; }), ["ds-island-shimmer", "text", true]);
  assert.equal(await live.page.locator(w).evaluate((el) => el.textContent), "Working…");
  await live.page.close();
  const still = await open({ reducedMotion: "reduce" });
  const r = await still.page.locator(w).evaluate((el) => {
    const cs = getComputedStyle(el), probe = document.createElement("i"); probe.style.color = "var(--ds-fg-2)"; document.body.append(probe);
    const fg2 = getComputedStyle(probe).color; probe.remove();
    return { anim: cs.animationName, color: cs.color, fg2, image: cs.backgroundImage };
  });
  assert.deepEqual([r.anim, r.image], ["none", "none"]);
  assert.equal(r.color, r.fg2, "рівний колір fg-2");
  await still.page.close();
});

test("B1 · чип-елемент: «×» 24 px, зона натискання 28 px (точка за краєм кнопки на 2 px — ще вона, на 3 — уже ні), кільце фокуса ДС усередині", async () => {
  const { page } = await open();
  const i = caseAt("chip", "item", "rest");
  const r = await page.locator(`[data-case="${i}"] .ds-chip__x`).evaluate((x) => {
    x.scrollIntoView({ block: "center", inline: "center" });          // elementFromPoint шукає лише у видимій частині вікна
    const b = x.getBoundingClientRect(), y = b.top + b.height / 2;
    const at = (dx) => document.elementFromPoint(b.right + dx, y) === x;
    return { w: b.width, h: b.height, in2: at(1.5), out3: at(3) };
  });
  assert.deepEqual(r, { w: 24, h: 24, in2: true, out3: false });
  const ring = await styleOf(page, caseAt("chip", "item-x", "focus"), ".ds-chip__x", ["outline-offset", "outline-width", "outline-style"]);
  assert.deepEqual([ring["outline-offset"], ring["outline-width"], ring["outline-style"]], ["-2px", "2px", "solid"]);
  const chip = await styleOf(page, i, ".ds-chip--item", ["height", "cursor"]);
  assert.deepEqual([chip.height, chip.cursor], ["24px", "default"]);
  await page.close();
});

test("B1 · вітрина не ширша за вікно: жодна секція не розтягує сторінку, а секція ширша за колонку гортається всередині себе", async () => {
  const { page } = await open();
  const r = await page.evaluate(() => {
    const main = document.querySelector("main.g-main").getBoundingClientRect();
    const secs = [...document.querySelectorAll(".g-main > section")].map((sec) => ({ id: sec.id, fits: sec.getBoundingClientRect().width <= main.width + 1,
      wide: sec.scrollWidth > sec.clientWidth, scrolls: ["auto", "scroll"].includes(getComputedStyle(sec).overflowX) }));
    return { page: document.documentElement.scrollWidth <= innerWidth, bad: secs.filter((x) => !x.fits || (x.wide && !x.scrolls)).map((x) => x.id), n: secs.length,
      cards: document.querySelector("#motion .g-cards").getBoundingClientRect().width <= innerWidth };
  });
  assert.ok(r.n > 10, `секцій вітрини: ${r.n}`);
  assert.deepEqual({ page: r.page, bad: r.bad, cards: r.cards }, { page: true, bad: [], cards: true });
  await page.close();
});

test("B1 · чип-елемент для читання без кнопки; довгий текст обрізано трикрапкою й підказка показує повний; блок промпта намальовано", async () => {
  const { page } = await open();
  assert.equal(await page.locator(`[data-case="${caseAt("chip", "item", "read-only")}"] button`).count(), 0);
  const long = page.locator(`[data-case="${caseAt("chip", "item", "long")}"] .ds-chip__label`);
  assert.equal(await long.evaluate((el) => el.scrollWidth > el.clientWidth), true, "текст обрізано");
  assert.equal(await long.evaluate((el) => getComputedStyle(el).textOverflow), "ellipsis");
  assert.equal(await page.locator(".ds-prompt .ds-prompt__text").count(), 1);
  await page.close();
});
