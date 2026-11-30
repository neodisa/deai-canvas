// flow-2g1u Т-Г1u.4: чиста частина UI панелі дій «Флоу».
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMPACT_BELOW, isCompact, tabAction, installTabBridge } from "../app/flow-edit-ui.js";

test("isCompact: екранна ширина вузла < 300 px — компактна панель; невідома ширина — ні", () => {
  assert.equal(COMPACT_BELOW, 300);
  assert.equal(isCompact(120), true);
  assert.equal(isCompact(299.9), true);
  assert.equal(isCompact(300), false);
  assert.equal(isCompact(null), false);
  assert.equal(isCompact(undefined), false);
});

test("flow-edit.js справді викликає isCompact у refreshPanel (вихідний гейт)", () => {
  const src = readFileSync(new URL("../app/flow-edit.js", import.meta.url), "utf8");
  assert.ok(src.includes('classList.toggle("compact", isCompact('));
  assert.ok(src.includes('import { installTabBridge, isCompact } from "./flow-edit-ui.js";'));
});

const ev = (o = {}) => ({ key: "Tab", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, preventDefault() { this.pd = true; }, stopPropagation() { this.sp = true; }, stopImmediatePropagation() { this.sip = true; }, ...o });
test("tabAction: Tab при наявній панелі, фокус поза полем і поза панеллю → enter", () => {
  assert.equal(tabAction(ev(), { hasPanel: true, typing: false, inPanel: false }), "enter");
});
test("tabAction: без панелі, у полі, з модифікаторами, Shift+Tab, IME — null", () => {
  for (const [e, s] of [[ev(), { hasPanel: false, typing: false, inPanel: false }], [ev(), { hasPanel: true, typing: true, inPanel: false }],
    [ev({ shiftKey: true }), { hasPanel: true, typing: false, inPanel: false }], [ev({ metaKey: true }), { hasPanel: true, typing: false, inPanel: false }],
    [ev({ isComposing: true }), { hasPanel: true, typing: false, inPanel: false }], [ev(), { hasPanel: true, typing: false, inPanel: true }]]) assert.equal(tabAction(e, s), null);
});
test("tabAction: Esc лише з панелі → leave", () => {
  assert.equal(tabAction(ev({ key: "Escape" }), { hasPanel: true, typing: false, inPanel: true }), "leave");
  assert.equal(tabAction(ev({ key: "Escape" }), { hasPanel: true, typing: false, inPanel: false }), null);
});
function stubDoc() {
  return { listeners: [], removed: [], activeElement: null,
    addEventListener(t, f, c) { this.listeners.push([t, f, c]); }, removeEventListener(t, f, c) { this.removed.push([t, f, c]); } };
}
test("installTabBridge: слухач keydown у фазі захоплення; Tab фокусує першу кнопку; закриті запобіжники — нічого; зняття знімає той самий слухач", () => {
  const doc = stubDoc(), btn = { focused: false, focus() { this.focused = true; doc.activeElement = this; } };
  let menu = null;                                                  // відкрите меню «Анатомія»/«Ще» — дитина панелі
  const panel = { el: { contains: (n) => n === btn, querySelector: (sel) => (sel === ".fv-act-menu" ? menu : btn) } };
  let dead = false, keys = true, off = false;
  const unsub = installTabBridge({ getPanel: () => panel, isDead: () => dead, canKeys: () => keys, typing: () => false, offCanvas: () => off, doc });
  assert.equal(doc.listeners.length, 1);
  assert.deepEqual([doc.listeners[0][0], doc.listeners[0][2]], ["keydown", true]);
  const fire = (e) => doc.listeners[0][1](e);
  const e1 = ev(); fire(e1); assert.ok(btn.focused && e1.pd, "Tab → кнопка + preventDefault");
  btn.focused = false; keys = false; const e2 = ev(); fire(e2); assert.ok(!btn.focused && !e2.pd, "ключі вимкнені оболонкою");
  keys = true; dead = true; fire(ev()); assert.ok(!btn.focused, "знищено");
  dead = false; off = true; fire(ev()); assert.ok(!btn.focused, "фокус поза полотном");
  off = false; doc.activeElement = btn; let blurred = false; btn.blur = () => { blurred = true; };
  const e3 = ev({ key: "Escape" }); fire(e3); assert.ok(blurred && e3.pd && e3.sp && e3.sip, "Esc із панелі: blur + глушимо далі");
  menu = {}; btn.blur = () => { blurred = true; }; blurred = false; const e4 = ev({ key: "Escape" }); fire(e4);
  assert.ok(!blurred && !e4.pd && !e4.sp && !e4.sip, "Esc при відкритому меню панелі — не наш: меню закриває себе само, виділення й фокус лишаються");
  unsub();
  assert.deepEqual(doc.removed, [["keydown", doc.listeners[0][1], true]], "зняття — той самий слухач і фаза");
});
test("installTabBridge: Tab без доступної кнопки не глушиться; перша кнопка disabled — фокус на другій", () => {
  const mk = (buttons) => {
    const doc = stubDoc();
    const els = buttons.map((dis) => ({ dis, focus() { if (!this.dis) doc.activeElement = this; } }));
    const panel = { el: { contains: () => false, querySelector: (sel) => (sel === "button:not([disabled])" ? els.find((b) => !b.dis) || null : els[0] || null) } };
    installTabBridge({ getPanel: () => panel, isDead: () => false, canKeys: () => true, typing: () => false, offCanvas: () => false, doc });
    return { doc, els, fire: (e) => doc.listeners[0][1](e) };
  };
  const a = mk([]); const e1 = ev(); a.fire(e1); assert.ok(!e1.pd, "панель без кнопок: Tab не глушимо");
  const b = mk([true]); const e2 = ev(); b.fire(e2); assert.ok(!e2.pd, "лише disabled-кнопка: Tab не глушимо");
  const c = mk([true, false]); const e3 = ev(); c.fire(e3); assert.ok(e3.pd && c.doc.activeElement === c.els[1], "перша disabled, друга активна → фокус на другій + preventDefault");
});
test("flow-edit.js викликає installTabBridge і знімає міст у destroy (вихідний гейт)", () => {
  const src = readFileSync(new URL("../app/flow-edit.js", import.meta.url), "utf8");
  assert.ok(src.includes("const offTabBridge = installTabBridge("));
  assert.ok(src.includes("offTabBridge();"));
});
