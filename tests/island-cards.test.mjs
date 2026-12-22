/**
 * Картки запитів агента над острівцем (B2b, Task 3): чиста модель `app/island-cards.js`. Головне — картка НІКОЛИ не відповідає на запит іншої задачі, чату чи ходу
 * і не приймає другого кліку; одне місце за раз (панель відкрита — карток над острівцем нема). Проводку в `app.js` стережуть `island-cards-wiring.test.mjs` і `tests/live/island-cards.test.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { GUARD_MS, MAX_CARDS, answerGate, cardFocusKey, cardRefocus, cardsHTML, changedIds, clickGuard, holdAfter, idOf, islandCards, pickedStillValid, printOf, printsOf, scopeOf, shownIds, stampShown } from "../app/island-cards.js";

setLang("uk");
const PERM = (n, over = {}) => ({ kind: "permission", request: `p${n}`, answered: null, tool: "Bash", what: "run", target: "npm test", options: [{ kind: "allow_once" }, { kind: "reject_once" }], ...over });
const ASK = (n, over = {}) => ({ kind: "ask", request: `q${n}`, answered: null, message: "Яку тему?", questions: [{ key: "k", label: "Тема", multi: false, options: [{ value: "a", label: "A" }] }], ...over });
const SCOPE = scopeOf({ task: "t1", chat: "c1" });

test("область картки — задача|чат; без будь-якого з них порожня (картки не показуються)", () => {
  assert.equal(SCOPE, "t1|c1");
  assert.equal(scopeOf({ task: "t1" }), "");
  assert.equal(scopeOf({ chat: "c1" }), "");
  assert.equal(scopeOf(), "");
});

test("показуються лише відкриті запити, коли панель закрита: «одне місце за раз»", () => {
  const rows = [PERM(1), ASK(1)];
  assert.equal(islandCards({ rows, scope: SCOPE }).show, true);
  assert.equal(islandCards({ rows, scope: SCOPE, chatVisible: true }).show, false, "чат на екрані — картки в чаті");
  assert.equal(islandCards({ rows, scope: SCOPE, allowed: false }).show, false, "не «Тут» цієї задачі");
  assert.equal(islandCards({ rows, scope: "" }).show, false, "без області картки нічого не знають про свій чат");
  assert.equal(islandCards({ rows: [], scope: SCOPE }).show, false);
  assert.equal(islandCards({ rows: [PERM(1, { answered: "pending" }), PERM(2, { answered: "allow_once" })], scope: SCOPE }).show, false, "закриті й ті, що відповідають, не показуються");
  assert.equal(islandCards().show, false);
});

test("сміття в рядках ігнорується; рядок без `request` картки не дає (його не було б чим закрити)", () => {
  const m = islandCards({ rows: [null, 3, { kind: "text" }, PERM(1, { request: undefined }), PERM(2)], scope: SCOPE });
  assert.deepEqual(m.rows.map((r) => r.request), ["p2"]);
});

test(`не більше ${MAX_CARDS} карток разом; решта чекає й займає місце, коли воно звільниться; дошка карток «ще N» не малює`, () => {
  const open = [PERM(1), ASK(1), PERM(2), PERM(3), ASK(2)];
  const m = islandCards({ rows: open, scope: SCOPE });
  assert.equal(m.rows.length, MAX_CARDS);
  assert.equal("more" in m, false, "кількість очікуваних не малюється й не віддається");
  const next = islandCards({ rows: open.filter((r) => r.request !== "q1"), scope: SCOPE, prev: m.ids });
  assert.deepEqual(next.rows.map((r) => r.request).sort(), ["p1", "p2", "p3"].sort(), "місце, що звільнилось, взяв наступний очікуваний");
});

test("порядок стосу: новачок ЗВЕРХУ, ті, що вже на екрані, лишаються на своїх місцях (картка, що з'явилась, нічого не зсуває)", () => {
  const a = islandCards({ rows: [PERM(1), ASK(1)], scope: SCOPE });
  assert.deepEqual(a.rows.map(idOf), ["ask:q1", "permission:p1"], "перший запит — найближчий до острівця (знизу), новіший — вище");
  const b = islandCards({ rows: [PERM(1), ASK(1), PERM(2)], scope: SCOPE, prev: a.ids });
  assert.deepEqual(b.ids, ["permission:p2", ...a.ids], "новачок зверху, старі в тому ж порядку");
  const c = islandCards({ rows: [PERM(2), PERM(1), ASK(1)], scope: SCOPE, prev: a.ids });
  assert.deepEqual(c.ids.slice(1), a.ids, "навіть коли чат поставив новий запит ПЕРЕД старими, старі лишаються на місцях");
});

test("shownIds: не більше max; ті, що вже були й ще відкриті, мають перевагу над новими; дублікати й закриті в `prev` відкидаються", () => {
  const open = [PERM(1), PERM(2), PERM(3), PERM(4)];
  assert.deepEqual(shownIds({ prev: ["permission:p3", "permission:p3", "permission:gone"], open }), ["permission:p2", "permission:p1", "permission:p3"]);
  assert.deepEqual(shownIds({ prev: ["permission:p3"], open, max: 2 }), ["permission:p1", "permission:p3"]);
  assert.deepEqual(shownIds({ prev: undefined, open: [], max: 2 }), []);
});

test("утримання: будь-яка зміна впорядкованого набору (поява, зникнення однієї, зсув) продовжує його на GUARD_MS; той самий набір — ні; порожній набір — ні", () => {
  assert.equal(holdAfter({ prev: [], ids: ["a"], at: 1000, until: 0 }), 1000 + GUARD_MS, "перша поява");
  assert.equal(holdAfter({ prev: ["a", "b"], ids: ["b"], at: 2000, until: 0 }), 2000 + GUARD_MS, "картка відповіла в іншій вкладці: та, що з'їхала, утримана");
  assert.equal(holdAfter({ prev: ["a", "b"], ids: ["b", "a"], at: 2000, until: 0 }), 2000 + GUARD_MS, "зсув теж зміна");
  assert.equal(holdAfter({ prev: ["a"], ids: ["a"], at: 3000, until: 2600 }), 2600, "набір той самий — утримання не чіпаємо");
  assert.equal(holdAfter({ prev: ["a"], ids: [], at: 3000, until: 0 }), 0, "клікати нема по чому");
  assert.equal(holdAfter({ prev: [], ids: ["a"], at: 1000, until: 5000 }), 5000, "довше існуюче утримання не скорочується");
});

test("вік картки: нова картка кліку не приймає, поки не мине GUARD_MS; вік рахується від першої появи, а не від перемальовки", () => {
  const t0 = stampShown(new Map(), ["a", "b"], 1000);
  const t1 = stampShown(t0, ["a", "b", "c"], 1400);
  assert.deepEqual([...t1], [["a", 1000], ["b", 1000], ["c", 1400]], "відомі зберігають свій час, новий — поточний");
  assert.equal(stampShown(t1, ["c"], 2000).has("a"), false, "зниклі забуваються");
  assert.equal(clickGuard(OK({ at: 1400 + GUARD_MS - 1, shownAt: 1400 })).why, "young");
  assert.equal(clickGuard(OK({ at: 1400 + GUARD_MS, shownAt: 1400 })).ok, true, "рівно через GUARD_MS картка вже приймає клік");
  assert.equal(clickGuard(OK({ shownAt: undefined })).why, "young", "невідомий вік — відмова (відмовляємо, коли не певні)");
  assert.equal(clickGuard(OK({ shownAt: NaN })).why, "young");
});

test("«Відповісти» без відповіді не проходить воротар: нічого не йде, утримання не починається; перелічені відповіді проходять; решта дій — завжди", () => {
  const q = { questions: [{ key: "q0" }, { key: "q1" }] };
  assert.deepEqual(answerGate({ act: "ask-accept", row: q, answers: {} }), { ok: false, why: "incomplete" });
  assert.equal(answerGate({ act: "ask-accept", row: q, answers: { q0: "a" } }).ok, false, "одне з двох питань — мало");
  assert.equal(answerGate({ act: "ask-accept", row: q, answers: { q0: "a", q1_custom: "x" } }).ok, true);
  assert.equal(answerGate({ act: "ask-decline", row: q, answers: {} }).ok, true, "«Пропустити» відповіді не вимагає");
  assert.equal(answerGate({ act: "perm", row: PERM(1), answers: {} }).ok, true);
  assert.equal(answerGate({ act: "ask-accept", row: undefined, answers: { q0: "a" } }).ok, false, "рядка нема — нічого слати");
});

test("розмітка: ті самі картки й дії, що в чаті; область — у `data-scope`; назва групи — зі словника; порожня модель — порожній рядок", () => {
  const h = cardsHTML(islandCards({ rows: [PERM(1), ASK(1)], scope: SCOPE }), "Запити агента");
  assert.match(h, /^<div class="isl-cards__list" role="group" aria-label="Запити агента" data-scope="t1\|c1">/);
  assert.match(h, /data-agm-act="perm" data-request="p1" data-option="allow_once"/);
  assert.match(h, /data-agm-act="ask-accept" data-request="q1"/);
  assert.match(h, /data-agm-act="ask-decline" data-request="q1"/);
  assert.equal(cardsHTML(islandCards({ rows: [], scope: SCOPE }), "x"), "");
  assert.doesNotMatch(cardsHTML(islandCards({ rows: [PERM(1)], scope: 't"><b>' }), "x"), /<b>/, "область екранується");
});

const OK = (over = {}) => ({ act: "perm", request: "p1", onCard: SCOPE, now: SCOPE, row: PERM(1), at: 1000, shownAt: 0, until: 0, ...over });

test("охоронець: звичайний клік по відкритій картці своєї задачі й чату проходить", () => {
  assert.deepEqual(clickGuard(OK()), { ok: true, why: "" });
  assert.equal(clickGuard(OK({ act: "ask-accept", request: "q1", row: ASK(1) })).ok, true);
  assert.equal(clickGuard(OK({ act: "ask-decline", request: "q1", row: ASK(1) })).ok, true);
});

test("охоронець: інша задача чи інший чат — відмова (картка лишилась у DOM, а під нею вже інше)", () => {
  assert.equal(clickGuard(OK({ now: scopeOf({ task: "t2", chat: "c1" }) })).why, "scope");
  assert.equal(clickGuard(OK({ now: scopeOf({ task: "t1", chat: "c2" }) })).why, "scope");
  assert.equal(clickGuard(OK({ now: "" })).why, "scope");
  assert.equal(clickGuard(OK({ onCard: "" })).why, "scope");
  assert.equal(clickGuard(OK({ onCard: undefined })).why, "scope");
});

test("охоронець: запиту вже нема, він відповідає або закритий — відмова (пізня відповідь, подвійний клік, друга вкладка)", () => {
  assert.equal(clickGuard(OK({ row: undefined })).why, "row");
  assert.equal(clickGuard(OK({ row: PERM(1, { answered: "pending" }) })).why, "answered", "відповідь уже в дорозі — друга не йде");
  assert.equal(clickGuard(OK({ row: PERM(1, { answered: "allow_once" }) })).why, "answered");
  assert.equal(clickGuard(OK({ row: PERM(2) })).why, "row", "у чаті інший запит під тим самим місцем");
});

test("охоронець: дія не відповідає виду запиту — відмова (кнопка питання не закриє дозвіл і навпаки); чужі дії з острівця не діють узагалі", () => {
  assert.equal(clickGuard(OK({ act: "ask-accept", request: "p1", row: PERM(1) })).why, "row");
  assert.equal(clickGuard(OK({ act: "perm", request: "q1", row: ASK(1) })).why, "row");
  for (const act of ["send", "retry", "way", "chat-delete", "queue-cancel", "constructor", "__proto__", "toString", undefined]) assert.equal(clickGuard(OK({ act })).why, "act", String(act));
});

test(`охоронець: ${GUARD_MS} мс після попередньої відповіді нові картки кліків не приймають (курсор ще там, де була закрита картка)`, () => {
  assert.equal(clickGuard(OK({ at: 1000, until: 1000 + GUARD_MS })).why, "held");
  assert.equal(clickGuard(OK({ at: 1000 + GUARD_MS, until: 1000 + GUARD_MS })).ok, true, "рівно в кінці утримання клік уже проходить");
  assert.equal(clickGuard(OK({ at: GUARD_MS, until: 0 })).ok, true);
});

test("англійська: назва групи — зі словника, не прошита", () => {
  setLang("en");
  try { assert.match(cardsHTML(islandCards({ rows: [PERM(1)], scope: SCOPE }), "Agent requests"), /aria-label="Agent requests"/); } finally { setLang("uk"); }
});

test("порожня область картки й порожня область зараз — не «однакові»: охоронець відмовляє", () => {
  const row = PERM(1);
  assert.equal(clickGuard({ act: "perm", request: "p1", onCard: "", now: "", row }).why, "scope");
  assert.equal(clickGuard({ act: "perm", request: "p1", onCard: undefined, now: undefined, row }).why, "scope");
});

/* Фокус у картці: підробне дерево з тими властивостями, які читає `cardFocusKey` / `cardRefocus` (`dataset`, `closest`, `type`, `name`, `value`, `classList`). */
function fakeCards(spec) {
  const root = { cards: [], contains(el) { return this.all.includes(el); }, all: [], querySelectorAll(sel) { return sel === ".agc-card" ? this.cards : []; } };
  for (const c of spec) {
    const card = { dataset: { request: c.request }, els: [], querySelectorAll() { return this.els; } };
    for (const e of c.els) {
      const fs = e.key ? { dataset: { key: e.key } } : null;
      const el = { dataset: e.dataset ?? {}, type: e.type ?? "button", name: e.name, value: e.value, selectionStart: e.sel?.[0], selectionEnd: e.sel?.[1], classList: { contains: (x) => x === e.cls },
        closest(sel) { return sel === ".agc-card" ? card : sel === "fieldset" ? fs : null; } };
      card.els.push(el); root.all.push(el);
    }
    root.cards.push(card);
  }
  return root;
}

test("фокус на кнопці картки повертається на ту саму кнопку (дія + варіант + запит); на іншу картку тієї ж дії — ні", () => {
  const root = fakeCards([{ request: "p1", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }, { dataset: { agmAct: "perm", option: "reject_once" } }] }, { request: "p2", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }] }]);
  const k = cardFocusKey(root.all[1], root);
  assert.deepEqual(k, { request: "p1", act: "perm", option: "reject_once" });
  const fresh = fakeCards([{ request: "p1", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }, { dataset: { agmAct: "perm", option: "reject_once" } }] }]);
  assert.equal(cardRefocus(fresh, k), fresh.all[1]);
  assert.equal(cardRefocus(fakeCards([{ request: "p9", els: [{ dataset: { agmAct: "perm", option: "reject_once" } }] }]), k), null, "картки з тим запитом нема — null, і перемальовка кине фокус на першу кнопку чи пілюлю");
});

test("фокус на радіо, прапорці й полі «Інше» повертається за запитом, ключем питання, імʼям і значенням; виділення тексту запамʼятовується", () => {
  const spec = [{ request: "q1", els: [{ key: "q0", type: "radio", name: "q1_q0", value: "a" }, { key: "q0", type: "radio", name: "q1_q0", value: "b" }, { key: "q0", type: "text", cls: "agc-custom", sel: [2, 4] }, { key: "q1", type: "checkbox", name: "q1_q1", value: "x" }] }];
  const root = fakeCards(spec);
  assert.deepEqual(cardFocusKey(root.all[1], root), { request: "q1", key: "q0", name: "q1_q0", value: "b" });
  assert.deepEqual(cardFocusKey(root.all[2], root), { request: "q1", key: "q0", custom: true, start: 2, end: 4 });
  const fresh = fakeCards(spec);
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[1], root)), fresh.all[1], "радіо — за імʼям і значенням");
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[2], root)), fresh.all[2], "поле «Інше» — того ж питання");
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[3], root)), fresh.all[3], "прапорець");
  assert.equal(cardFocusKey({ dataset: {}, closest: () => null }, root), null, "фокус поза картками");
  assert.equal(cardFocusKey(root.all[0], { contains: () => false }), null);
});

/* F-4: id запиту після `reset` чату чи перезапуску мосту знову `r1`; якщо `reset` і новий `r1` лягли в один кадр, впорядковані ключі ті самі: без відбитка змісту утримання не було б. */
const OLD = PERM(1, { request: "r1", target: "npm test" });
const NEW = PERM(1, { request: "r1", target: "rm -rf build" });

test("F-4: відбиток змісту — не `answered` (відповідь у дорозі не робить запит іншим), але вид, id, ціль, питання й варіанти", () => {
  assert.equal(printOf(PERM(1, { answered: "pending" })), printOf(PERM(1)));
  assert.notEqual(printOf(OLD), printOf(NEW));
  assert.notEqual(printOf(ASK(1)), printOf(ASK(1, { message: "Інше питання?" })));
  assert.notEqual(printOf(ASK(1)), printOf({ ...ASK(1), questions: [] }));
  assert.equal(typeof printOf(undefined), "string", "сміття не кидає");
  assert.deepEqual([...printsOf([OLD, ASK(1)]).keys()], ["permission:r1", "ask:q1"]);
});

test("F-4: той самий id з НОВИМ змістом — змінений (змінений набір не потрібен); той самий зміст — ні; невідомий id — не «змінений», а новий", () => {
  const prints = printsOf([OLD]);
  assert.deepEqual(changedIds(prints, [NEW]), ["permission:r1"]);
  assert.deepEqual(changedIds(prints, [OLD]), []);
  assert.deepEqual(changedIds(prints, [PERM(2)]), [], "нового ключа в минулих відбитках нема: це не підміна");
  assert.deepEqual(changedIds(undefined, [NEW]), []);
  assert.deepEqual(changedIds(prints, [PERM(1, { request: "r1", answered: "pending" })]), [], "відповідь у дорозі — не підміна");
});

test("F-4: підміна під тим самим ключем — утримання для всіх, свіжий вік; без підміни нічого не змінюється", () => {
  const ids = ["permission:r1"];
  const chg = changedIds(printsOf([OLD]), [NEW]);
  assert.equal(holdAfter({ prev: ids, ids, at: 6000, until: 0, changed: chg }), 6000 + GUARD_MS, "той самий набір, але зміст інший: утримання");
  assert.equal(holdAfter({ prev: ids, ids, at: 6000, until: 0, changed: [] }), 0, "той самий набір і зміст: утримання нема");
  assert.equal(holdAfter({ prev: ids, ids, at: 6000, until: 0 }), 0, "без `changed` — як було");
  const at0 = stampShown(new Map(), ids, 1000);
  assert.equal(stampShown(at0, ids, 6000, chg).get("permission:r1"), 6000, "підмінена картка — нова: вік з початку");
  assert.equal(stampShown(at0, ids, 6000, []).get("permission:r1"), 1000, "та сама картка зберігає вік");
  assert.equal(stampShown(at0, ids, 6000).get("permission:r1"), 1000);
});

test("F-4: клік по підміненій картці: утримання й вік відмовляють (зонд ревʼюера), а рядок, що вже інший за намальований, — теж", () => {
  const ids = ["permission:r1"];
  const chg = changedIds(printsOf([OLD]), [NEW]);
  const until = holdAfter({ prev: ids, ids, at: 6000, until: 0, changed: chg });
  const shownAt = stampShown(stampShown(new Map(), ids, 1000), ids, 6000, chg).get(ids[0]);
  const g = (over) => clickGuard({ act: "perm", request: "r1", onCard: SCOPE, now: SCOPE, row: NEW, at: 6010, shownAt, until, shown: printOf(NEW), ...over });
  assert.equal(g({}).ok, false);
  assert.equal(g({}).why, "young");
  assert.equal(g({ shownAt: 1000 }).why, "held", "навіть зі старим віком утримання ловить клік");
  assert.equal(g({ shownAt: 1000, until: 0 }).ok, true, "без утримання й з давнім віком — звичайний клік (відбиток збігається)");
  assert.equal(g({ shownAt: 1000, until: 0, shown: printOf(OLD) }).why, "content", "намальовано одне, а під ним уже інше — відмова");
  assert.equal(g({ shownAt: 1000, until: 0, shown: "" }).why, "content", "відбитка нема — відмова");
});

test("F-7: збережену форму повертаємо лише для запитів, що лишились ТИМИ САМИМИ (відбиток), решту відкидаємо", () => {
  const was = printsOf([ASK(1), ASK(2)]);
  const picked = { "q1|k|v|a": true, "q2|k|c": "текст", "q9|k|v|a": true };
  assert.deepEqual(pickedStillValid({ picked, prints: was, now: printsOf([ASK(1), ASK(2)]) }), { "q1|k|v|a": true, "q2|k|c": "текст" }, "q9 не було серед відбитків");
  assert.deepEqual(pickedStillValid({ picked, prints: was, now: printsOf([ASK(1), ASK(2, { message: "Інше?" })]) }), { "q1|k|v|a": true }, "q2 став іншим запитом під тим самим id");
  assert.deepEqual(pickedStillValid({ picked, prints: was, now: printsOf([ASK(1)]) }), { "q1|k|v|a": true }, "q2 закрито");
  assert.deepEqual(pickedStillValid({ picked, prints: new Map(), now: was }), {});
  assert.deepEqual(pickedStillValid(), {});
});
