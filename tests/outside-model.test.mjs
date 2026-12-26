/* «Зовні»: число нейтрального торця пігулки (B3a, Task 2; O1–O3, O6, C9): чиста модель `outsideModel`, ім'я пігулки з лічбою (uk/en, множина), зведення `summaryOfSources`
   з `fresh` і `working`, і що проводка в `app.js` віддає число моделі. Картку «агент у вашому вікні» перевіряє `own-card.test.mjs` (Task 3). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { outsideModel } from "../app/outside-model.js";
import { summaryOfSources } from "../app/flow-edits-view.js";
import { DICT, setLang } from "../app/i18n.js";
import { islandAgentModel } from "../app/island-agent.js";
import { islandHTML } from "../app/ds-island.js";

const PIN = (o = {}) => ({ key: `pin:${o.id ?? "p1"}`, source: "pin", id: "p1", n: 1, at: 1, type: "pin", state: "new", title: "x", where: "", flow: "", nodes: [], edge: null, diff: null, thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canEdit: true, canClose: true, canReopen: false, canTakeBack: false, canReset: false, overridden: false, edit: null, page: "", haystack: "x", inBatch: false, ...o });
const sum = (items) => summaryOfSources([{ source: "pin", items }], [], null);

test("«Зовні» лічить лише коментарі, що чекають: у роботі, з відповіддю агента й у пачці не рахуються; нуль — торця нема", () => {
  const s = sum([PIN({ id: "a" }), PIN({ id: "b" }), PIN({ id: "c", state: "working" }), PIN({ id: "d", state: "awaiting" }), PIN({ id: "e", inBatch: true }), PIN({ id: "f", state: "done" })]);
  assert.equal(s.fresh, 2);
  assert.equal(s.working, 1);
  assert.deepEqual(outsideModel({ sum: s, outside: true }), { count: 2, key: "islCountOutside" });
  assert.deepEqual(outsideModel({ sum: sum([PIN({ state: "working" })]), outside: true }), { count: 0, key: "islCountOutside" }, "лише в роботі — торця нема");
  assert.deepEqual(outsideModel({ sum: sum([]), outside: true }), { count: 0, key: "islCountOutside" });
  assert.deepEqual(outsideModel({}), { count: 0, key: "islCountWaiting" });
});

test("поки картка чи панель відкриті, торця нема (O6): число видно в чипах чи рядках", () => {
  const s = sum([PIN({ id: "a" }), PIN({ id: "b" })]);
  assert.equal(outsideModel({ sum: s, open: false }).count, 2);
  assert.equal(outsideModel({ sum: s, open: true }).count, 0);
  assert.equal(outsideModel({ sum: s, open: true, outside: true }).count, 0, "те саме в «Зовні» на сторінці задачі");
});

test("«Тут» — число як було до B3a (`awaiting`, інакше `open`), хоч би що казав `fresh`: «Тут» для дизайнера, що «Зовні» не відкриває, не міняється", () => {
  assert.equal(outsideModel({ inside: true, sum: { awaiting: 3, open: 5, fresh: 1 } }).count, 3);
  assert.equal(outsideModel({ inside: true, sum: { awaiting: 0, open: 5, fresh: 1 } }).count, 5);
  assert.equal(outsideModel({ inside: true, sum: { awaiting: 0, open: 5, fresh: 1 }, open: true }).count, 5, "«Тут» відкритий агент числа не ховає: так було в B2a");
});

test("сміття на вході не ламає: від'ємні, дробові, рядкові, NaN — нуль чи ціле", () => {
  for (const bad of [-3, NaN, "x", null, undefined, {}, [], Infinity]) assert.equal(outsideModel({ sum: { fresh: bad } }).count, 0, String(bad));
  assert.equal(outsideModel({ sum: { fresh: "3.9" } }).count, 3);
});

test("«Флоу», «Огляд» і «Дім» беруть те саме правило (C9): панель правок лишається, число — те саме, що в «Зовні»", () => {
  const s = summaryOfSources([{ source: "flow", edits: [], raw: null }, { source: "pin", items: [PIN({ id: "a" })] }], [], null);
  assert.equal(s.fresh, 1);
  assert.equal(outsideModel({ sum: s, inside: false }).count, 1);
});

test("ім'я пігулки несе стан і число з множиною (uk: 1 коментар чекає, 2 коментарі чекають, 5 коментарів чекають, 11, 21; en: 1 comment waiting, 2 comments waiting)", () => {
  const want = { uk: [[1, "1 коментар чекає"], [2, "2 коментарі чекають"], [5, "5 коментарів чекають"], [11, "11 коментарів чекають"], [21, "21 коментар чекає"], [22, "22 коментарі чекають"]],
    en: [[1, "1 comment waiting"], [2, "2 comments waiting"], [5, "5 comments waiting"]] };
  for (const lang of ["uk", "en"]) for (const [n, text] of want[lang]) assert.equal(DICT[lang].islCountOutside(n), text, `${lang} ${n}`);
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const t = (k, ...a) => (typeof DICT[lang][k] === "function" ? DICT[lang][k](...a) : DICT[lang][k]);
    const m = islandAgentModel({ state: "working", t, count: 2, countKey: "islCountOutside" });
    const html = islandHTML({ agent: { ...m, words: m.words, name: m.name, live: m.live } });
    const label = /class="ds-island__pill"[^>]*aria-label="([^"]*)"/.exec(html)[1];
    assert.equal(label, `${m.name}: ${m.words.working}, ${DICT[lang].islCountOutside(2)}`, lang);
    assert.match(html, /<span class="ds-island__tally">2<\/span>/, "на екрані — лише число, без підпису");
  }
  setLang("uk");
});

test("проводка: пігулка бере число з `outsideModel`, а «Тут» визначає контролер — `agm.way() === 'inside'` на сторінці задачі, не лише наявність контролера", () => {
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /import \{ outsideModel, ownCardModel \} from '\.\/outside-model\.js';/);
  assert.match(src, /const out = outsideModel\(\{ sum, inside: agmAllowed\(\) && \(!agm \|\| !agm\.state\.loaded \|\| agm\.way\(\) === 'inside'\), outside: agmAllowed\(\) && !!agm && agm\.state\.loaded && agm\.way\(\) === 'outside', open: agentOpen \|\| islandCmpOpen \}\);/, "поки чати не прочитані, «Тут»-простір не показує число «Зовні» (старе правило)");
  assert.match(src, /send: cap, count: out\.count, countKey: out\.key, alert: sum\.redDot, wait: waits \|\| owed, chips, finished \}\);/);
});

test("модуль чистий: ні DOM, ні мережі, ні кириличних літералів, ні `t`", () => {
  const f = readFileSync(new URL("../app/outside-model.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(f, /document|window|fetch\(|\bt\(|[А-Яа-яІіЇїЄє]/);
});

test("«Тут» лишає старий текст пігулки байт у байт; «Зовні» і решта беруть новий ключ", () => {
  assert.equal(DICT.uk.islCountWaiting(2), "чекають: 2");
  assert.equal(DICT.en.islCountWaiting(2), "2 waiting");
  assert.deepEqual(outsideModel({ sum: { awaiting: 0, open: 4, fresh: 1 }, inside: true }), { count: 4, key: "islCountWaiting" });
  assert.deepEqual(outsideModel({ sum: { awaiting: 3, open: 4, fresh: 1 }, inside: true }), { count: 3, key: "islCountWaiting" });
  assert.deepEqual(outsideModel({ sum: { open: 4, fresh: 1 }, inside: false, outside: true }), { count: 1, key: "islCountOutside" });
  const t = (k, ...a) => (typeof DICT.uk[k] === "function" ? DICT.uk[k](...a) : DICT.uk[k]);
  assert.equal(islandAgentModel({ state: "idle", t, count: 2 }).count.label, "чекають: 2", "без ключа — як було");
  assert.equal(islandAgentModel({ state: "idle", t, count: 2, countKey: "islCountOutside" }).count.label, "2 коментарі чекають");
  assert.equal(islandAgentModel({ state: "idle", t, count: 2, countKey: "nope" }).count.label, "чекають: 2", "невідомий ключ не доходить до t()");
});

test("R2-7: Флоу, Огляд і Дім (там не коментарі, а правки флоу) лишають нейтральне `islCountWaiting`; `islCountOutside` — лише сторінка задачі зі способом «Зовні»", () => {
  const sum = { open: 4, fresh: 2 };
  assert.deepEqual(outsideModel({ sum }), { count: 2, key: "islCountWaiting" }, "без `outside` — нейтральний ключ");
  assert.deepEqual(outsideModel({ sum, outside: false }), { count: 2, key: "islCountWaiting" });
  assert.deepEqual(outsideModel({ sum, outside: true }), { count: 2, key: "islCountOutside" });
  assert.equal(outsideModel({ sum, inside: true, outside: true }).key, "islCountWaiting", "«Тут» першить: ключ старий");
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  assert.match(src, /outside: agmAllowed\(\) && !!agm && agm\.state\.loaded && agm\.way\(\) === 'outside'/, "виклик передає `outside` лише для сторінки задачі зі способом «Зовні», коли чати прочитано");
});

test("M1: пакет тюнера не лічиться (агенту у вікні його не віддає жоден інструмент); з правкою флоу назва нейтральна, лише з коментарями — «коментарів»", () => {
  const tuner = { source: "tuner", items: [PIN({ key: "tuner:pkg", id: "pkg", source: "tuner", type: "tuner" })] };
  const only = summaryOfSources([tuner], [], null);
  assert.equal(outsideModel({ sum: only, outside: true }).count, 0);
  assert.deepEqual(outsideModel({ sum: only }), { count: 1, key: "islCountWaiting" }, "«Флоу», «Огляд», «Дім»: пігулка = рядки панелі");
  const withPin = summaryOfSources([{ source: "pin", items: [PIN({ id: "a" })] }, tuner], [], null);
  assert.deepEqual(outsideModel({ sum: withPin, outside: true }), { count: 1, key: "islCountOutside" });
  assert.equal(outsideModel({ sum: withPin }).count, 2);
  const flow = { source: "flow", items: [PIN({ key: "flow:fe1", id: "fe1", source: "flow", type: "flow" })] };
  const mixed = summaryOfSources([{ source: "pin", items: [PIN({ id: "a" })] }, flow, tuner], [], null);
  assert.deepEqual(outsideModel({ sum: mixed, outside: true }), { count: 2, key: "islCountWaiting" });
  const team = summaryOfSources([{ source: "pin", items: [PIN({ id: "a" })] }, { source: "team", items: [PIN({ key: "team:b", id: "b", source: "team" })] }], [], null);
  assert.deepEqual(outsideModel({ sum: team, outside: true }), { count: 2, key: "islCountOutside" });
});
