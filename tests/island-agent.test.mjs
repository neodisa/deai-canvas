// tests/island-agent.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DICT } from "../app/i18n.js";
import { ISLAND_INTRO_MS, ISLAND_STATES, islandHTML } from "../app/ds-island.js";
import { __tracks } from "../app/agent-mark.js";
import { INTRO_MS, PHASE_STATE, RECENT_FRESH_MS, changedChips, doneSnapshot, freshRecent, islandAgentModel, islandStateOf, islandWords } from "../app/island-agent.js";
import { SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "./_island-words.mjs";

const tr = (lang) => (key, ...a) => { const v = DICT[lang][key]; if (v === undefined) throw new Error(key); return typeof v === "function" ? v(...a) : v; };
const W = (state, phase) => ({ state: "working", phase, note: "", age_s: 4 });

/* таблиця 8.1 спеки — рядок за рядком; перемагає перший, що збігся */
const TABLE = [
  ["хука нема, правок нема — звичайний спокій, не «Вимкнено»", { setupMissing: true }, "idle"],
  ["хука нема, правки чекають", { setupMissing: true, flowAwaiting: true }, "waiting"],
  ["хука нема, правки в роботі", { setupMissing: true, flowWorking: true }, "editing"],
  ["сесія blocked", { view: { state: "blocked" } }, "stopped"],
  ["сесія blocked сильніша за правки, що чекають", { view: { state: "blocked" }, flowAwaiting: true }, "stopped"],
  ["сесія waiting", { view: { state: "waiting" } }, "waiting"],
  ["правки Флоу чекають відповіді", { flowAwaiting: true }, "waiting"],
  ["правки, що чекають, сильніші за working", { flowAwaiting: true, view: W("working", "design") }, "waiting"],
  ["working / understanding", { view: W("working", "understanding") }, "reading"],
  ["working / design", { view: W("working", "design") }, "thinking"],
  ["working / dev", { view: W("working", "dev") }, "working"],
  ["working / checks", { view: W("working", "checks") }, "checking"],
  ["working / fixation", { view: W("working", "fixation") }, "finishing"],
  ["working без фази", { view: { state: "working" } }, "working"],
  ["working з невідомою фазою", { view: W("working", "zzz") }, "working"],
  ["невідомий стан сервера — як «працює»", { view: { state: "щось-нове" } }, "working"],
  ["сесія working сильніша за правки в роботі", { view: W("working", "checks"), flowWorking: true }, "checking"],
  ["правки Флоу в роботі", { flowWorking: true }, "editing"],
  ["правки в роботі сильніші за done", { flowWorking: true, view: { state: "done" } }, "editing"],
  ["done", { view: { state: "done" } }, "done"],
  ["інакше", {}, "idle"],
  ["порожній вид", { view: { state: null } }, "idle"],
];
test("острівець ніколи не каже «off»: хук без сесії на стан не впливає", () => {
  for (const [, input] of TABLE) {
    assert.notEqual(islandStateOf(input), "off");
    assert.equal(islandStateOf({ ...input, setupMissing: true }), islandStateOf({ ...input, setupMissing: false }), "setupMissing не міняє стан");
  }
});
for (const [name, input, want] of TABLE) test(`стан острівця: ${name} → ${want}`, () => assert.equal(islandStateOf(input), want));

test("кожна фаза сервера має стан, і кожен стан — відомий острівцю DS", () => {
  assert.deepEqual({ ...PHASE_STATE }, { understanding: "reading", design: "thinking", dev: "working", checks: "checking", fixation: "finishing" });
  for (const [, input] of TABLE) assert.ok(Object.hasOwn(ISLAND_STATES, islandStateOf(input)));
});

for (const lang of ["uk", "en"]) {
  test(`слова (${lang}): усі 11 станів, рівно за таблицею 3.2`, () => assert.deepEqual(islandWords(tr(lang)), SPEC_WORDS[lang]));

  test(`модель (${lang}): назва, слово, жива область, число, крапка; пігулка — act agent, лічильника й «+» нема`, () => {
    const m = islandAgentModel({ state: "waiting", t: tr(lang), count: 2, alert: true, open: true, place: "island" });
    assert.equal(m.name, SPEC_NAME[lang]);
    assert.equal(m.live, `${SPEC_NAME[lang]}: ${SPEC_WORDS[lang].waiting}`);
    assert.deepEqual(m.count, { text: 2, cap: true, label: DICT[lang].islCountWaiting(2) }, "число — нейтральний торець пігулки з назвою для читача");
    assert.equal(m.alert, DICT[lang].agNoticed);
    assert.ok(!("add" in m) && !("counter" in m), "«+» і лічильника в моделі нема");
    assert.equal(m.attrs, 'data-act="agent"', "B2a: пігулка відкриває й закриває агента (приціл — лише C, G, ⌘K)");
    assert.equal(m.pressed, true, "натиснута, поки агент відкритий");
    assert.equal(m.tip, DICT[lang].islAgentClose); assert.equal(m.description, m.tip, "довгий опис — той самий текст");
    assert.equal(m.key, "island");
    assert.equal(islandAgentModel({ state: "idle", t: tr(lang) }).live, SPEC_NAME[lang], "у спокої жива область — лише назва");
  });
}

test("пігулка: підказка за місцем і станом — «над острівцем», «в панелі», «Закрити»; натиснута лише поки відкрито", () => {
  const t = tr("uk");
  const m = (o) => islandAgentModel({ state: "idle", t, ...o });
  assert.equal(m({ place: "island" }).tip, t("islAgentOpenAbove"));
  assert.equal(m({ place: "panel" }).tip, t("islAgentOpenPanel"));
  assert.equal(m({}).tip, t("islAgentOpenPanel"), "місце не дали — панель (безпечне)");
  assert.equal(m({ open: true, place: "panel" }).tip, t("islAgentClose"));
  assert.equal(m({ open: true }).pressed, true);
  assert.equal(m({}).pressed, false);
  assert.equal(m({ place: "island" }).pressed, false, "місце саме по собі не натискає");
});

test("число: торець `send` має перевагу; без нього — нейтральне число в пігулці; нуль, нечисло й від'ємне — нічого", () => {
  const t = tr("uk"), SEND = { text: "3", kind: "primary", pressed: null, icon: "up", label: "Send: 3", tip: "x", attrs: 'data-act="agentcap"' };
  assert.deepEqual(islandAgentModel({ state: "idle", t, send: SEND, count: 5 }).send, SEND);
  assert.ok(!("count" in islandAgentModel({ state: "idle", t, send: SEND, count: 5 })), "торець несе число сам: `count` разом із `send` ДС відхилить");
  for (const c of [0, -2, "x", undefined, NaN, null]) assert.ok(!("count" in islandAgentModel({ state: "idle", t, count: c })), String(c));
  assert.deepEqual(islandAgentModel({ state: "idle", t, count: "3.9" }).count, { text: 3, cap: true, label: t("islCountWaiting", 3) });
  assert.equal(islandAgentModel({ state: "idle", t }).alert, null);
});

test("чипи — лише в done, з підписом; вік стану (`.claude-age`) у моделі нема", () => {
  const t = tr("en"), chips = [{ label: "Home", icon: "page", attrs: "" }];
  assert.deepEqual(islandAgentModel({ state: "working", t, chips }).chips, []);
  const done = islandAgentModel({ state: "done", t, chips });
  assert.deepEqual(done.chips, chips);
  assert.equal(done.chipsLabel, SPEC_CHANGED.en);
  assert.ok(!("age" in done));
});

test("intro: 2440 мс (спека 8.1); модель віддає прапор як є", () => {
  assert.equal(INTRO_MS, 2440);
  assert.equal(islandAgentModel({ state: "idle", t: tr("uk"), intro: true }).intro, true);
  assert.equal(islandAgentModel({ state: "idle", t: tr("uk") }).intro, false);
});

test("INTRO_MS дорівнює обчисленій довжині треку appear марки (зміна марки червоніє)", () => {
  assert.equal(INTRO_MS, __tracks().hybrid.appear.end);
});

test("INTRO_MS — стала острівця ДС (ISLAND_INTRO_MS), не своя копія", () => {
  assert.equal(INTRO_MS, ISLAND_INTRO_MS);
  assert.doesNotMatch(readFileSync(new URL("../app/island-agent.js", import.meta.url), "utf8"), /\b2440\b/);
});

test("знімок змінених сторінок: береться при вході в done, живе весь done, зникає при виході", () => {
  const recent = new Set(["a", "b"]);
  const snap = doneSnapshot("working", "done", recent);
  assert.deepEqual([...snap], ["a", "b"]);
  recent.clear(); // вікно «нещодавніх» спливло
  assert.equal(doneSnapshot("done", "done", recent, snap), snap, "у done знімок той самий");
  assert.deepEqual([...doneSnapshot("done", "done", recent, snap)], ["a", "b"]);
  assert.equal(doneSnapshot("done", "idle", recent, snap), null, "вихід зі done очищає");
  assert.equal(doneSnapshot("working", "working", new Set(["x"])), null, "поза done знімка нема");
  assert.deepEqual([...doneSnapshot("idle", "done", new Set(["z"]), snap)], ["z"], "новий done — новий знімок");
});

test("модель проходить islandHTML для кожного стану й обох мов (контракт з компонентом)", () => {
  for (const lang of ["uk", "en"]) for (const state of Object.keys(ISLAND_STATES)) {
    const m = islandAgentModel({ state, t: tr(lang), chips: state === "done" ? [{ label: "A", icon: "page", attrs: "" }] : [] });
    assert.match(islandHTML({ agent: m, toolsHTML: "", chips: m.chips, chipsLabel: m.chipsLabel }), new RegExp(`data-state="${state}"`));
  }
});

test("changedChips: порядок дерева, лише змінені, id екрановано, дія — відкрити сторінку", () => {
  const flat = [{ page: { id: "a", name: "A" } }, { page: { id: 'b"x', name: "B" } }, { page: { id: "c", name: "C" } }];
  assert.deepEqual(changedChips(new Set(['b"x', "a"]), flat), [
    { label: "A", icon: "page", attrs: 'data-act="page" data-val="a"' },
    { label: "B", icon: "page", attrs: 'data-act="page" data-val="b&quot;x"' }]);
  assert.deepEqual(changedChips(new Set(), flat), []);
});

test("freshRecent: набір сторінок із давнього опиту не потрапляє у знімок done; свіжий — потрапляє", () => {
  const set = new Set(["a", "b"]);
  assert.equal(RECENT_FRESH_MS, 120_000, "вікно = RECENT_PAGE_S сервера (120 с)");
  assert.equal(freshRecent(set, 1000, 1000 + 119_999), set, "свіжий — той самий набір");
  assert.deepEqual([...freshRecent(set, 1000, 1000 + 120_000)], [], "рівно на межі вікна — застарів");
  assert.deepEqual([...freshRecent(set, 1000, 1000 + 600_000)], [], "10 хв тому — порожній набір");
  assert.deepEqual([...freshRecent(set, 0, 5000)], [], "опиту ще не було (at=0) — порожній набір");
  const stale = doneSnapshot("working", "done", freshRecent(set, 0, 700_000));
  assert.equal(stale.size, 0);
  assert.equal(doneSnapshot("done", "done", freshRecent(set, 650_000, 700_000), null).size, 2, "порожній знімок добирає наступний свіжий опит");
});

test("`staticKey` острівця не читає `counter`: окремої кнопки-лічильника в моделі більше нема (B2a)", () => {
  assert.doesNotMatch(readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8"), /counter/);
});

test("«Чекає» лише через стару картку: чипи щойно скінченого ходу лишаються (`finished`), а без скінченого ходу їх нема", () => {
  const t = tr("uk"), chips = [{ label: "Головна", icon: "page", attrs: "" }];
  assert.deepEqual(islandAgentModel({ state: "waiting", t, chips }).chips, [], "чекає запит: хід не скінчено");
  const m = islandAgentModel({ state: "waiting", finished: true, t, chips });
  assert.deepEqual(m.chips, chips);
  assert.match(islandHTML({ agent: m, toolsHTML: "", chips: m.chips, chipsLabel: m.chipsLabel }), /ds-island__chips/);
});
