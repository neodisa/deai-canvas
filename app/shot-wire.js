/* Розмова оболонки з прихованим кадром (C2): коди відмов і те, що з відповіді кадру можна брати. У кадрі виконується сторінка макета, тож відповідь
 * перевіряється за типом, розміром і виглядом; усе зайве відкидається. */

/** Коди, після яких цій парі картки вже не бути. Решта (`RETRY`) — не вийшло цього разу. */
export const NEVER = ['look', 'anchor', 'hidden', 'blocked', 'unstable', 'localhost', 'flaky', 'same', 'gone', 'foreign', 'focus'];
export const RETRY = ['capture', 'time', 'busy', 'room'];
/** Картинка в base64: сервер бере не більше 2 МіБ байтів. */
export const FULL_MAX = 2790000;
const MARKS_MAX = 1000000;
const RESOURCES_MAX = 2000;

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const str = (v, max) => typeof v === 'string' && v.length <= max;
const count = (v) => Number.isInteger(v) && v >= 0 && v < 1e6;

function box(b) {
  return b && ['x', 'y', 'w', 'h'].every((k) => num(b[k]) && b[k] >= 0) ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
}

function list(items, max, each) {
  if (!Array.isArray(items) || items.length > max) return null;
  const out = items.map(each);
  return out.every(Boolean) ? out : null;
}

/** Відповідь кадру → `{miss}` з відомим кодом, `{full, box, …}` з перевірених полів, або `{miss: 'capture'}` на все інше. `side` — чия це картинка:
 *  «було» несе ще й те, чим «стало» знайде те саме місце. */
export function cleanShot(data, side) {
  const bad = { miss: 'capture' };
  if (data?.dc === 'miss') return NEVER.includes(data.code) || RETRY.includes(data.code) ? { miss: data.code } : bad;
  if (data?.dc !== 'shot') return bad;
  const at = box(data.box);
  if (!str(data.full, FULL_MAX) || !data.full.startsWith('data:image/jpeg;base64,') || !at || !str(data.selector, 500)) return bad;
  const resources = Object.entries(data.resources && typeof data.resources === 'object' ? data.resources : {});
  if (resources.length > RESOURCES_MAX || !resources.every(([k, v]) => k.length <= 2000 && typeof v === 'boolean')) return bad;
  const out = { full: data.full, box: at, selector: data.selector, resources: Object.fromEntries(resources) };
  if (side !== 'before') return out;
  const rel = list(data.rel, 16, (r) => (r && count(r.level) && num(r.dx) && num(r.dy) ? { level: r.level, dx: r.dx, dy: r.dy } : null));
  /* Мітки оболонка не читає: вони вертаються тільки в кадр, тому їхні поля тут не перелічені (вигляд мітки росте в `turn-picture.js`). */
  const chain = list(data.chain, 16, (c) => (c?.mark && typeof c.mark === 'object' ? { mark: c.mark } : null));
  if (!rel || !chain || !count(data.inside)) return bad;
  const text = JSON.stringify(chain);
  return text.length > MARKS_MAX ? bad : { ...out, rel, chain: JSON.parse(text), inside: data.inside };
}
