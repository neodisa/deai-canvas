/**
 * Коментарі команди картками — наскрізь: справжній канвас, підробний `claude` і ПІДСТАВНЕ сховище коментарів (HTTP на 127.0.0.1; сторінка дістає
 * його маршрутом Playwright, сервер — швом `sitecustomize`, що переписує вигадану адресу Supabase). Імена й слова — вигадані.
 *   1 відкритий коментар команди → «↑» → дозвіл → «Агент зробив»; нова репліка колеги відкриває картку знову
 *   2 запит написати команді: 2000 знаків із переносами цілими, кому — з коментарів; дозволено раз
 *   3 той самий id місцевий і командний — дві картки, хід командної не фарбує місцевий пін
 *   4 сховище лежить — рядок «не прочитались» із «Повторити»
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { hermeticLiga, LIGA_SB_HOST } from "./_liga-supabase.mjs";
import { MOCKUP, ROOT, P, addPin, persisted, openInsideRaw, field, send } from "./_agent-kit.mjs";
import { VIEW, stop, waitBarReady, quietAgentsOffer, guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 31300;
const SHOTS = process.env.DEAI_SHOTS || null;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const row = (id, n, text, extra = {}) => ({ id, project_id: "dc/t1", author: "Колега Тест", text, status: "open", fp: null, meta: { it: "it1", page: "holovna" }, ts: "26.12.2026 10:00", born_v: n, ...extra });

/** Підставне сховище: `db` живе в тесті, читають його й сервер, і сторінка. */
async function store(t) {
  const db = { comments: [], replies: [], down: false };
  const answer = (url) => {
    const u = new URL(url, "http://x");
    if (db.down) return { status: 500, body: { message: "stub down" } };
    const want = (u.searchParams.get("project_id") || "").replace(/^eq\./, "");
    const list = u.pathname.endsWith("/comment_replies") ? db.replies : db.comments;
    return { status: 200, body: list.filter((r) => !want || r.project_id === want) };
  };
  const server = createServer((req, res) => {
    const a = req.method === "GET" ? answer(req.url) : { status: 201, body: [] };
    res.writeHead(a.status, { "content-type": "application/json" });
    res.end(JSON.stringify(a.body));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return { db, answer, url: `http://127.0.0.1:${server.address().port}` };
}

function fake(scenario) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-team-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; sc = json.loads(sys.argv[3]); sc = s.SCENARIOS[sc] if isinstance(sc, str) else sc; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sc), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(scenario)], { encoding: "utf8" }).trim();
}

async function boot(t, port, scenario, rows = []) {
  const sb = await store(t);
  sb.db.comments.push(...rows);
  const shim = mkdtempSync(path.join(tmpdir(), "deai-team-shim-"));
  writeFileSync(path.join(shim, "sitecustomize.py"), `import urllib.request as u
_open = u.OpenerDirector.open
def open_(self, req, *a, **k):
    if isinstance(req, u.Request) and req.full_url.startswith('https://${LIGA_SB_HOST}'):
        req = u.Request(req.full_url.replace('https://${LIGA_SB_HOST}', '${sb.url}'), data=req.data, method=req.get_method(), headers=dict(req.header_items()))
    return _open(self, req, *a, **k)
u.OpenerDirector.open = open_
`);
  const dir = taskFixture({ html: MOCKUP }).dir;
  const server = await startServer(null, {
    portBase: port, supabase: true, env: { DEAI_AGENT_CLAUDE_CMD: fake(scenario), PYTHONPATH: shim },
    spaces: [{ name: "Liga", id: "liga", color: "space-2", legacy: true, roles: ["comments", "vcs", "publish"], tasks: { t1: { dir, title: "Задача t1" } } }],
  });
  t.after(() => stop(server.child));
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  const seen = await hermeticLiga(context);
  await context.route(`**/${LIGA_SB_HOST}/**`, (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS" };
    const a = req.method() === "GET" ? sb.answer(new URL(req.url()).pathname + new URL(req.url()).search) : { status: req.method() === "OPTIONS" ? 204 : 201, body: [] };
    return route.fulfill({ status: a.status, headers: cors, contentType: "application/json", body: JSON.stringify(a.body) });
  });
  await quietAgentsOffer(context, { place: "panel" });
  const page = await context.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 30000 });
  return { page, db: sb.db, outside: seen.outside };
}
const item = (page, text) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: text });
const groupOf = (page, text) => page.evaluate((w) => [...document.querySelectorAll("#agent-panel .ag-body .ag-grp")].filter((g) => g.textContent.includes(w)).map((g) => g.dataset.key), text);
const shot = async (page, name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const [w, h, panel] of [[1440, 900, 308], [1024, 720, 280]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((v) => document.documentElement.style.setProperty("--agent-w", `${v}px`), panel);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${w}-${panel}.png`) });
  }
  await page.setViewportSize(VIEW);
  await page.evaluate(() => document.documentElement.style.removeProperty("--agent-w"));
};

test("1: відкритий коментар команди → «↑» → дозвіл → «Агент зробив»; репліка колеги відкриває знову", async (t) => {
  const { page, db, outside } = await boot(t, PORT_BASE, "perm_write", [row("team-one", 1, "Шапка стрибає при прокрутці")]);
  const it = item(page, "Шапка стрибає");
  await it.waitFor({ timeout: 40000 });
  assert.deepEqual(await groupOf(page, "Шапка стрибає"), ["grp:team"]);
  assert.match(await it.innerText(), /Колега Тест/);
  assert.equal(await page.locator(`${P} [data-card-all]`).count(), 0, "«Віддати всі» командних не бере");
  await shot(page, "1-open");
  await it.locator("[data-card-send]").click();
  await it.locator(".agc-card--perm").waitFor({ timeout: 30000 });
  await page.waitForTimeout(700);
  await it.locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => /Агент зробив/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 30000 });
  assert.deepEqual(await groupOf(page, "Шапка стрибає"), ["grp:waiting"]);
  assert.equal(await it.locator("[data-card-send]").count(), 0);
  assert.equal(await it.locator("[data-card-reply]").count(), 1);
  await shot(page, "2-made");
  await it.locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-team`).first().innerText(), /Шапка стрибає/);
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).getAttribute("placeholder"), "Напишіть агентові");
  await shot(page, "3-opened");
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  db.replies.push({ id: "rp1", comment_id: "team-one", project_id: "dc/t1", author: "Колега Тест", text: "Ще не все", ts: "26.12.2026 11:00", agent: false, created_at: "2026-12-26T11:00:00Z" });
  await page.waitForFunction(() => !/Агент зробив/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 100000 });   // копія команди на сервері живе хвилину
  assert.deepEqual(await groupOf(page, "Шапка стрибає"), ["grp:team"]);
  assert.deepEqual(outside, []);
  assert.deepEqual(page.__errors, []);
});

const WORDS = `Перший рядок\n${"слово ".repeat(320)}\n  з відступом <b>і тегом</b>\nостанній`.slice(0, 1990);
const WRITE = { turns: [[{ op: "tool", id: "toolu_tc", name: "mcp__deai__comment_reply", input: { id: "team-two", text: WORDS, team: true }, permission: true, result: "replied" }]] };

test("2: запит написати команді — слова цілими й з переносами, кому — з коментарів; дозволяється раз", async (t) => {
  const { page } = await boot(t, PORT_BASE + 100, WRITE, [row("team-two", 2, "Кнопка «Далі» не там, де в макеті")]);
  await item(page, "Кнопка «Далі»").waitFor({ timeout: 40000 });
  /* У ході самої командної картки сервер писати команді не дає: запит приходить із чату (чи з місцевої картки). */
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await field(page).fill("відпиши колезі");
  await send(page).click();
  const card = page.locator(`${P} .agc-chat .agc-card--team`);
  await card.waitFor({ timeout: 30000 });
  assert.equal(await card.locator(".agc-team__text").evaluate((e) => e.textContent), WORDS);
  assert.equal(await card.locator(".agc-team__text").evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && getComputedStyle(e).whiteSpace === "pre-wrap"), true, "нічого не сховано");
  assert.match(await card.locator(".agc-team__whom").innerText(), /Колега Тест[\s\S]*Кнопка «Далі»/);
  assert.deepEqual(await card.locator("[data-option]").evaluateAll((b) => b.map((x) => x.dataset.option)), ["allow_once", "reject_once"]);
  assert.equal(await card.locator("details, b:has-text('і тегом')").count(), 0);
  await shot(page, "4-request");
  await page.waitForTimeout(700);
  await card.locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-chat .agc-card--team [data-option]"), null, { timeout: 30000 });
  assert.deepEqual(page.__errors, []);
});

test("3: той самий id у місцевого піна й коментаря команди — дві картки; хід командної не чіпає місцевий пін", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 200, "long");
  await addPin(page, "Місцевий пін", 80);
  await persisted(page, "Місцевий пін");
  const id = await page.evaluate(async () => {
    const r = await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
    const j = await r.json();
    return (Array.isArray(j) ? j : j.comments)[0].id;
  });
  db.comments.push(row(id, 7, "Командний двійник"));
  /* Шар коментатора держить один коментар на id (id у житті — UUID), тож слів командного двійника вікно не має: картка сервера стоїть із
     рядком «нема в цьому вікні», а не з чужим (місцевим) текстом. */
  const theirs = item(page, "Коментаря нема в цьому вікні");
  await theirs.waitFor({ timeout: 100000 });
  assert.deepEqual(await groupOf(page, "Коментаря нема в цьому вікні"), ["grp:team"]);
  assert.equal(await item(page, "Місцевий пін").count(), 1);
  await theirs.locator("[data-card-send]").click();
  await page.waitForFunction(() => /працює/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 30000 });
  assert.deepEqual(await groupOf(page, "Коментаря нема в цьому вікні"), ["grp:work"]);
  assert.deepEqual(await groupOf(page, "Місцевий пін"), ["grp:open"]);
  assert.equal(await item(page, "Місцевий пін").locator("[data-card-send]").count(), 1, "місцевий пін і далі чекає «↑»");
  assert.deepEqual(page.__errors, []);
});

test("4: сховище команди лежить — один рядок у групі з «Повторити», місцеві картки працюють", async (t) => {
  const sbDown = [row("team-x", 1, "x")];
  const { page, db } = await boot(t, PORT_BASE + 300, "turn_text", sbDown);
  db.down = true;
  await page.waitForFunction(() => /Коментарі команди не прочитались/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 110000 });
  assert.equal(await page.locator(`${P} [data-card-team-retry]`).count(), 1);
  await shot(page, "5-down");
  await page.locator(`${P} [data-card-team-retry]`).click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator(`${P} [data-card-team-retry]`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
