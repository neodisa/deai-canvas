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

/** Ліміти — ті самі, що в `LIMITS` Python-дзеркала (Т-Б6a): `text` правки ≤ TEXT_MAX, відповідь і «чому» ≤ REPLY_MAX / WHY_MAX,
 *  автор ≤ AUTHOR_MAX, `target` ≤ JSON_MAX, `prev` ≤ PREV_MAX БАЙТ серіалізованого JSON (UTF-8). Довжина рядка — у одиницях UTF-16 (`.length`).
 *  `prev` має власну, більшу межу: `prev.shifted` довгого ряду вузлів (60+) не вміщується в 4 КБ, а відкат без нього неможливий. */
export const TEXT_MAX = 2000;
export const REPLY_MAX = 4000;
export const WHY_MAX = 4000;
export const AUTHOR_MAX = 200;
export const JSON_MAX = 4096;
export const PREV_MAX = 65536;
export const FLOW_MAX = 200;          // `edit.flow`
export const AT_MAX = 40;             // `edit.at` (час)
export const REPLY_ID_MAX = 64;
export const REPLIES_MAX = 200;      // відповідей у гілці однієї правки (сервер відхиляє 201-шу; ревʼю Т-Б5b: стеля живе тут, поруч з іншими межами)
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x !== "";          // id-посилання: непорожній рядок
const isInt = (x) => Number.isInteger(x) && typeof x !== "boolean";
const repliesOf = (e) => (Array.isArray(e?.replies) ? e.replies : []);
const arr = (x) => (Array.isArray(x) ? x : []);
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
/** Рядок має одинокий сурогат (не кодується в UTF-8; Python-дзеркало такий запис відхиляє). */
export const hasLoneSurrogate = (s) => typeof s === "string" && LONE_SURROGATE.test(s);
/** Одинокий сурогат у будь-якому рядку або ключі структури; ітеративно, цикли не зациклюють (множина відвіданих). */
export function anyLoneSurrogate(root) {
  const seen = new Set(), stack = [root];
  while (stack.length) {
    const x = stack.pop();
    if (typeof x === "string") { if (LONE_SURROGATE.test(x)) return true; continue; }
    if (x === null || typeof x !== "object" || seen.has(x)) continue;
    seen.add(x);
    if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) stack.push(x[i]); continue; }
    for (const k of Object.keys(x)) { if (LONE_SURROGATE.test(k)) return true; stack.push(x[k]); }
  }
  return false;
}
const bytesOf = (v) => new TextEncoder().encode(JSON.stringify(v)).length;

/* ═══ Створення, нумерація, id ═══ */

// Байти JSON цілі/`prev`; нескінченний (циклічний) обʼєкт → Infinity, тож запис відхиляється з тим самим повідомленням.
const bytesOf0 = (v) => { try { return bytesOf(v); } catch { return Infinity; } };

/** Нова правка власника: статус `new`, порожня гілка. Невідомий вид кидає (словник закритий). */
export function newEdit({ id, n, kind, flow, target, text, prev = null, now }) {
  if (!KINDS.includes(kind)) throw new Error("kind: " + kind);
  if (typeof id !== "string" || id === "") throw new Error("id");
  if (!Number.isInteger(n) || n < 1) throw new Error("n");
  if (typeof flow !== "string" || flow.length > FLOW_MAX || hasLoneSurrogate(flow)) throw new Error("flow");
  if (!isObj(target)) throw new Error("target");
  if (typeof text !== "string" || text.length > TEXT_MAX || hasLoneSurrogate(text)) throw new Error("text");
  if (typeof now !== "string" || now.length > AT_MAX || hasLoneSurrogate(now)) throw new Error("now");
  if (hasLoneSurrogate(id)) throw new Error("id");
  if (bytesOf0(target) > JSON_MAX || anyLoneSurrogate(target)) throw new Error("target");
  if (prev !== null && (!isObj(prev) || bytesOf0(prev) > PREV_MAX || anyLoneSurrogate(prev))) throw new Error("prev");
  return { id, n, kind, flow, target, text, why: "", status: "new", replies: [], by: "owner", at: now, prev };
}

/** Наскрізний номер: max(n) + 1 (номери не перевикористовуються, поки правка в журналі). */
export function nextN(edits) {
  let m = 0;
  for (const e of arr(edits)) if (isObj(e) && isInt(e.n) && e.n > m) m = e.n;
  return m + 1;
}

// Шість символів [a-z0-9]. `shift` зсуває кожну спробу, щоб постійний генератор (у тестах) не зациклювався на колізії.
function slug(rnd, shift) {
  let s = "";
  for (let i = 0; i < 6; i++) {
    const r = rnd();
    const k = Math.max(0, Math.min(ALPHABET.length - 1, Math.floor((Number.isFinite(r) ? r : 0) * ALPHABET.length)));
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
// `replies` не список → вважаємо «взято» (безпечний бік: покалічений запис власник не видаляє й не редагує).
export const isTaken = (e) => !isObj(e) || e.status !== "new" || !Array.isArray(e.replies) || e.replies.some((r) => r?.agent === true);

/** «Чекає на власника»: статус не `done`, і ОСТАННЯ відповідь у гілці — агента (Р5, Р6). */
export function awaiting(e) {
  if (!isObj(e) || e.status === "done") return false;
  const rs = repliesOf(e);
  return rs.length > 0 && rs[rs.length - 1]?.agent === true;
}
export const awaitingCount = (edits) => arr(edits).filter(awaiting).length;

/* ═══ Зміни журналу (копії; вхід не мутується) ═══ */

const indexOf = (edits, id) => edits.findIndex((e) => e?.id === id);

/** Відповідь у гілку (знизу). Автора ставить виклик; `agent` не ставиться — це прапорець лише відповіді агента. */
export function addReply(edits, id, { author, text, now, rid }) {
  const i = indexOf(edits, id);
  if (i < 0) throw new Error("edit: " + id);
  if (repliesOf(edits[i]).length >= REPLIES_MAX) throw new Error("too-many-replies");
  const body = typeof text === "string" ? text.trim() : "";
  if (body.length < 1 || body.length > REPLY_MAX || hasLoneSurrogate(body)) throw new Error("text");
  if (typeof now !== "string" || hasLoneSurrogate(now)) throw new Error("now");
  if (typeof author !== "string" || author === "" || author.length > AUTHOR_MAX || hasLoneSurrogate(author)) throw new Error("author");
  if (typeof rid !== "string" || rid === "" || rid.length > REPLY_ID_MAX || hasLoneSurrogate(rid) || repliesOf(edits[i]).some((r) => r?.id === rid)) throw new Error("rid");
  const out = edits.slice();
  out[i] = { ...edits[i], replies: [...repliesOf(edits[i]), { id: rid, author, text: body, ts: now }] };
  return out;
}

/** «Чому» — лише для не-взятої правки. */
export function setWhy(edits, id, why) {
  const i = indexOf(edits, id);
  if (i < 0) throw new Error("edit: " + id);
  if (isTaken(edits[i])) throw new Error("taken");
  if (typeof why !== "string" || why.length > WHY_MAX) throw new Error("why");
  const out = edits.slice();
  out[i] = { ...edits[i], why };
  return out;
}

/** Текст власної нотатки — лише для не-взятої (сервер те саме: `validate_owner_write`). Зберігається обрізаний; порожній чи задовгий — кидає `text`. */
export function setText(edits, id, text) {
  const i = indexOf(edits, id);
  if (i < 0) throw new Error("edit: " + id);
  if (isTaken(edits[i])) throw new Error("taken");
  if (edits[i].kind !== "note") throw new Error("kind");
  const body = typeof text === "string" ? text.trim() : "";
  if (body === "" || body.length > TEXT_MAX || hasLoneSurrogate(body)) throw new Error("text");
  const out = edits.slice();
  out[i] = { ...edits[i], text: body };
  return out;
}

/** Видалення запису власником: лише не-взятого. Повертає `{edit, edits}` (запис потрібен для відкату змісту) або `null`. */
export function dropEdit(edits, id) {
  const i = indexOf(edits, id);
  if (i < 0 || isTaken(edits[i])) return null;
  return { edit: edits[i], edits: edits.filter((_, j) => j !== i) };
}

/* ═══ «Приземлилось» (Р19): чи є позначка правки у `flow.json` ═══ */

/** Сирий файл — flow.json v3: рівно `version === 3` і `flows` — список. */
export const isV3 = (raw) => isObj(raw) && raw.version === 3 && Array.isArray(raw.flows);
/** Поля, які може міняти `relabel`. */
const RELABEL_FIELDS = ["label", "question", "when", "kind"];
const END_SIDES = ["from", "to"];
const norm = (v) => (v === undefined || v === null ? "" : v);
const listOf = (x) => (Array.isArray(x) ? x.filter(isObj) : []);
// Посилання без id (відсутнє, не рядок, "") нічого не знаходить: відсутній id НЕ збігається з відсутнім. Дублі id — перемагає перший.
const flowById = (raw, id) => (isStr(id) ? raw.flows.find((f) => isObj(f) && f.id === id) ?? null : null);
const nodeIn = (f, id) => (f && isStr(id) ? listOf(f.nodes).find((n) => n.id === id) ?? null : null);
const stateIn = (n, id) => (n && isStr(id) ? listOf(n.states).find((s) => s.id === id) ?? null : null);
const edgeRefOk = (ref) => isObj(ref) && isStr(ref.from) && isStr(ref.to);
// Ребро — за `from`/`to` (сирі рядки, можливо з `#станом`) і ТОЧНИМ `el` (`""`/null/відсутній ≡ «без el»; ревʼю Т-Б5b: порожній `el` посилання раніше
// збігався з будь-яким ребром `from→to`, зокрема з `el:"go"`, і `landed` давав хибне «приземлилось»; `revertAddEdge` так само вимагає `norm(e.el) === ""`).
// `kind` ребра НЕ береться: його змінює сама правка, і зміна виду не повинна робити запис «осиротілим».
const edgeIn = (f, ref) => (f && edgeRefOk(ref)
  ? listOf(f.edges).find((e) => e.from === ref.from && e.to === ref.to && norm(e.el) === norm(ref.el)) ?? null : null);
const endRaw = (to) => {
  if (!isObj(to) || !isStr(to.node)) return null;
  if (to.state == null || to.state === "") return to.node;
  return isStr(to.state) ? `${to.node}#${to.state}` : null;
};

// Поточне значення поля цілі `relabel` у сирому файлі; `undefined` — цілі нема. Форми цілі: ребро `{edge}`, стан `{node, state}`, вузол `{node}`, підпис флоу `{flow}`.
function currentValue(raw, e, tg) {
  const field = tg.field;
  if (!RELABEL_FIELDS.includes(field)) return undefined;
  const f = flowById(raw, e.flow);
  if (tg.edge !== undefined && tg.edge !== null) {
    const ed = edgeIn(f, tg.edge);
    if (!ed) return undefined;
    return field === "kind" ? (ed.kind ?? "go") : norm(ed[field]);
  }
  if (tg.state !== undefined && tg.state !== null) {       // id станів унікальні лише в межах вузла: без `node` цілі нема
    const st = stateIn(nodeIn(f, tg.node), tg.state);
    return st ? norm(st[field]) : undefined;
  }
  if (tg.node !== undefined) {
    const n = nodeIn(f, tg.node);
    return n ? norm(n[field]) : undefined;
  }
  if (tg.flow !== undefined) {
    const fl = flowById(raw, tg.flow);                      // глобальний id; підпис флоу живе в `title`
    return fl ? norm(field === "label" ? fl.title : fl[field]) : undefined;
  }
  return undefined;
}

const edgeEq = (a, b) => edgeRefOk(a) && edgeRefOk(b) && a.from === b.from && a.to === b.to && norm(a.el) === norm(b.el);
// Ребро після `redirect`: змінений кінець дорівнює `target.to`. Перепідключення кінця `from` видаляє `el`/`gesture` ребра (Т-Б4b, I-7) —
// тож для `from` `el` скидається; для `to` — зберігається.
function afterRedirect(tg) {
  if (!isObj(tg) || !edgeRefOk(tg.edge) || !END_SIDES.includes(tg.end)) return null;
  const r = endRaw(tg.to);
  if (r === null) return null;
  return tg.end === "from" ? { from: r, to: tg.edge.to } : { ...tg.edge, to: r };
}
// Ключ цілі `relabel` (null — ціль недійсна). `edit.flow` входить у ключ для ребра/стану/вузла; підпис флоу (`{flow}`) — глобальний.
function relabelKey(edit) {
  const t = edit.target;
  if (!isObj(t) || !RELABEL_FIELDS.includes(t.field)) return null;
  if (t.edge !== undefined && t.edge !== null) return isStr(edit.flow) && edgeRefOk(t.edge) ? JSON.stringify(["e", edit.flow, t.edge.from, t.edge.to, norm(t.edge.el), t.field]) : null;
  if (t.state !== undefined && t.state !== null) return isStr(edit.flow) && isStr(t.node) && isStr(t.state) ? JSON.stringify(["s", edit.flow, t.node, t.state, t.field]) : null;
  if (t.node !== undefined) return isStr(edit.flow) && isStr(t.node) ? JSON.stringify(["n", edit.flow, t.node, t.field]) : null;
  return isStr(t.flow) ? JSON.stringify(["f", t.flow, t.field]) : null;
}

/**
 * Чи стосуються два записи тієї самої цілі (для перекриття «значеннєвих» видів, I-1). Симетрична.
 * `relabel` — та сама сутність (node/state/edge{from,to,el} У ТОМУ Ж ФЛОУ правки; підпис флоу — за глобальним id) І те саме поле;
 * `rename-flow`/`move-flow` — той самий флоу (глобальний id); `redirect` — той самий флоу, кінець і ребро за ідентичністю ДО правки або ПІСЛЯ неї.
 * Різні види — ніколи.
 */
export function sameTarget(a, b) {
  if (!isObj(a) || !isObj(b) || a.kind !== b.kind) return false;
  const x = isObj(a.target) ? a.target : {}, y = isObj(b.target) ? b.target : {};
  switch (a.kind) {
    case "relabel": {
      const k = relabelKey(a);
      return k !== null && k === relabelKey(b);
    }
    case "rename-flow":
    case "move-flow":
      return isStr(x.flow) && x.flow === y.flow;
    case "redirect": {
      if (!isStr(a.flow) || a.flow !== b.flow || !END_SIDES.includes(x.end) || x.end !== y.end) return false;
      const ax = afterRedirect(x), ay = afterRedirect(y);
      return edgeEq(x.edge, y.edge) || edgeEq(ax, y.edge) || edgeEq(x.edge, ay);
    }
    default:
      return false;
  }
}

// Пізніший (більший ціле `n`) запис ТОГО Ж флоу, що перепідключає ТЕ САМЕ ребро (за ідентичністю до правки). Ланцюжки не йдемо — один крок.
const laterRedirectOf = (edit, edits, edgeRef) => edgeRefOk(edgeRef) && isInt(edit.n) && arr(edits).some((o) => isObj(o) && isInt(o.n) && o.n > edit.n
  && o.kind === "redirect" && o.flow === edit.flow && isObj(o.target) && edgeEq(o.target.edge, edgeRef));

/**
 * Позначка правки є у `flow.json` v3. Чиста; нічого не кидає на покручених даних. `raw` не v3 → `false` для всього, крім `note`.
 * Недійсна ціль (посилання без id) не приземлюється ніколи — навіть для `remove-*` («зникло» лише для дійсного посилання).
 * Значеннєві види — також «приземлилось», коли `edits` має ПІЗНІШИЙ запис (більший ціле `n`) тієї самої цілі (`sameTarget`).
 * Правка ребра за ідентичністю (`relabel`/`add-edge`/`remove-edge`), чиє ребро зникло, — теж приземлилась, коли пізніший запис
 * того ж флоу перепідключив (`redirect`) це саме ребро (один крок, без ланцюжків).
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
    case "add-edge": return !!edgeIn(f, tg.edge) || laterRedirectOf(edit, edits, tg.edge);
    case "add-state": return !!stateIn(nodeIn(f, tg.node), tg.state);
    case "extract": return !!flowById(raw, tg.flow) && !!nodeIn(f, tg.sub);
    case "remove-node": {
      if (!isStr(edit.flow) || !isStr(tg.node)) return false;
      const n = nodeIn(f, tg.node);
      if (!n) return true;                       // агент міг видалити й не закрити запис
      if (tg.state == null) return n.removing === true;
      if (!isStr(tg.state)) return false;
      const st = stateIn(n, tg.state);
      return !st || st.removing === true;
    }
    case "remove-edge": {
      if (!isStr(edit.flow) || !edgeRefOk(tg.edge)) return false;
      const ed = edgeIn(f, tg.edge);
      return !ed || ed.removing === true;
    }
    case "remove-flow": {
      if (!isStr(tg.flow)) return false;
      const fl = flowById(raw, tg.flow);
      return !fl || fl.removing === true;
    }
    case "anat": {
      if (!isStr(tg.page) || !isStr(tg.layer) || !isStr(tg.text)) return false;
      const pg = isObj(raw.pages) ? raw.pages[tg.page] : null;
      const it = listOf(isObj(pg) ? pg.anat : null).find((a) => a.layer === tg.layer && a.text === tg.text);
      return tg.remove === true ? !it || it.removing === true : !!it;
    }
    default: break;
  }
  // значеннєві види
  let here = false;
  if (edit.kind === "relabel") {
    const cur = currentValue(raw, edit, tg);
    here = cur !== undefined && cur === norm(tg.next);
    if (!here && cur === undefined && laterRedirectOf(edit, edits, tg.edge)) return true;
  } else if (edit.kind === "rename-flow") {
    const fl = flowById(raw, tg.flow);
    here = !!fl && norm(fl.title) === norm(tg.next);
  } else if (edit.kind === "move-flow") {
    const fl = flowById(raw, tg.flow);
    here = !!fl && (fl.parent ?? null) === (tg.parent ?? null);
  } else if (edit.kind === "redirect") {
    const e = tg.edge, to = endRaw(tg.to);
    here = END_SIDES.includes(tg.end) && edgeRefOk(e) && to !== null && listOf(f?.edges).some((x) => (tg.end === "from"
      ? x.to === e.to && x.from === to                                      // `el` не береться: перепідключення `from` його видаляє
      : x.from === e.from && x.to === to && (norm(e.el) === "" || x.el === e.el)));
  }
  if (here) return true;
  // `sameTarget` істинний лише для значеннєвих видів, тож існувальні (`add-*` тощо) перекриттям не рятуються
  return isInt(edit.n) && arr(edits).some((o) => isObj(o) && isInt(o.n) && o.n > edit.n && sameTarget(edit, o));
}

/**
 * Розподіл журналу на «живі» й «осиротілі»: осиротілі — лише НЕ взяті (`!isTaken`: статус `new` і без відповіді агента) без позначки.
 * Правка `new` із відповіддю агента — не осиротіла й не пропонується до «Прибрати»; `working`/`done` не ховаємо ніколи.
 * `raw` нечитний (не v3) → нічого не ховаємо, `unverified: true` (не можна довести, що позначки нема).
 */
// @deprecated для споживачів Т-Б15/Т-Б17a: лічильник осиротілих — `orphansOf`, стан «перекрито» — `isOverridden` (flow-revert.js); поведінка й тести тут без змін.
export function partitionLanded(edits, raw) {
  const list = Array.isArray(edits) ? edits : [];
  if (!isV3(raw)) return { live: list.slice(), orphans: [], unverified: true };
  const live = [], orphans = [];
  for (const e of list) (!isTaken(e) && !landed(raw, e, list) ? orphans : live).push(e);
  return { live, orphans, unverified: false };
}

/** id правок `new`/`working`, чиї позначки після повернення флоу не приземлені (для `note.target.restore.cancels`); `done` не скасовується.
 *  Навмисно ширше за `partitionLanded` (бере й `new` із відповіддю агента): контролер Т-Б5c фільтрує далі.
 *  Нечитний `raw` → `[]`: нічого не скасовуємо навмання. */
export function cancelledBy(edits, raw) {
  const list = Array.isArray(edits) ? edits : [];
  if (!isV3(raw)) return [];
  return list.filter((e) => isObj(e) && (e.status === "new" || e.status === "working") && !landed(raw, e, list)).map((e) => e.id);
}

/** Запис `note` про повернення флоу через історію (Т-Б5c): агент бачить, що частину правок скасовано. */
export function restoreNote({ id, n, now, sha, at, cancels, t = tr }) {
  return newEdit({ id, n, kind: "note", flow: "", target: { restore: { sha, at, cancels: cancels.slice() } },
    text: t("feRestoreText", String(sha).slice(0, 8), at), now });
}

/* ═══ Групи панелі ═══ */

/** `#N` — за номером; інакше підрядок (без регістру) у `text`, `why`, усіх відповідях і `titleOf(edit)`. Порожній запит — усе. Не обʼєкт — ніколи. */
export function matches(edit, query, titleOf = () => "") {
  if (!isObj(edit)) return false;
  const q = String(query ?? "").trim().toLowerCase();
  if (q === "") return true;
  if (q.startsWith("#")) return String(edit.n) === q.slice(1).trim();
  const hay = [edit.text, edit.why, ...repliesOf(edit).map((r) => r?.text), titleOf(edit)];
  return hay.some((s) => typeof s === "string" && s.toLowerCase().includes(q));
}

/** `{awaiting, active, done, checks}`; усередині групи — за `n` спадним. `checks` (лише обʼєкти) проходять як є (пошук їх не фільтрує). Не масив / не обʼєкти — пропускаються. */
export function groupEdits(edits, checks, { query = "", titleOf = () => "" } = {}) {
  const out = { awaiting: [], active: [], done: [], checks: arr(checks).filter(isObj) };
  for (const e of arr(edits)) {
    if (!isObj(e) || !matches(e, query, titleOf)) continue;
    (e.status === "done" ? out.done : awaiting(e) ? out.awaiting : out.active).push(e);
  }
  const key = (e) => (isInt(e.n) ? e.n : 0);
  for (const k of ["awaiting", "active", "done"]) out[k].sort((a, b) => key(b) - key(a));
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
  const open = arr(edits).filter((e) => isObj(e) && e.status !== "done");
  return arr(checks).filter(isObj).filter((c) => !open.some((e) => {
    const tg = isObj(e.target) ? e.target : {};
    if (e.kind === "note" && isObj(tg.check)) return tg.check.code === c.code && (tg.check.ref ?? null) === (c.ref ?? null);
    if (e.kind === "anat" && c.code === "anat-draft") {
      return tg.remove !== true && tg.page === c.ref && tg.layer === c.layer && tg.text === c.anatText;
    }
    return false;
  }));
}
