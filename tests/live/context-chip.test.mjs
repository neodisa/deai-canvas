/**
 * Чип «Контекст» (D2) — те, що видно лише в браузері: свій рядок одразу під шапкою панелі в обох способах, поповер у верхньому
 * шарі вниз від чипа, фокус і клавіатура, перелік розмов, повернення з «Налаштувань», найвужче вікно разом із кільцем, вибраним
 * елементом, меню режиму й довгою назвою теки, дві мови; і справжня відповідь сервера на теки з диска та те, що дістав
 * запуск. `claude` — підробний.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { COUNTER, P, ROOT, boot, field, openInside, send, toChat } from "./_agent-kit.mjs";

const PORT_BASE = 20200;
const BAR = `${P} .ag-ctxbar`;
const CHIP = `${BAR} [data-agm-act="context"]`;
const POP = "#ag-ctxpop";
const LONG = "cabinet-of-the-client-web-application-with-a-very-long-name";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/** Теки проєктів і контекст простору в реєстрі машини: сервер читає його з диска щоразу. Не `Work`: у домівці фікстури вже є
 *  `work`, і на диску без розрізнення регістру тека лягла б туди — збережене написання не збіглося б із дисковим. */
function addContext(server) {
  const plain = path.join(server.home, "projects", LONG);
  const rich = path.join(server.home, "projects", "rich repo");
  mkdirSync(path.join(rich, ".claude", "skills", "r"), { recursive: true });
  mkdirSync(plain, { recursive: true });
  writeFileSync(path.join(plain, "CLAUDE.md"), "x".repeat(4000));
  writeFileSync(path.join(rich, ".claude", "skills", "r", "SKILL.md"), "---\nname: r\n---\n");
  setFolders(server, [plain, rich]);
  return { plain, rich };
}

function setFolders(server, folders) {
  const file = path.join(server.deaiHome, "spaces.json");
  const registry = JSON.parse(readFileSync(file, "utf8"));
  registry.spaces[0].context = { folders, skills: [], pipeline: null, rev: 1 };
  writeFileSync(file, JSON.stringify(registry));
}

const open = async (page) => {
  await page.locator(CHIP).click();
  await page.waitForSelector(`${POP}:popover-open .ag-ctxrow`);
};
const tone = (page, value) => page.waitForFunction(([s, v]) => document.querySelector(s)?.dataset.tone === v, [`${CHIP} .ag-ctx__dot`, value], { timeout: 8000 });
const way = (page, value) => page.locator(`${P} [data-agm="ways"] [data-value="${value}"]`).click();
/** Рядок чипа стоїть одразу під шапкою, поза чатом. */
const placed = (page) => page.evaluate((s) => {
  const panel = document.querySelector(s), bar = panel.querySelector(".ag-ctxbar"), top = panel.querySelector(".ag-top");
  const b = bar.getBoundingClientRect(), chip = bar.querySelector("button").getBoundingClientRect();
  return { under: Math.abs(b.top - top.getBoundingClientRect().bottom) <= 1, inChat: !!bar.closest(".agc-host, .ag-body"), x: Math.round(chip.x), y: Math.round(chip.y) };
}, P);

test("1: без контексту чипа нема; з контекстом він під шапкою на тому самому місці в обох способах", async (t) => {
  const { server, page } = await boot(browser, t, PORT_BASE, "two_turns");
  await openInside(page);
  assert.equal(await page.locator(CHIP).count(), 0);
  addContext(server);
  await page.reload();
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForSelector(CHIP, { timeout: 20000 });
  const inside = await placed(page);
  assert.deepEqual([inside.under, inside.inChat], [true, false]);
  assert.equal(await page.locator(`${P} [data-agm="composer"] [data-agm-act="context"]`).count(), 0, "у композері чипа нема");
  await way(page, "outside");
  await page.waitForSelector(CHIP);
  assert.deepEqual(await placed(page), inside);
  await open(page);
  assert.match(await page.locator(POP).textContent(), /Не передано/);
  assert.equal(await page.locator(`${CHIP} .ag-ctx__dot`).getAttribute("data-tone"), "ok", "сесії ще не було: не жовтий");
  assert.deepEqual(page.__errors, []);
});

test("2: клавіатура й Escape, перемальовка панелі, перелік розмов, «Налаштувати» й повернення", async (t) => {
  const { server, page } = await boot(browser, t, PORT_BASE + 10, "two_turns");
  const dirs = addContext(server);
  await page.reload();
  await openInside(page);
  await field(page).fill("go");
  await send(page).click();
  await page.waitForSelector(`${P} [data-agm-act="history"]`);
  await page.waitForSelector(CHIP, { timeout: 20000 });
  await page.locator(CHIP).focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`${POP}:popover-open .ag-ctxrow`);
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-ctx-set")), true);
  assert.match(await page.locator(POP).textContent(), /rich repo.*1 скіл/s);
  await page.evaluate(() => window.__dcAgmPaint());
  assert.equal(await page.locator(`${POP}:popover-open`).count(), 1);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.dataset?.agmAct === "context");
  assert.equal(await page.locator(`${POP}:popover-open`).count(), 0);
  assert.equal(await page.locator(P).isVisible(), true, "Escape закрив лише поповер");

  await page.locator(`${P} [data-agm-act="history"]`).click();
  await page.locator(`${P} .agc-hist`).waitFor();
  assert.equal(await page.locator(CHIP).count(), 0, "перелік розмов: чипа нема");
  await page.locator(`${P} [data-agm-act="history"]`).click();
  await page.waitForSelector(CHIP);

  await open(page);
  await page.click(`${POP} [data-ctx-set]`);
  await page.waitForSelector("#ctx-notes", { timeout: 15000 });
  assert.equal(await page.locator(`${POP}:popover-open`).count(), 0);
  renameSync(dirs.rich, `${dirs.rich} moved`);             // контекст змінився, поки дизайнер був у налаштуваннях
  await page.click('#tabs [data-act="tab"][data-val="t1"]');
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await tone(page, "warn");                                // раніше за CHIP_MIN_MS: прочитано одразу після повернення
  assert.deepEqual(page.__errors, []);
});

/** Вибрати заголовок макета кнопкою композера (як у `agent-pick`). */
async function pickHeading(page) {
  await page.waitForFunction(() => document.querySelector('[data-agm-act="pick"]')?.disabled === false, null, { timeout: 10000 });
  await page.locator('[data-agm-act="pick"]').click();
  await page.locator("#frame").contentFrame().locator("[data-deai-marks] .cv.own").waitFor({ timeout: 10000 });
  const b = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  await page.mouse.move(b.x + 10, b.y + b.height / 2);
  await page.mouse.click(b.x + 10, b.y + b.height / 2);
  await page.waitForSelector(`${P} [data-agm-act="context-remove"]`, { timeout: 10000 });
}

test("3: найвужче вікно з кільцем, вибраним елементом, меню режиму й довгою назвою теки; поповер вниз у межах панелі; обидві мови", async (t) => {
  const { server, page } = await boot(browser, t, PORT_BASE + 20, "turn_text");
  addContext(server);
  await page.setViewportSize({ width: 760, height: 800 });
  await page.reload();
  await openInside(page);
  await field(page).fill("go");
  await send(page).click();
  await page.locator(`${P} [data-agm-menu="ring"]`).waitFor({ timeout: 20000 });
  await pickHeading(page);
  for (const lang of ["uk", "en"]) {
    await page.evaluate((l) => localStorage.setItem("dc-lang", l), lang);
    await page.reload();
    if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
    await toChat(page);   // після перезавантаження задача відкривається на «Картках», а композер (кільце, режим) — у «Чаті»
    await page.waitForSelector(CHIP, { timeout: 20000 });
    for (const sel of ['[data-agm-menu="ring"]', '[data-agm-menu="mode"]', '[data-agm-act="context-remove"]']) {
      await page.locator(`${P} ${sel}`).waitFor({ timeout: 20000 });
    }
    const over = await page.evaluate((s) => { const p = document.querySelector(s); return p.scrollWidth - p.clientWidth; }, P);
    assert.ok(over <= 0, `${lang}: панель ширша на ${over}px`);
    assert.deepEqual(await placed(page).then((x) => [x.under, x.inChat]), [true, false], lang);
    await open(page);
    const [pop, chip, panel] = await Promise.all([POP, CHIP, P].map((s) => page.locator(s).boundingBox()));
    assert.ok(pop.y >= chip.y + chip.height, `${lang}: поповер не вниз від чипа`);
    assert.ok(Math.abs(pop.x - chip.x) <= 1, `${lang}: лівий край`);
    assert.ok(Math.abs((panel.x + panel.width - pop.x - pop.width) - (pop.x - panel.x)) <= 1, `${lang}: поля з боків різні`);
    assert.ok(pop.y + pop.height <= page.viewportSize().height, `${lang}: поповер за низом`);
    const name = page.locator(`${POP} .ag-ctxrow__n[title="${LONG}"]`);
    assert.equal(await name.evaluate((e) => e.scrollWidth > e.clientWidth), true, `${lang}: довга назва мала обрізатись`);
    assert.equal(await page.locator(POP).evaluate((e) => e.scrollWidth <= e.clientWidth), true, `${lang}: поповер прокручується вбік`);
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(page.__errors, []);
});

/** Підробний `claude` з власним журналом: прапори кожного запуску (`argv`) і кожне повідомлення (`user`). */
function logged(scenario) {
  const dir = mkdtempSync(path.join(tmpdir(), "dc-ctx-"));
  const log = path.join(dir, "fake.log");
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sys.argv[3]), sys.argv[4])))";
  const cmd = execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, scenario, log], { encoding: "utf8" }).trim();
  const rows = (kind) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [])
    .filter((r) => r.kind === kind).map((r) => r.msg);
  return { env: { DEAI_AGENT_CLAUDE_CMD: cmd }, argv: () => rows("argv"), said: () => rows("user").map((m) => JSON.stringify(JSON.parse(m).message.content)) };
}
const until = async (page, check, what) => {
  for (let i = 0; i < 400 && !check(); i++) await page.waitForTimeout(50);
  assert.ok(check(), what);
};
/** Рядки поповера як `[стан, назва, значення]`. */
const rows = (page) => page.locator(`${POP} .ag-ctxrow`).evaluateAll((list) => list.map((li) => [li.dataset.state,
  li.querySelector(".ag-ctxrow__n").textContent, li.querySelector(".ag-ctxrow__v").textContent]));
const dot = (page) => page.locator(`${CHIP} .ag-ctx__dot`).getAttribute("data-tone");

test("4: справжня відповідь сервера: теки з диска, одну прибрано посеред розмови — чип, поповер і те, що дістав `claude`", async (t) => {
  const a = logged("two_turns");
  const { server, page } = await boot(browser, t, PORT_BASE + 30, null, ["t1"], a.env);
  const rich = path.join(server.home, "projects", "rich repo");
  const gone = path.join(server.home, "projects", "gone-soon");
  mkdirSync(path.join(rich, ".claude", "skills", "r"), { recursive: true });
  mkdirSync(gone, { recursive: true });
  writeFileSync(path.join(rich, "CLAUDE.md"), "x".repeat(4000));
  writeFileSync(path.join(rich, ".claude", "skills", "r", "SKILL.md"), "---\nname: r\n---\n");
  setFolders(server, [rich, gone]);
  await page.reload();
  await openInside(page);
  await page.waitForSelector(CHIP, { timeout: 20000 });
  await open(page);
  assert.deepEqual(await rows(page), [["ok", "rich repo", "CLAUDE.md · 1 скіл"], ["ok", "gone-soon", ""]]);
  assert.equal(await dot(page), "ok");
  await page.keyboard.press("Escape");

  await field(page).fill("go");
  await send(page).click();
  await until(page, () => a.said().length === 1, "перше повідомлення не дійшло");
  const first = a.argv().at(-1).join("\n");
  assert.ok(first.includes(rich) && first.includes(gone), "обидві теки в запуску");
  await page.waitForSelector(`${P} [data-agm-act="history"]`);
  await page.locator(`${P} .agc-msg--agent, ${P} .agc-host`).first().waitFor();

  renameSync(gone, `${gone} moved`);
  await page.waitForSelector(CHIP);
  await open(page);                                          // відкриття читає заново
  await page.waitForSelector(`${POP} .ag-ctxrow[data-state="warn"]`, { timeout: 8000 });
  assert.deepEqual(await rows(page), [["idle", "Зміниться з наступного ходу", ""], ["ok", "rich repo", "CLAUDE.md · 1 скіл"], ["warn", "gone-soon", "теки нема"]]);
  assert.equal(await dot(page), "warn");
  await page.keyboard.press("Escape");

  await field(page).fill("again");
  await send(page).click();
  await until(page, () => a.said().length === 2, "друге повідомлення не дійшло");
  const note = a.said()[1], second = a.argv().at(-1);
  assert.match(note, /The space context changed since this conversation started/);
  assert.ok(note.includes(rich) && !note.includes(gone), "примітка називає лише теку, що є");
  assert.ok(a.argv().length >= 2 && second.includes("--resume"), "процес перезапущено з тією самою розмовою");
  const flag = (name) => second[second.indexOf(name) + 1];
  const rules = JSON.parse(flag("--settings")).permissions;
  const named = (list, dir) => list.some((r) => r.includes(dir));
  assert.ok(flag("--append-system-prompt").includes(rich) && !flag("--append-system-prompt").includes(gone), "системний промпт нового запуску прибраної теки не називає");
  assert.deepEqual([named(rules.allow, rich), named(rules.allow, gone)], [true, false], "читати прибрану теку вже не дано");
  assert.deepEqual([named(rules.deny, rich), named(rules.deny, gone)], [true, true], "про теку, якої не видно, заборона редагувати лишається");

  await page.waitForFunction((s) => !document.querySelector(s)?.matches(":popover-open"), POP);
  await open(page);
  await page.waitForFunction((s) => !document.querySelector(s).textContent.includes("наступного ходу"), POP, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});
