/* Поводження «Знайти контекст» без браузера (D3 T5): пошук, позначки, «Додати вибране», фокус. */
import assert from "node:assert/strict";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import { createContext } from "../app/context-settings.js";
import { PARTS, contextBodyHTML } from "../app/context-view.js";

test.beforeEach(() => setLang("uk"));

const DATA = { ok: true, rev: 0, folders: [], skills: [], pipeline: null, tokens: 0, settings: "none", cut: { folders: 0, skills: 0 }, limits: { folders: 10, skills: 20 } };
const FOLDER = (n) => ({ path: `/w/${n}`, name: n, short: `~/${n}`, claudeMd: true, skills: 1, days: 1, why: "", tick: n === "web", tokens: 1000 });
const FOUND = {
  ok: true, seen: 3, slow: 0, folders: [FOLDER("web"), FOLDER("old")],
  skills: [{ name: "dev-pipeline", from: "user", why: { kind: "claude", folder: "web" }, tick: true },
    { name: "e2e", from: "/w/old", why: { kind: "folder", folder: "old" }, tick: false }],
  pipeline: { name: "dev-pipeline", from: "user" },
};
const fail = (code) => Object.assign(new Error(code), { code });
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

function harness({ data = DATA, selection } = {}) {
  const h = { kv: {}, space: "p", sec: true, painted: {}, focused: [], gets: [], posts: [], found: FOUND, data, held: null, answer: null, breakFind: false, onCancel: true, sum: "", said: [], scrolled: 0 };
  const node = (name) => (name === "sum" ? { set textContent(v) { h.sum = v; } } : name === "said" ? { set textContent(v) { h.said.push(v); } } : { set outerHTML(v) { h.painted[name] = v; } });
  h.c = createContext({
    api: async (url) => {
      h.gets.push(url);
      if (h.slowRead && url.startsWith("/api/space-instructions")) await h.slowRead;
      if (url.startsWith("/api/space-find")) {
        if (h.held) await h.held;
        if (h.breakFind) throw fail("x");
        return structuredClone(h.found);
      }
      return url.startsWith("/api/space-instructions") ? { text: "", hash: "#", readonly: null, path: "/p/AGENTS.md" } : structuredClone(h.data);
    },
    post: async (url, body) => {
      h.posts.push(body);
      if (h.answer instanceof Error) throw h.answer;
      return h.answer ?? { ...DATA, rev: 1, folders: [{ path: "/w/web", name: "web", short: "~/web", state: "ok", claudeMd: true, skills: 1, tokens: 1000 }] };
    },
    root: () => ({ querySelector: (q) => {
      const part = /data-ctx="(\w+)"/.exec(q)?.[1];
      if (part) return node(part);
      if (q === "#ctx-menu") return h.c.view().picker.open ? { matches: () => true, showPopover: () => {}, hidePopover: () => {} } : null;
      if (q.includes('data-v="row"')) return { contains: (n) => n === `in ${/data-id="([^"]+)"/.exec(q)[1]}`, scrollIntoView: () => { h.scrolled++; } };
      return { matches: () => (q === "#ctx-notes" ? !!h.typing : q.includes("find-cancel") && h.onCancel), setAttribute: () => {}, removeAttribute: () => {}, scrollIntoView: () => { h.scrolled++; } };
    } }),
    spaceId: () => h.space, shown: () => h.sec, paint: () => { h.painted.full = contextBodyHTML(h.c.view()); }, keep: (redo) => redo(),
    focus: (s) => h.focused.push(s), place: () => {}, openSec: () => {},
    selection: () => h.selection ?? null,
    storage: { getItem: (k) => h.kv[k] ?? null, setItem: (k, v) => { h.kv[k] = v; }, removeItem: (k) => { delete h.kv[k]; } },
  });
  h.find = () => h.c.view().find;
  h.sel = () => [...h.find().sel].sort();
  return h;
}
const S = (v) => `[data-th="ctx"][data-v="${v}"]`;
const open = async (o) => { const h = harness(o); await h.c.load(); await h.c.act("find"); return h; };

test("пошук: один запит, «Шукаю» з фокусом на «Скасувати», відмічене — як відповів сервер, фокус на першій позначці", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  assert.match(h.painted.main, /Шукаю контекст/);
  assert.equal(h.focused.at(-1), S("find-cancel"));
  h.c.act("find");
  g.open();
  await running;
  assert.equal(h.gets.filter((u) => u.startsWith("/api/space-find")).length, 1, "другого пошуку поверх першого нема");
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
  assert.match(h.painted.main, /Знайдено/);
  assert.equal(h.focused.at(-1), "#ctx-f0");
  assert.equal(h.posts.length, 0, "пошук нічого не додає");
});

test("людина пішла з «Скасувати» (пише інструкції) — фокус не забираємо", async () => {
  const h = harness();
  await h.c.load();
  h.onCancel = false;
  await h.c.act("find");
  assert.equal(h.focused.at(-1), S("find-cancel"));
});

test("«Скасувати» під час пошуку: пізня відповідь не малюється, фокус на «Знайти контекст»", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  h.c.act("find-cancel");
  g.open();
  await running;
  assert.equal(h.find(), null);
  assert.doesNotMatch(h.painted.main, /Знайдено/);
  assert.equal(h.focused.at(-1), S("find"));
});

test("простір змінили посеред пошуку — відповідь іншому простору не показується", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  h.space = "q";
  await h.c.load();
  g.open();
  await running;
  assert.equal(h.find(), null);
});

test("відповідь чужому простору не веде фокус, коли в цьому теж триває пошук", async () => {
  const h = harness();
  await h.c.load();
  const first = gate();
  h.held = first.p;
  const old = h.c.act("find");
  h.space = "q";
  await h.c.load();
  h.held = new Promise(() => {});
  h.c.act("find");
  const before = h.focused.length;
  first.open();
  await old;
  assert.equal(h.focused.length, before);
});

test("пошук із розділу пішли — результат чекає, коли повернуться", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  h.sec = false;
  h.painted = {};
  g.open();
  await running;
  assert.equal(h.find().state, "done");
  assert.deepEqual(h.painted, {});
});

test("пошук не вдався: стан і «Повторити», що шукає знову", async () => {
  const h = harness();
  await h.c.load();
  h.breakFind = true;
  await h.c.act("find");
  assert.equal(h.find().state, "failed");
  h.breakFind = false;
  await h.c.act("find");
  assert.equal(h.find().state, "done");
});

test("позначки: скіл теки відмічає й теку, зняття теки знімає її скіли; сума йде в той самий вузол стану", async () => {
  const h = await open();
  h.c.act("tick", "s:1");
  assert.deepEqual(h.sel(), ["f:0", "f:1", "s:0", "s:1"]);
  assert.equal(h.sum, "+ ≈ 2,0 тис. токенів");
  h.c.act("tick", "f:1");
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
  assert.equal(h.sum, "+ ≈ 1,0 тис. токенів");
  assert.match(h.painted.addbtn, /Додати вибране · 2/);
});

test("понад місце не відмітити", async () => {
  const nine = { ...DATA, folders: Array.from({ length: 9 }, (_, i) => ({ path: `/w/h${i}`, name: `h${i}`, short: "~", state: "ok", claudeMd: true, skills: 0, tokens: 1 })) };
  const h = await open({ data: nine });
  h.c.act("tick", "f:1");
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
});

test("«Додати вибране»: одна зміна з усім відміченим і пайплайном; потім звичайний розділ і фокус на першому рядку", async () => {
  const h = await open();
  await h.c.act("add-picked");
  assert.deepEqual(h.posts, [{ space: "p", op: "add-many", folders: ["/w/web"], skills: [{ name: "dev-pipeline", from: "user" }],
    pipeline: { name: "dev-pipeline", from: "user" } }]);
  assert.equal(h.find(), null);
  assert.equal(h.focused.at(-1), S("find"), "на кнопку в голові, а не на «×», що прибирає без питання");
  assert.match(h.painted.main, /~\/web/);
});

test("«Додати вибране» без позначок нічого не шле", async () => {
  const h = await open();
  h.c.act("tick", "f:0");
  h.c.act("tick", "s:0");
  await h.c.act("add-picked");
  assert.deepEqual([h.sel(), h.posts.length], [[], 0]);
});

test("знятий скіл пайплайном не стає", async () => {
  const h = await open();
  h.c.act("tick", "s:0");
  await h.c.act("add-picked");
  assert.equal(h.posts[0].pipeline, null);
});

test("двічі «Додати» — один запит", async () => {
  const h = await open();
  const a = h.c.act("add-picked");
  h.c.act("add-picked");
  await a;
  assert.equal(h.posts.length, 1);
});

test("поки додаємо, сказано «Додаю…», а потім — що додано, обома мовами; наступний пошук це забуває", async () => {
  for (const [lang, busy, added] of [["uk", "Додаю…", "Додано: 1 тека · 1 скіл"], ["en", "Adding…", "Added: 1 folder · 1 skill"]]) {
    setLang(lang);
    const h = await open();
    const run = h.c.act("add-picked");
    assert.equal(h.said.at(-1), busy);
    await run;
    assert.equal(h.said.at(-1), added);
    assert.match(contextBodyHTML(h.c.view()), new RegExp(`data-ctx="said">${added}<`), "повна перемальовка слів не губить");
    await h.c.act("find");
    h.c.act("find-cancel");
    assert.equal(h.said.at(-1), "");
  }
});

test("додавання не вдалось — «Додаю…» не лишається", async () => {
  const h = await open();
  const found = h.said.at(-1);
  h.answer = fail("too-many");
  await h.c.act("add-picked");
  assert.equal(h.said.at(-1), found);
  h.answer = { ok: false, code: "add-refused", rows: [{ path: "/w/web", code: "path-missing" }] };
  await h.c.act("add-picked");
  assert.match(h.said.at(-1), /^Знайдено:/);
});

test("рядок відмовлено: нічого не додано, його позначку знято разом зі скілами, інші лишились", async () => {
  const h = await open();
  h.c.act("tick", "s:1");
  h.answer = { ok: false, code: "add-refused", rows: [{ path: "/w/old", code: "path-missing" }] };
  await h.c.act("add-picked");
  assert.equal(h.find().busy, false);
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
  assert.deepEqual(h.find().refused, { "f:1": "path-missing" });
  assert.match(h.painted.main, /Теки нема/);
  assert.equal(h.focused.at(-1), "#ctx-f1");
});

test("відмова всього запиту (межа, немає зв'язку): сказано в розділі, вибір лишається", async () => {
  const h = await open();
  h.answer = fail("too-many");
  await h.c.act("add-picked");
  assert.deepEqual([h.find().busy, h.sel()], [false, ["f:0", "s:0"]]);
  assert.match(h.painted.alerts, /Не більше 10/);
});

test("«×» останнього скіла веде фокус на «Знайти контекст», а не в нікуди", async () => {
  const h = harness({ data: { ...DATA, skills: [{ name: "a", from: "user", found: true }] } });
  await h.c.load();
  h.answer = DATA;
  await h.c.act("skill-remove", "0");
  assert.equal(h.focused.at(-1), S("find"));
});

test("у «нічого не знайдено» «Додати теку» відкриває поле шляху", async () => {
  const h = harness();
  h.found = { ...FOUND, folders: [], skills: [], pipeline: null };
  await h.c.load();
  await h.c.act("find");
  await h.c.act("folder-open");
  assert.equal(h.find(), null);
  assert.match(h.painted.main, /id="ctx-path"/);
  assert.equal(h.focused.at(-1), "#ctx-path");
});

test("там само «Додати скіл» відкриває перелік скілів, і кнопка під ним є", async () => {
  const h = harness();
  h.found = { ...FOUND, folders: [], skills: [], pipeline: null };
  await h.c.load();
  await h.c.act("find");
  await h.c.act("pick-open");
  assert.equal(h.find(), null);
  assert.equal(h.c.view().picker.open, true);
  assert.match(h.painted.main, /data-v="pick-open"/);
});

test("відмовлений скіл названий у своєму рядку й знятий", async () => {
  const h = await open();
  h.c.act("tick", "s:1");
  h.answer = { ok: false, code: "add-refused", rows: [{ name: "e2e", from: "/w/old", code: "bad-skill" }] };
  await h.c.act("add-picked");
  assert.deepEqual(h.sel(), ["f:0", "f:1", "s:0"]);
  assert.deepEqual(h.find().refused, { "s:1": "bad-skill" });
  assert.match(h.painted.main, /ctx-err/);
  assert.equal(h.focused.at(-1), "#ctx-s1");
});

test("понад межу скілів: сказано про скіли, а лічильники перечитано", async () => {
  const h = await open();
  h.answer = fail("too-many-skills");
  h.data = { ...DATA, skills: Array.from({ length: 20 }, (_, i) => ({ name: `k${i}`, from: "user", found: true })) };
  await h.c.act("add-picked");
  assert.match(h.painted.alerts, /Не більше 20 скілів/);
  assert.equal(h.c.view().data.skills.length, 20);
  assert.match(h.painted.main, /21 \/ 20/, "20 уже є й один відмічений");
  assert.equal(h.find().state, "done");
});

const leaveAndReturn = async (h) => { h.space = "q"; await h.c.load(); h.space = "p"; await h.c.load(); };
const addThenLeave = async (answer) => {
  const h = await open();
  const g = gate();
  h.answer = g.p.then(answer);
  const run = h.c.act("add-picked");
  await leaveAndReturn(h);
  g.open();
  await run;
  return h;
};

test("пішли з простору й повернулись, поки йшло додавання: відповідь лягає на стан, що на екрані", async () => {
  const folders = [{ path: "/w/web", name: "web", short: "~/web", state: "ok", claudeMd: true, skills: 1, tokens: 1000 }];
  const h = await addThenLeave(() => ({ ...DATA, rev: 1, folders }));
  assert.deepEqual(h.c.view().data.folders.map((f) => f.path), ["/w/web"]);
});

test("відмова додавання після повернення в простір не губиться", async () => {
  const thrown = await addThenLeave(() => { throw fail("too-many"); });
  assert.equal(thrown.c.view().err?.code, "too-many");
  const rows = await addThenLeave(() => ({ ok: false, code: "add-refused", rows: [{ path: "/w/web", code: "path-missing" }] }));
  assert.equal(rows.c.view().err?.code, "add-refused");
});

test("«too-many» після повернення в простір, поки стан ще читається: незбережені інструкції лишаються на екрані", async () => {
  const h = await open();
  const g = gate(), slow = gate();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  h.answer = g.p.then(() => { throw fail("too-many"); });
  const run = h.c.act("add-picked");
  h.space = "q";
  await h.c.load();
  h.kv["deai.ctxDraft.p"] = JSON.stringify({ text: "набране й не збережене", base: "#" });
  h.space = "p";
  h.slowRead = slow.p;
  const back = h.c.load();
  g.open();
  await tick();
  slow.open();
  h.slowRead = null;
  await back;
  await run;
  await tick();
  assert.equal(h.c.view().draft, "набране й не збережене");
});

const esc = (h, v) => h.c.key({ key: "Escape", target: { id: "", dataset: { th: "ctx", v } } });

test("Escape скасовує пошук і знайдене; фокус вертається на «Знайти контекст»", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  assert.equal(esc(h, "find-cancel"), true);
  g.open();
  await running;
  assert.equal(h.find(), null);
  assert.equal(h.focused.at(-1), S("find"));
  await h.c.act("find");
  assert.equal(esc(h, "tick"), true);
  assert.equal(h.find(), null);
});

test("Escape не з пошуку, без пошуку й поки додаємо — нічого не скасовує", async () => {
  const h = await open();
  assert.equal(h.c.key({ key: "Escape", target: { id: "ctx-notes", dataset: {} } }), false);
  assert.equal(h.find().state, "done");
  const g = gate();
  h.answer = g.p.then(() => DATA);
  const run = h.c.act("add-picked");
  assert.equal(esc(h, "tick"), true);
  h.c.act("find-cancel");
  assert.equal(h.find()?.busy, true, "зміна вже в дорозі");
  g.open();
  await run;
  assert.equal(esc(h, "find"), false);
});

test("пошук, що не вдався вже після «Скасувати» чи в іншому просторі, нічого не показує", async () => {
  for (const leave of [(h) => h.c.act("find-cancel"), async (h) => { h.space = "q"; await h.c.load(); }]) {
    const h = harness();
    await h.c.load();
    const g = gate();
    h.held = g.p;
    h.breakFind = true;
    const running = h.c.act("find");
    await leave(h);
    h.painted = {};
    const before = h.focused.length;
    g.open();
    await running;
    assert.deepEqual([h.find(), h.painted, h.focused.length], [null, {}, before]);
  }
});

test("пошук закінчився, коли людина в іншому розділі: ні малювання, ні фокуса", async () => {
  const h = harness();
  await h.c.load();
  const g = gate();
  h.held = g.p;
  const running = h.c.act("find");
  h.sec = false;
  const before = h.focused.length;
  g.open();
  await running;
  assert.equal(h.focused.length, before);
});

test("перемальовка після чужої зміни лишає позначки, як їх поставила людина", async () => {
  const h = await open();
  h.c.act("tick", "f:0");
  h.c.act("tick", "f:1");
  h.data = { ...DATA, rev: 5, folders: [{ path: "/w/z", name: "z", short: "~/z", state: "ok", claudeMd: true, skills: 0, tokens: 1 }] };
  await h.c.load();
  assert.deepEqual(h.sel(), ["f:1", "s:0"]);
  assert.match(h.painted.main ?? h.painted.full, /id="ctx-f1"[^>]* checked/);
});

test("після помилки додавання фокус на «Додати вибране»; хто пише інструкції, того не чіпаємо", async () => {
  const h = await open();
  h.answer = fail("too-many");
  await h.c.act("add-picked");
  assert.equal(h.focused.at(-1), S("add-picked"));
  h.answer = { ok: false, code: "add-refused", rows: [{ path: "/w/gone", code: "path-missing" }] };
  await h.c.act("add-picked");
  assert.equal(h.focused.at(-1), S("add-picked"), "рядка з відмови в переліку нема");
  for (const answer of [fail("too-many"), { ok: false, code: "add-refused", rows: [{ path: "/w/web", code: "path-missing" }] }, null]) {
    const w = await open();
    w.answer = answer;
    w.typing = true;
    const before = w.focused.length;
    await w.c.act("add-picked");
    assert.equal(w.focused.length, before);
  }
});

test("пошук під час відкритого поля шляху: «Скасувати» не лишає поля з минулого", async () => {
  const h = harness({ data: { ...DATA, skills: [{ name: "a", from: "user", found: true }] } });
  await h.c.load();
  await h.c.act("folder-open");
  await h.c.act("find");
  h.c.act("find-cancel");
  assert.equal(h.c.view().adding.open, false);
});

test("клік по рядку перемикає позначку й веде фокус на неї", async () => {
  const h = await open();
  h.c.act("row", "f:1");
  assert.deepEqual(h.sel(), ["f:0", "f:1", "s:0"]);
  assert.equal(h.focused.at(-1), "#ctx-f1");
  h.c.act("row", "s:0");
  assert.deepEqual(h.sel(), ["f:0", "f:1"]);
  assert.equal(h.focused.at(-1), "#ctx-s0");
});

test("виділення тексту в рядку не перемикає; виділене деінде чи зняте виділення не заважає", async () => {
  const h = await open();
  for (const picked of [{ isCollapsed: false, anchorNode: "in f:1", focusNode: "out" }, { isCollapsed: false, anchorNode: "out", focusNode: "in f:1" }]) {
    h.selection = picked;
    h.c.act("row", "f:1");
    assert.deepEqual(h.sel(), ["f:0", "s:0"]);
  }
  h.selection = { isCollapsed: false, anchorNode: "out", focusNode: "out" };
  h.c.act("row", "f:1");
  h.selection = { isCollapsed: true, anchorNode: "in f:1", focusNode: "in f:1" };
  h.c.act("row", "f:1");
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
});

test("рядок без місця й рядок під час додавання на клік не відповідають", async () => {
  const nine = { ...DATA, folders: Array.from({ length: 9 }, (_, i) => ({ path: `/w/h${i}`, name: `h${i}`, short: "~", state: "ok", claudeMd: true, skills: 0, tokens: 1 })) };
  const h = await open({ data: nine });
  const before = h.focused.length;
  h.c.act("row", "f:1");
  assert.deepEqual([h.sel(), h.focused.length], [["f:0", "s:0"], before]);
  const b = await open();
  const g = gate();
  b.answer = g.p.then(() => DATA);
  const run = b.c.act("add-picked");
  b.c.act("row", "f:1");
  assert.deepEqual(b.sel(), ["f:0", "s:0"]);
  g.open();
  await run;
});

const HELD_WEB = { path: "/w/web", name: "web", short: "~/web", state: "ok", claudeMd: true, skills: 1, tokens: 1000 };

test("контекст змінили в іншому вікні: те, що вже в ньому, зникає з переліку, з лічильника й із запиту", async () => {
  const h = await open();
  h.data = { ...DATA, rev: 2, folders: [HELD_WEB], pipeline: null, skills: [] };
  await h.c.load();
  assert.deepEqual(h.sel(), ["s:0"]);
  assert.doesNotMatch(h.painted.main, /id="ctx-f0"/);
  assert.match(h.painted.main, /id="ctx-f1"/);
  assert.match(h.painted.main, /Знайдено.*1 тека · 2 скіли/s);
  assert.match(h.painted.main, /Додати вибране · 1/);
  assert.match(h.painted.main, /data-ctx="sum"><\/span>/, "вага вже доданої теки не рахується");
  await h.c.act("add-picked");
  assert.deepEqual([h.posts[0].folders, h.posts[0].skills.map((k) => k.name)], [[], ["dev-pipeline"]]);
});

test("вже доданий скіл і зайнятий пайплайн у запит не йдуть", async () => {
  const h = await open();
  h.data = { ...DATA, rev: 2, skills: [{ name: "dev-pipeline", from: "user", found: true }], pipeline: { name: "dev-pipeline", from: "user" } };
  await h.c.load();
  assert.deepEqual(h.sel(), ["f:0"]);
  assert.doesNotMatch(h.painted.main, /id="ctx-s0"/);
  await h.c.act("add-picked");
  assert.deepEqual([h.posts[0].skills, h.posts[0].pipeline], [[], null]);
});

test("скіл теки, яку вже додано, відмічається сам, без її рядка", async () => {
  const h = await open();
  h.data = { ...DATA, rev: 2, folders: [{ ...HELD_WEB, path: "/w/old", name: "old" }] };
  await h.c.load();
  h.c.act("tick", "s:1");
  assert.deepEqual(h.sel(), ["f:0", "s:0", "s:1"]);
});

test("знайдене, яке вже все в контексті, — «нічого нового»", async () => {
  const h = await open();
  h.data = { ...DATA, rev: 2, folders: [HELD_WEB, { ...HELD_WEB, path: "/w/old", name: "old" }],
    skills: [{ name: "dev-pipeline", from: "user", found: true }, { name: "e2e", from: "/w/old", found: true }] };
  await h.c.load();
  assert.match(h.painted.main, /Нових тек із CLAUDE\.md чи скілами не знайдено/);
  assert.match(h.said.at(-1), /Нових тек/);
});

test("стан пошуку оголошується в одному й тому самому вузлі: шукаю, нічого, не вдалося, знайдено", async () => {
  const h = harness();
  h.found = { ...FOUND, folders: [], skills: [], pipeline: null };
  await h.c.load();
  await h.c.act("find");
  assert.equal(h.said[0], "Шукаю контекст");
  assert.match(h.said.at(-1), /^Тек із CLAUDE\.md чи скілами не знайдено/);
  h.breakFind = true;
  await h.c.act("find");
  assert.equal(h.said.at(-1), "Не вдалося прочитати");
  h.breakFind = false;
  h.found = FOUND;
  await h.c.act("find");
  assert.match(h.said.at(-1), /^Знайдено/);
  h.c.act("find-cancel");
  assert.equal(h.said.at(-1), "");
});

test("сервер не дочекався `.claude.json` — це збій із «Повторити», а не «нічого»", async () => {
  const h = harness();
  h.found = { ok: false, code: "find-timeout" };
  await h.c.load();
  await h.c.act("find");
  assert.equal(h.find().state, "failed");
  assert.match(h.painted.main, /Не вдалося прочитати/);
});

test("скілу, для якого нема місця, не відмітити", async () => {
  const full = { ...DATA, skills: Array.from({ length: 19 }, (_, i) => ({ name: `k${i}`, from: "user", found: true })) };
  const h = await open({ data: full });
  h.c.act("tick", "s:1");
  assert.deepEqual(h.sel(), ["f:0", "s:0"]);
});

test("відмовлений рядок, відмічений знову, свою позначку відмови втрачає", async () => {
  const h = await open();
  h.answer = { ok: false, code: "add-refused", rows: [{ path: "/w/web", code: "path-missing" }] };
  await h.c.act("add-picked");
  assert.deepEqual(h.find().refused, { "f:0": "path-missing" });
  h.c.act("tick", "f:0");
  assert.deepEqual([h.find().refused, h.sel()], [{}, ["f:0", "s:0"]]);
  assert.doesNotMatch(h.painted.rows, /ctx-err/);
});

test("скіл теки, що вже в контексті, відмічається й на ліміті тек", async () => {
  const folders = [{ ...HELD_WEB, path: "/w/old", name: "old" }, ...Array.from({ length: 9 }, (_, i) => ({ ...HELD_WEB, path: `/w/x${i}`, name: `x${i}` }))];
  const h = harness();
  h.data = { ...DATA, folders };
  h.found = { ...FOUND, folders: FOUND.folders.map((f) => ({ ...f, tick: false })) };
  await h.c.load();
  await h.c.act("find");
  h.sel = () => [...h.find().sel].sort();
  assert.deepEqual(h.sel(), ["s:0"]);
  h.c.act("tick", "s:1");
  assert.deepEqual(h.sel(), ["s:0", "s:1"]);
});

test("фокус після пошуку — на першому рядку, який можна відмітити; нема такого — на «Скасувати»", async () => {
  const full = (folders, skills) => ({ ...DATA, folders: Array.from({ length: folders }, (_, i) => ({ ...HELD_WEB, path: `/w/x${i}`, name: `x${i}` })),
    skills: Array.from({ length: skills }, (_, i) => ({ name: `k${i}`, from: "user", found: true })) });
  for (const [data, want] of [[full(10, 0), "#ctx-s0"], [full(10, 20), S("find-cancel")]]) {
    const h = harness();
    h.data = data;
    h.found = { ...FOUND, folders: FOUND.folders.map((f) => ({ ...f, tick: false })), skills: FOUND.skills.filter((k) => k.from !== "/w/old").map((k) => ({ ...k, tick: false })) };
    await h.c.load();
    await h.c.act("find");
    assert.equal(h.focused.at(-1), want);
  }
});

test("після збою чи «нічого» фокус не йде на «Скасувати»: на «Повторити» чи «Шукати ще раз»", async () => {
  for (const found of [{ ok: false, code: "find-timeout" }, { ...FOUND, folders: [], skills: [], pipeline: null }]) {
    const h = harness();
    h.data = { ...DATA, folders: [HELD_WEB] };
    h.found = found;
    await h.c.load();
    await h.c.act("find");
    assert.equal(h.focused.at(-1), S("find"));
  }
});

test("відмова прийшла, коли людина вже пише інструкції чи пішла в інший розділ: ні фокуса, ні прокрутки", async () => {
  const run = async (leave) => {
    const h = await open();
    h.answer = { ok: false, code: "add-refused", rows: [{ path: "/w/web", code: "path-missing" }] };
    leave(h);
    const before = h.focused.length;
    await h.c.act("add-picked");
    return [h.focused.length - before, h.scrolled];
  };
  assert.deepEqual(await run(() => {}), [1, 1]);
  assert.deepEqual(await run((h) => { h.typing = true; }), [0, 0]);
  assert.deepEqual(await run((h) => { h.sec = false; }), [0, 0]);
});

test("пайплайн уже позначено іншим скілом — знайдений скіл додається, а позначку не переносить", async () => {
  const h = await open({ data: { ...DATA, pipeline: { name: "other", from: "user" } } });
  await h.c.act("add-picked");
  assert.deepEqual([h.posts[0].skills.map((k) => k.name), h.posts[0].pipeline], [["dev-pipeline"], null]);
});
