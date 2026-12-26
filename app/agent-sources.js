// Т-В17: чисті джерела панелі «Агент» (Флоу 2, етап В): піни агента, командні коментарі, доручені агенту, і пакет тюнера.
// Модуль чистий: ні DOM, ні мережі; усі рядки — через `t`. Оболонка лише передає знімок коментарів / пакет і `lookup`.
// Елементи мають контракт `panelModel` (flow-edits-view.js): { key, source, id, n, at, type, state, title, where, flow, nodes, edge, diff,
//   thread, last, askFirst, canUndo, canHistory, canEdit, canClose, canReopen, canTakeBack, canReset, overridden, edit, page, details?, note?, haystack }.
//   `canEdit` — власник може правити текст завдання (✎): лише пін агента, поки не закритий; командні й тюнер — ні.
import { assignedToClaude, audOf, repliesOf } from "./comments-model.js";
import { pinTarget } from "./overview-pins.js";

const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === "string" ? x : "");

/** `ДД.ММ.РРРР ГГ:ХХ` (формат коментатора, локальний час) → мс; не за форматом → 0. */
export function stampMs(ts) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(String(ts ?? ""));
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5])).getTime() : 0;
}

/** DВ9: куди веде клік по піну — командний → «Коментарі», решта → «Агент». */
export const panelForPin = (c) => (c && audOf(c) === "project" ? "comments" : "agent");
/** Кластер: хоч один командний → «Коментарі», інакше «Агент» (порожній — «Агент»). */
export const panelForPins = (list) => (arr(list).some((c) => c && audOf(c) === "project") ? "comments" : "agent");

const stateOf = (c) => (c.status === "resolved" ? "done" : repliesOf(c).at(-1)?.agent === true ? "awaiting" : "new");

function itemOf(c, source, { t, lookup, me, inBatch = null }) {
  const tg = pinTarget(c);
  const page = tg ? str(lookup?.pageTitle?.(tg.page)) || tg.page : "";
  const place = typeof lookup?.pinNodes === "function" ? lookup.pinNodes(c) : null;
  const state = stateOf(c);
  const rs = repliesOf(c), lastR = rs[rs.length - 1];
  const head = source === "team" ? str(c.author) : c.n == null ? "" : `#${c.n}`;
  const where = [head, page].filter((x) => x !== "").join(" · ");
  const said = (r) => (r.agent === true ? { who: "agent", name: t("agTitle"), text: str(r.text) }
    : !me || !str(r.author) || r.author === me ? { who: "me", name: t("agYou"), text: str(r.text) }
      : { who: "other", name: str(r.author), text: str(r.text) });
  const thread = rs.map((r) => (r.id ? { id: String(r.id), ...said(r) } : said(r)));
  return {
    key: `${source}:${c.id}`, source, id: c.id, n: c.n, at: stampMs(c.ts), type: source, state, title: str(c.text), where,
    inBatch: source === "pin" && typeof inBatch === "function" && inBatch(c.id) === true,                 // піни в пачці чи в ході режиму «Тут»: острівець не рахує їх «очікує агента»
    flow: str(place?.flow), nodes: arr(place?.nodes), edge: null, diff: null, thread,
    last: state === "awaiting" && lastR ? str(lastR.text) : "",
    askFirst: false, canUndo: false, canHistory: false, canEdit: source === "pin" && state !== "done",
    canClose: state !== "done", canReopen: state === "done", canTakeBack: source === "team" && state !== "done" && assignedToClaude(c),
    canReset: false, overridden: false, edit: null, page: tg?.page ?? "",
    haystack: [c.n == null ? "" : `#${c.n}`, str(c.text), where, page, str(c.author), ...thread.map((x) => x.text), ...thread.map((x) => x.name)].join(" ").toLowerCase(),
  };
}

/** Елемент командного коментаря для картки агента — і того, який агентові не доручали. */
export const teamItemOf = (c, ctx) => itemOf(c, "team", ctx);

/** Знімок коментарів → `{pin, team}` (DВ6): лише `scope === 'current'`; піни агента — `audOf === 'local'`; командні — лише доручені агенту. */
export function commentItems(snapshot, ctx) {
  const out = { pin: [], team: [] };
  for (const c of arr(snapshot?.comments)) {
    if (!isObj(c) || c.scope !== "current") continue;
    if (audOf(c) === "local") out.pin.push(itemOf(c, "pin", ctx));
    else if (assignedToClaude(c)) out.team.push(itemOf(c, "team", ctx));
  }
  return out;
}

/** Пакет тюнера (`packageJSON(tuneState)`) → один елемент, лише `ready` і `editCount > 0` (DВ8). */
export function tunerItems(pkg, { t, lookup }) {
  if (!isObj(pkg) || pkg.status !== "ready" || !(pkg.editCount > 0)) return [];
  const els = arr(pkg.elements).filter(isObj);
  const details = els.flatMap((el) => arr(el.edits).filter(isObj).map((e) => ({
    el: str(el.label) || str(el.selector), prop: str(e.prop), from: String(e.from ?? ""), to: String(e.to ?? ""),
  })));
  const pages = [...new Set(els.map((el) => str(el.page)).filter((p) => p !== ""))];
  const where = pages.map((p) => str(lookup?.pageTitle?.(p)) || p).join(" · ");
  const title = t("agxTunerTitle", pkg.editCount);
  return [{
    key: "tuner:pkg", source: "tuner", id: "pkg", n: 0, at: 0, type: "tuner", state: "new", title, where, flow: "", nodes: [],
    edge: null, diff: null, thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canEdit: false,
    canClose: false, canReopen: false, canTakeBack: false, canReset: true, overridden: false, edit: null,
    details, note: str(pkg.note), page: pages[0] ?? "",
    haystack: [title, where, str(pkg.note), ...details.map((d) => `${d.el} ${d.prop} ${d.from} ${d.to}`)].join(" ").toLowerCase(),
  }];
}
