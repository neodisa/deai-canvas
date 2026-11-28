/**
 * Геометрія редагування флоу: «+»-порти, зона наведення, вибір сторони, список вибору екрана.
 * Чисті функції без DOM (юніти `tests/flow-edit-geom.test.mjs`); алгоритми перенесено з прототипа v4 (`nearNode`, `drawPorts`, `snapSide`, `screenPick`).
 * Прямокутники — екранні px (`{x, y, w, h}`); сторони — `L|R|T|B`.
 */
export const OPP = { L: "R", R: "L", T: "B", B: "T" };
export const ZONE = 44;                       // px навколо вузла, де він лишається «наведеним» (гістерезис)
export const PORT_OFFSET = 22;                // порт стоїть на стільки px ЗОВНІ від своєї сторони
export const PORT_MIN = 18;                   // вузол менший за це (min(w, h)) портів не має: камера його надто зменшила
export const SNAP_MID = 10, SNAP_OUTER = 0.5;

/** Точка в зоні 44 px навколо прямокутника (межа включно, кут рахується по обох осях). */
export function inZone(rect, p, zone = ZONE) {
  return p.x >= rect.x - zone && p.x <= rect.x + rect.w + zone && p.y >= rect.y - zone && p.y <= rect.y + rect.h + zone;
}

/** Чиї порти малювати: під час протягування — ніхто; інакше вибраний вузол, а коли вибору нема — наведений. */
export function portsOwner({ selected, hovered, dragging }) {
  if (dragging) return null;
  return selected ?? hovered ?? null;
}

/** Порти вузла: `[{side, x, y}]`. Фініш — жодного; Старт — лише R і B (входу в нього нема); надмалий вузол — жодного.
 *  Нижній порт стоїть під анатомією (`anatBottom` — низ усього, що лежить під кадром), а не під кадром. */
export function portPoints(rect, kind, anatBottom) {
  if (kind === "end" || Math.min(rect.w, rect.h) < PORT_MIN) return [];
  const mx = rect.x + rect.w / 2, my = rect.y + rect.h / 2;
  const bottom = Math.max(rect.y + rect.h, Number.isFinite(anatBottom) ? anatBottom : 0);
  const all = [
    { side: "R", x: rect.x + rect.w + PORT_OFFSET, y: my },
    { side: "L", x: rect.x - PORT_OFFSET, y: my },
    { side: "B", x: mx, y: bottom + PORT_OFFSET },
    { side: "T", x: mx, y: rect.y - PORT_OFFSET },
  ];
  return kind === "start" ? all.filter((p) => p.side === "R" || p.side === "B") : all;
}

/** Сторона, до якої «прилипає» курсор (дослівно `snapSide` прототипа):
 *  1) найближча «середина сторони» в межах `mid` px (включно; при рівності виграє пізніша в порядку R, L, B, T);
 *  2) інакше зовнішня половина — домінантна вісь нормованого зсуву від центра;
 *  3) інакше (внутрішнє ядро) — сторона, що дивиться на джерело. */
export function snapSide(rect, p, srcPoint, mid = SNAP_MID) {
  const { x, y, w, h } = rect;
  const mids = [["R", x + w, y + h / 2], ["L", x, y + h / 2], ["B", x + w / 2, y + h], ["T", x + w / 2, y]];
  let best = null, bd = Infinity;
  for (const [s, mx, my] of mids) {
    const d = Math.hypot(p.x - mx, p.y - my);
    if (d <= bd) { bd = d; best = s; }
  }
  if (bd <= mid) return best;
  const cx = x + w / 2, cy = y + h / 2;
  const ox = (p.x - cx) / (w / 2), oy = (p.y - cy) / (h / 2);
  if (Math.max(Math.abs(ox), Math.abs(oy)) >= SNAP_OUTER) return Math.abs(ox) >= Math.abs(oy) ? (ox > 0 ? "R" : "L") : (oy > 0 ? "B" : "T");
  const dx = srcPoint.x - cx, dy = srcPoint.y - cy;
  return Math.abs(dx) * h >= Math.abs(dy) * w ? (dx > 0 ? "R" : "L") : (dy > 0 ? "B" : "T");
}

/** Рядки вибору екрана: збіги за назвою (без урахування регістру, будь-де в рядку), «Новий екран «…»» при непорожньому запиті
 *  і «Нове рішення» — завжди останнім. */
export function pickerItems(pages, query) {
  const q = String(query ?? "").trim();
  const lq = q.toLowerCase();
  const out = [];
  for (const p of pages ?? []) {
    if (lq && !String(p.name ?? "").toLowerCase().includes(lq)) continue;
    out.push({ kind: p.kind === "state" ? "state" : "page", id: p.id, name: p.name });
  }
  if (q) out.push({ kind: "new", name: q });
  out.push({ kind: "decision", name: "" });
  return out;
}

/* ── Т-Б11: протягування стрілок, прилипання, перепідключення ── */
export const SIDE_N = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };   // зовнішня нормаль сторони
export const CELL_MAX = 10000;                                            // стеля клітинки в намірі: col/row — цілі в 0..CELL_MAX

/** Клітинка для наміру: цілі `col`/`row` у 0..CELL_MAX; усе інше (не число, NaN, ±Infinity, нема поля) — `null`. */
export function clampCell(c) {
  if (!c || !Number.isFinite(c.col) || !Number.isFinite(c.row) || typeof c.col !== "number" || typeof c.row !== "number") return null;
  const f = (v) => Math.min(CELL_MAX, Math.max(0, Math.floor(v)));
  return { col: f(c.col), row: f(c.row) };
}

/** Середина сторони прямокутника. */
export function sidePoint(rect, side) {
  const { x, y, w, h } = rect;
  return side === "R" ? { x: x + w, y: y + h / 2 } : side === "L" ? { x, y: y + h / 2 } : side === "B" ? { x: x + w / 2, y: y + h } : { x: x + w / 2, y };
}

/** `"b#s1"` → `{node: "b", state: "s1"}`; `"b"` → `{node: "b", state: null}`. */
export function parseRef(ref) {
  const [node, state] = String(ref).split("#");
  return { node, state: state ?? null };
}
const refOf = (e) => (e.state ? `${e.node}#${e.state}` : e.node);

/** Чи може `over` (`{ref, kind?}`, що під указівником) бути кінцем стрілки: це вузол, не Старт і не з `banned` (повні посилання `вузол` / `вузол#стан`). */
export function targetOk(over, banned = []) {
  return !!over && typeof over.ref === "string" && over.kind !== "start" && !banned.includes(over.ref);
}

/** Намір «стрілка від `from` до вузла під указівником» (`over: {ref, kind?, rect}`; `rect`, `p`, `srcPoint` — в одних координатах).
 *  `null`, коли цілі нема, це сам початок (вузол І стан) чи Старт. Сторона цілі — `snapSide` від точки відпускання. */
export function connectIntent({ flow, from, over, p, fromSide, srcPoint }) {
  if (!targetOk(over, [refOf(from)])) return null;
  return { op: "add-edge", flow, from, to: parseRef(over.ref), fromSide, toSide: snapSide(over.rect, p, srcPoint) };
}

/** Намір перенаправити кінець ребра (`edge` — розібране ребро з `rawFrom`/`rawTo`). Нова ціль — не Старт, не поточний кінець і не протилежний
 *  (петлі нема): `null` тоді й коли ребро не має сирого запису. `edge` у наміру — посилання `{from, to, el?}` на сирі рядки. */
export function redirectIntent({ flow, edge, end, over }) {
  if (end !== "from" && end !== "to") return null;
  if (typeof edge?.rawFrom !== "string" || typeof edge?.rawTo !== "string") return null;
  const ref = (n, s) => (s ? `${n}#${s}` : n);
  const banned = [ref(edge.from, edge.fromState), ref(edge.to, edge.toState)];       // обидва кінці: свій (нічого міняти) і протилежний (петля)
  if (!targetOk(over, banned)) return null;
  const e = { from: edge.rawFrom, to: edge.rawTo };
  if (typeof edge.el === "string" && edge.el !== "") e.el = edge.el;
  return { op: "redirect", flow, edge: e, end, to: parseRef(over.ref) };
}

/** План відпускання стрілки в порожнечі: звідки, з якого боку і в яку клітинку; `null`, коли клітинки нема (поза полотном, NaN). */
export function dropCellPlan({ flow, from, fromSide, cell }) {
  const c = clampCell(cell);
  return c ? { flow, from, side: fromSide, cell: c } : null;
}

/** Рядок вибору екрана → намір. З `plan.cell` (відпускання в порожнечі) несе `cell`; без нього (порт) — без. */
export function pickerIntent(item, plan) {
  if (!plan) return null;
  const base = { flow: plan.flow, from: plan.from, side: plan.side };
  const out = item.kind === "decision"
    ? { op: "add-decision", ...base }
    : { op: "add-screen", ...base, pageId: item.kind === "new" ? null : item.id, name: item.kind === "new" ? item.name : null };
  if (plan.cell) out.cell = plan.cell;
  return out;
}

/** Тимчасова стрілка: крива від `a` (нормаль `na`) до `b` (нормаль цілі `nb`, `null` — вільний кінець) і трикутна головка на `b`. */
export function tmpPath(a, na, b, nb) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y), k = Math.min(140, Math.max(24, dist * 0.4));
  const n1 = na ?? [b.x >= a.x ? 1 : -1, 0], n2 = nb ?? [b.x >= a.x ? -1 : 1, 0];
  const c1 = { x: a.x + n1[0] * k, y: a.y + n1[1] * k }, c2 = { x: b.x + n2[0] * k, y: b.y + n2[1] * k };
  let dx = b.x - c2.x, dy = b.y - c2.y;
  const L = Math.hypot(dx, dy) || 1;
  dx /= L; dy /= L;
  const bx = b.x - dx * 9, by = b.y - dy * 9;
  const f = (n) => Math.round(n * 10) / 10;
  return {
    d: `M${f(a.x)},${f(a.y)}C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(b.x)},${f(b.y)}`,
    head: `M${f(b.x)},${f(b.y)}L${f(bx - dy * 4.5)},${f(by + dx * 4.5)}L${f(bx + dy * 4.5)},${f(by - dx * 4.5)}Z`,
  };
}
