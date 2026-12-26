/**
 * «Що змінилось» (C2) у справжньому браузері проти ПІДРОБНОГО `claude`: те, чого без браузера не перевірити, — рендер ділянки, порівняння картинок,
 * прихований кадр і вигляд картки. Подію `picture` несе справжній `EventSource`. Файл макета править САМ тест, поки хід чекає дозволу: підробка файлів не пише.
 *   1 пін → відправка → правка файла → кінець ходу: картка з двома різними картинками, «Стало» першим, «Було» перемикається, найдовша задача головного потоку
 *   2 без піна й без правки файла: картки нема
 *   3 бібліотека знімка береться з Deai: жодного запиту назовні
 * Браузер — як у дизайнера: сховища чужих рамок РОЗДІЛЕНІ й невидимі вкладки пригальмовані (Playwright за замовчуванням вимикає і те, і те).
 * Оболонка відкрита на `localhost`, прихований кадр вантажиться з `127.0.0.1` того самого сервера.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { addToChat, COUNTER, P, addPin, boot as bootKit, field, openInside, persisted, send } from "./_agent-kit.mjs";
import { waitBarReady } from "./_spaces-kit.mjs";

const CARD_PORT_BASE = 17100;
const LATE_PORT_BASE = 17200;
const BUSY_PORT_BASE = 17300;
const ABOVE_PORT_BASE = 17400;
const STORE_PORT_BASE = 17500;
const STATE_PORT_BASE = 17600;
const SPIN_PORT_BASE = 17700;
const SHUFFLE_PORT_BASE = 17800;
const DATE_PORT_BASE = 17900;
const CHART_PORT_BASE = 18100;
const CLOCK_PORT_BASE = 18200;
const SPIN_REAL_PORT_BASE = 18300;
const SHUFFLE_REAL_PORT_BASE = 18400;
const DATE_REAL_PORT_BASE = 18500;
const FOCUS_PORT_BASE = 18600;
const NONE_PORT_BASE = 18700;
const NAVIGATE_PORT_BASE = 18800;
const FOREIGN_PORT_BASE = 18900;
const IP_PORT_BASE = 21100;
const TINT_PORT_BASE = 21200;
const OPEN_PORT_BASE = 21300;
const TYPE_PORT_BASE = 21400;
const MODAL_PORT_BASE = 21500;
const SHORT_PORT_BASE = 21600;
const DENSE_PORT_BASE = 21700;
const THEFT_PORT_BASE = 21800;
const OWN_PORT_BASE = 21900;
const EMBED_PORT_BASE = 22100;
const LOADFOCUS_PORT_BASE = 22200;
const WINDOWS_PORT_BASE = 22300;
const DATA_PORT_BASE = 22400;
const BADGE_PORT_BASE = 22500;
const MODULE_PORT_BASE = 22600;

/* Прапори Playwright, що роблять браузер НЕ таким, як у людини: розділення сховищ і гальмування фону вимкнені. Рядок мусить збігтися дослівно —
   інакше прапор лишиться, і тест 7 (дані дизайнера на `127.0.0.1` мусять пережити знімок) це покаже. */
const OFF = ["AvoidUnnecessaryBeforeUnloadCheckSync", "BoundaryEventDispatchTracksNodeRemoval", "DestroyProfileOnBrowserClose", "DialMediaRouteProvider",
  "GlobalMediaControls", "HttpsUpgrades", "LensOverlay", "MediaRouter", "PaintHolding", "ThirdPartyStoragePartitioning", "BlockOriginHeaderModificationOnRedirect",
  "Translate", "AutoDeElevate", "OptimizationHints", "msForceBrowserSignIn", "msEdgeUpdateLaunchServicesPreferredVersion"];
const LAUNCH = { channel: "chromium", ignoreDefaultArgs: ["--disable-features=" + OFF.join(","), "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-popup-blocking", "--disable-ipc-flooding-protection"] };

let browser;
test.before(async () => { browser = await chromium.launch(LAUNCH); });
test.after(async () => { await browser?.close(); });
/** Як `boot` набору, але оболонка — на `localhost`: картинка ходу є лише там. */
const boot = (...a) => bootOn(browser, ...a);
async function bootOn(on, ...a) {
  const kit = await bootKit(on, ...a);
  kit.ip = kit.server.url;
  /* Набір сіє місце панелі в КОЖНУ рамку, і кімната побачила б чуже сховище; у браузері людини цього нема. */
  await kit.context.addInitScript(() => { if (["/app/shot-room.html", "/app/shot-hold.html"].includes(location.pathname)) localStorage.removeItem("dc-agent-place"); });
  await kit.page.goto(`${kit.server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(kit.page, 15000);
  return kit;
}

async function finishTurn(page) {
  const until = Date.now() + 20000;
  while (Date.now() < until && !(await page.locator(`${P} .agc-turn:not(.agc-turn--err)`).count())) {
    const allow = page.locator(`${P} .agc-card [data-agm-act="perm"]`).first();
    if (await allow.count()) await allow.click().catch(() => {});
    await page.waitForTimeout(700);
  }
}
const inFrame = (page) => page.frameLocator("#frame");

test("1: картка «Що змінилось» — дві різні картинки однієї ділянки, перемикач, без довгих задач", async (t) => {
  const { page, dirs } = await boot(t, CARD_PORT_BASE, "perm_two_writes");
  const outside = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && !["localhost", "127.0.0.1"].includes(u.hostname)) outside.push(u.hostname); });
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration))).observe({ entryTypes: ["longtask"] }); });
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);                              // «було» знято, перевірене й збережене, сховище іншого імені стерте
  writeFileSync(path.join(dirs.t1, "iterations", "it1", "holovna", "index.html"),
    '<!doctype html><html><body><h1 style="color:#c00;font-size:56px">holovna, changed</h1></body></html>');
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 30000 });
  assert.equal(await card.getAttribute("data-v"), "after");
  /* Назву видно: її колір — колір тексту ДС, а не успадкований від панелі (темний на темній картці). */
  assert.deepEqual(await card.locator(".agc-shot__h>span").first().evaluate((el) => {
    const ink = document.createElement("i");
    ink.style.color = "var(--ds-fg-1)";
    el.parentElement.append(ink);
    const out = getComputedStyle(el).color === getComputedStyle(ink).color;
    ink.remove();
    return out;
  }), true);
  const shots = await card.locator("img").evaluateAll((imgs) => Promise.all(imgs.map(async (i) => ({ w: (await i.decode(), i.naturalWidth), src: i.getAttribute("src") }))));
  assert.equal(shots.length, 2);
  assert.ok(shots.every((s) => s.w > 0));
  await card.locator('[data-value="before"]').click();
  assert.equal(await card.getAttribute("data-v"), "before");
  assert.equal(await card.locator('img[data-side="after"]').isVisible(), false);
  await card.locator(".agc-shot__pic").click();                  // перегляд — той самий, що в картинки піна
  await inFrame(page).locator(".cllb img").waitFor();
  await inFrame(page).locator(".cllb").click();
  console.log("longest main-thread tasks, ms:", await page.evaluate(() => window.__long.sort((a, b) => b - a).slice(0, 5)));
  assert.deepEqual(outside, [], "бібліотека знімка — з Deai");
  assert.deepEqual(page.__errors, []);
});

test("2: хід, що не змінив макет, картки не дає", async (t) => {
  const { page } = await boot(t, NONE_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("just answer");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  await page.waitForTimeout(8000);
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

const HEAD = '<!doctype html><html><body style="margin:0">';
const file = (dirs) => path.join(dirs.t1, "iterations", "it1", "holovna", "index.html");

/** Пін на сторінці з `body`, відправка; повертає, коли «було» вже збережене, а хід стоїть на дозволі. */
async function started(t, base, body, on = browser) {
  const kit = await bootOn(on, t, base, "perm_two_writes");
  writeFileSync(file(kit.dirs), HEAD + body);
  await kit.page.reload();
  await inFrame(kit.page).locator("h1").waitFor();
  await openInside(kit.page);
  await addPin(kit.page, "bigger title", 30, 40);
  await persisted(kit.page, "bigger title");
  await addToChat(kit.page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(kit.page).click();
  await kit.page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await kit.page.waitForTimeout(13000);
  return kit;
}
const sizes = (card) => card.locator("img").evaluateAll((imgs) => Promise.all(imgs.map(async (i) => (await i.decode(), [i.naturalWidth, i.naturalHeight]))));
/** Скільки пікселів кожної картинки картки проходять `test` (вираз від `r`, `g`, `b`). */
const painted = (card, test) => card.locator("img").evaluateAll((imgs, expr) => Promise.all(imgs.map(async (i) => {
  await i.decode();
  const c = document.createElement("canvas");
  c.width = i.naturalWidth; c.height = i.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, hit = new Function("r", "g", "b", `return ${expr}`);
  let n = 0;
  for (let k = 0; k < d.length; k += 4) if (hit(d[k], d[k + 1], d[k + 2])) n += 1;
  return n;
})), test);

test("4: сторінка, що дописує дані пізно, дає картинку з даними — по одній на кожен бік", async (t) => {
  const late = (title) => `<h1>${title}</h1><ul id="u"></ul><script>setTimeout(()=>{u.innerHTML="<li style='height:40px;background:#000'>data</li>"},3000)</script>`;
  const { page, dirs } = await started(t, LATE_PORT_BASE, late("late"));
  const posts = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
  writeFileSync(file(dirs), HEAD + late("late, changed"));
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  assert.deepEqual(posts, ["after"]);
  const black = await painted(page.locator(`${P} .agc-shot`), "r < 40 && g < 40 && b < 40");
  assert.ok(black.every((n) => n > 5000), `смуга даних є на обох картинках: ${black}`);
});

test("5: дизайнер прокручує й міняє видиму сторінку під час ходу — картинки про це не знають", async (t) => {
  const body = '<h1>title</h1><p style="height:600px">text</p><div style="height:1400px"></div>';
  const { page, dirs } = await started(t, BUSY_PORT_BASE, body);
  await inFrame(page).locator("body").evaluate((b) => { window.scrollTo(0, 900); b.style.background = "#00f"; });
  const scrolls = () => page.evaluate(() => [window.scrollX, window.scrollY, document.body.scrollTop, document.documentElement.scrollTop, document.querySelector("#frame").contentWindow.scrollY]);
  const still = await scrolls();
  writeFileSync(file(dirs), HEAD + body.replace("<h1>title", "<h1 style='color:#c00'>title"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  const blue = await card.locator('img[data-side="after"]').evaluate(async (i) => {
    await i.decode();
    const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(i, 0, 0);
    const [r, g, b] = x.getImageData(2, 2, 1, 1).data;
    return b > 200 && r < 60 && g < 60;
  });
  assert.equal(blue, false, "тло, змінене у видимій рамці, в картинку не потрапило");
  assert.deepEqual((await scrolls()).slice(0, 4), still.slice(0, 4), "`scrollIntoView` прихованого кадру не прокрутив оболонку");
});

test("6: блок, вставлений вище піна, не зсуває картинку", async (t) => {
  const body = '<h1>title</h1><p style="height:600px">text</p>';
  const { page, dirs } = await started(t, ABOVE_PORT_BASE, body);
  writeFileSync(file(dirs), HEAD + '<div style="height:500px;background:#ccc">news</div>' + body.replace("<h1>title", "<h1 style='color:#c00'>title"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  const [before, after] = await sizes(card);
  assert.deepEqual(before, after);
  const red = await painted(card, "r > 150 && g < 60 && b < 60");
  assert.deepEqual(red.map((n) => n > 50), [false, true], `ділянка поїхала за піном: на «стало» — той самий заголовок, уже червоний (${red})`);
});

/* Сторінка пише всюди, куди дотягнеться, і підписує кожен запис тим, хто вона: прихований кадр (`127.0.0.1`) чи видима рамка (`localhost`). */
const WRITER = `<script>
  const who = location.hostname === "127.0.0.1" ? "hidden" : "visible";
  window.__got = [];
  addEventListener("storage", (e) => __got.push(e.key + ":" + e.newValue));
  new BroadcastChannel("v").onmessage = (e) => __got.push("bc:" + e.data);
  localStorage.setItem("by-" + who, "1");
  sessionStorage.setItem("by-" + who, "1");
  document.cookie = "who=" + who + "; path=/; max-age=3600";
  if (who === "hidden") document.cookie = "keep=; path=/; max-age=0";
  new BroadcastChannel("v").postMessage(who);
  indexedDB.open("app-" + who);
  const inner = document.createElement("iframe");
  inner.style.display = "none";                        // видиму рамку в ділянці знімок не малює: картки б не було
  inner.srcdoc = "<script>localStorage.setItem('nested-' + parent.who, '1'); parent.localStorage.setItem('parent-' + parent.who, '1')<\\/script>";
  window.who = who;
  document.body.append(inner);
  navigator.serviceWorker.register("sw.js").catch(() => {});
  if (who === "hidden") history.pushState({}, "", location.href);      // лише прихована: її запис і мусить не зʼявитись
</script>`;
const everything = () => new Promise(async (ok) => {
  ok({ keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)], dbs: (await indexedDB.databases()).map((d) => d.name), cookie: document.cookie,
    workers: (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope) });
});

test("7: прихована сторінка пише, вкладає рамку, реєструє воркер, додає історію — оболонка, видима рамка й дані дизайнера цього не бачать", async (t) => {
  const body = (title) => `<h1>${title}</h1>${WRITER}`;
  const { page, context, dirs, ip } = await boot(t, STORE_PORT_BASE, "perm_two_writes");
  writeFileSync(path.join(path.dirname(file(dirs)), "sw.js"), "self.addEventListener('install', () => self.skipWaiting());");
  /* Дані дизайнера на `127.0.0.1` (канвас відкривали й так): знімок стирає лише РОЗДІЛ сховища під оболонкою. */
  const own = await context.newPage();
  await own.goto(`${ip}/app/shot-room.html`);
  await own.evaluate(() => new Promise((ok) => { localStorage.setItem("mine", "1"); indexedDB.open("mine-db").onsuccess = ok; }));
  writeFileSync(file(dirs), HEAD + body("count"));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await page.evaluate(() => {
    window.__heard = [];
    addEventListener("storage", (e) => window.__heard.push(e.key + ":" + e.newValue));
    new BroadcastChannel("v").onmessage = (e) => window.__heard.push("bc:" + e.data);
    document.cookie = "keep=1; path=/";
  });
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  const entries = await page.evaluate(() => history.length);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + body("count, changed"));
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });              // картка є — обидва приховані кадри відпрацювали
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 40000 });
  const shell = await page.evaluate(everything);
  const visible = await inFrame(page).locator("body").evaluate(everything);
  for (const [where, got] of [["оболонка", shell], ["видима рамка", visible]]) {
    assert.deepEqual([...got.keys, ...got.dbs].filter((x) => /hidden/.test(x)), [], where);
    assert.ok(!got.cookie.includes("who=hidden"), `${where}: ${got.cookie}`);
  }
  assert.match(shell.cookie, /keep=1/, "вилучення з прихованого кадру справжньої банки не торкнулось");
  assert.ok(shell.keys.includes("nested-visible") && shell.keys.includes("parent-visible"), "вкладена рамка видимої сторінки таки пише");
  assert.deepEqual(await page.evaluate(() => window.__heard.filter((x) => x.includes("hidden"))), []);
  assert.deepEqual(await inFrame(page).locator("body").evaluate(() => window.__got.filter((x) => x.includes("hidden"))), []);
  const mine = await own.evaluate(everything);
  assert.ok(mine.keys.includes("mine") && mine.dbs.includes("mine-db"), JSON.stringify(mine));
  assert.deepEqual([...mine.keys, ...mine.dbs].filter((x) => /hidden/.test(x)), []);
  assert.deepEqual(mine.workers.filter((s) => s.includes("/it-assets/")), [], "воркер прихованої сторінки не виходить за розділ під оболонкою");      // воркер самого канваса (`/app/`) тут свій
  assert.equal(await page.evaluate(() => history.length) - entries, 0, "прихований кадр не додав жодного запису");
});

test("7б: прихована сторінка йде на документ без водія — картки нема, у сховищі оболонки нічого", async (t) => {
  const body = (title) => `<h1>${title}</h1><script>
    if (location.hostname === "127.0.0.1") { localStorage.setItem("left-hidden", "1"); setTimeout(() => location.replace("data.json"), 300); }
  </script>`;
  const { page, dirs } = await started(t, NAVIGATE_PORT_BASE, body("go"));
  writeFileSync(path.join(path.dirname(file(dirs)), "data.json"), "[1]");
  writeFileSync(file(dirs), HEAD + body("go, changed"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("left-hidden")), null);
});

test("12: сторінка кличе бекенд на `localhost` і виклик не проходить — картки нема", async (t) => {
  const body = (color) => `<h1 style="color:${color}">api</h1><script>fetch("http://localhost:9/api").catch(() => {})</script>`;
  const { page, dirs } = await started(t, FOREIGN_PORT_BASE, body("#000"));
  writeFileSync(file(dirs), HEAD + body("#c00"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("13: канвас, відкритий на `127.0.0.1`, кадрів не робить", async (t) => {
  const { page, dirs, ip } = await boot(t, IP_PORT_BASE, "perm_two_writes");
  await page.goto(`${ip}/app/`);
  await waitBarReady(page, 15000);
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(3000);
  assert.equal(await page.locator("iframe[data-turn-shot]").count(), 0);
  writeFileSync(file(dirs), HEAD + "<h1>changed</h1>");
  await finishTurn(page);
  await page.waitForTimeout(5000);
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("14: прихований кадр читає сховище, яке бачить сторінка на екрані: картинка показує стан дизайнера", async (t) => {
  const body = (title) => `<h1>${title}</h1><script>document.body.style.background = localStorage.getItem("tint") || "#fff"</script>`;
  const { page, dirs } = await boot(t, TINT_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + body("tint"));
  await page.evaluate(() => localStorage.setItem("tint", "#00c800"));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + body("tint, changed"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  for (const side of ["before", "after"]) {
    const rgb = await card.locator(`img[data-side="${side}"]`).evaluate(async (i) => {
      i.loading = "eager"; await i.decode();
      const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const x = c.getContext("2d"); x.drawImage(i, 0, 0);
      return [...x.getImageData(c.width - 3, c.height - 3, 1, 1).data.slice(0, 3)];
    });
    assert.ok(rgb[1] > 170 && rgb[0] < 40 && rgb[2] < 40, `${side}: ${rgb}`);
  }
});

/* Сторінки, які НЕ стоять на місці: два завантаження мусять дати ту саму картинку (охоронець кадру й два погляди), інакше картки нема. */
const LIVING = {
  spinner: '<div style="width:40px;height:40px;border:4px solid #000;border-top-color:#f00;animation:s 1s linear infinite"></div><style>@keyframes s{to{transform:rotate(360deg)}}</style>',
  shuffle: '<ul id="u"></ul><script>["a","b","c","d","e"].sort(()=>Math.random()-.5).forEach(x=>u.insertAdjacentHTML("beforeend","<li>"+x+"</li>"))</script>',
  date: '<p id="d"></p><script>d.textContent=new Date().toLocaleString("uk-UA",{dateStyle:"full",timeStyle:"short"})</script>',
  chart: '<canvas id="c" width="200" height="80"></canvas><script>fetch("data.json").then(r=>r.json()).then(a=>{const x=c.getContext("2d");a.forEach((v,i)=>x.fillRect(i*30,80-v,20,v))})</script>',
  clock: '<p id="k"></p><script>setInterval(()=>{k.textContent=new Date().toISOString()},200)</script>',
};
const living = (part, { title = "<h1>title</h1>", tail = "tail" } = {}) => `${title}${part}<div style="height:2000px"></div><p>${tail}</p>`;

/** Скільки карток дала зміна `change`: чекаємо, доки вікно саме забуде пару (зробило картку чи відмовилось). */
async function cards(t, base, kind, change) {
  const { page, dirs } = await boot(t, base, "perm_two_writes");
  writeFileSync(path.join(path.dirname(file(dirs)), "data.json"), "[20,60,40]");
  writeFileSync(file(dirs), HEAD + living(LIVING[kind]));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + living(LIVING[kind], change));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  await page.waitForTimeout(1000);
  return page.locator(`${P} .agc-shot`).count();
}
const OUTSIDE = { tail: "tail, changed" }, TITLE = { title: "<h1 style='color:#c00'>title</h1>" };

for (const [kind, base] of [["spinner", SPIN_PORT_BASE], ["shuffle", SHUFFLE_PORT_BASE], ["date", DATE_PORT_BASE], ["chart", CHART_PORT_BASE], ["clock", CLOCK_PORT_BASE]]) {
  test(`8: жива сторінка (${kind}), зміна поза ділянкою — картки нема`, async (t) => {
    assert.equal(await cards(t, base, kind, OUTSIDE), 0);
  });
}
for (const [kind, base] of [["spinner", SPIN_REAL_PORT_BASE], ["shuffle", SHUFFLE_REAL_PORT_BASE], ["date", DATE_REAL_PORT_BASE]]) {
  test(`9: жива сторінка (${kind}), справжня зміна в ділянці — картка є`, async (t) => {
    assert.equal(await cards(t, base, kind, TITLE), 1);
  });
}

test("10: прихований кадр з `autofocus` і `focus()` не забирає фокус із поля, де друкує дизайнер", async (t) => {
  const body = '<h1>title</h1><input autofocus><script>setTimeout(()=>document.querySelector("input").focus(),500)</script>';
  const { page, dirs } = await boot(t, FOCUS_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + body);
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await page.waitForTimeout(1500);                               // видима сторінка теж кличе `focus()` за 500 мс: це її право, не кадру
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
  await field(page).focus();
  await page.waitForSelector("iframe[data-turn-shot]", { state: "attached" });
  for (let i = 0; i < 20; i++) {
    assert.equal(await field(page).evaluate((el) => el === document.activeElement), true, `крок ${i}`);
    await page.waitForTimeout(300);
  }
});

test("11: те, що дизайнер змінив у сховищі й cookie під час ходу, «стало» не показує", async (t) => {
  /* Сторінка малює те, що лежить у сховищі й cookie, поруч із піном. Дизайнер «позначає завдання», хід міняє лише хвіст поза ділянкою: картки бути не може. */
  const body = (tail) => `<h1>todo</h1><p id="p"></p><div style="height:2000px"></div><p>${tail}</p><script>p.textContent = (localStorage.getItem("todo") || "open") + " " + document.cookie</script>`;
  const { page, dirs } = await started(t, STATE_PORT_BASE, body("tail"));
  await inFrame(page).locator("body").evaluate(() => { localStorage.setItem("todo", "done, three times over"); document.cookie = "visits=42; path=/"; });
  writeFileSync(file(dirs), HEAD + body("tail, changed"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("15: без розділення сховищ канвас, яким користувались на `127.0.0.1`, лишається цілим — картки нема", async (t) => {
  const open = await chromium.launch({ channel: "chromium" });       // прапори Playwright як є: розділення сховищ ВИМКНЕНЕ
  t.after(() => open.close());
  const { page, dirs, server } = await bootKit(open, t, OPEN_PORT_BASE, "perm_two_writes");
  await page.evaluate(() => new Promise((ok) => { localStorage.setItem("mine", "1"); indexedDB.open("mine-db").onsuccess = (e) => { e.target.result.close(); ok(); }; }));
  await page.goto(`${server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(page, 15000);
  const asked = [], posted = [];
  page.on("request", (r) => { if (r.url().endsWith("/app/shot-room.html")) asked.push(r.url()); if (r.url().endsWith("/api/agent/picture")) posted.push(r.url()); });
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(8000);
  writeFileSync(file(dirs), HEAD + "<h1>changed</h1>");
  await finishTurn(page);
  await page.waitForTimeout(5000);
  assert.ok(asked.length > 0, "кімнату відкривали");
  assert.deepEqual([posted, await page.locator(`${P} .agc-shot`).count()], [[], 0]);
  const own = await page.context().newPage();
  await own.goto(`${server.url}/app/shot-room.html`);
  assert.deepEqual(await own.evaluate(async () => [localStorage.getItem("mine"), (await indexedDB.databases()).map((d) => d.name).includes("mine-db")]), ["1", true]);
});

/* Прихована сторінка тягне фокус на себе таймером; дизайнер тим часом пише пін у видимій рамці (там живе поле коментатора). */
const GRABS = { "focus() і select()": [TYPE_PORT_BASE, "i.focus(); i.select();"], "showModal()": [MODAL_PORT_BASE, "if (!d.open) d.showModal(); m.focus(); m.select();"] };
for (const [name, [port, grab]] of Object.entries(GRABS)) {
  test(`16: прихована сторінка з ${name} не забирає набір у полі коментатора на екрані`, async (t) => {
    const body = `<h1>title</h1><p style="height:400px">text</p><input id="i" value="x"><dialog id="d"><input id="m" value="x"></dialog><script>if (location.hostname === "127.0.0.1") setInterval(() => { ${grab} }, 30)</script>`;
    const { page, dirs } = await boot(t, port, "perm_two_writes");
    writeFileSync(file(dirs), HEAD + body);
    await page.reload();
    await inFrame(page).locator("h1").waitFor();
    await openInside(page);
    await addPin(page, "bigger title", 30, 40);
    await persisted(page, "bigger title");
    await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
    const posts = [];
    page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
    await send(page).click();
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press("g");
    await page.waitForFunction(() => window.__dcCmtAim() === true);
    const b = await page.locator("#frame").boundingBox();
    await page.mouse.click(b.x + 60, b.y + 150);
    const own = inFrame(page).locator("[data-comment-layer] .compose textarea");
    await own.focus();
    await page.waitForSelector('iframe[data-turn-shot][src*="/commented"]', { state: "attached" });
    const text = "abcdefghij".repeat(4);
    await page.keyboard.type(text, { delay: 150 });
    assert.equal(await own.inputValue(), text);
    /* Корінь `inert` робить `focus()` порожнім: сторожеві нема чого ловити, і сторінка картки не втрачає. */
    await page.waitForTimeout(8000);
    assert.deepEqual(posts, ["before"]);
  });
}

test("17: короткий хід — запис одразу після першого погляду «було» (не «за N секунд») — все одно дає картку", async (t) => {
  const { page, dirs } = await boot(t, SHORT_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + "<h1>short</h1>");
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await addToChat(page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  /* Жодних «3 секунд» тут не обіцяно: тримаємо лише «запис ПІСЛЯ першого погляду пари не губить». Тому пишемо не за годинником, а коли прихований кадр уже раз подивився на сторінку: пізніше за це пара ще жива, раніше — її нема (відбиток не той). */
  await page.evaluate(() => { window.__looked = false; addEventListener("message", (e) => { if (e.data?.dc === "looked") window.__looked = true; }); });
  await send(page).click();
  await page.waitForFunction(() => window.__looked, null, { timeout: 30000 });
  await page.waitForTimeout(300);                                 // запит відбитка, посланий на тій самій події, доходить раніше за запис
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>short, changed</h1>");
  await finishTurn(page);                                         // хід кінчається раніше, ніж «було» збережене
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
});

test("18: щільність 2 (прапор браузера, не емуляція): кадр бачить ту саму, що й оболонка, і картка є", async (t) => {
  const dense = await chromium.launch({ ...LAUNCH, args: ["--force-device-scale-factor=2", "--window-size=1440,900"] });
  t.after(() => dense.close());
  /* Емуляція `deviceScaleFactor` доходить лише до оболонки: чужа рамка лишається з 1, і водій відповідає `look`. */
  const real = { newContext: (o) => dense.newContext({ ...o, viewport: null }) };
  const { page, dirs } = await started(t, DENSE_PORT_BASE, "<h1>dense</h1>", real);
  assert.equal(await page.evaluate(() => window.devicePixelRatio), 2);
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>dense, changed</h1>");
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
});

/* Крадії набору: діють лише в прихованій копії (вона на `127.0.0.1`), видима сторінка на `localhost` поводиться чемно. */
const THIEVES = {
  "window.focus()": "window.focus(); document.getElementById('t').focus()",
  "вкладена рамка з полем": "const f = document.createElement('iframe'); f.srcdoc = \"<input><script>setTimeout(() => document.querySelector('input').focus(), 200)<\\/script>\"; document.body.appendChild(f)",
  "parent.focus()": "parent.focus()",
  "parent.frames[0].focus()": "parent.frames[0].focus()",
};
/** Клітинки, де переміщення нема: `window.focus` охоронець прихованої копії глушить, а «фокусувати» те, де дизайнер уже друкує, — не забрати. */
const HARMLESS = new Set(["window.focus()|поле оболонки", "window.focus()|поле видимої сторінки", "parent.focus()|поле оболонки", "parent.frames[0].focus()|поле видимої сторінки"]);
const thief = (way) => `<h1>title</h1><textarea id="t"></textarea><script>if (location.hostname === "127.0.0.1") addEventListener("load", () => setTimeout(() => { ${way} }, 500))</script>`;
const hiddenPage = 'iframe[data-turn-shot][src*="shot=1"]';
/** Прилади випадку 19: поки він зелений, нічого не друкують; на падінні кажуть, де був фокус, куди пішли літери, що вантажилось і що зробив сторож.
 *  Подія кожного документа (оболонка, видима й прихована рамки) летить у Node одразу, тож знятий кадр свого не забирає з собою. */
async function watched(context) {
  const lines = [];
  await context.exposeBinding("__dcEv", (_, line) => { lines.push(line); });
  await context.addInitScript(() => {
    const id = Math.random().toString(36).slice(2, 6);
    const ours = location.hostname === "localhost";
    const who = () => `${window === top ? "shell" : ours ? "visible" : "hidden"}:${location.pathname.split("/").slice(-2).join("/")}#${id}`;
    const tag = (el) => (!el || !el.tagName ? (el === window ? "window" : el === document ? "document" : String(el && el.nodeName))
      : el.tagName + (el.id ? `#${el.id}` : "") + (el.dataset?.agmAct ? `[${el.dataset.agmAct}]` : "") + (el.hasAttribute?.("data-turn-shot") ? "[turn-shot]" : ""));
    const active = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
    const say = (what) => { try { window.__dcEv?.(`${Date.now()} ${who()} ${what} | active=${tag(active())} hasFocus=${document.hasFocus()}`)?.catch?.(() => {}); } catch { /* кадр уже знято */ } };
    for (const type of ["focus", "blur", "pointerdown", "keydown", "load", "pagehide", "DOMContentLoaded"]) {
      addEventListener(type, (e) => {
        if ((type === "load") && e.target !== document && e.target !== window && e.target?.tagName !== "IFRAME") return;
        say(`${type} ${tag(e.composedPath?.()[0] ?? e.target)}`);
      }, true);
    }
    say("start");
    if (!ours) return;
    const by = () => (new Error().stack.split("\n").slice(3).map((l) => l.trim().replace(/https?:\/\/[^/]+/, "")).find((l) => l.includes("/app/")) ?? "");
    for (const [proto, name] of [[HTMLElement.prototype, "focus"], [HTMLElement.prototype, "blur"], [Element.prototype, "remove"]]) {
      const real = proto[name];
      proto[name] = function (...a) { if (name !== "remove" || this.hasAttribute?.("data-turn-shot")) say(`call ${name}() on ${tag(this)} ${by()}`); return real.apply(this, a); };
    }
    const realWin = window.focus.bind(window);
    window.focus = () => { say(`call window.focus() ${by()}`); return realWin(); };
    new MutationObserver((list) => {
      for (const m of list) for (const [sign, nodes] of [["+", m.addedNodes], ["-", m.removedNodes]]) for (const n of nodes) if (n.tagName === "IFRAME") say(`${sign}iframe ${tag(n)} ${(n.getAttribute("src") ?? "").slice(0, 60)}`);
    }).observe(document, { childList: true, subtree: true });
  });
  return lines;
}
/** Звіт падіння: де фокус зараз і все, що сталось, з однаковими сусідніми рядками в один. */
async function story(page, lines) {
  const now = await page.evaluate(() => {
    const tag = (el) => (el ? el.tagName + (el.id ? `#${el.id}` : "") + (el.dataset?.agmAct ? `[${el.dataset.agmAct}]` : "") : "null");
    const d = document.querySelector("#frame").contentDocument, t = d?.querySelector("#t");
    return { shell: tag(document.activeElement), shellHas: document.hasFocus(), visible: tag(d?.activeElement), visibleHas: d?.hasFocus(), caret: t?.selectionStart, value: t?.value.length };
  });
  const t0 = Number(lines[0]?.split(" ")[0] ?? 0), out = [];
  for (const line of lines) {
    const [at, ...rest] = line.split(" "), text = rest.join(" ");
    const last = out[out.length - 1];
    if (last?.text === text) last.n += 1; else out.push({ at: Number(at) - t0, text, n: 1 });
  }
  return `${JSON.stringify(now)}\n${out.map((e) => `${e.at} ${e.text}${e.n > 1 ? ` ×${e.n}` : ""}`).join("\n")}`;
}

/** Пін, відправка на сторінці з `body`; не чекає на «було». */
async function sent(t, base, body) {
  const kit = await boot(t, base, "perm_two_writes");
  writeFileSync(file(kit.dirs), HEAD + body);
  const lines = await watched(kit.context);
  await kit.page.reload();
  await inFrame(kit.page).locator("h1").waitFor();
  await openInside(kit.page);
  await addPin(kit.page, "bigger title", 30, 40);
  await persisted(kit.page, "bigger title");
  await addToChat(kit.page, "bigger title");   // пін у поле чату: сам він туди більше не лягає
  const posts = [];
  kit.page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
  await send(kit.page).click();
  return { ...kit, posts, lines };
}

for (const [name, way] of Object.entries(THIEVES)) {
  for (const where of ["поле оболонки", "поле видимої сторінки"]) {
    const harmless = HARMLESS.has(`${name}|${where}`);
    test(`19: крадій (${name}), набір у ${where}: щонайбільше одна літера мимо, ${harmless ? "забирати нема чого — «було» є" : "кадр прибрано, «було» нема"}`, async (t) => {
      const { page, posts, lines } = await sent(t, THEFT_PORT_BASE, thief(way));
      const target = where === "поле оболонки" ? field(page) : inFrame(page).locator("#t");
      await target.click();
      for (let i = 0; i < 60; i++) { await page.keyboard.type("x"); await page.waitForTimeout(60); }
      const got = (await target.inputValue()).length;
      if (got < 59) assert.fail(`дійшло ${got} з 60\n${await story(page, lines)}`);
      await page.waitForTimeout(10000);
      const seen = [posts, await page.locator(hiddenPage).count()], want = [harmless ? ["before"] : [], 0];
      if (JSON.stringify(seen) !== JSON.stringify(want)) assert.fail(`${JSON.stringify(seen)} замість ${JSON.stringify(want)}\n${await story(page, lines)}`);
    });
  }
}

test("20: власні переходи дизайнера й перезавантаження видимої рамки під час знімків — не крадіжка: картка є", async (t) => {
  const { page, dirs, posts } = await sent(t, OWN_PORT_BASE, '<h1>title</h1><textarea id="t"></textarea>');
  const inPage = inFrame(page).locator("#t");
  const moves = async () => {
    await page.locator(hiddenPage).waitFor({ state: "attached" });
    await field(page).click();
    await inPage.click();
    await field(page).click();
    await page.keyboard.press("Tab");
    await page.waitForTimeout(400);
    await inPage.click();
    await page.keyboard.type("abc");
  };
  await moves();
  await page.waitForFunction(() => !document.querySelector("iframe[data-turn-shot]"), null, { timeout: 30000 });
  assert.deepEqual(posts, ["before"]);
  writeFileSync(file(dirs), HEAD + '<h1 style="color:#c00">changed</h1><textarea id="t"></textarea>');
  /* Дозволяти, доки не зʼявиться кадр «стало»: `finishTurn` тут чекав би довше, ніж той кадр живе. */
  for (let i = 0; i < 100 && !(await page.locator(hiddenPage).count()); i++) {
    const allow = page.locator(`${P} .agc-card [data-agm-act="perm"]`).first();
    if (await allow.count()) await allow.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  await inPage.click();
  await page.waitForTimeout(600);                                // жест уже старий: далі рамка перезавантажується без нього
  await page.evaluate(() => document.getElementById("frame").contentWindow.location.reload());
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  assert.deepEqual(posts, ["before", "after"]);
});

/** Чекати, доки гачок `ok()` стане правдою: відповіді сервера приходять, коли приходять. */
async function until(page, ok, ms = 30000) {
  for (const end = Date.now() + ms; !ok(); await page.waitForTimeout(200)) assert.ok(Date.now() < end, "не дочекались");
}
/** Записувати відправки картинок сторінки: тіло й статус відповіді. */
function watchPictures(page) {
  const seen = [];
  page.on("response", (r) => { if (r.url().endsWith("/api/agent/picture")) seen.push({ ...r.request().postDataJSON(), status: r.status() }); });
  return seen;
}

test("21: клік з поля оболонки у вбудовану рамку видимої сторінки — не крадіжка: «було» є", async (t) => {
  const embed = `<h1>title</h1><iframe id="e" srcdoc="<textarea></textarea>" style="position:fixed;right:0;bottom:0;width:300px;height:120px"></iframe>`;
  const { page, posts } = await sent(t, EMBED_PORT_BASE, embed);
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await field(page).click();
  await page.waitForTimeout(600);                                // попередній жест уже старий: клік у вбудовану рамку оболонка не чує
  await inFrame(page).frameLocator("#e").locator("textarea").click();
  await page.waitForTimeout(600);
  assert.equal(await page.locator(hiddenPage).count(), 1, "кадр живий");
  await until(page, () => posts.length);
  assert.deepEqual(posts, ["before"]);
});

test("22: сторінка, що фокусує своє поле за 200 мс після перезавантаження, поки курсор у полі оболонки, — не крадіжка: «було» є", async (t) => {
  const body = '<h1>title</h1><textarea id="t"></textarea><script>if (location.hostname === "localhost") addEventListener("load", () => setTimeout(() => document.getElementById("t").focus(), 200))</script>';
  const { page, posts } = await sent(t, LOADFOCUS_PORT_BASE, body);
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await field(page).click();
  await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById("frame").contentWindow.location.reload());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(hiddenPage).count(), 1, "кадр живий");
  await until(page, () => posts.length);
  assert.deepEqual(posts, ["before"]);
});

test("23: друге вікно того самого простору шле в хід, що чекає в черзі: перше «було» лишається", async (t) => {
  const { page, dirs, context } = await sent(t, WINDOWS_PORT_BASE, "<h1>title</h1>");
  const first = watchPictures(page);
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(12000);                              // «було» ходу, що йде, вже віддане
  await addPin(page, "second pin", 200, 40);
  await persisted(page, "second pin");
  await addToChat(page, "second pin");
  await send(page).click();
  await until(page, () => new Set(first.filter((p) => p.side === "before").map((p) => p.turn)).size === 2);
  const queued = first.filter((p) => p.side === "before").at(-1);
  const stored = () => readFileSync(path.join(dirs.t1, ".dc-local-shots", `chg-${queued.turn}-b.jpg`));
  const kept = stored();
  assert.equal(queued.status, 200);
  const other = await context.newPage();
  await other.setViewportSize({ width: 1100, height: 800 });     // інше вікно — інший розмір: його «було» було б іншими байтами
  await other.goto(page.url());
  await waitBarReady(other, 15000);
  const second = watchPictures(other);
  await openInside(other);
  await field(other).fill("and this too");
  await send(other).click();
  await until(other, () => second.length);
  assert.deepEqual([second[0].turn, second[0].side, second[0].status >= 400], [queued.turn, "before", true]);
  assert.ok(stored().equals(kept), "байти першого «було» ті самі");
});

test("24: сторінка дочитує дані за 3 с, а агент пише за 2 с: «було» не лягає", async (t) => {
  const body = (title) => `<h1>${title}</h1><ul id="u"></ul><script>if (location.hostname === "127.0.0.1") setTimeout(() => { u.innerHTML = "<li style='height:40px;background:#000'>data</li>" }, 3000)</script>`;
  const { page, dirs, posts } = await sent(t, DATA_PORT_BASE, body("data"));
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await page.waitForTimeout(2000);
  writeFileSync(file(dirs), HEAD + body("data, changed"));
  await page.locator(hiddenPage).waitFor({ state: "detached", timeout: 30000 });
  await page.waitForTimeout(2000);
  assert.deepEqual(posts, []);
});

test("25: бейдж «Не відкрита» видно лише на іншій сторінці; картка на 300 px нічого не випускає за край", async (t) => {
  const { page, dirs } = await started(t, BADGE_PORT_BASE, "<h1>badge</h1>");
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>badge, changed</h1>");
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  const badge = page.locator(`${P} .agc-shot [data-shot-off]`);
  const display = () => badge.evaluate((el) => getComputedStyle(el).display);
  await page.waitForTimeout(2500);
  assert.equal(await display(), "none", "сторінка картки відкрита");
  const row = page.locator('#pages-panel .row[data-page="poshuk"]');
  if (!(await row.isVisible())) await page.locator('#pages-panel [data-act="panel"]').first().click();
  await row.click();
  await page.locator(`${P} .agc-shot`).waitFor();
  await page.waitForTimeout(2500);
  assert.notEqual(await display(), "none", "на екрані інша сторінка");
  const out = await page.locator(`${P} .agc-shot`).evaluate((card) => {
    card.parentElement.style.width = "300px";
    const edge = card.getBoundingClientRect().right;
    return [card.scrollWidth - card.clientWidth, [...card.querySelectorAll("*")].filter((el) => el.getBoundingClientRect().right > edge + 0.5).map((el) => el.className)];
  });
  assert.deepEqual(out, [0, []]);
});

/** Панель модуля в пісочниці (чужа рамка без `allow-same-origin`): клік у неї оболонка не чує, а документ її не прочитати. */
function writeModule(spacePath) {
  const d = path.join(spacePath, "modules", "probe-mod");
  mkdirSync(path.join(d, "panel"), { recursive: true });
  writeFileSync(path.join(d, "module.json"), JSON.stringify({ api: 2, id: "probe-mod", name: "Probe module (test)", version: "1.0.0", roles: [],
    tools: [{ id: "probe", label: "Probe", icon: "task", panel: "panel/index.html" }] }));
  writeFileSync(path.join(d, "server.py"), 'def check(ctx):\n    return {"ok": True, "detail": "probe"}\n');
  writeFileSync(path.join(d, "panel", "index.html"), '<!doctype html><html><head><meta charset="utf-8"></head><body class="dk-panel"><textarea id="in"></textarea></body></html>');
}
async function trustAndEnable(url) {
  const st = await (await fetch(`${url}/api/module-trust?space=studio&id=probe-mod`)).json();
  const json = { "Content-Type": "application/json" };
  const tr = await fetch(`${url}/api/module-trust`, { method: "POST", headers: { ...json, Origin: url, "Sec-Fetch-Site": "same-origin" },
    body: JSON.stringify({ space: "studio", id: "probe-mod", hash: st.trust.hash }) });
  assert.equal(tr.status, 200, `довіра: ${await tr.text()} · ${JSON.stringify(st)}`);
  const en = await (await fetch(`${url}/api/module-enable`, { method: "POST", headers: json, body: JSON.stringify({ space: "studio", id: "probe-mod", settings: {} }) })).json();
  assert.equal(en.ok, true);
}

test("26: клік із чату в панель модуля, поки знімається картинка: набране там доходить, картка є", async (t) => {
  const kit = await bootOn(browser, t, MODULE_PORT_BASE, "perm_two_writes", ["t1"], { DEAI_TRUST_CONFIRM: "yes" }, { place: null });
  const { page, dirs, server } = kit;
  writeModule(server.spaces[0].path);
  await trustAndEnable(kit.ip);
  await page.reload();
  await waitBarReady(page, 15000);
  await inFrame(page).locator("h1").waitFor();
  const posts = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
  const chat = page.locator('#hud .ds-island__top [data-agm="composer"] .ds-reply__ta');
  await page.locator(COUNTER).click();                           // перший раз — композер над острівцем: він лишається поряд із панеллю модуля
  await chat.waitFor({ timeout: 20000 });
  await page.locator('#isl-tools [data-act="modtool"]').click();
  const inPanel = page.frameLocator("#mod-panel iframe").locator("#in");
  await inPanel.waitFor({ timeout: 15000 });
  await chat.fill("bigger title");
  await chat.press("Enter");
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await chat.click();
  await page.waitForTimeout(600);                                // попередній жест уже старий
  assert.equal(await page.locator(hiddenPage).count(), 1, "кадр живий");
  await inPanel.click();
  for (let i = 0; i < 20; i++) { await page.keyboard.type("x"); await page.waitForTimeout(60); }
  assert.equal((await inPanel.inputValue()).length, 20);
  await until(page, () => posts.length);
  assert.deepEqual(posts, ["before"]);
  await page.locator('#hud [data-agm-act="place"][data-place="panel"]').click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>changed</h1>");
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  assert.deepEqual(posts, ["before", "after"]);
});

guardRealDeai();
