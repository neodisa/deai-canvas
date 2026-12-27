/**
 * Приціл піна (0.42, «коментар без режиму»): C, G, пігулка «Агент» острівця й ⌘K вмикають приціл НА ОДИН коментар (`cmtAim`, `window.__dcCmtAim()`); панелей вони не відкривають,
 * адресата («Агент» за замовчуванням / «Коментарі») обирають у полі форми (чипи, Tab). Справжній сервер, Chromium (`_flow-fixture.mjs`); три середовища:
 *   · типове (`setupFlowFixture`) — командного каналу в просторі ніхто не заявляв (`capabilities` нема → «не знаємо»), усі піни агентські, чипів нема;
 *   · «solo» (`openFlowSolo`) — простір без модуля коментарів: `noTeamComments()` істинне, кнопки «Коментарі» нема, C діє як G;
 *   · «team» (`openFlowWithTeam`) — командний канал `memo`: у формі два чипи, «Коментарі» ставить `_aud:'project'`.
 *
 * Мапа «перевірка → запобіжник»:
 *   1 G/C вмикає приціл без панелей, повторне — знімає; приціл пілюлю не натискає — `BAR_ACTIONS.askagent` → `toggleAim`.
 *   2 форма під G: без чипів, плейсхолдер агента «Що змінити?», кнопка «Надіслати», чернетка піна `.pin.draft.agent`, запис не командний — `cmtLabelsPins`, `_paintDraft`.
 *   3 Esc знімає приціл (не в полі вводу), панель лишається; клавіші полотна «Флоу» вимкнені, поки приціл — `aimOff`, `flowKeysEnabled`.
 *   4 замок `comment` під прицілом: клік по вузлу без кадру → тост `ptOnScreens` — `deps.onLockedClick`.
 *   5 G/C у «Макеті» з фокусом у рамці — `frameCmtKey`; ⌘K «Запитати агента» — `BAR_ACTIONS.askagent`.
 *   6 приціл НЕ переходить між видами, сторінками рамки й задачами — `cmtViewSwitch`, `ready`.
 *   7 без команди C = G; дія вузла «Коментар» відкриває форму на кадрі без прицілу й без панелей — `flowComment`.
 *   8 з командою: «Агент» типово, чип/Tab → «Коментарі» (`_aud:'project'`); панелі від прицілу не залежать; клік по піну агента → «Агент».
 *   9 число на «Коментарях» = командні відкриті (`teamOpenCount`), агентські не рахуються; відповідь агента на пін гасне розгорненням картки в «Агенті».
 *  10 (0.42) приціл витрачається після відкриття форми; ⌥-клік у «Макеті» ставить пін без прицілу в точці кліку; Tab міняє адресата; лічильник острівця — окрема кнопка панелі «Агент».
 */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { aimOn, armAim } from "./_island-pill.mjs";

import {
  clickAt, clickOnFrame, createPinInFlow, elementPoint, openFlow, openFlowSolo, openFlowTwoTasksTeam, openFlowWithTeam, openMockupMode, pinCenter, readLocalComments, readTeamComments,
  resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, writeLocalComments, zoomTo,
} from "./_flow-fixture.mjs";
import { teamCommentsBadge, teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryState } from "./_comments-entry.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const LOCK = "#flow-root .fv-lock-comment";
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const SEED = (text = "Підписка") => ({ page: "holovna", target: "[data-testid=subscribe]", text });
const COMPOSE = "[data-comment-layer] .compose";
/** Відкрити «Макет» на сторінці `p` і дочекатися НОВОГО документа рамки з коментатором. Самого `_inited` мало: його має й старий документ (ще з «Флоу»), поки перехід за адресою
 *  тягне задачу, — приціл, озброєний на ньому, зникає разом із ним, і клік по рамці нічого не відкриває (так і «блимали» тести форми). */
async function openLayoutPage(page, p) {
  await page.evaluate(() => { const w = document.getElementById("frame")?.contentWindow; if (w) w.__stale = true; });
  await page.evaluate((x) => { location.hash = `#it=it1&p=${x}`; }, p);
  await page.click(MODE("layout"));
  await page.waitForFunction(() => { const w = document.getElementById("frame")?.contentWindow; return !!w && !w.__stale && !!w.CommentLayer?._inited; }, null, { timeout: 20000 });
}
/** Тримає скрипт коментатора: новий документ уже видно (розмітка намальована), а шару в ньому ще нема. */
async function holdCommenter(page) {
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route("**/comment-layer.min.js*", async (route) => { await gate; await route.continue(); });
  return release;
}
/** Новий документ рамки на екрані (є вміст), але коментатор у ньому ще не піднявся. */
const bareFrame = (page, has) => page.waitForFunction((q) => { const w = document.getElementById("frame")?.contentWindow; return !!w && !w.__stale && w.location.search.includes(q) && !!w.document.body?.children.length && !w.CommentLayer?._inited; }, has, { timeout: 20000 });

const aim = (page) => page.evaluate(() => window.__dcCmtAim());
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
/** «Агент» відкритий у будь-якому з двох місць: панель чи секція над острівцем (B3a: «Зовні» теж ставить картку над острівцем). */
const agentShown = async (page) => (await page.locator("#agent-panel").isVisible()) || (await page.locator("#hud .ds-island__top").count()) > 0;
/** Далі перевіряється ПАНЕЛЬ: «Зовні» відкриває картку там, де агента відкривали востаннє (без вибору — над острівцем), тож місце задаємо явно. */
const seedPanelPlaceNow = (page) => page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));
const cmtShown = (page) => page.locator("#cmt-panel").isVisible();
const waitAim = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });
const lockOn = (page) => page.locator(LOCK).count();
/** Клавіша прицілу в «Макеті» одразу після завантаження рамки: шар уже `_inited`, але оболонка ще не дістала його `ready` — до того G/C мовчать.
 *  Тиснемо, доки приціл не озброївся (озброєний — не тиснемо, щоб не зняти). */
async function armKey(page, key = "g") {
  for (let i = 0; i < 10 && !(await aim(page)); i += 1) {
    await page.keyboard.press(key);
    await page.waitForFunction(() => window.__dcCmtAim() === true, null, { timeout: 1500 }).catch(() => {});
  }
  await waitAim(page, true);
}
const toolVal = (page) => page.locator('#isl-tools [data-act="fxtool"][aria-pressed="true"]').getAttribute("data-val");
const frameLayer = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
/* B2a: пілюля «Агент» (`COUNTER`, `data-act="agent"`) відкриває агента й приціл не показує; стан прицілу — `aimOn`, озброєння — `armAim` (клавіша G). */
const COUNTER = '#hud [data-island="agent"][data-act="agent"]';
/** Форма на кадрі вузла `ref` у «Флоу» (озброєний приціл): політ до кадру, камера стала, клік по елементу; повертає локатор форми. */
async function openComposeInFlow(page, ref = "a") {
  await page.waitForTimeout(450);                                    // полотно стале — політ міряє вже справжній габарит
  await page.locator(`[data-layer-ref="${ref}"]`).first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, ref, SUBSCRIBE));
  await page.locator(`${COMPOSE} textarea`).waitFor();
  return page.locator(COMPOSE);
}

test.before(async () => { await setupFlowFixture({ portBase: 57500, spaces: true }); });
test.after(async () => { await teardownFlowFixture(); });

/* ═══════════ типове середовище: приціл G ═══════════ */

test("G вмикає приціл: жодна панель не відкривається, пігулка «Агент» натиснута; другий G знімає", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false, "приціл не відкриває «Агент»");
  assert.equal(await cmtShown(page), false, "приціл не відкриває «Коментарі»");
  assert.equal(String(await aimOn(page)), "true", "пігулка «Агент» притиснута (приціл)");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "false", "лічильник — панель «Агент», не приціл");
  assert.equal(await teamEntryPresent(page), false, "макет без командного каналу: входу в список команди нема (DВ4); кнопка групи є — це приціл на агента");
  assert.equal(await frameLayer(page), true, "режим коментатора увімкнено");
  await page.keyboard.press("g");
  await waitAim(page, false);
  assert.equal(await frameLayer(page), false, "режим коментатора вимкнено");
  assert.equal(String(await aimOn(page)), "false");
  assert.equal(await agentShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G: форма без чипів, плейсхолдер «Що змінити?», «Надіслати», чернетка піна агента, приціл витрачено; запис не командний, картка pin у #agent-panel", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const fr = page.locator("#frame").contentFrame();
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor();
  await waitAim(page, false);                                        // 0.42: приціл на ОДИН коментар — форма відкрилась, приціл знято
  assert.equal(await frameLayer(page), false);
  assert.equal(String(await aimOn(page)), "false");
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "чипів адресата нема (одна аудиторія)");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal((await f.locator(".save").textContent()).trim(), await T(page, "cmtFormSendLocal"), "кнопка форми — за адресатом: єдина аудиторія — агент");
  assert.equal(await f.locator(".cagent").count(), 0, "марки в шапці форми нема");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна з маркою агента, поки форма відкрита");
  await f.locator("textarea").fill("Збільшити кнопку");
  await f.locator(".save").click();
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 8000 });
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 0, "після надсилання чернетки нема");
  const c = await page.evaluate(() => window.__dcCmtSnap().comments.find((x) => /Збільшити кнопку/.test(x.text)));
  assert.notEqual(c._aud, "project", "пін агента, не командний");
  assert.deepEqual(await page.evaluate(() => window.__dcAgentItems().filter((k) => k.startsWith("pin:"))), [`pin:${c.id}`]);
  assert.equal(await agentShown(page), false, "пін панелей не відкриває");
  await seedPanelPlaceNow(page);
  await page.locator(COUNTER).click();                               // картку видно в «Агенті», коли його відкрито (лічильник)
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("G з фокусом у рамці «Макета» (її окремий обробник клавіш): G вмикає приціл, C знімає (та сама дія), панелей не відкриває", async () => {
  const { page } = await openMockupMode();
  await page.locator("#frame").contentFrame().locator("body").click({ position: { x: 5, y: 5 } });   // фокус тепер у документі рамки: глобальний обробник оболонки клавіші не бачить
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false);
  assert.equal(await cmtShown(page), false);
  assert.equal(await frameLayer(page), true);
  await page.keyboard.press("c");
  await waitAim(page, false);
  assert.equal(await frameLayer(page), false, "C у рамці — той самий перемикач прицілу");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("Esc у полі вводу оболонки (фільтр дерева сторінок) не знімає приціл; поза полем — знімає", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  const q = page.locator("#pp-filter");
  await q.waitFor({ state: "visible" });
  await q.focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await aim(page), true, "Esc у полі пошуку зняв приціл");
  await q.evaluate((e) => e.blur());
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("«Флоу»: клавіші полотна вимкнені, поки приціл; Esc знімає приціл (не в полі вводу), панель «Агент» лишається; відкриття «Агента» приціл не знімає; форма витрачає приціл, Esc у ній закриває лише форму", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await toolVal(page), "select");
  await zoomTo(page, 1.5);
  await settleFlow(page);
  const zoomed = await sOf(page);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector(LOCK);
  await page.keyboard.press("d");                                    // «Рішення»: поки приціл, інструмент створення не перемикається
  await page.waitForTimeout(150);
  assert.equal(await toolVal(page), "select", "клавіша D під прицілом не перемкнула інструмент");
  await page.keyboard.press("Shift+Digit1");                         // «Вмістити» — клавіша полотна (`flowKeysEnabled`): під прицілом вимкнена
  await page.waitForTimeout(900);
  assert.equal(await sOf(page), zoomed, "⇧1 під прицілом змінила камеру");
  if (process.env.DC_SHOT_DIR) await page.locator(".island").screenshot({ path: path.join(process.env.DC_SHOT_DIR, "island.png") });   // для ревʼю вигляду: острівець «Флоу», приціл озброєно
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await agentShown(page), false, "Esc знімає приціл; панелей не відкривав і не закриває");
  await page.keyboard.press("Shift+Digit1");                         // клавіші полотна знову діють
  await page.waitForFunction((z) => { const m = new DOMMatrix(getComputedStyle(document.querySelector("#flow-root .fv-world")).transform); return Math.abs(m.a - z) > 0.01; }, zoomed, { timeout: 5000 });
  await page.evaluate(() => document.activeElement?.blur());          // літери інструментів не діють, поки фокус на елементі поза полотном (`focusOffCanvas`): після ⇧1 фокус лишився на кнопці
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true");
  await page.keyboard.press("v");
  /* Панель «Агент» і приціл незалежні: лічильник острівця відкриває панель, приціл лишається; закриття панелі приціл не знімає. */
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await aim(page), true, "відкриття «Агента» зняло приціл");
  await page.locator('#agent-panel [data-ag="close"]').click();
  await page.waitForFunction(() => !document.getElementById("agent-panel") || document.getElementById("agent-panel").hidden);
  assert.equal(await lockOn(page), 1, "замок коментування лишився");
  assert.equal(await aim(page), true, "закриття «Агента» зняло приціл");
  assert.equal(await agentShown(page), false);
  /* Форма: клік по елементу відкриває її й витрачає приціл (замок знято); Esc у полі закриває форму з чернеткою піна. */
  const f = await openComposeInFlow(page);
  await waitAim(page, false);
  assert.equal(await lockOn(page), 0, "приціл витрачено — замка коментування нема");
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "форма на полотні «Флоу» теж без чипів");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1, "чернетка піна на полотні, поки форма відкрита");
  await f.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await page.locator(`${COMPOSE} textarea`).count(), 0, "Esc у полі закриває форму");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 0, "чернетка піна зникла разом із формою");
  assert.equal(await aim(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("під замком comment (приціл) клік по «Старту» дає тост ptOnScreens, по екрану відкриває форму", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await page.evaluate(() => window.__dcLastToast()), null);
  await page.keyboard.press("g");
  await page.waitForSelector(LOCK);
  await page.locator('#flow-root .fv-node[data-kind="start"] .fv-term').click();
  await page.waitForFunction(() => window.__dcLastToast() === "ptOnScreens", null, { timeout: 5000 });
  assert.match(await page.locator(".cv-toast, #toast, [role=\"status\"].toast").first().innerText().catch(() => ""), /клацніть по екрану/, "тост показано");
  await openComposeInFlow(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("приціл не переходить між видами («Флоу» → «Огляд» → «Макет» → «Флоу»): кожна поверхня починає без прицілу, G вмикає його на своєму шарі", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector(LOCK);
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])", { timeout: 10000 });
  assert.equal(await aim(page), false, "приціл «Флоу» перейшов в «Огляд»");
  assert.equal(await page.locator("#canvas.cv-commenting").count(), 0);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector("#canvas.cv-commenting", { timeout: 10000 });
  assert.equal(await agentShown(page), false, "приціл в «Огляді» не відкрив «Агента»");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("canvas").hidden && document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });   // шар рамки може бути готовий ще до зміни виду — чекаємо саме її
  assert.equal(await aim(page), false, "приціл «Огляду» перейшов у «Макет»");
  assert.equal(await frameLayer(page), false);
  await armKey(page);                                                // після «Огляду» рамка перезавантажується: до готовності її шару G мовчить
  assert.equal(await frameLayer(page), true, "G у «Макеті» вмикає шар рамки");
  await page.click(MODE("flow"));
  await page.waitForFunction(() => !document.getElementById("frame")?.contentWindow?.CommentLayer?.commentMode, null, { timeout: 10000 });
  assert.equal(await aim(page), false, "приціл «Макета» перейшов у «Флоу»");
  assert.equal(await lockOn(page), 0);
  await page.keyboard.press("g");
  await page.waitForSelector(LOCK, { timeout: 10000 });
  assert.equal(await aim(page), true);
  assert.equal(await cmtShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("⌘K: запис «Запитати агента» вмикає приціл (панелей не відкриває)", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".pal-it");
  await page.keyboard.type(await T(page, "ptAsk"));
  await page.waitForSelector('.pal-it--cur');
  assert.match(await page.locator(".pal-it--cur").innerText(), /G/, "підказка клавіші G на записі");
  await page.keyboard.press("Enter");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false);
  await page.waitForSelector(LOCK);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G в «Огляді»: форма без чипів, плейсхолдер агента (шар полотна теж), не лягає під відкриту панель «Агент»", async () => {
  const page = await openFlow(FLOW, { mode: "none" });
  await page.setViewportSize({ width: 1000, height: 900 });          // вужче вікно: форма (≈290 px) від кадру впирається в панель «Агент» — без `rightInset` лягла б під неї
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])");
  await page.locator(COUNTER).click();                               // 0.42: приціл панелі не відкриває — відкриваємо «Агент» самі
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector("#canvas.cv-commenting", { timeout: 10000 });
  await page.locator("#canvas .cv-card").first().waitFor();
  await page.waitForTimeout(500);
  const hit = (await page.locator("#canvas .cv-card").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })))
    .sort((a, b) => b.x + b.width - (a.x + a.width))[0];
  const px = hit.x + hit.width / 2, py = hit.y + hit.height * 0.35;   // правий край крайнього кадру: форма (320+ px) без `rightInset` лягла б під панель «Агент»
    await page.mouse.move(px, py);
  await page.waitForTimeout(150);
  await page.mouse.click(px, py);
  const f = page.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud, .caud-b").count(), 0);
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  const box = await f.locator("textarea").boundingBox(), pan = await page.locator("#agent-panel").boundingBox();
  assert.ok(box.x + box.width <= pan.x + 1, `форма піна лягла під панель «Агент»: форма ${box.x + box.width}, панель з ${pan.x}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ середовище без командного каналу (DВ4) ═══════════ */

test("без команди: кнопки «Коментарі» нема, пігулка «Агент» є; клавіша C діє як G; дія вузла «Коментар» відкриває форму на кадрі без прицілу й без панелей", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  const acts = await page.locator("#hud [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
  assert.equal(acts.includes("comments"), false, `кнопки «Коментарі» нема: ${acts}`);
  assert.equal(acts.includes("agent"), true, "пілюля «Агент» є (B2a: `data-act=agent`)");
  await page.keyboard.press("c");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false, "C без команди не відкриває «Агент»");
  assert.equal(await cmtShown(page), false, "«Коментарі» недосяжні");
  await page.waitForSelector(LOCK);
  await page.keyboard.press("c");                                   // повторне C = повторне G: знімає
  await waitAim(page, false);
  assert.equal(await agentShown(page), false);
  /* Дія вузла «Коментар»: форма на кадрі, приціл не вмикається, панелі не відкриваються. */
  await page.evaluate((x) => window.__dcFvSelect(x), { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="comment"]');
  await page.locator('.fv-act [data-act="comment"]').click();
  assert.equal(await cmtShown(page), false);
  assert.equal(await agentShown(page), false);
  await page.locator(`${COMPOSE} textarea`).waitFor({ timeout: 8000 });
  assert.equal(await aim(page), false, "дія вузла не озброює приціл");
  assert.equal(await page.locator(`${COMPOSE} .caud-b`).count(), 0);
  await page.locator(`${COMPOSE} textarea`).fill("Через дію вузла");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Через дію вузла/);
  assert.notEqual(c._aud, "project");
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ командний канал: адресат у полі, панелі окремо, лічильник ═══════════ */

test("C з командою: приціл без панелей; у формі два чипи, типово «Агент»; чип «Коментарі» міняє плейсхолдер і чернетку, запис _aud project, картка в «Коментарях», не в «Агенті»; тост під замком", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  assert.equal(await cmtShown(page), false, "C не відкриває «Коментарі»");
  assert.equal(await agentShown(page), false);
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи «Коментарі» — приціл (клавіша C), натиснута");
  assert.equal(String(await aimOn(page)), "true");
  /* Замок comment під прицілом: вузол без кадру — тост. */
  await page.waitForSelector(LOCK);
  await page.locator('#flow-root .fv-node[data-kind="start"] .fv-term').click();
  await page.waitForFunction(() => window.__dcLastToast() === "ptOnScreens", null, { timeout: 5000 });
  const f = await openComposeInFlow(page);
  assert.equal(await f.locator(".caud-b").count(), 2, "є командний канал — чипи адресата в полі");
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "типово «Агент» — C команду не задає");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна агента");
  await f.locator('.caud-b[data-pick="project"]').click();
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptComment"), "плейсхолдер слідує за адресатом");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1);
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка піна «Коментарів» — без марки агента");
  await f.locator("textarea").fill("Командний пін");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Командний пін/);
  assert.equal(readTeamComments(page).some((x) => x.id === c.id), true, "запис пішов у командний канал");
  assert.equal(await page.evaluate((id) => window.__dcCmtSnap().comments.find((x) => x.id === id)._aud, c.id), "project", "знімок несе адресата project (на диск `_aud` не пишеться)");
  await toggleTeamComments(page);             // панель відкриває лише її кнопка
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${c.id}"]`);
  assert.equal((await page.evaluate(() => window.__dcAgentItems())).some((k) => k.endsWith(c.id)), false, "недоручений командний — не в «Агенті»");
  /* «Доручити агенту» → картка і в «Агенті», і в «Коментарях»; «Забрати» — лише в «Коментарях». */
  await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).hover();
  await page.locator(`#cmt-panel [data-act="cmtassign"][data-val="${c.id}"]`).first().click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 1, null, { timeout: 8000 });
  assert.equal(await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).count(), 1, "лишається й у «Коментарях»");
  await page.click('#hud [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await cmtShown(page), false);
  const card = page.locator('#agent-panel .ag-it[data-src="team"]');
  await card.first().hover();
  await card.first().locator("[data-takeback]").click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 0, null, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("панелі й приціл незалежні: G при відкритих «Коментарях» панель не закриває (і навпаки), Esc спершу знімає приціл, потім закриває панель; клавіші «Флоу» діють при відкритій панелі; клік по піну агента → «Агент»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await aim(page), false, "відкриття «Коментарів» не озброює приціл");
  assert.equal(String(await aimOn(page)), "false");
  await page.evaluate(() => document.activeElement?.blur?.());      // фокус на кнопці оболонки — клавіші полотна не її
  await page.keyboard.press("d");                                   // клавіші полотна «Флоу» — приціл не озброєно, панель їм не заважає
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true");
  await page.keyboard.press("v");
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await cmtShown(page), true, "приціл не закрив «Коментарі»");
  assert.equal(await agentShown(page), false);
  await page.keyboard.press("g");
  await waitAim(page, false);
  assert.equal(await cmtShown(page), true, "повторне G панель лишає");
  await page.keyboard.press("c");
  await waitAim(page, true);
  await page.keyboard.press("Escape");                              // перший Esc — приціл
  await waitAim(page, false);
  assert.equal(await cmtShown(page), true, "перший Esc знімає приціл, а не панель");
  await page.keyboard.press("Escape");                              // другий — панель
  await page.waitForFunction(() => document.getElementById("cmt-panel")?.hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none");
  assert.equal(await cmtShown(page), false);
  /* Пін агента (приціл → чип «Агент», він і типовий), далі клік по піну відкриває «Агент» з карткою. */
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Пін агента", { aud: "local" });
  assert.equal(await aim(page), false, "приціл витрачено на пін");
  const pin = await pinCenter(page);
  await page.mouse.click(pin.x, pin.y);
  await page.waitForSelector(`#agent-panel:not([hidden]) .ag-it.on[data-key="pin:${id}"]`, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "«Коментарі» не відкривались");
  assert.equal(await aim(page), false);
  assert.equal(await lockOn(page), 0, "замка коментування нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("число на «Коментарях» — лише відкриті командні: пін агента його не збільшує", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [{ ...SEED("Командний сід"), aud: "project" }, SEED("Агентський сід")] });
  await page.waitForFunction(() => window.__dcCmtSnap()?.comments?.length === 2, null, { timeout: 15000 });
  await page.waitForFunction(() => { const s = window.__dcAgentSources(); return s.pin === 1; });
  const badge = await teamCommentsBadge(page);   // B2b: число — біля входу в список (пункт меню)
  assert.equal(badge, "1", "один командний відкритий; агентський не рахується");
  await page.close();
});

test("G і нова сторінка рамки «Макета» (команда є): новий коментатор не успадковує приціл; G → форма з чипами, типово «Агент»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await frame.waitForFunction(() => /page=poshuk/.test(location.search) && window.CommentLayer?._inited, null, { timeout: 20000 });
  await waitAim(page, false);                                        // 0.42: новий документ рамки — новий шар, `ready` повідомляє «не озброєно»
  assert.equal(await frameLayer(page), false);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud-b").count(), 2, "є командний канал — чипи адресата");
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "типово «Агент»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("відповідь агента на пін НЕ рахується на «Коментарях» (I-2): бейдж «нове» мовчить, відкриття «Коментарів» не «бачить» її; розгорнута картка в «Агенті» — бачить", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [SEED("Агентський пін")], mode: "none" });
  await openLayoutPage(page, "holovna");                                  // у «Макеті» локальні піни перечитує рамка на `focus` вікна (на полотні «Флоу» знімок не оновлюється)
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 15000 });
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen")));   // база «бачив» записана
  /* Панель відкрита ДО відповіді агента, картка згорнута: нова відповідь у згорнутому рядку — ще не «бачена». */
  await seedPanelPlaceNow(page);
  await page.click('#hud [data-act="agent"]');
  await page.waitForSelector('#agent-panel:not([hidden]) .ag-it[data-src="pin"]');
  const rows = readLocalComments(page);
  rows[0].replies = [{ id: "r-new-1", author: "Claude", agent: true, text: "Це та кнопка?", ts: "28.11.2026 12:05" }];
  writeLocalComments(page, rows);                                    // агент пише у файл напряму; вікно підхоплює на `focus`
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const newCount = () => page.evaluate(() => document.querySelector('#isl-tools [data-act="cmtaim"] .isl-count--new')?.textContent ?? null);
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await page.waitForFunction(() => (window.__dcCmtSnap()?.comments ?? []).some((c) => (c.replies ?? []).length === 1), null, { timeout: 12000 });   // відповідь дійшла до оболонки
  await page.waitForTimeout(500);
  assert.equal(await newCount(), null, "відповідь агента підняла «нове» на «Коментарях»: вона належить пігулці «Агент»");
  await page.waitForFunction(() => /Це та кнопка\?/.test(document.querySelector('#agent-panel .ag-it[data-src="pin"]')?.textContent ?? ""), null, { timeout: 15000 });   // відповідь дійшла до переліку
  await page.waitForTimeout(700);
  assert.equal((await seenText()).includes("r-new-1"), false, "згорнута картка у відкритій панелі позначила відповідь «баченою»");
  assert.equal(await page.locator('#agent-panel .ag-it.on').count(), 0, "картка згорнута");
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true);
  assert.equal((await seenText()).includes("r-new-1"), false, "відкриття «Коментарів» позначило відповідь агента «баченою»");
  await toggleTeamComments(page);              // закрити панель
  await page.waitForFunction(() => document.getElementById("cmt-panel")?.hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none");
  await page.click('#hud [data-act="agent"]');   // пігулка «Чекає» веде до картки й розгортає її
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.locator('#agent-panel .ag-it[data-src="pin"].on').getByText("Це та кнопка?").first().waitFor({ state: "visible", timeout: 8000 });
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen") && (localStorage.getItem(k) ?? "").includes("r-new-1")), null, { timeout: 8000 });
  assert.equal(await newCount(), null);
  assert.equal(await cmtShown(page), false, "«Коментарі» не відкривались");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("приціл не переходить у нову задачу: після зміни задачі шар «Макета» не озброєно; G → пін нової задачі `_aud: 'local'` (команда є: типово «Агент»), інструмента в шарі нема (`_pinAudNow` — null)", async () => {
  const page = await openFlowTwoTasksTeam(FLOW, FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  const tab = (id) => `#tabs [data-act="tab"][data-val="${id}"]`;
  const current = (id) => page.waitForFunction((sel) => !!document.querySelector(`${sel}[aria-current="page"]`), tab(id), { timeout: 15000 });
  await page.click('#tabs [data-act="home"]');                       // обидві задачі мусять бути вкладками
  await page.click('#tasks-home .th-card[data-id="tb"]');
  await current("tb");
  await page.click(tab("fixture"));
  await current("fixture");
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.evaluate(() => { window.__oldFrameDoc = document.getElementById("frame").contentDocument; });
  await page.click(tab("tb"));                                       // зміна задачі вкладкою — шар нового документа не памʼятає прицілу
  await current("tb");
  await page.waitForFunction(() => { const d = document.getElementById("frame").contentDocument; return !!d && d !== window.__oldFrameDoc && d.readyState === "complete"; }, null, { timeout: 20000 });   // рамка справді перезавантажена (не старий документ)
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  const docNow = () => page.evaluate(() => { const d = document.getElementById("frame").contentDocument; return (d.__tag ??= Math.random()); });
  for (let a = await docNow(), i = 0; i < 8; i++) { await page.waitForTimeout(500); const b = await docNow(); if (b === a) break; a = b; }   // рамка осіла: ще одну перезавантажку не чекаємо
  await waitAim(page, false);
  assert.equal(String(await aimOn(page)), "false", "пігулка лишилась натиснутою після зміни задачі");
  assert.equal(await frameLayer(page), false, "шар нової задачі озброєно");
  assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer._pinAudNow()), null, "шар нової задачі не має інструмента адресата — адресата обирають у полі");
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor();
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "у формі нової задачі типово не «Агент»");
  await page.locator("#frame").contentFrame().locator("body").evaluate((_, tx) => {   // форма в тіньовому корені: пишемо напряму (як `addPin` у comments-team)
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = tx; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  }, "Пін у другій задачі");
  await page.waitForFunction(() => (window.__dcCmtSnap()?.comments ?? []).some((c) => /Пін у другій задачі/.test(c.text)), null, { timeout: 8000 });
  const c = await page.evaluate(() => window.__dcCmtSnap().comments.find((x) => /Пін у другій задачі/.test(x.text)));
  assert.equal(c._aud, "local", "пін нової задачі не агентський");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("М-1: простір без команди — режим коментатора, увімкнений самим шаром, лише озброює приціл: панель «Коментарі» не відкривається, пігулка натиснута; вимкнення шаром знімає приціл", async () => {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  assert.equal(await teamEntryPresent(page), false, "без команди входу в список команди нема");
  await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.setCommentMode(true));   // шар сам вмикає режим (подія `mode` лише оновлює приціл)
  await waitAim(page, true);
  await page.waitForTimeout(700);
  assert.equal(await cmtShown(page), false, "«Коментарі» відкрились без команди: кнопки нема, × нічого не закриває");
  assert.equal(await agentShown(page), false, "режим шару не відкриває «Агент»");
  assert.equal(String(await aimOn(page)), "true", "пігулка відображає приціл шару");
  assert.equal(await frameLayer(page), true);
  await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.setCommentMode(false));
  await waitAim(page, false);
  assert.equal(String(await aimOn(page)), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("М-1 (охорона paintIsland): панель «Коментарі» відкрита, а простір втратив командний канал — панель закривається сама, приціл не озброєно, «Агент» не відкрився", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true, "передумова: «Коментарі» відкриті в просторі з командою");
  /* Простір «втрачає» роль `comments` (модуль вимкнули): сервер віддає задачу вже без `capabilities.comments`; наступний `render()` кладе це в `curTask.space`. */
  await page.route("**/api/task", async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    if (j?.space?.capabilities) j.space.capabilities = { ...j.space.capabilities, comments: null };
    await route.fulfill({ response: res, json: j });
  });
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await page.waitForFunction(() => !document.querySelector('#hud [data-act="cmtmenu"]'), null, { timeout: 8000 });   // входу в список команди нема: меню зникло (панель закрилась, прицілу нема; вузол меню лишається схованим)
  await page.waitForFunction(() => !document.getElementById("cmt-panel") || document.getElementById("cmt-panel").hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none", null, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "панель «Коментарі» закрилась: кнопки нема, × нічого б не закрив");
  assert.equal(await aim(page), false, "приціл не озброєно");
  assert.equal(String(await aimOn(page)), "false", "пігулка не натиснута");
  assert.equal(await agentShown(page), false, "панель «Агент» не відкрилась замість «Коментарів»");
  assert.deepEqual(page.__errors, []);
  await page.unroute("**/api/task");
  await page.close();
});

test("«Макет» (команда є): пігулка «Агент» при відкритих «Коментарях» — приціл, панель лишається; запізніле «режим» з рамки приціл не знімає й панелей не міняє", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await armAim(page);
  await waitAim(page, true);
  await page.waitForTimeout(1000);                                   // повідомлення рамки (`postMessage`) долітають асинхронно: чекаємо, поки вони відпрацюють
  assert.equal(await aim(page), true);
  assert.equal(await cmtShown(page), true, "«Коментарі» закрились від прицілу");
  assert.equal(await agentShown(page), false, "«Агент» відкрився від прицілу");
  assert.equal(await frameLayer(page), true, "режим коментатора лишився увімкненим");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 0.42: коментар без режиму ═══════════ */

test("0.42: лічильник острівця — окрема кнопка панелі «Агент» (приціл не вмикає); пігулка — приціл (панелі не відкриває)", async () => {
  const { page } = await openMockupMode();
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» прибрано");
  assert.equal(await page.locator(COUNTER).getAttribute("data-act"), "agent");
  await seedPanelPlaceNow(page);
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "true", "лічильник натиснутий, поки панель відкрита");
  assert.equal(String(await aimOn(page)), "false");
  assert.equal(await aim(page), false, "лічильник приціл не вмикає");
  await armAim(page);
  await waitAim(page, true);
  assert.equal(String(await aimOn(page)), "true");
  assert.equal(await agentShown(page), true, "пігулка панель не закриває");
  await armAim(page);
  await waitAim(page, false);
  await page.locator(COUNTER).click();
  await page.waitForFunction(() => document.getElementById("agent-panel")?.hidden || getComputedStyle(document.getElementById("agent-panel")).display === "none");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: ⌥-клік у «Макеті» ставить пін без прицілу — форма відкривається, пін стоїть у точці кліку; Esc закриває форму з чернеткою; Enter надсилає", async () => {
  resetComments();
  const { page } = await openMockupMode();
  const fr = page.locator("#frame").contentFrame();
  const btn = fr.locator("[data-testid=subscribe]");
  const bb = await btn.boundingBox();                                // координати вікна (враховує зсув рамки)
  assert.equal(await aim(page), false);
  await btn.click({ modifiers: ["Alt"] });                           // Playwright клікає центр елемента
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await aim(page), false, "⌥-жест приціл не вмикає");
  await page.waitForTimeout(350);                                    // вхідна анімація піна
  const tip = (loc) => loc.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue("--tip")) || 0);   // пін агента — силует логотипа: у точці кліку кінчик хвоста, що лежить на `--tip` правіше від лівого краю бокса
  const draftEl = fr.locator("[data-comment-layer] .pin.draft");
  const draft = await draftEl.boundingBox();
  draft.x += await tip(draftEl);
  assert.ok(Math.abs(draft.x - (bb.x + bb.width / 2)) <= 3 && Math.abs(draft.y + draft.height - (bb.y + bb.height / 2)) <= 3, `чернетка піна не в точці кліку: ${JSON.stringify(draft)} проти центру ${JSON.stringify(bb)}`);
  await f.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await fr.locator(`${COMPOSE} textarea`).count(), 0, "Esc закрив форму");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 0, "чернетка зникла");
  await btn.click({ modifiers: ["Alt"] });                           // ще раз: Enter надсилає
  await f.locator("textarea").waitFor({ timeout: 8000 });
  await f.locator("textarea").fill("Пін ⌥-кліком");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Пін ⌥-кліком/);
  assert.notEqual(c._aud, "project", "типово — агент");
  await fr.locator("[data-comment-layer] .pin:not(.draft)").first().waitFor();
  await page.waitForTimeout(350);
  const pinEl = fr.locator("[data-comment-layer] .pin:not(.draft)").first();
  const pin = await pinEl.boundingBox();
  pin.x += await tip(pinEl);
  assert.ok(Math.abs(pin.x - (bb.x + bb.width / 2)) <= 3 && Math.abs(pin.y + pin.height - (bb.y + bb.height / 2)) <= 3, `пін не в точці кліку (центр елемента): ${JSON.stringify(pin)} проти ${JSON.stringify(bb)}`);
  assert.equal(await aim(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: Tab у полі форми міняє адресата (Shift+Tab назад): плейсхолдер і чернетка піна слідують; з «Коментарями» запис іде в командний канал", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  await openLayoutPage(page, "holovna");
  await armKey(page);
  await clickOnFrame(page, 120, 120);
  const fr = page.locator("#frame").contentFrame();
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  const pick = () => f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick");
  assert.equal(await pick(), "local");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 1);
  await f.locator("textarea").focus();
  await page.keyboard.press("Tab");
  assert.equal(await pick(), "project", "Tab → «Коментарі»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptComment"));
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка без марки агента");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 1);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await pick(), "local", "Shift+Tab → «Агент»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  await page.keyboard.press("Tab");
  await f.locator("textarea").fill("Команді через Tab");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Команді через Tab/);
  assert.equal(readTeamComments(page).some((x) => x.id === c.id), true, "запис пішов у командний канал");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("приціл не бреше, поки «Макет» вантажить нову сторінку: вимкнений одразу (а не коли прийде шар), після завантаження G і клік працюють", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  await armKey(page);
  const release = await holdCommenter(page);
  await page.evaluate(() => { document.getElementById("frame").contentWindow.__stale = true; location.hash = "#it=it1&p=poshuk"; });
  await bareFrame(page, "page=poshuk");
  assert.equal(await aim(page), false, "нова сторінка видна, шару ще нема: клік по ній нічого не відкрив би, тож приціл показаний вимкненим");
  assert.equal(String(await aimOn(page)), "false");
  release();
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  assert.equal(await aim(page), false, "новий шар прицілу не успадковує");
  await armKey(page);
  await clickOnFrame(page, 120, 120);
  await page.locator("#frame").contentFrame().locator(`${COMPOSE} textarea`).waitFor({ timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("«Оновити» макет під прицілом: приціл вимкнений одразу; G під час завантаження чекає шар і спрацьовує на новому документі", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await openLayoutPage(page, "holovna");
  await armKey(page);
  const release = await holdCommenter(page);
  await page.evaluate(() => { document.getElementById("frame").contentWindow.__stale = true; });
  await page.click('[data-act="navreload"]');
  await bareFrame(page, "page=holovna");
  assert.equal(await aim(page), false, "приціл старого документа показаний вимкненим");
  await armAim(page);                                                  // натискання під час завантаження: стає в чергу, а не озброює документ, якого вже нема
  assert.ok(await page.evaluate(() => window.__dcAimPending()), "запит на приціл чекає шар");
  release();
  await waitAim(page, true);
  assert.equal(await frameLayer(page), true, "приціл стоїть на НОВОМУ шарі");
  await clickOnFrame(page, 120, 120);
  await page.locator("#frame").contentFrame().locator(`${COMPOSE} textarea`).waitFor({ timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});
