/**
 * Поле відповіді дизайн-системи Visual v2 (спека пінів, 3.3): коробка `bg-sunken` заввишки з контрол (32: рядок 13/18 і
 * поля по 7), на фокусі — три рядки, далі росте з текстом до восьми й прокручується; «Скасувати» (`ghost`) і «Надіслати»
 * (`primary`) — 28 px у підвалі поля, який розгортається з відкриттям. Жодного власного тексту: підписи поля й кнопок,
 * клавішу й слово підказки дає викликач.
 *
 * Рух (5.4, картка `reply-open`): відкриття й закриття — `min-height` поля й рядок підвалу за крок 2 `ease-out` ×
 * `--ds-move` (названий виняток М5: одне поле, висота штовхає лише вміст картки); «менше руху» — стрибок. Ріст із
 * текстом — одразу.
 */
import { esc } from "./esc.js";
import { kbdHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";

/**
 * `id` — адреса (коментар, правка): її отримують обробники; `value` — чернетка (поле з нею відкрите й після
 * перемальовки); `open` — відкрите й порожнє; `keys` і `hint` — підказка відправлення («⌘↵ to send»). Хто монтує готову чернетку —
 * викликає `growReply(textarea)` поля після вставки в DOM.
 */
export function replyFieldHTML({ id, value = "", placeholder = "", sendLabel = "", cancelLabel = "", keys = "", hint = "", open = false, attrs = "" } = {}) {
  if (!id) throw new Error("reply field needs an id");
  for (const [k, v] of Object.entries({ placeholder, sendLabel, cancelLabel })) if (!v) throw new Error(`reply field ${id} needs a ${k}`);
  const v = String(value ?? "");
  const draft = v.trim() !== "";
  const shown = open || draft;
  const hintHTML = keys || hint ? `<span class="ds-reply__hint">${keys ? kbdHTML(keys) : ""}${hint ? `<span>${esc(hint)}</span>` : ""}</span>` : "";
  return `<div class="ds-reply" data-reply-for="${esc(id)}"${shown ? " data-open" : ""}${attrs ? ` ${attrs}` : ""}>`
    + `<textarea class="ds-reply__ta" rows="1" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">${/^[\r\n]/.test(v) ? "\n" : ""}${esc(v)}</textarea>`
    + `<div class="ds-reply__foot"${shown ? "" : " inert"}><div class="ds-reply__clip"><div class="ds-reply__bar">${hintHTML}`
    + buttonHTML({ label: cancelLabel, kind: "ghost", size: "sm", attrs: 'data-reply-act="cancel"' })
    + buttonHTML({ label: sendLabel, kind: "primary", size: "sm", disabled: !draft, attrs: 'data-reply-act="send"' })
    + "</div></div></div></div>";
}

/**
 * Що робить клавіша в полі: `"send"`, `"esc"` або `null` (звичайний набір). ⌘↵ і Ctrl+↵ надсилають завжди; з
 * `enterSends` — і Enter без Shift та Alt (панель агента); поки IME складає символ — нічого.
 */
export function replyKey(e, { enterSends = false } = {}) {
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.key === "Escape") return "esc";
  if (e.key !== "Enter") return null;
  if (e.metaKey || e.ctrlKey) return "send";
  return enterSends && !e.shiftKey && !e.altKey ? "send" : null;
}

const parts = (field) => ({ ta: field.querySelector(".ds-reply__ta"), foot: field.querySelector(".ds-reply__foot"),
  send: field.querySelector('[data-reply-act="send"]') });

/** Висота під текст: від відкритої (три рядки) до восьми рядків, далі — прокрутка (`data-scroll`). */
export function growReply(ta) {
  ta.style.height = "auto";
  const max = parseFloat(ta.ownerDocument.defaultView.getComputedStyle(ta).maxHeight);
  const cap = Number.isFinite(max) ? max : Infinity;
  ta.style.height = `${Math.min(ta.scrollHeight, cap)}px`;
  ta.toggleAttribute("data-scroll", ta.scrollHeight > cap);
}

function openReply(field) {
  field.setAttribute("data-open", "");
  parts(field).foot.inert = false;
}

/** Закрити, якщо порожнє: чернетка тримає поле відкритим. */
function closeReply(field) {
  const { ta, foot } = parts(field);
  if (ta.value.trim()) return;
  field.removeAttribute("data-open");
  foot.inert = true;
  ta.style.height = "";
  ta.removeAttribute("data-scroll");
}

/** Очистити й закрити — після прийнятої відповіді, «Скасувати», Esc у порожньому полі; фокус іде з поля. */
export function clearReply(field) {
  const { ta, send } = parts(field);
  ta.value = "";
  send.disabled = true;
  closeReply(field);
  const active = field.ownerDocument.activeElement;
  if (field.contains(active)) active.blur();
}

/**
 * Оживити поля в `root` делегацією. Фокус — поле відкривається; набір — росте, `onDraft(id, text)`; ⌘↵ / Ctrl+↵ (з
 * `enterSends` — і Enter) — `onSend(id, text, field)` з обрізаним непорожнім текстом (поле очищає викликач —
 * `clearReply`, коли відповідь прийнято); «Скасувати» — очищає, закриває, `onCancel(id, field)`; Esc у порожньому полі —
 * те саме, з текстом — лише знімає фокус (чернетка лишається). Esc поле забирає собі: подія не йде ВИЩЕ за root (слухачі між textarea і root уже відпрацювали). Фокус пішов із
 * порожнього поля — закривається. Повертає `{ destroy() }`.
 */
export function attachReplyField(root, { onSend = () => {}, onCancel = () => {}, onDraft = () => {}, enterSends = false } = {}) {
  const fieldOf = (t) => t?.closest?.(".ds-reply");
  const taOf = (t) => t?.closest?.(".ds-reply__ta");
  const send = (field) => {
    const text = parts(field).ta.value.trim();
    if (text) onSend(field.dataset.replyFor, text, field);
  };
  const cancel = (field) => {
    clearReply(field);
    onCancel(field.dataset.replyFor, field);
  };
  const click = (e) => {
    const field = fieldOf(e.target);
    if (!field) return;
    const act = e.target.closest("[data-reply-act]")?.dataset.replyAct;
    if (act === "send") send(field);
    else if (act === "cancel") cancel(field);
    else if (!e.target.closest("textarea, button")) parts(field).ta.focus();
  };
  const key = (e) => {
    const ta = taOf(e.target);
    const what = ta && replyKey(e, { enterSends });
    if (!what) return;
    e.preventDefault();
    if (what === "send") { send(fieldOf(ta)); return; }
    e.stopPropagation();
    if (ta.value.trim()) ta.blur();
    else cancel(fieldOf(ta));
  };
  const input = (e) => {
    const ta = taOf(e.target);
    if (!ta) return;
    const field = fieldOf(ta);
    parts(field).send.disabled = !ta.value.trim();
    growReply(ta);
    onDraft(field.dataset.replyFor, ta.value);
  };
  const focusin = (e) => {
    const ta = taOf(e.target);
    if (!ta) return;
    openReply(fieldOf(ta));
    growReply(ta);
  };
  const focusout = (e) => {
    const field = fieldOf(e.target);
    if (field && !field.contains(e.relatedTarget)) closeReply(field);
  };
  const mousedown = (e) => { if (e.target.closest?.(".ds-reply__foot button")) e.preventDefault(); };
  const on = [["mousedown", mousedown], ["click", click], ["keydown", key], ["input", input], ["focusin", focusin], ["focusout", focusout]];
  for (const [type, fn] of on) root.addEventListener(type, fn);
  return { destroy() { for (const [type, fn] of on) root.removeEventListener(type, fn); } };
}
