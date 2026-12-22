/**
 * Композер над острівцем (B2a, задачі 4–6) проти ПІДРОБНОГО `claude` (стенд `_agent-kit.mjs`). Місце агента не сіється (`place: null`): перше відкриття — над острівцем.
 *   1 перший раз — композер над острівцем, пілюля натиснута; друге натискання закриває, фокус — на пілюлі; перезавантаження пам'ятає місце, не відкритість
 *   2 не «Тут» (спосіб «Зовні») — замість композера картка «агент у вашому вікні» там, де агента відкривали востаннє; місце в сховищі не затерте
 *   3 переїзд «У панель» ⇄ «В острівець»: ТОЙ САМИЙ вузол поля (чернетка, виділення), фокус у полі, місце запам'ятане
 *   4 Esc: спершу приціл, потім композер; з поля теж; фокус — на пілюлі
 *   5 інша задача: композер закривається, чернетка повертається разом із задачею
 *   6 торець: «↑ N» над пачкою шле ЛИШЕ пачку (запит без тексту), чернетка лишається; подвійний клік — один запит; порожній торець у черзі скасовує чергу
 *   7 текст у полі й закритий композер: торець нічого не шле «непомітно» (C7); хід у черзі — порожній торець, клік скасовує чергу
 *   8 підказки: композер у панелі й над острівцем веде ОДНА DS-плашка (не дві)
 *   9 перемальовка ряду інструментів не губить фокус кнопки
 *  10 торець лише коли композера не видно: відкритий композер у панелі (вкладка «Чат») торця не має
 *  11 збій відправки — у примітці композера (обидва місця), зникає з наступною правкою; без композера — тост з тим самим реченням
 *  12 замок 500 мс: подвійний клік по торцю, поки хід іде (черга лишається, `aria-pressed` лишається), і той, що стартує хід одразу (ні панель, ні композер не відкриваються)
 *  13 зміна мови з відкритим композером: назви групи й поля, текст, секція лишається відкритою, вузол поля той самий
 *  14 надісланий текст не повертається зі `sessionStorage`: перезавантаження ПІСЛЯ відповіді на запит (посеред відправки — тест 16: текст зберігається)
 *  15 IME-композиція посеред відправки не ховає її результат: після `compositionend` поле дорівнює стану (F-1)
 *  16 перезавантаження посеред відправки, що не дійшла до сервера, не губить текст (F-3)
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { COUNTER, P, addPin, batchOf, boot as bootKit, persisted } from "./_agent-kit.mjs";
import { armAim, aimOn } from "./_island-pill.mjs";

const ONE_PORT_BASE = 47300;
const OUTSIDE_PORT_BASE = 47400;
const MOVE_PORT_BASE = 47500;
const ESC_PORT_BASE = 47600;
const TASKS_PORT_BASE = 47700;
const CAP_PORT_BASE = 47800;
const TIPS_PORT_BASE = 47900;
const QUEUE_PORT_BASE = 47200;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, port, scenario, tasks, env) => bootKit(browser, t, port, scenario, tasks, env, { place: null });

const TOP = "#hud .ds-island__top";
const FIELD = '[data-agm="composer"] .ds-reply__ta';
const CAP = '#hud [data-island="send"]';
const placeOf = (page) => page.evaluate(() => localStorage.getItem("dc-agent-place"));
const panelShown = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden);
const pillPressed = (page) => page.locator(COUNTER).getAttribute("aria-pressed");
/** Спосіб «Тут» обрано (у цьому середовищі «Тут» — типовий спосіб, перше відкриття без вибору — над острівцем); панель закрита, місце в сховищі не писалось. */
async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
  assert.equal(await placeOf(page), null, "примусова панель місця не пише");
}
/** Перейти в іншу задачу, нічого не відкриваючи (`goTask` кіта відкриває ПАНЕЛЬ: тут місце не сіється, пілюля відкрила б композер над острівцем). */
async function switchTask(page, id) {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id, { timeout: 15000 });
  await page.waitForSelector(COUNTER, { timeout: 15000 });
}
const openTop = async (page) => { await page.locator(COUNTER).click(); await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 }); };

test("1: перший раз — над острівцем; пілюля натиснута; друге натискання закриває, фокус на пілюлі; перезавантаження пам'ятає місце, не відкритість", async (t) => {
  const { page } = await boot(t, ONE_PORT_BASE, "turn_text");
  await chooseInside(page);
  await openTop(page);
  assert.equal(await pillPressed(page), "true");
  assert.equal(await panelShown(page), false, "панель не відкрилась");
  assert.equal(await page.locator(`${TOP} [data-agm="composer"]`).count(), 1, "композер у секції острівця");
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "у панелі його нема: вузол один");
  assert.equal(await page.evaluate(() => document.activeElement?.matches?.(".ds-reply__ta")), true, "фокус у полі");
  await page.locator(COUNTER).click();
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });
  assert.equal(await pillPressed(page), "false");
  assert.equal(await page.evaluate(() => document.activeElement?.matches?.('[data-island="agent"]')), true, "фокус повернувся на пілюлю");
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  assert.equal(await page.locator(TOP).count(), 0, "після перезавантаження закрито (запам'ятовується місце, не відкритість)");
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${TOP} ${FIELD}`, { timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("2: спосіб «Зовні» — картка там, де агента відкривали востаннє (над острівцем чи в панелі), а не композер; збережене місце не затерте", async (t) => {
  const { page } = await boot(t, OUTSIDE_PORT_BASE, "turn_text");
  await chooseInside(page);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${TOP} ${FIELD}`);
  await page.locator(COUNTER).click();
  await page.waitForSelector(TOP, { state: "detached" });
  await page.locator(COUNTER).click();                             // відкрити (острівець), перейти в панель через шапку
  await page.waitForSelector(`${TOP} ${FIELD}`);
  await page.locator('[data-agm-act="place"][data-place="panel"]').click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "outside", null, { timeout: 10000 });   // перемикання йде запитом: без очікування пілюля встигла б відкрити композер, який тут же впав би в панель
  await page.locator(COUNTER).click();                             // закрити панель
  await page.waitForSelector(P, { state: "hidden" });
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "island"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${TOP} .agc-own`, { timeout: 10000 });
  assert.equal(await page.locator('[data-agm="composer"]').count(), 0, "«Зовні» композера не має ніде");
  assert.equal(await page.locator(".agc-own").count(), 1, "картка одна");
  assert.equal(await panelShown(page), false, "збережене «над острівцем»: панель не відкривається");
  assert.equal(await pillPressed(page), "true");
  assert.equal(await placeOf(page), "island", "вибір не затерто");
  await page.locator(COUNTER).click();                             // закрити картку
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) .agc-own[data-place="panel"]`, { timeout: 10000 });
  assert.equal(await page.locator(TOP).count(), 0, "збережене «панель»: над острівцем нічого");
  assert.equal(await page.locator('[data-agm="composer"]').count(), 0, "«Зовні» композера не має ніде");
  assert.equal(await placeOf(page), "panel", "вибір не затерто");
  assert.deepEqual(page.__errors, []);
});

test("3: «У панель» ⇄ «В острівець» — ТОЙ САМИЙ вузол поля: чернетка, виділення й фокус живуть; місце запам'ятане", async (t) => {
  const { page } = await boot(t, MOVE_PORT_BASE, "turn_text");
  await chooseInside(page);
  await openTop(page);
  const ta = page.locator(`${TOP} ${FIELD}`);
  await ta.fill("first line\nsecond line");
  await ta.evaluate((el) => { el.setSelectionRange(3, 9); window.__ta = el; });
  await page.locator('[data-agm-act="place"][data-place="panel"]').click();
  await page.waitForSelector(`${P}:not([hidden]) ${FIELD}`);
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });
  assert.equal(await page.locator(FIELD).count(), 1, "поле одне, не два");
  assert.equal(await page.evaluate(() => document.querySelector('[data-agm="composer"] .ds-reply__ta') === window.__ta), true, "вузол той самий, не копія");
  assert.deepEqual(await page.evaluate(() => [window.__ta.value, window.__ta.selectionStart, window.__ta.selectionEnd]), ["first line\nsecond line", 3, 9]);
  assert.equal(await page.evaluate(() => document.activeElement === window.__ta), true, "фокус у полі після переїзду");
  assert.equal(await placeOf(page), "panel");
  await page.locator('[data-agm-act="place"][data-place="island"]').click();
  await page.waitForSelector(`${TOP} ${FIELD}`);
  assert.equal(await page.evaluate(() => document.querySelector('[data-agm="composer"] .ds-reply__ta') === window.__ta), true, "і назад — той самий вузол");
  assert.equal(await page.evaluate(() => window.__ta.value), "first line\nsecond line");
  assert.equal(await placeOf(page), "island");
  assert.equal(await panelShown(page), false, "переїзд в острівець панель закрив");
  /* Меню в композері переїжджає разом із ним і працює з обох місць. */
  await page.locator('[data-agm-menu="mode"]').click();
  await page.waitForSelector(".ds-menu:popover-open");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".ds-menu:popover-open"));
  assert.equal(await page.locator(TOP).count(), 1, "Esc закрив лише меню, композер лишився");
  assert.deepEqual(page.__errors, []);
});

test("4: Esc — спершу приціл, потім композер; і з поля, і з оболонки; фокус — на пілюлі", async (t) => {
  const { page } = await boot(t, ESC_PORT_BASE, "turn_text");
  await chooseInside(page);
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("keep me");
  await page.evaluate(() => document.activeElement?.blur?.());
  await armAim(page);
  assert.equal(await aimOn(page), true);
  await page.keyboard.press("Escape");
  assert.equal(await aimOn(page), false, "перший Esc — приціл");
  assert.equal(await page.locator(`${TOP} ${FIELD}`).count(), 1, "композер ще відкритий");
  await page.keyboard.press("Escape");
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });
  assert.equal(await page.evaluate(() => document.activeElement?.matches?.('[data-island="agent"]')), true);
  await openTop(page);
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "keep me", "закриття текст не губить");
  await page.locator(`${TOP} ${FIELD}`).press("Escape");           // з поля: без прицілу — закриває
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });
});

test("5: інша задача — композер закривається, чернетка повертається разом із задачею", async (t) => {
  const { page } = await boot(t, TASKS_PORT_BASE, "turn_text", ["t1", "t2"]);
  await chooseInside(page);
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("draft of t1");
  await switchTask(page, "t2");
  await page.waitForSelector(TOP, { state: "detached", timeout: 5000 });   // закриття йде з перемальовкою «Дому», не в тому ж кадрі
  assert.equal(await page.locator(TOP).count(), 0, "композер над острівцем закрито, коли задачу змінено");
  assert.equal(await page.locator('[data-agm="composer"]').count(), 0, "після зміни задачі композера нема ніде (ні над острівцем, ні в панелі)");
  await switchTask(page, "t1");
  await openTop(page);                                             // композер закрився разом із задачею; чернетка чекає в контролері й повертається, щойно його відкрито знову
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "draft of t1", "чернетка не втрачена");
});

test("6: торець «↑ N» шле ЛИШЕ пачку (запит без тексту), чернетка лишається в полі; подвійний клік — один запит", async (t) => {
  const { page } = await boot(t, CAP_PORT_BASE, "turn_text");
  await chooseInside(page);
  await addPin(page, "Перша правка", 120);
  await persisted(page, "Перша правка");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 20000 });
  assert.equal(await page.locator(`${CAP} .ds-island__send-n`).textContent(), "1");
  assert.equal(await page.locator("#hud .ds-island__tally").count(), 0, "число лише в торці, не в пілюлі");
  /* Чернетка в закритому композері: торець її не бачить і не шле (C7). */
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("secret draft");
  await page.locator('[data-agm-act="collapse"]').click();
  await page.waitForSelector(TOP, { state: "detached" });
  const sends = [];
  await page.route("**/api/agent/send", async (route) => { sends.push(JSON.parse(route.request().postData() || "{}")); await route.continue(); });
  await page.locator(CAP).dblclick();
  await page.waitForTimeout(800);
  assert.equal(sends.length, 1, "подвійний клік — один запит");
  assert.equal(sends[0].text, "", "торець не шле чернетку, якої дизайнер не бачить");
  let turns = [];
  for (let i = 0; i < 40 && !turns.length; i += 1) {                // хід закінчується не миттєво: чекаємо, поки він з'явиться в пачці як останній
    await page.waitForTimeout(250);
    turns = await page.evaluate(async () => { const j = await (await fetch("/t/t1/api/agent/batch", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json(); return [...j.turns, j.last].filter(Boolean).map((x) => x.pins.length); });
  }
  assert.deepEqual(turns, [1], "пін пішов у хід (сценарій «turn_text» його не закриває: після ходу він знову в пачці, тож порожньої пачки не чекаємо)");
  await openTop(page);
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "secret draft", "чернетка лишилась у полі");
});

test("7: чернетка без пачки — торця нема (текст «непомітно» не йде); хід у черзі — порожній торець із годинником, клік скасовує чергу й піни вертаються в пачку", async (t) => {
  const { page } = await boot(t, QUEUE_PORT_BASE, "long");
  await chooseInside(page);
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("only text");
  await page.locator('[data-agm-act="collapse"]').click();
  await page.waitForSelector(TOP, { state: "detached" });
  assert.equal(await page.locator(CAP).count(), 0, "є лише чернетка: торця нема");
  await addPin(page, "Перша", 120);
  await persisted(page, "Перша");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.locator(CAP).click();                                 // хід іде («long» чекає)
  await page.waitForFunction(() => !document.querySelector('#hud [data-island="send"]'), null, { timeout: 20000 });
  await addPin(page, "Друга", 200);
  await persisted(page, "Друга");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.waitForTimeout(700);                                  // замок кліку торця (500 мс) минув: інакше другий клік гасне
  await page.locator(CAP).click();                                 // другий хід стає в чергу
  await page.waitForSelector(`${CAP}[aria-pressed="true"]`, { timeout: 20000 });
  assert.equal(await page.locator(`${CAP} .ds-island__send-n`).textContent(), "1", "порожній торець лічить піни ходу в черзі");
  await page.waitForTimeout(700);                                  // замок кліку торця
  await page.locator(CAP).click();                                 // скасувати чергу
  await page.waitForFunction(() => document.querySelector('#hud [data-island="send"]')?.getAttribute("aria-pressed") !== "true", null, { timeout: 20000 });
  assert.equal(await page.locator(`${CAP} .ds-island__send-n`).textContent(), "1", "пін повернувся в пачку: заповнений торець «↑ 1»");
  assert.equal(await page.locator(`${CAP} .ds-island__send-n`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("8: підказки композера — одна DS-плашка в обох місцях: стоїть у панелі й над острівцем, двох разом не буває", async (t) => {
  const { page } = await boot(t, TIPS_PORT_BASE, "turn_text");
  await chooseInside(page);
  await openTop(page);
  const tips = () => page.evaluate(() => [...document.querySelectorAll(".ds-tip")].filter((e) => e.matches(":popover-open")).length);
  const legacy = () => page.evaluate(() => ({ nodes: document.querySelectorAll("#dc-tip").length, on: document.querySelectorAll("#dc-tip.on").length }));
  const hoverOne = async (sel, where) => {
    await page.mouse.move(0, 0);
    await page.locator(sel).hover();
    await page.waitForFunction(() => [...document.querySelectorAll(".ds-tip")].filter((e) => e.matches(":popover-open")).length === 1, null, { timeout: 4000 });
    await page.waitForTimeout(900);                                                          // довше за затримку загальної плашки (500 мс): якби вона збиралась показатись, вона вже тут
    assert.equal(await tips(), 1, `${where}: рівно одна відкрита DS-плашка`);
    assert.deepEqual(await legacy(), { nodes: 1, on: 0 }, `${where}: загальна плашка (#dc-tip) змонтована й мовчить`);
  };
  await page.locator(`${TOP} ${FIELD}`).fill("x");                                          // кругла «Відправити» з підказкою (`data-tip`) активна лише з текстом
  await hoverOne(`${TOP} [data-agm-act="send"]`, "над острівцем");
  await page.locator(`${TOP} [data-agm-act="place"][data-place="panel"]`).click();           // переїзд у панель (текст у полі той самий)
  await page.waitForSelector(`${P} [data-agm="composer"]`);
  await hoverOne(`${P} [data-agm="composer"] [data-agm-act="send"]`, "у панелі");
});

test("9: перемальовка ряду інструментів (зміна прицілу, число, місце) не губить фокус кнопки в ряду", async (t) => {
  const { page } = await boot(t, TIPS_PORT_BASE, "turn_text");
  await chooseInside(page);
  const btn = page.locator('#isl-tools [data-act="inspector"], #isl-tools [data-act="cmtaim"]').first();
  await btn.focus();
  const act = await btn.getAttribute("data-act");
  await page.evaluate(() => window.dispatchEvent(new Event("storage")));      // не наша подія: нічого не міняє
  await page.evaluate(() => window.__dcAgmPaint?.());
  await armAim(page);                                                          // озброєння перемальовує ряд (режими прицілу)
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  await page.keyboard.press("Escape");                                         // знято приціл: ряд перемальовано знову
  await page.waitForFunction(() => window.__dcCmtAim() === false);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.act ?? null), act, "фокус лишився на кнопці ряду: озброєння й зняття прицілу його не забрали");
  assert.deepEqual(page.__errors, []);
});

test("10: торець — лише коли композера не видно: відкритий композер у панелі (вкладка «Чат») торця не має, закритий — має", async (t) => {
  const { page } = await boot(t, CAP_PORT_BASE, "turn_text");
  await chooseInside(page);
  await addPin(page, "Перша правка", 120);
  await persisted(page, "Перша правка");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) ${FIELD}`, { timeout: 20000 });
  assert.equal(await page.locator(CAP).count(), 0, "композер у панелі видно — торця нема, відправляє кругла «↑» композера");
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "hidden" });
  await page.waitForSelector(CAP, { timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("11: збій відправки — у примітці композера (над острівцем), зникає з наступною правкою; торець без композера — тост з тим самим реченням", async (t) => {
  const { page } = await boot(t, QUEUE_PORT_BASE, "turn_text");
  await chooseInside(page);
  await page.route("**/api/agent/send", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ ok: false, error: "busy" }) }));
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("will fail");
  await page.locator(`${TOP} [data-agm-act="send"]`).click();
  await page.waitForSelector(`${TOP} .ds-composer__note[role="alert"]`, { timeout: 10000 });
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "will fail", "текст не втрачено");
  await page.locator(`${TOP} ${FIELD}`).press("End");
  await page.keyboard.type("!");
  await page.waitForSelector(`${TOP} .ds-composer__note`, { state: "detached", timeout: 5000 });
  await page.locator('[data-agm-act="collapse"]').click();
  await page.waitForSelector(TOP, { state: "detached" });
  await addPin(page, "Перша правка", 120);
  await persisted(page, "Перша правка");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.locator(CAP).click();
  await page.waitForSelector("#cv-toast.show", { timeout: 10000 });
  assert.match(await page.locator("#cv-toast").innerText(), /already working|уже працює/);
  assert.deepEqual(page.__errors, []);
});

test("12: замок 500 мс: подвійний клік, поки хід іде, лишає чергу й `aria-pressed`; подвійний клік, що стартує хід одразу, не відкриває ні панель, ні композер", async (t) => {
  const { page } = await boot(t, QUEUE_PORT_BASE, "long");
  await chooseInside(page);
  await addPin(page, "Перша", 120);
  await persisted(page, "Перша");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  const sends = [];
  await page.route("**/api/agent/send", async (route) => { sends.push(1); await route.continue(); });
  await page.locator(CAP).dblclick();                              // хід стартує одразу: другий клік пробив би по пілюлі/торцю, що змінились
  await page.waitForTimeout(700);
  assert.equal(sends.length, 1, "подвійний клік — один запит відправки");
  assert.equal(await panelShown(page), false, "панель не відкрилась від другого кліку");
  assert.equal(await page.locator(TOP).count(), 0, "композер над острівцем не відкрився");
  await addPin(page, "Друга", 200);
  await persisted(page, "Друга");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.waitForTimeout(700);                                  // замок кліку торця (500 мс) минув: інакше другий клік гасне
  await page.locator(CAP).click();                                 // другий хід стає в чергу
  await page.waitForSelector(`${CAP}[aria-pressed="true"]`, { timeout: 20000 });
  await page.waitForTimeout(700);                                  // замок минув
  await page.evaluate(async () => {                                // перший клік по порожньому торцю скасовує чергу, другий — одразу, коли торець уже заповнений, УСЕРЕДИНІ замка (обидва в одній сторінці: повільна машина не виводить його за 500 мс); без замка другий відправив би пачку знову
    const cap = () => document.querySelector('#hud [data-island="send"]');
    cap().click();
    for (let i = 0; i < 40 && cap()?.getAttribute("aria-pressed") === "true"; i += 1) await new Promise((r) => setTimeout(r, 10));
    cap()?.click();
  });
  await page.waitForTimeout(700);
  assert.equal(sends.length, 2, "скасування не відправило пачку знову: запитів лише два (перший хід і другий, що ставав у чергу)");
  assert.notEqual(await page.locator(CAP).getAttribute("aria-pressed"), "true", "чергу скасовано");
  assert.equal(await page.locator(`${CAP} .ds-island__send-n`).textContent(), "1", "піни повернулись у пачку й НЕ пішли знову другим кліком");
  assert.deepEqual(page.__errors, []);
});

test("13: зміна мови з відкритим композером: вузол поля той самий і досі в документі, текст лишається, секція відкрита, назви — новою мовою", async (t) => {
  const { page } = await boot(t, MOVE_PORT_BASE, "turn_text");
  await chooseInside(page);
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("текст і фокус");
  await page.evaluate(() => { window.__fld = document.querySelector('[data-agm="composer"] .ds-reply__ta'); });
  const before = await page.locator('#hud .ds-composer[role="group"]').getAttribute("aria-label");
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible" });
  await page.fill("#palq", "English");
  await page.keyboard.press("Enter");
  await page.waitForFunction((b) => document.querySelector('#hud .ds-composer[role="group"]')?.getAttribute("aria-label") !== b, before, { timeout: 5000 });
  assert.equal(await page.locator(TOP).count(), 1, "секція лишилась відкритою");
  assert.equal(await page.evaluate(() => window.__fld === document.querySelector('[data-agm="composer"] .ds-reply__ta')), true, "вузол поля той самий");
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "текст і фокус");
  assert.equal(await page.locator(`${TOP} ${FIELD}`).getAttribute("aria-label"), await page.evaluate(() => document.querySelector('[data-agm="composer"] .ds-reply__ta').getAttribute("aria-label")));
  assert.match(await page.locator('#hud .ds-composer[role="group"]').getAttribute("aria-label"), /Agent composer/);
  assert.equal(await page.evaluate(() => window.__fld.isConnected), true, "вузол поля досі в документі (фокус палітра забирає й не повертає — так було й до B2a; його стереже вузол, не фокус)");
  assert.deepEqual(page.__errors, []);
});

test("14: надісланий текст не повертається зі `sessionStorage`: ключа нема ще до відповіді на запит і після перезавантаження", async (t) => {
  const { page } = await boot(t, ESC_PORT_BASE, "turn_text");
  await chooseInside(page);
  await addPin(page, "Перша", 120);
  await persisted(page, "Перша");                          // чип з'являється раніше, ніж пін лежить у файлі задачі: відправка до цього скасувала б хід («deleted»)
  await page.waitForSelector(CAP, { timeout: 20000 });
  await openTop(page);
  await page.locator(`${TOP} ${FIELD}`).fill("надіслане");
  await page.waitForFunction(() => Object.keys(sessionStorage).some((k) => k.startsWith("dc-agm-draft:")), null, { timeout: 3000 });   // запис відкладено на 300 мс
  let seen = null;
  await page.route("**/api/agent/send", async (route) => { seen = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("dc-agm-draft:")).length); await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
  const answered = page.waitForResponse((r) => r.url().includes("/api/agent/send"), { timeout: 10000 });
  await page.locator(`${TOP} [data-agm-act="send"]`).click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("dc-agm-draft:")).length), 0, "відправка йде, а чернетки у сховищі вже нема");
  await answered;                                                  // перезавантаження ПОСЕРЕД запиту обірвало б його у вмираючій сторінці, а оброблювач збою (текст не дійшов — вертаємо в поле) встиг би записати чернетку: це не «надіслане», тож чекаємо відповідь
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 20000 });
  assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("dc-agm-draft:")).length), 0, "після перезавантаження надіслане не повертається");
  assert.ok(seen === null || seen === 0);
});

test("15: IME-композиція, що почалась, поки відправка в дорозі, не ховає її результат: після `compositionend` поле дорівнює стану (надіслане зникло) й наступний `input` його не повертає (F-1)", async (t) => {
  const { page } = await boot(t, ESC_PORT_BASE, "turn_text");
  await chooseInside(page);
  await addPin(page, "Перша", 120);
  await persisted(page, "Перша");
  await page.waitForSelector(CAP, { timeout: 20000 });
  await openTop(page);
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.fill("надіслане");
  let release = null;
  const held = new Promise((r) => { release = r; });
  await page.route("**/api/agent/send", async (route) => { await held; await route.continue(); });
  const answered = page.waitForResponse((r) => r.url().includes("/api/agent/send"), { timeout: 15000 });
  await page.locator(`${TOP} [data-agm-act="send"]`).click();
  await page.waitForTimeout(150);
  await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })), `${TOP} ${FIELD}`);   // композиція починається, поки запит ще в дорозі, а поле показує надіслане
  release();
  await answered;
  await page.waitForTimeout(400);                                  // стан уже без надісланого, а поле пропустило запис: іде IME
  await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })), `${TOP} ${FIELD}`);
  await page.waitForFunction((sel) => document.querySelector(sel).value === "", `${TOP} ${FIELD}`, { timeout: 3000 });
  await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new Event("input", { bubbles: true })), `${TOP} ${FIELD}`);
  await page.waitForTimeout(500);
  assert.equal(await field.inputValue(), "", "після `input` надіслане не повертається в поле");
  assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("dc-agm-draft:")).length), 0, "і в чернетку теж");
});

test("16: сторінка йде посеред відправки, що не дійшла до сервера, — текст не губиться: `pagehide` і прихована вкладка пишуть його в сховище, після перезавантаження він у полі (найгірше — видимий дубль) (F-3)", async (t) => {
  const { page } = await boot(t, ESC_PORT_BASE, "turn_text");
  await chooseInside(page);
  await addPin(page, "Перша", 120);
  await persisted(page, "Перша");
  await page.waitForSelector(CAP, { timeout: 20000 });
  await page.route("**/api/agent/send", () => new Promise(() => {}));   // запит «у дорозі» й до сервера не доходить
  await openTop(page);
  const keys = () => page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith("dc-agm-draft:")).map(([, v]) => v));
  await page.locator(`${TOP} ${FIELD}`).fill("надіслане");
  await page.waitForFunction(() => Object.keys(sessionStorage).some((k) => k.startsWith("dc-agm-draft:")), null, { timeout: 3000 });
  await page.locator(`${TOP} [data-agm-act="send"]`).click();
  await page.waitForTimeout(300);
  assert.deepEqual(await keys(), [], "відправка йде: чернетки у сховищі нема (правило `sendStart`)");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  assert.deepEqual(await keys(), ["надіслане"], "вкладка прихована посеред відправки: текст у сховищі");
  await page.evaluate(() => { delete document.visibilityState; });
  await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith("dc-agm-draft:")) sessionStorage.removeItem(k); });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  assert.deepEqual(await keys(), ["надіслане"], "`pagehide` посеред відправки: текст у сховищі");
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 20000 });
  await openTop(page);
  assert.equal(await page.locator(`${TOP} ${FIELD}`).inputValue(), "надіслане", "після перезавантаження текст у полі");
});

guardRealDeai();
