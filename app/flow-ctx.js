// flow-2g Г1 Т-Г1.7 (P1): модель контекстного меню полотна «Флоу». Чиста; малює оболонка.
import { keyHint } from "./key-hint.js";

/** «Скасувати» й «Повторити» (недоступні — у меню з `disabled`: меню ніколи не порожнє); Г3 (DГ6): «Прибрати вибране» — лише коли у вибраному є що прибрати
 *  (`removable` > 0), інакше меню як у Г1. `kbd` — підказка клавіш за платформою; у «Прибрати вибране» — та сама ⌫, що в довідці `?`. */
export function flowCtxItems({ canUndo = false, canRedo = false, removable = 0, mac = false, locked = false, t }) {
  const items = [
    { id: "undo", label: t("fgCtxUndo"), kbd: keyHint("⌘Z", mac), disabled: locked || !canUndo },
    { id: "redo", label: t("fgCtxRedo"), kbd: keyHint("⇧⌘Z", mac), disabled: locked || !canRedo },
  ];
  if (Number.isInteger(removable) && removable > 0) items.push({ id: "remove-sel", label: t("fgCtxRemoveSel"), kbd: "⌫", disabled: locked });
  return items;
}
