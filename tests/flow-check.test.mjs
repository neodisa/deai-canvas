import assert from "node:assert/strict";
import test from "node:test";
import { readFlows, shotKey } from "../app/flow-model.js";
import { checkFlows } from "../app/flow-check.js";
import { t } from "../app/i18n.js";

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

test("флоу без вузлів (контейнер) — мовчки: ні no-start, ні no-end; з вузлами — як раніше", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", kind: "sub", flow: "g" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "x" }, { from: "x", to: "e" }] }, { id: "g", parent: "f", nodes: [], edges: [] }]);
  assert.deepEqual(r.filter((x) => x.flow === "g"), []);
  const lane = run([{ id: "h", nodes: [{ id: "n", page: "a" }], edges: [] }]);
  assert.ok(lane.some((x) => x.code === "no-start" && x.flow === "h") && lane.some((x) => x.code === "no-end"));
});

test("вкладений флоу без виходу — не глухий кут (повернення до батька)", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "x", kind: "sub", flow: "g" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "x" }] }, { id: "g", parent: "f", nodes: [], edges: [] }]);
  assert.ok(!codes(r).includes("dead-end:x"));
});

test("стан без стрілки до нього — недосяжний; стан без виходу НЕ глухий кут", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", states: [{ id: "err", state: { e: "1" } }] },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  assert.ok(codes(r).includes("unreachable:n#err"));
  // Стани звільнені від dead-end за рішенням власника (прототип v4): це накладки під екраном (меню, модалка, банер),
  // вони повертаються до нього самі; глухим кутом буває лише екран.
  assert.ok(!codes(r).includes("dead-end:n#err"));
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

test("рішення: одна гілка — проблема, дві й три — ні (вибір з 3+ варіантів законний)", () => {
  const mk = (branches) => run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "d", kind: "decision", label: "?" },
    { id: "e", kind: "end" }, { id: "e2", kind: "end" }, { id: "e3", kind: "end" }],
    edges: [{ from: "s", to: "d" }, ...branches.map((to, i) => ({ from: "d", to, kind: "branch", label: `b${i}` }))] }])
    .filter((x) => x.code === "decision-branches");
  assert.deepEqual(codes(mk(["e"])), ["decision-branches:d"]);
  assert.deepEqual(mk(["e", "e2", "e3"]), []);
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

const ok = (extra) => [{ id: "s", kind: "start" }, ...extra];
const bare = (r) => r.filter((x) => x.code !== "page-outside");

test("гілки рішення рахують лише `branch`: 2 branch + 1 go/back — норма", () => {
  const nodes = ok([{ id: "d", kind: "decision", label: "?" }, { id: "e", kind: "end" }, { id: "e2", kind: "end" }, { id: "n", page: "a" }]);
  const r = run([{ id: "f", nodes, edges: [{ from: "s", to: "d" }, { from: "d", to: "e", kind: "branch", label: "y" },
    { from: "d", to: "e2", kind: "branch", label: "n" }, { from: "d", to: "n" }, { from: "n", to: "e" }] }]);
  assert.deepEqual(r.filter((x) => x.code === "decision-branches"), []);
  const back = run([{ id: "f", nodes, edges: [{ from: "s", to: "d" }, { from: "d", to: "e", kind: "branch", label: "y" },
    { from: "d", to: "e2", kind: "branch", label: "n" }, { from: "d", to: "s", kind: "back" }] }]);
  assert.deepEqual(back.filter((x) => x.code === "decision-branches"), []);
});

test("рішення без виходів — лише decision-branches, без dead-end", () => {
  const r = run([{ id: "f", nodes: ok([{ id: "d", kind: "decision", label: "?" }, { id: "e", kind: "end" }]),
    edges: [{ from: "s", to: "d" }] }]);
  assert.deepEqual(codes(bare(r)).filter((c) => c !== "unreachable:e"), ["decision-branches:d"]);
  assert.ok(!r.some((x) => x.code === "dead-end"));
  assert.equal(r.find((x) => x.code === "decision-branches").text, t("chkDecisionBranches", "?", 0));
});

test("back: вузол, досяжний лише через back, не недосяжний; вузол із єдиним виходом back — не глухий кут", () => {
  const r = run([{ id: "f", nodes: ok([{ id: "n", page: "a" }, { id: "m", page: "b" }, { id: "e", kind: "end" }]),
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }, { from: "n", to: "m", kind: "back" }, { from: "m", to: "n", kind: "back" }] }]);
  assert.deepEqual(codes(bare(r)), []);
});

test("недосяжними бувають і рішення, підпроцес, фініш — не лише екрани", () => {
  const r = run([{ id: "f", nodes: ok([{ id: "n", page: "a" }, { id: "d", kind: "decision" }, { id: "x", kind: "sub", flow: "g" },
    { id: "e", kind: "end" }, { id: "e2", kind: "end" }]), edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] },
    { id: "g", parent: "f", nodes: [], edges: [] }]);
  const c = codes(r);
  for (const id of ["d", "x", "e2"]) assert.ok(c.includes(`unreachable:${id}`), id);
});

test("ключ вершини: вузол `a#b` і стан `b` вузла `a` не зливаються", () => {
  const parsed = { orphans: [], flows: [{ id: "f", title: "f",
    nodes: [{ id: "s", kind: "start", label: "S", states: [] }, { id: "a", kind: "screen", label: "A", key: "pa", states: [{ id: "b", label: "B", key: "pab" }] },
      { id: "a#b", kind: "screen", label: "AB", key: "pc", states: [] }, { id: "e", kind: "end", label: "E", states: [] }],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "a", toState: "b" }, { from: "a", fromState: "b", to: "e" }, { from: "a#b", to: "e" }] }] };
  const c = codes(checkFlows(parsed, () => null));
  assert.ok(c.includes("unreachable:a#b"), "вузол `a#b` недосяжний, хоч стан `a#b` досяжний");
  assert.ok(!c.includes("dead-end:a#b"));
});

test("Object.hasOwn: el «toString»/«constructor», якого немає в кадрі, — el-missing", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e", el: "toString" }, { from: "n", to: "e", el: "constructor" }] }];
  const c = codes(run(flows, { a: { flow: { other: { r: null, role: "input" } } } }));
  assert.deepEqual(c.filter((x) => x.startsWith("el-missing")), ["el-missing:n→e", "el-missing:n→e"]);
});

test("geoOf не кличеться для вершин без кадру", () => {
  const parsed = readFlows({ version: 3, flows: [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }] }, PAGES);
  const asked = [];
  checkFlows(parsed, (k) => { asked.push(k); return null; });
  assert.deepEqual([...new Set(asked)], [shotKey("a", null)]);
});

test("тексти: no-start/no-end — з назви флоу, не з id; стан — «вузол · стан»", () => {
  const r = run([{ id: "f", title: "Оплата", nodes: [{ id: "n", page: "a", label: "Екран", states: [{ id: "x", state: { q: "1" }, label: "Меню" }] }], edges: [] }]);
  assert.equal(r.find((x) => x.code === "no-start").text, t("chkNoStart", "Оплата"));
  assert.equal(r.find((x) => x.code === "no-end").text, t("chkNoEnd", "Оплата"));
  assert.equal(r.find((x) => x.code === "unreachable" || x.code === "dead-end").flow, "f");
  const st = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a", label: "Екран", states: [{ id: "x", state: { q: "1" }, label: "Меню" }] },
    { id: "e", kind: "end" }], edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  assert.equal(st.find((x) => x.ref === "n#x").text, t("chkUnreachable", "Екран · Меню"));
});

test("ролі inplace і невідома — ніколи не el-nowhere; геометрія неправильної форми ігнорується", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }];
  const geo = { a: { flow: { sort: { r: null, role: "inplace" }, odd: { r: null, role: "weird" }, bye: { r: null, role: "exit" } } } };
  assert.deepEqual(codes(bare(run(flows, geo))), []);
  for (const bad of [[{ role: "go" }], "go"]) assert.deepEqual(codes(bare(run(flows, { a: { flow: bad } }))), [], String(typeof bad));
});

test("усі el-nowhere йдуть перед усіма el-missing", () => {
  const flows = [{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "m", page: "b" }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "m", el: "ghost" }, { from: "m", to: "e" }] }];
  const geo = { a: { flow: { free: { r: null, role: "" } } }, b: { flow: { free2: { r: null, role: "" } } } };
  assert.deepEqual(codes(run(flows, geo)).filter((c) => c.startsWith("el-")),
    ["el-nowhere:n", "el-nowhere:m", "el-missing:n→m"]);
});

test("демо-шаблон у v3: має старт, кінець, усі екрани досяжні, глухих кутів нема", async () => {
  const { readFileSync } = await import("node:fs");
  const dir = new URL("../app/templates/demo/", import.meta.url);
  const tpl = JSON.parse(readFileSync(new URL("flow.json", dir), "utf8"));
  const tree = JSON.parse(readFileSync(new URL("pages.json", dir), "utf8")).pages;
  const pages = [];
  const walk = (list) => { for (const p of list) { if (p.kind !== "folder") pages.push({ id: p.id, name: p.name }); walk(p.children ?? []); } };
  walk(tree);
  assert.equal(tpl.version, 3);
  const parsed = readFlows(tpl, pages);
  assert.deepEqual(parsed.problems, [], "шаблон читається без скарг");
  const bad = checkFlows(parsed, () => null).map((x) => x.code)
    .filter((c) => ["no-start", "no-end", "unreachable", "dead-end"].includes(c));
  assert.deepEqual(bad, []);
});

// ═══ Т-Б2: чернетки не судяться, anat-draft ═══

test("б: чернетки не судяться — флоу draft без Фініша й зʼєднань мовчить; вузол draft не «недосяжний» і не «глухий кут»", () => {
  const r = run([{ id: "f", draft: true, nodes: [{ id: "s", kind: "start" }, { id: "e", kind: "end" }], edges: [] }]);
  assert.deepEqual(codes(r).filter((c) => !c.startsWith("page-outside")), []);
  const r2 = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "n", page: "a" }, { id: "m", label: "Нова", draft: true }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  assert.ok(!codes(r2).some((c) => c.endsWith(":m")), "draft-вузол: ні unreachable, ні dead-end");
});

test("б: флоу draft мовчить і без Старту, без Фініша, з двома Стартами й рішенням без гілок; той самий флоу без draft — скаржиться", () => {
  const nodes = [{ id: "s1", kind: "start" }, { id: "s2", kind: "start" }, { id: "d", kind: "decision" }, { id: "n", page: "a" }];
  const bad = run([{ id: "f", nodes, edges: [] }]).map((x) => x.code);
  for (const c of ["many-start", "no-end", "start-alone", "unreachable", "dead-end", "decision-branches"]) assert.ok(bad.includes(c), `без draft: ${c}`);
  assert.deepEqual(codes(run([{ id: "f", draft: true, nodes, edges: [] }])).filter((c) => !c.startsWith("page-outside")), []);
  assert.deepEqual(codes(run([{ id: "g", draft: true, nodes: [{ id: "n", page: "a" }], edges: [] }])).filter((c) => !c.startsWith("page-outside")), [], "без Старту й Фініша");
});

test("б: Старт draft без ребер — не start-alone; Старт без draft — як було", () => {
  const f = (draft) => codes(run([{ id: "f", nodes: [{ id: "s", kind: "start", draft }, { id: "e", kind: "end" }], edges: [] }])).filter((c) => c.startsWith("start-alone"));
  assert.deepEqual(f(true), []);
  assert.deepEqual(f(false), ["start-alone:s"]);
});

test("б: рішення й стан із draft не судяться; сусіди без draft судяться як завжди", () => {
  const r = run([{ id: "f", nodes: [{ id: "s", kind: "start" }, { id: "d", kind: "decision", draft: true },
    { id: "n", page: "a", states: [{ id: "st", draft: true }, { id: "st2", state: { a: "1" } }] }, { id: "e", kind: "end" }],
    edges: [{ from: "s", to: "n" }, { from: "n", to: "e" }] }]);
  const c = codes(r);
  assert.ok(!c.some((x) => /:d$/.test(x)) && !c.includes("unreachable:n#st"), c.join());
  assert.ok(c.includes("unreachable:n#st2"), "стан без draft — недосяжний, як і було");
});

test("б: anat-draft — пункт власника, який ще не зроблено (draft), одна проблема на пункт; removing не рахується", () => {
  const p = { version: 3, pages: { a: { anat: [{ layer: "inplace", text: "X", draft: true }, { layer: "go", text: "Y" }, { layer: "exit", text: "Z", draft: true, removing: true }] } }, flows: [] };
  const r = checkFlows(readFlows(p, PAGES), () => null).filter((c) => c.code === "anat-draft");
  assert.deepEqual(r.map((c) => [c.flow, c.ref, c.layer, c.anatText]), [[null, "a", "inplace", "X"]], "лише X: у Z є removing — його тема «прибрати», а не «зробити»");
  assert.match(r[0].text, /X/);
});

test("б: anat-draft — після page-outside, за сторінками в порядку файла; текст є в обох мовах", () => {
  const p = { version: 3, pages: { b: { anat: [{ layer: "go", text: "B1", draft: true }] }, a: { anat: [{ layer: "exit", text: "A1", draft: true }, { layer: "go", text: "A2", draft: true }] } }, flows: [] };
  const r = checkFlows(readFlows(p, PAGES), () => null);
  const at = r.findIndex((c) => c.code === "anat-draft");
  assert.ok(r.slice(0, at).every((c) => c.code === "page-outside") && r.slice(at).every((c) => c.code === "anat-draft"));
  assert.deepEqual(r.slice(at).map((c) => c.anatText), ["B1", "A1", "A2"]);
  assert.ok(r.every((c) => typeof c.text === "string" && c.text !== ""));
});
