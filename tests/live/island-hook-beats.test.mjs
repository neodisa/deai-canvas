/**
 * Пігулка «Агент» показує «працює», поки агент працює у вікні САМОГО дизайнера (0.44, нотатка 342fd36c): справжній сервер в
 * ізольованій «машині» й справжній Chromium; хук `prompt` (як його шле curl клієнта) пише удар, пігулка в острівці стає «Працює»;
 * Stop-хук (`/api/autosync` із `cwd` простору) — «Готово»; відкрите питання агента в піні — «Чекає» (у пігулці, на вкладці задачі й у групі «Чекають на вас»).
 *
 * Мапа «сценарій → запобіжник» (мутаційно):
 *   1 (prompt → «Працює»)     — `_hook_beat` у `_agent_state_post`.
 *   2 (Stop → «Готово»/«Чекає») — `_hook_beat(…, None)` у `_autosync` (режим «за шляхом»).
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { COUNTER, MODE } from "./_agent-kit.mjs";
import { VIEW, guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 37000;
const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
const JSON_POST = { "Content-Type": "application/json" };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
guardRealDeai();

const island = (page) => page.evaluate(() => document.querySelector("#hud .ds-island__live")?.textContent.trim() ?? null);
const stateIs = (page, want) => page.waitForFunction((w) => document.querySelector("#hud .ds-island")?.dataset.state === w, want, { timeout: 15000 });

test("1+2: prompt-хук → «Працює»; Stop-хук → «Готово»; питання агента → «Чекає»", async (t) => {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase: PORT_BASE,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
  });
  t.after(() => stop(server.child));
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await stateIs(page, "idle");
  assert.equal(await island(page), "Агент");

  const hook = (p, body) => fetch(`${server.url}${p}`, { method: "POST", headers: JSON_POST, body: JSON.stringify(body) });
  assert.equal((await hook("/api/agent-state/claude/prompt/studio", { session_id: "own-window", prompt: "x" })).status, 200);
  await stateIs(page, "working");                       // фаза `dev` → слово «Працює»
  assert.equal(await island(page), "Агент: Працює");

  const spacePath = server.spaces[0].path;
  assert.equal((await hook("/api/autosync", { cwd: spacePath, session_id: "own-window" })).status, 200);
  await stateIs(page, "done");
  assert.equal(await island(page), "Агент: Готово");

  writeFileSync(path.join(X.dir, ".dc-local-comments.json"), JSON.stringify([
    { id: "p1", status: "open", text: "q", replies: [{ text: "Який варіант?", agent: true }] }]));
  await hook("/api/agent-state/claude/prompt/studio", { session_id: "own-window", prompt: "x" });
  /* Інший файл пінів сервер бачить сам, і коментатор перечитує його одразу (215405b7): відкрите питання видно ще до Stop-хука, і «Чекає» стоїть вище за «Працює». */
  await stateIs(page, "waiting");
  assert.equal(await island(page), "Агент: Чекає");
  await hook("/api/autosync", { cwd: spacePath, session_id: "own-window" });
  await page.locator('#tabs .tab-claude[aria-label="AI чекає на вас"]').waitFor({ timeout: 15000 });
  assert.equal(await island(page), "Агент: Чекає");
  /* «Чекає» — один клік до того, що чекає (у «Зовні» теж): панель із переліком, картка на екрані, фокус у її полі відповіді; так у всіх видах. */
  const group = page.locator("#agent-panel .ag-grp", { hasText: "Чекають на вас" });
  const row = group.locator(".ag-it", { hasText: "Який варіант?" });
  for (const view of ["layout", "flow", "overview"]) {
    await page.locator(MODE(view)).click();
    await page.locator("#agent-panel").waitFor({ state: "hidden" });
    await stateIs(page, "waiting");
    await page.locator(COUNTER).click();
    await row.waitFor({ timeout: 15000 });
    await page.waitForTimeout(700);
    assert.equal(await row.locator(".ds-reply__ta").evaluate((el) => el === document.activeElement), true, `${view}: фокус у полі відповіді`);
    await page.locator(COUNTER).click();
    await page.locator("#agent-panel").waitFor({ state: "hidden" });
  }
  assert.deepEqual(errors, []);
});
