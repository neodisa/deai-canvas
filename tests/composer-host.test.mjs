// Перенос вузла композера (`app/composer-host.js`): один вузол між панеллю й острівцем, стан у ньому самому.
import assert from "node:assert/strict";
import test from "node:test";
import { SHELL_ACTS, composerVisibleOf, isShellAct, moveInto, sendsOnScreen } from "../app/composer-host.js";

/** Підробка вузла-батька: порядок дітей і журнал викликів (справжній DOM у Node нема). */
function parent({ connected = true, moveBefore = true } = {}) {
  const kids = [], log = [];
  const p = {
    isConnected: connected, log, kids,
    get lastChild() { return kids.at(-1) ?? null; },
    insertBefore(n, before) { if (n.parentNode) n.parentNode.kids.splice(n.parentNode.kids.indexOf(n), 1); const i = before ? kids.indexOf(before) : kids.length; kids.splice(i, 0, n); n.parentNode = p; log.push("insert"); },
  };
  if (moveBefore) p.moveBefore = function (n, before) { log.push("moveBefore"); if (n.throws) throw new Error("bad"); if (n.parentNode) n.parentNode.kids.splice(n.parentNode.kids.indexOf(n), 1); const i = before ? kids.indexOf(before) : kids.length; kids.splice(i, 0, n); n.parentNode = p; };
  return p;
}
const node = (over = {}) => ({ parentNode: null, isConnected: true, get nextSibling() { const k = this.parentNode?.kids ?? []; return k[k.indexOf(this) + 1] ?? null; }, ...over });

test("вузол уже стоїть на місці — нічого не робимо (жодного виклику, фокус не чіпається)", () => {
  const p = parent(), n = node();
  moveInto(p, n); p.log.length = 0;
  assert.equal(moveInto(p, n), "same");
  assert.deepEqual(p.log, []);
});

test("між двома підключеними місцями — `moveBefore` (стан не скидається); вузол той самий, а не копія", () => {
  const a = parent(), b = parent(), n = node({ parentNode: null });
  moveInto(a, n);
  a.log.length = 0;
  assert.equal(moveInto(b, n), "moveBefore");
  assert.equal(n.parentNode, b); assert.equal(a.kids.length, 0); assert.equal(b.kids[0], n);
});

test("нема `moveBefore`, вузол чи батько відключені, або `moveBefore` кинув — звичайна вставка, вузол той самий", () => {
  const old = parent(), n = node(); moveInto(old, n);
  const noApi = parent({ moveBefore: false });
  assert.equal(moveInto(noApi, n), "insert");
  const m = node({ isConnected: false, parentNode: old }); old.kids.push(m);
  assert.equal(moveInto(parent(), m), "insert", "вузол відключений (секція острівця зняла себе після закриття)");
  const detachedParent = parent({ connected: false });
  assert.equal(moveInto(detachedParent, node({ parentNode: old })), "insert");
  const t = node({ throws: true, parentNode: old }); old.kids.push(t);
  const q = parent();
  assert.equal(moveInto(q, t), "insert", "збій `moveBefore` не губить вузол");
  assert.equal(t.parentNode, q);
});

test("перед чужим сусідом: вузол ставиться перед ним", () => {
  const p = parent(), first = node(), second = node();
  moveInto(p, first); moveInto(p, second);
  assert.equal(moveInto(p, second, first), "moveBefore");
  assert.deepEqual(p.kids, [second, first]);
});

test("дії місця — справа оболонки, решта — контролера; список закритий", () => {
  assert.deepEqual([...SHELL_ACTS], ["place", "collapse"]);
  for (const n of ["place", "collapse"]) assert.equal(isShellAct(n), true);
  for (const n of ["send", "cancel", "queue-cancel", "way", "constructor", "", undefined]) assert.equal(isShellAct(n), false, String(n));
});

test("видимість композера: одне місце істини; у панелі лише під вкладкою «Чат», і лише коли панель відкрита й вузол у ній", () => {
  assert.equal(composerVisibleOf({ islandOpen: true }), true);
  assert.equal(composerVisibleOf({ islandOpen: true, hidden: true }), false, "сховано (середовище не готове)");
  assert.equal(composerVisibleOf({ panelOpen: true, inPanel: true, tab: "chat" }), true);
  assert.equal(composerVisibleOf({ panelOpen: true, inPanel: true, tab: "open" }), false, "вкладка карток: хост сховано");
  assert.equal(composerVisibleOf({ panelOpen: true, inPanel: false }), false, "вузол ще в секції острівця");
  assert.equal(composerVisibleOf({ panelOpen: false, inPanel: true }), false, "панель закрита");
});

test("відправок на екрані рівно одна в КОЖНОМУ порядку подій «середовище повернулось», «місце змінилось», «вкладка панелі змінилась» (є пачка, «Тут»)", () => {
  const bools = [false, true];
  let cases = 0;
  for (const ready of bools) for (const island of bools) for (const panel of bools) for (const inPanel of bools) for (const tab of ["chat", "open"]) {
    if (island && panel) continue;                         // одне місце за раз (N1)
    const hidden = !ready;                                  // середовище не готове: композер сховано, а не знищено
    const visible = composerVisibleOf({ hidden, islandOpen: island && ready, panelOpen: panel, inPanel, tab });
    const capShown = !visible;                              // торець є, коли композера не видно (є пачка; не готове — `open`)
    assert.equal(sendsOnScreen({ visible, capShown }), 1, JSON.stringify({ ready, island, panel, inPanel, tab }));
    cases += 1;
  }
  assert.ok(cases >= 20);
  assert.equal(sendsOnScreen({ visible: true, capShown: true }), 1, "навіть коли модель дала торець, видимий композер його гасить");
});
