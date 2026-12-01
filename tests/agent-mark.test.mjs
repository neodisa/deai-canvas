import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../app/agent-mark.js';

const ALL = ['appear', 'idle', 'scan', 'note', 'work', 'think', 'write', 'search', 'fix', 'draw', 'ask', 'done', 'error', 'off'];

test('модуль імпортується в Node без DOM і нічого не підключає', () => {
  assert.deepEqual(M.MARK_STATES, ['idle', 'ask', 'work', 'done']);
  assert.equal(M.MARK_VARIANT, 'hybrid');
  assert.equal(M.agentMarkVariant(), 'hybrid');
  assert.equal(M.__animState().attached, false);
  assert.equal(M.__animState().listeners, 0);
});

test('agentMark: рядок із розміром і currentColor, для кожного стану', () => {
  for (const s of ALL) {
    const h = M.agentMark(s, 22, 'k-' + s);
    assert.match(h, /<svg/);
    assert.match(h, /width="22"/);
    assert.match(h, /height="22"/);
    assert.match(h, /currentColor/);
    assert.match(h, /data-am="hybrid"/);
    assert.match(h, new RegExp(`data-am-state="${s}"`));
  }
});

test('усі чотири варіанти малюються для всіх станів', () => {
  for (const v of ['hybrid', 'gaze', 'roll', 'frame'])
    for (const s of ALL) assert.match(M.agentMarkConcept(v, s, 18, null), new RegExp(`data-am="${v}"`));
  assert.match(M.agentMarkConcept('nope', 'idle', 18), /data-am="hybrid"/);
});

test('гачки кольору: око, рамка, прозорість рамки, прозорість «вимкнено»', () => {
  const h = M.agentMark('off', 20, 'o');
  assert.match(h, /--am-eye/);
  assert.match(h, /--am-frame\b/);
  assert.match(h, /--am-frame-opacity/);
  assert.match(h, /--am-off-opacity/);
});

test('agentMark: невідомий стан → throw', () => {
  assert.throws(() => M.agentMark('boom', 22, 'k'), /state/i);
  assert.throws(() => M.agentMarkSlot('boom', 22, 'k'), /state/i);
});

test('agentMarkSlot: стабільний слот без SVG', () => {
  const h = M.agentMarkSlot('work', 18, 'card:e1');
  assert.match(h, /data-am-slot/);
  assert.match(h, /data-am-state="work"/);
  assert.match(h, /data-am-size="18"/);
  assert.match(h, /data-am-key="card:e1"/);
  assert.doesNotMatch(h, /<svg/);
  assert.equal(h, M.agentMarkSlot('work', 18, 'card:e1'));
});

test('agentMarkSlot і agentMark екранують key', () => {
  for (const h of [M.agentMarkSlot('idle', 16, 'a"b<c'), M.agentMark('idle', 16, 'a"b<c')]) {
    assert.doesNotMatch(h, /"b<c/);
    assert.match(h, /a&quot;b&lt;c/);
  }
});

test('однакова key — той самий годинник між викликами', () => {
  M.__reset();
  M.__setNow(() => 1000);
  M.agentMark('work', 18, 'same');
  const a = JSON.stringify(M.__clocks());
  M.__setNow(() => 1500);
  M.agentMark('work', 18, 'same');
  assert.equal(JSON.stringify(M.__clocks()), a);
  M.agentMark('ask', 18, 'same');                       // інший стан → новий годинник
  assert.notEqual(JSON.stringify(M.__clocks()), a);
  M.__reset();
});

test('марка без key не лишає годинника', () => {
  M.__reset();
  M.agentMark('work', 18);
  M.agentMark('work', 18, '');
  assert.deepEqual(M.__clocks(), {});
});

test('статичний режим: поза не залежить від часу', () => {
  M.__reset();
  M.__setStill(true);
  M.__setNow(() => 0);
  const a = M.agentMark('work', 20, 's');
  M.__setNow(() => 900);
  const b = M.agentMark('work', 20, 's');
  assert.equal(a, b);
  M.__setStill(false);
  const c = M.agentMark('work', 20, 'moving');
  M.__setNow(() => 1500);
  assert.notEqual(c, M.agentMark('work', 20, 'moving'));
  M.__reset();
});

test('hammer прибрано: виклик малюється як idle (корінь каже idle), слот теж', () => {
  M.__reset();
  const h = M.agentMark('hammer', 22, 'hm');
  assert.match(h, /data-am-state="idle"/);
  assert.match(h, /class="am am-idle"/);
  assert.doesNotMatch(h, /hammer/);
  for (const v of ['hybrid', 'gaze', 'roll', 'frame']) assert.match(M.agentMarkConcept(v, 'hammer', 18, null), /data-am-state="idle"/);
  const sl = M.agentMarkSlot('hammer', 16, 'x');
  assert.match(sl, /data-am-state="idle"/);
  assert.doesNotMatch(sl, /hammer/);
  assert.equal(M.__tracks().hybrid.hammer, undefined);
  M.__reset();
});

const attr = (html, cls, name) => (html.match(new RegExp(`class="${cls}"[^>]*? ${name}="([^"]*)"`)) || [])[1];
const frameOf = (html) => [attr(html, 'aml-hand', 'transform'), attr(html, 'aml-eye', 'transform'), attr(html, 'aml-hand', 'd')].join('|');

test('think, search, fix, draw: свій data-am-state і рух у часі', () => {
  for (const [s, t] of [['think', 700], ['search', 700], ['fix', 300], ['draw', 600], ['ask', 300]]) {
    M.__reset();
    M.__setStill(false);
    M.__setNow(() => 0);
    const a = M.agentMark(s, 22, 'mv-' + s);
    assert.match(a, new RegExp(`data-am-state="${s}"`));
    assert.match(a, new RegExp(`class="am am-${s}"`));
    M.__setNow(() => t);
    const b = M.agentMark(s, 22, 'mv-' + s);
    assert.notEqual(frameOf(a), frameOf(b), s + ' має рухатись');
    assert.ok(M.__tracks().hybrid[s].end > t, s);
  }
  M.__reset();
});

test('кожен із п’яти епізодів — окремий цикл: loop від нуля', () => {
  const T = M.__tracks().hybrid;
  for (const s of ['think', 'write', 'search', 'fix', 'draw', 'work']) assert.equal(T[s].loop, 0, s);
  for (const s of ['ask', 'done', 'error', 'off', 'appear']) assert.equal(T[s].loop < 0 || s === 'ask', true, s);
});

test('work проходить усі п’ять епізодів по черзі: think → write → search → fix → draw', () => {
  const T = M.__tracks().hybrid, GAP = 170, WRITE6 = 1230, TAIL = 300;
  const th = T.think.end - TAIL, se = T.search.end - TAIL, fx = T.fix.end - TAIL, dr = T.draw.end - TAIL;
  const win = {
    think: [0, th], write: [th + GAP, th + GAP + WRITE6],
    search: [th + 2 * GAP + WRITE6, th + 2 * GAP + WRITE6 + se],
    fix: [th + 3 * GAP + WRITE6 + se, th + 3 * GAP + WRITE6 + se + fx],
    draw: [th + 4 * GAP + WRITE6 + se + fx, th + 4 * GAP + WRITE6 + se + fx + dr],
  };
  assert.equal(T.work.end, win.draw[1] + 520);
  // seen: чи є в вікні епізоду хоч `dwell` кадрів із цією позою (проліт під час переходу не рахується)
  const seen = (name, test, dwell = 1) => {
    const [a, b] = win[name];
    let n = 0;
    for (let t = a; t <= b; t += 16) { const p = M.__geomAt('hybrid', 'work', t, 22).p; if (test(p) && ++n >= dwell) return true; }
    return false;
  };
  assert.ok(seen('think', (p) => p.hp > 380 && p.hp < 410 && p.hm === 1, 40), 'think: рука довго лежить на тімені');
  assert.ok(seen('write', (p) => p.hm === 0 && p.hx > 10), 'write: рука в слоті пише');
  assert.ok(seen('search', (p) => p.hp > 440 && p.hw > 6), 'search: козирок над оком');
  assert.ok(seen('fix', (p) => p.hd === -1 && p.hp > 0 && p.hp <= 46 && p.hm === 1), 'fix: стирає під рамкою');
  assert.ok(seen('draw', (p) => p.hp > 298 && p.hp < 302), 'draw: лінія вгору лівим боком');
  // між епізодами рука вдома: на початку й наприкінці work — нейтральна поза
  const z = M.__geomAt('hybrid', 'work', 0, 22).p, e = M.__geomAt('hybrid', 'work', T.work.end, 22).p;
  for (const p of [z, e]) assert.deepEqual([p.hp, p.hm, p.hw, p.hf], [0, 0, 0, 0]);
});

/* ---- межі: жодна ділянка жодного треку не виходить за viewBox ---- */
function pathPts(d, steps = 8) {
  const pts = [];
  const re = /([MLCHVZ])([^MLCHVZ]*)/g;
  let m, x = 0, y = 0;
  while ((m = re.exec(d))) {
    const v = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'M' || m[1] === 'L') { x = v[0]; y = v[1]; pts.push([x, y]); }
    else if (m[1] === 'H') { x = v[0]; pts.push([x, y]); }
    else if (m[1] === 'V') { y = v[0]; pts.push([x, y]); }
    else if (m[1] === 'C') {
      for (let i = 0; i < v.length; i += 6) {
        const p0 = [x, y], p1 = [v[i], v[i + 1]], p2 = [v[i + 2], v[i + 3]], p3 = [v[i + 4], v[i + 5]];
        for (let k = 1; k <= steps; k++) {
          const t = k / steps, u = 1 - t;
          pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
        }
        x = p3[0]; y = p3[1];
      }
    }
  }
  return pts;
}
const mat = (str) => str.match(/matrix\(([^)]*)\)/)[1].split(' ').map(Number);
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const ID = [1, 0, 0, 1, 0, 0];
/** Зазор (в одиницях лого) між найдальшою точкою марки і краєм viewBox; < 0 — вихід за межу. */
function margin(v, s, t, size) {
  const { fit, g } = M.__geomAt(v, s, t, size);
  const [vx, vy, vw] = fit.vb.split(' ').map(Number);
  const body = g.body ? g.body : ID;
  const all = [];
  const put = (pts, m) => { for (const p of pts) all.push(apply(body, apply(m, p))); };
  put(pathPts(g.d), ID);
  put(pathPts(g.hd), g.hand);
  const eye = [[109.08, 107], [173.08, 107], [173.08, 149], [109.08, 149]];
  put(eye, g.eye);
  let mn = Infinity;
  for (const [x, y] of all) mn = Math.min(mn, x - vx, y - vy, vx + vw - x, vy + vw - y);
  return mn;
}

test('межі: усі треки всіх варіантів у кроці 16 мс при 14 і 32 px — нічого за viewBox', () => {
  const T = M.__tracks();
  let n = 0, worst = Infinity;
  for (const v of Object.keys(T)) for (const s of Object.keys(T[v])) for (const size of [14, 32]) {
    for (let t = 0; t <= T[v][s].end; t += 16) {
      const m = margin(v, s, t, size);
      worst = Math.min(worst, m); n++;
      assert.ok(m >= -0.001, `${v}/${s} @${t}ms ${size}px: за межею на ${(-m).toFixed(2)}`);
    }
  }
  assert.ok(n > 5000, 'перевірено ' + n);
  assert.ok(worst < Infinity);
});

test('межі: гібрид має viewBox -23 -17 318 318, інші варіанти не мають руки поза слотом', () => {
  assert.match(M.agentMark('idle', 22, null), /viewBox="-23 -17 318 318"/);
  const T = M.__tracks();
  for (const v of ['gaze', 'roll', 'frame']) for (const s of Object.keys(T[v])) for (let t = 0; t <= T[v][s].end; t += 80) {
    const p = M.__geomAt(v, s, t, 22).p;
    assert.deepEqual([p.hp, p.hd, p.hm, p.hw, p.hf, p.ht, p.bs], [0, 0, 0, 0, 0, 0, 1], `${v}/${s}@${t}: рука лишається в слоті`);
  }
});

test('рука гібрида завжди вкорінена в тіло: капсула на рейці перекриває рамку на кожному кроці', () => {
  const T = M.__tracks().hybrid;
  const bbox = (pts) => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
  for (const s of Object.keys(T)) for (let t = 0; t <= T[s].end; t += 16) {
    const { g, p } = M.__geomAt('hybrid', s, t, 22);
    if (p.hm < 1) continue;
    const h = bbox(pathPts(g.hd).map((q) => apply(g.hand, q))), f = bbox(pathPts(g.d));
    const w = Math.min(h[2], f[2]) - Math.max(h[0], f[0]), hh = Math.min(h[3], f[3]) - Math.max(h[1], f[1]);
    assert.ok(w > 5 && hh > 5, `${s}@${t}: рука відірвалась від тіла (${w.toFixed(1)}×${hh.toFixed(1)})`);
  }
});

test('новий стан на тому ж key стартує з пози на екрані (рука і око без стрибка), далі пливе', () => {
  M.__reset();
  M.__setStill(false);
  M.__setNow(() => 1000);
  M.agentMark('think', 22, 'bl');
  M.__setNow(() => 1700);
  const before = M.agentMark('think', 22, 'bl');
  const same = M.agentMark('search', 22, 'bl');            // перехід: той самий момент
  assert.equal(frameOf(same), frameOf(before));
  M.__setNow(() => 1770);
  const mid = M.agentMark('search', 22, 'bl');
  assert.notEqual(frameOf(mid), frameOf(before));
  M.__setNow(() => 1700 + 1000);
  assert.notEqual(frameOf(M.agentMark('search', 22, 'bl')), frameOf(mid));
  M.__reset();
});

test('SVG з рендеру збігається з геометрією трека в той самий момент', () => {
  M.__reset();
  M.__setStill(false);
  for (const s of ['think', 'search', 'fix', 'draw', 'ask']) {
    M.__setNow(() => 0);
    M.agentMark(s, 22, 'geo-' + s);
    M.__setNow(() => 650);
    const h = M.agentMark(s, 22, 'geo-' + s);
    const { g } = M.__geomAt('hybrid', s, 650, 22);
    const fmt = (m) => 'matrix(' + m.map((x, i) => Math.round(x * (i < 4 ? 10000 : 100)) / (i < 4 ? 10000 : 100)).join(' ') + ')';
    assert.equal(attr(h, 'aml-hand', 'transform'), fmt(g.hand), s);
    assert.equal(attr(h, 'aml-eye', 'transform'), fmt(g.eye), s);
  }
  M.__reset();
});

/* ---- підрахунок таймерів, rAF і слухачів на заглушках ---- */
function fakes() {
  const saved = {};
  const G = globalThis;
  for (const k of ['document', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'matchMedia'])
    saved[k] = Object.getOwnPropertyDescriptor(G, k);
  let id = 1;
  const rafs = new Map(), tos = new Map(), docL = new Map(), mqL = new Map();
  const c = { docAdd: 0, docRem: 0, mqAdd: 0, mqRem: 0 };
  const marks = [];
  const setG = (k, v) => Object.defineProperty(G, k, { value: v, configurable: true, writable: true });
  const mqObj = {
    matches: false,
    addEventListener(t, f) { c.mqAdd++; mqL.set(f, t); },
    removeEventListener(t, f) { c.mqRem++; mqL.delete(f); },
  };
  const doc = {
    hidden: false,
    documentElement: { hasAttribute: () => false },
    addEventListener(t, f) { c.docAdd++; docL.set(f, t); },
    removeEventListener(t, f) { c.docRem++; docL.delete(f); },
    getElementsByClassName: () => marks,
    querySelectorAll: (sel) => (sel === '.am' ? marks.slice() : []),
  };
  setG('document', doc);
  setG('requestAnimationFrame', (f) => { const i = id++; rafs.set(i, f); return i; });
  setG('cancelAnimationFrame', (i) => { rafs.delete(i); });
  setG('setTimeout', (f) => { const i = id++; tos.set(i, f); return i; });
  setG('clearTimeout', (i) => { tos.delete(i); });
  setG('matchMedia', () => mqObj);
  const part = () => { const a = {}; return { getAttribute: (k) => a[k] ?? null, setAttribute: (k, v) => { a[k] = v; } }; };
  const mkMark = (html) => {
    const at = {};
    for (const m of html.matchAll(/ (data-am[\w-]*)="([^"]*)"/g)) at[m[1]] = m[2];
    const parts = { '.aml-body': part(), '.aml-frame': part(), '.aml-hand': part(), '.aml-eye': part() };
    return { getAttribute: (k) => at[k] ?? null, hasAttribute: (k) => k in at, querySelector: (s) => parts[s] };
  };
  const slot = (state, size, key) => {
    const at = { 'data-am-slot': '', 'data-am-state': state, 'data-am-size': String(size) };
    if (key) at['data-am-key'] = key;
    const s = {
      mark: null, writes: 0,
      getAttribute: (k) => at[k] ?? null,
      setAttribute: (k, v) => { at[k] = String(v); },
      removeAttribute: (k) => { delete at[k]; },
      set innerHTML(h) {
        s.writes++;
        if (s.mark) { marks.splice(marks.indexOf(s.mark), 1); s.mark = null; }
        if (h) { s.mark = mkMark(h); marks.push(s.mark); }
      },
      get innerHTML() { return s.mark ? 'x' : ''; },
    };
    return s;
  };
  const root = (slots) => ({
    querySelectorAll: (sel) => (sel === '[data-am-slot]' ? slots : sel === '.am' ? slots.filter((s) => s.mark).map((s) => s.mark) : []),
    querySelector: (sel) => (sel === '.am' ? (slots.find((s) => s.mark) || {}).mark || null : null),
    contains: (el) => slots.some((s) => s.mark === el),
  });
  /** Виконує все, що заплановано (rAF і таймери), не більше `n` хвиль. */
  const pump = (n = 10) => {
    for (let i = 0; i < n && (rafs.size || tos.size); i++) {
      const all = [...rafs.values(), ...tos.values()]; rafs.clear(); tos.clear();
      for (const f of all) f();
    }
  };
  const restore = () => {
    for (const k of Object.keys(saved)) {
      if (saved[k]) Object.defineProperty(G, k, saved[k]); else delete G[k];
    }
  };
  return { doc, c, rafs, tos, docL, mqL, marks, slot, root, pump, restore, mqObj };
}
const pending = (f) => f.rafs.size + f.tos.size;

test('нічого не підключається без марок: mountMarks на порожньому корені', () => {
  const f = fakes();
  try {
    M.__reset();
    M.mountMarks(f.root([]));
    assert.equal(M.__animState().attached, false);
    assert.equal(pending(f) + f.c.docAdd + f.c.mqAdd, 0);
  } finally { f.restore(); }
});

test('mountMarks підключає аніматор один раз; dispose знімає все: таймери, rAF, слухачі', () => {
  const f = fakes();
  try {
    M.__reset();
    const s = f.slot('work', 18, 'k1'), root = f.root([s]);
    M.mountMarks(root);
    assert.equal(M.__animState().attached, true);
    assert.equal(f.docL.size, 1);
    assert.equal(f.mqL.size, 1);
    assert.equal(M.__animState().listeners, 2);
    assert.equal(f.rafs.size, 1);
    assert.ok(s.mark);
    M.mountMarks(root);                                           // ідемпотентно
    assert.equal(s.writes, 1);
    assert.equal(f.docL.size + f.mqL.size, 2);
    assert.equal(f.rafs.size, 1);
    f.pump(3);                                                    // кілька кадрів живуть
    assert.ok('k1' in M.__clocks());
    assert.ok(f.rafs.size === 1);
    M.disposeAgentMarks(root);
    assert.equal(M.__animState().attached, false);
    assert.equal(pending(f), 0);
    assert.equal(f.docL.size + f.mqL.size, 0);
    assert.equal(f.c.docAdd, f.c.docRem);
    assert.equal(f.c.mqAdd, f.c.mqRem);
    assert.equal(M.__animState().listeners, 0);
    assert.deepEqual(M.__clocks(), {});
    assert.equal(s.mark, null);
  } finally { f.restore(); }
});

test('марки зникли без dispose: після кількох порожніх тиків аніматор сам зупиняється', () => {
  const f = fakes();
  try {
    M.__reset();
    const s = f.slot('idle', 20, 'k2');
    M.mountMarks(f.root([s]));
    f.pump(2);
    s.innerHTML = '';                                             // слот знято ззовні
    f.pump(20);
    assert.equal(M.__animState().attached, false);
    assert.equal(pending(f), 0);
    assert.equal(f.docL.size + f.mqL.size, 0);
  } finally { f.restore(); }
});

test('статичний режим не крутить rAF, але теж зупиняється, коли марок немає', () => {
  const f = fakes();
  try {
    M.__reset();
    M.__setStill(true);
    const s = f.slot('work', 20, 'k3');
    M.mountMarks(f.root([s]));
    f.pump(1);                                                    // перший тик промальовує нерухому позу
    assert.equal(f.rafs.size, 0);
    assert.equal(f.tos.size, 1);
    s.innerHTML = '';
    f.pump(20);
    assert.equal(M.__animState().attached, false);
    assert.equal(pending(f), 0);
  } finally { f.restore(); M.__reset(); }
});

test('вкладка прихована: нічого не заплановано; повернулась — кадри йдуть', () => {
  const f = fakes();
  try {
    M.__reset();
    const s = f.slot('work', 20, 'k4');
    M.mountMarks(f.root([s]));
    f.doc.hidden = true;
    [...f.docL.keys()][0]();
    assert.equal(pending(f), 0);
    f.doc.hidden = false;
    [...f.docL.keys()][0]();
    assert.equal(f.rafs.size, 1);
    M.disposeAgentMarks(f.root([s]));
    assert.equal(pending(f) + f.docL.size + f.mqL.size, 0);
  } finally { f.restore(); }
});

test('dispose не знімає аніматор, поки в документі є інші марки, і не чіпає їхні годинники', () => {
  const f = fakes();
  try {
    M.__reset();
    const a = f.slot('work', 18, 'ka'), b = f.slot('work', 18, 'kb');
    M.mountMarks(f.root([a])); M.mountMarks(f.root([b]));
    M.disposeAgentMarks(f.root([a]));
    assert.equal(M.__animState().attached, true);
    assert.deepEqual(Object.keys(M.__clocks()), ['kb']);
    M.disposeAgentMarks(f.root([b]));
    assert.equal(M.__animState().attached, false);
    assert.deepEqual(M.__clocks(), {});
  } finally { f.restore(); }
});

test('після dispose аніматор підключається знову без накопичення слухачів', () => {
  const f = fakes();
  try {
    M.__reset();
    for (let i = 0; i < 3; i++) {
      const s = f.slot('ask', 18, 'again'), r = f.root([s]);
      M.mountMarks(r);
      assert.equal(f.docL.size + f.mqL.size, 2);
      M.disposeAgentMarks(r);
      assert.equal(f.docL.size + f.mqL.size, 0);
    }
    assert.equal(f.c.docAdd, 3);
    assert.equal(f.c.docRem, 3);
  } finally { f.restore(); }
});

test('слот із вигаданим станом (написаний руками) монтується як idle, не падає', () => {
  const f = fakes();
  try {
    M.__reset();
    const s = f.slot('nonsense', 18, 'kx');
    M.mountMarks(f.root([s]));
    assert.ok(s.mark);
    M.disposeAgentMarks(f.root([s]));
  } finally { f.restore(); }
});

test('перший рендер уже поважає prefers-reduced-motion (до підключення аніматора)', () => {
  const f = fakes();
  try {
    M.__reset();
    f.mqObj.matches = true;
    M.__setNow(() => 0);
    const a = M.agentMark('work', 20, 'rm');
    M.__setNow(() => 900);
    const b = M.agentMark('work', 20, 'rm2');
    f.mqObj.matches = false;
    M.__setNow(() => 0);
    const moving = M.agentMark('work', 20, 'rm3');
    assert.notEqual(a.replace(/data-am-key="[^"]*"/, ''), moving.replace(/data-am-key="[^"]*"/, ''));
    assert.equal(a.replace(/data-am-key="[^"]*"/, ''), b.replace(/data-am-key="[^"]*"/, ''));
    assert.equal(f.c.mqAdd, 0);                              // читання без підписки
    assert.equal(M.__animState().attached, false);
  } finally { f.restore(); M.__reset(); }
});
