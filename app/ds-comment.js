/**
 * Картка коментаря дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): номер 20 (той самий, що на піні —
 * піни малює comment-layer), автор, час, текст 13; стани — нова, звичайна, вирішена. Нова й вирішена читаються не лише
 * кольором (М11): бейдж «нове» і мітка «вирішено» з іконкою.
 *
 * Рух: шар акценту нової картки гасне до звичайного тла, коли позначку знято на місці (`markCommentSeen`) — `opacity`
 * шару, крок 4 `ease-out`, єдине повільне згасання; вирішити й відкрити знову — FLIP за ключем `data-flip`
 * (`flipKeyed(root, "data-flip", mutate, env, { step: 3, ease: "out", fadeMoved: true })` у викликача); нова відповідь
 * підіймається (`appendReply`).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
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
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `isNew` + `newLabel`, `resolved` + `resolvedLabel`
 * — стани з підписами; `repliesHTML` — відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
  repliesHTML = "", actionsHTML = "", attrs = "" } = {}) {
  if (!id) throw new Error("comment needs an id");
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`comment number: ${n}`);
  if (isNew && !newLabel) throw new Error(`comment ${id} isNew needs a newLabel`);
  if (resolved && !resolvedLabel) throw new Error(`comment ${id} resolved needs a resolvedLabel`);
  const head = `<header class="ds-cmt__head"><span class="ds-cmt__n">${n}</span><span class="ds-cmt__who">${esc(author)}</span>`
    + (isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm", attrs: "data-ds-new" }) : "")
    + (resolved ? `<span class="ds-cmt__done">${ico("check", 14)}${esc(resolvedLabel)}</span>` : "")
    + `<span class="ds-cmt__when">${esc(time)}</span></header>`;
  return `<article class="ds-cmt${resolved ? " ds-cmt--resolved" : ""}" data-flip="cmt:${esc(id)}" data-cmt="${esc(id)}"${isNew ? " data-new" : ""}${extra(attrs)}>`
    + `${head}<p class="ds-cmt__text">${esc(text)}</p>`
    + (repliesHTML ? `<ol class="ds-cmt__replies">${repliesHTML}</ol>` : "")
    + (actionsHTML ? `<div class="ds-cmt__acts">${actionsHTML}</div>` : "")
    + "</article>";
}

/** Зняти позначку «нове» на місці: бейдж зникає одразу, шар акценту гасне (крок 4, `ease-out` — переходом у ds.css). */
export function markCommentSeen(card) {
  if (!card.hasAttribute("data-new")) return;
  card.querySelector(":scope > .ds-cmt__head > [data-ds-new]")?.remove();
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
