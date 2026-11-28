// Контролер запису Флоу 2 (етап Б, Т-Б5b): ОДНА серійна черга над двома файлами (`flow.json` і журнал `flow-edits.json`), які не можна змінити
// однією операцією. Порядок і відкат — «Запис: порядок і відкат» у плані; коротко:
//  • змістова правка: C2-перевірка читабельності → пробний `applyIntent` → ЖУРНАЛ першим (на 409 — перерахувати `n`, `id` лишити) → ЗМІСТ
//    (`saveWithRev({apply})` зі звіркою стабільних частин `{target, prev}`) → підсумок;
//  • журнал відкочується ЛИШЕ за ПЕВНОЇ відмови; непевний результат → перечитати `flow.json` і вирішити через `landed`;
//  • розкладка (`node-layout`/`edge-layout`) — лише `flow.json`, без журналу й `history`, але в тій самій черзі й стеку;
//  • скасування правки (`dropEdit`) — навпаки: ЗМІСТ першим, потім запис журналу.
// Модуль не знає DOM, `fetch` і тостів: подає `reason`, текст вирішує оболонка. НІКОЛИ не кидає.
//
// createEditController({ flowSend, flowRead, editsSend, editsRead, pages, now, rnd, t, state, accept })
//   flowSend(flow, rev, {history?}) → {status, body};  flowRead() → {flow, rev, error?}   (`flow: null` + `rev: ""` — файла нема)
//   editsSend(list, rev) → {status, body};             editsRead() → {edits, rev, error?}
//   state() → {raw, rev, flowAbsent, flowError, edits, editsRev, editsError}  (читається на початку КОЖНОЇ операції)
//   accept(st) — синхронно, у кінці кожної операції, ДО її resolve: оболонка приймає свіжий знімок обох файлів.
// Кожен результат — {ok, reason?, message?, which?, code?, edit?, inverse?, deleted?, focus?, note?, rollbackFailed?, uncertain?, state}.
import { newIds, applyIntent, revertEdit, reinstate, pruneOrphans } from "./flow-mutate.js";
import { newEdit, nextN, newEditId, newReplyId, addReply, setWhy as setWhyEdits, delegateCheck, isTaken, landed } from "./flow-edits-model.js";
import { saveWithRev } from "./flow-save.js";

const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
const msgOf = (e) => { try { const m = e && e.message; return typeof m === "string" ? m : String(e); } catch { return "error"; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const normEl = (v) => (v === undefined || v === null ? "" : v);

/** Порівняння JSON-значень без урахування порядку ключів. */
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

/** Стабільні частини правки для звірки «агент не змінив ціль між журналом і змістом»: `target` і `prev` БЕЗ `prev.shifted` (розсув клітинок залежить від зайнятості
 *  на момент накладання і не є «ціллю»). `text` не порівнюється. */
const stableOf = (e) => ({ target: e?.target ?? null, prev: isObj(e?.prev) ? Object.fromEntries(Object.entries(e.prev).filter(([k]) => k !== "shifted")) : (e?.prev ?? null) });
export const sameStable = (a, b) => deq(stableOf(a), stableOf(b));

export const HISTORY_MAX = 120;
/** Текст для історії ітерації: до 120 кодових точок (без одинокого сурогата), довший — перші 119 + «…». Рівно так само чистить сервер. */
export function historyText(text, prefix = "") {
  const chars = Array.from(prefix + String(text ?? ""));
  return chars.length > HISTORY_MAX ? chars.slice(0, HISTORY_MAX - 1).join("") + "…" : chars.join("");
}

/** Відповідей у гілці правки не більше за це (сервер відхиляє 201-шу). */
export const REPLIES_MAX = 200;
const STACK_MAX = 50;
/** Причини відмови, за яких «прибрати власну чернетку» (Р9) не відкат створення, а звичайне `removing` + нова правка. */
const R9_FALLBACK = new Set(["taken", "gone", "blocked", "has-children", "bad-intent", "no-node", "no-flow"]);

export function createEditController({ flowSend, flowRead, editsSend, editsRead, pages, now, rnd, t, state, accept }) {
  let tail = Promise.resolve(), pending = 0;
  let last = null;                                             // останній відомий знімок (запасний, коли перечитування не вдалось)
  let undoList = [], redoList = [], scope = null;              // мінімальний стек Т-Б5b; Т-Б5c заміняє його на `createUndoStack`

  /* ═══ Знімок обох файлів ═══ */
  const tryAsync = async (fn) => { try { return await fn(); } catch (e) { return { thrown: msgOf(e) }; } };
  async function readFlowSnap() {
    const r = await tryAsync(() => flowRead());
    if (!isObj(r) || r.thrown !== undefined) return null;
    const rev = typeof r.rev === "string" ? r.rev : "";
    if (r.error) return { raw: null, rev, flowAbsent: false, flowError: String(r.error) };
    const absent = (r.flow === null || r.flow === undefined) && rev === "";
    return { raw: r.flow ?? null, rev, flowAbsent: absent, flowError: r.flow === null || r.flow === undefined ? (absent ? null : "unreadable") : null };
  }
  async function readEditsSnap() {
    const r = await tryAsync(() => editsRead());
    if (!isObj(r) || r.thrown !== undefined) return null;
    const rev = typeof r.rev === "string" ? r.rev : "";
    if (r.error) return { edits: [], editsRev: rev, editsError: String(r.error) };
    return { edits: arr(r.edits), editsRev: rev, editsError: Array.isArray(r.edits) ? null : "unreadable" };
  }
  /** Свіжий знімок; файл, який не вдалось перечитати, лишається за попереднім знанням (`last`), а коли його нема — із позначкою помилки. */
  async function snapshot() {
    const [f, e] = [await readFlowSnap(), await readEditsSnap()];
    const prev = last ?? {};
    const snap = {
      ...(f ?? (prev.rev !== undefined ? { raw: prev.raw ?? null, rev: prev.rev, flowAbsent: !!prev.flowAbsent, flowError: prev.flowError ?? null } : { raw: null, rev: "", flowAbsent: false, flowError: "unreadable" })),
      ...(e ?? (prev.editsRev !== undefined ? { edits: arr(prev.edits), editsRev: prev.editsRev, editsError: prev.editsError ?? null } : { edits: [], editsRev: "", editsError: "unreadable" })),
    };
    last = snap;
    return snap;
  }
  /** Що ми самі щойно записали — запасне знання на випадок, якщо кінцеве перечитування не вдасться. */
  const knowFlow = (raw, rev) => { last = { ...(last ?? { edits: [], editsRev: "", editsError: null }), raw, rev, flowAbsent: false, flowError: null }; };
  const knowEdits = (edits, rev) => { last = { ...(last ?? { raw: null, rev: "", flowAbsent: false, flowError: null }), edits, editsRev: rev, editsError: null }; };

  /* ═══ Черга ═══ */
  function run(fn) {
    pending += 1;
    const p = tail.then(async () => {
      let res;
      try { res = await fn(); } catch (e) { res = { ok: false, reason: "error", message: msgOf(e) }; }
      if (!isObj(res)) res = { ok: false, reason: "error" };
      let st;
      try { st = await snapshot(); } catch { st = last; }
      res.state = st;
      try { accept(st); } catch { /* оболонка не має права зламати чергу */ }
      return res;
    }).finally(() => { pending -= 1; });
    tail = p.then(() => {}, () => {});
    return p;
  }

  const startState = () => {
    const s = state();
    if (!isObj(s)) throw new Error("state");
    if (last === null) last = s;
    return s;
  };

  /** C2: запис дозволено лише коли ОБИДВА файли прочитані. `layout` — лише `flow.json` (журналу розкладка не торкається). → `null` | відмова. */
  function gate(st, { layout = false } = {}) {
    if (st.flowError) return { ok: false, reason: "unreadable", which: "flow", message: String(st.flowError) };
    if (!layout && st.editsError) return { ok: false, reason: "unreadable", which: "edits", message: String(st.editsError) };
    if (st.flowAbsent === true) return st.rev === "" ? null : { ok: false, reason: "unreadable", which: "flow" };
    if (!isObj(st.raw)) return { ok: false, reason: "unreadable", which: "flow" };      // не обʼєкт — побитий, не порожній
    return null;
  }

  /* ═══ Журнал: запис з одним повтором на 409 stale ═══ */
  /** Класифікація відповіді журналу: {ok, rev} | {stale} | {reason, certain, message}. `409 unreadable` і `503 busy` — певні відмови, НЕ повторюються. */
  function classifyJournal(resp) {
    const status = resp?.status, body = isObj(resp?.body) ? resp.body : null;
    if (body?.ok === true) return { ok: true, rev: typeof body.rev === "string" ? body.rev : "" };
    if (status === 409 && body?.code === "stale") return { stale: true };
    const code = typeof body?.code === "string" && body.code !== "" ? body.code : null;
    const certain = code !== null && ((Number.isInteger(status) && status >= 400 && status < 500) || (status === 503 && code === "busy"));
    return { reason: certain ? code : "error", certain, message: typeof body?.error === "string" ? body.error : undefined, ...(code ? { code } : {}) };
  }
  /**
   * `build(list, attempt)` → `{list, meta?}` | `{fail: {reason, …}}` (кидати може: це `bad-intent`). Стартує з `edits0`/`rev0`; на 409 stale — читає свіжий журнал і накладає ТУ САМУ
   * операцію ще раз (один повтор). → `{ok, edits, rev, meta}` | `{ok:false, reason, certain, which:"edits", …}`; `certain` — журнал певно НЕ змінено.
   */
  async function writeJournal(edits0, rev0, build) {
    let edits = edits0, rev = rev0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let b;
      try { b = build(edits, attempt); } catch (e) { return { ok: false, reason: "bad-intent", certain: true, which: "edits", message: msgOf(e) }; }
      if (b.fail) return { ok: false, certain: true, which: "edits", ...b.fail };
      let resp;
      try { resp = await editsSend(b.list, rev); } catch (e) { return { ok: false, reason: "error", certain: false, which: "edits", message: msgOf(e) }; }
      const c = classifyJournal(resp);
      if (c.ok) { knowEdits(b.list, c.rev); return { ok: true, edits: b.list, rev: c.rev, meta: b.meta }; }
      if (c.stale) {
        if (attempt === 1) return { ok: false, reason: "stale", certain: true, which: "edits" };
        const fresh = await tryAsync(() => editsRead());
        if (!isObj(fresh) || fresh.thrown !== undefined || fresh.error || !Array.isArray(fresh.edits) || typeof fresh.rev !== "string") {
          return { ok: false, reason: "unreadable", certain: true, which: "edits", message: fresh?.thrown ?? (fresh?.error ? String(fresh.error) : undefined) };
        }
        edits = fresh.edits; rev = fresh.rev;
        continue;
      }
      return { ok: false, reason: c.reason, certain: c.certain, which: "edits", message: c.message, ...(c.code ? { code: c.code } : {}) };
    }
    return { ok: false, reason: "stale", certain: true, which: "edits" };
  }
  /** Свіжий журнал із сервера (рішення «взято» ухвалюється на ньому, а не на знімку оболонки). → `{edits, rev}` | відмова. */
  async function freshEdits() {
    const s = await readEditsSnap();
    if (!s) return { ok: false, reason: "unreadable", which: "edits" };
    if (s.editsError) return { ok: false, reason: "unreadable", which: "edits", message: s.editsError };
    return { ok: true, edits: s.edits, rev: s.editsRev };
  }
  async function freshFlow() {
    const s = await readFlowSnap();
    if (!s) return { ok: false, reason: "unreadable", which: "flow" };
    const g = gate({ ...s, edits: [], editsError: null }, { layout: true });
    return g ?? { ok: true, raw: s.raw, rev: s.rev, absent: s.flowAbsent };
  }
  /** Прибрати запис журналу за id (відкат за певною відмовою змісту) на свіжому журналі. → `true`, коли запису в журналі більше нема. */
  async function rollbackJournal(id) {
    const fe = await freshEdits();
    if (!fe.ok) return false;
    if (!fe.edits.some((e) => e?.id === id)) return true;
    const w = await writeJournal(fe.edits, fe.rev, (list) => ({ list: list.filter((e) => e?.id !== id) }));
    return w.ok;
  }

  /* ═══ Зміст: saveWithRev із запасним читанням ═══ */
  const saveFlow = ({ raw, rev, apply, history }) => saveWithRev({ raw, rev, apply, history, send: flowSend, read: flowRead });
  /** Відмова `saveWithRev` → поля результату контролера (`unreadable`/`busy` сервера стають `reason`; решта кодів — у `code`). */
  function failOf(r) {
    const code = typeof r.code === "string" ? r.code : undefined;
    const reason = r.reason === "error" && (code === "unreadable" || code === "busy") ? code : r.reason;
    return { ok: false, reason, ...(r.message !== undefined ? { message: r.message } : {}), ...(code ? { code } : {}), ...(reason === "unreadable" ? { which: "flow" } : {}),
      ...(r.node !== undefined ? { node: r.node } : {}) };
  }

  /** Запис, який ми зберігаємо в журналі, але з `prev` тієї спроби, що справді ліг у файл. */
  const entryFrom = (E, applied) => (isObj(applied?.edit) ? { ...E, prev: applied.edit.prev ?? null } : E);

  /* ═══ Стек Cmd+Z (мінімальний; Т-Б5c заміняє) ═══ */
  const pushStack = (rec) => { undoList.push(rec); if (undoList.length > STACK_MAX) undoList.shift(); redoList = []; };

  /* ═══ Видалення власної чернетки (Р9) і скасування правки ═══ */
  /**
   * Скасувати запис журналу: ЗМІСТ першим (`revertEdit`), потім видалення запису й чистка осиротілих. Рішення «взято» — на СВІЖОМУ журналі.
   * → `{ok, record, removed?, note?}` | відмова. `history`: `false` — без запису в історію (Р9), інакше `"↶ " + текст`.
   */
  async function revertRecord(id, { history }) {
    const fe = await freshEdits();
    if (!fe.ok) return fe;
    const rec = fe.edits.find((e) => e?.id === id);
    if (!rec) return { ok: false, reason: "gone" };
    if (isTaken(rec)) return { ok: false, reason: "taken" };
    const ff = await freshFlow();
    if (!ff.ok) return ff;
    const trial = revertEdit(ff.raw, rec);
    if (!trial.ok) return { ok: false, reason: trial.reason, ...(trial.message !== undefined ? { message: trial.message } : {}) };
    let newRaw = trial.raw, removed = trial.removed, note = trial.skipped ? (trial.note ?? (rec.kind === "note" ? undefined : "skipped")) : undefined;
    if (!trial.skipped) {
      let applied = null;
      const r = await saveFlow({ raw: ff.raw, rev: ff.rev, history: history ? historyText(rec.text, "↶ ") : undefined,
        apply: (fresh) => { const x = revertEdit(fresh, rec); if (x.ok) applied = x; return x; } });
      if (r.ok) { newRaw = r.raw; knowFlow(r.raw, r.rev); removed = applied?.removed ?? removed; }
      else if (r.uncertain) {
        // не знаємо, чи ліг відкат: перечитати й подивитись, чи він уже «у початковому стані»
        const again = await freshFlow();
        const chk = again.ok ? revertEdit(again.raw, rec) : null;
        if (!(chk && chk.ok && chk.skipped === true && chk.note === undefined)) return { ...failOf(r), uncertain: true };
        newRaw = again.raw; note = "lost-response";
      } else return failOf(r);
    }
    const w = await writeJournal(fe.edits, fe.rev, (list) => {
      const cur = list.find((e) => e?.id === id);
      if (cur && isTaken(cur)) return { fail: { reason: "taken" } };           // агент устиг узяти між змістом і видаленням запису: сервер відмовив би так само
      return { list: pruneOrphans(list.filter((e) => e?.id !== id), newRaw) };
    });
    if (!w.ok) return { ok: false, reason: w.reason, which: "edits", contentReverted: true, ...(w.message !== undefined ? { message: w.message } : {}) };
    return { ok: true, record: rec, removed, ...(note ? { note } : {}) };
  }

  /** Запис журналу, який створив ціль цього `remove-*` (і ще не взято, і ще приземлений) — кандидат на відкат замість `removing` (Р9). */
  function findOwnCreate(st, intent) {
    const hit = (e) => {
      if (!isObj(e) || isTaken(e) || !isObj(e.target) || e.flow !== intent.flow && e.kind !== "add-flow") return false;
      const tg = e.target;
      if (intent.op === "remove-node") {
        if (intent.state !== undefined && intent.state !== null) return e.kind === "add-state" && tg.node === intent.node && tg.state === intent.state;
        return (e.kind === "add-screen" || e.kind === "add-decision") && tg.node === intent.node;
      }
      if (intent.op === "remove-edge") return e.kind === "add-edge" && isObj(tg.edge) && isObj(intent.edge) && tg.edge.from === intent.edge.from && tg.edge.to === intent.edge.to && normEl(tg.edge.el) === normEl(intent.edge.el);
      if (intent.op === "remove-flow") return e.kind === "add-flow" && tg.flow === intent.flow;
      return false;
    };
    const found = arr(st.edits).filter(hit).filter((e) => landed(st.raw, e, st.edits));
    return found.length ? found.reduce((a, b) => ((b.n ?? 0) > (a.n ?? 0) ? b : a)) : null;
  }

  /* ═══ commit ═══ */
  async function commitOp(intent, opts) {
    const o = isObj(opts) ? opts : {};
    const st = startState();
    const isLayout = isObj(intent) && (intent.op === "node-layout" || intent.op === "edge-layout");
    const blocked = gate(st, { layout: isLayout });
    if (blocked) return blocked;
    const raw0 = st.flowAbsent === true ? null : st.raw;
    const ids = isObj(o.ids) ? o.ids : newIds(rnd);                  // раз на намір: повтори їх зберігають
    const ctx = () => ({ ids, pages: pages(), t: o.t ?? t, now });
    const trial = applyIntent(raw0, intent, ctx());
    if (!trial.ok) return { ok: false, reason: trial.reason, ...(trial.message !== undefined ? { message: trial.message } : {}), ...(trial.node !== undefined ? { node: trial.node } : {}) };

    /* розкладка: лише flow.json, без журналу й історії */
    if (trial.edit === null) {
      const r = await saveFlow({ raw: raw0, rev: st.rev, apply: (fresh) => applyIntent(fresh, intent, ctx()) });
      if (!r.ok) return { ...failOf(r), ...(r.uncertain ? { uncertain: true } : {}) };
      knowFlow(r.raw, r.rev);
      const inverse = r.applied?.inverse ?? trial.inverse;
      const res = { ok: true, edit: null, inverse, ...(r.applied?.focus ?? trial.focus ? { focus: r.applied?.focus ?? trial.focus } : {}) };
      if (!o.noStack && !o.fromRedo) { res.stack = { type: "layout", intent, inverse }; pushStack(res.stack); }
      return res;
    }

    /* «прибрати» власну новостворену ціль = відкат створювальної правки (Р9) — без історії й без нового запису */
    if (intent.op === "remove-node" || intent.op === "remove-edge" || intent.op === "remove-flow") {
      const own = findOwnCreate(st, intent);
      if (own) {
        const d = await revertRecord(own.id, { history: false });
        if (d.ok) {
          const res = { ok: true, edit: null, deleted: { record: d.record, removed: d.removed ?? null }, ...(d.note ? { note: d.note } : {}) };
          if (d.removed && !o.noStack && !o.fromRedo) { res.stack = { type: "delete-draft", intent, record: d.record, removed: d.removed }; pushStack(res.stack); }
          return res;
        }
        if (!R9_FALLBACK.has(d.reason)) return d;                    // нечитний файл / помилка мережі — не гадаємо, чи «взято»
      }
    }

    /* журнал першим */
    const te = trial.edit, at = now();
    let editId = null;
    const jw = await writeJournal(st.edits, st.editsRev, (list) => {
      const taken = new Set(list.map((e) => e?.id));
      if (editId === null || taken.has(editId)) editId = newEditId(taken, rnd);        // `id` лишається на повторі (змінюється лише при колізії зі свіжим списком)
      const e = newEdit({ id: editId, n: nextN(list), kind: te.kind, flow: te.flow, target: te.target, text: te.text, prev: te.prev ?? null, now: at });
      return { list: [...list, e], meta: { entry: e } };
    });
    if (!jw.ok) return { ok: false, reason: jw.reason, which: "edits", ...(jw.message !== undefined ? { message: jw.message } : {}), ...(jw.code ? { code: jw.code } : {}), ...(jw.certain ? {} : { uncertain: true }) };
    const E = jw.meta.entry;
    if (intent.op === "note") {                                       // нотатка змісту не торкається: лише журнал
      const res = { ok: true, edit: E, ...(trial.focus ? { focus: trial.focus } : {}) };
      if (!o.noStack && !o.fromRedo) { res.stack = { type: "edit", editId: E.id, id: E.id, intent, ids }; pushStack(res.stack); }
      return res;
    }

    /* зміст: той самий намір на СВІЖОМУ файлі + звірка стабільних частин із записом журналу */
    const r = await saveFlow({ raw: raw0, rev: st.rev, history: historyText(E.text),
      apply: (fresh) => {
        const x = applyIntent(fresh, intent, ctx());
        if (!x.ok) return x;
        if (!isObj(x.edit) || !sameStable(x.edit, E)) return { ok: false, reason: "changed-meanwhile" };
        return x;
      } });
    const written = jw.edits;
    if (r.ok) {
      knowFlow(r.raw, r.rev);
      const entry = entryFrom(E, r.applied);
      const focus = r.applied?.focus ?? trial.focus;
      const res = { ok: true, edit: entry, ...(focus ? { focus } : {}) };
      if (!o.noStack && !o.fromRedo) { res.stack = { type: "edit", editId: E.id, id: E.id, intent, ids }; pushStack(res.stack); }
      return res;
    }
    if (!r.uncertain) {                                               // певна відмова: нічого не записано → журнал відкочуємо
      const rolled = await rollbackJournal(E.id);
      return { ...failOf(r), ...(rolled ? {} : { rollbackFailed: true }) };
    }
    /* непевний результат: перечитати flow.json; приземлилось → лишити; ні → відкат; не вдалось перечитати → запис лишається (фільтр Р19) */
    const again = await freshFlow();
    if (!again.ok) return { ok: false, reason: "unknown", uncertain: true, message: r.message };
    const entry = entryFrom(E, r.applied);
    if (landed(again.raw, entry, written)) {
      knowFlow(again.raw, again.rev);
      const res = { ok: true, edit: entry, note: "lost-response", ...(trial.focus ? { focus: trial.focus } : {}) };
      if (!o.noStack && !o.fromRedo) { res.stack = { type: "edit", editId: E.id, id: E.id, intent, ids }; pushStack(res.stack); }
      return res;
    }
    const rolled = await rollbackJournal(E.id);
    return { ...failOf(r), ...(rolled ? {} : { rollbackFailed: true }) };
  }

  /* ═══ Журнальні операції ═══ */
  const journalGate = (st) => (st.editsError ? { ok: false, reason: "unreadable", which: "edits", message: String(st.editsError) } : null);
  const failJ = (jw) => ({ ok: false, reason: jw.reason, which: "edits", ...(jw.message !== undefined ? { message: jw.message } : {}), ...(jw.code ? { code: jw.code } : {}), ...(jw.certain ? {} : { uncertain: true }) });

  async function replyOp(id, text, author) {
    const st = startState();
    const g = journalGate(st); if (g) return g;
    let rid = null;
    const w = await writeJournal(st.edits, st.editsRev, (list) => {
      const rec = list.find((e) => e?.id === id);
      if (!rec) return { fail: { reason: "gone" } };
      const replies = arr(rec.replies);
      if (replies.length >= REPLIES_MAX) return { fail: { reason: "too-many-replies" } };
      const taken = new Set(replies.map((x) => x?.id));
      if (rid === null || taken.has(rid)) rid = newReplyId(taken, rnd);
      try { return { list: addReply(list, id, { author, text, now: now(), rid }) }; }
      catch (e) { return { fail: { reason: "bad-reply", message: msgOf(e) } }; }
    });
    return w.ok ? { ok: true, edit: w.edits.find((e) => e?.id === id) } : failJ(w);
  }
  async function setWhyOp(id, why) {
    const st = startState();
    const g = journalGate(st); if (g) return g;
    const w = await writeJournal(st.edits, st.editsRev, (list) => {
      const rec = list.find((e) => e?.id === id);
      if (!rec) return { fail: { reason: "gone" } };
      if (isTaken(rec)) return { fail: { reason: "taken" } };
      try { return { list: setWhyEdits(list, id, why) }; } catch (e) { return { fail: { reason: "bad-why", message: msgOf(e) } }; }
    });
    return w.ok ? { ok: true, edit: w.edits.find((e) => e?.id === id) } : failJ(w);
  }
  async function delegateOp(check) {
    const st = startState();
    const g = journalGate(st); if (g) return g;
    let id = null;
    const at = now();
    const w = await writeJournal(st.edits, st.editsRev, (list) => {
      const taken = new Set(list.map((e) => e?.id));
      if (id === null || taken.has(id)) id = newEditId(taken, rnd);
      const e = delegateCheck(check, { id, n: nextN(list), now: at });
      return { list: [...list, e], meta: { entry: e } };
    });
    return w.ok ? { ok: true, edit: w.meta.entry } : failJ(w);
  }
  async function removeOrphansOp() {
    const fe = await freshEdits(); if (!fe.ok) return fe;
    const ff = await freshFlow(); if (!ff.ok) return ff;
    const kept = pruneOrphans(fe.edits, ff.raw);
    if (kept.length === fe.edits.length) return { ok: true, count: 0 };
    const w = await writeJournal(fe.edits, fe.rev, (list) => ({ list: pruneOrphans(list, ff.raw) }));
    return w.ok ? { ok: true, count: fe.edits.length - kept.length } : failJ(w);
  }

  /** Чи все, що прибрав відкат (`removed`), знову є у файлі (`reinstate` мовчки пропускає ребра без кінців — тоді повертати нікуди). */
  function restored(raw, removed) {
    const flows = arr(raw?.flows);
    if (arr(removed.flows).some((f) => !flows.some((x) => isObj(x) && x.id === f.raw?.id))) return false;
    const host = flows.filter((x) => isObj(x) && x.id === removed.flow);
    if (host.length !== 1) return arr(removed.nodes).length + arr(removed.edges).length + arr(removed.states).length === 0;
    const nodes = arr(host[0].nodes);
    if (arr(removed.nodes).some((n) => !nodes.some((x) => isObj(x) && x.id === n.raw?.id))) return false;
    if (arr(removed.states).some((s) => !arr(nodes.find((x) => isObj(x) && x.id === s.node)?.states).some((x) => isObj(x) && x.id === s.raw?.id))) return false;
    return arr(removed.edges).every((e) => arr(host[0].edges).some((x) => deq(x, e.raw)));
  }
  async function undeleteOp(entry) {
    const record = entry?.record, removed = entry?.removed;
    if (!isObj(record) || !isObj(removed)) return { ok: false, reason: "bad-intent" };
    const fe = await freshEdits(); if (!fe.ok) return fe;
    const ff = await freshFlow(); if (!ff.ok) return ff;
    let renumbered = false, entryOut = record;
    const jw = await writeJournal(fe.edits, fe.rev, (list) => {
      if (list.some((e) => e?.id === record.id)) return { list, meta: { entry: record } };          // уже на місці (ідемпотентно)
      const clash = list.some((e) => isObj(e) && e.n === record.n);
      renumbered = clash;
      entryOut = clash ? { ...record, n: nextN(list) } : record;
      const at = list.findIndex((e) => isObj(e) && Number.isInteger(e.n) && e.n > entryOut.n);
      const out = list.slice(); out.splice(at < 0 ? out.length : at, 0, entryOut);
      return { list: out, meta: { entry: entryOut } };
    });
    if (!jw.ok) return failJ(jw);
    const r = await saveFlow({ raw: ff.raw, rev: ff.rev, apply: (fresh) => { const raw = reinstate(fresh, removed); return restored(raw, removed) ? { ok: true, raw } : { ok: false, reason: "blocked" }; } });
    if (r.ok) { knowFlow(r.raw, r.rev); return { ok: true, edit: entryOut, ...(renumbered ? { note: "renumbered" } : {}) }; }
    if (!r.uncertain) { const rolled = await rollbackJournal(record.id); return { ...failOf(r), ...(rolled ? {} : { rollbackFailed: true }) }; }
    const again = await freshFlow();
    if (!again.ok) return { ok: false, reason: "unknown", uncertain: true };
    if (restored(again.raw, removed)) { knowFlow(again.raw, again.rev); return { ok: true, edit: entryOut, note: "lost-response", ...(renumbered ? { renumbered: true } : {}) }; }
    const rolled = await rollbackJournal(record.id);
    return { ...failOf(r), ...(rolled ? {} : { rollbackFailed: true }) };
  }

  const unsupported = () => run(async () => ({ ok: false, reason: "unsupported" }));      // undo/redo/restore — Т-Б5c

  return {
    commit: (intent, opts) => run(() => commitOp(intent, opts)),
    dropEdit: (id) => run(async () => {
      const d = await revertRecord(id, { history: true });
      return d.ok ? { ok: true, edit: d.record, ...(d.note ? { note: d.note } : {}) } : d;
    }),
    undelete: (entry) => run(() => undeleteOp(entry)),
    reply: (id, text, author) => run(() => replyOp(id, text, author)),
    setWhy: (id, why) => run(() => setWhyOp(id, why)),
    delegate: (check) => run(() => delegateOp(check)),
    removeOrphans: () => run(removeOrphansOp),
    busy: () => pending > 0,
    undo: unsupported,
    redo: unsupported,
    restore: unsupported,
    stackSize: () => ({ undo: undoList.length, redo: redoList.length }),
    setScope: (key) => { if (key !== scope) { scope = key; undoList = []; redoList = []; } },
  };
}
