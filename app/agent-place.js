// app/agent-place.js
/**
 * Де відкривається агент (рішення 07.12, правило 4; C11): над острівцем чи в правій панелі. Місце запамʼятовується НА МАШИНІ
 * (`localStorage`, один ключ на всі задачі), перший раз — над острівцем. Чисті функції: сховище приходить параметром, помилка
 * сховища (приватний режим, квота) нічого не ламає — місце тоді просто не запамʼятовується. Примусова панель — окреме читання
 * (`placeOf`): вона НЕ затирає збережений вибір, тож коли агент знову доступний, він відкривається там, де дизайнер його лишив.
 */
export const PLACE_KEY = "dc-agent-place";
export const PLACES = Object.freeze(["island", "panel"]);

/** Збережене місце або `null` (нема, чуже значення, сховище недоступне). */
export function readPlace(storage) {
  try {
    const v = storage?.getItem(PLACE_KEY);
    return PLACES.includes(v) ? v : null;
  } catch { return null; }
}

/** Запамʼятати місце. `true`, коли записано; невідоме місце й збій сховища — `false`, нічого не кидають. */
export function writePlace(storage, place) {
  if (!PLACES.includes(place)) return false;
  try { storage.setItem(PLACE_KEY, place); return true; } catch { return false; }
}

/**
 * Де агент відкриється зараз. `offered` — «Тут» пропонується (простір з текою на сторінці задачі, `agmAllowed`) і обрано спосіб «Тут»; `usable` — середовище готове й перше читання вдалось. Інакше — панель (там картка середовища, вкладки способу, правки
 * «Флоу»); у «Зовні» композера нема, його карта — у B3. Без збереженого вибору — над острівцем.
 */
export function placeOf({ stored = null, offered = false, usable = false } = {}) {
  if (!offered || !usable) return "panel";
  return PLACES.includes(stored) ? stored : "island";
}

/** Чи подія `storage` — зміна цього ключа (друга вкладка перемкнула місце); `null` у `key` — очищення всього сховища. */
export const isPlaceEvent = (ev) => !!ev && (ev.key === PLACE_KEY || ev.key === null);
