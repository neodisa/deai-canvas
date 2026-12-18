/**
 * ЄДИНИЙ вхід живих тестів до командних «Коментарів» (список команди в оболонці).
 *
 * Тести кажуть «відкрий список команди», «скільки на вході», «чи відкрито» — а ЯК це зроблено в оболонці, знає лише цей файл.
 * Сьогодні вхід — кнопка `data-act="comments"` в острівці (`#isl-tools`), вона є лише в просторі з командним каналом (DВ4), а сам список —
 * права панель `#cmt-panel`. Етап B2b (список команди як пункт меню режиму) змінить ЛИШЕ цей модуль: тести за ним не чіпаються.
 * Імена — за змістом, не за DOM: тест не повинен писати `#cmt-panel` чи `data-act="comments"` сам.
 *
 * Файл НЕ `*.test.mjs` навмисно (як `_memo.mjs`): `npm run test:live` бере лише їх.
 *
 * Що тут є:
 *   · `openTeamComments` / `closeTeamComments` — ідемпотентні (відкритий не відкривається вдруге, закритий не закривається вдруге);
 *   · `teamCommentsOpen` — чи відкрито список команди;
 *   · `teamCommentsCount` / `teamCommentsNewCount` — число на вході (відкриті командні / нові відповіді), `null` — числа нема;
 *   · `teamCommentsEntryEnabled` — вхід на екрані й не вимкнений;
 *   · `teamCommentsEntryState` — `"pressed" | "idle" | null` (`null` — входу на екрані нема: простір без команди);
 *   · `startServerWithTeamChannel` — сервер із командним каналом над ГОТОВОЮ текою задачі (простір `mod` + `memo-comments`).
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { startServer } from "./fixture.mjs";
import { startMemo } from "./_memo.mjs";
import { MODULE, SPACE, browsersPath } from "./_team-env.mjs";
import { postJson, stop } from "./_spaces-kit.mjs";

/** Вхід до списку команди на екрані. Єдине місце, де він названий селектором. */
export const TEAM_COMMENTS_ENTRY = '#isl-tools [data-act="comments"]';

const open = (page) => page.evaluate(() => { const p = document.getElementById("cmt-panel"); return !!p && !p.hidden; });

/** Список команди відкрито. */
export const teamCommentsOpen = open;

/** Відкриває список команди й чекає, поки він видимий. Відкритий уже — нічого не натискає. Без входу (простір без команди) — падає зрозумілою помилкою. */
export async function openTeamComments(page) {
  if (!(await open(page))) {
    assert.ok(await page.locator(TEAM_COMMENTS_ENTRY).count(), "openTeamComments: входу до списку команди нема (простір без командного каналу?)");
    await page.locator(TEAM_COMMENTS_ENTRY).click();
  }
  await page.waitForSelector("#cmt-panel:not([hidden])");
}

/** Закриває список команди й чекає, поки він сховано. Закритий уже — нічого не натискає. */
export async function closeTeamComments(page) {
  if (await open(page)) await page.locator(TEAM_COMMENTS_ENTRY).click();
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
}

const badge = (page, sel) => page.evaluate(([entry, s]) => document.querySelector(entry)?.querySelector(s)?.textContent ?? null, [TEAM_COMMENTS_ENTRY, sel]);
/** Число на вході (відкриті командні коментарі) або `null`, коли числа нема (або входу нема). Бейдж «нових» сюди не входить. */
export const teamCommentsCount = (page) => badge(page, ".isl-count:not(.isl-count--new)");
/** Число НОВИХ відповідей на вході або `null`. */
export const teamCommentsNewCount = (page) => badge(page, ".isl-count--new");
/** Вхід на екрані є й не вимкнений (кнопка «жива»). */
export const teamCommentsEntryEnabled = (page) => page.evaluate((entry) => { const b = document.querySelector(entry); return !!b && !b.disabled; }, TEAM_COMMENTS_ENTRY);
/** `"pressed"` — список відкрито, `"idle"` — закрито, `null` — входу на екрані нема. */
export async function teamCommentsEntryState(page) {
  const v = await page.evaluate((entry) => document.querySelector(entry)?.getAttribute("aria-pressed") ?? null, TEAM_COMMENTS_ENTRY);
  return v === null ? null : v === "true" ? "pressed" : "idle";
}

/**
 * Сервер із командним каналом над теки задачі `dir` (її зробив `taskFixture`/`t45Task`; задача — `fixture`): простір `mod`, модуль `memo-comments`, сервіс `memo` у цьому процесі.
 * Без цього простір «старий» (`legacy`), `capabilities.comments` — `null`, і входу до списку команди на екрані нема (DВ4).
 * Повертає `{ child, url, memo, close }`; `close()` гасить сервер і `memo`.
 */
export async function startServerWithTeamChannel(dir, { portBase, title = "Задача fixture" } = {}) {
  const memo = await startMemo();
  let server;
  try {
    server = await startServer(null, {
      portBase,
      spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: { fixture: { dir, title } } }],
      env: { DEAI_EXTRA_MODULES: fileURLToPath(new URL("../fixtures/modules", import.meta.url)), PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
    });
    const en = await (await postJson(server.url, "/api/module-enable", {
      space: SPACE, id: MODULE, settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" },
    })).json();
    assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  } catch (e) { server?.child && await stop(server.child); await memo.close(); throw e; }
  return { child: server.child, url: server.url, memo, close: async () => { await stop(server.child); await memo.close(); } };
}
