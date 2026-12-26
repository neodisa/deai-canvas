/**
 * «Хуки» і «Скіли» в режимі агента (A5, спека A3a): розділ «Режим агента» в налаштуваннях і те, що справді доходить до ПІДРОБНОГО `claude` чату (прапори процесу й рядки ходів).
 * Тимчасові `HOME` і `DEAI_HOME` (налаштування «дизайнера» лягають у цей тимчасовий `HOME`), порти 44000+, жодного справжнього `claude` і мережі. Файл закінчується `guardRealDeai()`.
 *   1 розділ: частини «Хуки» і «Скіли», сегмент, список «Усі» з позначкою «Канвас», прапорець скіла, пошук не перемальовує поле
 *   2 «Усі» й скіли → новий чат: у прапорах нема `--settings`, а першим блоком ходу — рядок скілів (не в системному промпті); зміна між ходами доходить до наступного ходу без нового процесу
 *   3 типово: хуки вимкнено (`--settings`), рядка скілів нема
 *   4 власний агент: хук-онук фальшивого `claude` б'є по `/api/autosync` і по маршруту удару — це «власний агент», а не зовнішній
 *   6 скіли не вміщуються в рядок: відмова `skills-full`, перемикач не перекидається, короткий тост
 *   7 останній виграє: два швидкі кліки, читання посеред запису, запізніле читання
 *   5 стани: «Читаю…» поки відповіді нема; збій читання — «Не вдалося прочитати» і «Повторити», після чого розділ з'являється
 *   11 застаріла вкладка: інша вкладка вимкнула хуки, а клік по скілу в старій їх не вмикає знову
 *   10 довгі слова без пробілів (імʼя й опис скіла, id плагіна, команда хука) не розпирають сторінку налаштувань ні на 1280, ні на 900, ні на 380 пікселів
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { VIEW, guardRealDeai, quietAgentsOffer, stop, waitBarReady } from "./_spaces-kit.mjs";
import { ROOT, FAKE, MOCKUP, boot as bootKit, field, openInside, send, P } from "./_agent-kit.mjs";
import { startServer } from "./fixture.mjs";

const SECTION_PORT_BASE = 44000;
const CHAT_PORT_BASE = 44100;
const DEFAULT_PORT_BASE = 44200;
const OWN_PORT_BASE = 44300;
const STATES_PORT_BASE = 44400;
const FULL_PORT_BASE = 44500;
const RACE_PORT_BASE = 44600;
const FAIL_PORT_BASE = 44700;
const SWITCH_PORT_BASE = 44800;
const LONG_PORT_BASE = 44900;
const STALE_PORT_BASE = 43900;                                          // смуга 44000–44999 вичерпана (десять баз); 43900 вільна: A4 закінчується на 43199

const UK = DICT.uk;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Упізнавання власного агента працює через `lsof` і `ps`; без них воно мовчки вимкнено, і тест 4 нічого б не перевіряв. */
const HAS_LSOF = ["/usr/sbin/lsof", "/usr/bin/lsof", "/sbin/lsof", "/bin/lsof"].some((p) => existsSync(p)) && ["/bin/ps", "/usr/bin/ps"].some((p) => existsSync(p));     // ті самі фіксовані місця, що в `own_agent`: PATH тут не дивимось
/** Фальшивий `claude` із журналом: сценарій (назва з `SCENARIOS` чи `hook_calls` простору `space`) і `--log` лежать у тимчасовій теці; `DEAI_AGENT_CLAUDE_CMD` — початок команди, прапори `claude` дописує бігун. */
function claude(name, space = "studio") {
  const dir = mkdtempSync(path.join(tmpdir(), "dc-beh-"));
  const log = path.join(dir, "fake.log");
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; "
    + "sc = s.hook_calls(sys.argv[4]) if sys.argv[3] == 'hook_calls' else sys.argv[3]; "
    + "print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sc), sys.argv[5])))";
  const cmd = execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, name, space, log], { encoding: "utf8" }).trim();
  return { log, env: { DEAI_AGENT_CLAUDE_CMD: cmd } };
}
const logRows = (log) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Рядки журналу підробного `claude`. */
const logOf = (log, kind) => logRows(log).filter((r) => r.kind === kind).map((r) => r.msg);
/** Тексти блоків `n`-го рядка користувача, який дістав `claude` (`null`, коли такого рядка ще нема). */
const turnBlocks = (log, n = 0) => { const m = logOf(log, "user")[n]; return m ? JSON.parse(m).message.content.filter((x) => x.type === "text").map((x) => x.text) : null; };
const flagOf = (argv, name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
/** Прапори запуску без сталого правила «спитай про відповідь і закриття»: воно є в кожній розмові, і його перевіряють Python-тести. Лише рівно воно. */
function withoutStandingRule(argv) {
  const i = argv.indexOf("--settings") + 1;
  if (!i) return argv;
  const { permissions = {}, ...rest } = JSON.parse(argv[i]);
  const { ask, ...rules } = permissions;
  assert.deepEqual(ask, ["mcp__deai__comment_reply", "mcp__deai__comment_resolve"], "стале правило розмови");
  const said = Object.keys(rules).length ? { ...rest, permissions: rules } : rest;
  return Object.keys(said).length ? argv.map((x, n) => (n === i ? JSON.stringify(said) : x)) : argv.filter((_, n) => n !== i && n !== i - 1);
}
/** Чекає умову й ПАДАЄ з власним повідомленням, коли її нема за `ms`: тихого «проскоку» нема (крок опитування 100 мс — це частота перевірки, не очікування). */
const waitFor = async (pred, what, ms = 20000) => {
  const until = Date.now() + ms;
  while (!pred()) { if (Date.now() > until) throw new Error(`timeout: ${what}`); await sleep(100); }
};
/** Дати сторінці домалювати: два кадри поспіль. */
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const put = (file, data) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data)); };
const skill = (home, name, desc) => put(path.join(home, ".claude", "skills", name, "SKILL.md"), `---\ndescription: ${desc}\n---\n`);
const seed = (server) => {
  skill(server.home, "alpha", "Alpha does things");
  skill(server.home, "beta", "Beta does other things");
  skill(server.home, "gamma", "Gamma about Figma");
  const port = new URL(server.url).port;
  put(path.join(server.home, ".claude", "settings.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: `curl -s http://localhost:${port}/api/autosync` }] }],
    SessionStart: [{ hooks: [{ type: "command", command: "echo hello" }] }] } });
};
const boot = (t, base, scenario, env = {}) => bootKit(browser, t, base, scenario, ["t1"], env);
/** Два простори (`a` і `b`) в одному ізольованому канвасі: сторінка відкрита, `boot` з набору має лише один простір. */
async function bootTwo(t, base, scenario) {
  const server = await startServer(null, {
    portBase: base, env: { DEAI_AGENT_CLAUDE_CMD: FAKE(scenario) },
    spaces: [{ name: "Alpha", id: "a", color: "space-2", tasks: {} }, { name: "Beta", id: "b", color: "space-3", tasks: {} }],
  });
  t.after(() => stop(server.child));
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  await quietAgentsOffer(context);
  const page = await context.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  return { server, page };
}
const openAgentSection = async (page) => {
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForSelector('[data-agb="hooks"] .ds-seg, [data-agb="hooks"] [data-agb-state]');
};
const SEC = '[data-agb="skills"]';
const rowsOf = (page) => page.locator(`${SEC} [data-agb-skill]`);
const order = (page) => page.$$eval(`${SEC} [data-agb-skill]`, (els) => els.map((e) => e.dataset.agbSkill));
// `route.fetch()` ходить з боку Node і не шле `Sec-Fetch-Site`, яке охоронець `/api/agent/*` вимагає (`same-origin`): без цього повторений запит дістає 403 `foreign-origin`.
const sameOrigin = (route) => ({ headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" } });
const getBehaviour = (page, space = "studio") => page.evaluate(async (s) => {
  const r = await fetch(`/api/agent/behaviour?space=${s}`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
  return r.json();
}, space);
const postBehaviour = (page, body) => page.evaluate(async (b) => {
  const r = await fetch("/api/agent/behaviour", { method: "POST", headers: { "Content-Type": "application/json", "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" }, body: JSON.stringify(b) });
  return r.json();
}, { space: "studio", ...body });

test("1 розділ: «Хуки» і «Скіли», сегмент, «Усі» з позначкою «Канвас», прапорець, пошук", async (t) => {
  const { server, page } = await boot(t, SECTION_PORT_BASE, "turn_text");
  seed(server);
  await openAgentSection(page);
  assert.equal((await page.locator('[data-agb="hooks"] h2.sub').textContent()).trim(), UK.agbHooks);        // текст у DOM; «ХУКИ» — лише стиль
  assert.equal((await page.locator(`${SEC} h2.sub`).textContent()).trim(), UK.agbSkills);
  assert.equal(await page.locator('[data-agb="hooks"] .ds-seg__item[aria-checked="true"]').innerText(), UK.agbHooksOff);
  assert.equal(await page.locator('[data-agb="hooks"] .set-row').count(), 0, "«Вимкнені»: списку нема");
  assert.deepEqual(await order(page), ["alpha", "beta", "gamma"]);
  // «Усі»: що запуститься, «Канвас» біля хука, що б'є по API цього канваса
  await page.locator('[data-agb="hooks"] .ds-seg__item[data-value="all"]').click();
  await page.waitForSelector('[data-agb="hooks"] .set-row');
  assert.equal(await page.locator('[data-agb="hooks"] .set-row').count(), 2);
  assert.equal(await page.locator('[data-agb="hooks"] .ds-badge', { hasText: UK.agbCanvas }).count(), 1);
  assert.equal(await page.locator('[data-agb="hooks"] [data-tip]').first().getAttribute("data-tip"), UK.agbCanvasTip);
  assert.equal((await getBehaviour(page)).hooks, "all", "вибір записано на сервері");
  // прапорець: скіл стає увімкненим, іде нагору, число в заголовку
  await page.locator(`${SEC} [data-agb-skill="gamma"]`).click();
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [data-agb-skill]')?.dataset.agbSkill === "gamma");
  assert.deepEqual(await order(page), ["gamma", "alpha", "beta"]);
  assert.equal(await page.locator(`${SEC} [data-agb-skill="gamma"]`).getAttribute("aria-checked"), "true");
  assert.equal(await page.locator(`${SEC} h2.sub .ds-badge`).innerText(), "1");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.agbSkill), "gamma", "фокус лишився на тому ж прапорці");
  assert.deepEqual((await getBehaviour(page)).skills, ["gamma"]);
  // клавіатура: пробіл знімає
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="skills"] [aria-checked="true"]').length === 0);
  // пошук: за описом, без перемальовки поля
  await page.evaluate(() => { window.__q = document.getElementById("agb-q"); });
  await page.locator("#agb-q").pressSequentially("figma");
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="skills"] [data-agb-skill]').length === 1);
  assert.deepEqual(await order(page), ["gamma"]);
  assert.equal(await page.evaluate(() => document.getElementById("agb-q") === window.__q && document.activeElement === window.__q), true, "поле те саме й у фокусі");
  await page.locator("#agb-q").fill("nothing like this");
  assert.equal(await rowsOf(page).count(), 0);
  assert.equal(await page.locator(`${SEC} [data-agb-state="empty"]`).innerText(), UK.filterNone, "порожній пошук каже про це, а не мовчить");
  // сегмент після повної перемальовки сторінки (інший розділ і назад): ручки сегмента ожили знову
  await page.click('.set-nav [data-v="app"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForSelector('[data-agb="hooks"] .ds-seg');
  assert.equal(await page.locator('[data-agb="hooks"] .set-row').count(), 2, "вибір «Усі» пережив перехід між розділами");
  // сегмент назад: «Вимкнені»
  await page.locator('[data-agb="hooks"] .ds-seg__item[data-value="off"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="hooks"] .set-row').length === 0);
  assert.deepEqual(page.__errors, []);
});

/** Крок 6: після тексту дизайнера йде ще рядок екрана (вид і сторінка); тут мова про скіли, тож він відкладається. */
const SCREEN = "The screen the designer had open when sending this";

/** Писати команді — завжди через дозвіл дизайнера, навіть де його власні правила відповіли б самі (крок 7). */
const ASK_TEAM = { permissions: { ask: ["mcp__deai__comment_reply", "mcp__deai__comment_resolve"] } };

test("2 «Усі» й скіли: у прапорах нового чату нема вимкнення хуків, рядок скілів — першим блоком ходу, не в системному промпті; зміна доходить до наступного ходу того ж процесу", async (t) => {
  const a = claude("turn_text");
  const { server, page } = await boot(t, CHAT_PORT_BASE, null, a.env);
  seed(server);
  await openAgentSection(page);
  await page.locator('[data-agb="hooks"] .ds-seg__item[data-value="all"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="hooks"] .set-row').length > 0);
  await page.locator(`${SEC} [data-agb-skill="beta"]`).click();
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [aria-checked="true"]'));
  await page.locator(`${SEC} [data-agb-skill="alpha"]`).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="skills"] [aria-checked="true"]').length === 2);
  await page.click('[data-act="settings"]');                                          // вийти з налаштувань
  await openInside(page);
  await field(page).fill("go");
  await send(page).click();
  await waitFor(() => logOf(a.log, "argv").length && turnBlocks(a.log), "the fake claude started and received the first turn");
  const [argv] = logOf(a.log, "argv").map(withoutStandingRule);
  assert.ok(argv, "процес `claude` стартував");
  assert.equal(flagOf(argv, "--settings"), JSON.stringify(ASK_TEAM), "про хуки — ні слова: лише правило «питати» для команди");
  assert.doesNotMatch(argv.join(" "), /disableAllHooks/);
  assert.deepEqual(turnBlocks(a.log).filter((x) => !x.startsWith(SCREEN)), ["Use these skills for this work: beta, alpha.", "go"], "рядок скілів — перший блок ходу, у порядку вмикання");
  const system = flagOf(argv, "--append-system-prompt");
  assert.match(system, /Deai Canvas agent mode/);
  assert.doesNotMatch(system, /Use these skills/, "системний промпт записується раз на розмову: рядка скілів у ньому нема");
  // зміна між ходами: скіли вимкнено, поки процес живий; наступний хід іде без рядка й без нового процесу
  await page.waitForFunction(() => !document.querySelector('[data-agm-act="stop"]'), null, { timeout: 20000 });
  assert.deepEqual((await postBehaviour(page, { skills: [] })).skills, []);
  await field(page).fill("again");
  await send(page).click();
  await waitFor(() => turnBlocks(a.log, 1), "the second turn reached the same fake claude");
  assert.deepEqual(turnBlocks(a.log, 1).filter((x) => !x.startsWith(SCREEN)), ["again"], "зміна дійшла до наступного ходу");
  assert.equal(logOf(a.log, "argv").length, 1, "процес не перезапускався");
  assert.deepEqual(page.__errors, []);
});

test("3 типово: хуки вимкнено, рядка скілів нема", async (t) => {
  const a = claude("turn_text");
  const { server, page } = await boot(t, DEFAULT_PORT_BASE, null, a.env);
  seed(server);
  await openInside(page);
  await field(page).fill("go");
  await send(page).click();
  await waitFor(() => logOf(a.log, "argv").length && turnBlocks(a.log), "the fake claude started and received the turn");
  const [argv] = logOf(a.log, "argv").map(withoutStandingRule);
  assert.ok(argv);
  assert.equal(flagOf(argv, "--settings"), JSON.stringify({ disableAllHooks: true, ...ASK_TEAM }));
  assert.deepEqual(turnBlocks(a.log).filter((x) => !x.startsWith(SCREEN)), ["go"], "ні рядка скілів, ні чогось ще перед текстом дизайнера");
  assert.doesNotMatch(flagOf(argv, "--append-system-prompt"), /Use these skills/);
  assert.deepEqual(page.__errors, []);
});

test("4 власний агент: хук-онук `claude` не стає зовнішнім агентом, а його autosync не б'є по задачі на екрані", { skip: HAS_LSOF ? false : "needs lsof and ps" }, async (t) => {
  const a = claude("hook_calls", "studio");
  const { server, page } = await boot(t, OWN_PORT_BASE, null, a.env);
  await openInside(page);
  await field(page).fill("go");
  await send(page).click();
  await waitFor(() => logOf(a.log, "http").length >= 2, "both hook calls of the grandchild were answered", 30000);
  const by = Object.fromEntries(logOf(a.log, "http").map((h) => [h.tag, h]));
  assert.equal(by.autosync.status, 200);
  assert.equal(JSON.parse(by.autosync.body).reason, "own-agent", `autosync власного агента впізнано; відповідь: ${by.autosync.body}`);     // тіло в повідомленні: за ним видно, чи впізнано (`own`) і чи ішов хід
  assert.equal(by.beat.status, 200);
  await page.waitForFunction(() => !document.querySelector('[data-agm-act="stop"]'), null, { timeout: 20000 });
  const batch = await page.evaluate(async () => (await fetch("/t/t1/api/agent/batch", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json());
  assert.equal(batch.external, false, "удар хука власного агента не світить «зовнішній агент»");
  assert.deepEqual(page.__errors, []);
});

test("5 стани: «Читаю…» поки відповіді нема; після збою — «Не вдалося прочитати» і «Повторити»", async (t) => {
  const { server, page } = await boot(t, STATES_PORT_BASE, "turn_text");
  seed(server);
  let release = null;
  const held = new Promise((r) => { release = r; });
  let mode = "hold";
  await page.route("**/api/agent/behaviour?*", async (route) => {
    if (mode === "hold") { await held; }
    if (mode === "fail") { await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "process" }) }); return; }
    await route.continue();
  });
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForSelector('[data-agb="hooks"] [data-agb-state="loading"]');
  assert.equal(await page.locator('[data-agb="hooks"] [data-agb-state="loading"]').innerText(), UK.agbLoading);
  assert.equal(await page.locator('[data-agb="hooks"] .ds-seg').count(), 0);
  mode = "fail";
  release();
  await page.waitForSelector('[data-agb="hooks"] [data-agb-state="failed"]');
  assert.equal(await page.locator('[data-agb="hooks"] [data-agb-state="failed"] .agb-state-t').innerText(), UK.agbFailed);
  mode = "pass";
  await page.locator('[data-agb="hooks"] [data-th="agb"][data-v="retry"]').click();
  await page.waitForSelector('[data-agb="hooks"] .ds-seg');
  assert.equal(await rowsOf(page).count(), 3);
  assert.deepEqual(page.__errors, []);
});

test("6 скіли не вміщуються в рядок: перемикач не перекидається, короткий тост, на сервері лишається попередній вибір", async (t) => {
  const { server, page } = await boot(t, FULL_PORT_BASE, "turn_text");
  const names = [1, 2, 3, 4].map((n) => `long${n}-` + "z".repeat(70));             // три таких імені вміщуються в 300 знаків рядка, четверте — ні
  for (const n of names) skill(server.home, n, "d");
  await openAgentSection(page);
  const checked = (n) => page.locator(`${SEC} [data-agb-skill="${n}"]`).getAttribute("aria-checked");
  for (const n of names.slice(0, 3)) {
    await page.locator(`${SEC} [data-agb-skill="${n}"]`).click();
    await page.waitForFunction((x) => document.querySelector(`[data-agb="skills"] [data-agb-skill="${x}"]`)?.getAttribute("aria-checked") === "true", n);
  }
  await page.locator(`${SEC} [data-agb-skill="${names[3]}"]`).click();
  await page.getByText(UK.agbSkillsFull).waitFor({ timeout: 8000 });                // короткий людський тост, не сирий код
  assert.equal(await checked(names[3]), "false", "відмовлений перемикач не перекинувся");
  assert.equal(await checked(names[0]), "true");
  assert.deepEqual((await getBehaviour(page)).skills, names.slice(0, 3), "на сервері лишився попередній вибір");
  assert.deepEqual(page.__errors, []);
});

test("7 останній виграє: два швидкі кліки обидва лягають, читання посеред запису й запізніле читання його не скасовують", async (t) => {
  const { server, page } = await boot(t, RACE_PORT_BASE, "turn_text");
  seed(server);
  await openAgentSection(page);
  let postDelay = 0;                                                                // навмисна затримка запису: перший запис ще летить, коли приходить другий клік (вона ж — єдиний `sleep` тут: це вада, яку ми вносимо, а не очікування)
  let hold = null;                                                                  // `{gate, used}`: перше читання після цього тримається, поки тест не відкриє `gate`
  const net = { open: 0, gets: 0 };                                                 // запити до маршруту, що летять зараз, і скільки читань почалося
  await page.route((u) => u.pathname === "/api/agent/behaviour", async (route) => {
    const method = route.request().method();
    net.open += 1;
    if (method === "GET") net.gets += 1;
    try {
      if (method === "POST") await sleep(postDelay);
      const resp = await route.fetch(sameOrigin(route));
      if (method === "GET" && hold && !hold.used) { hold.used = true; await hold.gate; }
      await route.fulfill({ response: resp });
    } finally { net.open -= 1; }
  });
  const on = (n) => page.evaluate((x) => document.querySelector(`[data-agb="skills"] [data-agb-skill="${x}"]`)?.getAttribute("aria-checked") === "true", n);
  const goAround = async () => { await page.click('.set-nav [data-v="app"]'); await page.click('.set-nav [data-v="agent"]'); };
  // 1) перший запис тримається 400 мс, другий клік приходить, поки він летить: обидва мусять лягти
  postDelay = 400;
  await page.locator(`${SEC} [data-agb-skill="alpha"]`).click();
  await page.locator(`${SEC} [data-agb-skill="beta"]`).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="skills"] [aria-checked="true"]').length === 2, null, { timeout: 15000 });
  assert.deepEqual((await getBehaviour(page)).skills.sort(), ["alpha", "beta"], "обидва кліки дійшли до сервера");
  // 2) читання йде, поки запис ще летить (сервер його ще не бачив): відповідь запису застосовується, а не губиться
  postDelay = 600;
  const mark = net.gets;
  await page.locator(`${SEC} [data-agb-skill="gamma"]`).click();
  await goAround();
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [data-agb-skill="gamma"]')?.getAttribute("aria-checked") === "true", null, { timeout: 15000 });
  await waitFor(() => net.gets - mark >= 2 && net.open === 0, "the read that went out during the save and the re-read after it have both finished");
  await settle(page);
  assert.equal(await on("gamma"), true, "запис не скасовано читанням, що вийшло раніше за нього");
  // 3) запізніле читання (тримається) не перекриває те, що записано після нього
  postDelay = 0;
  let open;
  const g0 = net.gets;
  hold = { gate: new Promise((r) => { open = r; }), used: false };
  await goAround();                                                                 // читання йде і тримається
  await waitFor(() => hold.used, "the read of the section entry reached the route and is held");
  await page.locator(`${SEC} [data-agb-skill="alpha"]`).click();                    // alpha вимикається
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [data-agb-skill="alpha"]')?.getAttribute("aria-checked") === "false", null, { timeout: 15000 });
  await waitFor(() => net.gets - g0 >= 2 && net.open === 1, "the re-read after the save has finished and only the held read is still open");   // без цього відповідь старого читання могла прийти ПЕРЕД перечитуванням, і охоронець `seq` нічого б не вирішував
  await settle(page);
  open();                                                                           // старе читання відповідає (alpha в ньому ще увімкнено) — і має бути проігноровано
  await waitFor(() => net.open === 0, "the held read completed and nothing else is in flight");
  await settle(page);
  assert.equal(await on("alpha"), false, "запізніле читання не повернуло alpha");
  assert.deepEqual((await getBehaviour(page)).skills.sort(), ["beta", "gamma"]);
  assert.deepEqual(page.__errors, []);
});

test("8 запис не вдався і читання теж: сегмент хуків вертається до значення, яке тримає сервер", async (t) => {
  const { server, page } = await boot(t, FAIL_PORT_BASE, "turn_text");
  seed(server);
  await openAgentSection(page);
  const item = (v) => page.locator(`[data-agb="hooks"] .ds-seg__item[data-value="${v}"]`);
  const failing = (u) => u.pathname === "/api/agent/behaviour";
  const aborted = { n: 0 };
  await page.route(failing, (route) => { aborted.n += 1; return route.abort(); });  // і запис, і перечитування падають
  await item("all").click();                                                         // сегмент DS перекидається сам: «Усі»
  await page.waitForFunction(() => document.querySelector('[data-agb="hooks"] .ds-seg__item[aria-checked="true"]')?.dataset.value === "off", null, { timeout: 8000 });
  await waitFor(() => aborted.n >= 2, "the failed save and the failed re-read were both attempted");
  await settle(page);
  assert.equal(await item("off").getAttribute("aria-checked"), "true", "після невдалого запису сегмент показує значення сервера, а не те, що не збережено");
  await page.unroute(failing);
  assert.equal((await getBehaviour(page)).hooks, "off");
});

test("9 запис простору A ще летить, а Налаштування вже в просторі B: два записи B не накладаються, відповідь A не малює B, обидва кліки B лягають", async (t) => {
  const { server, page } = await bootTwo(t, SWITCH_PORT_BASE, "turn_text");
  seed(server);
  await openAgentSection(page);                                                     // поточний простір — A
  const flight = { a: 0, b: 0 }, maxB = { n: 0 }, started = { a: 0, b: 0 };
  const gates = {};                                                                 // `a`, `b`: перший запис кожного простору тримається, поки тест не відкриє його
  const hold = { a: true, b: true };
  await page.route((u) => u.pathname === "/api/agent/behaviour", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const space = route.request().postDataJSON().space;
    started[space] += 1;
    flight[space] += 1;
    if (space === "b") maxB.n = Math.max(maxB.n, flight.b);
    if (hold[space]) { hold[space] = false; await new Promise((r) => { gates[space] = r; }); }
    try { const resp = await route.fetch(sameOrigin(route)); await route.fulfill({ response: resp }); } finally { flight[space] -= 1; }
  });
  const on = (n) => page.evaluate((x) => document.querySelector(`[data-agb="skills"] [data-agb-skill="${x}"]`)?.getAttribute("aria-checked") === "true", n);
  // A: перший запис тримається
  await page.locator(`${SEC} [data-agb-skill="alpha"]`).click();
  await waitFor(() => started.a === 1, "the save of space A reached the route and is held");
  // Налаштування переходять у простір B (фішка простору → пункт «Beta»): чекаємо САМЕ читання B і домалювання, інакше клік потрапив би на DOM простору A
  const bRead = page.waitForResponse((r) => r.url().includes("/api/agent/behaviour?space=b") && r.request().method() === "GET");
  await page.click("#bar .space-chip");
  await page.click('.dd--spaces [data-act="space"][data-val="b"]');
  await bRead;
  await settle(page);
  assert.match(await page.locator("#bar .space-chip").innerText(), /Beta/, "Налаштування показують простір B");
  assert.ok(await page.locator(`${SEC} [data-agb-skill="alpha"]`).count(), "список скілів B намальовано");
  assert.equal(await on("alpha"), false, "у B нічого не ввімкнено: вибір A сюди не потрапив");
  // B: перший клік — теж тримається
  await page.locator(`${SEC} [data-agb-skill="alpha"]`).click();
  await waitFor(() => started.b === 1, "the first save of space B reached the route and is held");
  // відпускаємо запис A: його відповідь належить старому простору
  gates.a();
  await waitFor(() => flight.a === 0, "the held save of space A completed");
  await settle(page);
  assert.equal(await on("alpha"), false, "відповідь A не перемалювала екран B своїми даними (B ще нічого не відповів)");
  // другий клік у B, поки перший ще летить: нового POST немає
  await page.locator(`${SEC} [data-agb-skill="beta"]`).click();
  await settle(page);
  assert.equal(started.b, 1, "другий запис B не стартував, поки перший не відповів");
  gates.b();                                                                        // перший запис B відповідає → іде останній бажаний стан
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="skills"] [aria-checked="true"]').length === 2, null, { timeout: 15000 });
  assert.equal(maxB.n, 1, "ніколи не було двох записів B одночасно");
  assert.deepEqual((await getBehaviour(page, "b")).skills.sort(), ["alpha", "beta"], "обидва кліки B на сервері");
  assert.deepEqual((await getBehaviour(page, "a")).skills, ["alpha"], "запис A теж дійшов");
  assert.deepEqual(page.__errors, []);
});

test("10 довгі слова без пробілів не розпирають сторінку налаштувань", async (t) => {
  const { server, page } = await boot(t, LONG_PORT_BASE, "turn_text");
  const pid = `${"p".repeat(80)}@${"m".repeat(39)}`;                                  // 120 символів без пробілів (імʼя плагіна — до 80, маркетплейс — до 80)
  skill(server.home, "n".repeat(80), "d".repeat(300));
  const root = path.join(server.home, ".claude", "plugins", "cache", "m".repeat(39), "p".repeat(80), "1.0.0");
  put(path.join(root, ".claude-plugin", "plugin.json"), { name: "p".repeat(80) });
  put(path.join(root, "hooks", "hooks.json"), { hooks: { Stop: [{ hooks: [{ type: "command", command: "echo" }] }] } });
  put(path.join(server.home, ".claude", "plugins", "installed_plugins.json"), { version: 2, plugins: { [pid]: [{ scope: "user", installPath: root, version: "1.0.0" }] } });
  put(path.join(server.home, ".claude", "settings.json"), { enabledPlugins: { [pid]: true },
    hooks: { Stop: [{ hooks: [{ type: "command", command: `python3 ${"c".repeat(300)}` }] }] } });
  await openAgentSection(page);
  await page.locator('[data-agb="hooks"] .ds-seg__item[data-value="all"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-agb="hooks"] .set-row').length === 2);
  assert.equal(await rowsOf(page).count(), 1, "довгий скіл намальовано");
  for (const width of [1280, 900, 380]) {
    await page.setViewportSize({ width, height: 800 });
    await settle(page);
    const m = await page.evaluate(() => { const main = document.querySelector(".set-main"); return { doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth], main: main ? [main.scrollWidth, main.clientWidth] : null }; });
    assert.ok(m.doc[0] <= m.doc[1], `${width}px: сторінка не скролиться вбік (${m.doc})`);
    assert.ok(m.main && m.main[0] <= m.main[1], `${width}px: праве поле налаштувань не скролиться вбік (${m.main})`);
  }
  assert.deepEqual(page.__errors, []);
});

test("11 застаріла вкладка: хуки вимкнено в іншому вікні, а клік по скілу в старій вкладці їх не вмикає знову", async (t) => {
  const { server, page } = await boot(t, STALE_PORT_BASE, "turn_text");
  seed(server);
  await openAgentSection(page);
  await page.locator('[data-agb="hooks"] .ds-seg__item[data-value="all"]').click();
  const serverHooks = (p, want) => p.waitForFunction(async (w) => (await (await fetch("/api/agent/behaviour?space=studio", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json()).hooks === w, want, { timeout: 15000 });
  await serverHooks(page, "all");                                                    // вкладка A обрала «Усі»
  const context = await browser.newContext({ viewport: VIEW });                      // друге вікно того самого канваса
  t.after(() => context.close());
  await quietAgentsOffer(context);
  const other = await context.newPage();
  other.__errors = [];
  other.on("pageerror", (e) => other.__errors.push(String(e.message ?? e)));
  await other.goto(`${server.url}/app/`);
  await waitBarReady(other, 15000);
  await openAgentSection(other);
  await other.waitForSelector('[data-agb="hooks"] .ds-seg__item[data-value="off"]');
  await other.locator('[data-agb="hooks"] .ds-seg__item[data-value="off"]').click();
  await serverHooks(other, "off");
  assert.equal(await page.locator('[data-agb="hooks"] .ds-seg__item[aria-checked="true"]').getAttribute("data-value"), "all", "вкладка A ще не знає: вона показує «Усі»");
  await page.locator(`${SEC} [data-agb-skill="gamma"]`).click();                    // клік по скілу в застарілій вкладці
  await page.waitForFunction(() => document.querySelector('[data-agb="skills"] [data-agb-skill="gamma"]')?.getAttribute("aria-checked") === "true", null, { timeout: 15000 });
  const got = await getBehaviour(page);
  assert.deepEqual([got.hooks, got.skills], ["off", ["gamma"]], "скіл записано, а хуки лишились вимкненими");
  assert.equal(await page.locator('[data-agb="hooks"] .ds-seg__item[aria-checked="true"]').getAttribute("data-value"), "off", "після запису й перечитування вкладка A теж показує «Вимкнені»");
  assert.deepEqual([page.__errors, other.__errors], [[], []]);
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля: справжній `~/.deai` не зʼявився і не змінився (carry-over 18)
