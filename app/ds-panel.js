/**
 * Панель дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): заголовок 52, тіло прокручується, межа `line-1`.
 * Відкрита чи закрита — атрибут `hidden`: місце в сітці зʼявляється одразу й зникає одразу, щойно згасне вміст — доріжки
 * грида не анімуються, поруч iframe превʼю (М5); рухається лише вміст: `opacity` + зсув 8 px (поява кроку 2 `ease-out`,
 * зникнення — лише згасання кроку 1 `ease-in`). Відкривати й закривати — `setPanelOpen`: поява грає лише на справжнє
 * відкриття, а панель, відкрита з першої появи сторінки чи перемальована застосунком, стоїть (М8).
 *
 * Ручка ширини (`gripHTML`) — окремий вузол, як `#panel-resize` застосунку: панель перемальовується, а тягнення не сміє
 * обірватися. Ручка проявляється після 60 мс спокою курсора на межі (М8); саме тягнення, Esc і подвійний клік веде
 * `panel-resize.js`.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** `title` — заголовок і підпис панелі; `headHTML` — дії в заголовку (довірена розмітка); `closeLabel` — хрестик. */
export function panelHTML({ title = "", headHTML = "", bodyHTML = "", closeLabel = "", open = true, side = "right", attrs = "" } = {}) {
  if (!title) throw new Error("panel needs a title");
  if (side !== "right" && side !== "left") throw new RangeError(`panel side: ${side}`);
  const close = closeLabel
    ? buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-ds-panel="close"' }) : "";
  return `<aside class="ds-panel${side === "left" ? " ds-panel--left" : ""}" aria-label="${esc(title)}"${open ? "" : " hidden"}${extra(attrs)}>`
    + `<div class="ds-panel__inner"><div class="ds-panel__head"><h2 class="ds-panel__title">${esc(title)}</h2>${headHTML}${close}</div>`
    + `<div class="ds-panel__body">${bodyHTML}</div></div></aside>`;
}

/** Ручка ширини: `role="separator"` зі значенням (ARIA вимагає його у фокусованого роздільника); ← → — крок. */
export function gripHTML({ label = "", now, min, max, attrs = "" } = {}) {
  if (!label) throw new Error("grip needs a label (aria-label)");
  for (const [k, v] of Object.entries({ now, min, max })) if (!Number.isFinite(v)) throw new Error(`grip needs a numeric ${k}`);
  return `<div class="ds-grip" role="separator" aria-orientation="vertical" aria-label="${esc(label)}" tabindex="0"`
    + ` aria-valuenow="${now}" aria-valuemin="${min}" aria-valuemax="${max}"${extra(attrs)}></div>`;
}

/**
 * Відкрити чи закрити панель. Поява (`@starting-style` у ds.css) чекає на атрибут `data-ds-enter`, а він живе лише одну
 * зміну стилю: інакше поява грала б і на першому кадрі сторінки, і на кожній перемальовці застосунку. Закриття — лише
 * `hidden`: вміст гасне, місце зникає разом із ним (`display` з `allow-discrete`).
 */
export function setPanelOpen(panel, open) {
  if (!!open === !panel.hidden) return;
  if (!open) { panel.hidden = true; return; }
  panel.setAttribute("data-ds-enter", "");
  panel.hidden = false;
  void (panel.querySelector(".ds-panel__inner") ?? panel).getBoundingClientRect();   // поява бере початковий стиль саме тут
  panel.removeAttribute("data-ds-enter");
}
