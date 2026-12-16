// `agmDrop` (A3, `app/app.js`): що робить скидання контролера режиму агента, доведено БЕЗ браузера й без часу. Функція вирізається з `app.js` за маркерами й виконується на заглушках
// (як `agent-behaviour-glue.test.mjs`); маркер не знайдено — тест ПАДАЄ. Прапорець складання тексту (IME) скидає і `agmDrop`, і `agmPaintParts` (коли хоста не треба): живий тест 21 бачить лише
// другий, і то якщо той устигне, тож перший доводиться тут.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const i = SRC.indexOf("function agmDrop() {");
assert.ok(i >= 0, "у app.js нема `function agmDrop() {`");
const j = SRC.indexOf("\n}\n", i);
assert.ok(j > i, "у app.js нема кінця `agmDrop`");
const BODY = SRC.slice(i, j + 3);
const make = new Function("deps", `const { agmDrafts, agmParts, agmDestroySegs, agentUi, agentEl, agentHost, cancelAnimationFrame, init } = deps;
let agm = init.agm, agmHeadSig = 'sig', agmFrame = init.frame, agmComposing = init.composing;
${BODY}
return { drop: agmDrop, get: () => ({ agm, agmHeadSig, agmFrame, agmComposing }) };`);

function setup({ composing = true, text = "half-typed", sending = false, withAgm = true, frame = 7 } = {}) {
  const st = { disposed: 0, cleared: 0, cancelled: [], segs: 0 };
  const agm = withAgm ? { key: "k1", state: { text, sending }, dispose: () => { st.disposed += 1; } } : null;
  const deps = {
    agmDrafts: new Map(), agmParts: new Set(["composer", "head"]), agmDestroySegs: () => { st.segs += 1; },
    agentUi: { lead: "x", statusHTML: "y", tab: "chat" }, agentEl: { dataset: { agcTab: "chat", agcFail: "1" } },
    agentHost: { replaceChildren: () => { st.cleared += 1; } }, cancelAnimationFrame: (f) => st.cancelled.push(f),
    init: { agm, frame, composing },
  };
  return { ...make(deps), deps, st };
}

test("скидання посеред складання тексту: прапорець знято, контролер знищено ОДИН раз, частини й кадр очищено, хост спорожнено", () => {
  const e = setup();
  e.drop();
  const s = e.get();
  assert.deepEqual([s.agmComposing, s.agm, s.agmHeadSig, s.agmFrame], [false, null, "", 0]);
  assert.deepEqual([e.st.disposed, e.st.cleared, e.st.segs, e.st.cancelled], [1, 1, 1, [7]]);
  assert.equal(e.deps.agmParts.size, 0);
  assert.deepEqual([e.deps.agentUi.lead, e.deps.agentUi.statusHTML, e.deps.agentUi.tab], ["", "", undefined]);
  assert.deepEqual(e.deps.agentEl.dataset, {});
});

test("чернетка зберігається, а текст, що саме відправляється, чернеткою не стає", () => {
  const kept = setup();
  kept.drop();
  assert.equal(kept.deps.agmDrafts.get("k1"), "half-typed");
  const sent = setup({ sending: true });
  sent.drop();
  assert.equal(sent.deps.agmDrafts.size, 0);
  const empty = setup({ text: "" });
  empty.drop();
  assert.equal(empty.deps.agmDrafts.size, 0);
});

test("без контролера скидання теж знімає прапорець і не падає; кадру нема — нічого не скасовується", () => {
  const e = setup({ withAgm: false, frame: 0 });
  assert.doesNotThrow(() => e.drop());
  assert.equal(e.get().agmComposing, false);
  assert.deepEqual([e.st.disposed, e.st.cancelled], [0, []]);
});
