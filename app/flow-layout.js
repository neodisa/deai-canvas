/**
 * Чиста розкладка флоу: ранги → координати кадрів і точки ребер.
 * Ні DOM, ні fetch. Висоту кадру дає викликач (`heightOf`), бо вона приходить
 * із манифеста знімків, а модуль про знімки нічого не знає.
 */
import { mainPath } from "./flow-model.js";

/* ═══ Флоу 2: сітка «колонка × ряд», ранги без зворотних ребер, зум за шириною кадру ═══
   Усе тут — чисті функції у світових пікселях. */

/* Висота «першого екрана» за ширинами пристроїв, які знає канвас; для решти — з пропорції. */
const FOLDS = new Map([[1280, 800], [768, 1024], [375, 812]]);

/* Нижня межа ширини: нуль чи мінус дали б Infinity/NaN у порогах і розмірах. */
const MIN_W = 240;

/** Розміри за шириною кадру: усе, що залежить від пристрою, береться ЗВІДСИ, а не з констант. */
export function dims(W) {
  W = Math.max(W, MIN_W);
  const FOLD = FOLDS.get(W) ?? Math.round(W >= 1024 ? 800 : W >= 600 ? W * 4 / 3 : W * 2.165);
  const F = Math.max(0.62, Math.min(1, W / 1200));
  const GX = Math.round(Math.max(300, W * 0.43));
  const SBW = Math.round(Math.max(600 * F, W * 0.75));
  const SBH = Math.round(Math.max(340 * F, FOLD * 0.5));
  return {
    W, FOLD, F, GX, GY_SC: 320, GY_SM: 230,
    kw: { screen: W, decision: 440 * F, start: 440 * F, end: 440 * F, sub: SBW },
    kh: { screen: FOLD, decision: 440 * F, start: 170 * F, end: 170 * F, sub: SBH },
  };
}

/** Смуга морфу «схема → кадри»: вузька ширина кадру дає вищий поріг, бо кадр у схемі й так малий. */
export function thresholds(W) {
  W = Math.max(W, MIN_W);
  const T1 = Math.max(0.17, 130 / W);
  return { T1, T2: T1 * 1.38 };
}

/** t морфу (0 — схема, 1 — кадри) від масштабу камери. */
export function zoomT(s, W) {
  W = Math.max(W, MIN_W);
  const { T1, T2 } = thresholds(W);
  return Math.max(0, Math.min(1, (s - T1) / (T2 - T1)));
}

export const lerpBox = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t,
});

/** Камера, що вписує межі `b` у `view` ({W,H}); `maxS` — стеля масштабу, `pad` — поле з кожного боку. */
export function fitTarget(b, view, maxS, pad) {
  const s = Math.max(0.03, Math.min(maxS, (view.W - pad * 2) / b.w, (view.H - pad * 2) / b.h));
  return { s, x: view.W / 2 - (b.x + b.w / 2) * s, y: view.H / 2 - (b.y + b.h / 2) * s };
}

/** Камера, що вписує межі й НЕ зупиняється посеред смуги морфу: там обидва види напівпрозорі.
 *  `boundsAt(t)` — межі вмісту у схемі (0) і в кадрах (1). */
export function fitBest(boundsAt, view, W, pad = 30) {
  const { T1, T2 } = thresholds(W);
  const a = fitTarget(boundsAt(0), view, 1, pad);
  if (a.s <= T1) return a;
  const b = fitTarget(boundsAt(1), view, 1, pad);
  if (b.s >= T2) return b;
  return fitTarget(boundsAt(0), view, T1, pad);
}

/* Ребро стану (`a#x`) рахується від його екрана: стан не є окремим вузлом сітки. */
const topId = (id) => (typeof id === "string" ? id.split("#")[0] : id);

/** Ранги без зворотних ребер: DFS від start (інакше від усіх підряд), ребро у вузол на стеку — зворотне
 *  й у ранг не йде (інакше петля «назад» штовхала б ціль праворуч); далі найдовший шлях по решті. */
export function ranksOf(flow) {
  const ids = flow.nodes.map((n) => n.id);
  const known = new Set(ids);
  const out = new Map(ids.map((id) => [id, []]));
  for (const e of flow.edges) {
    if (e.kind === "back") continue;
    const from = topId(e.from), to = topId(e.to);
    if (from === to || !known.has(from) || !known.has(to)) continue;
    out.get(from).push(to);
  }
  const start = flow.nodes.find((n) => n.kind === "start");
  const roots = start ? [start.id, ...ids.filter((id) => id !== start.id)] : ids;
  const mark = new Map();                                   // 1 — на стеку, 2 — завершено
  const keep = new Map(ids.map((id) => [id, []]));
  const dfs = (id) => {
    mark.set(id, 1);
    for (const to of out.get(id)) {
      if (mark.get(to) === 1) continue;
      keep.get(id).push(to);
      if (!mark.has(to)) dfs(to);
    }
    mark.set(id, 2);
  };
  for (const r of roots) if (!mark.has(r)) dfs(r);
  const rank = new Map(ids.map((id) => [id, 0]));
  const deg = new Map(ids.map((id) => [id, 0]));
  for (const tos of keep.values()) for (const to of tos) deg.set(to, deg.get(to) + 1);
  const q = ids.filter((id) => deg.get(id) === 0);
  while (q.length) {
    const id = q.shift();
    for (const to of keep.get(id)) {
      rank.set(to, Math.max(rank.get(to), rank.get(id) + 1));
      deg.set(to, deg.get(to) - 1);
      if (deg.get(to) === 0) q.push(to);
    }
  }
  return rank;
}

const cellNum = (v) => (Number.isInteger(v) && v >= 0 ? v : undefined);

/** Клітинка кожного верхнього вузла. `pos` — рука дизайнера й головніший за ранг; він може бути
 *  ЧАСТКОВИМ (лише `col` чи лише `row` — так пишуть руками): бракуюча колонка — ранг, бракуючий
 *  ряд — перший вільний у колонці. Повні `pos` розставляються першими, щоб часткові їх не витіснили. */
export function placeCells(flow) {
  const rank = ranksOf(flow), cells = new Map(), taken = new Set();
  const key = (c, r) => `${c}:${r}`;
  const posOf = (n) => ({ col: cellNum(n.pos?.col), row: cellNum(n.pos?.row) });
  for (const n of flow.nodes) {
    const { col, row } = posOf(n);
    if (col !== undefined && row !== undefined && !taken.has(key(col, row))) {
      cells.set(n.id, { col, row }); taken.add(key(col, row));
    }
  }
  const put = (n, col, row) => {
    while (taken.has(key(col, row))) row += 1;
    cells.set(n.id, { col, row }); taken.add(key(col, row));
  };
  /* Т-Б21a: головний шлях лежить в одному ряду (`mainRow`), гілки — слотами +1, −1, +2, −2… навколо нього. Лише коли шлях є
     (`flow.path` — ознака розібраного флоу: сирі флоу без нього лишаються на старій розкладці). */
  const path = Array.isArray(flow.path) ? mainPath(flow) : [];
  if (path.length) {
    const onPath = new Set(path), perCol = new Map(), slot = new Map();
    const colOf = (n) => posOf(n).col ?? rank.get(n.id) ?? 0;
    const todo = flow.nodes.filter((n) => !cells.has(n.id));
    const branch = todo.filter((n) => !onPath.has(n.id) && posOf(n).row === undefined);
    for (const n of branch) perCol.set(colOf(n), (perCol.get(colOf(n)) || 0) + 1);
    /* Ряд головного шляху: ряд явного вузла шляху; інакше стільки рядів «вгору», скільки треба найширшій колонці гілок, щоб ряди лишились ≥ 0. */
    const hand = path.map((id) => cells.get(id)).find(Boolean);
    const mainRow = hand ? hand.row : Math.max(0, ...[...perCol.values()].map((c) => Math.floor(c / 2)));
    for (const n of todo.filter((x) => onPath.has(x.id))) put(n, colOf(n), posOf(n).row ?? mainRow);
    for (const n of todo.filter((x) => !onPath.has(x.id) && posOf(x).row !== undefined)) put(n, colOf(n), posOf(n).row);
    for (const n of branch) {
      const col = colOf(n);
      let k = slot.get(col) || 1, row;
      for (;; k++) {
        if (!taken.has(key(col, mainRow + k))) { row = mainRow + k; break; }
        if (mainRow - k >= 0 && !taken.has(key(col, mainRow - k))) { row = mainRow - k; break; }
      }
      slot.set(col, k);
      put(n, col, row);
    }
    return cells;
  }
  for (const n of flow.nodes) {
    if (cells.has(n.id)) continue;
    const p = posOf(n);
    put(n, p.col ?? rank.get(n.id) ?? 0, p.row ?? 0);
  }
  return cells;
}

/** Прямокутники вузлів у схемі (`sm`, t=0) і в кадрах (`sc`, t=1). У схемі всі ряди однакової висоти
 *  (кадр), у кадрах ряд росте до найвищого екрана (`nearH` — кадр + анатомія + стани). Порожні колонки
 *  й ряди між зайнятими пропускаються. `cols`/`rowsSM`/`rowsSC` несуть ще ОДИН віртуальний запис
 *  у кінці — ціль перетягування в нову клітинку (`virt: true`, індекс max+1).
 *  Кожен запис несе справжній індекс клітинки `c`/`r`: порожні колонки й ряди пропущено, тож індекс масиву
 *  НЕ дорівнює номеру клітинки — споживач (T11) шукає за `rec.c`/`rec.r`. */
export function gridLayout(flow, cells, d, nearH) {
  const tops = flow.nodes.filter((n) => cells.has(n.id));
  /* Власні ключі: `kind: "constructor"` не мусить дати NaN-ширину через прототип. */
  const kindOf = (n) => (Object.hasOwn(d.kw, n.kind) ? n.kind : "screen");
  const colW = new Map(), rowSC = new Map();
  /* Зайнятість — за наявністю вузла, а не за висотою: кадр без знімка дає `nearH` 0/undefined/NaN,
     і ряд не мусить зникати разом із ним. Висоту знизу тримає кадр пристрою. */
  for (const n of tops) {
    const { col, row } = cells.get(n.id), k = kindOf(n);
    colW.set(col, Math.max(colW.get(col) || 0, d.kw[k]));
    const h = k === "screen" ? Math.max(d.kh.screen, Number(nearH(n.id)) || 0) : d.kh.screen;
    rowSC.set(row, Math.max(rowSC.get(row) || 0, h));
  }
  /* Лише зайняті індекси, відсортовані: цикл «0..max» висів би на `pos: {col: 1e12}`. */
  const usedC = [...colW.keys()].sort((a, b) => a - b);
  const usedR = [...rowSC.keys()].sort((a, b) => a - b);
  const maxC = usedC.length ? usedC[usedC.length - 1] : -1;
  const maxR = usedR.length ? usedR[usedR.length - 1] : -1;
  const cols = [], rowsSM = [], rowsSC = [];
  let x = 0;
  for (const c of usedC) { const w = colW.get(c); cols.push({ c, x, w }); x += w + d.GX; }
  cols.push({ c: maxC + 1, x, w: d.W, virt: true });
  let ya = 0, yb = 0;
  for (const r of usedR) {
    const hb = rowSC.get(r);
    rowsSM.push({ r, y: ya, h: d.kh.screen }); rowsSC.push({ r, y: yb, h: hb });
    ya += d.kh.screen + d.GY_SM; yb += hb + d.GY_SC;
  }
  rowsSM.push({ r: maxR + 1, y: ya, h: d.kh.screen, virt: true });
  rowsSC.push({ r: maxR + 1, y: yb, h: d.kh.screen, virt: true });
  const colOf = new Map(cols.map((c) => [c.c, c]));
  const rA = new Map(rowsSM.map((r) => [r.r, r])), rB = new Map(rowsSC.map((r) => [r.r, r]));
  const at = new Map();
  for (const n of tops) {
    const { col, row } = cells.get(n.id), k = kindOf(n), C = colOf.get(col);
    const w = d.kw[k], h = d.kh[k];
    const x0 = C.x + (C.w - w) / 2;
    const dy = k === "screen" ? 0 : (d.kh.screen - h) / 2;       // неекрани центруються на висоті кадру
    at.set(n.id, { sm: { x: x0, y: rA.get(row).y + dy, w, h }, sc: { x: x0, y: rB.get(row).y + dy, w, h } });
  }
  return { at, cols, rowsSM, rowsSC };
}

/** Індекси ребер (у `flow.edges`) між сусідніми вершинами основного шляху: стрілка головного шляху. Ребро «через одну» (A→C при
 *  шляху A→B→C) і ребра `back` не входять; шляху немає — порожня множина. */
export function mainEdgeSet(flow) {
  const path = mainPath(flow), out = new Set();
  if (path.length < 2) return out;
  const next = new Map();
  for (let i = 0; i + 1 < path.length; i++) next.set(path[i], path[i + 1]);
  flow.edges.forEach((e, i) => { if (e.kind !== "back" && next.get(e.from) === e.to) out.add(i); });
  return out;
}
