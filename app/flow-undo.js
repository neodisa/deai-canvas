// Стек скасування Cmd+Z / ⇧Cmd+Z Флоу 2 (етап Б, Т-Б5c): чистий, без DOM і вводу-виводу. Р10 — стек покриває ВСЕ, що власник робить на полотні:
//   {type: "edit", editId, intent, ids}                     змістова правка (запис журналу `editId`; `ids` — id вузлів, що їх створив намір: redo відтворює ТІ САМІ);
//   {type: "layout", intent, inverse}                      розкладка (`node-layout`/`edge-layout`; `inverse` дає `applyIntent`);
//   {type: "delete-draft", intent, record, removed}        видалення власної чернетки (Р9: `record` — видалений запис журналу, `removed` — надгробок `revertEdit`).
//   {type: "batch", entries: [edit | delete-draft, …≥2]}   група (Г3): прибрати кілька вибраних — ОДИН крок ⌘Z; скасування у зворотному порядку, повтор — у прямому.
// `push` без відомого `type` кидає (хиби типу не мовчать). Новий `push` очищує redo. `setScope(key)` при зміні ключа (`<itN>|<flowId>`) очищує обидва стеки.
// Глибина — 50. Контролер (`flow-commit.js`) ВОЛОДІЄ стеком: оболонка ним не керує, лише викликає `setScope`.
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);

export const UNDO_TYPES = ["edit", "layout", "delete-draft", "batch"];
export const UNDO_MAX = 50;

/* Г3: член групи — лише змістова правка чи видалення власної чернетки (групу дає «прибрати вибране»); група з одного — не група (`batchOf`). */
const BATCH_LEAF = ["edit", "delete-draft"];
const checked = (entry) => {
  if (!isObj(entry) || !UNDO_TYPES.includes(entry.type)) throw new Error("undo: unknown record type");
  if (entry.type === "batch" && !(Array.isArray(entry.entries) && entry.entries.length > 1 && entry.entries.every((e) => isObj(e) && BATCH_LEAF.includes(e.type)))) throw new Error("undo: bad batch");
  return entry;
};
/** Г3: записи групи → один запис стека; з одного — сам запис. */
export const batchOf = (list) => (list.length === 1 ? list[0] : { type: "batch", entries: [...list] });

export function createUndoStack() {
  let undo = [], redo = [], scope = null;
  const trim = () => { while (undo.length > UNDO_MAX) undo.shift(); };
  return {
    /** Новий запис; redo скидається. */
    push(entry) { undo.push(checked(entry)); trim(); redo = []; },
    peekUndo: () => undo[undo.length - 1] ?? null,
    peekRedo: () => redo[redo.length - 1] ?? null,
    /** Вершину undo — у redo (після успішного скасування). `replacement` (Г3) — що саме класти в redo (група, у якої частину вже зняли окремо). → переміщений запис | `null`. */
    moveToRedo(replacement) {
      if (undo.length === 0) return null;
      const e = replacement === undefined ? undo[undo.length - 1] : checked(replacement);    // перевірка ДО вилучення: відмовлена заміна не губить вершину
      undo.pop(); redo.push(e);
      return e;
    },
    /** Г3: замінити вершину undo, redo не чіпаючи (групове скасування зупинилось на тимчасовому збої: лишається решта групи). → новий запис | `null`. */
    replaceUndo(entry) {
      if (undo.length === 0) return null;
      undo[undo.length - 1] = checked(entry);
      return entry;
    },
    /** Вершину redo — назад в undo (після успішного redo); `replacement` — оновлений запис (redo змістової правки дає НОВИЙ `editId`, видалення чернетки — новий `record`/`removed`). */
    moveToUndo(replacement) {
      if (redo.length === 0) return null;
      const back = replacement === undefined ? redo[redo.length - 1] : checked(replacement);      // перевірка ДО вилучення: відмовлений запис не губить вершину redo
      redo.pop();
      undo.push(back); trim();
      return back;
    },
    /** Зняти вершину undo без переносу в redo (запис правки зник із журналу — скасовувати нічого). */
    dropUndo() { return undo.pop() ?? null; },
    clearRedo() { redo = []; },
    clear() { undo = []; redo = []; },
    /** Інший ключ — інша область (ітерація чи флоу): обидва стеки очищуються; той самий ключ нічого не чіпає. */
    setScope(key) { if (key !== scope) { scope = key; undo = []; redo = []; } },
    size: () => ({ undo: undo.length, redo: redo.length }),
    /** Глибина правки `editId` у стеку undo: 1 — вершина (скасується першою ⌘Z), 2 — під нею… Рахуються ВСІ записи (розкладка й видалення чернетки теж скасовуються ⌘Z). Немає — 0. Члени групи (`batch`) не рахуються: ↶ картки знімає лише свій запис (`dropEdit`), а груповий ⌘Z його потім пропускає. */
    depthOf(id) {
      if (typeof id !== "string" || id === "") return 0;
      for (let i = undo.length - 1, d = 1; i >= 0; i--, d++) if (undo[i].type === "edit" && undo[i].editId === id) return d;
      return 0;
    },
  };
}
