/**
 * Коментарі на «Огляді» (T-45) — склейка оболонки з comment-layer у режимі
 * «полотно» (`init({anchors})`).
 *
 * Межа та сама, що в Claude Design: оболонка дає координати й камеру,
 * коментатор малює піни й форму; панель — оболонки (0.26.0, `env.host`).
 * Уся математика — в `overview-pins.js` (чиста, під юнітами); тут лише стан,
 * мережа й життєвий цикл інстансу.
 *
 * Звідки точка піна: геометрія кадру (`/shot-geo`), яку зняв ЗАТВОР у тій самій
 * розкладці, що дала пікселі (`bin/shots-geo.mjs`), і `findMatchIn` — той самий
 * алгоритм, що `findMatch` у живому виді. Прихованої копії сторінки тут немає
 * свідомо: вона не повторила б стану затвора, а важкий документ у головному
 * потоці смикав би панораму.
 */
import { HEAD } from "./canvas-geom.js";
import { t } from "./i18n.js";
import { stateQuery } from "./flow-model.js";
import { cardAt, hitElement, layoutPins, pinWorld, revealCam, revealPlan, targetFor } from "./overview-pins.js";

const ENRICH_MS = 8000;       // стеля збагачення — та сама, що в comment-layer на скриншот
const MAX_OUTER_HTML = 6000;  // як `context-bundle.js`: рядок у Supabase не росте
const SHOT_MAX_W = 360;       // як скриншот DOM-режиму
const GEO_WAIT_MS = 4000;     // `composeAt`: скільки чекати геометрію кадру, перш ніж здатись («nogeo»)
const GEO_RETRY_MS = 5000;    // мережевий збій геометрії — повтор, а не вирок «поза кадром»

const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const normText = (s) => (s || "").replace(/\s+/g, " ").trim();

/** Елемент за шляхом відбитка (`['div[0]','p[2]']` — тег і індекс серед
 *  братів з тим самим тегом, від body), рівно як `tagPath` його рахує. */
function byPath(root, path) {
  let n = root;
  for (const seg of path || []) {
    const m = /^([a-z0-9-]+)\[(\d+)\]$/i.exec(seg);
    if (!m || !n) return null;
    const sibs = [...n.children].filter((c) => c.tagName.toLowerCase() === m[1]);
    n = sibs[Number(m[2])] || null;
  }
  return n === root ? null : n;
}

function loadScript(src) {
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => no(new Error(t('errScriptLoad', src)));
    document.head.appendChild(s);
  });
}

/**
 * Помилка відповіді `/api/comment-config`: статус і `code` із JSON-тіла центральної відповіді сервера
 * (`{ok:false, code, error}`, наприклад `module-error` чи `bad-settings`) — «comment-config 502» без причини людині
 * нічого не каже. Показуємо лише `code` (короткий ідентифікатор), а не `error`: текст відповіді йде в тост, і він не
 * мусить розповідати більше, ніж потрібно. Тіло не JSON чи без `code` — лише статус.
 */
async function configError(res) {
  let code = null;
  try {
    const body = await res.json();
    if (body && typeof body.code === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.code)) code = body.code;
  } catch { /* не JSON — лишається статус */ }
  return new Error(t("errCommentConfig", res.status, code));
}

/** Пауза до повтору командної частини «Огляду», що не піднялась (5xx конфігурації, адаптер не завантажився, сервіс
 *  мовчав): повтор — лише при ПОВЕРНЕННІ в «Огляд» (`enter()` після `leave()`), не частіше за цей строк. Перебудова
 *  полотна (`rebuild()`, на кожен кадр) повтору не викликає: вона знищила б живий шар разом із відкритою формою піна. Тест підставляє свій строк через `env.teamRetryMs`, годинник — через `env.now`. */
const TEAM_RETRY_MS = 60000;

/** id модуля → фабрика його адаптера (`window.DeaiComments`, захоплена ОДРАЗУ після завантаження його файлів). */
const FACTORIES = new Map();

/**
 * Сховище командного каналу МОДУЛЯ для відповіді `/api/comment-config?ch=project` із полем `module` (2b-2): файли
 * адаптера (`cfg.client`, кореневі адреси) вантажаться ПО ПОРЯДКУ — кожен чекаємо, бо наступний може спиратись на
 * попередній (бібліотека, потім адаптер) — без дублів у списку; далі `DeaiComments.create({...config, channel, onChange})`.
 *
 * ⛔ Фабрику кешуємо ЗА МОДУЛЕМ, а не лишаємо в глобалі: адаптер кожного модуля пише в той самий
 * `window.DeaiComments`, тож після двох модулів по черзі (перемикання просторів) повернення до першого взяло б чужу
 * фабрику — командні коментарі пішли б у чужий сервіс. І перед завантаженням глобал скидається: адаптер, що фабрики не
 * зареєстрував, не повинен підхопити залишок попереднього модуля.
 *
 * `channel` і `onChange` — ядра: модуль не перекриє їх ключами свого `config`. `onChange` порожній: шар коментатора живе
 * через `store.subscribe`. Невдача (файл не завантажився, фабрики нема, `create` кинув) — виняток викликачу; нічого не
 * кешується, тож наступний вхід в «Огляд» спробує знову, а сам «Огляд» без пінів працює. У «Огляді» командна
 * частина, що не піднялась, повторюється лише при поверненні в «Огляд» і лише після паузи `TEAM_RETRY_MS` (див. `ensure()`).
 * @param cfg {{module: string, client?: string[], config?: object, channel: string}}
 */
export async function moduleStore(cfg, { load = loadScript, win = window, factories = FACTORIES } = {}) {
  let factory = factories.get(cfg.module);
  if (!factory) {
    // Присвоєння, а не `delete`: глобал, оголошений `var` (скрипт адаптера), нескидаємий — у строгому режимі модуля
    // `delete` кинув би TypeError замість скидання.
    win.DeaiComments = undefined;
    for (const src of new Set(Array.isArray(cfg.client) ? cfg.client : [])) await load(src);
    factory = win.DeaiComments;
    if (!factory || typeof factory.create !== "function") throw new Error(t("errCommentsAdapter"));
    factories.set(cfg.module, factory);
  }
  const store = factory.create({ ...(cfg.config || {}), channel: cfg.channel, onChange: () => {} });
  // Контракт сховища: `load` і `save` обовʼязкові (сторінка робочого місця перевіряє те саме й показує банер). Без них
  // коментатор піднявся б «мертвим» — пін ставиться, а зберегти його нікуди. Створене сховище закриваємо (воно могло
  // відкрити опитування чи сокет) і відмовляємо помилкою (`errCommentsStore`) тим самим шляхом, що й «фабрики нема»:
  // виняток викликачу, нічого не кешується, наступний вхід пробує знову.
  if (!store || typeof store.load !== "function" || typeof store.save !== "function") {
    closeQuietly(store);
    throw new Error(t("errCommentsStore"));
  }
  return store;
}

/** Закрити сховище, якщо воно вміє (`close` необовʼязковий у контракті). Збій закриття не має заступити причину,
 *  заради якої закриваємо, тож тут він проковтується. */
function closeQuietly(store) {
  try { if (store && typeof store.close === "function") store.close(); }
  catch { /* закриття — найкраще зусилля */ }
}

/** Закрите сховище, що ніхто вже не чекає, може відхилити `ready` пізніше — без обробника це необроблена відмова. */
function silence(store) {
  try { Promise.resolve(store && store.ready).catch(() => {}); } catch { /* немає що гасити */ }
}

/**
 * @param env {{
 *   canvasEl: Element, cam: () => {x,y,scale}, cards: () => Array, cardW: () => number,
 *   picked: () => string|null, channel: () => 'dual'|'local',
 *   frameKeyOf: (card) => string, shotOf: (card) => object|null,
 *   camTo: (target) => void, focusCard: (card) => void,
 *   audiences: () => Array, fail: (err) => void,
 *   host?: {rightInset?, onReady, onChange, onSelect, onMode},
 *   // Гачки для ІНШОГО полотна (флоу); без них — рівно «Огляд»:
 *   via?: string,                       // `meta.via` нового піна ("overview")
 *   bodySel?: string,                   // що має бути під курсором (".cv-card-body")
 *   imgOf?: (card) => Element|null,     // зображення кадру для скриншота-вирізу
 *   head?: number,                      // висота голови над кадром (HEAD)
 *   cardsAt?: (t) => Array,             // розкладка при t=1 для польоту до піна
 *   onCluster?: (card) => void,         // клік по лічильнику: оболонка вирішує панель
 *   unfold?: (card) => Promise,         // розгорнути довгу сторінку, коли пін нижче згину
 *   geoWaitMs?: number,                 // стеля очікування геометрії в `composeAt` (4000)
 * }} env
 */
export function overviewComments(env) {
  let cl = null;        // інстанс comment-layer (`CommentLayer.create()`)
  let builtAt = 0;      // коли піднято поточний інстанс (для паузи повтору командної частини)
  let cfgKey = null;    // `<ітерація>|<канал>` — під яким він піднятий
  let active = false;   // «Огляд» на екрані
  let view = null;      // габарит полотна в екранних координатах
  let iterNum = null;   // тег ітерації каналу (`cfg.version`) — для тегу версії нового піна
  const subs = [];
  let inflight = null;  // ensure() у дорозі — другий виклик чекає ЙОГО, а не піднімає свій інстанс
  /* «Епоха» запусків: `invalidate()` збільшує її. Запуск, що стартував у попередній епосі, застарів, навіть коли його
     ключ «ітерація|канал» збігається з поточним — модулі змінились, а ключ про це не знає. */
  let epoch = 0;
  /** fkey → { sha, els } | 'loading'. `sha` — версія КАДРУ: перезняли кадр —
   *  геометрія під ним інша, і стара мусить піти разом зі старим знімком.
   *  `els: null` — невдача САМЕ для цієї версії: не смикаємо сервер щокадру, але
   *  перезнятий кадр (інший `sha`) спробує знову. */
  const geo = new Map();
  /** pin → Map(`fkey|sha` → запис геометрії|null) — ЯКИЙ елемент, без позиції
   *  кадру: точка з нього рахується щоразу (арифметика), тож перетягування вузла
   *  флоу не плодить записів (ревʼю T-45, D6). WeakMap по ОБʼЄКТУ піна: нові
   *  обʼєкти сховища скидають кеш самі. */
  const entryCache = new WeakMap();

  const headOf = () => (env.head ?? HEAD);
  const measure = () => {
    const r = env.canvasEl.getBoundingClientRect();
    view = { left: r.left, top: r.top, w: r.width, h: r.height };
  };
  const tick = () => { if (active) for (const fn of subs) fn(); };
  addEventListener("resize", () => { if (active) { measure(); tick(); } });

  /**
   * Геометрія кадру: `{sha, els}` — є; `undefined` — ЩЕ не знаємо (їде, або кадр
   * знято до T-45 і він чекає тихої перезйомки); `null` — ВІДОМО, що нема (кадру
   * нема, затвор не зміг — `geoProblem`, сервер відмовив). Різниця несуча:
   * «невідомо» не рахується ні на кадрі, ні «поза кадром», а «нема» — поза кадром.
   */
  function geoOf(card) {
    const shot = env.shotOf(card);
    /* Кадру ще нема (перший візит — автозйомка T-34 якраз знімає) — це
       «невідомо», не «нема»: інакше до кінця прогону на заглушках блимало
       «поза кадром: 7» (повторне ревʼю, NEW-1). */
    if (!shot) return undefined;
    if (shot.geoProblem) return null;
    if (!shot.geo) return undefined;
    const fkey = env.frameKeyOf(card);
    const g = geo.get(fkey);
    if (g === "loading") return undefined;
    if (g && g.sha === shot.sha) {
      if (g.els) return g;
      // мережа впала — не «нема», а «спробуй пізніше» (NEW-3); 404 — справді нема
      if (!g.retryAt) return null;
      if (Date.now() < g.retryAt) return undefined;
    }
    geo.set(fkey, "loading");
    const it = env.picked();
    fetch(`/shot-geo?it=${encodeURIComponent(it)}&node=${encodeURIComponent(fkey)}`
          + `&v=${encodeURIComponent(shot.sha || "")}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { geo.set(fkey, { sha: shot.sha, els: d && Array.isArray(d.els) ? d.els : null }); tick(); })
      .catch(() => {
        geo.set(fkey, { sha: shot.sha, els: null, retryAt: Date.now() + GEO_RETRY_MS });
        // камера може стояти — повтор мусить прийти сам, а не чекати руху
        setTimeout(tick, GEO_RETRY_MS + 50);
      });
    return undefined;
  }

  /** Світова точка піна: `{x,y}` | `null` (відомо: місця нема) | `undefined` (ще не знаємо). */
  function worldOf(pin, card) {
    const g = geoOf(card);
    if (!g) return g;   // undefined | null — див. geoOf
    let m = entryCache.get(pin);
    if (!m) { m = new Map(); entryCache.set(pin, m); }
    const k = `${env.frameKeyOf(card)}|${g.sha}`;
    if (!m.has(k)) {
      const A = window.CommentLayerAnchor;
      const hit = A.findMatchIn(pin.fp, g.els);
      m.set(k, hit.i >= 0 && hit.score >= A.MATCH_THRESHOLD ? g.els[hit.i] : null);
    }
    const e = m.get(k);
    return e ? pinWorld(card, e, pin.meta && pin.meta.anchor, headOf()) : null;
  }

  const provider = {
    mount: env.canvasEl,
    active: () => active,
    // верх полотна у вікні: панель коментатора не сміє ховати шапку під смугою
    top: () => (view ? view.top : 0),
    subscribe: (fn) => { subs.push(fn); },
    place: (pins) => {
      if (!active || !view) return [];
      const items = layoutPins({ pins, cards: env.cards(), cam: env.cam(), cardW: env.cardW(), view, worldOf });
      for (const it of items) if (it.off) it.label = env.offLabel(it.ids.length);
      return items;
    },
    reveal: (c) => {
      const plan = revealPlan(c, env.cardsAt ? env.cardsAt(1) : env.cards(), worldOf);
      if (!plan) return;
      if (plan.kind === "fly") { env.camTo(revealCam(plan.w, env.cam(), view)); return; }
      if (plan.kind === "unfold" && env.unfold) {
        // Сторінка згорнута, а пін нижче згину: розгорнути РІВНО РАЗ і повторити рішення; не допомогло — кадр.
        Promise.resolve().then(() => env.unfold(plan.card)).then(() => {
          const again = revealPlan(c, env.cardsAt ? env.cardsAt(1) : env.cards(), worldOf);
          if (again && again.kind === "fly") env.camTo(revealCam(again.w, env.cam(), view));
          else env.focusCard(plan.card);
        }, () => env.focusCard(plan.card));
        return;
      }
      // Точки немає (кадр без геометрії чи елемент зник) — летимо хоча б до
      // КАДРУ його сторінки: тиша на клік виглядала б зламаною фічею.
      env.focusCard(plan.card);
    },
    revealKey: (key) => {
      const card = env.cards().find((k) => `k:${k.id}` === key);
      if (card) {
        if (env.onCluster) env.onCluster(card);
        env.focusCard(card);
      }
    },
    // ── етап 2: створення на полотні ──
    hit: (x, y) => {
      if (!active || !view || iterNum == null) return null;
      /* Під курсором мусить бути САМ кадр, а не UI оболонки над ним (смуга,
         панелі, підказка) і не шар коментатора. Без цього кадр, зсунутий під
         смугу, «підсвічувався» крізь неї, а клік по «Макет» ковтався
         композером (ревʼю T-45, D4). */
      const top = document.elementFromPoint(x, y);
      if (!top || !env.canvasEl.contains(top) || !top.closest(env.bodySel ?? ".cv-card-body")) return null;
      const cam = env.cam();
      const wx = (x - view.left - cam.x) / cam.scale, wy = (y - view.top - cam.y) / cam.scale;
      const at = cardAt(env.cards(), wx, wy, env.cardW(), headOf());
      if (!at) return null;
      if (at.card.schema) return null;   // на схемі кадру під курсором нема: це не знімок сторінки
      const g = geoOf(at.card);
      if (!g) return null;   // геометрія ще їде (або кадру без неї) — підсвітки нема, клік хоста
      const i = hitElement(g.els, at.lx, at.ly);
      if (i < 0) return null;
      return targetFor({ card: at.card, e: g.els[i], lx: at.lx, ly: at.ly, cam, view, head: headOf(),
        it: env.picked(), iterNum, channel: env.channel(), canvasW: env.cardW(), origin: location.origin,
        via: env.via ?? "overview" });
    },
    armed: (on) => env.onArmed(on),
    aim: (css) => { if (typeof env.onAim === "function") env.onAim(css); },   // курсор прицілу за адресатом (0.42): необовʼязковий
    enrich: (t) => enrich(t),
    shot: (t) => Promise.resolve(cropShot(t)),
  };

  /**
   * Повний відбиток і HTML елемента з живої bare-сторінки ТІЄЇ Ж ширини. Геометрія
   * несе текст зрізаним (2000) і без `outerHTML`, а Клоду HTML потрібен у
   * контексті. Прихована рамка вантажиться ОДИН раз на коментар і лише поки
   * людина друкує. Елемент шукаємо за шляхом і звіряємо з геометрією: сторінка
   * могла змінитись від кадру — тоді лишаємо відбиток із геометрії (fail-soft).
   */
  function enrich(t) {
    return new Promise((done) => {
      const f = document.createElement("iframe");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = `position:fixed;left:-20000px;top:0;width:${env.cardW()}px;height:900px;`
        + "border:0;visibility:hidden;pointer-events:none";
      let over = false;
      const finish = (v) => { if (over) return; over = true; clearTimeout(timer); f.remove(); done(v); };
      const timer = setTimeout(() => finish(null), ENRICH_MS);
      f.onload = async () => {
        try {
          const body = f.contentWindow.document.body;
          let el = null;
          // SPA домальовується ПІСЛЯ load — чекаємо шлях до ~3с
          for (let i = 0; i < 30 && !el; i += 1) { el = byPath(body, t.fp.path); if (!el) await sleep(100); }
          if (!el) { finish(null); return; }
          const fp = window.CommentLayerAnchor.fingerprint(el, body);
          if (fp.textHash !== t.fp.textHash && fp.structHash !== t.fp.structHash) { finish(null); return; }
          const outer = el.outerHTML || "";
          finish({ fp, htmlSnapshot: {
            outerHTML: outer.length <= MAX_OUTER_HTML ? outer : `${outer.slice(0, MAX_OUTER_HTML)}…[truncated]`,
            text: normText(el.textContent).slice(0, 500) } });
        } catch { finish(null); }
      };
      f.src = `/commented?it=${encodeURIComponent(env.picked())}&page=${encodeURIComponent(t.card.page)}`
        + `&bare=1${stateQuery(t.card.state)}`;
      document.body.appendChild(f);
    });
  }

  /** Скриншот картки — виріз ІЗ САМОГО кадру: пікселі 1:1 з тим, що бачить
   *  людина, без повторного рендеру (html2canvas DOM-режиму тут нема чого рендерити). */
  function cropShot(t) {
    const img = env.imgOf ? env.imgOf(t.card) : t.card.el && t.card.el.querySelector(".cv-card-body img");
    if (!img || !img.complete || !img.naturalWidth) return null;
    const e = t.geo, pad = 16;
    const sx = Math.max(0, e.x - pad), sy = Math.max(0, e.y - pad);
    const sw = Math.min(img.naturalWidth - sx, e.w + pad * 2), sh = Math.min(img.naturalHeight - sy, e.h + pad * 2);
    if (!(sw > 0 && sh > 0)) return null;
    const k = Math.min(1, SHOT_MAX_W / sw);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  }

  const keyNow = () => `${env.picked()}|${env.channel()}`;

  /**
   * Інстанс коментатора під поточні ітерацію й канал. ⛔ Кличуть ДВІЧІ поспіль
   * (`buildCanvas` → `rebuild`, потім `applyMode` → `enter`), і поки перший
   * виклик чекав мережі, `cl` був порожній — другий піднімав ДРУГИЙ інстанс, а
   * старий на перемиканні каналу не знищувався. Осиротілий ловив `C` і писав
   * «Клода» в канал «Команди» (ревʼю T-45, D1). Тепер виклик у дорозі — спільний.
   */
  async function ensure({ retryTeam = false } = {}) {
    if (!env.picked()) return;
    const key = keyNow();
    /* Командна частина лежала (`teamDown`) і пауза минула — ключ вважаємо застарілим: шар перебудується, і обидві
       конфігурації читаються заново. Лише при поверненні в «Огляд» (`retryTeam` ставить тільки `enter()`), без таймера. */
    const nowMs = (env.now || Date.now)();
    const retry = retryTeam && cfgKey === key && cl && !inflight && cl.store && cl.store.teamDown
      && nowMs - builtAt >= (env.teamRetryMs == null ? TEAM_RETRY_MS : env.teamRetryMs);
    if (cfgKey === key && (cl || inflight) && !retry) return inflight;
    if (cl) { cl.destroy(); cl = null; subs.length = 0; }
    cfgKey = key;
    const gen = epoch;
    const run = start(key);
    inflight = run;
    try { await run; }
    catch (e) {
      /* Падіння ЗАСТАРІЛОГО запуску (канал уже перемкнули, чи `invalidate()` змінив епоху) — не наша справа:
         скинути `cfgKey` означало б обнулити поточний запуск, і той тихо
         вийшов би на `cfgKey !== key` без жодного інстансу (NEW-2). */
      if (cfgKey !== key || gen !== epoch) return;
      cfgKey = null;
      throw e;
    } finally { if (inflight === run) inflight = null; }
  }

  async function start(key) {
    /* Перший рядок асинхронної функції виконується синхронно, у виклику з `ensure()`: `gen` — епоха саме цього запуску. */
    const gen = epoch;
    const stale = () => cfgKey !== key || gen !== epoch;
    const [it, ch] = key.split("|");
    const cfgOf = (c) => fetch(`/api/comment-config?ch=${encodeURIComponent(c)}&it=${encodeURIComponent(it)}`)
      .then(async (r) => { if (!r.ok) throw await configError(r); return r.json(); });
    const cfg = await cfgOf("local");
    if (stale()) return;   // поки чекали — перемкнули простір чи ітерацію, або `invalidate()` змінив модулі
    let store;
    const local = window.CommentLayerLocal({ endpoint: cfg.endpoint });
    if (ch === "dual") {
      // Б2 (0.27.0): локальні + командні в одному шарі (те саме `DeaiDualStore`, що в рамці «Макета»). Командне не
      // піднялось (нема постачальника, адаптер не завантажився, сервіс мовчить) — «Огляд» живе на локальних, а
      // причина лежить у `teamDown`; `env.fail` — лише для падіння локальної частини.
      let team = null, why = null;
      try { team = await moduleStore(await cfgOf("project")); }
      catch (e) { why = (e && e.message) || String(e); }
      if (stale()) { closeQuietly(team); closeQuietly(local); silence(local); return; }
      store = window.DeaiDualStore({ local, team, teamDown: why });
    } else {
      store = local;
    }
    try { await store.ready; }
    catch (e) {
      // Сервіс не відповів: сховище вже створене, а шар на ньому не підніметься — закриваємо, інакше його опитування чи
      // realtime-сокет тече, і кожна наступна спроба додає ще один.
      closeQuietly(store);
      throw e;
    }
    if (stale()) { closeQuietly(store); return; }
    if (cl) { cl.destroy(); cl = null; subs.length = 0; }   // друга лінія: інстанс завжди ОДИН
    iterNum = cfg.version;
    builtAt = (env.now || Date.now)();
    // Без команди — одна (локальна, приватна) аудиторія, чипів нема: те саме, що в рамці «Макета» (поправка 4).
    const auds = ch === "dual" ? (store.teamDown ? env.audiences().slice(0, 1) : env.audiences()) : [];
    cl = window.CommentLayer.create().init({
      projectId: cfg.project, storage: store, version: cfg.version, local: ch !== "dual",
      anchors: provider, audiences: auds,
      // особа машини — запасне імʼя автора, коли браузер не показує діалог імені (вбудований)
      defaultUser: cfg.user || null,
      // колбеки панелі оболонки (0.26.0); ручку й панель полотна тримає оболонка
      host: env.host || undefined,
    });
    tick();
  }
  const fail = (e) => env.fail(e);

  return {
    /** Вхід у «Огляд». */
    enter() {
      const back = !active;   // саме ПОВЕРНЕННЯ в «Огляд», а не кожен render() у ньому (NEW-4)
      active = true; measure();
      // Інстанс уже є під цей канал — перечитати: живий вид міг лишити/видалити
      // піни, а локальний адаптер сам не опитує (ревʼю T-45, D2).
      const had = back && cl && cfgKey === keyNow();
      ensure({ retryTeam: back }).catch(fail);
      if (had && cl && cl.store && typeof cl.store.refresh === "function") {
        Promise.resolve(cl.store.refresh()).catch(() => { /* мережа — наступного разу */ });
      }
      tick();
    },
    /** Вихід у живий вид: шар ховається разом із полотном (`#canvas[hidden]`). */
    // Режим коментування не переживає виходу з «Огляду»: у живому виді свій коментатор.
    leave() { active = false; if (cl && cl.commentMode) cl.setCommentMode(false); },
    /** Полотно перебудоване (кадри, розкладка, канал, ітерація). */
    rebuild() { if (!active) return; measure(); ensure().catch(fail); tick(); },
    /** Полотно змінило розмір БЕЗ `resize` вікна (панель оболонки стисла чи розтягла його): перемірити габарит. */
    remeasure() { if (active) { measure(); tick(); } },
    /** Кадр камери. */
    tick,
    /**
     * Модулі змінились (екран «Підключення» ввімкнув, вимкнув чи перенастроїв постачальника коментарів): ключ
     * «ітерація|канал» і живий інстанс більше не кажуть, КУДИ йдуть нові піни — без цього вони йшли б у сервіс, з якого
     * людина щойно пішла, аж до перезавантаження сторінки. Знищуємо шар (його `destroy()` закриває й сховище: опитування
     * старого сервісу припиняється) і забуваємо ключ — наступний `enter()`/`rebuild()` прочитає comment-config заново.
     * `epoch` відсікає запуск, що ще летить: його ключ збігається з новим, тож сам `cfgKey` його б не спинив. Фабрики
     * модулів (`FACTORIES`) лишаються: файли адаптера не змінились, змінилось налаштування. Сам нічого не перебудовує.
     */
    invalidate() {
      epoch += 1;
      if (cl) { cl.destroy(); cl = null; }
      subs.length = 0; cfgKey = null; inflight = null;
    },
    /**
     * Форма коментаря на кадрі `id` (кнопка «Коментар» у панелі дій): елемент у точці «середина кадру за шириною,
     * 12 % видимої висоти» → `targetFor` → `layer.openCompose`. Геометрію чекає до `env.geoWaitMs` (4 с).
     * `"ok"` | `"off"` (шар не піднято чи полотно не на екрані) | `"nocard"` | `"nogeo"` | `"noelement"`.
     */
    async composeAt(id) {
      if (!active || !cl || typeof cl.openCompose !== "function") return "off";
      const card = env.cards().find((k) => k.id === id);
      if (!card) return "nocard";
      const until = Date.now() + (env.geoWaitMs ?? GEO_WAIT_MS);
      let g = geoOf(card);
      while (g === undefined && Date.now() < until) { await sleep(50); g = geoOf(card); }
      if (!active || !cl) return "off";   // поки чекали — вийшли з полотна чи шар перебудовано
      if (!g) return "nogeo";
      const k = card.k ?? 1;
      const lx = (card.w ?? env.cardW()) / k / 2, ly = (card.vis ?? card.h) * 0.12;
      const i = hitElement(g.els, lx, ly);
      if (i < 0) return "noelement";
      if (!view) measure();
      const target = targetFor({ card, e: g.els[i], lx, ly, cam: env.cam(), view, head: headOf(),
        it: env.picked(), iterNum, channel: env.channel(), canvasW: env.cardW(), origin: location.origin,
        via: env.via ?? "overview" });
      return cl.openCompose(target) === false ? "off" : "ok";
    },
    /** Для тестів і діагностики: живий інстанс коментатора. */
    get layer() { return cl; },
  };
}
