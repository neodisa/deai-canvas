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

async function boot(t) {
  const { dir, it1 } = taskFixture({ pages: ["alpha", "beta", "gamma", "gamma-empty"], html: HTML });
  writeFileSync(path.join(it1, "pages.json"), JSON.stringify({ pages: [
    { id: "alpha", name: "Alpha", published: true },
    { id: "beta", name: "Beta", published: true },
    { id: "gamma", name: "Gamma", published: true, children: [{ id: "gamma-empty", name: "Empty", kind: "state", published: true }] },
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
  await f.evaluate(() => window.CommentLayer.setCommentMode(false));   // вимкнули режим: наступна перевірка стартує з нуля
  await page.waitForFunction(() => !document.getElementById("frame").contentWindow.CommentLayer.commentMode);
  await page.waitForTimeout(150);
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
  const started = Date.now();
  const route = [["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#js-gamma", "gamma"], ["#js-alpha", "alpha"], ["#to-beta", "beta"], ["#to-alpha", "alpha"], ["#to-beta", "beta"]];
  for (const [sel, id] of route) {
    await (await env.frame()).click(sel);
    await at(env, id);
  }
  assert.ok(Date.now() - started < 3000 * 2, "ходи швидкі (інакше перевірка порожня)");
  await bothModes(env, "після семи швидких ходів");
});
