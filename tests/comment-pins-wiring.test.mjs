/**
 * Піни коментарів, план B (спека пінів 2.5): `app.js` передає шару ПОВНИЙ стан пінів — нові, «агент чекає», вибраний — тим самим
 * `setPinState`, що його покриває `commenter/test`. `app.js` не імпортується в Node, тож функцію беремо з тексту й ганяємо на
 * заглушках, як `comments-wiring.test.mjs`. Вигляд пінів наживо — `tests/live/commenter-host.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { repliesOf } from "../app/comments-model.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

/** `paintPinStates` на заглушках: шар, знімок, `pinNews`, `cmtFresh`, `cmtSel`. Повертає всі виклики `setPinState`. */
function run({ layer = "ok", comments = [], pinNews = [], fresh = [], sel = null } = {}) {
  const calls = [];
  const L = layer === "ok" ? { setPinState: (s) => calls.push(s) }
    : layer === "throws" ? { setPinState: () => { throw new Error("рамка зникла"); } }
      : layer === "old" ? {} : null;
  // eslint-disable-next-line no-new-func
  const paint = new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf",
    `return function paintPinStates() ${fn("paintPinStates")};`)(
    () => L, { comments }, new Set(pinNews), new Set(fresh), sel, repliesOf);
  paint();
  return calls;
}

const agentAsks = { id: "c1", status: "open", replies: [{ id: "r1", agent: false }, { id: "r2", agent: true }] };
const humanLast = { id: "c2", status: "open", replies: [{ id: "r3", agent: true }, { id: "r4", agent: false }] };
const resolved = { id: "c3", status: "resolved", replies: [{ id: "r5", agent: true }] };
const bare = { id: "c4", status: "open" };

test("paintPinStates: «агент чекає» — відкриті, остання відповідь яких від агента; вирішені й людські — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, resolved, bare] });
  assert.deepEqual(s.ask, ["c1"]);
  assert.deepEqual(s.fresh, []);
  assert.equal(s.selected, null);
});

test("paintPinStates: нові — pinNews і cmtFresh; відповідь із cmtFresh світить пін свого коментаря; чужі id — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, bare], pinNews: ["c4"], fresh: ["r4", "c-gone", "r-gone"], sel: "c2" });
  assert.deepEqual(s.fresh.sort(), ["c2", "c4"]);
  assert.equal(s.selected, "c2");
});

test("paintPinStates: шару нема, старий бандл без setPinState чи шар кидає — тиша, без винятку", () => {
  assert.deepEqual(run({ layer: null }), []);
  assert.deepEqual(run({ layer: "old" }), []);
  assert.doesNotThrow(() => run({ layer: "throws", comments: [agentAsks] }));
});

test("paintPinStates: зламаний знімок (null у списку, comments не масив) — порожній стан, без винятку", () => {
  const [s] = run({ comments: [null, bare] });
  assert.deepEqual(s, { fresh: [], ask: [], selected: null });
  const calls = [];
  // eslint-disable-next-line no-new-func
  new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", `return function p() ${fn("paintPinStates")};`)(
    () => ({ setPinState: (x) => calls.push(x) }), { comments: "nope" }, new Set(), new Set(), null, repliesOf)();
  assert.deepEqual(calls, [{ fresh: [], ask: [], selected: null }]);
});

test("pinNews: cmtNewsUpdate бере нові без позначених «баченими» при відкритій панелі, відповідь — за батьком; без задачі — порожньо", () => {
  const body = fn("cmtNewsUpdate");
  assert.match(body, /if \(!all \|\| !currentTaskId\) \{ pinNews = new Set\(\); /);
  assert.match(body, /const marked = new Set\(cmtOpen \? freshTeam\.map\(\(c\) => c\.id\) : \[\]\);\n\s+pinNews = new Set\(fresh\.filter\(\(c\) => !marked\.has\(c\.id\)\)\.map\(\(c\) => c\.parent \|\| c\.id\)\);/);
  assert.ok(body.indexOf("pinNews = new Set(fresh") < body.indexOf("if (cmtOpen) {"), "до гілки відкритої панелі, яка виходить раніше");
});

test("виклики: paintComments малює піни перед agentRefresh; вибір із шару (select) — одразу", () => {
  assert.match(fn("paintComments"), /paintPinStates\(\);[^\n]*\n\s+agentRefresh\(\);[^\n]*\n\}$/, "наприкінці — і при закритій панелі (тоді html порожній, а піни лишаються)");
  const ev = fn("onCommentsEvent");
  assert.match(ev, /cmtSel = typeof m\.id === 'string' \? m\.id : null;\n\s+paintPinStates\(\);/);
});

test("cmtRowPin: номер рядка — тон як у піна: вирішений done, агент чекає ask, нове чи «AI» ink, інакше paper; «AI» — з маркою; без номера — ''", async () => {
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { audOf } = await import("../app/comments-model.js");
  // eslint-disable-next-line no-new-func
  const pin = new Function("bubbleHTML", "audOf", "repliesOf", "agentMarkSlot", `return function cmtRowPin(c, fresh) ${fn("cmtRowPin")};`)(
    bubbleHTML, audOf, repliesOf, (s, z, k) => `<i data-k="${k}"></i>`);
  const tone = (html) => /class="ds-bubble(?: ds-bubble--(\w+))?"/.exec(html)?.[1] ?? "paper";
  const team = (o) => ({ id: "c", n: 5, status: "open", _aud: "project", replies: [], ...o });
  assert.equal(tone(pin(team({}), false)), "paper");
  assert.equal(tone(pin(team({}), true)), "ink");
  assert.equal(tone(pin(team({ replies: [{ id: "r", agent: true }] }), true)), "ask", "бурштин гучніший за «нове»");
  assert.equal(tone(pin(team({ status: "resolved", replies: [{ id: "r", agent: true }] }), false)), "done");
  const ai = pin(team({ _aud: undefined }), false);
  assert.equal(tone(ai), "ink");
  assert.match(ai, /<i data-k="cmp:c"><\/i><\/span><span class="ds-bubble__n">5</);
  for (const n of [undefined, 0, "5", 1.5]) assert.equal(pin(team({ n }), false), "", String(n));
});
