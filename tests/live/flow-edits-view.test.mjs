// Т-Б15: живий рендер панелі «Агент» на фікстурі (`fixtures/agent-panel.html`): розгортання, відповіді, чернетки, клавіатура, пошук, геометрія.
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let browser, srv, base;
test.before(async () => {
  browser = await chromium.launch();
  srv = http.createServer(async (req, res) => {
    try {
      const p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
      res.setHeader("Content-Type", TYPES[path.extname(p)] ?? "application/octet-stream");
      res.end(await readFile(p));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(async () => { await browser.close(); srv.close(); });

async function open(q = "") {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${base}/tests/live/fixtures/agent-panel.html${q}`);
  await page.waitForFunction(() => window.ready);
  return page;
}
const events = (page) => page.evaluate(() => window.events.map((e) => ({ type: e.type, id: e.id, text: e.text })));
const card = (id) => `.ag-it[data-it="${id}"]`;

test("клік по картці → fe-show і розгортання; друга картка згортає першу", async () => {
  const page = await open();
  try {
    await page.click(`${card("e3")} .ag-t`);
    assert.deepEqual((await events(page)).map((e) => [e.type, e.id]), [["fe-show", "e3"]]);
    assert.equal(await page.locator(`${card("e3")}.on`).count(), 1);
    assert.equal(await page.locator(`${card("e3")} .ag-diff`).count(), 1);
    await page.click(`${card("e2")} .ag-t`);
    assert.equal(await page.locator(".ag-it.on").count(), 1);
    assert.equal(await page.locator(`${card("e2")}.on`).count(), 1);
    assert.equal(await page.locator(`${card("e3")}.on`).count(), 0);
    await page.click(`${card("e2")} .ag-t`);                               // повторний клік по заголовку згортає
    assert.equal(await page.locator(".ag-it.on").count(), 0);
  } finally { await page.close(); }
});

test("відповідь: Enter надсилає fe-reply; Shift+Enter — новий рядок без події; перша відповідь нової правки — fe-why", async () => {
  const page = await open();
  try {
    const ta = page.locator(`${card("e1")} [data-rep] .ds-reply__ta`);
    await ta.click();
    await page.keyboard.type("Так");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("далі");
    assert.equal(await ta.inputValue(), "Так\nдалі");
    assert.equal((await events(page)).length, 0);
    await page.keyboard.press("Enter");
    assert.deepEqual(await events(page), [{ type: "fe-reply", id: "e1", text: "Так\nдалі" }]);
    assert.equal(await ta.inputValue(), "");
    await page.click(`${card("e3")} .ag-t`);
    await page.locator(`${card("e3")} [data-rep] .ds-reply__ta`).click();
    await page.keyboard.type("Бо так");
    await page.keyboard.press("Enter");
    assert.deepEqual((await events(page)).at(-1), { type: "fe-why", id: "e3", text: "Бо так" });
  } finally { await page.close(); }
});

test("поле ДС (спека пінів 4): у спокої закрите; фокус відкриває; «Надіслати» вимкнена до тексту (пробіли — теж); клік надсилає", async () => {
  const page = await open();
  try {
    const field = page.locator(`${card("e1")} .ds-reply`);
    const btn = page.locator(`${card("e1")} [data-reply-act="send"]`);
    assert.equal(await field.getAttribute("data-open"), null, "у спокої — рядок 32 px без підвалу");
    await page.locator(`${card("e1")} [data-rep] .ds-reply__ta`).click();
    assert.equal(await field.getAttribute("data-open"), "", "фокус відкриває поле");
    await page.keyboard.type("  ");
    assert.equal(await btn.isDisabled(), true, "пробіли не вмикають кнопку");
    await page.keyboard.type("ок");
    assert.equal(await btn.isDisabled(), false);
    await btn.click();
    assert.deepEqual((await events(page)).at(-1), { type: "fe-reply", id: "e1", text: "ок" });
  } finally { await page.close(); }
});

test("чернетка переживає перемальовування (текст, фокус, каретка)", async () => {
  const page = await open();
  try {
    const ta = page.locator(`${card("e1")} [data-rep] .ds-reply__ta`);
    await ta.click();
    await page.keyboard.type("абвгд");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.evaluate(() => window.render());
    await page.evaluate(() => window.render());
    const r = await page.evaluate(() => { const t = document.querySelector('.ag-it[data-it="e1"] [data-rep] .ds-reply__ta'); return { v: t.value, focus: document.activeElement === t, s: t.selectionStart, e: t.selectionEnd }; });
    assert.deepEqual(r, { v: "абвгд", focus: true, s: 3, e: 3 });
    await page.keyboard.type("Ж");
    assert.equal(await page.locator(`${card("e1")} [data-rep] .ds-reply__ta`).inputValue(), "абвЖгд");
  } finally { await page.close(); }
});

test("↓ переносить фокус на наступну картку й розгортає її; Enter показує", async () => {
  const page = await open();
  try {
    await page.locator(card("e1")).focus();
    await page.keyboard.press("ArrowDown");
    const r = await page.evaluate(() => ({ key: document.activeElement.dataset.key, open: window.ui.open }));
    assert.equal(r.key, "flow:e2");
    assert.equal(r.open, "flow:e2");
    assert.equal(await page.locator(`${card("e2")}.on`).count(), 1);
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "flow:e1");
    await page.keyboard.press("Enter");
    assert.deepEqual((await events(page)).at(-1), { type: "fe-show", id: "e1", text: undefined });
  } finally { await page.close(); }
});

test("пошук: лупа → поле у фокусі; Esc закриває; запит форсує «Готово» відкритою й не губить фокус між літерами", async () => {
  const page = await open();
  try {
    assert.equal(await page.locator(".s-done, .s-withdrawn").count(), 0, "без запиту «Готово» згорнуто");
    await page.click('[data-ag="search"]');
    assert.equal(await page.evaluate(() => document.activeElement.className), "ag-q");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".ag-q").count(), 0);
    await page.click('[data-ag="search"]');
    await page.keyboard.type("зроблена");
    assert.equal(await page.locator(".ag-q").inputValue(), "зроблена");
    assert.equal(await page.locator(card("e4")).count(), 1);
    assert.equal(await page.locator(".ag-it").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".ag-q").count(), 0);
    assert.equal(await page.evaluate(() => window.ui.query), "");
    await page.click('[data-ag="search"]');
    await page.evaluate(() => document.activeElement.blur());                  // blur з порожнім полем закриває
    assert.equal(await page.locator(".ag-q").count(), 0);
  } finally { await page.close(); }
});

test("працюючий елемент малює марку (.am) у плитці; шапка — марка 22 і висота 44", async () => {
  const page = await open();
  try {
    assert.equal(await page.locator(`${card("e2")} .ag-ic .am`).count(), 1);
    const sz = await page.locator(`${card("e2")} .ag-ic .am`).boundingBox();
    assert.deepEqual([sz.width, sz.height], [18, 18]);
    const head = await page.locator(".ag-top .am").boundingBox();
    assert.deepEqual([head.width, head.height], [22, 22]);
    const top = await page.locator(".ag-top").boundingBox();
    assert.equal(top.height, 44);
  } finally { await page.close(); }
});

test("дії .ag-act невидимі без наведення; видимі при hover і focus-within; крапка лише в очікуючої; знята — закреслена в «Готово»", async () => {
  const page = await open();
  try {
    const disp = () => page.evaluate(() => getComputedStyle(document.querySelector('.ag-it[data-it="e3"] .ag-act')).display);
    assert.equal(await disp(), "none");
    await page.hover(card("e3"));
    assert.equal(await disp(), "flex");
    await page.mouse.move(900, 600);
    assert.equal(await disp(), "none");
    await page.locator(card("e3")).focus();
    assert.equal(await disp(), "flex");
    assert.equal(await page.locator(".ag-dot").count(), 1);
    const dot = await page.evaluate(() => { const d = document.querySelector(".ag-dot"); return { w: d.getBoundingClientRect().width, own: d.closest(".ag-it").dataset.it }; });
    assert.deepEqual(dot, { w: 9, own: "e1" });
    await page.click('[data-ag="fold-done"]');
    const dec = await page.evaluate(() => getComputedStyle(document.querySelector('.ag-it[data-it="e5"] .ag-t')).textDecorationLine);
    assert.equal(dec, "line-through");
    const where = await page.locator(`${card("e5")} .ag-w`).innerText();
    assert.match(where, /Флоу f1/);
  } finally { await page.close(); }
});

test("кнопка скасування → fe-undo; годинник → fe-history; «Прибрати» і «Полотно помітило»: делегування", async () => {
  const page = await open();
  try {
    await page.hover(card("e3"));
    await page.click(`${card("e3")} [data-undo]`);
    await page.hover(card("e2"));
    await page.click(`${card("e2")} [data-hist]`);
    await page.click('[data-ag="fold-checks"]');
    await page.hover(".ag-ck");
    await page.click("[data-delegate]");
    assert.deepEqual((await events(page)).map((e) => [e.type, e.id]), [["fe-undo", "e3"], ["fe-history", "e2"], ["fe-delegate", undefined]]);
  } finally { await page.close(); }
});

/* flow-2c: Т-В18 — типи pin/team/tuner на фікстурі ?src=pin,team,tuner */
const SRC = "?src=pin,team,tuner";
const evs = (page) => page.evaluate(() => window.events.map((e) => ({ type: e.type, source: e.source, id: e.id, text: e.text, item: e.item ? e.item.source : undefined })));

test("pin/team/tuner: клік по [data-close] → fe-resolve з source, картка не розгортається; reopen/takeback/treset", async () => {
  const page = await open(SRC);
  try {
    await page.hover(card("p1"));
    await page.click(`${card("p1")} [data-close]`);
    await page.hover(card("b"));
    await page.click(`${card("b")} [data-takeback]`);
    await page.hover(card("pkg"));
    await page.click(`${card("pkg")} [data-treset]`);
    assert.deepEqual((await evs(page)).map((e) => [e.type, e.source, e.id]), [["fe-resolve", "pin", "p1"], ["fe-takeback", "team", "b"], ["fe-tuner-reset", "tuner", "pkg"]]);
    assert.equal(await page.locator(".ag-it.on").count(), 0, "кнопки дій не розгортають картку");
  } finally { await page.close(); }
});

test("pin: клік по картці → fe-show з item.source; Enter у [data-rep] → fe-reply з source; чернетка переживає перемальовку", async () => {
  const page = await open(SRC);
  try {
    await page.click(`${card("p1")} .ag-t`);
    assert.deepEqual((await evs(page))[0], { type: "fe-show", source: undefined, id: "p1", text: undefined, item: "pin" });
    const ta = page.locator(`${card("p1")} [data-rep] .ds-reply__ta`);
    await ta.click();
    await page.keyboard.type("так");
    await page.evaluate(() => window.render());
    assert.equal(await page.locator(`${card("p1")} [data-rep] .ds-reply__ta`).inputValue(), "так");
    await page.keyboard.press("Enter");
    assert.deepEqual((await evs(page)).at(-1), { type: "fe-reply", source: "pin", id: "p1", text: "так", item: undefined });
  } finally { await page.close(); }
});

test("tuner: розгорнутий показує .ag-tun і .ag-note; згорнутий — ні; поля відповіді нема; типи-іконки намальовані", async () => {
  const page = await open(SRC);
  try {
    assert.equal(await page.locator(".ag-tun").count(), 0);
    await page.click(`${card("pkg")} .ag-t`);
    assert.equal(await page.locator(`${card("pkg")} .ag-tun .ag-tr`).count(), 2);
    assert.equal(await page.locator(`${card("pkg")} .ag-note`).innerText(), "Дрібниці");
    assert.equal(await page.locator(`${card("pkg")} [data-rep]`).count(), 0);
    for (const id of ["p1", "b", "pkg"]) {
      const bb = await page.locator(`${card(id)} .ag-ic svg`).boundingBox();
      assert.ok(bb && bb.width > 0, id);
    }
  } finally { await page.close(); }
});
