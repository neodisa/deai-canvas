/* Коли й що знімати для картки «Що змінилось» (C2). Обидві картинки беруться з ЧИСТОГО прихованого кадру на іншому імені сервера, не з рамки на
 * екрані: дизайнер її прокручує, відкриває меню, крутить тюнер. Картинка належить відбитку: знята лише тоді, коли відбиток ітерації той самий до
 * кадру й після ПЕРШОГО погляду водія (він тільки росте, тож такий самий був і під час завантаження); далі кадр лише порівнює вже завантажене.
 * Без власного DOM канваса: сторінку на екрані, кадр, мережу й годинник дають аргументи. Незавершені пари живуть лише в памʼяті вікна, що відправило
 * хід: у знімку сховищ може бути вхід. */
import { NEVER } from './shot-wire.js';
import { marksOf, textAnchor, themeOf } from './turn-picture.js';

/** Усе, що триває один кадр сторінки: заповнення сховища, завантаження, очікування, що стане, і знімки; і так само — запит відбитка. */
export const LIFE_MS = 20000;
/** Журнал ходу, збережене «було», запис картинки: довше не чекаємо, щоб один завислий запит не спинив усі пари. */
export const CALL_MS = 10000;
export const TRIES = 3;
export const KEPT = 20;
export const MAX_AGE_MS = 6 * 3600 * 1000;
/** Сховища й cookie разом, у знаках: більше — картки нема. */
export const SNAPSHOT_MAX = 2 * 1024 * 1024;
const HOPELESS = ['stale', 'not-found', 'no-chat', 'bad-request', 'too-large'];
/** Сервер відповів на відбиток ітерації відмовою (4xx): ні її, ні задачі вже нема, і чекати нема чого. */
const REFUSED = Symbol('refused');

/** Шлях чистої копії сторінки, що в рамці: той самий шлях, запит і хеш, без шару й інспектора (`bare=1`), з водієм кадру (`shot=1`), із задачею в
 *  префіксі. Не `/commented` (прототип переписав адресу, сирий файл) — `null`: таку сторінку заново не відкрити. */
export function pictureAddress(location, task) {
  if (!location.pathname.endsWith('/commented')) return null;
  const q = new URLSearchParams(location.search);
  q.delete('host');
  q.set('bare', '1');
  q.set('shot', '1');
  return `/t/${encodeURIComponent(task)}/commented?${q}${location.hash || ''}`;
}

/** Стан флоу й хеш тієї адреси: «Показати на макеті» веде саме в них. */
export function pictureState(location) {
  const q = new URLSearchParams(location.search);
  for (const k of ['it', 'page', 'host', 'bare', 'shot', 'ch']) q.delete(k);
  return { state: [...q].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&'), hash: location.hash || '' };
}

/** Що сторінка прочитала б зі сховищ і cookie ЦІЄЇ миті; `null` — завелике. */
export function takeSnapshot(win) {
  let size = 0;
  const read = (name) => {
    const out = [];
    try {
      const store = win[name];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i), v = store.getItem(k);
        size += k.length + v.length;
        out.push([k, v]);
      }
    } catch { /* сховище заборонене: сторінка його теж не прочитала б */ }
    return out;
  };
  const local = read('localStorage'), session = read('sessionStorage');
  let cookie = '';
  try { cookie = String(win.document.cookie || ''); } catch { /* так само */ }
  return size + cookie.length > SNAPSHOT_MAX ? null : { local, session, cookie };
}

/** Сервер не відповів на запитання (відбиток, журнал ходу, збережене «було»): це не промах пари, спитаємо ще. */
const LOST = Symbol('lost');

/** Обіцянка, але не довше за `ms`. */
const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('life')), Math.max(0, ms));
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

/**
 * `page()` → `{space, task, it, page, win}` сторінки на екрані або `null` · `frames` — `{take, can}` (`turn-shot-frames.js`) ·
 * `stamp(entry)` → відбиток ітерації з сервера · `turnStamps(entry)` → `{start, end}` · `post(entry, body)` · `pictureData(entry)` → збережене «було» ·
 * `space()` · `report(n)` · `visible()`.
 */
export function createTurnShot({ page, frames, stamp, turnStamps, post, pictureData, space = () => null, report = () => {}, visible = () => true,
  now = () => Date.now(), seed = () => Math.floor(Math.random() * 4294967296), life = LIFE_MS, call = CALL_MS }) {
  let entries = [];
  const save = () => { entries = entries.slice(-KEPT); report(entries.length); };
  const drop = (e) => { entries = entries.filter((x) => x !== e); save(); };
  const fail = (e) => { e.fails += 1; if (e.fails >= TRIES) drop(e); else save(); };
  /** Пара, якій не відповіли, стає в кінець: вона не тримає решту. */
  const later = (e) => { entries = [...entries.filter((x) => x !== e), e]; };
  const taking = new Set();                                    // ходи, чиє «було» ще знімається
  let lane = Promise.resolve(), busy = false, befores = 0;     // `befores` — «було», що ще знімаються: вони йдуть перед «стало», яке не почалось
  /** Прихований кадр — один за раз. */
  const inLane = (job) => { const out = lane.then(job, job); lane = out.catch(() => {}); return out; };

  /** Одна картинка з чистого кадру. `want` — відбиток, якому вона мусить належати (`null` — будь-який, але сталий).
   *  → відповідь кадру з `stamp` · `{never}` — цій парі вже не бути · `{miss}` — не вийшло цього разу · `{lost}` — сервер не сказав відбиток. */
  async function shoot(e, job, want) {
    const ask = () => within(stamp(e), life).catch((err) => (err?.status >= 400 && err.status < 500 ? REFUSED : LOST));
    const first = await ask();
    if (first === LOST) return { lost: true };
    if (first === REFUSED) return { never: 'stamp' };
    if (typeof first !== 'number') return { miss: true };
    if (want !== null && first !== want) return { never: 'stamp' };
    const { local, session, cookie } = e.snapshot;
    let seen = null;                                             // відбиток у мить останнього погляду, що відрізнявся: короткий хід пише вже під час другого
    const got = await frames.take({ path: e.address, width: e.width, height: e.height, boot: { seed: e.seed, at: e.at, cookie }, snapshot: { local, session },
      job: { ...job, want: { width: e.width, height: e.height, dpr: e.dpr, theme: e.theme } },
      looked: () => { seen = ask(); } }, life);
    if (got.miss) return NEVER.includes(got.miss) ? { never: got.miss } : { miss: true };
    const last = await (seen || ask());
    if (last === LOST) return { lost: true };
    if (last !== first) return { never: 'stamp' };
    return { ...got, stamp: first };
  }

  const takeBefore = (e) => inLane(() => shoot(e, { side: 'before', chains: e.marks.chains, text: e.marks.text }, null));

  /** «Було» знімається один раз: пізніше сторінка вже інша, тож невдача — пари нема. */
  async function keep(e, job) {
    taking.add(e.turn);
    try {
      const r = await job;
      if (!entries.includes(e)) return;
      if (r.never || r.miss || r.lost) return drop(e);
      await within(post(e, { chat: e.chat, turn: e.turn, side: 'before', dataUrl: r.full }), call);
      e.stamp = r.stamp;
      e.before = { box: r.box, rel: r.rel, chain: r.chain, inside: r.inside, resources: r.resources };
      save();
    } catch {
      drop(e);
    } finally { taking.delete(e.turn); }
  }

  /** Мітки пінів (чи першого тексту, коли пінів нема). Починаються тут же, у мить відправки, а доходять згодом: відправка їх не чекає. Посилання
   *  на елементи живуть лише тут. → `{ marks, taken }`: `taken` — причина, чому картки не буде, або порожньо. */
  function takeMarks(els, text, win, fingerprint) {
    const marks = { chains: [], text: [] };
    const taken = marksOf(text ? [text] : els, win, fingerprint).then((m) => {
      if (m.why) return m.why;
      if (text) marks.text = m.chains[0]; else marks.chains = m.chains;
      return '';
    }, () => 'marks');
    return { marks, taken };
  }

  /** Те, що треба запамʼятати про сторінку в мить відправки (синхронно: пізніше вона вже інша). */
  function readSpec(ids) {
    const p = frames.can() ? page() : null;
    const layer = p?.win.CommentLayer;
    if (!layer?._algo) return null;
    const { win } = p;
    const address = pictureAddress(win.location, p.task);
    const snapshot = address ? takeSnapshot(win) : null;
    if (!snapshot) return null;
    const els = (layer.comments || []).filter((c) => ids.includes(c.id) && c._el?.isConnected).map((c) => c._el);
    const text = els.length ? null : textAnchor(win);
    return { space: p.space, task: p.task, it: p.it, page: p.page, address, snapshot, ...pictureState(win.location), seed: seed(), at: Math.floor(now() / 1000) * 1000,
      width: win.innerWidth, height: win.innerHeight, dpr: win.devicePixelRatio, theme: themeOf(win),
      ...takeMarks(els, text, win, layer._algo.fingerprint) };
  }

  /** Відправка пішла: `ids` — піни пачки. Повертає те, чим її завершити; саму відправку ніщо тут не чекає. */
  function sending(ids) {
    let spec = null;
    try { spec = readSpec([...ids]); } catch { spec = null; }        // картинка ніколи не ламає відправку
    /* Без сторінки («Огляд», «Задачі») нової пари нема, але наявна все одно переїжджає за злитим повідомленням. */
    let job = null, answer = () => {};
    if (spec) {
      befores += 1;
      /* «Було» береться, коли відповідь відправки сказала, що пари в цього ходу ще нема: десять повідомлень в один хід черги — одна картинка.
       * Відповіді нема за межу — беремо й так. */
      const wanted = new Promise((done) => { answer = done; });
      job = within(wanted, call).catch(() => true)
        .then((yes) => (yes ? spec.taken.then((why) => (why ? { never: why } : takeBefore(spec))) : null))
        .catch(() => ({ miss: true }));
      job.then(() => { befores -= 1; });
    }
    return {
      sent(turn, chat) {
        if (!turn?.id) { answer(false); return Promise.resolve(); }
        const held = entries.find((e) => e.turn === turn.id);                  // друге повідомлення в той самий хід черги: пара вже є
        answer(!held);
        if (held) { if (chat) held.chat = chat; save(); return Promise.resolve(); }   // злите в іншу розмову — пара за нею
        if (!spec) return Promise.resolve();
        const e = { ...spec, turn: turn.id, chat, stamp: null, before: null, end: null, fails: 0 };
        entries.push(e);
        save();
        return keep(e, job);
      },
    };
  }

  /** Віддача однієї картки. Картинка — лише коли її пін на сторінці, відкритій у ЦЬОМУ вікні: інакше якорем став би перший-ліпший текст деінде.
   *  → `{sent(turn, chat)}`, як у `sending`; `sent(null)` забуває підготовлене «було». */
  function sendingCard(pinId) {
    let here = false;
    try { here = !!page()?.win.CommentLayer?.comments?.some((c) => c.id === pinId && c._el?.isConnected); } catch { here = false; }
    return here ? sending([pinId]) : { sent: () => Promise.resolve() };
  }

  /** Хід знято з черги: пара зі знімком сховищ не чекає своїх шести годин. */
  function cancelled(turn) {
    const e = entries.find((x) => x.turn === turn);
    if (e) drop(e);
  }

  /** Старт і кінець ходу — з журналу розмови ХОДУ, хоч би яка розмова була на екрані. */
  async function learn(e) {
    const said = await within(turnStamps(e), call);
    if (!said?.start) return;                                    // хід ще в черзі
    const start = said.start[e.it];
    const end = said.end ? said.end[e.it] : null;
    /* Сторінку змінив хтось раніше, ніж хід почався (попередній хід черги), або хід не змінив цієї ітерації — картки нема. */
    if (start !== e.stamp || end === undefined || end === start) return drop(e);
    e.end = end;
    save();
  }

  /** Не більше одного кадру «стало» за виклик. */
  async function tick() {
    if (busy || !entries.length || !visible()) return;
    busy = true;
    let e = null;
    try {
      for (e of [...entries]) {
        if (now() - e.at > MAX_AGE_MS || (space() !== null && e.space !== space())) { drop(e); continue; }      // прострочена чи з іншого простору
        if (e.end !== null || taking.has(e.turn)) continue;
        /* «Нема такої розмови чи ходу» кінчає пару; мовчання сервера — ні, її кінчить вік. */
        try { await learn(e); } catch (err) { if (HOPELESS.includes(err?.code)) drop(e); }
      }
      e = entries.find((x) => !taking.has(x.turn) && x.end !== null);
      if (!e) return;
      const prior = await within(pictureData(e), call).catch((err) => { if (HOPELESS.includes(err?.code)) throw err; return LOST; });
      if (prior === LOST) return later(e);
      if (befores) return;                                       // нова відправка: її «було» важливіше, «стало» почекає наступного виклику
      const r = await inLane(() => shoot(e, { side: 'after', before: e.before, prior, resources: e.before.resources }, e.end));
      if (r.never) return drop(e);                               // зокрема `same`: ця ділянка не змінилась
      if (r.lost) return later(e);
      if (r.miss) return fail(e);
      await within(post(e, { chat: e.chat, turn: e.turn, side: 'after', dataUrl: r.full,
        meta: { it: e.it, page: e.page, theme: e.theme, width: e.width, before: e.stamp, after: e.end, pins: e.before.inside, box: r.box, selector: r.selector, state: e.state, hash: e.hash } }), call);
      drop(e);
    } catch (err) {
      if (e && entries.includes(e)) { if (HOPELESS.includes(err?.code)) drop(e); else fail(e); }
    } finally { busy = false; }
  }

  return { sending, sendingCard, cancelled, tick };
}
