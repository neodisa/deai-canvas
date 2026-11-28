// flow-2c: Д Т-В4 — план сторінок експорту й бюджет памʼяті. Чиста: без DOM, без i18n.
import { thresholds } from "./flow-layout.js";

export const A3 = { w: 1527, h: 1062 }; // 404 × 281 мм при 96 dpi (поля 8 мм)
export const PAD = 24;
export const MAX_TILES = 6;
export const MEM_BUDGET = 400 * 1024 * 1024;

/** Друк тримає розкодованими всі `<image>`: повна висота знімка, навіть коли видно лише першу сторінку. */
export const estimateBytes = (frames) => (frames ?? []).reduce((s, f) => s + (f.srcW || 0) * (f.srcH || 0) * 4, 0);

function tilesFor(b, s, page) {
  const tw = (page.w - 2 * PAD) / s, th = (page.h - 2 * PAD) / s;
  const cols = Math.max(1, Math.ceil(b.w / tw - 1e-9)), rows = Math.max(1, Math.ceil(b.h / th - 1e-9));
  const tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tiles.push({ col: c, row: r, x: b.x + c * tw, y: b.y + r * th, w: tw, h: th });
  return { cols, rows, tiles };
}
const single = (level, b, s, page) => ({ level, scale: s, cols: 1, rows: 1, why: null,
  tiles: [{ col: 0, row: 0, x: b.x, y: b.y, w: (page.w - 2 * PAD) / s, h: (page.h - 2 * PAD) / s }] });

/**
 * Рівень і плитки одного флоу. Те саме правило, що «Вписати» на екрані (`thresholds(W).T2`):
 * одна сторінка кадрами → плитки кадрів при T2 (≤ maxTiles) → схема на одній сторінці (`why`: too-many-tiles | memory).
 */
export function planFlowPages({ framesBox, schemaBox, W, bytes = 0, page = A3, maxTiles = MAX_TILES, memBudget = MEM_BUDGET }) {
  const { T2 } = thresholds(W);
  const fit = (b) => Math.min((page.w - 2 * PAD) / Math.max(b.w, 1), (page.h - 2 * PAD) / Math.max(b.h, 1));
  const memOk = bytes <= memBudget;
  if (memOk && fit(framesBox) >= T2) return single("frames", framesBox, Math.min(fit(framesBox), 1), page);
  if (memOk) {
    const g = tilesFor(framesBox, T2, page);
    if (g.tiles.length <= maxTiles) return { level: "frames", scale: T2, why: null, ...g };
  }
  return { ...single("schema", schemaBox, Math.min(fit(schemaBox), 1), page), why: memOk ? "too-many-tiles" : "memory" };
}

/**
 * Бюджет на ВЕСЬ документ «усіх флоу»: жадібно (найбільші за `bytes` першими) переводить записи рівня `frames`
 * на `schemaPlan`, доки сума не вкладеться. Копія записів; порядок не змінюється.
 */
export function fitDocumentBudget(entries, budget = MEM_BUDGET) {
  const out = entries.map((e) => ({ ...e }));
  let sum = out.reduce((s, e) => s + (e.plan.level === "frames" ? e.bytes || 0 : 0), 0);
  const order = out.map((_, i) => i).filter((i) => out[i].plan.level === "frames" && out[i].schemaPlan)
    .sort((a, b) => (out[b].bytes || 0) - (out[a].bytes || 0));
  for (const i of order) {
    if (sum <= budget) break;
    sum -= out[i].bytes || 0;
    out[i].plan = out[i].schemaPlan;
  }
  return out;
}

/** Зміст і нумерація: один флоу — без змісту; сторінки послідовні від першої після змісту. */
export function planDocument(items, { tocPerPage = 40 } = {}) {
  const tocPages = items.length > 1 ? Math.ceil(items.length / tocPerPage) : 0;
  let page = tocPages + 1;
  const entries = items.map((it) => {
    const e = { ...it, firstPage: page };
    page += it.plan.tiles.length;
    return e;
  });
  return { tocPages, entries, total: page - 1 };
}
