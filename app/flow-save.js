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

/**
 * Записати зміни з ревізією; на `409 stale` — один раз перечитати й накласти ті самі зміни на СВІЖИЙ файл.
 * `send(flow, rev) → {status, body}`, `read() → {flow, rev, error?}`. Результат `{ok, rev?, raw?, reason?, message?}`:
 * `reason` — `missing` (вузла вже нема), `stale` (знову змінився), `unreadable` (файл побитий), `downgrade`, `error`.
 */
export async function saveWithRev({ raw, rev, changes, send, read }) {
  let cur = raw, curRev = rev;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ap = applyCells(cur, changes);
    if (!ap.ok) return { ok: false, reason: "missing" };
    const { status, body } = await send(ap.raw, curRev);
    if (body?.ok === true) return { ok: true, rev: body.rev, raw: ap.raw };
    if (body?.code === "downgrade") return { ok: false, reason: "downgrade", message: body.error };
    if (status === 409 && body?.code === "stale") {
      if (attempt === 1) return { ok: false, reason: "stale" };
      const fresh = await read();
      if (!fresh || !isObj(fresh.flow)) return { ok: false, reason: "unreadable", message: fresh?.error };
      cur = fresh.flow; curRev = fresh.rev;
      continue;
    }
    return { ok: false, reason: "error", message: body?.error };
  }
  return { ok: false, reason: "stale" };
}
