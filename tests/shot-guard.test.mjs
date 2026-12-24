/* Охоронець прихованого кадру (C2): копія cookie, однакові зерно й годинник, нотатки для знімка, жодного запису в історії. Сховища, канали й
 * воркери відділяє сам браузер (кадр — інший сайт): це доводить живий тест. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SRC = readFileSync(new URL("../app/shot-guard.js", import.meta.url), "utf8");

/* Банка cookie браузера: акцесор на прототипі документа, як у справжньому. */
function documents(cookies = "") {
  class Document { get cookie() { return this.jar ?? ""; } set cookie(v) { (this.writes ||= []).push(v); } addEventListener(t, f) { (this.listeners ||= {})[t] = f; } }
  return { Document, document: Object.assign(new Document(), { jar: cookies, writes: [] }) };
}
function run({ frame, cookies, name, more = {} } = {}) {
  const { Document, document } = documents("live=1");
  const observed = [], played = [], off = [];
  class Media { play() { played.push(this.muted); return "ok"; } }
  class Audio { resume() { return "real"; } }
  const w = { Date: class extends Date {}, Math: Object.create(Math), URL,
    name: name ?? JSON.stringify({ ...frame, cookie: cookies || "" }),
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(t, o) { observed.push([this.fn, t, o]); } takeRecords() { return this.fn.pending || []; } disconnect() { off.push(1); } },
    Document, document: Object.assign(document, { baseURI: "http://127.0.0.1:8766/it-assets/v1/" }), location: { pathname: "/t/a/commented", origin: "http://c" },
    HTMLMediaElement: Media, AudioContext: Audio, speechSynthesis: { speak: () => { throw new Error("голос"); } }, ...more };
  new Function("window", SRC)(w);
  return { w, observed, played, off, Media, Audio, Document };
}

test("звук вимкнений, зміни DOM позначаються", () => {
  const { w, observed, played, Media, Audio } = run();
  const m = new Media();
  assert.deepEqual([m.play(), played], ["ok", [true]]);
  const target = {};
  w.document.listeners.play({ target });
  assert.equal(target.muted, true);
  assert.notEqual(new Audio().resume(), "real");
  w.speechSynthesis.speak();
  w.__dcChanged = 0;
  observed[0][0]();
  assert.ok(w.__dcChanged > 0);
  assert.ok(Math.abs(w.__dcNow() - Date.now()) < 1000, "справжній годинник для водія");
  assert.deepEqual([observed[0][1] === w.document, observed[0][2].subtree, observed[0][2].attributes], [true, true, true]);
});

test("той самий зерно — ті самі числа; годинник стартує з часу пари й далі йде; instanceof і нащадки справні", async () => {
  const at = Date.UTC(2020, 0, 2, 3, 4, 5);
  const one = run({ frame: { seed: 7, at } }).w, two = run({ frame: { seed: 7, at } }).w, other = run({ frame: { seed: 8, at } }).w;
  const take = (w) => [w.Math.random(), w.Math.random(), w.Math.random()];
  const a = take(one);
  assert.deepEqual(a, take(two));
  assert.notDeepEqual(a, take(other));
  assert.ok(a.every((v) => v >= 0 && v < 1) && new Set(a).size === 3);
  const D = one.Date, first = D.now();
  assert.ok(first >= at && first < at + 1000);
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(D.now() > first, "годинник не стоїть");
  assert.equal(new D().getUTCFullYear(), 2020);
  assert.equal(new D(0).getTime(), 0);
  assert.equal(new D(2030, 0, 1).getFullYear(), 2030);
  assert.match(D(), /2020/);
  class Own extends D {}
  assert.ok(new Own() instanceof D && new D() instanceof D && new D().constructor === D);
  assert.ok(one.__dcChanged > at + 1000, "позначка зміни — справжнім годинником");
  assert.ok(one.__dcNow() > at + 1000);
});

test("без значень пари годинник і випадковість справжні", () => {
  const { w } = run();
  assert.equal(w.Math.random, Math.random);
  assert.ok(Math.abs(w.Date.now() - Date.now()) < 1000);
});

test("на час знімка спостереження вимкнене, а зміна, що вже сталась, не губиться", () => {
  const { w, observed, off } = run();
  w.__dcChanged = 0;
  observed[0][0].pending = [{}];
  w.__dcPause();
  assert.deepEqual([off.length, w.__dcChanged > 0], [1, true]);
  w.__dcResume();
  assert.equal(observed.length, 2);
});

test("cookie: те, що було, читається; записи й вилучення лишаються в копії, справжня банка не чує нічого", () => {
  const { w, Document } = run({ cookies: "sid=abc; theme=dark; lonely" });
  const d = w.document;
  assert.equal(d.cookie, "sid=abc; theme=dark; lonely");
  d.cookie = "cart=2; path=/; max-age=60";
  d.cookie = "theme=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  d.cookie = "sid=new; max-age=0";
  assert.equal(d.cookie, "lonely; cart=2");
  d.cookie = "other=1; path=/elsewhere";
  d.cookie = "here=1; path=/commented";
  assert.equal(d.cookie, "lonely; cart=2; here=1");
  Object.getOwnPropertyDescriptor(Document.prototype, "cookie").set.call(d, "borrowed=1");
  assert.match(d.cookie, /borrowed=1/);
  assert.deepEqual([d.writes, d.jar], [[], "live=1"]);
});

test("cookie чужого документа — його власні: копія лише для документа сторінки", () => {
  const { w, Document } = run({ cookies: "sid=abc" });
  const other = Object.assign(new Document(), { jar: "o=1", writes: [] });
  other.cookie = "x=1";
  assert.deepEqual([other.cookie, other.writes, w.document.cookie], ["o=1", ["x=1"], "sid=abc"]);
});

test("строк, уже минулий за справжнім годинником, за годинником сторінки ще діє — і справжній банці він не шкодить", () => {
  const at = Date.UTC(2020, 0, 1);
  const { w } = run({ cookies: "sid=abc", frame: { seed: 1, at } });
  const expires = new w.Date(w.Date.now() + 3600000).toUTCString();
  assert.ok(Date.parse(expires) < Date.now());
  w.document.cookie = `sid=fresh; expires=${expires}`;
  assert.deepEqual([w.document.cookie, w.document.writes, w.document.jar], ["sid=fresh", [], "live=1"]);
});

test("що завантажилось і що ні: картинки, стилі, скрипти, шрифти, тла з CSS; раз упала — упала", () => {
  const fonts = { listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } };
  const { w } = run({ more: { performance: { getEntriesByType: () => [{ name: "http://c/bg.png", initiatorType: "css", responseStatus: 404 }, { name: "http://c/x", initiatorType: "fetch" }] } } });
  w.document.fonts = fonts;
  new Function("window", SRC)(w);                                  // шрифти слухаються, коли `document.fonts` є
  const { load, error } = w.document.listeners;
  load({ target: { tagName: "IMG", currentSrc: "http://c/a.png" } });
  error({ target: { tagName: "LINK", href: "http://c/s.css" } });
  load({ target: { tagName: "LINK", href: "http://c/s.css" } });
  load({ target: { tagName: "DIV" } });
  fonts.listeners.loadingerror({ fontfaces: [{ family: "Inter", weight: "400", style: "normal" }] });
  assert.deepEqual(w.__dcResources(), { "http://c/bg.png": false, "http://c/a.png": true, "http://c/s.css": false, "font:Inter|400|normal": false });
});

test("тло з CSS зі статусом 0: власної адреси — не завантажилось, чужої — невідомо", () => {
  const css = (name, responseStatus) => ({ name, initiatorType: "css", responseStatus });
  const { w } = run({ more: { performance: { getEntriesByType: () => [css("http://c/own.png", 0), css("http://cdn/x.png", 0), css("http://c.evil/y.png", 0),
    css("http://c/ok.png", 200), css("http://cdn/gone.png", 404), css("http://c/old.png", undefined)] } } });
  assert.deepEqual(w.__dcResources(), { "http://c/own.png": false, "http://c/ok.png": true, "http://cdn/gone.png": false, "http://c/old.png": true });
});

test("полотно: запамʼятовується вид першого створеного контексту; саме питання нічого не створює", () => {
  const asked = [];
  class Canvas { getContext(kind, opts) { asked.push([kind, opts]); return kind === "nope" ? null : { kind }; } }
  const { w } = run({ more: { HTMLCanvasElement: Canvas } });
  const c = new Canvas(), idle = new Canvas();
  assert.deepEqual([w.__dcCanvas(c), c.getContext("nope")], ["", null]);
  assert.equal(w.__dcCanvas(c), "", "відмова — контексту нема");
  const opts = { alpha: false };
  assert.deepEqual(c.getContext("webgl2", opts), { kind: "webgl2" });
  c.getContext("2d");
  assert.deepEqual([w.__dcCanvas(c), w.__dcCanvas(idle)], ["webgl2", ""]);
  assert.deepEqual(asked, [["nope", undefined], ["webgl2", opts], ["2d", undefined]]);
});

test("значення пари читаються з імені рамки, і скрипти сторінки їх уже не бачать; чуже імʼя — без значень", () => {
  const { w } = run({ cookies: "a=1", frame: { seed: 7, at: 5 } });
  assert.deepEqual([w.name, w.document.cookie], ["", "a=1"]);
  const odd = run({ name: "target-frame" }).w;
  assert.deepEqual([odd.name, odd.document.cookie, odd.Math.random === Math.random, odd.__dcChanged > 0], ["", "", true, true]);
  assert.equal(run({ name: "null" }).w.document.cookie, "");
});

test("акцесор cookie не підмінився — кадр не позначений, і його не знімуть", () => {
  class Document {}
  Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {}, configurable: false });
  const w = { Date, name: "", Document, document: new Document() };
  assert.throws(() => new Function("window", SRC)(w));
  assert.equal(w.__dcChanged, undefined);
});

test("історія: `pushState` діє як `replaceState`; перехід, що додав би запис, замінюється без запису", () => {
  class History { pushState() { return "push"; } replaceState() { return "replace"; } }
  const listeners = {}, replaced = [];
  run({ more: { History, navigation: { addEventListener: (t, f) => { listeners[t] = f; } }, location: { pathname: "/commented", origin: "http://c", replace: (u) => replaced.push(u) } } });
  assert.equal(new History().pushState(), "replace");
  const go = (more) => { let stopped = false; listeners.navigate({ navigationType: "push", cancelable: true, destination: { url: "http://c/next" }, preventDefault: () => { stopped = true; }, ...more }); return stopped; };
  assert.deepEqual([go({}), go({ navigationType: "replace" }), go({ navigationType: "traverse" }), go({ cancelable: false })], [true, false, false, false]);
  assert.deepEqual(replaced, ["http://c/next"]);
});

test("невдалий виклик на `localhost` (fetch і XHR) позначає кадр; вдалий і на інше імʼя — ні", async () => {
  class Xhr { open(method, url) { this.url = url; } addEventListener(t, f) { this[t] = f; } }
  const make = () => run({ more: { fetch: (input) => (String(input.url ?? input).includes("ok") ? Promise.resolve("yes") : Promise.reject(new Error("cors"))), XMLHttpRequest: class extends Xhr {} } }).w;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  for (const [input, foreign] of [["http://localhost:3000/api", true], [{ url: "http://localhost:3000/api" }, true], ["http://localhost:3000/ok", undefined], ["data.json", undefined], ["https://cdn.example/x", undefined]]) {
    const w = make();
    await w.fetch(input).catch(() => {});
    await tick();
    assert.equal(w.__dcForeign, foreign, JSON.stringify(input));
  }
  const w = make();
  const near = new w.XMLHttpRequest(), far = new w.XMLHttpRequest();
  near.open("GET", "http://localhost:3000/api");
  far.open("GET", "/api");
  assert.deepEqual([near.url, typeof near.error, far.error], ["http://localhost:3000/api", "function", undefined]);
  near.error();
  assert.equal(w.__dcForeign, true);
});

test("полотно, віддане воркеру, позначене", () => {
  class Canvas { getContext() { return null; } transferControlToOffscreen(x) { if (x === "no") throw new Error("InvalidStateError"); return { offscreen: true }; } }
  const { w } = run({ more: { HTMLCanvasElement: Canvas } });
  const c = new Canvas(), bad = new Canvas();
  assert.deepEqual(c.transferControlToOffscreen(), { offscreen: true });
  assert.throws(() => bad.transferControlToOffscreen("no"), /InvalidStateError/);
  assert.deepEqual([w.__dcCanvas(c), w.__dcCanvas(bad)], ["offscreen", ""]);
});

test("перехід тієї ж сторінки дістає ті самі значення пари: імʼя рамки вертається на час переходу", () => {
  const listeners = {};
  const { w } = run({ cookies: "a=1", frame: { seed: 7, at: 5 }, more: { addEventListener: (t, f) => { listeners[t] = f; } } });
  assert.equal(w.name, "");
  listeners.pagehide();
  assert.deepEqual(JSON.parse(w.name), { seed: 7, at: 5, cookie: "a=1" });
});

test("зміна сторінки під час знімка помітна після нього; знімок, що прибрав своє, — ні", () => {
  const { w } = run();
  w.document.documentElement = { outerHTML: "<html><head></head><body><p>a</p></body></html>" };
  w.__dcChanged = 0;
  w.__dcPause();
  w.__dcResume();
  assert.equal(w.__dcChanged, 0);
  /* Клас на `html` чи `body` і стиль у `head` — теж зміна сторінки: порівнюється весь документ. */
  for (const next of ["<html><head></head><body><p>b</p></body></html>", '<html class="dark"><head></head><body><p>b</p></body></html>', '<html class="dark"><head><style>p{}</style></head><body><p>b</p></body></html>']) {
    w.__dcChanged = 0;
    w.__dcPause();
    w.document.documentElement.outerHTML = next;
    w.__dcResume();
    assert.ok(w.__dcChanged > 0, next);
  }
});

test("`window.focus` у прихованій сторінці нічого не робить", () => {
  let taken = 0;
  const { w } = run({ more: { focus: () => { taken += 1; } } });
  w.focus();
  assert.equal(taken, 0);
});

test("прихована сторінка не бере фокус: корінь інертний, а модальний діалог стає інертним до показу", () => {
  const shown = [];
  class Dialog { showModal(x) { shown.push([this.inert, x]); return "ok"; } }
  const root = {};
  const { document } = documents("live=1");
  const { w } = run({ more: { HTMLDialogElement: Dialog, document: Object.assign(document, { baseURI: "http://127.0.0.1:8766/", documentElement: root }) } });
  assert.equal(root.inert, true);
  assert.deepEqual([new w.HTMLDialogElement().showModal(1), shown], ["ok", [[true, 1]]]);
});
