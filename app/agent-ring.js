// Кільце контексту (C1, рішення R1–R6): скільки вікна розмови зайнято, «Стиснути зараз» і «Стискати автоматично». Чистий модуль. Меню — меню ДС; оболонка
// підключає його тим самим шляхом, що меню моделі й режиму (`data-agm-menu`).
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { menuHTML } from "./ds-menu.js";
import { shownOf } from "./agent-chat-model.js";

/** З якого відсотка кільце попереджає кольором. */
export const RING_HOT = 80;
const known = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
/** `{pct, used, size, hot}` (`used`, `size` — у тисячах) чи `null`: чого не знаємо, того не малюємо. */
export function ringModel(usage) {
  if (!usage || !known(usage.used) || !known(usage.size)) return null;
  const pct = Math.min(100, Math.round((usage.used / usage.size) * 100));
  return { pct, used: Math.round(usage.used / 1000), size: Math.round(usage.size / 1000), hot: pct >= RING_HOT };
}

/** `canShrink` — `{ok, why}` (`why` — ключ причини); `ownOff` — налаштування самого дизайнера вже вимикають автостиснення. */
export function ringHTML({ usage = null, config = null, ownOff = false, canShrink = { ok: false, why: "agmShrinkNothing" } } = {}) {
  const m = ringModel(usage);
  if (!m) return "";
  const name = tr("agmRing", m.pct);
  const auto = shownOf(config, "autoCompact");
  const on = auto.value !== "off";
  const items = [
    { type: "header", label: tr("agmRingHead", m.pct, m.used, m.size) },
    { type: "item", label: tr("agmCompactNow"), icon: "layers", disabled: !canShrink.ok, why: canShrink.ok ? "" : tr(canShrink.why), attrs: 'data-agm-act="shrink"' },
    { type: "check", label: auto.later ? `${tr("agmAutoCompact")} · ${tr("agmAfterTurn")}` : tr("agmAutoCompact"), checked: on,
      why: on && ownOff ? tr("agmAutoOwnOff") : "", attrs: `data-agm-act="config" data-config="autoCompact" data-value="${on ? "off" : "on"}"` },
  ];
  const svg = `<svg class="agc-ring__svg" viewBox="0 0 20 20" aria-hidden="true"><circle class="agc-ring__track" cx="10" cy="10" r="7"/>`
    + `<circle class="agc-ring__fill" cx="10" cy="10" r="7" pathLength="100" stroke-dasharray="${m.pct} 100" transform="rotate(-90 10 10)"/></svg>`;
  return `<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon agc-ring" data-agm-menu="ring" popovertarget="agc-menu-ring"${m.hot ? ' data-hot="1"' : ""} aria-label="${esc(name)}" data-tip="${esc(name)}">${svg}</button>`
    + menuHTML({ id: "agc-menu-ring", label: tr("agmRingMenu"), items, side: "above" });
}
