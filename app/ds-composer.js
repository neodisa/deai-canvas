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
/** Слоти, що перемальовуються окремо. Поля тут НЕМА навмисно: його не малює ніхто, крім першої побудови. */
export const COMPOSER_PARTS = Object.freeze(["chips", "top", "note", "left", "right"]);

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
 * Перемальовує лише ті слоти, чия розмітка змінилась; повертає імена переписаних. `parts` — `{ chips, top, note, left, right }` (рядки розмітки;
 * відсутній ключ — слот не чіпаємо). Поле й слоти без змін не торкаються взагалі: фокус і виділення в них переживають кожну перемальовку.
 */
export function paintComposerParts(root, parts) {
  const done = [];
  for (const name of COMPOSER_PARTS) {
    if (!Object.hasOwn(parts, name)) continue;
    const el = root.querySelector(`[data-cp="${name}"]`);
    const html = String(parts[name] ?? "");
    if (!el || painted.get(el) === html) continue;
    el.innerHTML = html;
    painted.set(el, html);
    done.push(name);
  }
  return done;
}

/**
 * Значення поля з стану: пишемо лише коли воно відрізняється й не йде IME (чернетка, набрана людиною, вже в стані, тож під час набору запису нема).
 * → `true`, коли записано. Каретку після запису ставимо в кінець: відрізнятися значення може лише від зовнішньої зміни (відправлене зникло, текст знятого ходу повернувся).
 */
export function syncComposerValue(root, value, { composing = false } = {}) {
  const ta = root.querySelector(".ds-reply__ta");
  const v = String(value ?? "");
  if (!ta || composing || ta.value === v) return false;
  ta.value = v;
  return true;
}
