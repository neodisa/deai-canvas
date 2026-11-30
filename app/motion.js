/**
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й три помічники — `swap` (зміна DOM у View Transition),
 * `tween` (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове).
 *
 * Значення ті самі, що в `tokens.css` (`--ds-d-*`, `--ds-ease-*`) — охоронець `tests/motion.test.mjs` звіряє обидва
 * джерела. Середовище (документ, rAF, matchMedia, годинник, множник часу) передається явно — модуль без глобалів,
 * тому тестується в node; у браузері його дає `browserEnv()`.
 *
 * Правило руху (спека, розділ 5): анімуємо лише `transform`, `opacity`, `clip-path`, тінь. Під
 * `prefers-reduced-motion` нічого не переїжджає (`tween` одразу ставить кінець, `flip` не анімує); згасання лишаються —
 * вони теж кажуть «стан змінився». Камера сюди не переїжджає: у неї своя математика й своя стала (`camera.js`).
 */

/** Тривалості кроків 1…4 у мс (індекс 0 — «без руху»). */
export const DURATIONS = Object.freeze([0, 100, 160, 240, 320]);

/** Криві: `out` — поява, `inOut` — переміщення того, що вже на екрані, `in` — зникнення (завжди коротше). */
export const CURVES = Object.freeze({
  out: Object.freeze([0.2, 0.8, 0.2, 1]),
  inOut: Object.freeze([0.6, 0, 0.2, 1]),
  in: Object.freeze([0.4, 0, 1, 1]),
});

/** Тривалість кроку `n` (1…4) у мс із множником часу `scale` (`--ds-motion`). */
export function duration(n, scale = 1) {
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new RangeError(`duration step must be 1..4, got ${n}`);
  return DURATIONS[n] * scale;
}

/** `cubic-bezier(x1,y1,x2,y2)` як функція t∈[0,1] → прогрес — так само, як рахує CSS (Ньютон, потім бісекція). */
export function bezier([x1, y1, x2, y2]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (u) => ((ax * u + bx) * u + cx) * u;
  const sy = (u) => ((ay * u + by) * u + cy) * u;
  const dx = (u) => (3 * ax * u + 2 * bx) * u + cx;
  const solve = (x) => {
    let u = x;
    for (let k = 0; k < 8; k++) {
      const e = sx(u) - x;
      if (Math.abs(e) < 1e-7) return u;
      const d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    let lo = 0, hi = 1;
    u = x;
    while (hi - lo > 1e-7) {
      if (sx(u) < x) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    return u;
  };
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : sy(solve(t)));
}

/** Готові функції кривих для `tween`. */
export const EASE = Object.freeze({ out: bezier(CURVES.out), inOut: bezier(CURVES.inOut), in: bezier(CURVES.in) });

/** Крива як рядок CSS — для `el.animate()`. */
export const cssCurve = (name) => `cubic-bezier(${CURVES[name].join(",")})`;

/**
 * Множники руху з CSS (спека компонентів, 5.1 М12): `--ds-motion` — час (×4 у вітрині), `--ds-move` — відстань (0 під
 * reduced motion і «без переміщень»). Одне джерело — `tokens.css` і вбудований стиль `<html>`; нема значення — 1.
 */
export function cssMotion(el) {
  const cs = el?.ownerDocument?.defaultView?.getComputedStyle?.(el);
  const num = (name) => { const v = parseFloat(cs?.getPropertyValue(name)); return Number.isFinite(v) ? v : 1; };
  return { scale: num("--ds-motion"), move: num("--ds-move") };
}

/** Чи можна переміщати: ні, коли `env.move` = 0 (`--ds-move` з CSS) або під `prefers-reduced-motion: reduce`. */
export function canMove(env) {
  if (env.move === 0) return false;
  return !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

/**
 * Змінити DOM усередині View Transition, коли браузер уміє; інакше — одразу. Повертає Promise, що виконується, коли DOM
 * уже змінено, і відхиляється, якщо `mutate` кинув — помилка зміни не губиться в жодній гілці. Під reduced motion
 * перехід лишається: стилі `::view-transition-*` там — лише згасання.
 */
export function swap(mutate, env) {
  const doc = env.document;
  if (!doc?.startViewTransition) {
    try { mutate(); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
  }
  const vt = doc.startViewTransition(mutate);
  vt.finished.catch(() => {});
  return vt.updateCallbackDone;
}

/**
 * Прогрес 0→1 за `ms` мілісекунд кривою `ease`, кадрами `env.raf`; `onFrame(p)` отримує вже згладжений прогрес.
 * Без руху (`ms` ≤ 0 або reduced motion) — один виклик `onFrame(1)`. Повертає `{ stop() }`.
 */
export function tween(ms, onFrame, env, ease = EASE.out) {
  if (ms <= 0 || !canMove(env)) { onFrame(1); return { stop() {} }; }
  const t0 = env.now();
  let id = 0, live = true;
  const step = (now) => {
    if (!live) return;
    const t = Math.min(1, (now - t0) / ms);
    onFrame(ease(t));
    if (t < 1) id = env.raf(step);
  };
  id = env.raf(step);
  return { stop() { live = false; env.caf?.(id); } };
}

/**
 * FLIP: замір → `mutate()` → анімація `transform` від старої рамки до нової. Лише зсув: ширину й висоту веде CSS
 * (масштаб спотворив би радіуси). Без руху або без зсуву — лише зміна. Повертає Animation або null.
 */
export function flip(el, mutate, env, opts = {}) {
  const a = el.getBoundingClientRect();
  mutate();
  const b = el.getBoundingClientRect();
  const dx = a.left - b.left, dy = a.top - b.top;
  if ((dx === 0 && dy === 0) || !canMove(env) || typeof el.animate !== "function") return null;
  const ms = opts.ms ?? duration(2, env.scale ?? 1);
  return el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }],
    { duration: ms, easing: opts.easing ?? cssCurve("inOut") });
}

/**
 * Середовище браузера для помічників вище. `scale` і `move` — геттери: читаються з CSS щоразу (М12), тож панель вітрини
 * й системне «менше руху» міняють лише CSS. Не розгортати обʼєкт (`{ ...env }`): розгортання заморозить їхні значення.
 */
export function browserEnv(win = globalThis) {
  const root = win.document?.documentElement;
  return {
    document: win.document,
    matchMedia: win.matchMedia?.bind(win),
    raf: win.requestAnimationFrame?.bind(win),
    caf: win.cancelAnimationFrame?.bind(win),
    now: () => win.performance.now(),
    get scale() { return cssMotion(root).scale; },
    get move() { return cssMotion(root).move; },
  };
}
