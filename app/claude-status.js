/**
 * Статус Claude поза смугою (12.10.2026): острівець унизу робочої області й бейдж
 * на іконці встановленого застосунку (Dock / панель задач). Модуль — чисті функції;
 * опит `/api/claude-status` і `navigator` — в `app.js`; острівець — `island-agent.js`.
 *
 * Правда одна — серцебиття з TTL на сервері (`serve.claude_view`). Тут нічого не
 * «гасимо» самі: `state` порожній — капсула в спокої (`idle`), бейдж знято; капсула острівця не зникає ніколи.
 *
 * Кириличних рядкових літералів тут бути не може (`tests/i18n-literals.test.mjs`): тексти — через `t()`.
 */

/** Вид бейджа: `"dot"` — Claude працює (не чекай), `"one"` — потрібен ти (чекає чи
 *  заблоковано), `"none"` — нічого. Невідомий стан — як «працює», той самий вибір, що в
 *  `islandStateOf`: острівець і бейдж не сміють казати різне. */
export function badgeFor(view, asks = 0) {
  if (Number.isInteger(asks) && asks > 0) return asks;           // запити агента режиму «Тут» чекають дизайнера: бейдж рахує їх (число), що б не казав удар відкритої задачі
  const st = view && view.state;
  if (!st || st === "done") return "none";
  if (st === "waiting" || st === "blocked") return "one";
  return "dot";
}

/** Застосувати бейдж. ⛔ Крапка — `setAppBadge()` БЕЗ аргументу: `setAppBadge(0)` за
 *  специфікацією Badging API бейдж ЗНІМАЄ. API немає (звичайна вкладка, Firefox,
 *  Linux) — тихо нічого; збій — ковтаємо: бейдж підказка, не причина ламати опит.
 *  Будь-який інший `kind` — як `"none"`: невідоме не сміє лишити бейдж висіти. */
export function applyBadge(nav, kind) {
  if (!nav || typeof nav.setAppBadge !== "function") return;
  let p;
  try {
    if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);
    else if (kind === "dot") p = nav.setAppBadge();
    else if (kind === "one") p = nav.setAppBadge(1);
    else p = typeof nav.clearAppBadge === "function" ? nav.clearAppBadge() : nav.setAppBadge(0);
  } catch (e) {
    return;
  }
  if (p && typeof p.catch === "function") p.catch(() => {});
}
