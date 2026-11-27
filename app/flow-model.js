/**
 * Чиста модель флоу: ключ кадру, перевірка станів, ранги вузлів.
 * Ні DOM, ні fetch — модуль тестується юнітами і імпортується І браузером,
 * І `bin/shoot.mjs`. Саме тому ключ кадру живе тут, в ОДНІЙ реалізації.
 */
import { t } from "./i18n.js";
import { kindOf } from "./tree-model.js";

/** Наші власні параметри URL. Стан екрана не сміє їх захопити. */
export const RESERVED_Q = new Set(["it", "page", "bare", "ch", "v", "host"]);

/** Зарезервований id вигаданого «флоу» для сторінок поза флоу (префікс `__` читач не пускає з файла). */
export const LOOSE_ID = "__loose";
/** Зарезервований id вигаданої чернетки флоу (з посилань), коли агент ще нічого не описав. */
export const DRAFT_ID = "__draft";

/**
 * Ключ кадру: сторінка + стан. НЕ штамп вмісту — штампи рахує лише
 * `bin/shots-stamp.mjs`, і плутати їх не можна. Це просто безпечне для файлової
 * системи імʼя, стабільне між прогонами.
 */
export function shotKey(page, state) {
  const q = normalizeState(state);
  if (!q.length) return page;
  // FNV-1a 32 біт: короткий, детермінований, без залежностей.
  let h = 0x811c9dc5;
  for (const ch of q.map(pair).join("&")) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${page}~${h.toString(16).padStart(8, "0")}`;
}

/**
 * Значення `v=` у `<img src="/shot?…">` — ключ ВІЧНОГО кешу кадру.
 *
 * Тут, а не в `app/app.js`, з тієї самої причини, що й `shotKey`: ключ мусить
 * мати ОДНУ реалізацію, і тест мусить питати саме ту, якою малює канвас.
 * `/shot` віддається з `immutable, max-age=31536000` (serve.py), тобто помилка
 * в цьому рядку — це кадр, застряглий у браузері на рік.
 *
 * Три складові, і жодна не зайва:
 *   • `sha` — хеш БАЙТІВ кадру. Єдина, що міняється від самої перезйомки, і
 *     саме заради неї цей ключ переписаний: `stamp` + `capturedAt` давали
 *     ІДЕНТИЧНИЙ URL двом зйомкам в одну хвилину з різними байтами (виміряно:
 *     `stampTime(16:30:05) === stampTime(16:30:58)`), а це основний цикл —
 *     «Перезняти» → кадр битий → «Перезняти» ще раз через 10 секунд.
 *   • `capturedAt` — записи, зняті ДО появи `sha`, інакше змінили б ключ на
 *     порожній і сходили б у мережу дарма; для них хвилинної точності
 *     принаймні не менше, ніж було.
 *   • `stamp` — з тієї ж причини сумісності зі старими манифестами.
 * Порядок і крапки фіксовані: ключ мусить бути стабільним між рендерами.
 */
export function shotVersion(shot) {
  const s = shot || {};
  return `${s.stamp || ""}.${s.capturedAt || ""}.${s.sha || ""}`;
}

/** Хвіст URL для стану, у стабільному порядку. Порожній стан — порожній рядок. */
export function stateQuery(state) {
  return normalizeState(state).map((kv) => `&${pair(kv)}`).join("");
}

/**
 * Один параметр стану — В ОДНОМУ вигляді і для ключа кадру, і для URL.
 *
 * Спільна функція тут не косметика. Поки `shotKey` хешував сирий `k=v`, а
 * `stateQuery` екранував, дві функції одного файла розходились у тому, що
 * вважають однаковим станом: `{a:"1", b:"2"}` і `{a:"1&b=2"}` давали ОДИН ключ.
 * Наслідок гірший за колізію кадру — `readFlow` звинувачував автора в дублі
 * екрана, якого той не робив, і викидав вузол. Цілком реально на `{q:"закон&право"}`.
 */
function pair([k, v]) {
  return `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
}

/**
 * Кидає, якщо стан не обʼєкт або намагається перевизначити наші параметри.
 *
 * Перевірка типу тут, а не «десь у викликачі»: найімовірніша описка автора —
 * `"state": "empty"` замість `"state": {"state": "empty"}`. Без неї
 * `Object.entries("empty")` мовчки розбирало рядок на літери, вузол діставав
 * URL `&0=e&1=m&2=p&3=t&4=y` і виглядав законним другим екраном, а `42` і `true`
 * так само тихо ставали «станом без ключів», тобто просто ще однією копією
 * сторінки. `problems` при цьому лишався порожній.
 */
export function checkState(state) {
  if (state !== undefined && state !== null
      && (typeof state !== "object" || Array.isArray(state))) {
    const got = Array.isArray(state) ? t("flowArray") : typeof state;
    throw new Error(t("flowStateNotObject", got));
  }
  for (const [k] of normalizeState(state)) {
    if (RESERVED_Q.has(k)) {
      throw new Error(t("flowStateReserved", k));
    }
  }
  return state;
}

/** Пари ключ-значення, відсортовані: {b:2,a:1} і {a:1,b:2} — той самий екран. */
function normalizeState(state) {
  return Object.entries(state ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Ранг вузла = найдовший шлях від входу. Саме НАЙДОВШИЙ: якщо взяти перший
 * знайдений, то при a→b→c і a→c вузол `c` сяде в колонку 1 поруч із `b`, і
 * стрілка a→c піде назад — а зворотних стрілок у нас немає за домовленістю.
 *
 * Обхід — топологічний (Кан), і це не смак. Обхід у глибину з одним проходом
 * «підправити ранги» дає НЕПРАВИЛЬНИЙ результат, щойно вузли описані не в
 * порядку проходження: на ланцюгу a→b→c→d, записаному з кінця, він дає d=2
 * замість 3 (перевірено до написання коду). Топологічний порядок гарантує, що
 * ранг попередника вже остаточний, коли рахуємо наступника.
 *
 * Замкнене коло НЕ розкладаємо: ранг для нього не визначений, і будь-який
 * «розумний» вибір порядку дасть смугу, яка виглядає цілою й бреше. Кидаємо
 * помилку з самим колом у тексті, щоб було що виправляти.
 */
export function rankNodes(nodes, edges) {
  const ids = new Set(nodes.map((n) => n.id));
  const next = new Map(nodes.map((n) => [n.id, []]));
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    next.get(e.from).push(e.to);
    indeg.set(e.to, indeg.get(e.to) + 1);
  }

  const rank = new Map(nodes.map((n) => [n.id, 0]));
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  let seen = 0;
  while (queue.length) {
    const id = queue.shift();
    seen += 1;
    for (const to of next.get(id)) {
      // `Math.max`, а не присвоєння: за нинішньої FIFO-черги (`shift`) попередник
      // завжди готовий раніше за наступника, тож розбіжності не видно (57 тис.
      // випадкових DAG-ів — жодної). Але щойно `shift()` стане `pop()`, черга
      // піде в глибину, вузол оброблятиметься до того, як дорахували довший шлях
      // до нього, — і саме `Math.max` лишається єдиним, що тримає ранг правильним.
      // Не знімати, побачивши, що тести зелені й без нього.
      rank.set(to, Math.max(rank.get(to), rank.get(id) + 1));
      indeg.set(to, indeg.get(to) - 1);
      if (indeg.get(to) === 0) queue.push(to);
    }
  }
  // Не всі вузли вийшли з черги — лишилось коло.
  if (seen !== nodes.length) {
    throw new Error(t("flowLoop", findLoop(nodes, next, indeg)));
  }
  return rank;
}

/** Назвати саме коло, а не «десь є цикл»: інакше нема що виправляти. */
function findLoop(nodes, next, indeg) {
  const alive = new Set(nodes.filter((n) => indeg.get(n.id) > 0).map((n) => n.id));
  const seen = new Set();
  const walk = (id, path) => {
    const at = path.indexOf(id);
    if (at >= 0) return path.slice(at).concat(id);
    if (seen.has(id)) return null;
    seen.add(id);
    for (const to of next.get(id)) {
      if (!alive.has(to)) continue;
      const loop = walk(to, path.concat(id));
      if (loop) return loop;
    }
    return null;
  };
  for (const id of alive) {
    const loop = walk(id, []);
    if (loop) return loop.join(" → ");
  }
  // Запасний вихід. Недосяжний: `alive` — це вузли з ненульовим вхідним степенем після
  // Кана, тобто в них ЗАВЖДИ є цикл, який `walk` знаходить (6485 циклічних
  // графів у ревʼю — жодного влучання сюди). Лишається, щоб функція не могла
  // повернути undefined, якщо інваріант колись зміниться; це не жива гілка.
  return [...alive].join(", ");
}

/**
 * Прочитати `flow.json` проти справжнього переліку сторінок ітерації.
 *
 * Нічого не «лагодить» мовчки: усе викинуте потрапляє в `problems` дослівно, бо
 * граф, який тихо схуд на два вузли, виглядає цілим і бреше. Смуга із замкненим
 * колом падає САМА, не забираючи справні смуги — інакше одна помилка в описі
 * ховає всю решту роботи.
 *
 * ⚠️ `pages` — ПЛАСКИЙ перелік відкриваних сторінок: без дерева і без
 * організаторів (`isGroup`). Тобто те, що дає `pages_model.openable_pages`, а не
 * вміст `pages.json` як він лежить. Дерево сюди подавати НЕ можна: вкладені
 * сторінки не знайдуться і кожен вузол на них поїде в `problems` як зниклий, а
 * теки-групи навпаки стануть законними екранами. Сьогодні викликач дає саме
 * пласке — але передумова, яку ніде не написано, це майбутній баг.
 *
 * ⚠️ `ranks` у кожній смузі — це `Map`, і `JSON.stringify` робить із неї `{}`.
 * Якщо результат колись поїде через JSON (сервер → браузер, `postMessage`, кеш),
 * ранги зникнуть безшумно — колонки поїдуть, і ніхто не побачить чому.
 * Через межу JSON передавайте `[...ranks]`.
 */
export function readFlow(raw, pages) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const problems = [];
  const used = new Set();
  const flows = [];
  // `slice()`, а не `pages`: рання гілка не сміє віддавати масив викликача, поки
  // нормальний вихід віддає новий із `filter`. Дві гілки з різною власністю
  // результату — це те, на чому потім ловлять «хтось дописав у мій масив».
  const bail = (why) => {
    if (why) problems.push(why);
    return { flows, problems, orphans: pages.slice() };
  };

  // Немає файла — не помилка: флоу ще не описували.
  if (raw === undefined || raw === null) return bail();
  // А от файл, який Є, але з незрозумілим коренем, мовчати не має права. Інакше
  // описка в назві ключа (`flowz`) виглядає рівно як «флоу ще не описували», і
  // автор шукає причину в канвасі, а не в одній літері.
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return bail(t("flowRootNotObject"));
  }
  if (!("flows" in raw)) {
    return bail(t("flowRootNoFlows"));
  }
  if (!Array.isArray(raw.flows)) return bail(t("flowFlowsNotList"));

  for (const [i, flow] of raw.flows.entries()) {
    const at = flow?.id ? t("flowAt", flow.id) : t("flowAtIndex", i + 1);
    // Побитий формат — це теж «що не так», а не привід померти цілком: кинутий
    // TypeError забрав би з собою і цілі смуги, і сам перелік проблем.
    if (typeof flow !== "object" || flow === null || Array.isArray(flow)) {
      problems.push(t("flowNotObject", at));
      continue;
    }
    const rawNodes = flow.nodes ?? [];
    if (!Array.isArray(rawNodes)) {
      problems.push(t("flowNodesNotList", at));
      continue;
    }
    const rawEdges = flow.edges ?? [];
    if (!Array.isArray(rawEdges)) {
      problems.push(t("flowEdgesNotList", at));
      continue;
    }

    const nodes = [];
    const seen = new Map();          // ключ кадру → id першого вузла
    const ids = new Set();           // id уже взятих вузлів цієї смуги
    const mine = new Set();          // сторінки ЦІЄЇ смуги, поки не зараховані
    for (const [j, node] of rawNodes.entries()) {
      const who = node?.id ? t("flowNode", node.id) : t("flowNodeIndex", j + 1, at);
      if (typeof node !== "object" || node === null || Array.isArray(node)) {
        problems.push(t("flowNodeNotObject", who));
        continue;
      }
      /* id мусить БУТИ, і ця перевірка стоїть ПЕРЕД дублями. Інакше вузол
         `{"page": "a"}` проходив як законний екран з `id: undefined` і без жодної
         скарги, а ДРУГИЙ такий діставав «id вже зайнятий у цій смузі» — скаргу на
         поле, якого автор ніколи не писав. Забути рядок `"id"` — найімовірніша
         описка в цьому файлі, і повідомлення мусить назвати саме її.
         Порожній рядок — те саме: за таким id не знайти вузол і не описати ребро. */
      if (typeof node.id !== "string" || node.id === "") {
        problems.push(t("flowNoId", who));
        continue;
      }
      // Далі id на дублі: щойно він повторився, кожне наступне повідомлення про цей
      // вузол вказує в двоє місць, а ребра з ним стають неоднозначні мовчки.
      if (ids.has(node.id)) {
        problems.push(t("flowDupId", who));
        continue;
      }
      const page = byId.get(node.page);
      if (!page) {
        problems.push(t("flowNoPage", who, node.page));
        continue;
      }
      // Дешева охорона контракту (див. вище): теку-організатор відкрити не можна,
      // знімка в неї немає. Перевірка тут коштує один `if`, а покладатись на те,
      // що кожен майбутній викликач сам відфільтрує групи, — не можна: у
      // `app/app.js` групи відсіює ОКРЕМИЙ рядок після `flattenPages`, і забути
      // його — питання часу.
      // kindOf, а не «isGroup || kind»: явний kind сильніший за легасі-isGroup
      // (kind:"page" + зайвий isGroup — сторінка), як у `pages_model.kind_of`
      if (kindOf(page) === "folder") {
        problems.push(t("flowIsGroup", who, node.page));
        continue;
      }
      try {
        checkState(node.state);
      } catch (e) {
        problems.push(`${who}: ${e.message}`);
        continue;
      }
      const key = shotKey(node.page, node.state);
      if (seen.has(key)) {
        problems.push(t("flowDupScreen", seen.get(key), node.id, node.page));
        continue;
      }
      seen.set(key, node.id);
      ids.add(node.id);
      mine.add(node.page);
      nodes.push({ ...node, key, label: node.label || page.name });
    }

    const edges = [];
    for (const [j, e] of rawEdges.entries()) {
      if (typeof e !== "object" || e === null || Array.isArray(e)) {
        problems.push(t("flowEdgeNotObject", j + 1, at));
        continue;
      }
      if (!ids.has(e.from) || !ids.has(e.to)) {
        problems.push(t("flowEdgeNoNode", e.from, e.to));
        continue;
      }
      // Самопосилання відсіюємо ТУТ, до рангів: для `rankNodes` це чесне коло, і
      // смуга померла б із текстом «замкнене коло: a → a», який нічого не
      // пояснює й забирає з собою решту стрілок. Одне зайве ребро — одна
      // проблема, а не втрачена смуга.
      if (e.from === e.to) {
        problems.push(t("flowEdgeSelf", e.from, e.to));
        continue;
      }
      edges.push(e);
    }

    let ranks;
    try {
      ranks = rankNodes(nodes, edges);
    } catch (e) {
      problems.push(`${at}: ${e.message}`);
      continue;                       // падає лише ця смуга
    }
    // Сторінки зараховуємо ЩОЙНО ТУТ, а не там, де перебирали вузли. Інакше
    // сторінки викинутої смуги лічились би використаними — і не потрапили б ні
    // в граф, ні в «не у флоу». Дві сторінки з макета зникли б з екрана зовсім,
    // а `problems` казав би лише про коло. Це рівно та тиха неправда, проти якої
    // написана вся ця функція; знайдено ревʼю Task 3.
    for (const page of mine) used.add(page);
    flows.push({ ...flow, nodes, edges, ranks });
  }

  return { flows, problems, orphans: pages.filter((p) => !used.has(p.id)) };
}

/* ═══ Флоу 2, етап А: `flow.json` v3 і v1 ═══
   Стара `readFlow` вище лишається для `buildFlowView` до T13d; нова читає обидва формати
   й нічого не знає про ранги (розкладка рахує їх сама, без зворотних ребер). */

const NODE_KINDS = new Set(["screen", "start", "end", "decision", "sub"]);
const EDGE_KINDS = new Set(["go", "when", "branch", "back"]);
const ROUTES = new Set(["elbow", "curve", "straight"]);
const SIDES = new Set(["L", "R", "T", "B"]);
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
/* `pos` може бути НЕПОВНИМ (`{col: 2}`, `{row: 1}`): так правлять файл руками, і стара розкладка це приймала.
   Чого немає — те авторозкладка вирішує сама. Порожній обʼєкт, дроби, мінус — не клітинка (`undefined`). */
const cellOf = (p) => {
  if (!isObj(p)) return undefined;
  const out = {};
  for (const k of ["col", "row"]) {
    if (p[k] === undefined) continue;
    if (!Number.isInteger(p[k]) || p[k] < 0) return undefined;
    out[k] = p[k];
  }
  return "col" in out || "row" in out ? out : undefined;
};
const str = (x) => (typeof x === "string" && x !== "" ? x : null);

/**
 * `flow.json` v3 (і v1 без `version`) проти ПЛАСКОГО переліку відкривних сторінок
 * (той самий контракт, що в `readFlow`: без дерева й без тек).
 *
 * Дисципліна та сама: нічого не лагодимо мовчки, усе викинуте — в `problems`
 * дослівно, зламаний флоу падає сам. Петлі законні: ребра назад бувають, а ранги
 * рахує розкладка, тож читання кола не судить.
 */
export function readFlows(raw, pages) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const problems = [];
  const out = { version: 3, pages: {}, flows: [], problems, orphans: [] };
  const finish = () => {
    const used = new Set(framesOf(out).map((f) => f.page));
    out.orphans = pages.filter((p) => !used.has(p.id));
    return out;
  };
  if (raw === undefined || raw === null) return finish();
  if (!isObj(raw)) { problems.push(t("flowRootNotObject")); return finish(); }
  if (!("flows" in raw)) { problems.push(t("flowRootNoFlows")); return finish(); }
  if (!Array.isArray(raw.flows)) { problems.push(t("flowFlowsNotList")); return finish(); }
  if (raw.version !== undefined && raw.version !== 1 && raw.version !== 3) {
    problems.push(t("flowBadVersion", raw.version));
    out.version = null;                 // версію не вгадуємо
    return finish();
  }
  out.version = raw.version === 3 ? 3 : 1;
  out.pages = readPagesInfo(raw.pages, byId, problems);
  const seenFlow = new Set();
  /* У v1 id смуги НЕ був обовʼязковим (0.40 читає смуги без нього), тож відсутній, повторний чи
     зарезервований (`__…`) id не викидає смугу — інакше `pos`, поставлені власником, зникли б із
     полотна. Смузі дається id `lane-<N>`, проблема лишається. У v3 id обовʼязковий: такі флоу викинуто. */
  /* Справжні id автора резервуємо ЗАВЧАСНО: інакше вигаданий `lane-3` забрав би id, який автор написав сам далі
     у файлі, і ЙОГО смугу перейменували б. */
  const reserved = new Set(raw.flows.filter((f) => isObj(f) && str(f.id) && !f.id.startsWith("__")).map((f) => f.id));
  const lane = (n) => { let id = `lane-${n}`; while (seenFlow.has(id) || reserved.has(id)) id += "_"; return id; };
  for (const [i, f] of raw.flows.entries()) {
    const at = f?.id ? t("flowAt", f.id) : t("flowAtIndex", i + 1);
    if (!isObj(f)) { problems.push(t("flowNotObject", at)); continue; }
    let id = f.id, synth = false;
    if (typeof id !== "string" || !id) {
      if (out.version === 3) { problems.push(t("flowNoId", at)); continue; }
      problems.push(t("flowLaneNoId", i + 1)); id = lane(i + 1); synth = true;
    } else if (id.startsWith("__")) {
      problems.push(t("flowIdReserved", id));
      if (out.version === 3) continue;
      id = lane(i + 1); synth = true;
    } else if (seenFlow.has(id)) {
      if (out.version === 3) { problems.push(t("flowDupFlowId", id)); continue; }
      problems.push(t("flowLaneDupId", id)); id = lane(i + 1); synth = true;
    }
    const one = readOne(f, id, at, byId, problems, out.version === 3);
    if (!one) continue;
    one.rawFlow = i;
    one.synth = synth;
    seenFlow.add(id);
    out.flows.push(one);
  }
  resolveParents(out.flows, problems);
  for (const f of out.flows) for (const n of f.nodes) {
    if (n.kind === "sub" && !seenFlow.has(n.flow)) problems.push(t("flowSubUnknown", n.id, n.flow));
  }
  return finish();
}

/** Одна смуга/флоу; `null` лише коли `nodes`/`edges` не списки (як у `readFlow`). */
function readOne(f, id, at, byId, problems, v3) {
  const rawNodes = f.nodes ?? [];
  if (!Array.isArray(rawNodes)) { problems.push(t("flowNodesNotList", at)); return null; }
  const rawEdges = f.edges ?? [];
  if (!Array.isArray(rawEdges)) { problems.push(t("flowEdgesNotList", at)); return null; }

  const nodes = [];
  const byNode = new Map();           // id вузла → вузол
  const seen = new Map();             // ключ кадру екрана → id вузла
  for (const [j, node] of rawNodes.entries()) {
    const who = node?.id ? t("flowNode", node.id) : t("flowNodeIndex", j + 1, at);
    if (!isObj(node)) { problems.push(t("flowNodeNotObject", who)); continue; }
    /* `id` ПЕРЕД дублями: забутий рядок `"id"` — найімовірніша описка, і скарга мусить назвати саме її. */
    if (typeof node.id !== "string" || node.id === "") { problems.push(t("flowNoId", who)); continue; }
    if (byNode.has(node.id)) { problems.push(t("flowDupId", who)); continue; }
    // у v1 `kind` вузла не існував: сторонній `kind` старий читач ігнорував, ми теж
    const kind = !v3 || node.kind === undefined || node.kind === null ? "screen" : node.kind;
    if (!NODE_KINDS.has(kind)) { problems.push(t("flowNodeKind", node.id, kind)); continue; }
    const n = { id: node.id, kind, label: "", page: null, state: null, key: null, states: [], flow: null,
                pos: null, rawNode: j, draft: node.draft === true, removing: node.removing === true };
    if (kind === "screen") {
      const page = byId.get(node.page);
      if (!page) { problems.push(t("flowNoPage", who, node.page)); continue; }
      // `kindOf`, а не «isGroup»: явний kind сильніший за легасі-isGroup — як у `readFlow` і `pages_model.kind_of`
      if (kindOf(page) === "folder") { problems.push(t("flowIsGroup", who, node.page)); continue; }
      try { checkState(node.state); } catch (e) { problems.push(`${who}: ${e.message}`); continue; }
      const key = shotKey(node.page, node.state);
      if (seen.has(key)) { problems.push(t("flowDupScreen", seen.get(key), node.id, node.page)); continue; }
      seen.set(key, node.id);
      n.page = node.page;
      n.state = node.state ?? null;
      n.key = key;
      n.label = str(node.label) || page.name;
      n.states = readStates(node, byId, problems);
    } else if (kind === "start") {
      n.label = str(node.label) || t("flowStart");
    } else if (kind === "end") {
      n.label = str(node.label) || t("flowEnd");
    } else if (kind === "decision") {
      n.label = str(node.label) || "?";
    } else {                          // sub
      if (!str(node.flow)) { problems.push(t("flowSubNoFlow", node.id)); continue; }
      n.flow = node.flow;
      n.label = typeof node.label === "string" ? node.label : "";   // назву флоу підставляє полотно
    }
    if (node.pos !== undefined && node.pos !== null) {
      const cell = cellOf(node.pos);
      if (cell) n.pos = cell; else problems.push(t("flowPosBad", node.id));
    }
    byNode.set(node.id, n);
    nodes.push(n);
  }

  const edges = [];
  for (const [j, e] of rawEdges.entries()) {
    if (!isObj(e)) { problems.push(t("flowEdgeNotObject", j + 1, at)); continue; }
    const a = resolveRef(e.from, byNode), b = resolveRef(e.to, byNode);
    if (!a || !b) { problems.push(t("flowEdgeNoNode", e.from, e.to)); continue; }
    // самопосилання — це ТОЙ САМИЙ кінець (вузол І стан): `n#st → n` законне «назад»
    if (a.node.id === b.node.id && a.st === b.st) { problems.push(t("flowEdgeSelf", e.from, e.to)); continue; }
    // у v1 вид ребра необовʼязковий і не судиться: невідомий (чи `branch`, якого там не було) — звичайне `go`
    let kind = e.kind === undefined || e.kind === null ? "go" : e.kind;
    if (!v3 && (!EDGE_KINDS.has(kind) || kind === "branch")) kind = "go";
    if (!EDGE_KINDS.has(kind)) { problems.push(t("flowEdgeKind", e.from, e.to, kind)); continue; }
    if (kind === "branch" && a.node.kind !== "decision") { problems.push(t("flowBranchNotDecision", e.from, e.to)); continue; }
    let route = null;
    if (e.route !== undefined && e.route !== null) {
      if (ROUTES.has(e.route)) route = e.route; else problems.push(t("flowRouteBad", e.from, e.to));
    }
    let fromSide = null, toSide = null, sideBad = false;
    if (e.fromSide !== undefined && e.fromSide !== null) { if (SIDES.has(e.fromSide)) fromSide = e.fromSide; else sideBad = true; }
    if (e.toSide !== undefined && e.toSide !== null) { if (SIDES.has(e.toSide)) toSide = e.toSide; else sideBad = true; }
    if (sideBad) problems.push(t("flowSideBad", e.from, e.to));
    edges.push({ from: a.node.id, fromState: a.st, to: b.node.id, toState: b.st, kind,
                 el: str(e.el), gesture: v3 ? str(e.gesture) : null, label: str(e.label), when: str(e.when),
                 route, fromSide, toSide, draft: e.draft === true, removing: e.removing === true });
  }

  let path = [];
  if (Array.isArray(f.path)) {
    for (const x of f.path) {
      if (byNode.has(x)) path.push(x); else problems.push(t("flowPathUnknown", id, x));
    }
  }
  return { id, title: str(f.title) || id, parent: str(f.parent), path, rawFlow: -1, synth: false, nodes, edges,
           draft: f.draft === true, removing: f.removing === true, parentRaw: f.parent };
}

/** `вузол` або `вузол#стан` → {node, st}; `null`, коли вузла чи стану немає. Розбір за ПЕРШИМ `#`. */
function resolveRef(s, byNode) {
  if (typeof s !== "string") return null;
  /* Спершу ТОЧНИЙ збіг із id вузла: у v1 id міг містити `#` (`a#b`), і розбір за `#` одразу
     зробив би такий вузол недосяжним для ребер. Лише потім — `вузол#стан`. */
  if (byNode.has(s)) return { node: byNode.get(s), st: null };
  const i = s.indexOf("#");
  const node = byNode.get(i < 0 ? s : s.slice(0, i));
  if (!node) return null;
  if (i < 0) return { node, st: null };
  const st = s.slice(i + 1);
  return node.states.some((x) => x.id === st) ? { node, st } : null;
}

/** `states` екрана: рівно одне з `page`/`state`; однакові ключі кадру НЕ викидаємо — про це каже `checkFlows`. */
function readStates(node, byId, problems) {
  if (node.states === undefined || node.states === null) return [];
  if (!Array.isArray(node.states)) { problems.push(t("flowStatesNotList", node.id)); return []; }
  const states = [];
  const ids = new Set();
  for (const [k, st] of node.states.entries()) {
    const idx = t("flowStateWhoIndex", k + 1, node.id);
    if (!isObj(st)) { problems.push(t("flowNodeNotObject", idx)); continue; }
    const who = str(st.id) ? t("flowStateWho", st.id, node.id) : idx;
    if (!str(st.id)) { problems.push(t("flowNoId", who)); continue; }
    if (ids.has(st.id)) { problems.push(t("flowStateDupId", who)); continue; }
    const hasPage = st.page !== undefined && st.page !== null;
    const hasState = st.state !== undefined && st.state !== null;
    if (hasPage === hasState) { problems.push(t("flowStateOneOf", st.id, node.id)); continue; }
    let key, label;
    if (hasPage) {
      const page = byId.get(st.page);
      if (!page) { problems.push(t("flowNoPage", who, st.page)); continue; }
      if (kindOf(page) === "folder") { problems.push(t("flowIsGroup", who, st.page)); continue; }
      key = shotKey(st.page, null);
      label = str(st.label) || page.name;
    } else {
      try { checkState(st.state); } catch (e) { problems.push(`${who}: ${e.message}`); continue; }
      key = shotKey(node.page, st.state);
      label = str(st.label) || st.id;
    }
    ids.add(st.id);
    states.push({ id: st.id, page: hasPage ? st.page : null, state: hasState ? st.state : null, key, label });
  }
  return states;
}

/**
 * Невідомий батько — на верхній рівень. Коло: йдемо вгору від кожного флоу; коло розриваємо лише у ТОГО флоу,
 * до якого прийшли назад (він у колі). Флоу, що лише висить під колом, не чіпаємо — коло розірве його власний член.
 */
function resolveParents(flows, problems) {
  const byId = new Map(flows.map((f) => [f.id, f]));
  for (const f of flows) {
    if (f.parent === null) {
      if (f.parentRaw !== undefined && f.parentRaw !== null && f.parentRaw !== "") problems.push(t("flowParentUnknown", f.id, f.parentRaw));
    } else if (!byId.has(f.parent)) {
      problems.push(t("flowParentUnknown", f.id, f.parent));
      f.parent = null;
    }
  }
  for (const f of flows) {
    const seen = new Set([f.id]);
    for (let p = f.parent; p !== null; p = byId.get(p).parent) {
      if (p === f.id) { problems.push(t("flowParentLoop", f.id)); f.parent = null; break; }
      if (seen.has(p)) break;
      seen.add(p);
    }
  }
  for (const f of flows) delete f.parentRaw;
}

/** Читання сторінкових відомостей (`pages.<id>.data`): лише відомі сторінки й лише рядки. */
function readPagesInfo(raw, byId, problems) {
  if (!isObj(raw)) return {};
  const out = {};
  for (const [id, v] of Object.entries(raw)) {
    if (!byId.has(id)) { problems.push(t("flowPagesUnknown", id)); continue; }
    if (!isObj(v)) { problems.push(t("flowPagesDataItem", id)); out[id] = { data: [] }; continue; }
    const data = v.data;
    if (data === undefined) { out[id] = { data: [] }; continue; }
    const list = Array.isArray(data) ? data.filter((x) => typeof x === "string") : [];
    if (!Array.isArray(data) || list.length !== data.length) problems.push(t("flowPagesDataItem", id));
    out[id] = { data: list };
  }
  return out;
}

/** Усі кадри флоу без повторів: екрани й стани. Споживачі — затвор, сітка «Огляду», полотно. */
export function framesOf(parsed) {
  const seen = new Map();
  const add = (key, page, state, label) => { if (!seen.has(key)) seen.set(key, { key, page, state: state ?? null, label }); };
  for (const f of parsed.flows) for (const n of f.nodes) {
    if (n.kind !== "screen") continue;
    add(n.key, n.page, n.state, n.label);
    for (const s of n.states) add(s.key, s.page ?? n.page, s.page ? null : s.state, s.label);
  }
  return [...seen.values()];
}

/** Основний шлях для N / Shift+N (і «Пройти» етапу В): `path` з файла, інакше найкоротший від Старт до найближчого
 *  Фініша по `go` і `branch` (стани — їхнім екраном). Немає Старт чи Фініш не досяжний — `[]`. */
export function mainPath(flow) {
  if (flow.path.length) return flow.path;
  const start = flow.nodes.find((n) => n.kind === "start");
  if (!start) return [];
  const kind = new Map(flow.nodes.map((n) => [n.id, n.kind]));
  const prev = new Map([[start.id, null]]);
  const q = [start.id];
  while (q.length) {
    const id = q.shift();
    if (kind.get(id) === "end") {
      const out = [];
      for (let x = id; x !== null; x = prev.get(x)) out.unshift(x);
      return out;
    }
    for (const e of flow.edges) {
      if (e.from !== id || (e.kind !== "go" && e.kind !== "branch") || prev.has(e.to)) continue;
      prev.set(e.to, id);
      q.push(e.to);
    }
  }
  return [];
}

const gridPos = (i, col0 = 0) => ({ col: col0 + (i % 4), row: Math.floor(i / 4) });
const mkNode = (id, kind, label, extra = {}) => ({ id, kind, label, page: null, state: null, key: null, states: [],
  flow: null, pos: null, rawNode: null, draft: false, removing: false, ...extra });
const screenOf = (p, pos = null) => mkNode(p.id, "screen", p.name, { page: p.id, key: shotKey(p.id, null), pos });
const goEdge = (from, to, fromState = null, toState = null) => ({ from, fromState, to, toState, kind: "go", el: null,
  gesture: null, label: null, when: null, route: null, fromSide: null, toSide: null, draft: false, removing: false });
const virtualFlow = (id, title, auto, nodes, edges) => ({ id, title, parent: null, path: [], rawFlow: null, synth: false,
  nodes, edges, draft: false, removing: false, readonly: true, auto });

/**
 * Чернетка, коли агент ще не описав жодного флоу (спека §4). У файл не пишеться. Перша сторінка — після Старт,
 * кожне посилання з геометрії кадру (`links[].to`) — стрілка. Геометрії немає ні в кого (`linksOf` → `null` для всіх) —
 * сторінки сіткою. `[]` — геометрія є, посилань нема: це не сітка.
 *
 * Стани: сторінка-стан, чий батько (`parentOf(id)`) теж є в чернетці, не стає екраном — вона лягає в `states` екрана-господаря,
 * а посилання до/від неї — ребра `екран#стан`. Господар — НАЙВИЩИЙ предок у чернетці. Стан, чий батько не в чернетці, лишається
 * екраном. Цикл у `parentOf` (і батько-сам-собі) господаря не дає: такі сторінки лишаються екранами.
 */
export function draftFlow(pages, linksOf, parentOf = () => null) {
  const ids = new Set(pages.map((p) => p.id));
  const hostOf = (id) => {
    const seen = new Set([id]);
    let h = null, x = parentOf(id);
    while (x && ids.has(x)) {
      if (seen.has(x)) return null;            // коло (чи батько-сам-собі) — господаря нема
      seen.add(x);
      h = x;
      x = parentOf(x);
    }
    return h;
  };
  const vertex = (id) => { const h = hostOf(id); return h ? { node: h, state: id } : { node: id, state: null }; };
  const screens = pages.filter((p) => !hostOf(p.id));
  const lists = new Map(pages.map((p) => [p.id, linksOf(p.id)]));
  const grid = [...lists.values()].every((l) => l === null);
  const nodes = [mkNode("__start", "start", t("flowStart"), { pos: grid ? { col: 0, row: 0 } : null }),
    ...screens.map((p, i) => screenOf(p, grid ? gridPos(i, 1) : null))];
  for (const p of pages) {
    const h = hostOf(p.id);
    if (h) nodes.find((n) => n.id === h).states.push({ id: p.id, page: p.id, state: null, key: shotKey(p.id, null), label: p.name });
  }
  const edges = screens.length ? [goEdge("__start", screens[0].id)] : [];
  const seen = new Set();
  for (const p of pages) {
    const from = vertex(p.id);
    for (const l of lists.get(p.id) ?? []) {
      if (!ids.has(l.to)) continue;
      const to = vertex(l.to);
      const k = `${from.node}#${from.state}>${to.node}#${to.state}`;
      if ((from.node === to.node && from.state === to.state) || seen.has(k)) continue;
      seen.add(k);
      edges.push(goEdge(from.node, to.node, from.state, to.state));
    }
  }
  return virtualFlow(DRAFT_ID, t("fvDraftTitle"), grid ? "grid" : "links", nodes, edges);
}

/** «Поза флоу» (спека §6): сторінки без жодного флоу — сіткою, без Старт і стрілок. */
export function looseFlow(pages) {
  return virtualFlow(LOOSE_ID, t("ftLoose"), "loose", pages.map((p, i) => screenOf(p, gridPos(i))), []);
}

/** `'flows'` — є що малювати; `'draft'` — файла нема чи `flows: []` (чернетка з бейджем); `'broken'` — файл нечитний чи всі флоу
 *  викинуто (показуємо проблеми, чернетки й бейджа немає). `raw`/`flowError` — те, що віддав `GET /api/flow`. */
export function flowStateOf(raw, flowError, parsed) {
  if (parsed.flows.length) return "flows";
  if (flowError) return "broken";
  if (raw === null || raw === undefined) return "draft";
  return Array.isArray(raw?.flows) && raw.flows.length === 0 && !parsed.problems.length ? "draft" : "broken";
}
