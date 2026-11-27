import assert from "node:assert/strict";
import test from "node:test";
import { readFlows, shotKey } from "../app/flow-model.js";
import { checkFlows } from "../app/flow-check.js";

const PAGES = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }, { id: "lone", name: "Lone" }];
const run = (flows, geo = {}) => checkFlows(readFlows({ version: 3, flows }, PAGES), (k) => geo[k] ?? null);
const codes = (r) => r.map((x) => `${x.code}:${x.ref ?? ""}`);

test("чистий флоу: старт → a → кінець, сторінки поза флоу — окремо", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  assert.deepEqual(codes(r), ["page-outside:b", "page-outside:c", "page-outside:lone"]);
  assert.ok(r.every((x) => typeof x.text === "string" && x.text !== ""), "кожна проблема має текст");
  assert.equal(r[0].flow, null);
});

test("немає старту й кінця; вузол без виходу — глухий кут", () => {
  const r = run([{ id: "f", nodes: [{ id: "n", page: "a" }], edges: [] }]);
  assert.deepEqual(codes(r).filter((c) => !c.startsWith("page-outside")), ["no-start:", "no-end:", "dead-end:n"]);
  assert.equal(r[0].flow, "f");
});

test("старт ні з чим не звʼязаний; недосяжний екран; глухий кут", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "m", page: "b" },
    { id: "e", kind: "end" }], edges: [{ from: "n", to: "e" }] }]);
  const c = codes(r);
  assert.ok(c.includes("start-alone:s"));
  assert.ok(c.includes("unreachable:n") && c.includes("unreachable:m"));
  assert.ok(c.includes("dead-end:m"));
  assert.ok(!c.includes("dead-end:e"), "Фініш — не глухий кут");
  assert.ok(!c.includes("unreachable:s"), "Старт не буває недосяжним");
});

test("вкладений флоу без виходу — не глухий кут (повернення до батька)", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", kind: "sub", flow: "g" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "x" }] }, { id: "g", parent: "f", nodes: [], edges: [] }]);
  assert.ok(!codes(r).includes("dead-end:x"));
});

test("стан без стрілки до нього — недосяжний; стан без виходу — глухий кут", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", states: [{ id: "err", state: { e: "1" } }] },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  assert.ok(codes(r).includes("unreachable:n#err"));
  assert.ok(codes(r).includes("dead-end:n#err"));
  assert.ok(!codes(r).includes("unreachable:n"));
});

test("стан, до якого веде стрілка й з якого вийти можна — чистий", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", states: [{ id: "err", state: { e: "1" } }] },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "n", to: "n#err", kind: "when", when: "помилка" },
      { from: "n#err", to: "e" }] }]);
  assert.deepEqual(codes(r).filter((c) => !c.startsWith("page-outside")), []);
});

test("два Старт — many-start на другому; він не «недосяжний»", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "s2", kind: "start" }, { id: "n", page: "a" },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "s2", to: "n" }, { from: "n", to: "e" }] }]);
  assert.deepEqual(codes(r).filter((c) => c.startsWith("many-start")), ["many-start:s2"]);
  assert.ok(!codes(r).includes("unreachable:s2"));
});

test("одна сторінка двома формами в одному флоу — dup-frame на другому кадрі", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" },
    { id: "m", page: "b", states: [{ id: "x", page: "a" }] }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "m" }, { from: "m", to: "m#x", kind: "when", when: "меню" },
            { from: "m#x", to: "e" }, { from: "m", to: "e" }] }]);
  assert.deepEqual(codes(r).filter((c) => c.startsWith("dup-frame")), ["dup-frame:m#x"]);
  const ok = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "m", page: "b", states: [{ id: "x", page: "c" }] }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "m" }, { from: "m", to: "m#x", kind: "when", when: "меню" }, { from: "m#x", to: "e" }, { from: "m", to: "e" }] }]);
  assert.ok(!codes(ok).some((c) => c.startsWith("dup-frame")), "різні сторінки — чисто");
});

test("dup-frame: той самий кадр у двох різних флоу — не проблема", () => {
  const f = (id) => ({ id, nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] });
  assert.ok(!codes(run([f("f"), f("g")])).some((c) => c.startsWith("dup-frame")));
});

test("рішення: одна й три гілки — проблема, дві — ні", () => {
  const mk = (branches) => run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "d", kind: "decision", label: "?" },
    { id: "e", kind: "end" }, { id: "e2", kind: "end" }, { id: "e3", kind: "end" }],
    edges: [{ from: "s", to: "d" }, ...branches.map((to, i) => ({ from: "d", to, kind: "branch", label: `b${i}` }))] }])
    .filter((x) => x.code === "decision-branches");
  assert.deepEqual(codes(mk(["e"])), ["decision-branches:d"]);
  assert.deepEqual(codes(mk(["e", "e2", "e3"])), ["decision-branches:d"]);
  assert.deepEqual(mk(["e", "e2"]), []);
});

test("елемент go без стрілки; el стрілки, якого немає в кадрі; без геометрії — мовчки", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e", el: "save" }] }];
  const geo = { a: { flow: { save: { r: [0, 0, 1, 1], role: "" }, more: { r: [0, 0, 1, 1], role: "" },
                             q: { r: [0, 0, 1, 1], role: "input" } } } };
  const r = run(flows, geo);
  const c = codes(r);
  assert.deepEqual(c.filter((x) => x.startsWith("el-")), ["el-nowhere:n"], "лише `more`: save має стрілку, q — поле вводу");
  assert.match(r.find((x) => x.code === "el-nowhere").text, /more/);
  const c2 = codes(run([{ ...flows[0], edges: [flows[0].edges[0], { from: "n", to: "e", el: "ghost" }] }], geo));
  assert.ok(c2.includes("el-missing:n→e"));
  assert.ok(!codes(run(flows, {})).some((x) => x.startsWith("el-")), "без геометрії про елементи не судимо");
});

test("елементи стану шукаються на сторінці стану, а ключ ребра зі станом — «вузол#стан→куди»", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", states: [{ id: "x", page: "b" }] },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "n", to: "n#x", kind: "when", when: "w" },
      { from: "n#x", to: "e", el: "ghost" }, { from: "n", to: "e" }] }];
  const geo = { [shotKey("b", null)]: { flow: { real: { r: [0, 0, 1, 1], role: "" } } },
                [shotKey("a", null)]: { flow: { ghost: { r: [0, 0, 1, 1], role: "" } } } };
  const c = codes(run(flows, geo));
  assert.ok(c.includes("el-missing:n#x→e"), "ghost є на сторінці a, але стрілка виходить зі стану на b");
  assert.ok(c.includes("el-nowhere:n#x"), "real на сторінці стану без стрілки");
  assert.ok(c.includes("el-nowhere:n"), "ghost на сторінці a без стрілки з вузла");
});

test("geoOf без поля flow (стара геометрія) — як null", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e", el: "x" }] }];
  assert.ok(!codes(run(flows, { a: { v: 2, els: [] } })).some((c) => c.startsWith("el-")));
});

test("досяжність рахується саме від першого Старту, а не від останнього", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "s2", kind: "start" }, { id: "n", page: "a" },
    { id: "m", page: "b" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }, { from: "s2", to: "m" }, { from: "m", to: "e" }] }]);
  assert.deepEqual(codes(r).filter((c) => c.startsWith("unreachable")), ["unreachable:m"]);
});
