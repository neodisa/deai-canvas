// app/composer-host.js
/**
 * Один вузол композера, що ПЕРЕЇЖДЖАЄ між панеллю агента й острівцем (B2a, задача 4): його не копіюють і не перебудовують заново — чернетка, виділення,
 * IME, відкриті меню й фокус живуть у самому вузлі. Тут — лише чисті шматки: як перенести вузол, не скинувши стан, і які діє-імена належать оболонці,
 * а не контролеру агента. DOM-проводка — в `app.js`.
 */

/** Дії композера, які веде оболонка (місце композера), а не контролер агента `agent-mode.js`. */
export const SHELL_ACTS = Object.freeze(["place", "collapse"]);
export const isShellAct = (name) => SHELL_ACTS.includes(name);

/**
 * Перенести `node` у кінець `parent` (чи перед `before`), зберігши стан. Де є `moveBefore` (Chromium 133+) — ним: фокус, виділення й анімації не скидаються. Інакше —
 * звичайна вставка (вузол лишається тим самим, фокус із нього знімається, але значення, виділення поля й відкриті меню — його властивості). `moveBefore`
 * вимагає, щоб обидва місця були підключені до документа або обидва ні: інакше — вставка. Повертає, чим перенесено: `same`, `moveBefore`, `insert`.
 */
export function moveInto(parent, node, before = null) {
  if (node.parentNode === parent && (before ? node.nextSibling === before : parent.lastChild === node)) return "same";
  if (typeof parent.moveBefore === "function" && node.isConnected && parent.isConnected && node.parentNode) {
    try { parent.moveBefore(node, before); return "moveBefore"; } catch { /* інший документ чи недопустимий вузол: звичайна вставка нижче */ }
  }
  parent.insertBefore(node, before);
  return "insert";
}

/**
 * Композер видно на екрані? Одне місце істини: від нього залежать торець капсули (його нема, поки композер видно) і тост про збій відправки.
 * Видно, коли вузол не сховано й він стоїть над острівцем (відкритий) або в ВІДКРИТІЙ панелі під вкладкою «Чат» (на вкладках карток хост сховано).
 */
export const composerVisibleOf = ({ hidden = false, islandOpen = false, panelOpen = false, inPanel = false, tab = "chat" } = {}) =>
  !hidden && (islandOpen || (panelOpen && inPanel && tab === "chat"));

/** Скільки кнопок відправки зараз на екрані: кругла «↑» видимого композера й торець капсули. Торець — лише коли композера не видно (`capShown` дає модель). */
export const sendsOnScreen = ({ visible, capShown }) => (visible ? 1 : 0) + (!visible && capShown ? 1 : 0);
