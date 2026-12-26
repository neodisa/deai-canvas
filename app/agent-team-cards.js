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
/** Коментар за id чи його початком: точний, інакше єдиний; двозначний початок не вгадуємо. */
export function commentOf(list, id) {
  if (!str(id)) return null;
  const all = arr(list).filter((c) => c && str(c.id));
  const exact = all.find((c) => c.id === id);
  if (exact) return exact;
  const near = all.filter((c) => c.id.startsWith(id));
  return near.length === 1 ? near[0] : null;
}

/** Картка, коментаря якої у вікні нема. */
export const missingItem = (id, n) => ({ key: `team:${id}`, source: "team", type: "team", id, n, state: "new", title: tr("agkTeamMissing"), where: "", thread: [], canClose: false, page: "", haystack: "" });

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
  if (c.state === "returned") return { ...base, state: "returned", send, reason: c.reason || "" };
  return { ...base, state: "open", send, reason: c.reason || "", resetsAt: c.resetsAt ?? null };
}

/** «Агент зробив»: далі дизайнер відповідає й закриває сам, наявними шляхами коментарів. `opened` — кнопки у відкритій картці (дії хоста режиму). */
export function teamMadeHTML(id, { opened = false } = {}) {
  const b = (label, kind, attrs) => buttonHTML({ label, kind, size: "xs", attrs });
  return `<div class="agc-team__acts">`
    + b(tr("agkTeamReply"), "line", opened ? `data-agm-act="card-reply" data-id="${esc(id)}"` : `data-card-reply="${esc(id)}"`)
    + b(tr("cmtResolve"), "ghost", opened ? `data-agm-act="card-resolve" data-id="${esc(id)}"` : `data-close="${esc(id)}"`) + "</div>";
}

const said = (who, text) => `<div class="agc-team__msg">${who ? `<b>${esc(who)}</b>` : ""}<div class="agc-team__text">${esc(str(text))}</div></div>`;
/** Відкрита картка: коментар і його нитка; коментаря нема у вікні — один рядок. */
export function teamCommentHTML(c) {
  if (!c) return `<div class="agc-team">${esc(tr("agkTeamMissing"))}</div>`;
  return `<div class="agc-team">${said(oneLine(c.author), c.text)}${arr(c.replies).filter((r) => r && typeof r === "object").map((r) => said(r.agent === true ? tr("agTitle") : oneLine(r.author), r.text)).join("")}</div>`;
}

/** Запит написати команді: кому (за id з коментарів вікна) і слова — цілими й точно, як підуть. */
export function teamRequestHTML(team) {
  const list = read?.() || [];
  const whom = arr(team.ids).map((id) => {
    const c = commentOf(list, id);
    return `<li>${c ? `${oneLine(c.author) ? `<b>${esc(oneLine(c.author))}</b> ` : ""}${esc(short(c.text, 60))}` : esc(tr("agmTeamNotFound", str(id)))}</li>`;
  }).join("");
  return `<ul class="agc-team__whom">${whom}</ul><div class="agc-team__text">${esc(str(team.text))}</div>`;
}

/** Рядок у групі «Від команди», коли коментарі не прочитались; `at` — коли читали востаннє (секунди). */
export function teamGroupNoteHTML(down) {
  const at = clock(Number(down?.at) || 0);
  return `<div class="ag-teamdown" data-key="teamdown"><span${at ? ` data-tip="${esc(tr("agkTeamAt", at))}"` : ""}>${esc(tr("agkTeamDown"))}</span>`
    + `<button class="ag-lnk" type="button" data-card-team-retry="1">${esc(tr("agkTeamRetry"))}</button></div>`;
}
