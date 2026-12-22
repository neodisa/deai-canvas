/**
 * Що знімку треба знати про саму сторінку: колір, на якому реально стоїть ціль, і звідки взяти бібліотеку знімка.
 */
import { rewriteColors } from './shot-colors.js';

function rgba(value) {
  const m = /^rgba?\(([^)]+)\)$/i.exec(String(value || '').trim());
  if (!m) return null;
  const n = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return n.length >= 3 && n.every(Number.isFinite) ? [n[0], n[1], n[2], n.length > 3 ? n[3] : 1] : null;
}

/** Список CSS → частини верхнього рівня (коми всередині дужок не рахуються). */
function split(value) {
  const out = [];
  let depth = 0, from = 0;
  const s = String(value || '');
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}
const at = (items, i) => (items.length ? items[i % items.length] : '');
/** Шар покриває блок: кожна частина розміру — `auto`, `cover` чи відсоток від 100 (анімований градієнт `400% 400%`). */
const covers = (size) => (size || 'auto').split(/\s+/).every((x) => x === 'auto' || x === 'cover' || (x.endsWith('%') && parseFloat(x) >= 100));
const ABSOLUTE = /(?:^|[\s(,+*/-])(\d*\.?\d+)(?:px|pt|pc|cm|mm|in|q|r?em|ex|ch|v[whib]|vmin|vmax)\b/gi;
const POSITION = /-?\d*\.?\d+/g;

/** Кольори зупинок одного шару, коли це фон, а не оздоба: градієнт без повтору, покриває блок (`size`), без абсолютних довжин і твердих
 *  країв (позиція не більша за попередню). Інакше — порожньо: смужка-акцент, підкреслення, сітка з ліній не стають кольором тла. */
function washStops(layer, size) {
  const m = /^(?:-webkit-)?(?:linear|radial|conic)-gradient\((.*)\)$/i.exec(layer);
  if (!m || !covers(size)) return [];
  if ([...layer.matchAll(ABSOLUTE)].some((x) => Number(x[1]) !== 0)) return [];
  const stops = [];
  let last = -Infinity;
  for (const part of split(m[1])) {
    const colour = /rgba?\([^()]*\)/.exec(part);
    if (!colour) continue;                                        // напрям, форма чи підказка кольору
    stops.push(rgba(colour[0]));
    const places = (part.slice(colour.index + colour[0].length).match(POSITION) || []).map(Number);
    if (!places.length && last === -Infinity) places.push(0);
    for (const x of places) { if (x <= last) return []; last = x; }
  }
  return stops.filter(Boolean);
}

/** Один шар як один колір зі своєю прозорістю: середнє зупинок, прозорі важать за своєю прозорістю. Зупинок нема чи всі прозорі — `null`. */
function mean(stops) {
  const weight = stops.reduce((sum, c) => sum + c[3], 0);
  return weight ? [...[0, 1, 2].map((i) => Math.round(stops.reduce((sum, c) => sum + c[i] * c[3], 0) / weight)), weight / stops.length] : null;
}

/** Градієнти тла елемента, що є фоном (`washStops`), по кольору на шар, у порядку CSS: перший лежить зверху. */
function gradientWashes(cs, toRgba) {
  if (!/gradient\(/.test(String(cs.backgroundImage || ''))) return [];
  const sizes = split(cs.backgroundSize);
  return split(rewriteColors(cs.backgroundImage, toRgba)).map((layer, i) => mean(washStops(layer, at(sizes, i))));
}

/** Колір під ціллю: шари тла від `el` угору (ціль свій фон малює сама, тож їй передають батька) до першого непрозорого; у кожного
 *  елемента градієнти лежать над його кольором, шар на шарі. Нема жодного — колір чистої сторінки: темне полотно, коли корінь каже лише `dark`
 *  або дозволяє його, а система темна (`prefersDark`). Картинки тла й прозорість предків не враховуються. */
export function realBackground(el, styleOf, toRgba, prefersDark = false) {
  const layers = [];
  let scheme = '';
  const add = (c) => { if (c && c[3] > 0 && !(layers.length && layers[layers.length - 1][3] >= 1)) layers.push(c); };
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = styleOf(n);
    if (!n.parentElement) scheme = String(cs.colorScheme || '');
    if ((cs.webkitBackgroundClip || cs.backgroundClip) === 'text') continue;       // тло під літерами, а не під блоком
    gradientWashes(cs, toRgba).forEach(add);
    add(rgba(rewriteColors(cs.backgroundColor, toRgba)));
  }
  let out = /\bdark\b/.test(scheme) && (prefersDark || !/\blight\b/.test(scheme)) ? [18, 18, 18] : [255, 255, 255];
  for (let i = layers.length - 1; i >= 0; i--) {
    const [r, g, b, a] = layers[i];
    out = [r, g, b].map((v, k) => Math.round(v * a + out[k] * (1 - a)));
  }
  return `rgb(${out.join(', ')})`;
}

/** Адреса `html2canvas`, що їде з Deai поруч із бандлом шару: відносно адреси самого `comment-layer.min.js`.
 *  Адреси нема (бандл вставлено текстом) — порожньо. */
export function shippedLib(scriptSrc) {
  if (!scriptSrc) return '';
  try { return new URL('html2canvas.min.js', scriptSrc).href; } catch (e) { return ''; }
}

/** Звідки пробувати бібліотеку, по черзі: опція `shotLib`, файл поруч із нашим скриптом, CDN — останній запас (бандл вставлено
 *  текстом; опубліковане без файла поруч). */
export const libSources = (option, beside, cdn) => [...new Set([option, beside, cdn].filter(Boolean))];

const STILL = 'data-shot-still';
/** `id` анімацій спалаху піна (`_flash` шару): вони наші, а не сторінки. */
export const FLASH_ID = 'cl-el-flash';
const kebab = (p) => p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** Ключ кадру анімації → CSS-імʼя: власні змінні як є, `webkit*` з дефісом спереду, `cssFloat`/`cssOffset` без `css`. */
const cssName = (key) => (key.startsWith('--') ? key : key === 'cssFloat' ? 'float' : key === 'cssOffset' ? 'offset' : kebab(key).replace(/^-?webkit-/, '-webkit-'));

/** `animation-name` з `none` там, де `gone(назва, місце)`; прибирати нічого — `''`. */
function namesWithout(cs, gone) {
  const names = split(cs.animationName);
  const out = names.map((name, i) => (name !== 'none' && gone(name, i) ? 'none' : name));
  return out.some((name, i) => name !== names[i]) ? out.join(', ') : '';
}

/** Чи доведе клон цю анімацію сам: скінченна CSS-анімація чи перехід на шкалі документа, яких сторінка не спинила. Решту (без кінця,
 *  `element.animate()`, спинені, `scroll()` і `view()`) клон почав би з нуля або не мав би зовсім. */
const intoPast = (a, doc) => (a.animationName !== undefined || a.transitionProperty !== undefined)
  && a.effect.getComputedTiming().iterations !== Infinity && a.timeline === doc.timeline && a.playState !== 'paused';

/** Значення ЦІЄЇ миті властивостей кожної анімації, яку клон не доведе сам (`intoPast`), переносяться в клон, а CSS-анімації серед них
 *  зникають там із переліку. Решта лишаються й доходять до свого кінця загальним правилом (`normalizeClone`). `apply(клон)` і `undo()`
 *  (зняти мітки з оригіналу; клон уже несе свої копії).
 *  Псевдоелементів інлайном на живій сторінці не дістати, але в клоні html2canvas ставить на їхнє місце справжні елементи зі
 *  скопійованими обчисленими стилями, тобто вже зі значеннями цієї миті: їм досить прибрати з переліку те саме. */
export function freezeEndless(doc, styleOf) {
  const frozen = new Map();
  const running = () => (doc.getAnimations ? doc.getAnimations() : []);
  /* Спалах піна ще триває — гасимо: інакше його контур і тінь потрапили б у картинку (свої значення чи в значеннях анімацій елемента). */
  for (const a of running()) if (a.id === FLASH_ID) a.cancel();
  for (const a of running()) {
    const fx = a.effect;
    if (!fx || !fx.target || fx.pseudoElement || intoPast(a, doc)) continue;
    const keys = new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)));
    for (const skip of ['offset', 'easing', 'composite', 'computedOffset']) keys.delete(skip);
    const cs = styleOf(fx.target);
    const row = frozen.get(fx.target) || { id: String(frozen.size), cs, names: new Set(), values: {} };
    if (a.animationName !== undefined) row.names.add(a.animationName);
    for (const key of keys) row.values[cssName(key)] = cs.getPropertyValue(cssName(key));
    frozen.set(fx.target, row);
  }
  for (const [el, row] of frozen) {
    row.list = namesWithout(row.cs, (name) => row.names.has(name));       // рядок, поки стиль живої сторінки той самий
    el.setAttribute(STILL, row.id);
  }
  const set = (el, name, value) => el.style.setProperty(name, value, 'important');
  return {
    apply(clone) {
      for (const row of frozen.values()) {
        const el = clone.querySelector(`[${STILL}="${row.id}"]`);
        if (!el) continue;
        if (row.list) set(el, 'animation-name', row.list);
        for (const [name, value] of Object.entries(row.values)) if (value) set(el, name, value);
      }
      for (const el of clone.querySelectorAll('html2canvaspseudoelement')) {
        const counts = split(el.style.animationIterationCount), states = split(el.style.animationPlayState), lines = split(el.style.animationTimeline);
        const names = namesWithout(el.style, (_, i) => at(counts, i) === 'infinite' || at(states, i) === 'paused' || !['', 'auto'].includes(at(lines, i)));
        if (names) set(el, 'animation-name', names);
      }
    },
    undo() { for (const el of frozen.keys()) el.removeAttribute(STILL); },
  };
}

/** Мить, у якій завмирає кожна анімація без кінця в ПРИХОВАНОМУ кадрі: обидва завантаження мають показати ту саму. */
export const HELD_MS = 1000;
export function holdEndless(doc) {
  for (const a of doc.getAnimations ? doc.getAnimations() : []) {
    if (!a.effect || a.effect.getComputedTiming().iterations !== Infinity) continue;
    try { a.pause(); a.currentTime = HELD_MS; } catch (e) { /* анімація на шкалі прокрутки: її час і так визначає прокрутка */ }
  }
}
