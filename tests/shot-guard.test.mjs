/* Охоронець прихованого кадру (C2): сховища — копії, канали німі, зміни DOM рахуються. Браузерну половину доводить живий тест. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const SRC = readFileSync(new URL("../app/shot-guard.js", import.meta.url), "utf8");

/* Справжнє сховище браузера тут — клас із методами на прототипі: охоронець підміняє саме їх. */
function world() {
  class Storage {
    getItem(k) { return this.map.get(k) ?? null; }
    setItem(k, v) { this.writes.push(k); this.map.set(k, v); }
    removeItem(k) { this.writes.push(k); this.map.delete(k); }
    clear() { this.writes.push("*"); this.map.clear(); }
    key(i) { return [...this.map.keys()][i] ?? null; }
    get length() { return this.map.size; }
  }
  const real = (entries = {}) => Object.assign(new Storage(), { map: new Map(Object.entries(entries)), writes: [] });
  return { Storage, real };
}
/* Банка cookie браузера: акцесор на прототипі документа, як у справжньому. */
function documents(cookies = "") {
  class Document { get cookie() { return this.jar ?? ""; } set cookie(v) { (this.writes ||= []).push(v); } addEventListener(t, f) { (this.listeners ||= {})[t] = f; } }
  return { Document, document: Object.assign(new Document(), { jar: cookies, writes: [] }) };
}
function run({ local, session, frame, cookies, more = {} } = {}) {
  const { Storage, real } = world();
  const { Document, document } = documents("live=1");
  const snapshot = { local: Object.entries(local || {}), session: Object.entries(session || {}), cookie: cookies || "" };
  const observed = [], played = [], off = [];
  class Media { play() { played.push(this.muted); return "ok"; } }
  class Channel { postMessage() { throw new Error("справжній канал"); } }
  class Audio { resume() { return "real"; } }
  /* Справжні сховища й cookie кажуть ІНШЕ, ніж знімок: кадр їх не читає. */
  const originals = { local: real({ live: "1" }), session: real({ live: "1" }) };
  const w = { Storage, localStorage: originals.local, sessionStorage: originals.session, Date: class extends Date {}, Math: Object.create(Math),
    frameElement: { dataset: frame || {}, dcSnapshot: snapshot },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(t, o) { observed.push([this.fn, t, o]); } takeRecords() { return this.fn.pending || []; } disconnect() { off.push(1); } },
    Document, document, location: { pathname: "/t/a/commented", origin: "http://c" }, HTMLMediaElement: Media, BroadcastChannel: Channel, AudioContext: Audio,
    speechSynthesis: { speak: () => { throw new Error("голос"); } }, ...more };
  new Function("window", SRC)(w);
  return { w, observed, played, off, Media, Audio, Storage, Document, ...originals };
}

test("копія сховища: видно те, що було; методи, length і key — як у справжнього; назад нічого не пишеться", () => {
  const { w, local, session } = run({ local: { visits: "3", name: "Ann" }, session: { tab: "2" } });
  const s = w.localStorage;
  assert.deepEqual([s.getItem("visits"), s.length, s.key(1), s.key(9), w.sessionStorage.getItem("tab")], ["3", 2, "name", null, "2"]);
  s.setItem("visits", 4);
  s.removeItem("name");
  w.sessionStorage.clear();
  assert.deepEqual([s.getItem("visits"), s.getItem("name"), s.length, w.sessionStorage.length], ["4", null, 1, 0]);
  assert.deepEqual([local.writes, session.writes, [...local.map]], [[], [], [["live", "1"]]]);
  s.clear();
  assert.equal(s.length, 0);
});

test("прості властивості: присвоєння, delete, in, Object.keys — теж лише в копії", () => {
  const { w, local } = run({ local: { a: "1" } });
  const s = w.localStorage;
  s.foo = 1;
  assert.deepEqual([s.foo, s.a, s.nothing, "foo" in s, "a" in s, "zzz" in s, "getItem" in s], ["1", "1", undefined, true, true, false, true]);
  assert.deepEqual([Object.keys(s), { ...s }], [["a", "foo"], { a: "1", foo: "1" }]);
  delete s.a;
  Object.defineProperty(s, "b", { value: 2 });
  assert.deepEqual([Object.keys(s), s.getItem("b"), s.getItem("a")], [["foo", "b"], "2", null]);
  assert.deepEqual([local.writes, [...local.map]], [[], [["live", "1"]]]);
});

test("канал мовчить, звук вимкнений, зміни DOM позначаються", () => {
  const { w, observed, played, Media, Audio } = run();
  const ch = new w.BroadcastChannel("x");
  ch.postMessage("hi");
  ch.close();
  assert.equal(ch.name, "x");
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
  assert.deepEqual([observed[0][1] === w.document, observed[0][2].subtree, observed[0][2].attributes], [true, true, true]);
});

test("прототип Storage цього вікна працює з копією: допоміжний метод, виклик через call і підмінений setItem", () => {
  const { w, local, Storage } = run({ local: { a: "1" } });
  assert.ok(w.localStorage instanceof Storage);
  Storage.prototype.getObj = function (k) { return JSON.parse(this.getItem(k)); };
  assert.equal(w.localStorage.getObj("a"), 1);
  Storage.prototype.setItem.call(w.localStorage, "b", 2);
  assert.equal(w.localStorage.getItem("b"), "2");
  const own = Storage.prototype.setItem, seen = [];
  Storage.prototype.setItem = function (k, v) { seen.push(k); own.call(this, k, `[${v}]`); };
  w.localStorage.setItem("c", 3);
  w.sessionStorage.setItem("d", 4);
  assert.deepEqual([seen, w.localStorage.getItem("c"), w.sessionStorage.getItem("d")], [["c", "d"], "[3]", "[4]"]);
  assert.deepEqual([local.writes, [...local.map]], [[], [["live", "1"]]]);
});

test("той самий зерно — ті самі числа; годинник стартує з часу пари й далі йде; instanceof і нащадки справні", async () => {
  const at = Date.UTC(2020, 0, 2, 3, 4, 5);
  const one = run({ frame: { seed: "7", at: String(at) } }).w, two = run({ frame: { seed: "7", at: String(at) } }).w, other = run({ frame: { seed: "8", at: String(at) } }).w;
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

test("сховище не підмінилось — сторінка зупинена й порожня, кадр не позначений: жоден її скрипт не пише в справжні сховища", () => {
  const { Storage, real } = world();
  const w = Object.defineProperty({ Storage, Date, ...documents() }, "localStorage", { value: real(), configurable: false });
  const done = [];
  w.stop = () => done.push("stop");
  w.document.documentElement = { replaceChildren: (...kids) => done.push(`empty:${kids.length}`) };
  new Function("window", SRC)(w);
  assert.equal(w.__dcChanged, undefined);
  assert.deepEqual(done, ["stop", "empty:0"]);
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
  const { w } = run({ cookies: "sid=abc", frame: { seed: "1", at: String(at) } });
  const expires = new w.Date(w.Date.now() + 3600000).toUTCString();
  assert.ok(Date.parse(expires) < Date.now());
  w.document.cookie = `sid=fresh; expires=${expires}`;
  assert.deepEqual([w.document.cookie, w.document.writes, w.document.jar], ["sid=fresh", [], "live=1"]);
});

test("cookieStore сховано; акцесор cookie не підмінився — кадр не позначений", () => {
  assert.equal(run({ more: { cookieStore: { set() {} } } }).w.cookieStore, undefined);
  const { Storage, real } = world();
  class Document {}
  Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {}, configurable: false });
  const w = { Storage, Date, localStorage: real(), sessionStorage: real(), Document, document: new Document() };
  new Function("window", SRC)(w);
  assert.equal(w.__dcChanged, undefined);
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

test("полотно, віддане воркеру, позначене", () => {
  class Canvas { getContext() { return null; } transferControlToOffscreen(x) { if (x === "no") throw new Error("InvalidStateError"); return { offscreen: true }; } }
  const { w } = run({ more: { HTMLCanvasElement: Canvas } });
  const c = new Canvas(), bad = new Canvas();
  assert.deepEqual(c.transferControlToOffscreen(), { offscreen: true });
  assert.throws(() => bad.transferControlToOffscreen("no"), /InvalidStateError/);
  assert.deepEqual([w.__dcCanvas(c), w.__dcCanvas(bad)], ["offscreen", ""]);
});
