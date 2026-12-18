/**
 * Панель «Коментарі» в оболонці, вид «Макет» (Deai 0.26.0, етап Б1, Task 7) — живе проведення.
 *
 * Юніти стережуть чисту модель і розмітку (`comments-model`, `comments-view`, `island`); режим хоста коментатора —
 * `commenter-host.test.mjs`. Тут те, чого вони не бачать: що оболонка додає `host=1` до адреси рамки, що картки ведуть живий коментатор (створити, закрити, повернути, редагувати,
 * перенести), що C/H ловляться і з фокусом в оболонці, і з фокусом у макеті, що інспектор і коментарі взаємно
 * виключні (0.42: C — одноразовий приціл без панелі, кнопка «Коментарі» — панель без прицілу), що чужа посилка панелі не вірить, і що рамка, яка перейшла на адресу без `host=1`, повертається в режим хоста.
 *
 * Т-В20b: «Коментарі» — рядковий вигляд v6 (DВ10): лише командні коментарі (+ відкриті попередніх ітерацій обох адресатів); піни агента
 * поточної ітерації тут не видно — вони в «Агенті». Сервери цих тестів — із командним каналом (без нього входу до панелі нема, DВ4; `_comments-entry.mjs`), але командних пінів тут ніхто не створює, тож усі піни — агентські: сценарії «картка локального піна»
 * перенесено на командні рядки (`comments-team` 18–29), а тут лишилось те, що від каналу не залежить (панель, клавіші, ізоляція, «Огляд»),
 * і нова правда для піна агента (рядка нема, число порожнє, картка `pin:<id>` в «Агенті»). Командний знімок для рядків підсувається `fromFrame`.
 *
 * Три сервери: A — звичайний (сценарії 1–9, 12, 13; піни створюються живою формою), B — із засіяним закритим піном
 * (10), C — з двома ітераціями й відкритим піном першої (11). Сервер D (Task 8, «Огляд») — фікстура T-45 із кадрами й
 * 9 посіяними пінами (сценарії 15–19): коментатор «Огляду» живе у вікні оболонки, а панель — та сама.
 */
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { taskFixture } from "./fixture.mjs";
import { seedPins, shootAll, t45Task } from "./_t45-fixture.mjs";
import {
  TEAM_COMMENTS_ENTRY, openTeamComments, startServerWithTeamChannel, teamCommentsCount, teamCommentsEntryState, teamCommentsNewCount, teamCommentsOpen,
} from "./_comments-entry.mjs";

const PORT_BASE = 26100;
const SEEDED_PORT_BASE = 26200;
const TWO_IT_PORT_BASE = 26300;
const DELETE_PORT_BASE = 26500;
const PAGE = () => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:40px">
<main><h1 id="t">Заголовок</h1><p id="p">Абзац для коментаря</p></main></body></html>`;

const until = async (fn, what = 15000) => {   // другий аргумент — або мс, або підпис умови (тоді 15 с)
  const ms = typeof what === "number" ? what : 15000;
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`умова не виконалась за ${ms} мс${typeof what === "string" ? `: ${what}` : ""}`);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const pinFp = { tag: "p", stableId: null, text: "Абзац для коментаря", textHash: "x", structHash: "x", styleHash: "x", path: ["p[0]"] };
const seedPin = (extra) => ({ author: "Клод", status: "open", fp: pinFp, htmlSnapshot: null, bornV: 1, ts: "13.11.2026 10:00", ...extra });

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/** Сервер + сторінка оболонки; `prepare(dir)` — засів файлів задачі до старту. Чекає, поки коментатор у рамці піднявся. */
async function boot(t, portBase, prepare) {
  /* `t.after` для сценаріїв, що мають власний сервер; для A (спільного) — `aCleanup`. */
  const after = t ? (f) => t.after(f) : (f) => aCleanup.push(f);
  const { dir } = taskFixture({ html: PAGE, pages: ["kartka"] });
  if (prepare) prepare(dir);
  /* Панель «Коментарі» — вхід до списку КОМАНДИ: його нема в просторі без командного каналу (DВ4), тож сервер тут — із каналом (`memo`). Піни агента це не міняє: вони лишаються в файлі задачі. */
  const { url, close } = await startServerWithTeamChannel(dir, { portBase });
  after(() => close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  after(() => page.close());
  /* Усі посилки коментатора — у лічильник сторінки оболонки (сценарій 13: `ready` після повернення в режим хоста). */
  await page.addInitScript(() => {
    window.__cmtMsgs = [];
    window.addEventListener("message", (e) => { if (e.data && e.data.type === "dc-comments") window.__cmtMsgs.push(e.data.ev); });
  });
  await page.goto(`${url}/app/`);
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  const frame = await (await page.$("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  return { page, frame, url, dir };
}

const shadowShown = (frame, sel) => frame.evaluate((s) => {
  const el = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(s);
  return el ? getComputedStyle(el).display : null;
}, sel);
/* «Приціл озброєно» (0.42: C/G — одноразовий приціл, а не режим панелі) — через `tool().armed`: з host смужка `.modes` коментатора
   схована навмисно (режими — в острівці, 0.27.0), тож `.modes.show` більше не ознака. Імʼя лишене: його вживають кілька сценаріїв. */
const modesShown = (frame) => frame.evaluate(() => !!window.CommentLayer?.tool?.()?.armed);
const aimOn = (page) => page.evaluate(() => window.__dcCmtAim());
/** C з фокусом в оболонці (клік по смузі знімає фокус із кнопок острівця) — приціл вмикається/знімається; панелей C не чіпає. */
const pressC = async (page) => { await page.click("#bar", { position: { x: 3, y: 3 } }); await page.keyboard.press("c"); };
const panelOpen = teamCommentsOpen;
const cardTexts = (page) => page.$$eval("#cmt-panel .cmt-row .ag-t", (els) => els.map((e) => e.textContent));   // рядки командних коментарів
const rowsN = (page) => page.locator("#cmt-panel .cmt-row").count();
const agentKeys = (page) => page.evaluate(() => window.__dcAgentItems());
const pinKeys = async (page) => (await agentKeys(page)).filter((k) => k.startsWith("pin:"));
const panelText = (page) => page.textContent("#cmt-panel");
const islCount = teamCommentsCount;
const inspectorOn = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow.CanvasInspector?.on);
/** Усі посилки коментатора до сторінки оболонки зараховуються з `addInitScript`; чекаємо, поки їх стане більше. */
const msgCount = (page, ev) => page.evaluate((e) => window.__cmtMsgs.filter((x) => x === e).length, ev);
/** Повідомлення вже в лічильнику, але обробник оболонки міг ще не відпрацювати: віддаємо йому кадр. */
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const fromFrame = (frame, snap) => frame.evaluate((sn) => parent.postMessage({ type: "dc-comments", ev: "change", snapshot: sn }, location.origin), snap);
const FAKE = { iteration: "1", comments: [{ id: "f", n: 99, text: "фейк", status: "open", scope: "current", _aud: "project" }] };   // командний (`_aud`): лише такі — рядки панелі (DВ10)
const waitSnap = (page) => page.waitForSelector("#cmt-panel .ag-empty, #cmt-panel .cmt-row, #cmt-panel .ag-fold");   // знімок прийшов (не «завантажується»)

/** LT-1: на сервері з командним каналом форма під відкритою панеллю «Коментарі» стартує з адресатом «команда» (`startAudience`); ці сценарії — про ПІН АГЕНТА при відкритій панелі, тож адресата «Агент» обираємо чипом форми (як це робить людина). */
const pickAgentAudience = (frame) => frame.evaluate(() => {
  const b = document.querySelector("[data-comment-layer]").shadowRoot.querySelector('.compose .caud .caud-b[data-pick="local"]');
  if (b && b.getAttribute("aria-pressed") !== "true") b.click();
});

async function addComment(frame, text) {
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл одноразовий — озброюємо перед кожним коментарем; адресат у формі типово «Агент»
  await frame.click("#p");
  await frame.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await pickAgentAudience(frame);
  await frame.evaluate((tx) => {
    const ta = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea");
    ta.value = tx; ta.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose .save").click());
}

/* ───────── Сервер A: живе між сценаріями 1–9, 12, 13 (кожен спирається на стан попереднього) ───────── */
const A = {};
const aCleanup = [];
test.after(async () => { for (const f of aCleanup.reverse()) { try { await f(); } catch (e) { /* вже закрито */ } } });

test("1: у острівці є кнопка «Коментарі»; рамка — з host=1; ручка коментатора схована", async () => {
  Object.assign(A, await boot(null, PORT_BASE));
  const { page, frame } = A;
  assert.equal(await teamCommentsEntryState(page), "idle");
  assert.match(await page.getAttribute("#frame", "src"), /host=1/);
  assert.equal(await shadowShown(frame, ".handle"), "none");
});

test("2: клік по кнопці — панель видима, aria-pressed=true, body.with-cmt; приціл НЕ озброєно (0.42: кнопка лише відкриває панель)", async () => {
  const { page, frame } = A;
  await openTeamComments(page);
  await waitSnap(page);
  assert.equal(await panelOpen(page), true);
  assert.equal(await teamCommentsEntryState(page), "pressed");
  assert.equal(await page.evaluate(() => document.body.classList.contains("with-cmt")), true);
  await pause(300);
  assert.equal(await modesShown(frame), false, "кнопка «Коментарі» озброїла приціл у рамці");
  assert.equal(await aimOn(page), false);
});

test("2б: режими коментування — в острівці, поки приціл озброєно (4 кнопки + заморозка), смужки коментатора нема, острівець не піднімається", async () => {
  const { page, frame } = A;
  const isl = () => page.evaluate(() => document.querySelector("#hud .island").getBoundingClientRect().bottom);
  const modes = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.map((e) => [e.dataset.val, e.getAttribute("aria-pressed")]));
  assert.deepEqual(await modes(), [], "режими в острівці при відкритій панелі без прицілу");
  await pressC(page);
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C закрило панель «Коментарі»");
  await until(async () => (await modes()).length === 4);
  assert.deepEqual(await modes(), [["element", "true"], ["text", "false"], ["multi", "false"], ["area", "false"]]);
  assert.equal(await page.getAttribute('#hud [data-act="cmtfreeze"]', "aria-pressed"), "true", "заморозка типово ввімкнена");
  assert.equal(await shadowShown(frame, ".modes"), "none", "смужка режимів коментатора видима поряд з острівцем");
  const bottomOpen = await isl();
  /* Острівець по центру ВІКНА, хоч права панель коментарів (і ліва шарів) відкриті. */
  const cx = await page.evaluate(() => { const r = document.querySelector("#hud .island").getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - innerWidth / 2); });
  assert.ok(cx <= 2, `острівець зсунуто від центру вікна на ${cx}px`);
  await page.click('#hud [data-act="cmtmode"][data-val="text"]');
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "text");
  assert.equal(await page.getAttribute('#hud [data-act="cmtmode"][data-val="text"]', "aria-pressed"), "true");
  assert.equal(await page.getAttribute('#hud [data-act="cmtmode"][data-val="element"]', "aria-pressed"), "false");
  await page.click('#hud [data-act="cmtfreeze"]');
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), false);
  assert.equal(await page.getAttribute('#hud [data-act="cmtfreeze"]', "aria-pressed"), "false");
  await page.click('#hud [data-act="cmtfreeze"]');
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), true);
  await page.click('#hud [data-act="cmtmode"][data-val="element"]');
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "element");
  /* Острівець той самий з прицілом і без нього: підйому (колишній claude-lift) нема. Esc знімає приціл — панель лишається. */
  await pressC(page);                                    // C знімає приціл (перемикач)
  await until(async () => (await modes()).length === 0);
  assert.equal(await modesShown(frame), false);
  assert.equal(await panelOpen(page), true, "зняття прицілу закрило панель");
  assert.equal(await isl(), bottomOpen, "острівець зсунувся між озброєним і знятим прицілом");
  await pressC(page);
  await until(async () => (await modes()).length === 4);
  await page.keyboard.press("Escape");
  await until(async () => (await modes()).length === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель (0.42: спершу знімає приціл)");
});

test("2в: «око» (сховати піни) — натиснуте видно: aria-pressed=true і фон інший, ніж у ненатиснутого; ще клік — як було", async () => {
  const { page } = A;
  const eye = '#cmt-panel [data-act="cmtpins"]';
  const look = () => page.$eval(eye, (b) => ({ pressed: b.getAttribute("aria-pressed"), bg: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color }));
  const away = () => page.mouse.move(2, 450);   // без наведення: :hover має власний фон
  await waitSnap(page); await away();
  await until(async () => (await look()).color !== "", "«око» намальоване");   // панель щойно знову відкрито (2б) — ще перебудовується
  await pause(300);
  const before = await look();
  assert.equal(before.pressed, "false");
  await page.click(eye); await away();
  await until(async () => (await look()).pressed === "true", "піни сховано");
  await pause(300);   // перемальовка панелі зі знімка рамки вляглася
  const on = await look();
  assert.notEqual(on.bg, before.bg, "натиснуте «око» виглядає так само, як ненатиснуте");
  await page.click(eye); await away();
  await until(async () => (await look()).pressed === "false", "піни знову видно");
  await pause(300);
  assert.deepEqual(await look(), before, "після другого кліку «око» не повернулось до ненатиснутого вигляду");
});

test("3: клік по елементу + «Comment» → пін агента: у «Коментарях» рядка нема, число на кнопці порожнє, картка pin:<id> — в «Агенті»", async () => {
  const { page, frame } = A;
  await addComment(frame, "Зробити ширшим");
  await until(async () => (await pinKeys(page)).length === 1);
  A.pinKey = (await pinKeys(page))[0];
  assert.equal(await rowsN(page), 0, "пін агента потрапив у рядки «Коментарів»");
  assert.equal(await islCount(page), null, "число на кнопці «Коментарі» рахує піни агента");
  assert.equal(await page.locator("#cmt-panel .ag-empty").count(), 1, "порожня панель без підказки «нема відкритих»");
});

test("4: закритий і повернений пін агента — у «Коментарях» нема ні рядка, ні складеної секції; в «Агенті» картка лишається", async () => {
  const { page, frame } = A;
  const id = A.pinKey.slice("pin:".length);
  await frame.evaluate((x) => window.CommentLayer.resolveComment(x), id);
  await until(() => page.evaluate(() => window.__dcAgentSources().pin === 1));
  await settle(page);
  assert.equal(await page.locator('#cmt-panel .ag-fold[data-val="closed"]').count(), 0, "закритий пін агента зʼявився в складеній секції «Коментарів»");
  assert.ok((await agentKeys(page)).includes(A.pinKey), "закритий пін агента зник з «Агента»");
  await frame.evaluate((x) => window.CommentLayer.reopenComment(x), id);
  await settle(page);
  assert.equal(await rowsN(page), 0);
});

test("5: правка піна агента (через шар) доходить до файлу задачі й картки «Агента»; панель «Коментарі» її не пропонує (кнопки правки нема)", async () => {
  const { page, dir, frame } = A;
  const id = A.pinKey.slice("pin:".length);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtedit"]').count(), 0, "у «Коментарях» є правка піна агента");
  assert.equal(await frame.evaluate(([x, tx]) => window.CommentLayer.editComment(x, tx), [id, "Зробити значно ширшим"]), true);
  const file = path.join(dir, ".dc-local-comments.json");
  await until(() => { try { return JSON.parse(readFileSync(file, "utf8")).some((c) => c.text === "Зробити значно ширшим"); } catch (e) { return false; } });
  assert.equal(await rowsN(page), 0);
});

test("6: клік по піну агента в рамці при ВІДКРИТИХ «Коментарях» → «Агент» з карткою pin:<id>, «Коментарі» закриваються (DВ9, DВ5)", async () => {
  const { page, frame } = A;
  assert.equal(await panelOpen(page), true);
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin").click());
  await page.waitForSelector(`#agent-panel:not([hidden]) .ag-it.on[data-key="${A.pinKey}"]`);
  assert.equal(await panelOpen(page), false, "«Коментарі» лишились відкритими поруч з «Агентом»");
  await openTeamComments(page);   // назад у «Коментарі»: далі сценарії 7–13 ідуть із відкритою панеллю
  await until(() => panelOpen(page));
  await waitSnap(page);
});

test("7: лупа → #cmt-q; пошук #1 → один командний рядок; «нема-такого» → «Нічого не знайдено.»; Esc закриває поле", async () => {
  const { page, frame } = A;
  const team = { iteration: "1", comments: [
    { id: "t1", n: 1, text: "Перший командний", author: "Колега", status: "open", scope: "current", _aud: "project" },
    { id: "t2", n: 2, text: "Другий командний", author: "Колега", status: "open", scope: "current", _aud: "project" }] };
  await until(async () => { await fromFrame(frame, team); await pause(150); return (await rowsN(page)) === 2; }, "7/6");   // справжній знімок може дійти слідом за підсунутим — підсуваємо знову
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.fill("#cmt-q", "#1");
  await until(async () => (await rowsN(page)) === 1, "7/9");
  await page.fill("#cmt-q", "нема-такого");
  await until(async () => (await panelText(page)).includes("Нічого не знайдено."));
  assert.equal(await rowsN(page), 0);
  await page.fill("#cmt-q", "");
  await until(async () => (await rowsN(page)) === 2, "7/14");
  /* LT-1b: число на вході = відкриті КОМАНДНІ коментарі знімка; змінюється, коли один закрито чи додано (піни агента не рахуються — сценарій 3). Знімок підсуваємо знову, як вище. */
  const withCount = (snap, want, what) => until(async () => { await fromFrame(frame, snap); await pause(150); return (await teamCommentsCount(page)) === want; }, what);
  await withCount(team, "2", "7/count-2");
  const closedOne = { ...team, comments: [team.comments[0], { ...team.comments[1], status: "resolved" }] };
  await withCount(closedOne, "1", "7/count-1-after-resolve");
  const addedOne = { ...team, comments: [...team.comments, { id: "t3", n: 3, text: "Третій командний", author: "Колега", status: "open", scope: "current", _aud: "project" }] };
  await withCount(addedOne, "3", "7/count-3-after-add");
  await withCount(team, "2", "7/count-back");
  await page.keyboard.press("Escape");
  await until(async () => (await page.locator("#cmt-q").count()) === 0, "7/16");
  assert.equal(await panelOpen(page), true, "Esc у полі пошуку закрив панель");
  await frame.evaluate(() => { window.CommentLayer.togglePins(); window.CommentLayer.togglePins(); });   // справжній знімок витісняє підсунутий
  await until(async () => (await rowsN(page)) === 0, "7/19");
});

test("8: C з фокусом в оболонці вмикає приціл і знімає його (панель не чіпає); C з фокусом у макеті — те саме (обробник на вікні рамки)", async () => {
  const { page, frame } = A;
  await pressC(page);
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C з оболонки закрило панель");
  await pressC(page);
  await until(async () => !(await modesShown(frame)));
  assert.equal(await panelOpen(page), true, "C з оболонки (зняття) закрило панель");
  // Приціл знято: клік по макету не створює форми, а лише ставить у нього фокус (клік іде в прототип).
  await frame.click("#t");
  assert.equal(await frame.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea")), false, "клік без прицілу відкрив форму");
  await page.keyboard.press("c");
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C з макета закрило панель");
  await page.keyboard.press("c");
  await until(async () => !(await modesShown(frame)));
});

test("9: кнопка інспектора закриває панель; C знову — вимикає інспектор й озброює приціл (панель не відкриває)", async () => {
  const { page, frame } = A;
  await page.click('#hud [data-act="inspector"]');
  await until(async () => !(await panelOpen(page)));
  assert.equal(await inspectorOn(page), true);
  await page.keyboard.press("c");
  await until(() => modesShown(frame));
  assert.equal(await inspectorOn(page), false, "інспектор лишився ввімкненим поруч із прицілом коментування");
  assert.equal(await panelOpen(page), false, "C відкрило панель «Коментарі» (0.42: панель — окрема кнопка)");
  await page.keyboard.press("c");                                      // знімаємо приціл
  await until(async () => !(await modesShown(frame)));
  await openTeamComments(page);                      // далі сценарії ідуть із відкритою панеллю
  await until(() => panelOpen(page));
});

test("9б: набір у формі коментатора й у полі пошуку (C/H/Esc-літери, кирилиця) не закриває панель і не губить текст", async () => {
  const { page, frame } = A;
  assert.equal(await panelOpen(page), true);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл на один коментар
  await frame.click("#p", { position: { x: 5, y: 5 } });   // 0.42: пін стоїть у точці кліку — `addComment` уже поклав свій у центр `#p`, повторний клік туди впав би на нього
  await frame.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await page.keyboard.type("cc hh");
  // Українська розкладка: `code` лишається KeyC/KeyH, а `key` — «с»/«р». Подія з shadow DOM, як від справжнього набору.
  await frame.evaluate(() => {
    const ta = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea");
    for (const [key, code] of [["с", "KeyC"], ["р", "KeyH"], ["с", "KeyC"]]) {
      ta.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, composed: true, cancelable: true }));
    }
  });
  assert.equal(await panelOpen(page), true, "набір у формі коментатора закрив панель");
  assert.equal(await modesShown(frame), false, "набір «c» у формі знову озброїв приціл (C-літера мусить набиратись, а не діяти)");
  assert.equal(await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea")?.value), "cc hh");
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose .cancel").click());
  // Поле пошуку в панелі оболонки (колишнє поле редагування картки): літери C/H/Esc-подібні набираються, а не діють.
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.waitForSelector("#cmt-q");
  await page.keyboard.type("cc hh");
  assert.equal(await panelOpen(page), true);
  assert.equal(await page.inputValue("#cmt-q"), "cc hh");
  await page.fill("#cmt-q", "");
  await page.keyboard.press("Escape");
  await until(async () => (await page.locator("#cmt-q").count()) === 0);
});

test("9в: адреса рамки з host=0 повертається в режим хоста одним переходом, без петлі й без двох host", async () => {
  const { page, frame } = A;
  const base = (await page.getAttribute("#frame", "src")).replace(/&host=1/, "");
  let navs = 0;
  const onNav = (f) => { if (f === frame) navs += 1; };
  page.on("framenavigated", onNav);
  await page.evaluate(() => { window.__cmtMsgs.length = 0; });
  await frame.evaluate((u) => { location.href = u; }, `${base}&host=0`);
  await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  await pause(1500); // петля дала б нові переходи
  page.off("framenavigated", onNav);
  assert.equal([...frame.url().matchAll(/host=/g)].length, 1, `кілька host у ${frame.url()}`);
  assert.match(frame.url(), /host=1/);
  assert.ok(navs <= 2, `рамка перезавантажується знову й знову: ${navs} переходів`);
});

test("12: підроблена посилка від самої оболонки (не від рамки) панель не змінює", async () => {
  const { page, frame } = A;
  // Контроль: ТА САМА посилка від рамки — доходить (інакше відсутність нижче нічого не доводила б).
  const n0 = await msgCount(page, "change");
  await fromFrame(frame, FAKE);
  await until(async () => (await msgCount(page, "change")) > n0);
  await until(async () => (await panelText(page)).includes("фейк"));
  // Справжній знімок від коментатора витісняє підробку.
  await frame.evaluate(() => { window.CommentLayer.togglePins(); window.CommentLayer.togglePins(); });
  await until(async () => !(await panelText(page)).includes("фейк"));
  // Від самої оболонки — ігнорується.
  const n1 = await msgCount(page, "change");
  await page.evaluate((sn) => window.postMessage({ type: "dc-comments", ev: "change", snapshot: sn }, "*"), FAKE);
  await until(async () => (await msgCount(page, "change")) > n1);
  await settle(page);
  assert.equal((await panelText(page)).includes("фейк"), false, "чужа посилка потрапила в панель");
});

test("13: рамка, що перейшла на адресу без host=1 (старий пін), повертається в режим хоста: ready, ручки нема", async () => {
  const { page, frame } = A;
  const bare = (await page.getAttribute("#frame", "src")).replace(/&host=1/, "");
  assert.equal(bare.includes("host=1"), false);
  await page.evaluate(() => { window.__cmtMsgs.length = 0; });
  await frame.evaluate((u) => { location.href = u; }, bare);
  await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited);
  assert.match(frame.url(), /host=1/);
  assert.equal(await shadowShown(frame, ".handle"), "none");
});

/* ───────── Сервер B: закритий пін із тим, що зробив Клод ───────── */
test("10: закритий пін агента (з причиною від Клода) — не в складеній секції «Коментарів»; картка pin:r1 в «Агенті»", async (t) => {
  const { page } = await boot(t, SEEDED_PORT_BASE, (dir) => {
    writeFileSync(path.join(dir, ".dc-local-comments.json"), JSON.stringify([seedPin({
      id: "r1", text: "Кнопка вузька", status: "resolved", resolvedV: 1, resolveReason: "Зробив кнопку ширшою",
      meta: { iteration: "1", version: "1", seq: 7, viewport: { w: 1280, h: 900 } },
    })]));
  });
  await openTeamComments(page);
  await waitSnap(page);
  assert.equal(await page.locator('#cmt-panel .ag-fold[data-val="closed"]').count(), 0, "закритий пін агента у складеній секції «Коментарів»");
  assert.equal((await panelText(page)).includes("Зробив кнопку ширшою"), false, "причина закриття піна агента показана в «Коментарях»");
  await until(async () => (await agentKeys(page)).includes("pin:r1"));
});

/* ───────── Сервер C: дві ітерації, відкритий пін першої ───────── */
test("11: відкритий пін ітерації 1 при відкритій ітерації 2 — «З попередніх ітерацій» (рядок є), перенос дає копію піна агента в «Агенті»", async (t) => {
  const { page } = await boot(t, TWO_IT_PORT_BASE, (dir) => {
    cpSync(path.join(dir, "iterations", "it1"), path.join(dir, "iterations", "it2"), { recursive: true });
    writeFileSync(path.join(dir, "iterations.json"), JSON.stringify({ iterations: [
      { id: "it1", date: "24.08.2026 12:00", note: "перша", published: true },
      { id: "it2", date: "25.08.2026 12:00", note: "друга", published: true }] }));
    writeFileSync(path.join(dir, ".dc-local-comments.json"), JSON.stringify([seedPin({
      id: "o1", text: "Лишилось з першої", meta: { iteration: "1", version: "1", seq: 3, viewport: { w: 1280, h: 900 } },
    })]));
  });
  assert.match(await page.getAttribute("#frame", "src"), /it=it2/);
  await openTeamComments(page);
  await page.waitForSelector('#cmt-panel .ag-fold[data-val="earlier"]');
  assert.equal(await page.textContent('#cmt-panel .ag-fold[data-val="earlier"] b'), "1");
  assert.deepEqual(await pinKeys(page), [], "пін ітерації 1 уже в «Агенті» (тільки поточна ітерація)");
  await page.click('#cmt-panel .ag-fold[data-val="earlier"]');
  assert.match(await page.textContent('#cmt-panel [data-act="cmtcarry"]'), /Перенести в Іт\.2/);
  await page.hover("#cmt-panel .cmt-row");   // дії рядка — над ним
  await page.click('#cmt-panel [data-act="cmtcarry"]');
  await until(async () => (await pinKeys(page)).length === 1);   // копія — пін агента поточної ітерації: картка в «Агенті», число «Коментарів» порожнє
  assert.equal(await islCount(page), null);
});

/* ───────── Сервер A, останній сценарій: запізніла посилка старого документа ───────── */
test("14: поки готовності нового документа нема, `change` із рамки не повертає старих карток", async () => {
  const { page, frame } = A;
  /* Детерміновано: скрипт коментатора не віддаємо → нова сторінка рамки (після повернення в host=1) НІКОЛИ не пошле
     `ready`, тобто `frameCmtReady` лишається false. Посилку «старого документа» шлемо з неї ж самої. */
  await page.route("**/comment-layer.min.js", (r) => r.abort());
  const base = (await page.getAttribute("#frame", "src")).replace(/&host=1/, "");
  await frame.evaluate((u) => { location.href = u; }, base);
  await until(() => frame.url().includes("host=1") && frame.evaluate(() => document.readyState === "complete").catch(() => false));
  await pause(500);
  const n0 = await msgCount(page, "change");
  await fromFrame(frame, { ...FAKE, comments: [{ ...FAKE.comments[0], text: "застарілий" }] });
  await until(async () => (await msgCount(page, "change")) > n0);
  await settle(page);
  assert.equal((await panelText(page)).includes("застарілий"), false, "запізніла посилка старого документа повернула картку");
  await page.unroute("**/comment-layer.min.js");
});

/* ───────── Сервер A, продовження: рамка без коментатора, чужий origin, C у чистому вигляді й під діалогом ───────── */
/** Рамка знову на коментованій сторінці в режимі хоста; чекає `ready` і картки. */
async function backToLayer() {
  const { page } = A;
  const base = (await page.getAttribute("#frame", "src")).replace(/&host=1/, "");
  await page.evaluate(() => { window.__cmtMsgs.length = 0; });
  // З боку оболонки, а не з документа рамки: із чужого origin навігація йшла б як міжсайтова й сервер її відхиляє.
  await page.evaluate((u) => { document.getElementById("frame").src = u; }, base);
  await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  await waitSnap(A.page);
}
const keyC = (frame) => frame.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", bubbles: true, cancelable: true })));

test("21: M-2 — рамка перейшла на сторінку того ж походження без коментатора: старі картки зникають, не лишаються з мертвими діями", async () => {
  const { page, frame, url } = A;
  await backToLayer();
  assert.equal(await panelOpen(page), true);
  await fromFrame(frame, FAKE);
  await until(async () => (await cardTexts(page)).length === 1);   // командний рядок є — тож його зникнення щось доводить
  await frame.evaluate((u) => { location.href = u; }, `${url}/app/esc.js`);
  await until(async () => (await cardTexts(page)).length === 0);
  assert.equal(await rowsN(page), 0, "рядки без живого коментатора лишились");
  assert.match(await panelText(page), /Коментатор завантажується/);
  await backToLayer();
});

test("22: M-1 — рамка пішла на чужий origin: картки зникають, а посилка звідти (source збігається, origin ні) панель не змінює", async () => {
  const { page, frame } = A;
  await backToLayer();
  await fromFrame(frame, FAKE);
  await until(async () => (await cardTexts(page)).length === 1);
  await page.route("http://other.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<!DOCTYPE html><title>x</title><script>
    window.addEventListener("message", (e) => {
      if (e.data !== "forge") return;
      parent.postMessage({ type: "dc-comments", ev: "ready" }, "*");
      parent.postMessage({ type: "dc-comments", ev: "change", snapshot: { iteration: "1", comments: [{ id: "f", n: 99, text: "foreign-origin", status: "open", scope: "current", _aud: "project" }] } }, "*");
    });</script>` }));
  await frame.evaluate(() => { location.href = "http://other.test/x"; });
  await until(async () => (await cardTexts(page)).length === 0);
  const n0 = await msgCount(page, "change");
  await page.evaluate(() => document.getElementById("frame").contentWindow.postMessage("forge", "*"));
  await until(async () => (await msgCount(page, "change")) > n0);
  await settle(page);
  assert.equal((await panelText(page)).includes("foreign-origin"), false, "посилка з чужого origin потрапила в панель");
  await page.unroute("http://other.test/**");
  await backToLayer();
});

test("23: M-4 — у чистому вигляді C не озброює приціл ні з оболонки, ні з макета", async () => {
  const { page, frame } = A;
  await backToLayer();
  assert.equal(await panelOpen(page), true);
  await pressC(page);                                       // контроль до чистого вигляду: C озброює приціл і не чіпає панель
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C закрило панель");
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await until(() => page.evaluate(() => document.documentElement.classList.contains("cv-clean")));
  await until(async () => !(await panelOpen(page)));       // чистий вигляд ховає панель і знімає приціл
  await until(async () => !(await modesShown(frame)));
  // Окремо: два перемикання поспіль гасили б одне одного, і зламана охорона лишилась би непоміченою.
  await page.keyboard.press("c");
  await pause(400);
  assert.equal(await panelOpen(page), false, "C з оболонки у чистому вигляді відкрила панель");
  assert.equal(await modesShown(frame), false, "C з оболонки у чистому вигляді запустила коментатора");
  await keyC(frame);
  await pause(400);
  assert.equal(await panelOpen(page), false, "C з макета у чистому вигляді відкрила панель");
  assert.equal(await modesShown(frame), false, "C з макета у чистому вигляді запустила коментатора");
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await until(() => page.evaluate(() => !document.documentElement.classList.contains("cv-clean")));
  await page.keyboard.press("c");
  await until(() => modesShown(frame)); // контроль: поза чистим виглядом та сама клавіша працює
  await page.keyboard.press("c");
  await until(async () => !(await modesShown(frame)));
  await openTeamComments(page);         // далі сценарії ідуть із відкритою панеллю
  await until(() => panelOpen(page));
});

test("24: M-5 — під відкритим діалогом оболонки (відгук) C не перемикає приціл і не чіпає панель: ні з фокусом на кнопці діалогу, ні з макета", async () => {
  const { page, frame } = A;
  assert.equal(await panelOpen(page), true);
  await page.click('#hud [data-act="feedback"]');
  /* Етап В: з острівця «Відгук» — поповер `.cv-ask-pop`, не підкладка; для клавіатури він так само «діалог». */
  await page.waitForSelector(".cv-ask-pop");
  await page.locator(".cv-ask-pop button").first().focus();
  await page.keyboard.press("c");
  await keyC(frame);
  await pause(400);
  assert.equal(await panelOpen(page), true, "C під діалогом закрила панель");
  assert.equal(await modesShown(frame), false, "C під діалогом озброїла приціл");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".cv-ask-pop", { state: "detached" });
  assert.equal(await panelOpen(page), true, "Esc діалогу закрив ще й панель");
});

test("25: M-3 — зміна ітерації скидає вибір: після `ready` нового документа вибраного рядка нема (id належать старому)", async (t) => {
  const { page } = await boot(t, TWO_IT_PORT_BASE + 50, (dir) => {
    cpSync(path.join(dir, "iterations", "it1"), path.join(dir, "iterations", "it2"), { recursive: true });
    writeFileSync(path.join(dir, "iterations.json"), JSON.stringify({ iterations: [
      { id: "it1", date: "24.08.2026 12:00", note: "перша", published: true },
      { id: "it2", date: "25.08.2026 12:00", note: "друга", published: true }] }));
    writeFileSync(path.join(dir, ".dc-local-comments.json"), JSON.stringify([seedPin({
      id: "o1", text: "Лишилось з першої", meta: { iteration: "1", version: "1/kartka", seq: 3, viewport: { w: 1280, h: 900 } },
    })]));
  });
  const pick = async (id) => {
    await page.evaluate(() => { window.__cmtMsgs.length = 0; });
    await page.locator('[data-dd="iter"]').click();
    await page.locator(`.dd [data-act="iter"][data-val="${id}"]`).click();
    await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  };
  await pick("it1");
  await openTeamComments(page);
  await waitSnap(page);
  const frame = await (await page.$("#frame")).contentFrame();
  await frame.waitForFunction(() => document.querySelector("[data-comment-layer]")?.shadowRoot?.querySelector(".pin"));
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".pin").click());
  await page.waitForSelector('#agent-panel:not([hidden]) .ag-it.on[data-key="pin:o1"]');   // DВ9: пін агента вибрано, «Коментарі» закрито
  await pick("it2");
  await openTeamComments(page);
  await page.waitForSelector('#cmt-panel .ag-fold[data-val="earlier"]');
  await page.click('#cmt-panel .ag-fold[data-val="earlier"]');
  await page.waitForSelector('#cmt-panel .cmt-row[data-cid="o1"]');
  assert.equal(await page.locator("#cmt-panel .cmt-row.on").count(), 0, "вибір старого документа пережив зміну ітерації");
});

/* ───────── Сервер D: «Огляд» (Task 8). Коментатор полотна — у вікні оболонки; панель — та сама, що в «Макеті» ───────── */
const D = {};
const OVR_PORT_BASE = 26400;
const canvasHost = () => document.querySelector("#canvas [data-comment-layer]");
const camNow = (page) => page.evaluate(() => {
  const m = /translate\(([-\d.e]+)px,\s*([-\d.e]+)px\)\s*scale\(([-\d.e]+)\)/.exec(document.getElementById("world").style.transform);
  return { x: +m[1], y: +m[2], s: +m[3] };
});
const composeText = (page) => page.evaluate(() => document.querySelector("#canvas [data-comment-layer]").shadowRoot.querySelector(".compose textarea")?.value ?? null);
const cmtNotes = (page) => page.$$eval("#cmt-panel .cmt-note", (els) => els.length);
const pressAt = async (page, x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); };

test("15: «Огляд» — з відкритою панеллю (без прицілу) знімок полотна (піни агента — картки «Агента», рядків нема); ручка коментатора полотна схована", async () => {
  const { dir } = t45Task();
  const server = await startServerWithTeamChannel(dir, { portBase: OVR_PORT_BASE, title: "Тест панелі" });   // із командним каналом: без нього входу до панелі нема (DВ4)
  aCleanup.push(() => server.close());
  const comments = await seedPins(browser, server.url);
  const shot = await shootAll(server.url);
  assert.ok(shot.ok, `зʼємка: ${JSON.stringify(shot).slice(0, 300)}`);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  aCleanup.push(() => page.close());
  await page.addInitScript(() => {
    window.__cmtMsgs = [];
    window.addEventListener("message", (e) => { if (e.data && e.data.type === "dc-comments") window.__cmtMsgs.push(e.data.ev); });
  });
  await page.goto(`${server.url}/app/`);
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await until(() => page.evaluate(() => window.__cmtMsgs.includes("ready")));
  Object.assign(D, { page, frame, server, comments });
  // Макет: панель відкрита, у рамці є примітки «на іншій сторінці» (піни «Пошуку» при відкритій «Головній»).
  await openTeamComments(page);
  await waitSnap(page);
  // Вибір і пошук у Макеті — не мусять переживати перемикання виду.
  await page.click('#cmt-panel [data-act="cmtsearch"]');
  await page.fill("#cmt-q", "чернетка з Макета");
  await page.getByRole("button", { name: /Огляд/ }).click();
  await page.locator(".cv-card img").first().waitFor();
  await page.waitForFunction(() => document.querySelector("#canvas [data-comment-layer]")?.shadowRoot?.querySelectorAll(".cp").length);
  assert.equal(await panelOpen(page), true, "панель закрилась при вході в «Огляд»");
  await until(async () => (await pinKeys(page)).length > 0);
  await pause(500);
  assert.equal((await pinKeys(page)).length, comments.length, `піни полотна — картки «Агента» (знімок полотна, а не рамки): ${JSON.stringify(await pinKeys(page))}`);
  assert.equal(await rowsN(page), 0, "піни агента в рядках «Коментарів»");
  assert.equal(await islCount(page), null, "число «Коментарів» рахує піни агента");
  // Приціл (0.42): панель його не озброює ні в полотна, ні в рамки; ручка й панель коментатора полотна схованi.
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "відкрита панель озброїла приціл полотна");
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), false, "коментатор рамки лишився в режимі на «Огляді»");
  const hidden = await page.evaluate(() => {
    const r = document.querySelector("#canvas [data-comment-layer]").shadowRoot;
    return ["handle", "panel"].map((c) => getComputedStyle(r.querySelector("." + c)).display);
  });
  assert.deepEqual(hidden, ["none", "none"]);
});

test("16: «Огляд» — C озброює приціл полотна й знімає його, панель не чіпає (рух камери до командного піна — `overview-comments` X1)", async () => {
  const { page } = D;
  const commenting = () => page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  // C із фокусом в оболонці.
  await pressC(page);
  await until(commenting);
  assert.equal(await panelOpen(page), true, "C закрило панель на «Огляді»");
  await pressC(page);
  await until(async () => !(await commenting()));
  assert.equal(await panelOpen(page), true);
  await pressC(page);                                   // лишаємо приціл озброєним для сценарію 17
  await until(commenting);
});

test("17: «Огляд» — клік по кадру при озброєному прицілі → форма (приціл гасне); набір «с/р/cc hh» у формі не перемикає панель і не губить текст (shadow DOM документа оболонки)", async () => {
  const { page } = D;
  await page.waitForTimeout(450);
  /* Після «Показати» камера стоїть на піні «Пошуку» — клікаємо в центр видимої частини його кадру. */
  const at = await page.evaluate(() => {
    const r = document.querySelector('.cv-card[data-key="poshuk"] .cv-card-body').getBoundingClientRect();
    const c = document.getElementById("canvas").getBoundingClientRect();
    const l = Math.max(r.left, c.left), rr = Math.min(r.right, c.right), tp = Math.max(r.top, c.top), bt = Math.min(r.bottom, c.bottom);
    return { x: (l + rr) / 2, y: (tp + bt) / 2 };
  });
  await page.mouse.move(at.x, at.y); await page.waitForTimeout(100);
  await pressAt(page, at.x, at.y);
  await until(async () => (await composeText(page)) !== null);
  await page.keyboard.type("cc hh");
  // Українська розкладка: `code` лишається KeyC/KeyH, а `key` — «с»/«р»; подія — з тіньового DOM, як від справжнього набору.
  await page.evaluate(() => {
    const ta = document.querySelector("#canvas [data-comment-layer]").shadowRoot.querySelector(".compose textarea");
    for (const [key, code] of [["с", "KeyC"], ["р", "KeyH"], ["с", "KeyC"]]) {
      ta.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, composed: true, cancelable: true }));
    }
  });
  assert.equal(await panelOpen(page), true, "набір у формі коментатора полотна закрив панель");
  assert.equal(await composeText(page), "cc hh", "форма зникла або текст втрачено");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "приціл полотна лишився (одноразовий), або набір «c» озброїв його знову");
});

test("18: «Огляд» — Esc із формою закриває ЛИШЕ форму; наступний Esc (прицілу нема) закриває панель", async () => {
  const { page } = D;
  assert.notEqual(await composeText(page), null, "форма з попереднього сценарію зникла");
  await page.keyboard.press("Escape");
  await until(async () => (await composeText(page)) === null);
  assert.equal(await panelOpen(page), true, "перший Esc закрив усю панель разом із формою");
  await page.keyboard.press("Escape");
  await until(async () => !(await panelOpen(page)));
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false);
});

test("18б: «Огляд» — Esc у полі пошуку закриває поле, а не знімає приціл і не закриває панель", async () => {
  const { page } = D;
  await openTeamComments(page);
  await until(() => panelOpen(page));
  await pressC(page);
  await until(() => page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")));
  if (!(await page.locator("#cmt-q").count())) await page.click('#cmt-panel [data-act="cmtsearch"]');   // запит із сценарію 15 лишається, а з ним відкрите поле
  await page.fill("#cmt-q", "правка");
  await page.press("#cmt-q", "Escape");
  await page.waitForFunction(() => !document.querySelector("#cmt-q"));
  assert.equal(await panelOpen(page), true, "Esc у редагуванні закрив панель");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true, "Esc у редагуванні зняв приціл");
});

test("19: назад у «Макет» — панель лишається відкритою, приціл не переходить між видами (рамка не озброєна), знімок — рамки; подія полотна в Макеті не діє", async () => {
  const { page, frame } = D;
  assert.equal(await panelOpen(page), true);
  const ready0 = await msgCount(page, "ready");
  await page.getByRole("button", { name: /Макет/ }).click();
  await page.waitForFunction(() => document.getElementById("canvas").hidden);
  assert.equal(await panelOpen(page), true, "панель закрилась при поверненні в «Макет»");
  await until(async () => (await msgCount(page, "ready")) > ready0);   // рамка після «Огляду» перезавантажується: знімок до готовності шару кидає
  assert.equal(await modesShown(frame), false, "приціл полотна перейшов у рамку «Макета»");
  assert.equal(await aimOn(page), false);
  const own = await frame.evaluate(() => window.CommentLayer.snapshot().comments.filter((c) => c.status === "open" && c.scope === "current").length);
  await pause(600);
  assert.equal((await pinKeys(page)).length, own, `картки «Агента» ≠ знімок коментатора рамки: ${JSON.stringify([await pinKeys(page), await frame.evaluate(() => window.CommentLayer.snapshot().comments.map((c) => [c.id, c.status, c.scope]))])}`);
  // Запізніла подія коментатора полотна в Макеті ігнорується (поправка 11).
  await page.evaluate(() => window.postMessage({ type: "dc-comments", ev: "mode", on: false }, "*"));
  await settle(page);
  assert.equal(await panelOpen(page), true);
});

test("19б: «Огляд» — кнопок режимів нема (один режим); у «Макеті» вони зʼявляються лише при озброєному прицілі й зникають зі зняттям", async () => {
  const { page, frame } = D;
  const n = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.length);
  assert.equal(await n(), 0, "у «Макеті» без прицілу (панель відкрита) режимів нема");
  await pressC(page);
  await until(async () => (await n()) === 4);
  await page.click('[data-act="mode"][data-val="overview"]');
  await page.waitForSelector("#canvas:not([hidden])");
  await until(async () => (await n()) === 0);
  assert.equal(await page.$$eval('#hud [data-act="cmtfreeze"]', (els) => els.length), 0, "на «Огляді» кнопка заморозки");
  const ready0 = await msgCount(page, "ready");
  await page.click('[data-act="mode"][data-val="layout"]');
  await page.waitForFunction(() => document.getElementById("canvas").hidden);
  await until(async () => (await msgCount(page, "ready")) > ready0);   // рамка перезавантажується; C до готовності її шару нікуди озброювати
  await until(async () => (await n()) === 0);            // перемикання виду скинуло приціл
  await pressC(page);
  await until(async () => (await n()) === 4);
  await page.keyboard.press("Escape");
  await until(async () => (await n()) === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель");
});

/* ───────── Видалення коментаря питає в картці (етап В, 0.28.0) ───────── */
test("26: піна агента в «Коментарях» не видалити: рядка й кошика нема (питання «Видалити назавжди?» для командних — `comments-team` 29)", async (t) => {
  const meta = { iteration: "1", version: "1", seq: 7, viewport: { w: 1280, h: 900 } };
  const { page } = await boot(t, DELETE_PORT_BASE, (d) => {
    writeFileSync(path.join(d, ".dc-local-comments.json"), JSON.stringify([
      seedPin({ id: "d1", text: "Видалити мене", meta }),
      seedPin({ id: "d2", text: "Лишитись мусить", meta: { ...meta, seq: 8 } }),
    ]));
  });
  await openTeamComments(page);
  await waitSnap(page);
  await until(async () => (await pinKeys(page)).length === 2);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtdel"], #cmt-panel .cmt-row').count(), 0, "у «Коментарях» є кошик чи рядок піна агента");
});

/* ───────── 0.35: відповіді в картці (локальний пін) ───────── */
const localRows = (dir) => { try { return JSON.parse(readFileSync(path.join(dir, ".dc-local-comments.json"), "utf8")); } catch (e) { return []; } };
const repTexts = (page) => page.$$eval("#cmt-panel .cmt-reply .cmt-rtext", (els) => els.map((e) => e.textContent));

test("27: відповідь на пін агента — не з «Коментарів»: поля відповіді нема (гілки командних рядків — `comments-team` 26–28)", async (t) => {
  const { page, frame } = await boot(t, PORT_BASE + 70);
  await openTeamComments(page);
  await waitSnap(page);
  await addComment(frame, "Для відповідей");
  await until(async () => (await pinKeys(page)).length === 1);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtreply"], #cmt-panel .ds-reply').count(), 0, "у «Коментарях» є поле відповіді на пін агента");
});

test("28: закритий пін агента — гілка не в «Коментарях» (закриті командні з гілкою — `comments-team` 27)", async (t) => {
  const { page, frame } = await boot(t, PORT_BASE + 80);
  await openTeamComments(page);
  await waitSnap(page);
  await addComment(frame, "Закриємо");
  await until(async () => (await pinKeys(page)).length === 1);
  await frame.evaluate((x) => window.CommentLayer.resolveComment(x), (await pinKeys(page))[0].slice(4));
  await settle(page);
  assert.equal(await page.locator('#cmt-panel .ag-fold[data-val="closed"]').count(), 0);
});

/* ───────── 0.35: відповідь AI на ЛОКАЛЬНИЙ пін у проєкті без команди — новина ───────── */
const seedOpenPin = (dir, pins) => writeFileSync(path.join(dir, ".dc-local-comments.json"), JSON.stringify(pins.map((p) => seedPin({
  meta: { iteration: "1", version: "1", seq: 1, viewport: { w: 1280, h: 900 } }, ...p }))));
/** Як `inbox.py`: дописує відповідь агента в файл задачі; вікно оболонки отримує `focus` і перечитує локальні піни. */
async function agentWrites(page, dir, cid, reply) {
  const file = path.join(dir, ".dc-local-comments.json");
  const rows = JSON.parse(readFileSync(file, "utf8"));
  const row = rows.find((c) => c.id === cid);
  row.replies = [...(row.replies || []), { author: "Claude", agent: true, ts: "20.11.2026 12:00", ...reply }];
  writeFileSync(file, JSON.stringify(rows, null, 1));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}
/* база «бачив» (у цій фікстурі головний маркер пишеться: простір без модуля тут не заведено — «без команди» перевіряє comments-team, 15) */
const replyMarker = (page) => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen")));
const newBadge = teamCommentsNewCount;
const NEWS = '.cv-notice[data-notice="cmt-news"]';

test("30: перше відкриття панелі зі старою відповіддю агента — вона НЕ нова (бейджа нема, «Коментарі» без крапки «нове»)", async (t) => {
  const { page } = await boot(t, PORT_BASE + 100, (d) => seedOpenPin(d, [{ id: "a1", text: "Для агента",
    replies: [{ id: "old", author: "Claude", agent: true, text: "Давня відповідь", ts: "19.11.2026 10:00" }] }]));
  assert.equal(await newBadge(page), null);
  await openTeamComments(page);
  await waitSnap(page);
  assert.equal(await page.locator("#cmt-panel .ag-dot, #cmt-panel .ds-bubble--ink").count(), 0, "стара відповідь із позначкою «нова»");
  assert.equal(await rowsN(page), 0);
});

test("31: тост відповіді на пін агента: «Показати» відкриває «Агент» з карткою піна, «Коментарі» не відкрито, відповідь «побачена»; бейдж C мовчить", async (t) => {
  const { page, dir } = await boot(t, PORT_BASE + 110, (d) => seedOpenPin(d, [{ id: "a1", text: "Перший пін", meta: { iteration: "1", version: "1", seq: 1, viewport: { w: 1280, h: 900 } } },
    { id: "a2", text: "Другий пін", meta: { iteration: "1", version: "1", seq: 2, viewport: { w: 1280, h: 900 } } }]));
  await until(() => replyMarker(page));
  await agentWrites(page, dir, "a1", { id: "ra1", text: "Відповідь на перший" });
  await page.waitForSelector(NEWS, { timeout: 8000 });
  assert.equal(await newBadge(page), null, "Т-В21-fix (I-2): відповідь на пін агента не піднімає «нове» на C (її гасить картка в «Агенті»)");
  await page.click(`${NEWS} [data-act="cmtshownew"]`);
  await page.waitForSelector('#agent-panel:not([hidden]) .ag-it.on[data-key="pin:a1"]');
  assert.equal(await panelOpen(page), false, "«Коментарі» відкрились замість «Агента»");
  await until(async () => (await newBadge(page)) === null, "відповідь лишилась непрочитаною після «Показати»");
});

test("32: тост відповіді на пін «З попередніх ітерацій» — рядок з гілкою видимий і вибраний (складена секція розкрита)", async (t) => {
  const { page, dir } = await boot(t, TWO_IT_PORT_BASE + 20, (d) => {
    cpSync(path.join(d, "iterations", "it1"), path.join(d, "iterations", "it2"), { recursive: true });
    writeFileSync(path.join(d, "iterations.json"), JSON.stringify({ iterations: [
      { id: "it1", date: "24.08.2026 12:00", note: "перша", published: true },
      { id: "it2", date: "25.08.2026 12:00", note: "друга", published: true }] }));
    seedOpenPin(d, [{ id: "o1", text: "Лишилось з першої", meta: { iteration: "1", version: "1", seq: 3, viewport: { w: 1280, h: 900 } } }]);
  });
  await until(() => replyMarker(page));
  await agentWrites(page, dir, "o1", { id: "ra1", text: "Відповідь на старий" });
  await page.waitForSelector(NEWS, { timeout: 8000 });
  await page.click(`${NEWS} [data-act="cmtshownew"]`);
  await page.waitForSelector('#cmt-panel .cmt-row[data-cid="o1"] .cmt-reply');
  assert.equal(await page.locator('#cmt-panel .cmt-row.on[data-cid="o1"]').count(), 1);
});

/* ───────── 0.35: форма над макетом — у токенах і мові оболонки (`host.theme`, `host.labels`) ───────── */
test("20: форма коментаря над макетом — themed, фон = --s2 оболонки, підписи мовою оболонки (uk), без сирого тега-чипа (UI-13)", async (t) => {
  const { page, frame } = await boot(t, PORT_BASE + 50);
  await openTeamComments(page);
  await waitSnap(page);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл на один коментар
  await frame.click("#p");
  await frame.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await pickAgentAudience(frame);   // підписи форми піна АГЕНТА (адресат «команда» має інші: «Коментар», «Надіслати команді»)
  const shell = await page.evaluate(() => {
    const p = document.createElement("i"); p.style.background = "var(--s2)"; document.body.appendChild(p);
    const o = { bg: getComputedStyle(p).backgroundColor, tok: getComputedStyle(document.body).getPropertyValue("--s2").trim() };
    p.remove(); return o;
  });
  assert.ok(shell.tok, "у оболонки нема --s2");
  const form = await frame.evaluate(() => {
    const sh = document.querySelector("[data-comment-layer]").shadowRoot;
    const c = sh.querySelector(".compose");
    return { themed: sh.querySelector(".root").classList.contains("themed"), bg: getComputedStyle(c).backgroundColor,
      ph: c.querySelector("textarea").getAttribute("placeholder"), cancel: c.querySelector(".cancel").textContent,
      save: c.querySelector(".save").textContent, code: c.querySelector(".csel code")?.textContent ?? null,
      styles: sh.querySelectorAll("style[data-cl-theme]").length };
  });
  assert.equal(form.themed, true);
  assert.equal(form.bg, shell.bg, "фон форми — не --s2 оболонки");
  assert.equal(form.ph, "Що змінити?");
  assert.equal(form.cancel, "Скасувати");
  assert.equal(form.save, "Надіслати агенту", "0.42 (доводка): у Deai кнопка форми піна каже адресата (`cmtLabelsPins`: submitLocal — «Надіслати агенту»); у превʼю лишається «Коментувати»");
  assert.equal(form.code, null, "UI-13 (Т-Г1u.8): невідомий оболонці тег `p` із текстом — лише текст, без сирого чипа <code>");
  assert.equal(form.styles, 1);
  if (process.env.DC_SHOT_DIR) await page.screenshot({ path: path.join(process.env.DC_SHOT_DIR, "deai-compose.png") });   // для ревʼю вигляду
});
