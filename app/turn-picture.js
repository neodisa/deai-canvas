/* Картинка ходу «було / стало» (C2): те, що можна вирішити про сторінку без мережі й розмітки канваса. Чиста: DOM приходить аргументами.
 * Елемент шукається ЛИШЕ правилом нижче («context rule 2» спайку), а не `findMatch` коментатора: той у спайку помилявся в кожному пʼятому випадку. */
export const MARGIN = 24;
export const MIN_W = 320;
export const MIN_H = 180;
export const MAX_ELEMENTS = 4000;
/** Скільки праці коштують мітки однієї відправки: вони знімаються на сторінці, на яку дивиться дизайнер. */
export const MARK_MS = 150;
export const QUIET_MS = 500;
/** Скільки предків піна памʼятається: не знайдено сам елемент — якорем стане найближчий знайдений. */
export const LEVELS = 6;
/** Пікселі, що різняться більше ніж на `TONE` в якомусь каналі. Обидві картинки рендеряться з чистого кадру тим самим движком, тож однакові сторінки
 *  дають однакові байти; малий поріг лишає зміною й білий проти `#f4f4f5`. `SAME_PIXELS` менше за будь-яку справжню зміну: лінія в 1 px завдовжки в кнопку. */
export const TONE = 6;
export const SAME_PIXELS = 8;

const arr = (x) => [...(x || [])];
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const SKIP = 'script,style,svg,template,[data-comment-layer],[data-canvas-inspector]';

function all(root, tag) {
  return arr(root.querySelectorAll(tag)).filter((e) => e.tagName.toLowerCase() === 'svg' || !e.closest(SKIP));
}

/** Той самий шлях, що `tagPath` коментатора: `div[0]`, `p[2]` від кореня. */
export function tagPath(el, root) {
  const path = [];
  for (let n = el; n && n !== root && n.parentElement; n = n.parentElement) {
    const same = arr(n.parentElement.children).filter((c) => c.tagName === n.tagName);
    path.unshift(`${n.tagName.toLowerCase()}[${same.indexOf(n)}]`);
  }
  return path;
}

const UNSAID = ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'];
const OUR_MARKS = ['data-comment-layer', 'data-canvas-inspector', 'data-deai-marks'];

/** Читач тексту сторінки: без скриптів, стилів, шаблонів і наших власних вузлів. Памʼятає прочитане — на один пошук. */
function reader() {
  const raws = new Map(), done = new Map();
  const raw = (node) => {
    let t = raws.get(node);
    if (t === undefined) {
      t = '';
      for (const c of node.childNodes) {
        if (c.nodeType === 3) t += c.textContent;
        else if (c.nodeType === 1 && !UNSAID.includes(c.tagName.toUpperCase()) && !OUR_MARKS.some((a) => c.hasAttribute(a))) t += raw(c);
      }
      raws.set(node, t);
    }
    return t;
  };
  return (node) => {
    let t = done.get(node);
    if (t === undefined) done.set(node, t = norm(raw(node)));
    return t;
  };
}

/** Що стоїть навколо: перший предок не вище за `root` (body), чий текст більший за власний, із власним, заміненим на мітку; такого нема — порожньо. */
function context(el, root, text) {
  const own = text(el);
  let q = el.parentElement;
  while (q && q !== root && text(q) === own) q = q.parentElement;
  return q && text(q) !== own ? `${q.tagName}|${text(q).replace(own, '\u0001')}` : '';
}

/** Елемент не більший за дюжину нащадків — кнопка, посилання, чип: його вигляд — це й усе всередині. */
const SMALL = 12;
const classesOf = (el) => String(el.getAttribute('class') || '').split(/\s+/).filter((c) => c && c !== 'cl-hl' && c !== 'cl-msel').sort().join(' ');

/** Ознаки вигляду елемента, одним коротким хешем: перейменування їх лишає, нова кнопка чи інша іконка — ні. У малого — кожен нащадок
 *  (іконка буває спрайтом, шрифтом чи картинкою); у секції чи картки — лише власні атрибути й прямі дочірні теги, бо хід міняє їхні нутрощі. */
function looks(el) {
  const said = ['aria-label', 'title', 'name', 'type', 'href', 'role'].map((n) => el.getAttribute(n) ?? '');
  const all = arr(el.querySelectorAll('*'));
  const inside = all.length <= SMALL
    ? [el, ...all].map((e) => [e.tagName, classesOf(e), ...['href', 'xlink:href', 'src', 'd'].map((n) => e.getAttribute(n) ?? '')].join('\u0002'))
    : [arr(el.children).map((c) => c.tagName).join()];
  let h = 5381;
  for (const ch of [classesOf(el), ...said, ...inside].join('\u0001')) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return h.toString(36);
}

/** Один пошук чи одна відправка на одній сторінці: текст кожного вузла читається раз, заголовки й переліки за тегом — раз. `check` кидає,
 *  коли вийшов строк: його питають між елементами. */
function session(root, check = () => {}) {
  const tags = new Map(), contexts = new Map(), text = reader();
  let titles;
  const s = {
    root, text, check,
    all: (tag) => { if (!tags.has(tag)) tags.set(tag, all(root, tag)); return tags.get(tag); },
    context: (el) => { if (!contexts.has(el)) contexts.set(el, context(el, root, text)); return contexts.get(el); },
    /** Заголовки сторінки за їхнім текстом. */
    titled: (title) => {
      if (!titles) {
        titles = new Map();
        for (const tag of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']) for (const h of s.all(tag)) { const t = text(h); titles.set(t, [...(titles.get(t) || []), h]); }
      }
      return titles.get(title) || [];
    },
  };
  return s;
}

/** Відбиток елемента на момент відправки. `fingerprint` — той, що в коментатора (`CommentLayer._algo`): з нього tag, стабільний id, текст і шлях. */
export function markOf(el, root, fingerprint, s = session(root)) {
  const fp = fingerprint(el, root), own = s.text(el), c = s.all(fp.tag), ctx = s.context(el);
  let twins = 0, exact = 0, around = 0;
  for (const e of c) {
    s.check();
    const near = s.context(e) === ctx;
    if (near) around += 1;
    if (s.text(e) === own) { twins += 1; if (near) exact += 1; }
  }
  return { tag: fp.tag, stableId: fp.stableId || null, ids: named(c, fp.stableId).length, text: own, path: fp.path, ctx, twins, exact, around, count: c.length,
    looks: looks(el), homes: homesOf(el, s, fingerprint) };
}

const ID_READ = {
  cid: (e) => e.getAttribute('data-comment-id'),
  testid: (e) => e.getAttribute('data-testid'),
  id: (e) => e.id,
  aria: (e) => norm(e.getAttribute('aria-label')),
};

/** Номер, який роздає бібліотека (`useId`, лічильник): після ходу той самий дістається сусідові. `cid` (`data-comment-id`) пишуть навмисно. */
const NUMBERED = /[0-9:«]|_r_[^_]*_/i;

/** Елементи з `c`, які називає ознака `stableId`; номер нікого не називає. */
function named(c, stableId) {
  if (!stableId) return [];
  const at = stableId.indexOf(':'), kind = stableId.slice(0, at), want = stableId.slice(at + 1), read = ID_READ[kind];
  return read && (kind === 'cid' || !NUMBERED.test(want)) ? c.filter((e) => read(e) === want) : [];
}

/** Предок `tag` заголовка з текстом `title`, коли такий заголовок на сторінці один: найближчий, тож заголовок вкладеного блоку зовнішній не називає. */
function headed(s, tag, title) {
  const same = s.titled(title);
  return same.length === 1 ? same[0].closest(tag) : null;
}

/** Скільки відомих предків памʼятає мітка: найближчих. */
const HOMES = 3;

/** Предки, відомі самі по собі, в яких елемент — єдиний свого тега, від найближчого: за ознакою, за тим, що вони самі одні, чи за заголовком.
 *  Номер серед сусідів не ознака: блок, вставлений вище, зсунув би всі. */
function homesOf(el, s, fingerprint) {
  const tag = el.tagName.toLowerCase(), homes = [];
  for (let n = el.parentElement; n && n !== s.root && homes.length < HOMES && all(n, tag).length === 1; n = n.parentElement) {
    s.check();
    const at = n.tagName.toLowerCase(), peers = s.all(at);
    /* Відбиток коментатора читає все піддерево: лише для предка, який має з чого зробити ознаку. */
    const sign = Object.values(ID_READ).some((read) => read(n)) ? fingerprint(n, s.root).stableId : null;
    if (named(peers, sign).length === 1) homes.push({ tag: at, sign });
    if (peers.length === 1) homes.push({ tag: at });
    for (const h of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].flatMap((x) => all(n, x))) {
      const title = s.text(h);
      if (title && headed(s, at, title) === n) homes.push({ tag: at, title });
    }
  }
  return homes.slice(0, HOMES);
}

/** Теги, яких на сторінці буває один: такий можна впізнати й на іншому місці. */
const ONCE = ['h1', 'main', 'nav', 'header', 'footer', 'form', 'aside'];

/** «Сам один»: плутати не було з чим ні тоді, ні тепер — єдиний свого тега на сторінці чи в предку, якого знайдено. Відповідає, лише коли таких
 *  елементів на сторінці стільки ж, знайдений виглядає так само, а старий текст не сидить на іншому. Перший знайдений предок вирішує: чого в ньому
 *  нема, того з дальшого не беремо. */
function alone(mark, c, s) {
  if (c.length !== mark.count) return null;
  const same = (el) => (looks(el) === mark.looks && !(mark.text && c.some((o) => o !== el && s.text(o) === mark.text)) ? el : null);
  if (mark.count === 1 && (ONCE.includes(mark.tag) || tagPath(c[0], s.root).join('>') === mark.path.join('>'))) return same(c[0]);
  for (const home of mark.homes) {
    let found;
    if (home.title) found = headed(s, home.tag, home.title);
    else {
      const peers = s.all(home.tag), by = home.sign ? named(peers, home.sign) : peers;
      found = by.length === 1 ? by[0] : null;
    }
    if (!found) continue;
    const inside = all(found, mark.tag);
    return inside.length === 1 ? same(inside[0]) : null;
  }
  return null;
}

/** Той самий елемент у новому документі, або `null`: краще нічого, ніж не той. */
export function findAgain(mark, root) {
  const s = session(root), c = s.all(mark.tag);
  if (mark.ids === 1) {                                          // ознака рахується, лише коли на відправці була тільки в нього
    const by = named(c, mark.stableId);
    if (by.length === 1) return by[0];
    if (by.length > 1) return null;
  }
  return byText(mark, c, s) || alone(mark, c, s);
}

/** За текстом і тим, що навколо. */
function byText(mark, c, s) {
  const { root, text } = s;
  if (!mark.text) return null;
  const same = c.filter((e) => text(e) === mark.text);
  const exact = same.filter((e) => s.context(e) === mark.ctx);
  const atPath = (e) => tagPath(e, root).join('>') === mark.path.join('>');
  if (exact.length > 1 && exact.length === mark.exact) return exact.find(atPath) || null;    // однакові близнюки: за місцем
  if (exact.length === 1 && mark.exact === 1) return exact[0];     // з двох однакових лишився один — невідомо, котрий
  if (same.length === 1 && mark.twins === 1) return same[0];
  if (same.length) return null;
  const at = c.filter(atPath);                                  // за місцем — лише коли таке оточення мав один елемент
  return mark.around === 1 && at.length === 1 && s.context(at[0]) === mark.ctx ? at[0] : null;
}

/** Бокс елемента в координатах документа. */
export function docBox(el, win) {
  const r = el.getBoundingClientRect();
  return { x: r.left + win.scrollX, y: r.top + win.scrollY, w: r.width, h: r.height };
}

/** Видима частина й увесь документ. */
export function viewOf(win) {
  const d = win.document.documentElement;
  return { view: { x: win.scrollX, y: win.scrollY, w: win.innerWidth, h: win.innerHeight }, page: { w: Math.max(d.scrollWidth, win.innerWidth), h: Math.max(d.scrollHeight, win.innerHeight) } };
}

/** Ділянка пари: обʼєднання боксів із полем, не менша за `MIN_W`×`MIN_H`, не вища за екран (від найвищого), у межах сторінки. Боксів нема — те, що на екрані. */
export function regionOf(boxes, { view, page }) {
  const list = (boxes || []).filter((b) => b.w > 0 && b.h > 0);
  let { x, y, w, h } = view;
  if (list.length) {
    const left = Math.min(...list.map((b) => b.x)) - MARGIN, top = Math.min(...list.map((b) => b.y)) - MARGIN;
    const right = Math.max(...list.map((b) => b.x + b.w)) + MARGIN, bottom = Math.max(...list.map((b) => b.y + b.h)) + MARGIN;
    w = Math.max(right - left, MIN_W);
    x = left - (w - (right - left)) / 2;
    h = Math.max(bottom - top, MIN_H);
    y = bottom - top < MIN_H ? top - (MIN_H - (bottom - top)) / 2 : top;
    h = Math.min(h, view.h);
  }
  w = Math.min(w, page.w);
  h = Math.min(h, page.h);
  x = Math.max(0, Math.min(x, page.w - w));
  y = Math.max(0, Math.min(y, page.h - h));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

const meets = (a, b) => a.w > 0 && a.h > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const OURS = '[data-comment-layer],[data-canvas-inspector],[data-deai-marks]';
const set = (v) => !!v && v !== 'none' && v !== 'normal';

/** Те саме правило, що `maskIcon` коментатора (`commenter/src/shot-page.js`, бандл якого тут не імпортувати): значок, чию маску знімок перемалює. */
export function maskIcon(el, cs, base, origin) {
  const image = cs.maskImage || cs.webkitMaskImage || '';
  const m = /^url\("((?:[^"\\]|\\.)*)"\)$/.exec(image);
  if (!m || /^(IMG|INPUT|TEXTAREA|SELECT|CANVAS|VIDEO|IFRAME|SVG)$/i.test(el.tagName || '')) return null;
  if (el.children?.length || String(el.textContent || '').trim()) return null;
  const all = (v, want) => !v || v === want;
  const repeat = cs.maskRepeat || cs.webkitMaskRepeat, size = cs.maskSize || cs.webkitMaskSize;
  if (repeat !== 'no-repeat' && size !== '100% 100%') return null;
  if (cs.maskMode === 'luminance' || !all(cs.maskClip, 'border-box') || !all(cs.backgroundImage, 'none') || !all(cs.boxShadow, 'none')) return null;
  const edge = (p) => ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[p.replace('*', s)]) > 0);
  if (edge('border*Width') || (!all(cs.maskOrigin, 'border-box') && edge('padding*'))) return null;
  // Обчислене значення екранує лапки й `\` (а керівні символи — шістнадцятково): без цього значок із `data:`-SVG у лапках не вантажиться.
  const address = m[1].replace(/\\(?:([0-9a-f]{1,6}) ?|(.))/gi, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
  try {
    const url = new URL(address, base);
    return !address.startsWith('#') && (url.protocol === 'data:' || url.origin === origin) ? url.href : null;
  } catch { return null; }
}

/** Поворот чи перспектива поза площиною: html2canvas бере з `matrix3d` лише пласку частину (зсув по z і `translate3d` їй не шкодять). */
function solid(transform) {
  const m = /^matrix3d\((.*)\)$/.exec(transform || '');
  return !!m && m[1].split(',').map(Number).some((v, i) => [2, 3, 6, 7, 8, 9, 11].includes(i) && Math.abs(v) > 1e-6);
}

/** Чим цей стиль псує знімок того, що під ним: код чи `''`. `icon` — чи полагодить знімок маску цього стилю. */
function spoils(cs, icon) {
  if (set(cs.filter) || set(cs.backdropFilter)) return 'filter';
  if (/text/.test(`${cs.backgroundClip} ${cs.webkitBackgroundClip}`)) return 'gradient-text';
  if (set(cs.clipPath)) return 'clip-path';
  if (set(cs.mixBlendMode)) return 'blend';
  if (solid(cs.transform) || set(cs.perspective)) return 'transform-3d';
  if (set(cs.maskImage || cs.webkitMaskImage) && !icon(cs)) return 'mask';
  return '';
}

/** Те саме для елемента з його `::before` та `::after`. */
function spoilt(el, win) {
  const at = (cs, node) => spoils(cs, (s) => maskIcon(node, s, win.document.baseURI, win.location.origin));
  const box = docBox(el, win);
  const cs = win.getComputedStyle(el);
  /* Схований лише для читача (1×1 із `clip-path`) не видно ні там, ні тут. */
  let why = at(box.w <= 1 && box.h <= 1 ? { ...pick(cs), clipPath: 'none' } : cs, el);
  for (const side of ['::before', '::after']) {
    if (why) break;
    const p = win.getComputedStyle(el, side);
    if (p.content && p.content !== 'none' && p.content !== 'normal') why = at(p, { textContent: p.content === '""' ? '' : p.content });
  }
  return why;
}
const READ = ['filter', 'backdropFilter', 'backgroundClip', 'webkitBackgroundClip', 'clipPath', 'mixBlendMode', 'transform', 'perspective',
  'maskImage', 'webkitMaskImage', 'maskRepeat', 'webkitMaskRepeat', 'maskSize', 'webkitMaskSize', 'maskMode', 'maskClip', 'maskOrigin', 'backgroundImage', 'boxShadow'];
const pick = (cs) => Object.fromEntries(READ.map((k) => [k, cs[k]]));

/** Предок у дереві, яке малюється: з тіньового дерева — до його господаря (`nodeType` 11: сторінка живе у своєму вікні). */
const above = (el) => {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode?.();
  return root && root.nodeType === 11 ? root.host || null : null;
};

/** Усі елементи, разом із тими, що у відкритих тіньових деревах (наші власні панелі — не сторінка). */
function deep(root, out = []) {
  for (const el of root.querySelectorAll('*')) {
    out.push(el);
    if (el.shadowRoot && !el.closest(OURS)) deep(el.shadowRoot, out);
  }
  return out;
}

/** Чого знімок не покаже в цій ділянці: `{ why }` (порожнє — можна) і адреси картинок з інших сайтів, які ще треба перевірити. `pause` — віддати кадр. */
export async function blockers(win, box, pause = () => Promise.resolve()) {
  const nodes = deep(win.document.body);
  if (nodes.length > MAX_ELEMENTS) return { why: 'too-big', images: [] };
  const images = [], asked = new Set();
  let n = 0;
  for (const el of nodes) {
    n += 1;
    if (n % 200 === 0) await pause();
    if (el.closest(OURS) || !meets(docBox(el, win), box)) continue;
    const tag = el.tagName.toUpperCase();
    if (tag === 'VIDEO' || tag === 'IFRAME' || tag === 'FRAME' || tag === 'EMBED' || tag === 'OBJECT') return { why: 'frame-or-video', images };
    // Не `getContext`: він створив би контекст. Вид першого памʼятає охоронець; без контексту полотно порожнє, а без охоронця — невідомо що.
    if (tag === 'CANVAS' && !['', '2d'].includes(win.__dcCanvas ? win.__dcCanvas(el) : '?')) return { why: 'webgl', images };
    if (tag === 'IMG') {
      try {
        const u = new URL(el.currentSrc || el.src, win.document.baseURI);
        if (/^https?:$/.test(u.protocol) && u.origin !== win.location.origin) images.push(u.href);
      } catch { /* без адреси — нічого малювати */ }
    }
    // Ефект предка накриває й те, що виступає за його бокс; `body` і `html` у переліку нема, тож підіймаємось до самого верху.
    for (let at = el; at && !asked.has(at); at = above(at)) {
      asked.add(at);
      const why = spoilt(at, win);
      if (why) return { why, images };
    }
  }
  return { why: '', images };
}

/** Чи різняться дві картинки (`{width, height, data}`, як `ImageData`). */
export function differs(a, b) {
  if (a.width !== b.width || a.height !== b.height) return true;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > TONE || Math.abs(a.data[i + 1] - b.data[i + 1]) > TONE || Math.abs(a.data[i + 2] - b.data[i + 2]) > TONE) {
      n += 1;
      if (n > SAME_PIXELS) return true;
    }
  }
  return false;
}

export function themeOf(win) {
  const set = win.document.documentElement.getAttribute('data-theme') || '';
  return `${set}|${win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}`;
}

/** «Сторінка стала»: правило спайку. */
export function settled(win, now, changedAt) {
  const d = win.document;
  if (d.readyState !== 'complete' || d.fonts?.status === 'loading' || now - changedAt < QUIET_MS) return false;
  if (!arr(d.images).every((i) => i.complete || i.loading === 'lazy')) return false;
  return !arr(d.getAnimations?.()).some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
}

const shown = (el, win) => { const b = docBox(el, win); return b.w > 0 && b.h > 0 ? b : null; };

/** Відбитки елемента й його предків нижче `body` (сам елемент — перший). */
export function chainOf(el, win, fingerprint, s = session(win.document.body)) {
  const root = win.document.body, out = [];
  for (let n = el; n && n !== root && out.length < LEVELS; n = n.parentElement) out.push({ mark: markOf(n, root, fingerprint, s) });
  return out;
}

/** Нова задача, а не мікрозадача: сторінка встигає відповісти дизайнерові. */
const breathe = () => new Promise((res) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => { channel.port1.close(); res(); };
  channel.port2.postMessage(0);
});

/** Мітки однієї відправки: ланцюжок кожного елемента з `elements`, між ними — хід сторінки. Праці разом не більше `budget` мс і сторінка не
 *  більша за ту, що бере `blockers`: інакше `{why: 'too-big'}` — картки не буде. → `{why: '', chains}`. */
export async function marksOf(elements, win, fingerprint, { budget = MARK_MS, now = () => performance.now(), turn = breathe } = {}) {
  const root = win.document.body, chains = [], late = new Error('too-big');
  if (root.querySelectorAll('*').length > MAX_ELEMENTS) return { why: 'too-big' };
  let left = budget, until = 0;
  const s = session(root, () => { if (now() > until) throw late; });
  for (const el of elements) {
    await turn();                                             // і перед першим: клік «Надіслати» спершу показує свій наслідок
    const from = now();
    until = from + left;
    try {
      chains.push(chainOf(el, win, fingerprint, s));
      s.check();
    } catch (e) {
      if (e !== late) throw e;
      return { why: 'too-big' };
    }
    left -= now() - from;
  }
  return { why: '', chains };
}

/** Якір: найнижчий рівень ланцюжка (із `levels`), елемент якого ЗНАЙДЕНО. Вище підіймаємось лише коли елемента нема, і не далі за предка на висоту
 *  екрана; знайдений, але без розміру (закрите вікно, інша вкладка) — якоря нема. */
export function anchorIn(chain, win, levels = chain.map((_, k) => k)) {
  for (const k of levels) {
    const el = chain[k] ? findAgain(chain[k].mark, win.document.body) : null;
    if (!el) continue;
    const box = shown(el, win);
    return box && (k === 0 || box.h <= win.innerHeight) ? { level: k, el, box } : null;
  }
  return null;
}

/** Видно: не прозорий (сам чи в предку), не схований і не за межами сторінки. Питається ПІСЛЯ прокрутки: поява за скролом уже відпрацювала. */
export function seen(el, win) {
  const box = shown(el, win);
  const { page } = viewOf(win);
  if (!box || win.getComputedStyle(el).visibility === 'hidden' || box.x >= page.w || box.y >= page.h || box.x + box.w <= 0 || box.y + box.h <= 0) return false;
  for (let n = el; n; n = n.parentElement) if (win.getComputedStyle(n).opacity === '0') return false;
  return true;
}

/** Обрізаний предком із `overflow` (внутрішня прокрутка, згорнутий блок). */
export function clipped(el, win) {
  const r = el.getBoundingClientRect();
  const { body, documentElement } = win.document;
  for (let n = el.parentElement; n && n !== body && n !== documentElement; n = n.parentElement) {
    const cs = win.getComputedStyle(n);
    if (!/hidden|auto|scroll|clip/.test(`${cs.overflow} ${cs.overflowX} ${cs.overflowY}`)) continue;
    const c = n.getBoundingClientRect();
    if (r.left < c.left - 1 || r.top < c.top - 1 || r.left + r.width > c.left + c.width + 1 || r.top + r.height > c.top + c.height + 1) return true;
  }
  return false;
}

/** Прилипле чи закріплене, нижче за екран (з усім усередині): якорем без пінів не буває — воно їде за прокруткою. Обгортка на весь екран, у якій живе
 *  застосунок, — не така. */
function stuck(el, win) {
  for (let n = el; n && n !== win.document.body; n = n.parentElement) if (/fixed|sticky/.test(win.getComputedStyle(n).position || '') && n.getBoundingClientRect().height < win.innerHeight) return true;
  return false;
}

/** Для ходу без пінів: перший блок із власним текстом у тому, що на екрані. */
export function textAnchor(win) {
  for (const el of arr(win.document.body.querySelectorAll('*'))) {
    if (el.closest(SKIP) || !arr(el.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim()) || stuck(el, win)) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.top >= 0 && r.top < win.innerHeight) return el;
  }
  return null;
}

/** Однаково для обох завантажень: якір у середину всіх своїх прокруток. */
const bring = (el) => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });

/** «Було»: якір (найвищий зі знайдених пінів) і ділянка. `spec`: `chains` пінів, `text` — ланцюжок для ходу без пінів. Прокручує до якоря.
 *  → `{aim}` — ділянка після прокрутки (`null` — якір сховано чи обрізано); `null` — якоря нема. */
export function planBefore(spec, win) {
  const pinned = spec.chains.map((chain) => ({ chain, hit: anchorIn(chain, win) }));
  const found = pinned.filter((p) => p.hit).sort((a, b) => a.hit.box.y - b.hit.box.y);
  let first = found[0];
  if (!spec.chains.length) first = { chain: spec.text, hit: anchorIn(spec.text, win) };
  if (!first?.hit) return null;
  const { chain, hit } = first;
  bring(hit.el);
  return {
    aim() {
      if (!seen(hit.el, win) || clipped(hit.el, win)) return null;
      const visible = found.filter((p) => seen(p.hit.el, win) && !clipped(p.hit.el, win));
      const box = regionOf(visible.map((p) => docBox(p.hit.el, win)), viewOf(win));
      const rel = [];
      for (let k = hit.level; k < chain.length; k++) {
        const at = anchorIn(chain, win, [k]);
        if (at) rel.push({ level: k, dx: box.x - at.box.x, dy: box.y - at.box.y });
      }
      /* У назві картки рахуються лише піни, чий САМЕ елемент знайдено, видно й він увесь у кадрі. */
      const inside = visible.filter((p) => p.hit.level === 0).map((p) => docBox(p.hit.el, win))
        .filter((b) => b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w + 1 && b.y + b.h <= box.y + box.h + 1).length;
      return { box, rel, chain, inside, selector: selectorOf(hit.el) };
    },
  };
}

/** «Стало»: той самий якір (чи найближчий предок, для якого є зсув), ділянка того самого розміру з тим самим зсувом від нього — вставлене вище її не зсуває. */
export function planAfter(before, win) {
  const hit = anchorIn(before.chain, win, before.rel.map((r) => r.level));
  if (!hit) return null;
  const rel = before.rel.find((r) => r.level === hit.level);
  bring(hit.el);
  return {
    aim() {
      if (!seen(hit.el, win) || clipped(hit.el, win)) return null;
      const at = docBox(hit.el, win), { page } = viewOf(win), { w, h } = before.box;
      // Дріб `x`, `y` лишається: елемент лягає на ту саму частку пікселя, що й на «було», інакше однаковий малюнок різниться.
      const box = { x: Math.max(0, Math.min(at.x + rel.dx, page.w - w)), y: Math.max(0, Math.min(at.y + rel.dy, page.h - h)), w, h };
      return { box, selector: selectorOf(hit.el) };
    },
  };
}

/** CSS-шлях елемента для «Показати на макеті». */
export function selectorOf(el) {
  const parts = [];
  for (let n = el; n && n.parentElement && n.tagName !== 'BODY'; n = n.parentElement) {
    const same = arr(n.parentElement.children).filter((c) => c.tagName === n.tagName);
    parts.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${same.indexOf(n) + 1})`);
  }
  return parts.length ? `body > ${parts.join(' > ')}` : '';
}

/** Та сама адреса завантажилась в одному кадрі й не завантажилась в іншому, чи не завантажилась у єдиному, де її питали: картинки можуть різнитися
 *  не через хід. Нова адреса, що завантажилась, — робота ходу, не перешкода. */
export function flaky(a, b) {
  const x = a || {}, y = b || {};
  return Object.keys({ ...x, ...y }).some((address) => (address in x && address in y ? x[address] !== y[address] : (address in x ? x : y)[address] === false));
}
