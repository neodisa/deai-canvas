/**
 * Картки режиму агента, крок 1, у справжньому браузері:
 *   1 «Картки» — типова вкладка; пін агента — рядок з «↑», сам у поле чату не лягає; «↑» — «В роботі», «зупинити» — назад у «Відкриті»
 *   2 «Віддати всі · N»: перша в роботі, друга в черзі; × знімає з черги лише її; друге вікно бачить те саме за один опит і нічого не віддає вдруге
 *   3 латка переліку: сто незмінних рядків не чіпаються; рядок із набором у полі стоїть на місці, хоч його група вже інша
 *   4 набране в полі чату переживає перезавантаження й видно одразу
 *   5 запит агента під час ходу картки: «Чекають на вас», кнопка веде в чат, де стоїть картка дозволу
 *   6 агент відповів у нитці: картка чекає з полем; репліка, що не лягла, нічого не віддає й лишає набране; прийнята — спершу в нитку, потім «↑»
 *   7 «↑» з клавіатури: фокус лишається на тій самій кнопці, що тепер «зупинити»
 *   8 картки й «Віддати всі» — лише ітерації на екрані; хід картки з іншої ітерації видно в чаті
 *   9 торець острівця: панель закрита — «Віддати всі · N» віддає всі картки; панель відкрита — торця нема
 *   10 «Зовні»: торець так само віддає картку, і повторно віддавати вже нічого
 */
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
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
  for (const n of document.querySelectorAll('#agent-panel .ag-body .ag-it[data-key^="pin:"]')) {
    const group = n.closest(".ag-grp")?.querySelector(":scope > .ag-sec")?.dataset.key.slice(4) ?? "?";
    (out[group] ||= []).push(n.querySelector(".ag-t").textContent);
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
  assert.equal(await page.locator(`${P} .ds-composer__chips .ds-chip:not(.ds-chip--ro)`).count(), 0, "чипів із ✕ нема; чип екрана лишається (крок 6)");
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
    await new Promise((r) => setTimeout(r, 20));                    // сам, без нового опиту: фокус пішов із переліку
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

const sends = (page) => { const got = []; page.on("request", (r) => { if (r.url().endsWith("/api/agent/cards/send")) got.push(r.postDataJSON()); }); return got; };
const local = (page, rows) => page.evaluate(async (body) => {
  const headers = { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", "Content-Type": "application/json" };
  if (body) return (await fetch("/t/t1/api/local-comments", { method: "POST", headers, body: JSON.stringify({ comments: body }) })).status;
  const j = await (await fetch("/t/t1/api/local-comments", { headers })).json();
  return Array.isArray(j) ? j : j.comments;
}, rows ?? null);
const reopen = async (page) => {
  await page.reload(); await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator('#hud [data-island="agent"][data-act="agent"]').click();
  await page.waitForSelector(`${P} [data-agm="tabs"]`, { timeout: 20000 });
};

test("5: запит агента в ході картки відповідається в самій картці", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 400, "perm_write");
  await openCards(page);
  await pins(page, "Альфа");
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await waitRows(page, { waiting: ["Альфа"] });
  await rowOf(page, "Альфа").locator(".agc-card--perm").waitFor({ timeout: 20000 });
  await page.waitForTimeout(700);
  await rowOf(page, "Альфа").locator('[data-option="allow_once"]').click();
  await rowOf(page, "Альфа").locator(".agc-card--perm").waitFor({ state: "detached", timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("6: відповідь на картці: репліка й віддача одним викликом; відмова нічого не пише й не віддає", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 500, "long");
  await openCards(page);
  await pins(page, "Альфа");
  const rowsNow = await local(page);
  rowsNow[0].replies = [{ id: "r1", author: "AI", agent: true, text: "Який саме відступ?", ts: "25.12.2026 12:00" }];
  assert.equal(await local(page, rowsNow), 200);
  await reopen(page);
  await waitRows(page, { waiting: ["Альфа"] });
  const got = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/agent/cards/say")) got.push(r.postDataJSON()); });
  const answer = rowOf(page, "Альфа").locator(".ds-reply__ta");
  await page.route("**/api/agent/cards/say", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "pin-unsaved" }) }));
  await answer.fill("вісім");
  await answer.press("Enter");
  await page.waitForTimeout(1500);
  assert.equal(await answer.inputValue(), "вісім", "відмова — набране лишається");
  assert.equal((await local(page))[0].replies.length, 1, "у нитці нічого нового");
  await page.unroute("**/api/agent/cards/say");
  await answer.press("Enter");
  await waitRows(page, { work: ["Альфа"] });
  assert.deepEqual(got.map((x) => [x.text, x.id === got[0].id]), [["вісім", true], ["вісім", true]], "повтор — з тим самим id");
  assert.equal((await local(page))[0].replies.at(-1).text, "вісім", "репліка вже в нитці, коли картка пішла");
  assert.deepEqual(page.__errors, []);
});

test("7: «↑» з клавіатури лишає фокус на тій самій кнопці", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 600, "long");
  await openCards(page);
  await pins(page, "Альфа");
  const go = rowOf(page, "Альфа").locator(".ag-go button");
  await go.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.hasAttribute("data-card-cancel") && document.activeElement.dataset.fk.startsWith("go:pin:"), null, { timeout: 5000 });
  assert.match(await page.locator("#agent-panel .ag-live").textContent(), /1/);
  await waitRows(page, { open: ["Альфа"] });                        // рядок із фокусом не переїздить: стоїть під своєю групою зі словом стану
  await page.waitForFunction(() => /працює/.test(document.querySelector("#agent-panel .ag-it .ag-w")?.textContent ?? ""), null, { timeout: 10000 });   // зміст міняється на місці
  await page.evaluate(() => document.activeElement.blur());
  await waitRows(page, { work: ["Альфа"] });
});

test("8: лише картки ітерації на екрані; хід з іншої ітерації видно в пілюлі, а не в «Чаті»", async (t) => {
  const { page, dirs } = await boot(browser, t, PORT_BASE + 700, "long");
  await openCards(page);
  await pins(page, "Альфа");
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await waitRows(page, { work: ["Альфа"] });
  cpSync(path.join(dirs.t1, "iterations", "it1"), path.join(dirs.t1, "iterations", "it2"), { recursive: true });
  const file = path.join(dirs.t1, "iterations.json"), all = JSON.parse(readFileSync(file, "utf8"));
  all.iterations.push({ id: "it2", date: "25.12.2026 12:00", note: "друга", published: true });
  writeFileSync(file, JSON.stringify(all));
  await reopen(page);
  await page.locator('[data-dd="iter"]').click();
  await page.locator('.dd [data-act="iter"][data-val="it2"]').click();
  await waitRows(page, {});
  await pins(page, "Бета");
  await waitRows(page, { open: ["Бета"] });
  assert.match(await allBtn(page).textContent(), /Віддати всі · 1/);
  const got = sends(page);
  await allBtn(page).click();
  await waitRows(page, { work: ["Бета"] });
  assert.equal(got[0].cards.length, 1);
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm-act="cancel"]`).count(), 0, "хід картки — у її розмові, не в «Чаті»");
  await page.locator(`${P} [data-ag="close"]`).click();
  await page.waitForFunction(() => /Працює/.test(document.querySelector('#hud [data-island="agent"]')?.closest("#hud")?.textContent ?? ""), null, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();

const CAP = '#hud [data-island="send"]';
const posts = (page) => { const got = []; page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/cards\/send$/.test(new URL(r.url()).pathname)) got.push(JSON.parse(r.postData() || "{}")); }); return got; };
const closePanel = async (page) => { await page.locator(`${P} [data-ag="close"]`).click(); await page.waitForSelector(P, { state: "hidden" }); };
const capGone = (page) => page.waitForFunction(() => !document.querySelector('#hud [data-island="send"]'), null, { timeout: 20000 });

test("9: торець «Віддати всі · N» віддає всі картки, коли панель закрита", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 800, "long");
  await openCards(page);
  await pins(page, "Альфа", "Омега");
  assert.equal(await page.locator(CAP).count(), 0, "панель відкрита: «Віддати всі» — під переліком");
  await closePanel(page);
  await page.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "2", null, { timeout: 20000 });
  assert.equal(await page.getAttribute(CAP, "aria-label"), "Віддати всі · 2");
  const sent = posts(page);
  await page.locator(CAP).click();
  await capGone(page);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].cards.length, 2);
  assert.equal(await page.locator(`${P}:not([hidden])`).count(), 0, "віддача панелі не відкриває");
  assert.deepEqual(page.__errors, []);
});

test("10: «Зовні» — торець віддає картку, вдруге віддавати нічого", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 900, "long");
  await openInsideRaw(page);
  await page.locator(`${P} [data-agm="tabs"]`).waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  await closePanel(page);
  await pins(page, "Альфа");
  await page.waitForSelector(CAP, { timeout: 20000 });
  const sent = posts(page);
  await page.locator(CAP).click();
  await capGone(page);
  assert.equal(sent.length, 1);
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(CAP).count(), 0, "віддана картка назад на торець не повертається");
  assert.deepEqual(page.__errors, []);
});
