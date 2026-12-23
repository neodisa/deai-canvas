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

/** Прихований кадр: обидва завантаження мають показати ту саму мить, скільки б кожне не чекало на знімок. Анімація без кінця стає на паузу
 *  на `HELD_MS`; скінченна `element.animate()`, яку сторінка не спинила, доводиться до кінця (CSS-анімації й переходи доводить сам клон);
 *  спинені сторінкою та прокрутні не чіпаються: їхню мить задає сторінка. */
export const HELD_MS = 1000;
export function holdEndless(doc) {
  for (const a of doc.getAnimations ? doc.getAnimations() : []) {
    if (!a.effect) continue;
    const endless = a.effect.getComputedTiming().iterations === Infinity;
    const css = a.animationName !== undefined || a.transitionProperty !== undefined;
    if (!endless && (css || a.timeline !== doc.timeline || a.playState === 'paused')) continue;
    try {
      if (endless) { a.pause(); a.currentTime = HELD_MS; } else a.finish();
    } catch (e) { /* анімація на шкалі прокрутки (її час і так визначає прокрутка) чи з нульовою швидкістю */ }
  }
}

/* ---- Ремонт клона: те, чого html2canvas 1.4.1 не малює, перемальовується з уже завантажених пікселів. Живу сторінку не чіпаємо. ---- */

/** Скільки на все чекати: картинки клона вантажаться з кешу, а на весь знімок є 8 с. */
const REPAIR_MS = 1500;
/** Стеля пікселів одного полотна ремонту: велике фото не коштує секунд кодування. */
const REPAIR_MAX_PX = 4000000;
const num = (v) => parseFloat(v) || 0;

/** Слова значення CSS; пробіли всередині дужок (`calc(100% - 3px)`) не ділять. */
function words(value) {
  const out = [];
  let depth = 0, word = '';
  for (const ch of String(value || '').trim()) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (/\s/.test(ch) && !depth) { if (word) out.push(word); word = ''; } else word += ch;
  }
  return word ? [...out, word] : out;
}

/** Одна координата `object-position` / `mask-position` у px: `%` — від вільного місця `free`, `px` і їхня сума в `calc()`. Інше — `null`. */
export function placeAt(value, free) {
  const terms = String(value).trim().replace(/^calc\((.*)\)$/, '$1').replace(/\s-\s/g, ' -').replace(/\s\+\s/g, ' ').split(/\s+/);
  let sum = 0;
  for (const term of terms) {
    const m = /^(-?)(-?\d*\.?\d+(?:e-?\d+)?)(px|%)?$/.exec(term);
    if (!m || (!m[3] && Number(m[2]) !== 0)) return null;
    const n = (m[1] ? -1 : 1) * Number(m[2]);
    sum += m[3] === '%' ? (free * n) / 100 : n;
  }
  return sum;
}

/** Обидві координати в прямокутнику `w`×`h` для малюнка `dw`×`dh`; `null` — не знаємо, як порахувати. */
function placed(position, w, h, dw, dh) {
  const [a, b] = words(position);                              // обчислене значення має обидві координати
  const x = placeAt(a, w - dw), y = placeAt(b, h - dh);
  return x === null || y === null ? null : [x, y];
}

/** Дочекатись обіцяного, але не довше за спільний строк: `null`, коли не встигло чи кинуло. */
async function within(promise, until) {
  let timer;
  const late = new Promise((res) => { timer = setTimeout(() => res(null), Math.max(0, until - Date.now())); });
  try { return await Promise.race([promise, late]); } catch (e) { return null; } finally { clearTimeout(timer); }
}

/** Картинка клона намальована й розпакована (`drawImage` не чекатиме розпакування в головному потоці). `false` — не чіпати. */
async function ready(img, until) {
  return (await within(img.decode().then(() => !!img.naturalWidth), until)) === true;
}

/** Дати сторінці хід: нова задача, а не мікрозадача. `setTimeout` після кількох вкладень коштує 4 мс щоразу. */
const breathe = () => new Promise((res) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { channel.port1.close(); res(); };
  channel.port2.postMessage(0);
});

/** Чи пустить сторінка `data:`-картинку (CSP): питання одне на знімок, тож і повідомлення про порушення одне. */
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
async function dataAllowed(view, until) {
  const probe = new view.Image();
  probe.src = PIXEL;
  return (await within(probe.decode().then(() => true), until)) === true;
}

/** Полотно `w`×`h` CSS-пікселів у щільності знімка. */
function sheet(doc, w, h, scale) {
  const k = Math.min(scale, Math.sqrt(REPAIR_MAX_PX / (w * h)));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(w * k));
  canvas.height = Math.max(1, Math.floor(h * k));
  const g = canvas.getContext('2d');
  g.scale(canvas.width / w, canvas.height / h);
  return { canvas, g };
}

/** `data:`-адреса намальованого; `null` — полотно отруєне чужою картинкою чи не встигли (тоді лишаємо, як було). `toBlob` кодує не в головному
 *  потоці: PNG великого фото в `toDataURL` — сотні мілісекунд завмерлої сторінки. */
async function printed(canvas, until) {
  if (typeof canvas.toBlob !== 'function') {
    return canvas.toDataURL('image/png');
  }
  const blob = await within(new Promise((res) => canvas.toBlob(res, 'image/png')), until);
  if (!blob) return null;
  return within(new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = rej;
    reader.readAsDataURL(blob);
  }), until);
}

/** Кути вмісту: браузер обрізає картинку радіусом рамки мінус рамка й поле, а html2canvas — лише мінус рамка. */
function roundOff(g, cs, w, h, W, H, side) {
  const axis = (v, of) => (String(v).endsWith('%') ? (num(v) * of) / 100 : num(v));
  const radius = (corner) => { const [x = '0', y = x] = words(cs[`border${corner}Radius`]); return [axis(x, W), axis(y, H)]; };
  const [tl, tr, br, bl] = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(radius);
  const k = Math.min(1, ...[[W, tl[0] + tr[0]], [W, bl[0] + br[0]], [H, tl[1] + bl[1]], [H, tr[1] + br[1]]].map(([room, sum]) => (sum ? room / sum : 1)));
  const inner = ([x, y], ex, ey) => [Math.max(0, x * k - side[ex]), Math.max(0, y * k - side[ey])];
  const a = inner(tl, 'Left', 'Top'), b = inner(tr, 'Right', 'Top'), c = inner(br, 'Right', 'Bottom'), d = inner(bl, 'Left', 'Bottom');
  const q = Math.PI / 2;
  g.beginPath();
  g.ellipse(w - b[0], b[1], b[0], b[1], 0, -q, 0);
  g.ellipse(w - c[0], h - c[1], c[0], c[1], 0, 0, q);
  g.ellipse(d[0], h - d[1], d[0], d[1], 0, q, 2 * q);
  g.ellipse(a[0], a[1], a[0], a[1], 0, 2 * q, 3 * q);
  g.closePath();
  g.clip();
}

/** `object-fit`, крім `fill`: html2canvas розтягує картинку на весь вміст. У клоні вона стає вже намальованою — того самого розміру. */
async function repairFit(img, doc, scale, until) {
  const view = doc.defaultView, cs = view.getComputedStyle(img), fit = cs.objectFit;
  if (!(await ready(img, until))) return;
  const { width, height } = cs, position = cs.objectPosition;
  if (!/px$/.test(width) || !/px$/.test(height)) return;
  const side = {};
  for (const s of ['Top', 'Right', 'Bottom', 'Left']) side[s] = num(cs[`padding${s}`]) + num(cs[`border${s}Width`]);
  const borderBox = cs.boxSizing === 'border-box';
  const w = num(width) - (borderBox ? side.Left + side.Right : 0), h = num(height) - (borderBox ? side.Top + side.Bottom : 0);
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!(w > 0 && h > 0)) return;
  let k = fit === 'cover' ? Math.max(w / nw, h / nh) : fit === 'none' ? 1 : Math.min(w / nw, h / nh);
  if (fit === 'scale-down') k = Math.min(1, k);
  const at = placed(position, w, h, nw * k, nh * k);
  if (!at) return;
  const { canvas, g } = sheet(doc, w, h, scale);
  roundOff(g, cs, w, h, w + side.Left + side.Right, h + side.Top + side.Bottom, side);
  try { g.drawImage(img, at[0], at[1], nw * k, nh * k); } catch (e) { return; }
  const url = await printed(canvas, until);
  if (!url) return;
  const set = (name, value) => img.style.setProperty(name, value, 'important');
  set('width', width); set('height', height); set('min-width', '0'); set('max-width', 'none'); set('min-height', '0'); set('max-height', 'none');
  set('flex', '0 0 auto'); set('object-fit', 'fill');
  img.src = url;                                              // спершу src: знятий раніше srcset змусив би клон брати стару адресу
  img.removeAttribute('srcset'); img.removeAttribute('sizes');
  const parent = img.parentElement;
  if (parent && parent.tagName === 'PICTURE') for (const s of [...parent.children]) if (s.tagName === 'SOURCE') s.remove();
  await within(img.decode(), until);                          // не встигли — html2canvas вантажить адресу сам
}

/** Маска-значок, яку вміємо перемалювати: одна картинка своєї адреси чи `data:`, на порожньому елементі, без повтору. → її адреса, інакше `null`.
 *  Те саме правило повторює `blockers` картки (`app/turn-picture.js`): чого тут не полагодити, там не пара. */
export function maskIcon(el, cs, base, origin) {
  const image = cs.maskImage || cs.webkitMaskImage || '';
  const m = /^url\("((?:[^"\\]|\\.)*)"\)$/.exec(image);
  if (!m || /^(IMG|INPUT|TEXTAREA|SELECT|CANVAS|VIDEO|IFRAME|SVG)$/i.test(el.tagName || '')) return null;
  if (el.children?.length || String(el.textContent || '').trim()) return null;
  const all = (v, want) => !v || v === want;
  const repeat = cs.maskRepeat || cs.webkitMaskRepeat, size = cs.maskSize || cs.webkitMaskSize;
  if (repeat !== 'no-repeat' && size !== '100% 100%') return null;
  if (cs.maskMode === 'luminance' || !all(cs.maskClip, 'border-box') || !all(cs.backgroundImage, 'none') || !all(cs.boxShadow, 'none')) return null;
  const edge = (p) => ['Top', 'Right', 'Bottom', 'Left'].some((s) => num(cs[p.replace('*', s)]));
  if (edge('border*Width') || (!all(cs.maskOrigin, 'border-box') && edge('padding*'))) return null;
  // Обчислене значення екранує лапки й `\` (а керівні символи — шістнадцятково): без цього значок із `data:`-SVG у лапках не вантажиться.
  const address = m[1].replace(/\\(?:([0-9a-f]{1,6}) ?|(.))/gi, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
  try {
    const url = new URL(address, base);
    return !address.startsWith('#') && (url.protocol === 'data:' || url.origin === origin) ? url.href : null;
  } catch (e) { return null; }
}

/** Розмір картинки маски в боксі `W`×`H`, за `mask-size`; `null` — не знаємо. */
function maskSize(value, W, H, nw, nh) {
  if (value === 'contain' || value === 'cover') {
    const k = Math[value === 'cover' ? 'max' : 'min'](W / nw, H / nh);
    return [nw * k, nh * k];
  }
  const [a = 'auto', b = 'auto'] = words(value);
  const one = (v, of) => (v === 'auto' ? undefined : /%$/.test(v) ? (num(v) * of) / 100 : /px$/.test(v) || v === '0' ? num(v) : null);
  const w = one(a, W), h = one(b, H);
  if (w === null || h === null) return null;
  if (w === undefined && h === undefined) return [nw, nh];
  return [w === undefined ? (h * nw) / nh : w, h === undefined ? (w * nh) / nw : h];
}

/** Значок, пофарбований маскою: html2canvas маски не знає й малює суцільний квадрат. У клоні він стає картинкою тла того самого кольору й форми. */
async function repairMask(el, doc, scale, until) {
  const view = doc.defaultView, cs = view.getComputedStyle(el);
  const url = maskIcon(el, cs, doc.baseURI, view.location.origin);
  const image = new view.Image();
  if (!url.startsWith('data:')) image.crossOrigin = 'anonymous';          // маску браузер і сам бере в режимі CORS: той самий запис кешу
  image.src = url;
  if (!(await ready(image, until))) return;
  const W = el.offsetWidth, H = el.offsetHeight, colour = cs.backgroundColor;
  if (!(W > 0 && H > 0)) return;
  const size = maskSize(cs.maskSize || cs.webkitMaskSize, W, H, image.naturalWidth, image.naturalHeight);
  const at = size && placed(cs.maskPosition || cs.webkitMaskPosition, W, H, size[0], size[1]);
  if (!at) return;
  const { canvas, g } = sheet(doc, W, H, scale);
  try {
    g.drawImage(image, at[0], at[1], size[0], size[1]);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = colour;
    g.fillRect(0, 0, W, H);
  } catch (e) { return; }
  const drawn = await printed(canvas, until);
  if (!drawn) return;
  const set = (name, value) => el.style.setProperty(name, value, 'important');
  set('background-color', 'transparent'); set('background-image', `url("${drawn}")`); set('background-size', '100% 100%');
  set('background-repeat', 'no-repeat'); set('background-position', '0 0'); set('background-origin', 'border-box');
  set('mask-image', 'none'); set('-webkit-mask-image', 'none');
}

/** Чи є тут що ремонтувати: картинка з `object-fit`, крім `fill`, чи значок-маска. */
function broken(el, doc) {
  const cs = doc.defaultView.getComputedStyle(el);
  if (el.tagName === 'IMG') return !!cs.objectFit && cs.objectFit !== 'fill';
  return !!maskIcon(el, cs, doc.baseURI, doc.defaultView.location.origin);
}

/** Чи торкається елемент ділянки знімка; чого не виміряти — вважаємо, що так. */
function inArea(el, area) {
  if (!area || !el.getBoundingClientRect) return true;
  const r = el.getBoundingClientRect();
  return !(r.left >= area.left + area.width || r.left + r.width <= area.left || r.top >= area.top + area.height || r.top + r.height <= area.top);
}

/** Один ремонт клона перед тим, як html2canvas його читає: `onclone` чекає саме цю функцію. `root` — клон цілі, `area` — ділянка знімка у вікні
 *  клона (без неї — бокс `root`). По одній, зі спільним строком і ходом для сторінки між ними: сторінка дизайнера (чи відвідувача превʼю) не завмирає. */
export async function repairClone(doc, root, { scale = 1, wait = REPAIR_MS, area, turn = breathe } = {}) {
  const until = Date.now() + wait;
  const own = root.getBoundingClientRect?.();
  const where = area || (own && own.width > 0 && own.height > 0 ? own : null);
  const todo = [root, ...root.getElementsByTagName('*')].filter((el) => {
    try { return broken(el, doc) && inArea(el, where); } catch (e) { return false; }
  });
  if (!todo.length || !(await dataAllowed(doc.defaultView, until))) return;
  todo.sort((a, b) => (a.complete === false) - (b.complete === false));      // ще не завантажені — останніми: чекання на них не зʼїдає строк готових
  for (const el of todo) {
    if (Date.now() >= until) return;
    try { await (el.tagName === 'IMG' ? repairFit : repairMask)(el, doc, scale, until); } catch (e) { /* картинка лишається, як її малює бібліотека */ }
    await turn();
  }
}
