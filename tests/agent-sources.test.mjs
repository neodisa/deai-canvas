// Т-В17: чисті джерела панелі «Агент» — піни, командні (доручені агенту) й пакет тюнера.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { t, setLang } from "../app/i18n.js";
import { commentItems, teamItemOf, tunerItems, panelForPin, panelForPins, stampMs } from "../app/agent-sources.js";

setLang("uk");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOOK = { pageTitle: (p) => "Екран " + p, pinNodes: (c) => (c.meta?.version === "1/welcome" ? { flow: "f1", nodes: ["n1"] } : { flow: "", nodes: [] }) };
const C = (o) => ({ id: "c1", n: 3, text: "Кнопка мала", author: "Я", ts: "28.11.2026 10:00", status: "open", scope: "current", where: "here",
  meta: { version: "1/welcome", url: "http://x/commented?it=it1&page=welcome" }, replies: [], _aud: undefined, ...o });
const snap = (...comments) => ({ version: "1", iteration: "1", comments });
const run = (...cs) => commentItems(snap(...cs), { t, lookup: LOOK, me: "Я" });

test("розподіл: локальний — pin; командний доручений — team; командний недоручений, інша ітерація — ніде", () => {
  const r = run(C({ id: "a" }), C({ id: "b", _aud: "project", meta: { version: "1/welcome", assignee: "claude" } }),
    C({ id: "c", _aud: "project" }), C({ id: "d", scope: "earlier" }));
  assert.deepEqual([r.pin.map((x) => x.id), r.team.map((x) => x.id)], [["a"], ["b"]]);
  assert.deepEqual([r.pin[0].key, r.team[0].key, r.pin[0].source, r.team[0].type], ["pin:a", "team:b", "pin", "team"]);
});

test("стани: нова → new; остання відповідь агента → awaiting; закрита → done; відповідь людини після агента → new", () => {
  const A = { id: "r1", author: "Агент", text: "Питання?", ts: "28.11.2026 10:05", agent: true };
  const H = { id: "r2", author: "Я", text: "Так", ts: "28.11.2026 10:06" };
  const by = Object.fromEntries(run(C({ id: "n" }), C({ id: "q", replies: [A] }), C({ id: "d", status: "resolved" }), C({ id: "h", replies: [A, H] })).pin.map((x) => [x.id, x.state]));
  assert.deepEqual(by, { n: "new", q: "awaiting", d: "done", h: "new" });
});

test("відповіді в зворотному порядку зберігання: «остання» — за ts, не за позицією", () => {
  const A = { id: "r1", author: "Агент", text: "Питання?", ts: "28.11.2026 10:05", agent: true };
  const H = { id: "r2", author: "Я", text: "Так", ts: "28.11.2026 10:06" };
  const [p] = run(C({ replies: [H, A] })).pin; // у сховищі людина стоїть першою, але пізніша
  assert.equal(p.state, "new");
  const [q] = run(C({ replies: [A, { ...H, ts: "28.11.2026 10:04" }] })).pin; // агент пізніший за людину
  assert.equal(q.state, "awaiting");
  assert.deepEqual(q.thread.map((x) => x.who), ["me", "agent"]);
});

test("where, вузли, нитка, last, прапорці дій", () => {
  const A = { id: "r1", author: "Агент", text: "Питання?", ts: "28.11.2026 10:05", agent: true };
  const [p] = run(C({ replies: [A, { id: "r2", author: "Анна", text: "я теж", ts: "28.11.2026 10:06" }] })).pin;
  assert.equal(p.where, "#3 · Екран welcome");
  assert.deepEqual([p.flow, p.nodes], ["f1", ["n1"]]);
  assert.deepEqual(p.thread.map((x) => [x.who, x.name, x.text]), [["agent", t("agTitle"), "Питання?"], ["other", "Анна", "я теж"]]);
  assert.deepEqual(p.thread.map((x) => x.id), ["r1", "r2"], "за id картка не показує репліку двічі");
  assert.deepEqual([p.canClose, p.canReopen, p.canTakeBack, p.canUndo, p.canHistory, p.canReset], [true, false, false, false, false, false]);
  const [tm] = run(C({ id: "b", author: "Анна", _aud: "project", meta: { version: "1/welcome", assignee: "claude" } })).team;
  assert.equal(tm.where, "Анна · Екран welcome");
  assert.equal(tm.canTakeBack, true);
  /* Картка команди малюється тим самим елементом і для недорученого коментаря — «Забрати» там нема чого. */
  assert.equal(teamItemOf(C({ id: "c", author: "Анна", _aud: "project", meta: { version: "1/welcome" } }), { t }).canTakeBack, false);
  assert.match(p.haystack, /#3.*кнопка мала.*екран welcome/);
  assert.equal(p.page, "welcome");
  assert.equal(p.at, stampMs("28.11.2026 10:00"));
});

test("закритий: canReopen, не canClose; без lookup — порожні flow/nodes", () => {
  const [d] = run(C({ status: "resolved" })).pin;
  assert.deepEqual([d.canClose, d.canReopen], [false, true]);
  const [x] = commentItems(snap(C({})), { t, me: "" }).pin;
  assert.deepEqual([x.flow, x.nodes, x.where], ["", [], "#3 · welcome"]);
});

test("tunerItems: лише ready з правками; details, where, canReset; draft/порожній/null — нічого", () => {
  const pkg = (o) => ({ status: "ready", editCount: 2, note: "Дрібниці", elements: [
    { page: "home", selector: "h1", label: "Заголовок", edits: [{ prop: "font-size", from: "28px", to: "32px" }] },
    { page: "home", selector: ".add", label: "", edits: [{ prop: "padding", from: "8px", to: "12px" }] }], ...o });
  const [x] = tunerItems(pkg(), { t, lookup: LOOK });
  assert.deepEqual([x.key, x.source, x.type, x.state, x.where, x.canReset, x.at, x.page], ["tuner:pkg", "tuner", "tuner", "new", "Екран home", true, 0, "home"]);
  assert.equal(x.title, t("agxTunerTitle", 2));
  assert.deepEqual(x.details[0], { el: "Заголовок", prop: "font-size", from: "28px", to: "32px" });
  assert.deepEqual(x.details[1], { el: ".add", prop: "padding", from: "8px", to: "12px" });
  assert.equal(x.note, "Дрібниці");
  assert.deepEqual([tunerItems(pkg({ status: "draft" }), { t }), tunerItems(pkg({ editCount: 0 }), { t }), tunerItems(null, { t })], [[], [], []]);
});

test("tunerItems: сторінки унікальні й через « · »", () => {
  const els = [{ page: "a", selector: "x", edits: [{ prop: "p", from: "1", to: "2" }] }, { page: "b", selector: "y", edits: [{ prop: "p", from: "1", to: "2" }] }, { page: "a", selector: "z", edits: [{ prop: "p", from: "1", to: "2" }] }];
  const [x] = tunerItems({ status: "ready", editCount: 3, elements: els }, { t, lookup: LOOK });
  assert.equal(x.where, "Екран a · Екран b");
  assert.equal(x.page, "a");
});

test("panelForPin(s): командний → comments; локальний → agent; кластер із хоч одним командним → comments", () => {
  assert.equal(panelForPin(C({ _aud: "project" })), "comments");
  assert.equal(panelForPin(C()), "agent");
  assert.equal(panelForPins([C(), C({ _aud: "project" })]), "comments");
  assert.equal(panelForPins([C(), C()]), "agent");
  assert.equal(panelForPins([]), "agent");
});

test("stampMs: формат коментатора → мс; сміття → 0", () => {
  assert.equal(stampMs("28.11.2026 10:00"), new Date(2026, 10, 28, 10, 0).getTime());
  assert.equal(stampMs("вчора"), 0);
  assert.equal(stampMs(undefined), 0);
});

test("модуль без кириличних літералів і без DOM/мережі", () => {
  const src = readFileSync(path.join(ROOT, "app/agent-sources.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(?<!:)\/\/[^\n]*/g, "");
  assert.doesNotMatch(src, /["'`][^"'`\n]*[а-яіїєґА-ЯІЇЄҐ][^"'`\n]*["'`]/);
  assert.doesNotMatch(src, /\bfetch\s*\(|\bdocument\b|\bwindow\b/);
});

// ── ревʼю доріжки Д: виживші мутанти ──
test("командний закритий елемент не має «забрати назад»; відкритий — має", () => {
  const T = (o) => C({ _aud: "project", meta: { version: "1/welcome", assignee: "claude" }, ...o });
  const r = run(T({ id: "o" }), T({ id: "c", status: "resolved" })).team;
  assert.deepEqual(r.map((x) => [x.id, x.canTakeBack, x.canClose, x.canReopen]), [["o", true, true, false], ["c", false, false, true]]);
});

test("commentItems: сміття замість коментаря ігнорується без винятку", () => {
  const r = run(null, undefined, 5, "text", [], C({ id: "ok" }));
  assert.deepEqual(r.pin.map((x) => x.id), ["ok"]);
});

test("where коментаря без n не друкує #undefined (ні в where, ні в haystack)", () => {
  const [p] = run(C({ n: undefined })).pin;
  assert.ok(!/undefined/.test(p.where + p.haystack));
  assert.ok(p.where.includes("Екран welcome"));
});

test("canEdit: пін агента new/awaiting — так; закритий — ні; командний і тюнер — ні", () => {
  const A = { id: "r1", author: "Агент", text: "Питання?", ts: "28.11.2026 10:05", agent: true };
  const r = run(C({ id: "n" }), C({ id: "q", replies: [A] }), C({ id: "d", status: "resolved" }), C({ id: "b", _aud: "project", meta: { version: "1/welcome", assignee: "claude" } }));
  assert.deepEqual(Object.fromEntries(r.pin.map((x) => [x.id, x.canEdit])), { n: true, q: true, d: false });
  assert.deepEqual(r.team.map((x) => x.canEdit), [false]);
  const [tn] = tunerItems({ status: "ready", editCount: 1, elements: [{ selector: "a", edits: [{ prop: "p", from: 1, to: 2 }] }] }, { t, lookup: LOOK });
  assert.equal(tn.canEdit, false);
});

test("inBatch: лише піни агента, яких назвала пачка «Тут»; без довідника — завжди false", () => {
  const cs = [C({ id: "a" }), C({ id: "b" }), C({ id: "t", _aud: "project", meta: { version: "1/welcome", assignee: "claude" } })];
  const r = commentItems(snap(...cs), { t, lookup: LOOK, me: "Я", inBatch: (id) => id === "a" || id === "t" });
  assert.deepEqual(r.pin.map((x) => [x.id, x.inBatch]), [["a", true], ["b", false]]);
  assert.equal(r.team[0].inBatch, false, "командні в пачку не потрапляють");
  assert.equal(run(C({ id: "a" })).pin[0].inBatch, false);
});
