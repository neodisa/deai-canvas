// Словник намірів редагування флоу — контракт між UI (видає наміри) і записом (applyIntent, Т-Б4a).
// Цей модуль — єдине джерело ФОРМИ намірів; семантика — у плані/спеці, перевірка значень — в applyIntent.

/** op → {req: обовʼязкові поля, opt: необовʼязкові}; значення — лише імена. */
export const INTENTS = {
  "add-flow": { req: ["parent", "title"], opt: [] },
  // cell — відпускання стрілки в порожнечі: клітинка під курсором (без розсуву)
  "add-screen": { req: ["flow", "from", "side", "pageId", "name"], opt: ["state", "cell"] },
  "add-decision": { req: ["flow"], opt: ["from", "side", "cell"] },
  "add-edge": { req: ["flow", "from", "to", "fromSide", "toSide"], opt: [] },
  "add-state": { req: ["flow", "node", "name"], opt: [] },
  extract: { req: ["flow", "node", "title"], opt: [] },
  redirect: { req: ["flow", "edge", "end", "to"], opt: [] },
  relabel: { req: ["flow", "target", "field", "value"], opt: ["when"] },
  "rename-flow": { req: ["flow", "title"], opt: [] },
  // after — id сестри, ПІСЛЯ якої стоїть флоу; null — першим (єдина форма порядку)
  "move-flow": { req: ["flow", "parent", "after"], opt: [] },
  "remove-node": { req: ["flow", "node"], opt: ["state"] },
  "remove-edge": { req: ["flow", "edge"], opt: [] },
  "remove-flow": { req: ["flow"], opt: [] },
  "anat-add": { req: ["page", "layer", "text"], opt: [] },
  "anat-remove": { req: ["page", "layer", "text"], opt: [] },
  note: { req: ["flow", "text"], opt: ["node", "edge", "check"] },
  // expect — очікуване поточне значення (для скасування/повтору: розбіжність → changed)
  "edge-layout": { req: ["flow", "edge"], opt: ["route", "fromSide", "toSide", "expect"] },
  // moves: [{node: {id, kind, page?}, from: rawPos|null, to: {col, row}}] — розкладка вузлів як намір (Cmd+Z)
  "node-layout": { req: ["flow", "moves"], opt: [] },
};

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

// Шість символів [a-z0-9] з одного генератора; кожен виклик rnd дає наступний символ.
function slug(rnd) {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.min(ALPHABET.length - 1, Math.floor(rnd() * ALPHABET.length))];
  return s;
}

/** Нові id сутностей флоу; rnd підміняється в тестах для детермінованості. */
export function newIds(rnd = Math.random) {
  return {
    flow: "f-" + slug(rnd),
    node: "n-" + slug(rnd),
    edge: "e-" + slug(rnd),
    sub: "s-" + slug(rnd),
    state: "st-" + slug(rnd),
    dec: "d-" + slug(rnd),
  };
}
