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
  return `<section class="agc-shot" data-turn="${turn}" data-it="${esc(row.it)}" data-page="${esc(row.page)}" data-v="after" aria-label="${esc(title)}"><div class="agc-shot__h"><span>${esc(title)}</span>`
    + badgeHTML({ text: tr('agmShotOff'), tone: 'neutral', size: 'sm', attrs: 'data-shot-off hidden' })
    + segmentHTML({ label: title, size: 'sm', value: 'after', items: [{ value: 'before', label: tr('agmShotBefore') }, { value: 'after', label: tr('agmShotAfter') }] })
    + `</div><button type="button" class="agc-shot__pic" data-agm-act="shot-zoom" data-turn="${turn}" aria-label="${esc(title)}" style="aspect-ratio:${frameRatio(row.box)}">`
    + `<img data-side="before" src="${before}" alt="${esc(tr('agmShotBefore'))}"><img data-side="after" src="${after}" alt="${esc(tr('agmShotAfter'))}"></button>`
    + `<div class="agc-shot__a">${buttonHTML({ label: tr('agmShotShow'), icon: 'eye', kind: 'line', size: 'sm', attrs: `data-agm-act="shot-show" data-turn="${turn}"` })}</div></section>`;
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
    const seg = attach(card.querySelector('.ds-seg'), { onChange: (v) => { sides.set(turn, v); card.dataset.v = v; } });
    if (sides.get(turn) === 'before') { seg.select('before'); card.dataset.v = 'before'; }
    for (const img of card.querySelectorAll('img')) img.addEventListener('error', () => {
      card.hidden = true;
      absent(img.getAttribute('src')).then((yes) => { if (yes) gone.add(turn); });
    }, { once: true });
  }
  markPictures(root, view);
}
