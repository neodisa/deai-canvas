/**
 * Коментатор у «Флоу» (flow-2c, Т-В10b): другий екземпляр comment-layer (`flc`) на полотні «Флоу» — життєвий цикл, клавіша C / кнопка острівця, замок полотна `comment`.
 * 0.42 (коментар без режиму): C/G/пігулка «Агент» — приціл на ОДИН коментар (панелей не відкривають), «Коментарі» відкриває лише кнопка острівця, адресата обирають у полі форми.
 * Справжній сервер, Chromium, знімки з геометрією (`_flow-fixture.mjs`). «Показати» між флоу, `composeAt` і дія вузла «Коментар» — Т-В10c; адресат за інструментом (C = G без
 * командного каналу, `#agent-panel`) — Т-В21 (DВ4), тут лише `todo`.
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В10b):
 *   1 створення (via:flow, пін на елементі) — `via`/`bodySel`/`head`/`imgOf` у `ensureFlc`, `host.enterSends`.
 *   2 замок = приціл (0.42: одноразовий, без панелі) — `onArmed` → `setLock('comment')`; `cmtLayer()` для `flow` → `flc.layer` (інакше C озброює шар «Огляду»).
 *   3 цикл «Макет» ↔ «Огляд» ↔ «Флоу» при відкритій панелі — `flc?.leave()` поза «Флоу», I3 (`setCommentMode(true)` при поверненні), `cmtViewSwitch` гілка `flow`.
 *   4 лінивий шар — `ensureFlc()` лише з `applyMode`; один інстанс на повернення (`ensure` за ключем).
 *   5 дії панелі йдуть у `flc.layer` — `cmtres` у «Флоу» закриває коментар (шар «Огляду» його не знає).
 *   6 перемірювання — `flc.remeasure()` у `paintComments` і `ResizeObserver`: пін під панеллю, що зʼїхала на полотно, ховається.
 *   7 командний канал — пін «Коментарі» лягає в `memo`, не на диск; `data-aud=project`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  armTool, clickAt, closeCommentsPanel, createPinInFlow, flowLayerReady, openCommentsPanel, elementPoint, openFlow, openFlowSolo, openFlowTwoTasksTeam, openFlowWithTeam, pinPoint, readComments, readLocalComments, readTeamComments, resetComments, resetTeamComments,
  setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, zoomTo,
} from "./_flow-fixture.mjs";
import { teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryEnabled, teamCommentsEntryState } from "./_comments-entry.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const LOCK = "#flow-root .fv-lock-comment";
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const panelOpen = (page) => page.waitForSelector("#cmt-panel:not([hidden])");
const panelShut = (page) => page.waitForSelector("#cmt-panel", { state: "hidden" });

test.before(async () => { await setupFlowFixture({ portBase: 57100, spaces: true }); });
test.after(async () => { await teardownFlowFixture(); });

test("1: C у «Флоу» (приціл) → клік по кнопці на кадрі → Enter: звичайний коментар з via:flow, пін стоїть на елементі; приціл знято, панель не відкривалась", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  await armTool(page, "C");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: C панель «Коментарі» не відкриває");
  await page.locator('[data-layer-ref="a"]').first().click();      // політ до кадру (шар «a»)
  await settleFlow(page);
  const at = await elementPoint(page, "a", SUBSCRIBE);
  await clickAt(page, at);
  await page.locator("[data-comment-layer] .compose textarea").fill("Кнопка надто маленька");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "0.42: форму відкрито — приціл витрачено, замка полотна нема");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /надто маленька/);
  assert.deepEqual([c.meta.via, c.meta.version, c.fp.tag, c.status], ["flow", "1/holovna", "button", "open"]);
  assert.ok(c.meta.anchor.fx > 0 && c.meta.anchor.fx < 1 && c.meta.anchor.fy > 0 && c.meta.anchor.fy < 1, JSON.stringify(c.meta.anchor));
  const pin = await pinPoint(page);   // точка коментаря — кінчик хвоста піна агента (спека пінів 2.1), не центр
  assert.ok(Math.abs(pin.x - at.x) <= 4 && Math.abs(pin.y - at.y) <= 4, `пін не там, де клікнули: ${JSON.stringify([pin, at])}`);
  /* Т-В20b (DВ10): пін агента в «Коментарях» не рядок — його картка pin:<id> в «Агенті» (знімок flc.layer). */
  await page.waitForFunction((k) => window.__dcAgentItems().includes(k), `pin:${c.id}`);
  assert.equal(await page.locator("#cmt-panel .cmt-row").count(), 0, "пін агента став рядком «Коментарів»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: замок полотна = приціл (0.42): C і G озброюють/знімають без панелі, Esc знімає; кнопка «Коментарі» відкриває лише панель", async () => {
  const page = await openFlowWithTeam(FLOW);                           // LT-1: вхід до «Коментарів» є лише в просторі з командним каналом (DВ4) — тест про нього, тож сервер із командою
  const btn = page.locator(TEAM_COMMENTS_ENTRY);
  const pill = page.locator('#hud [data-island="agent"][data-act="agent"]');
  await flowLayerReady(page);
  assert.equal(await page.locator(LOCK).count(), 0, "до C замка нема");
  assert.equal(await teamCommentsEntryEnabled(page), true, "кнопка острівця в «Флоу» жива");
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), true);
  assert.equal(await pill.getAttribute("aria-pressed"), "false", "приціл пілюлю «Агент» не натискає (B2a)");
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи «Коментарі» натиснута, поки приціл");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "озброєно шар «Флоу», а не «Огляду»");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await pill.getAttribute("aria-pressed"), "false");
  await page.keyboard.press("g");                                     // G діє так само, як C (пілюля прицілу більше не несе)
  await page.waitForSelector(LOCK);
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "G панелі не відкриває");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  await btn.click();                                                  // B2b: кнопка групи = клавіша C — замок зʼявляється, панель не відкривається
  await page.waitForSelector(LOCK);
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "кнопка групи панелі не відкриває (5a)");
  await btn.click();
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await toggleTeamComments(page);                                     // список команди — пункт меню групи; замка він не ставить
  await panelOpen(page);
  assert.equal(await page.locator(LOCK).count(), 0, "список команди приціл не вмикає");
  await toggleTeamComments(page);
  await panelShut(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: «Макет» → «Флоу» → «Огляд» → «Флоу» → «Макет» при відкритій панелі: приціл не переходить між видами (озброєний лише шар, де його ввімкнули); панель не закривається", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });        // LT-1: панель «Коментарі» (тест про неї) — лише в просторі з командним каналом
  const armed = () => page.evaluate(() => ({
    flow: !!document.querySelector("#flow-root .fv-lock-comment"),
    overview: document.getElementById("canvas").classList.contains("cv-commenting"),
    frame: !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode,
    panel: !document.getElementById("cmt-panel").hidden,
  }));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited);
  await openCommentsPanel(page);                                        // 0.42: панель — кнопкою, C — приціл
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Макет»: панель відкрита, приціл не озброєно");
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»: C озброїв рамку");
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Флоу»: приціл Макета знято, нового нема; панель лишилась");
  await flowLayerReady(page);
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "«Флоу»: C озброїв flc");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Огляд»: приціл flc не перейшов");
  await page.waitForSelector("#canvas [data-comment-layer]", { state: "attached", timeout: 15000 });
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  assert.deepEqual(await armed(), { flow: false, overview: true, frame: false, panel: true }, "«Огляд»: C озброїв шар «Огляду»");
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "повернення у «Флоу»: приціл «Огляду» знято, нового нема (0.42, раніше I3 озброював знову)");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Макет»: нічого не озброєно, панель лишилась");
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

test("5: дії панелі в «Флоу» діють на шар «Флоу»: «Вирішено» в рядку командного коментаря закриває коментар, створений тут", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Закрити з панелі", { aud: "project" });
  await openCommentsPanel(page);                                        // 0.42: створення піна панель не відкриває
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
  await page.hover(`#cmt-panel .cmt-row[data-cid="${id}"]`);
  await page.locator(`#cmt-panel .cmt-row[data-cid="${id}"] [data-act="cmtres"]`).first().click();
  const t0 = Date.now();
  while (readComments(page).find((c) => c.id === id)?.status !== "resolved") {
    if (Date.now() - t0 > 8000) throw new Error(`коментар не став resolved: ${JSON.stringify(readComments(page).find((c) => c.id === id))}`);
    await page.waitForTimeout(100);
  }
  await page.close();
});

test("6: панель коментарів стискає полотно — пін під нею ховається (перемірювання), на місці лишається пін на видимій частині", async () => {
  resetTeamComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlowWithTeam(FLOW, { seed: [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }] });   // LT-1: панель — лише з командним каналом; пін лишається агентським (локальним)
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
  await openCommentsPanel(page);                                        // панель виїжджає (кнопка острівця; C — лише приціл): полотно стискається БЕЗ resize вікна
  await page.waitForFunction(() => {
    const p = document.querySelector("#flow-root [data-comment-layer]")?.shadowRoot?.querySelector(".pin:not(.cluster):not(.off)");
    if (!p) return false;
    const b = p.getBoundingClientRect();
    return b.left < -1000 || b.right < -1000;
  }, null, { timeout: 5000 });
  await page.close();
  resetTeamComments();   // LT-1: сервер тепер спільний із командними сценаріями (5, 8, 11…) — локальний пін цього не лишається на їхній кнопці
});

test("7: той самий коментар у «Макеті»: створений у флоу — знайдений за відбитком на живій сторінці", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Перевірка Макета");
  await page.locator(MODE("layout")).click();                           // 0.42: приціл уже витрачено, панель не відкривалась
  await page.goto(`${page.url().split("#")[0]}#it=it1&p=holovna`);
  await page.waitForFunction((id) => { const L = document.querySelector("iframe")?.contentWindow?.CommentLayer; return !!(L && L._inited && L.snapshot().comments.some((c) => c.id === id)); }, id, { timeout: 20000 });
  assert.notEqual(await page.evaluate((id) => document.querySelector("iframe").contentWindow.CommentLayer.focus(id), id), false, "Макет не знайшов елемент піна");
  await page.close();
});

test("8: командний канал: адресат «Коментарі» у формі → пін лягає в memo без запису на диск, на полотні — data-aud=project", async () => {
  const page = await openFlowWithTeam(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Для команди", { aud: "project" });   // 0.42: адресат «Коментарі» — чипом у формі
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: створення піна панель не відкриває");
  await openCommentsPanel(page);
  assert.equal(await page.locator("#agent-panel:not([hidden])").count(), 0, "командний пін — «Коментарі», не «Агент»");
  assert.ok(readTeamComments(page).some((c) => c.id === id), "коментар не доїхав до командного сховища");
  assert.ok(!readLocalComments(page).some((c) => c.id === id), "командний коментар потрапив на диск задачі");
  assert.equal(await page.locator("#flow-root [data-comment-layer] .pin[data-aud='project']").count(), 1);
  assert.equal((readTeamComments(page).find((c) => c.id === id)).meta.via, "flow");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ Т-В10c: панель за адресатом піна (DВ9), «Показати» між флоу, дія «Коментар» ═══════════ */
const FLOW_TWO = { version: 3, flows: [
  { id: "f", title: "Головна", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] },
  { id: "g", title: "Пошук", nodes: [{ id: "s2", kind: "start", pos: { col: 0, row: 0 } }, { id: "b", page: "poshuk", pos: { col: 1, row: 0 } }, { id: "e2", kind: "end", pos: { col: 2, row: 0 } }],
    edges: [{ from: "s2", to: "b" }, { from: "b", to: "e2" }], path: ["s2", "b", "e2"] }] };
const ONLY_A = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] }] };
const hash = (page) => page.evaluate(() => location.hash);
const agentOpen = (page) => page.waitForSelector("#agent-panel:not([hidden])");
const panelsNow = (page) => page.evaluate(() => ({ agent: !document.getElementById("agent-panel").hidden, comments: !document.getElementById("cmt-panel").hidden }));
const BADGE = "#flow-root [data-comment-layer] .pin.cluster";
const PIN = "#flow-root [data-comment-layer] .pin:not(.cluster):not(.off)";
const inRoot = (page, box) => page.locator("#flow-root").boundingBox().then((r) => box.x >= r.x - 1 && box.y >= r.y - 1 && box.x + box.width <= r.x + r.width + 1 && box.y + box.height <= r.y + r.height + 1);
/** Максимально віддалити камеру (схема): колесом, доки масштаб не перестане змінюватись. */
async function zoomFar(page) {
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  let prev = -1;
  for (let i = 0; i < 80; i++) {
    const cur = await sOf(page);
    if (Math.abs(cur - prev) < 1e-4) return cur;
    prev = cur;
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, 120); await page.keyboard.up("Meta");
    await page.waitForTimeout(40);
  }
  return sOf(page);
}
const shut = (page) => closeCommentsPanel(page);   // 0.42: закриває панель «Коментарі» кнопкою острівця (закрита — нічого не робить); приціл від панелі не залежить

test("9: бейдж-лічильник із ЛОКАЛЬНИМ піном відкриває «Агент», а не «Коментарі»; кадр наближується", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }] });
  await settleFlow(page);
  await zoomFar(page);
  await page.waitForSelector(BADGE);
  assert.equal((await page.locator(BADGE).textContent()).trim(), "1");
  await page.locator(BADGE).click();
  await agentOpen(page);
  assert.deepEqual(await panelsNow(page), { agent: true, comments: false }, "пін агента → лише «Агент»");
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector("#flow-root .fv-world")).transform).a > 0.2);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: клік по ЛОКАЛЬНОМУ піну на кадрі (панелі закриті) відкриває «Агент»; у відкритих «Коментарях» вибір лишається в них", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }] });
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await zoomTo(page, 1);
  await settleFlow(page);
  await page.waitForSelector(PIN);
  await page.locator(PIN).first().click();
  await agentOpen(page);
  assert.deepEqual(await panelsNow(page), { agent: true, comments: false });
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "«Агент» не озброює коментування");
  assert.equal(await page.evaluate(() => document.querySelector("#agent-panel").hidden), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10b: клік по локальному піну (Т-В20): у «Агенті» є картка pin:<id> і вона розгорнута", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }] });
  const id = readLocalComments(page)[0].id;
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await zoomTo(page, 1);
  await settleFlow(page);
  await page.waitForSelector(PIN);
  await page.locator(PIN).first().click();
  await agentOpen(page);
  await page.waitForSelector(`#agent-panel .ag-it.on[data-key="pin:${id}"]`);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1, "картка піна одна");
  assert.match(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).innerText(), /Підписка/);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* Рішення 03.12.2026 (спека пінів 2.6): у каналі без команди пін агента теж несе номер — той самий, що рядок «Агента» (`n` знімка
   коментатора = `_seqOf`). Дві поверхні: «Макет» (DOM-пін сторінки з `local: true` — тут номер досі ховався) і полотно «Флоу»
   (там номер уже був; перевірка тримає збіг). */
const LOCAL_PINS = `[...root.querySelectorAll(".pin.lg:not(.cluster):not(.off)")].map((p) => [String(p._ids), p.textContent, p.querySelectorAll(".lgw").length]).sort()`;

test("10c: канал без команди — пін агента з номером рядка «Агента»: на полотні «Флоу» і в «Макеті», вікна логотипа нема", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат" }] });
  const ids = readLocalComments(page).map((c) => c.id).sort();
  await page.locator('[data-layer-ref="b"]').first().click();
  await settleFlow(page);
  await zoomTo(page, 1);
  await settleFlow(page);
  await page.waitForFunction(() => document.querySelector("#flow-root [data-comment-layer]")?.shadowRoot?.querySelectorAll(".pin.lg:not(.cluster):not(.off)").length === 2);
  const flowPins = await page.evaluate(`(() => { const root = document.querySelector("#flow-root [data-comment-layer]").shadowRoot; return ${LOCAL_PINS}; })()`);
  await page.locator(PIN).first().click();
  await agentOpen(page);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"] .ds-bubble__n').length === 2);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]')]
    .map((r) => [r.dataset.key.replace(/^pin:/, ""), r.querySelector(".ds-bubble__n").textContent]).sort());
  assert.deepEqual(rows.map(([id]) => id), ids, "у «Агенті» — обидва піни");
  assert.deepEqual(rows.map(([, n]) => n).sort(), ["1", "2"]);
  assert.deepEqual(flowPins, rows.map(([id, n]) => [id, n, 0]), "«Флоу»: номер піна = номер рядка «Агента»");
  await page.locator(MODE("layout")).click();
  await page.goto(`${page.url().split("#")[0]}#it=it1&p=poshuk`);
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("[data-comment-layer]")?.shadowRoot
    ?.querySelectorAll(".pin.lg:not(.cluster):not(.off)").length === 2, null, { timeout: 20000 });
  const layoutPins = await page.evaluate(`(() => { const root = document.getElementById("frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot; return ${LOCAL_PINS}; })()`);
  assert.deepEqual(layoutPins, rows.map(([id, n]) => [id, n, 0]), "«Макет»: номер піна = номер рядка «Агента»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11: командний пін і кластер із хоч одним командним — «Коментарі», не «Агент»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Для команди DВ9", { aud: "project" });
  await shut(page);
  assert.deepEqual(await panelsNow(page), { agent: false, comments: false });
  await page.waitForSelector(PIN);
  await page.locator(PIN).first().click();                              // одиночний командний пін
  await panelOpen(page);
  assert.deepEqual(await panelsNow(page), { agent: false, comments: true }, "командний пін → «Коментарі»");
  await shut(page);
  /* змішаний кластер: той самий кадр має ще й локальний пін (засіяний у спільний канал задачі) */
  const env = new URL(page.url()).origin;
  const local = readTeamComments(page).find((c) => c.id === id);
  assert.ok(local, "командний пін у memo");
  await page.evaluate(async ({ env, row }) => {
    const cur = await (await fetch(`${env}/api/local-comments`)).json().catch(() => ({ comments: [] }));
    const list = Array.isArray(cur) ? cur : (cur.comments ?? []);
    await fetch(`${env}/api/local-comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comments: [...list, row] }) });
  }, { env, row: { ...local, id: "mixed-local-1", _aud: "local", text: "Локальний сусід", author: "Фікстура" } });
  await page.reload();                                                  // локальний канал читається при завантаженні: свіжий рядок з'явиться на полотні
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  await zoomFar(page);
  await page.waitForSelector(BADGE, { timeout: 15000 });
  await page.locator(BADGE).filter({ hasText: /^\s*2\s*$/ }).waitFor({ timeout: 15000 });   // один кластер із двох пінів
  await page.locator(BADGE).click();
  await panelOpen(page);
  assert.deepEqual(await panelsNow(page), { agent: false, comments: true }, "хоч один командний → «Коментарі»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("12: «Показати» відкриває ІНШИЙ флоу, що показує сторінку піна, і летить до піна", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }] });
  assert.match(await hash(page), /m=f/);
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
  const flowBefore = await page.evaluate(() => (location.hash.match(/fl=([^&]+)/) || [])[1] ?? null);
  assert.notEqual(flowBefore, "g", "стартуємо не в «g»");
  await page.locator(showBtn(id)).click();
  await page.waitForFunction(() => /fl=g(&|$)/.test(location.hash), null, { timeout: 8000 });
  await page.waitForSelector('#flow-root .fv-node[data-node="b"]');
  await settleFlow(page);
  await page.waitForSelector(PIN, { timeout: 8000 });
  assert.equal(await inRoot(page, await page.locator(PIN).first().boundingBox()), true, "пін у видимій частині полотна");
  assert.ok((await sOf(page)) > 0.2, "камера наближена до піна");
  assert.match(await hash(page), /m=f/, "лишились у «Флоу»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("13: «Показати» на відкритих віртуальних флоу «чернетка» і «Поза флоу» (їх нема в parsed.flows) лишає у «Флоу» й летить до піна", async () => {
  resetTeamComments();
  const draft = await openFlowWithTeam({ version: 3, flows: [] }, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }] });   // `flows: []` → чернетка `__draft` з усіма сторінками
  await draft.waitForSelector("#flow-head .fv-draft-badge");
  const id = readTeamComments(draft)[0].id;
  await openCommentsPanel(draft);
  await draft.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
  await draft.locator('[data-layer-ref]').first().waitFor();
  await draft.locator(showBtn(id)).click();
  await draft.waitForSelector(PIN, { timeout: 8000 });
  await settleFlow(draft);
  assert.match(await hash(draft), /m=f/, "чернетка: не пішли в «Макет»");
  assert.equal(await inRoot(draft, await draft.locator(PIN).first().boundingBox()), true, "чернетка: пін у видимій частині");
  await draft.close();
  resetTeamComments();
  const loose = await openFlowWithTeam(ONLY_A, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }] });   // `poshuk` без вузла → лише в «Поза флоу»
  await loose.waitForSelector("[data-loose]", { timeout: 15000 });
  await loose.locator("[data-loose]").first().click();
  await loose.waitForFunction(() => document.querySelector("#flow-head")?.textContent.length > 0);
  await settleFlow(loose);
  const lid = readTeamComments(loose)[0].id;
  await openCommentsPanel(loose);
  await loose.locator(showBtn(lid)).click();
  await loose.waitForSelector(PIN, { timeout: 8000 });
  await settleFlow(loose);
  assert.match(await hash(loose), /m=f/, "«Поза флоу»: не пішли в «Макет»");
  assert.equal(await inRoot(loose, await loose.locator(PIN).first().boundingBox()), true, "«Поза флоу»: пін у видимій частині");
  await loose.close();
});

test("14: сторінки піна нема в жодному флоу — «Показати» веде в «Макет» на цю сторінку", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(ONLY_A, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }] });   // `poshuk` без вузла й не в іншому флоу
  await page.waitForSelector("[data-loose]", { timeout: 15000 });
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.locator(showBtn(id)).click();
  await page.waitForFunction(() => /p=poshuk/.test(location.hash) && !/m=f/.test(location.hash), null, { timeout: 10000 }).catch(async (e) => { throw new Error(`${e.message}; hash=${await hash(page)}`); });
  assert.match(await hash(page), /p=poshuk/);
  await page.close();
});

test("15: «Коментар» у панелі дій: лише екран і рядок стану, після «Макет»; клік відкриває форму на кадрі; «Нотатка» ребра лишається", async () => {
  resetComments();
  const FLOW_ST = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } },
    { id: "a", page: "holovna", states: [{ id: "s1", page: "poshuk" }], pos: { col: 1, row: 0 } },
    { id: "d", kind: "decision", label: "Так?", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "e", kind: "branch" }], path: ["s", "a", "d", "e"] }] };
  const page = await openFlow(FLOW_ST);
  const acts = () => page.locator(".fv-act [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
  const sel = async (id) => { await page.evaluate((x) => window.__dcFvSelect(x), { type: "node", id }); await page.waitForTimeout(150); };
  await sel("a");
  await page.waitForSelector(".fv-act");
  const a = await acts();
  assert.ok(a.includes("comment") && a.indexOf("comment") === a.indexOf("layout") + 1, `на екрані «Коментар» одразу після «Макет»: ${a}`);
  for (const id of ["s", "d", "e"]) { await sel(id); assert.equal((await acts()).includes("comment"), false, `${id}: без «Коментар» (кадру нема)`); }
  await page.evaluate((x) => window.__dcFvSelect(x), { type: "edge", id: 1 });
  await page.waitForSelector(".fv-act");
  const ea = await acts();
  assert.ok(ea.includes("more") && !ea.includes("comment"), `ребро: «Ще» (з «Нотаткою») є, «Коментар» нема: ${ea}`);
  await sel("a");
  await page.waitForSelector('.fv-act [data-act="comment"]');
  await page.locator('.fv-act [data-act="comment"]').click();
  await page.waitForSelector("[data-comment-layer] .compose textarea", { timeout: 8000 });
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: дія вузла «Коментар» панель не відкриває — лише форму на кадрі");
  await page.locator("[data-comment-layer] .compose textarea").fill("Перевірка дії Коментар");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Перевірка дії Коментар/);
  assert.deepEqual([c.meta.via, c.meta.version], ["flow", "1/holovna"]);
  await page.close();
});

/* ═══════════ Т-В10-fix: ревʼю Т-В10 a+b+c ═══════════ */
const SEL_CARD = "#cmt-panel .cmt-row.on";   // Т-В20b: вибраний рядок командного коментаря
const FLOW_ST = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } },
  { id: "a", page: "holovna", states: [{ id: "s1", page: "poshuk" }], pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] }] };
const showBtn = (id) => `#cmt-panel .cmt-row[data-cid="${id}"] .ag-t`;   // Т-В20b: клік по рядку = «Показати» (`cmtrow`)
/** Камера (матриця `.fv-world`) — єдиний видимий слід польоту до піна. */
const camOf = (page) => page.locator("#flow-root .fv-world").evaluate((e) => getComputedStyle(e).transform);
const nowHash = (page) => page.evaluate(() => location.hash);

test("A: кластер із двох відкритих локальних пінів + ВИРІШЕНИЙ командний і командний з ранньої ітерації на тому ж кадрі → «Агент», не «Коментарі»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);                                                  // командний сервер ділиться з тестом 11: його піни зараз на полотні — перезавантажуємо вже чисте сховище
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  const t1 = await createPinInFlow(page, "a", SUBSCRIBE, "Командний вирішений", { aud: "project" });
  await shut(page);
  const t2 = await createPinInFlow(page, "a", (e) => /юридичні новини/.test(e.text), "Командний давній", { aud: "project", fly: false });
  await shut(page);
  const rows = readTeamComments(page);
  const resolved = rows.find((c) => c.id === t1), earlier = rows.find((c) => c.id === t2);
  assert.ok(resolved && earlier, "обидва командні піни в memo");
  /* два відкриті ЛОКАЛЬНІ піни — клони першого (той самий елемент, той самий кадр) у спільний канал задачі, як у тесті 11 */
  const env = new URL(page.url()).origin;
  await page.evaluate(async ({ env, rows }) => {
    const cur = await (await fetch(`${env}/api/local-comments`)).json().catch(() => ({ comments: [] }));
    const list = Array.isArray(cur) ? cur : (cur.comments ?? []);
    await fetch(`${env}/api/local-comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comments: [...list, ...rows] }) });
  }, { env, rows: [1, 2].map((n) => ({ ...resolved, id: `loc-${n}`, _aud: "local", status: "open", text: `Локальний ${n}`, author: "Фікстура" })) });
  resolved.status = "resolved";                                         // той самий обʼєкт, що тримає memo: на перезавантаженні віддасться вже вирішеним
  earlier.meta = { ...earlier.meta, iteration: "0", version: "0/holovna" };
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  await zoomFar(page);
  await page.locator(BADGE).filter({ hasText: /^\s*2\s*$/ }).waitFor({ timeout: 15000 });   // у кластері лише два ВІДКРИТІ піни поточної ітерації
  await page.locator(BADGE).click();
  await agentOpen(page);
  assert.deepEqual(await panelsNow(page), { agent: true, comments: false }, "у кластері нема видимого командного піна → «Агент»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("B: два швидких «Показати»: другий — на пін флоу, що вже відкривається; лишаємось у «Флоу», у кінці фокус на другому піні", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
  await page.evaluate(([a, b]) => { document.querySelector(`#cmt-panel .cmt-row[data-cid="${a}"]`).click(); document.querySelector(`#cmt-panel .cmt-row[data-cid="${b}"]`).click(); }, [id1, id2]);
  await page.waitForFunction(() => /fl=g(&|$)/.test(location.hash), null, { timeout: 8000 }).catch(async (e) => { throw new Error(`${e.message}; hash=${await nowHash(page)}`); });
  await page.waitForSelector('#flow-root .fv-node[data-node="b"]');
  await page.waitForSelector(PIN, { timeout: 8000 });
  await settleFlow(page);
  assert.match(await nowHash(page), /m=f/, "лишились у «Флоу» (не «Макет»)");
  assert.doesNotMatch(await nowHash(page), /p=poshuk/, "«Макет» не відкривався");
  assert.match(await nowHash(page), /fl=g(&|$)/, "третього флоу нема");
  assert.equal(await page.locator(`${SEL_CARD}[data-cid="${id2}"]`).count(), 1, "вибраний другий пін");
  assert.ok((await sOf(page)) > 0.2, "камера наближена до піна");
  assert.equal(await inRoot(page, await page.locator(PIN).first().boundingBox()), true, "пін у видимій частині полотна");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("B2: другий «Показати» новіший за перший: старий 6-секундний відлік не скидає нового відкладеного показу", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
  const gate = await gateTask(page);
  gate.arm();
  await page.locator(showBtn(id1)).click();
  for (let i = 0; i < 50 && !gate.isHeld(); i++) await page.waitForTimeout(50);
  assert.equal(gate.isHeld(), true, "перемальовка нового флоу висить");
  await page.waitForTimeout(4500);
  await page.locator(showBtn(id2)).click();                             // новіший клік на той самий флоу: свіжий відлік
  await page.waitForTimeout(2200);                                      // старий відлік (6 с від першого) минув, свіжий — ні
  gate.release();
  await page.waitForFunction(() => /fl=g(&|$)/.test(location.hash), null, { timeout: 8000 });
  await page.waitForSelector(PIN, { timeout: 8000 });
  await settleFlow(page);
  assert.match(await nowHash(page), /m=f/, "лишились у «Флоу»");
  assert.ok((await sOf(page)) > 0.2, "показ доведено: камера наближена до піна");
  assert.equal(await inRoot(page, await page.locator(PIN).first().boundingBox()), true, "пін у видимій частині полотна");
  await page.close();
});

/** Шпигун за польотом до піна: екземпляри шару успадковують `focus` від глобального `CommentLayer` (`create()` — `Object.create`), тож обгортка бачить кожен виклик на будь-якому шарі.
 *  Виклик `focus(id)` — і є політ камери до піна (`reveal`). Запізнілий показ старого кліку проявляється саме ним. */
const spyFocus = (page) => page.evaluate(() => {
  window.__focusCalls = [];
  const proto = window.CommentLayer, orig = proto.focus;
  proto.focus = function (id) { window.__focusCalls.push(id); return orig.call(this, id); };
});
const focusCalls = (page) => page.evaluate(() => window.__focusCalls);

/** Тримає ПЕРШИЙ запит `/api/task` після `arm()` (його кличе `render()` першим): відкриття флоу «висить», доки не `release()`. */
async function gateTask(page) {
  let armed = false, held = false, release; const gate = new Promise((r) => { release = r; });
  await page.route(/\/api\/task(\?|$)/, async (route) => { if (armed && !held) { held = true; await gate; } await route.continue(); });
  return { arm: () => { armed = true; }, release: () => release(), isHeld: () => held };
}

test("C: два швидких «Показати» на піни РЯДКА СТАНУ флоу, що відкривається: лишаємось у «Флоу», у кінці фокус на другому піні", async () => {
  resetTeamComments();
  const FLOW_ST2 = { version: 3, flows: [
    { id: "f", title: "Головна", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }],
      edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] },
    { id: "g", title: "Стани", nodes: [{ id: "s2", kind: "start", pos: { col: 0, row: 0 } }, { id: "b", page: "holovna", states: [{ id: "s1", page: "poshuk" }], pos: { col: 1, row: 0 } }, { id: "e2", kind: "end", pos: { col: 2, row: 0 } }],
      edges: [{ from: "s2", to: "b" }, { from: "b", to: "e2" }], path: ["s2", "b", "e2"] }] };
  const page = await openFlowWithTeam(FLOW_ST2, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку в стані", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат у стані", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
  await page.evaluate(([a, b]) => { document.querySelector(`#cmt-panel .cmt-row[data-cid="${a}"]`).click(); document.querySelector(`#cmt-panel .cmt-row[data-cid="${b}"]`).click(); }, [id1, id2]);
  await page.waitForFunction(() => /fl=g(&|$)/.test(location.hash), null, { timeout: 8000 }).catch(async (e) => { throw new Error(`${e.message}; hash=${await nowHash(page)}`); });
  await page.waitForSelector('#flow-root .fv-state[data-ref="b#s1"]');
  await page.waitForSelector(PIN, { timeout: 8000 });
  await settleFlow(page);
  assert.match(await nowHash(page), /m=f/, "лишились у «Флоу» (не «Макет»)");
  assert.doesNotMatch(await nowHash(page), /p=poshuk/, "«Макет» не відкривався");
  assert.equal(await page.locator(`${SEL_CARD}[data-cid="${id2}"]`).count(), 1, "вибраний другий пін");
  assert.ok((await sOf(page)) > 0.2, "камера наближена до піна");
  assert.equal(await inRoot(page, await page.locator(PIN).first().boundingBox()), true, "пін у видимій частині полотна");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("C2: пін рядка стану відкритого флоу, а рядки станів сховані (кадра нема): вузол розгортається, кадра так і нема — «Макет»; не мовчки й не в інший флоу", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(FLOW_ST, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку в стані", aud: "project" }] });
  const id = readTeamComments(page)[0].id;
  await page.evaluate(() => localStorage.setItem("dc-flow-opt", JSON.stringify({ states: false })));
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  assert.equal(await page.locator('.fv-node[data-node="a"].full').count(), 0, "до «Показати» вузол згорнутий");
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
  await page.locator(showBtn(id)).click();
  await page.waitForFunction(() => /p=poshuk/.test(location.hash) && !/m=f/.test(location.hash), null, { timeout: 10000 }).catch(async (e) => { throw new Error(`${e.message}; hash=${await nowHash(page)}`); });
  assert.equal(await page.locator('.fv-node[data-node="a"].full').count(), 1, "вузол із кадром-станом розгорнуто перед запасним виходом");
  await page.close();
});

test("D: відкладений «Показати» (інший флоу ще відкривається), зміна задачі до перемальовки — нова задача не отримує ні фокуса, ні вибору піна від старого кліку", async () => {
  const FLOW_B = { version: 3, flows: [FLOW_TWO.flows[1]] };                     // у задачі B єдиний флоу — «g», як той, що відкривав старий клік
  const seed = [{ page: "poshuk", target: "#q", text: "Поле пошуку" }];
  const seedTeam = seed.map((x) => ({ ...x, aud: "project" }));
  resetTeamComments();
  const page = await openFlowTwoTasksTeam(FLOW_TWO, FLOW_B, { seedA: seedTeam, seedB: seed });
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
  const gate = await gateTask(page);
  gate.arm();
  await page.locator(showBtn(id)).click();
  await page.waitForFunction(() => true);
  for (let i = 0; i < 50 && !gate.isHeld(); i++) await page.waitForTimeout(50);
  assert.equal(gate.isHeld(), true, "перемальовка нового флоу висить");
  await page.click('#tabs [data-act="home"]');
  await page.click('#th-grid .th-card[data-id="tb"]');
  await page.waitForFunction(() => /t=tb/.test(location.hash), null, { timeout: 10000 }).catch(async (e) => { throw new Error(`${e.message}; hash=${await nowHash(page)}`); });
  await spyFocus(page);
  gate.release();
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  await page.waitForTimeout(600);
  assert.deepEqual(await focusCalls(page), [], "старий клік не летів до піна в новій задачі");
  assert.match(await nowHash(page), /t=tb.*m=f|m=f.*t=tb/, "лишились у «Флоу» нової задачі");
  assert.doesNotMatch(await nowHash(page), /p=poshuk/, "«Макет» не відкривався");
  await openCommentsPanel(page);
  await page.waitForSelector("#cmt-panel .ag-top");
  assert.equal(await page.locator(SEL_CARD).count(), 0, "вибору піна від старого кліку нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("E: відкладений «Показати», вихід із «Флоу» до перемальовки, повернення — ні запізнілого фокуса, ні вибору піна", async () => {
  resetTeamComments();
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }] });
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
  const gate = await gateTask(page);
  gate.arm();
  await page.locator(showBtn(id)).click();
  for (let i = 0; i < 50 && !gate.isHeld(); i++) await page.waitForTimeout(50);
  assert.equal(gate.isHeld(), true, "перемальовка нового флоу висить");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => !/m=f/.test(location.hash), null, { timeout: 10000 });
  gate.release();
  await page.waitForTimeout(500);
  await spyFocus(page);
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await settleFlow(page);
  await page.waitForTimeout(600);
  assert.deepEqual(await focusCalls(page), [], "запізнілий показ не летів до піна після повернення");
  assert.match(await nowHash(page), /m=f/, "повернулись у «Флоу»");
  await openCommentsPanel(page);
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
  assert.equal(await page.locator(SEL_CARD).count(), 0, "запізнілого вибору піна нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("F: панель дій вузла: «Коментар» є на екрані й на рядку стану з кадром, нема на рядку-чернетці без кадру", async () => {
  resetComments();
  const FLOW_DR = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [{ id: "s", kind: "start", pos: { col: 0, row: 0 } },
    { id: "a", page: "holovna", states: [{ id: "s1", page: "poshuk" }, { id: "d1", draft: true }], pos: { col: 1, row: 0 } }, { id: "e", kind: "end", pos: { col: 2, row: 0 } }],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] }] };
  const page = await openFlow(FLOW_DR);
  const acts = () => page.locator(".fv-act [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
  const sel = async (id) => { await page.evaluate((x) => window.__dcFvSelect(x), { type: "node", id }); await page.waitForTimeout(150); };
  for (const ref of ["a", "a#s1"]) { await sel(ref); await page.waitForSelector(".fv-act"); assert.ok((await acts()).includes("comment"), `${ref}: «Коментар» є`); }
  await sel("a#d1");
  assert.equal((await acts()).includes("comment"), false, "рядок-чернетка без кадру: «Коментар» нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* G — досяжний шлях до `blankStage` із відкритого «Флоу»: видалити ОСТАННЮ задачу з екрана «Задачі». Але цей екран сам знімає озброєння й закриває панель ще до видалення, тож `flc?.leave()` у `blankStage`
 * спостережуваним ефектом не перевіряється (мутація «без leave» еквівалентна на рівні UI; пін старої задачі лишається в DOM і з `leave`). Тест фіксує те, що видно: після порожньої оболонки
 * коментування знято, панель закрита, помилок нема. Він руйнує сервер двох задач — тому ОСТАННІЙ у файлі. */
test("G: останню задачу видалено із відкритого «Флоу» (`blankStage`): коментування знято, панель коментарів закрита, помилок нема", async () => {
  resetTeamComments();
  const seed = [{ page: "holovna", target: "[data-testid=subscribe]", text: "Підписка" }];
  const page = await openFlowTwoTasksTeam(FLOW_TWO, FLOW_TWO, { seedA: seed, seedB: seed });   // LT-1: панель коментарів — лише з командним каналом
  await openCommentsPanel(page);
  await flowLayerReady(page);
  await page.keyboard.press("c");                                       // 0.42: панель — кнопкою, приціл — C; екран «Задачі» знімає обоє
  await page.waitForSelector(LOCK);
  await page.click('#tabs [data-act="home"]');
  const del = async (id) => {
    await page.waitForSelector(`#th-grid .th-card[data-id="${id}"]`);
    await page.locator(`#th-grid .th-card[data-id="${id}"]`).click({ button: "right" });
    await page.locator(`#th-menu [data-th="delete"][data-id="${id}"]`).click();
    await page.locator(`[data-th="askyes"][data-id="${id}"]`).click();
    await page.waitForSelector(`#th-grid .th-card[data-id="${id}"]`, { state: "detached" });
  };
  await del("fixture");
  await del("tb");
  await page.waitForTimeout(800);
  assert.equal(await page.locator(LOCK).count(), 0, "замка коментування нема");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "панель коментарів закрита");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("без командного каналу клавіша C у «Флоу» — той самий приціл, що G: жодної панелі, «Коментарі» недосяжні, у формі нема перемикача, пін — агентський (DВ4, 0.42)", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  await flowLayerReady(page);
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), true);
  assert.equal(await page.locator("#agent-panel").isVisible(), false, "0.42: приціл «Агент» не відкриває");
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
  assert.equal(await teamEntryPresent(page), false, "входу в список команди без команди нема (кнопка групи є — приціл на агента)");
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, "a", SUBSCRIBE));
  await page.locator("[data-comment-layer] .compose textarea").fill("C як G");
  assert.equal(await page.locator("[data-comment-layer] .compose .caud .caud-b").count(), 0, "одна аудиторія — перемикача адресата нема");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /C як G/);
  assert.notEqual(c._aud, "project");
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), c.id);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: «Флоу» + інструмент модуля на 700 px — слово спокою «Агент» згортається, коли вміст острівця не вміщається; нічого не обрізано, слово повертається на просторому вікні", async () => {
  const page = await openFlowWithTeam(FLOW, { viewport: { width: 700, height: 800 } });
  await flowLayerReady(page);
  const fit = () => page.evaluate(() => {
    const isl = document.querySelector("#hud .ds-island");
    const had = isl.hasAttribute("data-narrow");
    isl.removeAttribute("data-narrow");
    const overflowShown = isl.scrollWidth > isl.clientWidth;   // із показаним словом
    if (had) isl.setAttribute("data-narrow", "");
    return { had, overflowShown, clipped: isl.scrollWidth > isl.clientWidth, word: getComputedStyle(document.querySelector("#hud .ds-island__word") ?? isl).display };
  });
  await page.waitForFunction(() => document.querySelector("#hud .ds-island__pill"), null, { timeout: 10000 });
  const a = await fit();
  assert.equal(a.had, a.overflowShown, `згортання йде за переповненням: ${JSON.stringify(a)}`);
  assert.equal(a.clipped, false, "вміст острівця не обрізано");
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.notEqual((await fit()).word, "none", "на просторому вікні слово повернулось");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
