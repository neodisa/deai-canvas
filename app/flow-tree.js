/**
 * Ліва панель режиму «Флоу»: дерево флоу + шари відкритого флоу (Flow 2, етап А, Task 12).
 *
 * Чиста частина (дерево, рядки, крихти, розкладка перевірок, HTML-рядки) не торкається DOM і
 * тестується юнітами; DOM чіпає лише `renderFlowPanel`. Кожне значення з даних (назви, id, ref,
 * тексти проблем) іде в розмітку ТІЛЬКИ через `esc()` — `flow.json` пише людина або агент, а
 * назва флоу з `<img onerror>` не має права виконатись у нашому інтерфейсі.
 */
import { esc } from "./esc.js";
import { t as tr } from "./i18n.js";
import { mainPath, LOOSE_ID } from "./flow-model.js";
import { openInline } from "./flow-inline.js";
import { INLINE_MAX, canRename } from "./flow-edit-geom.js";

/** Ключ збереження згорнутих флоу (JSON-список id): свій на задачу (id флоу в різних задачах повторюються). */
export const foldKey = (task) => `dc-flow-fold:${task ?? ""}`;
/** Ключ згорнутих шарів: свій на задачу, ітерацію й флоу (як `dc-flow-last:<задача>:<it>`). */
export const foldLayersKey = (task, iteration, flowId) => `dc-flow-fold-layers:${task ?? ""}:${iteration}:${flowId}`;

/** Дерево: вузли з дітьми в порядку файла; флоу з parent=null — корені. */
export function flowTree(parsed) {
  const flows = (parsed?.flows ?? []).filter((f) => f.id !== LOOSE_ID);   // «Поза флоу» має власний рядок (`data-loose`), а не рядок дерева
  const byId = new Map(flows.map((f) => [f.id, f]));
  const kidsOf = new Map();
  const roots = [];
  for (const f of flows) {
    const p = f.parent;
    if (p == null || p === f.id || !byId.has(p)) { roots.push(f); continue; }
    if (!kidsOf.has(p)) kidsOf.set(p, []);
    kidsOf.get(p).push(f);
  }
  const seen = new Set();
  const build = (f, depth) => {
    seen.add(f.id);
    const kids = [];
    for (const k of kidsOf.get(f.id) ?? []) if (!seen.has(k.id)) kids.push(build(k, depth + 1));
    return { id: f.id, title: f.title ?? f.id, depth, kids, steps: (f.nodes ?? []).length };
  };
  const out = roots.map((f) => build(f, 0));
  // Кільце батьків (на сирому вході): його члени не досяжні з жодного кореня — не губимо їх.
  for (const f of flows) if (!seen.has(f.id)) out.push(build(f, 0));
  return out;
}

/** Плаский перелік видимих рядків з урахуванням згорнутих. */
export function treeRows(tree, folded) {
  const rows = [];
  const walk = (n) => {
    const open = !folded.has(n.id);
    rows.push({ id: n.id, title: n.title, depth: n.depth, hasKids: n.kids.length > 0, open, steps: n.steps });
    if (open) for (const k of n.kids) walk(k);
  };
  for (const n of tree) walk(n);
  return rows;
}

/** Шари відкритого флоу: вузли (шлях — першим, у порядку шляху; решта — як у файлі), номер кроку для вузлів
 *  mainPath, стани вкладені. `foldedLayers` — `ref` вузлів, чиї стани сховано. */
export function layerRows(flow, foldedLayers = new Set()) {
  const path = mainPath(flow);
  const at = new Map(path.map((id, i) => [id, i]));
  const nodes = flow.nodes.map((n, i) => ({ n, i }));
  nodes.sort((a, b) => {
    const pa = at.has(a.n.id), pb = at.has(b.n.id);
    if (pa && pb) return at.get(a.n.id) - at.get(b.n.id);
    if (pa !== pb) return pa ? -1 : 1;
    return a.i - b.i;
  });
  const rows = [];
  for (const { n } of nodes) {
    const states = n.states ?? [];
    const open = !foldedLayers.has(n.id);
    rows.push({ ref: n.id, label: n.label, kind: n.kind, depth: 0, step: at.has(n.id) ? at.get(n.id) + 1 : null,
      hasKids: states.length > 0, open });
    if (open) for (const s of states) {
      rows.push({ ref: `${n.id}#${s.id}`, label: s.label, kind: "state", depth: 1, step: null, hasKids: false, open: true });
    }
  }
  return rows;
}

/** Крихти заголовка полотна: від кореня до флоу. Невідомий id — []. */
export function flowCrumbs(parsed, id) {
  const byId = new Map((parsed?.flows ?? []).map((f) => [f.id, f]));
  const out = [];
  const seen = new Set();
  for (let f = byId.get(id); f && !seen.has(f.id); f = byId.get(f.parent)) {
    seen.add(f.id);
    out.unshift({ id: f.id, title: f.title ?? f.id });
  }
  return out;
}

/** Розкласти перевірки відкритого флоу: рівня флоу (`ref === null` — немає Старт, немає Фініша…) і за вузлами/станами. */
export function flowChecks(checks, flowId) {
  const flowLevel = [];
  const byRef = new Map();
  for (const c of checks ?? []) {
    if (c.flow !== flowId) continue;
    if (c.ref === null || c.ref === undefined) { flowLevel.push(c); continue; }
    if (!byRef.has(c.ref)) byRef.set(c.ref, []);
    byRef.get(c.ref).push(c);
  }
  return { flowLevel, byRef };
}

const CHEV = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3.5 2l3 3-3 3"/></svg>';
const DOTS = '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="11" cy="7" r="1.2"/></svg>';
const PLUS = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 2v8M2 6h8"/></svg>';
const ICON = {
  flow: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M4 3.5v9M12 3.5v9"/></svg>',
  loose: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 2"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/></svg>',
  screen: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="2.5" width="11" height="9" rx="1.3"/><path d="M1.5 5h11"/></svg>',
  state: '<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="6" cy="6" r="3.6"/></svg>',
  decision: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M7 1.5L12.5 7 7 12.5 1.5 7z"/></svg>',
  start: '<svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="4" width="12" height="6" rx="3"/></svg>',
  end: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.5" y="4.5" width="11" height="5" rx="2.5"/></svg>',
  sub: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M4 3.5v9M12 3.5v9"/></svg>',
};
// Внутрішні SVG-константи — не дані; тип вузла з даних береться лише як ключ таблиці, у розмітку не йде.
const iconOf = (kind) => (Object.hasOwn(ICON, kind) ? ICON[kind] : ICON.screen);
const depthOf = (d) => Math.max(0, Number(d) || 0);

const chevHTML = (attr, id, hasKids, open) => (hasKids
  ? `<span class="ft-chev${open ? "" : " shut"}" ${attr}="${esc(id)}" role="button" tabindex="0" aria-label="${esc(tr("ftToggle"))}">${CHEV}</span>`
  : `<span class="ft-chev none" ${attr}="${esc(id)}" aria-hidden="true">${CHEV}</span>`);
const expandedAttr = (hasKids, open) => (hasKids ? ` aria-expanded="${open ? "true" : "false"}"` : "");

/** Рядок дерева флоу. `sel` — відкритий флоу. */
export function rowHTML(row, { sel, hover, more = false, menuOpen = false }) {
  const cls = `ft-row${sel ? " sel" : ""}${hover ? " hv" : ""}`;
  return `<div class="${cls}" data-flow-row="${esc(row.id)}" role="treeitem" tabindex="0"${expandedAttr(row.hasKids, row.open)} style="--d:${depthOf(row.depth)}">`
    + chevHTML("data-chev", row.id, row.hasKids, row.open)
    + `<span class="ft-ic">${ICON.flow}</span><span class="ft-nm">${esc(row.title)}</span>`
    + `<span class="ft-mt" title="${esc(tr("ftSteps", row.steps))}">${row.steps ? esc(row.steps) : ""}</span>`
    + (more ? `<button type="button" class="ft-more" data-act="menu" aria-haspopup="menu" aria-expanded="${menuOpen ? "true" : "false"}" aria-label="${esc(tr("ftMenu"))}">${DOTS}</button>` : "")
    + `</div>`;
}

/** Рядок шару; крапка проблеми — `title` з текстами проблем (екрановані). */
export function layerHTML(row, { problems, sel, hover }) {
  const cls = `ft-row ft-ly${row.kind === "state" ? " st" : ""}${sel ? " sel" : ""}${hover ? " hv" : ""}`;
  const dot = problems?.length
    ? `<span class="ft-w" title="${esc(problems.map((p) => p.text).join("\n"))}"></span>` : "";
  const step = row.step == null ? "" : `<span class="ft-mt">${esc(row.step)}</span>`;
  const open = row.open ?? true;
  return `<div class="${cls}" data-layer-ref="${esc(row.ref)}" role="treeitem" tabindex="0"${expandedAttr(row.hasKids, open)} style="--d:${depthOf(row.depth)}">`
    + chevHTML("data-lchev", row.ref, row.hasKids, open)
    + `<span class="ft-ic">${iconOf(row.kind)}</span><span class="ft-nm">${esc(row.label)}</span>${dot}${step}</div>`;
}

/** Крихти: попередні — кнопки, останній — поточний. */
export function crumbsHTML(crumbs) {
  const last = crumbs.length - 1;
  return crumbs.map((c, i) => (i === last
    ? `<b>${esc(c.title)}</b>`
    : `<button type="button" class="ft-crumb" data-flow="${esc(c.id)}">${esc(c.title)}</button><span class="ft-sep">/</span>`)).join("");
}

/* ── правка (Т-Б13a): правила й меню — чиста частина ── */

const flowOf = (parsed, id) => (id === LOOSE_ID ? null : (parsed?.flows ?? []).find((f) => f.id === id) ?? null);
/** Флоу, яке можна перейменувати/прибрати/переносити: має сирий запис у файлі й не «прибирається». «Поза флоу», чернетка й синтетичні — ні. */
export function flowEditable(parsed, id) {
  const f = flowOf(parsed, id);
  return !!f && Number.isInteger(f.rawFlow) && f.rawFlow >= 0 && f.removing !== true;
}
/** Пункти меню «⋯» флоу: нове вкладене · перейменувати · [на верхній рівень — лише вкладеним] · прибрати. Нема що робити — порожньо. */
export function menuItems(parsed, id, T = tr) {
  if (!flowEditable(parsed, id)) return [];
  const nested = (function find(ns) { for (const n of ns) { if (n.id === id) return n.depth > 0; const r = find(n.kids); if (r !== undefined) return r; } return undefined; })(flowTree(parsed));
  return [
    { act: "new", label: T("ftNewNested") },
    { act: "rename", label: T("ftRename") },
    ...(nested ? [{ act: "top", label: T("ftToTop") }] : []),
    { act: "remove", label: T("ftRemove") },
  ];
}
/** Розмітка меню; назва й id флоу — лише екрановані. Пояснювальних рядків у пунктах нема. */
export function menuHTML(items, flow) {
  return `<div class="ft-menu" role="menu" data-flow="${esc(flow.id)}" aria-label="${esc(flow.title ?? flow.id)}">`
    + items.map((m) => `<button type="button" role="menuitem" class="ft-mi${m.act === "remove" ? " bad" : ""}" data-act="${esc(m.act)}">${esc(m.label)}</button>`).join("")
    + "</div>";
}
/** «На верхній рівень»: після кореня власного ланцюга (де флоу стояло б, якби не було вкладене); у кільці — першим. */
export function topMove(parsed, id) {
  const root = flowCrumbs(parsed, id)[0]?.id;
  return { parent: null, after: root && root !== id ? root : null };
}
/** Рядок шару можна перейменувати: екран, рішення, підфлоу, Старт і Фініш із сирим записом (єдине правило — `canRename`; стан — ні). */
export function layerRenamable(flow, ref) {
  const n = String(ref).includes("#") ? null : (flow?.nodes ?? []).find((x) => x.id === ref);
  return !!n && canRename({ type: "node", kind: n.kind, removing: n.removing === true, raw: n.rawNode != null });
}

/* ── перетягування флоу (Т-Б13b): чиста частина ── */

/** Зона на рядку за вертикальною позицією всередині нього: верхня чверть — перед, нижня — після, середина — всередину. */
export function dropZone(y, rowH) {
  if (!(rowH > 0)) return "inside";
  const r = y / rowH;
  return r < 0.25 ? "before" : r > 0.75 ? "after" : "inside";
}
/** `id` лежить усередині `ancestorId` (на будь-якій глибині)? За ланцюгом `parent`; кільце не зациклює. Сам себе — ні. */
export function isInside(parsed, id, ancestorId) {
  const byId = new Map((parsed?.flows ?? []).map((f) => [f.id, f]));
  const seen = new Set([id]);
  for (let p = byId.get(id)?.parent; p != null && byId.has(p) && !seen.has(p); p = byId.get(p).parent) {
    if (p === ancestorId) return true;
    seen.add(p);
  }
  return false;
}
/** Можна скинути `dragId` на `targetId` (у будь-якій зоні)? Ні — на себе, у власного нащадка, «Поза флоу», чернетку/синтетичний флоу й «прибирається» (ні джерело, ні ціль). */
export function canDrop(parsed, dragId, targetId) {
  if (dragId === targetId) return false;
  if (!flowEditable(parsed, dragId) || !flowEditable(parsed, targetId)) return false;
  return !isInside(parsed, targetId, dragId);
}
/** Де флоу стоїть у дереві: батько (`null` — верхній рівень) і впорядкований список сестер (разом із ним). `null` — флоу нема в дереві. */
function placeOf(parsed, id) {
  const find = (list, parent) => {
    if (list.some((n) => n.id === id)) return { parent, list: list.map((n) => n.id) };
    for (const n of list) { const r = find(n.kids, n.id); if (r) return r; }
    return null;
  };
  return find(flowTree(parsed), null);
}
const kidsIds = (parsed, id) => {
  const find = (ns) => { for (const n of ns) { if (n.id === id) return n; const r = find(n.kids); if (r) return r; } return null; };
  return (find(flowTree(parsed))?.kids ?? []).map((k) => k.id);
};
/** Куди стане флоу: `{parent, after}` — `after` id сестри, після якої він іде (`null` — першим). Сам перетягуваний сестрою не рахується. Неможливе скидання — `null`. */
export function planMove(parsed, dragId, targetId, zone) {
  if (!canDrop(parsed, dragId, targetId)) return null;
  if (zone === "inside") return { parent: targetId, after: kidsIds(parsed, targetId).filter((x) => x !== dragId).pop() ?? null };
  const at = placeOf(parsed, targetId);
  if (!at) return null;
  if (zone === "after") return { parent: at.parent, after: targetId };
  const sibs = at.list.filter((x) => x !== dragId);
  const i = sibs.indexOf(targetId);
  return { parent: at.parent, after: i > 0 ? sibs[i - 1] : null };
}
/** План збігається з нинішнім місцем флоу (той самий батько й та сама попередня сестра)? Тоді нічого не шлемо. */
export function isNoopMove(parsed, dragId, plan) {
  const at = placeOf(parsed, dragId);
  if (!at || !plan) return false;
  const i = at.list.indexOf(dragId);
  return plan.parent === at.parent && plan.after === (i > 0 ? at.list[i - 1] : null);
}
/** План скидання або `null`: скидати не можна чи це те саме місце. */
export function dropPlan(parsed, dragId, targetId, zone) {
  const plan = planMove(parsed, dragId, targetId, zone);
  return plan && !isNoopMove(parsed, dragId, plan) ? plan : null;
}

const save = (key, set) => { try { localStorage.setItem(key, JSON.stringify([...set])); } catch (e) { /* без сховища — працюємо без памʼяті */ } };
const descendants = (tree, id) => {
  const out = [];
  const find = (ns) => { for (const n of ns) { if (n.id === id) return n; const r = find(n.kids); if (r) return r; } return null; };
  const walk = (n) => { for (const k of n.kids) { out.push(k.id); walk(k); } };
  const root = find(tree);
  if (root) walk(root);
  return out;
};
const fire = (el, name, detail) => el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));

function paint(el) {
  const o = el._ft;
  const { parsed, flowId, folded, foldedLayers, problemsByRef, sel, hover } = o;
  const T = o.t || tr;
  const scroll = new Map([...el.querySelectorAll("[data-ft-sec]")].map((x) => [x.dataset.ftSec, x.querySelector(".ft-list")?.scrollTop ?? 0]));
  const FOCUS_ATTRS = ["data-chev", "data-lchev", "data-flow-row", "data-layer-ref", "data-loose", "data-ft-head"];
  const ae = document.activeElement;
  let focus = null;                                // що мало фокус: атрибут і значення (вузол буде замінено)
  if (ae && ae !== el && el.contains(ae)) {
    const attr = FOCUS_ATTRS.find((a) => ae.hasAttribute(a));
    if (attr) focus = { attr, value: ae.getAttribute(attr) };
  }
  const tree = flowTree(parsed);
  const rows = treeRows(tree, folded);
  let h = `<section class="ft-sec${el._ftShut ? " shut" : ""}" data-ft-sec="flows"><div class="ft-h" data-ft-head role="button" tabindex="0" aria-expanded="${el._ftShut ? "false" : "true"}">`
    + `<span class="ft-chev${el._ftShut ? " shut" : ""}">${CHEV}</span><span class="ft-ht">${esc(T("ftFlows"))}</span>`
    + (o.edit ? `<button type="button" class="ft-add" data-act="new-flow" title="${esc(T("ftNewFlow"))}" aria-label="${esc(T("ftNewFlow"))}">${PLUS}</button>` : "")
    + `</div><div class="ft-list">`;
  for (const r of rows) h += rowHTML(r, { sel: r.id === flowId, hover: false, more: o.edit && flowEditable(parsed, r.id), menuOpen: el._ftMenu?.id === r.id });
  const loose = parsed?.orphans?.length ?? 0;
  if (loose) {
    h += `<div class="ft-row ft-loose${flowId === LOOSE_ID ? " sel" : ""}" data-loose role="treeitem" tabindex="0" style="--d:0">`
      + `<span class="ft-chev none" aria-hidden="true">${CHEV}</span><span class="ft-ic">${ICON.loose}</span>`
      + `<span class="ft-nm">${esc(T("ftLoose"))}</span><span class="ft-mt">${esc(loose)}</span></div>`;
  }
  h += "</div></section>";
  const flow = (parsed?.flows ?? []).find((f) => f.id === flowId);
  if (flow) {
    h += `<section class="ft-sec grow" data-ft-sec="layers"><div class="ft-h"><span class="ft-ht">${esc(T("ftLayers"))}</span></div><div class="ft-list">`;
    for (const r of layerRows(flow, foldedLayers)) {
      h += layerHTML(r, { problems: problemsByRef?.get(r.ref) ?? [], sel: r.ref === sel, hover: r.ref === hover });
    }
    h += "</div></section>";
  }
  /* Перемальовується все, КРІМ шару `.ft-ied-layer`: поле правки й меню в ньому переживають перемальовування (значення, фокус). */
  for (const c of [...el.children]) if (c !== el._ftLayer) c.remove();
  el._ftLayer.insertAdjacentHTML("beforebegin", h);
  for (const sec of el.querySelectorAll("[data-ft-sec]")) {
    const list = sec.querySelector(".ft-list");
    if (list) list.scrollTop = scroll.get(sec.dataset.ftSec) ?? 0;
  }
  if (focus) el.querySelector(`[${focus.attr}="${CSS.escape(focus.value)}"]`)?.focus({ preventScroll: true });
  syncOverlay(el);
  markDrag(el);
}

/* ── правка на місці (Т-Б13a): поле й меню живуть у шарі `.ft-ied-layer` поза перемальовуваним вмістом ── */

const sel1 = (attr, v) => `[${attr}="${CSS.escape(String(v))}"]`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** Екранний прямокутник поля відносно шару за якорем: `head` — під заголовком секції, `below` — під рядком (вкладений), `over` — поверх назви рядка. `null` — якоря нема. */
function editorRect(el, ed) {
  const a = el.querySelector(ed.sel);
  if (!a) return null;
  const L = el._ftLayer.getBoundingClientRect(), r = a.getBoundingClientRect();
  const nm = (a.querySelector(".ft-nm") ?? a).getBoundingClientRect();
  let x, y, w, h;
  if (ed.mode === "head") { x = r.left - L.left + 8; y = r.bottom - L.top + 2; w = r.width - 16; h = 26; }
  else if (ed.mode === "below") { x = nm.left - L.left + 16; y = r.bottom - L.top + 2; w = 220; h = 26; }
  else { x = nm.left - L.left - 4; y = r.top - L.top + 2; w = Math.max(nm.width + 8, 140); h = r.height - 4; }
  x = clamp(x, 0, Math.max(0, L.width - 100));
  return { x, y, w: clamp(w, 100, Math.max(100, L.width - x - 6)), h };
}
function closeMenu(el) {
  const m = el._ftMenu;
  if (!m) return;
  el._ftMenu = null;
  m.node.remove();
  if (m.onDown) document.removeEventListener("pointerdown", m.onDown, true);
  el.querySelector(`${sel1("data-flow-row", m.id)} [data-act="menu"]`)?.setAttribute("aria-expanded", "false");
}
function closeEditor(el) {
  const e = el._ftEd;
  if (!e) return;
  el._ftEd = null;
  e.handle.close();
}
const closeOverlays = (el) => { closeEditor(el); closeMenu(el); };
function placeMenu(el) {
  const m = el._ftMenu, btn = el.querySelector(`${sel1("data-flow-row", m.id)} [data-act="menu"]`);
  if (!btn) return false;
  const L = el._ftLayer.getBoundingClientRect(), r = btn.getBoundingClientRect();
  m.node.style.left = `${clamp(r.right - L.left - m.node.offsetWidth, 4, Math.max(4, L.width - m.node.offsetWidth - 4))}px`;
  m.node.style.top = `${r.bottom - L.top + 2}px`;
  return true;
}
/** Після перемальовування й прокрутки: перепозиціонувати поле/меню; якоря вже нема — закрити як скасування; правка вимкнена — закрити. */
function syncOverlay(el) {
  const o = el._ft;
  if (!o?.edit) return closeOverlays(el);
  const e = el._ftEd;
  if (e) {
    const rect = editorRect(el, e);
    if (!rect) closeEditor(el);
    else {
      const box = el._ftLayer.querySelector(".fv-ied");
      if (box) { box.style.left = `${rect.x}px`; box.style.top = `${rect.y}px`; box.style.width = `${rect.w}px`; }
    }
  }
  if (el._ftMenu && !placeMenu(el)) closeMenu(el);
}
/** Відкрити поле: попереднє поле й меню закриваються (без збереження — збереження зробив blur, що передує кліку). */
function openEditor(el, ed, { value = "", placeholder = "" }, commit) {
  closeOverlays(el);
  const rect = editorRect(el, ed);
  if (!rect) return;
  const handle = openInline(el._ftLayer, rect, {
    value, placeholder, maxLen: INLINE_MAX,
    onCommit: (v) => { el._ftEd = null; commit(v); },
    onCancel: () => { el._ftEd = null; },
  });
  el._ftEd = { ...ed, handle };
}
const intent = (el, it) => fire(el, "flow-intent", it);
/** Показати рядок флоу: розкрити секцію й усіх предків (інакше поле нема де прикріпити). */
function revealFlow(el, id) {
  const o = el._ft;
  let moved = el._ftShut === true;
  el._ftShut = false;
  for (const c of flowCrumbs(o.parsed, id).slice(0, -1)) if (o.folded.has(c.id)) { o.folded.delete(c.id); moved = true; }
  if (moved) { if (o.foldedKey) save(o.foldedKey, o.folded); paint(el); }
}
function newFlowField(el, parentId) {
  const o = el._ft, T = o.t || tr;
  if (parentId != null) { if (!flowEditable(o.parsed, parentId)) return; revealFlow(el, parentId); }
  else { el._ftShut = false; paint(el); }
  openEditor(el, parentId == null ? { sel: "[data-ft-head]", mode: "head" } : { sel: sel1("data-flow-row", parentId), mode: "below" },
    { placeholder: T("ftNameField") }, (title) => intent(el, { op: "add-flow", parent: parentId ?? null, title }));
}
function renameFlowField(el, id) {
  const o = el._ft, T = o.t || tr;
  if (!o.edit || !flowEditable(o.parsed, id)) return;
  revealFlow(el, id);
  const f = flowOf(o.parsed, id);
  openEditor(el, { sel: sel1("data-flow-row", id), mode: "over" }, { value: f.title ?? id, placeholder: T("ftNameField") },
    (title) => intent(el, { op: "rename-flow", flow: id, title }));
}
function renameLayerField(el, ref) {
  const o = el._ft, T = o.t || tr;
  const flow = flowOf(o.parsed, o.flowId);
  if (!o.edit || !layerRenamable(flow, ref)) return;
  const n = flow.nodes.find((x) => x.id === ref);
  openEditor(el, { sel: sel1("data-layer-ref", ref), mode: "over" }, { value: n.label ?? "", placeholder: T("fxNodeName") },
    (value) => intent(el, { op: "relabel", flow: flow.id, target: { node: n.id }, field: "label", value }));
}
function openMenu(el, id, btn) {
  const o = el._ft;
  if (el._ftMenu?.id === id) return closeMenu(el);            // повторний клік по «⋯» закриває
  const items = menuItems(o.parsed, id, o.t || tr);
  const flow = flowOf(o.parsed, id);
  if (!items.length || !flow) return;
  closeOverlays(el);
  const tpl = document.createElement("template");
  tpl.innerHTML = menuHTML(items, flow);
  const node = tpl.content.firstElementChild;
  el._ftLayer.append(node);
  const m = { id, node, onDown: null };
  m.onDown = (ev) => { if (!node.contains(ev.target) && !ev.target.closest?.('[data-act="menu"]')) closeMenu(el); };
  document.addEventListener("pointerdown", m.onDown, true);
  el._ftMenu = m;
  btn.setAttribute("aria-expanded", "true");
  placeMenu(el);
  node.querySelector("button")?.focus({ preventScroll: true });
  node.addEventListener("keydown", (ev) => {
    ev.stopPropagation();                                       // клавіші меню не доходять до гарячих клавіш оболонки
    const bs = [...node.querySelectorAll("button")], i = bs.indexOf(document.activeElement);
    if (ev.key === "Escape") { ev.preventDefault(); closeMenu(el); btn.isConnected ? btn.focus({ preventScroll: true }) : el.querySelector(`${sel1("data-flow-row", id)} [data-act="menu"]`)?.focus({ preventScroll: true }); }
    else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); bs[(i + (ev.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus(); }
  });
}
/** Клік по `[data-act]` (кнопки «+», «⋯» і пункти меню). Повертає `true`, якщо це була дія панелі. */
function doAct(el, a) {
  const o = el._ft;
  if (!o?.edit) return true;                                     // правка вимкнена (readonly): жодних дій
  switch (a.dataset.act) {
    case "new-flow": newFlowField(el, null); break;
    case "menu": { const id = a.closest("[data-flow-row]")?.dataset.flowRow; if (id != null) openMenu(el, id, a); break; }
    case "new": case "rename": case "top": case "remove": {
      const id = a.closest(".ft-menu")?.dataset.flow;
      if (id == null || !flowEditable(o.parsed, id)) break;
      closeMenu(el);
      if (a.dataset.act === "new") newFlowField(el, id);
      else if (a.dataset.act === "rename") renameFlowField(el, id);
      else if (a.dataset.act === "top") intent(el, { op: "move-flow", flow: id, ...topMove(o.parsed, id) });
      else intent(el, { op: "remove-flow", flow: id });
      break;
    }
    default: break;
  }
  return true;
}

/** Підсвітка без перерендеру: лише перемикає класи `sel`/`hv` на наявних рядках (вузли ті самі, прокрутка й фокус цілі).
 *  `sel`/`hover` — `ref` шарів, `flowId` — відкритий флоу (рядок дерева або «Поза флоу»). Усі поля необовʼязкові. */
export function setPanelHighlight(el, { sel, hover, flowId } = {}) {
  if (el._ft) {
    if (sel !== undefined) el._ft.sel = sel;
    if (hover !== undefined) el._ft.hover = hover;
    if (flowId !== undefined) el._ft.flowId = flowId;
  }
  const o = el._ft || {};
  for (const r of el.querySelectorAll("[data-layer-ref]")) {
    r.classList.toggle("sel", r.dataset.layerRef === o.sel);
    r.classList.toggle("hv", r.dataset.layerRef === o.hover);
  }
  for (const r of el.querySelectorAll("[data-flow-row]")) r.classList.toggle("sel", r.dataset.flowRow === o.flowId);
  for (const r of el.querySelectorAll("[data-loose]")) r.classList.toggle("sel", o.flowId === LOOSE_ID);
}

/* ── перетягування флоу (Т-Б13b): жест на `pointer*`, слухачі на window у фазі захоплення (рядки перемальовуються посеред жесту) ── */

const DRAG_PX = 4, OPEN_MS = 600, EDGE = 28, STEP_MAX = 14;
const DZ = ["dz-before", "dz-after", "dz-in", "dz-no"];

/** Розмітка жесту на ЩОЙНО перемальованих рядках: джерело — `dragging`, ціль — `dz-*`. Без жесту — знімає все. */
function markDrag(el) {
  for (const r of el.querySelectorAll(".dz-before,.dz-after,.dz-in,.dz-no,.dragging")) r.classList.remove(...DZ, "dragging");
  const g = el._ftDrag;
  if (!g?.started) return;
  el.querySelector(sel1("data-flow-row", g.id))?.classList.add("dragging");
  const m = g.mark;
  if (m) (m.loose ? el.querySelector("[data-loose]") : el.querySelector(sel1("data-flow-row", m.id)))?.classList.add(m.cls);
}
/** Ковтає найближчий `click` (він іде за `pointerup` і інакше відкрив би флоу під курсором). */
function swallowClick(afterUp) {
  const kill = (e) => { e.stopPropagation(); e.preventDefault(); off(); };
  let t = 0;
  const off = () => { window.removeEventListener("click", kill, true); window.removeEventListener("pointerup", arm, true); clearTimeout(t); };
  const arm = () => { setTimeout(off, 0); };
  window.addEventListener("click", kill, true);
  if (afterUp) setTimeout(off, 0); else window.addEventListener("pointerup", arm, true);
  t = setTimeout(off, 5000);
}
function endDrag(el, { swallow = false, afterUp = false } = {}) {
  const g = el._ftDrag;
  if (!g) return;
  el._ftDrag = null;
  for (const off of g.offs) off();
  cancelAnimationFrame(g.raf);
  clearTimeout(g.openT);
  g.ghost?.remove();
  document.body.classList.remove("ft-dragging");
  markDrag(el);
  if (g.started && swallow) swallowClick(afterUp);
}
/** Що під указівником → ціль, зона, план і розмітка; керує розкриттям згорнутого флоу (0.6 с над ним, у зоні «всередину»). */
function updateDrag(el) {
  const g = el._ftDrag, o = el._ft;
  if (!g?.started) return;
  const hit = document.elementFromPoint(g.last.x, g.last.y)?.closest?.("[data-flow-row],[data-loose]");
  let mark = null, plan = null, openId = null;
  if (hit && el.contains(hit)) {
    if (hit.hasAttribute("data-loose")) mark = { loose: true, cls: "dz-no" };
    else {
      const id = hit.dataset.flowRow;
      if (id !== g.id) {
        const r = hit.getBoundingClientRect(), zone = dropZone(g.last.y - r.top, r.height);
        if (!canDrop(o.parsed, g.id, id)) mark = { id, cls: "dz-no" };
        else {
          plan = dropPlan(o.parsed, g.id, id, zone);
          if (plan) mark = { id, cls: zone === "inside" ? "dz-in" : `dz-${zone}` };
          if (zone === "inside" && hit.getAttribute("aria-expanded") === "false") openId = id;
        }
      }
    }
  }
  g.plan = plan; g.mark = mark;
  if (g.openId !== openId) {
    clearTimeout(g.openT);
    g.openId = openId;
    if (openId != null) g.openT = setTimeout(() => {
      if (el._ftDrag !== g || g.openId !== openId) return;
      g.openId = null;
      o.folded.delete(openId);
      if (o.foldedKey) save(o.foldedKey, o.folded);
      paint(el);
      fire(el, "fold-change", { kind: "flow", id: openId });
    }, OPEN_MS);
  }
  markDrag(el);
}
/** Автопрокрутка списку флоу в 28 px від його країв (лише коли вказівник над панеллю по горизонталі). */
function autoscroll(el, g) {
  const list = el.querySelector('[data-ft-sec="flows"] .ft-list');
  if (!list) return;
  const b = el.getBoundingClientRect(), r = list.getBoundingClientRect();
  if (g.last.x < b.left || g.last.x > b.right) return;
  if (g.last.y < r.top + EDGE) list.scrollTop -= Math.min(STEP_MAX, Math.max(1, (r.top + EDGE - g.last.y) * 0.5));
  else if (g.last.y > r.bottom - EDGE) list.scrollTop += Math.min(STEP_MAX, Math.max(1, (g.last.y - r.bottom + EDGE) * 0.5));
}
function beginDrag(el) {
  const g = el._ftDrag;
  g.started = true;
  closeOverlays(el);
  g.ghost = document.createElement("div");
  g.ghost.className = "ft-ghost";
  g.ghost.setAttribute("aria-hidden", "true");
  g.ghost.textContent = flowOf(el._ft.parsed, g.id)?.title ?? g.id;
  document.body.append(g.ghost);
  document.body.classList.add("ft-dragging");
  try { getSelection()?.removeAllRanges(); } catch (e) { /* без виділення — не страшно */ }
  const tick = () => {
    if (el._ftDrag !== g) return;
    if (!el.isConnected || !el._ft?.edit || !flowEditable(el._ft.parsed, g.id)) return endDrag(el);
    autoscroll(el, g);
    updateDrag(el);
    g.raf = requestAnimationFrame(tick);
  };
  g.raf = requestAnimationFrame(tick);
}
function startDrag(el, ev, id) {
  const g = { id, pid: ev.pointerId, x0: ev.clientX, y0: ev.clientY, last: { x: ev.clientX, y: ev.clientY }, started: false, offs: [], plan: null, mark: null, openId: null };
  const mine = (e) => e.pointerId === g.pid;
  const on = (type, fn) => { window.addEventListener(type, fn, true); g.offs.push(() => window.removeEventListener(type, fn, true)); };
  on("pointermove", (e) => {
    if (!mine(e)) return;
    g.last = { x: e.clientX, y: e.clientY };
    if (!g.started) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < DRAG_PX) return;      // менше — це клік
      beginDrag(el);
    }
    g.ghost.style.left = `${e.clientX + 12}px`; g.ghost.style.top = `${e.clientY + 8}px`;
    updateDrag(el);
  });
  on("pointerup", (e) => {
    if (!mine(e)) return;
    if (!g.started) return endDrag(el);                                          // клік: далі спрацює його `click`
    g.last = { x: e.clientX, y: e.clientY };
    updateDrag(el);
    const plan = g.plan, o = el._ft, live = el.isConnected && o?.edit && flowEditable(o.parsed, g.id);
    endDrag(el, { swallow: true, afterUp: true });
    if (plan && live) intent(el, { op: "move-flow", flow: g.id, parent: plan.parent, after: plan.after });
  });
  on("pointercancel", (e) => { if (mine(e)) endDrag(el, { swallow: true }); });
  on("keydown", (e) => {
    if (e.key === "Escape") { if (g.started) { e.stopPropagation(); e.preventDefault(); } endDrag(el, { swallow: true }); return; }
    if (g.started) e.stopPropagation();                                          // під рукою — лише жест: гарячі клавіші мовчать
  });
  on("blur", (e) => { if (e.target === window) endDrag(el, { swallow: true }); });
  el._ftDrag = g;
}

function toggle(set, id) { if (set.has(id)) set.delete(id); else set.add(id); }

function act(el, target, altKey) {
  const o = el._ft;
  if (!o) return;
  const da = target.closest("[data-act]");
  if (da && el.contains(da)) return doAct(el, da);                 // «+», «⋯», меню: не згортають секцію й не відкривають флоу
  if (target.closest(".fv-ied")) return;                           // клік у полі правки — не дія панелі
  const lc = target.closest("[data-lchev]");
  if (lc) {
    const id = lc.dataset.lchev;
    toggle(o.foldedLayers, id);
    if (o.foldedLayersKey) save(o.foldedLayersKey, o.foldedLayers);
    paint(el);
    return fire(el, "fold-change", { kind: "layer", id });
  }
  const fc = target.closest("[data-chev]");
  if (fc) {
    const id = fc.dataset.chev;
    const shut = !o.folded.has(id);
    const ids = altKey ? [id, ...descendants(flowTree(o.parsed), id)] : [id];
    for (const x of ids) if (shut) o.folded.add(x); else o.folded.delete(x);
    if (o.foldedKey) save(o.foldedKey, o.folded);
    paint(el);
    for (const x of ids) fire(el, "fold-change", { kind: "flow", id: x });
    return;
  }
  if (target.closest("[data-ft-head]")) { el._ftShut = !el._ftShut; return paint(el); }
  if (target.closest("[data-loose]")) return fire(el, "loose-open", {});
  const fr = target.closest("[data-flow-row]");
  if (fr) return fire(el, "flow-open", { id: fr.dataset.flowRow });
  const ly = target.closest("[data-layer-ref]");
  if (ly) fire(el, "layer-select", { ref: ly.dataset.layerRef });
}

const FOCUSABLE = "[data-chev],[data-lchev],[data-ft-head],[data-flow-row],[data-layer-ref],[data-loose]";

function bind(el) {
  el.addEventListener("click", (e) => act(el, e.target, e.altKey));
  el.addEventListener("pointerdown", (e) => {
    const o = el._ft;
    if (!o?.edit || el._ftDrag || e.button !== 0 || e.isPrimary === false) return;
    if (e.target.closest?.("[data-act],[data-chev],.fv-ied,.ft-menu")) return;     // «⋯», «+», шеврон, поле й меню — не початок жесту
    const row = e.target.closest?.("[data-flow-row]");
    if (!row || !el.contains(row) || !flowEditable(o.parsed, row.dataset.flowRow)) return;
    startDrag(el, e, row.dataset.flowRow);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!e.target.matches?.(FOCUSABLE)) return;     // лише сам сфокусований елемент панелі
    e.preventDefault();
    act(el, e.target, e.altKey);
  });
  el.addEventListener("dblclick", (e) => {
    if (!el._ft?.edit || e.target.closest?.("[data-act],[data-chev],[data-lchev],.fv-ied,.ft-menu")) return;
    const fr = e.target.closest?.("[data-flow-row]");
    if (fr) return renameFlowField(el, fr.dataset.flowRow);
    const ly = e.target.closest?.("[data-layer-ref]");
    if (ly) renameLayerField(el, ly.dataset.layerRef);              // «Поза флоу» (`data-loose`) не перейменовується
  });
  /* Подвійний клік по назві в крихтах заголовка полотна: оболонка (Т-Б17a) шле подію на корінь панелі; поле відкривається на рядку флоу в дереві. */
  el.addEventListener("flow-crumb-dbl", (e) => { const id = e.detail?.id ?? e.detail?.flow; if (id != null) renameFlowField(el, String(id)); });
  el.addEventListener("scroll", () => syncOverlay(el), true);
  el.addEventListener("pointerover", (e) => {
    const ly = e.target.closest("[data-layer-ref]");
    const ref = ly ? ly.dataset.layerRef : null;
    if (el._ftHover === ref) return;               // той самий рядок — не повторюємо (перемальовка під курсором)
    el._ftHover = ref;
    fire(el, "layer-hover", { ref });
  });
  el.addEventListener("pointerleave", () => {
    if (el._ftHover !== null && el._ftHover !== undefined) fire(el, "layer-hover", { ref: null });
    el._ftHover = undefined;
  });
}

/** Рендер у контейнер секцій лівої панелі. `sel`/`hover` з `opts` ПЕРЕМАГАЮТЬ те, що запамʼятав `setPanelHighlight`: оболонка передає `sel` у кожному повному рендері. Події — делегуванням на `el` (`flow-open`, `layer-select`,
 *  `layer-hover`, `loose-open`, `fold-change`; правка — `flow-intent`, коли `opts.edit === true` і не `opts.readonly`); згортання тримає й зберігає сама (`foldedKey`/`foldedLayersKey` — необовʼязкові). */
export function renderFlowPanel(el, opts) {
  const prev = el._ft;
  el._ft = { ...opts, edit: opts.edit === true && opts.readonly !== true, folded: opts.folded ?? prev?.folded ?? new Set(), foldedLayers: opts.foldedLayers ?? prev?.foldedLayers ?? new Set() };
  if (el._ftDrag && !el._ft.edit) endDrag(el);          // правку вимкнено посеред жесту — жест скасовано
  if (!el._ftBound) {
    el._ftBound = true;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";   // шар поля й меню позиціонується від кореня панелі
    bind(el);
  }
  if (!el._ftLayer?.isConnected) {                     // шар створюється один раз; зовнішнє очищення кореня його б знесло — тоді створюємо наново
    if (el._ftMenu?.onDown) document.removeEventListener("pointerdown", el._ftMenu.onDown, true);
    el._ftEd = null; el._ftMenu = null;
    el._ftLayer = document.createElement("div");
    el._ftLayer.className = "ft-ied-layer";
    el.append(el._ftLayer);
  }
  paint(el);
}
