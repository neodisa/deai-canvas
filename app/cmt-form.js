/**
 * Вигляд і мова форми коментатора над макетом: що оболонка віддає коментатору через `host.theme` / `host.labels`.
 *
 * Чистий модуль (жодних DOM-глобалів): його імпортують і Deai (`app.js`), і оболонка превʼю (`ext-shell.js`, їде в
 * публікацію в `SHELL_MODULES`). Один перелік токенів — щоб дві оболонки не розійшлись. Коментатор фільтрує обидва
 * об'єкти сам (білий список ключів, значення без `;{}<>`), тут лише збирання.
 */

/** Токени оболонки, які форма бере в оболонки (мусить збігатись із `THEME_KEYS` коментатора — інакше зайве просто відкинуть). */
export const CMT_THEME_KEYS = [
  "s1", "s2", "s3", "s4", "line", "line2", "hi", "mid", "lo", "dim",
  "sel", "sel-hover", "sel-tint-2", "on-sel", "open", "bad", "local-pin",
];

/** `cs` — `getComputedStyle(document.body)`: токени живуть на `:root` і успадковуються. Порожні пропускаються. */
export function cmtTheme(cs) {
  const o = {};
  for (const k of CMT_THEME_KEYS) {
    const v = String(cs.getPropertyValue("--" + k) || "").trim();
    if (v) o[k] = v;
  }
  return o;
}

/**
 * Підписи форми піна в Deai (0.42, адресат у полі): ті самі, що `cmtLabels`, плюс кнопка за адресатом (`submitLocal` «Надіслати агенту» / `submitProject` «Коментувати»; `submit` — запасний) й плейсхолдери за
 * адресатом, якого обирає перемикач (`local` — агент: «Що змінити?», `project` — коментарі: «Коментар»). Превʼю (`ext-shell.js`)
 * лишає `cmtLabels`: текст кнопки в опублікованих превʼю не міняється.
 */
export function cmtLabelsPins(tr) {
  return { ...cmtLabels(tr), submit: tr("cmtFormSend"), submitLocal: tr("cmtFormSendLocal"), submitProject: tr("cmtFormSendProject"), placeholderLocal: tr("cmtFormPh"), placeholderProject: tr("ptComment"),
    tagNames: { a: tr("fgUTagA"), button: tr("fgUTagButton"), input: tr("fgUTagInput"), img: tr("fgUTagImg"), h1: tr("fgUTagHeading"), h2: tr("fgUTagHeading"), h3: tr("fgUTagHeading") } };
}

/** Підписи форми мовою оболонки: `tr` — її `t()`; шаблони `{tag}`/`{text}`/`{target}`/`{n}` підставляє коментатор. */
export function cmtLabels(tr) {
  return {
    placeholder: tr("cmtFormPh"),
    cancel: tr("cmtFormCancel"),
    submit: tr("cmtFormSubmit"),
    target: tr("cmtFormTarget"),
    quote: tr("cmtFormQuote"),
    area: tr("cmtFormArea"),
    multiTitle: tr("cmtFormMulti"),
    clear: tr("cmtFormClear"),
  };
}
