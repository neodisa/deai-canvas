/**
 * Картки запитів агента НАД острівцем (B2b, Task 3): дозвіл і питання, поки чат агента не на екрані. Це ТІ САМІ картки й дії, що в чаті
 * (`permissionCardHTML`, `askCardHTML`; дії `perm`, `ask-accept`, `ask-decline`), лише в іншому місці: «одне місце за раз» — коли чат на екрані
 * (панель відкрита на вкладці «Чат»), картки в чаті, над острівцем їх нема. Модуль чистий: без `window`, лише рішення «що показати» й «чи можна відповісти».
 *
 * Головний ризик — відповісти НАВСЛІПУ: на запит ІНШОЇ задачі, чату чи ходу, або на картку, що зʼявилась (чи з'їхала під курсор) за мить до кліку.
 * Тому: (1) кожна картка несе `data-scope` (`задача|чат`), а клік проходить `clickGuard`: ті самі задача й чат, запит ще відкритий, дія — з трьох карткових;
 * (2) картка, молодша за `GUARD_MS`, кліку не приймає (`shownAt` кожної); (3) КОЖНА зміна впорядкованого набору показаних карток запускає утримання для всіх
 * (картка, що з'їхала під нерухомий курсор, не клікається, поки не мине `GUARD_MS`); (4) нова картка НІКОЛИ не зсуває ту, що вже на екрані: новачок стає
 * ЗВЕРХУ стосу (списку над острівцем, найближча до острівця — найстаріша). Дошка малює картки в порядку запитів, першу зверху; при такому порядку нова
 * картка підпирала б старі знизу й зсувала їх — тут свідомо інакше.
 */
import { answersComplete } from "./agent-answers.js";
import { askCardHTML, permissionCardHTML } from "./agent-views.js";
import { esc } from "./esc.js";

/** Скільки карток видно разом: решта чекає своєї черги (пілюля й так каже «Чекає»), займає місце, коли воно звільниться. */
export const MAX_CARDS = 3;
/** Утримання: вік картки, до якого вона не приймає кліку, і час після зміни набору чи відповіді, коли не приймає жодна. */
export const GUARD_MS = 500;
/** Кнопка, що стала живою менш ніж `GUARD_MS` тому (`since` — мить із її `data-since`; нема позначки — ні). */
export const young = (since, at) => Number.isFinite(since) && since > 0 && at - since < GUARD_MS;
/** Дія кнопки → вид запиту, на який вона відповідає. Усе, чого тут нема, з острівця не діє. */
const KIND_OF = Object.freeze({ perm: "permission", "ask-accept": "ask", "ask-decline": "ask" });

/** Ключ області картки: задача + чат. Порожній, коли будь-якого з них нема. */
export const scopeOf = ({ task, chat } = {}) => (task && chat ? `${task}|${chat}` : "");
/** Ключ запиту: вид + id (id дозволу й питання можуть збігтися). */
export const idOf = (r) => `${r.kind}:${r.request}`;
/**
 * Відбиток ЗМІСТУ запиту (F-4): id запитів після `reset` чату чи перезапуску мосту починаються знову з `r1`, тож ключ `вид:id` може означати вже інший запит.
 * Усе, крім `answered` (відповідь у дорозі запит не міняє): вид, id, ціль, повідомлення, питання, варіанти. Сміття відбитка не кидає.
 */
export const printOf = (r) => JSON.stringify(Object.entries(r && typeof r === "object" ? r : {}).filter(([k]) => k !== "answered"));
/** Відбитки показаних запитів: ключ → відбиток. */
export const printsOf = (rows) => new Map((Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object").map((r) => [idOf(r), printOf(r)]));
/**
 * Збережену форму питань (знімок `snapshotAsks`, ключі `запит|ключ|…`) повертаємо лише для запитів, що лишились ТИМИ САМИМИ: відбиток при збереженні й тепер збігається (F-7).
 * Запит, якого вже нема чи під чиїм id тепер інший, стару відповідь не отримує.
 */
export function pickedStillValid({ picked, prints, now } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(picked && typeof picked === "object" ? picked : {})) {
    const id = `ask:${k.split("|")[0]}`;
    if (prints?.has?.(id) && now?.has?.(id) && prints.get(id) === now.get(id)) out[k] = v;
  }
  return out;
}
/** Ключі, що були в минулих відбитках, а зміст під ними інший (підміна під тим самим ключем). Новий ключ — не підміна, а нова картка. */
export const changedIds = (prints, rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object" && prints?.has?.(idOf(r)) && prints.get(idOf(r)) !== printOf(r)).map(idOf);

/**
 * Які запити показані й у якому порядку. `prev` — ключі, показані перед цим (у їхньому порядку); `open` — відкриті запити в порядку чату.
 * Ті, що вже були й ще відкриті, лишаються на своїх місцях (не більше `max`); вільні місця займають нові, і вони йдуть ПЕРЕД старими (зверху стосу);
 * серед нових останній запит — найвище. Повертає ключі.
 */
export function shownIds({ prev = [], open = [], max = MAX_CARDS } = {}) {
  const ids = open.map(idOf);
  const kept = (Array.isArray(prev) ? prev : []).filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i).slice(0, max);
  const fresh = ids.filter((id) => !kept.includes(id)).slice(0, Math.max(0, max - kept.length));
  return [...fresh.reverse(), ...kept];
}

/**
 * `rows` — відкриті запити чату (`openAsks`); `chatVisible` — чат агента на екрані (картки тоді в ньому); `allowed` — «Тут» цієї задачі й чат є;
 * `prev` — що було показано перед цим. Повертає `{ show, rows, ids, scope }`: `rows` — показані картки зверху вниз, `ids` — їхні ключі.
 */
export function islandCards({ rows = [], chatVisible = false, allowed = true, scope = "", prev = [] } = {}) {
  const open = Array.isArray(rows) ? rows.filter((r) => r && (r.kind === "permission" || r.kind === "ask") && r.answered === null && typeof r.request === "string") : [];
  if (chatVisible || !allowed || !scope || !open.length) return { show: false, rows: [], ids: [], scope };
  const ids = shownIds({ prev, open });
  const byId = new Map(open.map((r) => [idOf(r), r]));
  return { show: true, rows: ids.map((id) => byId.get(id)), ids, scope };
}

/** Утримання після зміни набору: будь-яка зміна впорядкованого списку показаних (поява, зникнення однієї, зсув) продовжує його до `at + GUARD_MS`. Порожній набір утримання не дає: клікати нема по чому. */
export const holdAfter = ({ prev = [], ids = [], at = 0, until = 0, changed = [] } = {}) => (ids.length && (prev.join("\n") !== ids.join("\n") || changed.length) ? Math.max(until, at + GUARD_MS) : until);

/** Коли кожна картка зʼявилась: відомі зберігають свій час, нові — `at`; зниклі забуваються. */
export function stampShown(prev, ids, at, changed = []) {
  const out = new Map();
  for (const id of ids) out.set(id, prev?.has?.(id) && !changed.includes(id) ? prev.get(id) : at);
  return out;
}

/** Розмітка вузла `#isl-cards`: група з назвою (`label` — словник) і картки зверху вниз; порожня модель — порожній рядок. */
export function cardsHTML(model, label, conversation = null) {
  if (!model.show) return "";
  const body = model.rows.map((r) => (r.kind === "permission" ? permissionCardHTML(r, conversation) : askCardHTML(r, conversation))).join("");
  return `<div class="isl-cards__list" role="group" aria-label="${esc(label)}" data-scope="${esc(model.scope)}">${body}</div>`;
}

/**
 * Чи можна виконати дію картки. `onCard` — `data-scope` списку, на якому клікнули; `now` — область зараз; `row` — запис запиту в чаті ЗАРАЗ (або `undefined`);
 * `at` — час кліку; `shownAt` — коли ця картка зʼявилась (немає — відмова); `until` — кінець утримання після зміни набору чи відповіді.
 * Повертає `{ ok, why }`; `why` — для тестів і журналу, людині не показується.
 */
export function clickGuard({ act, request, onCard, now, row, at = 0, shownAt, until = 0, shown, since = 0 } = {}) {
  if (!Object.hasOwn(KIND_OF, act)) return { ok: false, why: "act" };
  if (!onCard || !now || onCard !== now) return { ok: false, why: "scope" };
  if (!row || row.kind !== KIND_OF[act] || row.request !== request) return { ok: false, why: "row" };
  if (row.answered !== null) return { ok: false, why: "answered" };
  if (shown !== undefined && shown !== printOf(row)) return { ok: false, why: "content" };   // F-4: намальовано один запит, а під цим ключем уже інший
  if (!Number.isFinite(shownAt) || at - shownAt < GUARD_MS || young(since, at)) return { ok: false, why: "young" };
  if (at < until) return { ok: false, why: "held" };
  return { ok: true, why: "" };
}

/** «Відповісти» без вибору нічого не шле: чи кожне питання має відповідь (варіант або власний текст). Перевіряє острівець ДО утримання й запиту. Не питання — завжди можна. */
export const answerGate = ({ act, row, answers } = {}) => (act !== "ask-accept" || answersComplete(row?.questions, answers) ? { ok: true, why: "" } : { ok: false, why: "incomplete" });

/**
 * Фокус у картці перед перемальовкою: що саме було в фокусі — кнопка (дія + варіант), радіо чи прапорець (імʼя + значення), поле «Інше» (з виділенням).
 * Повертає ключ або `null` (фокус поза картками).
 */
export function cardFocusKey(el, root) {
  if (!el || !root || !root.contains?.(el) || !el.dataset) return null;
  const request = el.closest?.(".agc-card")?.dataset?.request ?? el.dataset.request;
  if (!request) return null;
  if (el.dataset.agmAct) return { request, act: el.dataset.agmAct, option: el.dataset.option ?? "" };
  const key = el.closest?.("fieldset")?.dataset?.key ?? "";
  if (el.classList?.contains("agc-custom")) return { request, key, custom: true, start: el.selectionStart ?? null, end: el.selectionEnd ?? null };
  if (el.type === "radio" || el.type === "checkbox") return { request, key, name: el.name, value: el.value };
  return null;
}
/** Той самий елемент у свіжо намальованих картках (за ключем `cardFocusKey`) або `null`. */
export function cardRefocus(root, k) {
  if (!root || !k) return null;
  const card = [...root.querySelectorAll(".agc-card")].find((c) => c.dataset?.request === k.request);
  if (!card) return null;
  for (const el of card.querySelectorAll("button,input")) {
    if (k.act !== undefined && el.dataset?.agmAct === k.act && (el.dataset.option ?? "") === k.option) return el;
    if (k.custom && el.classList?.contains("agc-custom") && (el.closest?.("fieldset")?.dataset?.key ?? "") === k.key) return el;
    if (k.value !== undefined && (el.type === "radio" || el.type === "checkbox") && el.name === k.name && el.value === k.value) return el;
  }
  return null;
}
