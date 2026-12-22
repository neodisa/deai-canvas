// app/press-wait.js
/**
 * Натискання «Агента» до першого читання: спосіб («Тут» чи «Зовні») і середовище ще невідомі, тож місця агента (над острівцем чи в панелі) вгадати нема з чого.
 * Натискання запамʼятовується (пілюля натиснута), а агент відкривається, щойно стане відомо де. Читання впало чи триває довше за `ms` — відкривається те, що є
 * (панель із рядком вантаження чи помилки), і після того ніщо саме не переїжджає. Без DOM і без стану сторінки: усе приходить параметрами.
 */
export const PRESS_WAIT_MS = 1000;

/**
 * Чи вже відомо, де відкривати агента. `booting` — дані задачі (а з ними простір) ще не прийшли; `controller` — чи є тут контролер режиму агента;
 * `runtimeSeen` — середовище вже відповіло (потрібне лише «Тут»: без нього композера нема).
 */
export function placeKnown({ booting = false, controller = false, loaded = false, failed = false, way = "outside", runtimeSeen = false } = {}) {
  if (booting) return false;
  if (!controller || failed) return true;
  return loaded && (way !== "inside" || runtimeSeen);
}

export function createPressWait({ known, open, repaint, ms = PRESS_WAIT_MS, set = (fn, t) => setTimeout(fn, t), clear = (id) => clearTimeout(id) }) {
  let timer = null;
  const waiting = () => timer !== null;
  const stop = () => { clear(timer); timer = null; };
  const fire = () => { stop(); open(); repaint(); };
  return {
    waiting,
    hold() {
      if (waiting()) return;
      timer = set(fire, ms);
      repaint();
    },
    /** Кличеться після кожної зміни, що могла дати відповідь. */
    settle() { if (waiting() && known()) fire(); },
    /** Дизайнер передумав чи пішов з цього місця: нічого не відкриється. `true` — було що скасовувати. */
    cancel() {
      if (!waiting()) return false;
      stop();
      repaint();
      return true;
    },
  };
}
