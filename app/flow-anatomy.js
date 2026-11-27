// Анатомія екрана: пʼять шарів під кадром на полотні «Флоу». Чистий модуль без DOM —
// рядки з даних (pages.data, label, when, імʼя елемента) тут лише дані; HTML із них не складаємо.
// Кожен рядок має `type`, щоб етап Б додав свої (`anat`, `draft`) без зміни форми результату.

export const LAYERS = ["data", "input", "go", "inplace", "exit"];

const str = (v) => (typeof v === "string" ? v : "");

/**
 * @param flow     нормалізований флоу з `readFlows`
 * @param vertex   {node, state}
 * @param geo      геометрія кадру (v3) або null — без неї є лише ребра
 * @param pageInfo `parsed.pages[page]` або undefined
 */
export function anatomyOf(flow, vertex, geo, pageInfo) {
  const out = { data: [], input: [], go: [], inplace: [], exit: [] };
  const state = vertex?.state ?? null;
  // `anat`/`draft` етапу Б сюди свідомо не читаємо: невідомі поля сторінки не мають ламати шар даних.
  const data = Array.isArray(pageInfo?.data) ? pageInfo.data : [];
  for (const d of data) if (typeof d === "string" && d) out.data.push({ type: "data", text: d });

  const edges = Array.isArray(flow?.edges) ? flow.edges : [];
  const clicks = [];
  const whens = [];
  const withEdge = new Set();
  edges.forEach((e, i) => {
    if (e.from !== vertex?.node || (e.fromState ?? null) !== state) return;
    if (e.el) withEdge.add(e.el);
    const to = { node: e.to, state: e.toState ?? null };
    if (e.kind === "back") {
      out.exit.push(edgeItem(e, i, to));
    } else if (e.kind === "when" && !e.el) {
      whens.push({ type: "when", text: str(e.when), edge: i, to });
    } else {
      clicks.push(edgeItem(e, i, to));
    }
  });

  // Елемент, з якого вже є ребро, другим рядком не дублюємо.
  const nowhere = [];
  const els = geo && geo.flow && typeof geo.flow === "object" && !Array.isArray(geo.flow) ? geo.flow : null;
  if (els) {
    for (const el of Object.keys(els)) {
      if (withEdge.has(el)) continue;
      const role = els[el]?.role;
      if (role === "input") out.input.push({ type: "el", text: el, el });
      else if (role === "inplace") out.inplace.push({ type: "el", text: el, el });
      else if (role === "exit") out.exit.push({ type: "el", text: el, el });
      // порожня чи невідома роль = «go»: кнопка без ребра — дірка у флоу
      else nowhere.push({ type: "el", text: el, el, nowhere: true });
    }
  }
  out.go = [...clicks, ...nowhere, ...whens];
  return out;
}

function edgeItem(e, i, to) {
  const item = { type: "edge", text: e.label || e.el || "", edge: i, to };
  if (e.el) item.el = e.el;
  if (e.gesture) item.gesture = e.gesture;
  if (e.kind === "when" && typeof e.when === "string" && e.when) item.when = e.when;   // умова — для етапу Б
  return item;
}
