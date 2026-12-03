import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { KINDS, STATUSES, AGENT_MOVES, newEdit, nextN, newEditId, addReply, setWhy, setText, isTaken, awaiting, awaitingCount, dropEdit, landed, partitionLanded,
  groupEdits, delegateCheck, visibleChecks, restoreNote, cancelledBy, sameTarget, matches, newReplyId, kindLabel, KIND_KEYS,
  isV3, REPLIES_MAX, TEXT_MAX, REPLY_MAX, WHY_MAX, JSON_MAX, PREV_MAX, AUTHOR_MAX } from "../app/flow-edits-model.js";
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
  assert.equal(cases.length, 291, "перегенеруйте фікстуру: node tests/fixtures/gen-flow-edit-landed.mjs");
  for (const k of KINDS) {
    assert.ok(cases.some((c) => c.edit?.kind === k && c.expect), "«так» для " + k);
    if (k !== "note") assert.ok(cases.some((c) => c.edit?.kind === k && !c.expect), "«ні» для " + k);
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

test("setText: нотатка без відповіді агента — текст обрізаний; взята, не нотатка, порожній, задовгий — кидає; вхід не мутується", () => {
  const n = mk({ kind: "note", target: { flow: "f" } });
  const es = deepFreeze([n, mk({ id: "fe_bbbbbb", n: 2, kind: "note", target: { flow: "f" } }), { ...mk({ id: "fe_cccccc", n: 3, kind: "note", target: { flow: "f" } }), status: "working" },
    { ...mk({ id: "fe_dddddd", n: 4, kind: "note", target: { flow: "f" } }), replies: [agent("питання")] }, mk({ id: "fe_eeeeee", n: 5 })]);
  const r = setText(es, "fe_aaaaaa", "  уточнене  ");
  assert.equal(r[0].text, "уточнене");
  assert.deepEqual(r[1], es[1]);
  assert.equal(es[0].text, "Новий перехід");
  const msg = (f) => { try { f(); } catch (e) { return e.message; } return null; };
  assert.equal(msg(() => setText(es, "fe_nope", "x")), "edit: fe_nope");
  assert.equal(msg(() => setText(es, "fe_cccccc", "x")), "taken");
  assert.equal(msg(() => setText(es, "fe_dddddd", "x")), "taken");
  assert.equal(msg(() => setText(es, "fe_eeeeee", "x")), "kind");
  assert.equal(msg(() => setText(es, "fe_aaaaaa", "   ")), "text");
  assert.equal(msg(() => setText(es, "fe_aaaaaa", 5)), "text");
  assert.equal(msg(() => setText(es, "fe_aaaaaa", "x".repeat(TEXT_MAX + 1))), "text");
  assert.equal(msg(() => setText(es, "fe_aaaaaa", "a\uD800b")), "text");
  assert.equal(setText(es, "fe_aaaaaa", "x".repeat(TEXT_MAX))[0].text.length, TEXT_MAX);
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
  assert.equal(isTaken({ ...mk(), replies: "x" }), true, "replies не список — узято (безпечний бік)");
  assert.equal(awaiting({ ...mk(), replies: null }), false);
  assert.equal(isTaken({ ...mk(), replies: [agent("q")] }), true);
});

test("sameTarget: relabel — сутність і поле; redirect — ребро до/після; різні види й відсутні цілі — ні; симетрична", () => {
  const r = (t) => ({ kind: "relabel", flow: "f", target: t });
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
  const rd = (edge, end, to, flow = "f") => ({ kind: "redirect", flow, target: { edge, end, to: { node: to, state: null } } });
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

/* ═══ Виправлення за ревʼю Т-Б3 ═══ */

test("I1 sameTarget: relabel (вузол/ребро/стан) і redirect — лише в межах одного флоу; rename/move — глобальні id", () => {
  const rl = (flow, t) => ({ kind: "relabel", flow, target: t });
  assert.ok(sameTarget(rl("f", { node: "n", field: "label" }), rl("f", { node: "n", field: "label" })));
  assert.ok(!sameTarget(rl("f", { node: "n", field: "label" }), rl("g", { node: "n", field: "label" })), "вузол");
  assert.ok(!sameTarget(rl("f", { edge: { from: "a", to: "b" }, field: "label" }), rl("g", { edge: { from: "a", to: "b" }, field: "label" })), "ребро");
  assert.ok(!sameTarget(rl("f", { node: "n", state: "s", field: "label" }), rl("g", { node: "n", state: "s", field: "label" })), "стан");
  assert.ok(sameTarget(rl("f", { flow: "x", field: "label" }), rl("g", { flow: "x", field: "label" })), "підпис флоу — глобальний id");
  const rd = (flow) => ({ kind: "redirect", flow, target: { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } } });
  assert.ok(sameTarget(rd("f"), rd("f")) && !sameTarget(rd("f"), rd("g")));
  assert.ok(!sameTarget(rd(undefined), rd(undefined)), "без флоу — не та сама ціль");
  const rn = (flow) => ({ kind: "rename-flow", flow, target: { flow: "x", next: "y" } });
  assert.ok(sameTarget(rn("f"), rn("g")));
  assert.ok(!sameTarget(rl("f", { field: "label" }), rl("f", { field: "label" })), "без цілі");
  assert.ok(!sameTarget(rl("f", { node: "n", field: "id" }), rl("f", { node: "n", field: "id" })), "поле поза словником");
  assert.ok(!sameTarget(rl("f", { node: "n", state: "s", field: "label" }), rl("f", { node: "n", field: "label" })), "стан ≠ вузол");
  assert.ok(!sameTarget(rl("f", { state: "s", field: "label" }), rl("f", { state: "s", field: "label" })), "голий state — недійсна ціль");
  assert.ok(!sameTarget(rl("f", { flow: "x", field: "label" }), rl("g", { flow: "x", field: "when" })), "підпис флоу: інше поле");
  const noFlow = (t) => ({ kind: "relabel", target: t });
  assert.ok(!sameTarget(noFlow({ edge: { from: "a", to: "b" }, field: "label" }), noFlow({ edge: { from: "a", to: "b" }, field: "label" })), "ребро без edit.flow");
});

test("I2 redirect from: el ребра не береться; to: береться", () => {
  const from = ed_("redirect", { edge: { from: "a", to: "b", el: "btn" }, end: "from", to: { node: "c", state: null } });
  assert.equal(landed(v3([fl([], [{ from: "c", to: "b" }])]), from), true);
  const to = ed_("redirect", { edge: { from: "a", to: "b", el: "btn" }, end: "to", to: { node: "c", state: null } });
  assert.equal(landed(v3([fl([], [{ from: "a", to: "c" }])]), to), false);
  assert.equal(landed(v3([fl([], [{ from: "a", to: "c", el: "btn" }])]), to), true);
});

test("I3 читання не кидає: groupEdits/matches/awaitingCount/nextN/visibleChecks на сміттєвих входах", () => {
  const bad = [undefined, null, "ab", 5, {}, [null], [5, "x", [], null]];
  for (const x of bad) {
    assert.doesNotThrow(() => groupEdits(x, x), String(x));
    assert.doesNotThrow(() => awaitingCount(x));
    assert.doesNotThrow(() => nextN(x));
    assert.doesNotThrow(() => visibleChecks(x, x));
    assert.doesNotThrow(() => visibleChecks([{ code: "a" }], x));
    assert.doesNotThrow(() => visibleChecks(x, [mk()]));
  }
  assert.equal(nextN("ab"), 1);
  assert.equal(nextN({}), 1);
  assert.equal(nextN([null, { n: 2 }]), 3);
  assert.equal(awaitingCount({}), 0);
  assert.equal(awaitingCount("ab"), 0);
  assert.equal(awaitingCount([null, "x", { ...mk(), replies: [agent("?")] }]), 1);
  const g = groupEdits([null, 5, "x", mk({ n: 2 }), []], [null, { code: "x" }, 5, "y"]);
  assert.deepEqual([g.active.map((e) => e.n), g.awaiting.length, g.done.length, g.checks], [[2], 0, 0, [{ code: "x" }]]);
  assert.deepEqual(groupEdits("ab", {}), { awaiting: [], active: [], done: [], checks: [] });
  assert.equal(matches(null, ""), false);
  assert.equal(matches("x", "x"), false);
  assert.equal(matches(undefined, "#1"), false);
  assert.equal(matches([], ""), false);
  assert.deepEqual(visibleChecks([null, { code: "a" }, 5], [null, 5, "x"]), [{ code: "a" }]);
  assert.deepEqual(visibleChecks({}, undefined), []);
  assert.deepEqual(visibleChecks([{ code: "a" }], "ab"), [{ code: "a" }]);
});

test("I4 partitionLanded: new із відповіддю агента — не осиротіла; чистий new без позначки — осиротіла; cancelledBy лишається new+working", () => {
  const raw = v3([fl()]);
  const asked = { ...mk({ id: "fe_bbbbbb", n: 2, target: { edge: { from: "x", to: "y" } } }), replies: [agent("уточніть")] };
  const bare = mk({ id: "fe_cccccc", n: 3, target: { edge: { from: "x", to: "y" } } });
  const p = partitionLanded([asked, bare], raw);
  assert.deepEqual([p.live.map((e) => e.n), p.orphans.map((e) => e.n)], [[2], [3]]);
  assert.deepEqual(cancelledBy([asked, bare], raw), ["fe_bbbbbb", "fe_cccccc"], "cancelledBy: new+working, фільтрує контролер Т-Б5c");
  assert.deepEqual(partitionLanded([null, 5], raw).live, [null, 5], "не-об'єкти — не осиротілі");
});

test("I5 перекриття: цілий лише `n` (і o.n, і edit.n); \"1\", true, відсутній — без перекриття", () => {
  const raw = v3([fl([], [{ from: "a", to: "b", label: "Готово" }])]);
  const base = (o) => ed_("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "Далі" }, o);
  const later = ed_("relabel", { edge: { from: "a", to: "b" }, field: "label", next: "Готово" }, { id: "fe_bbbbbb", n: 2 });
  assert.equal(landed(raw, base({}), [later]), true);
  for (const n of ["1", true, undefined, 1.5, null]) assert.equal(landed(raw, base({ n }), [later]), false, String(n));
  for (const n of ["2", 2.5, undefined, true, null, 1]) assert.equal(landed(raw, base({}), [{ ...later, n }]), false, String(n));
});

test("M1 relabel: поле лише label|question|when|kind", () => {
  for (const field of ["id", "text", "removing", "draft", "", undefined, 5]) {
    assert.equal(landed(v3([fl([{ id: "n1", [field]: "x" }])]), ed_("relabel", { node: "n1", field, next: "x" })), false, String(field));
  }
  for (const field of ["label", "question", "when", "kind"]) {
    assert.equal(landed(v3([fl([{ id: "n1", [field]: "x" }])]), ed_("relabel", { node: "n1", field, next: "x" })), true, field);
  }
});

test("M2 відсутні id не збігаються з відсутніми", () => {
  assert.equal(landed(v3([{ nodes: [] }]), ed_("add-flow", {})), false);
  assert.equal(landed(v3([fl([{ label: "x" }])]), ed_("add-screen", {})), false);
  assert.equal(landed(v3([fl([], [{}])]), ed_("add-edge", { edge: {} })), false);
  assert.equal(landed(v3([fl([{ states: [{}] }])]), ed_("add-state", {})), false);
  assert.equal(landed(v3([fl([{ label: "x" }])]), ed_("remove-node", {})), false);
  assert.equal(landed(v3([fl()]), ed_("remove-edge", {})), false);
  assert.equal(landed(v3([fl()]), ed_("remove-flow", {})), false);
  assert.equal(landed(v3([], { home: { anat: [{}] } }), ed_("anat", {})), false);
});

test("M3/M4: el:\"\" ≡ відсутній в edgeIn і edgeEq; rename-flow — той самий norm", () => {
  // ревʼю Т-Б5b: edgeIn ТОЧНИЙ — `el:""` посилання збігається лише з ребром БЕЗ el (не з будь-яким from→to)
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b", el: "btn" }])]), ed_("add-edge", { edge: { from: "a", to: "b", el: "" } })), false);
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b" }])]), ed_("add-edge", { edge: { from: "a", to: "b", el: "" } })), true);
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b", el: "" }])]), ed_("add-edge", { edge: { from: "a", to: "b", el: null } })), true);
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b" }])]), ed_("remove-edge", { edge: { from: "a", to: "b", el: "" } })), false, "ребро без el є й без removing");
  assert.equal(landed(v3([fl([], [{ from: "a", to: "b", el: "btn" }])]), ed_("remove-edge", { edge: { from: "a", to: "b", el: "" } })), true, "ребра з таким ref нема");
  const r = (el) => ({ kind: "relabel", flow: "f", target: { edge: { from: "a", to: "b", el }, field: "label" } });
  assert.ok(sameTarget(r(""), r(undefined)) && sameTarget(r(null), r("")) && !sameTarget(r("x"), r("")));
  assert.equal(landed(v3([{ id: "f", nodes: [] }]), ed_("rename-flow", { flow: "f", next: "" })), true);
  assert.equal(landed(v3([fl([], [], { title: "" })]), ed_("rename-flow", { flow: "f", next: null })), true);
  assert.equal(landed(v3([fl([], [], { title: 1 })]), ed_("rename-flow", { flow: "f", next: "1" })), false);
});

test("M6: правка ребра, чиє ребро зникло, приземлилась, коли пізніший запис — redirect того ж ребра (один крок)", () => {
  const e = { from: "a", to: "b" };
  const rd = (o = {}) => ed_("redirect", { edge: e, end: "to", to: { node: "c", state: null } }, { id: "fe_bbbbbb", n: 2, ...o });
  const moved = v3([fl([], [{ from: "a", to: "c" }])]);
  for (const edit of [ed_("relabel", { edge: e, field: "label", next: "X" }), ed_("add-edge", { edge: e })]) {
    assert.equal(landed(moved, edit, [edit, rd()]), true, edit.kind);
    assert.equal(landed(moved, edit, [edit, rd({ target: { edge: { from: "x", to: "y" }, end: "to", to: { node: "c", state: null } } })]), false, "інше ребро");
    assert.equal(landed(moved, edit, [edit, rd({ flow: "g" })]), false, "інший флоу");
    assert.equal(landed(moved, edit, [edit, rd({ n: 1 })]), false, "не пізніший");
    assert.equal(landed(v3([fl([], [{ from: "a", to: "b", label: "Інше" }])]), edit, [edit, rd()]), edit.kind === "add-edge", "ребро ще є");
  }
});

test("M7 ліміти: константи; newEdit/addReply валідують; now — рядок", () => {
  assert.deepEqual([TEXT_MAX, REPLY_MAX, WHY_MAX, JSON_MAX, PREV_MAX, AUTHOR_MAX], [2000, 4000, 4000, 4096, 65536, 200]);
  assert.equal(mk({ text: "x".repeat(2000) }).text.length, 2000);
  assert.throws(() => mk({ text: "x".repeat(2001) }), /text/);
  assert.throws(() => mk({ now: undefined }), /now/);
  assert.throws(() => mk({ now: 5 }), /now/);
  const big = { k: "я".repeat(2100) };  // ≈ 4200 байт UTF-8, 2100 символів
  assert.throws(() => mk({ target: big }), /target/);
  assert.equal(mk({ prev: big }).prev.k.length, 2100, "prev має більшу межу (65536), ніж target (4096)");
  assert.equal(mk({ target: { k: "x".repeat(4096 - 8) } }).target.k.length, 4088, "рівно 4096 байт — у межах");
  assert.throws(() => mk({ target: { k: "x".repeat(4096 - 7) } }), /target/);
  assert.equal(mk({ prev: { k: "x".repeat(65536 - 8) } }).prev.k.length, 65528, "prev: рівно 65536 байт — у межах");
  assert.throws(() => mk({ prev: { k: "x".repeat(65536 - 7) } }), /prev/, "prev: 65537 байт — відхилено");
  assert.throws(() => mk({ prev: { k: "я".repeat(33000) } }), /prev/, "prev міряється в БАЙТАХ UTF-8, не в символах");
  assert.throws(() => mk({ prev: [] }), /prev/);
  assert.throws(() => mk({ prev: "x" }), /prev/);
  const cyc = {}; cyc.me = cyc;
  assert.throws(() => mk({ target: cyc }), /target/);
  assert.deepEqual(mk({ prev: { a: 1 } }).prev, { a: 1 });
  const es = [mk()];
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "Я", text: "x", now: undefined, rid: "fr_zzzzzz" }), /now/);
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "Я", text: "x", now: 1, rid: "fr_zzzzzz" }), /now/);
  assert.throws(() => addReply(es, "fe_aaaaaa", { author: "Я", text: "x".repeat(REPLY_MAX + 1), now: NOW, rid: "fr_zzzzzz" }));
  assert.throws(() => setWhy(es, "fe_aaaaaa", "x".repeat(WHY_MAX + 1)));
});

test("M8: isTaken при replies не-списку — узято; agent лише булеве true; rnd не-скінченний → 0; від'ємний → 0", () => {
  for (const replies of ["x", null, undefined, {}, 5]) assert.equal(isTaken({ ...mk(), replies }), true, String(replies));
  assert.equal(isTaken(null), true);
  for (const agentFlag of ["true", 1, "yes", {}, [], 0, false]) {
    assert.equal(isTaken({ ...mk(), replies: [{ id: "fr_x", author: "A", text: "t", ts: NOW, agent: agentFlag }] }), false, String(agentFlag));
    assert.equal(awaiting({ ...mk(), replies: [{ id: "fr_x", author: "A", text: "t", ts: NOW, agent: agentFlag }] }), false, String(agentFlag));
  }
  for (const v of [NaN, Infinity, -Infinity, undefined, null, "x", -1, -0.5]) assert.equal(newEditId(new Set(), () => v), "fe_aaaaaa", String(v));
  assert.equal(newReplyId(new Set(), () => NaN), "fr_aaaaaa");
});

test("M11 isV3: рівно версія 3 і flows — список", () => {
  assert.equal(isV3({ version: 3, flows: [] }), true);
  for (const raw of [null, undefined, 3, "x", [], {}, { version: 3 }, { version: 3, flows: {} }, { version: 4, flows: [] }, { version: "3", flows: [] },
    { version: true, flows: [] }, { version: 2, flows: [] }]) assert.equal(isV3(raw), false, JSON.stringify(raw));
});

test("relabel стану: одна форма {node, state, field, next}; голий {state} — false", () => {
  const raw = v3([fl([{ id: "n1", states: [{ id: "st1", label: "L" }] }])]);
  assert.equal(landed(raw, ed_("relabel", { node: "n1", state: "st1", field: "label", next: "L" })), true);
  assert.equal(landed(raw, ed_("relabel", { state: "st1", field: "label", next: "L" })), false);
});

test("remove-*: недійсна ціль не «зникла»; стан \"\" — недійсний", () => {
  assert.equal(landed(v3([fl([{ id: "n1" }])]), ed_("remove-node", { node: "n1", state: "" })), false);
  assert.equal(landed(v3([fl([{ id: "n1" }])]), ed_("remove-node", { node: "n1", state: null })), false, "state null — це весь вузол");
  assert.equal(landed(v3([fl([{ id: "n1", removing: true }])]), ed_("remove-node", { node: "n1", state: null })), true);
});

/* ═══ Межі як у Python `LIMITS` (ревʼю Т-Б6a): flow ≤ 200, at ≤ 40, rid ≤ 64, одинокі сурогати ═══ */
import { FLOW_MAX, AT_MAX, REPLY_ID_MAX } from "../app/flow-edits-model.js";
test("newEdit: flow ≤ 200, now ≤ 40 (UTF-16), як у LIMITS Python-дзеркала", () => {
  assert.equal(mk({ flow: "f".repeat(FLOW_MAX) }).flow.length, 200);
  assert.throws(() => mk({ flow: "f".repeat(FLOW_MAX + 1) }), /flow/);
  assert.equal(mk({ now: "t".repeat(AT_MAX) }).at.length, 40);
  assert.throws(() => mk({ now: "t".repeat(AT_MAX + 1) }), /now/);
});

test("newEdit: одинокий сурогат у text, у рядках target і prev (і в ключах) — кидає; коректна пара проходить", () => {
  const lone = "a\ud800b", pair = "a😀b";
  assert.throws(() => mk({ text: lone }), /text/);
  assert.throws(() => mk({ target: { node: lone } }), /target/);
  assert.throws(() => mk({ target: { deep: { list: ["ok", lone] } } }), /target/);
  assert.throws(() => mk({ target: { [lone]: 1 } }), /target/);
  assert.throws(() => mk({ prev: { value: lone } }), /prev/);
  assert.throws(() => mk({ prev: { a: [{ b: lone }] } }), /prev/);
  assert.throws(() => mk({ flow: lone }), /flow/);
  assert.equal(mk({ text: pair, target: { node: pair }, prev: { value: pair } }).text, pair);
  assert.throws(() => mk({ text: "\udc00x" }), /text/, "нижній сурогат без верхнього");
  assert.throws(() => mk({ text: "\ud800𐀀" }), /text/, "перший верхній — сирота, друга пара валідна");
});

test("addReply: rid ≤ 64; одинокий сурогат у text і author — кидає", () => {
  const es = [mk()];
  const ok = (o) => addReply(es, "fe_aaaaaa", { author: "Я", text: "Так", now: NOW, rid: "fr_zzzzzz", ...o });
  assert.equal(ok({ rid: "r".repeat(REPLY_ID_MAX) })[0].replies.length, 1);
  assert.throws(() => ok({ rid: "r".repeat(REPLY_ID_MAX + 1) }), /rid/);
  assert.throws(() => ok({ text: "a\ud800" }), /text/);
  assert.throws(() => ok({ author: "\udc00" }), /author/);
  assert.equal(ok({ text: "a😀" })[0].replies[0].text, "a😀");
  assert.throws(() => ok({ now: "a\ud800" }), /now/, "одинокий сурогат у now (Python відхиляє)");
  assert.equal(ok({ now: "2026-11-27T10:00:00😀" })[0].replies[0].ts, "2026-11-27T10:00:00😀");
});

test("ревʼю Т-Б5b: addReply — стеля 200 відповідей у гілці (як сервер): 200-та проходить, 201-ша кидає too-many-replies; вхід не мутується", () => {
  assert.equal(REPLIES_MAX, 200);
  const rs = (n) => Array.from({ length: n }, (_, i) => ({ id: `fr_${String(i).padStart(6, "0")}`, author: "Я", text: "t", ts: NOW }));
  const es = [{ ...mk(), replies: rs(199) }];
  const r = addReply(es, "fe_aaaaaa", { author: "Я", text: "двохсота", now: NOW, rid: "fr_zzzzzz" });
  assert.equal(r[0].replies.length, 200);
  assert.equal(es[0].replies.length, 199);
  assert.throws(() => addReply(r, "fe_aaaaaa", { author: "Я", text: "двохсот перша", now: NOW, rid: "fr_yyyyyy" }), /too-many-replies/);
});
