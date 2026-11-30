/**
 * Кнопка дизайн-системи Visual v2 (спека компонентів, 3.1). Висота — `--ds-ctl` (32); `size: "sm"` (28) і `"xs"` (24) —
 * лише для кнопки, вкладеної в інший контрол. Кнопка лише з іконкою мусить мати `label`: він стає `aria-label` і
 * `data-tip` (тултіп). Стан — атрибутами ARIA (`aria-pressed`, `aria-expanded`), не класами.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";

export const BUTTON_KINDS = Object.freeze(["default", "primary", "ghost", "line", "danger"]);
export const BUTTON_SIZES = Object.freeze(["ctl", "sm", "xs"]);

const bool = (name, v) => (v == null ? "" : ` ${name}="${v ? "true" : "false"}"`);

export function buttonHTML({
  label = "", icon = null, kind = "default", size = "ctl", iconOnly = false, kbd = null,
  pressed = null, expanded = null, disabled = false, attrs = "",
} = {}) {
  if (!BUTTON_KINDS.includes(kind)) throw new RangeError(`button kind: ${kind}`);
  if (!BUTTON_SIZES.includes(size)) throw new RangeError(`button size: ${size}`);
  if (iconOnly && !icon) throw new Error("icon-only button needs an icon");
  if (iconOnly && !label) throw new Error("icon-only button needs a label (aria-label and tooltip)");
  const cls = "ds-btn"
    + (kind === "default" ? "" : ` ds-btn--${kind}`)
    + (size === "ctl" ? "" : ` ds-btn--${size}`)
    + (iconOnly ? " ds-btn--icon" : "");
  const a11y = (iconOnly ? ` aria-label="${esc(label)}" data-tip="${esc(label)}"` : "")
    + (iconOnly && kbd ? ` data-tip-kbd="${esc(kbd)}"` : "")
    + bool("aria-pressed", pressed) + bool("aria-expanded", expanded);
  const body = (icon ? ico(icon, size === "xs" ? 14 : 16) : "")
    + (iconOnly ? "" : `<span class="ds-btn__label">${esc(label)}</span>`)
    + (kbd && !iconOnly ? kbdHTML(kbd) : "");
  return `<button type="button" class="${cls}"${a11y}${disabled ? " disabled" : ""}${attrs ? ` ${attrs}` : ""}>${body}</button>`;
}

/** Основна дія + кнопка меню поруч («Опублікувати ▾»). `attrs` — на обгортку; `main.attrs` — на основну кнопку. */
export function splitButtonHTML({ main, menuLabel, expanded = false, attrs = "" } = {}) {
  if (!main || !menuLabel) throw new Error("split button needs main and menuLabel");
  const kind = main.kind ?? "default";
  return `<span class="ds-split"${attrs ? ` ${attrs}` : ""}>${buttonHTML({ ...main, kind })}`
    + buttonHTML({ label: menuLabel, icon: "chevdown", iconOnly: true, kind, expanded, attrs: 'aria-haspopup="menu"' })
    + "</span>";
}
