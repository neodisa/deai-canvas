// Пілюля «Агент» острівця після B2a: вона одна й відкриває агента (`data-act="agent"`); окремої кнопки-лічильника й прицілу на пілюлі більше нема.
// Приціл на коментар агенту озброюють клавіші C / G і ⌘K (`BAR_ACTIONS.askagent`) — для тестів це `armAim`.
export const PILL_AGENT = '#hud [data-island="agent"][data-act="agent"]';
/** Число поруч із пілюлею: нейтральний торець (`.ds-island__tally`), нуль не малюється. Бурштин «чекає відповіді» тепер несе марка-слот: `ASK_MARK`. */
export const TALLY = `${PILL_AGENT} .ds-island__tally`;
export const ASK_MARK = `${PILL_AGENT} .am-slot[data-am-state="ask"]`;
/** Озброїти / зняти приціл (G з фокусом в оболонці). */
export async function armAim(page) {
  await page.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && !a.closest?.("#hud")) a.blur?.(); });
  await page.keyboard.press("g");
}
export const aimOn = (page) => page.evaluate(() => window.__dcCmtAim());
/** Місце агента в сховищі, якщо тест його ще не обрав (перше відкриття за замовчуванням — острівець; старі сценарії відкривають панель). `place: null` — не сіяти зовсім. */
export const seedPlace = (ctx, place = "panel") => (place ? ctx.addInitScript((p) => { try { if (localStorage.getItem("dc-agent-place") === null) localStorage.setItem("dc-agent-place", p); } catch { /* пісочниця */ } }, place) : Promise.resolve());
export const seedPanelPlace = (ctx) => seedPlace(ctx, "panel");

/* ── Меню групи «Коментарі» (B2b, Task 1): режими й заморозка — пункти постійного вузла меню, а не кнопки рядка інструментів ── */
export const CMT_TRIGGER = '#hud [data-act="cmtmenu"]';
export const CMT_MENU = "#isl-cmt-menu";
export const cmtItem = (kind, value) => `${CMT_MENU} [data-cmt="${kind}"]${value ? `[data-value="${value}"]` : ""}`;
const menuOpen = (page) => page.evaluate((sel) => !!document.querySelector(sel)?.matches(":popover-open"), CMT_MENU);
/** Відкрити меню мишею (тригер уже має бути в рядку); відкрите — нічого не робить. */
export async function openCmtMenu(page) {
  if (await menuOpen(page)) return;
  await page.click(CMT_TRIGGER);
  await page.waitForFunction((sel) => { const m = document.querySelector(sel); return !!m && m.matches(":popover-open") && m.contains(document.activeElement); }, CMT_MENU);   // фокус в меню ставить подія `toggle` (асинхронна): Esc до цього віддав би ключ оболонці, а вона знімає приціл
}
/** Закрити меню (Esc закриває ЛИШЕ меню: приціл лишається). */
export async function closeCmtMenu(page) {
  if (!(await menuOpen(page))) return;
  await page.keyboard.press("Escape");
  await page.waitForFunction((sel) => !document.querySelector(sel)?.matches(":popover-open"), CMT_MENU);
}
/** Режими меню: `[[значення, aria-checked]]`; тригера нема (меню не показується) — `[]`. Меню відкривається й закривається само. */
export async function modeStates(page) {
  if (!(await page.locator(CMT_TRIGGER).count())) return [];
  await openCmtMenu(page);
  const out = await page.$$eval(`${CMT_MENU} [data-cmt="mode"]`, (els) => els.map((e) => [e.dataset.value, e.getAttribute("aria-checked")]));
  await closeCmtMenu(page);
  return out;
}
/** Стан пункту заморозки (`"true"`/`"false"`) або `null`, коли меню нема. */
export async function freezeState(page) {
  if (!(await page.locator(CMT_TRIGGER).count())) return null;
  await openCmtMenu(page);
  const v = await page.getAttribute(cmtItem("freeze"), "aria-checked").catch(() => null);
  await closeCmtMenu(page);
  return v;
}
/** Вибрати режим мишею: тригер → пункт (меню саме закривається). */
export async function pickMode(page, mode) {
  await openCmtMenu(page);
  await page.click(cmtItem("mode", mode));
}
/** Перемкнути заморозку мишею: тригер → пункт. */
export async function toggleFreeze(page) {
  await openCmtMenu(page);
  await page.click(cmtItem("freeze"));
}
