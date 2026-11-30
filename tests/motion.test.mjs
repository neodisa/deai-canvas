/* `app/motion.js` (Visual v2, крок 0): таблиці збігаються з `tokens.css`, криві рахуються як у CSS, помічники
   поважають reduced motion і не гублять помилок. Середовище — підробки, без браузера. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DURATIONS, CURVES, duration, bezier, EASE, cssCurve, canMove, swap, tween, flip } from "../app/motion.js";

const TOKENS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app", "tokens.css"), "utf8");

const reduced = (on) => ({ matchMedia: (q) => ({ matches: on && q === "(prefers-reduced-motion: reduce)" }) });

function fakeFrames() {
  const queue = [];
  return {
    raf: (cb) => { queue.push(cb); return queue.length; },
    caf: (id) => { queue[id - 1] = null; },
    run(now) { const cbs = queue.splice(0); for (const cb of cbs) cb?.(now); },
    get pending() { return queue.filter(Boolean).length; },
  };
}

test("тривалості збігаються з `--ds-d-1…4` у tokens.css", () => {
  for (const n of [1, 2, 3, 4]) {
    const m = TOKENS.match(new RegExp(`--ds-d-${n}:calc\\((\\d+)ms\\*var\\(--ds-motion\\)\\)`));
    assert.ok(m, `немає --ds-d-${n}`);
    assert.equal(DURATIONS[n], Number(m[1]), `--ds-d-${n}`);
  }
});

test("криві збігаються з `--ds-ease-*` у tokens.css", () => {
  const css = { out: "--ds-ease-out", inOut: "--ds-ease-in-out", in: "--ds-ease-in" };
  for (const [k, name] of Object.entries(css)) {
    const m = TOKENS.match(new RegExp(`${name}:cubic-bezier\\(([^)]+)\\)`));
    assert.ok(m, `немає ${name}`);
    assert.deepEqual(m[1].split(",").map(Number), [...CURVES[k]], name);
    assert.equal(cssCurve(k), `cubic-bezier(${CURVES[k].join(",")})`);
  }
});

test("duration: множник часу і межі кроків", () => {
  assert.equal(duration(2), 160);
  assert.equal(duration(3, 4), 960);
  assert.throws(() => duration(0), RangeError);
  assert.throws(() => duration(5), RangeError);
  assert.throws(() => duration(1.5), RangeError);
});

test("bezier рахує як CSS: кінці, лінійна, стандартна `ease`, характер наших кривих", () => {
  const lin = bezier([0, 0, 1, 1]);
  for (const t of [0, 0.25, 0.5, 0.9, 1]) assert.ok(Math.abs(lin(t) - t) < 1e-6, `linear(${t})`);
  assert.ok(Math.abs(bezier([0.25, 0.1, 0.25, 1])(0.5) - 0.8024) < 1e-3, "CSS ease(0.5) ≈ 0.8024");
  assert.equal(EASE.out(0), 0);
  assert.equal(EASE.out(1), 1);
  assert.ok(EASE.out(0.5) > 0.5, "out — швидкий початок");
  assert.ok(EASE.in(0.5) < 0.5, "in — повільний початок");
  let prev = 0;
  for (let t = 0.05; t <= 1; t += 0.05) { const v = EASE.inOut(t); assert.ok(v >= prev - 1e-9, "монотонна"); prev = v; }
});

test("canMove: reduced motion вимикає переміщення; без matchMedia — рух дозволено", () => {
  assert.equal(canMove(reduced(true)), false);
  assert.equal(canMove(reduced(false)), true);
  assert.equal(canMove({}), true);
});

test("swap без View Transitions: зміна одразу, Promise виконаний; помилка зміни — відхилений Promise", async () => {
  let done = false;
  await swap(() => { done = true; }, { document: {} });
  assert.equal(done, true);
  await assert.rejects(swap(() => { throw new Error("boom"); }, { document: {} }), /boom/);
});

test("swap з View Transitions: передає зміну браузеру й чекає саме на оновлення DOM", async () => {
  let got = null;
  const doc = {
    startViewTransition(cb) {
      got = cb;
      cb();
      return { updateCallbackDone: Promise.resolve("updated"), finished: Promise.reject(new Error("skipped")) };
    },
  };
  const fn = () => {};
  assert.equal(await swap(fn, { document: doc }), "updated");
  assert.equal(got, fn);
});

test("tween: кадри до кінця, останній — рівно 1; stop зупиняє", () => {
  const f = fakeFrames();
  const seen = [];
  tween(100, (p) => seen.push(p), { ...f, now: () => 0 });
  f.run(50);
  f.run(100);
  assert.equal(seen.length, 2);
  assert.ok(seen[0] > 0.5 && seen[0] < 1, "середина кривою out — більше половини");
  assert.equal(seen[1], 1);
  assert.equal(f.pending, 0);

  const g = fakeFrames();
  const seen2 = [];
  const h = tween(100, (p) => seen2.push(p), { ...g, now: () => 0 });
  g.run(30);
  h.stop();
  g.run(60);
  assert.equal(seen2.length, 1);
});

test("tween без руху: один кадр рівно 1 і жодного rAF", () => {
  const f = fakeFrames();
  const seen = [];
  tween(240, (p) => seen.push(p), { ...f, ...reduced(true), now: () => 0 });
  assert.deepEqual(seen, [1]);
  assert.equal(f.pending, 0);
  tween(0, (p) => seen.push(p), { ...f, now: () => 0 });
  assert.deepEqual(seen, [1, 1]);
});

function fakeEl(boxes) {
  const calls = [];
  let i = 0;
  return {
    calls,
    getBoundingClientRect: () => boxes[Math.min(i++, boxes.length - 1)],
    animate: (frames, opts) => { calls.push({ frames, opts }); return { frames, opts }; },
  };
}

test("flip: анімує зсув від старої рамки, тривалість кроку 2 і крива inOut", () => {
  const el = fakeEl([{ left: 10, top: 20 }, { left: 110, top: 20 }]);
  let mutated = false;
  const a = flip(el, () => { mutated = true; }, { scale: 1 });
  assert.equal(mutated, true);
  assert.ok(a);
  assert.deepEqual(el.calls[0].frames, [{ transform: "translate(-100px,0px)" }, { transform: "none" }]);
  assert.equal(el.calls[0].opts.duration, 160);
  assert.equal(el.calls[0].opts.easing, "cubic-bezier(0.6,0,0.2,1)");
});

test("flip: без руху або без зсуву — лише зміна, без анімації", () => {
  const still = fakeEl([{ left: 5, top: 5 }, { left: 5, top: 5 }]);
  assert.equal(flip(still, () => {}, {}), null);
  assert.equal(still.calls.length, 0);
  const rm = fakeEl([{ left: 0, top: 0 }, { left: 40, top: 0 }]);
  assert.equal(flip(rm, () => {}, reduced(true)), null);
  assert.equal(rm.calls.length, 0);
});

/* ───── 1c: множники руху з CSS (спека компонентів, 5.1 М12) ───── */
import { cssMotion, browserEnv } from "../app/motion.js";

/** Вікно-підробка: `getComputedStyle(<html>)` віддає `vars` (як браузер — рядком, інколи з пробілом попереду). */
function fakeWin(vars) {
  const root = {};
  const doc = { documentElement: root };
  root.ownerDocument = doc;
  const win = {
    document: doc,
    performance: { now: () => 0 },
    getComputedStyle: (el) => ({ getPropertyValue: (name) => (el === root ? String(vars[name] ?? "") : "") }),
  };
  doc.defaultView = win;
  return win;
}

test("cssMotion: `--ds-motion` і `--ds-move` з обчислених стилів; нема значення чи елемента — 1", () => {
  assert.deepEqual(cssMotion(fakeWin({ "--ds-motion": " 4", "--ds-move": " 0" }).document.documentElement), { scale: 4, move: 0 });
  assert.deepEqual(cssMotion(fakeWin({}).document.documentElement), { scale: 1, move: 1 });
  assert.deepEqual(cssMotion(null), { scale: 1, move: 1 });
});

test("browserEnv: scale і move читаються з CSS щоразу — «×4» і «без переміщень» вітрини діють і на JS", () => {
  const vars = { "--ds-motion": "1", "--ds-move": "1" };
  const env = browserEnv(fakeWin(vars));
  assert.equal(env.scale, 1);
  assert.equal(canMove(env), true);
  vars["--ds-motion"] = "4";
  vars["--ds-move"] = "0";
  assert.equal(env.scale, 4);
  assert.equal(env.move, 0);
  assert.equal(canMove(env), false, "--ds-move: 0 вимикає переміщення й без matchMedia");
});

test("canMove: `move: 0` у середовищі вимикає рух; matchMedia лишається запасним шляхом", () => {
  assert.equal(canMove({ move: 0 }), false);
  assert.equal(canMove({ move: 1 }), true);
  assert.equal(canMove({ move: 1, ...reduced(true) }), false);
});

/* ───── 2a: FLIP за ключем (спека компонентів, 5.5) ───── */
import { flipKeyed } from "../app/motion.js";

/** Підроблений контейнер: елементи з ключем `data-k`, рамки до і після `mutate`, записані виклики `animate`. */
function fakeList(before, after) {
  const make = (key, box) => {
    const el = {
      box, calls: [], anims: [],
      getAttribute: (name) => (name === "data-k" ? key : null),
      getBoundingClientRect: () => el.box,
      getAnimations: () => el.anims,
      animate(frames, opts) { const a = { frames, opts, id: opts.id, cancelled: false, cancel() { a.cancelled = true; } }; el.calls.push(a); return a; },
    };
    return el;
  };
  let els = Object.entries(before).map(([k, box]) => make(k, box));
  const root = { querySelectorAll: (sel) => { assert.equal(sel, "[data-k]"); return els; } };
  const mutate = () => {
    els = Object.entries(after).map(([k, box]) => els.find((e) => e.getAttribute("data-k") === k) ?? make(k, box));
    for (const e of els) e.box = after[e.getAttribute("data-k")];
  };
  return { root, mutate, get: (k) => els.find((e) => e.getAttribute("data-k") === k) };
}

test("flipKeyed: переміщені доїжджають зі старого місця, нові проявляються; крок і крива з опцій", () => {
  const l = fakeList({ a: { left: 0, top: 0 }, b: { left: 100, top: 0 } }, { a: { left: 0, top: 0 }, b: { left: 140, top: 0 }, c: { left: 100, top: 0 } });
  const out = flipKeyed(l.root, "data-k", l.mutate, { scale: 2 });
  assert.equal(out.length, 2);
  assert.equal(l.get("a").calls.length, 0, "на місці — без анімації");
  assert.deepEqual(l.get("b").calls[0].frames, [{ transform: "translate(-40px,0px)" }, { transform: "none" }]);
  assert.deepEqual(l.get("c").calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  for (const k of ["b", "c"]) {
    assert.equal(l.get(k).calls[0].opts.duration, 320, "крок 2 × scale 2");
    assert.equal(l.get(k).calls[0].opts.easing, "cubic-bezier(0.2,0.8,0.2,1)");
    assert.equal(l.get(k).calls[0].opts.id, "ds-flip");
  }
  const m = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 0, top: 60 } });
  flipKeyed(m.root, "data-k", m.mutate, {}, { step: 3, ease: "inOut" });
  assert.equal(m.get("a").calls[0].opts.duration, 240);
  assert.equal(m.get("a").calls[0].opts.easing, "cubic-bezier(0.6,0,0.2,1)");
});

test("flipKeyed: перерваний FLIP знято до зміни — новий веде з видимого місця (М4); чужі анімації не чіпає", () => {
  const l = fakeList({ a: { left: 30, top: 0 } }, { a: { left: 0, top: 0 } });
  const old = { id: "ds-flip", cancelled: false, cancel() { this.cancelled = true; } };
  const other = { id: "x", cancelled: false, cancel() { this.cancelled = true; } };
  l.get("a").anims.push(old, other);
  flipKeyed(l.root, "data-k", l.mutate, {});
  assert.equal(old.cancelled, true);
  assert.equal(other.cancelled, false);
  assert.deepEqual(l.get("a").calls[0].frames[0], { transform: "translate(30px,0px)" });
});

test("flipKeyed: менше руху (М10) — нові лише проявляються, переміщені стрибають; з fadeMoved — стрибок і згасання кроку 1", () => {
  const still = { move: 0 };
  const l = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 50, top: 0 }, b: { left: 0, top: 0 } });
  const out = flipKeyed(l.root, "data-k", l.mutate, still);
  assert.equal(l.get("a").calls.length, 0);
  assert.deepEqual(out.map((a) => a.frames), [[{ opacity: 0 }, { opacity: 1 }]]);
  const f = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 50, top: 0 } });
  flipKeyed(f.root, "data-k", f.mutate, still, { fadeMoved: true });
  assert.deepEqual(f.get("a").calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(f.get("a").calls[0].opts.duration, 100);
});
