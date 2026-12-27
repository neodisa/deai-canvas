// app/island-agent.js
/**
 * Капсула «Агент» застосунку (спека компонентів 8.1, хвиля 4). Чисті функції: стан острівця за таблицею «перемагає перший рядок,
 * що збігся», слова й тексти з i18n, чипи змінених сторінок. Ні DOM, ні мережі, ні глобалів — `t` приходить параметром.
 * Кириличних рядкових літералів тут нема (`tests/i18n-literals.test.mjs`). Віку стану (`.claude-age`) нема: власник 01.12.2026.
 */
import { esc } from "./esc.js";
import { ISLAND_INTRO_MS } from "./ds-island.js";
import { canSend } from "./agent-chat-model.js";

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
 * Модель `agent` для `islandHTML` / `setIslandAgent` (рішення 07.12, правило 4): пігулка відкриває й закриває АГЕНТА там, де він відкривався востаннє
 * (`data-act="agent"`; натиснута, поки він відкритий — і в панелі, і композером над острівцем). Підказка називає місце, її ж текст — `aria-description`:
 * «Відкрити агента над острівцем» / «… в панелі» / «Закрити агента». Окремої кнопки-лічильника й прицілу на пігулці більше нема (приціл — C, G, ⌘K).
 * Число живе в одному місці: торець «↑ N» (`send` — картки, які можна віддати: `capOf(islandCardsCap(...))`) або, де торця нема, нейтральне число в самій пігулці
 * (`count`, мітка «чекають: N» іде в назву пігулки; нуль — нічого). Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки.
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, open = false, place = "panel", send = null, count = 0, countKey = "islCountWaiting", alert = false, wait = false, chips = [], finished = false }) {
  const words = islandWords(t);
  const name = t("agTitle");
  const tip = open ? t("islAgentClose") : place === "island" ? t("islAgentOpenAbove") : t("islAgentOpenPanel");
  const n = Math.max(0, Math.trunc(Number(count)) || 0);
  const out = {
    state, words, name,
    live: state === "idle" ? name : `${name}: ${words[state]}`,
    key: "island", intro: !!intro, pressed: !!open, attrs: 'data-act="agent"', tip, description: tip,
    alert: alert ? t("agNoticed") : null,
    wait: !!wait && state === "waiting",   // бурштинова крапка (C8): лише коли слово стану «Чекає»; червона `alert` її витісняє в самій ДС
    chips: state === "done" || (state === "waiting" && finished) ? chips : [], chipsLabel: t("islChanged"),
  };
  if (send) out.send = send;
  else if (n > 0) out.count = { text: n, cap: true, label: t(countKey === "islCountOutside" ? "islCountOutside" : "islCountWaiting", n) };
  return out;
}

/**
 * Кругла «↑» композера (панель чи над острівцем). `pending` — піни, покладені в поле («Додати в чат»): числа на кнопці нема, вони видні чипами.
 * Хід у черзі сам по собі — нічого нового слати. `external` — у задачі працює чужий агент: лише попередження.
 */
export function islandSendModel({ ready = false, pending = 0, external = false, draft = "", t }) {
  const n = Math.max(0, Math.trunc(Number(pending)) || 0);
  const warn = external ? t("agmExternalWarn") : "";
  const off = !canSend({ pending: n, text: draft, ready, queuedTurn: false });
  return { kind: off ? "ghost" : "primary", icon: "up", label: warn ? `${t("agmSend")}. ${warn}` : t("agmSend"), disabled: off };   // «↑» тихе, поки надсилати нічого
}

/**
 * Торець капсули «↑ N»: віддає агенту всі картки з «↑» (те саме N, що «Віддати всі · N»). Нема чого віддавати — торця нема (`null`).
 * Середовище не готове — торець відкриває агента там, де видно причину (`action: "open"`), і нічого не віддає. «Зовні» готовності не питає.
 */
export function islandCardsCap({ n = 0, ready = true, external = false, t }) {
  if (!(n > 0)) return null;
  if (!ready) return { show: true, kind: "default", pressed: null, n, icon: "up", label: t("islSendNotReadyLabel", n), tip: t("islSendNotReadyTip"), action: "open" };
  return { show: true, kind: "primary", pressed: null, n, icon: "up", label: t("agkAll", n), tip: external ? `${t("agkAll", n)}. ${t("agmExternalWarn")}` : t("agkAll", n), action: "send" };
}

/** Модель торця → `agent.send` острівця ДС (`text` — число, а без числа порожній: торець лише з годинником; `attrs` — стала дія делегації `#hud`, що стан читає на кліку); нема торця — `null`. */
export function capOf(m) {
  return m && m.show ? { text: m.n > 0 ? String(m.n) : "", kind: m.kind, pressed: m.pressed, icon: m.icon, label: m.label, tip: m.tip, attrs: 'data-act="agentcap"' } : null;
}
