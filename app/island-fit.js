/**
 * Острівець у тісному вікні (B2b, Task 5): чисті правила — коли острівець «вузький» і наскільки тости піднімаються над картками й композером. Міряє й ставить їх `island-host.js`
 * (`watchIsland`); тут лише числа, щоб їх можна було перевірити без браузера.
 *  · вузький = ширина вікна менша за `NARROW_ON` (з гістерезисом `NARROW_OFF`, щоб на межі не миготіло): тоді слово спокою «Агент» згортається ПЕРШИМ — лишається марка;
 *    слова «працює», «чекає» і кнопка відправки не згортаються ніколи (правило 7 спеки);
 *  · підйом тостів = скільки острівець разом із картками над ним вище за свій базовий стан (`BASE_LIFT` = 14 px від низу вікна до `.island` + 36 px висоти рядка `--ds-h-island`: так далеко верх острівця від низу вікна в спокої; тости в `styles.css` стоять на 64 px, тобто на 14 px вище).
 */
export const NARROW_ON = 640;
export const NARROW_OFF = 664;
export const BASE_LIFT = 50;

/** Вузький чи ні за шириною вікна; `was` — попередній стан (гістерезис). Сміття — «не вузький». */
export function narrowOf(width, was = false) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return false;
  return was ? w < NARROW_OFF : w < NARROW_ON;
}

/**
 * Підйом тостів у px: `vh` — висота вікна, `islandTop` — верх острівця (разом із відкритим композером), `cardsTop` — верх карток над ним (або `null`). Ніколи не менше нуля;
 * острівець, якого не видно (`height` 0, верх 0), підйому не дає.
 */
export function liftOf({ vh, islandTop, islandHeight = 1, cardsTop = null, base = BASE_LIFT } = {}) {
  const real = (x) => typeof x === "number" && Number.isFinite(x);   // лише справжні числа: `Number("")` = 0, `Number(true)` = 1, `Number(null)` = 0 дали б вигаданий підйом
  if (!real(vh) || !real(islandTop) || !real(islandHeight) || !(islandHeight > 0)) return 0;
  const top = real(cardsTop) ? Math.min(islandTop, cardsTop) : islandTop;
  return Math.max(0, Math.round(vh - top - base));
}
