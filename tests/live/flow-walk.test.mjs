/**
 * «▶ Пройти» в оболонці (flow-2c, Т-В11): кнопка в `#flow-head`, старт/крок/клавіші/зупинка, замок `walk`, виключність з C і G, синхронізація з перечитаним файлом.
 * Справжній сервер, Chromium (`_flow-fixture.mjs`). Чиста модель проходу — `flow-walk.js` (Т-В2), панелька — `flow-walk-view.js` (Т-В8): тут лише проводка.
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В11):
 *   1 кнопка, старт, → ← Esc, замок знято на виході — `paintFlowHead`, `walkStart`, `walkStop`, капчер-слухач клавіш.
 *   2 камера на кожному кроці, чип гілки й «Назад» — `walkGo` (`focus`), `walkMove`.
 *   3 файл переписано: вузол кроку зник → зупинка й тост; цілий — той самий крок — `walkSync` → `walkRebase`.
 *   4 шлях < 3 — кнопки нема; C і G під час проходу його зупиняють; старт вимикає C і G — `setCommentsOpen`/`toggleAim` → `walkStop`, `walkStart` → `aimOff` (0.42: C/G — одноразовий приціл, не панелі).
 *   5 клавіші проходу не тікають: `N` не вибирає вузол додатково, `⇧N` — назад, у полі вводу не ловляться — `stopImmediatePropagation`, `flowKeysEnabled`.
 *   6 зупинки: інший флоу, інший режим, інша задача, «Макет» і «Відкрити підфлоу» з панельки — `openFlow`, `applyMode`, `resetPerTaskState`, `onOpenPage`/`onOpenSub`.
 *   7 `onArmed(false)` шару «Флоу» знімає лише замок `comment` — замок `walk` лишається.
 *   8 палітра ⌘K «Пройти флоу» і довідка `?` — `paletteState().walkable`, `BAR_ACTIONS.walk`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { openTeamComments } from "./_comments-entry.mjs";
import {
  flowLayerReady, openFlow, openFlowSolo, openFlowTwoTasks, openFlowWithTeam, putFlow, readJson, settleFlow, setupFlowFixture, teardownFlowFixture, withTitle, withoutNode,
} from "./_flow-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

const NODE = (id, o = {}) => ({ id, ...o });
/** `s → a → d → (Так: t | Ні: h) → e`; шлях `s a d h e`; `t` — бічна гілка. Сторінок у фікстурі дві (`holovna`, `poshuk`), а екран у флоу не повторюється — тож `h` — підфлоу `g`. */
const FLOW_DECISION = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }), NODE("d", { kind: "decision", label: "Є запит?", pos: { col: 2, row: 0 } }),
  NODE("t", { page: "poshuk", pos: { col: 3, row: 0 } }), NODE("h", { kind: "sub", flow: "g", pos: { col: 3, row: 1 } }), NODE("e", { kind: "end", pos: { col: 4, row: 1 } })],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "t", kind: "branch", label: "Так" }, { from: "d", to: "h", kind: "branch", label: "Ні" }, { from: "h", to: "e" }],
  path: ["s", "a", "d", "h", "e"] },
  { id: "g", title: "Підфлоу", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };
/** Два флоу: `f` (із підфлоу `x` → `g`) і `g`. */
const FLOW_SUB = { version: 3, flows: [
  { id: "f", title: "Головний", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }), NODE("x", { kind: "sub", flow: "g", pos: { col: 2, row: 0 } }), NODE("e", { kind: "end", pos: { col: 3, row: 0 } })],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "x" }, { from: "x", to: "e" }], path: ["s", "a", "x", "e"] },
  { id: "g", title: "Вкладений", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };
/** Два незалежні флоу з проходом: `f` (шлях `s a e`) і `g` (шлях `s b e`) — перемикання через ліву панель. */
const FLOW_TWO = { version: 3, flows: [
  { id: "f", title: "Перший", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] },
  { id: "g", title: "Другий", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const BTN = "#flow-head #walkbtn";
const WALK = ".fv-walk";
const LOCK_WALK = "#flow-root .fv-lock-walk";
const aim = (page) => page.evaluate(() => window.__dcCmtAim());   // 0.42: приціл коментування (раніше `__dcPinAud`)
const COUNTER = '#hud [data-island="agent"][data-act="agent"]';   // 0.42: панель «Агент» — окрема кнопка-лічильник поруч із пігулкою
const sel = (page) => page.evaluate(() => window.__dcFvSelection());
const bar = (page) => page.locator(WALK).textContent();
const walkGone = (page) => page.waitForFunction(() => !document.querySelector(".fv-walk") && !document.querySelector("#flow-root .fv-lock-walk"));
/** Файл перечитано: оболонка бере `flow.json` з диска на `render()` (зміна ітерації, задачі, режиму…) — гачок кличе той самий `render()`, не змінюючи режиму. */
const reread = (page) => page.evaluate(() => window.__dcRerender());
/** Вузол, центр якого не прикрито чужим шаром (ліва панель лежить поверх полотна). */
const freeNode = (page) => page.evaluate(() => {
  for (const n of document.querySelectorAll("#flow-root .fv-node")) {
    const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 40));
    if (e && n.contains(e)) return n.dataset.node;
  }
  return null;
});
const start = async (page) => { await page.locator(BTN).click(); await page.waitForSelector(`${WALK}:not([hidden])`); };

test.before(async () => { await setupFlowFixture({ portBase: 57700, spaces: true }); });
test.after(async () => { await teardownFlowFixture(); });

test("кнопка лише при шляху ≥ 3; старт показує панельку «Крок 1 з 5»; → і ← ходять шляхом, чипи гілок на розвилці; Esc виходить і знімає замок", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  assert.match(await bar(page), /1.*5/);
  assert.equal(await page.locator(LOCK_WALK).count(), 1, "замок `walk` стоїть");
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");        // → рішення d
  assert.equal(await page.locator(`${WALK} [data-pick]`).count(), 2, "чипи гілок на розвилці");
  assert.match(await bar(page), /3.*5/);
  await page.keyboard.press("ArrowRight");                                                 // основна гілка → h
  assert.match(await bar(page), /4.*5/);
  assert.ok(await page.locator("#flow-root .fv-node.dim").count() > 0, "вузли поза шляхом приглушено");
  await page.keyboard.press("ArrowLeft");
  assert.match(await bar(page), /3.*5/, "← повертає на рішення");
  await settleFlow(page);
  const free = await freeNode(page);                                                       // вузол, не прикритий лівою панеллю
  await page.locator(`.fv-node[data-node="${free}"]`).hover();
  assert.equal(await page.locator(".fv-port").count(), 0, "під замком проходу портів нема");
  await page.keyboard.press("Escape");
  await walkGone(page);
  assert.equal(await page.locator("#flow-root .fv-node.dim").count(), 0);
  await settleFlow(page);
  await page.mouse.move(5, 5);
  await page.locator(`.fv-node[data-node="${free}"]`).hover();
  assert.ok(await page.locator(".fv-port").count() >= 3, "порти вернулись: замок знято");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("під замком проходу: ручок вибору й портів нема, інструменти створення (V S D A) вимкнені; після виходу все вертається (Т-В22)", async () => {
  const page = await openFlow(FLOW_DECISION);
  await settleFlow(page);
  const free = await freeNode(page);
  await page.locator(`.fv-node[data-node="${free}"]`).click();
  const handles = () => page.evaluate(() => [...document.querySelectorAll("#flow-root .fv-handle")].filter((h) => getComputedStyle(h).display !== "none").length);
  const tools = () => page.evaluate(() => [...document.querySelectorAll('#hud [data-act="fxtool"]')].map((b) => b.getAttribute("aria-disabled") === "true"));
  await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-handle").length > 0, null, { timeout: 4000 });
  assert.equal(await handles(), 4, "до проходу вибраний вузол має чотири ручки");
  const before = await tools();
  assert.equal(before.length, 5, "V H S D A є на острівці");
  assert.equal(before.slice(0, 5).every((d) => d === false), true, "до проходу інструменти створення живі");
  await start(page);
  await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-handle").length > 0, null, { timeout: 4000 });   // ручки в DOM лишаються (вибір не знято)…
  assert.equal(await handles(), 0, "під замком проходу видно ручки вибору");
  assert.equal(await page.locator(".fv-port").count(), 0, "під замком проходу портів нема");
  assert.deepEqual(await tools(), [true, true, true, true, true], "під замком проходу інструменти створення мусять бути вимкнені");
  /* `aria-disabled` лишає кнопку клікабельною (підказка видна), тож відмову дає сам застосунок: клік і клавіша не міняють інструмент. */
  const pressed = () => page.evaluate(() => [...document.querySelectorAll('#hud [data-act="fxtool"][aria-pressed="true"]')].map((b) => b.dataset.val));
  assert.deepEqual(await pressed(), ["select"], "до спроби активний «Вказівник»");
  /* Відмову видно не лише в кінці: застосунок міг би на мить взяти інструмент і одразу повернути «Вказівник» — слід лишається в старих значеннях класу сцени. */
  await page.evaluate(() => {
    window.__toolTrace = [];
    const mo = new MutationObserver((rs) => { for (const r of rs) window.__toolTrace.push(r.oldValue ?? ""); });
    mo.observe(document.querySelector(".fv-stage"), { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  });
  await page.locator('#hud [data-act="fxtool"][data-val="screen"]').click({ force: true });   // для Playwright `aria-disabled` — «не активна»; клік шлемо примусово, як це зробив би вказівник
  assert.deepEqual(await pressed(), ["select"], "клік по заблокованому «Екрану» не міняє інструмент");
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("d");
  assert.deepEqual(await pressed(), ["select"], "клавіша D під замком не міняє інструмент");
  assert.deepEqual(await page.evaluate(() => window.__toolTrace.filter((v) => /fv-tool-/.test(v))), [], "інструмент не брався навіть на мить");
  await page.keyboard.press("Escape");
  await walkGone(page);
  assert.equal(await handles(), 4, "після виходу ручки повернулись");
  assert.deepEqual((await tools()).slice(0, 5), [false, false, false, false, false], "після виходу інструменти створення живі");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("камера: кожен крок вміщає вузол у видиму частину полотна; чип «Так» → Назад повертає на рішення", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  const inView = (id) => page.evaluate((id) => {
    const h = document.querySelector("#flow-root .fv-host").getBoundingClientRect();
    const r = document.querySelector(`#flow-root .fv-node[data-node="${id}"]`).getBoundingClientRect();
    return r.left >= h.left - 1 && r.right <= h.right + 1 && r.top >= h.top - 1 && r.bottom <= h.bottom + 1;
  }, id);
  for (const id of ["s", "a", "d"]) {
    assert.equal(await inView(id), true, `вузол ${id} поза кадром`);
    if (id !== "d") { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(450); }
  }
  await page.locator(`${WALK} [data-pick="t"]`).click();
  assert.match(await bar(page), /Так/);
  await page.keyboard.press("ArrowLeft");
  assert.match(await bar(page), /3.*5/, "Назад з бічної гілки повертає на рішення");
  await page.close();
});

test("файл переписано під час проходу: вузол кроку зник — прохід зупинено з тостом; вузол цілий — прохід триває на тому ж кроці", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");                 // на «d»
  await putFlow(page, withTitle(FLOW_DECISION, "Інша назва"));                                      // файл цілий, вузол є
  await reread(page);
  await page.waitForFunction(() => /Інша назва/.test(document.getElementById("flow-head")?.textContent ?? ""), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  assert.match(await bar(page), /3.*5/, "перечитування не зсунуло крок");
  assert.equal(await page.locator(LOCK_WALK).count(), 1, "замок лишився");
  await putFlow(page, withoutNode(FLOW_DECISION, "d"));                                             // вузол зник
  await reread(page);
  await page.waitForSelector("#cv-toast.show");
  assert.equal(await page.locator("#cv-toast").textContent(), await page.evaluate(() => window.__dcT("fwkLost")));
  await walkGone(page);
  assert.equal(await page.locator("#flow-root .fv-node.dim").count(), 0, "приглушення знято");
  await page.close();
});

test("шлях менше 3 вузлів — кнопки нема; C під час проходу зупиняє його й озброює приціл; «Пройти» під прицілом і відкритими «Коментарями» знімає приціл і закриває панель", async () => {
  const short = await openFlow({ version: 3, flows: [{ id: "f", title: "Коротко", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } }], edges: [{ from: "s", to: "a" }], path: ["s", "a"] }] });
  assert.equal(await short.locator(BTN).count(), 0);
  await short.close();
  const page = await openFlowWithTeam(FLOW_DECISION);                                               // LT-1: «Коментарі» є лише в просторі з командним каналом (DВ4)
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aim(page), true, "C озброєно приціл після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "C панелі не відкриває");
  await openTeamComments(page);                                                                     // 5a: список команди — пункт меню групи, для читання: приціл він знімає
  assert.equal(await aim(page), false, "пункт «Коментарі команди» приціл знімає (список для читання)");
  await page.keyboard.press("c");                                                                   // приціл знову озброєно — панель лишається відкритою
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), false, "C панель не закриває");
  await page.locator(BTN).click();                                                                  // старт під прицілом і з відкритою панеллю
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aim(page), false, "прохід зняв приціл");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "панель «Коментарі» закрито стартом проходу (DВ5)");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0);
  assert.equal(await page.locator(LOCK_WALK).count(), 1);
  await page.close();
});

test("G: під час проходу G зупиняє його й озброює приціл; старт під прицілом знімає приціл, а панель «Агент» лишається", async () => {
  const page = await openFlow(FLOW_DECISION);
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("g");
  await walkGone(page);
  assert.equal(await aim(page), true, "G озброєно приціл після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "G панелі «Агент» не відкриває (0.42)");
  await page.locator(COUNTER).click();                                                              // «Агент» — лічильником; приціл не чіпає
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await aim(page), true);
  await page.locator(BTN).click();                                                                  // старт під прицілом
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aim(page), false, "прохід зняв приціл");
  assert.equal(await page.evaluate(() => !document.getElementById("agent-panel").hidden), true, "панель «Агент» лишилась відкритою");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0);
  assert.equal(await page.locator(LOCK_WALK).count(), 1);
  await page.close();
});

test("простір без команди: C — той самий приціл, що G, — і зупиняє прохід так само", async () => {
  const page = await openFlowSolo(FLOW_DECISION);
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aim(page), true);
  await page.close();
});

test("клавіші проходу не тікають: N веде лише прохід (вузол не вибирається вдруге), ⇧N — назад; у полі вводу клавіші не ловляться; після виходу Esc працює як раніше", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  assert.deepEqual(await sel(page), { type: "node", id: "s" });
  await page.keyboard.press("n");
  assert.match(await bar(page), /2.*5/);
  assert.deepEqual(await sel(page), { type: "node", id: "a" }, "N не вибрав ще й наступний вузол");
  await page.keyboard.press("Shift+N");
  assert.match(await bar(page), /1.*5/);
  assert.deepEqual(await sel(page), { type: "node", id: "s" });
  await page.keyboard.press("n");
  /* поле вводу: клавіші проходу в ньому не належать проходу */
  await page.evaluate(() => { const ta = document.createElement("textarea"); ta.id = "walk-probe"; document.body.append(ta); ta.focus(); });
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("n"); await page.keyboard.press("Escape");
  assert.match(await bar(page), /2.*5/, "клавіші в textarea не зрушили прохід");
  assert.equal(await page.locator(WALK).count(), 1, "Esc у textarea не вийшов із проходу");
  await page.evaluate(() => document.getElementById("walk-probe").remove());
  await page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press("Escape");
  await walkGone(page);
  /* драбинка Esc після виходу: вибір вузла знімається (клавіша полотна, не проходу) */
  assert.deepEqual((await sel(page))?.id, "a");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__dcFvSelection() === null || window.__dcFvSelection() === undefined, null, { timeout: 4000 });
  await page.close();
});

test("зупинки: інший флоу, інший режим, «Макет» і «Відкрити підфлоу» з панельки — прохід знято", async () => {
  const page = await openFlow(FLOW_TWO);
  await start(page);
  await page.locator('[data-flow-row="g"]').click();                                                // інший флоу
  await walkGone(page);
  await page.waitForFunction(() => document.querySelector('[data-flow-row="g"]')?.classList.contains("sel"));
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#cv-toast.show").count(), 0, "зміна флоу — не «вузол зник»: тосту `fwkLost` нема (прохід зупинив `openFlow`, а не синхронізація)");
  await start(page);
  await page.click(MODE("overview"));                                                               // інший режим
  await walkGone(page);
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.equal(await page.locator(WALK).count(), 0, "прохід не воскрес після повернення");
  await page.close();
  const sub = await openFlow(FLOW_SUB);
  await start(sub);
  await sub.keyboard.press("ArrowRight");                                                           // на «a» — екран зі сторінкою
  await sub.locator(`${WALK} [data-act="page"]`).click();
  await walkGone(sub);
  await sub.waitForSelector("#frame:not([hidden])");
  assert.equal(await sub.evaluate(() => document.querySelector('#bar [data-act="mode"][data-val="layout"]').getAttribute("aria-pressed") ?? "true"), "true", "«Макет» відкрито");
  await sub.click(MODE("flow"));
  await sub.waitForSelector("#flow-root .fv-node");
  await start(sub);
  await sub.keyboard.press("ArrowRight"); await sub.keyboard.press("ArrowRight");                  // на підфлоу «x»
  await sub.locator(`${WALK} [data-act="sub"]`).click();
  await walkGone(sub);
  await sub.waitForFunction(() => document.querySelector('[data-flow-row="g"]')?.classList.contains("sel"), null, { timeout: 8000 });
  assert.equal(await sub.locator("#cv-toast.show").count(), 0, "підфлоу: тосту `fwkLost` нема");
  await sub.close();
});

test("зміна задачі зупиняє прохід", async () => {
  const page = await openFlowTwoTasks(FLOW_DECISION, FLOW_DECISION);
  await start(page);
  await page.click('#tabs [data-act="home"]');
  await page.locator('#th-grid .th-card[data-id="tb"]').click();
  await page.waitForFunction(() => /t=tb/.test(location.hash), null, { timeout: 10000 });
  await walkGone(page);
  await page.close();
});

test("`onArmed(false)` шару «Флоу» знімає лише СВІЙ замок: під час проходу замок `walk` лишається", async () => {
  const page = await openFlow(FLOW_DECISION);
  await page.waitForFunction(() => !!window.__dcFlcLayer?.(), null, { timeout: 15000 });
  await start(page);
  assert.equal(await page.evaluate(() => { window.__dcFlcLayer().setCommentMode(false); return window.__dcFvLock(); }), "walk", "шар «Флоу» сказав `armed(false)`, а замок проходу зник");
  assert.equal(await page.locator(LOCK_WALK).count(), 1);
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.close();
});

test("⌘K: «Пройти флоу» є у «Флоу» й веде в прохід; довідка `?` має рядки проходу", async () => {
  const page = await openFlow(FLOW_DECISION);
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible", timeout: 3000 });
  await page.fill("#palq", "Пройти");
  await page.waitForFunction(() => document.querySelectorAll(".pal-it").length === 1);
  await page.keyboard.press("Enter");
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.match(await bar(page), /1.*5/);
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.keyboard.press("?");
  await page.waitForSelector(".keysheet");
  const rows = await page.$$eval(".keysheet dt", (els) => els.map((e) => e.textContent));
  for (const key of ["keyWalkNext", "keyWalkPrev", "keyWalkExit"]) assert.ok(rows.includes(await page.evaluate((k) => window.__dcT(k), key)), `у довідці нема ${key}`);
  await page.keyboard.press("Escape");
  await page.close();
});

test("⌘Z / ⇧⌘Z під проходом не діють (замок walk), після виходу ⌘Z знову скасовує правку (В15-1)", async () => {
  const page = await openFlow(FLOW_TWO);
  const title = () => readJson("it1", "flow.json").flows.find((f) => f.id === "f").title;
  const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail("не дочекались"); };
  await page.evaluate(() => window.__dcFvIntent({ op: "rename-flow", flow: "f", title: "Нова" }));
  await until(() => title() === "Нова");
  await start(page);
  await page.keyboard.press("Meta+z");
  await page.waitForTimeout(700);
  assert.equal(title(), "Нова", "⌘Z під проходом не скасовує правку");
  await page.keyboard.press("Shift+Meta+z");
  await page.waitForTimeout(500);
  assert.equal(title(), "Нова", "⇧⌘Z під проходом теж нічого не робить");
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.keyboard.press("Meta+z");
  await until(() => title() === "Перший");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("екран помилки переліку сторінок зупиняє прохід: ні панельки, ні замка walk (В15-6)", async () => {
  const page = await openFlow(FLOW_TWO);
  await start(page);
  assert.equal(await page.evaluate(() => window.__dcFvLock()), "walk");
  await page.route("**/api/iteration-pages*", (r) => r.abort());
  await reread(page);
  await page.waitForSelector("#flow-root .fv-err");
  await page.waitForFunction(() => !document.querySelector(".fv-walk:not([hidden])") && window.__dcFvLock() !== "walk", null, { timeout: 4000 });
  assert.equal(await page.locator(".fv-walk:not([hidden])").count(), 0);
  assert.notEqual(await page.evaluate(() => window.__dcFvLock()), "walk");
  await page.close();
});

/* ── П Т-В15-fix2 ── */
test("збій створення панельки проходу не лишає замка: `__dcFvLock` null, інструменти острівця живі, `.fv-walk` нема, другий «Пройти» працює (fix2-2)", async () => {
  const page = await openFlow(FLOW_DECISION);
  await settleFlow(page);
  await page.evaluate(() => { window.__dcWalkBarFail = true; });                          // лише для живих тестів: один збій `createWalkBar`
  await page.locator(BTN).click();
  await page.waitForFunction(() => window.__dcWalkBarFail === false);                      // збій спрацював
  assert.equal(await page.evaluate(() => window.__dcFvLock()), null, "замок `walk` лишився після збою");
  assert.equal(await page.locator(WALK).count(), 0, "напівзібрана панелька лишилась");
  const tools = await page.evaluate(() => [...document.querySelectorAll('#hud [data-act="fxtool"]')].map((b) => b.getAttribute("aria-disabled") === "true"));
  assert.equal(tools.length, 5);
  assert.ok(tools.every((d) => d === false), "інструменти створення острівця лишились вимкнені");
  await start(page);
  assert.equal(await page.evaluate(() => window.__dcFvLock()), "walk", "другий «Пройти» не став");
  await page.keyboard.press("Escape");
  await walkGone(page);
  await page.close();
});

test("Esc під проходом закриває відкриту легенду «Показати», а не прохід; другий Esc завершує прохід (fix2-3)", async () => {
  const page = await openFlow(FLOW_DECISION);
  await settleFlow(page);
  await start(page);
  await page.evaluate(() => document.querySelector("#flow-root .fv-show-btn").click());
  await page.waitForSelector("#flow-root .fv-legend.open");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-legend.open"));
  assert.equal(await page.locator(WALK).count(), 1, "перший Esc закрив легенду, прохід триває");
  assert.equal(await page.evaluate(() => window.__dcFvLock()), "walk");
  await page.keyboard.press("Escape");
  await walkGone(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("прохід гасне на екрані «Задачі»: повернувшись у ту саму задачу, ні панельки, ні замка walk (fix2-6)", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  await page.click('#tabs [data-act="home"]');
  await page.waitForSelector("#tasks-home", { state: "visible" });
  await page.locator('#th-grid .th-card[data-id="fixture"]').click();
  await page.waitForSelector("#flow-root .fv-node");
  await walkGone(page);
  assert.notEqual(await page.evaluate(() => window.__dcFvLock()), "walk");
  await page.close();
});
