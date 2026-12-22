import assert from "node:assert/strict";
import test from "node:test";
import { isTruncated, legacyTarget, mountTooltip, placeTip, tipText } from "../app/tooltip.js";

const el = (o = {}) => ({
  scrollWidth: 0, clientWidth: 0, textContent: "", attrs: {}, classes: [],
  getAttribute(k) { return this.attrs[k] ?? null; },
  matches(sel) { return sel === ".row-name" && this.classes.includes("row-name"); },
  ...o,
});

test("isTruncated: лише коли вміст ширший за видиму частину", () => {
  assert.equal(isTruncated(el({ scrollWidth: 300, clientWidth: 200 })), true);
  assert.equal(isTruncated(el({ scrollWidth: 200, clientWidth: 200 })), false);
  assert.equal(isTruncated(null), false);
});

test("tipText: data-tip — завжди; .row-name — лише обрізана; решта — порожньо", () => {
  assert.equal(tipText(el({ attrs: { "data-tip": "Назад ⌘[" } })), "Назад ⌘[");
  const row = el({ classes: ["row-name"], textContent: "  Довга назва  ", scrollWidth: 300, clientWidth: 100 });
  assert.equal(tipText(row), "Довга назва");
  assert.equal(tipText(el({ classes: ["row-name"], textContent: "Коротка", scrollWidth: 50, clientWidth: 100 })), "");
  assert.equal(tipText(el({ textContent: "x", scrollWidth: 500, clientWidth: 10 })), "", "чужий елемент без data-tip");
  assert.equal(tipText(null), "");
});

test("placeTip: під елементом; притиснута до меж; біля низу — над елементом", () => {
  const base = { w: 200, h: 30, vw: 1000, vh: 800 };
  assert.deepEqual(placeTip({ ...base, rect: { left: 10, top: 20, bottom: 40 } }), { left: 10, top: 46 });
  assert.equal(placeTip({ ...base, rect: { left: 950, top: 20, bottom: 40 } }).left, 792, "правий край: vw - w - 8");
  assert.equal(placeTip({ ...base, rect: { left: -50, top: 20, bottom: 40 } }).left, 8, "лівий край: відступ 8");
  assert.equal(placeTip({ ...base, rect: { left: 10, top: 770, bottom: 790 } }).top, 734, "над елементом: top - 6 - h");
});

test("placeTip з center: плашка по центру елемента, притиснута до меж", () => {
  const base = { w: 60, h: 24, vw: 400, vh: 300 };
  assert.deepEqual(placeTip({ ...base, rect: { left: 100, right: 140, top: 20, bottom: 40 }, center: true }), { left: 90, top: 46 });
  assert.equal(placeTip({ ...base, rect: { left: 0, right: 20, top: 20, bottom: 40 }, center: true }).left, 8);
  assert.equal(placeTip({ ...base, rect: { left: 380, right: 400, top: 20, bottom: 40 }, center: true }).left, 332);
});
test("placeTip без center — як було (лівий край)", () => {
  assert.deepEqual(placeTip({ w: 60, h: 24, vw: 400, vh: 300, rect: { left: 10, right: 50, top: 20, bottom: 40 } }), { left: 10, top: 46 });
});
test("mountTooltip: підказку елемента всередині .island веде ДС (`mountTooltips`), загальна мовчить; поза ним — за лівим краєм", async () => {
  const handlers = {}, tip = { classList: { add() {}, remove() {} }, style: {}, offsetWidth: 60, offsetHeight: 24, setAttribute() {}, textContent: "" };
  const doc = { defaultView: { innerWidth: 800, innerHeight: 600, addEventListener() {} }, body: { appendChild() {} }, createElement: () => tip,
    addEventListener(t, f) { handlers[t] = f; } };
  const mk = (island) => {
    const el = { isConnected: true, getAttribute: () => "Агент", matches: () => false, contains: () => false,
      getBoundingClientRect: () => ({ left: 100, right: 200, top: 500, bottom: 536 }) };
    el.closest = (sel) => (sel === ".island, .agc-cmp" ? (island ? {} : null) : el);
    return el;
  };
  const api = mountTooltip(doc, { delay: 0 });
  const over = async (el) => { handlers.pointerover({ target: el }); await new Promise((r) => setTimeout(r, 20)); };
  try {   // try/finally: інакше помилка перевірки лишає інтервал стеження й процес тестів не завершується
    await over(mk(true));  assert.equal(tip.style.left, undefined, "в острівці загальна підказка нічого не показує");
    await over(mk(false)); assert.equal(tip.style.left, "100px");    // поза острівцем — як було: лівий край
  } finally { api.hide(); }
});

test("legacyTarget: елемент усередині .island чи композера агента (.agc-cmp) — не ціль загальної підказки; решта — як є; без елемента — null", () => {
  const inside = { closest: (sel) => (sel === ".island, .agc-cmp" ? {} : null) };
  const outside = { closest: () => null };
  assert.equal(legacyTarget(inside), null);
  assert.equal(legacyTarget(outside), outside);
  assert.equal(legacyTarget(null), null);
  assert.equal(legacyTarget(undefined), null);
});
