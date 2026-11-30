// flow-2c: Д Т-В2 — «Пройти»: машина станів над відкритим флоу (результат `readFlows`). Чиста: без DOM і без записів.
import { alive, mainEdgeIndices, pathOf } from "./flow-model.js";
export { alive, pathOf };   // живий шлях і `alive` тепер у flow-model; імена лишаються імпортованими звідси

const nodeOf = (flow, id) => flow.nodes.find((n) => n.id === id) || null;
/** Спадкоємці кроку: ребра go/branch до живих вузлів, у порядку файла. `back` і `when` — не прохід; ребра зі СТАНУ екрана (`fromState`) — теж не прохід. */
const outs = (flow, id) => flow.edges.map((e, edge) => ({ e, edge }))
  .filter(({ e }) => e.from === id && e.fromState == null && (e.kind === "go" || e.kind === "branch") && alive(flow, e.to));

export const walkable = (flow) => pathOf(flow).length >= 3;

export function walkInit(flow) {
  const main = pathOf(flow);
  return main.length >= 3 ? { main, i: 0, trail: [], via: null } : null;
}

export const walkAt = (s) => (s.trail.length ? s.trail[s.trail.length - 1] : s.main[s.i]);

/** Ходи з поточного вузла. Вузол, що вже є в бічному сліді, ходом не є — слід не зациклюється. */
export function walkChoices(flow, s) {
  const nextMain = s.trail.length ? null : s.main[s.i + 1];
  return outs(flow, walkAt(s)).filter(({ e }) => !s.trail.includes(e.to))
    .map(({ e, edge }) => ({ to: e.to, edge, main: e.to === nextMain, label: e.label || nodeOf(flow, e.to)?.label || e.to }));
}

export function walkPick(flow, s, to) {
  const c = walkChoices(flow, s).find((x) => x.to === to);
  if (!c) return s;
  if (c.main) return { ...s, i: s.i + 1 };
  const back = s.main.indexOf(to);
  if (back >= 0) return { main: s.main, i: back, trail: [], via: null };   // слід уперся у вузол основного шляху — повернулись у нього
  return { ...s, trail: [...s.trail, to], via: s.trail.length ? s.via : c.label };
}

export function walkNext(flow, s) {
  if (!s.trail.length) return s.i < s.main.length - 1 ? { ...s, i: s.i + 1 } : s;
  const c = walkChoices(flow, s);
  return c.length === 1 ? walkPick(flow, s, c[0].to) : s;
}

export function walkPrev(s) {
  if (s.trail.length) { const trail = s.trail.slice(0, -1); return { ...s, trail, via: trail.length ? s.via : null }; }
  return s.i > 0 ? { ...s, i: s.i - 1 } : s;
}

/**
 * Перебудова стану після перечитування `flow.json` (чиста; оболонка лише кличе її).
 * `null` — продовжувати нема чого: вузол основного шляху зник або шлях став коротшим за 3.
 * Бічний слід обрізається на першому переході без живого ребра (мертвий вузол посередині теж ріже слід) (порожній слід — повернення на вузол розвилки); `i` перераховується за id.
 */
export function walkRebase(flow, s) {
  const main = pathOf(flow);
  if (main.length < 3) return null;
  const bi = main.indexOf(s.main[s.i]);
  if (bi < 0) return null;
  const trail = [];
  let prev = main[bi];
  for (const id of s.trail) { if (!outs(flow, prev).some(({ e }) => e.to === id)) break; trail.push(id); prev = id; }
  return trail.length ? { main, i: bi, trail, via: s.via } : { main, i: bi, trail: [], via: null };
}

/** Набори для підсвітки полотна: вузли шляху й сліду, номери кроків шляху, індекси ребер шляху, поточне ребро, лічильник. */
export function walkView(flow, s) {
  const nodes = new Set([...s.main, ...s.trail]);
  const steps = new Map(s.main.map((id, k) => [id, k + 1]));
  const edgeBetween = (a, b) => mainEdgeIndices(flow, [a, b])[0] ?? null;
  const mainEdges = new Set(mainEdgeIndices(flow, s.main));
  let curEdge = null;
  if (s.trail.length) curEdge = edgeBetween(s.trail.length > 1 ? s.trail[s.trail.length - 2] : s.main[s.i], walkAt(s));
  else if (s.i + 1 < s.main.length) curEdge = edgeBetween(s.main[s.i], s.main[s.i + 1]);
  return {
    nodes, steps, mainEdges, curEdge, side: s.trail.length > 0,
    counter: s.trail.length ? { side: true, via: s.via, j: s.trail.length } : { i: s.i + 1, n: s.main.length },
    canNext: walkNext(flow, s) !== s, canPrev: walkPrev(s) !== s,
  };
}

/** Модель панельки (чиста, без DOM). Назва Старт/Фініш — `label` вузла (його типове імʼя вже поставив `readFlows`), запасне — i18n.
 *  Чипи гілок — лише на вузлі-РІШЕННІ: екран із двома виходами чипів не дає (прототип проходу лінійний). */
export function walkBarModel(flow, s, { t }) {
  const n = nodeOf(flow, walkAt(s));
  if (!n) return null;   // вузол зник після перечитування: панельку нічим малювати
  const v = walkView(flow, s);
  const title = n.kind === "start" ? (n.label || t("flowStart")) : n.kind === "end" ? (n.label || t("flowEnd"))
    : (n.label || n.page || n.flow || n.id);
  const raw = walkChoices(flow, s);
  const side = s.trail.length > 0;
  const last = !side && s.i === s.main.length - 1;
  const decision = n.kind === "decision" && raw.length >= 2;
  const kind = side ? "branch" : decision ? "decision" : last ? "last" : "main";
  // P3: смуга прогресу — лише основний шлях; на гілці «пройдено» до розгалуження + окремий сегмент гілки одразу після нього
  const seg = s.main.map((_, j) => (j < s.i ? "v" : j === s.i ? (side ? "v" : "c") : "a"));
  if (side) seg.splice(s.i + 1, 0, "brc");
  const subOf = (c) => { const l = nodeOf(flow, c.to)?.label; return l && l !== c.label ? l : ""; };
  // головна гілка — першою (порядок `walkChoices` — порядок файла, його тести лишаються; `sort` стабільний)
  const choices = decision
    ? raw.map((c) => ({ to: c.to, label: c.label, main: c.main, sub: subOf(c) })).sort((a, b) => Number(b.main) - Number(a.main))
    : [];
  return {
    title, kind, seg,
    tag: side ? t("fgWalkOffPath") : "",
    done: last ? t("fgWalkDone") : "",
    counter: side ? t("fwkBranch", s.via, s.trail.length) : t("fwkStep", s.i + 1, s.main.length),
    canPrev: v.canPrev, canNext: v.canNext,
    choices,
    openPage: n.page || null, openSub: n.kind === "sub" ? n.flow : null,
  };
}
