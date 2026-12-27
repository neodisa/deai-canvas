/**
 * Джерела панелі «Агент» (flow-2c, Т-В20): піни агента, командні коментарі, доручені агенту, і пакет тюнера — разом із правками флоу.
 * Справжній сервер, Chromium (`_flow-fixture.mjs`). Канал у цій фікстурі `local` (DВ18): усі піни — `_aud:'local'`; командну фікстуру (`openFlowWithTeam`) беруть лише тести з «Забрати».
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В20):
 *   1 пін зʼявляється карткою, закриття → «Готово», «Відкрити знову» повертає — `agentSources` (`pin`), `cmtHandlers.resolve/reopen`, мемоїзація за `cmtSnap`.
 *   2 відповідь з картки лягає в нитку ПІНА (а не в журнал флоу) — `handlers.pin.reply`.
 *   3 відповідь агента на пін → `awaiting`, пігулка бурштинова ДО відкриття панелі — `agentSummary` по всіх джерелах.
 *   4 пакет тюнера — картка; «Скинути» питає, без «так» нічого не чіпає, після «так» файл очищено й картки нема — `tuneResetPackage`.
 *   5 «Показати» картки тюнера не відкриває інспектор (він взаємовиключний з «Агентом») — `agentCtx.show`.
 *   6 «Забрати в агента» знімає `meta.assignee` (ключ зникає), коментар лишається в «Коментарях» — `handlers.team.takeback`.
 *   7 «Показати» картки піна веде на сторінку піна (наявний шлях `showComment`) — `agentCtx.show`.
 *   8 пін агента дає бейдж на вузлі флоу — `agentLookup.pinNodes`.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import test from "node:test";

import {
  clickOnFrame, createPinInFlow, openCommentsPanel, openFlow, openFlowWithTeam, openMockupMode, pinCenter, post, readLocalComments, readTeamComments, resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, zoomTo,
} from "./_flow-fixture.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

/* B2a: панель «Агент» відкриває пілюля острівця (`data-act="agent"`; пігулка `askagent` — приціл). Число — просто бейдж усередині. */
const PILL = '#hud [data-island="agent"][data-act="agent"]';
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const SEED = (text = "Підписка") => ({ page: "holovna", target: "[data-testid=subscribe]", text });
const TUNER_PKG = (n = 1, pages = ["it1/holovna"]) => ({
  kind: "design-canvas.tuner.recommendations", version: 1, status: "ready", page: null, note: "Підтягніть відступи", editCount: n, instructions: [],
  elements: pages.map((pg, k) => ({ page: pg, selector: "body > main > h1", label: "h1", trail: ["body", "main", "h1"], text: "Заголовок",
    edits: Array.from({ length: k === 0 ? n - (pages.length - 1) : 1 }, (_, i) => ({ prop: i ? "margin-top" : "padding-top", from: "16px", to: "30px", rule: "h1", raw: "16px", token: null, tokenValue: null, verdict: "hardcode", hint: [] })) })),
});

const agentUp = (page) => page.waitForSelector("#agent-panel:not([hidden])");
/** Тут перевіряється ПАНЕЛЬ: у «Зовні» пілюля відкриває картку там, де агента відкривали востаннє (без вибору — над острівцем), тож місце задаємо явно. */
const pillClick = async (page) => { await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel")); await page.click(PILL); await agentUp(page); };
const srcs = (page) => page.evaluate(() => window.__dcAgentSources());
const waitSrcs = (page, want, ms = 10000) => page.waitForFunction((w) => { const s = window.__dcAgentSources(); return Object.entries(w).every(([k, v]) => s[k] === v); }, want, { timeout: ms });
const items = (page) => page.evaluate(() => window.__dcAgentItems());
const tunerOnDisk = (page) => page.evaluate(() => fetch("/api/tuner").then((r) => r.json()).then((j) => j.package));
const inspectorOn = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow.CanvasInspector?.on);
/** Дії картки видно лише при наведенні (`.ag-act{display:none}`): наводимо й тиснемо справжнім кліком. */
const act = async (card, sel) => { await card.hover(); await card.locator(sel).click(); };
const writeLocal = (rows) => post("/api/local-comments", { comments: rows });
/** Панель міняється одразу, а файл коментарів пише сервер услід: стан чекаємо, а не читаємо раз. */
const waitStatus = async (page, id, want, ms = 8000) => {
  const t0 = Date.now();
  for (;;) {
    const status = readLocalComments(page).find((x) => x.id === id)?.status;
    if (status === want) return;
    if (Date.now() - t0 > ms) assert.fail(`коментар ${id}: стан «${status}», а не «${want}», за ${ms} мс`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

test.before(async () => { await setupFlowFixture({ portBase: 57300, spaces: true }); });   // число пілюлі й торець «↑ N» — з карток, а вони є лише з шаром просторів
test.after(async () => { await teardownFlowFixture(); });

test("1: пін, поставлений у «Макеті» (G — приціл), — картка pin у #agent-panel; закриття → «Готово», «Відкрити знову» повертає; лічильник рахує пін", async () => {
  resetComments();
  await post("/api/tuner", { action: "clear" });
  const { page } = await openMockupMode();
  await page.keyboard.press("g");                                         // «Запитати агента»: приціл на один коментар (0.42: панелей не відкриває; адресат за замовчуванням — «Агент»)
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.locator("#agent-panel").evaluate((e) => e.hidden), true, "приціл панель «Агент» не відкриває");
  assert.equal(await page.locator("#hud .ds-island__top").count(), 0, "і секції над острівцем не відкриває");
  await clickOnFrame(page, 120, 120);
  await page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose textarea").fill("Кнопка мала");
  await page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose .save").click();
  const c = await waitComment(page, /Кнопка мала/);
  assert.equal(c._aud ?? "local", "local", "канал фікстури локальний: пін агента");
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1);
  await page.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 15000 });   // пін лічить торець ще до відкриття панелі
  assert.equal(await page.locator(`${PILL} .ds-island__tally`).count(), 0, "число — лише в одному місці");
  await pillClick(page);                                                  // 0.42: панель відкриває пілюля
  const card = page.locator('#agent-panel .ag-it[data-src="pin"]');
  assert.equal(await card.count(), 1);
  assert.match(await card.first().innerText(), /Кнопка мала/);
  assert.deepEqual((await items(page)).filter((k) => k.startsWith("pin:")), [`pin:${c.id}`]);
  await act(card.first(), "[data-close]");
  await page.waitForSelector('#agent-panel [data-ag="fold-done"]');
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1, "щойно закритий пін видно й під складеними «Готовими»");
  assert.deepEqual(await srcs(page), { flow: 0, pin: 1, team: 0, tuner: 0 }, "закритий пін лишається в джерелі: його видно в «Готово»");
  await page.click('#agent-panel [data-ag="fold-done"]');
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1);
  await page.click('#agent-panel [data-ag="fold-done"]');
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]').length === 0);   // складку бачили розгорнутою: тепер закритий пін схований
  await page.click('#agent-panel [data-ag="fold-done"]');
  await waitStatus(page, c.id, "resolved");
  await act(page.locator('#agent-panel .ag-it[data-src="pin"]').first(), "[data-reopen]");
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-ag="fold-done"]'));
  await waitStatus(page, c.id, "open");
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1, "знову відкритий пін — у черзі");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: відповідь з картки піна лягає в нитку ПІНА; чернетка й розгорнута картка переживають перемальовку", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [SEED()] });
  await settleFlow(page);
  await pillClick(page);
  const id = readLocalComments(page)[0].id;
  const card = page.locator(`#agent-panel .ag-it[data-key="pin:${id}"]`);
  await card.click();
  await page.waitForSelector(`#agent-panel .ag-it.on[data-key="pin:${id}"]`);
  await card.locator("[data-rep] .ds-reply__ta").fill("Чернетка відповіді");
  await page.evaluate(() => window.__dcPollNow());                         // перемальовка (опитування журналу) не губить поле
  assert.equal(await card.locator("[data-rep] .ds-reply__ta").inputValue(), "Чернетка відповіді", "чернетка пережила перемальовку");
  assert.equal(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).count(), 1, "картка лишилась розгорнутою");
  await card.locator('[data-reply-act="send"]').click();
  await page.waitForFunction((cid) => { const k = window.__dcAgentItems(); return k.includes(`pin:${cid}`); }, id);
  const t0 = Date.now();
  for (;;) {
    const row = readLocalComments(page).find((x) => x.id === id);
    if ((row.replies ?? []).some((r) => r.text === "Чернетка відповіді")) break;
    if (Date.now() - t0 > 8000) throw new Error("відповідь не лягла в нитку піна");
    await page.waitForTimeout(100);
  }
  assert.equal(await page.locator("#agent-panel .ag-r").count(), 1, "відповідь видно в картці");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: відповідь агента на пін → картка awaiting, пігулка бурштинова ДО відкриття панелі", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [SEED()] });
  const rows = readLocalComments(page);
  rows[0].replies = [{ id: "r-agent-1", author: "Claude", agent: true, text: "Це та кнопка?", ts: "28.11.2026 12:05" }];
  await writeLocal(rows);
  await page.reload();
  await page.waitForSelector("#flow-root .fv-node");
  await page.waitForSelector('#hud .ds-island[data-state="waiting"]');                    // «Чекає»: відповідь агента помітна на пігулці ще до відкриття панелі
  /* Крок 6: у «Флоу» пілюля рахує за тим самим правилом, що в «Макеті» (спосіб «Тут»: картки, що чекають на дизайнера). */
  assert.equal((await page.locator(`${PILL} .ds-island__tally`).first().textContent()).trim(), "1", "картка з відповіддю агента чекає на дизайнера");
  await pillClick(page);
  const card = page.locator('#agent-panel .ag-it[data-src="pin"].s-awaiting');
  assert.equal(await card.count(), 1);
  assert.match(await card.innerText(), /Це та кнопка/);                                   // пілюля «Чекає» веде просто до картки: вона розгорнута, відповідь на екрані
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: пакет тюнера — картка tuner; «Скинути» питає: «Скасувати» нічого не чіпає, «так» очищає файл і прибирає картку", async () => {
  resetComments();
  assert.equal((await post("/api/tuner", TUNER_PKG(3, ["it1/holovna", "it1/poshuk"]))).ok, true);   // правки на ДВОХ сторінках
  const { page } = await openMockupMode();
  await waitSrcs(page, { tuner: 1 });
  await pillClick(page);
  const card = page.locator('#agent-panel .ag-it[data-src="tuner"]');
  assert.equal(await card.count(), 1);
  assert.match(await card.innerText(), /3 /, "заголовок рахує правки");
  assert.equal((await tunerOnDisk(page))?.editCount, 3);
  await act(card, "[data-treset]");
  await page.waitForSelector(".cv-ask");
  /* Т-В21-fix (I-3): скидання охоплює весь пакет (усі сторінки), тож питання не каже «на цій сторінці». */
  const ask = await page.locator(".cv-ask").innerText();
  const want = await page.evaluate(() => window.__dcT("agxTunerResetAsk", 3));
  assert.ok(ask.includes(want), `текст питання скидання пакета (${JSON.stringify(want)}): ${JSON.stringify(ask)}`);
  assert.ok(want.includes("3") && !/на цій сторінці/.test(want), "ключ питання — пакетний, з числом");
  assert.equal(ask.includes("на цій сторінці"), false, "питання скидання пакета не мусить обмежувати його «цією сторінкою»");
  await page.locator(".cv-ask [data-a='cancel']").click();
  await page.waitForFunction(() => !document.querySelector(".cv-ask"));
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="tuner"]').count(), 1, "скасовано: картка на місці");
  assert.equal((await tunerOnDisk(page))?.editCount, 3, "скасовано: файл цілий");
  await act(card, "[data-treset]");
  await page.waitForSelector(".cv-ask");
  await page.locator(".cv-ask [data-a='ok']").click();
  await waitSrcs(page, { tuner: 0 });
  await page.waitForSelector('#agent-panel .ag-it[data-src="tuner"]', { state: "detached" });
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="tuner"]').count(), 0, "картка зникла");
  assert.equal(await page.locator('#agent-panel [data-ag="fold-done"]').count(), 0, "скинутий пакет не потрапляє в «Готово»");
  assert.equal(await tunerOnDisk(page), null, "файл пакета очищено на диску");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: «Показати» картки тюнера не відкриває інспектор; з «Флоу» веде в «Макет» на сторінку правки", async () => {
  resetComments();
  assert.equal((await post("/api/tuner", TUNER_PKG(1))).ok, true);
  const page = await openFlow(FLOW);
  await waitSrcs(page, { tuner: 1 });
  await pillClick(page);
  await page.locator('#agent-panel .ag-it[data-src="tuner"]').click();      // fe-show
  await page.waitForFunction(() => !/m=[of](&|$)/.test(location.hash) && /p=holovna/.test(location.hash), null, { timeout: 15000 });
  await page.waitForSelector("#frame");
  await page.waitForFunction(() => document.getElementById("frame").contentWindow.CanvasInspector);
  assert.equal(await inspectorOn(page), false, "інспектор НЕ відкрився: він взаємовиключний з «Агентом»");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), false, "«Агент» лишився відкритим");
  await post("/api/tuner", { action: "clear" });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6: командний коментар, доручений агенту, — картка team; «Забрати» знімає meta.assignee (ключ зникає), коментар лишається в «Коментарях»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Командний пін", { aud: "project" });
  const cardInPanel = `#cmt-panel [data-cid="${id}"]`;
  await openCommentsPanel(page);                                          // 0.42: створення піна панелі не відкриває
  await page.waitForSelector(cardInPanel);
  assert.deepEqual(await srcs(page), { flow: 0, pin: 0, team: 0, tuner: 0 }, "недоручений командний — лише в «Коментарях»");
  await page.locator(cardInPanel).first().hover();
  /* Охоронець блимання (F-21): від кліку «Доручити» до картки лічильник `team` не падає з 1. Монітор вмикається ПІСЛЯ синхронного обробника кліку (`setTimeout 0` у capture-слухачі),
     тож законний «0» до `setMeta` не рахується. Ймовірнісний: ловить застарілу відповідь опитування дубля командного каналу (див. `memo-adapter-stale-poll.test.mjs`). */
  await page.evaluate(() => {
    window.__teamDips = [];
    document.addEventListener("click", () => setTimeout(() => { window.__teamWatch ??= setInterval(() => { const n = window.__dcAgentSources().team; if (n !== 1) window.__teamDips.push(n); }, 5); }, 0), { capture: true, once: true });
  });
  await page.locator(`#cmt-panel [data-act="cmtassign"][data-val="${id}"]`).first().click();
  await waitSrcs(page, { team: 1 });
  await pillClick(page);
  await page.waitForSelector('#agent-panel .ag-it[data-src="team"]', { timeout: 5000 });   // чекання картки лишаємо (воно ж маскує блимання) — блимання ловить монітор вище
  assert.deepEqual(await page.evaluate(() => { clearInterval(window.__teamWatch); return window.__teamDips; }), [], "після «Доручити» лічильник team не мусить блимати в 0 до появи картки");
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="team"]').count(), 1);
  await act(page.locator('#agent-panel .ag-it[data-src="team"]').first(), "[data-takeback]");
  await waitSrcs(page, { team: 0 });
  const t0 = Date.now();
  for (;;) {
    const row = readTeamComments(page).find((x) => x.id === id);
    if (row && !("assignee" in (row.meta ?? {}))) break;
    if (Date.now() - t0 > 8000) throw new Error(`meta.assignee не знято: ${JSON.stringify(readTeamComments(page).find((x) => x.id === id)?.meta)}`);
    await page.waitForTimeout(100);
  }
  await openCommentsPanel(page);                                          // назад у «Коментарі» (кнопка острівця; C — лише приціл): коментар на місці
  await page.waitForSelector(cardInPanel);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7: «Показати» картки піна веде на сторінку піна (наявний шлях showComment)", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [SEED()], mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.waitForFunction(() => /p=poshuk/.test(location.hash));
  await waitSrcs(page, { pin: 1 });
  await pillClick(page);
  await page.locator('#agent-panel .ag-it[data-src="pin"]').click();
  await page.waitForFunction(() => /p=holovna/.test(location.hash), null, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8: пін агента дає бейдж на вузлі флоу (pinNodes); без відкритого полотна вузлів нема", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [SEED()] });
  await settleFlow(page);
  await pillClick(page);                                                  // бейджі об'єктів — при відкритій панелі (чи коли щось чекає відповіді)
  await page.waitForSelector('#flow-root .fv-obadge[data-node="a"]');
  assert.equal((await page.locator('#flow-root .fv-obadge[data-node="a"]').textContent()).trim(), "1");
  assert.equal(await page.locator('#flow-root .fv-obadge[data-node="b"]').count(), 0, "пін іншої сторінки не чіпає вузол «b»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9: пігулка рахує ВСІ джерела: пін + пакет тюнера (число = панель)", async () => {
  resetComments();
  assert.equal((await post("/api/tuner", TUNER_PKG(1))).ok, true);
  const page = await openFlow(FLOW, { seed: [SEED(), { ...SEED("Друга"), target: "h1" }] });
  await waitSrcs(page, { tuner: 1 });
  const s = await srcs(page);
  const total = s.flow + s.pin + s.team + s.tuner;
  assert.ok(total >= 2, JSON.stringify(s));
  /* Крок 6: у «Флоу» число пілюлі — за правилом «Макета» (спосіб «Тут»): лише картки, що чекають на дизайнера; відкриті піни й пакет тюнера не чекають. */
  await page.waitForSelector(`${PILL} .ds-island__tally`, { state: "detached", timeout: 15000 });
  /* Відкриті піни тоді несе торець відправки «↑ N» (прототип v6): два піни, пакет тюнера не відправляється. */
  await page.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "2", null, { timeout: 15000 });
  await pillClick(page);
  assert.equal(await page.locator("#agent-panel .ag-it").count(), total);
  await post("/api/tuner", { action: "clear" });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: G у «Макеті»: пін, поставлений після G (приціл «Запитати агента»), зʼявляється карткою pin у #agent-panel (панель відкриває пілюля; «Коментарі» не відкриваються)", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
  assert.equal(await page.locator("#agent-panel").isVisible(), false, "0.42: G панелі «Агент» не відкриває");
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame();
  await f.locator("[data-comment-layer] .compose textarea").fill("Кнопка G");
  await f.locator("[data-comment-layer] .compose .save").click();
  const c = await waitComment(page, /Кнопка G/);
  await waitSrcs(page, { pin: 1 });
  assert.equal(await page.locator("#cmt-panel").isVisible(), false, "«Коментарі» не відкрились");
  await pillClick(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${c.id}"]`).count(), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11: «Показати» картки піна у «Флоу» летить до піна: камера, віддалена від кадру, наближається; пін на екрані", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [SEED()] });
  await settleFlow(page);
  await waitSrcs(page, { pin: 1 });
  const inView = async () => { const pin = await pinCenter(page).catch(() => null); const b = await page.locator("#flow-root").boundingBox(); return !!pin && pin.x > b.x + 4 && pin.x < b.x + b.width - 4 && pin.y > b.y + 4 && pin.y < b.y + b.height - 4; };
  await zoomTo(page, 1.6);                                                 // наближення в центр полотна: пін на кадрі «a» (не в центрі) виходить за межі
  await settleFlow(page);
  assert.equal(await inView(), false, "передумова: пін поза полотном");
  const zoomed = await sOf(page);
  await pillClick(page);
  await page.locator('#agent-panel .ag-it[data-src="pin"]').click();      // клік по картці = «Показати» (`fe-show` → `showComment`)
  await page.waitForFunction(async () => true);
  await settleFlow(page);
  const t0 = Date.now();
  while (!(await inView())) { if (Date.now() - t0 > 8000) assert.fail(`«Показати» не довело камеру до піна (масштаб ${zoomed} → ${await sOf(page)})`); await page.waitForTimeout(150); }
  assert.deepEqual(page.__errors, []);
  await page.close();
});
