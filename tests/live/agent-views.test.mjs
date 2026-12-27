/**
 * Одна панель агента в трьох видах (крок 6), у справжньому браузері:
 *   1 хід іде, запит чекає, чернетка в полі: «Флоу» й «Огляд» показують те саме; нічого не відправлено вдруге; потік подій один; опит не подвоюється;
 *     чип у полі називає вид, і повідомлення несе той самий вид; вибору елемента поза «Макетом» нема
 *   2 відкрита картка, ширина панелі й вкладка переживають види; правки флоу — своя група без «↑», з їхніми діями; клік по коментарю з іншого виду веде до нього
 *   3 «Зовні»: та сама картка в усіх трьох видах
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { boot, openInside, addPin, persisted, field, send, COUNTER, MODE, P } from "./_agent-kit.mjs";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";

const PORT_BASE = 32200;
const SHOTS = process.env.DEAI_SHOTS || "";
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

const FLOW = { version: 3, flows: [{ id: "a", title: "Вхід", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "holovna", label: "Старт", pos: { col: 1, row: 0 } }, { id: "n2", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", label: "Знайти" }, { from: "n2", to: "e" }], path: ["s", "n1", "n2", "e"] }] };
const EDITS = { version: 1, edits: [{ id: "fe_aaaaaa", n: 1, kind: "relabel", flow: "a", target: { node: "n1", field: "label", next: "Старт" }, text: "Перейменувати вузол на «Старт»", why: "", status: "new", replies: [], by: "owner", at: "2026-12-20T10:00:00Z", prev: { value: "holovna" } }] };

async function start(t, portBase, scenario) {
  const env = await boot(browser, t, portBase, scenario);
  const it1 = path.join(env.dirs.t1, "iterations", "it1");
  writeFileSync(path.join(it1, "flow.json"), JSON.stringify(FLOW));
  writeFileSync(path.join(it1, "flow-edits.json"), JSON.stringify(EDITS));
  /* Елемент на пів сторінки: на зменшеному кадрі «Огляду» ⌥-клік мусить у щось влучити. */
  for (const p of ["holovna", "poshuk"]) writeFileSync(path.join(it1, p, "index.html"), `<!doctype html><html><body style="margin:0"><h1>${p}</h1><button style="display:block;width:100%;height:600px">Підписатися</button></body></html>`);
  const { page } = env;
  const net = { events: [], sends: [], gets: [] };
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!u.pathname.includes("/api/agent/")) return;
    const name = u.pathname.split("/api/agent/")[1];
    if (name === "events") net.events.push(u.searchParams.get("chat"));
    else if (r.method() === "POST") net.sends.push([name, r.postDataJSON()]);
    else net.gets.push(name);
  });
  await page.reload();
  await waitBarReady(page, 15000);
  return { ...env, net };
}
const view = async (page, v) => {
  await page.locator(MODE(v)).click();
  await page.waitForSelector(`${MODE(v)}[aria-pressed="true"]`);
  if (v === "flow") await page.waitForSelector("#flow-root .fv-node", { timeout: 15000 });
  await page.waitForTimeout(500);
};
const chip = (page) => page.evaluate(() => [...document.querySelectorAll('#agent-panel [data-agm="composer"] .ds-composer__chips .ds-chip__label')].map((e) => e.textContent));
const look = (page) => page.evaluate(() => {
  const p = document.getElementById("agent-panel");
  return { panel: !p.hidden, width: Math.round(p.getBoundingClientRect().width), tab: p.querySelector('[data-agm="tabs"] [aria-checked="true"], [data-agm="tabs"] [aria-selected="true"]')?.dataset.value ?? null,
    draft: p.querySelector('[data-agm="composer"] .ds-reply__ta')?.value ?? null, stop: !!p.querySelector('[data-agm-act="cancel"]'), allow: p.querySelectorAll('[data-option="allow_once"], [data-value="allow_once"]').length,
    pick: !!p.querySelector('[data-agm-act="pick"]'), legacy: !!p.querySelector('.ag-body > .ag-sec[data-key="queue"]') };
});
const shot = async (page, name, wider = false) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const [w, pw] of [[1440, 308], [1024, 280]]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.locator("#agent-resize").focus();
    await page.keyboard.press("Enter");
    if (pw === 280) { await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); }
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${w}-${pw}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#agent-resize").focus(); await page.keyboard.press("Enter");
  if (wider) await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(500);
};

test("1: хід, запит і чернетка переживають види; одна відправка, один потік, один опит; чип і повідомлення називають вид", async (t) => {
  const { page, net } = await start(t, PORT_BASE, "long_perm");
  await openInside(page);
  assert.deepEqual(await chip(page), ["Головна"]);
  await field(page).fill("зроби більшою");
  await send(page).click();
  await page.waitForSelector(`${P} [data-agm-act="perm"]`, { timeout: 30000 });
  await field(page).fill("а ще колір");
  await page.waitForTimeout(1500);
  const perms = () => page.locator(`${P} [data-agm-act="perm"]`).count();
  const before = { look: await look(page), perms: await perms() };
  assert.equal(before.look.pick, true);
  assert.equal(net.sends.filter(([n]) => n === "send").length, 1);
  assert.deepEqual(net.sends.find(([n]) => n === "send")[1].screen, { view: "layout", it: "it1", id: "holovna", page: "Головна" });
  const window_ = async () => { const n = net.gets.length; await page.waitForTimeout(12000); const got = net.gets.slice(n); console.log("GET", JSON.stringify(got)); return got.length; };
  const base = await window_();
  const streams = net.events.length;
  for (const [v, label] of [["flow", "Флоу"], ["overview", "Огляд"], ["layout", "Головна"], ["flow", "Флоу"]]) {
    await view(page, v);
    assert.deepEqual(await chip(page), [label], v);
    const now = await look(page);
    assert.deepEqual({ ...now, pick: before.look.pick }, before.look, `${v}: те саме, що в «Макеті»`);
    assert.equal(now.pick, v === "layout", `${v}: вибір елемента`);
    assert.equal(await perms(), before.perms, v);
    await shot(page, `chat-waiting-${v}`);
  }
  assert.equal(net.events.length, streams, "другого потоку подій нема");
  assert.equal(net.sends.filter(([n]) => n === "send").length, 1, "нічого не відправлено вдруге");
  const after = await window_();
  assert.ok(after <= base + 2, `опит не подвоївся: ${base} проти ${after}`);
  await send(page).click();
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="composer"] .ds-reply__ta').value === "");
  assert.deepEqual(net.sends.filter(([n]) => n === "send")[1][1].screen, { view: "flow" });
  assert.deepEqual(page.__errors, []);
});

test("2: картка, ширина й вкладка переживають види; правки флоу — своя група без «↑»; клік по коментарю веде з «Флоу» й «Огляду»", async (t) => {
  const { page, net } = await start(t, PORT_BASE + 100, "handshake");
  await openInside(page);
  await addPin(page, "Заголовок більший", 200);
  await persisted(page, "Заголовок більший");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.locator("#agent-resize").focus(); await page.keyboard.press("ArrowLeft");
  const pinRow = () => page.locator(`${P} .ag-it[data-key^="pin:"]`).filter({ hasText: "Заголовок більший" });
  const flowRow = () => page.locator(`${P} .ag-it[data-key^="flow:"]`);
  await pinRow().waitFor({ timeout: 20000 });
  for (const v of ["layout", "flow", "overview"]) {
    await view(page, v);
    await pinRow().waitFor({ timeout: 10000 });
    const now = await look(page);
    assert.equal(now.width, 324, `${v}: ширина`);
    assert.equal(now.tab, "cards", `${v}: вкладка`);
    assert.equal(now.legacy, false, `${v}: свого переліку поруч із картками нема`);
    assert.equal(await flowRow().count(), 1, `${v}: правка флоу в переліку`);
    assert.equal(await flowRow().evaluate((e) => e.closest(".ag-grp").querySelector(":scope > .ag-sec").textContent.trim().replace(/\s*\d+$/, "")), "Правки флоу");
    assert.equal(await flowRow().locator("[data-card-send]").count(), 0, "без «↑»");
    assert.match(await flowRow().locator(".ag-w").textContent(), /Вхід/, `${v}: назва флоу, не id`);
    assert.equal(await flowRow().locator("[data-undo]").count(), 1, `${v}: ↶`);
    await shot(page, `cards-${v}`, true);
  }
  for (const v of ["flow", "overview"]) {
    await view(page, v);
    await pinRow().locator(".ag-t").click();
    await page.waitForSelector(`${P} [data-agm-act="card-close"]`, { timeout: 15000 });
    const at = await page.evaluate(() => [...document.querySelectorAll('#bar [data-act="mode"]')].find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.val);
    for (const next of ["overview", "flow", "layout"]) {
      await view(page, next);
      assert.equal(await page.locator(`${P} [data-agm-act="card-close"]`).count(), 1, `картку відкрито з «${v}» (вид ${at}), у «${next}» вона відкрита`);
    }
    await page.locator(`${P} [data-agm-act="card-close"]`).click();
    await pinRow().waitFor();
  }
  /* Коментар, залишений на кадрі «Огляду», — така сама картка, і клік по ній із «Макета» веде до нього. */
  await view(page, "overview");
  await page.locator('.cv-card[data-key="holovna"] img').first().waitFor({ timeout: 60000 });
  const OC = "#canvas [data-comment-layer]";
  const at = await page.evaluate(() => { const r = document.querySelector('.cv-card[data-key="holovna"] .cv-card-body').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(160, r.height / 2) }; });
  await page.mouse.move(at.x - 2, at.y);
  await page.keyboard.down("Alt");
  for (let i = 0; i < 80; i++) {
    await page.mouse.move(at.x + (i % 2), at.y);
    if (await page.evaluate((q) => { const b = document.querySelector(q)?.shadowRoot?.querySelector(".clhov"); return !!b && b.style.display !== "none"; }, OC)) break;
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(150);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.up("Alt");
  const ta = page.locator(`${OC} .compose textarea`);
  await ta.waitFor({ timeout: 8000 });
  await ta.fill("Коментар з Огляду");
  await ta.press("Enter");
  const made = () => page.locator(`${P} .ag-it[data-key^="pin:"]`).filter({ hasText: "Коментар з Огляду" });
  await made().waitFor({ timeout: 20000 });
  assert.equal(await made().locator("[data-card-send]").count(), 1, "картка з «↑», як усі");
  await shot(page, "cards-overview-comment");
  await view(page, "layout");
  await made().locator(".ag-t").click();
  await page.waitForSelector(`${P} [data-agm-act="card-close"]`, { timeout: 15000 });
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  assert.equal(net.sends.filter(([n]) => n === "send" || n === "cards/send").length, 0, "нічого не відправлено");
  assert.deepEqual(page.__errors, []);
});

test("3: «Зовні» — та сама картка в усіх трьох видах", async (t) => {
  const { page } = await start(t, PORT_BASE + 200, "handshake");
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click();
  const state = () => page.evaluate(() => ({ way: document.querySelector('#agent-panel [data-agm="ways"] [aria-checked="true"]')?.dataset.value ?? null, composer: !!document.querySelector('#agent-panel [data-agm="composer"] .ds-reply__ta') }));
  await page.waitForTimeout(800);
  const first = await state();
  for (const v of ["flow", "overview", "layout"]) {
    await view(page, v);
    assert.deepEqual(await state(), first, v);
    await shot(page, `outside-${v}`);
  }
  assert.equal(first.way, "outside");
  assert.equal(first.composer, false);
  assert.deepEqual(page.__errors, []);
});

test("4: композер над острівцем лишається над ним у всіх видах: та сама чернетка, чип іде за видом", async (t) => {
  const env = await boot(browser, t, PORT_BASE + 300, "handshake", ["t1"], {}, { place: "island" });
  const { page } = env;
  writeFileSync(path.join(env.dirs.t1, "iterations", "it1", "flow.json"), JSON.stringify(FLOW));
  await page.reload(); await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  const ta = page.locator("#hud .ds-island__top .ds-reply__ta");
  await ta.waitFor({ timeout: 20000 });
  await ta.fill("з острівця");
  const chips = () => page.evaluate(() => [...document.querySelectorAll("#hud .ds-island__top .ds-composer__chips .ds-chip__label")].map((e) => e.textContent));
  for (const [v, label] of [["layout", "Головна"], ["flow", "Флоу"], ["overview", "Огляд"], ["layout", "Головна"]]) {
    await view(page, v);
    await ta.waitFor({ timeout: 10000 });
    assert.equal(await ta.inputValue(), "з острівця", v);
    assert.deepEqual(await chips(), [label], v);
    assert.equal(await page.locator('#hud .ds-island__top [data-agm-act="pick"]').count(), v === "layout" ? 1 : 0, `${v}: вибір елемента`);
    await shot(page, `island-${v}`);
  }
  assert.deepEqual(page.__errors, []);
});

test("5: правка тексту нотатки флоу в картках закривається: Esc і ⌘Enter прибирають поле, фокус — на заголовку картки", async (t) => {
  const env = await start(t, PORT_BASE + 400, "handshake");
  const { page } = env;
  writeFileSync(path.join(env.dirs.t1, "iterations", "it1", "flow-edits.json"), JSON.stringify({ version: 1, edits: [{ ...EDITS.edits[0], kind: "note", target: { flow: "a" }, text: "Перевірити заголовок", prev: undefined }] }));
  await page.reload(); await waitBarReady(page, 15000);
  await openInside(page);
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  const row = `${P} .ag-it[data-key="flow:fe_aaaaaa"]`;
  for (const [v, key] of [["layout", "Escape"], ["flow", "Control+Enter"]]) {
    await view(page, v);
    await page.hover(row);
    await page.click(`${row} [data-edit]`);
    await page.waitForSelector(`${row} .ag-edit`);
    await page.keyboard.press(key);
    await page.waitForSelector(`${row} .ag-edit`, { state: "detached", timeout: 5000 });
    assert.equal(await page.evaluate(() => document.activeElement?.matches(".ag-t") && document.activeElement.closest(".ag-it").dataset.key), "flow:fe_aaaaaa", v);
  }
  assert.deepEqual(page.__errors, []);
});

test("6: картка, що чекає, схована скоупом флоу: острівець каже «Чекає», і клік веде до неї", async (t) => {
  const { page, dirs } = await start(t, PORT_BASE + 500, "long_perm");
  writeFileSync(path.join(dirs.t1, "iterations", "it1", "flow-edits.json"), JSON.stringify({ version: 1, edits: [{ ...EDITS.edits[0], target: { node: "n2", field: "label", next: "Пошук" } }] }));
  await page.reload(); await waitBarReady(page, 15000);
  await openInside(page);
  await addPin(page, "Заголовок більший", 200);
  await persisted(page, "Заголовок більший");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  const card = page.locator(`${P} .ag-it[data-key^="pin:"]`).filter({ hasText: "Заголовок більший" });
  await card.locator("[data-card-send]").click();
  await card.locator(".agc-card--perm").waitFor({ timeout: 30000 });
  await view(page, "flow");
  const badge = () => page.locator('#flow-root [data-node="n2"][data-flow]').click();      // скоуп на вузол, де цієї картки нема
  const chekae = () => page.waitForFunction((q) => /Чекає/.test(document.querySelector(q)?.innerText ?? ""), COUNTER, { timeout: 15000 });
  const led = async (how) => {
    await page.locator(COUNTER).click();
    await page.waitForSelector(`${P}:not([hidden])`);
    await card.waitFor({ timeout: 10000 });
    assert.equal(await card.locator(".agc-card--perm").isVisible(), true, how);
  };
  await badge();
  await card.waitFor({ state: "detached", timeout: 10000 });
  await chekae();
  await led("панель відкрита: клік не закриває її, а веде до картки");
  await badge();
  await card.waitFor({ state: "detached", timeout: 10000 });
  await page.locator(`${P} [data-ag="close"]`).click();                      // панель закрита, скоуп лишився
  await page.waitForSelector(P, { state: "hidden" });
  await chekae();
  await led("панель закрита");
  await page.locator(COUNTER).click();                                       // нічого не сховано — пігулка знову перемикач
  await page.waitForSelector(P, { state: "hidden" });
  assert.deepEqual(page.__errors, []);
});

test("7: «Відповісти» на щойно готовій картці — в усіх трьох видах; схована скоупом флоу картка поля не має", async (t) => {
  const { page, dirs } = await start(t, PORT_BASE + 600, "handshake");
  writeFileSync(path.join(dirs.t1, "iterations", "it1", "flow-edits.json"), JSON.stringify({ version: 1, edits: [{ ...EDITS.edits[0], target: { node: "n2", field: "label", next: "Пошук" } }] }));
  await page.reload(); await waitBarReady(page, 15000);
  await openInside(page);
  await addPin(page, "Заголовок більший", 200);
  await persisted(page, "Заголовок більший");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  const card = page.locator(`${P} .ag-it[data-key^="pin:"]`).filter({ hasText: "Заголовок більший" });
  await card.hover();
  await card.locator("[data-close]").click();
  const field = card.locator(".ds-reply__ta");
  await field.waitFor({ timeout: 20000 });
  for (const v of ["layout", "flow", "overview", "flow"]) {
    await view(page, v);
    await field.waitFor({ timeout: 10000 });
    assert.equal(await field.count(), 1, v);
    await shot(page, `done-reply-${v}`);
  }
  await page.locator('#flow-root [data-node="n2"][data-flow]').click();
  await card.waitFor({ state: "detached", timeout: 10000 });
  assert.equal(await page.locator(`${P} .ag-body .ds-reply__ta`).evaluateAll((els) => els.filter((e) => e.closest('.ag-it[data-key^="pin:"]')).length), 0);
  assert.deepEqual(page.__errors, []);
});

test("8: ✓ у «Флоу» й «Огляді» кладе картку в «Готові» з «Відкрити знову», а не прибирає; відповідь з її рядка йде `cards/say` у кожному виді", async (t) => {
  const { page } = await start(t, PORT_BASE + 700, "long");
  const said = [];
  page.on("request", (r) => { if (r.method() === "POST" && /agent\/cards\/say$/.test(new URL(r.url()).pathname)) said.push(r.postDataJSON().text); });
  await openInside(page);
  const names = ["Перший пін", "Другий пін", "Третій пін"];
  for (const [i, name] of names.entries()) { await addPin(page, name, 120 + i * 90); await persisted(page, name); }
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  for (const [i, v] of ["layout", "flow", "overview"].entries()) {
    await view(page, v);
    const row = page.locator(`${P} .ag-it[data-key^="pin:"]`).filter({ hasText: names[i] });
    await row.waitFor({ timeout: 20000 });
    await row.hover();
    await row.locator("[data-close]").click();
    const field = row.locator(".ds-reply__ta");
    await field.waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);                                          // наступний знімок коментарів рядка не забирає
    assert.equal(await row.count(), 1, `${v}: картка лишилась у переліку`);
    assert.equal(await row.locator("[data-reopen]").count(), 1, `${v}: «Відкрити знову»`);
    assert.equal(await row.locator("[data-close]").count(), 0, v);
    await shot(page, `closed-${v}`);
    said.length = 0;
    await field.fill(`ще раз ${v}`);
    await field.press("Enter");
    await page.waitForFunction((n) => { const r = [...document.querySelectorAll("#agent-panel .ag-it")].find((e) => e.textContent.includes(n)); return !!r && !r.querySelector("[data-reopen]"); }, names[i], { timeout: 30000 });
    assert.deepEqual(said, [`ще раз ${v}`], v);
  }
  assert.deepEqual(page.__errors, []);
});

test("9: місце ще не обране — у «Флоу» й «Огляді» пілюля відкриває панель, у «Макеті» — над острівцем; у «Флоу» без тих, хто чекає, пілюля лічить нові правки", async (t) => {
  const env = await boot(browser, t, PORT_BASE + 750, "handshake", ["t1"], {}, { place: null });
  const { page } = env;
  const it1 = path.join(env.dirs.t1, "iterations", "it1");
  writeFileSync(path.join(it1, "flow.json"), JSON.stringify(FLOW));
  writeFileSync(path.join(it1, "flow-edits.json"), JSON.stringify(EDITS));
  await page.reload(); await waitBarReady(page, 15000);
  for (const v of ["flow", "overview"]) {
    await view(page, v);
    await page.locator(COUNTER).click();
    await page.waitForSelector(`${P}:not([hidden])`);
    assert.equal(await page.locator("#hud .ds-island__top").count(), 0, v);
    await page.locator(COUNTER).click();
    await page.waitForSelector(P, { state: "hidden" });
  }
  await view(page, "flow");
  await page.waitForFunction(() => document.querySelector('#hud [data-island="agent"] .ds-island__tally')?.textContent.trim() === "1", null, { timeout: 15000 });
  assert.equal(await page.locator('#hud .ds-island[data-state="waiting"]').count(), 0, "самі нові правки — не «Чекає»");
  assert.equal(await page.locator('#hud [data-island="agent"] [data-am-state="ask"]').count(), 0, "і без бурштину");
  await view(page, "layout");
  await page.locator(COUNTER).click();
  await page.waitForSelector("#hud .ds-island__top");
  assert.equal(await page.locator(P).isHidden(), true);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
