/** UI-16: нижче цієї екранної ширини вибраного вузла панель дій показує лише іконки (підписи — у `title`/`aria-label`). */
export const COMPACT_BELOW = 300;
export const isCompact = (w) => typeof w === "number" && w < COMPACT_BELOW;

/** Клавіатурний міст полотно → панель дій: Tab без модифікаторів веде на першу кнопку, Esc із панелі — назад. Чиста: рішення за станом. */
export function tabAction(ev, { hasPanel, typing, inPanel }) {
  if (!hasPanel || typing || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  if (ev.key === "Tab" && !ev.shiftKey && !inPanel) return "enter";
  if (ev.key === "Escape" && inPanel) return "leave";
  return null;
}
/** Вішає міст на `doc` у фазі ЗАХОПЛЕННЯ (Esc мусить дійти сюди раніше за «драбинку Esc» оболонки й не зняти виділення). Повертає функцію зняття. */
export function installTabBridge({ getPanel, isDead, canKeys, typing, offCanvas, doc = document }) {
  const fn = (ev) => {
    if (isDead() || !canKeys(ev) || offCanvas()) return;
    const panel = getPanel();
    const act = tabAction(ev, { hasPanel: !!panel, typing: !!(typing(ev.target) || typing(doc.activeElement)), inPanel: !!panel && panel.el.contains(doc.activeElement) });
    if (act === "enter") {
      // глушимо Tab лише коли фокус реально перейшов у панель; інакше (немає кнопок / усі disabled) користувач застряг би
      const b = panel.el.querySelector("button:not([disabled])"); b?.focus();
      if (b && doc.activeElement === b) ev.preventDefault(); }
    else if (act === "leave") {
      if (panel.el.querySelector(".fv-act-menu")) return;   // відкрите меню «Анатомія»/«Ще» саме закривається на Esc (його слухач стоїть пізніше) — інакше ми б його заглушили
      doc.activeElement?.blur?.(); ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); }
  };
  doc.addEventListener("keydown", fn, true);
  return () => doc.removeEventListener("keydown", fn, true);
}
