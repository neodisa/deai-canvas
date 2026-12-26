/**
 * «Налаштування → Контекст» (D1) — живе проведення: справжній сервер в ізольованій «машині», справжній Chromium. Юніти
 * (`context-view`, `context-settings`) доводять розмітку й поводження; тут — те, що живе лише в браузері: фокус, той самий
 * вузол поля під час набору, два вікна, порядок відповідей сервера, поповер, ширини 1280 і 1440, обидві мови.
 *
 * Мапа «сценарій → запобіжник»:
 *   1  (теки)          — проводка `case 'ctx'`, `ctxSt.key` (Enter/Escape), фокус після «Додати» й «×».
 *   2  (інструкції)    — `ctxSt.input`: поле не перемальовується; файл `AGENTS.md`; зміну редактора й другого вікна не затерто.
 *   4  (скіли)         — поповер ДС: той самий вузол під час набору й вибору, Enter, Escape, клік повз, пайплайн із клавіатури.
 *   5  (ширини)        — стилі `.ctx-*`: нема горизонтальної прокрутки; довгий список, обидві мови.
 *   6  (перемальовка)  — `ctxSt.hold`: те саме поле з історією «Скасувати» і прокруткою, той самий вузол стану.
 *   7  (меню після перемальовки) — `ctxSt.attach`: відкрите меню показується знову з пошуком, фокусом і кареткою.
 *   8  (порядок)       — дві зміни тек поспіль ідуть по черзі; читання, що почалось до зміни, її не відкочує.
 *   9  (простір)       — пішли в інший простір і назад, поки летіло збереження: ні конфлікту з собою, ні втрати тексту.
 *  10  (чернетка)      — збереження не вдалося, сторінку перезавантажили: текст на місці, «Повторити» його зберігає.
 *  11  (меню, збій)    — Tab із пошуку веде на «Повторити»; Escape звідти закриває меню, фокус — на «Додати скіл».
 *  12  (довгі назви)   — 200 знаків теки й 80 (найбільше) знаків скіла: 1280 без горизонтальної прокрутки.
 *
 * Повна перемальовка — подією `focus` вікна (`refreshHomeOnReturn` → `loadConn` → `paintHome`): повторний клік по вже відкритому
 * розділу нічого не перемальовує.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, quietAgentsOffer, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 27400;
const MOCKUP = () => "<!doctype html><html><body><h1>Макет</h1></body></html>";
/* ⛔ Змінні середовища прогону, якими агенти переносять свої теки, перекрили б тимчасовий HOME: сервер читав би справжні скіли. */
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };
const LONG_SKILL = `s${"k".repeat(79)}`;          // найдовше дійсне імʼя скіла

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const skill = (root, name, description) => {
  mkdirSync(path.join(root, ".claude", "skills", name), { recursive: true });
  writeFileSync(path.join(root, ".claude", "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n`);
};
const project = (home, name, skillName = "check") => {
  const dir = path.join(home, "Projects", name);
  skill(dir, skillName, "Checks the work");
  writeFileSync(path.join(dir, "CLAUDE.md"), "x".repeat(8000));
  return dir;
};

async function boot(t, { viewport = VIEW, spaces = ["studio"] } = {}) {
  const X = taskFixture({ html: MOCKUP });
  const list = spaces.map((id, i) => ({ name: id[0].toUpperCase() + id.slice(1), id, color: `space-${i + 2}`,
    tasks: i ? {} : { t1: { dir: X.dir, title: "Задача" } } }));
  const server = await startServer(null, { portBase: PORT_BASE, spaces: list, env: CLEAN });
  t.after(() => stop(server.child));
  skill(server.home, "mine", "A skill of the designer");
  const repo = project(server.home, "demo repo");
  const context = await browser.newContext({ viewport });
  t.after(() => context.close());
  await quietAgentsOffer(context);
  const errors = [];
  /* Відкрити розділ: після `goto` «Налаштування» закриті, тож шестерня. */
  const show = async (page) => {
    await page.goto(`${server.url}/app/`);
    await waitBarReady(page, 15000);
    if (!(await page.locator(".set-nav").count())) await page.click('[data-act="settings"]');
    await page.click('.set-nav [data-v="ctx"]');
    await page.waitForSelector("#ctx-notes", { timeout: 15000 });
  };
  const open = async () => {
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
    await show(page);
    return page;
  };
  const entry = (id = spaces[0]) => JSON.parse(readFileSync(path.join(server.deaiHome, "spaces.json"), "utf8")).spaces.find((s) => s.id === id);
  const registry = () => entry().context ?? { folders: [], skills: [], pipeline: null };
  const agentsFile = (id) => path.join(entry(id).path, "AGENTS.md");
  const agentsMd = (id) => (existsSync(agentsFile(id)) ? readFileSync(agentsFile(id), "utf8") : "");
  return { ...server, repo, errors, open, show, registry, agentsFile, agentsMd };
}

const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a?.id || [a?.dataset?.th, a?.dataset?.v, a?.dataset?.id].filter((x) => x !== undefined).join(":");
});
const click = (page, v, id) => page.click(`[data-th="ctx"][data-v="${v}"]${id === undefined ? "" : `[data-id="${id}"]`}`);
const status = (page, re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-ctx="status"]')?.textContent ?? ""), re);
const removes = (page, n) => page.waitForFunction((k) => document.querySelectorAll('[data-v="folder-remove"]').length === k, n);
const addFolder = async (page, dir) => {
  const before = await page.locator('[data-v="folder-remove"]').count();
  await click(page, "folder-open");
  await page.fill("#ctx-path", dir);
  await page.keyboard.press("Enter");
  await removes(page, before + 1);
};
/* Повна перемальовка сторінки: мітимо навігацію й кличемо `focus`, доки вузол не заміниться (перечитування не частіше ніж раз на 0,8 с). */
const repaint = async (page) => {
  await page.evaluate(() => { document.querySelector(".set-nav").dataset.stale = "1"; });
  await page.waitForFunction(() => {
    if (!document.querySelector(".set-nav[data-stale]")) return true;
    window.dispatchEvent(new Event("focus"));
    return false;
  }, null, { polling: 1000, timeout: 15000 });
};
/* Замок: запит чекає, доки тест його не відпустить. */
const gate = () => {
  let open;
  const wait = new Promise((done) => { open = done; });
  return { wait, open };
};
const until = async (check, what) => {
  for (let i = 0; i < 300; i += 1) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail(`не дочекались: ${what}`);
};

test("1: додати теку з помилкою під полем, клавіатурою; фокус після «Додати» і «×»", async (t) => {
  const { open, repo, registry, errors } = await boot(t);
  const page = await open();
  await click(page, "folder-open");
  assert.equal(await focused(page), "ctx-path");
  await page.keyboard.type("demo");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#ctx-path-err");
  assert.equal(await page.locator("#ctx-path-err").textContent(), "Потрібен повний шлях");
  assert.equal(await page.locator("#ctx-path").inputValue(), "demo", "набране лишилось");
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  assert.equal(await page.locator("#ctx-path-err").count(), 0, "набір знімає помилку");
  assert.equal(await page.locator('[data-v="folder-save"]').isDisabled(), false);
  assert.equal(await focused(page), "ctx-path");
  await page.fill("#ctx-path", repo);
  await page.keyboard.press("Enter");
  await removes(page, 1);
  await page.waitForFunction(() => document.activeElement?.dataset?.v === "folder-open");
  assert.match(await page.locator('[data-ctx="main"]').textContent(), /demo repo.*CLAUDE\.md · 1 скіл/);
  assert.match(await page.locator('[data-ctx="head"]').textContent(), /≈ \d+,\d тис\. токенів/);
  assert.equal(registry().folders.length, 1);
  await click(page, "folder-remove", 0);
  await removes(page, 0);
  await page.waitForFunction(() => document.activeElement?.dataset?.v === "folder-open");
  assert.equal(registry().folders.length, 0);
  await click(page, "folder-open");
  await page.keyboard.press("Escape");
  assert.equal(await focused(page), "ctx:folder-open");
  assert.equal(await page.locator(".set-nav").count(), 1, "Escape у полі не закриває Налаштування");
  assert.deepEqual(errors, []);
});

test("2: набір не підміняє поле; текст у AGENTS.md; зміну редактора й другого вікна не затерто", async (t) => {
  const { open, agentsMd, agentsFile, errors } = await boot(t);
  const a = await open();
  const b = await open();                       // читає файл ДО набору в першому вікні й більше не перечитує
  await a.click("#ctx-notes");
  await a.evaluate(() => { document.getElementById("ctx-notes").dataset.same = "1"; });
  await a.keyboard.type("Перше вікно");
  await status(a, "Збережено");
  assert.equal(await a.evaluate(() => document.getElementById("ctx-notes").dataset.same), "1");
  assert.equal(await focused(a), "ctx-notes");
  assert.match(agentsMd(), /Перше вікно/);

  await b.fill("#ctx-notes", "Друге вікно");
  await b.waitForSelector('[data-v="notes-keep"]');
  assert.match(agentsMd(), /Перше вікно/, "чуже не затерто");
  assert.doesNotMatch(agentsMd(), /Друге вікно/);
  await click(b, "notes-keep");
  await status(b, "Збережено");
  assert.match(agentsMd(), /Друге вікно/);
  assert.doesNotMatch(agentsMd(), /Перше вікно/);

  writeFileSync(agentsFile(), `${agentsMd()}з редактора\n`);
  await b.fill("#ctx-notes", "Моє після редактора");
  await b.waitForSelector('[data-v="notes-take"]');
  await click(b, "notes-take");
  assert.match(await b.locator("#ctx-notes").inputValue(), /з редактора/);
  assert.match(agentsMd(), /з редактора/);
  await click(b, "open-agents");
  await b.waitForSelector('.set-nav [data-v="agents"][aria-current="page"]');
  assert.deepEqual(errors, []);
});

test("4: поповер скілів живе під час набору й вибору; пайплайн з клавіатури; Escape і клік повз", async (t) => {
  const { open, repo, registry, errors } = await boot(t);
  const page = await open();
  await addFolder(page, repo);
  await click(page, "pick-open");
  await page.waitForSelector('#ctx-menu:popover-open [data-v="pick"]');
  assert.equal(await focused(page), "ctx-q");
  /* Рівно свій скіл і скіл теки: чужого (зі справжньої домівки) тут бути не може. */
  assert.deepEqual(await page.locator('[data-v="pick"] .ds-menu__label').evaluateAll((n) => n.map((x) => x.firstChild.textContent)), ["mine", "check"]);
  await page.evaluate(() => { document.getElementById("ctx-menu").dataset.same = "1"; });
  await page.keyboard.type("zzz");
  assert.equal(await page.locator('[data-v="pick"]').count(), 0);
  await page.fill("#ctx-q", "check");
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-v="skill-remove"]');
  await page.waitForSelector('[data-v="pick"][aria-selected="true"]');
  assert.equal(await page.locator('#ctx-menu:popover-open[data-same="1"]').count(), 1, "той самий поповер");
  assert.equal(await page.locator("#ctx-q").inputValue(), "check");
  assert.equal(await focused(page), "ctx-q");
  await page.keyboard.press("Escape");
  assert.equal(await focused(page), "ctx:pick-open");
  assert.equal(await page.locator("#ctx-menu:popover-open").count(), 0);
  assert.equal(await page.locator(".set-nav").count(), 1);
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".ctx-mk")).opacity === "0");
  await page.focus('[data-v="pipe"]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".ctx-mk")).opacity === "1");
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-ctx="main"] .ds-badge');
  assert.equal(registry().pipeline.name, "check");
  await click(page, "pick-open");
  await page.waitForSelector("#ctx-menu:popover-open");
  const size = page.viewportSize();
  await page.mouse.click(size.width - 12, size.height / 2);             // порожнє поле праворуч
  await page.waitForFunction(() => !document.querySelector("#ctx-menu:popover-open"));
  assert.equal(await page.locator(".set-nav").count(), 1);
  assert.deepEqual(errors, []);
});

/* Прокручується не документ, а `#tasks-home`: ширину міряємо в нього й у рядків. */
const fits = (page) => page.evaluate(() => {
  const home = document.getElementById("tasks-home");
  return home.scrollWidth <= home.clientWidth
    && [...document.querySelectorAll("[data-ctx] .set-row, .set-main")].every((r) => r.scrollWidth <= r.clientWidth + 1);
});

for (const width of [1280, 1440]) {
  test(`5: ${width}px, uk і en — без горизонтальної прокрутки; довгий список`, async (t) => {
    const { open, errors, home } = await boot(t, { viewport: { width, height: 800 } });
    const page = await open();
    for (let i = 0; i < 10; i += 1) {
      const dir = path.join(home, "Projects", `a rather long folder name number ${i} ${"x".repeat(60)}`);
      mkdirSync(dir, { recursive: true });
      await addFolder(page, dir);
    }
    assert.match(await page.locator('[data-ctx="main"]').textContent(), /10 \/ 10/);
    assert.equal(await page.locator('[data-v="folder-open"]').isDisabled(), true);
    assert.equal(await fits(page), true, "uk");
    const edges = await page.evaluate(() => [...document.querySelectorAll('.th-head, [data-ctx="alerts"] > .note, [data-ctx="main"] .set-rows, .ctx-notes')]
      .map((n) => Math.round(n.getBoundingClientRect().right)));
    assert.ok(edges.length >= 5, `є що порівнювати: ${edges}`);
    assert.equal(new Set(edges).size, 1, `один правий край: ${edges}`);
    await page.click('.set-nav [data-v="app"]');
    await page.click('[data-th="lang"][data-v="en"]');
    await page.click('.set-nav [data-v="ctx"]');
    await page.waitForSelector("#ctx-notes");
    assert.equal(await page.locator("#cn-title").textContent(), "Context");
    assert.equal(await fits(page), true, "en");
    assert.deepEqual(errors, []);
  });
}

test("6: повна перемальовка сторінки лишає те саме поле, його прокрутку, «Скасувати» і вузол стану", async (t) => {
  const { open, errors } = await boot(t);
  const page = await open();
  await page.click("#ctx-notes");
  await page.keyboard.type(Array.from({ length: 30 }, (_, i) => `рядок ${i}`).join("\n"));
  await status(page, "Збережено");
  await page.keyboard.type(" кінець");
  const before = await page.evaluate(() => {
    const field = document.querySelector("#ctx-notes");
    field.dataset.same = "1";
    document.querySelector('[data-ctx="word"]').dataset.same = "1";
    field.scrollTop = 120;
    return field.scrollTop;
  });
  await repaint(page);
  assert.equal(await page.locator('#ctx-notes[data-same="1"]').count(), 1, "поле — той самий вузол");
  assert.equal(await page.locator('[data-ctx="word"][data-same="1"][role="status"]').count(), 1);
  assert.equal(await page.locator("#ctx-notes").evaluate((a) => a.scrollTop), before);
  assert.equal(await focused(page), "ctx-notes");
  const typed = await page.locator("#ctx-notes").inputValue();
  await page.keyboard.press("ControlOrMeta+z");
  assert.notEqual(await page.locator("#ctx-notes").inputValue(), typed, "«Скасувати» памʼятає набране до перемальовки");
  assert.deepEqual(errors, []);
});

test("7: відкрите меню після перемальовки сторінки показане знову: пошук, фокус і каретка на місці", async (t) => {
  const { open, repo, errors } = await boot(t);
  const page = await open();
  await addFolder(page, repo);
  await click(page, "pick-open");
  await page.waitForSelector('#ctx-menu:popover-open [data-v="pick"]');
  await page.keyboard.type("che");
  await page.evaluate(() => { document.getElementById("ctx-menu").dataset.same = "1"; });
  await repaint(page);
  await page.waitForSelector('#ctx-menu:popover-open [data-v="pick"]');
  assert.equal(await page.locator('#ctx-menu[data-same="1"]').count(), 0, "сторінку справді перемальовано");
  await page.waitForFunction(() => document.activeElement?.id === "ctx-q");
  await page.keyboard.type("ck");
  assert.equal(await page.locator("#ctx-q").inputValue(), "check", "набір продовжується з того ж місця");
  assert.equal(await page.locator('[data-v="pick"]').count(), 1);
  assert.deepEqual(errors, []);
});

test("8: дві зміни тек поспіль ідуть по черзі; читання, що почалось до зміни, її не відкочує", async (t) => {
  const { open, repo, home, registry, errors } = await boot(t);
  const page = await open();
  await addFolder(page, repo);
  await addFolder(page, project(home, "second"));

  const first = gate();
  let posts = 0;
  const isContext = (u) => u.pathname === "/api/space-context";
  await page.route(isContext, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts += 1;
    if (posts === 1) await first.wait;
    return route.continue();
  });
  await click(page, "folder-remove", 0);
  await until(() => posts === 1, "перший запис затримано");
  await click(page, "folder-remove", 1);
  await page.waitForTimeout(400);
  assert.equal(posts, 1, "другий запис чекає на відповідь першого");
  first.open();
  await removes(page, 0);
  assert.equal(posts, 2);
  assert.deepEqual(registry().folders, []);
  await page.unroute(isContext);

  await addFolder(page, repo);
  const late = gate();
  let taken = false;
  let held = 0;
  let answered = 0;
  await page.route(isContext, async (route) => {
    if (route.request().method() !== "GET" || taken) return route.continue();
    taken = true;
    const response = await route.fetch();           // сервер відповів ДО видалення
    held += 1;                                      // лише тепер: видаляти можна, коли стара відповідь уже є
    await late.wait;
    await route.fulfill({ response });
    answered += 1;
  });
  await repaint(page);                              // повернення у вікно читає контекст
  await until(() => held === 1, "читання затримано");
  await click(page, "folder-remove", 0);
  await removes(page, 0);
  late.open();
  await until(() => answered === 1, "стара відповідь дійшла");
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[data-v="folder-remove"]').count(), 0, "стара відповідь не повернула теку");
  assert.deepEqual(errors, []);
});

test("9: інший простір і назад, поки летить збереження — без конфлікту з власним текстом і без втрати", async (t) => {
  const { open, agentsMd, errors } = await boot(t, { spaces: ["studio", "other"] });
  const page = await open();
  const held = gate();
  let posts = 0;
  await page.route((u) => u.pathname === "/api/space-instructions", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts += 1;
    if (posts === 1) await held.wait;
    return route.continue();
  });
  const pick = async (id) => {
    await page.click("#bar .space-chip");
    await page.click(`.dd--spaces [data-act="space"][data-val="${id}"]`);
    await page.waitForSelector(`#ctx-notes[data-space="${id}"]`, { timeout: 15000 });
  };
  await page.click("#ctx-notes");
  await page.keyboard.type("Для першого простору");
  await until(() => posts === 1, "збереження затримано");
  await pick("other");
  assert.equal(await page.locator("#ctx-notes").inputValue(), "", "чужий текст не перейшов у другий простір");
  await pick("studio");
  assert.equal(await page.locator("#ctx-notes").inputValue(), "Для першого простору");
  held.open();
  await status(page, "Збережено");
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-v="notes-keep"]').count(), 0, "власне збереження — не зміна ззовні");
  assert.match(agentsMd("studio"), /Для першого простору/);
  assert.doesNotMatch(agentsMd("other"), /Для першого простору/);
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.ctxDraft.studio")), null);
  assert.deepEqual(errors, []);
});

test("10: збереження не вдалося — після перезавантаження текст у полі, «Повторити» його зберігає", async (t) => {
  const { open, show, agentsMd, errors } = await boot(t);
  const page = await open();
  const failing = (u) => u.pathname === "/api/space-instructions";
  await page.route(failing, (route) => (route.request().method() === "POST"
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, code: "unwritable", error: "unwritable" }) })
    : route.continue()));
  await page.click("#ctx-notes");
  await page.keyboard.type("Незбережене");
  await status(page, "захищений від запису");
  await show(page);
  assert.equal(await page.locator("#ctx-notes").inputValue(), "Незбережене");
  await status(page, "захищений від запису");
  assert.doesNotMatch(agentsMd(), /Незбережене/);
  await page.unroute(failing);
  await click(page, "notes-retry");
  await status(page, "Збережено");
  assert.match(agentsMd(), /Незбережене/);
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.ctxDraft.studio")), null);
  assert.deepEqual(errors, []);
});

test("11: скіли не прочитались — Tab на «Повторити», Escape звідти вертає фокус на «Додати скіл»", async (t) => {
  const { open, repo, errors } = await boot(t);
  const page = await open();
  await addFolder(page, repo);     // у порожньому розділі «Додати скіл» нема: там «Знайти контекст» і «Додати теку»
  const skills = (u) => u.pathname === "/api/space-skills";
  await page.route(skills, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "x", code: "x" }) }));
  const inMenu = '#ctx-menu [data-v="pick-open"]';
  const openFailed = async () => {
    await click(page, "pick-open");
    await page.waitForSelector(inMenu);
    await page.waitForFunction(() => document.activeElement?.id === "ctx-q");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest("#ctx-menu") && document.activeElement.tagName), "BUTTON");
  };
  await openFailed();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#ctx-menu:popover-open"));
  assert.equal(await focused(page), "ctx:pick-open");
  assert.equal(await page.locator(".set-nav").count(), 1);
  await openFailed();
  await page.unroute(skills);
  await page.keyboard.press("Enter");
  await page.waitForSelector('#ctx-menu:popover-open [data-v="pick"]');
  assert.equal(await focused(page), "ctx-q");
  await page.keyboard.press("Escape");
  assert.equal(await focused(page), "ctx:pick-open");
  assert.deepEqual(errors, []);
});

test("12: 200 знаків у назві теки й найдовше імʼя скіла — 1280 без горизонтальної прокрутки", async (t) => {
  const { open, home, registry, errors } = await boot(t, { viewport: { width: 1280, height: 800 } });
  const page = await open();
  const dir = project(home, "f".repeat(200), LONG_SKILL);
  await addFolder(page, dir);
  const line = await page.evaluate(() => {
    const short = document.querySelector(".ctx-short");
    const rest = document.querySelector(".ctx-rest");
    return { cut: short.scrollWidth > short.clientWidth, oneLine: short.getBoundingClientRect().height < 24,
      restWhole: rest.getBoundingClientRect().right <= rest.closest(".set-row").getBoundingClientRect().right, title: short.title };
  });
  assert.deepEqual(line, { cut: true, oneLine: true, restWhole: true, title: dir }, "шлях — один рядок з трикрапкою, решта видна");
  await click(page, "pick-open");
  await page.waitForSelector('#ctx-menu:popover-open [data-v="pick"]');
  const menuFits = await page.evaluate(() => {
    const list = document.querySelector("#ctx-menu .ds-menu__list");
    const box = document.querySelector("#ctx-menu").getBoundingClientRect();
    return list.scrollWidth <= list.clientWidth + 1 && box.left >= 0 && box.right <= window.innerWidth;
  });
  assert.equal(menuFits, true, "меню");
  await page.fill("#ctx-q", LONG_SKILL);
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-v="skill-remove"]');
  await page.keyboard.press("Escape");
  assert.equal(registry().skills[0].name, LONG_SKILL);
  assert.equal(await fits(page), true, "розділ");
  assert.deepEqual(errors, []);
});
