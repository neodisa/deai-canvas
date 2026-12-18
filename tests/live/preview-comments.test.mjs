/**
 * Командні коментарі в ОПУБЛІКОВАНОМУ превʼю (0.32.0, етап Ж, Task 3) — живе проведення на ЗІБРАНОМУ `publish/`, який лежить
 * під статичним сервером (так він лежить у Vercel: один origin, без сервера інструмента).
 *
 * Збірка — справжня: сервер у тимчасовій «машині», простір `mod` з модулем `memo-comments` (фікстура
 * `tests/fixtures/modules/memo-comments/`), `POST /api/publish`. Сервіс коментарів — найменший `memo` (`_memo.mjs`, лише
 * 127.0.0.1): ні справжнього Supabase, ні мережі (`context.route` рве все, що не локальне; CDN `html2canvas` підмінено порожнім
 * скриптом). Допоміжний `outside` мусить бути порожнім у кінці кожного тесту.
 *
 * Мапа «перевірка → запобіжник → що станеться, якщо його прибрати»:
 *   1 кнопка смуги і C        — `island.comments = true` в `open()` лише з `manifest.comments`; `EXT_ACTIONS.comments`; клавіша C у
 *                            `wire()`. Панель — рядки оболонки (`rows: true, preview: true`, рішення власника 04.12.2026, варіант A).
 *                            Закриті — без дій: `PREVIEW_ACTIONS.closed = []` у `ext-comments.js`.
 *   2 імʼя перед першим    — `ensureName()` у `setAdding`: прибери виклик — коментатор сам спитає `prompt()` чи підпише «Anonymous».
 *   3 чужий коментар       — `st.isOwn`/`PREVIEW_ACTIONS.own` у `paint`: без них чужа картка отримала б «Редагувати/Видалити».
 *   4 змінити/видалити своє — `actions.cmtedit/cmtdelyes` + `ownGuard`; `host.onAdd` у коментаторі (без нього id нікуди не пишеться).
 *   5 prompt ніколи        — `host.userName` у `PREVIEW_HOST_ARG` + гілка `getUser` у коментаторі.
 *   6 перехід рамки        — `cmt.dropFrame()` в `apply()` і `cmt.onFrameLoad()` у слухачі `load`.
 *   7 без особи машини     — `PREVIEW_HOST_ARG` не має `defaultUser`.
 *   8 збірка без коментарів — `man.comments` у `open()`.
 *  29 рядки, як в оболонці  — `attachCommentRows` (`comments-rows.js`) у `createExtComments`, дії `cmtrow`/`cmtsearch`.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { startMemo } from "./_memo.mjs";
import { ANCHOR, t45Task } from "./_t45-fixture.mjs";
import { VIEW, guardRealDeai, postJson, sleep, stop } from "./_spaces-kit.mjs";
import { startServer } from "./fixture.mjs";

const PORT_BASE = 30000;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULES_DIR = path.join(ROOT, "tests", "fixtures", "modules");
const MODULE = "memo-comments";
const SPACE = "mod";
const TASK = "fixture";
const CHANNEL = `deai/${SPACE}/${TASK}`;
const TOKEN = "TOKEN-PRIVATE-do-not-leak";
const PUBKEY = "PUBKEY-public-ok";
const PW = "1100";
const OWN_KEY = `dc-own:${CHANNEL}`;
const USER_KEY = "comment-layer:user";
const PAGE_HASH = `#p=${encodeURIComponent("it1/holovna")}`;

function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}

const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};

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

/** Статика на вільному порту — так само, як `publish/` лежить у Vercel. */
async function staticServer(root, port) {
  const child = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", root], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(`${base}/manifest.json`)).ok) return { child, base }; } catch { /* ще не піднявся */ }
    await sleep(250);
  }
  child.kill();
  throw new Error("статичний сервер превʼю не піднявся");
}

let browser;
const shots = process.env.ZH_SHOTS_DIR;
test.before(async () => {
  browser = await chromium.launch();
  if (shots) mkdirSync(shots, { recursive: true });
});
test.after(async () => { await browser?.close(); });
const OUTSIDE = [];
const STUBBED = [];
const CDN = "cdn.jsdelivr.net";

/** Копія фікстурних модулів, де адаптер НЕ оголошує `supportsReplies` (старий модуль без відповідей) — справжня збірка, не підміна в сторінці. */
function modulesWithoutReplies() {
  const dir = mkdtempSync(path.join(tmpdir(), "dc-noreplies-"));
  cpSync(MODULES_DIR, dir, { recursive: true });
  const f = path.join(dir, MODULE, "adapter.js");
  const src = readFileSync(f, "utf8");
  const out = src.replace(/^\s*supportsReplies: true,.*\n/m, "");
  assert.notEqual(out, src, "у фікстурі нема рядка supportsReplies — нічого вилучати");
  writeFileSync(f, out);
  return dir;
}

/** Сервер + memo + збірка превʼю (`enable` — чи є в просторі модуль коментарів) + статика над `publish/`. */
async function boot(t, { enable = true, port = 0, noReplies = false } = {}) {
  const memo = await startMemo();
  t.after(() => memo.close());
  const modulesDir = noReplies ? modulesWithoutReplies() : null;
  if (modulesDir) t.after(() => rmSync(modulesDir, { recursive: true, force: true }));   // тимчасова копія модулів — лише наша
  const task = t45Task();
  const server = await startServer(null, {
    portBase: PORT_BASE + port, spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: { [TASK]: { dir: task.dir, title: "Задача" } } }],
    env: { DEAI_EXTRA_MODULES: noReplies ? modulesDir : MODULES_DIR, PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  t.after(() => stop(server.child));
  if (enable) {
    const en = await (await postJson(server.url, "/api/module-enable", {
      space: SPACE, id: MODULE, settings: { endpoint: memo.url }, secrets: { token: TOKEN, pubkey: PUBKEY },
    })).json();
    assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  }
  const res = await postJson(server.url, "/api/publish", {});
  const body = await res.json();
  assert.equal(res.status, 200, `POST /api/publish: ${JSON.stringify(body)}`);
  const out = path.join(server.home, "deai-published", SPACE, TASK);
  const stat = await staticServer(out, PORT_BASE + port + 200);
  t.after(() => stat.child.kill());
  return { ...server, memo, out, base: stat.base, task };
}

/** Посіяти коментарі в memo: відбиток кнопки рахує справжній `CommentLayerAnchor` у bare-сторінці. */
async function seed(env, rows) {
  const ctx = await browser.newContext({ viewport: VIEW });
  const bare = await ctx.newPage();
  await bare.goto(`${env.url}/commented?it=it1&page=holovna&bare=1`);
  await bare.addScriptTag({ content: ANCHOR });
  const fp = await bare.evaluate(() => window.CommentLayerAnchor.fingerprint(
    document.querySelector("[data-testid=subscribe]"), document.body));
  await ctx.close();
  const out = rows.map((r, i) => ({
    id: r.id, author: r.author, text: r.text, status: r.status || "open", fp, htmlSnapshot: null, bornV: 1,
    ts: "19.11.2026 12:00", ...(r.extra || {}),
    meta: { url: `${env.url}/commented?it=it1&page=holovna&ch=project`, route: "/commented", version: "1/holovna",
            iteration: "1", viewport: { w: 1280, h: 900 }, seq: i + 1 },
  }));
  env.memo.store.set(CHANNEL, out);
  return out;
}

const SEED = [
  { id: "seed-open", author: "Олена", text: "Кнопка зливається з фоном" },
  { id: "seed-open-2", author: "Марко", text: "Заголовок задовгий" },
  { id: "seed-closed", author: "Олена", text: "Вирівняйте відступи", status: "resolved", extra: { resolvedV: 2, resolveReason: "Кнопку збільшено" } },
];

/** Вхід у превʼю: збірка модуля публікації — без воріт (`gate_pw=None`), збірка ЛІГИ — з паролем; пускаємо за тим, що є. */
async function enter(page, env) {
  await page.goto(`${env.base}/${PAGE_HASH}`);
  await page.locator("#agpass, #bar .bar").first().waitFor({ state: "attached" });
  if (await page.locator("#agpass").count()) {
    await page.fill("#agpass", PW);
    await page.click("#authform button");
  }
  await page.locator("#bar .bar").waitFor();
}

/** Новий контекст браузера: нічого, крім локального, не пускає; CDN `html2canvas` — порожній скрипт; `prompt` — кидає й рахує. */
async function openPreview(env, t, { promptStub = true, init = null, initArg = null, early = false } = {}) {
  const ctx = await browser.newContext({ viewport: VIEW });
  t.after(() => ctx.close());
  const outside = [];
  /* `html2canvas` шару коментатора — єдине, що просять поза машиною; його ПІДМІНЕНО порожнім скриптом (на мережу не виходить). */
  ctx.on("request", (r) => {
    if (isLocal(r.url())) return;
    if (new URL(r.url()).hostname === CDN) { STUBBED.push(r.url()); return; }
    outside.push(r.url()); OUTSIDE.push(r.url());
  });
  await ctx.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  if (promptStub) {
    /* У КОЖНОМУ вікні й КОЖНІЙ рамці: виклик записується й кидає, тож «prompt() не кликали» — це й факт, і відсутність падіння. */
    await ctx.addInitScript(() => {
      window.__prompts = [];
      window.prompt = (...a) => { window.__prompts.push(a); throw new Error("prompt() is not supported"); };
    });
  }
  if (init) await ctx.addInitScript(init, initArg);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await enter(page, env);
  if (early) return { ctx, page, outside, errors };
  const frame = await until(() => page.frames().find((f) => /\/it1\/holovna\/index\.html$/.test(f.url())) ?? null, "рамка макета");
  await frame.waitForLoadState("load");
  await until(() => frame.evaluate(() => !!(window.CommentLayer && window.CommentLayer._inited)).catch(() => false), "коментатор у рамці");
  return { ctx, page, frame, outside, errors };
}

const panelOpen = (page) => page.evaluate(() => { const p = document.getElementById("cmt-panel"); return !!p && !p.hidden; });
/** Рядки панелі (як у «Коментарях» оболонки): `acts` — кнопки смуги дій рядка (не відповідей), `tone` — клас бульбашки номера. */
const rows = (page) => page.evaluate(() => [...document.querySelectorAll("#cmt-panel .cmt-row")].map((r) => ({
  id: r.dataset.cid, who: r.querySelector(".ag-w")?.textContent, text: r.querySelector(".ag-t")?.textContent,
  acts: [...r.querySelectorAll(":scope > .ag-act [data-act]")].map((b) => b.dataset.act), on: r.classList.contains("on"),
  closed: r.classList.contains("s-done"), tone: r.querySelector(".ag-ic .ds-bubble")?.className ?? null,
})));
const rowSel = (cid) => `#cmt-panel .cmt-row[data-cid="${cid}"]`;
/** Кнопка смуги дій рядка: смуга видна над рядком (`:hover`), як в оболонці. */
const rclick = async (page, cid, act) => { await page.hover(rowSel(cid)); await page.click(`${rowSel(cid)} > .ag-act [data-act="${act}"]`); };
/** Відкрити панель клавішею C. Без імені перше відкриття саме питає його (рішення власника 04.12.2026): `name` — ввести й «Зберегти»
 *  (додавання вмикається); без `name` — «Скасувати» (панель лише читає; до перезавантаження відкриття більше не питає). Повертає, чи питали. */
async function openPanel(page, { name } = {}) {
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true, "C не відкрила панель");
  const dlg = page.locator(".cv-ask--form");
  if (!(await dlg.count())) return false;
  if (name) await page.fill('.cv-ask--form input[name="name"]', name);
  await page.click(`.cv-ask--form button[data-a="${name ? "ok" : "cancel"}"]`);
  await dlg.waitFor({ state: "detached" });
  return true;
}
/** Вибрати рядок (клік по тексту, як в оболонці); вибраний не чіпаємо — повторний клік згорнув би. Повертає локатор рядка. */
const openRow = async (page, cid) => {
  if (!(await panelOpen(page))) await openPanel(page);
  const row = page.locator(rowSel(cid));
  await row.waitFor();
  if (!(await row.evaluate((r) => r.classList.contains("on")))) await row.locator(".ag-t").click();
  await page.locator(`${rowSel(cid)}.on`).waitFor();
  return row;
};
const dsFocused = (page, cid) => page.evaluate((id) => document.activeElement?.matches(`.ds-reply[data-reply-for="${id}"] .ds-reply__ta`) ?? false, cid);
const ls = (page, k) => page.evaluate((key) => { try { return localStorage.getItem(key); } catch { return "THROWS"; } }, k);
const prompts = async (o) => ({ shell: await o.page.evaluate(() => window.__prompts), frame: await o.frame.evaluate(() => window.__prompts) });

/** Додати коментар: панель (без імені відкриття саме питає його й вмикає додавання) або «+» → (ім'я) → клік по заголовку в рамці →
 *  текст → «Comment». Повертає рядок memo. */
async function addComment(o, env, text, { name = "Тест", expectDialog = true } = {}) {
  const { page, frame } = o;
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  if (!(await panelOpen(page))) await openPanel(page, { name });
  if ((await add.getAttribute("aria-pressed")) !== "true") {
    await add.click();
    if (expectDialog) {
      await page.locator(".cv-ask--form").waitFor();
      await page.fill('.cv-ask--form input[name="name"]', name);
      await page.click('.cv-ask--form button[data-a="ok"]');
      await page.locator(".cv-ask--form").waitFor({ state: "detached" });
    }
  }
  await until(() => frame.evaluate(() => !!window.CommentLayer.commentMode), "режим додавання в рамці");
  await frame.locator("h1").click();
  const ta = frame.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  await ta.fill(text);
  await frame.locator("[data-comment-layer] .compose .save").click();
  return until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.text === text) ?? null, `коментар «${text}» у сервісі`);
}

test("1: після входу в смузі «Коментарі» з числом відкритих; C відкриває панель рядків; закриті — згорнуті, бульбашка «done», без дій", async (t) => {
  const env = await boot(t, { port: 0 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page } = o;

  const btn = page.locator('#bar [data-act="comments"]');
  await btn.waitFor();
  assert.equal(await btn.locator(".isl-count").textContent(), "2", "число відкритих на кнопці");
  assert.equal(await panelOpen(page), false, "панель відкрита до натискання");
  await openPanel(page);
  assert.equal(await btn.getAttribute("aria-pressed"), "true");
  const open = await until(async () => { const c = await rows(page); return c.length === 2 ? c : null; }, "два відкриті рядки");
  assert.deepEqual(open.map((c) => c.id).sort(), ["seed-open", "seed-open-2"]);
  assert.ok(open.every((r) => /^ds-bubble$/.test(r.tone)), "номер відкритого — бульбашка ДС «paper»");
  assert.equal(await page.locator("#cmt-panel .cmt-card, #cmt-panel .cmt-filter, #cmt-panel .cmt-search").count(), 0, "карток і поля пошуку під шапкою нема");

  // закриті — у згорнутому розділі «Закриті»
  const fold = page.locator('#cmt-panel [data-act="cmtsec"][data-val="closed"]');
  assert.match(await fold.textContent(), /^Закриті1$/);
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert.equal((await rows(page)).length, 2, "закриті видно до розгортання");
  await fold.click();
  const closed = (await rows(page)).find((c) => c.id === "seed-closed");
  assert.ok(closed, "закритий рядок не розгорнувся");
  assert.equal(closed.closed, true);
  assert.match(closed.tone, /ds-bubble--done/);
  assert.deepEqual(closed.acts, [], "закритий рядок має дії");
  assert.equal(await page.locator(`${rowSel("seed-closed")} > .ag-act`).count(), 0, "порожня смуга дій у закритому");
  if (shots) await page.screenshot({ path: path.join(shots, "cmt.png") });

  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), false, "друга C не закрила панель");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, [], "запити за межі машини");
});

test("2: імені нема — перше відкриття панелі одразу питає імʼя (рішення власника 04.12.2026); «Скасувати» — лише читання, відкриття більше не питає, «+» питає; порожнє не приймає; «Зберегти» — свій рядок із «Змінити»/«Видалити»", async (t) => {
  const env = await boot(t, { port: 1000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page, frame } = o;

  // відкриття панелі без імені одразу питає його
  await page.keyboard.press("c");
  const dlg = page.locator(".cv-ask--form");
  await dlg.waitFor();
  assert.equal(await panelOpen(page), true, "діалог імені без панелі");
  assert.match(await dlg.innerText(), /Як вас підписати в коментарях\?/);
  assert.equal(await dlg.locator("input").count(), 1, "у діалозі одне поле");
  assert.deepEqual(await dlg.locator("button").allTextContents(), ["Скасувати", "Зберегти"]);
  if (shots) await page.screenshot({ path: path.join(shots, "name.png") });

  // «Скасувати»: панель лишається й лише читає, імʼя не записано
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await dlg.waitFor({ state: "detached" });
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  assert.equal(await panelOpen(page), true, "«Скасувати» закрило панель");
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), false, "скасування увімкнуло додавання");
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  assert.equal(await ls(page, USER_KEY), null, "скасування записало імʼя");
  // закрити й відкрити: після «Скасувати» відкриття вже не питає (до перезавантаження сторінки)
  await page.keyboard.press("c");
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true);
  await sleep(300);
  assert.equal(await dlg.count(), 0, "відкриття спитало імʼя вдруге після «Скасувати»");
  assert.equal(await add.getAttribute("aria-pressed"), "false");

  // «+» питає; порожнє імʼя діалог не приймає
  await add.click();
  await dlg.waitFor();
  await page.click('.cv-ask--form button[data-a="ok"]');
  assert.equal(await dlg.count(), 1, "діалог закрився з порожнім імʼям");
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), false);
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await dlg.waitFor({ state: "detached" });

  // «Зберегти»: імʼя записано, додавання ввімкнене, коментар збережено
  const row = await addComment(o, env, "Мій перший коментар", { name: "Тест Тестович" });
  assert.equal(row.author, "Тест Тестович");
  assert.equal(await ls(page, USER_KEY), "Тест Тестович");
  assert.ok(JSON.parse(await ls(page, OWN_KEY)).includes(row.id), "id створеного коментаря не записано як «мій»");
  const mine = await until(async () => (await rows(page)).find((c) => c.id === row.id) ?? null, "свій рядок у панелі");
  assert.deepEqual(mine.acts, ["cmtedit", "cmtdel"], "свій рядок: Змінити/Видалити, без «Закрити»");

  // другий раз — без діалогу
  if (await add.getAttribute("aria-pressed") === "true") await add.click();
  await until(async () => (await add.getAttribute("aria-pressed")) === "false", "додавання вимкнено");
  await add.click();
  await sleep(500);
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя спитали вдруге");
  await until(async () => (await add.getAttribute("aria-pressed")) === "true", "додавання знову ввімкнено без діалогу");
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), true);

  assert.deepEqual(await prompts(o), { shell: [], frame: [] }, "prompt() викликали");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, [], "запити за межі машини");
});

test("3: чужий коментар (посіяний, інший браузер) — рядок без кнопок: ні змінити, ні видалити, ні закрити, ні повернути, ні доручити; клік показує", async (t) => {
  const env = await boot(t, { port: 2000 });
  await seed(env, [...SEED, { id: "seed-same-name", author: "Тест", text: "Те саме імʼя, інший браузер" }]);
  const o = await openPreview(env, t);
  const { page } = o;
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [USER_KEY, "Тест"]);   // імʼя збігається з автором чужого — «свій» від імені не залежить
  await page.keyboard.press("c");
  await page.locator('#cmt-panel [data-act="cmtsec"][data-val="closed"]').click();
  const all = await until(async () => { const c = await rows(page); return c.length === 4 ? c : null; }, "усі рядки (3 відкриті + 1 закритий)");
  for (const c of all) assert.deepEqual(c.acts, [], `рядок ${c.id}: кнопок нема (відповісти — у вибраному рядку)`);
  assert.equal(await page.locator("#cmt-panel .ag-act").count(), 0, "порожня смуга дій");
  const forbidden = ["cmtedit", "cmtdel", "cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry", "cmtfilter"];
  for (const act of forbidden) assert.equal(await page.locator(`#cmt-panel [data-act="${act}"]`).count(), 0, `у панелі є «${act}»`);
  assert.equal(await page.locator("#cmt-panel .cmt-aud, #cmt-panel .cmt-filter").count(), 0, "чипи/фільтр адресатів у превʼю");

  // «Показати» — клік по рядку; повторний згортає (як в оболонці)
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();
  assert.deepEqual((await rows(page)).filter((r) => r.on).map((r) => r.id), ["seed-open"]);
  assert.match(await page.locator(rowSel("seed-open")).innerText(), /Чужа|Відповісти/, "вибраний рядок розгорнувся");
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();
  assert.equal((await rows(page)).filter((r) => r.on).length, 0, "повторний клік не згорнув рядок");

  // навіть напряму: підроблена кнопка з дією ЧУЖОГО коментаря (закрити — дії нема в реєстрі; видалити/змінити — дія є, але чуже)
  const fake = (act, val) => page.evaluate(([a, v]) => {
    const b = document.createElement("button");
    b.dataset.act = a; b.dataset.val = v;
    document.body.appendChild(b);
    b.click();
    b.remove();
  }, [act, val]);
  await fake("cmtres", "seed-open");
  await fake("cmtdel", "seed-open");
  assert.equal(await page.locator("#cmt-panel .cfm").count(), 0, "для чужого коментаря показано питання «Видалити»");
  await fake("cmtdelyes", "seed-open");
  await fake("cmtedit", "seed-open");
  assert.equal(await page.locator("#cmt-panel textarea.cmt-edit").count(), 0, "чужий коментар перейшов у редагування");
  await fake("cmteditsave", "seed-open");
  await sleep(600);
  const stored = env.memo.store.get(CHANNEL);
  assert.equal(stored.find((c) => c.id === "seed-open").status, "open", "чужий коментар закрито підробленою дією");
  assert.equal(stored.length, 4, "чужий коментар видалено підробленою дією");
  assert.deepEqual(o.outside, []);
});

test("4: свій коментар змінюється й видаляється (інлайн-підтвердження); зміна й видалення доходять до сервісу", async (t) => {
  const env = await boot(t, { port: 3000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  const row = await addComment(o, env, "Спершу так", { name: "Автор" });
  const card = page.locator(rowSel(row.id));
  await card.waitFor();

  // зміна
  await rclick(page, row.id, "cmtedit");
  const ta = card.locator("textarea.cmt-edit");
  await ta.fill("Потім інакше");
  await card.locator('[data-act="cmteditsave"]').click();
  await until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.id === row.id)?.text === "Потім інакше", "зміна в сервісі");
  await until(async () => (await card.locator(".ag-t").textContent()) === "Потім інакше", "текст рядка");

  // скасувати питання «Видалити» — нічого не видаляє
  await rclick(page, row.id, "cmtdel");
  await card.locator(".cfm").waitFor();
  await card.locator('[data-act="cmtdelno"]').click();
  assert.equal(await card.locator(".cfm").count(), 0);
  assert.ok((env.memo.store.get(CHANNEL) ?? []).some((c) => c.id === row.id), "«Скасувати» видалило коментар");

  // видалення
  await rclick(page, row.id, "cmtdel");
  await card.locator('[data-act="cmtdelyes"]').click();
  await until(() => !(env.memo.store.get(CHANNEL) ?? []).some((c) => c.id === row.id), "видалення в сервісі");
  await until(async () => (await page.locator(rowSel(row.id)).count()) === 0, "рядок зник");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, []);
});

test("5: window.prompt підмінено кидком у ОБОХ вікнах — нікого не викликають, навіть коли коментатор у рамці сам лишився без імені", async (t) => {
  const env = await boot(t, { port: 4000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  assert.equal(await page.evaluate(() => typeof window.__prompts), "object", "свідок: підміна є в обгортці");
  assert.equal(await frame.evaluate(() => typeof window.__prompts), "object", "свідок: підміна є в рамці");

  // повний шлях через оболонку
  await addComment(o, env, "Через діалог оболонки", { name: "Оболонка" });
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });

  // коментатор у рамці в обхід оболонки й без імені (localStorage порожній, оболонка імені не дала): «Anonymous», prompt() — ні
  await page.evaluate((k) => { localStorage.removeItem(k); window.__dcPreviewUser = ""; }, USER_KEY);
  await frame.evaluate(() => { window.CommentLayer.setCommentMode(false); });
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));
  await frame.locator("h1").click();
  const ta = frame.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  await ta.fill("Без імені");
  await frame.locator("[data-comment-layer] .compose .save").click();
  const anon = await until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.text === "Без імені") ?? null, "коментар без імені");
  assert.equal(anon.author, "Anonymous");
  assert.equal(await ls(page, USER_KEY), null, "«Anonymous» запамʼятали — оболонка вже не спитає імені");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] }, "prompt() викликали");
  assert.deepEqual(o.errors, []);
});

test("6: перехід рамки на іншу сторінку скидає старі рядки, доки нова сторінка не надішле свій список", async (t) => {
  const env = await boot(t, { port: 5000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  await openPanel(page);
  await until(async () => (await rows(page)).length === 2, "рядки першої сторінки");

  // нову сторінку тримаємо в дорозі — і дивимось, що панель не показує карток старої
  let release;
  const gate = new Promise((done) => { release = done; });
  await o.ctx.route(/\/it1\/poshuk\/index\.html$/, async (route) => { await gate; await route.continue(); });
  await page.locator('#pages-panel .row', { hasText: "Пошук" }).first().click();
  await until(async () => (await rows(page)).length === 0, "рядки старої сторінки скинуто на початку переходу");
  assert.match(await page.locator("#cmt-panel .cmt-body").innerText(), /завантажується/);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtdel"], #cmt-panel [data-act="cmtedit"]').count(), 0);
  release();
  await until(async () => (await rows(page)).length === 2, "рядки нової сторінки після її ready");

  // перехід САМОЇ рамки на документ без коментатора (посилання всередині макета): картки знімаємо на `load`
  await o.ctx.unroute(/\/it1\/poshuk\/index\.html$/);
  await page.evaluate((u) => { document.getElementById("frame").contentWindow.location.assign(u); }, `${env.base}/manifest.json`);
  await until(async () => (await rows(page)).length === 0, "рядки скинуто, коли рамка пішла на документ без коментатора");
  assert.deepEqual(o.outside, []);
});

test("7: особа машини дизайнера не їде в превʼю: у сторінках і в живому коментаторі нема defaultUser", async (t) => {
  const env = await boot(t, { port: 6000 });
  await seed(env, SEED);
  for (const p of ["it1/holovna/index.html", "it1/poshuk/index.html", "manifest.json", "index.html"]) {
    const txt = await (await fetch(`${env.base}/${p}`)).text();
    assert.equal(txt.includes("defaultUser"), false, `${p} несе defaultUser`);
  }
  const html = readFileSync(path.join(env.out, "it1", "holovna", "index.html"), "utf8");
  assert.ok(html.includes("userName: function") && html.includes("onAdd: function"), "свідок: сторінка в режимі хоста превʼю");
  const o = await openPreview(env, t);
  assert.equal(await o.frame.evaluate(() => window.CommentLayer.opts && window.CommentLayer.opts.defaultUser), undefined);
  assert.equal(await o.frame.evaluate(() => typeof (window.CommentLayer.opts.host || {}).userName), "function");
  assert.deepEqual(o.outside, []);
});

test("8: збірка без командних коментарів — ні кнопки «Коментарі», ні панелі, ні помилок", async (t) => {
  const env = await boot(t, { enable: false, port: 7000 });
  const man = await (await fetch(`${env.base}/manifest.json`)).json();
  assert.equal("comments" in man, false, "маніфест без коментарів несе ключ comments");
  const ctx = await browser.newContext({ viewport: VIEW });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await enter(page, env);
  await page.locator("#bar .ext-tools").waitFor();
  assert.equal(await page.locator('#bar [data-act="comments"]').count(), 0, "кнопка «Коментарі» без коментарів у збірці");
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), false, "C відкрила панель без коментарів у збірці");
  assert.equal(await page.locator("#cmt-panel .cmt-row, #cmt-panel .cmt-top").count(), 0);
  assert.equal(await page.evaluate(() => document.body.classList.contains("with-cmt")), false);
  assert.deepEqual(errors, []);
});

const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const preName = ([k, v]) => { try { localStorage.setItem(k, v); } catch { /* пісочниця */ } };
const mode = (frame) => frame.evaluate(() => !!window.CommentLayer.commentMode);

test("10: імʼя вже збережене — відкрита панель вмикає додавання, як у Deai: клік по макету створює пін без жодного діалогу", async (t) => {
  const env = await boot(t, { port: 8000 });
  await seed(env, SEED);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Збережене Імʼя"] });
  const { page, frame } = o;
  assert.equal(await mode(frame), false, "додавання ввімкнене до відкриття панелі");
  await page.keyboard.press("c");
  await until(() => mode(frame), "відкрита панель з відомим імʼям не ввімкнула додавання");
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  assert.equal(await add.getAttribute("aria-pressed"), "true");
  await frame.locator("h1").click();
  const ta = frame.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  await ta.fill("Без діалогу");
  await frame.locator("[data-comment-layer] .compose .save").click();
  const row = await until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.text === "Без діалогу") ?? null, "коментар у сервісі");
  assert.equal(row.author, "Збережене Імʼя");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя спитали, хоч воно збережене");
  // «+» — перемикач: вимикає додавання, щоб клацати макет
  await until(async () => (await add.getAttribute("aria-pressed")) === "true" || !(await mode(frame)), "стан після створення");
  if (await mode(frame)) { await add.click(); }
  await until(async () => !(await mode(frame)) && (await add.getAttribute("aria-pressed")) === "false", "«+» вимикає додавання");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });
  assert.deepEqual(o.errors, []);
});

test("11: імені нема — перше відкриття панелі питає імʼя; «Зберегти» вмикає додавання й натискає «+»; «+» вимикає, ще раз — вмикає без діалогу; закрити й відкрити — додавання одразу", async (t) => {
  const env = await boot(t, { port: 9000 });
  await seed(env, []);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  const hint = (re, what) => until(async () => re.test(await page.locator("#cmt-panel .cmt-body").innerText()), what);
  assert.equal(await openPanel(page, { name: "Нова Людина" }), true, "перше відкриття без імені не спитало його");
  assert.equal(await ls(page, USER_KEY), "Нова Людина");
  await until(() => mode(frame), "після імені додавання не ввімкнулось");
  assert.equal(await add.getAttribute("aria-pressed"), "true");
  /* Підказки — після «Коментатор завантажується…»: коментатор у фреймі готовий трохи пізніше за «+» (0.33.0: оболонка вантажить
     на модуль більше), тож чекаємо їх, а не читаємо миттєво. */
  await hint(/Натисніть на макет, щоб залишити\./, "ввімкнене додавання без підказки «на макет»");
  // «+» — перемикач: вимикає, ще раз — вмикає, діалогу нема
  await add.click();
  await until(async () => !(await mode(frame)) && (await add.getAttribute("aria-pressed")) === "false", "«+» не вимкнув додавання");
  await hint(/Натисніть «\+», щоб залишити коментар\./, "вимкнене додавання без підказки «+»");
  await add.click();
  await until(async () => (await mode(frame)) && (await add.getAttribute("aria-pressed")) === "true", "другий «+» не ввімкнув додавання");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "«+» спитав імʼя, хоч воно є");
  // закрити й відкрити: імʼя є — арм одразу, діалогу нема
  await page.keyboard.press("c");
  await until(async () => !(await mode(frame)), "закриття панелі не вимкнуло додавання");
  await page.keyboard.press("c");
  await until(() => mode(frame), "повторне відкриття не ввімкнуло додавання");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя спитали вдруге");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });
  assert.deepEqual(o.errors, []);
});

test("12: localStorage недоступний у обох вікнах — коментар підписано введеним імʼям, не «Anonymous»; prompt не кличеться", async (t) => {
  const env = await boot(t, { port: 10000 });
  await seed(env, []);
  const o = await openPreview(env, t, { init: () => {
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("blocked", "SecurityError"); } });
  } });
  const row = await addComment(o, env, "З блокованим сховищем", { name: "Без Сховища" });
  assert.equal(row.author, "Без Сховища");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });
});

test("13: старе «Anonymous» у сховищі — не імʼя: відкриття панелі питає, діалог без передзаповнення, додавання не ввімкнене", async (t) => {
  const env = await boot(t, { port: 11000 });
  await seed(env, []);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Anonymous"] });
  const { page, frame } = o;
  await page.keyboard.press("c");
  await page.locator(".cv-ask--form").waitFor();
  assert.equal(await page.inputValue('.cv-ask--form input[name="name"]'), "");
  assert.equal(await mode(frame), false, "«Anonymous» прийняли за імʼя");
});

test("14: «C» у макеті в чистому вигляді не відкриває панель і не повертає інтерфейс", async (t) => {
  const env = await boot(t, { port: 12000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await until(() => page.evaluate(() => document.documentElement.classList.contains("cv-clean")), "чистий вигляд");
  await frame.locator("h1").click();
  await page.keyboard.press("c");
  await sleep(400);
  assert.equal(await panelOpen(page), false, "C у рамці відкрила панель у чистому вигляді");
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("cv-clean")), true, "чистий вигляд скасовано");
});

test("15б: клік по рядку коментаря іншої сторінки зі знімком у превʼю відкриває знімок (превʼю не веде на сторінку)", async (t) => {
  const env = await boot(t, { port: 13050 });
  const rows = await seed(env, SEED);
  rows[0].meta.shotUrl = PIXEL;
  rows[0].meta.version = "1/insha";
  env.memo.store.set(CHANNEL, rows);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  await openPanel(page);
  const show = page.locator(`${rowSel("seed-open")} .ag-t`);
  await show.waitFor();
  await show.click();
  await frame.locator("[data-comment-layer] .cllb").waitFor();
  await frame.locator("[data-comment-layer] .cllb").click();
  await frame.locator("[data-comment-layer] .cllb").waitFor({ state: "detached" });
});

test("15: вибраний рядок зі знімком — мініатюра «cmtshot» відкриває знімок у коментаторі; зміна «свого» бере id зі стану, а не з кнопки", async (t) => {
  const env = await boot(t, { port: 13000 });
  const rows = await seed(env, SEED);
  rows[0].meta.shotUrl = PIXEL;
  env.memo.store.set(CHANNEL, rows);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  await openRow(page, "seed-open");
  const shot = page.locator('#cmt-panel [data-act="cmtshot"][data-val="seed-open"]');
  await shot.waitFor();
  await shot.click();
  await frame.locator("[data-comment-layer] .cllb").waitFor();
  await frame.locator("[data-comment-layer] .cllb").click();    // закрити знімок: він накриває макет
  await frame.locator("[data-comment-layer] .cllb").waitFor({ state: "detached" });

  const row = await addComment(o, env, "Свій для підробки", { name: "Автор" });
  const card = page.locator(rowSel(row.id));
  await card.waitFor();
  await rclick(page, row.id, "cmtedit");
  await card.locator("textarea.cmt-edit").fill("Підроблене збереження");
  await page.evaluate(() => {
    const b = document.createElement("button");
    b.dataset.act = "cmteditsave"; b.dataset.val = "seed-open";
    document.body.appendChild(b); b.click(); b.remove();
  });
  await until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.id === row.id)?.text === "Підроблене збереження", "збережено id зі стану");
  assert.equal(env.memo.store.get(CHANNEL).find((c) => c.id === "seed-open").text, "Кнопка зливається з фоном", "чужий коментар змінено");
});

test("16: панель відкрито, коли рамка ще вантажиться, а імʼя відоме — додавання вмикається на `ready` рамки", async (t) => {
  const env = await boot(t, { port: 14000 });
  await seed(env, SEED);
  let release;
  const gate = new Promise((done) => { release = done; });
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Рано"], early: true });
  /* Рамка вже стартувала (оболонка її створює при вході); тримаємо лише ПЕРЕХІД на іншу сторінку — і відкриваємо панель
     посеред нього: коментатора в рамці ще нема. */
  const { page } = o;
  await o.ctx.route(/\/it1\/poshuk\/index\.html$/, async (route) => { await gate; await route.continue(); });
  await page.locator('#pages-panel .row', { hasText: "Пошук" }).first().click();
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true);
  release();
  const frame = await until(() => page.frames().find((f) => /\/it1\/poshuk\/index\.html$/.test(f.url())) ?? null, "рамка нової сторінки");
  await until(() => frame.evaluate(() => !!(window.CommentLayer && window.CommentLayer._inited)).catch(() => false), "коментатор нової сторінки");
  await until(() => mode(frame), "відкладене додавання не ввімкнулось на ready");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtadd"]').getAttribute("aria-pressed"), "true");
});

/** Коментатор у документі: ручка видима? `hosted` — режим хоста (ручка, панель і режими сховані)? */
const handleState = (fr) => fr.evaluate(() => {
  const sh = window.CommentLayer._host.shadowRoot;
  const h = sh.querySelector(".handle");
  return { hosted: sh.querySelector(".root").classList.contains("hosted"), shown: !!h && getComputedStyle(h).display !== "none" };
});

test("17: сторінка, відкрита НАПРЯМУ (без оболонки), коментує як до 0.32.0: власна ручка, імʼя через свій потік, коментар доходить до сервісу; у оболонці — режим хоста", async (t) => {
  const env = await boot(t, { port: 15000 });
  await seed(env, SEED);
  const ctx = await browser.newContext({ viewport: VIEW });
  t.after(() => ctx.close());
  await ctx.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  const page = await ctx.newPage();
  const asked = [];
  /* Не-хост — це поведінка до 0.32.0: коментатор САМ питає імʼя через `prompt()`; тут відповідаємо на діалог. */
  page.on("dialog", async (d) => { asked.push(d.type()); await d.accept("Прямий"); });
  await page.goto(`${env.base}/it1/holovna/index.html#k=${PW}`);
  await until(() => page.evaluate(() => !!(window.CommentLayer && window.CommentLayer._inited)).catch(() => false), "коментатор на сторінці");
  assert.equal(await page.evaluate(() => window.parent === window), true, "контроль: сторінка без оболонки");
  assert.equal(await page.evaluate(() => window.CommentLayer.opts.host ?? null), null, "режим хоста без оболонки");
  assert.deepEqual(await handleState(page), { hosted: false, shown: true }, "власна ручка коментатора мусить бути видимою");
  await page.keyboard.press("c");                      // клавіші C/P/H працюють лише поза режимом хоста
  await until(() => page.evaluate(() => !!window.CommentLayer.commentMode), "режим коментування");
  await page.locator("h1").click();
  const ta = page.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  await ta.fill("Напряму");
  await page.locator("[data-comment-layer] .compose .save").click();
  const row = await until(() => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.text === "Напряму") ?? null, "коментар у сервісі");
  assert.equal(row.author, "Прямий");
  assert.ok(asked.includes("prompt"), "імʼя мало питатися власним потоком коментатора");

  /* Контроль: ТА САМА сторінка всередині оболонки — режим хоста, ручка схована. */
  const o = await openPreview(env, t);
  assert.deepEqual(await handleState(o.frame), { hosted: true, shown: false });
  assert.equal(await o.frame.evaluate(() => typeof window.CommentLayer.opts.host), "object");
  assert.equal(await o.page.evaluate(() => window.__dcPreviewShell), 2);
});

test("18: форма коментаря в превʼю — у токенах і мові оболонки превʼю: themed, фон = --s2 оболонки, підписи з i18n (uk), тег чипом", async (t) => {
  const env = await boot(t, { port: 16000 });
  await seed(env, SEED);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Збережене Імʼя"] });
  const { page, frame } = o;
  await page.keyboard.press("c");
  await until(() => mode(frame), "додавання ввімкнулось");
  await frame.locator("h1").click();
  const ta = frame.locator("[data-comment-layer] .compose textarea");
  await ta.waitFor();
  const shell = await page.evaluate(() => {
    const p = document.createElement("i"); p.style.background = "var(--s2)"; document.body.appendChild(p);
    const r = { bg: getComputedStyle(p).backgroundColor, tok: getComputedStyle(document.body).getPropertyValue("--s2").trim() };
    p.remove(); return r;
  });
  assert.ok(shell.tok, "у оболонки превʼю нема --s2");
  const form = await frame.evaluate(() => {
    const sh = document.querySelector("[data-comment-layer]").shadowRoot;
    const c = sh.querySelector(".compose");
    return { themed: sh.querySelector(".root").classList.contains("themed"), bg: getComputedStyle(c).backgroundColor,
      ph: c.querySelector("textarea").getAttribute("placeholder"), cancel: c.querySelector(".cancel").textContent,
      save: c.querySelector(".save").textContent, code: c.querySelector(".csel code")?.textContent ?? null,
      caud: sh.querySelectorAll(".compose .caud, .compose .caud-b").length, draft: sh.querySelectorAll(".pin.draft").length };
  });
  assert.equal(form.caud, 0, "0.42: публічне превʼю — перемикача адресата («Агент / Коментарі») нема, лише команда");
  assert.equal(form.draft, 0, "0.42: чернетки піна нема — це лише живий прототип Deai (`host.live`)");
  assert.equal(await mode(frame), true, "0.42: у превʼю приціл постійний — не гасне, коли відкрилась форма");
  assert.equal(form.themed, true);
  assert.equal(form.bg, shell.bg, "фон форми — не --s2 оболонки превʼю");
  assert.equal(form.ph, "Що змінити?");
  assert.equal(form.cancel, "Скасувати");
  assert.equal(form.save, "Коментувати");
  assert.equal(form.code, "h1");
  if (process.env.DC_SHOT_DIR) await page.screenshot({ path: path.join(process.env.DC_SHOT_DIR, "preview-compose.png") });   // для ревʼю вигляду
  assert.deepEqual(o.errors, []);
});

/* ── Відповіді (0.35, Task 8) ───────────────────────────────────────────────────────────────────────────────────────────── */
const reply = (id, author, text, extra = {}) => ({ id, author, text, ts: "19.11.2026 13:00", ...extra });
const REPLY_SEED = [
  { id: "seed-open", author: "Олена", text: "Кнопка зливається з фоном", extra: { replies: [reply("fr1", "Хтось", "Чужа відповідь")] } },
  { id: "seed-closed", author: "Олена", text: "Вирівняйте відступи", status: "resolved",
    extra: { resolvedV: 2, resolveReason: "Кнопку збільшено", replies: [reply("fr-closed", "Хтось", "Стара відповідь")] } },
];
const memoReplies = (env, cid) => (env.memo.store.get(CHANNEL) ?? []).find((c) => c.id === cid)?.replies ?? [];
const reps = (page, cid) => page.evaluate((id) => [...document.querySelectorAll(`#cmt-panel .cmt-row[data-cid="${id}"] .cmt-reply`)].map((li) => ({
  who: li.querySelector(".cmt-rwho")?.textContent, text: li.querySelector(".cmt-rtext")?.textContent ?? null,
  acts: [...li.querySelectorAll("[data-act]")].map((b) => b.dataset.act) })), cid);
const fakeAct = (page, act, val) => page.evaluate(([a, v]) => {
  const b = document.createElement("button");
  b.dataset.act = a; b.dataset.val = v;
  document.body.appendChild(b); b.click(); b.remove();
}, [act, val]);

test("19: відповідь на ЧУЖИЙ коментар: імʼя питається один раз (перед першою відповіддю), запис у сервіс; своя — змінити/видалити, чужа — без кнопок; prompt() не кличуть", async (t) => {
  const env = await boot(t, { port: 17000 });
  await seed(env, REPLY_SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  const card = await openRow(page, "seed-open");
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.who, r.acts]), [["Хтось", []]], "чужа відповідь має кнопки");
  assert.equal(await ls(page, USER_KEY), null, "імʼя вже було");

  // перша відповідь: ⌘/Ctrl+Enter; імʼя питається тут і лише тут
  const ta = card.locator(".ds-reply__ta");
  await ta.fill("Моя перша відповідь");
  await ta.press("ControlOrMeta+Enter");
  await page.locator(".cv-ask--form").waitFor();
  assert.deepEqual(memoReplies(env, "seed-open").map((r) => r.id), ["fr1"], "відповідь пішла до того, як спитали імʼя");
  await page.fill('.cv-ask--form input[name="name"]', "Відповідач");
  await page.click('.cv-ask--form button[data-a="ok"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  const first = await until(() => memoReplies(env, "seed-open").find((r) => r.text === "Моя перша відповідь") ?? null, "відповідь у сервісі");
  assert.equal(first.author, "Відповідач");
  assert.equal(await ls(page, USER_KEY), "Відповідач");
  assert.ok(JSON.parse(await ls(page, OWN_KEY)).includes(first.id), "id відповіді не записано як «мій»");
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "", "поле не очищено після відправки");

  // друга — без діалогу, з клавіатури
  await card.locator(".ds-reply__ta").fill("Друга відповідь");
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
  await until(() => memoReplies(env, "seed-open").some((r) => r.text === "Друга відповідь"), "друга відповідь у сервісі");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя спитали вдруге");

  // свої — змінити/видалити; чужа — без кнопок
  await until(async () => (await reps(page, "seed-open")).length === 3, "три відповіді в рядку");
  if (shots) await page.screenshot({ path: path.join(shots, "reply.png") });
  const rs = await reps(page, "seed-open");
  assert.deepEqual(rs.map((r) => r.acts), [[], ["cmtredit", "cmtrdel"], ["cmtredit", "cmtrdel"]]);
  const mine = card.locator(".cmt-reply").nth(1);
  await mine.locator('[data-act="cmtredit"]').click();
  await mine.locator("textarea.cmt-redit").fill("Змінена");
  await mine.locator('[data-act="cmtreditsave"]').click();
  const edited = await until(() => memoReplies(env, "seed-open").find((r) => r.id === first.id && r.text === "Змінена") ?? null, "зміна в сервісі");
  assert.ok(edited.editedTs, "нема editedTs");
  // Esc скасовує правку, нічого не змінивши
  await mine.locator('[data-act="cmtredit"]').click();
  const re = mine.locator("textarea.cmt-redit");
  await re.fill("Не збережу");
  await re.press("Escape");
  assert.equal(await mine.locator("textarea.cmt-redit").count(), 0);
  assert.equal(memoReplies(env, "seed-open").find((r) => r.id === first.id).text, "Змінена");
  // видалення: «Скасувати» нічого не видаляє, «Видалити» видаляє
  await mine.locator('[data-act="cmtrdel"]').click();
  await mine.locator(".cfm").waitFor();
  await mine.locator('[data-act="cmtrdelno"]').click();
  assert.equal(await mine.locator(".cfm").count(), 0);
  assert.ok(memoReplies(env, "seed-open").some((r) => r.id === first.id), "«Скасувати» видалило відповідь");
  await mine.locator('[data-act="cmtrdel"]').click();
  await mine.locator('[data-act="cmtrdelyes"]').click();
  await until(() => !memoReplies(env, "seed-open").some((r) => r.id === first.id), "видалення відповіді в сервісі");
  assert.ok(memoReplies(env, "seed-open").some((r) => r.id === "fr1"), "чужу відповідь видалено разом зі своєю");

  assert.deepEqual(await prompts(o), { shell: [], frame: [] }, "prompt() викликали");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, []);
});

test("20: імʼя вже питали перед КОМЕНТАРЕМ — перед відповіддю діалогу нема", async (t) => {
  const env = await boot(t, { port: 18000 });
  await seed(env, REPLY_SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  const row = await addComment(o, env, "Мій коментар", { name: "Автор Коментаря" });
  const card = await openRow(page, row.id);
  await card.locator('[data-act="cmtreply"]').click();
  assert.equal(await dsFocused(page, row.id), true, "«Відповісти» не віддала фокус полю ДС");
  await card.locator(".ds-reply__ta").fill("Відповідь самому собі");
  await card.locator('[data-reply-act="send"]').click();
  const r = await until(() => memoReplies(env, row.id).find((x) => x.text === "Відповідь самому собі") ?? null, "відповідь у сервісі");
  assert.equal(r.author, "Автор Коментаря");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя спитали вдруге");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });
});

test("21: «Скасувати» в діалозі імені — відповідь НЕ надсилається, чернетка лишається; підроблені дії над чужою відповіддю не діють", async (t) => {
  const env = await boot(t, { port: 19000 });
  await seed(env, REPLY_SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  const card = await openRow(page, "seed-open");
  await card.locator(".ds-reply__ta").fill("Чернетка");
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
  await page.locator(".cv-ask--form").waitFor();
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  assert.equal(await ls(page, USER_KEY), null);
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "Чернетка", "чернетку втрачено");
  assert.equal(await dsFocused(page, "seed-open"), true, "після діалогу фокус не повернувся в поле відповіді");

  // чужа відповідь: ні змінити, ні видалити — навіть підробленою кнопкою
  await fakeAct(page, "cmtredit", "seed-open|fr1");
  await fakeAct(page, "cmtreditsave", "seed-open|fr1");
  assert.equal(await page.locator("#cmt-panel textarea.cmt-redit").count(), 0, "чужа відповідь перейшла в редагування");
  await fakeAct(page, "cmtrdel", "seed-open|fr1");
  assert.equal(await page.locator("#cmt-panel .cmt-reply .cfm").count(), 0, "для чужої відповіді показано «Видалити»");
  await fakeAct(page, "cmtrdelyes", "seed-open|fr1");
  // бар'єр: законна дія ПІСЛЯ підроблених — та сама чернетка з тепер уже введеним імʼям; її запис у сервісі означає, що попередні оброблено
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
  await page.locator(".cv-ask--form").waitFor();
  await page.fill('.cv-ask--form input[name="name"]', "Другий Заход");
  await page.click('.cv-ask--form button[data-a="ok"]');
  await until(() => memoReplies(env, "seed-open").some((r) => r.text === "Чернетка"), "бар'єр: відповідь у сервісі");
  const fr = memoReplies(env, "seed-open");
  assert.deepEqual(fr.map((r) => r.text), ["Чужа відповідь", "Чернетка"], "скасування імені надіслало відповідь, або чужу змінено/видалено");
  assert.equal(fr[0].id, "fr1");
  assert.deepEqual(o.outside, []);
});

test("22: закритий коментар — відповіді лише читаються: ні поля, ні «Відповісти», ні кнопок; підроблена відповідь нічого не пише", async (t) => {
  const env = await boot(t, { port: 20000 });
  await seed(env, REPLY_SEED);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Збережене Імʼя"] });
  const { page } = o;
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [OWN_KEY, JSON.stringify(["fr-closed"])]);   // навіть «своя» відповідь під закритим — без кнопок
  await page.keyboard.press("c");
  await page.locator('#cmt-panel [data-act="cmtsec"][data-val="closed"]').click();
  const card = await openRow(page, "seed-closed");
  assert.deepEqual((await reps(page, "seed-closed")).map((r) => [r.text, r.acts]), [["Стара відповідь", []]]);
  assert.equal(await card.locator("textarea, .ds-reply, .cmt-rnote").count(), 0, "у закритому є поле чи примітка");
  assert.equal(await card.locator('[data-act="cmtreply"], [data-act="cmtreplysend"]').count(), 0);
  await fakeAct(page, "cmtreply", "seed-closed");
  await fakeAct(page, "cmtreplysend", "seed-closed");
  await fakeAct(page, "cmtredit", "seed-closed|fr-closed");
  await fakeAct(page, "cmtrdel", "seed-closed|fr-closed");
  await fakeAct(page, "cmtrdelyes", "seed-closed|fr-closed");
  assert.equal(await page.locator("#cmt-panel .ds-reply, #cmt-panel textarea.cmt-redit, #cmt-panel .cmt-reply .cfm").count(), 0);
  // бар'єр: законна відповідь під ВІДКРИТИМ після підроблених; її запис у сервісі означає, що попередні вже оброблено
  const open = await openRow(page, "seed-open");
  await open.locator(".ds-reply__ta").fill("Бар'єр");
  await open.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
  await until(() => memoReplies(env, "seed-open").some((r) => r.text === "Бар'єр"), "бар'єр: відповідь у сервісі");
  assert.deepEqual(memoReplies(env, "seed-closed").map((r) => [r.id, r.text]), [["fr-closed", "Стара відповідь"]], "під закритим щось змінено");
  assert.deepEqual(memoReplies(env, "seed-open").map((r) => r.text), ["Чужа відповідь", "Бар'єр"], "підроблена відповідь потрапила не туди");
});

test("23: модуль без відповідей — тихо: ні поля, ні «Відповісти», ні кнопок змінити/видалити, ні примітки, ні смуги; наявні відповіді читаються; prompt() не кличуть", async (t) => {
  const env = await boot(t, { port: 21000, noReplies: true });
  await seed(env, [{ ...REPLY_SEED[0], extra: { replies: [reply("fr1", "Хтось", "Чужа відповідь"), reply("mr1", "Я", "Моя стара відповідь")] } }]);
  const o = await openPreview(env, t, { init: preName, initArg: [OWN_KEY, JSON.stringify(["mr1"])] });
  const { page, frame } = o;
  assert.equal(await frame.evaluate(() => "supportsReplies" in window.CommentLayer.store), false, "свідок: адаптер не оголошує supportsReplies");
  const card = await openRow(page, "seed-open");
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.text, r.acts]), [["Чужа відповідь", []], ["Моя стара відповідь", []]],
    "відповіді мають читатись без кнопок, навіть своя");
  for (const sel of ["textarea", ".ds-reply", ".cmt-rnote", ".cmt-teamdown", '[data-act="cmtreply"]', '[data-act="cmtreplysend"]']) {
    assert.equal(await page.locator(`#cmt-panel ${sel}`).count(), 0, `у превʼю без відповідей є ${sel}`);
  }
  assert.doesNotMatch(await page.locator("#cmt-panel").innerText(), /Відповіді команди недоступні|недоступн/);
  await fakeAct(page, "cmtreply", "seed-open");
  await fakeAct(page, "cmtredit", "seed-open|mr1");
  await fakeAct(page, "cmtrdel", "seed-open|mr1");
  assert.equal(await page.locator("#cmt-panel textarea, #cmt-panel .cmt-reply .cfm").count(), 0, "дії обійшли розмітку");

  // ті самі правила для інших форм сховища: `repliesDown` (збій) і функція, що каже «ні» (контроль — спершу «так»)
  const setStore = (patch) => frame.evaluate((p) => {
    const s = window.CommentLayer.store;
    for (const [k, v] of Object.entries(p)) { if (v === "fn-true") s[k] = () => true; else if (v === "fn-false") s[k] = () => false; else s[k] = v; }
  }, patch);
  const repaint = async () => { await page.keyboard.press("c"); await page.keyboard.press("c"); return openRow(page, "seed-open"); };
  await setStore({ supportsReplies: true });
  let c2 = await repaint();
  assert.equal(await c2.locator(".ds-reply__ta").count(), 1, "контроль: з відповідями поле є");
  assert.deepEqual((await reps(page, "seed-open")).map((r) => r.acts), [[], ["cmtredit", "cmtrdel"]], "контроль: своя відповідь має кнопки");
  await setStore({ supportsReplies: true, repliesDown: "boom" });
  c2 = await repaint();
  assert.equal(await page.locator("#cmt-panel textarea, #cmt-panel .cmt-rnote, #cmt-panel .cmt-teamdown, #cmt-panel .cmt-reply [data-act]").count(), 0, "repliesDown");
  await setStore({ supportsReplies: "fn-false", repliesDown: null });
  c2 = await repaint();
  assert.equal(await page.locator("#cmt-panel textarea, #cmt-panel .cmt-rnote, #cmt-panel .cmt-teamdown, #cmt-panel .cmt-reply [data-act]").count(), 0, "функція false");
  // бар'єр: законний запис (коментар) після всіх спроб; коли він у сервісі, спроби записати відповідь уже були б там
  await addComment(o, env, "Бар'єр без відповідей", { name: "Хтось" });
  assert.deepEqual(memoReplies(env, "seed-open").map((r) => r.id), ["fr1", "mr1"], "без відповідей щось записано");
  assert.deepEqual(await prompts(o), { shell: [], frame: [] });
  assert.deepEqual(o.errors, []);
});

test("24: рядки коментарів, створених у Deai (маршрут /commented), у превʼю без «На іншій сторінці» — і згорнуті, і вибрані з відповідями", async (t) => {
  const env = await boot(t, { port: 22000 });
  const rows = await seed(env, REPLY_SEED.slice(0, 1));
  assert.equal(rows[0].meta.route, "/commented", "свідок: пін створено в Deai");
  const o = await openPreview(env, t);
  const { page } = o;
  await openPanel(page);
  await page.locator(rowSel("seed-open")).waitFor();
  await until(async () => (await frame0(o)).pinned, "пін поставлено на сторінці");
  assert.equal(await page.locator("#cmt-panel .cmt-note").count(), 0, "є примітка «На іншій сторінці»/«Поза екраном»");
  assert.doesNotMatch(await page.locator("#cmt-panel").innerText(), /На іншій сторінці/);
  const card = await openRow(page, "seed-open");
  assert.equal(await card.locator(".cmt-reply").count(), 1, "свідок: рядок розгорнуто з відповіддю");
  assert.doesNotMatch(await card.innerText(), /На іншій сторінці/);
});
const frame0 = (o) => o.frame.evaluate(() => ({ pinned: !!window.CommentLayer.snapshot().comments.find((c) => c.id === "seed-open" && c.where === "here") }));

test("25: поле відповіді ДС під вибраним рядком: закрите до фокуса; чернетка тримає його відкритим без фокуса; клік на початок чернетки відкриває БЕЗ перемальовки й лишає каретку там; відправка КНОПКОЮ", async (t) => {
  const env = await boot(t, { port: 23000 });
  await seed(env, [REPLY_SEED[0], { id: "seed-open-2", author: "Марко", text: "Заголовок задовгий", extra: { replies: [reply("fr2", "Хтось", "Інша")] } }]);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Збережене Імʼя"] });
  const { page } = o;
  const card = await openRow(page, "seed-open-2");
  const field = card.locator(".ds-reply"), ta = field.locator(".ds-reply__ta"), send = field.locator('[data-reply-act="send"]');
  assert.equal(await field.getAttribute("data-open"), null, "поле відкрите до фокуса");
  await ta.fill("Початок");
  await page.locator("#cmt-panel .ag-title").click();              // фокус пішов: чернетка тримає поле відкритим
  assert.equal(await dsFocused(page, "seed-open-2"), false);
  assert.equal(await field.getAttribute("data-open"), "", "чернетка без фокуса закрила поле");
  await page.evaluate(() => { window.__ta = document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta'); });
  const box = await ta.boundingBox();
  await page.mouse.click(box.x + 4, box.y + 14);                  // клік на початок ПЕРШОГО рядка (поле з чернеткою вище за рядок) → каретка на початку
  assert.equal(await page.evaluate(() => document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta') === window.__ta), true,
    "фокус перемалював панель: поле замінено посеред mousedown");
  assert.equal(await page.evaluate(() => { const e = document.activeElement; return e.classList.contains("ds-reply__ta") && e.selectionStart === 0 && e.selectionEnd === 0; }), true,
    "каретка від кліку втрачена");
  await page.keyboard.type("Х");
  assert.equal(await ta.inputValue(), "ХПочаток");
  assert.equal(await send.isDisabled(), false, "з чернеткою «Надіслати» вимкнена");
  await send.click();
  const r = await until(() => memoReplies(env, "seed-open-2").find((x) => x.text === "ХПочаток") ?? null, "відповідь кнопкою в сервісі");
  assert.equal(r.author, "Збережене Імʼя");
  assert.deepEqual(o.errors, []);
});

test("26: чернетка, фокус і каретка переживають перемальовування панелі — і в полі відповіді, і в правці відповіді", async (t) => {
  const env = await boot(t, { port: 24000 });
  const rows = await seed(env, [{ ...REPLY_SEED[0], extra: { replies: [reply("fr1", "Хтось", "Чужа відповідь"), reply("mr1", "Я", "Моя відповідь")] } }]);
  const o = await openPreview(env, t, { init: preName, initArg: [OWN_KEY, JSON.stringify(["mr1"])] });
  const { page } = o;
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [USER_KEY, "Я"]);
  const card = await openRow(page, "seed-open");
  const state = (sel) => page.evaluate((q) => { const e = document.activeElement; return e && e.matches(q) ? { v: e.value, a: e.selectionStart, b: e.selectionEnd } : null; }, sel);
  let n = 0;
  const repaint = async () => {   // знімок із новим коментарем → панель перемальовується
    n += 1;
    env.memo.store.get(CHANNEL).push({ ...rows[0], id: `seed-extra-${n}`, text: `Додатковий ${n}`, replies: [] });
    await page.locator(rowSel(`seed-extra-${n}`)).waitFor();
  };

  const ta = card.locator(".ds-reply__ta");
  await ta.click();
  await page.keyboard.type("abcdef");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await state(".ds-reply__ta"), { v: "abcdef", a: 4, b: 4 });
  await repaint();
  assert.deepEqual(await state(".ds-reply__ta"), { v: "abcdef", a: 4, b: 4 }, "поле відповіді: чернетка/фокус/каретка не пережили перемальовування");

  await card.locator('[data-act="cmtredit"]').click();
  const re = card.locator("textarea.cmt-redit");
  await re.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("XYZ");
  await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await state(".cmt-redit"), { v: "Моя відповідьXYZ", a: 15, b: 15 });
  await repaint();
  assert.deepEqual(await state(".cmt-redit"), { v: "Моя відповідьXYZ", a: 15, b: 15 }, "правка відповіді: чернетка/фокус/каретка не пережили перемальовування");
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "abcdef", "чернетка поля відповіді зникла");
  assert.deepEqual(o.errors, []);
});

test("27: два діалоги імені не складаються (відповіді під двома коментарями одночасно); утримане ⌘↵ під тим самим не дублює; «Скасувати» вертає фокус у поле того коментаря", async (t) => {
  const env = await boot(t, { port: 25000 });
  await seed(env, [REPLY_SEED[0], { id: "seed-open-2", author: "Марко", text: "Заголовок задовгий", extra: { replies: [reply("fr2", "Хтось", "Інша")] } }]);
  const o = await openPreview(env, t);
  const { page } = o;
  const c1 = await openRow(page, "seed-open");
  await c1.locator(".ds-reply__ta").fill("Перша");                // чернетка під першим переживає вибір іншого рядка
  const c2 = await openRow(page, "seed-open-2");
  await c2.locator(".ds-reply__ta").fill("Друга");
  /* Одночасно: утримане ⌘↵ у полі другого (два keydown) і «Надіслати» під першим (його поля в DOM нема — дія з реєстру бере чернетку). */
  const burst = async () => {
    await page.evaluate(() => {
      const ta = document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta');
      for (const repeat of [false, true]) ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, repeat, bubbles: true }));
    });
    await fakeAct(page, "cmtreplysend", "seed-open");
  };
  await burst();
  await page.locator(".cv-ask--form").waitFor();
  assert.equal(await page.locator(".cv-ask--form").count(), 1, "діалоги імені склались");
  // перемальовування за відкритого діалогу відриває поле-відкривач: фокус мусить піти в поле ТОГО коментаря, а не на «+»
  env.memo.store.get(CHANNEL).push({ ...env.memo.store.get(CHANNEL)[0], id: "seed-extra", text: "Додатковий", replies: [] });
  await page.locator(rowSel("seed-extra")).waitFor();
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  assert.equal(await dsFocused(page, "seed-open-2"), true, "фокус не повернувся в поле відповіді");
  await burst();
  await page.locator(".cv-ask--form").waitFor();
  await page.fill('.cv-ask--form input[name="name"]', "Один Раз");
  await page.click('.cv-ask--form button[data-a="ok"]');
  await until(() => memoReplies(env, "seed-open").some((r) => r.text === "Перша") && memoReplies(env, "seed-open-2").some((r) => r.text === "Друга"), "обидві відповіді в сервісі");
  assert.equal(await o.frame.evaluate(() => window.CommentLayer.snapshot().comments.find((c) => c.id === "seed-open-2").replies.filter((r) => r.text === "Друга").length), 1,
    "відповідь задубльовано (знімок коментатора)");
  assert.equal(memoReplies(env, "seed-open-2").filter((r) => r.text === "Друга").length, 1, "відповідь задубльовано");
  assert.equal(memoReplies(env, "seed-open").filter((r) => r.text === "Перша").length, 1);
  assert.deepEqual(o.errors, []);
});

test("28: поле ДС і Esc, як в оболонці: Esc із чернеткою лише знімає фокус (чернетка й поле лишаються, панель теж); Esc у порожньому закриває поле, і перемальовка не відкриває його знову; набір — відкриває", async (t) => {
  const env = await boot(t, { port: 26000 });
  await seed(env, [REPLY_SEED[0], { id: "seed-open-2", author: "Марко", text: "Заголовок задовгий", extra: { replies: [reply("fr2", "Хтось", "Інша")] } }]);
  const o = await openPreview(env, t, { init: preName, initArg: [USER_KEY, "Збережене Імʼя"] });
  const { page } = o;
  const card = await openRow(page, "seed-open-2");
  const field = card.locator(".ds-reply"), ta = field.locator(".ds-reply__ta"), send = field.locator('[data-reply-act="send"]');
  await ta.click();
  assert.equal(await field.getAttribute("data-open"), "", "фокус не відкрив поле");
  await ta.fill("Чернетка");
  await ta.press("Escape");
  assert.equal(await dsFocused(page, "seed-open-2"), false, "Esc із чернеткою не зняв фокус");
  assert.equal(await ta.inputValue(), "Чернетка", "Esc із чернеткою стер її");
  assert.equal(await field.getAttribute("data-open"), "", "чернетка тримає поле відкритим");
  assert.equal(await panelOpen(page), true, "Esc у полі закрив панель");
  await ta.fill("");
  await ta.press("Escape");
  assert.equal(await field.getAttribute("data-open"), null, "Esc у порожньому не закрив поле");
  assert.equal(await panelOpen(page), true, "Esc у порожньому полі закрив панель");
  // перемальовка після Esc: поле так і лишається закритим
  env.memo.store.get(CHANNEL).push({ ...env.memo.store.get(CHANNEL)[0], id: "seed-extra", text: "Додатковий", replies: [] });
  await page.locator(rowSel("seed-extra")).waitFor();
  assert.equal(await field.getAttribute("data-open"), null, "перемальовка знову відкрила поле");
  await ta.click();
  await page.keyboard.type("Знову");
  assert.equal(await field.getAttribute("data-open"), "", "набір не відкрив поле");
  assert.equal(await send.isDisabled(), false, "з чернеткою «Надіслати» вимкнена");
  assert.deepEqual(o.errors, []);
});

test("29: рядки, як в оболонці: ↓/↑ ходять між рядками, Enter вибирає й показує пін, Пробіл згортає; лупа відкриває пошук, набір фільтрує, Esc закриває й очищає; порожній пошук закривається, коли фокус іде", async (t) => {
  const env = await boot(t, { port: 27000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  await openPanel(page);
  await page.locator(rowSel("seed-open")).waitFor();
  const onIds = async () => (await rows(page)).filter((r) => r.on).map((r) => r.id);
  const focusedRow = () => page.evaluate(() => (document.activeElement?.classList.contains("cmt-row") ? document.activeElement.dataset.cid : null));
  const order = (await rows(page)).map((r) => r.id);
  await page.locator(rowSel(order[0])).focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await focusedRow(), order[1], "↓ не перейшла на наступний рядок");
  await page.keyboard.press("ArrowUp");
  assert.equal(await focusedRow(), order[0], "↑ не повернулась");
  await page.keyboard.press("Enter");
  assert.deepEqual(await onIds(), [order[0]], "Enter не вибрав рядок");
  assert.equal(await focusedRow(), order[0], "фокус на рядку не пережив перемальовку");
  await until(() => frame.evaluate((id) => window.CommentLayer.snapshot().comments.some((c) => c.id === id && c.where === "here"), order[0]), "пін на сторінці");
  await page.keyboard.press(" ");
  assert.deepEqual(await onIds(), [], "Пробіл на вибраному рядку не згорнув його");

  const search = page.locator('#cmt-panel [data-act="cmtsearch"]');
  await search.click();
  const q = page.locator("#cmt-panel #cmt-q");
  await q.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "cmt-q", "лупа не віддала фокус полю");
  assert.equal(await page.locator("#cmt-panel .ag-title").count(), 0, "поле пошуку — замість назви");
  await page.keyboard.type("задовгий");
  await until(async () => (await rows(page)).map((r) => r.id).join() === "seed-open-2", "набір не відфільтрував рядки");
  if (shots) await page.screenshot({ path: path.join(shots, "search.png") });
  await page.keyboard.press("Escape");
  await q.waitFor({ state: "detached" });
  assert.equal(await panelOpen(page), true, "Esc у пошуку закрив панель");
  assert.equal((await rows(page)).length, 2, "Esc не очистив запит");
  await search.click();
  await q.waitFor();
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();     // фокус пішов із порожнього пошуку на рядок: клік спрацював, пошук закрився
  await q.waitFor({ state: "detached" });
  assert.deepEqual(await onIds(), ["seed-open"], "клік по рядку з порожнього пошуку загубився");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, []);
});

/* LT-1b: межа джерела посилок рамки в ПРЕВʼЮ (`onMessage` в `ext-comments.js`: `ev.source` — наша рамка, `ev.origin` — наш origin). Підроблена картка
   командна (`_aud: "project"`) і з номером, тож панель її ПОКАЗАЛА б, якби посилку прийнято: інакше відсутність рядка нічого не доводить (контроль — справжній знімок). */
test("30: посилка не від нашої рамки чи з чужого origin панель превʼю не змінює (source і origin)", async (t) => {
  const env = await boot(t, { port: 28000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page } = o;
  await openPanel(page);
  await until(async () => (await rows(page)).length === 2, "рядки першої сторінки");
  const forged = (text) => ({ iteration: "1", comments: [{ id: "forged-" + text, n: 98, text, author: "Підробка", status: "open", scope: "current", _aud: "project", ts: "19.11.2026 12:00" }] });
  const has = async (text) => (await rows(page)).some((r) => r.text === text);
  // контроль: та сама посилка від РАМКИ доходить (інакше відсутність рядка нижче нічого не доводила б)
  await o.frame.evaluate((sn) => parent.postMessage({ type: "dc-comments", ev: "change", snapshot: sn }, location.origin), forged("from-frame"));
  await until(() => has("from-frame"), "контрольна посилка від рамки");
  // 1) від самого вікна оболонки (source — не рамка, origin — наш): ігнорується
  await page.evaluate((sn) => window.postMessage({ type: "dc-comments", ev: "change", snapshot: sn }, "*"), forged("from-shell"));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await sleep(300);
  assert.equal(await has("from-shell"), false, "посилка від вікна оболонки потрапила в панель превʼю");
  // 2) рамка пішла на чужий origin: її власна посилка (source збігається, origin ні) ігнорується; рядки старої сторінки скинуто
  await o.ctx.route("http://other.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<!DOCTYPE html><title>x</title><script>
    window.addEventListener("message", (e) => {
      if (e.data !== "forge") return;
      const snap = ${JSON.stringify(forged("foreign-origin"))};
      parent.postMessage({ type: "dc-comments", ev: "ready" }, "*");
      parent.postMessage({ type: "dc-comments", ev: "change", snapshot: snap }, "*");
    });</script>` }));
  await page.evaluate(() => { document.getElementById("frame").contentWindow.location.assign("http://other.test/x"); });
  await until(async () => (await rows(page)).length === 0, "рядки скинуто, коли рамка пішла на чужий origin");
  await page.evaluate(() => document.getElementById("frame").contentWindow.postMessage("forge", "*"));
  await sleep(500);
  assert.equal(await has("foreign-origin"), false, "посилка з чужого origin потрапила в панель превʼю");
  assert.equal((await rows(page)).length, 0);
  // сторінку `other.test` віддає розтяжка тесту, а не мережа: з лічильника «запитів за межі машини» її прибираємо
  for (const list of [o.outside, OUTSIDE]) for (let i = list.length - 1; i >= 0; i--) if (list[i].startsWith("http://other.test/")) list.splice(i, 1);
  assert.deepEqual(o.errors, []);
});

test("99: ізоляція — жодного запиту за межі машини, справжній ~/.deai не зачеплено", () => {
  assert.deepEqual(OUTSIDE, [], `запити за межі машини:\n${OUTSIDE.join("\n")}`);
  guardRealDeai();
});
