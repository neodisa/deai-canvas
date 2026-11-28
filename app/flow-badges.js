// Бейджі об'єктів на полотні «Флоу» (етап Б, Т-Б16): біля лівого верхнього кута вузла — марка агента 16 і число правок, що стосуються цього вузла.
// Показуються, поки панель «Агент» відкрита, і ЗАВЖДИ для вузла, де щось чекає відповіді (бурштинова рамка). Клік веде в панель зі скоупом на цей вузол.
// Модуль нічого не знає про оболонку: дані (`byNode` з `panelModel`) і дію (`onScope`) приносить викликач; сам шар лежить у `kit().ports` полотна й
// перемальовується за подіями `render` і `camera`. Усі рядки — через `t()`; назва вузла для `aria-label` — з `deps.labelOf`.
import { esc } from "./esc.js";
import { agentMarkSlot, mountMarks, disposeAgentMarks } from "./agent-mark.js";
import { t as tr } from "./i18n.js";

/** Що малювати: вузли ПОТОЧНОГО флоу з `byNode` (`'<флоу>:<вузол>'` → `{n, awaiting}`); при закритій панелі — лише ті, де є `awaiting`. Чиста функція. */
export function badgeSpecs({ byNode, flowId, open }) {
  const out = [];
  if (typeof flowId !== "string" || flowId === "" || byNode === null || typeof byNode !== "object") return out;
  const prefix = `${flowId}:`;
  for (const [key, v] of Object.entries(byNode)) {
    if (!key.startsWith(prefix) || v === null || typeof v !== "object") continue;
    const node = key.slice(prefix.length);
    const n = Number(v.n);
    if (node === "" || !(n > 0)) continue;
    const awaiting = v.awaiting === true;
    if (open || awaiting) out.push({ flow: flowId, node, n, awaiting });
  }
  return out;
}

/** Розмітка бейджів рядком (чисто): усе, що походить з даних (`flow`, `node`, назва), — через `esc`. */
export function badgesHTML(specs, labelOf, t = tr) {
  return specs.map((s) => {
    const label = labelOf(s.flow, s.node);
    const aria = s.awaiting ? t("agObjAsk", label, s.n) : t("agObj", label, s.n);
    return `<button class="fv-obadge${s.awaiting ? " ask" : ""}" type="button" data-flow="${esc(s.flow)}" data-node="${esc(s.node)}" aria-label="${esc(aria)}" title="${esc(aria)}">`
      + `${agentMarkSlot(s.awaiting ? "ask" : "idle", 16, `obj:${s.flow}:${s.node}`)}<b>${s.n}</b></button>`;
  }).join("");
}

/**
 * `view` — полотно (`createFlowView`: `kit()` і `on(type, fn)`). `deps`: `{onScope(flowId, nodeId), labelOf?(flowId, nodeId), t?}`.
 * Повертає `{update({byNode, open}), destroy()}`. `update` лише запам'ятовує дані й перемальовує; позиції рахуються з камери при кожному `render`/`camera`.
 */
export function createObjBadges(view, deps = {}) {
  const kit = view.kit();
  const t = deps.t ?? tr;
  const doc = kit.ports.ownerDocument;
  const layer = doc.createElement("div");
  layer.className = "fv-obadges";
  let data = { byNode: {}, open: false };
  let key = "";                                   // що зараз намальовано: розмітка перебудовується, лише коли змінився склад, число чи стан
  let dead = false;

  const labelOf = (flow, node) => { try { const s = typeof deps.labelOf === "function" ? deps.labelOf(flow, node) : ""; return typeof s === "string" && s !== "" ? s : node; } catch { return node; } };

  function paint() {
    if (dead) return;
    if (!layer.isConnected) kit.ports.append(layer);            // `flow-edit` чистить шар портів цілком (`replaceChildren`) — повертаємося на місце
    const flow = kit.flow()?.id ?? null;
    const specs = badgeSpecs({ byNode: data.byNode, flowId: flow, open: data.open }).filter((s) => kit.rectOf(s.node));
    const sig = JSON.stringify(specs.map((s) => [s.node, s.n, s.awaiting, labelOf(s.flow, s.node)]));
    if (sig !== key) {
      key = sig;
      disposeAgentMarks(layer);
      layer.innerHTML = badgesHTML(specs, labelOf, t);
      mountMarks(layer);
    }
    for (const el of layer.children) {
      const r = kit.rectOf(el.dataset.node);
      if (!r) continue;
      const p = kit.toScreen(r.x, r.y);
      el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
    }
  }

  const stop = (ev) => ev.stopPropagation();                    // як кнопки анатомії: полотно не починає тягнення й не знімає вибір під бейджем
  for (const type of ["pointerdown", "pointerup", "dblclick"]) layer.addEventListener(type, stop);
  layer.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const b = ev.target instanceof Element ? ev.target.closest(".fv-obadge") : null;
    if (!b || !layer.contains(b) || typeof deps.onScope !== "function") return;
    deps.onScope(b.dataset.flow, b.dataset.node);
  });
  const offs = [view.on("render", paint), view.on("camera", paint)];
  paint();

  return {
    update(next) { data = { byNode: next?.byNode ?? {}, open: next?.open === true }; paint(); },
    destroy() {
      if (dead) return;
      dead = true;
      for (const off of offs) off();
      disposeAgentMarks(layer);
      layer.remove();
    },
  };
}
