// Т-Б15: панель «Агент» — чиста модель, розмітка рядком і маршрутизація подій (без DOM; живий рендер — tests/live/flow-edits-view.test.mjs).
import assert from "node:assert/strict";
import { cardsModel } from "../app/agent-cards.js";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { t, DICT, setLang } from "../app/i18n.js";
import { ICONS, ico } from "../app/icons.js";
import {
  panelModel, summaryOf, summaryOfSources, clockOf, withdrawnMap, nodesOf, diffOf, checksFor, newUiState, panelHTML, renderAgentPanel, bindAgentPanel,
  routePanelEvent, toastKeyFor, showTarget, replyEventFor, TOAST_KEYS, OWNER_AUTHOR,
} from "../app/flow-edits-view.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const L = { flowTitle: (id) => (id ? "Флоу " + id : ""), nodeLabel: (f, n) => "Екран " + n, edgeText: (f, e) => "Перехід " + (e?.from ?? e) };

// Сирий flow.json v3, у якому типова правка E() «приземлилась» (підпис n1 = X).
const RAW = () => ({ version: 3, flows: [{ id: "f1", title: "Флоу f1", nodes: [{ id: "n1", kind: "screen", label: "X" }, { id: "n2", kind: "screen", label: "Z" }], edges: [] }], pages: {} });
const E = (id, patch = {}) => ({
  id, n: Number(String(id).replace(/\D/g, "")) || 1, kind: "relabel", flow: "f1", target: { node: "n1", field: "label", next: "X" },
  text: "Текст " + id, why: "", status: "new", replies: [], by: "owner", at: "2026-11-28T10:00:00Z", prev: { value: "Y" }, ...patch,
});
const AGENT = (text = "Питання?") => ({ id: "fr_a" + Math.random().toString(36).slice(2, 6), author: "Агент", text, ts: "t", agent: true });
const ME = (text = "Відповідь") => ({ id: "fr_m" + Math.random().toString(36).slice(2, 6), author: "Я", text, ts: "t" });
const M = (edits, { raw = RAW(), ...extra } = {}) => panelModel({ sources: [{ source: "flow", edits, raw }], checks: [], query: "", scope: null, flowId: "f1", lookup: L, me: "Я", t, ...extra });
const ids = (list) => list.map((x) => x.id);

/* 1 */
test("розкладка за станами: працює перед новою; awaiting окремо; done окремо", () => {
  const m = M([E("e1"), E("e2", { status: "working" }), E("e3", { replies: [AGENT()], status: "working" }), E("e4", { status: "done" }), E("e5")]);
  assert.deepEqual(ids(m.sections.awaiting), ["e3"]);
  assert.deepEqual(ids(m.sections.queue), ["e2", "e5", "e1"]);
  assert.deepEqual(ids(m.sections.done), ["e4"]);
  assert.equal(m.sections.awaiting[0].state, "awaiting");
  assert.equal(m.sections.queue[0].state, "working");
  assert.equal(m.sections.queue[1].state, "new");
  assert.equal(m.sections.awaiting[0].key, "flow:e3");
  assert.equal(m.sections.awaiting[0].last, "Питання?");
});

/* 2 */
test("знята (D5): у cancels і не done → withdrawn у «Готово», суфікс з годиною; нотатка — type revert", () => {
  const at = new Date(2026, 10, 28, 9, 5).toISOString();
  const note = E("e9", { kind: "note", flow: "", target: { restore: { sha: "abcdef12", at, cancels: ["e2"] } }, text: "Повернено" });
  const m = M([E("e2", { status: "working" }), note]);
  const w = m.sections.done.find((x) => x.id === "e2");
  assert.ok(w, "знята правка в done");
  assert.equal(w.state, "withdrawn");
  assert.ok(w.where.endsWith(t("agWithdrawn", "09:05")), w.where);
  const r = [...m.sections.queue, ...m.sections.done].find((x) => x.id === "e9");
  assert.equal(r.type, "revert");
  assert.deepEqual([...withdrawnMap([note]).keys()], ["e2"]);
});

/* 3 */
test("відкат не знімає done: запис у cancels, але статус done → лишається done", () => {
  const note = E("e9", { kind: "note", flow: "", target: { restore: { sha: "abcdef12", at: "x", cancels: ["e2"] } } });
  const m = M([E("e2", { status: "done" }), note]);
  assert.equal(m.sections.done.find((x) => x.id === "e2").state, "done");
  assert.equal(m.sections.done.find((x) => x.id === "e2").where.includes(t("agWithdrawn", "x")), false);
});

/* 4 */
test("сироти виключені зі списків і лише збільшують orphans", () => {
  const orphan = E("e7", { kind: "add-screen", target: { node: "nX" }, prev: null });
  const m = M([E("e1"), orphan]);
  assert.equal(m.sections.orphans, 1);
  assert.deepEqual(ids([...m.sections.awaiting, ...m.sections.queue, ...m.sections.done]), ["e1"]);
  assert.equal(m.counts.open, 1);
});

/* 5 */
test("перекрито: лишається в черзі, суфікс, без скасування", () => {
  const ov = E("e1", { target: { node: "n2", field: "label", next: "Q" } });          // ціль жива, значення Z ≠ Q
  const m = M([ov]);
  const it = m.sections.queue[0];
  assert.equal(it.id, "e1");
  assert.ok(it.where.endsWith(t("agOverridden")), it.where);
  assert.equal(it.canUndo, false);
});

/* 6 */
test("не перевірено: raw не v3 → суфікс у черзі", () => {
  const m = panelModel({ sources: [{ source: "flow", edits: [E("e1")], raw: null }], checks: [], query: "", scope: null, flowId: "f1", lookup: L, me: "Я", t });
  assert.ok(m.sections.queue[0].where.endsWith(t("agUnverified")), m.sections.queue[0].where);
});

/* 7 */
test("canUndo лише для своєї не взятої; canHistory лише для взятої", () => {
  const own = E("e1"), taken = E("e2", { status: "working" }), withAgent = E("e3", { replies: [AGENT()] }), other = E("e4", { by: "agent" });
  const answered = E("e6", { replies: [AGENT(), ME()] });                                      // агент спитав, власник відповів: стан `new`, але вже взята
  const m = M([own, taken, withAgent, other, answered]);
  const by = Object.fromEntries([...m.sections.awaiting, ...m.sections.queue].map((x) => [x.id, x]));
  assert.deepEqual([by.e1.canUndo, by.e1.canHistory], [true, false]);
  assert.deepEqual([by.e2.canUndo, by.e2.canHistory], [false, true]);
  assert.deepEqual([by.e3.canUndo, by.e3.canHistory], [false, true]);
  assert.equal(by.e4.canUndo, false);
  assert.deepEqual([by.e6.state, by.e6.canUndo, by.e6.canHistory], ["new", false, true]);
});

/* 8 */
test("фільтр: текст, назва флоу, Було/Стало, нитка, #n, автор, екран; запит форсує «Готово»", () => {
  const edits = [
    E("e1", { text: "Перша правка" }),
    E("e2", { text: "Друга", replies: [ME("унікальнийсловоНитки")] }),
    E("e3", { text: "Третя", prev: { value: "унікальнеБуло" }, target: { node: "n1", field: "label", next: "унікальнеСтало" } }),
    E("e4", { text: "Четверта", status: "done" }),
    E("e5", { text: "П'ята", replies: [{ id: "fr_x", author: "Марина", text: "ок", ts: "t" }] }),
  ];
  const f = (q) => { const m = M(edits, { query: q }); return ids([...m.sections.awaiting, ...m.sections.queue, ...m.sections.done]).sort(); };
  assert.deepEqual(f("перша"), ["e1"]);
  assert.deepEqual(f("унікальнийсловонитки"), ["e2"]);
  assert.deepEqual(f("унікальнебуло"), ["e3"]);
  assert.deepEqual(f("унікальнестало"), ["e3"]);
  assert.deepEqual(f("марина"), ["e5"]);
  assert.deepEqual(f("#4"), ["e4"]);
  assert.deepEqual(f("#1"), ["e1"]);
  assert.deepEqual(f("флоу f1").length, 5);
  assert.deepEqual(f("екран n1").length, 5);
  assert.equal(M(edits, { query: "четверта" }).forceDone, true);
  assert.equal(M(edits, { query: "" }).forceDone, false);
});

/* 9 */
test("скоуп вузла: лише елементи про вузол; counts не міняється від фільтра/скоупу", () => {
  const edits = [E("e1"), E("e2", { target: { node: "n2", field: "label", next: "Z" } }), E("e3", { text: "Ще" })];
  const all = M(edits), sc = M(edits, { scope: { flow: "f1", node: "n2" } }), q = M(edits, { query: "ще" });
  assert.deepEqual(ids(sc.sections.queue), ["e2"]);
  assert.deepEqual(sc.counts, all.counts);
  assert.deepEqual(q.counts, all.counts);
  assert.equal(sc.scope.label, "Екран n2");
  assert.equal(sc.sections.checks.length, 0, "перевірки при скоупі ховаються");
});

/* 10 */
test("empty: clean, none, null", () => {
  assert.equal(M([]).empty, "clean");
  assert.equal(M([E("e1", { status: "done" })]).empty, "clean");
  assert.equal(M([E("e1")]).empty, null);
  assert.equal(M([E("e1")], { query: "немає такого" }).empty, "none");
  assert.equal(M([E("e1", { status: "done", text: "знайдена" })], { query: "знайдена" }).empty, null);
});

/* 11 */
test("byNode: лічильник на вузол і прапор awaiting; done не рахуються", () => {
  const m = M([E("e1"), E("e2", { replies: [AGENT()] }), E("e3", { status: "done" }), E("e4", { target: { node: "n2", field: "label", next: "Z" } })]);
  assert.deepEqual(m.byNode["f1:n1"], { n: 2, awaiting: true });
  assert.deepEqual(m.byNode["f1:n2"], { n: 1, awaiting: false });
});

/* 12 */
test("перевірки: поточний флоу + глобальні; делеговані dimmed; counts.checks лише неделеговані", () => {
  const checks = [
    { code: "a", flow: "f1", ref: "n1", text: "A" }, { code: "b", flow: "f2", ref: "n9", text: "B" }, { code: "c", flow: null, ref: "p1", text: "C" }, { code: "d", flow: "f1", ref: "n2", text: "D" },
  ];
  assert.deepEqual(checksFor(checks, "f1").map((c) => c.code), ["a", "c", "d"]);
  const del = E("e8", { kind: "note", target: { flow: "f1", check: { code: "d", ref: "n2" } }, text: "D" });
  const m = M([del], { checks });
  const rows = m.sections.checks;
  assert.deepEqual(rows.map((r) => [r.code, r.delegated]), [["a", false], ["c", false], ["d", true]]);
  assert.equal(m.counts.checks, 2);
  assert.equal(m.sections.queue[0].type, "check");
});

/* 13 */
test("два джерела (шов В): злиття з ключами flow:id; джерело без edits не падає", () => {
  const m = panelModel({
    sources: [{ source: "flow", edits: [E("e1")], raw: RAW() }, { source: "flow", edits: [E("e2")], raw: RAW() }, { source: "flow" }],
    checks: [], query: "", scope: null, flowId: "f1", lookup: L, me: "Я", t,
  });
  assert.deepEqual(m.sections.queue.map((x) => x.key).sort(), ["flow:e1", "flow:e2"]);
});

/* 14 */
test("summaryOf: markState work > ask > idle; redDot — неделеговані перевірки", () => {
  const both = [E("e1", { status: "working" }), E("e2", { replies: [AGENT()] })];
  assert.equal(summaryOf(both, [], "f1").markState, "work");
  assert.equal(summaryOf([E("e2", { replies: [AGENT()] })], [], "f1").markState, "ask");
  assert.equal(summaryOf([E("e1")], [], "f1").markState, "idle");
  const s = summaryOf(both, [], "f1");
  assert.deepEqual([s.open, s.awaiting, s.redDot], [2, 1, false]);
  assert.equal(summaryOf([], [{ code: "a", flow: "f1", ref: "n1", text: "A" }], "f1").redDot, true);
  assert.equal(summaryOf([E("e8", { kind: "note", target: { flow: "f1", check: { code: "a", ref: "n1" } } })], [{ code: "a", flow: "f1", ref: "n1", text: "A" }], "f1").redDot, false);
});

/* 15 */
test("diffOf: relabel, rename-flow, move-flow, redirect, remove-*, add/note/anat → null", () => {
  const D = (e) => diffOf(e, L, t);
  assert.deepEqual(D(E("e1", { prev: { value: "Було" }, target: { node: "n1", field: "label", next: "Стало" } })), { was: "Було", now: "Стало" });
  assert.deepEqual(D(E("e1", { kind: "rename-flow", prev: { value: "A" }, target: { flow: "f1", next: "B" } })), { was: "A", now: "B" });
  assert.deepEqual(D(E("e1", { kind: "move-flow", prev: { parent: "f2", after: null, index: 0 }, target: { flow: "f1", parent: "f3", after: null } })), { was: "Флоу f2", now: "Флоу f3" });
  assert.deepEqual(D(E("e1", { kind: "move-flow", prev: { parent: null, after: null, index: 0 }, target: { flow: "f1", parent: "f3", after: null } })), { was: t("agTopLevel"), now: "Флоу f3" });
  const rd = D(E("e1", { kind: "redirect", prev: { node: "n2", state: null }, target: { edge: { from: "n1", to: "n2" }, end: "to", to: { node: "n3", state: null } } }));
  assert.deepEqual(rd, { was: "Екран n2", now: "Екран n3" });
  assert.deepEqual(D(E("e1", { kind: "remove-node", prev: null, target: { node: "n1" } })), { was: "Екран n1", now: t("agRemoved") });
  assert.deepEqual(D(E("e1", { kind: "remove-edge", prev: null, target: { edge: { from: "n1", to: "n2" } } })), { was: "Перехід n1", now: t("agRemoved") });
  assert.deepEqual(D(E("e1", { kind: "remove-flow", prev: null, target: { flow: "f9" } })), { was: "Флоу f9", now: t("agRemoved") });
  for (const kind of ["add-screen", "add-edge", "add-state", "add-decision", "add-flow", "note", "anat", "extract"]) assert.equal(D(E("e1", { kind, prev: null, target: { node: "n1" } })), null, kind);
});

/* 16 */
test("нитка: why — перше повідомлення «Ви»; далі за thread; агент і «інший»", () => {
  const m = M([E("e1", { why: "Бо так", replies: [AGENT("Ок?"), ME("Так"), { id: "fr_z", author: "Марина", text: "я теж", ts: "t" }] })]);
  const th = m.sections.queue[0].thread ?? m.sections.awaiting[0].thread;
  assert.deepEqual(th.map((x) => [x.who, x.name, x.text]), [["me", t("agYou"), "Бо так"], ["agent", "Агент", "Ок?"], ["me", t("agYou"), "Так"], ["other", "Марина", "я теж"]]);
});

/* 17 */
test("askFirst: власна, нова, без відповідей і без why", () => {
  const m = M([E("e1"), E("e2", { why: "є" }), E("e3", { replies: [ME()] }), E("e4", { status: "working" }), E("e5", { by: "agent" })]);
  const by = Object.fromEntries(m.sections.queue.map((x) => [x.id, x.askFirst]));
  assert.deepEqual(by, { e1: true, e2: false, e3: false, e4: false, e5: false });
  assert.deepEqual(replyEventFor(m.sections.queue.find((x) => x.id === "e1"), "привіт"), { type: "fe-why", id: "e1", key: "flow:e1", text: "привіт" });
  assert.deepEqual(replyEventFor(m.sections.queue.find((x) => x.id === "e3"), "привіт"), { type: "fe-reply", id: "e3", key: "flow:e3", text: "привіт", awaiting: false });
});

test("nodesOf / clockOf / showTarget", () => {
  assert.deepEqual(nodesOf(E("e1", { kind: "add-edge", target: { edge: { from: "a", to: "b" } } })), ["a", "b"]);
  assert.deepEqual(nodesOf(E("e1", { kind: "redirect", prev: { node: "p" }, target: { edge: { from: "a", to: "b" }, end: "to", to: { node: "c", state: null } } })).sort(), ["a", "b", "c", "p"]);
  assert.deepEqual(nodesOf(E("e1", { kind: "note", target: { flow: "f1", check: { code: "x", ref: "n7#s1" } } })), ["n7"]);
  assert.equal(clockOf(new Date(2026, 0, 2, 3, 4).toISOString()), "03:04");
  assert.equal(clockOf("не дата"), "не дата");
  const m = M([E("e1")]);
  assert.deepEqual(showTarget(m.sections.queue[0]), { flow: "f1", node: "n1", edge: null, nodes: ["n1"] });
});

/* ═══ Розмітка ═══ */
const HT = (m, ui = newUiState()) => panelHTML(m, t, ui);

test("розмітка: без пілюль статусу, часу, номера n, степера", () => {
  const m = M([E("e12", { text: "Звичайна правка" }), E("e13", { status: "done" })]);
  const ui = newUiState(); ui.open = "flow:e12"; ui.doneOpen = true;
  const html = HT(m, ui);
  assert.doesNotMatch(html, /class="[^"]*(?:pill|badge|stepper|\bag-n\b|\bag-time\b|\bag-st\b)/);
  assert.doesNotMatch(html, /#12|>12<|10:00|2026-11-28/);
});

test("розмітка: крапка лише в awaiting", () => {
  const html = HT(M([E("e1"), E("e2", { replies: [AGENT()] })]));
  const card = (id) => html.split('<div class="ag-it').find((c) => c.includes(`data-it="${id}"`));
  assert.match(card("e2"), /class="ag-dot"/);
  assert.doesNotMatch(card("e1"), /ag-dot/);
  assert.equal((html.match(/class="ag-dot"/g) ?? []).length, 1);
});

test("розмітка: розгорнута картка має Було/Стало; Було закреслене (.ag-was)", () => {
  const m = M([E("e1", { prev: { value: "Було" }, target: { node: "n1", field: "label", next: "Стало" } })]);
  const ui = newUiState(); ui.open = "flow:e1";
  const html = HT(m, ui);
  assert.match(html, /class="ag-diff"/);
  assert.match(html, new RegExp(`${t("agWas")}[\\s\\S]*class="ag-was"[^>]*>Було<`));
  assert.match(html, new RegExp(`${t("agNow")}[\\s\\S]*>Стало<`));
  assert.doesNotMatch(HT(m), /ag-diff/, "згорнута картка без блоку");
});

test("розмітка: видалення — «Стало» = прибрано", () => {
  const raw = RAW(); raw.flows[0].nodes[0].removing = true;
  const m = M([E("e1", { kind: "remove-node", prev: null, target: { node: "n1" } })], { raw });
  const ui = newUiState(); ui.open = "flow:e1";
  assert.match(HT(m, ui), new RegExp(`class="ag-now"[^>]*>${t("agRemoved")}<`));
});

test("розмітка: усе, що вводить користувач, екранується", () => {
  const evil = "<script>alert(1)</script>";
  const m = M([E("e1", { text: evil, why: evil, replies: [AGENT(evil), ME(evil)], prev: { value: evil }, target: { node: "n1", field: "label", next: evil } })]);
  const ui = newUiState(); ui.open = "flow:e1"; ui.query = evil; ui.searching = true; ui.drafts["flow:e1"] = evil;
  const html = HT(m, ui);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
});

test("розмітка: рядок перевірки (текст, «де», ключ) і чіп скоупу екрануються — з назв вузлів/флоу, що приходять із файла", () => {
  const evil = '<img src=x onerror="window.__xss=1">"\'><b id=pwn>x</b>';
  const lookup = { ...L, flowTitle: () => evil, nodeLabel: () => evil };
  const ui = newUiState(); ui.checksOpen = true;
  const rows = HT(M([E("e1")], { checks: [{ code: evil, flow: "f1", ref: "n1", text: evil }], lookup }), ui);
  assert.doesNotMatch(rows, /<img|<b id=pwn/, "жодної живої розмітки з даних");
  assert.match(rows, /data-ck=/, "рядок перевірки намальовано");
  assert.match(rows, /class="ag-t">&lt;img/, "текст перевірки екранований");
  assert.match(rows, /class="ag-w">&lt;img/, "«де» перевірки екрановане");
  assert.doesNotMatch(rows, /data-ck="[^"]*"[^>]*onerror/, "ключ рядка не виходить з атрибута");
  const chip = HT(M([E("e1")], { scope: { flow: "f1", node: "n1" }, lookup }), newUiState());
  assert.doesNotMatch(chip, /<img|<b id=pwn/);
  assert.match(chip, /class="ag-scope"[^>]*>&lt;img/, "підпис чіпа скоупу екранований");
});

test("картка: підказка ↶ — ⌘Z на Mac, Ctrl+Z на інших; сама розмітка без втрати", () => {
  const m = M([E("e1")]);
  for (const [mac, want] of [[true, "Скасувати · ⌘Z"], [false, "Скасувати · Ctrl+Z"]]) {
    const ui = newUiState(); ui.mac = mac;
    const html = HT(m, ui);
    assert.ok(html.includes(`data-undo="e1" title="${want}" aria-label="${want}"`), String(mac));
  }
});

test("розмітка: порожні стани, секції, сироти, рядок «Полотно помітило»", () => {
  assert.match(HT(M([])), new RegExp(t("agEmpty")));
  assert.match(HT(M([E("e1")], { query: "ніщо" })), new RegExp(t("agNone")));
  const orph = E("e7", { kind: "add-screen", target: { node: "nX" }, prev: null });
  const h = HT(M([orph], {}));
  assert.match(h, /data-ag="orphans-clear"/);
  assert.match(h, new RegExp(t("agOrphans", 1)));
  const h2 = HT(M([E("e1"), E("e2", { replies: [AGENT()] })]));
  assert.match(h2, new RegExp(t("agAwaiting")));
  assert.match(h2, new RegExp(t("agQueue")));
  assert.doesNotMatch(HT(M([E("e1")])), new RegExp(t("agQueue")), "«Черга» без «Чекає» не підписується");
  assert.match(HT(M([E("e1")], { checks: [{ code: "a", flow: "f1", ref: "n1", text: "A" }] })), new RegExp(t("agNoticed")));
  assert.doesNotMatch(HT(M([E("e1")], { checks: [{ code: "a", flow: "f1", ref: "n1", text: "A" }], query: "правка" })), new RegExp(t("agNoticed")), "ховається при пошуку");
});

test("розмітка: дії (undo/hist/delegate), поле відповіді, режим пошуку", () => {
  const m = M([E("e1"), E("e2", { status: "working" }), E("e3", { replies: [AGENT()] })], { checks: [{ code: "a", flow: "f1", ref: "n1", text: "A" }] });
  const ui = newUiState(); ui.checksOpen = true;
  const html = HT(m, ui);
  assert.match(html, /data-undo="e1"/);
  assert.doesNotMatch(html, /data-undo="e2"/);
  assert.match(html, /data-hist="e2"/);
  assert.match(html, /data-delegate=/);
  assert.match(html, /data-rep="e3"/, "awaiting: поле відповіді одразу");
  assert.doesNotMatch(html, /data-rep="e2"/, "working: без поля");
  assert.doesNotMatch(html, /class="ag-q"/);
  const s = newUiState(); s.searching = true; s.query = "аб";
  assert.match(HT(m, s), /<input class="ag-q"[^>]*value="аб"/);
});

test("публічні функції DOM-шару експортовані", () => {
  assert.equal(typeof renderAgentPanel, "function");
  assert.equal(typeof bindAgentPanel, "function");
});

/* ═══ Маршрутизація ═══ */
function fakeCtl(depth = 1) {
  const c = { calls: [] };
  const ok = async (name, ...a) => { c.calls.push([name, ...a]); return { ok: true }; };
  Object.assign(c, {
    undoDepthOf: (id) => { c.calls.push(["undoDepthOf", id]); return depth; },
    undo: () => ok("undo"), dropEdit: (id) => ok("dropEdit", id), reply: (id, text, me) => ok("reply", id, text, me),
    setWhy: (id, text) => ok("setWhy", id, text), delegate: (chk) => ok("delegate", chk), removeOrphans: () => ok("removeOrphans"),
  });
  return c;
}
const fakeCtx = () => { const x = { log: [], drafts: {} }; return Object.assign(x, { me: "Я", show: (i) => x.log.push(["show", i]), openHistory: (id) => x.log.push(["hist", id]), toast: (k, ...a) => x.log.push(["toast", k, ...a]), ui: { drafts: x.drafts }, rerender: () => x.log.push(["rerender"]) }); };
const calls = (c) => c.calls.filter((x) => x[0] !== "undoDepthOf");

test("fe-undo: глибина 1 → undo; >1 → тост із глибиною; 0 → dropEdit", async () => {
  let c = fakeCtl(1), x = fakeCtx();
  await routePanelEvent({ type: "fe-undo", id: "e1" }, c, x);
  assert.deepEqual(calls(c), [["undo"]]);
  c = fakeCtl(3); x = fakeCtx();
  await routePanelEvent({ type: "fe-undo", id: "e1" }, c, x);
  assert.deepEqual(calls(c), []);
  assert.deepEqual(x.log, [["toast", "agUndoDepth", 3]]);
  c = fakeCtl(0); x = fakeCtx();
  await routePanelEvent({ type: "fe-undo", id: "e1" }, c, x);
  assert.deepEqual(calls(c), [["dropEdit", "e1"]]);
});

test("fe-reply: awaiting → тост agSent; не awaiting → без тосту; відмова → чернетка повертається й тост помилки", async () => {
  let c = fakeCtl(), x = fakeCtx();
  await routePanelEvent({ type: "fe-reply", id: "e1", text: "так", awaiting: true }, c, x);
  assert.deepEqual(calls(c), [["reply", "e1", "так", "Я"]]);
  assert.deepEqual(x.log, [["toast", "agSent"]]);
  c = fakeCtl(); x = fakeCtx();
  await routePanelEvent({ type: "fe-reply", id: "e1", text: "так", awaiting: false }, c, x);
  assert.deepEqual(x.log, []);
  c = fakeCtl(); c.reply = async () => ({ ok: false, reason: "taken" }); x = fakeCtx();
  await routePanelEvent({ type: "fe-reply", id: "e1", text: "так", awaiting: true, key: "flow:e1" }, c, x);
  assert.equal(x.drafts["flow:e1"], "так");
  assert.deepEqual(x.log, [["toast", "agErrTaken"], ["rerender"]]);
});

test("fe-why і fe-reply — різні виклики контролера", async () => {
  const c = fakeCtl(), x = fakeCtx();
  await routePanelEvent({ type: "fe-why", id: "e1", text: "чому" }, c, x);
  assert.deepEqual(calls(c), [["setWhy", "e1", "чому"]]);
});

test("fe-delegate і fe-orphans-clear — рівно один виклик", async () => {
  const c = fakeCtl(), x = fakeCtx();
  const chk = { code: "a", flow: "f1", ref: "n1", text: "A" };
  await routePanelEvent({ type: "fe-delegate", check: chk }, c, x);
  await routePanelEvent({ type: "fe-orphans-clear" }, c, x);
  assert.deepEqual(calls(c), [["delegate", chk], ["removeOrphans"]]);
});

test("fe-show / fe-history / fe-search — лише ctx", async () => {
  const c = fakeCtl(), x = fakeCtx();
  const item = { id: "e1", flow: "f1", nodes: ["n1"] };
  await routePanelEvent({ type: "fe-show", id: "e1", item }, c, x);
  await routePanelEvent({ type: "fe-history", id: "e1" }, c, x);
  await routePanelEvent({ type: "fe-search", query: "x" }, c, x);
  assert.deepEqual(c.calls, []);
  assert.deepEqual(x.log, [["show", item], ["hist", "e1"]]);
});

test("toastKeyFor: усі коди контролера й сервера мають ключ; невідомий → загальний; успіх reply → agSent", () => {
  const codes = ["unreadable", "busy", "stale", "changed-meanwhile", "taken", "gone", "unknown", "too-many-replies", "bad-reply", "empty", "scope-changed", "bad-sha", "bad-intent", "dup-screen", "sha-not-found"];
  const seen = new Set();
  for (const reason of codes) {
    const k = toastKeyFor({ type: "fe-reply" }, { ok: false, reason });
    assert.ok(k && DICT.uk[k] !== undefined && DICT.en[k] !== undefined, `${reason} → ${k}`);
    assert.notEqual(k, "agErrGeneric", `${reason} має власний ключ`);
    seen.add(k);
  }
  assert.equal(seen.size, codes.length, "кожен код має свій ключ");
  assert.equal(toastKeyFor({ type: "fe-undo" }, { ok: false, reason: "error", code: "sha-not-found" }), toastKeyFor({}, { ok: false, reason: "sha-not-found" }));
  assert.equal(toastKeyFor({}, { ok: false, reason: "щось-нове" }), "agErrGeneric");
  assert.equal(toastKeyFor({ type: "fe-team-resolve" }, { ok: false, code: "unread" }), "agkErrPins", "коментарі не прочитались — не «запису вже немає»");
  assert.equal(toastKeyFor({}, { ok: false, reason: "stale", rollbackFailed: true }), "agErrRollback");
  assert.equal(toastKeyFor({ type: "fe-reply", awaiting: true }, { ok: true }), "agSent");
  assert.equal(toastKeyFor({ type: "fe-reply", awaiting: false }, { ok: true }), null);
  assert.equal(toastKeyFor({ type: "fe-undo" }, { ok: true }), null);
  for (const k of TOAST_KEYS) assert.ok(DICT.uk[k] !== undefined && DICT.en[k] !== undefined, k);
});

test("toastKeyFor (Т-Б17a): причини наміру → ключі; збій журналу → agErrLogFailed; no-change тихо; note «changed» при скасуванні → agErrChanged", () => {
  const key = (res, ev = {}) => toastKeyFor(ev, { ok: false, ...res });
  for (const r of ["no-node", "no-edge", "no-state", "no-flow"]) assert.equal(key({ reason: r }), "agErrGone", r);
  assert.equal(key({ reason: "changed" }), "agErrChanged");
  assert.equal(key({ reason: "id-clash" }), "agErrIdClash");
  assert.equal(key({ reason: "v1" }), "agErrV1");
  assert.equal(key({ reason: "downgrade" }), "agErrDowngrade");
  assert.equal(key({ reason: "blocked" }), "agErrBlocked");
  assert.equal(key({ reason: "has-children" }), "agErrHasChildren");
  assert.equal(key({ reason: "dup-edge" }), "agErrDupEdge");
  assert.equal(key({ reason: "cycle" }), "agErrCycle");
  assert.equal(key({ reason: "too-large" }), "agErrTooLarge");
  assert.equal(key({ reason: "bad-flow" }), "agErrGeneric", "невідоме лишається загальним");
  assert.equal(key({ reason: "error", which: "edits" }), "agErrLogFailed", "журнал не записано");
  assert.equal(key({ reason: "error", which: "edits", code: "net" }), "agErrLogFailed", "невідомий код транспорту теж = збій журналу");
  assert.equal(key({ reason: "error", which: "edits", code: "busy" }), "agErrBusy", "відомий код сервера важливіший");
  assert.equal(key({ reason: "error" }), "agErrGeneric", "помилка не журналу — загальний ключ");
  assert.equal(key({ reason: "no-change" }), null, "жест нічого не змінив — тихо");
  assert.equal(toastKeyFor({ type: "undo" }, { ok: true, note: "changed" }), "agErrChanged");
  assert.equal(toastKeyFor({ type: "redo" }, { ok: true, note: "changed" }), "agErrChanged");
  assert.equal(toastKeyFor({ type: "undo" }, { ok: true }), null);
  assert.equal(toastKeyFor({ type: "fe-undo" }, { ok: true, note: "changed" }), null, "панельна подія своїх правил не змінює");
  for (const k of ["agErrLogFailed", "agErrIdClash", "agErrV1", "agErrDowngrade", "agErrBlocked", "agErrHasChildren", "agErrDupEdge", "agErrCycle", "agErrTooLarge"]) assert.ok(TOAST_KEYS.includes(k) && DICT.uk[k] && DICT.en[k], k);
});

/* ═══ Охоронці ═══ */
test("іконки: agent, undo, redo, clock, flowedit, revert; ico кидає на невідомій", () => {
  for (const n of ["agent", "undo", "redo", "clock", "flowedit", "revert", "search", "x", "warn"]) assert.doesNotThrow(() => ico(n), n);
  assert.throws(() => ico("nope"));
  const src = readFileSync(path.join(ROOT, "app/icons.js"), "utf8");
  for (const m of src.matchAll(/^ {2}([a-z][a-zA-Z0-9]*): `/gm)) assert.ok(ICONS[m[1]], m[1]);
});

test("модуль без кириличних літералів і без DOM/мережі на імпорті", () => {
  const src = readFileSync(path.join(ROOT, "app/flow-edits-view.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(?<!:)\/\/[^\n]*/g, "");
  assert.doesNotMatch(src, /["'`][^"'`\n]*[а-яіїєґА-ЯІЇЄҐ][^"'`\n]*["'`]/);
  assert.doesNotMatch(src, /\bfetch\s*\(/);
});

test("i18n: ключі ag* парні в UK і EN", () => {
  const a = Object.keys(DICT.uk).filter((k) => k.startsWith("ag")), b = Object.keys(DICT.en).filter((k) => k.startsWith("ag"));
  assert.deepEqual(a.sort(), b.sort());
  assert.ok(a.length >= 30);
});

/* sources: */
const PIN = (o = {}) => ({ key: "pin:p1", source: "pin", id: "p1", n: 3, at: 0, type: "pin", state: "new", title: "Кнопка мала", where: "#3 · Екран", flow: "f1", nodes: ["n1"],
  edge: null, diff: null, thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canClose: true, canReopen: false, canTakeBack: false, canReset: false,
  overridden: false, edit: null, haystack: "кнопка мала #3 екран", ...o });
const MS = (edits, items) => panelModel({ sources: [{ source: "flow", edits, raw: RAW() }, { source: "pin", items }], checks: [], query: "", scope: null, flowId: "f1", lookup: L, me: "Я", t });

test("sources: готові елементи джерела зливаються з правками; лічильники, byNode, сортування за at", () => {
  const m = MS([E("e1", { at: "2026-11-28T09:00:00Z" })], [PIN({ at: Date.parse("2026-11-28T11:00:00Z") }), PIN({ key: "pin:p2", id: "p2", state: "awaiting", n: 4, nodes: ["n2"], at: Date.parse("2026-11-28T10:00:00Z") })]);
  assert.deepEqual(m.sections.awaiting.map((x) => x.id), ["p2"]);
  assert.deepEqual(m.sections.queue.map((x) => x.id), ["p1", "e1"], "пін новіший за правку — вище");
  assert.deepEqual([m.counts.open, m.counts.awaiting], [3, 1]);
  assert.deepEqual(m.byNode["f1:n1"], { n: 2, awaiting: false });
  assert.deepEqual(m.byNode["f1:n2"], { n: 1, awaiting: true });
});

test("sources: пошук #n і скоуп вузла діють на нові типи; done — у «Готово»", () => {
  const items = [PIN(), PIN({ key: "pin:p2", id: "p2", n: 4, state: "done", haystack: "інший #4" })];
  assert.deepEqual(MS([], items).sections.done.map((x) => x.id), ["p2"]);
  const M2 = (extra) => panelModel({ sources: [{ source: "pin", items }], checks: [], flowId: "f1", lookup: L, me: "Я", t, ...extra });
  assert.deepEqual(M2({ query: "#3" }).sections.queue.map((x) => x.id), ["p1"]);
  assert.deepEqual(M2({ scope: { flow: "f1", node: "n9" } }).sections.queue, []);
});

test("sources: порядок за at, а не за n: правка з меншим n, але новіша, — вище за пін", () => {
  const m = MS([E("e1", { at: "2026-11-28T12:00:00Z" })], [PIN({ n: 3, at: Date.parse("2026-11-28T11:00:00Z") })]);
  assert.deepEqual(m.sections.queue.map((x) => x.id), ["e1", "p1"]);
});

test("sources: на рівних at порядок за n (як у Б); tuner (at 0) — нижче правок", () => {
  const TUN = PIN({ key: "tuner:pkg", id: "pkg", source: "tuner", type: "tuner", n: 0, at: 0, nodes: [] });
  const m = MS([E("e1", { at: "2026-11-28T09:00:00Z" }), E("e2", { at: "2026-11-28T09:00:00Z" })], [TUN]);
  assert.deepEqual(m.sections.queue.map((x) => x.id), ["e2", "e1", "pkg"]);
});

test("sources: items джерела без edits — orphans 0 і не псують перевірки", () => {
  const m = MS([], [PIN()]);
  assert.equal(m.sections.orphans, 0);
});

test("summaryOfSources: пігулка рахує всі джерела; summaryOf без змін", () => {
  const edits = [E("e1")];
  const s = summaryOfSources([{ source: "flow", edits, raw: RAW() }, { source: "pin", items: [PIN({ state: "awaiting" })] }], [], "f1", L, t);
  assert.deepEqual([s.open, s.awaiting, s.markState], [2, 1, "ask"]);
  assert.deepEqual(summaryOf(edits, [], "f1", RAW(), L, t), summaryOfSources([{ source: "flow", edits, raw: RAW() }], [], "f1", L, t));
});

/* flow-2c: Т-В18 — render: / events: */
const TUNER = (o = {}) => PIN({ key: "tuner:pkg", source: "tuner", id: "pkg", type: "tuner", n: 0, title: "2 правки стилю", where: "Екран home", flow: "", nodes: [], canClose: false,
  canReset: true, details: [{ el: "Заголовок", prop: "font-size", from: "28px", to: "32px" }], note: "Дрібниці", haystack: "тюнер", ...o });
const MP = (items) => panelModel({ sources: [{ source: "pin", items }], checks: [], flowId: "f1", lookup: L, me: "Я", t });

test("render: тип-іконки pin/team/tuner; дії за прапорцями; ↶ і годинника нема", () => {
  const html = HT(MP([PIN(), PIN({ key: "team:b", source: "team", id: "b", type: "team", canTakeBack: true }), TUNER()]));
  const card = (key) => html.split('<div class="ag-it').find((c) => c.includes(`data-key="${key}"`));
  assert.match(card("pin:p1"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape"/, "пін — міні-пін, силует логотипа (спека пінів 2.1, 4)");
  assert.doesNotMatch(card("pin:p1"), /ds-bubble__mark|data-am-key/, "марки в міні-піні нема");
  assert.ok(!card("pin:p1").includes(ico("pin", 14)), "значка «маркер на мапі» більше нема");
  assert.ok(card("team:b").includes(ico("comment", 14)));
  assert.ok(card("tuner:pkg").includes(ico("sliders", 14)));
  assert.match(card("pin:p1"), /data-close="p1"/);
  assert.doesNotMatch(card("pin:p1"), /data-takeback|data-treset/);
  assert.match(card("team:b"), /data-close="b"[\s\S]*data-takeback="b"/);
  assert.match(card("tuner:pkg"), /data-treset="pkg"/);
  assert.doesNotMatch(card("tuner:pkg"), /data-close/);
  assert.doesNotMatch(html, /data-undo|data-hist/);
  assert.match(card("pin:p1"), /data-src="pin"/);
});

test("render: міні-пін — тон за станом, як пін на сторінці: чекає — ask без крапки, нове — ink, готово — done; командний рядок — значок і крапка", () => {
  const ui = Object.assign(newUiState(), { doneOpen: true });
  const tone = (state) => /class="ds-bubble(?: ds-bubble--(ink|ask|done))? ds-bubble--agent"/.exec(HT(MP([PIN({ state })]), ui))?.[1];
  assert.deepEqual(["awaiting", "new", "done"].map(tone), ["ask", "ink", "done"]);
  const html = HT(MP([PIN({ state: "awaiting" }), PIN({ key: "team:b", source: "team", id: "b", type: "team", state: "awaiting" })]));
  const card = (key) => html.split('<div class="ag-it').find((c) => c.includes(`data-key="${key}"`));
  assert.doesNotMatch(card("pin:p1"), /ag-dot/, "бурштин каже «чекає» сам; текстом — розділ «Чекає вашої відповіді»");
  assert.deepEqual(["working", "withdrawn"].map(tone), ["ink", "done"], "у роботі — чорнило (силует не рухається), відкликаний — «готово»");
  assert.match(card("team:b"), new RegExp(`${ico("comment", 14).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<i class="ag-dot"`), "командний — як був");
  assert.doesNotMatch(card("team:b"), /ds-bubble/);
});

test("render: міні-пін несе номер піна, як пін на сторінці; номера нема — логотип із вікном (спека пінів 2.1)", () => {
  const icon = (o) => HT(MP([PIN(o)])).split('<div class="ag-it').find((c) => c.includes('data-key="pin:p1"')).match(/<div class="ag-ic ag-ic--bubble">[\s\S]*?<\/div>/)[0];
  assert.match(icon({}), /<span class="ds-bubble__n">3<\/span><\/span><\/div>$/);
  for (const n of [null, undefined, 0]) {
    assert.match(icon({ n }), /<path class="ds-bubble__win" d="[^"]+"\/><\/svg><\/span><\/div>$/, String(n));
    assert.doesNotMatch(icon({ n }), /ds-bubble__n/, String(n));
  }
});

test("render: flow-картка без data-src і без нових дій", () => {
  const html = HT(M([E("e1")]));
  assert.doesNotMatch(html, /data-src|data-close|data-reopen|data-takeback|data-treset/);
});

test("render: закритий — «Відкрити знову»; тюнер розгорнуто — .ag-tun і записка", () => {
  const done = HT(MP([PIN({ state: "done", canClose: false, canReopen: true })]), Object.assign(newUiState(), { doneOpen: true }));
  assert.match(done, /data-reopen="p1"/);
  assert.doesNotMatch(done, /data-close/);
  const ui = newUiState(); ui.open = "tuner:pkg";
  const open = HT(MP([TUNER()]), ui);
  assert.match(open, /class="ag-tun"[\s\S]*Заголовок[\s\S]*font-size 28px → 32px/);
  assert.match(open, /class="ag-note">Дрібниці</);
  assert.doesNotMatch(open, /data-rep/, "у тюнера нема поля відповіді");
  assert.doesNotMatch(HT(MP([TUNER()])), /ag-tun/, "згорнутий — без деталей");
});

test("render: розгорнутий пін — нитка й поле відповіді", () => {
  const ui = newUiState(); ui.open = "pin:p1";
  const html = HT(MP([PIN({ thread: [{ who: "agent", name: "Агент", text: "Готово?" }] })]), ui);
  assert.match(html, /class="ag-thr"[\s\S]*Готово\?/);
  assert.match(html, /data-rep="p1"/);
});

test("render: текст людини й назви екранованих; атрибути двобапові", () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const ui = newUiState(); ui.open = "tuner:pkg";
  const html = HT(MP([PIN({ title: evil, where: evil }), TUNER({ details: [{ el: evil, prop: evil, from: evil, to: evil }], note: evil })]), ui);
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /='[^']*\$\{/);
});

test("i18n: agx* парні й нові ключі є", () => {
  const a = Object.keys(DICT.uk).filter((k) => k.startsWith("agx")), b = Object.keys(DICT.en).filter((k) => k.startsWith("agx"));
  assert.deepEqual(a.sort(), b.sort());
  for (const k of ["agxReopen", "agxTakeBack", "agxTunerReset"]) assert.ok(a.includes(k), k);
});

test("events: replyEventFor — source лише для не-flow; flow без змін", () => {
  const p = MP([PIN({ state: "awaiting" })]).sections.awaiting[0];
  assert.deepEqual(replyEventFor(p, "так"), { type: "fe-reply", id: "p1", key: "pin:p1", text: "так", awaiting: true, source: "pin" });
  assert.deepEqual(replyEventFor(M([E("e3", { replies: [AGENT()] })]).sections.awaiting[0], "так"), { type: "fe-reply", id: "e3", key: "flow:e3", text: "так", awaiting: true });
});

test("events: routePanelEvent веде не-flow події в ctx.handlers; ctl не чіпається; невдача повертає чернетку й дає тост", async () => {
  const calls = [], toasts = [], ui = newUiState();
  const H = { reply: async (id, text) => { calls.push(["reply", id, text]); return { ok: true }; }, resolve: async (id) => { calls.push(["resolve", id]); return { ok: true }; },
    reopen: async (id) => { calls.push(["reopen", id]); return { ok: true }; }, takeback: async (id) => { calls.push(["takeback", id]); return { ok: true }; },
    reset: async (id) => { calls.push(["reset", id]); return { ok: false, code: "unknown" }; } };
  const ctx = { handlers: { pin: H, team: H, tuner: H }, toast: (k) => toasts.push(k), ui, rerender() {}, me: "Я" };
  await routePanelEvent({ type: "fe-reply", source: "pin", id: "p1", key: "pin:p1", text: "так", awaiting: true }, null, ctx);
  await routePanelEvent({ type: "fe-resolve", source: "team", id: "b" }, null, ctx);
  await routePanelEvent({ type: "fe-reopen", source: "pin", id: "p1" }, null, ctx);
  await routePanelEvent({ type: "fe-takeback", source: "team", id: "b" }, null, ctx);
  await routePanelEvent({ type: "fe-tuner-reset", source: "tuner", id: "pkg" }, null, ctx);
  assert.deepEqual(calls, [["reply", "p1", "так"], ["resolve", "b"], ["reopen", "p1"], ["takeback", "b"], ["reset", "pkg"]]);
  assert.deepEqual(toasts, ["agSent", "agErrUnknown"]);
  const bad = { ...ctx, handlers: { pin: { reply: async () => ({ ok: false, code: "unavailable" }) } } };
  await routePanelEvent({ type: "fe-reply", source: "pin", id: "p1", key: "pin:p1", text: "чернетка", awaiting: false }, null, bad);
  assert.equal(ui.drafts["pin:p1"], "чернетка");
  assert.deepEqual(await routePanelEvent({ type: "fe-resolve", source: "nope", id: "x" }, null, ctx), { ok: false, code: "unknown" });
  assert.deepEqual(await routePanelEvent({ type: "fe-resolve", source: "pin", id: "x" }, null, { ...ctx, handlers: {} }), { ok: false, code: "unknown" });
});

test("events: fe-show не-flow елемента не йде в обробники й не чіпає ctl", async () => {
  let shown = null;
  const r = await routePanelEvent({ type: "fe-show", id: "p1", key: "pin:p1", item: { source: "pin" } }, null, { show: (i) => { shown = i; }, handlers: {} });
  assert.equal(r, null);
  assert.equal(shown.source, "pin");
});

/* ревʼю Т-Б17b: нейтральний автор відповіді власника */
test("OWNER_AUTHOR: службове слово `owner` читається як «я» (показ — agYou) з іменем у профілі й без, в uk і en; чуже імʼя лишається чужим", () => {
  assert.equal(OWNER_AUTHOR, "owner", "значення — частина формату журналу (docs/agents/flow.md), не локалізоване слово");
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    try {
      for (const me of ["Я", ""]) {
        const m = M([E("e1", { replies: [{ id: "fr_o", author: OWNER_AUTHOR, text: "Відповів з полотна", ts: "t" }, { id: "fr_z", author: "Марина", text: "я теж", ts: "t" }] })], { me, t });
        const th = m.sections.queue[0].thread;
        assert.deepEqual(th[0], { who: "me", name: t("agYou"), text: "Відповів з полотна" }, `${lang}/${me || "без імені"}`);
        assert.notEqual(DICT[lang].agYou, OWNER_AUTHOR);
        if (me) assert.equal(th[1].who, "other"); else assert.equal(th[1].who, "me", "без імені всі не-агентські — мої");
      }
    } finally { setLang("uk"); }
  }
});

/* flow-2g Г1 поправка 2: «+» у шапці «Агента» прибрано — «Запитати агента» живе в пігулці острівця (дубль). */
test("поправка 2: шапка «Агента» без «+» (data-ag=add), навіть якщо оболонка передала addOn", () => {
  const m = M([E("e1")]);
  const ui = newUiState(); ui.addOn = true;
  for (const h of [HT(m), HT(m, ui)]) {
    assert.ok(!h.includes('data-ag="add"'));
    assert.ok(!h.includes(t("ptAskTip")));
    assert.ok(h.includes('data-ag="search"') && h.includes('data-ag="close"'));
  }
});

/* Піни, план B (спека пінів 4): поле відповіді панелі «Агент» — поле ДС; Enter надсилає (`enterSends`). */
test("render: поле відповіді — поле ДС за ключем картки, data-rep лишається; чернетка відкриває; старих .ag-rep/.ag-send нема", () => {
  const ui = newUiState(); ui.drafts["pin:p1"] = "Майже <b>";
  const html = HT(MP([PIN({ state: "awaiting" }), PIN({ key: "pin:p2", id: "p2", state: "awaiting" })]), ui);
  assert.match(html, /<div class="ds-reply" data-reply-for="pin:p1" data-open data-rep="p1"><textarea class="ds-reply__ta" rows="1" placeholder="Відповісти" aria-label="Відповісти">Майже &lt;b&gt;<\/textarea>/);
  assert.match(html, /<div class="ds-reply" data-reply-for="pin:p2" data-rep="p2"><textarea/, "без чернетки — поле в спокої (32 px)");
  assert.match(html, /data-reply-act="cancel"><span class="ds-btn__label">Скасувати<\/span>[\s\S]*?data-reply-act="send"><span class="ds-btn__label">Надіслати</);
  assert.doesNotMatch(html, /ag-rep|ag-send/);
});

test("bind: Enter у полі — fe-reply/fe-why з обрізаним текстом, чернетка порожніє, поле очищене; набір веде ui.drafts; клік у полі не згортає картку", () => {
  const on = {};
  const el = { addEventListener: (type, f) => { (on[type] ??= []).push(f); }, removeEventListener() {}, contains: () => true };
  const ui = newUiState();
  ui.model = MP([PIN({ state: "awaiting" })]);
  const events = [];
  let renders = 0;
  const dispose = bindAgentPanel(el, { ui, onEvent: (ev) => events.push(ev), rerender: () => { renders += 1; } });
  const send = { disabled: false }, foot = { inert: false };
  const field = { dataset: { replyFor: "pin:p1" }, removeAttribute() {}, setAttribute() {}, contains: () => false, ownerDocument: { activeElement: null },
    querySelector: (s) => (s === ".ds-reply__ta" ? ta : s === ".ds-reply__foot" ? foot : send) };
  const ta = { value: "", style: {}, scrollHeight: 18, ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight: "158px" }) } },
    removeAttribute() {}, toggleAttribute() {}, focus() { this.focused = true; }, matches: (s) => s === ".ds-reply__ta",
    closest: (s) => (s === ".ds-reply" || s === ".ds-reply__ta" ? (s === ".ds-reply" ? field : ta) : null), blur() {} };
  const fire = (type, ev) => { for (const f of on[type] ?? []) f(ev); };
  ta.value = "  Так, роби  ";
  fire("input", { target: ta });
  assert.equal(ui.drafts["pin:p1"], "  Так, роби  ");
  let stopped = false;
  const key = { key: "Enter", target: ta, preventDefault() {}, stopPropagation() { stopped = true; } };
  fire("keydown", key);
  assert.deepEqual(events.map((e) => [e.type, e.text, e.awaiting]), [["fe-reply", "Так, роби", true]]);
  assert.equal(ui.drafts["pin:p1"], "");
  assert.equal(ta.value, "", "прийняте — поле очищене");
  assert.ok(stopped, "набір у полі не доходить до клавіш оболонки");
  ta.value = "рядок";
  fire("keydown", { key: "Enter", shiftKey: true, target: ta, preventDefault() { throw new Error("Shift+Enter — новий рядок"); }, stopPropagation() {} });
  assert.equal(events.length, 1);
  fire("click", { target: { closest: (s) => (s === ".ds-reply" ? field : null) } });
  assert.equal(renders, 0, "клік у полі не відкриває й не згортає картку");
  assert.equal(ta.focused, true, "клік повз текст поля — фокус у поле (ДС)");
  assert.equal(typeof dispose, "function");
});

test("bind: поле картки (`ui.cardDraft`) веде чернетку контролера — набір і «Скасувати» йдуть у `onDraft`, відправка поле не чистить", () => {
  const on = {};
  const el = { addEventListener: (type, f) => { (on[type] ??= []).push(f); }, removeEventListener() {}, contains: () => true };
  const ui = newUiState();
  ui.model = MP([PIN({ state: "awaiting" })]);
  const events = [], drafted = [];
  ui.cardDraft = () => "";
  ui.onDraft = (key, text) => { drafted.push([key, text]); return true; };
  bindAgentPanel(el, { ui, onEvent: (ev) => events.push(ev), rerender() {} });
  const send = { disabled: false }, foot = { inert: false };
  const field = { dataset: { replyFor: "pin:p1" }, removeAttribute() {}, setAttribute() {}, contains: () => false, ownerDocument: { activeElement: null },
    querySelector: (s) => (s === ".ds-reply__ta" ? ta : s === ".ds-reply__foot" ? foot : send) };
  const ta = { value: "ні", style: {}, scrollHeight: 18, ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight: "158px" }) } },
    removeAttribute() {}, toggleAttribute() {}, focus() {}, matches: (s) => s === ".ds-reply__ta", closest: (s) => (s === ".ds-reply" ? field : s === ".ds-reply__ta" ? ta : null), blur() {} };
  const fire = (type, ev) => { for (const f of on[type] ?? []) f(ev); };
  fire("input", { target: ta });
  fire("keydown", { key: "Enter", target: ta, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual([events.map((e) => e.text), ta.value, ui.drafts["pin:p1"]], [["ні"], "ні", undefined], "поле чистить лише прийнята відповідь");
  fire("click", { target: { closest: (s) => (s === ".ds-reply" ? field : s === "[data-reply-act]" ? { dataset: { replyAct: "cancel" } } : null) } });
  assert.deepEqual([drafted, ta.value, ui.drafts["pin:p1"]], [[["pin:p1", "ні"], ["pin:p1", ""]], "", undefined]);
  assert.match(HT(MP([PIN({ state: "awaiting" })]), Object.assign(newUiState(), { cardDraft: () => "з картки" })), /data-open[^>]*><textarea[^>]*>з картки</, "перелік малюється з чернетки картки");
});

/* ═══ Правка власних завдань агента (✎, подвійний клік, F2) ═══ */
const NOTE = (id, patch = {}) => E(id, { kind: "note", flow: "f1", target: { flow: "f1" }, prev: null, ...patch });
const cardOf = (html, key) => html.split('<div class="ag-it').find((c) => c.includes(`data-key="${key}"`)) ?? "";
const hasPen = (html, key) => cardOf(html, key).includes(`data-edit="${key}"`);
const WITHDRAWER = (id, cancels) => E(id, { kind: "note", flow: "", target: { restore: { sha: "abcdef12", at: "2026-11-28T09:05:00Z", cancels } }, text: "Повернено" });

test("canEdit (flow): лише власна проста нотатка, не взята й не знята; правки-описи й службові нотатки — ні", () => {
  const edits = [NOTE("e1"), NOTE("e2", { status: "working" }), NOTE("e3", { replies: [AGENT()] }), NOTE("e4", { status: "done" }), E("e5"), NOTE("e6", { target: { check: { code: "dead-end", ref: "n1" } } }),
    NOTE("e7", { by: "agent" }), NOTE("e8"), WITHDRAWER("e9", ["e8"]), NOTE("e10", { replies: [ME("уточнення")] })];
  const m = M(edits);
  const all = [...m.sections.awaiting, ...m.sections.queue, ...m.sections.done];
  const can = Object.fromEntries(all.map((i) => [i.id, i.canEdit]));
  assert.deepEqual(can, { e1: true, e2: false, e3: false, e4: false, e5: false, e6: false, e7: false, e8: false, e9: false, e10: true });
  assert.equal(all.find((i) => i.id === "e8").state, "withdrawn");
  assert.equal(all.find((i) => i.id === "e9").type, "revert");
  assert.equal(all.find((i) => i.id === "e6").type, "check");
});

test("panelHTML: ✎ рівно на картках «так» — нотатка власника, пін new/awaiting; на решті (взята, check, revert, relabel, done, команда, тюнер) його нема", () => {
  const edits = [NOTE("e1"), NOTE("e2", { status: "working" }), NOTE("e3", { replies: [AGENT()] }), E("e5"), NOTE("e6", { target: { check: { code: "dead-end", ref: "n1" } } }), WITHDRAWER("e9", ["e8"]), NOTE("e8")];
  const items = [PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", state: "awaiting", canEdit: true }), PIN({ key: "pin:p3", id: "p3", state: "done", canClose: false, canReopen: true, canEdit: false }),
    PIN({ key: "team:b", source: "team", id: "b", type: "team", canTakeBack: true, canEdit: false }), TUNER()];
  const ui = newUiState(); ui.doneOpen = true;
  const html = HT(panelModel({ sources: [{ source: "flow", edits, raw: RAW() }, { source: "pin", items: items.slice(0, 3) }, { source: "team", items: [items[3]] }, { source: "tuner", items: [items[4]] }], checks: [], flowId: "f1", lookup: L, me: "Я", t }), ui);
  const yes = ["flow:e1", "pin:p1", "pin:p2"], no = ["flow:e2", "flow:e3", "flow:e5", "flow:e6", "flow:e9", "flow:e8", "pin:p3", "team:b", "tuner:pkg"];
  for (const k of yes) assert.ok(hasPen(html, k), k);
  for (const k of no) { assert.ok(cardOf(html, k) !== "", "картка є: " + k); assert.ok(!hasPen(html, k), k); }
  assert.equal((html.match(/data-edit="/g) ?? []).length, yes.length);
  const pen = ico("pencil", 14), label = t("cmtEdit");
  assert.ok(cardOf(html, "pin:p1").includes(`<button class="ag-ib" type="button" data-fk="data-edit:pin:p1" data-edit="pin:p1" title="${label}" aria-label="${label}">${pen}</button>`));
});

test("panelHTML: порядок кнопок — на піні ✎ після ✓; на нотатці ✎ перед ↶", () => {
  const html = HT(MS([NOTE("e1")], [PIN({ canEdit: true })]));
  const pin = cardOf(html, "pin:p1"), note = cardOf(html, "flow:e1");
  assert.ok(pin.indexOf("data-close") > 0 && pin.indexOf("data-close") < pin.indexOf("data-edit="));
  assert.ok(note.indexOf("data-edit=") > 0 && note.indexOf("data-edit=") < note.indexOf("data-undo"));
});

test("panelHTML: редагування — картка on+ag-editing, у .ag-m лише поле з чернеткою й Зберегти/Скасувати; без .ag-act і поля відповіді; чернетка екранована", () => {
  const ui = newUiState(); ui.editing = "pin:p1"; ui.editDraft = "Нове <b>завдання</b>";
  const html = HT(MP([PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", canEdit: true })]), ui);
  const c = cardOf(html, "pin:p1");
  assert.match(c.split('"')[0], /\bon\b.*\bag-editing\b/);
  assert.match(c, /<textarea class="cmt-edit ag-edit" data-edit-ta="pin:p1" aria-label="Редагувати">Нове &lt;b&gt;завдання&lt;\/b&gt;<\/textarea>/);
  assert.match(c, /<div class="cmt-acts"><button type="button" class="cmt-act" data-edit-save[^>]*>Зберегти<\/button><button type="button" class="cmt-act" data-edit-cancel[^>]*>Скасувати<\/button><\/div>/);
  assert.ok(!c.includes('class="ag-act"') && !c.includes("ds-reply") && !c.includes("ag-hd") && !c.includes("data-edit="), "лише поле");
  assert.ok(cardOf(html, "pin:p2").includes('data-edit="pin:p2"') && !cardOf(html, "pin:p2").includes("ag-editing"), "інша картка — звичайна");
});

test("panelHTML: поле лишається, поки редагуєш, навіть коли картка вже не редагована (агент узяв)", () => {
  const ui = newUiState(); ui.editing = "pin:p1"; ui.editDraft = "мій текст";
  const html = HT(MP([PIN({ canEdit: false, state: "awaiting" })]), ui);
  assert.ok(cardOf(html, "pin:p1").includes('data-edit-ta="pin:p1"'));
});

test("newUiState: editing і editDraft", () => {
  const u = newUiState();
  assert.deepEqual([u.editing, u.editDraft], [null, ""]);
});

test("fe-text (flow): ctl.setText(id, text); успіх — тихо, чернетки не чіпаємо", async () => {
  const c = fakeCtl(); c.setText = async (id, text) => { c.calls.push(["setText", id, text]); return { ok: true }; };
  const x = fakeCtx(); x.ui.editing = null;
  const res = await routePanelEvent({ type: "fe-text", id: "e1", key: "flow:e1", text: "нове" }, c, x);
  assert.deepEqual(calls(c), [["setText", "e1", "нове"]]);
  assert.deepEqual([res.ok, x.log, x.ui.editing], [true, [], null]);
});

test("fe-text (pin): handlers.pin.edit(id, text), ctl не чіпаємо; команда без edit → unknown", async () => {
  const x = fakeCtx(), got = [];
  x.handlers = { pin: { edit: (id, text) => { got.push([id, text]); return { ok: true }; } }, team: {} };
  const res = await routePanelEvent({ type: "fe-text", source: "pin", id: "p1", key: "pin:p1", text: "нове" }, null, x);
  assert.deepEqual([got, res.ok, x.log], [[["p1", "нове"]], true, []]);
  const r2 = await routePanelEvent({ type: "fe-text", source: "team", id: "b", key: "team:b", text: "x" }, null, x);
  assert.equal(r2.ok, false);
});

test("fe-text: відмова (обидві гілки) — тост, поле й чернетка повертаються, перемальовка", async () => {
  const c = fakeCtl(); c.setText = async () => ({ ok: false, reason: "taken" });
  let x = fakeCtx();
  await routePanelEvent({ type: "fe-text", id: "e1", key: "flow:e1", text: "моя правка" }, c, x);
  assert.deepEqual(x.log, [["toast", "agErrTaken"], ["rerender"]]);
  assert.deepEqual([x.ui.editing, x.ui.editDraft], ["flow:e1", "моя правка"]);
  x = fakeCtx(); x.handlers = { pin: { edit: () => ({ ok: false, code: "taken" }) } };
  await routePanelEvent({ type: "fe-text", source: "pin", id: "p1", key: "pin:p1", text: "ще правка" }, null, x);
  assert.deepEqual(x.log, [["toast", "agErrTaken"], ["rerender"]]);
  assert.deepEqual([x.ui.editing, x.ui.editDraft], ["pin:p1", "ще правка"]);
  c.setText = async () => ({ ok: false, reason: "bad-text" }); x = fakeCtx();
  await routePanelEvent({ type: "fe-text", id: "e1", key: "flow:e1", text: "x" }, c, x);
  assert.deepEqual(x.log[0], ["toast", "agErrBadReply"]);
  assert.equal(toastKeyFor({ type: "fe-text" }, { ok: false, reason: "bad-text" }), "agErrBadReply");
});

/* bind: правка тексту — фальшивий DOM (живий рендер, фокус і гарячі клавіші — у tests/live/agent-task-edit.test.mjs) */
function editRig(items) {
  const on = {};
  const ed = { querySelector: () => ta };
  const el = { addEventListener: (type, f) => { (on[type] ??= []).push(f); }, removeEventListener() {}, contains: () => true, querySelector: () => ta };
  const ui = newUiState();
  ui.model = MP(items);
  const events = [];
  let renders = 0;
  bindAgentPanel(el, { ui, onEvent: (ev) => events.push(ev), rerender: () => { renders += 1; } });
  const ta = { value: "", style: {}, scrollHeight: 20, focus() { this.focused = true; }, matches: (s) => s === ".ag-edit", closest: (s) => (s === ".ag-it" ? card(ui.editing) : null), dataset: {} };
  const card = (key) => ({ dataset: { key } });
  const fire = (type, ev) => { for (const f of on[type] ?? []) f(ev); };
  /** Ціль кліку: карта селектор → вузол; `closest` шукає за точним селектором. */
  const tgt = (map) => ({ closest: (s) => map[s] ?? null });
  const click = (map, timeStamp) => fire("click", { target: tgt(map), timeStamp });
  return { ui, events, fire, click, ta, card, renders: () => renders, tgt };
}
const KEYEV = (target, key, extra = {}) => { const k = { key, target, stopped: false, prevented: false, stopPropagation() { k.stopped = true; }, preventDefault() { k.prevented = true; }, ...extra }; return k; };

test("bind: ✎ відкриває поле (чернетка = текст, картка відкрита, фокус у поле); неправлена картка не відкривається", () => {
  const r = editRig([PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", canEdit: false })]);
  r.click({ "[data-edit]": { dataset: { edit: "pin:p1" } } });
  assert.deepEqual([r.ui.editing, r.ui.editDraft, r.ui.open, r.ui.wantFocus, r.renders()], ["pin:p1", "Кнопка мала", "pin:p1", "edit:pin:p1", 1]);
  const r2 = editRig([PIN({ key: "pin:p2", id: "p2", canEdit: false })]);
  r2.click({ "[data-edit]": { dataset: { edit: "pin:p2" } } });
  assert.deepEqual([r2.ui.editing, r2.renders()], [null, 0]);
});

test("bind: подвійний клік — два кліки по тексту тієї самої картки за 400 мс; повільний, чужа картка чи неправлена — звичайний клік", () => {
  const r = editRig([PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", canEdit: true }), PIN({ key: "pin:p3", id: "p3", canEdit: false })]);
  const title = (key) => ({ ".ag-t": {}, ".ag-it[data-key]": { dataset: { key } } });
  r.click(title("pin:p1"), 1000);
  assert.equal(r.ui.editing, null);
  assert.deepEqual(r.events.map((e) => e.type), ["fe-show"], "перший клік відкриває картку");
  r.click(title("pin:p1"), 1500);                                   // повільно
  assert.equal(r.ui.editing, null);
  r.click(title("pin:p2"), 1600);                                   // інша картка
  assert.equal(r.ui.editing, null);
  r.click(title("pin:p2"), 1900);
  assert.deepEqual([r.ui.editing, r.ui.editDraft], ["pin:p2", "Кнопка мала"]);
  const n = r.events.length;
  r.click(title("pin:p3"), 3000); r.click(title("pin:p3"), 3100);
  assert.equal(r.ui.editing, "pin:p2", "неправлена картка подвійним кліком не відкривається");
  assert.equal(r.events.length, n + 1, "перший клік відкриває, другий по відкритій картці нічого не робить");
});

test("bind: F2 на картці з canEdit відкриває поле й не доходить до оболонки; без canEdit — нічого", () => {
  const r = editRig([PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", canEdit: false })]);
  const card = (key) => ({ dataset: { key }, matches: (s) => s === ".ag-it[data-key]" });
  const e1 = KEYEV(card("pin:p2"), "F2"); r.fire("keydown", e1);
  assert.deepEqual([r.ui.editing, e1.stopped, e1.prevented], [null, false, false]);
  const e2 = KEYEV(card("pin:p1"), "F2"); r.fire("keydown", e2);
  assert.deepEqual([r.ui.editing, e2.stopped, e2.prevented], ["pin:p1", true, true]);
});

test("bind: у полі — набір веде чернетку й росте; усі клавіші не виходять; ⌘/Ctrl+Enter зберігає, Esc скасовує, IME-Enter ні", () => {
  const r = editRig([PIN({ canEdit: true })]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "Кнопка мала";
  r.ta.value = "  Кнопка велика  ";
  r.fire("input", { target: r.ta });
  assert.equal(r.ui.editDraft, "  Кнопка велика  ");
  assert.equal(r.ta.style.height, "64px", "росте від 64");
  const plain = KEYEV(r.ta, "c"); r.fire("keydown", plain);
  assert.deepEqual([plain.stopped, plain.prevented], [true, false], "літера не доходить до гарячих клавіш");
  const bare = KEYEV(r.ta, "Enter"); r.fire("keydown", bare);
  const ime = KEYEV(r.ta, "Enter", { metaKey: true, isComposing: true }); r.fire("keydown", ime);
  assert.deepEqual([bare.stopped, ime.stopped, r.events.length, r.ui.editing], [true, true, 0, "pin:p1"]);
  const save = KEYEV(r.ta, "Enter", { ctrlKey: true }); r.fire("keydown", save);
  assert.deepEqual(r.events, [{ type: "fe-text", id: "p1", key: "pin:p1", text: "Кнопка велика", source: "pin" }]);
  assert.deepEqual([r.ui.editing, r.ui.editDraft, r.ui.wantFocus, save.prevented], [null, "", "card:pin:p1", true]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "щось";
  const esc = KEYEV(r.ta, "Escape"); r.fire("keydown", esc);
  assert.deepEqual([esc.stopped, esc.prevented, r.ui.editing, r.events.length, r.ui.wantFocus], [true, true, null, 1, "card:pin:p1"]);
});

test("bind: ✎ / F2 на іншій картці не губить ЗМІНЕНУ чернетку відкритого поля (фокус лишається в ньому); незмінену — перемикає", () => {
  const r = editRig([PIN({ canEdit: true }), PIN({ key: "pin:p2", id: "p2", canEdit: true, title: "Друга" })]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "Кнопка мала, але ширша";
  r.click({ "[data-edit]": { dataset: { edit: "pin:p2" } } });
  assert.deepEqual([r.ui.editing, r.ui.editDraft, r.ta.focused, r.renders()], ["pin:p1", "Кнопка мала, але ширша", true, 0]);
  const f2 = KEYEV({ dataset: { key: "pin:p2" }, matches: (s) => s === ".ag-it[data-key]" }, "F2"); r.fire("keydown", f2);
  assert.deepEqual([r.ui.editing, r.ui.editDraft], ["pin:p1", "Кнопка мала, але ширша"], "F2 теж не перебиває");
  r.ui.editDraft = " Кнопка мала ";                                   // без змін (з точністю до пробілів)
  r.click({ "[data-edit]": { dataset: { edit: "pin:p2" } } });
  assert.deepEqual([r.ui.editing, r.ui.editDraft], ["pin:p2", "Друга"]);
});

test("bind: Esc під час IME-композиції не скасовує правку (скасовує композицію), але й не виходить з поля", () => {
  const r = editRig([PIN({ canEdit: true })]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "щось";
  const ime = KEYEV(r.ta, "Escape", { isComposing: true }); r.fire("keydown", ime);
  assert.deepEqual([ime.stopped, ime.prevented, r.ui.editing, r.ui.editDraft], [true, false, "pin:p1", "щось"]);
});

test("bind: Зберегти — порожнє лишає поле; без змін лише закриває; зміна шле fe-text (flow — без source); Скасувати закриває; клік у полі не згортає й не відкриває", () => {
  const r = editRig([PIN({ canEdit: true }), PIN({ key: "flow:e1", source: "flow", id: "e1", type: "edit", canEdit: true, title: "Нотатка" })]);
  const ed = { dataset: { key: "pin:p1" } };
  r.ui.editing = "pin:p1"; r.ui.editDraft = "   ";
  r.click({ "[data-edit-save]": {}, ".ag-editing": ed });
  assert.deepEqual([r.ui.editing, r.events.length, r.ta.focused], ["pin:p1", 0, true]);
  r.ui.editDraft = " Кнопка мала ";
  r.click({ "[data-edit-save]": {}, ".ag-editing": ed });
  assert.deepEqual([r.ui.editing, r.events.length], [null, 0]);
  r.ui.editing = "flow:e1"; r.ui.editDraft = "Нотатка 2";
  r.click({ "[data-edit-save]": {}, ".ag-editing": { dataset: { key: "flow:e1" } } });
  assert.deepEqual(r.events, [{ type: "fe-text", id: "e1", key: "flow:e1", text: "Нотатка 2" }]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "відкинути";
  r.click({ "[data-edit-cancel]": {}, ".ag-editing": ed });
  assert.deepEqual([r.ui.editing, r.events.length], [null, 1]);
  r.ui.editing = "pin:p1"; r.ui.editDraft = "x";
  const n = r.renders();
  r.click({ ".ag-editing": ed, ".ag-hd": {}, ".ag-it[data-key]": { dataset: { key: "pin:p1" } } });
  assert.deepEqual([r.ui.editing, r.ui.open, r.renders(), r.events.length], ["pin:p1", null, n, 1]);
});

/* ═══ Режим «Тут»: слоти шапки, смуга статусів і фільтр секцій (панель без слотів — як була) ═══ */
const ALL = () => M([E("e1", { status: "new" }), E("e2", { status: "done" }), E("e3", { status: "done" }), E("e4", { status: "new", replies: [AGENT()] }), E("e5", { status: "working" })]);

test("слоти «Тут»: без lead, statusHTML і tab розмітка не змінюється", () => {
  const m = ALL();
  const base = HT(m);
  assert.doesNotMatch(base, /agc-statusbar|data-agm=/);
  assert.equal(HT(m, Object.assign(newUiState(), { lead: "", statusHTML: "", tab: undefined })), base);
  assert.equal(HT(m, Object.assign(newUiState(), { tab: "chat" })), base, "вкладка «Чат» секцій не фільтрує (їх ховає стиль)");
});

test("слоти «Тут»: lead стоїть у шапці перед пошуком і закриттям, смуга — під шапкою й перед тілом", () => {
  const ui = Object.assign(newUiState(), { lead: '<i id="LEAD"></i>', statusHTML: '<i id="STAT"></i>' });
  const html = HT(ALL(), ui);
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('id="LEAD"') > at('class="ag-title"'));
  assert.ok(at('id="LEAD"') < at('data-ag="search"'));
  assert.ok(at('data-ag="search"') < at('data-ag="close"'));
  assert.ok(at('class="agc-statusbar"') > at('data-ag="close"') && at('id="STAT"') < at('class="ag-body"'));
  assert.doesNotMatch(HT(ALL(), Object.assign(newUiState(), { lead: 5, statusHTML: null })), /LEAD|agc-statusbar/, "не рядок — слот ігнорується");
});

/* ── Режим агента: перелік карток (`ui.cards`) ── */
const pinItem = (id, state = "new", extra = {}) => ({ key: "pin:" + id, source: "pin", id, n: 3, at: 1, type: "pin", state, title: id, where: "#3", flow: "", nodes: [], edge: null, diff: null,
  thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canEdit: state !== "done", canClose: state !== "done", canReopen: state === "done", canTakeBack: false, canReset: false,
  overridden: false, edit: null, page: "", haystack: id, ...extra });
const cardsOf = (items, { cards = [], pending = [], recent = null } = {}, ui = {}) => {
  const model = panelModel({ sources: [{ source: "pin", items }], checks: [], lookup: L, me: "Я" });
  const state = Object.assign(newUiState(), { cardsWay: "inside", tab: "cards" }, ui);
  state.cards = cardsModel({ sections: model.sections, cards, pending, recent });
  return HT(model, state);
};
const rowOfHtml = (html, id) => html.slice(html.indexOf(`data-it="${id}"`)).split(/<div class="(?:ag-it|ag-sec|ag-all)|<button class="ag-fold/)[0];

test("картки: групи з заголовками, «↑» лише у відкритих, «Віддати всі · N» — рівно вони", () => {
  const h = cardsOf([pinItem("a"), pinItem("b"), pinItem("w", "awaiting"), pinItem("d", "done")]);
  const at = (x) => h.indexOf(x);
  assert.ok(at('data-key="sec:waiting"') < at('data-it="w"') && at('data-it="w"') < at('data-key="sec:open"') && at('data-key="sec:open"') < at('data-it="a"'));
  assert.match(rowOfHtml(h, "a"), /data-card-send="local:a"[^>]*aria-label="Віддати агенту: коментар 3"/);
  assert.doesNotMatch(rowOfHtml(h, "w"), /data-card-send/);
  assert.match(h, /data-card-all>[\s\S]*Віддати всі · 2</);
  assert.doesNotMatch(h, /data-it="d"/, "«Готові» згорнуті");
  assert.doesNotMatch(cardsOf([pinItem("a")], {}, { tab: "chat" }), /data-card-all/);
  assert.doesNotMatch(cardsOf([pinItem("w", "awaiting")]), /data-card-all/, "віддавати нічого");
});

test("картки: хід картки — × і «зупинити», чатовий — без кнопки; запит — у самій картці; «Додати в чат» лише в «Тут»", () => {
  const card = (id, state, extra = {}) => ({ card: `local:${id}`, state, ...extra });
  const h = cardsOf([pinItem("q"), pinItem("r"), pinItem("c"), pinItem("k")], { cards: [card("q", "queued"), card("r", "working"), card("c", "working", { via: "chat" }), card("k", "waiting", { on: "permission", request: { request: "r1", type: "permission", chat: "c7" } })] }, { askHTML: (q) => `<i data-asked="${q.chat}"></i>` });
  assert.match(rowOfHtml(h, "q"), /data-card-cancel="local:q"[^>]*aria-label="Прибрати з черги: коментар 3"/);
  assert.match(rowOfHtml(h, "q"), /#3 · у черзі/);
  assert.match(rowOfHtml(h, "r"), /aria-label="Зупинити: коментар 3"/);
  assert.doesNotMatch(rowOfHtml(h, "c"), /data-card-cancel|data-card-send/);
  assert.match(rowOfHtml(h, "k"), /<i data-asked="c7">/);
  assert.match(cardsOf([pinItem("a")]), /data-card-tochat="a"(?![^>]*disabled)/);
  assert.match(cardsOf([pinItem("a")], { pending: ["a"] }), /data-card-tochat="a" disabled title="Уже в чаті"/);
  assert.doesNotMatch(cardsOf([pinItem("a")], {}, { cardsWay: "outside" }), /data-card-tochat/);
});

test("картки: щойно закрита видна при згорнутій складці; набрана відповідь не зникає разом із карткою", () => {
  assert.match(cardsOf([pinItem("d", "done")], { recent: new Set(["pin:d"]) }), /data-it="d"/);
  const typed = cardsOf([pinItem("d", "done")], {}, { drafts: { "pin:d": "ще ось це" } });
  assert.match(rowOfHtml(typed, "d"), /ds-reply__ta[^>]*>ще ось це</);
  assert.doesNotMatch(cardsOf([pinItem("e", "done")]), /data-it="e"/);
});

test("картки: назви з диска екрануються в рядку, ключах і підписах", () => {
  const h = cardsOf([pinItem('x"><img>', "new", { title: "<b>t</b>", where: "<i>w</i>", n: 3 })]);
  assert.doesNotMatch(h, /<img>|<b>t<\/b>|<i>w<\/i>/);
});

test("пін у пачці «Тут» не рахується «очікує агента» (острівець), але лишається в списку й не дає «чисто»", () => {
  const item = (id, inBatch) => ({ key: "pin:" + id, source: "pin", id, n: 1, at: 1, type: "pin", state: "new", title: "T", where: "", flow: "", nodes: [], edge: null, diff: null,
    thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canEdit: true, canClose: true, canReopen: false, canTakeBack: false, canReset: false,
    overridden: false, edit: null, page: "", inBatch, haystack: "t" });
  const mk = (...items) => panelModel({ sources: [{ source: "pin", items }], checks: [], lookup: L, me: "Я" });
  const m = mk(item("a", true), item("b", false));
  assert.equal(m.counts.open, 1); assert.equal(m.counts.shown, 2);
  assert.equal(m.sections.queue.length, 2, "обидва видно в списку");
  const only = mk(item("a", true));
  assert.equal(only.counts.open, 0); assert.equal(only.empty, null, "є що показати — «чисто» не пишемо");
  assert.equal(summaryOfSources([{ source: "pin", items: [item("a", true)] }], [], null, L, t).open, 0);
});

test("картки: готовий рядок із картинкою несе мініатюру поруч зі словами агента; без неї чи не в «Готових» — нема", () => {
  const item = (state) => ({ key: "pin:p1", id: "p1", source: "pin", n: 1, state, title: "кнопка", where: "Головна", last: "зробив", thread: [], haystack: "" });
  const model = panelModel([], [], {}, t);
  const html = (state, picture) => panelHTML(model, t, { ...newUiState(), tab: "cards", doneOpen: true, thumbHTML: (r) => (r.picture ? `<b class="THUMB">${r.picture.turn}</b>` : ""),
    cards: { groups: state === "done" ? [] : [{ id: "open", rows: [{ item: item(state), key: "local:p1", state, picture }] }], done: state === "done" ? [{ item: item(state), key: "local:p1", state, picture }] : [], sendKeys: [] } });
  assert.match(html("done", { turn: "t-1" }), /<div class="ag-done"><div class="ag-say">зробив<\/div><b class="THUMB">t-1<\/b><\/div>/);
  assert.doesNotMatch(html("done", null), /ag-done|THUMB/);
  assert.doesNotMatch(html("open", { turn: "t-1" }), /THUMB/);
});

test("картки: щойно готовий рядок із ключем має поле відповіді під словами; давній, командний і правка — ні; із чернеткою — має", () => {
  const item = (key, source) => ({ key, id: key.slice(4), source, n: 1, state: "done", title: "кнопка", where: "Головна", last: "зробив", thread: [], haystack: "" });
  const model = panelModel([], [], {}, t);
  const html = (row, source = "pin", drafts = {}) => panelHTML(model, t, { ...newUiState(), tab: "cards", doneOpen: true, drafts,
    cards: { groups: [], done: [{ item: item("pin:p1", source), state: "done", ...row }], sendKeys: [], count: 0 } });
  assert.match(html({ key: "local:p1", recent: true }), /class="ag-say">зробив<\/div>[^]*ds-reply__ta/);
  assert.doesNotMatch(html({ key: "local:p1", recent: false }), /ds-reply__ta/);
  assert.doesNotMatch(html({ key: null, recent: true }, "team"), /ds-reply__ta/);
  assert.match(html({ key: "local:p1", recent: false }, "pin", { "pin:p1": "набране" }), /ds-reply__ta/);
});

test("рядок «… чекає на вашу відповідь» стоїть під переліком карток, над «Віддати всі»", () => {
  const model = { sections: { awaiting: [], queue: [], done: [], checks: [], orphans: 0 }, counts: {}, empty: "", scope: null, markState: "idle" };
  const html = panelHTML(model, t, { ...newUiState(), tab: "cards", cards: { groups: [], done: [], sendKeys: ["pin:p1"] }, elsewhereHTML: '<div class="agc-elsewhere">X</div>' });
  assert.match(html, /<\/div><div class="agc-elsewhere">X<\/div><div class="ag-all">/);
});
