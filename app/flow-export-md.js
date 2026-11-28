// flow-2c: Д Т-В3 — експорт флоу текстом (Markdown). Чиста: без DOM. Лише про те, що є: вузли `removing`/`pending` не пишуться.
import { flowCrumbs } from "./flow-tree.js";
import { alive, pathOf } from "./flow-walk.js";
import { t as tDefault } from "./i18n.js";

/** Текст людей → безпечний рядок Markdown: переноси й табуляції — в пробіл, розмітка — екранована. */
export const md = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/([\\`*_{}[\]<>#|~])/g, "\\$1");

export function flowMarkdown(parsed, flowId, { t = tDefault } = {}) {
  const flow = (parsed?.flows ?? []).find((f) => f.id === flowId);
  if (!flow) return "";
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const flowTitle = (id) => (parsed.flows.find((f) => f.id === id)?.title) ?? id;
  // Назва вузла: `label` (Старт/Фініш — його типове імʼя, запасне — i18n); підфлоу без `label` — назва вкладеного флоу.
  const name = (n) => md(n.label || (n.kind === "start" ? t("flowStart") : n.kind === "end" ? t("flowEnd")
    : n.kind === "sub" ? flowTitle(n.flow) : n.page || n.id));
  const nameOf = (id) => name(byId.get(id));
  const go = (e) => (e.kind === "go" || e.kind === "branch");

  const out = [`# ${flowCrumbs(parsed, flowId).map((c) => md(c.title)).join(" / ")}`];
  const section = (title, lines) => { if (lines.length) out.push("", `## ${title}`, ...lines); };

  const path = pathOf(flow);
  section(t("fexMdPath"), path.map((id, i) => {
    const head = `${i + 1}. ${nameOf(id)}`;
    if (i === path.length - 1) return head;
    const e = flow.edges.find((x) => x.from === id && x.to === path[i + 1] && go(x));
    return `${head} — ${e?.label ? `«${md(e.label)}»` : t("fexMdNext")} → ${nameOf(path[i + 1])}`;
  }));

  section(t("fexMdDecisions"), flow.nodes.filter((n) => n.kind === "decision" && alive(flow, n.id)).flatMap((n) => {
    const outs = flow.edges.filter((e) => e.from === n.id && e.fromState == null && e.kind === "branch" && alive(flow, e.to));
    return outs.length ? [`- ${name(n)} — ${outs.map((e) => `${e.label ? `${md(e.label)} ` : ""}→ ${nameOf(e.to)}`).join("; ")}`] : [];
  }));

  const states = [];
  for (const n of flow.nodes) {
    if (n.kind !== "screen" || !alive(flow, n.id)) continue;
    for (const st of n.states) {
      if (st.removing || st.pending) continue;
      const head = `- ${name(n)} · ${md(st.label)}`;
      const ins = flow.edges.filter((e) => e.to === n.id && e.toState === st.id && alive(flow, e.from));
      if (!ins.length) { states.push(head); continue; }
      for (const e of ins) {
        const tail = e.kind === "when" ? (e.when ? t("fexMdIf", md(e.when)) : "")
          : e.kind === "branch" ? [nameOf(e.from), md(e.label)].filter(Boolean).join(" · ")
          : e.label ? `«${md(e.label)}»` : "";
        states.push(tail ? `${head} — ${tail}` : head);
      }
    }
  }
  section(t("fexMdStates"), states);

  const onPath = new Set(path);
  section(t("fexMdOther"), flow.nodes.filter((n) => n.kind === "screen" && alive(flow, n.id) && !onPath.has(n.id)).map((n) => `- ${name(n)}`));
  section(t("fexMdSub"), flow.nodes.filter((n) => n.kind === "sub" && alive(flow, n.id)).map((n) => `- ${name(n)}`));
  return out.join("\n") + "\n";
}
