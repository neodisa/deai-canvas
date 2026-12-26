/**
 * Картки запитів агента над острівцем (B2b, Task 3) проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`): жодного справжнього `claude`, порти 48200+.
 *   1 запит дозволу, чат не на екрані: картка над острівцем, пілюля «Чекає» з бурштиновою крапкою; жива область порожня до запиту й промовляє новий запит; «Дозволити» закриває картку
 *   2 одне місце за раз: чат на екрані — картка в чаті, над острівцем нема; на іншій вкладці панелі й при закритій панелі — над острівцем
 *   3 подвійний клік — один запит; кнопки зникають одразу
 *   4 питання: «Відповісти» без вибору не шле, пояснює всередині картки й не починає утримання; недообрана форма переживає перемальовку; «Пропустити» шле decline
 *   5 інша задача: картки першої зникають одразу, жодної відповіді з переходу; після повернення запит на місці
 *   6 два вікна: відповідь в одному закриває картку в другому; справжній пізній клік у другому (до того, як воно дізналось) не дає помилки
 *   7 лише клавіатурою: Tab від пілюлі доходить до кнопок картки (фокус ніхто не краде), Enter відповідає; група має назву
 *   8 над відкритим композером картка стоїть над усім острівцем і не перекриває композер
 *   9 під нерухомим курсором зʼявилась нова картка: клік по ній відхилено, пізніше проходить
 *  10 картка відповіла в іншому вікні: та, що заїхала на її місце, клік у межах утримання відхиляє
 *  11 нова картка приходить під нерухомий курсор (подія потоку з гачка): клік у межах утримання відхилено, потім проходить
 *  12 картки зсунулись без зміни набору (Esc закрив композер під курсором): клік у межах утримання відхилено
 *  13 півзаповнена форма питання переживає відкриття панелі й закриття (F-7): картки повертаються з тим самим вибором
 *  14 зміна мови перебудовує острівець, а підйом тостів над картками лишається (F-10)
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, P, boot as bootKit } from "./_agent-kit.mjs";

const PORT_BASE = 48200;   // один на файл (іншим завданням — 48100, 48300…48500): тести йдуть послідовно, кожен піднімає свій сервер на `PORT_BASE + hrtime % 100`

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, port, scenario, tasks) => bootKit(browser, t, port, scenario, tasks, {}, { place: null });

const CARDS = "#hud #isl-cards";
const PERM = `${CARDS} .agc-card--perm`;
const ASKC = `${CARDS} .agc-card--ask`;
const TOP = "#hud .ds-island__top";
const FIELD = '[data-agm="composer"] .ds-reply__ta';
const WORD = "#hud .ds-island__pill .ds-island__w:not([data-reserve]):not([data-leaving])";
const LIVE = "#hud #isl-cards-live";
const DOT = "#hud .ds-island__pill .ds-island__alert--wait";
const panelShown = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden);
const answers = (page) => { const log = []; page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/(permission|answer)(\?|$)/.test(r.url())) log.push(r.url()); }); return log; };

/** «Тут» обрано, панель закрита: далі агента відкриває лише пілюля (композер над острівцем). */
async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
/** Перейти в іншу задачу, нічого не відкриваючи (`goTask` кіта відкриває ПАНЕЛЬ). */
async function switchTask(page, id) {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id, { timeout: 15000 });
  await page.waitForSelector(COUNTER, { timeout: 15000 });
}
/** Надіслати текст із композера над острівцем і закрити композер: далі видно лише картку над острівцем. */
async function askFromIsland(page, text) {
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill(text);
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.waitForSelector(TOP, { state: "hidden" }).catch(() => {});
}
const CARD_OF = (scenario) => (scenario === "ask" ? ASKC : PERM);   // сценарій питання чекає картку питання, решта — дозволу: кожен чекає СВОЮ картку
async function permOnIsland(t, base, scenario = "perm_write", tasks = ["t1"]) {
  const k = await boot(t, base, scenario, tasks);
  await chooseInside(k.page);
  await askFromIsland(k.page, "пиши");
  await k.page.locator(CARD_OF(scenario)).first().waitFor({ timeout: 25000 });
  return k;
}
/** Гачок вікна B: обгортає слухачів `EventSource`. `permission.done` і `ask.done` стоять у черзі, поки `__hold`; `__release()` віддає їх. `__fire(тип, подія)` викликає слухачів так, ніби подія прийшла з потоку (для «нової картки»); `__lastPerm` — остання справжня подія `permission`. */
const HOOK = `(() => {
  const reg = new Map(); const queue = []; window.__hold = false; window.__lastPerm = null;
  const add = EventSource.prototype.addEventListener;
  EventSource.prototype.addEventListener = function (type, fn, o) {
    let w = fn;
    if (type === "permission.done" || type === "ask.done") w = (m) => { if (window.__hold) queue.push(() => fn.call(this, m)); else fn.call(this, m); };
    else if (type === "permission" || type === "ask") { w = (m) => { if (type === "permission") { try { window.__lastPerm = JSON.parse(m.data); } catch { /* не JSON */ } } return fn.call(this, m); }; (reg.get(type) ?? reg.set(type, []).get(type)).push(w); }
    return add.call(this, type, w, o);
  };
  window.__release = () => { window.__hold = false; for (const f of queue.splice(0)) f(); };
  window.__fire = (type, obj) => { for (const f of reg.get(type) ?? []) f({ data: JSON.stringify(obj) }); };
})();`;
/** Друге вікно з гачком: уже на «Тут» із карткою над острівцем. */
async function windowB(context, server) {
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.addInitScript(HOOK);
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  return b;
}
const GUARD = 500;   // `GUARD_MS` карток
const requestOf = (page) => page.locator(`${CARDS} .agc-card`).first().getAttribute("data-request");

test("1: запит дозволу при закритій панелі — картка над острівцем, пілюля «Чекає» з бурштиновою крапкою; «Дозволити» закриває картку й крапку", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  assert.equal(await page.locator(`${LIVE}`).getAttribute("role"), "status", "жива область для читача екрана");
  await page.waitForFunction((sel) => (document.querySelector(sel)?.textContent ?? "").trim() !== "", LIVE, { timeout: 3000 });   // текст стає через мить після очищення: той самий рядок двічі теж промовляється
  assert.equal(await page.locator(CARDS).getAttribute("aria-live"), null, "сама група не `aria-live`: її вміст перемальовується");
  assert.notEqual(await page.locator(LIVE).evaluate((e) => getComputedStyle(e).display), "none", "область не ховається display:none");
  assert.equal(await page.locator(DOT).count(), 1);
  assert.equal(await panelShown(page), false, "панель закрита");
  assert.equal((await page.locator(WORD).textContent()).trim(), "Чекає");
  assert.equal(await page.locator(DOT).count(), 1, "бурштинова крапка");
  assert.equal(await page.locator("#hud .ds-island__alert:not(.ds-island__alert--wait)").count(), 0, "червоної нема: слот один");
  const card = await page.locator(PERM).first().boundingBox(), isl = await page.locator("#hud .ds-island").boundingBox();
  assert.ok(card.y + card.height <= isl.y + 1, `картка не над острівцем: ${card.y + card.height} > ${isl.y}`);
  await page.waitForTimeout(GUARD + 100);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  await page.waitForFunction((sel) => !document.querySelector(sel), "#hud .ds-island__alert--wait", { timeout: 15000 });
  assert.equal(await page.locator(LIVE).count(), 1, "область лишається в DOM");
  assert.equal(((await page.locator(LIVE).textContent()) ?? "").trim(), "", "без карток область порожня");
  assert.deepEqual(page.__errors, []);
});

test("2: одне місце за раз — панель відкрита: картка в чаті, над острівцем нема; закрита — знову над острівцем", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));   // місце «в панелі»: пілюля відкриває панель, а не композер над острівцем
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  assert.equal(await page.locator(PERM).count(), 0, "над острівцем картки нема, поки панель відкрита");
  assert.equal(await page.locator(`${P} .agc-card--perm:not(:has(.agc-card__done))`).count(), 1, "картка в чаті");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.locator(PERM).first().waitFor({ timeout: 5000 });
  assert.equal(await page.locator(PERM).count(), 1, "чат не на екрані (інша вкладка) — запит над острівцем, його видно");
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 5000 });
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "hidden" });
  await page.locator(PERM).first().waitFor({ timeout: 5000 });
  assert.equal(await page.locator(PERM).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("3: подвійний клік — один запит; кнопки зникають одразу", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  const log = answers(page);
  const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
  await page.waitForTimeout(GUARD + 100);
  await btn.dblclick({ delay: 0 });
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.equal(log.length, 1, `відповідей ${log.length}, а мало бути одна`);
  assert.deepEqual(page.__errors, []);
});

test("4: питання — «Відповісти» без вибору не шле, пояснює в картці й не утримує; вибрана форма переживає перемальовку; «Пропустити» шле decline", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "ask");
  const log = answers(page);
  await page.waitForTimeout(GUARD + 100);                                  // картка вже доросла до кліку
  await page.locator(`${ASKC} [data-agm-act="ask-accept"]`).first().click();
  await page.locator(`${ASKC} .agc-turn--err`).first().waitFor({ timeout: 3000 });
  assert.equal(log.length, 0, "неповна відповідь не шлеться");
  assert.equal(await page.locator(ASKC).count(), 1, "картка лишилась");
  await page.locator(`${ASKC} input[type="radio"]`).first().check();
  await page.evaluate(() => window.__dcAgmPaint?.());                      // перемальовка острівця (модель та сама, вузол не міняється або міняється з поверненням форми)
  await page.waitForTimeout(150);
  assert.equal(await page.locator(`${ASKC} input[type="radio"]:checked`).count(), 1, "вибір пережив перемальовку");
  await page.locator(`${ASKC} [data-agm-act="ask-decline"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), ASKC, { timeout: 15000 });
  assert.equal(log.length, 1);
  assert.deepEqual(page.__errors, []);
});

test("5: інша задача — картка першої не відповідає на запит першої з другої; після повернення запит на місці", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "perm_write", ["t1", "t2"]);
  const request = await page.locator(PERM).first().getAttribute("data-request");
  const log = answers(page);
  await switchTask(page, "t2");
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 5000 });   // ключ області змінився: картки першої зникають одразу, не чекаючи опиту
  await page.locator(COUNTER).click().catch(() => {});
  assert.equal(await page.locator(`${CARDS} [data-request="${request}"]`).count(), 0, "картка запиту першої задачі в другій не показується");
  assert.equal(log.length, 0, "жодної відповіді з переходу");
  await switchTask(page, "t1");
  if (await page.locator(P).isVisible()) await page.locator(COUNTER).click();
  await page.locator(`${CARDS} [data-request="${request}"]`).first().waitFor({ timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("6: два вікна — гачок тримає відповідь у другому; справжній пізній клік там: відповідь < 500 і рівно один POST; після `__release()` картка йде, помилок нема", async (t) => {
  const { page: a, context, server } = await permOnIsland(t, PORT_BASE);
  const b = await windowB(context, server);
  const posts = [], statuses = [];
  b.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) posts.push(r.url()); });
  b.on("response", (r) => { if (r.request().method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) statuses.push(r.status()); });
  await b.evaluate(() => { window.__hold = true; });                       // B не дізнається про відповідь, доки не відпустимо
  await a.waitForTimeout(GUARD + 100);
  await a.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await a.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  await b.waitForTimeout(400);
  assert.equal(await b.locator(PERM).count(), 1, "B ще показує картку: `.done` затримано");
  await b.locator(`${PERM} [data-option="allow_once"]`).first().click();   // справжній пізній клік
  const until = Date.now() + 8000;
  while (statuses.length < 1 && Date.now() < until) await b.waitForTimeout(100);
  assert.equal(posts.length, 1, `із B вийшов рівно один POST: ${posts.length}`);
  assert.ok(statuses.length === 1 && statuses[0] < 500, `відповідь сервера < 500: ${statuses}`);
  await b.evaluate(() => window.__release());
  await b.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("7: лише клавіатурою — Tab від пілюлі доходить до кнопок картки, фокус ніхто не краде; Enter відповідає; група має назву", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  assert.equal(await page.getAttribute(`${CARDS} [role="group"]`, "aria-label"), "Запити агента");
  assert.match(await page.getAttribute("#hud .ds-island__pill", "aria-label"), /Чекає/);
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest?.("#isl-cards")), false, "поява картки фокус не забрала");
  await page.locator("#hud .ds-island__pill").focus();
  let reached = false;
  for (let i = 0; i < 14 && !reached; i += 1) {                           // Tab від пілюлі: інструменти, потім картки
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => !!document.activeElement?.closest?.("#isl-cards"));
  }
  assert.equal(reached, true, "Tab від пілюлі доходить до карток");
  await page.waitForTimeout(GUARD + 100);
  await page.keyboard.press("Enter");
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(await page.evaluate(() => document.activeElement === document.body), false, "картка пішла — фокус не впав на body (пілюля або інша картка)");
  assert.deepEqual(page.__errors, []);
});

test("8: над відкритим композером картка стоїть над усім острівцем і не перекриває поле", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  /* Композер відкривається з анімацією, і картка їде разом із ним: обидві міряємо в ОДНОМУ кадрі, і так кожен кадр (два окремі заміри дали б різні кадри й хибне перекриття). */
  await page.evaluate(([c, t]) => {
    window.__gaps = [];
    const f = () => { const card = document.querySelector(c), top = document.querySelector(t); if (card && top) window.__gaps.push(top.getBoundingClientRect().top - card.getBoundingClientRect().bottom); requestAnimationFrame(f); };
    f();
  }, [PERM, TOP]);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  const gaps = await page.evaluate(() => window.__gaps);
  assert.ok(gaps.length > 5, `кадрів з обома: ${gaps.length}`);
  assert.ok(Math.min(...gaps) >= -1, `картка перекриває композер на ${-Math.min(...gaps)}`);
  await field.fill("лишається");
  await page.waitForTimeout(GUARD + 100);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.equal(await field.inputValue(), "лишається", "відповідь на картку чернетки не чіпає");
  assert.deepEqual(page.__errors, []);
});

/** Дві відповіді поспіль (сценарій `perm_two_writes`): друга картка зʼявляється ЛИШЕ після відповіді на першу. */
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

test("9: під нерухомим курсором зʼявилась нова картка — клік по ній відхилено; після утримання проходить", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "perm_two_writes");
  const log = answers(page);
  const first = await requestOf(page);
  await page.waitForTimeout(GUARD + 100);
  const at = centre(await page.locator(`${PERM} [data-option="allow_once"]`).first().boundingBox());
  await page.mouse.click(at.x, at.y);                                      // відповідь на першу
  await page.waitForFunction((r) => { const c = document.querySelector("#isl-cards .agc-card"); return !!c && c.dataset.request !== r; }, first, { timeout: 15000 });
  await page.mouse.click(at.x, at.y);                                      // курсор нерухомий: під ним уже ДРУГА картка
  await page.waitForTimeout(250);
  assert.equal(log.length, 1, `друга картка відповіла наосліп: ${log.length}`);
  assert.equal(await page.locator(`${CARDS} .agc-card`).count(), 1, "друга картка лишилась");
  await page.waitForTimeout(GUARD);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(log.length, 2, "по закінченні утримання відповідь проходить");
  assert.deepEqual(page.__errors, []);
});

test("10: картка відповіла в іншому вікні — та, що заїхала на її місце, клік у межах утримання відхиляє", async (t) => {
  const { page: a, context, server } = await permOnIsland(t, PORT_BASE, "perm_two_writes");
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  const first = await requestOf(b);
  const logB = answers(b);
  await b.waitForTimeout(GUARD + 100);
  const at = centre(await b.locator(`${PERM} [data-option="allow_once"]`).first().boundingBox());
  await a.waitForTimeout(GUARD + 100);
  await a.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await b.waitForFunction((r) => { const c = document.querySelector("#isl-cards .agc-card"); return !!c && c.dataset.request !== r; }, first, { timeout: 25000 });
  await b.mouse.click(at.x, at.y);                                         // пальець ще на місці першої картки: під ним уже друга
  await b.waitForTimeout(250);
  assert.equal(logB.length, 0, "друге вікно відповіло наосліп на картку, що заїхала");
  assert.equal(await b.locator(`${CARDS} .agc-card`).count(), 1);
  await b.waitForTimeout(GUARD);
  await b.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await b.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(logB.length, 1);
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("11: нова картка приходить під нерухомий курсор (подія потоку) — клік по ній у межах утримання відхилено, пізніше проходить", async (t) => {
  const { context, server } = await permOnIsland(t, PORT_BASE);
  const b = await windowB(context, server);
  const posts = [];
  await b.route("**/api/agent/permission*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  b.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) posts.push(r.url()); });
  await b.waitForTimeout(GUARD + 100);
  /* Подія й перший клік — в ОДНОМУ `evaluate`: подія, кадр, клік по кнопці новачка. Відстань між ними — кадр, а не повільна машина. */
  const clicked = await b.evaluate(async () => {
    window.__fire("permission", { ...window.__lastPerm, request: "syn-1" });
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector('#isl-cards .agc-card[data-request="syn-1"] [data-option="allow_once"]');
      if (el) { el.click(); return true; }
    }
    return false;
  });
  assert.equal(clicked, true, "картка новачка зʼявилась");
  const top = b.locator(`${CARDS} .agc-card[data-request="syn-1"] [data-option="allow_once"]`).first();
  await b.waitForTimeout(250);
  assert.equal(posts.length, 0, "нова картка відповіла наосліп");
  await b.waitForTimeout(GUARD);
  await top.click();
  const until = Date.now() + 5000;
  while (posts.length < 1 && Date.now() < until) await b.waitForTimeout(100);
  assert.equal(posts.length, 1, "по закінченні утримання клік проходить");
  assert.deepEqual(b.__errors, []);
});

test("12: картки зсунулись без зміни набору (Esc закрив композер під нерухомим курсором) — клік у межах утримання відхилено, пізніше проходить", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  const log = answers(page);
  const field = page.locator(`${TOP} ${FIELD}`);
  const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
  await page.waitForTimeout(GUARD + 100);
  await page.locator(COUNTER).click();
  await field.waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector(TOP, { state: "hidden" });
  await page.waitForTimeout(GUARD + 300);
  const at = centre(await btn.boundingBox());                              // де кнопка стоїть при закритому композері
  await page.locator(COUNTER).click();
  await field.waitFor({ timeout: 10000 });
  await page.waitForTimeout(GUARD + 300);                                  // картки піднялись над композером, утримання минуло
  await page.mouse.move(at.x, at.y);
  await page.keyboard.press("Escape");                                     // композер закрився: картки опустились під курсор
  await page.waitForSelector(TOP, { state: "hidden" });
  const until = Date.now() + 3000;                                          // картка вже під курсором: інакше клік схибив би й тест нічого б не довів
  let off = Infinity;
  while (off > 2 && Date.now() < until) { const c = centre(await btn.boundingBox()); off = Math.hypot(c.x - at.x, c.y - at.y); if (off > 2) await page.waitForTimeout(50); }
  assert.ok(off <= 2, `кнопка стала під курсор (відхилення ${off} px)`);
  assert.equal(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#isl-cards [data-option="allow_once"]'), [at.x, at.y]), true, "під курсором — кнопка картки");
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(250);
  assert.equal(log.length, 0, "картка, що зсунулась під курсор, відповіла наосліп");
  await page.waitForTimeout(GUARD + 200);
  await btn.click();
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(log.length, 1);
  assert.deepEqual(page.__errors, []);
});

test("13: F-7 — півзаповнена форма питання переживає відкриття панелі й закриття: картки повертаються з тим самим вибором", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "ask");
  await page.locator(`${ASKC} input[type="radio"]`).first().check();
  assert.equal(await page.locator(`${ASKC} input[type="radio"]:checked`).count(), 1);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));   // пілюля відкриває панель, а не композер
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 5000 });   // чат на екрані: картки над острівцем зникли
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "hidden" });
  await page.locator(ASKC).first().waitFor({ timeout: 5000 });
  assert.equal(await page.locator(`${ASKC} input[type="radio"]:checked`).count(), 1, "вибір повернувся разом із картками");
  assert.deepEqual(page.__errors, []);
});

test("14: F-10 — зміна мови перебудовує острівець, а підйом тостів над картками лишається (`--island-lift` не обнуляється)", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  const lift = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-lift")) || 0);
  await page.waitForFunction(() => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-lift")) || 0) > 0, null, { timeout: 5000 });
  /* Охоронець F-10 — ЖУРНАЛ вимірів нижче (`window.__f10`); обидві перевірки «> 0» (тут і після зміни мови) — лише контроль розумності: стале значення саме одужує за кілька кадрів. */
  const before = await lift();
  assert.ok(before > 0, `картка над острівцем піднімає тости: ${before}`);
  await page.locator(COUNTER).click();                                     // композер над острівцем: секція `top` ВІДКРИТА, коли мова міняється
  await page.locator(`${TOP} ${FIELD}`).waitFor({ timeout: 10000 });
  const topH = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-top-h")) || 0);
  await page.waitForFunction(() => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-top-h")) || 0) > 0, null, { timeout: 5000 });
  const h0 = await topH();
  /* Стале значення саме одужує за кілька кадрів (спостерігач розміру, повторна розмальовка), тож за значенням після очікування охоронця не вийде: ЖУРНАЛ кожного виміру. Вимір, що стався, поки в острівці нема картки чи відкритої секції, — це і є помилка F-10 (міряли порожній острівець). */
  await page.evaluate(() => { const h = document.querySelector("#hud .island"); const f = h.__fit; const m = f.measure; window.__f10 = []; f.measure = () => { window.__f10.push({ cards: !!h.querySelector("#isl-cards .agc-card"), top: !!h.querySelector(".ds-island__top") }); return m(); }; });
  await page.evaluate(async () => { const { setLang } = await import("/app/i18n.js"); setLang("en"); window.__dcAgmPaint?.(); });   // мова змінилась, острівець перемальовується: `remountIfLangChanged`
  await page.waitForFunction((sel) => /Waiting/.test(document.querySelector(sel)?.textContent ?? ""), WORD, { timeout: 8000 });
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => window.__f10);
  assert.ok(log.length >= 1, "перебудова виміряла острівець");
  assert.deepEqual(log.filter((x) => !x.cards || !x.top), [], `жоден вимір не бачив острівця без картки чи секції: ${JSON.stringify(log)}`);
  assert.ok((await lift()) > 0, `після зміни мови підйом не обнулився: ${await lift()}`);
  assert.ok((await topH()) > 0, `після зміни мови висота верхньої секції (композер) не обнулилась: ${await topH()} (було ${h0})`);
  assert.equal(await page.locator(`${CARDS} .agc-card`).count(), 1, "картка пережила перебудову");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
