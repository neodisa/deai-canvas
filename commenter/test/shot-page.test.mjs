import assert from "node:assert/strict";
import test from "node:test";

import { HELD_MS, holdEndless, freezeEndless, libSources, realBackground, shippedLib } from "../src/shot-page.js";
import { normalizeClone } from "../src/shot-colors.js";

const chain = (...styles) => styles.reduceRight((parent, cs) => ({ nodeType: 1, parentElement: parent, cs }), null);
const bg = (backgroundColor, colorScheme = "normal") => ({ backgroundColor, colorScheme });
const ground = (...styles) => realBackground(chain(...styles), (n) => n.cs, (v) => (v.startsWith("oklch") ? "rgb(1, 2, 3)" : null));
const CLEAR = "rgba(0, 0, 0, 0)";

test("тло знімка — найближчий предок, що фарбує, а не білий", () => {
  assert.equal(ground(bg(CLEAR), bg("rgb(20, 24, 30)"), bg("rgb(255, 0, 0)")), "rgb(20, 24, 30)");
});

test("напівпрозорі шари складаються з тим, що під ними", () => {
  assert.equal(ground(bg("rgba(255, 255, 255, 0.5)"), bg("rgb(0, 0, 0)")), "rgb(128, 128, 128)");
});

test("ніхто не фарбує: колір чистої сторінки, для темної схеми — темне полотно", () => {
  assert.equal(ground(bg(CLEAR), bg(CLEAR)), "rgb(255, 255, 255)");
  assert.equal(ground(bg(CLEAR), bg(CLEAR, "dark")), "rgb(18, 18, 18)");
  assert.equal(ground(bg(CLEAR), bg(CLEAR, "light dark")), "rgb(255, 255, 255)");
});

test("сучасна функція кольору переписується перед розбором", () => {
  assert.equal(ground(bg("oklch(0.2 0 0)")), "rgb(1, 2, 3)");
});

test("бібліотека знімка береться поруч із бандлом шару", () => {
  assert.equal(shippedLib("http://localhost:1/app/vendor/comment-layer.min.js?v=1"), "http://localhost:1/app/vendor/html2canvas.min.js");
  assert.equal(shippedLib("https://x.example/a/comment-layer/comment-layer.min.js"), "https://x.example/a/comment-layer/html2canvas.min.js");
  assert.equal(shippedLib(""), "");
});

test("анімації в клоні доведені до кінця", () => {
  let css = "";
  const doc = { createElement: () => ({ set textContent(v) { css = v; } }), head: { appendChild() {} }, documentElement: null, body: null, defaultView: {} };
  normalizeClone(doc, null, () => null);
  for (const rule of ["transition:none", "animation-delay:-999s", "animation-play-state:paused", "animation-iteration-count:1", "animation-fill-mode:both"]) assert.ok(css.includes(rule + "!important"), rule);
});

test("порядок: опція, файл поруч, CDN останнім; порожні й повтори — геть", () => {
  assert.deepEqual(libSources("a", "b", "c"), ["a", "b", "c"]);
  assert.deepEqual(libSources("", "b", "c"), ["b", "c"]);
  assert.deepEqual(libSources("", "", "c"), ["c"]);
  assert.deepEqual(libSources("b", "b", "c"), ["b", "c"]);
});

test("анімація без кінця: значення цієї миті переносяться в клон, скінченна — ні; мітки знімаються", () => {
  const node = () => ({ attrs: {}, css: {}, setAttribute(n, v) { this.attrs[n] = v; }, removeAttribute(n) { delete this.attrs[n]; }, style: null });
  const pulse = node(), once = node();
  const anim = (target, iterations) => ({ effect: { target, getComputedTiming: () => ({ iterations }), getKeyframes: () => [{ offset: 0, easing: "linear", opacity: "0", backgroundColor: "red" }] } });
  const doc = { getAnimations: () => [anim(pulse, Infinity), anim(once, 1)] };
  const frozen = freezeEndless(doc, () => ({ opacity: "0.7", backgroundColor: "rgb(1, 2, 3)" }));
  assert.deepEqual([pulse.attrs, once.attrs], [{ "data-shot-still": "0" }, {}]);
  const set = [];
  frozen.apply({ querySelector: (sel) => (sel === '[data-shot-still="0"]' ? { style: { setProperty: (...a) => set.push(a) } } : null) });
  assert.deepEqual(set, [["animation", "none", "important"], ["opacity", "0.7", "important"], ["background-color", "rgb(1, 2, 3)", "important"]]);
  frozen.undo();
  assert.deepEqual(pulse.attrs, {});
});

test("у прихованому кадрі кожна анімація без кінця стає на паузу в ту саму мить; скінченні не чіпаються", () => {
  const anim = (iterations) => ({ paused: 0, currentTime: 5, pause() { this.paused += 1; }, effect: { getComputedTiming: () => ({ iterations }) } });
  const endless = anim(Infinity), once = anim(1);
  holdEndless({ getAnimations: () => [endless, once] });
  assert.deepEqual([endless.paused, endless.currentTime, once.paused, once.currentTime], [1, HELD_MS, 0, 5]);
});
