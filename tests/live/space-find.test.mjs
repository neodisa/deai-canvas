/**
 * «Знайти контекст» — живе проведення: справжній сервер із вигаданою домівкою, справжній Chromium. Юніти доводять розмітку й
 * поводження; тут — те, що живе лише в браузері: відповідь сервера з диска, клік по рядку й виділення тексту, клавіатура, фокус,
 * поле інструкцій під час пошуку, найвужче вікно.
 *
 * ⛔ Теки проєктів лежать у `find-projects/`: у домівці прогону вже є `work/` із просторами, а диск не розрізняє регістр.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { VIEW, quietAgentsOffer, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 20300;
const PROJECTS = "find-projects";
const MOCKUP = () => "<!doctype html><html><body><h1>Макет</h1></body></html>";
/* ⛔ Змінні середовища прогону, якими агенти переносять свої теки, перекрили б тимчасовий HOME: сервер читав би справжні дані. */
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const skill = (root, name) => {
  mkdirSync(path.join(root, ".claude", "skills", name), { recursive: true });
  writeFileSync(path.join(root, ".claude", "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: Checks the work\n---\n`);
};

/** `repos` — `[{ rel, claude, skills, today }]`: теки під `find-projects/`, записані в `~/.claude.json`. */
async function boot(t, { repos = [{ rel: "demo-repo", today: true }], mine = [], viewport = VIEW } = {}) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, { portBase: PORT_BASE, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
    env: CLEAN });
  t.after(() => stop(server.child));
  for (const name of mine) skill(server.home, name);
  const dirs = repos.map(({ rel, claude = "x".repeat(8000), skills = [], today = false }) => {
    const dir = path.join(server.home, PROJECTS, rel);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "CLAUDE.md"), claude);
    for (const name of skills) skill(dir, name);
    if (today) {                                             // «сьогодні»: теку відмічено наперед
      const sessions = path.join(server.home, ".claude", "projects", dir.replace(/[^A-Za-z0-9]/g, "-"));
      mkdirSync(sessions, { recursive: true });
      writeFileSync(path.join(sessions, "a.jsonl"), "x");
    }
    return dir;
  });
  writeFileSync(path.join(server.home, ".claude.json"), JSON.stringify({ projects: Object.fromEntries(dirs.map((d) => [d, {}])) }));
  const context = await browser.newContext({ viewport });
  t.after(() => context.close());
  await quietAgentsOffer(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  if (!(await page.locator(".set-nav").count())) await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="ctx"]');
  await page.waitForSelector('[data-v="find"]', { timeout: 15000 });
  const entry = () => JSON.parse(readFileSync(path.join(server.deaiHome, "spaces.json"), "utf8")).spaces[0];
  const added = () => (entry().context?.folders ?? []).map((p) => path.basename(p));
  const agentsMd = () => { const f = path.join(entry().path, "AGENTS.md"); return existsSync(f) ? readFileSync(f, "utf8") : ""; };
  return { page, dirs, errors, added, entry, agentsMd };
}

const find = async (page) => {
  await page.click('[data-v="find"]');
  await page.waitForSelector("#ctx-f0");
};
/* За назвою рядка, а не за всім текстом: імʼя теки є і в рядках її скілів. */
const row = (page, name) => page.locator(".ctx-found").filter({ has: page.locator(".set-row-t", { hasText: new RegExp(`^${name}$`) }) });
const box = (page, text) => row(page, text).locator(".ctx-box");
const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a?.id || a?.dataset?.v || a?.tagName;
});
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const until = async (check, what) => {
  for (let i = 0; i < 300; i += 1) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail(`не дочекались: ${what}`);
};

test("1: відповідь сервера зі справжніх тек; тека, що зникла до «Додати вибране», названа, решта додається другим натисканням", async (t) => {
  const { page, dirs, added, entry, errors } = await boot(t, {
    repos: [{ rel: "demo-repo", claude: "Use `repo-check` and mine-kit.\n", skills: ["repo-check"], today: true }, { rel: "vanishing-repo", today: true }],
    mine: ["mine-kit"],
  });
  const answer = page.waitForResponse((r) => r.url().includes("/api/space-find"));
  await find(page);
  const got = await (await answer).json();
  assert.deepEqual([got.ok, got.seen, got.slow], [true, 2, 0]);
  const byName = Object.fromEntries(got.folders.map((f) => [f.name, f]));
  assert.deepEqual(Object.keys(byName).sort(), ["demo-repo", "vanishing-repo"]);
  assert.deepEqual([byName["demo-repo"].short, byName["demo-repo"].claudeMd, byName["demo-repo"].skills, byName["demo-repo"].tick],
    [`~/${PROJECTS}/demo-repo`, true, 1, true]);
  assert.deepEqual(got.skills.map((s) => [s.name, s.tick]).sort(), [["mine-kit", true], ["repo-check", true]]);
  assert.equal(await page.getByRole("checkbox", { name: new RegExp(`demo-repo ~/${PROJECTS}/demo-repo`) }).count(), 1, "назва позначки — імʼя й шлях");
  rmSync(dirs[1], { recursive: true, force: true });
  await page.click('[data-v="add-picked"]');
  await page.waitForSelector(".ctx-found .ctx-err");
  assert.equal(await row(page, "vanishing-repo").locator(".ctx-err").textContent(), "Теки нема");
  assert.equal(await box(page, "vanishing-repo").isChecked(), false);
  assert.equal(await box(page, "demo-repo").isChecked(), true);
  assert.deepEqual(added(), [], "нічого не записано");
  await page.click('[data-v="add-picked"]');
  await page.waitForSelector('[data-v="folder-remove"]');
  assert.deepEqual(added(), ["demo-repo"]);
  assert.deepEqual((entry().context.skills ?? []).map((s) => s.name).sort(), ["mine-kit", "repo-check"]);
  assert.deepEqual(errors, []);
});

test("2: клік по будь-якому місцю рядка перемикає; виділення тексту — ні", async (t) => {
  const { page, errors } = await boot(t);
  await find(page);
  const it = box(page, "demo-repo");
  assert.equal(await it.isChecked(), true);
  const parts = [".set-row-t", ".ctx-short", ".fr-ic", "[id$='-why']", "[id$='-w']"];
  for (const [i, part] of parts.entries()) {
    await row(page, "demo-repo").locator(part).click();
    assert.equal(await it.isChecked(), i % 2 === 1, part);
    assert.equal(await focused(page), "ctx-f0", part);
  }
  const before = await it.isChecked();
  const b = await row(page, "demo-repo").locator(".ctx-short").boundingBox();
  await page.mouse.move(b.x + 1, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.ok((await page.evaluate(() => String(getSelection()))).length > 0, "текст виділено");
  assert.equal(await it.isChecked(), before);
  assert.deepEqual(errors, []);
});

test("3: лише клавіатурою — від кнопки до «Додати вибране»; Escape скасовує", async (t) => {
  const { page, added, errors } = await boot(t, { repos: [{ rel: "demo-repo", skills: ["repo-check"], today: true }] });
  await page.locator('[data-v="find"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "ctx-f0");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.dataset?.v === "find");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "ctx-f0");
  await page.keyboard.press("Space");
  assert.equal(await page.locator("#ctx-f0").isChecked(), false);
  assert.equal(await focused(page), "ctx-f0");
  await page.keyboard.press("Space");
  assert.equal(await page.locator("#ctx-f0").isChecked(), true);
  const seen = [];
  for (let i = 0; i < 10 && seen.at(-1) !== "add-picked"; i += 1) {
    await page.keyboard.press("Tab");
    seen.push(await focused(page));
  }
  assert.deepEqual(seen, ["ctx-s0", "find-cancel", "add-picked"]);
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-v="folder-remove"]');
  await page.waitForFunction(() => document.activeElement?.dataset?.v === "find");
  assert.deepEqual(added(), ["demo-repo"]);
  assert.deepEqual(errors, []);
});

test("4: інструкції, які набирають, поки йде пошук: те саме поле, фокус і текст на місці", async (t) => {
  const { page, agentsMd, errors } = await boot(t);
  let release;
  const held = new Promise((done) => { release = done; });
  await page.route("**/api/space-find*", async (route) => { await held; await route.continue(); });
  await page.click('[data-v="find"]');
  await page.locator('[data-ctx="main"]').getByText("Шукаю контекст").waitFor();   // не прихований вузол оголошень
  await page.click("#ctx-notes");
  await page.evaluate(() => { document.querySelector("#ctx-notes").dataset.same = "1"; });
  await page.keyboard.type("Пишу, поки шукає");
  release();
  await page.waitForSelector("#ctx-f0");
  assert.equal(await focused(page), "ctx-notes", "фокус не забрано");
  await page.keyboard.type(" — і далі");
  assert.equal(await page.locator("#ctx-notes").inputValue(), "Пишу, поки шукає — і далі");
  assert.equal(await page.locator("#ctx-notes").getAttribute("data-same"), "1", "поле не перемальовано");
  await until(() => agentsMd().includes("Пишу, поки шукає — і далі"), "AGENTS.md");
  assert.equal(await page.locator("#ctx-f0").count(), 1, "знайдене лишилось після збереження");
  assert.deepEqual(errors, []);
});

test("5: 760 px із довгими назвами й шляхами: без горизонтальної прокрутки, стан видно, кнопка на місці", async (t) => {
  const long = `long-${"n".repeat(120)}`;
  const longSkill = `s${"k".repeat(79)}`;
  const { page, errors } = await boot(t, { repos: [{ rel: `${"deep-".repeat(20)}/${long}`, skills: [longSkill] }], viewport: { width: 760, height: 800 } });
  await find(page);
  assert.equal(await noSideScroll(page), true);
  /* Прокручується не сторінка, а її контейнер: міряємо той, у якому лежать рядки. */
  const scroller = () => page.locator(".ctx-found").first().evaluate((node) => {
    let el = node.parentElement;
    while (el && !(/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight)) el = el.parentElement;
    el ??= document.scrollingElement;
    return { wide: el.scrollWidth - el.clientWidth };
  });
  assert.deepEqual(await scroller(), { wide: 0 });
  const inside = async (locator, what) => {
    await locator.scrollIntoViewIfNeeded();
    const b = await locator.boundingBox();
    assert.ok(b && b.width > 0 && b.x >= 0 && b.x + b.width <= 760 && b.y >= 0 && b.y + b.height <= 800, `${what}: ${JSON.stringify(b)}`);
  };
  await inside(page.locator(".ctx-found .ctx-rest").first(), "«CLAUDE.md · 1 скіл»");
  await inside(page.locator("#ctx-f0"), "позначка теки");
  await page.locator('.ctx-found[data-id="f:0"] .fr-ic').click();
  await inside(page.locator('[data-v="add-picked"]'), "«Додати вибране»");
  await page.click('[data-v="add-picked"]');
  await page.waitForSelector('[data-v="folder-remove"]');
  assert.equal(await noSideScroll(page), true);
  assert.deepEqual(errors, []);
});

test("6: нічого не записано — сказано, і можна шукати ще раз, додати теку чи скіл", async (t) => {
  const { page, errors } = await boot(t, { repos: [] });
  await page.click('[data-v="find"]');
  await page.waitForSelector(".ctx-empty >> text=не знайдено");
  assert.equal(await page.locator('[data-v="find"]').count(), 1);
  await page.click('[data-v="pick-open"]');
  await page.waitForSelector("#ctx-menu:popover-open");
  await page.keyboard.press("Escape");
  await page.click('[data-v="folder-open"]');
  await page.waitForSelector("#ctx-path");
  assert.deepEqual(errors, []);
});

test("7: клік мишею по самій позначці перемикає один раз", async (t) => {
  const { page, errors } = await boot(t);
  await find(page);
  const it = page.locator("#ctx-f0");
  for (const want of [false, true, false]) {
    await it.click();
    assert.equal(await it.isChecked(), want);
  }
  assert.deepEqual(errors, []);
});

test("8: клік по вимкненому рядку нічого не міняє; по відмовленому — відмічає знову й знімає відмову", async (t) => {
  /* Одинадцять тек «за сьогодні» на десять місць: одна лишається вимкненою. */
  const { page, dirs, errors } = await boot(t, { repos: Array.from({ length: 11 }, (_, i) => ({ rel: `repo-${String(i).padStart(2, "0")}`, today: true })) });
  await find(page);
  const off = page.locator(".ctx-found--off");
  assert.equal(await off.count(), 1);
  const sum = await page.locator('[data-v="add-picked"]').textContent();
  await off.locator(".set-row-t").click();
  assert.equal(await off.locator(".ctx-box").isChecked(), false);
  assert.equal(await page.locator('[data-v="add-picked"]').textContent(), sum);
  rmSync(dirs[0], { recursive: true, force: true });
  await page.click('[data-v="add-picked"]');
  await page.waitForSelector(".ctx-found .ctx-err");
  const refused = row(page, "repo-00");
  assert.equal(await refused.locator(".ctx-box").isChecked(), false);
  await refused.locator(".set-row-t").click();
  assert.equal(await refused.locator(".ctx-box").isChecked(), true);
  assert.equal(await refused.locator(".ctx-err").count(), 0);
  assert.deepEqual(errors, []);
});

test("9: контекст змінили в іншому вікні, поки відкрито знайдене: додане зникає з переліку", async (t) => {
  const { page, dirs, added, errors } = await boot(t, { repos: [{ rel: "demo-repo", today: true }, { rel: "other-repo", today: true }] });
  await find(page);
  const second = await page.context().newPage();
  await second.goto(page.url());
  await waitBarReady(second, 15000);
  /* Адреса вже з `h=settings`: вікно відкриває налаштування саме, за мить після шапки. Кнопка тут лише закрила б їх. */
  await second.click('.set-nav [data-v="ctx"]');
  await second.click('[data-v="folder-open"]');
  await second.fill("#ctx-path", dirs[1]);
  await second.press("#ctx-path", "Enter");
  await second.waitForSelector('[data-v="folder-remove"]');
  assert.deepEqual(added(), ["other-repo"]);
  await page.bringToFront();
  await until(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));       // повернення у вікно перечитує контекст
    return (await row(page, "other-repo").count()) === 0;
  }, "рядок доданої теки зник");
  assert.equal(await row(page, "demo-repo").count(), 1);
  assert.match(await page.locator('[data-v="add-picked"]').textContent(), /· 1$/);
  assert.deepEqual(errors, []);
});

/* Чи видно елемент людині: у вікні й нічим не накритий (шапка застосунку лежить поверх прокрутки). */
const seen = (locator) => locator.evaluate((node) => {
  const b = node.getBoundingClientRect();
  const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
  return !!top && (node === top || node.contains(top));
});

test("10: відмовлений рядок сам стає на очі — фокус, причина, рядок посередині; тривога не ширша за перелік", async (t) => {
  const skills = Array.from({ length: 12 }, (_, i) => `kit-${String(i).padStart(2, "0")}`);
  const { page, dirs, errors } = await boot(t, { repos: [{ rel: "aaa-gone", today: true }, { rel: "bbb-kit", today: true, skills }] });
  await find(page);
  rmSync(dirs[0], { recursive: true, force: true });
  await page.locator('[data-v="add-picked"]').focus();           // перелік прокручено донизу, рядок лишився над вікном
  assert.equal(await seen(page.locator("#ctx-f0")), false, "інакше випадок нічого не доводить");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".ctx-found .ctx-err");
  await until(() => seen(page.locator(".ctx-found .ctx-err")), "причину видно");
  assert.equal(await seen(page.locator("#ctx-f0")), true);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "ctx-f0");
  const b = await row(page, "aaa-gone").boundingBox();
  assert.ok(Math.abs(b.y + b.height / 2 - VIEW.height / 2) < 150, `рядок посередині: ${JSON.stringify(b)}`);
  const right = (s) => page.locator(s).first().evaluate((node) => Math.round(node.getBoundingClientRect().right));
  assert.equal(await right('[data-ctx="main"] [role="alert"]'), await right('[data-ctx="main"] .set-rows'));
  assert.deepEqual(errors, []);
});

test("11: рядок на межі каже чому — «10 / 10» стоїть у назві групи, і позначка описана ним", async (t) => {
  const { page, errors } = await boot(t, { repos: Array.from({ length: 11 }, (_, i) => ({ rel: `repo-${String(i).padStart(2, "0")}`, today: true })) });
  await find(page);
  const why = await page.locator(".ctx-found--off .ctx-box").evaluate((box) => (box.getAttribute("aria-describedby") ?? "").split(" ")
    .map((id) => document.getElementById(id)).filter((n) => n?.closest(".ctx-grp")).map((n) => n.textContent));
  assert.deepEqual(why, ["10 / 10"]);
  assert.equal((await page.locator('[data-ctx="rows"]').textContent()).split("10 / 10").length, 2, "число стоїть раз, не окремим рядком");
  assert.deepEqual(errors, []);
});

test("12: поки додаємо, фокус лишається на кнопці, друге натискання нічого не шле; сказано «Додаю…» і що додано", async (t) => {
  const { page, added, errors } = await boot(t);
  await find(page);
  let release;
  const held = new Promise((r) => { release = r; });
  let posts = 0;
  await page.route("**/api/space-context", async (route) => {
    if (route.request().method() === "POST") { posts += 1; await held; }
    await route.continue();
  });
  const at = () => page.evaluate(() => { const a = document.activeElement; return [a?.dataset?.v ?? a?.tagName, a?.getAttribute("aria-disabled"), a?.disabled ?? null]; });
  const said = () => page.locator('[data-ctx="said"]').textContent();
  await page.locator('[data-v="add-picked"]').focus();
  await page.keyboard.press("Enter");
  await until(() => posts === 1, "запит пішов");
  assert.deepEqual(await at(), ["add-picked", "true", false]);
  assert.equal(await said(), "Додаю…");
  await page.keyboard.press("Enter");
  release();
  await page.waitForSelector('[data-v="folder-remove"]');
  await until(async () => (await said()) === "Додано: 1 тека · 0 скілів", "сказано, що додано");
  assert.equal((await at())[0], "find");
  assert.deepEqual([posts, added()], [1, ["demo-repo"]]);
  assert.deepEqual(errors, []);
});
