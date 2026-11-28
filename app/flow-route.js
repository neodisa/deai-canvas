/* Маршрутизатор стрілок флоу: ЕКРАННІ координати (товщина й відступи однакові на будь-якому зумі), без DOM.
 * Ціна кандидата: довжина + 24 за точку + 1e5 за перетин кадру, якого немає в `skip`, + 1e4 за розворот на 180°
 * (рахується лише за СИРИМИ відрізками, до спрощення: після нього «вниз і одразу вгору» вже злито у відрізок крізь кадр)
 * + 1e6 за неортогональний відрізок. */

/** Чи перетинає відрізок p→q кадр b. Допуск 2px: дотик краєм — не перетин, інакше стрілка до сусіднього кадру «б'ється» об нього. */
export function segHits(p, q, b) {
  const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]);
  const y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
  return x1 > b.x0 + 2 && x0 < b.x1 - 2 && y1 > b.y0 + 2 && y0 < b.y1 - 2;
}

/** Прибирає дублі та колінеарні проміжні точки. */
export function simplify(P) {
  if (!P.length) return [];
  const out = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const q = P[i], p = out[out.length - 1];
    if (Math.abs(q[0] - p[0]) < 0.5 && Math.abs(q[1] - p[1]) < 0.5) continue;
    if (out.length > 1) {
      const o = out[out.length - 2];
      if ((o[0] === p[0] && p[0] === q[0]) || (o[1] === p[1] && p[1] === q[1])) { out[out.length - 1] = q; continue; }
    }
    out.push(q);
  }
  return out;
}

/** SVG-шлях ламаної із заокругленими кутами (квадратичні криві). */
export function roundPath(P, r = 9) {
  if (!P.length) return "";
  let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], p = P[i], b = P[i + 1];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    // радіус не більший за пів-відрізка, щоб сусідні заокруглення не наїжджали одне на одного
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const u = [(p[0] - a[0]) / l1, (p[1] - a[1]) / l1], v = [(b[0] - p[0]) / l2, (b[1] - p[1]) / l2];
    d += `L${(p[0] - u[0] * rr).toFixed(1)},${(p[1] - u[1] * rr).toFixed(1)}Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${(p[0] + v[0] * rr).toFixed(1)},${(p[1] + v[1] * rr).toFixed(1)}`;
  }
  const z = P[P.length - 1];
  return d + `L${z[0].toFixed(1)},${z[1].toFixed(1)}`;
}

/** Точка на частці f довжини ламаної (для міток на стрілці). */
export function along(P, f) {
  let total = 0;
  for (let i = 1; i < P.length; i++) total += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  let want = total * f;
  for (let i = 1; i < P.length; i++) {
    const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (want <= l) {
      const k = l ? want / l : 0;
      return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k];
    }
    want -= l;
  }
  return P[P.length - 1];
}

/** Контрольні точки кривої Безьє для `route: "curve"`; напрям береться з нормалей виходу/входу. */
export function curveCtl(a, n1, b, n2) {
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = Math.max(26, Math.min(220, dist * 0.42));
  return [[a[0] + n1[0] * d, a[1] + n1[1] * d], [b[0] + n2[0] * d, b[1] + n2[1] * d]];
}

/** Точка кубічної кривої Безьє при параметрі t. */
export function bez(p1, c1, c2, p2, t) {
  const u = 1 - t;
  return [
    u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0],
    u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1],
  ];
}

function core(a, na, b, nb, boxes, skip, lane) {
  const Rm = 16 + lane * 5;
  const s = [a[0] + na[0] * Rm, a[1] + na[1] * Rm], t = [b[0] + nb[0] * Rm, b[1] + nb[1] * Rm];
  const H = (n) => n[0] !== 0;
  const C = [];
  if (H(na) && H(nb)) {
    const mx = (a[0] + b[0]) / 2;
    if ((mx - a[0]) * na[0] >= 0 && (b[0] - mx) * nb[0] <= 0) C.push([a, [mx, a[1]], [mx, b[1]], b]);
  }
  if (!H(na) && !H(nb)) {
    const my = (a[1] + b[1]) / 2;
    if ((my - a[1]) * na[1] >= 0 && (b[1] - my) * nb[1] <= 0) C.push([a, [a[0], my], [b[0], my], b]);
  }
  if (H(na) && !H(nb) && (b[0] - a[0]) * na[0] > 0 && (a[1] - b[1]) * nb[1] > 0) C.push([a, [b[0], a[1]], b]);
  if (!H(na) && H(nb) && (b[1] - a[1]) * na[1] > 0 && (a[0] - b[0]) * nb[0] > 0) C.push([a, [a[0], b[1]], b]);
  // обхідні «дороги» над і під усіма кадрами, що лежать між кінцями по горизонталі
  const xl = Math.min(s[0], t[0]), xr = Math.max(s[0], t[0]);
  let top = Math.min(s[1], t[1]), bot = Math.max(s[1], t[1]);
  for (const B of boxes) if (B.x1 > xl && B.x0 < xr) { top = Math.min(top, B.y0); bot = Math.max(bot, B.y1); }
  const yA = top - 22 - lane * 8, yB = bot + 22 + lane * 8;
  C.push(
    [a, s, [s[0], yA], [t[0], yA], t, b], [a, s, [s[0], yB], [t[0], yB], t, b],
    [a, s, [s[0], t[1]], t, b], [a, s, [t[0], s[1]], t, b],
    [a, s, [(s[0] + t[0]) / 2, s[1]], [(s[0] + t[0]) / 2, t[1]], t, b],
    [a, s, [s[0], (s[1] + t[1]) / 2], [t[0], (s[1] + t[1]) / 2], t, b],
  );
  // вертикальні «коридори» біля країв кадрів — щоб не різати кадр навпіл; стеля 24, щоб не вибухала кількість кандидатів
  let nc = 0;
  for (const B of boxes) {
    for (const vx of [B.x1 + 22 + lane * 5, B.x0 - 22 - lane * 5]) {
      if (vx <= xl || vx >= xr || nc++ > 24) continue;
      C.push(
        [a, s, [vx, s[1]], [vx, yA], [t[0], yA], t, b],
        [a, s, [vx, s[1]], [vx, yB], [t[0], yB], t, b],
        [a, s, [vx, s[1]], [vx, t[1]], t, b],
      );
    }
  }
  let best = null, bc = Infinity;
  for (const raw of C) {
    const P = simplify(raw);
    let cost = 0;
    const dirs = [];
    for (let i = 1; i < raw.length; i++) {
      const dx = Math.sign(Math.round(raw[i][0] - raw[i - 1][0])), dy = Math.sign(Math.round(raw[i][1] - raw[i - 1][1]));
      if (dx || dy) dirs.push([dx, dy]);
    }
    // вихід проти нормалі й розвороти між сирими відрізками — до спрощення
    if (dirs.length && dirs[0][0] === -na[0] && dirs[0][1] === -na[1]) cost += 1e4;
    for (let i = 1; i < dirs.length; i++) if (dirs[i][0] === -dirs[i - 1][0] && dirs[i][1] === -dirs[i - 1][1]) cost += 1e4;
    for (let i = 1; i < P.length; i++) {
      const p = P[i - 1], q = P[i];
      if (p[0] !== q[0] && p[1] !== q[1]) { cost += 1e6; break; }
      cost += Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
      for (const B of boxes) if (!skip.has(B.id) && segHits(p, q, B)) cost += 1e5;
    }
    cost += P.length * 24;
    if (cost < bc) { bc = cost; best = P; }
  }
  // захисний рубіж: за скінченних кінців і чистого lane недосяжний (тому без тесту); лишено, щоб null ніколи не дійшов до малювання
  // запасний вихід: ціна NaN (кінці не скінченні) лишає best порожнім — краще пряма, ніж null у циклі малювання
  return best || [a, b];
}

/** box: {id, x0, y0, x1, y1}. a, b — кінці; na, nb — напрямки виходу/входу ([±1,0] чи [0,±1]).
 *  skip — id кадрів, які не є перешкодою (джерело й ціль); lane — зсув обходу для паралельних стрілок;
 *  src — кадр джерела, якщо кнопка лежить ВСЕРЕДИНІ нього. */
export function elbow({ a, na, b, nb, boxes, skip = new Set(), lane: laneIn = 0, src = null }) {
  // сміттєвий lane (NaN, від'ємний) не повинен просочити NaN-точки в цикл малювання; дробовий лишається як є — код його витримує
  const lane = Number.isFinite(laneIn) && laneIn > 0 ? laneIn : 0;
  // кадр без знімка дає NaN/Infinity у розмірах: не маршрутизуємо, віддаємо пряму (копії, щоб виклик міг мутувати)
  if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) return [[a[0], a[1]], [b[0], b[1]]];
  if (src && !na[1] && a[0] > src.x0 + 1 && a[0] < src.x1 - 1 && a[1] > src.y0 && a[1] < src.y1) {
    // з кнопки всередині кадру: спершу горизонтально за край кадру, далі — в обхід самого кадру (він тепер перешкода)
    const ex = [na[0] > 0 ? src.x1 + 10 + lane * 4 : src.x0 - 10 - lane * 4, a[1]];
    const sk = new Set(skip);
    sk.delete(src.id);
    return simplify([a, ...core(ex, na, b, nb, boxes, sk, lane)]);
  }
  return core(a, na, b, nb, boxes, skip, lane);
}

/* ── Т-Б21d ── */

/** Сторона виходу стрілки з елемента R (світові px) усередині кадру `box`: `"R"`/`"L"`. Бік заблокований, якщо в смузі стрілки
 *  (горизонталь через середину R) лежить інший елемент кадру, що виходить за відповідний край R і всередині кадру. Контейнер,
 *  що охоплює R, і елементи всередині R не блокують. Бажана `pref`, якщо вона вільна; інакше протилежна; обидві заблоковані — `null`
 *  (виклик виходить із середини краю кадру). */
export function exitSide(R, box, rects, pref) {
  const cy = R.y + R.h / 2, rx1 = R.x + R.w, bx1 = box.x + box.w;
  let right = false, left = false;
  for (const r of rects) {
    if (!(r.y < cy + 1 && r.y + r.h > cy - 1)) continue;
    if (r.x <= R.x + 1 && r.x + r.w >= rx1 - 1 && r.y <= R.y + 1 && r.y + r.h >= R.y + R.h - 1) continue;   // контейнер R
    if (r.x + r.w > rx1 + 1 && r.x < bx1) right = true;
    if (r.x < R.x - 1 && r.x + r.w > box.x) left = true;
  }
  const want = pref === "L" ? "L" : "R";
  if (right && left) return null;
  if (want === "R") return right ? "L" : "R";
  return left ? "R" : "L";
}

/** Коробки, що лежать у bbox ребра (a, b), розширеному на `pad` px. Порядок вхідного масиву зберігається. */
export function boxesNear(boxes, a, b, pad = 300) {
  const x0 = Math.min(a[0], b[0]) - pad, x1 = Math.max(a[0], b[0]) + pad;
  const y0 = Math.min(a[1], b[1]) - pad, y1 = Math.max(a[1], b[1]) + pad;
  return boxes.filter((B) => B.x1 >= x0 && B.x0 <= x1 && B.y1 >= y0 && B.y0 <= y1);
}

/** Ключ кешу ліктьового маршруту: кінці, нормалі, смуга, `skip`, кадр-джерело й ЛИШЕ близькі коробки (далекі маршрут не міняють). */
export function routeKey({ a, na, b, nb, ln, skip, src, near }) {
  const f = (n) => n.toFixed(2);
  let h = 2166136261;
  for (const B of near) {
    const s = `${B.id}:${f(B.x0)},${f(B.y0)},${f(B.x1)},${f(B.y1)}|`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return [f(a[0]), f(a[1]), na, f(b[0]), f(b[1]), nb, ln, [...skip].sort().join(","),
    src ? `${f(src.x0)},${f(src.y0)},${f(src.x1)},${f(src.y1)}` : "", near.length, (h >>> 0).toString(36)].join("|");
}

/** Запас (екранні px) навколо екрана, у межах якого ребра ще малюємо: на далекому зумі стрілок багато й вони короткі. */
export function edgeMargin(s) { return s < 0.12 ? 150 : 600; }

/* ── Т-Б21a ── */

/** Автовибір порту вкладеного флоу (`kind: "sub"`) не стає нижнім (`B`): під блоком живе його підпис, і лінія з низу різала б текст.
 *  `explicit` — сторона задана руками (її не чіпаємо); `toward` — горизонтальна заміна (`"R"`/`"L"`, у бік іншого кінця). */
export function autoAvoidPortB(node, side, explicit, toward) {
  return node?.kind === "sub" && side === "B" && !explicit ? (toward === "L" ? "L" : "R") : side;
}
