/* Вкладки (спека компонентів, 3.2): навігація, а не tablist — активна несе aria-current; маркер простору, стан агента
   іконкою з підписом (М11), нові — бейдж; хрестик і «+» з підписами; ключі FLIP (5.5); жодного власного тексту. */
import assert from "node:assert/strict";
import test from "node:test";
import { tabsHTML, tabListHTML, TAB_STATES } from "../app/ds-tabs.js";
import { textOf } from "./_ds-html.mjs";

test("вкладки: навігація з підписом, не tablist; активна — aria-current; «+» — кнопка з підписом і ключем FLIP", () => {
  const html = tabsHTML({ label: "Tasks", addLabel: "Open task", tabs: [
    { id: "t1", name: "Budgets", active: true, closeLabel: "Close Budgets" }, { id: "t2", name: "Taxes", closeLabel: "Close Taxes" }] });
  assert.match(html, /^<nav class="ds-tabs" aria-label="Tasks"><div class="ds-tabs__list">/);
  assert.doesNotMatch(html, /role="tab/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /<div class="ds-tab" data-flip="tab:t1" data-tab="t1"><button type="button" class="ds-tab__main" aria-current="page">/);
  assert.match(html, /aria-label="Open task" data-tip="Open task" data-flip="add">/);
  assert.match(html, /<button type="button" class="ds-tab__close" aria-label="Close Taxes" data-tip="Close Taxes">/);
  assert.throws(() => tabsHTML({ addLabel: "x" }));
  assert.throws(() => tabsHTML({ label: "x" }));
  assert.throws(() => tabListHTML([{ id: "a", name: "A" }]), /closeLabel/);
  assert.throws(() => tabListHTML([{ name: "A", closeLabel: "x" }]), /id/);
});

test("вкладка: маркер простору, стан агента іконкою з підписом, нові — бурштиновий бейдж із підписом і 99+", () => {
  const one = (t) => tabListHTML([{ id: "a", name: "A", closeLabel: "Close", ...t }]);
  assert.match(one({ space: "space-4" }), /<span class="ds-tab__marker" data-space-color="space-4" aria-hidden="true"><\/span>/);
  assert.match(one({}), /<span class="ds-tab__marker" aria-hidden="true"><\/span>/);
  for (const state of TAB_STATES) {
    assert.match(one({ state, stateLabel: `Agent ${state}` }), new RegExp(`<span class="ds-tab__state ds-tab__state--${state}" role="img" aria-label="Agent ${state}"><svg`));
  }
  assert.match(one({ news: 120, newsLabel: "120 new" }), /class="ds-badge ds-badge--warn ds-badge--sm" role="img" aria-label="120 new">99\+<\/span>/);
  assert.doesNotMatch(one({ news: 0 }), /ds-badge/);
  assert.throws(() => one({ space: "space-9" }));
  assert.throws(() => one({ state: "sleeping", stateLabel: "x" }));
  assert.throws(() => one({ state: "working" }), /stateLabel/);
  assert.throws(() => one({ news: 2 }), /newsLabel/);
});

test("вкладка: назва екранується, тултіп лише коли обрізана; attrs — на кнопці вкладки, closeAttrs — на хрестику; без власного тексту", () => {
  const html = tabListHTML([{ id: 'a"b', name: "<i>", closeLabel: "Close", attrs: 'data-act="tab"', closeAttrs: 'data-act="tabclose"' }]);
  assert.match(html, /data-tab="a&quot;b"/);
  assert.match(html, /<span class="ds-tab__name" data-tip-overflow>&lt;i&gt;<\/span>/);
  assert.match(html, /class="ds-tab__main" data-act="tab">/);
  assert.match(html, /data-tip="Close" data-act="tabclose">/);
  assert.equal(textOf(tabListHTML([{ id: "a", name: "Budgets", closeLabel: "Close" }])), "Budgets");
});
