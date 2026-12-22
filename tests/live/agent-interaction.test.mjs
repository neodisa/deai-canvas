/**
 * 0.42, «коментар без режиму»: клік без ⌥ і без прицілу йде в прототип, ⌥-клік або приціл (C / G / пігулка «Агент») ставлять коментар,
 * адресата (Агент / Коментарі) обирають у полі, а не режимом. Справжній сервер і Chromium (`_flow-fixture.mjs`); три середовища:
 *   · «team» (`openFlowWithTeam`) — командний канал `memo`: у полі є перемикач адресата (тести 1–5, 8);
 *   · «solo» (`openFlowSolo`) — простір без командного каналу: перемикача нема, пін агента (тест 6);
 *   · опубліковане превʼю (власний `boot`, як у `preview-comments.test.mjs`) — перемикача нема, лише команда (тест 7).
 *
 * Мапа «перевірка → запобіжник» (`commenter/src/comment-layer.js`, `app/app.js`):
 *   1 клік без ⌥ → прототип        — `host.gesture` + `_clickHandler` лише при ⌥ чи прицілі; `window.__dcCmtGesture`.
 *   2 ⌥-клік: форма й чернетка піна — `.pin.draft` (`_paintDraft`), `_draftAt` за `meta.anchor`; прототип не бачить ⌥-подій (window capture).
 *   3 приціл на ОДИН коментар      — `toggleAim`/`aimOff`, `_armComment(false)` при відкритті форми; C і G — той самий `BAR_ACTIONS.askagent`.
 *   4 Tab міняє адресата           — `_tabFlip`, `_onAudPick` (плейсхолдер, форма чернетки); типово `local` щоразу (памʼяті `dc-cmt-aud` нема).
 *   5 маршрут за адресатом         — `DualStore` за `_aud`: «Коментарі» → рядки панелі, «Агент» → картка `pin:<id>`.
 *   6 простір без команди          — `noTeamComments()` → одна аудиторія, перемикача нема.
 *   7 превʼю                       — `PREVIEW_HOST_ARG` без `live` і без `audiences`: нічого не змінилось.
 *   8 острівець                    — пілюля одна й відкриває агента (`aria-pressed` = агент відкрито), «+» і лічильника нема, приціл — клавіші C / G.
 *   9–10 ⌥ всюди (власник 04.12)   — «Флоу» й «Огляд»: `commentsHost().gesture` → `cmtGestureOk(вид)`, `_altAim` на полотні — `anchors.hit`;
 *                                    охорона ⌥-натискань (вибору й «відкрити кадр» нема); у проході «Флоу» ⌥ не діє (`!walk`).
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { userInfo } from "node:os";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

import { startMemo } from "./_memo.mjs";
import { freePort } from "./_port.mjs";
import { startServer } from "./fixture.mjs";
import { t45Task } from "./_t45-fixture.mjs";
import { VIEW, postJson, sleep, stop } from "./_spaces-kit.mjs";
import { seedPanelPlace } from "./_island-pill.mjs";
import {
  elementPoint, flowLayerReady, openFlowSolo, openFlowWithTeam, readLocalComments as readLocal, readTeamComments as readTeam, resetComments, settleFlow,
  setupFlowFixture, teardownFlowFixture, waitComment,
} from "./_flow-fixture.mjs";
import { teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

/* Власна смуга портів файла (назви `*PORT_BASE` бачить `tests/live-ports.test.mjs`): головний сервер 61100, команда +100 (61200), «solo» +400 (61500) — це дає `_flow-fixture.mjs`; превʼю — 61700 (сервер) і 61800 (статика). */
const PORT_BASE = 61100;
const PREVIEW_PORT_BASE = 61700;
const STATIC_PORT_BASE = 61800;

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const COMPOSE = "[data-comment-layer] .compose";
const DRAFT = "[data-comment-layer] .pin.draft";
const PIN = "[data-comment-layer] .pin:not(.draft)";
const SUB = "[data-testid=subscribe]";           // інтерактивний елемент прототипу: кнопка, що на клік міняє свій стан (див. `wireProto`)
const PILL = ".ds-island__pill";
const COUNTER = '#hud [data-island="agent"][data-act="agent"]';

const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
/** «Агент» відкритий у будь-якому з двох місць: панель чи секція над острівцем (B3a: «Зовні» теж ставить картку над острівцем). */
const agentShown = async (page) => (await page.locator("#agent-panel").isVisible()) || (await page.locator("#hud .ds-island__top").count()) > 0;
const cmtShown = (page) => page.locator("#cmt-panel").isVisible();
const frameLayer = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
const waitAim = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });
const pressed = (page, sel, want) => page.waitForFunction(([s, w]) => document.querySelector(s)?.getAttribute("aria-pressed") === w, [sel, String(want)], { timeout: 8000 });
const pickOf = (frame) => frame.locator(`${COMPOSE} .caud .caud-b[aria-pressed="true"]`).getAttribute("data-pick");
const composeTa = (frame) => frame.locator(`${COMPOSE} textarea`);
const proto = (frame) => frame.evaluate((s) => { const b = document.querySelector(s); return { n: b.dataset.n, on: b.classList.contains("dc-on") }; }, SUB);

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

/** Прототип: кнопка «Підписатися» на клік рахує натискання й перемикає клас — видимий стан, який міняє лише ПРОСТИЙ клік по сторінці. */
async function wireProto(frame) {
  await frame.waitForSelector(SUB);
  await frame.evaluate((s) => {
    const b = document.querySelector(s);
    b.dataset.n = "0";
    b.addEventListener("click", () => { b.dataset.n = String(Number(b.dataset.n) + 1); b.classList.toggle("dc-on"); });
  }, SUB);
}

/** «Макет» на сторінці `holovna` у вже відкритій сторінці оболонки (режим `none`): свіже завантаження з хешем, потім «Макет», шар коментатора в рамці піднято, прототип обв'язано. */
async function toLayout(page) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await wireProto(frame);
  return frame;
}
async function openTeam() {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  const frame = await toLayout(page);
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);             // є командний канал: кнопка «Коментарі» в острівці
  return { page, frame };
}
/** Місце агента — панель, явно: сторінка вже відкрита, а без вибору «Зовні» ставить картку над острівцем (B3a). */
const seedPanelPlaceNow = (page) => page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));
async function openSolo() {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  resetComments(page);
  const frame = await toLayout(page);
  return { page, frame };
}

/** Фокус у документі оболонки (після кліків у рамці він в рамці): клавіші C/G/Esc тоді йдуть в обробник оболонки. */
const focusShell = (page) => page.evaluate(() => { document.getElementById("frame").blur(); window.focus(); });
/** ⌥-клік по елементу кадру: наведення з ⌥ (контур) і сам клік; форма відкрита, її поле — повертаємо. */
async function altClick(frame, sel) {
  const el = frame.locator(sel).first();
  await el.hover({ modifiers: ["Alt"] });
  await frame.page().waitForTimeout(150);
  await el.click({ modifiers: ["Alt"] });
  const ta = composeTa(frame);
  await ta.waitFor({ timeout: 8000 });
  return ta;
}
/** Лишає коментар через ⌥-клік: `aud` — "local" (Агент, типово) чи "project" (Коментарі, Tab); повертає id коментаря з сховища. */
async function leave(page, frame, sel, text, aud = "local") {
  const ta = await altClick(frame, sel);
  if (aud === "project") {
    await ta.press("Tab");
    await frame.locator(`${COMPOSE} .caud .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  }
  await ta.fill(text);
  await ta.press("Enter");
  const c = await waitComment(page, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  return c.id;
}

/* ═══════════ 1–2: клік і ⌥-клік у «Макеті» ═══════════ */

test("0.42: клік без ⌥ і без прицілу йде в прототип: його стан міняється, піна й форми нема", async () => {
  const { page, frame } = await openTeam();
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "приціл на старті");
  assert.deepEqual(await proto(frame), { n: "0", on: false });
  await frame.locator(SUB).click();
  assert.deepEqual(await proto(frame), { n: "1", on: true }, "простий клік не дійшов до прототипу");
  await page.waitForTimeout(400);                                    // форма й пін (якби були) вже зʼявились би
  assert.equal(await frame.locator("[data-comment-layer] .pin").count(), 0, "простий клік поставив пін");
  assert.equal(await frame.locator(COMPOSE).count(), 0, "простий клік відкрив форму");
  await frame.locator(SUB).click();
  assert.deepEqual(await proto(frame), { n: "2", on: false }, "другий клік не повернув стан");
  assert.equal(await frame.locator("[data-comment-layer] .pin").count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: ⌥-клік відкриває форму й чернетку піна в точці кліку; прототип не змінюється; після Enter є справжній пін, чернетки нема", async () => {
  const { page, frame } = await openTeam();
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor({ timeout: 8000 });
  assert.equal(await frame.locator(DRAFT).count(), 1, "одна чернетка піна");
  assert.equal(await frame.locator(DRAFT).getAttribute("aria-hidden"), "true");
  assert.equal(await frame.locator(PIN).count(), 0, "справжнього піна ще нема");
  /* Playwright клацає по ЦЕНТРУ елемента: гострий куток чернетки — у центрі кнопки. */
  const c = await frame.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, SUB);
  const at = await frame.locator(DRAFT).evaluate((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top) }));
  assert.ok(Math.abs(at.x - c.x) <= 3 && Math.abs(at.y - c.y) <= 3, `чернетка не в точці кліку: ${JSON.stringify(at)} проти ${JSON.stringify(c)}`);
  assert.deepEqual(await proto(frame), { n: "0", on: false }, "⌥-клік дійшов до прототипу");
  await ta.fill("Збільшити кнопку");
  await ta.press("Enter");
  await waitComment(page, /Збільшити кнопку/);
  await frame.locator(PIN).first().waitFor({ timeout: 8000 });
  assert.equal(await frame.locator(PIN).count(), 1, "справжній пін зʼявився");
  assert.equal(await frame.locator(DRAFT).count(), 0, "чернетка лишилась після надсилання");
  assert.equal(await frame.locator(COMPOSE).count(), 0, "форма лишилась після надсилання");
  assert.deepEqual(await proto(frame), { n: "0", on: false }, "надсилання змінило прототип");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: ⌥-клік при відкритій формі переносить форму й чернетку на нову ціль; прототип ⌥ не бачить; Esc прибирає все", async () => {
  const { page, frame } = await openTeam();
  const H1 = "h1";
  /* Друга ціль: заголовок із лічильником кліків — що б дійшло до прототипу, він би порахував. */
  await frame.evaluate((s) => { const h = document.querySelector(s); h.dataset.n = "0"; h.addEventListener("click", () => { h.dataset.n = String(Number(h.dataset.n) + 1); }); }, H1);
  const centre = (sel) => frame.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  const draftAt = () => frame.locator(DRAFT).evaluate((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top) }));
  await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor({ timeout: 8000 });
  const first = await draftAt();
  const a = await centre(SUB);
  assert.ok(Math.abs(first.x - a.x) <= 3 && Math.abs(first.y - a.y) <= 3, `чернетка не в точці першого кліку: ${JSON.stringify(first)} проти ${JSON.stringify(a)}`);
  /* Другий ⌥-клік — по іншому елементу, форма вже відкрита. */
  const h = frame.locator(H1).first();
  await h.hover({ modifiers: ["Alt"] });
  await page.waitForTimeout(150);
  await h.click({ modifiers: ["Alt"] });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const d = await draftAt().catch(() => first);
    if (Math.abs(d.x - first.x) > 3 || Math.abs(d.y - first.y) > 3) break;
    await page.waitForTimeout(100);
  }
  assert.equal(await frame.locator(COMPOSE).count(), 1, "після другого ⌥-кліку не рівно одна форма");
  assert.equal(await frame.locator(DRAFT).count(), 1, "після другого ⌥-кліку не рівно одна чернетка");
  const b = await centre(H1);
  const second = await draftAt();
  assert.ok(Math.abs(second.x - b.x) <= 3 && Math.abs(second.y - b.y) <= 3, `чернетка не в точці другого кліку: ${JSON.stringify(second)} проти ${JSON.stringify(b)}`);
  assert.deepEqual(await proto(frame), { n: "0", on: false }, "⌥-клік дійшов до кнопки прототипу");
  assert.equal(await frame.evaluate((s) => document.querySelector(s).dataset.n, H1), "0", "другий ⌥-клік дійшов до елемента прототипу");
  await composeTa(frame).press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await frame.locator(DRAFT).count(), 0, "чернетка лишилась після Esc");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 3: приціл на один коментар ═══════════ */

test("0.42: C і G озброюють приціл на ОДИН коментар без панелей; після кліку форма, приціл знято; C двічі вимикає; Esc знімає", async () => {
  const { page, frame } = await openTeam();
  for (const key of ["c", "g"]) {
    await focusShell(page);
    await page.keyboard.press(key);
    await waitAim(page, true);
    await pressed(page, PILL, false);                                // B2a: приціл пілюлю не натискає
    assert.equal(await agentShown(page), false, `${key.toUpperCase()} відкрив «Агент»`);
    assert.equal(await cmtShown(page), false, `${key.toUpperCase()} відкрив «Коментарі»`);
    assert.equal(await frameLayer(page), true, "шар рамки не озброєно");
    const btn = frame.locator(SUB);
    await btn.hover();                                               // коментатор рахує ціль з наведення: без паузи клік губиться
    await page.waitForTimeout(150);
    await btn.click();
    await composeTa(frame).waitFor({ timeout: 8000 });
    await waitAim(page, false);
    await pressed(page, PILL, false);
    assert.equal(await frameLayer(page), false, "шар рамки лишився озброєним після відкриття форми (`CommentLayer.commentMode`)");
    assert.equal(await agentShown(page), false);
    assert.equal(await cmtShown(page), false);
    assert.deepEqual(await proto(frame), { n: "0", on: false }, "клік під прицілом дійшов до прототипу");
    await composeTa(frame).press("Escape");
    await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
    assert.equal(await frame.locator(DRAFT).count(), 0, "чернетка лишилась після Esc");
  }
  /* Друге C знімає приціл. */
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  await page.keyboard.press("c");
  await waitAim(page, false);
  await pressed(page, PILL, false);
  assert.equal(await frameLayer(page), false);
  /* Esc в оболонці знімає приціл; панелі не чіпає. */
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  await pressed(page, PILL, false);
  assert.equal(await frameLayer(page), false);
  assert.equal(await agentShown(page), false);
  assert.equal(await cmtShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 4: адресат у полі ═══════════ */

test("0.42: Tab у формі міняє адресата (Агент ⇄ Коментарі): чип, плейсхолдер і форма чернетки піна; типово щоразу Агент", async () => {
  const { page, frame } = await openTeam();
  const phAgent = await T(page, "cmtFormPh"), phTeam = await T(page, "ptComment");
  assert.notEqual(phAgent, phTeam, "плейсхолдери адресатів мають різнитись");
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor();
  assert.equal(await pickOf(frame), "local", "типовий адресат — Агент");
  assert.equal(await ta.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка агента — пін із маркою (`agent`)");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 1, "марка агента на чернетці");
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  assert.equal(await pickOf(frame), "project");
  assert.equal(await ta.getAttribute("placeholder"), phTeam);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), false, "чернетка команди — звичайна бульбашка");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 0, "марки на чернетці команди нема");
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="local"][aria-pressed="true"]`).waitFor();
  assert.equal(await ta.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка знову агентська");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 1);
  /* Лишаємо командний коментар… */
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  await ta.fill("Командна правка");
  await ta.press("Enter");
  await waitComment(page, /Командна правка/);
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  /* …а наступна форма знову починає з Агента (памʼяті вибору нема). */
  const ta2 = await altClick(frame, "h1");
  assert.equal(await pickOf(frame), "local", "після командного коментаря типовим став не Агент");
  assert.equal(await ta2.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true);
  await ta2.press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await frame.locator(DRAFT).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 5: маршрут ═══════════ */

test("0.42: коментар «Коментарям» лише в панелі «Коментарі», коментар «Агенту» лише в панелі «Агент» (картка pin:<id>)", async () => {
  const { page, frame } = await openTeam();
  const idTeam = await leave(page, frame, SUB, "Для колег", "project");
  const idAgent = await leave(page, frame, "h1", "Для агента", "local");
  assert.notEqual(idTeam, idAgent);
  assert.equal(readKind(page, idTeam), "team");
  assert.equal(readKind(page, idAgent), "agent");
  /* «Коментарі»: рядок командного, агентського нема. */
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${idTeam}"]`);
  assert.equal(await page.locator(`#cmt-panel .cmt-row[data-cid="${idAgent}"]`).count(), 0, "пін агента потрапив у «Коментарі»");
  assert.equal(await agentShown(page), false, "«Коментарі» відкрили й «Агент»");
  /* «Агент»: картка pin:<id> агентського, командного нема. */
  await seedPanelPlaceNow(page);                   // «Зовні» відкриває картку там, де агента відкривали востаннє; тут перевіряється панель
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), idAgent, { timeout: 8000 });
  const items = await page.evaluate(() => window.__dcAgentItems());
  assert.equal(items.some((k) => k.endsWith(idTeam)), false, `командний пін у «Агенті»: ${items}`);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1, "рівно одна картка піна агента");
  assert.equal(await page.locator(`#agent-panel [data-cid="${idTeam}"]`).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});
/** Де лежить коментар: у командному сховищі (`memo`) чи в локальному файлі агента. */
function readKind(page, id) {
  const team = readTeam(page).some((x) => x.id === id), local = readLocal(page).some((x) => x.id === id);
  return team && !local ? "team" : local && !team ? "agent" : `?${team}/${local}`;
}

/* ═══════════ 6: без командного каналу ═══════════ */

test("0.42: простір без командного каналу: у формі нема перемикача адресата, пін іде агенту", async () => {
  const { page, frame } = await openSolo();
  assert.equal(await teamEntryPresent(page), false, "вхід у список команди без команди (B2b: кнопка групи є — приціл на агента)");
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor();
  assert.equal(await frame.locator(`${COMPOSE} .caud`).count(), 0, "перемикач адресата без команди");
  assert.equal(await frame.locator(`${COMPOSE} .caud-b`).count(), 0);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка — агента");
  assert.equal(await ta.getAttribute("placeholder"), await T(page, "cmtFormPh"));
  await ta.press("Tab");                                             // без перемикача Tab лишається звичайним: адресат не міняється
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true);
  await ta.fill("Агенту без команди");
  await ta.press("Enter");
  const c = await waitComment(page, /Агенту без команди/);
  assert.notEqual(c._aud, "project", "запис не командний");
  assert.equal(readLocal(page).some((x) => x.id === c.id), true, "запис у файлі агента");
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), c.id, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 7: опубліковане превʼю ═══════════ */

const MODULES_DIR = path.resolve("tests/fixtures/modules");
const SPACE = "mod";
const TASK = "fixture";
const CHANNEL = `deai/${SPACE}/${TASK}`;
const USER_KEY = "comment-layer:user";
const CDN = "cdn.jsdelivr.net";
const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};
function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}
async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100); }
  return assert.fail(`не дочекались: ${what} (останнє значення: ${JSON.stringify(last)})`);
}

test("0.42: опубліковане превʼю: у формі нема перемикача адресата — лише команда; запис іде в командний канал", async (t) => {
  /* Сервер + memo + збірка превʼю + статика над `publish/` — так само, як `boot` у `preview-comments.test.mjs`. */
  const memo = await startMemo();
  t.after(() => memo.close());
  const task = t45Task();
  const server = await startServer(null, {
    portBase: PREVIEW_PORT_BASE, spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: { [TASK]: { dir: task.dir, title: "Задача" } } }],
    env: { DEAI_EXTRA_MODULES: MODULES_DIR, PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  t.after(() => stop(server.child));
  const en = await (await postJson(server.url, "/api/module-enable", {
    space: SPACE, id: "memo-comments", settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" },
  })).json();
  assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  const res = await postJson(server.url, "/api/publish", {});
  const body = await res.json();
  assert.equal(res.status, 200, `POST /api/publish: ${JSON.stringify(body)}`);
  const out = path.join(server.home, "deai-published", SPACE, TASK);
  const port = await freePort(STATIC_PORT_BASE);
  const stat = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", out], { stdio: "ignore" });
  t.after(() => stat.kill());
  const base = `http://127.0.0.1:${port}`;
  await until(async () => { try { return (await fetch(`${base}/manifest.json`)).ok; } catch { return false; } }, "статичний сервер превʼю");

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: VIEW });
  t.after(() => ctx.close());
  await ctx.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* пісочниця */ } }, [USER_KEY, "Рецензент"]);   // імʼя відоме: без діалогу імені
  await seedPanelPlace(ctx);                       // B2a: цей файл перевіряє панель; композер над острівцем — у `agent-island-composer`
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${base}/#p=${encodeURIComponent("it1/holovna")}`);
  await page.locator("#agpass, #bar .bar").first().waitFor({ state: "attached" });
  if (await page.locator("#agpass").count()) { await page.fill("#agpass", "1100"); await page.click("#authform button"); }
  await page.locator("#bar .bar").waitFor();
  const frame = await until(() => page.frames().find((f) => /\/it1\/holovna\/index\.html$/.test(f.url())) ?? null, "рамка макета");
  await frame.waitForLoadState("load");
  await until(() => frame.evaluate(() => !!(window.CommentLayer && window.CommentLayer._inited)).catch(() => false), "коментатор у рамці");

  await page.keyboard.press("c");                                    // як у `preview-comments` (тест 10): відкрита панель вмикає додавання
  await until(() => frame.evaluate(() => !!window.CommentLayer.commentMode), "додавання ввімкнулось");
  await frame.locator("h1").click();
  const ta = frame.locator(`${COMPOSE} textarea`);
  await ta.waitFor();
  assert.equal(await frame.locator(`${COMPOSE} .caud`).count(), 0, "у превʼю є перемикач адресата");
  assert.equal(await frame.locator(`${COMPOSE} .caud-b`).count(), 0);
  assert.equal(await frame.locator(DRAFT).count(), 0, "превʼю малює чернетку піна");
  await ta.fill("Превʼю: лише команда");
  await frame.locator(`${COMPOSE} .save`).click();
  const row = await until(() => (memo.store.get(CHANNEL) ?? []).find((c) => c.text === "Превʼю: лише команда") ?? null, "коментар у сервісі команди");
  assert.ok(row.id, "рядок команди");
  assert.deepEqual(errors, []);
});

/* ═══════════ 8: острівець ═══════════ */

test("B2a: острівець: «+» й окремого лічильника нема; пілюля «Агент» відкриває й закриває агента, приціл лише на C / G / ⌘K і пілюлю не натискає", async () => {
  const { page } = await openTeam();
  await page.waitForSelector(COUNTER);
  assert.equal(await page.locator('[data-island="add"]').count(), 0, "кнопка «+» лишилась");
  assert.equal(await page.locator(".ds-island__counter, #hud [data-island=\"count\"]").count(), 0, "окремий лічильник лишився");
  const pill = page.locator(COUNTER).first();
  assert.equal(await pill.getAttribute("data-act"), "agent");
  assert.equal(await page.locator('#hud [data-act="askagent"]').count(), 0, "приціл на пілюлі лишився");
  assert.equal(await pill.getAttribute("aria-pressed"), "false");
  assert.equal(await agentShown(page), false);
  /* Пілюля відкриває й закриває агента (місце — панель, задане явно), приціл не чіпає. */
  await seedPanelPlaceNow(page);
  await pill.click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  await pressed(page, COUNTER, true);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "пілюля озброїла приціл");
  await pill.click();
  await pressed(page, COUNTER, false);
  assert.equal(await agentShown(page), false, "другий клік по пілюлі не закрив агента");
  /* Приціл: G озброює без панелей, пілюля лишається не натиснутою; повторне G знімає. */
  await focusShell(page);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await pressed(page, COUNTER, false);
  assert.equal(await agentShown(page), false, "приціл відкрив агента");
  assert.equal(await frameLayer(page), true);
  await page.keyboard.press("g");
  await waitAim(page, false);
  assert.equal(await agentShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 9–10: ⌥ всюди — «Флоу» й «Огляд» (власник 04.12) ═══════════ */

const SUB_GEO = (e) => e.tag === "button" && /підписатися/i.test(e.text);   // геометрія кадру: текст нормалізовано (нижній регістр)
/** ⌥-клік у точку вікна: наведення з ⌥ (рамка жесту), пауза, клік — ⌥ утримано клавіатурою, Playwright додає його до подій миші. */
async function altClickAt(page, at) {
  await page.mouse.move(at.x - 2, at.y);
  await page.keyboard.down("Alt");
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(150);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.up("Alt");
}

test("0.42 (⌥ всюди): ⌥-клік по кадру «Флоу» — форма й чернетка без прицілу, вибір на полотні не міняється; Enter — пін агента; у проході ⌥ не діє", async () => {
  const page = await openFlowWithTeam(FLOW);                          // одразу «Флоу», знімки завантажено
  resetComments(page);
  await flowLayerReady(page);
  await page.locator('[data-layer-ref="a"]').first().click();        // політ до кадру `holovna`
  await settleFlow(page);
  const at = await elementPoint(page, "a", SUB_GEO);
  const before = JSON.stringify(await page.evaluate(() => window.__dcFvSelection()));
  await altClickAt(page, at);
  const FC = "#flow-root [data-comment-layer]";
  const ta = page.locator(`${FC} .compose textarea`);
  await ta.waitFor({ timeout: 8000 });
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "⌥ — без прицілу");
  await page.locator(`${FC} .pin.draft`).waitFor();
  assert.equal(await page.locator(`${FC} .pin.draft`).evaluate((e) => e.classList.contains("agent")), true, "чернетка — агента (типово)");
  assert.equal(JSON.stringify(await page.evaluate(() => window.__dcFvSelection())), before, "⌥-натискання дійшло до полотна: вибір змінився");
  await ta.fill("Альт у Флоу");
  await ta.press("Enter");
  const c = await waitComment(page, /Альт у Флоу/);
  assert.equal(readLocal(page).some((x) => x.id === c.id), true, "пін агента — у файлі агента");
  await page.locator(`${FC} .compose`).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await page.locator(`${FC} .pin.draft`).count(), 0);
  /* Прохід: ворота жесту «Флоу» зачинені (спека: ⌥ під час проходу не діє); вийшли — знову відчинені. */
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), true, "поза проходом ⌥ на «Флоу» дозволено");
  await page.locator("#flow-head #walkbtn").click();
  await page.waitForSelector(".fv-walk:not([hidden])");
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), false, "у проході ⌥ діє");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-walk:not([hidden])"));
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), true);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42 (⌥ всюди): ⌥-клік по кадру «Огляду» — форма й чернетка без прицілу; кадр не відкривається в «Макеті»; Esc — ні форми, ні чернетки", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  const OC = "#canvas [data-comment-layer]";
  const at = await page.evaluate(() => { const r = document.querySelector('.cv-card[data-key="holovna"] .cv-card-body').getBoundingClientRect(); return { x: r.left + 120, y: r.top + 160 }; });
  /* Геометрія кадру їде асинхронно: чекаємо, поки ⌥-наведення намалює рамку (`anchors.hit` знайшов елемент). */
  await page.mouse.move(at.x - 2, at.y);
  await page.keyboard.down("Alt");
  let hov = false;
  for (let i = 0; i < 60 && !hov; i++) {
    await page.mouse.move(at.x + (i % 2), at.y);
    hov = await page.evaluate((s) => { const b = document.querySelector(s)?.shadowRoot?.querySelector(".clhov"); return !!b && b.style.display !== "none"; }, OC);
    if (!hov) await page.waitForTimeout(150);
  }
  await page.keyboard.up("Alt");
  assert.ok(hov, "⌥-наведення не намалювало рамки кадру");
  await altClickAt(page, at);
  const ta = page.locator(`${OC} .compose textarea`);
  await ta.waitFor({ timeout: 8000 });
  assert.equal(await page.evaluate(() => document.getElementById("canvas").hidden), false, "⌥-клік відкрив кадр у «Макеті»");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "⌥ — без прицілу");
  assert.equal(await page.locator(`${OC} .pin.draft`).count(), 1, "чернетка піна");
  assert.equal(await page.locator(`${OC} .compose .caud-b[data-pick="local"][aria-pressed="true"]`).count(), 1, "типово — «Агент»");
  await ta.press("Escape");
  await page.locator(`${OC} .compose`).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await page.locator(`${OC} .pin.draft`).count(), 0, "чернетка лишилась після Esc");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
