/**
 * «Зовні», ліміт плану й меню «/» (B3a, задача 8) проти ПІДРОБНОГО `claude` (стенд `_agent-kit.mjs`). Один живий файл, тести ПОСЛІДОВНО (смуга портів — на кожен тест своя).
 *   1 «Зовні» без підключення: пілюля відкриває картку над острівцем — рядки агентів із «Підключити», фрази нема, поля нема; «У панель» ⇄ «В острівець» міняють місце, вузол картки один
 *   2 «Підключити» у картці: картка стає «Підключено», з'являється фраза; «Скопіювати» дає «Скопійовано» без діалогів браузера; жодного запиту на відправку
 *   2б перше читання агентів (при завантаженні) відповідає ОСТАННІМ: рядок «Підключити» у відкритій картці лишається
 *   3 Esc закриває картку над острівцем (фокус на пілюлі); меню й поле композера «Тут» цим не зачеплені
 *   4 ширина секції при справжній правій панелі (СПЕРШУ картка, потім інспектор): у 1024 px секція не заходить під неї й не вужча за 320 px; у 760 px рівно 320 px і кожна кнопка секції видима (перекриття нижче ~930 px — відома ціна C15, відкрита точка 1)
 *   5 ліміт плану: після ходу з `allowed_warning` примітка композера (панель і острівець) каже вікно й час, без відсотка; з `rejected` — «вичерпано»; відправка не вимкнена
 *   6 меню «/»: «/» у полі — перелік дозволених команд (без `some-skill`) з описами; ↑ ↓ Enter кладуть `/назва ` і нічого не шлють; Esc закриває спершу меню (секція ЛИШАЄТЬСЯ відкритою за час її переходу), потім секцію; миша вибирає; ті самі дві команди є ДО першого ходу (сценарій із типовим `init` на ході)
 *   6б ті самі дві команди є ДО першого ходу, з описами, без створеного чату й без потоку (перелік іде у відповіді `chats`)
 *   8 «Зовні» з місцем «над острівцем» і види: «Флоу» й «Огляд» секцію закривають, пілюля там відкриває панель без картки, місце не переписане; ⌘K «Панель агента» в «Макеті» відкриває картку над острівцем
 *   7 самоперевірка сторожа відправок: навмисне відправлення він бачить
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { COUNTER, MODE, P, toChat, boot as bootKit } from "./_agent-kit.mjs";

const CARD_PORT_BASE = 49100;
const CONNECT_PORT_BASE = 49200;
const ESC_PORT_BASE = 49300;
const WIDTH_PORT_BASE = 49400;
const VIEWS_PORT_BASE = 49700;
const LIMIT_PORT_BASE = 49600;
const SLASH_PORT_BASE = 49800;
const CODEX_PORT_BASE = 49900;
const LATE_PORT_BASE = 41100;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, port, scenario) => bootKit(browser, t, port, scenario, ["t1"], {});   // місце агента — як у стенда (панель): пілюля відкриває панель, де обирають спосіб; `dc-agent-place` тести виставляють самі

const TOP = "#hud .ds-island__top";
const CARD_TOP = `${TOP} .agc-own`;
const FIELD = '[data-agm="composer"] .ds-reply__ta';
/** Усе, що ВІДПРАВЛЯЄ щось агенту (маршрути `/t/<задача>/api/agent/send|queue|batch|cancel|answer|permission|config`; `chat` і `way` — не відправлення; сторож справжній, його самоперевірка — тест 7): записи в чат і хід. Картка, меню «/» і рядок ліміту не мають породжувати жодного. */
function watchSends(page) {
  const seen = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/(send|queue|batch|cancel|answer|permission|config)\b/.test(r.url())) seen.push(r.url()); });
  return seen;
}
function watchDialogs(page) { const d = []; page.on("dialog", (x) => { d.push(x.message()); x.dismiss(); }); return d; }
/** Спосіб «Зовні» обрано; панель закрита. */
async function chooseOutside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "hidden" });
}
/** Спосіб «Тут» обрано, місце — над острівцем; секція відкрита. */
async function chooseInsideTop(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).click();
  await toChat(page);                                                  // типова вкладка — «Картки»: поле — в «Чаті»
  await page.waitForSelector(`${P} ${FIELD}`, { timeout: 20000 });
  await page.locator('[data-agm-act="place"][data-place="island"]').click();
  await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 });
}

test("1: «Зовні» без підключення — картка над острівцем з рядками агентів, без фрази й поля; місце міняється, вузол один", async (t) => {
  const { page, server } = await boot(t, CARD_PORT_BASE, "handshake");
  mkdirSync(path.join(server.home, ".claude"), { recursive: true });   // агент «знайдений» (є тека клієнта в домівці): картка показує рядок «Підключити»
  const sends = watchSends(page);
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP, { timeout: 10000 });
  await page.waitForFunction(() => !!document.activeElement?.closest(".agc-own") && document.activeElement.tagName === "BUTTON", null, { timeout: 5000 });   // відкриття з пілюлі: фокус — на першій кнопці картки
  assert.equal(await page.locator(CARD_TOP).getAttribute("data-own"), "missing");
  assert.ok((await page.locator(`${CARD_TOP} [data-th="ag"][data-v="agent"]`).count()) >= 1, "рядки агентів із «Підключити»");
  assert.equal(await page.locator(`${CARD_TOP} .ds-prompt`).count(), 0, "фрази нема: підключення нема");
  assert.equal(await page.locator(`${TOP} .ds-reply__ta`).count(), 0, "поля нема");
  await page.locator('[data-agm-act="place"][data-place="panel"]').click();
  await page.waitForSelector(`${P}:not([hidden]) .agc-own[data-place="panel"]`);
  await page.waitForFunction(() => document.activeElement?.matches?.('#agent-panel .agc-own [data-agm-act="place"]'), null, { timeout: 5000 });   // після переїзду фокус — на кнопці місця в новому місці
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });   // секція над острівцем закривається своїм переходом: картки там вже нема
  await page.locator(`${P} [data-agm-act="place"][data-place="island"]`).click();
  await page.waitForSelector(CARD_TOP);
  assert.equal(await page.locator(".agc-own").count(), 1, "картка одна на сторінці");
  assert.deepEqual(sends, []);
});

test("2: «Підключити» — «Підключено» і фраза; «Скопіювати» без діалогів; нічого не відправлено", async (t) => {
  const { page, server } = await boot(t, CONNECT_PORT_BASE, "handshake");
  mkdirSync(path.join(server.home, ".claude"), { recursive: true });   // агент «знайдений»: без цього в картці нема рядка «Підключити»
  const sends = watchSends(page), dialogs = watchDialogs(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP);
  await page.locator(`${CARD_TOP} [data-th="ag"][data-v="agent"][data-agent="claude"]`).click();
  await page.waitForSelector(`${CARD_TOP}[data-own="connected"]`, { timeout: 15000 });
  assert.match(await page.locator(`${CARD_TOP} .agc-own__status`).innerText(), /Claude Code/);
  assert.equal(await page.locator(`${CARD_TOP} .ds-prompt__text`).innerText(), "Візьми віддані коментарі з Deai Canvas, відпрацюй їх і далі стеж за новими.");
  await page.locator(`${CARD_TOP} [data-prompt-copy]`).click();
  await page.waitForFunction(() => /Скопійовано/.test(document.querySelector(".agc-own [data-prompt-copy]")?.textContent || ""), null, { timeout: 5000 })
    .catch(async () => assert.ok(await page.evaluate(() => String(getSelection()).length > 0), "буфера нема: текст виділено, без діалогів"));
  assert.deepEqual(dialogs, [], "жодного діалогу браузера");
  assert.deepEqual(sends, [], "картка нічого не відправляє");
});

test("2а: «Підключити» Codex — картка стає «Підключено · Codex» з фразою, фокус — на «Скопіювати»", async (t) => {
  const { page, server } = await boot(t, CODEX_PORT_BASE, "handshake");
  mkdirSync(path.join(server.home, ".codex"), { recursive: true });
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP);
  await page.locator(`${CARD_TOP} [data-th="ag"][data-v="agent"][data-agent="codex"]`).click();
  await page.waitForSelector(`${CARD_TOP}[data-own="connected"]`, { timeout: 15000 });
  assert.match(await page.locator(`${CARD_TOP} .agc-own__status`).innerText(), /Підключено · Codex/);
  assert.equal(await page.locator(`${CARD_TOP} .ds-prompt__text`).innerText(), "Візьми віддані коментарі з Deai Canvas, відпрацюй їх і далі стеж за новими.");
  assert.equal(await page.locator(`${CARD_TOP} [data-th="ag"]`).count(), 0, "підключено — рядків нема");
  await page.waitForFunction(() => document.activeElement?.matches?.(".agc-own [data-prompt-copy]"), null, { timeout: 5000 });
});

test("2б: перше читання агентів спізнилося за другим — «Підключити» у відкритій картці не зникає", async (t) => {
  let n = 0, late = false;
  const slow = { newContext: async (o) => {   // затримка — на контексті до першого `goto`: сервер відповів «агентів нема» одразу, сторінка дістає це останнім
    const ctx = await browser.newContext(o);
    await ctx.route("**/api/agents-md?*", async (route) => {
      n += 1;
      const first = n === 1, response = await route.fetch();
      if (first) await new Promise((r) => setTimeout(r, 4000));
      await route.fulfill({ response }).catch(() => {});
      if (first) late = true;
    });
    return ctx;
  } };
  const { page, server } = await bootKit(slow, t, LATE_PORT_BASE, "handshake", ["t1"], {});
  mkdirSync(path.join(server.home, ".claude"), { recursive: true });
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  const row = `${CARD_TOP} [data-th="ag"][data-v="agent"][data-agent="claude"]`;
  await page.waitForSelector(row, { timeout: 10000 });
  assert.equal(late, false, "картку відкрито раніше, ніж прийшла перша відповідь");
  for (let i = 0; i < 80 && !late; i += 1) await page.waitForTimeout(100);
  assert.equal(late, true);
  await page.waitForTimeout(400);
  assert.equal(await page.locator(row).count(), 1, "рядок лишився");
});

test("3: Esc закриває картку над острівцем; фокус — на пілюлі", async (t) => {
  const { page } = await boot(t, ESC_PORT_BASE, "handshake");
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP);
  await page.waitForFunction(() => !!document.activeElement?.closest(".agc-own"), null, { timeout: 5000 });   // Esc із самої картки (фокус — на її кнопці)
  await page.keyboard.press("Escape");
  await page.waitForSelector(TOP, { state: "detached" });
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "false");
  assert.equal(await page.evaluate(() => document.activeElement?.matches?.('#hud [data-island="agent"][data-act="agent"]') === true), true, "фокус — на пілюлі");
});

test("4: ширина секції при справжній правій панелі: у 1024 px не під панеллю й не вужча за 320; у 760 px рівно 320, усі кнопки видимі", async (t) => {
  const { page } = await boot(t, WIDTH_PORT_BASE, "handshake");
  await page.setViewportSize({ width: 1024, height: 800 });
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();                    // СПЕРШУ картка: її відкриття вимикає інспектор (`closeAgentRivals`), а відкриття інспектора картку не закриває
  await page.waitForSelector(CARD_TOP, { timeout: 10000 });
  await page.click('#hud [data-act="inspector"]');
  await page.locator("#insp-panel").waitFor({ state: "visible", timeout: 10000 });
  assert.equal(await page.locator(CARD_TOP).isVisible(), true, "картка лишилась відкритою");
  assert.equal(await page.locator("#insp-panel").isVisible(), true, "справжня права панель відкрита разом із секцією (інакше перевіряти нічого)");
  const geo = () => page.evaluate(() => {
    const s = document.querySelector("#hud .ds-island[data-top]").getBoundingClientRect();
    const p = document.querySelector("#insp-panel").getBoundingClientRect();
    return { right: s.right, width: s.width, left: p.left, pw: p.width };
  });
  let g = await geo();
  assert.ok(g.pw > 100, `панель має ширину: ${g.pw}`);
  assert.ok(g.width >= 320 - 1, `не вужча за 320: ${g.width}`);
  assert.ok(g.right <= g.left + 1, `секція (${g.right}) заходить під панель (${g.left})`);
  await page.setViewportSize({ width: 760, height: 800 });
  await page.waitForFunction(() => Math.abs(document.querySelector("#hud .ds-island[data-top]").getBoundingClientRect().width - 320) <= 1, null, { timeout: 5000 });
  g = await geo();
  assert.ok(Math.abs(g.width - 320) <= 1, `у вузькому вікні рівно 320: ${g.width}`);
  for (const b of await page.locator(`${TOP} button`).all()) {
    assert.equal(await b.isVisible(), true, "кнопка секції видима");
    const box = await b.boundingBox();
    assert.ok(box && box.width > 0 && box.x >= 0 && box.x + box.width <= 760, `кнопка в межах вікна: ${JSON.stringify(box)}`);
  }
});

test("5: ліміт плану — примітка композера з вікном і часом, без відсотка; «вичерпано» не вимикає відправку", async (t) => {
  for (const [scenario, port, word] of [["rate_warn", LIMIT_PORT_BASE, /майже вичерпано/], ["rate_out", LIMIT_PORT_BASE + 10, /вичерпано/]]) {
    const { page } = await boot(t, port, scenario);
    await chooseInsideTop(page);
    await page.locator(`${TOP} ${FIELD}`).fill("Привіт");
    await page.locator(`${TOP} [data-agm-act="send"]`).click();
    await page.waitForSelector(`${TOP} .ds-composer__note`, { timeout: 20000 });
    const note = await page.locator(`${TOP} .ds-composer__note`).innerText();
    assert.match(note, scenario === "rate_out" ? /^Ліміт плану вичерпано/ : /^Ліміт плану майже вичерпано/);
    if (scenario === "rate_out") assert.doesNotMatch(note, /майже/);
    assert.match(note, word);
    await page.locator(`${TOP} ${FIELD}`).fill("Ще одне");
    assert.equal(await page.locator(`${TOP} [data-agm-act="send"]`).isEnabled(), true, "ліміт відправку не вимикає");
    assert.match(note, /скидання/);
    assert.doesNotMatch(note, /%/);
    await page.locator(`${TOP} [data-agm-act="place"][data-place="panel"]`).click();
    await page.waitForSelector(`${P} .ds-composer__note`);
    assert.match(await page.locator(`${P} .ds-composer__note`).innerText(), /^Ліміт плану /, "і в панелі");
  }
});

test("6: меню «/» — перелік дозволених команд; ↑ ↓ Enter кладуть `/назва `; Esc спершу меню, потім секція; миша вибирає; нічого не шлеться", async (t) => {
  const { page } = await boot(t, SLASH_PORT_BASE, "init_start");
  const sends = watchSends(page);
  await chooseInsideTop(page);
  const ta = page.locator(`${TOP} ${FIELD}`);
  await ta.click();
  await ta.fill("/");
  await page.waitForSelector("#agc-slash [role=option]", { timeout: 20000 });
  const names = await page.locator("#agc-slash [role=option] .agc-slash__n").allInnerTexts();
  assert.ok(names.includes("/context") && names.includes("/compact"), `перелік: ${names}`);
  assert.ok(!names.some((n) => /some-skill/.test(n)), "навички в перелік не потрапляють");
  assert.equal(await ta.getAttribute("role"), null, "ролі на <textarea> нема");
  assert.equal(await ta.getAttribute("aria-controls"), "agc-slash");
  assert.ok((await page.locator("#agc-slash .agc-slash__d").count()) >= 2, "дозволені команди з описами");
  await page.keyboard.press("ArrowDown");
  const active = await ta.getAttribute("aria-activedescendant");
  assert.equal(await page.locator(`#${active}`).getAttribute("aria-selected"), "true");
  await page.keyboard.press("Enter");
  assert.match(await ta.inputValue(), /^\/\w[\w-]* $/);
  await page.waitForSelector("#agc-slash", { state: "detached" });
  assert.equal(await ta.getAttribute("aria-controls"), null, "ARIA списку знято");
  await ta.fill("/");
  await page.waitForSelector("#agc-slash [role=option]");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#agc-slash", { state: "detached" });
  const until = Date.now() + 1500;                        // секція має ЛИШАТИСЬ відкритою весь час свого переходу (опитуємо, а не лише чекаємо)
  while (Date.now() < until) { assert.equal(await page.locator(`${TOP} ${FIELD}`).count(), 1, "перший Esc закрив лише меню, не секцію"); await page.waitForTimeout(100); }
  await page.keyboard.press("Escape");
  await page.waitForSelector(TOP, { state: "detached" });
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${TOP} ${FIELD}`);
  await page.locator(`${TOP} ${FIELD}`).fill("/con");
  await page.locator('#agc-slash [role=option][data-slash="context"]').dispatchEvent("mousedown");
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "/context ");
  assert.deepEqual(sends, [], "меню нічого не відправляє");
});

test("6а: ⌘Enter при відкритому меню відправляє — меню зникає з текстом, а наступний Enter у порожньому полі нічого не пише в поле", async (t) => {
  const { page } = await boot(t, SLASH_PORT_BASE + 20, "handshake");
  await chooseInsideTop(page);
  const ta = page.locator(`${TOP} ${FIELD}`);
  await ta.click();
  await ta.fill("/co");
  await page.waitForSelector("#agc-slash [role=option]", { timeout: 15000 });
  await page.keyboard.press("Meta+Enter");
  await page.waitForFunction((s) => document.querySelector(s)?.value === "", `${TOP} ${FIELD}`, { timeout: 15000 });
  await page.waitForSelector("#agc-slash", { state: "detached", timeout: 5000 });
  await ta.focus();
  await page.keyboard.press("Enter");
  assert.equal(await ta.inputValue(), "", "команда в поле не лягла");
});

test("6б: дві дозволені команди є до першого ходу (типовий `init` приходить на ході): меню не порожнє на свіжому чаті", async (t) => {
  const { page } = await boot(t, SLASH_PORT_BASE + 10, "handshake");
  const sends = watchSends(page);
  const chatMade = [], streams = [];                                   // свіжа задача: чату, потоку й кільця ще нема, список має прийти з відповіді `chats`
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/agent\/chat\b/.test(r.url())) chatMade.push(r.url());
    if (/\/api\/agent\/events\b/.test(r.url())) streams.push(r.url());
  });
  await chooseInsideTop(page);
  const ta = page.locator(`${TOP} ${FIELD}`);
  await ta.click();
  await ta.fill("/");
  await page.waitForSelector("#agc-slash [role=option]", { timeout: 15000 });
  assert.deepEqual([chatMade, streams], [[], []], "меню з'явилось без створеного чату й без потоку");
  const names = await page.locator("#agc-slash [role=option] .agc-slash__n").allInnerTexts();
  assert.equal(names.length, 2, `рівно дві дозволені назви: ${names}`);
  assert.ok(names.includes("/context") && names.includes("/compact"));
  assert.equal(await page.locator("#agc-slash .agc-slash__d").count(), 2, "кожна з двох має опис");
  assert.deepEqual(sends, []);
});

test("7: самоперевірка сторожа відправок: одне навмисне відправлення з поля композера `watchSends` бачить", async (t) => {
  const { page } = await boot(t, SLASH_PORT_BASE + 20, "handshake");
  const sends = watchSends(page);
  await chooseInsideTop(page);
  assert.deepEqual(sends, [], "до відправлення сторож порожній");
  await page.locator(`${TOP} ${FIELD}`).fill("Привіт");
  await page.locator(`${TOP} [data-agm-act="send"]`).click();
  const until = Date.now() + 15000;
  while (!sends.length && Date.now() < until) await page.waitForTimeout(100);
  assert.ok(sends.length >= 1, "сторож, що не бачить справжньої відправки, не доводить нічого в тестах 1, 2, 6");
});

test("8: «Зовні» з місцем «над острівцем» і види: «Флоу» й «Огляд» секцію закривають і відкривають панель, збережене місце не чіпають; ⌘K «Панель агента» в «Макеті» відкриває картку над острівцем", async (t) => {
  const { page } = await boot(t, VIEWS_PORT_BASE, "handshake");
  const sends = watchSends(page);
  await chooseOutside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  const state = () => page.evaluate(() => ({
    top: !!document.querySelector("#hud .ds-island__top"),
    panel: !document.getElementById("agent-panel").hidden,
    pressed: document.querySelector('#hud [data-island="agent"][data-act="agent"]').getAttribute("aria-pressed"),
    place: localStorage.getItem("dc-agent-place"),
  }));
  const closed = { top: false, panel: false, pressed: "false", place: "island" };
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP);
  for (const view of ["flow", "overview", "layout"]) {   // коло без жодного кліку по пілюлі: панель тут не ховає забутий прапорець відкритої секції
    await page.locator(MODE(view)).click();
    await page.waitForSelector(`${MODE(view)}[aria-pressed="true"]`);
    if (view !== "layout") await page.waitForSelector(TOP, { state: "detached", timeout: 10000 });
  }
  await page.waitForTimeout(600);   // секція, що повернулась би сама, встигає намалюватись
  assert.deepEqual(await state(), closed, "коло видів: картка сама не повертається");
  await page.locator(COUNTER).click();
  await page.waitForSelector(CARD_TOP);
  for (const view of ["flow", "overview"]) {
    await page.locator(MODE(view)).click();
    await page.waitForSelector(`${MODE(view)}[aria-pressed="true"]`);   // перехід видів асинхронний: без цього наступна дія йде ще в попередньому виді
    await page.waitForSelector(TOP, { state: "detached", timeout: 10000 });
    assert.deepEqual(await state(), closed, `${view}: секція закрилась, панель сама не відкрилась, місце те саме`);
    await page.locator(COUNTER).click();
    await page.waitForSelector(`${P}:not([hidden])`);
    assert.equal(await page.locator(".agc-own").count(), 0, `${view}: картки нема, лише панель (C9)`);
    assert.deepEqual(await state(), { top: false, panel: true, pressed: "true", place: "island" }, `${view}: пілюля відкриває панель, місце не переписане`);
    await page.locator(COUNTER).click();
    await page.waitForSelector(P, { state: "hidden" });
  }
  await page.locator(MODE("layout")).click();
  await page.waitForSelector(`${MODE("layout")}[aria-pressed="true"]`);
  assert.deepEqual(await state(), closed, "назад у «Макеті»: секція сама не повертається");
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible" });
  await page.fill("#palq", "Панель агента");
  await page.waitForFunction(() => document.querySelectorAll(".pal-it").length >= 1);
  await page.keyboard.press("Enter");
  await page.waitForSelector(CARD_TOP);
  assert.deepEqual(await state(), { top: true, panel: false, pressed: "true", place: "island" });
  assert.deepEqual(sends, []);
});

guardRealDeai();
