/**
 * Спільне для живих тестів панелі «Агент»: ізольований канвас із ПІДРОБНИМ `claude` з A1 (`startServer(…, { spaces })`: тимчасові `HOME` і `DEAI_HOME`;
 * шов `DEAI_AGENT_CLAUDE_CMD` діє лише в ізольованому прогоні, а під ногами без `spaces` був би справжній `~/.deai`), відкриття «Тут», поле й кнопка відправки,
 * пін агента й читання пачки. Номерів портів тут нема: бази стоять у самих файлах (`live-ports.test.mjs` бачить їх лише там).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VIEW, stop, waitBarReady, quietAgentsOffer } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";
import { seedPlace } from "./_island-pill.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
/**
 * Значення `DEAI_AGENT_CLAUDE_CMD` для сценарію підробного `claude` (назви — `SCENARIOS` у `tests/fixtures/claude/scenarios.py`): сценарій і журнал лежать у новій тимчасовій теці,
 * початок команди дає `seam_argv` (бігун дописує прапори `claude` після `--`). Нічого, крім Python з фікстур, не запускається.
 */
export function FAKE(scenario) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-a3-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sys.argv[3]), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, scenario], { encoding: "utf8" }).trim();
}
export const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
export const COUNTER = '#hud [data-island="agent"][data-act="agent"]';
export const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
export const P = "#agent-panel";

/** `scenario` — назва сценарію підробного `claude` (`SCENARIOS`); `null` — без шва команди (стан рантайму тоді задає `env.DEAI_AGENT_RUNTIME_FAKE`). `env` дописується до оточення сервера. */
export async function boot(browser, t, portBase, scenario, taskIds = ["t1"], env = {}, { quiet = true, place = "panel" } = {}) {
  const tasks = Object.fromEntries(taskIds.map((id) => [id, { dir: taskFixture({ html: MOCKUP }).dir, title: `Задача ${id}` }]));
  const server = await startServer(null, {
    portBase, env: { ...(scenario ? { DEAI_AGENT_CLAUDE_CMD: FAKE(scenario) } : {}), ...env },
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks }],
  });
  t.after(() => stop(server.child));
  assert.ok(path.resolve(server.deaiHome).startsWith(path.resolve(tmpdir())) || path.resolve(server.deaiHome).startsWith("/private" + path.resolve(tmpdir())), "DEAI_HOME ізольований у тимчасовій теці");
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  if (quiet) await quietAgentsOffer(context, { place });       // `quiet: false` — як відкривають сторінку старі тести (тест 14); `place` (B2a): місце агента, `null` — не сіяти
  else await seedPlace(context, place);
  const page = await context.newPage();
  page.__errors = [];
  page.__warns = [];                               // `console.warn` сторінки: шов `DEAI_AGENT_CLAUDE_CMD` пише одне попередження, а на картці тексту не має
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "warning") page.__warns.push(m.text()); });
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  return { server, page, context, dirs: Object.fromEntries(Object.entries(tasks).map(([id, x]) => [id, x.dir])) };
}

/** Відкрити панель «Агент», обрати «Тут» і чекати поля відправки. Вкладка «Тут» не вимикається ніколи: коли середовище не готове, замість чату стоїть картка рантайму (тоді поля нема, а чекати його не треба — `openInsideRaw`). */
export async function openInsideRaw(page) {
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).click();
}
/** Вкладка «Чат»: типова тепер «Картки», а поле й розмова — тут. */
export async function toChat(page) {
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
}
/** Пін у поле чату («Додати в чат» на його картці): сам у поле він більше не лягає. Лишає панель на вкладці «Чат». Пін мусить уже лежати в задачі. */
export async function addToChat(page, text) {
  const had = await page.locator(`${P} [data-agm-act="batch-remove"]`).count();
  await page.locator(`${P} [data-agm="tabs"] [data-value="cards"]`).click();
  const row = page.locator(`${P} .ag-it`).filter({ hasText: text });
  await row.hover();
  await row.locator("[data-card-tochat]").click();
  await toChat(page);
  await page.waitForFunction((n) => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === n, had + 1, { timeout: 20000 });
}
export async function openInside(page) {
  await openInsideRaw(page);
  await toChat(page);
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
}
export const field = (page) => page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);
export const send = (page) => page.locator(`${P} [data-agm-act="send"]`);

/** Перейти на задачу через «Задачі» (вкладка нової задачі стає активною), дочекатися панелі «Агент» цієї задачі; перемикання закриває панель, тож її відкриваємо знову. */
export async function goTask(page, id) {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-selected='true'], #tabs [data-act='tab'][data-val='${v}'].on, #tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id, { timeout: 15000 }).catch(() => {});
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await toChat(page);
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
}

/** Пін агента з прицілу `G`: клік по рамці, текст, Enter. Рамка коментатора токена UI не має: у пачку пін кладе оболонка (`reconcile`). */
export async function addPin(page, text, y, x = 120) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  const b = await page.locator("#frame").boundingBox();
  await page.mouse.move(b.x + x, b.y + y); await page.mouse.down(); await page.mouse.up();
  const ta = page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose textarea");
  await ta.fill(text);
  await ta.press("Enter");
}
/** Коментатор спершу вантажить знімок, а пін у файл задачі пише ПІСЛЯ нього: чип у пачці з'являється раніше, ніж пін лежить на диску. Відправляти варто, коли він уже там. */
export async function persisted(page, text, timeout = 20000) {
  const until = Date.now() + timeout;
  for (;;) {                                       // опит у Node: `waitForFunction` з async-предикатом не чекає проміса й повертається одразу
    const found = await page.evaluate(async (w) => {
      const r = await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
      const j = await r.json();
      return (Array.isArray(j) ? j : j.comments ?? []).some((c) => String(c.text).includes(w));
    }, text);
    if (found) return;
    if (Date.now() > until) throw new Error(`пін «${text}» не ліг у файл задачі за ${timeout} мс`);
    await new Promise((r) => setTimeout(r, 150));
  }
}
export const batchOf = async (page, task = "t1") => (await page.evaluate(async (t) => {
  const r = await fetch(`/t/${t}/api/agent/batch`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
  return r.json();
}, task)).pending;
