/**
 * Стартовий адресат прицілу (Deai 0.42, доводка; спека 2026-12-07, розд. 2) — чисті правила без DOM.
 * Id аудиторій коментатора: `local` — агент, `project` — команда. Публічне превʼю сюди не доходить: його хост не «живий»,
 * а єдина аудиторія — команда.
 */

/**
 * `explicit` — адресат, якого задала дія («+» → `project`, пігулка «Агент» → `local`); без нього — за станом панелі «Коментарі»:
 * відкрита → команда, інакше агент. Простір без командного каналу — завжди агент.
 */
export function startAudience({ explicit, noTeam = false, panelOpen = false } = {}) {
  if (noTeam) return "local";
  if (explicit === "local" || explicit === "project") return explicit;
  return panelOpen ? "project" : "local";
}

/** «+» у шапці панелі «Коментарі» натиснутий, поки приціл ввімкнений саме для команди. */
export const addPressed = ({ aim, aud } = {}) => aim === true && aud === "project";
