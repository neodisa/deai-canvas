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
