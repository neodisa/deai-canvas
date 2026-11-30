/**
 * Тост дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): пігулка знизу по центру, один на екрані — новий замінює
 * попередній. Живе `TOAST_MS`; поки курсор або фокус над ним — пауза. Ведучий `toastHostHTML` — постійна жива область
 * (`role="status"`): зчитувач оголошує те, що в неї потрапляє, тому застосунок ставить її один раз, а тости — всередину.
 * Таймер — чиста модель `toastClock` (тест із підробленим годинником); `showToast` лише вішає на неї DOM.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { duration, cssCurve } from "./motion.js";

export const TOAST_MS = 4000;

/** Тост: текст, необовʼязкова дія, кнопка «закрити» (лише іконка — `closeLabel` обовʼязковий). */
export function toastHTML({ text = "", action = null, closeLabel = "", attrs = "" } = {}) {
  if (!closeLabel) throw new Error("toast needs a closeLabel (aria-label of the close button)");
  return `<div class="ds-toast"${attrs ? ` ${attrs}` : ""}><span class="ds-toast__text">${esc(text)}</span>`
    + (action ? buttonHTML({ label: action, kind: "ghost", size: "sm", attrs: 'data-ds-toast="action"' }) : "")
    + buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-ds-toast="close"' })
    + "</div>";
}

/** Постійна жива область для тостів (знизу по центру вікна). */
export function toastHostHTML({ attrs = "" } = {}) {
  return `<div class="ds-toasts" role="status" aria-live="polite"${attrs ? ` ${attrs}` : ""}></div>`;
}

/**
 * Годинник тоста: `{ left, since, paused }` — скільки мс лишилось, від якого моменту рахувати, чи на паузі.
 * Події: `show` (`ms`, `now`), `pause` (`now`), `resume` (`now`). Повторна пауза чи відновлення нічого не міняють.
 */
export function toastClock(state, ev) {
  switch (ev.type) {
    case "show": return { left: ev.ms ?? TOAST_MS, since: ev.now, paused: false };
    case "pause": return state.paused ? state : { left: Math.max(0, state.left - (ev.now - state.since)), since: ev.now, paused: true };
    case "resume": return state.paused ? { left: state.left, since: ev.now, paused: false } : state;
    default: throw new RangeError(`toast clock event: ${ev.type}`);
  }
}

/**
 * Показати тост у ведучому `host` (з `toastHostHTML`). `onAction` — на кнопку дії (після неї тост зникає). `env` —
 * годинник і таймери (`now`, `setTimeout`, `clearTimeout`) і `scale` руху. Повертає `{ el, dismiss }`.
 */
export function showToast(host, { text = "", action = null, closeLabel = "", onAction = () => {}, ms = TOAST_MS } = {}, env = {}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const now = env.now ?? (() => win.performance.now());
  const later = env.setTimeout ?? win.setTimeout.bind(win);
  const cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  host.querySelector(".ds-toast")?.remove();
  host.insertAdjacentHTML("beforeend", toastHTML({ text, action, closeLabel }));
  const el = host.lastElementChild;
  let clock = toastClock(null, { type: "show", ms, now: now() });
  let timer = 0, gone = false, hovered = false, focused = false;
  const dismiss = () => {
    if (gone) return;
    gone = true;
    cancel(timer);
    const fade = el.isConnected && typeof el.animate === "function"
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(2, env.scale ?? 1), easing: cssCurve("in") }) : null;
    if (fade) fade.finished.then(() => el.remove(), () => el.remove());
    else el.remove();
  };
  const sync = () => {
    if (gone) return;
    const next = toastClock(clock, { type: hovered || focused ? "pause" : "resume", now: now() });
    if (next === clock) return;   // повтор паузи чи відновлення — таймер не чіпаємо
    clock = next;
    cancel(timer);
    if (!clock.paused) timer = later(dismiss, clock.left);
  };
  el.addEventListener("pointerenter", () => { hovered = true; sync(); });
  el.addEventListener("pointerleave", () => { hovered = false; sync(); });
  el.addEventListener("focusin", () => { focused = true; sync(); });
  el.addEventListener("focusout", (e) => { focused = el.contains(e.relatedTarget); sync(); });
  el.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-ds-toast]");
    if (!b) return;
    if (b.dataset.dsToast === "action") onAction();
    dismiss();
  });
  timer = later(dismiss, clock.left);
  return { el, dismiss };
}
