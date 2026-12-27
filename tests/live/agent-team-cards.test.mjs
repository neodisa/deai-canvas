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
import { MOCKUP, MODE, ROOT, P, addPin, persisted, openInsideRaw, field, send } from "./_agent-kit.mjs";
import { VIEW, stop, waitBarReady, quietAgentsOffer, guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 31300;
const SHOTS = process.env.DEAI_SHOTS || null;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const row = (id, n, text, extra = {}) => ({ id, project_id: "dc/t1", author: "Колега Тест", text, status: "open", fp: null, meta: { it: "it1", page: "holovna" }, ts: "26.12.2026 10:00", born_v: n, ...extra });

/** Підставне сховище: `db` живе в тесті, читають його й сервер, і сторінка. */
async function store(t) {
  const db = { comments: [], replies: [], down: false, writes: [], hits: 0 };
  const answer = (url) => {
    const u = new URL(url, "http://x");
    if (db.down) return { status: 500, body: { message: "stub down" } };
    const want = (u.searchParams.get("project_id") || "").replace(/^eq\./, "");
    const list = u.pathname.endsWith("/comment_replies") ? db.replies : db.comments;
    return { status: 200, body: list.filter((r) => !want || r.project_id === want) };
  };
  const server = createServer((req, res) => {
    db.hits += 1;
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
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; sc = json.loads(sys.argv[3]); sc = s.SCENARIOS[sc] if isinstance(sc, str) else dict(s.SCENARIOS[sc.pop('base')], **sc) if 'base' in sc else sc; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sc), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(scenario)], { encoding: "utf8" }).trim();
}

async function boot(t, port, scenario, rows = [], held = null) {   // `held` — сторінка не дістане коментарів, доки його не відпустять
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
  await context.route(`**/${LIGA_SB_HOST}/**`, async (route) => {
    const req = route.request();
    if (!["GET", "OPTIONS", "HEAD"].includes(req.method())) sb.db.writes.push({ method: req.method(), path: new URL(req.url()).pathname, rows: JSON.parse(req.postData() || "null") });
    if (held && req.method() === "GET") await held;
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
  return { page, db: sb.db, outside: seen.outside, dir };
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
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).getAttribute("placeholder"), "Напишіть агенту");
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
  assert.deepEqual(await card.locator("[data-option]:not([disabled])").evaluateAll((b) => b.map((x) => x.dataset.option)), ["allow_once", "reject_once"]);
  assert.equal(await card.locator("details, b:has-text('і тегом')").count(), 0);
  assert.equal(await card.locator(".agc-card__head").innerText(), "Відповісти команді");
  await shot(page, "r1-reply-request");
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
  /* «Повторити» читає сховище одразу: воно вже відповідає — рядок зникає за секунди, а не за десять хвилин. */
  db.down = false;
  db.comments.push(row("team-y", 2, "Новий коментар після збою"));
  await page.locator(`${P} [data-card-team-retry]`).click();
  await page.waitForFunction(() => !/не прочитались|Читаю коментарі/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 15000 });
  assert.equal(await page.locator(`${P} [data-card-team-retry]`).count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("5: відмови команди з поля відкритої картки — словами, а текст лишається в полі", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 400, "turn_text", [row("team-e", 1, "Відступ під заголовком")]);
  const it = item(page, "Відступ під заголовком");
  await it.waitFor({ timeout: 40000 });
  await it.locator("button.ag-t").click();
  const ta = page.locator(`${P} [data-agm="composer"] .ds-reply__ta`), send = page.locator(`${P} [data-agm-act="send"]`);
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  const refused = async (words) => {
    await page.waitForFunction((w) => (document.querySelector("#cv-toast")?.textContent ?? "").includes(w), words, { timeout: 20000 });   // відмова слів картці — одне повідомлення поверх усього
    assert.equal(await ta.inputValue(), "мої слова для агента", words);
  };
  for (const [code, words] of [["team-one-at-a-time", "по одному"], ["team-outside", "лише «Тут»"], ["no-card", "вже нема"], ["team-unavailable", "зараз не прочитався"]]) {
    await page.route("**/api/agent/cards/say", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ ok: false, error: code }) }));
    await ta.fill("мої слова для агента");
    await send.click();
    await refused(words);
    assert.doesNotMatch(await page.locator(`${P}`).innerText(), new RegExp(code));
    await page.unroute("**/api/agent/cards/say");
  }
  db.down = true;                                       // справжня відмова сервера: сховище лягло перед відправкою
  await ta.fill("мої слова для агента");
  await send.click();
  await refused("зараз не прочитався");
  assert.deepEqual(db.writes, [], "у тред команди не пішло нічого");
});

/** Куди дивиться фокус: поле відповіді якого коментаря (`null` — не воно). */
const replyFocus = (page) => page.evaluate(() => document.activeElement?.closest(".ds-reply")?.dataset.replyFor ?? null);
const agentBack = async (page) => {
  if (!await page.locator(`${P}`).isVisible()) await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  await page.locator(`${P}`).waitFor({ timeout: 10000 });
};

test("6: «Відповісти» веде в поле відповіді цього коментаря (з рядка й з відкритої картки, навіть з іншої сторінки); «Закрити» — по одному запису, кнопки зникають", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 500, "perm_write", [row("team-d", 1, "Колір посилання", { meta: { it: "it1", page: "poshuk" } })]);
  const it = item(page, "Колір посилання");
  await it.waitFor({ timeout: 40000 });
  await it.locator("[data-card-send]").click();
  await it.locator(".agc-card--perm").waitFor({ timeout: 30000 });
  await page.waitForTimeout(700);
  await it.locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => /Агент зробив/.test(document.querySelector("#agent-panel .ag-body")?.textContent ?? ""), null, { timeout: 30000 });
  assert.deepEqual(db.writes, [], "сам хід нічого команді не пише");
  const field = page.locator('.ds-reply[data-reply-for="team-d"]');
  const focused = async (from) => {
    await field.locator(".ds-reply__ta").waitFor({ timeout: 15000 });
    await page.waitForFunction(() => document.activeElement?.closest(".ds-reply")?.dataset.replyFor === "team-d", null, { timeout: 10000 }).catch(() => {});
    assert.equal(await replyFocus(page), "team-d", from);
  };
  await it.locator("[data-card-reply]").click();
  await focused("з рядка переліку");
  await page.keyboard.type("Поправили, гляньте");
  await field.locator('[data-reply-act="send"]').click();
  await page.waitForTimeout(1500);
  const rows = (w) => [].concat(w.rows);
  const replies = db.writes.filter((w) => w.path === "/rest/v1/comment_replies");
  assert.equal(replies.length, 1, JSON.stringify(db.writes));
  assert.deepEqual(rows(replies[0]).map((r) => [r.comment_id, r.project_id, r.text]), [["team-d", "dc/t1", "Поправили, гляньте"]]);
  const opened = async () => {
    await agentBack(page);
    if (!await page.locator(`${P} .agc-cardhead`).isVisible()) await item(page, "Колір посилання").locator("button.ag-t").click();
    await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  };
  await opened();
  await page.locator(`${P} [data-agm-act="card-team-reply"]`).click();
  await focused("з відкритої картки");
  await opened();
  await page.waitForSelector(`${P} [data-agm-act="card-resolve"]`, { timeout: 10000 });
  const before = db.writes.length;
  await page.locator(`${P} [data-agm-act="card-resolve"]`).click();
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm-act="card-resolve"], #agent-panel [data-agm-act="card-team-reply"]'), null, { timeout: 5000 });
  await page.waitForTimeout(2000);
  const closed = db.writes.slice(before).filter((w) => w.path === "/rest/v1/comments");
  assert.equal(closed.length, 1, JSON.stringify(db.writes.slice(before)));
  assert.deepEqual(rows(closed[0]).map((r) => [r.id, r.status, r.project_id]), [["team-d", "resolved", "dc/t1"]]);
  assert.deepEqual(page.__errors, []);
});

const close = (ids) => [{ op: "tool", id: `toolu_${ids.length}_${ids[0]}`, name: "mcp__deai__comment_resolve", input: { ids, reason: "Зроблено в макеті.\nПеревірте, будь ласка.", team: true }, permission: true, result: "ok" }];
const CLOSES = { turns: [close(["team-a1"]), close(["TEAM-A1", "team-b2", "team-c3"]), close(["team-b2", "team-zz-later"])] };

test("8: запит закрити — своя назва з числом і кожен коментар; поки хоч одного не видно, «Дозволити» нема", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 700, CLOSES, [row("team-a1", 1, "Шапка стрибає"), row("team-b2", 2, "Кнопка не там"), row("team-c3", 3, "Зайвий відступ")]);
  await item(page, "Шапка стрибає").waitFor({ timeout: 40000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  const last = () => page.locator(`${P} .agc-chat .agc-card--team`).last();
  const ask = async (words) => {
    await field(page).fill(words);
    await send(page).click();
    await page.waitForFunction((n) => document.querySelectorAll("#agent-panel .agc-chat .agc-card--team").length === n, ++asked, { timeout: 30000 });
  };
  let asked = 0;
  const head = () => last().locator(".agc-card__head").innerText();
  const options = () => last().locator("[data-option]:not([disabled])").evaluateAll((b) => b.map((x) => x.dataset.option));
  await ask("закрий перший");
  assert.equal(await head(), "Закрити коментар команди");
  assert.deepEqual(await options(), ["allow_once", "reject_once"]);
  assert.match(await last().innerText(), /Текст відповіді[\s\S]*Зроблено в макеті\.\nПеревірте/i);
  await shot(page, "r2-close-one");
  await page.waitForTimeout(700);
  await last().locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-chat .agc-card--team [data-option]"), null, { timeout: 30000 });
  assert.equal(await head(), "Закрити коментар команди", "в історії відповідженого — та сама назва");
  await ask("закрий усі");
  assert.equal(await head(), "Закрити коментарі команди · 3");
  assert.equal(await last().locator(".agc-team__whom li").count(), 3);
  assert.match(await last().locator(".agc-team__whom").innerText(), /Шапка стрибає[\s\S]*Кнопка не там[\s\S]*Зайвий відступ/);
  await shot(page, "r3-close-three");
  await page.waitForTimeout(700);
  await last().locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-chat .agc-card--team [data-option]"), null, { timeout: 30000 });
  assert.deepEqual(db.writes, []);
});

test("10: коментарі ще не завантажились — лише «Відхилити» й рядок чому; завантажились — зʼявляється «Дозволити» й кому", async (t) => {
  let release;
  const held = new Promise((r) => { release = r; });
  const { page, db } = await boot(t, PORT_BASE + 900, { turns: [close(["team-a1", "team-b2"])] }, [row("team-a1", 1, "Шапка стрибає"), row("team-b2", 2, "Кнопка не там")], held);
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await field(page).fill("закрий");
  await send(page).click();
  const card = page.locator(`${P} .agc-chat .agc-card--team`);
  await card.waitFor({ timeout: 30000 });
  const options = () => card.locator("[data-option]:not([disabled])").evaluateAll((b) => b.map((x) => x.dataset.option));
  assert.deepEqual(await options(), ["reject_once"]);
  assert.match(await card.innerText(), /Не видно, куди це піде/);
  await shot(page, "r4-no-allow");
  release();
  await card.locator('[data-option="allow_once"]:not([disabled])').waitFor({ timeout: 30000 });
  assert.match(await card.locator(".agc-team__whom").innerText(), /Шапка стрибає[\s\S]*Кнопка не там/);
  assert.doesNotMatch(await card.innerText(), /Не видно/);
  assert.deepEqual(db.writes, []);
});

test("11: коментар, доданий після знімка вікна, — «Шукаю коментар…», ОДНЕ читання, і звичайний запит, не чекаючи 2 хв", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 950, { turns: [close(["team-z9"])] }, [row("team-a1", 1, "Шапка стрибає")]);
  await item(page, "Шапка стрибає").waitFor({ timeout: 40000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  let release, reads = 0;
  const held = new Promise((r) => { release = r; });
  await page.context().route(`**/${LIGA_SB_HOST}/rest/v1/comments?*`, async (route) => {
    if (route.request().method() === "GET") { reads += 1; await held; }
    return route.fallback();
  });
  db.comments.push(row("team-z9", 9, "Щойно доданий"));
  await field(page).fill("закрий новий");
  await send(page).click();
  const card = page.locator(`${P} .agc-chat .agc-card--team`);
  await card.waitFor({ timeout: 30000 });
  const options = () => card.locator("[data-option]:not([disabled])").evaluateAll((b) => b.map((x) => x.dataset.option));
  await page.waitForFunction(() => /Шукаю коментар…/.test(document.querySelector("#agent-panel .agc-chat .agc-card--team")?.innerText ?? ""), null, { timeout: 5000 });
  assert.deepEqual(await options(), ["reject_once"]);
  assert.doesNotMatch(await card.innerText(), /не знайдено/);
  release();
  await card.locator('[data-option="allow_once"]:not([disabled])').waitFor({ timeout: 8000 });
  assert.match(await card.locator(".agc-team__whom").innerText(), /Щойно доданий/);
  assert.equal(reads, 1);
  assert.deepEqual(db.writes, []);
});

const BOTH = [row("team-a1", 1, "Шапка стрибає"), row("team-b2", 2, "Кнопка не там")];
/** Чекати в сторінці, доки «Дозволити» оживе, і тієї ж миті натиснути її з коду (як Enter: без руки й без координат) → чи вона ще чекає відповіді. */
const clickAsItOpens = (page, root) => page.evaluate((sel) => new Promise((done) => {
  const tick = () => { const b = document.querySelector(sel); if (b && !b.disabled) { b.click(); done(true); } else requestAnimationFrame(tick); };
  tick();
}), `${root} [data-option="allow_once"]`);
const box = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.x, top: b.y }; };

test("12: чат — кнопки не міняють місця; у мить, коли «Дозволити» ожила, вона не приймає ні коду, ні миші, ні Enter; клік на старому місці «Відхилити» нічого не дозволяє", async (t) => {
  let release;
  const held = new Promise((r) => { release = r; });
  const { page, db } = await boot(t, PORT_BASE + 960, { turns: [close(["team-a1", "team-b2"])] }, BOTH, held);
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await field(page).fill("закрий");
  await send(page).click();
  const card = page.locator(`${P} .agc-chat .agc-card--team`);
  await card.waitFor({ timeout: 30000 });
  const allow = card.locator('[data-option="allow_once"]'), reject = card.locator('[data-option="reject_once"]');
  assert.equal(await allow.isDisabled(), true);
  assert.equal(await allow.getAttribute("aria-describedby"), await card.locator(".agc-card__warn").getAttribute("id"));
  const [was, wasAllow] = [await box(reject), await box(allow)];
  assert.ok(wasAllow.x < was.x, "«Дозволити» у своєму місці, «Відхилити» — у своєму");
  await reject.focus();
  const clicked = clickAsItOpens(page, "#agent-panel .agc-chat .agc-card--team");
  release();
  await clicked;
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.option), "reject_once", "фокус лишився на місці");
  await page.mouse.click((await box(allow)).x, (await box(allow)).y);
  await allow.focus();
  await page.keyboard.press("Enter");
  assert.equal(await card.locator("[data-option]").count(), 2, "запит досі чекає відповіді");
  assert.ok(Math.abs((await box(reject)).left - was.left) <= 1 && Math.abs((await box(allow)).left - wasAllow.left) <= 1);
  /* Enter, утриманий із часу до кнопки: повтор — не натиск. */
  await page.waitForTimeout(700);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down("Enter");
  await allow.focus();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  assert.equal(await card.locator("[data-option]").count(), 2);
  await allow.click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-chat .agc-card--team [data-option]"), null, { timeout: 30000 });
  assert.deepEqual(db.writes, []);
});

test("13: над острівцем — те саме: клік на старому місці «Відхилити» в мить зміни нічого не дозволяє", async (t) => {
  let release;
  const held = new Promise((r) => { release = r; });
  const { page, db } = await boot(t, PORT_BASE + 970, { turns: [close(["team-a1", "team-b2"])] }, BOTH, held);
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await field(page).fill("закрий");
  await send(page).click();
  await page.locator(`${P} .agc-chat .agc-card--team`).waitFor({ timeout: 30000 });
  await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  const card = page.locator(".isl-cards__list .agc-card--team");
  await card.waitFor({ timeout: 4000 });
  const allow = card.locator('[data-option="allow_once"]'), reject = card.locator('[data-option="reject_once"]');
  assert.equal(await allow.isDisabled(), true);
  await page.waitForTimeout(700);
  const was = await box(reject);
  const clicked = clickAsItOpens(page, ".isl-cards__list .agc-card--team");
  release();
  await clicked;
  assert.equal(await card.locator("[data-option]").count(), 2, "щойно ожила — не приймає");
  const now = await box(reject);
  assert.ok(Math.abs(now.x - was.x) <= 1 && Math.abs(now.y - was.y) <= 1, `«Відхилити» зрушила: ${was.x},${was.y} → ${now.x},${now.y}`);
  await page.mouse.click(was.x, was.y);                       // мітили у «Відхилити»: щонайбільше відхилить
  await page.waitForTimeout(700);
  if (await reject.count()) await reject.click();             // картка щойно виросла — охоронець міг не прийняти й відмову
  await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  const done = page.locator(`${P} .agc-chat .agc-card--team .agc-card__done`);
  await done.waitFor({ timeout: 30000 });
  assert.equal(await done.innerText(), "Відхилено");
  assert.deepEqual(db.writes, []);
});

test("9: доручений коментар команди під пошуком — карткою або ніяк: поля, що пише в нитку команди, нема", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 800, "turn_text", [row("team-s", 1, "Підпис під графіком", { meta: { it: "it1", page: "holovna", assignee: "claude" } })]);
  await item(page, "Підпис під графіком").waitFor({ timeout: 40000 });
  await page.locator(`${P} [data-ag="search"]`).click();
  for (const q of ["Підпис", "графіком", "нема такого"]) {
    await page.locator(`${P} .ag-q`).fill(q);
    await page.waitForTimeout(700);
    assert.equal(await page.locator(`${P} .ag-body [data-rep], ${P} .ag-body textarea`).count(), 0, q);
    assert.equal(await item(page, "Підпис під графіком").count(), q === "нема такого" ? 0 : 1, q);
  }
  await page.locator(`${P} .ag-q`).fill("Підпис");
  await page.waitForTimeout(500);
  assert.equal(await item(page, "Підпис під графіком").locator("[data-card-send]").count(), 1);
  await item(page, "Підпис під графіком").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).getAttribute("placeholder"), "Напишіть агенту");
  assert.deepEqual(db.writes, []);
});

test("7: «Зовні» — на командних картках нема «↑», назовні нічого не йде", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 600, "turn_text", [row("team-o", 1, "Тінь картки")]);
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST" && /cards\/send/.test(r.url())) sent.push(r.url()); });
  await item(page, "Тінь картки").waitFor({ timeout: 40000 });
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await page.waitForFunction(() => window.__dcAgm()?.way === "outside", null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  await shot(page, "6-outside");
  assert.equal(await page.locator(`${P} [data-card-send], ${P} [data-card-all]`).count(), 0, await page.locator(`${P}`).innerText());
  t.diagnostic((await page.locator(`${P}`).innerText()).replace(/\n/g, " | "));
  assert.deepEqual(sent, []);
  assert.deepEqual(db.writes, []);
});

/* ── Одна панель у трьох видах разом із картками команди (крок 6 + крок 7) ── */
const FLOW = { version: 3, flows: [{ id: "a", title: "Вхід", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "holovna", label: "Старт", pos: { col: 1, row: 0 } }, { id: "n2", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2" }, { from: "n2", to: "e" }], path: ["s", "n1", "n2", "e"] }] };
/** Той самий `boot`, але в задачі є флоу: «Флоу» й «Огляд» мають що показати. */
async function bootViews(t, port, scenario, rows) {
  const got = await boot(t, port, scenario, rows);
  writeFileSync(path.join(got.dir, "iterations", "it1", "flow.json"), JSON.stringify(FLOW));
  await got.page.reload();
  await waitBarReady(got.page, 15000);
  await openInsideRaw(got.page);
  await got.page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 30000 });
  return got;
}
const view = async (page, v) => {
  await page.locator(MODE(v)).click();
  await page.waitForSelector(`${MODE(v)}[aria-pressed="true"]`);
  if (v === "flow") await page.waitForSelector("#flow-root .fv-node", { timeout: 15000 });
  await page.waitForTimeout(800);
};
const tab = (page, v) => page.locator(`${P} [data-agm="tabs"] [data-value="${v}"]`).click();

test("14: запит із чату, поки на екрані «Флоу» чи «Огляд»: картка там, свіже читання коментарів працює, «Дозволити» й «Відхилити» відповідають", async (t) => {
  const { page, db } = await bootViews(t, PORT_BASE + 1000, { turns: [close(["team-z1"]), close(["team-z2"])] }, [row("team-a1", 1, "Шапка стрибає")]);
  await item(page, "Шапка стрибає").waitFor({ timeout: 40000 });
  let release = null, held = null, reads = 0;
  await page.context().route(`**/${LIGA_SB_HOST}/rest/v1/comments?*`, async (route) => {
    if (route.request().method() === "GET" && held) { reads += 1; await held; }
    return route.fallback();
  });
  let n = 0;
  for (const [v, id, words, option, done] of [["flow", "team-z1", "Доданий у флоу", "allow_once", null], ["overview", "team-z2", "Доданий в огляді", "reject_once", "Відхилено"]]) {
    await view(page, v);
    await tab(page, "chat");
    held = new Promise((r) => { release = r; });
    reads = 0;
    db.comments.push(row(id, 7 + n, words));
    await field(page).fill("закрий новий");
    await send(page).click();
    const card = page.locator(`${P} .agc-chat .agc-card--team`).nth(n++);
    await card.waitFor({ timeout: 30000 });
    await page.waitForFunction((k) => /Шукаю коментар…/.test(document.querySelectorAll("#agent-panel .agc-chat .agc-card--team")[k]?.innerText ?? ""), n - 1, { timeout: 8000 });
    release(); held = null;
    await card.locator('[data-option="allow_once"]:not([disabled])').waitFor({ timeout: 9000 });
    assert.match(await card.locator(".agc-team__whom").innerText(), new RegExp(words), v);
    assert.equal(reads, 1, `${v}: одне читання`);
    await page.waitForTimeout(700);
    await card.locator(`[data-option="${option}"]`).click();
    await page.waitForFunction((k) => !document.querySelectorAll("#agent-panel .agc-chat .agc-card--team")[k]?.querySelector("[data-option]"), n - 1, { timeout: 30000 });
    if (done) assert.equal(await card.locator(".agc-card__done").innerText(), done);
    await shot(page, `v14-${v}`);
  }
  assert.deepEqual(db.writes, []);
  assert.deepEqual(page.__errors, []);
});

const MANY = [{ value: "opus", resolvedModel: "claude-opus-5-6", displayName: "opus", description: "Складні задачі", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high"] },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-6", displayName: "sonnet", description: "Щоденна робота", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high"] }];
/** Один рядок: у всіх видимих дітей спільна середина по висоті, і ніщо не виходить за вузол. */
const oneLine = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
  const box = el.getBoundingClientRect();
  const parts = [...el.querySelectorAll("button, .ds-chip")].filter((x) => x.offsetParent && !x.parentElement.closest(".ds-chip")).map((x) => x.getBoundingClientRect());
  const mids = parts.map((r) => r.top + r.height / 2);
  return { n: parts.length, spread: parts.length ? Math.max(...mids) - Math.min(...mids) : 0, out: parts.filter((r) => r.right > box.right + 1 || r.left < box.left - 1).length, over: el.scrollWidth - el.clientWidth };
}), sel);
const rowsFit = async (page, where) => {
  for (const width of [280, 308]) {
    await page.evaluate((v) => document.documentElement.style.setProperty("--agent-w", `${v}px`), width);
    await page.waitForTimeout(400);
    for (const sel of [".ds-composer__chips", ".ds-composer__bar"]) {
      for (const r of await oneLine(page, `#agent-panel [data-agm="composer"] ${sel}`)) assert.ok(r.spread <= 4 && r.out === 0 && r.over <= 1, `${where} ${width} ${sel}: ${JSON.stringify(r)}`);
    }
  }
  await page.evaluate(() => document.documentElement.style.removeProperty("--agent-w"));
};

test("15: картка команди, меню моделі й чип екрана — в усіх трьох видах; рядки композера тримаються одним рядком на 280 і 308", async (t) => {
  const rows = ["layout", "flow", "overview"].map((v, i) => row(`team-${v}`, i + 1, `Картка ${v}`));
  const { page, db } = await bootViews(t, PORT_BASE + 1100, { base: "perm_write", models: MANY }, rows);
  for (const [v, chip] of [["layout", "Головна"], ["flow", "Флоу"], ["overview", "Огляд"]]) {
    await view(page, v);
    await tab(page, "cards");
    const it = item(page, `Картка ${v}`);
    await it.waitFor({ timeout: 40000 });
    await it.locator("[data-card-send]").click();
    await it.locator('[data-option="allow_once"]:not([disabled])').waitFor({ timeout: 30000 });
    await page.waitForTimeout(700);
    await it.locator('[data-option="allow_once"]').click();
    await it.locator("[data-card-reply]").waitFor({ timeout: 30000 });
    await it.locator("button.ag-t").click();
    await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
    assert.equal(await page.locator(`${P} [data-agm-act="card-team-reply"]`).count(), 1, v);
    await rowsFit(page, `картка, ${v}`);
    await shot(page, `v15-card-${v}`);
    await page.locator(`${P} [data-agm-act="card-close"]`).click();
    await tab(page, "chat");
    await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`);
    assert.deepEqual(await page.locator(`${P} [data-agm="composer"] .ds-composer__chips .ds-chip__label`).allInnerTexts(), [chip]);
    await rowsFit(page, `чат, ${v}`);
    await page.setViewportSize({ width: 1024, height: 720 });
    await page.waitForTimeout(500);
    await page.locator(`${P} [data-agm-menu="model"]`).click();
    const menu = page.locator("#agc-menu-model");
    await menu.locator('[data-config="model"]').first().waitFor({ timeout: 10000 });
    await menu.evaluate((m) => Promise.all(m.getAnimations().map((x) => x.finished.catch(() => {}))));
    const b = await menu.evaluate((m) => { const r = m.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight }; });
    assert.ok(b.left >= 0 && b.top >= 0 && b.right <= b.vw && b.bottom <= b.vh, `${v}: меню моделі в межах вікна ${JSON.stringify(b)}`);
    await shot(page, `v15-menu-${v}`);
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await page.setViewportSize(VIEW);
    await page.waitForTimeout(500);
  }
  assert.deepEqual(db.writes, []);
  assert.deepEqual(page.__errors, []);
});

test("16: «Повторити» сховища команди працює в кожному виді", async (t) => {
  const { page, db } = await bootViews(t, PORT_BASE + 1200, "turn_text", []);
  db.down = true;                                   // як у тесті 4: сервер помітить це своїм читанням
  db.comments.push(row("team-r", 1, "Після повтору"));
  const retry = page.locator(`${P} [data-card-team-retry]`);
  await retry.waitFor({ timeout: 110000 });
  for (const v of ["layout", "flow", "overview"]) {
    await view(page, v);
    await tab(page, "cards");
    await retry.waitFor({ timeout: 10000 });
    /* Клік мусить дійти до сервера в кожному виді; саме читання сервер не повторює частіше за `AGAIN_S`. */
    const [asked] = await Promise.all([page.waitForResponse((r) => /cards\/team-again/.test(r.url()), { timeout: 15000 }), retry.click()]);
    assert.equal(asked.status(), 200, v);
    await page.waitForTimeout(1500);
    assert.equal(await retry.count(), 1, `${v}: досі лежить`);
  }
  db.down = false;
  await page.waitForTimeout(11000);
  await retry.click();
  await item(page, "Після повтору").waitFor({ timeout: 30000 });
  assert.equal(await retry.count(), 0);
});

test("17: картка команди, що чекає, схована скоупом флоу: острівець каже «Чекає», і клік веде до неї", async (t) => {
  const { page, db, dir } = await bootViews(t, PORT_BASE + 1300, "perm_write", [row("team-h", 1, "Схована за вузлом", { meta: { it: "it1", page: "holovna", version: "1/holovna" } })]);
  writeFileSync(path.join(dir, "iterations", "it1", "flow-edits.json"), JSON.stringify({ version: 1, edits: [{ id: "fe_aaaaaa", n: 1, kind: "relabel", flow: "a", target: { node: "n2", field: "label", next: "Пошук" }, text: "Перейменувати вузол", why: "", status: "new", replies: [], by: "owner", at: "2026-12-20T10:00:00Z", prev: { value: "" } }] }));
  await page.reload();
  await waitBarReady(page, 15000);
  await openInsideRaw(page);
  const it = item(page, "Схована за вузлом");
  await it.waitFor({ timeout: 40000 });
  await it.locator("[data-card-send]").click();
  await it.locator(".agc-card--perm").waitFor({ timeout: 30000 });
  await view(page, "flow");
  await page.locator('#flow-root [data-node="n2"][data-flow]').click();
  await it.waitFor({ state: "detached", timeout: 10000 });
  await page.locator(`${P} [data-ag="close"]`).click();
  await page.waitForSelector(P, { state: "hidden" });
  const pill = '#hud [data-island="agent"][data-act="agent"]';
  await page.waitForFunction((q) => /Чекає/.test(document.querySelector(q)?.innerText ?? "") && /1/.test(document.querySelector(q).innerText), pill, { timeout: 15000 });
  await page.locator(pill).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  await it.locator(".agc-card--perm").waitFor({ timeout: 10000 });
  await page.waitForTimeout(700);
  await it.locator('[data-option="reject_once"]').click();
  assert.deepEqual(db.writes, []);
  assert.deepEqual(page.__errors, []);
});

test("18: слова картці команди йдуть через `cards/say` з відкритої картки й рядка в усіх трьох видах: відмова лишає набране, прийняте — бульбашка й «забрати назад»", async (t) => {
  const { page, db } = await bootViews(t, PORT_BASE + 1400, "long", [row("team-w", 1, "Підпис кнопки")]);
  const said = [];
  page.on("request", (r) => { if (r.method() === "POST" && /agent\/cards\/(say|send)$/.test(new URL(r.url()).pathname)) said.push([new URL(r.url()).pathname.split("/").pop(), r.postDataJSON().text ?? null]); });
  let refuse = null;
  await page.route("**/api/agent/cards/say", (route) => (refuse ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: refuse }) }) : route.continue()));
  const it = item(page, "Підпис кнопки");
  const own = page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);
  const rowField = it.locator(".ds-reply__ta");
  const toast = page.locator("#cv-toast");
  await it.waitFor({ timeout: 40000 });
  await it.locator("[data-card-send]").click();
  await it.locator(".agc-card--perm, .ag-w").first().waitFor();
  assert.equal(await rowField.count(), 0, "без набраного поля в рядку команди нема");
  for (const [v, code, words] of [["layout", "team-one-at-a-time", /./], ["flow", "team-outside", /./], ["overview", "team-unavailable", /./]]) {
    await view(page, v);
    await tab(page, "cards");
    await it.locator("button.ag-t").click();
    await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
    refuse = code;
    said.length = 0;
    await own.fill(`слова ${v}`);
    await own.press("Enter");
    await toast.filter({ hasText: words }).waitFor({ timeout: 10000 });
    assert.equal(await own.inputValue(), `слова ${v}`, `${v}: відкрита картка — набране лишилось`);
    await page.locator(`${P} [data-agm-act="card-close"]`).click();
    await rowField.waitFor({ timeout: 10000 });
    assert.equal(await rowField.inputValue(), `слова ${v}`, `${v}: і в рядку`);
    await rowField.press("Enter");
    await page.waitForTimeout(800);
    assert.equal(await rowField.inputValue(), `слова ${v}`, `${v}: рядок — набране лишилось`);
    assert.deepEqual(said, [["say", `слова ${v}`], ["say", `слова ${v}`]], v);
    await shot(page, `v18-refused-${v}`);
    refuse = null;
    said.length = 0;
    await rowField.press("Enter");
    await it.locator(".agc-kept").filter({ hasText: `слова ${v}` }).waitFor({ timeout: 15000 });
    /* Відправлене поле спорожніє (вузол під фокусом латка прибирає не одразу). */
    await page.waitForFunction(() => [...document.querySelectorAll('#agent-panel .ag-body .ag-it[data-key="team:team-w"] .ds-reply__ta')].every((t) => t.value === ""), null, { timeout: 10000 });
    assert.deepEqual(said, [["say", `слова ${v}`]], v);
    await shot(page, `v18-kept-${v}`);
    await it.locator(".agc-kept [data-card-drop]").click();
    await it.locator(".agc-kept").waitFor({ state: "detached", timeout: 15000 });
  }
  assert.deepEqual(db.writes, [], "слова картці в нитку команди не пишуться");
  assert.deepEqual(page.__errors, []);
});

test("20: доручений коментар без картки сервера лишається рядком; картка прийшла й відпала — той самий вузол, фокус на місці; «Забрати» знімає доручення", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 1100, "turn_text", [row("team-g", 1, "Підпис під графіком", { meta: { it: "it1", page: "holovna", assignee: "claude" } })]);
  /* Сервер (ще чи вже) не має картки: перелік приходить без командних. Підміна в самій сторінці — чужий запит сервер не пустить. */
  await page.addInitScript(() => {
    window.__lost = true;
    const real = window.fetch;
    window.fetch = async (url, o) => {
      if (!window.__lost || !/\/api\/agent\/cards(\?|$)/.test(String(url))) return real.call(window, url, o);
      const res = await real.call(window, String(url).replace(/rev=[^&]*/, "rev="), o);   // інакше сервер сказав би «те саме»
      const json = await res.clone().json();
      if (!Array.isArray(json.cards)) return res;
      return new Response(JSON.stringify({ ...json, cards: json.cards.filter((c) => !String(c.card).startsWith("team:")), rev: "lost" }), { status: 200, headers: { "content-type": "application/json" } });
    };
  });
  const lose = (v) => page.evaluate((x) => { window.__lost = x; }, v);
  await page.reload(); await waitBarReady(page, 15000);
  await openInsideRaw(page);
  await tab(page, "cards");
  const it = page.locator(`${P} .ag-body .ag-it[data-key="team:team-g"]`);
  await it.locator("[data-takeback]").waitFor({ state: "attached", timeout: 30000 });
  assert.equal(await it.count(), 1);
  assert.equal(await it.locator("[data-card-send]").count(), 0, "без картки «↑» нема");
  await it.evaluate((e) => { window.__row = e; });
  await it.hover(); await it.locator("[data-close]").focus();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");            // фокус клавіатурою: латка переліку тримає саме такий
  const same = () => it.evaluate((e) => [e === window.__row, e.contains(document.activeElement) && document.activeElement.matches("[data-close]")]);
  await lose(false);
  await it.locator("[data-card-send]").waitFor({ state: "attached", timeout: 30000 });
  assert.deepEqual([await it.count(), ...await same()], [1, true, true], "рядок став карткою на місці");
  await lose(true);
  await it.locator("[data-card-send]").waitFor({ state: "detached", timeout: 30000 });
  assert.deepEqual([await it.count(), ...await same()], [1, true, true], "картка відпала — той самий рядок");
  await it.hover(); await it.locator("[data-takeback]").click();
  await it.waitFor({ state: "detached", timeout: 15000 });
  for (let i = 0; i < 100 && !db.writes.length; i++) await page.waitForTimeout(100);
  const meta = db.writes.flatMap((w) => [w.rows].flat()).map((r) => r?.meta).filter(Boolean).at(-1);
  assert.ok(meta && !meta.assignee, JSON.stringify(db.writes));
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();

test("19: поки новий шар виду ще читає, перелік тримає коментарі задачі: місцеві картки на місці, команді не кажуть «Коментаря нема»", { timeout: 240000 }, async (t) => {
  const { page } = await boot(t, PORT_BASE + 570, "turn_text", [row("team-one", 1, "Шапка стрибає при прокрутці")]);
  await item(page, "Шапка стрибає").waitFor({ timeout: 40000 });
  await addPin(page, "Альфа", 80);
  await persisted(page, "Альфа");
  await item(page, "Альфа").waitFor({ timeout: 20000 });
  if (await page.locator(P).isHidden()) await page.locator(`#hud [data-island="agent"][data-act="agent"]`).click();
  /* Перше читання кожного нового шару — повільне: і місцевий файл, і команда. */
  const slow = async (route) => { await new Promise((r) => setTimeout(r, 2500)); return route.fallback().catch(() => {}); };
  await page.context().route("**/api/local-comments*", slow);
  await page.context().route(`**/${LIGA_SB_HOST}/**`, slow);
  const bad = [];
  for (const view of ["overview", "layout", "flow", "layout", "overview", "flow", "overview", "layout"]) {
    await page.locator(MODE(view)).click();
    for (let i = 0; i < 30; i += 1) {
      const got = await page.evaluate(() => { const x = document.querySelector("#agent-panel .ag-body")?.textContent ?? ""; return [x.includes("Альфа"), x.includes("Шапка стрибає"), x.includes("Коментаря нема")]; });
      if (!got[0] || !got[1] || got[2]) bad.push(`${view} +${i * 100}: ${got.join()}`);
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(1500);
  }
  assert.deepEqual(bad.slice(0, 8), [], `кадрів із порожнім переліком: ${bad.length}`);
  assert.deepEqual(page.__errors, []);
});

test("22: ✓ на картці команди, поки новий шар виду ще читає, чекає читання й закриває свіжий коментар, а не каже «вже нема»", async (t) => {
  const { page, db } = await boot(t, PORT_BASE + 1350, "turn_text", [row("team-one", 1, "Шапка стрибає при прокрутці")]);
  const it = item(page, "Шапка стрибає");
  await it.waitFor({ timeout: 40000 });
  if (await page.locator(P).isHidden()) await page.locator(`#hud [data-island="agent"][data-act="agent"]`).click();
  let release;
  const held = new Promise((r) => { release = r; });
  const hold = async (route) => { if (route.request().method() === "GET") await held; return route.fallback().catch(() => {}); };
  await page.context().route("**/api/local-comments*", hold);
  await page.context().route(`**/${LIGA_SB_HOST}/**`, hold);
  await page.locator(MODE("overview")).click();
  await page.waitForTimeout(800);
  await it.hover();
  await it.locator("[data-close]").click();
  await page.waitForTimeout(1500);
  assert.deepEqual(db.writes, [], "з копії нічого не роблять");
  assert.doesNotMatch(await page.locator("body").innerText(), /вже нема|уже нема|Не вдалося/i, "жодного тосту");
  release();
  const until = Date.now() + 20000;
  while (!db.writes.length && Date.now() < until) await page.waitForTimeout(200);
  await page.waitForTimeout(1000);
  const closed = db.writes.flatMap((w) => [w.rows].flat()).filter((r) => r?.id === "team-one");
  assert.equal(closed.at(-1)?.status, "resolved", JSON.stringify(db.writes).slice(0, 600));
  assert.deepEqual(page.__errors, []);
});
