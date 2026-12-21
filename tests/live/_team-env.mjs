/**
 * Командне оточення для живих тестів оболонки (Т-В20b): простір `mod` з модулем `memo-comments`, задача з двома сторінками
 * (`t45Task`, за потреби — другою ітерацією), справжній сервер, справжній Chromium; усе поза 127.0.0.1 — `abort`.
 * Командні піни сіються прямо в `memo` (канал задачі); у «Коментарях» вони — рядки (DВ10).
 *
 * Файл НЕ `*.test.mjs` навмисно (див. `_memo.mjs`): інакше `npm run test:live` взяв би його окремим файлом без тестів.
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { cpSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import path from "node:path";

import { startServer } from "./fixture.mjs";
import { startMemo } from "./_memo.mjs";
import { ANCHOR, t45Task } from "./_t45-fixture.mjs";
import { VIEW, postJson, sleep, stop } from "./_spaces-kit.mjs";
import { TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

export { sleep };
export const MODULE = "memo-comments";
export const SPACE = "mod";
const CDN = "cdn.jsdelivr.net";
export const channelOf = (task) => `deai/${SPACE}/${task}`;
export const seenKey = (task = "fixture") => `dc-seen:${SPACE}:${task}`;

const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};
export function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}
export async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100); }
  return assert.fail(`не дочекались: ${what} (останнє значення: ${JSON.stringify(last)})`);
}

/** Сервер + `memo` + контекст + сторінка оболонки (ще не відкрита). `twoIt` — друга ітерація (відкривається остання). */
export async function bootTeam(t, browser, { portBase, twoIt = false, viewport = VIEW } = {}) {
  const memo = await startMemo();
  t.after(() => memo.close());
  const tk = t45Task();
  if (twoIt) {
    cpSync(tk.it1, path.join(tk.dir, "iterations", "it2"), { recursive: true });
    writeFileSync(path.join(tk.dir, "iterations.json"), JSON.stringify({ iterations: [
      { id: "it1", date: "24.11.2026 12:00", note: "перша", published: true },
      { id: "it2", date: "25.11.2026 12:00", note: "друга", published: true }] }));
  }
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: { fixture: { dir: tk.dir, title: "Задача fixture" } } }],
    env: { DEAI_EXTRA_MODULES: path.resolve("tests/fixtures/modules"), PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  t.after(() => stop(server.child));
  const en = await (await postJson(server.url, "/api/module-enable", {
    space: SPACE, id: MODULE, settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" },
  })).json();
  assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  const context = await browser.newContext({ viewport });
  t.after(() => context.close());
  await context.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  const page = await context.newPage();
  return { ...server, memo, context, page, dir: tk.dir };
}

export const frameOf = async (page) => (await (await page.$("#frame")).contentFrame());
/** Оболонку відкрито, рамка підняла шар коментатора. */
export async function openShell(env) {
  await env.page.goto(`${env.url}/app/`);
  await env.page.waitForSelector(TEAM_COMMENTS_ENTRY);
  const frame = await frameOf(env.page);
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  return frame;
}
/** Відбиток цілі: справжній `CommentLayerAnchor.fingerprint` у bare-сторінці. */
export async function fpOf(env, pageId, sel, it = "it1") {
  const bare = await env.context.newPage();
  await bare.goto(`${env.url}/commented?it=${it}&page=${pageId}&bare=1`);
  await bare.addScriptTag({ content: ANCHOR });
  const fp = await bare.evaluate((s) => window.CommentLayerAnchor.fingerprint(document.querySelector(s), document.body), sel);
  await bare.close();
  return fp;
}
export const pinRow = (env, { id, author = "Колега", text, pageId = "holovna", seq = 1, fp, it = "1", noTag = false }) => ({
  id, author, text, status: "open", fp, htmlSnapshot: null, bornV: 1, ts: "14.11.2026 12:00",
  meta: noTag ? { route: "/commented", seq, viewport: { w: 1280, h: 900 } }
    : { url: `${env.url}/commented?it=it${it}&page=${pageId}`, route: "/commented", version: `${it}/${pageId}`, iteration: it, viewport: { w: 1280, h: 900 }, seq },
});
/** Командний пін в `memo`; `replace` — замінити весь канал (новий коментар «надходить», а не додається до старих). */
export async function seedTeam(env, spec, { replace = false } = {}) {
  const fp = spec.fp ?? await fpOf(env, spec.pageId ?? "holovna", spec.sel ?? "[data-testid=subscribe]", `it${spec.it ?? "1"}`);
  const row = pinRow(env, { ...spec, fp });
  env.memo.store.set(channelOf("fixture"), [...(replace ? [] : (env.memo.store.get(channelOf("fixture")) ?? [])), row]);
  return row;
}
