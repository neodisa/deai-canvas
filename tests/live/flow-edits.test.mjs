// Т-Б16: «Агент» в оболонці — панель `#agent-panel`, пігулка острівця, бейджі об'єктів, виключність п'яти правих панелей, читання журналу правок без втрат, опитування.
// Допоміжний блок угорі — ЄДИНИЙ на весь етап (Т-Б17a/b і Т-Б18 його не дублюють): `put`, `readJson`, `readFileRaw`, `post`, `revOf`, `page0`, `openFlowMode`, `openLayoutMode`,
// `openOverviewMode`, `commitRawFlow`. Тестові входи оболонки — пласкі безумовні глобали `window.__dc*` (без `?dctest=1`, без optional chaining: відсутній вхід мусить ПАДАТИ).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { runShoot } from "../../bin/shoot.mjs";
import { startServer, taskFixture } from "./fixture.mjs";
import { openTeamComments, startServerWithTeamChannel, teamCommentsEntryEnabled } from "./_comments-entry.mjs";
import { seedPanelPlace } from "./_island-pill.mjs";

const PORT_BASE = 19300;                                   // власна смуга файла: node --test крутить файли паралельно
/** Сторінка фікстури: досить вмісту, щоб справжній знімок (`runShoot`, крок Т-Б18) не вважався порожнім (поріг байтів зйомки). */
const html = (id) => `<!doctype html><meta charset="utf-8"><title>${id}</title><body style="margin:20px;height:900px">
<div style="height:260px;background:repeating-linear-gradient(37deg,#e11 0 10px,#18a 10px 20px,#2c3 20px 30px,#fd0 30px 40px)"></div><h1>${id}</h1></body>`;
const FLOW_V3 = () => ({ version: 3, flows: [{ id: "a", title: "A", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "welcome", pos: { col: 1, row: 0 } }, { id: "n2", page: "home", pos: { col: 2, row: 0 } },
  { id: "n3", page: "signup", pos: { col: 3, row: 0 } }, { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", el: "go", label: "Go" }, { from: "n2", to: "n3" }, { from: "n3", to: "e" }], path: ["s", "n1", "n2", "n3", "e"] }] });

let browser, server, base, taskDir, tasksFile;
test.before(async () => {
  browser = await chromium.launch();
  const fx = taskFixture({ html, pages: ["welcome", "home", "signup"] });
  taskDir = fx.dir;
  execFileSync("git", ["init", "-q"], { cwd: taskDir });
  ({ child: server, url: base, tasksFile } = await startServer(fx.dir, { portBase: PORT_BASE }));
});
test.after(async () => { await browser.close(); server.kill(); await teamServer?.close(); });
/** LT-1: вхід до «Коментарів» є лише в просторі з командним каналом (DВ4), а `server` вище — без нього. Три сценарії про цей вхід (`page0({ team: true })`) ідуть на другий сервер над ТІЄЮ САМОЮ текою задачі; піднімається лениво, один раз. */
let teamServer = null;
const teamBase = async () => (teamServer ??= await startServerWithTeamChannel(taskDir, { portBase: PORT_BASE + 50 })).url;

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
const page0 = async ({ edits = null, viewport = { width: 1440, height: 900 }, team = false } = {}) => {
  put("it1", "flow.json", FLOW_V3());
  for (const n of EDITS) rmSync(file("it1", n), { force: true });
  if (edits) putEdits("it1", edits);
  const page = await browser.newPage({ viewport });
  await seedPanelPlace(page);                      // тести цього помічника перевіряють ПАНЕЛЬ: «Зовні» інакше ставить картку над острівцем (B3a)
  await page.goto(`${team ? await teamBase() : base}/app/`);
  await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 15000 });
  return page;
};
const modeBtn = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const openFlowMode = async (pageP) => { const page = await pageP; await page.click(modeBtn("flow")); await page.waitForSelector("#flow-root .fv-node"); return page; };
const openOverviewMode = async (pageP) => { const page = await pageP; await page.click(modeBtn("overview")); await page.waitForSelector("#canvas:not([hidden])"); return page; };
/* B2a: капсула агента — одна пілюля (марка, слово, крапка, число; `data-act="agent"`, `aria-pressed` = агент відкритий). Число — нейтральний торець `.ds-island__tally` (нуль не малюється);
   «чекає відповіді» несе марка-слот `am-state="ask"`, не колір числа. Приціл на коментар — клавіші C / G, не пілюля. */
const pill = '#hud [data-island="agent"][data-act="agent"]';
const counter = pill;
const tally = `${pill} .ds-island__tally`;
const askMark = `${pill} .am-slot[data-am-state="ask"]`;
const panelOpen = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden && document.body.classList.contains("with-agent"));
const openPanel = async (page) => { await page.click(counter); await page.waitForSelector("#agent-panel:not([hidden])"); };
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

test("пілюля «Агент» — перша в острівці у «Макеті», «Огляді» й «Флоу»; aria-label = назва агента; марка-слот 22; окремого лічильника нема (B2a)", async () => {
  const page = await page0();
  try {
    for (const view of ["layout", "overview", "flow"]) {
      if (view !== "layout") await page.click(modeBtn(view));
      await page.waitForSelector(pill);
      const first = await page.evaluate(() => document.querySelector("#hud button[data-act]")?.dataset.act);
      assert.equal(first, "agent", `${view}: пілюля першою`);
      assert.equal(await page.locator(pill).getAttribute("aria-label"), await page.evaluate(() => window.__dcT("agTitle")));
      assert.equal(await page.locator('#hud .ds-island__counter, #hud [data-island="count"]').count(), 0, `${view}: окремого лічильника нема (B2a)`);
      assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, `${view}: «+» нема (0.42)`);
      assert.equal(await page.locator(`${pill} [data-am-slot][data-am-key="island"][data-am-size="22"]`).count(), 1);
      assert.equal(await page.locator(`${pill} svg.am`).count(), 1, "марку змонтовано (слот не порожній)");
    }
  } finally { await page.close(); }
});

test("число пілюлі агента: очікують відповіді — першими, інакше відкриті; марка «питає» = чекає відповіді; без правок числа нема (B2a)", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2, { status: "working", replies: [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }] })] }));
  try {
    await page.waitForSelector(tally);
    assert.equal(await page.locator(tally).textContent(), "1", "очікує відповіді лише друга");
    assert.equal(await page.locator(tally).count(), 1, "число одне");
    await page.waitForFunction(() => document.querySelector("#hud .ds-island__mark [data-am-slot]")?.dataset.amState !== "appear", null, { timeout: 8000 });   // вступ 2440 мс
    assert.equal(await page.locator(`${pill} .am-slot[data-am-state="ask"]`).count(), 1, "марка — «питає»");
  } finally { await page.close(); }
  const p2 = await openFlowMode(page0({ edits: [edit("fe_cccccc", 1), edit("fe_dddddd", 2)] }));
  try {
    await p2.waitForSelector(tally);
    assert.equal(await p2.locator(tally).textContent(), "2");
    assert.equal(await p2.locator(askMark).count(), 0, "ніхто не питає: марка не «питає»");
  } finally { await p2.close(); }
  const p3 = await openFlowMode(page0());
  try {
    assert.equal(await p3.locator(askMark).count(), 0);
    assert.equal(await p3.locator(tally).count(), 0, "B2a: без правок числа нема (нуль не малюється); пілюля лишається");
    assert.equal(await p3.locator(counter).count(), 1);
  } finally { await p3.close(); }
});

test("червона крапка `.ds-island__alert` на марці: лише у «Флоу» і лише коли в поточному флоу є недоручені перевірки полотна", async () => {
  rmSync(file("it1", "shots"), { recursive: true, force: true });   // знімки попереднього тесту (його сторінка жила довше за вступ острівця) не мають давати «чужих» перевірок полотна
  const noSignup = FLOW_V3();
  noSignup.flows[0].nodes = noSignup.flows[0].nodes.filter((n) => n.id !== "n3");
  noSignup.flows[0].edges = [{ from: "s", to: "n1" }, { from: "n1", to: "n2" }, { from: "n2", to: "e" }];
  noSignup.flows[0].path = ["s", "n1", "n2", "e"];
  const clean = await openFlowMode(page0());
  try {
    await clean.waitForTimeout(500);
    assert.equal(await clean.locator(`${pill} .ds-island__alert`).count(), 0, "усі сторінки у флоу: перевірок нема");
  } finally { await clean.close(); }
  put("it1", "flow.json", noSignup);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(`${base}/app/`);
    await page.waitForSelector(pill);
    assert.equal(await page.locator(`${pill} .ds-island__alert`).count(), 0, "«Макет»: крапки нема");
    await page.click(modeBtn("flow"));
    await page.waitForSelector(`${pill} .ds-island__alert`);
    await page.click(modeBtn("overview"));
    await page.waitForSelector("#canvas:not([hidden])");
    await page.waitForFunction((sel) => !document.querySelector(sel), `${pill} .ds-island__alert`);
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
    assert.equal(await page.locator(pill).isVisible(), false, "капсула схована на «Задачах»");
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
  const page = await page0({ team: true });                                                  // LT-1: «Коментарі» — частина сценарію, їхній вхід є лише з командним каналом
  try {
    const state = () => page.evaluate(() => ({ agent: !document.getElementById("agent-panel").hidden, cmt: !document.getElementById("cmt-panel").hidden,
      hist: !document.getElementById("hist-panel").hidden, insp: document.body.classList.contains("with-insp"), withAgent: document.body.classList.contains("with-agent") }));
    await openPanel(page);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await openTeamComments(page);
    await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    assert.deepEqual(await state(), { agent: false, cmt: true, hist: false, insp: false, withAgent: false });
    await page.click(counter);                                                               // агент закриває коментарі
    await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await page.click('#hud [data-act="inspector"]');                                         // інспектор закриває агента
    await page.waitForFunction(() => document.getElementById("agent-panel").hidden);
    assert.equal((await state()).insp, true);
    await page.click(counter);                                                               // агент вимикає інспектор
    await page.waitForFunction(() => !document.getElementById("agent-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
    await page.evaluate(() => window.__dcOpenHistory("it1"));                                // історія закриває агента
    await page.waitForSelector("#hist-panel:not([hidden])");
    assert.deepEqual(await state(), { agent: false, cmt: false, hist: true, insp: false, withAgent: false });
    await page.click(counter);                                                               // агент закриває історію
    await page.waitForFunction(() => document.getElementById("hist-panel").hidden);
    assert.deepEqual(await state(), { agent: true, cmt: false, hist: false, insp: false, withAgent: true });
  } finally { await page.close(); }
});

test("у «Флоу»: історія відкривається (її вхід більше не лише для «Макета») і виключна з «Агентом»; кнопка коментарів жива (Т-В10b)", async () => {
  const page = await openFlowMode(page0({ team: true }));                                    // LT-1: кнопка «Коментарі» є лише з командним каналом
  try {
    await openPanel(page);
    assert.equal(await teamCommentsEntryEnabled(page), true);
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.waitForSelector("#hist-panel:not([hidden])");
    assert.equal(await panelOpen(page), false, "історія закрила агента");
    await page.click(counter);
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
    assert.equal(await page.locator(askMark).count(), 0);
    const r = await post("/api/flow-edit-reply", { it: "it1", id: "fe_aaaaaa", status: "working", text: "Це про заголовок?" });
    assert.equal(r.ok, true, JSON.stringify(r));
    await page.evaluate(() => window.__dcPollNow());
    await page.waitForSelector(askMark);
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
    await page.waitForSelector(askMark);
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
    assert.equal(await page.locator(askMark).count(), 0, "картка вже не чекає відповіді: запізніле читання не повернуло стару картину");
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

/* ═══ Т-Б17a: проводка запису — наміри → контролер, ⌘Z, дерево, тости, ↶/↷ і інструменти острівця ═══
   Ключі тостів — єдина мапа `toastKeyFor` (`agErr*`); `__dcLastToast()` віддає ключ останнього. Зміст і журнал читаємо прямо з файлів задачі. */
const intentFile = (it = "it1") => ({ flow: readJson(it, "flow.json"), edits: (() => { try { return readJson(it, "flow-edits.json").edits; } catch { return []; } })() });
const hist = async (it = "it1") => (await (await fetch(`${base}/api/iteration-history?id=${it}`)).json()).entries;
const until = async (fn, ms = 6000) => {
  const t0 = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("until: timeout");
    await new Promise((r) => setTimeout(r, 50));
  }
};
const lastToast = (page) => page.evaluate(() => window.__dcLastToast());
const fvIntent = (page, intent) => page.evaluate((it) => window.__dcFvIntent(it), intent);
const errs = (page) => { const seen = []; page.on("pageerror", (e) => seen.push(String(e))); return seen; };
/** Підпис «Go» видно лише на вибраному ребрі (`n1→n2`, друге в розборі): виділяємо й чекаємо, поки він проявиться. */
const goLabel = async (page) => {
  await page.evaluate(() => window.__dcFvSelect({ type: "edge", id: 1 }));
  const l = page.locator(".fv-lbl", { hasText: "Go" });
  await page.waitForFunction(() => { const e = [...document.querySelectorAll(".fv-lbl")].find((x) => x.textContent.includes("Go")); return !!e && Number(getComputedStyle(e).opacity) > 0.9; });
  return l;
};
const crumbHit = '#flow-head .fv-crumbs b';
/** Файл v1 у «Флоу»: `page0` скидає флоу на FLOW_V3, тож сторінку відкриваємо напряму. */
const openV1 = async (v1) => {
  put("it1", "flow.json", v1);
  for (const n of EDITS) rmSync(file("it1", n), { force: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/app/`);
  await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 15000 });
  await page.click(modeBtn("flow"));
  await page.locator("#flow-head").waitFor();
  return page;
};

test("Б17a-1. новий флоу: «+» → назва → полотно зі Старт/Фініш; flow.json: draft, version 3; журнал: add-flow new; історія: запис flow", async () => {
  const page = await openFlowMode(page0());
  try {
    await page.locator('[data-act="new-flow"]').click();
    await page.locator(".ft-ied-layer .fv-ied input").fill("Реєстрація"); await page.keyboard.press("Enter");
    const { flow, edits } = await until(() => { const f = intentFile(); return f.flow.flows.length === 2 && f; });
    assert.deepEqual([flow.version, flow.flows.at(-1).draft, flow.flows.at(-1).title], [3, true, "Реєстрація"]);
    assert.deepEqual([edits.at(-1).kind, edits.at(-1).status], ["add-flow", "new"]);
    /* Запис в історію ітерації лягає трохи ПІСЛЯ файла намірів — опитуємо до 6 с, а не читаємо раз (флейк: h[0] ще був 'create'). */
    let h = await hist();
    for (const t0 = Date.now(); h[0]?.kind !== "flow" && Date.now() - t0 < 6000; h = await hist()) await new Promise((r) => setTimeout(r, 100));
    assert.equal(h[0].kind, "flow");
    assert.equal(h[0].touchesFlow, true);
    await page.waitForSelector("#flow-root .fv-node");
    assert.equal(await page.locator('#flow-root .fv-node[data-node]').count() >= 2, true, "полотно нового флоу показано (Старт/Фініш)");
    await page.waitForFunction((id) => decodeURIComponent(location.hash).includes(`fl=${id}`), flow.flows.at(-1).id);   // новий флоу відкрито (адреса веде на нього)
  } finally { await page.close(); }
});

test("Б17a-2. підпис стрілки подвійним кліком → label у файлі, правка relabel (prev.value — старий підпис), видима агентові одразу — статус new", async () => {
  const page = await openFlowMode(page0());
  try {
    await (await goLabel(page)).dblclick();
    await page.locator(".fv-ied input").fill("Далі"); await page.locator(".fv-ied input").press("Enter");
    const { flow, edits } = await until(() => { const f = intentFile(); return f.edits.length === 1 && f.flow.flows[0].edges.find((e) => e.el === "go").label === "Далі" && f; });   // журнал пишеться ПЕРЕД змістом: чекаємо на обидва
    assert.equal(flow.flows[0].edges.find((e) => e.el === "go").label, "Далі");
    assert.deepEqual([edits.at(-1).kind, edits.at(-1).prev.value, edits.at(-1).status], ["relabel", "Go", "new"]);
  } finally { await page.close(); }
});

test("Б17a-4. конфлікт: між журналом і змістом агент пише flow.json → зміст лягає на свіже, дописане агентом не втрачено; вузол зник → agErrGone, журнал відкочено", async () => {
  const page = await openFlowMode(page0());
  const seen = errs(page);
  try {
    let first = true;
    await page.route("**/api/flow-save", async (route) => {
      if (first) { first = false; const cur = readJson("it1", "flow.json"); cur.flows.push({ id: "agent-flow", nodes: [], edges: [] }); await post("/api/flow-save", { it: "it1", flow: cur, rev: await revOf("it1") }); }
      await route.continue();
    });
    await (await goLabel(page)).dblclick();
    await page.locator(".fv-ied input").fill("Інше"); await page.locator(".fv-ied input").press("Enter");
    const { flow, edits } = await until(() => { const f = intentFile(); return f.edits.length === 1 && f.flow.flows[0].edges.find((e) => e.el === "go").label === "Інше" && f; });
    assert.deepEqual([flow.flows.some((f) => f.id === "agent-flow"), edits.length], [true, 1], "і дописане агентом, і наша правка");
    await page.unroute("**/api/flow-save");
    let hit = true;
    await page.route("**/api/flow-save", async (route) => {
      if (hit) { hit = false; const cur = readJson("it1", "flow.json"); cur.flows[0].nodes = cur.flows[0].nodes.filter((n) => n.id !== "n2"); await post("/api/flow-save", { it: "it1", flow: cur, rev: await revOf("it1") }); }
      await route.continue();
    });
    const before = intentFile().edits.length;
    const taskReads = [];
    page.on("request", (r) => { if (/\/api\/task(\?|$)/.test(r.url())) taskReads.push(r.url()); });
    await fvIntent(page, { op: "remove-node", flow: "a", node: "n2" });
    assert.equal(intentFile().edits.length, before, "вузол зник між → журнал відкочено");
    assert.ok(taskReads.length >= 1, "«ніколи не губить»: відмова → повна перемальовка (render), вузол стає на місце");
    assert.equal(await lastToast(page), "agErrGone");
    assert.equal(seen.length, 0, "жодного необробленого винятку");
  } finally { await page.close(); }
});

test("Б17a-5. збій журналу: POST /api/flow-edits оборвано → flow.json байт-у-байт той самий, тост agErrLogFailed, полотно на місці", async () => {
  const page = await openFlowMode(page0());
  const seen = errs(page);
  try {
    const before = readFileRaw("it1", "flow.json");
    await page.route("**/api/flow-edits", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
    await (await goLabel(page)).dblclick();
    const taskReads = [];
    page.on("request", (r) => { if (/\/api\/task(\?|$)/.test(r.url())) taskReads.push(r.url()); });
    await page.locator(".fv-ied input").fill("Збій"); await page.locator(".fv-ied input").press("Enter");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrLogFailed");
    await until(() => taskReads.length >= 1);                            // відмова → повна перемальовка
    assert.equal(readFileRaw("it1", "flow.json"), before);
    assert.equal(readJson("it1", "flow.json").flows[0].edges.find((e) => e.el === "go").label, "Go", "підпис стрілки лишився старим");
    assert.equal(seen.length, 0);
  } finally { await page.close(); }
});

test("Б17a-6. ⌘Z скасовує останню правку (зміст→журнал), ⇧⌘Z повертає; після «взято агентом» ⌘Z відмовляє тостом agErrTaken і нічого не пише", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    assert.equal(readJson("it1", "flow.json").flows[0].title, "Нова");
    await page.keyboard.press("Meta+z");
    await until(() => intentFile().edits.length === 0);
    assert.notEqual(readJson("it1", "flow.json").flows[0].title, "Нова");
    await page.keyboard.press("Meta+Shift+z");
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    await post("/api/flow-edit-reply", { it: "it1", id: intentFile().edits[0].id, status: "working" });
    const bytes = readFileRaw("it1", "flow.json");
    await page.keyboard.press("Meta+z");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrTaken");
    assert.equal(readFileRaw("it1", "flow.json"), bytes, "узяту правку не скасовуємо");
  } finally { await page.close(); }
});

test("Б17a-6c. правка вимкнена (журнал нечитний), стек не порожній → ⌘Z, ⇧⌘Z і ↶ нічого не пишуть і мовчать; острівець без ↶ ↷", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => intentFile().edits.length === 1);
    await page.waitForFunction(() => window.__dcFlowUndo()?.canUndo === true);
    put("it1", "flow-edits.json", "{ це не json");                      // журнал нечитний: `editsError` → `flowEditNow() === false`, той самий флоу й scope (стек живий)
    await page.waitForFunction(() => window.__dcPollNow().then(() => window.__dcFlowUndo() === null));
    const writes = [];
    page.on("request", (r) => { if (r.method() === "POST" && /\/api\/(flow-save|flow-edits|flow-restore)/.test(r.url())) writes.push(r.url()); });
    const toast0 = await lastToast(page), bytes = readFileRaw("it1", "flow.json");
    await page.keyboard.press("Meta+z"); await page.keyboard.press("Meta+Shift+z");
    await page.waitForTimeout(500);
    assert.deepEqual(writes, [], "жодного запису");
    assert.equal(await lastToast(page), toast0, "тост не з'явився");
    assert.equal(readFileRaw("it1", "flow.json"), bytes);
    assert.equal(await page.evaluate(() => window.__dcFlowUndo()), null, "правка вимкнена: стану скасування нема");
  } finally { await page.close(); }
});

test("Б17a-6b. стек — на флоу: правка в одному флоу, відкрили інший → ⌘Z нічого не скасовує (чужа правка не скасовується), і повернення не воскрешає стек", async () => {
  const two = FLOW_V3();
  two.flows.push({ id: "b", title: "B", nodes: [{ id: "s2", kind: "start", pos: { col: 0, row: 0 } }, { id: "e2", kind: "end", pos: { col: 1, row: 0 } }], edges: [{ from: "s2", to: "e2" }], path: ["s2", "e2"] });
  put("it1", "flow.json", two);
  const page = await openFlowMode(page0());
  put("it1", "flow.json", two);                                       // page0 скинув на один флоу
  try {
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    await page.locator('.ft-root [data-flow-row="b"]').click();
    await page.waitForFunction(() => /fl=b/.test(decodeURIComponent(location.hash)));
    const bytes = readFileRaw("it1", "flow.json");
    await page.keyboard.press("Meta+z");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrEmpty");
    assert.equal(readFileRaw("it1", "flow.json"), bytes, "чужа правка не скасовується");
    await page.locator('.ft-root [data-flow-row="a"]').click();
    await page.waitForFunction(() => /fl=a/.test(decodeURIComponent(location.hash)));
    await page.keyboard.press("Meta+z");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrEmpty");
    assert.equal(readFileRaw("it1", "flow.json"), bytes, "стек очищено зміною флоу: повернення правки не воскрешає");
  } finally { await page.close(); }
});

test("Б17a-7. «прибрати» власний новий елемент = відкат створення; «прибрати» елемент, якого власник не створював у цій сесії, = removing + remove-node", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "add-screen", flow: "a", from: { node: "n1", state: null }, side: "B", pageId: null, name: "Нова тема" });
    const id = await until(() => intentFile().flow.flows[0].nodes.find((n) => n.draft)?.id);
    await fvIntent(page, { op: "remove-node", flow: "a", node: id });
    await until(() => intentFile().edits.length === 0);
    await fvIntent(page, { op: "remove-node", flow: "a", node: "n1" });
    await until(() => intentFile().edits.length === 1 && readJson("it1", "flow.json").flows[0].nodes.find((n) => n.id === "n1").removing === true);
    assert.deepEqual([intentFile().edits[0].kind, readJson("it1", "flow.json").flows[0].nodes.find((n) => n.id === "n1").removing], ["remove-node", true]);
  } finally { await page.close(); }
});

test("Б17a-8. файл v1: edit=false — порту «+» нема, причина в заголовку; жодний змістовий жест файл не змінює; порожній v1 — теж", async () => {
  for (const v1 of [{ flows: [{ id: "a", nodes: [{ id: "n1", page: "welcome" }, { id: "n2", page: "home" }], edges: [{ from: "n1", to: "n2" }] }] }, { flows: [] }]) {
    const page = await openV1(v1);
    try {
      assert.equal(await page.locator(".fv-port").count(), 0);
      assert.equal((await page.locator("#flow-head .fv-why").innerText()).trim(), await page.evaluate(() => window.__dcT("fxV1Why")), "причина в заголовку");
      assert.equal(await page.locator('[data-act="new-flow"], #isl-tools [data-act="fxtool"], #isl-tools [data-act="undo"]').count(), 0, "ні «+», ні інструментів, ні ↶");
      const before = readFileRaw("it1", "flow.json");
      await page.keyboard.press("Meta+z"); await page.keyboard.press("F2"); await page.keyboard.press("Delete");
      await fvIntent(page, { op: "add-flow", parent: null, title: "X" });
      assert.equal(await lastToast(page), "agErrV1");
      assert.equal(readFileRaw("it1", "flow.json"), before, "жодного запису змісту на v1");
      assert.equal(existsSync(file("it1", "flow-edits.json")), false, "і журналу");
    } finally { await page.close(); put("it1", "flow.json", FLOW_V3()); }
  }
});

test("Б17a-9. вхід у панель є в усіх видах; інструментів і ↶ ↷ поза «Флоу» нема; ⌘Z поза «Флоу» нічого не робить", async () => {
  const p2 = await page0();
  try {
    await openFlowMode(p2);
    await fvIntent(p2, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    for (const view of ["overview", "layout"]) {
      await p2.click(modeBtn(view));
      await p2.waitForFunction(() => !document.querySelector('#isl-tools [data-act="fxtool"]'));
      assert.equal(await p2.locator(counter).count(), 1, `${view}: вхід у панель є (лічильник)`);
      assert.equal(await p2.locator('#isl-tools [data-act="fxtool"], #isl-tools [data-act="undo"], #isl-tools [data-act="redo"]').count(), 0, `${view}: інструментів і ↶ ↷ нема`);
      const bytes = readFileRaw("it1", "flow.json");
      await p2.keyboard.press("Meta+z"); await p2.waitForTimeout(300);
      assert.equal(readFileRaw("it1", "flow.json"), bytes, `${view}: ⌘Z нічого не робить`);
    }
  } finally { await p2.close(); }
});

test("Б17a-10. подвійний клік по назві флоу в крихтах → поле → rename-flow", async () => {
  const page = await openFlowMode(page0());
  try {
    await page.locator(crumbHit).last().dblclick();
    await page.locator(".ft-ied-layer .fv-ied input").first().fill("Інша назва"); await page.keyboard.press("Enter");
    await until(() => intentFile().edits.length === 1 && readJson("it1", "flow.json").flows[0].title === "Інша назва");
    assert.deepEqual([intentFile().edits.at(-1).kind, readJson("it1", "flow.json").flows[0].title], ["rename-flow", "Інша назва"]);
  } finally { await page.close(); }
});

test("Б17a-10a. «⋯» → «Прибрати» поточного вкладеного флоу: відкривається батько; власний щойно створений — відкат створення", async () => {
  const nested = FLOW_V3();
  nested.flows.push({ id: "b", title: "B", parent: "a", nodes: [{ id: "s2", kind: "start", pos: { col: 0, row: 0 } }, { id: "e2", kind: "end", pos: { col: 1, row: 0 } }], edges: [{ from: "s2", to: "e2" }], path: ["s2", "e2"] });
  const page = await openFlowMode(page0());
  put("it1", "flow.json", nested);
  try {
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await page.locator('.ft-root [data-flow-row="b"]').click();
    await page.waitForFunction(() => /fl=b/.test(decodeURIComponent(location.hash)));
    await page.locator('.ft-root [data-flow-row="b"]').hover();
    await page.locator('.ft-root [data-flow-row="b"] [data-act="menu"]').click();
    await page.locator('.ft-menu [data-act="remove"]').click();
    await until(() => intentFile().edits.some((e) => e.kind === "remove-flow"));
    await page.waitForFunction(() => /fl=a/.test(decodeURIComponent(location.hash)), null, { timeout: 6000 });
    assert.equal(intentFile().flow.flows.find((f) => f.id === "b").removing, true, "чужий для сесії флоу — лише позначка removing");
  } finally { await page.close(); }
});

test("Б17a-10b. перетягування вузла → node-layout через контролер: pos змінено БЕЗ запису в журнал і в історію; ⌘Z повертає pos, ⇧⌘Z знову", async () => {
  const page = await openFlowMode(page0());
  try {
    const histBefore = (await hist()).length;
    const pos = () => readJson("it1", "flow.json").flows[0].nodes.find((n) => n.id === "n1").pos;
    const box = await page.locator('.fv-node[data-node="n1"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 8 + 220, { steps: 10 }); await page.mouse.up();
    const moved = await until(() => { const p = pos(); return (p.col !== 1 || p.row !== 0) && p; });
    assert.equal(intentFile().edits.length, 0, "розкладка журналу не створює");
    assert.equal((await hist()).length, histBefore, "і запису в історію ітерації");
    await page.keyboard.press("Meta+z");
    await until(() => { const p = pos(); return p.col === 1 && p.row === 0; });
    await page.keyboard.press("Meta+Shift+z");
    await until(() => { const p = pos(); return p.col === moved.col && p.row === moved.row; });
  } finally { await page.close(); }
});

test("Б17a-10b2. розкладка на v1: pos пишеться без `version` і без журналу", async () => {
  const v1 = { flows: [{ id: "a", title: "A", nodes: [{ id: "n1", page: "welcome" }, { id: "n2", page: "home" }], edges: [{ from: "n1", to: "n2" }] }] };
  const page = await openV1(v1);
  try {
    await page.waitForSelector("#flow-root .fv-node");
    const box = await page.locator('.fv-node[data-node="n1"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 8 + 450, { steps: 10 }); await page.mouse.up();
    const saved = await until(() => { const f = readJson("it1", "flow.json"); return f.flows[0].nodes.find((n) => n.id === "n1").pos && f; });
    assert.equal(saved.version, undefined, "формат не піднято");
    assert.equal(existsSync(file("it1", "flow-edits.json")), false);
  } finally { await page.close(); put("it1", "flow.json", FLOW_V3()); }
});

test("Б17a-10c. видалення власної чернетки → ⌘Z повертає елемент і запис журналу (ті самі id і n) без запису в історію; ⇧⌘Z видаляє знову", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "add-screen", flow: "a", from: { node: "n1", state: null }, side: "B", pageId: null, name: "Нова тема" });
    const id = await until(() => intentFile().flow.flows[0].nodes.find((n) => n.draft)?.id);
    const rec = intentFile().edits[0];
    await fvIntent(page, { op: "remove-node", flow: "a", node: id });
    await until(() => intentFile().edits.length === 0);
    const n = (await hist()).length;
    await page.keyboard.press("Meta+z");
    const back = await until(() => { const f = intentFile(); return f.edits.length === 1 && f; });
    assert.deepEqual([back.edits.map((e) => [e.id, e.n]), back.flow.flows[0].nodes.some((x) => x.id === id)], [[[rec.id, rec.n]], true], "елемент і запис — ті самі");
    assert.equal((await hist()).length, n, "відновлення без коміту в історію");
    await page.keyboard.press("Meta+Shift+z");
    await until(() => intentFile().edits.length === 0 && !intentFile().flow.flows[0].nodes.some((x) => x.id === id));
  } finally { await page.close(); }
});

test("Б17a-10d. «Не прибирати» (I-11): прибрали елемент, якого власник не створював у сесії → виділити → «Не прибирати» → запис зник, removing знято; після «взято агентом» кнопки нема", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "remove-node", flow: "a", node: "n3" });
    await until(() => intentFile().edits.length === 1 && intentFile().flow.flows[0].nodes.find((n) => n.id === "n3").removing === true);
    await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n3" }));
    await page.locator('.fv-act [data-act="unremove"]').click();
    await until(() => intentFile().edits.length === 0);
    assert.equal(intentFile().flow.flows[0].nodes.find((n) => n.id === "n3").removing, undefined, "запис скасовано, позначку знято");
    await fvIntent(page, { op: "remove-node", flow: "a", node: "n3" });
    await until(() => intentFile().edits.length === 1);
    await post("/api/flow-edit-reply", { it: "it1", id: intentFile().edits[0].id, status: "working" });
    await page.evaluate(() => window.__dcPollNow()); await page.waitForTimeout(400);
    await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n3" }));
    assert.equal(await page.locator('.fv-act [data-act="unremove"], .fv-act [data-act="remove"]').count(), 0, "узяту правку повертають лише історією");
  } finally { await page.close(); }
});

/* ═══ Острівець: інструменти V S D A і ↶/↷ ═══ */
const tool = (v) => `#isl-tools [data-act="fxtool"][data-val="${v}"]`;

test("Б17a-11. острівець «Флоу»: порядок [пілюля] | V S D A | … | C | баг; назви й підказки з i18n", async () => {
  const page = await openFlowMode(page0({ team: true }));                                    // LT-1: у порядку є «C» (кнопка «Коментарі») — лише з командним каналом
  try {
    const order = await page.evaluate(() => [...document.querySelectorAll("#hud button[data-act]")].map((b) => b.dataset.act + (b.dataset.val ? `:${b.dataset.val}` : "")));
    /* B2b: кнопка групи «Коментарі» (`cmtaim`) є на кожній задачі; вона й є «C» порядку */
    assert.deepEqual(order.filter((x) => x !== "cmtaim" && x !== "feedback"), ["agent", "fxtool:select", "fxtool:hand", "fxtool:screen", "fxtool:decision", "fxtool:transition"]);
    assert.ok(order.indexOf("cmtaim") > order.indexOf("fxtool:transition") && order.indexOf("agent") === 0 && order.indexOf("agent") < order.indexOf("fxtool:select"), `порядок: [пілюля] | V H S D A | C | баг: ${order}`);
    for (const [v, key] of [["select", "fxToolSelect"], ["hand", "fgToolHand"], ["screen", "fxToolScreen"], ["decision", "fxToolDecision"], ["transition", "fxToolTransition"]]) {
      const want = await page.evaluate((k) => window.__dcT(k), key);
      /* LT-1: з e7919ce0 `aria-label` — назва БЕЗ клавіші (клавішу читає `aria-keyshortcuts`, інакше читач скаже її двічі; `nameFor` в `island.js`); сама клавіша — в підказці ДС нижче. Раніше цей рядок не доходив: сценарій падав на порядку острівця. */
      assert.equal(await page.locator(tool(v)).getAttribute("aria-label"), want.replace(/ · \S{1,3}$/u, ""));
      const tip = await page.locator(tool(v)).evaluate((b) => [b.getAttribute("data-tip"), b.getAttribute("data-tip-kbd")].filter(Boolean).join(" · "));
      assert.equal(tip, want, "підказка ДС: назва й клавіша (data-tip + data-tip-kbd) дають той самий рядок");
      assert.equal(await page.locator(tool(v)).getAttribute("title"), null, "native title нема: дві підказки разом не бувають");
    }
  } finally { await page.close(); }
});

test("Б17a-12. кнопки інструментів викликають setTool і синхронні з ним: клік → aria-pressed і курсор стадії; клавіші S/Esc теж оновлюють острівець", async () => {
  const page = await openFlowMode(page0());
  try {
    assert.equal(await page.locator(tool("select")).getAttribute("aria-pressed"), "true");
    await page.locator(tool("screen")).click();
    await page.waitForSelector(".fv-stage.fv-tool-screen");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#isl-tools [data-act="fxtool"]')].map((b) => b.getAttribute("aria-pressed"))), ["false", "false", "true", "false", "false"]);
    await page.locator(tool("decision")).click();
    await page.waitForSelector(".fv-stage.fv-tool-decision");
    assert.equal(await page.locator(".fv-stage.fv-tool-screen").count(), 0);
    await page.locator(tool("select")).click();
    await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="select"]').getAttribute("aria-pressed") === "true");
    assert.equal(await page.locator(".fv-stage.fv-tool-decision, .fv-stage.fv-tool-screen").count(), 0);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press("a");
    await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="transition"]').getAttribute("aria-pressed") === "true");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="select"]').getAttribute("aria-pressed") === "true");
  } finally { await page.close(); }
});

test("Б17a-13. ↶/↷ → ⌘Z/⇧⌘Z: стан стеків і дії", async () => {
  const page = await openFlowMode(page0());
  try {
    assert.deepEqual(await page.evaluate(() => { const u = window.__dcFlowUndo(); return [!u.canUndo, !u.canRedo]; }), [true, true], "порожній стек");
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    await page.waitForFunction(() => window.__dcFlowUndo().canUndo);
    assert.equal(await page.evaluate(() => window.__dcFlowUndo().canRedo), false, "повторювати нічого");
    await page.keyboard.press("ControlOrMeta+z");
    await until(() => intentFile().edits.length === 0);
    await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return !u.canUndo && u.canRedo; });
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    await page.waitForFunction(() => { const u = window.__dcFlowUndo(); return u.canUndo && !u.canRedo; });
    await page.keyboard.press("ControlOrMeta+z");
    await until(() => intentFile().edits.length === 0);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова", 6000);
    assert.equal(intentFile().edits.length, 1, "⇧⌘Z повертає (redo), а не скасовує");
  } finally { await page.close(); }
});

test("Б17a-14. ⌘Z не діє в полі вводу (вбудоване скасування лишається) і під час відкритого поля правки на полотні", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    await (await goLabel(page)).dblclick();
    await page.locator(".fv-ied input").waitFor();
    const bytes = readFileRaw("it1", "flow.json");
    await page.keyboard.press("Meta+z"); await page.waitForTimeout(400);
    assert.equal(readFileRaw("it1", "flow.json"), bytes, "у полі правки ⌘Z — рідне");
    assert.equal(readJson("it1", "flow.json").flows[0].title, "Нова");
  } finally { await page.close(); }
});

test("Б17a-14b. keysEnabled: повторне (утримання) натискання ⌘Z не скасовує; одиночне — скасовує", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    await until(() => readJson("it1", "flow.json").flows[0].title === "Нова");
    const bytes = readFileRaw("it1", "flow.json");
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, repeat: true, bubbles: true, cancelable: true })));
    await page.waitForTimeout(400);
    assert.equal(readFileRaw("it1", "flow.json"), bytes, "повтор клавіші (keysEnabled → false) не перехоплюється");
    await page.keyboard.press("Meta+z");
    await until(() => readJson("it1", "flow.json").flows[0].title !== "Нова");
  } finally { await page.close(); }
});

test("Б17a-15. жест без змін (no-change): тосту нема, повної перемальовки нема, вибір на полотні живий", async () => {
  const page = await openFlowMode(page0());
  try {
    await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
    const taskReads = [];
    page.on("request", (r) => { if (/\/api\/task(\?|$)/.test(r.url())) taskReads.push(r.url()); });
    const toast0 = await lastToast(page);
    const res = await fvIntent(page, { op: "rename-flow", flow: "a", title: "A" });            // та сама назва
    assert.deepEqual([res.ok, res.reason], [false, "no-change"]);
    await page.waitForTimeout(400);
    assert.deepEqual(taskReads, [], "перемальовки (render → /api/task) нема");
    assert.deepEqual(await page.evaluate(() => window.__dcFvSelection()), { type: "node", id: "n1" }, "вибір пережив жест");
    assert.equal(await lastToast(page), toast0, "тихо");
    assert.equal(intentFile().edits.length, 0);
  } finally { await page.close(); }
});

test("Б17a-16. збій у фокусі після успішного запису (панель кидає) не дає необробленого винятку, а намір повертає результат", async () => {
  const page = await openFlowMode(page0());
  const seen = errs(page);
  try {
    await page.evaluate(() => {
      const r = document.querySelector("#pages-panel .ft-root");
      if (!r) throw new Error("нема панелі дерева");
      const orig = r.querySelectorAll.bind(r);
      r.querySelectorAll = (q) => { if (q === "[data-layer-ref]") throw new Error("boom: панель"); return orig(q); };   // кидає лише `setPanelHighlight` (з `focusAfter`); решта малювання — як є
    });
    const res = await fvIntent(page, { op: "add-screen", flow: "a", from: { node: "n1", state: null }, side: "B", pageId: null, name: "Нова тема" });
    assert.equal(res.ok, true, "запис пройшов, фокус — косметика");
    await until(() => intentFile().flow.flows[0].nodes.some((n) => n.draft));
    await page.waitForTimeout(300);
    assert.deepEqual(seen, [], "жодного pageerror/unhandledrejection");
  } finally { await page.close(); }
});

test("Б17a-17. перший подвійний клік по екрану в правному флоу лише веде камеру (фокус), «Макет» не відкривається; другий — відкриває «Макет»", async () => {
  const page = await openFlowMode(page0());
  try {
    const layoutOn = async () => (await page.locator(modeBtn("layout")).getAttribute("aria-pressed")) === "true";
    const settle = async () => {                                                                    // камера стала: рамка вузла не міняється кілька кадрів поспіль
      let last = "", n = 0;
      while (n < 8) { const b = await page.locator('#flow-root .fv-node[data-node="n2"]').boundingBox(); const c = JSON.stringify(b); n = c === last ? n + 1 : 0; last = c; await page.waitForTimeout(40); }
    };
    const centre = async () => { const b = await page.locator('#flow-root .fv-node[data-node="n2"]').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    let [x, y] = await centre();
    await page.mouse.dblclick(x, y);
    await settle();
    assert.equal(await layoutOn(), false, "перший подвійний клік лише фокусує");
    [x, y] = await centre();
    await page.mouse.dblclick(x, y);
    await page.waitForFunction(() => document.querySelector('#bar [data-act="mode"][data-val="layout"]').getAttribute("aria-pressed") === "true");
    await page.waitForFunction(() => /p=home/.test(location.hash));
  } finally { await page.close(); }
});

/* ═══ Т-Б17b: оболонка — відповіді в гілці, «Показати», повернення флоу з історії ═══
   Панельні події — через ті самі глобали й справжні кліки/Enter; повернення — двокрокова кнопка в панелі історії (`#hist-panel`). */
const openCard = async (page, id) => { await page.locator(`#agent-panel [data-it="${id}"] .ag-hd`).click(); await page.waitForSelector(`#agent-panel [data-it="${id}"] [data-rep]`); };
const histEntries = async (it = "it1") => (await (await fetch(`${base}/api/iteration-history?id=${it}`)).json()).entries;
const twoFlows = () => { const f = FLOW_V3(); f.flows.push({ id: "b", title: "B", nodes: [{ id: "s2", kind: "start", pos: { col: 0, row: 0 } }, { id: "nb", page: "home", pos: { col: 1, row: 0 } }, { id: "e2", kind: "end", pos: { col: 2, row: 0 } }], edges: [{ from: "s2", to: "nb" }, { from: "nb", to: "e2" }], path: ["s2", "nb", "e2"] }); return f; };

test("Б17b-11. агент питає (inbox reply) → власник відповідає fe-reply → в журналі гілка з двох відповідей, статус не змінився; відповідь агента, що зʼявилась між, не втрачена", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    const id = await until(() => intentFile().edits[0]?.id);
    await post("/api/flow-edit-reply", { it: "it1", id, text: "Прибрати й крок?" });                    // агент питає: ревізія на сервері зсунулась, оболонка ще не знає
    await page.evaluate((i) => window.__dcFePanel({ type: "fe-reply", id: i, text: "Так, прибрати" }), id);
    await until(() => intentFile().edits[0].replies.length === 2).catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(intentFile().edits)}`); });
    const e = intentFile().edits[0];
    assert.deepEqual(e.replies.map((r) => [r.agent === true, r.text]), [[true, "Прибрати й крок?"], [false, "Так, прибрати"]]);
    assert.equal(e.status, "new");
    assert.equal(e.replies[1].author, "owner", "без імені в профілі зберігається нейтральне службове слово, а не локалізований «Ви»");
  } finally { await page.close(); }
});

test("Б17b-11b. відповідь мишею й клавіатурою: картка → поле ДС → Enter; і кнопка «Надіслати»; Shift+Enter не надсилає", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1, { why: "Причина" })] }));   // без `why` перший текст — це «чому» (fe-why), а не відповідь
  try {
    await openPanel(page);
    await openCard(page, "fe_aaaaaa");
    const ta = page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta');
    await ta.fill("Перша");
    await page.keyboard.press("Shift+Enter");
    await page.waitForTimeout(250);
    assert.equal(readJson("it1", "flow-edits.json").edits[0].replies.length, 0, "Shift+Enter — перенос рядка, не надсилання");
    await ta.fill("Перша");
    await page.keyboard.press("Enter");
    await until(() => readJson("it1", "flow-edits.json").edits[0].replies.length === 1);
    assert.equal(readJson("it1", "flow-edits.json").edits[0].replies[0].text, "Перша");
    assert.equal(readJson("it1", "flow-edits.json").edits[0].status, "new");
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').fill("Друга");
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-reply-act="send"]').click();
    await until(() => readJson("it1", "flow-edits.json").edits[0].replies.length === 2);
    assert.deepEqual(readJson("it1", "flow-edits.json").edits[0].replies.map((r) => r.text), ["Перша", "Друга"]);
  } finally { await page.close(); }
});

test("Б17b-11c. відповідь не вдалась (задовгий текст): чернетка лишається в полі, тост agErrBadReply, у журналі нічого", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1, { why: "Причина" })] }));
  try {
    await openPanel(page);
    await openCard(page, "fe_aaaaaa");
    const long = "я".repeat(4001);
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').fill(long);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrBadReply");
    assert.equal(await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').inputValue(), long, "текст не пропав");
    assert.equal(readJson("it1", "flow-edits.json").edits[0].replies.length, 0);
  } finally { await page.close(); }
});

test("Б17b-12. «Показати»: правка зі зниклою ціллю → запис і файл не змінено, без винятків; з існуючою — полотно веде до вузла", async () => {
  const page = await openFlowMode(page0());
  const bad = errs(page);
  try {
    await fvIntent(page, { op: "relabel", flow: "a", target: { node: "n1" }, field: "label", value: "Вітання" });
    const id = await until(() => intentFile().edits[0]?.id);
    const bytes = readFileRaw("it1", "flow-edits.json");
    await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n3" }));
    await page.evaluate((i) => window.__dcFePanel({ type: "fe-show", id: i, item: { flow: "a", nodes: ["n1"], edge: null } }), id);
    await page.waitForFunction(() => { const s = window.__dcFvSelection(); return !!s && s.id === "n1"; });
    put("it1", "flow.json", { ...readJson("it1", "flow.json"), flows: [{ id: "a", title: "A", nodes: [], edges: [] }] });
    const gone = await page.evaluate(() => window.__dcT("agErrGone"));
    const clearToast = () => page.evaluate(() => { const el = document.getElementById("cv-toast"); if (el) el.textContent = ""; });
    const toastIs = (txt) => page.waitForFunction((x) => (document.getElementById("cv-toast") || {}).textContent === x, txt);
    await clearToast();
    await page.evaluate(() => window.__dcFePanel({ type: "fe-show", id: "x", item: { flow: "zzz", nodes: ["n1"], edge: null } }));
    await toastIs(gone);                                                   // флоу зникло → «Цього запису вже немає»
    await clearToast();
    await page.evaluate(() => window.__dcFePanel({ type: "fe-show", id: "y", item: { flow: "a", nodes: ["ghost"], edge: null } }));
    await toastIs(gone);                                                   // вузол зник → той самий тост, не мовчання
    await page.waitForTimeout(300);
    assert.equal(readFileRaw("it1", "flow-edits.json"), bytes, "журнал не чіпали");
    assert.deepEqual(bad, [], "зникла ціль — не виняток");
  } finally { await page.close(); }
});

test("Б17b-12b. клік по картці з іншого флоу: флоу відкрито (хеш fl=b), вузол цілі виділено; з «Огляду» — теж перехід у «Флоу»", async () => {
  put("it1", "flow.json", twoFlows());
  const e = edit("fe_bbbbbb", 1, { flow: "b", target: { node: "nb", field: "label", next: "Х" }, prev: { value: "home" } });
  const page = await page0({ edits: [e] });
  put("it1", "flow.json", twoFlows());
  try {
    await page.reload();
    await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 15000 });
    await page.click(modeBtn("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    await page.locator('.ft-root [data-flow-row="a"]').click();
    await page.waitForFunction(() => /fl=a/.test(decodeURIComponent(location.hash)));
    await openPanel(page);
    await page.locator('#agent-panel [data-it="fe_bbbbbb"] .ag-hd').click();
    await page.waitForFunction(() => /fl=b/.test(decodeURIComponent(location.hash)));
    await page.waitForFunction(() => { const s = window.__dcFvSelection(); return !!s && s.id === "nb"; });
    await page.click(modeBtn("overview"));
    await page.waitForSelector("#canvas:not([hidden])");
    await page.locator('#agent-panel [data-it="fe_bbbbbb"] .ag-t').click();   // розгорнута картка: клік по заголовку згортає, тож розгортаємо наново
    await page.locator('#agent-panel [data-it="fe_bbbbbb"] .ag-t').click();
    await page.waitForSelector("#flow-root .fv-node");
    await page.waitForFunction(() => { const s = window.__dcFvSelection(); return !!s && s.id === "nb"; });
  } finally { await page.close(); }
});

test("Б17b-13b. годинник `.ag-ib[data-hist]` відкриває історію ітерації у «Флоу»; панель агента поступається", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1, { status: "working" })] }));
  try {
    await openPanel(page);
    await page.locator('#agent-panel [data-it="fe_aaaaaa"]').hover();
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] .ag-ib[data-hist]').click();
    await page.waitForSelector("#hist-panel:not([hidden])");
    assert.equal(await page.evaluate(() => document.body.classList.contains("with-hist")), true);
    assert.equal(await panelOpen(page), false, "права панель одна");
  } finally { await page.close(); }
});

test("Б17b-undo. ↶ картки: глибина 1 → ctl.undo (запис і зміст зникають); >1 → тост agUndoDepth, нічого не пишеться; 0 (не з цієї сесії) → dropEdit", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Перша" });
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Друга" });
    const [first, second] = await until(() => (intentFile().edits.length === 2 && intentFile().flow.flows[0].title === "Друга" ? intentFile().edits.map((e) => e.id) : null));
    await openPanel(page);
    const bytes = [readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")];
    await page.locator(`#agent-panel [data-it="${first}"]`).hover();
    await page.locator(`#agent-panel [data-undo="${first}"]`).click();
    await page.waitForFunction(() => window.__dcLastToast() === "agUndoDepth");
    assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], bytes, "глибше за верхню — лише тост");
    await page.locator(`#agent-panel [data-it="${second}"]`).hover();
    await page.locator(`#agent-panel [data-undo="${second}"]`).click();
    await until(() => intentFile().edits.length === 1);
    assert.equal(intentFile().flow.flows[0].title, "Перша");
    await page.waitForFunction(() => window.__dcFlowUndo().canRedo);       // це був ctl.undo, а не dropEdit: скасоване можна повернути (↷)
    await page.reload();
    await page.waitForSelector("#flow-root .fv-node");
    await openPanel(page);
    await page.locator(`#agent-panel [data-it="${first}"]`).hover();
    await page.locator(`#agent-panel [data-undo="${first}"]`).click();                         // нове завантаження: стека нема → dropEdit
    await until(() => intentFile().edits.length === 0);
  } finally { await page.close(); }
});

/* ── повернення флоу з історії ── */
const untilA = async (fn, ms = 6000) => { const t0 = Date.now(); for (;;) { if (await fn().catch(() => false)) return true; if (Date.now() - t0 > ms) throw new Error("untilA: timeout"); await new Promise((r) => setTimeout(r, 50)); } };
/** Перейменування флоу → sha НОВОГО запису `flow` (відсікаємо вже відомі): історія — один git на весь файл, тож «найновіший flow-запис» залежить від порядку тестів. */
const stepSha = async (page, title) => {
  const known = new Set((await histEntries()).map((e) => e.sha));
  await fvIntent(page, { op: "rename-flow", flow: "a", title });
  await untilA(async () => (await histEntries()).some((e) => e.kind === "flow" && e.touchesFlow && !known.has(e.sha)));
  return (await histEntries()).find((e) => e.kind === "flow" && e.touchesFlow && !known.has(e.sha)).sha;
};

test("Б17b-hist-fresh. відкрита історія оновлюється після запису з полотна: ⌘Z додає запис у список без повторного відкриття панелі", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: `Свіжа ${++stepNo}` });
    await untilA(async () => (await histEntries()).some((e) => e.kind === "flow" && e.touchesFlow));
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.waitForSelector("#hist-panel:not([hidden]) [data-act=\"flow-restore\"]");
    const before = await histEntries();
    const btns = () => page.locator('#hist-panel [data-act="flow-restore"]').count();
    const n0 = await btns();
    await page.locator("#flow-root .fv-node").first().click();     // фокус на полотні, історія лишається відкритою
    await page.keyboard.press("Meta+z");
    await untilA(async () => (await histEntries()).length > before.length);
    await page.waitForFunction((n) => document.querySelectorAll('#hist-panel [data-act="flow-restore"]').length !== n, n0);   // без повторного відкриття
    assert.equal(await page.locator("#hist-panel:not([hidden])").count(), 1, "панель лишилась відкритою");
  } finally { await page.close(); }
});

test("Б17b-13. повернення з історії: двокрокова кнопка → flow.json = стан ПІСЛЯ вибраного запису; журнал: note з target.restore, new без цілі зникли, working лишились; з'являється запис flow-restore; тост agRestored", async () => {
  const page = await openFlowMode(page0());
  try {
    const first = `Перша ${++stepNo}`;
    const sha = await stepSha(page, first);               // sha САМЕ цього кроку (а не найновіший запис flow: історія — один git на файл)
    await fvIntent(page, { op: "add-screen", flow: "a", from: { node: "n1", state: null }, side: "B", pageId: null, name: "Нова тема" });   // його вузла в точці «Перша» ще нема → осиротіла new
    await until(() => intentFile().edits.length === 2 && intentFile().flow.flows[0].nodes.some((n) => n.draft));
    assert.equal(intentFile().edits[0].target.next, first);
    await post("/api/flow-edit-reply", { it: "it1", id: intentFile().edits[0].id, status: "working" });
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    const btn = page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`);
    await btn.waitFor();
    await btn.click();
    assert.equal(await btn.isHidden(), true, "кнопка ховається на час питання");
    assert.equal(await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${sha}"]`).isVisible(), true);
    await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${sha}"]`).click();
    await until(() => readJson("it1", "flow.json").flows[0].title === first);
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored");
    const edits = intentFile().edits;
    const note = edits.find((e) => e.kind === "note" && e.target.restore);
    assert.equal(note.target.restore.sha, sha);
    assert.ok(edits.some((e) => e.target?.next === first && e.status === "working"), "взята лишилась");
    assert.ok(!edits.some((e) => e.kind === "add-screen"), "new без цілі зникла");
    await page.waitForSelector('#hist-panel .hist-t:has-text("повернуто"), #hist-panel .hist-t:has-text("returned")');
    assert.equal((await histEntries())[0].kind, "flow-restore");
    assert.equal(await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`).first().isVisible(), true, "панель оновилась: кнопка знову на місці, питання нема");
    assert.equal(await page.evaluate((t) => document.querySelector("#flow-head")?.textContent.includes(t), first), true, "полотно перемальоване з поверненим флоу");
  } finally { await page.close(); }
});

test("Б17b-13a. «Ні» повертає кнопку; без підтвердження файли не змінюються", async () => {
  const page = await openFlowMode(page0());
  try {
    const first = `Перша ${++stepNo}`;
    const sha = await stepSha(page, first);               // sha САМЕ цього кроку (а не найновіший запис flow: історія — один git на файл)
    await fvIntent(page, { op: "rename-flow", flow: "a", title: `Друга ${stepNo}` });
    await until(() => intentFile().edits.length === 2);
    const bytes = [readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")];
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    const btn = page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`);
    await btn.click();
    await page.locator(`#hist-panel [data-act="flow-restore-cancel"][data-sha="${sha}"]`).click();
    assert.equal(await btn.isVisible(), true);
    assert.equal(await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${sha}"]`).isHidden(), true);
    await page.waitForTimeout(300);
    assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], bytes);
  } finally { await page.close(); }
});

test("Б17b-14. повернення на v1 поверх v3 — відмова downgrade: файл і журнал не змінено, тост agErrDowngrade, питання не висить", async () => {
  const p0 = page0();
  const v1sha = commitRawFlow("it1", { flows: [{ id: "a", title: "A", nodes: [], edges: [] }] });
  commitRawFlow("it1", FLOW_V3());
  const page = await openFlowMode(p0);
  try {
    const jr = () => (existsSync(file("it1", "flow-edits.json")) ? readFileRaw("it1", "flow-edits.json") : null);
    const bytes = [readFileRaw("it1", "flow.json"), jr()];
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${v1sha}"]`).click();
    await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${v1sha}"]`).click();
    await page.waitForFunction(() => window.__dcLastToast() === "agErrDowngrade");
    assert.deepEqual([readFileRaw("it1", "flow.json"), jr()], bytes);
    await page.waitForFunction((s) => { const b = document.querySelector(`#hist-panel [data-act="flow-restore"][data-sha="${s}"]`); return !!b && !b.hidden && b.offsetParent !== null; }, v1sha);
    assert.equal(await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${v1sha}"]`).isHidden(), true, "питання не висить");
  } finally { await page.close(); }
});

test("Б17b-14b. точка без флоу (404 sha-not-found) → тост agErrNoFlowAtPoint, питання не висить, файли не змінено", async () => {
  const page = await openFlowMode(page0());
  try {
    const first = `Перша ${++stepNo}`;
    const sha = await stepSha(page, first);               // sha САМЕ цього кроку (а не найновіший запис flow: історія — один git на файл)
    const bytes = [readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")];
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`).click();
    await page.evaluate((s) => { for (const b of document.querySelectorAll(`#hist-panel [data-sha="${s}"]`)) b.dataset.sha = "deadbeefdeadbeef"; }, sha);   // sha, якого в історії нема
    await page.locator('#hist-panel [data-act="flow-restore-confirm"][data-sha="deadbeefdeadbeef"]').click();
    await page.waitForFunction(() => window.__dcLastToast() === "agErrNoFlowAtPoint");
    assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], bytes);
    await page.waitForFunction(() => { const a = document.querySelector('#hist-panel [data-act="flow-restore-confirm"][data-sha="deadbeefdeadbeef"]'); return !a || a.closest(".hist-fr-ask").hidden; });
  } finally { await page.close(); }
});

test("Б17b-14c. повернення очищує стек ⌘Z: після нього ⌘Z нічого не скасовує (agErrEmpty)", async () => {
  const page = await openFlowMode(page0());
  try {
    const first = `Перша ${++stepNo}`;
    const sha = await stepSha(page, first);               // sha САМЕ цього кроку (а не найновіший запис flow: історія — один git на файл)
    await fvIntent(page, { op: "rename-flow", flow: "a", title: `Друга ${stepNo}` });
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`).click();
    await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${sha}"]`).click();
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored");
    const bytes = readFileRaw("it1", "flow.json");
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.keyboard.press("Meta+z");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrEmpty");
    assert.equal(readFileRaw("it1", "flow.json"), bytes);
  } finally { await page.close(); }
});

test("Б17b-14d. повернення відмовило, а історію перечитати не вдалось: питання все одно знято, кнопка на місці", async () => {
  const page = await openFlowMode(page0());
  try {
    const sha = await stepSha(page, `Перша ${++stepNo}`);
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${sha}"]`).click();
    await page.evaluate((s) => { for (const b of document.querySelectorAll(`#hist-panel [data-sha="${s}"]`)) b.dataset.sha = "deadbeefdeadbeef"; }, sha);
    await page.route("**/api/iteration-history*", (r) => r.abort());
    await page.locator('#hist-panel [data-act="flow-restore-confirm"][data-sha="deadbeefdeadbeef"]').click();
    await page.waitForFunction(() => window.__dcLastToast() === "agErrNoFlowAtPoint");
    await page.waitForFunction(() => { const a = document.querySelector('#hist-panel [data-act="flow-restore-confirm"][data-sha="deadbeefdeadbeef"]'); return !!a && a.closest(".hist-fr-ask").hidden && !a.disabled; });
  } finally { await page.close(); }
});


/* ═══ Т-Б17b, ревʼю: охоронці повернення з історії, settle у finally, фокус, ↶ картки через finishWrite ═══ */
const histBtn = (kind, sha) => `#hist-panel [data-act="flow-restore${kind}"][data-sha="${sha}"]`;
/** Два флоу-коміти в історії й відкрита історія; повертає sha першого. Старі кнопки позначаються `data-old`, щоб чекати саме на перемальовку. */
let stepNo = 0;
const twoSteps = async (page) => {
  /* Назви унікальні на тест: історія — один git на весь файл, а коміт без зміни проти HEAD не створюється (назва, що вже лежить у HEAD, дала б «нового запису нема»). */
  const first = `Перша ${++stepNo}`, second = `Друга ${stepNo}`;
  const known = new Set((await histEntries()).map((e) => e.sha));
  await fvIntent(page, { op: "rename-flow", flow: "a", title: first });
  await untilA(async () => (await histEntries()).some((e) => e.kind === "flow" && e.touchesFlow && !known.has(e.sha)));
  const ent = (await histEntries()).find((e) => e.kind === "flow" && e.touchesFlow && !known.has(e.sha));
  await fvIntent(page, { op: "rename-flow", flow: "a", title: second });
  await until(() => intentFile().edits.length === 2);
  await page.evaluate(() => window.__dcOpenHistory("it1"));
  await page.waitForSelector(histBtn("", ent.sha));
  return { ...ent, first, second };
};
const markOld = (page) => page.evaluate(() => { for (const b of document.querySelectorAll("#hist-panel [data-act]")) b.dataset.old = "1"; });
const askRestore = async (page, sha) => { await page.locator(histBtn("", sha)).first().click(); await page.locator(histBtn("-confirm", sha)).first().click(); };

test("Б17b-R1. мережа лягла під час restore: тост agErrGeneric, питання знято, кнопки живі, без pageerror; після повернення мережі повтор працює (охоронець скинуто)", async () => {
  const page = await openFlowMode(page0());
  try {
    const { sha, first } = await twoSteps(page);
    const bad = errs(page);
    await page.route("**/api/flow-restore*", (r) => r.abort());
    await markOld(page);
    await askRestore(page, sha);
    await page.waitForFunction(() => window.__dcLastToast() === "agErrGeneric");
    await page.waitForSelector(`${histBtn("", sha)}:not([data-old])`);                       // історію перемальовано: охоронець вільний
    await page.waitForFunction((s) => { const a = document.querySelector(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${s}"]`); return a.closest(".hist-fr-ask").hidden && !a.disabled; }, sha);
    assert.deepEqual(bad, []);
    await page.unroute("**/api/flow-restore*");
    await askRestore(page, sha);                                                              // без жодного очікування: охоронець скинуто — питання відкривається
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored");
    assert.equal(readJson("it1", "flow.json").flows[0].title, first);
  } finally { await page.close(); }
});

test("Б17b-R2. другий confirm на іншому записі під час польоту: рівно один POST /api/flow-restore", async () => {
  const page = await openFlowMode(page0());
  try {
    await twoSteps(page);
    await until(async () => (await histEntries()).filter((e) => e.kind === "flow" && e.touchesFlow).length >= 2);
    await page.evaluate(() => window.__dcOpenHistory("it1"));
    await page.waitForFunction(() => document.querySelectorAll('#hist-panel [data-act="flow-restore"]').length >= 2);
    let posts = 0;
    await page.route("**/api/flow-restore*", async (r) => { posts += 1; await new Promise((x) => setTimeout(x, 1200)); await r.continue(); });
    const shas = await page.evaluate(() => [...document.querySelectorAll('#hist-panel [data-act="flow-restore"]')].map((b) => b.dataset.sha));
    await page.locator(histBtn("", shas[0])).click();
    await page.locator(histBtn("-confirm", shas[0])).click();
    await page.evaluate((s) => { const b = document.querySelector(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${s}"]`); b.closest(".hist-fr-ask").hidden = false; b.click(); }, shas[1]);
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored", null, { timeout: 15000 });
    assert.equal(posts, 1);
  } finally { await page.close(); }
});

test("Б17b-R3. `at` запису історії доходить до нотатки: target.restore.at === entry.at", async () => {
  const page = await openFlowMode(page0());
  try {
    const ent = await twoSteps(page);
    await askRestore(page, ent.sha);
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored");
    const note = intentFile().edits.find((e) => e.kind === "note");
    assert.equal(note.target.restore.at, ent.at);
  } finally { await page.close(); }
});

test("Б17b-scope. історія ітерації відкрита, на екрані — інша: «Так» → тост agErrScope, жодного POST /api/flow-restore, питання знято", async () => {
  const itersFile = path.join(taskDir, "iterations.json");
  const orig = readFileSync(itersFile, "utf8");
  mkdirSync(path.join(taskDir, "iterations", "it2"), { recursive: true });
  for (const f of ["pages.json", ...["welcome", "home", "signup"].map((p) => `${p}/index.html`)]) {
    mkdirSync(path.dirname(file("it2", f)), { recursive: true });
    writeFileSync(file("it2", f), readFileSync(file("it1", f)));
  }
  writeFileSync(itersFile, JSON.stringify({ iterations: [...JSON.parse(orig).iterations, { id: "it2", date: "25.08.2026 12:00", note: "друга", published: true }] }));
  try {
    const page = await page0();
    try {
      await page.click('#bar [data-dd="iter"]');
      await page.click('#bar .it-row [data-act="iter"][data-val="it1"]');
      await page.click(modeBtn("flow"));
      await page.waitForSelector("#flow-root .fv-node");
      const { sha } = await twoSteps(page);
      let posts = 0;
      await page.route("**/api/flow-restore*", (r) => { posts += 1; return r.continue(); });
      await page.click('#bar [data-dd="iter"]');
      await page.click('#bar .it-row [data-act="iter"][data-val="it2"]');
      await page.waitForFunction(() => /it=it2/.test(location.hash));                                // на екрані it2 — історія it1 лишилась відкритою
      assert.equal(await page.evaluate(() => !document.getElementById("hist-panel").hidden), true);
      await askRestore(page, sha);
      await page.waitForFunction(() => window.__dcLastToast() === "agErrScope");
      await page.waitForFunction((s) => { const a = document.querySelector(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${s}"]`); return !!a && a.closest(".hist-fr-ask").hidden && !a.disabled; }, sha);
      assert.equal(posts, 0, "чужу ітерацію не повертаємо: запиту нема");
    } finally { await page.close(); }
  } finally { writeFileSync(itersFile, orig); }
});

test("Б17b-settle. finishWrite кидає (тост падає): питання все одно знято, кнопки живі, історію перечитано, без необробленого винятку", async () => {
  const page = await openFlowMode(page0());
  try {
    const { sha } = await twoSteps(page);
    const bad = errs(page);
    await page.evaluate(() => {                                                                // тост — перший, що торкається DOM у `finishWrite`: змушуємо його кинути
      const el = document.createElement("div"); el.id = "cv-toast"; document.body.appendChild(el);
      Object.defineProperty(el, "textContent", { set() { throw new Error("toast boom"); }, get() { return ""; } });
    });
    await markOld(page);
    await askRestore(page, sha);
    await page.waitForSelector(`${histBtn("", sha)}:not([data-old])`);                       // історію перемальовано попри виняток
    await page.waitForFunction((s) => { const a = document.querySelector(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${s}"]`); return !!a && a.closest(".hist-fr-ask").hidden && !a.disabled; }, sha);
    assert.equal(await page.evaluate(() => window.__dcLastToast()), "agRestored");
    assert.deepEqual(bad, [], "виняток не виходить необробленим");
  } finally { await page.close(); }
});

test("Б17b-guard. клік «Повернути» у вікні перечитання історії ігнорується; фокус після повернення — на новій кнопці, не на body", async () => {
  const page = await openFlowMode(page0());
  try {
    const { sha } = await twoSteps(page);
    await page.route("**/api/iteration-history*", async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });   // перечитання історії тягнеться
    await markOld(page);
    await askRestore(page, sha);
    await page.waitForFunction(() => window.__dcLastToast() === "agRestored");
    const askOpened = await page.evaluate((s) => {                                            // питання зняте, перечитання ще летить: охоронець тримається
      const b = document.querySelector(`#hist-panel [data-act="flow-restore"][data-sha="${s}"]`);
      b.click();
      return !b.closest(".hist-fr").querySelector(".hist-fr-ask").hidden;
    }, sha);
    assert.equal(askOpened, false, "у вікні перечитання питання не відкривається");
    await page.waitForSelector(`${histBtn("", sha)}:not([data-old])`);
    const focus = await page.evaluate((s) => { const a = document.activeElement; return { body: a === document.body, onBtn: !!a && a.dataset.act === "flow-restore" && a.dataset.sha === s }; }, sha);
    assert.deepEqual(focus, { body: false, onBtn: true }, "фокус не губиться разом зі знятим вузлом");
  } finally { await page.close(); }
});

test("Б17b-undo-changed. ↶ картки, значення змінив хтось інший: тост agErrChanged (як ↶ острівця), запис знято, зміст агента не чіпано", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    const id = await until(() => intentFile().edits[0]?.id);
    await openPanel(page);
    const cur = readJson("it1", "flow.json"); cur.flows[0].title = "Агент";
    await post("/api/flow-save", { it: "it1", flow: cur, rev: await revOf("it1") });
    await page.locator(`#agent-panel [data-it="${id}"]`).hover();
    await page.locator(`#agent-panel [data-undo="${id}"]`).click();
    await page.waitForFunction(() => window.__dcLastToast() === "agErrChanged");
    assert.equal(readJson("it1", "flow.json").flows[0].title, "Агент");
    await until(() => intentFile().edits.length === 0);
  } finally { await page.close(); }
});

test("Б17b-undo-gone. ↶ картки відмовляє (запису в журналі вже нема): тост agErrGone і повна перемальовка (render) — той самий хвіст finishWrite", async () => {
  const page = await openFlowMode(page0());
  try {
    await fvIntent(page, { op: "rename-flow", flow: "a", title: "Нова" });
    const id = await until(() => intentFile().edits[0]?.id);
    await openPanel(page);
    putEdits("it1", []);                                                                       // запис зник з журналу, панель ще тримає стару картку
    const taskReads = [];
    page.on("request", (r) => { if (/\/api\/task(\?|$)/.test(r.url())) taskReads.push(r.url()); });
    await page.locator(`#agent-panel [data-it="${id}"]`).hover();
    await page.locator(`#agent-panel [data-undo="${id}"]`).click();
    await page.waitForFunction(() => window.__dcLastToast() === "agErrGone");
    await until(() => taskReads.length >= 1);
  } finally { await page.close(); }
});

/* ═══ Т-Б18: наскрізний живий тест етапу Б — від жесту власника до агента й назад ═══
   Одна задача, справжні знімки (`runShoot`), один браузерний сеанс, кроки 1–10 плану по порядку; крок 11 (етап А) — окремі файли `flow-mode`/`flow-view`.
   Агент — справжній `bin/inbox.py` у процесі з тимчасовим HOME (реєстр і журнал — ті самі, що бачить сервер), а не імітація через HTTP.
   Порядок запису в оболонці: журнал → зміст (`flow.json`), тож «запис з'явився» ще не означає «позначка у файлі»: чекаємо на ОБИДВА. */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const AGENT_HOME = mkdtempSync(path.join(tmpdir(), "dc-agent-home-"));
/** `python3 -B bin/inbox.py …` → `{code, out, err}`. Оточення: тимчасовий дім, реєстр задач сервера фікстури, жодних облікових і мережі. */
let agentDeaiHome = null;                                   // Б18 на сервері з шаром просторів: CLI агента читає той самий реєстр, що й сервер
const agent = (...args) => new Promise((resolve, reject) => {
  const c = spawn("python3", ["-B", path.join(ROOT, "bin", "inbox.py"), ...args], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, HOME: AGENT_HOME, DEAI_HOME: agentDeaiHome || path.join(AGENT_HOME, ".deai"), DC_TASKS_FILE: tasksFile, DC_NO_OVERVIEW: "1",
      SUPABASE_URL: "", SUPABASE_KEY: "", JIRA_EMAIL: "", JIRA_TOKEN: "", DEAI_NO_UPDATE_CHECK: "1", PYTHONDONTWRITEBYTECODE: "1" } });
  let out = "", err = "";
  c.stdout.on("data", (d) => { out += d; }); c.stderr.on("data", (d) => { err += d; });
  c.on("error", reject);
  c.on("close", (code) => resolve({ code, out, err }));
});
const gitOut = (...args) => execFileSync("git", args, { cwd: taskDir, encoding: "utf8" });
const nodeBox = async (page, id) => { const b = await page.locator(`.fv-node[data-node="${id}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
/** `waitForFunction` без rAF-опитування: під `page.clock` воно тікає разом із підміненим годинником. */
const wf = (page, fn, arg) => page.waitForFunction(fn, arg, { polling: 100 });
/** Як `untilA`, але ВІДДАЄ значення умови (а не `true`): чекаємо на справжній стан, а не на сон. */
const untilV = async (fn, ms = 10000) => { const t0 = Date.now(); for (;;) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() - t0 > ms) throw new Error(`untilV: timeout (${String(fn).slice(0, 160)})`); await new Promise((r) => setTimeout(r, 50)); } };
const fl0 = () => readJson("it1", "flow.json").flows[0];
const jr = () => { try { return readJson("it1", "flow-edits.json").edits; } catch { return []; } };
const rec = (id) => jr().find((e) => e.id === id);
const nodeOf = (id) => fl0().nodes.find((n) => n.id === id);
/** Вписати все (Shift+1): нові вузли виходять за кадр, а підписи поза кадром відсіяні (`cull`). */
const fitAll = async (page) => {
  await page.evaluate(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.__fit = { sig: "", n: 0 }; });
  await page.keyboard.press("Shift+Digit1");
  await wf(page, () => {                                            // усі вузли в межах сцени й положення не змінюється кілька опитувань поспіль (політ камери скінчився)
    const st = document.getElementById("flow-root").getBoundingClientRect();
    const rs = [...document.querySelectorAll(".fv-node")].map((n) => n.getBoundingClientRect());
    const inside = rs.length > 0 && rs.every((r) => r.left >= st.left - 2 && r.right <= st.right + 2 && r.top >= st.top - 2 && r.bottom <= st.bottom + 2);
    const sig = inside ? rs.map((r) => [r.left, r.top, r.width].map(Math.round).join(",")).join("|") : "";
    window.__fit.n = sig !== "" && sig === window.__fit.sig ? window.__fit.n + 1 : 0; window.__fit.sig = sig;
    return window.__fit.n >= 4;
  });
};
/** Підпис «Go» видно лише на вибраному ребрі: вибираємо ребро за його номером у розмітці підпису й чекаємо, поки підпис проявиться. */
const selectGoLabel = async (page) => {
  const idx = await page.locator(".fv-lbl", { hasText: "Go" }).evaluate((e) => Number(e.dataset.e));
  await page.evaluate((i) => window.__dcFvSelect({ type: "edge", id: i }), idx);
  await wf(page, () => { const e = [...document.querySelectorAll(".fv-lbl")].find((x) => x.textContent.includes("Go")); return !!e && Number(getComputedStyle(e).opacity) > 0.9; });
};
/** Відкрити флоу `id` у дереві (рядок) і дочекатись хеша. */
const row0 = async (page, id) => { await page.locator(`.ft-root [data-flow-row="${id}"]`).click(); await wf(page, (i) => new RegExp(`fl=${i}(&|$)`).test(decodeURIComponent(location.hash)), id); await page.waitForSelector("#flow-root .fv-node"); };
/** Клавіша на полотні: спершу знімаємо фокус із поля (у полі вводу гарячі клавіші полотна мовчать). */
const press = async (page, k) => { await page.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); }); await page.keyboard.press(k); };
/** Панель агента відкрита (кнопка пігулки перемикає, тож не клікаємо повторно). */
const ensurePanel = async (page) => { if (!(await panelOpen(page))) await openPanel(page); };
const hoverNode = async (page, id) => { const c = await nodeBox(page, id); await page.mouse.move(c.x, c.y); };
/** Перетяг вузла на `dx`/`dy` екранних пікселів (хапаємо за заголовок). Крок сітки беремо з розмітки: `pitch()`. */
const dragNode = async (page, id, dx, dy) => {
  const box = await page.locator(`.fv-node[data-node="${id}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 8); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + 8 + dy, { steps: 10 }); await page.mouse.up();
};
/** Екранний крок сітки: по горизонталі — між n1 й n2, по вертикалі — від n2 до рішення під ним. */
const pitch = async (page, below) => { const a = await nodeBox(page, "n1"), b = await nodeBox(page, "n2"), c = await nodeBox(page, below); return { px: b.x - a.x, py: c.y - b.y }; };

test("Б18-F2. F2 на вибраному екрані у «Флоу» відкриває поле назви (а не перейменування задачі); без вибору F2 лишається перейменуванням задачі", async () => {
  const page = await openFlowMode(page0());
  try {
    await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
    await press(page, "F2");
    await page.locator(".fv-ied input").waitFor({ timeout: 5000 });
    assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), "tn-title", "фокус — у полі назви екрана, а не в назві задачі");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".fv-ied"));
    await page.evaluate(() => window.__dcFvSelect(null));
    await press(page, "F2");
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "tn-title");   // без вибору — стара поведінка: перейменування задачі
    await page.keyboard.press("Escape");
  } finally { await page.close(); }
});

test("Б18. наскрізний сценарій правки: жест → журнал → агент → відповідь → історія → повернення (справжні знімки)", async (t) => {
  /* Наскрізний сценарій іде на сервері З ШАРОМ ПРОСТОРІВ, як працюють дизайнери: лише там панель «Агент» — перелік карток. Та сама тека задачі. */
  const own = await startServer(taskDir, { portBase: PORT_BASE + 70, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { fixture: { dir: taskDir, title: "Фікстура" } } }] });
  const was = { base, tasksFile };
  t.after(() => { ({ base, tasksFile } = was); agentDeaiHome = null; own.child.kill(); });
  ({ url: base, tasksFile } = own);
  agentDeaiHome = own.deaiHome;
  put("it1", "flow.json", FLOW_V3());
  const rep = await runShoot({ dir: path.join(taskDir, "iterations", "it1"), it: "it1", url: base, all: true, now: "28.11.2026 12:00", launch: () => chromium.launch(), onProgress: () => {} });
  assert.deepEqual(rep.failed, [], JSON.stringify(rep.failed));
  const page = await page0();
  const pe = errs(page);
  const S = {};                                                      // спільний стан кроків: id записів і точки повернення
  try {
    await openFlowMode(page);

    await t.test("1. порт R → «Нова тема» → чернетка зі стрілкою; запис видимий агентові одразу; осиротілий — ні", async () => {
      assert.ok((await page.locator('.fv-node[data-node="n1"] img').count()) >= 1, "на вузлі справжній знімок");
      await hoverNode(page, "n3");
      await page.locator('.fv-port[data-side="R"]').click();
      await page.locator(".fv-pick input").fill("Нова тема"); await page.keyboard.press("Enter");
      const { flow, edits } = await untilV(async () => { const f = intentFile(); return f.edits.length === 1 && f.flow.flows[0].nodes.some((n) => n.draft) && f; });
      const d1 = flow.flows[0].nodes.find((n) => n.draft);
      assert.deepEqual([edits[0].kind, edits[0].status, d1.page, d1.label], ["add-screen", "new", undefined, "Нова тема"]);
      assert.ok(flow.flows[0].edges.some((e) => e.from === "n3" && e.to === d1.id && e.draft === true), "стрілка до чернетки");
      S.d1 = d1.id; S.a1 = edits[0].id;
      await page.locator(`.fv-node[data-node="${d1.id}"] .fv-pending`).waitFor({ state: "attached" });
      assert.equal(await page.locator(`.fv-node[data-node="${d1.id}"] .fv-pending`).count(), 1, "кадр-заглушка");
      assert.equal(await page.locator(`.fv-node[data-node="${d1.id}"] img`).count(), 0, "знімка в чернетки нема");
      const seen = await agent();
      assert.equal(seen.code, 0, seen.err);
      assert.match(seen.out, /ПРАВКИ ФЛОУ/);
      assert.ok(seen.out.includes(`${S.a1}  #1  [new]  add-screen`), seen.out);
      /* Осиротілий запис (позначки у flow.json нема) агентові НЕ показується: лише лічильник «не записано». Підкладаємо його на мить і повертаємо байти. */
      const bytes = readFileRaw("it1", "flow-edits.json");
      const doc = JSON.parse(bytes);
      doc.edits.push({ ...doc.edits[0], id: "fe_orphan1", n: 2, target: { ...doc.edits[0].target, node: "n-ghost", edge: { from: "n3", to: "n-ghost" } }, text: "Привид" });
      put("it1", "flow-edits.json", doc);
      try {
        const o = await agent();
        assert.ok(o.out.includes(S.a1) && !o.out.includes("fe_orphan1") && !o.out.includes("Привид"), o.out);
        assert.match(o.out, /не записано у флоу: 1/);
      } finally { put("it1", "flow-edits.json", bytes); }
    });

    await t.test("2. стрілка між екранами → add-edge; «Нове рішення» → гілка → чип «Так» → relabel", async () => {
      await hoverNode(page, "n1");
      const pb = await page.locator('.fv-port[data-side="R"]').boundingBox();
      const from = { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 }, to = await nodeBox(page, "n3");
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
      await page.mouse.move(to.x - 20, to.y, { steps: 6 });
      await page.mouse.up();
      const ae = await untilV(async () => jr().find((e) => e.kind === "add-edge") && fl0().edges.some((e) => e.from === "n1" && e.to === "n3") && jr().find((e) => e.kind === "add-edge"));
      assert.deepEqual([ae.status, ae.target.edge.from, ae.target.edge.to], ["new", "n1", "n3"]);
      /* рішення з порта екрана */
      await hoverNode(page, "n2");
      await page.locator('.fv-port[data-side="B"]').click();
      await page.locator(".fv-pick-i").last().click();
      const dec = await untilV(async () => jr().some((e) => e.kind === "add-decision") && fl0().nodes.find((n) => n.draft && n.kind === "decision"));
      assert.ok(fl0().edges.some((e) => e.from === "n2" && e.to === dec.id), "стрілка з n2 до рішення");
      S.dec = dec.id;
      /* гілка з рішення → чип «Так» */
      await hoverNode(page, dec.id);
      await page.locator('.fv-port[data-side="R"]').click();
      await page.locator(".fv-pick input").fill("Помилка"); await page.keyboard.press("Enter");
      await page.locator(".fv-ied .fv-chip", { hasText: "Так" }).click();
      const rl = await untilV(async () => fl0().edges.some((e) => e.from === dec.id && e.label === "Так") && jr().find((e) => e.kind === "relabel" && e.target.edge && e.target.edge.from === dec.id));   // журнал пишеться перед змістом: чекаємо на обидва
      assert.equal(rl.target.edge.from, dec.id);
      assert.ok(jr().some((e) => e.kind === "add-screen" && e.flow === "a" && e.target.edge && e.target.edge.from === dec.id), "гілка — add-screen");
    });

    await t.test("3. підпис стрілки, F2, Delete: узята правка → removing; щойно створений → вузол і запис зникли", async () => {
      await fitAll(page);
      await selectGoLabel(page);
      await page.locator(".fv-lbl", { hasText: "Go" }).dblclick();
      await page.locator(".fv-ied input").fill("Далі"); await page.locator(".fv-ied input").press("Enter");
      const lbl = await untilV(async () => jr().find((e) => e.kind === "relabel" && e.target.edge && e.target.edge.el === "go") && fl0().edges.find((e) => e.el === "go").label === "Далі" && jr().find((e) => e.kind === "relabel" && e.target.edge && e.target.edge.el === "go"));
      assert.equal(lbl.prev.value, "Go");
      S.lbl = lbl.id;
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n3" }));
      await press(page, "F2");
      await page.locator(".fv-ied input").fill("Реєстрація"); await page.keyboard.press("Enter");
      const n3r = await untilV(async () => jr().find((e) => e.kind === "relabel" && e.target.node === "n3") && nodeOf("n3").label === "Реєстрація" && jr().find((e) => e.kind === "relabel" && e.target.node === "n3"));
      /* агент узяв правку → Delete на екрані з узятою правкою: removing + remove-node */
      const took = await agent("take", n3r.id);
      assert.equal(took.code, 0, took.out + took.err);
      assert.equal(rec(n3r.id).status, "working");
      await page.evaluate(() => window.__dcPollNow());
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n3" }));
      await press(page, "Delete");
      const rm = await untilV(async () => jr().find((e) => e.kind === "remove-node" && e.target.node === "n3") && nodeOf("n3").removing === true && jr().find((e) => e.kind === "remove-node"));
      assert.equal(rm.status, "new");
      /* Delete на щойно створеній чернетці: відкат створення — вузол і запис зникли */
      await page.evaluate((id) => window.__dcFvSelect({ type: "node", id }), S.d1);
      await press(page, "Delete");
      await untilV(async () => !nodeOf(S.d1) && !rec(S.a1));
      assert.equal(fl0().edges.some((e) => e.to === S.d1), false, "стрілка до неї теж");
      await untilV(async () => (await histEntries()).some((e) => e.kind === "flow" && e.text.includes("Прибрати «Реєстрація»")));   // коміт видалення екрана вже в історії
    });

    await t.test("3b. розкладка й ⌘Z (Р10): перетяг без журналу й історії; змішаний стек — три ⌘Z назад, три ⇧⌘Z уперед; узята правка → agErrTaken і стек порожній; «Не прибирати»", async () => {
      const posOf = (id) => JSON.stringify(nodeOf(id).pos);
      const j0 = JSON.stringify(jr()), h0 = (await histEntries()).length, p0 = posOf("n1");
      await fitAll(page);
      const pp = await pitch(page, S.dec);
      await dragNode(page, "n1", 0, pp.py);                                       // n1 → порожня клітинка під нею
      await untilV(() => posOf("n1") !== p0);
      const moved = posOf("n1");
      assert.equal(JSON.stringify(jr()), j0, "розкладка журналу не створює");
      assert.equal((await histEntries()).length, h0, "і запису в історію нема");
      await press(page, "Meta+z"); await untilV(() => posOf("n1") === p0);
      await press(page, "Meta+Shift+z"); await untilV(() => posOf("n1") === moved);
      /* змішаний стек: чернетка → правка → розкладка → видалення чернетки */
      await fvIntent(page, { op: "add-screen", flow: "a", from: { node: "n1", state: null }, side: "B", pageId: null, name: "Чернетка" });
      const x = await untilV(() => fl0().nodes.find((n) => n.draft && n.label === "Чернетка") && jr().some((e) => e.kind === "add-screen" && e.text.includes("Чернетка")) && fl0().nodes.find((n) => n.label === "Чернетка"));
      const rX = jr().find((e) => e.kind === "add-screen" && e.target.node === x.id);
      await fvIntent(page, { op: "relabel", flow: "a", target: { node: "n2" }, field: "label", value: "Головна" });
      const rE = await untilV(() => nodeOf("n2").label === "Головна" && jr().find((e) => e.kind === "relabel" && e.target.node === "n2"));
      S.rE = rE.id;
      await fitAll(page);
      const pLay = posOf("n1");
      const pp2 = await pitch(page, S.dec);
      await dragNode(page, "n1", -pp2.px, 0);                                     // n1 → порожня клітинка ліворуч (під Стартом)
      await untilV(() => posOf("n1") !== pLay);
      const pAfter = posOf("n1");
      await page.evaluate((id) => window.__dcFvSelect({ type: "node", id }), x.id);
      await press(page, "Delete");
      await untilV(() => !nodeOf(x.id) && !rec(rX.id));
      await untilV(async () => (await histEntries()).some((e) => e.kind === "flow" && e.text.includes("Чернетка")));
      const hMix = (await histEntries()).length;
      await press(page, "Meta+z");                                     // 1: чернетка й запис — ті самі id і n
      await untilV(() => nodeOf(x.id) && rec(rX.id));
      assert.ok(rec(rX.id).n > rX.n, "пізніші записи вже є: сервер вимагає n більший за найбільший, тож запис повертається з наступним номером (id той самий)");
      await press(page, "Meta+z");                                     // 2: розкладка
      await untilV(() => posOf("n1") === pLay);
      assert.equal((await histEntries()).length, hMix, "відновлення чернетки й розкладки — без записів в історію");
      await press(page, "Meta+z");                                     // 3: правка
      await untilV(() => !rec(rE.id) && nodeOf("n2").label === undefined);
      await press(page, "Meta+Shift+z");                               // 1: правка
      const rE2 = await untilV(() => nodeOf("n2").label === "Головна" && jr().find((e) => e.kind === "relabel" && e.target.node === "n2"));
      S.rE = rE2.id;                                                   // повернена правка може мати новий id: далі працюємо з поточним
      await press(page, "Meta+Shift+z");                               // 2: розкладка
      await untilV(() => posOf("n1") === pAfter);
      await press(page, "Meta+Shift+z");                               // 3: видалення чернетки
      await untilV(() => !nodeOf(x.id) && !rec(rX.id));
      /* «Не прибирати» на екрані з правкою `new` скасовує її (I-11) */
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
      await press(page, "Delete");
      await untilV(() => nodeOf("n1").removing === true && jr().some((e) => e.kind === "remove-node" && e.target.node === "n1"));
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
      await page.locator('.fv-act [data-act="unremove"]').click();
      await untilV(() => nodeOf("n1").removing === undefined && !jr().some((e) => e.kind === "remove-node" && e.target.node === "n1"));
      /* узята агентом правка: ⌘Z відмовляє, стек очищується */
      await fvIntent(page, { op: "relabel", flow: "a", target: { node: "s" }, field: "label", value: "Початок" });
      const rs = await untilV(() => nodeOf("s").label === "Початок" && jr().find((e) => e.kind === "relabel" && e.target.node === "s"));
      const took = await agent("take", rs.id);
      assert.equal(took.code, 0, took.out + took.err);
      const before = [readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")];
      await press(page, "Meta+z");
      await wf(page, () => window.__dcLastToast() === "agErrTaken");
      assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], before, "узяту правку не скасовуємо");
      await press(page, "Meta+z");
      await wf(page, () => window.__dcLastToast() === "agErrEmpty");
      /* точка повернення кроку 3: коміт останнього змістового запису кроку («Початок»); файл у ньому — стан, до якого повертатимемось */
      const e3 = await untilV(async () => (await histEntries()).find((e) => e.kind === "flow" && e.touchesFlow && e.text.includes("«Початок»")));
      S.sha3 = e3.sha; S.flow3 = JSON.parse(gitOut("show", `${S.sha3}:iterations/it1/flow.json`));
      assert.equal(S.flow3.flows[0].nodes.find((n) => n.id === "s").label, "Початок");
      assert.equal(S.flow3.flows[0].nodes.find((n) => n.id === "n1").removing, undefined, "«Не прибирати» вже відбулось");
    });

    await t.test("4. «У підфлоу» → блок sub на батьківському полотні, flow.json — новий флоу з parent; ⌘Z повертає файл структурно", async () => {
      const before = readJson("it1", "flow.json");
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
      await page.locator('.fv-act [data-act="more"]').click(); await page.locator('.fv-act-menu--more [data-more="extract"]').click();
      await page.locator(".fv-ied input").fill("Вхід"); await page.keyboard.press("Enter");
      const ex = await untilV(() => jr().find((e) => e.kind === "extract") && readJson("it1", "flow.json").flows.length === before.flows.length + 1 && jr().find((e) => e.kind === "extract"));
      const after = readJson("it1", "flow.json");
      const sub = after.flows.find((f) => f.parent === "a");
      assert.ok(sub, "новий флоу з parent");
      assert.ok(fl0().nodes.some((n) => n.kind === "sub"), "на батьківському полотні — блок sub");
      assert.equal(ex.status, "new");
      S.ex = ex.id; S.sub = sub.id;
      await press(page, "Meta+z");
      await untilV(() => !rec(ex.id) && JSON.stringify(readJson("it1", "flow.json")) === JSON.stringify(before));
      assert.deepEqual(readJson("it1", "flow.json"), before, "⌘Z повернув файл структурно");
      await press(page, "Meta+Shift+z");
      const ex2 = await untilV(() => jr().find((e) => e.kind === "extract") && readJson("it1", "flow.json").flows.some((f) => f.parent === "a") && jr().find((e) => e.kind === "extract"));
      assert.deepEqual(readJson("it1", "flow.json").flows.find((f) => f.parent === "a").title, after.flows.find((f) => f.parent === "a").title, "⇧⌘Z — знову підфлоу");
      S.ex = ex2.id;                                                      // повернений запис — новий id: далі працюємо з ним
    });

    await t.test("5. дерево: «+», перейменування, перетягування до іншого батька → move-flow з after; flow.json — новий parent", async () => {
      await page.locator('[data-act="new-flow"]').click();
      await page.locator(".ft-ied-layer .fv-ied input").fill("Реєстрація"); await page.keyboard.press("Enter");
      const nf = await untilV(() => readJson("it1", "flow.json").flows.find((f) => f.title === "Реєстрація" && f.draft));
      assert.ok(jr().some((e) => e.kind === "add-flow"));
      S.nf = nf.id;
      const row = (id) => page.locator(`.ft-root [data-flow-row="${id}"]`);
      await row(nf.id).dblclick();
      await page.locator(".ft-ied-layer .fv-ied input").first().fill("Вхід користувача"); await page.keyboard.press("Enter");
      await untilV(() => readJson("it1", "flow.json").flows.find((f) => f.id === nf.id).title === "Вхід користувача" && jr().some((e) => e.kind === "rename-flow"));
      /* перетягнути в середину флоу a: стає його дитиною, після останньої сестри */
      const a = await row(nf.id).boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 4, a.y + a.height / 2 + 6, { steps: 3 });
      const b = await row("a").boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.5, { steps: 6 });
      await page.mouse.up();
      const mv = await untilV(() => readJson("it1", "flow.json").flows.find((f) => f.id === nf.id).parent === "a" && jr().find((e) => e.kind === "move-flow"));
      assert.equal(mv.target.parent, "a");
      assert.equal(mv.target.after, S.sub, "після останньої сестри — підфлоу кроку 4");
      S.mv = mv.id;
    });

    await t.test("6. анатомія: «+» на шарі «На місці» → pages.<id>.anat з draft; «Канвас помітив» не дублює правку anat", async () => {
      await row0(page, "a");
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n2" }));
      await page.locator('.fv-act [data-act="anatomy"]').click();
      await page.locator('.fv-act [data-layer="inplace"]').click();
      await page.locator('.fv-an-group[data-layer="inplace"] .fv-ied input').fill("перемкнути мову"); await page.keyboard.press("Enter");
      const anatItem = () => (((readJson("it1", "flow.json").pages || {}).home || {}).anat || []).find((x) => x.text === "перемкнути мову");
      const an = await untilV(() => anatItem() && jr().find((e) => e.kind === "anat"));
      const item = anatItem();
      assert.deepEqual([item.layer, item.draft], ["inplace", true]);
      S.an = an.id;
      await ensurePanel(page);
      await page.locator(`#agent-panel [data-it="${an.id}"]`).waitFor();
      assert.equal(await page.locator(`#agent-panel [data-it="${an.id}"]`).count(), 1, "одна картка правки anat");
      const fold = page.locator('#agent-panel [data-ag="fold-checks"]');
      if (await fold.count()) { if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click(); }
      /* перевірка лишається у списку, але вже ДОРУЧЕНА цією правкою: без кнопки «Доручити», позначена `delegated`, не рахується в лічильнику складки */
      const rows = page.locator("#agent-panel .ag-ck", { hasText: "перемкнути мову" });
      assert.equal(await rows.count(), 1);
      assert.equal(await rows.first().evaluate((e) => e.classList.contains("delegated")), true, "anat-draft доручено правкою anat");
      assert.equal(await rows.first().locator("[data-delegate]").count(), 0, "повторно доручити нічого");
      assert.equal(await page.locator("#agent-panel .ag-ck:not(.delegated)").count(), Number(await page.locator('#agent-panel [data-ag="fold-checks"] b').textContent()), "лічильник — лише недоручені");
    });

    await t.test("7. агент: take → working; reply → питання в гілці; відповідь власника; resolve → done; опитування підхоплює зміни ≤ 16 с", async () => {
      const L = S.lbl;
      const card = (id) => page.locator(`#agent-panel [data-it="${id}"]`);
      const poll = () => page.clock.fastForward(16000);
      /* годинник підміняємо ЗАРАЗ і перезаходимо у «Флоу»: опитувальник створюється при вході, тож стає керованим; до цього подвійні кліки (performance.now) лишались справжніми */
      await page.clock.install();
      await page.click(modeBtn("overview")); await page.waitForSelector("#canvas:not([hidden])");
      await openFlowMode(page);
      await row0(page, "a");
      await ensurePanel(page);
      assert.equal(rec(L).status, "new");
      const t1 = await agent("take", L);
      assert.equal(t1.code, 0, t1.out + t1.err);
      assert.ok(t1.out.includes(`✓ ${L}`), t1.out);
      assert.equal(rec(L).status, "working");
      await poll();
      await card(L).and(page.locator(".s-working")).waitFor();
      const q = await agent("reply", L, "--text", "Підпис лишити «Далі» чи «Продовжити»?");
      assert.equal(q.code, 0, q.out + q.err);
      await poll();
      await card(L).and(page.locator(".s-awaiting")).waitFor();
      assert.equal(await page.locator('#hud .ds-island[data-state="waiting"]').count(), 1, "пілюля: «Чекає» — очікує відповіді");
      assert.equal(await page.locator(tally).count(), 0, "правка з питанням чекає власника, а не агента: у «Зовні» числа нема (B3a)");
      assert.equal(await page.locator("#agent-panel .ag-sec").first().textContent(), await page.evaluate(() => window.__dcT("agkWaiting")));   // крок 6: перелік карток, групи прототипу v6 (ia.md, правило 1)
      assert.equal(await card(L).locator(".ag-ic .ag-dot").count(), 1, "v6: крапка лише в очікуючої картки");
      assert.equal(await card(L).locator("time, .pill, .ag-n, .ag-time").count(), 0, "v6: без пілюль, часу й номера");
      assert.doesNotMatch(await card(L).innerText(), /#\d/);
      await openCard(page, L);
      assert.equal(await card(L).locator(".ag-thr .ag-r").count(), 1, "у гілці — питання агента");
      await card(L).locator("[data-rep] .ds-reply__ta").fill("Лишити «Далі»");
      await page.keyboard.press("Enter");
      await untilV(() => rec(L).replies.length === 2);
      assert.deepEqual(rec(L).replies.map((r) => [r.agent === true, r.text, r.author === "owner" ? "owner" : "?"]), [[true, "Підпис лишити «Далі» чи «Продовжити»?", "?"], [false, "Лишити «Далі»", "owner"]]);
      assert.equal(rec(L).status, "working", "відповідь не міняє статус");
      assert.equal(await lastToast(page), "agSent");
      /* v6: Було/Стало, гілка */
      await card(L).locator(".ag-thr .ag-r").nth(1).waitFor();
      assert.equal(await card(L).locator(".ag-diff .ag-was").textContent(), "Go");
      assert.equal(await card(L).locator(".ag-diff .ag-now").textContent(), "Далі");
      const r = await agent("resolve", L, "--reason", "зроблено");
      assert.equal(r.code, 0, r.out + r.err);
      assert.equal(rec(L).status, "done");
      await poll();
      await untilV(async () => (await page.locator('#agent-panel [data-ag="fold-done"]').count()) === 1);
      assert.equal(await page.locator(askMark).count(), 0, "питання знято");
      assert.ok(rec(L).replies.some((x) => x.agent === true && x.text.includes("зроблено")), JSON.stringify(rec(L).replies));
      /* для кроку 9: правку кроку 4 агент узяв і НЕ закрив — повернення її скасує */
      const t2 = await agent("take", S.ex);
      assert.equal(t2.code, 0, t2.out + t2.err);
      await poll();
      await card(S.ex).and(page.locator(".s-working")).waitFor();
    });

    await t.test("7b. v6: відповідність острівця, панелі й полотна затвердженому прототипу (усе, що видно в DOM)", async () => {
      const T = (k) => page.evaluate((x) => window.__dcT(x), k);
      const card = (id) => page.locator(`#agent-panel [data-it="${id}"]`);
      /* острівець: пігулка | V H S D A | … | ↶ ↷ */
      const order = await page.evaluate(() => [...document.querySelectorAll("#hud button[data-act]")].map((b) => (b.dataset.act || "") + (b.dataset.val ? `:${b.dataset.val}` : "")));
      assert.equal(order[0], "agent", "пілюля першою (B2a: `data-act=agent`; приціл — клавіші C / G), «+» і лічильника нема");
      assert.deepEqual(order.slice(1, 6).map((x) => x.split(":")[0]), ["fxtool", "fxtool", "fxtool", "fxtool", "fxtool"], "V H S D A");
      assert.equal(new Set(order.slice(2, 7)).size, 5);
      assert.ok((await page.locator(pill).getAttribute("aria-label")).startsWith(await T("agTitle")), "назва пігулки починається з «Агент» (далі слово стану)");
      assert.equal(await page.locator(`${pill} [data-am-slot][data-am-size="22"]`).count(), 1, "марка на пігулці");
      /* шапка панелі: 44 px, марка 22, назва, лупа, × */
      const top = await page.locator("#agent-panel .ag-top").boundingBox();
      assert.equal(Math.round(top.height), 44);
      assert.equal(await page.locator('#agent-panel .ag-top [data-am-slot][data-am-size="22"]').count(), 1);
      assert.equal(await page.locator("#agent-panel .ag-title").textContent(), await T("agTitle"));
      assert.equal(await page.locator('#agent-panel [data-ag="search"], #agent-panel [data-ag="close"]').count(), 2);
      /* пошук: лупа → поле у фокусі; порожній збіг → порожній стан; Esc повертає картки */
      const cards0 = await page.locator("#agent-panel .ag-it[data-it]").count();
      assert.ok(cards0 >= 3, `у панелі кілька карток: ${cards0}`);
      await page.click('#agent-panel [data-ag="search"]');
      await page.locator("#agent-panel .ag-q").waitFor();
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.className), "ag-q");
      await page.locator("#agent-panel .ag-q").fill("яяяяяяя");
      await page.locator("#agent-panel .ag-empty").waitFor();
      assert.equal(await page.locator("#agent-panel .ag-it[data-it]").count(), 0);
      await page.locator("#agent-panel .ag-q").fill(""); await page.keyboard.press("Escape");
      await wf(page, () => !document.querySelector("#agent-panel .ag-q"));
      assert.equal(await page.locator("#agent-panel .ag-it[data-it]").count(), cards0);
      /* картка: працююча — з маркою; клік = розгортання + fe-show; одна розгорнута; дії при наведенні */
      assert.equal(await card(S.ex).locator(".ag-ic.work svg.am").count(), 1, "працюча картка несе марку");
      await card(S.rE).locator(".ag-hd").click();
      await wf(page, () => { const s = window.__dcFvSelection(); return !!s && s.id === "n2"; });
      assert.equal(await page.locator("#agent-panel .ag-it.on").count(), 1);
      await card(S.ex).locator(".ag-hd").click();
      await page.waitForSelector(`#agent-panel [data-it="${S.ex}"].on`);
      assert.equal(await page.locator("#agent-panel .ag-it.on").count(), 1, "розгорнута лише одна");
      await page.mouse.move(2, 2);
      const act = card(S.rE).locator(".ag-act");
      assert.equal(await act.evaluate((e) => getComputedStyle(e).display), "none", "дії приховано без наведення");
      await card(S.rE).hover();
      await wf(page, (sel) => getComputedStyle(document.querySelector(sel)).display !== "none", `#agent-panel [data-it="${S.rE}"] .ag-act`);
      assert.ok((await act.locator(".ag-ib").count()) >= 1);
      /* клавіатура: ↓ переносить фокус на сусідню картку */
      await card(S.rE).focus();
      const from = await page.evaluate(() => document.activeElement.dataset.it);
      await page.keyboard.press("ArrowDown");
      assert.notEqual(await page.evaluate(() => document.activeElement.dataset.it || null), from);
      /* перекрита правка (D5): агент сам поставив інше значення тієї ж цілі → картка власника позначена `ov` (не осирота) */
      const cur = readJson("it1", "flow.json"); cur.flows[0].nodes.find((n) => n.id === "n2").label = "Агентська";
      const saved = await post("/api/flow-save", { it: "it1", flow: cur, rev: await revOf("it1") });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      await page.click(modeBtn("overview")); await page.waitForSelector("#canvas:not([hidden])");
      await openFlowMode(page);
      await page.waitForSelector(`#agent-panel [data-it="${S.rE}"].ov`);
      /* бейдж об'єкта → скоуп панелі */
      const all0 = await page.locator("#agent-panel .ag-it[data-it]").count();
      await page.locator('.fv-obadge[data-node="n2"]').click();
      await page.locator("#agent-panel .ag-scope").waitFor();
      assert.ok((await page.locator("#agent-panel .ag-it[data-it]").count()) >= 1 && (await page.locator("#agent-panel .ag-it[data-it]").count()) < all0, "скоуп звузив список");
      await page.click('#agent-panel [data-ag="unscope"]');
      await wf(page, () => !document.querySelector("#agent-panel .ag-scope"));
      /* ⌘K: «Панель агента», «Історія ітерації» */
      for (const q of ["Панель агента", "Історія ітерації"]) {
        await page.keyboard.press("Control+k"); await page.locator("#palq").waitFor({ state: "visible" });
        await page.fill("#palq", q);
        await wf(page, () => document.querySelectorAll(".pal-it").length >= 1);
        await page.keyboard.press("Escape");
        await wf(page, () => document.getElementById("palq") ? getComputedStyle(document.getElementById("palq")).visibility === "hidden" || document.getElementById("palq").offsetParent === null : true);
      }
      /* виключність: історія закриває агента, пігулка повертає */
      await page.evaluate(() => window.__dcOpenHistory("it1"));
      await page.waitForSelector("#hist-panel:not([hidden])");
      assert.equal(await panelOpen(page), false);
      await page.click(counter);
      await wf(page, () => document.getElementById("hist-panel").hidden);
      assert.equal(await panelOpen(page), true);
      /* полотно: названий Старт, два види стрілок, стани draft і removing */
      assert.equal((await page.locator('.fv-node[data-node="s"] .fv-tname').first().textContent()).trim(), "Початок", "іменований Старт");
      assert.ok((await page.locator(".fv-lbl.k-go").count()) >= 1 && (await page.locator(".fv-lbl.k-branch").count()) >= 1, "обидва види стрілок");
      assert.ok((await page.locator(".fv-node.fv-draft").count()) >= 1 && (await page.locator(".fv-node.fv-removing").count()) >= 1, "стани draft і removing");
    });

    await t.test("8. захисти запису: агент змінив flow.json між жестом і записом; зниження — 409 downgrade; файл v1 і побитий журнал не пишуться", async () => {
      /* а) між журналом і змістом агент дописує флоу: наш запис лягає поверх свіжого, дописане лишилось */
      await row0(page, "a");
      let first = true;
      await page.route("**/api/flow-save", async (route) => {
        if (first) { first = false; const cur = readJson("it1", "flow.json"); cur.flows.push({ id: "agent-flow", nodes: [], edges: [] }); await post("/api/flow-save", { it: "it1", flow: cur, rev: await revOf("it1") }); }
        await route.continue();
      });
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "e" }));
      await press(page, "F2");
      await page.locator(".fv-ied input").fill("Кінець"); await page.keyboard.press("Enter");
      await untilV(() => { const f = readJson("it1", "flow.json"); return f.flows.some((x) => x.id === "agent-flow") && f.flows[0].nodes.find((n) => n.id === "e").label === "Кінець" && jr().some((e) => e.kind === "relabel" && e.target.node === "e"); });
      await page.unroute("**/api/flow-save");
      /* б) агент пише flow.json БЕЗ version: зниження відхилено, файл не зачеплено */
      const bytes = readFileRaw("it1", "flow.json");
      const res = await fetch(`${base}/api/flow-save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ it: "it1", flow: { flows: [{ id: "a", title: "A", nodes: [], edges: [] }] }, rev: await revOf("it1") }) });
      const body = await res.json();
      assert.deepEqual([res.status, body.code], [409, "downgrade"], JSON.stringify(body));
      assert.equal(readFileRaw("it1", "flow.json"), bytes, "файл не зачеплено");
      /* в) файл v1: жодна змістова дія не пише */
      const jbytes = readFileRaw("it1", "flow-edits.json");
      const v1 = { flows: [{ id: "a", title: "A", nodes: [{ id: "n1", page: "welcome" }, { id: "n2", page: "home" }], edges: [{ from: "n1", to: "n2" }] }] };
      put("it1", "flow.json", v1);
      await page.reload(); await page.waitForSelector(modeBtn("flow")); await openFlowMode(page);
      assert.equal(await page.evaluate(() => window.__dcFvEditable()), false);
      const v1bytes = readFileRaw("it1", "flow.json");
      await page.evaluate(() => window.__dcFvSelect({ type: "node", id: "n1" }));
      await press(page, "F2"); await press(page, "Delete"); await press(page, "Meta+z");
      await fvIntent(page, { op: "add-flow", parent: null, title: "X" });
      assert.equal(await lastToast(page), "agErrV1");
      assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], [v1bytes, jbytes], "жодного запису на v1");
      put("it1", "flow.json", bytes);
      /* г) побитий журнал: правку вимкнено, файл не змінено */
      put("it1", "flow-edits.json", '{"version":1,"edits":[{"id":');
      await page.reload(); await page.waitForSelector(modeBtn("flow")); await openFlowMode(page);
      assert.equal(await page.evaluate(() => window.__dcFvEditable()), false, "edit: false");
      await page.evaluate(() => window.__dcFePanel({ type: "fe-orphans-clear" }));
      await page.evaluate(() => window.__dcPollNow());
      assert.equal(readFileRaw("it1", "flow-edits.json"), '{"version":1,"edits":[{"id":', "побитий файл не чіпано");
      assert.equal(readFileRaw("it1", "flow.json"), bytes);
      put("it1", "flow-edits.json", jbytes);
      await page.reload(); await page.waitForSelector(modeBtn("flow")); await openFlowMode(page);
      assert.equal(await page.evaluate(() => window.__dcFvEditable()), true, "після відновлення — знову правка");
    });

    await t.test("9. історія й повернення: кожна змістова правка має запис flow; повернення до точки кроку 3 — flow.json і журнал узгоджені; на v1 — downgrade", async () => {
      const entries = await histEntries();
      const subjects = entries.filter((e) => e.kind === "flow").map((e) => e.text);
      for (const e of jr().filter((x) => x.kind !== "note")) assert.ok(subjects.some((x) => x.includes(e.text.slice(0, 40))), `правка «${e.text}» має запис flow в історії`);
      const ex = rec(S.ex);
      assert.equal(ex.status, "working");
      await page.evaluate(() => window.__dcOpenHistory("it1"));
      await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${S.sha3}"]`).click();
      await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${S.sha3}"]`).click();
      await wf(page, () => window.__dcLastToast() === "agRestored");
      await untilV(() => jr().some((e) => e.kind === "note" && e.target.restore));
      assert.deepEqual(readJson("it1", "flow.json"), S.flow3, "flow.json = стан кроку 3");
      const note = jr().find((e) => e.kind === "note" && e.target.restore);
      assert.equal(note.target.restore.sha, S.sha3);
      assert.deepEqual(note.target.restore.cancels, [S.ex], "скасовано лише роботу агента, чия позначка зникла");
      const ids = jr().map((e) => e.id);
      for (const gone of [S.an, S.mv]) assert.ok(!ids.includes(gone), "осиротілі `new` знято");
      assert.ok(ids.includes(S.ex) && ids.includes(S.lbl), "узяті й закриті лишились");
      assert.equal(rec(S.lbl).status, "done");
      assert.equal((await histEntries())[0].kind, "flow-restore");
      /* повернення на v1 поверх v3 — downgrade */
      const cur = readJson("it1", "flow.json");
      const v1sha = commitRawFlow("it1", { flows: [{ id: "a", title: "A", nodes: [], edges: [] }] });
      commitRawFlow("it1", cur);
      await page.reload(); await page.waitForSelector(modeBtn("flow")); await openFlowMode(page);
      const bytes = [readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")];
      await page.evaluate(() => window.__dcOpenHistory("it1"));
      await page.locator(`#hist-panel [data-act="flow-restore"][data-sha="${v1sha}"]`).click();
      await page.locator(`#hist-panel [data-act="flow-restore-confirm"][data-sha="${v1sha}"]`).click();
      await wf(page, () => window.__dcLastToast() === "agErrDowngrade");
      assert.deepEqual([readFileRaw("it1", "flow.json"), readFileRaw("it1", "flow-edits.json")], bytes, "downgrade: нічого не змінено");
    });

    await t.test("10. журнал особистий: нова ітерація й превʼю без flow-edits.json; git задачі його не містить", async () => {
      assert.equal(existsSync(file("it1", "flow-edits.json")), true, "у джерелі він є");
      const made = await post("/api/iteration", { from: "it1" });
      assert.ok(made.ok !== false && (made.id || made.iteration), JSON.stringify(made));
      const newId = made.id || (made.iteration && made.iteration.id);
      const dir = path.join(taskDir, "iterations", newId);
      assert.equal(existsSync(path.join(dir, "flow.json")), true, "решту макета скопійовано");
      for (const n of EDITS) assert.equal(existsSync(path.join(dir, n)), false, `${n} не копіюється в нову ітерацію`);
      const pub = await startServer(taskDir, { portBase: PORT_BASE, liga: true });
      try {
        const built = await (await fetch(`${pub.url}/api/publish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ build_only: true }) })).json();
        assert.ok(built.ok, JSON.stringify(built));
        const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(path.join(d, x.name)) : [path.join(d, x.name)]));
        const files = walk(built.dir);
        assert.ok(files.some((f) => f.endsWith("index.html")), "збірку не порожню");
        assert.deepEqual(files.filter((f) => /flow-edits/.test(f)), [], "превʼю без журналу правок");
      } finally { pub.child.kill(); }
      const tracked = gitOut("log", "--all", "--name-only", "--format=").split("\n");
      assert.equal(tracked.some((f) => /flow-edits/.test(f)), false, "git задачі не містить журналу");
      assert.ok(tracked.some((f) => f === "iterations/it1/flow.json"), "а flow.json у ньому є");
      assert.deepEqual(pe, [], "жодного необробленого винятку на сторінці");
    });
  } finally { await page.close(); }
});
