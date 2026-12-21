/* Постійний вузол меню «Коментарі» (`app/island-cmt-menu.js`): живе, поки живий острівець; переписується лише тригер, пункти міняються на місці.
   Справжнього DOM у node нема: будівник вузла й `attachMenu` — підробки; відкриття поповера й фокус перевіряє живий `island-cmt.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { createCmtMenu } from "../app/island-cmt-menu.js";

const MODEL = (over = {}) => ({ show: true, id: "isl-cmt-menu", label: "Mode", icon: "text", dot: "",
  items: [{ type: "radio", label: "A", group: "mode", checked: true, attrs: 'data-cmt="mode" data-value="a"' }, { type: "radio", label: "B", group: "mode", checked: false, attrs: 'data-cmt="mode" data-value="b"' },
    { type: "check", label: "Freeze", checked: true, attrs: 'data-cmt="freeze"' }], ...over });

function node(model) {
  const rows = model.items.map((i) => ({ checked: String(!!i.checked), getAttribute(n) { return n === "aria-checked" ? this.checked : null; }, setAttribute(n, v) { if (n === "aria-checked") this.checked = v; } }));
  return { attrs: { "aria-label": model.label }, rows, popover: false, hides: 0, rebuilt: 0,
    matches(sel) { return sel === ":popover-open" && this.popover; }, hidePopover() { this.popover = false; this.hides++; },
    setAttribute(n, v) { this.attrs[n] = v; }, querySelectorAll() { return this.rows; },
    replaceChildren(...next) { this.rebuilt++; this.rows = next; }, childNodes: rows };
}
function kit() {
  const log = { mounted: [], attached: [], destroyed: [], picks: [] };
  const menu = createCmtMenu({
    doc: null, mount: (el) => log.mounted.push(el), onPick: (p) => log.picks.push(p), build: node,
    attach: (trigger, el, { onSelect }) => { const h = { trigger, el, onSelect, destroyed: false, destroy() { h.destroyed = true; log.destroyed.push(trigger); } }; log.attached.push(h); return h; },
  });
  const trig = () => ({ attrs: {}, setAttribute(n, v) { this.attrs[n] = v; } });
  return { menu, log, trig };
}

test("вузол меню будується РАЗ і кладеться один раз; наступні синхронізації його не чіпають, поки структура та сама", () => {
  const { menu, log } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  assert.equal(log.mounted.length, 1);
  for (let i = 0; i < 5; i += 1) menu.sync(MODEL());
  assert.equal(menu.node(), el, "той самий вузол");
  assert.equal(log.mounted.length, 1);
  assert.equal(el.rebuilt, 0, "структура не змінилась — нічого не перебудовано");
});

test("стан пунктів оновлюється НА МІСЦІ (`aria-checked`), навіть коли меню відкрите: фокус пункту не губиться", () => {
  const { menu } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  el.popover = true;
  const rows = [...el.rows];
  menu.sync(MODEL({ items: MODEL().items.map((i, n) => ({ ...i, checked: n === 1 ? true : n === 0 ? false : false })) }));
  assert.deepEqual(el.rows.map((r) => r.checked), ["false", "true", "false"]);
  assert.deepEqual(el.rows, rows, "ті самі вузли пунктів");
  assert.equal(el.hides, 0, "відкрите меню не закривається, коли змінився лише стан");
  assert.equal(el.rebuilt, 0);
});

test("структура змінилась (інші пункти чи мова): відкрите меню спершу закривається, потім вузол перебудовується; вузол той самий", () => {
  const { menu } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  el.popover = true;
  menu.sync(MODEL({ label: "Режим", items: MODEL().items.slice(0, 2) }));
  assert.equal(menu.node(), el);
  assert.equal(el.hides, 1);
  assert.equal(el.rebuilt, 1);
  assert.equal(el.attrs["aria-label"], "Режим");
  assert.equal(el.rows.length, 2);
});

test("`show: false` закриває відкрите меню й нічого не будує; перша поява після нього будує вузол", () => {
  const { menu, log } = kit();
  menu.sync(MODEL({ show: false, items: [] }));
  assert.equal(menu.node(), null);
  assert.equal(log.mounted.length, 0);
  menu.sync(MODEL());
  menu.node().popover = true;
  menu.sync(MODEL({ show: false, items: [] }));
  assert.equal(menu.node().hides, 1);
  assert.equal(log.mounted.length, 1, "вузол лишається, не перекладається");
});

test("тригер: новий вузол — старий відчіплюється (слухачі), новий приєднується; той самий вузол — нічого; без тригера — лише відчіплення", () => {
  const { menu, log, trig } = kit();
  menu.sync(MODEL());
  const a = trig(), b = trig();
  menu.bind(a); menu.bind(a); menu.bind(a);
  assert.equal(log.attached.length, 1, "той самий тригер вдруге не приєднується");
  menu.bind(b);
  assert.deepEqual(log.destroyed, [a]);
  assert.equal(log.attached.length, 2);
  assert.equal(log.attached[1].trigger, b);
  menu.bind(null);
  assert.deepEqual(log.destroyed, [a, b]);
  menu.bind(null);
  assert.equal(log.destroyed.length, 2, "порожній виклик вдруге нічого не руйнує");
});

test("тригер переписано, поки меню відкрите: новий тригер одразу `aria-expanded=true`", () => {
  const { menu, trig } = kit();
  menu.sync(MODEL());
  menu.node().popover = true;
  const t = trig();
  menu.bind(t);
  assert.equal(t.attrs["aria-expanded"], "true");
  const closed = kit(); closed.menu.sync(MODEL());
  const t2 = closed.trig(); closed.menu.bind(t2);
  assert.equal(t2.attrs["aria-expanded"], undefined, "меню закрите — тригер не чіпаємо");
});

test("вибір пункту віддається як `{ kind, value, checked }` з `data-cmt` і `data-value`; пункт без `data-cmt` — порожній вид", () => {
  const { menu, log, trig } = kit();
  menu.sync(MODEL());
  menu.bind(trig());
  const h = log.attached[0];
  h.onSelect({ item: { dataset: { cmt: "mode", value: "b" } }, value: "b", checked: true });
  h.onSelect({ item: { dataset: { cmt: "freeze" } }, value: null, checked: false });
  h.onSelect({ item: { dataset: {} }, value: null, checked: null });
  assert.deepEqual(log.picks, [{ kind: "mode", value: "b", checked: true }, { kind: "freeze", value: null, checked: false }, { kind: "", value: null, checked: null }]);
});

test("тригер без вузла меню (меню ще не показувалось) нічого не приєднує", () => {
  const { menu, log, trig } = kit();
  menu.bind(trig());
  assert.equal(log.attached.length, 0);
});
