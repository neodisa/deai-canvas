/**
 * Бейдж, клавіша, чип — дрібні частини дизайн-системи Visual v2 (спека компонентів, 3.1). Чисті будівники HTML:
 * жодного власного тексту (усе передає викликач через `t()`), текст екранується, `attrs` доходить до кореня.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { bubbleHTML } from "./ds-bubble.js";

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

/**
 * Чип-елемент (вміст композера й очікувані піни «Зовні»): 24 px, не кнопка. Із `removeLabel` — з кнопкою «×» (24 px, зона натискання 28, кільце ДС,
 * підказка); без — лише для читання. `pin` — номер піна (бульбашка ДС), `icon` — іконка; довгий текст обрізається трикрапкою, повний — у підказці.
 * `agent: true` — бульбашка силуетом логотипа (пін агента: чип пачки композера); без нього — кругла, як було. `live: true` — зелена крапка «у роботі» на бульбашці (картка «Зовні»; лише з `pin`).
 * Усі тексти — від викликача. `attrs` — на чип, `removeAttrs` — на «×». `removeLabel` мусить називати чип («Прибрати: Header»), а не лише дію: кнопка «×» читається
 * сама, без чипа поруч, тож голе «Прибрати» не каже, що саме прибирають.
 */
export function itemChipHTML({ label = "", icon = null, pin = null, agent = false, live = false, removeLabel = "", attrs = "", removeAttrs = "" } = {}) {
  if (!label) throw new Error("item chip needs a label");
  const lead = pin != null ? bubbleHTML({ n: pin, agent: agent === true, live: live === true }) : icon ? ico(icon, 14) : "";
  const x = removeLabel
    ? `<button type="button" class="ds-chip__x" aria-label="${esc(removeLabel)}" data-tip="${esc(removeLabel)}"${extra(removeAttrs)}>${ico("x", 14)}</button>` : "";
  return `<span class="ds-chip ds-chip--item${removeLabel ? "" : " ds-chip--ro"}"${extra(attrs)}>${lead}<span class="ds-chip__label" data-tip-overflow>${esc(label)}</span>${x}</span>`;
}
