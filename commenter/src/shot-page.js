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

/** Колір під ціллю: шари тла від `el` угору (ціль свій фон малює сама, тож їй передають батька) до першого
 *  непрозорого; нема жодного — колір чистої сторінки (темна `color-scheme` малює темне полотно). */
export function realBackground(el, styleOf, toRgba) {
  const layers = [];
  let scheme = '';
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = styleOf(n);
    if (!n.parentElement) scheme = String(cs.colorScheme || '');
    if (layers.length && layers[layers.length - 1][3] >= 1) continue;
    const c = rgba(rewriteColors(cs.backgroundColor, toRgba));
    if (c && c[3] > 0) layers.push(c);
  }
  let out = /dark/.test(scheme) && !/light/.test(scheme) ? [18, 18, 18] : [255, 255, 255];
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

/** Анімації без кінця (пульс, бігучий рядок) клон почав би з нуля, а загальне правило «доведи до кінця» могло б лишити їх порожнім місцем.
 *  Тому їхні значення ЦІЄЇ миті переносяться в клон, а саму анімацію там вимкнено. `apply(клон)` і `undo()` (зняти мітки з оригіналу).
 *  Псевдоелементів інлайном не дістати: вони йдуть загальним правилом. */
export function freezeEndless(doc, styleOf) {
  const frozen = new Map();
  for (const a of doc.getAnimations ? doc.getAnimations() : []) {
    const fx = a.effect;
    if (!fx || !fx.target || fx.pseudoElement || fx.getComputedTiming().iterations !== Infinity) continue;
    const props = new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)));
    for (const skip of ['offset', 'easing', 'composite', 'computedOffset']) props.delete(skip);
    const cs = styleOf(fx.target);
    const row = frozen.get(fx.target) || { id: String(frozen.size), values: {} };
    for (const p of props) row.values[kebab(p)] = cs[p];
    frozen.set(fx.target, row);
  }
  for (const [el, row] of frozen) el.setAttribute(STILL, row.id);
  return {
    apply(clone) {
      for (const row of frozen.values()) {
        const el = clone.querySelector(`[${STILL}="${row.id}"]`);
        if (!el) continue;
        el.style.setProperty('animation', 'none', 'important');
        for (const [p, v] of Object.entries(row.values)) if (v) el.style.setProperty(p, v, 'important');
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
