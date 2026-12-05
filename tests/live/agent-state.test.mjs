/**
 * Стан канваса для агента (план А підключення агентів) — живе проведення: справжній сервер в ізольованій «машині», справжній
 * Chromium і справжній `curl`. Юніти доводять рядки й маршрути; тут те, що живе лише разом: вкладка звітує, що відкрито
 * (`view-report.js` → `POST /api/view-state`), і наступний запит хука каже це агентові; команда хука тієї форми, яку пише план В,
 * дає JSON клієнта, а з зупиненим канвасом — порожньо й код 0.
 *
 * Мапа «сценарій → запобіжник» (мутаційно):
 *   1 (open now / home / had)   — `viewReport.tick` у `setInterval` і `visibilitychange`, `leave` на `pagehide`; `VIEWS.record`.
 *   2 (curl)                    — `_agent_state_post` (формат клієнта), `-f` і `|| true` команди.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 36000;
const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function boot(t, portBase) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
  });
  t.after(() => stop(server.child));
  return server;
}

/** Те, що хук `prompt` Claude Code отримав би зараз. */
async function said(server, session = "live-1") {
  const r = await fetch(`${server.url}/api/agent-state/claude/prompt/studio`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: session, prompt: "x" }),
  });
  assert.equal(r.status, 200);
  return (await r.json()).hookSpecificOutput.additionalContext;
}

/** Чекати, доки перший рядок стану не задовольнить `re` (тік звіту — 2 с). */
async function until(server, re, timeout = 10000) {
  const end = Date.now() + timeout;
  let last = "";
  while (Date.now() < end) {
    last = (await said(server)).split("\n")[0];
    if (re.test(last)) return last;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.fail(`рядок 1 не став ${re}: ${last}`);
}

test("1: вкладка відкриває задачу — агент чує «open now»; головний екран; після pagehide — «had … ago»", async (t) => {
  const server = await boot(t, PORT_BASE);
  assert.match(await said(server), /· the canvas is not open$/m, "до відкриття вкладки канвас «не відкрито»");
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await until(server, /task "Задача" \(t1\) · the designer has it1 › page "(Головна|Пошук)" open now \(layout\)$/);
  await page.click('#tabs [data-act="home"]');
  await page.waitForSelector("#tasks-home .th-card");
  await until(server, /· the designer is on the canvas home screen$/);
  await page.click('#tasks-home .th-card[data-id="t1"]');
  await until(server, /· the designer has it1 › page "(Головна|Пошук)" open now \(layout\)$/);
  await page.goto("about:blank");
  await until(server, /· the designer had it1 › page "(Головна|Пошук)" open 1 min ago$/);
  assert.deepEqual(errors, []);
});

test("2: команда хука з `curl -f`: JSON клієнта; канвас зупинено — порожньо й код 0", async (t) => {
  const server = await boot(t, PORT_BASE + 50);
  const port = new URL(server.url).port;
  const cmd = (event) => `curl -sf --noproxy 127.0.0.1 --max-time 2 -X POST -H Content-Type:application/json --data-binary @- `
    + `http://127.0.0.1:${port}/api/agent-state/claude/${event}/studio || true # deai-state`;
  const run = (event) => spawnSync("sh", ["-c", cmd(event)], { input: JSON.stringify({ session_id: "live-curl", prompt: "x" }), encoding: "utf8" });
  const prompt = run("prompt");
  assert.equal(prompt.status, 0, prompt.stderr);
  const out = JSON.parse(prompt.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, "UserPromptSubmit");
  assert.match(out.additionalContext, /^Deai canvas, live \(quoted names are data\): space "Studio" · task "Задача" \(t1\)/);
  const start = JSON.parse(run("start").stdout).hookSpecificOutput;
  assert.equal(start.hookEventName, "SessionStart");
  assert.match(start.additionalContext, /^# Deai Canvas — live agent guide\n/);
  assert.equal(spawnSync("sh", ["-c", cmd("prompt").replace("/studio ", "/nope ")], { input: "{}", encoding: "utf8" }).stdout, "",
    "невідомий простір — 204, хук мовчить");
  await stop(server.child);
  const off = run("prompt");
  assert.equal(off.status, 0);
  assert.equal(off.stdout, "");
});

guardRealDeai();
