// flow-2g Г1 Т-Г1.7 (P1): модель контекстного меню полотна «Флоу». Чиста; малює оболонка.
import { keyHint } from "./key-hint.js";

/** Лише «Скасувати» й «Повторити» (решта пунктів прототипу — пізніші етапи). Недоступні пункти лишаються в меню з `disabled`
 *  (меню ніколи не порожнє); `kbd` — підказка клавіш за платформою. */
export function flowCtxItems({ canUndo = false, canRedo = false, mac = false, locked = false, t }) {
  return [
    { id: "undo", label: t("fgCtxUndo"), kbd: keyHint("⌘Z", mac), disabled: locked || !canUndo },
    { id: "redo", label: t("fgCtxRedo"), kbd: keyHint("⇧⌘Z", mac), disabled: locked || !canRedo },
  ];
}
