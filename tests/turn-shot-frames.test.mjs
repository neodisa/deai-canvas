/* Приховані кадри з боку оболонки (C2): замок на всі три кадри, стирання після будь-якого кінця, повернення фокуса, перевірка картинки. */
import assert from "node:assert/strict";
import test from "node:test";

import { GESTURE_MS, LOCK, SETTLE_MS, TAIL_MS, createShotFrames, watchFocus } from "../app/turn-shot-frames.js";
import { ROOM_MARK } from "../app/shot-room.js";
import { NEVER } from "../app/shot-wire.js";

const FULL = "data:image/jpeg;base64,AAAA";
const emitter = () => {
  const on = {};
  return {
    on,
    addEventListener(t, f) { (on[t] ||= new Set()).add(f); },
    removeEventListener(t, f) { on[t]?.delete(f); },
    fire(t, e = {}) { for (const f of [...(on[t] || [])]) f(e); },
  };
};

/** Оболонка з рамками. `page(frame, message, say)` грає сторінку кадру; `room` — кімнату. Усе, що сталось, — у `log`. */
function world({ host = "localhost", page, room, decodes = true, held = false, stored = {}, timers } = {}) {
  const log = [], frames = [], holders = [];
  const win = emitter();
  win.indexedDB = { deleteDatabase: (name) => log.push(`drop:${name}`) };
  const store = new Map(Object.entries(stored));
  const document = Object.assign(emitter(), {
    hasFocus: () => true,
    querySelectorAll: () => [],
    activeElement: null,
    body: { appendChild(el) { if (el.dataset.turnHold !== undefined) { holders.push(el); el.remove = () => { el.gone = true; }; return; } frames.push(el); log.push(`open:${el.src}`); queueMicrotask(() => { el.fire("load"); start(el); }); } },
    createElement: (tag) => {
      const el = Object.assign(emitter(), { tag, attrs: {}, dataset: {}, style: {}, attachShadow({ mode }) {
        this.mode = mode; this.kids = [];
        return { appendChild: (kid) => { this.kids.push(kid); kid.remove = () => { kid.gone = true; }; } };
      }, setAttribute(k, v) { this.attrs[k] = v; }, blur() {}, remove() { log.push(`close:${this.src}`); } });
      el.contentWindow = { postMessage: (data, origin) => { el.sent = [data, origin]; log.push(`say:${data.dc}`); queueMicrotask(() => answer(el, data)); } };
      return el;
    },
  });
  const say = (el, data, { origin = "http://127.0.0.1:8766", source = el.contentWindow } = {}) => win.fire("message", { data, origin, source });
  const isRoom = (el) => el.src.endsWith("shot-room.html");
  const start = (el) => say(el, { dc: isRoom(el) ? "room" : "ready" });
  const filled = (el, m) => say(el, { dc: "filled", nonce: m.nonce, ok: true });
  const shot = (el, m) => say(el, { dc: "shot", nonce: m.nonce, full: FULL, box: { x: 0, y: 0, w: 1, h: 1 }, selector: "", resources: {}, rel: [], chain: [], inside: 0 });
  const answer = (el, data) => (isRoom(el) ? (room || filled) : (page || shot))(el, data, say);
  let ids = 0, queue = Promise.resolve();
  const locks = {
    request: (name, { signal }, job) => {
      log.push(`lock:${name}`);
      if (held) return new Promise((_, no) => {
        const alive = setInterval(() => {}, 10);                       // таймер `AbortSignal.timeout` сам процес не тримає
        signal.addEventListener("abort", () => { clearInterval(alive); no(new Error("abort")); });
      });
      const out = queue.then(job).finally(() => log.push("unlock"));
      queue = out.catch(() => {});
      return out;
    },
  };
  Object.assign(win, { document, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, location: { hostname: host, port: "8766" }, navigator: {}, setTimeout, clearTimeout, setInterval, clearInterval, performance, AbortSignal, ...timers,
    Image: class { get naturalWidth() { return 1; } async decode() { if (!decodes) throw new Error("bad"); } } });
  const api = createShotFrames({ win, locks, nonce: () => `n${++ids}`, lockMs: held ? 30 : undefined });
  return { api, log, frames, holders, win, document, store };
}
const ARGS = { path: "/t/a/commented?bare=1&shot=1", width: 1000, height: 700, boot: { seed: 7, at: 5, cookie: "a=1" },
  snapshot: { local: [["k", "v"]], session: [] }, job: { side: "before", want: {} } };
const ROOM = "http://127.0.0.1:8766/app/shot-room.html", PAGE = "http://127.0.0.1:8766/t/a/commented?bare=1&shot=1";
const opened = (w) => w.log.filter((l) => l.startsWith("open"));

test("замок тримається всі три кадри: заповнити, зняти, стерти; кожен — нова рамка з адресою до вставки", async () => {
  const w = world();
  const got = await w.api.take(ARGS, 2000);
  assert.deepEqual([got.full, got.miss], [FULL, undefined]);
  assert.deepEqual(w.log, [`lock:${LOCK}`, `open:${ROOM}`, "say:fill", `close:${ROOM}`, `open:${PAGE}`, "say:shoot", `close:${PAGE}`,
    `open:${ROOM}`, "say:fill", `close:${ROOM}`, "unlock"]);
  const [fill, shot, wipe] = w.frames;
  assert.deepEqual([fill.sent[0].local, wipe.sent[0].local, wipe.sent[0].session], [[["k", "v"]], [], []]);
  assert.deepEqual([fill.sent[1], shot.sent[1]], ["http://127.0.0.1:8766", "http://127.0.0.1:8766"]);
  assert.equal(shot.name, JSON.stringify(ARGS.boot));
  assert.deepEqual([fill.name, wipe.name], [undefined, undefined]);
  assert.deepEqual([shot.sent[0].dc, shot.sent[0].job.side, shot.sent[0].job.ms > 0], ["shoot", "before", true]);
  assert.equal(JSON.stringify(shot.sent[0]).includes('"k"'), false, "знімок сховищ до сторінки повідомленням не йде");
});

test("рамка невидима, але жива: без кліків і фокуса, без діалогів і вікон", async () => {
  const w = world();
  await w.api.take(ARGS, 2000);
  const el = w.frames[1];
  assert.equal(el.style.cssText, "position:fixed;left:0;top:0;border:0;filter:opacity(0);pointer-events:none;z-index:-2147483647;width:1000px;height:700px");
  assert.deepEqual([el.attrs.sandbox, el.attrs["aria-hidden"], el.attrs.inert, el.tabIndex, el.attrs.allow], ["allow-scripts allow-same-origin", "true", "", -1, "autoplay 'none'"]);
});

test("кадр сторінки завис — `time`, і сховище все одно стирається", async () => {
  const w = world({ page: () => {} });
  assert.deepEqual(await w.api.take(ARGS, 60), { miss: "time" });
  assert.deepEqual(opened(w), [`open:${ROOM}`, `open:${PAGE}`, `open:${ROOM}`]);
  assert.equal(w.log.at(-1), "unlock");
});

test("сторінка пішла на інший документ — `gone`; сховище стирається", async () => {
  const w = world({ page: (el) => el.fire("load") });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "gone" });
  assert.equal(opened(w).length, 3);
});

test("кімната не заповнила — `room`, кадр сторінки не відкривається", async () => {
  const w = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false }) });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "room" });
  assert.equal(w.log.some((l) => l.includes("commented")), false);
});

test("чуже повідомлення не приймається: не та рамка, не те походження, не той nonce", async () => {
  const w = world({ page: (el, m, say) => {
    const fake = { dc: "miss", code: "look", nonce: m.nonce };
    say(el, fake, { source: {} });
    say(el, fake, { origin: "http://localhost:8766" });
    say(el, { ...fake, nonce: "other" });
    say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
  } });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "anchor" });
});

test("рядок, що не розкодовується в картинку, не йде далі", async () => {
  assert.deepEqual(await world({ decodes: false }).api.take(ARGS, 2000), { miss: "capture" });
});

test("замок зайнятий довше за межу — `busy`, жодного кадру", async () => {
  const w = world({ held: true });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "busy" });
  assert.equal(w.frames.length, 0);
});

test("оболонка не під `localhost` — кадрів нема", async () => {
  const w = world({ host: "127.0.0.1" });
  assert.equal(w.api.can(), false);
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "look" });
  assert.equal(w.frames.length, 0);
  assert.equal(world().api.can(), true);
});

test("`looked` кадру сторінки кличе оболонку ще до відповіді; чужий nonce — ні", async () => {
  const said = [];
  const w = world({ page: (el, m, say) => {
    say(el, { dc: "looked", nonce: "other" });
    say(el, { dc: "looked", nonce: m.nonce });
    said.push("answer");
    say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
  } });
  assert.deepEqual(await w.api.take({ ...ARGS, looked: () => said.push("looked") }, 2000), { miss: "anchor" });
  assert.deepEqual(said, ["looked", "answer"]);
});

test("нотатка про заповнену кімнату стоїть, доки сховище не стерте; стерлось — зникає", async () => {
  let during;
  const w = world({ page: (el, m, say) => { during = [...w.store.keys()]; say(el, { dc: "miss", code: "anchor", nonce: m.nonce }); } });
  await w.api.take(ARGS, 2000);
  assert.deepEqual([during, [...w.store.keys()]], [["dc-shot-filled"], []]);
  let filled = 0;
  const bad = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: ++filled === 1 }) });
  await bad.api.take(ARGS, 2000);
  assert.deepEqual([...bad.store.keys()], ["dc-shot-filled"], "стерти не вдалось — нотатка лишається");
});

test("оболонка, що стартує з нотаткою, стирає під замком; без нотатки не вантажить нічого", async () => {
  const w = world({ stored: { "dc-shot-filled": "1" } });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(w.log, [`lock:${LOCK}`, `open:${ROOM}`, "say:fill", `close:${ROOM}`, "unlock"]);
  assert.deepEqual([w.frames[0].sent[0].local, [...w.store.keys()]], [[], []]);
  const clean = world();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(clean.log, []);
});

test("чуже сховище: сторінку не відкривають, картці цієї пари не бути", async () => {
  const w = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false, foreign: true }) });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "foreign" });
  assert.equal(opened(w).includes(`open:${PAGE}`), false);
  assert.ok(NEVER.includes("foreign"));
});

test("канвас на `127.0.0.1` забирає мітку кімнати; на `localhost` її не чіпає", () => {
  assert.deepEqual(world({ host: "127.0.0.1" }).log, [`drop:${ROOM_MARK}`]);
  assert.deepEqual(world().log, []);
});

test("сторінку вантажать лише після `filled` з `ok: true` і тим самим nonce: мовчання, збій чи чужа відповідь — кадру нема", async () => {
  const answers = [() => {}, (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false }),
    (el, m, say) => say(el, { dc: "filled", nonce: m.nonce }), (el, m, say) => say(el, { dc: "filled", nonce: "other", ok: true }),
    (el) => el.fire("load")];
  for (const [i, room] of answers.entries()) {
    const w = world({ room });
    const got = await w.api.take(ARGS, 80);
    assert.ok(got.miss, `відповідь ${i}`);
    assert.equal(w.log.some((l) => l.includes("commented")), false, `відповідь ${i}`);
  }
});

/** Оболонка для сторожа: видима рамка `vis` з полем, поле оболонки `composer` і кнопка; годинник і тік — руками. */
function desk() {
  const log = [];
  let at = 0, tick = null;
  const waiting = [];
  const due = () => { for (const w of waiting.splice(0)) if (w[0] <= at) w[1](); else waiting.push(w); };
  /* Жести чують на вікні: документ знає своє (`defaultView`); після перезавантаження це той самий обʼєкт вікна, але вже без слухачів. */
  const doc = (view = emitter()) => Object.assign(emitter(), { activeElement: null, defaultView: view });
  const node = (name, extra = {}) => ({ name, tagName: "DIV", isConnected: true, focus() { log.push(`focus:${name}`); if (!this.dead) document.activeElement = this; }, blur() { log.push(`blur:${name}`); }, remove() { log.push(`remove:${name}`); }, ...extra });
  const field = node("field");
  const vis = node("vis", { tagName: "IFRAME", contentDocument: Object.assign(doc(), { activeElement: field }), contentWindow: { focus: () => log.push("window:vis") } });
  const hidden = node("hidden", { tagName: "IFRAME", dataset: { turnShot: "" } });
  const composer = node("composer"), button = node("button"), body = node("body");
  const document = Object.assign(emitter(), { body, activeElement: composer, front: true, hasFocus() { return this.front; }, querySelectorAll: () => [vis, hidden] });
  const win = Object.assign(emitter(), { document, setInterval: (f) => { tick = f; return 1; }, clearInterval: () => { tick = null; },
    setTimeout: (f, ms) => { const w = [at + ms, f]; waiting.push(w); return w; },
    clearTimeout: (w) => { const i = waiting.indexOf(w); if (i >= 0) waiting.splice(i, 1); } });
  return {
    log, document, win, doc, vis, hidden, composer, button, body, field, certain: [],
    start(more) { return watchFocus(win, { ...more, now: () => at, caught: (certain) => { this.certain.push(certain); hidden.remove(); log.push("lost"); } }); },
    /** Фокус перейшов на `el`, минув один тик. */
    to(el, ms = 10) { document.activeElement = el; at += ms; tick?.(); due(); },
    /** Час минув, а тік не настав: головний потік зайнятий (таймери, що визріли, однак спрацьовують). */
    pass(ms) { at += ms; due(); },
    gesture(at_, e) { at_.fire(e.type, e); },
    live: () => !!tick,
    catches() { return log.filter((l) => l === "lost").length; },
  };
}
const click = { type: "pointerdown" }, key = (k, more = {}) => ({ type: "keydown", key: k, ...more });

test("крадіжка: фокус у прихованій рамці — її прибрано, поле оболонки повернуто, сторож дивиться далі", () => {
  const d = desk();
  d.start();
  d.to(d.composer);
  d.to(d.hidden);
  assert.deepEqual([d.log, d.live()], [["remove:hidden", "lost", "focus:composer"], true]);
});

test("крадіжка: з видимої рамки фокус пішов на `body` без жесту — назад у рамку й у те саме поле", () => {
  const d = desk();
  d.document.activeElement = d.vis;
  d.start();
  d.to(d.body);
  assert.deepEqual(d.log, ["remove:hidden", "lost", "focus:vis", "window:vis", "blur:field", "focus:field"]);
});

test("крадіжка: з поля оболонки фокус опинився у видимій рамці без жесту", () => {
  const d = desk();
  d.start();
  d.to(d.vis);
  assert.deepEqual(d.log, ["remove:hidden", "lost", "focus:composer"]);
});

test("поле в тіньовому корені видимої рамки повертається саме воно", () => {
  const d = desk();
  const deep = { focus: () => d.log.push("focus:deep"), blur() {} };
  d.vis.contentDocument.activeElement = { shadowRoot: { activeElement: deep }, focus: () => d.log.push("focus:host") };
  d.document.activeElement = d.vis;
  d.start();
  d.to(d.hidden);
  assert.deepEqual(d.log.filter((l) => l.startsWith("focus")), ["focus:vis", "focus:deep"]);
});

test("не крадіжка: клік, Tab, Enter, Escape, ⌘K — в оболонці чи у видимій рамці, і клік з поля в рамку й назад", () => {
  const moves = [["composer", "vis", "shell", click], ["composer", "vis", "frame", click], ["vis", "body", "shell", click], ["composer", "vis", "shell", key("Tab")],
    ["composer", "vis", "shell", key("Enter")], ["vis", "body", "frame", key("Escape")], ["composer", "vis", "shell", key("k", { metaKey: true })],
    ["composer", "vis", "frame", key("k", { ctrlKey: true })], ["composer", "vis", "shell", key("k", { altKey: true })]];
  for (const [from, to, where, e] of moves) {
    const d = desk();
    d.document.activeElement = d[from];
    d.start();
    d.gesture(where === "shell" ? d.win : d.vis.contentDocument.defaultView, e);
    d.to(d[to]);
    d.to(d[to], GESTURE_MS * 4);
    assert.deepEqual(d.log, [], `${from} → ${to} ${where} ${e.key || e.type}`);
  }
});

test("звичайний набір — не жест, і жест старий понад межу вже не виправдовує", () => {
  for (const [e, ms] of [[key("x"), 10], [click, GESTURE_MS + 10]]) {
    const d = desk();
    d.start();
    d.gesture(d.win, e);
    d.to(d.composer);                                         // сторож уже бачив стан після жесту: далі жест старий
    d.to(d.vis, ms);
    assert.ok(d.log.includes("lost"), `${e.key || e.type} ${ms}`);
  }
});

test("не крадіжка: переміщення на певний елемент оболонки, перемальовка прибрала кнопку з фокусом, перезавантаження видимої рамки, інший застосунок", () => {
  const own = desk();
  own.start();
  own.to(own.button);
  own.to(own.composer);
  assert.deepEqual(own.log, []);
  const repaint = desk();
  repaint.document.activeElement = repaint.button;
  repaint.start();
  repaint.button.isConnected = false;
  repaint.to(repaint.body);
  repaint.to(repaint.vis);
  assert.deepEqual(repaint.log, []);
  const same = desk();                                          // кнопку прибрано й рамку сфокусовано тим самим тиком
  same.document.activeElement = same.button;
  same.start();
  same.button.isConnected = false;
  same.to(same.vis);
  assert.deepEqual(same.log, []);
  const reload = desk();
  reload.document.activeElement = reload.vis;
  reload.start();
  reload.vis.contentDocument = Object.assign(emitter(), { activeElement: null });
  reload.to(reload.body);
  reload.to(reload.body, GESTURE_MS * 4);
  assert.deepEqual(reload.log, []);
  const away = desk();
  away.start();
  away.document.front = false;
  away.to(away.vis);
  away.to(away.body);
  assert.deepEqual(away.log, []);
});

test("новий документ видимої рамки дістає слухачів тим самим тиком; зупинка їх знімає", () => {
  const d = desk();
  const watch = d.start();
  const view = d.vis.contentDocument.defaultView;
  view.on.pointerdown.clear();                                  // нове вікно під тим самим обʼєктом: слухачів на ньому нема
  d.vis.contentDocument = d.doc(view);
  d.to(d.composer);
  d.gesture(view, click);
  d.to(d.vis);
  assert.deepEqual(d.log, []);
  watch.linger(0);
  d.pass(0);
  assert.deepEqual([view.on.pointerdown.size, view.on.focus.size, d.win.on.keydown.size, d.live()], [0, 0, 0, false]);
});

test("клік у вбудоване на видимій сторінці — не крадіжка: її фокус у `iframe`, `object` чи `embed`, і в тіньовому корені теж", () => {
  for (const tagName of ["IFRAME", "OBJECT", "EMBED"]) {
    for (const shadow of [false, true]) {
      const d = desk();
      d.start();
      d.vis.contentDocument.activeElement = shadow ? { tagName: "DIV", shadowRoot: { activeElement: { tagName } } } : { tagName };
      d.to(d.vis);
      assert.deepEqual(d.log, [], `${tagName} ${shadow}`);
    }
  }
});

test("видима сторінка, що фокусує своє поле під час завантаження чи за 2 с після зміни документа, — не крадіжка", () => {
  const quiet = [{ readyState: "loading" }, { readyState: "interactive" }, { readyState: "complete", age: SETTLE_MS - 1 }];
  for (const { readyState, age = SETTLE_MS * 3 } of quiet) {
    const d = desk();
    d.start();
    Object.assign(d.vis.contentDocument, { readyState });
    d.vis.contentDocument.defaultView.performance = { now: () => age };
    d.to(d.vis);
    assert.deepEqual(d.log, [], `${readyState} ${age}`);
  }
  const old = desk();
  old.start();
  old.vis.contentDocument.readyState = "complete";
  old.vis.contentDocument.defaultView.performance = { now: () => SETTLE_MS };
  old.to(old.vis);
  assert.ok(old.log.includes("lost"));
  assert.equal(SETTLE_MS, 2000);
  const out = desk();                                          // `parent.focus()` з поля видимої сторінки судять і під час завантаження
  out.document.activeElement = out.vis;
  out.start();
  out.vis.contentDocument.readyState = "loading";
  out.to(out.body);
  assert.ok(out.log.includes("lost"));
});

test("жести чують на вікні у фазі перехоплення — і в оболонці, і у видимій рамці", () => {
  const d = desk(), phases = [];
  for (const at of [d.win, d.vis.contentDocument.defaultView]) at.addEventListener = (type, f, capture) => phases.push([type, capture]);
  d.start();
  assert.deepEqual(phases, [["pointerdown", true], ["keydown", true], ["pointerdown", true], ["keydown", true], ["focus", true]]);
});

test("молодий документ виправдовує лише власний фокус сторінки: фокус на `body` чи ніде — це прийшли ззовні", () => {
  const body = { tagName: "BODY" }, root = { tagName: "HTML" };
  for (const own of [body, root, null]) {
    const d = desk();
    d.start();
    Object.assign(d.vis.contentDocument, { readyState: "loading", activeElement: own, body, documentElement: root });
    d.to(d.vis);
    assert.ok(d.log.includes("lost"), own?.tagName || "null");
  }
});

test("не крадіжка: потік заклинило між кліком і наступною перевіркою — жест після попередньої перевірки свій, хоч він і старший за межу", () => {
  const d = desk();
  d.start();
  d.to(d.composer);
  d.pass(1);
  d.gesture(d.vis.contentDocument.defaultView, click);
  d.to(d.vis, GESTURE_MS + 150);
  d.to(d.vis, GESTURE_MS * 4);
  assert.deepEqual(d.log, []);
});

test("пробіл — жест скрізь, крім текстового поля: там це набір", () => {
  const space = (target, path) => ({ type: "keydown", key: " ", target, ...(path ? { composedPath: () => path } : {}) });
  const excused = (e) => {
    const d = desk();
    d.start();
    d.to(d.composer);
    d.pass(1);
    d.gesture(d.win, e);
    d.to(d.vis);
    return !d.log.includes("lost");
  };
  for (const [name, e] of [["кнопка", space({ tagName: "BUTTON" })], ["прапорець", space({ tagName: "INPUT", type: "checkbox" })],
    ["кнопка-input", space({ tagName: "INPUT", type: "submit" })], ["body", space({ tagName: "BODY" })], ["без цілі", space(null)]]) assert.equal(excused(e), true, name);
  for (const [name, e] of [["textarea", space({ tagName: "TEXTAREA" })], ["input", space({ tagName: "INPUT", type: "text" })],
    ["пошук", space({ tagName: "INPUT", type: "search" })], ["contenteditable", space({ tagName: "DIV", isContentEditable: true })],
    ["поле в тіньовому корені", space({ tagName: "DIV" }, [{ tagName: "TEXTAREA" }])]]) assert.equal(excused(e), false, name);
});

test("жест у ПЕРЕЗАВАНТАЖЕНІЙ видимій рамці чують: вікно те саме на вигляд, документ і слухачі — нові", () => {
  const d = desk();
  d.start();
  const view = d.vis.contentDocument.defaultView;
  view.on.pointerdown.clear();
  d.vis.contentDocument = d.doc(view);
  d.to(d.composer);
  d.to(d.composer, GESTURE_MS * 4);
  d.pass(1);
  d.gesture(view, click);
  d.to(d.vis);
  assert.deepEqual(d.log, []);
});

test("записана крадіжка: клік у поле макета, за 51 мс фокус на `body` оболонки — клік у рамці цього не виправдовує", () => {
  for (const from of ["composer", "vis", "body"]) {
    const d = desk();
    d.document.activeElement = d[from];
    d.start();
    const view = d.vis.contentDocument.defaultView;
    d.gesture(view, click);
    d.document.activeElement = d.vis;
    d.gesture(view, { type: "focus" });
    d.to(d.body, 51);
    assert.deepEqual(d.log.filter((l) => l !== "remove:hidden"), ["lost", "focus:vis", "window:vis", "blur:field", "focus:field"], from);
    assert.deepEqual(d.certain, [false], from);
  }
});

test("фокус у видимій рамці без кліку в ній чи зі старим кліком — не місце дизайнера: `parent.frames[0].focus()` судять", () => {
  for (const ms of [null, GESTURE_MS + 10]) {
    const d = desk();
    d.start();
    const view = d.vis.contentDocument.defaultView;
    if (ms !== null) d.gesture(view, click);
    d.to(d.composer, ms ?? 10);
    d.to(d.composer);
    d.document.activeElement = d.vis;
    d.gesture(view, { type: "focus" });
    d.to(d.vis);
    assert.ok(d.log.includes("focus:composer"), String(ms));
  }
});

test("з видимої рамки на `body` веде лише жест в оболонці чи клавіша; пробіл у рамці — ні", () => {
  const excused = (where, e) => {
    const d = desk();
    d.document.activeElement = d.vis;
    d.start();
    d.gesture(where === "shell" ? d.win : d.vis.contentDocument.defaultView, e);
    d.to(d.body);
    return d.catches() === 0;
  };
  for (const [where, e] of [["shell", click], ["shell", key(" ")], ["frame", key("Tab")], ["frame", key("Enter")], ["frame", key("Escape")],
    ["frame", key("k", { metaKey: true })], ["frame", key("k", { ctrlKey: true })], ["frame", key("k", { altKey: true })], ["frame", key(" ", { ctrlKey: true })], ["frame", key(" ", { metaKey: true })], ["frame", key(" ", { altKey: true })]]) {
    assert.equal(excused(where, e), true, `${where} ${e.key || e.type}`);
  }
  for (const [where, e] of [["frame", click], ["frame", key(" ")], ["frame", key("x")], ["shell", key("x")]]) assert.equal(excused(where, e), false, `${where} ${e.key || e.type}`);
});

test("лічби повернень нема: кожну крадіжку, після якої фокус вернувся, повертають знов", () => {
  const d = desk();
  d.start();
  d.to(d.composer);
  for (let i = 0; i < 6; i += 1) d.to(d.hidden);
  assert.equal(d.catches(), 6);
});

test("фокус не вернувся (поле сховане чи вимкнене) — місце забуто: та сама крадіжка не повторюється", () => {
  const d = desk();
  d.start();
  d.composer.dead = true;
  for (let i = 0; i < 6; i += 1) d.to(d.vis);
  assert.equal(d.catches(), 1);
  assert.equal(d.log.filter((l) => l === "focus:composer").length, 1);
  assert.ok(!d.log.includes("blur:vis"));                     // видиму рамку, в якій фокус опинився, не чіпають
});

test("рамка, документ якої не прочитати (панель модуля): перехід фокуса в неї не судять, а з неї на `body` — судять", () => {
  for (const contentDocument of [null, undefined]) {
    const d = desk();
    d.vis.contentDocument = contentDocument;
    d.start();
    d.to(d.composer);
    d.to(d.vis);
    assert.equal(d.catches(), 0, String(contentDocument));
    d.to(d.body, GESTURE_MS * 4);
    assert.equal(d.catches(), 1, String(contentDocument));
  }
  const closed = desk();
  Object.defineProperty(closed.vis, "contentDocument", { get() { throw new Error("cross-origin"); } });
  closed.start();
  closed.to(closed.vis);
  assert.equal(closed.catches(), 0);
});

test("клік у видиму рамку, пізніший за жест оболонки, скасовує його для `body`; жест оболонки після кліку — ні", () => {
  const run = (first, then) => {
    const d = desk();
    d.start();
    d.to(d.composer);
    const view = d.vis.contentDocument.defaultView;
    const at = { shell: [d.win, key("Enter")], frame: [view, click] };
    d.gesture(...at[first]);
    d.pass(100);
    d.gesture(...at[then]);
    d.document.activeElement = d.vis;
    d.gesture(view, { type: "focus" });
    d.to(d.body, 50);
    return d.catches();
  };
  assert.equal(run("shell", "frame"), 1);
  assert.equal(run("frame", "shell"), 0);
});

test("повертати нема куди — фокус хоч забрано з прихованої рамки", () => {
  const d = desk();
  d.document.activeElement = d.body;
  d.start();
  d.to(d.hidden);
  assert.ok(d.log.includes("blur:hidden"));
});

test("по 500 мс сторожа нема: останній погляд навіть коли тік не настав; `stay` кінець скасовує", () => {
  const over = desk();
  const watch = over.start();
  watch.linger(TAIL_MS);
  over.to(over.composer, TAIL_MS);
  assert.deepEqual([over.live(), watch.live()], [false, false]);
  over.to(over.vis);
  assert.deepEqual(over.log, []);
  const late = desk();
  const tail = late.start();
  tail.linger(TAIL_MS);
  late.document.activeElement = late.vis;
  late.pass(TAIL_MS);
  assert.equal(late.catches(), 1);
  const kept = desk();
  const next = kept.start();
  next.linger(TAIL_MS);
  next.stay();
  kept.to(kept.composer, TAIL_MS * 2);
  assert.equal(kept.live(), true);
  assert.equal(TAIL_MS, 500);
});

/** Світ, у якому прибирання кадру сторінки забирає фокус із поля оболонки (`pagehide` → `parent.focus()`). */
function pagehide() {
  const log = [];
  const composer = { tagName: "TEXTAREA", isConnected: true, focus() { log.push("focus:composer"); w.document.activeElement = composer; } };
  const watches = new Set();
  let most = 0, started = 0;
  const w = world({ page: (el, m, say) => say(el, { dc: "miss", code: "anchor", nonce: m.nonce }), timers: {
    setInterval: (f, ms) => { const id = setInterval(f, ms); watches.add(id); most = Math.max(most, watches.size); started += 1; return id; },
    clearInterval: (id) => { watches.delete(id); clearInterval(id); },
  } });
  w.document.body.appendChild = ((real) => (el) => {
    if (el.src.includes("commented")) {
      w.document.activeElement = composer;
      el.remove = ((gone) => () => { gone.call(el); w.document.activeElement = { tagName: "IFRAME", contentDocument: { activeElement: null } }; })(el.remove);
    }
    real(el);
  })(w.document.body.appendChild.bind(w.document.body));
  return { w, log, watches: () => [started, most] };
}
const settle = () => new Promise((r) => setTimeout(r, 40));

test("`pagehide` прихованої сторінки: набір повернуто, знята картинка лишається доброю; друга така крадіжка — і сторінка на списку", async () => {
  const { w, log } = pagehide();
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "anchor" });
  await settle();
  assert.deepEqual(log, ["focus:composer"]);
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "anchor" });
  await settle();
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
});

test("наступна картинка, почата одразу, бере того самого сторожа: двох водночас нема", async () => {
  const { w, watches } = pagehide();
  await w.api.take(ARGS, 2000);
  await w.api.take({ ...ARGS, path: ARGS.path + "&it=other" }, 2000);
  assert.deepEqual(watches(), [1, 1]);
});

test("крадіжка певна лише з фокусом у прихованій рамці; дві інші — здогад", () => {
  const sure = desk();
  sure.start();
  sure.to(sure.hidden);
  const out = desk();
  out.document.activeElement = out.vis;
  out.start();
  out.to(out.body);
  const into = desk();
  into.start();
  into.to(into.vis);
  assert.deepEqual([sure.certain, out.certain, into.certain], [[true], [false], [false]]);
});

test("здогадана крадіжка губить лише цю картинку; друга в тому самому вікні — і для сторінки кадрів більше нема", async () => {
  const composer = { tagName: "TEXTAREA", isConnected: true, focus() {} };
  let grab = true;
  const w = world({ page: (el, m, say) => {
    if (grab) w.document.activeElement = { tagName: "IFRAME", contentDocument: { activeElement: null } };
    else say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
  } });
  w.document.body.appendChild = ((real) => (el) => { w.document.activeElement = composer; real(el); })(w.document.body.appendChild.bind(w.document.body));
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  grab = false;
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "anchor" });
  grab = true;
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  const before = w.log.length;
  grab = false;
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  assert.equal(w.log.length, before);
  assert.deepEqual(await w.api.take({ ...ARGS, path: ARGS.path + "&it=other" }, 2000), { miss: "anchor" });                 // інша сторінка не на списку
});

test("кадр, що забрав набір: картинки нема, кімнату стерто, і для цієї сторінки в цьому вікні кадрів більше нема", async () => {
  const w = world({ page: (el) => { w.document.activeElement = el; } });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  assert.equal(w.log.filter((l) => l === `open:${ROOM}`).length, 2);
  const before = w.log.length;
  assert.deepEqual(await w.api.take({ ...ARGS, path: ARGS.path + "&st=other#h" }, 2000), { miss: "focus" });
  assert.equal(w.log.length, before);
});

test("сторож стоїть уже з кімнатою: крадіжка там повертає фокус, кадр і картинка лишаються, нікого не винять", async () => {
  const composer = { tagName: "TEXTAREA", isConnected: true, focus() { log.push("focus:composer"); w.document.activeElement = composer; } };
  const log = [];
  let grabs = 2;                                                                  // обидві кімнати першої пари: дві крадіжки, жодної провини
  const w = world({
    room: (el, m, say) => {
      if (grabs > 0) { grabs -= 1; w.document.activeElement = el; }
      setTimeout(() => say(el, { dc: "filled", nonce: m.nonce, ok: true }), 40);
    },
  });
  w.document.activeElement = composer;
  const out = await w.api.take(ARGS, 2000);
  assert.equal(out.full, FULL);
  assert.deepEqual(log, ["focus:composer", "focus:composer"]);
  assert.equal((await w.api.take(ARGS, 2000)).full, FULL);
});

test("крадіжка під час кадру сторінки: картинки нема, рамку прибрано раніше, ніж повернуто фокус", async () => {
  const composer = { tagName: "TEXTAREA", isConnected: true, focus() { w.log.push("focus:composer"); w.document.activeElement = composer; } };
  const w = world({ page: (el) => { w.document.activeElement = el; } });
  w.document.activeElement = composer;
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  assert.equal(w.log[w.log.indexOf("focus:composer") - 1], `close:${PAGE}`);
});

test("скінчений сторож мовчить: погляд після кінця нічого не ловить і слухачів не чіпляє", () => {
  const d = desk();
  const watch = d.start();
  watch.linger(0);
  d.pass(0);
  d.document.activeElement = d.hidden;
  watch.look();
  assert.deepEqual([d.log, d.win.on.keydown.size, watch.live()], [[], 0, false]);
});

test("прихована рамка, документ якої ще читається (порожня, до переходу), слухачів не дістає", () => {
  const d = desk();
  d.hidden.contentDocument = d.doc();
  d.start();
  assert.equal(d.hidden.contentDocument.defaultView.on.keydown, undefined);
});

test("клік в одну видиму рамку не робить місцем дизайнера іншу, у яку фокус прийшов без кліку", () => {
  const d = desk();
  const other = { tagName: "IFRAME", isConnected: true, focus() { d.log.push("focus:other"); }, contentDocument: Object.assign(d.doc(), { activeElement: null }) };
  d.document.querySelectorAll = () => [d.vis, other, d.hidden];
  d.start();
  d.to(d.composer);
  d.gesture(d.vis.contentDocument.defaultView, click);
  d.gesture(other.contentDocument.defaultView, { type: "focus" });
  d.to(d.body);
  assert.equal(d.catches(), 0);
});

/** Оболонка з полем, чий `focus()` бере фокус; сторож дивиться лише там, де його кличуть самі, коли тік вимкнено. */
function typing(options = {}) {
  const log = [];
  const composer = { tagName: "TEXTAREA", isConnected: true, focus() { log.push("focus:composer"); w.document.activeElement = composer; } };
  const w = world(options);
  w.document.activeElement = composer;
  return { w, log, steal: () => { w.document.activeElement = { tagName: "IFRAME", contentDocument: { activeElement: null } }; } };
}
const still = { setInterval: () => 1, clearInterval() {} };
const anchor = (el, m, say) => say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
const after = (ms) => new Promise((r) => setTimeout(r, ms));
const other = { ...ARGS, path: ARGS.path + "&it=other" };
/** Наступна рамка сторінки застає вже забраний фокус. */
function stolenBefore(t, when) {
  t.w.document.body.appendChild = ((real) => (el) => { if (when(el)) t.steal(); real(el); })(t.w.document.body.appendChild.bind(t.w.document.body));
}

test("набір забрано вже в мить вставки кадру — це `focus`, а не `gone`", async () => {
  const t = typing();
  stolenBefore(t, (el) => el.src.includes("commented"));
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "focus" });
});

test("картинка по 500 мс від попередньої має свого сторожа", async () => {
  let grab = false;
  const t = typing({ page: (el, m, say) => (grab ? t.steal() : anchor(el, m, say)) });
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "anchor" });
  await after(TAIL_MS + 200);
  grab = true;
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "focus" });
});

test("стирання, лишене від минулої оболонки, теж під сторожем", async () => {
  const t = typing({ stored: { "dc-shot-filled": "1" }, room: (el, m, say) => { t.steal(); setTimeout(() => say(el, { dc: "filled", nonce: m.nonce, ok: true }), 40); } });
  t.w.document.activeElement = t.w.document.activeElement ?? null;
  await after(100);
  assert.ok(t.log.includes("focus:composer"));
});

test("крадіжка перед новою сторінкою — ще попередньої: нову не винять", async () => {
  const t = typing({ page: anchor, timers: still });
  await t.w.api.take(ARGS, 2000);
  let once = true;
  stolenBefore(t, (el) => once && el.src.includes("shot-room") && !(once = false));
  assert.deepEqual(await t.w.api.take(other, 2000), { miss: "anchor" });
});

test("таймер прибраної сторінки не знімає сторожу з наступної", async () => {
  let late = false;
  const t = typing({ page: (el, m, say) => (late ? setTimeout(t.steal, TAIL_MS + 150) : anchor(el, m, say)) });
  await t.w.api.take(ARGS, 2000);
  late = true;
  assert.deepEqual(await t.w.api.take(other, 2000), { miss: "focus" });
});

test("по 500 мс прибрану сторінку останній погляд ще винить, а пізніша крадіжка — вже ні", async () => {
  const counted = async (at) => {
    const t = typing({ page: anchor, timers: still });
    for (let i = 0; i < 2; i += 1) {
      await t.w.api.take(ARGS, 2000);
      if (at === "tail") { await after(TAIL_MS - 100); t.steal(); await after(200); } else await after(TAIL_MS + 100);
    }
    return t;
  };
  const inside = await counted("tail");
  assert.deepEqual(await inside.w.api.take(ARGS, 2000), { miss: "focus" });
  let grab = false;
  const t = typing({ page: anchor, room: (el, m, say) => { if (grab) t.steal(); setTimeout(() => say(el, { dc: "filled", nonce: m.nonce, ok: true }), 40); } });
  for (let i = 0; i < 2; i += 1) {
    grab = false;
    await t.w.api.take(ARGS, 2000);
    await after(TAIL_MS + 200);
    grab = true;
    await t.w.api.take(other, 2000);
    await after(TAIL_MS + 200);
  }
  grab = false;
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "anchor" });
});

test("одна сторінка відповідає раз: `pagehide` спійманого кадру другим здогадом не рахується", async () => {
  let grab = true;
  const t = typing({ page: (el, m, say) => {
    if (!grab) return anchor(el, m, say);
    el.remove = ((gone) => () => { gone.call(el); t.steal(); })(el.remove);
    t.steal();
  } });
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "focus" });
  await after(100);
  grab = false;
  assert.deepEqual(await t.w.api.take(ARGS, 2000), { miss: "anchor" });
});

test("тримач: одна порожня рамка іншого імені в закритому тіньовому корені — від старту оболонки й попри картинку, крадіжку й стирання", async () => {
  let grab = false;
  const w = world({ page: (el, m, say) => { if (grab) w.document.activeElement = w.holders[0]; else say(el, { dc: "miss", code: "anchor", nonce: m.nonce }); } });
  assert.deepEqual([w.holders.length, w.frames.length], [1, 0]);
  const [host] = w.holders;
  assert.deepEqual([host.tag, host.mode, host.src, host.kids.length], ["div", "closed", undefined, 1]);
  assert.deepEqual([host.attrs.inert, host.attrs["aria-hidden"], host.dataset.turnHold, host.dataset.turnShot], ["", "true", "", undefined]);
  assert.match(host.style.cssText, /opacity\(0\)/);
  const [frame] = host.kids;
  assert.deepEqual([frame.tag, frame.src, frame.name, frame.dataset], ["iframe", "http://127.0.0.1:8766/app/shot-hold.html", undefined, {}]);
  assert.deepEqual([frame.attrs.sandbox, frame.attrs.inert, frame.tabIndex], ["allow-scripts allow-same-origin", "", -1]);
  await w.api.take(ARGS, 2000);
  grab = true;
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  assert.deepEqual([w.holders.length, host.kids.length, host.gone, frame.gone], [1, 1, undefined, undefined]);
});

test("друге завантаження рамки тримача — її кудись перевели: геть, і на її місце свіжа", () => {
  const w = world();
  const [host] = w.holders;
  const [first] = host.kids;
  first.fire("load");
  assert.deepEqual([host.kids.length, first.gone], [1, undefined]);
  first.fire("load");
  assert.deepEqual([host.kids.length, first.gone], [2, true]);
  const fresh = host.kids[1];
  assert.deepEqual([fresh.src, fresh.gone], [first.src, undefined]);
  fresh.fire("load");
  assert.equal(host.kids.length, 2);
});

test("свіжих рамок тримача після другого завантаження — щонайбільше три, далі жодної", () => {
  const w = world();
  const [host] = w.holders;
  for (let i = 0; i < 6; i++) { const frame = host.kids.at(-1); if (frame.gone) break; frame.fire("load"); frame.fire("load"); }
  assert.deepEqual([host.kids.length, host.kids.map((f) => f.gone)], [4, [true, true, true, true]]);
});

test("не під `localhost` тримача нема", () => {
  for (const host of ["127.0.0.1", "example.com"]) assert.equal(world({ host }).holders.length, 0, host);
  assert.deepEqual(Object.keys(world().api).sort(), ["can", "take"]);
});

test("фокус у тримачі — крадіжка, як у будь-якій прихованій рамці; слухачів він не дістає", () => {
  const d = desk();
  Object.assign(d.hidden, { dataset: { turnHold: "" }, contentDocument: d.doc() });
  d.start();
  assert.equal(d.hidden.contentDocument.defaultView.on.keydown, undefined);
  d.to(d.composer);
  d.to(d.hidden);
  assert.deepEqual(d.certain, [true]);
});
