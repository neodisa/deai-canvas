/**
 * Сегмент дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `role="radiogroup"`, пункти 28 у рамці 32, бігунок
 * переїжджає (`flip` з `motion.js`). Вимкнений пункт показує видиму причину (`why`). Пункт без тексту мусить мати `tip`:
 * він стає `aria-label` і тултіпом. Клавіші — чиста функція `segKey` (APG radiogroup).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { flip } from "./motion.js";

export function segmentHTML({ label = "", items = [], value = null, size = "ctl", attrs = "" } = {}) {
  if (!label) throw new Error("segment needs a label (aria-label)");
  if (size !== "ctl" && size !== "sm") throw new RangeError(`segment size: ${size}`);
  const opts = items.map((it) => {
    if (!it.label && !it.tip) throw new Error(`segment item ${it.value} needs a label or a tip`);
    const on = it.value === value;
    return `<button type="button" role="radio" class="ds-seg__item${it.label ? "" : " ds-seg__item--icon"}"`
      + ` aria-checked="${on}" tabindex="${on ? 0 : -1}" data-value="${esc(it.value)}"${it.disabled ? " disabled" : ""}`
      + (it.label ? "" : ` aria-label="${esc(it.tip)}" data-tip="${esc(it.tip)}"`) + ">"
      + (it.icon ? ico(it.icon, 16) : "")
      + (it.label ? `<span>${esc(it.label)}</span>` : "")
      + (it.why ? `<span class="ds-seg__why">${esc(it.why)}</span>` : "")
      + "</button>";
  }).join("");
  return `<div class="ds-seg${size === "sm" ? " ds-seg--sm" : ""}" role="radiogroup" aria-label="${esc(label)}"`
    + `${attrs ? ` ${attrs}` : ""}><span class="ds-seg__thumb" aria-hidden="true"></span>${opts}</div>`;
}

/** Наступне значення за клавішею (APG radiogroup): → ↓ — наступне, ← ↑ — попереднє, по колу, повз вимкнені; Home / End.
 *  Інша клавіша — `null`. `items` — `[{ value, disabled }]`. */
export function segKey(items, value, key) {
  const live = items.filter((x) => !x.disabled);
  const n = live.length;
  if (!n) return null;
  const i = live.findIndex((x) => x.value === value);
  switch (key) {
    case "ArrowRight": case "ArrowDown": return live[(i + 1) % n].value;
    case "ArrowLeft": case "ArrowUp": return live[i < 0 ? n - 1 : (i - 1 + n) % n].value;
    case "Home": return live[0].value;
    case "End": return live[n - 1].value;
    default: return null;
  }
}

/** Оживити сегмент: клік і клавіші міняють вибір, бігунок переїжджає. `onChange(value)` — лише коли вибір змінився.
 *  Бігунок також іде за розміром пунктів (пізній шрифт, інша мова підписів) — через `ResizeObserver`, де він є. */
export function attachSegment(root, { onChange = () => {} } = {}, env = {}) {
  const thumb = root.querySelector(".ds-seg__thumb");
  const items = () => [...root.querySelectorAll(".ds-seg__item")];
  const current = () => items().find((b) => b.getAttribute("aria-checked") === "true") ?? null;
  const place = () => {
    const b = current();
    thumb.style.left = b ? `${b.offsetLeft}px` : "0px";
    thumb.style.width = b ? `${b.offsetWidth}px` : "0px";
  };
  const select = (value, focus) => {
    const b = items().find((x) => x.dataset.value === value);
    if (!b || b.disabled || b === current()) return;
    flip(thumb, () => {
      for (const x of items()) {
        const on = x === b;
        x.setAttribute("aria-checked", String(on));
        x.tabIndex = on ? 0 : -1;
      }
      place();
    }, env);
    if (focus) b.focus();
    onChange(value);
  };
  const onClick = (e) => {
    const b = e.target.closest?.(".ds-seg__item");
    if (b && root.contains(b)) select(b.dataset.value, false);
  };
  const onKey = (e) => {
    const model = items().map((b) => ({ value: b.dataset.value, disabled: b.disabled }));
    const next = segKey(model, current()?.dataset.value, e.key);
    if (next == null) return;
    e.preventDefault();
    select(next, true);
  };
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  const RO = root.ownerDocument?.defaultView?.ResizeObserver;
  const ro = RO ? new RO(() => place()) : null;
  if (ro) for (const el of [root, ...items()]) ro.observe(el);
  place();
  return {
    select: (value) => select(value, false),
    destroy() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
      ro?.disconnect();
    },
  };
}
