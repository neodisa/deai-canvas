/**
 * Картки режиму агента, крок 1, у справжньому браузері:
 *   1 «Картки» — типова вкладка; пін агента — рядок з «↑», сам у поле чату не лягає; «↑» — «В роботі», «зупинити» — назад у «Відкриті»
 *   2 «Віддати всі · N»: перша в роботі, друга в черзі; × знімає з черги лише її; друге вікно бачить те саме за один опит і нічого не віддає вдруге
 *   3 латка переліку: сто незмінних рядків не чіпаються; рядок із набором у полі стоїть на місці, хоч його група вже інша
 *   4 набране в полі чату переживає перезавантаження й видно одразу
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { boot, openInsideRaw, openInside, addPin, persisted, field, P } from "./_agent-kit.mjs";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";

const PORT_BASE = 31800;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const rows = (page) => page.evaluate(() => {
  const out = {};
  let group = "?";
  for (const n of document.querySelector("#agent-panel .ag-body").children) {
    if (n.classList.contains("ag-sec")) group = n.dataset.key.slice(4);
    else if (n.dataset.key?.startsWith("pin:")) (out[group] ||= []).push(n.querySelector(".ag-t").textContent);
  }
  return out;
});
const waitRows = async (page, want, timeout = 20000) => {
  const until = Date.now() + timeout;
  let got;
  for (;;) {
    got = await rows(page);
    if (JSON.stringify(got) === JSON.stringify(want)) return;
    if (Date.now() > until) assert.deepEqual(got, want);
    await page.waitForTimeout(150);
  }
};
const rowOf = (page, text) => page.locator(`${P} .ag-it`).filter({ hasText: text });
const allBtn = (page) => page.locator(`${P} [data-card-all]`);
const openCards = async (page) => { await openInsideRaw(page); await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"][aria-checked="true"]`, { timeout: 20000 }); };
const pins = async (page, ...texts) => { let y = 60; for (const text of texts) { await addPin(page, text, y); await persisted(page, text); y += 100; } };

test("1: картка з «↑»: у роботу й назад; чип у чаті не зʼявляється сам", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE, "long");
  await openCards(page);
  await pins(page, "Альфа");
  await waitRows(page, { open: ["Альфа"] });
  assert.equal(await page.locator(`${P} .agc-chat`).isVisible(), false);
  assert.equal(await field(page).isVisible(), false, "на «Картках» поля нема");
  assert.equal(await page.locator(`${P} [data-agm-menu="mode"]`).isVisible(), true, "режим і модель лишаються внизу");
  assert.equal(await page.locator(`${P} .ds-composer__chips .ds-chip`).count(), 0);
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await waitRows(page, { work: ["Альфа"] });
  assert.equal(await allBtn(page).count(), 0);
  await rowOf(page, "Альфа").locator("[data-card-cancel]").click();
  await waitRows(page, { open: ["Альфа"] });
  assert.deepEqual(page.__errors, []);
});

test("2: «Віддати всі»: черга з двох; × знімає одну; друге вікно бачить те саме й не віддає вдруге", async (t) => {
  const { page, context, server } = await boot(browser, t, PORT_BASE + 100, "long");
  await openCards(page);
  await pins(page, "Альфа", "Омега");
  await waitRows(page, { open: ["Альфа", "Омега"] });
  const other = await context.newPage();
  other.__errors = [];
  other.on("pageerror", (e) => other.__errors.push(String(e.message ?? e)));
  await other.goto(`${server.url}/app/`);
  await waitBarReady(other, 15000);
  await other.locator('#hud [data-island="agent"][data-act="agent"]').click();
  await other.waitForSelector(`${P} [data-card-all]`, { timeout: 20000 });
  const sent = [];
  for (const p of [page, other]) p.on("request", (r) => { if (r.url().endsWith("/api/agent/cards/send")) sent.push(r.postDataJSON().cards.length); });
  await page.bringToFront();
  assert.match(await allBtn(page).textContent(), /Віддати всі · 2/);
  await allBtn(page).click();
  await waitRows(page, { work: ["Альфа", "Омега"] });
  await other.bringToFront();
  await waitRows(other, { work: ["Альфа", "Омега"] }, 12000);
  assert.deepEqual(sent, [2]);
  await page.bringToFront();
  await rowOf(page, "Омега").locator("[data-card-cancel]").click();
  await waitRows(page, { work: ["Альфа"], open: ["Омега"] });
  assert.deepEqual([page.__errors, other.__errors], [[], []]);
});

test("3: латка переліку: сто незмінних рядків не чіпаються, рядок із набором стоїть на місці", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 200, "handshake");
  await openCards(page);
  const got = await page.evaluate(async () => {
    const { patchList } = await import("./flow-edits-view.js");
    const body = document.createElement("div");
    document.body.append(body);
    const row = (i, extra = "") => `<div class="ag-it" data-key="k${i}"><div class="ag-m"><div class="ag-t">${i}${extra}</div><textarea></textarea></div></div>`;
    const list = (ids, extra = {}) => ids.map((i) => row(i, extra[i] ?? "")).join("");
    const ids = Array.from({ length: 100 }, (_, i) => i);
    patchList(body, list(ids));
    const seen = [];
    const mo = new MutationObserver((r) => seen.push(...r));
    mo.observe(body, { subtree: true, childList: true, attributes: true, characterData: true });
    patchList(body, list(ids));
    const same = mo.takeRecords().length + seen.length;
    patchList(body, list(ids, { 7: " готово" }));
    const touched = new Set(mo.takeRecords().flatMap((r) => [...r.addedNodes, ...r.removedNodes]).map((n) => n.dataset?.key ?? "?"));
    const ta = body.querySelector('[data-key="k3"] textarea');
    ta.focus(); ta.value = "пишу"; ta.setSelectionRange(2, 2);
    const node = ta.closest(".ag-it");
    const moved = [...ids.filter((i) => i !== 3), 3];              // картка 3 перейшла в кінець
    patchList(body, list(moved, { 7: " готово", 3: " працює" }));
    const held = { focus: document.activeElement === ta, caret: ta.selectionStart, value: ta.value, same: node.isConnected, at: [...body.children].indexOf(node), text: node.textContent };
    ta.blur();
    patchList(body, list(moved, { 7: " готово", 3: " працює" }));
    const after = [...body.children].at(-1).dataset.key;
    body.remove();
    return { same, touched: [...touched].sort(), held, after };
  });
  assert.equal(got.same, 0, "опит без змін нічого не малює");
  assert.deepEqual(got.touched, ["k7"]);
  assert.deepEqual([got.held.focus, got.held.caret, got.held.value, got.held.same, got.held.at], [true, 2, "пишу", true, 3]);
  assert.match(got.held.text, /працює/);
  assert.equal(got.after, "k3", "фокус пішов — картка стає на своє місце");
});

test("4: набране в полі чату після перезавантаження стоїть на екрані", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 300, "handshake");
  await openInside(page);
  await field(page).fill("недописане");
  await page.waitForTimeout(800);
  await page.reload(); await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
  assert.equal(await field(page).inputValue(), "недописане");
  assert.equal(await field(page).isVisible(), true);
});

guardRealDeai();
