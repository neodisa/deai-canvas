/* Контролер «Контексту» без браузера: підставні запити, годинник, сховище й «DOM» із частинами `data-ctx`. Перевіряється
   намальоване, а не лише стан. */
import assert from "node:assert/strict";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import { createContext } from "../app/context-settings.js";
import { PARTS, contextBodyHTML } from "../app/context-view.js";

test.beforeEach(() => setLang("uk"));

const F = (n) => ({ path: `/w/${n}`, name: n, short: `~/${n}`, state: "ok", claudeMd: true, skills: 0, tokens: 10 });
const make = (o = {}) => ({
  ok: true, rev: 1, folders: [], skills: [], pipeline: null, tokens: 0, settings: "none",
  cut: { folders: 0, skills: 0 }, limits: { folders: 10, skills: 20 }, ...o,
});
/* Власна частина AGENTS.md: відбиток — сам текст із приставкою (для підставки досить). */
const own = (text = "", o = {}) => ({ ok: true, exists: !!text, text, hash: `#${text}`, readonly: null, path: "/p/AGENTS.md", ...o });
const fail = (code) => Object.assign(new Error(code), { code });

/** Сервер-підставка: зберігає дані, відповіді можна притримати (`hold`) чи зламати (`break`). */
function server(start = make()) {
  const sv = {
    data: { p: start, q: make() }, own: { p: own(), q: own() }, posts: [], gets: [], breakWith: null, held: null,
    groups: [{ id: "user", title: "", skills: [{ name: "a", from: "user", desc: "" }] }],
    api: async (url) => {
      sv.gets.push(url);
      const space = new URL(url, "http://x").searchParams.get("space");
      if (url.startsWith("/api/space-skills")) return { ok: true, groups: sv.groups, slow: 0 };
      if (sv.breakGet) throw fail(sv.breakGet);
      return structuredClone(url.startsWith("/api/space-instructions") ? sv.own[space] : sv.data[space]);
    },
    post: async (url, body) => {
      sv.posts.push(body);
      if (sv.held) await sv.held;
      if (sv.breakWith) throw fail(sv.breakWith);
      if (url === "/api/space-instructions") {
        const was = sv.own[body.space];
        if (was.hash !== body.base) throw fail("changed");
        return structuredClone(sv.own[body.space] = own(body.text));
      }
      const d = sv.data[body.space];
      if (body.op === "folder-add") d.folders.push(F(body.path.split("/").pop()));
      if (body.op === "folder-remove") d.folders = d.folders.filter((f) => f.path !== body.path);
      if (body.op === "skill-add") d.skills.push({ name: body.name, from: body.from, found: true });
      if (body.op === "skill-remove") d.skills = d.skills.filter((s) => s.name !== body.name);
      if (body.op === "pipeline") d.pipeline = body.name ? { name: body.name, from: body.from } : null;
      return structuredClone(d);
    },
  };
  return sv;
}

function harness(sv, { storage = new Map() } = {}) {
  const h = { space: "p", sec: true, painted: {}, fulls: [], focused: [], timers: [], opened: [], storage, menu: null, shows: 0, placed: [] };
  /* Вузол стану — один на весь тест: контролер міняє лише його вміст. */
  const word = { sets: 0, className: "", text: "", set innerHTML(v) { this.text = v; this.sets += 1; h.status(v, null); }, get innerHTML() { return this.text; } };
  let acts = "";
  let said = "";
  h.status = (w, a) => { if (w !== null) said = w; if (a !== null) acts = a; h.painted.status = said + acts; };
  h.word = word;
  const node = (name) => (name === "word" ? word : {
    set outerHTML(v) {
      if (name === "acts") { h.status(null, v); return; }
      h.painted[name] = v;
      if (name === "menu") h.menu = v.includes("ctx-menu") ? fakeMenu() : null;
    },
  });
  const fakeMenu = () => {
    const on = {};
    return { open: false, isConnected: true, on, matches: () => h.menu?.open ?? false,
      showPopover() { this.open = true; h.shows += 1; }, hidePopover() { this.open = false; },
      addEventListener: (type, fn) => { on[type] = fn; } };
  };
  h.field = { value: null, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  h.c = createContext({
    api: (u) => sv.api(u), post: (u, b) => sv.post(u, b),
    root: () => ({ querySelector: (q) => {
      const part = /data-ctx="(\w+)"/.exec(q)?.[1];
      if (part) return node(part);
      if (q === "#ctx-menu") return h.menu;
      if (q === "#ctx-q" || q === "#ctx-notes" || q === "#ctx-path") return h.field;
      if (q.startsWith("#ctx-opt-")) return { id: q.slice(1), scrollIntoView() {} };
      return { q };
    } }),
    spaceId: () => h.space, shown: () => h.sec,
    paint: () => { h.fulls.push(contextBodyHTML(h.c.view())); h.painted = {}; h.menu = h.c.view().picker.open ? fakeMenu() : null; h.c.attach(); },
    keep: (redo) => redo(), focus: (s) => h.focused.push(s),
    place: (m, anchor) => h.placed.push(anchor.q), openSec: (sec) => h.opened.push(sec),
    storage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) },
    setTimer: (fn) => { h.timers.push(fn); return h.timers.length; },
    clearTimer: (id) => { h.timers[id - 1] = null; },
  });
  h.type = (value) => h.c.input({ id: "ctx-notes", value });
  h.settle = async () => { for (let i = 0; i < 5; i += 1) { await h.c.idle(); await new Promise((r) => setImmediate(r)); } };
  h.tick = async () => { const t = h.timers; h.timers = []; for (const f of t) f?.(); await h.settle(); };
  h.shownText = (part) => (h.painted[part] ?? h.fulls.at(-1) ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  return h;
}

test("набір не перемальовує поле; зберігається з паузою і на втраті фокуса", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  assert.equal(h.fulls.length, 1);
  h.type("А");
  h.type("Аб");
  assert.equal(sv.posts.length, 0, "ще пауза");
  await h.tick();
  assert.deepEqual(sv.posts, [{ space: "p", text: "Аб", base: "#" }]);
  assert.equal(h.fulls.length, 1, "поле те саме: повної перемальовки не було");
  assert.match(h.shownText("status"), /Збережено AGENTS\.md/);
  assert.equal(h.storage.size, 0);
  h.type("Абв");
  await h.c.flush();
  assert.deepEqual(sv.posts.at(-1), { space: "p", text: "Абв", base: "#Аб" });
  await h.tick();
  assert.equal(sv.posts.length, 2, "таймер після flush знятий");
});

test("без правки нічого не пишеться; «AGENTS.md» веде в його розділ", async () => {
  const sv = server();
  sv.own.p = own("є");
  const h = harness(sv);
  await h.c.load();
  await h.c.flush();
  await h.c.act("open-agents");
  await h.settle();
  assert.equal(sv.posts.length, 0);
  assert.deepEqual(h.opened, ["agents"]);
  h.type("є і нове");
  await h.c.act("open-agents");
  await h.settle();
  assert.equal(sv.posts.at(-1).text, "є і нове", "перехід зберігає набране");
});

test("не збереглося: текст лишається в полі й у сховищі, «Повторити» зберігає; перезавантаження його не губить", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.breakWith = "boom";
  h.type("моє");
  await h.tick();
  assert.match(h.shownText("status"), /Не збереглося/);
  assert.match(h.painted.status, /data-v="notes-retry"/);
  assert.equal(h.c.view().draft, "моє");
  assert.equal(h.storage.size, 1);

  const again = harness(sv, { storage: h.storage });
  sv.breakWith = null;
  await again.c.load();
  assert.match(again.fulls.at(-1), />\nмоє<\/textarea>/, "незбережене повернулось у поле");
  await again.tick();
  assert.equal(sv.own.p.text, "моє");
  assert.equal(h.storage.size, 0);
});

test("відмова з кодом названа своїми словами", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.breakWith = "unwritable";
  h.type("моє");
  await h.tick();
  assert.match(h.shownText("status"), /захищений від запису/);
});

test("файл змінили ззовні: чуже не затирається; «Взяти з файла» і «Залишити моє»", async () => {
  for (const choice of ["notes-take", "notes-keep"]) {
    const sv = server();
    const h = harness(sv);
    await h.c.load();
    sv.own.p = own("чуже");
    h.type("моє");
    await h.tick();
    assert.equal(sv.own.p.text, "чуже", "нічого не затерто");
    assert.match(h.shownText("status"), /AGENTS\.md змінено поза Deai/);
    h.type("моє 2");
    await h.tick();
    assert.equal(sv.own.p.text, "чуже", "поки не вибрано, не пишемо");
    assert.equal(sv.posts.length, 1);
    await h.c.act(choice);
    await h.settle();
    if (choice === "notes-take") {
      assert.equal(sv.own.p.text, "чуже");
      assert.match(h.fulls.at(-1), />\nчуже<\/textarea>/);
    } else assert.equal(sv.own.p.text, "моє 2");
    assert.equal(h.storage.size, 0);
    assert.equal(h.focused.at(-1), "#ctx-notes");
  }
});

test("повернення в розділ: чужа зміна зʼявляється сама; свій набраний текст не замінюється", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.own.p = own("з git pull");
  await h.c.load();
  assert.match(h.fulls.at(-1) + (h.field.value ?? ""), /з git pull/);
  assert.equal(h.c.view().draft, "з git pull");
  h.type("набираю");
  sv.own.p = own("ще інше");
  await h.c.load();
  assert.equal(h.c.view().draft, "набираю");
  assert.match(h.fulls.at(-1) + (h.painted.status ?? ""), /змінено поза Deai/);
});

test("лише читання: набір нікуди не пишеться; незбережене з минулого видно й не губиться", async () => {
  const sv = server();
  sv.own.p = own("з файла", { readonly: "unwritable" });
  const storage = new Map([["deai.ctxDraft.p", JSON.stringify({ base: "#x", text: "моє незбережене" })]]);
  const h = harness(sv, { storage });
  await h.c.load();
  assert.match(h.fulls.at(-1), />\nмоє незбережене<\/textarea>/);
  assert.match(h.fulls.at(-1), / readonly>/);
  await h.c.flush();
  await h.tick();
  assert.equal(sv.posts.length, 0);
  assert.equal(storage.size, 1);
});

test("інший простір: набране зберігається в СВІЙ, чужа відповідь не малюється", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.type("для p");
  h.space = "q";
  await h.c.load();
  await h.settle();
  assert.deepEqual(sv.posts, [{ space: "p", text: "для p", base: "#" }]);
  assert.doesNotMatch(h.fulls.at(-1), /для p/);
  assert.equal(h.c.view().space, "q");
});

test("читання, що почалось до нашого запису, його не відкочує", async () => {
  const sv = server();
  sv.own.p = own("було");
  const h = harness(sv);
  await h.c.load();
  const real = sv.api;
  let release;
  const held = new Promise((done) => { release = done; });
  const stale = structuredClone(sv.own.p);
  sv.api = async (u) => { if (u.startsWith("/api/space-instructions")) { await held; return stale; } return real(u); };
  const slow = h.c.load();
  sv.api = real;
  h.type("стало");
  await h.c.flush();
  release();
  await slow;
  assert.equal(h.c.view().draft, "стало");
  assert.equal(h.c.view().base, "#стало");
});

test("відповідь старого читання не малюється поверх новішої", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  const real = sv.api;
  let release;
  sv.api = (u) => (u.startsWith("/api/space-instructions") ? real(u) : new Promise((done) => { release = () => done(make({ folders: [F("old")] })); }));
  const slow = h.c.load();
  sv.api = real;
  sv.data.p.folders = [F("new")];
  await h.c.load();
  release();
  await slow;
  assert.deepEqual(h.c.view().data.folders.map((f) => f.name), ["new"]);
});

test("додати теку: фокус у поле, помилка під ним, після успіху — на «Додати теку»", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.c.act("folder-open");
  assert.equal(h.focused.at(-1), "#ctx-path");
  h.c.input({ id: "ctx-path", value: "/w/x" });
  sv.breakWith = "path-missing";
  await h.c.act("folder-save");
  assert.match(h.shownText("main"), /Теки нема/);
  assert.match(h.painted.main, /value="\/w\/x"/, "набраний шлях лишився");
  assert.equal(h.focused.at(-1), "#ctx-path");
  sv.breakWith = null;
  assert.equal(h.c.key({ target: { id: "ctx-path" }, key: "Enter" }), true);
  await h.c.idle();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sv.posts.at(-1), { space: "p", op: "folder-add", path: "/w/x" });
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="folder-open"]');
  assert.match((h.painted.main ?? h.fulls.at(-1)), /set-row-t">x</);
  assert.doesNotMatch(h.painted.main ?? "", /ctx-path/);
});

test("Escape закриває поле й меню і вертає фокус", async () => {
  const sv = server(make({ folders: [F("a")] }));
  const h = harness(sv);
  await h.c.load();
  h.c.act("folder-move", "0");
  assert.match(h.painted.main, /value="\/w\/a"/);
  assert.equal(h.c.key({ target: { id: "ctx-path" }, key: "Escape" }), true);
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="folder-move"][data-id="0"]');
  assert.doesNotMatch(h.painted.main, /ctx-path/);
  await h.c.act("pick-open");
  assert.equal(h.menu.open, true);
  assert.equal(h.c.key({ target: { id: "ctx-q" }, key: "Escape" }), true);
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="pick-open"]');
  assert.doesNotMatch(h.painted.menu, /ctx-q/);
});

test("«×»: фокус на тому самому місці, на попередньому, на «Додати»", async () => {
  const sv = server(make({ folders: [F("a"), F("b"), F("c")] }));
  const h = harness(sv);
  await h.c.load();
  const x = (i) => `[data-th="ctx"][data-v="folder-remove"][data-id="${i}"]`;
  await h.c.act("folder-remove", "1");
  assert.equal(h.focused.at(-1), x(1));
  await h.c.act("folder-remove", "1");
  assert.equal(h.focused.at(-1), x(0));
  await h.c.act("folder-remove", "0");
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="folder-open"]');
  assert.match(h.painted.main, /Знайти автоматично/, "останнє прибрано — порожній стан");
});

test("відмова іншої дії названа в розділі, а наступна вдала її прибирає", async () => {
  const sv = server(make({ folders: [F("a")] }));
  const h = harness(sv);
  await h.c.load();
  sv.breakWith = "boom";
  await h.c.act("folder-remove", "0");
  assert.match(h.shownText("alerts"), /Не вдалося зберегти/);
  assert.equal(h.focused.length, 0);
  sv.breakWith = null;
  await h.c.act("folder-remove", "0");
  assert.doesNotMatch(h.shownText("alerts"), /Не вдалося/);
});

test("меню скілів живе: під час вибору й набору міняються лише його рядки та список за ним", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  assert.equal(h.shows, 1);
  assert.equal(h.focused.at(-1), "#ctx-q");
  assert.deepEqual(h.placed, ['[data-th="ctx"][data-v="pick-open"]']);
  assert.match(h.painted.list, /aria-selected="false" data-active data-th="ctx" data-v="pick" data-id="0:0"/);
  const menu = h.menu;
  delete h.painted.menu;
  delete h.painted.main;
  h.c.input({ id: "ctx-q", value: "zz" });
  assert.match(h.painted.list, /Скілів не знайдено/);
  assert.equal(h.painted.main, undefined);
  h.c.input({ id: "ctx-q", value: "" });
  await h.c.act("pick", "0:0");
  await h.settle();
  assert.deepEqual(sv.posts.at(-1), { space: "p", op: "skill-add", name: "a", from: "user" });
  assert.match(h.painted.main, /set-row-t">a</);
  assert.match(h.painted.list, /aria-selected="true"/);
  assert.equal(h.painted.menu, undefined, "поповер — той самий вузол");
  assert.equal(h.menu, menu);
  assert.equal(h.fulls.length, 1, "повної перемальовки під відкритим меню нема");
  sv.data.p.skills.push({ name: "lost", from: "user", found: false });   // зʼявилась крапка в навігації
  await h.c.load();
  assert.equal(h.fulls.length, 1, "і заради неї меню не губимо");
  assert.match(h.painted.main, /set-row-t">lost</);
});

test("стан збереження міняє текст того самого вузла, а не замінює його", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.type("А");
  const sets = h.word.sets;
  h.type("Аб");
  assert.equal(h.word.sets, sets, "той самий стан удруге не оголошується");
  await h.tick();
  assert.match(h.word.innerHTML, /Збережено/);
  assert.equal(h.word.className, "ctx-st");
  assert.equal(h.painted.status.includes('data-ctx="status"'), false, "обгортку не перемальовано");
});

test("клік повз меню: розділ перемальовано без нього", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  assert.match(h.painted.main, /set-rows/);
  assert.doesNotMatch(h.painted.main, /ctx-empty/);
  delete h.painted.main;
  const menu = h.menu;
  menu.on.toggle({ newState: "closed" });
  assert.match(h.painted.main, /ctx-empty/, "порожній стан знову на місці");
  delete h.painted.main;
  menu.on.toggle({ newState: "closed" });
  assert.equal(h.painted.main, undefined, "стан уже знятий — удруге не перемальовуємо");
});

test("не прочитались скіли: Tab веде на «Повторити», а після нього фокус знову в полі пошуку", async () => {
  const sv = server();
  const real = sv.api;
  let broken = true;
  sv.api = async (url) => { if (broken && url.startsWith("/api/space-skills")) throw fail("unreadable"); return real(url); };
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  const press = (key, shiftKey = false) => h.c.key({ target: { id: "ctx-q" }, key, shiftKey });
  assert.equal(press("Tab"), false);
  assert.equal(h.c.view().picker.open, true, "меню не закрите: Tab іде далі, на «Повторити»");
  broken = false;
  h.focused.length = 0;
  await h.c.act("pick-open");
  assert.equal(h.focused.at(-1), "#ctx-q");
  press("Tab", false);
  assert.equal(h.c.view().picker.open, false, "коли все прочиталось, Tab закриває, як і раніше");
});

test("повна перемальовка сторінки лишає поле інструкцій і вузол стану тими самими", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.type("набране");
  const place = (o) => ({ replaced: null, dataset: { space: "p" }, className: "ctx-st", innerHTML: "", readOnly: false, placeholder: "", value: "", scrollTop: 0,
    replaceWith(n) { this.replaced = n; page[this.key] = n; }, ...o });
  const page = {};
  page.field = place({ key: "field", value: "набране", scrollTop: 40 });
  page.word = place({ key: "word", innerHTML: "старе" });
  const real = createContext({ api: sv.api, post: sv.post, shown: () => true, spaceId: () => "p", paint() {}, keep: (f) => f(), focus() {}, place() {},
    openSec() {}, storage: { getItem: () => null, setItem() {}, removeItem() {} },
    root: () => ({ querySelector: (q) => (q === "#ctx-notes" ? page.field : q === '[data-ctx="word"]' ? page.word : null) }) });
  await real.load();
  real.view().draft = "набране";
  const { field, word } = page;
  const put = real.hold();
  field.scrollTop = 0;
  page.field = place({ key: "field", value: "набране", readOnly: true, placeholder: "нові слова" });
  page.word = place({ key: "word", innerHTML: "нове", className: "ctx-st ctx-st--warn" });
  const [freshField, freshWord] = [page.field, page.word];
  put();
  assert.equal(freshField.replaced, field);
  assert.equal(freshWord.replaced, word);
  assert.deepEqual([field.scrollTop, field.readOnly, field.placeholder, field.value], [40, true, "нові слова", "набране"]);
  assert.deepEqual([word.innerHTML, word.className], ["нове", "ctx-st ctx-st--warn"]);
  const again = real.hold();
  page.field = place({ key: "field", dataset: { space: "q" } });
  const other = page.field;
  again();
  assert.equal(other.replaced, null, "поле іншого простору не переноситься");
});

test("клавіші в меню: стрілки, Enter перемикає, Tab закриває й іде далі; клік повз знімає стан", async () => {
  const sv = server();
  sv.groups[0].skills.push({ name: "b", from: "user", desc: "" });
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  const press = (key) => h.c.key({ target: { id: "ctx-q" }, key });
  assert.equal(press("ArrowDown"), true);
  assert.equal(h.field.attrs["aria-activedescendant"], "ctx-opt-1");
  assert.equal(press("x"), false);
  assert.equal(press("Enter"), true);
  await h.settle();
  assert.equal(sv.posts.at(-1).name, "b");
  await h.c.act("pick", "0:1");
  await h.settle();
  assert.equal(sv.posts.at(-1).op, "skill-remove");
  const unheard = h.menu;                  // браузер уже сховав поповер, а подія про це ще в черзі
  unheard.open = false;
  await h.c.act("pick-open");
  assert.notEqual(h.menu, unheard, "схований поповер не перевикористовуємо");
  const stale = h.menu;
  stale.on.toggle({ newState: "closed" });
  assert.equal(h.c.view().picker.open, false, "закрив сам браузер");
  stale.open = false;
  await h.c.act("pick-open");
  assert.notEqual(h.menu, stale, "закритий поповер будується наново: без старого пошуку");
  assert.equal(press("Tab"), false);
  assert.equal(h.c.view().picker.open, false);
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="find"]', "порожній розділ: «Додати скіл» тут уже нема");
});

test("перемальовка ззовні: меню показується знову; пішли з розділу — стан меню знято; повернення читає свіже", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.c.attach();
  await h.c.act("pick-open");
  h.menu.open = false;          // сторінку перемалювали: новий вузол, ще не показаний
  h.c.attach();
  assert.equal(h.menu.open, true);
  h.sec = false;
  h.menu = null;
  h.c.attach();
  assert.equal(h.c.view().picker.open, false);
  const reads = sv.gets.length;
  h.sec = true;
  h.c.attach();
  await h.settle();
  assert.ok(sv.gets.length > reads);
});

test("пайплайн ставиться й знімається", async () => {
  const sv = server(make({ skills: [{ name: "a", from: "user", found: true }] }));
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pipe", "0");
  assert.match(h.painted.main, /ds-badge/);
  await h.c.act("pipe", "0");
  assert.deepEqual(sv.posts.at(-1), { space: "p", op: "pipeline" });
  assert.doesNotMatch(h.painted.main, /ds-badge/);
});

test("крапка в навігації зʼявляється — повна перемальовка; поза розділом частини не чіпаємо", async () => {
  const sv = server(make({ folders: [F("a")] }));
  const h = harness(sv);
  await h.c.load();
  sv.data.p.folders[0].state = "missing";
  h.sec = false;
  await h.c.load();
  assert.equal(h.fulls.length, 2);
  sv.data.p.tokens = 5;
  await h.c.load();
  assert.equal(h.fulls.length, 2);
  assert.deepEqual(h.painted, {});
});

test("збій читання: названий, «Спробувати ще» читає знову", async () => {
  const sv = server();
  sv.breakGet = "boom";
  const h = harness(sv);
  await h.c.load();
  assert.match(h.fulls.at(-1), /data-v="reload"/);
  sv.breakGet = null;
  await h.c.act("reload");
  assert.match(h.fulls.at(-1), /ctx-notes/);
});

test("читання, що почалось до зміни теки, її не відкочує", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  const real = sv.api;
  let release;
  const held = new Promise((done) => { release = done; });
  sv.api = async (u) => { if (u.startsWith("/api/space-context")) { await held; return make(); } return real(u); };
  const slow = h.c.load();
  sv.api = real;
  h.c.act("folder-open");
  h.c.input({ id: "ctx-path", value: "/w/x" });
  await h.c.act("folder-save");
  release();
  await slow;
  assert.deepEqual(h.c.view().data.folders.map((f) => f.name), ["x"]);
});

test("пішли в інший простір і назад, поки йшло збереження: не конфлікт із власним текстом і чернетка не стирається", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  let release;
  sv.held = new Promise((done) => { release = done; });
  h.type("моє");
  const first = h.c.flush();
  h.space = "q";
  await h.c.load();
  h.space = "p";
  await h.c.load();
  assert.equal(h.c.view().draft, "моє");
  h.type("моє і далі");
  let seen;
  const post = sv.post;
  sv.post = (u, b) => { seen ??= h.storage.get("deai.ctxDraft.p"); return post(u, b); };
  sv.held = null;
  release();
  await first;
  await h.settle();
  await h.tick();
  assert.equal(JSON.parse(seen).text, "моє і далі", "запізніле збереження не стерло новішу чернетку");
  assert.equal(sv.own.p.text, "моє і далі");
  assert.equal(h.c.view().notesState, "saved");
  assert.equal(h.storage.size, 0);
});

test("файл уже має те, що ми надсилали (відповідь загубилась): це збережено, а не конфлікт", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.own.p = own("моє");
  h.type("моє");
  await h.tick();
  assert.equal(h.c.view().notesState, "saved");
  assert.equal(h.c.view().base, "#моє");
  assert.doesNotMatch(h.shownText("status"), /змінено/);
  assert.equal(h.storage.size, 0);
});

test("відмова на скасоване додавання не чіпає нового набраного шляху й не мовчить", async () => {
  for (const code of ["path-missing", null]) {
    const sv = server();
    const h = harness(sv);
    await h.c.load();
    let release;
    sv.held = new Promise((done) => { release = done; });
    sv.breakWith = code;
    h.c.act("folder-open");
    h.c.input({ id: "ctx-path", value: "/w/old" });
    const run = h.c.act("folder-save");
    await new Promise((r) => setImmediate(r));
    h.c.key({ target: { id: "ctx-path" }, key: "Escape" });
    h.c.act("folder-open");
    h.c.input({ id: "ctx-path", value: "/w/new" });
    h.focused.length = 0;
    release();
    await run;
    assert.equal(h.c.view().adding.open, true, "нове поле лишається");
    assert.equal(h.c.view().adding.path, "/w/new");
    assert.equal(h.c.view().adding.err ?? null, null, "чужа помилка не під новим шляхом");
    assert.equal(h.focused.length, 0, "фокус не забраний із нового поля");
    if (code) assert.match(h.shownText("alerts"), /Теки нема/);
  }
});

test("набір після помилки знімає її на місці: поле шляху не замінюється (не рве набір через IME)", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  h.c.act("folder-open");
  h.c.input({ id: "ctx-path", value: "/w/x" });
  sv.breakWith = "path-missing";
  await h.c.act("folder-save");
  delete h.painted.main;
  h.field.attrs["aria-invalid"] = "true";
  h.c.input({ id: "ctx-path", value: "/w/xy" });
  assert.equal(h.painted.main, undefined, "без перемальовки");
  assert.equal(h.field.attrs["aria-invalid"], undefined);
  assert.equal(h.c.view().adding.err, null);
});

test("запізніла невдача старого стану не затирає новішу чернетку", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  let release;
  sv.held = new Promise((done) => { release = done; });
  sv.breakWith = "boom";
  h.type("моє");
  const first = h.c.flush();
  h.space = "q";
  await h.c.load();
  h.space = "p";
  await h.c.load();
  h.type("моє і далі");
  let seen;
  const post = sv.post;
  sv.post = (u, b) => { seen ??= h.storage.get("deai.ctxDraft.p"); return post(u, b); };
  sv.held = null;
  release();
  await first;
  await h.settle();
  await h.tick();
  assert.equal(JSON.parse(seen).text, "моє і далі");
});

test("другий клік по тому самому скілу чи пайплайну, поки перший у дорозі, не надсилається; після відповіді — знову", async () => {
  const sv = server(make({ skills: [{ name: "b", from: "user", found: true }] }));
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  const twice = async (v, id) => {
    let release;
    sv.held = new Promise((done) => { release = done; });
    const before = sv.posts.length;
    const first = h.c.act(v, id);
    const second = h.c.act(v, id);
    sv.held = null;
    release();
    await first;
    await second;
    await h.settle();
    return sv.posts.length - before;
  };
  assert.equal(await twice("pick", "0:0"), 1, "меню");
  assert.equal(await twice("pipe", "0"), 1, "пайплайн");
  assert.equal(h.c.view().data.pipeline.name, "b");
  assert.equal(await twice("pipe", "0"), 1, "після відповіді кнопка знову працює");
  assert.equal(h.c.view().data.pipeline, null);
  assert.equal(await twice("skill-remove", "0"), 1, "«×»");
});

/* ── основа чернетки: текст, на якому її набрано, доки людина не вибрала ── */
const KEY = "deai.ctxDraft.p";
const restored = (text, o) => {
  const sv = server();
  sv.own.p = own(text, o);
  const storage = new Map([[KEY, JSON.stringify({ base: "#старе", text: "моє незбережене" })]]);
  return { sv, storage, h: harness(sv, { storage }) };
};

test("відновлений конфлікт: набір не міняє основу, тож ні перезавантаження, ні інший простір не затирають чуже", async () => {
  for (const way of ["reload", "switch"]) {
    const { sv, storage, h: first } = restored("з git");
    let h = first;
    await h.c.load();
    assert.equal(h.c.view().notesState, "conflict", way);
    h.type("моє незбережене!");
    await h.tick();
    assert.equal(JSON.parse(storage.get(KEY)).base, "#старе", way);
    if (way === "reload") h = harness(sv, { storage });
    else { h.space = "q"; await h.c.load(); await h.tick(); h.space = "p"; }
    await h.c.load();
    await h.tick();
    assert.equal(h.c.view().notesState, "conflict", way);
    assert.equal(h.c.view().draft, "моє незбережене!", way);
    assert.equal(sv.own.p.text, "з git", way);
    assert.equal(sv.posts.length, 0, way);
  }
});

test("те саме через «лише читання»: основа чернетки лишається, файл не затирається, коли в нього знову можна писати", async () => {
  const { sv, storage, h } = restored("з git", { readonly: "unwritable" });
  await h.c.load();
  sv.own.p = own("з git");                       // знову можна писати
  await h.c.load();
  h.type("моє незбережене!");
  await h.tick();
  assert.equal(h.c.view().notesState, "conflict");
  assert.equal(sv.own.p.text, "з git");
  assert.equal(JSON.parse(storage.get(KEY)).base, "#старе");
});

test("чернетка на файлі «лише читання», що знову пишеться: на тій самій основі зберігається сама, інакше — вибір", async () => {
  for (const [base, state, file] of [["#файл", "saved", "набране"], ["#інше", "conflict", "файл"]]) {
    const sv = server();
    sv.own.p = own("файл", { readonly: "unwritable" });
    const storage = new Map([[KEY, JSON.stringify({ base, text: "набране" })]]);
    const h = harness(sv, { storage });
    await h.c.load();
    sv.own.p = own("файл");
    await h.c.load();
    await h.tick();
    assert.equal(h.c.view().notesState, state, base);
    assert.equal(sv.own.p.text, file, base);
    assert.equal(h.c.view().draft, "набране", base);
  }
});

test("файл вернувся до основи: конфлікт зникає сам, набране зберігається; стара кнопка нічого не робить", async () => {
  const sv = server();
  sv.own.p = own("v1");
  const h = harness(sv);
  await h.c.load();
  h.type("моє");
  sv.own.p = own("v2");
  await h.c.load();
  assert.equal(h.c.view().notesState, "conflict");
  sv.own.p = own("v1");
  await h.c.load();
  assert.notEqual(h.c.view().notesState, "conflict");
  await h.c.act("notes-take");
  assert.equal(h.c.view().draft, "моє");
  await h.tick();
  assert.equal(sv.own.p.text, "моє");
  assert.equal(h.c.view().notesState, "saved");
});

test("набрали назад останній збережений текст: конфлікт зникає сам, чернетки не лишається", async () => {
  const sv = server();
  sv.own.p = own("v1");
  const h = harness(sv);
  await h.c.load();
  h.type("v1 моє");
  sv.own.p = own("v2");
  await h.c.load();
  assert.equal(h.c.view().notesState, "conflict");
  h.type("v1");
  assert.equal(h.c.view().notesState, "");
  assert.equal(h.c.view().theirs, null);
  assert.doesNotMatch(h.painted.status, /notes-take|notes-keep/);
  assert.equal(h.storage.size, 0);
  await h.c.load();
  assert.equal(h.c.view().draft, "v2", "незбереженого нема: поле бере файл");
});

test("відновлений конфлікт, набрали назад текст файла: далі пишеться поверх нього без нового конфлікту", async () => {
  const sv = server();
  sv.own.p = own("з файла");
  const storage = new Map([["deai.ctxDraft.p", JSON.stringify({ base: "#старе", text: "набране" })]]);
  const h = harness(sv, { storage });
  await h.c.load();
  assert.equal(h.c.view().notesState, "conflict");
  h.type("з файла");
  h.type("з файла і далі");
  await h.tick();
  assert.equal(h.c.view().notesState, "saved");
  assert.equal(sv.own.p.text, "з файла і далі");
});

test("«Підключити» в банері веде в розділ, де підключають Claude Code; набране перед тим зберігається", async () => {
  const sv = server(make({ settings: "not-connected" }));
  const h = harness(sv);
  await h.c.load();
  h.type("набране");
  h.c.act("connect");
  await h.settle();
  assert.deepEqual(h.opened, ["agents"]);
  assert.equal(sv.own.p.text, "набране");
});

test("понад 64 КБ: без «Повторити», а набір далі зберігає сам", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.breakWith = "too-big";
  h.type("задовгий текст");
  await h.tick();
  assert.match(h.shownText("status"), /Понад 64 КБ/);
  assert.doesNotMatch(h.painted.status, /notes-retry/);
  sv.breakWith = null;
  h.type("коротший");
  await h.tick();
  assert.equal(sv.own.p.text, "коротший");
});

test("два вікна, один ключ чернетки: вдалий запис прибирає лише те, що це вікно щойно зберегло", async () => {
  const sv = server();
  const storage = new Map();
  const a = harness(sv, { storage });
  const b = harness(sv, { storage });
  await a.c.load();
  await b.c.load();
  let release;
  sv.held = new Promise((done) => { release = done; });
  b.type("з вікна B");
  const saving = b.c.flush();
  await new Promise((r) => setImmediate(r));
  a.type("з вікна A");
  sv.held = null;
  release();
  await saving;
  assert.equal(JSON.parse(storage.get(KEY)).text, "з вікна A");
});

test("своя чернетка прибирається: набір, вернутий до збереженого, і «Взяти з файла»", async () => {
  const sv = server();
  sv.own.p = own("було");
  const h = harness(sv);
  await h.c.load();
  h.type("було і");
  h.type("було");
  assert.equal(h.storage.size, 0);
  h.type("моє");
  sv.own.p = own("чуже");
  await h.c.load();
  await h.c.act("notes-take");
  assert.equal(h.storage.size, 0);
});

test("зміна теки, поки пішли в інший простір і назад: відповідь і відмова доходять до того, що на екрані", async () => {
  for (const refuse of [null, "path-missing"]) {
    const sv = server(make({ folders: [F("x")] }));
    const h = harness(sv);
    await h.c.load();
    h.c.act("folder-open");
    h.c.input({ id: "ctx-path", value: "/w/new" });
    let release;
    sv.held = new Promise((done) => { release = done; });
    sv.breakWith = refuse;
    const run = h.c.act("folder-save");
    h.space = "q";
    await h.c.load();
    h.space = "p";
    await h.c.load();
    release();
    sv.held = null;
    await run;
    await h.settle();
    assert.deepEqual(h.c.view().data.folders.map((f) => f.name), refuse ? ["x"] : ["x", "new"]);
    if (refuse) assert.match(h.shownText("alerts"), /Теки нема/);
    else assert.match(h.painted.main, /set-row-t">new</);
    assert.equal(h.c.view().adding.open, false);
  }
});

test("відповідь на зміну раніше за перше читання після повернення: читання повторюється, а не губиться", async () => {
  const sv = server(make({ folders: [F("x")] }));
  const h = harness(sv);
  await h.c.load();
  let release;
  sv.held = new Promise((done) => { release = done; });
  const run = h.c.act("folder-remove", "0");
  h.space = "q";
  await h.c.load();
  const real = sv.api;
  let answer;
  const late = new Promise((done) => { answer = done; });
  const before = structuredClone(sv.data.p);
  sv.api = async (u) => { if (u.startsWith("/api/space-context?space=p")) { await late; return before; } return real(u); };
  h.space = "p";
  const slow = h.c.load();
  sv.api = real;
  release();
  sv.held = null;
  await run;
  answer();
  await slow;
  await h.settle();
  assert.deepEqual(h.c.view().data?.folders, []);
  assert.ok(h.c.view().ins, "інструкції теж прочитані");
});

test("рядок тривоги замінюється лише коли змінились його слова; читання, що дописало файл, його прибирає", async () => {
  const sv = server(make({ settings: "not-connected" }));
  const h = harness(sv);
  await h.c.load();
  delete h.painted.alerts;
  h.type("z");
  await h.tick();
  assert.equal(h.painted.alerts, undefined, "те саме вдруге не оголошується");
  sv.data.p.settings = "ok";                     // GET дописав файл і каже справжній стан
  await h.c.load();
  assert.ok(h.painted.alerts !== undefined);
  assert.doesNotMatch(h.painted.alerts, /role="alert"/);
  delete h.painted.alerts;
  sv.data.p.settings = "unwritten";
  await h.c.load();
  assert.match(h.painted.alerts, /role="alert"/);
});

test("після «Повторити» фокус — у полі інструкцій: кнопка з-під нього зникає", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  sv.breakWith = "boom";
  h.type("моє");
  await h.tick();
  sv.breakWith = null;
  await h.c.act("notes-retry");
  assert.equal(h.focused.at(-1), "#ctx-notes");
  const broken = server();
  broken.breakGet = "boom";
  const again = harness(broken);
  await again.c.load();
  broken.breakGet = null;
  await again.c.act("reload");
  assert.equal(again.focused.at(-1), "#ctx-notes");
});

test("20 з 20: меню не додає; закрите — фокус не губиться на вимкненій кнопці", async () => {
  const skills = Array.from({ length: 19 }, (_, i) => ({ name: `s${i}`, from: "user", found: true }));
  const sv = server(make({ skills }));
  sv.groups[0].skills.push({ name: "b", from: "user", desc: "" });
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  await h.c.act("pick", "0:0");                  // двадцятий
  await h.settle();
  const posts = sv.posts.length;
  await h.c.act("pick", "0:1");
  await h.settle();
  assert.equal(sv.posts.length, posts);
  h.c.key({ target: { id: "ctx-q" }, key: "Escape" });
  assert.equal(h.focused.at(-1), '[data-th="ctx"][data-v="skill-remove"][data-id="19"]');
});

test("запізнілий перелік скілів старого меню нового не перемальовує", async () => {
  const sv = server();
  const real = sv.api;
  let release;
  let calls = 0;
  sv.api = async (u) => {
    if (u.startsWith("/api/space-skills") && ++calls === 1) await new Promise((done) => { release = done; });
    return real(u);
  };
  const h = harness(sv);
  await h.c.load();
  const first = h.c.act("pick-open");
  await new Promise((r) => setImmediate(r));
  h.c.key({ target: { id: "ctx-q" }, key: "Escape" });
  await h.c.act("pick-open");
  delete h.painted.list;
  release();
  await first;
  assert.equal(h.painted.list, undefined);
  assert.equal(h.c.view().picker.open, true);
});

test("подія «закрито» від меню, якого вже нема на сторінці, відкритого не закриває", async () => {
  const sv = server();
  const h = harness(sv);
  await h.c.load();
  await h.c.act("pick-open");
  const gone = h.menu;
  gone.isConnected = false;
  h.menu = null;
  gone.on.toggle({ newState: "closed" });
  assert.equal(h.c.view().picker.open, true);
});

test("лише читання з чернеткою на тій самій основі: ні флеш, ні таймер нічого не шлють", async () => {
  const sv = server();
  sv.own.p = own("файл", { readonly: "unwritable" });
  const storage = new Map([[KEY, JSON.stringify({ base: "#файл", text: "набране" })]]);
  const h = harness(sv, { storage });
  await h.c.load();
  await h.c.flush();
  await h.tick();
  assert.equal(sv.posts.length, 0);
  assert.equal(h.c.view().draft, "набране");
});
