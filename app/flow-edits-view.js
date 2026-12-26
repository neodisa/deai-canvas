// Панель «Агент» (Флоу 2, етап Б, Т-Б15): чиста модель (`panelModel`), розмітка рядком (`panelHTML`), прив'язка подій (`bindAgentPanel`)
// і маршрутизація подій у контролер запису (`routePanelEvent`). Оболонка лише монтує це в `#agent-panel` (Т-Б16) і пересилає події (Т-Б17a).
// Модуль чистий: ні DOM, ні мережі на імпорті; DOM торкаються лише `renderAgentPanel`/`bindAgentPanel`/`disposeAgentPanel`, що приймають елемент.
// Усі рядки UI — через `t()`; кириличних літералів тут нема.
//
// Джерела: `sources = [{source:'flow', edits, raw, ctl?}]` — етап Б дає одне; етап В додасть 'pin' | 'team' | 'tuner' без зміни підпису моделі.
// Нормалізований елемент: { key:'flow:e12', source, id, n, type:'edit'|'revert'|'check', state:'awaiting'|'working'|'new'|'done'|'withdrawn',
//   title, where, flow, nodes, edge, diff:{was,now}|null, thread:[{who,name,text}], last, askFirst, canUndo, canHistory, canEdit, haystack, edit }.
//   `canEdit` — ✎: власна проста нотатка (не взята, не знята) і пін агента, поки не закритий; правки-описи, службові нотатки, командні й тюнер — ні.
import { teamGroupNoteHTML, teamMadeHTML } from "./agent-team-cards.js";
import { modeName } from "./agent-views.js";
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { keyHint } from "./key-hint.js";
import { agentMarkSlot, mountMarks, disposeAgentMarks } from "./agent-mark.js";
import { bubbleHTML } from "./ds-bubble.js";
import { attachReplyField, clearReply, growReply, replyFieldHTML } from "./ds-reply.js";
import { awaiting, isTaken, isV3, visibleChecks } from "./flow-edits-model.js";
import { orphansOf, isOverridden } from "./flow-revert.js";

const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === "string" ? x : "");
const isOther = (s) => typeof s === "string" && s !== "" && s !== "flow";   // Т-В18: pin | team | tuner
/** Автор відповіді власника без імені в профілі: мовно-нейтральне службове слово (не `t()` — мова може змінитись). Читається як «я» (показується `agYou`). */
export const OWNER_AUTHOR = "owner";
const repliesOf = (e) => arr(e?.replies).filter(isObj);

/* ═══ Допоміжне ═══ */

/** `HH:MM` локального часу з ISO-рядка; не дата → рядок як є (нічого не вигадуємо). */
export function clockOf(at) {
  const s = str(at);
  const d = new Date(s);
  if (s === "" || Number.isNaN(d.getTime())) return s;
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** id → `{sha, at}` для записів, яких торкнулась нотатка відновлення (`target.restore.cancels`); пізніша нотатка перекриває. */
export function withdrawnMap(edits) {
  const map = new Map();
  for (const e of arr(edits)) {
    const r = isObj(e) && e.kind === "note" && isObj(e.target) ? e.target.restore : null;
    if (!isObj(r)) continue;
    for (const id of arr(r.cancels)) if (typeof id === "string") map.set(id, { sha: str(r.sha), at: str(r.at) });
  }
  return map;
}

/** Вузли, яких стосується правка (для скоупу, бейджів і пошуку): унікальні, у порядку знаходження. */
export function nodesOf(e) {
  const tg = isObj(e?.target) ? e.target : {};
  const out = [];
  const add = (v) => { if (typeof v === "string" && v !== "" && !out.includes(v)) out.push(v); };
  add(tg.node);
  if (isObj(tg.edge)) { add(tg.edge.from); add(tg.edge.to); }
  add(tg.from); add(typeof tg.to === "string" ? tg.to : null);
  if (isObj(tg.to)) add(tg.to.node);
  if (isObj(e?.prev)) add(e.prev.node);
  if (isObj(tg.check) && typeof tg.check.ref === "string") add(tg.check.ref.split("#")[0]);
  return out;
}

const KIND_TOKEN = { go: "fxActClick", when: "fxActWhen", back: "fxActBack" };

/** «Було / Стало» для значеннєвих і видаляльних правок; решта (додавання, нотатки, анатомія) → `null`. */
export function diffOf(e, lookup, t = tr) {
  if (!isObj(e)) return null;
  const tg = isObj(e.target) ? e.target : {}, prev = isObj(e.prev) ? e.prev : {}, L = isObj(lookup) ? lookup : {};
  const flowTitle = (id) => (typeof L.flowTitle === "function" ? str(L.flowTitle(id)) : "");
  const nodeLabel = (id) => (typeof L.nodeLabel === "function" ? str(L.nodeLabel(e.flow, id)) : "");
  const edgeText = (ed) => (typeof L.edgeText === "function" ? str(L.edgeText(e.flow, ed)) : "");
  const parentTitle = (id) => (id === null || id === undefined || id === "" ? t("agTopLevel") : flowTitle(id));
  switch (e.kind) {
    case "relabel": {
      if (tg.field === "kind") {
        const tok = (v) => t(KIND_TOKEN[v ?? "go"] ?? KIND_TOKEN.go);
        return { was: tok(prev.value), now: tg.next === "when" && tg.when ? `${tok("when")} · ${tg.when}` : tok(tg.next) };
      }
      return { was: str(prev.value), now: str(tg.next) };
    }
    case "rename-flow": return { was: str(prev.value), now: str(tg.next) };
    case "move-flow": return { was: parentTitle(prev.parent), now: parentTitle(tg.parent) };
    case "redirect": {
      const was = nodeLabel(prev.node), now = nodeLabel(isObj(tg.to) ? tg.to.node : null);
      return was !== "" && now !== "" ? { was, now } : { was: was || edgeText(tg.edge), now: now || edgeText(tg.edge) };
    }
    case "remove-node": return { was: nodeLabel(tg.node), now: t("agRemoved") };
    case "remove-edge": return { was: edgeText(tg.edge), now: t("agRemoved") };
    case "remove-flow": return { was: flowTitle(tg.flow), now: t("agRemoved") };
    default: return null;
  }
}

/** Перевірки полотна для відкритого флоу: його власні + глобальні (`flow: null`) — D9. */
export const checksFor = (checks, flowId) => arr(checks).filter((c) => isObj(c) && (c.flow === null || c.flow === undefined || c.flow === flowId));

const typeOf = (e) => (e.kind === "note" && isObj(e.target) && isObj(e.target.restore) ? "revert" : e.kind === "note" && isObj(e.target) && isObj(e.target.check) ? "check" : "edit");

/* ═══ Модель ═══ */

function itemsOf(src, ctx) {
  // Т-В17: готові елементи джерел pin/team/tuner (їх нормалізує agent-sources.js) — як є.
  if (Array.isArray(src?.items)) return { items: src.items.filter(isObj), orphans: 0 };
  const edits = arr(src?.edits).filter(isObj), raw = src?.raw ?? null;
  const gone = withdrawnMap(edits);
  const orph = new Set(orphansOf(edits, raw));
  const verified = isV3(raw);
  const { lookup, me, t } = ctx;
  const out = [];
  for (const e of edits) {
    if (orph.has(e)) continue;
    const type = typeOf(e);
    const cancelled = e.status !== "done" && gone.has(e.id);
    const state = cancelled ? "withdrawn" : e.status === "done" ? "done" : awaiting(e) ? "awaiting" : e.status === "working" ? "working" : "new";
    const ov = state === "new" && isOverridden(e, raw, edits);
    const flowTitle = typeof lookup?.flowTitle === "function" ? str(lookup.flowTitle(e.flow)) : "";
    let where = type === "revert" ? t("agRevertNow", clockOf(e.target.restore.at)) : flowTitle;
    if (ov) where += t("agOverridden");
    else if (!verified && state === "new" && !isTaken(e) && e.kind !== "note") where += t("agUnverified");
    if (state === "withdrawn") where += t("agWithdrawn", clockOf(gone.get(e.id).at));
    const diff = diffOf(e, lookup, t);
    const thread = [];
    if (str(e.why) !== "") thread.push({ who: "me", name: t("agYou"), text: e.why });
    for (const r of repliesOf(e)) {
      if (r.agent === true) thread.push({ who: "agent", name: t("agTitle"), text: str(r.text) });
      else if (!me || !str(r.author) || r.author === me || r.author === OWNER_AUTHOR) thread.push({ who: "me", name: t("agYou"), text: str(r.text) });
      else thread.push({ who: "other", name: r.author, text: str(r.text) });
    }
    const nodes = nodesOf(e);
    const rs = repliesOf(e), lastR = rs[rs.length - 1];
    const own = e.by === "owner";
    const it = {
      key: `${str(src?.source) || "flow"}:${e.id}`, source: str(src?.source) || "flow", id: e.id, n: e.n, at: Date.parse(str(e.at)) || 0, type, state, title: str(e.text), where, flow: str(e.flow), nodes,
      edge: isObj(e.target) && isObj(e.target.edge) ? e.target.edge : null, diff, thread,
      last: state === "awaiting" && lastR ? str(lastR.text) : "",
      askFirst: own && e.status === "new" && rs.length === 0 && str(e.why) === "",
      canUndo: own && !isTaken(e) && state === "new" && !ov && type !== "revert",
      canHistory: isTaken(e) && type === "edit" && e.kind !== "note" && state !== "withdrawn",
      canEdit: own && type === "edit" && e.kind === "note" && !isTaken(e) && state !== "withdrawn",
      overridden: ov, edit: e,
    };
    const labels = nodes.map((n) => (typeof lookup?.nodeLabel === "function" ? str(lookup.nodeLabel(e.flow, n)) : ""));
    it.haystack = [it.title, it.where, flowTitle, diff?.was, diff?.now, ...thread.map((x) => x.text), ...thread.map((x) => x.name), "#" + e.n, ...labels]
      .filter((x) => typeof x === "string").join(" ").toLowerCase();
    out.push(it);
  }
  return { items: out, orphans: orph.size };
}

export const matchesQuery = (it, query) => {
  const q = str(query).trim().toLowerCase();
  if (q === "") return true;
  if (q.startsWith("#")) return String(it.n) === q.slice(1).trim();
  return it.haystack.includes(q);
};
export const inScope = (it, scope) => !scope || (it.nodes.includes(scope.node) && (scope.flow === undefined || scope.flow === null || it.flow === scope.flow));

const byWhen = (a, b) => ((Number(b.at) || 0) - (Number(a.at) || 0)) || ((Number(b.n) || 0) - (Number(a.n) || 0));

/** Перевірки → рядки (`delegated`: уже доручена відкритою правкою `note`). */
function checkRows(checks, allEdits, flowId, lookup) {
  const rows = checksFor(checks, flowId);
  const visible = new Set(visibleChecks(rows, allEdits));
  return rows.map((c) => {
    const ref = c.ref ?? null;
    return {
      key: `check:${str(c.code)}:${str(ref)}:${str(c.flow)}`, kind: "check", code: c.code, ref, flow: c.flow ?? null, text: str(c.text), delegated: !visible.has(c), check: c,
      where: c.flow && typeof lookup?.flowTitle === "function" ? str(lookup.flowTitle(c.flow)) : "", nodes: typeof ref === "string" ? [ref.split("#")[0]] : [],
    };
  });
}

/** Спільний збір елементів і лічильників по ВСІХ джерелах (одні правила для панелі й пігулки). */
function collect(sources, checks, flowId, lookup, me, t) {
  const all = [];
  let orphans = 0;
  const allEdits = [];
  for (const src of arr(sources)) {
    if (!isObj(src)) continue;
    const r = itemsOf(src, { lookup, me, t });
    all.push(...r.items);
    orphans += r.orphans;
    if (Array.isArray(src.edits)) allEdits.push(...src.edits);
  }
  const open = all.filter((i) => i.state === "awaiting" || i.state === "working" || i.state === "new");
  const rows = checkRows(checks, allEdits, flowId, lookup);
  const waiting = open.filter((i) => !(i.state === "new" && i.inBatch === true));   // пін у пачці «Тут» — не «чекає агента», але в списку лишається
  const fresh = waiting.filter((i) => i.state === "new");
  const counts = {
    open: waiting.length, shown: open.length, awaiting: open.filter((i) => i.state === "awaiting").length, working: open.filter((i) => i.state === "working").length,
    fresh: fresh.length,   // «Зовні»: відкриті й нікому не віддані (ні в пачці, ні в роботі, ні з відповіддю агента)
    freshTuner: fresh.filter((i) => i.source === "tuner").length,   // пакет тюнера: жоден інструмент MCP його агенту у вашому вікні не віддає, тож «Зовні» його віднімає
    freshOther: fresh.filter((i) => i.source !== "pin" && i.source !== "team" && i.source !== "tuner").length,   // не коментарі: тоді слово «коментарів» у назві пігулки неправда
    checks: rows.filter((r) => !r.delegated).length,
  };
  return { all, open, rows, counts, orphans };
}

/** Зведення для пігулки острівця й бейджів по всіх джерелах: ті самі правила, що в панелі. */
export function summaryOfSources(sources, checks, flowId, lookup = null, t = tr) {
  const { counts } = collect(sources, checks, flowId, lookup, "", t);
  return { open: counts.open, awaiting: counts.awaiting, fresh: counts.fresh, freshTuner: counts.freshTuner, freshOther: counts.freshOther, working: counts.working, markState: counts.working > 0 ? "work" : counts.awaiting > 0 ? "ask" : "idle", redDot: counts.checks > 0 };
}

/** Зведення правок одного флоу (Б): обгортка над `summaryOfSources` з одним джерелом `flow`. */
export function summaryOf(edits, checks, flowId, raw = null, lookup = null, t = tr) {
  return summaryOfSources([{ source: "flow", edits, raw }], checks, flowId, lookup, t);
}

/** Вхід: `{sources, checks, query, scope, flowId, lookup, me, t}` → `{sections, byNode, counts, empty, forceDone, scope, markState}`. */
export function panelModel({ sources = [], checks = [], query = "", scope = null, flowId = null, lookup = null, me = "", t = tr } = {}) {
  const { all, open, rows, counts, orphans } = collect(sources, checks, flowId, lookup, me, t);
  const byNode = {};
  for (const it of open) for (const n of it.nodes) {
    const k = `${it.flow}:${n}`;
    const b = byNode[k] ?? (byNode[k] = { n: 0, awaiting: false });
    b.n += 1;
    if (it.state === "awaiting") b.awaiting = true;
  }
  const q = str(query).trim();
  const filtering = q !== "" || !!scope;
  const shown = all.filter((i) => matchesQuery(i, q) && inScope(i, scope));
  const sections = {
    awaiting: shown.filter((i) => i.state === "awaiting").sort(byWhen),
    queue: [...shown.filter((i) => i.state === "working").sort(byWhen), ...shown.filter((i) => i.state === "new").sort(byWhen)],
    checks: filtering ? [] : rows,
    orphans,
    done: shown.filter((i) => i.state === "done" || i.state === "withdrawn").sort(byWhen),
  };
  const empty = filtering ? (sections.awaiting.length + sections.queue.length + sections.done.length === 0 ? "none" : null) : counts.shown === 0 ? "clean" : null;
  const label = scope && typeof lookup?.nodeLabel === "function" ? str(lookup.nodeLabel(scope.flow, scope.node)) : scope ? str(scope.node) : "";
  const working = counts.working > 0;
  return {
    sections, byNode, counts, empty, forceDone: q !== "", scope: scope ? { ...scope, label } : null,
    markState: working ? "work" : counts.awaiting > 0 ? "ask" : "idle", redDot: counts.checks > 0,
  };
}

/** Куди вести оболонку при кліку по картці. */
export function showTarget(item) {
  const nodes = arr(item?.nodes);
  return { flow: str(item?.flow), node: nodes[0] ?? null, edge: item?.edge ?? null, nodes };
}

/** Подія відповіді з поля картки: перший текст власної нової правки без відповідей і «чому» — це «чому» (`fe-why`), далі — відповідь (`fe-reply`). */
export function replyEventFor(item, text) {
  if (item.askFirst) return { type: "fe-why", id: item.id, key: item.key, text };
  const ev = { type: "fe-reply", id: item.id, key: item.key, text, awaiting: item.state === "awaiting" };
  return isOther(item.source) ? { ...ev, source: item.source } : ev;      // Т-В18: source лише для не-flow; для flow форма події як у Б
}

/* ═══ Стан інтерфейсу панелі ═══ */

/** Живе в оболонці, переживає перемальовування: розгорнута картка, складені секції, пошук, скоуп, чернетки; `editing` — ключ картки з відкритим полем правки тексту (✎), `editDraft` — його чернетка. */
export const newUiState = () => ({ open: null, doneOpen: false, checksOpen: false, searching: false, query: "", scope: null, drafts: {}, editing: null, editDraft: "", wantFocus: null, model: null, rendering: false });

/* ═══ Розмітка ═══ */

const ICON_OF = { edit: "flowedit", revert: "revert", check: "warn", team: "comment", tuner: "sliders" };
/** Іконка рядка піна агента (спека пінів 2.1, 4) — міні-пін: силует логотипа з номером піна, того ж тону, що пін на сторінці:
 *  «чекає» — бурштин (крапка `ag-dot` зайва), у роботі й нове — чорнило, готово — пласка. Номера нема — логотип із вікном. */
const PIN_TONE = { awaiting: "ask", working: "ink", new: "ink", done: "done", withdrawn: "done" };
/* Картка, що чекає на дизайнера (дозвіл, питання, відповідь), — бурштинова в обох способах; у роботі — із живою крапкою. */
const ASKS = new Set(["ask", "waiting", "said"]), AT_WORK = new Set(["working", "taken"]);
const pinIcon = (it, r = null) => `<div class="ag-ic ag-ic--bubble">${bubbleHTML({ n: Number.isInteger(it.n) && it.n >= 1 ? it.n : null,
  tone: ASKS.has(r?.state) ? "ask" : PIN_TONE[it.state] ?? "ink", agent: true, live: AT_WORK.has(r?.state) })}</div>`;

/** Слово стану картки в рядку «де»: лише те, чого не видно з групи. */
const WORD_OF = { made: "agkMade", queued: "agkQueued", working: "agkWorking", ask: "agkAsks", waiting: "agkAsks", said: "agkAsks", unheard: "agkUnheard", gone: "agkGone" };
/** Година, з якої зовнішній агент тримає картку (`at` — секунди від епохи), місцевим часом «ГГ:ХХ»; нема позначки — порожньо. */
const clock = (at) => (at > 0 ? new Date(at * 1000).toTimeString().slice(0, 5) : "");
const rowWord = (r, t) => (!r || !r.key ? "" : r.state === "taken" ? t("agkTaken", r.who, clock(r.since)) : WORD_OF[r.state] ? t(WORD_OF[r.state]) : "");

/** Кнопки картки, що ведуть її до агента: «↑», × (черга, віддача) чи «зупинити» (хід іде). Видно завжди; `data-fk` лишає фокус, коли кнопка міняє зміст. */
/** Набране в полі рядка: на картці — чернетка контролера (`ui.cardDraft` дає її чи `undefined`), інакше своя. */
const draftOf = (ui, key) => str(ui.cardDraft?.(key) ?? ui.drafts[key]);

function goHTML(it, r, t) {
  if (!r || !r.key) return "";
  const n = it.n ?? "";
  const b = (fk, attr, value, label, icon) => `<button class="ds-btn ds-btn--line ds-btn--sm ds-btn--icon ag-go__b${icon === "up" ? " ag-go__up" : ""}" type="button" data-fk="${fk}:${esc(it.key)}" ${attr}="${esc(value)}" title="${esc(label)}" aria-label="${esc(label)}">${ico(icon, 16)}</button>`;
  const run = r.state === "working" || r.state === "ask";
  const stop = r.cancel ? b("go", "data-card-cancel", r.key, t(run ? "agkStop" : r.state === "queued" ? "agkCancel" : "agkTakeBack", n), run ? "stop" : "x") : "";
  const send = r.send ? b(stop ? "send" : "go", "data-card-send", r.key, t("agkSend", n), "up") : "";
  return stop || send ? `<div class="ag-go">${send}${stop}</div>` : "";
}

function cardHTML(it, t, ui, r = null) {
  const open = ui.open === it.key;
  const live = it.state === "new" || it.state === "awaiting";
  const draft = draftOf(ui, it.key);
  const editing = ui.editing === it.key;                       // поле правки живе, поки його не закрили, — навіть якщо картка вже не редагована (агент узяв): відмова збереже чернетку
  const cls = ["ag-it", open || editing ? "on" : "", editing ? "ag-editing" : "", it.canEdit && !editing ? "ag-two" : "", `s-${it.state}`, it.overridden ? "ov" : ""].filter(Boolean).join(" ");
  const icon = it.type === "pin" || r?.team || (r && it.type === "team") ? pinIcon(it, r)
    : it.state === "working" ? `<div class="ag-ic work">${agentMarkSlot("work", 18, "card:" + it.key)}</div>`
    : `<div class="ag-ic">${ico(ICON_OF[it.type] ?? "flowedit", 14)}${it.state === "awaiting" ? '<i class="ag-dot" aria-hidden="true"></i>' : ""}</div>`;
  const other = isOther(it.source);
  const fk = (act) => `data-fk="${act}:${esc(it.key)}"`;   // кнопка кожної дії має свій ключ: латка не перетворює одну на іншу
  const ib = (attr, tip, inner) => `<button class="ag-ib" type="button" ${fk(attr)} ${attr}="${esc(it.id)}" title="${esc(t(tip))}" aria-label="${esc(t(tip))}">${inner}</button>`;
  const pen = it.canEdit ? `<button class="ag-ib" type="button" ${fk("data-edit")} data-edit="${esc(it.key)}" title="${esc(t("cmtEdit"))}" aria-label="${esc(t("cmtEdit"))}">${ico("pencil", 14)}</button>` : "";
  const acts = [
    other && it.canClose ? ib("data-close", "cmtResolve", ico("check", 14)) : "",
    other ? pen : "",                                            // на піні — після ✓
    other && it.canTakeBack ? ib("data-takeback", "agxTakeBack", agentMarkSlot("idle", 16, "tb:" + it.key)) : "",
    other && it.canReopen ? ib("data-reopen", "agxReopen", ico("refresh", 14)) : "",
    r && r.key && r.state !== "done" && ui.cardsWay === "inside"
      ? `<button class="ag-ib" type="button" ${fk("data-card-tochat")} data-card-tochat="${esc(it.id)}"${r.inChat ? " disabled" : ""} title="${esc(t(r.inChat ? "agkInChat" : "agkToChat"))}" aria-label="${esc(t(r.inChat ? "agkInChat" : "agkToChat"))}">${ico("comment", 14)}</button>` : "",
    other && it.canReset ? ib("data-treset", "agxTunerReset", ico("x", 14)) : "",
    other ? "" : pen,                                            // на нотатці — перед ↶
    it.canUndo ? `<button class="ag-ib" type="button" ${fk("data-undo")} data-undo="${esc(it.id)}" title="${esc(keyHint(t("agUndo"), ui.mac))}" aria-label="${esc(keyHint(t("agUndo"), ui.mac))}">${ico("undo", 14)}</button>` : "",
    it.canHistory ? `<button class="ag-ib" type="button" ${fk("data-hist")} data-hist="${esc(it.id)}" title="${esc(t("agHistory"))}" aria-label="${esc(t("agHistory"))}">${ico("clock", 14)}</button>` : "",
  ].join("");
  const diff = open && it.diff ? `<div class="ag-diff"><div class="was"><i>${esc(t("agWas"))}</i><span class="ag-was">${esc(it.diff.was)}</span></div><div class="now"><i>${esc(t("agNow"))}</i><span class="ag-now">${esc(it.diff.now)}</span></div></div>` : "";
  const thread = open && it.thread.length ? `<div class="ag-thr">${it.thread.map((m) => `<div class="ag-r"><b>${esc(m.name)}</b>${esc(m.text)}</div>`).join("")}</div>` : "";
  const tun = open && Array.isArray(it.details) && it.details.length
    ? `<div class="ag-tun">${it.details.map((d) => `<div class="ag-tr"><span>${esc(d.el)}</span><code>${esc(`${d.prop} ${d.from} → ${d.to}`)}</code></div>`).join("")}</div>` : "";
  const note = open && it.note ? `<div class="ag-note">${esc(it.note)}</div>` : "";
  /* Слова агента з останнього ходу — там, де в нитці піна їх нема. */
  const said = r?.state === "said" ? r.words : !open && it.last !== "" ? it.last : r && r.words && !it.thread.length && r.state !== "working" && r.state !== "queued" ? r.words : "";
  const say = said ? `<div class="ag-say">${esc(said)}</div>` : "";
  const step = r && r.state === "working" && r.step && ui.stepHTML ? ui.stepHTML(r.step) : "";
  const notes = r && r.key && ui.notesHTML ? ui.notesHTML(r) : "";
  const ask = r && r.state === "ask" && r.ask && ui.askHTML ? ui.askHTML(r.ask) : "";   // запит агента відповідається прямо в картці
  /* Набрана відповідь не ховається, хоч би куди перейшла картка (агент міг закрити коментар, поки дизайнер писав). */
  const made = r?.state === "made" ? teamMadeHTML(it.id) : "";
  /* Коментар команди в переліку карток має поле лише для набраних КАРТЦІ слів (не пішли — вони тут і лежать): будь-яке інше поле такого коментаря пише в нитку команди. */
  const field = (ui.cards && it.type === "team" ? !!(r && ui.cardDraft?.(it.key))
    : (live && it.source !== "tuner" && (open || it.state === "awaiting")) || (r && draft !== "") || r?.state === "said" || (r?.state === "done" && r.recent && r.key))
    ? replyFieldHTML({ id: it.key, value: draft, placeholder: t("agReply"), sendLabel: t("agSend"), cancelLabel: t("cmtCancel"), attrs: `data-rep="${esc(it.id)}"` })   // спека пінів 4: поле ДС, Enter надсилає
    : "";
  if (editing) {
    const btn = (attr, label) => `<button type="button" class="cmt-act" ${attr} aria-label="${esc(label)}" title="${esc(label)}">${esc(label)}</button>`;
    return `<div class="${cls}" data-it="${esc(it.id)}" data-key="${esc(it.key)}"${other ? ` data-src="${esc(it.source)}"` : ""} tabindex="0">${icon}<div class="ag-m">`
      + `<textarea class="cmt-edit ag-edit" data-edit-ta="${esc(it.key)}" aria-label="${esc(t("cmtEdit"))}">${/^[\r\n]/.test(ui.editDraft) ? "\n" : ""}${esc(str(ui.editDraft))}</textarea>`
      + `<div class="cmt-acts">${btn("data-edit-save", t("cmtSave"))}${btn("data-edit-cancel", t("cmtCancel"))}</div></div></div>`;
  }
  const where = [it.where, rowWord(r, t), r?.mode ? modeName(r.mode) : ""].filter((x) => x !== "").join(" · ");
  const go = goHTML(it, r, t);
  /* Картинка «стало» готової картки — поруч зі словами агента. */
  const thumb = r && r.state === "done" && r.picture && ui.thumbHTML ? ui.thumbHTML(r) : "";
  const under = `${thumb ? `<div class="ag-done">${say}${thumb}</div>` : say}${step}${diff}${tun}${note}${thread}${ask}${notes}${made}${field}`;
  const extra = r ? `<div class="ag-extra">${under}</div>` : under;   // у переліку карток усе під заголовком — на всю ширину рядка, під значком і кнопками
  /* У переліку карток (`r`) картка — пункт списку, а заголовок — кнопка (дизайн §7): фокус і клавіатура живуть на ній. */
  const title = r ? `<button type="button" class="ag-t" data-fk="title:${esc(it.key)}">${esc(it.title)}</button>` : `<div class="ag-t">${esc(it.title)}</div>`;
  return `<div class="${cls}${go ? " ag-has-go" : ""}" data-it="${esc(it.id)}" data-key="${esc(it.key)}"${other ? ` data-src="${esc(it.source)}"` : ""}${r ? ' role="listitem"' : ' tabindex="0"'}>${icon}<div class="ag-m"><div class="ag-hd">${title}`
    + `<div class="ag-w">${esc(where)}</div></div>${extra}</div>${go}<div class="ag-act">${acts}</div></div>`;
}

const GROUP_LABEL = { waiting: "agkWaiting", work: "agkWork", open: "agkOpen", flow: "agkFlow", team: "agkTeam" };
/** Тіло переліку карток (`ui.cards` — `cardsModel`): групи, складка «Готові» (щойно закриті й із набраною відповіддю видно й згорнутою), «Віддати всі». */
function cardsBodyHTML(model, t, ui) {
  const c = ui.cards, parts = [];
  if (!c.groups.length && !c.done.length) parts.push(`<div class="ag-empty" data-key="empty">${agentMarkSlot("idle", 26, "agent-empty")}<span>${esc(t(model.empty === "clean" ? "agEmpty" : "agNone"))}</span></div>`);
  const list = (id, rows) => `<div class="ag-list" role="list" data-key="list:${id}">${rows.map((r) => cardHTML(r.item, t, ui, r)).join("")}</div>`;
  const groups = [...c.groups];
  if (ui.jobsHTML && !groups.some((g) => g.id === "work")) groups.splice(groups[0]?.id === "waiting" ? 1 : 0, 0, { id: "work", rows: [] });   // хід чату — теж «В роботі»
  for (const g of groups) {
    const jobs = g.id === "work" && ui.jobsHTML ? `<div data-key="jobs">${ui.jobsHTML}</div>` : "";
    const down = g.down ? teamGroupNoteHTML(g.down) : "";
    parts.push(`<section class="ag-grp" data-key="grp:${g.id}" aria-labelledby="ag-g-${g.id}"><h3 class="ag-sec" data-key="sec:${g.id}" id="ag-g-${g.id}">${esc(t(GROUP_LABEL[g.id]))}</h3>${down}${jobs}${list(g.id, g.rows)}</section>`);
  }
  const s = model.sections;
  if (s.checks.length) {
    parts.push(foldHTML("fold-checks", t("agNoticed"), model.counts.checks, ui.checksOpen));
    if (ui.checksOpen) parts.push(...s.checks.map((r) => checkRowHTML(r, t)));
  }
  if (s.orphans > 0) parts.push(`<div class="ag-orph" data-key="orphans"><span>${esc(t("agOrphans", s.orphans))}</span><button class="ag-lnk" type="button" data-ag="orphans-clear">${esc(t("agOrphansClear"))}</button></div>`);
  if (ui.alwaysHTML) parts.push(`<div data-key="always">${ui.alwaysHTML}</div>`);
  if (c.done.length) {
    const open = ui.doneOpen || model.forceDone;
    const fold = foldHTML("fold-done", t("agkDone"), c.done.length, open).replace('data-ag="fold-done"', 'data-ag="fold-done" data-fk="fold-done"');
    parts.push(`<section class="ag-grp" data-key="grp:done"><h3 class="ag-foldh" data-key="foldh">${fold}</h3>${list("done", c.done.filter((r) => open || r.recent || draftOf(ui, r.item.key) !== ""))}</section>`);
  }
  return parts.join("");
}
/** «Віддати всі · N» під переліком: рівно рядки з «↑» (правки флоу й командні в N не входять). */
const allHTML = (t, ui) => (ui.cards && ui.tab !== "chat" && ui.cards.sendKeys.length
  ? `<div class="ag-all"><button type="button" class="ds-btn ds-btn--primary ds-btn--sm ag-all__b" data-fk="all" data-card-all>${ico("up", 16)}<span class="ds-btn__label">${esc(t("agkAll", ui.cards.sendKeys.length))}</span></button></div>` : "");

function checkRowHTML(r, t) {
  const btn = r.delegated ? "" : `<button class="ag-ib" type="button" data-delegate="${esc(r.key)}" title="${esc(t("agDelegate"))}" aria-label="${esc(t("agDelegate"))}">${agentMarkSlot("idle", 16, "dg:" + r.key)}</button>`;
  return `<div class="ag-it ag-ck${r.delegated ? " delegated" : ""}" data-ck="${esc(r.key)}" tabindex="0"><div class="ag-ic">${ico("warn", 14)}</div>`
    + `<div class="ag-m"><div class="ag-hd"><div class="ag-t">${esc(r.text)}</div><div class="ag-w">${esc(r.where)}</div></div></div><div class="ag-act">${btn}</div></div>`;
}

const foldHTML = (action, label, n, open) => `<button class="ag-fold${open ? " open" : ""}" type="button" data-ag="${action}" aria-expanded="${open ? "true" : "false"}"><span>${esc(label)}</span><b>${n}</b></button>`;

/** Усе тіло панелі рядком (для тестів і для `renderAgentPanel`). Слоти режиму «Тут»: `ui.lead` (вкладки способу в шапці, перед пошуком), `ui.ctxHTML` (чип контексту під шапкою), `ui.statusHTML`
 *  (дві вкладки під шапкою), `ui.cards` (перелік карток замість секцій), `ui.tab` і `ui.cardsWay` (вкладка й спосіб). Без слотів розмітка така сама, як була. */
export function panelHTML(model, t, ui) {
  const mark = agentMarkSlot(model.markState, 22, "agent-head");
  const head = ui.searching
    ? `<div class="ag-search">${ico("search", 16)}<input class="ag-q" value="${esc(ui.query)}" placeholder="${esc(t("agSearchPh"))}" aria-label="${esc(t("agSearch"))}">`
      + `<button class="ag-ib" type="button" data-ag="search-off" title="${esc(t("agSearchOff"))}" aria-label="${esc(t("agSearchOff"))}">${ico("x", 16)}</button></div>`
    : `<span class="ag-title">${esc(t("agTitle"))}</span>`;
  const lead = typeof ui.lead === "string" ? ui.lead : "";
  const top = `<div class="ag-top${ui.searching ? " ag-top--search" : ""}">${mark}${head}${lead}<button class="ag-ib" type="button" data-ag="search" title="${esc(t("agSearch"))}" aria-label="${esc(t("agSearch"))}">${ico("search", 16)}</button>`
    + (typeof ui.tail === "string" ? ui.tail : "")                      // кнопка режиму агента між пошуком і «Закрити» (історія розмов)
    + `<button class="ag-ib" type="button" data-ag="close" title="${esc(t("agClose"))}" aria-label="${esc(t("agClose"))}">${ico("x", 16)}</button></div>`;
  const ctx = typeof ui.ctxHTML === "string" && ui.ctxHTML ? `<div class="ag-ctxbar">${ui.ctxHTML}</div>` : "";   // чип «Контекст» (D2): свій рядок одразу під шапкою, поза прокруткою
  const scope = model.scope ? `<div class="ag-scopebar"><button class="ag-scope" type="button" data-ag="unscope" title="${esc(t("agScopeAll"))}" aria-label="${esc(t("agScopeAll"))}">${esc(model.scope.label)}<span aria-hidden="true">×</span></button></div>` : "";
  const s = model.sections;
  const status = typeof ui.statusHTML === "string" && ui.statusHTML ? `<div class="agc-statusbar">${ui.statusHTML}</div>` : "";
  const parts = [];
  if (ui.cards) return `${top}${ctx}${scope}${status}<div class="ag-body">${cardsBodyHTML(model, t, ui)}</div>${ui.elsewhereHTML || ""}${allHTML(t, ui)}`;
  if (model.empty) parts.push(`<div class="ag-empty">${agentMarkSlot(model.empty === "clean" ? "done" : "idle", 26, "agent-empty")}<span>${esc(t(model.empty === "clean" ? "agEmpty" : "agNone"))}</span></div>`);
  if (s.awaiting.length) parts.push(`<div class="ag-sec">${esc(t("agAwaiting"))}</div>`, ...s.awaiting.map((i) => cardHTML(i, t, ui)));
  if (s.queue.length) {
    if (s.awaiting.length) parts.push(`<div class="ag-sec">${esc(t("agQueue"))}</div>`);
    parts.push(...s.queue.map((i) => cardHTML(i, t, ui)));
  }
  if (s.checks.length) {
    parts.push(foldHTML("fold-checks", t("agNoticed"), model.counts.checks, ui.checksOpen));
    if (ui.checksOpen) parts.push(...s.checks.map((r) => checkRowHTML(r, t)));
  }
  if (s.orphans > 0) parts.push(`<div class="ag-orph"><span>${esc(t("agOrphans", s.orphans))}</span><button class="ag-lnk" type="button" data-ag="orphans-clear">${esc(t("agOrphansClear"))}</button></div>`);
  if (s.done.length) {
    const open = ui.doneOpen || model.forceDone;
    parts.push(foldHTML("fold-done", t("agDone"), s.done.length, open));
    if (open) parts.push(...s.done.map((i) => cardHTML(i, t, ui)));
  }
  return `${top}${ctx}${scope}${status}<div class="ag-body">${parts.join("")}</div>`;
}

/** Поле правки росте з текстом: від 64 до 180 px, далі — прокрутка. */
const growEdit = (ta) => { ta.style.height = "auto"; ta.style.height = Math.min(180, Math.max(64, ta.scrollHeight + 2)) + "px"; };

/* ── латка переліку карток ── */
const keyOf = (n) => n.getAttribute("data-key") || n.getAttribute("data-ck") || n.getAttribute("data-ag") || n.className;
/** Фокус, який не можна зрушити: набір у полі або клавіатурний фокус. Після кліку мишею картка переходить у свою групу одразу. */
const holdsFocus = (node) => { const a = node.ownerDocument.activeElement; return !!a && node.contains(a) && (a.matches("textarea,input") || a.matches(":focus-visible")); };
/** Міняє зміст вузла на місці, не чіпаючи гілки з фокусом (вузол із фокусом не замінюється й не переноситься). */
function morph(old, fresh) {
  for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of [...fresh.attributes]) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
  const active = old.ownerDocument.activeElement;
  if (old === active && old.matches("textarea,input")) return;
  if (!old.contains(active)) { old.innerHTML = fresh.innerHTML; return; }
  if (old === active && !fresh.firstElementChild) { old.innerHTML = fresh.innerHTML; return; }
  const id = (n) => n.getAttribute("data-fk") || `${n.tagName}.${n.classList[0] ?? ""}`;
  const rest = new Map();                                     // однакові ключі (репліки нитки) — чергою, по порядку
  for (const n of old.children) rest.set(id(n), [...(rest.get(id(n)) ?? []), n]);
  let prev = null;
  for (const n of [...fresh.children]) {
    const o = rest.get(id(n))?.shift();
    if (o) { morph(o, n); prev = o; continue; }
    if (prev) prev.after(n); else old.prepend(n);
    prev = n;
  }
  /* Без пари — геть, і кнопка з фокусом теж (`patchList` поверне фокус на рядок): лишається лише поле, в якому набирають. */
  for (const o of [...rest.values()].flat()) if (!(o.contains(active) && active.matches("textarea,input"))) o.remove();
}
/** Перелік карток латається за ключем: незмінний рядок лишається тим самим вузлом (сто карток без змін — жодного дотику), рядок із фокусом стоїть на місці. */
/** Вузли, в які латка заходить усередину, а не замінює: група й її список. */
const isBox = (n) => n.classList.contains("ag-grp") || n.classList.contains("ag-list");
/** Запамʼятати розмітку вузла (і вмісту груп): наступна латка порівнює з нею, а не з тим, що домалювали марки. */
function stamp(live, fresh) {
  live.agSrc = fresh.outerHTML;
  if (isBox(fresh)) [...fresh.children].forEach((c, i) => stamp(live.children[i], c));
}
/** Атрибути `fresh` — на `old`. */
function syncAttrs(old, fresh) {
  for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of [...fresh.attributes]) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
}
/** Діти `parent` — за ключами: незмінні не чіпаються; дитина з карткою `pinned` (вона сама чи її група) не переноситься — решта стає довкола. */
function patchKids(parent, fresh, pinned) {
  const have = new Map([...parent.children].map((n) => [keyOf(n), n]));
  const want = fresh.map((n) => {
    const src = n.outerHTML, o = have.get(keyOf(n));
    have.delete(keyOf(n));
    if (!o) { stamp(n, n); return n; }
    if (isBox(n)) {
      if (o.agSrc !== src) { syncAttrs(o, n); patchKids(o, [...n.children], pinned); o.agSrc = src; }
      return o;
    }
    if (o === pinned) {
      if (o.agSrc !== src) {
        morph(o, n);
        const at = o.ownerDocument.activeElement;
        if (!o.contains(at) || at.disabled) (o.querySelector("button.ag-t") ?? o).focus({ preventScroll: true });   // дію з фокусом прибрали чи вимкнули: фокус — на картку, не на сусідню дію
      }
      o.agSrc = src;
      return o;
    }
    const node = o.agSrc === src ? o : n;
    node.agSrc = src;
    return node;
  });
  for (const n of [...parent.children]) if (!want.includes(n)) n.remove();   // спершу прибираємо замінені й зниклі: інакше вставки зсували б і чіпали всі наступні
  const anchor = pinned ? [...parent.children].find((n) => n.contains(pinned)) : null;
  if (!anchor) { want.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] ?? null); }); return; }
  let prev = anchor.previousElementSibling;
  while (prev && !want.includes(prev)) prev = prev.previousElementSibling;
  const others = want.filter((n) => n !== anchor);
  const cut = prev ? others.indexOf(prev) + 1 : 0;
  for (const n of others.slice(0, cut)) parent.insertBefore(n, anchor);
  let tail = anchor;
  for (const n of others.slice(cut)) { if (tail.nextElementSibling !== n) tail.after(n); tail = n; }
}
/** Картка з фокусом переходить в іншу групу — поки фокус на ній, у новій розмітці вона лишається там, де стоїть (разом із заголовком своєї групи). */
function holdPlace(body, root, pinned) {
  const oldList = pinned.parentElement, row = [...root.querySelectorAll(".ag-it")].find((n) => n.dataset.key === pinned.dataset.key);
  if (!row || !oldList.classList.contains("ag-list") || row.parentElement.dataset.key === oldList.dataset.key) return;
  let list = [...root.querySelectorAll(".ag-list")].find((n) => n.dataset.key === oldList.dataset.key);
  if (!list) {
    const group = oldList.parentElement.cloneNode(true);
    list = group.querySelector(".ag-list");
    list.replaceChildren();
    root.insertBefore(group, root.children[[...body.children].indexOf(oldList.parentElement)] ?? null);
  }
  const from = row.parentElement, before = pinned.previousElementSibling?.dataset.key;
  const prev = [...list.children].find((n) => n.dataset.key === before);
  if (prev) prev.after(row); else list.prepend(row);
  if (!from.children.length && from.dataset.key !== "list:done") from.parentElement.remove();
}
export function patchList(body, html) {
  body.agHtml = html;
  const tpl = body.ownerDocument.createElement("template");
  tpl.innerHTML = html;
  const pinned = [...body.querySelectorAll(".ag-it")].find(holdsFocus) ?? null;
  if (pinned) holdPlace(body, tpl.content, pinned);
  patchKids(body, [...tpl.content.children], pinned);
  if (!pinned || !body.contains(pinned) || pinned.agLeave) return;
  /* Фокус пішов із переліку — картка переїжджає на своє місце (опит без змін нічого не малює, тож чекати його не можна). Фокус на іншу кнопку переліку
     нічого не зсуває: інакше рядки втікали б з-під курсора; туди вони переїдуть наступною латкою. Відкладено на такт: вузол не рухаємо посеред події фокуса. */
  pinned.agLeave = (e) => {
    if (body.contains(e.relatedTarget)) return;
    pinned.removeEventListener("focusout", pinned.agLeave);
    pinned.agLeave = null;
    setTimeout(() => { if (body.isConnected) patchList(body, body.agHtml); }, 0);
  };
  pinned.addEventListener("focusout", pinned.agLeave);
}

function patchPanel(el, html) {
  const body = el.querySelector(":scope > .ag-body");
  if (!body) return false;
  const tpl = el.ownerDocument.createElement("template");
  tpl.innerHTML = html;
  const next = [...tpl.content.children];
  if (!next.some((n) => n.classList.contains("ag-body"))) return false;
  const have = new Map([...el.children].map((n) => [n.classList[0], n]));
  let at = 0;
  for (const n of next) {
    const k = n.classList[0], o = have.get(k);
    have.delete(k);
    let node = n;
    if (k === "ag-body") { patchList(o, n.innerHTML); node = o; }
    else { const src = n.outerHTML; if (o && o.agSrc === src) node = o; node.agSrc = src; if (o && node !== o) o.replaceWith(node); }
    if (el.children[at] !== node) el.insertBefore(node, el.children[at] ?? null);
    at += 1;
  }
  for (const o of have.values()) o.remove();
  return true;
}

/** Перемальовує панель в `el`. Чернетки, фокус із кареткою, прокрутка й годинники марок переживають перемальовування. */
export function renderAgentPanel(el, model, t, ui) {
  ui.model = model;
  const doc = el.ownerDocument, act = doc.activeElement && el.contains(doc.activeElement) ? doc.activeElement : null;
  const keep = act ? {
    q: act.classList.contains("ag-q"), off: act.matches('[data-ag="search-off"]'), find: act.matches('[data-ag="search"]'), rep: act.matches(".ds-reply__ta") ? act.closest(".ag-it")?.dataset.key : null,
    edit: act.matches(".ag-edit") ? act.closest(".ag-it")?.dataset.key : null,
    card: act.matches(".ag-it") ? (act.dataset.key ?? act.dataset.ck) : act.matches("button.ag-t") ? act.closest(".ag-it")?.dataset.key : null, start: act.selectionStart ?? null, end: act.selectionEnd ?? null,
  } : null;
  const scroll = el.querySelector(".ag-body")?.scrollTop ?? 0;
  ui.rendering = true;
  try {
    const html = panelHTML(model, t, ui);
    if (!(ui.cards && patchPanel(el, html))) {
      el.innerHTML = html;
      /* Перші вузли теж запамʼятовують свою розмітку: наступна латка порівнює з нею, а не з тим, що домалювали марки. */
      if (ui.cards) { const tpl = el.ownerDocument.createElement("template"); tpl.innerHTML = html; [...tpl.content.children].forEach((n, i) => { el.children[i].agSrc = n.outerHTML; }); const list = tpl.content.querySelector(".ag-body"), live = el.querySelector(":scope > .ag-body"); [...(list?.children ?? [])].forEach((n, i) => stamp(live.children[i], n)); }
    }
    mountMarks(el);
    const body = el.querySelector(".ag-body");
    if (body) body.scrollTop = scroll;
    for (const ta of el.querySelectorAll(".ds-reply[data-open] .ds-reply__ta")) growReply(ta);   // чернетка довша за три рядки — висота під неї
    for (const ta of el.querySelectorAll(".ag-edit")) growEdit(ta);
    const want = ui.wantFocus ?? (keep ? (keep.q ? "q" : keep.off ? "off" : keep.find ? "search" : keep.rep ? "rep:" + keep.rep : keep.edit ? "edit:" + keep.edit : keep.card ? "card:" + keep.card : null) : null);
    ui.wantFocus = null;
    let target = null;
    /* Кнопка «↑»/× переїхала разом із рядком і загубила фокус — повертаємо на ту саму (за `data-fk`). */
    if (!want && act?.dataset.fk && (!doc.activeElement || doc.activeElement === doc.body)) target = [...el.querySelectorAll("[data-fk]")].find((n) => n.dataset.fk === act.dataset.fk) ?? null;
    if (want === "q") target = el.querySelector(".ag-q");
    else if (want === "off" || want === "search") target = el.querySelector(`[data-ag="${want === "off" ? "search-off" : "search"}"]`);
    else if (want?.startsWith("rep:")) target = [...el.querySelectorAll(".ag-it")].find((c) => c.dataset.key === want.slice(4))?.querySelector(".ds-reply__ta") ?? null;
    else if (want?.startsWith("edit:")) target = el.querySelector(".ag-edit");
    else if (want?.startsWith("card:")) {
      const row = [...el.querySelectorAll(".ag-it")].find((c) => (c.dataset.key ?? c.dataset.ck) === want.slice(5));
      target = row?.querySelector("button.ag-t") ?? row ?? null;
    }
    if (target) {
      target.focus({ preventScroll: true });
      if (keep && typeof target.setSelectionRange === "function" && keep.start !== null && (target.matches(".ds-reply__ta") || target.matches(".ag-q") || (keep.edit && target.matches(".ag-edit")))) {
        try { target.setSelectionRange(keep.start, keep.end ?? keep.start); } catch { /* тип поля без виділення */ }
      } else if (want?.startsWith("edit:") && typeof target.setSelectionRange === "function") {
        const n = target.value.length;
        try { target.setSelectionRange(n, n); } catch { /* тип поля без виділення */ }   // каретка в кінець тексту
      }
    }
  } finally { ui.rendering = false; }
}

/** Знімає марки панелі (годинники й аніматор) — перед тим, як елемент залишає DOM. */
export function disposeAgentPanel(el) { disposeAgentMarks(el); el.innerHTML = ""; }

/* ═══ Події ═══ */

const allItems = (ui) => { const s = ui.model?.sections; const c = ui.cards; return [...(s ? [...s.awaiting, ...s.queue, ...s.done] : []), ...(c ? [...c.groups.flatMap((g) => g.rows), ...c.done].filter((r) => r.team).map((r) => r.item) : [])]; };

/**
 * Делегування подій на `el`. `onEvent(ev)`: `fe-show {id,key,item}`, `fe-undo {id}`, `fe-history {id}`, `fe-reply {id,key,text,awaiting}`, `fe-why {id,key,text}`,
 * `fe-text {id,key,text,source?}` (новий текст власного завдання: ✎, подвійний клік на тексті, F2 на картці),
 * `fe-delegate {check}`, `fe-orphans-clear`, `fe-search {query}`, `fe-unscope`, `fe-close`. `rerender()` — оболонка перебудовує модель і кличе `renderAgentPanel`.
 * Повертає функцію зняття слухачів.
 */
export function bindAgentPanel(el, { ui, onEvent, rerender }) {
  const emit = (ev) => onEvent(ev);
  const find = (key) => allItems(ui).find((i) => i.key === key) ?? null;
  /* `back` — людина закрила пошук сама (× чи Esc): фокус повертається на кнопку пошуку. Закриття через відхід фокуса нікуди його не тягне. */
  const closeSearch = (back = false) => { ui.query = ""; ui.searching = false; if (back) ui.wantFocus = "search"; rerender(); emit({ type: "fe-search", query: "" }); };
  /* Поле відповіді — поле ДС (спека пінів 4): Enter надсилає (Shift+Enter — рядок), «Скасувати» й Esc у порожньому — очищають, Esc із
     чернеткою — лише знімає фокус. Чернетка — `ui.drafts[key]` на кожен набір. */
  const reply = attachReplyField(el, {
    enterSends: true,
    onSend: (key, text, field) => {
      const item = find(key);
      if (!item) return;
      if (ui.cardDraft?.(key) !== undefined) { emit(replyEventFor(item, text)); return; }   // поле картки чистить лише прийнята відповідь
      ui.drafts[key] = "";
      emit(replyEventFor(item, text));
      clearReply(field);
    },
    onCancel: (key) => { if (!ui.onDraft?.(key, "")) ui.drafts[key] = ""; },
    onDraft: (key, text) => { if (!ui.onDraft?.(key, text)) ui.drafts[key] = text; },
  });
  /* Правка тексту власного завдання (✎ / подвійний клік / F2): поле з чернеткою `ui.editDraft`; збереження — подія `fe-text`, відмова повертає поле (routePanelEvent). */
  const editTa = () => el.querySelector(".ag-edit");
  const startEdit = (key) => {
    const item = find(key);
    if (!item?.canEdit) return;
    if (ui.editing && str(ui.editDraft).trim() !== str(find(ui.editing)?.title).trim()) {   // відкрите поле зі зміненою чернеткою не перебиваємо — вона б пропала
      editTa()?.focus({ preventScroll: true });
      return;
    }
    ui.editing = key; ui.editDraft = item.title; ui.open = key; ui.wantFocus = "edit:" + key;
    rerender();
  };
  const closeEdit = (key, save) => {
    const draft = str(ui.editDraft).trim();
    if (save && draft === "") { editTa()?.focus({ preventScroll: true }); return; }   // порожній текст не зберігаємо: поле лишається
    const item = find(key);
    ui.editing = null; ui.editDraft = ""; ui.wantFocus = "card:" + key;
    if (ui.cards) editTa()?.blur();                                                  // латка переліку лишає поле, в якому набирають: закрите поле фокус спершу віддає
    rerender();
    if (!save || (item && draft === str(item.title).trim())) return;                  // без змін — просто закрили
    const cut = key.indexOf(":"), source = item ? item.source : key.slice(0, cut);
    emit({ type: "fe-text", id: item ? item.id : key.slice(cut + 1), key, text: draft, ...(isOther(source) ? { source } : {}) });
  };
  let lastTitleClick = { key: null, at: 0 };
  let openTimer = 0;
  const teamCard = (item) => item.source === "team" && !!ui.cards && [...ui.cards.groups.flatMap((g) => g.rows), ...ui.cards.done].some((r) => r.team && r.item.key === item.key);
  const opens = (item) => !!ui.cards && ui.cardsWay === "inside" && (item.source === "pin" || teamCard(item));
  const openCard = (item) => { emit({ type: "fe-show", id: item.id, key: item.key, item }); emit({ type: "fe-card", act: "open", value: item.source === "team" ? item.key : `local:${item.id}` }); };
  const onClick = (e) => {
    const tg = e.target;
    if (!tg?.closest) return;
    /* Другий клік подвійного влучає в те, що під курсор переїхало (забрав би картку, зупинив хід, відкрив чужий коментар): у переліку карток його нема. Виняток —
       два кліки по заголовку тієї самої картки (правка тексту). */
    if (ui.cards && e.detail > 1 && !tg.closest("input,textarea,.ds-reply") && tg.closest(".ag-it") && !(tg.closest(".ag-t") && tg.closest(".ag-it").dataset.key === lastTitleClick.key)) return;
    const ag = tg.closest("[data-ag]");
    if (ag && el.contains(ag)) {
      switch (ag.dataset.ag) {
        case "search": ui.searching = true; ui.wantFocus = "q"; rerender(); break;
        case "search-off": closeSearch(true); break;
        case "close": emit({ type: "fe-close" }); break;
        case "unscope": ui.scope = null; rerender(); emit({ type: "fe-unscope" }); break;
        case "orphans-clear": emit({ type: "fe-orphans-clear" }); break;
        case "fold-checks": ui.checksOpen = !ui.checksOpen; rerender(); break;
        case "fold-done": ui.doneOpen = !ui.doneOpen; rerender(); break;
        case "forget-always": emit({ type: "fe-card", act: "forget", value: "" }); break;
        default: break;
      }
      return;
    }
    const pen = tg.closest("[data-edit]");
    if (pen && el.contains(pen)) { startEdit(pen.dataset.edit); return; }
    const sv = tg.closest("[data-edit-save]"), cn = tg.closest("[data-edit-cancel]"), ed = tg.closest(".ag-editing");
    if (ed && el.contains(ed)) {                                                       // клік у картці з полем правки не згортає її й не відкриває іншу
      if (sv) closeEdit(ed.dataset.key, true); else if (cn) closeEdit(ed.dataset.key, false);
      return;
    }
    const srcOf = (b) => b.closest(".ag-it")?.dataset.src;
    for (const [attr, type] of [["close", "fe-resolve"], ["reopen", "fe-reopen"], ["takeback", "fe-takeback"], ["treset", "fe-tuner-reset"]]) {
      const b = tg.closest(`[data-${attr}]`);
      if (b && el.contains(b)) { emit({ type, source: srcOf(b), id: b.dataset[attr] }); return; }
    }
    const undo = tg.closest("[data-undo]"), hist = tg.closest("[data-hist]"), del = tg.closest("[data-delegate]");
    if (undo) { emit({ type: "fe-undo", id: undo.dataset.undo }); return; }
    if (hist) { emit({ type: "fe-history", id: hist.dataset.hist }); return; }
    if (del) { const row = ui.model?.sections.checks.find((r) => r.key === del.dataset.delegate); if (row) emit({ type: "fe-delegate", check: row.check }); return; }
    for (const [attr, act] of [["card-send", "send"], ["card-cancel", "cancel"], ["card-chat", "chat"], ["card-tochat", "tochat"], ["card-drop", "drop"], ["card-reply", "reply"], ["card-team-retry", "team-retry"]]) {
      const b = tg.closest(`[data-${attr}]`);
      if (b && el.contains(b)) { emit({ type: "fe-card", act, value: b.getAttribute(`data-${attr}`) }); return; }
    }
    if (tg.closest("[data-card-all]")) { emit({ type: "fe-card", act: "all", value: "" }); return; }
    if (tg.closest(".agc-card")) return;   // картка запиту: її кнопки й варіанти веде оболонка; рядок не відкривається
    if (tg.closest(".ds-reply")) return;   // поле й його кнопки — своя проводка; рядок не згортається
    const ck = tg.closest(".ag-ck");
    if (ck) { const row = ui.model?.sections.checks.find((r) => r.key === ck.dataset.ck); if (row) emit({ type: "fe-show", id: row.key, key: row.key, item: row }); return; }
    const card = tg.closest(".ag-it[data-key]");
    if (!card) return;
    const key = card.dataset.key, item = find(key);
    if (!item) return;
    /* Картка піна в переліку «Тут» відкривається розмовою (і показує місце на макеті); по заголовку — з паузою, щоб подвійний клік лишився правкою тексту. */
    if (opens(item)) {
      clearTimeout(openTimer);
      if (item.canEdit && tg.closest(".ag-t") && e.detail > 0) {
        const now = typeof e.timeStamp === "number" ? e.timeStamp : performance.now();
        if (lastTitleClick.key === key && now - lastTitleClick.at < 400) { lastTitleClick = { key: null, at: 0 }; startEdit(key); return; }
        lastTitleClick = { key, at: now };
        openTimer = setTimeout(() => openCard(item), 400);
      } else openCard(item);
      return;
    }
    if (item.canEdit && tg.closest(".ag-t")) {                                          // подвійний клік: два кліки по тексту тієї самої картки за 400 мс; рідний `dblclick` не годиться — перший клік замінює вузол
      const now = typeof e.timeStamp === "number" ? e.timeStamp : performance.now();
      if (lastTitleClick.key === key && now - lastTitleClick.at < 400) { lastTitleClick = { key: null, at: 0 }; startEdit(key); return; }
      lastTitleClick = { key, at: now };
    }
    if (ui.open === key) { if (tg.closest(".ag-hd,.ag-ic")) { ui.open = null; rerender(); } return; }
    ui.open = key;
    rerender();
    emit({ type: "fe-show", id: item.id, key, item });
  };
  const onInput = (e) => {
    const tg = e.target;
    if (tg.matches?.(".ag-edit")) { ui.editDraft = tg.value; growEdit(tg); return; }
    if (tg.matches?.(".ag-q")) {
      ui.query = tg.value;
      rerender();
      emit({ type: "fe-search", query: ui.query });
    }
  };
  let tabbed = false;   // з поля пошуку йдуть Tab-ом: фокус тоді лишаємо на кнопці пошуку (вузол, куди йшов би Tab, перемальовка прибирає)
  const onKey = (e) => {
    const tg = e.target;
    tabbed = e.key === "Tab";
    if (tg.matches?.(".ag-edit")) {                                                    // набір не доходить до гарячих клавіш оболонки; ⌘/Ctrl+Enter зберігає, Esc скасовує
      e.stopPropagation();
      const key = tg.closest(".ag-it")?.dataset.key ?? ui.editing;
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); closeEdit(key, true); }
      else if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); closeEdit(key, false); }   // Esc під час IME скасовує композицію, не правку
      return;
    }
    if (tg.matches?.(".ds-reply__ta")) { e.stopPropagation(); return; }   // набір у полі не доходить до гарячих клавіш оболонки; Enter і Esc — поле
    if (tg.matches?.('.ag-q,[data-ag="search-off"]')) { if (e.key === "Escape") { e.stopPropagation(); closeSearch(true); } return; }
    const row = tg.matches?.(".ag-it[data-key]") ? tg : tg.matches?.("button.ag-t") ? tg.closest(".ag-it[data-key]") : null;
    if (!row) { if (tg.closest?.(".ag-go,.ag-all,.agc-card")) e.stopPropagation(); return; }
    if (e.key === "F2") {
      const item = find(row.dataset.key);
      if (item?.canEdit) { e.preventDefault(); e.stopPropagation(); startEdit(item.key); }
      return;
    }
    if (e.key === "Enter") {
      const item = find(row.dataset.key);
      if (item && opens(item)) { e.preventDefault(); openCard(item); }
      else if (item) { e.preventDefault(); ui.open = item.key; rerender(); emit({ type: "fe-show", id: item.id, key: item.key, item }); }
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const cards = [...el.querySelectorAll(".ag-it[data-key]")], i = cards.indexOf(row), j = Math.max(0, Math.min(cards.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      ui.open = cards[j].dataset.key;
      ui.wantFocus = "card:" + ui.open;
      rerender();
      el.querySelector(`.ag-it[data-key="${CSS.escape(ui.open)}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };
  const onFocusOut = (e) => {
    if (ui.rendering) return;
    const q = e.target;
    const box = q.matches?.('.ag-q,[data-ag="search-off"]') ? q.closest(".ag-search") : null;
    const out = !!box && !box.contains(e.relatedTarget) && box.querySelector(".ag-q").value.trim() === "";   // у межах поля (на ×) пошук живе далі
    const byTab = tabbed; tabbed = false;
    if (out) closeSearch(byTab);
  };
  /* Натиск повз поле вводу (лупа, поле навколо) не забирає фокус — інакше порожній пошук закрився б під рукою. */
  const onDown = (e) => {
    const box = e.target?.closest?.(".ag-search");
    if (box && !e.target.closest("input,button")) { e.preventDefault(); box.querySelector(".ag-q").focus(); }
  };
  el.addEventListener("mousedown", onDown);
  el.addEventListener("click", onClick);
  el.addEventListener("input", onInput);
  el.addEventListener("keydown", onKey);
  el.addEventListener("focusout", onFocusOut);
  return () => {
    el.removeEventListener("mousedown", onDown); el.removeEventListener("click", onClick); el.removeEventListener("input", onInput);
    el.removeEventListener("keydown", onKey); el.removeEventListener("focusout", onFocusOut);
    reply.destroy();
  };
}

/* ═══ Маршрутизація в контролер ═══ */

/** Код відмови контролера/сервера → ключ i18n тосту. Невідомий → `agErrGeneric`. */
const TOAST_BY_REASON = {
  unreadable: "agErrUnreadable", busy: "agErrBusy", stale: "agErrStale", "changed-meanwhile": "agErrChanged", taken: "agErrTaken", gone: "agErrGone", unread: "agkErrPins", unknown: "agErrUnknown",
  "too-many-replies": "agErrTooMany", "bad-reply": "agErrBadReply", "bad-why": "agErrBadReply", "bad-text": "agErrBadReply", empty: "agErrEmpty", "scope-changed": "agErrScope", "bad-sha": "agErrBadSha",
  "bad-intent": "agErrBadIntent", "dup-screen": "agErrDupScreen", "sha-not-found": "agErrNoFlowAtPoint",
  /* Т-Б17a: причини наміру з полотна/дерева й скасування. Ціль зникла (`no-*`) = «вже немає»; решта — власні ключі. */
  "no-node": "agErrGone", "no-edge": "agErrGone", "no-state": "agErrGone", "no-flow": "agErrGone", changed: "agErrChanged",
  "id-clash": "agErrIdClash", v1: "agErrV1", downgrade: "agErrDowngrade", blocked: "agErrBlocked", "has-children": "agErrHasChildren",
  /* Детерміновані відмови мутації: повтор не допоможе, тож не загальне «спробуйте ще раз». */
  "dup-edge": "agErrDupEdge", cycle: "agErrCycle", "too-large": "agErrTooLarge",
};
/** Усі ключі, які може повернути `toastKeyFor` (оболонка й тест звіряють їх зі словником). */
export const TOAST_KEYS = [...new Set([...Object.values(TOAST_BY_REASON), "agSent", "agRestored", "agErrRollback", "agErrGeneric", "agErrLogFailed"])];

/** Результат контролера → ключ тосту або `null` (тихо). Невдалий відкат власного запису (`rollbackFailed`) важливіший за причину.
 *  Тихо й `no-change` (жест нічого не змінив); збій запису ЖУРНАЛУ (`which: "edits"`, `reason: "error"`, без коду сервера) — `agErrLogFailed`: змісту не торкались. */
export function toastKeyFor(ev, res) {
  if (!isObj(res)) return null;
  if (res.ok === false) {
    if (res.rollbackFailed) return "agErrRollback";
    if (res.reason === "no-change" && !res.code) return null;
    if (res.reason === "error" && res.which === "edits" && !TOAST_BY_REASON[res.code]) return "agErrLogFailed";
    return TOAST_BY_REASON[res.code] ?? TOAST_BY_REASON[res.reason] ?? "agErrGeneric";
  }
  if (res.ok === true && res.note === "changed" && (ev?.type === "undo" || ev?.type === "redo")) return "agErrChanged";   // скасування застало чуже значення: запис знято, змісту не чіпали
  if (res.ok === true && ev?.type === "flow-restore") return "agRestored";                         // повернення з історії: нотатка в журнал могла не лягти (`note`), але флоу повернуто
  return res.ok === true && ev?.type === "fe-reply" && ev.awaiting === true ? "agSent" : null;
}

/** Т-В18: тип події не-flow елемента → метод обробника джерела в `ctx.handlers[source]`. */
const OTHER_METHOD = { "fe-reply": "reply", "fe-resolve": "resolve", "fe-reopen": "reopen", "fe-takeback": "takeback", "fe-tuner-reset": "reset", "fe-text": "edit" };

/** Відмова збереження тексту (`fe-text`): поле правки відкривається знову з тим, що набрав власник, — чернетка не губиться. Перемальовка — окремо, якщо ще не було. */
function reopenEdit(ev, ctx) {
  if (ev?.type !== "fe-text" || !ev.key || !ctx?.ui) return;
  ctx.ui.editing = ev.key;
  ctx.ui.editDraft = ev.text;
  ctx.ui.wantFocus = "edit:" + ev.key;
  if (typeof ctx.rerender === "function") ctx.rerender();
}

/**
 * Подія панелі → дія контролера. `ctx`: `{me, show(item), openHistory(id), toast(key, ...args), ui?, rerender?}`. Повертає результат контролера (або `null`).
 * Невдала відповідь повертає чернетку в поле (`ui.drafts[key]`), щоб текст не пропав.
 */
export async function routePanelEvent(ev, ctl, ctx) {
  const toast = (k, ...a) => { if (typeof ctx?.toast === "function") ctx.toast(k, ...a); };
  let res = null;
  if (isOther(ev?.source) && ev.type !== "fe-show") {
    // Т-В18: не-flow події йдуть у `ctx.handlers[source]` (`reply(id,text)`, `resolve(id)`, `reopen(id)`, `takeback(id)`, `reset(id)`); `ctl` не чіпаємо.
    const method = OTHER_METHOD[ev.type];
    const h = ctx?.handlers?.[ev.source];
    res = method && typeof h?.[method] === "function" ? await h[method](ev.id, ev.text) : { ok: false, code: "unknown" };
    const k = toastKeyFor(ev, res);
    if (k) toast(k);
    if (isObj(res) && res.ok === false && ev.type === "fe-reply" && ev.key && ctx?.ui?.drafts) {
      ctx.ui.drafts[ev.key] = ev.text;
      if (typeof ctx.rerender === "function") ctx.rerender();
    }
    if (isObj(res) && res.ok === false) reopenEdit(ev, ctx);
    return res;
  }
  switch (ev?.type) {
    case "fe-show": if (typeof ctx?.show === "function") ctx.show(ev.item ?? null); return null;
    case "fe-history": if (typeof ctx?.openHistory === "function") ctx.openHistory(ev.id); return null;
    case "fe-undo": {
      const d = ctl.undoDepthOf(ev.id);
      if (d > 1) { toast("agUndoDepth", d); return null; }
      res = d === 1 ? await ctl.undo() : await ctl.dropEdit(ev.id);
      break;
    }
    case "fe-reply": res = await ctl.reply(ev.id, ev.text, ctx?.me); break;
    case "fe-why": res = await ctl.setWhy(ev.id, ev.text); break;
    case "fe-text": res = await ctl.setText(ev.id, ev.text); break;
    case "fe-delegate": res = await ctl.delegate(ev.check); break;
    case "fe-orphans-clear": res = await ctl.removeOrphans(); break;
    default: return null;                                     // fe-search / fe-close / fe-unscope — справа оболонки й `ui`
  }
  const key = toastKeyFor(ev, res);
  if (key) toast(key);
  if (isObj(res) && res.ok === false && (ev.type === "fe-reply" || ev.type === "fe-why") && ev.key && ctx?.ui?.drafts) {
    ctx.ui.drafts[ev.key] = ev.text;
    if (typeof ctx.rerender === "function") ctx.rerender();
  }
  if (isObj(res) && res.ok === false) reopenEdit(ev, ctx);
  return res;
}
