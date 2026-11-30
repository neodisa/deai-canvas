/** UI-16: нижче цієї екранної ширини вибраного вузла панель дій показує лише іконки (підписи — у `title`/`aria-label`). */
export const COMPACT_BELOW = 300;
export const isCompact = (w) => typeof w === "number" && w < COMPACT_BELOW;
