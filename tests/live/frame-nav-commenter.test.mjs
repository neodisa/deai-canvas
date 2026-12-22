/**
 * Навігація ВСЕРЕДИНІ макета не вбиває коментатора (регресія 30.11.2026).
 *
 * Дизайнер ходить по прототипу кліками (посилання `<a href="../x/index.html">` і JS `location.href = data-cb-href`),
 * а не рядками панелі. Кожен такий хід веде рамку на сирий файл без коментатора, і оболонка мусить повернути її на
 * `/commented` (`frame-nav.js`, обробник `load` у `app.js`). Запобіжник від циклу редиректів рахував ЛЮДСЬКІ кліки за
 * автоматичні: четвертий хід за 3 с вмикав замок, що тримався до кліку по рядку панелі, — рамка лишалась на сирому файлі,
 * коментування, приціл (C, G) і підсвітка під курсором мовчали.
 *
 * Фікстура синтетична: `alpha` (посилання, JS-перехід, посилання на стан), `beta`, `gamma` зі станом `gamma-empty`.
 * Перевірка «працює» — те, що бачить дизайнер: режим вмикається, елемент під курсором має обвідку `cl-hl`, клік відкриває форму.
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { armAim } from "./_island-pill.mjs";
import { chromium } from "playwright";
import { CAPTURE_SRC } from "../../app/figma-capture.js";
import { hermeticLiga } from "./_liga-supabase.mjs";
import { startServer, taskFixture } from "./fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

const PORT_BASE = 28200;
const NAV = `<script>window.addEventListener('click',function(e){var n=e.target.closest&&e.target.closest('[data-cb-href]');`
  + `if(n){e.preventDefault();location.href=n.getAttribute('data-cb-href')}})</script>`;
const HTML = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:30px"><main>
<h1>${id}</h1><p id="p" style="padding:8px">текст ${id}</p>
<a id="to-beta" href="../beta/index.html">до beta</a>
<a id="to-alpha" href="../alpha/index.html">до alpha</a>
<a id="to-state" href="../gamma-empty/index.html">до стану</a>
<a id="to-own" href="../own/index.html">до сторінки з власним CommentLayer</a>
<a id="to-extra" href="../extra/index.html">до сирої сторінки поза деревом</a>
<button id="js-gamma" data-cb-href="../gamma/index.html"><span id="js-inner">js до gamma</span></button>
<button id="js-alpha" data-cb-href="../alpha/index.html">js до alpha</button>
</main><div id="low" style="position:absolute;left:30px;top:calc(100vh - 20px);height:10px"></div>${NAV}</body></html>`;

/* Справжній цикл: `loop-a` і `loop-b` на кожному завантаженні шлють `location.href` на сусіда, поки лічильник у `sessionStorage`
   нижчий за LOOP_N, — цикл сам добігає кінця. Сторінка скрипту-переходу не користується подіями людини. */
const LOOP_N = 12;
const LOOP_JS = (other) => `<script>window.addEventListener('load',function(){var n=+(sessionStorage.getItem('cbLoop')||0)+1;sessionStorage.setItem('cbLoop',n);`
  + `if(n<${LOOP_N}){setTimeout(function(){location.href='../${other}/index.html'},30)}})</script>`;   // сторінка, що дійшла до N, далі НЕ йде
const loopHtml = (id) => HTML(id).replace("</body>", `${LOOP_JS(id === "loop-a" ? "loop-b" : "loop-a")}</body>`);

async function boot(t, { loop = false } = {}) {
  const ids = ["alpha", "beta", "gamma", "gamma-empty", "own", ...(loop ? ["loop-a", "loop-b"] : [])];
  /* `own` — сторінка ДЕРЕВА, що на СИРОМУ документі (шлях `/it-assets/…`) сама ставить `window.CommentLayer`; на `/commented`
     скрипт мовчить, щоб піднявся справжній коментатор. */
  const OWN = (id) => HTML(id).replace("</head>", `<script>if(location.pathname.startsWith('/it-assets/'))window.CommentLayer={}</script></head>`);
  const { dir, it1 } = taskFixture({ pages: ids, html: (id) => (id === "own" ? OWN(id) : id.startsWith("loop-") ? loopHtml(id) : id === "alpha" && loop ? HTML(id).replace("</main>", '<a id="to-loop" href="../loop-a/index.html">до циклу</a></main>') : HTML(id)) });
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: [
    { id: "alpha", name: "Alpha", published: true },
    { id: "beta", name: "Beta", published: true },
    { id: "gamma", name: "Gamma", published: true, children: [{ id: "gamma-empty", name: "Empty", kind: "state", published: true }] },
    { id: "own", name: "Own", published: true },
    ...(loop ? [{ id: "loop-a", name: "Loop A", published: true }, { id: "loop-b", name: "Loop B", published: true }] : []),
  ] }));
  /* Сира сторінка ПОЗА деревом (немає в `pages.json`) із власним `window.CommentLayer`: прототип може везти свій шар коментарів. */
  mkdirSync(path.join(it1, "extra"), { recursive: true });
  writeFileSync(path.join(it1, "extra", "index.html"),
    `<!DOCTYPE html><html><head><meta charset="utf-8"><script>window.CommentLayer={_inited:true}</script></head><body><h1>extra</h1></body></html>`);
  /* Сира сторінка поза деревом без жодного скрипту: звичайний статичний файл, що лежить в ітерації. */
  mkdirSync(path.join(it1, "plain"), { recursive: true });
  writeFileSync(path.join(it1, "plain", "index.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>plain</h1></body></html>`);
  const { child, url } = await startServer(dir, { portBase: PORT_BASE, supabase: true });   // командний канал → є і C, і G
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const net = await hermeticLiga(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  t.after(() => { assert.deepEqual(net.outside, []); assert.deepEqual(errors, []); });
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#frame");
  const env = { page, frame: async () => (await (await page.$("#frame")).contentFrame()) };
  await at(env, "alpha");
  return env;
}

/** Рамка стоїть на `/commented` сторінки `id` з піднятим коментатором, а рядок панелі — поточний. */
async function at(env, id) {
  await env.page.waitForFunction((want) => {
    const w = document.getElementById("frame").contentWindow;
    try {
      return w.location.pathname === "/commented" && w.location.search.includes(`page=${want}`)
        && w.document.readyState === "complete" && !!w.CommentLayer && !!w.CommentLayer._inited;
    } catch { return false; }
  }, id, { timeout: 20000 });
  assert.equal(await env.page.$eval('[data-act="page"][aria-selected="true"]', (e) => e.dataset.val), id, "рядок панелі — поточна сторінка");
}

/** Режим коментатора справді ПРАЦЮЄ: вмикається, обвідка під курсором, клік відкриває форму. `kind`: C (клавіша) чи G (пігулка «Агент» острівця) — 0.42: обидва вмикають той самий приціл на один коментар. */
async function works(env, kind, why) {
  const { page } = env;
  if (kind === "C") await page.keyboard.press("c"); else await armAim(page);
  const f = await env.frame();
  await f.waitForFunction(() => window.CommentLayer.commentMode === true, null, { timeout: 8000 })
    .catch(() => assert.fail(`${why}: режим ${kind} не вмикається`));
  await f.hover("#p");
  assert.equal(await f.evaluate(() => !!document.querySelector(".cl-hl")), true, `${why}: обвідка під курсором (${kind})`);
  await f.click("#p");
  assert.equal(await f.evaluate(() => !!document.querySelector("[data-comment-layer]")?.shadowRoot?.querySelector("textarea")),
    true, `${why}: клік відкриває форму (${kind})`);
  assert.equal(await f.evaluate(() => window.CommentLayer.commentMode), false, `${why}: приціл витрачено на цей коментар (${kind}, 0.42)`);
  /* Закриваємо форму (Escape у ній) і вимикаємо режим: наступна перевірка стартує з нуля. Форма лишається в DOM, але схована, —
     чекаємо умову, а не фіксовану паузу. */
  await page.keyboard.press("Escape");
  await f.evaluate(() => window.CommentLayer.setCommentMode(false));
  await page.waitForFunction(() => {
    const w = document.getElementById("frame").contentWindow;
    const tas = [...(w.document.querySelector("[data-comment-layer]")?.shadowRoot?.querySelectorAll("textarea") || [])];
    return !w.CommentLayer.commentMode && tas.every((x) => x.getClientRects().length === 0);
  }, null, { timeout: 8000 }).catch(() => assert.fail(`${why}: режим не вимкнувся або форма лишилась (${kind})`));
}
const bothModes = async (env, why) => { await works(env, "C", why); await works(env, "G", why); };

test("(a) посилання в макеті на іншу сторінку: C і G працюють, обвідка є, рядок панелі слідом", async (t) => {
  const env = await boot(t);
  await (await env.frame()).click("#to-beta");
  await at(env, "beta");
  await bothModes(env, "після посилання");
});

test("(b) JS-перехід `location.href = data-cb-href` (клік по вкладеному елементу кнопки): C і G працюють", async (t) => {
  const env = await boot(t);
  await (await env.frame()).click("#js-inner");
  await at(env, "gamma");
  await bothModes(env, "після JS-переходу");
  await (await env.frame()).click("#js-alpha");
  await at(env, "alpha");
  await bothModes(env, "після JS-переходу назад");
});

test("(c) посилання на стан: рядок стану поточний, C і G працюють", async (t) => {
  const env = await boot(t);
  await (await env.frame()).click("#to-state");
  await at(env, "gamma-empty");
  await bothModes(env, "після посилання на стан");
});

/* Корінь регресії: людина, що швидко ходить кліками (вкладки внизу прототипу), — це НЕ цикл редиректів. Сім ходів поспіль
   за ~1 с; після кожного рамка мусить повернутись на коментатора. До виправлення четвертий хід вмикав замок, і далі нічого не працювало. */
test("(d) швидка ходьба кліками (7 ходів за кілька секунд) не вимикає коментатора", async (t) => {
  const env = await boot(t);
  const stamps = [];
  const route = [["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#js-gamma", "gamma"], ["#js-alpha", "alpha"], ["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#to-beta", "beta"]];
  for (const [sel, id] of route) {
    stamps.push(Date.now());
    await (await env.frame()).click(sel);
    await at(env, id);
  }
  /* Перевірка не порожня, лише коли запобіжник МІГ спрацювати: чотири ходи поспіль вклалися в його вікно 3 с. */
  const fast = stamps.some((_, i) => i + 3 < stamps.length && stamps[i + 3] - stamps[i] < 3000);
  assert.ok(fast, `є чотири ходи поспіль у межах 3 с (інакше перевірка порожня): ${stamps.map((x) => x - stamps[0]).join(", ")}`);
  await bothModes(env, "після семи швидких ходів");
});

/* Те саме клавіатурою: Enter на посиланні чи кнопці — теж довірена подія людини (`keydown`), і замок скидається нею. */
test("(e) швидка ходьба клавіатурою (7 ходів, Enter на посиланні чи кнопці) не вимикає коментатора", async (t) => {
  const env = await boot(t);
  const route = [["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#js-gamma", "gamma"], ["#js-alpha", "alpha"], ["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#to-beta", "beta"]];
  for (const [sel, id] of route) {
    await (await env.frame()).focus(sel);
    await env.page.keyboard.press("Enter");
    await at(env, id);
  }
  await bothModes(env, "після семи ходів клавіатурою");
});

/* Справжній цикл вмикає замок; синтетичні події (`isTrusted === false`) його не скидають, людський крок — скидає. */
test("(f) справжній цикл вмикає замок; синтетичні pointerdown/keydown не скидають, довірений клік — скидає", async (t) => {
  const env = await boot(t, { loop: true });
  const { page } = env;
  /* Кільце помилок оболонки — той самий екземпляр модуля, що в `app.js` (`/app/err-ring.js`, без query): замок лишає в ньому
     РІВНО один слід без імен задачі, ітерації й сторінки. */
  const trace = () => page.evaluate(async () => (await import("/app/err-ring.js")).list().filter((e) => e.msg.startsWith("frame-nav")));
  const raw = () => page.evaluate(() => {
    const w = document.getElementById("frame").contentWindow;
    try { return w.location.pathname.startsWith("/it-assets/") && !w.CommentLayer; } catch { return false; }
  });
  /* Негативна перевірка без фіксованої паузи: рамка лишається сирою на КОЖНОМУ опитуванні протягом ~2 с (перше `false` — провал). */
  const staysRaw = async (why) => {
    for (let i = 0; i < 20; i++) {
      assert.equal(await raw(), true, `${why} (опитування ${i})`);
      await page.waitForTimeout(100);
    }
  };
  /* Лічильник дійшов до кінця (остання сторінка циклу не шле далі), документ рамки готовий. */
  const settled = () => page.waitForFunction((n) => {
    const w = document.getElementById("frame").contentWindow;
    try { return +w.sessionStorage.getItem("cbLoop") === n && w.document.readyState === "complete"; } catch { return false; }
  }, LOOP_N, { timeout: 20000 });
  /* Заходимо в цикл ЛІНКОМ з `alpha`: так цикл і виникає в житті; рядок панелі в ньому участі не бере. */
  await page.click('[data-act="page"][data-val="alpha"]');   // рядок панелі: вибір мусить піти за сторінкою й після циклу
  await (await env.frame()).click("#to-loop");
  await settled();   // остання сторінка циклу вже не йде далі
  await staysRaw("цикл: замок тримає рамку на сирому файлі без коментатора");
  assert.deepEqual(await trace(), [{ msg: "frame-nav: redirect-loop guard on", file: "", line: 0 }], "замок лишив один слід у кільці помилок");

  const f = await env.frame();
  await f.evaluate((n) => {   // синтетичні події не від людини: замок скидати не вони
    window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    sessionStorage.setItem("cbLoop", String(n - 2));   // два завантаження: хід, потім кінець
    location.href = "../loop-b/index.html";   // ще один автоматичний хід (скриптом, не людиною)
  }, LOOP_N);
  await settled();   // сирий документ після додаткового автоматичного ходу готовий
  await staysRaw("синтетичні pointerdown/keydown не скидають замок: рамка лишилась на сирому файлі");
  assert.equal((await trace()).length, 1, "замок уже ввімкнений: нові автоматичні ходи не множать слід");

  await (await env.frame()).click("#to-beta");   // довірений клік людини: замок скинуто, хід іде через оболонку
  await at(env, "beta");
  await bothModes(env, "після людського кроку з замка");
});

/* Вибір панелі іде за відкритою сторінкою: рядок A клікнули, а B відкрили НЕ з панелі (посилання в макеті, Назад). Тоді `aria-selected`
   і тінт «кілька» мусять стосуватись B, а ⌘G — загортати B, а не A. */
const rowsState = (page) => page.$$eval('[data-act="page"]', (els) => els.map((e) => ({
  id: e.dataset.val, sel: e.getAttribute("aria-selected") === "true", multi: e.classList.contains("row--multi"), d: e.className.match(/row--d(\d+)/)?.[1] })));
async function onlyOpen(page, id, why) {
  await page.waitForFunction((want) => [...document.querySelectorAll('[data-act="page"][aria-selected="true"]')].map((e) => e.dataset.val).join() === want, id, { timeout: 8000 })
    .catch(() => {});
  const rows = await rowsState(page);
  assert.deepEqual(rows.filter((r) => r.sel).map((r) => r.id), [id], `${why}: aria-selected лише на відкритій сторінці`);
  assert.deepEqual(rows.filter((r) => r.multi).map((r) => r.id), [], `${why}: тінту «кілька» немає`);
}
/* ⌘G з оболонки (не з рамки: там клавіші йдуть у власний обробник). Тека мусить містити відкриту сторінку й не містити старого рядка. */
async function groupWraps(page, id, other, why) {
  await page.evaluate(() => { document.getElementById("frame").blur(); document.body.focus(); });
  await page.keyboard.press("ControlOrMeta+g");
  await page.waitForSelector('[data-act="page"][data-kind="folder"]', { timeout: 8000 });
  const rows = await rowsState(page);
  const at1 = (x) => rows.find((r) => r.id === x);
  assert.equal(at1(id).d, "1", `${why}: відкрита сторінка опинилась у теці`);
  assert.equal(at1(other).d, "0", `${why}: старий вибраний рядок лишився поза текою`);
}

test("(g) посилання з макета: вибір панелі йде за відкритою сторінкою (aria-selected, тінт, ⌘G)", async (t) => {
  const env = await boot(t);
  await env.page.click('[data-act="page"][data-val="alpha"]');
  await (await env.frame()).click("#to-beta");
  await at(env, "beta");
  await onlyOpen(env.page, "beta", "після посилання");
  await groupWraps(env.page, "beta", "alpha", "після посилання");
});

test("(h) Назад оболонки (goTo): вибір панелі йде за відкритою сторінкою (aria-selected, тінт, ⌘G)", async (t) => {
  const env = await boot(t);
  await env.page.click('[data-act="page"][data-val="beta"]');
  await at(env, "beta");
  await env.page.click('[data-act="page"][data-val="alpha"]');
  await at(env, "alpha");
  await env.page.click('[data-act="navback"]');   // власний стек оболонки (`createNav`), не історія браузера
  await at(env, "beta");
  await onlyOpen(env.page, "beta", "після Назад");
  await groupWraps(env.page, "beta", "alpha", "після Назад");
});

/* Шляхи З ПАНЕЛІ не мусять втрачати вибір: ⌘-клік, ⇧-клік, стрілки (міняють `panelSel`, не `pickedPage`). */
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const row = (id) => `[data-act="page"][data-val="${id}"]`;
const state = async (page) => Object.fromEntries((await rowsState(page)).map((r) => [r.id, r]));

/* Рядки панелі читаємо умовою з очікуванням (перемальовка після кліку асинхронна), а підсумок — одним assert для зрозумілого повідомлення. */
const waitRows = (page, want, why) => page.waitForFunction((w) => {
  const rows = Object.fromEntries([...document.querySelectorAll('[data-act="page"]')].map((e) => [e.dataset.val,
    { sel: e.getAttribute("aria-selected") === "true", multi: e.classList.contains("row--multi") }]));
  return Object.entries(w).every(([id, f]) => rows[id] && Object.entries(f).every(([k, v]) => rows[id][k] === v));
}, want, { timeout: 8000 }).catch(() => {});

test("(i) ⌘-клік додає рядки до вибору, ⇧-клік тягне діапазон, стрілка зсуває вибір; відкрита сторінка не міняється", async (t) => {
  const env = await boot(t);
  const { page } = env;   // відкрита alpha
  await page.waitForFunction(() => document.querySelector('[data-act="page"][data-val="own"]') && document.querySelector('[data-act="page"][data-val="alpha"][aria-selected="true"]'), null, { timeout: 8000 });
  await page.click(row("beta"), { modifiers: [MOD] });
  await page.click(row("gamma"), { modifiers: [MOD] });
  await waitRows(page, { beta: { sel: true, multi: true }, gamma: { sel: true, multi: true } });
  let st = await state(page);
  assert.deepEqual(["beta", "gamma"].map((id) => [st[id].sel, st[id].multi]), [[true, true], [true, true]], "⌘-вибір: обидва вибрані й з тінтом");
  await page.click(row("alpha"));   // звичайний клік: одиночний вибір + опора
  await page.click(row("gamma"), { modifiers: ["Shift"] });
  await waitRows(page, { alpha: { sel: true }, beta: { sel: true }, gamma: { sel: true } });
  st = await state(page);
  assert.deepEqual(["alpha", "beta", "gamma"].map((id) => st[id].sel), [true, true, true], "⇧-діапазон лишився вибраним");
  await page.focus(row("alpha"));
  await page.keyboard.press("ArrowDown");
  await waitRows(page, { alpha: { sel: false }, beta: { sel: true } });
  st = await state(page);
  assert.deepEqual(Object.values(st).filter((r) => r.sel).map((r) => r.id), ["beta"], "стрілка: вибір лише на новому рядку");
  assert.equal(await page.evaluate(() => new URL(document.getElementById("frame").contentWindow.location.href).searchParams.get("page")), "alpha", "стрілка сторінку не відкриває");
});

test("(j) посилання рамки на ТУ САМУ сторінку не скидає ⌘-вибір (охорона `id === pickedPage`)", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await page.click(row("beta"));
  await at(env, "beta");
  await page.click(row("alpha"), { modifiers: [MOD] });
  await page.click(row("gamma"), { modifiers: [MOD] });
  await (await env.frame()).evaluate(() => { window.__old = true; });
  await (await env.frame()).click("#to-beta");   // маршрут посилання з id === pickedPage
  await page.waitForFunction(() => {   // рамка перезавантажилась (мітки старого документа нема) і коментатор піднятий
    const w = document.getElementById("frame").contentWindow;
    try { return !w.__old && w.location.search.includes("page=beta") && w.document.readyState === "complete" && !!w.CommentLayer?._inited; } catch { return false; }
  }, null, { timeout: 20000 });
  const st = await state(page);
  assert.deepEqual(["alpha", "gamma"].map((id) => [st[id].sel, st[id].multi]), [[true, true], [true, true]], "⌘-вибір пережив посилання на ту саму сторінку");
});

/* «В Figma» після `history.pushState` у макеті. Відносний `pushState` резолвиться проти `<base>`, який `_commented` вставляє
   в макет, тож адреса рамки йде з `/commented`, а документ (і коментатор) лишається тим самим. Раніше `mockupWindow()` дивився
   на `pathname === '/commented'`, повертав `null`, і кнопка мовчки нічого не робила. Маркер тепер — `w.CommentLayer` + `<base>`
   під `/it-assets/<ітерація>/`. Скрипт захоплення підміняємо (мережі нема): `figma.captureForDesign` висить, тож «Копіюю…» видно.
   «Почалось» читаємо СИНХРОННО після кліку: тост «Копіюю макет…» (ставить `copyToFigma`) і тег скрипта захоплення в документі рамки. */
const FIGMA_STUB = "window.figma={captureForDesign:function(){return new Promise(function(){})}}";
const FIGMA_BTN = '#bar [data-act="figma"]';
async function stubCapture(page) {
  await page.route(CAPTURE_SRC, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: FIGMA_STUB }));
}
const figmaStarted = (page) => page.evaluate(async () => {
  const { t } = await import("/app/i18n.js");
  const w = document.getElementById("frame").contentWindow;
  return { toast: document.getElementById("cv-toast")?.textContent === t("toastFigmaStart"), tag: !!w.document.querySelector("script[data-dc-figma]") };
});

test("(k) «В Figma» після pushState у макеті: захоплення стартує (адреса рамки поза /commented, документ той самий)", async (t) => {
  const env = await boot(t);
  await stubCapture(env.page);
  const f = await env.frame();
  await f.evaluate(() => { history.pushState(null, "", "?tab=2"); });
  assert.match(await f.evaluate(() => location.pathname), /^\/it-assets\/it1\/alpha\//, "адреса рамки пішла з /commented (інакше перевірка порожня)");
  assert.equal(await f.evaluate(() => !!window.CommentLayer), true, "документ той самий: коментатор живий");
  await env.page.click(FIGMA_BTN);
  assert.deepEqual(await figmaStarted(env.page), { toast: true, tag: true }, "після pushState «В Figma» стартує");
});

/* «В Figma» на сирій сторінці поза деревом (рішення власника 04.12): живого макета нема, тож кнопка вимкнена з причиною в
   підказці (`whyFigmaRaw`), а не мовчить на клік. Рядок дерева повертає рамку на `/commented`: кнопка знову жива й стартує.
   Стан кнопки читаємо з атрибутів смуги — те, що бачить дизайнер; рядки — точні рядки i18n. */
const figmaBtnState = (page) => page.evaluate(async () => {
  const { t } = await import("/app/i18n.js");
  const b = document.querySelector('#bar [data-act="figma"]');
  return { disabled: !!b?.disabled, title: b?.getAttribute("title"), raw: t("whyFigmaRaw"), live: t("toFigmaTitle") };
});
/* Спершу рядок `gamma`: «Назад» уже ввімкнений, тож клік по `beta` не міняє прапорців стеку й `nav.onChange` смугу НЕ
   перемальовує (так буває щоразу, коли дизайнер уже походив). Інакше тихе скидання `frameRaw` в `applyMode` ховалося б за цим
   збігом. Стан кнопки читаємо в ту мить, коли рамка дійшла до `beta`, а не «колись потім». */
async function rawThenTree(env, file, go) {
  const { page } = env;
  await page.click('[data-act="page"][data-val="gamma"]');
  await at(env, "gamma");
  await go(await env.frame());
  await page.waitForFunction(({ file: fl }) => {
    const w = document.getElementById("frame").contentWindow;
    try { return w.location.pathname === `/it-assets/it1/${fl}/index.html` && w.document.readyState === "complete"; } catch { return false; }
  }, { file }, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('#bar [data-act="figma"]')?.disabled === true, null, { timeout: 8000 })
    .catch(() => assert.fail(`${file}: «В Figma» не вимкнулась на сирій сторінці`));
  const raw = await figmaBtnState(page);
  assert.equal(raw.title, raw.raw, `${file}: причина в підказці — whyFigmaRaw`);
  await page.click('[data-act="page"][data-val="beta"]');
  const landed = await page.waitForFunction(() => {
    const w = document.getElementById("frame").contentWindow;
    try { if (w.location.pathname !== "/commented" || !w.location.search.includes("page=beta")) return false; } catch { return false; }
    return { disabled: document.querySelector('#bar [data-act="figma"]')?.disabled };
  }, null, { timeout: 20000 });
  assert.deepEqual(await landed.jsonValue(), { disabled: false }, `${file}: рамка вже на сторінці дерева, а «В Figma» досі вимкнена`);
  await at(env, "beta");
  const live = await figmaBtnState(page);
  assert.equal(live.title, live.live, `${file}: на живій сторінці підказка — назва дії`);
  await page.click(FIGMA_BTN);
  assert.deepEqual(await figmaStarted(page), { toast: true, tag: true }, `${file}: після повернення в дерево «В Figma» стартує`);
}

test("(l) «В Figma» на сирій сторінці поза деревом із власним CommentLayer: вимкнена з причиною; рядок дерева вертає живу", async (t) => {
  const env = await boot(t);
  await stubCapture(env.page);
  await rawThenTree(env, "extra", (f) => f.click("#to-extra"));
});

test("(l2) «В Figma» на сирому файлі поза деревом без скрипту: так само вимкнена з причиною; рядок дерева вертає живу", async (t) => {
  const env = await boot(t);
  await stubCapture(env.page);
  await rawThenTree(env, "plain", (f) => f.evaluate(() => { location.href = "../plain/index.html"; }));
});

/* T5: «коментована сторінка Deai» в обробнику `load` — це `CommentLayer` + `<base>` від `_commented`, а не сам `CommentLayer`:
   прототип може везти власний шар коментарів. */
test("(m) сторінка ДЕРЕВА з власним CommentLayer на сирому файлі: посилання з макета все одно веде назад на /commented", async (t) => {
  const env = await boot(t);
  await (await env.frame()).click("#to-own");
  await at(env, "own");
  await bothModes(env, "після посилання на сторінку з власним CommentLayer");
});

test("(n) сира сторінка поза деревом із власним CommentLayer скидає картки попередньої: панель «Коментарі» показує «коментатор завантажується» (знімка нема)", async (t) => {
  const env = await boot(t);
  const { page } = env;
  await toggleTeamComments(page);   // 0.42: кнопка лише відкриває панель «Коментарі»; приціл — пігулка «Агент»
  await armAim(page);
  /* Командний канал фікстури (`supabase: true`): коментар, залишений у рамці з адресатом «Коментарі», лягає карткою в панель «Коментарі». */
  const f0 = await env.frame();
  await f0.waitForFunction(() => window.CommentLayer.commentMode === true, null, { timeout: 8000 });
  await f0.click("#p");
  await f0.waitForFunction(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea"));
  await f0.evaluate(() => {
    const sh = document.querySelector("[data-comment-layer]").shadowRoot, ta = sh.querySelector(".compose textarea");
    sh.querySelector(".compose .caud-b[data-pick=\"project\"]").click();   // типово — «Агент» (його піни в панелі «Агент»), тут потрібен командний
    ta.value = "Пін для перевірки"; ta.dispatchEvent(new Event("input", { bubbles: true }));
    sh.querySelector(".compose .save").click();
  });
  await page.waitForSelector("#cmt-panel .cmt-row", { timeout: 15000 });   // картка коментаря alpha видна
  /* Переходимо як скрипт прототипу (клік по посиланню без прицілу й так іде в прототип, але так однаково з іншими перевірками). */
  await f0.evaluate(() => { location.href = "../extra/index.html"; });
  await page.waitForFunction(() => {
    const w = document.getElementById("frame").contentWindow;
    try { return w.location.pathname === "/it-assets/it1/extra/index.html" && w.document.readyState === "complete"; } catch { return false; }
  }, null, { timeout: 20000 });
  /* Той самий стан, що на будь-якій сирій сторінці: знімка нема (`frameCmtReady` скинуто), `down` порожній — `paintComments`
     малює `.insp-hint` із `cmtLoading`. Текст — точний рядок i18n, а не лише наявність вузла. */
  await page.waitForFunction(async () => {
    const { t } = await import("/app/i18n.js");
    return document.querySelector("#cmt-panel .insp-hint")?.textContent === t("cmtLoading");
  }, null, { timeout: 8000 })
    .catch(() => assert.fail("панель лишила картки попередньої сторінки (підказки «cmtLoading» нема)"));
  assert.equal(await page.locator("#cmt-panel .cmt-row").count(), 0, "карток піна на сирій сторінці немає");
});

/* T6: сцена (`#stage`) прокрутна на висоту злітної смуги, а `scrollIntoView` у макеті прокручує й її. Інша сторінка мусить
   відкриватись згори; та сама сторінка (перерендер з тією ж адресою) прокрутку не чіпає. */
test("(o) прокрутка сцени скидається на іншій сторінці й лишається на тій самій", async (t) => {
  const env = await boot(t);
  const { page } = env;
  const scrollStage = async () => {
    await (await env.frame()).evaluate(() => document.getElementById("low").scrollIntoView());
    await page.waitForFunction(() => document.getElementById("stage").scrollTop > 0, null, { timeout: 5000 })
      .catch(() => assert.fail("передумова: scrollIntoView у рамці не прокрутив #stage"));
  };
  const top = () => page.$eval("#stage", (e) => e.scrollTop);
  await scrollStage();
  assert.ok((await top()) > 0, "передумова: сцена прокручена");
  await page.click('[data-act="page"][data-val="beta"]');
  await at(env, "beta");
  assert.equal(await top(), 0, "інша сторінка відкрилась згори");
  await scrollStage();
  const before = await top();
  /* Той самий рядок: `render()` присвоює ту саму адресу, документ рамки перезавантажується. Мітка у вікні рамки зникає лише
     з новим документом, — без цього `at` пройшов би ще до перерендеру, і перевірка нічого б не доводила. */
  await (await env.frame()).evaluate(() => { window.__t6 = 1; });
  await page.click('[data-act="page"][data-val="beta"]');
  await page.waitForFunction(() => { try { return !document.getElementById("frame").contentWindow.__t6; } catch { return false; } }, null, { timeout: 10000 })
    .catch(() => assert.fail("той самий рядок не перезавантажив рамку"));
  await at(env, "beta");
  assert.equal(await top(), before, "та сама сторінка — прокрутка збережена");
});
