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
const make = new Function("deps", `const { agmParts, agmDestroySegs, agentUi, agentEl, agentHost, composerEl, paintIslandTop, cancelAnimationFrame, agmPress, ctxView, agmTabs, init } = deps;
let agm = init.agm, agmHeadSig = 'sig', agmFrame = init.frame, agmComposing = init.composing, islandCmpOpen = init.cmp;
${BODY}
return { drop: agmDrop, get: () => ({ agm, agmHeadSig, agmFrame, agmComposing, islandCmpOpen }) };`);

function setup({ composing = true, text = "half-typed", sending = false, withAgm = true, frame = 7, cmp = false } = {}) {
  const st = { disposed: 0, cleared: 0, cancelled: [], segs: 0, composerCleared: 0, composerRemoved: 0, top: 0, pressCancelled: 0, popLeft: 0 };
  const agm = withAgm ? { key: "k1", state: { text, sending }, tab: () => "chat", keptTab: () => "chat", dispose: () => { st.disposed += 1; } } : null;
  const deps = {
    agmParts: new Set(["composer", "head"]), agmDestroySegs: () => { st.segs += 1; },
    agentUi: { lead: "x", statusHTML: "y", tab: "chat" }, agentEl: { dataset: { agcTab: "chat", agcFail: "1" } },
    agentHost: { replaceChildren: () => { st.cleared += 1; } }, cancelAnimationFrame: (f) => st.cancelled.push(f),
    composerEl: { replaceChildren: () => { st.composerCleared += 1; }, remove: () => { st.composerRemoved += 1; } }, paintIslandTop: () => { st.top += 1; },
    agmPress: { cancel: () => { st.pressCancelled += 1; } },
    ctxView: { leave: () => { st.popLeft += 1; } }, agmTabs: new Map(),
    init: { agm, frame, composing, cmp },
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
  assert.deepEqual([e.deps.agentUi.lead, e.deps.agentUi.statusHTML, e.deps.agentUi.ctxHTML, e.deps.agentUi.tab], ["", "", "", undefined]);
  assert.deepEqual(e.deps.agentEl.dataset, {});
  assert.deepEqual([...e.deps.agmTabs], [["k1", "chat"]], "вкладка задачі запамʼятовується: після «Огляду» дизайнер повертається туди, де був");
});

test("чернетка: скидання її НЕ веде (власник — контролер: правки й відправка пишуть її самі); `dispose` лише дописує відкладені записи; малювальник чернетки не знає", () => {
  assert.doesNotMatch(BODY, /agmKeepDraft|agmDrafts|agmDraftStore|writeDraft|sessionStorage/, "у скиданні нема жодного звернення до чернеток");
  const e = setup({ text: "half-typed", sending: true });
  e.drop();
  assert.equal(e.st.disposed, 1);
  assert.doesNotMatch(SRC, /function agmSaveDraft|function agmKeepDraft|agmDraftSig/, "малювальник чернеток не веде");
});

test("без контролера скидання теж знімає прапорець і не падає; кадру нема — нічого не скасовується", () => {
  const e = setup({ withAgm: false, frame: 0 });
  assert.doesNotThrow(() => e.drop());
  assert.equal(e.get().agmComposing, false);
  assert.deepEqual([e.st.disposed, e.st.cancelled], [0, []]);
});

test("B2a: скидання очищає й відчіплює вузол композера; відкритий над острівцем — закривається (секція звіряється)", () => {
  const open = setup({ cmp: true });
  open.drop();
  assert.deepEqual([open.st.composerCleared, open.st.composerRemoved, open.st.top, open.get().islandCmpOpen], [1, 1, 1, false]);
  const closed = setup({ cmp: false });
  closed.drop();
  assert.deepEqual([closed.st.composerCleared, closed.st.composerRemoved, closed.st.top], [1, 1, 0], "секцію не чіпаємо, коли композер над острівцем не відкритий");
});

test("натискання, що чекало читання, скасовує лише скидання СПРАВЖНЬОГО контролера: без нього (ще вантажиться) чекання лишається", () => {
  const a = setup({ withAgm: true });
  a.drop();
  assert.equal(a.st.pressCancelled, 1);
  const b = setup({ withAgm: false, frame: 0 });
  b.drop();
  assert.equal(b.st.pressCancelled, 0);
});

test("D2: поповер «Контекст» не переживає задачу", () => {
  const a = setup();
  a.drop();
  assert.equal(a.st.popLeft, 1);
});
