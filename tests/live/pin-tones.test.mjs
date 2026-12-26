/**
 * Тони пінів «Тут» (B2b, Task 4) наживо. Частина А — справжній шар коментатора на сторінці (як `commenter-host.test.mjs`, сервера нема): що рахує шар зі списків хоста.
 * Частина Б — застосунок з ПІДРОБНИМ `claude`: пачка → відправка → у роботі → закрито агентом → зроблено; номери ті самі в списку знімка й на макеті.
 *   А1 без хоста й без списків — пінів без тону, <style data-cl-tones> нема, закритий коментар не малюється
 *   А2 batch / work / done / ask на потрібних пінах; бурштин сильніший; закритий пін зʼявляється лише поки в `done`
 *   А3 зелена крапка — токен ДС `--ds-ok`; з `prefers-reduced-motion: reduce` не пульсує
 *   А4 номер на піні = `n` знімка
 *   Б1 пачка (контур) → хід іде (чорнило + крапка) → агент закрив пін → хід завершився (галочка) → наступна відправка галочку знімає
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { addToChat, FAKE, ROOT as KIT_ROOT, addPin, boot as bootKit, openInside, persisted, send } from "./_agent-kit.mjs";

const PORT_BASE = 48300;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUNDLE = readFileSync(path.join(ROOT, "app", "vendor", "comment-layer.min.js"), "utf8");
const PAGE = '<!doctype html><html><body style="margin:40px"><main><h1 id="t">Заголовок</h1><p id="p">Абзац для коментаря</p></main></body></html>';
const SH = "document.querySelector('[data-comment-layer]').shadowRoot";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

/** Шар на порожній сторінці: піни a, b, c відкриті (a — агентський, `lg`), d закритий; кожен має своє місце від постачальника полотна. */
async function layer({ host = true, reduced = false, round = false, scale = 1 } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: scale, reducedMotion: reduced ? "reduce" : "no-preference" });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(({ host, round }) => {
    const mk = (id, n, status, aud) => ({ id, author: "Т", text: id, status, fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "13.12.2026 10:00", _aud: aud });
    const mem = [mk("a", 7, "open", "local"), mk("b", 8, "open", "local"), mk("c", 9, "open", "local"), mk("d", 10, "resolved", "local")];
    if (round) mem.push(mk("e", 11, "open", "project"), mk("f", 12, "open", "project"), mk("g", 13, "open", "project"), mk("h", 14, "resolved", "project"));   // круглі піни (аудиторія без позначки-логотипа)
    const anchors = { place: (pins) => pins.map((c, i) => ({ key: c.id, ids: [c.id], x: 100 + i * 60, y: 100, vis: true })), subscribe: () => {}, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Т" }, anchors, host: host ? {} : undefined,
      audiences: round ? [{ id: "local", label: "L", mark: "agent" }, { id: "project", label: "P" }] : [{ id: "local", label: "L", mark: "agent" }] });
  }, { host, round });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length >= 3`);
  return page;
}
const classes = (page) => page.evaluate(`[...${SH}.querySelectorAll('.cp .pin')].map((p) => [p.textContent.trim(), ['batch', 'work', 'done', 'ask', 'fresh', 'agent'].filter((k) => p.classList.contains(k)).join('+')])`);
const set = (page, s) => page.evaluate((x) => window.CommentLayer.setPinState(x), s);

test("А1: без хоста й без списків — піни без тону, <style data-cl-tones> нема, закритий коментар не малюється", async () => {
  for (const host of [false, true]) {
    const page = await layer({ host });
    assert.deepEqual((await classes(page)).map((x) => x[0]), ["7", "8", "9"], "лише відкриті");
    assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 0);
    if (host) {
      await set(page, { fresh: ["a"] });                     // старий виклик без списків «Тут»: стилів тонів і далі нема
      assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 0);
    }
    await page.close();
  }
});

test("А2: batch / work / done / ask на потрібних пінах; бурштин сильніший; закритий пін зʼявляється лише поки в `done`", async () => {
  const page = await layer();
  await set(page, { batch: ["a"], work: ["b"], ask: ["c"], done: ["d"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
  assert.deepEqual(await classes(page), [["7", "batch"], ["8", "work"], ["9", "ask"], ["10", "done"]]);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 1);
  await set(page, { batch: ["a", "b"], work: ["b"], ask: ["b"], fresh: ["a", "b", "c"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  assert.deepEqual(await classes(page), [["7", "batch"], ["8", "ask"], ["9", "fresh+agent"]], "бурштин > у роботі > пачка; пін без тону «Тут» лишається «новим» (і агентським: аудиторія цього шару — агентська); тон витісняє «нове»");
  await set(page, {});
  assert.deepEqual((await classes(page)).map((x) => x[1]), ["agent", "agent", "agent"], "порожні списки знімають усі тони (лишається агентська позначка аудиторії), закритий пін зник");
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 1, "<style> не плодиться");
  await page.close();
});

test("А3: зелена крапка лише на `work`, 7 px, токен ДС `--ds-ok`; зі `prefers-reduced-motion: reduce` не пульсує, інакше — пульсує", async () => {
  for (const reduced of [false, true]) {
    const page = await layer({ reduced });
    await set(page, { work: ["a"], done: ["d"] });
    await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
    const dot = await page.evaluate(`(() => { const p = ${SH}.querySelector('.cp .pin.work'); const s = getComputedStyle(p, '::after'); const d = getComputedStyle(${SH}.querySelector('.cp .pin.done'), '::after'); return { bg: s.backgroundColor, anim: s.animationName, w: s.width, doneDot: d.content }; })()`);
    assert.equal(dot.bg, "rgb(108, 208, 146)", "--ds-ok");
    assert.equal(dot.w, "7px", "розмір крапки як на дошці");
    assert.equal(dot.doneDot, "none", "на `done` крапки нема: живий лише `work` (правило 6 спеки §7)");
    assert.equal(dot.anim === "none", reduced, `анімація: ${dot.anim} (reduced=${reduced})`);
    await page.close();
  }
});

const BOX = async (page, id) => { await page.waitForTimeout(450); return boxOf(page, id); };   // перехід фону пина — 0.32 с: читаємо, коли він скінчився
const boxOf = (page, id) => page.evaluate((id) => { const p = [...document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".cp .pin")].find((x) => x.textContent.trim() === id); const c = getComputedStyle(p); return { lg: p.classList.contains("lg"), bg: c.backgroundColor, shadow: c.boxShadow, color: c.color }; }, id);
const CLEAR = "rgba(0, 0, 0, 0)";

test("А5 (F-8): піни-логотипи в batch, work, done лишаються без коробки (фон прозорий, box-shadow none); круглі мають свої тони; вибраний пін у ask, work, batch, done зберігає кільце", async () => {
  const page = await layer({ round: true });
  await set(page, { batch: ["a", "e"], work: ["b", "f"], done: ["d", "h"], ask: ["c"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 8`);
  for (const [id, tone] of [["a", "batch"], ["b", "work"], ["d", "done"]]) {
    const b = await BOX(page, { a: "7", b: "8", d: "10" }[id]);
    assert.equal(b.lg, true, `${id}: пін-логотип`);
    assert.equal(b.bg, CLEAR, `${tone} на логотипі: фон прозорий (жодної коробки за логотипом)`);
    assert.equal(b.shadow, "none", `${tone} на логотипі: box-shadow none`);
    if (tone === "batch") assert.equal(b.color, "rgb(24, 24, 24)", "номер на контурному логотипі — чорнило (заливки нема, білий зник би)");
  }
  const e = await BOX(page, "11"), f = await BOX(page, "12"), h = await BOX(page, "14");
  assert.equal(e.lg || f.lg || h.lg, false, "e, f, h — круглі");
  assert.equal(e.bg, CLEAR, "batch: фон порожній");
  assert.match(e.shadow, /inset/, "batch: контур");
  assert.equal(f.bg, "rgb(24, 24, 24)", "work: чорнило");
  assert.equal(h.bg, "rgb(253, 253, 253)", "done: папір");
  for (const [tone, id, n] of [["ask", "g", "13"], ["work", "f", "12"], ["batch", "e", "11"], ["done", "h", "14"]]) {
    await set(page, { batch: ["e"], work: ["f"], done: ["h"], ask: ["g"], selected: id });
    await page.waitForFunction((id) => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".cp .pin.sel") !== null, id);
    const b = await BOX(page, n);
    assert.match(b.shadow, /3\.5px/, `вибраний пін у ${tone} зберігає кільце: ${b.shadow}`);
  }
  await page.close();
});

test("А4: номер на піні — `n` знімка (одне джерело з чипами й списком)", async () => {
  const page = await layer();
  await set(page, { batch: ["a"], done: ["d"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
  const pins = await classes(page);
  const snap = await page.evaluate(() => window.CommentLayer.snapshot().comments.map((c) => [String(c.n), c.id]));
  const byId = Object.fromEntries(snap.map(([n, id]) => [id, n]));
  assert.deepEqual(pins.map((x) => x[0]), [byId.a, byId.b, byId.c, byId.d]);
  await page.close();
});

/* ---- Б: застосунок ---- */
const fakeWithLog = (scenario) => {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  return { cmd, log, release: () => writeFileSync(`${log}.release`, "") };
};
const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(KIT_ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1)).result;
}
/** Другий пін на тому ж заголовку, але далі праворуч: перший пін уже стоїть у кінці заголовка, і клік туди влучив би в нього (`addPin` кіта клікає на 120 px). */
async function addPinFar(page, text, y) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  const b = await page.locator("#frame").boundingBox();
  await page.mouse.move(b.x + 600, b.y + y); await page.mouse.down(); await page.mouse.up();
  const ta = page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose textarea");
  await ta.fill(text);
  await ta.press("Enter");
}
const frameTones = (page) => page.locator("#frame").contentFrame().locator("[data-comment-layer] .pin")
  .evaluateAll((pins) => pins.map((p) => [p.textContent.trim(), ["batch", "work", "done", "ask"].filter((k) => p.classList.contains(k)).join("+")]));

test("А6 (tidy): бульбашка підказки при наведенні на пін у роботі — чорнильна (`ink`), як і сам пін; на піні пачки — ні", async () => {
  const page = await layer();
  await set(page, { batch: ["a"], work: ["b"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  const bub = async (n) => {
    await page.evaluate(`(() => { const p = [...${SH}.querySelectorAll('.cp .pin')].find((x) => x.textContent.trim() === '${n}'); p.onmouseenter(); })()`);
    return page.evaluate(`${SH}.querySelector('.pinpop .bub')?.className ?? null`);
  };
  assert.match(await bub(8), /\bink\b/, "у роботі — чорнильна бульбашка");
  assert.doesNotMatch(await bub(7), /\bink\b/, "пачка (контур) — бульбашка без чорнила: `agent` лишається єдиною причиною для `a`");
  await page.close();
});

test("Б1: пачка (контур) → хід іде (чорнило і крапка) → агент закрив пін → хід завершився (галочка) → наступна відправка галочку знімає", async (t) => {
  const fake = fakeWithLog("hold_release");
  const { server, page } = await bootKit(browser, t, PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  const onH1 = Math.round(h1.y - box.y + h1.height / 2);          // пін у порожньому місці сторінки маркера не має: клікаємо по заголовку макета
  await addPin(page, "Перша правка", onH1);
  await persisted(page, "Перша правка");
  await addToChat(page, "Перша правка");                            // сам у пачку пін не лягає: «Додати в чат»
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("batch")), null, { timeout: 15000 });
  const batchN = (await frameTones(page))[0][0];
  await send(page).click();
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("work")), null, { timeout: 20000 });
  assert.equal((await frameTones(page))[0][0], batchN, "номер не змінився між тонами");
  const pins = await page.evaluate(async () => (await (await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json()));
  const first = (Array.isArray(pins) ? pins : pins.comments).find((c) => String(c.text).includes("Перша"));
  const r = mcpCall(server, "comment_resolve", { ids: [String(first.id).slice(0, 8)], reason: "готово" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("done")), null, { timeout: 40000 });
  assert.equal((await frameTones(page))[0][0], batchN, "номер на галочці той самий");
  await addPinFar(page, "Друга правка", onH1);                      // нова пачка: це ще не відправка — галочка лишається
  await persisted(page, "Друга правка");
  await addToChat(page, "Друга правка");
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("batch")), null, { timeout: 15000 });
  assert.ok((await frameTones(page)).some(([, c]) => c === "done"), "галочка живе до відправки");
  await send(page).click();                                       // наступна відправка: новий хід — і галочка зникає (закритий пін знову не малюється)
  await page.waitForFunction(() => ![...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("done")), null, { timeout: 20000 });
  assert.ok(!(await frameTones(page)).some(([, c]) => c.includes("done")), "відправка зняла галочку");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
