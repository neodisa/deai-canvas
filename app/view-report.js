/**
 * Звіт вкладки «що відкрито» (план А підключення агентів): канвас каже серверу, які простір, задачу, ітерацію, сторінку й режим
 * показує ця вкладка і чи її видно. Сервер тримає останній звіт у памʼяті (`POST /api/view-state`) і пише з нього агентові рядок
 * «the designer has it3 › page … open now» (`/api/agent-state`).
 *
 * Чиста логіка тут; таймер, події сторінки й мережа — в `app.js`. Шлемо, коли щось змінилось, і раз на `VIEW_BEAT_MS`, поки вкладку
 * видно; прихована вкладка мовчить. На `pagehide` — остання звістка «не видно».
 */
export const VIEW_TICK_MS = 2000;
export const VIEW_BEAT_MS = 60000;

/** Тіло `POST /api/view-state` з місця `curLoc()` (`{sp, t, it, p, m, h}`). Головний екран (чи нема задачі) — `home` без задачі. */
export function viewBody(loc, { tab, visible }) {
  const home = !!loc.h || !loc.t;
  const mode = home ? 'home' : loc.m === 'f' ? 'flow' : loc.m === 'o' ? 'overview' : 'layout';
  return {
    tab,
    space: loc.sp || null,
    task: home ? null : loc.t,
    it: home ? null : (loc.it || null),
    page: home ? null : (loc.p || null),
    mode,
    visible: !!visible,
  };
}

/** Id вкладки на час життя сторінки: `tab_` і випадкові знаки (8–64, `[A-Za-z0-9_-]`). */
/** Випадковий id: `crypto.randomUUID()`, а де його нема (незахищений контекст, старий рушій) — запасний; звіт не валить канвас. */
export function uuid(c = globalThis.crypto) {
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export function makeTabId(rnd = () => uuid()) {
  return `tab_${String(rnd()).replace(/[^A-Za-z0-9_-]/g, '')}`.padEnd(8, '0').slice(0, 64);
}

/**
 * `tick()` — раз на `VIEW_TICK_MS` і на `visibilitychange`: шле, коли тіло змінилось або видима вкладка мовчала `VIEW_BEAT_MS`;
 * повертає, чи слала. `leave()` — `pagehide`: те саме місце з `visible: false` через `beacon`.
 */
export function createViewReporter({ getLoc, isVisible, tab, send, beacon, now = () => Date.now() }) {
  let lastKey = null;
  let lastAt = -Infinity;
  const body = () => viewBody(getLoc(), { tab, visible: isVisible() });
  return {
    tick() {
      const b = body();
      const key = JSON.stringify(b);
      const t = now();
      if (key === lastKey && !(b.visible && t - lastAt >= VIEW_BEAT_MS)) return false;
      lastKey = key;
      lastAt = t;
      send(b);
      return true;
    },
    leave() {
      const b = { ...body(), visible: false };
      lastKey = JSON.stringify(b);
      lastAt = now();
      beacon(b);
    },
  };
}
