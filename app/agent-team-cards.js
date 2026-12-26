// Коментарі команди картками агента (крок 7b): ключ, рядок переліку, відкрита картка й запит «написати команді». Слова колег беруться лише з
// коментарів, які вікно вже має, і всюди екрануються; у чернетки, сховище чи журнал вони не пишуться. Чистий: ні DOM, ні мережі.
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === "string" ? x : "");
const oneLine = (x) => str(x).replace(/\s+/g, " ").trim();
const short = (s, n) => { const x = Array.from(oneLine(s)); return x.length > n ? x.slice(0, n - 1).join("") + "…" : x.join(""); };
const clock = (at) => (at > 0 ? new Date(at * 1000).toTimeString().slice(0, 5) : "");

/** Ключ картки командного коментаря — `team:<id>`; місцевої — `local:<id>`. */
export const isTeamKey = (k) => typeof k === "string" && k.startsWith("team:");
export const idOfKey = (k) => String(k).slice(String(k).indexOf(":") + 1);

/** Звідки вікно бере коментарі, щоб назвати, кому агент пише (запит дозволу несе лише id). Ставить сторінка. */
let read = null;
export const setTeamComments = (fn) => { read = fn; };
/** «Коментаря нема» — лише після завершеного читання: поки коментарі ще не прочитані (`read: false`), кажемо, що шукаємо. */
const missingText = () => tr(read?.()?.read === false ? "agmTeamLooking" : "agkTeamMissing");
/** Ціль може бути молодшою за коментарі вікна (знімок вкладки живе 2 хв): раз на запит просимо свіже читання. `fresh` → проміс або `null`
 *  (нема в кого питати), `after` — перемалювати. */
let fresh = null, after = null;
const looked = new Map();   // запит → чи читання ще йде
export const setTeamRefresh = (read, done) => { fresh = read; after = done; };
function look(request) {
  const reading = fresh?.();
  if (!reading) return;
  looked.set(request, true);
  const over = () => { looked.set(request, false); after?.(); };
  reading.then(over, over);
}
/** Коротший за це початок id — лише повний id (`bin/inbox.py` `MIN_PREFIX`). */
const MIN_PREFIX = 6;
/** Кому піде відповідь чи закриття за `id` із запиту — те саме правило, що в сервера (`bin/inbox.py` `find_target`; парність тримає тест):
 *  без крайніх пробілів і регістру, за початком, лише відкриті, спершу місцеві (`local`), далі командні; двозначний початок — нікому.
 *  `closed` — для вже відповідженого запиту: якщо відкритого нема, показати закритий. → `{kind: "local"|"team"|null, comment}`. */
export function targetOf(id, { local = [], team = [] } = {}, { closed = false } = {}) {
  const prefix = str(id).trim().toLowerCase();
  const hits = (list, open) => arr(list).filter((c) => {
    const x = str(c?.id).toLowerCase();
    return x && (prefix.length < MIN_PREFIX ? x === prefix : x.startsWith(prefix)) && (!open || c.status !== "resolved");
  });
  for (const open of closed ? [true, false] : [true]) {
    for (const [kind, list] of [["local", local], ["team", team]]) {
      const found = hits(list, open);
      if (found.length) return found.length === 1 ? { kind, comment: found[0] } : { kind: null, comment: null };
    }
  }
  return { kind: null, comment: null };
}

/** Чи показувати картку команди під пошуком (`query`, малими) і під зрізом флоу (`scope`) — тим самим правилом, що місцевий пін: за сторінкою
 *  коментаря. Сторінки не знаємо (чи коментаря у вікні нема) — зріз не ховає. `inScope` і `matches` (пошук) — правила панелі. */
export function teamShown(item, { query = "", scope = null, inScope, matches }) {
  if (query && !(item && matches(item, query))) return false;
  return !scope || !item?.page || inScope(item, scope);
}

/** Картка, коментаря якої у вікні нема. */
export const missingItem = (id, n) => ({ key: `team:${id}`, source: "team", type: "team", id, n, state: "new", title: missingText(), where: "", thread: [], canClose: false, page: "", haystack: "" });

/** Стан рядка з картки сервера `c`; `way: "outside"` — «↑» нема (сервер і так відмовить `team-outside`). */
export function teamRow(item, c, { way = "inside" } = {}) {
  const base = { team: true, key: c.card, send: false, cancel: false, askChat: null, ask: null, who: "", since: 0, inChat: false, chat: c.chat || null, reason: "", resetsAt: null, wait: "",
    step: null, unread: false, unsent: str(c.unsent), next: str(c.next), words: str(c.words) };
  const mine = c.via !== "chat";
  if (c.state === "queued") return { ...base, state: "queued", cancel: mine, wait: c.wait || "" };
  if (c.state === "working") return { ...base, state: "working", cancel: mine, step: c.step || null };
  if (c.state === "waiting") return { ...base, state: "ask", cancel: mine, ask: c.request || null, askChat: c.request?.chat || null };
  if (c.state === "done" || item.state === "done") return { ...base, state: "done" };
  if (c.state === "made") return { ...base, state: "made" };
  const send = way !== "outside";
  if (c.state === "returned") return { ...base, state: "returned", send, reason: c.reason || "", resetsAt: c.resetsAt ?? null };
  return { ...base, state: "open", send, reason: c.reason || "", resetsAt: c.resetsAt ?? null };
}

/** «Агент зробив»: далі дизайнер відповідає й закриває сам, наявними шляхами коментарів. `opened` — кнопки у відкритій картці (дії хоста режиму). */
export function teamMadeHTML(id, { opened = false } = {}) {
  const b = (label, kind, attrs) => buttonHTML({ label, kind, size: "xs", attrs });
  return `<div class="agc-team__acts">`
    + b(tr("agkTeamReply"), "line", opened ? `data-agm-act="card-team-reply" data-id="${esc(id)}"` : `data-card-reply="${esc(id)}"`)
    + b(tr("cmtResolve"), "ghost", opened ? `data-agm-act="card-resolve" data-id="${esc(id)}"` : `data-close="${esc(id)}"`) + "</div>";
}

const said = (who, text) => `<div class="agc-team__msg">${who ? `<b>${esc(who)}</b>` : ""}<div class="agc-team__text">${esc(str(text))}</div></div>`;
/** Відкрита картка: коментар і його нитка; коментаря нема у вікні — один рядок. */
export function teamCommentHTML(c) {
  if (!c) return `<div class="agc-team">${esc(missingText())}</div>`;
  return `<div class="agc-team">${said(oneLine(c.author), c.text)}${arr(c.replies).filter((r) => r && typeof r === "object").map((r) => said(r.agent === true ? tr("agTitle") : oneLine(r.author), r.text)).join("")}</div>`;
}

/** Запити, чиє «Дозволити» стояло вимкненим, і мить, коли воно ввімкнулось: кнопка, що щойно стала живою під курсором, молода для того самого
 *  охоронця, що й нова картка (`island-cards.js` `young`). Мить пишеться в саму кнопку (`data-since`), тож її читають усі місця з запитом. */
const shut = new Set(), opened = new Map();
function since(key, blind) {
  if (blind) { shut.add(key); opened.delete(key); } else if (shut.delete(key)) opened.set(key, Date.now());
  return opened.get(key) ?? 0;
}

/** Запит написати команді чи закрити її коментарі (за інструментом): назва дії з числом, КОЖЕН коментар, якого це стосується (один рядок на
 *  коментар, хоч би скількома id його назвали: сервер закриває його раз), і слова — цілими й точно, як підуть. `blind` — хоч одного коментаря у
 *  вікні нема: куди це піде, не видно, тож дозволяти нічого (`answered` — лише історія). `why` — id рядка, що це каже (на нього дивиться вимкнена
 *  кнопка); `since` — коли дозвіл щойно став можливим. */
export function teamRequestHTML(team, { tool = "", answered = false, request = "", why = "" } = {}) {
  const lists = read?.() || {};
  const ids = arr(team.ids);
  const one = new Map();
  for (const id of ids) {
    const target = targetOf(id, lists, { closed: answered });
    const same = target.comment ? `${target.kind}:${target.comment.id}` : `?${str(id).trim().toLowerCase()}`;
    if (!one.has(same)) one.set(same, { id, ...target });
  }
  const targets = [...one.values()];
  const blind = targets.some((x) => !x.comment);
  const key = request && `${request}\n${ids.map((id) => str(id).trim().toLowerCase()).join(",")}`;   // id запитів після перезапуску канваса починаються знову
  if (blind && !answered && key && !looked.has(key)) look(key);
  const looking = !answered && looked.get(key) === true;
  const close = /(^|__|\.)comment_resolve$/.test(str(tool));
  const head = !close ? tr("agmWhatTeam") : targets.length > 1 ? tr("agmWhatTeamCloseN", targets.length) : tr("agmWhatTeamClose");
  const whom = targets.map(({ id, kind, comment: c }) => {
    if (!c) return `<li title="${esc(str(id))}">${esc(tr(looking ? "agmTeamLooking" : "agmTeamNotFound"))}</li>`;
    const who = kind === "local" ? tr("agkTargetLocal") : oneLine(c.author);
    return `<li>${who ? `<b>${esc(who)}</b> ` : ""}${esc(short(c.text, 60))}</li>`;
  }).join("");
  const html = `<div class="agc-card__head">${esc(head)}</div><ul class="agc-team__whom">${whom}</ul>`
    + `<div class="agc-team__label">${esc(tr("agmTeamWords"))}</div><div class="agc-team__text">${esc(str(team.text))}</div>`
    + (blind && !answered ? `<div class="agc-card__warn"${why ? ` id="${esc(why)}"` : ""}>${esc(tr("agmTeamBlind"))}</div>` : "");
  return { html, blind, since: key && !answered ? since(key, blind) : 0 };
}

/** Рядок у групі «Від команди», коли коментарі не прочитались; `at` — коли читали востаннє (секунди). */
export function teamGroupNoteHTML(down) {
  const at = clock(Number(down?.at) || 0);
  if (down?.reading) return `<div class="ag-teamdown" data-key="teamdown"><span>${esc(tr("agkTeamReading"))}</span></div>`;
  return `<div class="ag-teamdown" data-key="teamdown"><span${at ? ` data-tip="${esc(tr("agkTeamAt", at))}"` : ""}>${esc(tr("agkTeamDown"))}</span>`
    + `<button class="ag-lnk" type="button" data-card-team-retry="1">${esc(tr("agkTeamRetry"))}</button></div>`;
}
