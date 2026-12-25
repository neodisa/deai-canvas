/**
 * Контекст простору (D2) і картка «Що змінилось» (C2) в одному вікні, проти ПІДРОБНОГО `claude`: чип, «Налаштування» й приховані кадри ходять по
 * тому самому фокусу, тій самій шапці й тому самому чату. Файл макета править САМ тест, поки хід чекає дозволу: підробка файлів не пише.
 *   a  поки знімається картинка: чип контексту, Escape, ще раз, клік у макет, набір — доходить кожна літера; картка цього ходу й наступного
 *   b  одразу після відправки «Налаштування → Контекст», «Знайти контекст», скасувати, назад у макет, набір — те саме
 *   c  змінили інструкції й теки при живому процесі: картка є; те саме, коли друге повідомлення чекає в черзі за ходом: картки обох
 *   d  чип зʼявляється й зникає, поки картка в чаті: вид лишається внизу, кнопки картки тримають фокус і вибраний бік
 * Браузер — як у дизайнера (див. `agent-turn-picture.test.mjs`): оболонка на `localhost`, прихований кадр з `127.0.0.1`.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { addToChat, COUNTER, FAKE, P, addPin, boot as bootKit, field, openInside, persisted, send } from "./_agent-kit.mjs";

const TYPE_PORT_BASE = 24300;
const AWAY_PORT_BASE = 24400;
const CHANGED_PORT_BASE = 24500;
const CHIP_PORT_BASE = 24600;

const OFF = ["AvoidUnnecessaryBeforeUnloadCheckSync", "BoundaryEventDispatchTracksNodeRemoval", "DestroyProfileOnBrowserClose", "DialMediaRouteProvider",
  "GlobalMediaControls", "HttpsUpgrades", "LensOverlay", "MediaRouter", "PaintHolding", "ThirdPartyStoragePartitioning", "BlockOriginHeaderModificationOnRedirect",
  "Translate", "AutoDeElevate", "OptimizationHints", "msForceBrowserSignIn", "msEdgeUpdateLaunchServicesPreferredVersion"];
const LAUNCH = { channel: "chromium", ignoreDefaultArgs: ["--disable-features=" + OFF.join(","), "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-popup-blocking", "--disable-ipc-flooding-protection"] };
/* ⛔ Змінні середовища прогону, якими агенти переносять свої теки, перекрили б тимчасовий HOME: сервер читав би справжні дані. */
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };

const CHIP = `${P} .ag-ctxbar [data-agm-act="context"]`;
const POP = "#ag-ctxpop";
const CARD = `${P} .agc-shot`;
/* Кінець ходу: з пінами — їхні результати, без пінів — рядок «Готово». */
const DONE = `${P} .agc-results, ${P} .agc-turn:not(.agc-turn--err)`;
const PERM = `${P} .agc-card--perm:not(:has(.agc-card__done)) [data-agm-act="perm"]`;
const HIDDEN = 'iframe[data-turn-shot][src*="shot=1"]';
const LETTERS = 20;

let browser;
test.before(async () => { browser = await chromium.launch(LAUNCH); });
test.after(async () => { await browser?.close(); });

guardRealDeai();

const inFrame = (page) => page.frameLocator("#frame");
const mockup = (dirs) => path.join(dirs.t1, "iterations", "it1", "holovna", "index.html");
/** Той самий текст щоразу (мітка картинки тримається за нього), міняється лише колір і розмір заголовка. */
const write = (dirs, color, size = 32) => writeFileSync(mockup(dirs), '<!doctype html><html><body style="margin:0">'
  + `<h1 style="color:${color};font-size:${size}px">title</h1><textarea id="t" style="width:300px;height:80px"></textarea></body></html>`);

const projects = (server, names) => names.map((name) => {
  const dir = path.join(server.home, "projects", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "CLAUDE.md"), "x".repeat(4000));
  return dir;
});
const entry = (server) => JSON.parse(readFileSync(path.join(server.deaiHome, "spaces.json"), "utf8")).spaces[0];
function setFolders(server, folders) {
  const file = path.join(server.deaiHome, "spaces.json");
  const registry = JSON.parse(readFileSync(file, "utf8"));
  registry.spaces[0].context = { folders, skills: [], pipeline: null, rev: 1 };
  writeFileSync(file, JSON.stringify(registry));
}

/** Канвас на `localhost` з підробним `claude`, журнал якого читає тест; `context` — простір уже має теку проєкту. */
async function boot(t, base, { context = true } = {}) {
  const seam = FAKE("perm_two_writes");
  const argv = JSON.parse(seam);
  const log = argv[argv.indexOf("--log") + 1];
  const kit = await bootKit(browser, t, base, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: seam, ...CLEAN });
  /* Набір сіє місце панелі в КОЖНУ рамку, і кімната знімка побачила б чуже сховище; у браузері людини цього нема. */
  await kit.context.addInitScript(() => { if (["/app/shot-room.html", "/app/shot-hold.html"].includes(location.pathname)) localStorage.removeItem("dc-agent-place"); });
  if (context) setFolders(kit.server, projects(kit.server, ["first"]));
  write(kit.dirs, "#000");
  await kit.page.goto(`${kit.server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(kit.page, 15000);
  await inFrame(kit.page).locator("#t").waitFor();
  await openInside(kit.page);
  /** Запуски підробки: по рядку `argv` на процес. */
  kit.launches = () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.kind === "argv").map((l) => l.msg).filter((m) => !m.includes("--no-session-persistence"));   // старт проби переліку моделей — не розмова
  return kit;
}

/** Відповідь сервера на «було» наступної відправки; ставити ДО відправки. */
const nextBefore = (page) => page.waitForResponse((r) => r.url().endsWith("/api/agent/picture") && r.request().postDataJSON().side === "before", { timeout: 60000 });
const stored = async (response) => assert.equal((await response).status(), 200, "«було» збережене");

async function sendPin(page) {
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
}
async function sendText(page, text) {
  await field(page).fill(text);
  await send(page).click();
}
/** Дозволяє все, що питає поточний хід, доки закритих ходів не стане `n`. */
async function finish(page, n) {
  const until = Date.now() + 40000;
  while ((await page.locator(DONE).count()) < n) {
    assert.ok(Date.now() < until, `хід ${n} не закінчився`);
    const allow = page.locator(PERM).first();
    if (await allow.count()) await allow.click().catch(() => {});
    await page.waitForTimeout(700);
  }
}
const cards = (page, n) => page.waitForFunction(([s, k]) => document.querySelectorAll(s).length === k, [CARD, n], { timeout: 60000 });

/** Клік у поле макета й двадцять літер: доходить кожна, курсор лишається там. */
async function typesInMockup(page) {
  await page.bringToFront();
  const area = inFrame(page).locator("#t");
  await area.fill("");
  await area.click();
  for (let i = 0; i < LETTERS; i++) { await page.keyboard.type("x"); await page.waitForTimeout(60); }
  assert.equal((await area.inputValue()).length, LETTERS);
  assert.equal(await area.evaluate((el) => el === el.ownerDocument.activeElement && el.ownerDocument.defaultView.frameElement === el.ownerDocument.defaultView.parent.document.activeElement), true);
}

test("a: чип відкрито, закрито, відкрито, клік у макет і набір, поки знімається картинка; картки цього ходу й наступного", { timeout: 300000 }, async (t) => {
  const { page, dirs } = await boot(t, TYPE_PORT_BASE);
  await page.waitForSelector(CHIP, { timeout: 20000 });
  let before = nextBefore(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await page.bringToFront();
  await send(page).click();
  await page.waitForSelector(HIDDEN, { state: "attached" });
  await page.locator(CHIP).click();
  await page.waitForSelector(`${POP}:popover-open .ag-ctxrow`);
  await page.keyboard.press("Escape");
  await page.waitForSelector(`${POP}:popover-open`, { state: "detached" });
  await page.locator(CHIP).click();
  await page.waitForSelector(`${POP}:popover-open .ag-ctxrow`);
  await typesInMockup(page);
  await stored(before);
  await page.waitForSelector(PERM);
  write(dirs, "#c00", 48);
  await finish(page, 1);
  await cards(page, 1);

  before = nextBefore(page);
  await page.bringToFront();
  await sendText(page, "and again");
  await page.waitForSelector(HIDDEN, { state: "attached" });
  await typesInMockup(page);
  await stored(before);
  await page.waitForSelector(PERM);
  write(dirs, "#00c", 40);
  await finish(page, 2);
  await cards(page, 2);
  assert.deepEqual(page.__errors, []);
});

test("b: одразу після відправки «Налаштування → Контекст», пошук і «Скасувати», назад у макет і набір; картки цього ходу й наступного", { timeout: 300000 }, async (t) => {
  const { page, dirs, server } = await boot(t, AWAY_PORT_BASE);
  const [found] = projects(server, ["found-repo"]);
  writeFileSync(path.join(server.home, ".claude.json"), JSON.stringify({ projects: { [found]: {} } }));
  let before = nextBefore(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await page.bringToFront();
  await send(page).click();
  await page.waitForSelector(HIDDEN, { state: "attached" });
  await page.locator('[data-act="settings"]').click();
  await page.locator('.set-nav [data-v="ctx"]').click();
  await page.locator('[data-v="find"]').click();
  await page.locator('[data-v="find-cancel"]').click();
  await page.waitForSelector('[data-v="find"]');
  await page.locator('[data-act="settings"]').click();
  await inFrame(page).locator("#t").waitFor();
  await typesInMockup(page);
  await stored(before);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForSelector(PERM);
  write(dirs, "#c00", 48);
  await finish(page, 1);
  await cards(page, 1);

  before = nextBefore(page);
  await page.bringToFront();
  await sendText(page, "and again");
  await stored(before);
  await typesInMockup(page);
  await page.waitForSelector(PERM);
  write(dirs, "#00c", 40);
  await finish(page, 2);
  await cards(page, 2);
  assert.deepEqual(entry(server).context.folders.map((f) => path.basename(f)), ["first"], "пошук скасовано: нічого не додано");
  assert.deepEqual(page.__errors, []);
});

test("c: інструкції й теки змінили при живому процесі — картка є; друге повідомлення в черзі за ходом — картки обох", { timeout: 420000 }, async (t) => {
  const { page, dirs, server, launches } = await boot(t, CHANGED_PORT_BASE);
  let before = nextBefore(page);
  await sendPin(page);
  await stored(before);
  await page.waitForSelector(PERM);
  write(dirs, "#c00", 48);
  await finish(page, 1);
  await cards(page, 1);
  assert.equal(launches().length, 1);

  await page.locator('[data-act="settings"]').click();
  await page.locator('.set-nav [data-v="ctx"]').click();
  await page.locator("#ctx-notes").fill("Answer in two sentences");
  const agents = path.join(entry(server).path, "AGENTS.md");     // файла ще нема: його створює перше збереження
  const saved = () => (existsSync(agents) ? readFileSync(agents, "utf8") : "");
  for (let i = 0; i < 100 && !saved().includes("two sentences"); i++) await page.waitForTimeout(100);
  assert.match(saved(), /two sentences/);
  await page.locator('[data-act="settings"]').click();
  await inFrame(page).locator("#t").waitFor();
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  /* Самі інструкції процес не перезапускають (вони не в підписі запуску): перезапуск дає нова тека. */
  setFolders(server, projects(server, ["first", "second"]));
  before = nextBefore(page);
  await sendText(page, "with the new context");
  await stored(before);
  await page.waitForSelector(PERM);
  assert.deepEqual(launches().map((a) => a.includes("--resume")), [false, true], "живий процес замінено, розмова та сама");
  write(dirs, "#00c", 40);
  await finish(page, 2);
  await cards(page, 2);

  before = nextBefore(page);
  await sendText(page, "a long one");
  await stored(before);
  await page.waitForSelector(PERM);
  setFolders(server, projects(server, ["first", "second", "third"]));
  write(dirs, "#080", 36);                                      // зміна першого ходу лежить ДО відправки другого: його «було» — вже з нею
  await page.waitForTimeout(2000);
  before = nextBefore(page);
  await sendText(page, "waits in the queue");
  await stored(before);
  await finish(page, 3);
  await cards(page, 3);
  await page.waitForSelector(PERM);                             // хід із черги пішов
  assert.equal(launches().length, 3);
  write(dirs, "#808", 44);
  await finish(page, 4);
  await cards(page, 4);
  assert.deepEqual(page.__errors, []);
});

const atEnd = (page) => page.evaluate((s) => {
  const c = document.querySelector(`${s} [data-agm="chat"]`);
  return { over: c.scrollHeight > c.clientHeight, end: c.scrollHeight - c.scrollTop - c.clientHeight < 8 };
}, P);
const holds = (el) => el.evaluate((n) => n === document.activeElement);

test("d: чип зʼявляється й зникає під карткою — вид лишається внизу, кнопки картки тримають фокус і вибраний бік", { timeout: 300000 }, async (t) => {
  const { page, dirs, server } = await boot(t, CHIP_PORT_BASE, { context: false });
  const before = nextBefore(page);
  await sendPin(page);
  await stored(before);
  await page.waitForSelector(PERM);
  write(dirs, "#c00", 48);
  await finish(page, 1);
  await cards(page, 1);
  assert.equal(await page.locator(CHIP).count(), 0);
  await page.setViewportSize({ width: VIEW.width, height: 560 });
  await page.bringToFront();
  const side = page.locator(`${CARD} [data-value="before"]`);
  await side.click();
  await page.evaluate((s) => { const c = document.querySelector(`${s} [data-agm="chat"]`); c.scrollTop = c.scrollHeight; }, P);
  assert.deepEqual(await atEnd(page), { over: true, end: true }, "свідок: чат довший за вікно");
  assert.equal(await holds(side), true);

  setFolders(server, projects(server, ["first"]));
  await page.waitForSelector(CHIP, { timeout: 30000 });
  await page.waitForTimeout(500);
  assert.deepEqual(await atEnd(page), { over: true, end: true });
  assert.equal(await holds(side), true);
  assert.equal(await page.locator(CARD).getAttribute("data-v"), "before");

  const show = page.locator(`${CARD} [data-agm-act="shot-show"]`);
  await show.focus();
  setFolders(server, []);
  await page.waitForSelector(CHIP, { state: "detached", timeout: 30000 });
  await page.waitForTimeout(500);
  assert.deepEqual(await atEnd(page), { over: true, end: true });
  assert.equal(await holds(show), true);
  assert.equal(await page.locator(CARD).getAttribute("data-v"), "before");
  assert.deepEqual(page.__errors, []);
});
