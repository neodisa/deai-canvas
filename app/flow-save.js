/**
 * Запис `pos` у `flow.json` (етап А): чиста логіка, без DOM і fetch. Файл правиться ЗА ІНДЕКСАМИ сирого файла
 * (`rawFlow`/`rawNode` з `readFlows`) і лише в глибокій копії: невдалий запис не лишає в памʼяті позицію, якої нема на диску.
 * Усе, чого не торкаємось (інші поля, `version`, чужі вузли), їде назад як є.
 */
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Вузол сирого файла за посиланням `{rawFlow, rawNode, flowId, nodeId, page, synth}`; `null`, якщо його немає
 *  АБО не можна знайти однозначно — краще відмовити, ніж записати позицію в чужий вузол.
 *
 *  Особу вузла визначають `id` ТА `page`: агент міг дописати флоу чи вузли попереду, і індекс уже вказує на інше.
 *  Смуга — за власним `id` (рівно ОДНА з таким id; дубль id — двозначність → `null`), смуга v1 без id (`synth`) — лише
 *  за індексом смуги. Вузол у смузі — рівно ОДИН із таким `id` (дубль → `null`), і його `page` мусить збігтись.
 *  `nodeId` чи `page` не задано (`undefined`) — `null`; `page === null` — вузол без сторінки: у файлі такий один із цим id і без `page`. Індекс вузла (`rawNode`) тут не довіряємо: id+page надійніші за позицію. */
export function locate(raw, ref) {
  const flows = Array.isArray(raw?.flows) ? raw.flows : [];
  if (ref.nodeId === undefined || ref.nodeId === null || ref.page === undefined) return null;
  const hasNodes = (f) => isObj(f) && Array.isArray(f.nodes);
  let flow = null;
  if (ref.synth) {
    flow = hasNodes(flows[ref.rawFlow]) ? flows[ref.rawFlow] : null;
  } else {
    const same = flows.filter((f) => hasNodes(f) && f.id === ref.flowId);
    flow = same.length === 1 ? same[0] : null;
  }
  if (!flow) return null;
  const withId = flow.nodes.filter((n) => isObj(n) && n.id === ref.nodeId);
  if (withId.length !== 1) return null;
  /* `page: null` — вузол без сторінки (Старт, Фініш, рішення, під-флоу): у файлі поля нема або воно `null`. */
  const same = ref.page === null ? withId[0].page === undefined || withId[0].page === null : withId[0].page === ref.page;
  if (!same) return null;
  return { flow, node: withId[0] };
}

/* ═══ Флоу 2, етап Б (Т-Б4a): особа цілі для змістових намірів ═══
   `locate` вище лишається як є (його тести — етап А). Ці функції повертають `null`, коли цілі нема АБО її не можна визначити однозначно:
   краще відмовити, ніж записати правку в чужу сутність. */
const idOk = (x) => typeof x === "string" && x !== "";
const normEl = (v) => (v === undefined || v === null ? "" : v);

/** Флоу за посиланням `{flowId, rawFlow, synth}`: рівно ОДИН флоу з таким `id` (дубль → `null`); смуга v1 без id (`synth`) — лише за індексом. */
export function locateFlow(raw, ref) {
  if (!isObj(ref)) return null;
  const flows = Array.isArray(raw?.flows) ? raw.flows : [];
  if (ref.synth) return isObj(flows[ref.rawFlow]) ? flows[ref.rawFlow] : null;
  if (!idOk(ref.flowId)) return null;
  const same = flows.filter((f) => isObj(f) && f.id === ref.flowId);
  return same.length === 1 ? same[0] : null;
}

/** Вузол `{flow, node}`: `nodeId` — рівно ОДИН у флоу. З `page` (рядок) — `page` вузла мусить збігтись (як у `locate`);
 *  `page: null` — вузол без сторінки (як у `locate`); без `page` (`undefined`) — потрібен `kind`, і вузол мусить бути без сторінки
 *  (вузол ІЗ сторінкою за самим `kind` не знаходимо). Заданий `kind` мусить збігтись з видом вузла (`screen`, коли `kind` не записано). */
export function locateNode(raw, ref) {
  const flow = locateFlow(raw, ref);
  if (!flow || !Array.isArray(flow.nodes) || !idOk(ref.nodeId) || ref.page === undefined && !idOk(ref.kind)) return null;
  const pageGiven = ref.page !== undefined && ref.page !== null;       // як у `locate`: `undefined` — «сторінки не задано»; будь-що інше (навіть `0`, `false`, `{}`) — задана сторінка
  const withId = flow.nodes.filter((n) => isObj(n) && n.id === ref.nodeId);
  if (withId.length !== 1) return null;
  const node = withId[0];
  const hasPage = node.page !== undefined && node.page !== null;
  if (pageGiven) { if (node.page !== ref.page) return null; } else if (hasPage) return null;
  if (ref.kind !== undefined && ref.kind !== null && (node.kind ?? "screen") !== ref.kind) return null;
  return { flow, node };
}

/** Ребро `{flow, edge, index}`: спершу `edges[rawEdge]`, якщо збігаються `from`/`to`/`el`; інакше — перше ребро з тими самими `from`/`to`/`el`.
 *  `el` порожній/відсутній ≡ «будь-який». `kind` ігнорується: його змінює сама правка, і старе посилання не повинно від цього осиротіти. */
export function locateEdge(raw, ref) {
  const flow = locateFlow(raw, ref);
  if (!flow || !Array.isArray(flow.edges) || !idOk(ref.from) || !idOk(ref.to)) return null;
  const want = normEl(ref.el);
  const fits = (e) => isObj(e) && e.from === ref.from && e.to === ref.to && (want === "" || e.el === want);
  if (Number.isInteger(ref.rawEdge) && fits(flow.edges[ref.rawEdge])) return { flow, edge: flow.edges[ref.rawEdge], index: ref.rawEdge };
  const index = flow.edges.findIndex(fits);
  return index < 0 ? null : { flow, edge: flow.edges[index], index };
}

/** Стан `{flow, node, state}`: вузол — як у `locateNode` (`page`, якщо задано, мусить збігтись), стан — рівно ОДИН із таким id у вузлі. */
export function locateState(raw, ref) {
  const hit = locateNode(raw, ref);
  if (!hit || !Array.isArray(hit.node.states) || !idOk(ref.stateId)) return null;
  const same = hit.node.states.filter((x) => isObj(x) && x.id === ref.stateId);
  return same.length === 1 ? { ...hit, state: same[0] } : null;
}

/** `changes: [{ref, cell:{col,row}}]` → `{ok, raw}`. Усе або нічого: одного відсутнього вузла досить, щоб не писати нічого. */
export function applyCells(raw, changes) {
  const copy = clone(raw);
  for (const c of changes) {
    const hit = locate(copy, c.ref);
    if (!hit) return { ok: false, raw: null, missing: c.ref };
    hit.node.pos = { col: c.cell.col, row: c.cell.row };
  }
  return { ok: true, raw: copy };
}

/* Певна відмова сервера: код стану 4xx І непорожній рядковий `code`. Усе інше (мережа, 5xx, не обʼєкт, `ok:false` без коду, навіть
   `200 {ok:false}`) — НЕПЕВНЕ: сервер міг записати файл і не встигнути чи не змогти про це сказати. Помилитись у бік «непевне» дешево
   (контролер перечитає файл), у бік «певне» — ні (відкотить журнал, хоча зміст ліг).
   `200 {ok:false}` лишається непевним НАВМИСНЕ: тіло не несе коду, тож машинного контракту нема, а майбутня помилка ПІСЛЯ заміни файла
   дала б хибний відкат журналу. */
const certainRefusal = (status, body) => typeof body?.code === "string" && body.code !== ""
  && ((Number.isInteger(status) && status >= 400 && status < 500) || (status === 503 && body.code === "busy"));   // `503 busy` — замок не взято, нічого не писали: ЄДИНИЙ певний 5xx
const is4xx = (status) => Number.isInteger(status) && status >= 400 && status < 500;
/** Текст помилки; геттер `message`, що кидає, не вилітає. */
const msgOf = (e) => { try { const m = e && e.message; return typeof m === "string" ? m : undefined; } catch { return undefined; } };

/**
 * Записати зміни з ревізією; на `409 stale` — один раз перечитати й накласти ТОЙ САМИЙ намір на СВІЖИЙ файл.
 * Два способи задати, що писати:
 *  - етап А: `changes: [{ref, cell}]` (клітинки, `applyCells`);
 *  - етап Б: `apply(raw) → {ok, raw, reason?, …}` (намір; коли є, `changes` ігноруємо). Його результат НЕ викидаємо: після `409`
 *    `apply` запускається знову на свіжому файлі, а повернений `applied` — це результат тієї спроби, що справді пішла в `send`
 *    (запис журналу будується з нього, а не з першої спроби: `target`/`prev.shifted` мусять збігтись із файлом).
 * `history` — необовʼязковий непорожній рядок для запису в історію ітерації; їде в КОЖНІЙ спробі третім аргументом `send(flow, rev, {history})`
 * (без нього — порожній обʼєкт; кожна спроба отримує СВІЙ новий обʼєкт). Довжину/символи чистить сервер і контролер, тут текст не міняємо.
 * `send(flow, rev, extra) → {status, body}`, `read() → {flow, rev, error?}`; обидва можуть кидати — функція НЕ кидає ніколи
 * (навіть на покручених результатах: геттери, що кидають, Proxy, виклик без аргумента): будь-який виняток — `{ok:false, reason:"error", uncertain: <чи вже слали>}`.
 *
 * Результат `{ok, rev?, raw?, applied?, reason?, message?, uncertain?, …}`. На успіху `rev` — завжди рядок (не рядок у відповіді → `""`).
 * Загальна відмова сервера (`reason: "error"`) несе `code` сервера, якщо він був (контролер розрізняє `unreadable`/`busy`).
 * `reason`: `bad-intent` (нема ні `apply`, ні масиву `changes`, або `apply` кинув/не дав `reason`), `missing` (вузла вже нема; лише шлях `changes`), `stale`
 * (знову змінився), `unreadable` (файл побитий / `read` кинув / без рядкового `rev`), `downgrade`, `error`, або `reason` відмови `apply` (разом з його
 * додатковими полями, напр. `node`). `uncertain` (лише на відмові): `false` — файл певно НЕ записано (`apply` відмовив, `missing`, `stale`, `downgrade` із 4xx,
 * 4xx із кодом, `503 busy`, `read` повернув не те після `409`); `true` — не знаємо (виняток `send`/`read`, 5xx, 409 без коду, тіло не обʼєкт, `ok:false` без коду, будь-який
 * несподіваний виняток після відправлення).
 * `applied` (лише з `apply`) — на успіху й на відмові після відправленої спроби: результат `apply` останньої відправленої спроби.
 */
export async function saveWithRev(args = {}) {
  let sent = false, done = {};
  try {
    const { raw, rev, changes, apply, history, send, read } = args;
    const extra = typeof history === "string" && history !== "" ? { history } : {};
    let cur = raw, curRev = rev;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let ap, thrown = false;
      if (!apply && !Array.isArray(changes)) return { ok: false, reason: "bad-intent", uncertain: false };
      try { ap = apply ? apply(cur) : applyCells(cur, changes); }
      catch (e) { thrown = true; ap = { ok: false, reason: "bad-intent", message: msgOf(e) }; }
      if (!isObj(ap) || ap.ok !== true || !isObj(ap.raw)) {
        if (!apply) return { ok: false, reason: thrown ? "bad-intent" : "missing", uncertain: false };
        const { ok: _ok, raw: _raw, reason, uncertain: _u, ...rest } = isObj(ap) ? ap : {};
        return { ...rest, ok: false, reason: typeof reason === "string" && reason !== "" ? reason : "bad-intent", uncertain: false };
      }
      if (apply) done = { applied: ap };
      let resp;
      sent = true;
      try { resp = await send(ap.raw, curRev, { ...extra }); }
      catch (e) { return { ok: false, reason: "error", message: msgOf(e), uncertain: true, ...done }; }
      const status = resp?.status;
      const body = isObj(resp?.body) ? resp.body : null;
      if (body?.ok === true) return { ok: true, rev: typeof body.rev === "string" ? body.rev : "", raw: ap.raw, ...done };
      if (body?.code === "downgrade") return { ok: false, reason: "downgrade", message: body.error, uncertain: !is4xx(status), ...done };
      if (status === 409 && body?.code === "stale") {
        if (attempt === 1) return { ok: false, reason: "stale", uncertain: false, ...done };
        let fresh;
        try { fresh = await read(); }
        catch (e) { return { ok: false, reason: "unreadable", message: msgOf(e), uncertain: true, ...done }; }
        if (!fresh || !isObj(fresh.flow) || typeof fresh.rev !== "string") return { ok: false, reason: "unreadable", message: fresh?.error, uncertain: false, ...done };   // 409 = сервер не писав; без рядкового `rev` слати нічого
        cur = fresh.flow; curRev = fresh.rev;
        continue;
      }
      return { ok: false, reason: "error", message: body?.error, ...(typeof body?.code === "string" && body.code !== "" ? { code: body.code } : {}), uncertain: !certainRefusal(status, body), ...done };
    }
    return { ok: false, reason: "stale", uncertain: false };
  } catch (e) {
    return { ok: false, reason: "error", message: msgOf(e) ?? "unexpected", uncertain: sent, ...(sent ? done : {}) };
  }
}
