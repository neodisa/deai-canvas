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

/** Градієнт як один колір: середнє його зупинок (прозорі важать за своєю прозорістю). Не градієнт — `null`. */
function gradientMean(image, toRgba) {
  if (!/gradient\(/.test(String(image || ''))) return null;
  const stops = (rewriteColors(image, toRgba).match(/rgba?\([^()]*\)/g) || []).map(rgba).filter(Boolean);
  const weight = stops.reduce((sum, c) => sum + c[3], 0);
  return weight ? [...[0, 1, 2].map((i) => Math.round(stops.reduce((sum, c) => sum + c[i] * c[3], 0) / weight)), weight / stops.length] : null;
}

/** Колір під ціллю: шари тла від `el` угору (ціль свій фон малює сама, тож їй передають батька) до першого непрозорого; у кожного
 *  елемента градієнт лежить над його кольором. Нема жодного — колір чистої сторінки: темне полотно, коли корінь каже лише `dark`
 *  або дозволяє його, а система темна (`prefersDark`). Картинки тла й прозорість предків не враховуються. */
export function realBackground(el, styleOf, toRgba, prefersDark = false) {
  const layers = [];
  let scheme = '';
  const add = (c) => { if (c && c[3] > 0 && !(layers.length && layers[layers.length - 1][3] >= 1)) layers.push(c); };
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = styleOf(n);
    if (!n.parentElement) scheme = String(cs.colorScheme || '');
    if ((cs.webkitBackgroundClip || cs.backgroundClip) === 'text') continue;       // тло під літерами, а не під блоком
    add(gradientMean(cs.backgroundImage, toRgba));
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
const kebab = (p) => p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** Ключ кадру анімації → CSS-імʼя: власні змінні як є, `webkit*` з дефісом спереду, `cssFloat`/`cssOffset` без `css`. */
const cssName = (key) => (key.startsWith('--') ? key : key === 'cssFloat' ? 'float' : key === 'cssOffset' ? 'offset' : kebab(key).replace(/^-?webkit-/, '-webkit-'));
const list = (value) => String(value || '').split(',').map((x) => x.trim()).filter(Boolean);

/** `animation-name` з `none` на місці кожної анімації без кінця (лічильники повторів ідуть по колу за переліком назв); прибирати нічого — `''`. */
export function namesWithoutEndless(cs) {
  const names = list(cs.animationName), counts = list(cs.animationIterationCount);
  const out = names.map((name, i) => (counts.length && counts[i % counts.length] === 'infinite' ? 'none' : name));
  return out.some((name, i) => name !== names[i]) ? out.join(', ') : '';
}

/** Анімації без кінця (пульс, бігучий рядок) клон почав би з нуля. Тому значення ЦІЄЇ миті їхніх властивостей переносяться в клон, а з
 *  переліку анімацій там прибирається лише вони: скінченні (вхідна поруч із пульсом) лишаються й доходять до свого кінця загальним
 *  правилом (`normalizeClone`). `apply(клон)` і `undo()` (зняти мітки з оригіналу; клон уже несе свої копії).
 *  Псевдоелементів інлайном на живій сторінці не дістати, але в клоні html2canvas ставить на їхнє місце справжні елементи зі
 *  скопійованими обчисленими стилями, тобто вже зі значеннями цієї миті: їм досить прибрати безкінечну анімацію з переліку. */
export function freezeEndless(doc, styleOf) {
  const frozen = new Map();
  for (const a of doc.getAnimations ? doc.getAnimations() : []) {
    const fx = a.effect;
    if (!fx || !fx.target || fx.pseudoElement || fx.getComputedTiming().iterations !== Infinity) continue;
    const keys = new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)));
    for (const skip of ['offset', 'easing', 'composite', 'computedOffset']) keys.delete(skip);
    const cs = styleOf(fx.target);
    const row = frozen.get(fx.target) || { id: String(frozen.size), names: namesWithoutEndless(cs), values: {} };
    for (const key of keys) row.values[cssName(key)] = cs.getPropertyValue(cssName(key));
    frozen.set(fx.target, row);
  }
  for (const [el, row] of frozen) el.setAttribute(STILL, row.id);
  const set = (el, name, value) => el.style.setProperty(name, value, 'important');
  return {
    apply(clone) {
      for (const row of frozen.values()) {
        const el = clone.querySelector(`[${STILL}="${row.id}"]`);
        if (!el) continue;
        if (row.names) set(el, 'animation-name', row.names);
        for (const [name, value] of Object.entries(row.values)) if (value) set(el, name, value);
      }
      for (const el of clone.querySelectorAll('html2canvaspseudoelement')) {
        const names = namesWithoutEndless(el.style);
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
