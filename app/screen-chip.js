/* Чип екрана в полі чату (крок 6): вид і сторінка, які дизайнер має відкритими. Той самий запис їде з повідомленням (`screen` у `send`),
 * тож чип показує рівно те, що знатиме агент. Прибрати його не можна: ✕ нема. */
import { t as tr } from "./i18n.js";
import { itemChipHTML } from "./ds-tag.js";

const BY_VIEW = Object.freeze({ flow: ["viewFlow", "flow"], overview: ["modeOverview", "overview"] });

/** `screen` — `{ view: "layout", it, id, page }` (назва сторінки) або `{ view: "flow" | "overview" }`; інакше — порожньо. */
export function screenChipHTML(screen) {
  const view = screen && Object.hasOwn(BY_VIEW, screen.view) ? BY_VIEW[screen.view] : null;
  const label = view ? tr(view[0]) : (screen?.view === "layout" && screen.page) || "";
  return label ? itemChipHTML({ label, icon: view ? view[1] : "page" }) : "";
}
