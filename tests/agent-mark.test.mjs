import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../app/agent-mark.js';

const ALL = ['appear', 'idle', 'scan', 'note', 'work', 'hammer', 'write', 'ask', 'done', 'error', 'off'];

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
