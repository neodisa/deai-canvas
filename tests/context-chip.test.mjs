import test from "node:test";
import assert from "node:assert/strict";
import { chipHTML, chipPopHTML, chipRows, chipScope, chipWarns, createChipView, createContextChip, CHIP_MIN_MS } from "../app/context-chip.js";
import { setLang } from "../app/i18n.js";

const DATA = {
  ok: true, has: true, way: "inside", pending: false, instructions: true, tokens: 7800, cut: { folders: 0, skills: 0 }, sent: null,
  folders: [{ name: "united-web", state: "ok", claudeMd: true, skills: 4 }],
  skills: [{ name: "go", found: true }], pipeline: { name: "go", found: true },
};
const data = (over) => ({ ...DATA, ...over });
const names = (d) => chipRows(d).map((r) => [r.state, r.name, r.note]);

test("без контексту — ні чипа, ні поповера", () => {
  for (const d of [null, { ok: true, has: false }]) assert.equal(chipHTML(d, "p") + chipPopHTML(d), "");
});

test("усе на місці: чип ДС з назвою й зеленою крапкою, рядки називають, що є", () => {
  setLang("uk");
  assert.equal(chipWarns(DATA), false);
  const chip = chipHTML(DATA, "p");
  assert.match(chip, /^<button class="ds-chip ag-ctx" type="button" data-agm-act="context" popovertarget="p" aria-haspopup="dialog" aria-label="Контекст простору">/);
  assert.match(chip, /<span class="ds-chip__label">Контекст<\/span><span class="ag-ctx__dot" data-tone="ok" aria-hidden="true"><\/span><\/button>$/);
  assert.deepEqual(names(DATA), [["ok", "Інструкції", "AGENTS.md"], ["ok", "united-web", "CLAUDE.md · 4 скіли"], ["ok", "Пайплайн", "go"], ["ok", "Скіли", "1 з 1"]]);
  const pop = chipPopHTML(DATA);
  assert.match(pop, /≈ 7,8 тис\. токенів/);
  assert.match(pop, /<button type="button" class="ds-btn[^"]*"[^>]*data-ctx-set/);
  assert.doesNotMatch(pop, /ag-ctxpop__l--top/, "стану передачі нема — верхньої групи нема");
});

test("кожна причина жовтіти: тека, скіл, пайплайн, інструкції, обріз", () => {
  setLang("uk");
  for (const [over, name, note] of [
    [{ folders: [{ name: "old", state: "missing", claudeMd: false, skills: 0 }] }, "old", "теки нема"],
    [{ folders: [{ name: "slow", state: "timeout", claudeMd: true, skills: 1 }] }, "slow", "не відповідає"],
    [{ folders: [{ name: "lnk", state: "moved", claudeMd: false, skills: 0 }] }, "lnk", "веде в інше місце"],
    [{ folders: [{ name: "sys", state: "path-system", claudeMd: false, skills: 0 }] }, "sys", "не передається"],
    [{ skills: [{ name: "a", found: true }, { name: "b", found: false }] }, "Скіли", "1 з 2"],
    [{ pipeline: { name: "go", found: false } }, "Пайплайн", "не знайдено"],
    [{ cut: { folders: 2, skills: 1 } }, "Не вмістилось", "2 теки, 1 скіл"],
  ]) {
    const d = data(over);
    assert.equal(chipWarns(d), true, name);
    assert.deepEqual(chipRows(d).filter((r) => r.state === "warn").map((r) => [r.name, r.note]), [[name, note]]);
    assert.match(chipHTML(d, "p"), /data-tone="warn"/);
    assert.match(chipHTML(d, "p"), /aria-label="Контекст простору: потрібна увага"/);
    assert.match(chipPopHTML(d), /class="ag-ctxrow" data-state="warn"/);
  }
});

test("«Зміниться з наступного ходу» — нейтральне: годинник, не жовте, дизайнерові нема чого робити", () => {
  setLang("uk");
  const d = data({ pending: true });
  assert.deepEqual(chipRows(d)[0], { state: "idle", name: "Зміниться з наступного ходу", note: "", top: true });
  assert.equal(chipWarns(d), false);
  assert.match(chipHTML(d, "p"), /data-tone="ok"/);
});

test("крапка: жовта — є що лагодити; нейтральна — щось не перевірене; зелена — лише коли все відомо й на місці", () => {
  setLang("uk");
  const unknown = [{ instructions: "unknown" }, { skills: [{ name: "a", found: null }] }, { pipeline: { name: "go", found: null } }];
  for (const over of unknown) {
    assert.match(chipHTML(data(over), "p"), /aria-label="Контекст простору">.*data-tone="idle"/);
    assert.match(chipHTML(data({ ...over, cut: { folders: 1, skills: 0 } }), "p"), /data-tone="warn"/, "жовте сильніше");
  }
  assert.match(chipHTML(data({ way: "outside" }), "p"), /data-tone="ok"/, "«Не передано» — відомий стан, не «не перевірено»");
});

test("слово стану не ріжеться: стискається лише назва", () => {
  setLang("uk");
  const value = (over, note) => [...chipPopHTML(data(over)).matchAll(/<span class="ag-ctxrow__v">(.*?)<\/span><\/li>/g)].map((m) => m[1]).find((h) => h.replace(/<[^>]+>/g, "") === note);
  const cut = (x) => `<span class="ag-ctxrow__cut">${x}</span>`, keep = (x) => `<span class="ag-ctxrow__keep">${x}</span>`;
  assert.equal(value({ pipeline: { name: "dev-pipeline", found: null } }, "dev-pipeline · не перевірено"), cut("dev-pipeline") + keep(" · не перевірено"));
  assert.equal(value({ pipeline: { name: "go", found: false } }, "не знайдено"), keep("не знайдено"));
  assert.equal(value({ instructions: "unknown" }, "не перевірено"), keep("не перевірено"));
  assert.equal(value({ skills: [{ name: "a", found: null }] }, "не перевірено"), keep("не перевірено"));
  for (const [state, word] of [["missing", "теки нема"], ["timeout", "не відповідає"], ["moved", "веде в інше місце"], ["path-system", "не передається"]]) {
    assert.equal(value({ folders: [{ name: "f", state, claudeMd: false, skills: 0 }] }, word), keep(word));
  }
});

test("«невідомо зараз» — не «нема»: ні жовтого, ні числа знайдених", () => {
  setLang("uk");
  const d = data({ skills: [{ name: "a", found: true }, { name: "b", found: null }], pipeline: { name: "go", found: null } });
  assert.equal(chipWarns(d), false);
  assert.deepEqual(names(d).slice(2), [["unknown", "Пайплайн", "go · не перевірено"], ["unknown", "Скіли", "не перевірено"]]);
  assert.deepEqual(names(data({ instructions: "unknown" }))[0], ["unknown", "Інструкції", "не перевірено"]);
  assert.equal(chipWarns(data({ instructions: "unknown" })), false, "дизайнерові нема чого лагодити");
  const mixed = data({ skills: [{ name: "a", found: true }, { name: "b", found: null }, { name: "c", found: false }] });
  assert.deepEqual(names(mixed).at(-1), ["warn", "Скіли", "1 з 3"], "відсутній є — рядок жовтий, лічаться лише знайдені");
});

test("інструкцій нема — рядка нема; тека без CLAUDE.md і скілів — без нотатки; однакові назви тек — два рядки", () => {
  setLang("uk");
  const bare = { name: "web", state: "ok", claudeMd: false, skills: 0 };
  const d = data({ instructions: false, folders: [bare, bare], skills: [], pipeline: null });
  assert.deepEqual(names(d), [["ok", "web", ""], ["ok", "web", ""]]);
});

test("«не прочитався» — окремо від «нема»: чип жовтий, рядок один, токенів нема, вихід є", () => {
  setLang("uk");
  const d = { ok: true, has: true, unread: true, way: "outside", pending: false };
  assert.deepEqual(names(d), [["warn", "Контекст не прочитався", ""]]);
  assert.match(chipHTML(d, "p"), /data-tone="warn"/);
  assert.doesNotMatch(chipPopHTML(d), /токен/);
  assert.match(chipPopHTML(d), /data-ctx-set/);
});

const AT = new Date(2026, 11, 22, 14, 2).getTime() / 1000;

test("«Зовні»: передано, не передано, змінено після старту — окремою групою зверху; жовте лише те, де дизайнерові є що робити", () => {
  setLang("uk");
  const own = (sent) => data({ way: "outside", sent });
  assert.deepEqual(names(own(null))[0], ["idle", "Не передано", ""]);
  assert.equal(chipWarns(own(null)), false, "сесії від зміни контексту просто не було");
  assert.deepEqual(names(own({ at: 5, changed: true }))[0], ["warn", "Змінено після старту", ""]);
  assert.deepEqual(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 + 3600000 })[0], { state: "ok", name: "Передано", note: "сесії о 14:02", top: true });
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: new Date(2026, 11, 23, 9).getTime() })[0].note, "сесії 22.12", "не сьогодні — дата замість часу");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: new Date(2027, 11, 22, 14, 3).getTime() })[0].note, "сесії 22.12", "той самий день іншого року — не сьогодні");
  setLang("en");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 })[0].note, "to the session at 14:02");
  assert.equal(chipRows(own({ at: AT, changed: false }), { now: AT * 1000 + 90000000 })[0].note, "to the session on 22/12");
  setLang("uk");
  assert.match(chipPopHTML(own(null)), /<ul id="ag-ctxpop-top" class="ag-ctxpop__l ag-ctxpop__l--top"><li[^]*?Не передано[^]*?<\/ul><ul id="ag-ctxpop-list"/);
  assert.match(chipPopHTML(own(null)), /data-state="idle"><svg/);
  assert.equal(names(own(null)).at(-1)[2], "1 з 1");
});

test("прокручуються лише переліки: заголовок і «Налаштувати» лишаються на місці", () => {
  setLang("uk");
  assert.match(chipPopHTML(DATA), /^<div class="ag-ctxpop__h">.*?<\/div><div class="ag-ctxpop__b"><ul .*<\/ul><\/div><div class="ag-ctxpop__f">/);
});

test("розмітка без підказок", () => {
  setLang("uk");
  const h = chipPopHTML({ ...DATA, pipeline: { name: "very-long-pipeline-skill", found: true } });
  assert.match(h, /<span class="ag-ctxrow__v"><span class="ag-ctxrow__cut">very-long-pipeline-skill<\/span><\/span>/);
  assert.doesNotMatch(h, /title=/, "підказку ставить вигляд — лише обрізаному");
});

test("чужі назви лишаються текстом; обидві мови мають усі слова", () => {
  const evil = data({ folders: [{ name: '<img src=x>"', state: "ok", claudeMd: false, skills: 0 }], pipeline: { name: "<i>", found: true } });
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    const html = chipPopHTML(evil) + chipHTML(evil, '"><x');
    assert.doesNotMatch(html, /<img|<i>|"><x/);
    assert.match(html, /<span class="ag-ctxrow__n">&lt;img src=x&gt;&quot;<\/span>/);
    const every = data({ way: "outside", sent: { at: 1, changed: false }, instructions: "unknown", cut: { folders: 1, skills: 1 }, pipeline: { name: "go", found: null } });
    const words = chipPopHTML(every) + chipPopHTML(data({ pending: true })) + chipPopHTML(data({ way: "outside" }))
      + chipPopHTML(data({ way: "outside", sent: { at: 1, changed: true } })) + chipPopHTML({ has: true, unread: true }) + chipHTML(every, "p");
    assert.doesNotMatch(words, />(chip|ctx)[A-Z]\w*</);
  }
  setLang("uk");
});

const later = () => new Promise((r) => setImmediate(r));

test("дані читаються на зміну розмови, способу й ходу, інакше не частіше за раз на кілька секунд", async () => {
  let clock = 0, painted = 0;
  const asked = [];
  let answer = DATA;
  const chip = createContextChip({ get: async (task, path) => { asked.push([task, path]); return answer; }, onChange: () => painted++, now: () => clock });
  const scope = { key: "p|t", task: "t", chat: "c1", way: "inside", turn: "idle" };
  await chip.sync(scope);
  await chip.sync(scope);
  assert.deepEqual([asked.length, painted, chip.data.tokens, chip.key], [1, 1, 7800, "p|t"]);
  clock += CHIP_MIN_MS;
  await chip.sync(scope);
  assert.deepEqual([asked.length, painted], [2, 1], "та сама відповідь не перемальовує");
  answer = data({ pending: true });
  await chip.sync({ ...scope, turn: "running" });
  assert.deepEqual([asked.length, painted, chip.data.pending], [3, 2, true]);
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.deepEqual(asked.at(-1), ["t", "context?chat=c2"]);
  const before = asked.length;
  await chip.sync({ ...scope, chat: "c2", way: "outside", turn: "running" });
  assert.equal(asked.length, before + 1, "інший спосіб — читати заново");
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  await chip.sync(null);
  assert.equal(asked.length, 6);
  chip.stale();
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.equal(asked.length, 7, "відкритий поповер читає заново");
  answer = { ok: true, has: false };
  chip.stale();
  await chip.sync({ ...scope, chat: "c2", turn: "running" });
  assert.equal(chip.data, null, "контекст прибрали — чипа нема");
});

test("інша задача гасить показане одразу, а спізніла й невдала відповіді нічого не міняють", async () => {
  const waits = [];
  let painted = 0;
  const chip = createContextChip({ get: () => new Promise((ok, no) => waits.push({ ok, no })), onChange: () => painted++ });
  const a = { key: "p|a", task: "a", chat: "", way: "inside", turn: "" };
  chip.sync(a);
  waits[0].ok(DATA);
  await later();
  assert.equal(painted, 1);
  chip.sync({ ...a, key: "p|b", task: "b" });
  assert.deepEqual([chip.data, painted], [null, 2]);
  chip.sync({ ...a, key: "p|c", task: "c" });
  waits[1].ok(DATA);
  await later();
  assert.equal(chip.data, null, "відповідь задачі b прийшла, коли на екрані вже c");
  waits[2].ok(DATA);
  await later();
  chip.sync({ ...a, key: "p|c", task: "c", turn: "running" });
  waits[3].no(new Error("x"));
  await later();
  assert.equal(chip.data.tokens, 7800);
});

/** Керований запит: кожне читання чекає, поки тест його не розвʼяже. */
function wire() {
  const reads = [];
  const get = (task, path) => new Promise((ok, no) => reads.push({ task, path, ok, no }));
  return { reads, get };
}

test("інша розмова: «Зміниться з наступного ходу» зникає одразу, спізніле й невдале читання його не вертають", async () => {
  const { reads, get } = wire();
  let painted = 0;
  const chip = createContextChip({ get, onChange: () => painted++ });
  const c1 = { key: "p|t", task: "t", chat: "a b", way: "inside", turn: "" };
  chip.sync(c1);
  assert.equal(reads[0].path, "context?chat=a%20b");
  reads[0].ok(data({ pending: true }));
  await later();
  chip.sync({ ...c1, chat: "c2" });
  assert.deepEqual([chip.data.pending, chip.data.tokens, painted], [false, 7800, 2]);
  reads[1].no(new Error("x"));
  await later();
  chip.sync({ ...c1, chat: "c2" });
  assert.deepEqual([reads.length, chip.data.pending], [2, false]);
  chip.sync({ ...c1, chat: "c3" });
  reads[2].ok(data({ pending: true }));
  await later();
  assert.equal(chip.data.pending, true, "нова розмова каже своє");
});

test("нікому дивитись — не читається; коли знову видно, читає одразу; чужа задача даних не бачить", async () => {
  const { reads, get } = wire();
  let seen = true, clock = 0;
  const chip = createContextChip({ get, visible: () => seen, now: () => clock });
  const scope = { key: "p|t", task: "t", chat: "c1", way: "inside", turn: "" };
  chip.sync(scope);
  reads[0].ok(data({ pending: true }));
  await later();
  assert.equal(chip.dataFor("p|t").tokens, 7800);
  assert.deepEqual([chip.dataFor("p|other"), chip.dataFor(undefined)], [null, null]);
  seen = false;
  clock += CHIP_MIN_MS * 3;
  chip.sync(scope);
  chip.sync({ ...scope, chat: "c2" });
  assert.equal(reads.length, 1);
  assert.equal(chip.data.pending, false, "слова попередньої розмови гаснуть і наосліп");
  seen = true;
  chip.sync({ ...scope, chat: "c2" });
  assert.equal(reads.length, 2);
  seen = false;
  chip.sync({ ...scope, chat: "c2" });
  seen = true;
  chip.sync({ ...scope, chat: "c2" });
  assert.equal(reads.length, 3, "сховали й показали без змін — все одно читає заново");
  seen = false;
  chip.sync({ ...scope, chat: "c3" });
  reads[2].ok(data({ pending: true }));
  await later();
  assert.equal(chip.data.pending, false, "відповідь про покинуту розмову не приймається й наосліп");
});

test("межі читання: задача, розмова, спосіб і стан ходів — із контролера; без нього нема", () => {
  const agm = { key: "p|t", way: () => "outside", state: { chatId: "c1", chat: { turnOpen: false }, batch: { turns: [{ state: "queued" }] } } };
  const one = chipScope(agm, "t");
  assert.deepEqual([one.key, one.task, one.chat, one.way], ["p|t", "t", "c1", "outside"]);
  agm.state.chat.turnOpen = true;
  const two = chipScope(agm, "t");
  agm.state.batch.turns[0].state = "running";
  assert.equal(new Set([one.turn, two.turn, chipScope(agm, "t").turn]).size, 3, "хід почався й зрушив з черги — читати заново");
  agm.state.chatId = null;
  assert.equal(chipScope(agm, "t").chat, "");
  assert.equal(chipScope(null, "t"), null);
});

/** Оболонка з підставними вузлами: що саме робить вигляд чипа, видно без браузера. */
function shell({ loaded = true, history = false } = {}) {
  const st = { open: false, hidden: 0, repaints: 0, setups: 0, focused: [], placed: [], attrs: {}, history, loaded, panelOpen: true,
    way: "inside", listH: 100, listC: 100, names: [], values: [] };
  const handlers = {}, docHandlers = {};
  const body = {};
  const doc = { hidden: false, body, activeElement: body, addEventListener: (type, f) => { docHandlers[type] = f; } };
  const node = (name, extra = {}) => ({ ...extra, focus() { doc.activeElement = this; st.focused.push(name); } });
  const make = () => ({
    setup: node("setup"),
    list: node("list", { scrollTop: 0, scrollHeight: st.listH, clientHeight: st.listC, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    cells: { ".ag-ctxrow__n": st.names.map((c) => ({ ...c })), ".ag-ctxrow__v": st.values.map((c) => ({ ...c })) },
  });
  let inner = make(), markup = "";
  const head = node("head");
  const btn = { focus: () => { doc.activeElement = btn; st.focused.push("chip"); }, getBoundingClientRect: () => ({ x: 1133, left: 1133, bottom: 162 }) };
  const fire = (type, e) => handlers[type]?.(e);
  const hide = () => {
    if (!st.open) return;
    fire("beforetoggle", { newState: "closed" });
    st.open = false;
    st.hidden++;
    if (pop.contains(doc.activeElement)) doc.activeElement = body;
    fire("toggle", { newState: "closed" });
  };
  const pop = {
    id: "ag-ctxpop", style: {},
    get innerHTML() { return markup; },
    set innerHTML(v) { if (pop.contains(doc.activeElement)) doc.activeElement = body; markup = v; inner = make(); },
    matches: () => st.open, hidePopover: hide, contains: (x) => x === inner.setup || x === inner.list,
    querySelector: (sel) => (sel === ".ag-ctxpop__b" ? inner.list : inner.setup), querySelectorAll: (sel) => inner.cells[sel] || [],
    setAttribute: (k, v) => { st.attrs[k] = v; },
    addEventListener: (type, f) => { handlers[type] = f; },
  };
  const agm = { key: "p|t", way: () => st.way, loaded: () => st.loaded, historyOpen: () => st.history, state: { chatId: "c1", chat: { turnOpen: false }, batch: { turns: [] } } };
  const { reads, get } = wire();
  const cards = { button: btn, querySelector: () => cards.button };
  const view = createChipView({ get, agm: () => (st.gone ? null : agm), task: () => "t", open: () => st.panelOpen, doc, pop, cards,
    panel: { getBoundingClientRect: () => ({ left: 1120, right: 1440, bottom: 480 }), querySelector: (sel) => (sel === ".ag-top button" ? head : null) }, place: (el, anchor, o) => st.placed.push([anchor === btn, o.side]),
    repaint: () => st.repaints++, onSetup: () => st.setups++ });
  const openPop = () => { fire("beforetoggle", { newState: "open" }); st.open = true; fire("toggle", { newState: "open" }); };
  return { st, view, reads, pop, doc, btn, head, get setup() { return inner.setup; }, get list() { return inner.list; }, cards, body, fire, hide, openPop, docHandlers, agm };
}
const answer = async (s, d = DATA) => { s.reads.at(-1).ok(d); await later(); };

test("вигляд: дані перемальовують чип і відкритий поповер, той стоїть вниз від чипа шириною панелі, з описом своїми переліками", async () => {
  setLang("uk");
  const s = shell();
  assert.equal(s.view.html(), "");
  s.view.sync();
  await answer(s);
  assert.equal(s.st.repaints, 1);
  assert.match(s.view.html(), /data-agm-act="context" popovertarget="ag-ctxpop"/);
  assert.equal(s.pop.innerHTML, "", "закритий не малюють");
  s.openPop();
  assert.equal(s.reads.length, 2, "відкрили — читає заново");
  assert.match(s.pop.innerHTML, /united-web/);
  assert.deepEqual([s.pop.style.width, s.st.placed.at(-1)], ["294px", [true, "below"]]);
  assert.equal(s.pop.style.maxHeight, "304px", "від чипа до низу панелі: вгору на чип не лізе, прокручується перелік");
  assert.deepEqual([s.st.attrs["aria-label"], s.st.attrs["aria-describedby"]], ["Контекст простору", "ag-ctxpop-list"]);
  assert.match(s.pop.innerHTML, /<ul id="ag-ctxpop-list"/);
  assert.equal(s.doc.activeElement, s.setup);
  await answer(s, data({ way: "outside", tokens: 100 }));
  assert.match(s.pop.innerHTML, /Не передано/);
  assert.equal(s.st.attrs["aria-describedby"], "ag-ctxpop-top ag-ctxpop-list");
  assert.equal(s.doc.activeElement, s.setup, "перемальовка вмісту фокус не губить");
});

test("вигляд: фокус на «Налаштувати» переживає перемальовку вмісту", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  s.openPop();
  const old = s.setup;
  await answer(s, data({ tokens: 100 }));
  s.st.way = "outside";
  s.view.sync();
  await answer(s, data({ way: "outside" }));
  assert.notEqual(s.setup, old);
  assert.equal(s.doc.activeElement, s.setup);
  s.doc.activeElement = s.body;
  s.st.way = "inside";
  s.view.sync();
  assert.equal(s.doc.activeElement, s.body, "фокуса в поповері не було — перемальовка його не забирає");
});

test("вигляд: перелік, що прокручується, доступний з клавіатури й тримає прокрутку та фокус; інакше — без tabindex", async () => {
  setLang("uk");
  const s = shell();
  s.view.sync();
  await answer(s);
  s.openPop();
  assert.deepEqual(s.list.attrs, {}, "усе видно — зайвої зупинки табуляції нема");
  s.st.listH = 400;
  await answer(s, data({ tokens: 100 }));
  assert.deepEqual(s.list.attrs, { tabindex: "0", role: "group", "aria-label": "Перелік контексту" });
  s.list.scrollTop = 120;
  s.list.focus();
  s.st.way = "outside";
  s.view.sync();
  await answer(s, data({ way: "outside", tokens: 5 }));
  assert.equal(s.list.scrollTop, 120);
  assert.equal(s.doc.activeElement, s.list);
  s.st.listH = 100;
  s.st.way = "inside";
  s.view.sync();
  assert.equal(s.doc.activeElement, s.setup, "прокручувати нема чого — фокус на кнопці");
});

test("вигляд: підказка — лише там, де текст обрізано, і порожньої нема", async () => {
  const s = shell();
  const cell = (textContent, scrollWidth, cut) => ({ textContent, scrollWidth, clientWidth: 80, querySelector: () => cut || null });
  s.st.names = [cell("short", 80), cell("very-long-folder", 200)];
  s.st.values = [cell("", 80), cell("dev-pipeline · не перевірено", 80, { scrollWidth: 90, clientWidth: 40 }),
    cell("CLAUDE.md", 80, { scrollWidth: 40, clientWidth: 40 }), cell("веде в інше місце", 120)];
  s.view.sync();
  await answer(s);
  s.openPop();
  const titles = (sel) => s.pop.querySelectorAll(sel).map((c) => c.title);
  assert.deepEqual(titles(".ag-ctxrow__n"), [undefined, "very-long-folder"]);
  assert.deepEqual(titles(".ag-ctxrow__v"), [undefined, "dev-pipeline · не перевірено", undefined, "веде в інше місце"]);
});

test("вигляд: дані зникли, поки фокус у поповері, — фокус на першу кнопку шапки", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  s.openPop();
  s.cards.button = null;
  await answer(s, { ok: true, has: false });
  assert.equal(s.st.open, false);
  assert.equal(s.doc.activeElement, s.head);
});

test("інший спосіб гасить те, що належало способу, а рядки простору лишаються, навіть коли читання не вдалося", async () => {
  setLang("uk");
  const { reads, get } = wire();
  let painted = 0;
  const chip = createContextChip({ get, onChange: () => painted++ });
  const scope = { key: "p|t", task: "t", chat: "c1", way: "inside", turn: "" };
  chip.sync(scope);
  reads[0].ok(data({ pending: true }));
  await later();
  chip.sync({ ...scope, way: "outside" });
  assert.deepEqual([chip.data.pending, chip.data.sent, chip.data.way, painted], [false, null, null, 2]);
  reads[1].no(new Error("x"));
  await later();
  assert.deepEqual(names(chip.data).map((r) => r[1]), ["Інструкції", "united-web", "Пайплайн", "Скіли"], "ні «наступного ходу», ні «Не передано»: ще не знаємо");
  chip.sync({ ...scope, way: "inside" });
  chip.sync({ ...scope, way: "outside" });
  reads[2].ok(data({ pending: true }));
  await later();
  assert.equal(chip.data.way, null, "відповідь старого способу не приймається");
  reads[3].ok(data({ way: "outside", sent: { at: 5, changed: true } }));
  await later();
  assert.equal(names(chip.data)[0][1], "Змінено після старту");
});

test("спосіб змінили при схованій панелі: спізніла відповідь старого способу не приймається", async () => {
  const { reads, get } = wire();
  let seen = true;
  const chip = createContextChip({ get, visible: () => seen });
  const scope = { key: "p|t", task: "t", chat: "c1", way: "inside", turn: "" };
  chip.sync(scope);
  reads[0].ok(data());
  await later();
  chip.sync({ ...scope, turn: "running" });
  seen = false;
  chip.sync({ ...scope, turn: "running", way: "outside" });
  assert.equal(reads.length, 2, "сховане не читає");
  reads[1].ok(data({ tokens: 5 }));
  await later();
  assert.deepEqual([chip.data.way, chip.data.tokens], [null, 7800]);
});

test("вигляд: нема що показувати чи нема чипа — поповер закривається", async () => {
  for (const gone of ["data", "button"]) {
    const s = shell();
    s.view.sync();
    await answer(s);
    s.openPop();
    if (gone === "button") s.cards.button = null;
    await answer(s, gone === "data" ? { ok: true, has: false } : data({ tokens: 100 }));
    assert.equal(s.st.open, false, gone);
  }
});

test("вигляд: у переліку розмов і до першого читання чатів чипа нема", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  assert.notEqual(s.view.html(), "");
  s.st.history = true;
  assert.equal(s.view.html(), "");
  s.st.history = false;
  s.st.loaded = false;
  assert.equal(s.view.html(), "");
  s.st.loaded = true;
  s.st.gone = true;
  assert.equal(s.view.html(), "");
});

test("вигляд: «Налаштувати» закриває поповер і веде в розділ; інший натиск — ні", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  s.openPop();
  s.fire("click", { target: { closest: () => null } });
  assert.deepEqual([s.st.setups, s.st.open], [0, true]);
  s.fire("click", { target: { closest: (sel) => (sel === "[data-ctx-set]" ? s.setup : null) } });
  assert.deepEqual([s.st.setups, s.st.open], [1, false]);
  assert.doesNotMatch(s.st.focused.join(), /chip/, "фокус іде в налаштування, не на чип");
});

test("вигляд: фокус вертається на чип лише коли був у поповері", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  s.openPop();
  s.hide();
  assert.equal(s.doc.activeElement, s.btn, "Escape з поповера");
  s.openPop();
  s.doc.activeElement = s.body;                         // натиск повз: фокус уже пішов із поповера
  s.st.focused.length = 0;
  s.hide();
  assert.deepEqual(s.st.focused, []);
});

test("вигляд: закрита панель і схована вкладка нічого не читають; повернулись — читає одразу; `leave` закриває поповер", async () => {
  const s = shell();
  s.view.sync();
  await answer(s);
  s.st.panelOpen = false;
  s.view.sync();
  assert.equal(s.reads.length, 1);
  s.st.panelOpen = true;
  s.view.sync();
  assert.equal(s.reads.length, 2);
  s.doc.hidden = true;
  s.docHandlers.visibilitychange();
  assert.equal(s.reads.length, 2);
  s.doc.hidden = false;
  s.docHandlers.visibilitychange();
  assert.equal(s.reads.length, 3, "вкладка знову видима — сама читає");
  s.openPop();
  s.view.leave();
  assert.equal(s.st.open, false);
  const n = s.reads.length;
  s.view.sync();
  assert.equal(s.reads.length, n + 1, "панель відкрили знову — не чекає свого часу");
});
