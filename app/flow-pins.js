import { cardMatches } from "./overview-pins.js";

/**
 * Кадри станів екрана-вузла: `[{ref, page, state}]`, `ref` = `вузол#стан`. Стан-чернетка без ключа (`pending`)
 * кадру не має — ні в схемі, ні в лічильнику екрана; вузол із `removing` свій кадр і його піни зберігає
 * (на полотні він червоний пунктиром, але на місці). Стан-параметри (`readStates`, flow-model.js) мають
 * `s.page === null`: сторінка — вузла, стан — `s.state`; стан-сторінка має `s.page`, а `s.state` для неї не береться.
 * Те саме правило — у `framesOf`/`frames()` (Т-В7a): тут його єдине місце в чистій моделі.
 */
export function stateFrames(n) {
  const out = [];
  for (const s of n.states ?? []) {
    if (s.pending) continue;
    const page = s.page ?? n.page, state = s.page ? null : s.state;
    if (page) out.push({ ref: `${n.id}#${s.id}`, page, state });
  }
  return out;
}

/**
 * Де у файлі флоу лежить ціль піна `{page, stateQ}` (результат `pinTarget`): `[{flowId, ref}]`, відкритий флоу першим.
 * `ref` — вузол або `вузол#стан` — рівно те, що розуміє `view.focus`. Вузли без сторінки (чернетки Б) і не-екрани
 * пропускаються: на них кадру нема.
 * УВАГА: функція читає лише `parsed.flows` — ВІДКРИТИЙ віртуальний флоу (`__draft`, `__loose`) там немає. Тому «Показати» на
 * ВІДКРИТОМУ полотні вирішує не вона, а `cardsOfPin(c, flowView.kit().framesAt(1)).length > 0` (Т-В10c); `flowsShowing` —
 * лише для ІНШИХ флоу.
 */
export function flowsShowing(parsed, target, openId = null) {
  if (!target) return [];
  const hits = [];
  for (const f of parsed?.flows ?? []) {
    for (const n of f.nodes) {
      if (n.kind !== "screen" || !n.page) continue;
      if (cardMatches({ page: n.page, state: n.state }, target)) hits.push({ flowId: f.id, ref: n.id });
      for (const s of stateFrames(n)) {
        if (cardMatches(s, target)) hits.push({ flowId: f.id, ref: s.ref });
      }
    }
  }
  return hits.sort((a, b) => Number(b.flowId === openId) - Number(a.flowId === openId));   // стабільне: решта — у порядку файла
}
