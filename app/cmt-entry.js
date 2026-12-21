/**
 * Де відкривається список командних коментарів (B2b, Task 2). Власник ще не обрав між двома виглядами (екран 5 дошки), тож вибір — ОДНА константа,
 * а все, що від нього залежить, читає цей модуль; перемикання 5a → 5b — зміна рядка нижче й пара тестів (див. додаток плану):
 *  · `menu`  (5a, типово): клік по «Коментарі» = клавіша C (приціл + меню режимів); список команди — пункт меню «Коментарі команди» під роздільником, з числом;
 *  · `click` (5b): клік ще й відкриває список справа, другий клік чи Esc закриває обидва; пункту «Коментарі команди» в меню нема.
 * Модуль чистий: без `window`, лише рішення «що показати» і «що зробити з панеллю на клік».
 */
export const CMT_ENTRY = "menu";

/** Число відкритих командних для меню: ціле, скінченне, не менше нуля (дробове, `Infinity`, сміття й від'ємне — нуль або відкинуте дробове). */
const countOf = (count) => { const n = Number(count); return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0; };

/** Пункт меню «Коментарі команди» (лише 5a і лише з командним каналом); `count` — відкриті командні, рядком у `kbd` ДС. */
export function teamItem({ variant = CMT_ENTRY, team = true, count = 0, label = "" } = {}) {
  if (variant !== "menu" || team === false) return null;
  return { type: "item", icon: "comment", label, kbd: String(countOf(count)), attrs: 'data-cmt="team"' };
}

/**
 * Що робить клік по «Коментарі» з панеллю: `aim` — завжди перемикач прицілу (як клавіша C); `panel` — `"keep"` (5a: панель не чіпаємо),
 * `"open"` або `"close"` (5b: разом із прицілом). Без командного каналу панелі нема в обох виглядах.
 */
export function clickPlan({ variant = CMT_ENTRY, aimOn = false, panelOpen = false, team = true } = {}) {
  if (variant !== "click" || team === false) return { aim: "toggle", panel: "keep" };
  return { aim: "toggle", panel: aimOn ? (panelOpen ? "close" : "keep") : (panelOpen ? "keep" : "open") };
}
