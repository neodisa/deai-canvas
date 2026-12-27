/**
 * Відкрита картка й запит агента в переліку — у справжньому браузері з підробним `claude`:
 *   1 картка в роботі відкривається своєю розмовою: голова з «До карток», поле з номером коментаря, «↑» вимкнена з причиною; Esc вертає в перелік і фокус
 *   2 дозвіл відповідається прямо в картці; «Завжди» за правкою — за інструментом
 *   3 питання: вибране переживає опит, відповідь іде розмові картки
 *   4 картка, що повернулась: у розмові видно хід, дописане поле шле картку знову
 *   5–7 що на кнопці режиму, те й іде: «План», вибраний під час ходу, — з поля картки й із «↑» після «Чату»; «Правки» після прийнятого плану,
 *       також після повторного відкриття картки й перезавантаження
 *   8 завершений хід, а картка чекає на дизайнера: острівець каже «Чекає»
 *   11 «План», вибраний на картці без розмови, переживає «назад»
 *   12–13 останньою репліка агента, а хід урвано: картка повернута з причиною й «↑», а не «чекає»
 *   14–17 після перезавантаження кнопка картки не називає чужого режиму ні на мить і шле свій: повільний потік, пізні відповіді
 *   9–10 віддана з переліку картка йде суворішим із двох режимів (підвалу й власного): після збою, «Віддати всі», знята з черги
 */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { boot, FAKE, openInsideRaw, addPin, persisted, field, send, COUNTER, P, ROOT } from "./_agent-kit.mjs";

import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";

const PORT_BASE = 27700;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser.close(); });

/** Свій сценарій підробного `claude` (не з переліку `SCENARIOS`). */
function fakeCustom(scenario) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-card-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], json.loads(sys.argv[3])), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(scenario)], { encoding: "utf8" }).trim();
}
const rowOf = (page, text) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: text });
async function handed(t, port, scenario, text) {
  const { page } = await boot(browser, t, port, scenario);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, text, 80);
  await persisted(page, text);
  await rowOf(page, text).locator("[data-card-send]").click();
  return page;
}

test("1: картка в роботі відкривається своєю розмовою; дописане тримає сервер і × його забирає; Esc вертає в перелік і фокус на заголовок", async (t) => {
  const page = await handed(t, PORT_BASE, "long", "Альфа");
  await page.waitForFunction(() => /працює/.test(document.querySelector("#agent-panel .ag-body .ag-w")?.textContent ?? ""), null, { timeout: 20000 });
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await page.waitForFunction(() => /start/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 20000 });
  assert.equal(await field(page).getAttribute("placeholder"), "Відповісти по коментарю 1");
  await field(page).fill("ще слово");
  await send(page).click();                                                  // картка в роботі: слова тримає сервер
  await page.waitForFunction(() => /ще слово/.test(document.querySelector("#agent-panel .agc-kept")?.textContent ?? ""), null, { timeout: 20000 });
  assert.equal(await field(page).inputValue(), "");
  await page.locator(`${P} .agc-kept button`).click();
  await page.locator(`${P} .agc-kept`).waitFor({ state: "detached", timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="tabs"]`).count(), 0);
  await field(page).press("Escape");
  await page.waitForSelector(`${P} [data-agm="tabs"]`);
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 0);
  await page.waitForFunction(() => document.activeElement?.matches("#agent-panel button.ag-t"), null, { timeout: 5000 });
  assert.deepEqual(page.__errors, []);
});

test("2: дозвіл відповідається прямо в картці переліку", async (t) => {
  const page = await handed(t, PORT_BASE + 100, "perm_write", "Бета");
  const row = rowOf(page, "Бета");
  await row.locator(".agc-card--perm").waitFor({ timeout: 20000 });
  assert.equal(await row.locator('[data-option="allow_always"]').getAttribute("data-tip"), "Завжди для цього");
  assert.equal(await page.evaluate(() => { const p = document.querySelector("#agent-panel").getBoundingClientRect(); return [...document.querySelectorAll("#agent-panel .ag-it .agc-card button")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; }); }), true, "кнопки запиту не виходять за панель");
  await page.waitForTimeout(700);
  await row.locator('[data-option="allow_once"]').click();
  await row.locator(".agc-card--perm").waitFor({ state: "detached", timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-cardhead`).count(), 0, "клік у запиті картку не відкриває");
  assert.deepEqual(page.__errors, []);
});

test("3: питання — вибране переживає опит, відповідь іде розмові картки", async (t) => {
  const page = await handed(t, PORT_BASE + 200, "ask", "Гама");
  const row = rowOf(page, "Гама");
  await row.locator(".agc-card--ask").waitFor({ timeout: 20000 });
  for (const fs of await row.locator("fieldset").all()) await fs.locator(".agc-opt").first().click();
  await page.waitForTimeout(2500);
  assert.equal(await row.locator("input:checked").count(), await row.locator("fieldset").count());
  await row.locator('[data-agm-act="ask-accept"]').click();
  await row.locator(".agc-card--ask").waitFor({ state: "detached", timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("4: картка, що повернулась, показує хід і шле дописане разом із собою", async (t) => {
  const page = await handed(t, PORT_BASE + 300, "two_turns", "Дельта");
  await rowOf(page, "Дельта").locator("[data-card-send]").waitFor({ state: "attached", timeout: 30000 });
  await rowOf(page, "Дельта").locator("button.ag-t").click();
  await page.waitForFunction(() => /one/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 20000 });
  await field(page).fill("ще раз, будь ласка");
  await send(page).click();
  await page.waitForFunction(() => /two/.test(document.querySelector("#agent-panel .agc-chat")?.textContent ?? ""), null, { timeout: 30000 });
  assert.equal(await field(page).inputValue(), "");
  assert.deepEqual(page.__errors, []);
});

const modeBtn = (page) => page.locator(`${P} [data-agm-menu="mode"]`);
const labelIs = async (page, word, why) => {
  await page.waitForFunction((w) => document.querySelector('#agent-panel [data-agm-menu="mode"]')?.textContent.trim().startsWith(w), word, { timeout: 20000 })
    .catch(async () => assert.equal((await modeBtn(page).innerText()).trim(), word, why));
};
const pick = async (page, value) => { await modeBtn(page).click(); await page.locator(`${P} #agc-menu-mode [data-value="${value}"]`).click(); };
const sentBy = async (page, route, act) => {
  const [request] = await Promise.all([page.waitForRequest((r) => r.url().endsWith(`/api/agent/${route}`), { timeout: 20000 }), act()]);
  return JSON.parse(request.postData());
};
const chatSays = (page, word) => page.waitForFunction((w) => [...document.querySelectorAll("#agent-panel .agc-chat *")].some((e) => !e.children.length && e.textContent.trim() === w), word, { timeout: 30000 });
const answer = async (page, option) => {
  const card = page.locator(`${P} .agc-chat .agc-card--perm`).last();
  await card.waitFor({ timeout: 30000 });
  await page.waitForTimeout(700);
  await card.locator(`[data-option="${option}"]`).click();
};

test("5: «План», вибраний під час ходу картки: після «Відхилити» кнопка каже «План», і з поля картки йде plan", async (t) => {
  const page = await handed(t, PORT_BASE + 400, "perm_two_turns", "Епсилон");
  await rowOf(page, "Епсилон").locator("button.ag-t").click();
  await page.locator(`${P} .agc-chat .agc-card--perm`).waitFor({ timeout: 30000 });
  await pick(page, "plan");
  await labelIs(page, "План", "під час ходу");
  await answer(page, "reject_once");
  await chatSays(page, "one");
  await page.waitForTimeout(2500);
  await labelIs(page, "План", "після ходу");
  await field(page).fill("подумай ще");
  assert.equal((await sentBy(page, "cards/say", () => field(page).press("Enter"))).mode, "plan");
  assert.deepEqual(page.__errors, []);
});

test("6: «План», вибраний у «Чаті» під час ходу: «↑» картки після нього шле plan", async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 500, "perm_two_turns");
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await field(page).fill("почни");
  await send(page).click();
  await page.locator(`${P} .agc-chat .agc-card--perm`).waitFor({ timeout: 30000 });
  await pick(page, "plan");
  await answer(page, "reject_once");
  await chatSays(page, "one");
  await page.waitForTimeout(2500);
  await labelIs(page, "План", "після ходу чату");
  await addPin(page, "Дзета", 80);
  await persisted(page, "Дзета");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  assert.equal((await sentBy(page, "cards/send", () => rowOf(page, "Дзета").locator("[data-card-send]").click())).mode, "plan");
  assert.deepEqual(page.__errors, []);
});

test("7: прийнятий план: кнопка каже «Правки», і наступні слова картки йдуть із acceptEdits — зараз, після повторного відкриття й після перезавантаження", async (t) => {
  /* Кожен процес грає ходи з початку; `ExitPlanMode` — лише в режимі плану, тож після прийнятого плану кожен хід відповідає одним «one». */
  const plan = { op: "tool", id: "toolu_plan", name: "ExitPlanMode", input: { plan: "p" }, permission: true, result: "ok", only_mode: "plan" };
  const scenario = fakeCustom({ after_plan: "default", turns: [[plan, { op: "text", chunks: ["one"] }]] });
  const { page } = await boot(browser, t, PORT_BASE + 600, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: scenario });
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await pick(page, "plan");
  await labelIs(page, "План", "вибір до віддачі");
  await addPin(page, "Ета", 80);
  await persisted(page, "Ета");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  assert.equal((await sentBy(page, "cards/send", () => rowOf(page, "Ета").locator("[data-card-send]").click())).mode, "plan");
  await rowOf(page, "Ета").locator("button.ag-t").click();
  await answer(page, "allow_once");
  await chatSays(page, "one").catch(async (e) => { console.log("CHAT", (await page.locator(P).innerText()).replace(/\n/g, " / ")); throw e; });
  await page.waitForTimeout(2500);
  const replies = () => page.evaluate(() => [...document.querySelectorAll("#agent-panel .agc-chat *")].filter((e) => !e.children.length && e.textContent.trim() === "one").length);
  const words = async (text, why) => {
    await labelIs(page, "Правки", why);
    await field(page).fill(text);
    const had = await replies();
    assert.equal((await sentBy(page, "cards/say", () => field(page).press("Enter"))).mode, "acceptEdits", why);
    await page.waitForFunction((n) => [...document.querySelectorAll("#agent-panel .agc-chat *")].filter((e) => !e.children.length && e.textContent.trim() === "one").length > n, had, { timeout: 30000 });
    await page.waitForTimeout(2500);
  };
  await words("роби", "одразу після плану");
  await field(page).press("Escape");
  await rowOf(page, "Ета").locator("button.ag-t").click();
  await words("далі", "після повторного відкриття");
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await rowOf(page, "Ета").locator("button.ag-t").click();
  await words("ще", "після перезавантаження");
  assert.deepEqual(page.__errors, []);
});

test("8: агент відповів словами й коментар не закрив: хід скінчено, а картка чекає — острівець каже «Чекає», не «Готово»", async (t) => {
  const page = await handed(t, PORT_BASE + 700, "two_turns", "Тета");
  await page.locator(`${P} .ag-grp`, { hasText: "Чекають на вас" }).locator(".ag-it", { hasText: "Тета" }).waitFor({ timeout: 40000 });
  const pill = () => page.evaluate(() => [document.querySelector("#hud .ds-island")?.dataset.state, document.querySelector("#hud .ds-island__live")?.textContent.trim()]);
  const seen = [];                                   // до кінця ходу пілюля ще «Агент»; «Готово» не сміє зʼявитись узагалі
  for (let i = 0; i < 16; i += 1) { await page.waitForTimeout(500); seen.push((await pill())[0]); }
  assert.ok(!seen.includes("done"), seen.join());
  assert.equal(seen.at(-1), "waiting", seen.join());
  assert.deepEqual(page.__errors, []);
});

/* Картка, віддана з переліку, іде суворішим із двох режимів: підвалу (типово «Правки») й власного; перевіряється за argv підробного `claude`. */
const logged = (scenario) => { const argv = JSON.parse(scenario); return argv[argv.indexOf("--log") + 1]; };
const modesRun = (file) => readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.kind === "argv").map((l) => l.msg[l.msg.indexOf("--permission-mode") + 1]);
const until = async (read, want, why) => {
  for (let i = 0; i < 150 && JSON.stringify(read()) !== JSON.stringify(want); i += 1) await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(read(), want, why);
};
const lineOf = (page, text) => rowOf(page, text).locator(".ag-w").innerText();
async function withCards(t, port, scenario, texts) {
  const fake = typeof scenario === "string" ? FAKE(scenario) : fakeCustom(scenario);
  const { page } = await boot(browser, t, port, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake });
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  for (const [i, text] of texts.entries()) { await addPin(page, text, 80 + i * 90); await persisted(page, text); }
  return { page, log: logged(fake) };
}
/** Відкрити картку, вибрати режим, віддати з її поля й вернутись у перелік. */
async function sentFromCard(page, text, mode) {
  await rowOf(page, text).locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await pick(page, mode);
  await field(page).fill("зроби");
  assert.equal((await sentBy(page, "cards/say", () => field(page).press("Enter"))).mode, mode, "у відкритій картці вирішує її кнопка");
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await page.waitForSelector(`${P} [data-agm="tabs"]`);
}

test("9: картка зі своїм «План» і «Питати»: після збою «↑» рядка й «Віддати всі» не підіймають їх до «Правок», і рядок це каже", async (t) => {
  const { page, log } = await withCards(t, PORT_BASE + 800, "crash", ["Альфа", "Бета", "Гамма"]);
  await sentFromCard(page, "Альфа", "plan");
  await sentFromCard(page, "Бета", "manual");
  await until(() => modesRun(log), ["plan", "manual"], "з відкритих карток");
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel [data-card-send]").length === 3, null, { timeout: 30000 });
  assert.match(await lineOf(page, "Альфа"), /· План$/);
  assert.match(await lineOf(page, "Бета"), /· Питати$/);
  assert.doesNotMatch(await lineOf(page, "Гамма"), /План|Питати|Правки/);
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await until(() => modesRun(log), ["plan", "manual", "plan"], "А: «↑» на рядку картки, що впала");
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel [data-card-send]").length === 3, null, { timeout: 30000 });
  await page.locator(`${P} [data-card-all]`).click();
  await until(() => modesRun(log), ["plan", "manual", "plan", "plan", "manual", "acceptEdits"], "«Віддати всі»: кожна картка своїм");
  assert.deepEqual(page.__errors, []);
});

test("10: картку з «План» знято з черги: «↑» на її рядку шле plan, а «План» у підвалі суворіший за картку й мовчить у рядку", async (t) => {
  const { page, log } = await withCards(t, PORT_BASE + 900, "long", ["Альфа", "Бета"]);
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await until(() => modesRun(log), ["acceptEdits"], "перша в роботі");
  await sentFromCard(page, "Бета", "plan");
  await rowOf(page, "Бета").locator("[data-card-cancel]").click();
  await rowOf(page, "Бета").locator("[data-card-send]").waitFor({ timeout: 20000 });
  assert.match(await lineOf(page, "Бета"), /· План$/);
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await pick(page, "plan");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.waitForFunction(() => ![...document.querySelectorAll("#agent-panel .ag-it .ag-w")].some((e) => /План/.test(e.textContent)), null, { timeout: 10000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await pick(page, "acceptEdits");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  await page.waitForFunction(() => [...document.querySelectorAll("#agent-panel .ag-it .ag-w")].some((e) => /· План$/.test(e.textContent)), null, { timeout: 10000 });
  assert.equal((await sentBy(page, "cards/send", () => rowOf(page, "Бета").locator("[data-card-send]").click())).modes["local:" + (await rowOf(page, "Бета").getAttribute("data-key")).split(":")[1]], "plan");
  await rowOf(page, "Альфа").locator("[data-card-cancel]").click();
  await until(() => modesRun(log), ["acceptEdits", "plan"], "Б: знята з черги йде своїм «План»");
  assert.deepEqual(page.__errors, []);
});

test("11: «План», вибраний на картці без розмови, не губиться: рядок каже «· План», повторно відкрита картка теж, і «↑» шле plan", async (t) => {
  const { page, log } = await withCards(t, PORT_BASE + 1000, "long", ["Альфа"]);
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await pick(page, "plan");
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await page.waitForFunction(() => [...document.querySelectorAll("#agent-panel .ag-it .ag-w")].some((e) => /· План$/.test(e.textContent)), null, { timeout: 10000 });
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await labelIs(page, "План", "повторно відкрита картка");
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  const body = await sentBy(page, "cards/send", () => rowOf(page, "Альфа").locator("[data-card-send]").click());
  assert.deepEqual(Object.values(body.modes), ["plan"]);
  await until(() => modesRun(log), ["plan"], "claude запущено в режимі плану");
  assert.deepEqual(page.__errors, []);
});

test("12: слова з поля рядка картці зі своїм «План»: вікно шле plan, і навіть коли запит каже «Правки», сервер бере режим картки", async (t) => {
  const { page, log } = await withCards(t, PORT_BASE + 1100, "crash", ["Альфа"]);
  await sentFromCard(page, "Альфа", "plan");
  await until(() => modesRun(log), ["plan"], "з відкритої картки");
  await rowOf(page, "Альфа").locator("[data-card-send]").waitFor({ timeout: 30000 });
  await page.evaluate(async () => {                                 // відповідь агента в нитці: лише тоді в рядку є поле
    const headers = { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", "Content-Type": "application/json" };
    const got = await (await fetch("/t/t1/api/local-comments", { headers })).json();
    const comments = got.comments ?? got;
    comments[0].replies = [...(comments[0].replies ?? []), { id: "r-ask", author: "AI", agent: true, text: "Який?", ts: "26.12.2026 12:00" }];
    await fetch("/t/t1/api/local-comments", { method: "POST", headers, body: JSON.stringify({ comments }) });
  });
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  const words = rowOf(page, "Альфа").locator(".ds-reply__ta");
  await words.waitFor({ timeout: 20000 });
  const got = [];
  await page.route(/\/api\/agent\/cards\/(say|send)$/, async (route) => {      // режим картки змінився між малюванням і запитом: вікно ще каже «Правки»
    const body = route.request().postDataJSON();
    got.push(body);
    await route.continue({ postData: JSON.stringify({ ...body, mode: "acceptEdits", modes: {} }) });
  });
  await words.fill("синій");
  await words.press("Enter");
  await until(() => modesRun(log), ["plan", "plan"], "слова з рядка");
  assert.equal(got[0].text, "синій");
  assert.equal(got[0].mode, "plan");
  assert.deepEqual(Object.values(got[0].modes), ["plan"]);
  await rowOf(page, "Альфа").locator("[data-card-send]").click({ timeout: 30000 });
  await until(() => modesRun(log), ["plan", "plan", "plan"], "«↑» рядка");
  assert.deepEqual(Object.values(got[1].modes), ["plan"]);
  assert.deepEqual(page.__errors, []);
});

test("13: агент написав у нитку, і хід урвав ліміт: рядок і картка кажуть причину й коли скинеться, слова збережені, «↑» віддає знову з ними", async (t) => {
  const cut = { turns: [[{ op: "hold" }, { op: "rate", status: "rejected", resets: 7200 }, { op: "result", error: "limit" }]] };
  const { page, log } = await withCards(t, PORT_BASE + 1200, cut, ["Альфа"]);
  const said = () => readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.kind === "user");
  const runs = () => said().length;
  await rowOf(page, "Альфа").locator("[data-card-send]").click();
  await until(runs, 1, "перший хід");
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await field(page).fill("ще слово");
  await send(page).click();
  await page.waitForFunction(() => /ще слово/.test(document.querySelector("#agent-panel .agc-kept")?.textContent ?? ""), null, { timeout: 20000 });
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await page.waitForSelector(`${P} [data-agm="tabs"]`);
  await page.evaluate(async () => {                                 // репліка агента про хід роботи, доки хід іще йде
    const headers = { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", "Content-Type": "application/json" };
    const got = await (await fetch("/t/t1/api/local-comments", { headers })).json();
    const comments = got.comments ?? got;
    comments[0].replies = [...(comments[0].replies ?? []), { id: "r-half", author: "AI", agent: true, text: "Половину зробив", ts: "26.12.2026 12:00" }];
    await fetch("/t/t1/api/local-comments", { method: "POST", headers, body: JSON.stringify({ comments }) });
  });
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await rowOf(page, "Альфа").waitFor({ timeout: 20000 });
  writeFileSync(`${log}.release`, "");
  const up = rowOf(page, "Альфа").locator("[data-card-send]");
  await up.waitFor({ timeout: 30000 });
  const line = await rowOf(page, "Альфа").innerText();
  assert.match(line, /ліміт/);
  assert.match(line, /\d\d:\d\d/);
  assert.match(line, /ще слово/);
  assert.equal(await up.isEnabled(), true);
  assert.equal(await page.locator(`${P} .ag-body`).getByText("Чекають на вас").count(), 0);
  assert.equal(await page.locator(`${P} [data-card-all]`).count(), 1);
  await up.click();
  await until(runs, 2, "«↑» рядка");
  assert.match(JSON.parse(said().at(-1).msg).message.content.map((c) => c.text ?? "").join("\n"), /ще слово/);
  await up.waitFor({ timeout: 30000 });                               // знову ліміт
  await rowOf(page, "Альфа").locator("button.ag-t").click();
  await page.waitForSelector(`${P} .agc-cardhead`, { timeout: 20000 });
  await page.waitForFunction(() => /ліміт/.test(document.querySelector("#agent-panel .agc-why")?.textContent ?? ""), null, { timeout: 20000 });
  assert.equal(await field(page).inputValue(), "");
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm-act="send"]')?.disabled === false, null, { timeout: 20000 });
  await send(page).click();
  await until(runs, 3, "«↑» відкритої картки з порожнім полем");
  assert.deepEqual(page.__errors, []);
});

/** Усі значення, які кнопка режиму встигла намалювати (порожнє — «ще не знаємо»), з цієї миті. */
const paints = (page) => page.evaluate(() => {
  window.__modes = [];
  const look = () => { if (!document.querySelector("#agent-panel .agc-cardhead")) return; const v = document.querySelector("#agent-panel [data-agm-mode]")?.getAttribute("data-agm-mode"); if (v && window.__modes.at(-1) !== v) window.__modes.push(v); };
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true });
});
/** Повільний потік: кожна подія доходить через 150 мс після попередньої, тож усе проміжне встигає намалюватись і бути натиснутим. */
const slowStream = () => {
  const add = EventSource.prototype.addEventListener;
  let due = 0;
  EventSource.prototype.addEventListener = function (type, fn, o) {
    return add.call(this, type, (m) => { due = Math.max(due, performance.now()) + 150; setTimeout(() => fn(m), due - performance.now()); }, o);
  };
};
const chatSaysInCard = async (page, text) => {
  await rowOf(page, text).locator("button.ag-t").click();
  await chatSays(page, "Hello");
  await page.waitForTimeout(2500);
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await page.waitForSelector(`${P} [data-agm="tabs"]`);
};
const reloaded = async (page, footer) => {
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await pick(page, footer);
  await labelIs(page, { plan: "План", acceptEdits: "Правки" }[footer], "підвал");
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
};

for (const [n, first, own, footer, port] of [[14, "plan", "acceptEdits", "plan", 1300], [15, "acceptEdits", "plan", "acceptEdits", 1400]]) {
  test(`${n}: після перезавантаження картка зі своїм «${own}» (підвал — «${footer}») не показує чужого режиму ні на мить: минулі зміни режиму в потоці не повторюються`, async (t) => {
    const { page, log } = await withCards(t, PORT_BASE + port, "handshake", ["Альфа"]);
    const turns = () => readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.kind === "user").length;
    await sentFromCard(page, "Альфа", first);
    await until(turns, 1, "перший хід");
    await rowOf(page, "Альфа").locator("[data-card-send], button.ag-t").first().waitFor();
    await rowOf(page, "Альфа").locator("button.ag-t").click();
    await chatSays(page, "Hello");
    await pick(page, own);
    await field(page).fill("ще");
    await field(page).press("Enter");
    await until(turns, 2, "другий хід");
    await page.waitForTimeout(2500);
    await page.addInitScript(slowStream);
    await reloaded(page, footer);
    await paints(page);
    await rowOf(page, "Альфа").locator("button.ag-t").click();
    await chatSays(page, "Hello");
    await page.waitForTimeout(6000);                             // увесь потік повільно дійшов
    assert.deepEqual((await page.evaluate(() => window.__modes)), [own]);
    assert.deepEqual(page.__errors, []);
  });
}

for (const [n, own, footer, port] of [[16, "acceptEdits", "plan", 1500], [17, "plan", "acceptEdits", 1600]]) {
  test(`${n}: відповіді переліку, розмови картки й чатів спізнюються по черзі: картка («${own}», підвал «${footer}») і набране одразу йдуть зі своїм режимом`, async (t) => {
    const { page } = await withCards(t, PORT_BASE + port, "handshake", ["Альфа"]);
    await sentFromCard(page, "Альфа", own);
    await chatSaysInCard(page, "Альфа");
    await reloaded(page, footer);
    for (const late of ["cards/chat", "cards?", "chats"]) {
      const match = (url) => url.pathname.endsWith(`/api/agent/${late.replace("?", "")}`);
      await page.route(match, async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue().catch(() => {}); });
      await page.reload();
      await waitBarReady(page, 15000);
      if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
      await rowOf(page, "Альфа").locator("button.ag-t").waitFor({ timeout: 30000 });
      await paints(page);
      await rowOf(page, "Альфа").locator("button.ag-t").click();
      await field(page).fill(`слово ${late}`, { timeout: 30000 });
      assert.equal((await sentBy(page, "cards/say", () => field(page).press("Enter"))).mode, own, late);
      await page.waitForTimeout(3000);
      assert.deepEqual(await page.evaluate(() => window.__modes), [own], late);
      await page.locator(`${P} [data-agm-act="card-close"]`).click();
      await page.unroute(match);
    }
    assert.deepEqual(page.__errors, []);
  });
}

test("18: поле рядка й «↑» одразу після перезавантаження несуть суворіший режим картки й підвалу — в обидва боки", async (t) => {
  for (const [i, [own, footer]] of [["plan", "acceptEdits"], ["acceptEdits", "plan"]].entries()) {
    const { page } = await withCards(t, PORT_BASE + 1700 + i * 100, "handshake", ["Альфа"]);
    await sentFromCard(page, "Альфа", own);
    await chatSaysInCard(page, "Альфа");
    const goes = (body) => Object.values(body.modes ?? {})[0] ?? body.mode;
    await reloaded(page, footer);
    assert.equal(goes(await sentBy(page, "cards/send", () => rowOf(page, "Альфа").locator("[data-card-send]").click())), "plan", `«↑»: ${own} / ${footer}`);
    await chatSaysInCard(page, "Альфа");
    await page.reload();
    await waitBarReady(page, 15000);
    if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
    const words = rowOf(page, "Альфа").locator(".ds-reply__ta");
    await words.fill("ще");
    assert.equal(goes(await sentBy(page, "cards/say", () => words.press("Enter"))), "plan", `поле рядка: ${own} / ${footer}`);
    assert.deepEqual(page.__errors, []);
  }
});

guardRealDeai();
