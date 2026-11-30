/**
 * Бейдж, клавіша, чип — дрібні частини дизайн-системи Visual v2 (спека компонентів, 3.1). Чисті будівники HTML:
 * жодного власного тексту (усе передає викликач через `t()`), текст екранується, `attrs` доходить до кореня.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";

export const TONES = Object.freeze(["neutral", "accent", "ok", "warn", "danger"]);

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** Бейдж: 20 px (18 — `size: "sm"`, вкладений у рядок). Тон — лише з `TONES`. */
export function badgeHTML({ text = "", tone = "neutral", size = "ctl", attrs = "" } = {}) {
  if (!TONES.includes(tone)) throw new RangeError(`badge tone: ${tone}`);
  if (size !== "ctl" && size !== "sm") throw new RangeError(`badge size: ${size}`);
  const cls = `ds-badge${tone === "neutral" ? "" : ` ds-badge--${tone}`}${size === "sm" ? " ds-badge--sm" : ""}`;
  return `<span class="${cls}"${extra(attrs)}>${esc(text)}</span>`;
}

/** Клавіша або сполучення одним рядком: `kbdHTML("⌘K")`. */
export function kbdHTML(keys) {
  return `<kbd class="ds-kbd">${esc(keys)}</kbd>`;
}

/** Чип — пігулка-кнопка 28 px (сторінки в острівці, фільтри). */
export function chipHTML({ label = "", icon = null, attrs = "" } = {}) {
  return `<button type="button" class="ds-chip"${extra(attrs)}>${icon ? ico(icon, 14) : ""}`
    + `<span class="ds-chip__label">${esc(label)}</span></button>`;
}
