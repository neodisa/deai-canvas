/**
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й помічники — `swap` (зміна DOM у View Transition), `tween`
 * (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове), `flipKeyed` (FLIP списку за ключем:
 * нові проявляються, решта доїжджає — вкладки, коментарі), `swapText` (заміна тексту в одній клітинці — острівець),
 * `rise` (поява знизу — чипи острівця, нова відповідь).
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

/** Позначка анімацій `flipKeyed`: наступний FLIP знімає саме їх (і нічиїх інших), щоб вести з поточного місця. */
const FLIP_ID = "ds-flip";

/**
 * FLIP за ключем (спека компонентів, 5.5): замір кожного елемента з атрибутом `attr` у `root` → `mutate()` (зазвичай
 * перемальовка `innerHTML`) → кожен, кого знайдено за тим самим значенням ключа, доїжджає `transform` зі свого старого
 * місця; новий ключ проявляється (`opacity`). Перерване веде з того місця, де елемент зараз (М4): замір бере видиме
 * положення разом із поточною анімацією FLIP, а саму її знято до зміни. Під «менше руху» переміщень нема (М10): нові
 * лише проявляються, а з `fadeMoved` — і переміщені (стрибок + згасання кроку 1). `step` / `ease` — крок тривалості й
 * крива токена (5.4: вкладки — 2 / `out`, картки коментарів — 3 / `out`). Повертає масив анімацій.
 */
export function flipKeyed(root, attr, mutate, env, { step = 2, ease = "out", fadeMoved = false } = {}) {
  const keyed = () => [...root.querySelectorAll(`[${attr}]`)];
  const before = new Map();
  for (const el of keyed()) {
    before.set(el.getAttribute(attr), el.getBoundingClientRect());
    for (const a of el.getAnimations?.() ?? []) if (a.id === FLIP_ID) a.cancel();
  }
  mutate();
  const move = canMove(env), scale = env.scale ?? 1, out = [];
  const run = (el, frames, ms) => out.push(el.animate(frames, { duration: ms, easing: cssCurve(ease), id: FLIP_ID }));
  for (const el of keyed()) {
    if (typeof el.animate !== "function") continue;
    const a = before.get(el.getAttribute(attr));
    if (!a) { run(el, [{ opacity: 0 }, { opacity: 1 }], duration(step, scale)); continue; }
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (move) run(el, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], duration(step, scale));
    else if (fadeMoved) run(el, [{ opacity: 0 }, { opacity: 1 }], duration(1, scale));
  }
  return out;
}

/** Кадр, з якого вести елемент далі: видимі зараз `opacity` і `transform` (разом із поточною анімацією). */
const shown = (el) => {
  const cs = el.ownerDocument?.defaultView?.getComputedStyle?.(el);
  return { opacity: cs?.opacity ?? "1", transform: cs?.transform && cs.transform !== "none" ? cs.transform : "none" };
};

/**
 * Заміна тексту (спека компонентів, 5.4–5.5; острівець): усі варіанти стоять в одній клітинці грида `box` (М7) — старий
 * іде вниз і гасне (крок 1, `ease-in`), новий приходить згори (крок 2, `ease-out`), зсув `px` × `--ds-move`. Текст —
 * лише `textContent`, ніколи розмітка. Перерване веде з видимого місця (М4): те, що ще приходило, іде геть із того
 * кадру, на якому його застали. Діти з `data-reserve` (прихована ширина інших варіантів) і ті, що вже йдуть
 * (`data-leaving`), не чіпаються. Під «менше руху» — перехресне згасання без зсуву (М10). Новий текст бере клас
 * поточного. Повертає масив анімацій.
 */
export function swapText(box, text, env, { px = 6 } = {}) {
  const live = [...box.children].filter((el) => !el.hasAttribute("data-reserve") && !el.hasAttribute("data-leaving"));
  const cur = live[live.length - 1];
  if (cur && cur.textContent === text) return [];
  const shift = canMove(env) ? px * (env.move ?? 1) : 0;
  const scale = env.scale ?? 1, out = [];
  const at = (y) => (shift ? { transform: `translateY(${y}px)` } : {});
  for (const old of live) {
    const from = shown(old);
    for (const a of old.getAnimations?.() ?? []) a.cancel();
    old.setAttribute("data-leaving", "");
    old.setAttribute("aria-hidden", "true");
    if (typeof old.animate !== "function") { old.remove(); continue; }
    const a = old.animate([{ opacity: from.opacity, ...(shift ? { transform: from.transform } : {}) }, { opacity: 0, ...at(shift) }],
      { duration: duration(1, scale), easing: cssCurve("in"), fill: "forwards" });
    a.finished.then(() => old.remove(), () => {});
    out.push(a);
  }
  const el = box.ownerDocument.createElement("span");
  if (cur?.className) el.className = cur.className;
  el.textContent = text;
  box.append(el);
  if (typeof el.animate === "function") {
    out.push(el.animate([{ opacity: 0, ...at(-shift) }, { opacity: 1, ...(shift ? { transform: "none" } : {}) }],
      { duration: duration(2, scale), easing: cssCurve("out") }));
  }
  return out;
}

/**
 * Поява знизу (5.4: чипи острівця, нова відповідь): `opacity` 0 → 1 і підйом на `px` × `--ds-move`, крок `step`,
 * `ease-out`; `delay` — затримка в мс (черга чипів), до неї елемент невидимий. Під «менше руху» — лише згасання (М10).
 */
export function rise(el, env, { px = 4, step = 2, delay = 0 } = {}) {
  if (typeof el.animate !== "function") return null;
  const shift = canMove(env) ? px * (env.move ?? 1) : 0;
  const scale = env.scale ?? 1;
  return el.animate([{ opacity: 0, ...(shift ? { transform: `translateY(${shift}px)` } : {}) }, { opacity: 1, ...(shift ? { transform: "none" } : {}) }],
    { duration: duration(step, scale), delay: delay * scale, easing: cssCurve("out"), fill: "backwards" });
}
