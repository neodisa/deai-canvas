/**
 * Латка переліку карток у справжньому браузері (малювальник `flow-edits-view.js` у сторінці без канваса):
 *   1 фокус на кожній дії картки: латка, що додає чи прибирає кнопки, лишає його на ТІЙ САМІЙ дії або віддає рядку — ніколи іншій дії; копій не лишається
 *   2 подвійний клік по «↑» не забирає картку назад, по рядку не робить нічого другим кліком; два кліки по заголовку — правка, як були
 *   3 заголовок групи лишається над рядком із фокусом, доки той не переїде
 *   4 групи зі списками, картка — пункт списку, заголовок — кнопка
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { ROOT } from "./_agent-kit.mjs";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

async function sheet(t) {
  const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
  t.after(() => page.close());
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e)));
  await page.route("http://cards.test/**", (route) => {
    const u = new URL(route.request().url()).pathname;
    if (u === "/") {
      const css = ["tokens.css", "ds.css", "styles.css", "agent-mode.css"].map((f) => readFileSync(path.join(ROOT, "app", f), "utf8")).join("\n");
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8><style>${css}</style><aside id="ap" class="insp ag" data-agc-tab="cards" style="position:static;width:360px;height:760px;display:flex;flex-direction:column;transform:none;opacity:1;visibility:visible"></aside>` });
    }
    try { return route.fulfill({ contentType: "text/javascript", body: readFileSync(path.join(ROOT, u), "utf8") }); } catch { return route.fulfill({ status: 404, body: "" }); }
  });
  await page.goto("http://cards.test/");
  await page.evaluate(async () => {
    const v = await import("/app/flow-edits-view.js"), m = await import("/app/agent-cards.js");
    const el = document.getElementById("ap");
    const tr = (k, ...a) => k + (a.length ? `:${a.join(",")}` : "");
    const pin = (n, extra = {}) => ({ key: `pin:p${n}`, source: "pin", type: "pin", id: `p${n}`, n, state: "new", title: `comment ${n}`, where: "page", thread: [], last: "", nodes: [], canEdit: true, canClose: true, canUndo: false, canHistory: false, canReopen: false, canTakeBack: false, canReset: false, at: n, ...extra });
    const ui = v.newUiState(); ui.cardsWay = "inside"; ui.tab = "cards";
    window.W = { events: [], items: [pin(1), pin(2), pin(3)], pin };
    window.W.draw = (batch = {}, items = window.W.items) => {
      const sections = { awaiting: items.filter((i) => i.state === "awaiting"), queue: items.filter((i) => i.state !== "awaiting"), checks: [], orphans: 0, done: [] };
      const model = { sections, counts: { checks: 0 }, empty: null, markState: "idle", scope: null, forceDone: false, redDot: false, byNode: {} };
      ui.cards = m.cardsModel({ sections, batch: { listener: "listening", ...batch } });
      v.renderAgentPanel(el, model, tr, ui);
    };
    v.bindAgentPanel(el, { ui, onEvent: (e) => window.W.events.push(e), rerender: () => window.W.draw() });
    window.W.draw();
  });
  return page;
}
const focused = (page) => page.evaluate(() => { const a = document.activeElement; return { row: a.closest(".ag-it")?.dataset.key ?? null, fk: a.dataset.fk ?? null, isRow: a.classList.contains("ag-it") }; });
const actions = (page) => page.evaluate(() => [...document.querySelector('[data-key="pin:p1"] .ag-act').children].map((n) => n.dataset.fk));

test("1: латка не міняє дію під фокусом і не лишає копій", async (t) => {
  const page = await sheet(t);
  const all = await actions(page);
  assert.deepEqual(all.map((k) => k.split(":")[0]), ["data-close", "data-edit", "data-card-tochat"]);
  const running = { turns: [{ id: "t", state: "running", card: "local:p1", pins: ["p1"], chat: "c" }] };
  for (const fk of all) {
    for (const [batch, item] of [[{ pending: ["p1"] }, {}], [running, {}], [{}, { canEdit: false }], [{}, { canClose: false, canUndo: true }]]) {
      await page.evaluate(() => { document.activeElement.blur(); window.W.draw({}, []); window.W.draw(); });
      await page.evaluate((k) => { document.querySelector('[data-key="pin:p1"] button.ag-t').focus(); document.querySelector(`[data-fk="${k}"]`).focus(); }, fk);   // дії видно лише з фокусом на рядку
      assert.equal((await focused(page)).fk, fk);
      await page.evaluate(([b, i]) => window.W.draw(b, [{ ...window.W.items[0], ...i }, ...window.W.items.slice(1)]), [batch, item]);
      const at = await focused(page);
      assert.equal(at.row, "pin:p1", `${fk}: фокус у тому самому рядку`);
      assert.ok(at.fk === fk || at.fk === "title:pin:p1", `${fk} ${JSON.stringify([batch, item])}: фокус на ${at.fk ?? "рядку"}`);
      const now = await actions(page);
      assert.equal(new Set(now).size, now.length, `копій нема: ${now}`);
      assert.equal(await page.locator('[data-key="pin:p1"] .ag-act').count(), 1);
    }
  }
  assert.deepEqual(page.__errors, []);
});

test("2: другий клік подвійного в переліку нічого не робить; два кліки по заголовку — правка", async (t) => {
  const page = await sheet(t);
  const box = await page.locator('[data-card-send="local:p1"]').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await page.evaluate(() => window.W.draw({ turns: [{ id: "t", state: "queued", card: "local:p1", pins: ["p1"], chat: "c" }] }));
  const second = async (px, py) => { await page.mouse.move(px, py); await page.mouse.down({ clickCount: 2 }); await page.mouse.up({ clickCount: 2 }); };   // другий клік подвійного: `detail` 2
  await second(x, y);
  assert.deepEqual(await page.evaluate(() => window.W.events.map((e) => [e.type, e.act])), [["fe-card", "send"]], "другий клік картку назад не забрав");
  await page.evaluate(() => { window.W.events = []; window.W.draw(); });
  const where = await page.locator('[data-key="pin:p2"] .ag-w').boundingBox();
  await second(where.x + 5, where.y + 5);
  assert.equal(await page.evaluate(() => window.W.events.length), 0, "другий клік по чужому рядку його не відкриває");
  await page.locator('[data-key="pin:p3"] .ag-t').dblclick();
  await page.locator('[data-key="pin:p3"] .ag-edit').waitFor({ timeout: 5000 });
  assert.deepEqual(page.__errors, []);
});

test("3: заголовок групи лишається над рядком із фокусом, доки той не переїде", async (t) => {
  const page = await sheet(t);
  await page.locator('[data-key="pin:p2"] button.ag-t').focus();
  await page.evaluate(() => window.W.draw({ turns: [{ id: "t", state: "running", card: "local:p2", pins: ["p2"], chat: "c" }] }, window.W.items.slice(1, 2)));
  assert.equal(await page.evaluate(() => document.querySelector('[data-key="pin:p2"]').closest(".ag-grp")?.querySelector(":scope > .ag-sec")?.dataset.key === "sec:open"), true);
  assert.deepEqual(page.__errors, []);
});

test("4: перелік — групи з заголовком і списком, картка — пункт списку, заголовок — кнопка; фокус і стрілки живуть на ній", async (t) => {
  const page = await sheet(t);
  const tree = await page.evaluate(() => [...document.querySelectorAll(".ag-body > .ag-grp")].map((g) => [g.querySelector(":scope > h3").textContent, g.getAttribute("aria-labelledby") === g.querySelector(":scope > h3").id,
    g.querySelector(":scope > [role=list]").children.length, [...g.querySelectorAll("[role=list] > *")].every((c) => c.getAttribute("role") === "listitem" && !c.hasAttribute("tabindex") && c.querySelector("button.ag-t"))]));
  assert.deepEqual(tree, [["agkOpen", true, 3, true]]);
  await page.locator('[data-key="pin:p1"] button.ag-t').focus();
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await focused(page), { row: "pin:p2", fk: "title:pin:p2", isRow: false });
  await page.keyboard.press("Enter");
  assert.deepEqual(await page.evaluate(() => window.W.events.map((e) => [e.type, e.key])), [["fe-show", "pin:p2"]]);
  /* Картка з фокусом переходить в іншу групу: вона стоїть, де була, під своїм заголовком, і переїжджає, коли фокус пішов. */
  await page.evaluate(() => { document.querySelector('[data-key="pin:p2"] button.ag-t').focus(); window.W.draw({ turns: [{ id: "t", state: "running", card: "local:p2", pins: ["p2"], chat: "c" }] }); });
  const where = () => page.evaluate(() => document.querySelector('[data-key="pin:p2"]').closest(".ag-grp").dataset.key);
  assert.deepEqual([await where(), (await focused(page)).fk], ["grp:open", "title:pin:p2"]);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForFunction(() => document.querySelector('[data-key="pin:p2"]').closest(".ag-grp").dataset.key === "grp:work", null, { timeout: 3000 });
  assert.deepEqual(page.__errors, []);
});
