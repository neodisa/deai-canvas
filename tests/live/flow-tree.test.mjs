import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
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

async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 600, height: 500 } });
  await page.goto(`${base}/tests/live/fixtures/flow-tree.html`);
  await page.waitForFunction(() => window.mount);
  await page.evaluate((o) => window.mount(o), opts);
  return page;
}
const ev = (page) => page.evaluate(() => window.events.map((e) => ({ ...e })));

test("згортання переживає повторний рендер без наборів у опціях", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  await page.evaluate(() => window.mount({}));
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0, "набір згорнутих загубився");
  await page.close();
});

test("folded: undefined не кидає і не стирає набір", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  await page.evaluate(() => window.mount({ folded: undefined, foldedLayers: undefined }));
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  assert.ok(await page.locator('[data-flow-row="a"]').count());
  await page.close();
});

test("fold-change: подія з kind/id для флоу й шару", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  await page.locator('[data-layer-ref="n"] [data-lchev]').click();
  const e = (await ev(page)).filter((x) => x.type === "fold-change");
  assert.deepEqual(e.map((x) => `${x.kind}:${x.id}`), ["flow:a", "layer:n"]);
  assert.equal(await page.locator('[data-layer-ref="n#e"]').count(), 0, "стан сховано");
  await page.close();
});

test("прокрутка списку переживає повний рендер", async () => {
  const page = await open();
  await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => { l.scrollTop = 120; });
  const before = await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => l.scrollTop);
  assert.ok(before > 0, "фікстура мусить прокручуватись");
  await page.evaluate(() => window.mount({}));
  assert.equal(await page.locator('[data-ft-sec="flows"] .ft-list').evaluate((l) => l.scrollTop), before);
  await page.close();
});

test("setPanelHighlight: класи міняються, вузли ті самі, без перерендеру", async () => {
  const page = await open();
  await page.evaluate(() => { window.tag = document.querySelector('[data-layer-ref="n"]'); window.tag2 = document.querySelector('[data-layer-ref="z"]'); window.tag.__m = 1; });
  await page.evaluate(() => window.hl({ sel: "n", hover: "z" }));
  assert.ok(await page.evaluate(() => document.querySelector('[data-layer-ref="n"]') === window.tag && window.tag.__m === 1), "вузол замінено");
  assert.ok(await page.evaluate(() => window.tag.classList.contains("sel") && window.tag2.classList.contains("hv")));
  await page.evaluate(() => window.hl({ sel: "z", hover: null }));
  assert.ok(await page.evaluate(() => !window.tag.classList.contains("sel") && window.tag2.classList.contains("sel") && !window.tag2.classList.contains("hv")));
  await page.evaluate(() => window.hl({ flowId: "b" }));
  assert.ok(await page.evaluate(() => document.querySelector('[data-flow-row="b"]').classList.contains("sel") && !document.querySelector('[data-flow-row="a"]').classList.contains("sel")));
  await page.close();
});

test("підсвітка переживає повний рендер (стан тримає панель)", async () => {
  const page = await open();
  await page.evaluate(() => window.hl({ sel: "n" }));
  await page.locator('[data-flow-row="a"] [data-chev]').click();
  assert.equal(await page.locator('[data-layer-ref="n"].sel').count(), 1);
  await page.close();
});

test("layer-hover: той самий рядок — одна подія; вихід скидає", async () => {
  const page = await open();
  const row = page.locator('[data-layer-ref="n"]');
  const hv = async () => (await ev(page)).filter((x) => x.type === "layer-hover").map((x) => x.ref);
  await row.hover();
  await page.evaluate(() => window.mount({}));                 // перемальовка під курсором
  await page.mouse.move(...(await row.evaluate((r) => { const b = r.getBoundingClientRect(); return [b.x + 40, b.y + 10]; })));
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n"], "перемальовка під курсором не повторює");
  await page.locator('[data-layer-ref="n"] .ft-nm').hover();
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n"], "рух усередині рядка не повторює");
  await page.mouse.move(500, 450);
  assert.equal((await hv()).at(-1), null);
  await row.hover();
  assert.deepEqual((await hv()).filter((r) => r === "n"), ["n", "n"], "після виходу — знову");
  await page.close();
});

test("Поза флоу: sel для __loose, не для реального флоу з id loose", async () => {
  const page = await open({ flowId: "__loose" });
  assert.equal(await page.locator(".ft-loose.sel").count(), 1);
  assert.equal(await page.locator('[data-flow-row="loose"].sel').count(), 0);
  await page.evaluate(() => window.mount({ flowId: "loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 0);
  assert.equal(await page.locator('[data-flow-row="loose"].sel').count(), 1);
  await page.evaluate(() => window.mount({ flowId: "a" }));
  await page.evaluate(() => window.hl({ flowId: "__loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 1, "setPanelHighlight знає __loose");
  await page.evaluate(() => window.hl({ flowId: "loose" }));
  assert.equal(await page.locator(".ft-loose.sel").count(), 0);
  await page.locator(".ft-loose").click();
  assert.ok((await ev(page)).some((x) => x.type === "loose-open"));
  await page.close();
});

test("клавіатура: Enter/Space на рядку — як клік; на шевроні — згортання; на заголовку — секція", async () => {
  const page = await open();
  await page.locator('[data-flow-row="b"]').focus();
  await page.keyboard.press("Enter");
  await page.locator('[data-layer-ref="z"]').focus();
  await page.keyboard.press("Space");
  const e = await ev(page);
  assert.ok(e.some((x) => x.type === "flow-open" && x.id === "b"));
  assert.ok(e.some((x) => x.type === "layer-select" && x.ref === "z"));
  await page.locator('[data-flow-row="a"] [data-chev]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-flow-row="b"]').count(), 0);
  assert.ok(!(await ev(page)).some((x) => x.type === "flow-open" && x.id === "a"), "шеврон не відкриває флоу");
  await page.locator('[data-ft-sec="flows"] [data-ft-head]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('[data-ft-head]').getAttribute("aria-expanded"), "false");
  await page.close();
});

test("фокус переживає перемальовку: шеврон і заголовок секції", async () => {
  const page = await open();
  await page.locator('[data-flow-row="a"] [data-chev]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-chev")), "a", "фокус шеврона загублено");
  await page.locator('[data-layer-ref="n"] [data-lchev]').focus();
  await page.keyboard.press("Space");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-lchev")), "n");
  await page.locator("[data-ft-head]").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-ft-head")), true, "фокус заголовка загублено");
  await page.close();
});

test("фокус рядка переживає повний рендер оболонки", async () => {
  const page = await open();
  await page.locator('[data-layer-ref="z"]').focus();
  await page.evaluate(() => window.mount({ sel: "z" }));
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-layer-ref")), "z");
  await page.close();
});

/* ── flow-2b: Т-Б13a — новий флоу, «⋯», перейменування, шари ── */
const intents = (page) => page.evaluate(() => window.events.filter((e) => e.type === "intent").map((e) => e.intent));
const clearEv = (page) => page.evaluate(() => { window.events.length = 0; });
const openEdit = async (extra = {}) => { const page = await open(); await page.evaluate((x) => window.mount({ parsed: window.parsedEdit, edit: true, ...x }), extra); return page; };
const ied = ".ft-ied-layer .fv-ied input";
const menuOf = async (page, id) => { await page.locator(`.ft-row[data-flow-row="${id}"]`).hover(); await page.locator(`.ft-row[data-flow-row="${id}"] [data-act="menu"]`).click(); };

test("«+» → поле в оверлеї → «Нова» → Enter → add-flow з parent:null; Esc закриває поле без наміру; клік по «+» секцію не згортає", async () => {
  const page = await openEdit();
  await page.locator('[data-ft-head] [data-act="new-flow"]').click();
  assert.equal(await page.locator('[data-ft-sec="flows"].shut').count(), 0, "«+» не згортає секцію");
  assert.equal(await page.locator(`[data-ft-head][aria-expanded="true"]`).count(), 1);
  await page.locator(ied).fill("Нова"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [{ op: "add-flow", parent: null, title: "Нова" }]);
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0, "поле закрито після Enter");
  await clearEv(page);
  await page.locator('[data-ft-head] [data-act="new-flow"]').click(); await page.locator(ied).fill("Не збережу"); await page.keyboard.press("Escape");
  assert.deepEqual(await intents(page), [], "Esc — без наміру");
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0);
  await page.close();
});

test("«+» на згорнутій секції розкриває її, а не згортає; клік по заголовку поза «+» і далі згортає", async () => {
  const page = await openEdit();
  await page.locator("[data-ft-head] .ft-ht").click();
  assert.equal(await page.locator('[data-ft-sec="flows"].shut').count(), 1, "заголовок згортає");
  await page.locator('[data-ft-head] [data-act="new-flow"]').click();
  assert.equal(await page.locator('[data-ft-sec="flows"].shut').count(), 0, "«+» розкрив секцію для поля");
  assert.equal(await page.locator(ied).count(), 1);
  await page.close();
});

test("поле правки переживає перемальовування панелі: mount() під час набору не втрачає поле й значення", async () => {
  const page = await openEdit();
  await page.locator('[data-ft-head] [data-act="new-flow"]').click();
  await page.locator(ied).fill("Чернетка назви");
  const same = await page.evaluate(() => { window.__fieldNode = document.querySelector(".ft-ied-layer .fv-ied input"); return true; });
  assert.ok(same);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));          // перемальовування (опитування, hover, fold)
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true, flowId: "d" }));
  assert.equal(await page.locator(ied).inputValue(), "Чернетка назви", "оверлей поза innerHTML: значення живе");
  assert.equal(await page.evaluate(() => window.__fieldNode === document.querySelector(".ft-ied-layer .fv-ied input")), true, "той самий вузол: поле не перестворювалось");
  assert.equal(await page.evaluate(() => document.activeElement === window.__fieldNode), true, "фокус лишився в полі");
  await page.keyboard.press("Enter");
  assert.deepEqual((await intents(page)).map((i) => i.title), ["Чернетка назви"]);
  await page.close();
});

test("поле лежить під заголовком секції й іде за якорем при перемальовуванні й прокрутці", async () => {
  const page = await openEdit();
  await page.locator('.ft-row[data-flow-row="d"]').dblclick();
  const box = () => page.locator(".ft-ied-layer .fv-ied").boundingBox();
  const row = () => page.locator('.ft-row[data-flow-row="d"]').boundingBox();
  const r0 = await row(), b0 = await box();
  assert.ok(Math.abs(b0.y - r0.y) <= 4, `поле поверх рядка: ${b0.y} проти ${r0.y}`);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  const b1 = await box();
  assert.ok(Math.abs(b1.y - (await row()).y) <= 4, "після перемальовування лишилось на рядку");
  await page.close();
});

test("якір зник (флоу прибрали з розбору) → поле закривається як скасування, без наміру", async () => {
  const page = await openEdit();
  await page.locator('.ft-row[data-flow-row="d"]').dblclick();
  await page.locator(ied).fill("Щось");
  await page.evaluate(() => window.mount({ parsed: window.parsed, edit: true }));                // у `parsed` флоу d нема
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("«⋯» на b → «Прибрати флоу» → remove-flow; «Новий вкладений» → add-flow з parent:b; подвійний клік по рядку → rename-flow", async () => {
  const page = await openEdit();
  await menuOf(page, "b"); await page.locator('.ft-menu [data-act="remove"]').click();
  await menuOf(page, "b"); await page.locator('.ft-menu [data-act="new"]').click(); await page.keyboard.type("Вкладений"); await page.keyboard.press("Enter");
  await page.locator('.ft-row[data-flow-row="d"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Інша"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [{ op: "remove-flow", flow: "b" }, { op: "add-flow", parent: "b", title: "Вкладений" }, { op: "rename-flow", flow: "d", title: "Інша" }]);
  assert.equal(await page.locator(".ft-menu").count(), 0, "меню закрите після вибору");
  await page.close();
});

test("«⋯»: клік не відкриває флоу; пункти — Новий вкладений · Перейменувати · [На верхній рівень] · Прибрати; «На верхній рівень» → move-flow; рядок у меню без підписів-наслідків", async () => {
  const page = await openEdit();
  await menuOf(page, "a");
  assert.deepEqual(await page.locator(".ft-menu [data-act]").evaluateAll((bs) => bs.map((b) => b.dataset.act)), ["new", "rename", "remove"], "верхній флоу без «На верхній рівень»");
  assert.equal(await page.locator(".ft-menu").evaluate((m) => m.querySelectorAll("small,.ft-hint").length), 0);
  assert.equal((await ev(page)).filter((x) => x.type === "flow-open").length, 0, "клік по «⋯» флоу не відкриває");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".ft-menu").count(), 0, "Esc закриває меню");
  await menuOf(page, "c");
  assert.deepEqual(await page.locator(".ft-menu [data-act]").evaluateAll((bs) => bs.map((b) => b.dataset.act)), ["new", "rename", "top", "remove"]);
  await page.locator('.ft-menu [data-act="top"]').click();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "c", parent: null, after: "a" }]);
  await page.close();
});

test("меню: клік повз закриває; повторний клік по «⋯» закриває; меню переживає перемальовування", async () => {
  const page = await openEdit();
  await menuOf(page, "b");
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  assert.equal(await page.locator(".ft-menu").count(), 1, "меню в шарі, а не в перемальовуваному вмісті");
  await page.locator('.ft-row[data-flow-row="b"] [data-act="menu"]').click();
  assert.equal(await page.locator(".ft-menu").count(), 0, "повторний клік");
  await menuOf(page, "b");
  await page.mouse.click(450, 450);
  assert.equal(await page.locator(".ft-menu").count(), 0, "клік повз");
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("перейменування: Esc скасовує; клік повз зберігає; порожня й пробіли — нічого; та сама назва — нічого", async () => {
  const page = await openEdit();
  const row = '.ft-row[data-flow-row="d"]';
  await page.locator(row).dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Інша"); await page.keyboard.press("Escape");
  assert.deepEqual(await intents(page), [], "Esc");
  await page.locator(row).dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.press("Backspace"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [], "порожня");
  await page.locator(row).dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("   "); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [], "самі пробіли");
  await page.locator(row).dblclick(); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [], "незмінена назва (no-change)");
  await page.locator(row).dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("  Нова назва  ");
  await page.locator('.ft-row[data-flow-row="a"] .ft-nm').click();                               // клік повз
  assert.deepEqual(await intents(page), [{ op: "rename-flow", flow: "d", title: "Нова назва" }], "клік повз зберігає, краї обрізано");
  await page.close();
});

test("шари: подвійний клік по екрану → relabel(label) вузла; рішення, Старт і Фініш — теж; стан — ні", async () => {
  const page = await openEdit();
  await page.locator('.ft-row.ft-ly[data-layer-ref="n1"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Вітання"); await page.keyboard.press("Enter");
  await page.locator('.ft-row.ft-ly[data-layer-ref="q"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Чи так"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [
    { op: "relabel", flow: "a", target: { node: "n1" }, field: "label", value: "Вітання" },
    { op: "relabel", flow: "a", target: { node: "q" }, field: "label", value: "Чи так" }]);
  await page.evaluate(() => { window.events.length = 0; });
  for (const [ref, v] of [["s", "Вхід"], ["z", "Готово"]]) {
    await page.locator(`.ft-row.ft-ly[data-layer-ref="${ref}"]`).dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type(v); await page.keyboard.press("Enter");
  }
  assert.deepEqual(await intents(page), [
    { op: "relabel", flow: "a", target: { node: "s" }, field: "label", value: "Вхід" },
    { op: "relabel", flow: "a", target: { node: "z" }, field: "label", value: "Готово" }], "Старт і Фініш у дереві — relabel label");
  await page.locator('.ft-row.ft-ly[data-layer-ref="s"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.press("Backspace"); await page.keyboard.press("Enter");
  assert.equal((await intents(page)).length, 2, "порожня назва — скасування, наміру нема");
  await page.close();
});

test("«Поза флоу» не має «⋯» і не перейменовується", async () => {
  const page = await open(); await page.evaluate(() => window.mount({ edit: true }));
  assert.equal(await page.locator(".ft-loose").count(), 1);
  assert.equal(await page.locator(".ft-loose [data-act]").count(), 0);
  await page.locator(".ft-loose[data-loose]").dblclick();
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0);
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("лише для читання або без права правки: ні «+», ні «⋯», ні перейменування", async () => {
  for (const extra of [{ edit: false }, { edit: undefined }, { readonly: true }]) {
    const page = await openEdit(extra);
    assert.equal(await page.locator('[data-act]').count(), 0, JSON.stringify(extra));
    await page.locator('.ft-row[data-flow-row="d"]').dblclick();
    await page.locator('.ft-row.ft-ly[data-layer-ref="n1"]').dblclick();
    assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0);
    await page.evaluate(() => document.querySelector(".ft-root, #p").dispatchEvent(new CustomEvent("flow-crumb-dbl", { detail: { id: "d" } })));
    assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0, "крихта теж не відкриває поле");
    assert.deepEqual(await intents(page), []);
    await page.close();
  }
});

test("правку вимкнули під час набору (edit → false): поле й меню закриваються", async () => {
  const page = await openEdit();
  await menuOf(page, "b");
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: false }));
  assert.equal(await page.locator(".ft-menu").count(), 0);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  await page.locator('.ft-row[data-flow-row="d"]').dblclick();
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: false }));
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0);
  await page.close();
});

test("крихта: flow-crumb-dbl → поле на рядку флоу (розкриває згорнутих предків) → rename-flow", async () => {
  const page = await openEdit();
  await page.locator('.ft-row[data-flow-row="a"] [data-chev]').click();               // a згорнуто: b і c сховані
  assert.equal(await page.locator('.ft-row[data-flow-row="c"]').count(), 0);
  await page.evaluate(() => document.getElementById("p").dispatchEvent(new CustomEvent("flow-crumb-dbl", { detail: { id: "c" } })));
  assert.equal(await page.locator('.ft-row[data-flow-row="c"]').count(), 1, "предків розкрито");
  await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Нова C"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [{ op: "rename-flow", flow: "c", title: "Нова C" }]);
  await page.evaluate(() => document.getElementById("p").dispatchEvent(new CustomEvent("flow-crumb-dbl", { detail: { id: "__loose" } })));
  assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0, "«Поза флоу» крихтою не перейменовується");
  await page.close();
});

test("довжина: поле стеля 200 кодових точок, без «осиротілої» сурогатної половини", async () => {
  const page = await openEdit();
  await page.locator('[data-ft-head] [data-act="new-flow"]').click();
  await page.locator(ied).fill("a".repeat(199) + "😀😀" + "b".repeat(50)); await page.keyboard.press("Enter");
  const [it] = await intents(page);
  assert.equal([...it.title].length, 200);
  assert.equal(it.title.isWellFormed(), true);
  assert.equal(it.title.endsWith("😀"), true);
  await page.close();
});

test("клавіші в полі не доходять до гарячих клавіш (документ) і до клавіатури дерева", async () => {
  const page = await openEdit();
  await page.evaluate(() => { window.__keys = 0; document.addEventListener("keydown", () => { window.__keys++; }); });
  await page.locator('[data-ft-head] [data-act="new-flow"]').click();
  await page.keyboard.type("Ab c.1 ");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Backspace");
  assert.equal(await page.evaluate(() => window.__keys), 0, "жодного keydown на документі, поки фокус у полі");
  assert.equal((await ev(page)).filter((x) => x.type === "layer-select" || x.type === "flow-open" || x.type === "fold-change").length, 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.__keys), 0, "Esc теж лишається в полі");
  await page.close();
});

test("ворожа назва: у рядках, меню, полі — текстом; жодного <img>, onerror не спрацьовує", async () => {
  const page = await openEdit();
  const evil = '<img src=x onerror="window.__xss=1">';
  await page.evaluate(async (e) => {
    const { readFlows } = await import("../../../app/flow-model.js");
    window.mount({ edit: true, flowId: "a", parsed: readFlows({ version: 3, flows: [{ id: "a", title: e, nodes: [{ id: "n", page: "x", label: e }], edges: [] }, { id: "b", title: e, parent: "a", nodes: [], edges: [] }] }, [{ id: "x", name: "X" }]) });
  }, evil);
  await menuOf(page, "b");
  await page.locator('.ft-menu [data-act="rename"]').click();
  assert.equal(await page.locator(ied).inputValue(), evil, "у полі — значення як є (властивість value)");
  await page.keyboard.press("Escape");
  await menuOf(page, "b");
  await page.waitForTimeout(100);
  assert.equal(await page.locator("#p img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.match(await page.locator(".ft-menu").getAttribute("aria-label"), /<img/, "назва в атрибуті лишилась текстом");
  await page.close();
});

/* Мутанти Т-Б13a (28.11.2026), усі 16 вбиті: меню на «Поза флоу»; «На верхній рівень» для верхніх; поле в перемальовуваному контейнері (7 тестів);
 * порожня назва шле намір; незмінена назва шле намір; esc() знято з меню (ловить лише юніт — у живому aria-label усе одно містить «<img»);
 * «+» згортає секцію; readonly показує «⋯»; Esc зберігає; стеля 500 замість 200; перейменування Старту; витік клавіш; якір зник, а поле лишилось;
 * topMove без after; layerRenamable ігнорує сирий запис; меню без закриття кліком повз.
 * Еквівалентні: зняти `maxLen: INLINE_MAX` у `openEditor` зовсім — `openInline` має типову стелю DEF_MAX = 200 = INLINE_MAX (значення тримає тест на 500). */

/* ── flow-2b: Т-Б13b — перетягування флоу в дереві ── */
const tall = (page) => page.evaluate(() => { document.getElementById("p").style.height = "480px"; });      // у 300 px список флоу (46 %) ховає нижні рядки під шаром
const openDrag = async (extra = {}) => { const page = await openEdit(extra); await tall(page); return page; };
const rowSel = (id) => (id === "__loose" ? ".ft-loose[data-loose]" : `.ft-row[data-flow-row="${id}"]`);
const down = async (page, id) => { const a = await page.locator(rowSel(id)).boundingBox(); await page.mouse.move(a.x + a.width * 0.5, a.y + a.height / 2); await page.mouse.down(); return a; };
const dragRow = async (page, from, to, at) => {                               // at: 0.1 — верхня чверть, 0.5 — середина, 0.9 — нижня
  const a = await down(page, from);
  await page.mouse.move(a.x + a.width * 0.5 + 4, a.y + a.height / 2 + 6, { steps: 3 });
  const b = await page.locator(rowSel(to)).boundingBox();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * at, { steps: 6 });
  return { a, b };
};
const watchGhost = (page) => page.evaluate(() => { window.__ghostSeen = 0; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains("ft-ghost")) window.__ghostSeen++; }))).observe(document.body, { childList: true }); });
const ghostSeen = (page) => page.evaluate(() => window.__ghostSeen);      // привид міг бути знятий наступним кадром — спостерігач бачить і такий
const ghosts = (page) => page.locator(".ft-ghost").count();
const clean = async (page) => {                                                // після жесту: ні привида, ні міток, ні класу на body
  assert.equal(await ghosts(page), 0, "привид зник");
  assert.equal(await page.locator(".dz-before,.dz-after,.dz-in,.dz-no,.dragging").count(), 0, "міток нема");
  assert.equal(await page.evaluate(() => document.body.classList.contains("ft-dragging")), false);
};

test("перетягнути d на середину a → move-flow {parent: a, after: b}; привид зникає; мітка dz-in", async () => {
  const page = await openDrag();
  await dragRow(page, "d", "a", 0.5); await page.waitForSelector(".ft-ghost");
  assert.equal(await page.locator('.ft-row[data-flow-row="a"].dz-in').count(), 1);
  assert.equal(await page.locator('.ft-row[data-flow-row="d"].dragging').count(), 1);
  await page.mouse.up();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "d", parent: "a", after: "b" }]);
  await clean(page);
  assert.equal((await ev(page)).filter((x) => x.type === "flow-open").length, 0, "клік після жесту проковтнуто");
  await page.close();
});

test("зони «перед»/«після»: лінія dz-before/dz-after і правильний after", async () => {
  const page = await openDrag();
  await dragRow(page, "d", "a", 0.1);
  assert.equal(await page.locator('.ft-row[data-flow-row="a"].dz-before').count(), 1);
  await page.mouse.up();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "d", parent: null, after: null }], "d стає першим");
  await clearEv(page);
  await dragRow(page, "c", "b", 0.9);
  assert.equal(await page.locator('.ft-row[data-flow-row="b"].dz-after').count(), 1);
  await page.mouse.up();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "c", parent: "a", after: "b" }], "c — сестра b, після неї");
  await page.close();
});

test("те саме місце — жодного наміру й жодної мітки (d після a; d на середину d)", async () => {
  const page = await openDrag();
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true, folded: new Set(["a"]) }));       // a згорнуто: сусіди a, d
  await dragRow(page, "d", "a", 0.9);
  assert.equal(await page.locator(".dz-before,.dz-after,.dz-in,.dz-no").count(), 0, "для того самого місця мітки нема");
  await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  await clearEv(page);
  await dragRow(page, "d", "d", 0.5);
  assert.equal(await page.locator(".dz-before,.dz-after,.dz-in,.dz-no").count(), 0, "над самим собою — ні мітки, ні «заборонено»");
  await page.mouse.up();
  assert.deepEqual(await intents(page), [], "на себе");
  assert.equal((await ev(page)).filter((x) => x.type === "flow-open").length, 0, "відпускання над тим самим рядком не відкриває його кліком");
  await clean(page);
  await page.close();
});

test("перетягнути a у власного нащадка c — рядок dz-no, жодної події; у нащадка нащадка теж", async () => {
  const page = await openDrag();
  await dragRow(page, "a", "c", 0.5);
  assert.equal(await page.locator('.ft-row[data-flow-row="c"].dz-no').count(), 1);
  await page.mouse.up();
  await dragRow(page, "a", "b", 0.1); await page.mouse.up();
  await dragRow(page, "a", "b", 0.9); await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  await clean(page);
  await page.close();
});

test("«Поза флоу» не тягнеться й не приймає (dz-no)", async () => {
  const page = await open(); await tall(page);
  await page.evaluate(async () => {
    const { readFlows } = await import("../../../app/flow-model.js");
    window.mount({ edit: true, parsed: readFlows({ version: 3, flows: [{ id: "a", nodes: [{ id: "n", page: "x" }], edges: [] }, { id: "d", nodes: [], edges: [] }] }, [{ id: "x", name: "X" }, { id: "y", name: "Y" }]) });
  });
  assert.equal(await page.locator(".ft-loose[data-loose]").count(), 1, "фікстура має «Поза флоу»");
  await watchGhost(page);
  await dragRow(page, "__loose", "a", 0.5);
  assert.equal(await ghosts(page), 0, "жесту нема"); assert.equal(await ghostSeen(page), 0, "привид не з'являвся навіть на кадр");
  await page.mouse.up();
  await dragRow(page, "a", "__loose", 0.5);
  assert.equal(await page.locator(".ft-loose.dz-no").count(), 1);
  await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  await clean(page);
  await page.close();
});

test("«прибирається» і синтетичний флоу: не тягнуться й не приймають", async () => {
  const page = await openDrag();
  await page.evaluate(async () => {
    const { readFlows } = await import("../../../app/flow-model.js");
    const p = readFlows({ version: 3, flows: [{ id: "a", nodes: [], edges: [] }, { id: "r", removing: true, nodes: [], edges: [] }, { id: "s", nodes: [], edges: [] }, { id: "d", nodes: [], edges: [] }] }, []);
    delete p.flows.find((f) => f.id === "s").rawFlow;                      // синтетичний: сирого запису нема
    window.mount({ parsed: p, edit: true });
  });
  await watchGhost(page);
  for (const bad of ["r", "s"]) {
    await dragRow(page, bad, "a", 0.5);
    assert.equal(await ghosts(page), 0, `${bad} не тягнеться`); assert.equal(await ghostSeen(page), 0, `${bad}: привид не з'являвся навіть на кадр`);
    await page.mouse.up();
    await dragRow(page, "d", bad, 0.5);
    assert.equal(await page.locator(`.ft-row[data-flow-row="${bad}"].dz-no`).count(), 1, `${bad} не приймає`);
    await page.mouse.up();
    await page.evaluate(() => { window.__ghostSeen = 0; });                                  // далі лічильник знову про жест ІЗ «поганого» рядка
  }
  assert.deepEqual(await intents(page), []);
  await page.close();
});

test("згорнутий флоу розкривається над ним НЕ раніше 0.5 с і не пізніше 1.2 с; fold-change; у зоні «перед» — ні", async () => {
  const page = await openDrag();
  await page.locator('.ft-row[data-flow-row="a"] [data-chev]').click();
  await clearEv(page);
  await dragRow(page, "d", "a", 0.1);                                           // верхня чверть: не розкриває
  await page.waitForTimeout(900);
  assert.equal(await page.locator('.ft-row[data-flow-row="b"]').count(), 0, "у зоні «перед» не розкрито");
  const t0 = Date.now();
  const b = await page.locator(rowSel("a")).boundingBox();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5, { steps: 2 });
  await page.waitForSelector('.ft-row[data-flow-row="b"]', { timeout: 1500 });
  const dt = Date.now() - t0;
  assert.ok(dt >= 500 && dt <= 1200, `розкрилось за ${dt} мс`);
  assert.deepEqual((await ev(page)).filter((x) => x.type === "fold-change").map((x) => `${x.kind}:${x.id}`), ["flow:a"]);
  assert.equal(await ghosts(page), 1, "жест живий після розкриття");
  await page.mouse.up();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "d", parent: "a", after: "b" }], "після розкриття ціль — розкритий a; b — остання дитина");
  await page.close();
});

test("простий клік і клік із зсувом < 4 px лишаються кліком: відкриває флоу, жодного жесту", async () => {
  const page = await openDrag();
  await page.locator(rowSel("d")).click();
  const a = await down(page, "d");
  await page.mouse.move(a.x + a.width * 0.5 + 2, a.y + a.height / 2 + 2); assert.equal(await ghosts(page), 0);
  await page.mouse.up();
  assert.deepEqual((await ev(page)).filter((x) => x.type === "flow-open").map((x) => x.id), ["d", "d"]);
  assert.deepEqual(await intents(page), []);
  await page.locator('.ft-row[data-flow-row="a"] [data-chev]').click();
  assert.equal(await page.locator('.ft-row[data-flow-row="b"]').count(), 0, "шеврон згортає як і раніше");
  await page.close();
});

test("жест не стартує з «⋯», «+», шеврона, відкритого меню й поля правки; шари не тягнуться", async () => {
  const page = await openDrag();
  const tryFrom = async (sel, dx = 0) => {
    const b = await page.locator(sel).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + 60, { steps: 6 });
    const g = await ghosts(page);
    await page.mouse.up();
    return g;
  };
  await page.locator(rowSel("b")).hover();
  assert.equal(await tryFrom('.ft-row[data-flow-row="b"] [data-act="menu"]'), 0, "«⋯»");
  await page.keyboard.press("Escape");
  assert.equal(await tryFrom('[data-ft-head] [data-act="new-flow"]'), 0, "«+»");
  await page.keyboard.press("Escape");
  assert.equal(await tryFrom('.ft-row[data-flow-row="a"] [data-chev]'), 0, "шеврон");
  await menuOf(page, "d");
  assert.equal(await tryFrom(".ft-menu .ft-mi >> nth=0"), 0, "відкрите меню");
  await page.keyboard.press("Escape");
  await page.locator(rowSel("d")).dblclick();
  assert.equal(await tryFrom(ied), 0, "поле правки");
  await page.keyboard.press("Escape");
  assert.equal(await tryFrom('.ft-row.ft-ly[data-layer-ref="n1"]'), 0, "рядок шару");
  assert.deepEqual((await intents(page)).filter((i) => i.op === "move-flow"), []);
  await page.close();
});

test("перемальовування посеред жесту (опитування): жест живий, мітки відновлюються, привид один, скидання працює", async () => {
  const page = await openDrag();
  const { b } = await dragRow(page, "d", "a", 0.5);
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  assert.equal(await ghosts(page), 1, "один привид");
  assert.equal(await page.locator('.ft-row[data-flow-row="a"].dz-in').count(), 1, "мітка цілі після перемальовування");
  assert.equal(await page.locator('.ft-row[data-flow-row="d"].dragging').count(), 1, "мітка джерела після перемальовування");
  await page.mouse.move(b.x + b.width * 0.5 + 3, b.y + b.height * 0.5 + 1);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  await page.mouse.up();
  assert.deepEqual(await intents(page), [{ op: "move-flow", flow: "d", parent: "a", after: "b" }]);
  await clean(page);
  await page.close();
});

test("Esc скасовує: привида нема, намір не йде, клік після відпускання не відкриває флоу, Esc не доходить до документа", async () => {
  const page = await openDrag();
  await page.evaluate(() => { window.__keys = 0; document.addEventListener("keydown", () => { window.__keys++; }); });
  await dragRow(page, "d", "a", 0.5);
  await page.keyboard.press("Escape");
  await clean(page);
  assert.equal(await page.evaluate(() => window.__keys), 0, "Esc лишається в жесті");
  const d = await page.locator(rowSel("d")).boundingBox();
  await page.mouse.move(d.x + d.width * 0.5, d.y + d.height / 2);                         // відпускаємо над рядком, з якого почали: без ковтання клік відкрив би d
  await page.mouse.up();
  await page.waitForTimeout(50);
  assert.deepEqual(await intents(page), []);
  assert.equal((await ev(page)).filter((x) => x.type === "flow-open").length, 0);
  await page.locator(rowSel("d")).click();                                             // слухачі зняті: нормальний клік знову працює
  assert.equal((await ev(page)).filter((x) => x.type === "flow-open").length, 1, "проковтнуто лише один клік");
  await page.close();
});

test("pointercancel, blur вікна й вимкнення правки посеред жесту скасовують чисто", async () => {
  const page = await openDrag();
  await dragRow(page, "d", "a", 0.5);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 })));
  await clean(page); await page.mouse.up();
  await dragRow(page, "d", "a", 0.5);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await clean(page); await page.mouse.up();
  await dragRow(page, "d", "a", 0.5);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: false }));
  await clean(page); await page.mouse.up();
  assert.deepEqual(await intents(page), []);
  await page.evaluate(() => window.mount({ parsed: window.parsedEdit, edit: true }));
  await dragRow(page, "d", "a", 0.5); await page.mouse.up();
  assert.equal((await intents(page)).length, 1, "після скасувань жест знову працює");
  await page.close();
});

test("чужий pointerId не керує жестом", async () => {
  const page = await openDrag();
  await dragRow(page, "d", "a", 0.5);
  await page.evaluate(() => { window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 77 })); window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 77 })); });
  assert.equal(await ghosts(page), 1, "жест живий");
  await page.mouse.up();
  assert.equal((await intents(page)).length, 1);
  await page.close();
});

test("readonly й edit:false: перетягування немає зовсім", async () => {
  for (const extra of [{ readonly: true }, { edit: false }]) {
    const page = await openDrag(extra); await watchGhost(page);
    await dragRow(page, "d", "a", 0.5);
    assert.equal(await ghosts(page), 0, JSON.stringify(extra)); assert.equal(await ghostSeen(page), 0, `${JSON.stringify(extra)}: привид не з'являвся навіть на кадр`);
    await page.mouse.up();
    assert.deepEqual(await intents(page), []);
    await page.close();
  }
});

test("автопрокрутка в 28 px від країв списку: униз і вгору", async () => {
  const page = await open(); await page.evaluate(() => window.mount({ edit: true, folded: new Set(["a"]) }));
  const list = page.locator('[data-ft-sec="flows"] .ft-list');
  const lb = await list.boundingBox();
  const a = await down(page, "a");
  await page.mouse.move(a.x + a.width * 0.5 + 4, a.y + a.height / 2 + 6, { steps: 3 });
  await page.mouse.move(lb.x + 40, lb.y + lb.height - 8, { steps: 4 });
  await page.waitForTimeout(500);
  const st = await list.evaluate((e) => e.scrollTop);
  assert.ok(st > 20, `прокрутилось вниз на ${st}`);
  await page.mouse.move(lb.x + 40, lb.y + 8, { steps: 4 });
  await page.waitForTimeout(700);
  assert.ok(await list.evaluate((e) => e.scrollTop) < st, "і назад угору");
  await page.mouse.move(lb.x + 40, lb.y + lb.height / 2, { steps: 2 });
  const rest = await list.evaluate((e) => e.scrollTop);
  await page.waitForTimeout(300);
  assert.equal(await list.evaluate((e) => e.scrollTop), rest, "посередині не крутить");
  await page.mouse.up();
  await page.close();
});

test("скидання після автопрокрутки бере рядок під указівником, а не той, що був під ним на початку", async () => {
  const page = await open(); await page.evaluate(() => window.mount({ edit: true, folded: new Set(["a"]) }));
  const list = page.locator('[data-ft-sec="flows"] .ft-list');
  const lb = await list.boundingBox();
  const a = await down(page, "a");
  await page.mouse.move(a.x + a.width * 0.5 + 4, a.y + a.height / 2 + 6, { steps: 3 });
  await page.mouse.move(lb.x + 40, lb.y + lb.height - 8, { steps: 4 });
  await page.waitForTimeout(600);                                                      // миша стоїть, список їде під нею
  await page.mouse.up();
  const it = (await intents(page))[0];
  assert.equal(it?.op, "move-flow"); assert.equal(it.flow, "a");
  assert.match(String(it.after ?? it.parent), /^f\d+$/, `ціль — рядок з прокрученої частини: ${JSON.stringify(it)}`);
  await page.close();
});

/* Мутанти Т-Б13b (28.11.2026), усі 26 вбиті (юніт: цикл дозволено, те саме місце шле намір, removing приймає, after першої дитини замість останньої,
 * before/after переплутано, «зони» інвертовано; живі: жест із «⋯»/шеврона, без порога, перемальовування вбиває жест, мітки не відновлюються,
 * Esc/blur/pointercancel/вимкнення правки не скасовують, чужий pointerId, автопрокрутка знята, розкриття через 0.1 с / у будь-якій зоні / ніколи,
 * привид не знімається, клік після жесту не ковтається, мітка dz-no/«себе» на «Поза флоу»/самому собі, «Поза флоу»/removing/синтетичний тягнуться, readonly тягне).
 * Три з них спершу ВИЖИЛИ і дали тести: `loose/removing/readonly` — захист у глибину (кадр `tick` і перевірка перед наміром знімали жест за кадр), тож
 * `ghosts == 0` після руху їх не бачив → додано спостерігач `watchGhost` (привид не з'являвся навіть на кадр); `click-not-swallowed` — клік після жесту
 * потрапляв на спільного предка, а не на рядок → тест відпускає над рядком-джерелом; `after` першої дитини — у юніті була лише одна дитина.
 * Еквівалентних вцілілих немає. */
