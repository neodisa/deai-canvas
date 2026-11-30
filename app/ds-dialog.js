/**
 * Діалог дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): нативний `<dialog>` + `showModal()` — пастку фокуса,
 * Esc і верхній шар дає браузер. Заголовок (`title`) або, без нього, `label` дає доступну назву. Дії — кнопки з
 * `data-ds-value`; `openDialog` повертає Promise зі значенням натиснутої дії (`null` — Esc або хрестик) і повертає
 * фокус ініціатору. Небезпечний діалог — основна дія з `kind: "danger"`, безпечна стоїть першою (на неї фокус).
 * `bodyHTML` — довірена розмітка викликача (суфікс `HTML`: екранування тут свідомо немає).
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

export const DIALOG_WIDTHS = Object.freeze([440, 560]);

export function dialogHTML({ id = "", title = "", label = "", bodyHTML = "", actions = [], width = 440, closeLabel = "", attrs = "" } = {}) {
  if (!id) throw new Error("dialog needs an id");
  if (!title && !label) throw new Error("dialog needs a title or a label (accessible name)");
  if (!DIALOG_WIDTHS.includes(width)) throw new RangeError(`dialog width: ${width}`);
  const name = title ? ` aria-labelledby="${esc(id)}-title"` : ` aria-label="${esc(label)}"`;
  const head = title
    ? `<header class="ds-dialog__head"><h2 class="ds-dialog__title" id="${esc(id)}-title">${esc(title)}</h2>`
      + (closeLabel ? buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-ds-value=""' }) : "")
      + "</header>"
    : "";
  const foot = actions.length
    ? `<footer class="ds-dialog__foot">${actions.map((a) => {
      if (a.value == null || a.value === "") throw new Error(`dialog action ${a.label} needs a value`);
      return buttonHTML({ label: a.label, kind: a.kind ?? "default", attrs: `data-ds-value="${esc(a.value)}"` });
    }).join("")}</footer>`
    : "";
  return `<dialog class="ds-dialog${width === 560 ? " ds-dialog--wide" : ""}" id="${esc(id)}"${name}${attrs ? ` ${attrs}` : ""}>`
    + `${head}<div class="ds-dialog__body">${bodyHTML}</div>${foot}</dialog>`;
}

/** Відкрити модально. Promise: значення дії (`data-ds-value`) або `null` (Esc, хрестик). Фокус — назад ініціатору. */
export function openDialog(el) {
  const doc = el.ownerDocument;
  const opener = doc.activeElement;
  return new Promise((resolve) => {
    const onClick = (e) => {
      const b = e.target.closest?.("[data-ds-value]");
      if (b && el.contains(b)) el.close(b.dataset.dsValue);
    };
    const onClose = () => {
      el.removeEventListener("click", onClick);
      el.removeEventListener("close", onClose);
      if (opener?.isConnected && typeof opener.focus === "function") opener.focus();
      resolve(el.returnValue === "" ? null : el.returnValue);
    };
    el.returnValue = "";
    el.addEventListener("click", onClick);
    el.addEventListener("close", onClose);
    el.showModal();
  });
}
