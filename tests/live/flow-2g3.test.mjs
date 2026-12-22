/**
 * Живий тест етапу Г3 (flow-2g): вибір і «Рука» (DГ6, P15) проти справжнього сервера й Chromium (`_flow-fixture.mjs`).
 * Стани ловлять гачки (`__dcFvSelectionAll`, `__dcFlowUndo`, `aria-pressed`, класи стадії `fv-ptr-*`, `fv-tool-*`) і файли задачі (`flow.json`, `flow-edits.json`), а не пікселі.
 * Номери: 1 острівець і «Рука» · 2 Shift+клік · 3 рамка на двох масштабах · 4 Delete групи й ⌘Z · 5 пробіл · 6 плашка й ПКМ · 7 H і «Коментарі» · 8 EN.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { until } from "./_team-env.mjs";
import { openFlowMode, openFlowWithTeam, page0, readJson, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, zoomTo } from "./_flow-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

const NODE = (id, o = {}) => ({ id, ...o });
/** `s → a → d → (Так: t | Ні: h=підфлоу g) → e`; два ряди — рамці є що брати й що лишати. */
const decisionFlow = (lang = "uk") => {
  const uk = lang === "uk";
  return { version: 3, flows: [
    { id: "f", title: uk ? "Новини" : "News", nodes: [
      NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 }, states: [{ id: "s1", page: "poshuk", label: uk ? "Стан" : "State" }] }),
      NODE("d", { kind: "decision", label: uk ? "Є запит?" : "Query?", pos: { col: 2, row: 0 } }), NODE("t", { page: "poshuk", pos: { col: 3, row: 0 } }),
      NODE("h", { kind: "sub", flow: "g", pos: { col: 3, row: 1 } }), NODE("e", { kind: "end", pos: { col: 4, row: 1 } })],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "d" }, { from: "d", to: "t", kind: "branch", label: uk ? "Так" : "Yes" },
      { from: "d", to: "h", kind: "branch", label: uk ? "Ні" : "No" }, { from: "h", to: "e" }], path: ["s", "a", "d", "h", "e"] },
    { id: "g", title: uk ? "Вкладений" : "Nested", parent: "f", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
      edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };
};
const FLOW = decisionFlow();
const FLOW_EN = decisionFlow("en");
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const TOOL = (v) => `#isl-tools [data-act="fxtool"][data-val="${v}"]`;
const NO_LBL = '#flow-root .fv-lbl[data-e="3"]';       // підпис гілки «Ні» (d → h): ребро з індексом 3
const CYR = /[Ѐ-ӿ]/;

test.before(async () => { await setupFlowFixture({ portBase: 64300 }); });
test.after(async () => { await teardownFlowFixture(); });

const selAll = (page) => page.evaluate(() => window.__dcFvSelectionAll());
const cam = (page) => page.locator("#flow-root .fv-world").evaluate((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return { x: m.e, y: m.f, s: m.a }; });
const edits = () => { try { return readJson("it1", "flow-edits.json").edits ?? []; } catch { return []; } };
const removing = () => { const f = readJson("it1", "flow.json").flows[0]; return [...f.nodes.filter((n) => n.removing).map((n) => n.id), ...f.edges.filter((e) => e.removing).map((e) => `${e.from}>${e.to}`)].sort(); };
const posOf = (id) => readJson("it1", "flow.json").flows[0].nodes.find((n) => n.id === id)?.pos ?? null;
/** Точка вузла, не прикрита чужим шаром (ліва панель, панель дій): центр чи поруч; `null` — не видно. */
const nodePoint = (page, id) => page.evaluate((nid) => {
  const n = document.querySelector(`#flow-root .fv-node[data-node="${nid}"]`);
  if (!n) return null;
  const r = n.getBoundingClientRect();
  for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.3], [0.3, 0.5], [0.7, 0.5], [0.5, 0.7]]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy, e = document.elementFromPoint(x, y);
    if (e && n.contains(e) && !e.closest(".fv-state,.fv-more,.fv-obadges,.fv-below")) return { x, y };
  }
  return null;
}, id);
async function clickNode(page, id, { shift = false } = {}) {
  const at = await nodePoint(page, id);
  assert.ok(at, `вузол ${id} видно`);
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.click(at.x, at.y);
  if (shift) await page.keyboard.up("Shift");
}
/** Порожня точка полотна поблизу (x, y), до 120 px вліво-вгору: під нею лише тло. */
const emptyNear = (page, x, y) => page.evaluate(([x0, y0]) => {
  const root = document.querySelector("#flow-root").getBoundingClientRect();
  const ok = (x, y) => {
    if (x < root.left + 6 || y < root.top + 6 || x > root.right - 6 || y > root.bottom - 6) return false;
    const e = document.elementFromPoint(x, y);
    return !!e && !!e.closest("#flow-root") && !e.closest(".fv-node,.fv-lbl,.fv-tg,.fv-row,.fv-mini,.fv-zoom,.fv-legend,.fv-show-btn,.fv-act,.fv-walk,.fv-port,.fv-gbox,.fv-draft-badge,svg path,[data-comment-layer]");
  };
  for (let r = 0; r <= 120; r += 6) for (let k = 0; k <= 8; k++) {
    const a = (k * Math.PI) / 16, x = x0 - r * Math.cos(a), y = y0 - r * Math.sin(a);
    if (ok(x, y)) return { x, y };
  }
  return null;
}, [x, y]);
/** Вільна точка полотна внизу праворуч (як у живому тесті Г1). */
const freePoint = (page) => page.evaluate(() => {
  const root = document.querySelector("#flow-root").getBoundingClientRect();
  for (let y = root.bottom - 160; y > root.top + 80; y -= 24) for (let x = root.right - 240; x > root.left + 40; x -= 24) {
    const e = document.elementFromPoint(x, y);
    if (e && e.closest("#flow-root") && !e.closest(".fv-node, .fv-lbl, .fv-mini, .fv-zoom, .fv-legend, .fv-show-btn, .fv-act, .fv-gbox, .fv-walk, svg path, [data-comment-layer]")) return { x, y };
  }
  return null;
});
const nodeRects = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#flow-root .fv-node")].map((n) => { const r = n.getBoundingClientRect(); return [n.dataset.node, { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }]; })));
const hits = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
async function drag(page, from, to, { shift = false, steps = 8 } = {}) {
  await page.mouse.move(from.x, from.y);
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up();
  if (shift) await page.keyboard.up("Shift");
}
/** Рамка від порожньої точки над лівим верхнім кутом вузла `a` до центру вузла `b`. Оракул — DOM-прямокутники `.fv-node`, незалежні від `faceBox`; рамка
 *  закінчується в центрі `b` (верхня половина ряду), тож довга сторінка, що виступає з кадру донизу (її `faceBox` рахує, а `.fv-node` — ні), відповіді не міняє. */
async function marquee(page, a, b, o = {}) {
  const R = await nodeRects(page);
  const start = await emptyNear(page, R[a].x0 - 16, Math.min(R[a].y0, R[b].y0) - 16);
  assert.ok(start, `порожня точка біля ${a}`);
  const end = { x: (R[b].x0 + R[b].x1) / 2, y: (R[b].y0 + R[b].y1) / 2 };
  const box = { x0: Math.min(start.x, end.x), y0: Math.min(start.y, end.y), x1: Math.max(start.x, end.x), y1: Math.max(start.y, end.y) };
  await drag(page, start, end, o);
  return Object.entries(R).filter(([, r]) => hits(box, r)).map(([id]) => id);
}
/** Два видимі вузли одного ряду (вертикальні проміжки перетинаються), лівий-правий за x. */
const visiblePair = (page) => page.evaluate(() => {
  const root = document.querySelector("#flow-root").getBoundingClientRect();
  const seen = [...document.querySelectorAll("#flow-root .fv-node")].map((n) => ({ id: n.dataset.node, r: n.getBoundingClientRect(), n }))
    .filter(({ r, n }) => { const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 40), e = document.elementFromPoint(x, y); return r.left > root.left + 30 && r.right < root.right - 30 && r.top > root.top + 40 && r.bottom < root.bottom && e && n.contains(e); })
    .sort((p, q) => p.r.left - q.r.left);
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) if (seen[i].r.top < seen[j].r.bottom && seen[j].r.top < seen[i].r.bottom) return [seen[i].id, seen[j].id];
  return null;
});
const nodeIds = async (page) => (await selAll(page)).filter((x) => x.type === "node").map((x) => x.id).sort();

test("1: острівець — V H | S D A; H: тягнення з вузла панорамує (вузол на місці, вибору нема), клік нічого не вибирає; тачпад панорамує з H і з V; V — знову стрілка", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  assert.deepEqual(await page.locator('#isl-tools [data-act="fxtool"]').evaluateAll((els) => els.map((b) => b.dataset.val)), ["select", "hand", "screen", "decision", "transition"]);
  assert.ok(await page.evaluate(() => { const s = document.querySelector('#isl-tools [data-val="screen"]'); for (let n = document.querySelector('#isl-tools [data-val="hand"]').nextElementSibling; n && n !== s; n = n.nextElementSibling) if (n.classList.contains("isl-sep")) return true; return false; }), "роздільник між H і S");
  assert.equal(await page.locator(TOOL("select")).getAttribute("aria-pressed"), "true");
  await page.waitForSelector("#flow-root .fv-stage.fv-ptr-select");
  await page.evaluate(() => document.activeElement?.blur?.());     // фокус на кнопці режиму оболонки — клавіші полотна не її (`focusOffCanvas`)
  await page.keyboard.press("h");
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand.fv-ptr-hand");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "true");
  const pos0 = posOf("a"), c0 = await cam(page), at = await nodePoint(page, "a");
  await drag(page, at, { x: at.x + 80, y: at.y + 40 });
  const c1 = await cam(page);
  assert.ok(Math.abs(c1.x - c0.x - 80) < 3 && Math.abs(c1.y - c0.y - 40) < 3, `«Рука» панорамує з вузла: ${JSON.stringify([c0, c1])}`);
  assert.deepEqual(await selAll(page), [], "тягнення «Рукою» нічого не вибрало");
  const at2 = await nodePoint(page, "a");
  await page.mouse.click(at2.x, at2.y);
  assert.deepEqual(await selAll(page), [], "клік «Рукою» нічого не вибирає");
  assert.equal(await page.locator("#flow-root .fv-port").count(), 0, "портів під «Рукою» нема");
  assert.deepEqual(posOf("a"), pos0, "вузол не переїхав");
  await page.mouse.wheel(30, 20); await page.waitForTimeout(80);
  const c2 = await cam(page);
  assert.ok(Math.abs(c2.x - c1.x + 30) < 3 && Math.abs(c2.y - c1.y + 20) < 3, "тачпад панорамує з «Рукою»");
  await page.keyboard.press("v");
  await page.waitForSelector("#flow-root .fv-stage.fv-ptr-select");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-ptr-hand").count(), 0);
  await page.mouse.wheel(30, 20); await page.waitForTimeout(80);
  assert.ok(Math.abs((await cam(page)).x - c2.x + 30) < 3, "тачпад панорамує і з V");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: Shift+клік додає й знімає вузли й ребро; одиночний вибір — ручки, група — без ручок; Shift+клік по порожньому вибір лишає; Esc знімає все", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await clickNode(page, "a");
  assert.deepEqual(await selAll(page), [{ type: "node", id: "a" }]);
  await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-handle").length === 4);
  await clickNode(page, "t", { shift: true });
  await page.locator(NO_LBL).click({ modifiers: ["Shift"], force: true });   // на загальному плані підпис згаслий (`cull`, pointer-events:none) — клік іде в хіт-лінію того самого ребра
  assert.deepEqual(await selAll(page), [{ type: "node", id: "a" }, { type: "node", id: "t" }, { type: "edge", id: 3 }]);
  assert.equal(await page.locator("#flow-root .fv-handle").count(), 0, "ручок у групи нема");
  assert.equal(await page.locator("#flow-root .fv-node.sel").count(), 2);
  assert.equal(await page.locator("#flow-root .fv-edges g.sel").count(), 1);
  await clickNode(page, "a", { shift: true });
  assert.deepEqual(await selAll(page), [{ type: "node", id: "t" }, { type: "edge", id: 3 }], "повторний Shift+клік знімає");
  const fp = await freePoint(page);
  await page.keyboard.down("Shift"); await page.mouse.click(fp.x, fp.y); await page.keyboard.up("Shift");
  assert.equal((await selAll(page)).length, 2, "Shift+клік по порожньому вибір лишає");
  await page.mouse.click(fp.x, fp.y);
  assert.deepEqual(await selAll(page), [], "клік по порожньому знімає");
  await clickNode(page, "t"); await clickNode(page, "h", { shift: true });
  await page.keyboard.press("Escape");
  await until(async () => (await selAll(page)).length === 0, "Esc знімає вибір");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: рамка на двох масштабах — влучені рівно ті вузли, чиї прямокутники вона перетинає; Shift+рамка додає; рамка зникає з відпусканням", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const s0 = await sOf(page);
  const want1 = await marquee(page, "a", "d");
  assert.ok(want1.includes("a") && want1.includes("d") && !want1.includes("e"), `оракул: ${want1}`);
  assert.deepEqual(await nodeIds(page), want1.sort());
  assert.equal(await page.locator("#flow-root .fv-marq").count(), 0, "рамка зникла");
  const want2 = await marquee(page, "t", "h", { shift: true });
  assert.deepEqual(await nodeIds(page), [...new Set([...want1, ...want2])].sort(), "Shift+рамка додає");
  await zoomTo(page, s0 * 2.2);                                   // крок колеса ≈ 1.22×: 2.2 = 1.22⁴ лягає на драбинку масштабів (рівно 2× потрапляє між щаблями й `zoomTo` не сходиться)
  await settleFlow(page);
  assert.ok((await sOf(page)) / s0 > 1.8, "другий масштаб");
  await page.mouse.wheel(-230, 0); await page.waitForTimeout(80);   // зум іде від центру полотна: перший екран ряду виступає за ліву межу — зсуваємо тачпадом, щоб два вузли були видимі повністю
  await settleFlow(page);
  const pair = await visiblePair(page);
  assert.ok(pair, "на другому масштабі є два видимі вузли одного ряду");
  const want3 = await marquee(page, pair[0], pair[1]);
  assert.ok(want3.length >= 2, `оракул: ${want3}`);
  assert.deepEqual(await nodeIds(page), want3.sort(), "без Shift рамка — новий вибір");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: пробіл + тягнення — тимчасова «Рука» навіть із вузла; відпустили — стрілка й рамка; пробіл з указівником поза полотном не перехоплюється", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.evaluate(() => document.activeElement?.blur?.());     // фокус на кнопці оболонки — пробіл лишається їй (DГ3-6)
  const pos0 = posOf("a"), at = await nodePoint(page, "a");
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Space");
  await page.waitForSelector("#flow-root .fv-stage.fv-ptr-hand");
  const c0 = await cam(page);
  await page.mouse.down(); await page.mouse.move(at.x + 70, at.y + 30, { steps: 6 }); await page.mouse.up();
  await page.keyboard.up("Space");
  await page.waitForSelector("#flow-root .fv-stage.fv-ptr-select");
  const c1 = await cam(page);
  assert.ok(Math.abs(c1.x - c0.x - 70) < 3 && Math.abs(c1.y - c0.y - 30) < 3, `пробіл + тягнення панорамує: ${JSON.stringify([c0, c1])}`);
  assert.deepEqual(await selAll(page), []);
  assert.deepEqual(posOf("a"), pos0, "вузол на місці");
  const p = await freePoint(page);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x - 60, p.y - 40, { steps: 4 });
  assert.equal(await page.locator("#flow-root .fv-marq").count(), 1, "знову V: з порожнього — рамка");
  await page.mouse.up();
  await page.evaluate(() => { window.__spc = []; window.addEventListener("keydown", (e) => { if (e.code === "Space") window.__spc.push(e.defaultPrevented); }); });
  const bar = await page.locator("#bar").boundingBox();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.keyboard.press("Space");
  assert.deepEqual(await page.evaluate(() => window.__spc), [false], "указівник поза полотном — пробіл не наш");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-ptr-hand").count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7 (0.42): клавіші полотна діють і з відкритою панеллю «Коментарі» (H озброює «Руку», V — «Вибір»; оболонка водночас ховає піни), а під прицілом (C) мовчать", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.evaluate(() => document.activeElement?.blur?.());   // фокус на кнопці оболонки — клавіші полотна не її
  await page.keyboard.press("h");
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "true", "0.42: з відкритою панеллю H озброює «Руку» (раніше її забирала оболонка)");
  await page.keyboard.press("v");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="select"]')?.getAttribute("aria-pressed") === "true");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-tool-hand").count(), 0);
  await page.keyboard.press("h");                                   // піни назад (оболонка) — і «Рука» знову
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand");
  await page.keyboard.press("v");
  // приціл (C) — клавіші полотна мовчать: ні «Рука», ні інший інструмент не озброюються
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("h");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-tool-hand").count(), 0, "під прицілом H не озброює «Руку»");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "false");
  await page.keyboard.press("Escape");                              // Esc спершу знімає приціл (панель лишається)
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc із прицілом панель не закрив");
  await toggleTeamComments(page);
  await page.waitForFunction(() => !document.querySelector("#cmt-panel:not([hidden])"));
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("h");
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "true");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: Delete прибирає групу — N намірів (N записів журналу, Старт пропущено), ⌘Z повертає все ОДНИМ кроком, ⇧⌘Z прибирає знову", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await clickNode(page, "s");
  for (const id of ["t", "h"]) await clickNode(page, id, { shift: true });
  await page.locator(NO_LBL).click({ modifiers: ["Shift"], force: true });   // при вписаному масштабі підпис відсічено (pointer-events:none) — клік лягає на хіт-контур того ж ребра
  assert.equal((await selAll(page)).length, 4);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Delete");
  await until(() => edits().length === 3, "три записи журналу (Старт не прибирається)");
  assert.deepEqual(edits().map((e) => e.kind).sort(), ["remove-edge", "remove-node", "remove-node"]);
  await until(() => removing().join() === ["d>h", "h", "t"].join(), "у flow.json три «прибрати»");
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return u.canUndo && !u.canRedo; });
  await page.keyboard.press("ControlOrMeta+z");
  await until(() => edits().length === 0 && removing().length === 0, "⌘Z повернув усе");
  await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return !u.canUndo && u.canRedo; });   // ОДИН крок: більше скасовувати нічого
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await until(() => edits().length === 3 && removing().length === 3, "⇧⌘Z прибрав групу знову");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("6: плашка «N вибрано · Прибрати» над групою (без панелі одиночного вибору), біля верхнього краю — під групою в межах полотна; «Прибрати» прибирає групу; ПКМ — «Прибрати вибране» лише з вибором", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const fp = await freePoint(page);
  await page.mouse.click(fp.x, fp.y, { button: "right" });
  await page.waitForSelector("#cv-ctx.fg-flow");
  assert.equal(await page.locator('#cv-ctx.fg-flow [role="menuitem"]').count(), 2, "без вибору — меню Г1");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("cv-ctx"));
  await clickNode(page, "t"); await clickNode(page, "h", { shift: true });
  await page.waitForSelector(".fv-act.fv-selbar");
  assert.equal(await page.locator(".fv-act:not(.fv-selbar)").count(), 0, "панелі одиночного вибору в групи нема");
  assert.equal((await page.locator(".fv-selbar b").innerText()).trim(), "2 вибрано");
  const box = (s) => page.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; });
  const root = await box("#flow-root");
  let g = await box(".fv-gbox"), pl = await box(".fv-selbar");
  assert.ok(pl.y1 <= g.y0 + 1, `плашка над групою: ${JSON.stringify([pl, g])}`);
  assert.ok(Math.abs((pl.x0 + pl.x1) / 2 - (g.x0 + g.x1) / 2) < 2, "по центру групи");
  await page.mouse.move(fp.x, fp.y);
  await page.mouse.wheel(0, g.y0 - root.y0 - 4); await page.waitForTimeout(120);
  g = await box(".fv-gbox"); pl = await box(".fv-selbar");
  assert.ok(pl.y0 >= g.y1 - 1, `нема місця над групою — плашка під нею: ${JSON.stringify([pl, g])}`);
  assert.ok(pl.x0 >= root.x0 && pl.x1 <= root.x1 && pl.y0 >= root.y0 && pl.y1 <= root.y1, "плашка в межах полотна");
  await page.locator('.fv-selbar [data-act="remove"]').click();
  await until(() => edits().length === 2, "«Прибрати» плашки — два записи");
  await page.waitForFunction(() => !document.querySelector(".fv-selbar") && !!document.querySelector(".fv-gbox"));   // плашка до наступного вибору ховається, рамка лишається
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("ControlOrMeta+z");
  await until(() => edits().length === 0, "⌘Z");
  await page.keyboard.press("Escape");
  await clickNode(page, "t"); await clickNode(page, "h", { shift: true });
  const fp2 = await freePoint(page);
  await page.mouse.click(fp2.x, fp2.y, { button: "right" });
  await page.waitForSelector('#cv-ctx.fg-flow [data-ctx="remove-sel"]');
  assert.equal(await page.locator('#cv-ctx.fg-flow [role="menuitem"]').count(), 3);
  await page.locator('#cv-ctx [data-ctx="remove-sel"]').click();
  await until(() => edits().length === 2, "ПКМ «Прибрати вибране» — два записи");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8: EN — підказки інструментів острівця й плашка групи без кирилиці («Pointer · V», «Hand · H», «2 selected», «Remove»)", async () => {
  const en = await openFlowMode(page0({ flow: FLOW_EN }));
  await en.evaluate(() => { localStorage.setItem("dc-lang", "en"); });
  await en.reload();
  await en.click(MODE("flow"));
  await en.waitForSelector("#flow-root .fv-node");
  await settleFlow(en);
  const tips = (await en.locator('#isl-tools [data-act="fxtool"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-label")} ${e.getAttribute("data-tip")} ${e.getAttribute("data-tip-kbd")}`))).join(" ");
  assert.ok(!CYR.test(tips), tips);
  assert.match(tips, /Pointer Pointer V/); assert.match(tips, /Hand Hand H/);      // назва без клавіші (R-5), підказка й клавіша окремо
  await clickNode(en, "t"); await clickNode(en, "h", { shift: true });
  await en.waitForSelector(".fv-selbar");
  const txt = await en.locator(".fv-selbar").evaluate((el) => [el.textContent, ...[el, ...el.querySelectorAll("*")].flatMap((x) => ["aria-label", "title"].map((a) => x.getAttribute(a) ?? ""))].join(" "));
  assert.ok(!CYR.test(txt), txt);
  assert.match(txt, /2 selected/); assert.match(txt, /Remove/);
  await en.evaluate(() => { localStorage.removeItem("dc-lang"); });
  assert.deepEqual(en.__errors, []);
  await en.close();
});

const addEdge = (page, from, to) => page.evaluate(([f, t]) => window.__dcFvIntent({ op: "add-edge", flow: "f", from: { node: f, state: null }, to: { node: t, state: null }, fromSide: "R", toSide: "L" }), [from, to]);
const rawEdges = () => readJson("it1", "flow.json").flows[0].edges.map((e) => `${e.from}>${e.to}`);

test("9: вибране ребро переживає фізичне видалення власної чернетки-ребра перед ним — вибір іде за ідентичністю, а не за старим індексом", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  for (const [f, t] of [["s", "t"], ["s", "d"], ["a", "t"]]) await addEdge(page, f, t);       // A, B, C — чернетки в кінці списку ребер
  await until(() => rawEdges().length === 8, "три чернетки-ребра у flow.json");
  const iB = rawEdges().indexOf("s>d");
  assert.equal(iB, 6);
  await page.evaluate((i) => window.__dcFvSelect({ type: "edge", id: i }), iB);
  await clickNode(page, "h", { shift: true });
  assert.deepEqual((await selAll(page)).map((x) => `${x.type}:${x.id}`).sort(), ["edge:6", "node:h"]);
  await page.evaluate(() => window.__dcFvIntent({ op: "remove-edge", flow: "f", edge: { from: "s", to: "t" } }));   // власна чернетка A — splice: B і C зсуваються на місце
  await until(() => rawEdges().length === 7, "чернетку A фізично прибрано");
  const iB2 = rawEdges().indexOf("s>d");
  assert.equal(iB2, 5);
  await page.waitForFunction(() => window.__dcFvSelectionAll().some((x) => x.type === "edge" && x.id === 5));
  assert.deepEqual((await selAll(page)).map((x) => `${x.type}:${x.id}`).sort(), ["edge:5", "node:h"], "вибір — те саме ребро B на новому індексі; старого індексу 6 (тепер C) нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/** Рамка від порожньої точки біля `a` до центру `b`, але з «серединою»: `during` виконується, коли кнопка ще затиснута й рамка видима. */
async function marqueeHeld(page, a, b, during) {
  const R = await nodeRects(page);
  const start = await emptyNear(page, R[a].x0 - 16, Math.min(R[a].y0, R[b].y0) - 16);
  assert.ok(start, `порожня точка біля ${a}`);
  await page.mouse.move(start.x, start.y); await page.mouse.down();
  await page.mouse.move((R[b].x0 + R[b].x1) / 2, (R[b].y0 + R[b].y1) / 2, { steps: 8 });
  await page.waitForSelector("#flow-root .fv-marq");
  await during();
  await page.mouse.up();
}

test("10: Backspace/Delete посеред рамки не прибирає тимчасову групу — жодного запису журналу; після відпускання вибір — результат рамки", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await page.evaluate(() => document.activeElement?.blur?.());
  let seen = null;
  await marqueeHeld(page, "a", "d", async () => {
    seen = await nodeIds(page);
    assert.ok(seen.length >= 2, `рамка вже накрила кілька вузлів: ${seen}`);
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Delete");
    await page.waitForTimeout(250);
  });
  assert.deepEqual(edits(), [], "журнал порожній");
  assert.deepEqual(removing(), [], "у flow.json нічого не прибрано");
  assert.deepEqual(await nodeIds(page), seen, "вибір після відпускання — те, що накрила рамка");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("11: пробіл на кнопці всередині полотна (зум) лишається кнопці — «Рука» не озброюється, keydown не гаситься", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const p = await freePoint(page);
  await page.mouse.move(p.x, p.y);                                   // указівник над полотном
  await page.evaluate(() => { window.__spc = []; window.addEventListener("keydown", (e) => { if (e.code === "Space") window.__spc.push(e.defaultPrevented); }); document.querySelector("#flow-root .fv-zoom-pct")?.focus(); });
  const inside = await page.evaluate(() => { const a = document.activeElement; return !!a && a.matches("button") && !!a.closest("#flow-root"); });
  assert.ok(inside, "фокус на кнопці всередині полотна");
  await page.keyboard.down("Space");
  assert.deepEqual(await page.evaluate(() => window.__spc), [false], "keydown пробілу полотно не гасить");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-ptr-hand").count(), 0, "«Рука» не озброєна");
  await page.keyboard.up("Space");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("12: Esc посеред рамки без Shift повертає вибір, що був до жесту", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await clickNode(page, "e");
  assert.deepEqual(await nodeIds(page), ["e"]);
  await page.evaluate(() => document.activeElement?.blur?.());
  await marqueeHeld(page, "a", "d", async () => {
    assert.ok(!(await nodeIds(page)).includes("e"), "рамка без Shift замінила вибір");
    await page.keyboard.press("Escape");
  });
  assert.deepEqual(await nodeIds(page), ["e"], "вибір до жесту повернено");
  assert.equal(await page.locator("#flow-root .fv-marq").count(), 0, "рамки нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

const rawNodes = () => readJson("it1", "flow.json").flows[0].nodes.map((n) => n.id);

test("13: група з власною чернеткою-вузлом: її фізичне видалення прибирає вузол з вибору — лишається одиночний вибір з панеллю дій, а не «мертва» група без плашки й без панелі", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  const before = new Set(rawNodes());
  await page.evaluate(() => window.__dcFvIntent({ op: "add-decision", flow: "f", from: { node: "a", state: null }, side: "B" }));
  await until(() => rawNodes().length === before.size + 1, "чернетка-рішення у flow.json");
  const draft = rawNodes().find((id) => !before.has(id));
  await page.waitForSelector(`#flow-root .fv-node[data-node="${draft}"]`);
  await page.evaluate((id) => window.__dcFvSelect({ type: "node", id }), draft);
  await clickNode(page, "h", { shift: true });
  assert.deepEqual(await nodeIds(page), [draft, "h"].sort());
  await page.waitForSelector(".fv-act.fv-selbar");
  await page.evaluate((id) => window.__dcFvIntent({ op: "remove-node", flow: "f", node: id }), draft);   // власна чернетка — фізичне видалення (Р9)
  await until(() => !rawNodes().includes(draft), "чернетку фізично прибрано");
  await page.waitForFunction(() => window.__dcFvSelectionAll().length === 1);
  assert.deepEqual(await selAll(page), [{ type: "node", id: "h" }]);
  assert.deepEqual(await page.locator("#flow-root .fv-node.sel").evaluateAll((els) => els.map((e) => e.dataset.node)), ["h"], "`.sel` у DOM збігається з вибором");
  /* Одиночний вибір «h»: плашки групи нема, панель дій одна. До виправлення в `sel` лишався мертвий вузол — `selection()` давав null: ні плашки, ні панелі. */
  await page.waitForFunction(() => !document.querySelector(".fv-selbar") && document.querySelectorAll(".fv-act:not(.fv-selbar)").length === 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("14: Delete над групою з власною чернеткою-ребром: після видалення плашка групи НЕ повертається (до наступного кліку)", async () => {
  const page = await openFlowMode(page0({ flow: FLOW }));
  await settleFlow(page);
  await addEdge(page, "s", "t");
  await until(() => rawEdges().length === 6, "чернетка-ребро у flow.json");
  const i = rawEdges().indexOf("s>t");
  await page.evaluate((x) => window.__dcFvSelect({ type: "edge", id: x }), i);
  await clickNode(page, "t", { shift: true }); await clickNode(page, "h", { shift: true });
  await page.waitForSelector(".fv-act.fv-selbar");
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Delete");
  await until(() => !rawEdges().includes("s>t"), "чернетку-ребро фізично прибрано");
  await page.waitForFunction(() => window.__dcFvSelectionAll().every((x) => x.type === "node") && window.__dcFvSelectionAll().length === 2);   // вибір змістився (ребро зникло), вузли лишились
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".fv-selbar").count(), 0, "плашка не повертається: зсув вибору даними не є «новим вибором»");
  assert.equal(await page.locator(".fv-act:not(.fv-selbar)").count(), 0);
  await page.close();
});
