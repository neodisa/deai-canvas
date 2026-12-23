// Проводка знімка піна на справжньому коді шару з підставними `window`, `document` і `html2canvas`: що саме доходить до бібліотеки,
// коли знімаються мітки з живої сторінки, звідки береться бібліотека й скільки на це є часу. Пікселі перевіряє лише браузер.
import assert from "node:assert/strict";
import test from "node:test";

const BESIDE = "http://host.test/app/vendor/html2canvas.min.js";
const CDN = "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";
const net = { asked: [], removed: [], answer: () => "error" };          // answer(url): "load" | "error" | "hang" | мілісекунди до помилки

const canvasEl = () => {
  const ctx = { fillStyle: "#000000", clearRect() {}, fillRect() {}, drawImage() {}, getImageData: () => ({ data: [1, 2, 3, 255] }) };
  return { width: 20, height: 10, getContext: () => ctx, toDataURL: () => "data:image/jpeg;base64,eA==" };
};
const script = () => { const s = { parentNode: null }; return s; };
const animations = [];
globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) };
globalThis.document = {
  currentScript: { src: "http://host.test/app/vendor/comment-layer.min.js?v=7" },
  createElement: (tag) => (tag === "canvas" ? canvasEl() : script()),
  head: {
    appendChild(s) {
      net.asked.push(s.src);
      s.parentNode = { removeChild: () => net.removed.push(s.src) };
      const how = net.answer(s.src);
      if (how === "load") queueMicrotask(() => { window.html2canvas = net.lib; s.onload(); });
      else if (how === "error") queueMicrotask(() => s.onerror());
      else if (typeof how === "number") setTimeout(() => s.onerror(), how);
    },
  },
  getAnimations: () => animations,
  timeline: {},
};
globalThis.getComputedStyle = (el) => el.cs;
globalThis.location = { pathname: "/", hash: "", href: "http://host.test/" };
await import("../src/comment-layer.js");
const layer = (opts = {}) => Object.assign(Object.create(window.CommentLayer), { opts });
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };

test("бібліотека: на всі джерела разом 8 с; завислий тег прибирається, далі вже не питаємо", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  net.asked = []; net.removed = []; net.answer = (url) => (url === "http://host.test/slow.js" ? 5000 : "hang");
  let got = "pending";
  layer({ shotLib: "http://host.test/slow.js" })._shotLib().then((v) => { got = v; });
  await settle();
  t.mock.timers.tick(5000); await settle();
  assert.deepEqual(net.asked, ["http://host.test/slow.js", BESIDE], "перше відповіло помилкою — пробуємо наступне");
  t.mock.timers.tick(2999); await settle();
  assert.equal(got, "pending");
  t.mock.timers.tick(1); await settle();
  assert.equal(got, null, "8 с минуло на все разом");
  assert.deepEqual([net.asked.length, net.removed], [2, ["http://host.test/slow.js", BESIDE]], "CDN уже не питали: часу нема");
});

test("бібліотека: опція, файл поруч із шаром, CDN останнім — і та, що завантажилась, повертається", async () => {
  net.asked = []; net.lib = () => {}; net.answer = (url) => (url === CDN ? "load" : "error");
  assert.equal(await layer({ shotLib: "http://host.test/mine.js" })._shotLib(), net.lib);
  assert.deepEqual(net.asked, ["http://host.test/mine.js", BESIDE, CDN]);
  delete window.html2canvas;
});

const el = (cs, extra = {}) => {
  const set = {}, attrs = {};
  return { nodeType: 1, namespaceURI: "http://www.w3.org/1999/xhtml", isConnected: true, cs, attrs, set, tagName: "DIV", parentElement: null,
    classList: { remove() {} }, style: { setProperty: (n, v) => { set[n] = v; } }, setAttribute: (n, v) => { attrs[n] = v; }, removeAttribute: (n) => { delete attrs[n]; },
    getElementsByTagName: () => [], getElementsByTagNameNS: () => [], getBoundingClientRect: () => ({ width: 100, height: 40 }),
    contains: () => false, closest: () => null, getAttribute: () => null, ...extra };
};
/** Ціль із безкінечним пульсом на темному предку; `h2c` повторює порядок 1.4.1: обхід документа синхронно, `onclone` пізніше. */
function scene({ walks = true, fails = false } = {}) {
  const html = el({ backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", colorScheme: "normal" });
  const dark = el({ backgroundColor: "rgb(20, 24, 30)", backgroundImage: "none" }, { parentElement: html });
  const target = el({ animationName: "pulse", animationIterationCount: "infinite", getPropertyValue: () => "oklch(0.7 0.1 200)" }, { parentElement: dark });
  target.ownerDocument = { getElementById: () => null };
  animations.length = 0;
  animations.push({ animationName: "pulse", playState: "running", timeline: document.timeline, effect: { target, getComputedTiming: () => ({ iterations: Infinity }), getKeyframes: () => [{ offset: 0, color: "red" }] } });
  const seen = {};
  window.html2canvas = (node, options) => {
    if (fails) throw new Error("boom");
    seen.options = options;
    if (walks) options.ignoreElements(el({}));
    seen.during = Object.keys(target.attrs);
    const clone = el({}, { querySelectorAll: () => [] });
    const read = (n) => ({ getPropertyValue: (p) => n.set[p] || "" });
    const doc = { createElement: () => ({}), head: { appendChild() {} }, documentElement: null, body: null, defaultView: { getComputedStyle: read },
      querySelector: () => clone, querySelectorAll: () => [] };
    return new Promise((resolve) => { seen.finish = () => { options.onclone(doc, clone); seen.clone = clone.set; resolve(canvasEl()); }; });
  };
  return { target, seen };
}

test("до html2canvas доходить справжнє тло; значення пульсу лягають у клон РАНІШЕ за переписування кольорів; мітки з живої сторінки знято одразу після клону", async () => {
  const { target, seen } = scene();
  const shot = layer()._captureShot(target);
  await settle();
  assert.equal(seen.options.backgroundColor, "rgb(20, 24, 30)");
  assert.deepEqual(seen.during, ["data-shot-still"], "під час обходу мітка стоїть");
  assert.deepEqual(Object.keys(target.attrs), [], "клон зроблено — мітки на живій сторінці вже нема, хоч знімок ще рендериться");
  seen.finish();
  assert.ok((await shot).shot);
  assert.equal(seen.clone["animation-name"], "none");
  assert.equal(seen.clone.color, "rgba(1, 2, 3, 1)", "oklch з анімації переписано: інакше бібліотека кидає");
});

test("бібліотека, що не обходить документ одразу: мітки чекають кінця рендеру; кинула — теж знімаються", async () => {
  const late = scene({ walks: false });
  const shot = layer()._captureShot(late.target);
  await settle();
  assert.deepEqual(Object.keys(late.target.attrs), ["data-shot-still"]);
  late.seen.finish(); await shot;
  assert.deepEqual(Object.keys(late.target.attrs), []);
  const bad = scene({ fails: true });
  assert.deepEqual(await layer()._captureShot(bad.target), { miss: "render" });
  assert.deepEqual(Object.keys(bad.target.attrs), []);
});

test("темний Mac і сторінка, що дозволяє темну схему: шар передає це у вибір тла", async () => {
  const { target, seen } = scene();
  target.parentElement.cs = { backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none" };
  target.parentElement.parentElement.cs.colorScheme = "light dark";
  const asked = [];
  window.matchMedia = (q) => { asked.push(q); return { matches: true }; };
  const shot = layer()._captureShot(target);
  await settle();
  assert.equal(seen.options.backgroundColor, "rgb(18, 18, 18)");
  assert.deepEqual(asked, ["(prefers-color-scheme: dark)"]);
  seen.finish(); await shot;
  window.matchMedia = () => ({ matches: false });
});

/** Елемент, на який «показує» картка піна: пише класи й виклики `animate` (`how`: "ok" | "none" — методу нема | "throws"). */
function flashed(how = "ok") {
  const classes = [], made = [];
  const target = el({}, { getClientRects: () => [1], scrollIntoView() {}, offsetWidth: 100, classList: { add: (c) => classes.push(c), remove() {} } });
  if (how !== "none") {
    target.animate = (frames, options) => {
      if (how === "throws") throw new TypeError("нема composite");
      const a = { frames, options, cancelled: false, cancel() { this.cancelled = true; } };
      made.push(a);
      return a;
    };
  }
  return { target, classes, made };
}
const showing = (...targets) => {
  const it = layer();
  it.comments = targets.map((t, i) => ({ id: `c${i}`, _el: t.target }));
  return it;
};

test("спалах піна не чіпає `animation` сторінки: жодного класу, дві `element.animate` з виглядом колишніх кадрів; тінь ДОДАЄТЬСЯ до сторінкової", () => {
  const one = flashed();
  assert.equal(showing(one)._focusElement("c0"), true);
  assert.deepEqual(one.classes, []);
  const [line, ring] = one.made;
  assert.equal(one.made.length, 2);
  assert.deepEqual(line.frames, [{ outline: "3px solid #FBBC55", outlineOffset: "2px" }, { outline: "3px solid transparent" }]);
  assert.deepEqual(line.options, { duration: 1500, easing: "ease", id: "cl-el-flash" });
  assert.deepEqual(ring.frames, [{ boxShadow: "0 0 0 4px rgba(251,188,85,.4)" }, { boxShadow: "none" }]);
  assert.deepEqual(ring.options, { duration: 1500, easing: "ease", id: "cl-el-flash", composite: "add" });
});

test("другий спалах гасить перший; без `animate` чи з його відмовою — просто без спалаху", () => {
  const a = flashed(), b = flashed();
  const it = showing(a, b);
  it._focusElement("c0");
  it._focusElement("c1");
  assert.deepEqual(a.made.map((x) => x.cancelled), [true, true]);
  assert.deepEqual(b.made.map((x) => x.cancelled), [false, false]);
  for (const how of ["none", "throws"]) {
    const t = flashed(how);
    assert.equal(showing(t)._focusElement("c0"), true, how);
    assert.deepEqual(t.classes, [], how);
  }
});

test("вузли тіньових дерев рахуються в межу знімка: вони тепер теж клонуються", async () => {
  const { target, seen } = scene();
  const inner = el({}, { shadowRoot: { querySelectorAll: () => Array.from({ length: 800 }, () => el({})) } });
  target.getElementsByTagName = () => [inner];
  target.shadowRoot = { querySelectorAll: () => Array.from({ length: 800 }, () => el({})) };
  assert.deepEqual(await layer()._captureShot(target), { miss: "too-big" });
  assert.equal(seen.options, undefined);
});

test("вкладені тіньові дерева теж рахуються", async () => {
  const { target, seen } = scene();
  const deep = el({}, { shadowRoot: { querySelectorAll: () => Array.from({ length: 800 }, () => el({})) } });
  target.shadowRoot = { querySelectorAll: () => [deep, ...Array.from({ length: 800 }, () => el({}))] };
  assert.deepEqual(await layer()._captureShot(target), { miss: "too-big" });
  assert.equal(seen.options, undefined);
});

test("`onclone` чекає ремонт клона, а полотна ремонту — у щільності знімка", async () => {
  const { target } = scene();
  const sheets = [];
  const made = () => { const c = { width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {} }), toDataURL: () => "data:image/png;base64,eA==" }; sheets.push(c); return c; };
  class Image { decode() { return Promise.resolve(); } }
  const sides = Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((s) => [[`padding${s}`, "0px"], [`border${s}Width`, "0px"]]));
  const radii = Object.fromEntries(["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map((c) => [`border${c}Radius`, "0px"]));
  const cs = { ...sides, ...radii, objectFit: "cover", objectPosition: "50% 50%", width: "100px", height: "40px", getPropertyValue: () => "" };
  const img = el(cs, { tagName: "IMG", complete: true, naturalWidth: 300, naturalHeight: 100, decode: () => Promise.resolve() });
  const doc = { createElement: (tag) => (tag === "canvas" ? made() : {}), head: { appendChild() {} }, documentElement: null, body: null,
    defaultView: { getComputedStyle: () => cs, Image, location: { origin: "http://host.test" } }, querySelector: () => null, querySelectorAll: () => [] };
  let returned;
  window.devicePixelRatio = 2;
  window.html2canvas = async (node, options) => { options.ignoreElements(el({})); returned = options.onclone(doc, img); await returned; return canvasEl(); };
  try { await layer()._captureShot(target); } finally { window.devicePixelRatio = 1; }
  assert.equal(typeof returned?.then, "function");
  assert.deepEqual([sheets[0].width, sheets[0].height, img.src.startsWith("data:")], [200, 80, true]);
});

/** Сторінка прихованого кадру: темна схема, пульс і вхід через `element.animate()` на блоці, свій шар поверх. */
function frameScene({ fails = false } = {}) {
  const html = el({ backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", colorScheme: "light dark" });
  const body = el({ backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none" }, { parentElement: html });
  const block = el({ animationName: "pulse", animationIterationCount: "infinite", getPropertyValue: () => "oklch(0.7 0.1 200)" }, { parentElement: body });
  const seen = { paused: 0, finished: 0 };
  const pulse = { animationName: "pulse", playState: "running", timeline: document.timeline, pause() { seen.paused += 1; },
    effect: { target: block, getComputedTiming: () => ({ iterations: Infinity }), getKeyframes: () => [{ offset: 0, color: "red" }] } };
  const entrance = { playState: "running", timeline: document.timeline, finish() { seen.finished += 1; },
    effect: { target: block, getComputedTiming: () => ({ iterations: 1 }), getKeyframes: () => [{ offset: 0, opacity: "0" }] } };
  animations.length = 0;
  animations.push(pulse, entrance);
  document.body = body; document.documentElement = html;
  window.matchMedia = () => ({ matches: true });
  window.html2canvas = (node, options) => {
    if (fails) throw new Error("boom");
    seen.node = node; seen.options = options; seen.held = [pulse.currentTime, seen.paused, seen.finished];
    seen.skips = ["data-comment-layer", "data-canvas-inspector", "class"].map((name) => options.ignoreElements({ hasAttribute: (a) => a === name }));
    const read = (n) => ({ getPropertyValue: (p) => n.set[p] || "" });
    const clone = el({}), cloneBody = el({});
    cloneBody.getElementsByTagName = () => { seen.repaired = (seen.repaired || 0) + 1; return []; };
    const doc = { createElement: () => ({}), head: { appendChild() {} }, documentElement: clone, body: cloneBody, defaultView: { getComputedStyle: read },
      querySelector: () => cloneBody, querySelectorAll: () => [] };
    return new Promise((resolve) => { seen.finish = () => { options.onclone(doc, clone); seen.clone = cloneBody.set; resolve(canvasEl()); }; });
  };
  return { html, block, seen };
}
const restore = () => { delete document.body; delete document.documentElement; window.matchMedia = () => ({ matches: false }); };

test("знімок ділянки: той самий порядок, що й у піна; темне полотно; анімації прихованого кадру стоять в одній миті", async () => {
  const { html, block, seen } = frameScene();
  const shot = layer()._captureRegion({ x: 10, y: 20, w: 300, h: 200 });
  await settle();
  assert.equal(seen.node, html);
  assert.deepEqual([seen.options.x, seen.options.y, seen.options.width, seen.options.height], [10, 20, 300, 200]);
  assert.equal(seen.options.backgroundColor, "rgb(18, 18, 18)");
  assert.deepEqual(seen.held, [1000, 1, 1], "пульс на паузі в спільній миті, вхід доведено до кінця ще до знімка");
  assert.deepEqual(seen.skips, [true, true, false]);
  assert.deepEqual(Object.keys(block.attrs), [], "мітки з живої сторінки знято одразу після клону");
  seen.finish();
  assert.deepEqual(await shot, { full: "data:image/jpeg;base64,eA==" });
  assert.equal(seen.repaired, 2, "вузли клона обходять двічі: нормалізація кольорів і ремонт — він і в знімку ділянки");
  assert.equal(seen.clone["animation-name"], "none");
  assert.equal(seen.clone.color, "rgba(1, 2, 3, 1)", "oklch з анімації переписано");
  restore();
});

test("знімок ділянки без бібліотеки чи з кинутою бібліотекою каже, чому картинки нема, і міток не лишає", async () => {
  const bad = frameScene({ fails: true });
  assert.deepEqual(await layer()._captureRegion({ x: 0, y: 0, w: 10, h: 10 }), { miss: "render" });
  assert.deepEqual(Object.keys(bad.block.attrs), []);
  const none = Object.assign(layer(), { _shotLib: async () => null });
  assert.deepEqual(await none._captureRegion({ x: 0, y: 0, w: 10, h: 10 }), { miss: "no-lib" });
  restore();
});

test("знімок ділянки каже ремонтові ділянку: картинку поза нею не чіпають", async () => {
  const { seen } = frameScene();
  const outside = Object.assign(el({}), { tagName: "IMG", getBoundingClientRect: () => ({ left: 900, top: 900, width: 10, height: 10 }) });
  const real = window.html2canvas;
  window.html2canvas = (node, options) => real(node, { ...options, onclone: (doc, clone) => {
    doc.body.getElementsByTagName = () => [outside];
    const read = doc.defaultView.getComputedStyle;
    doc.defaultView = { scrollX: 0, scrollY: 0, getComputedStyle: (n) => Object.assign(read(n), n === outside ? { objectFit: "cover" } : {}),
      Image: function () { seen.probed = true; this.decode = async () => {}; } };
    return options.onclone(doc, clone);
  } });
  const shot = layer()._captureRegion({ x: 10, y: 20, w: 300, h: 200 });
  await settle();
  seen.finish();
  await shot;
  assert.equal(seen.probed, undefined);
  restore();
});
