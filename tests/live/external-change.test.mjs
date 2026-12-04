/**
 * Живі перевірки «канвас помічає зміну ззовні» (батч 1.47):
 *   A чужий перезапис pages.json без тек → плашка з назвою теки; «Відновити» → тека на диску
 *   B файл сторінки змінився, нічого не в руках → рамка оновилась сама, прокрутка лишилась
 *   C те саме з відкритим інспектором → плашка, рамка НЕ перезавантажена; «Оновити» → оновлено
 *   D1–D3 перемикання задачі (обидві на `it1`) — теки попередньої задачі не «зникають» і плашка за нею не йде
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 15000;
const VIEW = { width: 1400, height: 900 };
const TALL = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0"><h1 id="t">${id}</h1><div style="height:3000px"></div></body></html>`;
const disk = (it1) => JSON.parse(readFileSync(path.join(it1, "pages.json"), "utf8")).pages;

async function until(fn, ok, ms = 10000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (ok(v)) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
  return v;
}

async function boot(t, nodes, off) {
  const ids = (ns) => ns.flatMap((n) => [n.id, ...ids(n.children ?? [])]);
  const folders = new Set(nodes.flatMap(function walk(n) {
    return [...(n.kind === "folder" ? [n.id] : []), ...(n.children ?? []).flatMap(walk)];
  }));
  const { dir, it1 } = taskFixture({ html: TALL, pages: ids(nodes).filter((i) => !folders.has(i)) });
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: nodes }));
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + off });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForSelector(".panel [data-page]", { timeout: 15000 });
  return { page, it1 };
}

const frameText = (page) => page.evaluate(() =>
  document.getElementById("frame").contentDocument?.getElementById("t")?.textContent ?? null);

/** Переписати сторінку й гарантовано зсунути mtime (ФС може мати грубу роздільність). */
function rewrite(it1, id, text) {
  const f = path.join(it1, id, "index.html");
  writeFileSync(f, TALL(text));
  const s = Date.now() / 1000 + 5;
  utimesSync(f, s, s);
}

test("A: чужий перезапис дерева без тек → плашка й «Відновити» повертає теку на диск", async (t) => {
  const { page, it1 } = await boot(t, [
    { id: "w", name: "Віджет", kind: "folder", children: [{ id: "kartka", name: "Картка", kind: "page" }] },
    { id: "osoba", name: "Особа", kind: "page" }], 0);
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: [
    { id: "kartka", name: "kartka" }, { id: "osoba", name: "osoba" }] }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const note = page.locator('.cv-notice[data-notice="tree-lost"]');
  await note.waitFor({ timeout: 8000 });
  assert.match(await note.textContent(), /Віджет/);
  await note.locator('button[data-act="restore"]').click();
  const pages = await until(() => disk(it1), (p) => p[0]?.id === "w");
  assert.equal(pages[0].id, "w", `тека не повернулась: ${JSON.stringify(pages)}`);
  await page.locator('.cv-notice[data-notice="tree-lost"]').waitFor({ state: "detached", timeout: 5000 });
});

test("B: файл сторінки змінився, нічого не в руках → рамка оновилась сама, прокрутка ціла", async (t) => {
  const { page, it1 } = await boot(t, [{ id: "kartka", name: "Картка", kind: "page" }], 100);
  await until(() => frameText(page), (v) => v === "kartka");
  await page.evaluate(() => document.getElementById("frame").contentWindow.scrollTo(0, 600));
  await new Promise((r) => setTimeout(r, 2500));          // база опитування встигла стати
  rewrite(it1, "kartka", "НОВЕ");
  assert.equal(await until(() => frameText(page), (v) => v === "НОВЕ", 12000), "НОВЕ");
  const y = await page.evaluate(() => document.getElementById("frame").contentWindow.scrollY);
  assert.ok(Math.abs(y - 600) < 2, `прокрутку скинуто: ${y}`);
});

test("C: відкритий інспектор → плашка замість перезавантаження; «Оновити» — оновлює", async (t) => {
  const { page, it1 } = await boot(t, [{ id: "kartka", name: "Картка", kind: "page" }], 200);
  await until(() => frameText(page), (v) => v === "kartka");
  // Інспектор вантажиться ПІСЛЯ сторінки — без чекання під навантаженням його ще немає.
  await page.waitForFunction(() => document.getElementById("frame").contentWindow.CanvasInspector, null, { timeout: 15000 });
  await page.evaluate(() => document.getElementById("frame").contentWindow.CanvasInspector.set(true));
  await new Promise((r) => setTimeout(r, 2500));
  rewrite(it1, "kartka", "НОВЕ");
  const note = page.locator('.cv-notice[data-notice="frame-changed"]');
  await note.waitFor({ timeout: 12000 });
  assert.equal(await frameText(page), "kartka", "рамку перезавантажено попри відкритий інспектор");
  await note.locator('button[data-act="reload"]').click();
  assert.equal(await until(() => frameText(page), (v) => v === "НОВЕ"), "НОВЕ");
});

test("E: власні дії над деревом не перезавантажують рамку (ревʼю 1.47, D1)", async (t) => {
  /* `write_pages` знімає `pages.json.bak` через `copy2` з mtime ПОПЕРЕДНЬОЇ
     версії: друга дія поспіль зсувала відбиток вмісту, і рамка мигала
     перезавантаженням (або вискакувала хибна плашка) без жодної зміни макета. */
  const { page } = await boot(t, [
    { id: "kartka", name: "Картка", kind: "page" }, { id: "osoba", name: "Особа", kind: "page" }], 300);
  await until(() => frameText(page), (v) => v === "kartka");
  await new Promise((r) => setTimeout(r, 2500));
  await page.evaluate(() => {
    window.__loads = 0;
    document.getElementById("frame").addEventListener("load", () => { window.__loads += 1; });
  });
  for (const name of ["Особа 2", "Особа 3"]) {
    const st = await page.evaluate(async (n) => (await fetch("/api/page-rename", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ it: "it1", page: "osoba", name: n }) })).status, name);
    assert.equal(st, 200);
    await new Promise((r) => setTimeout(r, 1200));
  }
  await new Promise((r) => setTimeout(r, 4500));        // > QUIET_MS + два такти опитування
  assert.equal(await page.evaluate(() => window.__loads), 0, "рамку перезавантажено без зміни макета");
  assert.equal(await page.locator(".cv-notice").count(), 0, "хибна плашка");
});

/* D1–D3: id ітерації є в кожній задачі (`it1`), тож без скидання в `resetPerTaskState` перше читання дерева
   нової задачі порівнювалось із деревом попередньої — її теки «зникали», і «Відновити» писала їх у нову задачу.
   Назви тек різні: id теки — slug назви. */
const A_TREE = [
  { id: "settings", name: "Settings", kind: "folder", children: [{ id: "profil", name: "Профіль", kind: "page" }] },
  { id: "golovna", name: "Головна", kind: "page" }];
const B_TREE = [
  { id: "widgets", name: "Widgets", kind: "folder", children: [{ id: "kartka", name: "Картка", kind: "page" }] },
  { id: "osoba", name: "Особа", kind: "page" }];
const leaves = (ns) => ns.flatMap((n) => (n.kind === "folder" ? leaves(n.children ?? []) : [n.id]));
const LOST = '.cv-notice[data-notice="tree-lost"]';

function treeTask(nodes) {
  const { dir, it1 } = taskFixture({ html: TALL, pages: leaves(nodes) });
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: nodes }));
  return { dir, it1, raw: () => readFileSync(path.join(it1, "pages.json"), "utf8") };
}

/** Простір із задачами `tasks` ({id: дерево}); поточна — перша. */
async function bootTasks(t, off, tasks) {
  const made = Object.fromEntries(Object.entries(tasks).map(([id, nodes]) => [id, treeTask(nodes)]));
  const server = await startServer(null, { portBase: PORT_BASE + off, spaces: [{ name: "P", id: "p", color: "space-3",
    tasks: Object.fromEntries(Object.entries(made).map(([id, m]) => [id, { dir: m.dir, title: `Задача ${id}` }])) }] });
  t.after(() => server.child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${server.url}/app/`);
  await page.waitForSelector(`.panel [data-page="${tasks[Object.keys(tasks)[0]][0].id}"]`, { timeout: 15000 });
  return { page, server, made };
}

/** Передумова пастки: задача на `it1` — інакше `prevIt !== it` і випадок зелений задарма. */
async function onIt1(page, who) {
  const label = await until(() => page.locator('[data-dd="iter"] .txt--fix').textContent().then((s) => s.trim()), (s) => s === "Іт.1");
  assert.equal(label, "Іт.1", `${who}: не на it1`);
}

/** Негативне вікно: ~2 с опитування кожні 100 мс; повертає текст плашки tree-lost, якщо вона хоч раз була. */
async function lostDuring(page, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const n = page.locator(LOST);
    if (await n.count()) return (await n.textContent()) || "(порожня)";
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

async function openFromHome(page, id, firstRow) {
  await page.locator('#tabs [data-act="home"]').click();
  await page.locator(`#tasks-home .th-card[data-id="${id}"]`).click();
  await page.waitForSelector(`.panel [data-page="${firstRow}"]`, { timeout: 15000 });
}

const dropTree = (it1, nodes) => {
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: leaves(nodes).map((id) => ({ id, name: id })) }));
};

test("D1: A→B на тому ж it1 — без плашки й без запису в B; справжній перезапис B — плашка про теку B", async (t) => {
  const { page, made } = await bootTasks(t, 500, { ta: A_TREE, tb: B_TREE });
  await onIt1(page, "A");
  const before = made.tb.raw();
  await openFromHome(page, "tb", "widgets");
  await onIt1(page, "B");
  assert.equal(await lostDuring(page), null, "плашка tree-lost після перемикання задачі");
  assert.equal(made.tb.raw(), before, "pages.json задачі B змінено");
  /* Перевірка нікуди не ділась: чужий перезапис B без «Widgets» — плашка саме про неї. */
  dropTree(made.tb.it1, B_TREE);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const note = page.locator(LOST);
  await note.waitFor({ timeout: 8000 });
  const text = await note.textContent();
  assert.match(text, /Widgets/);
  assert.doesNotMatch(text, /Settings/);
});

test("D2: нова задача з форми екрана «Задачі» — без плашки, без теки попередньої", async (t) => {
  const { page, server } = await bootTasks(t, 700, { ta: A_TREE });
  await onIt1(page, "A");
  await page.locator('#tabs [data-act="home"]').click();
  await page.click('#th-grid [data-th="newtask"]');
  await page.waitForSelector('#th-grid #th-new-slot form[data-form="task"]');
  await page.fill("#tf-title", "Нова");
  await page.fill("#tf-id", "tn");
  await page.click('form[data-form="task"] [data-a="ok"]');
  await page.waitForSelector('form[data-form="task"]', { state: "detached" });
  await page.waitForFunction(() => document.getElementById("tasks-home").hidden);
  assert.equal(await until(async () => (await (await fetch(`${server.url}/api/tasks`)).json()).current, (v) => v === "tn"), "tn",
    "нова задача не стала поточною");
  await onIt1(page, "нова задача");
  assert.equal(await lostDuring(page), null, "плашка tree-lost на новій задачі");
  const r = await page.evaluate(() => fetch("/api/iteration-pages?it=it1").then((x) => x.json()));
  const all = (ns) => ns.flatMap((n) => [n, ...all(n.children ?? [])]);
  assert.ok(!all(r.pages || []).some((n) => n.id === "settings" || n.name === "Settings"),
    `тека попередньої задачі в новій: ${JSON.stringify(r.pages)}`);
});

test("D3: справжня плашка задачі A не переходить у задачу B", async (t) => {
  const { page, made } = await bootTasks(t, 800, { ta: A_TREE, tb: B_TREE });
  await onIt1(page, "A");
  dropTree(made.ta.it1, A_TREE);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.locator(LOST).waitFor({ timeout: 8000 });
  assert.match(await page.locator(LOST).textContent(), /Settings/);
  const before = made.tb.raw();
  await openFromHome(page, "tb", "widgets");
  await onIt1(page, "B");
  assert.equal(await lostDuring(page), null, "плашка задачі A пережила перемикання на B");
  assert.equal(made.tb.raw(), before, "pages.json задачі B змінено");
});
