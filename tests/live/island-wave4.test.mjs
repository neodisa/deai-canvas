/**
 * Острівець v2 у справжньому застосунку (спека компонентів 8.1, хвиля 4). Стан агента — лише в капсулі «Агент»:
 *   A таблиця станів: кожен стан дає марці позу, пігулці — слово (UK/EN) і назву, живій області — текст; ширина капсули стала;
 *   B одна оголошення на справжню зміну, жодного на перемальовку того самого стану; вузли не перестворюються;
 *   D intro: `appear` 2440 мс на початку сесії;
 *   E договір із полотном: рядок = --ds-h-island, рядок чипів = --ds-h-island-chips, один рядок, ширину не міняє;
 *     відступ полотна (`__dcIslandInset`, його питає коментатор) росте рівно на рядок чипів, тож острівець у done його не перекриває; тост над чипами;
 *   F чипи = змінені сторінки, клік відкриває сторінку;
 *   G інструменти поруч із капсулою на місці й клікабельні; пігулка відкриває панель агента;
 *   H рядки «правки Флоу» таблиці 8.1: waiting, editing; пріоритет перед сесією;
 *   O хук не підключено: острівець показує те, що відбувається (спокій «Агент» або «Чекає»), а не «Вимкнено»; серцебиття сильніше.
 * Знімки (EN/UK, кожен стан): `DC_SHOT_DIR=<тека> live tests/live/island-wave4.test.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { armAim } from "./_island-pill.mjs";
import { quietAgentsOffer } from "./_spaces-kit.mjs";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { SPEC_POSE, SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "../_island-words.mjs";
/** 0.42: лічильник агента — окрема кнопка панелі, її назва — `agPanel` (раніше поруч стояв «+» зі `SPEC_ASK`, його прибрано). Літерал, як і таблиця спеки. */
const SPEC_PILL_TIP = { en: "Open the agent in the panel", uk: "Відкрити агента в панелі" };   // B2a: підказка пілюлі за місцем (панель засіяно)

const PORT_BASE = 41000;
const SHOTS = process.env.DC_SHOT_DIR || null;
const PAGES = ["welcome", "home", "signup", "p4", "p5", "p6", "p7", "p8"];
const html = (id) => `<!doctype html><meta charset="utf-8"><title>${id}</title><body>${id}</body>`;
const FLOW = { version: 3, flows: [{ id: "a", title: "A", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "welcome", pos: { col: 1, row: 0 } }, { id: "n2", page: "home", pos: { col: 2, row: 0 } },
  { id: "n3", page: "signup", pos: { col: 3, row: 0 } }, { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", el: "go", label: "Go" }, { from: "n2", to: "n3" }, { from: "n3", to: "e" }], path: ["s", "n1", "n2", "n3", "e"] }] };
const edit = (id, n, patch = {}) => ({ id, n, kind: "relabel", flow: "a", target: { node: "n1", field: "label", next: "Привіт" }, text: `Правка ${n}`, why: "", status: "new",
  replies: [], by: "owner", at: "2026-11-28T10:00:00Z", prev: { value: "welcome" }, ...patch });
const QUESTION = [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }];

let server, url, browser, it1;
test.before(async () => {
  const fx = taskFixture({ html, pages: PAGES });
  it1 = fx.it1;
  ({ child: server, url } = await startServer(fx.dir, { portBase: PORT_BASE }));
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => { await browser?.close(); server?.kill(); });

/** Що «каже» сервер: серцебиття, стан хука Claude Code, змінені сторінки. */
const ctl = { view: null, hook: "ok", recent: [] };
const sess = (state, phase) => ({ state, phase, note: "", age_s: 4 });
const SESSION = [["idle", null], ["reading", sess("working", "understanding")], ["thinking", sess("working", "design")],
  ["working", sess("working", "dev")], ["checking", sess("working", "checks")], ["finishing", sess("working", "fixation")],
  ["waiting", sess("waiting")], ["stopped", sess("blocked")], ["done", sess("done")]];

async function open({ lang = "uk", base = null, viewport = { width: 1440, height: 900 }, init = null, realHook = false } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion: SHOTS ? "reduce" : "no-preference" });
  await quietAgentsOffer(page);
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e)));
  await page.addInitScript((l) => { try { localStorage.setItem("dc-lang", l); } catch { /* sandbox */ } }, lang);
  if (init) await page.addInitScript(init);
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/claude-status", (route) => json(route, ctl.view ?? { state: null }));
  if (!realHook) await page.route("**/api/agents-md*", (route) => json(route, { ok: true, claude: { state: "ok" }, hook: { state: ctl.hook } }));
  await page.route("**/api/it-stamp*", async (route) => { const r = await route.fetch(); const j = await r.json(); await route.fulfill({ response: r, json: { ...j, recent: ctl.recent } }); });
  await page.goto(`${base ?? url}/app/`);
  await page.waitForSelector("#pages-panel [data-page]", { timeout: 15000 });
  await page.waitForSelector("#hud .ds-island__pill");
  return page;
}
const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const stateIs = (page, s) => page.waitForFunction((x) => document.querySelector("#hud .ds-island")?.dataset.state === x, s, { timeout: 9000 });
const introOver = (page) => page.waitForFunction(() => document.querySelector("#hud .ds-island__mark [data-am-slot]")?.dataset.amState !== "appear", null, { timeout: 8000 });
const read = (page) => page.evaluate(() => {
  const isl = document.querySelector("#hud .ds-island"), pill = isl.querySelector(".ds-island__pill");
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100, x: r.x }; };
  return { state: isl.dataset.state, pose: pill.querySelector("[data-am-slot]").dataset.amState, label: pill.getAttribute("aria-label"),
    words: [...pill.querySelectorAll(".ds-island__w:not([data-reserve]):not([data-leaving])")].map((e) => e.textContent),
    live: isl.querySelector(".ds-island__live").textContent, capsule: box(isl.querySelector(".ds-island__agent")),
    row: box(isl.querySelector(".ds-island__row")), isl: box(isl) };
});
const token = (page, name) => page.evaluate((n) => { const d = document.createElement("div"); d.style.cssText = `position:absolute;visibility:hidden;height:var(${n})`;
  document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; }, name);
const shoot = async (page, lang, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  const v = page.viewportSize();
  await page.screenshot({ path: path.join(SHOTS, `island-${lang}-${name}.png`), clip: { x: v.width / 2 - 380, y: v.height - 150, width: 760, height: 150 } });
};
const acts = (page) => page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.act));
const flowFiles = (edits) => { writeFileSync(path.join(it1, "flow.json"), JSON.stringify(FLOW)); if (edits) writeFileSync(path.join(it1, "flow-edits.json"), JSON.stringify({ version: 1, edits })); };
const flowClean = () => { for (const n of ["flow.json", "flow-edits.json", "flow-edits.json.bak", ".flow-edits.lock"]) rmSync(path.join(it1, n), { force: true }); };
const openFlow = async (page) => { await page.click('#bar [data-act="mode"][data-val="flow"]'); await page.waitForSelector("#flow-root .fv-node"); };

for (const lang of ["uk", "en"]) {
  test(`A (${lang}): кожен стан — поза з таблиці 3.2, слово мови, назва «назва: слово», жива область; ширина капсули стала`, async () => {
    Object.assign(ctl, { view: null, hook: "ok", recent: [] });
    const page = await open({ lang });
    try {
      await introOver(page);
      const widths = new Set(), heights = new Set();
      for (const [state, view] of SESSION) {
        ctl.view = view; await poll(page); await stateIs(page, state); await page.waitForTimeout(450);
        const s = await read(page), word = SPEC_WORDS[lang][state], full = state === "idle" ? SPEC_NAME[lang] : `${SPEC_NAME[lang]}: ${word}`;
        assert.equal(s.pose, SPEC_POSE[state], `${state}: поза марки`);
        assert.deepEqual(s.words, [word], `${state}: видиме слово`);
        assert.equal(s.label, full, `${state}: назва пігулки`);
        assert.equal(s.live, full, `${state}: жива область`);
        widths.add(s.capsule.w); heights.add(s.row.h);
        await shoot(page, lang, state);
      }
      assert.equal(widths.size, 1, `ширина капсули скаче: ${[...widths]}`);
      assert.equal([...heights][0], await token(page, "--ds-h-island"), "рядок острівця = --ds-h-island");
      assert.deepEqual(page.__errors, []);
    } finally { await page.close(); }
  });
}

/* Простір потрібен, щоб знати, чий хук питати; без шару просторів стан хука не читається взагалі. */
async function withMissingHook(run) {
  const fx = taskFixture({ html, pages: PAGES });
  const srv = await startServer(null, { portBase: PORT_BASE + 200, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: fx.dir, title: "Задача" } } }] });
  try { await run(srv, fx); } finally { srv.child.kill(); }
}

test("O1: хук не підключено, правок нема — спокій «Агент», марка не приглушена, не «Вимкнено»; серцебиття сильніше", () => withMissingHook(async (srv) => {
  for (const lang of ["uk", "en"]) {
    Object.assign(ctl, { view: null, hook: "missing", recent: [] });
    const page = await open({ lang, base: srv.url });
    try {
      await stateIs(page, "idle"); await introOver(page);
      await page.waitForTimeout(500);   // читання хука встигло відповісти «missing»
      const s = await read(page);
      assert.equal(s.state, "idle", "хука нема й правок нема — не «off»");
      assert.equal(s.pose, SPEC_POSE.idle); assert.notEqual(s.pose, "off");
      assert.deepEqual(s.words, [SPEC_WORDS[lang].idle]);
      assert.equal(s.label, SPEC_NAME[lang]);
      assert.equal(await page.locator('#hud .ds-island [data-am-state="off"]').count(), 0, "марка не мусить бути в позі «off»");
      const op = await page.evaluate(() => { const m = document.querySelector("#hud .ds-island__mark"); const out = []; for (let e = m; e && e.id !== "hud"; e = e.parentElement) out.push(getComputedStyle(e).opacity); return out; });
      assert.ok(op.every((o) => o === "1"), `марка приглушена: ${op}`);
      await shoot(page, lang, "hook-missing-idle");
      ctl.view = sess("working", "dev"); await poll(page); await stateIs(page, "working");
    } finally { await page.close(); }
  }
}));

test("O2: хук не підключено, правка Флоу чекає — «Чекає» / «Waiting», не «Вимкнено»", () => withMissingHook(async (srv, fx) => {
  const put = (edits) => { writeFileSync(path.join(fx.it1, "flow.json"), JSON.stringify(FLOW)); writeFileSync(path.join(fx.it1, "flow-edits.json"), JSON.stringify({ version: 1, edits })); };
  for (const lang of ["uk", "en"]) {
    Object.assign(ctl, { view: null, hook: "missing", recent: [] });
    put([edit("fe_cccccc", 1, { status: "working", replies: QUESTION })]);
    const page = await open({ lang, base: srv.url });
    try {
      await page.click('#bar [data-act="mode"][data-val="flow"]'); await page.waitForSelector("#flow-root .fv-node");
      await stateIs(page, "waiting"); await introOver(page);
      await page.waitForTimeout(500);
      const s = await read(page);
      assert.equal(s.state, "waiting", "хука нема, але правка чекає — не «off»");
      assert.equal(s.pose, SPEC_POSE.waiting); assert.deepEqual(s.words, [SPEC_WORDS[lang].waiting]);
      await shoot(page, lang, "hook-missing-waiting");
    } finally { await page.close(); rmSync(path.join(fx.it1, "flow-edits.json"), { force: true }); }
  }
}));

test("B: одне оголошення на справжню зміну; жодного на перемальовку того самого стану; вузли не перестворюються", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open();
  try {
    await introOver(page);
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CanvasInspector, null, { timeout: 15000 });
    await page.evaluate(() => {
      const isl = document.querySelector("#hud .ds-island");
      window.__n = [isl, isl.querySelector(".ds-island__pill"), isl.querySelector(".ds-island__live"), isl.querySelector(".ds-island__word")];
      window.__live = 0;
      new MutationObserver((rs) => { window.__live += rs.length; }).observe(isl.querySelector(".ds-island__live"), { childList: true, characterData: true, subtree: true });
    });
    const n = () => page.evaluate(() => window.__live);
    ctl.view = sess("working", "dev"); await poll(page); await stateIs(page, "working"); await page.waitForTimeout(300);
    assert.equal(await n(), 1, "перша зміна — одне оголошення");
    for (let i = 0; i < 3; i++) await poll(page);
    ctl.view = { ...sess("working", "dev"), note: "інша нотатка", age_s: 99 }; await poll(page);
    await page.click('#hud [data-act="inspector"]'); await page.click('#hud [data-act="inspector"]');   // перемальовка інструментів
    await page.waitForTimeout(400);
    assert.equal(await n(), 1, "той самий стан, інші поля й перемальовка — нічого не оголошують");
    ctl.view = sess("waiting"); await poll(page); await stateIs(page, "waiting"); await page.waitForTimeout(300);
    assert.equal(await n(), 2, "справжня зміна — друге оголошення");
    assert.equal(await page.evaluate(() => {
      const isl = document.querySelector("#hud .ds-island");
      return [isl, isl.querySelector(".ds-island__pill"), isl.querySelector(".ds-island__live"), isl.querySelector(".ds-island__word")].every((el, i) => el === window.__n[i] && el.isConnected);
    }), true, "острівець перестворено");
  } finally { await page.close(); }
});

test("D: intro — `appear` 2440 мс на початку сесії, далі поза стану", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ init: () => {
    window.__poses = [];
    new MutationObserver(() => {
      const p = document.querySelector("#hud .ds-island__mark [data-am-slot]")?.dataset.amState, last = window.__poses.at(-1);
      if (p && (!last || last.p !== p)) window.__poses.push({ p, t: performance.now() });
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-am-state"] });
  } });
  try {
    await introOver(page);
    const [a, b] = await page.evaluate(() => window.__poses);
    assert.equal(a.p, "appear"); assert.equal(b.p, "idle");
    assert.ok(b.t - a.t >= 2440 && b.t - a.t <= 2800, `intro ${Math.round(b.t - a.t)} мс, чекали ≈2440`);
  } finally { await page.close(); }
});

test("E: договір із полотном — рядок = --ds-h-island, чипи = --ds-h-island-chips, один рядок, ширина й інструменти не рухаються; відступ полотна росте на чипи; тост над чипами", async () => {
  Object.assign(ctl, { view: sess("working", "dev"), hook: "ok", recent: [] });
  const page = await open();
  try {
    await stateIs(page, "working"); await introOver(page);
    const [rowH, chipsH] = [await token(page, "--ds-h-island"), await token(page, "--ds-h-island-chips")];
    assert.deepEqual([rowH, chipsH], [36, 40], "токени змінились — договір із полотном перегляньте з контролером");
    const geo = () => page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, x: b.x }; };
      const c = document.querySelector("#hud .ds-island__chips");
      return { isl: r(document.querySelector("#hud .ds-island")), row: r(document.querySelector("#hud .ds-island__row")), tools: r(document.getElementById("isl-tools")),
        chips: c ? { ...r(c), top: c.getBoundingClientRect().top, scroll: c.scrollWidth > c.clientWidth, tops: [...c.querySelectorAll(".ds-chip")].map((e) => Math.round(e.getBoundingClientRect().top)), n: c.querySelectorAll(".ds-chip").length } : null };
    });
    const lifts = () => page.evaluate(() => { const mk = (cls) => { const d = document.createElement("div"); d.className = cls; document.body.appendChild(d); return d; };
      const toast = mk("cv-toast show"), notice = mk("cv-notice"); const out = { toast: getComputedStyle(toast).bottom, notice: getComputedStyle(notice).bottom }; toast.remove(); notice.remove(); return out; });
    const inset = () => page.evaluate(() => window.__dcIslandInset());
    const before = await geo(), insetBefore = await inset();
    assert.equal(before.row.h, rowH, "рядок у спокої"); assert.equal(before.isl.h, rowH); assert.equal(before.chips, null);
    assert.deepEqual(await lifts(), { toast: "64px", notice: "106px" });
    ctl.view = sess("done"); ctl.recent = PAGES; await poll(page);
    await page.waitForFunction(() => document.querySelectorAll("#hud .ds-island__chips .ds-chip").length === 8, null, { timeout: 9000 });
    await page.waitForTimeout(600);
    const after = await geo(), insetAfter = await inset();
    const toastBottom = await page.evaluate(() => { const d = document.createElement("div"); d.className = "cv-toast show"; document.body.appendChild(d);
      const b = d.getBoundingClientRect().bottom; d.remove(); return b; });
    assert.equal(after.row.h, rowH, "рядок у done");
    assert.equal(after.chips.h, chipsH, "рядок чипів = --ds-h-island-chips");
    assert.equal(after.isl.h, rowH + chipsH, "острівець у done = рядок + чипи");
    assert.equal(insetAfter - insetBefore, chipsH, "відступ полотна (islandInsetOver) мусить рости рівно на рядок чипів: острівець у done не перекриває полотно");
    assert.ok(toastBottom <= after.chips.top, `тост (${toastBottom}) нижче верху рядка чипів (${after.chips.top})`);
    assert.equal(new Set(after.chips.tops).size, 1, `чипи не в один рядок: ${after.chips.tops}`);
    assert.equal(after.chips.scroll, true, "вісім чипів мусять прокручуватись, а не розпирати острівець");
    assert.equal(after.isl.w, before.isl.w, "чипи розширили острівець");
    assert.equal(after.tools.x, before.tools.x, "інструменти зсунулись, коли прийшов done");
    assert.deepEqual(await lifts(), { toast: `${64 + chipsH}px`, notice: `${106 + chipsH}px` }, "тост не піднято над чипами");
    ctl.view = null; ctl.recent = []; await poll(page); await stateIs(page, "idle");
    await page.waitForFunction(() => !document.querySelector("#hud .ds-island__chips:not([data-leaving])"));
    await page.waitForTimeout(400);
    assert.deepEqual(await lifts(), { toast: "64px", notice: "106px" }, "тост лишився піднятим без чипів");
  } finally { await page.close(); }
});

for (const lang of ["uk", "en"]) {
  test(`F (${lang}): чипи — змінені сторінки з підписом; клік відкриває сторінку`, async () => {
    Object.assign(ctl, { view: sess("done"), hook: "ok", recent: ["home", "p5"] });
    const page = await open({ lang });
    try {
      await page.waitForFunction(() => document.querySelectorAll("#hud .ds-island__chips .ds-chip").length === 2, null, { timeout: 9000 });
      const names = await page.$$eval('#pages-panel [data-page="home"] .row-name, #pages-panel [data-page="p5"] .row-name', (els) => els.map((e) => e.textContent.trim()));
      assert.deepEqual(await page.$$eval("#hud .ds-island__chips .ds-chip", (els) => els.map((e) => e.textContent.trim())), names);
      assert.equal((await page.locator("#hud .ds-island__chips-label").textContent()).trim(), SPEC_CHANGED[lang]);
      await shoot(page, lang, "done-chips");
      await page.click('#hud .ds-island__chips .ds-chip[data-val="p5"]');
      await page.waitForSelector('#pages-panel [data-page="p5"][aria-selected="true"]', { timeout: 8000 });
    } finally { await page.close(); }
  });
}

test("G: інструменти поруч із капсулою на місці й клікабельні; пілюля відкриває панель агента, приціл (G) її не натискає; «+» нема (0.42)", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open();
  try {
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CanvasInspector, null, { timeout: 15000 });
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited, null, { timeout: 15000 });   // приціл цілить у шар рамки
    assert.deepEqual(await acts(page), ["agent", "cmtaim", "inspector", "feedback"]);   // B2b: кнопка групи «Коментарі» — `cmtaim`
    assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» нема");
    const small = await page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.act, Math.min(r.width, r.height)]; }).filter(([, m]) => m < 28));
    assert.deepEqual(small, [], "ціль кліку менша за 28");
    const pill = page.locator('#hud [data-island="agent"][data-act="agent"]');
    assert.equal(await page.locator("#hud .ds-island__tally").count(), 0, "B2a: нуль не малюється");
    await pill.click(); await page.waitForSelector("#agent-panel:not([hidden])");
    assert.equal(await pill.getAttribute("aria-pressed"), "true");
    await pill.click(); await page.waitForSelector("#agent-panel", { state: "hidden" });
    assert.equal(await pill.getAttribute("aria-pressed"), "false");
    await armAim(page); await page.waitForFunction(() => window.__dcCmtAim() === true);
    assert.equal(await page.locator("#agent-panel").evaluate((e) => e.hidden), true, "приціл панель агента не відкриває");
    assert.equal(await page.locator("#hud .ds-island__top").count(), 0, "і секції над острівцем не відкриває");
    assert.equal(await pill.getAttribute("aria-pressed"), "false", "приціл пілюлю не натискає");
    await armAim(page); await page.waitForFunction(() => window.__dcCmtAim() === false);
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("H: правки Флоу — рядки таблиці 8.1: чекають → waiting (сильніше за сесію), в роботі → editing (слабше за сесію)", async () => {
  /* Число «чекають на вас» — з карток, а вони є лише з шаром просторів (так і працюють дизайнери): свій сервер над тією самою текою задачі. */
  const srv = await startServer(null, { portBase: PORT_BASE + 400, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: path.dirname(path.dirname(it1)), title: "Задача" } } }] });
  try {
    for (const lang of ["uk", "en"]) {
      Object.assign(ctl, { view: null, hook: "ok", recent: [] });
      flowFiles([edit("fe_aaaaaa", 1, { status: "working", replies: QUESTION })]);
      let page = await open({ lang, base: srv.url }); await openFlow(page);
      await stateIs(page, "waiting");
      /* Крок 6: «Тут» у «Флоу» рахує за прототипом v6 (острівець: картки, що чекають на дизайнера); правка з питанням стоїть у «Чекають на вас». */
      assert.equal((await page.locator('#hud [data-island="agent"] .ds-island__tally').textContent()).trim(), "1", "правка з питанням чекає власника");
      await introOver(page);
      assert.equal((await read(page)).pose, "ask");
      await shoot(page, lang, "waiting-flow-edits");
      ctl.view = sess("working", "dev"); await poll(page); await page.waitForTimeout(600);
      assert.equal((await read(page)).state, "waiting", "правки, що чекають, сильніші за working");
      await page.close();

      ctl.view = null;
      flowFiles([edit("fe_bbbbbb", 1, { status: "working" })]);
      page = await open({ lang, base: srv.url }); await openFlow(page);
      await stateIs(page, "editing");
      await introOver(page);
      const s = await read(page);
      assert.equal(s.pose, SPEC_POSE.editing); assert.deepEqual(s.words, [SPEC_WORDS[lang].editing]);
      await shoot(page, lang, "editing");
      ctl.view = sess("working", "checks"); await poll(page); await stateIs(page, "checking");
      await page.close();
    }
  } finally { flowClean(); srv.child.kill(); }
});

test("Мова: перемикання UK→EN через ⌘K перебудовує статичні частини капсули (резерв ширини, підказка пілюлі, підписи); ширина стала в станах EN", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ lang: "uk" });
  try {
    await introOver(page);
    const stat = () => page.evaluate(() => {
      const isl = document.querySelector("#hud .ds-island"), pill = isl.querySelector(".ds-island__pill");   // B2a: «+» і лічильника нема — пілюля одна
      return { pillDesc: pill.getAttribute("aria-description"), group: isl.querySelector(".ds-island__agent").getAttribute("aria-label"),
        tip: pill.getAttribute("data-tip"), reserve: [...isl.querySelectorAll("[data-reserve]")].map((e) => e.textContent).sort(),
        tools: document.getElementById("isl-tools") === isl.querySelector(".ds-island__tools #isl-tools"), act: [pill.dataset.act] };
    });
    assert.equal((await stat()).pillDesc, SPEC_PILL_TIP.uk);
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("English");
    await page.keyboard.press("Enter");
    await page.waitForFunction((x) => document.querySelector('#hud [data-island="agent"]')?.getAttribute("aria-description") === x, SPEC_PILL_TIP.en, { timeout: 8000 });
    const s = await stat();
    assert.equal(s.pillDesc, SPEC_PILL_TIP.en); assert.equal(s.group, SPEC_NAME.en); assert.equal(s.tip, SPEC_PILL_TIP.en, "підказка пілюлі — дія («Відкрити агента…»), назва лишається в aria-label");
    assert.deepEqual(s.reserve, [...new Set(Object.values(SPEC_WORDS.en))].sort(), "резерв ширини лишився українським");
    assert.equal(s.tools, true, "вузол інструментів мусить лишитись тим самим і стояти в капсулі");
    assert.deepEqual(s.act, ["agent"], "міст data-act втрачено");
    const widths = new Set();
    for (const [state, view] of SESSION) {
      ctl.view = view; await poll(page); await stateIs(page, state); await page.waitForTimeout(450);
      widths.add((await read(page)).capsule.w);
    }
    assert.equal(widths.size, 1, `ширина капсули скаче в EN: ${[...widths]}`);
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("«Підключити» / «Відключити» на екрані «Підключення» острівець не вимикають: він лишається в спокої («Агент») з хуком і без нього", async () => {
  /* Справжній сервер і справжній хук: стан хука береться з тієї ж відповіді `/api/agents-md`, що її міняють кнопки розділу. */
  const fx = taskFixture({ html, pages: PAGES });
  const srv = await startServer(null, { portBase: PORT_BASE + 300, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: fx.dir, title: "Задача" } } }],
    env: { CLAUDE_CONFIG_DIR: "" } });
  mkdirSync(path.join(srv.home, ".claude"));                      // рядок Claude Code є лише для знайденого клієнта (план В)
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ base: srv.url, realHook: true });
  try {
    await stateIs(page, "idle"); await page.waitForTimeout(600);
    assert.equal(await page.locator('#hud .ds-island[data-state="off"]').count(), 0);
    await page.click('[data-act="settings"]');
    await page.waitForSelector(".set-nav", { timeout: 15000 });
    await page.click('.set-nav [data-v="agents"]');
    await page.click('[data-agent="claude"] [data-v="agent"]');
    await page.waitForSelector('[data-agent="claude"][data-state="ok"]', { timeout: 15000 });
    await stateIs(page, "idle");
    await page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
    await page.click('[data-agent="claude"] [data-v="agent"]');
    await page.waitForSelector('[data-agent="claude"][data-state="missing"]', { timeout: 15000 });
    await stateIs(page, "idle"); await page.waitForTimeout(600);
    assert.equal(await page.locator('#hud .ds-island[data-state="off"]').count(), 0);
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); srv.child.kill(); }
});

test("Задачі (домівка): жива область приглушена; зміна стану на домівці нічого не кладе в доступну область", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open();
  try {
    await introOver(page);
    await page.click('#tabs [data-act="home"]');
    await page.waitForFunction(() => document.body.classList.contains("home-open"));
    const muted = () => page.evaluate(() => { const l = document.querySelector("#hud .ds-island__live");
      return { display: getComputedStyle(l).display, hidden: l.offsetParent === null }; });
    assert.deepEqual(await muted(), { display: "none", hidden: true }, "на домівці жива область мусить бути приглушена");
    ctl.view = sess("waiting"); await poll(page); await stateIs(page, "waiting");
    assert.deepEqual(await muted(), { display: "none", hidden: true }, "зміна стану не відкриває область");
    assert.equal(await page.evaluate(() => document.querySelector("#hud .ds-island__agent") .offsetParent), null, "капсула на домівці прихована");
    await page.click('#tabs [data-act="tab"]');
    await page.waitForFunction(() => !document.body.classList.contains("home-open"));
    assert.notEqual((await muted()).display, "none", "поза домівкою область знову в доступному дереві (екранний читач)");
  } finally { await page.close(); }
});
