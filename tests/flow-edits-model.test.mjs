import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { KINDS, STATUSES, AGENT_MOVES, newEdit, nextN, newEditId, addReply, setWhy, isTaken, awaiting, awaitingCount, dropEdit, landed, partitionLanded,
  groupEdits, delegateCheck, visibleChecks, restoreNote, cancelledBy, sameTarget, matches, newReplyId, kindLabel, KIND_KEYS } from "../app/flow-edits-model.js";
import { DICT } from "../app/i18n.js";

const NOW = "2026-11-27T10:00:00Z";
const mk = (o = {}) => newEdit({ id: "fe_aaaaaa", n: 1, kind: "add-edge", flow: "f", target: { edge: { from: "a", to: "b" } }, text: "Новий перехід", now: NOW, ...o });
const agent = (text, o = {}) => ({ id: "fr_a" + (o.i ?? 1) + "xxxxx", author: "AI", text, ts: NOW, agent: true });

test("види й статуси — закритий словник; статусу «draft/sent/question» більше нема", () => {
  assert.deepEqual(KINDS, ["add-flow", "add-screen", "add-edge", "add-state", "add-decision", "extract", "redirect", "relabel", "rename-flow",
    "move-flow", "remove-node", "remove-edge", "remove-flow", "anat", "note"]);
  assert.deepEqual(STATUSES, ["new", "working", "done"]);
  assert.deepEqual(AGENT_MOVES, { new: ["working", "done"], working: ["working", "done"] });
});

test("newEdit: правка власника зі статусом new і порожньою гілкою; невідомий вид — кидає", () => {
  assert.deepEqual(mk(), { id: "fe_aaaaaa", n: 1, kind: "add-edge", flow: "f", target: { edge: { from: "a", to: "b" } }, text: "Новий перехід",
    why: "", status: "new", replies: [], by: "owner", at: NOW, prev: null });
  assert.throws(() => mk({ kind: "teleport" }));
});

test("nextN і newEditId: наскрізний номер = max+1; id не збігається з наявними", () => {
  assert.equal(nextN([]), 1);
  assert.equal(nextN([{ n: 3 }, { n: 7 }, { n: 5 }]), 8);
  const taken = new Set(["fe_aaaaaa"]);
  const id = newEditId(taken, () => 0);
  assert.match(id, /^fe_[a-z0-9]{6}$/);
  assert.ok(!taken.has(id));
});

test("isTaken / awaiting / awaitingCount: взято = статус не new АБО відповідь агента; чекає = останній у гілці агент і не done", () => {
  const fresh = mk(), asked = { ...mk({ id: "fe_bbbbbb", n: 2 }), replies: [agent("Прибрати й крок?")] };
  const answered = { ...asked, id: "fe_cccccc", n: 3, replies: [agent("Прибрати й крок?"), { id: "fr_o1xxxxx", author: "Я", text: "Так", ts: NOW }] };
  const closed = { ...asked, id: "fe_dddddd", n: 4, status: "done" };
  assert.deepEqual([isTaken(fresh), isTaken(asked), isTaken({ ...fresh, status: "working" })], [false, true, true]);
  assert.deepEqual([awaiting(fresh), awaiting(asked), awaiting(answered), awaiting(closed)], [false, true, false, false]);
  assert.equal(awaitingCount([fresh, asked, answered, closed]), 1);
});

test("addReply: гілка росте лише знизу; текст 1…4000; чужі поля запису не змінюються; вхід не мутовано", () => {
  const es = [mk(), mk({ id: "fe_bbbbbb", n: 2 })];
  const r = addReply(es, "fe_aaaaaa", { author: "Я", text: "  Так, прибрати  ", now: NOW, rid: "fr_zzzzzz" });
  assert.deepEqual(r[0].replies, [{ id: "fr_zzzzzz", author: "Я", text: "Так, прибрати", ts: NOW }]);
  assert.deepEqual(r[1], es[1]);
  assert.deepEqual(es[0].replies, []);
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "Я", text: "  ", now: NOW, rid: "fr_zzzzzz" }));
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "Я", text: "x".repeat(4001), now: NOW, rid: "fr_zzzzzz" }));
  assert.throws(() => addReply(es, "fe_nope", { author: "Я", text: "x", now: NOW, rid: "fr_zzzzzz" }));
});

test("setWhy і dropEdit — лише для не-взятої правки; dropEdit віддає видалений запис (для відкату змісту)", () => {
  const d = mk(), taken = { ...mk({ id: "fe_bbbbbb", n: 2 }), status: "working" }, replied = { ...mk({ id: "fe_cccccc", n: 3 }), replies: [agent("питання")] };
  assert.equal(setWhy([d], "fe_aaaaaa", "бо так")[0].why, "бо так");
  assert.throws(() => setWhy([taken], "fe_bbbbbb", "x"));
  assert.equal(dropEdit([d, taken], "fe_aaaaaa").edit.id, "fe_aaaaaa");
  assert.deepEqual(dropEdit([d, taken], "fe_aaaaaa").edits.map((e) => e.id), ["fe_bbbbbb"]);
  assert.equal(dropEdit([taken], "fe_bbbbbb"), null, "взяту правку видалити не можна (Р10) — лише повернення через історію");
  assert.equal(dropEdit([replied], "fe_cccccc"), null, "відповідь агента в гілці = взято");
});

test("landed: спільна фікстура (та сама, що в Python) — кожен вид і кожен випадок", () => {
  const cases = JSON.parse(readFileSync(new URL("./fixtures/flow-edit-landed.json", import.meta.url), "utf8"));
  assert.equal(cases.length, 53, "перегенеруйте фікстуру: node tests/fixtures/gen-flow-edit-landed.mjs");
  for (const k of KINDS) {
    assert.ok(cases.some((c) => c.edit.kind === k && c.expect), "«так» для " + k);
    if (k !== "note") assert.ok(cases.some((c) => c.edit.kind === k && !c.expect), "«ні» для " + k);
  }
  for (const c of cases) assert.equal(landed(c.raw, c.edit, c.edits ?? []), c.expect, c.name);
});

test("partitionLanded: осиротілими вважаються лише new без позначки; working/done — ніколи; нечитний raw — нічого не ховаємо (unverified)", () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [], edges: [{ from: "a", to: "b", draft: true }] }] };
  const here = mk(), lost = mk({ id: "fe_bbbbbb", n: 2, target: { edge: { from: "x", to: "y" } } });
  const taken = { ...lost, id: "fe_cccccc", n: 3, status: "working" };
  const p = partitionLanded([here, lost, taken], raw);
  assert.deepEqual([p.live.map((e) => e.n), p.orphans.map((e) => e.n), p.unverified], [[1, 3], [2], false]);
  const q = partitionLanded([here, lost], null);
  assert.deepEqual([q.live.length, q.orphans.length, q.unverified], [2, 0, true]);
});

test("groupEdits: awaiting / active / done / checks; пошук за текстом, відповіддю, екраном (titleOf) і #номером", () => {
  const asked = { ...mk({ id: "fe_bbbbbb", n: 5, text: "Додав стан" }), replies: [agent("Це прибере крок")] };
  const es = [mk({ n: 6 }), asked, { ...mk({ id: "fe_cccccc", n: 3 }), status: "done", replies: [agent("зроблено")] }, { ...mk({ id: "fe_dddddd", n: 2 }), status: "working" }];
  const checks = [{ code: "no-end", flow: "f", ref: null, text: "У флоу немає Фініша" }];
  const g = groupEdits(es, checks, { query: "", titleOf: () => "" });
  assert.deepEqual([g.awaiting.map((e) => e.n), g.active.map((e) => e.n), g.done.map((e) => e.n), g.checks.length], [[5], [6, 2], [3], 1]);
  assert.deepEqual(groupEdits(es, [], { query: "#2", titleOf: () => "" }).active.map((e) => e.n), [2]);
  assert.deepEqual(groupEdits(es, [], { query: "прибере", titleOf: () => "" }).awaiting.map((e) => e.n), [5], "пошук і по відповідях");
  assert.deepEqual(groupEdits(es, [], { query: "Реєстрація", titleOf: (e) => (e.n === 6 ? "Реєстрація" : "") }).active.map((e) => e.n), [6]);
});

test("delegateCheck: перевірка → правка note з target.check; уже доручена (не done) зникає з «Канвас помітив»", () => {
  const c = { code: "dead-end", flow: "f", ref: "n", text: "«Екран» — глухий кут" };
  const e = delegateCheck(c, { id: "fe_aaaaaa", n: 9, now: NOW });
  assert.deepEqual([e.kind, e.flow, e.target.check, e.text, e.status], ["note", "f", { code: "dead-end", ref: "n" }, c.text, "new"]);
  assert.deepEqual(visibleChecks([c], [e]), [], "доручена — не показується двічі");
  assert.deepEqual(visibleChecks([c], [{ ...e, status: "done" }]), [c], "зроблена, а перевірка ще бачить проблему — показується знову");
});

test("visibleChecks: anat-draft (з layer/anatText) не дублює правку kind=anat, що вже є (I6)", () => {
  const c = { code: "anat-draft", flow: null, ref: "home", layer: "inplace", anatText: "X", text: "Home · На місці: X" };
  const e = { ...mk({ kind: "anat", target: { page: "home", layer: "inplace", text: "X" } }), status: "working" };
  assert.deepEqual(visibleChecks([c], [e]), []);
  assert.deepEqual(visibleChecks([{ ...c, anatText: "Y" }], [e]).length, 1, "інший текст — інша перевірка");
});

test("restoreNote + cancelledBy: запис про повернення несе id правок, що після повернення не приземлені (new/working); done не скасовується", () => {
  const raw = { version: 3, flows: [{ id: "f", nodes: [], edges: [{ from: "a", to: "b", draft: true }] }] };
  const keep = mk(), gone = mk({ id: "fe_bbbbbb", n: 2, target: { edge: { from: "x", to: "y" } } });
  const doneGone = { ...gone, id: "fe_cccccc", n: 3, status: "done" }, wk = { ...gone, id: "fe_dddddd", n: 4, status: "working" };
  assert.deepEqual(cancelledBy([keep, gone, doneGone, wk], raw), ["fe_bbbbbb", "fe_dddddd"]);
  const n = restoreNote({ id: "fe_eeeeee", n: 5, now: NOW, sha: "a1b2c3d4e5", at: "2026-11-27T09:00:00+01:00", cancels: ["fe_bbbbbb", "fe_dddddd"], t: (k) => k });
  assert.deepEqual([n.kind, n.status, n.flow, n.target.restore], ["note", "new", "", { sha: "a1b2c3d4e5", at: "2026-11-27T09:00:00+01:00", cancels: ["fe_bbbbbb", "fe_dddddd"] }]);
});

/* Мутації (усі червоні): isTaken/awaiting/dropEdit/setWhy/addReply/newEditId/partition/group/cancelledBy/visibleChecks/landed (по видах і перекриття)/sameTarget/matches.
   Свідомо ПРИБРАНО як еквівалентні: охоронець `o.id !== edit.id` у перекритті (недосяжний при `o.n > edit.n` без дубля id) і окремий `VALUE_KINDS`
   (його роботу вже робить `sameTarget`, тест «існувальні види — не значеннєві»). */

/* ═══ Додаткові перевірки правил (кожне — для своєї мутації) ═══ */

const deepFreeze = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const v3 = (flows, pages = {}) => ({ version: 3, pages, flows });
const fl = (nodes = [], edges = [], extra = {}) => ({ id: "f", title: "F", nodes, edges, ...extra });

test("кожен вид має підпис в обох мовах; KIND_KEYS покриває рівно KINDS", () => {
  assert.deepEqual(Object.keys(KIND_KEYS), KINDS);
  for (const k of KINDS) for (const l of ["uk", "en"]) assert.equal(typeof DICT[l][KIND_KEYS[k]], "string", `${l}/${k}`);
  assert.equal(kindLabel("add-edge"), DICT.uk.feKindAddEdge);
  assert.equal(kindLabel("teleport"), "teleport", "невідомий вид — сам рядок, не кидає");
});

test("newEdit: валідація полів (id, n, flow, target, text)", () => {
  for (const bad of [{ id: "" }, { n: 0 }, { n: 1.5 }, { flow: null }, { target: null }, { target: [] }, { text: 5 }]) assert.throws(() => mk(bad), JSON.stringify(bad));
  assert.equal(mk({ flow: "" }).flow, "", "порожній флоу дозволено (нотатка про повернення)");
});

test("newEditId / newReplyId: префікс, колізія вирішується (постійний генератор не зациклюється)", () => {
  assert.match(newReplyId(new Set(), () => 0.5), /^fr_[a-z0-9]{6}$/);
  const id = newEditId(new Set(["fe_aaaaaa"]), () => 0);
  assert.notEqual(id, "fe_aaaaaa");
  assert.throws(() => newEditId({ has: () => true }, () => 0), "50 спроб, далі кидає");
});

test("nextN: ігнорує сміття (не-числа, дроби)", () => {
  assert.equal(nextN([{ n: "9" }, null, { n: 2.5 }, { n: 4 }]), 5);
});

test("addReply: вхід (заморожений) не мутується; дубль id відповіді й занадто довгий автор — кидає; порожній автор — кидає", () => {
  const es = deepFreeze([mk()]);
  const r = addReply(es, "fe_aaaaaa", { author: "Я", text: "а", now: NOW, rid: "fr_aaaaaa" });
  assert.throws(() => addReply(r, "fe_aaaaaa", { author: "Я", text: "б", now: NOW, rid: "fr_aaaaaa" }), "дубль rid");
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "я".repeat(201), text: "б", now: NOW, rid: "fr_bbbbbb" }));
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "", text: "б", now: NOW, rid: "fr_bbbbbb" }));
  assert.equal(addReply(es, "fe_aaaaaa", { author: "я".repeat(200), text: "x".repeat(4000), now: NOW, rid: "fr_cccccc" })[0].replies.length, 1, "межі включно");
  assert.equal(r[0].replies[0].agent, undefined, "відповідь власника не несе agent");
  const r2 = addReply(r, "fe_aaaaaa", { author: "Я", text: "б", now: NOW, rid: "fr_dddddd" });
  assert.deepEqual(r2[0].replies.map((x) => x.text), ["а", "б"], "додається знизу");
});

test("setWhy / dropEdit: невідомий id; межа довжини; вхід не мутується", () => {
  const es = deepFreeze([mk()]);
  assert.throws(() => setWhy(es, "fe_nope", "x"));
  assert.throws(() => setWhy(es, "fe_aaaaaa", "x".repeat(4001)));
  assert.equal(setWhy(es, "fe_aaaaaa", "x".repeat(4000))[0].why.length, 4000);
  assert.equal(dropEdit(es, "fe_nope"), null);
  assert.equal(dropEdit(es, "fe_aaaaaa").edits.length, 0);
  assert.equal(es.length, 1);
});

test("isTaken: відповідь власника в гілці не робить правку взятою; сміттєві replies не кидають", () => {
  const e = { ...mk(), replies: [{ id: "fr_o1xxxxx", author: "Я", text: "дописав", ts: NOW }] };
  assert.equal(isTaken(e), false);
  assert.equal(isTaken({ ...mk(), replies: "x" }), false);
  assert.equal(awaiting({ ...mk(), replies: null }), false);
  assert.equal(isTaken({ ...mk(), replies: [agent("q")] }), true);
});

test("sameTarget: relabel — сутність і поле; redirect — ребро до/після; різні види й відсутні цілі — ні; симетрична", () => {
  const r = (t) => ({ kind: "relabel", target: t });
  const e1 = { from: "a", to: "b" };
  assert.ok(sameTarget(r({ edge: e1, field: "label" }), r({ edge: { ...e1 }, field: "label" })));
  assert.ok(sameTarget(r({ edge: e1, field: "label" }), r({ edge: { ...e1, el: null }, field: "label" })), "el null ≡ відсутній");
  assert.ok(!sameTarget(r({ edge: e1, field: "label" }), r({ edge: { ...e1, el: "btn" }, field: "label" })), "інший el");
  assert.ok(!sameTarget(r({ edge: e1, field: "label" }), r({ edge: e1, field: "when" })), "інше поле");
  assert.ok(!sameTarget(r({ edge: e1, field: "label" }), r({ edge: { from: "a", to: "c" }, field: "label" })), "інше ребро");
  assert.ok(!sameTarget(r({ edge: e1, field: "label" }), r({ node: "a", field: "label" })), "ребро ≠ вузол");
  assert.ok(sameTarget(r({ node: "n", field: "label" }), r({ node: "n", field: "label" })));
  assert.ok(!sameTarget(r({ node: "n", field: "label" }), r({ node: "m", field: "label" })));
  assert.ok(!sameTarget(r({ node: "n", state: "s1", field: "label" }), r({ node: "n", state: "s2", field: "label" })));
  assert.ok(!sameTarget(r({ flow: "f", field: "label" }), r({ flow: "g", field: "label" })));
  const rn = (flow) => ({ kind: "rename-flow", target: { flow, next: "x" } }), mv = (flow) => ({ kind: "move-flow", target: { flow } });
  assert.ok(sameTarget(rn("f"), rn("f")) && !sameTarget(rn("f"), rn("g")));
  assert.ok(sameTarget(mv("f"), mv("f")) && !sameTarget(mv("f"), mv("g")));
  assert.ok(!sameTarget(rn("f"), mv("f")), "різні види");
  assert.ok(!sameTarget(rn(undefined), rn(undefined)), "без цілі — не та сама ціль");
  const rd = (edge, end, to) => ({ kind: "redirect", target: { edge, end, to: { node: to, state: null } } });
  const first = rd({ from: "a", to: "b" }, "to", "c");
  assert.ok(sameTarget(first, rd({ from: "a", to: "b" }, "to", "z")), "те саме ребро до правки");
  assert.ok(sameTarget(first, rd({ from: "a", to: "c" }, "to", "d")), "ребро після першої правки");
  assert.ok(sameTarget(rd({ from: "a", to: "c" }, "to", "d"), first), "симетрично");
  assert.ok(!sameTarget(first, rd({ from: "a", to: "b" }, "from", "c")), "інший кінець");
  assert.ok(!sameTarget(first, rd({ from: "x", to: "y" }, "to", "d")), "чуже ребро");
  assert.ok(!sameTarget(null, first));
  assert.ok(!sameTarget({ kind: "add-edge", target: { edge: e1 } }, { kind: "add-edge", target: { edge: e1 } }), "існувальні види — не значеннєві");
});

test("landed: add-state — стан іншого вузла не рахується; remove-node зі станом; relabel стану/питання/флоу; redirect зі станом", () => {
  const as = ed_("add-state", { node: "n1", state: "st1" });
  assert.equal(landed(v3([fl([{ id: "n2", states: [{ id: "st1" }] }, { id: "n1" }])]), as), false);
  const rm = ed_("remove-node", { node: "n1", state: "st1" });
  assert.equal(landed(v3([fl([{ id: "n1", states: [{ id: "st1", removing: true }] }])]), rm), true);
  assert.equal(landed(v3([fl([{ id: "n1", states: [{ id: "st1" }] }])]), rm), false, "стан є без removing; сам вузол removing не рахується");
  assert.equal(landed(v3([fl([{ id: "n1", removing: true, states: [{ id: "st1" }] }])]), rm), false);
  assert.equal(landed(v3([fl([{ id: "n1", states: [] }])]), rm), true, "стану нема — зник");
  const rs = ed_("relabel", { node: "n1", state: "st1", field: "label", next: "Порожньо" });
  assert.equal(landed(v3([fl([{ id: "n1", states: [{ id: "st1", label: "Порожньо" }] }])]), rs), true);
  assert.equal(landed(v3([fl([{ id: "n1", states: [{ id: "st1", label: "X" }] }])]), rs), false);
  assert.equal(landed(v3([fl([{ id: "n1", states: [] }])]), rs), false, "цілі нема — не приземлилось");
  const rq = ed_("relabel", { node: "d1", field: "question", next: "Так?" });
  assert.equal(landed(v3([fl([{ id: "d1", question: "Так?" }])]), rq), true);
  assert.equal(landed(v3([fl([{ id: "d1" }])]), rq), false);
  const rf = ed_("relabel", { flow: "f", field: "label", next: "Нова" });
  assert.equal(landed(v3([fl([], [], { title: "Нова" })]), rf), true, "підпис флоу — title");
  const rc = ed_("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "" });
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b" }])]), rc), true, "очищення підпису: відсутнє поле ≡ порожнє");
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b" }])]), ed_("relabel", { edge: { from: "a", to: "b" }, field: "kind", next: "go" })), true, "kind за замовчуванням go");
  const rd = ed_("redirect", { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: "st1" } });
  assert.equal(landed(v3([fl([], [{ from: "a", to: "c#st1" }])]), rd), true);
  assert.equal(landed(v3([fl([], [{ from: "a", to: "c" }])]), rd), false, "кінець без стану ≠ зі станом");
  const rdEl = ed_("redirect", { edge: { from: "a", to: "b", el: "btn" }, end: "to", to: { node: "c", state: null } });
  assert.equal(landed(v3([fl([], [{ from: "a", to: "c", el: "other" }])]), rdEl), false, "el має збігатися");
});

test("landed: edit.flow шукається у своєму флоу; move-flow null/відсутній parent однаково; remove-flow/anat на покручених даних", () => {
  assert.equal(landed(v3([fl([{ id: "n1" }])]), ed_("add-screen", { node: "n1" }, { flow: "other" })), false, "флоу правки не існує");
  assert.equal(landed(v3([fl([], [], { parent: null })]), ed_("move-flow", { flow: "f", parent: null, after: null })), true);
  assert.equal(landed(v3([fl([], [], { parent: "p" })]), ed_("move-flow", { flow: "f", parent: null, after: null })), false);
  assert.equal(landed(v3([], { home: { anat: "не список" } }), ed_("anat", { page: "home", layer: "go", text: "X" }, { flow: "" })), false);
  assert.equal(landed(v3([], { home: { anat: [{ layer: "go", text: "X" }] } }), ed_("anat", { page: "home", layer: "input", text: "X" }, { flow: "" })), false, "інший шар");
  assert.equal(landed(v3([], { home: { anat: [{ layer: "go", text: "Y" }] } }), ed_("anat", { page: "home", layer: "go", text: "X" }, { flow: "" })), false, "інший текст");
});

test("landed: ніколи не кидає на покручених вході/raw; невідомий вид — false; не-v3 — false (крім note)", () => {
  const junk = [null, undefined, 5, "x", [], {}, { version: 3 }, { version: 3, flows: [null, 7, "x", { id: "f", nodes: "no", edges: [null] }] },
    { version: 2, flows: [] }, { version: 3, flows: {} }];
  for (const raw of junk) for (const k of KINDS) for (const target of [{}, null, { edge: null, node: 5 }]) {
    assert.doesNotThrow(() => landed(raw, { id: "x", n: 1, kind: k, flow: "f", target, status: "new" }, [null, 5]), `${k}`);
  }
  assert.equal(landed(v3([fl()]), { id: "x", n: 1, kind: "teleport", flow: "f", target: {} }), false);
  assert.equal(landed(v3([fl()]), null), false);
  assert.equal(landed({ version: 2, flows: [fl([{ id: "n1" }])] }, ed_("add-screen", { node: "n1" })), false);
  assert.equal(landed({ version: 2, flows: [] }, ed_("note", { flow: "f" })), true);
});

test("landed: перекриття — той самий запис і запис іншого виду цілі не перекривають; edits не масив — не кидає", () => {
  const a = ed_("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "Далі" });
  const raw = v3([fl([], [{ from: "a", to: "b", label: "Інше" }])]);
  assert.equal(landed(raw, a, [a]), false, "сам себе не перекриває (id збігається, n не більший)");
  assert.equal(landed(raw, a, [a, { ...a, id: "fe_zzzzzz" }]), false, "рівний n не перекриває: потрібен ПІЗНІШИЙ");
  assert.equal(landed(raw, a, [a, { ...a, id: "fe_zzzzzz", n: 2, kind: "remove-edge", target: { edge: { from: "a", to: "b" } } }]), false, "інший вид");
  assert.equal(landed(raw, a, [{ ...a, id: "fe_zzzzzz", n: 2 }]), true, "перекриття діє й без самого запису в списку");
  assert.equal(landed(raw, a, "не масив"), false);
  const add = ed_("add-edge", { edge: { from: "x", to: "y" } });
  assert.equal(landed(v3([fl()]), add, [add, { ...add, id: "fe_zzzzzz", n: 2 }]), false, "існувальні види перекриттям не рятуються");
});

test("partitionLanded: перекритий relabel не осирота; порядок зберігається; вхід не мутується", () => {
  const raw = v3([fl([], [{ from: "a", to: "b", label: "Готово" }])]);
  const r1 = { ...mk({ kind: "relabel", target: { edge: { from: "a", to: "b" }, field: "label", next: "Далі" } }) };
  const r2 = { ...mk({ id: "fe_bbbbbb", n: 2, kind: "relabel", target: { edge: { from: "a", to: "b" }, field: "label", next: "Готово" } }) };
  const lost = mk({ id: "fe_cccccc", n: 3, target: { edge: { from: "x", to: "y" } } });
  const input = deepFreeze([lost, r2, r1]);
  const p = partitionLanded(input, raw);
  assert.deepEqual([p.live.map((e) => e.n), p.orphans.map((e) => e.n)], [[2, 1], [3]]);
  assert.deepEqual(partitionLanded(undefined, raw), { live: [], orphans: [], unverified: false });
  assert.deepEqual(partitionLanded([lost], { flows: [] }).unverified, true, "v1 — не перевірено");
});

test("cancelledBy: нечитний raw → нічого; перекритий relabel не скасовується; порядок — як у журналі", () => {
  const lost = mk({ id: "fe_bbbbbb", n: 2, target: { edge: { from: "x", to: "y" } } });
  assert.deepEqual(cancelledBy([lost], null), []);
  assert.deepEqual(cancelledBy([lost], { flows: [] }), []);
  assert.deepEqual(cancelledBy([lost], v3([fl()])), ["fe_bbbbbb"]);
  assert.deepEqual(cancelledBy([lost, mk({ id: "fe_aaaaaa", n: 1, kind: "note", target: { flow: "f" } })], v3([fl()])), ["fe_bbbbbb"], "note завжди приземлена");
});

test("restoreNote: текст через t(...) з коротким sha; cancels копіюється", () => {
  const cancels = ["fe_bbbbbb"];
  const n = restoreNote({ id: "fe_eeeeee", n: 5, now: NOW, sha: "a1b2c3d4e5f6", at: "A", cancels, t: (k, a, b) => `${k}|${a}|${b}` });
  assert.equal(n.text, "feRestoreText|a1b2c3d4|A");
  cancels.push("x");
  assert.deepEqual(n.target.restore.cancels, ["fe_bbbbbb"]);
});

test("matches: #N — точний номер (не підрядок), без регістру, why, відповіді, titleOf; порожній запит — усе", () => {
  const e = { ...mk({ n: 2, text: "Новий Перехід" }), why: "Бо Так", replies: [agent("Відповідь агента")] };
  assert.ok(matches(e, "#2") && !matches(e, "#12") && !matches({ ...e, n: 12 }, "#2"));
  assert.ok(matches(e, "новий перехід") && matches(e, "БО так") && matches(e, "агента") && matches(e, "  "));
  assert.ok(matches(e, "реєстрація", () => "Реєстрація") && !matches(e, "реєстрація"));
  assert.ok(!matches(e, "відсутнє"));
});

test("groupEdits: done лише за статусом; awaiting (не done) окремо; порядок за n спадним; вхід не мутується; checks — копія", () => {
  const a = { ...mk({ id: "fe_bbbbbb", n: 5 }), replies: [agent("?")] }, doneAsk = { ...a, id: "fe_cccccc", n: 9, status: "done" };
  const es = deepFreeze([mk({ n: 1 }), a, doneAsk, mk({ id: "fe_dddddd", n: 7 })]);
  const g = groupEdits(es, [{ code: "x" }], { query: "" });
  assert.deepEqual([g.awaiting.map((e) => e.n), g.active.map((e) => e.n), g.done.map((e) => e.n)], [[5], [7, 1], [9]]);
  const cs = [{ code: "x" }];
  assert.notEqual(groupEdits([], cs).checks, cs);
  assert.deepEqual(groupEdits(undefined, undefined), { awaiting: [], active: [], done: [], checks: [] });
});

test("delegateCheck: порожній flow → \"\"; ref null; текст = текст перевірки", () => {
  const e = delegateCheck({ code: "anat-draft", flow: null, ref: "home", text: "T" }, { id: "fe_aaaaaa", n: 1, now: NOW });
  assert.deepEqual([e.flow, e.target, e.text], ["", { flow: "", check: { code: "anat-draft", ref: "home" } }, "T"]);
  assert.equal(delegateCheck({ code: "no-end", flow: "f", text: "T" }, { id: "fe_aaaaaa", n: 1, now: NOW }).target.check.ref, null);
});

test("visibleChecks: інший код/ref не ховає; null ≡ відсутній ref; anat-remove не ховає; anat зі «new» ховає; done anat не ховає", () => {
  const c = { code: "dead-end", flow: "f", ref: "n", text: "T" };
  const note = (code, ref, o = {}) => ({ ...mk({ kind: "note", target: { flow: "f", check: { code, ref } } }), ...o });
  assert.equal(visibleChecks([c], [note("dead-end", "m")]).length, 1, "інший ref");
  assert.equal(visibleChecks([c], [note("no-end", "n")]).length, 1, "інший код");
  assert.equal(visibleChecks([{ code: "no-end", flow: "f", text: "T" }], [note("no-end", null)]).length, 0, "null ≡ відсутній");
  const ac = { code: "anat-draft", flow: null, ref: "home", layer: "go", anatText: "X", text: "T" };
  const an = (t, o = {}) => ({ ...mk({ kind: "anat", target: { page: "home", layer: "go", text: "X", ...t } }), ...o });
  assert.equal(visibleChecks([ac], [an({ remove: true })]).length, 1, "правка «прибрати» пункт не будує");
  assert.equal(visibleChecks([ac], [an({})]).length, 0, "new");
  assert.equal(visibleChecks([ac], [an({}, { status: "done" })]).length, 1);
  assert.equal(visibleChecks([ac], [an({ layer: "input" })]).length, 1, "інший шар");
  assert.equal(visibleChecks([ac], [an({ page: "other" })]).length, 1, "інша сторінка");
  assert.equal(visibleChecks([c], [an({})]).length, 1, "anat-правка не ховає перевірки інших кодів");
  assert.equal(visibleChecks(undefined, undefined).length, 0);
});

function ed_(kind, target, o = {}) { return { id: "fe_aaaaaa", n: 1, kind, flow: "f", target, status: "new", replies: [], ...o }; }
