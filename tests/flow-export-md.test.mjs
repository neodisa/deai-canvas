import assert from "node:assert/strict";
import test from "node:test";
import { readFlows } from "../app/flow-model.js";
import { flowMarkdown, md } from "../app/flow-export-md.js";
import { alive, pathOf } from "../app/flow-walk.js";
import { t } from "../app/i18n.js";

const PAGES = ["welcome", "signup-taken", "home", "side"].map((id) => ({ id, name: id }));
const build = (nodes, edges, extra = {}) =>
  readFlows({ version: 3, flows: [{ id: "f", title: "Перший", nodes, edges, ...extra },
    { id: "g", title: "Вхід", parent: "f", nodes: [], edges: [] }] }, PAGES);

const NODES = [{ id: "s", kind: "start" }, { id: "a", page: "welcome", states: [{ id: "err", state: { e: "1" }, label: "Помилка" }] },
  { id: "d", kind: "decision", label: "Зайнято?" }, { id: "t", page: "signup-taken" }, { id: "h", page: "home" },
  { id: "x", kind: "sub", flow: "g" }, { id: "o", page: "side" }, { id: "e", kind: "end" }];
const EDGES = [{ from: "s", to: "a" }, { from: "a", to: "d", label: "Далі" },
  { from: "d", to: "t", kind: "branch", label: "Так" }, { from: "d", to: "h", kind: "branch", label: "Ні" },
  { from: "h", to: "e" }, { from: "a", to: "x", label: "Вхід" },
  { from: "a", to: "a#err", kind: "when", when: "мережа впала" }];
const PATH = { path: ["s", "a", "d", "h", "e"] };
const MD = (nodes = NODES, edges = EDGES, extra = PATH, id = "f") => flowMarkdown(build(nodes, edges, extra), id, { t });

test("шлях: нумерований, з підписами ребер і «далі»; Фініш без стрілки", () => {
  const lines = MD().split("\n");
  assert.equal(lines[0], "# Перший");
  assert.ok(lines.includes(`1. ${t("flowStart")} — ${t("fexMdNext")} → welcome`));
  assert.ok(lines.includes("2. welcome — «Далі» → Зайнято?"));
  assert.ok(lines.includes("3. Зайнято? — «Ні» → home"));
  assert.ok(lines.includes(`5. ${t("flowEnd")}`));
});

test("рішення, стани, вкладені й інші екрани — своїми розділами", () => {
  const md_ = MD();
  assert.ok(md_.includes("- Зайнято? — Так → signup-taken; Ні → home"));
  assert.ok(md_.includes(`- welcome · Помилка — ${t("fexMdIf", "мережа впала")}`));
  assert.ok(md_.includes("## " + t("fexMdSub")) && md_.includes("- Вхід"));
  assert.ok(md_.includes("## " + t("fexMdOther")) && md_.includes("- side"));
});

test("порожні розділи не пишуться; невідомий флоу — порожній рядок", () => {
  const m = MD([{ id: "s", kind: "start" }, { id: "e", kind: "end" }], [{ from: "s", to: "e" }], {});
  assert.ok(!m.includes("## " + t("fexMdDecisions")) && !m.includes("## " + t("fexMdStates")));
  assert.equal(flowMarkdown(build([], []), "ghost", { t }), "");
});

test("розмітка в підписах екранується, переноси рядків зводяться до пробілу", () => {
  const evil = { id: "a", page: "welcome", label: "<b>x</b> *y*\nz" };
  const m = MD([{ id: "s", kind: "start" }, evil, { id: "e", kind: "end" }], [{ from: "s", to: "a" }, { from: "a", to: "e" }], { path: ["s", "a", "e"] });
  assert.ok(m.includes("\\<b\\>x\\</b\\> \\*y\\* z"));
  assert.ok(!/<b>/.test(m));
});

test("md(): усі спецсимволи екрануються, \\s+ (\\n, \\r\\n, таб) — один пробіл", () => {
  assert.equal(md("a\n b\t\tc"), "a b c");
  assert.equal(md("a\r\nb"), "a b");
  for (const ch of "\\`*_{}[]<>#|~") assert.equal(md(`x${ch}y`), `x\\${ch}y`, ch);
  assert.equal(md(null), "");
});

test("крихти: вкладений флоу — «Батько / Вкладений»", () => {
  assert.equal(MD(NODES, EDGES, {}, "g").split("\n")[0], "# Перший / Вхід");
});

test("Старт/Фініш у шляху — `label` вузла, не `title`; порожній label — типове імʼя", () => {
  const nodes = [{ id: "s", kind: "start", label: "Вхід у гру" }, { id: "a", page: "welcome" }, { id: "e", kind: "end", label: "Кінець" }];
  const edges = [{ from: "s", to: "a" }, { from: "a", to: "e" }];
  const lines = MD(nodes, edges, { path: ["s", "a", "e"] }).split("\n");
  assert.ok(lines.some((l) => l.startsWith("1. Вхід у гру — ")));
  assert.ok(lines.includes("3. Кінець"));
  const def = MD([{ id: "s", kind: "start", title: "T" }, { id: "a", page: "welcome" }, { id: "e", kind: "end", title: "U" }], edges, { path: ["s", "a", "e"] });
  assert.ok(def.includes(`1. ${t("flowStart")} — `) && def.includes(`3. ${t("flowEnd")}`));
});

test("removing і pending вузли не експортуються; підписів «буде прибрано» нема", () => {
  const nodes = [...NODES, { id: "r", page: "home", removing: true, label: "Видалений" }, { id: "p", kind: "screen", draft: true, label: "Чернетка" }];
  const edges = [...EDGES, { from: "h", to: "r" }, { from: "h", to: "p" }];
  const m = MD(nodes, edges);
  assert.ok(!m.includes("Видалений") && !m.includes("Чернетка"));
  const viaRemoved = MD([{ id: "s", kind: "start" }, { id: "r", page: "home", removing: true, label: "Видалений" }, { id: "a", page: "welcome" }, { id: "e", kind: "end" }],
    [{ from: "s", to: "r" }, { from: "r", to: "a" }, { from: "a", to: "e" }], { path: ["s", "r", "a", "e"] });
  assert.ok(!viaRemoved.includes("Видалений"));
  assert.ok(viaRemoved.includes(`1. ${t("flowStart")} — ${t("fexMdNext")} → welcome`));   // шлях без вилученого: s → a
});

test("спільний помічник проходу: alive/pathOf", () => {
  const f = build([...NODES, { id: "r", page: "home", removing: true, label: "R" }], EDGES, PATH).flows[0];
  assert.equal(alive(f, "a"), true);
  assert.equal(alive(f, "r"), false);
  assert.equal(alive(f, "nope"), false);
  assert.deepEqual(pathOf(f), ["s", "a", "d", "h", "e"]);
});

test("стани вилученого екрана й вилучені/чернеткові стани не пишуться", () => {
  const nodes = [...NODES, { id: "r", page: "home", removing: true, states: [{ id: "z", state: { q: "1" }, label: "СтанУсунутого" }] }];
  nodes[1] = { ...NODES[1], states: [...NODES[1].states, { id: "rm", state: { q: "2" }, label: "СтанВилучений", removing: true }, { id: "pd", draft: true, label: "СтанЧернетка" }] };
  const m = MD(nodes, [...EDGES, { from: "a", to: "r#z", kind: "when", when: "x" }]);
  assert.ok(!m.includes("СтанУсунутого") && !m.includes("СтанВилучений") && !m.includes("СтанЧернетка"));
  assert.ok(m.includes("welcome · Помилка"));
});
