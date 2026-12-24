// app/island-agent.js
/**
 * Капсула «Агент» застосунку (спека компонентів 8.1, хвиля 4). Чисті функції: стан острівця за таблицею «перемагає перший рядок,
 * що збігся», слова й тексти з i18n, чипи змінених сторінок. Ні DOM, ні мережі, ні глобалів — `t` приходить параметром.
 * Кириличних рядкових літералів тут нема (`tests/i18n-literals.test.mjs`). Віку стану (`.claude-age`) нема: власник 01.12.2026.
 */
import { esc } from "./esc.js";
import { ISLAND_INTRO_MS } from "./ds-island.js";
import { canSend, queueWhy } from "./agent-chat-model.js";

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
 * Число живе в одному місці: торець «↑ N» (`send`, лише «Тут» — його дає `capOf(islandSendModel(...))`) або, де торця нема, нейтральне число в самій пігулці
 * (`count`, мітка «чекають: N» іде в назву пігулки; нуль — нічого). Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки.
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, open = false, place = "panel", send = null, count = 0, countKey = "islCountWaiting", alert = false, wait = false, chips = [] }) {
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
    chips: state === "done" ? chips : [], chipsLabel: t("islChanged"),
  };
  if (send) out.send = send;
  else if (n > 0) out.count = { text: n, cap: true, label: t(countKey === "islCountOutside" ? "islCountOutside" : "islCountWaiting", n) };
  return out;
}

/**
 * Що кажуть і що роблять кнопки відправки — одна чиста функція на всі стани (рішення 07.12, правила 1 і 5; C5–C7). Три вигляди одного
 * й того ж: торець капсули (`where: "cap"`, композер закритий), кругла «↑ N» у відкритому композері (`"round"`) і рядок черги над ним.
 *
 * Вхід: `inside` — спосіб «Тут» і перше читання вдалось; `ready` — середовище готове; `running` — хід іде; `pending` — піни пачки, ще не в ході;
 * `queued` — хід у черзі (`{ pins: [...], reason, waitingFor }` з довідника пачки) або `null`; `external` — у цій задачі працює чужий агент
 * (лише попередження); `draft` — текст композера (рахується ЛИШЕ в `round`: торець ніколи не шле текст, якого дизайнер не бачить, C7); `t` — словник.
 *
 * Вихід: `{ show, kind, pressed, n, icon, label, tip, action, disabled }`. `action` — `send` (лише пачка для торця), `queue-cancel`
 * (порожній торець у черзі: другий клік скасовує), `open` (агент не готовий: відкрити його, де видно причину) або `null`. Торець: пачки нема й
 * черги нема — `show: false`; є пачка — заповнений «↑ N»; хід іде — той самий торець, підказка «піде після поточної»; у черзі й нових пінів нема —
 * порожній із годинником (`pressed: true`); у черзі й є нові — заповнений, лічить ТІЛЬКИ нові (C6). Чужий агент — лише дописок у підказці.
 */
export function islandSendModel({ where = "cap", inside = true, ready = false, running = false, pending = 0, queued = null, external = false, draft = "", t }) {
  const n = Math.max(0, Math.trunc(Number(pending)) || 0);
  const q = queued && typeof queued === "object" ? queued : null;
  const warn = external ? t("agmExternalWarn") : "";
  if (where === "round") {
    const label = n > 0 ? `${t("agmSend")}: ${n}` : warn ? `${t("agmSend")}. ${warn}` : t("agmSend");
    const off = !canSend({ pending: n, text: draft, ready, queuedTurn: false });
    return { show: true, kind: off ? "ghost" : "primary", pressed: null, n, icon: "up", label, tip: n > 0 ? warn || label : label, action: "send",   // «↑» тихе, поки надсилати нічого
      disabled: off };   // хід у черзі сам по собі — нічого нового слати: кнопка вимкнена (зняти чергу — хрестик у рядку черги чи торець капсули)
  }
  const hide = { show: false, kind: "primary", pressed: null, n: 0, icon: "up", label: "", tip: "", action: null, disabled: true };
  if (!inside || (n === 0 && !q)) return hide;
  const note = (tip) => (warn ? `${tip}. ${warn}` : tip);
  if (!ready) return { show: true, kind: "default", pressed: null, n, icon: "up", label: n > 0 ? t("islSendNotReadyLabel", n) : t("islSendNotReadyLabel0"), tip: t("islSendNotReadyTip"), action: "open", disabled: false };
  if (q && n === 0) {
    const m = Array.isArray(q.pins) ? q.pins.length : 0;
    const why = queueWhy({ ...q, state: "queued" }, t);
    const tip = m > 0 ? t("islSendQueuedTip", m) : t("islSendQueuedTip0");        // хід лише з текстом (без пінів): числа немає ніде — «0» не показуємо
    return { show: true, kind: "default", pressed: true, n: m, icon: "clock", label: m > 0 ? t("islSendQueuedLabel", m) : t("islSendQueuedLabel0"),
      tip: why ? `${tip}. ${why}` : tip, action: "queue-cancel", disabled: false };
  }
  if (q && !q.command) return { show: true, kind: "primary", pressed: null, n, icon: "up", label: t("islSendMergeLabel", n), tip: note(t("islSendMergeTip", n)), action: "send", disabled: false };
  if (running || q) return { show: true, kind: "primary", pressed: false, n, icon: "up", label: t("islSendNextLabel", n), tip: note(t("islSendNextTip", n)), action: "send", disabled: false };
  return { show: true, kind: "primary", pressed: null, n, icon: "up", label: `${t("agmSend")}: ${n}`, tip: note(t("islSendTip", n)), action: "send", disabled: false };
}

/** Модель торця → `agent.send` острівця ДС (`text` — число, а без числа порожній: торець лише з годинником; `attrs` — стала дія делегації `#hud`, що стан читає на кліку); нема торця — `null`. */
export function capOf(m) {
  return m && m.show ? { text: m.n > 0 ? String(m.n) : "", kind: m.kind, pressed: m.pressed, icon: m.icon, label: m.label, tip: m.tip, attrs: 'data-act="agentcap"' } : null;
}
