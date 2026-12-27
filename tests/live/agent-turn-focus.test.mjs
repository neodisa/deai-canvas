/**
 * Набір дизайнера не губиться, коли Chromium заводить процес іншого імені (C2).
 *
 * ⛔ Чому не Playwright. Кадр з `127.0.0.1` під оболонкою на `localhost` — інший сайт, тобто інший процес. Коли процесу того імені ще нема, клік у макет,
 * зроблений, доки такий кадр вантажиться, губиться: поле макета втрачає фокус, літери йдуть у нікуди, а сторож набору бачить це не завжди. Робить це сам
 * браузер. Під Playwright так стається в 7 % спроб, по сирому CDP — у 37 %, тож випадок на Playwright був би охоронцем, який не вміє впасти. Тут браузер
 * той самий (Chromium з Playwright), але кероване напряму: без під'єднання до рамок, літери — `Input.dispatchKeyEvent`.
 *
 * Лік — тримач: порожня рамка того імені, що живе весь час вікна, тож процес не заводиться наново з кожним кадром. Сторож лишається, і випадок проходить
 * увесь шлях: відправка → кімната → клік → набір. Кожна спроба — новий сервер і новий браузер: інакше процес лишився б від попередньої.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { FAKE } from "./_agent-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";
import { VIEW, stop } from "./_spaces-kit.mjs";

const FOCUS_PORT_BASE = 23600;
/** Дві спроби, по чотири кожної:
 *  `hand` — справжній клік мишею через 0 і 20 мс після вставки першої кімнати (подія доходить ще мс за 30). Губить лише тоді, коли клік випередив
 *  завантаження кадру: на тихій машині кадр часом устигає першим, тож самі ці спроби лиха не гарантують (без тримача — від 1 з 8 до 8 з 8 за прогін);
 *  `script` — фокус у поле макета тим самим тиком, що вставка (`pointerdown` для сторожа й `focus()`): випереджає завантаження завжди. Без тримача
 *  губить кожна така спроба — саме вони роблять випадок червоним напевно. */
const TRIALS = [["script", 0], ["hand", 0], ["script", 0], ["hand", 20], ["script", 0], ["hand", 0], ["script", 0], ["hand", 20]];
/** Клік пізніший за це після вставки вже нічого не доводить (зайнята машина): спробу повторюємо. */
const LATE_MS = 60;
const LETTERS = 10;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOCKUP = () => '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;font:16px sans-serif"><h1>title</h1>'
  + '<p>some text of the page to anchor the picture</p><textarea id="t" style="width:300px;height:80px"></textarea></body></html>';
/* Те, що набір тестів сіє в кожну сторінку (`quietAgentsOffer`): без діалогу підключення й з агентом у панелі. */
const SEED = () => {
  const version = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
  return `(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return String(k).startsWith("dc-agents-offer:") ? ${JSON.stringify(version)} : get.call(this, k); };
    try { if (get.call(localStorage, "dc-agent-place") === null) localStorage.setItem("dc-agent-place", "panel"); } catch {} })()`;
};

/** Chromium з налагоджувальним портом і одна вкладка по сирому CDP. */
async function browser(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-focus-"));
  const child = spawn(chromium.executablePath(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run",
    "--no-default-browser-check", "--use-mock-keychain", `--window-size=${VIEW.width},${VIEW.height}`, "about:blank"], { stdio: "ignore" });
  const gone = new Promise((done) => child.once("exit", done));
  const close = async () => { child.kill("SIGTERM"); await gone; rmSync(dir, { recursive: true, maxRetries: 5, retryDelay: 100 }); };
  t.after(async () => { if (child.exitCode === null && !child.signalCode) await close(); });
  const until = Date.now() + 30000;
  let port = 0, target = null;
  while (!target) {
    assert.ok(Date.now() < until, "Chromium не відкрив налагоджувальний порт за 30 с");
    await sleep(50);
    try {
      port ||= Number(readFileSync(path.join(dir, "DevToolsActivePort"), "utf8").split("\n")[0]);
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page");
    } catch { /* ще не готово */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (!w) return; wait.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result); };
  const send = (method, params = {}) => new Promise((done, fail) => { wait.set(++id, [done, fail]); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send, run,
    close: async () => { ws.close(); await close(); },
    until: async (expression, what, ms = 30000) => {
      const end = Date.now() + ms;
      while (!(await run(`!!(${expression})`).catch(() => false))) { assert.ok(Date.now() < end, what); await sleep(50); }
    },
    click: async ({ x, y }) => { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    letter: async () => {
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "x", code: "KeyX", text: "x", windowsVirtualKeyCode: 88 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "x", code: "KeyX", windowsVirtualKeyCode: 88 });
    },
  };
}

const DOC = 'document.querySelector("#frame")?.contentDocument';
const PANEL = "#agent-panel";
const centre = (sel) => `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`;

/** Одна спроба: відправка з чату, клік у поле макета через `delay` мс після вставки кімнати, десять літер. */
async function trial(t, kind, delay) {
  const tasks = { t1: { dir: taskFixture({ html: MOCKUP }).dir, title: "Задача t1" } };
  const server = await startServer(null, { portBase: FOCUS_PORT_BASE, env: { DEAI_AGENT_CLAUDE_CMD: FAKE("perm_two_writes") }, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks }] });
  t.after(() => stop(server.child));
  const b = await browser(t);
  await b.send("Page.enable");
  await b.send("Emulation.setDeviceMetricsOverride", { width: VIEW.width, height: VIEW.height, deviceScaleFactor: 1, mobile: false });
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: SEED() });
  await b.send("Page.navigate", { url: `${server.url.replace("127.0.0.1", "localhost")}/app/` });
  await b.until(`${DOC}?.querySelector("#t") && document.querySelector("#frame").contentWindow.CommentLayer?._algo`, "макет із шаром коментарів не піднявся");
  await b.until(`document.querySelector('#hud [data-island="agent"][data-act="agent"]')`, "нема кнопки агента");
  await b.run(`document.querySelector("${PANEL}")?.hidden !== false && document.querySelector('#hud [data-island="agent"][data-act="agent"]').click()`);
  await b.until(`document.querySelector('${PANEL}:not([hidden]) [data-agm="ways"] [data-value="inside"]')`, "панель «Агент» не відкрилась");
  await b.run(`document.querySelector('${PANEL} [data-agm="ways"] [data-value="inside"]').click()`);
  await b.until(`document.querySelector('${PANEL} [data-agm="tabs"] [data-value="chat"]')`, "нема вкладок");
  await b.run(`document.querySelector('${PANEL} [data-agm="tabs"] [data-value="chat"]').click()`);   // поле — на «Чаті»
  const area = `${PANEL} [data-agm="composer"] .ds-reply__ta`;
  await b.until(`document.querySelector('${area}')`, "нема поля відправки");
  await sleep(500);                                             // панель домальовується: кнопка відправки ще може переїхати
  await b.click(await b.run(centre(area)));
  await b.send("Input.insertText", { text: "bigger title" });
  await b.until(`document.querySelector('${PANEL} [data-agm-act="send"]:not([disabled])')`, "кнопка відправки не ввімкнулась");
  const inserted = b.run(`new Promise((done) => {
    const seen = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.tagName === "IFRAME" && n.src.includes("shot-room")) { seen.disconnect(); window.__room = performance.now(); n.addEventListener("load", () => { window.__loaded = performance.now() - window.__room; }, { once: true });
      if (${kind === "script"}) { const f = document.querySelector("#frame"), t = f.contentDocument.querySelector("#t"); t.dispatchEvent(new f.contentWindow.PointerEvent("pointerdown", { bubbles: true })); f.contentWindow.focus(); t.focus(); }
      done(true); } });
    seen.observe(document.body, { childList: true });
    const d = ${DOC}; d.querySelector("#t").addEventListener("pointerdown", () => { window.__down = performance.now(); }, { once: true });
    setTimeout(() => done(false), 20000);
  })`);
  const point = await b.run(`(() => { const f = document.querySelector("#frame").getBoundingClientRect(), r = ${DOC}.querySelector("#t").getBoundingClientRect(); return { x: Math.round(f.x + r.x + 40), y: Math.round(f.y + r.y + 30) }; })()`);
  await sleep(100);                                             // спостерігач уже стоїть
  await b.click(await b.run(centre(`${PANEL} [data-agm-act="send"]`)));
  assert.equal(await inserted, true, "свідок: після відправки кімнату знімка не вставлено, нема чого перевіряти");
  if (kind === "hand") { await sleep(delay); await b.click(point); }
  for (let i = 0; i < LETTERS; i++) { await b.letter(); await sleep(30); }
  await sleep(300);
  const got = await b.run(`(() => { const d = ${DOC}, t = d.querySelector("#t"); return { got: t.value.length, caret: document.activeElement?.id === "frame" && d.activeElement === t,
    at: window.__down === undefined ? null : Math.round(window.__down - window.__room), loaded: Math.round(window.__loaded ?? -1), shell: document.activeElement?.tagName, inside: d.activeElement?.tagName }; })()`);
  await b.close();
  await stop(server.child);
  return { kind, delay, ...got };
}

test("клік у макет одразу після відправки: набране доходить до поля (щонайбільше одна літера мимо), курсор там же", { timeout: 300000 }, async (t) => {
  const done = [];
  for (const [kind, delay] of TRIALS) {
    let x = null;
    for (let i = 0; i < 3 && !(x && x.at !== null && x.at <= LATE_MS); i++) done.push(x = await trial(t, kind, delay));
    assert.ok(x.at !== null && x.at <= LATE_MS, `клік ${kind}/${delay} тричі не встиг за ${LATE_MS} мс: машина зайнята, доводити нема чим`);
  }
  const bad = done.filter((x) => x.got < LETTERS - 1 || !x.caret);
  t.diagnostic(done.map((x) => `${x.kind} ${x.delay}: клік ${x.at}, кадр ${x.loaded}: ${x.got}/${LETTERS}${x.caret ? "" : ` ${x.shell}>${x.inside}`}`).join(" · "));
  assert.equal(bad.length, 0, `набір загубився у ${bad.length} спробах із ${done.length}`);
});
