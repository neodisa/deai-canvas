// Опит за таймером (дизайн карток, §1): раз на `every` мс, поки `active()` (вікно видно й задачу відкрито). Ніколи два запити разом; наступний рахується від
// відповіді; після збоїв — удвічі рідше щоразу, до `max`. `run` відповідає `false` чи відхиляється — це збій. `kick()` — читати зараз (старт, повернення у вікно).
export const POLL_EVERY_MS = 2000;
export const POLL_MAX_MS = 30000;
export const POLL_GIVE_UP_MS = 10000;        // запит, що не відповідає, — збій: інакше опит стояв би до перезавантаження

export function createPoller({ run, active, every = POLL_EVERY_MS, max = POLL_MAX_MS, later = (fn, ms) => setTimeout(fn, ms), clear = (id) => clearTimeout(id),
  arm = (fn, ms) => setTimeout(fn, ms), disarm = (id) => clearTimeout(id) }) {
  let timer = null, flying = false, fails = 0;
  const schedule = () => { timer = later(tick, Math.min(every * 2 ** fails, max)); };
  const bounded = () => new Promise((done, fail) => {
    const id = arm(() => done(false), POLL_GIVE_UP_MS);
    new Promise((go) => go(run())).then((v) => { disarm(id); done(v); }, (e) => { disarm(id); fail(e); });
  });
  async function tick() {
    timer = null;
    if (flying) return;
    if (!active()) { schedule(); return; }                 // таймер живе й без запитів: задачу чи вікно побачить на наступному кроці
    flying = true;
    try { fails = (await bounded()) === false ? fails + 1 : 0; }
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
