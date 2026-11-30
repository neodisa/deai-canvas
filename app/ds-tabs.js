/**
 * Вкладки дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): смуга 40, вкладка 32 завширшки до 220, маркер
 * простору задачі, стан агента іконкою (працює — ще й дихає, М11), лічильник нових, хрестик 24 із ціллю 28. Вкладка веде
 * на іншу задачу (навігація), а не перемикає панель на сторінці, тож це не `tablist`: активна несе
 * `aria-current="page"` (як `tabs-view.js`). Перемальовка (`render`) — FLIP за ключем `data-flip`: нова проявляється,
 * сусіди й «+» доїжджають; закриття спершу гасить вкладку, потім сусіди доїжджають. Наведення й перемикання — миттєві.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";
import { flipKeyed, tween, duration, cssCurve, canMove, EASE } from "./motion.js";

/** Стан агента на вкладці — ті самі, що в острівці (`claude-status.js`). */
export const TAB_STATES = Object.freeze(["working", "waiting", "blocked", "done"]);
const STATE_ICON = Object.freeze({ working: "dot", waiting: "help", blocked: "warn", done: "check" });
const SPACES = ["space-1", "space-2", "space-3", "space-4", "space-5", "space-6"];

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/**
 * Одна вкладка. `space` — простір задачі (`space-1…6`, крапка-маркер його кольору); `state` — з `TAB_STATES` разом зі
 * `stateLabel`; `news` — нові коментарі разом із `newsLabel`. `attrs` — на кнопку вкладки, `closeAttrs` — на хрестик.
 */
function tabHTML({ id, name = "", space = null, state = null, stateLabel = "", news = 0, newsLabel = "", active = false,
  closeLabel = "", attrs = "", closeAttrs = "" }) {
  if (!id) throw new Error("tab needs an id");
  if (!closeLabel) throw new Error(`tab ${id} needs a closeLabel`);
  if (space != null && !SPACES.includes(space)) throw new RangeError(`tab space: ${space}`);
  if (state != null && !TAB_STATES.includes(state)) throw new RangeError(`tab state: ${state}`);
  if (state && !stateLabel) throw new Error(`tab ${id} state needs a stateLabel`);
  if (news > 0 && !newsLabel) throw new Error(`tab ${id} news needs a newsLabel`);
  const marker = `<span class="ds-tab__marker"${space ? ` data-space-color="${space}"` : ""} aria-hidden="true"></span>`;
  const st = state
    ? `<span class="ds-tab__state ds-tab__state--${state}" role="img" aria-label="${esc(stateLabel)}">${ico(STATE_ICON[state], 14)}</span>` : "";
  const nw = news > 0
    ? badgeHTML({ text: news > 99 ? "99+" : String(news), tone: "warn", size: "sm", attrs: `role="img" aria-label="${esc(newsLabel)}"` }) : "";
  return `<div class="ds-tab" data-flip="tab:${esc(id)}" data-tab="${esc(id)}">`
    + `<button type="button" class="ds-tab__main"${active ? ' aria-current="page"' : ""}${extra(attrs)}>`
    + `${marker}<span class="ds-tab__name" data-tip-overflow>${esc(name)}</span>${st}${nw}</button>`
    + `<button type="button" class="ds-tab__close" aria-label="${esc(closeLabel)}" data-tip="${esc(closeLabel)}"${extra(closeAttrs)}>`
    + `${ico("x", 14)}</button></div>`;
}

/** Лише вкладки — для перемальовки списку (`render`) без смуги й «+». */
export function tabListHTML(tabs = []) {
  return tabs.map(tabHTML).join("");
}

/** Смуга вкладок: `label` — підпис навігації, `addLabel` — підпис «+» (тултіп і `aria-label`). */
export function tabsHTML({ label = "", tabs = [], addLabel = "", addAttrs = "", attrs = "" } = {}) {
  if (!label) throw new Error("tabs need a label (aria-label)");
  if (!addLabel) throw new Error("tabs need an addLabel");
  return `<nav class="ds-tabs" aria-label="${esc(label)}"${extra(attrs)}><div class="ds-tabs__list">${tabListHTML(tabs)}</div>`
    + buttonHTML({ label: addLabel, icon: "plus", iconOnly: true, kind: "ghost", size: "sm", attrs: `data-flip="add"${extra(addAttrs)}` })
    + "</nav>";
}

/**
 * Оживити смугу. Клік по вкладці — `onSelect(id, how)` (миттєво; `how` — `"key"`, коли клік дала клавіша, інакше
 * `"pointer"`); хрестик або середня кнопка — вкладка гасне (`opacity` кроку 1, `ease-in`), потім `onClose(id)`; «+» —
 * `onAdd()`. Повертає:
 * - `render(tabs, { how })` — перемалювати список із FLIP (5.4: нова проявляється, сусіди й «+» доїжджають кроком 2) і
 *   показати активну;
 * - `reveal(id, how)` — прокрутити смугу до вкладки: твін кроку 2 на годиннику; колесо, дотик чи натиск його зупиняють;
 *   від клавіш (`how: "key"`) і під «менше руху» — одразу;
 * - `close(id)` — те саме, що хрестик.
 */
export function attachTabs(root, { onSelect = () => {}, onClose = () => {}, onAdd = () => {} } = {}, env) {
  const list = root.querySelector(".ds-tabs__list");
  let scroll = null;
  const stop = () => { scroll?.stop(); scroll = null; };
  const tabOf = (el) => el?.closest?.(".ds-tab");
  const close = (tab) => {
    if (!tab || tab.dataset.closing) return;
    tab.dataset.closing = "1";
    const id = tab.dataset.tab;
    const fade = typeof tab.animate === "function"
      ? tab.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(1, env.scale ?? 1), easing: cssCurve("in"), fill: "forwards" })
      : null;
    (fade ? fade.finished : Promise.resolve()).then(() => onClose(id), () => onClose(id));
  };
  const onClick = (e) => {
    if (e.target.closest?.(".ds-tab__close")) { close(tabOf(e.target)); return; }
    const main = e.target.closest?.(".ds-tab__main");
    if (main) { onSelect(tabOf(main).dataset.tab, e.detail === 0 ? "key" : "pointer"); return; }   // клік від клавіші — detail 0
    if (e.target.closest?.('[data-flip="add"]')) onAdd();
  };
  const onAux = (e) => { if (e.button === 1 && tabOf(e.target)) { e.preventDefault(); close(tabOf(e.target)); } };
  root.addEventListener("click", onClick);
  root.addEventListener("auxclick", onAux);
  for (const type of ["wheel", "touchstart", "pointerdown"]) list.addEventListener(type, stop, { passive: true });
  const reveal = (id, how = "pointer") => {
    const tab = [...list.querySelectorAll(".ds-tab")].find((t) => t.dataset.tab === id);
    if (!tab) return;
    const from = list.scrollLeft;
    const left = tab.offsetLeft;   // список — точка відліку (`position: relative` у ds.css)
    const to = left < from ? left : left + tab.offsetWidth > from + list.clientWidth ? left + tab.offsetWidth - list.clientWidth : from;
    stop();
    if (to === from) return;
    if (how === "key" || !canMove(env)) { list.scrollLeft = to; return; }
    scroll = tween(duration(2, env.scale ?? 1), (p) => { list.scrollLeft = from + (to - from) * p; }, env, EASE.out);
  };
  return {
    render(tabs, { how = "pointer" } = {}) {
      flipKeyed(root, "data-flip", () => { list.innerHTML = tabListHTML(tabs); }, env, { step: 2, ease: "out" });
      const active = tabs.find((t) => t.active);
      if (active) reveal(active.id, how);
    },
    reveal,
    close: (id) => close([...list.querySelectorAll(".ds-tab")].find((t) => t.dataset.tab === id)),
    destroy() {
      stop();
      root.removeEventListener("click", onClick);
      root.removeEventListener("auxclick", onAux);
      for (const type of ["wheel", "touchstart", "pointerdown"]) list.removeEventListener(type, stop);
    },
  };
}
