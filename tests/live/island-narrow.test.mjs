/**
 * Острівець у тісному вікні (B2b, Task 5) наживо проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`), порти 48400+.
 *   1 спокій на 1280, 760 і 420: `data-narrow` лише на 420; слово «Агент» згортається першим (марка лишається), острівець повністю в межах вікна
 *   2 «Чекає» на 420: слово не згортається, картка запиту над острівцем у межах вікна, торець/кнопки не обрізані
 *   3 тост, плашка й тост ДС над композером і картками: їхній низ не нижче верху найвищої з частин (острівця, композера, карток)
 *   4 поруч з відкритою панеллю (агент праворуч, шари ліворуч) на 1280: острівець по центру вікна, не вузький, у межах вікна
 *   5 коротке вікно 1280×420 з композером і карткою: картки в межах вікна й гортаються, верх композера не вилазить за вікно
 *   6 вміст острівця не вміщається при широкому вікні (900): слово згортається за ПЕРЕПОВНЕННЯМ, а не за шириною вікна; вмістилось — повертається
 *   7 коротке вікно 1280×340 з композером і карткою: плашка тосту цілком у вікні й не перекриває картку (F-11)
 *   8 вузький спокій із числом-торцем: права внутрішня ширина пігулки 0, без нього — проміжок (F-13)
 *   9 вікна 640/520/420/340 з композером і карткою: кнопка відповіді не накрита, тости не під верхніми смугами й не лежать одне на одному (F-20)
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { COUNTER, P, boot as bootKit } from "./_agent-kit.mjs";

const PORT_BASE = 48400;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, scenario) => bootKit(browser, t, PORT_BASE, scenario, ["t1"], {}, { place: null });

const FIELD = '[data-agm="composer"] .ds-reply__ta';
const TOP = "#hud .ds-island__top";
const PERM = "#hud #isl-cards .agc-card--perm";
/** F-14: після `setViewportSize` чекаємо, поки вікно справді має таку ширину, і ще один кадр (спостерігач розміру спрацьовує в кадрі), а не читаємо стан одразу. */
const resized = (page, w) => page.waitForFunction((x) => new Promise((done) => (window.innerWidth === x ? requestAnimationFrame(() => requestAnimationFrame(() => done(true))) : done(false))), w, { timeout: 5000 });
const box = (page, sel) => page.locator(sel).first().boundingBox();
const within = (b, w, h) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;

async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
async function permShown(page) {
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
}
const pillWord = (page) => page.evaluate(() => { const w = document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])"); return w ? { display: getComputedStyle(w.closest(".ds-island__word")).display, text: w.textContent.trim() } : null; });
const narrowAttr = (page) => page.evaluate(() => document.querySelector("#hud .ds-island").hasAttribute("data-narrow"));

test("1: спокій на 1280, 760 і 420 — `data-narrow` лише на 420; слово «Агент» згортається першим, марка лишається; острівець у межах вікна", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.waitForSelector("#hud .ds-island__pill", { timeout: 15000 });
  for (const [w, narrow] of [[1280, false], [760, false], [420, true]]) {
    await page.setViewportSize({ width: w, height: 800 });
    await resized(page, w);
    await page.waitForFunction((n) => document.querySelector("#hud .ds-island").hasAttribute("data-narrow") === n, narrow, { timeout: 5000 });
    assert.equal(await narrowAttr(page), narrow, `${w}: data-narrow`);
    const word = await pillWord(page);
    assert.equal(word.display === "none", narrow, `${w}: слово ${JSON.stringify(word)}`);
    assert.ok((await box(page, "#hud .ds-island__mark")).width > 0, `${w}: марка видна`);
    assert.ok(within(await box(page, "#hud .ds-island"), w, 800), `${w}: острівець виліз за вікно`);
  }
  await page.setViewportSize({ width: 660, height: 800 });
  await resized(page, 660);
  assert.equal(await narrowAttr(page), true, "420 → 660: гістерезис, ще вузький");
  await page.setViewportSize({ width: 664, height: 800 });
  await resized(page, 664);
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.equal(await narrowAttr(page), false, "660 → 664 (NARROW_OFF): вихід із вузького");
  assert.deepEqual(page.__errors, []);
});

test("2: «Чекає» на 420 — слово не згортається, картка запиту над острівцем у межах вікна, кнопки картки не обрізані", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.setViewportSize({ width: 420, height: 800 });
  await permShown(page);
  await page.waitForFunction(() => document.querySelector("#hud .ds-island").getAttribute("data-state") === "waiting");
  const word = await pillWord(page);
  assert.notEqual(word.display, "none", "слово стану не згортається");
  assert.equal(word.text, "Чекає");
  assert.equal(await narrowAttr(page), true);
  assert.ok(within(await box(page, "#hud #isl-cards"), 420, 800), "картки в межах вікна");
  for (const b of await page.locator(`${PERM} [data-agm-act]`).all()) assert.ok(within(await b.boundingBox(), 420, 800), "кнопка картки в межах вікна");
  assert.deepEqual(page.__errors, []);
});

test("3: тост, плашка й тост ДС над композером і картками — їхній низ не нижче верху найвищої з частин", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await permShown(page);                                                 // композер над острівцем лишається відкритим після відправки: картки стоять над ним
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  await page.evaluate(() => {
    for (const cls of ["cv-toast show", "cv-notice", "ds-toasts"]) { const d = document.createElement("div"); d.className = cls; d.dataset.probe = cls.split(" ")[0]; d.textContent = "x"; d.style.visibility = "hidden"; document.body.append(d); }
  });
  const r = await page.evaluate(() => {
    const top = Math.min(document.querySelector("#hud .ds-island").getBoundingClientRect().top, document.querySelector("#hud #isl-cards").getBoundingClientRect().top);
    const lift = getComputedStyle(document.documentElement).getPropertyValue("--island-lift");
    return { top, lift, probes: [...document.querySelectorAll("[data-probe]")].map((p) => [p.dataset.probe, p.getBoundingClientRect().bottom]) };
  });
  assert.ok(parseFloat(r.lift) > 0, `--island-lift не виставлено: ${r.lift}`);
  for (const [name, bottom] of r.probes) assert.ok(bottom <= r.top + 0.5, `${name}: низ ${bottom} нижче верху острівця з картками ${r.top}`);
  await page.locator(COUNTER).click();                                    // композер закрито: картки опускаються, а клік у межах утримання (500 мс) після зсуву відхиляється
  await page.waitForSelector(TOP, { state: "hidden" });
  await page.waitForTimeout(700);
  await page.locator(PERM).first().locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => !document.querySelector("#hud #isl-cards .agc-card"), null, { timeout: 15000 });
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-lift")) < 100);
  assert.deepEqual(page.__errors, []);
});

test("4: поруч з відкритою панеллю на 1280 — острівець по центру вікна, не вузький, у межах вікна", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForSelector("#hud .ds-island__pill");
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));   // місце «в панелі»: пілюля відкриває панель
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  const b = await box(page, "#hud .ds-island");
  assert.ok(within(b, 1280, 800));
  assert.ok(Math.abs(b.x + b.width / 2 - 640) <= 2, `острівець зсунуто від центру вікна: ${b.x + b.width / 2}`);
  assert.equal(await narrowAttr(page), false);
  assert.deepEqual(page.__errors, []);
});

test("5: коротке вікно 1280×420 з композером і карткою — картки в межах вікна й гортаються, верх композера не вилазить за вікно", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.setViewportSize({ width: 1280, height: 420 });
  await permShown(page);
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  const cards = await box(page, "#hud #isl-cards"), top = await box(page, TOP);
  assert.ok(cards.y >= -0.5, `картки вилізли за верх вікна: ${cards.y}`);
  assert.ok(top.y >= -0.5, `композер вилазить за вікно: ${top.y}`);
  assert.ok(cards.y + cards.height <= top.y + 0.5, "картки не перекривають композер");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#hud #isl-cards")).overflowY), "auto");
  assert.deepEqual(page.__errors, []);
});

test("6: вміст острівця не вміщається при широкому вікні — слово згортається за ПЕРЕПОВНЕННЯМ, а не за шириною вікна; вмістилось знов — слово повертається", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.waitForSelector("#hud .ds-island__pill", { timeout: 15000 });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.equal((await pillWord(page)).display === "none", false, "900: слово видно, вікно не вузьке");
  const measure = () => page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.evaluate(() => { const st = document.createElement("style"); st.id = "t-wide"; st.textContent = "#hud .ds-island__word { min-width: 1600px !important; }"; document.head.append(st); });   // слово таке широке, що острівець не вміщає свій вміст
  await measure();
  await page.waitForFunction(() => document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.equal((await pillWord(page)).display, "none", "переповнення: слово згорнулось, хоч вікно 900 не вузьке");
  assert.ok(within(await box(page, "#hud .ds-island"), 900, 800), "острівець у межах вікна");
  await page.evaluate(() => document.getElementById("t-wide").remove());
  await measure();
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.notEqual((await pillWord(page)).display, "none", "вмістилось — слово повернулось");
  assert.deepEqual(page.__errors, []);
});

test("7: F-11/F-17 — композер і картка відкриті: на 640 плашка цілком у вікні й не перекриває картку, чипи зменшують картки; на 340 картка не нижча за підлогу, її кнопка в межах вікна й справжнім кліком дає РІВНО ОДНУ відповідь, плашка цілком у вікні", async (t) => {
  const { page } = await boot(t, "perm_write");
  const answers = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/permission(\?|$)/.test(new URL(r.url()).pathname)) answers.push(r.url()); });
  await chooseInside(page);
  await page.setViewportSize({ width: 1280, height: 640 });
  await permShown(page);
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  await page.evaluate(() => { const d = document.createElement("div"); d.className = "cv-notice"; d.dataset.probe = "cv-notice"; d.textContent = "x"; d.style.opacity = "0"; document.body.append(d);   // F-19: проба ВИДИМА для перевірки попадання (opacity:0, не visibility:hidden): інакше накриття кнопки не видно
    const w = document.createElement("div"); w.className = "ds-toasts"; w.innerHTML = '<div class="ds-toast" data-probe="ds-toast" style="opacity:0">x</div>'; document.body.append(w); });
  const rects = () => page.evaluate(() => ({ n: document.querySelector("[data-probe=cv-notice]").getBoundingClientRect().toJSON(), t: document.querySelector("[data-probe=ds-toast]").getBoundingClientRect().toJSON(), c: document.querySelector("#hud #isl-cards").getBoundingClientRect().toJSON(), h: innerHeight }));
  let r = await rects();
  assert.ok(r.n.height > 0, "плашка має висоту");
  assert.ok(r.n.top >= 0, `640: плашка вилізла за верх вікна: top ${r.n.top}`);
  assert.ok(r.n.bottom <= r.c.top + 0.5, `640: плашка перекриває картки: низ ${r.n.bottom} > верх карток ${r.c.top}`);
  /* Рядок чипів («змінені сторінки») зсуває тости вище на свою висоту, тож і з картками разом місце під тост рахується без нього: max-height карток падає рівно на `--ds-h-island-chips`. */
  const mh = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#hud #isl-cards")).maxHeight));
  const chipsH = await page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;visibility:hidden;height:var(--ds-h-island-chips)"; document.body.append(d); const h = d.offsetHeight; d.remove(); return h; });
  assert.ok(chipsH > 0, "токен висоти рядка чипів визначений");
  const without = await mh();
  await page.evaluate(() => { const c = document.createElement("div"); c.className = "ds-island__chips"; c.dataset.probe = "chips"; document.querySelector("#hud .ds-island").append(c); });
  assert.equal(await mh(), without - chipsH, `із рядком чипів max-height карток менший на ${chipsH}px (було ${without})`);
  await page.evaluate(() => document.querySelector("[data-probe=chips]").remove());
  assert.equal(await mh(), without, "без рядка чипів — як було");
  /* F-17: у дуже короткому вікні картки ЗАВЖДИ придатні (підлога 8rem), плашка лишається у вікні й лише може лягти на верх карток. */
  await page.setViewportSize({ width: 1280, height: 340 });
  await page.waitForFunction(() => innerHeight === 340);
  await page.waitForTimeout(300);
  r = await rects();
  const floor = await page.evaluate(() => 8 * parseFloat(getComputedStyle(document.documentElement).fontSize));
  const cm = await page.evaluate(() => { const c = document.querySelector("#hud #isl-cards"); return { max: parseFloat(getComputedStyle(c).maxHeight), content: c.scrollHeight }; });
  assert.ok(cm.max >= floor - 0.5, `340: стеля висоти карток не нижча за підлогу ${floor}px, а вона ${cm.max}px`);
  assert.ok(r.c.height >= Math.min(cm.content, floor) - 0.5, `340: картка показана щонайменше на підлогу (або цілком, якщо нижча): ${r.c.height}px, вміст ${cm.content}px`);
  assert.ok(r.n.top >= 0 && r.n.bottom <= r.h, `340: плашка цілком у вікні: top ${r.n.top}, bottom ${r.n.bottom}, вікно ${r.h}`);
  const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
  /* F-19: тост і плашка разом не лягають одне на одного, і ЖОДЕН з них не накриває кнопку відповіді (попадання в центр кнопки — сама кнопка), на 340 (нижче кнопку накриває сама верхня смуга застосунку `.zone`, це не тости) */
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const hit = async (label) => {
    await btn.scrollIntoViewIfNeeded();
    const x = await page.evaluate(() => { const b = document.querySelector("#hud #isl-cards .agc-card--perm [data-option=allow_once]"); const q = b.getBoundingClientRect(); const e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); const c = document.querySelector("#hud #isl-cards").getBoundingClientRect(); return { onButton: !!e && b.contains(e), what: e ? `${e.tagName}.${e.className} btn=${JSON.stringify([q.x, q.y, q.width, q.height].map(Math.round))} cards=${JSON.stringify([c.x, c.y, c.width, c.height].map(Math.round))} vh=${innerHeight}` : null }; });
    assert.ok(x.onButton, `${label}: у центрі кнопки відповіді лежить ${x.what}, а не кнопка`);
  };
  r = await rects();
  assert.equal(overlap(r.n, r.t), false, `340: плашка ${JSON.stringify(r.n)} і тост ДС ${JSON.stringify(r.t)} не лежать одне на одному`);
  await hit("340");
  /* Порядок шарів перевіряємо НАСИЛЬНИМ накладенням: на 340 затиснуті тости лежать вище за кнопку (геометрія розводить їх), тож ставимо плашку й тост ДС просто на кнопку відповіді — вони (клікабельні) мусять лежати ПІД карткою. */
  await page.evaluate(() => {
    const q = document.querySelector("#hud #isl-cards .agc-card--perm [data-option=allow_once]").getBoundingClientRect();
    for (const sel of ["[data-probe=cv-notice]", "[data-probe=ds-toast]"]) { const e = document.querySelector(sel); const t = e.closest(".ds-toasts") ?? e; t.style.bottom = `${innerHeight - (q.y + q.height / 2) - 17}px`; if (t === e) t.style.left = `${q.x + q.width / 2}px`; else { t.style.justifyContent = "flex-start"; t.style.paddingLeft = `${q.x}px`; } }
  });
  await hit("340, тости насильно на кнопці");
  await page.evaluate(() => { for (const sel of ["[data-probe=cv-notice]", "[data-probe=ds-toast]"]) { const e = document.querySelector(sel); const t = e.closest(".ds-toasts") ?? e; t.style.bottom = ""; t.style.left = ""; t.style.justifyContent = ""; t.style.paddingLeft = ""; } });
  await page.setViewportSize({ width: 1280, height: 340 });
  await page.waitForFunction(() => innerHeight === 340);
  await page.waitForTimeout(300);
  await btn.scrollIntoViewIfNeeded();
  const bb = await btn.boundingBox();
  assert.ok(bb && bb.y >= 0 && bb.y + bb.height <= 340, `340: перша кнопка відповіді в межах вікна: ${JSON.stringify(bb)}`);
  /* справжній клік; охорона `GUARD_MS` відхиляє клік у перші мілісекунди після зсуву (він нічого не шле), тож повторюємо, поки картка не закриється */
  const until = Date.now() + 15000;
  while (await page.locator(PERM).count() > 0 && Date.now() < until) { await btn.click({ timeout: 1000 }).catch(() => {}); await page.waitForTimeout(250); }
  assert.equal(await page.locator(PERM).count(), 0, "340: запит закрився справжнім кліком");
  assert.equal(answers.length, 1, `рівно одна відповідь дійшла до сервера (повтори не дублюють): ${JSON.stringify(answers)}`);
  assert.deepEqual(page.__errors, []);
});

test("8: F-13 — вузький спокій із числом-торцем (tally): права внутрішня ширина пігулки 0 (торець до краю), без нього — проміжок; каскад, а не лише текст правила", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.waitForSelector("#hud .ds-island__pill", { timeout: 15000 });
  await page.setViewportSize({ width: 420, height: 800 });
  await page.waitForFunction(() => document.querySelector("#hud .ds-island").hasAttribute("data-narrow") && document.querySelector("#hud .ds-island").getAttribute("data-state") === "idle", null, { timeout: 5000 });
  const pad = () => page.evaluate(() => getComputedStyle(document.querySelector("#hud .ds-island__pill")).paddingRight);
  const without = await pad();
  assert.notEqual(without, "0px", `вузький спокій без торця має проміжок: ${without}`);
  await page.evaluate(() => { const c = document.createElement("span"); c.className = "ds-island__count"; c.innerHTML = '<span class="ds-island__tally">3</span>'; document.querySelector("#hud .ds-island__pill").append(c); });
  assert.equal(await pad(), "0px", "із торцем (tally) права ширина 0: інакше праворуч від числа лишається смуга");
  assert.deepEqual(page.__errors, []);
});

test("9: F-20 — короткі вікна 640, 520, 420, 340 з композером і карткою: кнопка відповіді — те, що лежить у її центрі; тост, плашка й тост ДС ніколи не під верхніми смугами (`--h-top`) і не лежать одне на одному", async (t) => {
  /* Пріоритет у короткому вікні: (1) кнопка відповіді картки завжди видима й клікабельна; (2) тост/плашка ніколи не під смугами; (3) коли місця нема для обох — тост може сховатись ПІД карткою (тимчасовий), тут цього не стверджуємо: перевіряємо (1) і (2) і що тости між собою не накладаються. */
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.setViewportSize({ width: 1280, height: 640 });
  await permShown(page);
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  await page.evaluate(() => {
    for (const cls of ["cv-toast show", "cv-notice"]) { const d = document.createElement("div"); d.className = cls; d.dataset.probe = cls.split(" ")[0]; d.textContent = "x"; d.style.opacity = "0"; document.body.append(d); }
    const w = document.createElement("div"); w.className = "ds-toasts"; w.innerHTML = '<div class="ds-toast" data-probe="ds-toast" style="opacity:0">x</div>'; document.body.append(w);
  });
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const seen = {};
  for (const h of [640, 520, 420, 340]) {
    await page.setViewportSize({ width: 1280, height: h });
    await page.waitForFunction((x) => innerHeight === x, h);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const probe = document.createElement("div"); probe.style.cssText = "position:fixed;visibility:hidden;height:var(--h-top)"; document.body.append(probe); const bars = probe.offsetHeight; probe.remove();
      const rect = (sel) => document.querySelector(`[data-probe=${sel}]`).getBoundingClientRect().toJSON();
      const b = document.querySelector("#hud #isl-cards .agc-card--perm [data-option=allow_once]"); b.scrollIntoView({ block: "nearest" });
      const q = b.getBoundingClientRect(); const e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return { bars, toast: rect("cv-toast"), notice: rect("cv-notice"), ds: rect("ds-toast"), onButton: !!e && b.contains(e), what: e ? `${e.tagName}.${e.className}` : null };
    });
    seen[h] = { bars: r.bars, toastTop: Math.round(r.toast.top), noticeTop: Math.round(r.notice.top), dsTop: Math.round(r.ds.top) };
    assert.ok(r.bars > 0, `${h}: висота смуг відома`);
    assert.ok(r.onButton, `${h}: у центрі кнопки відповіді лежить ${r.what}, а не кнопка`);
    for (const [name, b] of [["тост", r.toast], ["плашка", r.notice], ["тост ДС", r.ds]]) assert.ok(b.top >= r.bars - 0.5, `${h}: ${name} під верхніми смугами: top ${b.top} < ${r.bars} (${JSON.stringify(seen[h])})`);
    /* Плашка й тост ДС не накладаються там, де обидва затиснуті (340, 420): тост на краю `--isl-toast-top`, плашка на `--isl-notice-off` нижче. У проміжку (520, 640) вони стоять у звичайній парі (плашка над тостом, як і було; у пари завжди 2px накладання за задумом), тож там перевіряємо лише (2). */
    if (h <= 420) assert.equal(overlap(r.notice, r.ds), false, `${h}: плашка й тост ДС не лежать одне на одному: ${JSON.stringify([r.notice, r.ds])}`);
  }
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
