/* Острівець (спека компонентів, 3.2): стан агента — лише в капсулі «Агент» (марка + слово), слова в одній клітинці
   грида (М7), прихована жива область поза кнопками, чипи змінених сторінок — лише в `done`, з видимим підписом. */
import assert from "node:assert/strict";
import test from "node:test";
import { islandHTML, ISLAND_STATES, ISLAND_MARK } from "../app/ds-island.js";
import { textOf } from "./_ds-html.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });

test("стани острівця й пози марки — таблиця спеки 3.2 (марка v4, без hammer)", () => {
  assert.deepEqual({ ...ISLAND_STATES }, { idle: "idle", reading: "scan", thinking: "think", working: "work", checking: "search",
    finishing: "write", editing: "fix", waiting: "ask", done: "done", stopped: "error", off: "off" });
  assert.ok(Object.isFrozen(ISLAND_STATES));
  assert.equal(ISLAND_MARK, 22);
});

test("острівець без агента: лише інструменти, без капсули й живої області", () => {
  assert.equal(islandHTML({ toolsHTML: "<b>T</b>", attrs: 'id="hud"' }),
    '<div class="ds-island" id="hud"><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
});

test("капсула: група з назвою, пігулка з маркою (слот із ключем), словом і назвою «назва: слово»; жива область поза кнопками", () => {
  const html = islandHTML({ agent: agent("working", { key: "k1" }), toolsHTML: "<b>T</b>" });
  assert.match(html, /^<div class="ds-island" data-state="working"><div class="ds-island__row"><div class="ds-island__agent" role="group" aria-label="Agent">/);
  assert.match(html, /<button type="button" class="ds-island__pill" data-island="agent" aria-pressed="false" aria-label="Agent: Working" data-tip="Agent">/);
  assert.match(html, /<span class="ds-island__mark" aria-hidden="true"><span class="am-slot" data-am-slot data-am-state="work" data-am-size="22" data-am-key="k1"><\/span><\/span>/);
  assert.match(html, /<\/div><div class="ds-island__tools"><b>T<\/b><\/div><\/div><div class="ds-island__live" role="status">Agent: working<\/div><\/div>$/);
  const live = html.match(/<div class="ds-island__live"[\s\S]*?<\/div>/)[0];
  assert.doesNotMatch(live, /<button/, "жива область не містить кнопок");
  assert.match(islandHTML({ agent: agent("idle") }), /aria-label="Agent" data-tip="Agent">.*data-am-key="island"/, "у спокої — лише назва; ключ за замовчуванням");
});

test("кожен стан передає марці свою позу; intro — appear, крім off", () => {
  for (const [state, mark] of Object.entries(ISLAND_STATES)) {
    assert.match(islandHTML({ agent: agent(state) }), new RegExp(`data-am-state="${mark}"`), state);
  }
  assert.match(islandHTML({ agent: agent("working", { intro: true }) }), /data-am-state="appear"/);
  assert.match(islandHTML({ agent: agent("off", { intro: true }) }), /data-am-state="off"/);
});

test("слово: усі слова мови в резерві (і поточне), видиме — одне; ширина не залежить від стану (М7)", () => {
  const word = (state) => islandHTML({ agent: agent(state) }).match(/<span class="ds-island__word" aria-hidden="true">([\s\S]*?)<\/span><span class="ds-island__count">/)[1];
  const reserve = Object.values(WORDS).map((w) => `<span class="ds-island__w" data-reserve>${w}</span>`).join("");
  assert.equal(word("idle"), `${reserve}<span class="ds-island__w">Agent</span>`);
  assert.equal(word("finishing"), `${reserve}<span class="ds-island__w">Finishing</span>`);
  const uk = { ...WORDS, working: "Працює", waiting: "Працює" };
  assert.equal((islandHTML({ agent: agent("working", { words: uk }) }).match(/data-reserve>Працює</g) ?? []).length, 1, "повтори слова — один резерв");
});

test("бейдж, червона крапка (текст — у назві пігулки), «+» з клавішею й натиснутістю; пігулка натиснута, коли панель відкрита", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, alert: "2 checks pending", pressed: true,
    add: { label: "Ask the agent", kbd: "G", pressed: true } }) });
  assert.match(html, /aria-pressed="true" aria-label="Agent: Waiting, 2 checks pending"/);
  assert.match(html, /<span class="ds-island__count"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/span><span class="ds-island__alert" aria-hidden="true"><\/span><\/button>/);
  assert.match(html, /<\/button><button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" aria-label="Ask the agent" data-tip="Ask the agent" data-tip-kbd="G" aria-pressed="true" data-island="add">/);
  assert.doesNotMatch(islandHTML({ agent: agent("idle") }), /ds-island__alert|data-island="add"|ds-badge/);
});

test("чипи змінених сторінок — лише в done, окремим рядком перед живою областю, з видимим підписом", () => {
  const html = islandHTML({ agent: agent("done"), chipsLabel: "Changed 2 pages",
    chips: [{ label: "Home" }, { label: "Budgets", icon: "folder", attrs: 'data-go="b"' }] });
  assert.match(html, /<\/div><\/div><div class="ds-island__chips"><span class="ds-island__chips-label">Changed 2 pages<\/span><button type="button" class="ds-chip">/);
  assert.match(html, /<button type="button" class="ds-chip" data-go="b"><svg[^>]*><use href="#i-folder"/);
  assert.match(html, /<\/div><div class="ds-island__live" role="status">Agent: done<\/div><\/div>$/);
  assert.throws(() => islandHTML({ agent: agent("working"), chips: [{ label: "A" }], chipsLabel: "C" }), /done/);
  assert.throws(() => islandHTML({ agent: agent("done"), chips: [{ label: "A" }] }), /chipsLabel/);
});

test("перевірки входу: невідомий стан (зокрема hammer), нема слова, назви чи живого тексту — помилка", () => {
  assert.throws(() => islandHTML({ agent: agent("hammer") }), /state/);
  assert.throws(() => islandHTML({ agent: agent("blocked") }), /state/);
  assert.throws(() => islandHTML({ agent: agent("working", { words: { idle: "Agent" } }) }), /word/);
  assert.throws(() => islandHTML({ agent: agent("working", { name: "" }) }), /name/);
  assert.throws(() => islandHTML({ agent: agent("working", { live: "" }) }), /live/);
});

test("острівець не має власного тексту: усе від викликача, екрановане", () => {
  const words = Object.fromEntries(Object.keys(WORDS).map((k) => [k, k === "done" ? "<b>" : "<i>"]));
  const html = islandHTML({ agent: { state: "done", words, name: "<n>", live: "<l>" }, chips: [{ label: "<u>" }], chipsLabel: "<s>" });
  assert.doesNotMatch(html, /<(b|i|n|l|u|s)>/);
  assert.equal(textOf(html), "&lt;i&gt;&lt;b&gt;&lt;b&gt;&lt;s&gt;&lt;u&gt;&lt;l&gt;");
});
