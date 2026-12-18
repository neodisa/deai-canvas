/**
 * Запит на приціл, що прийшов раніше за шар коментатора (M-1) — чисті правила без DOM і годинників (час — параметром).
 * C, G, пігулка «Агент» і «+» кличуть `toggleAim`; поки шар поточного виду не піднявся (інший вид, інша задача, перезавантаження
 * рамки, «Огляд»/«Флоу» чекають `comment-config` і сховище), натискання раніше мовчки губилось. Тепер оболонка його ПАМʼЯТАЄ:
 * кнопка одразу показує приціл натиснутим, а в `ready` шару ТОГО Ж виду, ТІЄЇ Ж задачі й ТОГО Ж простору приціл вмикається.
 *
 * Запит — `{ aud, want, key, at, taken }`: `aud` — явний адресат натискання (для повторного `toggleAim`), `want` — адресат, який
 * з нього вийшов (порівнюється «той самий рід чи інший»), `key` — вид+задача+простір, `at` — коли створено чи взято, `taken` — шар його
 * вже взяв (лишається «залишком» на ОДНЕ перезавантаження рамки, поки коментар не поставлено).
 */

/** Скільки живе запит (і залишок після взяття), мс. Виміряно на утриманому маршруті `comment-config`: шар «Огляду» чекає ДВІЧІ поспіль (локальний і командний конфіг) —
 *  затримка 2 с на запит дала приціл за 4 с, 5 с — за 10 с, 8 с — шар за 16 с. Строк 12 с покриває повільний командний канал по 5 с на запит; далі кнопка повертається. */
export const AIM_WAIT_MS = 12000;

/** Ключ «де» запит: вид, задача й простір разом. Роздільник не збігається зі значеннями (`encodeURIComponent`). */
export function requestKey({ surface, task, space } = {}) {
  return [surface, task, space].map((v) => encodeURIComponent(v ?? "")).join("|");
}

/** Натискання: той самий адресат, що вже чекає, — скасовує (другий C = «ні»); інший — замінює (C, потім «+» — хочуть приціл команди). */
export function press(state, { aud, want, key, now }) {
  if (state && state.want === want && state.key === key) return null;
  return { aud, want, key, at: now, taken: false };
}

export const alive = (state, { key, now, wait = AIM_WAIT_MS }) => !!state && state.key === key && now - state.at < wait;

/** Що показують кнопки, поки шару нема: лише живий, ще не взятий запит свого ключа. */
export function pendingView(state, ctx) {
  return alive(state, ctx) && !state.taken ? { aim: true, aud: state.want } : null;
}

/**
 * `ready` шару: запит свого ключа — вмикаємо приціл (`arm`) і лишаємо залишок на ще ОДНЕ перезавантаження рамки; залишок —
 * вмикаємо ще раз і забуваємо. Чужий ключ чи прострочений — нічого не вмикає й зникає.
 */
export function take(state, ctx) {
  if (!alive(state, ctx)) return { state: null, arm: false, aud: undefined };
  if (state.taken) return { state: null, arm: true, aud: state.aud };
  return { state: { ...state, taken: true, at: ctx.now }, arm: true, aud: state.aud };
}

/** Скільки мс лишилось до кінця очікування (таймер повертає кнопку, коли шар так і не прийшов). */
export function remaining(state, { now, wait = AIM_WAIT_MS }) {
  return state ? Math.max(0, state.at + wait - now) : 0;
}

/** Приціл для кнопок: справжній (шар) або очікуваний; справжній адресат очікуваним не перекривається. */
export function shownAim(real, pending) {
  return real.aim || !pending ? real : { aim: true, aud: pending.aud };
}

/** Що забирає клік по макету в запиту: інспектор, інструмент модуля, чистий перегляд, прохід «Флоу», екран «Задачі». */
export function takeBlocked({ inspector = false, tool = false, clean = false, walk = false, home = false } = {}) {
  return !!(inspector || tool || clean || walk || home);
}

/**
 * Натискання діє на те, що показує кнопка (AR-3), коли шару нема: приціл, ввімкнений вручну (дзеркало `cmtAim`, рамка щойно перезавантажилась), чи залишок
 * після взяття (вікно ще одного `ready`) — це «увімкнено», тож те саме натискання ВИМИКАЄ (`off`) і запиту не створює; інший явний адресат замінює (`request`).
 */
export function pressKind({ aim = false, aud = null, residual = null, want, explicit = false } = {}) {
  if (aim) return explicit && aud && aud !== want ? "request" : "off";
  if (residual) return residual.want === want ? "off" : "request";
  return "request";
}

/**
 * Таймер і опитування очікування (AR-1) — чиста частина: годинники й «зараз» підставляє хост (у Node — підроблені). `sync(state)` викликають при КОЖНІЙ зміні запиту:
 * запит, що чекає, ставить таймер (до кінця строку) і опитування (`pollMs`), усе інше — знімає обидва. Колбек будь-якого з них перевіряє живість запиту
 * (вид+задача+простір, строк) і, коли той мертвий, знімає обидва та кличе `expire` (хост повертає кнопку).
 */
export function createAimScheduler({ setTimeout, clearTimeout, setInterval, clearInterval, ctx, expire, pollMs = 200 }) {
  let state = null, timer = 0, watch = 0;
  const clear = () => { clearTimeout(timer); clearInterval(watch); timer = 0; watch = 0; };
  const check = () => {
    if (!state || state.taken || alive(state, ctx())) return;
    state = null;
    clear();
    expire();
  };
  const onTimer = () => check();
  const onWatch = () => check();
  return {
    sync(next) {
      state = next;
      clear();
      if (!state || state.taken) return;
      timer = setTimeout(onTimer, remaining(state, ctx()) + 1);
      watch = setInterval(onWatch, pollMs);
    },
    /** Тест-гачок: ідентифікатори таймера й опитування (0 — не стоїть). */
    timers: () => ({ timer, watch }),
  };
}
