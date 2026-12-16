/**
 * Блок промпта дизайн-системи (картка «агент у вашому вікні», режим «Зовні»): готовий текст, який дизайнер переносить у свого агента, і кнопка
 * «Скопіювати». Текст — код у полі, що виділяється одним кліком (`user-select: all`): якщо буфер обміну недоступний (не-https, відмовлені права),
 * кнопка виділяє текст, і ⌘C доводить справу, — без `prompt()` і діалогів. Усі тексти — від викликача; `copiedLabel` на мить заміняє назву кнопки
 * («Скопійовано»), живий регіон читає її екрану. Чисті будівник і `copyPrompt`; `attachPrompt` — слухач кліку.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

/** Скільки мс кнопка показує `copiedLabel` (× `--ds-motion` не потрібен: це текст, а не рух). */
export const PROMPT_COPIED_MS = 1600;

/** Блок: `text` — промпт, `copyLabel` / `copiedLabel` — назви кнопки до й після копіювання, `attrs` — на корінь. */
export function promptHTML({ text = "", copyLabel = "", copiedLabel = "", attrs = "" } = {}) {
  if (!text) throw new Error("prompt needs a text");
  if (!copyLabel || !copiedLabel) throw new Error("prompt needs copyLabel and copiedLabel");
  return `<div class="ds-prompt"${attrs ? ` ${attrs}` : ""} data-copy-label="${esc(copyLabel)}" data-copied-label="${esc(copiedLabel)}">`
    + `<code class="ds-prompt__text">${esc(text)}</code>`
    + buttonHTML({ label: copyLabel, icon: "copy", kind: "ghost", size: "xs", attrs: 'data-prompt-copy aria-live="polite"' }) + "</div>";
}

/**
 * Копіювати: `clipboard.writeText(text)`; відмова чи відсутність буфера — `false` (викликач виділяє текст). Нічого не кидає.
 * @returns {Promise<boolean>}
 */
export async function copyPrompt(text, clipboard) {
  try {
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch { return false; }
}

/**
 * Оживити блок: клік по кнопці копіює; вдало — назва кнопки на `PROMPT_COPIED_MS` стає `copiedLabel`; невдало — виділяється текст промпта.
 * `env`: `clipboard` (типово `navigator.clipboard`), `setTimeout` / `clearTimeout`. Повертає `{ destroy }`.
 */
export function attachPrompt(root, env = {}) {
  const win = root.ownerDocument.defaultView;
  const clipboard = env.clipboard ?? win.navigator?.clipboard;
  const later = env.setTimeout ?? win.setTimeout.bind(win), cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  const btn = root.querySelector("[data-prompt-copy]"), label = btn.querySelector(".ds-btn__label"), code = root.querySelector(".ds-prompt__text");
  let timer = 0, alive = true;
  const onClick = async () => {
    const ok = await copyPrompt(code.textContent, clipboard);
    if (!alive) return;                              // блок уже знято: пізня відповідь буфера нічого не чіпає
    if (ok) {
      cancel(timer);
      label.textContent = root.getAttribute("data-copied-label");
      timer = later(() => { label.textContent = root.getAttribute("data-copy-label"); }, PROMPT_COPIED_MS);
    } else {
      const range = root.ownerDocument.createRange();
      range.selectNodeContents(code);
      const sel = win.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };
  btn.addEventListener("click", onClick);
  return { destroy() { alive = false; cancel(timer); btn.removeEventListener("click", onClick); label.textContent = root.getAttribute("data-copy-label"); } };
}
