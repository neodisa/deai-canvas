/**
 * Поле вводу дизайн-системи Visual v2 (спека компонентів, 3.1): 32 px, поверхня `sunken`, кільце фокуса — `--ds-focus`.
 * `label` обовʼязковий (стає `aria-label`): видимого підпису поле не малює. `attrs` — на сам `<input>` (id, data-*).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";

export const FIELD_TYPES = Object.freeze(["text", "search", "number"]);

export function fieldHTML({
  value = "", placeholder = "", icon = null, kbd = null, type = "text", label = "",
  invalid = false, disabled = false, attrs = "",
} = {}) {
  if (!label) throw new Error("field needs a label (aria-label)");
  if (!FIELD_TYPES.includes(type)) throw new RangeError(`field type: ${type}`);
  return `<label class="ds-field${invalid ? " ds-field--invalid" : ""}"${disabled ? ' aria-disabled="true"' : ""}>`
    + (icon ? ico(icon, 16) : "")
    + `<input class="ds-field__input" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}"`
    + ` aria-label="${esc(label)}"${invalid ? ' aria-invalid="true"' : ""}${disabled ? " disabled" : ""}${attrs ? ` ${attrs}` : ""}>`
    + (kbd ? kbdHTML(kbd) : "")
    + "</label>";
}
