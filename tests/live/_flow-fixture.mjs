/**
 * Спільна жива фікстура Флоу 2, етап В (Т-В7a): ЄДИНИЙ набір допоміжних для живих тестів проходу, коментарів і експорту.
 * Файл НЕ `*.test.mjs` навмисно (`npm run test:live` бере лише їх). Імпорти не мають побічних ефектів, крім `_env.mjs`
 * (Playwright-кеш і git-ідентичність у тимчасовому HOME); модулі, яких ще нема (малювальник і друк — Т-В9), вантажаться ЛІНИВО.
 *
 * Життєвий цикл (у `test.before`/`test.after` файла):
 *   const env = await setupFlowFixture({ portBase });        // сервер + задача + знімки (t45: `holovna`, `poshuk` зі справжньою геометрією)
 *   …                                                         // `openFlow(flow)`, `putFlow(page, flow)`, …
 *   await teardownFlowFixture();                              // сервери, memo, браузер
 * `portBase` кожен файл бере СВІЙ (файли `node --test` крутить паралельно). Сторінки, відкриті `openFlow`/`openFlowWithTeam`/`page0`, самі знають
 * свою фікстуру: помічники, що беруть `page`, звертаються до її сервера (командна фікстура — окремий сервер).
 *
 * Допоміжні Б — власні копії форм зі `flow-edits.test.mjs` (там вони не експортуються; файл Б не чіпається): `put`, `readFileRaw`, `readJson`,
 * `post`, `revOf`, `page0`, `openFlowMode`, `openOverviewMode`, `commitRawFlow`, `FLOW_V3` (останнє вимагає `pages: ["welcome","home","signup"]`).
 * Допоміжні В: `openFlow`, `putFlow`, `withTitle`, `withoutNode`, `elementPoint`, `pinCenter`, `pinPoint`, `readComments`, `waitComment`, `createPinInFlow`, `zoomTo`, `sOf`.
 * Проходу 2: `openFlowWithTeam`, `openFlowSolo`, `armTool`, `openMockupMode`, `clickOnFrame`.
 * ⚠️ ЗАГЛУШКИ до Т-В9: `openPaintFixture`, `mountPrint` (потрібні `app/flow-export-png.js` і `app/flow-export.js`); клавіші C і G у «Флоу» є з Т-В10b і Т-В21.
 */
// 4d-4b: Playwright-кеш і git-ідентичність у тимчасовому HOME — ДО будь-якого запуску браузера/git
import "./_env.mjs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { shotKey } from "../../app/flow-model.js";
import { LOGO_TIP_X } from "../../app/logo.js";
import { startServer, taskFixture } from "./fixture.mjs";
import { startMemo } from "./_memo.mjs";
import { closeTeamComments, openTeamComments } from "./_comments-entry.mjs";
import { ANCHOR, TARGETS, shootAll, t45Task } from "./_t45-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const VIEW = { width: 1440, height: 900 };
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const CDN = "cdn.jsdelivr.net";

/* ── однотонний PNG без залежностей (знімки-заглушки для фікстур-сторінок) ── */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC_T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngChunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const STUBS = new Map();
/** Однотонний (світло-сірий) PNG `w×h`, або `rgb` (`[r,g,b]`). Буфер кешується за розміром і кольором. */
export function stubPng(w, h, rgb = [0xd8, 0xd8, 0xd8]) {
  const key = `${w}x${h}:${rgb.join(",")}`;
  if (!STUBS.has(key)) {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.alloc(1 + w * 3); row[0] = 0;
    for (let x = 0; x < w; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
    const raw = Buffer.alloc(row.length * h);
    for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
    STUBS.set(key, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]));
  }
  return STUBS.get(key);
}

/* ── стан фікстури ── */
let browser = null;
const envs = [];                    // усі підняті середовища (для teardown)
let CUR = null;                     // середовище за замовчуванням (`setupFlowFixture`)
const envOfPage = new WeakMap();    // сторінка → її середовище

const need = () => { if (!CUR) throw new Error("_flow-fixture: спершу `await setupFlowFixture({ portBase })`"); return CUR; };
const envFor = (page) => (page && envOfPage.get(page)) || need();

async function getBrowser() { return (browser ??= await chromium.launch()); }

function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}

const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};

/** Нова сторінка у власному контексті: усе поза 127.0.0.1 — `abort` (CDN jsdelivr — порожній скрипт); помилки сторінки збираються в `page.__errors`. Контекст закривається із сторінкою. */
async function newPage(env, viewport = VIEW) {
  const ctx = await (await getBrowser()).newContext({ viewport });
  await ctx.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  const page = await ctx.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  page.on("close", () => { ctx.close().catch(() => {}); });
  envOfPage.set(page, env);
  return page;
}

/**
 * Піднімає сервер і задачу.
 * @param {object} o
 * @param {number} o.portBase власна смуга портів файла.
 * @param {string[]} [o.pages] прості сторінки (`<body>id</body>`) замість t45 — для тестів, яким потрібні лише імена (`FLOW_V3`: welcome, home, signup); знімків тоді нема.
 * @param {boolean} [o.shoot=true] зняти кадри t45 (потрібні `openFlow`/`elementPoint`).
 * @param {boolean} [o.git=false] `git init` у теці задачі (для `commitRawFlow`).
 * @param {boolean} [o.spaces=false] сервер із шаром просторів (як працюють дизайнери): лише там панель «Агент» — перелік карток.
 */
export async function setupFlowFixture({ portBase, pages = null, shoot = true, git = false, spaces = false } = {}) {
  if (!Number.isInteger(portBase)) throw new Error("_flow-fixture: потрібен `portBase`");
  const fx = pages ? taskFixture({ html: (id) => `<!doctype html><meta charset="utf-8"><title>${id}</title><body>${id}</body>`, pages }) : t45Task();
  if (git) execFileSync("git", ["init", "-q"], { cwd: fx.dir });
  const server = await startServer(fx.dir, { portBase, title: "Флоу В",
    ...(spaces ? { spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { fixture: { dir: fx.dir, title: "Флоу В" } } }] } : {}) });
  const env = { kind: "main", portBase, dir: fx.dir, url: server.url, child: server.child, pages, memo: null };
  envs.push(env);
  CUR = env;
  if (!pages && shoot) {
    const r = await shootAll(env.url);
    if (!r.ok) throw new Error(`_flow-fixture: зʼємка не вдалась: ${JSON.stringify(r).slice(0, 300)}`);
  }
  return env;
}

/** Зупиняє сервери, memo й браузер. Безпечно викликати двічі. */
export async function teardownFlowFixture() {
  for (const env of envs.splice(0)) { try { env.child.kill(); } catch { /* вже зупинено */ } try { await env.memo?.close(); } catch { /* вже закрито */ } }
  CUR = null;
  const b = browser; browser = null;
  await b?.close().catch(() => {});
}

/* ═══════════ допоміжні етапу Б (власні копії; форма — як у `flow-edits.test.mjs`) ═══════════ */

export const FLOW_V3 = () => ({ version: 3, flows: [{ id: "a", title: "A", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "welcome", pos: { col: 1, row: 0 } }, { id: "n2", page: "home", pos: { col: 2, row: 0 } },
  { id: "n3", page: "signup", pos: { col: 3, row: 0 } }, { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", el: "go", label: "Go" }, { from: "n2", to: "n3" }, { from: "n3", to: "e" }], path: ["s", "n1", "n2", "n3", "e"] }] });

const fileOf = (env, it, name) => path.join(env.dir, "iterations", it, name);
export const put = (it, name, obj) => writeFileSync(fileOf(need(), it, name), typeof obj === "string" ? obj : JSON.stringify(obj));
export const readFileRaw = (it, name) => readFileSync(fileOf(need(), it, name), "utf8");
export const readJson = (it, name) => JSON.parse(readFileRaw(it, name));
export const post = (url, body, env = need()) => fetch(`${env.url}${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
export const revOf = async (it, env = need()) => (await (await fetch(`${env.url}/api/flow?it=${it}`)).json()).rev;
const EDITS = ["flow-edits.json", "flow-edits.json.bak", ".flow-edits.lock"];

/** СВІЖИЙ стан: `flow.json` (типово `FLOW_V3`), без журналу правок і його службових файлів; відкриває оболонку й чекає на інспектор рамки. */
export async function page0({ edits = null, viewport = VIEW, flow = FLOW_V3() } = {}) {
  const env = need();
  put("it1", "flow.json", flow);
  for (const n of EDITS) rmSync(fileOf(env, "it1", n), { force: true });
  if (edits) put("it1", "flow-edits.json", { version: 1, edits });
  const page = await newPage(env, viewport);
  await page.goto(`${env.url}/app/`);
  await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 15000 });
  return page;
}
export const openFlowMode = async (pageP) => { const page = await pageP; await page.click(MODE("flow")); await page.waitForSelector("#flow-root .fv-node"); return page; };
export const openOverviewMode = async (pageP) => { const page = await pageP; await page.click(MODE("overview")); await page.waitForSelector("#canvas:not([hidden])"); return page; };
/** Закріплює `flow.json` у git теки задачі (`setupFlowFixture({ git: true })`) і повертає короткий sha. */
export const commitRawFlow = (it, obj) => {
  const env = need();
  put(it, "flow.json", obj);
  execFileSync("git", ["add", "--", `iterations/${it}/flow.json`], { cwd: env.dir });
  execFileSync("git", ["-c", "user.name=live", "-c", "user.email=live@example.invalid", "commit", "-m", `flow ${it}: тест`, "--", `iterations/${it}/flow.json`], { cwd: env.dir });
  return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: env.dir, encoding: "utf8" }).trim();
};

/* ═══════════ допоміжні етапу В ═══════════ */

/** Пише `flow.json` через `/api/flow-save` (читає свіжий `rev`). `page` — лише щоб знайти сервер сторінки (командна фікстура — свій); `null` — основний. Повертає відповідь сервера. */
export const putFlow = (page, obj) => putFlowIn(envFor(page), obj);
async function putFlowIn(env, obj) {
  const res = await post("/api/flow-save", { it: "it1", flow: obj, rev: await revOf("it1", env) }, env);
  if (res?.ok === false) throw new Error(`putFlow: ${JSON.stringify(res).slice(0, 300)}`);
  return res;
}
/** Чисті копії флоу: нова назва ПЕРШОГО флоу / без вузла `id` (і без його ребер та рядка в `path`). Вхід не мутується. */
export const withTitle = (flow, title) => { const c = structuredClone(flow); c.flows[0].title = title; return c; };
export const withoutNode = (flow, id) => {
  const c = structuredClone(flow), f = c.flows[0], top = (r) => String(r).split("#")[0];
  f.nodes = f.nodes.filter((n) => n.id !== id);
  f.edges = f.edges.filter((e) => top(e.from) !== id && top(e.to) !== id);
  if (f.path) f.path = f.path.filter((x) => x !== id);
  return c;
};

/** Піни-«насіння» в локальний канал із СПРАВЖНІМ відбитком (`CommentLayerAnchor.fingerprint` у bare-сторінці): `[{page, target (CSS), text, aud?, status?}]`.
 *  `aud: "project"` (Т-В20b) — командний пін: рядок лягає в `memo` середовища з командним каналом (там він і з'являється в «Коментарях»: піни агента — в «Агенті», DВ10). */
async function seedFlowPins(env, seed) {
  const bare = await newPage(env, { width: 1280, height: 900 });
  const rows = [];
  let seq = 0;
  for (const s of seed) {
    await bare.goto(`${env.url}/commented?it=it1&page=${s.page}&bare=1`);
    await bare.addScriptTag({ content: ANCHOR });
    const fp = await bare.evaluate((sel) => { const el = document.querySelector(sel); return el ? window.CommentLayerAnchor.fingerprint(el, document.body) : null; }, s.target);
    if (!fp) throw new Error(`seed: немає цілі ${s.page} ${s.target}`);
    seq += 1;
    const team = s.aud === "project";
    rows.push({ id: `flow-seed-${team ? "team-" : ""}${s.page}-${seq}`, author: team ? "Колега" : "Фікстура", text: s.text ?? `Правка ${seq}`, status: s.status ?? "open", fp, htmlSnapshot: null, bornV: 1, ts: "28.11.2026 12:00",
      meta: { url: `${env.url}/commented?it=it1&page=${s.page}&ch=${team ? "project" : "local"}`, route: "/commented", version: `1/${s.page}`, iteration: "1", viewport: { w: 1280, h: 900 }, seq, sel: s.target } });
  }
  await bare.close();
  const isTeam = (c) => c.author === "Колега";
  const teamRows = rows.filter(isTeam), localRows = rows.filter((c) => !isTeam(c));
  if (teamRows.length) {
    if (!env.memo) throw new Error("seed: `aud: 'project'` потребує середовища з командним каналом (`openFlowWithTeam`)");
    env.memo.store.set(env.channel, [...(env.memo.store.get(env.channel) ?? []), ...teamRows]);
  }
  if (localRows.length || !teamRows.length) {
    const r = await fetch(`${env.url}/api/local-comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comments: localRows }) });
    if (!r.ok) throw new Error(`seed: /api/local-comments ${r.status}`);
  }
  return rows;
}

async function openFlowIn(env, flow, { seed = null, viewport = VIEW, mode = "flow" } = {}) {
  await putFlowIn(env, flow);
  if (seed?.length) await seedFlowPins(env, seed);
  const page = await newPage(env, viewport);
  await page.goto(`${env.url}/app/`);
  await page.waitForFunction(() => { const f = document.getElementById("frame"); return !!(f && f.contentWindow && f.contentWindow.CanvasInspector); }, null, { timeout: 20000 });
  if (mode === "flow") {
    await page.click(MODE("flow"));
    await page.waitForSelector("#flow-root .fv-node");
    await flowLayerReady(page);                        // 0.42: C/G цілять у шар виду, а до його готовності клавіша мовчить — тест, що тисне її одразу, програє гонку
    if (!env.pages) {                                  // справжні знімки: чекаємо, поки хоч один кадр завантажився (геометрію елементів дає сервер)
      await page.waitForFunction(() => [...document.querySelectorAll("#flow-root .fv-frame img.fv-img")].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
    }
  }
  return page;
}

/**
 * Відкриває «Флоу» на `flow` (v3, обʼєкт): пише `flow.json` через `/api/flow-save`, за потреби сіє піни (`opts.seed`), чекає вузли й перший знімок.
 * `opts`: `{ seed?: [{page, target, text}], viewport?, mode?: "flow" | "none" }` (`none` — лише оболонка). Повертає Playwright `page`.
 */
export const openFlow = (flow, opts = {}) => openFlowIn(need(), flow, opts);

/** Те саме, але сервер — із командним каналом (простір `mod`, модуль `memo-comments`, сервіс `memo` у процесі тесту): піни з `_aud: 'project'` лягають у `memo`. Піднімається ЛІНИВО й один раз. */
export async function openFlowWithTeam(flow, opts = {}) {
  const env = envs.find((e) => e.kind === "team") ?? await bootTeam(opts.portBase ?? need().portBase + 100);
  return openFlowIn(env, flow, opts);
}
/** Простір БЕЗ командного каналу (`capabilities.comments: null`, модуль коментарів не ввімкнено): `noTeamComments()` істинне — кнопки C нема, клавіша C діє як G (DВ4). Піднімається ЛІНИВО й один раз. */
export async function openFlowSolo(flow, opts = {}) {
  const env = envs.find((e) => e.kind === "solo") ?? await bootSolo(opts.portBase ?? need().portBase + 400);
  return openFlowIn(env, flow, opts);
}
async function bootSolo(portBase) {
  const fx = t45Task();
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Solo", id: "solo", color: "space-2", tasks: { fixture: { dir: fx.dir, title: "Флоу В · без команди" } } }],
    env: { PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  const env = { kind: "solo", dir: fx.dir, url: server.url, child: server.child, pages: null, memo: null };
  envs.push(env);
  const r = await shootAll(env.url);
  if (!r.ok) throw new Error(`_flow-fixture: зʼємка (без команди) не вдалась: ${JSON.stringify(r).slice(0, 300)}`);
  return env;
}
/**
 * Те саме, але на сервері ДВІ задачі (`fixture` = A, `tb` = B; обидві зняті, поточна — A): сценарії зміни задачі під час відкладеної дії. `flowB`/`seedB` — флоу й піни задачі B
 * (id піна однаковий для однакових `seed` — `seedFlowPins` нумерує з 1). Піднімається ЛІНИВО й один раз; на виході поточна задача сервера — A, сторінка відкрита на `flowA`.
 */
export async function openFlowTwoTasks(flowA, flowB, { seedA = null, seedB = null, portBase = null, viewport = VIEW } = {}) {
  const env = envs.find((e) => e.kind === "two") ?? await bootTwo(portBase ?? need().portBase + 200);
  const sw = (id) => post("/api/task-switch", { id }, env);
  await sw("tb"); await putFlowIn(env, flowB); await seedFlowPins(env, seedB ?? []); await sw("fixture");
  return openFlowIn(env, flowA, { seed: seedA ?? [], viewport });
}
/** Дві задачі (`fixture` = A, `tb` = B) І командний канал (`memo`, простір `mod`): як `openFlowTwoTasks`, але командні піни A (`seedA` з `aud: "project"`) видно в «Коментарях». */
export async function openFlowTwoTasksTeam(flowA, flowB, { seedA = null, seedB = null, portBase = null, viewport = VIEW } = {}) {
  const env = envs.find((e) => e.kind === "teamtwo") ?? await bootTwoTeam(portBase ?? need().portBase + 300);
  const sw = (id) => post("/api/task-switch", { id }, env);
  await sw("tb"); await putFlowIn(env, flowB); await seedFlowPins(env, seedB ?? []); await sw("fixture");
  return openFlowIn(env, flowA, { seed: seedA ?? [], viewport });
}
async function bootTwoTeam(portBase) {
  const memo = await startMemo();
  const A = t45Task(), B = t45Task();
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Mod", id: "mod", color: "space-3", tasks: { fixture: { dir: A.dir, title: "Флоу В · команда A" }, tb: { dir: B.dir, title: "Задача B" } } }],
    env: { DEAI_EXTRA_MODULES: path.resolve(ROOT, "tests/fixtures/modules"), PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  const env = { kind: "teamtwo", dir: A.dir, url: server.url, child: server.child, pages: null, memo, channel: "deai/mod/fixture" };
  envs.push(env);
  const en = await (await fetch(`${env.url}/api/module-enable`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ space: "mod", id: "memo-comments", settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" } }) })).json();
  if (en.ok !== true) throw new Error(`_flow-fixture: module-enable: ${JSON.stringify(en).slice(0, 300)}`);
  const sw = (id) => post("/api/task-switch", { id }, env);
  for (const id of ["fixture", "tb"]) {
    await sw(id);
    const r = await shootAll(env.url);
    if (!r.ok) throw new Error(`_flow-fixture: зʼємка (${id}) не вдалась: ${JSON.stringify(r).slice(0, 300)}`);
  }
  await sw("fixture");
  return env;
}
async function bootTwo(portBase) {
  const A = t45Task(), B = t45Task();
  const server = await startServer(A.dir, { portBase, title: "Флоу В · дві задачі", extraTasks: { tb: { dir: B.dir, title: "Задача B" } },
    env: { PLAYWRIGHT_BROWSERS_PATH: browsersPath() } });
  const env = { kind: "two", dir: A.dir, url: server.url, child: server.child, pages: null, memo: null };
  envs.push(env);
  const sw = (id) => post("/api/task-switch", { id }, env);
  for (const id of ["fixture", "tb"]) {
    await sw(id);
    const r = await shootAll(env.url);
    if (!r.ok) throw new Error(`_flow-fixture: зʼємка (${id}) не вдалась: ${JSON.stringify(r).slice(0, 300)}`);
  }
  await sw("fixture");
  return env;
}
async function bootTeam(portBase) {
  const memo = await startMemo();
  const fx = t45Task();
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Mod", id: "mod", color: "space-3", tasks: { fixture: { dir: fx.dir, title: "Флоу В · команда" } } }],
    env: { DEAI_EXTRA_MODULES: path.resolve(ROOT, "tests/fixtures/modules"), PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  const env = { kind: "team", dir: fx.dir, url: server.url, child: server.child, pages: null, memo, channel: "deai/mod/fixture" };
  envs.push(env);
  const en = await (await fetch(`${env.url}/api/module-enable`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ space: "mod", id: "memo-comments", settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" } }) })).json();
  if (en.ok !== true) throw new Error(`_flow-fixture: module-enable: ${JSON.stringify(en).slice(0, 300)}`);
  const r = await shootAll(env.url);
  if (!r.ok) throw new Error(`_flow-fixture: зʼємка команди не вдалась: ${JSON.stringify(r).slice(0, 300)}`);
  return env;
}

/**
 * Екранна точка (центр) першого елемента кадру `ref` (`n` чи `n#st`), що задовольняє `pred({tag, text, …})`: геометрія з `/shot-geo`, положення й масштаб — із `<img>` кадру.
 * Кадр мусить бути на екрані й завантаженим (`zoomTo(page, 1)` перед викликом). `opts.width` — ширина знімка в css-px (типово `geo.w`/1280).
 * ⚠️ `e.text` у геометрії — НОРМАЛІЗОВАНИЙ відбитком (нижній регістр, пробіли стиснуто): предикат пише `/підписатися/` або `/…/i`, не `/Підписатися/`.
 */
export async function elementPoint(page, ref, pred, { width } = {}) {
  const env = envFor(page), [top, st] = String(ref).split("#");
  const flow = JSON.parse(readFileSync(fileOf(env, "it1", "flow.json"), "utf8"));
  const node = flow.flows.flatMap((f) => f.nodes).find((n) => n.id === top);
  if (!node) throw new Error(`elementPoint: нема вузла ${top}`);
  let key = node.page;
  if (st !== undefined) {
    const s = (node.states ?? []).find((x) => x.id === st);
    if (!s) throw new Error(`elementPoint: нема стану ${ref}`);
    key = s.page ?? shotKey(node.page, s.state);
  }
  const g = await (await fetch(`${env.url}/shot-geo?it=it1&node=${encodeURIComponent(key)}`)).json();
  const e = g.els.find((x) => x.w > 0 && x.h > 0 && pred(x));
  if (!e) throw new Error(`elementPoint: у ${ref} нема елемента за предикатом`);
  const sel = st === undefined ? `.fv-node[data-node="${top}"] > .fv-frame img.fv-img` : `.fv-node[data-node="${top}"] .fv-state[data-ref="${ref}"] > .fv-frame img.fv-img`;
  const r = await page.evaluate((sel) => { const i = document.querySelector(sel); if (!i) return null; const b = i.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width }; }, sel);
  if (!r) throw new Error(`elementPoint: у ${ref} нема <img> кадру (знімок не завантажено?)`);
  const k = r.w / (width ?? g.w ?? 1280);
  return { x: r.l + (e.x + e.w / 2) * k, y: r.t + (e.y + e.h / 2) * k };
}

/** Центр першого піна коментатора (не кластера, не «поза кадром»), `{x, y}` у координатах вікна; кидає, якщо піна нема. */
export async function pinCenter(page) {
  const box = await page.locator("[data-comment-layer] .pin:not(.cluster):not(.off)").first().boundingBox();
  if (!box) throw new Error("pinCenter: піна на екрані нема");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Точка коментаря першого піна, `{x, y}` у координатах вікна (як `px/py` в overview-comments): у круглого — гострий нижній лівий
 *  кут бульбашки; у піна агента (силует логотипа, `.lg`, спека пінів 2.1) — кінчик хвоста, частка висоти `LOGO_TIP_X / 283` від
 *  лівого краю (ховер і вибір масштабують довкола кінчика, тож частка та сама). Порівнювати з точкою кліку — її; `pinCenter` — щоб
 *  клікнути по самому піну. */
export async function pinPoint(page) {
  const pin = page.locator("[data-comment-layer] .pin:not(.cluster):not(.off)").first();
  const box = await pin.boundingBox();
  if (!box) throw new Error("pinPoint: піна на екрані нема");
  const tip = await pin.evaluate((el) => el.classList.contains("lg")) ? box.height * LOGO_TIP_X / 283 : 0;
  return { x: box.x + tip, y: box.y + box.height };
}

/** Локальні коментарі задачі сторінки (`.dc-local-comments.json`) і, окремо, рядки командного сховища `memo` (лише командна фікстура). */
export function readLocalComments(page = null) {
  const env = envFor(page), f = path.join(env.dir, ".dc-local-comments.json");
  if (!existsSync(f)) return [];
  try { const j = JSON.parse(readFileSync(f, "utf8")); return Array.isArray(j) ? j : (j.comments ?? []); } catch { return []; }
}
/** Пише `.dc-local-comments.json` напряму, як агент (`inbox.py`): відповідь «з боку» без запиту через оболонку; вікно підхоплює її на `focus`. */
export function writeLocalComments(page, rows) { writeFileSync(path.join(envFor(page).dir, ".dc-local-comments.json"), JSON.stringify(rows, null, 1)); }
export function readTeamComments(page = null) {
  const env = envFor(page), out = [];
  if (env.memo) for (const [ch, list] of env.memo.store) if (ch === env.channel) out.push(...list);
  return out;
}
/** Порожнить сховище коментарів фікстури (локальний файл задачі й командний `memo`): тести одного файла ділять сервер, а пін, що лишився на тій самій кнопці, перехоплює наступний клік. */
export function resetComments(page = null) {
  const env = envFor(page);
  writeFileSync(path.join(env.dir, ".dc-local-comments.json"), "[]");
  if (env.memo) for (const k of [...env.memo.store.keys()]) env.memo.store.set(k, []);
}
/** Порожнить ЛИШЕ командне сховище (`memo`) команди-середовища, якщо воно вже піднято (до `openFlowWithTeam`, що сіє піни): `resetComments(page)` потребує сторінки, а сіяти після відкриття пізно. */
export function resetTeamComments() {
  for (const env of envs) {
    if (!env.memo) continue;
    for (const k of [...env.memo.store.keys()]) env.memo.store.set(k, []);
    writeFileSync(path.join(env.dir, ".dc-local-comments.json"), "[]");
  }
}
/** Усі коментарі фікстури сторінки: локальний файл задачі + (командна) рядки `memo`. */
export const readComments = (page = null) => readLocalComments(page).concat(readTeamComments(page));
/** Чекає коментар із текстом за `re` (`RegExp`) і повертає його. */
export async function waitComment(page, re, { ms = 8000 } = {}) {
  const t0 = Date.now();
  for (;;) {
    const c = readComments(page).find((x) => re.test(String(x.text ?? "")));
    if (c) return c;
    if (Date.now() - t0 > ms) throw new Error(`waitComment: коментаря ${re} нема за ${ms} мс (є: ${readComments(page).map((x) => x.text).join(" | ")})`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** 0.42: C/G цілять у шар поточного виду; шару ще нема — клавіша нічого не робить. Чекає коментатора «Флоу» (`flc.layer`). */
export const flowLayerReady = (page) => page.waitForFunction(() => !!window.__dcFlcLayer?.(), null, { timeout: 15000 });
/** Озброює приціл коментування клавішею (`tool` — "C" чи "G": з 0.42 обидві роблять те саме — приціл на ОДИН коментар у шарі поточного виду, панелей не відкривають)
 *  і чекає замка полотна `comment` (`onArmed` → `setLock('comment')`). Адресата обирають у полі форми (за замовчуванням «Агент»). */
export async function armTool(page, tool = "C") {
  await flowLayerReady(page);
  await page.keyboard.press(String(tool).toLowerCase());
  try {
    await page.waitForSelector("#flow-root .fv-lock-comment", { timeout: 5000 });
  } catch { throw new Error(`armTool(${tool}): коментування не ввімкнулось (замка полотна нема)`); }
}
/** 0.42: «Коментарі» відкриває лише кнопка острівця. Ідемпотентно: уже відкрита — нічого не робить. LT-1: сам вхід знає лише `_comments-entry.mjs`. */
export const openCommentsPanel = openTeamComments;
/** 0.42: закриває панель «Коментарі» кнопкою острівця; закрита — нічого не робить. LT-1: див. `_comments-entry.mjs`. */
export const closeCommentsPanel = closeTeamComments;
/** 0.42: у відкритій формі піна обрати адресата чипом (`local` — «Агент», `project` — «Коментарі»); без перемикача (команди нема / лежить) — нічого не робить. Повертає, чи чип натиснуто. */
export async function pickAudience(page, aud) {
  const chip = page.locator(`[data-comment-layer] .compose .caud .caud-b[data-pick="${aud}"]`);
  if (!(await chip.count())) return false;
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  return true;
}
/** Чекає, поки камера «Флоу» перестане рухатись (матриця `.fv-world` однакова три читання підряд). */
export async function settleFlow(page, { ms = 8000 } = {}) {
  const t0 = Date.now();
  let prev = null, same = 0;
  while (Date.now() - t0 < ms) {
    const cur = await page.locator("#flow-root .fv-world").evaluate((e) => getComputedStyle(e).transform);
    same = cur === prev ? same + 1 : 0; prev = cur;
    if (same >= 3) return;
    await page.waitForTimeout(100);
  }
  throw new Error("settleFlow: камера не заспокоїлась");
}
/** Клік у точку полотна в режимі коментування: спершу наведення (коментатор рахує ціль з `pointermove` і підсвічує елемент), потім клік; без паузи ціль ще не відома й клік пропадає. */
export async function clickAt(page, at) {
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(120);
  await page.mouse.click(at.x, at.y);
}
/** Створює пін кліком по елементу кадру `ref` (за `pred`), вводить `text`, Enter; повертає id коментаря. Порядок: приціл (C/G, одноразовий) → політ до кадру
 *  через рядок шару `[data-layer-ref]` (`fly: false` — камера вже на місці) → камера стала → точка елемента → клік → адресат чипом у формі → текст → Enter.
 *  `aud` ("project"/"local") — адресат (0.42: чип у полі; «Агент» — за замовчуванням щоразу). Без `aud` лишається давня поведінка: `tool` "G" — агент, "C" — команда,
 *  якщо перемикач у формі є (команда лежить чи її нема — чипів нема, пін агентський). Приціл після відкриття форми знімається сам; панель «Коментарі» не відкривається. */
export async function createPinInFlow(page, ref, pred, text, { tool = "C", aud = null, fly = true } = {}) {
  await armTool(page, tool);
  await page.waitForTimeout(450);                                    // замок полотна стоїть, камера могла рухатись — політ до кадру міряє вже справжній габарит
  if (fly) { await page.locator(`[data-layer-ref="${String(ref).split("#")[0]}"]`).first().click(); }
  await settleFlow(page);
  const at = await elementPoint(page, ref, pred);
  await clickAt(page, at);
  await page.waitForSelector("[data-comment-layer] .compose textarea");
  await pickAudience(page, aud ?? (String(tool).toUpperCase() === "G" ? "local" : "project"));
  await page.locator("[data-comment-layer] .compose textarea").fill(text);
  await page.keyboard.press("Enter");
  return (await waitComment(page, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))).id;
}

/** Поточний масштаб полотна «Флоу» (за матрицею `.fv-world`). */
export const sOf = (page) => page.locator("#flow-root .fv-world").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
/** Колесом (⌘+колесо), з допуском 6 %: камера в тесті не підмінюється. */
export async function zoomTo(page, s) {
  const box = await page.locator("#flow-root").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 80; i++) {
    const cur = await sOf(page);
    if (Math.abs(cur / s - 1) < 0.06) return;
    await page.keyboard.down("Meta"); await page.mouse.wheel(0, cur > s ? 40 : -40); await page.keyboard.up("Meta");
    await page.waitForTimeout(30);
  }
  throw new Error(`zoomTo(${s}) не зійшовся`);
}

/** «Макет» на сторінці `pageId`: повертає `{page, frame}` після підйому comment-layer у рамці. */
export async function openMockupMode({ pageId = "holovna", viewport = VIEW } = {}) {
  const env = need(), page = await newPage(env, viewport);
  await page.goto(`${env.url}/app/#it=it1&p=${pageId}`);
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  return { page, frame };
}
/** Клік по точці `(x, y)` у координатах рамки «Макета» (враховує зсув `#frame`). Справжнє натискання `mouse`, не `locator.click()`. */
export async function clickOnFrame(page, x, y) {
  const b = await page.locator("#frame").boundingBox();
  await page.mouse.move(b.x + x, b.y + y); await page.mouse.down(); await page.mouse.up();
}

/* ═══════════ ЗАГЛУШКИ до Т-В9 (малювальник і друк) ═══════════ */

/** Сторінка без застосунку для малювальника PNG: `window.paint` (= `paintPng` з `app/flow-export-png.js`), `window.__spyLoad` (пише `src` у `window.__loads`, віддає червоний `ImageBitmap` 10×10),
 *  `window.mountPrint(opts)`. ⚠️ ЗАГЛУШКА: модулів Т-В9 ще нема — `paint`/`mountPrint` кидають читабельну помилку при ВИКЛИКУ, не на імпорті. */
export async function openPaintFixture({ viewport = VIEW } = {}) {
  const env = need(), page = await newPage(env, viewport);
  await page.goto(`${env.url}/app/`, { waitUntil: "domcontentloaded" });
  await page.evaluate(async () => {
    window.__loads = [];
    window.__spyLoad = async (src) => {
      window.__loads.push(src);
      const c = new OffscreenCanvas(10, 10), g = c.getContext("2d");
      g.fillStyle = "rgb(255,0,0)"; g.fillRect(0, 0, 10, 10);
      return createImageBitmap(c);
    };
    window.paint = async (...a) => { const m = await import("/app/flow-export-png.js").catch(() => null); if (!m?.paintPng) throw new Error("paint: app/flow-export-png.js (Т-В9) ще не написано"); return m.paintPng(...a); };
    window.mountPrint = async (...a) => { const m = await import("/app/flow-export.js").catch(() => null); if (!m?.mountPrintFixture) throw new Error("mountPrint: app/flow-export.js (Т-В9) ще не написано"); return m.mountPrintFixture(...a); };
  });
  return page;
}
/** Монтує друкований корінь (`#fx-print`) із `opts` (`{pages, evil}`). ⚠️ ЗАГЛУШКА до Т-В9. */
export const mountPrint = (page, opts = {}) => page.evaluate((o) => window.mountPrint(o), opts);

/** Статичний сервер кореня репозиторію для сторінок без застосунку (фікстури типу `flow-view.html`). Повертає `{url, close}`. */
export async function staticServer() {
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
  const srv = http.createServer(async (req, res) => {
    try {
      const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const stub = /^\/__stub\/(\d+)x(\d+)\.png$/.exec(pn);
      if (stub) { res.setHeader("Content-Type", "image/png"); return res.end(stubPng(Number(stub[1]), Number(stub[2]))); }
      const p = path.join(ROOT, pn);
      if (!p.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
      res.setHeader("Content-Type", TYPES[path.extname(p)] ?? "application/octet-stream");
      res.end(await readFile(p));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() };
}

export { TARGETS };
