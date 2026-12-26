/** Крок 7b: коментарі команди картками. Модель, тони пінів і запит «написати команді» — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { cardsModel, waitingCount } from "../app/agent-cards.js";
import { permissionCardHTML, errorText } from "../app/agent-views.js";
import { notWaiting } from "../app/agent-chat-model.js";
import { pinTones } from "../app/pin-tones.js";
import { idOfKey, isTeamKey, setTeamComments, commentOf, teamCommentHTML, teamGroupNoteHTML } from "../app/agent-team-cards.js";
import { setLang } from "../app/i18n.js";

setLang("en");
const EVIL = '<img src=x onerror="window.__pwn=1">';
const clean = (h) => assert.doesNotMatch(h, /<img|<script/);
const item = (id, extra = {}) => ({ key: `team:${id}`, source: "team", type: "team", id, n: 4, state: "new", thread: [], title: "move it", where: "Anna · Home", ...extra });
const pin = (id) => ({ key: `pin:${id}`, source: "pin", type: "pin", id, n: 1, state: "new", thread: [], title: id });
const sections = (items) => ({ awaiting: items.filter((i) => i.state === "awaiting"), queue: items.filter((i) => i.state === "new" || i.state === "working"), done: items.filter((i) => i.state === "done") });
const card = (id, state, extra = {}) => ({ card: `team:${id}`, state, ...extra });
const run = (items, o = {}) => cardsModel({ sections: sections(items), cards: o.cards, pending: [], listener: "nobody", team: o.team ?? { state: "ok", at: null }, way: o.way ?? "inside", teamItem: o.teamItem ?? ((id) => item(id)) });
const groups = (m) => m.groups.map((g) => [g.id, g.rows.map((r) => r.item.key)]);
const rowOf = (m, key) => [...m.groups.flatMap((g) => g.rows), ...m.done].find((r) => r.item.key === key);

test("відкрита картка команди — «Від команди» з «↑», поза «Віддати всі», числом і «чекає»; у «Зовні» без «↑»", () => {
  const m = run([pin("p1")], { cards: [{ card: "local:p1", state: "open" }, card("c1", "open")] });
  assert.deepEqual(groups(m), [["open", ["pin:p1"]], ["team", ["team:c1"]]]);
  assert.equal(rowOf(m, "team:c1").send, true);
  assert.equal(rowOf(m, "team:c1").key, "team:c1");
  assert.deepEqual(m.sendKeys, ["local:p1"]);
  assert.equal(m.count, 1);
  assert.equal(rowOf(run([], { cards: [card("c1", "open")], way: "outside" }), "team:c1").send, false);
  assert.equal(rowOf(run([], { cards: [card("c1", "returned", { reason: "stopped" })] }), "team:c1").send, true);
});

test("картка команди в роботі, черзі й із запитом — у спільних групах; той самий id місцевий і командний — два рядки", () => {
  const m = run([pin("x")], { cards: [{ card: "local:x", state: "open" }, card("x", "working"), card("y", "queued", { wait: "slot" }), card("z", "waiting", { on: "permission", request: { request: "r", chat: "c" } })] });
  assert.deepEqual(groups(m), [["waiting", ["team:z"]], ["work", ["team:x", "team:y"]], ["open", ["pin:x"]]]);
  assert.equal(rowOf(m, "team:x").cancel, true);
  assert.equal(rowOf(m, "team:x").send, false);
  assert.equal(rowOf(m, "pin:x").state, "open", "командний хід не чіпає місцевий пін того самого id");
});

test("«Агент зробив» стоїть у «Чекають на вас», та не лічиться ні в «чекає», ні в числі; групи — у своєму порядку", () => {
  const flow = { key: "flow:e1", source: "flow", type: "edit", id: "e1", state: "new", thread: [], title: "e" };
  const m = run([pin("p1"), flow], { cards: [{ card: "local:p1", state: "open" }, card("m", "made"), card("o", "open")] });
  assert.deepEqual(m.groups.map((g) => g.id), ["waiting", "open", "flow", "team"]);
  assert.equal(rowOf(m, "team:m").state, "made");
  assert.equal(rowOf(m, "team:m").send, false);
  assert.equal(waitingCount(m, []), 0);
  assert.equal(m.count, 2);
});

test("закритий коментар — у «Готові»; картка без коментаря у вікні стоїть з одним рядком про це; доручений елемент панелі не двоїться", () => {
  assert.equal(run([], { cards: [card("d", "done")] }).done[0].item.key, "team:d");
  const lost = run([], { cards: [card("q", "open")], teamItem: () => null });
  assert.match(rowOf(lost, "team:q").item.title, /not in this window/i);
  const assigned = run([item("c1", { title: "from the panel" })], { cards: [card("c1", "open")] });
  assert.deepEqual(groups(assigned), [["team", ["team:c1"]]]);
  assert.equal(rowOf(assigned, "team:c1").item.title, "from the panel");
});

test("коментарі команди не прочитались — рядок у групі навіть без карток; off і unchecked — ні групи, ні рядка", () => {
  const m = run([], { cards: [], team: { state: "unavailable", at: 1766700000 } });
  assert.deepEqual(m.groups.map((g) => [g.id, g.rows.length, !!g.down]), [["team", 0, true]]);
  assert.equal(m.count, 0);
  const kept = run([], { cards: [card("c1", "open")], team: { state: "unavailable", at: 1766700000 } });
  assert.equal(kept.groups[0].rows.length, 1, "прочитане раніше лишається");
  for (const state of ["off", "unchecked", "ok"]) assert.deepEqual(run([], { cards: [], team: { state, at: null } }).groups, [], state);
  const h = teamGroupNoteHTML({ at: 1766700000 });
  assert.match(h, /data-tip="[^"]*\d\d:\d\d/);
  assert.match(h, /data-card-team-retry/);
});

test("ходи з `card: team:…` не фарбують місцевий пін того самого id і не прибирають його з «чекає агента»", () => {
  const turn = { state: "running", card: "team:x", pins: ["x", "y"] };
  assert.equal(notWaiting("x", { pending: [], turns: [turn] }), false);
  assert.equal(notWaiting("x", { pending: [], turns: [{ ...turn, card: "local:x" }] }), true);
  assert.deepEqual(pinTones({ turns: [turn], local: ["x"] }), { batch: [], work: ["y"], done: [] });
  assert.deepEqual(pinTones({ turns: [{ state: "done", card: "team:x", pins: ["x"], results: { x: "done" } }], local: ["x"] }).done, []);
  assert.deepEqual(pinTones({ turns: [{ ...turn, card: "local:x" }], local: ["x"] }).work, ["x", "y"]);
});

const TEAM_ROW = (text, ids = ["abc12345"], extra = {}) => ({ kind: "permission", request: "r1", tool: "mcp__deai__comment_reply", what: "other", target: "CUT", full: "FULL", truncated: true, answered: null,
  options: [{ kind: "allow_once" }, { kind: "allow_always" }, { kind: "reject_once" }], team: { ids, text }, ...extra });

test("запит написати команді: слова цілими й точно, кому — з коментарів вікна за початком id; лише «Дозволити» й «Відхилити»", () => {
  setTeamComments(() => [{ id: "abc12345-77", author: "Anna", text: "the header jumps\non scroll", aud: "project" }]);
  const text = "line one\n" + "x".repeat(1900) + "\n  indented <b>";
  const h = permissionCardHTML(TEAM_ROW(text, ["abc12345", "zzz"]));
  assert.ok(h.includes(`<div class="agc-team__text">line one\n${"x".repeat(1900)}\n  indented &lt;b&gt;</div>`));
  assert.match(h, /Anna/); assert.match(h, /the header jumps/);
  assert.match(h, /zzz/); assert.match(h, /not found/i);
  assert.doesNotMatch(h, /CUT|FULL|<details/);
  assert.match(h, /data-option="allow_once"/); assert.match(h, /data-option="reject_once"/); assert.doesNotMatch(h, /allow_always/);
  setTeamComments(() => [{ id: "abc12345-77", author: EVIL, text: EVIL }]);
  clean(permissionCardHTML(TEAM_ROW(EVIL)));
  setTeamComments(null);
});

test("коментар команди за id: точний, інакше єдиний за початком; двозначний — не знайдено", () => {
  const list = [{ id: "ab-1" }, { id: "ab-2" }, { id: "cd-3" }, { id: "ef" }, { id: "ef-9" }];
  assert.equal(commentOf(list, "cd")?.id, "cd-3");
  assert.equal(commentOf(list, "ab"), null);
  assert.equal(commentOf(list, "ef")?.id, "ef");
  assert.equal(commentOf(list, ""), null);
});

test("відкрита картка: коментар і нитка з вікна, усе екрановане; нема коментаря — один рядок", () => {
  const h = teamCommentHTML({ id: "c", author: EVIL, text: "a\nb " + EVIL, replies: [{ author: EVIL, text: EVIL }, { agent: true, text: "ok" }] });
  clean(h); assert.match(h, /a\nb &lt;img/);
  assert.match(teamCommentHTML(null), /not in this window/i);
  assert.equal(isTeamKey("team:a"), true); assert.equal(isTeamKey("local:a"), false);
  assert.equal(idOfKey("team:a.b"), "a.b"); assert.equal(idOfKey("local:a"), "a");
});

test("відмови команди — словами, не кодом", () => {
  for (const code of ["team-one-at-a-time", "team-outside", "team-unavailable", "no-card"]) assert.notEqual(errorText(code), errorText("no-such-code"), code);
});
