// Модель правок флоу (Флоу 2, етап Б, Т-Б3): чисті функції без DOM і без вводу-виводу.
// Єдине джерело ФОРМАТУ запису журналу `flow-edits.json` для JS; Python-дзеркало (`app/flow_edits.py`, Т-Б6a)
// звіряється парним тестом констант і спільною фікстурою `tests/fixtures/flow-edit-landed.json`.
// Журнал особистий (власник ↔ агент); статусу «надіслано» немає: правка видима агентові одразу (Р15, Р18).

import { t as tr } from "./i18n.js";

/** Закритий словник видів правок (порядок значущий: його звіряє парний тест із Python). */
export const KINDS = ["add-flow", "add-screen", "add-edge", "add-state", "add-decision", "extract", "redirect", "relabel", "rename-flow",
  "move-flow", "remove-node", "remove-edge", "remove-flow", "anat", "note"];
/** Статуси: власник їх не змінює — лише агент (`AGENT_MOVES`). */
export const STATUSES = ["new", "working", "done"];
export const AGENT_MOVES = { new: ["working", "done"], working: ["working", "done"] };

/** Вид → ключ i18n короткого підпису (тексти карток і груп — прохід 2). */
export const KIND_KEYS = {
  "add-flow": "feKindAddFlow", "add-screen": "feKindAddScreen", "add-edge": "feKindAddEdge", "add-state": "feKindAddState",
  "add-decision": "feKindAddDecision", extract: "feKindExtract", redirect: "feKindRedirect", relabel: "feKindRelabel",
  "rename-flow": "feKindRenameFlow", "move-flow": "feKindMoveFlow", "remove-node": "feKindRemoveNode", "remove-edge": "feKindRemoveEdge",
  "remove-flow": "feKindRemoveFlow", anat: "feKindAnat", note: "feKindNote",
};
export const kindLabel = (kind, t = tr) => (KIND_KEYS[kind] ? t(KIND_KEYS[kind]) : String(kind));

const TEXT_MAX = 4000;
const AUTHOR_MAX = 200;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const repliesOf = (e) => (Array.isArray(e?.replies) ? e.replies : []);

/* ═══ Створення, нумерація, id ═══ */

/** Нова правка власника: статус `new`, порожня гілка. Невідомий вид кидає (словник закритий). */
export function newEdit({ id, n, kind, flow, target, text, prev = null, now }) {
  if (!KINDS.includes(kind)) throw new Error("kind: " + kind);
  if (typeof id !== "string" || id === "") throw new Error("id");
  if (!Number.isInteger(n) || n < 1) throw new Error("n");
  if (typeof flow !== "string") throw new Error("flow");
  if (!isObj(target)) throw new Error("target");
  if (typeof text !== "string") throw new Error("text");
  return { id, n, kind, flow, target, text, why: "", status: "new", replies: [], by: "owner", at: now, prev };
}

/** Наскрізний номер: max(n) + 1 (номери не перевикористовуються, поки правка в журналі). */
export function nextN(edits) {
  let m = 0;
  for (const e of edits ?? []) if (Number.isInteger(e?.n) && e.n > m) m = e.n;
  return m + 1;
}

// Шість символів [a-z0-9]. `shift` зсуває кожну спробу, щоб постійний генератор (у тестах) не зациклювався на колізії.
function slug(rnd, shift) {
  let s = "";
  for (let i = 0; i < 6; i++) {
    const k = Math.min(ALPHABET.length - 1, Math.floor(rnd() * ALPHABET.length));
    s += ALPHABET[(k + shift) % ALPHABET.length];
  }
  return s;
}
function freshId(prefix, taken, rnd) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = prefix + slug(rnd, attempt);
    if (!taken.has(id)) return id;
  }
  throw new Error("id: no free id");
}
/** `fe_` + 6 символів, що не збігається з наявними (до 50 спроб). */
export const newEditId = (taken, rnd = Math.random) => freshId("fe_", taken, rnd);
/** `fr_` + 6 символів — id відповіді в гілці. */
export const newReplyId = (taken, rnd = Math.random) => freshId("fr_", taken, rnd);

/* ═══ Похідні стани ═══ */

/** «Взято»: статус не `new` АБО в гілці є відповідь агента (Р10, Р20). Взяту правку власник не скасовує. */
export const isTaken = (e) => e?.status !== "new" || repliesOf(e).some((r) => r?.agent === true);

/** «Чекає на власника»: статус не `done`, і ОСТАННЯ відповідь у гілці — агента (Р5, Р6). */
export function awaiting(e) {
  if (!e || e.status === "done") return false;
  const rs = repliesOf(e);
  return rs.length > 0 && rs[rs.length - 1]?.agent === true;
}
export const awaitingCount = (edits) => (edits ?? []).filter(awaiting).length;

/* ═══ Зміни журналу (копії; вхід не мутується) ═══ */

const indexOf = (edits, id) => edits.findIndex((e) => e?.id === id);

/** Відповідь у гілку (знизу). Автора ставить виклик; `agent` не ставиться — це прапорець лише відповіді агента. */
export function addReply(edits, id, { author, text, now, rid }) {
  const i = indexOf(edits, id);
  if (i < 0) throw new Error("edit: " + id);
  const body = typeof text === "string" ? text.trim() : "";
  if (body.length < 1 || body.length > TEXT_MAX) throw new Error("text");
  if (typeof author !== "string" || author === "" || author.length > AUTHOR_MAX) throw new Error("author");
  if (typeof rid !== "string" || rid === "" || repliesOf(edits[i]).some((r) => r?.id === rid)) throw new Error("rid");
  const out = edits.slice();
  out[i] = { ...edits[i], replies: [...repliesOf(edits[i]), { id: rid, author, text: body, ts: now }] };
  return out;
}

/** «Чому» — лише для не-взятої правки. */
export function setWhy(edits, id, why) {
  const i = indexOf(edits, id);
  if (i < 0) throw new Error("edit: " + id);
  if (isTaken(edits[i])) throw new Error("taken");
  if (typeof why !== "string" || why.length > TEXT_MAX) throw new Error("why");
  const out = edits.slice();
  out[i] = { ...edits[i], why };
  return out;
}

/** Видалення запису власником: лише не-взятого. Повертає `{edit, edits}` (запис потрібен для відкату змісту) або `null`. */
export function dropEdit(edits, id) {
  const i = indexOf(edits, id);
  if (i < 0 || isTaken(edits[i])) return null;
  return { edit: edits[i], edits: edits.filter((_, j) => j !== i) };
}

/* ═══ «Приземлилось» (Р19): чи є позначка правки у `flow.json` ═══ */

const isV3 = (raw) => isObj(raw) && raw.version === 3 && Array.isArray(raw.flows);
const flowById = (raw, id) => raw.flows.find((f) => isObj(f) && f.id === id) ?? null;
const listOf = (x) => (Array.isArray(x) ? x.filter(isObj) : []);
const nodeIn = (f, id) => (f ? listOf(f.nodes).find((n) => n.id === id) ?? null : null);
// Ребро — за `from`/`to` (сирі рядки, можливо з `#станом`) і `el`, коли він заданий. `kind` ребра НЕ береться:
// його змінює сама правка, і зміна виду не повинна робити запис «осиротілим».
const edgeIn = (f, ref) => (f && isObj(ref)
  ? listOf(f.edges).find((e) => e.from === ref.from && e.to === ref.to && (ref.el == null || e.el === ref.el)) ?? null : null);
const endRaw = (to) => (to && to.state != null && to.state !== "" ? `${to.node}#${to.state}` : to?.node);
const norm = (v) => (v === undefined || v === null ? "" : v);

// Поточне значення поля цілі `relabel` у сирому файлі; `undefined` — цілі нема.
function currentValue(raw, e) {
  const tg = e.target ?? {}, f = flowById(raw, e.flow), field = tg.field;
  if (tg.edge) {
    const ed = edgeIn(f, tg.edge);
    if (!ed) return undefined;
    return field === "kind" ? (ed.kind ?? "go") : norm(ed[field]);
  }
  if (tg.state != null) {
    const holders = tg.node ? [nodeIn(f, tg.node)] : listOf(f?.nodes);
    for (const n of holders) {
      const st = n ? listOf(n.states).find((s) => s.id === tg.state) : null;
      if (st) return norm(st[field]);
    }
    return undefined;
  }
  if (tg.node) {
    const n = nodeIn(f, tg.node);
    return n ? norm(n[field]) : undefined;
  }
  if (tg.flow) {
    const fl = flowById(raw, tg.flow);
    // у флоу підпис живе в `title`
    return fl ? norm(field === "label" ? fl.title : fl[field]) : undefined;
  }
  return undefined;
}

const edgeEq = (a, b) => isObj(a) && isObj(b) && a.from === b.from && a.to === b.to && norm(a.el) === norm(b.el);
// Ребро після `redirect`: змінений кінець дорівнює `target.to`.
const afterRedirect = (tg) => (isObj(tg?.edge) && isObj(tg.to)
  ? { ...tg.edge, [tg.end === "from" ? "from" : "to"]: endRaw(tg.to) } : null);

/**
 * Чи стосуються два записи тієї самої цілі (для перекриття «значеннєвих» видів, I-1). Симетрична.
 * `relabel` — та сама сутність (node/state/flow/edge{from,to,el}) І те саме поле; `rename-flow`/`move-flow` — той самий флоу;
 * `redirect` — той самий кінець і ребро за ідентичністю ДО правки або ПІСЛЯ неї. Різні види — ніколи.
 */
export function sameTarget(a, b) {
  if (!a || !b || a.kind !== b.kind) return false;
  const x = a.target ?? {}, y = b.target ?? {};
  switch (a.kind) {
    case "relabel":
      return x.field === y.field && x.node === y.node && x.state === y.state && x.flow === y.flow
        && (x.edge === undefined) === (y.edge === undefined) && (x.edge === undefined || edgeEq(x.edge, y.edge));
    case "rename-flow":
    case "move-flow":
      return x.flow !== undefined && x.flow === y.flow;
    case "redirect": {
      if (x.end !== y.end) return false;
      const ax = afterRedirect(x), ay = afterRedirect(y);
      return edgeEq(x.edge, y.edge) || edgeEq(ax, y.edge) || edgeEq(x.edge, ay);
    }
    default:
      return false;
  }
}

/**
 * Позначка правки є у `flow.json` v3. Чиста; нічого не кидає на покручених даних. `raw` не v3 → `false` для всього, крім `note`.
 * Значеннєві види — також «приземлилось», коли `edits` має ПІЗНІШИЙ запис (більший `n`) тієї самої цілі.
 */
export function landed(raw, edit, edits = []) {
  if (!isObj(edit)) return false;
  if (edit.kind === "note") return true;
  if (!KINDS.includes(edit.kind) || !isV3(raw)) return false;
  const tg = isObj(edit.target) ? edit.target : {};
  const f = flowById(raw, edit.flow);
  switch (edit.kind) {
    case "add-flow": return !!flowById(raw, tg.flow);
    case "add-screen":
    case "add-decision": return !!nodeIn(f, tg.node);
    case "add-edge": return !!edgeIn(f, tg.edge);
    case "add-state": return !!(nodeIn(f, tg.node) && listOf(nodeIn(f, tg.node).states).some((s) => s.id === tg.state));
    case "extract": return !!flowById(raw, tg.flow) && !!nodeIn(f, tg.sub);
    case "remove-node": {
      const n = nodeIn(f, tg.node);
      if (!n) return true;                       // агент міг видалити й не закрити запис
      if (tg.state == null) return n.removing === true;
      const st = listOf(n.states).find((s) => s.id === tg.state);
      return !st || st.removing === true;
    }
    case "remove-edge": {
      const ed = edgeIn(f, tg.edge);
      return !ed || ed.removing === true;
    }
    case "remove-flow": {
      const fl = flowById(raw, tg.flow);
      return !fl || fl.removing === true;
    }
    case "anat": {
      const items = listOf(raw.pages?.[tg.page]?.anat);
      const it = items.find((a) => a.layer === tg.layer && a.text === tg.text);
      return tg.remove === true ? !it || it.removing === true : !!it;
    }
    default: break;
  }
  // значеннєві види
  let here = false;
  if (edit.kind === "relabel") {
    const cur = currentValue(raw, edit);
    here = cur !== undefined && cur === norm(tg.next);
  } else if (edit.kind === "rename-flow") {
    here = flowById(raw, tg.flow)?.title === tg.next;
  } else if (edit.kind === "move-flow") {
    const fl = flowById(raw, tg.flow);
    here = !!fl && (fl.parent ?? null) === (tg.parent ?? null);
  } else if (edit.kind === "redirect") {
    const e = tg.edge, to = endRaw(tg.to);
    here = isObj(e) && listOf(f?.edges).some((x) => (tg.end === "from"
      ? x.to === e.to && x.from === to : x.from === e.from && x.to === to) && (e.el == null || x.el === e.el));
  }
  if (here) return true;
  // `sameTarget` істинний лише для значеннєвих видів, тож існувальні (`add-*` тощо) перекриттям не рятуються
  return Array.isArray(edits)
    && edits.some((o) => isObj(o) && Number.isInteger(o.n) && o.n > edit.n && sameTarget(edit, o));
}

/**
 * Розподіл журналу на «живі» й «осиротілі»: осиротілі — лише `new` без позначки. `working`/`done` не ховаємо ніколи.
 * `raw` нечитний (не v3) → нічого не ховаємо, `unverified: true` (не можна довести, що позначки нема).
 */
export function partitionLanded(edits, raw) {
  const list = Array.isArray(edits) ? edits : [];
  if (!isV3(raw)) return { live: list.slice(), orphans: [], unverified: true };
  const live = [], orphans = [];
  for (const e of list) (e?.status === "new" && !landed(raw, e, list) ? orphans : live).push(e);
  return { live, orphans, unverified: false };
}

/** id правок `new`/`working`, чиї позначки після повернення флоу не приземлені (для `note.target.restore.cancels`); `done` не скасовується.
 *  Нечитний `raw` → `[]`: нічого не скасовуємо навмання. */
export function cancelledBy(edits, raw) {
  const list = Array.isArray(edits) ? edits : [];
  if (!isV3(raw)) return [];
  return list.filter((e) => (e?.status === "new" || e?.status === "working") && !landed(raw, e, list)).map((e) => e.id);
}

/** Запис `note` про повернення флоу через історію (Т-Б5c): агент бачить, що частину правок скасовано. */
export function restoreNote({ id, n, now, sha, at, cancels, t = tr }) {
  return newEdit({ id, n, kind: "note", flow: "", target: { restore: { sha, at, cancels: cancels.slice() } },
    text: t("feRestoreText", String(sha).slice(0, 8), at), now });
}

/* ═══ Групи панелі ═══ */

/** `#N` — за номером; інакше підрядок (без регістру) у `text`, `why`, усіх відповідях і `titleOf(edit)`. Порожній запит — усе. */
export function matches(edit, query, titleOf = () => "") {
  const q = String(query ?? "").trim().toLowerCase();
  if (q === "") return true;
  if (q.startsWith("#")) return String(edit.n) === q.slice(1).trim();
  const hay = [edit.text, edit.why, ...repliesOf(edit).map((r) => r?.text), titleOf(edit)];
  return hay.some((s) => typeof s === "string" && s.toLowerCase().includes(q));
}

/** `{awaiting, active, done, checks}`; усередині групи — за `n` спадним. `checks` проходять як є (пошук їх не фільтрує). */
export function groupEdits(edits, checks, { query = "", titleOf = () => "" } = {}) {
  const out = { awaiting: [], active: [], done: [], checks: Array.isArray(checks) ? checks.slice() : [] };
  for (const e of edits ?? []) {
    if (!matches(e, query, titleOf)) continue;
    (e.status === "done" ? out.done : awaiting(e) ? out.awaiting : out.active).push(e);
  }
  for (const k of ["awaiting", "active", "done"]) out[k].sort((a, b) => b.n - a.n);
  return out;
}

/* ═══ «Канвас помітив»: перевірки й доручення ═══ */

/** Перевірка → правка `note` з `target.check` («Доручити агенту»). */
export function delegateCheck(check, { id, n, now }) {
  const flow = check.flow ?? "";
  return newEdit({ id, n, kind: "note", flow, target: { flow, check: { code: check.code, ref: check.ref ?? null } }, text: check.text, now });
}

/** Прибирає перевірку, яку вже доручено (ВІДКРИТА правка `note` з тим самим `{code, ref}`), і `anat-draft`, чий пункт уже є відкритою правкою `anat`
 *  (не `remove`). Зроблена правка (`done`) не ховає: перевірка досі бачить проблему. */
export function visibleChecks(checks, edits) {
  const open = (edits ?? []).filter((e) => e && e.status !== "done");
  return (checks ?? []).filter((c) => !open.some((e) => {
    const tg = isObj(e.target) ? e.target : {};
    if (e.kind === "note" && isObj(tg.check)) return tg.check.code === c.code && (tg.check.ref ?? null) === (c.ref ?? null);
    if (e.kind === "anat" && c.code === "anat-draft") {
      return tg.remove !== true && tg.page === c.ref && tg.layer === c.layer && tg.text === c.anatText;
    }
    return false;
  }));
}
