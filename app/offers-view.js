/**
 * Розмітка діалогів після оновлення (Deai 0.42, доводка; спека 2026-12-07, розд. 5–6): «Що нового» і «Підключити агента до простору».
 * Чисті рядки; дані (тексти записів, назва простору) — лише через `esc`. Поводження (черга, `localStorage`, запис) — `app.js`.
 * Обидві картки — для `askForm` (`cv-form`), як «Знайомство з канвасом»: `data-a="cancel"` закриває оболонка.
 */
import { esc } from "./esc.js";
import { agentRowHTML } from "./first-run.js";

/**
 * «Що нового»: `entries` — локалізовані записи (`localizeEntry`), новіші вище; `groupLabel(kind)` — словник заголовків груп.
 * Кілька записів (пропущені версії) — кожен під маленьким заголовком версії; один — без нього.
 */
export function whatsNewCardHTML({ title, entries, okLabel, groupLabel }) {
  const many = entries.length > 1;
  const block = (e) => (many ? `<h3 class="wn-ver">${esc(e.version)}</h3>` : "")
    + `<p class="wn-lead">${esc(e.lead)}</p>`
    + e.groups.map((g) => `<section><h3 class="wn-sec-h">${esc(groupLabel(g.kind))}</h3><ul class="wn-list">`
      + g.items.map((i) => `<li><b>${esc(i.t)}</b> ${esc(i.d)}</li>`).join("") + `</ul></section>`).join("");
  return `<form class="cv-form wn" role="dialog" aria-modal="true" aria-labelledby="wn-h" novalidate>`
    + `<h2 class="cv-form-h" id="wn-h">${esc(title)}</h2>`
    + `<div class="wn-body">${entries.map(block).join("")}</div>`
    + `<div class="cv-ask-row"><button type="submit" data-a="ok" data-autofocus>${esc(okLabel)}</button></div></form>`;
}

/**
 * «Підключити агента до простору»: `rows` — `agentRows(agents)` (рахує викликач), без «Запуск агента», «Які файли пише Deai» й
 * «Інший агент». Внизу «Не зараз» (`data-a="cancel"`), а щойно хоч один підключений (`any`) — головна «Готово» (`data-a="ok"`).
 */
export function agentsOfferHTML({ title, rows, busy = false, any = false, laterLabel, doneLabel }) {
  return `<form class="cv-form ao" role="dialog" aria-modal="true" aria-labelledby="ao-h" novalidate>`
    + `<h2 class="cv-form-h" id="ao-h">${esc(title)}</h2>`
    + `<div class="set-rows fr-run">${rows.map((r) => agentRowHTML(r, busy)).join("")}</div>`
    + `<div class="cv-ask-row">`
    + (any ? `<button type="submit" data-a="ok" data-autofocus>${esc(doneLabel)}</button>`
      : `<button type="button" data-a="cancel" data-autofocus>${esc(laterLabel)}</button>`)
    + `</div></form>`;
}
