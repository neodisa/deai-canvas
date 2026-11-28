// Т-Б16: «Агент» в оболонці — панель `#agent-panel`, пігулка острівця, бейджі об'єктів, виключність п'яти правих панелей, читання журналу правок без втрат, опитування.
// Допоміжний блок угорі — ЄДИНИЙ на весь етап (Т-Б17a/b і Т-Б18 його не дублюють): `put`, `readJson`, `readFileRaw`, `post`, `revOf`, `page0`, `openFlowMode`, `openLayoutMode`,
// `openOverviewMode`, `commitRawFlow`. Тестові входи оболонки — пласкі безумовні глобали `window.__dc*` (без `?dctest=1`, без optional chaining: відсутній вхід мусить ПАДАТИ).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 19300;                                   // власна смуга файла: node --test крутить файли паралельно
const html = (id) => `<!doctype html><meta charset="utf-8"><title>${id}</title><body>${id}</body>`;
const FLOW_V3 = () => ({ version: 3, flows: [{ id: "a", title: "A", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "welcome", pos: { col: 1, row: 0 } }, { id: "n2", page: "home", pos: { col: 2, row: 0 } },
  { id: "n3", page: "signup", pos: { col: 3, row: 0 } }, { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", el: "go", label: "Go" }, { from: "n2", to: "n3" }, { from: "n3", to: "e" }], path: ["s", "n1", "n2", "n3", "e"] }] });

let browser, server, base, taskDir;
test.before(async () => {
  browser = await chromium.launch();
  const fx = taskFixture({ html, pages: ["welcome", "home", "signup"] });
  taskDir = fx.dir;
  execFileSync("git", ["init", "-q"], { cwd: taskDir });
  ({ child: server, url: base } = await startServer(fx.dir, { portBase: PORT_BASE }));
});
test.after(async () => { await browser.close(); server.kill(); });

const file = (it, name) => path.join(taskDir, "iterations", it, name);
const put = (it, name, obj) => writeFileSync(file(it, name), typeof obj === "string" ? obj : JSON.stringify(obj));
const readFileRaw = (it, name) => readFileSync(file(it, name), "utf8");
const readJson = (it, name) => JSON.parse(readFileRaw(it, name));
const post = (url, body) => fetch(`${base}${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const revOf = async (it) => (await (await fetch(`${base}/api/flow?it=${it}`)).json()).rev;
const EDITS = ["flow-edits.json", "flow-edits.json.bak", ".flow-edits.lock"];
/** Журнал із правками: форма запису — як її пише власник (див. `flow_edits.py`). Агент відповідає через `POST /api/flow-edit-reply`. */
const edit = (id, n, patch = {}) => ({ id, n, kind: "relabel", flow: "a", target: { node: "n1", field: "label", next: "Привіт" }, text: `Правка ${n}`, why: "", status: "new",
  replies: [], by: "owner", at: "2026-11-28T10:00:00Z", prev: { value: "welcome" }, ...patch });
const putEdits = (it, edits) => put(it, "flow-edits.json", { version: 1, edits });
/** Кожен тест починає зі СВІЖОГО стану: flow.json v3, без журналу правок і його службових файлів. */
const page0 = async ({ edits = null, viewport = { width: 1440, height: 900 } } = {}) => {
  put("it1", "flow.json", FLOW_V3());
  for (const n of EDITS) rmSync(file("it1", n), { force: true });
  if (edits) putEdits("it1", edits);
  const page = await browser.newPage({ viewport });
  await page.goto(`${base}/app/`);
  await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 15000 });
  return page;
};
const modeBtn = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const openFlowMode = async (pageP) => { const page = await pageP; await page.click(modeBtn("flow")); await page.waitForSelector("#flow-root .fv-node"); return page; };
const openOverviewMode = async (pageP) => { const page = await pageP; await page.click(modeBtn("overview")); await page.waitForSelector("#canvas:not([hidden])"); return page; };
const pill = '#isl-tools [data-act="agent"]';
const panelOpen = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden && document.body.classList.contains("with-agent"));
const openPanel = async (page) => { await page.click(pill); await page.waitForSelector("#agent-panel:not([hidden])"); };
/** Закріплює файл у git теки задачі й повертає короткий sha (для тестів повернення; Т-Б17b). */
const commitRawFlow = (it, obj) => {
  put(it, "flow.json", obj);
  execFileSync("git", ["add", "--", `iterations/${it}/flow.json`], { cwd: taskDir });
  execFileSync("git", ["-c", "user.name=live", "-c", "user.email=live@example.invalid", "commit", "-m", `flow ${it}: тест`, "--", `iterations/${it}/flow.json`], { cwd: taskDir });
  return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: taskDir, encoding: "utf8" }).trim();
};

/** Лічильник запитів до журналу за вікно часу: пасивний (сторінка сама нічого не просить, поки умови опитування не виконані). */
const countEditsRequests = (page) => { const seen = []; page.on("request", (r) => { if (/\/api\/flow-edits(\?|$)/.test(r.url()) && r.method() === "GET") seen.push(r.url()); }); return seen; };

/* ═══ Пігулка в острівці ═══ */

test("пігулка «Агент» — перша в острівці у «Макеті», «Огляді» й «Флоу»; aria-label = назва панелі; марка-слот 22", async () => {
  const page = await page0();
  try {
    for (const view of ["layout", "overview", "flow"]) {
      if (view !== "layout") await page.click(modeBtn(view));
      await page.waitForSelector(pill);
      const first = await page.evaluate(() => document.querySelector("#isl-tools button")?.dataset.act);
      assert.equal(first, "agent", `${view}: пігулка першою`);
      assert.equal(await page.locator(pill).getAttribute("aria-label"), await page.evaluate(() => window.__dcT("agTitle")));
      assert.equal(await page.locator(`${pill} [data-am-slot][data-am-key="island"][data-am-size="22"]`).count(), 1);
      assert.equal(await page.locator(`${pill} svg.am`).count(), 1, "марку змонтовано (слот не порожній)");
    }
  } finally { await page.close(); }
});

test("пігулка: бурштиновий бейдж = очікують відповіді; нейтральний = відкриті; без правок бейджа нема", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2, { status: "working", replies: [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }] })] }));
  try {
    await page.waitForSelector(`${pill} .ap-q`);
    assert.equal(await page.locator(`${pill} .ap-q`).textContent(), "1", "очікує відповіді лише друга");
    assert.equal(await page.locator(`${pill} .ap-n`).count(), 0, "число одне");
    assert.equal(await page.locator(`${pill} .am-slot[data-am-state="ask"]`).count(), 1, "марка — «питає»");
  } finally { await page.close(); }
  const p2 = await openFlowMode(page0({ edits: [edit("fe_cccccc", 1), edit("fe_dddddd", 2)] }));
  try {
    await p2.waitForSelector(`${pill} .ap-n`);
    assert.equal(await p2.locator(`${pill} .ap-n`).textContent(), "2");
    assert.equal(await p2.locator(`${pill} .ap-q`).count(), 0);
  } finally { await p2.close(); }
  const p3 = await openFlowMode(page0());
  try {
    assert.equal(await p3.locator(`${pill} .ap-n, ${pill} .ap-q`).count(), 0);
  } finally { await p3.close(); }
});

test("червона крапка `.ap-w` на марці: лише у «Флоу» і лише коли в поточному флоу є недоручені перевірки полотна", async () => {
  const noSignup = FLOW_V3();
  noSignup.flows[0].nodes = noSignup.flows[0].nodes.filter((n) => n.id !== "n3");
  noSignup.flows[0].edges = [{ from: "s", to: "n1" }, { from: "n1", to: "n2" }, { from: "n2", to: "e" }];
  noSignup.flows[0].path = ["s", "n1", "n2", "e"];
  const clean = await openFlowMode(page0());
  try {
    await clean.waitForTimeout(500);
    assert.equal(await clean.locator(`${pill} .ap-w`).count(), 0, "усі сторінки у флоу: перевірок нема");
  } finally { await clean.close(); }
  put("it1", "flow.json", noSignup);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(`${base}/app/`);
    await page.waitForSelector(pill);
    assert.equal(await page.locator(`${pill} .ap-w`).count(), 0, "«Макет»: крапки нема");
    await page.click(modeBtn("flow"));
    await page.waitForSelector(`${pill} .ap-w`);
    await page.click(modeBtn("overview"));
    await page.waitForSelector("#canvas:not([hidden])");
    await page.waitForFunction((sel) => !document.querySelector(sel), `${pill} .ap-w`);
  } finally { await page.close(); put("it1", "flow.json", FLOW_V3()); }
});

test("панель, відкрита поза «Флоу», бере свіже читання журналу при перемалюванні смуги (agentSync у paintBar): друга правка зʼявляється після зміни виду", async () => {
  const page = await page0({ edits: [edit("fe_aaaaaa", 1)] });
  try {
    await openPanel(page);
    assert.equal(await page.locator("#agent-panel .ag-it[data-it]").count(), 1);
    putEdits("it1", [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2)]);
    await page.click(modeBtn("overview"));                                                   // render() → loadPages() → paintBar()
    await page.waitForSelector("#canvas:not([hidden])");
    await page.waitForFunction(() => document.querySelectorAll("#agent-panel .ag-it[data-it]").length === 2);
  } finally { await page.close(); }
});

test("пігулки нема на екрані «Задачі»", async () => {
  const page = await page0();
  try {
    await page.click('[data-act="home"]');
    await page.waitForFunction(() => document.body.classList.contains("home-open"));
    assert.equal(await page.locator(pill).count(), 0);
  } finally { await page.close(); }
});

test("⌘K: «Панель агента» відкриває й закриває панель у всіх трьох видах; «Історія ітерації» є у «Флоу»", async () => {
  const page = await page0();
  try {
    for (const view of ["layout", "overview", "flow"]) {
      if (view !== "layout") await page.click(modeBtn(view));
      await page.keyboard.press("Control+k");
      await page.locator("#palq").waitFor({ state: "visible" });
      await page.fill("#palq", "Панель агента");
      await page.waitForFunction(() => document.querySelectorAll(".pal-it").length >= 1);
      await page.keyboard.press("Enter");
      await page.waitForSelector("#agent-panel:not([hidden])");
      assert.equal(await panelOpen(page), true, `${view}: відкрито`);
      await page.keyboard.press("Control+k");
      await page.locator("#palq").waitFor({ state: "visible" });
      await page.fill("#palq", "Панель агента");
      await page.waitForFunction(() => document.querySelectorAll(".pal-it").length >= 1);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    }
    await page.keyboard.press("Control+k");
    await page.locator("#palq").waitFor({ state: "visible" });
    await page.fill("#palq", "Історія ітерації");
    await page.waitForFunction(() => document.querySelectorAll(".pal-it").length >= 1);
    await page.keyboard.press("Enter");
    await page.waitForSelector("#hist-panel:not([hidden])");
  } finally { await page.close(); }
});

/* ═══ Виключність п'яти правих панелей ═══ */

test("виключність: «Агент» ↔ «Коментарі», «Інспектор», історія — відкриття будь-якої закриває решту (у «Макеті»)", async () => {
  const page = await page0();
  try {
    const state = () => page.evaluate(() => ({ agent: !document.getElementById("agent-panel").hidden, cmt: !document.getElementById("cmt-panel").hidden,
      hist: !document.getElementById("hist-panel").hidden, insp: document.body.classList.contains("with-insp"), withAgent: document.body.classList.contains("with-agent") }));
    await openPanel(page);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await page.click('#hud [data-act="comments"]');
    await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    assert.deepEqual(await state(), { agent: false, cmt: true, hist: false, insp: false, withAgent: false });
    await page.click(pill);                                                                  // агент закриває коментарі
    await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await page.click('#hud [data-act="inspector"]');                                         // інспектор закриває агента
    await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    assert.equal((await state()).insp, true);
    await page.click(pill);                                                                  // агент вимикає інспектор
    await page.waitForFunction(() => !document.getElementById("agent-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await page.evaluate(() => window.__dcOpenHistory("it1"));                                // історія закриває агента
    await page.waitForSelector("#hist-panel:not([hidden])");
    assert.deepEqual(await state(), { agent: false, cmt: false, hist: true, insp: false, withAgent: false });
    await page.click(pill);                                                                  // агент закриває історію
    await page.waitForFunction(() => document.getElementById("hist-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
  } finally { await page.close(); }
});

test("у «Флоу»: історія відкривається (її вхід більше не лише для «Макета») і виключна з «Агентом»; коментарі вимкнені", async () => {
  const page = await openFlowMode(page0());
  try {
    await openPanel(page);
    assert.equal(await page.locator('#isl-tools [data-act="comments"]').isDisabled(), true);
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.waitForSelector("#hist-panel:not([hidden])");
    assert.equal(await panelOpen(page), false, "історія закрила агента");
    await page.click(pill);
    await page.waitForFunction(() => document.getElementById("hist-panel").hidden);
    assert.equal(await panelOpen(page), true);
  } finally { await page.close(); }
});

test("у «Макеті» ⌘K-історія й «Агент» не сусідять; «Огляд»: історія не відкривається, агент — так", async () => {
  const page = await openOverviewMode(page0());
  try {
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.waitForTimeout(300);
    assert.equal(await page.locator("#hist-panel:not([hidden])").count(), 0, "в «Огляді» історії нема");
    await openPanel(page);
    assert.equal(await panelOpen(page), true);
  } finally { await page.close(); }
});

test("«Агент» відкритий переживає перемикання видів; чистий перегляд і екран «Задачі» його закривають", async () => {
  const page = await page0();
  try {
    await openPanel(page);
    await page.click(modeBtn("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    assert.equal(await panelOpen(page), true, "після «Флоу»");
    await page.click(modeBtn("overview"));
    await page.waitForSelector("#canvas:not([hidden])");
    assert.equal(await panelOpen(page), true, "після «Огляду»");
    await page.keyboard.press("Control+Shift+\\");
    await page.waitForFunction(() => document.documentElement.classList.contains("cv-clean"));
    assert.equal(await panelOpen(page), false, "чистий перегляд закрив панель");
    assert.equal(await page.locator("#agent-panel").isVisible(), false);
    await page.keyboard.press("Control+Shift+\\");
    await page.waitForFunction(() => !document.documentElement.classList.contains("cv-clean"));
    await openPanel(page);
    await page.click('[data-act="home"]');
    await page.waitForFunction(() => document.body.classList.contains("home-open"));
    assert.equal(await panelOpen(page), false, "«Задачі» закрили панель");
  } finally { await page.close(); }
});

test("панель закривається хрестиком; геометрія: #flow-root звужений на --insp-w, коли панель відкрита", async () => {
  const page = await openFlowMode(page0());
  try {
    const wBefore = await page.evaluate(() => document.getElementById("flow-root").getBoundingClientRect().width);
    await openPanel(page);
    const r = await page.evaluate(() => ({ w: document.getElementById("flow-root").getBoundingClientRect().width, insp: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--insp-w")),
      aside: document.getElementById("agent-panel").getBoundingClientRect().width, label: document.getElementById("agent-panel").getAttribute("aria-label") }));
    assert.ok(Math.abs(wBefore - r.w - r.insp) < 1.5, `сцена не звузилась на --insp-w: ${wBefore} → ${r.w}`);
    assert.ok(Math.abs(r.aside - r.insp) < 1.5);
    assert.equal(r.label, await page.evaluate(() => window.__dcT("agTitle")));
    await page.click('#agent-panel [data-ag="close"]');
    await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    assert.equal(await page.evaluate(() => document.body.classList.contains("with-agent")), false);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.act), "agent", "фокус повернувся на пігулку");
  } finally { await page.close(); }
});

/* ═══ Читання журналу без втрат ═══ */

test("читання: журнал із двома правками — дві картки; файла нема — порожньо без помилки, правка дозволена", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2)] }));
  try {
    await openPanel(page);
    assert.equal(await page.locator("#agent-panel .ag-it[data-it]").count(), 2);
    assert.equal(await page.evaluate(() => window.__dcFvEditable()), true);
    assert.equal(await page.locator("#flow-head .fv-why").count(), 0);
  } finally { await page.close(); }
  const p2 = await openFlowMode(page0());
  try {
    await openPanel(p2);
    assert.equal(await p2.locator("#agent-panel .ag-it").count(), 0);
    assert.equal(await p2.evaluate(() => window.__dcFvEditable()), true);
    assert.equal(await p2.locator("#flow-head .fv-why").count(), 0);
  } finally { await p2.close(); }
});

test("«побитий ≠ порожній»: побитий flow-edits.json → правку вимкнено, причина у заголовку, файл на диску не змінено", async () => {
  const broken = '{"version":1,"edits":[{"id":';
  put("it1", "flow.json", FLOW_V3());
  for (const n of EDITS) rmSync(file("it1", n), { force: true });
  put("it1", "flow-edits.json", broken);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(`${base}/app/`);
    await page.click(modeBtn("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    assert.equal(await page.evaluate(() => window.__dcFvEditable()), false, "полотно не редагується");
    assert.equal((await page.locator("#flow-head .fv-why").innerText()).trim(), await page.evaluate(() => window.__dcT("fxUnreadableWhy")));
    await page.evaluate(() => window.__dcFePanel({ type: "fe-orphans-clear" }));            // спроба запису через контролер: C2 відмовляє до будь-якого запису
    await page.evaluate(() => window.__dcPollNow());
    await page.waitForTimeout(400);
    assert.equal(readFileRaw("it1", "flow-edits.json"), broken, "побитий файл не чіпано");
    assert.deepEqual(readJson("it1", "flow.json"), FLOW_V3(), "flow.json не чіпано");
  } finally { await page.close(); }
});

test("файл флоу без `version` (v1): правку вимкнено з причиною fxV1Why; розкладка (pos) далі працює — файл читається", async () => {
  const v1 = { flows: [{ id: "a", title: "A", nodes: [{ id: "n1", page: "welcome" }, { id: "n2", page: "home" }], edges: [{ from: "n1", to: "n2" }] }] };
  put("it1", "flow.json", v1);
  for (const n of EDITS) rmSync(file("it1", n), { force: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(`${base}/app/`);
    await page.click(modeBtn("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    assert.equal(await page.evaluate(() => window.__dcFvEditable()), false);
    assert.equal((await page.locator("#flow-head .fv-why").innerText()).trim(), await page.evaluate(() => window.__dcT("fxV1Why")));
  } finally { await page.close(); put("it1", "flow.json", FLOW_V3()); }
});

/* ═══ Опитування ═══ */

test("опитування: відповідь агента в правці з'являється після кроку опитування; панель і пігулка оновлюються самі", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1)] }));
  try {
    await openPanel(page);
    assert.equal(await page.locator(`${pill} .ap-q`).count(), 0);
    const r = await post("/api/flow-edit-reply", { it: "it1", id: "fe_aaaaaa", status: "working", text: "Це про заголовок?" });
    assert.equal(r.ok, true, JSON.stringify(r));
    await page.evaluate(() => window.__dcPollNow());
    await page.waitForSelector(`${pill} .ap-q`);
    assert.equal(await page.locator("#agent-panel .ag-it.s-awaiting").count(), 1, "картка в розділі «Чекає вашої відповіді»");
  } finally { await page.close(); }
});

test("опитування: жодних запитів `/api/flow-edits` у «Макеті», у «Огляді», при `hidden` і при порожньому журналі (крок не читає); `__dcPollNow` без умов не читає теж", async () => {
  // «Макет» (журнал є, але вид не «Флоу»)
  const lay = await page0({ edits: [edit("fe_aaaaaa", 1)] });
  try {
    await lay.waitForTimeout(500);
    const seen = countEditsRequests(lay);
    await lay.evaluate(() => window.__dcPollNow());
    await lay.waitForTimeout(400);
    assert.deepEqual(seen, [], "у «Макеті» крок не читає");
  } finally { await lay.close(); }
  // порожній журнал у «Флоу»
  const empty = await openFlowMode(page0());
  try {
    const seen = countEditsRequests(empty);
    await empty.evaluate(() => window.__dcPollNow());
    await empty.waitForTimeout(400);
    assert.deepEqual(seen, [], "порожній журнал: читати нічого");
  } finally { await empty.close(); }
  // вкладка прихована
  const hid = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1)] }));
  try {
    await hid.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
    const seen = countEditsRequests(hid);
    await hid.evaluate(() => window.__dcPollNow());
    await hid.waitForTimeout(400);
    assert.deepEqual(seen, [], "при hidden крок не читає");
    await hid.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
    await hid.evaluate(() => window.__dcPollNow());
    await hid.waitForFunction(() => true);
    await hid.waitForTimeout(300);
    assert.equal(seen.length, 1, "після повернення видимості крок читає");
  } finally { await hid.close(); }
});

test("опитування: після виходу з «Флоу» запитів нема (таймер знято) — годинник пересунуто на 40 с", async () => {
  const page = await page0({ edits: [edit("fe_aaaaaa", 1)] });
  try {
    await page.clock.install();
    await page.click(modeBtn("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    const seen = countEditsRequests(page);
    await page.clock.fastForward(16000);
    await page.waitForTimeout(400);
    assert.ok(seen.length >= 1, "у «Флоу» таймер читає за ≤ 16 с");
    await page.click(modeBtn("overview"));
    await page.waitForSelector("#canvas:not([hidden])");
    const after = seen.length;
    await page.clock.fastForward(40000);
    await page.waitForTimeout(400);
    assert.equal(seen.length, after, "поза «Флоу» запитів нема");
  } finally { await page.close(); }
});

test("опитування не затирає знімок, якщо за час запиту стартувала операція контролера (відповідь власника лишається)", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1)] }));
  try {
    assert.equal((await post("/api/flow-edit-reply", { it: "it1", id: "fe_aaaaaa", status: "working", text: "?" })).ok, true);
    await page.evaluate(() => window.__dcPollNow());
    await openPanel(page);
    await page.waitForSelector(`${pill} .ap-q`);
    // «повільне» читання: поки воно летить, власник відповідає — `accept` бачить нову ревізію, запізніла відповідь опитування її не затре
    await page.route("**/api/flow-edits?it=it1", async (route) => { await new Promise((r) => setTimeout(r, 600)); await route.continue(); });
    const tick = page.evaluate(() => window.__dcPollNow());
    await page.waitForTimeout(150);
    await page.evaluate(() => localStorage.setItem("comment-layer:user", "Власник"));      // автор відповіді — імʼя з коментатора (порожнє сервер відхиляє)
    const res = await page.evaluate(() => window.__dcFePanel({ type: "fe-reply", id: "fe_aaaaaa", key: "flow:fe_aaaaaa", text: "Так, про заголовок", awaiting: true }));
    assert.equal(res.ok, true, JSON.stringify({ ...res, state: undefined }));
    await tick;
    await page.unroute("**/api/flow-edits?it=it1");
    const onDisk = readJson("it1", "flow-edits.json").edits.find((e) => e.id === "fe_aaaaaa");
    assert.equal(onDisk.replies.at(-1).text, "Так, про заголовок", "відповідь власника записана");
    assert.equal(await page.locator(`${pill} .ap-q`).count(), 0, "картка вже не чекає відповіді: запізніле читання не повернуло стару картину");
  } finally { await page.close(); }
});

/* ═══ Бейджі об'єктів і скоуп ═══ */

test("бейдж об'єкта: при відкритій панелі — на кожному вузлі з правками; при закритій — лише там, де чекають відповіді; клік → панель зі скоупом", async () => {
  const awaitingReply = [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }];
  const page = await openFlowMode(page0({ edits: [
    edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2, { target: { node: "n2", field: "label", next: "Дім" }, status: "working", replies: awaitingReply })] }));
  try {
    await page.waitForSelector("#flow-root .fv-obadge");
    assert.equal(await page.locator("#flow-root .fv-obadge").count(), 1, "закрита панель: лише вузол із відповіддю, що чекає");
    assert.equal(await page.locator('#flow-root .fv-obadge[data-node="n2"].ask').count(), 1);
    await openPanel(page);
    await page.waitForFunction(() => document.querySelectorAll("#flow-root .fv-obadge").length === 2);
    assert.equal(await page.locator('#flow-root .fv-obadge[data-node="n1"]').count(), 1);
    await page.locator('#flow-root .fv-obadge[data-node="n1"]').click();
    await page.waitForSelector("#agent-panel .ag-scope");
    assert.equal(await page.locator("#agent-panel .ag-it[data-it]").count(), 1, "скоуп: лише правки про n1");
    assert.equal(await page.locator('#agent-panel .ag-it[data-it="fe_aaaaaa"]').count(), 1);
    await page.click('#agent-panel [data-ag="unscope"]');
    await page.waitForFunction(() => document.querySelectorAll("#agent-panel .ag-it[data-it]").length === 2);
  } finally { await page.close(); }
});

test("бейдж об'єкта при закритій панелі відкриває її зі скоупом; aria-label несе назву вузла й число", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_bbbbbb", 1, { target: { node: "n2", field: "label", next: "Дім" }, status: "working",
    replies: [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }] })] }));
  try {
    await page.waitForSelector("#flow-root .fv-obadge.ask");
    const aria = await page.locator("#flow-root .fv-obadge.ask").getAttribute("aria-label");
    assert.equal(aria, await page.evaluate(() => window.__dcT("agObjAsk", "home", 1)));
    await page.locator("#flow-root .fv-obadge.ask").click();
    await page.waitForSelector("#agent-panel:not([hidden]) .ag-scope");
    assert.equal(await panelOpen(page), true);
  } finally { await page.close(); }
});

/* ═══ «Показати» ═══ */

test("fe-show: з «Огляду» переходить у «Флоу», відкриває флоу картки й виділяє вузол", async () => {
  const page = await openOverviewMode(page0({ edits: [edit("fe_aaaaaa", 1)] }));
  try {
    await openPanel(page);
    await page.evaluate(() => window.__dcFePanel({ type: "fe-show", id: "fe_aaaaaa", key: "flow:fe_aaaaaa", item: { flow: "a", nodes: ["n1"], edge: null } }));
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => { const s = window.__dcFvSelection(); return !!s && s.id === "n1"; });
  } finally { await page.close(); }
});
