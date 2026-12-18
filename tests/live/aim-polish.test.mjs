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
const PILL = ".ds-island__pill";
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
  await page.waitForSelector('[data-act="comments"]');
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
  await page.click(`#bar [data-act="cmtmode"][data-val="multi"], .ds-island [data-act="cmtmode"][data-val="multi"]`);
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
  await page.click('[data-act="comments"]');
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

test("5: стартовий адресат — C/G/⌥ за панеллю, пігулка — агент, «+» перемикає, а не знімає", async () => {
  const { page, frame } = await openTeam();
  // панель закрита → агент
  await openForm(page, frame, "c");
  assert.equal(await pickOf(frame), "local", "C без панелі — агент");
  await frame.locator(`${COMPOSE} textarea`).press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached" });
  // панель відкрита → команда (C, G, ⌥)
  await page.click('[data-act="comments"]');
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
  // пігулка «Агент» — агент, навіть при відкритій панелі
  await page.click(PILL);
  await waitAim(page, true);
  await frame.locator(SUB).click();
  await frame.locator(COMPOSE).waitFor({ timeout: 8000 });
  assert.equal(await pickOf(frame), "local", "пігулка — агент");
  await frame.locator(`${COMPOSE} textarea`).press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached" });
  // «+» при ввімкненому прицілі агента — перемикає на команду
  await page.click(PILL); await waitAim(page, true);
  await page.click('#cmt-panel [data-act="cmtadd"]');
  await waitAim(page, true);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtadd"]').getAttribute("aria-pressed"), "true");
  await frame.locator(SUB).click();
  await frame.locator(COMPOSE).waitFor({ timeout: 8000 });
  assert.equal(await pickOf(frame), "project");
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
  await page.click('[data-act="comments"]');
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
const pillOn = (page) => page.locator(PILL).getAttribute("aria-pressed");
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
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "шар ще не озброєно");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-aim")), false, "курсор прицілу — лише коли шар є");
  release();
  await waitAim(page, true);
  assert.equal(await pending(page), null);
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
  await page.keyboard.press("c");
  assert.equal(await pending(page), null, "другий C скасував");
  assert.equal(await pillOn(page), "false");
  await page.keyboard.press("g");
  assert.equal(await pillOn(page), "true");
  await page.keyboard.press("Escape");
  assert.equal(await pending(page), null, "Esc скасував запит");
  assert.equal(await pillOn(page), "false");
  release();
  await page.waitForFunction(() => !!document.querySelector("#canvas .cv-card"), null, { timeout: 8000 });
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "скасований запит приціл не вмикає");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9: інший адресат замінює запит: C, потім «+» — приціл команди, а не нічого", async () => {
  const { page } = await openTeam();
  await page.click('[data-act="comments"]');
  await page.locator("#cmt-panel").waitFor();
  const release = await toOverviewHeld(page);
  const add = page.locator('#cmt-panel .cmt-top [data-act="cmtadd"]');
  await page.click(PILL);
  assert.equal(await pillOn(page), "true");
  assert.equal(await add.getAttribute("aria-pressed"), "false");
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
  await page.click(tab("tb"));
  await page.waitForSelector(`${tab("tb")}[aria-current="page"]`, { timeout: 15000 });
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute("aria-pressed") === "false", PILL, { timeout: 8000 });   // кнопка повертається сама (опитування запиту), не лише при перемальовці
  assert.equal(await pending(page), null);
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
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute("aria-pressed") === "false", PILL, { timeout: 4000 });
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
