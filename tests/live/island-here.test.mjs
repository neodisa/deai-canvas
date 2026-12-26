/**
 * «Тут» наскрізно (B2b, Task 6): острівець від кінця до кінця проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`), порти 48500+. Жодного справжнього `claude` чи мережі.
 * «Вісім станів» — вісім рядків таблиці в `refs/deai-island-send-variants-2026-12-07/decision.md` (пілюля · торець · група «Коментарі» · піни): 1 пачка порожня, агент вільний · 2 пачка 3 («↑ 3» primary, меню режимів, 3 пустих піни) · 3 пачка 3 і відкритий композер (пілюля натиснута, торця нема, чипи #1–#3) · 4 щойно відправлено («Працює…», 3 залиті піни) · 5 працює, збирається пачка 2 («↑ 2», 3 у роботі + 2 пустих) · 6 наступна пачка в черзі (полий «⏲ 2») · 7 «Готово» (3 приглушених піни з галочкою) · 8 «Чекає» (бурштинова крапка, картка, 2 піни в роботі й 1 бурштиновий: відповідь агента в гілці піна). Слова пілюлі — справжні (з ходу підробного `claude`), без підміни відповіді.
 *   1 рядки 1–6 українською (один хід `hold_release`), 1б рядок 7, 1в рядок 8
 *   2 ті самі рядки англійською: слова зі словника `en`, назви без українських літер (2б, 2в — рядки 7 і 8)
 *   3 (3б англійською) назви для читача екрана: спокій і «Чекає» з карткою запиту; кнопки, група, меню й група карток названі; пілюля «Агент: Чекає» називає стан словом
 *   4 лише клавіатурою: відправка → відповідь на картку → РЕЖИМ (другий пункт меню, точний); жодного кліку мишею
 *   5 менше руху: у крапці «чекає» жодної живої анімації, слово без переливу
 *   6 перезавантаження: приціл озброєно ДО нього; після — картка запиту на місці, приціл знято
 *   7 два вікна: пачка в обох; відповідь у одному закриває картку в другому; число на торці однакове
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, FAKE, P, addPin, boot as bootKit, persisted } from "./_agent-kit.mjs";
import { armAim } from "./_island-pill.mjs";

const ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PORT_BASE = 48500;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, scenario, env = {}) => bootKit(browser, t, PORT_BASE, scenario, ["t1"], env, { place: null });

const FIELD = '[data-agm="composer"] .ds-reply__ta';
const TOP = "#hud .ds-island__top";
const CAP = '#hud [data-island="send"]';
const PILL = "#hud .ds-island__pill";
const PERM = "#hud #isl-cards .agc-card--perm";

const word = (page) => page.evaluate(() => document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])")?.textContent.trim() ?? null);
const label = (page) => page.getAttribute(PILL, "aria-label");
async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
async function setLangTo(page, lang) {
  await page.evaluate((l) => localStorage.setItem("dc-lang", l), lang);
  await page.reload();
  await waitBarReady(page, 15000);
  await page.waitForSelector(PILL, { timeout: 15000 });
}
/** Піни на заголовку макета: пін у порожньому місці сторінки маркера не має (а тони видно лише на маркерах). Точки — на різній відстані праворуч, подалі від маркерів, що вже стоять. */
async function pinsOnTitle(page, texts, from = 0) {
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  const y = Math.round(h1.y - box.y + h1.height / 2);
  for (const [i, text] of texts.entries()) { await addPin(page, text, y, 500 + (from + i) * 150); await persisted(page, text); }
}
/** Піни в поле чату (те саме, що «Додати в чат» на картках): один хід із кількома пінами; торець натомість віддав би по ходу на картку. */
async function intoChat(page, re) {
  const ids = (await pinsOf(page)).filter((c) => re.test(String(c.text))).map((c) => c.id);
  const status = await page.evaluate(async (add) => (await fetch("/t/t1/api/agent/batch", { method: "POST", headers: { "Content-Type": "application/json", "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" }, body: JSON.stringify({ add }) })).status, ids);
  assert.equal(status, 200);
  await page.reload();                                             // пачку, змінену поза вікном, воно бере при завантаженні
  await waitBarReady(page, 15000);
  await chooseInside(page);
  await page.waitForSelector(CAP, { timeout: 20000 });             // картки рахуються, щойно прийшов знімок коментарів
}
/** Відправка з композера над острівцем: порожнє поле й чипи; композер після неї закрито. */
async function sendFromComposer(page) {
  await page.locator(COUNTER).click();
  await page.locator(`${TOP} .ds-chip`).first().waitFor({ timeout: 15000 });
  await page.locator(`${TOP} ${FIELD}`).press("Enter");
  await page.locator(COUNTER).click();
}
const SH = "document.querySelector('#frame').contentDocument.querySelector('[data-comment-layer]').shadowRoot";
const GUARD = 500;   // `GUARD_MS` карток запитів
/** F-14: чекаємо, поки картка перестала їхати: прямокутник незмінний два кадри поспіль (а не сліпий `GUARD*2`); охорону `GUARD_MS` від останнього зсуву тримає оболонка, тож клік після цього ще й витримує її. */
async function cardSettled(page, sel) {
  await page.waitForFunction((q) => new Promise((done) => {
    const r = () => { const b = document.querySelector(q)?.getBoundingClientRect(); return b ? `${b.x},${b.y},${b.width},${b.height}` : null; };
    const a = r();
    requestAnimationFrame(() => { const b = r(); requestAnimationFrame(() => done(a !== null && a === b && b === r())); });
  }), sel, { timeout: 15000, polling: 100 });
}
/** Скільки відповідей на запит дозволу дійшло до сервера (POST `…/agent/permission`) — повтори `answerWhenReady` не мусять їх дублювати (F-14 → F-18). */
const countAnswers = (pageOrContext) => { const urls = []; pageOrContext.on("request", (r) => { if (r.method() === "POST" && /\/permission(\?|$)/.test(new URL(r.url()).pathname)) urls.push(r.url()); }); return urls; };
/** Відповідь на картку: охорона `GUARD_MS` відхиляє дію в перші `GUARD_MS` після зсуву (це відхилення — не помилка, а нічого не робить), тож відповідаємо ПОВТОРАМИ, поки картка не зникне, — без сліпого сну. */
async function answerWhenReady(page, how) {
  const until = Date.now() + 15000;
  while (await page.locator(PERM).count() > 0 && Date.now() < until) {
    const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
    if (how === "keyboard") {
      const focused = await btn.focus({ timeout: 1000 }).then(() => true, () => false);
      /* Enter лише коли фокус справді на кнопці картки: без цього зайвий Enter міг би потрапити в пілюлю чи композер */
      if (focused && await page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, `${PERM} [data-option="allow_once"]`)) await page.keyboard.press("Enter");
    }
    else await btn.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  assert.equal(await page.locator(PERM).count(), 0, "картка запиту закрилась у межах часу");
}
/** Тони пінів шару зверху вниз за номером: `batch` (пустий) / `work` (залитий із зеленою точкою) / `done` (приглушений із галочкою) / `ask` (бурштин). */
const tones = async (page) => {
  await page.waitForFunction(`!!document.querySelector('#frame')?.contentDocument?.querySelector('[data-comment-layer]')?.shadowRoot`, null, { timeout: 20000 });   // після перезавантаження (мова) шар ще вантажиться
  return page.evaluate(`[...${SH}.querySelectorAll('.pin:not(.draft)')].map((p) => ['batch', 'work', 'done', 'ask'].filter((k) => p.classList.contains(k)).join('+') || 'plain')`);
};
const count = (list, tone) => list.filter((x) => x === tone).length;
/** Торець: `null` (нема) або `{ text, primary, pressed }` — «↑ N» primary, «⏲ N» полий (`aria-pressed="true"`, без заливки). */
const cap = (page) => page.evaluate((sel) => { const b = document.querySelector(sel); return b ? { text: b.querySelector(".ds-island__send-n")?.textContent.trim() ?? "", primary: b.classList.contains("ds-btn--primary"), pressed: b.getAttribute("aria-pressed") } : null; }, CAP);
const menuOn = (page) => page.locator('#hud [data-act="cmtmenu"]').count().then((n) => n === 1);
const wordIs = (page, w) => page.waitForFunction((x) => document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])")?.textContent.trim().startsWith(x), w, { timeout: 15000 });

/** Вісім рядків таблиці `decision.md` (рішення про островок): ПІЛЮЛЯ · ТОРЕЦЬ · ГРУПА «Коментарі» · ПІНИ. Один рядок — одна перевірка всіх колонок (`spec`). */
async function row(page, n, dict, spec) {
  const at = `стан ${n}`;
  await wordIs(page, spec.word);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /* F-14: назва пілюлі — із СЛОВА стану: «Агент: Працює» тощо; голе «Агент» лише коли слово — сама назва (спокій). Раніше `^Агент: слово|^Агент$` пускало голу назву в усіх станах. */
  const nameRe = spec.word === dict.agTitle ? new RegExp(`^${esc(dict.agTitle)}$`) : new RegExp(`^${esc(dict.agTitle)}: ${esc(spec.word)}`);
  assert.match(await label(page), nameRe, `${at}: назва пілюлі ${nameRe}`);
  if (dict === DICT.en) assert.doesNotMatch(await label(page), /[А-Яа-яІіЇїЄє]/, `${at}: англійською назва без українських літер`);
  /* Торець лічить картки зі знімка коментарів: закритий агентом пін доходить до вікна трохи пізніше за слово стану. */
  await page.waitForFunction(([q, want]) => (document.querySelector(q)?.querySelector(".ds-island__send-n")?.textContent.trim() ?? null) === want, [CAP, spec.cap?.text ?? null], { timeout: 15000 }).catch(() => {});
  const c = await cap(page);
  if (spec.cap === null) assert.equal(c, null, `${at}: торця нема`);
  else { assert.ok(c, `${at}: торець є`); assert.equal(c.text, spec.cap.text, `${at}: число на торці`); assert.equal(c.primary, spec.cap.primary, `${at}: primary`); assert.equal(c.pressed, spec.cap.pressed ?? null, `${at}: aria-pressed (полий = true)`); }
  if (spec.menu) await page.waitForSelector('#hud [data-act="cmtmenu"]', { timeout: 5000 }).catch(() => {});
  assert.equal(await menuOn(page), spec.menu, `${at}: меню режимів ${spec.menu ? "є" : "нема"}`);
  /* Тони пінів малює наступний кадр після слова пілюлі (виміряно ~25 мс), тож їх, як і торець, спершу дочікуємось; звіряння нижче — те саме, повне. */
  for (let i = 0; i < 50; i++) { const now = await tones(page); if (["batch", "work", "done", "ask", "plain"].every((k) => count(now, k) === (spec.pins[k] ?? 0))) break; await page.waitForTimeout(100); }
  const t = await tones(page);
  /* F-14: ВЕСЬ список тонів — нулі теж: зайвий тон (ask там, де його нема; піни без тону) ловиться, а не лише відсутній названий. */
  const whole = Object.fromEntries(["batch", "work", "done", "ask", "plain"].map((k) => [k, count(t, k)]));
  assert.deepEqual(whole, { batch: 0, work: 0, done: 0, ask: 0, plain: 0, ...spec.pins }, `${at}: усі тони пінів: ${JSON.stringify(t)}`);
  assert.equal(t.length, Object.values(spec.pins).reduce((a, b) => a + b, 0), `${at}: усього пінів`);
  if (spec.pill) assert.equal(await page.getAttribute(PILL, "aria-pressed"), spec.pill, `${at}: пілюля ${spec.pill === "true" ? "натиснута" : "відпущена"}`);
  if (spec.chips !== undefined) assert.equal(await page.locator('#hud [role="group"][aria-label]:has(.ds-chip)').count() > 0, spec.chips, `${at}: «Змінені сторінки»`);
}

async function eightStates(t, dict, lang) {
  /* 1–7: один справжній хід із затримкою (`hold_release`): агент зайнятий, поки тест не відпустить; слова пілюлі — справжні (з `/api/claude-status` без підміни). */
  const k = await boot(t, "hold_release");
  const { page } = k;
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await row(page, 1, dict, { word: dict.agTitle, cap: null, menu: false, pins: {} });
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await intoChat(page, /Правка [123]/);
  await armAim(page);                                                      // «коментарі відкриті» таблиці — приціл (C4): після пінів він знятий, меню режимів показується, лише коли приціл озброєно
  await row(page, 2, dict, { word: dict.agTitle, cap: { text: "3", primary: true }, menu: true, pins: { batch: 3 } });
  await armAim(page);
  await page.locator(COUNTER).click();
  await page.locator(`${TOP} ${FIELD}`).waitFor({ timeout: 10000 });
  assert.equal(await page.getAttribute(PILL, "aria-pressed"), "true", "стан 3: пілюля натиснута");
  assert.equal(await cap(page), null, "стан 3: торця нема (відправка — в композері)");
  assert.equal(await page.locator(`${TOP} .ds-chip:not(.ds-chip--ro)`).count(), 3, "стан 3: чипи #1–#3 у композері");
  assert.equal(await page.locator(`${TOP} .ds-chip--ro`).count(), 1, "і чип екрана (ia.md, правило 8)");
  assert.equal(count(await tones(page), "batch"), 3, "стан 3: три пустих піни");
  await page.locator(`${TOP} ${FIELD}`).fill("пиши");
  await page.locator(`${TOP} ${FIELD}`).press("Enter");                   // відправка з композера
  await page.locator(COUNTER).click();
  await row(page, 4, dict, { word: dict.islWordWorking, cap: null, menu: false, pins: { work: 3 } });
  await pinsOnTitle(page, ["Правка 4", "Правка 5"], 3);
  await intoChat(page, /Правка [45]/);
  await armAim(page);
  await row(page, 5, dict, { word: dict.islWordWorking, cap: { text: "2", primary: true }, menu: true, pins: { work: 3, batch: 2 } });
  assert.equal(await page.getAttribute(CAP, "aria-label"), dict.agkAll(2), "стан 5: назва торця — «Віддати всі · 2»");
  await sendFromComposer(page);                                            // пачка з поля стає в чергу
  if (!(await page.evaluate(() => window.__dcCmtAim()))) await armAim(page);
  await row(page, 6, dict, { word: dict.islWordWorking, cap: null, menu: true, pins: { work: 3, batch: 2 } });   // у черзі віддавати вже нічого
  assert.deepEqual(page.__errors, []);
}

/** 7: хід закінчився, агент закрив усі три піни — «Готово», піни приглушені з галочкою (піни, яких агент не закрив, повернулись би в пачку: «done» лише в закритих). Хід тримає `hold_release`, поки тест не закриє піни. */
async function doneState(t, dict, lang) {
  const fake = fakeWithLog("hold_release");
  const { page, server } = await boot(t, null, { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await intoChat(page, /Правка [123]/);
  await sendFromComposer(page);
  const until = Date.now() + 20000;
  while (count(await tones(page), "work") < 3 && Date.now() < until) await page.waitForTimeout(150);
  assert.equal(count(await tones(page), "work"), 3, "стан 7: перед закриттям усі три піни в роботі (цикл не мовчки вийшов за часом)");
  const ids = (await pinsOf(page)).filter((c) => /Правка [123]/.test(String(c.text))).map((c) => String(c.id).slice(0, 8));
  assert.equal(ids.length, 3);
  const r = mcpCall(server, "comment_resolve", { ids, reason: "готово" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();
  /* Хід уже скінчився, а знімок пінів ще не перечитано — торець на мить знову лічив би їх: чекаємо самих пінів. */
  const closed = Date.now() + 15000;
  while (count(await tones(page), "done") < 3 && Date.now() < closed) await page.waitForTimeout(150);
  await row(page, 7, dict, { word: dict.islWordDone, cap: null, menu: false, pins: { done: 3 } });
  assert.deepEqual(page.__errors, []);
}

/** Підробний `claude` із відомим журналом: `release()` створює файл, якого чекає дія `hold` сценарію `hold_release` (як у `pin-tones`). */
const fakeWithLog = (scenario) => {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  return { cmd, release: () => writeFileSync(`${log}.release`, "") };
};
const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
/** Виклик інструмента справжнього `bin/deai-mcp.py` (stdio) — так агент відповідає в гілці піна; порт канваса задано ЯВНО (як у `pin-tones`). */
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1)).result;
}
const pinsOf = (page) => page.evaluate(async () => { const j = await (await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json(); return Array.isArray(j) ? j : j.comments ?? []; });

/** 8: агент чекає відповіді — «Чекає», бурштинова крапка, картка над острівцем; два піни в роботі й один бурштиновий (агент спитав у гілці піна: `comment_reply` з тесту, поки хід стоїть на запиті дозволу). */
async function waitingState(t, dict, lang) {
  const { page, server } = await boot(t, "perm_write");
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await intoChat(page, /Правка [123]/);
  await sendFromComposer(page);
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  const first = (await pinsOf(page)).find((c) => String(c.text).includes("Правка 1"));
  const r = mcpCall(server, "comment_reply", { id: String(first.id).slice(0, 8), text: "Уточніть, будь ласка" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });   // як повернення до вікна: оболонка перечитує коментарі
  const until = Date.now() + 15000;
  while (count(await tones(page), "ask") < 1 && Date.now() < until) await page.waitForTimeout(150);
  await row(page, 8, dict, { word: dict.islWordWaiting, cap: null, menu: false, pins: { work: 2, ask: 1 } });
  assert.equal(await page.locator("#hud .ds-island__alert--wait").count(), 1, "стан 8: бурштинова крапка");
  assert.deepEqual(page.__errors, []);
}

test("1: вісім станів «Тут» українською — рядки таблиці рішення: пілюля, торець, група «Коментарі», піни", async (t) => { await eightStates(t, DICT.uk, "uk"); });
test("1б: «Готово» українською — рядок 7: пілюля, без торця, піни приглушені з галочкою", async (t) => { await doneState(t, DICT.uk, "uk"); });
test("1в: «Чекає» українською — рядок 8: пілюля, бурштинова крапка, картка над острівцем", async (t) => { await waitingState(t, DICT.uk, "uk"); });
test("2: те саме англійською — слова зі словника en, назви без українських літер", async (t) => {
  await eightStates(t, DICT.en, "en");
});
test("2б: «Готово» англійською — рядок 7", async (t) => { await doneState(t, DICT.en, "en"); });
test("2в: «Чекає» англійською — рядок 8", async (t) => { await waitingState(t, DICT.en, "en"); });

/** 3: назви для читача екрана. Спокій — як було; потім ВІДПРАВКА: з'являється картка запиту, і названі група карток, її кнопки та пілюля «Агент: Чекає» (F-14: раніше нічого не відправлялось, тож «картки названі» не перевірялось). */
async function namesState(t, dict, lang) {
  const { page } = await boot(t, "perm_write");
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await page.locator('#hud [data-act="cmtaim"]').click();
  await page.waitForSelector('#hud [data-act="cmtmenu"]');
  const unnamed = () => page.evaluate(() => [...document.querySelectorAll("#hud .island button")].filter((b) => !(b.getAttribute("aria-label") || b.textContent.trim())).map((b) => b.outerHTML.slice(0, 80)));
  assert.deepEqual(await unnamed(), [], "кнопки без назви");
  assert.equal(await page.getAttribute("#hud .isl-group", "role"), "group");
  assert.ok(await page.getAttribute("#hud .isl-group", "aria-label"));
  assert.equal(await page.getAttribute('#hud [data-act="cmtmenu"]', "aria-haspopup"), "menu");
  assert.equal(await page.getAttribute("#isl-cmt-menu", "role"), "menu");
  assert.ok(await page.getAttribute("#isl-cmt-menu", "aria-label"));
  assert.match(await label(page), new RegExp(`^${dict.agTitle}$`), "спокій: пілюля названа лише назвою");
  await page.locator('#hud [data-act="cmtaim"]').click();                  // приціл знято: композер далі працює з пілюлі
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  await wordIs(page, dict.islWordWaiting);
  assert.match(await label(page), new RegExp(`^${dict.agTitle}: ${dict.islWordWaiting}`), "пілюля називає стан СЛОВОМ, не лише кольором");
  const group = page.locator('#hud #isl-cards [role="group"]');
  assert.equal(await group.count(), 1, "група карток одна");
  assert.equal(await group.getAttribute("aria-label"), dict.islCardsLabel, "група карток названа");
  assert.deepEqual(await unnamed(), [], "кнопки (і картки) без назви після відправки");
  assert.deepEqual(page.__errors, []);
}
test("3: назви для читача екрана — спокій і «Чекає» з карткою запиту (українською)", async (t) => { await namesState(t, DICT.uk, "uk"); });
test("3б: назви для читача екрана — те саме англійською", async (t) => { await namesState(t, DICT.en, "en"); });

test("4: лише клавіатурою — відправка, відповідь на картку, режим з меню коментарів; жодного кліку мишею", async (t) => {
  const { page } = await boot(t, "perm_write");
  const answers = countAnswers(page);
  await chooseInside(page);
  await page.focus(COUNTER);
  await page.keyboard.press("Enter");                       // пілюля відкриває композер над острівцем
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.focus();
  await page.keyboard.type("пиши");
  await page.keyboard.press("Enter");                       // Enter у полі шле
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  await page.locator(`${PERM} [data-option="allow_once"]`).first().focus();
  await cardSettled(page, PERM);                            // картка доросла до кліку: нерухома два кадри
  await answerWhenReady(page, "keyboard");                  // відповідь на картку (Enter; повтор, поки охорона `GUARD_MS` не мине)
  assert.equal(answers.length, 1, `рівно одна відповідь дійшла до сервера: ${JSON.stringify(answers)}`);
  await page.keyboard.press("Escape");                      // закрити композер
  await page.focus('#hud [data-act="cmtaim"]');
  await page.keyboard.press("Enter");                       // кнопка групи = клавіша C
  await page.waitForSelector('#hud [data-act="cmtmenu"]');
  await page.focus('#hud [data-act="cmtmenu"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m?.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");                       // другий пункт меню — інший режим шару
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  const mode = () => frame.evaluate(() => window.CommentLayer.tool().mode);
  const modes = await frame.evaluate(() => window.CommentLayer.tool().modes);
  assert.equal(modes[0], "element", "перший режим — «елемент» (на ньому стоїть фокус меню)");
  assert.equal(await mode(), modes[1], `режим змінено з клавіатури на ДРУГИЙ пункт меню (${modes[1]}), а не просто «не element»`);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act")), "cmtmenu", "фокус повернувся на тригер");
  assert.deepEqual(page.__errors, []);
});

test("5: менше руху — ніщо не анімує крапку «чекає» (жодної живої анімації в ній і її псевдоелементах), слово «працює» без переливу (`shimmer` ставить лише галерея ДС)", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await waitBarReady(page, 15000);
  await chooseInside(page);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  const dot = await page.evaluate(() => { const d = document.querySelector("#hud .ds-island__alert--wait"); return { n: getComputedStyle(d).animationName, live: d.getAnimations({ subtree: true }).map((a) => a.animationName ?? a.constructor.name) }; });
  assert.equal(dot.n, "none", "крапка «чекає» не рухається");
  assert.deepEqual(dot.live, [], "і жодної живої анімації в крапці (з її псевдоелементами): така перевірка мусить падати, коли їй хтось додасть рух");
  assert.equal(await page.locator("#hud .ds-island__w--busy").count(), 0, "слово стану в оболонці без переливу");
  assert.deepEqual(page.__errors, []);
});

test("6: перезавантаження — картка запиту на місці, приціл знято", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  const request = await page.locator(PERM).first().getAttribute("data-request");
  await armAim(page);                                                       // F-14: приціл ОЗБРОЄНО перед перезавантаженням (інакше «знято» було б правдою й так)
  await page.waitForFunction(() => window.__dcCmtAim() === true, null, { timeout: 5000 });
  assert.equal(await page.getAttribute('#hud [data-act="cmtaim"]', "aria-pressed"), "true", "перед перезавантаженням приціл озброєно");
  await page.reload();
  await waitBarReady(page, 15000);
  await page.locator(`#hud #isl-cards [data-request="${request}"]`).first().waitFor({ timeout: 25000 });
  assert.equal(await word(page), DICT.uk.islWordWaiting);
  assert.equal(await page.getAttribute('#hud [data-act="cmtaim"]', "aria-pressed"), "false", "приціл після перезавантаження знято");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  assert.deepEqual(page.__errors, []);
});

test("7: два вікна — пачка в обох, число на торці однакове; відповідь в одному закриває картку в другому", async (t) => {
  const { page: a, context, server } = await boot(t, "perm_write");
  const answers = countAnswers(context);
  await chooseInside(a);
  await addPin(a, "Спільна правка", 60);
  await persisted(a, "Спільна правка");
  const capN = (p) => p.evaluate(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent ?? null);
  await a.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 15000 });
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 20000 });
  assert.equal(await capN(a), await capN(b), "число на торці однакове");
  await a.locator(COUNTER).click();
  const field = a.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await a.locator(COUNTER).click();
  await a.locator(PERM).first().waitFor({ timeout: 25000 });
  await b.reload();                                                         // друге вікно відкривають уже коли запит є (як `island-cards` 6): стрічку запитів воно бере при завантаженні
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  await cardSettled(a, PERM);
  const until = Date.now() + 15000;                                         // клік повторюємо, поки охорона `GUARD_MS` не мине (відхилений клік нічого не робить)
  while (await a.locator(PERM).count() > 0 && Date.now() < until) { await a.locator(`${PERM} [data-option="allow_once"]`).first().click({ timeout: 1000 }).catch(() => {}); await a.waitForTimeout(150); }
  await b.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 20000 });
  assert.equal(answers.length, 1, `рівно одна відповідь на запит (повтори кліків не дублюють): ${JSON.stringify(answers)}`);
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

guardRealDeai();
