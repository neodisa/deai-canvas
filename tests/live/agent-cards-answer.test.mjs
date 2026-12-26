/**
 * Слова картці з поля рядка й відкритої картки — у справжньому браузері. Усе робить один виклик `cards/say`: вікно лише шле й показує.
 *   1 запит не дійшов — нитка ціла (і старі слова дизайнера й агента), набране в полі
 *   2 відповідь дійшла — поле порожнє, другий Enter нічого не пише
 *   3 відповідь одразу після ✓, яка ще записується, — коментар відкритий, картка працює
 *   4 готова картка, перша спроба впала — повтор віддає й відкриває
 *   5 відмову видно, хоч композер на екрані
 *   6 відповідь сервера загубилась — повтор не пише вдруге
 *   далі — те саме слово двічі, «Зовні», рядок і відкрита картка разом, зміна задачі під час запиту
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, MODE, P, addPin, boot, openInsideRaw, persisted } from "./_agent-kit.mjs";

const PORT_BASE = 30500;
let browser;
test.before(async () => { browser = await chromium.launch({ channel: "chromium" }); });
test.after(async () => { await browser?.close(); });

const rowOf = (page) => page.locator(`${P} .ag-body .ag-it`).filter({ hasText: "Альфа" });
const field = (page) => rowOf(page).locator(".ds-reply__ta");
const comments = (page, body) => page.evaluate(async (rows) => {
  const headers = { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", "Content-Type": "application/json" };
  if (rows) return (await fetch("/t/t1/api/local-comments", { method: "POST", headers, body: JSON.stringify({ comments: rows }) })).status;
  const j = await (await fetch("/t/t1/api/local-comments", { headers })).json();
  return j.comments ?? j;
}, body ?? null);
const replies = async (page) => (await comments(page))[0].replies.map((r) => r.text);
function watch(page) {
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/cards\/(say|send)$/.test(new URL(r.url()).pathname)) sent.push(r.url().endsWith("say") ? JSON.parse(r.postData()).text : "send"); });
  return sent;
}
const onSay = (page, fn) => page.route("**/api/agent/cards/say", fn);
const slowSay = (page, ms) => onSay(page, async (route) => { await new Promise((r) => setTimeout(r, ms)); return route.continue().catch(() => {}); });
const answer = async (page, text) => { await field(page).fill(text); await field(page).press("Enter"); };
const until = async (page, what) => { for (const by = Date.now() + 30000; !(await what()) && Date.now() < by;) await page.waitForTimeout(200); assert.ok(await what(), "не дочекались"); };
const layer = (page) => page.evaluate(() => document.querySelector("#frame").contentWindow.CommentLayer.comments[0].replies.map((r) => r.text));
const toastOf = (page, re) => page.locator("#cv-toast").filter({ hasText: re });
const outside = async (page) => { await page.locator(`${P} [data-agm="ways"] [data-value="outside"]`).click(); await page.waitForTimeout(2000); };

async function asked(t, port, tasks = ["t1"], more = []) {
  const { page } = await boot(browser, t, PORT_BASE + (port % 300), "long", tasks);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, "Альфа", 80);
  await persisted(page, "Альфа");
  await thread(page, [...more, { id: "r1", author: "AI", agent: true, text: "Який?", ts: "25.12.2026 12:00" }]);
  return page;
}
/** Нитка першого піна у файлі, далі — свіжа сторінка з відкритою панеллю. */
async function thread(page, add) {
  const rows = await comments(page);
  rows[0].replies = [...(rows[0].replies ?? []), ...add];
  await comments(page, rows);
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await field(page).waitFor({ timeout: 20000 });
}
/** Щойно готова картка: пін, закритий ✓ руками. */
async function done(t, port, scenario = "long") {
  const { page } = await boot(browser, t, PORT_BASE + (port % 300), scenario);
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, "Альфа", 80);
  await persisted(page, "Альфа");
  return page;
}
const tick = async (page) => { await rowOf(page).hover(); await rowOf(page).locator("[data-close]").click(); await field(page).waitFor({ timeout: 20000 }); };
const goTask = async (page, id) => {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id);
  await page.waitForSelector(COUNTER);
};

test("1: запит не дійшов — нитка ціла, і старі слова, і набране; наступний запис шару нічого не губить", { timeout: 120000 }, async (t) => {
  const old = [{ id: "d1", author: "Я", text: "ні", ts: "25.12.2026 11:00" }, { id: "a1", author: "AI", agent: true, text: "ні", ts: "25.12.2026 11:01" }];
  const page = await asked(t, 0, ["t1"], old);
  await onSay(page, (route) => route.abort());
  await answer(page, "ні");
  await toastOf(page, /./).waitFor({ timeout: 20000 });
  assert.equal(await field(page).inputValue(), "ні");
  assert.deepEqual([await replies(page), await layer(page)], [["ні", "ні", "Який?"], ["ні", "ні", "Який?"]]);
  await addPin(page, "Бета", 200);                             // наступний запис шару
  await persisted(page, "Бета");
  assert.deepEqual((await comments(page)).find((c) => c.text.includes("Альфа")).replies.map((r) => r.text), ["ні", "ні", "Який?"]);
});

test("2: відповідь дійшла — поле порожнє, другий Enter нічого не пише", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 100);
  await outside(page);
  const sent = watch(page);
  await answer(page, "вісім");
  await until(page, async () => (await replies(page)).includes("вісім"));
  await page.waitForTimeout(1500);
  if (await field(page).count()) { assert.equal(await field(page).inputValue(), ""); await field(page).press("Enter"); }
  await page.waitForTimeout(1500);
  assert.deepEqual([await replies(page), sent], [["Який?", "вісім"], ["вісім"]]);
  assert.deepEqual(page.__errors, []);
});

test("3: відповідь одразу після ✓, яка ще записується, — коментар відкритий, картка працює", { timeout: 180000 }, async (t) => {
  const page = await done(t, 200);
  await page.route("**/api/local-comments", async (route) => { await new Promise((r) => setTimeout(r, 700)); return route.continue().catch(() => {}); });
  const sent = watch(page);
  await tick(page);
  await answer(page, "ще трохи");
  await until(page, async () => sent.length > 0);
  await page.waitForTimeout(5000);
  const c = (await comments(page))[0];
  assert.deepEqual([c.status, c.replies?.map((r) => r.text) ?? [], sent], ["open", [], ["ще трохи"]]);
  await rowOf(page).locator("button.ag-t").click();
  await page.locator(`${P} .agc-user`).filter({ hasText: "ще трохи" }).waitFor({ timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("4: готова картка, перша спроба впала — повтор віддає, коментар відкритий, рядок не в «Готових»", { timeout: 180000 }, async (t) => {
  const page = await done(t, 300);
  await outside(page);
  await tick(page);
  let n = 0;
  await onSay(page, (route) => (n++ ? route.continue() : route.fulfill({ status: 500, contentType: "application/json", body: "{}" })));
  const sent = watch(page);
  await answer(page, "ще трохи");
  await toastOf(page, /./).waitFor({ timeout: 20000 });
  assert.deepEqual([await field(page).inputValue(), (await comments(page))[0].status], ["ще трохи", "resolved"]);
  await field(page).press("Enter");
  await until(page, async () => (await comments(page))[0].status === "open");
  await page.waitForTimeout(2000);
  assert.equal(sent.length, 2);
  assert.equal(await rowOf(page).locator("[data-close]").count(), 1, "рядок серед відкритих");
  assert.deepEqual(page.__errors, []);
});

test("5: відмову видно, хоч композер на екрані", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 400);
  assert.ok(await page.locator(`${P} [data-agm="composer"]`).isVisible());
  await onSay(page, (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "no-card" }) }));
  await answer(page, "вісім");
  await toastOf(page, /./).waitFor({ timeout: 20000 });
  assert.equal(await field(page).inputValue(), "вісім");
});

test("6: відповідь сервера загубилась — репліка у файлі одна й після повтору, поле порожніє", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 500);
  await outside(page);
  let n = 0;
  await onSay(page, async (route) => {
    if (n++) return route.continue();
    await route.fetch();
    return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
  });
  await answer(page, "вісім");
  await toastOf(page, /./).waitFor({ timeout: 20000 });
  assert.equal(await field(page).inputValue(), "вісім");
  await field(page).press("Enter");
  await until(page, async () => n === 2);
  await page.waitForTimeout(2000);
  assert.deepEqual(await replies(page), ["Який?", "вісім"]);
  if (await field(page).count()) assert.equal(await field(page).inputValue(), "");
});

test("7: те саме слово, набране двічі, записане двічі", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 600);
  await outside(page);
  await answer(page, "ні");
  await until(page, async () => (await replies(page)).length === 2);
  await page.waitForTimeout(1500);
  await tick(page);                                           // та сама картка вдруге чекає на слово: щойно готовий рядок
  assert.equal(await field(page).inputValue(), "");
  await answer(page, "ні");
  await until(page, async () => (await replies(page)).length === 3 && (await comments(page))[0].status === "open");
  assert.deepEqual(await replies(page), ["Який?", "ні", "ні"]);
});

test("8: «Зовні», картка після самих слів — стрілка під час запиту не віддає без слів", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 700);
  await outside(page);
  const sent = watch(page);
  await slowSay(page, 2500);
  await answer(page, "вісім");
  await page.waitForTimeout(500);
  assert.equal(await field(page).inputValue(), "вісім", "доки йде, набране в полі");
  const up = rowOf(page).locator("[data-card-send]");
  if (await up.count()) await up.click({ force: true });
  await until(page, async () => (await replies(page)).includes("вісім"));
  await page.waitForTimeout(1000);
  assert.deepEqual([await replies(page), sent], [["Який?", "вісім"], ["вісім"]]);
  assert.deepEqual(page.__errors, []);
});

test("9: рядок і відкрита картка разом — одна чернетка, один виклик", { timeout: 120000 }, async (t) => {
  const page = await asked(t, 800);
  const sent = watch(page);
  await slowSay(page, 3000);
  await field(page).fill("вісім");
  await rowOf(page).locator("button.ag-t").click();
  const own = page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);
  await own.waitFor({ timeout: 20000 });
  assert.equal(await own.inputValue(), "вісім");
  await own.press("Enter");
  await page.waitForTimeout(500);
  await own.press("Enter");
  await until(page, async () => (await replies(page)).includes("вісім"));
  await until(page, async () => (await own.inputValue()) === "");
  assert.deepEqual([await replies(page), sent], [["Який?", "вісім"], ["вісім"]]);
  assert.deepEqual(page.__errors, []);
});

test("10: задачу змінили під час запиту — без тосту в чужій задачі, повернувшись, поле порожнє; відмова — набране чекає", { timeout: 180000 }, async (t) => {
  for (const [port, fail] of [[900, false], [1000, true]]) {
    const page = await asked(t, port, ["t1", "t2"]);
    await outside(page);
    await onSay(page, async (route) => {
      await new Promise((r) => setTimeout(r, 3000));
      return fail ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.continue().catch(() => {});
    });
    await answer(page, "вісім");
    await page.waitForTimeout(500);
    await goTask(page, "t2");
    await page.waitForTimeout(5000);
    assert.equal(await toastOf(page, /коментар|comment|карт|card/i).filter({ visible: true }).count(), 0, String(fail));
    await goTask(page, "t1");
    if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
    await page.waitForTimeout(2000);
    assert.deepEqual(await replies(page), fail ? ["Який?"] : ["Який?", "вісім"], String(fail));
    if (fail) await field(page).waitFor({ timeout: 20000 });
    if (await field(page).count()) assert.equal(await field(page).inputValue(), fail ? "вісім" : "", String(fail));
  }
});

test("11: друга сторінка тримає свій запис, поки йде `cards/say`, — у файлі і репліка, і відкриття, і її зміна", { timeout: 180000 }, async (t) => {
  const page = await done(t, 1100);
  await outside(page);
  await tick(page);
  await page.waitForTimeout(1500);                                // закриття записане
  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitBarReady(other, 15000);
  let release;
  const gate = new Promise((r) => { release = r; });
  const posts = [];
  await other.route("**/api/local-comments", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts.push(1);
    if (posts.length === 1) await gate;
    return route.continue().catch(() => {});
  });
  await addPin(other, "Бета", 200);
  await until(other, async () => posts.length === 1);             // її читання вже було, запис чекає
  await answer(page, "ще трохи");
  await until(page, async () => (await comments(page)).some((c) => (c.replies ?? []).length));
  release();
  await until(page, async () => (await comments(page)).length === 2);
  const rows = await comments(page);
  const first = rows.find((c) => c.text.includes("Альфа"));
  assert.deepEqual([first.status, first.replies.map((r) => r.text), rows.some((c) => c.text.includes("Бета"))], ["open", ["ще трохи"], true]);
  assert.ok(posts.length >= 2, "відмова 409 і повтор");
});

const bubbles = async (page) => (await page.locator(`${P} .agc-user`).allInnerTexts()).map((x) => x.trim());
const open = async (page) => { await rowOf(page).locator("button.ag-t").click(); await page.locator(`${P} .agc-cardhead`).waitFor({ timeout: 20000 }); };
const own = (page) => page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);

test("12: відповідь на питання з відкритої картки стоїть у розмові раз — одразу й після перезавантаження; те саме слово вдруге — друга", { timeout: 180000 }, async (t) => {
  const page = await asked(t, 1200);
  await open(page);
  await own(page).fill("вісім");
  await own(page).press("Enter");
  await until(page, async () => (await replies(page)).includes("вісім"));
  await page.locator(`${P} .agc-user`).filter({ hasText: "вісім" }).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(3000);
  assert.deepEqual(await bubbles(page), ["Альфа", "вісім"]);
  if (process.env.CARD_SHOT) await page.screenshot({ path: process.env.CARD_SHOT });
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await open(page);
  await page.waitForTimeout(3000);
  assert.deepEqual(await bubbles(page), ["Альфа", "вісім"]);
  assert.deepEqual(page.__errors, []);
});

test("13: картка в роботі — набране в її рядку стоїть у полі відкритої картки", { timeout: 180000 }, async (t) => {
  const { page } = await boot(browser, t, PORT_BASE + 200, "long");
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="tabs"] [data-value="cards"]`, { timeout: 20000 });
  await addPin(page, "Альфа", 80);
  await persisted(page, "Альфа");
  await rowOf(page).locator("[data-card-send]").click();
  await page.waitForTimeout(3000);
  await thread(page, [{ id: "r1", author: "AI", agent: true, text: "Який?", ts: "25.12.2026 12:00" }]);
  await field(page).fill("набране в рядку");
  await field(page).blur();
  await open(page);
  await own(page).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  assert.equal(await own(page).inputValue(), "набране в рядку");
  assert.deepEqual(page.__errors, []);
});

const talk = async (page) => (await page.locator(`${P} [data-agm="chat"] :is(.agc-user, .agc-msg--agent)`).allInnerTexts()).map((x) => x.trim().replace(/(питання\?)[^]*/, "$1"));
const gap = (page) => page.locator(`${P} [data-agm="chat"]`).evaluate((el) => ({ over: el.scrollHeight - el.clientHeight, left: el.scrollHeight - el.scrollTop - el.clientHeight }));
const atEnd = async (page, when) => { const g = await gap(page); assert.ok(g.left < 48, `${when}: не в кінці (${JSON.stringify(g)})`); };
/** Питання агента в нитку піна й свіжа сторінка з відкритою панеллю (у готової картки поля в рядку нема, тож не `thread`). */
async function ask(page, id, text) {
  const rows = await comments(page);
  const d = new Date(), two = (n) => String(n).padStart(2, "0");                  // нитка впорядкована за часом: питання — «зараз», як у агента
  const ts = `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
  rows[0].replies = [...(rows[0].replies ?? []), { id, author: "AI", agent: true, text: `${text}\n${"Поясніть, будь ласка, докладніше. ".repeat(4)}`, ts }];
  await comments(page, rows);
  await page.reload();
  await waitBarReady(page, 15000);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
}

test("14: два кола й третє питання читаються розмовою; чат не стрибає вгору, коли репліка стає в свій хід", { timeout: 240000 }, async (t) => {
  const page = await done(t, 1400, "two_turns");
  await page.setViewportSize({ width: 1280, height: 600 });
  await rowOf(page).locator("[data-card-send]").click();
  await page.waitForTimeout(4000);
  await ask(page, "q1", "Перше питання?");
  await open(page);
  const reply = async (text) => {
    await own(page).fill(text);
    await own(page).press("Enter");
    await until(page, async () => (await replies(page)).includes(text));
    await page.locator(`${P} .agc-user`).filter({ hasText: text }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(4000);
    await atEnd(page, text);
  };
  await reply("перша відповідь");
  await ask(page, "q2", "Друге питання?");
  await open(page);
  await atEnd(page, "друге питання");
  await reply("друга відповідь");
  await ask(page, "q3", "Третє питання?");
  await open(page);
  await page.waitForTimeout(3000);
  const said = await talk(page);
  const order = ["Перше питання?", "перша відповідь", "Друге питання?", "друга відповідь", "Третє питання?"];
  assert.deepEqual(said.filter((x) => order.includes(x)), order, said.join(" | "));
  assert.equal(said.at(-1), "Третє питання?", said.join(" | "));
  assert.ok(said.indexOf("one") >= 0 && said.indexOf("one") < said.indexOf("Перше питання?"), said.join(" | "));
  assert.ok(said.indexOf("two") > said.indexOf("перша відповідь") && said.indexOf("two") < said.indexOf("Друге питання?"), said.join(" | "));
  assert.ok((await gap(page)).over > 0, "чат довший за панель — перевірка прокрутки справжня");
  await atEnd(page, "третє питання");
  console.log(said.join(" | "));
  if (process.env.TALK_SHOT) { await page.setViewportSize({ width: 1280, height: 1000 }); await page.waitForTimeout(500); await page.screenshot({ path: process.env.TALK_SHOT }); }
  assert.deepEqual(page.__errors, []);
});

test("15: запит розмови «Чату» на «Картках» називає рядок над низом; «Відкрити» веде до нього, тоста нема", { timeout: 180000 }, async (t) => {
  const page = await done(t, 1500, "perm_write");
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  const box = page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);
  await box.fill("зроби");
  await box.press("Enter");
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 30000 });
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  const line = page.locator(`${P} .ag-cards .agc-elsewhere`);
  await page.locator("#isl-cards .agc-card--perm").waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  assert.equal(await line.count(), 0, "запит стоїть карткою над острівцем — рядок повторював би");
  await page.evaluate(() => { document.querySelector("#isl-cards").style.display = "none"; });         // не вміщається чи згорнута
  await line.waitFor({ timeout: 20000 });
  assert.match(await line.innerText(), /Розмова «зроби» чекає на вашу відповідь/);
  await page.waitForTimeout(6000);
  assert.equal(await page.locator(".ds-toast").count(), 0, "панель сама називає запит");
  if (process.env.LINE_SHOT) await page.screenshot({ path: process.env.LINE_SHOT });
  await line.locator("button").click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-elsewhere:visible`).count(), 0, "запит на екрані — рядка нема");
  assert.equal(await box.evaluate((el) => el === document.activeElement), true, "фокус у полі");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();

/** Наскільки затінення дій рядка заходить на те, що стоїть під заголовком (пікселі по вертикалі). */
const shade = (page) => rowOf(page).evaluate((el) => {
  const act = el.querySelector(".ag-act"), under = el.querySelector(".ag-extra");
  if (!act.getClientRects().length || !under?.getClientRects().length) return null;
  return Math.max(0, act.getBoundingClientRect().bottom - under.getBoundingClientRect().top);
});
async function sent(t, port, scenario) {
  const page = await done(t, port, scenario);
  await rowOf(page).locator("[data-card-send]").click();
  await rowOf(page).locator(".agc-card").waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  return page;
}

for (const [i, scenario, kind] of [[0, "perm_write", "дозволу"], [1, "ask", "питання"]]) {
  test(`${16 + i}: затінення дій рядка не накриває картку ${kind} — лише рядок заголовка`, { timeout: 180000 }, async (t) => {
    const page = await sent(t, 1600 + i * 100, scenario);
    await rowOf(page).locator(".agc-card__acts button").last().hover();
    await page.waitForTimeout(500);
    assert.equal(await shade(page), 0);
    for (const b of await rowOf(page).locator(".agc-card__acts button").all()) assert.equal(await b.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, "кнопку запиту нічим не накрито");
    if (process.env.HOVER_SHOT) await page.screenshot({ path: `${process.env.HOVER_SHOT}-${scenario}.png` });
    assert.deepEqual(page.__errors, []);
  });
}

test("18: рядок із полем відповіді — дії теж лише в рядку заголовка", { timeout: 180000 }, async (t) => {
  const page = await asked(t, 1800);
  await rowOf(page).locator(".ag-t").first().hover();
  await page.waitForTimeout(500);
  assert.equal(await shade(page), 0);
});

test("19: недозаповнена відповідь на питання одна — переживає види, «Чат», панель і стоїть у відкритій картці", { timeout: 240000 }, async (t) => {
  const page = await sent(t, 1900, "ask");
  const ask = (root) => page.locator(`${P} ${root} .agc-card--ask`);
  const row = ".ag-body .ag-it", open = '[data-agm="chat"]';
  const state = (root) => ask(root).first().evaluate((el) => [...el.querySelectorAll("input")].map((i) => (i.type === "text" ? i.value : i.checked)));
  await ask(row).locator(".agc-opt").first().click();
  await ask(row).locator(".agc-custom").first().pressSequentially("моя думка");
  const typed = await state(row);
  assert.ok(typed.includes(true) && typed.includes("моя думка"), JSON.stringify(typed));
  const tab = async (v) => { await page.locator(`${P} [data-agm="tabs"] [data-value="${v}"]`).click(); await page.waitForTimeout(700); };
  for (const v of ["flow", "overview", "layout"]) { await page.locator(MODE(v === "layout" ? "layout" : v)).click(); await page.waitForTimeout(1500); if (await page.locator(P).isHidden()) await page.locator(COUNTER).click(); assert.deepEqual(await state(row), typed, `вид ${v}`); }
  await tab("chat"); await tab("cards");
  assert.deepEqual(await state(row), typed, "«Чат» і назад");
  await page.locator(COUNTER).click(); await page.waitForTimeout(700); await page.locator(COUNTER).click();
  /* Пігулка веде до того, хто чекає: панель відкривається на переліку або одразу на відкритій картці (залежно від того, чи запит уже відомий контролеру). */
  await page.locator(`${P} :is(.ag-body .ag-it, [data-agm="chat"]) .agc-card--ask`).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(700);
  const landed = await ask(open).first().isVisible();
  assert.deepEqual(await state(landed ? open : row), typed, "панель закрили й відкрили");
  if (landed) await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await ask(row).first().waitFor({ timeout: 20000 });
  await rowOf(page).locator("button.ag-t").press("Enter");   // клік миші тут Playwright повторює: кнопка зникає разом із переліком
  await ask(open).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(700);
  assert.deepEqual(await state(open), typed, "відкрита картка");
  await ask(open).locator(".agc-custom").first().fill("інакше");
  await page.locator(`${P} [data-agm-act="card-close"]`).click();
  await ask(row).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(700);
  assert.ok((await state(row)).includes("інакше"), "дописане у відкритій картці — і в рядку");
  assert.deepEqual(page.__errors, []);
});
