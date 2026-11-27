/**
 * Запис `pos` у `flow.json` (етап А): чиста логіка, без DOM і fetch. Файл правиться ЗА ІНДЕКСАМИ сирого файла
 * (`rawFlow`/`rawNode` з `readFlows`) і лише в глибокій копії: невдалий запис не лишає в памʼяті позицію, якої нема на диску.
 * Усе, чого не торкаємось (інші поля, `version`, чужі вузли), їде назад як є.
 */
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Вузол сирого файла за посиланням `{rawFlow, rawNode, flowId, nodeId, synth}`; `null`, якщо його немає.
 *  Спершу — за індексами (з перевіркою id), далі — за id (агент міг дописати вузли чи флоу попереду). `synth` — смуга v1 без
 *  власного id (або з повторним): шукається лише за індексом смуги, бо вигаданий `lane-N` у файлі не існує. */
export function locate(raw, ref) {
  const flows = Array.isArray(raw?.flows) ? raw.flows : [];
  const byIdx = flows[ref.rawFlow];
  const flowOk = (f) => isObj(f) && Array.isArray(f.nodes) && (ref.synth || f.id === ref.flowId);
  const flow = flowOk(byIdx) ? byIdx : (ref.synth ? null : flows.find(flowOk));
  if (!flow) return null;
  const direct = flow.nodes[ref.rawNode];
  const node = isObj(direct) && direct.id === ref.nodeId ? direct : flow.nodes.find((n) => isObj(n) && n.id === ref.nodeId);
  return node ? { flow, node } : null;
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
