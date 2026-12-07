/**
 * «Підключити агента до простору» (0.42, доводка) — живе проведення: справжній сервер в ізольованій «машині» (теки клієнтів — у тимчасовій
 * домівці), справжній Chromium. Юніти (`offers-model`, `offers-view`, `offers-wiring`) стережуть правило, розмітку й проводку; тут — що діалог
 * справді зʼявляється, пише файли, не повертається після закриття, іде ПІСЛЯ «Що нового» й не лягає поверх палітри.
 *
 * Мапа «сценарій → запобіжник»: 1 `agentsOfferWanted` + `ensureHookState`; 2 `openAgentsOffer` (дії рядків, «Готово», `adoptHookState`);
 * 3 `lsSet(agentsOfferKey)`; 4–5 правило показу; 6 черга `offersTick`; 7 `shellModalOpen`; 8 збій запису → `frAgentFailed`.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 65000;
const REAL = JSON.parse(readFileSync(new URL("../../app/whats-new.json", import.meta.url), "utf8"));
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };
const DLG = ".cv-ask-scrim .ao";
const WN = ".cv-ask-scrim .wn";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function boot(t, agents) {
  const X = taskFixture({ html: () => "<!doctype html><h1>Фікстура</h1>" });
  const server = await startServer(null, {
    portBase: PORT_BASE, env: CLEAN,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
  });
  t.after(() => stop(server.child));
  for (const rel of agents) {
    const p = path.join(server.home, ...rel.split("/").filter(Boolean));
    if (rel.endsWith("/")) mkdirSync(p, { recursive: true });
    else { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, "{}\n"); }
  }
  server.current = (await (await fetch(`${server.url}/api/update`)).json()).current;
  return server;
}
async function open(t, server, { whatsNew = false, init = null } = {}) {
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  if (init) await context.addInitScript(...(Array.isArray(init) ? init : [init]));
  if (whatsNew) await context.route("**/app/whats-new.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ [server.current]: REAL["0.43.0"] }) }));
  const page = await context.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  return page;
}
const rows = (page) => page.locator(`${DLG} .set-row[data-agent]`).evaluateAll((els) => els.map((e) => `${e.dataset.agent}:${e.dataset.state}`));
const seen = (page) => page.evaluate(() => localStorage.getItem("dc-agents-offer:studio"));

test("1–3: знайдені агенти не підключені → діалог; «Підключити» пише файли; «Готово»; після перезавантаження нема", async (t) => {
  guardRealDeai();
  const s = await boot(t, [".claude/", ".codex/"]);
  const page = await open(t, s);
  await page.waitForSelector(DLG, { timeout: 15000 });
  assert.match(await page.locator(`${DLG} h2`).textContent(), /Підключити агента до простору «Studio»\?/);
  assert.deepEqual(await rows(page), ["claude:missing", "codex:missing"]);
  for (const gone of [".fr-files", "#fr-run-cmd", '[data-v="othercopy"]']) assert.equal(await page.locator(`${DLG} ${gone}`).count(), 0, gone);
  assert.equal((await page.locator(`${DLG} [data-a="cancel"]`).textContent()).trim(), "Не зараз");
  await page.click(`${DLG} [data-agent="codex"] [data-v="agent"]`);
  await page.waitForSelector(`${DLG} [data-agent="codex"][data-state="ok"]`, { timeout: 15000 });
  assert.match(readFileSync(path.join(s.spaces[0].path, ".codex", "config.toml"), "utf8"), /mcp_servers\.deai/, "файли агента записано");
  assert.equal((await page.locator(`${DLG} [data-a="ok"]`).textContent()).trim(), "Готово");
  assert.equal(await page.locator(`${DLG} [data-a="cancel"]`).count(), 0, "«Не зараз» замінено на «Готово»");
  await page.click(`${DLG} [data-a="ok"]`);
  await page.waitForSelector(DLG, { state: "detached" });
  assert.equal(await seen(page), s.current);
  await page.reload();
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(DLG).count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("3: «Не зараз» закриває і не повертається після перезавантаження", async (t) => {
  const s = await boot(t, [".claude/"]);
  const page = await open(t, s);
  await page.waitForSelector(DLG, { timeout: 15000 });
  await page.click(`${DLG} [data-a="cancel"]`);
  await page.waitForSelector(DLG, { state: "detached" });
  assert.equal(await seen(page), s.current);
  await page.reload();
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(DLG).count(), 0);
});

test("4–5: хтось уже підключений чи нікого не знайдено — діалогу нема", async (t) => {
  const s = await boot(t, [".claude/", ".codex/"]);
  const r = await fetch(`${s.url}/api/agents-md`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ space: "studio", agent: "codex", connect: true }) });
  assert.equal(r.status, 200);
  const page = await open(t, s);
  await page.waitForTimeout(3500);
  assert.equal(await page.locator(DLG).count(), 0, "агент уже підключений");
  const s2 = await boot(t, []);
  const page2 = await open(t, s2);
  await page2.waitForTimeout(3500);
  assert.equal(await page2.locator(DLG).count(), 0, "нікого не знайдено");
});

test("6: спершу «Що нового», після його закриття — «Підключити»", async (t) => {
  const s = await boot(t, [".claude/"]);
  writeFileSync(path.join(s.deaiHome, "update.json"), JSON.stringify({ last_update: { from: "0.0.1", to: s.current, at: 1760000000 } }));
  const page = await open(t, s, { whatsNew: true });
  await page.waitForSelector(WN, { timeout: 15000 });
  await page.waitForTimeout(2000);
  assert.equal(await page.locator(DLG).count(), 0, "«Підключити» чекає");
  await page.keyboard.press("Escape");
  await page.waitForSelector(DLG, { timeout: 10000 });
  assert.equal(await page.locator(WN).count(), 0);
});

test("7: не поверх відкритої палітри — чекає її закриття", async (t) => {
  const s = await boot(t, [".claude/"]);
  const page = await open(t, s, { init: [(v) => { try { localStorage.setItem("dc-agents-offer:studio", v); } catch (e) { /* */ } }, s.current] });
  await page.waitForTimeout(500);
  await page.waitForTimeout(500);
  assert.equal(await page.locator(DLG).count(), 0, "на цій версії вже закривали");
  await page.keyboard.press("Control+k");
  await page.locator("#palq").waitFor({ state: "visible" });
  await page.evaluate(() => { localStorage.removeItem("dc-agents-offer:studio"); return window.__dcWhatsNewCheck(); });
  await page.waitForTimeout(3000);
  assert.equal(await page.locator(DLG).count(), 0, "поверх палітри не відкривається");
  await page.keyboard.press("Escape");
  await page.waitForSelector(DLG, { timeout: 10000 });
});

test("9: після збою запису (перемальовка) «Не зараз» і далі закриває діалог й пише версію", async (t) => {
  const s = await boot(t, [".claude/"]);
  const page = await open(t, s);
  await page.waitForSelector(DLG, { timeout: 15000 });
  await page.route("**/api/agents-md", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : r.continue()));
  await page.click(`${DLG} [data-agent="claude"] [data-v="agent"]`);
  await page.waitForFunction(() => /Не вдалося|не вдалося/.test(document.body.innerText) || document.querySelector(".cv-toast, #toast, [role=status]"), null, { timeout: 10000 });
  await page.waitForTimeout(500);
  assert.equal(await page.locator(`${DLG} [data-agent="claude"][data-state="missing"]`).count(), 1, "діалог перемальовано, агент не підключений");
  await page.click(`${DLG} [data-a="cancel"]`);
  await page.waitForSelector(DLG, { state: "detached", timeout: 5000 });
  assert.equal(await seen(page), s.current);
});

test("10: після відповіді без ok (перемальовка) клік по підкладці закриває діалог й пише версію", async (t) => {
  const s = await boot(t, [".claude/"]);
  const page = await open(t, s);
  await page.waitForSelector(DLG, { timeout: 15000 });
  await page.route("**/api/agents-md", (r) => (r.request().method() === "POST"
    ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, agents: [{ id: "claude", name: "Claude Code", state: "missing" }], hook: { state: "missing" } }) })
    : r.continue()));
  await page.click(`${DLG} [data-agent="claude"] [data-v="agent"]`);
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(DLG).count(), 1, "діалог лишається після невдалого підключення");
  await page.mouse.click(4, 4);
  await page.waitForSelector(DLG, { state: "detached", timeout: 5000 });
  assert.equal(await seen(page), s.current);
});

test("8: збій запису — тост, діалог лишається", async (t) => {
  const s = await boot(t, [".claude/"]);
  const page = await open(t, s);
  await page.waitForSelector(DLG, { timeout: 15000 });
  await page.route("**/api/agents-md", (r) => (r.request().method() === "POST" ? r.abort("failed") : r.continue()));
  await page.click(`${DLG} [data-agent="claude"] [data-v="agent"]`);
  await page.waitForFunction(() => /Не вдалося змінити файли/.test(document.querySelector("#cv-toast.show")?.textContent ?? ""), null, { timeout: 8000 });
  assert.equal(await page.locator(DLG).count(), 1, "діалог лишився");
  assert.equal(await page.locator(`${DLG} [data-agent="claude"][data-state="missing"]`).count(), 1);
});
