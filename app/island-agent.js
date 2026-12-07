// app/island-agent.js
/**
 * Капсула «Агент» застосунку (спека компонентів 8.1, хвиля 4). Чисті функції: стан острівця за таблицею «перемагає перший рядок,
 * що збігся», слова й тексти з i18n, чипи змінених сторінок. Ні DOM, ні мережі, ні глобалів — `t` приходить параметром.
 * Кириличних рядкових літералів тут нема (`tests/i18n-literals.test.mjs`). Віку стану (`.claude-age`) нема: власник 01.12.2026.
 */
import { esc } from "./esc.js";
import { ISLAND_INTRO_MS } from "./ds-island.js";

/** Довжина `appear` марки: `intro` на початку сесії, мс (спека 8.1) — стала острівця ДС. */
export const INTRO_MS = ISLAND_INTRO_MS;

/** Фаза конвеєра сервера (`CLAUDE_PHASES` у serve.py) → стан острівця. */
export const PHASE_STATE = Object.freeze({
  understanding: "reading", design: "thinking", dev: "working", checks: "checking", fixation: "finishing",
});
const SESSION = ["working", "waiting", "blocked", "done"];

/**
 * Стан острівця. `view` — `/api/claude-status` (`{state, phase}`); `flowAwaiting` / `flowWorking` — правки агента чекають
 * відповіді / в роботі (`summaryOfSources`). `setupMissing` (хук не підключено) на стан не впливає: без хука острівець
 * показує те, що відбувається, а не «Вимкнено»; параметр і читання хука в `app.js` — до окремого прибирання.
 * Невідомий стан сесії — як «працює» (так само, як бейдж Dock: `badgeFor`). Порядок рядків — таблиця 8.1.
 */
export function islandStateOf({ view = null, flowAwaiting = false, flowWorking = false, setupMissing = false } = {}) {
  const s = view && view.state ? (SESSION.includes(view.state) ? view.state : "working") : null;
  if (s === "blocked") return "stopped";
  if (s === "waiting") return "waiting";
  if (flowAwaiting) return "waiting";
  if (s === "working") return Object.hasOwn(PHASE_STATE, view.phase) ? PHASE_STATE[view.phase] : "working";
  if (flowWorking) return "editing";
  if (s === "done") return "done";
  return "idle";
}

/** Слово кожного стану поточної мови (усі йдуть у резерв ширини капсули). */
export function islandWords(t) {
  return {
    idle: t("agTitle"), reading: t("islWordReading"), thinking: t("islWordThinking"), working: t("islWordWorking"),
    checking: t("islWordChecking"), finishing: t("islWordFinishing"), editing: t("islWordEditing"), waiting: t("islWordWaiting"),
    done: t("islWordDone"), stopped: t("islWordStopped"), off: t("islWordOff"),
  };
}

/** Чипи «Змінені сторінки»: сторінки з `recent` (Set id) у порядку дерева; дія — та сама, що в рядка панелі. */
export function changedChips(recent, flat) {
  return flat.filter((f) => recent.has(f.page.id)).map((f) => ({
    label: String(f.page.name), icon: "page", attrs: `data-act="page" data-val="${esc(f.page.id)}"`,
  }));
}

/**
 * Знімок змінених сторінок на ВЕСЬ стан `done`: при вході в `done` береться копія `recent`, поки стан `done` — той самий знімок,
 * при виході — `null`. Так чипи не зникають, коли вікно «нещодавніх» спливає, і не повертаються до наступного `done`.
 */
export function doneSnapshot(prevState, state, recent, prevSnapshot = null) {
  if (state !== "done") return null;
  if (prevState === "done" && prevSnapshot) return prevSnapshot;
  return new Set(recent);
}

/** Вікно «нещодавніх» сторінок: те саме, що `RECENT_PAGE_S` сервера (120 с) — на стільки опит `it-stamp` лишається правдою. */
export const RECENT_FRESH_MS = 120_000;

/**
 * Набір змінених сторінок для знімка `done`: лише якщо опит (`at`, мс) свіжий; давній (вкладка в канвасі, домівка, сховане вікно —
 * опит `it-stamp` тоді не йде) дав би «змінені» сторінки десятихвилинної давності. Інакше порожній набір: знімок добере наступний свіжий опит.
 */
export function freshRecent(recent, at, now, windowMs = RECENT_FRESH_MS) {
  return at > 0 && now - at < windowMs ? recent : new Set();
}

/**
 * Модель `agent` для `islandHTML` / `setIslandAgent` (0.42, коментар без режиму): пігулка — приціл на один коментар агенту
 * (`askagent`; натиснута, поки `aim`), лічильник поруч — окрема кнопка панелі «Агент» (`agent`; натиснута, поки `panel`). «+» нема.
 * Лічильник: бурштиновий — чекають відповіді, інакше нейтральний — відкриті; нічого — «0» (кнопка лишається, панель відкривається завжди).
 * Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки. `attrs` — дії делегації `#hud`: їх ставить ДС.
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, aim = false, panel = false, awaiting = 0, open = 0, alert = false, chips = [] }) {
  const words = islandWords(t);
  const name = t("agTitle");
  return {
    state, words, name,
    live: state === "idle" ? name : `${name}: ${words[state]}`,
    key: "island", intro: !!intro, pressed: !!aim, attrs: 'data-act="askagent" data-val="local"',
    count: awaiting > 0 ? { text: awaiting, tone: "warn" } : { text: open > 0 ? open : 0, tone: "neutral" },
    counter: { label: t("agPanel"), pressed: !!panel, attrs: 'data-act="agent"' },
    alert: alert ? t("agNoticed") : null,
    chips: state === "done" ? chips : [], chipsLabel: t("islChanged"),
  };
}
