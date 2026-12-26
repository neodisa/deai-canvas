/* Картка ходу «Що змінилось» (C2): розмітка (прототип `pm-result`: назва, сегмент «Було / Стало», «Стало» першим, дві картинки однієї ділянки,
 * «Показати на макеті», бейдж «Не відкрита») і її поведінка. Картинки лежать у теці задачі; нема файла (обрізано межею сховища) — картки нема. */
import { buttonHTML } from './ds-button.js';
import { badgeHTML } from './ds-tag.js';
import { segmentHTML, attachSegment } from './ds-segment.js';
import { esc } from './esc.js';

const NAME_RE = /^chg-t-[0-9a-f]{12}-(?:b|a[0-9])\.jpg$/;
/** Адреса картинки завжди несе задачу картки: два вікна можуть стояти на двох задачах. */
export const pictureUrl = (task, name) => (typeof task === 'string' && task && typeof name === 'string' && NAME_RE.test(name)
  ? `/t/${encodeURIComponent(task)}/api/local-shots/${name}` : '');

/** Ходи, чиєї картинки вже нема: їхню картку не малюємо взагалі, щоб вона не зʼявлялась і не зникала на кожній перемальовці. */
const gone = new Set();

/** Чи файла справді нема: памʼятаємо лише відповідь сервера 404. Перезапуск канваса чи повільний диск — спробуємо на наступному малюванні. */
const missing = (url) => fetch(url, { cache: 'no-store' }).then((r) => r.status === 404, () => false);

/** Пропорція рамки картинки — самої картинки, щоб над і під нею не було порожнього; за межами 1.6–4.5 вона вписується (`contain`). Одна на обидві
 *  сторони: перемикання нічого не зсуває. Без придатного `box` (старий чи побитий рядок) — 2. У розмітку йде лише число, пораховане тут. */
function frameRatio(box) {
  const { w, h } = box || {};
  if (!(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0)) return 2;
  return Math.round(Math.min(4.5, Math.max(1.6, w / h)) * 1000) / 1000;
}

export function pictureHTML(row, tr) {
  const before = pictureUrl(row.task, row.before), after = pictureUrl(row.task, row.after);
  if (!before || !after || gone.has(row.turn)) return '';
  /* `pins` — лише ті, що в кадрі; «усі правки пачки» — коли це всі піни ходу. */
  const title = tr(row.pins > 1 && row.pins >= row.total ? 'agmShotTitleAll' : 'agmShotTitle');
  const turn = esc(row.turn);
  /* Зчитувач екрана чує, ЯКУ картинку відкриває кнопка й якої картки: назви карток однакові, тож їх розрізняють ітерація й сторінка. */
  const where = `${row.it} / ${row.page}`;
  const said = (side) => esc(`${title}: ${tr(side)} · ${where}`);
  return `<section class="agc-shot" data-turn="${turn}" data-it="${esc(row.it)}" data-page="${esc(row.page)}" data-v="after" aria-label="${esc(title)}"><div class="agc-shot__h"><span>${esc(title)}</span>`
    + badgeHTML({ text: tr('agmShotOff'), tone: 'neutral', size: 'sm', attrs: 'data-shot-off hidden' })
    + segmentHTML({ label: title, size: 'sm', value: 'after', items: [{ value: 'before', label: tr('agmShotBefore') }, { value: 'after', label: tr('agmShotAfter') }] })
    + `</div><button type="button" class="agc-shot__pic" data-agm-act="shot-zoom" data-turn="${turn}" aria-label="${said('agmShotAfter')}" data-label-before="${said('agmShotBefore')}" data-label-after="${said('agmShotAfter')}" style="aspect-ratio:${frameRatio(row.box)}">`
    + `<img data-side="before" src="${before}" alt="${esc(tr('agmShotBefore'))}"><img data-side="after" src="${after}" alt="${esc(tr('agmShotAfter'))}"></button>`
    + `<div class="agc-shot__a">${buttonHTML({ label: tr('agmShotShow'), icon: 'eye', kind: 'line', size: 'sm', attrs: `data-agm-act="shot-show" data-turn="${turn}" aria-label="${esc(`${tr('agmShotShow')} · ${where}`)}"` })}</div></section>`;
}

/** Мініатюра «стало» в рядку готової картки: та сама пара, що в картці «Що змінилось», натиск відкриває картку (веде рядок). `task` — задача вікна. */
export function pictureThumbHTML(pic, task, n, tr) {
  const after = pic ? pictureUrl(task, pic.after) : '';
  if (!after || gone.has(pic.turn)) return '';
  const label = esc(tr('agkMini', n));
  return `<button type="button" class="ag-mini" data-fk="mini:${esc(pic.turn)}" aria-label="${label}" data-tip="${label}"><img src="${after}" alt="" loading="lazy"></button>`;
}
/** Мініатюра, що не завантажилась, зникає разом із кнопкою; 404 — памʼятаємо. Помилка картинки не спливає, тож слухаємо на захопленні. */
export function watchThumbs(root, absent = missing) {
  root.addEventListener('error', (e) => {
    const button = e.target?.closest?.('.ag-mini');
    if (!button) return;
    button.hidden = true;
    const turn = String(button.dataset.fk || '').slice('mini:'.length);
    absent(e.target.getAttribute('src')).then((yes) => { if (yes) gone.add(turn); });
  }, true);
}

/** Те, що залежить від відкритого зараз: `open` — сторінка на екрані `{it, page}` чи `null`, `zoom` — чи є кому показати картинку на весь екран
 *  (нема — картинка не кнопка). Кличеться після малювання й тіком: перехід на іншу сторінку чат не перемальовує. */
export function markPictures(root, { open = null, zoom = false } = {}) {
  for (const card of root.querySelectorAll('.agc-shot')) {
    const off = card.querySelector('[data-shot-off]'), pic = card.querySelector('.agc-shot__pic');
    if (off) off.hidden = !!open && open.it === card.dataset.it && open.page === card.dataset.page;
    if (pic) pic.disabled = !zoom;
  }
}

/** Після кожного малювання чату: сегмент, вибрана сторона (переживає перемальовку в `sides`), бейдж і зникнення картки без файла. */
export function attachPictures(root, sides, view, attach = attachSegment, absent = missing) {
  for (const card of root.querySelectorAll('.agc-shot')) {
    const turn = card.dataset.turn;
    const pic = card.querySelector('.agc-shot__pic');
    const show = (v) => { card.dataset.v = v; pic?.setAttribute?.('aria-label', v === 'before' ? pic.dataset.labelBefore : pic.dataset.labelAfter); };
    const seg = attach(card.querySelector('.ds-seg'), { onChange: (v) => { sides.set(turn, v); show(v); } });
    if (sides.get(turn) === 'before') { seg.select('before'); show('before'); }
    for (const img of card.querySelectorAll('img')) img.addEventListener('error', () => {
      card.hidden = true;
      absent(img.getAttribute('src')).then((yes) => { if (yes) gone.add(turn); });
    }, { once: true });
  }
  markPictures(root, view);
}

/** Елементи з обведенням, яке ще стоїть. */
const flashing = new WeakMap();
/** Обвести `el` на `ms` і показати його. Повторний виклик, доки контур стоїть, лише відсуває його зняття: повертають те, що було ДО першого. */
export function flashElement(el, outline, ms = 2000, win = globalThis) {
  const prior = flashing.get(el);
  if (prior) win.clearTimeout(prior.timer);
  const was = prior ? prior.was : [el.style.outline, el.style.outlineOffset];
  el.scrollIntoView({ block: 'center' });
  el.style.outline = outline; el.style.outlineOffset = '2px';
  const timer = win.setTimeout(() => { [el.style.outline, el.style.outlineOffset] = was; flashing.delete(el); }, ms);
  flashing.set(el, { was, timer });
}

/** Шукати `sel` раз на 250 мс, доки `here()` (на екрані та сама сторінка): знайшли — `flash(el)`. Кадр ще вантажиться — пробуємо до 5 с. З `missed` не
 *  чекають так довго: документ завантажений, а елемента за секунду нема (чи селектор невалідний) — `missed()`; без нього — тихо. */
export async function findAndFlash(sel, { doc, here, flash, missed, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    if (!here()) return;
    let el = null, at = null;
    try { at = doc(); el = at?.querySelector(sel); } catch { break; }
    if (el) { flash(el); return; }
    if (missed && i >= 3 && at?.readyState === 'complete') break;
  }
  missed?.();
}
