/**
 * Набір іконок Deai (стиль B · Fine; правила й рішення — `ICONS.md` у корені): кожна іконка — геометрія, з якої
 * виходить її SVG. Звідси пишуться `app/icons.js` (блок `ICONS`) і копія коментатора `commenter/src/icons.js`
 * (`node bin/icons.mjs`); `tests/icons-set.test.mjs` звіряє обидва файли з цим модулем і перевіряє правила.
 *
 * Без залежностей: контури — з відрізків, дуг навколо центру й кривих; модифікатори (коса риска, плюс, крапка)
 * вирізають свій проміжок з основи вибіркою: основа розбивається на точки, точки в проміжку відкидаються, решта
 * стає лініями. Модуль чистий — нічого не пише, лише віддає рядки.
 */

/* ───── Правила (ICONS.md) ───── */
export const SW = 1.25;
const e = SW / 2, R = 2, RS = 0.75, GAP = 1.25;
const C0 = 7 + e; // осі, що стоять самі (стрижні, хрест плюса): одна кромка лінії — на цілому пікселі

/* ───── Модель контуру: сегменти → `d` SVG і → точки для вирізання ───── */
const n = (v) => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };
const P = (x, y) => [x, y];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, v, k = 1) => [a[0] + v[0] * k, a[1] + v[1] * k];
const len = (v) => Math.hypot(v[0], v[1]);
const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l]; };
const ang = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
const onCircle = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];

class Path {
  constructor() { this.s = []; }
  M(p) { this.s.push({ t: "M", p }); return this; }
  L(p) { this.s.push({ t: "L", p }); return this; }
  /** Дуга навколо центру `c` радіусом `r` від поточної точки до кута `a1` (радіани); `cw` — за годинниковою на екрані. */
  A(c, r, a1, cw) { this.s.push({ t: "A", c, r, a1, cw, p: onCircle(c, r, a1) }); return this; }
  C(c1, c2, p) { this.s.push({ t: "C", c1, c2, p }); return this; }
  Q(c1, p) { this.s.push({ t: "Q", c1, p }); return this; }
  Z() { this.s.push({ t: "Z" }); return this; }
  d() {
    let out = "", cur = null, start = null;
    for (const g of this.s) {
      if (g.t === "M") { out += `M${n(g.p[0])} ${n(g.p[1])}`; cur = start = g.p; }
      else if (g.t === "L") { out += `L${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "A") {
        const a0 = ang(g.c, cur); let d = g.a1 - a0;
        if (g.cw) { while (d <= 1e-9) d += 2 * Math.PI; } else { while (d >= -1e-9) d -= 2 * Math.PI; }
        const sweepAbs = Math.abs(d);
        if (sweepAbs > 2 * Math.PI - 1e-6) { // повне коло — двома половинами
          const mid = onCircle(g.c, g.r, a0 + d / 2);
          out += `A${n(g.r)} ${n(g.r)} 0 0 ${g.cw ? 1 : 0} ${n(mid[0])} ${n(mid[1])}A${n(g.r)} ${n(g.r)} 0 0 ${g.cw ? 1 : 0} ${n(g.p[0])} ${n(g.p[1])}`;
        } else out += `A${n(g.r)} ${n(g.r)} 0 ${sweepAbs > Math.PI ? 1 : 0} ${g.cw ? 1 : 0} ${n(g.p[0])} ${n(g.p[1])}`;
        cur = g.p;
      } else if (g.t === "C") { out += `C${n(g.c1[0])} ${n(g.c1[1])} ${n(g.c2[0])} ${n(g.c2[1])} ${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "Q") { out += `Q${n(g.c1[0])} ${n(g.c1[1])} ${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "Z") { out += "Z"; cur = start; }
    }
    return out;
  }
  /** Ламані, по одній на підконтур, з кроком `step` одиниць. */
  sample(step = 0.04) {
    const lines = []; let cur = null, start = null, pl = null;
    const push = (p) => pl.push(p);
    for (const g of this.s) {
      if (g.t === "M") { pl = [g.p]; lines.push(pl); cur = start = g.p; continue; }
      if (g.t === "L" || g.t === "Z") {
        const to = g.t === "Z" ? start : g.p, k = Math.max(1, Math.ceil(len(sub(to, cur)) / step));
        for (let i = 1; i <= k; i += 1) push(add(cur, sub(to, cur), i / k));
        cur = to; continue;
      }
      if (g.t === "A") {
        const a0 = ang(g.c, cur); let d = g.a1 - a0;
        if (g.cw) { while (d <= 1e-9) d += 2 * Math.PI; } else { while (d >= -1e-9) d -= 2 * Math.PI; }
        const k = Math.max(2, Math.ceil(Math.abs(d) * g.r / step));
        for (let i = 1; i <= k; i += 1) push(onCircle(g.c, g.r, a0 + d * i / k));
        cur = g.p; continue;
      }
      const c1 = g.c1, c2 = g.c2 ?? null, p0 = cur, p3 = g.p, k = 60;
      for (let i = 1; i <= k; i += 1) {
        const t = i / k, u = 1 - t;
        push(c2 ? [u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p3[0], u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p3[1]]
          : [u * u * p0[0] + 2 * u * t * c1[0] + t * t * p3[0], u * u * p0[1] + 2 * u * t * c1[1] + t * t * p3[1]]);
      }
      cur = p3;
    }
    return lines;
  }
  /** Перетворити кожну точку (поворот, дзеркало); дуги лишають радіус, кути йдуть за перетвореними точками. */
  map(f) {
    const q = new Path();
    for (const g of this.s) {
      if (g.t === "Z") { q.s.push({ t: "Z" }); continue; }
      const h = { ...g, p: g.p && f(g.p) };
      if (g.c1) h.c1 = f(g.c1);
      if (g.c2) h.c2 = f(g.c2);
      if (g.t === "A") { h.c = f(g.c); h.a1 = ang(h.c, h.p); h.cw = f.mirror ? !g.cw : g.cw; }
      q.s.push(h);
    }
    return q;
  }
}
const rot = (deg, c = [8, 8]) => { const a = deg * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  return (p) => [c[0] + (p[0] - c[0]) * co - (p[1] - c[1]) * si, c[1] + (p[0] - c[0]) * si + (p[1] - c[1]) * co]; };
const mirrorX = (() => { const f = (p) => [16 - p[0], p[1]]; f.mirror = true; return f; })();

/** Багатокутник чи ламана з круглими кутами (радіус на вершину; не більше половини коротшої сторони). */
function poly(pts, radii = [], closed = true) {
  const N = pts.length, path = new Path();
  const corner = (i) => {
    const p1 = pts[i], r = typeof radii === "number" ? radii : (radii[i] ?? 0);
    if (!r || (!closed && (i === 0 || i === N - 1))) return { a: p1, b: p1 };
    const p0 = pts[(i - 1 + N) % N], p2 = pts[(i + 1) % N];
    const v1 = unit(sub(p0, p1)), v2 = unit(sub(p2, p1));
    const th = Math.acos(Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1])));
    let t = r / Math.tan(th / 2), rr = r;
    const tMax = Math.min(len(sub(p0, p1)), len(sub(p2, p1))) / 2;
    if (t > tMax) { t = tMax; rr = t * Math.tan(th / 2); }
    const bis = unit(add(v1, v2)), c = add(p1, bis, rr / Math.sin(th / 2));
    const d1 = sub(p1, p0), d2 = sub(p2, p1);
    return { a: add(p1, v1, t), b: add(p1, v2, t), c, r: rr, cw: d1[0] * d2[1] - d1[1] * d2[0] > 0 };
  };
  pts.map((_, i) => corner(i)).forEach((k, i) => {
    if (i === 0) path.M(k.a); else path.L(k.a);
    if (k.r) path.A(k.c, k.r, ang(k.c, k.b), k.cw);
  });
  return closed ? path.Z() : path;
}
/** Заокруглений прямокутник за ЗОВНІШНІМИ кромками (лінія — всередині), радіус — на осі лінії. */
const box = (x0, y0, x1, y1, r = R) => poly([P(x0 + e, y0 + e), P(x1 - e, y0 + e), P(x1 - e, y1 - e), P(x0 + e, y1 - e)], r);
/** Суцільний заокруглений прямокутник за точними кромками (заливка без обведення). */
const fillBox = (x0, y0, x1, y1, r) => poly([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], r);
/** Коло за центром і ЗОВНІШНІМ радіусом. */
const ring = (cx, cy, ro) => { const r = ro - e; return new Path().M([cx + r, cy]).A([cx, cy], r, Math.PI, true).A([cx, cy], r, 0, true).Z(); };
/** Коло за центром і радіусом осі. */
const circ = (cx, cy, r) => new Path().M([cx + r, cy]).A([cx, cy], r, Math.PI, true).A([cx, cy], r, 0, true).Z();
const line = (...pts) => { const p = new Path().M(pts[0]); pts.slice(1).forEach((q) => p.L(q)); return p; };
/** Відкрита голівка стрілки у `tip` за напрямком `dir` (одиничний), плечі `a` під ±45°. */
const head = (tip, dir, a = 3) => { const back = [-dir[0], -dir[1]], l = rot(45, [0, 0])(back), r = rot(-45, [0, 0])(back);
  return line(add(tip, l, a), tip, add(tip, r, a)); };

/* ───── Вирізання: відкинути точки основи, ближчі за `d` до перешкоди (функція відстані) ───── */
const segDist = (p, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2)));
  return len(sub(p, add(a, ab, t))); };
function cut(paths, dist, d) {
  const out = [];
  for (const pth of paths) for (const pl of pth.sample()) {
    let run = [];
    const flush = () => { if (run.length > 2) { let L = 0; for (let i = 1; i < run.length; i += 1) L += len(sub(run[i], run[i - 1])); if (L > 0.3) out.push(simplify(run)); } run = []; };
    for (const p of pl) { if (dist(p) >= d) run.push(p); else flush(); }
    flush();
  }
  return out;
}
/** Рамер — Дуглас — Пекер, далі — відкрита ламана. */
function simplify(pts, eps = 0.012) {
  const keep = (a, b) => { let m = -1, mi = -1; for (let i = a + 1; i < b; i += 1) { const dd = segDist(pts[i], pts[a], pts[b]); if (dd > m) { m = dd; mi = i; } }
    return m > eps ? [...keep(a, mi).slice(0, -1), ...keep(mi, b)] : [a, b]; };
  const idx = keep(0, pts.length - 1);
  return line(...idx.map((i) => pts[i]));
}

/* ───── Іконка = { body: [Path] (замкнені, заливні), parts: [Path] (відкриті лінії), solid: [Path] (заливка без обведення), holes } ───── */
const I = {};
const def = (name, f) => { I[name] = f; };

/* спільні частини */
const PAGE = { x0: 3 + e, x1: 13 - e, y0: 2 + e, y1: 14 - e, f: 3.5 };
const pageBody = () => poly([P(PAGE.x0, PAGE.y1), P(PAGE.x0, PAGE.y0), P(PAGE.x1 - PAGE.f, PAGE.y0), P(PAGE.x1, PAGE.y0 + PAGE.f), P(PAGE.x1, PAGE.y1)], [R, R, RS, RS, R]);
const pageFold = () => poly([P(PAGE.x1 - PAGE.f, PAGE.y0), P(PAGE.x1 - PAGE.f, PAGE.y0 + PAGE.f), P(PAGE.x1, PAGE.y0 + PAGE.f)], [0, RS, 0], false);
const folderPts = () => [P(2 + e, 13 - e), P(2 + e, 3 + e), P(6.25, 3 + e), P(7.75, 5 + e), P(14 - e, 5 + e), P(14 - e, 13 - e)];
const folderRadii = [R, R, RS, RS, R, R];
const bubble = () => poly([P(2 + e, 2 + e), P(14 - e, 2 + e), P(14 - e, 14 - e), P(2 + e, 14 - e)], [5, 5, 5, RS]);
const eyeBody = () => new Path().M(P(1 + e, 8)).Q(P(8, 1.25), P(15 - e, 8)).Q(P(8, 14.75), P(1 + e, 8)).Z();

/* ── Робочий простір ── */
def("task", () => ({ body: [box(2, 5, 14, 14)], parts: [poly([P(6 + e, 5 + e), P(6 + e, 3 + e), P(10 - e, 3 + e), P(10 - e, 5 + e)], [0, RS, RS, 0], false), line(P(2 + e, 9 + e), P(14 - e, 9 + e))] }));
def("iteration", () => ({ body: [box(2, 7, 14, 14)], parts: [line(P(4, 4.5 + e), P(12, 4.5 + e)), line(P(6, 2 + e), P(10, 2 + e))] }));
def("page", () => ({ body: [pageBody()], parts: [pageFold()] }));
def("doc", () => ({ body: [pageBody()], parts: [pageFold(), line(P(PAGE.x0 + 2.25, 8 + e), P(PAGE.x1 - 2.25, 8 + e)), line(P(PAGE.x0 + 2.25, 10.5 + e), P(PAGE.x1 - 3.5, 10.5 + e))] }));
def("folder", () => ({ body: [poly(folderPts(), folderRadii)] }));
def("folder-plus", () => {
  const c = 11 + e, h = 2.5, pl = [line(P(c, c - h), P(c, c + h)), line(P(c - h, c), P(c + h, c))];
  const dist = (p) => Math.min(segDist(p, P(c, c - h), P(c, c + h)), segDist(p, P(c - h, c), P(c + h, c)));
  return { parts: [...cut([poly(folderPts(), folderRadii)], dist, GAP + SW), ...pl] };
});
def("layout", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(2 + e, 6 + e), P(14 - e, 6 + e))] }));
def("overview", () => ({ body: [box(2, 2, 7, 7, 1), box(9, 2, 14, 7, 1), box(2, 9, 7, 14, 1), box(9, 9, 14, 14, 1)] }));
def("grid", () => ({ // 2 × 2 (таблиця 3 × 3 на 1× злипалась у пляму): роль «dashboard» у зʼєднаннях
  body: [box(2, 2, 14, 14)], parts: [line(P(8, 2 + e), P(8, 14 - e)), line(P(2 + e, 8), P(14 - e, 8))] }));
def("flow", () => {
  const L = P(4.25, 8), A = P(11.75, 4), B = P(11.75, 12), r = 2.25 - e;
  const edge = (from, to) => { const u = unit(sub(to, from)); return line(add(from, u, r), add(to, u, -r)); };
  return { body: [circ(...L, r), circ(...A, r), circ(...B, r)], parts: [edge(L, A), edge(L, B)] };
});
def("panel", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(6 + e, 3 + e), P(6 + e, 13 - e))] }));
/* Композер агента: «у панель» — та сама рамка з правою колонкою; «в острівець» — рамка з короткою смугою внизу (острівець під вмістом). */
def("dock-panel", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(10 - e, 3 + e), P(10 - e, 13 - e))] }));
/* Спосіб агента в панелі (A7): «Тут» — агент усередині вікна канваса (крапка в рамці); «Зовні» — агент у власному вікні, поза канвасом (рамка розімкнена, вихід стрілкою). */
def("way-inside", () => ({ body: [box(2, 3, 14, 13)], solid: [circ(8, 8, 1.75)] }));
def("way-outside", () => ({ parts: [poly([P(6.5, 4 + e), P(2 + e, 4 + e), P(2 + e, 14 - e), P(12 - e, 14 - e), P(12 - e, 9.5)], [0, R, R, R, 0], false), line(P(7.25, 8.75), P(14 - e, 2 + e)), line(P(9, 2 + e), P(14 - e, 2 + e), P(14 - e, 7))], solid: [circ(5.5, 10.5, 1.25)] }));
def("dock-island", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(5 + e, 10 - e), P(11 - e, 10 - e))] }));
/* B3a: вибір елемента на сторінці — рамка елемента, з-під якої виходить вказівник (вирізання навколо нього — GAP). Тіло — рамка; вказівник — закрите тіло, що заливається разом із нею. */
const inPoly = (p, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
const polyDist = (pts) => (p) => (inPoly(p, pts) ? 0 : Math.min(...pts.map((a, i) => segDist(p, a, pts[(i + 1) % pts.length]))));
def("pick", () => {
  const ptr = [P(7.5, 7.5), P(14, 9.9), P(11.1, 11.1), P(9.9, 14)];
  return { body: [poly(ptr, [0.75, 0.75, RS, 0.75])], parts: cut([box(2, 2, 12, 12, R)], polyDist(ptr), GAP + e) };
});
def("layers", () => ({ body: [poly([P(8, 3), P(14 - e, 6), P(8, 9), P(2 + e, 6)], RS)], parts: [poly([P(2 + e, 9.25), P(8, 12.25), P(14 - e, 9.25)], [0, RS, 0], false)] }));

/* ── Ширина перегляду ── */
def("desktop", () => ({ body: [box(2, 2, 14, 11)], parts: [line(P(C0, 11 - e), P(C0, 14 - e)), line(P(5.125, 14 - e), P(10.125, 14 - e))] }));
def("tablet", () => ({ body: [box(3, 2, 13, 14)], parts: [line(P(7.25, 10 + e), P(8.75, 10 + e))] }));
def("mobile", () => ({ body: [box(4, 2, 12, 14, 2.5)], parts: [line(P(7.5, 10 + e), P(8.5, 10 + e))] }));

/* ── Коментарі й агент ── */
def("comment", () => ({ body: [bubble()] }));
def("ask", () => ({ body: [bubble()], solid: [circ(8, 8, 1.75)] }));
def("agent", () => ({ body: [box(2, 2, 14, 14, 4.5)], solid: [circ(8, 8, 1.6)] }));
def("bot", () => ({ body: [box(2, 5, 14, 14)], parts: [line(P(8, 5 + e), P(8, 2 + e))], solid: [circ(5.75, 9.5, 1), circ(10.25, 9.5, 1)] }));
def("team", () => ({
  body: [ring(6, 5, 2.5)],
  parts: [new Path().M(P(2 + e, 14 - e)).L(P(2 + e, 12.25)).A(P(5.25, 12.25), 2.625, -Math.PI / 2, true).L(P(6.75, 9.625)).A(P(6.75, 12.25), 2.625, 0, true).L(P(9.375, 14 - e)),
    new Path().M(P(10.25, 2.95)).A(P(11, 5), 2.18, Math.PI * 0.62, true),
    new Path().M(P(11.75, 9.625)).A(P(11.75, 12.25), 1.625, 0, true).L(P(13.375, 14 - e))],
}));
def("element", () => ({ body: [box(2, 2, 14, 14, 2.5)] }));
def("text", () => ({ parts: [line(P(3.25, 3 + e), P(12, 3 + e)), line(P(C0, 3 + e), P(C0, 13 - e)), line(P(5.625, 13 - e), P(9.625, 13 - e))] }));
def("area", () => {
  const a = 3.5, lo = 2 + e, hi = 14 - e;
  return { parts: [line(P(lo, lo + a), P(lo, lo), P(lo + a, lo)), line(P(hi - a, lo), P(hi, lo), P(hi, lo + a)), line(P(hi, hi - a), P(hi, hi), P(hi - a, hi)), line(P(lo + a, hi), P(lo, hi), P(lo, hi - a))] };
});
def("freeze", () => {
  const parts = [], c = P(8, 8), r = 6 - e;
  for (const deg of [-90, -30, 30]) {
    const u = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
    for (const s of [1, -1]) parts.push(line(add(c, u, s * 1.75), add(c, u, s * r))); // шість променів, центр відкритий
    for (const s of [1, -1]) { const tip = add(c, u, s * (r - 1.1)); const back = [-u[0] * s, -u[1] * s];
      parts.push(line(add(tip, rot(-55, [0, 0])(back), 1.3), tip, add(tip, rot(55, [0, 0])(back), 1.3))); }
  }
  return { parts };
});
def("hand", () => {
  // три пальці й великий: проміжки 1.75 тримаються на 12 px (чотири пальці лишали 1.0 і злипались на 1×)
  const xs = [6 + e, 9 + e, 12 + e], tops = [3.25, 2 + e, 3.75];
  const fingers = xs.map((x, i) => line(P(x, tops[i]), P(x, 8.5)));
  const palm = new Path().M(P(12 + e, 8.5)).L(P(12 + e, 10.5)).A(P(9.75, 10.5), 2.875, Math.PI / 2, true).L(P(8.25, 14 - e))
    .A(P(8.25, 10.875), 2.5, Math.PI * 0.75, true).L(P(2 + e + 0.25, 9));
  return { parts: [...fingers, palm] };
});
def("inspect", () => ({ body: [circ(8, 8, 2.5)], parts: [line(P(8, 1 + e), P(8, 3)), line(P(8, 13), P(8, 15 - e)), line(P(1 + e, 8), P(3, 8)), line(P(13, 8), P(15 - e, 8))] }));
def("eye", () => ({ body: [eyeBody()], parts: [circ(8, 8, 1.875)] }));
def("eye-off", () => {
  const a = P(2.5, 2.5), b = P(13.5, 13.5);
  return { parts: [...cut([eyeBody(), circ(8, 8, 1.875)], (p) => segDist(p, a, b), GAP + SW), line(a, b)] };
});
def("sort", () => ({ parts: [line(P(4 + e, 2 + e), P(4 + e, 14 - e)), head(P(4 + e, 14 - e), [0, 1], 2.75), line(P(11 + e, 14 - e), P(11 + e, 2 + e)), head(P(11 + e, 2 + e), [0, -1], 2.75)] }));
def("clock", () => ({ body: [ring(8, 8, 6.5)], parts: [line(P(8, 4.5), P(8, 8), P(10.5, 9.5))] }));

/* ── Дії ── */
def("plus", () => ({ parts: [line(P(C0, C0 - 4.5), P(C0, C0 + 4.5)), line(P(C0 - 4.5, C0), P(C0 + 4.5, C0))] }));
def("x", () => ({ parts: [line(P(4.25, 4.25), P(11.75, 11.75)), line(P(11.75, 4.25), P(4.25, 11.75))] }));
def("check", () => ({ parts: [line(P(2.75, 8.5), P(6.25, 12), P(13.25, 4.5))] }));
def("pencil", () => {
  const f = rot(-45, [0, 0]), at = (x, y) => add(P(3.6, 12.4), f([x, y])); // вісь від вістря (0,0) вгору-вправо
  const w = 1.75;
  return { body: [poly([at(0, 0), at(3, -w), at(12.2, -w), at(12.2, w), at(3, w)], [0.25, RS, RS, RS, RS])], parts: [line(at(9.4, -w), at(9.4, w))] };
});
def("copy", () => ({ body: [box(5, 5, 14, 14)], parts: [poly([P(11 - e, 5 + e), P(11 - e, 2 + e), P(2 + e, 2 + e), P(2 + e, 11 - e), P(5 + e, 11 - e)], [0, R, R, R, 0], false)] }));
def("trash", () => ({
  body: [poly([P(4, 4 + e), P(4.75, 14 - e), P(11.25, 14 - e), P(12, 4 + e)], [0, RS, RS, 0])],
  parts: [line(P(2 + e, 4 + e), P(14 - e, 4 + e)), poly([P(6, 4 + e), P(6, 2 + e), P(10, 2 + e), P(10, 4 + e)], [0, RS, RS, 0], false)],
}));
const circArrow = () => { // дуга майже по колу за годинниковою, голівка в кінці
  const c = P(8, 8), r = 6 - e, endA = -Math.PI * 0.52;
  const arc = new Path().M(onCircle(c, r, -Math.PI * 0.28)).A(c, r, endA + 2 * Math.PI, true);
  return { parts: [arc, head(onCircle(c, r, endA), unit([-Math.sin(endA), Math.cos(endA)]), 2.75)] };
};
def("refresh", () => circArrow());
def("revert", () => ({ parts: circArrow().parts.map((p) => p.map(mirrorX)) }));
def("undo", () => ({ parts: [new Path().M(P(3.25, 5 + e)).L(P(10, 5 + e)).A(P(10, 9.25), 3.625, Math.PI / 2, true).L(P(7, 12 + e + 0.25)), head(P(3.25, 5 + e), [-1, 0], 2.75)] }));
def("redo", () => ({ parts: I.undo().parts.map((p) => p.map(mirrorX)) }));
def("download", () => ({ parts: [line(P(C0, 2 + e), P(C0, 10)), head(P(C0, 10), [0, 1], 3.25), poly([P(2 + e, 10.5), P(2 + e, 14 - e), P(14 - e, 14 - e), P(14 - e, 10.5)], [0, R, R, 0], false)] }));
def("external", () => ({ parts: [poly([P(6.5, 4 + e), P(2 + e, 4 + e), P(2 + e, 14 - e), P(12 - e, 14 - e), P(12 - e, 9.5)], [0, R, R, R, 0], false), line(P(7.25, 8.75), P(14 - e, 2 + e)), line(P(9, 2 + e), P(14 - e, 2 + e), P(14 - e, 7))] }));
def("link", () => ({ parts: [
  new Path().M(P(6.75, 4.75)).L(P(5, 4.75)).A(P(5, 8), 3.25, Math.PI / 2, false).L(P(6.75, 11.25)),
  new Path().M(P(9.25, 4.75)).L(P(11, 4.75)).A(P(11, 8), 3.25, Math.PI / 2, true).L(P(9.25, 11.25)),
  line(P(5.75, 8), P(10.25, 8))] }));
def("search", () => { const R0 = 5 - e, c = 7, q = Math.SQRT1_2, end = 14 - e * q; return { body: [circ(c, c, R0)], parts: [line(P(c + R0 * q, c + R0 * q), P(end, end))] }; });
def("camera", () => ({
  body: [poly([P(2 + e, 13 + e), P(2 + e, 4.375), P(5, 4.375), P(6, 2.625), P(10, 2.625), P(11, 4.375), P(14 - e, 4.375), P(14 - e, 13 + e)], [R, R, RS, RS, RS, RS, R, R])],
  parts: [circ(8, 8.875, 2.5 - e)],
}));
def("stop", () => ({ solid: [fillBox(5, 5, 11, 11, 1.5)] }));
def("bolt", () => ({ body: [poly([P(9.125, 1.875), P(3.625, 9.125), P(7.375, 9.125), P(6.875, 14.125), P(12.375, 6.875), P(8.625, 6.875)])] }));
def("lock", () => ({ body: [box(3, 7, 13, 14)], parts: [new Path().M(P(5.375, 7 + e)).L(P(5.375, 5.25)).A(P(8, 5.25), 2.625, 0, true).L(P(10.625, 7 + e))] }));
def("clean", () => {
  const lo = 2 + e, hi = 14 - e, a = 3.75;
  return { parts: [poly([P(lo, lo + a), P(lo, lo), P(lo + a, lo)], [0, R, 0], false), poly([P(hi - a, lo), P(hi, lo), P(hi, lo + a)], [0, R, 0], false),
    poly([P(hi, hi - a), P(hi, hi), P(hi - a, hi)], [0, R, 0], false), poly([P(lo + a, hi), P(lo, hi), P(lo, hi - a)], [0, R, 0], false)] };
});
def("sliders", () => {
  const k = 1.5, y1 = 4.5, y2 = 11.5;
  return { body: [circ(10, y1, k), circ(6, y2, k)], parts: [line(P(2 + e, y1), P(10 - k, y1)), line(P(10 + k, y1), P(14 - e, y1)), line(P(2 + e, y2), P(6 - k, y2)), line(P(6 + k, y2), P(14 - e, y2))] };
});
def("gear", () => { // шість зубців: вісім на 1× зливались
  const Ro = 6.5 - e, Ri = Ro - 1.75, N = 6, wo = 0.85, wi = 1.25, pts = [];
  for (let i = 0; i < N; i += 1) {
    const a = (i / N) * 2 * Math.PI - Math.PI / 2, ao = wo / Ro, ai = wi / Ri;
    for (const [rad, an] of [[Ri, a - ai], [Ro, a - ao], [Ro, a + ao], [Ri, a + ai]]) pts.push([8 + rad * Math.cos(an), 8 + rad * Math.sin(an)]);
  }
  return { body: [poly(pts, RS)], holes: [circ(8, 8, 2)] };
});
def("flow-edit", () => ({ body: [box(2, 2, 8, 6, 1), box(8, 10, 14, 14, 1)], parts: [poly([P(5, 6 - e), P(5, 12), P(8 + e, 12)], [0, R, 0], false)] }));

/* ── Сигнали й налаштування ── */
def("warn", () => ({ body: [poly([P(8, 2.25), P(14.25, 13 + e), P(1.75, 13 + e)], 1.25)], parts: [line(P(8, 6.5), P(8, 9.25))], solid: [circ(8, 11.4, 0.8)] }));
def("help", () => ({ body: [ring(8, 8, 6.5)], parts: [new Path().M(P(6.1, 6.4)).C(P(6.1, 4.1), P(9.9, 4.1), P(9.9, 6.4)).C(P(9.9, 7.7), P(8, 7.75), P(8, 9.1))], solid: [circ(8, 11.1, 0.8)] }));
def("bug", () => ({
  body: [box(4, 5, 12, 14, 4 - e)],
  parts: [new Path().M(P(5.75, 5 + e)).A(P(8, 5 + e), 2.25, 0, true), line(P(8, 8.25), P(8, 14 - e)),
    line(P(4 + e, 9), P(2 + e, 9)), line(P(12 - e, 9), P(14 - e, 9)), line(P(4.35, 12), P(2 + e, 13.25)), line(P(11.65, 12), P(14 - e, 13.25))],
}));
def("code", () => ({ parts: [line(P(5.25, 4.5), P(2 + e, 8), P(5.25, 11.5)), line(P(10.75, 4.5), P(14 - e, 8), P(10.75, 11.5)), line(P(9.25, 3.25), P(6.75, 12.75))] }));
def("palette", () => ({
  body: [new Path().M(P(8, 1.875)).C(P(4.6, 1.875), P(1.875, 4.6), P(1.875, 8)).C(P(1.875, 11.4), P(4.6, 14.125), P(8, 14.125))
    .C(P(8.9, 14.125), P(9.5, 13.5), P(9.5, 12.7)).C(P(9.5, 11.9), P(8.9, 11.6), P(8.9, 10.9)).C(P(8.9, 10.1), P(9.6, 9.5), P(10.4, 9.5))
    .L(P(11.6, 9.5)).C(P(13, 9.5), P(14.125, 8.4), P(14.125, 7)).C(P(14.125, 4.1), P(11.4, 1.875), P(8, 1.875)).Z()],
  solid: [circ(5, 8.25, 0.9), circ(6.25, 5.25, 0.9), circ(9.5, 4.75, 0.9)],
}));
def("keyboard", () => ({ body: [box(2, 4, 14, 12)], solid: [4.75, 6.92, 9.08, 11.25].map((x) => circ(x, 6.75, 0.7)), parts: [line(P(5.5, 9.4), P(10.5, 9.4))] }));
def("language", () => ({ body: [ring(8, 8, 6.5)], parts: [ // глобус, не літера: літера не перекладається
  new Path().M(P(8, 2.125)).C(P(4.6, 4.6), P(4.6, 11.4), P(8, 13.875)), new Path().M(P(8, 2.125)).C(P(11.4, 4.6), P(11.4, 11.4), P(8, 13.875)),
  line(P(2.125, 8), P(13.875, 8))] }));
def("puzzle", () => ({ body: [new Path().M(P(2 + e, 11.375)).L(P(2 + e, 6.625)).A(P(4.625, 6.625), 2, -Math.PI / 2, true).L(P(5.5, 4 + e))
  .A(P(7, 4 + e), 1.5, 0, true).L(P(9.375, 4 + e)).A(P(9.375, 6.625), 2, 0, true).L(P(12 - e, 7.5)).A(P(12 - e, 9), 1.5, Math.PI / 2, true)
  .L(P(12 - e, 11.375)).A(P(9.375, 11.375), 2, Math.PI / 2, true).L(P(4.625, 14 - e)).A(P(4.625, 11.375), 2, Math.PI, true).Z()] }));
def("cloud", () => ({ body: [new Path().M(P(4.75, 12.375)).C(P(3.1, 12.375), P(1.875, 11.1), P(1.875, 9.6)).C(P(1.875, 8.1), P(3, 6.95), P(4.45, 6.85))
  .C(P(5, 4.8), P(6.7, 3.5), P(8.7, 3.5)).C(P(11.1, 3.5), P(13, 5.3), P(13.15, 7.6)).C(P(13.95, 8.1), P(14.125, 8.9), P(14.125, 9.75))
  .C(P(14.125, 11.2), P(13, 12.375), P(11.5, 12.375)).Z()] }));
def("dot", () => ({ solid: [circ(8, 8, 3)] }));

/* ── Стрілки ── */
const chevron = (deg) => ({ parts: [line(P(6.25, 4), P(10.25, 8), P(6.25, 12)).map(rot(deg))] });
def("chevron-right", () => chevron(0)); def("chevron-down", () => chevron(90)); def("chevron-left", () => chevron(180));
const arrow = (deg) => ({ parts: [line(P(2 + e, C0), P(14 - e, C0)).map(rot(deg, [C0, C0])), head(P(14 - e, C0), [1, 0], 4.25).map(rot(deg, [C0, C0]))] });
def("arrow-right", () => arrow(0)); def("arrow-down", () => arrow(90)); def("arrow-up", () => arrow(-90));
def("arrow-diagonal", () => ({ parts: [line(P(3.5, 12.5), P(12.5, 3.5)), line(P(6.25, 3.5), P(12.5, 3.5), P(12.5, 9.75))] }));
def("dots", () => ({ solid: [circ(3.5, 8, 1.25), circ(8, 8, 1.25), circ(12.5, 8, 1.25)] }));

/* ── Типи вузлів флоу й анатомія ── */
def("select", () => ({ body: [poly([P(3.5, 2.25), P(12.5, 8.6), P(8.6, 9.4), P(10.9, 13.25), P(9.25, 14.15), P(7, 10.25), P(4, 12.9)], [0.6, 0.75, RS, RS, RS, RS, 0.75])] }));
def("screen", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(2 + e, 6 + e), P(14 - e, 6 + e)), line(P(5, 9.5), P(9, 9.5))] }));
def("decision", () => ({ body: [poly([P(8, 1.75), P(14.25, 8), P(8, 14.25), P(1.75, 8)], 1.25)] }));
def("transition", () => ({ parts: [poly([P(2 + e, 12 + e), P(6 + e, 12 + e), P(6 + e, 4 + e), P(13 - e, 4 + e)], [0, RS, RS, 0], false), head(P(13 - e, 4 + e), [1, 0], 2.75)] }));
def("state", () => {
  const dc = P(12, 4), dr = 2; // модифікатор-крапка вгорі праворуч
  return { parts: cut([box(2, 3, 14, 13)], (p) => len(sub(p, dc)) - dr, GAP + e), solid: [circ(...dc, dr)] };
});
def("start", () => ({ solid: [circ(8, 8, 4.25)] }));
def("end", () => ({ body: [ring(8, 8, 6.25)], solid: [circ(8, 8, 2.5)] }));
def("subflow", () => ({ body: [box(1, 4, 15, 12)], parts: [line(P(4.5, 4 + e), P(4.5, 12 - e)), line(P(11.5, 4 + e), P(11.5, 12 - e))] }));
def("loose", () => {
  const o = box(1, 4, 15, 12), cx = 15 - e, cy = 4 + e; // рамка розірвана у верхньому правому куті
  return { parts: cut([o], (p) => Math.max(Math.abs(p[0] - cx), Math.abs(p[1] - cy)), 2.75) };
});
def("data", () => {
  const rx = 6 - e, ry = 2, cx = 8, top = 3.75, bot = 12.25;
  const ell = new Path().M(P(cx + rx, top)).C(P(cx + rx, top - ry * 1.33), P(cx - rx, top - ry * 1.33), P(cx - rx, top)).C(P(cx - rx, top + ry * 1.33), P(cx + rx, top + ry * 1.33), P(cx + rx, top)).Z();
  const side = new Path().M(P(cx - rx, top)).L(P(cx - rx, bot)).C(P(cx - rx, bot + ry * 1.33), P(cx + rx, bot + ry * 1.33), P(cx + rx, bot)).L(P(cx + rx, top));
  const mid = new Path().M(P(cx - rx, 8)).C(P(cx - rx, 8 + ry * 1.33), P(cx + rx, 8 + ry * 1.33), P(cx + rx, 8));
  return { body: [ell], parts: [side, mid] };
});
def("input", () => ({ body: [box(1, 4.5, 15, 11.5)], parts: [line(P(4.5, 6.75), P(4.5, 9.25))] }));
def("exit", () => ({ parts: [poly([P(6.5, 2 + e), P(2 + e, 2 + e), P(2 + e, 14 - e), P(6.5, 14 - e)], [0, R, R, 0], false), line(P(6.5, C0), P(14 - e, C0)), head(P(14 - e, C0), [1, 0], 2.75)] }));

/* ── Інспектор ── */
const padding = (deg) => ({ body: [box(2, 3, 14, 13).map(rot(deg))], parts: [line(P(5.25, 6), P(5.25, 10)).map(rot(deg)), line(P(10.75, 6), P(10.75, 10)).map(rot(deg))] });
def("padding-x", () => padding(0)); def("padding-y", () => padding(90));
const margin = (deg) => ({ body: [box(5, 4, 11, 12, 1).map(rot(deg))], parts: [line(P(2 + e, 2 + e), P(2 + e, 14 - e)).map(rot(deg)), line(P(14 - e, 2 + e), P(14 - e, 14 - e)).map(rot(deg))] });
def("margin-x", () => margin(0)); def("margin-y", () => margin(90));
def("radius", () => ({ parts: [new Path().M(P(3 + e, 14 - e)).L(P(3 + e, 9)).A(P(9, 9), 9 - 3 - e, -Math.PI / 2, true).L(P(14 - e, 3 + e))] }));
def("stroke-width", () => ({ parts: [line(P(2 + e, 4.5), P(14 - e, 4.5))], solid: [fillBox(2, 8.75, 14, 12.25, 1.75)] }));
def("line-height", () => ({ parts: [line(P(2 + e, 2 + e), P(14 - e, 2 + e)), line(P(2 + e, 14 - e), P(14 - e, 14 - e)), line(P(C0, 5.25), P(C0, 10.75)), head(P(C0, 5.25), [0, -1], 2), head(P(C0, 10.75), [0, 1], 2)] }));
def("letter-spacing", () => ({ parts: [line(P(2 + e, 2 + e), P(2 + e, 14 - e)), line(P(14 - e, 2 + e), P(14 - e, 14 - e)), line(P(5.25, C0), P(10.75, C0)), head(P(5.25, C0), [-1, 0], 2), head(P(10.75, C0), [1, 0], 2)] }));
def("ruler", () => ({ body: [box(1, 4, 15, 12)], parts: [line(P(4.5, 4 + e), P(4.5, 6.75)), line(P(8, 4 + e), P(8, 8.25)), line(P(11.5, 4 + e), P(11.5, 6.75))] }));
def("sides", () => { const lo = 2 + e, hi = 14 - e, s = 4.5, t = 11.5; return { parts: [line(P(s, lo), P(t, lo)), line(P(hi, s), P(hi, t)), line(P(t, hi), P(s, hi)), line(P(lo, t), P(lo, s))] }; });

/* ───── Вихід ───── */
/** Вміст однієї іконки: тіло (без `fill` — його фарбує CSS-заливка вибраного стану), лінії (`fill="none"`), суцільне (без обведення). */
const toInner = (g) => {
  const body = (g.body ?? []).map((p, i) => `<path d="${p.d()}${i === 0 && g.holes ? g.holes.map((h) => h.d()).join("") : ""}"${g.holes && i === 0 ? ' fill-rule="evenodd"' : ""}/>`).join("");
  const parts = (g.parts ?? []).map((p) => `<path d="${p.d()}" fill="none"/>`).join("");
  const solid = (g.solid ?? []).map((p) => `<path d="${p.d()}" fill="currentColor" stroke="none"/>`).join("");
  return body + parts + solid;
};
/** Обʼєкт набору → вміст його SVG (сітка 16, лінія SW). */
export const SET = Object.fromEntries(Object.keys(I).map((name) => [name, toInner(I[name]())]));
/** Кореневі атрибути кожної іконки набору (без `fill`: «без заливки» дає зовнішній `<svg>`). */
export const ROOT = `viewBox="0 0 16 16" stroke="currentColor" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round"`;

/**
 * Імена ядра → обʼєкт набору. Імʼя — API: його кличе код (`ico('…')`, `KIND_ICON`, `ROLE_ICONS`…) і маніфести модулів
 * (`docs/modules/authoring.md`: «назва з набору ядра, невідома відхиляється») — тому жодне з імен до 02.12.2026 не зникає,
 * навіть без виклику в коді: `globe` малює глобус мови, `pin` — бульбашку коментаря (наш пін), `ruler` — лінійку.
 * Порядок — порядок блоку `ICONS` у `app/icons.js`.
 */
export const APP_NAMES = {
  task: "task", iter: "iteration", page: "page", folder: "folder", folderplus: "folder-plus", state: "state", layout: "layout",
  overview: "overview", grid: "grid", flow: "flow", desktop: "desktop", tablet: "tablet", mobile: "mobile", inspect: "inspect",
  clean: "clean", ruler: "ruler", sliders: "sliders", pin: "comment", ask: "ask", comment: "comment", cloud: "cloud", up: "arrow-up",
  down: "arrow-down", download: "download", ext: "external", link: "link", plus: "plus", dots: "dots", chevdown: "chevron-down",
  chevright: "chevron-right", chevleft: "chevron-left", camera: "camera", refresh: "refresh", stop: "stop", bolt: "bolt", lock: "lock", warn: "warn",
  check: "check", x: "x", bug: "bug", gear: "gear", search: "search", help: "help", panel: "panel", pencil: "pencil", copy: "copy",
  trash: "trash", eye: "eye", dot: "dot", globe: "language", figma: null, element: "element", text: "text", layers: "layers",
  area: "area", freeze: "freeze", lang: "language", palette: "palette", keyboard: "keyboard", puzzle: "puzzle", code: "code",
  doc: "doc", agent: "agent", undo: "undo", redo: "redo", clock: "clock", flowedit: "flow-edit", revert: "revert", fxselect: "select",
  fxscreen: "screen", fxdecision: "decision", fxtransition: "transition", hand: "hand", kstart: "start", kend: "end", ksub: "subflow",
  kloose: "loose", andata: "data", aninput: "input", ango: "arrow-right", anexit: "exit",
  dockpanel: "dock-panel", dockisland: "dock-island", pick: "pick", wayin: "way-inside", wayout: "way-outside",
  padx: "padding-x", pady: "padding-y", marx: "margin-x", mary: "margin-y", radius: "radius", strokew: "stroke-width",
  lineh: "line-height", letters: "letter-spacing", sides: "sides",
};
/** Марки — не іконки набору: лишаються своїм малюнком дослівно (офіційне лого не перемальовуємо). */
export const APP_MARKS = {
  figma: `<symbol id="i-figma" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 3H9a3 3 0 0 0 0 6h3zM12 3h3a3 3 0 0 1 0 6h-3zM12 9H9a3 3 0 0 0 0 6h3z"/>
  <circle cx="15" cy="12" r="3"/><path d="M12 15H9a3 3 0 1 0 3 3z"/></symbol>`,
};
/** Імена коментатора → обʼєкт набору. Марка агента (`agent`) — не іконка: це логотип Deai (`comment-layer.js`, копія контуру — `logo-pin.js`). */
export const COMMENTER_NAMES = {
  search: "search", x: "x", eye: "eye", eyeOff: "eye-off", sort: "sort", clock: "clock", edit: "pencil", check: "check", trash: "trash",
  reopen: "revert", plus: "plus", comment: "comment", element: "element", text: "text", multi: "layers", area: "area",
  arrow: "arrow-diagonal", freeze: "freeze", bot: "bot", team: "team",
};

/** Блок `export const ICONS = { … };` для `app/icons.js`: одне імʼя — один рядок (на нього дивиться `core_icons` у deai_modules.py). */
export function appBlock() {
  const rows = Object.entries(APP_NAMES).map(([name, obj]) => (obj === null
    ? `  ${name}: \`${APP_MARKS[name]}\`,`
    : `  ${name}: \`<symbol id="i-${name}" ${ROOT}>${SET[obj]}</symbol>\`,`));
  return `export const ICONS = {\n${rows.join("\n")}\n};\n`;
}
/** `app/icons.js` з блоком `ICONS`, замінений на згенерований (решта файлу — рукописна). */
export function spliceApp(text) {
  const a = text.indexOf("export const ICONS = {\n"), b = text.indexOf("\n};\n", a);
  if (a < 0 || b < 0) throw new Error("icons: в app/icons.js немає блоку `export const ICONS = { … };`");
  return text.slice(0, a) + appBlock() + text.slice(b + 4);
}
/** Увесь `commenter/src/icons.js`. */
export function commenterModule() {
  const rows = Object.entries(COMMENTER_NAMES).map(([name, obj]) => `  ${name}: '${SET[obj]}',`);
  return "// Згенеровано `node bin/icons.mjs` з набору іконок Deai (ICONS.md, bin/icons-set.mjs) — руками не правити:\n"
    + "// tests/icons-set.test.mjs звіряє файл із генератором.\n"
    + `export const ICON_ATTRS = '${ROOT} fill="none"';\n`
    + `export const ICONS = {\n${rows.join("\n")}\n};\n`;
}
