// Словник намірів редагування флоу — контракт між UI (видає наміри) і записом (applyIntent, Т-Б4a).
// Цей модуль — єдине джерело ФОРМИ намірів; семантика — у плані/спеці, перевірка значень — в applyIntent.
import { t as tr } from "./i18n.js";
import { readFlows } from "./flow-model.js";
import { placeCells } from "./flow-layout.js";
import { locateFlow } from "./flow-save.js";

/** op → {req: обовʼязкові поля, opt: необовʼязкові}; значення — лише імена. */
export const INTENTS = {
  "add-flow": { req: ["parent", "title"], opt: [] },
  // cell — відпускання стрілки в порожнечі: клітинка під курсором (без розсуву)
  "add-screen": { req: ["flow", "from", "side", "pageId", "name"], opt: ["state", "cell"] },
  "add-decision": { req: ["flow"], opt: ["from", "side", "cell"] },
  "add-edge": { req: ["flow", "from", "to", "fromSide", "toSide"], opt: [] },
  "add-state": { req: ["flow", "node", "name"], opt: [] },
  extract: { req: ["flow", "node", "title"], opt: [] },
  redirect: { req: ["flow", "edge", "end", "to"], opt: [] },
  relabel: { req: ["flow", "target", "field", "value"], opt: ["when"] },
  "rename-flow": { req: ["flow", "title"], opt: [] },
  // after — id сестри, ПІСЛЯ якої стоїть флоу; null — першим (єдина форма порядку)
  "move-flow": { req: ["flow", "parent", "after"], opt: [] },
  "remove-node": { req: ["flow", "node"], opt: ["state"] },
  "remove-edge": { req: ["flow", "edge"], opt: [] },
  "remove-flow": { req: ["flow"], opt: [] },
  "anat-add": { req: ["page", "layer", "text"], opt: [] },
  "anat-remove": { req: ["page", "layer", "text"], opt: [] },
  note: { req: ["flow", "text"], opt: ["node", "edge", "check"] },
  // expect — очікуване поточне значення (для скасування/повтору: розбіжність → changed)
  "edge-layout": { req: ["flow", "edge"], opt: ["route", "fromSide", "toSide", "expect"] },
  // moves: [{node: {id, kind, page?}, from: rawPos|null, to: {col, row}}] — розкладка вузлів як намір (Cmd+Z)
  "node-layout": { req: ["flow", "moves"], opt: [] },
};

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

// Шість символів [a-z0-9] з одного генератора; кожен виклик rnd дає наступний символ.
function slug(rnd) {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.min(ALPHABET.length - 1, Math.floor(rnd() * ALPHABET.length))];
  return s;
}

/** Нові id сутностей флоу; rnd підміняється в тестах для детермінованості. */
export function newIds(rnd = Math.random) {
  return {
    flow: "f-" + slug(rnd),
    node: "n-" + slug(rnd),
    edge: "e-" + slug(rnd),
    sub: "s-" + slug(rnd),
    state: "st-" + slug(rnd),
    dec: "d-" + slug(rnd),
  };
}

/* ═══ Т-Б4a: applyIntent — чиста зміна сирого `flow.json` ═══
   Жодного DOM і fetch. Працює над глибокою копією; змінює лише назване, решту (невідомі поля, `version`, чужі вузли, `pos`,
   дописане агентом) повертає як є. Результат — `{ok, raw, edit, focus}` або `{ok:false, reason, message?}`. */
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x !== "";
const clone = (x) => JSON.parse(JSON.stringify(x));
const SIDES = ["L", "R", "T", "B"];
const OPPOSITE = { L: "R", R: "L", T: "B", B: "T" };
const NAME_MAX = 200;      // назва/заголовок: `target` правки ≤ 4096 байт, а назва лягає і в нього
const TEXT_CAP = 2000;     // `edit.text` ≤ TEXT_MAX моделі правок

const fail = (reason, message) => (message === undefined ? { ok: false, reason } : { ok: false, reason, message });

/** Назва для людини з непорожнього рядка; обрізана; `null`, якщо порожня або задовга. */
const nameOf = (x) => {
  if (typeof x !== "string") return null;
  const v = x.trim();
  return v !== "" && v.length <= NAME_MAX ? v : null;
};
const cellOk = (c) => isObj(c) && Number.isInteger(c.col) && Number.isInteger(c.row);
/** `{node, state}` → форма; `null`, якщо не така. */
const endOk = (e) => isObj(e) && isStr(e.node) && (e.state === undefined || e.state === null || isStr(e.state));
const endRaw = (e) => (isStr(e.state) ? `${e.node}#${e.state}` : e.node);
const textOf = (s) => (s.length > TEXT_CAP ? s.slice(0, TEXT_CAP) : s);

/** Форма наміру проти `INTENTS` і значення полів. `null` — усе гаразд, інакше повідомлення. */
function badShape(intent) {
  const d = INTENTS[intent.op];
  for (const k of d.req) if (!Object.hasOwn(intent, k) || intent[k] === undefined) return `missing ${k}`;
  const op = intent.op;
  if (op !== "add-flow" && !isStr(intent.flow)) return "flow";
  if (op === "add-flow") {
    if (intent.parent !== null && !isStr(intent.parent)) return "parent";
    if (nameOf(intent.title) === null) return "title";
  }
  if (op === "add-screen") {
    if (!endOk(intent.from)) return "from";
    if (!SIDES.includes(intent.side)) return "side";
    if (intent.pageId === null) { if (nameOf(intent.name) === null) return "name"; } else if (!isStr(intent.pageId)) return "pageId";
    else if (intent.name !== null && intent.name !== undefined && nameOf(intent.name) === null) return "name";
    if (intent.state !== undefined && intent.state !== null && !isObj(intent.state)) return "state";
  }
  if (op === "add-decision") {
    if (intent.from !== undefined && !endOk(intent.from)) return "from";
    if (intent.side !== undefined && !SIDES.includes(intent.side)) return "side";
    const hasFrom = intent.from !== undefined;
    if (intent.cell !== undefined && !cellOk(intent.cell)) return "cell";
    if (intent.cell === undefined && !(hasFrom && intent.side !== undefined)) return "place";
  }
  if (op === "add-screen" && intent.cell !== undefined && !cellOk(intent.cell)) return "cell";
  if (op === "add-edge") {
    if (!endOk(intent.from) || !endOk(intent.to)) return "ends";
    if (!SIDES.includes(intent.fromSide) || !SIDES.includes(intent.toSide)) return "sides";
  }
  if (op === "add-state") {
    if (!isStr(intent.node)) return "node";
    if (nameOf(intent.name) === null) return "name";
  }
  return null;
}

/** Розібраний вузол за id; `null`, якщо його нема АБО у файлі кілька вузлів із таким id (читач лишив би один — двозначність). */
const nodeById = (parsedFlow, rawFlow, id) => {
  const hits = parsedFlow.nodes.filter((n) => n.id === id);
  const inFile = rawFlow.nodes.filter((n) => isObj(n) && n.id === id).length;
  return hits.length === 1 && inFile === 1 ? hits[0] : null;
};

/** Вставка клітинки — дослівно за `plusClick` прототипа v4. Повертає клітинку нового вузла й `shifted`; зсуви пишуться в сирі вузли флоу. */
function placeNew({ rawFlow, parsed, src, side, cell }) {
  const cells = placeCells(parsed);
  const shifted = new Map();            // id → {node, was, now}: один запис на вузол, `was` — вихідний, `now` — підсумковий
  const shiftWhere = (axis, pred) => {
    for (const pn of parsed.nodes) {
      const c = cells.get(pn.id);
      if (!c || !pred(c)) continue;
      const rn = rawFlow.nodes[pn.rawNode];
      const was = shifted.has(pn.id) ? shifted.get(pn.id).was : (isObj(rn.pos) ? clone(rn.pos) : null);
      const now = axis === "col" ? { col: c.col + 1, row: c.row } : { col: c.col, row: c.row + 1 };
      rn.pos = { ...now };               // явний `pos` і тим, що були без нього
      cells.set(pn.id, now);
      shifted.set(pn.id, { node: pn.id, was, now: { ...now } });
    }
  };
  const taken = (col, row) => [...cells.values()].some((c) => c.col === col && c.row === row);
  const freeCell = (col, row) => { while (taken(col, row)) row += 1; return { col, row }; };
  let pos;
  if (cell) {
    pos = freeCell(Math.max(0, cell.col), Math.max(0, cell.row));         // відпускання стрілки в порожнечі: без розсуву
  } else {
    const S = cells.get(src.id);
    const d = { R: [1, 0], L: [-1, 0], T: [0, -1], B: [0, 1] }[side];
    let target = { col: S.col + d[0], row: S.row + d[1] };
    if (target.col < 0) { shiftWhere("col", () => true); target.col = 0; }  // край: усі верхні вузли на +1, джерело теж
    if (target.row < 0) { shiftWhere("row", () => true); target.row = 0; }
    const S2 = cells.get(src.id);
    if (side === "R" || side === "L") {
      target = { col: side === "R" ? S2.col + 1 : S2.col - 1, row: S2.row };
      if (target.col < 0) target.col = 0;
      if (taken(target.col, target.row)) {
        const at = side === "R" ? target.col : S2.col;                     // розсув колонок лише для R/L
        shiftWhere("col", (c) => c.col >= at);
        pos = { col: at, row: S2.row };
      } else pos = target;
    } else {
      pos = freeCell(target.col, target.row);                              // T/B: без розсуву, перша вільна клітинка
    }
  }
  return { pos, shifted: [...shifted.values()] };
}

/** Імʼя вузла для підписів у тексті правки: власний підпис, назва сторінки, інакше id. */
const labelOfNode = (n, pages) => n?.label || pages.find((p) => p.id === n?.page)?.name || n?.id || "";

/**
 * @returns {ok:true, raw, edit:{kind,flow,target,text,prev}, focus?:{type:'node'|'edge'|'flow', id}} | {ok:false, reason, message?}
 * reason: v1 | no-flow | no-node | no-state | id-clash | bad-intent
 * ctx: { pages — відкривні сторінки ітерації, ids — newIds (контролер генерує раз на намір), t — переклад для `edit.text` }
 */
export function applyIntent(raw, intent, ctx) {
  if (!isObj(intent) || typeof intent.op !== "string" || !Object.hasOwn(INTENTS, intent.op)) return fail("bad-intent", "op");
  const c = isObj(ctx) ? ctx : {};
  const bad = badShape(intent);
  if (bad !== null) return fail("bad-intent", bad);
  if (raw === null || raw === undefined) {
    if (intent.op !== "add-flow") return fail("no-flow");
  } else if (!(isObj(raw) && raw.version === 3 && Array.isArray(raw.flows))) return fail("v1");
  if (!["add-flow", "add-screen", "add-decision", "add-edge", "add-state"].includes(intent.op)) return fail("bad-intent", "op");
  const ids = isObj(c.ids) ? c.ids : {};
  const pages = Array.isArray(c.pages) ? c.pages : [];
  const T = typeof c.t === "function" ? c.t : tr;
  const idKey = { "add-flow": "flow", "add-screen": "node", "add-decision": "dec", "add-state": "state" }[intent.op];
  if (idKey && !isStr(ids[idKey])) return fail("bad-intent", "ids");

  const out = raw === null || raw === undefined ? { version: 3, flows: [] } : clone(raw);
  const before = raw === null || raw === undefined ? [] : readFlows(raw, pages).problems;

  let result;
  if (intent.op === "add-flow") {
    if (out.flows.some((f) => isObj(f) && f.id === ids.flow)) return fail("id-clash");
    if (intent.parent !== null && !locateFlow(out, { flowId: intent.parent })) return fail("no-flow");
    const title = nameOf(intent.title);
    const flow = { id: ids.flow, title, draft: true, ...(intent.parent === null ? {} : { parent: intent.parent }),
      nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 1 } }, { id: "end", kind: "end", pos: { col: 1, row: 1 } }], edges: [] };
    out.flows.push(flow);
    result = { edit: { kind: "add-flow", flow: intent.parent ?? "", target: { flow: ids.flow }, text: T("feTextAddFlow", title), prev: null },
      focus: { type: "flow", id: ids.flow } };
  } else {
    const rawFlow = locateFlow(out, { flowId: intent.flow });
    if (!rawFlow || !Array.isArray(rawFlow.nodes)) return fail("no-flow");
    if (!Array.isArray(rawFlow.edges)) rawFlow.edges = rawFlow.edges === undefined ? [] : rawFlow.edges;
    if (!Array.isArray(rawFlow.edges)) return fail("no-flow");
    const parsed = readFlows(out, pages).flows.find((f) => f.id === intent.flow);
    if (!parsed) return fail("no-flow");
    // кінець «вузол[#стан]» має існувати: ребро й джерело вставки
    const endCheck = (e) => {
      const n = nodeById(parsed, rawFlow, e.node);
      if (!n) return fail("no-node");
      if (isStr(e.state) && !n.states.some((x) => x.id === e.state)) return fail("no-state");
      return n;
    };
    const dupEdge = (from, to) => rawFlow.edges.some((e) => isObj(e) && e.from === from && e.to === to);
    if (intent.op === "add-edge") {
      const a = endCheck(intent.from); if (a.ok === false) return a;
      const b = endCheck(intent.to); if (b.ok === false) return b;
      const from = endRaw(intent.from), to = endRaw(intent.to);
      if (from === to) return fail("bad-intent", "self");
      if (dupEdge(from, to)) return fail("bad-intent", "duplicate-edge");
      const edge = { from, to, ...(a.kind === "decision" && !isStr(intent.from.state) ? { kind: "branch" } : {}), draft: true, fromSide: intent.fromSide, toSide: intent.toSide };
      rawFlow.edges.push(edge);
      result = { edit: { kind: "add-edge", flow: intent.flow, target: { edge: { from, to } },
        text: T("feTextAddEdge", labelOfNode(a, pages), labelOfNode(b, pages)), prev: null }, edgeIndex: rawFlow.edges.length - 1 };
    } else if (intent.op === "add-state") {
      const n = nodeById(parsed, rawFlow, intent.node);
      if (!n) return fail("no-node");
      if (n.kind !== "screen") return fail("bad-intent", "not-screen");
      const rn = rawFlow.nodes[n.rawNode];
      if (rn.states !== undefined && rn.states !== null && !Array.isArray(rn.states)) return fail("bad-intent", "states");
      if ((rn.states ?? []).some((x) => isObj(x) && x.id === ids.state)) return fail("id-clash");
      const name = nameOf(intent.name);
      rn.states = [...(rn.states ?? []), { id: ids.state, label: name, draft: true }];
      const to = `${n.id}#${ids.state}`;
      rawFlow.edges.push({ from: n.id, to, kind: "when", when: "", draft: true });
      result = { edit: { kind: "add-state", flow: intent.flow, target: { node: n.id, state: ids.state, edge: { from: n.id, to } },
        text: T("feTextAddState", name, labelOfNode(n, pages)), prev: null }, edgeIndex: rawFlow.edges.length - 1 };
    } else {
      // add-screen / add-decision: новий вузол + (за наявності джерела) ребро; клітинка за правилом вставки
      const isScreen = intent.op === "add-screen";
      const newId = isScreen ? ids.node : ids.dec;
      if (rawFlow.nodes.some((n) => isObj(n) && n.id === newId)) return fail("id-clash");
      let src = null;
      if (intent.from !== undefined) { src = endCheck(intent.from); if (src.ok === false) return src; }
      const { pos, shifted } = placeNew({ rawFlow, parsed, src, side: intent.side, cell: intent.cell });
      let node, name = null;                  // name — назва екрана без сторінки (лягає в target.name)
      let shown = "";                         // підпис екрана для тексту правки
      if (isScreen) {
        const hasPage = intent.pageId !== null;
        name = hasPage ? null : nameOf(intent.name);
        node = hasPage ? { id: newId, page: intent.pageId, ...(isObj(intent.state) ? { state: intent.state } : {}), pos, draft: true }
          : { id: newId, label: name, pos, draft: true };
        shown = hasPage ? (pages.find((p) => p.id === intent.pageId)?.name ?? intent.pageId) : name;
      } else node = { id: newId, kind: "decision", label: "?", pos, draft: true };
      rawFlow.nodes.push(node);
      let target = { node: newId }, edgeFrom = null;
      if (src) {
        const from = endRaw(intent.from);
        edgeFrom = from;
        const edge = { from, to: newId, ...(src.kind === "decision" && !isStr(intent.from.state) ? { kind: "branch" } : {}), draft: true };
        if (intent.side !== undefined) edge.fromSide = intent.side;
        if (!intent.cell && intent.side !== undefined) edge.toSide = OPPOSITE[intent.side];
        rawFlow.edges.push(edge);
        target = { node: newId, edge: { from, to: newId } };
      }
      if (isScreen) { target.page = intent.pageId; target.name = name; }
      const text = isScreen ? T("feTextAddScreen", shown) : T("feTextAddDecision", src ? labelOfNode(src, pages) : "");
      result = { edit: { kind: intent.op, flow: intent.flow, target, text, prev: { shifted } },
        ...(edgeFrom !== null ? { edgeIndex: rawFlow.edges.length - 1 } : { focus: { type: "node", id: newId } }) };
    }
    // страховка: не пишемо те, що читач відхилить (дубль кадру, невідома сторінка, самопосилання)
    result.rawFlowId = intent.flow;
  }
  const after = readFlows(out, pages);
  const known = [...before];
  for (const p of after.problems) {
    const i = known.indexOf(p);
    if (i < 0) return fail("bad-intent", p);
    known.splice(i, 1);
  }
  let focus = result.focus;
  if (result.edgeIndex !== undefined) {
    const pf = after.flows.find((f) => f.id === result.rawFlowId);
    const id = pf ? pf.edges.findIndex((e) => e.rawEdge === result.edgeIndex) : -1;
    if (id >= 0) focus = { type: "edge", id };
  }
  result.edit.text = textOf(result.edit.text);
  return { ok: true, raw: out, edit: result.edit, ...(focus ? { focus } : {}) };
}
