// Опит за таймером (дизайн карток, §1): раз на `every` мс, поки `active()` (вікно видно й задачу відкрито). Ніколи два запити разом; наступний рахується від
// відповіді; після збоїв — удвічі рідше щоразу, до `max`. `run` відповідає `false` чи відхиляється — це збій. `kick()` — читати зараз (старт, повернення у вікно).
export const POLL_EVERY_MS = 2000;
export const POLL_MAX_MS = 30000;

export function createPoller({ run, active, every = POLL_EVERY_MS, max = POLL_MAX_MS, later = (fn, ms) => setTimeout(fn, ms), clear = (id) => clearTimeout(id) }) {
  let timer = null, flying = false, fails = 0;
  const schedule = () => { timer = later(tick, Math.min(every * 2 ** fails, max)); };
  async function tick() {
    timer = null;
    if (flying) return;
    if (!active()) { schedule(); return; }                 // таймер живе й без запитів: задачу чи вікно побачить на наступному кроці
    flying = true;
    try { fails = (await run()) === false ? fails + 1 : 0; }
    catch { fails += 1; }
    flying = false;
    schedule();
  }
  return {
    kick() {
      if (flying) return;
      if (timer !== null) clear(timer);
      tick();
    },
  };
}
