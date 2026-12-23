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

const WHITE = "rgb(255, 255, 255)", DARK = "rgb(20, 24, 30)", BLUE = "rgb(0, 80, 200)";
/** Картка з оздобою: білий колір елемента, а поверх — градієнт-смужка. */
const card = (backgroundImage, backgroundSize) => ground(grad(backgroundImage, WHITE, { backgroundSize }), bg("rgb(200, 0, 0)"));

test("оздоба з градієнта тлом не є: смужка-акцент, підкреслення посилання, сітка з ліній, шапка на 200px — лишається колір елемента", () => {
  assert.equal(card(`linear-gradient(90deg, ${BLUE} 4px, ${CLEAR} 4px)`, "auto"), WHITE, "акцент 4px");
  assert.equal(card(`linear-gradient(${BLUE}, ${BLUE})`, "100% 2px"), WHITE, "підкреслення 2px");
  assert.equal(card(`linear-gradient(rgb(220, 220, 220) 1px, ${CLEAR} 1px), linear-gradient(90deg, rgb(220, 220, 220) 1px, ${CLEAR} 1px)`, "24px 24px"), WHITE, "сітка 1px");
  assert.equal(card(`linear-gradient(${DARK} 200px, ${WHITE} 200px)`, "auto"), WHITE, "темна шапка, далі біле");
  assert.equal(card(`linear-gradient(90deg, ${BLUE} 2%, ${CLEAR} 2%)`, "auto"), WHITE, "твердий край у відсотках");
  assert.equal(card(`linear-gradient(90deg, ${BLUE} 30%, ${CLEAR} 0%)`, "auto"), WHITE, "позиція назад — теж твердий край");
  assert.equal(card(`repeating-linear-gradient(45deg, ${BLUE} 0%, ${CLEAR} 5%)`, "auto"), WHITE, "повторюваний — візерунок");
  assert.equal(card(`linear-gradient(${BLUE}, ${BLUE})`, "auto, 4px 100%"), "rgb(0, 80, 200)", "контроль: перший шар покриває блок");
});

test("оздоба без твердого краю теж не тло: розмита смужка в пікселях і пляма заданого радіуса", () => {
  assert.equal(card(`linear-gradient(90deg, ${BLUE} 0px, ${CLEAR} 8px)`, "auto"), WHITE);
  assert.equal(card(`radial-gradient(60px at 50% 0%, ${BLUE}, ${CLEAR})`, "auto"), WHITE);
});

test("кожен шар бере СВІЙ розмір із переліку: смужка над повним градієнтом не викидає й нижній", () => {
  assert.equal(card(`linear-gradient(${BLUE}, ${BLUE}), linear-gradient(${DARK}, ${DARK})`, "100% 2px, auto"), DARK);
});

test("градієнт на всю площу лишається тлом: темний на body й напівпрозорий поверх кольору", () => {
  assert.equal(ground(bg(CLEAR), grad(`linear-gradient(180deg, ${DARK} 0px, ${DARK} 100%)`)), DARK, "`0px` — не довжина");
  assert.equal(ground(grad("linear-gradient(rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0.5) 100%)", WHITE, { backgroundSize: "cover" })), "rgb(128, 128, 128)");
  assert.equal(ground(grad(`radial-gradient(circle, ${DARK}, ${DARK})`, WHITE, { backgroundSize: "100% 100%" })), DARK);
  assert.equal(ground(grad(`linear-gradient(${DARK}, ${DARK})`, WHITE, { backgroundSize: "auto auto" })), DARK);
});

test("кожен шар тла — свій колір зі своєю прозорістю, і лягають вони один на одного в порядку CSS: сяйво поверх темного градієнта лишає його темним", () => {
  const dark = "linear-gradient(rgb(11, 11, 26), rgb(17, 17, 51))";                             // сам — (14, 14, 39), непрозорий
  const violet = "radial-gradient(circle at 50% 0%, rgba(120, 0, 255, 0.3), rgba(0, 0, 0, 0))";   // (120, 0, 255), прозорість 0.15
  const cyan = "radial-gradient(rgba(0, 200, 255, 0.2), rgba(0, 0, 0, 0))";                       // (0, 200, 255), прозорість 0.1
  assert.equal(ground(grad(`${violet}, ${dark}`)), "rgb(30, 12, 71)");
  assert.equal(ground(grad(`${violet}, ${cyan}, ${dark}`)), "rgb(29, 28, 90)");
  assert.equal(ground(grad(violet, "rgb(11, 11, 26)")), "rgb(27, 9, 60)", "те саме над кольором елемента");
});

test("шар покриває блок, коли кожна частина його розміру — `auto`, `cover` чи не менше 100%: анімований `400% 400%` лендинга — тло", () => {
  const wash = `linear-gradient(-45deg, ${DARK}, ${DARK})`;
  for (const size of ["400% 400%", "100%", "100% auto", "auto 200%", "150.5% 100%"]) assert.equal(card(wash, size), DARK, size);
  for (const size of ["50% 100%", "100% 50%", "400px 400px", "99% auto", "contain"]) assert.equal(card(wash, size), WHITE, size);
});

test("середнє зупинок зважене за прозорістю: бліда зупинка майже не тягне колір", () => {
  assert.equal(ground(grad("linear-gradient(rgba(255, 0, 0, 0.25), rgb(0, 0, 255))")), "rgb(128, 96, 223)");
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
const TIMELINE = {};                                                     // `document.timeline`
/** Анімація: `name` — CSS-анімація, `transition` — CSS-перехід, без обох — `element.animate()`. */
const anim = (target, { iterations = 1, keys = ["opacity"], pseudoElement, name, transition, playState = "running", timeline = TIMELINE } = {}) => ({
  ...(name ? { animationName: name } : {}), ...(transition ? { transitionProperty: transition } : {}), playState, timeline,
  effect: { target, pseudoElement, getComputedTiming: () => ({ iterations }),
    getKeyframes: () => [{ offset: 0, computedOffset: 0, easing: "linear", composite: "auto", ...Object.fromEntries(keys.map((k) => [k, "x"])) }] } });
const page = (...animations) => ({ timeline: TIMELINE, getAnimations: () => animations });
const computed = (values, names = "none") => ({ animationName: names, getPropertyValue: (p) => values[p] || "" });
const cloneOf = (els, pseudos = []) => ({ querySelector: (sel) => els.find((e) => sel === `[data-shot-still="${e.attrs["data-shot-still"]}"]`) || null,
  querySelectorAll: (sel) => (sel === "html2canvaspseudoelement" ? pseudos : []) });
/** Що лягло в клон для одного елемента з такими анімаціями. */
const frozenAs = (values, names, ...animations) => {
  const el = node();
  const frozen = freezeEndless(page(...animations.map((o) => anim(el, o))), () => computed(values, names));
  frozen.apply(cloneOf([el]));
  return el.set;
};

test("анімація без кінця: значення цієї миті переносяться в клон, з переліку прибрано лише її; скінченна лишається, мітки знімаються", () => {
  const both = node(), once = node();
  const styles = new Map([[both, computed({ transform: "matrix(1, 0, 0, 1, 0, 4)", opacity: "0.2" }, "fadeIn, float")]]);
  const frozen = freezeEndless(page(anim(once, { name: "fadeIn" }), anim(both, { name: "float", iterations: Infinity, keys: ["transform"] }),
    anim(both, { name: "fadeIn" })), (el) => styles.get(el));
  assert.deepEqual([Object.keys(both.attrs), once.attrs], [["data-shot-still"], {}]);
  frozen.apply(cloneOf([both]));
  assert.deepEqual(both.set, { "animation-name": "fadeIn, none", transform: "matrix(1, 0, 0, 1, 0, 4)" }, "вхідну анімацію не вимкнено, її властивість не заморожено");
  frozen.undo();
  assert.deepEqual(both.attrs, {});
});

test("у минуле йде лише скінченна CSS-анімація чи перехід на шкалі документа, яких сторінка не спинила", () => {
  const v = { opacity: "1" };
  assert.deepEqual(frozenAs(v, "in", { name: "in" }), {}, "звичайна вхідна");
  assert.deepEqual(frozenAs(v, "in", { name: "in", playState: "finished" }), {}, "доведена, з `fill: forwards` чи `reverse`");
  assert.deepEqual(frozenAs(v, "none", { transition: "opacity" }), {}, "перехід");
});

test("решта заморожується на значенні цієї миті: `element.animate()`, спинена сторінкою, шкали прокрутки", () => {
  assert.deepEqual(frozenAs({ opacity: "1" }, "none", { playState: "finished" }), { opacity: "1" }, "вхід бібліотекою з `fill: forwards` на базовому `opacity: 0`");
  assert.deepEqual(frozenAs({ opacity: "0.4" }, "none", {}), { opacity: "0.4" }, "у польоті");
  assert.deepEqual(frozenAs({ opacity: "0.4" }, "in", { name: "in" }, {}), { opacity: "0.4" }, "скрипт поруч із CSS: перелік не чіпається");
  assert.deepEqual(frozenAs({ opacity: "0" }, "reveal", { name: "reveal", playState: "paused" }), { "animation-name": "none", opacity: "0" }, "ще не відкрите лишається невідкритим");
  assert.deepEqual(frozenAs({ opacity: "0.6" }, "in, scrolled", { name: "in" }, { name: "scrolled", timeline: {} }), { "animation-name": "in, none", opacity: "0.6" }, "`view()`/`scroll()`");
  assert.deepEqual(frozenAs({ opacity: "0.5" }, "none", { transition: "opacity", playState: "paused" }), { opacity: "0.5" });
});

test("службові ключі кадрів у клон не пишуться, хоч би обчислений стиль мав таку властивість", () => {
  assert.deepEqual(frozenAs({ opacity: "1", offset: "path('M0 0')", easing: "x", composite: "y", "computed-offset": "z" }, "none", {}), { opacity: "1" });
});

test("псевдоелемент: копія в клоні вже несе значення цієї миті; з переліку знімається безкінечна, спинена й прокрутна, скінченна лишається", () => {
  const pseudo = (animationName, more) => { const n = node(); Object.assign(n.style, { animationName, animationIterationCount: "1", animationPlayState: "running", animationTimeline: "auto", ...more }); return n; };
  const ping = pseudo("ping", { animationIterationCount: "infinite" }), grow = pseudo("grow"), held = pseudo("held", { animationPlayState: "paused" });
  const seen = pseudo("a, b, c", { animationIterationCount: "infinite, 2", animationTimeline: "auto, auto, view()" }), host = node();
  const frozen = freezeEndless(page(anim(host, { iterations: Infinity, pseudoElement: "::before", name: "ping" })), () => computed({ opacity: "1" }, "ping"));
  frozen.apply(cloneOf([host], [ping, grow, held, seen]));
  assert.deepEqual([host.attrs, host.set], [{}, {}], "сам елемент псевдоанімація не чіпає");
  assert.deepEqual([ping.set, grow.set, held.set, seen.set], [{ "animation-name": "none" }, {}, { "animation-name": "none" }, { "animation-name": "none, b, none" }],
    "лічильники йдуть по колу за переліком назв");
});

test("псевдоелемент: кожна причина сама — лічильник по колу за коротшим переліком і прокрутна шкала без інших", () => {
  const pseudo = (more) => { const n = node(); Object.assign(n.style, { animationName: "a, b, c", animationIterationCount: "1", animationPlayState: "running", animationTimeline: "auto", ...more }); return n; };
  const cycled = pseudo({ animationIterationCount: "infinite, 2" }), scrolled = pseudo({ animationName: "in", animationTimeline: "view()" });
  freezeEndless(page(), () => computed({})).apply(cloneOf([], [cycled, scrolled]));
  assert.deepEqual([cycled.set, scrolled.set], [{ "animation-name": "none, b, none" }, { "animation-name": "none" }]);
});

test("власні змінні, `webkit*` і `cssFloat` пишуться в клон своїми CSS-іменами; службові ключі кадрів — ні", () => {
  const el = node();
  const values = { "--Tint": "oklch(0.5 0 0)", "-webkit-text-fill-color": "rgb(1, 2, 3)", float: "left", offset: "path", "background-color": "red" };
  const frozen = freezeEndless(page(anim(el, { iterations: Infinity, keys: ["--Tint", "webkitTextFillColor", "cssFloat", "cssOffset", "backgroundColor"] })), () => computed(values));
  frozen.apply(cloneOf([el]));
  assert.deepEqual(el.set, values);
});

test("у прихованому кадрі обидва завантаження показують ту саму мить: без кінця — пауза, скінченна element.animate() — кінець; решту не чіпаємо", () => {
  const timeline = {};
  const anim = (iterations, more = {}) => ({ paused: 0, finished: 0, currentTime: 5, timeline, playState: "running",
    pause() { this.paused += 1; }, finish() { this.finished += 1; }, effect: { getComputedTiming: () => ({ iterations }) }, ...more });
  const endless = anim(Infinity), script = anim(1), css = anim(1, { animationName: "in" }), move = anim(1, { transitionProperty: "opacity" });
  const stopped = anim(1, { playState: "paused" }), scrolled = anim(1, { timeline: {} });
  const stuck = anim(1, { finish() { throw new Error("rate 0"); } }), after = anim(1);
  holdEndless({ timeline, getAnimations: () => [endless, script, css, move, stopped, scrolled, stuck, after] });
  assert.deepEqual([endless.paused, endless.currentTime, endless.finished], [1, HELD_MS, 0]);
  assert.deepEqual([script, css, move, stopped, scrolled, after].map((a) => a.finished), [1, 0, 0, 0, 0, 1]);
  assert.deepEqual([script.paused, script.currentTime], [0, 5]);
});

test("спалах піна, що ще триває, знімок гасить ДО читання стилів: ні його контур, ні тінь не лягають у картинку", () => {
  let flashing = true;
  const el = node();
  const flash = { id: "cl-el-flash", playState: "running", timeline: {}, cancel: () => { flashing = false; },
    effect: { target: el, getComputedTiming: () => ({ iterations: 1 }), getKeyframes: () => [{ offset: 0, outline: "3px solid", boxShadow: "0 0 0 4px" }] } };
  const glow = anim(el, { name: "glow", iterations: Infinity, keys: ["boxShadow"] });
  const doc = { timeline: TIMELINE, getAnimations: () => (flashing ? [flash, glow] : [glow]) };     // скасована зникає з переліку, як у браузері
  const frozen = freezeEndless(doc, () => ({ animationName: "glow",
    getPropertyValue: (p) => (p === "outline" ? (flashing ? "3px solid gold" : "0px none") : (flashing ? "page, flash" : "page")) }));
  frozen.apply(cloneOf([el]));
  assert.equal(flashing, false);
  assert.deepEqual(el.set, { "animation-name": "none", "box-shadow": "page" }, "лише значення анімації сторінки, без спалаху");
  frozen.undo();
});
