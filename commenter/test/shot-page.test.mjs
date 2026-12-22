import assert from "node:assert/strict";
import test from "node:test";

import { HELD_MS, holdEndless, freezeEndless, namesWithoutEndless, libSources, realBackground, shippedLib } from "../src/shot-page.js";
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

const grad = (backgroundImage, backgroundColor = CLEAR, extra = {}) => ({ backgroundColor, backgroundImage, colorScheme: "normal", ...extra });

test("градієнт предка чи body — середній колір його зупинок, а не білий", () => {
  assert.equal(ground(bg(CLEAR), grad("linear-gradient(90deg, rgb(0, 0, 0) 0%, rgb(100, 200, 50) 100%)")), "rgb(50, 100, 25)");
  assert.equal(ground(grad("radial-gradient(oklch(0.2 0 0), oklch(0.2 0 0))")), "rgb(1, 2, 3)", "сучасні кольори зупинок переписано");
  assert.equal(ground(grad("linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0))"), bg("rgb(255, 255, 255)")), "rgb(128, 128, 128)", "прозора зупинка не тягне колір до чорного");
});

test("градієнт лежить НАД кольором того ж елемента; під непрозорим нічого не видно; картинка й градієнт тексту не рахуються", () => {
  const solid = "linear-gradient(rgb(10, 20, 30), rgb(10, 20, 30))";
  assert.equal(ground(grad(solid, "rgb(200, 0, 0)"), bg("rgb(0, 200, 0)")), "rgb(10, 20, 30)");
  assert.equal(ground(grad('url("a.png")', "rgb(5, 6, 7)")), "rgb(5, 6, 7)");
  assert.equal(ground(grad(solid, CLEAR, { webkitBackgroundClip: "text" }), bg("rgb(5, 6, 7)")), "rgb(5, 6, 7)");
});

test("нічого не фарбує, сторінка дозволяє темну схему й Mac темний — темне полотно", () => {
  const on = (colorScheme, dark) => realBackground(chain(bg(CLEAR, colorScheme)), (n) => n.cs, () => null, dark);
  assert.equal(on("light dark", true), "rgb(18, 18, 18)");
  assert.equal(on("light dark", false), "rgb(255, 255, 255)");
  assert.equal(on("normal", true), "rgb(255, 255, 255)");
  assert.equal(on("only light", true), "rgb(255, 255, 255)");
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
  for (const rule of ["transition:none", "animation-delay:-999s", "animation-play-state:paused"]) assert.ok(css.includes(rule + "!important"), rule);
  /* Скінченна анімація доходить до СВОГО кінця: кількість повторів, напрям і fill лишаються її власні (згасання без fill і `alternate` з парним числом — як на екрані). */
  for (const own of ["animation-iteration-count", "animation-fill-mode", "animation-direction"]) assert.ok(!css.includes(own), own);
});

test("порядок: опція, файл поруч, CDN останнім; порожні й повтори — геть", () => {
  assert.deepEqual(libSources("a", "b", "c"), ["a", "b", "c"]);
  assert.deepEqual(libSources("", "b", "c"), ["b", "c"]);
  assert.deepEqual(libSources("", "", "c"), ["c"]);
  assert.deepEqual(libSources("b", "b", "c"), ["b", "c"]);
});

const node = () => { const set = {}; return { attrs: {}, set, setAttribute(n, v) { this.attrs[n] = v; }, removeAttribute(n) { delete this.attrs[n]; },
  style: { setProperty(n, v, p) { assert.equal(p, "important", n); set[n] = v; } } }; };
const anim = (target, iterations, keys, pseudoElement) => ({ effect: { target, pseudoElement, getComputedTiming: () => ({ iterations }),
  getKeyframes: () => [{ offset: 0, computedOffset: 0, easing: "linear", composite: "auto", ...Object.fromEntries(keys.map((k) => [k, "x"])) }] } });
const computed = (values, names = "none", counts = "1") => ({ animationName: names, animationIterationCount: counts, getPropertyValue: (p) => values[p] || "" });
const cloneOf = (els, pseudos = []) => ({ querySelector: (sel) => els.find((e) => sel === `[data-shot-still="${e.attrs["data-shot-still"]}"]`) || null,
  querySelectorAll: (sel) => (sel === "html2canvaspseudoelement" ? pseudos : []) });

test("анімація без кінця: значення цієї миті переносяться в клон, з переліку прибрано лише її; скінченна лишається, мітки знімаються", () => {
  const both = node(), once = node(), script = node();
  const doc = { getAnimations: () => [anim(once, 1, ["opacity"]), anim(both, Infinity, ["transform"]), anim(script, Infinity, ["opacity"]), anim(both, 1, ["opacity"])] };
  const styles = new Map([[both, computed({ transform: "matrix(1, 0, 0, 1, 0, 4)", opacity: "0.2" }, "fadeIn, float", "1, infinite")], [script, computed({ opacity: "0.7" })]]);
  const frozen = freezeEndless(doc, (el) => styles.get(el));
  assert.deepEqual([Object.keys(both.attrs), once.attrs], [["data-shot-still"], {}]);
  frozen.apply(cloneOf([both, script]));
  assert.deepEqual(both.set, { "animation-name": "fadeIn, none", transform: "matrix(1, 0, 0, 1, 0, 4)" }, "вхідну анімацію не вимкнено, її властивість не заморожено");
  assert.deepEqual(script.set, { opacity: "0.7" }, "анімація зі скрипта: у переліку стилів її нема, чіпати нічого");
  frozen.undo();
  assert.deepEqual([both.attrs, script.attrs], [{}, {}]);
});

test("лічильники повторів ідуть по колу за переліком назв", () => {
  const cs = (names, counts) => ({ animationName: names, animationIterationCount: counts });
  assert.equal(namesWithoutEndless(cs("a, b, c", "infinite, 2")), "none, b, none");
  assert.equal(namesWithoutEndless(cs("a", "1")), "");
  assert.equal(namesWithoutEndless(cs("none", "infinite")), "");
  assert.equal(namesWithoutEndless(cs("", "")), "");
});

test("псевдоелемент: копія в клоні вже несе значення цієї миті, тож її безкінечну анімацію лише знято з переліку", () => {
  const pseudo = () => { const n = node(); return n; };
  const ping = pseudo(), still = pseudo(), host = node();
  Object.assign(ping.style, { animationName: "ping", animationIterationCount: "infinite" });
  Object.assign(still.style, { animationName: "grow", animationIterationCount: "1" });
  const frozen = freezeEndless({ getAnimations: () => [anim(host, Infinity, ["opacity"], "::before")] }, () => computed({ opacity: "1" }));
  frozen.apply(cloneOf([host], [ping, still]));
  assert.deepEqual([host.attrs, host.set, ping.set, still.set], [{}, {}, { "animation-name": "none" }, {}], "сам елемент псевдоанімація не чіпає");
});

test("власні змінні, `webkit*` і `cssFloat` пишуться в клон своїми CSS-іменами; службові ключі кадрів — ні", () => {
  const el = node();
  const values = { "--Tint": "oklch(0.5 0 0)", "-webkit-text-fill-color": "rgb(1, 2, 3)", float: "left", offset: "path", "background-color": "red" };
  const frozen = freezeEndless({ getAnimations: () => [anim(el, Infinity, ["--Tint", "webkitTextFillColor", "cssFloat", "cssOffset", "backgroundColor"])] }, () => computed(values));
  frozen.apply(cloneOf([el]));
  assert.deepEqual(el.set, values);
});

test("у прихованому кадрі кожна анімація без кінця стає на паузу в ту саму мить; скінченні не чіпаються", () => {
  const anim = (iterations) => ({ paused: 0, currentTime: 5, pause() { this.paused += 1; }, effect: { getComputedTiming: () => ({ iterations }) } });
  const endless = anim(Infinity), once = anim(1);
  holdEndless({ getAnimations: () => [endless, once] });
  assert.deepEqual([endless.paused, endless.currentTime, once.paused, once.currentTime], [1, HELD_MS, 0, 5]);
});
