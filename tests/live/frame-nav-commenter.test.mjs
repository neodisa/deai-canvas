/**
 * Навігація ВСЕРЕДИНІ макета не вбиває коментатора (регресія 30.11.2026).
 *
 * Дизайнер ходить по прототипу кліками (посилання `<a href="../x/index.html">` і JS `location.href = data-cb-href`),
 * а не рядками панелі. Кожен такий хід веде рамку на сирий файл без коментатора, і оболонка мусить повернути її на
 * `/commented` (`frame-nav.js`, обробник `load` у `app.js`). Запобіжник від циклу редиректів рахував ЛЮДСЬКІ кліки за
 * автоматичні: четвертий хід за 3 с вмикав замок, що тримався до кліку по рядку панелі, — рамка лишалась на сирому файлі,
 * коментування, режим «Запитати агента» (G) і підсвітка під курсором мовчали.
 *
 * Фікстура синтетична: `alpha` (посилання, JS-перехід, посилання на стан), `beta`, `gamma` зі станом `gamma-empty`.
 * Перевірка «працює» — те, що бачить дизайнер: режим вмикається, елемент під курсором має обвідку `cl-hl`, клік відкриває форму.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { hermeticLiga } from "./_liga-supabase.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 28200;
const NAV = `<script>window.addEventListener('click',function(e){var n=e.target.closest&&e.target.closest('[data-cb-href]');`
  + `if(n){e.preventDefault();location.href=n.getAttribute('data-cb-href')}})</script>`;
const HTML = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:30px"><main>
<h1>${id}</h1><p id="p" style="padding:8px">текст ${id}</p>
<a id="to-beta" href="../beta/index.html">до beta</a>
<a id="to-alpha" href="../alpha/index.html">до alpha</a>
<a id="to-state" href="../gamma-empty/index.html">до стану</a>
<button id="js-gamma" data-cb-href="../gamma/index.html"><span id="js-inner">js до gamma</span></button>
<button id="js-alpha" data-cb-href="../alpha/index.html">js до alpha</button>
</main>${NAV}</body></html>`;

/* Справжній цикл: `loop-a` і `loop-b` на кожному завантаженні шлють `location.href` на сусіда, поки лічильник у `sessionStorage`
   нижчий за LOOP_N, — цикл сам добігає кінця. Сторінка скрипту-переходу не користується подіями людини. */
const LOOP_N = 12;
const LOOP_JS = (other) => `<script>window.addEventListener('load',function(){var n=+(sessionStorage.getItem('cbLoop')||0)+1;sessionStorage.setItem('cbLoop',n);`
  + `if(n<${LOOP_N}){setTimeout(function(){location.href='../${other}/index.html'},30)}})</script>`;   // сторінка, що дійшла до N, далі НЕ йде
const loopHtml = (id) => HTML(id).replace("</body>", `${LOOP_JS(id === "loop-a" ? "loop-b" : "loop-a")}</body>`);

async function boot(t, { loop = false } = {}) {
  const ids = ["alpha", "beta", "gamma", "gamma-empty", ...(loop ? ["loop-a", "loop-b"] : [])];
  const { dir, it1 } = taskFixture({ pages: ids, html: (id) => (id.startsWith("loop-") ? loopHtml(id) : id === "alpha" && loop ? HTML(id).replace("</main>", '<a id="to-loop" href="../loop-a/index.html">до циклу</a></main>') : HTML(id)) });
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: [
    { id: "alpha", name: "Alpha", published: true },
    { id: "beta", name: "Beta", published: true },
    { id: "gamma", name: "Gamma", published: true, children: [{ id: "gamma-empty", name: "Empty", kind: "state", published: true }] },
    ...(loop ? [{ id: "loop-a", name: "Loop A", published: true }, { id: "loop-b", name: "Loop B", published: true }] : []),
  ] }));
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

/** Режим коментатора справді ПРАЦЮЄ: вмикається, обвідка під курсором, клік відкриває форму. `kind`: C (панель «Коментарі») чи G. */
async function works(env, kind, why) {
  const { page } = env;
  const btn = kind === "C" ? '#hud [data-act="comments"]' : '#hud [data-act="askagent"]';
  await page.click(btn);
  const f = await env.frame();
  await f.waitForFunction(() => window.CommentLayer.commentMode === true, null, { timeout: 8000 })
    .catch(() => assert.fail(`${why}: режим ${kind} не вмикається`));
  await f.hover("#p");
  assert.equal(await f.evaluate(() => !!document.querySelector(".cl-hl")), true, `${why}: обвідка під курсором (${kind})`);
  await f.click("#p");
  assert.equal(await f.evaluate(() => !!document.querySelector("[data-comment-layer]")?.shadowRoot?.querySelector("textarea")),
    true, `${why}: клік відкриває форму (${kind})`);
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
  /* Заходимо в цикл ЛІНКОМ з `alpha`, а не рядком панелі: клік по рядку лишає його в `panelSel`, і `aria-selected` далі показує
     цей рядок, а не відкриту сторінку (поведінка поза межами замка), — `at(…, "beta")` наприкінці мусить бачити сторінку. */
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
