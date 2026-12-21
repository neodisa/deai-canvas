/**
 * Б2 «Claude і команда разом» (Deai 0.27.0, Task 12) — живі сценарії робочого місця: адресат, колір піна, фільтр, доручення,
 * «нові від команди», число на вкладці, падіння командного, сторінка без `host`.
 *
 * Оточення — як у `comments.test.mjs`: простір `mod` із модулем `memo-comments` (сервіс `memo`, `_memo.mjs`), задача з двома
 * сторінками (`t45Task`), справжній сервер у ізольованій «машині», справжній Chromium; усе поза 127.0.0.1 — `abort`.
 * Рамка робочого місця несе `host=1` і КОМБІНОВАНЕ сховище (локальний файл задачі + `memo`); панель і острівець — оболонка.
 *
 * Мапа «сценарій → запобіжник» (мутації — у звіті T12):
 *   1 адресат (0.42) — перемикач «Агент / Коментарі» у формі (типово агент, без памʼяті, Tab, Enter, чернетка піна), приціл C одноразовий, `_aud` не на диску;
 *   2 колір — `audiences[i].color` (`DUAL_AUDIENCES_JS`) → `_audColor`/`data-aud` у коментаторі;
 *   3 фільтра нема (Т-В20b: «Коментарі» = командні рядки v6; `teamSections`) — вкладок і ключа `dc-cmt-filter` нема;
 *   4 доручення — `cmtassign` → `setMeta(assignee)`, маршрут `/comments` (`for_agent`, `hidden`, `?all=1`);
 *   5 нові від команди — маркер `dc-seen:*` (набір id), `cmtNewsUpdate`, острівець/тост/дерево, `setCommentsOpen` посуває маркер;
 *   6 свій пін не «новий»;
 *   7 число на вкладці — `pollTabNews` (поріг 30 с, примусовий опит при зміні складу вкладок);
 *   8 падіння командного — `teamDown` комбінованого сховища; банера `__clDown` нема, локальне працює;
 *   9 без `host` — сторінка каналу як у 0.26.0, без комбінованого сховища.
 *
 * ⛔ Лише Playwright Chromium (панель Browser застосунку Claude блокує частину скриптів пісочниці).
 */
// 4d-4b: кеш браузерів Playwright читається при ІМПОРТІ playwright — `_env.mjs` мусить бути раніше за нього
import "./_env.mjs";
import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import path from "node:path";
import test from "node:test";
import { armAim } from "./_island-pill.mjs";

import { chromium } from "playwright";

import { seedPanelPlace } from "./_island-pill.mjs";
import { startServer } from "./fixture.mjs";
import { startMemo } from "./_memo.mjs";
import { ANCHOR, t45Task } from "./_t45-fixture.mjs";
import { VIEW, postJson, sleep, stop, guardRealDeai } from "./_spaces-kit.mjs";

const PORT_BASE = 27000;
const MODULE = "memo-comments";
const SPACE = "mod";
const CDN = "cdn.jsdelivr.net";
const INK_RGB = "rgb(24, 24, 24)", PAPER_RGB = "rgb(253, 253, 253)";   // --ds-pin-ink / --ds-pin-paper (піни v2)
const channelOf = (task) => `deai/${SPACE}/${task}`;

const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};

function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(100);
  }
  return assert.fail(`не дочекались: ${what} (останнє значення: ${JSON.stringify(last)})`);
}

/** Сервер + `memo` + контекст + сторінка оболонки (ще не відкрита). `tasks` — id задач простору (перша — поточна). */
async function boot(t, { tasks = ["fixture"], enable = true, twoIt = false } = {}) {
  const memo = await startMemo();
  t.after(() => memo.close());
  const dirs = {};
  for (const id of tasks) {
    const tk = t45Task();
    dirs[id] = tk.dir;
    if (twoIt) {   // Т-В20b: друга ітерація — піни першої стають «З попередніх ітерацій»
      cpSync(tk.it1, path.join(tk.dir, "iterations", "it2"), { recursive: true });
      writeFileSync(path.join(tk.dir, "iterations.json"), JSON.stringify({ iterations: [
        { id: "it1", date: "24.11.2026 12:00", note: "перша", published: true },
        { id: "it2", date: "25.11.2026 12:00", note: "друга", published: true }] }));
    }
  }
  const server = await startServer(null, {
    portBase: PORT_BASE,
    spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: Object.fromEntries(tasks.map((id) => [id, { dir: dirs[id], title: `Задача ${id}` }])) }],
    env: { DEAI_EXTRA_MODULES: path.resolve("tests/fixtures/modules"), PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  t.after(() => stop(server.child));
  if (enable) {
    const en = await (await postJson(server.url, "/api/module-enable", {
      space: SPACE, id: MODULE, settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" },
    })).json();
    assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  }
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  await seedPanelPlace(context);
  const outside = [];
  context.on("request", (r) => { if (!isLocal(r.url()) && new URL(r.url()).hostname !== CDN) outside.push(r.url()); });
  await context.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  const errors = [];
  context.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e.message ?? e))));
  const page = await context.newPage();
  /* Спільний детектор для КОЖНОГО сценарію: витік за межі машини й помилки сторінки не мусять з'являтись нізвідки. */
  t.after(() => {
    assert.deepEqual(outside, [], "запити поза машиною");
    assert.deepEqual(errors, [], errors.join("\n"));
  });
  return { ...server, memo, context, page, dirs, outside, errors };
}

const frameOf = async (page) => (await (await page.$("#frame")).contentFrame());
const SHADOW = "document.querySelector('[data-comment-layer]').shadowRoot";

/** Оболонку відкрито, рамка підняла шар коментатора (і він готовий до режиму хоста). */
async function openShell(env, { team = true } = {}) {
  await env.page.goto(`${env.url}/app/`);
  await env.page.waitForSelector(team ? '#hud [data-act="comments"]' : '#hud [data-island="agent"][data-act="agent"]');   // Т-В21 (DВ4): без команди кнопки C нема, лишається G
  const frame = await frameOf(env.page);
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  return frame;
}
const openPanel = async (page) => {
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");   // Т-В20b: рядкова панель v6 (шапка `.ag-top`)
  /* 0.42: кнопка «Коментарі» лише відкриває панель — приціл (C) вона не вмикає; коментування озброює `aim`/`addPin`. */
};
/** Дії рядка (`.ag-act`) видно лише над рядком (hover) чи вибраним: наводимо на рядок, тоді клік. */
const rclick = async (page, sel) => { const i = sel.indexOf(" [data-act"); if (i > 0) await page.hover(sel.slice(0, i)); await page.click(sel); };
const rowIds = (page) => page.$$eval("#cmt-panel .cmt-row", (els) => els.map((e) => e.dataset.cid));
const onRows = (page) => page.$$eval("#cmt-panel .cmt-row.on", (els) => els.map((e) => e.dataset.cid));
const sortedRows = async (page) => (await rowIds(page)).sort();
const islBadge = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count')?.textContent ?? null);
/** Ключі панелі «Агент» (`pin:<id>`, `team:<id>`): що в ній видно незалежно від того, відкрита вона. */
const agentKeys = (page) => page.evaluate(() => window.__dcAgentItems());
const lsGet = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);
const lsKeys = (page) => page.evaluate(() => Object.keys(localStorage));

/** Відбиток цілі: справжній `CommentLayerAnchor.fingerprint` у bare-сторінці (як `seedPin` у `comments.test.mjs`). */
async function fpOf(env, pageId, sel) {
  const bare = await env.context.newPage();
  await bare.goto(`${env.url}/commented?it=it1&page=${pageId}&bare=1`);
  await bare.addScriptTag({ content: ANCHOR });
  const fp = await bare.evaluate((s) => window.CommentLayerAnchor.fingerprint(document.querySelector(s), document.body), sel);
  await bare.close();
  return fp;
}
const pinRow = (env, { id, author, text, pageId = "holovna", seq = 1, fp, replies, it = "1", status = "open", assignee }) => ({
  id, author, text, status, fp, htmlSnapshot: null, bornV: 1, ts: "14.11.2026 12:00", ...(replies ? { replies } : {}),
  meta: { url: `${env.url}/commented?it=it${it}&page=${pageId}`, route: "/commented", version: `${it}/${pageId}`, iteration: it,
    viewport: { w: 1280, h: 900 }, seq, ...(assignee ? { assignee } : {}) },
});
/** Командний пін прямо в `memo` (канал задачі). */
async function seedTeam(env, spec, task = "fixture") {
  const fp = spec.fp ?? await fpOf(env, spec.pageId ?? "holovna", spec.sel ?? "[data-testid=subscribe]");
  const row = pinRow(env, { ...spec, fp });
  env.memo.store.set(channelOf(task), [...(env.memo.store.get(channelOf(task)) ?? []), row]);
  return row;
}
/** Локальний пін через справжній ендпоінт (як `seedPins`): файл задачі. */
async function seedLocal(env, spec) {
  const fp = await fpOf(env, spec.pageId ?? "holovna", spec.sel ?? "h1");
  const row = pinRow(env, { ...spec, fp });
  const r = await fetch(`${env.url}/api/local-comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comments: [row] }) });
  assert.ok(r.ok, `посів локального піна: ${r.status}`);
  return row;
}
const localFile = (env, task = "fixture") => path.join(env.dirs[task], ".dc-local-comments.json");
const localList = (env, task = "fixture") => (existsSync(localFile(env, task)) ? JSON.parse(readFileSync(localFile(env, task), "utf8")) : []);

/** Адресата обирає перемикач у формі (`.caud-b`); без перемикача (єдина аудиторія) нічого не робить. */
const pickAud = (frame, aud) => frame.evaluate((a) => {
  const b = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(`.compose .caud-b[data-pick="${a}"]`);
  if (b) b.click();
  return !!b;
}, aud);
/** Створити пін живою формою коментатора у рамці. 0.42: приціл озброюємо щоразу (він одноразовий), адресат у формі за замовчуванням «Агент» (`local`); `aud: "project"` — перемикач на «Коментарі». */
async function addPin(frame, sel, text, { aud = "local" } = {}) {
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));
  await frame.click(sel);
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  if (aud !== "local") assert.equal(await pickAud(frame, aud), true, `у формі нема перемикача на ${aud}`);
  await frame.evaluate((tx) => {
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = tx; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  }, text);
}
const chips = (frame) => frame.evaluate(() => [...document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".compose .caud-b")]
  .map((b) => [b.dataset.pick, b.getAttribute("aria-pressed")]));

/* ── 1: адресат у формі (0.42: перемикач «Агент / Коментарі», без памʼяті; приціл одноразовий) ──────────────────────── */

const SW = "[data-comment-layer] .compose textarea";   // Playwright пронизує відкритий shadow-root
test("1 (0.42): C — одноразовий приціл без панелі; форма типово «Агент», Tab/чип міняє адресата, чернетка піна стоїть, Enter шле; «Коментарі» → memo без _aud, «Агент» → файл задачі; вибір не памʼятається", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  const aim = () => page.evaluate(() => window.__dcCmtAim());
  const draft = () => frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin.draft").length);
  const ph = () => frame.evaluate(`${SHADOW}.querySelector('.compose textarea').getAttribute('placeholder')`);
  assert.equal(await aim(), false, "приціл озброєно до натискання C");

  /* C у оболонці: приціл озброєно, а жодна панель не відкрилась. */
  await page.keyboard.press("c");
  await until(aim, "C озброїло приціл");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "C відкрило «Коментарі» (0.42: панель — окрема кнопка)");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "C відкрило «Агент»");

  await frame.click("h1");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.equal(await aim(), false, "приціл не знявся, коли відкрилась форма (одноразовий)");
  assert.deepEqual(await chips(frame), [["local", "true"], ["project", "false"]], "перемикач адресата: типово «Агент»");
  assert.deepEqual(await frame.evaluate(() => [...document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".compose .caud-b")].map((b) => b.textContent.trim())), ["Агент", "Коментарі"]);
  assert.equal(await ph(), "Що змінити?", "плейсхолдер агента");
  assert.equal(await draft(), 1, "чернетки піна нема, поки форма відкрита");
  /* Tab у полі — наступний адресат; плейсхолдер і чернетка йдуть за ним. */
  await frame.locator(SW).focus();
  await frame.locator(SW).press("Tab");
  assert.deepEqual(await chips(frame), [["local", "false"], ["project", "true"]], "Tab не перемкнув на «Коментарі»");
  assert.equal(await ph(), "Коментар", "плейсхолдер команди");
  assert.equal(await draft(), 1);
  await frame.locator(SW).fill("Для команди");
  await frame.locator(SW).press("Enter");                                  // Enter шле (`host.enterSends`)

  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Для команди") ?? null, "пін у memo");
  assert.equal("_aud" in row, false, "службове поле _aud потрапило в командне сховище");
  await frame.waitForFunction(`!${SHADOW}.querySelector('.compose textarea')`);
  assert.equal(await draft(), 0, "чернетка піна лишилась після надсилання");
  await sleep(600);
  assert.deepEqual(localList(env).map((c) => c.text), [], "командний пін потрапив у файл задачі");
  assert.equal(await lsGet(page, "dc-cmt-aud"), null, "памʼяті вибору адресата (dc-cmt-aud) більше нема");
  assert.equal(await aim(), false, "після надсилання приціл не повернувся сам");

  /* Пігулка «Агент» (G) — новий приціл; вибір «Коментарі» не памʼятається: форма знову «Агент». */
  await armAim(page);
  await until(aim, "пігулка озброїла приціл");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "пігулка відкрила панель «Агент»");
  await frame.click(".card:nth-child(2) h2");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [["local", "true"], ["project", "false"]], "після «Коментарів» форма не памʼятає вибір");
  assert.equal(await ph(), "Що змінити?");
  await frame.locator(SW).fill("Для агента");
  await frame.locator(SW).press("Enter");
  await until(() => localList(env).some((c) => c.text === "Для агента"), "пін агента у файлі задачі");
  assert.equal((memo.store.get(channelOf("fixture")) ?? []).some((c) => c.text === "Для агента"), false, "пін агента потрапив у командний кошик");
  assert.deepEqual(env.outside, []);
  assert.deepEqual(env.errors, [], env.errors.join("\n"));
});

test("1б (0.42): коментар команді не в панелі «Агент», коментар агента не в «Коментарях»", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  await addPin(frame, "h1", "Для команди", { aud: "project" });
  await addPin(frame, ".card:nth-child(2) h2", "Для агента");
  const team = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Для команди") ?? null, "командний пін у memo");
  const mine = await until(() => localList(env).find((c) => c.text === "Для агента") ?? null, "пін агента у файлі");
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === JSON.stringify([team.id]), "«Коментарі»: лише командний рядок");
  assert.equal(await page.locator(`#cmt-panel [data-cid="${mine.id}"]`).count(), 0, "пін агента в «Коментарях»");
  await until(async () => (await agentKeys(page)).includes(`pin:${mine.id}`), "пін агента в «Агенті»");
  assert.equal((await agentKeys(page)).some((k) => k.endsWith(`:${team.id}`)), false, "недоручений командний коментар потрапив в «Агент»");
});

/* ── 2: колір ─────────────────────────────────────────────────────────────────────────────────────── */

test("2 (піни v2, спека пінів 2.1): локальний пін агента — силует логотипа чорнилом з data-aud=local, прочитаний командний — круглий папір", async (t) => {
  const env = await boot(t);
  const local = await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  const team = await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", sel: "[data-testid=subscribe]", seq: 2 });
  const frame = await openShell(env);
  const pins = await until(async () => {
    const r = await frame.evaluate(() => [...document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")]
      .map((p) => ({ aud: p.dataset.aud ?? null, lg: p.classList.contains("lg"), text: p.textContent.trim(),
        tone: p.querySelector(".lgf") ? getComputedStyle(p.querySelector(".lgf")).fill : getComputedStyle(p).backgroundColor })));
    return r.length >= 2 && r.every((p) => p.tone === INK_RGB || p.tone === PAPER_RGB) ? r : null;   // тон гасне за 320 мс
  }, "два піни в рамці");
  const byAud = Object.fromEntries(pins.map((p) => [p.aud, p]));
  assert.equal(byAud.local?.tone, INK_RGB, `локальний пін: ${JSON.stringify(pins)}`);
  assert.equal(byAud.local.lg, true, "пін агента — силует логотипа");
  assert.ok(byAud.project, `командний пін без data-aud=project: ${JSON.stringify(pins)}`);
  assert.equal(byAud.project.tone, PAPER_RGB, "прочитаний командний пін — не папір");
  assert.equal(byAud.project.lg, false, "командний пін — кругла бульбашка");
  assert.ok(local.id && team.id);
});

/* ── 3: фільтр ────────────────────────────────────────────────────────────────────────────────────── */

test("3: вкладок «Усі / Claude / Команда» нема: у «Коментарях» лише командні рядки, а вибір вкладки ніхто не пише в localStorage", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2 });
  await openShell(env);
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-1"]', "лише командний рядок");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtfilter"]').count(), 0, "вкладки фільтра лишились");
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-1"]', "після перезавантаження — те саме");
  assert.equal(await lsGet(page, "dc-cmt-filter"), null, "ключ фільтра ще пишеться");
});

/* ── 4: доручення ─────────────────────────────────────────────────────────────────────────────────── */

test("4: «Доручити AI» → meta.assignee у memo, позначка «з AI» у рядку, /comments бачить пін; «Забрати» — ні (hidden:1), ?all=1 — є", async (t) => {
  const env = await boot(t);
  const { page, memo, url } = env;
  const pin = await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний" });
  await openShell(env);
  await openPanel(page);
  const card = `#cmt-panel .cmt-row[data-cid="${pin.id}"]`;
  await page.waitForSelector(card);
  assert.equal(await page.locator(`${card} .ag-with`).count(), 0);

  /* Маршрут ДО доручення: пін схований від агента. */
  const before = await (await fetch(`${url}/comments?it=it1&channel=project`)).json();
  assert.deepEqual(before.comments, [], "недоручений командний пін видно агентові");
  assert.equal(before.hidden, 1);

  await rclick(page, `${card} [data-act="cmtassign"]`);
  await until(() => (memo.store.get(channelOf("fixture")) ?? [])[0]?.meta?.assignee === "claude", "meta.assignee у memo");
  await page.waitForSelector(`${card} .ag-with`);
  await page.waitForSelector(`${card} [data-act="cmtunassign"]`);
  const on = await (await fetch(`${url}/comments?it=it1&channel=project`)).json();
  assert.deepEqual(on.comments.map((c) => c.id), [pin.id], `маршрут /comments не віддав доручений пін: ${JSON.stringify(on)}`);
  assert.equal(on.hidden, 0);

  await rclick(page, `${card} [data-act="cmtunassign"]`);
  await until(() => !(memo.store.get(channelOf("fixture")) ?? [])[0]?.meta?.assignee, "meta.assignee знято");
  await page.waitForSelector(`${card} [data-act="cmtassign"]`);
  assert.equal(await page.locator(`${card} .ag-with`).count(), 0, "позначка лишилась після «Забрати»");
  const off = await (await fetch(`${url}/comments?it=it1&channel=project`)).json();
  assert.deepEqual(off.comments, []);
  assert.equal(off.hidden, 1);
  const all = await (await fetch(`${url}/comments?it=it1&channel=project&all=1`)).json();
  assert.deepEqual(all.comments.map((c) => c.id), [pin.id], "?all=1 не віддає командний пін");
  /* `bin/inbox.py` тут не запускаємо: він читає реєстр і секрети з `DEAI_HOME` сервера, а ми не виставляємо `DEAI_HOME`
     із тесту (справжній дім не чіпаємо); правило «доручений» спільне з маршрутом (`for_agent`), його стережуть юніти inbox. */
});

/* ── 5, 6: «нові від команди» ────────────────────────────────────────────────────────────────────── */

const newCount = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count--new')?.textContent ?? null);
const totalCount = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count')?.className ?? null);
const seenKey = (task = "fixture") => `dc-seen:${SPACE}:${task}`;

test("5 (G): пін колеги → «нових» на острівці, плашка, число в дереві; «Показати» → «Коментарі» з вибраним рядком; маркер переживає перезавантаження", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  await openShell(env);
  /* База маркера — перший знімок, де відповіла команда. */
  await until(async () => (await lsGet(page, seenKey())) !== null, "маркер-база dc-seen");
  assert.equal(await newCount(page), null);

  const fp = await fpOf(env, "poshuk", "#q");
  memo.store.set(channelOf("fixture"), [pinRow(env, { id: "team-new", author: "Колега", text: "Нове від колеги", pageId: "poshuk", seq: 1, fp })]);

  await until(async () => (await newCount(page)) === "1", "число «нових» на острівці (≤ кілька секунд, memo опитується раз на секунду)", 8000);
  const notice = await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 5000 });
  assert.match(await notice.textContent(), /Новий коментар від Колега/);
  const row = await page.waitForSelector(".row-news", { timeout: 5000 });
  assert.equal((await row.textContent()).trim(), "1");
  assert.match(await row.evaluate((el) => el.closest("[data-val], li, .row")?.textContent ?? ""), /Пошук/, "число в дереві не на сторінці піна");

  await page.click('.cv-notice[data-notice="cmt-news"] [data-act="cmtshownew"]');
  /* Т-В20b: вкладок нема — «Показати» відкриває «Коментарі» і виділяє рядок ЦЬОГО коментаря. */
  await page.waitForSelector('#cmt-panel:not([hidden]) .cmt-row.on[data-cid="team-new"]', { timeout: 8000 });
  assert.equal(await page.locator("#cmt-panel .cmt-row").count(), 1);
  assert.equal(await page.locator("#cmt-panel .cmt-row .ds-bubble--ink").count(), 1, "свіжий рядок без чорнила «нове» в номері");
  assert.equal(await newCount(page), null, "бейдж острівця лишився «новим» при відкритій панелі");
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка лишилась");
  assert.equal(await page.locator(".row-news").count(), 0, "число в дереві лишилось");

  /* Маркер збережено: після перезавантаження пін — уже не новий. */
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
  assert.equal(await totalCount(page), "isl-count", `після перезавантаження пін знову «новий»: ${await totalCount(page)}`);
  await sleep(1500);
  assert.equal(await newCount(page), null);
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка зʼявилась на першому знімку після завантаження");
});

test("5б: пін колеги, що прийшов при ВІДКРИТІЙ панелі, одразу «побачений» — після перезавантаження ні бейджа, ні плашки, ні числа в дереві", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  await openShell(env);
  await openPanel(page);
  await until(async () => (await lsGet(page, seenKey())) !== null, "маркер-база dc-seen");

  const fp = await fpOf(env, "poshuk", "#q");
  memo.store.set(channelOf("fixture"), [pinRow(env, { id: "team-open", author: "Колега", text: "Прийшов при відкритій панелі", pageId: "poshuk", seq: 1, fp })]);
  await page.waitForSelector("#cmt-panel:not([hidden]) .cmt-row .ds-bubble--ink", { timeout: 8000 });   // свіжий рядок — номер чорнилом («нове»)

  /* Гілка відкритої панелі мусить сама зберегти маркер (`saveSeen`): інакше після перезавантаження пін знову «новий». */
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
  await sleep(1500);
  assert.equal(await newCount(page), null, "бейдж «нових» зʼявився після перезавантаження");
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка зʼявилась після перезавантаження");
  assert.equal(await page.locator(".row-news").count(), 0, "число в дереві зʼявилось після перезавантаження");
});

test("6: власний командний пін не «новий» — ні бейджа, ні плашки після закриття панелі", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  await openPanel(page);
  await addPin(frame, "h1", "Мій для команди", { aud: "project" });   // 0.42: приціл + перемикач «Коментарі» → пін командний
  await until(() => (memo.store.get(channelOf("fixture")) ?? []).some((c) => c.text === "Мій для команди"), "пін у memo");
  await page.click('#hud [data-act="comments"]');             // закрити панель
  await page.waitForSelector("#cmt-panel", { state: "hidden" });
  await until(async () => (await totalCount(page)) === "isl-count", "число відкритих на острівці");
  await sleep(2500);                                          // два періоди опитування memo
  assert.equal(await newCount(page), null, "власний пін став «новим»");
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка про власний пін");
  assert.equal(await page.locator(".row-news").count(), 0);
});

/* ── 7: число на вкладці ──────────────────────────────────────────────────────────────────────────── */

test("7: пін колеги в іншій задачі → число на її вкладці (примусовий опит при зміні складу вкладок); перехід гасить", async (t) => {
  const env = await boot(t, { tasks: ["fixture", "second", "third"] });
  const { page, memo } = env;
  await openShell(env);
  const openFromHome = async (id) => {
    await page.click('#tabs [data-act="home"]');
    await page.waitForSelector(`#tasks-home .th-card[data-id="${id}"]`);
    await page.click(`#tasks-home .th-card[data-id="${id}"]`);
    await page.waitForFunction((want) => !!document.querySelector(`#tabs [data-act="tab"][data-val="${want}"][aria-current="page"]`), id);
  };
  await openFromHome("second");                                         // склад вкладок змінився → опит (база для «fixture»)
  /* Примусові опити зливаються хвостовим debounce (~1,5 с): чекаємо САМ раунд опиту «second», а не лише маркер
     (його міг уже записати острівець, коли «second» була активною) — інакше пін додасться до того, як опит візьме основу. */
  const baseRound = page.waitForResponse((r) => r.url().includes("/api/comment-news?task=second"), { timeout: 8000 });
  await page.click('#tabs [data-act="tab"][data-val="fixture"]');       // активна змінилась → опит (база для «second»)
  await baseRound;
  await until(async () => (await lsGet(page, seenKey("second"))) !== null, "маркер-база вкладки second");

  const fp = await fpOf(env, "holovna", "h1");
  memo.store.set(channelOf("second"), [pinRow(env, { id: "team-2", author: "Колега", text: "Для другої", fp })]);

  /* Поріг 30 с: `focus` одразу після бази НЕ опитує. Годинник Playwright тут не береться: він заморозив би й опитування
     адаптера `memo` та інші таймери оболонки — тож проби на «поріг» і «примус» робимо без фальшивого часу. */
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sleep(1200);
  assert.equal(await page.locator('#tabs [data-act="tab"][data-val="second"] .tab-news').count(), 0, "focus опитав раніше порога в 30 с");

  await openFromHome("third");                                          // склад змінився → примусовий опит
  const badge = '#tabs [data-act="tab"][data-val="second"] .tab-news';
  await page.waitForSelector(badge, { timeout: 8000 });
  assert.equal((await page.textContent(badge)).trim(), "1");

  await page.click('#tabs [data-act="tab"][data-val="second"]');
  await page.waitForFunction((b) => !document.querySelector(b), badge);
});

/* Охоронець поведінки (а не регексу в `comments-wiring`): `render()` без зміни задачі/простору/складу вкладок опиту новин не дає. */
test("7b: кілька render() поспіль без зміни задачі/простору/вкладок — жодного запиту /api/comment-news", async (t) => {
  const env = await boot(t, { tasks: ["fixture", "second"] });
  const { page } = env;
  await openShell(env);
  await page.click('#tabs [data-act="home"]');
  await page.waitForSelector('#tasks-home .th-card[data-id="second"]');
  const baseRound = page.waitForResponse((r) => r.url().includes("/api/comment-news?task="), { timeout: 8000 });
  await page.click('#tasks-home .th-card[data-id="second"]');
  await page.waitForFunction(() => !!document.querySelector('#tabs [data-act="tab"][data-val="second"][aria-current="page"]'));
  await page.click('#tabs [data-act="tab"][data-val="fixture"]');
  await baseRound;                                                      // базовий опит стався
  await sleep(2200);                                                    // вікно debounce минуло, хвіст теж
  const news = [];
  page.on("request", (r) => { if (r.url().includes("/api/comment-news")) news.push(r.url()); });
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {                                         // `retry` → `render()` (див. `forceRender` у canvas.test)
      const b = document.createElement("button");
      b.dataset.act = "retry";
      document.getElementById("bar").appendChild(b);
      b.click();
      b.remove();
    });
    await sleep(100);
  }
  await sleep(2500);
  assert.deepEqual(news, [], "render() без зміни контексту не мусить опитувати новини");
});

/* ── 8: падіння командного ────────────────────────────────────────────────────────────────────────── */

test("8: адаптер модуля не вантажиться → у рамці нема банера, у панелі смуга, перемикача адресата нема, локальний пін пишеться у файл", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await page.route(`**/api/module-client/${MODULE}/adapter.js`, (r) => r.abort("failed"));
  const frame = await openShell(env);
  await openPanel(page);
  assert.equal(await frame.evaluate(() => !!document.getElementById("cl-down")), false, "банер __clDown у робочому місці при падінні командного");
  await page.waitForSelector("#cmt-panel .cmt-teamdown", { timeout: 8000 });
  assert.ok((await page.textContent("#cmt-panel .cmt-teamdown")).length > 20);

  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл одноразовий — озброюємо перед кліком
  await frame.click(".card:nth-child(5) p");                            // під заголовком «Матеріал 5»: є що писати в «де: розділ»
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [], "у формі лишився перемикач адресата при падінні командного (єдина аудиторія)");
  await frame.evaluate(() => {
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = "Локальний при падінні"; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  });
  await until(() => localList(env).some((c) => c.text === "Локальний при падінні"), "локальний пін у файлі задачі");
  assert.equal(localList(env).some((c) => "_aud" in c), false);
  /* Єдина аудиторія — приватна локальна (`private: true`), чипів нема: заголовок розділу все одно пишемо (підказка «де: розділ» для Claude). */
  const mine = localList(env).find((c) => c.text === "Локальний при падінні");
  assert.ok(mine.meta?.ctx?.heading, "локальний пін при падінні командного втратив заголовок розділу");
});

/* ── 9: без host — як у 0.26.0 ───────────────────────────────────────────────────────────────────── */

test("9: /commented?ch=project напряму (без host) — ручка коментатора видна, комбінованого сховища нема", async (t) => {
  const env = await boot(t);
  const { page, url } = env;
  await page.goto(`${url}/commented?it=it1&page=holovna&ch=project`);
  await page.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  const st = await page.evaluate(() => {
    const host = document.querySelector("[data-comment-layer]");
    const h = host.shadowRoot.querySelector(".handle");
    const s = window.CommentLayer.store || {};
    return { handle: getComputedStyle(h).display, dual: typeof window.DeaiDualStore, teamDown: "teamDown" in s, refreshLocal: typeof s.refreshLocal,
      banner: !!document.getElementById("cl-down") };
  });
  assert.notEqual(st.handle, "none", "ручка коментатора схована без host");
  assert.equal(st.dual, "undefined", "сторінка без host завантажила DeaiDualStore");
  assert.equal(st.teamDown, false);
  assert.equal(st.refreshLocal, "undefined");
  assert.equal(st.banner, false);
});

/* ── 10: латка 0.27.1 — типова вкладка, шапка, доручений командний у «Для AI» ──────────────────── */

test("10: «Коментарі» — шапка рядкового вигляду (заголовок не обрізано, кнопки без білої плашки); доручений командний — і в «Коментарях», і в «Агенті»", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2 });
  await openShell(env);
  assert.equal(await lsGet(page, "dc-cmt-filter"), null, "ключ фільтра зʼявився");
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-1"]', "у «Коментарях» — лише командний");
  assert.deepEqual((await agentKeys(page)).sort(), ["pin:loc-1"], "недоручений командний не мусить бути в «Агенті»");

  const geo = await page.evaluate(() => {
    const title = document.querySelector("#cmt-panel .ag-title");
    const bg = (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor;
    return { truncated: title.scrollWidth > title.clientWidth, eye: bg('#cmt-panel [data-act="cmtpins"]'), close: bg('#cmt-panel [data-act="comments"]'),
      search: bg('#cmt-panel [data-act="cmtsearch"]') };
  });
  assert.equal(geo.truncated, false, "заголовок панелі обрізано");
  for (const k of ["eye", "close", "search"]) assert.equal(geo[k], "rgba(0, 0, 0, 0)", `кнопка шапки (${k}) має браузерну плашку`);

  const card = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await rclick(page, `${card} [data-act="cmtassign"]`);
  await page.waitForSelector(`${card} [data-act="cmtunassign"]`);
  await until(async () => (await agentKeys(page)).sort().join() === "pin:loc-1,team:team-1", "доручений командний — в «Агенті» поряд із піном агента");
  assert.deepEqual(await rowIds(page), ["team-1"], "доручений лишається і в «Коментарях»");
});

/* ── 11–14: відповіді (0.35) ─────────────────────────────────────────────────────────────────────── */

const memoRow = (env, id, task = "fixture") => (env.memo.store.get(channelOf(task)) ?? []).find((c) => c.id === id);
const REPLY_TS = "20.11.2026 12:00";
/** Дочекатись бази маркера «бачив» (перший знімок) — далі все нове справді нове. */
const baseReady = (page) => until(async () => (await lsGet(page, seenKey())) !== null, "маркер-база dc-seen");
/** Адаптер модуля без підтримки відповідей: той самий файл, але `supportsReplies: false`. */
async function noRepliesAdapter(page) {
  await page.route(`**/api/module-client/${MODULE}/adapter.js`, async (route) => {
    const res = await route.fetch();
    const orig = await res.text();
    const body = orig.replace("supportsReplies: true", "supportsReplies: false");
    if (body === orig) throw new Error("фікстура memo-comments більше не містить `supportsReplies: true` — оновіть noRepliesAdapter");
    await route.fulfill({ response: res, body });
  });
}

test("11: відповідь на командний пін — запис у memo (replies), без смуги «недоступні»", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний" });
  await openShell(env);
  await openPanel(page);
  const card = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.click(`${card} .ag-t`);   // вибраний рядок розгортає гілку
  await page.waitForSelector(`${card} [data-act="cmtreply"]`);
  assert.equal(await page.locator("#cmt-panel .cmt-teamdown").count(), 0, "смуга при живих відповідях");
  await page.click(`${card} [data-act="cmtreply"]`);
  await page.fill(`${card} .ds-reply__ta`, "Відповідь команді");
  await page.click(`${card} [data-reply-act="send"]`);
  const row = await until(() => { const r = memoRow(env, "team-1"); return r && (r.replies ?? []).some((x) => x.text === "Відповідь команді") ? r : null; }, "відповідь у memo");
  assert.equal(row.replies.length, 1);
  assert.equal("_pending" in row.replies[0], false, "службове _pending потрапило в командне сховище");
  await page.waitForSelector(`${card} .cmt-reply`);
  assert.match(await page.textContent(`${card} .cmt-reply`), /Відповідь команді/);
});

test("12: чужа відповідь у memo → «Нове» (крапка в рядку), бейдж острівця, тост «Нова відповідь від …»; права; «бачив» переживає перезавантаження", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await page.addInitScript(() => { try { localStorage.setItem("comment-layer:user", "Я Тест"); } catch (e) { /* ні */ } });   // «своя» людина відома: чужу відповідь редагувати не можна
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний" });
  await openShell(env);
  await baseReady(page);
  assert.equal(await newCount(page), null);

  memoRow(env, "team-1").replies = [{ id: "rep-x", author: "Колега Два", text: "Чужа відповідь", ts: REPLY_TS }];
  await until(async () => (await newCount(page)) === "1", "бейдж «нових» від відповіді", 8000);
  const notice = await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 5000 });
  assert.match(await notice.textContent(), /Нова відповідь від Колега Два · #\d+/);

  await page.click('.cv-notice[data-notice="cmt-news"] [data-act="cmtshownew"]');
  await page.waitForSelector('#cmt-panel:not([hidden]) .cmt-row.on[data-cid="team-1"]');
  const card = '#cmt-panel .cmt-row[data-cid="team-1"]';
  assert.equal(await page.locator(`${card} .ds-bubble--ink`).count(), 1, "рядок з новою відповіддю без чорнила «нове» в номері");
  await page.waitForSelector(`${card} .cmt-reply--new`);
  /* права: чужу відповідь можна видалити, але не змінити */
  assert.equal(await page.locator(`${card} .cmt-reply [data-act="cmtrdel"]`).count(), 1);
  assert.equal(await page.locator(`${card} .cmt-reply [data-act="cmtredit"]`).count(), 0, "чужу відповідь можна редагувати");
  assert.equal(await newCount(page), null, "бейдж лишився при відкритій панелі");

  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await until(async () => (await totalCount(page)) !== null, "число відкритих після перезавантаження");
  /* Знімок уже оброблено (число відкритих є): стара відповідь не нова. Друга відповідь (інша id) доводить, що опитування живе, і що «нова» лише вона. */
  assert.equal(await newCount(page), null, "відповідь знову «нова» після перезавантаження");
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка про вже бачену відповідь");
  memoRow(env, "team-1").replies.push({ id: "rep-y", author: "Колега Три", text: "Друга чужа", ts: REPLY_TS });
  await until(async () => (await newCount(page)) === "1", "бейдж лише від другої відповіді", 8000);
  assert.match(await (await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 5000 })).textContent(), /Нова відповідь від Колега Три/);
});

test("12б: та сама відповідь у наступному знімку (змінився лише текст) не «зʼявляється» вдруге — другого тосту нема", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний" });
  const frame = await openShell(env);
  await baseReady(page);
  memoRow(env, "team-1").replies = [{ id: "rep-x", author: "Колега Два", text: "Чужа відповідь", ts: REPLY_TS }];
  await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 8000 });
  await page.evaluate(() => document.querySelector('.cv-notice[data-notice="cmt-news"]').remove());
  memoRow(env, "team-1").replies[0].text = "Чужа відповідь, виправлена";
  /* Змінений знімок дійшов до шару й оболонки — тоді «нема тосту» чесна, а не «ще не встигло». */
  await until(() => frame.evaluate(() => window.CommentLayer.snapshot().comments.some((c) => (c.replies || []).some((r) => r.text === "Чужа відповідь, виправлена"))), "змінений знімок у шарі");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "стара відповідь знову дала тост");
  memoRow(env, "team-1").replies.push({ id: "rep-y", author: "Колега Три", text: "Друга чужа", ts: REPLY_TS });
  assert.match(await (await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 8000 })).textContent(), /Нова відповідь від Колега Три/);
  assert.equal(await newCount(page), "2", "бейдж: дві непрочитані відповіді (rep-x і rep-y), не більше");
});

test("13: відповідь агента (agent:true) у файлі задачі → тост (бейдж на C мовчить, I-2); «Показати» веде в «Агент» на картку піна (не в «Коментарі»), «бачив» ставиться", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  await openShell(env);
  await baseReady(page);
  assert.equal(await newCount(page), null);

  const rows = localList(env);
  rows.find((c) => c.id === "loc-1").replies = [{ id: "rep-agent", author: "Claude", agent: true, text: "Готово, виправив", ts: REPLY_TS }];
  writeFileSync(localFile(env), JSON.stringify(rows, null, 1));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  const notice = await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 8000 });
  assert.equal(await newCount(page), null, "Т-В21-fix (I-2): відповідь агента на локальний пін не піднімає «нове» на C — це справа пігулки «Агент»");
  assert.match(await notice.textContent(), /Нова відповідь від Claude · #\d+/);
  await page.click('.cv-notice[data-notice="cmt-news"] [data-act="cmtshownew"]');
  /* Т-В20b (DВ9): пін агента живе в «Агенті» — туди й веде «Показати»; «Коментарі» його не показують. */
  await page.waitForSelector('#agent-panel:not([hidden]) .ag-it.on[data-key="pin:loc-1"]');
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "«Коментарі» відкрились замість «Агента»");
  await until(async () => (await newCount(page)) === null, "бейдж «нових» лишився після «Показати»");
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "плашка лишилась");
});

test("14: модуль без підтримки відповідей → смуга й нотатка, у командному рядку нема поля й кнопок над відповідями", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await noRepliesAdapter(page);
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2 });
  memoRow(env, "team-1").replies = [{ id: "rep-old", author: "Колега", text: "Стара відповідь", ts: REPLY_TS }];
  await openShell(env);
  await openPanel(page);
  await page.waitForSelector("#cmt-panel .cmt-teamdown", { timeout: 8000 });
  assert.match(await page.textContent("#cmt-panel .cmt-teamdown"), /Відповіді команди недоступні: модуль коментарів не підтримує відповідей/);

  const team = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.click(`${team} .ag-t`);   // вибраний рядок розгортає гілку зі старою відповіддю
  await page.waitForSelector(`${team} .cmt-reply`);
  assert.match(await page.textContent(`${team} .cmt-rnote`), /Відповіді команди недоступні/);
  for (const sel of [".ds-reply", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
    assert.equal(await page.locator(`${team} ${sel}`).count(), 0, `у командному рядку без відповідей є ${sel}`);
  }
  assert.equal(await page.locator('#cmt-panel [data-cid="loc-1"]').count(), 0, "локальний пін у «Коментарях» (його відповіді — в «Агенті»)");
});

/* ── 15–17: відповіді без команди; перехідний стан ─────────────────────────────────────────────────── */

const keysOf = async (page, prefix) => (await lsKeys(page)).filter((k) => k.startsWith(prefix));

test("15: БЕЗ команди (модуль не заведений) відповідь агента на локальний пін — новина: тост (кнопки C з бейджем нема, DВ4); головний маркер не пишеться; після перезавантаження тосту нема", async (t) => {
  const env = await boot(t, { enable: false });
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний" });
  await openShell(env, { team: false });
  const noticeN = () => page.locator('.cv-notice[data-notice="cmt-news"]').count();   // Т-В21 (DВ4): кнопки C без команди нема — бейдж «нове» немає де показати, лишається тост
  await until(async () => (await keysOf(page, "dc-seen-r:")).length === 1, "база маркера відповідей");
  assert.deepEqual(await keysOf(page, "dc-seen:"), [], "головний маркер записано без команди (залив би «Нове» колегами, що зʼявляться пізніше)");
  assert.equal(await noticeN(), 0);

  const rows = localList(env);
  rows.find((c) => c.id === "loc-1").replies = [{ id: "rep-a", author: "Claude", agent: true, text: "Готово", ts: REPLY_TS }];
  writeFileSync(localFile(env), JSON.stringify(rows, null, 1));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await until(async () => (await noticeN()) === 1, "тост від відповіді агента без команди", 8000);
  assert.match(await (await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 5000 })).textContent(), /Нова відповідь від Claude · #\d+/);
  await page.click('.cv-notice[data-notice="cmt-news"] [data-act="cmtshownew"]');
  await page.waitForSelector('#agent-panel:not([hidden]) .ag-it.on[data-key="pin:loc-1"]');   // Т-В20b: пін агента — в «Агенті»
  assert.deepEqual(await keysOf(page, "dc-seen:"), [], "відкриття панелі створило головний маркер без команди");

  await page.reload();
  await page.waitForSelector('#hud [data-island="agent"][data-act="agent"]');
  await until(async () => (await agentKeys(page)).includes("pin:loc-1"), "знімок після перезавантаження оброблено (пін агента в «Агенті»)");
  assert.equal(await noticeN(), 0, "тост про вже бачену відповідь");
  const again = localList(env);
  again.find((c) => c.id === "loc-1").replies.push({ id: "rep-b", author: "Claude Другий", agent: true, text: "Ще", ts: REPLY_TS });
  writeFileSync(localFile(env), JSON.stringify(again, null, 1));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await until(async () => (await noticeN()) === 1, "тост лише від другої відповіді", 8000);
  assert.match(await (await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 5000 })).textContent(), /Нова відповідь від Claude Другий/);
});

test("16: БЕЗ команди стара відповідь агента не «нова»: ні тосту, ні числа в дереві, пін агента — в «Агенті» (панель «Коментарі» без команди недосяжна, DВ4)", async (t) => {
  const env = await boot(t, { enable: false });
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний",
    replies: [{ id: "rep-old", author: "Claude", agent: true, text: "Давня", ts: "19.11.2026 10:00" }] });
  await openShell(env, { team: false });
  await until(async () => (await agentKeys(page)).includes("pin:loc-1"), "пін агента в «Агенті»");
  await sleep(1200);
  assert.equal(await page.locator('.cv-notice[data-notice="cmt-news"]').count(), 0, "давня відповідь стала новиною");
  assert.equal(await page.locator(".row-news").count(), 0, "стара відповідь із числом у дереві");
  assert.equal(await page.locator('#hud [data-act="comments"]').count(), 0, "кнопки C без команди нема");
});

test("17: повільний командний канал — поки він не прочитався, смуги «модуль не підтримує відповідей» не блимає", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      window.__bannerSeen = false;
      new MutationObserver(() => { if (document.querySelector("#cmt-panel .cmt-teamdown")) window.__bannerSeen = true; })
        .observe(document.body, { childList: true, subtree: true });
    });
  });
  let first = true;
  await page.route(`${env.memo.url}/c/**`, async (route) => {
    if (first && route.request().method() === "GET") { first = false; await sleep(2500); }
    await route.continue();
  });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний" });
  await openShell(env);
  await openPanel(page);
  await page.click('#cmt-panel .cmt-row[data-cid="team-1"] .ag-t');
  await page.waitForSelector('#cmt-panel .cmt-row[data-cid="team-1"] [data-act="cmtreply"]');
  assert.equal(await page.evaluate(() => window.__bannerSeen), false, "смуга «відповіді недоступні» блимнула, поки канал читався");
});

/* ── 18–25: Т-В20b — «Коментарі» у рядковому вигляді v6 (DВ10), DВ9 на «Макеті» ───────────────────────────────────────
 *   A (18) рядки, без вкладок, пін агента не в переліку, число = відкриті поточні командні  → `rows: true`, `teamOpenCount`
 *   B (19) `cmtrow`: клік вибирає й показує пін, повторний згортає; Enter/Пробіл; ↑/↓          → `BAR_ACTIONS.cmtrow`, keydown на `#cmt-panel`
 *   C (20) пошук: лупа → поле з фокусом; фільтр; Esc закриває й очищає; запит переживає знімок → `cmtsearch`, Esc, `focusout`
 *   D (21) «З попередніх ітерацій»: обидва адресати, «Перенести»                               → `teamSections.earlier`, `cmtcarry`
 *   E (22) DВ9 на «Макеті»: пін агента → «Агент» (картка `pin:<id>`), командний → «Коментарі»; і при відкритих «Коментарях»
 *   G (5)  тост про новий командний коментар → «Коментарі» + виділений рядок (тест 5 вище)
 *   H (23) інваріант видимості: кожен відкритий поточний коментар досяжний хоча б в одній панелі
 *   (24–25) дії рядка: закрити/повернути, правка, кошик                                         → `cmtres`/`cmtreopen`/`cmtedit`/`cmtdel`
 *   E/F на «Огляді» — `overview-comments.test.mjs` (D+E, M, X). */

const THREE = [
  { id: "team-1", author: "Колега", text: "Командний перший", seq: 2 },
  { id: "team-2", author: "Колега", text: "Командний другий", seq: 3, sel: "h1" },
];

test("18 (A): «Коментарі» — рядки v6: вкладок фільтра нема, пін агента не в переліку, командний є, число = відкриті поточні командні", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний", seq: 1 });
  for (const s of THREE) await seedTeam(env, s);
  await seedTeam(env, { id: "team-done", author: "Колега", text: "Закритий командний", seq: 4, status: "resolved" });
  await openShell(env);
  await openPanel(page);
  await until(async () => JSON.stringify(await sortedRows(page)) === '["team-1","team-2"]', "лише відкриті поточні командні рядки (піна агента й закритого нема)");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtfilter"], #cmt-panel .cmt-filter').count(), 0, "вкладки фільтра лишились");
  assert.equal(await page.locator("#cmt-panel .cmt-card").count(), 0, "старі картки замість рядків");
  assert.equal(await page.locator('#cmt-panel [data-cid="loc-1"]').count(), 0, "локальний пін поточної ітерації в «Коментарях»");
  assert.equal(await page.locator('#cmt-panel .ag-fold[data-val="closed"] b').textContent(), "1", "закритий командний — у складеній секції");
  assert.equal(await islBadge(page), String(await page.locator("#cmt-panel .cmt-row.s-open").count()), "число на кнопці ≠ відкритих рядків панелі");
  assert.equal(await islBadge(page), "2", "локальний пін не мусить рахуватись у «Коментарях»");
  assert.ok((await agentKeys(page)).includes("pin:loc-1"), "пін агента має бути досяжний в «Агенті»");
});

test("19 (B): cmtrow — клік вибирає рядок і показує пін, повторний згортає; Enter/Пробіл те саме; ↓/↑ ходять між рядками", async (t) => {
  const env = await boot(t);
  const { page } = env;
  for (const s of THREE) await seedTeam(env, s);
  const frame = await openShell(env);
  await openPanel(page);
  await until(async () => (await rowIds(page)).length === 2, "два рядки");
  await frame.evaluate(() => { const L = window.CommentLayer; window.__foc = []; const o = L.focus.bind(L); L.focus = (id) => { window.__foc.push(id); return o(id); }; });
  const row = (id) => `#cmt-panel .cmt-row[data-cid="${id}"]`;

  await page.click(`${row("team-1")} .ag-t`);
  await until(async () => JSON.stringify(await onRows(page)) === '["team-1"]', "рядок вибрано й розгорнуто");
  assert.deepEqual(await frame.evaluate(() => window.__foc), ["team-1"], "клік по рядку не летить до піна");
  await page.click(`${row("team-1")} .ag-t`);
  await until(async () => (await onRows(page)).length === 0, "повторний клік згортає рядок");
  assert.deepEqual(await frame.evaluate(() => window.__foc), ["team-1"], "згортання не мусить знову летіти до піна");

  const ids = await rowIds(page);
  await page.focus(row(ids[0]));
  await page.keyboard.press("Enter");
  await until(async () => JSON.stringify(await onRows(page)) === JSON.stringify([ids[0]]), "Enter вибрав рядок");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.cid ?? null), ids[0], "фокус зліз із рядка після перемальовки");
  await page.keyboard.press(" ");
  await until(async () => (await onRows(page)).length === 0, "Пробіл згорнув рядок");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.cid ?? null), ids[1], "↓ не переніс фокус на наступний рядок");
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.cid ?? null), ids[0], "↑ не повернув фокус");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "панель закрилась від клавіш рядка");
});

test("20 (C): лупа відкриває #cmt-q з фокусом; набір фільтрує; Esc закриває й очищає (панель лишається); запит і каретка переживають новий знімок", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  for (const s of THREE) await seedTeam(env, s);
  await openShell(env);
  await openPanel(page);
  await until(async () => (await rowIds(page)).length === 2, "два рядки");
  assert.equal(await page.locator("#cmt-q").count(), 0, "поле пошуку відкрите до кліку по лупі");
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.waitForSelector("#cmt-q");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "cmt-q", "лупа не дала полю фокус");

  await page.fill("#cmt-q", "другий");
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-2"]', "набір фільтрує рядки");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "cmt-q", "фокус пропав із поля на перемальовці");
  await page.keyboard.press("Escape");
  await until(async () => (await page.locator("#cmt-q").count()) === 0, "Esc закриває поле");
  await until(async () => (await rowIds(page)).length === 2, "Esc очищає запит");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc у полі закрив усю панель");

  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.waitForSelector("#cmt-q");
  await page.evaluate(() => document.getElementById("cmt-q").blur());
  await until(async () => (await page.locator("#cmt-q").count()) === 0, "порожнє поле без фокуса закривається");

  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.fill("#cmt-q", "ком");
  await page.evaluate(() => document.getElementById("cmt-q").setSelectionRange(1, 2));
  await page.evaluate(() => document.getElementById("cmt-q").blur());
  await sleep(300);
  assert.equal(await page.locator("#cmt-q").count(), 1, "поле з непорожнім запитом закрилось без фокуса");
  await page.evaluate(() => { const q = document.getElementById("cmt-q"); q.focus(); q.setSelectionRange(1, 2); });
  memo.store.set(channelOf("fixture"), [...memo.store.get(channelOf("fixture")), pinRow(env, { id: "team-3", author: "Колега", text: "Командний третій", seq: 5, fp: memo.store.get(channelOf("fixture"))[0].fp })]);
  await until(async () => (await rowIds(page)).length === 3, "новий знімок дійшов до панелі", 8000);
  assert.deepEqual(await page.evaluate(() => { const q = document.getElementById("cmt-q"); return { a: document.activeElement?.id, v: q?.value, s: q?.selectionStart, e: q?.selectionEnd }; }),
    { a: "cmt-q", v: "ком", s: 1, e: 2 }, "запит, фокус чи каретка не пережили новий знімок");
});

test("21 (D): «З попередніх ітерацій» — відкриті піни обох адресатів, «Перенести» працює з неї", async (t) => {
  const env = await boot(t, { twoIt: true });
  const { page, memo } = env;
  await seedTeam(env, { id: "team-now", author: "Колега", text: "Командний поточний", seq: 3, it: "2" });
  await seedTeam(env, { id: "team-old", author: "Колега", text: "Командний старий", seq: 1, it: "1", sel: "h1" });
  await seedLocal(env, { id: "loc-old", author: "Фікстура", text: "Локальний старий", seq: 2, it: "1" });
  await openShell(env);
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-now"]', "поточні: лише командний");
  assert.equal(await page.locator('#cmt-panel .ag-fold[data-val="earlier"] b').textContent(), "2", "у складеній секції мають бути піни обох адресатів");
  await page.click('#cmt-panel .ag-fold[data-val="earlier"]');
  await until(async () => JSON.stringify(await sortedRows(page)) === '["loc-old","team-now","team-old"]', "розгорнуті ранні піни обох адресатів");
  assert.match(await page.textContent('#cmt-panel [data-cid="team-old"] [data-act="cmtcarry"]'), /Перенести в Іт\.2/);

  await rclick(page, '#cmt-panel [data-cid="team-old"] [data-act="cmtcarry"]');
  await until(() => (memo.store.get(channelOf("fixture")) ?? []).filter((c) => c.text === "Командний старий").length === 2, "копія командного піна в поточній ітерації");
  await until(async () => (await islBadge(page)) === "2", "число відкритих командних зросло");
  await rclick(page, '#cmt-panel [data-cid="loc-old"] [data-act="cmtcarry"]');
  await until(() => localList(env).filter((c) => c.text === "Локальний старий").length === 2, "копія локального піна");
  await until(async () => (await agentKeys(page)).filter((k) => k.startsWith("pin:")).length === 1, "копія піна агента зʼявилась в «Агенті»");
});

test("22 (E): DВ9 на «Макеті» — пін агента відкриває «Агент» з карткою pin:<id>, командний — «Коментарі» з рядком; і коли «Коментарі» вже відкриті", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний", seq: 1 });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2, sel: "[data-testid=subscribe]" });
  const frame = await openShell(env);
  const click = (aud) => frame.evaluate((a) => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(`.pin[data-aud="${a}"]`).click(), aud);
  await until(() => frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin").length >= 2), "два піни в рамці");
  const agentOn = () => page.evaluate(() => !document.getElementById("agent-panel").hidden);
  const cmtOn = () => page.evaluate(() => !document.getElementById("cmt-panel").hidden);

  await click("local");
  await until(agentOn, "клік по піну агента відкрив «Агент»");
  await page.waitForSelector('#agent-panel .ag-it.on[data-key="pin:loc-1"]');
  assert.equal(await cmtOn(), false, "«Коментарі» відкрились поруч з «Агентом»");

  await click("project");
  await until(cmtOn, "клік по командному піну відкрив «Коментарі»");
  await page.waitForSelector('#cmt-panel .cmt-row.on[data-cid="team-1"]');
  assert.equal(await agentOn(), false, "«Агент» лишився відкритим поруч з «Коментарями»");

  /* «Коментарі» відкриті зараз: клік по піну агента все одно веде в «Агент» (DВ9), а не лишає людину в «Коментарях». */
  await click("local");
  await until(agentOn, "при відкритих «Коментарях» пін агента не відкрив «Агент»");
  await page.waitForSelector('#agent-panel .ag-it.on[data-key="pin:loc-1"]');
  assert.equal(await cmtOn(), false);
});

test("23 (H): інваріант видимості — кожен відкритий поточний коментар досяжний хоча б в одній панелі («Коментарі» або «Агент»)", async (t) => {
  const env = await boot(t);
  const { page } = env;
  /* `POST /api/local-comments` переписує файл задачі цілком: обидва локальні піни — одним запитом. */
  const locs = [await pinRow(env, { id: "loc-1", author: "Фікстура", text: "Локальний один", seq: 1, fp: await fpOf(env, "holovna", "h1") }),
    pinRow(env, { id: "loc-2", author: "Фікстура", text: "Локальний два", seq: 2, fp: await fpOf(env, "holovna", "footer p") })];
  assert.ok((await fetch(`${env.url}/api/local-comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comments: locs }) })).ok);
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний недоручений", seq: 3 });
  await seedTeam(env, { id: "team-2", author: "Колега", text: "Командний доручений", seq: 4, sel: ".card:nth-child(2) h2", assignee: "claude" });
  await seedTeam(env, { id: "team-done", author: "Колега", text: "Закритий", seq: 5, status: "resolved" });
  const frame = await openShell(env);
  await openPanel(page);
  await until(async () => (await rowIds(page)).length === 2, "командні рядки");
  const snapOf = () => frame.evaluate(() => window.CommentLayer.snapshot().comments.map((c) => `${c.id}:${c.status}:${c.scope}:${c._aud ?? "-"}`).sort());
  const open = await until(async () => {
    const r = await frame.evaluate(() => window.CommentLayer.snapshot().comments.filter((c) => c.status === "open" && c.scope === "current").map((c) => c.id).sort());
    return r.length === 4 ? r : null;
  }, "чотири відкриті поточні коментарі в знімку").catch(async (e) => { throw new Error(`${e.message}; знімок: ${JSON.stringify(await snapOf())}`); });
  const inRows = new Set(await rowIds(page));
  const inAgent = new Set((await agentKeys(page)).map((k) => k.split(":").slice(1).join(":")));
  for (const id of open) assert.ok(inRows.has(id) || inAgent.has(id), `відкритий коментар ${id} недосяжний: рядки ${[...inRows]}, «Агент» ${[...inAgent]}`);
  assert.equal(inRows.has("loc-1"), false);
  assert.equal(inAgent.has("team-1"), false, "недоручений командний потрапив в «Агент»");
  assert.ok(inRows.has("team-2") && inAgent.has("team-2"), "доручений командний — в обох панелях (DВ7)");
});

test("24: рядок — «Закрити» переносить у складену секцію, «Повернути» вертає; число на кнопці йде за станом", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2 });
  await openShell(env);
  await openPanel(page);
  const row = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.waitForSelector(row);
  assert.equal(await islBadge(page), "1");
  await rclick(page, `${row} [data-act="cmtres"]`);
  await until(() => memoRow(env, "team-1")?.status === "resolved", "статус у memo");
  await page.waitForSelector('#cmt-panel .ag-fold[data-val="closed"]');
  assert.equal(await islBadge(page), null);
  await page.click('#cmt-panel .ag-fold[data-val="closed"]');
  await rclick(page, `${row} [data-act="cmtreopen"]`);
  await until(() => memoRow(env, "team-1")?.status === "open", "знову відкритий у memo");
  await until(async () => (await islBadge(page)) === "1", "число повернулось");
});

test("25: рядок — правка (чернетка переживає знімок, ⌘↵ зберігає) і кошик (питання на місці; Esc нічого не видаляє, «Видалити» видаляє)", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний", seq: 2 });
  const frame = await openShell(env);
  await openPanel(page);
  const row = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.waitForSelector(row);
  await rclick(page, `${row} [data-act="cmtedit"]`);
  await page.waitForSelector("#cmt-panel textarea.cmt-edit");
  await page.fill("#cmt-panel textarea.cmt-edit", "Командний, виправлений");
  await frame.evaluate(() => { window.CommentLayer.togglePins(); window.CommentLayer.togglePins(); });
  await sleep(400);
  assert.equal(await page.inputValue("#cmt-panel textarea.cmt-edit"), "Командний, виправлений", "чернетка загубилась на перемальовці");
  await page.click("#cmt-panel textarea.cmt-edit");
  await page.keyboard.press("ControlOrMeta+Enter");
  await until(() => memoRow(env, "team-1")?.text === "Командний, виправлений", "текст у memo");
  assert.equal(await page.locator("#cmt-panel textarea.cmt-edit").count(), 0);

  await rclick(page, `${row} [data-act="cmtdel"]`);
  await page.waitForSelector(`${row} .cmt-acts--cfm`);
  await page.keyboard.press("Escape");
  await until(async () => (await page.locator(`${row} .cmt-acts--cfm`).count()) === 0, "Esc зняв питання");
  assert.ok(memoRow(env, "team-1"), "Esc видалив");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1);
  await rclick(page, `${row} [data-act="cmtdel"]`);
  await page.click(`${row} .cfm-yes`);
  await until(() => !memoRow(env, "team-1"), "рядок видалено з memo");
});

/* ── 26–30: сценарії колишньої панелі карток (`comments-panel` 26–28, 33, 34), перенесені на командні рядки v6 ─────────────
 *   Раніше їх проганяли на ЛОКАЛЬНИХ пінах; тепер піни агента живуть в «Агенті» (DВ6), а гілка, питання «Видалити назавжди?»
 *   і поле відповіді — у рядку командного коментаря (вибраний рядок розгортає гілку). */
const teamIds = (env) => (env.memo.store.get(channelOf("fixture")) ?? []).map((c) => c.id).sort();
const repTexts = (page) => page.$$eval("#cmt-panel .cmt-reply .cmt-rtext", (els) => els.map((e) => e.textContent));
const asMe = (page) => page.addInitScript(() => { try { localStorage.setItem("comment-layer:user", "Я Тест"); } catch (e) { /* ні */ } });

test("26: відповідь у вибраному рядку — запис у memo; пошук за текстом відповіді; змінити свою, ⌘↵ друга, прибрати з питанням (Esc/«ні» лишають)", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await asMe(page);
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Для відповідей" });
  await openShell(env);
  await openPanel(page);
  const row = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.click(`${row} .ag-t`);
  await page.click(`${row} [data-act="cmtreply"]`);
  await page.waitForSelector("#cmt-panel .ds-reply__ta");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), true, "поле відповіді не отримало фокус");
  await page.fill("#cmt-panel .ds-reply__ta", "Перша відповідь");
  await page.click(`${row} [data-reply-act="send"]`);
  await until(async () => (await repTexts(page)).join() === "Перша відповідь", "відповідь у рядку");
  await until(() => (memoRow(env, "team-1")?.replies ?? []).some((r) => r.text === "Перша відповідь"), "відповідь у memo");

  /* пошук — і за текстом відповіді */
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.fill("#cmt-q", "Перша відпов");
  await until(async () => (await rowIds(page)).length === 1);
  await page.fill("#cmt-q", "нема-такого-слова");
  await until(async () => (await rowIds(page)).length === 0);
  await page.fill("#cmt-q", "");
  await until(async () => (await rowIds(page)).length === 1);
  await page.keyboard.press("Escape");

  /* змінити свою */
  await page.click(`${row} .cmt-reply [data-act="cmtredit"]`);
  await page.waitForSelector("#cmt-panel textarea.cmt-redit");
  await page.fill("#cmt-panel textarea.cmt-redit", "Змінена відповідь");
  await page.click(`${row} [data-act="cmtreditsave"]`);
  await until(async () => (await repTexts(page)).join() === "Змінена відповідь");
  assert.equal(await page.locator(`${row} .cmt-redited`).count(), 1, "нема позначки «змінено»");

  /* ⌘↵ у полі відповіді шле */
  await page.click("#cmt-panel .ds-reply__ta");
  await page.keyboard.type("Друга відповідь");
  await page.keyboard.press("ControlOrMeta+Enter");
  await until(async () => (await repTexts(page)).join("|") === "Змінена відповідь|Друга відповідь");

  /* прибрати: питання; «ні» і Esc нічого не прибирають; «так» прибирає */
  await page.click(`${row} .cmt-reply:first-child [data-act="cmtrdel"]`);
  await page.waitForSelector(`${row} [data-act="cmtrdelyes"]`);
  await page.click(`${row} [data-act="cmtrdelno"]`);
  await until(async () => (await page.locator(`${row} [data-act="cmtrdelyes"]`).count()) === 0);
  assert.equal((await repTexts(page)).length, 2, "«Скасувати» прибрало відповідь");
  await page.click(`${row} .cmt-reply:first-child [data-act="cmtrdel"]`);
  await page.waitForSelector(`${row} [data-act="cmtrdelyes"]`);
  await page.keyboard.press("Escape");
  await until(async () => (await page.locator(`${row} [data-act="cmtrdelyes"]`).count()) === 0);
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc при питанні закрив панель");
  assert.equal((await repTexts(page)).length, 2, "Esc прибрав відповідь");
  await page.click(`${row} .cmt-reply:first-child [data-act="cmtrdel"]`);
  await page.click(`${row} [data-act="cmtrdelyes"]`);
  await until(async () => (await repTexts(page)).join() === "Друга відповідь");
  await until(() => (memoRow(env, "team-1")?.replies ?? []).map((x) => x.text).join() === "Друга відповідь", "у memo лишилась друга");
});

test("27: закритий командний коментар — гілка без поля й без дій над відповідями", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Закритий", status: "resolved", replies: [{ id: "rep-1", author: "Колега Два", text: "Відповідь до закриття", ts: REPLY_TS }] });
  await openShell(env);
  await openPanel(page);
  await page.click('#cmt-panel .ag-fold[data-val="closed"]');
  const row = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.click(`${row} .ag-t`);
  await page.waitForSelector(`${row} .cmt-reply`);
  for (const sel of [".ds-reply", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
    assert.equal(await page.locator(`${row} ${sel}`).count(), 0, `у закритому є ${sel}`);
  }
});

test("28 (піни v2): поле відповіді ДС — у спокої закрите; фокус відкриває, каретка від кліку переживає це; Esc із чернеткою лише знімає фокус, у порожньому — закриває; «Надіслати» шле", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Для відповідей", replies: [{ id: "old", author: "Колега Два", text: "Давня", ts: "19.11.2026 10:00" }] });
  await openShell(env);
  await openPanel(page);
  const row = '#cmt-panel .cmt-row[data-cid="team-1"]';
  await page.click(`${row} .ag-t`);
  const field = `${row} .ds-reply`, ta = `${field} .ds-reply__ta`, send = `${field} [data-reply-act="send"]`;
  await page.waitForSelector(ta);
  assert.equal(await page.getAttribute(field, "data-open"), null, "поле відкрите ще до фокуса");
  await page.evaluate((s) => { const el = document.querySelector(s); el.value = "Дякую за"; el.dispatchEvent(new Event("input", { bubbles: true })); }, ta);
  const box = await page.locator(ta).boundingBox();
  await page.click(ta, { position: { x: box.width - 3, y: box.height - 3 } });
  assert.equal(await page.getAttribute(field, "data-open"), "", "фокус не відкрив поле");
  assert.equal(await page.isDisabled(send), false, "з чернеткою «Надіслати» вимкнена");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), true, "фокус втрачено");
  await page.keyboard.type(" все");
  assert.equal(await page.inputValue(ta), "Дякую за все", "каретка від кліку не пережила відкриття поля");
  await page.press(ta, "Escape");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), false, "Esc із чернеткою не зняв фокус");
  assert.equal(await page.inputValue(ta), "Дякую за все", "Esc із чернеткою стер її");
  assert.equal(await page.getAttribute(field, "data-open"), "", "чернетка тримає поле відкритим");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc у полі закрив панель");
  await page.fill(ta, "");
  await page.press(ta, "Escape");
  assert.equal(await page.getAttribute(field, "data-open"), null, "Esc у порожньому не закрив поле");
  await page.click(ta);
  await page.keyboard.type("Знову");
  await page.click(send);
  await until(() => (memoRow(env, "team-1")?.replies ?? []).some((x) => x.text === "Знову"), "відповідь у memo");
});

test("29: кошик у рядку — питання на місці; Esc / клік повз / «Скасувати» / клік у макет нічого не видаляють, «Видалити» видаляє; нативного вікна нема", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "d1", author: "Колега", text: "Видалити мене", seq: 2 });
  await seedTeam(env, { id: "d2", author: "Колега", text: "Лишитись мусить", seq: 3, sel: "h1" });
  const frame = await openShell(env);
  let dialogs = 0;
  page.on("dialog", (d) => { dialogs += 1; d.dismiss(); });
  await openPanel(page);
  const row = (id) => `#cmt-panel .cmt-row[data-cid="${id}"]`;
  await page.waitForSelector(row("d1"));
  const ask = async () => {
    await rclick(page, `${row("d1")} [data-act="cmtdel"]`);
    await page.waitForSelector(`${row("d1")} .cmt-acts--cfm .cfm`);
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cfm-no")), true, "фокус не на «Скасувати»");
    assert.equal(await page.locator("#cmt-panel .cfm").count(), 1, "питання не лише в одному рядку");
  };
  const both = () => assert.deepEqual(teamIds(env), ["d1", "d2"], "коментар видалено без підтвердження");
  const trashFocused = () => page.evaluate(() => { const a = document.activeElement; return a?.dataset?.act === "cmtdel" && a.dataset.val === "d1"; });
  await ask();
  await frame.evaluate(() => { window.CommentLayer.togglePins(); window.CommentLayer.togglePins(); });
  await sleep(500);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cfm-no")), true, "перемальовка панелі зняла фокус із «Скасувати»");
  assert.equal(await page.locator("#cmt-panel .cfm").count(), 1, "перемальовка зняла питання");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#cmt-panel .cfm", { state: "detached" });
  assert.equal(await trashFocused(), true, "після Esc фокус не на кошику рядка");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc закрив панель разом із питанням");
  both();
  await ask();
  await page.click(`${row("d2")} .ag-t`);
  await page.waitForSelector("#cmt-panel .cfm", { state: "detached" });
  both();
  await ask();
  await page.click("#cmt-panel .cfm-no");
  await page.waitForSelector("#cmt-panel .cfm", { state: "detached" });
  assert.equal(await trashFocused(), true, "після «Скасувати» фокус не на кошику рядка");
  both();
  await ask();
  await frame.click("h1");
  await page.waitForSelector("#cmt-panel .cfm", { state: "detached", timeout: 5000 });
  both();
  await ask();
  await page.click("#cmt-panel .cfm-yes");
  await until(() => teamIds(env).join() === "d2", "«Видалити» не дійшло до memo, або зникло зайве");
  await page.waitForSelector(row("d1"), { state: "detached" });
  assert.equal(dialogs, 0, "з'явилось нативне вікно браузера");
});

/* ── 30–34: ревʼю Т-В21 (І-1, І-2, М-2, М-5), бейдж із дорученим, марки в рядках ─────────────────────────────── */

test("30 (І-1, 0.42): команда впала — форма без перемикача, пін локальний; команда повернулась — перемикач «Агент / Коментарі» є, «Коментарі» → memo", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const adapter = `**/api/module-client/${MODULE}/adapter.js`;
  await page.route(adapter, (r) => r.abort("failed"));
  const frame = await openShell(env);
  await openPanel(page);
  await page.waitForSelector("#cmt-panel .cmt-teamdown", { timeout: 8000 });
  assert.equal(await frame.evaluate(() => window.CommentLayer._formAuds().length), 0, "шар без командного каналу має перемикач адресата");
  await addPin(frame, ".card:nth-child(5) p", "Локальний, поки команда лежить");
  await until(() => localList(env).some((c) => c.text === "Локальний, поки команда лежить"), "пін при падінні — локальний, у файлі задачі");
  /* Команда повернулась: рамку перезавантажено (новий документ → `ready`). */
  await page.unroute(adapter);
  await page.evaluate(() => document.getElementById("frame").contentWindow.location.reload());
  await until(async () => (await frame.evaluate(() => window.CommentLayer?._inited && window.CommentLayer._formAuds().length === 2).catch(() => false)), "перемикач адресата після повернення команди", 20000);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));
  await frame.click("h1");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [["local", "false"], ["project", "true"]], "після повернення команди перемикача нема, або (панель «Коментарі» відкрита, 0.42 доводка) не «Коментарі» типово");
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose .cancel").click());   // «Скасувати» — форма й чернетка зникають
  await frame.waitForFunction(`!${SHADOW}.querySelector('.compose textarea')`);
  await addPin(frame, "h1", "Команді після повернення", { aud: "project" });
  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Команді після повернення") ?? null, "пін після повернення командного — у memo");
  assert.equal("_aud" in row, false);
  assert.equal(localList(env).some((c) => c.text === "Команді після повернення"), false, "коментар «Коментарям» потрапив у файл задачі");
});

test("31 (І-2 + бейдж із дорученим): число на C = командні відкриті ВКЛЮЧНО з дорученими агенту (вони й в «Агенті»); відповідь агента на локальний пін «нового» на C не дає й «Коментарями» не «бачиться»; відповідь на командний — дає", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedLocal(env, { id: "loc-1", author: "Фікстура", text: "Локальний", seq: 1 });
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний доручений", seq: 2, assignee: "claude" });
  await seedTeam(env, { id: "team-2", author: "Колега", text: "Командний", seq: 3, sel: "h1" });
  await openShell(env);
  await baseReady(page);
  await until(async () => (await islBadge(page)) === "2", "число на C: обидва командні, доручений теж");
  await until(async () => (await agentKeys(page)).includes("team:team-1"), "доручений командний — картка в «Агенті»");
  assert.equal((await agentKeys(page)).includes("team:team-2"), false, "недоручений командний потрапив в «Агент»");
  assert.equal(await newCount(page), null);

  /* Відповідь агента на ЛОКАЛЬНИЙ пін: тост є, «нового» на C нема, «Коментарі» її не «бачать». */
  const rows = localList(env);
  rows.find((c) => c.id === "loc-1").replies = [{ id: "rep-agent", author: "Claude", agent: true, text: "Готово", ts: REPLY_TS }];
  writeFileSync(localFile(env), JSON.stringify(rows, null, 1));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForSelector('.cv-notice[data-notice="cmt-news"]', { timeout: 8000 });
  assert.equal(await newCount(page), null, "відповідь агента на локальний пін підняла «нове» на C");
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");
  await sleep(400);
  assert.equal((await seenText()).includes("rep-agent"), false, "відкриття «Коментарів» позначило відповідь агента «баченою»");
  await page.click('#hud [data-act="comments"]');                       // закрити C
  await page.waitForSelector("#cmt-panel", { state: "hidden" });

  /* Відповідь на КОМАНДНИЙ коментар — «нове» на C. */
  memoRow(env, "team-2").replies = [{ id: "rep-team", author: "Колега Два", text: "Чужа відповідь", ts: REPLY_TS }];
  await until(async () => (await newCount(page)) === "1", "відповідь на командний коментар — «нове» на C (лише вона, не відповідь агента)", 8000);
  assert.equal((await seenText()).includes("rep-agent"), false);
  /* Розгорнута картка піна в «Агенті» гасить відповідь агента — і лишає командну «нову». */
  await page.click('#hud [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.locator('#agent-panel .ag-it[data-key="pin:loc-1"]').click();
  await until(async () => (await seenText()).includes("rep-agent"), "розгортання картки в «Агенті» не гасить відповідь агента", 8000);
  assert.equal(await newCount(page), "1", "відповідь на командний коментар перестала бути «новою»");
});

test("32 (рядки й марки): доручений командний рядок несе позначку «з AI» з ЖИВОЮ маркою; 50 перемальовок не множать марок", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-1", author: "Колега", text: "Командний доручений", seq: 2, assignee: "claude" });
  await seedTeam(env, { id: "team-2", author: "Колега", text: "Командний", seq: 3, sel: "h1" });
  const frame = await openShell(env);
  await openPanel(page);
  await until(async () => JSON.stringify(await sortedRows(page)) === '["team-1","team-2"]', "обидва командні рядки");
  const withMark = '#cmt-panel .cmt-row[data-cid="team-1"] .ag-with svg.am';
  await page.waitForSelector(withMark, { timeout: 8000 });
  assert.equal(await page.locator('#cmt-panel .cmt-row[data-cid="team-2"] .ag-with').count(), 0, "недоручений рядок має позначку «з AI»");
  const marks = () => page.evaluate(() => ({ cmt: document.querySelectorAll("#cmt-panel svg.am").length, all: document.querySelectorAll("svg.am").length }));
  const first = await marks();
  assert.ok(first.cmt >= 1);
  for (let i = 0; i < 25; i++) await frame.evaluate(() => { window.CommentLayer.togglePins(); window.CommentLayer.togglePins(); });   // 50 перемальовок панелі
  await sleep(500);
  assert.deepEqual(await marks(), first, "число марок виросло після перемальовок (витік, або слоти не пересаджуються)");
  await page.waitForSelector(withMark);
});

const earlierEnv = async (t) => {
  const env = await boot(t, { twoIt: true });
  await seedTeam(env, { id: "team-now", author: "Колега", text: "Командний поточний", seq: 3, it: "2" });
  await seedTeam(env, { id: "team-old", author: "Колега", text: "Командний старий", seq: 1, it: "1", sel: "h1" });
  await openShell(env);
  await openPanel(env.page);
  await until(async () => JSON.stringify(await rowIds(env.page)) === '["team-now"]', "поточні: лише командний поточний");
  return env;
};

test("33 (М-5): клік по рядку ранньої ітерації лише вибирає й розгортає його на місці — оболонка лишається на поточній ітерації; дії рядка доступні", async (t) => {
  const { page } = await earlierEnv(t);
  await page.click('#cmt-panel .ag-fold[data-val="earlier"]');
  await until(async () => JSON.stringify(await sortedRows(page)) === '["team-now","team-old"]', "розгорнуті ранні");
  const hash0 = await page.evaluate(() => location.hash);
  const src0 = await page.evaluate(() => document.getElementById("frame").src);
  await page.click('#cmt-panel .cmt-row[data-cid="team-old"] .ag-t');
  await until(async () => JSON.stringify(await onRows(page)) === '["team-old"]', "рядок не вибрано й не розгорнуто");
  await sleep(700);                                                     // політ до старої ітерації (якщо він є) перемкнув би адресу
  assert.equal(await page.evaluate(() => location.hash), hash0, "клік по ранньому рядку перекинув оболонку на іншу ітерацію");
  assert.equal(await page.evaluate(() => document.getElementById("frame").src), src0, "рамка «Макета» перейшла на стару ітерацію");
  assert.equal(await page.locator('#cmt-panel .cmt-row[data-cid="team-old"] [data-act="cmtcarry"]').count(), 1, "«Перенести» недоступне в розгорнутому ранньому рядку");
  await page.click('#cmt-panel .cmt-row[data-cid="team-old"] .ag-t');   // повторний клік згортає
  await until(async () => (await onRows(page)).length === 0, "повторний клік не згортає");
  await page.click('#cmt-panel .cmt-row[data-cid="team-now"] .ag-t');   // поточний — як раніше: вибір (політ до піна в тій самій ітерації)
  await until(async () => JSON.stringify(await onRows(page)) === '["team-now"]', "рядок поточної ітерації не вибрано");
});

test("34 (М-2): порожній відкритий пошук не «ковтає» перший клік по рядку; після кліку порожній пошук без фокуса закривається", async (t) => {
  const env = await boot(t);
  const { page } = env;
  for (const s of THREE) await seedTeam(env, s);
  await openShell(env);
  await openPanel(page);
  await until(async () => (await rowIds(page)).length === 2, "два рядки");
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.waitForSelector("#cmt-q");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "cmt-q");
  await page.click('#cmt-panel .cmt-row[data-cid="team-2"] .ag-t');       // ПЕРШИЙ клік: фокус іде з порожнього поля на `pointerdown`
  await until(async () => JSON.stringify(await onRows(page)) === '["team-2"]', "перший клік по рядку пропав (перемальовка пошуку замінила вузол під натисканням)");
  await until(async () => (await page.locator("#cmt-q").count()) === 0, "порожній пошук без фокуса лишився відкритим після кліку");
});

/* ── 35: дії рядка не налазять на заголовок (Т-В22, полірування) ─────────────────────────────────── */

const LONG = "Це довгий коментар до кнопки, який займає кілька рядків у панелі й не мусить ховатись під діями рядка";
/** Наводимо на рядок і міряємо: заголовок (висота), блок дій (межі, фон), кнопку «Перенести» (ширина). */
async function rowGeo(page, sel) {
  await page.mouse.move(5, 5);
  const base = await page.evaluate((s) => document.querySelector(`${s} .ag-t`).getBoundingClientRect().height, sel);
  await page.hover(sel);
  return page.evaluate(([s, base0]) => {
    const row = document.querySelector(s), a = row.querySelector(".ag-act"), c = a.querySelector(".cmt-act");
    const rr = row.getBoundingClientRect(), ar = a.getBoundingClientRect();
    return { reflow: row.querySelector(".ag-t").getBoundingClientRect().height - base0, inside: ar.left >= rr.left && ar.right <= rr.right + 0.5,
      fade: getComputedStyle(a).backgroundImage, carryW: c ? c.getBoundingClientRect().width : 0, rowW: rr.width, actH: ar.height, rowH: rr.height };
  }, [sel, base]);
}
test("35: дії рядка при наведенні — заголовок не переламується (висота та сама), блок дій лишається в межах рядка, під ним текст гасне градієнтом, «Перенести» не ширше за пів рядка; на типовій ширині панелі й на 340 px", async (t) => {
  const env = await boot(t, { twoIt: true });
  const { page } = env;
  await seedTeam(env, { id: "team-now", author: "Колега", text: LONG, seq: 3, it: "2" });
  await seedTeam(env, { id: "team-old", author: "Колега", text: LONG, seq: 1, it: "1", sel: "h1" });
  await openShell(env);
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === '["team-now"]', "поточні");
  await page.click('#cmt-panel .ag-fold[data-val="earlier"]');
  await until(async () => JSON.stringify(await sortedRows(page)) === '["team-now","team-old"]', "розгорнуті ранні");
  for (const w of [null, 340]) {
    if (w) await page.evaluate((n) => document.documentElement.style.setProperty("--insp-w", `${n}px`), w);
    for (const id of ["team-now", "team-old"]) {
      const g = await rowGeo(page, `#cmt-panel .cmt-row[data-cid="${id}"]`);
      const what = `${id} @${w ?? "типова"}`;
      assert.equal(g.reflow, 0, `${what}: заголовок переломився від появи дій`);
      assert.equal(g.inside, true, `${what}: дії вилізли за рядок`);
      assert.match(g.fade, /linear-gradient/, `${what}: під діями нема плавного гасіння — текст обривається об кнопки`);
      assert.ok(g.actH >= g.rowH - 1, `${what}: підкладка дій не на всю висоту рядка — нижній рядок заголовка стирчить із-під кнопок`);
      assert.equal(await page.evaluate(([r]) => { const t = document.querySelector(`${r} .ag-t`).getBoundingClientRect(), a = document.querySelector(`${r} .ag-act`).getBoundingClientRect(), e = document.elementFromPoint(a.left + 8, t.top + 6); return !!e && !!e.closest(`${r} .ag-t,${r} .ag-hd`); }, [`#cmt-panel .cmt-row[data-cid="${id}"]`]), true, `${what}: підкладка дій перехоплює клік по заголовку`);
      if (g.carryW) assert.ok(g.carryW <= g.rowW / 2, `${what}: «Перенести» ${g.carryW}px — ширше за пів рядка`);
    }
  }
});

test("36 (піни B): вибраний рядок — гілка й поле відповіді на всю ширину рядка під плиткою й заголовком; кнопки поля не обрізані; дії лишаються на рядку заголовка", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await seedTeam(env, { id: "team-w", author: "Колега", text: "Широка гілка", replies: [{ id: "old", author: "Колега Два", text: "Давня відповідь", ts: "19.11.2026 10:00" }] });
  await openShell(env);
  await openPanel(page);
  const row = '#cmt-panel .cmt-row[data-cid="team-w"]';
  await page.click(`${row} .ag-t`);
  const ta = `${row} .ds-reply .ds-reply__ta`;
  await page.waitForSelector(ta);
  await page.click(ta);
  await sleep(300);
  const g = await page.evaluate((r) => {
    const q = (s) => document.querySelector(`${r} ${s}`), rect = (e) => e.getBoundingClientRect();
    const row = document.querySelector(r), cs = getComputedStyle(row), rr = rect(row);
    const inner = rr.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const field = rect(q(".ds-reply")), hd = rect(q(".ag-hd")), act = rect(q(".ag-act"));
    const btns = [...document.querySelectorAll(`${r} .ds-reply__foot button`)].map((b) => ({ r: rect(b), clip: b.scrollWidth > b.clientWidth }));
    const bar = q(".ds-reply__bar");
    return { barOver: bar.scrollWidth - bar.clientWidth, hint: !!q(".ds-reply__hint"), inner, fieldW: field.width, fieldL: field.left, fieldR: field.right, rowR: rr.right - parseFloat(cs.paddingRight),
      btns, hdTop: hd.top, hdBottom: hd.bottom, actTop: act.top, actBottom: act.bottom, tileL: rect(q(".ag-ic")).left, hdL: hd.left };
  }, row);
  assert.ok(g.fieldW >= g.inner * 0.85, `поле відповіді ${Math.round(g.fieldW)}px — вужче за 85% ширини рядка (${Math.round(g.inner)}px): гілку стискають дії`);
  assert.ok(g.fieldR <= g.rowR + 1, "поле виходить за правий край рядка");
  assert.ok(g.btns.length >= 2, "у полі нема кнопок «Скасувати» / «Надіслати»");
  for (const b of g.btns) {
    assert.ok(b.r.left >= g.fieldL - 1 && b.r.right <= g.fieldR + 1, "кнопка поля вилізла за рамку поля");
    assert.equal(b.clip, false, "підпис кнопки поля обрізано");
  }
  assert.ok(g.barOver <= 0, `низ поля відповіді не вміщається по ширині на ${Math.round(g.barOver)}px — кнопки обрізані`);
  assert.equal(g.hint, false, "підказки «⌘↵» під полем нема (рішення власника 04.12.2026)");
  assert.ok(Math.abs(g.btns[0].r.top - g.btns[1].r.top) < 1 && g.btns[0].r.right <= g.btns[1].r.left, "«Скасувати» й «Надіслати» — в одному ряду, «Надіслати» праворуч");
  assert.ok(g.actTop >= g.hdTop - 4 && g.actTop < g.hdBottom, "дії зійшли з рядка заголовка");
  assert.ok(g.hdL > g.tileL, "заголовок не правіше за плитку");
});

guardRealDeai("g: справжній ~/.deai не зʼявився і не змінився (ізоляція живих тестів)");
