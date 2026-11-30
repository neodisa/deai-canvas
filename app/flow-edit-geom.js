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

/** Посилання на ребро в намірі й записі: `{from, to, el?}` на СИРІ рядки файлу. `el` — лише коли він непорожній: дані впізнають ребро точно за `el`,
 *  тож запис без `el` до ребра з `el` виглядав би «зниклим». `null` — ребро без сирого запису (похідне, `rawFrom`/`rawTo` не рядки). */
export function edgeRef(edge) {
  if (typeof edge?.rawFrom !== "string" || typeof edge?.rawTo !== "string") return null;
  const e = { from: edge.rawFrom, to: edge.rawTo };
  if (typeof edge.el === "string" && edge.el !== "") e.el = edge.el;
  return e;
}

/** Намір перенаправити кінець ребра (`edge` — розібране ребро з `rawFrom`/`rawTo`). Нова ціль — не Старт, не поточний кінець і не протилежний
 *  (петлі нема): `null` тоді й коли ребро не має сирого запису. `edge` у наміру — `edgeRef`. */
export function redirectIntent({ flow, edge, end, over }) {
  if (end !== "from" && end !== "to") return null;
  const ref = (n, s) => (s ? `${n}#${s}` : n);
  const e = edgeRef(edge);
  if (!e) return null;
  const banned = [ref(edge.from, edge.fromState), ref(edge.to, edge.toState)];       // обидва кінці: свій (нічого міняти) і протилежний (петля)
  if (!targetOk(over, banned)) return null;
  return { op: "redirect", flow, edge: e, end, to: parseRef(over.ref) };
}

/** План відпускання стрілки в порожнечі: звідки, з якого боку і в яку клітинку; `null`, коли клітинки нема (поза полотном, NaN). */
export function dropCellPlan({ flow, from, fromSide, cell }) {
  const c = clampCell(cell);
  return c ? { flow, from, side: fromSide, cell: c } : null;
}

/** Рядок вибору екрана → намір. З `plan.cell` (відпускання в порожнечі) несе `cell`; без нього (порт) — без. План без `from` (інструмент «Екран», Т-Б21e) — намір без `from`/`side`. */
export function pickerIntent(item, plan) {
  if (!plan) return null;
  const base = plan.from ? { flow: plan.flow, from: plan.from, side: plan.side } : { flow: plan.flow };     // без `from` (інструмент S, Т-Б21e) — вузол-чернетка лише в `cell`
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

/* ── Т-Б12a: подвійний клік і клавіші ── */
export const INLINE_MAX = 200;                // стеля довжини будь-якого поля правки на місці (кодових точок)
export const NEAR_W = 0.6;                    // «зблизька»: вузол займає щонайменше стільки ширини сцени…
export const NEAR_FOCUS = 0.98;               // …або камера вже не менша за ту, до якої її веде `focus(id)` (стеля масштабу фокуса 0.55 не дає досягти 60 % ширини на звичайних екранах)

/** «Зблизька»: кадри повністю проявлені (`t === 1`) і вузол або займає ≥ 60 % сцени, або камера вже там, куди б її повів `focus` (повторний фокус нічого б не дав). */
function closeUp(state) {
  if (state?.t !== 1) return false;
  return state.nodeW >= NEAR_W * state.stageW || (Number.isFinite(state.focusS) && Number.isFinite(state.s) && state.s >= NEAR_FOCUS * state.focusS);
}

/** Що робить подвійний клік (спека §7). `info` — `{type, id, edgeKind?}`: `edge-label` (стрілка чи її підпис), `decision`, `term` (Старт/Фініш), `node-label` (підпис кадру екрана),
 *  `sub`, `screen`, `state`; `state` — `{t, nodeW, stageW, s?, focusS?}` (`t` — рівень «схема→кадри», `nodeW` і `stageW` — екранні px, `s` — масштаб камери,
 *  `focusS` — масштаб, до якого веде `focus(id)`).
 *  Відповідь: `{do: "inline", field, target}` | `{do: "open-flow"|"open-page"|"open-state"|"focus", id}` | `{do: "none"}`.
 *  Рішення не має поля `question`: його текст — `label`. Екран: далеко чи камера ще в русі — наблизити; вже зблизька (`t === 1`, ≥ 60 % сцени) — «Макет». */
export function dblAction(info, state) {
  switch (info?.type) {
    case "edge-label": return { do: "inline", field: info.edgeKind === "when" ? "when" : "label", target: { edge: info.id } };
    case "decision": return { do: "inline", field: "label", target: { node: info.id } };
    case "node-label": return { do: "inline", field: "label", target: { node: info.id } };
    case "term": return { do: "inline", field: "label", target: { node: info.id } };       // Старт/Фініш: назва = `label` (Т-Б21b, D4)
    case "sub": return { do: "open-flow", id: info.id };
    case "state": return state?.t >= 0.5 ? { do: "open-state", id: info.id } : { do: "none" };      // кадри станів видно лише на кадрах
    case "screen": return closeUp(state) ? { do: "open-page", id: info.id } : { do: "focus", id: info.id };
    default: return { do: "none" };
  }
}

/** Опис вибраного для клавіш і панелі дій: `{type: "edge"|"node"|"state", kind?, removing, raw}`; `raw` — елемент має сирий запис у файлі
 *  (без нього намір не склеїти). Клавіші діють лише там, де є відповідна кнопка панелі дій (Т-Б12b, Р12). */
export function canRename(d) {
  if (!d || d.removing || !d.raw) return false;
  if (d.type === "edge") return true;
  return d.type === "node" && (d.kind === "screen" || d.kind === "decision" || d.kind === "sub" || d.kind === "start" || d.kind === "end");     // стан — без «Назва» (його ім'я — сторінка); Старт і Фініш іменуються через `label` (Т-Б21b)
}
export function canRemove(d) {
  if (!d || d.removing || !d.raw) return false;
  if (d.type === "edge" || d.type === "state") return true;
  return d.type === "node" && d.kind !== "start" && d.kind !== "end";                                 // Старт і Фініш не прибираються
}

/** Клавіша → що робити: `F2` — `rename`, `Delete`/`Backspace` — `remove`; з модифікаторами, автоповтором (`repeat`: затиснутий Delete не прибирає двічі) і під IME — нічого. */
export function keyAction(ev) {
  if (!ev || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.isComposing || ev.keyCode === 229 || ev.repeat) return null;
  if (ev.key === "F2") return "rename";
  if (ev.key === "Delete" || ev.key === "Backspace") return "remove";
  return null;
}

/* ── Т-Б12b: панелі дій ── */
const LAYOUT_KINDS = ["screen"];             // вузли, що показують сторінку; Старт, Фініш і рішення — ні (Старт/Фініш — лише «Назва», Т-Б21b)
/** «Ще» (P14/P19): форма лінії й «Нотатка агенту» — для ребра, «У підфлоу» — для вузла-екрана. Порядок груп стабільний; порожній результат = кнопки «Ще» нема. */
export const MORE_ROUTE = ["elbow", "curve", "straight"];
export function moreItems(d) {
  if (!d) return [];
  if (d.type === "edge") return canRename(d) ? [{ group: "route", acts: [...MORE_ROUTE] }, { group: "agent", acts: ["note"] }] : [];
  if (d.type === "node" && d.kind === "screen" && !d.removing && d.raw) return [{ group: "flow", acts: ["extract"] }];
  return [];
}
export const moreActs = (d) => moreItems(d).flatMap((g) => g.acts);

/** Упорядкований список `data-act` панелі дій для опису `d` (`describe` у `flow-edit.js`: `{type, kind?, edgeKind?, removing, raw, openable?, anat?}`).
 *  Єдине джерело: кнопки «Назва»/«Підпис» і «Прибрати» стоять тут рівно тоді, коли їх дозволяють `canRename`/`canRemove` (клавіші F2/Delete) — розійтися вони не можуть.
 *  `opts.unremove` — оболонка знає запис `remove-*` `new` без відповідей для цього елемента (I-11): лише тоді в `removing` є «Не прибирати».
 *  Те, що не пише (Макет, Відкрити), лишається й на «прибраному»; порожній список — панелі нема. `more` — меню «Ще» (див. `moreItems`). */
export function actionsFor(d, opts = {}) {
  if (!d) return [];
  const out = [];
  if (d.type === "edge") {
    if (canRename(d)) {
      out.push("label");
      if (d.edgeKind !== "branch") out.push("go", "when", "back");        // гілка рішення має вид від джерела
    }
  } else {
    const kind = d.type === "state" ? "state" : d.kind;
    if (d.openable && (kind === "state" || LAYOUT_KINDS.includes(kind))) out.push("layout");
    if (kind === "sub") out.push("open");
    if (d.type === "node" && kind === "screen" && !d.removing && d.raw) out.push("state", ...(d.anat ? ["anatomy"] : []));
    if (canRename(d) && d.type === "node") out.push("name");
  }
  if (moreItems(d).length) out.push("more");                              // «Ще» — перед «Прибрати»
  if (canRemove(d)) out.push("remove");
  else if (d.removing && opts.unremove === true) out.push("unremove");
  return out;
}

export const PANEL_MARGIN = 8, PANEL_CLEAR = 14;        // поле до краю полотна; відстань, ближче якої панель не лягає на ручку чи порт
/** Де стати панелі дій `size` (`{w, h}`) біля `anchor` (`{x, top, bottom}`: середина і верх/низ вибраного; для ребра `top === bottom`), у полотні `bounds` (`{w, h}`).
 *  `avoid` — точки, на які панель не лягає ближче за `PANEL_CLEAR` (порти вузла, ручки кінців ребра); `own` — прямокутник самого вибраного (панель не лягає й на нього).
 *  Кандидати за порядком: над по центру, під по центру, над ліворуч/праворуч, під ліворуч/праворуч; кожен затиснуто в межі. Береться перший без перетинів,
 *  інакше той, де їх найменше. Повертає `{left, top}`. */
export function placePanel({ size, anchor, bounds, avoid = [], own = null, gap = 10 }) {
  const { w, h } = size, M = PANEL_MARGIN;
  const clampX = (x) => Math.max(M, Math.min(x, bounds.w - w - M));
  const clampY = (y) => Math.max(M, Math.min(y, bounds.h - h - M));
  const xs = [anchor.x - w / 2, anchor.x - w - PANEL_CLEAR - 8, anchor.x + PANEL_CLEAR + 8];   // зсув більший за зону ручки: вертикальне ребро проходить поруч, а не під краєм панелі
  const ys = [anchor.top - gap - h, anchor.bottom + gap];
  const cands = [[xs[0], ys[0]], [xs[0], ys[1]], [xs[1], ys[0]], [xs[2], ys[0]], [xs[1], ys[1]], [xs[2], ys[1]]].map(([x, y]) => ({ left: clampX(x), top: clampY(y) }));
  const hits = (c) => {
    let n = 0;
    for (const p of avoid) if (p.x >= c.left - PANEL_CLEAR && p.x <= c.left + w + PANEL_CLEAR && p.y >= c.top - PANEL_CLEAR && p.y <= c.top + h + PANEL_CLEAR) n++;
    if (own && c.left < own.x + own.w && own.x < c.left + w && c.top < own.y + own.h && own.y < c.top + h) n++;
    return n;
  };
  let best = cands[0], bn = hits(best);
  for (const c of cands.slice(1)) {
    if (bn === 0) break;
    const n = hits(c);
    if (n < bn) { best = c; bn = n; }
  }
  return best;
}

/* ── Т-Б21e: інструменти створення V / S / D / A (D8); Г3: «Рука» H ── */
/* Г3 (DГ6): «Рука» H — інструмент навігації між «Вказівником» і створенням (прототип v8 P15). */
export const TOOLS = ["select", "hand", "screen", "decision", "transition"];
const TOOL_OF_KEY = { v: "select", h: "hand", s: "screen", d: "decision", a: "transition" };
const TOOL_OF_CODE = { KeyV: "select", KeyH: "hand", KeyS: "screen", KeyD: "decision", KeyA: "transition" };

/** Клавіша → інструмент: V/H/S/D/A без модифікаторів, автоповтору й IME. Не-латинська розкладка (`key` не буква a–z) — за фізичною клавішею (`code`), як у Figma. */
export function toolKey(ev) {
  if (!ev || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.isComposing || ev.keyCode === 229 || ev.repeat) return null;
  const k = typeof ev.key === "string" ? ev.key : "";
  if (/^[a-z]$/i.test(k)) return TOOL_OF_KEY[k.toLowerCase()] ?? null;
  return TOOL_OF_CODE[ev.code] ?? null;
}

/** Клік інструментом. `hit` — що під указівником: `{empty: true}` (порожнеча полотна), `{ref, kind, rect}` (вузол/стан) чи `null` (поза стадією/над поверхнею UI);
 *  `cell` — клітинка під указівником (`kit.cellAt`). Відповідь: `{pick: {flow, cell}}` (вибір екрана Т-Б10; вибір → `add-screen` без `from`), `{op: "add-decision", flow, cell}`
 *  чи `null`. Клік по вузлу, поза полотном, без клітинки (NaN, поза сіткою) і клік інструментом «Перехід»/«Вибір» нічого не створює (перехід — це протягування, `toolDrag`). */
export function toolClick(tool, hit, cell, flow) {
  if (!hit?.empty || !flow) return null;
  const c = clampCell(cell);
  if (!c) return null;
  if (tool === "screen") return { pick: { flow, cell: c } };
  if (tool === "decision") return { op: "add-decision", flow, cell: c };
  return null;
}

/** Натискання інструментом «Перехід» на вузлі чи стані — початок жесту протягування (той самий, що з порта). Фініш виходів не має (портів нема), решта — так. */
export function toolDrag(tool, hit) {
  if (tool !== "transition" || typeof hit?.ref !== "string" || hit.kind === "end") return null;
  return { owner: hit.ref };
}

/** Сторона виходу стрілки, що веде від вузла (`rect`, `kind`) до точки `p`: домінантна вісь зсуву від центра; Старт виходить лише через R чи B (входу й інших портів нема). */
export function exitSideToward(rect, p, kind) {
  const dx = p.x - (rect.x + rect.w / 2), dy = p.y - (rect.y + rect.h / 2);
  if (kind === "start") return Math.abs(dx) * rect.h >= Math.abs(dy) * rect.w ? "R" : "B";
  return Math.abs(dx) * rect.h >= Math.abs(dy) * rect.w ? (dx >= 0 ? "R" : "L") : (dy >= 0 ? "B" : "T");
}
