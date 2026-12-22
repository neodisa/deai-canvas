/* Підробка острівця для `setIslandTop` (node, без браузера): рівно те, чого торкається функція, — діти, атрибути, `animate`, розміри, `getComputedStyle`,
   таймери. Розкладка — функція від стану: з секцією (`data-top` і секція не сховано) — велика рамка й місця дітей, без — мала. */
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
export const SMALL = { island: rect(100, 500, 480, 536), agent: rect(108, 502, 300, 534), tools: rect(330, 502, 470, 534) };
export const BIG = { island: rect(10, 400, 570, 536), agent: rect(132, 502, 324, 534), tools: rect(354, 502, 494, 534) };

class Anim {
  constructor(el, frames, opts) {
    this.el = el; this.frames = frames; this.opts = opts; this.playState = "running";
    this.finished = new Promise((res, rej) => { this.res = res; this.rej = rej; });
    this.finished.catch(() => {});
  }
  finish() { if (this.playState === "running") { this.playState = "finished"; this.res(this); } }
  cancel() { if (this.playState !== "idle") { const was = this.playState; this.playState = "idle"; if (was === "running") this.rej(Object.assign(new Error("cancelled"), { name: "AbortError" })); } }
}

class El {
  constructor(doc, cls = "", layout = null) {
    this.ownerDocument = doc; this.className = cls; this.layout = layout; this.attrs = new Map(); this.children = []; this.parent = null;
    this.style = { display: "" }; this.anims = []; this.html = ""; this.computed = {}; this.puts = 0;
  }
  get isTop() { return this.className === "ds-island__top"; }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  querySelector(sel) {
    const m = /^:scope > \.(\S+)$/.exec(sel);
    if (!m) throw new Error(`fake: селектор ${sel}`);
    return this.children.find((c) => c.className === m[1]) ?? null;
  }
  prepend(el) { el.parent = this; this.children.unshift(el); }
  append(el) { el.parent = this; this.children.push(el); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  replaceChildren(...nodes) { this.html = ""; this.nodes = nodes; this.puts += 1; }
  get childNodes() { return this.nodes ?? []; }
  get firstChild() { return this.nodes?.[0] ?? null; }
  set innerHTML(v) { this.html = String(v); this.nodes = []; this.puts += 1; }
  get innerHTML() { return this.html; }
  contains(el) { return el === this || this.children.some((c) => c.contains(el)) || (this.nodes ?? []).some((n) => n === el); }
  focus() { this.ownerDocument.activeElement = this; }
  animate(frames, opts) {
    const d = this.ownerDocument;
    if (d.throwAt !== undefined && d.calls++ === d.throwAt) throw new TypeError("bad keyframes");   // `throwAt` — номер виклику `animate`, що кидає (за всіма вузлами разом)
    const a = new Anim(this, frames, opts); this.anims.push(a); this.ownerDocument.all.push(a); return a; }
  getBoundingClientRect() { return this.layout ? this.layout(this) : rect(0, 0, 0, 0); }
}

/** @returns {{ island, row, agent, tools, doc, env, anims, tick, big }} */
export function fakeIsland({ hidden = false, move = 1, scale = 1 } = {}) {
  const timers = [];
  const doc = { hidden, activeElement: null, all: [], calls: 0, throwAt: undefined, defaultView: null, createElement: () => new El(doc, "") };   // секцію не міряють — розкладки їй не треба
  let island;
  const big = () => island.attrs.has("data-top") && !(island.children.find((c) => c.isTop)?.style.display === "none");
  const pick = (name) => () => (big() ? BIG[name] : SMALL[name]);
  island = new El(doc, "ds-island", () => (big() ? BIG.island : SMALL.island));
  const row = new El(doc, "ds-island__row", () => (big() ? BIG.island : SMALL.island));
  const agent = new El(doc, "ds-island__agent", pick("agent"));
  const tools = new El(doc, "ds-island__tools", pick("tools"));
  island.append(row); row.append(agent); row.append(tools);
  island.parentElement = { style: { filter: "" } };           // обгортка острівця (`.island` в оболонці): на час маски її `filter` малює тінь
  doc.defaultView = {
    getComputedStyle: (el) => ({ clipPath: el.computed.clipPath ?? "none", opacity: el.computed.opacity ?? "1", getPropertyValue: (n) => (n === "--_r" ? " 18px " : "") }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; },
  };
  const env = { document: doc, scale, move, matchMedia: () => ({ matches: false }), setTimeout: doc.defaultView.setTimeout, clearTimeout: doc.defaultView.clearTimeout };
  const tick = () => { for (const t of timers) if (!t.dead && !t.ran) { t.ran = true; t.fn(); } };
  return { island, row, agent, tools, doc, env, anims: () => doc.all, tick, timers };
}
