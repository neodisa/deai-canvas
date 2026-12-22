/**
 * ЄДИНИЙ шлях живих тестів до списку командних коментарів (LT-1, B2b Task 2). Де список відкривається — рішення власника (5a чи 5b, екран 5 дошки), тож
 * жоден тест не клікає по ньому сам: усі йдуть через ці функції, і зміна виду — це зміна ЦЬОГО файла (плюс `app/cmt-entry.js`).
 * 5a (типово): кнопка «Коментарі» = приціл (C); список — пункт «Коментарі команди» в меню групи, з числом відкритих.
 * Функції лишають приціл знятим, якщо він був знятий: для відкриття, можливо, довелось його озброїти (пункт списку сам його знімає, 5a), і вони не лишають його озброєним. Приціл, що був озброєний ДО виклику `openTeamComments`, пункт знімає: список — для читання.
 * Вимагає командного каналу (без нього пункта нема — див. `teamEntryPresent`).
 * Файл НЕ `*.test.mjs` навмисно (як `_memo.mjs`): `npm run test:live` бере лише їх. `startServerWithTeamChannel` — сервер із командним каналом над ГОТОВОЮ текою задачі (простір `mod` + `memo-comments`).
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { startServer } from "./fixture.mjs";
import { startMemo } from "./_memo.mjs";
import { MODULE, SPACE, browsersPath } from "./_team-env.mjs";
import { postJson, stop } from "./_spaces-kit.mjs";
import { CMT_TRIGGER, closeCmtMenu, cmtItem, openCmtMenu } from "./_island-pill.mjs";

/** Кнопка групи «Коментарі» (= клавіша C). */
export const CMT_AIM_BTN = '#hud [data-act="cmtaim"]';
/** Вхід у командні коментарі для тих, кому треба лише дочекатись або сфокусувати його: той самий вузол, що `CMT_AIM_BTN`; змінюється в одному місці (5a → 5b).
 *  Що це за вузол ЗАРАЗ (5a): кнопка прицілу, а не списку — `aria-pressed="true"` означає «приціл озброєно», НЕ «список відкрито». Саме списку (пункт меню «Коментарі команди») ця кнопка не відкриває.
 *  Що зміниться в 5b: клік по ній відкриватиме й список (`clickPlan`: `panel` стане `open`/`close`), тоді `pressed` читатиметься як «список відкрито», а `teamCommentsEntryState` — як стан списку. */
export const TEAM_COMMENTS_ENTRY = CMT_AIM_BTN;
/** Пункт меню «Коментарі команди». */
export const TEAM_ITEM = cmtItem("team");
const PANEL = "#cmt-panel";

const triggerShown = (page) => page.locator(CMT_TRIGGER).count().then((n) => n > 0);

const aimIsOn = (page) => page.evaluate(() => !!window.__dcCmtAim() || (window.__dcAimPending?.() ?? null) !== null);
/** Зняти приціл, який озброїли заради меню (друге натискання тієї ж кнопки). Пункт списку сам знімає приціл (5a), тож кнопку тиснемо лише коли він ще є. */
async function release(page, armed) {
  if (!armed || !(await aimIsOn(page))) return;
  await page.click(CMT_AIM_BTN);
  await page.waitForFunction(() => (window.__dcAimPending?.() ?? null) === null && !window.__dcCmtAim(), null, { timeout: 8000 });
}
/**
 * Відкрити меню групи. Тригер є, лише коли меню є що показати (приціл озброєно чи панель відкрита, і є пункти): приціл знято — озброюємо його заради меню (`armed`),
 * приціл уже озброєний — кнопку НЕ тиснемо (вона б його зняла), а чекаємо тригер: шар читає свій інструмент мить. Пунктів нема (простір без команди у «Флоу»: ні режимів,
 * ні списку) — тригера нема й за 3 с: приціл повертаємо як був, `ok: false`.
 */
async function reachMenu(page) {
  let armed = false;
  if (!(await triggerShown(page))) {
    if (!(await aimIsOn(page))) { await page.click(CMT_AIM_BTN); armed = true; }
    const shown = await page.waitForSelector(CMT_TRIGGER, { timeout: 3000 }).then(() => true, () => false);
    if (!shown) { await release(page, armed); return { armed: false, ok: false }; }
  }
  await openCmtMenu(page);
  return { armed, ok: true };
}

export const teamCommentsOpen = (page) => page.evaluate((sel) => { const p = document.querySelector(sel); return !!p && !p.hidden; }, PANEL);

/** Перемкнути список команди (відкрито ↔ закрито) тим самим шляхом, що й людина. */
export async function toggleTeamComments(page) {
  const { armed, ok } = await reachMenu(page);
  assert.ok(ok && (await page.locator(TEAM_ITEM).count()), "toggleTeamComments: списку команди нема (простір без командного каналу?)");
  await page.click(TEAM_ITEM);
  await release(page, armed);
}
/** Ідемпотентно: відкрити список і дочекатись панелі. */
export async function openTeamComments(page) {
  if (!(await teamCommentsOpen(page))) await toggleTeamComments(page);
  await page.waitForSelector(`${PANEL}:not([hidden])`);
}
/** Ідемпотентно: закрити список і дочекатись, поки панель сховається. */
export async function closeTeamComments(page) {
  if (await teamCommentsOpen(page)) await toggleTeamComments(page);
  await page.waitForFunction((sel) => document.querySelector(sel).hidden, PANEL);
}
/**
 * Число відкритих командних біля входу (текст `kbd` пункту) або `null`, коли входу нема (без каналу). Приціл лишається як був: коли меню вже показано (тригер у рядку),
 * число читається з вузла меню без відкриття (воно оновлюється на кожну перемальовку острівця), інакше меню відкривається так само, як людиною.
 */
export async function teamCommentsCount(page) {
  const KBD = `${TEAM_ITEM} .ds-menu__kbd`;
  if (await triggerShown(page)) {
    const txt = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? null, KBD);
    return txt === null ? null : Number(txt);
  }
  const { armed, ok } = await reachMenu(page);
  if (!ok) return null;
  const txt = await page.locator(KBD).first().textContent({ timeout: 2000 }).catch(() => null);
  await closeCmtMenu(page);
  await release(page, armed);
  return txt === null ? null : Number(txt);
}
/** Те саме, що колись показувало число на кнопці: рядок з числом або `null`, коли відкритих нуль (нуль не малювався). */
export async function teamCommentsBadge(page) {
  const n = await teamCommentsCount(page);
  return n ? String(n) : null;
}
const badge = (page, sel) => page.evaluate(([entry, s]) => document.querySelector(entry)?.querySelector(s)?.textContent ?? null, [TEAM_COMMENTS_ENTRY, sel]);
/** Число НОВИХ відповідей на вході або `null`. */
export const teamCommentsNewCount = (page) => badge(page, ".isl-count--new");
/** Вхід на екрані є й не вимкнений (кнопка «жива»). */
export const teamCommentsEntryEnabled = (page) => page.evaluate((entry) => { const b = document.querySelector(entry); return !!b && !b.disabled; }, TEAM_COMMENTS_ENTRY);
/** `"pressed"` / `"idle"` — `aria-pressed` входу, `null` — входу на екрані нема. 5a: це стан ПРИЦІЛУ (`pressed` = приціл озброєно; відкритість списку дивись у `PANEL`); 5b: стан самого списку. */
export async function teamCommentsEntryState(page) {
  const v = await page.evaluate((entry) => document.querySelector(entry)?.getAttribute("aria-pressed") ?? null, TEAM_COMMENTS_ENTRY);
  return v === null ? null : v === "true" ? "pressed" : "idle";
}

/** Чи є вхід у список команди (пункт меню). Без каналу — ні. Приціл лишається як був. */
export async function teamEntryPresent(page) {
  const { armed, ok } = await reachMenu(page);
  if (!ok) return false;
  const n = await page.locator(TEAM_ITEM).count();
  await closeCmtMenu(page);
  await release(page, armed);
  return n > 0;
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
