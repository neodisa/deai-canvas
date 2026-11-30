/**
 * flow-2g Г3 (DГ6): чиста модель вибору на полотні «Флоу» — множина елементів, Shift+клік, рамка, режим лівої кнопки, порядок прибирання групи.
 * Без DOM і без стану: полотно (`flow-view.js`) тримає вибір і малює, редагування (`flow-edit.js`) ставить режим і прибирає.
 *
 * Елемент вибору: вузол чи стан — `{type: "node", id: "n" | "n#st"}`; ребро — `{type: "edge", id: <індекс у flow.edges>}`.
 */
const isItem = (x) => !!x && typeof x === "object"
  && ((x.type === "node" && typeof x.id === "string" && x.id !== "") || (x.type === "edge" && Number.isInteger(x.id) && x.id >= 0));

/** Ключ елемента: вузол «1» і ребро 1 — різні елементи. */
export const selKey = (it) => `${it.type === "edge" ? "e" : "n"}:${it.id}`;

/** Нормалізований вибір: лише справжні елементи (копії), без дублів, у порядку першого приходу. */
export function selNorm(list) {
  const seen = new Set(), out = [];
  for (const it of Array.isArray(list) ? list : []) {
    if (!isItem(it)) continue;
    const k = selKey(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ type: it.type, id: it.id });
  }
  return out;
}
export const selHas = (list, it) => isItem(it) && selNorm(list).some((x) => selKey(x) === selKey(it));

/** Shift+клік: елемент є — знімаємо, нема — додаємо в кінець. Новий масив; вхід не чіпаємо. Не елемент — вибір як був. */
export function selToggle(list, it) {
  const base = selNorm(list);
  if (!isItem(it)) return base;
  const k = selKey(it);
  return base.some((x) => selKey(x) === k) ? base.filter((x) => selKey(x) !== k) : [...base, { type: it.type, id: it.id }];
}

/** Той самий набір елементів (порядок не важить). */
export function selSame(a, b) {
  const A = selNorm(a), B = selNorm(b);
  if (A.length !== B.length) return false;
  const ks = new Set(A.map(selKey));
  return B.every((x) => ks.has(selKey(x)));
}

/** Одиночний вибір — його елемент; група чи порожньо — `null` (панель дій, порти, ручки й F2 — лише в одиночного). */
export const selOne = (list) => (Array.isArray(list) && list.length === 1 && isItem(list[0]) ? list[0] : null);

/** Прямокутник із двох точок (будь-який напрямок тягнення): `{x0, y0, x1, y1}`, `x0 ≤ x1`, `y0 ≤ y1`. */
export const normRect = (a, b) => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });

/** Перетин двох прямокутників `{x0, y0, x1, y1}`; дотик краєм — теж перетин (рамка «зачепила» вузол). */
export const rectsHit = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** Рамка: `boxes` — `[{id, x0, y0, x1, y1}]` вузлів у тих самих (екранних) координатах, що й `rect`. Без Shift — лише влучені вузли;
 *  з Shift (`add`) — `base` плюс влучені (рамка лише додає: знятих не знімає, ребра й стани бази лишаються). */
export function marqueeSel(base, rect, boxes, add) {
  const hits = (Array.isArray(boxes) ? boxes : []).filter((b) => rectsHit(rect, b)).map((b) => ({ type: "node", id: b.id }));
  return add ? selNorm([...selNorm(base), ...hits]) : selNorm(hits);
}

/** Обгортка групи: обʼєднання прямокутників `{x0, y0, x1, y1}`; порожньо — `null`. */
export function groupBox(rects) {
  const list = Array.isArray(rects) ? rects : [];
  if (!list.length) return null;
  return list.reduce((g, r) => ({ x0: Math.min(g.x0, r.x0), y0: Math.min(g.y0, r.y0), x1: Math.max(g.x1, r.x1), y1: Math.max(g.y1, r.y1) }));
}

/** Режим лівої кнопки полотна за інструментом острівця (`edit` — правка дозволена й полотно не під замком):
 *  "select" — V: клік вибирає, Shift+клік додає/знімає, тягнення по порожньому — рамка; "hand" — H: будь-яке тягнення панорамує, клік нічого не вибирає;
 *  "pan" — як до Г3 (читання, замки, S/D/A): тягнення по порожньому панорамує, клік вибирає один елемент. Пробіл полотно додає саме. */
export const pointerOf = (tool, edit) => (!edit ? "pan" : tool === "hand" ? "hand" : tool === "select" ? "select" : "pan");

/** Пробіл — тимчасова «Рука»: `code` Space чи `key` " ", без ⌘/ctrl/alt і не під IME. Автоповтор не відсіюємо: його теж треба спожити. */
export const spaceKey = (ev) => !!ev && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.isComposing && ev.keyCode !== 229 && (ev.code === "Space" || ev.key === " ");

/** Shift+клік (і Shift+рамка) додають до вибору. */
export const addsToSel = (ev) => !!ev && ev.shiftKey === true;

/** Порядок прибирання групи: ребра → стани → вузли, усередині — порядок вибору. Відкат власної чернетки-вузла (Р9) забирає й ребра,
 *  створені тим самим записом, тож ребро мусить отримати свій намір раніше за вузол. */
export function removeOrder(list) {
  const rank = (it) => (it.type === "edge" ? 0 : it.id.includes("#") ? 1 : 2);
  return selNorm(list).map((it, i) => [it, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([it]) => it);
}
