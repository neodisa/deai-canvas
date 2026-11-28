// Словник намірів редагування флоу — контракт між UI (видає наміри) і записом (applyIntent, Т-Б4a).
// Цей модуль — єдине джерело ФОРМИ намірів; семантика — у плані/спеці, перевірка значень — в applyIntent.
import { t as tr } from "./i18n.js";
import { readFlows, shotKey, ANAT_LAYERS } from "./flow-model.js";
import { JSON_MAX, PREV_MAX, FLOW_MAX, TEXT_MAX, anyLoneSurrogate } from "./flow-edits-model.js";
import { placeCells } from "./flow-layout.js";
import { locateFlow, locateNode, locateEdge } from "./flow-save.js";

/** op → {req: обовʼязкові поля, opt: необовʼязкові}; значення — лише імена. */
export const INTENTS = {
  "add-flow": { req: ["parent", "title"], opt: [] },
  // cell — відпускання стрілки в порожнечі: клітинка під курсором (без розсуву)
  "add-screen": { req: ["flow", "pageId", "name"], opt: ["from", "side", "state", "cell"] },   // D8: без `from` — вільне розміщення в `cell` (лише вузол-чернетка, ребра немає)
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
const ANAT_TEXT_MAX = 200;   // дзеркало ліміту пункту анатомії в читачі (`flow-model.js`)
const LAYOUT_FIELDS = ["route", "fromSide", "toSide"];
const ROUTE_VALUES = ["elbow", "curve", "straight"];
const MOVES_MAX = 2000;
const NAME_MAX = 200;      // назва/заголовок: `target` правки ≤ 4096 байт, а назва лягає і в нього
const TEXT_CAP = 2000;     // `edit.text` ≤ TEXT_MAX моделі правок

const fail = (reason, message) => (message === undefined ? { ok: false, reason } : { ok: false, reason, message });

/** Назва для людини з непорожнього рядка; обрізана; `null`, якщо порожня або задовга. */
const nameOf = (x) => {
  if (typeof x !== "string") return null;
  const v = x.trim();
  return v !== "" && v.length <= NAME_MAX ? v : null;
};
const CELL_MAX = 10000;    // клітинка полотна: ціле 0..10000 (далі — сміття, а не розкладка)
const cellInt = (x) => Number.isInteger(x) && x >= 0 && x <= CELL_MAX;
const cellOk = (c) => isObj(c) && cellInt(c.col) && cellInt(c.row);
const ID_RE = /^[A-Za-z0-9_-]+$/;       // id нових сутностей: без `#` (роздільник стану), `__proto__` тощо
const bytesOf = (v) => { try { return new TextEncoder().encode(JSON.stringify(v)).length; } catch { return Infinity; } };
/** `{node, state}` → форма; `null`, якщо не така. */
const endOk = (e) => isObj(e) && isStr(e.node) && (e.state === undefined || e.state === null || isStr(e.state));
const endRaw = (e) => (isStr(e.state) ? `${e.node}#${e.state}` : e.node);
/** Обрізання за кодовими точками: `TEXT_CAP` — у одиницях UTF-16 (як `newEdit`), але сурогатну пару не розрізаємо (інакше лишиться одинокий сурогат). */
const textOf = (s) => {
  if (s.length <= TEXT_CAP) return s;
  let out = "", len = 0;
  for (const ch of s) {
    if (len + ch.length > TEXT_CAP) break;
    out += ch; len += ch.length;
  }
  return out;
};

/** Форма наміру проти `INTENTS` і значення полів. `null` — усе гаразд, інакше повідомлення. */
function badShape(intent) {
  const d = INTENTS[intent.op];
  for (const k of d.req) if (!Object.hasOwn(intent, k) || intent[k] === undefined) return `missing ${k}`;
  const op = intent.op;
  if (op !== "add-flow" && op !== "anat-add" && op !== "anat-remove" && !isStr(intent.flow)) return "flow";
  if (op === "add-flow") {
    if (intent.parent !== null && !isStr(intent.parent)) return "parent";
    if (nameOf(intent.title) === null) return "title";
  }
  if (op === "add-screen") {
    if (intent.from !== undefined && !endOk(intent.from)) return "from";
    if (intent.side !== undefined && !SIDES.includes(intent.side)) return "side";
    if ((intent.from === undefined) !== (intent.side === undefined)) return intent.from === undefined ? "from" : "side";      // `from` і `side` — разом або жодного
    if (intent.from === undefined && intent.cell === undefined) return "cell";                                                  // без `from` — лише вільне розміщення: `cell` обовʼязкова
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
  /* ── Т-Б4b ── */
  if (op === "extract") {
    if (!isStr(intent.node)) return "node";
    if (nameOf(intent.title) === null) return "title";
  }
  if (op === "redirect") {
    if (!edgeRefOk(intent.edge)) return "edge";
    if (intent.end !== "from" && intent.end !== "to") return "end";
    if (!endOk(intent.to)) return "to";
  }
  if (op === "relabel") {
    const t = intent.target;
    if (!isObj(t)) return "target";
    const forms = [isObj(t.edge), isStr(t.node) || isStr(t.state), isStr(t.flow)].filter(Boolean).length;
    if (forms !== 1) return "target";
    if (isObj(t.edge) && !edgeRefOk(t.edge)) return "target";
    if (isStr(t.state) && !isStr(t.node)) return "target";                 // стан без вузла — id станів унікальні лише в межах вузла
    if (!["label", "when", "kind"].includes(intent.field)) return "field";   // поля `question` немає: текст рішення — його `label`
    if (typeof intent.value !== "string") return "value";
    if (intent.when !== undefined && intent.when !== null && typeof intent.when !== "string") return "when";
  }
  if (op === "rename-flow" && nameOf(intent.title) === null) return "title";
  if (op === "move-flow") {
    if (intent.parent !== null && !isStr(intent.parent)) return "parent";
    if (intent.after !== null && !isStr(intent.after)) return "after";
  }
  if (op === "remove-node") {
    if (!isStr(intent.node)) return "node";
    if (intent.state !== undefined && intent.state !== null && !isStr(intent.state)) return "state";
  }
  if (op === "remove-edge" && !edgeRefOk(intent.edge)) return "edge";
  if (op === "anat-add" || op === "anat-remove") {
    if (!isStr(intent.page)) return "page";
    if (!ANAT_LAYERS.has(intent.layer)) return "layer";
    if (typeof intent.text !== "string" || intent.text.trim() === "" || intent.text.trim().length > ANAT_TEXT_MAX) return "text";
  }
  if (op === "note") {
    if (typeof intent.text !== "string" || intent.text.trim() === "" || intent.text.trim().length > TEXT_CAP) return "text";
    if (intent.node !== undefined && !isStr(intent.node)) return "node";
    if (intent.edge !== undefined && !edgeRefOk(intent.edge)) return "edge";
    if (intent.node !== undefined && intent.edge !== undefined) return "target";
    if (intent.check !== undefined && !(isObj(intent.check) && isStr(intent.check.code)
      && (intent.check.ref === undefined || intent.check.ref === null || typeof intent.check.ref === "string"))) return "check";
  }
  if (op === "edge-layout") {
    if (!edgeRefOk(intent.edge)) return "edge";
    const named = LAYOUT_FIELDS.filter((k) => intent[k] !== undefined);
    if (named.length === 0) return "empty";
    for (const k of named) if (intent[k] !== null && !(k === "route" ? ROUTE_VALUES : SIDES).includes(intent[k])) return k;
    if (intent.expect !== undefined) {
      if (!isObj(intent.expect)) return "expect";
      for (const [k, v] of Object.entries(intent.expect)) if (!LAYOUT_FIELDS.includes(k) || (v !== null && typeof v !== "string")) return "expect";
    }
  }
  if (op === "node-layout") {
    if (!Array.isArray(intent.moves) || intent.moves.length === 0 || intent.moves.length > MOVES_MAX) return "moves";
    const seen = new Set();
    for (const m of intent.moves) {
      if (!isObj(m) || !isObj(m.node) || !isStr(m.node.id) || seen.has(m.node.id)) return "moves";
      seen.add(m.node.id);
      if (m.node.kind !== undefined && m.node.kind !== null && typeof m.node.kind !== "string") return "moves";
      if (!(m.from === null || (isObj(m.from) && Number.isInteger(m.from.col) && Number.isInteger(m.from.row)))) return "moves";
      if (!(m.to === null || cellOk(m.to))) return "moves";
    }
  }
  return null;
}

/** Ребро-посилання з боку UI: `{from, to, el?, rawEdge?}`; `from`/`to` — сирі рядки (можливо з `#станом`). */
const edgeRefOk = (r) => isObj(r) && isStr(r.from) && isStr(r.to);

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
      // «захист у глибину»: другого зсуву того самого вузла в межах одного наміру зараз не буває (після краєвого зсуву цільова клітинка вільна),
      // але `was` лишається вихідним, а не проміжним, навіть якщо правило колись зміниться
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
    // відпускання стрілки в порожнечі: без розсуву; `Math.max` — захист у глибину (відʼємну клітинку `badShape` уже відхилив)
    pos = freeCell(Math.max(0, cell.col), Math.max(0, cell.row));
  } else {
    const S = cells.get(src.id);
    const d = { R: [1, 0], L: [-1, 0], T: [0, -1], B: [0, 1] }[side];
    let target = { col: S.col + d[0], row: S.row + d[1] };
    // край: усі верхні вузли на +1, джерело теж. Для `col` це лише захист у глибину: гілка R/L нижче й так бачить зайняту клітинку джерела й зсуває
    // ті самі вузли (результат і `prev.shifted` однакові); для `row` (T) — суттєве, іншого зсуву рядків нема
    if (target.col < 0) { shiftWhere("col", () => true); target.col = 0; }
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
 * @returns {ok:true, raw, edit:{kind,flow,target,text,prev}|null, inverse?, focus?:{type:'node'|'edge'|'flow', id}} | {ok:false, reason, message?, node?}
 *   `edit === null` — лише розкладка (`node-layout`/`edge-layout`): журналу немає, `inverse` — зворотний намір для Cmd+Z.
 * reason: v1 | no-flow | no-node | no-edge | no-state | id-clash | dup-screen (+ `node`) | dup-edge | too-large | changed | no-change | cycle | bad-intent
 *   (`blocked` — лише відкат, `revertEdit`)
 * ctx: { pages — відкривні сторінки ітерації, ids — newIds (контролер генерує раз на намір), t — переклад для `edit.text` }
 */
export function applyIntent(raw, intent, ctx) {
  // зміна `flow.json` власника не має права кидати: будь-який виняток (геттер, Proxy, BigInt, цикл у чужих полях) — відмова `bad-intent`
  try { return applyIntentUnsafe(raw, intent, ctx); } catch { return fail("bad-intent"); }
}

function applyIntentUnsafe(raw, intent, ctx) {
  if (!isObj(intent) || typeof intent.op !== "string" || !Object.hasOwn(INTENTS, intent.op)) return fail("bad-intent", "op");
  const c = isObj(ctx) ? ctx : {};
  if (anyLoneSurrogate(intent)) return fail("bad-intent", "text");     // одинокий сурогат не кодується в UTF-8: ні в `flow.json`, ні в журнал
  const bad = badShape(intent);
  if (bad !== null) return fail("bad-intent", bad);
  const isLayout = intent.op === "edge-layout" || intent.op === "node-layout";
  if (raw === null || raw === undefined) {
    if (intent.op !== "add-flow") return fail("no-flow");
  } else if (isLayout) {
    // розкладка (`pos`/`route`/сторони) дозволена й на v1: вона не додає `draft`/`removing` і версії не міняє
    if (!isObj(raw)) return fail("v1");
    if (!Array.isArray(raw.flows)) return fail(raw.version === 3 ? "no-flow" : "v1");
  } else if (!(isObj(raw) && raw.version === 3)) return fail("v1");
  else if (!Array.isArray(raw.flows)) return fail("no-flow");        // v3 із зламаним `flows` — не «старий формат», а файл без флоу
  const ids = isObj(c.ids) ? c.ids : {};
  const pages = Array.isArray(c.pages) ? c.pages : [];
  const T = typeof c.t === "function" ? c.t : tr;
  const idKeys = { "add-flow": ["flow"], "add-screen": ["node"], "add-decision": ["dec"], "add-state": ["state"], extract: ["flow", "sub"] }[intent.op] ?? [];
  for (const k of idKeys) if (!isStr(ids[k])) return fail("bad-intent", "ids");
  for (const v of Object.values(ids)) if (typeof v !== "string" || !ID_RE.test(v)) return fail("bad-intent", "ids");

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
  } else if (intent.op === "anat-add" || intent.op === "anat-remove") {
    result = opAnat({ out, intent, pages, T });
    if (result.ok === false) return result;
  } else {
    // флоу — за розібраним читачем (для смуги v1 без id це `synth` + індекс), у сирому файлі — рівно один
    const parsed = readFlows(out, pages).flows.find((f) => f.id === intent.flow);
    if (!parsed) return fail("no-flow");
    const flowRef = { flowId: parsed.id, rawFlow: parsed.rawFlow, synth: parsed.synth };
    const rawFlow = locateFlow(out, flowRef);
    if (!rawFlow || !Array.isArray(rawFlow.nodes)) return fail("no-flow");
    if (!Array.isArray(rawFlow.edges)) rawFlow.edges = rawFlow.edges === undefined ? [] : rawFlow.edges;
    if (!Array.isArray(rawFlow.edges)) return fail("no-flow");
    // кінець «вузол[#стан]» має існувати: ребро й джерело вставки
    const endCheck = (e) => {
      const n = nodeById(parsed, rawFlow, e.node);
      if (!n) return fail("no-node");
      if (isStr(e.state) && !n.states.some((x) => x.id === e.state)) return fail("no-state");
      return n;
    };
    // дубль — лише ребро без `el` і не «прибране»: ребро з `el` — перехід за кнопкою, паралельне без `el` — інший перехід
    const dupEdge = (from, to) => rawFlow.edges.some((e) => isObj(e) && e.from === from && e.to === to && (e.el === undefined || e.el === null || e.el === "") && e.removing !== true);
    if (intent.op === "add-edge") {
      const a = endCheck(intent.from); if (a.ok === false) return a;
      const b = endCheck(intent.to); if (b.ok === false) return b;
      const from = endRaw(intent.from), to = endRaw(intent.to);
      if (from === to) return fail("bad-intent", "self");
      if (dupEdge(from, to)) return fail("dup-edge");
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
    } else if (OPS_4B.has(intent.op)) {
      result = OPS_4B.get(intent.op)({ out, rawFlow, parsed, flowRef, intent, ids, pages, T, endCheck });
      if (result.ok === false) return result;
    } else {
      // add-screen / add-decision: новий вузол + (за наявності джерела) ребро; клітинка за правилом вставки
      const isScreen = intent.op === "add-screen";
      const newId = isScreen ? ids.node : ids.dec;
      if (rawFlow.nodes.some((n) => isObj(n) && n.id === newId)) return fail("id-clash");
      let src = null;
      if (intent.from !== undefined) { src = endCheck(intent.from); if (src.ok === false) return src; }
      // параметри кадру — власна копія (не аліас вхідного наміру); циклічне/нескінченне → bad-intent, завелике → too-large
      let state = null;
      if (isScreen && isObj(intent.state)) {
        try { state = clone(intent.state); } catch { return fail("bad-intent", "state"); }
        if (bytesOf(state) > JSON_MAX) return fail("too-large");
      }
      // кадр (сторінка + стан) уже є вузлом цього флоу: новий екран його б не створив — UI веде такий вибір у `add-edge` до наявного вузла
      if (isScreen && intent.pageId !== null) {
        let key = null;
        try { key = shotKey(intent.pageId, state); } catch { /* недійсний стан: далі скаже читач (bad-intent) */ }
        const hit = key === null ? null : parsed.nodes.find((n) => n.kind === "screen" && n.key === key);
        if (hit) return { ...fail("dup-screen"), node: hit.id };
      }
      const { pos, shifted } = placeNew({ rawFlow, parsed, src, side: intent.side, cell: intent.cell });
      let node, name = null;                  // name — назва екрана без сторінки (лягає в target.name)
      let shown = "";                         // підпис екрана для тексту правки
      if (isScreen) {
        const hasPage = intent.pageId !== null;
        name = hasPage ? null : nameOf(intent.name);
        node = hasPage ? { id: newId, page: intent.pageId, ...(state ? { state } : {}), pos, draft: true }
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
    result.rawFlowId = intent.flow;
  }
  // страховка: не пишемо те, що читач відхилить (невідома сторінка, самопосилання, нова проблема файла); раніші проблеми не заважають
  const after = readFlows(out, pages);
  const known = [...before];
  for (const p of after.problems) {
    const i = known.indexOf(p);
    if (i < 0) return fail("bad-intent", p);
    known.splice(i, 1);
  }
  if (result.edit === null) return { ok: true, raw: out, edit: null, ...(result.inverse ? { inverse: result.inverse } : {}) };   // розкладка: журналу немає
  let focus = result.focus;
  if (result.edgeIndex !== undefined) {
    const pf = after.flows.find((f) => f.id === result.rawFlowId);
    const id = pf ? pf.edges.findIndex((e) => e.rawEdge === result.edgeIndex) : -1;
    if (id >= 0) focus = { type: "edge", id };
  }
  result.edit.text = textOf(result.edit.text);
  // єдина перевірка правки перед записом у журнал: рівно ті межі, що й у `newEdit` (мітки/назви/id беруться з ФАЙЛА агента — вони можуть бути завеликі чи з одиноким сурогатом)
  const problem = editProblem(result.edit);
  if (problem !== null) return fail(problem);
  return { ok: true, raw: out, edit: result.edit, ...(focus ? { focus } : {}) };
}

/** Правка, яку віддає `applyIntent`, має пройти `newEdit` (ті самі ліміти й одинокі сурогати): `too-large` | `bad-intent` | `null` (усе гаразд). */
function editProblem(edit) {
  if (typeof edit.flow === "string" && edit.flow.length > FLOW_MAX) return "too-large";
  if (typeof edit.text === "string" && edit.text.length > TEXT_MAX) return "too-large";
  if (bytesOf(edit.target) > JSON_MAX || (edit.prev !== null && edit.prev !== undefined && bytesOf(edit.prev) > PREV_MAX)) return "too-large";
  if (anyLoneSurrogate(edit)) return "bad-intent";
  return null;
}

/* ═══ Т-Б4b: наміри зміни, видалення, анатомії, нотатки, розкладки, «У підфлоу» ═══
   Кожна функція отримує `env = {out, rawFlow, parsed, flowRef, intent, ids, pages, T, endCheck}` і повертає `{edit, focus?, edgeIndex?, inverse?}`
   або `{ok:false, reason}`. Правило те саме: змінюється лише назване; `prev` — рівно те, що потрібне відкату (Т-Б4c). */
const normEl = (v) => (v === undefined || v === null ? "" : v);
const normPar = (p) => (typeof p === "string" && p !== "" ? p : null);
/** Підпис кінця ребра («вузол[#стан]») для тексту правки. */
const refLabel = (env, rawRef) => {
  const { parsed, pages } = env;
  const n = parsed.nodes.find((x) => x.id === rawRef) ?? parsed.nodes.find((x) => typeof rawRef === "string" && rawRef.startsWith(x.id + "#"));
  return n ? labelOfNode(n, pages) : String(rawRef);
};
/** Ребро за посиланням UI: флоу — з наміру (не з посилання), решта — `locateEdge` (`kind` ігнорується). */
const edgeOf = (env, ref) => locateEdge(env.out, { ...env.flowRef, rawEdge: ref.rawEdge, from: ref.from, to: ref.to, el: ref.el });
/** Ідентичність ребра для `target`: лише `{from, to, el?}` (агент не знає індексів). */
const edgeId = (e) => ({ from: e.from, to: e.to, ...(normEl(e.el) !== "" ? { el: e.el } : {}) });
const edgeWhat = (env, e) => `${refLabel(env, e.from)} → ${refLabel(env, e.to)}`;
/** Лише названі ключі з примітивними значеннями: зворотний намір не несе чужих/циклічних/BigInt-полів посилання UI. */
const pick = (o, keys) => {
  const out = {};
  for (const k of keys) {
    const v = o[k];
    if (v === null || ["string", "number", "boolean"].includes(typeof v)) out[k] = v;
  }
  return out;
};
const EDGE_REF_KEYS = ["rawFlow", "rawEdge", "flowId", "synth", "from", "to", "el"];
const NODE_REF_KEYS = ["id", "kind", "page"];
const rawVal = (v) => (v === undefined ? null : clone(v));       // сире значення для `prev`; `null` — ключа не було (відкат його ВИДАЛИТЬ)

function opExtract(env) {
  const { out, rawFlow, parsed, intent, ids, pages, T } = env;
  const n = nodeById(parsed, rawFlow, intent.node);
  if (!n) return fail("no-node");
  if (n.kind !== "screen") return fail("bad-intent", "not-screen");
  if (out.flows.some((f) => isObj(f) && f.id === ids.flow)) return fail("id-clash");
  if (rawFlow.nodes.some((x) => isObj(x) && x.id === ids.sub)) return fail("id-clash");
  const title = nameOf(intent.title);
  const nodeIndex = n.rawNode, rn = rawFlow.nodes[nodeIndex];
  const cell = placeCells(parsed).get(n.id) ?? { col: 0, row: 0 };
  const byRaw = new Map(parsed.edges.map((pe) => [pe.rawEdge, pe]));
  const prevEdges = [], parentEdges = [], subEdges = [{ from: "start", to: n.id }];
  let toEnd = false;
  rawFlow.edges.forEach((e, j) => {
    const pe = byRaw.get(j);
    if (!pe) { parentEdges.push(e); return; }                          // ребро, якого читач не бачить, не чіпаємо
    const fi = pe.from === n.id, ti = pe.to === n.id;
    if (fi && ti) { prevEdges.push({ index: j, before: clone(e) }); subEdges.push(clone(e)); return; }          // усередині → у новий флоу
    if (fi) {                                                          // назовні: джерелом стає блок, `el`/`gesture` посилались на екран — знімаємо
      prevEdges.push({ index: j, before: clone(e) });
      const ne = { ...e, from: ids.sub }; delete ne.el; delete ne.gesture;
      parentEdges.push(ne);
      if (!toEnd) { subEdges.push({ from: n.id, to: "end" }); toEnd = true; }
    } else if (ti) { prevEdges.push({ index: j, before: clone(e) }); parentEdges.push({ ...e, to: ids.sub }); }  // ззовні всередину → у блок
    else parentEdges.push(e);
  });
  const pathBefore = Array.isArray(rawFlow.path) ? clone(rawFlow.path) : null;
  const onPath = pathBefore !== null && pathBefore.includes(n.id);
  const prev = { node: clone(rn), nodeIndex, edges: prevEdges, path: pathBefore };
  rawFlow.edges = parentEdges;
  rawFlow.nodes[nodeIndex] = { id: ids.sub, kind: "sub", flow: ids.flow, pos: { col: cell.col, row: cell.row }, draft: true };
  if (onPath) rawFlow.path = pathBefore.map((x) => (x === n.id ? ids.sub : x));
  out.flows.push({ id: ids.flow, title, parent: intent.flow, draft: true,
    nodes: [{ id: "start", kind: "start", pos: { col: 0, row: 0 } }, { ...clone(rn), pos: { col: 1, row: 0 } }, { id: "end", kind: "end", pos: { col: 2, row: 0 } }],
    edges: subEdges, ...(onPath ? { path: ["start", n.id, "end"] } : {}) });
  return { edit: { kind: "extract", flow: intent.flow, target: { node: n.id, flow: ids.flow, sub: ids.sub }, text: T("feTextExtract", title, labelOfNode(n, pages)), prev },
    focus: { type: "node", id: ids.sub } };
}

function opRedirect(env) {
  const { rawFlow, parsed, intent, T, endCheck } = env;
  const hit = edgeOf(env, intent.edge);
  if (!hit) return fail("no-edge");
  const e = hit.edge;
  const pe = parsed.edges.find((x) => x.rawEdge === hit.index);
  if (!pe) return fail("no-edge");                                      // читач ребра не бачить — не перепідключаємо навмання
  const n = endCheck(intent.to); if (n.ok === false) return n;
  const nr = endRaw(intent.to);
  const end = intent.end;
  if (nr === (end === "from" ? e.from : e.to)) return fail("no-change");                // те саме місце: нічого не змінилось (не помилка наміру)
  if (nr === (end === "from" ? e.to : e.from)) return fail("bad-intent", "self");
  const el = end === "from" ? "" : normEl(e.el);
  const f2 = end === "from" ? nr : e.from, t2 = end === "from" ? e.to : nr;
  if (rawFlow.edges.some((x, i) => i !== hit.index && isObj(x) && x.from === f2 && x.to === t2 && normEl(x.el) === el && x.removing !== true)) return fail("dup-edge");
  const prev = end === "from"
    ? { node: pe.from, state: pe.fromState ?? null, el: rawVal(e.el), gesture: rawVal(e.gesture) }
    : { node: pe.to, state: pe.toState ?? null };
  const target = { edge: edgeId(e), end, to: { node: intent.to.node, state: isStr(intent.to.state) ? intent.to.state : null } };
  const was = { from: e.from, to: e.to };
  if (end === "from") { e.from = nr; delete e.el; delete e.gesture; } else e.to = nr;          // I-7: джерело змінено — `el`/`gesture` посилались на старе
  const text = T(end === "from" ? "feTextRedirectFrom" : "feTextRedirectTo", refLabel(env, was.from), refLabel(env, was.to), labelOfNode(n, env.pages));
  return { edit: { kind: "redirect", flow: intent.flow, target, text, prev }, edgeIndex: hit.index };
}

function opRelabel(env) {
  const { out, rawFlow, intent, T, pages } = env;
  const tg = intent.target, field = intent.field;
  let holder, key = field, tgt, what, focus = null, edgeIndex;
  if (isObj(tg.edge)) {
    if (!["label", "when", "kind"].includes(field)) return fail("bad-intent", "field");
    const hit = edgeOf(env, tg.edge);
    if (!hit) return fail("no-edge");
    holder = hit.edge; tgt = { edge: edgeId(hit.edge) }; what = edgeWhat(env, hit.edge); edgeIndex = hit.index;
  } else if (isStr(tg.state)) {
    if (field !== "label") return fail("bad-intent", "field");
    const n = nodeById(env.parsed, rawFlow, tg.node);
    if (!n) return fail("no-node");
    const sts = Array.isArray(rawFlow.nodes[n.rawNode].states) ? rawFlow.nodes[n.rawNode].states.filter((x) => isObj(x) && x.id === tg.state) : [];
    if (!n.states.some((x) => x.id === tg.state)) return fail("no-state");
    if (sts.length !== 1) return fail("no-state");
    holder = sts[0]; tgt = { node: n.id, state: tg.state }; what = labelOfNode(n, pages); focus = { type: "node", id: n.id };
  } else if (isStr(tg.node)) {
    if (field !== "label") return fail("bad-intent", "field");
    const n = nodeById(env.parsed, rawFlow, tg.node);
    if (!n) return fail("no-node");
    holder = rawFlow.nodes[n.rawNode]; tgt = { node: n.id }; what = labelOfNode(n, pages); focus = { type: "node", id: n.id };
  } else {
    const f = locateFlow(out, { flowId: tg.flow });
    if (!f) return fail("no-flow");
    if (field !== "label") return fail("bad-intent", "field");
    holder = f; key = "title"; tgt = { flow: tg.flow }; what = String(f.title ?? tg.flow); focus = { type: "flow", id: tg.flow };
  }
  let prev, next, extra = {};
  if (field === "kind") {
    if (!["go", "when", "back"].includes(intent.value)) return fail("bad-intent", "value");
    const cur = holder.kind ?? "go";
    if (cur === "branch") return fail("bad-intent", "branch");          // вид гілки рішення задає джерело, не користувач
    const w = intent.value === "when" ? nameOf(intent.when) : null;
    if (intent.value === "when" && w === null) return fail("bad-intent", "when");
    if (intent.value === cur && (intent.value !== "when" || w === holder.when)) return fail("no-change");
    prev = { value: rawVal(holder.kind), when: rawVal(holder.when) };
    holder.kind = intent.value;
    if (w !== null) { holder.when = w; extra = { when: w }; }
    next = intent.value;
  } else {
    const v = intent.value.trim();
    const clearable = isObj(tg.edge) && (field === "label" || field === "when");      // підпис/умову ребра можна зняти
    if (v === "" ? !clearable : v.length > NAME_MAX) return fail("bad-intent", "value");
    if (normEl(holder[key]) === v) return fail("no-change");
    prev = { value: rawVal(holder[key]) };
    if (v === "") delete holder[key]; else holder[key] = v;
    next = v;
  }
  const tkey = field === "label" && next === "" ? "feTextRelabelCleared" : { label: "feTextRelabel", when: "feTextRelabelWhen", kind: "feTextRelabelKind" }[field];
  const text = field === "kind" ? T(tkey, what, next, extra.when ?? "") : T(tkey, what, next);
  return { edit: { kind: "relabel", flow: intent.flow, target: { ...tgt, field, next, ...extra }, text, prev },
    ...(edgeIndex !== undefined ? { edgeIndex } : focus ? { focus } : {}) };
}

function opRenameFlow(env) {
  const { rawFlow, intent, T } = env;
  const title = nameOf(intent.title);
  if (normEl(rawFlow.title) === title) return fail("no-change");
  const prev = { value: rawVal(rawFlow.title) };
  const was = String(rawFlow.title ?? intent.flow);
  rawFlow.title = title;
  return { edit: { kind: "rename-flow", flow: intent.flow, target: { flow: intent.flow, next: title }, text: T("feTextRenameFlow", was, title), prev },
    focus: { type: "flow", id: intent.flow } };
}

function opMoveFlow(env) {
  const { out, rawFlow, intent, T } = env;
  const flows = out.flows, F = rawFlow;
  const newParent = intent.parent, after = intent.after;
  let parentFlow = null;
  if (newParent !== null) {
    parentFlow = locateFlow(out, { flowId: newParent });
    if (!parentFlow) return fail("no-flow");
    // перенос флоу в нього самого чи в його нащадка зациклив би дерево
    const seen = new Set();
    for (let cur = parentFlow; isObj(cur) && !seen.has(cur); cur = flows.find((f) => isObj(f) && normPar(cur.parent) !== null && f.id === cur.parent)) {
      if (cur === F) return fail("cycle");
      seen.add(cur);
    }
  }
  const sisters = (par) => flows.filter((f) => isObj(f) && f !== F && normPar(f.parent) === par);
  let sister = null;
  if (after !== null) {
    sister = sisters(newParent).find((f) => f.id === after) ?? null;
    if (!sister) return fail(flows.some((f) => isObj(f) && f.id === after) ? "bad-intent" : "no-flow", "after");
  }
  const oldParent = normPar(F.parent);
  const idx = flows.indexOf(F);
  const before = flows.slice(0, idx).filter((f) => isObj(f) && normPar(f.parent) === oldParent);
  // `index` — початкова позиція у `flows` (підказка для побайтового відкату; `after`+`parent` лишаються єдиною формою порядку)
  const prev = { parent: oldParent, after: before.length ? before[before.length - 1].id ?? null : null, index: idx };
  if (newParent === oldParent && after === prev.after) return fail("no-change");
  flows.splice(idx, 1);
  if (newParent === null) delete F.parent; else F.parent = newParent;
  let at;
  if (sister) at = flows.indexOf(sister) + 1;
  else {                                                                // першим серед сестер; сестер нема — одразу після батька (або в кінець для кореня)
    const first = flows.findIndex((f) => isObj(f) && normPar(f.parent) === newParent);
    at = first >= 0 ? first : parentFlow ? flows.indexOf(parentFlow) + 1 : flows.length;
  }
  flows.splice(at, 0, F);
  const titleOf = (f) => String(f?.title ?? f?.id ?? "");
  return { edit: { kind: "move-flow", flow: intent.flow, target: { flow: intent.flow, parent: newParent, after }, text: T("feTextMoveFlow", titleOf(F), parentFlow ? titleOf(parentFlow) : ""), prev },
    focus: { type: "flow", id: intent.flow } };
}

function opRemoveNode(env) {
  const { rawFlow, parsed, intent, T, pages } = env;
  const n = nodeById(parsed, rawFlow, intent.node);
  if (!n) return fail("no-node");
  const rn = rawFlow.nodes[n.rawNode];
  if (isStr(intent.state)) {
    if (!n.states.some((x) => x.id === intent.state)) return fail("no-state");
    const sts = Array.isArray(rn.states) ? rn.states.filter((x) => isObj(x) && x.id === intent.state) : [];
    if (sts.length !== 1) return fail("no-state");
    if (sts[0].removing === true) return fail("no-change");
    sts[0].removing = true;
    const st = n.states.find((x) => x.id === intent.state);
    return { edit: { kind: "remove-node", flow: intent.flow, target: { node: n.id, state: intent.state },
      text: T("feTextRemoveState", String(st?.label ?? intent.state), labelOfNode(n, pages)), prev: null } };
  }
  if (n.kind === "start" || n.kind === "end") return fail("bad-intent", "protected");           // Старт і Фініш не прибираються
  if (rn.removing === true) return fail("no-change");
  rn.removing = true;
  return { edit: { kind: "remove-node", flow: intent.flow, target: { node: n.id }, text: T("feTextRemoveNode", labelOfNode(n, pages)), prev: null } };
}

function opRemoveEdge(env) {
  const { intent, T } = env;
  const hit = edgeOf(env, intent.edge);
  if (!hit) return fail("no-edge");
  if (hit.edge.removing === true) return fail("no-change");
  hit.edge.removing = true;
  return { edit: { kind: "remove-edge", flow: intent.flow, target: { edge: edgeId(hit.edge) }, text: T("feTextRemoveEdge", edgeWhat(env, hit.edge)), prev: null } };
}

function opRemoveFlow(env) {
  const { rawFlow, intent, T } = env;
  if (rawFlow.removing === true) return fail("no-change");
  rawFlow.removing = true;
  return { edit: { kind: "remove-flow", flow: intent.flow, target: { flow: intent.flow }, text: T("feTextRemoveFlow", String(rawFlow.title ?? intent.flow)), prev: null } };
}

/** Анатомія живе в `pages.<id>.anat`, а не у флоу: окрема гілка без `intent.flow`. */
function opAnat({ out, intent, pages, T }) {
  const page = pages.find((p) => p.id === intent.page);
  if (!page) return fail("bad-intent", "page");
  if (out.pages !== undefined && !isObj(out.pages)) return fail("bad-intent", "pages");
  const holder = isObj(out.pages) ? out.pages[intent.page] : undefined;
  if (holder !== undefined && !isObj(holder)) return fail("bad-intent", "pages");
  if (holder !== undefined && holder.anat !== undefined && holder.anat !== null && !Array.isArray(holder.anat)) return fail("bad-intent", "anat");
  const list = Array.isArray(holder?.anat) ? holder.anat : [];
  const text = intent.text.trim();
  const same = (a) => isObj(a) && a.layer === intent.layer && (a.text === text || a.text === intent.text);
  if (intent.op === "anat-add") {
    // дубль — і серед `removing`-пунктів: читач такий пункт викинув би, а повторне додавання лишило б два однакових у файлі
    if (list.some(same)) return fail("bad-intent", "duplicate");
    // `prev` — що саме створив намір (для точного відкату: прибрати створене, не лишивши порожніх `{}`/`[]`)
    const prev = { pages: !isObj(out.pages), page: holder === undefined, anat: holder?.anat === undefined ? "absent" : holder.anat === null ? "null" : "list" };
    if (!isObj(out.pages)) out.pages = {};
    const h = out.pages[intent.page] ?? (out.pages[intent.page] = {});
    h.anat = [...list, { layer: intent.layer, text, draft: true }];
    return { edit: { kind: "anat", flow: "", target: { page: intent.page, layer: intent.layer, text }, text: T("feTextAnatAdd", page.name ?? intent.page, intent.layer, text), prev } };
  }
  const it = list.find(same);
  if (!it) return fail("no-node");
  if (it.removing === true) return fail("no-change");
  it.removing = true;
  return { edit: { kind: "anat", flow: "", target: { page: intent.page, layer: intent.layer, text: it.text, remove: true },
    text: T("feTextAnatRemove", page.name ?? intent.page, intent.layer, it.text), prev: null } };
}

function opNote(env) {
  const { rawFlow, parsed, intent } = env;
  const target = { flow: intent.flow };
  if (intent.node !== undefined) {
    const n = nodeById(parsed, rawFlow, intent.node);
    if (!n) return fail("no-node");
    target.node = n.id;
  }
  if (intent.edge !== undefined) {
    const hit = edgeOf(env, intent.edge);
    if (!hit) return fail("no-edge");
    target.edge = edgeId(hit.edge);
  }
  if (intent.check !== undefined) target.check = { code: intent.check.code, ref: intent.check.ref ?? null };
  return { edit: { kind: "note", flow: intent.flow, target, text: intent.text.trim(), prev: null } };   // текст нотатки — слова власника, без шаблону
}

function opEdgeLayout(env) {
  const { intent } = env;
  const hit = edgeOf(env, intent.edge);
  if (!hit) return fail("no-edge");
  const e = hit.edge;
  const cur = (k) => (e[k] === undefined || e[k] === null ? null : e[k]);
  const named = LAYOUT_FIELDS.filter((k) => intent[k] !== undefined);
  for (const [k, v] of Object.entries(intent.expect ?? {})) if (cur(k) !== v) return fail("changed");
  const inverse = { op: "edge-layout", flow: intent.flow, edge: pick(intent.edge, EDGE_REF_KEYS), expect: {} };
  for (const k of named) {
    inverse[k] = cur(k);
    inverse.expect[k] = intent[k];
    if (intent[k] === null) delete e[k]; else e[k] = intent[k];
  }
  return { edit: null, inverse };
}

function opNodeLayout(env) {
  const { out, flowRef, intent } = env;
  const inverseMoves = [];
  for (const m of intent.moves) {
    const hit = locateNode(out, { ...flowRef, nodeId: m.node.id, page: m.node.page, kind: m.node.kind });
    if (!hit) return fail("no-node");
    const cur = hit.node.pos;
    const ok = m.from === null ? cur === undefined || cur === null : isObj(cur) && cur.col === m.from.col && cur.row === m.from.row;
    if (!ok) return fail("changed");                                   // хтось уже перемістив: усе або нічого (працюємо над копією)
    if (m.to === null) delete hit.node.pos; else hit.node.pos = { ...(isObj(cur) ? cur : {}), col: m.to.col, row: m.to.row };   // невідомі ключі `pos` (агент) лишаються
    inverseMoves.push({ node: pick(m.node, NODE_REF_KEYS), from: m.to === null ? null : { col: m.to.col, row: m.to.row }, to: m.from === null ? null : { col: m.from.col, row: m.from.row } });
  }
  return { edit: null, inverse: { op: "node-layout", flow: intent.flow, moves: inverseMoves } };
}

// Відкат правок, чистка осиротілих і надгробок — Т-Б4c (окремий модуль, спільна точка входу).
export { revertEdit, reinstate, pruneOrphans, isOrphan, orphansOf, isOverridden, REVERT_KINDS } from "./flow-revert.js";

const OPS_4B = new Map([["extract", opExtract], ["redirect", opRedirect], ["relabel", opRelabel], ["rename-flow", opRenameFlow], ["move-flow", opMoveFlow],
  ["remove-node", opRemoveNode], ["remove-edge", opRemoveEdge], ["remove-flow", opRemoveFlow], ["note", opNote], ["edge-layout", opEdgeLayout], ["node-layout", opNodeLayout]]);
