/* Приховані кадри знімка з боку оболонки (C2): замок між вікнами канваса, кімната (заповнити сховище іншого імені й стерти його), кадр зі сторінкою,
 * розмова з ними. Один кадр за раз: кожен крок — НОВА рамка, адреса задана до вставки, тож в історії оболонки нема жодного запису.
 * Оболонка під іншим імʼям, ніж `localhost`, кадрів не робить: сервер слухає `127.0.0.1`, тож кадр на ньому завжди наш. */
import { cleanShot } from './shot-wire.js';

export const LOCK = 'dc-turn-shot';
export const WIPE_MS = 5000;
/** Скільки чекати на замок: інше вікно тримає його на всі свої три кадри. Час самого кадру рахується вже під замком. */
export const LOCK_MS = 30000;
/** Нотатка оболонки «кімната заповнена»: вікно, закрите посередині, її не зніме, і наступна оболонка зітре сховище сама. */
const NOTE = 'dc-shot-filled';
/** Мітка кімнати (`shot-room.js`). */
const ROOM_MARK = 'dc-shot-room';
/** Як часто дивитись, чи не забрала сторінка з прихованого кадру набір, і скільки після жесту дизайнера переміщення фокуса вважати його власним. */
export const WATCH_MS = 10;
export const GESTURE_MS = 250;
/** Скільки після зміни документа видимої рамки її власний `focus()` не судять. */
export const SETTLE_MS = 2000;
/** Скільки сторож дивиться ще після того, як кадр прибрано: `pagehide` сторінки забирає фокус, поки її прибирають, а доходить це вже потім. */
export const TAIL_MS = 500;
/** Скільки разів за одну картинку повертати фокус: із тим, хто має на нього право, без кінця не борються. */
export const RETURNS = 3;
/** Поле, де пробіл — це набір; на кнопці чи прапорці він натискає. */
const typesInto = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA'
  || (el.tagName === 'INPUT' && !['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'].includes(el.type)));
/** Жест, що може перенести фокус; звичайний набір тексту жестом не є. */
const gestureKey = (e) => e.type === 'pointerdown' || e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape' || e.metaKey || e.ctrlKey || e.altKey
  || (e.key === ' ' && !typesInto(e.composedPath?.()[0] ?? e.target));
/** Елемент із фокусом, аж усередині відкритих тіньових коренів (поле коментатора живе в такому). */
const focused = (doc) => {
  let at = doc?.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
};
const isHidden = (el) => el?.dataset?.turnShot !== undefined;
/** Рамка оболонки з доступним документом — чи `null`: чужу не читаємо. */
const inner = (el) => { try { return el.contentDocument || null; } catch { return null; } };
/** Видима рамка, про перехід фокуса в яку судити не можна: клік у вбудоване на ній не чути, а сторінка, що вантажиться чи щойно змінилась, фокусує
 *  своє поле сама. Вік документа — від його переходу. */
const unjudged = (el) => {
  const doc = inner(el);
  const own = doc && focused(doc);
  /* Сама рамка без нічого свого у фокусі (`body`) — не сторінка взяла фокус, а прийшли ззовні (`parent.frames[0].focus()`): таке судять завжди. */
  if (!own || own === doc.body || own === doc.documentElement) return false;
  if (['IFRAME', 'OBJECT', 'EMBED'].includes(own.tagName)) return true;
  return (doc.readyState || 'complete') !== 'complete' || doc.defaultView?.performance?.now() < SETTLE_MS;
};
/** Сторінка за адресою кадру: відбитки стану, насіння й хеш її не розрізняють. */
const pageOf = (path) => {
  const url = new URL(path, 'http://page');
  return `${url.pathname}|${url.searchParams.get('it')}|${url.searchParams.get('page')}`;
};

/**
 * Сторож набору на всю картинку: кімната, сторінка, прибирання. Приховане — кожна жива рамка з `data-turn-shot`. Сам `inert` набору не тримає
 * (`window.focus()`, вкладена рамка, `parent.focus()`), а подій замало, тож це опитування. Крадіжка лише три: фокус у прихованій рамці; був у видимій
 * рамці, вона на місці й не перезавантажена, а тепер на `body`; був на елементі оболонки, а тепер у видимій рамці. Два останні — тільки без жесту, що
 * міг би таке зробити, і це здогад; останню не судять для `unjudged`. Решта переміщень — його власні чи оболонки. Жести чують на вікні, у фазі
 * перехоплення: раніше за обробники прототипу, що могли б їх спинити.
 * `caught(certain)` кличеться перед кожним поверненням фокуса; поки `page()` каже, що кадр сторінки живий, — без межі, інакше не більше `RETURNS` разів на картинку; `certain` — фокус був у самій прихованій рамці.
 * → `stop()`; `stop.check()`; `stop.linger(ms)` — останню рамку прибрано, дивитись ще `ms`; `stop.again()` — нова картинка тим самим сторожем;
 * `stop.live()`.
 */
export function watchFocus(win, { caught, page = () => false, now = () => win.performance.now() }) {
  const { document } = win;
  const heard = new Map();                                      // документ → вікно, на якому його слухають, і самі слухачі
  let gesture = -Infinity, out = -Infinity, checked = -Infinity, since = -Infinity;
  let held = null, went = null, returns = 0, timer = 0, last = 0, ended = false;
  /* `gesture` — будь-який жест: він може перенести фокус У видиму рамку. `out` — лише той, що може забрати його з неї на `body` оболонки: жест у вікні
   * самої оболонки або клавіша, крім пробілу без модифікаторів; `pointerdown` у рамці цього не вміє. */
  const shell = (e) => { if (gestureKey(e)) out = gesture = now(); };
  const listeners = (el, doc) => (el ? {
    pointerdown: () => { gesture = now(); went = { doc, at: gesture }; },
    keydown: (e) => {
      if (!gestureKey(e)) return;
      gesture = now();
      if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey) out = gesture;
    },
    /* Дизайнер клацнув у рамку, і фокус туди дійшов: це вже його місце, навіть коли воно зникне раніше за наступну перевірку. */
    focus: () => { if (went?.doc === doc && now() - went.at <= GESTURE_MS) held = { el, frame: true, doc, at: focused(doc) }; },
  } : { pointerdown: shell, keydown: shell });
  /* Видима рамка перезавантажується, коли агент пише: новий документ дістає слухачів тим самим тиком. */
  const listen = () => {
    for (const el of [null, ...[...document.querySelectorAll('iframe')].filter((f) => !isHidden(f))]) {
      const doc = el ? inner(el) : document;
      const at = el ? doc?.defaultView : win;
      if (!at || heard.has(doc)) continue;                        // ключ — документ: вікно рамки після перезавантаження те саме на вигляд, але без слухачів
      const on = listeners(el, doc);
      heard.set(doc, [at, on]);
      for (const [type, f] of Object.entries(on)) at.addEventListener(type, f, true);
    }
  };
  const remember = (el) => {
    const frame = el.tagName === 'IFRAME', doc = frame ? inner(el) : null;
    held = { el, frame, doc, at: frame ? focused(doc) : null };
  };
  const theft = (cur) => {
    if (isHidden(cur)) return 'sure';
    if (!held || !held.el.isConnected) return '';
    /* Жест свій і тоді, коли він старший за межу, але новіший за попередню перевірку: потік був зайнятий (повільний `mousedown` прототипу,
     * завантажена машина), і це перше, що сторож бачить після кліку. */
    const fresh = (at) => now() - at <= GESTURE_MS || at > since;
    const nowhere = !cur || cur === document.body;
    if (held.frame) return nowhere && !fresh(out) && inner(held.el) === held.doc ? 'guess' : '';  // `parent.focus()`; перезавантаження — не крадіжка
    return !fresh(gesture) && !nowhere && cur.tagName === 'IFRAME' && !unjudged(cur) ? 'guess' : '';  // `parent.frames[i].focus()`
  };
  const restore = () => {
    if (!held || !held.el.isConnected) return false;
    held.el.focus({ preventScroll: true });
    if (!held.frame) return true;
    held.el.contentWindow?.focus();
    held.at?.blur?.();
    held.at?.focus?.({ preventScroll: true });
    return true;
  };
  const check = () => {
    if (ended) return;
    listen();
    since = checked;
    checked = now();
    if (!document.hasFocus()) return;                                              // інший застосунок чи вікно: судити нема про що
    const cur = document.activeElement;
    const hunted = page();                                                         // кадр сторінки живий: ловлять без межі, бо після першого його вже нема
    const why = hunted || returns < RETURNS ? theft(cur) : '';
    if (why) {
      if (!hunted) returns += 1;
      caught(why === 'sure');
      if (!restore()) cur?.blur?.();                                               // повертати нема куди: хоч забрати з прихованої
    } else if (cur && cur !== document.body && !isHidden(cur)) remember(cur);
    else held = null;                                                              // пішов на `body` сам: повертати нема куди
  };
  const stop = () => {
    ended = true;
    win.clearInterval(timer);
    win.clearTimeout(last);
    for (const [at, on] of heard.values()) for (const [type, f] of Object.entries(on)) at.removeEventListener(type, f, true);
    heard.clear();
  };
  check();
  timer = win.setInterval(check, WATCH_MS);
  stop.check = check;
  stop.live = () => !ended;
  stop.linger = (ms) => {
    win.clearTimeout(last);
    last = win.setTimeout(() => { check(); stop(); }, ms);                         // останній погляд і кінець
  };
  stop.again = () => { win.clearTimeout(last); returns = 0; };
  return stop;
}

const STYLE = 'position:fixed;left:0;top:0;border:0;filter:opacity(0);pointer-events:none;z-index:-2147483647';

export function createShotFrames({ win, locks = win.navigator.locks, nonce = () => win.crypto.randomUUID(), lockMs = LOCK_MS, now }) {
  const { document } = win;
  const stolen = new Set();                                    // сторінки, що забирали набір: у цьому вікні картинок для них більше нема
  const suspected = new Set();                                 // сторінки з однією здогаданою крадіжкою: друга — і вони на списку
  const blame = (page, certain) => { if (certain || suspected.has(page)) stolen.add(page); else suspected.add(page); };
  let watch = null;                                            // один на картинку; наступна, почата за 500 мс, бере того самого
  let prey = null, cooling = 0;                                // що означає крадіжка зараз: кадр сторінки живий чи щойно прибраний; `null` — лише кімната
  const caught = (certain) => { const act = prey; prey = null; act?.(certain); };
  const watching = async (job) => {
    if (watch?.live()) watch.again(); else watch = watchFocus(win, { now, caught, page: () => !!prey?.frame });
    try { return await job(); } finally { watch.linger(TAIL_MS); }
  };
  const twin = () => (win.location.hostname === 'localhost' ? `http://127.0.0.1:${win.location.port}` : '');
  /* Канвас, відкритий на `127.0.0.1`, забирає мітку кімнати: без розділення сховищ це те саме сховище, і тепер воно не тільки її. */
  if (win.location.hostname === '127.0.0.1') win.indexedDB?.deleteDatabase(ROOM_MARK);

  /** Рамка з іншого імені, живе, доки йде `job(ask)`. `ask(match, ms, send)` чекає повідомлення від САМЕ цієї рамки з її походження; `send(post)`
   *  викликається одразу після підписки. Друге завантаження — сторінка пішла на документ без нашого водія. */
  async function inFrame(path, { width = 10, height = 10, name = '', watched = false }, job) {
    const origin = twin();
    const el = document.createElement('iframe');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    el.setAttribute('allow', "autoplay 'none'");
    el.setAttribute('inert', '');
    el.tabIndex = -1;
    el.dataset.turnShot = '';
    if (name) el.name = name;
    el.style.cssText = `${STYLE};width:${width}px;height:${height}px`;
    let waiting = null, loads = 0, left = false;
    const heard = (e) => {
      if (!waiting || e.source !== el.contentWindow || e.origin !== origin) return;
      if (waiting.match(e.data)) { const { resolve } = waiting; waiting = null; resolve(e.data); }
    };
    el.addEventListener('load', () => {
      loads += 1;
      if (loads > 1) { left = true; waiting?.reject(new Error('gone')); }
    });
    win.addEventListener('message', heard);
    const ask = (match, ms, send) => new Promise((resolve, reject) => {
      if (left) { reject(new Error('gone')); return; }
      const timer = win.setTimeout(() => { waiting = null; reject(new Error('time')); }, Math.max(0, ms));
      waiting = { match, resolve: (v) => { win.clearTimeout(timer); resolve(v); }, reject: (err) => { win.clearTimeout(timer); waiting = null; reject(err); } };
      send?.((message) => el.contentWindow.postMessage(message, origin));
    });
    el.src = origin + path;
    let taken = false, mine = null;
    if (watched) { watch.check(); win.clearTimeout(cooling); }   // останній погляд за попередню сторінку, поки вона ще в прикметі
    document.body.appendChild(el);
    if (watched) prey = mine = (certain) => { el.remove(); taken = true; blame(pageOf(path), certain); left = true; waiting?.reject(new Error('focus')); };
    if (mine) mine.frame = true;
    if (watched) watch.check();                                  // з чим кадр уже застав набір: кадр може скінчитись раніше за тік
    try {
      const out = await job(ask);
      if (taken) throw new Error('focus');
      return out;
    } finally {
      win.removeEventListener('message', heard);
      el.remove();
      if (mine && prey === mine) {                                 // крадіжка тепер картинки не псує: вона вже знята, а сторінці — здогад
        prey = () => blame(pageOf(path), false);
        cooling = win.setTimeout(() => { watch.check(); prey = null; }, TAIL_MS);
      }
    }
  }

  /** Кімната: стерти сховище іншого імені й покласти туди `snapshot`. */
  function room(snapshot, ms) {
    const end = Date.now() + ms;
    return inFrame('/app/shot-room.html', {}, async (ask) => {
      await ask((d) => d?.dc === 'room', end - Date.now());
      const id = nonce();
      const reply = await ask((d) => d?.dc === 'filled' && d.nonce === id, end - Date.now(), (post) => post({ dc: 'fill', nonce: id, ...snapshot }));
      if (reply.ok !== true) throw new Error(reply.foreign === true ? 'foreign' : 'room');
    });
  }

  const note = (on) => {
    try { if (on) win.localStorage.setItem(NOTE, '1'); else win.localStorage.removeItem(NOTE); } catch { /* сховище оболонки недоступне */ }
  };
  /** Стерти сховище іншого імені; нотатка зникає, коли стерто чи коли воно вже не наше. */
  const wipe = () => room({ local: [], session: [] }, WIPE_MS).then(() => note(false), (e) => { if (e?.message === 'foreign') note(false); });

  /** Картинка, яку можна показати: рядок правильного вигляду ще не картинка. */
  async function decodes(full) {
    const img = new win.Image();
    img.src = full;
    try { await img.decode(); } catch { return false; }
    return img.naturalWidth > 0;
  }

  /**
   * Одна картинка: `{path, width, height, boot: {seed, at, cookie}, snapshot: {local, session}, job, looked}` → перевірена відповідь кадру (`cleanShot`) або
   * `{miss}`. Замок спільний для всіх вікон канваса й тримається всі три кадри: сховище іншого імені в них одне. Після кадру сторінки, вдалого чи ні,
   * воно стирається; вікно, закрите посередині, лишає нотатку, за якою наступна оболонка стирає. `looked()` — водій уже раз подивився на сторінку.
   */
  async function take({ path, width, height, boot, snapshot, job, looked }, ms) {
    if (!twin()) return { miss: 'look' };
    if (stolen.has(pageOf(path))) return { miss: 'focus' };
    try {
      return await locks.request(LOCK, { signal: win.AbortSignal.timeout(lockMs) }, () => watching(async () => {
        const end = Date.now() + ms;
        const left = () => end - Date.now();
        note(true);
        try {
          /* Сторінку вантажать ЛИШЕ після `filled` з `ok: true`: кадр без кімнати лишив би в порожньому сховищі дані без мітки, і воно стало б чужим назавжди. */
          try { await room(snapshot, left()); } catch (e) { return { miss: e?.message === 'foreign' ? 'foreign' : 'room' }; }
          const out = await inFrame(path, { width, height, name: JSON.stringify(boot), watched: true }, async (ask) => {
            await ask((d) => d?.dc === 'ready', left());
            const id = nonce();
            const reply = await ask((d) => {
              if (d?.dc === 'looked' && d.nonce === id) { looked?.(); return false; }
              return (d?.dc === 'shot' || d?.dc === 'miss') && d.nonce === id;
            }, left(),
              (post) => post({ dc: 'shoot', nonce: id, job: { ...job, ms: Math.max(0, left()) } }));
            return cleanShot(reply, job.side);
          });
          return out.full && !(await decodes(out.full)) ? { miss: 'capture' } : out;
        } catch (e) {
          return { miss: ['gone', 'focus'].includes(e?.message) ? e.message : 'time' };
        } finally {
          await wipe();
        }
      }));
    } catch { return { miss: 'busy' }; }
  }

  /* Без нотатки на старті не вантажиться нічого. */
  let left = false;
  try { left = win.localStorage.getItem(NOTE) === '1'; } catch { /* так само */ }
  if (left && twin()) locks.request(LOCK, {}, () => watching(wipe)).catch(() => {});

  return { take, can: () => !!twin() };
}
