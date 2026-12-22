// H-1: чат, намальований схованим (панель ще не зʼявилась), після появи стоїть у кінці: там відкрита картка, яка чекає на дизайнера.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const fn = (name) => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return SRC.slice(i, SRC.indexOf("\n}\n", i) + 3); };
const shown = (el) => { new Function("el", `${fn("agmChatShown")}\nagmChatShown(el);`)(el); return el; };

test("поява схованого чату ставить його в кінець, один раз; видимий чат, який читають, не чіпається", () => {
  const el = { dataset: { unseen: "1" }, clientHeight: 0, scrollHeight: 0, scrollTop: 0 };
  assert.equal(shown(el).scrollTop, 0);
  Object.assign(el, { clientHeight: 500, scrollHeight: 8000 });
  assert.equal(shown(el).scrollTop, 8000);
  el.scrollTop = 100;
  assert.equal(shown(el).scrollTop, 100, "прокручене дизайнером лишається");
});

test("проводка: малювання схованого чату це памʼятає, а кожен новий чат має спостерігача за розміром", () => {
  assert.match(fn("agmPaintChat"), /if \(isHist\) delete el\.dataset\.unseen;[^\n]*\n  else if \(\(near \|\| wasHist\) && !el\.clientHeight\) el\.dataset\.unseen = '1';/, "перелік унизу не стає, чат — стає");
  assert.match(fn("agmMountHost"), /new ResizeObserver\(\(\) => agmChatShown\(chat\)\)\.observe\(chat\);/);
});
