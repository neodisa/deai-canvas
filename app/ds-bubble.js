/**
 * Бульбашка дизайн-системи Visual v2 (спека пінів, 3.1): та сама форма, що пін коментатора, — гострий нижній лівий кут,
 * 20 px. Це номер у картці коментаря й іконка рядка агента, а не пін на сторінці: пінів дизайн-система не малює
 * (принцип 6), тому й клас — `ds-bubble`. Тон каже, скільки уваги просить коментар: `paper` — прочитано, `ink` — нове
 * або агент у роботі, `ask` — агент чекає твоєї відповіді, `done` — готово або вирішено. Тон завжди дублюється текстом
 * поруч (М11): бейджем «нове», міткою «вирішено», бейджем «потрібна відповідь».
 *
 * Агентська бульбашка (`agent`) — силует логотипа Deai, як пін агента на сторінці (спека пінів 2.1): номер у тілі, а без
 * номера — сам логотип із вікном рамки. Марки в бульбашці нема.
 *
 * Рух: чорнило лежить окремим шаром і, коли `ds-bubble--ink` знято, гасне повільно (`opacity`, крок 4 `ease-out`) —
 * разом із шаром «нове» картки (`markCommentSeen`). Агентська лишається чорнилом, тож шару їй не треба.
 */
import { LOGO_WINDOW, logoPinPath, logoPinWidth } from "./logo.js";
import { ico } from "./icons.js";

export const BUBBLE_TONES = Object.freeze(["paper", "ink", "ask", "done"]);

/** Висота бульбашки в пікселях — `--_s` у ds.css: силует агента малюється в пікселях, тож число одне на двох. */
export const BUBBLE_H = 20;

/** `n` — номер (ціле ≥ 1); `agent` — силует логотипа замість кола. Без номера — лише агентська (логотип із вікном). `live` — зелена крапка «у роботі»
 *  (рядок агента в панелі); `check` — замість номера галочка «зроблено» (лише не агентська). І крапка, і галочка — друга мова поруч зі словом рядка, не єдиний носій (М11). */
export function bubbleHTML({ n = null, tone = "paper", agent = false, attrs = "", live = false, check = false } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !agent) throw new Error("bubble needs a number or the agent shape");
  if (check && agent) throw new Error("bubble check is for the round bubble, not the agent shape");
  const label = n == null || check ? "" : String(n);
  const w = logoPinWidth(label, BUBBLE_H);
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}${agent ? " ds-bubble--agent" : ""}${live ? " ds-bubble--live" : ""}"${attrs ? ` ${attrs}` : ""}>`
    + (agent ? `<svg class="ds-bubble__shape" width="${w}" height="${BUBBLE_H}" viewBox="0 0 ${w} ${BUBBLE_H}" aria-hidden="true">`
      + `<path d="${logoPinPath(w, BUBBLE_H)}"/>${label ? "" : `<path class="ds-bubble__win" d="${logoPinPath(w, BUBBLE_H, LOGO_WINDOW)}"/>`}</svg>` : "")
    + (label ? `<span class="ds-bubble__n">${label}</span>` : "")
    + (check ? `<span class="ds-bubble__check">${ico("check", 12)}</span>` : "")
    + "</span>";
}
