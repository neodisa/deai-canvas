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
