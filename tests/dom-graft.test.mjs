/* Перемальовка довкола вузла: сам вузол і його предки лишаються на сторінці, усе довкола — нове. Вузли підставні. */
import assert from "node:assert/strict";
import test from "node:test";

import { graftAround } from "../app/dom-graft.js";

let removed = [];
class N {
  constructor(nodeName, attrs = {}, kids = []) {
    this.nodeName = nodeName; this.map = new Map(Object.entries(attrs)); this.childNodes = []; this.parentNode = null;
    for (const k of kids) this.appendChild(k);
  }
  get attributes() { return [...this.map].map(([name, value]) => ({ name, value })); }
  getAttribute(n) { return this.map.get(n) ?? null; }
  hasAttribute(n) { return this.map.has(n); }
  setAttribute(n, v) { this.map.set(n, v); }
  removeAttribute(n) { this.map.delete(n); }
  remove() { const p = this.parentNode; if (!p) return; removed.push(this); p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
  appendChild(n) { return this.insertBefore(n, null); }
  insertBefore(n, ref) {
    if (n.parentNode) n.parentNode.childNodes.splice(n.parentNode.childNodes.indexOf(n), 1);
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    n.parentNode = this;
    return n;
  }
}
const names = (n) => n.childNodes.map((k) => k.getAttribute("id") ?? k.nodeName);
const tree = (mark, attrs = {}) => {
  const field = new N("TEXTAREA", { id: "f", ...attrs }, [new N("#text")]);
  const box = new N("DIV", { id: "box", class: mark }, [new N("P", { id: `${mark}-before` }), field, new N("P", { id: `${mark}-after` })]);
  const root = new N("DIV", {}, [new N("NAV", { id: `${mark}-nav` }), box]);
  return { root, box, field };
};

test("вузол і предки не виймаються; сусіди, атрибути — з нової розмітки; вміст поля не чіпається", () => {
  const old = tree("old", { style: "height:300px" });
  const next = tree("new", { placeholder: "слова" });
  const text = old.field.childNodes[0];
  removed = [];
  assert.equal(graftAround(old.root, next.root, old.field, next.field), true);
  assert.ok(!removed.includes(old.field) && !removed.includes(old.box));
  assert.deepEqual(names(old.root), ["new-nav", "box"]);
  assert.deepEqual(names(old.box), ["new-before", "f", "new-after"]);
  assert.equal(old.box.childNodes[1], old.field);
  assert.equal(old.box.getAttribute("class"), "new");
  assert.deepEqual([old.field.getAttribute("style"), old.field.getAttribute("placeholder")], ["height:300px", null],
    "свої атрибути вузла (висота, яку потягнув користувач) лишаються: потрібне доводить викликач");
  assert.equal(old.field.childNodes[0], text);
});

test("інша будова — нічого не чіпаємо й кажемо «ні»", () => {
  const old = tree("old");
  const flat = new N("DIV", {}, [new N("TEXTAREA", { id: "f" })]);
  removed = [];
  assert.equal(graftAround(old.root, flat, old.field, flat.childNodes[0]), false);
  assert.equal(removed.length, 0);
  assert.deepEqual(names(old.root), ["old-nav", "box"]);
});
