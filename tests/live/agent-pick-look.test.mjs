/**
 * Вигляд композера з вибраними елементами (B3b, після огляду в браузері): лише те, що бачить лише браузер.
 *   1 у панелі рядок із кнопкою місця стоїть НАД чипами, чипи — на всю ширину, по два в ряд; без чипів композер такий самий заввишки; над острівцем нічого не змінено
 *   2 список чипів, довший за коробку, обрізаний посеред ряду (три з половиною ряди): видно, що він триває — у панелі й над острівцем
 *   3 вузьке вікно: капсула острівця не накриває кнопку вибору в панелі — кнопка стоїть праворуч, перед «Модель»; у широкому вікні — ліворуч
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { FAKE, openInside } from "./_agent-kit.mjs";
import { VIEW, stop, waitBarReady, quietAgentsOffer, guardRealDeai } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const HTML = () => `<!doctype html><html><head><meta charset="utf-8"><style>body{font:16px system-ui;margin:24px}</style></head><body>
<h1 id="title">Перевірка контрагента за кодом та назвою з повною історією змін</h1><button id="go">Перевірити</button> <a href="#x" id="lnk">Посилання</a>
<ul id="list"><li id="one">Перший</li><li id="two">Другий</li></ul></body></html>`;
const PICKS = ["#title", "#go", "#lnk", "#one", "#two"];
const PANEL = '.agc-host [data-agm="composer"]';
const ISLAND = "#hud .ds-island__top";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

async function open(t, port, view = VIEW) {
  const fx = taskFixture({ html: HTML });
  const server = await startServer(null, { portBase: port, env: { DEAI_AGENT_CLAUDE_CMD: FAKE("handshake") }, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: fx.dir, title: "Задача t1" } } }] });
  t.after(() => stop(server.child));
  const context = await browser.newContext({ viewport: view });
  t.after(() => context.close());
  await quietAgentsOffer(context, { place: "panel" });
  const page = await context.newPage();
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await page.waitForFunction(() => document.getElementById("frame")?.contentDocument?.getElementById("title"));
  await openInside(page);
  await page.waitForSelector(`${PANEL} [data-agm-mode]`, { timeout: 15000 });   // меню моделі й режиму вже прийшли
  return page;
}
async function pickAll(page) {
  for (const [i, sel] of PICKS.entries()) {
    await page.locator('[data-agm-act="pick"]:visible').click();
    const b = await page.frameLocator("#frame").locator(sel).boundingBox();
    await page.mouse.click(b.x + Math.min(12, b.width / 2), b.y + b.height / 2);
    await page.waitForFunction(([s, n]) => document.querySelectorAll(`${s} .ds-chip--item`).length === n, [PANEL, i + 1]);
  }
}
const geometry = (page, scope) => page.evaluate((s) => {
  const root = document.querySelector(s);
  const r = (el) => el && el.getBoundingClientRect();
  const box = root.querySelector(".ds-composer__chips"), head = root.querySelector(".ds-composer__head"), top = root.querySelector(".ds-composer__top");
  const chips = box ? [...box.children].map(r) : [];
  return { head: r(head), top: r(top), box: r(box), chips, client: box?.clientHeight, scroll: box?.scrollHeight, height: r(root).height };
}, scope);
const toIsland = async (page) => {
  await page.locator('[data-agm-act="place"][data-place="island"]:visible').click();
  await page.waitForSelector(`${ISLAND} .ds-reply__ta`, { timeout: 10000 });
  await page.waitForTimeout(400);
};

test("1: у панелі кнопка місця над чипами, чипи на всю ширину по два; без чипів і над острівцем — як було", async (t) => {
  const page = await open(t, 50100);
  const empty = await geometry(page, PANEL);
  assert.ok(Math.abs(empty.head.height - empty.top.height) < 0.5, `без чипів шапка заввишки з кнопку: ${empty.head.height} і ${empty.top.height}`);
  await pickAll(page);
  const g = await geometry(page, PANEL);
  assert.ok(g.top.bottom <= g.box.top + 0.5, "рядок із кнопкою місця — над чипами");
  assert.ok(Math.abs(g.top.right - g.head.right) < 0.5, "кнопка місця лишається праворуч");
  assert.ok(Math.abs(g.box.width - g.head.width) < 0.5, "чипи на всю ширину");
  for (let i = 0; i < 4; i += 2) assert.ok(Math.abs(g.chips[i].top - g.chips[i + 1].top) < 0.5, `чипи ${i + 1} і ${i + 2} в одному ряду`);
  assert.ok(g.chips.every((c) => c.bottom <= g.box.bottom + 0.5), "усі пʼять видно");
  await toIsland(page);
  const up = await geometry(page, ISLAND);
  assert.ok(up.top.left >= up.box.right - 0.5 && up.top.top < up.box.bottom, "над острівцем кнопки місця лишаються поруч із чипами");
});

test("2: довший за коробку список чипів обрізаний посеред ряду — у панелі й над острівцем", async (t) => {
  const page = await open(t, 50200);
  await pickAll(page);
  const cut = (scope) => page.evaluate((s) => {
    const box = document.querySelector(`${s} .ds-composer__chips`);
    const first = box.children[0];
    for (let i = 0; i < 25; i++) box.appendChild(first.cloneNode(true));           // пачка пінів і елементів довша за коробку
    const bottom = box.getBoundingClientRect().top + box.clientHeight;
    const cutChip = [...box.children].map((c) => c.getBoundingClientRect()).find((c) => c.top < bottom && c.bottom > bottom);
    return { height: box.clientHeight, scroll: box.scrollHeight, shown: cutChip ? bottom - cutChip.top : 0 };
  }, scope);
  const panel = await cut(PANEL);
  assert.equal(panel.height, 96, "три з половиною ряди по 24 з проміжком 4");
  assert.ok(panel.scroll > panel.height && panel.shown === 12, `четвертий ряд видно наполовину: ${JSON.stringify(panel)}`);
  await toIsland(page);
  const island = await cut(ISLAND);
  assert.equal(island.height, 96);
  assert.ok(island.scroll > island.height && island.shown === 12, JSON.stringify(island));
});

test("3: у вузькому вікні кнопка вибору в панелі стоїть праворуч, перед «Модель», і капсула її не накриває", async (t) => {
  const page = await open(t, 50300);
  const at = () => page.evaluate((s) => {
    const root = document.querySelector(s);
    const b = root.querySelector('[data-agm-act="pick"]').getBoundingClientRect();
    const model = root.querySelector(".ds-composer__r > *").getBoundingClientRect();
    const c = root.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { own: !!hit?.closest('[data-agm-act="pick"]'), fromLeft: b.left - c.left, toModel: model.left - b.right };
  }, PANEL);
  const wide = await at();
  assert.ok(wide.own && wide.fromLeft < 16, `у широкому вікні — ліворуч: ${JSON.stringify(wide)}`);
  for (const width of [820, 760]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(400);
    const n = await at();
    assert.ok(n.own, `${width}: точка в центрі кнопки належить кнопці`);
    assert.ok(n.fromLeft > 40 && n.toModel >= 0 && n.toModel < 16, `${width}: праворуч, перед «Модель»: ${JSON.stringify(n)}`);
  }
  await toIsland(page);
  const up = await page.evaluate((s) => { const root = document.querySelector(s); return root.querySelector('[data-agm-act="pick"]').getBoundingClientRect().left - root.getBoundingClientRect().left; }, ISLAND);
  assert.ok(up < 16, `над острівцем у вузькому вікні — ліворуч: ${up}`);
});

guardRealDeai();
