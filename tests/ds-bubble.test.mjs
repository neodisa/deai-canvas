/* Бульбашка (спека пінів 3.1): форма піна коментатора, 20 px — номер картки й іконка рядка агента. Тон — лише з
   `BUBBLE_TONES`; номер — ціле ≥ 1; агентська — силует логотипа (спека пінів 2.1), для читача екрана схований; без номера —
   лише агентська (логотип із вікном). Клас — `ds-bubble`, не `pin`: пінів дизайн-система не малює (принцип 6). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bubbleHTML, BUBBLE_H, BUBBLE_TONES } from "../app/ds-bubble.js";
import { LOGO_BODY_Y, LOGO_WINDOW, logoPinPath } from "../app/logo.js";
import { textOf } from "./_ds-html.mjs";

test("тони — папір, чорнило, бурштин «чекає відповіді», готово; папір — без модифікатора", () => {
  assert.deepEqual(BUBBLE_TONES, ["paper", "ink", "ask", "done"]);
  assert.equal(bubbleHTML({ n: 3 }), '<span class="ds-bubble"><span class="ds-bubble__n">3</span></span>');
  for (const tone of ["ink", "ask", "done"]) {
    assert.equal(bubbleHTML({ n: 12, tone }), `<span class="ds-bubble ds-bubble--${tone}"><span class="ds-bubble__n">12</span></span>`);
  }
  assert.throws(() => bubbleHTML({ n: 1, tone: "violet" }), /tone/);
});

test("агентська — силует логотипа (спека пінів 2.1): номер у тілі, дві цифри — ширше праворуч, attrs — на корені", () => {
  assert.equal(bubbleHTML({ n: 4, tone: "ask", agent: true, attrs: 'data-ref="c4"' }),
    '<span class="ds-bubble ds-bubble--ask ds-bubble--agent" data-ref="c4"><svg class="ds-bubble__shape" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">'
    + `<path d="${logoPinPath(20, 20)}"/></svg><span class="ds-bubble__n">4</span></span>`);
  assert.match(bubbleHTML({ n: 12, tone: "ink", agent: true }), /^<span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape" width="25" height="20" viewBox="0 0 25 20"/);
  assert.match(bubbleHTML({ n: 123, agent: true }), /^<span class="ds-bubble ds-bubble--agent"><svg class="ds-bubble__shape" width="30" height="20"/);
  assert.ok(bubbleHTML({ n: 12, tone: "ink", agent: true }).includes(`<path d="${logoPinPath(25, 20)}"/>`));
});

test("агентська без номера — логотип: силует і вікно рамки папером; номера нема", () => {
  assert.equal(bubbleHTML({ tone: "ink", agent: true }),
    '<span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">'
    + `<path d="${logoPinPath(20, 20)}"/><path class="ds-bubble__win" d="${logoPinPath(20, 20, LOGO_WINDOW)}"/></svg></span>`);
});

test("висота силуету — та сама, що --_s бульбашки в ds.css; тіло з номером — частка контуру логотипа", () => {
  const css = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  assert.equal(`${BUBBLE_H}px`, /\.ds-bubble\{--_s:(\d+px);/.exec(css)?.[1]);
  assert.equal(Number(/--_body:calc\(var\(--_s\) \* (\.\d+)\)/.exec(css)?.[1]), Math.round(LOGO_BODY_Y / 283 * 1e4) / 1e4);
});

test("номер — ціле ≥ 1; без номера — лише агентська; власного тексту нема", () => {
  for (const n of [0, -1, 1.5, "3"]) assert.throws(() => bubbleHTML({ n }), /number/, String(n));
  assert.throws(() => bubbleHTML({}), /number or the agent shape/);
  assert.equal(textOf(bubbleHTML({ n: 7, agent: true })), "7");
  assert.equal(textOf(bubbleHTML({ agent: true, tone: "ask" })), "");
});
