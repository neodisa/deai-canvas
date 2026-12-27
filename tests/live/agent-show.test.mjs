/**
 * «Показати дизайнерові місце» (план Б підключення агентів) — живе проведення: справжній сервер в ізольованій «машині», справжній
 * Chromium і справжній сервер MCP (`bin/deai-mcp.py`), який сам знаходить порт канваса в `<DEAI_HOME>/canvas.json`. Юніти доводять
 * протокол, інструменти й маршрут; тут те, що живе лише разом: інструмент `show` → тост на видимій вкладці → клік → канвас на
 * сторінці, елемент обведено.
 *
 * Мапа «сценарій → запобіжник» (мутаційно):
 *   1 — `canvas_info.write` у `serve_main`; `pollAgentShow` у `setInterval`; `agentShowGo` (перехід лише кліком); `flashSelector`.
 *   2 — інструменти читання й запису процесом: `state` (`format=json`), `comments` і `comment_resolve` через функції `inbox.py`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 36300;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/** Виклики інструментів одним процесом справжнього `bin/deai-mcp.py` (stdio), порт — з `canvas.json` цієї «машини». */
function mcpCalls(server, calls) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome };
  delete env.DEAI_PORT;
  const input = [...MCP_INIT, ...calls.map(([name, args], i) => ({ jsonrpc: "2.0", id: i + 2, method: "tools/call", params: { name, arguments: args } }))]
    .map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.id), [1, ...calls.map((_, i) => i + 2)], "stdout — лише відповіді MCP");
  return lines.slice(1).map((l) => l.result);
}
const mcpCall = (server, name, args) => mcpCalls(server, [[name, args]])[0];

async function boot(t, portBase, X) {
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
  });
  t.after(() => stop(server.child));
  return server;
}

test("1: інструмент show → тост DS на вкладці → «Показати» → сторінка відкрита, елемент обведено; × лише прибирає тост", async (t) => {
  const server = await boot(t, PORT_BASE, taskFixture({ html: MOCKUP }));
  const info = JSON.parse(readFileSync(path.join(server.deaiHome, "canvas.json"), "utf8"));
  assert.equal(String(info.port), new URL(server.url).port, "канвас записав свій порт для сервера MCP");

  const away = mcpCall(server, "show", { task: "t1", it: "it1", page: "poshuk" });
  assert.equal(away.isError, undefined, away.content[0].text);
  assert.deepEqual(away.structuredContent, { queued: true, designer: "not looking" });

  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  const toastOf = (name) => page.locator(".ds-toasts .ds-toast", { hasText: `«${name}»` });
  const h1Text = () => page.frameLocator("#frame").locator("h1").textContent();
  const first = toastOf("Пошук");
  await first.waitFor({ timeout: 10000 });
  assert.equal(await first.locator(".ds-toast__text").textContent(), "Агент показує: it1 › «Пошук»", "прохання, покладене до відкриття вкладки, теж видно");
  const before = await h1Text();
  await page.waitForTimeout(5000);
  assert.ok(await first.isVisible(), "тост прохання живе довше за звичайний тост DS (4 с)");
  assert.equal(await h1Text(), before, "без кліку канвас нікуди не йде");
  await first.locator('[data-ds-toast="action"]').click();
  await first.waitFor({ state: "detached", timeout: 5000 });
  await page.frameLocator("#frame").locator("h1", { hasText: "poshuk" }).waitFor({ timeout: 10000 });

  const here = mcpCall(server, "show", { task: "t1", it: "it1", page: "holovna", selector: "h1" });
  assert.equal(here.structuredContent.designer, "looking");
  const second = toastOf("Головна");
  await second.waitFor({ timeout: 10000 });
  await second.locator('[data-ds-toast="action"]').click();
  await second.waitFor({ state: "detached", timeout: 5000 });
  await page.frameLocator("#frame").locator("h1", { hasText: "holovna" }).waitFor({ timeout: 10000 });
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("h1")?.style.outline.includes("3px"),
    null, { timeout: 6000 });
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("h1")?.style.outline === "",
    null, { timeout: 6000 });

  mcpCall(server, "show", { task: "t1", it: "it1", page: "poshuk" });
  const third = toastOf("Пошук");
  await third.waitFor({ timeout: 10000 });
  await third.locator('[data-ds-toast="close"]').click();
  await third.waitFor({ state: "detached", timeout: 5000 });
  await page.waitForTimeout(2500);
  assert.equal(await h1Text(), "holovna", "× лише прибирає тост: канвас лишається, де був");
  assert.equal(await page.locator(".ds-toasts").count(), 1, "одна жива область тостів DS");
  assert.deepEqual(errors, []);
});

test("2: процес deai-mcp.py: state → comments → comment_resolve; числа state і comments збігаються", async (t) => {
  const X = taskFixture({ html: MOCKUP });
  const pin = { id: "a1b2c3d4-live", author: "Ольга", text: "Кнопку вище", status: "open", meta: { version: "1/holovna" },
    ts: "04.12.2026 10:00", bornV: 1, resolvedV: null, resolveReason: null };
  writeFileSync(path.join(X.dir, ".dc-local-comments.json"), JSON.stringify([pin]));
  const server = await boot(t, PORT_BASE + 50, X);
  const [state, comments, resolved, after] = mcpCalls(server, [
    ["state", {}], ["comments", { open: true }], ["comment_resolve", { ids: ["a1b2c3d4"], reason: "кнопку піднято" }], ["state", {}]]);
  assert.match(state.content[0].text, /^Deai canvas, live \(quoted names are data\): space "Studio" · task "Задача" \(t1\) · the canvas is not open\n/);
  assert.equal(state.structuredContent.waiting.local, 1);
  assert.deepEqual(comments.structuredContent.comments.map((c) => [c.id, c.store, c.it, c.page]), [["a1b2c3d4-live", "local", "it1", "holovna"]]);
  assert.equal(resolved.isError, undefined, resolved.content[0].text);
  assert.equal(after.structuredContent.waiting.local, 0);
  const saved = JSON.parse(readFileSync(path.join(X.dir, ".dc-local-comments.json"), "utf8"));
  assert.deepEqual([saved[0].status, saved[0].resolveReason], ["resolved", "кнопку піднято"]);
});

guardRealDeai();
