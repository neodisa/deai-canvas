/* Водій прихованого кадру знімка (C2): сервер вставляє його лише на `bare=1&shot=1`. Кадр — інший сайт, тож оболонка його DOM не бачить: усе, що
 * вирішується на живих елементах (якір, ділянка, «сторінка стала», чого знімок не покаже, два погляди, порівняння з «було»), і сам знімок — тут.
 * Назовні йдуть лише прості дані й картинка. Відповідає тільки батьківській сторінці з точного походження оболонки; відкрита верхньою сторінкою —
 * не робить нічого. */
import { blockers, chainOf, differs, flaky, planAfter, planBefore, settled, themeOf } from './turn-picture.js';

export const RECHECK_MS = 8000;
export const AGAIN_MS = 1000;
export const STEP_MS = 200;

/** Обіцянка, але не довше за `ms`: зависла картинка чи знімок не тримає кадр. */
const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('time')), Math.max(0, ms));
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

/** Мітки якоря заново, з елемента, ЗНАЙДЕНОГО в прихованому «було» (знайшли його ті самі суворі правила за мітками видимої сторінки): «стало»
 *  звіряється з таким самим документом, а не з видимим, де інші текст навколо, шар і стан. Рівні рахуються вже від знайденого. */
export function remark(win, got, fingerprint) {
  const el = fingerprint && got.selector ? win.document.querySelector(got.selector) : null;
  if (!el || !got.rel.length) return got;
  const base = got.rel[0].level;
  return { ...got, chain: chainOf(el, win, fingerprint), rel: got.rel.map((r) => ({ ...r, level: r.level - base })) };
}

/**
 * Одна картинка: ДВА погляди мусять збігтися — щойно сторінка стала і наприкінці 8 с (змінився DOM чи ні); не збіглись — ще один через мить, і досить.
 * `job` — `{side: 'before', chains, text}` чи `{side: 'after', before, prior, resources}`, обидва з `want` (вікно на відправці) і `ms` (межа).
 * `env`: `win`, `capture(box)` → `{full}`|`{miss}`, `loads(url)`, `changed(a, b)`, `sleep(ms)`, `now()`, `idle()`. `now` — СПРАВЖНІЙ годинник (`__dcNow`
 * охоронця): `Date` кадру зсунутий на час відправки пари, а позначка останньої зміни DOM (`__dcChanged`) — справжня.
 * → `{dc: 'shot', …}` або `{dc: 'miss', code}`.
 */
export async function shoot(job, { win, capture, loads, changed, sleep, now, idle = () => Promise.resolve(), marks = (got) => got, looked = () => {} }) {
  const miss = (code) => ({ dc: 'miss', code });
  const { want } = job;
  if (win.devicePixelRatio !== want.dpr || themeOf(win) !== want.theme || win.innerWidth !== want.width || win.innerHeight !== want.height) return miss('look');
  const loaded = now(), end = loaded + job.ms;
  let plan = null, scrolled = 0, due = loaded, looks = 0, last = null;
  const canShow = async (box) => {
    const found = await blockers(win, box, idle);
    if (found.why) return false;
    for (const url of found.images) if (!(await loads(url))) return false;
    return true;
  };
  try {
    while (now() < end) {
      if (now() >= due && settled(win, now(), Math.max(win.__dcChanged, scrolled))) {
        if (!plan) {
          plan = job.side === 'before' ? planBefore(job, win) : planAfter(job.before, win);
          if (!plan) {                                        // дані, що приходять пізно, змінюють і те, що навколо якоря: питаємо до 8-ї секунди
            if (now() >= loaded + RECHECK_MS) return miss('anchor');
            await sleep(STEP_MS);
            continue;
          }
          scrolled = now();                                  // прокрутка: даємо появі за скролом відпрацювати
          continue;
        }
        const aimed = plan.aim();
        if (!aimed) return miss('hidden');
        const got = job.side === 'before' ? marks(aimed) : aimed;          // тієї ж миті, що й приціл: між ними сторінка не міняється
        if (!(await within(canShow(got.box), end - now()))) return miss('blocked');
        const since = win.__dcChanged;
        const shot = await within(capture(got.box), end - now());
        if (!shot?.full) return miss('capture');
        if (win.__dcChanged !== since) { await sleep(STEP_MS); continue; }      // сторінка змінилась під час знімка: це не погляд, чекаємо тиші
        if (last !== null && !(await changed(last, shot.full))) {
          if (win.__dcForeign) return miss('localhost');
          const resources = win.__dcResources?.() || {};
          if (job.side === 'after') {
            if (flaky(job.resources, resources)) return miss('flaky');
            if (!(await changed(job.prior, shot.full))) return miss('same');     // змінилось щось інше, не ця ділянка
          }
          return { dc: 'shot', full: shot.full, resources, ...got };
        }
        last = shot.full;
        looks += 1;
        looked();                                             // погляд, відмінний від попереднього: відбиток належить тому, що збережуть, і питають його зараз
        if (looks === 3) return miss('unstable');
        due = looks === 1 ? loaded + RECHECK_MS : now() + AGAIN_MS;
      }
      await sleep(STEP_MS);
    }
    return miss(looks >= 2 ? 'unstable' : 'time');
  } catch (e) { return miss(e?.message === 'time' ? 'time' : 'capture'); }
}

/** Поки йде знімок, кадр не повинен дрімати: без свого циклу кадрів і таймера браузер пригальмовує невидиму чужу рамку, і знімок тягнеться секундами. */
export function keepAwake(win) {
  let on = true;
  const frame = () => { if (on) win.requestAnimationFrame(frame); };
  win.requestAnimationFrame(frame);
  const timer = win.setInterval(() => {}, 50);
  return () => { on = false; win.clearInterval(timer); };
}

/** Звʼязок з оболонкою. `ready()` — шар знімка завантажено; `run(job)` → відповідь. */
export function startDriver(win, { ready, run }) {
  if (win.parent === win) return Promise.resolve();
  const shell = `http://localhost:${win.location.port}`;
  let taken = false;
  win.addEventListener('message', async (e) => {
    if (!e.isTrusted) return;                                                      // `message`, зроблений скриптом самої сторінки, — не оболонка
    if (e.source !== win.parent || e.origin !== shell || e.data?.dc !== 'shoot' || taken) return;
    taken = true;                                                                  // кадр одноразовий: один знімок
    const awake = keepAwake(win);
    let out;
    const looked = () => win.parent.postMessage({ dc: 'looked', nonce: e.data.nonce }, shell);
    try { out = await run(e.data.job, looked); } catch { out = { dc: 'miss', code: 'capture' }; }
    awake();
    win.parent.postMessage({ ...out, nonce: e.data.nonce }, shell);
  });
  return ready().then(() => win.parent.postMessage({ dc: 'ready' }, shell), () => {});
}

/* Браузерна половина: те, чого не перевірити без браузера. */
function layer(win) {
  return new Promise((resolve, reject) => {
    if (win.CommentLayer?._captureRegion) { resolve(); return; }
    const tag = win.document.createElement('script');
    tag.src = new URL('./vendor/comment-layer.min.js', import.meta.url).href;    // шар лише ДОДАЄТЬСЯ (без `init`): у ньому рендер ділянки
    tag.onload = () => resolve();
    tag.onerror = () => reject(new Error('layer'));
    win.document.head.appendChild(tag);
  });
}

const image = (win, src, cross) => new Promise((res) => {
  const img = new win.Image();
  if (cross) img.crossOrigin = 'anonymous';
  const timer = setTimeout(() => res(null), 4000);
  img.onload = () => { clearTimeout(timer); res(img); };
  img.onerror = () => { clearTimeout(timer); res(null); };
  img.src = src;
});

async function pixels(win, dataUrl) {
  const img = await image(win, dataUrl, false);
  if (!img) throw new Error('picture');
  const c = win.document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Залежності `shoot` у справжньому кадрі. */
export function browserEnv(win) {
  const sleep = (ms) => new Promise((res) => win.setTimeout(res, ms));
  return {
    win,
    sleep,
    now: () => win.__dcNow(),
    marks: (got) => remark(win, got, win.CommentLayer?._algo?.fingerprint),
    idle: () => sleep(16),
    loads: async (url) => !!(await image(win, url, true)),
    changed: async (a, b) => a !== b && differs(await pixels(win, a), await pixels(win, b)),
    capture: async (box) => {
      win.__dcPause?.();                                             // вузли самого знімка — не зміни сторінки
      try { return await win.CommentLayer._captureRegion(box); } finally { win.__dcResume?.(); }
    },
  };
}

if (typeof window !== 'undefined') startDriver(window, { ready: () => layer(window), run: (job, looked) => shoot(job, { ...browserEnv(window), looked }) });
