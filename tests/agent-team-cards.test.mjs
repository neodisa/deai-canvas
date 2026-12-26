/** Крок 7b: коментарі команди картками. Модель, тони пінів і запит «написати команді» — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { cardsModel, waitingCount } from "../app/agent-cards.js";
import { permissionCardHTML, errorText } from "../app/agent-views.js";
import { GUARD_MS, clickGuard, young } from "../app/island-cards.js";
import { notWaiting } from "../app/agent-chat-model.js";
import { pinTones } from "../app/pin-tones.js";
import { idOfKey, isTeamKey, setTeamComments, setTeamRefresh, teamShown, targetOf, teamRow, missingItem, teamCommentHTML, teamGroupNoteHTML } from "../app/agent-team-cards.js";
import { setLang, t } from "../app/i18n.js";
import { panelHTML, newUiState, inScope, matchesQuery } from "../app/flow-edits-view.js";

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
  setTeamComments(() => ({ team: [{ id: "abc12345-77", author: "Anna", text: "the header jumps\non scroll" }, { id: "zzz", author: "Bob", text: "footer" }] }));
  const text = "line one\n" + "x".repeat(1900) + "\n  indented <b>";
  const h = permissionCardHTML(TEAM_ROW(text, ["abc12345", "zzz"]));
  assert.ok(h.includes(`<div class="agc-team__text">line one\n${"x".repeat(1900)}\n  indented &lt;b&gt;</div>`));
  assert.match(h, /Anna/); assert.match(h, /the header jumps/);
  assert.match(h, /Bob/); assert.match(h, /footer/);
  assert.doesNotMatch(h, /CUT|FULL|<details/);
  assert.match(h, /data-option="allow_once"/); assert.match(h, /data-option="reject_once"/); assert.doesNotMatch(h, /allow_always/);
  setTeamComments(() => ({ team: [{ id: "abc12345-77", author: EVIL, text: EVIL }] }));
  clean(permissionCardHTML(TEAM_ROW(EVIL)));
  setTeamComments(null);
});

const ANNA = { id: "abc12345-77", author: "Anna", text: "the header jumps" };
const BOB = { id: "def67890-11", author: "Bob", text: "the footer is gone" };
const CARL = { id: "fff00000-22", author: "Carl", text: "wrong colour" };
const THREE = () => ({ local: [{ id: "c-local-1", text: "my own note" }], team: [ANNA, BOB, CARL] });
const ask = (tool, ids, extra = {}) => permissionCardHTML(TEAM_ROW("Done", ids, { tool: `mcp__deai__${tool}`, ...extra }));
const head = (h) => /<div class="agc-card__head">([^<]*)<\/div>/.exec(h)[1];
const buttons = (h) => [...h.matchAll(/<button[^>]*data-option="([a-z_]+)"[^>]*>/g)].map((m) => ({ option: m[1], off: / disabled /.test(m[0]), tag: m[0] }));
const options = (h) => buttons(h).filter((b) => !b.off).map((b) => b.option);

test("назва картки каже дію: відповідь, закриття одного, закриття кількох — із числом; кожен коментар названо; слова під підписом", () => {
  setTeamComments(THREE);
  assert.equal(head(ask("comment_reply", ["abc12345"])), "Reply to the team");
  assert.equal(head(ask("comment_resolve", ["abc12345"])), "Close a team comment");
  const h = ask("comment_resolve", ["abc12345", "def67890", "fff00000"]);
  assert.equal(head(h), "Close team comments · 3");
  for (const c of [ANNA, BOB, CARL]) { assert.ok(h.includes(c.author), c.author); assert.ok(h.includes(c.text), c.text); }
  assert.equal([...h.matchAll(/<li>/g)].length, 3);
  assert.match(h, /<div class="agc-team__label">Reply text<\/div><div class="agc-team__text">Done<\/div>/);
  assert.deepEqual(options(h), ["allow_once", "reject_once"]);
  const fifty = Array.from({ length: 50 }, (_, i) => ({ id: `team-${String(i).padStart(4, "0")}`, author: "A", text: `n${i}` }));
  setTeamComments(() => ({ team: fifty }));
  const many = ask("comment_resolve", fifty.map((c) => c.id));
  assert.equal(head(many), "Close team comments · 50");
  assert.equal([...many.matchAll(/<li>/g)].length, 50);
  setTeamComments(null);
});

test("хоч одного коментаря у вікні нема — «Дозволити» нема, є «Відхилити» й один рядок чому; завантажились — зʼявляється", () => {
  setTeamComments(() => ({ team: [ANNA] }));
  const h = ask("comment_resolve", ["abc12345", "def67890"]);
  assert.deepEqual(options(h), ["reject_once"]);
  assert.match(h, /You cannot see where this would go/);
  assert.match(h, /<li title="def67890">Comment not found<\/li>/, "id дизайнерові нічого не каже — лише в підказці");
  setTeamComments(() => ({ team: [ANNA, BOB] }));
  const then = ask("comment_resolve", ["abc12345", "def67890"]);
  assert.deepEqual(options(then), ["allow_once", "reject_once"]);
  assert.doesNotMatch(then, /You cannot see/);
  setTeamComments(null);
  assert.deepEqual(options(ask("comment_reply", ["abc12345"])), ["reject_once"], "вікно коментарів не має — нічого й не дозволяє");
});

test("відповіджений запит в історії: та сама назва й той самий список, навіть коли коментарі вже закриті; кнопок нема", () => {
  setTeamComments(() => ({ team: [{ ...ANNA, status: "resolved" }] }));
  const h = ask("comment_resolve", ["abc12345"], { answered: "allow_once" });
  assert.equal(head(h), "Close a team comment");
  assert.match(h, /Anna/); assert.deepEqual(options(h), []); assert.doesNotMatch(h, /You cannot see/);
  setTeamComments(null);
});

test("кому піде — за правилом сервера: пробіли й регістр не важать, лише відкриті, місцевий перший, двозначний початок і короткий — нікому", () => {
  const lists = { local: [{ id: "mine-abc-1" }, { id: "both-111" }], team: [{ id: "ABCDEF-1" }, { id: "abcdef-2", status: "resolved" }, { id: "both-111" }, { id: "qqqqqq-1" }, { id: "qqqqqq-2" }, { id: "xy" }] };
  const who = (id, o) => { const x = targetOf(id, lists, o); return x.comment ? `${x.kind}:${x.comment.id}` : null; };
  assert.equal(who("  abcdef "), "team:ABCDEF-1");
  assert.equal(who("both-111"), "local:both-111");
  assert.equal(who("qqqqqq"), null);
  assert.equal(who("qqqqqq-2"), "team:qqqqqq-2");
  assert.equal(who("abc"), null, "коротший за шість — лише повний id");
  assert.equal(who("xy"), "team:xy");
  assert.equal(who("abcdef-2"), null);
  assert.equal(who("abcdef-2", { closed: true }), "team:abcdef-2");
  assert.equal(who(""), null);
});

test("кнопки «↑» картки команди — лише відкритій і повернутій, у «Зовні» — ніде; поля в нитку команди нема в жодному стані", () => {
  for (const way of ["inside", "outside"]) {
    for (const state of ["open", "returned", "queued", "working", "waiting", "made", "done"]) {
      assert.equal(teamRow(item("c"), card("c", state), { way }).send, way === "inside" && (state === "open" || state === "returned"), `${way} ${state}`);
      const cards = run([item("c", { state: "awaiting", thread: [{ name: "AI", text: "?" }] })], { cards: [card("c", state)], way });
      const ui = Object.assign(newUiState(), { cards, cardsWay: way, doneOpen: true, open: "team:c", drafts: { "team:c": "typed before" } });
      const h = panelHTML({ markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } }, t, ui);
      assert.doesNotMatch(h, /data-rep=|<textarea/, `${way} ${state}`);
      assert.equal(/data-card-reply="c"/.test(h) && /data-close="c"/.test(h), state === "made", `made ${way} ${state}`);
    }
  }
});

test("набране картці команди, що не пішло, лежить у полі її рядка — і лише воно дає поле", () => {
  const cards = run([item("c")], { cards: [card("c", "open")] });
  const ui = Object.assign(newUiState(), { cards, cardsWay: "inside", cardDraft: (k) => (k === "team:c" ? "мої слова" : undefined) });
  const h = panelHTML({ markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } }, t, ui);
  assert.match(h, /<textarea[^>]*>мої слова<\/textarea>/);
});

test("доручений коментар без картки сервера — рядок без поля, що пише в нитку команди, хоч який він відкритий", () => {
  const assigned = [item("c1"), item("c2", { state: "awaiting", n: 5, thread: [{ name: "AI", text: "?" }] })];
  const cards = run(assigned, { cards: [] });
  assert.deepEqual(groups(cards), [["team", ["team:c1", "team:c2"]]]);
  assert.deepEqual(groups(run(assigned, { cards: [card("c1", "open")] })), [["team", ["team:c1", "team:c2"]]]);
  const ui = Object.assign(newUiState(), { cards, cardsWay: "inside", open: "team:c2", drafts: { "team:c2": "typed before" } });
  assert.doesNotMatch(panelHTML({ markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } }, t, ui), /data-rep=|<textarea/);
});

test("слова команді — точно як підуть: 2000 знаків із пробілами й переносами на краях; репліка агента названа агентом", () => {
  setTeamComments(() => ({ team: [{ id: "abc12345", author: "Anna", text: "x" }] }));
  const text = "  \n" + "y".repeat(1992) + " \n  \n";
  assert.equal(text.length, 2000);
  assert.ok(permissionCardHTML(TEAM_ROW(text)).includes(`<div class="agc-team__text">${text}</div>`));
  setTeamComments(null);
  const thread = teamCommentHTML({ id: "c", author: "Anna", text: "x", replies: [{ agent: true, author: "AI", text: "done" }] });
  assert.ok(thread.includes(`<b>${t("agTitle")}</b>`));
});

test("відкрита картка: коментар і нитка з вікна, усе екрановане; нема коментаря — один рядок", () => {
  const h = teamCommentHTML({ id: "c", author: EVIL, text: "a\nb " + EVIL, replies: [{ author: EVIL, text: EVIL }, { agent: true, text: "ok" }] });
  clean(h); assert.match(h, /a\nb &lt;img/);
  assert.match(teamCommentHTML(null), /not in this window/i);
  assert.equal(isTeamKey("team:a"), true); assert.equal(isTeamKey("local:a"), false);
  assert.equal(idOfKey("team:a.b"), "a.b"); assert.equal(idOfKey("local:a"), "a");
});

test("поки коментарі перечитуються — рядок це каже, і «Повторити» нема", () => {
  const h = teamGroupNoteHTML({ at: 1766700000, reading: true });
  assert.match(h, /Reading team comments/);
  assert.doesNotMatch(h, /data-card-team-retry/);
  const m = cardsModel({ sections: { awaiting: [], queue: [], done: [] }, cards: [], team: { state: "unavailable", at: 1, reading: true } });
  assert.equal(m.groups[0].down.reading, true);
});

test("відмови команди — словами, не кодом", () => {
  for (const code of ["team-one-at-a-time", "team-outside", "team-unavailable", "no-card"]) assert.notEqual(errorText(code), errorText("no-such-code"), code);
});

test("цілі нема у вікні — ОДНЕ свіже читання на запит: поки воно йде — «шукаю», далі коментар або «не знайдено»; все видно чи відповіджено — не читаємо", async () => {
  let list = [ANNA], asked = 0, done = 0, finish, fail;
  setTeamComments(() => ({ team: list }));
  setTeamRefresh(() => { asked += 1; return new Promise((ok, no) => { finish = ok; fail = no; }); }, () => { done += 1; });
  const card = (request, ids, extra = {}) => ask("comment_resolve", ids, { request, ...extra });
  const tick = () => new Promise((r) => setImmediate(r));
  card("seen", ["abc12345"]);
  card("old", ["def67890"], { answered: "reject_once" });
  assert.equal(asked, 0, "усе видно або вже відповіджено");
  const first = card("q1", ["abc12345", "def67890"]);
  assert.match(first, /<li title="def67890">Looking for the comment…<\/li>/);
  assert.doesNotMatch(first, /not found/);
  assert.deepEqual(options(first), ["reject_once"]);
  card("q1", ["abc12345", "def67890"]);
  assert.deepEqual([asked, done], [1, 0]);
  list = [ANNA, BOB]; finish(); await tick();
  assert.equal(done, 1, "перемалювати");
  assert.deepEqual(options(card("q1", ["abc12345", "def67890"])), ["allow_once", "reject_once"]);
  card("q2", ["fff00000"]);
  fail(new Error("мережа")); await tick();
  assert.match(card("q2", ["fff00000"]), /<li title="fff00000">Comment not found<\/li>/);
  card("q2", ["fff00000"]);
  assert.deepEqual([asked, done], [2, 2], "той самий запит удруге не читає");
  setTeamRefresh(() => null, () => { done += 1; });
  assert.match(card("q3", ["fff00000"]), /Comment not found/, "нема в кого питати (без шару) — без «шукаю»");
  setTeamRefresh(() => { asked += 1; return Promise.resolve(); }, () => {});
  card("q3", ["fff00000"]);
  assert.equal(asked, 3, "шар зʼявився — тоді й питаємо");
  setTeamRefresh(null, null); setTeamComments(null);
});

test("«Дозволити» й «Відхилити» не міняють місця: поки ціль не видно, «Дозволити» стоїть вимкнена й каже чому; увімкнулась — молода для того самого охоронця", (t) => {
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  setTeamComments(() => ({ team: [ANNA] }));
  const card = () => ask("comment_resolve", ["abc12345", "def67890"], { request: "slot" });
  const blind = card();
  assert.deepEqual(buttons(blind).map((b) => [b.option, b.off]), [["allow_once", true], ["reject_once", false]]);
  const why = /aria-describedby="([\w-]+)"/.exec(buttons(blind)[0].tag)[1];
  assert.match(blind, new RegExp(`<div class="agc-card__warn" id="${why}">You cannot see where this would go`));
  assert.doesNotMatch(buttons(blind)[1].tag, /aria-describedby|data-since/);
  now += 7000;
  setTeamComments(() => ({ team: [ANNA, BOB] }));
  const open = card();
  assert.deepEqual(buttons(open).map((b) => [b.option, b.off]), [["allow_once", false], ["reject_once", false]]);
  assert.match(buttons(open)[0].tag, /data-since="1007000"/);
  assert.doesNotMatch(buttons(open)[1].tag, /data-since/);
  now += 300;
  assert.match(buttons(card())[0].tag, /data-since="1007000"/, "мить не пересувається з кожною перемальовкою");
  const never = ask("comment_resolve", ["abc12345"], { request: "seen-at-once" });
  assert.doesNotMatch(never, /data-since/, "нічого не мінялось — нічого й не тримаємо");
  setTeamComments(null);
  const row = { kind: "permission", request: "slot", answered: null };
  const g = (at, since) => clickGuard({ act: "perm", request: "slot", onCard: "t|c", now: "t|c", row, at, shownAt: 0, since }).why;
  assert.equal(g(1_007_000 + GUARD_MS - 1, 1_007_000), "young");
  assert.equal(g(1_007_000 + GUARD_MS, 1_007_000), "");
  assert.equal(g(1_007_001, 0), "", "кнопка без позначки");
  assert.deepEqual([young(1000, 1000 + GUARD_MS - 1), young(1000, 1000 + GUARD_MS), young(Number(undefined), 5), young(0, 5)], [true, false, false, false]);
});

test("один рядок і одна одиниця в числі на ЦІЛЬ: той самий коментар під різними id — один", () => {
  setTeamComments(() => ({ team: [ANNA, BOB] }));
  const h = ask("comment_resolve", ["abc12345", " ABC12345 ", "abc12345-77", "abc12345", "def67890", "nope-99", "NOPE-99 "]);
  assert.equal(head(h), "Close team comments · 3");
  assert.equal([...h.matchAll(/<li[ >]/g)].length, 3);
  assert.equal(head(ask("comment_resolve", ["abc12345", "ABC12345"])), "Close a team comment");
  setTeamComments(null);
});

test("місцева ціль названа «вашою»; відповіджений запит не каже «шукаю», хоч читання ще йде; той самий id запиту з іншими цілями читає знову", () => {
  let asked = 0;
  setTeamComments(THREE);
  assert.match(ask("comment_reply", ["c-local-1"]), new RegExp(`<li><b>${t("agkTargetLocal")}</b> my own note</li>`));
  setTeamRefresh(() => { asked += 1; return new Promise(() => {}); }, () => {});
  const card = (ids, extra = {}) => ask("comment_resolve", ids, { request: "r1", ...extra });
  assert.match(card(["gone-0001"]), /Looking for the comment/);
  assert.doesNotMatch(card(["gone-0001"], { answered: "reject_once" }), /Looking/);
  assert.match(card(["gone-0002"]), /Looking for the comment/, "після перезапуску канваса id запитів починаються знову");
  assert.equal(asked, 2);
  setTeamRefresh(null, null); setTeamComments(null);
});

test("картка команди під зрізом флоу й під пошуком — за тим самим правилом, що місцевий пін; сторінка невідома — видно", () => {
  const scope = { flow: "f1", node: "home" };
  const at = (page, nodes, hay = "header jumps") => ({ page, nodes, flow: "f1", haystack: hay });
  const shown = (item, o = {}) => teamShown(item, { query: "", scope, inScope, matches: matchesQuery, ...o });
  assert.equal(shown(at("home", ["home"])), true);
  assert.equal(shown(at("cart", ["cart"])), false);
  assert.equal(shown(at("cart", [])), false, "сторінка, якої у флоу нема, — як у місцевого піна");
  assert.equal(shown(at("", [])), true, "сторінки не знаємо — не ховаємо");
  assert.equal(shown(null), true, "коментаря у вікні нема — не ховаємо");
  assert.equal(shown(at("cart", []), { scope: null }), true);
  assert.equal(shown(at("home", ["home"]), { query: "jumps" }), true);
  assert.equal(shown(at("home", ["home"]), { query: "footer" }), false);
  assert.equal(shown(null, { query: "x", scope: null }), false);
  const numbered = (n) => ({ ...at("", [], `#${n} header`), n });
  assert.deepEqual([1, 12].map((n) => shown(numbered(n), { query: "#1", scope: null })), [true, false], "«#N» — точний номер, як у місцевих пінів");
});

/* Доручений агентові коментар, картки якого сервер ще (чи вже) не має: рядок лишається — «не в переліку ніде» не буває. */
const given = (id, extra = {}) => item(id, { canTakeBack: true, canClose: true, ...extra });

test("доручений без картки сервера — рядок у «Від команди» з тим самим ключем, без «↑» й не «чекає», хоч агент і відповів; у «Зовні» так само", () => {
  for (const way of ["inside", "outside"]) {
    const m = run([given("a"), given("b", { state: "awaiting", n: 5, last: "why?" })], { cards: [], way });
    assert.deepEqual(groups(m), [["team", ["team:a", "team:b"]]], way);
    assert.deepEqual(m.groups[0].rows.map((r) => [r.send, r.cancel, !!r.team]), [[false, false, false], [false, false, false]]);
    assert.deepEqual([waitingCount(m, []), m.sendKeys, m.count], [0, [], 2], way);
  }
});

test("картка сервера прийшла чи відпала — той самий ключ, та сама група, один рядок; порядок групи — за номером", () => {
  const items = [given("a", { n: 7 })];
  const bare = run(items, { cards: [card("z", "open", { n: 3 }), card("y", "open", { n: 9 })], teamItem: (id) => item(id, { n: id === "z" ? 3 : 9 }) });
  const full = run(items, { cards: [card("z", "open", { n: 3 }), card("a", "open", { n: 7 }), card("y", "open", { n: 9 })], teamItem: (id) => item(id, { n: id === "z" ? 3 : 9 }) });
  for (const m of [bare, full]) assert.deepEqual(groups(m), [["team", ["team:z", "team:a", "team:y"]]]);
  assert.deepEqual([rowOf(bare, "team:a").send, rowOf(full, "team:a").send], [false, true]);
});

test("закритий доручений без картки — у «Готові», як і був", () => {
  const m = run([given("a", { state: "done", canTakeBack: false })], { cards: [] });
  assert.deepEqual([groups(m), m.done.map((r) => r.item.key), m.count], [[], ["team:a"], 0]);
});

test("рядок доручення: марка піна, як у картки, «Забрати» й жодної «↑»; набране картці лишається в полі, коли картка відпала", () => {
  const cards = run([given("a")], { cards: [] });
  const ui = (draft) => Object.assign(newUiState(), { cards, cardsWay: "inside", cardDraft: (k) => (k === "team:a" ? draft : undefined) });
  const model = { markState: "idle", scope: null, sections: { awaiting: [], queue: [], checks: [], orphans: 0, done: [] }, counts: { checks: 0 } };
  const bare = panelHTML(model, t, ui(undefined));
  assert.match(bare, /data-key="team:a"[^>]*data-src="team"/);
  assert.match(bare, /ag-ic--bubble/);
  assert.match(bare, /data-takeback="a"/);
  assert.doesNotMatch(bare, /data-card-send|ds-reply__ta/);
  assert.match(panelHTML(model, t, ui("мої слова")), /ds-reply__ta/);
});

test("коментарі ще не прочитані — «Шукаю коментар…», а не «Коментаря нема»; прочитані — «нема»", () => {
  const miss = () => [missingItem("x", 1).title, teamCommentHTML(null)].join("|");
  let read = false;
  setTeamComments(() => ({ local: [], team: [], read }));
  setLang("uk");
  assert.doesNotMatch(miss(), /Коментаря нема/);
  assert.match(miss(), /Шукаю коментар…/);
  read = true;
  assert.match(miss(), /Коментаря нема в цьому вікні.*Коментаря нема в цьому вікні/);
  setLang("en");
  setTeamComments(null);
  assert.match(teamCommentHTML(null), /not in this window/);
});

test("повернута лімітом картка команди несе час скидання; репліка агента в нитці її не робить «чекає»", () => {
  const r = teamRow(item("c", { state: "awaiting" }), card("c", "returned", { reason: "limit", resetsAt: 7, replies: 1 }));
  assert.deepEqual([r.state, r.reason, r.resetsAt, r.send], ["returned", "limit", 7, true]);
});
