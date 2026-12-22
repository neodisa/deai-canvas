// Меню «/» у полі композера агента (B3a, T6): чиста модель (розмітку списку дає `slashMenuHTML` в `agent-views.js`). Команди приходять подією `commands` (`chat.commands`: `{name, description}`) уже відфільтрованими сервером
// за переліком `COMMANDS_ALLOWED`; тут їх лише показуємо. Вибір ставить у поле `/назва ` і НІЧОГО не відправляє. Дії клавіш і миші веде `app.js`.
/** Ключ підказки з сервера (`COMMAND_HINTS` у `agent_events.py`) → ключ словника. Назв команд тут нема: охоронець стадії A не дозволяє їх у веб-коді; невідомий ключ — без опису. */
export const HINT_KEYS = Object.freeze({ shrink: "agSlashDShrink", usage: "agSlashDUsage" });

/** Команди з текстом опису: власний опис події, інакше — переклад підказки за її ключем, інакше — порожньо (лише назва). */
export function slashDescribed(commands, t) {
  return (Array.isArray(commands) ? commands : []).map((c) => (c && typeof c === "object"
    ? { ...c, description: typeof c.description === "string" && c.description ? c.description : Object.hasOwn(HINT_KEYS, c.hint) ? t(HINT_KEYS[c.hint]) : "" }
    : c));
}

/** Скільки пунктів меню показує одразу (довший перелік прокручується): захист розмітки, не продуктове число. */
export const SLASH_MAX = 12;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;

/**
 * Що пропонувати для тексту поля `text` і позиції курсору `caret`. Меню є, лише коли текст ПОЧИНАЄТЬСЯ з «/», у першому слові немає пропуску, а курсор стоїть у ньому.
 * Збіг — за початком назви без урахування регістру; повторні назви й назви не з простих символів відкидаються. Порожнє слово («/») — усі команди. → `[{name, description}]`.
 */
export function slashMatches({ text = "", caret = null, commands = [] } = {}) {
  const s = String(text ?? "");
  if (s[0] !== "/") return [];
  const word = /^\/(\S*)/.exec(s)[1];
  const end = 1 + word.length;
  if (caret != null && (!Number.isInteger(caret) || caret < 1 || caret > end)) return [];
  if (s.length > end) return [];                         // після слова вже є пропуск і текст: команду вибрано, меню не потрібне
  const seen = new Set(), q = word.toLowerCase();
  const out = [];
  for (const c of Array.isArray(commands) ? commands : []) {
    if (!c || typeof c.name !== "string" || !NAME_RE.test(c.name) || seen.has(c.name) || !c.name.toLowerCase().startsWith(q)) continue;
    seen.add(c.name);
    out.push({ name: c.name, description: typeof c.description === "string" ? c.description.replace(/\s+/g, " ").trim() : "" });
    if (out.length >= SLASH_MAX) break;
  }
  return out;
}

/** Чи поле — команда: ПОЧИНАЄТЬСЯ з `/назва` (назва з переліку сервера), далі кінець або пропуск. Крайні пропуски не рахуються, як і на сервері. */
export function isCommandText(text, commands) {
  const m = /^\/(\S+)/.exec(String(text ?? "").trim());
  return !!m && (Array.isArray(commands) ? commands : []).some((c) => c && c.name === m[1]);
}

/** Наступний активний пункт: стрілки ходять по колу; `n` — скільки пунктів. */
export const slashStep = (index, delta, n) => (n > 0 ? (((Number.isInteger(index) ? index : 0) + delta) % n + n) % n : 0);

/** Що лягає в поле після вибору: `/назва ` — з пропуском, щоб далі можна було писати аргумент, і без відправки. */
export const slashInsert = (name) => `/${name} `;
