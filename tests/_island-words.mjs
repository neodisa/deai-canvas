/* Таблиця 3.2 спеки компонентів — літерал у тесті, а не імпорт з app/: зламана таблиця в коді мусить червоніти. */
export const SPEC_POSE = { idle: "idle", reading: "scan", thinking: "think", working: "work", checking: "search", finishing: "write",
  editing: "fix", waiting: "ask", done: "done", stopped: "error", off: "off" };
export const SPEC_WORDS = {
  en: { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
    editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" },
  uk: { idle: "Агент", reading: "Читає", thinking: "Думає", working: "Працює", checking: "Перевіряє", finishing: "Завершує",
    editing: "Редагує", waiting: "Чекає", done: "Готово", stopped: "Зупинено", off: "Вимкнено" },
};
export const SPEC_NAME = { en: "Agent", uk: "Агент" };
export const SPEC_CHANGED = { en: "Changed pages", uk: "Змінені сторінки" };
export const SPEC_ASK = { en: "Ask the agent", uk: "Запитати агента" };
