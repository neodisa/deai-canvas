/**
 * Доводка 0.42: поле коментаря (адресат угорі, кнопка за адресатом), «+» у панелі «Коментарі», стартовий адресат прицілу, курсор-пін.
 * Справжній сервер і Chromium (`_flow-fixture.mjs`), тимчасовий HOME; середовища «team» (є командний канал) і «solo» (його нема).
 *
 * Мапа «перевірка → запобіжник»:
 *   1 перемикач угорі й підпис кнопки — `_openCompose` (чипи перед `cselHTML`), `_submitLabel`, `_onAudPick`; `cmtLabelsPins`.
 *   2 «Кілька»                         — `_refreshMultiAuds` (вузол `.mcaud` першим), `_syncMultiSubmit`, `_onMultiPick`.
 *   3 без команди                      — `_formAuds()` порожній → без чипів; кнопка агента.
 *   4 «+» у панелі                     — `rowsPanelHTML` (`adding`), `BAR_ACTIONS.cmtadd` → `toggleAim('project')`, `paintCmtAdd`.
 *   5 стартовий адресат                — `startAudience` (aim-model.js), `host.startAudience` (⌥), `setCommentMode(on, aud)`; пігулка `data-val="local"`.
 *   6 курсор                           — `aimCursorCss`, `<style data-cl-aim>` у рамці; `onAim` → `--cv-aim-cursor` («Огляд», «Флоу»).
 *   7 превʼю                           — хост без `live`: перемикача й змін немає.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import test from "node:test";

import { VIEW } from "./_spaces-kit.mjs";
import {
  openFlowSolo, openFlowTwoTasksTeam, openFlowWithTeam, readTeamComments as readTeam, resetComments, setupFlowFixture, teardownFlowFixture, waitComment,
} from "./_flow-fixture.mjs";

const PORT_BASE = 64800;
const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const COMPOSE = "[data-comment-layer] .compose";
const SUB = "[data-testid=subscribe]";
import { aimOn, pickMode } from "./_island-pill.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
const waitAim = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });
const pickOf = (frame) => frame.locator(`${COMPOSE} .caud .caud-b[aria-pressed="true"]`).getAttribute("data-pick");
const focusShell = (page) => page.evaluate(() => { document.getElementById("frame").blur(); window.focus(); });
const cursorOf = (frame) => frame.evaluate((s) => getComputedStyle(document.querySelector(s)).cursor, SUB);
const isPin = (c) => c.startsWith('url("data:image/svg+xml,') && c.endsWith("crosshair");

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

async function toLayout(page) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await frame.waitForSelector(SUB);
  return frame;
}
async function openTeam() {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  const frame = await toLayout(page);
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  return { page, frame };
}
async function openSolo() {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  resetComments(page);
  return { page, frame: await toLayout(page) };
}
const openForm = async (page, frame, key = "c") => {
  await focusShell(page);
  await page.keyboard.press(key);
  await waitAim(page, true);
  await frame.locator(SUB).click();
  await frame.locator(COMPOSE).waitFor({ timeout: 8000 });
};

test("1: адресат — перший у формі; кнопка й плейсхолдер слідують за Tab", async () => {
  const { page, frame } = await openTeam();
  await openForm(page, frame);
  const order = await frame.locator(COMPOSE).evaluate((box) => [...box.children].map((e) => e.className.split(" ")[0] || e.tagName.toLowerCase()));
  assert.equal(order[0], "caud", `перемикач не перший: ${order}`);
  assert.ok(order.indexOf("csel") > order.indexOf("caud") && order.indexOf("textarea") > order.indexOf("csel"), String(order));
  assert.equal(await pickOf(frame), "local");
  const save = frame.locator(`${COMPOSE} .save`);
  assert.equal((await save.textContent()).trim(), await T(page, "cmtFormSendLocal"));
  await frame.locator(`${COMPOSE} textarea`).press("Tab");
  assert.equal(await pickOf(frame), "project");
  assert.equal((await save.textContent()).trim(), await T(page, "cmtFormSendProject"));
  assert.equal(await frame.locator(`${COMPOSE} textarea`).getAttribute("placeholder"), await T(page, "ptComment"));
  await frame.locator(`${COMPOSE} textarea`).press("Shift+Tab");
  assert.equal(await pickOf(frame), "local");
  assert.equal((await save.textContent()).trim(), await T(page, "cmtFormSendLocal"));
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: «Кілька» — перемикач угорі форми, підпис кнопки міняється від чипа", async () => {
  const { page, frame } = await openTeam();
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  await pickMode(page, "multi");
  const MC = "[data-comment-layer] .mcompose";
  await frame.locator(`${MC}.show`).waitFor({ timeout: 8000 });
  assert.equal(await frame.locator(MC).evaluate((m) => m.firstElementChild.classList.contains("mcaud")), true, ".mcaud — перший у формі");
  const save = frame.locator(`${MC} .mcsave`);
  assert.ok((await save.textContent()).includes(await T(page, "cmtFormSendLocal")));
  await frame.locator(`${MC} .caud-b[data-pick="project"]`).click();
  assert.ok((await save.textContent()).includes(await T(page, "cmtFormSendProject")));
  assert.equal(await frame.locator(`${MC} .mcta`).getAttribute("placeholder"), await T(page, "ptComment"));
  await page.close();
});

test("3: простір без команди — перемикача нема, кнопка агента", async () => {
  const { page, frame } = await openSolo();
  await openForm(page, frame);
  assert.equal(await frame.locator(`${COMPOSE} .caud`).count(), 0);
  assert.equal((await frame.locator(`${COMPOSE} .save`).textContent()).trim(), await T(page, "cmtFormSendLocal"));
  assert.equal(await page.locator('#cmt-panel [data-act="cmtadd"]').count(), 0, "«+» без команди нема");
  await page.close();
});

test("4: «+» у панелі — приціл команди на один коментар; коментар іде в командний канал", async () => {
  const { page, frame } = await openTeam();
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
  const add = page.locator('#cmt-panel .cmt-top [data-act="cmtadd"]');
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  await add.click();
  await waitAim(page, true);
  assert.equal(await add.getAttribute("aria-pressed"), "true");
  await frame.locator(SUB).click();
  await frame.locator(COMPOSE).waitFor({ timeout: 8000 });
  assert.equal(await pickOf(frame), "project", "поле відкрилось на «Коментарі»");
  assert.equal(await add.getAttribute("aria-pressed"), "false", "приціл знято після відкриття поля");
  await frame.locator(`${COMPOSE} textarea`).fill("Команді: збільшити кнопку");
  await frame.locator(`${COMPOSE} textarea`).press("Enter");
  await waitComment(page, /Команді: збільшити кнопку/);
  assert.ok((await readTeam(page)).some((c) => /Команді: збільшити кнопку/.test(c.text)), "коментар у командному каналі");
  // повторний клік і Esc знімають приціл
  await add.click(); await waitAim(page, true);
  await add.click(); await waitAim(page, false);
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  await add.click(); await waitAim(page, true);
  await focusShell(page);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: стартовий адресат — C/G/⌥ за панеллю", async () => {
  const { page, frame } = await openTeam();
  // панель закрита → агент
  await openForm(page, frame, "c");
  assert.equal(await pickOf(frame), "local", "C без панелі — агент");
  await frame.locator(`${COMPOSE} textarea`).press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached" });
  // панель відкрита → команда (C, G, ⌥)
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
  for (const k of ["c", "g"]) {
    await openForm(page, frame, k);
    assert.equal(await pickOf(frame), "project", `${k} при відкритій панелі — команда`);
    await frame.locator(`${COMPOSE} textarea`).press("Escape");
    await frame.locator(COMPOSE).waitFor({ state: "detached" });
  }
  await frame.locator(SUB).hover({ modifiers: ["Alt"] });
  await page.waitForTimeout(150);
  await frame.locator(SUB).click({ modifiers: ["Alt"] });
  await frame.locator(COMPOSE).waitFor({ timeout: 8000 });
  assert.equal(await pickOf(frame), "project", "⌥-клік при відкритій панелі — команда");
  await frame.locator(`${COMPOSE} textarea`).press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached" });
  /* B2a: пігулка прицілу більше не несе (вона відкриває агента), тож двох кроків — «пігулка — агент при відкритій панелі» та «+ при прицілі агента перемикає на команду» — тут більше нема:
     агентський приціл над відкритою панеллю повертається з групою «Коментарі» (B2b), а правило «інший адресат замінює» тримають юніт-тести `aim-request` і живий тест 9 нижче. */
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6: курсор прицілу — пін адресата (різний для агента й команди); після прицілу — звичайний", async () => {
  const { page, frame } = await openTeam();
  assert.equal(isPin(await cursorOf(frame)), false, "без прицілу курсор звичайний");
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  const agent = await cursorOf(frame);
  assert.ok(isPin(agent), agent.slice(0, 60));
  assert.match(agent, /\) 7 23, crosshair$/, "кінчик марки агента");
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.equal(isPin(await cursorOf(frame)), false, "приціл знято — курсор звичайний");
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
  await page.click('#cmt-panel [data-act="cmtadd"]');
  await waitAim(page, true);
  const team = await cursorOf(frame);
  assert.ok(isPin(team));
  assert.match(team, /\) 2 22, crosshair$/, "кінчик бульбашки команди");
  assert.notEqual(team, agent);
  await page.keyboard.press("Escape");
  // «Огляд»: змінна курсора на полотні за адресатом
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  const cv = await page.evaluate(() => getComputedStyle(document.getElementById("canvas")).cursor);
  assert.ok(isPin(cv), `«Огляд»: ${cv.slice(0, 60)}`);
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-aim")), true);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-aim")), false);
  // «Флоу»: той самий курсор
  await page.click(MODE("flow"));
  await page.locator(".fv-stage").waitFor({ timeout: 15000 });
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  const fl = await page.evaluate(() => getComputedStyle(document.querySelector(".fv-stage")).cursor);
  assert.ok(isPin(fl), `«Флоу»: ${fl.slice(0, 60)}`);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ── M-1: натискання до готовності шару не губиться ──
   Шар «Огляду»/«Флоу» піднімається після `comment-config` й сховища: тримаємо цей маршрут (чекаємо без годинників), тож «шару ще нема» — рівно доти, доки тест не відпустить.
   Кожен тест — нова сторінка: повторний вхід у вид уже має шар і щілини не дає. */
const CONFIG = "**/api/comment-config*";
const holdConfig = async (page) => {
  let release = () => {};
  const gate = new Promise((r) => { release = r; });
  await page.route(CONFIG, async (route) => { await gate; await route.continue().catch(() => {}); });
  return release;
};
const pending = (page) => page.evaluate(() => window.__dcAimPending());
/* Показаний приціл (запит, що чекає шар, або справжній): пілюлю, що його малювала, B2a забрала (`aimShown()` читають острівець, «+» й Esc); тесту потрібне те саме читання. */
const pillOn = async (page) => String((await pending(page)) !== null || (await aimOn(page)));
const aimShownOff = (page, timeout) => page.waitForFunction(() => window.__dcAimPending() === null && window.__dcCmtAim() === false, null, { timeout });
/** Таймер і опитування очікування (AR-1): обидва стоять, поки запит чекає, і обидва знято, коли він кінчився (взято, скасовано, прострочено, чужий вид/задача). */
const timersOf = (page) => page.evaluate(() => window.__dcAimTimers());
const timersOn = async (page, msg) => { const t = await timersOf(page); assert.ok(t.timer > 0 && t.watch > 0, `${msg}: ${JSON.stringify(t)}`); };
const timersOff = async (page, msg) => assert.deepEqual(await timersOf(page), { timer: 0, watch: 0 }, msg);
const toOverviewHeld = async (page) => {
  const release = await holdConfig(page);
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  return release;
};

test("7: C до готовності шару «Огляду» — кнопка відповідає одразу, приціл вмикається, щойно шар готовий; курсор — лише з шаром", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");
  assert.deepEqual(await pending(page), { aim: true, aud: "local" }, "запит чекає");
  assert.equal(await pillOn(page), "true", "пігулка «Агент» натиснута одразу — без неї людина тисне вдруге й скасовує");
  await timersOn(page, "запит чекає — таймер і опитування стоять");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "шар ще не озброєно");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-aim")), false, "курсор прицілу — лише коли шар є");
  release();
  await waitAim(page, true);
  assert.equal(await pending(page), null);
  await timersOff(page, "взято — таймер і опитування знято");
  assert.equal(await pillOn(page), "true");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-aim")), true);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.equal(await pillOn(page), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8: те саме натискання вдруге скасовує запит; Esc скасовує; пізніший ready прицілу не вмикає", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");
  assert.equal(await pillOn(page), "true");
  await timersOn(page, "C: запит чекає");
  await page.keyboard.press("c");
  assert.equal(await pending(page), null, "другий C скасував");
  await timersOff(page, "скасовано — обидва знято");
  assert.equal(await pillOn(page), "false");
  await page.keyboard.press("g");
  assert.equal(await pillOn(page), "true");
  await timersOn(page, "G: запит чекає");
  await page.keyboard.press("Escape");
  assert.equal(await pending(page), null, "Esc скасував запит");
  await timersOff(page, "Esc — обидва знято");
  assert.equal(await pillOn(page), "false");
  release();
  await page.waitForFunction(() => !!document.querySelector("#canvas .cv-card"), null, { timeout: 8000 });
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "скасований запит приціл не вмикає");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9: список команди (пункт меню) знімає й очікуваний запит; «+» у шапці ставить запит на команду", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");                                    // панель закрита — агент
  assert.deepEqual(await pending(page), { aim: true, aud: "local" });
  await toggleTeamComments(page);                         // 5a: список — пункт меню групи, для читання: він знімає приціл, а з ним і запит, що чекає шар
  await page.locator("#cmt-panel").waitFor();
  assert.equal(await pending(page), null, "запит на агента знято разом із прицілом");
  assert.equal(await pillOn(page), "false");
  const add = page.locator('#cmt-panel .cmt-top [data-act="cmtadd"]');
  assert.equal(await add.getAttribute("aria-pressed"), "false", "«+» адресата-агента не тисне");
  await add.click();
  assert.deepEqual(await pending(page), { aim: true, aud: "project" });
  assert.equal(await add.getAttribute("aria-pressed"), "true", "«+» натиснута одразу");
  assert.equal(await pillOn(page), "true", "пігулка — той самий приціл, адресат — команда");
  release();
  await waitAim(page, true);
  assert.equal(await add.getAttribute("aria-pressed"), "true", "адресат прицілу — команда");
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: запит належить виду: перехід у «Флоу» його скидає (кнопка повертається, приціл не вмикається)", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");
  assert.equal(await pillOn(page), "true");
  await page.click(MODE("flow"));
  await page.locator(".fv-stage").waitFor({ timeout: 15000 });
  assert.equal(await pending(page), null, "інший вид — запит скинуто");
  assert.equal(await pillOn(page), "false");
  release();
  await page.waitForFunction(() => !!window.__dcFlcLayer(), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11: запит належить задачі: зміна задачі його скидає", async () => {
  const page = await openFlowTwoTasksTeam(FLOW, FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  const tab = (id) => `#tabs [data-act="tab"][data-val="${id}"]`;
  await page.click('#tabs [data-act="home"]');
  await page.click('#tasks-home .th-card[data-id="tb"]');
  await page.waitForSelector(`${tab("tb")}[aria-current="page"]`, { timeout: 15000 });
  await page.click(tab("fixture"));
  await page.waitForSelector(`${tab("fixture")}[aria-current="page"]`, { timeout: 15000 });
  const release = await holdConfig(page);
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  await focusShell(page);
  await page.keyboard.press("c");
  assert.equal(await pillOn(page), "true");
  await timersOn(page, "запит чекає");
  await page.click(tab("tb"));
  await page.waitForSelector(`${tab("tb")}[aria-current="page"]`, { timeout: 15000 });
  await page.waitForFunction(() => { const t = window.__dcAimTimers(); return t.timer === 0 && t.watch === 0; }, null, { timeout: 8000 });   // опитування саме скинуло запит чужої задачі й зняло обидва
  assert.equal(await pending(page), null);
  await aimShownOff(page, 8000);
  assert.equal(await pillOn(page), "false", "приціл не переходить у нову задачу, навіть очікуваний");
  release();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  await page.close();
});

test("12: шар так і не прийшов — кнопка повертається сама (таймер), пізній шар прицілу не вмикає", async () => {
  const { page } = await openTeam();
  await page.evaluate(() => { window.__dcAimWaitMs = 700; });
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");
  assert.equal(await pillOn(page), "true");
  await timersOn(page, "до кінця строку таймер і опитування стоять");
  await page.waitForFunction(() => { const t = window.__dcAimTimers(); return t.timer === 0 && t.watch === 0; }, null, { timeout: 4000 });   // їх знімає сам кінець очікування
  await aimShownOff(page, 4000);
  assert.equal(await pending(page), null);
  assert.equal(await pillOn(page), "false", "кнопку повернув таймер, а не ready");
  release();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("13: повільний командний канал (шар приходить за 2,5 с) — запит доживає й вмикає приціл", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("g");
  await page.waitForTimeout(2500);
  assert.equal(await pillOn(page), "true", "через 2,5 с кнопка ще натиснута");
  release();
  await waitAim(page, true);
  await page.close();
});

test("14: AR-2 — поки запит чекає шар, літери інструментів «Флоу» мовчать (як під справжнім прицілом); після скасування — діють", async () => {
  const { page } = await openTeam();
  const release = await holdConfig(page);
  await page.click(MODE("flow"));
  await page.locator(".fv-stage").waitFor({ timeout: 15000 });
  const tool = () => page.locator('#isl-tools [data-act="fxtool"][aria-pressed="true"]').getAttribute("data-val");
  await page.evaluate(() => { document.activeElement?.blur(); window.focus(); });
  await page.keyboard.press("c");
  assert.equal(await pillOn(page), "true");
  await page.keyboard.press("d");
  await page.waitForTimeout(250);
  assert.equal(await tool(), "select", "літера D під очікуваним прицілом не перемкнула інструмент");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { document.activeElement?.blur(); window.focus(); });
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  release();
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("15: AR-3 — шару нема, приціл ввімкнено вручну (рамка перезавантажується): натискання C вимикає, запиту не створює; після ready приціл не вмикається знов", async () => {
  const { page, frame } = await openTeam();
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  const url = await page.evaluate(() => document.getElementById("frame").src);
  await page.evaluate(() => { document.getElementById("frame").src = "about:blank"; });   // шару рамки нема, дзеркало прицілу в оболонці ще «увімкнено»
  await page.waitForFunction(() => !document.getElementById("frame").contentWindow.CommentLayer, null, { timeout: 8000 });
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), true, "дзеркало прицілу ще «увімкнено»");
  const release = await holdConfig(page);   // (рамці це не заважає: її шар конфіг бере з документа) — лише страхує від зайвих запитів
  await page.evaluate((u) => { document.getElementById("frame").src = u; }, url);
  await focusShell(page);
  await page.keyboard.press("c");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "кнопка показувала «увімкнено» — натискання вимкнуло");
  assert.equal(await pending(page), null, "запиту не створено");
  await timersOff(page, "запиту нема — таймерів нема");
  release();
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "після ready приціл не вмикається знову");
  assert.equal(await page.evaluate(() => !!document.getElementById("frame").contentWindow.CommentLayer.commentMode), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});
