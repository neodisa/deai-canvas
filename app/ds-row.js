/**
 * Рядок дерева дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): 32 заввишки, відступ 16 на рівень (глибше
 * за `MAX_INDENT` не росте), шеврон, іконка, назва з трикрапкою й тултіпом лише коли її обрізано, бейджі, лічильник, дії
 * під курсором. `role="treeitem"` з `aria-level`, `aria-selected`, `aria-expanded` (лише коли є діти) і roving
 * `tabindex`; відкрита сторінка — ще й `aria-current="page"`. Клавіатуру дерева й жест перетягування веде застосунок
 * (`app.js`); тут — вигляд привида й лінії вставки, а розгортання з клавіатури — стрибком (М3): `setExpanded`.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";

/** Глибше за цей рівень відступ не росте: у вузькій панелі назва інакше зникла б (як `shell-panel.js`). */
export const MAX_INDENT = 7;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/**
 * `chevron`: `"open"`, `"closed"` або `null` (немає дітей — місце лишається, назви не стрибають); `chevronLabel` —
 * підпис шеврона («Розгорнути» / «Згорнути»). `selected` — відкрита сторінка, `multi` — у вибраних. `badges` — опції
 * `badgeHTML` (розмір — вкладений), `actions` — `[{ label, icon, attrs }]`: кнопки лише з іконкою, видимі під курсором
 * і з фокусом у рядку.
 */
export function rowHTML({
  name = "", icon = "page", depth = 0, chevron = null, chevronLabel = "", selected = false, multi = false,
  badges = [], count = null, actions = [], tabbable = false, attrs = "",
} = {}) {
  if (chevron != null && chevron !== "open" && chevron !== "closed") throw new RangeError(`row chevron: ${chevron}`);
  if (chevron && !chevronLabel) throw new Error("row chevron needs a chevronLabel");
  const d = Math.max(0, Math.trunc(Number(depth) || 0));
  const chev = chevron
    ? `<button type="button" class="ds-row__chev" tabindex="-1" aria-label="${esc(chevronLabel)}" data-tip="${esc(chevronLabel)}">${ico("chevright", 14)}</button>`
    : '<span class="ds-row__chev ds-row__chev--none" aria-hidden="true"></span>';
  const tail = badges.map((b) => badgeHTML({ ...b, size: "sm" })).join("")
    + (count != null && count !== "" ? `<span class="ds-row__count">${esc(count)}</span>` : "")
    + (actions.length ? `<span class="ds-row__acts">${actions.map((a) => buttonHTML({ label: a.label, icon: a.icon,
      iconOnly: true, kind: "ghost", size: "xs", attrs: a.attrs ?? "" })).join("")}</span>` : "");
  const aria = `role="treeitem" aria-level="${d + 1}" aria-selected="${!!(selected || multi)}"`
    + (selected ? ' aria-current="page"' : "") + (chevron ? ` aria-expanded="${chevron === "open"}"` : "");
  return `<div class="ds-row${multi && !selected ? " ds-row--multi" : ""}" ${aria} tabindex="${tabbable ? 0 : -1}"`
    + ` style="--_d:${Math.min(d, MAX_INDENT)}"${extra(attrs)}>${chev}${ico(icon, 16)}`
    + `<span class="ds-row__name" data-tip-overflow>${esc(name)}</span>${tail}</div>`;
}

/** Дерево — `role="tree"` з підписом; у ньому ж стоїть лінія вставки (`rowLineHTML`), тому воно — точка відліку. */
export function treeHTML({ label = "", rowsHTML = "", attrs = "" } = {}) {
  if (!label) throw new Error("tree needs a label (aria-label)");
  return `<div class="ds-tree" role="tree" aria-label="${esc(label)}"${extra(attrs)}>${rowsHTML}</div>`;
}

/**
 * Привид рядка, що його тягнуть: іде за вказівником 1:1 (`transform` ставить жест), зʼявляється одразу, гасне класом
 * `ds-row-ghost--gone` і після згасання виходить із розкладки — інакше невидимий фіксований шар лишався б над сторінкою.
 */
export function rowGhostHTML({ name = "", icon = "page", count = null, attrs = "" } = {}) {
  return `<div class="ds-row-ghost" aria-hidden="true"${extra(attrs)}>${ico(icon, 16)}<span class="ds-row-ghost__name">${esc(name)}</span>`
    + `${count != null && count !== "" ? badgeHTML({ text: String(count), tone: "accent", size: "sm" }) : ""}</div>`;
}

/** Лінія вставки: стоїть у дереві, місце (`top`) ставить жест — перескакує за вказівником; проявляється класом `ds-row-line--on`. */
export function rowLineHTML({ attrs = "" } = {}) {
  return `<div class="ds-row-line" aria-hidden="true"${extra(attrs)}></div>`;
}

/**
 * Розгорнути чи згорнути рядок: `aria-expanded`, поворот шеврона і, коли дано, новий підпис шеврона. Від клавіш
 * (`how: "key"`) — стрибком (М3): перехід шеврона вимкнено на одну зміну стилю. Дітей показує застосунок — одразу, без
 * анімації висоти (5.4). Рядок без дітей (`aria-expanded` немає) не змінюється.
 */
export function setExpanded(row, open, { how = "pointer", label = null } = {}) {
  if (!row.hasAttribute("aria-expanded")) return;
  const chev = row.querySelector(".ds-row__chev");
  const icon = chev?.querySelector(".ico");
  if (how === "key" && icon) icon.style.transition = "none";
  row.setAttribute("aria-expanded", String(!!open));
  if (label && chev) { chev.setAttribute("aria-label", label); chev.setAttribute("data-tip", label); }
  if (how === "key" && icon) {
    void icon.getBoundingClientRect();   // застосувати поворот без переходу, перш ніж повернути перехід
    icon.style.transition = "";
  }
}
