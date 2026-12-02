/**
 * Картка коментаря дизайн-системи Visual v2 (спека компонентів, 3.2; спека пінів, 3.2; рух — 5.4): номер — бульбашка
 * піна (`ds-bubble.js`; піни малює comment-layer), автор, час, текст 13; стани — нова, звичайна, вирішена, агентська
 * (марка в бульбашці) і «агент чекає відповіді». Стани читаються не лише кольором (М11): бейдж «нове», мітка «вирішено» з
 * іконкою, бейдж «потрібна відповідь».
 *
 * Рух: шар акценту нової картки й чорнило її номера гаснуть до звичайних, коли позначку знято на місці
 * (`markCommentSeen`) — `opacity` шарів, крок 4 `ease-out`, єдине повільне згасання; вирішити й відкрити знову — FLIP за ключем `data-flip`
 * (`flipKeyed(root, "data-flip", mutate, env, { step: 3, ease: "out", fadeMoved: true })` у викликача); нова відповідь
 * підіймається (`appendReply`).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { bubbleHTML } from "./ds-bubble.js";
import { rise } from "./motion.js";

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** Одна відповідь: `isNew` разом із `newLabel` — бейдж «нова» (М11). */
export function replyHTML({ id, author = "", time = "", text = "", isNew = false, newLabel = "", attrs = "" } = {}) {
  if (!id) throw new Error("reply needs an id");
  if (isNew && !newLabel) throw new Error(`reply ${id} isNew needs a newLabel`);
  return `<li class="ds-cmt__reply" data-reply="${esc(id)}"${extra(attrs)}><div class="ds-cmt__rhead">`
    + `<span class="ds-cmt__who">${esc(author)}</span>${isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm" }) : ""}`
    + `<span class="ds-cmt__when">${esc(time)}</span></div><p class="ds-cmt__text">${esc(text)}</p></li>`;
}

/**
 * Тон номера — як у піна на сторінці: вирішена — `done`; агент чекає — `ask` (гучніший за «нове»); нова або агентська
 * (з маркою) — `ink`; інакше — `paper`.
 */
const toneOf = ({ resolved, ask, isNew, markHTML }) => (resolved ? "done" : ask ? "ask" : isNew || markHTML ? "ink" : "paper");

/**
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `markHTML` — марка агента в бульбашці (довірена
 * розмітка); `isNew` + `newLabel`, `resolved` + `resolvedLabel`, `ask` + `askLabel` — стани з підписами; `repliesHTML` —
 * відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", markHTML = "", isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
  ask = false, askLabel = "", repliesHTML = "", actionsHTML = "", attrs = "" } = {}) {
  if (!id) throw new Error("comment needs an id");
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`comment number: ${n}`);
  if (isNew && !newLabel) throw new Error(`comment ${id} isNew needs a newLabel`);
  if (resolved && !resolvedLabel) throw new Error(`comment ${id} resolved needs a resolvedLabel`);
  if (ask && !askLabel) throw new Error(`comment ${id} ask needs an askLabel`);
  const head = `<header class="ds-cmt__head">${bubbleHTML({ n, tone: toneOf({ resolved, ask, isNew, markHTML }), markHTML })}`
    + `<span class="ds-cmt__who">${esc(author)}</span>`
    + (isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm", attrs: "data-ds-new" }) : "")
    + (ask && !resolved ? badgeHTML({ text: askLabel, tone: "warn", size: "sm", attrs: "data-ds-ask" }) : "")
    + (resolved ? `<span class="ds-cmt__done">${ico("check", 14)}${esc(resolvedLabel)}</span>` : "")
    + `<span class="ds-cmt__when">${esc(time)}</span></header>`;
  return `<article class="ds-cmt${resolved ? " ds-cmt--resolved" : ""}" data-flip="cmt:${esc(id)}" data-cmt="${esc(id)}"${isNew ? " data-new" : ""}${extra(attrs)}>`
    + `${head}<p class="ds-cmt__text">${esc(text)}</p>`
    + (repliesHTML ? `<ol class="ds-cmt__replies">${repliesHTML}</ol>` : "")
    + (actionsHTML ? `<div class="ds-cmt__acts">${actionsHTML}</div>` : "")
    + "</article>";
}

/**
 * Зняти позначку «нове» на місці: бейдж зникає одразу, шар акценту й чорнило номера гаснуть (крок 4, `ease-out` —
 * переходами в ds.css). Номер агентської картки (з маркою) лишається чорнилом — як її пін.
 */
export function markCommentSeen(card) {
  if (!card.hasAttribute("data-new")) return;
  const head = card.querySelector(":scope > .ds-cmt__head");
  head.querySelector(":scope > [data-ds-new]")?.remove();
  const bubble = head.querySelector(":scope > .ds-bubble");
  if (bubble && !bubble.querySelector(".ds-bubble__mark")) bubble.classList.remove("ds-bubble--ink");
  card.removeAttribute("data-new");
}

/** Додати відповідь у картку (список створюється, якщо його ще нема) і підняти її (`rise`, крок 2). Повертає Animation або null. */
export function appendReply(card, html, env) {
  let list = card.querySelector(":scope > .ds-cmt__replies");
  if (!list) {
    card.querySelector(":scope > .ds-cmt__text").insertAdjacentHTML("afterend", '<ol class="ds-cmt__replies"></ol>');
    list = card.querySelector(":scope > .ds-cmt__replies");
  }
  list.insertAdjacentHTML("beforeend", html);
  return rise(list.lastElementChild, env);
}
