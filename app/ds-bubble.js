/**
 * Бульбашка дизайн-системи Visual v2 (спека пінів, 3.1): та сама форма, що пін коментатора, — гострий нижній лівий кут,
 * 20 px. Це номер у картці коментаря й іконка рядка агента, а не пін на сторінці: пінів дизайн-система не малює
 * (принцип 6), тому й клас — `ds-bubble`. Тон каже, скільки уваги просить коментар: `paper` — прочитано, `ink` — нове
 * або агент у роботі, `ask` — агент чекає твоєї відповіді, `done` — готово або вирішено. Тон завжди дублюється текстом
 * поруч (М11): бейджем «нове», міткою «вирішено», бейджем «потрібна відповідь».
 *
 * Рух: чорнило лежить окремим шаром і, коли `ds-bubble--ink` знято, гасне повільно (`opacity`, крок 4 `ease-out`) —
 * разом із шаром «нове» картки (`markCommentSeen`).
 */

export const BUBBLE_TONES = Object.freeze(["paper", "ink", "ask", "done"]);

/** `n` — номер (ціле ≥ 1); `markHTML` — марка агента (довірена розмітка викликача: `agentMark`, `agentMarkSlot`). */
export function bubbleHTML({ n = null, tone = "paper", markHTML = "", attrs = "" } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !markHTML) throw new Error("bubble needs a number or a mark");
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}"${attrs ? ` ${attrs}` : ""}>`
    + (markHTML ? `<span class="ds-bubble__mark" aria-hidden="true">${markHTML}</span>` : "")
    + (n == null ? "" : `<span class="ds-bubble__n">${n}</span>`)
    + "</span>";
}
