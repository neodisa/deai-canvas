/**
 * Композер дизайн-системи Visual v2 (дошка B, екран 2; рішення 07.12): ОДИН вигляд у двох місцях — над острівцем і в правій панелі.
 * Зверху чипи пачки з номером і кнопки місця (у панель / в острівець, згорнути); під ними рядок-примітка (за потреби); поле без рамки;
 * унизу смуга: ліворуч — те, що додасть B3 (вибір на макеті), праворуч — режим, модель, «Стоп» і кругла «↑ N». Будівник лише складає
 * готові шматки розмітки (кожен шматок — зі своїх збірників ДС: чип, поле відповіді, кнопка, меню) і нічого не знає про агента:
 * тексти, дії й атрибути дає викликач.
 *
 * Композер будується ОДИН раз на розмову, далі його шматки малюються кожен окремо (`paintComposerParts`): слоти `data-cp` стоять завжди,
 * порожній слот ховається (`:empty`), тож шапки, примітки й лівої частини смуги «нема» без перебудови. Поле (`.ds-composer__field`)
 * НІКОЛИ не перемальовується: його текстове поле — той самий вузол від першого малювання до зміни задачі (виділення, історія скасування,
 * IME, фокус живуть у ньому); значення пишеться лише коли воно справді відрізняється (`syncComposerValue`).
 */
import { esc } from "./esc.js";

const extra = (attrs) => (attrs ? ` ${attrs}` : "");
/** Тони примітки: `warn` — бурштинова крапка («ліміт вичерпано»), `quiet` — тихіший колір («ліміт майже вичерпано»); без тону — звичайний. */
export const NOTE_TONES = Object.freeze(["warn", "quiet"]);
/** Слоти, що перемальовуються окремо (`queue` — над композером, його будує викликач у своїй обгортці). Поля тут НЕМА навмисно: його не малює ніхто, крім першої побудови. */
export const COMPOSER_PARTS = Object.freeze(["queue", "chips", "top", "note", "left", "right"]);

/** Рядок-примітка під шапкою: `tone` — лише з `NOTE_TONES` або порожній; `alert` — помилка, яку читач екрана має проказати. Текст екранується. Порожній текст — порожній рядок (нічого). */
export function composerNoteHTML({ text = "", tone = "", alert = false } = {}) {
  if (tone && !NOTE_TONES.includes(tone)) throw new RangeError(`composer note tone: ${tone}`);
  return text ? `<div class="ds-composer__note"${tone ? ` data-tone="${tone}"` : ""}${alert === true ? ' role="alert"' : ""}>${esc(text)}</div>` : "";
}

/** Група чипів пачки з назвою для читача (без чипів — порожній рядок: порожня названа група лише шумить). */
export function composerChipsHTML(chipsHTML = "", chipsLabel = "") {
  if (!chipsHTML) return "";
  if (!chipsLabel) throw new Error("composer chips need a chipsLabel (the group's accessible name)");
  return `<div class="ds-composer__chips" role="group" aria-label="${esc(chipsLabel)}">${chipsHTML}</div>`;
}

/**
 * `chipsHTML` — чипи пачки (готова розмітка; `chipsLabel` — назва групи для читача, обов'язкова з чипами), `headHTML` — кнопки місця, `noteHTML` — `composerNoteHTML`, `fieldHTML` — поле (обов'язкове),
 * `leftHTML` / `rightHTML` — смуга, `label` — назва всього композера для читача (група), `attrs` — довірені атрибути кореня (сталі викликача).
 */
export function composerShellHTML({ chipsHTML = "", chipsLabel = "", headHTML = "", noteHTML = "", fieldHTML = "", leftHTML = "", rightHTML = "", label = "", attrs = "" } = {}) {
  if (!fieldHTML) throw new Error("composer needs a field");
  const group = composerChipsHTML(chipsHTML, chipsLabel);
  const name = label ? ` role="group" aria-label="${esc(label)}"` : "";
  return `<div class="ds-composer"${name}${extra(attrs)}><div class="ds-composer__head"><div class="ds-composer__lead" data-cp="chips">${group}</div><div class="ds-composer__top" data-cp="top">${headHTML}</div></div>`
    + `<div class="ds-composer__notes" data-cp="note">${noteHTML}</div><div class="ds-composer__field">${fieldHTML}</div>`
    + `<div class="ds-composer__bar"><div class="ds-composer__l" data-cp="left">${leftHTML}</div><div class="ds-composer__r" data-cp="right">${rightHTML}</div></div></div>`;
}

const painted = new WeakMap();   // слот → остання розмітка, яку ми в нього поклали (порівнюємо з нею, а не з `innerHTML`, який браузер нормалізує)
/**
 * Перемальовує лише ті слоти, чия розмітка змінилась; повертає імена переписаних. `parts` — `{ queue, chips, top, note, left, right }` (рядки розмітки;
 * відсутній ключ — слот не чіпаємо). Поле й слоти без змін не торкаються взагалі: фокус і виділення в них переживають кожну перемальовку.
 */
export function paintComposerParts(root, parts, { prime = false } = {}) {
  const done = [];
  for (const name of COMPOSER_PARTS) {
    if (!Object.hasOwn(parts, name)) continue;
    const el = root.querySelector(`[data-cp="${name}"]`);
    const html = String(parts[name] ?? "");
    if (!el || painted.get(el) === html) continue;
    if (prime) { painted.set(el, html); continue; }   // перша побудова вже поклала цю розмітку: лише запамʼятати, не писати вдруге
    el.innerHTML = html;
    painted.set(el, html);
    done.push(name);
  }
  return done;
}

/**
 * Значення поля з стану: пишемо лише коли воно відрізняється й не йде IME (чернетка, набрана людиною, вже в стані, тож під час набору запису нема).
 * → `true`, коли записано. Каретка після запису лишається на місці, лічено З КІНЦЯ тексту (див. нижче).
 */
/** «Відправити» під набір: вимкненість і вигляд разом (тихе ghost, поки нема чого слати). Окремо від шматків: їхній кеш про набір не знає. */
export function syncSendButton(button, can) {
  if (!button) return;
  button.disabled = !can;
  button.classList.toggle("ds-btn--primary", !!can);
  button.classList.toggle("ds-btn--ghost", !can);
}

export function syncComposerValue(root, value, { composing = false } = {}) {
  const ta = root.querySelector(".ds-reply__ta");
  const v = String(value ?? "");
  if (!ta || composing || ta.value === v) return false;
  /* Каретка тримає місце, лічене З КІНЦЯ тексту: відправлене зникає з початку, а дописане за час запиту лишається там, де людина його набирала. */
  const had = typeof ta.selectionStart === "number" && typeof ta.selectionEnd === "number" && typeof ta.setSelectionRange === "function";
  const fromEnd = had ? [ta.value.length - ta.selectionStart, ta.value.length - ta.selectionEnd] : null;
  ta.value = v;
  if (fromEnd) { try { ta.setSelectionRange(Math.max(0, v.length - fromEnd[0]), Math.max(0, v.length - fromEnd[1])); } catch { /* поле без виділення */ } }
  return true;
}

/** Мова змінилась: назви композера (група) і поля міняються НА МІСЦІ, вузол поля той самий (текст, каретка, фокус, історія скасування лишаються). */
export function relabelComposer(root, { label = "", fieldLabel = "", placeholder = "" } = {}) {
  const group = root.querySelector('.ds-composer[role="group"]');
  if (group && label) group.setAttribute("aria-label", label);
  const ta = root.querySelector(".ds-reply__ta");
  if (ta && fieldLabel) ta.setAttribute("aria-label", fieldLabel);
  if (ta && placeholder) ta.setAttribute("placeholder", placeholder);
}
