/* Ширина робочого вида макета: пресети пристроїв і розбір довільного числа.
   Чистий модуль — ні DOM, ні fetch, ні localStorage (сховище читає той, хто його
   має; сюди приходить уже рядок). Тестується юнітами, як camera.js і layout.js.

   ЄДИНА величина стану — ширина в пікселях або `null` (десктоп, вільна ширина
   вікна). Другого прапорця «режим» немає зумисно: підсвітка сегмента виводиться
   з ширини (`activePreset`), тому «вибрав планшет» і «набрав 768 руками» — це
   один і той самий стан, а не два, які колись розійдуться. */
import { t } from "./i18n.js";

/** Найвужче, що має сенс показувати: вужче за 240 не існує живих екранів. */
export const MIN_W = 240;
/** Найширше: 4K. Вище — не перегляд, а промах по клавіатурі. */
export const MAX_W = 3840;

/* Реальні пристрої, а не брейкпоінти наших макетів (рішення дизайнера
   01.09.2026). Сенс саме в розбіжності: у design-work живе `max-width:760px`, і
   справжній iPad (768) його не вмикає. Перемикач мусить показувати цю дірку, а
   не ховати її зручним числом. */
export const PRESETS = [
  { id: 'desktop', w: null, h: null,
    get label() { return t('vpDesktop'); },
    get hint() { return t('vpDesktopHint'); } },
  { id: 'tablet', w: 768, h: 1024,
    get label() { return t('vpTablet'); },
    get hint() { return t('vpTabletHint'); } },
  /* 375, а не 390 (рішення власника 29.09.2026): це токен ДС
     `--screen-size-375-mobile` і ширина, на якій Ольга робить мобільні макети
     United. На 390 сторінка 375 отримувала поля по 7.5px, а піни — підпис
     «мобільна · 390» до дизайну під 375. Кадри старих задач `@390` під новий
     ключ `@375` не підходять — «Огляд» знімає їх заново. */
  { id: 'mobile', w: 375, h: 812,
    get label() { return t('vpMobile'); },
    get hint() { return t('vpMobileHint'); } },
];

/** Пресет, який відповідає ширині, або `null`, якщо ширина своя. */
export function activePreset(w) {
  const hit = PRESETS.find((p) => p.w === w);
  return hit ? hit.id : null;
}

/* Число з поля вводу. Хвіст `px` приймаємо: саме в такому вигляді ширину
   копіюють із девтулзів і з медіа-запиту. */
const NUM_RE = /^-?\d+(?:\.\d+)?$/;

/** Найменша й найбільша висота кадру: вужче/нижче 240 живих екранів нема, понад 4000 — не перегляд, а промах по клавіатурі. */
export const MIN_H = 240;
export const MAX_H = 4000;

/* Спільний розбір розміру: межі різні, правило одне (хвіст px, дробове округлюється, затиск замість відмови). */
function parseDim(raw, min, max) {
  if (raw === null || raw === undefined) return { ok: false, reason: 'empty' };
  const s = String(raw).trim().replace(/\s*px$/i, '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (!NUM_RE.test(s)) return { ok: false, reason: 'nan' };
  const n = Math.round(Number(s));
  /* Затискаємо, а не відкидаємо: «20» — не описка, а намір «якнайвужче», і
     відмова лишила б у полі число, якого немає на екрані. `clamped` існує, щоб
     інтерфейс сказав уголос, що число підмінили. */
  if (n < min) return { ok: true, n: min, clamped: true };
  if (n > max) return { ok: true, n: max, clamped: true };
  return { ok: true, n, clamped: false };
}

/**
 * Розбір довільної ширини.
 * @returns {{ok:true,w:number,clamped:boolean}|{ok:false,reason:'empty'|'nan'}}
 */
export function parseWidth(raw) {
  const r = parseDim(raw, MIN_W, MAX_W);
  return r.ok ? { ok: true, w: r.n, clamped: r.clamped } : r;
}
/** @returns {{ok:true,h:number,clamped:boolean}|{ok:false,reason:'empty'|'nan'}} */
export function parseHeight(raw) {
  const r = parseDim(raw, MIN_H, MAX_H);
  return r.ok ? { ok: true, h: r.n, clamped: r.clamped } : r;
}

/** Що покласти в сховище. Десктоп — словом, не порожнім рядком. */
export function storeValue(w) {
  return w === null ? 'desktop' : String(w);
}

/**
 * Що прочитати зі сховища. Усе незрозуміле — десктоп: інструмент не має падати
 * через рядок, який хтось правив руками. Числа проходять ТОЙ САМИЙ затиск, що й
 * ввід, інакше в стилі опинилось би 99999px після зміни діапазону.
 */
export function readStored(raw) {
  if (raw === null || raw === undefined || raw === 'desktop') return null;
  const r = parseWidth(raw);
  return r.ok ? r.w : null;
}

/**
 * Ширина, якою знімається «Огляд» за замовчуванням. Це та сама ширина, якою
 * знімали до появи вьюпортів на полотні, і саме тому вона типова: ключі наявних
 * кадрів не змінюються, міграції немає.
 * ⚠️ Мусить дорівнювати `CARD_W` у `app/canvas-geom.js` — звірку тримає тест.
 */
export const CANVAS_W = 1280;

/**
 * Пресети ПОЛОТНА. Відрізняються від `PRESETS` одним: «Десктоп» тут ЧИСЛО, бо на
 * полотні немає вікна, ширину якого можна взяти. Поля довільної ширини в
 * «Огляді» немає свідомо — там кожна ширина це окремий набір знімків на диску.
 */
export const CANVAS_PRESETS = PRESETS.map((p) => ({
  id: p.id,
  w: p.w ?? CANVAS_W,
  /* `label`/`hint` — ГЕТТЕРИ, а не спред `...p`. Спред копіює РЕЗУЛЬТАТ
     виклику геттера в момент, коли рахується сам `.map()` — тобто один раз при
     імпорті, ДО того як хтось перемкне мову. Це та сама пастка, що й у
     `PRESETS` вище, тільки на крок далі: масив, зібраний з масиву геттерів,
     сам мусить лишитись масивом геттерів, інакше застигання ховається за
     спредом, і мутація, яка ловить пастку в `PRESETS`, цю не бачить.
     Підказка для «Десктоп» — своя, і не для краси: успадкована від `PRESETS`
     казала б у «Огляді» «вільна ширина вікна», хоч вільної ширини вікна там
     немає за визначенням — кадр знімається у фіксованих 1280. Тултіп, який
     описує не той механізм, гірший за відсутній: він відправляє шукати
     причину не туди. */
  get label() { return p.label; },
  get hint() { return p.w === null ? t('vpCanvasDesktopHint', CANVAS_W) : p.hint; },
}));

/** Ключ кадру з шириною. Типова ширина суфікса НЕ додає — див. `CANVAS_W`. */
export function frameKey(key, w) {
  return w === CANVAS_W ? key : `${key}@${w}`;
}

const FRAME_KEY_RE = /^(.*)@([1-9]\d{1,3})$/;

/**
 * Ключ кадру → `{key, w}`. Усе, що не схоже на ширину, лишається частиною
 * ключа: манифест приїжджає з чужої машини, і сміття не сміє прикидатись
 * шириною — інакше кадр поїхав би не в ту колонку полотна.
 */
export function splitFrameKey(id) {
  const m = FRAME_KEY_RE.exec(String(id));
  return m ? { key: m[1], w: Number(m[2]) } : { key: String(id), w: CANVAS_W };
}

/* ── frames: розмір кадру ─────────────────────────────────────────────────── */
/** Іконка пристрою за шириною: ≤480 мобайл, ≤1024 планшет, інакше й «авто» (null) — десктоп. */
export function frameDevice(w) {
  return w === null || w === undefined ? 'desktop' : w <= 480 ? 'mobile' : w <= 1024 ? 'tablet' : 'desktop';
}

/** «W × H»; `auto` — слово для null (передає викликач: модуль не знає мови). `widthOnly` — лише ширина (полотно «Огляду»). */
export function sizeText(w, h, auto, widthOnly = false) {
  return widthOnly ? String(w ?? auto) : `${w ?? auto} × ${h ?? auto}`;
}

/** Підпис кадру й підказка кнопки: «назва · W × H» (+ « · NN%» лише коли кадр стиснуто). */
export function labelText({ name = '', w, h, auto, widthOnly = false, pct = null }) {
  const size = sizeText(w, h, auto, widthOnly);
  return `${name ? `${name} · ` : ''}${size}${pct !== null && pct < 100 ? ` · ${pct}%` : ''}`;
}

/* ── frames: шаблони розміру (вбудовані, що редагуються, + власні) ─────────────
   Сховище `{b:{id:{name?,w?,h?}}, own:[{id,name,w,h}]}`. У `b` лише ВІДМІННЕ від типового (ключ є = перекрито),
   `null` — «авто». Усі операції чисті й повертають НОВИЙ стан: DOM-шар лише кладе його у змінну й сховище. */
export const NAME_MAX = 24;
export const NEW_ID = 'new';
export const FRAMES_KEY = 'dc-frames';
export const VP_W_KEY = 'dc-viewport';
export const VP_H_KEY = 'dc-viewport-h';

const BUILTIN_IDS = PRESETS.map((p) => p.id);
const cleanName = (s) => (typeof s === 'string' ? s.trim() : '');
const nameOk = (s) => { const n = cleanName(s); return n.length > 0 && [...n].length <= NAME_MAX; };
const dimOk = (v, min, max) => v === null || (Number.isInteger(v) && v >= min && v <= max);

export const emptyStore = () => ({ b: {}, own: [] });

/** Сховище з рядка. Усе незрозуміле — порожній набір: інструмент не падає через рядок, який хтось правив руками. */
export function parseTemplates(raw) {
  const store = emptyStore();
  let a;
  try { a = JSON.parse(raw); } catch (e) { return store; }
  if (!a || typeof a !== 'object' || Array.isArray(a)) return store;
  if (a.b && typeof a.b === 'object' && !Array.isArray(a.b)) {
    for (const id of BUILTIN_IDS) {
      const o = a.b[id];
      if (!o || typeof o !== 'object') continue;
      const e = {};
      if (nameOk(o.name)) e.name = cleanName(o.name);
      if ('w' in o && dimOk(o.w, MIN_W, MAX_W)) e.w = o.w;
      if ('h' in o && dimOk(o.h, MIN_H, MAX_H)) e.h = o.h;
      if (Object.keys(e).length) store.b[id] = e;
    }
  }
  if (Array.isArray(a.own)) {
    const seen = new Set([...BUILTIN_IDS, NEW_ID]);
    for (const f of a.own) {
      if (!f || typeof f.id !== 'string' || !f.id || seen.has(f.id)) continue;
      if (!nameOk(f.name) || !dimOk(f.w, MIN_W, MAX_W) || !dimOk(f.h, MIN_H, MAX_H)) continue;
      seen.add(f.id);
      store.own.push({ id: f.id, name: cleanName(f.name), w: f.w, h: f.h });
    }
  }
  return store;
}

/** Що покласти в сховище: лише відмінне від типового. */
export function serializeTemplates(store) {
  const b = {};
  for (const p of PRESETS) {
    const o = store.b[p.id];
    if (!o) continue;
    const e = {};
    if (o.name !== undefined && o.name !== p.label) e.name = o.name;
    if ('w' in o && o.w !== p.w) e.w = o.w;
    if ('h' in o && o.h !== p.h) e.h = o.h;
    if (Object.keys(e).length) b[p.id] = e;
  }
  return JSON.stringify({ b, own: store.own.map(({ id, name, w, h }) => ({ id, name, w, h })) });
}

/** Повний перелік: вбудовані (з правками) + власні. `edited` — вбудований відрізняється від типового. */
export function resolveTemplates(store) {
  const built = PRESETS.map((p) => {
    const o = store.b[p.id] || {};
    const name = o.name ?? p.label;
    const w = 'w' in o ? o.w : p.w;
    const h = 'h' in o ? o.h : p.h;
    return { id: p.id, builtin: true, name, w, h, edited: name !== p.label || w !== p.w || h !== p.h };
  });
  return [...built, ...store.own.map((f) => ({ ...f, builtin: false, edited: false }))];
}
export const defaultTemplates = () => resolveTemplates(emptyStore());

/** Шаблон, чий розмір збігається з поточним; перший зі збігом (вбудовані йдуть першими). */
export const activeTemplateId = (list, w, h) => list.find((f) => f.w === w && f.h === h)?.id ?? null;

/**
 * Перевірка чернетки редактора `{name, w, h}` (w/h — сирі рядки або числа).
 * Порожнє w/h = «авто»; число поза межами затискається (`clamped`); нечисло — помилка ПОЛЯ (редактор лишається відкритим).
 * Назва: порожня — помилка для власного, для вбудованого це «типова назва».
 */
export function validateDraft(draft, { builtin = false } = {}) {
  const errors = {};
  const name = cleanName(draft.name);
  if (!name) { if (!builtin) errors.name = 'empty'; } else if ([...name].length > NAME_MAX) errors.name = 'long';
  let clamped = false;
  const dim = (key, raw, parse) => {
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    const r = parse(raw);
    if (!r.ok) { errors[key] = r.reason; return null; }
    if (r.clamped) clamped = true;
    return key === 'w' ? r.w : r.h;
  };
  const w = dim('w', draft.w, parseWidth);
  const h = dim('h', draft.h, parseHeight);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, w, h }, clamped };
}

/** Наступний вільний `t<N>` (максимум + 1: id видаленого не повторюється, поки живі старші). */
export function newTemplateId(store) {
  const nums = store.own.map((f) => /^t(\d+)$/.exec(f.id)).filter(Boolean).map((m) => Number(m[1]));
  return `t${Math.max(0, ...nums) + 1}`;
}

/** Зберегти шаблон `id` (`NEW_ID` — створити). → `{store, id}`; невідомий id → `{store, id:null}`. */
export function saveTemplate(store, id, { name, w, h }) {
  const next = { b: { ...store.b }, own: store.own.map((f) => ({ ...f })) };
  if (id === NEW_ID) {
    const nid = newTemplateId(store);
    next.own.push({ id: nid, name, w, h });
    return { store: next, id: nid };
  }
  const p = PRESETS.find((x) => x.id === id);
  if (p) {
    const e = {};
    if (name && name !== p.label) e.name = name;
    if (w !== p.w) e.w = w;
    if (h !== p.h) e.h = h;
    if (Object.keys(e).length) next.b[id] = e; else delete next.b[id];
    return { store: next, id };
  }
  const o = next.own.find((f) => f.id === id);
  if (!o) return { store, id: null };
  o.name = name; o.w = w; o.h = h;
  return { store: next, id };
}

/** «Скинути» вбудований до типового. */
export function resetBuiltin(store, id) {
  const b = { ...store.b };
  delete b[id];
  return { b, own: store.own };
}
/** ✕ власний. */
export const removeOwn = (store, id) => ({ b: store.b, own: store.own.filter((f) => f.id !== id) });

/** Висота в сховище: «авто» — порожній рядок (явне значення, на відміну від відсутнього ключа). */
export const storeHeight = (h) => (h === null ? '' : String(h));

/**
 * Активний розмір зі сховища. `rawH === null` — міграція зі старого формату (був лише `dc-viewport`): ширина вбудованого
 * шаблону бере його висоту, своя ширина лишає «авто». Вже записана висота (навіть порожня) мігрувати не дає.
 * @returns {{w:number|null,h:number|null}}
 */
export function readActiveSize(rawW, rawH, list) {
  const w = readStored(rawW);
  if (rawH === null || rawH === undefined) {
    const hit = list.find((f) => f.builtin && f.w === w);
    return { w, h: hit ? hit.h : null };
  }
  const r = parseHeight(rawH);
  return { w, h: r.ok ? r.h : null };
}

/** Ширина шаблону на полотні: «авто» — типова ширина зʼємки. */
export const canvasWidthOf = (f) => f.w ?? CANVAS_W;

/**
 * Той самий перелік для «Огляду» й «Флоу»: лише ширини (кадр знімається у фіксованій ширині, висоти нема), «авто» = `CANVAS_W`,
 * однакові ширини зливаються — перший виграє (вбудовані ідуть першими). Кожна нова ширина — окремий набір знімків.
 */
export function canvasTemplates(list) {
  const seen = new Set();
  const out = [];
  for (const f of list) {
    const w = canvasWidthOf(f);
    if (seen.has(w)) continue;
    seen.add(w);
    out.push({ id: f.id, name: f.name, builtin: f.builtin, edited: f.edited, w, h: null });
  }
  return out;
}
/**
 * Куди йти «Огляду» після правки/скидання/видалення шаблону. `prevW` — ширина шаблону до, `nextW` — після (`null` — видалено),
 * `canvasW` — ширина «Огляду» зараз, `list` — НОВИЙ перелік (`canvasTemplates`). Іти лише коли «Огляд» стояв на ширині цього
 * шаблону і жоден інший шаблон її не тримає; видалений — до типової `CANVAS_W`. Нічого міняти не треба — `null`.
 */
export function canvasFollow(prevW, nextW, canvasW, list) {
  if (prevW !== canvasW || list.some((f) => f.w === canvasW)) return null;
  return nextW ?? CANVAS_W;
}
export const activeCanvasId = (list, w) => list.find((f) => f.w === w)?.id ?? null;

/** Другий рядок пункту меню: «W × H» у «Макеті», лише ширина на полотні. */
export const rowSize = (f, canvas, auto) => sizeText(f.w, f.h, auto, canvas);

/* ── frames: геометрія кадру в сцені ─────────────────────────────────────────
   Правило масштабу (рішення D-6): рамка ширша за сцену НЕ дає горизонтальної прокрутки, а стискається `transform: scale`.
   Документ усередині iframe лишається у W CSS px — масштабується лише його образ. Той, хто міряє `#frame` ззовні і несе число
   ВСЕРЕДИНУ iframe, мусить поділити на масштаб (`innerInset`). Код усередині iframe нічого не ділить: браузер сам переводить
   вказівник крізь transform. */
/** Відступ від краю сцени до кадру, px з кожного боку (так лягає масштаб «вписати»). */
export const FRAME_GUTTER = 12;
/** Висота підпису над кадром, px. Мусить дорівнювати `--ds-h-1` (`.cv-flabel` у styles.css; живий тест звіряє). */
export const LABEL_H = 24;
const MIN_SCALE = 0.1;

/**
 * Розкладка кадру `w × h` (null = «авто») у сцені `stageW × stageH` (clientWidth/Height).
 * `height` — висота розкладки (до масштабу): для «авто» це висота, що ВІЗУАЛЬНО заповнює сцену під підписом.
 * `left` — зсув зліва в px, коли кадр стиснуто (інакше `null`: центрує `margin:auto`); `marginBottom` ≤ 0 збирає розкладку.
 */
export function frameGeometry({ w, h, stageW, stageH }) {
  if (w === null && h === null) return { fixed: false };
  const sw = stageW > 0 ? stageW : 0;
  let scale = 1;
  if (w !== null && sw > 0) {
    const s = (sw - 2 * FRAME_GUTTER) / w;
    if (s < 1) scale = Math.max(MIN_SCALE, Math.floor(s * 1000) / 1000);
  }
  const fill = Math.max(0, (stageH > 0 ? stageH : 0) - LABEL_H);
  const height = h === null ? Math.round(fill / scale) : h;
  const shrunk = scale < 1;
  return {
    fixed: true,
    width: w,
    height,
    scale,
    left: shrunk ? Math.max(0, Math.round((sw - w * scale) / 2)) : null,
    marginBottom: shrunk ? Math.round(height * scale) - height : 0,
    pct: shrunk ? Math.round(scale * 100) : null,
  };
}

/** Довжину, виміряну в px ОБОЛОНКИ, — у px документа рамки (там `window.innerHeight` рахується в CSS px без масштабу). */
export function innerInset(px, scale) {
  return scale > 0 && scale < 1 ? Math.round(px / scale) : px;
}
