/**
 * Експорт флоу в оболонці (flow-2c, Т-В12): іконка в смузі, ⇧⌘E, меню з чотирьох пунктів, ⌘K, «⋯» на вузькому вікні; вид «усі флоу» не лишає слідів.
 * Справжній сервер, Chromium (`_flow-fixture.mjs`). Оркестратор — `flow-export.js` (Т-В9, свої живі перевірки в `flow-export-paint`); тут лише проводка.
 *
 * Мапа «перевірка → запобіжник» (мутації — у звіті Т-В12):
 *   1 «Текстом» (⇧⌘E → меню → пункт): Markdown у буфері; ⌘E без Shift меню НЕ відкриває — акорд у `app.js`.
 *   2 PNG: файл `flow-<id>-it<N>.png`, справжній PNG розміру полотна — `iteration: () => picked`, `download`.
 *   3 PDF цей флоу: `print` кликано раз; аркушів стільки, скільки плиток; `@page` є лише поки корінь у DOM; після `afterprint` нічого не лишилось — `printRoot`, `<style>` у корені.
 *   4 `@page` не живе в таблицях стилів, коли друку нема — глобальне правило змінювало б КОЖЕН друк застосунку.
 *   5 «усі флоу»: зміст + сторінка на флоу, прогрес-тост; слухачів `keydown` на `document`, ключів `dc-flow-*`, адреси й `flow.json` — як до запуску.
 *   6 повторний запуск, поки перший триває — `fexBusy`; `busy` знімається на `afterprint`.
 *   7 іконки нема: «Макет», «Огляд», побитий `flow.json`; є під час проходу й коментування.
 *   8 вузьке вікно (1024): іконка схована, у «⋯» пункт «Експорт…» веде в те саме меню; EN.
 *   9 ⌘K: чотири записи в «Флоу», запис запускає експорт.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { openFlow, openFlowTwoTasks, put, readFileRaw, setupFlowFixture, settleFlow, teardownFlowFixture } from "./_flow-fixture.mjs";

const NODE = (id, o = {}) => ({ id, ...o });
/** Два флоу: `f` «Новини» (шлях `s a e`, екран `holovna`) і `g` «Другий» (`s b e`, екран `poshuk`). */
const FLOW = { version: 3, flows: [
  { id: "f", title: "Новини", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("a", { page: "holovna", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "e" }], path: ["s", "a", "e"] },
  { id: "g", title: "Другий", nodes: [NODE("s", { kind: "start", pos: { col: 0, row: 0 } }), NODE("b", { page: "poshuk", pos: { col: 1, row: 0 } }), NODE("e", { kind: "end", pos: { col: 2, row: 0 } })],
    edges: [{ from: "s", to: "b" }, { from: "b", to: "e" }], path: ["s", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const ICON = '#bar button[data-dd="export"]';
const ITEM = (k) => `#bar [data-act="export"][data-val="${k}"]`;
const SHOTS = process.env.FLOW_EXPORT_SHOTS_DIR;   // за потреби зберегти знімки для огляду (menu.png, narrow.png)

test.before(async () => { await setupFlowFixture({ portBase: 58100 }); });
test.after(async () => { await teardownFlowFixture(); });

/** `window.print` — «діалог», що не закривається (PDF знімає тест); лічильник викликів. */
const stubPrint = (page) => page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; return new Promise(() => {}); }; });
/** Стан друку: корінь, клас, правила `@page` із розміром у всіх таблицях стилів. */
const printState = (page) => page.evaluate(() => {
  let pageRules = 0;
  for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } for (const r of rules) if (r.type === 6 && r.style.size) pageRules += 1; }
  return { root: document.querySelectorAll("#fx-print").length, cls: document.body.classList.contains("fx-printing"), pageRules };
});
const afterprint = (page) => page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

test("Текстом: ⇧⌘E відкриває меню, пункт копіює Markdown у буфер; ⌘E без Shift меню не відкриває", async () => {
  const page = await openFlow(FLOW);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await page.keyboard.press("Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 0, "⌘E без Shift — не наш акорд");
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 1, "⇧⌘E відкрило меню");
  assert.deepEqual(await page.locator('#bar [data-act="export"][data-val]').evaluateAll((e) => e.map((x) => x.dataset.val)), ["pdf1", "pdfall", "png", "md"]);
  assert.equal(await page.locator(ICON).getAttribute("aria-expanded"), "true");
  await page.locator(ITEM("md")).click();
  await page.waitForFunction(() => /Скопійовано/.test(document.getElementById("cv-toast")?.textContent ?? ""));
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(text.startsWith("# Новини"), text.slice(0, 40));
  assert.ok(text.includes("1. ") && text.includes("→"));
  assert.equal(await page.locator('#bar .dd--export').count(), 0, "меню закрилось після вибору");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("PNG: файл завантажується, це PNG розміру вікна полотна × масштаб, імʼя flow-<id>-it<N>.png", async () => {
  const page = await openFlow(FLOW);
  await page.locator(ICON).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(ITEM("png")).click()]);
  assert.match(dl.suggestedFilename(), /^flow-f-it\d+\.png$/, "імʼя = flow-<flowId>-<iterationTag>.png");
  const buf = await readFile(await dl.path());
  assert.equal(buf.subarray(1, 4).toString(), "PNG");
  const [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  const box = await page.locator("#flow-root .fv-host").boundingBox();
  assert.ok(Math.abs(w - box.width) <= 2 * Math.ceil(box.width * 0.01) + 2 && h > 100, `розмір PNG ${w}×${h}, полотно ${box.width}×${box.height}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("PDF цей флоу: друк кликано раз; у #fx-print стільки сторінок, скільки в плані; `@page` лише поки корінь у DOM; після afterprint нічого не лишилось", async () => {
  const page = await openFlow(FLOW);
  assert.equal((await printState(page)).pageRules, 0, "до експорту правила @page з розміром нема в жодній таблиці стилів");
  await stubPrint(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdf1")).click();
  await page.waitForSelector("#fx-print .fx-page");
  const during = await printState(page);
  assert.equal(during.pageRules, 1, "під час друку `@page` є (у `<style>` кореня)");
  assert.equal(during.cls, true);
  const planned = await page.locator("#fx-print .fx-page").count();           // ДО `page.pdf()`: сам друк через CDP шле `afterprint`, і корінь прибирається
  assert.ok(planned >= 1);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const n = (pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g) || []).length;
  assert.equal(n, planned, "аркушів у PDF стільки, скільки сторінок у плані");
  assert.equal(await page.evaluate(() => window.__printed), 1);
  await afterprint(page);
  assert.deepEqual(await printState(page), { root: 0, cls: false, pageRules: 0 }, "корінь, клас і @page прибрано");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("`busy` знімається на afterprint: повторний запуск до нього — fexBusy, після нього — знову друк", async () => {
  const page = await openFlow(FLOW);
  await stubPrint(page);
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForSelector("#fx-print .fx-page");
  await page.locator(ICON).click();
  await page.locator(ITEM("md")).click();
  await page.waitForFunction(() => /ще триває/.test(document.getElementById("cv-toast")?.textContent ?? ""));
  assert.equal(await page.evaluate(() => window.__printed), 1, "другий запуск не дійшов до друку");
  await afterprint(page);
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 2);
  await afterprint(page);
  await page.close();
});

test("усі флоу: перша сторінка — зміст, далі по сторінці на флоу, прогрес-тост; слухачі keydown, dc-flow-* у localStorage, адреса й flow.json — як були", async () => {
  const page = await openFlow(FLOW);
  /* Обгортка `document.addEventListener` — з початку життя сторінки (`addInitScript` + перезавантаження): рахує живі слухачі `keydown` за (тип, захоплення, функція). */
  await page.addInitScript(() => {
    const live = new Set(), key = (t, l, o) => `${t}|${typeof o === "boolean" ? o : !!o?.capture}`;
    const fns = new Map();
    const add = document.addEventListener.bind(document), rem = document.removeEventListener.bind(document);
    document.addEventListener = (t, l, o) => { if (t === "keydown" && l) { const k = key(t, l, o); if (!fns.has(l)) fns.set(l, new Set()); fns.get(l).add(k); live.add(`${[...fns.keys()].indexOf(l)}|${k}`); } return add(t, l, o); };
    document.removeEventListener = (t, l, o) => { if (t === "keydown" && l && fns.has(l)) { live.delete(`${[...fns.keys()].indexOf(l)}|${key(t, l, o)}`); } return rem(t, l, o); };
    window.__keydownListeners = () => live.size;
  });
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  await page.waitForFunction(() => [...document.querySelectorAll("#flow-root .fv-frame img.fv-img")].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
  await settleFlow(page);
  await stubPrint(page);
  const snap = () => page.evaluate(() => ({ kd: window.__keydownListeners(), ls: Object.keys(localStorage).filter((k) => k.startsWith("dc-flow-")).sort(), href: location.href }));
  const before = await snap(), fileBefore = readFileRaw("it1", "flow.json");
  assert.ok(before.kd >= 1, "обгортка бачить слухачі (інакше охоронець порожній)");
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdfall")).click();
  await page.waitForSelector("#fx-print .fx-page");
  assert.equal(await page.locator("#fx-print .fx-toc").count() >= 1, true, "перша — зміст");
  const pages = await page.locator("#fx-print .fx-page").count();
  assert.ok(pages >= 3, `зміст + по сторінці на кожен із двох флоу: ${pages}`);
  assert.equal(await page.locator("#fx-print .fx-page").first().locator(".fx-toc").count(), 1);
  assert.equal(await page.locator("#fx-print .fx-toc-r").count(), 2, "у змісті два флоу");
  await afterprint(page);
  assert.equal((await printState(page)).root, 0);
  assert.equal(await page.locator('body > [aria-hidden="true"]:not(#fx-print)[style*="-20000px"]').count(), 0, "офскрін-вузол прибрано");
  assert.deepEqual(await snap(), before, "слухачі keydown на document, ключі dc-flow-* і адреса — без змін");
  assert.equal(readFileRaw("it1", "flow.json"), fileBefore, "flow.json не змінився");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("прогрес «Готую PDF: i з N» показується під час «усіх флоу»", async () => {
  const page = await openFlow(FLOW);
  await stubPrint(page);
  await page.evaluate(() => {
    window.__toasts = [];
    const el = () => document.getElementById("cv-toast");
    new MutationObserver(() => { const t = el()?.textContent; if (t && window.__toasts.at(-1) !== t) window.__toasts.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdfall")).click();
  await page.waitForSelector("#fx-print .fx-page");
  const seen = await page.evaluate(() => window.__toasts);
  assert.ok(seen.some((x) => /Готую PDF: 1 з 2/.test(x)) && seen.some((x) => /Готую PDF: 2 з 2/.test(x)), JSON.stringify(seen));
  await afterprint(page);
  await page.close();
});

test("іконки нема в «Макеті» й «Огляді» і при побитому flow.json; ⌘⇧E там нічого не відкриває", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await page.locator(ICON).count(), 1, "у «Флоу» іконка є");
  for (const m of ["layout", "overview"]) {
    await page.click(MODE(m));
    await page.waitForFunction((v) => document.querySelector(`#bar [data-act="mode"][data-val="${v}"]`)?.getAttribute("aria-pressed") === "true", m);
    assert.equal(await page.locator(ICON).count(), 0, `${m}: іконки нема`);
    await page.keyboard.press("Shift+Meta+KeyE");
    assert.equal(await page.locator(ITEM("md")).count(), 0, `${m}: ⇧⌘E не відкриває меню`);
  }
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.equal(await page.locator(ICON).count(), 1, "повернулись у «Флоу» — іконка вернулась");
  put("it1", "flow.json", "{ це не json");
  await page.evaluate(() => window.__dcRerender());
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-node"));
  assert.equal(await page.locator(ICON).count(), 0, "побитий flow.json (екран проблем): іконки нема");
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 0, "і ⇧⌘E там нічого не відкриває");
  put("it1", "flow.json", FLOW);
  await page.close();
});

test("під час проходу й прицілу коментування (0.42) експорт дозволено", async () => {
  const page = await openFlow(FLOW);
  await page.locator("#flow-head #walkbtn").click();
  await page.waitForSelector(".fv-walk:not([hidden])");
  assert.equal(await page.locator(ICON).count(), 1);
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 1, "під час проходу ⇧⌘E відкриває меню");
  assert.equal(await page.locator(".fv-walk:not([hidden])").count(), 1, "прохід не збито");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-walk"));
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 15000 });   // 0.42: C — приціл шару «Флоу»; без шару цілитись нікуди
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 1, "під час коментування ⇧⌘E відкриває меню");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "коментування не збито");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("1024: іконка схована, у «⋯» пункт «Експорт…» веде в те саме меню (чотири пункти на «⋯»); знімки menu.png / narrow.png за потреби", async () => {
  const page = await openFlow(FLOW, { viewport: { width: 1024, height: 800 } });
  assert.equal(await page.locator(ICON).isVisible(), false, "на 1024 іконка не в смузі");
  await page.locator('#bar [data-dd="more"]').click();
  const more = page.locator('#bar [data-act="exportmore"]');
  assert.equal(await more.count(), 1);
  assert.match(await more.textContent(), /Експорт…/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/narrow.png`, clip: { x: 0, y: 0, width: 1024, height: 330 } });
  await more.click();
  assert.deepEqual(await page.locator('#bar [data-act="export"][data-val]').evaluateAll((e) => e.map((x) => x.dataset.val)), ["pdf1", "pdfall", "png", "md"]);
  for (const k of ["pdf1", "pdfall", "png", "md"]) assert.equal(await page.locator(ITEM(k)).isVisible(), true, `${k} видно на «⋯»`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).isVisible(), true, "⇧⌘E на вузькому вікні відкриває меню на «⋯»");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("1440: меню під іконкою (знімок menu.png), EN-підписи", async () => {
  const page = await openFlow(FLOW);
  await page.locator(ICON).click();
  assert.equal(await page.locator(ITEM("md")).isVisible(), true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu.png`, clip: { x: 700, y: 0, width: 740, height: 330 } });
  await page.keyboard.press("Escape");
  await page.evaluate(() => { localStorage.setItem("dc-lang", "en"); });
  await page.reload();
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.equal(await page.locator(ICON).getAttribute("title"), "Export · ⇧⌘E");
  await page.locator(ICON).click();
  assert.match(await page.locator("#bar .dd--export").textContent(), /PDF · this flow[\s\S]*PDF · all flows[\s\S]*PNG[\s\S]*Text · Markdown/);
  await page.evaluate(() => { localStorage.removeItem("dc-lang"); });
  await page.close();
});

test("⌘K: чотири записи експорту у «Флоу», у «Макеті» їх нема; запис «Експорт: текст» запускає експорт", async () => {
  const page = await openFlow(FLOW);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await page.keyboard.press("Meta+KeyK");
  await page.keyboard.type("експорт");
  await page.waitForSelector(".pal-it");
  const labels = await page.locator(".pal-it").allTextContents();
  assert.equal(labels.filter((x) => /Експорт:/.test(x)).length, 4, JSON.stringify(labels));
  await page.close();
  const p2 = await openFlow(FLOW);
  await p2.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(p2.url()).origin });
  await p2.keyboard.press("Meta+KeyK");
  await p2.keyboard.type("Markdown");
  await p2.waitForSelector(".pal-it");
  await p2.keyboard.press("Enter");
  await p2.waitForFunction(() => /Скопійовано/.test(document.getElementById("cv-toast")?.textContent ?? ""));
  assert.ok((await p2.evaluate(() => navigator.clipboard.readText())).startsWith("# Новини"));
  await p2.click(MODE("layout"));
  await p2.keyboard.press("Meta+KeyK");
  await p2.keyboard.type("експорт");
  await p2.waitForTimeout(200);
  assert.equal((await p2.locator(".pal-it").allTextContents()).filter((x) => /Експорт:/.test(x)).length, 0, "у «Макеті» записів експорту нема");
  await p2.close();
});

/* ── В15: фінальне ревʼю етапу В ── */
const seam = (page, o) => page.evaluate((o) => { window.__dcExportSeam = o; }, o);
const toastText = (page) => page.evaluate(() => document.getElementById("cv-toast")?.textContent ?? "");
/** Друк, що повертає `undefined` одразу й нічого не стріляє (Safari); лічильник у `window.__printed`. */
const stubPrintSafari = (page) => page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });

test("В15-2. «усі флоу»: знімок, що не відповідає, не вішає експорт — після межі друк іде, busy знімається", async () => {
  const page = await openFlow(FLOW);
  await page.evaluate(() => { window.__dcExportSeam = { settleMaxMs: 400, settleGate: new Promise(() => {}) }; });   // `settled()` кожного флоу не вирішиться ніколи
  await stubPrint(page);
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdfall")).click();
  await page.waitForFunction(() => window.__printed === 1, null, { timeout: 8000 });
  assert.ok(await page.locator("#fx-print .fx-page").count() >= 3, "документ побудовано з тим, що є");
  await afterprint(page);
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 2, null, { timeout: 8000 });     // busy знято: другий запуск дійшов до друку
  await afterprint(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("В15-3a. Safari-like print() (undefined, без afterprint): корінь лишається, поки не прийде afterprint; тоді зникає й busy знімається", async () => {
  const page = await openFlow(FLOW);
  await stubPrintSafari(page);
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 1);
  await page.waitForTimeout(500);
  assert.equal((await printState(page)).root, 1, "корінь не прибрано одразу після повернення print()");
  await afterprint(page);
  await page.waitForFunction(() => !document.getElementById("fx-print"));
  assert.deepEqual(await printState(page), { root: 0, cls: false, pageRules: 0 });
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 2, null, { timeout: 6000 });
  await afterprint(page);
  await page.close();
});

test("В15-3b. Chrome-like print() (afterprint усередині, потім return): корінь прибрано одразу", async () => {
  const page = await openFlow(FLOW);
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; window.dispatchEvent(new Event("afterprint")); }; });
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 1);
  await page.waitForTimeout(150);
  assert.deepEqual(await printState(page), { root: 0, cls: false, pageRules: 0 });
  await page.close();
});

test("В15-3c. Safari-like без afterprint: корінь прибирає запасний таймер", async () => {
  const page = await openFlow(FLOW);
  await seam(page, { printFallbackMs: 700 });
  await stubPrintSafari(page);
  await page.locator(ICON).click();
  await page.locator(ITEM("pdf1")).click();
  await page.waitForFunction(() => window.__printed === 1);
  await page.waitForTimeout(250);
  assert.equal((await printState(page)).root, 1, "до межі корінь на місці");
  await page.waitForFunction(() => !document.getElementById("fx-print"), null, { timeout: 5000 });
  assert.deepEqual(await printState(page), { root: 0, cls: false, pageRules: 0 });
  await page.close();
});

test("В15-4. зміна задачі посеред «усіх флоу»: друку нема, тост fexFail, у DOM нічого", async () => {
  const FL = { version: 3, flows: FLOW.flows };
  const page = await openFlowTwoTasks(FL, FL);
  await stubPrint(page);
  await page.evaluate(() => { window.__dcExportSeam = { settleGate: new Promise((r) => { window.__release = r; }) }; });
  await page.keyboard.press("Shift+Meta+KeyE");
  await page.locator(ITEM("pdfall")).click();
  await page.waitForFunction(() => /Готую PDF: 1 з 2/.test(document.getElementById("cv-toast")?.textContent ?? ""), null, { timeout: 8000 });
  await page.click('#tabs [data-act="home"]');
  await page.locator('#th-grid .th-card[data-id="tb"]').click();
  await page.waitForFunction(() => /t=tb/.test(location.hash), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__release());
  await page.waitForFunction(() => /Експорт не вдався/.test(document.getElementById("cv-toast")?.textContent ?? ""), null, { timeout: 8000 });
  assert.equal(await page.evaluate(() => window.__printed), 0, "друк не стартував");
  assert.deepEqual(await printState(page), { root: 0, cls: false, pageRules: 0 });
  assert.equal(await page.locator('body > [aria-hidden="true"]:not(#fx-print)[style*="-20000px"]').count(), 0, "офскрін-вузол прибрано");
  await page.close();
});

test("В15-5. чернетка (нема flow.json): іконки експорту нема, ⇧⌘E нічого не відкриває, у ⌘K записів експорту нема", async () => {
  const page = await openFlow({ version: 3, flows: [] });
  await page.waitForSelector("#flow-head .fv-draft-badge");
  assert.equal(await page.locator(ICON).count(), 0, "іконки нема");
  await page.keyboard.press("Shift+Meta+KeyE");
  assert.equal(await page.locator(ITEM("md")).count(), 0, "меню не відкрилось");
  await page.keyboard.press("Meta+KeyK");
  await page.keyboard.type("експорт");
  await page.waitForTimeout(400);
  assert.equal((await page.locator(".pal-it").allTextContents()).filter((x) => /Експорт:/.test(x)).length, 0, "записів експорту нема");
  await page.keyboard.press("Escape");
  put("it1", "flow.json", FLOW);
  await page.close();
});

test("fix2-5. «усі флоу» бере налаштування виду живого полотна: стани сховано в легенді → у друку їх нема; `dc-flow-*` не зростає", async () => {
  const withSt = { version: 3, flows: [{ ...FLOW.flows[0], nodes: [FLOW.flows[0].nodes[0], NODE("a", { page: "holovna", pos: { col: 1, row: 0 }, states: [{ id: "st1", page: "poshuk", label: "st1" }] }), FLOW.flows[0].nodes[2]] }, FLOW.flows[1]] };
  const page = await openFlow(withSt);
  await settleFlow(page);
  await stubPrint(page);
  const printed = async () => {
    await page.click(ICON);
    await page.locator(ITEM("pdfall")).click();
    await page.waitForSelector("#fx-print .fx-page");
    const html = await page.locator("#fx-print .fx-page").nth(1).innerHTML();
    await afterprint(page);
    await page.waitForFunction(() => !document.querySelector("#fx-print"));
    return html;
  };
  const plain = await printed();
  await page.evaluate(() => document.querySelector("#flow-root .fv-show-btn").click());
  await page.waitForSelector("#flow-root .fv-legend.open");
  await page.locator('#flow-root .fv-legend input[data-opt="states"]').uncheck();
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-flow-")).sort());
  const before = await keys();
  const hidden = await printed();
  assert.ok(hidden.length < plain.length, "друк «усіх флоу» не взяв сховані в легенді стани");
  assert.deepEqual(await keys(), before, "лише читання: нових ключів dc-flow-* нема");
  await page.close();
});
