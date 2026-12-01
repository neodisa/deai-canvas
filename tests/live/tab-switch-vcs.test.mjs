/**
 * Перемикання задачі не чекає на статус синку (P1): `GET /api/vcs-status` (для `git-sync` це `git fetch` по мережі) іде ПІСЛЯ
 * малювання, а не перед ним. Без VPN той запит висів 75 с, і вкладка не показувала нової задачі.
 *
 * Живе проведення: справжній сервер в ізольованій «машині», справжній Chromium, локальний bare-origin (`file://`), мережі нема.
 * `/api/vcs-status` у браузері ТРИМАЄМО (`page.route`, відповіді нема) на весь час перевірок: нова задача має з'явитись, поки
 * статус «летить». Відпускаємо лише після того, як усе перевірено.
 *
 * Сценарії: 0 — контроль (без утримання вкладка перемикається: селектори справжні); a — вкладка; b — запізніла відповідь про A
 * не чіпає смугу B; c — картка «Задач»; d — «Нова ітерація».
 *
 * Інваріант тут — ПОРЯДОК, а не годинник: «нову задачу намальовано, поки її `/api/vcs-status` ще утримано». Тому стеля `HANG` лише
 * ловить зависання (старий порядок не малює, поки статус утримано, тож будь-яка скінченна стеля лишає червоне червоним; 15 с
 * терплять навантажену машину), а справжня перевірка — утримані запити лишились без відповіді. Раніше була абсолютна межа 3 с:
 * під паралельними прогонами вона раз упала, а ще `load` рамки приходить ПІСЛЯ появи `h1` (підресурси) — його теж чекаємо умовою.
 * Мс відгуку лише в `t.diagnostic`. Усі очікування — за умовою, без `sleep` в перевірках.
 *
 * Мутація-свідок: повернути `await refreshGitlab(val)` у `switchTask` (і так само в двох створеннях задачі й `createIteration`) —
 * a, b, c і d червоні (задача не з'являється, поки утримано статус).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, goTasks, postJson, sleep, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

/* Своя смуга: не збігається з чужими й не ближча за 100 (`tests/live-ports.test.mjs`). */
const PORT_BASE = 29300;
const HANG = 15000;                                    // стеля лише проти зависання (мс), не вимога швидкості
const GL = '#bar [data-dd="gl"]';
const MOCKUP = (name) => (page) => `<!doctype html><html><head><meta charset="utf-8"></head><body><h1>Макет ${name} ${page}</h1></body></html>`;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const TMP_ROOT = realpathSync(tmpdir());
function rmOwn(dir) {
  if (!dir) return;
  let real;
  try { real = realpathSync(dir); } catch { return; }
  if (path.dirname(real) !== TMP_ROOT || !path.basename(real).startsWith("dc-live-")) return;
  rmSync(real, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });   // `git fetch` сервера міг ще дописувати дзеркало
}

const gitEnv = (home) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))),
  HOME: home, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: "false", LC_ALL: "C",
});

/** Сервер із двома задачами `t1`/`t2` у просторі з `git-sync` (локальний origin) і сторінка, що ТРИМАЄ `/api/vcs-status`. */
async function boot(t, { hold = true } = {}) {
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), "dc-live-tsv-")));
  const origin = path.join(tmp, "origin.git");
  execFileSync("git", ["init", "--bare", "--quiet", "--initial-branch=main", origin], { env: gitEnv(tmp), stdio: "ignore" });
  const T1 = taskFixture({ html: MOCKUP("Один") });
  const T2 = taskFixture({ html: MOCKUP("Два") });
  let server = null;
  const held = [];
  const gate = { on: hold };                           // утримувати лише коли `on`: підготовку тест робить без утримання
  t.after(async () => {
    for (const h of held) await h.route.abort().catch(() => {});
    if (server) await stop(server.child);
    await sleep(300);                                  // дочірній `git` сервера (дзеркало) дописує й виходить
    for (const dir of [tmp, T1.dir, T2.dir, server?.home, server?.legacyFile && path.dirname(server.legacyFile)]) rmOwn(dir);
  });
  server = await startServer(null, {
    portBase: PORT_BASE,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: T1.dir, title: "Перша" }, t2: { dir: T2.dir, title: "Друга" } } }],
    env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_SSH_COMMAND: "false" },
  });
  const res = await postJson(server.url, "/api/module-enable", { space: "studio", id: "git-sync", settings: { repo: `file://${origin}` } });
  assert.equal(res.status, 200, `git-sync не ввімкнувся: ${await res.text()}`);
  const host = new URL(server.url).host;
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  await context.route((u) => u.host !== host && !["data:", "blob:", "about:"].includes(u.protocol), (r) => r.abort("blockedbyclient"));
  /* Утримане: відповіді нема, доки тест сам не відпустить (ні `fulfill`, ні `continue`). */
  await context.route((u) => u.pathname === "/api/vcs-status", (route) => {
    if (!gate.on) { route.continue(); return; }
    held.push({ route, it: new URL(route.request().url()).searchParams.get("it"), released: false });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  return { ...server, page, held, gate, errors };
}

const tabSel = (id) => `#tabs [data-act="tab"][data-val="${id}"]`;
/** Вкладка `id` — поточна, а рамка показує макет саме цієї задачі (текст `h1` із `name`); стеля — лише `HANG`. */
async function shown(page, id, name) {
  await page.waitForSelector(`${tabSel(id)}[aria-current="page"]`, { timeout: HANG });
  await page.frameLocator("#frame").locator("h1", { hasText: `Макет ${name}` }).first().waitFor({ timeout: HANG });
}
/** `load` рамки стрілив після `watchLoads` (приходить пізніше за появу `h1`: чекаємо умовою). */
const loaded = (page) => page.waitForFunction(() => window.__loads >= 1, null, { timeout: HANG });
/** Запити, що прийшли до шлюзу після `before`, УЖЕ є й жоден не відпущений: нову задачу намальовано, поки статус утримано. */
async function stillHeld(s, before) {
  const end = Date.now() + HANG;
  while (s.held.length <= before && Date.now() < end) await sleep(50);          // очікування появи запиту, не перевірка
  assert.ok(s.held.length > before, "статус синку не питався (його питає render після малювання)");
  assert.ok(s.held.every((h) => !h.released), "утримані запити не відпущено: задача намальована, поки статус «летить»");
}
/** Лічильник `load` рамки з моменту виклику: «рамка справді завантажилась», а не лишилась зі старого документу. */
const watchLoads = (page) => page.evaluate(() => {
  window.__loads = 0;
  document.getElementById("frame").addEventListener("load", () => { window.__loads += 1; });
});
const loads = (page) => page.evaluate(() => window.__loads);
const dotOf = async (page) => (await page.locator(`${GL} .dot`).getAttribute("class")).match(/dot--(\w+)/)?.[1];
/** Відкрити обидві задачі: вкладка `t2` існує лише після відкриття. Повертає на `t1`. */
async function openBoth(page) {
  await goTasks(page);
  await page.click('[data-th="open"][data-id="t2"]');
  await page.waitForSelector(`${tabSel("t2")}[aria-current="page"]`);
  await page.click(tabSel("t1"));
  await page.waitForSelector(`${tabSel("t1")}[aria-current="page"]`);
}

test("0: контроль — без утримання статусу вкладка перемикається (селектори справжні)", async (t) => {
  const s = await boot(t, { hold: false });
  const { page } = s;
  await openBoth(page);
  await page.click(tabSel("t2"));
  await shown(page, "t2", "Два");
  assert.deepEqual(s.errors, []);
});

test("a: статус утримано — клік по вкладці робить задачу поточною, рамка вантажиться, а утримані запити ще без відповіді", async (t) => {
  const s = await boot(t, { hold: false });
  const { page } = s;
  await openBoth(page);                                // підготовка — без утримання; тепер відкриті обидві, поточна t1
  s.gate.on = true;
  await watchLoads(page);
  const before = s.held.length, t0 = Date.now();
  await page.click(tabSel("t2"));
  await shown(page, "t2", "Два");
  await loaded(page);
  t.diagnostic(`a: клік → задача й рамка: ${Date.now() - t0} мс`);
  await stillHeld(s, before);
  assert.deepEqual(s.errors, []);
});

test("b: запізніла відповідь про A після переходу на B не чіпає смугу B", async (t) => {
  const s = await boot(t);
  const { page } = s;
  await goTasks(page);
  await page.click('[data-th="open"][data-id="t1"]');
  await page.waitForSelector(`${tabSel("t1")}[aria-current="page"]`, { timeout: HANG });
  await page.waitForSelector(GL, { timeout: HANG });
  const end = Date.now() + HANG;
  while (!s.held.length && Date.now() < end) await sleep(50);                  // очікування появи запиту
  assert.ok(s.held.length, "запит статусу про A не надіслано");
  const aReq = s.held[s.held.length - 1];
  const nBefore = s.held.length;
  /* Друга задача: з «Задач» (її вкладка тепер є). */
  await page.click('#tabs [data-act="home"]');
  await page.click('[data-th="open"][data-id="t2"]');
  await shown(page, "t2", "Два");
  await page.waitForSelector(GL, { timeout: HANG });
  await stillHeld(s, nBefore);                         // запит про B дійшов і висить; A теж
  const dotB = await dotOf(page);
  assert.notEqual(dotB, "behind", "до відповіді смуга B не має стану A");
  /* Відпускаємо запізнілу відповідь A: «відстає на 2». */
  aReq.released = true;
  const answered = page.waitForResponse((r) => r.url().includes("/api/vcs-status"));
  await aReq.route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ configured: true, label: "Git", behind: 2, unpushed: 0, dirty: false, web: null }) });
  /* Відповідь A дійшла до сторінки. Далі — єдина негативна перевірка, що не чекає умови (умови «нічого не сталось» нема): коротке
     вікно, у якому крапка B не стає «відстає» і не міняється. */
  await answered;
  for (let i = 0; i < 6; i += 1) {
    assert.equal(await dotOf(page), dotB, "відповідь про A не змінила смугу B");
    assert.notEqual(await dotOf(page), "behind");
    await sleep(50);
  }
  assert.equal(await dotOf(page), dotB, "відповідь про A не змінила смугу B");
  assert.notEqual(await dotOf(page), "behind");
  assert.deepEqual(s.errors, []);
});

test("c: з картки «Задач» (homeOpenTask) нова задача й рамка з'являються, поки статус утримано", async (t) => {
  const s = await boot(t);
  const { page } = s;
  await goTasks(page);
  await watchLoads(page);
  const before = s.held.length, t0 = Date.now();
  await page.click('[data-th="open"][data-id="t2"]');
  await shown(page, "t2", "Два");
  await loaded(page);
  t.diagnostic(`c: клік → задача й рамка: ${Date.now() - t0} мс`);
  await stillHeld(s, before);
  assert.deepEqual(s.errors, []);
});

test("d: «Нова ітерація» — нова ітерація відкривається, поки статус утримано", async (t) => {
  const s = await boot(t);
  const { page } = s;
  await goTasks(page);
  await page.click('[data-th="open"][data-id="t1"]');
  await shown(page, "t1", "Один");
  await watchLoads(page);
  const before = s.held.length, t0 = Date.now();
  await page.click('#bar [data-dd="iter"]');
  await page.click('#bar [data-act="newit"]');
  await page.waitForSelector("#it-ren-in", { timeout: HANG });
  await page.waitForFunction(() => /it=it2/.test(document.getElementById("frame").getAttribute("src") || ""), null, { timeout: HANG });
  await loaded(page);
  t.diagnostic(`d: клік → ітерація й рамка: ${Date.now() - t0} мс`);
  await stillHeld(s, before);
  assert.deepEqual(s.errors, []);
});

test("e: «Назад» між задачами (goTo) — t1 поточна, рамка вантажиться, статус питається знову (новий запит у шлюзі), утримано", async (t) => {
  const s = await boot(t, { hold: false });
  const { page } = s;
  await openBoth(page);                                // поточна t1; вкладка t2 відкрита
  s.gate.on = true;
  let before = s.held.length;
  await page.click(tabSel("t2"));
  await shown(page, "t2", "Два");
  await stillHeld(s, before);                          // перемикання на t2 спитало статус
  before = s.held.length;
  await watchLoads(page);
  const t0 = Date.now();
  await page.click('#bar [data-act="navback"]');
  await shown(page, "t1", "Один");
  await loaded(page);
  t.diagnostic(`e: «Назад» → задача й рамка: ${Date.now() - t0} мс`);
  await stillHeld(s, before);                          // НОВИЙ запит після «Назад»: смуга не лишилась сірою
  assert.deepEqual(s.errors, []);
});
