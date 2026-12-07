/**
 * «Підключити агента» (план В підключення агентів) — живе проведення: справжній сервер в ізольованій «машині» (тимчасові HOME і
 * DEAI_HOME; «встановлені» клієнти — їхні теки в тимчасовій домівці), справжній Chromium, справжні `sh` і `curl`. Юніти доводять
 * записувач, маршрут і розмітку; тут те, що живе лише разом: рядки за станами прототипу A–E і кнопки на диску; команда хука КОЖНОГО
 * клієнта, взята з файла, який записав канвас, → JSON цього клієнта, а з зупиненим канвасом — порожньо й код 0; автооновлення на
 * старті; «Інший агент».
 *
 * Мапа «сценарій → запобіжник» (мутаційно):
 *   1 (A–C: рядки, «Підключити», «Оновити», shared, «Відключити») — `agentRows`/`agentRowsHTML`, `agentsAgent`, `agentToastKey`;
 *       `agent_clients.connect`/`disconnect`/`_tracked`/`_exclude`.
 *   2 (команди з файлів) — `state_command` в адаптерах (`_state`, `_cursor_script`, `_copilot_hooks`); `hook_output` плану А.
 *   3 (D: автооновлення) — `upgrade_spaces` у `serve_main`.
 *   4 (E: нікого, «Інший агент») — `frAgentsNone`; `otherAgentConfig` і `othercopy`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, stop, waitBarReady, quietAgentsOffer } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 36600;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MCP = path.join(ROOT, "bin", "deai-mcp.py");
const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
/* Змінні тек клієнтів оточення прогону (агентська оболонка може мати свої) до сервера не доходять: виявлення — лише тимчасова домівка. */
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/* `agents` — «встановлені» клієнти в тимчасовій домівці: шлях з `/` наприкінці — тека, інакше — файл (Gemini CLI — `settings.json`). */
async function boot(t, portBase, { agents = [], machine = null } = {}) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase, env: CLEAN, ...(machine ? { machine } : {
      spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }] }),
  });
  t.after(() => stop(server.child));
  for (const rel of agents) {
    const p = path.join(server.home, ...rel.split("/").filter(Boolean));
    if (rel.endsWith("/")) mkdirSync(p, { recursive: true });
    else { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, "{}\n"); }
  }
  return server;
}

async function openAgents(t, server) {
  const context = await browser.newContext({ viewport: VIEW });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  t.after(() => context.close());
  await quietAgentsOffer(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await page.click('[data-act="settings"]');
  await page.waitForSelector(".set-nav", { timeout: 15000 });
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector(".fr-run", { timeout: 15000 });
  return { page, errors };
}

const ids = (page) => page.locator(".set-row[data-agent]").evaluateAll((els) => els.map((e) => `${e.dataset.agent}:${e.dataset.state}`));
const toastIs = (page, text) => page.waitForFunction((x) => document.querySelector("#cv-toast.show")?.textContent?.trim() === x, text, { timeout: 8000 });
const toastGone = (page) => page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
async function press(page, agent, label, after) {
  const b = page.locator(`[data-agent="${agent}"] [data-v="agent"]`);
  assert.equal((await b.textContent()).trim(), label, `${agent}: кнопка «${label}»`);
  await b.click();
  await page.waitForSelector(`[data-agent="${agent}"][data-state="${after}"]`, { timeout: 15000 });
}
const api = (server, body) => fetch(`${server.url}/api/agents-md`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ space: "studio", ...body }),
}).then((r) => r.json());

test("1: A → C — знайдені агенти не підключені; «Підключити», «Оновити», спільний файл у git, «Відключити» — на диску", async (t) => {
  const server = await boot(t, PORT_BASE, { agents: [".claude/", ".codex/", ".gemini/settings.json", ".cursor/"] });
  const space = server.spaces[0].path;
  const file = (rel) => path.join(space, ...rel.split("/"));
  const git = (...args) => spawnSync("git", ["-C", space, ...args], { env: GIT_ENV, encoding: "utf8" });
  git("init", "-q");
  mkdirSync(file(".gemini"));
  writeFileSync(file(".gemini/settings.json"), '{"mcpServers": {"figma": {"command": "figma"}}}\n');
  git("add", ".gemini/settings.json");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "team");
  const team = readFileSync(file(".gemini/settings.json"), "utf8");
  const { page, errors } = await openAgents(t, server);

  // A: чотири знайдені, нічого не підключено — нейтральна крапка, «не підключено», головна «Підключити»
  await page.waitForSelector('.set-row[data-agent="claude"]', { timeout: 15000 });
  assert.deepEqual(await ids(page), ["claude:missing", "codex:missing", "gemini:missing", "cursor:missing"]);
  assert.equal(await page.locator(".set-row[data-agent] .fr-ic--warn, .set-row[data-agent] .fr-ic--ok").count(), 0);
  assert.equal((await page.locator('[data-agent="codex"] .set-row-s').textContent()).trim(), "не підключено");
  assert.equal(await page.locator('.set-row[data-agent] .ctl--pri[data-v="agent"]').count(), 4);
  assert.deepEqual(await page.locator(".fr-files dt").allTextContents(), ["Claude Code", "Codex", "Gemini CLI", "Cursor"]);

  // B: Claude Code і Codex підключено; рядки не стрибають
  await press(page, "claude", "Підключити", "ok");
  await toastIs(page, "Claude Code підключено");
  await toastGone(page);
  await press(page, "codex", "Підключити", "ok");
  await toastIs(page, "Codex підключено");
  assert.match(readFileSync(file(".codex/config.toml"), "utf8"), /^# deai-mcp begin\n\[mcp_servers\.deai\]\n/);
  assert.deepEqual(await ids(page), ["claude:ok", "codex:ok", "gemini:missing", "cursor:missing"]);
  assert.equal(await page.locator('[data-agent="claude"] .set-row-s').count(), 0, "підключений рядок — без слова");

  // Cursor: підключено, потім хтось прибрав скрипт — «потрібно оновити» й «Оновити»
  await toastGone(page);
  await press(page, "cursor", "Підключити", "ok");
  unlinkSync(file(".cursor/deai-state.sh"));
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('.set-row[data-agent="cursor"][data-state="old"]', { timeout: 15000 });
  assert.equal((await page.locator('[data-agent="cursor"] .set-row-s').textContent()).trim(), "потрібно оновити");
  await toastGone(page);
  await press(page, "cursor", "Оновити", "ok");
  await toastIs(page, "Cursor оновлено");
  assert.ok(statSync(file(".cursor/deai-state.sh")).mode & 0o100, "скрипт хука — виконуваний");

  // C: налаштування Gemini CLI відстежує git — канвас їх не змінює; GEMINI.md (без шляхів і портів) — пише
  await toastGone(page);
  await press(page, "gemini", "Підключити", "shared");
  await toastIs(page, "Gemini CLI підключено");
  assert.equal((await page.locator('[data-agent="gemini"] .set-row-s').textContent()).trim(), ".gemini/settings.json у git — Deai його не змінює");
  assert.equal((await page.locator('[data-agent="gemini"] [data-v="agent"]').textContent()).trim(), "Відключити");
  assert.equal(readFileSync(file(".gemini/settings.json"), "utf8"), team, "файл команди — байт у байт");
  assert.match(readFileSync(file("GEMINI.md"), "utf8"), /@AGENTS\.md/);

  // «Відключити» Codex: блок TOML і хуки прибрано, файли, що стали порожніми, видалено; їхні рядки exclude теж
  await toastGone(page);
  await press(page, "codex", "Відключити", "missing");
  await toastIs(page, "Codex відключено");
  assert.equal(existsSync(file(".codex/config.toml")), false);
  assert.equal(existsSync(file(".codex/hooks.json")), false);
  const exclude = readFileSync(path.join(space, ".git", "info", "exclude"), "utf8");
  assert.doesNotMatch(exclude, /^\/\.codex\//m);
  assert.match(exclude, /^\/\.claude\/settings\.local\.json$/m);
  assert.equal(git("status", "--porcelain", "--untracked-files=all").stdout.split("\n").filter((l) => /\.(claude|cursor|mcp)/.test(l)).join("\n"), "",
    "записане канвасом git не бачить");
  assert.deepEqual(await ids(page), ["claude:ok", "codex:missing", "gemini:shared", "cursor:ok"]);
  assert.deepEqual(errors, []);
});

test("2: команда хука кожного клієнта з записаного файла → JSON клієнта; канвас зупинено → порожньо й код 0", async (t) => {
  const server = await boot(t, PORT_BASE + 20);
  const space = server.spaces[0].path;
  const read = (rel) => JSON.parse(readFileSync(path.join(space, ...rel.split("/")), "utf8"));
  for (const agent of ["claude", "codex", "gemini", "devin", "cursor", "copilot"]) {
    const r = await api(server, { agent, connect: true });
    assert.equal(r.state, "ok", `${agent}: ${JSON.stringify(r)}`);
  }
  const first = (groups) => groups[0].hooks[0].command;
  const claude = read(".claude/settings.local.json").hooks;
  const codex = read(".codex/hooks.json").hooks;
  const gemini = read(".gemini/settings.json").hooks;
  const devin = read(".devin/hooks.v1.json");
  const cursor = read(".cursor/hooks.json").hooks.sessionStart[0].command;
  const copilot = read(".github/hooks/deai.json").hooks.sessionStart[0].bash;
  const wrapped = (event) => (o) => o.hookSpecificOutput?.hookEventName === event ? o.hookSpecificOutput.additionalContext : null;
  const cases = [
    ["claude start", first(claude.SessionStart), wrapped("SessionStart")], ["claude prompt", first(claude.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["codex start", first(codex.SessionStart), wrapped("SessionStart")], ["codex prompt", first(codex.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["gemini start", first(gemini.SessionStart), wrapped("SessionStart")], ["gemini prompt", first(gemini.BeforeAgent), wrapped("BeforeAgent")],
    ["devin start", first(devin.SessionStart), wrapped("SessionStart")], ["devin prompt", first(devin.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["cursor start", cursor, (o) => o.additional_context ?? null], ["copilot start", copilot, (o) => o.additionalContext ?? null],
  ];
  const run = (cmd, session) => spawnSync("sh", ["-c", cmd], {
    cwd: space, encoding: "utf8", timeout: 20000,
    input: JSON.stringify({ session_id: session, sessionId: session, source: "startup", prompt: "a secret request of the designer" }),
  });
  for (const [name, cmd, pick] of cases) {
    const r = run(cmd, `live-${name.replace(" ", "-")}`);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    const text = pick(JSON.parse(r.stdout));
    assert.ok(typeof text === "string" && text.includes('Deai canvas, live (quoted names are data): space "Studio"'), `${name}: ${r.stdout.slice(0, 300)}`);
    assert.doesNotMatch(r.stdout, /a secret request/, `${name}: текст запиту людини не повертається`);
  }
  await stop(server.child);
  for (const [name, cmd] of cases) {
    const r = run(cmd, "live-stopped");
    assert.deepEqual([r.status, r.stdout], [0, ""], `${name}: канвас зупинено — тихо`);
  }
});

test("3: D — агент, підключений старішим Deai (old), канвас на старті доповнює сам; stale не чіпає", async (t) => {
  const first = await boot(t, PORT_BASE + 40);
  await stop(first.child);
  const space = first.spaces[0].path;
  const old = { command: "python3", args: [MCP, "--space", "studio"], tools: { state: { eager: true } } };
  mkdirSync(path.join(space, ".agents"));
  writeFileSync(path.join(space, ".agents", "mcp_config.json"), JSON.stringify({ mcpServers: { deai: old } }));
  const moved = { command: "python3", args: ["/moved/deai/bin/deai-mcp.py", "--space", "studio"] };
  mkdirSync(path.join(space, ".kiro", "settings"), { recursive: true });
  writeFileSync(path.join(space, ".kiro", "settings", "mcp.json"), JSON.stringify({ mcpServers: { deai: moved } }));
  const server = await boot(t, PORT_BASE + 60, { machine: first });
  const deadline = Date.now() + 15000;
  let rows = [];
  while (Date.now() < deadline) {
    rows = (await (await fetch(`${server.url}/api/agents-md?space=studio`)).json()).agents ?? [];
    if (rows.find((a) => a.id === "antigravity")?.state === "ok") break;
    await new Promise((done) => setTimeout(done, 250));
  }
  assert.deepEqual(rows.map((a) => [a.id, a.state, a.detected]), [["antigravity", "ok", false], ["kiro", "stale", false]]);
  const tools = JSON.parse(readFileSync(path.join(space, ".agents", "mcp_config.json"), "utf8")).mcpServers.deai.tools;
  assert.ok(Object.keys(tools).length > 10 && tools.publish?.eager === true, "повний набір інструментів");
  assert.deepEqual(JSON.parse(readFileSync(path.join(space, ".kiro", "settings", "mcp.json"), "utf8")).mcpServers.deai, moved);
});

test("4: E — агентів не знайдено: рядок без кнопки й без файлів; «Інший агент» кладе в буфер запис сервера deai", async (t) => {
  const server = await boot(t, PORT_BASE + 80);
  const { page, errors } = await openAgents(t, server);
  await page.waitForSelector(".fr-none", { timeout: 15000 });
  assert.equal((await page.locator(".fr-none").textContent()).trim(), "Агентів на цьому компʼютері не знайдено");
  assert.equal(await page.locator(".fr-files, [data-agent]").count(), 0);
  await page.click('[data-v="othercopy"]');
  await toastIs(page, "Налаштування скопійовано — вставте їх у список серверів MCP свого агента");
  assert.deepEqual(JSON.parse(await page.evaluate(() => navigator.clipboard.readText())),
    { mcpServers: { deai: { command: "python3", args: [MCP, "--space", "studio"] } } });
  assert.deepEqual(errors, []);
});

guardRealDeai();
