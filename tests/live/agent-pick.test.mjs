/**
 * Вибір елемента з композера (B3b) проти ПІДРОБНОГО `claude`: те, що видно лише в браузері. Тести ПОСЛІДОВНО (смуга портів — на кожен тест своя).
 *   1 кнопка → стрілка й бурштинова обвідка → клік по заголовку: чип із назвою, ні піна, ні форми; відправка несе рядок «Context element», чип зникає, назва — в повідомленні
 *   2 Esc під час вибору: чипа нема, секція лишається відкритою
 *   3 `C` під час вибору: вибір знято, увімкнено приціл коментаря; кнопка вибору знімає приціл
 *   4 чип переживає переїзд в панель і перезавантаження; ✕ його прибирає
 *   5 «Огляд» знімає вибір і вимикає кнопку
 *   6 композер над острівцем: Esc під час вибору вертає фокус на кнопку, другий Esc закриває секцію
 *   7 чистий перегляд і «Задачі» посеред вибору: покриття не лишається, чипа нема
 */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { MODE, P, ROOT, boot as bootKit, field, openInside, send } from "./_agent-kit.mjs";

const PICK_PORT_BASE = 50500;
const ESC_PORT_BASE = 50600;
const AIM_PORT_BASE = 50700;
const KEEP_PORT_BASE = 50800;
const MODE_PORT_BASE = 50900;
const FOCUS_PORT_BASE = 51100;
const AWAY_PORT_BASE = 51200;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

function claude(name) {
  const dir = mkdtempSync(path.join(tmpdir(), "dc-pick-"));
  const log = path.join(dir, "fake.log");
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sys.argv[3]), sys.argv[4])))";
  const cmd = execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, name, log], { encoding: "utf8" }).trim();
  return { log, env: { DEAI_AGENT_CLAUDE_CMD: cmd } };
}
const contents = (log) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [])
  .filter((r) => r.kind === "user").map((r) => JSON.parse(r.msg).message.content);
const boot = (t, port, a) => bootKit(browser, t, port, null, ["t1"], a.env);

const PICK = '[data-agm-act="pick"]';
const CHIP = '[data-agm-act="context-remove"]';
const COVER = (page) => page.locator("#frame").contentFrame().locator("[data-deai-marks] .cv.own");
const OUTLINE = (page) => page.locator("#frame").contentFrame().locator("[data-deai-marks] .pk.own");
/** Точка над заголовком макета в координатах сторінки (клік отримує покриття помічника, тож `locator.click` тут не годиться). */
async function overHeading(page) {
  const b = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  return [b.x + 10, b.y + b.height / 2];
}
async function pickHeading(page) {
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  const [x, y] = await overHeading(page);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await page.waitForSelector(CHIP, { timeout: 10000 });
}
const comments = (page) => page.evaluate(async () => {
  const r = await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
  const j = await r.json();
  return (Array.isArray(j) ? j : j.comments ?? []).length;
});

test("1: вибір дає чип без піна й форми; повідомлення несе рядок «Context element», а чат — назву", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, PICK_PORT_BASE, a);
  await openInside(page);
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  assert.equal(await page.locator(PICK).getAttribute("aria-pressed"), "true");
  assert.equal(await COVER(page).evaluate((e) => getComputedStyle(e).cursor), "default", "стрілка, а не приціл");
  const [x, y] = await overHeading(page);
  await page.mouse.move(x, y);
  await OUTLINE(page).waitFor();
  assert.equal(await OUTLINE(page).evaluate((e) => getComputedStyle(e).outlineColor), "rgb(251, 188, 85)", "обвідка коментатора");
  await page.mouse.click(x, y);
  await page.waitForSelector(CHIP, { timeout: 10000 });
  assert.match(await page.locator(`${P} .ds-chip:not(.ds-chip--ro) .ds-chip__label`).innerText(), /^h1 «holovna»$/);   // поруч стоїть чип екрана (крок 6)
  assert.equal(await comments(page), 0, "піна нема");
  assert.equal(await page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose").count(), 0, "форми нема");
  assert.equal(await page.locator(PICK).getAttribute("aria-pressed"), "false");
  await field(page).fill("зроби більшим");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--user .agc-ubr__t`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-msg--user .agc-ubr__t`).innerText(), "h1 «holovna»");
  await page.waitForSelector(CHIP, { state: "detached" });
  for (let i = 0; i < 200 && !contents(a.log).length; i++) await page.waitForTimeout(50);   // репліка в чаті зʼявляється раніше, ніж підробка прочитає свій рядок
  const [blocks] = contents(a.log);
  assert.match(blocks.findLast((b) => b.text?.startsWith("Context elements")).text, /^Context elements the designer picked[\s\S]*Context element 1: \{.*"selector": "body > h1".*<h1>holovna<\/h1>/);
  assert.deepEqual(page.__errors, []);
});

test("2: Esc під час вибору знімає лише вибір", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, ESC_PORT_BASE, a);
  await openInside(page);
  await page.locator('[data-agm-act="place"][data-place="island"]').click();
  await page.waitForSelector("#hud .ds-island__top .ds-reply__ta");
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await COVER(page).waitFor({ state: "detached" });
  assert.equal(await page.locator(CHIP).count(), 0);
  assert.equal(await page.locator("#hud .ds-island__top .ds-reply__ta").count(), 1, "секція відкрита");
  await page.locator(PICK).click();
  await COVER(page).waitFor();
  await page.locator(PICK).click();
  await COVER(page).waitFor({ state: "detached" });
});

test("3: один приціл: `C` знімає вибір і вмикає приціл коментаря; кнопка вибору знімає приціл", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, AIM_PORT_BASE, a);
  await openInside(page);
  await page.waitForFunction(() => typeof window.__dcCmtAim === "function");
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.keyboard.press("c");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  await COVER(page).waitFor({ state: "detached" });
  await page.locator(PICK).click();
  await COVER(page).waitFor();
  await page.waitForFunction(() => window.__dcCmtAim() === false);
});

test("4: чип переживає переїзд і перезавантаження; ✕ його прибирає", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, KEEP_PORT_BASE, a);
  await openInside(page);
  await pickHeading(page);
  await page.locator('[data-agm-act="place"][data-place="island"]').click();
  await page.waitForSelector(`#hud .ds-island__top ${CHIP}`);
  await page.locator('[data-agm-act="place"][data-place="panel"]').click();
  await page.waitForSelector(`${P} ${CHIP}`);
  await page.reload();
  await openInside(page);
  await page.waitForSelector(`${P} ${CHIP}`, { timeout: 20000 });
  await page.locator(`${P} ${CHIP}`).click();
  await page.waitForSelector(CHIP, { state: "detached" });
});

test("5: «Огляд» знімає вибір, і вибирати там нема чим", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, MODE_PORT_BASE, a);
  await openInside(page);
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.locator(MODE("overview")).click();
  await page.waitForSelector(PICK, { state: "detached", timeout: 10000 });   // поза «Макетом» композера нема зовсім, тож і кнопки
  await COVER(page).waitFor({ state: "detached", timeout: 10000 });   // і покриття не лишається в рамці під полотном
  await page.locator(MODE("layout")).click();
  await page.waitForFunction(() => document.querySelector('[data-agm-act="pick"]')?.disabled === false, null, { timeout: 10000 });
  assert.equal(await page.locator(PICK).getAttribute("aria-pressed"), "false");
  assert.equal(await COVER(page).count(), 0);
});

test("6: Esc під час вибору вертає фокус на кнопку, і другий Esc закриває композер над острівцем", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, FOCUS_PORT_BASE, a);
  await openInside(page);
  await page.locator('[data-agm-act="place"][data-place="island"]').click();
  await page.waitForSelector("#hud .ds-island__top .ds-reply__ta");
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");                       // фокус не чіпаємо: він у макеті
  await COVER(page).waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement?.matches('[data-agm-act="pick"]'), null, { timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#hud .ds-island__top .ds-reply__ta", { state: "detached", timeout: 5000 });
});

test("7: чистий перегляд і «Задачі» посеред вибору не лишають ні покриття, ні чипа", async (t) => {
  const a = claude("handshake");
  const { page } = await boot(t, AWAY_PORT_BASE, a);
  await openInside(page);
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await page.waitForFunction(() => document.documentElement.classList.contains("cv-clean"));
  await COVER(page).waitFor({ state: "detached" });
  await page.locator("#cv-unclean").click();
  await openInside(page);
  await page.locator(PICK).click();
  await COVER(page).waitFor({ timeout: 10000 });
  await page.click('#tabs [data-act="home"]');
  await page.click('#tasks-home .th-card[data-id="t1"]');
  await openInside(page);
  assert.equal(await COVER(page).count(), 0);
  assert.equal(await page.locator(PICK).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(CHIP).count(), 0);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
