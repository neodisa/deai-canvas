/* Тултіп ДС іде за своїм елементом (B1, ревʼю): видима підказка переписується й ставиться знову, коли змінився `data-tip` чи `data-tip-kbd`; ховається, коли
   елемент зник із документа чи втратив текст; спостерігач один на монтування і живе лише поки плашку видно. Підробка документа — лише те, чого торкається
   `mountTooltips` (плашка, поповер, спостерігач, слухачі). Справжній браузер — живий `island-b1`. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mountTooltips, TIP_SELECTOR } from "../app/ds-tooltip.js";

function setup() {
  const handlers = {}, timers = [];
  class MO {
    static all = [];
    constructor(cb) { this.cb = cb; this.watch = []; this.live = false; MO.all.push(this); }
    observe(target, opts) { this.watch.push([target, opts]); this.live = true; }
    disconnect() { this.live = false; this.watch = []; }
  }
  const tip = { open: false, nodes: [], style: {}, offsetWidth: 80, offsetHeight: 20, painted: 0, setAttribute() {}, remove() {},
    matches(s) { return s === ":popover-open" && this.open; }, showPopover() { this.open = true; }, hidePopover() { this.open = false; },
    replaceChildren(...n) { this.nodes = n; this.painted += 1; } };
  const box = { n: 0, html: "", set innerHTML(v) { this.n += 1; this.html = v; }, get firstElementChild() { return this.n === 1 ? tip : { childNodes: [this.html] }; } };
  const doc = { nodeType: 9, body: { append() {} }, createElement: () => box,
    addEventListener: (t, f) => { handlers[t] = f; },  removeEventListener() {},
    defaultView: { MutationObserver: MO, innerWidth: 1000, innerHeight: 800, performance: { now: () => 0 } } };
  tip.ownerDocument = doc;
  const root = { ...doc, nodeType: 9, addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener() {} };
  root.ownerDocument = doc;
  const env = { now: () => 0, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; } };
  const api = mountTooltips(doc, env);
  const mk = (attrs) => {
    const el = { attrs: { ...attrs }, isConnected: true, getAttribute(n) { return this.attrs[n] ?? null; }, hasAttribute(n) { return n in this.attrs; }, closest: () => el,
      getBoundingClientRect: () => ({ left: 400, right: 440, top: 700, bottom: 730, width: 40, height: 30 }), contains: () => false };
    return el;
  };
  const hover = (el) => { handlers.pointerover({ target: { closest: (sel) => (sel === TIP_SELECTOR ? el : null) } }); timers.filter((t) => !t.dead && !t.ran).forEach((t) => { t.ran = true; t.fn(); }); };
  return { tip, MO, mk, hover, api, handlers, timers, mutate: (records) => MO.all.at(-1).cb(records) };
}

test("зміна data-tip і data-tip-kbd видимого елемента: текст і клавіша переписуються, плашка ставиться знову (без нової затримки)", () => {
  const s = setup(), el = s.mk({ "data-tip": "Comments", "data-tip-kbd": "C" });
  s.hover(el);
  assert.equal(s.tip.open, true);
  assert.match(s.tip.nodes.join(""), /Comments.*C/);
  const painted = s.tip.painted;
  el.attrs["data-tip"] = "Notes"; el.attrs["data-tip-kbd"] = "N";
  s.mutate([{ type: "attributes", target: el }]);
  assert.equal(s.tip.open, true, "не блимнула");
  assert.equal(s.tip.painted, painted + 1);
  assert.match(s.tip.nodes.join(""), /Notes.*N/);
  assert.equal(s.tip.nodes.join("").includes("Comments"), false);
});

test("атрибути, що не належать поточному елементу, і власні зміни плашки підказку не переписують і не зациклюють", () => {
  const s = setup(), el = s.mk({ "data-tip": "A" }), other = s.mk({ "data-tip": "B" });
  s.hover(el);
  const painted = s.tip.painted;
  s.mutate([{ type: "attributes", target: other }, { type: "childList", target: s.tip }]);
  assert.equal(s.tip.painted, painted);
  assert.equal(s.tip.open, true);
});

test("елемент зник із документа або втратив текст: підказка ховається, спостерігач відключено", () => {
  for (const how of ["removed", "no-text"]) {
    const s = setup(), el = s.mk({ "data-tip": "A" });
    s.hover(el);
    assert.equal(s.MO.all.at(-1).live, true);
    if (how === "removed") { el.isConnected = false; s.mutate([{ type: "childList", target: {} }]); }
    else { delete el.attrs["data-tip"]; s.mutate([{ type: "attributes", target: el }]); }
    assert.equal(s.tip.open, false, how);
    assert.equal(s.MO.all.at(-1).live, false, how);
  }
});

test("спостерігач один на монтування: повторні показ і ховання його не плодять; стежить за елементом (два атрибути) і за документом (вставки й зняття)", () => {
  const s = setup(), a = s.mk({ "data-tip": "A" }), b = s.mk({ "data-tip": "B" });
  s.hover(a); s.api.hide(); s.hover(b);
  assert.equal(s.MO.all.length, 1);
  const [[target, opts], [, docOpts]] = s.MO.all[0].watch;
  assert.equal(target, b);
  assert.deepEqual(opts, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });
  assert.deepEqual(docOpts, { childList: true, subtree: true });
  s.api.hide();
  assert.equal(s.MO.all[0].live, false, "ховання відключає");
});

test("видима підказка не питає `tipText` (без міряння розкладки) і не ховається за елементом із `data-tip-overflow`, поки той у документі", () => {
  const s = setup(), el = s.mk({ "data-tip-overflow": "", "data-tip": "T" });
  s.hover(el);
  delete el.attrs["data-tip"];
  s.mutate([{ type: "childList", target: {} }]);
  assert.equal(s.tip.open, true, "підказка за обрізанням лишається");
  const src = readFileSync(new URL("../app/ds-tooltip.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("const onMut = "), src.indexOf("const follow = "));
  assert.doesNotMatch(f, /text = /, "жодного `tipText` у спостерігача до зміни атрибута");
});

test("`destroy` знімає видиму підказку й відключає спостерігача; після нього зміни нічого не малюють", () => {
  const s = setup(), el = s.mk({ "data-tip": "A" });
  s.hover(el);
  assert.equal(s.MO.all[0].live, true);
  s.api.destroy();
  assert.equal(s.tip.open, false);
  assert.equal(s.MO.all[0].live, false);
  const painted = s.tip.painted;
  s.mutate([{ type: "attributes", target: el }]);
  assert.equal(s.tip.painted, painted);
});

test("фокус, що прийшов під час відкриття чи закриття меню, не відкриває плашку в ту саму мить: браузер не дає показати поповер посеред показу іншого", () => {
  const s = setup(), a = s.mk({ "data-tip": "A" }), b = s.mk({ "data-tip": "B" });
  s.hover(a);                                                        // плашка видима: наступний показ без затримки
  const painted = s.tip.painted;
  const before = s.timers.length;
  s.handlers.focusin({ target: { closest: (sel) => (sel === TIP_SELECTOR ? b : null), matches: () => true } });
  assert.equal(s.tip.painted, painted, "не синхронно");
  s.timers.slice(before).filter((t) => !t.dead).forEach((t) => t.fn());
  assert.equal(s.tip.painted, painted + 1, "а наступним кроком — так");
});
