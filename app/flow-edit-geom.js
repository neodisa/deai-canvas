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
