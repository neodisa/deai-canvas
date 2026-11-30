/**
 * Полотно режиму «Флоу» (DOM): каркас, камера, жести, зміна розміру.
 * Вузли, стрілки, анатомія — наступні задачі (8b…11) на цьому ж каркасі; тут лише те, без чого
 * вони не стоять: шари, камера з морфом «схема ↔ кадри», колесо й перетягування тла.
 *
 * Модуль не знає ні про `app.js`, ні про мережу: усе зовнішнє приходить у `deps` (контракт — у плані,
 * T8a), тож той самий код живе і в оболонці, і в окремій фікстурі живих тестів.
 */
import { DICT, t as tDefault } from "./i18n.js";
import { mainPath, stateQuery } from "./flow-model.js";
import { keyId } from "./nav.js";
import { keepCentre } from "./camera.js";
import { dims, fitBest, fitTarget, gridLayout, lerpBox, mainEdgeSet, placeCells, zoomT } from "./flow-layout.js";
import { along, autoAvoidPortB, bez, boxesNear, curveCtl, edgeMargin, elbow, exitSide, roundPath, routeKey, simplify } from "./flow-route.js";
import { anatomyOf, LAYERS, LAYER_META } from "./flow-anatomy.js";
import { icoInline } from "./icons.js";
import { openInline } from "./flow-inline.js";
import { addsToSel, marqueeSel, normRect, selNorm, selOne, selSame, selToggle, spaceKey } from "./flow-select.js";

const MIN_S = 0.03, MAX_S = 1.6;            // межі масштабу камери
const WHEEL_K = 0.005, PINCH_K = 0.012;     // фактор зуму: ⌘ + колесо / щипок трекпада (ctrl без ⌘)
const FLY_MS = 520;
const PULSE_MS = 1200;
const FOCUS_MIN_S = 0.27;                     // `focus(…, {withNext})`: нижче цього масштабу два вузли разом не вписуються — лише перший
const OPTS_KEY = "dc-flow-opt";
const FULL_KEY = "dc-flow-full";              // `dc-flow-full:[<простір>:<задача>:]<ітерація>:<флоу>` — список розгорнутих довгих екранів
const LONG_PAD = 24;                          // px: сторінка довга, коли вища за перший екран більш ніж на стільки
const SRC_BELOW = 40;                         // елемент-джерело ребра, що починається нижче `FOLD − 40` (760 при 800), розгортає кадр одразу
const HYST = 44;                              // px: ховер лишається, поки указівник не відійшов від кадру далі
const DBL_MS = 400;                           // вікно подвійного кліку (клік приходить із pointerup, не з dblclick)
/* Стрілки поза екраном (з запасом `edgeMargin(s)`: 600 px, на далекому зумі 150) не маршрутизуємо; зсув менший за ПОЛОВИНУ запасу — лише зсув шару.
   Під час зуму й польоту елбоу-стрілки малюємо прямими замінниками, справжній маршрут — після затишшя `SETTLE_MS`. */
const SETTLE_MS = 140;
const NRM = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
const SVGNS = "http://www.w3.org/2000/svg";
/* Клас лінії — лише з білого списку: `kind` приходить із файла, а не з коду. */
const KIND_CLS = { go: "k-go", when: "k-when", branch: "k-branch", back: "k-back" };
const kindCls = (k) => (typeof k === "string" && Object.hasOwn(KIND_CLS, k) ? KIND_CLS[k] : "k-go");
const AP_ZONE = 24, AP_MAX = 600;            // автопан під час перетягування: смуга біля краю стадії й стеля швидкості, px/с
const MINI_PAD = 7;                           // поле мінікарти довкола вмісту, px
const UI = ".fv-mini,.fv-zoom,.fv-legend,.fv-ied,.fv-pick,.fv-act,.fv-walk,[data-comment-layer]";   // поверхні, що самі ловлять указівник: тло під ними не тягнемо (`.fv-ied` — поле правки на місці, `.fv-pick` — вибір екрана, `.fv-act` — панель дій, `[data-comment-layer]` — шар коментатора: інакше захоплення вказівника полотном забирає в піна й форми і `pointerup`, і `click`)

/* Налаштування виду (у `localStorage`, у файл не пишуться): стани екрана, анатомія й її п'ять шарів. */
const DEFAULTS = { states: true, els: true, back: false, nav: false, an: { data: false, input: true, go: false, inplace: true, exit: true } };   // «Дані» й «Переходи» типово сховані (рішення власника)
/** Білий список: лише відомі прапорці й лише булеві значення. Решта ключів (і `__proto__`/`constructor`/`prototype` зокрема)
 *  відкидається: збережене в `localStorage` — не довірене. Нових ключів T10b сюди не додає: розгортання довгих сторінок має
 *  власний ключ (`dc-flow-full`, список id), а легенда керує лише наявними `states`/`els`/`an.*`. */
function mergeOpts(base, p) {
  const out = { states: base.states, els: base.els, back: base.back, nav: base.nav, an: { ...base.an } };
  if (!p || typeof p !== "object" || Array.isArray(p)) return out;
  for (const k of ["states", "els", "back", "nav"]) if (Object.hasOwn(p, k) && typeof p[k] === "boolean") out[k] = p[k];
  const an = Object.hasOwn(p, "an") ? p.an : null;
  if (an && typeof an === "object" && !Array.isArray(an))
    for (const g of LAYERS) if (Object.hasOwn(an, g) && typeof an[g] === "boolean") out.an[g] = an[g];
  return out;
}
const AN_KEY = { data: "fvAnData", input: "fvAnInput", go: "fvAnGo", inplace: "fvAnInplace", exit: "fvAnExit" };
const EL_IC = { input: "↵", inplace: "○", exit: "✕" };
/* Лінії легенди: п'ять видів — клас зразка збігається з класом справжньої стрілки (`sc` / `k-go` / `k-back` / `draft` / `removing`). */
const LEGEND_LINES = [["sc", "fvLineMain"], ["k-go", "fvLineOther"], ["k-back", "fvLineBack"], ["draft", "fvLineDraft"], ["removing", "fvLineRemoving"]];
const FULL_CAP = 500;                         // стеля збереженого списку розгорнутих: решту не читаємо
let LG_SEQ = 0;                               // лічильник id легенди (кілька полотен на сторінці)
/** Збережений список розгорнутих: лише рядки з масиву, не більш як `FULL_CAP` (решта — не довірене). */
function readFull(raw) {
  let v = null;
  try { v = JSON.parse(raw ?? "null"); } catch { /* зіпсоване — порожньо */ }
  return new Map(Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, FULL_CAP).map((x) => [x, true]) : []);
}

/** Клавіші полотна (чисто): `fit` ⇧1, `sel` ⇧2, `reset` ⇧0, `next`/`prev` N/⇧N, інакше `null`. Цифри з Shift — за `code`:
 *  `key` там `!`/`@`/`)` і залежить від розкладки. N — за `keyId` (латинь: `key`, Dvorak; інша розкладка: фізичний `code`),
 *  а не за голим `code === "KeyN"`: на Dvorak фізична KeyN дає «b» і не мусить рухати шлях. Без ctrl/meta/alt/композиції. */
export function flowKeyOf(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return null;
  if (e.shiftKey && e.code === "Digit1") return "fit";
  if (e.shiftKey && e.code === "Digit2") return "sel";
  if (e.shiftKey && e.code === "Digit0") return "reset";
  const k = keyId(e);
  if (k === "n" || k === "KeyN") return e.shiftKey ? "prev" : "next";
  return null;
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2);
const finite = (n) => Number.isFinite(n);

/** Підписи Старту/Фінішу: `kick` — «Старт»/«Фініш» (мовою `tr`), `name` — власна назва з `label`; порожня, коли `label` дорівнює типовому (укр. чи англ.) — тоді показуємо лише кікер. */
export function termLabel(n, tr) {
  const key = n?.kind === "end" ? "flowEnd" : "flowStart";
  const kick = tr(key), label = typeof n?.label === "string" ? n.label.trim() : "";
  const isDefault = label === "" || label === kick || label === DICT.uk[key] || label === DICT.en[key];
  return { kick, name: isDefault ? "" : label };
}

/**
 * Опис параметрів і повернення — у плані (Task 8a). Коротко: `root` — порожній контейнер, який полотно
 * займає цілком; `deps` — залежності (i18n, кадри, геометрія, збереження); повертає API полотна.
 * Спершу `show()`: `select`/`hover`/`focus` до першого `show()` губляться свідомо — вузлів ще немає, а вибір
 * іншого флоу (scope) скидається.
 */
export function createFlowView(root, deps) {
  /* `deps.*` читаємо В МОМЕНТ виклику, а не деструктуруємо при створенні: `setDeps` фікстури (і оболонка, що
     підміняє колбеки) мусять діяти без перестворення полотна. */
  const tr = (...a) => (deps.t ?? tDefault)(...a);
  const storage = { get: (k) => deps.storage?.get(k) ?? null, set: (k, v) => deps.storage?.set(k, v) };

  /* ── шари: ставимо ОДИН раз, show() лише перебудовує вузли ── */
  root.classList.add("fv-root");
  const stage = document.createElement("div");
  stage.className = "fv-stage";
  const edgesUnder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edgesUnder.setAttribute("class", "fv-edges fv-edges-under");
  const world = document.createElement("div");
  world.className = "fv-world";
  const edges = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  edges.setAttribute("class", "fv-edges");
  const labels = document.createElement("div");
  labels.className = "fv-labels";
  const ports = document.createElement("div");
  ports.className = "fv-ports";                 // порожній: «+»-порти й ручки ребер кладе сюди `flow-edit.js` через `kit().ports` (Т-Б10…)
  const mini = document.createElement("div");
  mini.className = "fv-mini off";               // `off` — поки нема що показувати (нема вузлів чи нульовий розмір)
  const miniNodes = document.createElement("div");
  miniNodes.className = "fv-mini-nodes";
  const miniVp = document.createElement("div");
  miniVp.className = "fv-mini-vp";              // рамка видимої області
  mini.append(miniNodes, miniVp);
  const zoomBox = document.createElement("div");
  zoomBox.className = "fv-zoom";
  const zoomBtn = document.createElement("button");
  zoomBtn.type = "button";
  zoomBtn.className = "fv-zoom-pct";
  zoomBtn.title = tr("fvFit");
  zoomBox.append(zoomBtn);
  const legend = document.createElement("div");
  legend.className = "fv-legend";               // наповнюється в T9/T10a
  const dropCell = document.createElement("div");
  dropCell.className = "fv-drop";               // клітинка, у яку впаде перетягуваний вузол (світові px)
  world.append(dropCell);
  stage.append(edgesUnder, world, edges, labels, ports, mini, zoomBox, legend);
  root.replaceChildren(stage);

  /* ── стан ── */
  let cam = { x: 0, y: 0, s: 1 };
  let W = 0, H = 0;                 // розмір root, з яким камеру застосовано востаннє
  /* Останній НЕнульовий розмір, під який камера вже підігнана (`keepCentre` рахує різницю саме від нього). `W/H` не годяться: `show()` оновлює їх на кожен
     `render()` оболонки, тож якщо панель змінила розмір раніше за колбек `ResizeObserver`, той бачив `було == стало` і центр не зсувався (UI-14 поверталась
     плаваючою вадою). Нуль не записуємо: сховане полотно (інший режим) не має стирати памʼять про розмір, під який камеру підігнано. */
  let cw = 0, ch = 0;
  let ctx = null;                   // {flow, width, d, cells, L} — після show()
  let scope = null, needFit = false;
  let curT = -1;                    // t морфу, під який стоять вузли (−1 — ще не ставили)
  let flowing = false;              // триває політ камери: компенсацію якоря вимкнено
  let anim = 0, pulseTimer = 0;
  let hovId = null, pulseId = null, pulseEnd = 0;   // стан виду переживає show(): вузли перебудовуються
  /* Г3 (DГ6): вибір — МНОЖИНА `[{type: "node"|"edge", id}]` (`flow-select.js`): вузол чи стан — рядок `n`/`n#st`, ребро — індекс у flow.edges.
     Одиночний — масив з одного; `kit.selection()` віддає його (група — `null`), тож панель дій, порти, ручки й F2 живуть як були. */
  let sel = [], hovEdge = null;     // `hovEdge` — ребро під указівником
  let pointer = "pan";              // Г3: що робить ліва кнопка — "select" (V), "hand" (H) чи "pan" (до Г3: читання, замки, S/D/A); ставить `flow-edit.js` (`kit.setPointer`)
  let space = false, overStage = false;   // Г3: затиснутий пробіл — тимчасова «Рука»; указівник над полотном (лише тоді пробіл — наш)
  let marqEl = null;                // Г3: рамка вибору на час жесту
  let readonly = false;
  let lite = false;                 // `show({lite})`: офскрін-вид для експорту — без `<img>`, мінікарти й легенди (сцену дає `sceneAt`)
  let lock = null;                  // замок полотна: null | 'comment' (клік/перетягування вузлів не наші) | 'walk' (лише читання); переживає show()
  let walk = null;                  // flow-2c: Т-В8 — підсвітка проходу {at, nodes:Set, steps:Map, mainEdges:Set, curEdge}; шар окремий від замка `walk`; переживає show()
  let edit = false;                 // змістові жести дозволено (`show({edit})`, лише при !readonly): порти, стрілки, панелі дій, поле правки
  let badge = null;                 // бейдж «флоу — чернетка» (лише в режимі редагування)
  let opts = mergeOpts(DEFAULTS, null);
  let dead = false;
  let flyDone = null;               // resolve Promise польоту камери (focus() віддає його)
  let ver = 0;                      // міняється, коли міняється те, від чого залежить геометрія стрілок (вузли, кадри, геометрія)
  let drawBase = null;              // камера останнього повного малювання стрілок: чисте панорамування лише зсуває шари
  let edgeRecs = [], edgeSig = null;
  let miniT = null, miniId = null, miniSig = "";   // мінікарта: {s,ox,oy} останнього малювання; id указівника, що тягне її; підпис вузлів
  /* Оптимістичний зсув відпущеного вузла: `settling` — id → маркер збереження, що триває ({cell}: клітинка-ціль); `offs` — id → поточний зсув (світові px).
     Зсув лишається, поки не відповість `onSavePos` АБО розкладка вже не ставить вузол у клітинку-ціль (`placeNodes`).
     Для оболонки: `onSavePos` варто вирішувати ПІСЛЯ того, як нова розкладка передана в `show()` — тоді вузол не мигає. */
  const settling = new Map(), offs = new Map();
  let apRaf = 0, apLast = null, apT = 0;   // автопан: rAF, останній указівник, час кроку
  let apExt = false;                // автопан від зовнішнього жесту (`view.autopan`, напр. протягування стрілки): тримається, поки не скажуть зупинитись
  let fitCam = null;                // камера, яку дало останнє автоматичне вписування (ціль): поки камера дорівнює їй, її не чіпали
  let refitDue = false;             // авторозгортання підняло висоту кадру: камеру треба вписати наново
  let last = null;                  // останній клік: {key, t, x, y} — для подвійного
  const geoCache = new Map(), geoSeq = new Map();   // ключ кадру → геометрія v3 | null; номер запиту (пізня відповідь не затирає свіжішу)
  const geoSig = new Map();         // ключ кадру → підпис вмісту геометрії: однакова за вмістом (нові обʼєкти) не перемальовує нічого
  const geoOwners = new Map();      // ключ кадру → id екранів, чия анатомія від нього залежить (власний ключ екрана; ключі станів анатомії не міняють)
  const geoInflight = new Set();    // відповіді `deps.geoOf`, що ще не прийшли (`settled()` чекає на них)
  const geoDirty = new Set();       // екрани, чию анатомію треба перемалювати в наступному кадрі
  let frameRaf = 0, fontsHook = null;
  const routeCache = new Map();
  /* Т-Б21d: під час зуму й польоту ліктьові/криві стрілки — прямі замінники; справжній маршрут — після затишшя (`SETTLE_MS`). */
  let zoomUntil = 0, flyMoving = false, settleT = 0, realNow = false;
  const edgeStats = { routed: 0, straight: 0, visible: 0, margin: edgeMargin(1), draws: 0, lastMs: 0, boxes: 0, nearAvg: 0 };
  try { opts = mergeOpts(opts, JSON.parse(storage.get(OPTS_KEY) ?? "null")); } catch { /* зіпсоване — типові */ }
  const belowH = new Map();         // id екрана → виміряна висота «під кадром» (анатомія + стани), світові px: її резервує розкладка
  const anSig = new WeakMap();      // елемент анатомії → підпис останньої розмітки (дифимо, а не перебудовуємо на кожен show())
  const longH = new Map();          // id екрана → повна висота сторінки у світових px, якщо вона довга (інакше 0)
  const extraH = new Map();         // id екрана → на скільки розгорнутий кадр вищий за перший екран (0 — згорнуто чи не довгий)
  let fullMap = new Map();          // id екрана → true/false: рішення «розгорнути» (авто чи руками); у сховище йдуть лише `true`
  let fullKey = null;

  const FW = () => ctx?.d.W ?? 1280;
  /** Г3: id вибраного вузла чи стану, коли вибрано рівно його (⇧2, N/⇧N); інакше `null`. */
  const selNodeId = () => { const o = selOne(sel); return o?.type === "node" ? o.id : null; };
  /** Г3: режим лівої кнопки з урахуванням пробілу. */
  const ptrMode = () => (space ? "hand" : pointer);
  /** Г3: чи є ще у флоу вузол чи стан `ref` (вибір переживає `show()`; привидів у групі не рахуємо). */
  const refLive = (ref) => { const [top, st] = String(ref).split("#"), n = ctx?.byId.get(top); return !!n && (st === undefined || (n.states ?? []).some((x) => x.id === st)); };

  /* ── події полотна для редагування (лише НОВІ: `camera`, `render`, `dbl`, `hover`, `select`; два останні без даних — стан читають з `kit()`) ──
     `onSelect`/`onHover`/відкриття флоу й сторінки лишаються залежностями етапу А й тут не дублюються. Мапа, а не обʼєкт:
     `on("constructor", …)` не мусить знайти метод прототипа. Слухач, що кинув, не ламає ні полотно, ні решту слухачів. */
  const listeners = new Map([["lock", new Set()], ["camera", new Set()], ["render", new Set()], ["dbl", new Set()], ["hover", new Set()], ["select", new Set()], ["pointer", new Set()]]);
  function on(type, fn) {
    const set = listeners.get(type);
    if (!set || typeof fn !== "function") return () => {};
    set.add(fn);
    return () => { set.delete(fn); };
  }
  function emit(type, payload) {
    for (const fn of [...(listeners.get(type) ?? [])]) { try { fn(payload); } catch { /* чужий слухач */ } }
  }
  let lastCam = null;               // камера, про яку востаннє сповістили (`camera` лише на справжню зміну)

  /* ── розкладка ── */
  function layout(parsed, flowId, width) {
    const flow = parsed?.flows?.find((f) => f.id === flowId);
    if (!flow) return null;
    const d = dims(width);
    const cells = placeCells(flow);
    const c = { flow, parsed, width, d, cells, L: null, byId: new Map(flow.nodes.map((n) => [n.id, n])) };
    c.L = gridLayout(flow, cells, d, nearH(d));
    return c;
  }

  /* Висота ряду в кадрах: кадр першого екрана (`FOLD`) + приріст розгорнутої довгої сторінки + ВИМІРЯНЕ місце під ним (анатомія й стани). */
  const nearH = (d) => (id) => d.FOLD + (extraH.get(id) ?? 0) + (belowH.get(id) ?? 0);

  /** Місце під кадром міряємо в DOM (чипи даних переносяться, тож наперед не порахуєш) у СВІТОВИХ px: `offsetHeight` від масштабу
   *  камери не залежить, а відступи й кегль анатомії теж світові. Змінилось — розкладка перераховується, вузли переставляються,
   *  геометрія стрілок (кадри станів зсунулись) застаріла. Повертає, чи щось змінилось. */
  function relayout() {
    if (!ctx) return false;
    let changed = measureLong();
    for (const n of ctx.flow.nodes) {
      if (n.kind !== "screen") continue;
      const h = nodeEls.get(n.id)?.querySelector(":scope > .fv-below")?.offsetHeight ?? 0;
      if (Math.abs((belowH.get(n.id) ?? 0) - h) > 0.5) { belowH.set(n.id, h); changed = true; }
    }
    if (!changed) return false;
    ctx.L = gridLayout(ctx.flow, ctx.cells, ctx.d, nearH(ctx.d));
    placeNodes();
    ver++;
    return true;
  }

  /* ── довгі сторінки ──
     Вузол-екран завжди має коробку `FOLD`; розгорнутий кадр лише ВИСТУПАЄ з неї вниз (`--xh`), а розкладка резервує приріст (`extraH`)
     в `nearH`. Довжину бере з розміру знімка (`deps.shotSize`), рішення «розгорнути» — із `fullMap` (авто: елемент-джерело ребра
     нижче першого екрана; руками: плашка й кнопки легенди). */
  const shotK = (n) => {
    const sz = n.key ? deps.shotSize?.(n.key) : null;
    const sw = sz && finite(sz.w) && sz.w > 0 ? sz.w : ctx.width;
    return { sz, k: FW() / sw };
  };
  /** Висота сторінки у світових px (0 — розміру знімка нема). */
  const contentH = (n) => {
    const { sz, k } = shotK(n);
    return sz && finite(sz.h) && sz.h > 0 ? sz.h * k : 0;
  };
  /** Чи є ребро з елемента цього екрана, що починається нижче першого екрана (за геометрією кадру). */
  function sourceBelow(n) {
    const geo = n.key ? geoCache.get(n.key)?.flow : null;
    if (!geo || typeof geo !== "object") return false;
    const { k } = shotK(n);
    return ctx.flow.edges.some((e) => {
      if (e.from !== n.id || e.fromState || !e.el || !Object.hasOwn(geo, e.el)) return false;
      const r = geo[e.el]?.r;
      return Array.isArray(r) && r.length >= 4 && r.slice(0, 4).every(finite) && r[1] * k > ctx.d.FOLD - SRC_BELOW;
    });
  }
  /** Лише розгорнуті й лише ті, що ще є у флоу: id видалених вузлів не накопичуються. */
  function saveFull() {
    const live = new Set(ctx?.flow.nodes.map((n) => n.id));
    try { storage.set(`${FULL_KEY}:${fullKey}`, JSON.stringify([...fullMap].filter(([id, v]) => v && live.has(id)).map(([id]) => id))); } catch { /* сховище недоступне */ }
  }
  /** Плашка внизу довгого кадру й класи вузла: `long` (є плашка), `full` (розгорнуто). Усе — текстом. */
  function paintLong(id, long, h, full) {
    const el = nodeEls.get(id);
    if (!el) return;
    el.classList.toggle("long", long); el.classList.toggle("full", full);
    const fr = part(el, ".fv-frame");
    let more = fr ? part(fr, ".fv-more") : null;
    if (!long || !fr) { more?.remove(); el.style.removeProperty("--xh"); return; }
    el.style.setProperty("--xh", `${full ? h : ctx.d.FOLD}px`);
    if (!more) {
      more = mk("div", "fv-more", mk("span")); more.dataset.more = id; fr.append(more);
      more.setAttribute("role", "button"); more.tabIndex = 0;
    }
    more.setAttribute("aria-expanded", String(full));
    setText(more.firstChild, full ? tr("fvCollapse") : tr("fvFullPage", Math.round(h)));
  }
  /** Перераховує довжину й розгорнутість усіх екранів; повертає, чи змінився приріст висоти (тоді розкладку й стрілки треба оновити). */
  function measureLong() {
    let changed = false;
    for (const n of ctx.flow.nodes) {
      if (n.kind !== "screen") continue;
      const h = contentH(n), long = h > ctx.d.FOLD + LONG_PAD;
      if (long && !fullMap.has(n.id) && sourceBelow(n)) { fullMap.set(n.id, true); saveFull(); refitDue = true; }
      const full = long && fullMap.get(n.id) === true, ex = full ? h - ctx.d.FOLD : 0;
      longH.set(n.id, long ? h : 0);
      if (Math.abs((extraH.get(n.id) ?? 0) - ex) > 0.5) { extraH.set(n.id, ex); changed = true; }
      paintLong(n.id, long, h, full);
    }
    return changed;
  }
  /** Рішення про розгортання змінилось: зберегти й перебудувати розкладку в наступному кадрі (спільний шедулер). */
  function setFull(ids, on) {
    let any = false;
    for (const id of ids) if ((fullMap.get(id) === true) !== on || !fullMap.has(id)) { fullMap.set(id, on); any = true; }
    if (!any) return;
    saveFull();
    scheduleFrame();
  }
  let frameWaiters = [];
  const settleWaiters = () => { const w = frameWaiters; frameWaiters = []; for (const f of w) f(); };
  /** Розгорнути/згорнути довгу сторінку (той самий запис, що кнопка «Згорнути все»). `true` — стан справді змінився; Promise вирішується після перебудови розкладки. Камеру не рухає. */
  function unfold(ref, on = true) {
    if (dead || !ctx) return Promise.resolve(false);
    const id = String(ref).split("#")[0];
    if (!(longH.get(id) > 0)) return Promise.resolve(false);
    const want = on !== false, changed = (fullMap.get(id) === true) !== want;
    if (!changed) return Promise.resolve(false);
    setFull([id], want);
    return new Promise((res) => { frameWaiters.push(() => res(true)); scheduleFrame(); });
  }
  const longIds = () => [...longH].filter(([, h]) => h > 0).map(([id]) => id);

  const boxAt = (id, tt) => {
    const a = ctx?.L.at.get(id);
    /* `t` затиснуто: між `show()` і першим `apply()` він ще −1, і `lerpBox` екстраполював би кадр за схему. */
    return a ? lerpBox(a.sm, a.sc, Math.min(1, Math.max(0, tt))) : null;
  };
  /** Коробка «лиця» вузла: екран із розгорнутою довгою сторінкою вищий за свою коробку на `extraH`, проявляючись разом із кадрами (`t`). */
  const faceBox = (id, tt) => {
    const b = boxAt(id, tt), x = extraH.get(id);
    return b && x ? { ...b, h: b.h + x * Math.min(1, Math.max(0, tt)) } : b;
  };

  /** Межі вмісту у схемі (0) і в кадрах (1), із полями: довкола вузлів лишається повітря. */
  function boundsAt(tt) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (ctx) for (const n of ctx.flow.nodes) {
      const b = boxAt(n.id, tt);
      if (!b) continue;
      let bh = b.h, bw = b.w;
      /* Під кадром (анатомія, стани) видно лише на кадрах: схема його ховає, тож у ній межі — самі картки. Рядок станів може бути ширшим за вузол. */
      if (tt > 0 && n.kind === "screen") {
        bh += extraH.get(n.id) ?? 0;              // розгорнута довга сторінка: її повна висота
        const below = nodeEls.get(n.id)?.querySelector(":scope > .fv-below");
        if (below && (belowH.get(n.id) ?? 0) > 0) { bh += belowH.get(n.id); bw = Math.max(bw, below.scrollWidth); }
      }
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + bw); y1 = Math.max(y1, b.y + bh);
    }
    if (x0 === Infinity) return { x: 0, y: 0, w: 1000, h: 800 };
    return { x: x0 - 260, y: y0 - 300, w: x1 - x0 + 520, h: y1 - y0 + 540 };
  }

  /* ── вузли ──
     `show()` іде на КОЖЕН `render()` оболонки, тож вузли не перебудовуються, а ДИФАЮТЬСЯ за `data-node`:
     елемент (разом із `<img>`) живе, доки живе вузол, і чіпається лише те, що справді змінилось. Інакше
     кожна подія оболонки скидала б декодування кадрів — мигання. Текст усюди `textContent`, ніколи HTML. */
  const nodeEls = new Map();

  const mk = (tag, cls, ...kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.append(...kids);
    return el;
  };
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const part = (el, sel) => el.querySelector(`:scope > ${sel}`);

  /** Кадр: `<img>`, коли знімок є, інакше чесне «кадру ще немає» (причину збою, якщо є, — теж). Зйомку
   *  запускає оболонка, полотно лише показує стан. */
  function paintFrame(frame, key) {
    /* Кадр був заглушкою чернетки, а тепер має знімок (агент збудував сторінку): заглушку прибираємо. */
    part(frame, ".fv-pending")?.remove(); part(frame, ".fv-state-pending")?.remove(); frame.classList.remove("pending");
    frame.dataset.key = key;
    if (lite) { part(frame, "img.fv-img")?.remove(); part(frame, ".fv-noshot")?.remove(); return; }       // lite: знімків у DOM нема (експорт бере їх зі сцени)
    /* Адресу, яку браузер не зміг завантажити (файл знімка видалено), більше не пробуємо, поки URL той самий:
       інакше значок «биття» у кадрі, а повтор у циклі `show()`. Новий URL (перезйомка) — пробуємо знову. */
    const raw = deps.shotSrc?.(key) ?? null;
    const src = raw && raw !== frame.dataset.bad ? raw : null;
    let img = part(frame, "img.fv-img"), no = part(frame, ".fv-noshot");
    if (src) {
      no?.remove();
      if (!img) {
        img = mk("img", "fv-img");
        img.alt = ""; img.draggable = false; img.decoding = "async";
        img.addEventListener("error", () => {
          if (dead || img.parentNode !== frame) return;
          frame.dataset.bad = img.getAttribute("src") ?? "";
          paintFrame(frame, frame.dataset.key);
        });
        frame.prepend(img);
      }
      if (img.getAttribute("src") !== src) img.src = src;
      return;
    }
    img?.remove();
    if (!no) { no = mk("div", "fv-noshot", mk("div", "fv-ns-t"), mk("div", "fv-ns-p")); frame.prepend(no); }
    setText(part(no, ".fv-ns-t"), tr("fvNoShot"));
    const pr = deps.shotInfo?.(key)?.problem;
    setText(part(no, ".fv-ns-p"), pr ? (typeof pr === "string" ? pr : String(pr.message ?? pr)) : "");
  }

  /** Чернетка власника (`key === null`): кадру нема й бути не може, тож ні `shotSrc`, ні `shotInfo` не кличемо (оболонка зробила б із
   *  `null` рядок `"null"` і показала б знімок сторінки з такою назвою). Вузол — заглушка `.fv-pending` (назва + «чекає на агента»),
   *  стан — чип `.fv-state-pending`. Рамка `.fv-frame` лишається: за неї вузол так само тягнуть і виділяють. */
  function paintPending(frame, node, label) {
    delete frame.dataset.key; delete frame.dataset.bad;
    part(frame, "img.fv-img")?.remove(); part(frame, ".fv-noshot")?.remove();
    frame.classList.add("pending");
    const cls = node ? "fv-pending" : "fv-state-pending";
    let el = part(frame, `.${cls}`);
    if (!el) {
      el = node ? mk("div", cls, mk("div", "fv-pd-t"), mk("div", "fv-pd-s")) : mk("div", cls);
      frame.prepend(el);
    }
    if (node) { setText(part(el, ".fv-pd-t"), label); setText(part(el, ".fv-pd-s"), tr("fvPendingStub")); } else setText(el, tr("fvPendingStub"));
  }

  /** Підпис над кадром: назва + бейдж «застаріло», якщо знімок старіший за вміст. */
  function paintHead(head, label, key) {
    setText(part(head, ".fv-t"), label);
    const stale = key != null && !!deps.shotInfo?.(key)?.stale;       // чернетка (`key === null`) знімка не має — і не питаємо
    let bdg = part(head, ".fv-bdg");
    if (stale) {
      if (!bdg) { bdg = mk("span", "fv-bdg"); head.append(bdg); }
      setText(bdg, tr("fvStale"));
    } else bdg?.remove();
  }

  const stateText = (st) => {
    const q = st ? stateQuery(st) : "";
    return q ? q.slice(1) : "";
  };

  function makeScreen(el) {
    el.append(
      mk("div", "fv-head", mk("span", "fv-t")),
      mk("div", "fv-frame"),
      mk("div", "fv-sc",
        mk("div", "fv-sc-bar", mk("i"), mk("i"), mk("i")),
        mk("div", "fv-sc-body", mk("div", "fv-sc-t"), mk("div", "fv-sc-s"), mk("div", "fv-sc-n"))),
      /* Під кадром: анатомія (T10a) і стани. Обгортка, а не два абсолютні блоки, — вони йдуть один за одним. */
      mk("div", "fv-below", mk("div", "fv-els"), mk("div", "fv-sts")));
  }

  function paintScreen(el, n) {
    const label = n.label ?? n.id;
    const pend = n.key == null;                    // екран-чернетка без сторінки
    paintHead(part(el, ".fv-head"), label, n.key);
    if (pend) paintPending(part(el, ".fv-frame"), true, label); else paintFrame(part(el, ".fv-frame"), n.key);
    const body = part(el, ".fv-sc > .fv-sc-body");
    setText(part(body, ".fv-sc-t"), label);
    setText(part(body, ".fv-sc-s"), pend ? tr("fvPendingStub") : stateText(n.state));
    setText(part(body, ".fv-sc-n"), n.states.length ? tr("fvMoreStates", n.states.length) : "");
    /* Стани — рядок кадрів під екраном, дифом за `data-ref`: вузлами сітки вони не стають. */
    const box = part(el, ".fv-below > .fv-sts");
    const have = new Map([...box.children].map((c) => [c.dataset.ref, c]));
    const want = new Set();
    for (const st of n.states) {
      const ref = `${n.id}#${st.id}`;
      want.add(ref);
      let se = have.get(ref);
      if (!se) {
        se = mk("div", "fv-state", mk("div", "fv-head", mk("span", "fv-t")), mk("div", "fv-frame"));
        se.dataset.ref = ref;
        box.append(se);
      }
      paintHead(part(se, ".fv-head"), st.label ?? st.id, st.key);
      if (st.key == null) paintPending(part(se, ".fv-frame"), false, st.label ?? st.id); else paintFrame(part(se, ".fv-frame"), st.key);
      se.classList.toggle("fv-draft", !!st.draft); se.classList.toggle("fv-removing", st.removing === true);
    }
    for (const [ref, se] of have) if (!want.has(ref)) se.remove();
    /* Порядок із файла: переставляємо лише коли він справді інший — `append` не перезавантажує `<img>`, але й
       зайвого руху DOM на кожен `show()` не треба. */
    const order = n.states.map((st) => `${n.id}#${st.id}`);
    if ([...box.children].some((c, i) => c.dataset.ref !== order[i]))
      for (const ref of order) box.append(part(box, `.fv-state[data-ref="${CSS.escape(ref)}"]`));
    paintAnatomy(part(el, ".fv-below > .fv-els"), n);
  }

  /* ── анатомія екрана під кадром ──
     Спершу МОДЕЛЬ (чисті дані: рядки з файла лишаються рядками), потім DOM із неї лише через `textContent`/текстові вузли.
     Класи рядків — лише з коду (`cls` нижче), а не з даних. Підпис моделі — ключ дифу: DOM чіпаємо, коли модель справді змінилась. */
  function targetOf(to) {
    const n = ctx.byId.get(to.node);
    if (!n) return { text: String(to.node), flow: null };
    let text = n.kind === "sub" ? (n.label || deps.flowTitle?.(n.flow) || n.flow) : (n.label || n.id);
    if (to.state) text += ` · ${n.states?.find((s) => s.id === to.state)?.label ?? to.state}`;
    return { text: String(text), flow: n.kind === "sub" && n.flow ? String(n.flow) : null };
  }

  function rowOf(it, g) {
    const base = { cls: "", ic: "", gs: "", lb: "", wh: "", tg: "", flow: null, e: null };
    if (it.type === "data") return base;
    /* Пункт власника (`pages.anat`): «чекає на агента» (`draft`), «прибирається» (`removing`); виведені з ребер/геометрії пункти — не власні. */
    if (it.type === "anat") return { ...base, cls: "anat", ic: "•", lb: it.text, own: true, draft: it.draft === true, removing: it.removing === true };
    if (it.type === "el") {
      return it.nowhere ? { ...base, cls: "nowhere", ic: "•", lb: it.text, tg: tr("fvNowhere") } : { ...base, ic: EL_IC[g] ?? "•", lb: it.text };
    }
    const tg = it.to ? targetOf(it.to) : { text: "", flow: null };
    if (it.type === "when") return { ...base, cls: "when", wh: tr("fvWhen", it.text), tg: tg.text, flow: tg.flow, e: it.edge };
    const kind = ctx.flow.edges[it.edge]?.kind;
    return { ...base, cls: kind === "back" ? "back" : kind === "when" ? "when" : "go", ic: kind === "back" ? "↩" : "•",
      gs: gestureText(it.gesture), lb: it.text, wh: it.when ? tr("fvWhen", it.when) : "", tg: tg.text, flow: tg.flow, e: it.edge };
  }

  function anatomyItems(n) {
    const pages = ctx.parsed?.pages;
    const info = n.page && pages && Object.hasOwn(pages, n.page) ? pages[n.page] : undefined;
    return anatomyOf(ctx.flow, { node: n.id, state: null }, geoCache.get(n.key) ?? null, info);
  }

  /** Чіп шару даних: виведений (`pages.data`) — текст; власний пункт (`anat` у шарі `data`) — зі станом. */
  const chipOf = (i) => (i.type === "anat" ? { text: i.text, own: true, draft: i.draft === true, removing: i.removing === true } : { text: i.text, own: false, draft: false, removing: false });

  function anatomyModel(n) {
    if (!opts.els || !ctx) return [];
    const an = anatomyItems(n);
    const add = edit && n.page != null;                                 // «+»: лише екран зі сторінкою, куди писати анатомію
    const adding = add && anAdd?.id === n.id ? anAdd.layer : null;      // шар, у якому зараз поле вводу
    const out = [];
    for (const g of LAYERS) {
      const items = an[g];
      if (!opts.an[g] || !(items.length || adding === g)) continue;     // порожніх груп у DOM немає (крім групи «для вводу» на час поля)
      out.push({ g, title: tr(AN_KEY[g]), tip: tr(LAYER_META[g].tip), count: items.length, add, slot: adding === g,
        chips: g === "data" ? items.map(chipOf) : null, rows: g === "data" ? [] : items.map((i) => rowOf(i, g)) });
    }
    return out;
  }

  /* Кнопки анатомії стоять у шарі, куди рухи полотна не мусять доходити: ні пан, ні вибір, ні подвійний клік. */
  function anBtn(cls, act, label, text, on) {
    const b = mk("button", cls, text);
    b.type = "button";
    b.dataset.act = act;
    b.title = label;
    b.setAttribute("aria-label", label);
    for (const type of ["pointerdown", "pointerup", "dblclick"]) b.addEventListener(type, (ev) => ev.stopPropagation());
    b.addEventListener("click", (ev) => { ev.stopPropagation(); on(); });
    return b;
  }
  const anState = (el, r) => {
    if (r.draft) el.classList.add("fv-an-draft");
    if (r.removing) el.classList.add("fv-an-removing");
  };
  /** Хвіст пункту власника: «чекає на агента» (для чернетки) і «✕» (лише для ще не прибираного). */
  function anTail(el, r, remove) {
    if (r.draft) el.append(mk("span", "fv-an-pend", tr("fxAnatPending")));
    if (r.own && !r.removing && edit) el.append(anBtn("fv-an-x", "anat-remove", tr("fxAnatRemove"), "✕", remove));
  }

  function rowEl(r, remove) {
    const el = mk("div", r.cls ? `fv-row fv-an-row ${r.cls}` : "fv-row fv-an-row");
    if (!r.own) el.dataset.derived = "1";
    if (r.e !== null) el.dataset.e = String(r.e);
    anState(el, r);
    if (r.ic) el.append(mk("i", "fv-ic", r.ic));
    if (r.gs) el.append(mk("span", "fv-gs", r.gs));
    if (r.lb) el.append(mk("span", "fv-lb", r.lb));
    if (r.wh) el.append(mk("span", "fv-wh", r.wh));
    if (r.tg) {
      const tg = mk("span", "fv-tg", r.tg);
      if (r.flow) tg.dataset.flow = r.flow;
      el.append(tg);
    }
    anTail(el, r, remove);
    return el;
  }

  function chipEl(c, remove) {
    const el = mk("span", "fv-chip", mk("span", "fv-an-t", c.text));
    if (!c.own) el.dataset.derived = "1";
    anState(el, c);
    anTail(el, c, remove);
    return el;
  }

  /* ── додавання пункту анатомії (Т-Б14) ──
     Поле — той самий `.fv-ied`, що й скрізь, але всередині ГРУПИ шару (у слоті під рядками), а не над полотном: воно тоді їде з вузлом і масштабується разом
     із рядками. Стан тримає полотно (`anAdd`), бо анатомія перемальовується від кожної відповіді геометрії: поле й набраний текст мусять це пережити. */
  let anAdd = null;                 // {id, layer, value, err, ied}: відкрите поле
  const anSlotOf = (a) => nodeEls.get(a.id)?.querySelector(`:scope > .fv-below > .fv-els > .fv-ag[data-layer="${a.layer}"] > .fv-an-slot`) ?? null;
  /** Дубль `(layer, text)` серед пунктів власника сторінки (і серед прибираних: читач такий пункт викинув би, а повтор лишив би два однакових). */
  const anatDup = (n, layer, text) => (ctx.parsed?.pages?.[n.page]?.anat ?? []).some((a) => a.layer === layer && a.text === text);
  function repaintAn(id) {
    const n = ctx?.byId.get(id), el = nodeEls.get(id);
    if (!n || !el) return;
    paintAnatomy(part(el, ".fv-below > .fv-els"), n);
    relayout(); draw(); paintMini();                // група виросла чи зникла: висота «під кадром» і стрілки
  }
  function closeAnAdd() {
    const a = anAdd;
    if (!a) return;
    anAdd = null;
    a.ied?.close();
    repaintAn(a.id);
  }
  function openAnField() {
    const a = anAdd, slot = a ? anSlotOf(a) : null;
    if (!a || !slot) return;
    a.ied?.close();
    slot.replaceChildren();
    /* Поле відкриваємо порожнім і значення ставимо потім: «незмінене» для `openInline` — це скасування, а повторний Enter на тому самому тексті (дубль) мусить ще раз перевіритись. */
    a.ied = openInline(slot, { x: 0, y: 0, w: 0, h: 0 }, {
      onCommit: (v) => {
        if (anAdd !== a) return;
        const n = ctx?.byId.get(a.id);
        if (!n || !edit || n.page == null) { closeAnAdd(); return; }
        if (anatDup(n, a.layer, v)) { a.value = v; a.err = true; openAnField(); return; }
        anAdd = null;
        repaintAn(a.id);
        void intent({ op: "anat-add", page: n.page, layer: a.layer, text: v });
      },
      onCancel: () => { if (anAdd === a) closeAnAdd(); },
    });
    const f = slot.querySelector(".fv-ied-f");
    if (f) { f.value = a.value; f.setSelectionRange(f.value.length, f.value.length); }
    if (a.err) slot.append(mk("div", "fv-an-err", tr("fxAnatDup")));
  }
  /** «+» шару і «Анатомія» панелі дій: поле вводу в групі `layer` екрана `id`. Шар мусить бути видимим (панель вмикає його сама). */
  function anatAdd(id, layer) {
    const n = ctx?.byId.get(String(id));
    if (dead || !edit || !n || n.page == null || !LAYERS.includes(layer) || !opts.els || !opts.an[layer]) return false;
    closeAnAdd();
    anAdd = { id: n.id, layer, value: "", err: false, ied: null };
    repaintAn(n.id);
    return anAdd !== null && anSlotOf(anAdd) !== null;
  }
  const anatRemove = (n, layer, text) => { void intent({ op: "anat-remove", page: n.page, layer, text }); };

  function paintAnatomy(box, n) {
    if (!box) return;
    const model = anatomyModel(n);
    const sig = JSON.stringify(model);
    if (anSig.get(box) === sig) return;
    anSig.set(box, sig);
    const mine = anAdd?.id === n.id ? anAdd : null;
    if (mine?.ied) {                                  // поле переживає перемальовування: беремо набране, а поле ставимо наново в новій групі
      const f = box.querySelector(".fv-ied-f");
      if (f) mine.value = f.value;
      mine.ied.close(); mine.ied = null;
    }
    box.replaceChildren(...model.map((g) => {
      const head = mk("div", "fv-ah", mk("span", "", g.title), mk("i", "", String(g.count)));
      head.title = g.tip;                                                                            // P18: визначення шару — лише hover
      head.insertAdjacentHTML("afterbegin", icoInline(LAYER_META[g.g].icon, 12, "ico fv-ah-ic"));   // ПЕРЕД `span`: селектор `.fv-ah > span` (живі тести) лишається чинним
      if (g.add) head.append(anBtn("fv-an-add", "anat-add", tr("fxAnatAdd"), "+", () => { anatAdd(n.id, g.g); }));
      const ag = mk("div", "fv-ag fv-an-group", head);
      ag.dataset.g = g.g;
      ag.dataset.layer = g.g;
      if (g.chips) ag.append(mk("div", "fv-chips", ...g.chips.map((c) => chipEl(c, () => anatRemove(n, g.g, c.text)))));
      for (const r of g.rows) ag.append(rowEl(r, () => anatRemove(n, g.g, r.lb)));
      if (g.slot) ag.append(mk("div", "fv-an-slot"));
      return ag;
    }));
    if (mine && anAdd === mine) {
      if (anSlotOf(mine)) openAnField();
      else anAdd = null;                              // групи вводу вже нема (edit вимкнено, шар сховано): поле закрито разом із нею
    }
  }

  /** Геометрія кадру прийшла чи змінилась (або шрифти догрузились): перемальовуємо анатомію ЛИШЕ тих екранів, чий ключ прийшов,
   *  міряємо висоти й малюємо стрілки — один раз на кадр rAF, скільки б відповідей не набігло разом. */
  function flushFrame() {
    frameRaf = 0;
    if (dead || !ctx) { geoDirty.clear(); settleWaiters(); return; }
    for (const id of geoDirty) {
      const n = ctx.byId.get(id), el = nodeEls.get(id);
      if (n && el) paintAnatomy(part(el, ".fv-below > .fv-els"), n);
    }
    geoDirty.clear();
    relayout();
    draw();
    paintMini();                    // розкладка могла змінитись без руху камери
    autoRefit();
    settleWaiters();
  }
  /** Після авторозгортання (геометрія прийшла вже після першого вписування) — вписати наново, якщо камеру не чіпали. Через той самий шедулер. */
  function autoRefit() {
    if (!refitDue) return;
    refitDue = false;
    if (camUntouched() && canFit() && !dead) fitNow(FLY_MS);
  }
  const scheduleFrame = () => { if (!frameRaf && !dead) frameRaf = requestAnimationFrame(flushFrame); };

  /* Ромб: підпис і всередині (кадри), і під ромбом (схема) — що видно, вирішує `--t`. */
  const makeDecision = (el) => el.append(mk("div", "fv-dec"), mk("div", "fv-dq-in"), mk("div", "fv-dq-out"));
  function paintDecision(el, n) {
    setText(part(el, ".fv-dq-in"), n.label);
    setText(part(el, ".fv-dq-out"), n.label);
  }

  /* Старт/Фініш: зблизька — пілюля (кікер над іменем), здалеку — крапка з підписом; що видно, вирішує `--t` (як у ромба). Коробка вузла не змінюється. */
  const makeTerm = (el) => el.append(
    mk("div", "fv-term fv-tn", mk("small"), mk("span", "fv-tname")),
    mk("div", "fv-tdot fv-tf"),
    mk("div", "fv-tcap fv-tf", mk("small"), mk("span")));
  function paintTerm(el, n) {
    const { kick, name } = termLabel(n, tr);
    const pill = part(el, ".fv-term"), cap = part(el, ".fv-tcap");
    setText(part(pill, "small"), kick);
    const b = part(pill, ".fv-tname");
    setText(b, name);
    b.hidden = name === "";
    setText(part(cap, "small"), kick);
    const nm = part(cap, "span");
    setText(nm, name);
    nm.hidden = name === "";
  }

  /* Вкладений флоу: назва — `label` вузла, інакше назва флоу від викликача; кроки — значки екранів і ромбів. */
  const makeSub = (el) => el.append(
    mk("div", "fv-sub-card", mk("div", "fv-sub-k"), mk("div", "fv-sub-t"), mk("div", "fv-sub-steps"), mk("div", "fv-sub-m")),
    mk("div", "fv-sub-sc"), mk("div", "fv-sub-out"));
  function paintSub(el, n) {
    const title = n.label || deps.flowTitle?.(n.flow) || n.flow;
    const card = part(el, ".fv-sub-card");
    setText(part(card, ".fv-sub-k"), tr("fvFlowK"));
    setText(part(card, ".fv-sub-t"), title);
    setText(part(el, ".fv-sub-sc"), title);
    const kids = (ctx.parsed?.flows?.find((f) => f.id === n.flow)?.nodes ?? []).filter((k) => k.kind === "screen" || k.kind === "decision");
    const scr = kids.filter((k) => k.kind === "screen").length;
    setText(part(card, ".fv-sub-m"), scr ? tr("fvSubScreens", scr) : tr("fvSubEmpty"));
    setText(part(el, ".fv-sub-out"), tr("fvSubOut", scr));
    const steps = part(card, ".fv-sub-steps");
    const sig = kids.map((k) => (k.kind === "decision" ? "d" : "s")).join("");
    if (steps.dataset.sig !== sig) {
      steps.dataset.sig = sig;
      steps.replaceChildren(...kids.flatMap((k, i) => [...(i ? [mk("b")] : []), mk("i", k.kind === "decision" ? "d" : "")]));
    }
  }

  const KINDS = {
    screen: { make: makeScreen, paint: paintScreen },
    decision: { make: makeDecision, paint: paintDecision },
    start: { make: makeTerm, paint: paintTerm },
    end: { make: makeTerm, paint: paintTerm },
    sub: { make: makeSub, paint: paintSub },
  };

  function setOff(id, x, y) {
    const el = nodeEls.get(id);
    offs.set(id, { x, y });
    if (el) el.style.transform = `translate(${x}px,${y}px)`;
  }
  function clearOff(id) { offs.delete(id); nodeEls.get(id)?.style.removeProperty("transform"); }

  function placeNodes() {
    if (!ctx) return;
    for (const [id, el] of nodeEls) {
      const b = boxAt(id, curT);
      if (!b) continue;
      /* Розкладка вже ставить вузол у клітинку, куди його відпустили: оптимістичний зсув застарів (інакше вузол стояв би зі старим зсувом поверх нової бази). */
      const tok = settling.get(id), k = tok && ctx.cells.get(id);
      if (tok && k && k.col === tok.cell.col && k.row === tok.cell.row) { settling.delete(id); clearOff(id); }
      el.style.left = `${b.x}px`; el.style.top = `${b.y}px`;
      el.style.width = `${b.w}px`; el.style.height = `${b.h}px`;
    }
  }

  function buildNodes() {
    const keep = new Set();
    if (ctx) for (const n of ctx.flow.nodes) {
      const k = KINDS[n.kind];
      if (!k) continue;
      keep.add(n.id);
      let el = nodeEls.get(n.id);
      if (el && el.dataset.kind !== n.kind) { el.remove(); el = null; }     // той самий id, інший вигляд — перебудувати
      if (!el) {
        el = mk("div", `fv-node fv-${n.kind}`);
        el.dataset.node = n.id; el.dataset.kind = n.kind;
        k.make(el);
        nodeEls.set(n.id, el);
        world.append(el);
      }
      k.paint(el, n);
      el.classList.toggle("fv-draft", !!n.draft);            // власник додав — агент ще не опрацював
      el.classList.toggle("fv-removing", nodeGone(n));       // власник поклав «прибрати»: сам вузол, його флоу чи флоу-предок
    }
    for (const [id, el] of nodeEls) if (!keep.has(id)) {
      if (anAdd?.id === id) { anAdd.ied?.close(); anAdd = null; }
      el.remove(); nodeEls.delete(id); extraH.delete(id); longH.delete(id);
    }
    placeNodes();
    setSizeVars();                                  // кегль анатомії й розмір станів — від `--fw`/`--fh`: міряти можна лише з ними
    world.classList.toggle("no-states", !opts.states);
    relayout();
    buildEdges();
    ver++;
    wantGeo();
    reapply();
  }

  /** Проход (Т-В8): `.dim` на вузлах поза шляхом, `.cur` на поточному, значок `.fv-step` з номером на вузлах основного шляху. Лише класи й один значок на вузол — DOM вузлів не перебудовується; стрілки малює `applyHL`. */
  function paintWalk() {
    stage.classList.toggle("fv-walking", !!walk);
    for (const [id, el] of nodeEls) {
      const on = !!walk, step = walk?.steps.get(id);
      el.classList.toggle("dim", on && !walk.nodes.has(id));
      el.classList.toggle("cur", on && walk.at === id);
      let b = part(el, ".fv-step");
      if (step === undefined) { b?.remove(); continue; }
      if (!b) { b = mk("i", "fv-step"); b.setAttribute("aria-hidden", "true"); el.append(b); }
      setText(b, String(step));
      b.classList.toggle("cur", walk.at === id);
    }
  }

  /* Вибір, ховер і пульс живуть у модулі й накладаються після кожної зміни вузлів. Пульс знімаємо з усіх,
     крім свого вузла, поки він ще триває: елементи переживають `show()`, а з ними й клас. */
  function reapply() {
    paintWalk();
    paintSel(); paintHov();
    clearTimeout(pulseTimer);
    const left = pulseEnd - performance.now();
    const el = pulseId ? nodeEls.get(pulseId) : null;
    for (const p of world.querySelectorAll(".pulse")) if (p !== el || left <= 0) p.classList.remove("pulse");
    if (el && left > 0) {
      el.classList.add("pulse");
      pulseTimer = setTimeout(() => el.classList.remove("pulse"), left);
    }
  }

  /* ── стрілки ──
     Лінії живуть в ЕКРАННИХ координатах (товщина, відступи й заокруглення однакові на будь-якому зумі), а кінці
     рахуються у СВІТОВИХ: від прямокутників вузлів (`boxAt`), елемента-джерела з геометрії кадру й кадрів станів,
     виміряних у DOM (їхнє положення залежить від зуму: відступ під кадром сталий у екранних px).
     Чисте панорамування (масштаб і розкладка ті самі) не перераховує нічого: три шари зсуваються разом. */
  const svgEl = (tag, cls) => { const x = document.createElementNS(SVGNS, tag); if (cls) x.setAttribute("class", cls); return x; };
  const cxo = (r) => r.x + r.w / 2, cyo = (r) => r.y + r.h / 2;
  const vref = (node, st) => (st ? `${node}#${st}` : node);
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const num = (n) => n.toFixed(2);

  /** Бік прямокутника `A`, що дивиться на `B`: за домінантною віссю між центрами (з поправкою на пропорцію `A`). */
  function facing(A, B) {
    const dx = cxo(B) - cxo(A), dy = cyo(B) - cyo(A);
    return Math.abs(dx) * A.h >= Math.abs(dy) * A.w ? (dx >= 0 ? "R" : "L") : (dy >= 0 ? "B" : "T");
  }
  function port(B, s) {
    if (s === "R") return [B.x + B.w, cyo(B)];
    if (s === "L") return [B.x, cyo(B)];
    if (s === "B") return [cxo(B), B.y + B.h];
    return [cxo(B), B.y];
  }

  /* Підпис ребра: назва і/або умова; маркер жесту — окремим елементом. Усе — textContent. */
  const gestureText = (g) => (g ? (g === "context" ? tr("fvGestureContext") : String(g)) : "");
  function labelOf(e) {
    const gs = gestureText(e.gesture);
    const parts = [];
    if (e.label) parts.push(e.label);
    if (e.when) parts.push(tr("fvWhen", e.when));
    return { gs, text: parts.join(" · ") };
  }

  /* «Прибирається» — похідне, у файлі його не мічено: вузол з `removing`, вузол у флоу, що прибирається (сам чи через предка), підфлоу-вузол, чий флоу
     прибирається; ребро — своє `removing` або коли торкається такого вузла чи стану. */
  const flowById = (id) => ctx?.parsed?.flows?.find((f) => f.id === id);
  function flowGone(flow) {
    const seen = new Set();
    for (let f = flow; f && !seen.has(f.id); f = flowById(f.parent)) { if (f.removing) return true; seen.add(f.id); }
    return false;
  }
  function nodeGone(n) {
    return !!n && (n.removing === true || flowGone(ctx?.flow) || (n.kind === "sub" && !!n.flow && flowGone(flowById(n.flow))));
  }
  function edgeGone(e) {
    const f = ctx?.byId.get(e.from), t = ctx?.byId.get(e.to);
    return e.removing === true || nodeGone(f) || nodeGone(t)
      || (!!e.fromState && f?.states.find((s) => s.id === e.fromState)?.removing === true)
      || (!!e.toState && t?.states.find((s) => s.id === e.toState)?.removing === true);
  }

  /** Ребра перебудовуються лише коли змінився їхній склад: `show()` іде на кожен `render()` оболонки. */
  function buildEdges() {
    const list = ctx ? ctx.flow.edges : [];
    const main = ctx ? mainEdgeSet(ctx.flow) : new Set();
    const sig = [...main].join() + "\u0004" + list.map((e) => [e.from, e.fromState, e.to, e.toState, e.kind, e.el, e.label, e.when, e.gesture, e.route, e.fromSide, e.toSide,
      e.draft, edgeGone(e)].join("\u0001")).join("\u0002") + "\u0003" + (list.some((e) => e.gesture === "context") ? tr("fvGestureContext") : "")
      + "\u0003" + (list.some((e) => e.when) ? tr("fvWhen", "") : "");
    if (sig === edgeSig && edgeRecs.every((r) => r.g.isConnected)) return;
    edgeSig = sig;
    for (const r of edgeRecs) { r.g.remove(); r.lbl?.remove(); }
    edgeRecs = [];
    list.forEach((e, i) => {
      if (!nodeEls.has(e.from) || !nodeEls.has(e.to)) return;
      const kc = kindCls(e.kind), gone = edgeGone(e), st = `${e.draft ? " draft" : ""}${gone ? " removing fv-removing" : ""}`;
      const g = svgEl("g"), path = svgEl("path", `e ${kc}${st}`), head = svgEl("path", `head ${kc}${st}`);
      const org = svgEl("circle", `org ${kc}${st}`), hit = svgEl("path", "fv-hit");
      g.dataset.e = String(i); path.dataset.e = String(i);
      if (main.has(i)) g.classList.add("sc");
      g.append(path, head, org, hit);
      const { gs, text } = labelOf(e);
      let lbl = null;
      if (gs || text) {
        lbl = mk("div", `fv-lbl ${kc}${st}`);
        lbl.dataset.e = String(i);
        if (gs) lbl.append(mk("span", "fv-gs"));
        lbl.append(mk("span", "fv-lt"));
        if (gs) lbl.firstChild.textContent = gs;
        lbl.lastChild.textContent = text;
        labels.append(lbl);
      }
      edgeRecs.push({ i, e, g, path, head, org, hit, lbl, plan: null, mid: null, lw: 0, want: false, pri: 1, anch: false, gone });
    });
  }

  /** Геометрію кадрів просимо в оболонки на кожен `show()` (вона кешує); відповідь перемальовує стрілки, лише якщо щось змінилось. */
  function wantGeo() {
    if (!ctx || !deps.geoOf) return;
    const keys = new Set();
    geoOwners.clear();
    for (const n of ctx.flow.nodes) if (n.kind === "screen") {
      keys.add(n.key); for (const st of n.states) keys.add(st.key);
      if (n.key) (geoOwners.get(n.key) ?? geoOwners.set(n.key, new Set()).get(n.key)).add(n.id);
    }
    for (const key of keys) {
      if (!key) continue;
      const seq = (geoSeq.get(key) ?? 0) + 1;
      geoSeq.set(key, seq);
      let p;
      try { p = Promise.resolve(deps.geoOf(key)); } catch { continue; }
      const q = p.then((g) => {
        if (dead || geoSeq.get(key) !== seq) return;
        const v = g && typeof g === "object" ? g : null;
        if (geoCache.has(key) && geoCache.get(key) === v) return;    // те саме посилання (зокрема `null`) — без підпису
        let sig;
        try { sig = JSON.stringify(v); } catch { sig = null; }      // циклічне — лише за посиланням
        if (geoCache.has(key) && sig !== null && geoSig.get(key) === sig) return;
        geoCache.set(key, v); geoSig.set(key, sig);
        for (const id of geoOwners.get(key) ?? []) geoDirty.add(id);
        ver++;                                                      // стрілки застаріли негайно; малюємо разом за кадр
        scheduleFrame();
      }).catch(() => { /* геометрії нема (або відповідь не вдалося розібрати) — стрілка від середини сторони кадру */ });
      geoInflight.add(q);
      q.then(() => geoInflight.delete(q));
    }
  }

  /* Кінець ребра: вузол або його стан. Стан у схемі (кадрів станів там не видно) — це його екран. Ромб малюється
     вужчим за свою коробку (діагональ 300·F), тож стрілка лягає на гострий кут, а не на порожнє місце біля нього. */
  function vertex(nodeId, stId, g) {
    const n = ctx.byId.get(nodeId), hb = n && (g.sch ? boxAt(nodeId, g.t) : faceBox(nodeId, g.t));
    if (!n || !hb) return null;
    if (stId && !g.sch) {
      const r = g.ST(nodeId, stId);
      const st = n.states.find((x) => x.id === stId);
      if (r && st) return { ref: vref(nodeId, stId), host: nodeId, kind: "state", key: st.key, box: r };
    }
    let box = hb;
    if (n.kind === "decision") {
      const inset = Math.max(0, (hb.w - 300 * ctx.d.F * Math.SQRT2) / 2);
      box = { x: hb.x + inset, y: hb.y + inset, w: hb.w - 2 * inset, h: hb.h - 2 * inset };
    }
    return { ref: nodeId, host: nodeId, kind: n.kind, key: n.kind === "screen" ? n.key : null, box };
  }

  /** Прямокутник елемента-джерела у світових px: з геометрії кадру v3, масштабований до ширини кадру-вузла. `null` — нема
   *  геометрії, елемента в ній (власні ключі: `constructor` — законне імʼя), або він прихований (`r: null`). */
  function anchorOf(e, F, g) {
    if (g.sch || !e.el || (F.kind !== "screen" && F.kind !== "state")) return null;
    const flow = geoCache.get(F.key)?.flow;
    if (!flow || typeof flow !== "object" || !Object.hasOwn(flow, e.el)) return null;
    const r = flow[e.el]?.r;
    if (!Array.isArray(r) || r.length < 4 || !r.slice(0, 4).every(finite)) return null;
    const sz = deps.shotSize?.(F.key);
    const sw = sz && finite(sz.w) && sz.w > 0 ? sz.w : ctx.width;
    const k = F.box.w / sw;
    let R = { x: F.box.x + r[0] * k, y: F.box.y + r[1] * k, w: r[2] * k, h: r[3] * k };
    let below = false;
    /* Інші елементи кадру (світові px): `plan()` вибирає бік виходу, не перетинаючи їх. */
    const others = [];
    for (const [id, v] of Object.entries(flow)) {
      const q = id === e.el ? null : v?.r;
      if (!Array.isArray(q) || q.length < 4 || !q.slice(0, 4).every(finite)) continue;
      others.push({ x: F.box.x + q[0] * k, y: F.box.y + q[1] * k, w: q[2] * k, h: q[3] * k });
    }
    /* Елемент нижче першого екрана згорнутої довгої сторінки: кінець біля нижнього краю кадру, з позначкою. */
    if (cyo(R) > F.box.y + F.box.h - 8) {
      const u = 1 / g.s;
      const pill = Math.max(ctx.d.W * 0.04, 26 * u);      // висота плашки — як у CSS (`.fv-more`)
      R = { x: R.x, y: F.box.y + F.box.h - pill - 30 * u, w: R.w, h: 24 * u };      // кінець НАД плашкою, а не на ній
      below = true;
    }
    return { R, below, others: below ? [] : others };
  }

  /** Кінці й нормалі ребра у світових px (без маршруту). */
  function plan(rec, g) {
    const e = rec.e, sch = g.sch;
    const F = vertex(e.from, e.fromState, g), T = vertex(e.to, e.toState, g);
    if (!F || !T) return null;
    if (sch && F.host === T.host) return null;                 // у схемі стан і його екран — той самий прямокутник
    const own = !sch && !!e.toState && !e.fromState && e.to === e.from;
    const ownBack = !sch && !!e.fromState && !e.toState && e.from === e.to;
    let fs = e.fromSide;
    /* Явний верх/низ перебиває привʼязку до елемента: кнопка лежить усередині кадру, а вертикальний вихід із неї
       різав би сам кадр. */
    let an = fs === "T" || fs === "B" ? null : anchorOf(e, F, g);
    let p1, n1;
    if (an) {
      const R = an.R, fb = F.box, tb = T.box;
      let right = fs ? fs !== "L" : own || ownBack ? true
        : tb.x >= fb.x + fb.w - 1 ? true : tb.x + tb.w <= fb.x + 1 ? false : fb.x + fb.w - (R.x + R.w) <= R.x - fb.x;
      /* Бік не задано (і це не стан↔свій екран, що тримається правого боку): не крізь сусідні елементи кадру; обидва боки зайняті —
         вихід із середини краю кадру (кінець без елемента: підпис стає «гучним»). */
      if (!fs && !own && !ownBack) {
        const side = exitSide(R, fb, an.others, right ? "R" : "L");
        if (side === null) an = null; else right = side === "R";
      }
      if (an) { p1 = [right ? R.x + R.w : R.x, cyo(R)]; n1 = [right ? 1 : -1, 0]; }
    }
    if (!an) {
      /* Назад і майже в тому ж ряду (схема): знизу під обидва кадри, інакше лінія йшла б крізь сусідів. */
      const back = sch && !fs && !e.toSide && T.box.x + T.box.w <= F.box.x + 1 && Math.abs(cyo(T.box) - cyo(F.box)) < Math.max(F.box.h, T.box.h);
      const autoFs = !fs;
      fs = fs || (back ? "B" : own || ownBack ? "R" : facing(F.box, T.box));
      if (autoFs && !back) fs = autoAvoidPortB(F, fs, false, cxo(T.box) >= cxo(F.box) ? "R" : "L");
      p1 = port(F.box, fs); n1 = NRM[fs];
      if (back) return { F, T, R: null, below: false, p1, n1, p2: port(T.box, "B"), n2: NRM.B, ts: "B", own, ownBack, spread: null, u: true };
    }
    const ts = e.toSide || (own ? "T" : autoAvoidPortB(T, facing(T.box, { x: p1[0] - 1, y: p1[1] - 1, w: 2, h: 2 }), false, p1[0] >= cxo(T.box) ? "R" : "L"));
    return { F, T, R: an?.R ?? null, below: !!an?.below, p1, n1, p2: port(T.box, ts), n2: NRM[ts], ts, own, ownBack,
      spread: (T.kind === "screen" || T.kind === "state") && !e.toSide ? ts : null };
  }

  /** Кілька стрілок в одну сторону цілі розходяться вздовж неї, а не злипаються в одну точку. */
  function spreadEnds(plans) {
    const groups = new Map();
    for (const p of plans) if (p.spread) {
      const k = `${p.T.ref}|${p.spread}`;
      (groups.get(k) ?? groups.set(k, []).get(k)).push(p);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const T = list[0].T.box, vert = list[0].spread === "L" || list[0].spread === "R";
      list.sort((a, b) => (vert ? a.p1[1] - b.p1[1] : a.p1[0] - b.p1[0]));
      const span = vert ? Math.min(T.h * 0.7, 110 * list.length) : Math.min(T.w * 0.6, 160 * list.length);
      list.forEach((p, i) => {
        const o = -span / 2 + (span * (i + 1)) / (list.length + 1);
        p.p2 = vert ? [p.p2[0], cyo(T) + o] : [cxo(T) + o, p.p2[1]];
      });
    }
  }

  /** Одинадцять внутрішніх точок відрізка — для грубої перевірки «крива різала б кадр». */
  const sampled = (a, b) => Array.from({ length: 11 }, (_, i) => [a[0] + (b[0] - a[0]) * (i + 1) / 12, a[1] + (b[1] - a[1]) * (i + 1) / 12]);

  function clearTransforms() { edges.style.transform = ""; edgesUnder.style.transform = ""; labels.style.transform = ""; }

  function draw() {
    if (dead) return;
    const b = drawBase;
    if (b && b.ver === ver && b.s === cam.s && b.t === curT && b.W === W && b.H === H
        && Math.abs(cam.x - b.x) < b.margin / 2 && Math.abs(cam.y - b.y) < b.margin / 2) {
      const tf = `translate(${cam.x - b.x}px,${cam.y - b.y}px)`;
      edges.style.transform = tf; edgesUnder.style.transform = tf; labels.style.transform = tf;
      return;
    }
    fullDraw();
  }

  /**
   * Геометрія ребер БЕЗ запису в DOM: маршрути, вістря, початок і середина — в ЕКРАННИХ px камери `{x: o.x, y: o.y, s}` (товщина, відступи й
   * заокруглення однакові на будь-якому зумі), потім викликач переводить їх куди треба (DOM — як є; сцена — діленням на `s`).
   * `items` — `[{i, e, lbl?}]` (рядки `edgeRecs` чи довільні): `i` — індекс ребра у файлі (смуга маршруту), `e` — ребро, `lbl` — є підпис.
   * `o`: `x`/`y` — зсув камери (типово 0); `W`/`H` — вікно відсікання (нема — ребра не відсікаються); `moving` — прямі замінники на час руху;
   * `stateRect(вузол, стан)` — світовий прямокутник кадру стану або `null`; `subCap(вузол)` — екранний прямокутник підпису вкладеного блоку;
   * `labelW(item)` — ширина підпису; `onSubCaps(Set)` — викликається, щойно відомо, під якими вкладеними блоками стоїть лінія.
   * Повертає `{ list, bSub, nRouted, nStraight, nVisible, nearSum, nearN, boxes }`; `list[k]` — `{ item, plan, hidden }`, а коли не прихована —
   * ще `{ d, head, cx, cy, r, below, mid, ends, standIn, anch }`.
   */
  function edgeGeoms(items, t, s, o = {}) {
    const cx0 = o.x ?? 0, cy0 = o.y ?? 0, margin = edgeMargin(s), sch = t < 0.5, moving = !!o.moving;
    let nRouted = 0, nStraight = 0, nVisible = 0, nearSum = 0, nearN = 0;
    const g = { sch, t, s, ST: (nodeId, stId) => o.stateRect?.(nodeId, stId) ?? null };
    const S = (p) => [cx0 + p[0] * s, cy0 + p[1] * s];
    const plans = [];
    for (const rec of items) { rec.plan = plan(rec, g); if (rec.plan) plans.push(rec.plan); }
    spreadEnds(plans);
    /* Т-Б21a: підпис під вкладеним блоком ховається, коли до нижньої сторони таки прикріплена лінія (явна сторона чи «назад» U-подібно). */
    const bSub = new Set();
    for (const p of plans) {
      if (p.F.kind === "sub" && p.n1[1] === 1) bSub.add(p.F.host);
      if (p.T.kind === "sub" && p.n2[1] === 1) bSub.add(p.T.host);
    }
    o.onSubCaps?.(bSub);
    /* Кадри-перешкоди — у СТАБІЛЬНОМУ порядку (за id): стеля коридорів у `elbow` рахує в порядку масиву, і порядок вузлів у файлі
       не мусить міняти маршрути. Будуємо ліниво: чисто прямі й криві їх не потребують. */
    let boxes = null, boxMap = null;
    const capMap = new Map();                      // Т-Б21a: підписи вкладених блоків (екранні px), що лежать у перешкодах
    const needBoxes = () => {
      if (boxes) return;
      boxes = [];
      for (const n of ctx.flow.nodes) {
        const hb = sch ? boxAt(n.id, t) : faceBox(n.id, t);
        if (!hb) continue;
        const a = S([hb.x, hb.y]);
        boxes.push({ id: n.id, x0: a[0], y0: a[1], x1: a[0] + hb.w * s, y1: a[1] + hb.h * s });
        if (!sch) for (const st of n.states) {
          const r = g.ST(n.id, st.id);
          if (!r) continue;
          const q = S([r.x, r.y]);
          boxes.push({ id: vref(n.id, st.id), x0: q[0], y0: q[1], x1: q[0] + r.w * s, y1: q[1] + r.h * s });
        }
      }
      /* Т-Б21a: видимий підпис вкладеного блоку — теж перешкода (у DOM вимірюється в px root). */
      if (t < 0.9) for (const n of ctx.flow.nodes) {
        if (n.kind !== "sub" || bSub.has(n.id)) continue;
        const r = o.subCap?.(n.id);
        if (!r) continue;
        const cb = { id: `${n.id}~cap`, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 };
        boxes.push(cb); capMap.set(n.id, cb);
      }
      boxes.sort(byId);
      boxMap = new Map(boxes.map((x) => [x.id, x]));
    };
    if (routeCache.size > 2000) routeCache.clear();
    const list = [];
    for (const rec of items) {
      const e = rec.e, pl = rec.plan, out = { item: rec, plan: pl, hidden: true };
      list.push(out);
      if (!pl) continue;
      const a = S(pl.p1), b2 = S(pl.p2);
      if (![a[0], a[1], b2[0], b2[1]].every(finite)) continue;
      /* Лише видимі: ребро, чий обмежувальний прямокутник далі за запас від екрана, не маршрутизуємо. */
      if (o.W != null) {
        const x0 = Math.min(a[0], b2[0]) - margin, x1 = Math.max(a[0], b2[0]) + margin;
        const y0 = Math.min(a[1], b2[1]) - margin, y1 = Math.max(a[1], b2[1]) + margin;
        if (x1 < 0 || x0 > o.W || y1 < 0 || y0 > o.H) continue;
      }
      out.hidden = false;
      nVisible++;
      let routeKind = e.route === "straight" || e.route === "curve" ? e.route : "elbow";
      /* Прямий замінник на час руху: лише для ребер, що інакше викликали б пошук маршруту (крива з перевіркою кадрів, лікоть). */
      const cheap = routeKind === "elbow" && (!!pl.u || ((pl.own || pl.ownBack) && !e.fromSide && !e.toSide));
      let standIn = false;
      if (moving && routeKind !== "straight" && !cheap) { routeKind = "straight"; standIn = true; nStraight++; } else nRouted++;
      const frac = e.kind === "branch" ? 0.3 : 0.5;
      const ln = rec.i % 5;                                    // за індексом у файлі, а не за видимістю: смуга не стрибає від панорами
      let P = null, d, c2, mid, end = null, start = a;
      if (routeKind === "straight") {
        P = [a, b2];
      } else if (routeKind === "curve") {
        needBoxes();
        let p1 = a, p2 = b2, n1 = pl.n1, n2 = pl.n2, ctl;
        /* Пряма крива різала б кадри між кінцями — тоді дугою зверху: з верхніх портів обох кінців. */
        const skipB = new Set([pl.F.host, pl.T.host, pl.F.ref, pl.T.ref]);
        const blocked = boxes.some((B) => !skipB.has(B.id) && sampled(a, b2).some((q) => q[0] > B.x0 - 20 && q[0] < B.x1 + 20 && q[1] > B.y0 - 20 && q[1] < B.y1 + 20));
        if (blocked) {
          const fb = boxMap.get(pl.F.ref), tb = boxMap.get(pl.T.ref);
          if (fb && tb) {
            p1 = [(fb.x0 + fb.x1) / 2, fb.y0]; p2 = [(tb.x0 + tb.x1) / 2, tb.y0]; n1 = NRM.T; n2 = NRM.T;
            const span = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), dd = Math.max(40, Math.min(260, span * 0.32));
            ctl = [[p1[0], p1[1] - dd], [p2[0], p2[1] - dd]];
          }
        }
        const [c1, cc2] = ctl ?? curveCtl(p1, n1, p2, n2);
        d = `M${p1[0].toFixed(1)},${p1[1].toFixed(1)}C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${cc2[0].toFixed(1)},${cc2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
        c2 = cc2; mid = bez(p1, c1, cc2, p2, frac);
        end = p2; start = p1;
      } else {
        needBoxes();
        const plain = !e.fromSide && !e.toSide;
        const hb = boxMap.get(pl.F.host);
        if (pl.u) {
          /* Назад у схемі: під обидва кадри U-подібно (найкоротший кандидат `elbow` ліг би вздовж нижніх країв карток). */
          const xl = Math.min(a[0], b2[0]), xr = Math.max(a[0], b2[0]);
          let bot = Math.max(a[1], b2[1]);
          for (const B of boxes) if (B.x1 > xl && B.x0 < xr) bot = Math.max(bot, B.y1);
          const yb = bot + 22 + ln * 8;
          P = simplify([a, [a[0], yb], [b2[0], yb], b2]);
        } else if (pl.own && plain) {
          /* стан під своїм екраном: з кнопки вбік, коридором униз, над станами — і в потрібний згори */
          /* Коридор — у проміжку між екраном і станами, не нижче за верх кадру стану й не на нижню межу екрана. */
          const cx = (hb ? hb.x1 : a[0]) + 16 + ln * 5, gy = Math.max(hb ? hb.y1 + 8 : -Infinity, b2[1] - 14 - ln * 5);
          P = simplify([a, [cx, a[1]], [cx, gy], [b2[0], gy], b2]);
        } else if (pl.ownBack && plain) {
          /* зі стану назад на свій екран: тим самим коридором угору й у правий бік кадру */
          const hh = boxMap.get(pl.T.host);
          if (hh) {
            const cx = Math.max(hh.x1 + 30 + ln * 5, a[0] + 16), y = hh.y1 - 26 - ln * 9;
            P = simplify([a, [cx, a[1]], [cx, y], [hh.x1, y]]);
          }
        }
        if (!P) {
          const skip = new Set([pl.T.ref, pl.F.ref]);
          if (pl.F.kind !== "state" || sch) skip.add(pl.F.host);
          /* Кадр джерела (екранна коробка вузла чи стану) — лише для стрілок, закріплених на елементі всередині нього. */
          const src = pl.R ? boxMap.get(pl.F.ref) ?? null : null;
          /* Перешкоди — лише коробки в bbox ребра + 300 px; кадр-джерело завжди серед них. */
          const near = boxesNear(boxes, a, b2);
          if (src && !near.includes(src)) near.push(src);
          nearSum += near.length; nearN++;
          /* Т-Б21a: підпис блоку ширший за нього — бічний вихід спершу проходить повз його край, інакше вертикаль стоїть на тексті. */
          const cb = pl.F.kind === "sub" && pl.n1[1] === 0 ? capMap.get(pl.F.host) : null;
          const ext = cb ? Math.max(0, pl.n1[0] > 0 ? cb.x1 - a[0] : a[0] - cb.x0) : 0;
          const a2 = ext > 0 ? [a[0] + pl.n1[0] * ext, a[1]] : a;
          const key = routeKey({ a: a2, na: pl.n1, b: b2, nb: pl.n2, ln, skip, src, near });
          let hit = routeCache.get(key);
          if (!hit) {
            hit = elbow({ a: a2, na: pl.n1, b: b2, nb: pl.n2, boxes: near, skip, lane: ln, src });
            routeCache.set(key, hit.map((q) => [q[0], q[1]]));
          }
          P = hit.map((q) => [q[0], q[1]]);                    // копія: кеш не мусить ділити посилання з малюванням
          if (ext > 0) P = simplify([a, ...P]);
        }
      }
      if (P) {
        const z = P[P.length - 1];
        d = routeKind === "straight" ? `M${a[0].toFixed(1)},${a[1].toFixed(1)}L${z[0].toFixed(1)},${z[1].toFixed(1)}` : roundPath(P);
        c2 = P[P.length - 2] ?? a;
        let fr = frac;
        if (e.kind === "branch" && rec.lbl && o.labelW) {
          let tot = 0;
          for (let i = 1; i < P.length; i++) tot += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
          fr = Math.min(0.6, Math.max(0.3, (o.labelW(rec) / 2 + 10) / (tot || 1)));
        }
        mid = along(P, fr);
      }
      if (!end) end = P ? P[P.length - 1] : b2;
      let dx = end[0] - c2[0], dy = end[1] - c2[1];
      const L2 = Math.hypot(dx, dy) || 1; dx /= L2; dy /= L2;
      const hl = sch ? 7 : 9, hw = sch ? 3.6 : 4.5, bx = end[0] - dx * hl, by = end[1] - dy * hl;
      Object.assign(out, {
        d, standIn, mid, ends: [start, end], anch: !!pl.R, below: pl.below, cx: start[0], cy: start[1], r: pl.below ? 4.5 : sch ? 2.4 : 3.2,
        head: `M${end[0]},${end[1]}L${bx - dy * hw},${by + dx * hw}L${bx + dy * hw},${by - dx * hw}Z`,
      });
    }
    return { list, bSub, nRouted, nStraight, nVisible, nearSum, nearN, boxes: boxes?.length ?? 0 };
  }

  /** Те, що `edgeGeoms` читає з DOM для поточного екрана: кадри станів (їхнє положення залежить від зуму), підписи вкладених блоків. */
  function domEdgeEnv() {
    const rr = root.getBoundingClientRect(), stc = new Map();
    /* Кадр стану — з DOM: у світові px через поточну камеру. */
    const stateRect = (nodeId, stId) => {
      const ref = vref(nodeId, stId);
      if (stc.has(ref)) return stc.get(ref);
      const el = nodeEls.get(nodeId)?.querySelector(`.fv-state[data-ref="${CSS.escape(ref)}"]`);
      let out = null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) out = { x: (r.left - rr.left - cam.x) / cam.s, y: (r.top - rr.top - cam.y) / cam.s, w: r.width / cam.s, h: r.height / cam.s };
      }
      stc.set(ref, out);
      return out;
    };
    const subCap = (id) => {
      const r = nodeEls.get(id)?.querySelector(".fv-sub-out")?.getBoundingClientRect();
      return !r || r.width <= 0 || r.height <= 0 ? null : { x0: r.left - rr.left, y0: r.top - rr.top, x1: r.right - rr.left, y1: r.bottom - rr.top };
    };
    const onSubCaps = (bSub) => { for (const n of ctx.flow.nodes) if (n.kind === "sub") nodeEls.get(n.id)?.querySelector(".fv-sub-out")?.classList.toggle("fv-cap-hide", bSub.has(n.id)); };
    return { x: cam.x, y: cam.y, W, H, stateRect, subCap, onSubCaps, labelW };
  }

  function fullDraw() {
    clearTransforms();
    const t0 = performance.now(), margin = edgeMargin(cam.s);
    const moving = !realNow && (flyMoving || t0 < zoomUntil);
    if (!ctx || edgeRecs.length === 0) {
      drawBase = { ver, s: cam.s, t: curT, x: cam.x, y: cam.y, W, H, margin };
      Object.assign(edgeStats, { routed: 0, straight: 0, visible: 0, margin });
      return;
    }
    const sch = curT < 0.5;
    for (const rec of edgeRecs) {
      const host = sch && rec.e.kind === "back" ? edgesUnder : edges;
      if (rec.g.parentNode !== host) host.append(rec.g);
      rec.mid = null; rec.ends = null;
    }
    const res = edgeGeoms(edgeRecs, curT, cam.s, { ...domEdgeEnv(), moving });
    for (const gm of res.list) {
      const rec = gm.item;
      if (gm.hidden) { rec.g.style.display = "none"; rec.lbl?.classList.add("cull"); continue; }
      rec.g.style.display = "";
      rec.path.setAttribute("d", gm.d); rec.hit.setAttribute("d", gm.standIn ? "" : gm.d);        // замінник не ловить указівник: пряма лягла б поверх кадрів
      rec.head.setAttribute("d", gm.head);
      rec.org.setAttribute("cx", gm.cx); rec.org.setAttribute("cy", gm.cy);
      rec.org.setAttribute("r", gm.r);
      rec.org.classList.toggle("below", gm.below);
      rec.anch = gm.anch;
      rec.mid = gm.mid; rec.ends = gm.ends;
      if (rec.lbl) { rec.lbl.style.left = `${gm.mid[0]}px`; rec.lbl.style.top = `${gm.mid[1]}px`; }
    }
    drawBase = { ver, s: cam.s, t: curT, x: cam.x, y: cam.y, W, H, margin };
    Object.assign(edgeStats, { routed: res.nRouted, straight: res.nStraight, visible: res.nVisible, margin, draws: edgeStats.draws + 1, lastMs: performance.now() - t0, boxes: res.boxes, nearAvg: res.nearN ? res.nearSum / res.nearN : 0 });
    if (res.nStraight > 0) { clearTimeout(settleT); settleT = setTimeout(settle, SETTLE_MS + 10); }
    applyHL();
  }

  /** Затишшя після зуму/польоту: перемальовуємо справжніми маршрутами (стрілки не лишаються прямими замінниками). */
  function settle() {
    settleT = 0;
    if (dead) return;
    realNow = true; drawBase = null;
    try { fullDraw(); } finally { realNow = false; }
  }

  const labelW = (rec) => {
    if (!rec.lw) rec.lw = rec.lbl?.offsetWidth || 0;
    return rec.lw || (rec.lbl?.textContent.length ?? 0) * 6.5 + 18;
  };

  /** Підписи, що не вміщаються, ховаються: за пріоритетом (ховер/вибір — завжди), у схемі ще й від карток. Усе в координатах
   *  останнього повного малювання — шари при панорамі зсуваються разом, тож взаємне положення не міняється. */
  function cullLabels() {
    const placed = [], cards = [];
    const sch = curT < 0.5;
    const bs = drawBase;
    if (sch && ctx && bs) for (const n of ctx.flow.nodes) {
      const B = boxAt(n.id, curT);
      if (B) cards.push([bs.x + B.x * bs.s, bs.y + B.y * bs.s, bs.x + (B.x + B.w) * bs.s, bs.y + (B.y + B.h) * bs.s]);
    }
    const hit = (r, list) => list.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    for (const rec of edgeRecs) rec.lbl?.classList.add("cull");
    const order = edgeRecs.filter((x) => x.lbl && x.want && x.mid).sort((a, b) => (b.pri - a.pri) || (a.i - b.i));
    for (const rec of order) {
      const w = labelW(rec) + 6, h = 24, [mx, my] = rec.mid, r = [mx - w / 2, my - h / 2, mx + w / 2, my + h / 2];
      if (rec.pri < 2 && (hit(r, placed) || (sch && rec.e.kind !== "branch" && hit(r, cards)))) continue;
      placed.push(r);
      rec.lbl.classList.remove("cull");
    }
  }

  /** Підсвітка стрілок і підписів: ховер/вибір вузла чи ребра. Не міняє геометрію — лише класи. */
  function applyHL() {
    const sch = curT < 0.5;
    const hl = new Set();
    if (hovId) for (const rec of edgeRecs) { const e = rec.e; if (vref(e.from, e.fromState) === hovId || vref(e.to, e.toState) === hovId) hl.add(rec.i); }
    if (hovEdge !== null) hl.add(hovEdge);
    const any = hl.size > 0;
    const selE = new Set(sel.filter((x) => x.type === "edge").map((x) => x.id));   // Г3: вибраних ребер може бути кілька
    for (const rec of edgeRecs) {
      const e = rec.e, i = rec.i, on = hl.has(i), isSel = selE.has(i);
      const wd = !!walk && !walk.mainEdges.has(i) && walk.curEdge !== i;     // Т-В8: ребро поза шляхом проходу (поточне — ніколи)
      const dim = (any && !on && !isSel) || (wd && !on && !isSel);
      const hid = e.kind === "back" && !opts.back && !isSel && !e.draft;      // «Назад» — лише на вимогу: вибране, чернетка чи опція
      rec.g.classList.toggle("hl", on); rec.g.classList.toggle("sel", isSel); rec.g.classList.toggle("dim", dim); rec.g.classList.toggle("bk", hid);
      const wcur = !!walk && walk.curEdge === i;
      rec.g.classList.toggle("cur", wcur); rec.g.classList.toggle("go-pulse", wcur);
      rec.path.classList.toggle("sel", isSel);              // і сама лінія: редактор і тести шукають виділене ребро як `path.e.sel`
      if (!rec.lbl) continue;
      const loud = sch ? e.kind === "branch" || e.draft || rec.gone
        : e.kind === "when" || e.kind === "branch" || e.draft || rec.gone || !!e.gesture || !rec.anch;
      const wOn = !!walk && (walk.mainEdges.has(i) || walk.curEdge === i);
      rec.want = (loud || on || isSel || wOn) && !dim && !hid;
      rec.pri = on || isSel ? 3 : e.kind === "branch" ? 1.5 : 1;
      rec.lbl.classList.toggle("off", hid || !(loud || on || isSel || wOn));
      rec.lbl.classList.toggle("dim", dim);
    }
    for (const r of world.querySelectorAll(".fv-row[data-e]")) {
      const i = Number(r.dataset.e);
      r.classList.toggle("hl", hl.has(i)); r.classList.toggle("sel", selE.has(i));
    }
    cullLabels();
  }

  /* ── камера ── */
  function setSizeVars() {
    world.style.setProperty("--fw", `${FW()}px`);
    world.style.setProperty("--fh", `${ctx?.d.FOLD ?? 800}px`);
    world.style.setProperty("--f", String(ctx?.d.F ?? 1));
  }
  function setWorld() {
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
    world.style.setProperty("--k", String(1 / cam.s));
    world.style.setProperty("--t", String(Math.max(curT, 0)));
    setSizeVars();
    stage.classList.toggle("micro", FW() * cam.s < 90);
    stage.style.backgroundSize = `${gridStep()}px ${gridStep()}px`;
    stage.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    zoomBtn.textContent = `${Math.round(cam.s * 100)}%`;
    paintMini();
    if (!lastCam || lastCam.x !== cam.x || lastCam.y !== cam.y || lastCam.s !== cam.s) {
      lastCam = { x: cam.x, y: cam.y, s: cam.s };
      emit("camera", { ...lastCam });
    }
  }

  /* Крок сітки тла: кратний масштабу, але не густіший за 18 px — інакше далеко це суцільна пляма. */
  function gridStep() {
    let st = 100 * cam.s;
    while (st < 18) st *= 4;
    return st;
  }

  /** Застосувати камеру. Перетин порога морфу перекладає вузли; компенсація якоря тримає найближчий до
   *  `focal` вузол на місці, інакше зум «стрибав би» разом зі зміною розкладки. */
  function apply(focal) {
    if (dead) return;
    const tt = zoomT(cam.s, FW());
    if (tt !== curT) {
      let anchor = null, before = null;
      if (!flowing && ctx && curT >= 0) {
        const f = focal ?? { x: W / 2, y: H / 2 };
        const wx = (f.x - cam.x) / cam.s, wy = (f.y - cam.y) / cam.s;
        let best = Infinity;
        for (const n of ctx.flow.nodes) {
          const b = boxAt(n.id, curT);
          if (!b) continue;
          const dist = Math.hypot(b.x + b.w / 2 - wx, b.y + b.h / 2 - wy);
          if (dist < best) { best = dist; anchor = n.id; }
        }
        if (anchor) before = boxAt(anchor, curT);
      }
      curT = tt;
      placeNodes();
      if (anchor) {
        const after = boxAt(anchor, curT);
        cam.x -= (after.x - before.x) * cam.s;
        cam.y -= (after.y - before.y) * cam.s;
      }
      stage.classList.toggle("schema", tt < 0.5);
      /* Крайні положення окремо: лише там відповідний шар повністю прозорий і його можна ховати з доступу. */
      stage.classList.toggle("at-schema", tt === 0);
      stage.classList.toggle("at-frames", tt === 1);
    }
    setWorld();
    draw();
  }

  function zoomAt(px, py, k) {
    const s2 = Math.max(MIN_S, Math.min(MAX_S, cam.s * k)), r = s2 / cam.s;
    cam = { x: px - (px - cam.x) * r, y: py - (py - cam.y) * r, s: s2 };
    zoomUntil = performance.now() + SETTLE_MS;
    apply({ x: px, y: py });
  }

  function cancelFly() {
    cancelAnimationFrame(anim); anim = 0; flowing = false; flyMoving = false;
    const done = flyDone; flyDone = null;
    done?.();                                    // перерваний політ теж закінчився: хто чекав на focus(), не повисне
  }

  /** Політ камери до цілі. Масштаб інтерполюється логарифмічно, а центр — у світових координатах:
   *  так зум «в’їжджає» у точку рівномірно, а не стрибає на кінці. `ms <= 0` — миттєво. Повертає Promise, що вирішується,
   *  коли політ скінчився (дійшов, перерваний жестом чи новим польотом) — одразу, якщо польоту нема. */
  function flyTo(target, ms = FLY_MS) {
    cancelFly();
    if (!finite(target.s) || !finite(target.x) || !finite(target.y)) return Promise.resolve();
    const c0 = [(W / 2 - cam.x) / cam.s, (H / 2 - cam.y) / cam.s], s0 = cam.s;
    const c1 = [(W / 2 - target.x) / target.s, (H / 2 - target.y) / target.s], s1 = target.s;
    const t0 = performance.now();
    flowing = true;
    const done = new Promise((resolve) => { flyDone = resolve; });
    const step = (now) => {
      /* Мітка кадру rAF буває РАНІШЕ за t0, а `ms = 0` — ділення на нуль. */
      const x = ms > 0 ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, k = ease(x);
      const s = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * k);
      const cx = c0[0] + (c1[0] - c0[0]) * k, cy = c0[1] + (c1[1] - c0[1]) * k;
      cam = { s, x: W / 2 - cx * s, y: H / 2 - cy * s };
      flyMoving = x < 1 && ms > 0;                  // останній кадр і миттєвий перехід — справжніми маршрутами
      /* Прапор знімаємо ПІСЛЯ останнього `apply()`: інакше фінальний кадр компенсував би якір і камера
         лягала б повз ціль (виміряно: 15 px на флоу з кількома рядами). */
      apply();
      if (x >= 1) { flowing = false; const f = flyDone; flyDone = null; f?.(); }
      if (x < 1 && !dead) anim = requestAnimationFrame(step);
    };
    if (ms <= 0) step(t0); else anim = requestAnimationFrame(step);
    return done;
  }

  /** Камера ще та, що дало останнє автоматичне вписування: людина (колесо, пан, клавіші, мінікарта, `focus`) її не рухала.
   *  Одне поняття для двох місць: зміна розміру root і перевписування після авторозгортання довгого кадру. */
  const camUntouched = () => !!fitCam && Math.abs(cam.x - fitCam.x) < 1 && Math.abs(cam.y - fitCam.y) < 1 && Math.abs(cam.s - fitCam.s) < 1e-4;
  const view = () => ({ W, H });
  const canFit = () => W > 0 && H > 0;

  function fitNow(ms = 0) {
    if (!canFit()) { needFit = true; return; }
    needFit = false; refitDue = false;
    const tgt = fitBest(boundsAt, view(), FW());
    fitCam = finite(tgt.x) && finite(tgt.y) && finite(tgt.s) ? { x: tgt.x, y: tgt.y, s: tgt.s } : null;
    flyTo(tgt, ms);
  }

  /* ── мінікарта ──
     Вузли — прямокутники DOM (без `innerHTML`), рамка видимої області — один елемент. Масштаб мінікарти береться з ВМІСТУ (лиця вузлів
     + поле), а не з камери: рамка може виходити за мінікарту й обрізається (`overflow:hidden`), зате панорама не перемальовує вузли —
     міняється лише рамка. Вузли й масштаб перераховуємо, коли змінилась розкладка, `t` чи розмір; поки мінікарту тягнуть — не чіпаємо. */
  const miniOk = () => !!ctx && canFit() && ctx.flow.nodes.length > 0 && mini.clientWidth > 0 && mini.clientHeight > 0;
  function paintMini() {
    if (dead) return;
    const mw = mini.clientWidth, mh = mini.clientHeight;
    const key = `${ver}|${curT}|${mw}x${mh}`;
    if (miniId === null && (key !== miniSig || !miniT)) {
      const boxes = [];
      if (ctx) for (const n of ctx.flow.nodes) {
        const b = faceBox(n.id, curT);
        if (b && [b.x, b.y, b.w, b.h].every(finite)) boxes.push([n, b]);
      }
      let T = null;
      if (boxes.length && miniOk()) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [, b] of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
        const pad = Math.max(x1 - x0, y1 - y0) * 0.12;      // повітря довкола вмісту: рамка видимої області на «вписано» майже вміщується
        x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
        const bw = x1 - x0, bh = y1 - y0, s = Math.min((mw - MINI_PAD * 2) / bw, (mh - MINI_PAD * 2) / bh);
        if (bw > 0 && bh > 0 && s > 0 && finite(s)) T = { s, ox: (mw - bw * s) / 2 - x0 * s, oy: (mh - bh * s) / 2 - y0 * s };
        if (T) {
          const px = (n) => `${Math.round(n * 10) / 10}px`;
          while (miniNodes.children.length > boxes.length) miniNodes.lastChild.remove();
          while (miniNodes.children.length < boxes.length) miniNodes.append(document.createElement("i"));
          boxes.forEach(([n, b], i) => {
            const el = miniNodes.children[i], cls = `k-${n.kind === "screen" || n.kind === "decision" || n.kind === "sub" ? n.kind : "term"}`;
            if (el.className !== cls) el.className = cls;
            el.style.left = px(T.ox + b.x * T.s); el.style.top = px(T.oy + b.y * T.s);
            el.style.width = px(Math.max(2, b.w * T.s)); el.style.height = px(Math.max(2, b.h * T.s));
          });
        }
      }
      miniT = T; miniSig = T ? key : "";
      mini.classList.toggle("off", !T);
    }
    if (!miniT) return;
    const px = (n) => `${Math.round(n * 10) / 10}px`, T = miniT;
    miniVp.style.left = px(T.ox - cam.x / cam.s * T.s); miniVp.style.top = px(T.oy - cam.y / cam.s * T.s);
    miniVp.style.width = px(Math.max(4, W / cam.s * T.s)); miniVp.style.height = px(Math.max(4, H / cam.s * T.s));
  }
  /** Камера так, щоб точка мінікарти під указівником опинилась у центрі стадії (масштаб камери не міняється). */
  function miniJump(e) {
    if (!miniT) return;
    const r = mini.getBoundingClientRect();
    const wx = (e.clientX - r.left - miniT.ox) / miniT.s, wy = (e.clientY - r.top - miniT.oy) / miniT.s;
    if (!finite(wx) || !finite(wy)) return;
    cancelFly();
    cam = { ...cam, x: W / 2 - wx * cam.s, y: H / 2 - wy * cam.s };
    apply();
  }
  function onMiniDown(e) {
    /* Колесо й панорама над мінікартою — справа стадії (`wheel` спливає до root); тут лише клік і перетягування лівою кнопкою. */
    if (e.button !== 0 || miniId !== null || !miniT) return;
    miniId = e.pointerId;
    mini.classList.add("drag");                                   // P9: на перетягу мінікарта повна, як на hover
    try { mini.setPointerCapture(e.pointerId); } catch { /* синтетична подія без активного вказівника */ }
    miniJump(e);
  }
  const onMiniMove = (e) => { if (e.pointerId === miniId) miniJump(e); };
  function onMiniUp(e) {
    if (e.pointerId !== miniId) return;
    miniId = null;
    mini.classList.remove("drag");
    try { mini.releasePointerCapture(e.pointerId); } catch { /* вже відпущено */ }
    paintMini();
  }
  mini.addEventListener("pointerdown", onMiniDown);
  mini.addEventListener("pointermove", onMiniMove);
  mini.addEventListener("pointerup", onMiniUp);
  mini.addEventListener("pointercancel", onMiniUp);
  mini.addEventListener("lostpointercapture", onMiniUp);

  /* ── перетягування вузла в клітинку ──
     Береться за «лице» вузла (кадр, ромб, пігулка, картка підфлоу) і підпис кадру, а не за стани й плашку «усю сторінку». На схемі підпис невидимий
     (`pointer-events:none`), тож там тягнуть картку. Ціль — клітинка за `rec.c`/`rec.r` записів сітки (індекс масиву ≠ номер клітинки), у т.ч.
     віртуальна в кінці. Зайнята клітинка — обмін; у `onSavePos` іде ОДИН виклик. Вузол лишається там, де його відпустили, поки оболонка не відповість. */
  const GRAB = ".fv-frame,.fv-dec,.fv-term,.fv-sub-card,.fv-head";
  function grabId(el) {
    if (readonly || !ctx || !(el instanceof Element) || el.closest(".fv-state,.fv-more")) return null;
    const nid = el.closest(GRAB)?.closest(".fv-node")?.dataset.node;
    return nid && ctx.cells.has(nid) ? nid : null;
  }
  const worldAt = (pt) => { const p = rel(pt); return { x: (p.x - cam.x) / cam.s, y: (p.y - cam.y) / cam.s }; };
  const lerpN = (a, b, t) => a + (b - a) * t;
  function cellAt(w) {
    const L = ctx.L, t = Math.min(1, Math.max(0, curT));
    const pick = (list, v, pos, size) => {
      let best = null, bd = Infinity;
      for (const it of list) {
        const a = pos(it), b = a + size(it), d = v < a ? a - v : v > b ? v - b : 0;
        if (d < bd) { bd = d; best = it; }
      }
      return best;
    };
    const col = pick(L.cols, w.x, (c) => c.x, (c) => c.w);
    const rows = L.rowsSM.map((r, i) => ({ r: r.r, virt: r.virt, y: lerpN(r.y, L.rowsSC[i].y, t), h: lerpN(r.h, L.rowsSC[i].h, t) }));
    const row = pick(rows, w.y, (r) => r.y, (r) => r.h);
    return col && row ? { col: col.c, row: row.r, x: col.x, w: col.w, y: row.y, h: row.h, virt: !!(col.virt || row.virt) } : null;
  }
  function showDrop(c) {
    dropCell.classList.toggle("on", !!c);
    if (!c) return;
    dropCell.style.left = `${c.x}px`; dropCell.style.top = `${c.y}px`; dropCell.style.width = `${c.w}px`; dropCell.style.height = `${c.h}px`;
  }
  function beginDrag() {
    const el = nodeEls.get(ptr.node);
    if (!el) { ptr.node = null; stage.classList.add("panning"); return; }   // вузол зник посеред жесту: тягнемо тло
    ptr.drag = true;
    last = null;                                  // перетягування не стає першим кліком подвійного
    ptr.flowId = ctx?.flow.id ?? null;            // жест належить СВОМУ флоу: show() іншого (чи readonly) його скасовує
    ptr.o0 = offs.get(ptr.node) ?? { x: 0, y: 0 };   // вузол із очікуваним збереженням стартує з поточної видимої позиції
    settling.delete(ptr.node);                    // новий жест перебиває попереднє «очікування збереження»
    el.classList.remove("back");
    el.classList.add("dragging");
    stage.classList.add("moving");
  }
  function placeDrag(pt) {
    const el = nodeEls.get(ptr.node);
    if (!el || !ctx) return;
    const w = worldAt(pt);
    setOff(ptr.node, ptr.o0.x + w.x - ptr.w0.x, ptr.o0.y + w.y - ptr.w0.y);
    showDrop(ptr.cell = cellAt(w));
  }
  function moveDrag(pt) {
    apLast = { clientX: pt.clientX, clientY: pt.clientY };
    placeDrag(pt);
    if (!apRaf) { apT = performance.now(); apRaf = requestAnimationFrame(apStep); }
  }
  /* Автопан, як у Figma: біля краю стадії полотно їде саме, навіть коли рука стоїть. Зупиняється відпусканням і скасуванням жесту. */
  function apStep(now) {
    apRaf = 0;
    if (dead || !(ptr?.drag || apExt) || !apLast) return;
    const r = root.getBoundingClientRect(), dt = Math.min(0.1, Math.max(0, (now - apT) / 1000));
    apT = now;
    const sp = (d) => (d < AP_ZONE ? Math.min(AP_MAX, 40 * (AP_ZONE - d)) : 0);
    const vx = sp(apLast.clientX - r.left) - sp(r.right - apLast.clientX), vy = sp(apLast.clientY - r.top) - sp(r.bottom - apLast.clientY);
    if (!vx && !vy) return;                       // рух указівника розбудить цикл знову
    cam = { ...cam, x: cam.x + vx * dt, y: cam.y + vy * dt };
    apply();
    if (ptr?.drag) placeDrag(apLast);
    apRaf = requestAnimationFrame(apStep);
  }
  function stopAutopan() { cancelAnimationFrame(apRaf); apRaf = 0; apLast = null; apExt = false; }
  /** Автопан для жестів ПОЗА перетягуванням вузла (протягування стрілки з порта, Т-Б11): `pt` — `{clientX, clientY}` указівника,
   *  `null` — зупинити. Камера їде, поки указівник у смузі біля краю стадії; перемалювати те, що тягнуть, — справа викликача (подія `camera`). */
  function autopan(pt) {
    if (dead) return;
    if (!pt) { stopAutopan(); return; }
    if (!finite(pt.clientX) || !finite(pt.clientY)) return;
    apExt = true;
    apLast = { clientX: pt.clientX, clientY: pt.clientY };
    if (!apRaf) { apT = performance.now(); apRaf = requestAnimationFrame(apStep); }
  }
  const inRect = (r, e) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  function outsideStage(e) {
    if (!inRect(root.getBoundingClientRect(), e)) return true;
    return [zoomBox, legend.classList.contains("open") ? legend : null, mini.classList.contains("off") ? null : mini]
      .some((el) => el && inRect(el.getBoundingClientRect(), e));
  }
  /** Скасувати активне перетягування: вузол вдома, нічого не збережено, автопан зупинено (show() іншого флоу, readonly, Esc, втрата вказівника). */
  function cancelDrag() {
    const p = ptr;
    if (!p?.drag) return;
    ptr = null;
    stage.classList.remove("panning");
    try { root.releasePointerCapture(p.id); } catch { /* вже відпущено */ }
    endDrag(p, null, false);
  }
  /** Кінець жесту. `commit` — лише для `pointerup`: скасований жест (`pointercancel`) нічого не зберігає. */
  function endDrag(p, e, commit) {
    const id = p.node, el = nodeEls.get(id);
    stopAutopan();
    stage.classList.remove("moving");
    showDrop(null);
    el?.classList.remove("dragging");
    const home = () => clearOff(id);
    /* Зберігаємо лише в СВОЄМУ флоу, не в readonly і лише коли відпущено над стадією (не за її межами, не над мінікартою/легендою/«100 %»). */
    const live = commit && e && ctx && ctx.flow.id === p.flowId && !readonly && !outsideStage(e);
    const from = ctx?.cells.get(id), c = live && from ? cellAt(worldAt(e)) : null;
    if (!c || (c.col === from.col && c.row === from.row)) { home(); return; }
    const changes = [{ nodeId: id, cell: { col: c.col, row: c.row } }];
    for (const [other, k] of ctx.cells) if (other !== id && k.col === c.col && k.row === c.row) changes.push({ nodeId: other, cell: { col: from.col, row: from.row } });
    const tok = { cell: { col: c.col, row: c.row } };
    settling.set(id, tok);
    const flowId = ctx.flow.id;
    let res;
    try { res = deps.onSavePos?.(flowId, changes); } catch { res = false; }
    Promise.resolve(res).then((r) => r !== false, () => false).then((ok) => {
      if (dead || settling.get(id) !== tok) return;
      settling.delete(id);
      const n = nodeEls.get(id);
      if (!n) return;
      if (ok) { clearOff(id); return; }                                 // успіх: оболонка перемалює вузол на новому місці
      n.classList.add("back");                                          // відмова: вузол плавно повертається на місце
      clearOff(id);
      setTimeout(() => n.classList.remove("back"), 260);
    });
  }

  /* ── жести: усе на `root`, не на `document` ── */
  const rel = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  function onWheel(e) {
    /* ⌘/ctrl + колесо над панеллю без `preventDefault` масштабувало б сторінку браузера, а не полотно. */
    if (e.target.closest?.(".fv-legend")) { if (e.ctrlKey || e.metaKey) e.preventDefault(); return; }
    /* Колесо над панеллю коментатора — ЇЇ прокрутка; над піном — рух і зум полотна (пін не краде основний жест). Справжня ціль — у shadow root: `composedPath()[0]`. */
    if (e.target.closest?.("[data-comment-layer]") && !e.composedPath?.()[0]?.closest?.(".cp")) return;
    e.preventDefault();
    cancelFly();
    if (e.ctrlKey || e.metaKey) {
      const p = rel(e);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? PINCH_K : WHEEL_K)));
    } else if (e.shiftKey && !e.deltaX) {
      cam = { ...cam, x: cam.x - e.deltaY }; apply();
    } else {
      cam = { ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY }; apply();
    }
  }

  let ptr = null;
  function onDown(e) {
    if (legend.classList.contains("open") && !e.target.closest?.(".fv-legend,.fv-show-btn")) setLegend(false);   // клік по тлу закриває «Показати»
    if (e.button !== 0 || e.target.closest?.(UI) || (ptr && ptr.id !== e.pointerId)) return;     // другий палець не перекриває перший
    /* `target` — для T9: під захопленням указівника `click` падає на `root`, тож клік по вузлу/ребру виводиться з `pointerup` і цього елемента.
       Г3: «Рука» (H чи пробіл) вузлів не тягне й нічого не вибирає — лише панорамує; «Вказівник» з порожнього полотна малює рамку. */
    const mode = ptrMode();
    const node = lock || mode === "hand" ? null : grabId(e.target);              // під замком вузли не тягнуть: тло панорамується, вузол лишається на місці
    const marq = mode === "select" && !lock && !node && edgeAt(e.target) === null && !refAt(e.target) && !e.target.closest?.(".fv-tg")
      ? { add: addsToSel(e), base: sel.slice(), w0: worldAt(e), shown: null } : null;
    ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, target: e.target,
      node, w0: node ? worldAt(e) : null, drag: false, cell: null, hand: mode === "hand", marq };
    try { root.setPointerCapture(e.pointerId); } catch { /* синтетична подія без активного вказівника */ }
  }
  function onMove(e) {
    overStage = true;
    if (!ptr) { hoverAt(e); return; }
    if (e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (!ptr.moved && Math.hypot(dx, dy) > 4) {       // менше 4 px — це клік, а не пан, рамка чи перетягування вузла
      ptr.moved = true;
      cancelFly();
      if (ptr.node) beginDrag(); else if (ptr.marq) beginMarq(); else stage.classList.add("panning");
    }
    if (!ptr.moved) return;
    if (ptr.drag) { moveDrag(e); return; }
    if (ptr.marq) { moveMarq(e); return; }
    cam = { ...cam, x: ptr.cx + dx, y: ptr.cy + dy };
    apply();
  }
  function onUp(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = ptr;
    ptr = null;
    stage.classList.remove("panning");
    try { root.releasePointerCapture(e.pointerId); } catch { /* вже відпущено */ }
    if (p.drag) { endDrag(p, e, e.type === "pointerup"); return; }       // перетягування ніколи не вибирає вузол
    if (p.marq && p.moved) { endMarq(p, e.type === "pointerup"); return; }   // Г3: рамка; `pointercancel` повертає вибір, що був до жесту
    if (!p.moved && e.type === "pointerup") onClick(p.target, e, p.hand);       // Г3: клік «Рукою» нічого не вибирає (див. `onClick`)
  }
  const onLeave = () => { overStage = false; if (!ptr) setHover(null); };
  /* Указівник загублено (інше вікно, система перехопила): жест, що чекає pointerup, інакше висів би вічно. */
  function onLost(e) {
    if (ptr?.drag && e.pointerId === ptr.id) cancelDrag();
    else if (ptr?.marq && e.pointerId === ptr.id) cancelMarq();
  }
  function onBlur() {
    cancelDrag();
    cancelMarq();
    if (space) { space = false; paintPointer(); }                    // Г3: keyup пробілу в іншому вікні сюди не дійде
    if (miniId !== null) { try { mini.releasePointerCapture(miniId); } catch { /* вже відпущено */ } miniId = null; mini.classList.remove("drag"); }
  }

  /* ── Г3: рамка вибору (V + тягнення по порожньому полотну, DГ6) ──
     Влучання — в ЕКРАННИХ координатах проти «лиць» вузлів на поточній камері (`refRect` → `faceBox`): рамка однаково працює і з сьогоднішнім морфом коробок
     за зумом, і з «однією коробкою» Г2 (там зміниться лише `faceBox`). Початок рамки — у СВІТОВИХ px, тож колесо посеред жесту її не зриває. Рамка бере лише
     вузли (екрани, рішення, Старт/Фініш, підфлоу) — не стани й не ребра: їх додають Shift+кліком. Наживо лише малюємо `.sel`; `select` і `onSelect` — на відпусканні. */
  function nodeBoxesNow() {
    const out = [];
    if (!ctx) return out;
    for (const n of ctx.flow.nodes) {
      if (!KINDS[n.kind] || !nodeEls.has(n.id)) continue;
      const r = refRect(n.id);
      if (r) out.push({ id: n.id, ...r });
    }
    return out;
  }
  function beginMarq() {
    const m = ptr.marq;
    last = null;                                      // рамка не стає першим кліком подвійного
    if (!m.add && sel.length) userSelectMany([]);     // без Shift рамка починає новий вибір: старий знято одразу (панель дій зникає з-під руки)
    m.shown = sel.slice();                            // останнє, про що сповіщено
    marqEl = mk("div", "fv-marq");
    stage.append(marqEl);
    stage.classList.add("marquee");
  }
  function moveMarq(e) {
    const m = ptr.marq, r = normRect(toScreen(m.w0.x, m.w0.y), rel(e));
    marqEl.style.left = `${r.x0}px`; marqEl.style.top = `${r.y0}px`;
    marqEl.style.width = `${r.x1 - r.x0}px`; marqEl.style.height = `${r.y1 - r.y0}px`;
    const next = marqueeSel(m.base, r, nodeBoxesNow(), m.add);
    if (!selSame(next, sel)) { sel = next; paintSel(); }
  }
  /** Кінець рамки: `commit` — відпущено (лишається те, що в рамці); інакше (Esc, `pointercancel`, втрата вказівника, зміна режиму) — вибір, що був до жесту. */
  function endMarq(p, commit) {
    marqEl?.remove(); marqEl = null;
    stage.classList.remove("marquee");
    const m = p.marq, fin = commit ? sel : m.base;
    sel = m.shown ?? m.base;
    if (selSame(fin, sel)) { paintSel(); return; }
    userSelectMany(fin);
  }
  function cancelMarq() {
    const p = ptr;
    if (!p?.marq) return;
    ptr = null;
    stage.classList.remove("panning");
    try { root.releasePointerCapture(p.id); } catch { /* вже відпущено */ }
    if (p.moved) endMarq(p, false);
  }

  /* ── ховер, вибір, подвійний клік ──
     Під захопленням указівника `click` падає на `root`, тож клік виводиться з `pointerup` і елемента, на якому почалось
     натискання. Ціль — вузол (`n`), стан (`n#st`) або ребро (індекс у `flow.edges`). */
  const edgeIdx = (el) => { const k = el?.dataset?.e; return k === undefined ? null : Number(k); };
  function refAt(el) {
    const st = el.closest?.(".fv-state");
    if (st) return st.dataset.ref ?? null;
    return el.closest?.(".fv-node")?.dataset.node ?? null;
  }
  function edgeAt(el) {
    const h = el.closest?.(".fv-hit") ? el.closest("g") : el.closest?.(".fv-lbl, .fv-row[data-e]");
    return edgeIdx(h);
  }
  /** Екранний прямокутник вузла чи стану — для гістерезису ховера. */
  function refRect(ref) {
    const top = ref.split("#")[0];
    if (ref.includes("#")) {
      const el = nodeEls.get(top)?.querySelector(`.fv-state[data-ref="${CSS.escape(ref)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect(), b = root.getBoundingClientRect();
      return { x0: r.left - b.left, y0: r.top - b.top, x1: r.right - b.left, y1: r.bottom - b.top };
    }
    const B = faceBox(top, curT);
    return B ? { x0: cam.x + B.x * cam.s, y0: cam.y + B.y * cam.s, x1: cam.x + (B.x + B.w) * cam.s, y1: cam.y + (B.y + B.h) * cam.s } : null;
  }
  function nearRef(ref, e) {
    const r = refRect(ref);
    if (!r) return false;
    const p = rel(e);
    return p.x > r.x0 - HYST && p.x < r.x1 + HYST && p.y > r.y0 - HYST && p.y < r.y1 + HYST;
  }
  /** Єдиний ховер: вузол/стан (`onHover` оболонці) або ребро (лише підсвітка). */
  function setHover(h) {
    const nid = h?.type === "node" ? h.id : null, eid = h?.type === "edge" ? h.id : null;
    if (nid === hovId && eid === hovEdge) return;
    const prev = hovId;
    hovId = nid; hovEdge = eid;
    paintHov();
    emit("hover", undefined);
    if (prev !== hovId) deps.onHover?.(hovId);
  }
  function hoverAt(e) {
    const el = e.target;
    if (dead || !(el instanceof Element)) return;
    if (el.closest(UI)) { setHover(null); return; }
    const ei = edgeAt(el);
    if (ei !== null) { setHover({ type: "edge", id: ei }); return; }
    const ref = refAt(el);
    /* Вийшли за кадр, але ще поруч (по дорозі до сусіднього елемента): не гасимо, інакше ховер блимав би на межі. */
    if (!ref && hovId && nearRef(hovId, e)) return;
    setHover(ref ? { type: "node", id: ref } : null);
  }
  /** Вибір користувача (на відміну від `select()` оболонки): кличе `onSelect`, лише коли вибір справді змінився. Г3: `onSelect` отримує елемент одиночного
   *  вибору; група чи порожньо — `null` (панель шарів підсвічує один рядок). */
  function userSelectMany(list) {
    const next = selNorm(list);
    if (selSame(next, sel)) return;
    sel = next;
    paintSel();
    emit("select", undefined);
    deps.onSelect?.(selOne(sel));
  }
  const userSelect = (it) => userSelectMany(it ? [it] : []);
  /** `hand` (Г3) — клік «Рукою» (H чи пробіл): ціль іншого флоу й плашка довгої сторінки працюють, а вибору й подвійного кліку нема. */
  function onClick(target, e, hand = false) {
    if (dead || !(target instanceof Element) || target.closest(UI)) return;
    /* Ціль переходу в іншому флоу: клік по ній відкриває той флоу (а не виділяє ребро). */
    const fl = target.closest(".fv-tg[data-flow]");
    if (fl) { deps.onOpenFlow?.(fl.dataset.flow); return; }
    /* Плашка довгої сторінки: розгорнути/згорнути цей кадр; вибору вузла не міняє. */
    const mo = target.closest(".fv-more");
    if (mo) { const id = mo.dataset.more; if (id) setFull([id], fullMap.get(id) !== true); return; }
    if (hand) { last = null; return; }
    if (lock === "comment") { lockedClick(target); return; }
    const ei = edgeAt(target), ref = ei === null ? refAt(target) : null;
    const it = ei !== null ? { type: "edge", id: ei } : ref ? { type: "node", id: ref } : null;
    /* Г3: Shift+клік «Вказівником» додає елемент до вибору чи знімає з нього; Shift+клік по порожньому вибір лишає. Подвійного кліку тут нема. */
    if (pointer === "select" && addsToSel(e)) { last = null; if (it) userSelectMany(selToggle(sel, it)); return; }
    userSelect(it);
    const key = ei !== null ? `e${ei}` : ref ? `n${ref}` : null, now = performance.now();
    const dbl = key && last && last.key === key && now - last.t < DBL_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6;
    last = dbl || !key ? null : { key, t: now, x: e.clientX, y: e.clientY };
    if (dbl && !handleDbl(target, e, ei, ref) && ref) openByRef(ref);
  }
  /** Є кадр (зображення сторінки), на який ставлять пін: екран із ключем знімка або його стан із ключем. Старт, Фініш, рішення, підфлоу, чернетки — ні. */
  function hasFrame(ref) {
    const [top, st] = String(ref).split("#"), n = ctx?.byId.get(top);
    if (!n || n.kind !== "screen") return false;
    if (st === undefined) return n.key != null;
    return n.states.find((x) => x.id === st)?.key != null;
  }
  /** Клік під замком `comment`: вузол чи ребро БЕЗ кадру — гачок оболонки (`deps.onLockedClick(ref)`: вузол — `n`/`n#st`, ребро — `edge:<індекс>`); кадр — нічого (його бере коментатор). */
  function lockedClick(target) {
    const ei = edgeAt(target), ref = ei === null ? refAt(target) : null;
    const hit = ei !== null ? `edge:${ei}` : ref && !hasFrame(ref) ? ref : null;
    if (hit === null) return;
    try { deps.onLockedClick?.(hit); } catch { /* збій оболонки не ламає полотно */ }
  }
  /** Подвійний клік у редагуванні: що саме вдарили — підпис ребра (`label`, `of: "edge"`), ребро, підпис кадру (`label`, `of: "node"`), тіло екрана
   *  (`frame`) чи інший вузол. Подія `dbl` іде завжди; `deps.onDblClick(info)` → `true` — оболонка обробила, типової дії етапу А
   *  (`openByRef`) нема; `false` чи нема залежності — типова. Колбек, що кинув, дорівнює `false`. */
  function handleDbl(target, ev, ei, ref) {
    let info;
    if (ei !== null) info = target.closest(".fv-lbl") ? { type: "label", id: ei, of: "edge" } : { type: "edge", id: ei };
    else if (ref && target.closest(".fv-head")) info = { type: "label", id: ref, of: "node" };
    else if (ref && target.closest(".fv-frame,.fv-sc")) info = { type: "frame", id: ref };
    else if (ref) info = { type: "node", id: ref };
    else return false;
    emit("dbl", { ...info, ev });
    let done = false;
    try { done = deps.onDblClick?.({ ...info, ev }) === true; } catch { done = false; }
    /* Далі — модулі редагування (`kit().claimDbl`): перший, що відповів `true`, забирає подію; кинув — дорівнює `false`. */
    if (!done) for (const fn of [...dblClaims]) { try { if (fn({ ...info, ev }) === true) { done = true; break; } } catch { /* збій модуля не ламає подвійний клік */ } }
    return done;
  }
  const dblClaims = new Set();
  /** Подвійний клік: підфлоу — його флоу; екран — на схемі лише летимо до нього, на кадрах відкриваємо сторінку; кадр стану — його сторінку
   *  (параметричний стан без власної сторінки — сторінку екрана + id стану). Ромб, Старт, Фініш — нічого. Відкриття лише читає. */
  function openByRef(ref) {
    const [top, st] = ref.split("#"), n = ctx?.byId.get(top);
    if (!n) return;
    if (n.kind === "sub") { if (n.flow) deps.onOpenFlow?.(n.flow); return; }
    if (n.kind !== "screen") return;
    if (st !== undefined) {
      if (curT < 0.5) return;                                   // кадри станів видно лише на кадрах
      const sd = n.states.find((x) => x.id === st);
      if (sd) deps.onOpenPage?.(sd.page ?? n.page, sd.page ? null : sd.id);
      return;
    }
    if (curT < 0.5) focus(top);
    else if (n.key != null && n.page != null) deps.onOpenPage?.(n.page, null);   // чернетка без сторінки: відкривати нічого (оболонка перемкнулась би на «Макет» без сторінки)
  }
  /** Esc знімає вибір — лише коли оболонка дозволила клавіші й вибір є; інакше подію не чіпаємо (драбинка Escape оболонки). */
  function onKey(e) {
    if (dead) return;
    if (e.target instanceof Element && e.target.closest(".fv-ied,[data-comment-layer]")) return;     // друкують у полі правки чи формі коментаря: гарячі клавіші полотна мовчать
    /* Поки вузол тягнуть: Esc скасовує жест (і споживається), решта клавіш полотна мовчить (камера не мусить летіти з-під руки). */
    if (ptr?.drag) {
      if (e.key === "Escape") { cancelDrag(); e.preventDefault(); }
      return;
    }
    /* Плашка довгої сторінки — кнопка: Enter і Пробіл перемикають, поки фокус на ній. */
    if ((e.key === "Enter" || e.key === " ") && !e.repeat && e.target instanceof Element && root.contains(e.target)) {
      const mo = e.target.closest(".fv-more");
      if (mo?.dataset.more) { setFull([mo.dataset.more], fullMap.get(mo.dataset.more) !== true); e.preventDefault(); return; }
    }
    /* Г3: пробіл — тимчасова «Рука» (DГ6), лише коли указівник над полотном, фокус не стоїть на чомусь поза полотном (кнопка оболонки, картка) і клавіші полотна
       дозволені (не в полі, без діалогу й «Коментарів»). Автоповтор теж споживаємо: сторінка не гортається. Інакше пробіл лишається клавіатурі (кнопки, прапорці). */
    if (spaceKey(e)) {
      if (space) { e.preventDefault(); return; }
      /* Фокус усередині полотна теж не завжди «наш»: на кнопці (зум, «Показати» легенди, кнопки панелі дій і плашки) пробіл — її клавіатурна активація, її не крадемо. */
      const a = document.activeElement, focusOk = !a || a === document.body || a === document.documentElement
        || (root.contains(a) && !a.closest("button, a, summary, input, textarea, select, [role=button], [contenteditable]"));
      if (!ptr && !e.repeat && overStage && focusOk && deps.keysEnabled?.(e) === true) { space = true; paintPointer(); e.preventDefault(); return; }
    }
    /* Г3: поки тягнуть рамку — Esc скасовує її (вибір — як до жесту), решта клавіш полотна мовчить. */
    if (ptr?.marq && ptr.moved) {
      if (e.key === "Escape") { cancelMarq(); e.preventDefault(); }
      return;
    }
    if (e.key === "Escape") {
      /* Найвужчий щабель драбинки Escape: відкрита легенда закривається першою й споживає подію (вибір лишається). */
      if (legend.classList.contains("open")) {
        if (!deps.keysEnabled?.(e)) return;
        setLegend(false); e.preventDefault();
        return;
      }
      if (!sel.length) return;
      if (!deps.keysEnabled?.(e)) return;
      sel = [];
      paintSel();
      emit("select", undefined);                     // Г3 (DГ3-12): рамка групи й плашка (`flow-edit.js`) зникають разом із вибором
      deps.onSelect?.(null);
      e.preventDefault();
      return;
    }
    const act = ctx ? flowKeyOf(e) : null;
    if (!act || !deps.keysEnabled?.(e)) return;
    if (act === "fit") { fitNow(FLY_MS); e.preventDefault(); return; }
    if (act === "sel") {
      const one = selNodeId();
      if (one !== null) { focus(one); e.preventDefault(); }
      return;
    }
    if (act === "reset") {
      if (!canFit()) return;
      const cx = (W / 2 - cam.x) / cam.s, cy = (H / 2 - cam.y) / cam.s;
      flyTo({ s: 1, x: W / 2 - cx, y: H / 2 - cy }, 220);
      e.preventDefault();
      return;
    }
    /* N / ⇧N: наступний / попередній вузол основного шляху (по колу: без вибору ⇧N іде на ОСТАННІЙ вузол, N — на перший); немає шляху — нічого. */
    const path = mainPath(ctx.flow);
    if (!path.length) return;
    const cur = selNodeId(), i = cur !== null ? path.indexOf(cur) : -1;
    const j = i < 0 ? (act === "prev" ? path.length - 1 : 0) : (i + (act === "prev" ? -1 : 1) + path.length) % path.length;
    userSelect({ type: "node", id: path[j] });
    focus(path[j]);
    e.preventDefault();
  }
  /** Г3: відпустили пробіл — «Рука» знята (жест, що вже йде, доходить до кінця сам: `ptr.hand` узято на натисканні). */
  function onKeyUp(e) {
    if (!space || !(e.code === "Space" || e.key === " ")) return;
    space = false;
    paintPointer();
    e.preventDefault();
  }
  const onZoomBtn = () => fitNow(FLY_MS);

  /* ── «Показати»: легенда ліній, шари виду й кнопки довгих сторінок ──
     Збирається ОДИН раз; `paintLegend()` лише оновлює тексти (мова) й прапорці з `opts`. Усі тексти — з i18n, прапорці — `setOptions`. */
  const lg = { texts: [], boxes: new Map(), an: null, btn: null, tips: [] };
  function lgText(key, tag = "span", cls = "") {
    const el = mk(tag, cls);
    lg.texts.push([el, key]);
    return el;
  }
  function lgCheck(label, attr, name, cls = "fv-lg-ck", meta = null) {
    const inp = mk("input"); inp.type = "checkbox"; inp.dataset[attr] = name;
    lg.boxes.set(`${attr}:${name}`, inp);
    const ic = meta ? mk("span", "fv-lg-ic") : null;
    if (ic) ic.innerHTML = icoInline(meta.icon, 12);                      // сталий SVG з icons.js (P18)
    const lab = mk("label", cls, inp, ...(ic ? [ic] : []), lgText(label));
    if (meta) lg.tips.push([lab, meta.tip]);
    return lab;
  }
  function lgSample(kc) {
    const svg = svgEl("svg", "fv-lg-s");
    svg.setAttribute("width", "44"); svg.setAttribute("height", "12");
    const path = svgEl("path", `e ${kc}`), head = svgEl("path", `head ${kc}`);
    path.setAttribute("d", "M2 6H34"); head.setAttribute("d", "M34 2L42 6L34 10Z");
    svg.append(path, head);
    return svg;
  }
  function buildLegend() {
    const btn = mk("button", "fv-show-btn", lgText("fvShowAll"));
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    legend.id = `fv-legend-${++LG_SEQ}`;
    legend.setAttribute("role", "dialog");
    btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-controls", legend.id);
    zoomBox.prepend(btn);
    lg.btn = btn;
    lg.an = mk("div", "fv-lg-an", ...LAYERS.map((g) => lgCheck(AN_KEY[g], "an", g, "", LAYER_META[g])));
    const longBtn = (key, on) => { const b = lgText(key, "button"); b.type = "button"; b.dataset.long = on ? "1" : "0"; return b; };
    legend.append(
      lgText("fvLegend", "h6"),
      ...LEGEND_LINES.map(([cls, key]) => mk("div", "fv-lg-line", lgSample(cls), lgText(key))),
      lgText("fvLayers", "h6"),
      lgCheck("fvStates", "opt", "states"),
      lgCheck("fvAnatomy", "opt", "els"),
      lg.an,
      lgText("fvLongPages", "h6"),
      mk("div", "fv-lg-btns", longBtn("fvCollapseAll", false), longBtn("fvExpandAll", true)));
    btn.addEventListener("click", () => setLegend(!legend.classList.contains("open")));
    legend.addEventListener("change", (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (el.dataset.opt === "states" || el.dataset.opt === "els") setOptions({ [el.dataset.opt]: el.checked });
      else if (LAYERS.includes(el.dataset.an)) setOptions({ an: { [el.dataset.an]: el.checked } });
    });
    legend.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-long]");
      if (b) setFull(longIds(), b.dataset.long === "1");
    });
    paintLegend();
  }
  function setLegend(open) {
    legend.classList.toggle("open", open);
    lg.btn?.setAttribute("aria-expanded", String(open));
  }
  function paintLegend() {
    for (const [el, key] of lg.texts) setText(el, tr(key));
    for (const [el, key] of lg.tips) el.title = tr(key);
    for (const [id, inp] of lg.boxes) {
      const [attr, name] = id.split(":");
      inp.checked = attr === "opt" ? !!opts[name] : !!opts.an[name];
    }
    lg.an?.classList.toggle("off", !opts.els);
    for (const inp of lg.an?.querySelectorAll("input") ?? []) inp.disabled = !opts.els;    // не лише pointer-events: з клавіатури теж недоступні
    legend.setAttribute("aria-label", tr("fvShowAll"));
  }

  buildLegend();
  root.addEventListener("wheel", onWheel, { passive: false });
  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", onUp);
  root.addEventListener("pointercancel", onUp);
  root.addEventListener("lostpointercapture", onLost);
  window.addEventListener("blur", onBlur);
  root.addEventListener("pointerleave", onLeave);
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKeyUp);
  zoomBtn.addEventListener("click", onZoomBtn);

  /* Розмір root змінюється й без нашої участі (панель, вікно): камера мусить знати новий W×H, а той, хто
     показав порожній root, дочекається першого розміру й лише тоді впишеться. */
  const ro = new ResizeObserver(() => {
    if (dead) return;
    const untouched = camUntouched();          // до зміни розміру: камера ще дорівнює автоматичному вписуванню?
    const was = { w: cw, h: ch };
    W = root.clientWidth; H = root.clientHeight;
    relayout();                      // root міг бути без розмірів, коли міряли «під кадром»
    if ((needFit || untouched) && canFit()) fitNow(0);
    else { cam = keepCentre(cam, was, { w: W, h: H }); apply(); }   // UI-14: панель стиснула полотно — центр виду лишається
    if (canFit()) { cw = W; ch = H; }          // ідемпотентність: після цього `show()` бачить «розмір не змінився» і вдруге не зсуває
  });
  ro.observe(root);
  W = root.clientWidth; H = root.clientHeight;
  if (canFit()) { cw = W; ch = H; }
  setWorld();
  /* Шрифти догрузились — чипи й рядки анатомії переносяться інакше, а виміряна висота «під кадром» застаріла. Усе (в т.ч. перша
     готовність, що могла статись до `show()`) — через той самий кадровий шедулер, що й відповіді геометрії. */
  if (document.fonts) {
    fontsHook = () => scheduleFrame();
    document.fonts.addEventListener?.("loadingdone", fontsHook);
    document.fonts.ready?.then(fontsHook, () => {});
  }

  /* ── API ── */
  function show({ parsed, flowId, width, scope: sc, readonly: ro, edit: ed, lite: lt } = {}) {
    if (dead) return;
    lite = !!lt;
    if (lite) { mini.remove(); legend.remove(); } else if (!mini.isConnected) stage.append(mini, legend);
    if (ptr?.drag && (ro || sc !== scope || flowId !== ctx?.flow.id)) cancelDrag();
    if (ptr?.marq && (ro || sc !== scope || flowId !== ctx?.flow.id)) cancelMarq();
    readonly = !!ro;
    edit = !!ed && !readonly;                        // `readonly` сильніший: v1-файл чи режим читання змістових жестів не дістане
    stage.classList.toggle("editing", edit);
    /* Розгорнуті довгі екрани — окремий список на ітерацію й флоу (`scope` = «ітерація|флоу|ширина»). */
    const tag = deps.scope?.();                      // flow-2c П Т-В15-fix2: «<простір>:<задача>» — id ітерацій (`it1`…) повторюються між задачами; без `deps.scope` ключ як був
    const fk = `${tag ? `${tag}:` : ""}${String(sc ?? "").split("|")[0]}:${flowId}`;
    if (fk !== fullKey) {
      fullKey = fk;
      try { fullMap = readFull(storage.get(`${FULL_KEY}:${fk}`)); } catch { fullMap = new Map(); }   // сховище може кидати (приватний режим)
      extraH.clear(); longH.clear();
    }
    /* Вибрані ребра — це ІНДЕКСИ в `flow.edges`, а список ребер зсувається: власну чернетку прибирають фізично (`splice`), відкат вставляє назад, агент
       може переставити ребра. Той самий флоу (scope і flowId не змінились) — памʼятаємо ідентичність вибраних ребер (сирі from/to/el) і після нового
       розкладу шукаємо їх за нею, інакше рамка групи обгортала б чужі ребра, а Delete прибрав би те, чого ніхто не вибирав. */
    const edgeKey = (e) => (typeof e?.rawFrom === "string" && typeof e.rawTo === "string" ? `${e.rawFrom}\u0000${e.rawTo}\u0000${e.el ?? ""}` : null);
    const oldIds = sc === scope && ctx && flowId === ctx.flow.id
      ? sel.map((x) => (x.type === "edge" ? edgeKey(ctx.flow.edges[x.id]) : null)) : null;
    /* Вузли вибору, що були живі в СТАРОМУ розкладі: власну чернетку-вузол прибирають фізично (Р9), і мертвий елемент у `sel` ламав би групу (`selection()` не
       одиночний, `selectionAll()` — одинак): ні плашки, ні панелі. Вузол, якого не було й раніше (оболонка вибрала щойно створений до перемальовки), лишаємо. */
    const wasLive = oldIds ? sel.map((x) => x.type === "node" && refLive(x.id)) : null;
    ctx = layout(parsed, flowId, width ?? 1280);
    let selMoved = false;
    if (oldIds && sel.length) {
      const edges = ctx.flow.edges, used = new Set(), next = [];
      sel.forEach((x, n) => {
        if (x.type !== "edge") { if (!(wasLive[n] && !refLive(x.id))) next.push(x); return; }   // вузол, що був живий і зник, — геть
        const k = oldIds[n];
        if (k === null || k === undefined) { if (x.id < edges.length) next.push(x); return; }   // похідне ребро без сирого запису: ідентичності нема — лишаємо індекс, поки він живий
        let i = edgeKey(edges[x.id]) === k && !used.has(x.id) ? x.id : -1;   // той самий індекс, якщо там і далі воно
        if (i < 0) i = edges.findIndex((e, j) => !used.has(j) && edgeKey(e) === k);   // дублі — перше невикористане збігання
        if (i < 0) return;                                               // ребра вже нема — з вибору геть
        used.add(i);
        next.push(x.id === i ? x : { type: "edge", id: i });
      });
      if (next.length !== sel.length || next.some((x, n) => x !== sel[n])) { sel = next; selMoved = true; }
    }
    curT = -1;                       // вузли ставляться наново під t поточної камери
    /* UI-14, миттєві зміни розміру: `render()` оболонки міг прийти ПІСЛЯ того, як панель стиснула полотно, але ДО колбека `ResizeObserver`. Тоді центр виду
       компенсуємо тут (від останнього підігнаного розміру `cw×ch`), а колбек побачить `cw×ch == новий` і не зсуне вдруге. Вписаній камері (її вперіщить
       `fitNow`/`autoRefit`) і новому `scope` компенсація не потрібна. `W/H` лишаються справжніми, у тому числі нулями: від них залежить `canFit()`. */
    const nw = root.clientWidth, nh = root.clientHeight;
    if (sc === scope && !needFit && !camUntouched()) cam = keepCentre(cam, { w: cw, h: ch }, { w: nw, h: nh });
    W = nw; H = nh;
    if (canFit()) { cw = W; ch = H; }
    /* Той самий `scope` — камеру лишаємо: `render()` оболонки викликається на безліч подій і щоразу
       перечитує флоу, а вписувати щоразу — відібрати в людини її зум. Інший `scope` — вписуємо. */
    if (sc !== scope) {
      scope = sc; needFit = true; fitCam = null;
      /* Вибір, ховер і пульс належать СВОМУ флоу: на іншому той самий `id` вузла означав би зовсім інший вузол
         (`a` є в кожному флоу), і вибір «воскресав» би там, де його ніхто не робив. */
      sel = []; hovId = null; hovEdge = null; pulseId = null; pulseEnd = 0; last = null;
      clearTimeout(pulseTimer);
    }
    /* Політ скасовуємо лише коли вписуємо: `render()` оболонки йде на кожну подію, і скасований посеред шляху
       політ заморозив би камеру на проміжному масштабі. */
    if (needFit && canFit()) cancelFly();
    buildNodes();                    // ПІСЛЯ скидання вибору іншого scope: reapply накладає те, що лишилось
    if (selMoved) {                  // вибір змістився разом з індексами (`buildNodes` уже перемалював `.sel`): рамка групи й плашка (`flow-edit.js`) читають новий; оболонка лише підсвічує рядок панелі
      emit("select", { moved: true });   // `moved`: це не новий вибір людини, а зсув даними — `flow-edit.js` не повертає плашку/панель, сховані після «Прибрати»
      deps.onSelect?.(selOne(sel));
    }
    zoomBtn.title = tr("fvFit");          // мова могла змінитись
    paintLegend();
    paintBadge();
    if (needFit && canFit()) fitNow(0); else { apply(); autoRefit(); }
    emit("render", undefined);
  }
  /** «Флоу ще чернетка — чекає на агента»: лише в режимі редагування (у читанні оболонка має власний бейдж у заголовку). */
  function paintBadge() {
    const want = edit && ctx?.flow.draft === true;
    if (want && !badge) { badge = mk("div", "fv-draft-badge"); stage.append(badge); }
    if (!want && badge) { badge.remove(); badge = null; }
    if (badge) setText(badge, tr("fvFlowDraft"));
  }

  const refsOf = (id) => [...root.querySelectorAll("[data-node],[data-ref]")]
    .filter((el) => el.dataset.node === id || el.dataset.ref === id);

  /* Ручки вибору — чотири квадрати 8×8 екранних px у кутах кадру вибраного вузла чи стану (лише декор: тягнуть за кадр).
     Г3: ручки — лише в ОДИНОЧНОГО вибору; у групи — контур на кожному й спільна рамка (`flow-edit.js`). Один прохід по DOM: рамка перемальовує це на кожному русі. */
  function paintSel() {
    for (const el of root.querySelectorAll(".fv-node.sel,.fv-state.sel")) el.classList.remove("sel");
    for (const h of root.querySelectorAll(".fv-handle")) h.remove();
    const want = new Set(sel.filter((x) => x.type === "node").map((x) => x.id)), one = sel.length === 1;
    if (want.size) for (const el of root.querySelectorAll("[data-node],[data-ref]")) {
      if (!want.has(el.dataset.node) && !want.has(el.dataset.ref)) continue;
      el.classList.add("sel");
      if (!readonly && one) for (const c of ["tl", "tr", "bl", "br"]) el.append(mk("i", `fv-handle ${c}`));
    }
    applyHL();
  }
  /** Г3: курсор і клас режиму на стадії: `fv-ptr-select` (стрілка), `fv-ptr-hand` (долоня; пробіл теж). Зміна режиму — подія `pointer`:
   *  `flow-edit.js` ховає порти під «Рукою» й під пробілом. */
  let paintedPtr = "pan";
  function paintPointer() {
    const m = ptrMode();
    stage.classList.toggle("fv-ptr-select", m === "select");
    stage.classList.toggle("fv-ptr-hand", m === "hand");
    if (m !== paintedPtr) { paintedPtr = m; emit("pointer", undefined); }
  }
  /** Г3: режим лівої кнопки від інструмента (`flow-edit.js`); невідоме — "pan". Посеред рамки зміна режиму її скасовує. */
  function setPointer(m) {
    const next = m === "select" || m === "hand" ? m : "pan";
    if (dead || next === pointer) return;
    pointer = next;
    cancelMarq();
    paintPointer();
  }
  function paintHov() {
    for (const el of root.querySelectorAll(".hov")) el.classList.remove("hov");
    if (hovId) for (const el of refsOf(hovId)) el.classList.add("hov");
    applyHL();
  }
  /* `select`/`hover` — виклики оболонки (панель шарів): `onSelect`/`onHover` не кличуться, це не жест користувача. */
  function select(s) {
    if (dead) return;
    sel = s?.type === "node" || (s?.type === "edge" && Number.isInteger(s.id)) ? selNorm([s]) : [];
    paintSel();
    emit("select", undefined);
  }
  function hover(id) {
    if (dead) return;
    hovId = id || null; hovEdge = null;
    paintHov();
    emit("hover", undefined);
  }

  /** Куди полетить камера на `focus(id)`: `null` — летіти нікуди (нема вузла чи розмірів). */
  function focusTarget(top) {
    const b = boxAt(top, 1);
    if (!b || !canFit()) return null;
    return fitTarget({ x: b.x - 140, y: b.y - 170, w: b.w + 280, h: Math.min(b.h, ctx.d.FOLD) + 290 }, view(), 0.55, 30);
  }
  /** Куди полетить камера на `focus(ref, {withNext, minS})` (Т-В7a). `ref` = `n#st` — кадр СТАНУ (його прямокутник міряється в DOM, як `rectOf`;
   *  не виміряний — вузол). `withNext` (id вузла) — обʼєднана коробка двох вузлів із тими самими полями (140/170/280/290), якщо в ній масштаб
   *  не менший за `minS`; інакше лише перший вузол. */
  function focusTargetFor(ref, { withNext, minS = FOCUS_MIN_S } = {}) {
    if (!ctx || !canFit()) return null;
    const [top, st] = String(ref).split("#");
    if (st !== undefined) {
      const r = rectOf(`${top}#${st}`);
      if (r) return fitTarget({ x: r.x - 140, y: r.y - 170, w: r.w + 280, h: r.h + 290 }, view(), 0.55, 30);
    }
    const single = focusTarget(top);
    if (!single || withNext === undefined || withNext === null) return single;
    const a = boxAt(top, 1), b = boxAt(String(withNext).split("#")[0], 1);
    if (!a || !b) return single;
    const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
    const x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + Math.min(a.h, ctx.d.FOLD), b.y + Math.min(b.h, ctx.d.FOLD));
    const both = fitTarget({ x: x0 - 140, y: y0 - 170, w: x1 - x0 + 280, h: y1 - y0 + 290 }, view(), 0.55, 30);
    return both.s >= (finite(minS) ? minS : FOCUS_MIN_S) ? both : single;
  }
  /** Камера до вузла чи стану. Повертає Promise, що вирішується, коли політ скінчився (одразу, якщо польоту нема). */
  function focus(id, { pulse = false, withNext, minS } = {}) {
    if (dead) return Promise.resolve();
    const top = String(id).split("#")[0];
    const b = boxAt(top, 1);
    clearTimeout(pulseTimer);
    pulseId = null;
    for (const el of root.querySelectorAll(".pulse")) el.classList.remove("pulse");
    const target = focusTargetFor(id, { withNext, minS });
    if (!b || !target) return Promise.resolve();
    const flight = flyTo(target);
    if (pulse) {
      const el = world.querySelector(`.fv-node[data-node="${CSS.escape(top)}"]`);
      if (el) {
        void el.offsetWidth;                       // перезапуск анімації, якщо клас уже був
        el.classList.add("pulse");
        pulseId = top; pulseEnd = performance.now() + PULSE_MS;
        pulseTimer = setTimeout(() => el.classList.remove("pulse"), PULSE_MS);
      }
    }
    return flight;
  }

  function setOptions(partial) {
    if (dead) return;
    opts = mergeOpts(opts, partial);
    try { storage.set(OPTS_KEY, JSON.stringify(opts)); } catch { /* сховище недоступне — тримаємо в памʼяті */ }
    if (ctx) { buildNodes(); apply(); applyHL(); }
    paintLegend();
    emit("render", undefined);
  }

  function destroy() {
    if (dead) return;
    dead = true;
    settleWaiters();
    anAdd?.ied?.close(); anAdd = null;
    cancelFly();
    clearTimeout(pulseTimer);
    cancelAnimationFrame(frameRaf); frameRaf = 0; clearTimeout(settleT); settleT = 0; geoDirty.clear();
    if (fontsHook) document.fonts?.removeEventListener?.("loadingdone", fontsHook);
    fontsHook = null;
    ro.disconnect();
    root.removeEventListener("wheel", onWheel);
    root.removeEventListener("pointerdown", onDown);
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerup", onUp);
    root.removeEventListener("pointercancel", onUp);
    root.removeEventListener("lostpointercapture", onLost);
    window.removeEventListener("blur", onBlur);
    root.removeEventListener("pointerleave", onLeave);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("keyup", onKeyUp);
    zoomBtn.removeEventListener("click", onZoomBtn);
    mini.removeEventListener("pointerdown", onMiniDown);
    mini.removeEventListener("pointermove", onMiniMove);
    mini.removeEventListener("pointerup", onMiniUp);
    mini.removeEventListener("pointercancel", onMiniUp);
    mini.removeEventListener("lostpointercapture", onMiniUp);
    stopAutopan(); settling.clear();
    for (const set of listeners.values()) set.clear();
    nodeEls.clear(); belowH.clear(); longH.clear(); extraH.clear(); fullMap = new Map(); edgeRecs = []; geoCache.clear(); geoSeq.clear(); geoSig.clear(); geoOwners.clear(); routeCache.clear();
    root.classList.remove("fv-root");
    root.replaceChildren();
  }

  /* ── вузький шов для редагування (`flow-edit.js`, Т-Б10…): геометрія й розпізнавання цілей, але не сирий DOM-доступ до стану ── */
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const toWorld = (cx, cy) => { const r = root.getBoundingClientRect(); return { x: (cx - r.left - cam.x) / cam.s, y: (cy - r.top - cam.y) / cam.s }; };
  const toScreen = (wx, wy) => ({ x: cam.x + wx * cam.s, y: cam.y + wy * cam.s });
  /** Світовий прямокутник вузла (`n`) чи кадру стану (`n#st`; міряється в DOM) під поточним `t`. `withAnatomy` додає те, що лежить під кадром
   *  (розгорнуту довгу сторінку, анатомію й стани) — лише на кадрах: у схемі його немає. */
  function rectOf(ref, { withAnatomy = false } = {}) {
    if (!ctx || typeof ref !== "string") return null;
    const [top, st] = ref.split("#");
    if (st !== undefined) {
      const el = nodeEls.get(top)?.querySelector(`.fv-state[data-ref="${CSS.escape(ref)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect(), b = root.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return null;
      return { x: (r.left - b.left - cam.x) / cam.s, y: (r.top - b.top - cam.y) / cam.s, w: r.width / cam.s, h: r.height / cam.s };
    }
    const bx = boxAt(top, curT);
    if (!bx) return null;
    if (!withAnatomy || curT <= 0) return { x: bx.x, y: bx.y, w: bx.w, h: bx.h };
    const f = faceBox(top, curT);
    return { x: f.x, y: f.y, w: f.w, h: f.h + (belowH.get(top) ?? 0) };
  }
  /** Екранна (відносно стадії) середина ламаної `i`-го ребра: там, де стоїть підпис. `null` — ребра нема чи воно зараз не малюється. */
  function edgeAnchor(i) {
    if (dead || !ctx) return null;
    draw();                                         // актуалізувати: чисте панорамування лише зсуває шари від останнього повного малювання
    const rec = edgeRecs.find((r) => r.i === i);
    if (!rec?.mid || rec.g.style.display === "none") return null;
    const b = drawBase;
    return { x: rec.mid[0] + (b ? cam.x - b.x : 0), y: rec.mid[1] + (b ? cam.y - b.y : 0) };
  }
  /** Екранні (відносно стадії) кінці ламаної `i`-го ребра: де стоїть початок і вістря стрілки (ручки перепідключення, Т-Б11). `null` — ребра нема чи воно не малюється. */
  function edgeEnds(i) {
    if (dead || !ctx) return null;
    draw();
    const rec = edgeRecs.find((r) => r.i === i);
    if (!rec?.ends || rec.g.style.display === "none") return null;
    const b = drawBase, dx = b ? cam.x - b.x : 0, dy = b ? cam.y - b.y : 0;
    const [s, e] = rec.ends;
    return { from: { x: s[0] + dx, y: s[1] + dy }, to: { x: e[0] + dx, y: e[1] + dy } };
  }
  /** Світовий прямокутник клітинки під світовою точкою (той самий пошук, що в `cellAt`; для підсвітки цілі стрілки). `null` — нема розкладки. */
  function cellBoxKit(wx, wy) {
    if (!ctx || !finite(wx) || !finite(wy)) return null;
    const c = cellAt({ x: wx, y: wy });
    return c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null;
  }
  /** Клітинка сітки під світовою точкою — ТОЙ САМИЙ код, що в перетягуванні вузла (за `rec.c`/`rec.r`, не за індексом масиву). `virt` — віртуальна в кінці. */
  function cellAtKit(wx, wy) {
    if (!ctx || !finite(wx) || !finite(wy)) return null;
    const c = cellAt({ x: wx, y: wy });
    if (!c) return null;
    return c.virt ? { col: c.col, row: c.row, virt: true } : { col: c.col, row: c.row };
  }
  /** Намір редагування — в оболонку (`deps.onIntent`). Полотно саме нічого не пише; збій залежності не валить жест. */
  async function intent(it) {
    const fn = deps.onIntent;
    if (typeof fn !== "function") return { ok: false, reason: "no-handler" };
    try {
      const r = await fn(it);
      return r && typeof r === "object" ? r : { ok: false, reason: "bad-reply" };
    } catch { return { ok: false, reason: "error" }; }
  }
  /** Г3: кілька намірів ОДНИМ кроком ⌘Z (`deps.onIntents` → контролер `commitMany`). Без цієї залежності (фікстура) — по одному через `intent`; відповідь — перша відмова чи `{ok: true}`. */
  async function intents(list) {
    const items = Array.isArray(list) ? list : [];
    const fn = deps.onIntents;
    if (typeof fn === "function") {
      try { const r = await fn(items); return r && typeof r === "object" ? r : { ok: false, reason: "bad-reply" }; } catch { return { ok: false, reason: "error" }; }
    }
    let bad = null;
    for (const it of items) { const r = await intent(it); if (!r.ok && !bad) bad = r; }
    return bad ?? { ok: true };
  }
  /* ── кадри для коментарів, проходу й експорту (Т-В7a): ті самі прямокутники, що в DOM, без читання DOM (крім кадрів станів) ──
     Кадр екрана = `faceBox` вузла (та сама функція, що ставить вузол у `placeNodes`, плюс приріст розгорнутої довгої сторінки).
     Кадр стану міряється в DOM (`rectOf('n#st')`): його положення залежить від масштабу камери, тож у схемі (`t < 0.5`) стани лише в `members`. */
  const validSz = (sz) => !!sz && finite(sz.w) && sz.w > 0 && finite(sz.h) && sz.h > 0;
  /** Картка кадру: світовий прямокутник області ЗОБРАЖЕННЯ `box`, розмір знімка `sz` (нема — розмір кадру), `k` — масштаб знімка у світі, `vis` — видима висота в px знімка. */
  function cardOf(id, key, page, state, box, sz, full) {
    const srcW = validSz(sz) ? sz.w : FW(), srcH = validSz(sz) ? sz.h : (ctx?.d.FOLD ?? 800) * srcW / FW();
    const k = Math.max(box.w / srcW, box.h / srcH);
    return { id, page, state, key, x: box.x, y: box.y, w: box.w, h: srcH, k, vis: full ? srcH : Math.min(srcH, box.h / k) };
  }
  function framesAt(t) {
    if (dead || !ctx || !finite(t)) return [];
    const tt = clamp01(t), schema = tt < 0.5, out = [];
    for (const n of ctx.flow.nodes) {
      if (n.kind !== "screen") continue;
      const states = (n.states ?? []).filter((s) => !s.pending && s.key);       // чернетка без ключа кадру не має
      const sts = states.map((s) => ({ s, page: s.page ?? n.page, state: s.page ? null : s.state }));
      if (n.key) {
        const box = faceBox(n.id, tt);
        if (box) {
          const card = cardOf(n.id, n.key, n.page, n.state ?? null, box, deps.shotSize?.(n.key), (extraH.get(n.id) ?? 0) > 0);
          card.schema = schema;
          if (schema) card.members = sts.map(({ s, page, state }) => ({ id: `${n.id}#${s.id}`, page, state, key: s.key }));
          out.push(card);
        }
      }
      if (schema) continue;
      for (const { s, page, state } of sts) {
        const r = rectOf(`${n.id}#${s.id}`);
        if (!r) continue;
        const card = cardOf(`${n.id}#${s.id}`, s.key, page, state, r, deps.shotSize?.(s.key), false);
        card.schema = false;
        out.push(card);
      }
    }
    return out;
  }
  /** Тег `<img>` кадру вузла (`n`) чи стану (`n#st`); `null` — кадру нема чи знімка нема (`lite`, чернетка, збій). */
  function imageOf(ref) {
    if (!ctx || typeof ref !== "string") return null;
    const [top, st] = ref.split("#");
    const el = nodeEls.get(top);
    if (!el) return null;
    const fr = st === undefined ? el.querySelector(":scope > .fv-frame") : el.querySelector(`.fv-state[data-ref="${CSS.escape(ref)}"] > .fv-frame`);
    return fr?.querySelector(":scope > img.fv-img") ?? null;
  }
  /* ── сцена для експорту (Т-В7c): ті самі розкладка й маршрути, що на екрані, але БЕЗ DOM і БЕЗ камери ──
     Контракт сцени — `flow-export-svg.js` (світові px; `level` — `frames` від t ≥ 0.5, інакше `schema`). Позиції — `ctx.L` на `t`; ребра — `edgeGeoms` у екранних px
     масштабу `s` з початком камери в (0,0) (тому `cam.x/cam.y` на результат не впливають), потім діленням на `s` — у світ. Анатомії екрана в експорті нема: ряд станів
     стоїть під вузлом (той самий відступ, що на екрані без анатомії), кадр стану рахується тут, а не міряється в DOM. */
  const EDGE_W = { main: 2.6, other: 1.4, back: 1.4, draft: 2, removing: 1.4 };       // екранні px; дзеркало `KIND` у flow-export-svg.js (звіряє жива перевірка)
  const NUM = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;
  /* Розмір тексту вузлів у сцені (світові px) — за тим самим правилом, що CSS полотна на екрані при масштабі `s`: термінал `34·F`, рішення `32·F`, підфлоу `46·F` (вони ростуть
     зі світом і далеко стискаються разом із ним), підпис картки схеми `min(11/s, 9% ширини)` (сталий екранний розмір). Підпис, що не вміщується у ширину вузла, стискається. */
  const fitText = (text, size, w, share) => Math.min(size, Math.max(1, (w * share) / (Math.max(1, String(text ?? "").length) * 0.6)));
  const mapNums = (str, f) => str.replace(NUM, (v) => String(+f(Number(v)).toFixed(2)));
  function sceneAt(t = clamp01(curT), s = cam.s) {
    const tt = clamp01(finite(+t) ? +t : 0), sc = finite(+s) && +s > 0 ? +s : cam.s;
    const sch = tt < 0.5, level = sch ? "schema" : "frames";
    if (dead || !ctx) return { w: 0, h: 0, t: tt, s: sc, level, items: [] };
    const fw = FW(), fh = ctx.d.FOLD, items = [], under = [], over = [];
    /* Кадр стану: ряд під вузлом у порядку файла (чернетка без кадру теж займає місце, як на екрані), відступи — ті самі світові px, що в CSS `.fv-sts`/`.fv-state`. */
    const stateRect = (nodeId, stId) => {
      const n = ctx.byId.get(nodeId), face = faceBox(nodeId, tt), i = n ? n.states.findIndex((x) => x.id === stId) : -1;
      if (!n || !face || i < 0 || !opts.states || n.states[i].key == null) return null;
      return { x: face.x + i * (fw * 0.5 + fw * 0.012 + 8), y: face.y + face.h + fw * 0.12 + 40, w: fw * 0.5, h: fh * 0.5 };
    };
    const frameItem = (id, key, box, label, full) => {
      const raw = key == null ? null : deps.shotSrc?.(key), src = typeof raw === "string" && raw ? raw : null;
      const sz = key == null ? null : deps.shotSize?.(key), c = cardOf(id, key, null, null, box, sz, full);
      const it = { type: "frame", id, x: box.x, y: box.y, w: box.w, h: box.h, src, srcW: validSz(sz) ? sz.w : fw, srcH: c.h, k: c.k, caption: { text: label, size: Math.max(14, 13 / sc) } };
      if (!src) it.noshot = true;
      return it;
    };
    for (const n of ctx.flow.nodes) {
      if (!KINDS[n.kind]) continue;
      const label = n.label ?? n.id;
      const box = sch ? boxAt(n.id, tt) : faceBox(n.id, tt);
      if (!box) continue;
      if (n.kind === "screen") {
        const sts = n.states.filter((x) => !x.pending && x.key);
        if (sch) {
          const members = sts.map((x) => ({ id: `${n.id}#${x.id}`, page: x.page ?? n.page, state: x.page ? null : x.state, key: x.key }));
          const card = { type: "card", id: n.id, x: box.x, y: box.y, w: box.w, h: box.h, title: label, members, size: Math.min(11 / sc, 0.09 * box.w) };
          const sub = stateText(n.state);
          if (sub) card.sub = sub;
          if (members.length) card.more = members.length;
          items.push(card);
        } else {
          items.push(frameItem(n.id, n.key, box, label, (extraH.get(n.id) ?? 0) > 0));
          for (const x of n.states) {
            const r = stateRect(n.id, x.id);
            if (r) items.push(frameItem(`${n.id}#${x.id}`, x.key, r, x.label ?? x.id, false));
          }
        }
      } else if (n.kind === "decision") {
        const size = Math.min(box.w, box.h, 300 * ctx.d.F * Math.SQRT2), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        items.push({ type: "decision", id: n.id, x: cx - size / 2, y: cy - size / 2, w: size, h: size, text: label, size: fitText(label, 32 * ctx.d.F, size, 0.68) });
      } else if (n.kind === "sub") {
        const text = n.label || deps.flowTitle?.(n.flow) || n.flow;
        items.push({ type: "sub", id: n.id, x: box.x, y: box.y, w: box.w, h: box.h, text, size: fitText(text, 46 * ctx.d.F, box.w, 0.8) });
      } else {
        const { kick, name } = termLabel(n, tr);
        const text = name ? `${kick} · ${name}` : kick, it = { type: "term", id: n.id, x: box.x, y: box.y, w: box.w, h: box.h, text, size: fitText(text, 34 * ctx.d.F, box.w, 0.88) };
        if (n.kind === "end") it.end = true;
        items.push(it);
      }
    }
    /* Ребра: ті, що є на екрані (обидва кінці — вузли; «назад» — лише за опцією чи чернетка, як у `applyHL`). */
    const main = mainEdgeSet(ctx.flow), recs = [];
    ctx.flow.edges.forEach((e, i) => {
      if (!ctx.byId.has(e.from) || !ctx.byId.has(e.to) || !KINDS[ctx.byId.get(e.from).kind] || !KINDS[ctx.byId.get(e.to).kind]) return;
      if (e.kind === "back" && !opts.back && !e.draft) return;
      const { gs, text } = labelOf(e), lbl = [gs, text].filter(Boolean).join(" ");
      recs.push({ i, e, lbl: lbl || null });
    });
    const res = edgeGeoms(recs, tt, sc, { stateRect, labelW: (r) => r.lbl.length * 6.5 + 18 });
    for (const gm of res.list) {
      if (gm.hidden) continue;
      const { e, i, lbl } = gm.item, gone = edgeGone(e);
      const kind = e.kind === "back" ? "back" : main.has(i) ? "main" : "other";
      const d = mapNums(gm.d, (v) => v / sc), head = mapNums(gm.head, (v) => v / sc);
      const num = (d + " " + head).match(NUM).map(Number);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k + 1 < num.length; k += 2) { x0 = Math.min(x0, num[k]); x1 = Math.max(x1, num[k]); y0 = Math.min(y0, num[k + 1]); y1 = Math.max(y1, num[k + 1]); }
      const stroke = +(EDGE_W[gone ? "removing" : e.draft ? "draft" : kind] / sc).toFixed(3), pad = stroke + 2 / sc;
      const it = { type: "edge", kind, d, head, stroke, box: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
      if (e.draft) it.draft = true;
      if (gone) it.removing = true;
      if (lbl) it.label = { text: lbl, x: gm.mid[0] / sc, y: gm.mid[1] / sc };
      (sch && kind === "back" ? under : over).push(it);
    }
    const all = [...under, ...items, ...over];
    /* `w`/`h` — правий і нижній край усього вмісту (початок координат — світовий нуль, як у `framesAt`; +2 px запасу на обводку); `x0`/`y0` — лівий і верхній край (підписи кадрів і обхідні
       ребра виступають за нуль): плитка на весь вміст — `{x: x0, y: y0, w: w - x0, h: h - y0}`. */
    let x0 = Infinity, y0 = Infinity, w = 0, h = 0;
    const grow = (x, y, r = x, b = y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); w = Math.max(w, r); h = Math.max(h, b); };
    for (const it of all) {
      if (it.type === "edge") grow(it.box.x, it.box.y, it.box.x + it.box.w, it.box.y + it.box.h);
      else grow(it.x, it.type === "frame" ? it.y - (it.caption?.size ?? 0) * 1.5 : it.y, it.x + it.w, it.y + it.h);
      if (it.label) grow(it.label.x, it.label.y);
    }
    if (!all.length) x0 = y0 = 0;
    return { w: Math.ceil(w) + 2, h: Math.ceil(h) + 2, x0: Math.floor(x0), y0: Math.floor(y0), t: tt, s: sc, level, items: all };
  }

  const kit = {
    stage, world, ports, labels, host: root,
    /** Геометрія ребер на поточній камері тим самим кодом, що малює `draw` (для звірки з DOM): `[{i, d, head, mid, ends, hidden}]` в екранних px. */
    edgeGeomsNow: () => (ctx ? edgeGeoms(edgeRecs, curT, cam.s, domEdgeEnv()).list.map((g) => ({ i: g.item.i, hidden: g.hidden, d: g.d, head: g.head, mid: g.mid, ends: g.ends })) : []),
    frames: () => framesAt(curT), framesAt, imageOf,
    toWorld, toScreen, rectOf, edgeAnchor, edgeEnds, cellAt: cellAtKit, cellBox: cellBoxKit,
    refAt: (el) => (el instanceof Element ? refAt(el) : null),
    edgeAt: (el) => (el instanceof Element ? edgeAt(el) : null),
    flow: () => ctx?.flow ?? null, parsed: () => ctx?.parsed ?? null, width: () => FW(),
    hoverRef: () => hovId,
    selection: () => selOne(sel),
    /** Г3: тягнуть рамку (кнопка затиснута й рух був) — вибір тимчасовий; `flow-edit.js` не віддає тоді Delete/Backspace групі, якої ще нема. */
    marquee: () => !!(ptr?.marq && ptr.moved),
    /** Г3: увесь вибір — копії `{type, id}` лише живих елементів флоу; одиночний — той самий, що `selection()`. */
    selectionAll: () => sel.filter((x) => (x.type === "edge" ? !!ctx && x.id < ctx.flow.edges.length : refLive(x.id))).map((x) => ({ ...x })),
    /** Г3: режим лівої кнопки від інструмента острівця (`flow-edit.js`): "select" (V), "hand" (H), інакше "pan". */
    setPointer,
    /** Г3: що зараз робить ліва кнопка — з урахуванням затиснутого пробілу ("hand"). */
    pointerMode: () => ptrMode(),
    /** Г3: екранні прямокутники «лиць» вузлів на поточній камері (`{id, x0, y0, x1, y1}` відносно стадії) — ті самі, проти яких б'є рамка. */
    nodeBoxes: () => nodeBoxesNow(),
    t: () => clamp01(curT), scale: () => cam.s,
    editable: () => edit,
    /** Замок полотна: `null | 'comment' | 'walk'` — порти, панелі дій, поле правки й інструменти створення під ним не зʼявляються (`flow-edit.js`). */
    locked: () => lock,
    intent, intents,
    /* Т-Б12a: модуль редагування забирає подвійний клік (`fn(info) → true`) і читає ті самі залежності оболонки (`onOpenPage`, `onOpenFlow`, `keysEnabled`). */
    claimDbl: (fn) => { if (typeof fn !== "function") return () => {}; dblClaims.add(fn); return () => dblClaims.delete(fn); },
    deps: () => deps,
    /** Масштаб, до якого `focus(id)` наблизить камеру; `null` — наближати нікуди. Вузол «уже зблизька», коли камера вже не менша за нього. */
    focusScale: (id) => focusTarget(String(id).split("#")[0])?.s ?? null,
    nodeDragging: () => !!ptr?.drag,
    /** Т-Б14: скільки пунктів у кожному шарі анатомії екрана (з урахуванням прихованих шарів) і поле вводу в групі шару. */
    anatomy: (id) => { const n = ctx?.byId.get(String(id)); return n && n.kind === "screen" ? Object.fromEntries(LAYERS.map((g) => [g, anatomyItems(n)[g].length])) : null; },
    anatAdd, anatCancel: closeAnAdd,
  };

  /** Готовність (Т-В7c): усі запити геометрії відкритого флоу відповіли (чи відхилені) і розкладку перебудовано в кадрі rAF. Вид знищено — теж вирішується.
   *  Таймауту нема: оболонка, що боїться завислого `geoOf`, ганяє `Promise.race` сама. */
  async function settled() {
    while (!dead && geoInflight.size) await Promise.race([Promise.all([...geoInflight]), new Promise((res) => frameWaiters.push(res))]);       // `destroy()` будить очікувачів кадру
    if (dead) return;
    await new Promise((res) => { frameWaiters.push(res); scheduleFrame(); });
    if (!dead && geoInflight.size) return settled();        // за кадр прийшла нова геометрія (перебудова `show()`): чекаємо й її
  }

  /** Публічний політ камери до цілі `{x, y, s}` (положення світу на екрані, як у `camera()`); `ms <= 0` — миттєво. Promise вирішується, коли політ скінчився (дійшов, скасований новим польотом чи жестом, вид знищено). */
  const publicFlyTo = (target, ms) => (dead || !target ? Promise.resolve() : flyTo(target, finite(ms) ? ms : FLY_MS));

  return {
    show, select, hover, focus, flyTo: publicFlyTo, on, autopan, kit: () => kit, unfold, sceneAt, settled,
    /** Замок полотна (переживає `show()`): `null | 'comment' | 'walk'`; невідомий режим — як `null`. Подія `lock` лише на справжню зміну. */
    setLock(mode) {
      if (dead) return;
      const next = mode === "comment" || mode === "walk" ? mode : null;
      if (next === lock) return;
      lock = next;
      if (lock && ptr?.drag) cancelDrag();
      if (lock) cancelMarq();
      stage.classList.toggle("fv-lock-comment", lock === "comment");
      stage.classList.toggle("fv-lock-walk", lock === "walk");
      emit("lock", undefined);
    },
    /** Підсвітка проходу (Т-В8): `visual` = `{at, nodes, steps, mainEdges, curEdge}` з `walkView`; `null` — прибрати все. Переживає `show()`; замок `walk` — окремо (`setLock`). */
    setWalk(visual) {
      if (dead) return;
      walk = visual ? { at: visual.at ?? null, nodes: new Set(visual.nodes ?? []), steps: new Map(visual.steps ?? []),
        mainEdges: new Set(visual.mainEdges ?? []), curEdge: visual.curEdge ?? null } : null;
      reapply();
    },
    /* Для живих тестів і T9: елемент під указівником у мить натискання (клік по вузлу виводиться з нього). */
    pointerTarget: () => ptr?.target ?? null,
    camera: () => ({ x: cam.x, y: cam.y, s: cam.s, W, H }),
    /* Для живих тестів: підсумок останнього повного малювання стрілок. */
    stats: () => ({ ...edgeStats }),
    fit: () => { if (!dead) fitNow(0); },
    setOptions, options: () => ({ ...opts, an: { ...opts.an } }),
    destroy,
  };
}
