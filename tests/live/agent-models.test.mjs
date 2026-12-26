/**
 * Перелік моделей у меню композера — у справжньому браузері з підробним `claude` (шов: `models` і `probe` сценарію):
 *   1 перелік є: назви й другий рядок від `claude`, вибір надсилає `value`, рівні — лише моделі, клавіші й Esc як в інших меню; хто відповів — у підказці
 *   2 перелік пізній: спершу псевдоніми; відкрите меню міняється саме, фокус і рядок під рукою на місці
 *   3 переліку нема: псевдоніми без версій
 *   4 чужий текст із тегами лишається текстом; довга назва при панелі 280 не розпирає смугу й меню
 * Знімки — лише коли задано `DEAI_SHOTS`.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { boot, openInside, field, send, addPin, persisted, P, ROOT } from "./_agent-kit.mjs";
import { guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 30100;
const SHOTS = process.env.DEAI_SHOTS || null;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

/** Команда підробного `claude` зі сценарієм `turn_text`, доповненим `extra`; `log` — його журнал. */
function fake(extra) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-models-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; sc = dict(s.SCENARIOS['turn_text'], **json.loads(sys.argv[3])); print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sc), sys.argv[2] + '/claude.log')))";
  const cmd = execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(extra)], { encoding: "utf8" }).trim();
  return { cmd, log: path.join(dir, "claude.log") };
}
const model = (value, resolvedModel, about, efforts) => ({ value, resolvedModel, displayName: value, description: about, ...(efforts ? { supportsEffort: true, supportedEffortLevels: efforts } : {}) });
const LIST = [model("sonnet", "claude-sonnet-5-6", "Щоденна робота", ["low", "medium", "high"]), model("opus", "claude-opus-5-6", "Складні задачі"), model("haiku", "claude-haiku-4-5", "Швидка")];

const trigger = (page) => page.locator(`${P} [data-agm-menu="model"]`);
const menu = (page) => page.locator("#agc-menu-model");
const labels = (page, config = "model") => menu(page).locator(`[data-config="${config}"]`).evaluateAll((els) => els.map((e) => e.querySelector(".ds-menu__label").firstChild.textContent));
const values = (page, config = "model") => menu(page).locator(`[data-config="${config}"]`).evaluateAll((els) => els.map((e) => e.dataset.value));
const focused = (page) => page.evaluate(() => { const e = document.activeElement; return e?.closest("#agc-menu-model") ? { value: e.dataset.value, top: e.getBoundingClientRect().top } : null; });
/** Меню доїхало: жодна його анімація не йде (не «почекали трохи»). */
const settled = (page) => menu(page).evaluate((m) => Promise.all(m.getAnimations().map((x) => x.finished.catch(() => {}))));
const boxOf = (page) => menu(page).evaluate((m) => { const r = m.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight, sw: m.scrollWidth, cw: m.clientWidth }; });
const fitsIn = (b) => b.left >= 0 && b.right <= b.vw && b.top >= 0 && b.bottom <= b.vh && b.sw <= b.cw + 1;
const openMenu = async (page) => { await trigger(page).click(); await menu(page).locator('[data-config="model"]').first().waitFor({ state: "visible", timeout: 10000 }); };

async function open(t, port, extra, { width = null, viewport = null } = {}) {
  const f = fake(extra);
  const got = await boot(browser, t, port, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: f.cmd });
  const { page } = got;
  if (viewport) await page.setViewportSize(viewport);
  if (width) { await page.evaluate((w) => localStorage.setItem("dc-agent-w", String(w)), width); await page.reload(); }
  await openInside(page);
  return { ...got, log: f.log };
}
const named = (page, name) => page.waitForFunction((v) => document.querySelector('#agent-panel [data-agm-menu="model"] .ds-btn__label')?.textContent === v, name, { timeout: 30000 });

test("1: перелік від `claude`: назви, другий рядок, вибір, рівні моделі, клавіші, хто відповів", async (t) => {
  const { page } = await open(t, PORT_BASE, { models: LIST });
  await openMenu(page);
  await page.waitForFunction(() => /5\.6/.test(document.querySelector("#agc-menu-model")?.textContent ?? ""), null, { timeout: 30000 });
  assert.deepEqual(await values(page), ["sonnet", "opus", "haiku"]);
  assert.deepEqual(await labels(page), ["Sonnet 5.6", "Opus 5.6", "Haiku 4.5"]);
  assert.doesNotMatch(await menu(page).innerText(), /Складні задачі/);
  assert.equal(await menu(page).locator('[data-value="opus"]').getAttribute("data-tip"), "Складні задачі");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  assert.equal((await focused(page))?.value, "opus");
  await page.keyboard.press("Escape");
  await menu(page).waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.agmMenu), "model", "фокус повернувся на кнопку");
  await openMenu(page);
  await menu(page).locator('[data-value="sonnet"]').click();
  await named(page, "Sonnet 5.6");
  await openMenu(page);
  assert.deepEqual(await values(page, "effort"), ["low", "medium", "high"]);
  await page.keyboard.press("Escape");
  await field(page).fill("привіт");
  await send(page).click();
  await page.waitForFunction(() => /^Відповів: /.test(document.querySelector('#agent-panel [data-agm-menu="model"]')?.dataset.tip ?? ""), null, { timeout: 30000 });
  assert.equal(await trigger(page).locator(".ds-btn__label").textContent(), "Sonnet 5.6");
  assert.deepEqual(page.__errors, []);
});

test("2: перелік приходить пізно: відкрите меню міняється саме, фокус і рядок під рукою на місці", async (t) => {
  const { page, log } = await open(t, PORT_BASE + 100, { models: LIST, probe: "hold" });
  await openMenu(page);
  assert.deepEqual(await labels(page), ["Opus", "Fable", "Sonnet", "Haiku"]);
  await page.waitForFunction(() => document.activeElement?.closest("#agc-menu-model"), null, { timeout: 5000 });     // меню саме ставить фокус на вибране після відкриття
  await page.waitForTimeout(600);                                     // і доїжджає анімацією
  await menu(page).locator('[data-config="model"][data-value="sonnet"]').focus();
  const was = await focused(page);
  await page.evaluate(() => { window.__held = document.activeElement; });
  writeFileSync(`${log}.models`, "");
  await page.waitForFunction(() => /Sonnet 5\.6/.test(document.querySelector("#agc-menu-model")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await menu(page).evaluate((m) => m.matches(":popover-open")), true, "меню не закрилось");
  const now = await focused(page);
  assert.equal(now?.value, "sonnet");
  assert.equal(await page.evaluate(() => document.activeElement === window.__held), true, "той самий вузол");
  assert.ok(Math.abs(now.top - was.top) <= 2, `рядок під рукою зрушив: ${was.top} → ${now.top}`);
  assert.deepEqual((await values(page)).slice(0, 3), ["sonnet", "opus", "haiku"]);
  assert.deepEqual(page.__errors, []);
});

test("2b: пункт у фокусі зник із пізнього переліку — фокус переходить на вибраний у тому самому відкритому меню", async (t) => {
  const { page, log } = await open(t, PORT_BASE + 150, { models: LIST, probe: "hold" });
  await openMenu(page);
  await page.waitForFunction(() => document.activeElement?.closest("#agc-menu-model"), null, { timeout: 5000 });
  await page.waitForTimeout(600);
  await menu(page).locator('[data-config="model"][data-value="fable"]').focus();
  writeFileSync(`${log}.models`, "");
  await page.waitForFunction(() => /Sonnet 5\.6/.test(document.querySelector("#agc-menu-model")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal((await values(page)).includes("fable"), false);
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest("#agc-menu-model:popover-open")), true, "фокус не впав на сторінку");
  assert.deepEqual(page.__errors, []);
});

test("2c: пізній перелік, довший за той, з яким меню відкрили, — меню лишається у вікні: і з фокусом на пункті, що лишився, і з тим, що зник", async (t) => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...model(i ? `m${i}` : "sonnet", null, "Опис"), resolvedModel: undefined, displayName: `Дуже довга назва моделі номер ${i}, що переноситься на другий рядок` }));
  for (const [n, value] of ["sonnet", "fable"].entries()) {
    const { page, log } = await open(t, PORT_BASE + 160 + n * 5, { models: many, probe: "hold" }, { width: 280, viewport: { width: 1024, height: 720 } });
    await openMenu(page);
    await settled(page);
    await menu(page).locator(`[data-config="model"][data-value="${value}"]`).focus();
    writeFileSync(`${log}.models`, "");
    await page.waitForFunction(() => /номер 11/.test(document.querySelector("#agc-menu-model")?.textContent ?? ""), null, { timeout: 30000 });
    await settled(page);
    const box = await boxOf(page);
    assert.ok(fitsIn(box), `${value}: ${JSON.stringify(box)}`);
    assert.deepEqual(page.__errors, []);
  }
});

test("3: переліку нема — псевдоніми без версій", async (t) => {
  const { page } = await open(t, PORT_BASE + 200, { probe: "error" });
  await page.waitForTimeout(8000);                                    // проба вже відповіла помилкою, опит карток це прочитав
  await openMenu(page);
  assert.deepEqual(await labels(page), ["Opus", "Fable", "Sonnet", "Haiku"]);
  assert.doesNotMatch(await menu(page).innerText(), /\d\.\d/);
  assert.deepEqual(page.__errors, []);
});

const EVIL = '<img src=x onerror="window.__pwn=1">';
const LONG = "Claude Opus 5.6 із дуже довгою назвою для перевірки вузької панелі (1M context, preview)";
const HOSTILE = [model("evil", null, `<script>window.__pwn=2</script>${EVIL}`), model("long", null, LONG)];

test("4: чужий текст лишається текстом; довга назва при панелі 280 не розпирає ні смугу, ні меню", async (t) => {
  const list = [{ ...HOSTILE[0], displayName: EVIL, resolvedModel: undefined }, { ...HOSTILE[1], displayName: LONG, resolvedModel: undefined }];
  const { page } = await open(t, PORT_BASE + 300, { models: list }, { width: 280, viewport: { width: 1024, height: 720 } });
  await openMenu(page);
  await page.waitForFunction(() => /onerror/.test(document.querySelector("#agc-menu-model")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await menu(page).locator("img, script").count(), 0);
  assert.equal(await page.evaluate(() => window.__pwn), undefined);
  await settled(page);
  const box = await boxOf(page);
  assert.ok(fitsIn(box), `меню в межах вікна й без горизонтальної прокрутки: ${JSON.stringify(box)}`);
  await menu(page).locator('[data-value="long"]').click();
  await page.waitForFunction(() => /…/.test(document.querySelector('#agent-panel [data-agm-menu="model"]')?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await page.locator(P).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true, "панель не гортається вбік");
  const [b, p] = await Promise.all([send(page).boundingBox(), page.locator(P).boundingBox()]);
  assert.ok(b.x + b.width <= p.x + p.width + 1, "«↑» лишається в панелі");
  const [mine, panel] = await Promise.all([trigger(page).boundingBox(), page.locator(P).boundingBox()]);      // довга назва обрізається у своєму ряду й не вилазить за панель
  assert.ok(mine.x >= panel.x && mine.x + mine.width <= panel.x + panel.width + 1, "кнопка моделі в межах панелі");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "long-name-closed-1024-panel280.png") });
  assert.deepEqual(page.__errors, []);
});

/** Смуга композера: скільки в ній рядів, чи обрізана назва моделі й чи щось вилазить. */
const bar = (page) => page.evaluate(() => {
  const el = document.querySelector("#agent-panel .ds-composer__bar");
  const seen = [...el.querySelectorAll("button")].filter((b) => b.offsetParent && !b.closest("[popover]"));
  const label = el.querySelector('[data-agm-menu="model"] .ds-btn__label');
  return { rows: new Set(seen.map((b) => Math.round(b.getBoundingClientRect().top + b.offsetHeight / 2))).size, over: el.scrollWidth - el.clientWidth,
    cut: label.scrollWidth > label.clientWidth, word: el.querySelector('[data-agm-menu="mode"] .ds-btn__label').getClientRects().length > 0,
    ring: !!el.querySelector(".agc-ring"), stop: !!el.querySelector('[data-agm-act="cancel"]'), acts: seen.map((b) => b.dataset.agmAct || b.dataset.agmMenu || "") };
});
const NAMES = ["Opus 5.6", "Sonnet 5.6", "Opus 5.6 · 1M", LONG];
const WIDTHS = [280, 308, 560];
async function measure(page, where) {
  const out = [];
  for (const w of WIDTHS) {
    await page.evaluate((v) => document.documentElement.style.setProperty("--agent-w", `${v}px`), w);
    await page.waitForTimeout(250);
    for (const name of NAMES) {
      await page.evaluate((n) => { document.querySelector('#agent-panel [data-agm-menu="model"] .ds-btn__label').textContent = n; }, name);
      out.push({ where, w, name: name === LONG ? "long" : name, ...await bar(page) });
    }
  }
  return out;
}

test("5: смуга композера — один ряд на 280, 308 і 560, з ходом і без, у «Чаті», «Картках» і відкритій картці", async (t) => {
  const { page } = await open(t, PORT_BASE + 800, { turns: [[{ op: "text", chunks: ["one"] }], [{ op: "text", chunks: ["start"] }, { op: "wait" }]], models: LIST });
  await page.waitForTimeout(1500);
  const all = [...await measure(page, "chat")];
  await field(page).fill("перший");
  await send(page).click();
  await page.locator(`${P} .agc-ring`).waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  all.push(...await measure(page, "chat-ring"));
  await field(page).fill("другий");
  await send(page).click();
  await page.locator(`${P} [data-agm-act="cancel"]`).waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  all.push(...await measure(page, "chat-run"));
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.waitForTimeout(500);
  all.push(...await measure(page, "cards-run"));
  await addPin(page, "Картка", 80);
  await persisted(page, "Картка");
  await page.locator(`${P} .ag-body .ag-it`).filter({ hasText: "Картка" }).locator("button.ag-t").click();
  await page.locator(`${P} .agc-cardhead`).waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  all.push(...await measure(page, "card"));
  for (const m of all) t.diagnostic(`${m.where} ${m.w} ${m.name}: rows ${m.rows}, over ${m.over}, cut ${m.cut}, ring ${m.ring}, stop ${m.stop}, word ${m.word}`);
  /* Назва режиму стоїть завжди, крім тісноти: 280 з кільцем чи «Зупинити», 308 — з обома разом. */
  const hidden = (m) => (m.w === 280 && (m.ring || m.stop)) || (m.w === 308 && m.ring && m.stop);
  assert.deepEqual(all.filter((m) => m.word === hidden(m)).map((m) => `${m.where} ${m.w} ${m.name}: word ${m.word}`), [], "назва режиму");
  const tall = all.filter((m) => m.rows !== 1 || m.over > 0).map((m) => `${m.where} ${m.w} ${m.name}`);
  assert.deepEqual(tall, [], "один ряд і нічого не вилазить");
  assert.deepEqual(all.filter((m) => m.w === 560 && m.name !== "long" && m.cut).map((m) => `${m.where} ${m.name}`), [], "на 560 звичайна назва ціла");
});

test("знімки меню (лише з DEAI_SHOTS)", { skip: !SHOTS }, async (t) => {
  mkdirSync(SHOTS, { recursive: true });
  const cases = [["list", { models: LIST }, "sonnet"], ["opus-levels", { models: LIST }, "opus"], ["aliases", { probe: "error" }, null],
    ["long-name", { models: [{ ...HOSTILE[1], displayName: LONG, resolvedModel: undefined }, ...LIST] }, "long"]];
  let port = PORT_BASE + 400;
  for (const [name, extra, pick] of cases) {
    const { page } = await open(t, port, extra, { width: 280, viewport: { width: 1440, height: 900 } });
    for (const vw of [1440, 1024]) {
      for (const w of [280, 308]) {
        await page.setViewportSize({ width: vw, height: vw === 1440 ? 900 : 720 });
        await page.evaluate((v) => localStorage.setItem("dc-agent-w", String(v)), w);
        await page.reload();
        await openInside(page);
        await openMenu(page);
        await page.waitForTimeout(6000);
        if (pick && vw === 1440 && w === 280) await menu(page).locator(`[data-value="${pick}"]`).click(); else await page.keyboard.press("Escape");
        await openMenu(page);
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, `${name}-${vw}-panel${w}.png`) });
        await page.keyboard.press("Escape");
      }
    }
    port += 100;
  }
});

guardRealDeai(test);
