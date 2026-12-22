// Історія розмов задачі (C1): перелік замість чату (спека §8, рішення H1–H6). Чистий модуль: ні DOM, ні мережі; назви й прев'ю — чужі рядки, тож кожен екранується.
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { confirmHTML } from "./inline-confirm.js";
import { badgeHTML } from "./ds-tag.js";

/** Скільки рядків малюється разом; решта — за кнопкою «Показати ще · N» (розмов на задачу стеля не обмежує). */
export const HISTORY_PAGE = 100;
/** Порожню розмову (ні повідомлення, ні сесії, ні ходу) не показуємо. */
export const listed = (row) => !!(row && typeof row.id === "string" && (row.title || row.sessionId || row.busy));

const two = (n) => String(n).padStart(2, "0");
const dayStart = (ms) => new Date(ms).setHours(0, 0, 0, 0);
/** `today` · `yesterday` · `older` за місцевим календарем (не за «24 годинами»). */
export function dayGroup(ms, now) {
  const today = dayStart(now);
  if (ms >= today) return "today";
  return ms >= dayStart(today - 1) ? "yesterday" : "older";
}
const GROUPS = Object.freeze({ today: "agmHistToday", yesterday: "agmHistYesterday", older: "agmHistOlder" });
const stamp = (ms, group) => { const d = new Date(ms); return group === "older" ? `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` : `${two(d.getHours())}:${two(d.getMinutes())}`; };
/** Що з розмовою зараз: чекає відповіді дизайнера, працює, стоїть у черзі. */
const stateKey = (row) => (Array.isArray(row.pending) && row.pending.length ? "agmHistWaiting" : row.busy === "running" ? "agmHistWorking" : row.busy === "queued" ? "agmHistQueued" : "");
/** Назва розмови в кнопці й питанні: ріжемо кодовими точками, не одиницями UTF-16. */
const nameOf = (row) => { const c = [...(row.title || tr("agmHistUntitled"))]; return c.length > 40 ? `${c.slice(0, 40).join("")}…` : c.join(""); };
const tag = (text, kind) => `<span class="agc-hrow__tag" data-kind="${kind}">${esc(text)}</span>`;

function deleteHTML(row, confirm) {
  const id = esc(row.id), label = tr("agmHistDeleteOf", nameOf(row));
  const trash = (attrs) => buttonHTML({ label, icon: "trash", iconOnly: true, kind: "ghost", size: "xs", attrs });
  /* Питання стає замість самого рядка, а місце кошика лишається порожнім: другий клік подвійного кліку не влучає ні в яку дію. */
  if (confirm === row.id) return `<div class="agc-hrow__q">${confirmHTML({ title: tr("agmHistAsk", nameOf(row)), no: tr("agmHistCancel"), yes: tr("agmHistDelete"),
    noAttrs: `data-agm-act="hist-del-no" data-chat="${id}"`, yesAttrs: `data-agm-act="hist-del-yes" data-chat="${id}"` })}</div>`
    + `<span class="agc-hrow__keep" aria-hidden="true">${trash('disabled tabindex="-1"')}</span>`;
  /* Зайнята розмова: кнопка лишається в порядку Tab (`aria-disabled`, не `disabled`), щоб причину можна було прочитати. */
  return trash(`data-agm-act="hist-del" data-chat="${id}"${row.busy ? ` aria-disabled="true" data-tip="${esc(tr("agmHistBusy"))}"` : ""}`);
}

function rowHTML(row, { current, confirm, group, ms }) {
  const id = esc(row.id), state = stateKey(row), here = row.id === current;
  if (confirm === row.id) return `<li class="agc-hrow" data-confirm="1">${deleteHTML(row, confirm)}</li>`;
  return `<li class="agc-hrow">`
    + `<button type="button" class="agc-hrow__b" data-agm-act="chat-open" data-chat="${id}"${here ? ' aria-current="true"' : ""}>`
    + `<span class="agc-hrow__t">${esc(row.title || tr("agmHistUntitled"))}</span>`
    + `<span class="agc-hrow__m">${here ? badgeHTML({ text: tr("agmHistCurrent"), size: "sm" }) : ""}<span>${esc(stamp(ms, group))}</span></span>`
    + `<span class="agc-hrow__p">${state ? tag(tr(state), "state") : ""}${esc(row.preview || "")}</span></button>`   // стан — у другому рядку: поруч із назвою від неї лишалося кілька літер
    + deleteHTML(row, confirm) + "</li>";
}

/** `rows` — рядки `chats` (сервер віддає їх свіжими першими); `current` — розмова на екрані; `confirm` — id рядка з питанням; `shown` — стеля рядків. */
export function historyHTML({ rows = [], current = null, confirm = null, shown = HISTORY_PAGE, now = Date.now() } = {}) {
  const all = (Array.isArray(rows) ? rows : []).filter(listed);
  const head = `<div class="agc-hist__h">${buttonHTML({ label: tr("agmHistBack"), icon: "chevleft", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="history-back"' })}`
    + `<h2 class="agc-hist__name">${esc(tr("agmHistHead"))}</h2>${buttonHTML({ label: tr("agmHistNew"), icon: "plus", kind: "line", size: "sm", attrs: 'data-agm-act="chat-new"' })}</div>`;
  const groups = [];
  for (const row of all.slice(0, shown)) {
    const ms = (Number(row.updatedAt) || 0) * 1000, group = dayGroup(ms, now);
    if (!groups.length || groups[groups.length - 1].group !== group) groups.push({ group, items: [] });
    groups[groups.length - 1].items.push(rowHTML(row, { current, confirm, group, ms }));
  }
  const body = groups.map((g) => `<h3 class="agc-hist__day">${esc(tr(GROUPS[g.group]))}</h3><ul class="agc-hist__list">${g.items.join("")}</ul>`).join("");
  const rest = all.length - shown;
  const more = rest > 0 ? buttonHTML({ label: tr("agmHistMore", rest), kind: "ghost", size: "sm", attrs: 'data-agm-act="hist-more"' }) : "";
  return `<section class="agc-hist" aria-label="${esc(tr("agmHistHead"))}">${head}${body || `<p class="agc-hist__none">${esc(tr("agmHistEmpty"))}</p>`}${more}</section>`;
}
