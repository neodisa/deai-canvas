/**
 * Інструменти піна C і G (flow-2c, проходу 2, Т-В21): автомат `pinAud` оболонки — «Коментар · C» (панель «Коментарі», адресат команда) і «Запитати агента · G»
 * (панель «Агент», адресат агент). Справжній сервер, Chromium (`_flow-fixture.mjs`); три середовища:
 *   · типове (`setupFlowFixture`) — командного каналу в просторі ніхто не заявляв (`capabilities` нема → «не знаємо»), агентські піни ставить G;
 *   · «solo» (`openFlowSolo`) — простір без модуля коментарів: `noTeamComments()` істинне, C діє як G (DВ4);
 *   · «team» (`openFlowWithTeam`) — командний канал `memo`: C ставить `_aud:'project'`, форма без чипів.
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В21):
 *   1 G озброює (панель «Агент», не «Коментарі»), другий G знімає, панель лишається — гілка `'mode'` у `onCommentsEvent` (`!gArmed()`), `armAsk`/`disarmG`.
 *   2 форма під G: без чипів, плейсхолдер агента, не командний запис — `applyPinAud` → `setAudience`, `__dcCmtLabels`.
 *   3 закриття «Агента» й Esc знімають G; Esc у полі вводу — ні; клавіші полотна «Флоу» вимкнені — `closeAgent`, глобальний Esc, `flowKeysEnabled`.
 *   4 замок `comment` під G і C: клік по вузлу без кадру → тост `ptOnScreens` — `deps.onLockedClick`.
 *   5 G у «Макеті» з фокусом у рамці — `frameCmtKey`; ⌘K «Запитати агента» — `BAR_ACTIONS.askagent`.
 *   6 озброєння переживає зміну виду й нову сторінку рамки — `cmtViewSwitch`, `applyMode`, `ready` (`applyPinAud`).
 *   7 без команди C = G; дія вузла «Коментар» — G; з командою — C (DВ4) — `BAR_ACTIONS.comments`, `flowComment`.
 *   8 C і G взаємовиключні; клік по піну агента при озброєному C → «Агент», C знято (DВ9) — `setCommentsOpen`/`openAgent`.
 *   9 число на C = командні відкриті (`teamOpenCount`), агентські не рахуються; відповідь агента на пін гасне розгорненням картки в «Агенті».
 */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  clickAt, clickOnFrame, createPinInFlow, elementPoint, openFlow, openFlowSolo, openFlowTwoTasksTeam, openFlowWithTeam, openMockupMode, pinCenter, readLocalComments, readTeamComments,
  resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, writeLocalComments, zoomTo,
} from "./_flow-fixture.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const LOCK = "#flow-root .fv-lock-comment";
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const SEED = (text = "Підписка") => ({ page: "holovna", target: "[data-testid=subscribe]", text });
const COMPOSE = "[data-comment-layer] .compose";

const aud = (page) => page.evaluate(() => window.__dcPinAud());
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
const agentShown = (page) => page.locator("#agent-panel").isVisible();
const cmtShown = (page) => page.locator("#cmt-panel").isVisible();
const waitAud = (page, want) => page.waitForFunction((w) => window.__dcPinAud() === w, want, { timeout: 8000 });
const lockOn = (page) => page.locator(LOCK).count();
const toolVal = (page) => page.locator('#isl-tools [data-act="fxtool"][aria-pressed="true"]').getAttribute("data-val");
const frameLayer = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
/** Форма на кадрі вузла `ref` у «Флоу» (озброєний інструмент): політ до кадру, камера стала, клік по елементу; повертає локатор форми. */
async function openComposeInFlow(page, ref = "a") {
  await page.waitForTimeout(450);                                    // панель виїхала й полотно стиснуто — політ міряє вже справжній габарит
  await page.locator(`[data-layer-ref="${ref}"]`).first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, ref, SUBSCRIBE));
  await page.locator(`${COMPOSE} textarea`).waitFor();
  return page.locator(COMPOSE);
}

test.before(async () => { await setupFlowFixture({ portBase: 57500 }); });
test.after(async () => { await teardownFlowFixture(); });

/* ═══════════ типове середовище: інструмент G ═══════════ */

test("G озброює пін агента: панель «Агент» відкрита, «Коментарі» — ні; другий G знімає, панель лишається", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAud(page, "local");
  assert.equal(await agentShown(page), true);
  assert.equal(await cmtShown(page), false, "озброєння G не відкриває «Коментарі» (гілка 'mode')");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "true", "кнопка G притиснута");
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false", "C не притиснуто");
  assert.equal(await frameLayer(page), true, "режим коментатора увімкнено");
  await page.keyboard.press("g");
  await waitAud(page, null);
  assert.equal(await agentShown(page), true, "панель «Агент» лишається");
  assert.equal(await frameLayer(page), false, "режим коментатора вимкнено");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G: форма без чипів, плейсхолдер агента, запис не командний, картка pin у #agent-panel", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor();
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "чипів адресата нема");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptAskPh"));
  assert.equal((await f.locator(".save").textContent()).trim(), await T(page, "fgSendAgent"), "кнопка форми піна агента — «Надіслати агенту» (поправка 2)");
  assert.equal(await f.locator(".cagent").count(), 0, "без команди аудиторія одна: `setAudience` не діє, марки нема (з командою — є: flow-2g1 тест 4)");
  await f.locator("textarea").fill("Збільшити кнопку");
  await f.locator(".save").click();
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 8000 });
  const c = await page.evaluate(() => window.__dcCmtSnap().comments.find((x) => /Збільшити кнопку/.test(x.text)));
  assert.notEqual(c._aud, "project", "пін агента, не командний");
  assert.deepEqual(await page.evaluate(() => window.__dcAgentItems().filter((k) => k.startsWith("pin:"))), [`pin:${c.id}`]);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("G з фокусом у рамці «Макета» (її окремий обробник клавіш)", async () => {
  const { page } = await openMockupMode();
  await page.locator("#frame").contentFrame().locator("body").click({ position: { x: 5, y: 5 } });   // фокус тепер у документі рамки: глобальний обробник оболонки клавіші не бачить
  await page.keyboard.press("g");
  await waitAud(page, "local");
  assert.equal(await agentShown(page), true);
  assert.equal(await frameLayer(page), true);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("Esc у полі вводу оболонки (фільтр дерева сторінок) не знімає G; поза полем — знімає", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAud(page, "local");
  const q = page.locator("#pp-filter");
  await q.waitFor({ state: "visible" });
  await q.focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await aud(page), "local", "Esc у полі пошуку зняв G");
  await q.evaluate((e) => e.blur());
  await page.keyboard.press("Escape");
  await waitAud(page, null);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("«Флоу»: клавіші полотна вимкнені, поки G озброєно; Esc знімає G (не в полі вводу); закриття «Агента» теж; Esc у полі форми G лишає", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await toolVal(page), "select");
  await zoomTo(page, 1.5);
  await settleFlow(page);
  const zoomed = await sOf(page);
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.waitForSelector(LOCK);
  await page.keyboard.press("d");                                    // «Рішення»: поки G озброєно, інструмент створення не перемикається
  await page.waitForTimeout(150);
  assert.equal(await toolVal(page), "select", "клавіша D під G не перемкнула інструмент");
  await page.keyboard.press("Shift+Digit1");                         // «Вмістити» — клавіша полотна (`flowKeysEnabled`): під G вимкнена
  await page.waitForTimeout(900);
  assert.equal(await sOf(page), zoomed, "⇧1 під озброєним G змінила камеру");
  if (process.env.DC_SHOT_DIR) await page.locator(".island").screenshot({ path: path.join(process.env.DC_SHOT_DIR, "island.png") });   // для ревʼю вигляду: острівець «Флоу», G озброєно
  await page.keyboard.press("Escape");
  await waitAud(page, null);
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await agentShown(page), true, "Esc знімає G, а не панель");
  await page.keyboard.press("Shift+Digit1");                         // клавіші полотна знову діють
  await page.waitForFunction((z) => { const m = new DOMMatrix(getComputedStyle(document.querySelector("#flow-root .fv-world")).transform); return Math.abs(m.a - z) > 0.01; }, zoomed, { timeout: 5000 });
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true");
  await page.keyboard.press("v");
  /* Закриття «Агента» знімає G. */
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.locator('#agent-panel [data-ag="close"]').click();
  await waitAud(page, null);
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await agentShown(page), false);
  /* Esc у полі вводу форми піна G форму закриває, а озброєння лишається. */
  await page.keyboard.press("g");
  await waitAud(page, "local");
  const f = await openComposeInFlow(page);
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "форма на полотні «Флоу» теж без чипів");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptAskPh"));
  await f.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await aud(page), "local", "Esc у полі вводу не знімає G");
  assert.equal(await lockOn(page), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("під замком comment (G) клік по «Старту» дає тост ptOnScreens, по екрану відкриває форму", async () => {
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

test("G переживає зміну виду («Флоу» → «Огляд» → «Макет» → «Флоу»): адресат і режим коментатора на кожній поверхні", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.waitForSelector(LOCK);
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden]).cv-commenting", { timeout: 10000 });
  assert.equal(await aud(page), "local");
  assert.equal(await agentShown(page), true);
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?.commentMode === true, null, { timeout: 20000 });
  assert.equal(await aud(page), "local");
  await page.click(MODE("flow"));
  await page.waitForSelector(LOCK, { timeout: 10000 });
  assert.equal(await aud(page), "local");
  assert.equal(await cmtShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("⌘K: запис «Запитати агента» озброює G", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".pal-it");
  await page.keyboard.type(await T(page, "ptAsk"));
  await page.waitForSelector('.pal-it--cur');
  assert.match(await page.locator(".pal-it--cur").innerText(), /G/, "підказка клавіші G на записі");
  await page.keyboard.press("Enter");
  await waitAud(page, "local");
  assert.equal(await agentShown(page), true);
  await page.waitForSelector(LOCK);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G в «Огляді»: форма без чипів, плейсхолдер агента (шар полотна теж отримує адресата)", async () => {
  const page = await openFlow(FLOW, { mode: "none" });
  await page.setViewportSize({ width: 1000, height: 900 });          // вужче вікно: форма (≈290 px) від кадру впирається в панель «Агент» — без `rightInset` лягла б під неї
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])");
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.waitForSelector("#canvas.cv-commenting", { timeout: 10000 });
  await page.locator("#canvas .cv-card").first().waitFor();
  await page.waitForTimeout(500);
  const pan0 = await page.locator("#agent-panel").boundingBox();
  const hit = (await page.locator("#canvas .cv-card").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })))
    .sort((a, b) => b.x + b.width - (a.x + a.width))[0];
  const px = hit.x + hit.width / 2, py = hit.y + hit.height * 0.35;   // правий край крайнього кадру: форма (320+ px) без `rightInset` лягла б під панель «Агент»
    await page.mouse.move(px, py);
  await page.waitForTimeout(150);
  await page.mouse.click(px, py);
  const f = page.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud, .caud-b").count(), 0);
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptAskPh"));
  const box = await f.locator("textarea").boundingBox(), pan = await page.locator("#agent-panel").boundingBox();
  assert.ok(box.x + box.width <= pan.x + 1, `форма піна лягла під панель «Агент»: форма ${box.x + box.width}, панель з ${pan.x}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ середовище без командного каналу (DВ4) ═══════════ */

test("без команди: кнопки C нема, G є; клавіша C діє як G; дія вузла «Коментар» озброює G і відкриває форму на кадрі", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  const acts = await page.locator("#isl-tools [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
  assert.equal(acts.includes("comments"), false, `кнопки C нема: ${acts}`);
  assert.equal(acts.includes("askagent"), true);
  await page.keyboard.press("c");
  await waitAud(page, "local");
  assert.equal(await agentShown(page), true, "C без команди відкриває «Агент»");
  assert.equal(await cmtShown(page), false, "«Коментарі» недосяжні");
  await page.waitForSelector(LOCK);
  await page.keyboard.press("c");                                   // повторне C = повторне G: знімає
  await waitAud(page, null);
  assert.equal(await agentShown(page), true);
  /* Дія вузла «Коментар». */
  await page.evaluate((x) => window.__dcFvSelect(x), { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="comment"]');
  await page.locator('.fv-act [data-act="comment"]').click();
  await waitAud(page, "local");
  assert.equal(await cmtShown(page), false);
  await page.locator(`${COMPOSE} textarea`).waitFor({ timeout: 8000 });
  assert.equal(await page.locator(`${COMPOSE} .caud-b`).count(), 0);
  await page.locator(`${COMPOSE} textarea`).fill("Через дію вузла");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Через дію вузла/);
  assert.notEqual(c._aud, "project");
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ командний канал: інструмент C, взаємовиключність, лічильник ═══════════ */

test("C з командою: «Коментарі», адресат project, форма без чипів із плейсхолдером команди, запис _aud project, картка в «Коментарях», не в «Агенті»; тост під замком C", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.keyboard.press("c");
  await waitAud(page, "project");
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await agentShown(page), false);
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "false");
  /* Замок comment під C: вузол без кадру — тост. */
  await page.waitForSelector(LOCK);
  await page.locator('#flow-root .fv-node[data-kind="start"] .fv-term').click();
  await page.waitForFunction(() => window.__dcLastToast() === "ptOnScreens", null, { timeout: 5000 });
  const f = await openComposeInFlow(page);
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "чипів нема: адресата вибрав інструмент");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptCommentPh"));
  await f.locator("textarea").fill("Командний пін");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Командний пін/);
  assert.equal(readTeamComments(page).some((x) => x.id === c.id), true, "запис пішов у командний канал");
  assert.equal(await page.evaluate((id) => window.__dcCmtSnap().comments.find((x) => x.id === id)._aud, c.id), "project", "знімок несе адресата project (на диск `_aud` не пишеться)");
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${c.id}"]`);
  assert.equal((await page.evaluate(() => window.__dcAgentItems())).some((k) => k.endsWith(c.id)), false, "недоручений командний — не в «Агенті»");
  /* «Доручити агенту» → картка і в «Агенті», і в «Коментарях»; «Забрати» — лише в «Коментарях». */
  await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).hover();
  await page.locator(`#cmt-panel [data-act="cmtassign"][data-val="${c.id}"]`).first().click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 1, null, { timeout: 8000 });
  assert.equal(await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).count(), 1, "лишається й у «Коментарях»");
  await page.click('#isl-tools [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await cmtShown(page), false);
  const card = page.locator('#agent-panel .ag-it[data-src="team"]');
  await card.first().hover();
  await card.first().locator("[data-takeback]").click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 0, null, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("C і G взаємовиключні: G при відкритих «Коментарях» знімає C; C при озброєному G знімає G; клік по піну агента при C → «Агент», C знято", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.keyboard.press("c");
  await waitAud(page, "project");
  await page.keyboard.press("g");
  await waitAud(page, "local");
  assert.equal(await cmtShown(page), false, "G закрила «Коментарі»");
  assert.equal(await agentShown(page), true);
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false");
  await page.keyboard.press("c");
  await waitAud(page, "project");
  assert.equal(await agentShown(page), false, "C закрила «Агент» (разом із G)");
  assert.equal(await cmtShown(page), true);
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "false");
  await page.keyboard.press("c");                                   // знято: панель закрита
  await waitAud(page, null);
  assert.equal(await cmtShown(page), false);
  /* Пін агента (G), потім C: клік по піну на полотні відкриває «Агент» і знімає C. */
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Пін агента", { tool: "G" });
  await page.keyboard.press("Escape");                              // G знято, «Агент» лишається
  await waitAud(page, null);
  await page.keyboard.press("c");
  await waitAud(page, "project");
  await page.waitForSelector("#cmt-panel:not([hidden])");
  const pin = await pinCenter(page);
  await page.mouse.click(pin.x, pin.y);
  await page.waitForSelector(`#agent-panel:not([hidden]) .ag-it.on[data-key="pin:${id}"]`, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "«Коментарі» закрились");
  assert.equal(await aud(page), null, "C знято");
  assert.equal(await lockOn(page), 0, "замка коментування нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("число на C — лише відкриті командні: пін агента його не збільшує", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [{ ...SEED("Командний сід"), aud: "project" }, SEED("Агентський сід")] });
  await page.waitForFunction(() => window.__dcCmtSnap()?.comments?.length === 2, null, { timeout: 15000 });
  await page.waitForFunction(() => { const s = window.__dcAgentSources(); return s.pin === 1; });
  const badge = await page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count, #isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
  assert.equal(badge, "1", "один командний відкритий; агентський не рахується");
  await page.close();
});

test("G і нова сторінка рамки «Макета» (команда є): новий коментатор отримує адресата — форма без чипів, режим увімкнено", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await frame.waitForFunction(() => /page=poshuk/.test(location.search) && window.CommentLayer?._inited && window.CommentLayer.commentMode === true, null, { timeout: 20000 });
  assert.equal(await aud(page), "local");
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "новий документ рамки отримав адресата на `ready`");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptAskPh"));
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("відповідь агента на пін НЕ рахується на C (I-2): бейдж «нове» мовчить, відкриття «Коментарів» не «бачить» її; розгорнута картка в «Агенті» — бачить", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [SEED("Агентський пін")], mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));                                  // у «Макеті» локальні піни перечитує рамка на `focus` вікна (на полотні «Флоу» знімок не оновлюється)
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 15000 });
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen")));   // база «бачив» записана
  const rows = readLocalComments(page);
  rows[0].replies = [{ id: "r-new-1", author: "Claude", agent: true, text: "Це та кнопка?", ts: "28.11.2026 12:05" }];
  writeLocalComments(page, rows);                                    // агент пише у файл напряму; вікно підхоплює на `focus`
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const newCount = () => page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await page.waitForFunction(() => (window.__dcCmtSnap()?.comments ?? []).some((c) => (c.replies ?? []).length === 1), null, { timeout: 12000 });   // відповідь дійшла до оболонки
  await page.waitForTimeout(500);
  assert.equal(await newCount(), null, "відповідь агента підняла «нове» на C: вона належить пігулці «Агент»");
  await page.click('#isl-tools [data-act="comments"]');
  await waitAud(page, "project");
  assert.equal(await cmtShown(page), true);
  assert.equal((await seenText()).includes("r-new-1"), false, "відкриття «Коментарів» позначило відповідь агента «баченою»");
  await page.click('#isl-tools [data-act="comments"]');              // закрити C
  await waitAud(page, null);
  await page.click('#isl-tools [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal((await seenText()).includes("r-new-1"), false, "відкриття «Агента» без розгортання картки позначило відповідь «баченою»");
  await page.locator('#agent-panel .ag-it[data-src="pin"]').first().click();   // розгортання картки
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen") && (localStorage.getItem(k) ?? "").includes("r-new-1")), null, { timeout: 8000 });
  assert.equal(await newCount(), null);
  assert.equal(await cmtShown(page), false, "«Коментарі» не відкривались");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("G переживає зміну задачі: кнопка G натиснута, шар «Макета» нової задачі озброєно як local, пін нової задачі — `_aud: 'local'` (команда є: типово був би project)", async () => {
  const page = await openFlowTwoTasksTeam(FLOW, FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  const tab = (id) => `#tabs [data-act="tab"][data-val="${id}"]`;
  const current = (id) => page.waitForFunction((sel) => !!document.querySelector(`${sel}[aria-current="page"]`), tab(id), { timeout: 15000 });
  await page.click('#tabs [data-act="home"]');                       // обидві задачі мусять бути вкладками: «Задачі» знімають панель «Агент», а з нею G
  await page.click('#tasks-home .th-card[data-id="tb"]');
  await current("tb");
  await page.click(tab("fixture"));
  await current("fixture");
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAud(page, "local");
  await page.evaluate(() => { window.__oldFrameDoc = document.getElementById("frame").contentDocument; });
  await page.click(tab("tb"));                                       // зміна задачі вкладкою — шар нового документа не памʼятає інструмента
  await current("tb");
  await page.waitForFunction(() => { const d = document.getElementById("frame").contentDocument; return !!d && d !== window.__oldFrameDoc && d.readyState === "complete"; }, null, { timeout: 20000 });   // рамка справді перезавантажена (не старий документ)
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited && document.getElementById("frame").contentWindow.CommentLayer.commentMode, null, { timeout: 20000 });
  const docNow = () => page.evaluate(() => { const d = document.getElementById("frame").contentDocument; return (d.__tag ??= Math.random()); });
  for (let a = await docNow(), i = 0; i < 8; i++) { await page.waitForTimeout(500); const b = await docNow(); if (b === a) break; a = b; }   // рамка осіла: ще одну перезавантажку не чекаємо
  await waitAud(page, "local");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "true", "кнопка G відпустилась після зміни задачі");
  assert.equal(await frameLayer(page), true, "режим коментатора нової задачі не ввімкнено");
  assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer._pinAudNow()), "local", "шар нової задачі не озброєно як local (`applyPinAud` на `ready`)");
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor();
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "у формі нової задачі зʼявились чипи адресата");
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

test("М-1: простір без команди — режим коментатора, увімкнений самим шаром, не лишає панель «Коментарі» відкритою без натиснутої кнопки (× ніколи не озброює G)", async () => {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').count(), 0, "без команди кнопки C нема");
  await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.setCommentMode(true));   // шар сам вмикає режим (гілка 'mode' відкривала панель)
  await page.waitForTimeout(700);
  assert.equal(await cmtShown(page), false, "«Коментарі» лишились відкритими без команди: кнопки нема, × нічого не закриває");
  assert.equal(await aud(page), null, "без команди ніхто не озброєний");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "false");
  assert.equal(await frameLayer(page), false, "режим коментування лишився увімкненим");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("М-1 (охорона paintIsland): панель «Коментарі» відкрита, а простір втратив командний канал — панель закривається сама, жодна кнопка не натиснута, G не озброєно, × не стає G", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.click('#isl-tools [data-act="comments"]');
  await waitAud(page, "project");
  assert.equal(await cmtShown(page), true, "передумова: «Коментарі» відкриті в просторі з командою");
  /* Простір «втрачає» роль `comments` (модуль вимкнули): сервер віддає задачу вже без `capabilities.comments`; наступний `render()` кладе це в `curTask.space`. */
  await page.route("**/api/task", async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    if (j?.space?.capabilities) j.space.capabilities = { ...j.space.capabilities, comments: null };
    await route.fulfill({ response: res, json: j });
  });
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await page.waitForFunction(() => !document.querySelector('#isl-tools [data-act="comments"]'), null, { timeout: 8000 });   // кнопки C нема: простір без команди
  await page.waitForFunction(() => !document.getElementById("cmt-panel") || document.getElementById("cmt-panel").hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none", null, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "панель «Коментарі» закрилась: кнопки нема, × нічого б не закрив");
  assert.equal(await aud(page), null, "G не озброєно, C знято");
  assert.equal(await page.locator('#isl-tools [data-act="askagent"]').getAttribute("aria-pressed"), "false", "кнопка G не натиснута: × не став озброєнням G");
  assert.equal(await agentShown(page), false, "панель «Агент» не відкрилась замість «Коментарів»");
  assert.deepEqual(page.__errors, []);
  await page.unroute("**/api/task");
  await page.close();
});

test("«Макет» (команда є): G при відкритих «Коментарях» — запізніле «режим вимкнено» з рамки не знімає G і не повертає «Коментарі»", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.click('#isl-tools [data-act="comments"]');
  await waitAud(page, "project");
  await page.click('#isl-tools [data-act="askagent"]');
  await waitAud(page, "local");
  await page.waitForTimeout(1000);                                   // повідомлення рамки (`postMessage`) долітають асинхронно: чекаємо, поки вони відпрацюють
  assert.equal(await aud(page), "local");
  assert.equal(await agentShown(page), true);
  assert.equal(await cmtShown(page), false, "«Коментарі» не повернулись");
  assert.equal(await frameLayer(page), true, "режим коментатора лишився увімкненим");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
