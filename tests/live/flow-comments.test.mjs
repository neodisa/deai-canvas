/**
 * Коментатор у «Флоу» (flow-2c, Т-В10b): другий екземпляр comment-layer (`flc`) на полотні «Флоу» — життєвий цикл, клавіша C / кнопка острівця, замок полотна `comment`.
 * Справжній сервер, Chromium, знімки з геометрією (`_flow-fixture.mjs`). «Показати» між флоу, `composeAt` і дія вузла «Коментар» — Т-В10c; адресат за інструментом (C = G без
 * командного каналу, `#agent-panel`) — Т-В21 (DВ4), тут лише `todo`.
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В10b):
 *   1 створення (via:flow, пін на елементі) — `via`/`bodySel`/`head`/`imgOf` у `ensureFlc`, `host.enterSends`.
 *   2 замок = режим — `onArmed` → `setLock('comment')`; `cmtLayer()` для `flow` → `flc.layer` (інакше C озброює шар «Огляду»).
 *   3 цикл «Макет» ↔ «Огляд» ↔ «Флоу» при відкритій панелі — `flc?.leave()` поза «Флоу», I3 (`setCommentMode(true)` при поверненні), `cmtViewSwitch` гілка `flow`.
 *   4 лінивий шар — `ensureFlc()` лише з `applyMode`; один інстанс на повернення (`ensure` за ключем).
 *   5 дії панелі йдуть у `flc.layer` — `cmtres` у «Флоу» закриває коментар (шар «Огляду» його не знає).
 *   6 перемірювання — `flc.remeasure()` у `paintComments` і `ResizeObserver`: пін під панеллю, що зʼїхала на полотно, ховається.
 *   7 командний канал — пін «Команді» лягає в `memo`, не на диск; `data-aud=project`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  armTool, clickAt, createPinInFlow, elementPoint, openFlow, openFlowWithTeam, pinCenter, readComments, readLocalComments, readTeamComments, resetComments,
  setupFlowFixture, settleFlow, teardownFlowFixture, waitComment, zoomTo,
} from "./_flow-fixture.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const LOCK = "#flow-root .fv-lock-comment";
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const panelOpen = (page) => page.waitForSelector("#cmt-panel:not([hidden])");
const panelShut = (page) => page.waitForFunction(() => document.getElementById("cmt-panel").hidden);

test.before(async () => { await setupFlowFixture({ portBase: 57100 }); });
test.after(async () => { await teardownFlowFixture(); });

test("1: C у «Флоу» → клік по кнопці на кадрі → Enter: звичайний коментар з via:flow, пін стоїть на елементі", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  await armTool(page, "C");
  await panelOpen(page);
  await page.locator('[data-layer-ref="a"]').first().click();      // політ до кадру (шар «a»)
  await settleFlow(page);
  const at = await elementPoint(page, "a", SUBSCRIBE);
  await clickAt(page, at);
  await page.locator("[data-comment-layer] .compose textarea").fill("Кнопка надто маленька");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /надто маленька/);
  assert.deepEqual([c.meta.via, c.meta.version, c.fp.tag, c.status], ["flow", "1/holovna", "button", "open"]);
  assert.ok(c.meta.anchor.fx > 0 && c.meta.anchor.fx < 1 && c.meta.anchor.fy > 0 && c.meta.anchor.fy < 1, JSON.stringify(c.meta.anchor));
  const pin = await pinCenter(page);
  assert.ok(Math.abs(pin.x - at.x) <= 4 && Math.abs(pin.y - at.y) <= 4, `пін не там, де клікнули: ${JSON.stringify([pin, at])}`);
  assert.equal(await page.locator("#cmt-panel .cmt-card").count(), 1, "картка в панелі оболонки (знімок flc.layer)");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: замок полотна = режим коментування: C/кнопка острівця озброюють і знімають, Esc знімає й закриває панель", async () => {
  const page = await openFlow(FLOW);
  const btn = page.locator('#isl-tools [data-act="comments"]');
  assert.equal(await page.locator(LOCK).count(), 0, "до C замка нема");
  assert.equal(await btn.isDisabled(), false, "кнопка острівця в «Флоу» жива");
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  await panelOpen(page);
  assert.equal(await btn.getAttribute("aria-pressed"), "true");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "озброєно шар «Флоу», а не «Огляду»");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await panelShut(page);
  await btn.click();                                                  // кнопка діє так само, як клавіша
  await page.waitForSelector(LOCK);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await panelShut(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: «Макет» → «Флоу» → «Огляд» → «Флоу» → «Макет» при відкритій панелі: озброєний лише шар поточної поверхні; панель не закривається", async () => {
  const page = await openFlow(FLOW, { mode: "none" });
  const armed = () => page.evaluate(() => ({
    flow: !!document.querySelector("#flow-root .fv-lock-comment"),
    overview: document.getElementById("canvas").classList.contains("cv-commenting"),
    frame: !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode,
    panel: !document.getElementById("cmt-panel").hidden,
  }));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited);
  await page.keyboard.press("c");
  await panelOpen(page);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»");
  await page.click(MODE("flow"));
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "«Флоу»: панель лишилась, озброєно flc");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  assert.deepEqual(await armed(), { flow: false, overview: true, frame: false, panel: true }, "«Огляд»: flc вимкнено");
  await page.click(MODE("flow"));
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "повернення у «Флоу» (I3): режим знову озброєно");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»: flc вимкнено, рамка озброєна");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: шар лінивий — без входу у «Флоу» його нема; перевхід не плодить інстанси й не ходить по конфігурацію вдруге", async () => {
  const page = await openFlow(FLOW, { mode: "none" });
  const cfg = [];
  page.on("request", (r) => { if (r.url().includes("/api/comment-config")) cfg.push(r.url()); });
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas [data-comment-layer]", { state: "attached", timeout: 15000 });
  assert.equal(await page.locator("#flow-root [data-comment-layer]").count(), 0, "до першого входу у «Флоу» шару нема");
  const before = cfg.length;
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 15000 });
  const first = cfg.length;
  assert.ok(first > before, "перший вхід у «Флоу» піднімає шар (читає конфігурацію)");
  for (const to of ["overview", "flow", "layout", "flow"]) { await page.click(MODE(to)); await page.waitForTimeout(400); }
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached" });
  assert.equal(await page.locator("#flow-root [data-comment-layer]").count(), 1, "рівно один інстанс на «Флоу»");
  assert.equal(await page.locator("#canvas [data-comment-layer]").count(), 1, "і один на «Огляді»");
  assert.equal(cfg.length, first, `повернення в «Флоу» перечитало конфігурацію: ${cfg.length - first} зайвих запитів`);
  await page.close();
});

test("5: дії панелі в «Флоу» діють на шар «Флоу»: «Вирішено» закриває коментар, створений тут", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Закрити з панелі");
  await page.waitForSelector(`#cmt-panel .cmt-card[data-cid="${id}"]`);
  await page.locator(`#cmt-panel .cmt-card[data-cid="${id}"] [data-act="cmtres"]`).first().click();
  const t0 = Date.now();
  while (readComments(page).find((c) => c.id === id)?.status !== "resolved") {
    if (Date.now() - t0 > 8000) throw new Error(`коментар не став resolved: ${JSON.stringify(readComments(page).find((c) => c.id === id))}`);
    await page.waitForTimeout(100);
  }
  await page.close();
});

test("6: панель коментарів стискає полотно — пін під нею ховається (перемірювання), на місці лишається пін на видимій частині", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW, { seed: [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }] });
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await zoomTo(page, 1);
  await settleFlow(page);
  const shown = () => page.evaluate(() => {
    const p = document.querySelector("#flow-root [data-comment-layer]")?.shadowRoot?.querySelector(".pin:not(.cluster):not(.off)");
    if (!p) return null;
    const b = p.getBoundingClientRect();
    return b.right < -1000 || b.left < -1000 ? null : { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  const p0 = await shown();
  assert.ok(p0, "засіяний пін видно на кадрі до відкриття панелі");
  /* підсуваємо кадр, щоб пін опинився під майбутньою панеллю: ширина вікна 1440, панель ~ третина — пін у правій частині */
  const rootBox = await page.locator("#flow-root").boundingBox();
  const target = rootBox.x + rootBox.width - 60;
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  for (let i = 0; i < 40; i++) {
    const cur = await shown();
    if (cur && Math.abs(cur.x - target) < 12) break;
    await page.mouse.wheel(((cur?.x ?? target) - target) / 2 || 40, 0);
    await page.waitForTimeout(40);
  }
  const edge = await shown();
  assert.ok(edge && Math.abs(edge.x - target) < 30, `пін не вдалось поставити біля правого краю: ${JSON.stringify([edge, target])}`);
  await page.keyboard.press("c");                                       // панель виїжджає: полотно стискається БЕЗ resize вікна
  await panelOpen(page);
  await page.waitForFunction(() => {
    const p = document.querySelector("#flow-root [data-comment-layer]")?.shadowRoot?.querySelector(".pin:not(.cluster):not(.off)");
    if (!p) return false;
    const b = p.getBoundingClientRect();
    return b.left < -1000 || b.right < -1000;
  }, null, { timeout: 5000 });
  await page.close();
});

test("7: той самий коментар у «Макеті»: створений у флоу — знайдений за відбитком на живій сторінці", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Перевірка Макета");
  await page.keyboard.press("c");                                       // панель закрито (знімає озброєння)
  await page.locator(MODE("layout")).click();
  await page.goto(`${page.url().split("#")[0]}#it=it1&p=holovna`);
  await page.waitForFunction((id) => { const L = document.querySelector("iframe")?.contentWindow?.CommentLayer; return !!(L && L._inited && L.snapshot().comments.some((c) => c.id === id)); }, id, { timeout: 20000 });
  assert.notEqual(await page.evaluate((id) => document.querySelector("iframe").contentWindow.CommentLayer.focus(id), id), false, "Макет не знайшов елемент піна");
  await page.close();
});

test("8: командний канал: C відкриває #cmt-panel, пін «Команді» лягає в memo без запису на диск, на полотні — data-aud=project", async () => {
  const page = await openFlowWithTeam(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Для команди", { aud: "project" });
  await panelOpen(page);
  assert.equal(await page.locator("#agent-panel:not([hidden])").count(), 0, "до Т-В21 C = панель «Коментарі», не «Агент»");
  assert.ok(readTeamComments(page).some((c) => c.id === id), "коментар не доїхав до командного сховища");
  assert.ok(!readLocalComments(page).some((c) => c.id === id), "командний коментар потрапив на диск задачі");
  assert.equal(await page.locator("#flow-root [data-comment-layer] .pin[data-aud='project']").count(), 1);
  assert.equal((readTeamComments(page).find((c) => c.id === id)).meta.via, "flow");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test.todo("без командного каналу клавіша C у «Флоу» діє як G: відкриває #agent-panel, пін _aud: 'local' — Т-В21 (DВ4)");
