/**
 * Тултіп дизайн-системи Visual v2 (спека компонентів, 3.1 і 4). Джерело тексту — атрибути: `data-tip` (+ `data-tip-kbd`
 * для клавіші) або `data-tip-overflow` — показати власний текст елемента, лише коли його обрізано трикрапкою. Перший
 * показ — через `TIP_DELAY`; поки тултіп видно і ще `TIP_WARM` мс після — наступний одразу («тепла» група). Ховається на
 * `pointerdown`, Esc, прокрутці. ⛔ Жодного `title` на тих самих елементах: дві підказки одночасно.
 * Тултіп — видимий дубль доступної назви (`aria-label` кнопки лише з іконкою), тож `aria-describedby` не ставиться.
 * Плашка — `popover="manual"`: верхній шар, тож її видно й над модальним діалогом.
 */
import { esc } from "./esc.js";
import { kbdHTML } from "./ds-tag.js";
import { placeEl } from "./ds-place.js";

export const TIP_DELAY = 500;
export const TIP_WARM = 300;
export const TIP_SELECTOR = "[data-tip],[data-tip-overflow]";

/** Плашка тултіпа (контролер наповнює нею свій єдиний елемент; вітрина показує її статично). */
export function tipHTML({ text = "", kbd = null, attrs = "" } = {}) {
  return `<div class="ds-tip" role="tooltip"${attrs ? ` ${attrs}` : ""}><span class="ds-tip__text">${esc(text)}</span>${kbd ? kbdHTML(kbd) : ""}</div>`;
}

/** Вміст ширший за видиму частину (`text-overflow: ellipsis` спрацював). */
export function isTruncated(el) {
  return !!el && el.scrollWidth > el.clientWidth;
}

/** Текст тултіпа для елемента або `""`, коли показувати нічого. */
export function tipText(el) {
  if (!el) return "";
  const v = el.getAttribute("data-tip");
  if (v) return v;
  return el.hasAttribute("data-tip-overflow") && isTruncated(el) ? (el.textContent || "").trim() : "";
}

/** Сторона плашки: `data-tip-side` (`above` / `below`) самого елемента або найближчого предка — острівець ставить `above` на
 *  корені, тож усі його підказки стоять над ним. Немає або невідома — `undefined`: `place` ставить під якорем і сам переносить. */
export function tipSide(el) {
  const v = el?.closest?.("[data-tip-side]")?.getAttribute("data-tip-side");
  return v === "above" || v === "below" ? v : undefined;
}

/** Затримка показу в мс: 0, коли тултіп уже видно або група ще «тепла» (`now < warmUntil`), інакше — `delay`. */
export function tipDelay({ now, visible = false, warmUntil = -Infinity, delay = TIP_DELAY }) {
  return visible || now < warmUntil ? 0 : delay;
}

/**
 * Змонтувати тултіпи на `root` (документ або елемент): одна плашка в `body`, слухачі — на `root`. `env` — годинник
 * і таймери (`now`, `setTimeout`, `clearTimeout`); без них — вікна документа. `env.skip` — селектор піддерева, яке цей монтаж не веде. Повертає `{ el, hide, destroy }`.
 */
export function mountTooltips(root, env = {}) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const win = doc.defaultView;
  const now = env.now ?? (() => win.performance.now());
  const later = env.setTimeout ?? win.setTimeout.bind(win);
  const cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  const box = doc.createElement("div");
  box.innerHTML = tipHTML();
  const tip = box.firstElementChild;
  tip.setAttribute("popover", "manual");
  doc.body.append(tip);
  let cur = null, timer = 0, warmUntil = -Infinity, mo = null;
  const visible = () => tip.matches(":popover-open");
  const paint = (el, text) => {
    box.innerHTML = tipHTML({ text, kbd: el.getAttribute("data-tip-kbd") });
    tip.replaceChildren(...box.firstElementChild.childNodes);
    if (!visible()) tip.showPopover();
    placeEl(tip, el, { align: "center", side: tipSide(el) });
  };
  /* Видима підказка іде за своїм елементом: змінився `data-tip` чи `data-tip-kbd` — текст переписується й плашка ставиться знову (без нової затримки й
     блимання); елемент зник із документа чи втратив текст — підказка ховається. Спостерігач один на монтування, живе лише поки плашку видно. */
  const onMut = (records) => {
    if (!cur || !visible()) return;
    /* Без `tipText`: він міг би міряти розкладку на кожну пачку змін. Зник із документа чи втратив `data-tip` (а підказки-за-обрізанням тут нема) — ховаємо. */
    if (!cur.isConnected || (!cur.getAttribute("data-tip") && !cur.hasAttribute("data-tip-overflow"))) { hide(); return; }
    if (records.some((r) => r.type === "attributes" && r.target === cur)) paint(cur, tipText(cur));
  };
  const follow = (el) => {
    if (!win.MutationObserver) return;
    mo ??= new win.MutationObserver(onMut);
    mo.disconnect();
    mo.observe(el, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });
    mo.observe(doc.body, { childList: true, subtree: true });
  };
  const show = (el) => {
    const text = tipText(el);
    if (!text || !el.isConnected) return;
    paint(el, text);
    follow(el);
  };
  const hide = () => {
    cancel(timer);
    cur = null;
    mo?.disconnect();
    if (!visible()) return;
    tip.hidePopover();
    warmUntil = now() + TIP_WARM;
  };
  /* `deferred` — фокус: його вертає й браузер, коли закриває меню-поповер, а показати поповер посеред показу чи ховання іншого не можна (виняток у консолі). */
  const arm = (el, deferred = false) => {
    cancel(timer);
    cur = el;
    const d = tipDelay({ now: now(), visible: visible(), warmUntil });
    if (d === 0 && !deferred) show(el);
    else timer = later(() => show(el), d);
  };
  const near = (t) => {
    const el = t?.closest?.(TIP_SELECTOR);
    return el && (root === doc || root.contains(el)) && !(env.skip && el.closest(env.skip)) ? el : null;   // `skip` — частина піддерева, яку веде ІНША плашка (композер, що переїздить між панеллю й острівцем): дві плашки разом не показуються
  };
  const onOver = (e) => {
    const el = near(e.target);
    if (!el) { if (cur) hide(); return; }
    if (el !== cur) arm(el);
  };
  const onOut = (e) => { if (cur && !cur.contains(e.relatedTarget)) hide(); };
  const onFocus = (e) => {
    const el = near(e.target);
    if (el && e.target.matches?.(":focus-visible")) arm(el, true);
  };
  const onKey = (e) => { if (e.key === "Escape") hide(); };
  root.addEventListener("pointerover", onOver, true);
  root.addEventListener("pointerout", onOut, true);
  root.addEventListener("focusin", onFocus, true);
  root.addEventListener("focusout", hide, true);
  doc.addEventListener("pointerdown", hide, true);
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("scroll", hide, true);
  return {
    el: tip,
    hide,
    destroy() {
      hide();
      root.removeEventListener("pointerover", onOver, true);
      root.removeEventListener("pointerout", onOut, true);
      root.removeEventListener("focusin", onFocus, true);
      root.removeEventListener("focusout", hide, true);
      doc.removeEventListener("pointerdown", hide, true);
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("scroll", hide, true);
      tip.remove();
    },
  };
}
