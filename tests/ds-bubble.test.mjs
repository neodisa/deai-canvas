/* Бульбашка (спека пінів 3.1): форма піна коментатора, 20 px — номер картки й іконка рядка агента. Тон — лише з
   `BUBBLE_TONES`; номер — ціле ≥ 1; марка — довірена розмітка викликача, для читача екрана схована; без номера й без
   марки бульбашки нема. Клас — `ds-bubble`, не `pin`: пінів дизайн-система не малює (принцип 6). */
import assert from "node:assert/strict";
import test from "node:test";
import { bubbleHTML, BUBBLE_TONES } from "../app/ds-bubble.js";
import { textOf } from "./_ds-html.mjs";

test("тони — папір, чорнило, бурштин «чекає відповіді», готово; папір — без модифікатора", () => {
  assert.deepEqual(BUBBLE_TONES, ["paper", "ink", "ask", "done"]);
  assert.equal(bubbleHTML({ n: 3 }), '<span class="ds-bubble"><span class="ds-bubble__n">3</span></span>');
  for (const tone of ["ink", "ask", "done"]) {
    assert.equal(bubbleHTML({ n: 12, tone }), `<span class="ds-bubble ds-bubble--${tone}"><span class="ds-bubble__n">12</span></span>`);
  }
  assert.throws(() => bubbleHTML({ n: 1, tone: "violet" }), /tone/);
});

test("марка перед номером, схована від читача екрана; сама марка — без номера; attrs — на корені", () => {
  assert.equal(bubbleHTML({ n: 4, tone: "ask", markHTML: "<svg></svg>", attrs: 'data-ref="c4"' }),
    '<span class="ds-bubble ds-bubble--ask" data-ref="c4"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span>'
    + '<span class="ds-bubble__n">4</span></span>');
  assert.equal(bubbleHTML({ markHTML: "<svg></svg>", tone: "ink" }),
    '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span></span>');
});

test("номер — ціле ≥ 1; без номера й без марки — помилка; власного тексту нема", () => {
  for (const n of [0, -1, 1.5, "3"]) assert.throws(() => bubbleHTML({ n }), /number/, String(n));
  assert.throws(() => bubbleHTML({}), /number or a mark/);
  assert.equal(textOf(bubbleHTML({ n: 7, markHTML: "<svg><text>x</text></svg>" })), "7");
});
