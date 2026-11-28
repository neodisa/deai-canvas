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

test("шари: подвійний клік по екрану → relabel(label) вузла; рішення — теж; Старт, Фініш і стан — не перейменовуються", async () => {
  const page = await openEdit();
  await page.locator('.ft-row.ft-ly[data-layer-ref="n1"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Вітання"); await page.keyboard.press("Enter");
  await page.locator('.ft-row.ft-ly[data-layer-ref="q"]').dblclick(); await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.type("Чи так"); await page.keyboard.press("Enter");
  assert.deepEqual(await intents(page), [
    { op: "relabel", flow: "a", target: { node: "n1" }, field: "label", value: "Вітання" },
    { op: "relabel", flow: "a", target: { node: "q" }, field: "label", value: "Чи так" }]);
  for (const ref of ["s", "z"]) {
    await page.locator(`.ft-row.ft-ly[data-layer-ref="${ref}"]`).dblclick();
    assert.equal(await page.locator(".ft-ied-layer .fv-ied").count(), 0, `${ref}: поля нема`);
  }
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
