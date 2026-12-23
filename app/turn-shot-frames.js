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
/** Прихована для сторожа: кадр картинки (`data-turn-shot`) чи тримач (`data-turn-hold`). */
const isHidden = (el) => el?.dataset?.turnShot !== undefined || el?.dataset?.turnHold !== undefined;
/** Рамка оболонки з доступним документом — чи `null`: чужу не читаємо. */
const inner = (el) => { try { return el.contentDocument || null; } catch { return null; } };
/** Те, про перехід фокуса В що судити не можна: усе, що не рамка з читаним документом (зокрема панель модуля — пісочниця, жестів у ній не чути);
 *  рамка, на якій клацнули у вбудоване (того кліку не чути); сторінка, що вантажиться чи щойно змінилась і фокусує своє поле сама. Вік документа —
 *  від його переходу. */
const unjudged = (el) => {
  const doc = inner(el);
  if (!doc) return true;
  const own = focused(doc);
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
 * Сторож набору: поки знімається картинка (і ще `TAIL_MS` після неї), дивиться щотику, чи не забрано в дизайнера фокус. Приховане — кожна рамка з
 * `data-turn-shot` і господар тримача (сам тримач живе й без сторожа). Атрибут `inert` цього не тримає (`window.focus()`, вкладена рамка,
 * `parent.focus()`), а подій замало, тож це опитування. Крадіжок три:
 *  1. фокус у прихованій рамці — певна;
 *  2. був у видимій рамці (вона на місці й не перезавантажена), а тепер на `body` оболонки, і не було жесту, що це вміє: жесту у вікні самої оболонки чи
 *     клавіші будь-де. `pointerdown` у видимій рамці цього не вміє, а пізніший за такий жест ще й скасовує його;
 *  3. був на елементі оболонки, а тепер у видимій рамці, і не було жодного жесту. Рамки з `unjudged` тут не судять, тож сторінка, що цілить у панель
 *     модуля (`parent.frames[i].focus()`), не ловиться.
 * Друга й третя — здогад. Жест свіжий `GESTURE_MS`, або довше, якщо сторож його ще не бачив. Решта переміщень — власні дизайнера чи оболонки.
 * «Місце» — де фокус був востаннє (не `body`); клік у видиму рамку, за яким фокус туди дійшов, стає місцем одразу, не чекаючи тика.
 * Спіймавши, кличе `caught(certain)` і повертає фокус на місце. Не вернувся (сховане, вимкнене, нема) — місце забуто, і крадіжка не повторюється.
 * → `{look, linger(ms), stay, live}`: поглянути зараз; останню рамку прибрано — дивитись ще `ms`, поглянути востаннє й скінчити; нова картинка тим самим
 * сторожем; чи ще дивиться.
 */
export function watchFocus(win, { caught, now = () => win.performance.now() }) {
  const { document } = win;
  const heard = new Map();                                      // документ → вікно, на якому його слухають, і самі слухачі
  let place = null, clicked = null;
  let intoFrame = -Infinity, toBody = -Infinity;                // коли був жест, що виправдовує правило 3, і той, що виправдовує правило 2
  let looked = -Infinity, before = -Infinity;                   // останній погляд і попередній
  let timer = 0, ending = 0, ended = false;

  /* Жести чують на вікні, у фазі перехоплення: раніше за обробники прототипу, що могли б їх спинити. */
  const shellGesture = (e) => { if (gestureKey(e)) intoFrame = toBody = now(); };
  const frameListeners = (el, doc) => ({
    pointerdown: () => { intoFrame = now(); toBody = -Infinity; clicked = { doc, at: intoFrame }; },
    keydown: (e) => {
      if (!gestureKey(e)) return;
      intoFrame = now();
      if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey) toBody = intoFrame;     // пробіл у рамці лише натискає
    },
    focus: () => { if (clicked?.doc === doc && now() - clicked.at <= GESTURE_MS) place = { el, doc, inside: focused(doc) }; },
  });
  /* Видима рамка перезавантажується, коли агент пише: новий документ дістає слухачів тим самим тиком. Ключ — документ: вікно рамки після
   * перезавантаження те саме на вигляд, але без слухачів. */
  const listen = () => {
    for (const el of [null, ...[...document.querySelectorAll('iframe')].filter((f) => !isHidden(f))]) {
      const doc = el ? inner(el) : document;
      const at = el ? doc?.defaultView : win;
      if (!at || heard.has(doc)) continue;
      const on = el ? frameListeners(el, doc) : { pointerdown: shellGesture, keydown: shellGesture };
      heard.set(doc, [at, on]);
      for (const [type, f] of Object.entries(on)) at.addEventListener(type, f, true);
    }
  };

  const placeOf = (el) => {
    const doc = el.tagName === 'IFRAME' ? inner(el) : null;
    return { el, doc, inside: doc ? focused(doc) : null };
  };
  /** `'sure'`, `'guess'` чи `''`: що означає фокус на `cur`. */
  const theft = (cur) => {
    if (isHidden(cur)) return 'sure';
    if (!place?.el.isConnected) return '';
    /* Новіший за попередній погляд — свіжий, хоч і старший за межу: потік був зайнятий (повільний `mousedown` прототипу, завантажена машина). */
    const fresh = (at) => now() - at <= GESTURE_MS || at > before;
    if (place.el.tagName === 'IFRAME') return cur === document.body && !fresh(toBody) && inner(place.el) === place.doc ? 'guess' : '';   // `parent.focus()`
    return !fresh(intoFrame) && !unjudged(cur) ? 'guess' : '';                                                           // `parent.frames[i].focus()`
  };
  /** Повернути фокус на місце. → чи вернувся. */
  const giveBack = () => {
    if (!place) return false;
    const { el, inside } = place;
    el.focus({ preventScroll: true });
    if (el.tagName === 'IFRAME') {
      el.contentWindow?.focus();
      inside?.blur?.();
      inside?.focus?.({ preventScroll: true });
    }
    return document.activeElement === el;
  };
  const look = () => {
    if (ended) return;
    listen();
    before = looked;
    looked = now();
    if (!document.hasFocus()) return;                           // інший застосунок чи вікно: судити нема про що
    const cur = document.activeElement;
    const why = theft(cur);
    if (why) {
      caught(why === 'sure');
      if (!giveBack()) {
        place = null;
        if (isHidden(cur)) cur.blur?.();                        // вертати нема куди: хоч забрати з прихованої
      }
    } else place = cur && cur !== document.body ? placeOf(cur) : null;        // сам пішов на `body`: вертати нема куди
  };
  const end = () => {
    ended = true;
    win.clearInterval(timer);
    for (const [at, on] of heard.values()) for (const [type, f] of Object.entries(on)) at.removeEventListener(type, f, true);
    heard.clear();
  };
  const stay = () => win.clearTimeout(ending);

  look();
  timer = win.setInterval(look, WATCH_MS);
  return {
    look,
    stay,
    live: () => !ended,
    linger: (ms) => { ending = win.setTimeout(() => { look(); end(); }, ms); },
  };
}

const STYLE = 'position:fixed;left:0;top:0;border:0;filter:opacity(0);pointer-events:none;z-index:-2147483647';

export function createShotFrames({ win, locks = win.navigator.locks, nonce = () => win.crypto.randomUUID(), lockMs = LOCK_MS, now }) {
  const { document } = win;
  const stolen = new Set();                                    // сторінки, що забирали набір: у цьому вікні картинок для них більше нема
  const suspected = new Set();                                 // сторінки з однією здогаданою крадіжкою: друга — і вони на списку
  const blame = (page, certain) => { if (certain || suspected.has(page)) stolen.add(page); else suspected.add(page); };
  /* Один сторож на картинку, від першої кімнати до `TAIL_MS` після останньої рамки; наступна, почата за цей час, бере того самого. Що означає спіймана
   * крадіжка, залежить від того, хто там: живий кадр сторінки (`accuse` — його) — картинки нема й сторінку винять; щойно прибраний — здогад проти
   * сторінки; лише кімната (`accuse === null`) — фокус вернути, і все. Кожна сторінка відповідає раз. */
  let watch = null, accuse = null, tail = 0;
  const caught = (certain) => { const act = accuse; accuse = null; act?.(certain); };
  const watching = async (job) => {
    if (watch?.live()) watch.stay(); else watch = watchFocus(win, { now, caught });
    try { return await job(); } finally { watch.linger(TAIL_MS); }
  };
  const twin = () => (win.location.hostname === 'localhost' ? `http://127.0.0.1:${win.location.port}` : '');
  /* Канвас, відкритий на `127.0.0.1`, забирає мітку кімнати: без розділення сховищ це те саме сховище, і тепер воно не тільки її. */
  if (win.location.hostname === '127.0.0.1') win.indexedDB?.deleteDatabase(ROOM_MARK);

  /** Невидима рамка без кліків, фокуса й діалогів; `mark` — ключ `dataset`, яким її впізнають. */
  const unseen = () => {
    const el = document.createElement('iframe');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    el.setAttribute('allow', "autoplay 'none'");
    el.setAttribute('inert', '');
    el.tabIndex = -1;
    return el;
  };
  /* Тримач: Chromium забирає фокус у видимій рамці щоразу, коли вантажиться рамка іншого імені, а процесу для цього імені ще немає. Порожня рамка, жива
   * стільки ж, скільки вікно, тримає процес. Ставиться на старті оболонки, доки у видимій рамці нема куди клацати; не стала — перша картинка як без
   * нього, повторів нема. */
  /* Живе в ЗАКРИТОМУ тіньовому корені нашого елемента: такої рамки нема серед дочірніх навігацій документа (`parent.frames`, `length`, імена), тож
   * сторінка знімка її не бачить. Мітка й `inert` — на господарі: саме його називає `document.activeElement`, коли фокус усередині. Друге завантаження
   * означає, що рамку кудись перевели: геть, на її місце свіжа — але не більш як тричі. */
  function hold() {
    if (!twin()) return;
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('inert', '');
    host.dataset.turnHold = '';
    host.style.cssText = STYLE;
    const root = host.attachShadow({ mode: 'closed' });
    let spare = 3;
    const put = () => {
      const frame = unseen();
      let loads = 0;
      frame.addEventListener('load', () => { loads += 1; if (loads === 2) { frame.remove(); if (spare-- > 0) put(); } });
      frame.style.cssText = STYLE;
      frame.src = `${twin()}/app/shot-hold.html`;
      root.appendChild(frame);
    };
    put();
    document.body.appendChild(host);
  }
  hold();                                                    // КОЛИ ставити тримач — лише цей рядок

  /** Рамка з іншого імені, живе, доки йде `job(ask)`. `ask(match, ms, send)` чекає повідомлення від САМЕ цієї рамки з її походження; `send(post)`
   *  викликається одразу після підписки. Друге завантаження — сторінка пішла на документ без нашого водія. */
  async function inFrame(path, { width = 10, height = 10, name = '', watched = false }, job) {
    const origin = twin();
    const el = unseen();
    el.dataset.turnShot = '';
    if (name) el.name = name;
    el.style.cssText = `${STYLE};width:${width}px;height:${height}px`;
    let waiting = null, loads = 0, left = '';        // `left` — чому від рамки вже нема чого чекати: пішла на інший документ чи забрала набір
    const heard = (e) => {
      if (!waiting || e.source !== el.contentWindow || e.origin !== origin) return;
      if (waiting.match(e.data)) { const { resolve } = waiting; waiting = null; resolve(e.data); }
    };
    el.addEventListener('load', () => {
      loads += 1;
      if (loads > 1) { left = 'gone'; waiting?.reject(new Error(left)); }
    });
    win.addEventListener('message', heard);
    const ask = (match, ms, send) => new Promise((resolve, reject) => {
      if (left) { reject(new Error(left)); return; }
      const timer = win.setTimeout(() => { waiting = null; reject(new Error('time')); }, Math.max(0, ms));
      waiting = { match, resolve: (v) => { win.clearTimeout(timer); resolve(v); }, reject: (err) => { win.clearTimeout(timer); waiting = null; reject(err); } };
      send?.((message) => el.contentWindow.postMessage(message, origin));
    });
    el.src = origin + path;
    let mine = null;
    if (watched) { watch.look(); win.clearTimeout(tail); }       // останній погляд за попередню сторінку, поки відповідає ще вона
    document.body.appendChild(el);
    if (watched) {
      accuse = mine = (certain) => { el.remove(); blame(pageOf(path), certain); left = 'focus'; waiting?.reject(new Error(left)); };
      watch.look();                                              // з чим кадр застав набір: він може скінчитись раніше за тік
    }
    try {
      return await job(ask);
    } finally {
      win.removeEventListener('message', heard);
      el.remove();
      if (mine && accuse === mine) {                               // крадіжка тепер картинки не псує: вона вже знята, а сторінці — здогад
        accuse = () => blame(pageOf(path), false);
        tail = win.setTimeout(() => { watch.look(); accuse = null; }, TAIL_MS);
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
