/* Острівець (спека компонентів, 3.2): стан агента — лише в капсулі «Агент» (марка + слово), слова в одній клітинці
   грида (М7), прихована жива область поза кнопками, чипи змінених сторінок — лише в `done`, з видимим підписом. */
import assert from "node:assert/strict";
import test from "node:test";
import { islandHTML, ISLAND_STATES, ISLAND_MARK, ISLAND_INTRO_MS, chipsEdges, attachIsland } from "../app/ds-island.js";
import { __tracks } from "../app/agent-mark.js";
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
    '<div class="ds-island" data-tip-side="above" id="hud"><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
});

test("капсула: група з назвою, пігулка з маркою (слот із ключем), словом і назвою «назва: слово»; жива область поза кнопками", () => {
  const html = islandHTML({ agent: agent("working", { key: "k1" }), toolsHTML: "<b>T</b>" });
  assert.match(html, /^<div class="ds-island" data-tip-side="above" data-state="working"><div class="ds-island__row"><div class="ds-island__agent" role="group" aria-label="Agent">/);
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

/* Острівець 2c: те, що застосунок досі домальовував сам (міст `island-host.js`, власна стала `INTRO_MS`). */
test("ISLAND_INTRO_MS — обчислений кінець треку appear марки (2440 мс): зміна марки червоніє тут, а не в застосунку", () => {
  assert.equal(ISLAND_INTRO_MS, 2440);
  assert.equal(ISLAND_INTRO_MS, __tracks().hybrid.appear.end);
});

test("атрибути викликача: agent.attrs — на пігулці, agent.add.attrs — на «+»; без них розмітка та сама", () => {
  const plain = islandHTML({ agent: agent("idle", { add: { label: "Ask the agent", kbd: "G" } }) });
  const html = islandHTML({ agent: agent("idle", { attrs: 'data-act="agent"', add: { label: "Ask the agent", kbd: "G", attrs: 'data-act="askagent"' } }) });
  assert.match(html, /<button type="button" class="ds-island__pill" data-island="agent" data-act="agent" aria-pressed="false"/);
  assert.match(html, / aria-pressed="false" data-island="add" data-act="askagent">/);
  assert.equal(html.replace(' data-act="agent"', "").replace(' data-act="askagent"', ""), plain);
  assert.equal((html.match(/data-act=/g) || []).length, 2, "кожен атрибут — рівно раз");
});

test("краї рядка чипів: гасне лише той, за яким сховано чип, а не саме поле рядка (inset)", () => {
  const at = (scrollLeft, over) => chipsEdges({ scrollLeft, scrollWidth: 300 + over, clientWidth: 300, start: 12, end: 12 });
  assert.equal(at(0, 0), "", "усе вміщається — без згасань");
  assert.equal(at(0, 5), "", "майже вміщається: сховано лише частину поля — згасання нема, рамка чипа ціла");
  assert.equal(at(0, 12), "", "сховано рівно поле — ще не чип");
  assert.equal(at(0, 40), "end", "у спокої — гасне кінець");
  assert.equal(at(20, 40), "start end", "посередині — обидва краї");
  assert.equal(at(40, 40), "start", "у кінці — гасне початок");
  assert.equal(at(5, 40), "end", "зсув у межах поля — початок не гасне");
  assert.equal(typeof attachIsland, "function");
  assert.doesNotThrow(() => attachIsland({ querySelector: () => null }), "без рядка чипів — нічого");
  assert.doesNotThrow(() => attachIsland(null), "без острівця — нічого");
  assert.doesNotThrow(() => attachIsland({ querySelector: () => ({ ownerDocument: { defaultView: null } }) }),
    "рядок в інертному документі (DOMParser, <template>) — нічого");
});

/* ---- Deai 0.42: лічильник окремою кнопкою (`agent.counter`) ---- */
test("0.42: `agent.counter` — бейдж у сусідній кнопці `.ds-island__counter[data-island=count]`, а не в пігулці; aria-pressed, aria-label, data-tip, attrs", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, pressed: true,
    attrs: 'data-act="askagent"', counter: { label: "Agent panel", pressed: true, attrs: 'data-act="agent"' } }) });
  const pill = html.slice(html.indexOf('<button type="button" class="ds-island__pill"'), html.indexOf("</button>") + 9);
  assert.doesNotMatch(pill, /ds-island__count|ds-badge/, "у пігулці бейджа нема");
  assert.match(pill, /data-act="askagent" aria-pressed="true"/, "пігулка натиснута за agent.pressed (приціл)");
  assert.match(html, /<\/button><button type="button" class="ds-island__counter" data-island="count" data-act="agent" aria-pressed="true" aria-label="Agent panel" data-tip="Agent panel"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/button>/,
    "лічильник — одразу за пігулкою, натиснутий за counter.pressed (панель)");
  assert.equal((html.match(/data-island="count"/g) || []).length, 1);
  const off = islandHTML({ agent: agent("idle", { count: { text: 0 }, counter: { label: "Agent panel" } }) });
  assert.match(off, /class="ds-island__counter" data-island="count" aria-pressed="false" aria-label="Agent panel"/, "без pressed — false, без attrs — нічого зайвого");
  assert.match(off, /ds-badge[^>]*>0<\/span><\/button>/, "нуль лишається видимим");
});

test("0.42: без `counter` розмітка байт у байт як було — бейдж лишається в пігулці (`.ds-island__count`)", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, alert: "2 checks pending", pressed: true }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/span><span class="ds-island__alert" aria-hidden="true"><\/span><\/button><\/div>/);
  assert.doesNotMatch(html, /ds-island__counter|data-island="count"/);
});

test("0.42: setIslandAgent — з лічильником оновлює його бейдж і aria-pressed, без нього — `.ds-island__count` у пігулці (як було)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const set = src.slice(src.indexOf("export function setIslandAgent("));
  assert.match(set, /const counter = island\.querySelector\('\[data-island="count"\]'\);/);
  assert.match(set, /if \(counter\) \{ counter\.innerHTML = countHTML\(agent\.count\); counter\.setAttribute\("aria-pressed", String\(!!agent\.counter\?\.pressed\)\); \}/);
  assert.match(set, /else pill\.querySelector\("\.ds-island__count"\)\.innerHTML = countHTML\(agent\.count\);/);
});
