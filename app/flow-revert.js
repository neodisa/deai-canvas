// Відкат правки власника над сирим `flow.json` (Флоу 2, етап Б, Т-Б4c): чисті функції без DOM і вводу-виводу.
// Читається разом із `flow-mutate.js` (`applyIntent` пише `prev`, цей модуль його споживає); експортується звідти ж.
//
// Правила, спільні для всіх гілок:
//  • вхід не мутується: працюємо над глибокою копією, відмова не лишає слідів;
//  • відкат ІДЕМПОТЕНТНИЙ: цілі нема або вона вже в початковому стані → `{ok: true, skipped: true}` (запис журналу тоді просто видаляється);
//  • значеннєві види (`relabel`/`rename-flow`/`move-flow`/`redirect`) повертають `prev` лише поки поточне значення ще дорівнює `next`;
//    інакше — `{ok: true, skipped: true, note: "changed"}`: чужої зміни (агента) не перетираємо;
//  • «існувальні» види прибирають лише своє: недрафтове ребро до вузла чи змінений агентом підфлоу → `{ok: false, reason: "blocked"}`;
//  • відкат СТВОРЕННЯ (`add-flow`/`add-screen`/`add-decision`/`add-state`) видаляє лише те, що ще недоторканий чернетковий елемент власника:
//    сам елемент без `draft: true` (агент його прийняв чи наповнив) → `blocked`, нічого не видаляється;
//  • ТІЛЬКИ п'ять видів створення повертають `removed` (надгробок): `add-flow`/`add-screen`/`add-decision`/`add-edge`/`add-state`.
//    `extract` і `anat` НЕ повертають: для них «скасувати відкат» (`delete-draft`-undo) не пропонується (Т-Б5b);
//  • `null` у `prev` означає «ключа не було» — відкат його ВИДАЛЯЄ (явні `null` / `""` / `removing: false` не відновлюються: читач їх не розрізняє);
//  • нічого не кидає: покручені `raw`/`edit` → `{ok: false, reason}`.
import { KINDS, isV3, isTaken, landed } from "./flow-edits-model.js";
import { locateFlow, locateEdge } from "./flow-save.js";

const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x !== "";
const clone = (x) => JSON.parse(JSON.stringify(x));
const norm = (v) => (v === undefined || v === null ? "" : v);
const normPar = (p) => (typeof p === "string" && p !== "" ? p : null);
const fail = (reason, message) => (message === undefined ? { ok: false, reason } : { ok: false, reason, message });

/** Порівняння JSON-значень без урахування порядку ключів (агент міг переписати файл іншим порядком). */
function deq(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deq(x, b[i]));
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deq(a[k], b[k]));
  }
  return false;
}
const omitPos = (n) => { if (!isObj(n)) return n; const o = { ...n }; delete o.pos; return o; };
/** Сире значення з `prev` назад у файл: `null` — ключа не було (видаляємо). */
const rawSet = (o, key, v) => { if (v === null || v === undefined) delete o[key]; else o[key] = clone(v); };

const done = (raw, extra = {}) => ({ ok: true, raw, ...extra });
const skipped = (raw, note) => ({ ok: true, raw, skipped: true, ...(note ? { note } : {}) });

// Скільки флоу з таким id у файлі (дубль id — двозначність, `locateFlow` тоді дає `null`, а нам треба відрізнити «нема» від «двічі»).
const countFlows = (raw, id) => raw.flows.filter((f) => isObj(f) && f.id === id).length;
// Флоу: рівно один → він; нема → `null`; дубль → `"dup"`.
function flowOf(raw, id) {
  if (!isStr(id)) return null;
  const n = countFlows(raw, id);
  return n === 0 ? null : n > 1 ? "dup" : locateFlow(raw, { flowId: id });
}
const nodesOf = (f) => (Array.isArray(f?.nodes) ? f.nodes : []);
const edgesOf = (f) => (Array.isArray(f?.edges) ? f.edges : []);
/** Кінець ребра («вузол[#стан]») належить вузлу `id` (сам вузол або його стан). */
const belongs = (end, id) => typeof end === "string" && (end === id || end.startsWith(id + "#"));
const posIs = (pos, p) => isObj(pos) && isObj(p) && pos.col === p.col && pos.row === p.row;

/* ═══ Відновлення зсунутих вузлів (`prev.shifted`) ═══ */
// `{node, was, now}`: поточний `pos` усе ще `now` → пишемо `was` (`null` — ключ `pos` видаляється); інакше пропускаємо й повідомляємо.
function unshift(flow, shifted, notes) {
  const restored = [];
  for (const s of Array.isArray(shifted) ? shifted : []) {
    const n = isObj(s) && isStr(s.node) ? nodesOf(flow).find((x) => isObj(x) && x.id === s.node) : null;
    if (!n || !posIs(n.pos, s.now)) { notes.push(`shift-skipped:${isObj(s) ? s.node : "?"}`); continue; }
    if (s.was === null) delete n.pos; else n.pos = clone(s.was);
    restored.push({ node: s.node, was: s.was === null ? null : clone(s.was), now: clone(s.now) });
  }
  return restored;
}

const emptyRemoved = (flow) => ({ flow, nodes: [], edges: [], states: [], flows: [], shifted: [] });

/* ═══ Гілки за видом ═══ */

// Недоторканий новий флоу: `draft: true`, лише власні `start`/`end` (розкладку `pos` ігноруємо) і жодного ребра.
function isPristineFlow(f) {
  if (f.draft !== true) return false;
  const ns = nodesOf(f);
  if (!Array.isArray(f.nodes) || ns.length !== 2 || edgesOf(f).length !== 0) return false;
  return ns.every((n) => isObj(n) && n.draft === undefined && Object.keys(n).every((k) => k === "id" || k === "kind" || k === "pos")
    && (n.id === "start" ? n.kind === "start" : n.id === "end" && n.kind === "end"))
    && ns[0].id !== ns[1].id;
}

function revertAddFlow(out, edit) {
  const id = edit.target.flow;
  const f = flowOf(out, id);
  if (f === null) return skipped(out);
  if (f === "dup") return fail("blocked");
  if (out.flows.some((x) => isObj(x) && x !== f && normPar(x.parent) === id)) return fail("has-children");   // дочірні флоу не губимо мовчки
  if (!isPristineFlow(f)) return fail("blocked");                       // агент прийняв чи наповнив флоу: видаляти нічого
  const at = out.flows.indexOf(f);
  const removed = emptyRemoved(id);
  removed.flows.push({ at, raw: clone(f) });
  out.flows.splice(at, 1);
  return done(out, { removed });
}

// `add-screen` / `add-decision`: вузол і ВСІ його чернеткові ребра; недрафтове ребро — агент уже привʼязав вузол, не чіпаємо.
function revertAddNode(out, edit) {
  const id = edit.target.node, f = flowOf(out, edit.flow);
  if (!f || f === "dup" || !Array.isArray(f.nodes)) return f === "dup" ? fail("blocked") : skipped(out);
  const idxs = f.nodes.map((n, i) => (isObj(n) && n.id === id ? i : -1)).filter((i) => i >= 0);
  if (idxs.length === 0) return skipped(out);
  if (idxs.length > 1) return fail("blocked");
  if (f.nodes[idxs[0]].draft !== true) return fail("blocked");           // сам вузол уже не чернетка власника: агент його збудував
  if (Array.isArray(f.nodes[idxs[0]].states) && f.nodes[idxs[0]].states.some((s) => !isObj(s) || s.draft !== true)) return fail("blocked");   // стани, яких не додавав власник
  const edges = edgesOf(f);
  const touch = (e) => isObj(e) && (belongs(e.from, id) || belongs(e.to, id));
  if (edges.some((e) => touch(e) && e.draft !== true)) return fail("blocked");
  const removed = emptyRemoved(f.id);
  removed.nodes.push({ at: idxs[0], raw: clone(f.nodes[idxs[0]]) });
  edges.forEach((e, at) => { if (touch(e)) removed.edges.push({ at, raw: clone(e) }); });
  f.nodes.splice(idxs[0], 1);
  if (Array.isArray(f.edges)) f.edges = f.edges.filter((e) => !touch(e));
  const notes = [];
  removed.shifted = unshift(f, edit.prev?.shifted, notes);
  return done(out, { removed, ...(notes.length ? { notes } : {}) });
}

function revertAddEdge(out, edit) {
  const f = flowOf(out, edit.flow);
  const ref = edit.target.edge;
  if (!isObj(ref) || !isStr(ref.from) || !isStr(ref.to)) return fail("bad-intent", "target");
  if (!f || f === "dup" || !Array.isArray(f.edges)) return f === "dup" ? fail("blocked") : skipped(out);
  const hits = f.edges.map((e, i) => (isObj(e) && e.from === ref.from && e.to === ref.to && norm(e.el) === "" ? i : -1)).filter((i) => i >= 0);
  if (hits.length === 0) return skipped(out);
  const at = hits.find((i) => f.edges[i].draft === true);
  if (at === undefined) return fail("blocked");                      // ребро без `draft`: агент його прийняв
  const removed = emptyRemoved(f.id);
  removed.edges.push({ at, raw: clone(f.edges[at]) });
  f.edges.splice(at, 1);
  return done(out, { removed });
}

// Стан і його чернеткові ребра (`вузол → вузол#стан` та вихідні зі стану).
function revertAddState(out, edit) {
  const tg = edit.target;
  if (!isStr(tg.node) || !isStr(tg.state)) return fail("bad-intent", "target");
  const f = flowOf(out, edit.flow);
  if (!f || f === "dup") return f === "dup" ? fail("blocked") : skipped(out);
  const ni = nodesOf(f).filter((n) => isObj(n) && n.id === tg.node);
  if (ni.length !== 1) return ni.length > 1 ? fail("blocked") : skipped(out);
  const node = ni[0];
  const si = (Array.isArray(node.states) ? node.states : []).map((s, i) => (isObj(s) && s.id === tg.state ? i : -1)).filter((i) => i >= 0);
  if (si.length === 0) return skipped(out);
  if (si.length > 1) return fail("blocked");
  if (node.states[si[0]].draft !== true) return fail("blocked");         // сам стан уже не чернетка власника
  const full = `${tg.node}#${tg.state}`;
  const touch = (e) => isObj(e) && (e.from === full || e.to === full);
  const edges = edgesOf(f);
  if (edges.some((e) => touch(e) && e.draft !== true)) return fail("blocked");
  const removed = emptyRemoved(f.id);
  removed.states.push({ node: tg.node, at: si[0], raw: clone(node.states[si[0]]) });
  edges.forEach((e, at) => { if (touch(e)) removed.edges.push({ at, raw: clone(e) }); });
  node.states.splice(si[0], 1);
  if (node.states.length === 0) delete node.states;                 // `states` могло не бути до правки; порожній список читач не відрізняє від відсутнього
  if (Array.isArray(f.edges)) f.edges = f.edges.filter((e) => !touch(e));
  return done(out, { removed });
}

function revertExtract(out, edit) {
  const tg = edit.target, pv = edit.prev;
  if (!isStr(tg.node) || !isStr(tg.flow) || !isStr(tg.sub) || !isObj(pv) || !isObj(pv.node) || !Array.isArray(pv.edges)) return fail("bad-intent", "target");
  const parent = flowOf(out, edit.flow), sub = flowOf(out, tg.flow);
  if (parent === "dup" || sub === "dup") return fail("blocked");
  const blockIdx = parent ? nodesOf(parent).findIndex((n) => isObj(n) && n.id === tg.sub) : -1;
  if (!sub && blockIdx < 0) return skipped(out);
  if (!sub || !parent || blockIdx < 0 || !Array.isArray(parent.edges)) return fail("blocked");
  // ні блок, ні підфлоу з тих пір не змінились (розкладку `pos` ігноруємо — це не зміст)
  const block = parent.nodes[blockIdx];
  if (!deq(omitPos(block), { id: tg.sub, kind: "sub", flow: tg.flow, draft: true })) return fail("blocked");
  if (out.flows.some((x) => isObj(x) && x !== sub && normPar(x.parent) === tg.flow)) return fail("blocked");
  const n = tg.node;
  const inner = [], outgoing = [], incoming = [];
  for (const pe of pv.edges) {
    if (!isObj(pe) || !Number.isInteger(pe.index) || !isObj(pe.before)) return fail("bad-intent", "prev");
    const fi = belongs(pe.before.from, n), ti = belongs(pe.before.to, n);
    (fi && ti ? inner : fi ? outgoing : incoming).push(pe);
  }
  // очікуваний вміст підфлоу — як його будував `applyIntent` (порядок ребер: за ходом перебору)
  const subEdges = [{ from: "start", to: n }];
  let toEnd = false;
  for (const pe of pv.edges) {
    const fi = belongs(pe.before.from, n), ti = belongs(pe.before.to, n);
    if (fi && ti) subEdges.push(clone(pe.before));
    else if (fi && !toEnd) { subEdges.push({ from: n, to: "end" }); toEnd = true; }
  }
  const onPath = Array.isArray(pv.path) && pv.path.includes(n);
  const subNodes = [{ id: "start", kind: "start" }, omitPos(pv.node), { id: "end", kind: "end" }];
  if (!deq(nodesOf(sub).map(omitPos), subNodes) || !deq(edgesOf(sub), subEdges) || !deq(sub.path, onPath ? ["start", n, "end"] : undefined)) return fail("blocked");
  // ребра батька: кожне перепідвішене ребро шукаємо в його «після»-вигляді; не знайшли — файл змінено
  const cur = parent.edges, used = new Set(), swaps = [];
  for (const pe of [...outgoing, ...incoming]) {
    const want = { ...pe.before };
    if (outgoing.includes(pe)) { want.from = tg.sub; delete want.el; delete want.gesture; } else want.to = tg.sub;
    const k = cur.findIndex((e, i) => !used.has(i) && deq(e, want));
    if (k < 0) return fail("blocked");
    used.add(k); swaps.push([k, pe.before]);
  }
  let path = parent.path;
  if (Array.isArray(pv.path)) {
    if (!deq(parent.path, onPath ? pv.path.map((x) => (x === n ? tg.sub : x)) : pv.path)) return fail("blocked");
    path = clone(pv.path);
  }
  // жодне інше ребро батька не торкається блока (напр., додане агентом) і в батька нема другого вузла з id витягнутого: інакше після відкату будуть висячі ребра чи дубль id
  if (cur.some((e, i) => !used.has(i) && isObj(e) && (belongs(e.from, tg.sub) || belongs(e.to, tg.sub)))) return fail("blocked");
  if (nodesOf(parent).some((x, i) => i !== blockIdx && isObj(x) && x.id === n)) return fail("blocked");
  for (const [k, before] of swaps) cur[k] = clone(before);
  for (const pe of [...inner].sort((a, b) => a.index - b.index)) cur.splice(Math.min(pe.index, cur.length), 0, clone(pe.before));   // зі зростанням індексу — вихідні позиції
  parent.nodes[blockIdx] = clone(pv.node);
  if (Array.isArray(pv.path)) parent.path = path;
  out.flows.splice(out.flows.indexOf(sub), 1);
  return done(out);
}

// Знаходить ребро за ідентичністю ПІСЛЯ перепідключення: змінений кінець уже `to`; для кінця `from` `el` ігнорується (його знімає перепідключення).
function revertRedirect(out, edit) {
  const tg = edit.target, pv = edit.prev;
  const ref = tg.edge, end = tg.end;
  if (!isObj(ref) || !isStr(ref.from) || !isStr(ref.to) || (end !== "from" && end !== "to") || !isObj(tg.to) || !isStr(tg.to.node) || !isObj(pv) || !isStr(pv.node)) return fail("bad-intent", "target");
  const f = flowOf(out, edit.flow);
  if (!f || f === "dup" || !Array.isArray(f.edges)) return f === "dup" ? fail("blocked") : skipped(out, "changed");
  const raw = (node, state) => (isStr(state) ? `${node}#${state}` : node);
  const next = raw(tg.to.node, tg.to.state), was = raw(pv.node, pv.state);
  const el = norm(ref.el);
  const edges = f.edges;
  // ребро в початковому вигляді: це друге скасування (або агент уже повернув)
  const orig = (e) => isObj(e) && (end === "to" ? e.from === ref.from && e.to === was && (el === "" || e.el === el) : e.from === was && e.to === ref.to);
  const after = (e) => isObj(e) && (end === "to" ? e.from === ref.from && e.to === next && (el === "" || e.el === el) : e.from === next && e.to === ref.to);
  const at = edges.findIndex(after);
  if (at < 0) return edges.some(orig) ? skipped(out) : skipped(out, "changed");
  const e = edges[at];
  const nf = end === "to" ? e.from : was, nt = end === "to" ? was : e.to, nel = end === "to" ? norm(e.el) : norm(pv.el);
  if (edges.some((x, i) => i !== at && isObj(x) && x.from === nf && x.to === nt && norm(x.el) === nel && x.removing !== true)) return fail("blocked");   // повернення дало б дубль
  if (end === "to") e.to = was;
  else { e.from = was; rawSet(e, "el", pv.el); rawSet(e, "gesture", pv.gesture); }
  return done(out);
}

// Власник значення для `relabel` / `rename-flow`: `{holder, key}` або `null` (цілі нема).
function relabelHolder(out, edit) {
  const tg = edit.target, field = tg.field;
  if (edit.kind === "rename-flow") { const f = flowOf(out, tg.flow); return f === "dup" ? "dup" : f ? { holder: f, key: "title" } : null; }
  if (!["label", "when", "kind"].includes(field)) return "bad";
  if (isObj(tg.edge)) {
    const f = flowOf(out, edit.flow);
    if (f === "dup") return "dup";
    const hit = f ? locateEdge(out, { flowId: edit.flow, from: tg.edge.from, to: tg.edge.to, el: tg.edge.el }) : null;
    return hit ? { holder: hit.edge, key: field } : null;
  }
  if (isStr(tg.state)) {
    const f = flowOf(out, edit.flow);
    if (f === "dup") return "dup";
    const nodes = f ? nodesOf(f).filter((x) => isObj(x) && x.id === tg.node) : [];
    if (nodes.length > 1) return "dup";
    const sts = Array.isArray(nodes[0]?.states) ? nodes[0].states.filter((s) => isObj(s) && s.id === tg.state) : [];
    return sts.length === 1 ? { holder: sts[0], key: field } : sts.length > 1 ? "dup" : null;
  }
  if (isStr(tg.node)) {
    const f = flowOf(out, edit.flow);
    if (f === "dup") return "dup";
    const nodes = f ? nodesOf(f).filter((x) => isObj(x) && x.id === tg.node) : [];
    return nodes.length === 1 ? { holder: nodes[0], key: field } : nodes.length > 1 ? "dup" : null;
  }
  if (isStr(tg.flow)) { const f = flowOf(out, tg.flow); return f === "dup" ? "dup" : f ? { holder: f, key: field === "label" ? "title" : field } : null; }
  return "bad";
}

function revertValue(out, edit) {
  const tg = edit.target, pv = edit.prev;
  if (!isObj(pv)) return fail("bad-intent", "prev");
  const h = relabelHolder(out, edit);
  if (h === "bad") return fail("bad-intent", "target");
  if (h === "dup") return fail("blocked");
  if (h === null) return skipped(out);
  const { holder, key } = h;
  if (edit.kind === "relabel" && tg.field === "kind") {
    const kindNow = holder.kind ?? "go";
    const wasKind = pv.value ?? "go";
    const sameWhen = tg.when === undefined || norm(holder.when) === tg.when;
    if (kindNow === tg.next && sameWhen) {
      rawSet(holder, "kind", pv.value);
      if (tg.when !== undefined) rawSet(holder, "when", pv.when);       // `when` писав сам намір: інакше агентську умову не чіпаємо
      return done(out);
    }
    return kindNow === wasKind && (tg.when === undefined || norm(holder.when) === norm(pv.when)) ? skipped(out) : skipped(out, "changed");
  }
  const now = norm(holder[key]);
  if (now === norm(tg.next)) { rawSet(holder, key, pv.value); return done(out); }
  return now === norm(pv.value) ? skipped(out) : skipped(out, "changed");
}

function revertMoveFlow(out, edit) {
  const tg = edit.target, pv = edit.prev;
  if (!isStr(tg.flow) || !isObj(pv)) return fail("bad-intent", "target");
  const F = flowOf(out, tg.flow);
  if (F === null) return skipped(out);
  if (F === "dup") return fail("blocked");
  const flows = out.flows;
  const oldParent = normPar(pv.parent);
  const prevSister = (arr, parent) => {                                // остання сестра ПЕРЕД флоу в списку
    const idx = arr.indexOf(F);
    const before = arr.slice(0, idx).filter((f) => isObj(f) && normPar(f.parent) === parent);
    return before.length ? before[before.length - 1].id ?? null : null;
  };
  const curParent = normPar(F.parent);
  const atStart = curParent === oldParent && prevSister(flows, curParent) === (pv.after ?? null);
  if (atStart) return skipped(out);
  if (curParent !== normPar(tg.parent)) return skipped(out, "changed");
  let parentFlow = null;
  if (oldParent !== null) {
    parentFlow = flowOf(out, oldParent);
    if (!parentFlow || parentFlow === "dup") return fail("blocked");     // старого батька вже нема: нікуди повертати
    const seen = new Set();
    for (let cur = parentFlow; isObj(cur) && !seen.has(cur); cur = flows.find((f) => isObj(f) && normPar(cur.parent) !== null && f.id === cur.parent)) {
      if (cur === F) return fail("blocked");                            // старий батько тепер нащадок — цикл
      seen.add(cur);
    }
  }
  const sisters = flows.filter((f) => isObj(f) && f !== F && normPar(f.parent) === oldParent);
  const afterId = pv.after ?? null;
  const sister = afterId === null ? null : sisters.find((f) => f.id === afterId) ?? null;
  if (afterId !== null && !sister) return fail("blocked");               // попередньої сестри нема
  flows.splice(flows.indexOf(F), 1);
  rawSet(F, "parent", oldParent);
  const sistersAfter = (at) => { const arr = flows.slice(); arr.splice(at, 0, F); return arr; };
  // підказка `index` дає побайтовий відкат, коли нічого навколо не рухалось; інакше — за правилом `after`
  const hint = Number.isInteger(pv.index) && pv.index >= 0 && pv.index <= flows.length ? pv.index : -1;
  let at;
  if (hint >= 0 && prevSister(sistersAfter(hint), oldParent) === afterId) at = hint;
  else if (sister) at = flows.indexOf(sister) + 1;
  else {
    const first = flows.findIndex((f) => isObj(f) && normPar(f.parent) === oldParent);
    at = first >= 0 ? first : parentFlow ? flows.indexOf(parentFlow) + 1 : flows.length;
  }
  flows.splice(at, 0, F);
  return done(out);
}

// `remove-*`: знімає `removing` (ключ видаляється). Цілі нема / позначки нема → skipped.
function revertRemoveNode(out, edit) {
  const tg = edit.target;
  if (!isStr(tg.node)) return fail("bad-intent", "target");
  const f = flowOf(out, edit.flow);
  if (f === "dup") return fail("blocked");
  const nodes = f ? nodesOf(f).filter((n) => isObj(n) && n.id === tg.node) : [];
  if (nodes.length === 0) return skipped(out);
  if (nodes.length > 1) return fail("blocked");
  let holder = nodes[0];
  if (tg.state !== undefined && tg.state !== null) {
    if (!isStr(tg.state)) return fail("bad-intent", "target");
    const sts = Array.isArray(holder.states) ? holder.states.filter((s) => isObj(s) && s.id === tg.state) : [];
    if (sts.length === 0) return skipped(out);
    if (sts.length > 1) return fail("blocked");
    holder = sts[0];
  }
  if (holder.removing !== true) return skipped(out);
  delete holder.removing;
  return done(out);
}

function revertRemoveEdge(out, edit) {
  const ref = edit.target.edge;
  if (!isObj(ref) || !isStr(ref.from) || !isStr(ref.to)) return fail("bad-intent", "target");
  const f = flowOf(out, edit.flow);
  if (f === "dup") return fail("blocked");
  const hit = f ? locateEdge(out, { flowId: edit.flow, from: ref.from, to: ref.to, el: ref.el }) : null;
  if (!hit || hit.edge.removing !== true) return skipped(out);
  delete hit.edge.removing;
  return done(out);
}

function revertRemoveFlow(out, edit) {
  const f = flowOf(out, edit.target.flow);
  if (f === "dup") return fail("blocked");
  if (!f || f.removing !== true) return skipped(out);
  delete f.removing;
  return done(out);
}

// Анатомія: `add` прибирає пункт (і створене намірем — `prev`), `remove` знімає `removing`.
function revertAnat(out, edit) {
  const tg = edit.target, pv = isObj(edit.prev) ? edit.prev : {};
  if (!isStr(tg.page) || !isStr(tg.layer) || typeof tg.text !== "string") return fail("bad-intent", "target");
  const pages = isObj(out.pages) ? out.pages : null;
  const holder = pages && isObj(pages[tg.page]) ? pages[tg.page] : null;
  const list = holder && Array.isArray(holder.anat) ? holder.anat : null;
  const it = list ? list.filter((a) => isObj(a) && a.layer === tg.layer && a.text === tg.text) : [];
  if (it.length === 0) return skipped(out);
  if (tg.remove === true) {
    if (it[0].removing !== true) return skipped(out);
    delete it[0].removing;
    return done(out);
  }
  const item = it[it.length - 1];
  if (item.draft !== true) return fail("blocked");                       // агент прийняв пункт (зняв `draft`)
  list.splice(list.lastIndexOf(item), 1);
  if (list.length === 0 && pv.anat !== "list") { if (pv.anat === "null") holder.anat = null; else delete holder.anat; }
  if (pv.page === true && Object.keys(holder).length === 0) {
    delete pages[tg.page];
    if (pv.pages === true && Object.keys(pages).length === 0) delete out.pages;
  }
  return done(out);
}

const REVERTERS = {
  "add-flow": revertAddFlow, "add-screen": revertAddNode, "add-decision": revertAddNode, "add-edge": revertAddEdge, "add-state": revertAddState,
  extract: revertExtract, redirect: revertRedirect, relabel: revertValue, "rename-flow": revertValue, "move-flow": revertMoveFlow,
  "remove-node": revertRemoveNode, "remove-edge": revertRemoveEdge, "remove-flow": revertRemoveFlow, anat: revertAnat,
  note: (out) => skipped(out),                                           // нотатка змісту не торкається: відкочувати нічого (і перший, і повторний відкат — skipped)
};
/** Види правок, для яких є відкат (тест тотальності звіряє з `KINDS`). */
export const REVERT_KINDS = Object.keys(REVERTERS);
// Види, що шукають ціль у флоу, названому в `edit.flow` (решта — за `target.flow` / `pages`).
const NEEDS_FLOW = new Set(["add-screen", "add-decision", "add-edge", "add-state", "extract", "redirect", "relabel", "remove-node", "remove-edge"]);

/**
 * Відкат змістової правки над сирим `flow.json`.
 * @returns {ok:true, raw, skipped?:true, note?:"changed", notes?:string[], removed?} | {ok:false, reason:"blocked"|"has-children"|"v1"|"no-flow"|"bad-intent", message?}
 *   `removed` — надгробок (лише відкат, що ВИДАЛЯЄ: `add-flow`/`add-screen`/`add-decision`/`add-edge`/`add-state`) для `reinstate`.
 *   `notes` — `shift-skipped:<id>` для вузлів, які вже переміщено після правки (відкат через це не відмовляє).
 */
export function revertEdit(raw, edit, ctx = undefined) {   // ctx зарезервовано (єдиний підпис з applyIntent); зараз відкату не потрібен
  try {
    if (!isObj(edit) || !KINDS.includes(edit.kind) || !isObj(edit.target)) return fail("bad-intent", "edit");
    if (!isV3(raw)) return fail(isObj(raw) && raw.version === 3 ? "no-flow" : "v1");
    if (NEEDS_FLOW.has(edit.kind) && !isStr(edit.flow) && !(edit.kind === "relabel" && isStr(edit.target.flow))) return fail("bad-intent", "flow");
    const out = clone(raw);
    return REVERTERS[edit.kind](out, edit);
  } catch {
    return fail("bad-intent");
  }
}

/**
 * Повертає прибране відкатом (`removed` з `revertEdit`) на місця: за індексами, зі зростанням; наявне — пропускає (ідемпотентно);
 * `shifted` зсуває знову (`was` → `now`) лише поки `pos` усе ще `was`. Нічого не кидає: на покручених даних повертає `raw` як є.
 */
export function reinstate(raw, removed) {
  try {
    if (!isV3(raw) || !isObj(removed)) return raw;
    const out = clone(raw);
    const asc = (l) => (Array.isArray(l) ? l.filter((x) => isObj(x) && Number.isInteger(x.at) && x.at >= 0 && isObj(x.raw)).sort((a, b) => a.at - b.at) : []);
    for (const { at, raw: f } of asc(removed.flows)) {
      if (isStr(f.id) && !out.flows.some((x) => isObj(x) && x.id === f.id)) out.flows.splice(Math.min(at, out.flows.length), 0, clone(f));
    }
    const host = isStr(removed.flow) && countFlows(out, removed.flow) === 1 ? locateFlow(out, { flowId: removed.flow }) : null;
    if (host) {
      if (!Array.isArray(host.nodes)) host.nodes = [];
      for (const { at, raw: n } of asc(removed.nodes)) {
        if (isStr(n.id) && !host.nodes.some((x) => isObj(x) && x.id === n.id)) host.nodes.splice(Math.min(at, host.nodes.length), 0, clone(n));
      }
      for (const { node, at, raw: s } of asc(removed.states)) {
        const hn = isStr(node) ? nodesOf(host).find((x) => isObj(x) && x.id === node) : null;
        if (!hn || !isStr(s.id)) continue;
        if (!Array.isArray(hn.states)) hn.states = [];
        if (!hn.states.some((x) => isObj(x) && x.id === s.id)) hn.states.splice(Math.min(at, hn.states.length), 0, clone(s));
      }
      // ребро повертаємо, лише якщо обидва кінці є у флоу (вузол, а для «вузол#стан» — і стан): агент міг прибрати вузол після відкату
      const hasEnd = (end) => {
        if (typeof end !== "string") return false;
        const hash = end.indexOf("#");
        const hn = nodesOf(host).find((x) => isObj(x) && x.id === (hash < 0 ? end : end.slice(0, hash)));
        return !!hn && (hash < 0 || (Array.isArray(hn.states) && hn.states.some((x) => isObj(x) && x.id === end.slice(hash + 1))));
      };
      if (!Array.isArray(host.edges)) host.edges = [];
      for (const { at, raw: e } of asc(removed.edges)) {
        if (hasEnd(e.from) && hasEnd(e.to) && !host.edges.some((x) => deq(x, e))) host.edges.splice(Math.min(at, host.edges.length), 0, clone(e));
      }
      for (const s of Array.isArray(removed.shifted) ? removed.shifted : []) {
        const hn = isObj(s) && isStr(s.node) ? nodesOf(host).find((x) => isObj(x) && x.id === s.node) : null;
        if (!hn || !isObj(s.now)) continue;
        const atWas = s.was === null ? hn.pos === undefined || hn.pos === null : posIs(hn.pos, s.was);
        if (atWas) hn.pos = { col: s.now.col, row: s.now.row };
      }
    }
    return out;
  } catch {
    return raw;
  }
}

// Види, чия ціль ІСНУЄ в файлі після правки (позначка «створено»). Значеннєві (`relabel`/`rename-flow`/`move-flow`/`redirect`) і `remove-*` сюди не входять.
const EXISTENCE_KINDS = new Set(["add-flow", "add-screen", "add-decision", "add-edge", "add-state", "extract", "anat"]);

// Значеннєві види: їхня «неприземленість» — зазвичай чужа зміна значення; осиротою вони стають лише коли ЦІЛІ нема взагалі.
const VALUE_KINDS = new Set(["relabel", "rename-flow", "move-flow", "redirect"]);

/** Цілі значеннєвого запису нема у `raw` (флоу, вузла, стану чи ребра, до якого він стосується). Недійсне посилання чи двозначність (дубль id) — НЕ «нема». */
function targetGone(raw, e) {
  const tg = isObj(e.target) ? e.target : {};
  if (e.kind === "rename-flow" || e.kind === "move-flow") return isStr(tg.flow) && flowOf(raw, tg.flow) === null;
  if (!isStr(e.flow)) return false;
  if (e.kind === "relabel") return relabelHolder(raw, e) === null;
  if (e.kind === "redirect") {
    const ref = tg.edge;
    if (!isObj(ref) || !isStr(ref.from) || !isStr(ref.to) || (tg.end !== "from" && tg.end !== "to") || !isObj(tg.to) || !isStr(tg.to.node)) return false;
    const f = flowOf(raw, e.flow);
    if (f === "dup") return false;
    if (f === null) return true;
    const el = norm(ref.el);
    // ребро досі в початковому вигляді → ціль жива; «після»-вигляд сюди не береться: такий запис уже приземлений (`landed`)
    return !edgesOf(f).some((x) => isObj(x) && x.from === ref.from && x.to === ref.to && (tg.end === "from" || el === "" || x.el === el));
  }
  return false;
}

// Види `remove-*`: «осирота», коли позначки `removing` у файлі нема, а ціль ЖИВА (мітку втрачено: повернення з історії, відкат агента).
const REMOVE_KINDS = new Set(["remove-node", "remove-edge", "remove-flow"]);

// Ціль `remove-*` жива в `raw` — ті самі пошуки (перший флоу з таким id, точний `el` ребра), що й у `landed`, тож `!landed && жива` ≡ «ціль є, позначки нема».
function removeTargetAlive(raw, e) {
  const tg = isObj(e.target) ? e.target : {};
  if (e.kind === "remove-flow") return isStr(tg.flow) && raw.flows.some((f) => isObj(f) && f.id === tg.flow);
  if (!isStr(e.flow)) return false;
  const f = raw.flows.find((x) => isObj(x) && x.id === e.flow);
  if (!f) return false;
  if (e.kind === "remove-edge") {
    const ref = tg.edge;
    return isObj(ref) && isStr(ref.from) && isStr(ref.to) && edgesOf(f).some((x) => isObj(x) && x.from === ref.from && x.to === ref.to && norm(x.el) === norm(ref.el));
  }
  if (!isStr(tg.node)) return false;
  const n = nodesOf(f).find((x) => isObj(x) && x.id === tg.node);
  if (!n) return false;
  if (tg.state === undefined || tg.state === null) return true;
  return isStr(tg.state) && (Array.isArray(n.states) ? n.states : []).some((x) => isObj(x) && x.id === tg.state);
}

/**
 * ЄДИНИЙ предикат «осирота» (ревʼю Т-Б5b): `pruneOrphans`, «Прибрати» контролера й лічильник панелі (Т-Б15, `orphansOf`) — це ОДНЕ й те саме правило.
 * Осирота = НЕ взятий (`!isTaken`: статус `new`, без відповіді агента) запис без позначки у файлі (`!landed`), коли:
 *  • існувального виду — завжди;
 *  • значеннєвого (`relabel`/`rename-flow`/`move-flow`/`redirect`) — лише коли цілі в `raw` більше нема (`targetGone`). Ціль є, а значення інше (агент змінив) —
 *    НЕ осирота (I-1): це окремий стан «перекрито» (`isOverridden`);
 *  • `remove-node`/`remove-edge`/`remove-flow` — коли ціль жива, а `removing` не стоїть (мітку втрачено): раніше такий запис не знімався ніколи.
 * `raw` не v3 → `false` для всього: довести відсутність позначки не можна (Поправки №8, M11). Не кидає: на покручених даних — `false` (не осирота).
 */
export function isOrphan(e, raw, list = []) {
  try {
    if (!isObj(e) || isTaken(e) || !isV3(raw)) return false;
    if (EXISTENCE_KINDS.has(e.kind)) return !landed(raw, e, list);
    if (VALUE_KINDS.has(e.kind)) return !landed(raw, e, list) && targetGone(raw, e);
    if (REMOVE_KINDS.has(e.kind)) return !landed(raw, e, list) && removeTargetAlive(raw, e);
    return false;
  } catch { return false; }
}

/** Записи-осироти журналу (`isOrphan` для кожного, `list` = увесь журнал для перекриттів). Не масив / покручений → `[]`. */
export function orphansOf(edits, raw) {
  if (!Array.isArray(edits)) return [];
  try {
    const list = Array.prototype.slice.call(edits);
    return list.filter((e) => isOrphan(e, raw, list));
  } catch { return []; }
}

/**
 * «Перекрито» (для Т-Б15): значеннєвий запис (`relabel`/`rename-flow`/`move-flow`/`redirect`), не взятий, значення НЕ приземлилось, а ціль ЖИВА — агент змінив
 * значення на інше. Це не осирота: «Прибрати» його не знімає. Не кидає.
 */
export function isOverridden(e, raw, list = []) {
  try {
    return isObj(e) && isV3(raw) && !isTaken(e) && VALUE_KINDS.has(e.kind) && !landed(raw, e, list) && !isOrphan(e, raw, list);
  } catch { return false; }
}

/**
 * Прибирає з журналу записи-осирот (`isOrphan`): НЕ взяті, без позначки у файлі; значеннєві — лише коли цілі нема; `remove-*` — коли ціль жива без `removing`.
 * `raw` не v3 (v1, побитий, `null`) → нічого не прибирає. Не кидає: на покручених записах (Proxy, геттери) лишає запис; не масив → `[]`.
 */
export function pruneOrphans(edits, raw) {
  if (!Array.isArray(edits)) return [];
  try {
    const list = Array.prototype.slice.call(edits);
    return list.filter((e) => !isOrphan(e, raw, list));
  } catch {
    try { return Array.prototype.slice.call(edits); } catch { return []; }
  }
}
