/**
 * Картки «Зовні» (крок 3) проти СПРАВЖНЬОГО `bin/deai-mcp.py`: агент дизайнера — окремий процес, який чекає, бере, питає й зникає.
 *   1 віддано й ніхто не слухає: «чекає агента», × забирає; вкладок і моделі нема
 *   2 агент чекає — «Стежить за канвасом» без фрази; віддана картка взята: «працює · з ГГ:ХХ»; друга, поки він зайнятий, — «у черзі», «Підключено»
 *   3 репліка агента — «Чекають на вас»; відповідь на картці йде в нитку й віддає картку знову
 *   4 тримач зник — «агент не відповідає», «↑» і ×
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { ROOT, boot, openInsideRaw, addPin, persisted, P } from "./_agent-kit.mjs";
import { guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 30800;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

/** Агент у вікні дизайнера: один живий MCP-сервер (тримач картки — саме його процес). */
function ownAgent(t, server) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  delete env.DEAI_AGENT_RUNNER;
  const child = spawn("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { env, stdio: ["pipe", "pipe", "inherit"] });
  t.after(() => child.kill("SIGKILL"));
  const waiting = new Map();
  let buf = "", id = 1;
  child.stdout.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); waiting.get(m.id)?.(m.result); waiting.delete(m.id); }
  });
  const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const request = (method, params) => new Promise((done) => { id += 1; waiting.set(id, done); send({ id, method, params }); });
  const ready = request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } }).then(() => send({ method: "notifications/initialized" }));
  return {
    call: async (name, args = {}) => { await ready; const r = await request("tools/call", { name, arguments: args }); assert.notEqual(r.isError, true, r.content?.[0]?.text); return r.structuredContent; },
    kill: () => new Promise((done) => { child.once("exit", done); child.kill("SIGKILL"); }),
  };
}

const rowOf = (page, text) => page.locator(`${P} .ag-it`).filter({ hasText: text });
const word = (page, text, re) => page.waitForFunction(([t0, s]) => [...document.querySelectorAll("#agent-panel .ag-it")].some((n) => n.textContent.includes(t0) && new RegExp(s).test(n.querySelector(".ag-w")?.textContent ?? "")), [text, re], { timeout: 25000 });
const status = (page, re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector("#agent-panel .agc-own__status")?.textContent ?? ""), re, { timeout: 25000 });
const phrase = (page) => page.locator(`${P} .agc-own [data-own="prompt"]`);

async function outside(t, port) {
  const k = await boot(browser, t, port, "long");
  await openInsideRaw(k.page);
  await k.page.locator(`${P} [data-agm="tabs"]`).waitFor({ timeout: 20000 });
  await k.page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await k.page.locator(`${P} .agc-own`).waitFor({ timeout: 20000 });
  let y = 60;
  for (const text of ["Альфа", "Бета"]) { await addPin(k.page, text, y); await persisted(k.page, text); y += 100; }
  await rowOf(k.page, "Альфа").locator("[data-card-send]").waitFor({ timeout: 20000 });
  return k;
}

test("1: віддано й ніхто не слухає — «чекає агента», × забирає", async (t) => {
  const { page } = await outside(t, PORT_BASE);
  assert.equal(await page.locator(`${P} [data-agm="tabs"]`).count(), 0, "вкладки «Чат» у «Зовні» нема");
  assert.equal(await page.locator(`${P} [data-agm-menu]`).count(), 0, "режиму й моделі нема");
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await word(page, "Альфа", "чекає агента");
  assert.equal(await page.locator(`${P} [data-card-all]`).textContent().then((s) => s.trim()), "Віддати всі · 1");
  assert.equal(await page.locator(`${P} .agc-own__status`).count(), 1, "картка про агента стоїть під переліком");
  assert.equal(await page.locator(`${P} .agc-own`).textContent().then((x) => /Стежить за канвасом/.test(x)), false);
  await rowOf(page, "Альфа").locator("[data-card-cancel]").click();
  await rowOf(page, "Альфа").locator("[data-card-send]").waitFor({ timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("2–4: агент чекає, бере, питає, отримує відповідь і зникає", { timeout: 180000 }, async (t) => {
  const { page, server } = await outside(t, PORT_BASE + 100);
  const agent = ownAgent(t, server);
  const got = agent.call("comment_wait", { seconds: 90 });
  await status(page, "Стежить за канвасом");
  assert.equal(await phrase(page).count(), 0, "агент уже чекає: фрази нема");
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  const card = (await got).card;
  assert.match(String(card.text), /Альфа/);
  await word(page, "Альфа", "працює · live · з \\d\\d:\\d\\d$");
  await rowOf(page, "Бета").locator("[data-card-send]").click();
  await word(page, "Бета", "у черзі");
  await status(page, "^Підключено");
  assert.equal(await phrase(page).count(), 0);

  await agent.call("comment_reply", { id: String(card.id).slice(0, 8), text: "Уточніть, будь ласка", task: "t1" });
  await word(page, "Альфа", "^#1 · Головна · чекає$");
  const field = rowOf(page, "Альфа").locator(".ds-reply__ta");
  await field.waitFor({ timeout: 25000 });
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/cards\/send$/.test(new URL(r.url()).pathname)) sent.push(JSON.parse(r.postData() || "{}")); });
  /* Запис нитки повільний: віддача мусить іти лише після нього, інакше сервер прочитає нитку без відповіді. */
  const order = [];
  await page.route("**/api/local-comments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await new Promise((done) => setTimeout(done, 2000));
    const res = await route.fetch();
    order.push("saved");
    return route.fulfill({ response: res });
  });
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/cards\/send$/.test(new URL(r.url()).pathname)) order.push("send"); });
  await field.fill("Зробіть більшим");
  await field.press("Enter");
  await word(page, "Альфа", "чекає агента|у черзі");
  assert.deepEqual(sent.map((s) => s.cards.length), [1], "відповідь віддала картку знову");
  assert.deepEqual(order, ["saved", "send"], "віддача — після запису нитки з відповіддю");

  const second = (await agent.call("comment_wait", { seconds: 30 })).card;
  assert.match(String(second.text), /Бета/, "за порядком віддачі");
  await word(page, "Бета", "працює");
  await agent.kill();
  await word(page, "Бета", "агент не відповідає");
  const beta = rowOf(page, "Бета");
  assert.equal(await beta.locator("[data-card-send]").count(), 1);
  await beta.locator("[data-card-cancel]").click();
  await word(page, "Бета", "^#2 · Головна$");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
