/**
 * Діалоги після оновлення (Deai 0.42, доводка; спека 2026-12-07, розд. 5–6): «Що нового» і «Підключити агента до простору».
 * Чисті правила — ні DOM, ні fetch, ні `localStorage` (їх тримає `app.js`): що показати, за якою версією, чи пропонувати підключення.
 */

export const SEEN_VER_KEY = "dc-version-seen";
export const SEEN_WN_KEY = "dc-whatsnew-seen";
/** Ключ «пропозицію підключити агента вже бачили» для простору; значення — версія, на якій закрили діалог. */
export const agentsOfferKey = (sid) => `dc-agents-offer:${sid}`;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** `X.Y.Z` → `[x, y, z]`; усе інше — `null`. */
export function parseVer(s) {
  const m = typeof s === "string" ? SEMVER.exec(s) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Порівняння версій: `< 0`, `0`, `> 0`; нерозбірливу версію вважаємо меншою за будь-яку розбірливу. */
export function cmpVer(a, b) {
  const x = parseVer(a), y = parseVer(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Запис «Що нового» для версії або `null` (є і `uk`, і `en`). */
export function entryFor(data, version) {
  const e = data && typeof data === "object" && typeof version === "string" ? data[version] : null;
  return e && typeof e === "object" && e.uk && e.en ? e : null;
}

/**
 * Що показати після завантаження. `lastUpdate` — `last_update` з `GET /api/update` (`{from, to, at}`), `seenVer` / `seenWn` — значення
 * `localStorage` (`SEEN_VER_KEY` / `SEEN_WN_KEY`) або `null`. Показуємо, коли оновлення було (`lastUpdate.to === current`, чи збережена
 * версія ≠ поточної) і запис цієї версії ще не закривали; записи — з версіями в `(from, current]`, новіші вище.
 * Свіжа установка (нема ні запису оновлення, ні збереженої версії) — нічого. `nextSeenVer` — що записати в `SEEN_VER_KEY` (завжди `current`).
 * Повертає `{show, from, entries: [{version, ...запис}], nextSeenVer}`.
 */
export function whatsNewPlan({ data, current, lastUpdate, seenVer, seenWn } = {}) {
  const none = { show: false, from: null, entries: [], nextSeenVer: parseVer(current) ? current : null };
  if (!parseVer(current) || !data || typeof data !== "object") return none;
  const updated = lastUpdate && typeof lastUpdate === "object" && lastUpdate.to === current && parseVer(lastUpdate.from) ? lastUpdate.from : null;
  const viaSeen = typeof seenVer === "string" && seenVer && seenVer !== current ? seenVer : null;
  /* Пропущені версії: збережена версія старша за початок останнього оновлення (кнопка оновила 0.42→0.43, а бачили 0.41) —
     показуємо й записи пропущених. */
  const from = updated && viaSeen && cmpVer(viaSeen, updated) < 0 ? viaSeen : (updated ?? viaSeen);
  if (!from || seenWn === current) return { ...none, from };
  const entries = Object.keys(data)
    .filter((v) => parseVer(v) && cmpVer(v, from) > 0 && cmpVer(v, current) <= 0 && entryFor(data, v))
    .sort((a, b) => cmpVer(b, a))
    .map((v) => ({ version: v, ...data[v] }));
  return { show: entries.length > 0, from, entries, nextSeenVer: current };
}

/** Запис мовою: `lang` → запасна `uk`; не мутує вхід. Групи без пунктів відкидаються. */
export function localizeEntry(entry, lang) {
  const side = entry && (entry[lang] || entry.uk);
  if (!side) return null;
  const groups = (Array.isArray(side.groups) ? side.groups : []).filter((g) => g && Array.isArray(g.items) && g.items.length)
    .map((g) => ({ kind: g.kind, items: g.items.map((i) => ({ t: String(i.t ?? ""), d: String(i.d ?? "") })) }));
  return { version: entry.version ?? null, date: entry.date ?? null, lead: String(side.lead ?? ""), groups };
}

/** Агенти, яких не чіпаємо словом «підключити»: уже підключені (`ok`), спільні (`shared`), старі (`old`). */
const CONNECTED = ["ok", "shared", "old"];
const OFFERABLE = ["missing", "stale"];

/**
 * Чи пропонувати «Підключити агента до простору»: список `agents` з `GET /api/agents-md` непорожній, жоден не в стані `ok`/`shared`/`old`,
 * хоч один — `missing`/`stale`, і для цього простору ще не закривали діалог на цій версії (`stored !== current`).
 * Нікого не знайдено, лише `unreadable`/`elsewhere` чи хтось уже підключений — не показуємо.
 */
export function agentsOfferWanted(agents, { stored, current } = {}) {
  if (!Array.isArray(agents) || !agents.length || !current || stored === current) return false;
  const st = agents.filter((a) => a && typeof a.state === "string").map((a) => a.state);
  return !st.some((s) => CONNECTED.includes(s)) && st.some((s) => OFFERABLE.includes(s));
}

/**
 * Черга діалогів після оновлення: що відкрити зараз. `hasWhatsNew` — є запис «Що нового», що чекає; `hasAgents` — пропозиція підключити
 * агента; `blocked` — відкритий інший діалог чи палітра. Спершу «Що нового» (тоді «Підключити» навіть не обчислюється — чекає), ніколи
 * поверх іншого. Повертає `"whatsnew"`, `"agents"`, `"wait"` (є що показати, але зараз не можна — перевірити пізніше) або `null`.
 */
export function pickOffer({ hasWhatsNew = false, hasAgents = false, blocked = false } = {}) {
  if (!hasWhatsNew && !hasAgents) return null;
  if (blocked) return "wait";
  return hasWhatsNew ? "whatsnew" : "agents";
}
