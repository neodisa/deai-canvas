/**
 * Наскрізні живі тести етапу В (flow-2c, Т-В14): лише ланцюжки, що перетинають дві і більше задач; одиночні перевірки лишаються у файлах своїх задач
 * (`pin-tools`, `agent-sources`, `comments-team`, `comments-panel`, `flow-comments`, `flow-walk`, `flow-export`, `flow-export-paint`, `flow-mode`, `overview-comments`).
 * Справжній сервер, Chromium (`_flow-fixture.mjs`); піни — лише справжніми кліками по екрану.
 *
 * Мапа «сценарій → звʼязок → запобіжник» (мутації — у звіті Т-В14):
 *   1 виключність: приціл (C) ⇄ «Пройти»; панелі «Агент» ⇄ «Коментарі» (приціл від них не залежить, 0.42) ⇄ ⇧⌘E/Esc (острівець, проходи, експорт).
 *   2 пін на вузлі + правка флоу (перетягування, видалення вузла) — коментатор «Флоу» + flow-edit + «Огляд».
 *   3 пін «Макета» видно у «Флоу» й закриття з панелі гасить його в «Макеті» — `onCommentsEvent` (фільтр поверхні) + панель.
 *   4 експорт з пінами й проходом: PDF без пінів і панельки; PNG у проході = PNG без проходу.
 *   5 довгий/великий флоу: плитки ≤ 6 або схема з причиною; 60 вузлів — одна сторінка зі схемою; час побудови друку.
 *   6 мова: весь потік у EN без кирилиці в панельці проходу, меню, тостах, формі піна, PDF-шапці.
 *   7 без мережі: усе поза localhost обрізається й записується; піни, прохід, експорт працюють, CDN не просять.
 *   8 командний канал `ch=local` без модулів: список URL — лише localhost.
 *   A G → пін `_aud:'local'` → картка в `#agent-panel`.  B C з командою → пін `_aud:'project'` → картка в `#cmt-panel`.
 *   C доручення командного агенту → картка в обох панелях; «Забрати» знімає з «Агента», лишає в «Коментарях».  D пакет тюнера `ready` → картка в «Агенті».
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { until } from "./_team-env.mjs";
import {
  armTool, clickAt, clickOnFrame, createPinInFlow, elementPoint, openFlow, openFlowSolo, openFlowWithTeam, openMockupMode, pinCenter, pinPoint, post, putFlow, readJson, readLocalComments, readTeamComments,
  resetComments, resetTeamComments, setupFlowFixture, settleFlow, teardownFlowFixture, waitComment, withoutNode, zoomTo,
} from "./_flow-fixture.mjs";
import { teamCommentsOpen, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryState } from "./_comments-entry.mjs";

const NODE = (id, o = {}) => ({ id, ...o });
const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }),
  NODE("b", { page: "poshuk", pos: { col: 2, row: 0 } }), NODE("e", { kind: "end", pos: { col: 3, row: 0 } })],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };
/** Те саме + гілка-кінець поза шляхом: під час проходу вона приглушена. */
const FLOW_DIM = (() => { const f = structuredClone(FLOW); f.flows[0].nodes.push(NODE("x", { kind: "end", pos: { col: 3, row: 1 } })); f.flows[0].edges.push({ from: "a", to: "x" }); return f; })();
/** Те саме латиницею: у EN-потоці українського тексту не мусить бути ніде, окрім самого вмісту знімків. */
const FLOW_EN = { version: 3, flows: [{ id: "f", title: "News", nodes: [
  NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", label: "Home", pos: { col: 1, row: 0 } }),
  NODE("b", { page: "poshuk", label: "Search", pos: { col: 2, row: 0 } }), NODE("e", { kind: "end", pos: { col: 3, row: 0 } })],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Search" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const ICON = '#bar button[data-dd="export"]';
const ITEM = (k) => `#bar [data-act="export"][data-val="${k}"]`;
const BTN_COMMENTS = TEAM_COMMENTS_ENTRY;   // B2b: кнопка групи = приціл (C); список команди відкриває `toggleTeamComments`
/* B2a: `PILL` — пілюля «Агент» (панель «Агент», aria-pressed = панель відкрита); приціл на один коментар — клавіші C / G, а пілюлю він не натискає. */
const PILL = '#hud [data-island="agent"][data-act="agent"]';
const WALK = ".fv-walk:not([hidden])";
const WALKBTN = "#flow-head #walkbtn";
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const CYR = /[Ѐ-ӿ]/;
const PIN_VISIBLE = "[data-comment-layer] .pin:not(.cluster):not(.off)";

test.before(async () => { await setupFlowFixture({ portBase: 59100, spaces: true }); });
test.after(async () => { await teardownFlowFixture(); });

/** Видимі піни поточного шару (шар — у shadow DOM: лише локатори Playwright, не `document.querySelector`). */
const pins = (page) => page.locator(PIN_VISIBLE).count();
/** Скільки видимих пінів стоїть у рамці кадру вузла `node`. */
const pinsOn = async (page, node) => {
  const fr = await page.locator(`#flow-root .fv-node[data-node="${node}"] .fv-frame`).first().boundingBox();
  const boxes = await page.locator(PIN_VISIBLE).evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
  return boxes.filter(([x, y]) => x >= fr.x && x <= fr.x + fr.width && y >= fr.y && y <= fr.y + fr.height).length;
};
const waitPins = (page, want, what, ms = 15000) => until(async () => (await pins(page)) === want || (want === "some" && (await pins(page)) >= 1), what, ms);
const pressed = (page, sel) => page.locator(sel).getAttribute("aria-pressed");
const aim = (page) => page.evaluate(() => window.__dcCmtAim());   // 0.42: приціл коментування (раніше `__dcPinAud` — адресат інструмента)
const openAgent = async (page) => { if (!(await panelOpen(page, "#agent-panel"))) await page.click(PILL); await agentUp(page); };   // 0.42: C/G панелей не відкривають — «Агент» відкриває лічильник
const openCmt = async (page) => { if (!(await panelOpen(page, "#cmt-panel"))) await toggleTeamComments(page); await cmtUp(page); };
const lock = (page) => page.evaluate(() => window.__dcFvLock());
const panelOpen = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== "none"; }, sel);
const agentUp = (page) => page.waitForSelector("#agent-panel:not([hidden])");
const cmtUp = (page) => page.waitForSelector("#cmt-panel:not([hidden])");
const items = (page) => page.evaluate(() => window.__dcAgentItems());
const waitSrcs = (page, want, ms = 10000) => page.waitForFunction((w) => { const s = window.__dcAgentSources(); return Object.entries(w).every(([k, v]) => s[k] === v); }, want, { timeout: ms });
const startWalk = async (page) => { await page.locator(WALKBTN).click(); await page.waitForSelector(WALK); };
const walkGone = (page) => page.waitForFunction(() => !document.querySelector(".fv-walk") && !document.querySelector("#flow-root .fv-lock-walk"));
/** `window.print` — «діалог», що не закривається (PDF знімає тест); лічильник викликів. */
const stubPrint = (page) => page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; return new Promise(() => {}); }; });
const afterprint = (page) => page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
const imagesIn = (page) => page.waitForFunction(() => [...document.querySelectorAll("#flow-root .fv-frame img.fv-img")].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
/** Дії картки видно лише при наведенні: наводимо й тиснемо справжнім кліком. */
const act = async (card, sel) => { await card.hover(); await card.locator(sel).click(); };
/** Скидаємо файлові сліди попередніх сценаріїв (сервер один на файл). */
const clean = async () => { resetComments(); resetTeamComments(); await post("/api/tuner", { action: "clear" }); };
/** Перезавантаження й повернення у «Флоу» (мова, маршрут і слухачі — з початку життя сторінки). */
async function reflow(page, { shots = true } = {}) {
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  if (shots) await imagesIn(page);
  await settleFlow(page);
}
/** PNG-експорт: завантаження, декодування в браузері й відбиток пікселів (FNV-1a) — порівнювати можна лише однакові камери. */
async function exportPng(page) {
  await page.locator(ICON).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(ITEM("png")).click()]);
  const buf = await readFile(await dl.path());
  const r = await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bin], { type: "image/png" }));
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let h = 2166136261;
    for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; }
    return { w: bmp.width, h: bmp.height, hash: h };
  }, buf.toString("base64"));
  return { ...r, name: dl.suggestedFilename() };
}

test("1: виключність (0.42): C — приціл без панелі → «Пройти» знімає його → панелі «Агент» ⇄ «Коментарі» не чіпають приціл; Esc знімає приціл, потім панель; ⇧⌘E; Esc закриває меню, а не прохід", async () => {
  await clean();
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.waitForFunction(() => !!window.__dcFlcLayer?.(), null, { timeout: 15000 });   // C цілить у шар «Флоу»
  await page.keyboard.press("c");                                          // C — приціл на ОДИН коментар; панелей не відкриває
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await aim(page), true);
  assert.equal(await pressed(page, PILL), "false", "приціл пілюлю не натискає (вона — агент)");
  assert.equal(await panelOpen(page, "#cmt-panel"), false, "C «Коментарі» не відкриває");
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи натиснута, поки приціл");
  await startWalk(page);                                                   // «Пройти» знімає приціл
  assert.equal(await aim(page), false, "приціл знято");
  assert.equal(await lock(page), "walk");
  await page.keyboard.press("Escape");                                     // вихід із проходу
  await walkGone(page);
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.click(PILL);                                                  // пілюля відкриває «Агент»; приціл лишається (панелі від нього не залежать)
  await agentUp(page);
  assert.equal(await panelOpen(page, "#cmt-panel"), false);
  assert.equal(await aim(page), true, "панель «Агент» приціл не знімає");
  assert.equal(await pressed(page, PILL), "true");
  await page.keyboard.press("Escape");                                     // Esc спершу знімає приціл, панель лишається
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await aim(page), false);
  assert.equal(await panelOpen(page, "#agent-panel"), true, "Esc із прицілом панель «Агент» не закрив");
  await toggleTeamComments(page);                                          // «Коментарі» закривають «Агент» (права панель одна), приціл не чіпають
  await cmtUp(page);
  assert.equal(await panelOpen(page, "#agent-panel"), false);
  assert.equal(await aim(page), false);
  assert.equal(await teamCommentsOpen(page), true, "B2b: панель відкрито пунктом меню; кнопка групи не натиснута — приціл знято");
  assert.equal(await teamCommentsEntryState(page), "idle");
  await page.keyboard.press("Escape");                                     // без прицілу Esc закриває панель
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
  await startWalk(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 1, "⇧⌘E відкриває меню під час проходу");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator('#bar .dd--export').count(), 0, "Esc закрив меню");
  assert.equal(await page.locator(WALK).count(), 1, "…а прохід живий");
  assert.equal(await lock(page), "walk");
  await page.keyboard.press("Escape");
  await walkGone(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: пін на вузлі, перетягування вузла (обмін клітинок) — пін їде за кадром; вузол прибрано — у флоу піна нема, в «Огляді» лишається", async () => {
  await clean();
  const page = await openFlow(FLOW);
  await createPinInFlow(page, "a", SUBSCRIBE, "Кнопка а", { aud: "local" });   // 0.42: приціл витрачено формою — замка нема, Esc не потрібен (тягнути вузли можна лише без замка)
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  if (await panelOpen(page, "#agent-panel")) await page.click(PILL);      // права панель не закриває сусідню клітинку
  await zoomTo(page, 0.25);                                                // обидві клітинки на екрані: тягнемо вузол у сусідню (UI-14: камера лишає центр виду, «a» стоїть посередині — при 0.35 «b» уже за краєм вікна)
  await settleFlow(page);
  const FACE = ":is(.fv-frame,.fv-dec,.fv-term,.fv-sub-card)";
  const mid = async (id) => { const b = await page.locator(`#flow-root .fv-node[data-node="${id}"] ${FACE}`).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const before = await pinPoint(page);
  const colOf = () => readJson("it1", "flow.json").flows[0].nodes.find((n) => n.id === "a").pos.col;
  assert.equal(colOf(), 1);
  const a = await mid("a"), b = await mid("b");
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 16 });
  await page.mouse.up();
  const t0 = Date.now();
  while (colOf() !== 2) { if (Date.now() - t0 > 8000) assert.fail("позиція вузла a не лягла у flow.json"); await page.waitForTimeout(100); }
  await settleFlow(page);
  const after = await pinPoint(page);   // точка коментаря — кінчик хвоста піна агента (спека пінів 2.1), не центр
  const at = await elementPoint(page, "a", SUBSCRIBE);
  assert.ok(Math.abs(after.x - before.x) > 40, `пін не зрушив разом із кадром: ${JSON.stringify([before, after])}`);
  assert.ok(Math.abs(after.x - at.x) <= 3 && Math.abs(after.y - at.y) <= 3, `пін не на кнопці після перетягування: ${JSON.stringify([after, at])}`);
  await putFlow(page, withoutNode(FLOW, "a"));                             // вузол прибрано з флоу
  await page.evaluate(() => window.__dcRerender());
  await page.waitForFunction(() => !document.querySelector('#flow-root .fv-node[data-node="a"]'));
  await waitPins(page, 0, "у флоу піна нема (сторінки більше нема у флоу)");
  assert.equal(readLocalComments(page).filter((c) => c.status === "open").length, 1, "коментар цілий: пін не видалено, лише не показано");
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])");
  await waitPins(page, "some", "в «Огляді» пін на сторінці holovna лишився");
  await putFlow(page, FLOW);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: пін, поставлений у «Макеті», видно у «Флоу» на кадрі своєї сторінки; закриття в панелі «Агент» гасить його і в «Макеті»", async () => {
  await clean();
  const { page, frame } = await openMockupMode({ pageId: "holovna" });
  await putFlow(page, FLOW);
  await page.keyboard.press("g");                                          // приціл у «Макеті» (панелей не відкриває)
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  await clickOnFrame(page, 120, 120);
  await frame.locator("[data-comment-layer] .compose textarea").fill("Макет → флоу");
  await frame.locator("[data-comment-layer] .compose .save").click();
  const c = await waitComment(page, /Макет → флоу/);
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await imagesIn(page);
  await settleFlow(page);
  await openAgent(page);                                                   // 0.42: панель «Агент» — лічильником
  await page.waitForFunction(() => window.__dcAgentItems().length === 1);
  await page.locator('[data-layer-ref="a"]').first().click();              // на огляді всього флоу кадр дрібний і піни злиті в лічильник — летимо до кадру
  await settleFlow(page);
  await waitPins(page, 1, "пін «Макета» видно у «Флоу»");
  const pin = await pinCenter(page);
  const fr = await page.locator('#flow-root .fv-node[data-node="a"] .fv-frame').first().boundingBox();
  assert.ok(pin.x >= fr.x - 2 && pin.x <= fr.x + fr.width + 2 && pin.y >= fr.y - 2 && pin.y <= fr.y + fr.height + 2, `пін поза кадром сторінки: ${JSON.stringify([pin, fr])}`);
  assert.ok((await items(page)).includes(`pin:${c.id}`), "картка піна в «Агенті» вже у «Флоу»");
  /* Другий пін — уже у «Флоу», на ІНШІЙ сторінці (poshuk), якої «Макет» не показує: знімок панелі мусить лишатись знімком шару «Флоу», а не рамки, що живе під ним. */
  await page.waitForTimeout(800);                                          // рамка «Макета» ще шле свої події (`change`, `mode`) уже з-під полотна
  assert.equal(await aim(page), false, "0.42: приціл «Макета» витрачено формою; запізніла подія режиму рамки «Флоу» не озброює");
  assert.notEqual(await lock(page), "comment", "шар «Флоу» не озброєно (замка полотна нема)");
  assert.deepEqual(await items(page), [`pin:${c.id}`], "знімок панелі — шару «Флоу»");
  const id2 = await createPinInFlow(page, "b", (e) => e.tag === "input", "Пін на пошуку", { aud: "local" });
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await agentUp(page).catch(() => page.click(PILL));
  await agentUp(page);
  assert.deepEqual((await items(page)).sort(), [`pin:${c.id}`, `pin:${id2}`].sort(), "обидва піни — картки в «Агенті»");
  await act(page.locator(`#agent-panel .ag-it[data-key="pin:${c.id}"]`).first(), "[data-close]");
  await until(() => readLocalComments(page).find((x) => x.id === c.id)?.status === "resolved", "закрито в сховищі");
  await page.waitForTimeout(600);                                          // подія зміни йде від УСІХ живих шарів: чужа не мусить підмінити знімок
  assert.ok((await items(page)).includes(`pin:${id2}`), "другий пін лишився карткою після зміни сховища");
  assert.equal(await page.locator('#agent-panel .ag-it[data-key="pin:' + id2 + '"]').count(), 1, "…і в самій панелі");
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await until(async () => (await pinsOn(page, "a")) === 0, "закритий у панелі пін зник із кадру «a»", 10000);
  await page.click(MODE("layout"));
  const f2 = await (await page.waitForSelector("#frame")).contentFrame();
  await f2.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  assert.equal(await f2.locator("[data-comment-layer] .pin:not(.cluster):not(.off)").count(), 0, "у «Макеті» закритий пін теж зник");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: експорт з пінами й проходом: PDF без пінів і панельки; PNG у проході пікселі-в-піксель як PNG без проходу (без панельки й приглушення)", async () => {
  await clean();
  const page = await openFlow(FLOW_DIM);
  await createPinInFlow(page, "a", SUBSCRIBE, "Пін для друку", { aud: "local" });
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await settleFlow(page);
  assert.ok(await page.locator(PIN_VISIBLE).count() >= 1, "передумова: пін на екрані");
  await startWalk(page);
  await settleFlow(page);
  assert.ok(await page.locator("#flow-root .fv-node.dim").count() > 0, "передумова: під час проходу вузли приглушено");
  await stubPrint(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdf1")).click();
  await page.waitForSelector("#fx-print .fx-page");
  assert.equal(await page.locator("#fx-print .fx-page").count() >= 1, true);
  const inRoot = await page.evaluate(() => ({
    pins: document.querySelectorAll("#fx-print [data-comment-layer], #fx-print .pin, #fx-print .fv-walk, #fx-print .dim").length,
    text: document.getElementById("fx-print").textContent,
  }));
  assert.equal(inRoot.pins, 0, "у друкованому корені нема ні пінів, ні панельки проходу, ні приглушення");
  assert.ok(!/Крок \d+ з \d+/.test(inRoot.text), "текст панельки проходу не потрапив у PDF");
  await page.emulateMedia({ media: "print" });
  const hidden = await page.evaluate(() => [".fv-walk", "[data-comment-layer]", "#flow-root"].map((s) => [s, [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).length]));
  assert.deepEqual(hidden.filter(([, n]) => n > 0), [], "у друці всі живі шари оболонки сховано");
  await page.emulateMedia({ media: "screen" });
  await afterprint(page);
  await page.waitForFunction(() => !document.getElementById("fx-print"));
  const camNow = await page.locator("#flow-root .fv-world").evaluate((e) => getComputedStyle(e).transform);
  const inWalk = await exportPng(page);                                    // PNG під час проходу
  assert.match(inWalk.name, /^flow-f-it\d+\.png$/);
  assert.equal(await page.locator(WALK).count(), 1, "прохід живий і після експорту");
  await page.keyboard.press("Escape");                                     // вихід: камера лишається (Р9)
  await walkGone(page);
  await settleFlow(page);
  assert.equal(await page.locator("#flow-root .fv-world").evaluate((e) => getComputedStyle(e).transform), camNow, "камера не зрушила з виходом із проходу");
  assert.equal(await page.locator("#flow-root .fv-node.dim").count(), 0, "приглушення знято");
  const plain = await exportPng(page);
  assert.deepEqual([inWalk.w, inWalk.h], [plain.w, plain.h]);
  assert.equal(inWalk.hash, plain.hash, "PNG у проході відрізняється від PNG без проходу — на малюнок потрапила панелька чи приглушення");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("A: G (приціл) → клік по кадру → адресат «Агент» (за замовчуванням) → пін `_aud:'local'` у локальному сховищі, картка в #agent-panel, «Коментарі» не відкрито", async () => {
  await clean();
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Запит агенту", { aud: "local" });
  const row = readLocalComments(page).find((x) => x.id === id);
  assert.ok(row, "пін у локальному сховищі задачі");
  assert.equal(await page.evaluate((i) => window.__dcCmtSnap().comments.find((x) => x.id === i)._aud, id), "local", "знімок несе адресата local (на диск `_aud` не пишеться)");
  assert.equal(readTeamComments(page).some((x) => x.id === id), false, "у командне сховище не потрапив");
  assert.equal(await panelOpen(page, "#agent-panel"), false, "0.42: створення піна «Агент» не відкриває");
  await openAgent(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${id}"]`).count(), 1, "картка піна в «Агенті»");
  assert.equal(await panelOpen(page, "#cmt-panel"), false);
  assert.equal(await page.locator(`#cmt-panel [data-cid="${id}"]`).count(), 0, "в «Коментарях» піна агента нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("B+C: C (приціл) + чип «Коментарі» → пін `_aud:'project'`, картка в #cmt-panel; доручений агенту — картка в обох панелях; «Забрати» знімає з «Агента», лишає в «Коментарях»", async () => {
  await clean();
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Командний пін", { aud: "project" });
  const row = readTeamComments(page).find((x) => x.id === id);
  assert.ok(row, "пін у командному сховищі");
  assert.equal(await page.evaluate((i) => window.__dcCmtSnap().comments.find((x) => x.id === i)._aud, id), "project", "знімок несе адресата project (на диск `_aud` не пишеться)");
  assert.equal(readLocalComments(page).some((x) => x.id === id), false, "у локальне не потрапив");
  const card = `#cmt-panel [data-cid="${id}"]`;
  await openCmt(page);                                                     // 0.42: створення піна панель не відкриває
  await page.waitForSelector(card);
  assert.equal(await page.locator(card).count() >= 1, true, "картка в «Коментарях»");
  assert.equal((await items(page)).includes(`team:${id}`), false, "недоручений командний — не в «Агенті»");
  await page.locator(card).first().hover();                                // доручення агенту з інтерфейсу
  await page.locator(`#cmt-panel [data-act="cmtassign"][data-val="${id}"]`).first().click();
  await waitSrcs(page, { team: 1 });
  assert.equal(await page.locator(card).count() >= 1, true, "після доручення картка лишилась у «Коментарях»");
  await page.click(PILL);
  await agentUp(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="team:${id}"]`).count(), 1, "і зʼявилась у «Агенті»");
  await act(page.locator(`#agent-panel .ag-it[data-key="team:${id}"]`).first(), "[data-takeback]");
  await waitSrcs(page, { team: 0 });
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="team:${id}"]`).count(), 0, "«Забрати» прибрало з «Агента»");
  const t0 = Date.now();
  for (;;) {
    const r = readTeamComments(page).find((x) => x.id === id);
    if (r && !("assignee" in (r.meta ?? {}))) break;
    if (Date.now() - t0 > 8000) assert.fail(`meta.assignee не знято: ${JSON.stringify(readTeamComments(page).find((x) => x.id === id)?.meta)}`);
    await page.waitForTimeout(100);
  }
  await toggleTeamComments(page);
  await cmtUp(page);
  await page.waitForSelector(card);
  assert.equal(await page.locator(card).count() >= 1, true, "у «Коментарях» коментар на місці");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("D: пакет тюнера `ready` (editCount > 0) → картка tuner в «Агенті» разом з піном агента; число на пігулці = панель", async () => {
  await clean();
  const pkg = { kind: "design-canvas.tuner.recommendations", version: 1, status: "ready", page: null, note: "Відступи", editCount: 2, instructions: [],
    elements: [{ page: "it1/holovna", selector: "body > main > h1", label: "h1", trail: ["body", "main", "h1"], text: "Заголовок",
      edits: [{ prop: "padding-top", from: "16px", to: "30px", rule: "h1", raw: "16px", token: null, tokenValue: null, verdict: "hardcode", hint: [] },
        { prop: "margin-top", from: "0px", to: "8px", rule: "h1", raw: "0px", token: null, tokenValue: null, verdict: "hardcode", hint: [] }] }] };
  assert.equal((await post("/api/tuner", pkg)).ok, true);
  const page = await openFlow(FLOW);
  await settleFlow(page);
  await createPinInFlow(page, "a", SUBSCRIBE, "Пін і тюнер", { aud: "local" });
  await waitSrcs(page, { tuner: 1, pin: 1 });
  await openAgent(page);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="tuner"]').count(), 1, "картка тюнера в «Агенті»");
  const s = await page.evaluate(() => window.__dcAgentSources());
  assert.equal(await page.locator("#agent-panel .ag-it").count(), s.flow + s.pin + s.team + s.tuner);
  await post("/api/tuner", { action: "clear" });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6: мова: весь потік у EN (прохід, меню, тост, форма піна, PDF-шапка) без жодної кирилиці в інтерфейсі", async () => {
  await clean();
  const env = await openFlowWithTeam(FLOW_EN);
  await env.evaluate(() => { localStorage.setItem("dc-lang", "en"); });
  await reflow(env);
  const page = env;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  const text = (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => [e.textContent, ...[e, ...e.querySelectorAll("*")].flatMap((x) => ["placeholder", "aria-label", "title"].map((a) => x.getAttribute?.(a) ?? ""))].join(" ")).join(" | "));
  /* Назви сторінок фікстури («Головна», «Пошук») — ВМІСТ задачі з її `pages.json`, а не підписи інтерфейсу: їх не рахуємо; усе решта мусить бути без кирилиці. */
  const noCyr = (what, s) => { const ui = s.replace(/Головна|Пошук/g, ""); assert.ok(ui.trim() !== "" && !CYR.test(ui), `${what}: кирилиця чи порожньо: ${JSON.stringify(s)}`); };
  await startWalk(page);
  await page.keyboard.press("ArrowRight");
  noCyr("панелька проходу", await text(".fv-walk"));
  assert.match(await text(".fv-walk"), /Step \d+ of \d+/);
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  noCyr("меню експорту", await text("#bar .dd--export"));
  await page.locator(ITEM("md")).click();
  await page.waitForFunction(() => /Copied/.test(document.getElementById("cv-toast")?.textContent ?? ""));
  noCyr("тост", await text("#cv-toast"));
  await stubPrint(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdf1")).click();
  await page.waitForSelector("#fx-print .fx-page");
  noCyr("PDF-шапка", await text("#fx-print .fx-h"));
  noCyr("PDF-підвал", await text("#fx-print .fx-f"));
  await afterprint(page);
  await page.waitForFunction(() => !document.getElementById("fx-print"));
  await armTool(page, "C");                                                // приціл → форма піна (адресат «Agent» за замовчуванням; чипи Agent / Comments)
  await page.waitForTimeout(450);
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, "a", SUBSCRIBE));
  await page.waitForSelector("[data-comment-layer] .compose textarea");
  /* `.csel` — опис ЦІЛІ (текст кнопки зі сторінки макета, тобто вміст), а не підпис інтерфейсу форми: решта форми мусить бути англійською. */
  noCyr("форма піна", await page.locator("[data-comment-layer] .compose").evaluateAll((els) => els.map((e) => {
    const c = e.cloneNode(true); c.querySelectorAll(".csel").forEach((x) => x.remove());
    return [c.textContent, ...[...c.querySelectorAll("*")].flatMap((x) => ["placeholder", "aria-label", "title"].map((a) => x.getAttribute(a) ?? ""))].join(" ");
  }).join(" | ")));
  await page.locator("[data-comment-layer] .compose textarea").fill("Make it bigger");
  await page.keyboard.press("Enter");
  await waitComment(page, /Make it bigger/);
  noCyr("панель коментарів", await text("#cmt-panel"));
  noCyr("острівець", await text("#isl-tools"));
  await page.evaluate(() => { localStorage.removeItem("dc-lang"); });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7+8: без мережі й на `ch=local` без модулів: усе поза localhost обрізано й записано; пін, прохід, усі три експорти працюють; CDN не просять, html2canvas не вантажиться", async () => {
  await clean();
  const page = await openFlowSolo(FLOW);
  const seen = [], blocked = [];
  await page.route("**", (route) => {
    const u = route.request().url(), x = new URL(u);
    seen.push(u);
    if (["127.0.0.1", "localhost"].includes(x.hostname)) return route.fallback();
    blocked.push(u);
    return route.abort("blockedbyclient");
  });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await reflow(page);                                                      // запити від самого початку життя сторінки
  await createPinInFlow(page, "a", SUBSCRIBE, "Без мережі", { aud: "local" });
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await startWalk(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("md")).click();
  await page.waitForFunction(() => /Скопійовано/.test(document.getElementById("cv-toast")?.textContent ?? ""));
  const png = await exportPng(page);
  assert.ok(png.w > 100 && png.h > 100, "PNG без мережі побудовано");
  await stubPrint(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdf1")).click();
  await page.waitForSelector("#fx-print .fx-page");
  await afterprint(page);
  assert.deepEqual(blocked, [], `запити поза localhost: ${JSON.stringify(blocked)}`);
  assert.ok(seen.length > 5, "запити таки писались (інакше охоронець порожній)");
  assert.equal(seen.filter((u) => /html2canvas|jsdelivr|unpkg|cdnjs|googleapis|gstatic/i.test(u)).length, 0);
  assert.equal(await page.evaluate(() => typeof window.html2canvas), "undefined", "html2canvas не завантажено");
  assert.equal(await page.evaluate(() => [...document.scripts].filter((s) => s.src && new URL(s.src).origin !== location.origin).length), 0, "жодного стороннього <script>");
  assert.equal(readLocalComments(page).filter((c) => /Без мережі/.test(c.text)).length, 1, "пін створено й записано");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: довгий і великий флоу: 14 екранів на 375 — не більш як 6 аркушів чи схема з причиною; 60 вузлів — один аркуш зі схемою й приміткою; побудова друку ≤ 10 с", async () => {
  const pages = Array.from({ length: 60 }, (_, i) => `p${i + 1}`);
  await setupFlowFixture({ portBase: 59600, pages });
  const mk = (n, cols) => ({ version: 3, flows: [{ id: "f", title: `Many ${n}`, nodes: pages.slice(0, n).map((p, i) => NODE(`n${i + 1}`, { page: p, pos: { col: i % cols, row: Math.floor(i / cols) } })),
    edges: pages.slice(1, n).map((_, i) => ({ from: `n${i + 1}`, to: `n${i + 2}` })), path: pages.slice(0, n).map((_, i) => `n${i + 1}`) }] });
  const build = async (page) => {
    await stubPrint(page);
    await page.keyboard.press("Shift+Meta+KeyE");
    const t0 = Date.now();
    await page.locator(ITEM("pdf1")).click();
    await page.waitForSelector("#fx-print .fx-page", { timeout: 30000 });
    const ms = Date.now() - t0;
    const info = await page.evaluate(() => ({ n: document.querySelectorAll("#fx-print .fx-page").length, foot: [...document.querySelectorAll("#fx-print .fx-f")].map((e) => e.textContent) }));
    await afterprint(page);
    return { ...info, ms };
  };
  const note = (page, why) => page.evaluate((w) => window.__dcT("fexSchemaNote", w), why);
  const open = async (flow, w) => {
    const page = await openFlow(flow);
    if (w) { await page.evaluate((v) => { localStorage.setItem("dc-canvas-viewport", String(v)); }, w); await reflow(page, { shots: false }); }
    await settleFlow(page);
    return page;
  };
  const p14 = await open(mk(14, 7), 375);
  const r14 = await build(p14);
  const notes = [await note(p14, "too-many-tiles"), await note(p14, "memory")];
  console.log(`flow-2c-e2e 14 екранів на 375: ${r14.n} арк., ${r14.ms} мс`);
  assert.ok(r14.n >= 1 && r14.n <= 6, `14 екранів на 375: ${r14.n} аркушів`);
  if (r14.n === 1) assert.ok(r14.foot.some((f) => notes.some((x) => f.includes(x))), `схема без причини: ${JSON.stringify(r14.foot)}`);
  assert.ok(r14.ms <= 10000, `побудова друку 14 екранів: ${r14.ms} мс`);
  await p14.evaluate(() => { localStorage.removeItem("dc-canvas-viewport"); });
  await p14.close();
  const p60 = await open(mk(60, 60));
  const r60 = await build(p60);
  console.log(`flow-2c-e2e 60 вузлів: ${r60.n} арк., ${r60.ms} мс, ${JSON.stringify(r60.foot)}`);
  assert.equal(r60.n, 1, `60 вузлів: рівно одна сторінка-схема, є ${r60.n}`);
  assert.ok(r60.foot[0].includes(await note(p60, "too-many-tiles")), `примітка схеми: ${JSON.stringify(r60.foot)}`);
  assert.ok(r60.ms <= 10000, `побудова друку 60 вузлів: ${r60.ms} мс`);
  assert.deepEqual(p60.__errors, []);
  await p60.close();
});
