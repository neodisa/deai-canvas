/**
 * Проводка «Коментарі + команда» (0.27.0, Б2) у `app/app.js`, яку юніти моделей не бачать (`app.js` не імпортується в
 * Node). Чисті правила — `comment-news.js`, `comments-model.js`, `comments-view.js`; тут — що `app.js` ними користується
 * саме так, як задумано. Поведінку наживо (клік → картка, тост, число) покриває `tests/live/comments-panel.test.mjs`
 * і сценарії адресата (T12).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}
/** Рядок дії `BAR_ACTIONS` за ключем. */
const act = (key) => {
  const m = new RegExp(`^  ${key}: .*$`, "m").exec(src);
  assert.ok(m, `у BAR_ACTIONS нема ${key}`);
  return m[0];
};

test("Т-В20b: фільтра панелі нема (cmtfilter, setCmtFilter, dc-cmt-filter); є cmtrow і cmtsearch, а cmtkeep — навмисно без обробника", () => {
  assert.doesNotMatch(src, /cmtfilter|setCmtFilter|dc-cmt-filter|cmtFilter/, "решти вкладок фільтра в оболонці не лишилось");
  assert.match(act("cmtrow"), /cmtrow: \(id\) =>/);
  assert.match(act("cmtsearch"), /cmtsearch: \(\) => \{/);
  assert.doesNotMatch(src, /^  cmtkeep: /m, "cmtkeep — no-op: найближчий [data-act] лишає рядок як є");
});

test("тост новин: «Показати» відкриває «Коментарі» й вибирає рядок цього коментаря (без вкладок)", () => {
  const body = fn("newsToast");
  assert.doesNotMatch(body, /setCmtFilter|cmtFilter/);
  /* поведінка: виконуємо `run` із підставленими залежностями */
  const calls = [];
  const notice = (id, text, actions) => { notice.run = actions[0].run; };
  const mk = new Function("notice", "t", "dropNotice", "setCommentsOpen", "paintComments", "showComment", "state",
    `let cmtQuery = "x"; let cmtSearching = true; let cmtSel = null; function newsToast(came) ${body}\nnewsToast([{ id: "x", author: "a" }]); return () => { state.sel = cmtSel; state.q = cmtQuery; state.s = cmtSearching; };`);
  const state = {};
  const fin = mk(notice, (k) => k, () => {}, () => calls.push("open"), () => {}, (id) => calls.push(["show", id]), state);
  notice.run(); fin();
  assert.deepEqual(calls, ["open", ["show", "x"]]);
  assert.equal(state.sel, "x", "рядок вибрано");
  assert.equal(state.q, "", "пошук міг сховати рядок — скинуто");
  assert.equal(state.s, false);
});

test("«Огляд»: аудиторія «Агент» має підказку під чипом, як і «Коментарі» (0.42: іконки agent / comment)", () => {
  assert.match(src, /\{ id: 'local', label: t\('audChipLocal'\), icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR, private: true \}/);
  assert.match(src, /\{ id: 'project', label: t\('audChipTeam'\), icon: 'comment', note: t\('audChipTeamNote'\) \}/);
});

test("cmtassign / cmtunassign ставлять і знімають доручення Claude через setMeta", () => {
  assert.match(act("cmtassign"), /setMeta\?\.\(id, \{ assignee: 'claude' \}\)/);
  assert.match(act("cmtunassign"), /setMeta\?\.\(id, \{ assignee: null \}\)/);
});

test("readTeamDown: лише непорожній РЯДОК із store.teamDown, решта — null (поведінка)", () => {
  const body = fn("readTeamDown");
  // eslint-disable-next-line no-new-func
  const readTeamDown = new Function(`function readTeamDown(L) ${body}\nreturn readTeamDown;`)();
  assert.equal(readTeamDown({ store: { teamDown: "module-error" } }), "module-error");
  for (const bad of [{ store: { teamDown: 1 } }, { store: { teamDown: true } }, { store: { teamDown: {} } }, { store: { teamDown: "" } },
    { store: { teamDown: null } }, { store: {} }, {}, null, undefined]) {
    assert.equal(readTeamDown(bad), null, JSON.stringify(bad));
  }
  const thrower = { get store() { throw new Error("чужий документ"); } };
  assert.equal(readTeamDown(thrower), null, "доступ до чужої рамки не мусить кидати");
});

test("«нові»: при відкритій панелі тост не показується; число острівця й дерева скидаються", () => {
  const body = fn("cmtNewsUpdate");
  const open = body.indexOf("if (cmtOpen) {");
  assert.ok(open > 0);
  const branch = body.slice(open, body.indexOf("\n  }\n", open));
  assert.match(branch, /return;/, "гілка відкритої панелі виходить до тосту");
  assert.doesNotMatch(branch, /newsToast/);
  assert.match(branch, /cmtNewsN = 0; cmtNewsPages = \{\};/);
  assert.ok(body.indexOf("newsToast(came)") > open + branch.length, "тост — лише після гілки відкритої панелі");
  assert.match(body, /const came = arrived\(cmtPrevIds, fresh\);/, "лише те, що зʼявилось у знімку ПІД ЧАС сесії");
  assert.match(body, /const seen = cmtSeenSet\(news\);/, "перший погляд — усе наявне бачене (база в cmtSeenSet)");
  assert.match(fn("cmtSeenSet"), /main = baseline\(news\);/);
});

test("відкриття панелі посуває маркер «бачив» ОДРАЗУ й складає розділ «нових»", () => {
  const body = fn("setCommentsOpen");
  assert.match(body, /fresh\.forEach\(\(c\) => cmtFresh\.add\(c\.id\)\);/);
  assert.match(body, /if \(fresh\.length\) cmtMarkSeen\(fresh\.map\(\(c\) => c\.id\)\);/);
  assert.match(body, /const seen = cmtSnap && Array\.isArray\(cmtSnap\.comments\) \? cmtSeenSet\(news\) : new Set\(\);/, "та сама база, що в cmtNewsUpdate: без маркера старе не стає «Новим»");
  assert.match(body, /dropNotice\('cmt-news'\);/);
  assert.match(body, /if \(!on\) \{[^}]*cmtFresh\.clear\(\);/, "закриття чистить «нові» цього відкриття");
  assert.match(body, /cmtRefreshLocal\(\);/, "свіжість локальних піни на відкритті");
});

test("панель, острівець і дерево отримують дані «нових»; «Огляд» — комбінований, адресат без памʼяті (0.42)", () => {
  assert.match(fn("paintComments"), /teamDown: cmtTeamDown,\s+rows: true, searching: cmtSearching \|\| cmtQuery !== ''[^\n]*\n[^\n]*\n\s+fresh: cmtFresh/);
  assert.match(fn("paintIsland"), /commentsNew: cmtNewsN/);
  assert.match(src, /news: cmtNewsPages\[p\.id\] \|\| 0,/);
  assert.doesNotMatch(src, /defaultAudience|onAudiencePick|CMT_AUD_KEY|dc-cmt-aud/, "0.42: памʼяті адресата нема — щоразу «Агент»");
});

test("знімок коментатора веде «нові»: ready, change і перемикання виду кличуть cmtNewsUpdate", () => {
  const ev = fn("onCommentsEvent");
  assert.equal((ev.match(/cmtNewsUpdate\(\)/g) || []).length, 2, "ready і change");
  assert.match(fn("cmtViewSwitch"), /cmtNewsUpdate\(\);\s+paintComments\(\);/);
  assert.match(fn("cmtViewSwitch"), /cmtFresh\.clear\(\); cmtPrevIds = null;/);
  assert.match(fn("dropFrameCmt"), /cmtSnap = null; cmtTeamDown = null;/);
});

test("усі читання й записи localStorage у проводці коментарів — у try/catch", () => {
  for (const name of ["loadSeen", "saveSeen", "readTeamDown", "cmtRefreshLocal"]) {
    const m = new RegExp(`(?:function ${name}\\(|const ${name} = )[^\\n]*`).exec(src);
    assert.ok(m, name);
    assert.match(m[0], /try \{/, name);
  }
  assert.match(src, /const myName = \(\) => \{ try \{ return localStorage\.getItem\('comment-layer:user'\)/);
});

test("ревʼю T9: маркер «бачив» не пишеться, поки командного нема (впало чи не заведене)", () => {
  const body = fn("cmtNewsUpdate");
  assert.match(fn("cmtSeenSet"), /if \(!cmtTeamDown && !noTeamComments\(\)\) \{ main = baseline\(news\); saveSeen\(key, main\); \}/,
    "базова лінія зі знімка без команди порожня: усі колеги стали б «новими» при поверненні команди");
});

test("ревʼю T9: тост «нових» не переживає зміну задачі, виду чи рамки", () => {
  assert.match(fn("cmtNewsUpdate"), /cmtNewsTask = currentTaskId; cmtFresh\.clear\(\); cmtPrevIds = null; dropNotice\('cmt-news'\);/);
  assert.match(fn("cmtViewSwitch"), /cmtFresh\.clear\(\); cmtPrevIds = null; (?:pinNews = new Set\(\); )?dropNotice\('cmt-news'\);/);
  assert.match(fn("dropFrameCmt"), /cmtFresh\.clear\(\); cmtPrevIds = null; (?:pinNews = new Set\(\); )?dropNotice\('cmt-news'\);/);
});

test("ревʼю T9: оновлення на focus працює й без команди — refreshLocal, інакше refresh (поведінка)", () => {
  const line = /^const cmtRefreshLocal = .*$/m.exec(src);
  assert.ok(line, "нема cmtRefreshLocal");
  const make = (store, homeOpen = false) => new Function("cmtLayer", "homeOpen", `${line[0]}\nreturn cmtRefreshLocal;`)(() => ({ store }), homeOpen);
  const calls = [];
  make({ refreshLocal() { calls.push(["local", this]); } , refresh() { calls.push(["full"]); } })();
  assert.deepEqual(calls.map((c) => c[0]), ["local"], "комбіноване: лише локальні");
  const plain = { refresh() { calls.push(["plain", this]); } };
  make(plain)();
  assert.equal(calls[1][0], "plain", "локальний адаптер без refreshLocal: кличе refresh");
  assert.equal(calls[1][1], plain, "this = сховище");
  assert.doesNotThrow(() => make(undefined)());
  // Під екраном «Задачі» макет схований — тиша (вихід з екрана однаково перезавантажує рамку).
  make({ refreshLocal() { calls.push(["home"]); }, refresh() { calls.push(["home-full"]); } }, true)();
  assert.equal(calls.length, 2, "під «Задачами» focus не кличе сховище");
});

test("відмова читання на focus тиха: відхилення refresh не летить у кільце помилок", async () => {
  const line = /^const cmtRefreshLocal = .*$/m.exec(src);
  const loose = [];
  const note = (e) => loose.push(e);
  process.on("unhandledRejection", note);
  try {
    for (const store of [{ refresh: () => Promise.reject(new Error("local read failed")) },
                         { refreshLocal: () => Promise.reject(new Error("local read failed")) }]) {
      new Function("cmtLayer", "homeOpen", `${line[0]}\nreturn cmtRefreshLocal;`)(() => ({ store }), false)();
    }
    await new Promise((r) => setTimeout(r, 20));
  } finally { process.off("unhandledRejection", note); }
  assert.deepEqual(loose, []);
});

/* --- Числа на вкладках (Б2, Task 10) --- */
function pollHarness({ tabs, current = "T0", space = "s1", visible = true, replies = {}, seenStore = {}, clock = { t: 1e6 }, onApi } ) {
  const calls = []; const saved = [];
  /* Фальшивий годинник таймерів: tick(ms) проганяє заплановане (debounce примусових опитів). */
  const timers = new Map(); let tid = 0;
  const fake = { setTimeout: (cb, ms) => { timers.set(++tid, { cb, at: clock.t + ms }); return tid; }, clearTimeout: (id) => { timers.delete(id); } };
  const tick = async (ms) => {
    clock.t += ms;
    for (const [id, t] of [...timers]) if (t.at <= clock.t) { timers.delete(id); t.cb(); }
    await new Promise((r) => setTimeout(r, 5));
  };
  const spaceBox = { id: space };
  const env = {
    Date: { now: () => clock.t },
    setTimeout: fake.setTimeout, clearTimeout: fake.clearTimeout,
    document: { visibilityState: visible ? "visible" : "hidden" },
    tabs, currentTaskId: current,
    spaceNow: () => ({ id: spaceBox.id }),
    api: async (p) => { calls.push(p); if (onApi) onApi(spaceBox); const r = replies[decodeURIComponent(p.split("task=")[1])]; if (r instanceof Error) throw r; return r; },
    seenKey: (s, t) => `${s}:${t}`,
    replySeenKey: (s, t) => `dc-seen-r:${s}:${t}`,
    loadSeen: (k) => seenStore[k] ?? null,
    saveSeen: (k, v) => { saved.push(k); seenStore[k] = v; },
    baseline: (items) => new Set(items.map((c) => c.id)),
    countNew: (items, seen) => items.filter((c) => !seen.has(c.id)).length,
    myName: () => "me",
    paintTabs: () => {},
    tabNews: {},
  };
  const body = fn("pollTabNews");
  const names = Object.keys(env);
  // eslint-disable-next-line no-new-func
  const sbody = fn("saveTabs");
  const f = new Function(...names, "TABS_KEY", "writeTabs", "localStorage", "let newsBusy = false, newsAgain = false, newsSetKey = null, newsLastAt = 0, newsSoonTimer = null;\nconst NEWS_SOON_MS = 1500;\n"
    + `async function pollTabNews(force = false) ${body}\nfunction saveTabs() ${sbody}\nfunction pollTabNewsSoon() ${fn("pollTabNewsSoon")}\n`
    + "return { run: pollTabNews, save: saveTabs, soon: pollTabNewsSoon, news: () => tabNews };")(...names.map((n) => env[n]), "k", () => "", { setItem() {} });
  return { f, calls, saved, seenStore, clock, spaceBox, tick, replies };
}
const items3 = [{ id: "a" }, { id: "b" }];
test("pollTabNews: активна вкладка і вкладки інших просторів не опитуються", async () => {
  const h = pollHarness({ tabs: [{ id: "T0", space: "s1" }, { id: "T1", space: "s1" }, { id: "T2", space: "s2" }, { id: "T3" }],
    replies: { T1: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]) } });
  await h.f.run();
  assert.deepEqual(h.calls, ["/api/comment-news?task=T1"]);
  assert.deepEqual(h.f.news(), { T1: 1 });
});
test("pollTabNews: рахує нові інших вкладок, пише маркер лише з supported:true; збій/unsupported — ні числа, ні маркера", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }, { id: "T2", space: "s1" }, { id: "T3", space: "s1" }, { id: "T4", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: items3 }, T2: { supported: false, items: [] }, T3: new Error("down"), T4: { supported: true, team: true, items: "x" } },
    seenStore: { "s1:T1": new Set(["a"]) } });
  await h.f.run();
  assert.deepEqual(h.f.news(), { T1: 1 });
  assert.deepEqual(h.saved, [], "маркер уже був у T1; решта не мусить його отримати");
  const h2 = pollHarness({ tabs: [{ id: "T1", space: "s1" }, { id: "T2", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: items3 }, T2: { supported: false, items: [] } } });
  await h2.f.run();
  assert.deepEqual(h2.saved, ["s1:T1"], "перша відповідь supported:true — основа без числа; unsupported — без запису");
  assert.deepEqual(h2.f.news(), {});
});
const withReplies = [{ id: "t1" }, { id: "r1", parent: "p" }, { id: "r2", parent: "p" }];
test("pollTabNews 0.35: «бачене» — обʼєднання головного маркера й маркера відповідей (`dc-seen-r:`), як у виду", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: withReplies } },
    seenStore: { "s1:T1": new Set(["t1"]), "dc-seen-r:s1:T1": new Set(["r1", "r2"]) } });
  await h.f.run();
  assert.deepEqual(h.f.news(), {}, "відповіді, побачені у виді й записані в `dc-seen-r:`, на вкладці не «нові»");
  const h2 = pollHarness({ tabs: [{ id: "T1", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: withReplies } },
    seenStore: { "s1:T1": new Set(["t1"]), "dc-seen-r:s1:T1": new Set(["r1"]) } });
  await h2.f.run();
  assert.deepEqual(h2.f.news(), { T1: 1 }, "r2 ще не бачено ніким — одна нова відповідь");
});
test("pollTabNews 0.35: є лише маркер відповідей (вид без команди) — основа без відповідей, нова відповідь не губиться", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: withReplies } },
    seenStore: { "dc-seen-r:s1:T1": new Set(["r1"]) } });
  await h.f.run();
  assert.deepEqual(h.f.news(), { T1: 1 }, "r2 прийшла після останнього погляду — лишається новою, а не поглинається основою");
  assert.deepEqual([...h.seenStore["s1:T1"]], ["t1"], "головний маркер — основа лише командних (без `parent`)");
});
test("pollTabNews 0.35: відповідь без `team` (проєкт без команди, зламаний модуль) ніколи не пише ГОЛОВНИЙ маркер `dc-seen:`", async () => {
  const local = [{ id: "r1", parent: "p" }, { id: "r2", parent: "p" }];
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }], replies: { T1: { supported: true, team: false, items: local } } });
  await h.f.run();
  assert.deepEqual(h.saved, ["dc-seen-r:s1:T1"], "основа — у маркері відповідей, не в головному");
  assert.equal(h.seenStore["s1:T1"], undefined, "`dc-seen:` не створено");
  assert.deepEqual([...h.seenStore["dc-seen-r:s1:T1"]], ["r1", "r2"]);
  assert.deepEqual(h.f.news(), {}, "перший погляд — усе існуюче бачене");
  /* наступний опит: нова відповідь рахується, маркери не міняються */
  h.replies.T1 = { supported: true, team: false, items: [...local, { id: "r3", parent: "p" }] };
  h.clock.t += 31000;
  await h.f.run();
  assert.deepEqual(h.f.news(), { T1: 1 });
  assert.equal(h.seenStore["s1:T1"], undefined, "головний маркер і далі не заданий");
  assert.deepEqual(h.saved, ["dc-seen-r:s1:T1"], "жодного нового запису");
});
test("pollTabNews 0.35: team:false не змінює вже наявний головний маркер, а лічить за обʼєднанням", async () => {
  const main = new Set(["t1"]);
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }],
    replies: { T1: { supported: true, team: false, items: [{ id: "t1" }, { id: "r1", parent: "p" }] } },
    seenStore: { "s1:T1": main } });
  await h.f.run();
  assert.deepEqual(h.saved, [], "ні головний, ні маркер відповідей не пишуться, коли головний уже є");
  assert.deepEqual([...h.seenStore["s1:T1"]], ["t1"]);
  assert.deepEqual(h.f.news(), { T1: 1 });
});
test("pollTabNews: supported:true з error (команда впала) — ні числа, ні маркера (інакше після одужання усе «нове»)", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }], replies: { T1: { supported: true, team: true, items: [], error: "x" } } });
  await h.f.run();
  assert.deepEqual(h.f.news(), {});
  assert.deepEqual(h.saved, []);
});
test("опит: незмінний склад вкладок — один опит; зміна складу — опит і в межах 30 с", async () => {
  const tabs = [{ id: "T1", space: "s1" }];
  const h = pollHarness({ tabs, replies: { T1: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]) } });
  h.f.save(); h.f.save(); h.f.save();
  await h.tick(1600);
  assert.equal(h.calls.length, 1, "три saveTabs без зміни складу — один запит на вкладку");
  tabs.push({ id: "T2", space: "s1" });
  h.f.save();
  await h.tick(1600);
  assert.equal(h.calls.length, 3, "новий склад — новий опит одразу, хоч і 30 с не минуло (T1 + T1,T2)");
});
test("опит: 5 примусових за секунду — один раунд після вікна, по запиту на іншу вкладку", async () => {
  const h = pollHarness({ tabs: [{ id: "T0", space: "s1" }, { id: "T1", space: "s1" }, { id: "T2", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: items3 }, T2: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]), "s1:T2": new Set(["a"]) } });
  for (let i = 0; i < 5; i++) { h.f.soon(); await h.tick(200); }
  assert.equal(h.calls.length, 0, "у межах вікна (хвостовий debounce) запитів нема");
  await h.tick(1600);
  assert.equal(h.calls.length, 2, "один раунд: по одному запиту на T1 і T2");
  await h.tick(5000);
  assert.equal(h.calls.length, 2, "більше нічого не викликано");
});
test("опит: примусовий під час зайнятого раунду — один додатковий після нього, а не купа", async () => {
  const h = pollHarness({ tabs: [{ id: "T0", space: "s1" }, { id: "T1", space: "s1" }],
    replies: { T1: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]) } });
  const first = h.f.run(true);           // раунд ще йде (await api)
  h.f.soon(); h.f.soon(); h.f.soon();
  await first;
  await h.tick(1600);
  assert.equal(h.calls.length, 2, "перший раунд + один повтор від злитих примусових");
});
test("опит: без force — не частіше разу на 30 с", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }], replies: { T1: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]) } });
  await h.f.run();
  h.clock.t += 29000; await h.f.run();
  assert.equal(h.calls.length, 1, "focus/таймер у межах 30 с — без запитів");
  h.clock.t += 2000; await h.f.run();
  assert.equal(h.calls.length, 2, "після 30 с — опитує");
  await h.f.run(true);
  assert.equal(h.calls.length, 3, "force ігнорує поріг");
});
test("опит: простір перемкнули посеред опиту — старі числа не малюються", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }], replies: { T1: { supported: true, team: true, items: items3 } }, seenStore: { "s1:T1": new Set(["a"]) },
    onApi: (box) => { box.id = "s2"; } });
  await h.f.run();
  assert.deepEqual(h.f.news(), {}, "sp зняли на старті, на кінці простір інший — присвоєння немає");
});
test("pollTabNews: приховане вікно — жодного запиту", async () => {
  const h = pollHarness({ tabs: [{ id: "T1", space: "s1" }], visible: false, replies: { T1: { supported: true, team: true, items: items3 } } });
  await h.f.run();
  assert.deepEqual(h.calls, []);
});
test("проводка: paintTabs передає news і гасить число активної; saveTabs і focus опитують", () => {
  assert.match(fn("paintTabs"), /news: newsHere/);
  assert.match(fn("paintTabs"), /delete tabNews\[currentTaskId\]/);
  assert.match(fn("saveTabs"), /pollTabNewsSoon\(\)/);
  assert.match(fn("paintTabs"), /pollTabNewsSoon\(\)/, "зміна активної задачі/простору — примусовий опит");
  assert.match(fn("paintTabs"), /\(x\.space \?\? null\) === spNow/, "числа лише вкладок поточного простору");
  assert.match(src, /window\.addEventListener\('focus', \(\) => \{ pollTabNews\(\); \}\);/);
  assert.match(src, /setInterval\(pollTabNews, NEWS_EVERY_MS\)/);
});

test("кошик у картці (етап В): cmtdel питає, cmtdelyes видаляє з confirmed, cmtdelno знімає; Esc і клік повз знімають питання", () => {
  assert.match(act("cmtdel"), /cmtDelAsk = id; paintComments\(\);/);
  assert.equal(/removeComment/.test(act("cmtdel")), false, "кошик сам нічого не видаляє");
  assert.match(act("cmtdelyes"), /if \(cmtDelAsk !== id\) return;/);
  assert.match(act("cmtdelyes"), /removeComment\(id, \{ confirmed: true \}\)/);
  assert.match(act("cmtdelno"), /cmtdelno: \(\) => closeDelAsk\(true\),/);
  assert.match(src, /function closeDelAsk\(refocus\) \{\s*const id = cmtDelAsk;\s*cmtDelAsk = null;\s*paintComments\(\);\s*if \(refocus && id\) \{[\s\S]*?\.cmt-row\[data-cid="\$\{CSS\.escape\(id\)\}"\]`\)\?\.focus\(\);\s*cmtEl\.querySelector\(`\[data-act="cmtdel"\]\[data-val="\$\{CSS\.escape\(id\)\}"\]`\)\?\.focus\(\);/, "після «Скасувати»/Esc фокус — на кошику тієї картки (спершу рядок: дії видно лише над ним, Т-В20b)");
  assert.match(src, /window\.addEventListener\('blur', \(\) => setTimeout\(\(\) => \{\s*if \(cmtDelAsk && document\.activeElement\?\.tagName === 'IFRAME'\) \{ cmtDelAsk = null; paintComments\(\); \}/, "клік у макет знімає питання");
  assert.match(src, /act\.closest\('\.cmt-acts--cfm'\)/, "перемальовка панелі повертає фокус на кнопку питання");
  assert.match(src, /if \(cmtFree && cmtOpen && cmtDelAsk && ev\.key === 'Escape'\) \{ ev\.preventDefault\(\); closeDelAsk\(true\); return; \}/);
  assert.match(src, /if \(cmtDelAsk && !ev\.target\.closest\?\.\('\.cmt-acts--cfm'\)\) \{ cmtDelAsk = null; paintComments\(\); \}/);
  assert.match(src, /editingId: cmtEditing, delAsk: cmtDelAsk,/);
});

/* --- Відповіді в картці (0.35, Task 7b) --- */
test("відповіді: усі 10 дій у BAR_ACTIONS (кожна в окремому рядку), виклики шару — у try", () => {
  for (const k of ["cmtthread", "cmtreply", "cmtreplysend", "cmtreplycancel", "cmtredit", "cmtreditsave", "cmtreditcancel", "cmtrdel", "cmtrdelyes", "cmtrdelno"]) act(k);
  assert.match(act("cmtreplysend"), /cmtreplysend: \(id\) => \{$/);
  for (const [k, call] of [["cmtreplysend", "reply\\("], ["cmtreditsave", "editReply\\("], ["cmtrdelyes", "removeReply\\("]]) {
    const m = new RegExp(`^  ${k}: [\\s\\S]*?\\n  \\},$`, "m").exec(src);
    assert.ok(m, k);
    assert.match(m[0], new RegExp(`try \\{[^\\n]*${call}[^\\n]*\\} catch \\(e\\) \\{\\}`), `${k}: виклик шару в try`);
  }
});

test("readRepliesDown: лише непорожній РЯДОК із store.repliesDown, решта й чужий документ — null; усередині try", () => {
  const body = fn("readRepliesDown");
  assert.match(body, /try \{/);
  const readRepliesDown = new Function(`function readRepliesDown(L) ${body}\nreturn readRepliesDown;`)();
  assert.equal(readRepliesDown({ store: { repliesDown: "no-replies-schema" } }), "no-replies-schema");
  for (const bad of [{ store: { repliesDown: 1 } }, { store: { repliesDown: "" } }, { store: {} }, null, undefined]) assert.equal(readRepliesDown(bad), null);
  assert.equal(readRepliesDown({ get store() { throw new Error("чужий документ"); } }), null);
});

/** repliesOff + права + смуга з підставленими залежностями. */
function repliesKit({ team = true, down = null, supports = true, teamDown = null, me = "Я", snap, ready = true }) {
  const L = { store: { repliesDown: down, supportsReplies: (a) => (a === "local" ? true : supports) } };
  const lines = ["parentOfReply", "repliesWritable", "isOwnReply", "canDeleteReply"].map((n) => new RegExp(`^const ${n} = .*$`, "m").exec(src)[0]).join("\n");
  const whole = (n) => { const i = src.indexOf(`function ${n}(`); return src.slice(i, src.indexOf("{", i)) + fn(n); };
  const code = `function storeIsReady() { return ready; }\n${["readRepliesDown", "readSupportsReplies", "repliesOff", "repliesBanner"].map(whole).join("\n")}\n${lines}\nreturn { repliesOff, repliesBanner: () => repliesBanner(cmtLayer()), isOwnReply, canDeleteReply };`;
  return new Function("t", "audOf", "cmtLayer", "noTeamComments", "cmtTeamDown", "cmtSnap", "myName", "ready", code)(
    (k) => k, (c) => (c && c._aud === "project" ? "project" : "local"), () => L, () => !team, teamDown, snap, () => me, ready);
}
const cm = (id, aud, replies) => ({ id, _aud: aud, status: "open", replies });
const R = { mine: { id: "r1", author: "Я", text: "x" }, other: { id: "r2", author: "Хтось", text: "y" }, agent: { id: "r3", author: "Я", agent: true, text: "z" } };

test("repliesOff: локальний — null; командний — непорожній рядок при repliesDown чи supportsReplies('project') === false; інакше null", () => {
  const snap = { comments: [] };
  const loc = cm("l", "local", []), tm = cm("t", "project", []);
  assert.equal(repliesKit({ down: "no-replies-schema", snap }).repliesOff(loc), null, "локальний завжди можна");
  assert.equal(repliesKit({ snap }).repliesOff(tm), null);
  assert.equal(repliesKit({ down: "no-replies-schema", snap }).repliesOff(tm), "cmtRepliesOff");
  assert.equal(repliesKit({ supports: false, snap }).repliesOff(tm), "cmtRepliesOff", "модуль без відповідей: адаптер мовчки відкине — ховаємо поле");
});

test("смуга відповідей: no-replies-schema / інша причина / модуль без підтримки; нема команди чи вона впала — без смуги", () => {
  const snap = { comments: [] };
  assert.equal(repliesKit({ down: "no-replies-schema", snap }).repliesBanner(), "cmtRepliesNoSchema");
  assert.equal(repliesKit({ down: "rls denied", snap }).repliesBanner(), "rls denied");
  assert.equal(repliesKit({ supports: false, snap }).repliesBanner(), "cmtRepliesNoModule");
  assert.equal(repliesKit({ snap }).repliesBanner(), null);
  assert.equal(repliesKit({ team: false, supports: false, snap }).repliesBanner(), null, "команди нема");
  assert.equal(repliesKit({ teamDown: "x", supports: false, snap }).repliesBanner(), null, "команда впала — є смуга teamDown");
});

test("права на відповіді: змінити — лише свою людську; видалити — будь-яку; при repliesOff батька обидві кнопки зникають", () => {
  const tm = cm("t", "project", [R.mine, R.other, R.agent]), loc = cm("l", "local", [{ ...R.mine, id: "r9" }]);
  const snap = { comments: [tm, loc] };
  const ok = repliesKit({ snap });
  assert.deepEqual([R.mine, R.other, R.agent].map(ok.isOwnReply), [true, false, false], "змінити — лише свою, не агента");
  assert.deepEqual([R.mine, R.other, R.agent].map(ok.canDeleteReply), [true, true, true]);
  const off = repliesKit({ down: "no-replies-schema", snap });
  assert.deepEqual([R.mine, R.other, R.agent].map(off.isOwnReply), [false, false, false], "чужа відповідь під вимкненими відповідями не редагується");
  assert.deepEqual([R.mine, R.other, R.agent].map(off.canDeleteReply), [false, false, false], "видалення б «вдалось» і не дійшло до сервера");
  assert.equal(off.isOwnReply({ ...R.mine, id: "r9" }), true, "локальний коментар лишається редагованим");
  assert.equal(off.canDeleteReply({ id: "r9" }), true);
  assert.equal(repliesKit({ me: "", snap }).isOwnReply(R.mine), false, "без імені «своїх» нема");
});

test("новини з відповідями: cmtNewsUpdate і setCommentsOpen беруть newsItems, не teamOf; «бачив» ведуть і відповіді (вони в newsItems)", () => {
  assert.match(fn("cmtNewsUpdate"), /const news = newsItems\(all\);/);
  assert.match(fn("setCommentsOpen"), /newsItems\(cmtSnap\?\.comments\)/);
  assert.doesNotMatch(src, /teamOf\(/);
  assert.match(fn("cmtNewsUpdate"), /cmtPrevIds = snapIds\(all\);/, "id відповідей у попередньому знімку: стара відповідь не «зʼявляється» щоразу");
  assert.match(fn("newsToast"), /replyNewsToast\(came\[came\.length - 1\]\)/);
  assert.match(fn("replyNewsToast"), /t\('cmtReplyToast', r\.author \|\| '—', par \? par\.n : '—'\)/);
  assert.match(fn("replyNewsToast"), /cmtThreads\.add\(r\.parent\)/);
  assert.match(fn("replyNewsToast"), /cmtQuery = '';/, "пошук міг сховати батька (live 31)");
  assert.match(fn("replyNewsToast"), /par && par\.scope === 'earlier'\) cmtExpanded\.earlier = true;/, "батько в «З попередніх ітерацій» (у «Нове» картка видима й так — це запас)");
  /* Поле відповіді — поле ДС (спека пінів 4); його проводку тримає `tests/comment-pins-wiring.test.mjs`. Тут — що лишилось від 0.35. */
  const arm = fn("armReply");
  assert.doesNotMatch(arm, /paintComments/, "перемальовка в armReply губить каретку");
  const fi = /cmtEl\.addEventListener\('focusin'[\s\S]*?\n\}\);/.exec(src)[0];
  assert.match(fi, /armReply\(f\.dataset\.replyFor\)/);
  assert.match(fi, /if \(cmtRestoringFocus\) return;/, "фокус, повернутий перемальовкою, не мусить знову розгортати поле (Esc)");
  assert.match(src, /cmtRestoringFocus = true;[^\n]*\n\s*try \{ el\?\.focus\(\); \} finally \{ cmtRestoringFocus = false; \}/, "прапор довкола focus() у paintComments");
  assert.doesNotMatch(src, /cmt-rta|cmt-rbox|armReplyBox/, "старе поле відповіді лишилось лише в превʼю (ext-comments.js)");
});

test("«не підтримує відповідей» — невідомо, поки store.ready не виконано: ні смуги, ні прихованого поля (поведінка справжніх storeIsReady/readSupportsReplies)", async () => {
  const code = `const cmtStoreReady = new WeakMap(); let paints = 0; const paintComments = () => { paints += 1; };
    function storeIsReady${/function storeIsReady(\([^)]*\))/.exec(src)[1]} ${fn("storeIsReady")}
    function readSupportsReplies${/function readSupportsReplies(\([^)]*\))/.exec(src)[1]} ${fn("readSupportsReplies")}
    return { read: readSupportsReplies, paints: () => paints };`;
  const kit = new Function(code)();
  let done; const store = { ready: new Promise((r) => { done = r; }), supportsReplies: () => false };
  const L = { store };
  assert.equal(kit.read(L), null, "до готовності — невідомо, а не «false»");
  assert.equal(kit.read(L), null);
  done();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(kit.read(L), false, "після готовності — справжня відповідь");
  assert.equal(kit.paints(), 1, "готовність перемальовує панель");
  const rejected = { ready: Promise.reject(new Error("x")), supportsReplies: () => true };
  kit.read({ store: rejected });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(kit.read({ store: rejected }), true, "відмова ready — теж «готово» (падіння команди має свою смугу)");
  assert.equal(kit.read({ store: {} }), null, "не комбіноване сховище — невідомо");
});

test("права перевіряються й у діях, а не лише в розмітці: cmtreply, cmtredit, cmtrdel, cmtrdelyes", () => {
  assert.match(act("cmtredit"), /if \(!isOwnReply\(replyOf\(\.\.\.splitReplyKey\(key\)\)\)\) return;/);
  assert.match(act("cmtrdel"), /if \(!canDeleteReply\(replyOf\(\.\.\.splitReplyKey\(key\)\)\)\) return;/);
  const m = /^  cmtreply: [\s\S]*?\n  \},$/m.exec(src)[0];
  assert.match(m, /c\.status !== 'open' \|\| repliesOff\(c\) != null\) return;/);
  const y = /^  cmtrdelyes: [\s\S]*?\n  \},$/m.exec(src)[0];
  assert.match(y, /if \(!canDeleteReply\(replyOf\(cid, rid\)\)\) \{ paintComments\(\); return; \}/);
  assert.ok(y.indexOf("canDeleteReply") < y.indexOf("removeReply"), "право — до виклику шару");
});

test("маркер відповідей без команди: окремий ключ dc-seen-r, база й запис ТІЛЬКИ відповідей, isNew бачить обʼєднання (поведінка cmtSeenSet/cmtMarkSeen)", () => {
  const code = `${["loadSeen", "saveSeen", "cmtSeenSet", "cmtMarkSeen"].map((n) => `function ${n}${/function \w+(\([^)]*\))/.exec(src.slice(src.indexOf(`function ${n}(`)))[1]} ${fn(n)}`).join("\n")}
    ${/^const cmtReplySeenKey = .*$/m.exec(src)[0]}
    ${/^const cmtSeenKey = .*$/m.exec(src)[0]}
    return { cmtSeenSet, cmtMarkSeen };`;
  const store = new Map();
  const mk = (team) => new Function("localStorage", "readSeen", "writeSeen", "baseline", "markSeen", "seenKey", "replySeenKey", "spaceNow", "currentTaskId", "cmtTeamDown", "noTeamComments", code)(
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    (raw) => (raw ? new Set(JSON.parse(raw)) : null), (set) => JSON.stringify([...set]),
    (items) => new Set(items.map((c) => c.id)), (seen, ids) => new Set([...(seen || []), ...ids]),
    (sp, t) => `dc-seen:${sp || "-"}:${t}`, (sp, t) => `dc-seen-r:${sp || "-"}:${t}`, () => ({ id: "s" }), "T1", team ? null : "down", () => !team);
  const old = { id: "r-old", parent: "c1" }, comm = { id: "c-col" };
  /* без команди: головний маркер НЕ пишеться, маркер відповідей — з базою лише відповідей */
  const k = mk(false);
  const seen = k.cmtSeenSet([comm, old]);
  assert.equal(store.has("dc-seen:s:T1"), false, "головний маркер записано без команди — залив би «Нове» при поверненні команди");
  assert.deepEqual([...JSON.parse(store.get("dc-seen-r:s:T1"))], ["r-old"], "база маркера відповідей — лише відповіді");
  assert.equal(seen.has("r-old"), true);
  /* нова відповідь — не в обʼєднанні (тобто isNew), доки її не позначили */
  assert.equal(k.cmtSeenSet([comm, old, { id: "r-new", parent: "c1" }]).has("r-new"), false);
  k.cmtMarkSeen(["r-new"]);
  assert.equal(store.has("dc-seen:s:T1"), false, "markSeen без команди не створює головного маркера");
  assert.equal(k.cmtSeenSet([old]).has("r-new"), true, "позначена відповідь — бачена");
  /* команда жива: як було — база всього в головному маркері */
  store.clear();
  mk(true).cmtSeenSet([comm, old]);
  assert.deepEqual([...JSON.parse(store.get("dc-seen:s:T1"))].sort(), ["c-col", "r-old"]);
});

test("усі «Показати» (панель і обидва тости новин) ідуть через showComment, а не прямо у focus", () => {
  for (const name of ["newsToast", "replyNewsToast"]) {
    const body = fn(name);
    assert.match(body, /showComment\(/, `${name}: showComment`);
    assert.doesNotMatch(body, /cmtLayer\(\)\?\.focus\(/, `${name}: прямий focus повертає мовчазний no-op`);
  }
  assert.match(src, /cmtrow: \(id\) =>[^]*?showComment\(id\)/);   // Т-В20b: «Показати» — клік по рядку (`cmtrow`); `cmtshow` рядковий вигляд не малює
  assert.doesNotMatch(src, /\bcmtshow:/, 'мертвий обробник cmtshow лишився');
});

/* ===== Т-В10a: поверхня коментатора `cmtSurface()` і спільний `commentsHost` (рефакторинг без зміни поведінки) ===== */
const line1 = (re, what) => { const m = re.exec(src); assert.ok(m, `у app.js нема ${what}`); return m[0]; };

test("surfaceOfSrc: 'canvas' (Огляд) → 'overview', інші джерела — як є; cmtSurface віддає 'flow' лише на полотні «Флоу»", () => {
  const surfaceOfSrc = new Function(`${line1(/^const surfaceOfSrc = .*$/m, "surfaceOfSrc")}\nreturn surfaceOfSrc;`)();
  assert.equal(surfaceOfSrc("canvas"), "overview");
  assert.equal(surfaceOfSrc("frame"), "frame");
  assert.equal(surfaceOfSrc("flow"), "flow");
  const mk = (mode, canvasView) => new Function("mode", "canvasView", `${line1(/^const cmtSurface = .*$/m, "cmtSurface")}\nreturn cmtSurface;`)(mode, canvasView);
  assert.equal(mk("single", "grid")(), "frame");
  assert.equal(mk("single", "flow")(), "frame");
  assert.equal(mk("canvas", "grid")(), "overview");
  assert.equal(mk("canvas", "flow")(), "flow", "Т-В10b: «Флоу» має власного коментатора `flc`");
});

test("onCommentsEvent: подія НЕ поточної поверхні ігнорується (знімок панелі — знімок того шару, що на екрані)", () => {
  const body = fn("onCommentsEvent");
  const surfaceOfSrc = new Function(`${line1(/^const surfaceOfSrc = .*$/m, "surfaceOfSrc")}\nreturn surfaceOfSrc;`)();
  const run = (surface, srcName, m) => {
    const calls = [];
    const st = { cmtSnap: "old", cmtOpen: false };
    const mkRun = new Function("st", "cmtSurface", "surfaceOfSrc", "frameCmtReady", "cmtLayer", "readTeamDown", "cmtNewsUpdate", "paintComments", "cmtPendingApply", "flowCmtApply",
      "setCommentsOpen", "closeAgent", "closeHistory", "cmtReplyReset", "aimReqOnReady", "aimReqSet", "cmtKeep",
      `let cmtSnap = st.cmtSnap, cmtOpen = st.cmtOpen, cmtSel = null, cmtEditing = null, cmtDraft = null, cmtDelAsk = null, cmtTeamDown = null, aimReq = null;
       function onCommentsEvent(src, m) ${body}
       return (s, mm) => { onCommentsEvent(s, mm); return { cmtSnap, cmtSel }; };`);
    const f = mkRun(st, () => surface, surfaceOfSrc, true, () => null, () => null, () => calls.push("news"), () => calls.push("paint"), () => calls.push("apply"), () => calls.push("flowApply"),
      () => calls.push("open"), () => {}, () => {}, () => {}, () => {}, () => {}, () => {});
    return { ...f(srcName, m), calls };
  };
  const snap = { comments: [] };
  /* «Огляд» на екрані: подія рамки не перемальовує панель і не чіпає знімок */
  let r = run("overview", "frame", { ev: "change", snapshot: snap });
  assert.deepEqual([r.cmtSnap, r.calls], ["old", []]);
  r = run("overview", "frame", { ev: "select", id: "x" });
  assert.deepEqual([r.cmtSel, r.calls], [null, []]);
  /* «Макет» на екрані: подія полотна ігнорується */
  r = run("frame", "canvas", { ev: "change", snapshot: snap });
  assert.deepEqual([r.cmtSnap, r.calls], ["old", []]);
  /* свої події — працюють як і раніше */
  r = run("overview", "canvas", { ev: "change", snapshot: snap });
  assert.deepEqual([r.cmtSnap, r.calls], [snap, ["news", "paint", "flowApply"]], "не рамка → відкладений показ «Флоу» (його сам перевіряє `flowCmtApply`: поверхня, задача, флоу)");
  r = run("frame", "frame", { ev: "change", snapshot: snap });
  assert.deepEqual([r.cmtSnap, r.calls], [snap, ["news", "paint", "apply"]]);
  /* Т-В10b: «Флоу» — третя поверхня. Події «Огляду» й рамки у «Флоу» ігноруються (знімок панелі — лише `flc.layer`), події «Флоу» — лише на ній самій. */
  for (const other of ["canvas", "frame"]) {
    r = run("flow", other, { ev: "change", snapshot: snap });
    assert.deepEqual([r.cmtSnap, r.calls], ["old", []], `«Флоу» на екрані: подія ${other} ігнорується`);
    r = run("flow", other, { ev: "select", id: "x" });
    assert.deepEqual([r.cmtSel, r.calls], [null, []], `«Флоу» на екрані: вибір з ${other} ігнорується`);
  }
  for (const surface of ["overview", "frame"]) {
    r = run(surface, "flow", { ev: "change", snapshot: snap });
    assert.deepEqual([r.cmtSnap, r.calls], ["old", []], `${surface} на екрані: подія «Флоу» ігнорується`);
  }
  r = run("flow", "flow", { ev: "change", snapshot: snap });
  assert.deepEqual([r.cmtSnap, r.calls], [snap, ["news", "paint", "flowApply"]], "своя подія «Флоу» працює (без cmtPendingApply — це лише для рамки)");
  /* Т-В10-fix: шар «Флоу» готовий ПІСЛЯ `render` — відкладений показ чекав саме `ready` (шар у живому тесті не відтворити: він створюється раз на вхід у «Флоу») */
  r = run("flow", "flow", { ev: "ready" });
  assert.deepEqual(r.calls, ["news", "paint", "flowApply"], "`ready` «Флоу» доводить відкладений показ");
  r = run("frame", "frame", { ev: "ready" });
  assert.deepEqual(r.calls, ["news", "paint", "apply"], "`ready` рамки — як було (`cmtPendingApply`)");
});

test("cmtLayer, cmtViewSwitch і всі коментарні місця питають поверхню, а не `mode`", () => {
  assert.match(fn("cmtLayer"), /s === 'overview'\) return ovc\.layer/);
  assert.match(fn("cmtLayer"), /s === 'flow'\) return flc\?\.layer \|\| null;/, "«Флоу»: знімок і дії панелі — лише `flc.layer`, ніколи `ovc.layer`");
  assert.doesNotMatch(fn("cmtLayer"), /\bmode\b/);
  for (const name of ["cmtViewSwitch", "dropFrameCmt", "onCommentsEvent", "cmtDown", "showComment"]) {
    assert.match(fn(name), /cmtSurface\(\)|surfaceOfSrc\(/, `${name}: поверхня`);
    assert.doesNotMatch(fn(name), /mode === 'canvas'|mode !== 'canvas'/, `${name}: прямий тест mode`);
  }
  assert.match(fn("paintComments"), /cmtSurface\(\) === 'overview'\) ovc\.remeasure\(\)/);
  assert.match(src, /let cmtView = null;/);
  assert.match(fn("cmtViewSwitch"), /cmtView === surface/, "перемикач виду порівнює поверхню");
});

test("commentsHost(src, extra): спільні колбеки полотна в одному місці; ovc бере їх звідти", () => {
  const body = fn("commentsHost");
  assert.match(src, /host: commentsHost\('canvas'\),/, "ovc: спільний хост, src = 'canvas'");
  assert.equal(src.match(/commentsHost\('flow', \{/g).length, 1, "flc: спільний хост, src = 'flow'; відступи й Enter — через `extra`");
  assert.match(src, /commentsHost\('flow', \{ bottomInset: \(\) => islandInsetOver\(flowRootEl\.getBoundingClientRect\(\)\), enterSends: true \}\)/, "низ — від `#flow-root`, Enter надсилає");
  assert.equal(src.match(/rightInset: \(\) =>/g).length, 1, "rightInset — лише в commentsHost");
  const ev = [];
  const mk = new Function("cmtOpen", "cmtEl", "agentOpen", "agentEl", "islandInsetOver", "canvasEl", "onCommentsEvent", "queueMicrotask", "window", "cmtGestureOk", "cmtStartAud",
    `function commentsHost(src, extra) ${body}\nreturn commentsHost;`);
  const cmtEl = { hidden: false, getBoundingClientRect: () => ({ width: 320 }) };
  const canvasEl = { getBoundingClientRect: () => ({ top: 1 }) };
  const win = { __dcCmtTheme: () => "TH", __dcCmtLabels: () => "LB" };
  const h = (cmtOpen, extra, src = "canvas", agent = false) => mk(cmtOpen, cmtEl, agent, { hidden: false, getBoundingClientRect: () => ({ width: 280 }) }, (r) => `inset:${r.top}`, canvasEl, (s, m) => ev.push([s, m]), (fn2) => fn2(), win, (v) => `g:${v}`, () => "project")(src, extra);
  const host = h(true);
  assert.deepEqual(Object.keys(host).sort(), ["bottomInset", "enterSends", "gesture", "labels", "live", "onChange", "onMode", "onReady", "onSelect", "rightInset", "startAudience", "theme"].sort(),
    "0.42: без defaultAudience / onAudiencePick");
  assert.equal(host.gesture(), "g:overview", "0.42 (⌥ всюди): «Огляд» питає ворота жесту свого виду");
  assert.equal(h(true, undefined, "flow").gesture(), "g:flow", "«Флоу» — свого");
  assert.equal(host.live, true, "0.42: живий прототип — приціл на один коментар"); assert.equal(host.enterSends, true, "0.42: Enter надсилає");
  assert.equal(host.rightInset(), 320);
  assert.equal(h(false).rightInset(), 0, "панель закрита — відступу нема");
  assert.equal(h(false, undefined, "canvas", true).rightInset(), 280, "Т-В21: відкрита панель «Агент» теж не накриває форму піна");
  assert.equal(host.bottomInset(), "inset:1");
  assert.equal(host.theme(), "TH"); assert.equal(host.labels(), "LB");
  assert.equal(host.startAudience(), "project", "0.42: стартового адресата дає оболонка (правило від панелі)");
  host.onReady(); host.onChange({ comments: [] }); host.onSelect("c1"); host.onMode(1);
  assert.deepEqual(ev, [["canvas", { ev: "ready" }], ["canvas", { ev: "change", snapshot: { comments: [] } }], ["canvas", { ev: "select", id: "c1" }], ["canvas", { ev: "mode", on: true }]]);
  /* src підставляється в події; `extra` перекриває й доповнює (В10b: відступи від `#flow-root`) */
  ev.length = 0;
  const x = h(true, { rightInset: () => 7, enterSends: true }, "flow");
  assert.equal(x.rightInset(), 7); assert.equal(x.enterSends, true);
  x.onSelect("z");
  assert.deepEqual(ev, [["flow", { ev: "select", id: "z" }]]);
});

/* ===== Т-В10b: `flc` — коментатор полотна «Флоу» (життєвий цикл, кнопки, замок полотна) ===== */
test("whyCommentsFlow ніде нема: ні в app, ні в тестах; C у «Флоу» не має винятку", () => {
  const dir = new URL("../app/", import.meta.url);
  for (const f of ["app.js", "island.js", "shell-palette.js", "i18n.js"]) assert.doesNotMatch(readFileSync(new URL(f, dir), "utf8"), /whyCommentsFlow/, f);
  assert.doesNotMatch(act("comments"), /mode3\(\)/, "BAR_ACTIONS.comments без винятку для «Флоу»");
  assert.doesNotMatch(fn("applyMode"), /if \(cmtOpen\) setCommentsOpen\(false\)/, "вхід у «Флоу» не закриває панель коментарів");
});

test("applyMode: «Флоу» — flc.enter() ПІСЛЯ buildFlow; «Огляд» і «Макет» — flc?.leave(); flc лінивий; render лише на своїй поверхні", () => {
  const body = fn("applyMode");
  const flowBranch = body.slice(0, body.indexOf("flowRootEl.hidden = true;"));
  assert.ok(flowBranch.indexOf("buildFlow(") > 0 && flowBranch.indexOf("buildFlow(") < flowBranch.indexOf("ensureFlc().enter()"), "enter після buildFlow");
  assert.ok(flowBranch.indexOf("ovc.leave()") < flowBranch.indexOf("ensureFlc().enter()"), "ovc.leave() раніше за flc.enter()");
  assert.doesNotMatch(body, /setCommentMode|applyPinAud/, "0.42: applyMode прицілу не озброює — свіжий шар не озброєний, його стан повідомляє `ready`");
  assert.ok(body.slice(body.indexOf("flowRootEl.hidden = true;")).includes("flc?.leave();"), "поза «Флоу» flc вимкнено (одним рядком для «Огляду» й «Макета»)");
  const uses = src.split("\n").filter((l) => /ensureFlc\(\)/.test(l) && !/^\s*(\/\*|\*)/.test(l));
  assert.equal(uses.length, 2, "піднімається лише з applyMode (визначення + один виклик): ліниво, не при старті");
  assert.match(src, /^let flc = null;$/m, "до першого входу у «Флоу» шару нема");
  const f = fn("ensureFlc");
  assert.match(f, /view\.on\('render', \(\) => \{ if \(cmtSurface\(\) === 'flow'\) \{ flc\.rebuild\(\); flowCmtApply\(\); \} \}\);/, "render → rebuild (і довести відкладений показ, Т-В10c) лише на поверхні «Флоу»");
  assert.match(f, /view\.on\('camera', \(\) => flc\.tick\(\)\)/);
  assert.match(f, /onArmed: \(on\) => \{ if \(on\) view\.setLock\('comment'\); else if \(view\.kit\(\)\.locked\(\) === 'comment'\) view\.setLock\(null\); \}/, "режим коментування = замок полотна; знімаємо лише свій (T-В21)");
  assert.match(f, /head: 0, via: 'flow', bodySel: '\.fv-frame'/);
  assert.match(f, /new ResizeObserver\(\(\) => flc\.remeasure\(\)\)\.observe\(flowHostEl\)/);
  assert.match(fn("paintComments"), /cmtSurface\(\) === 'flow'\) flc\?\.remeasure\(\)/, "панель стискає `#flow-root` — перемірити");
  assert.match(fn("blankStage"), /flc\?\.leave\(\)/);
});

test("cmtViewSwitch: гілка «flow» бере знімок із flc.layer й знімає приціл (0.42), а не озброює шар", () => {
  const b = fn("cmtViewSwitch"), i = b.indexOf("surface === 'flow'");
  assert.ok(i > 0, "є гілка flow");
  const br = b.slice(i, b.indexOf("} else {", i));
  assert.match(br, /cmtLayer\(\)/);
  assert.doesNotMatch(br, /ovc\./, "ні знімок, ні шар «Огляду» у «Флоу» не потрібні");
  assert.doesNotMatch(br, /setCommentMode\(true\)|applyPinAud/, "0.42: перемикання виду шар не озброює");
  assert.match(b, /cmtAim = false; cmtAimAud = null; cmtTool = null;/, "0.42: приціл не переходить між видами");
});

/* ===== Т-В10c: «Показати» у «Флоу», дія «Коментар», панель за адресатом піна (DВ9) ===== */
test("DВ9: onCluster («Огляд» і «Флоу») і select вибирають панель через panelForPins/panelForPin; безумовного setCommentsOpen(true) нема", () => {
  assert.match(src, /import \{ commentItems, panelForPin, panelForPins, tunerItems \} from '\.\/agent-sources\.js';/);
  const f = fn("ensureFlc"), i = f.indexOf("onCluster:");
  assert.ok(i > 0, "є onCluster");
  assert.match(f.slice(i, f.indexOf("audiences:", i)), /onCluster: clusterPanel,/, "«Флоу»: спільне правило кластера");
  assert.match(src, /const ovc = overviewComments\(\{[\s\S]*?onCluster: clusterPanel,/, "«Огляд»: те саме правило, а не копія");
  const cl = fn("clusterPanel");
  assert.match(cl, /panelForPins\(pins\) === 'comments'\) setCommentsOpen\(true\); else openPinInAgent\(null\)/, "командний → «Коментарі», інакше «Агент»");
  assert.match(cl, /pinOnLayer\(x\) && cardsOfPin\(x, \[card\]\)/, "піни саме цієї картки, які шар малює");
  const ev = fn("onCommentsEvent"), j = ev.indexOf("m.ev === 'select'");
  const sel = ev.slice(j, ev.indexOf("m.ev === 'mode'"));
  assert.doesNotMatch(sel, /cmtSurface\(\) === 'flow'|!cmtOpen \? |&& !cmtOpen/, "DВ9 на всіх поверхнях і при відкритих «Коментарях»");
  assert.match(sel, /panelForPin\(selPin\) === 'agent'\) openPinInAgent\(`pin:\$\{cmtSel\}`\)/, "пін агента → «Агент» з карткою pin:<id>");
  assert.match(sel, /else if \(!cmtOpen\) setCommentsOpen\(true\); else paintComments\(\);/, "решта — як було");
  const op = fn("openPinInAgent");
  assert.match(op, /openAgent\(key \? \{ focus: key \} : \{\}\)/, "Т-В20: картка розгортається через openAgent({focus})");
  assert.match(fn("openAgent"), /agentUi\.open = focus/);
});

test("«Показати» у «Флоу»: відкрите полотно — cardsOfPin(framesAt(1)); поточний флоу (навіть ще вантажиться) — відкладений показ; інший — flowsShowing + openFlow; інакше «Макет» (поведінку тримають живі B/C/C2/D/E)", () => {
  assert.match(fn("showComment"), /if \(cmtSurface\(\) === 'flow'\) \{ showCommentInFlow\(id\); return; \}/, "поверхня «Флоу» не йде шляхом «Макета»");
  const b = fn("showCommentInFlow");
  assert.match(b, /flowRendered\(\) && cardsOfPin\(c, flowView\.kit\(\)\.framesAt\(1\)\)\.length\) \{ cmtLayer\(\)\?\.focus\(id\); return; \}/, "відкрите, ВЖЕ намальоване полотно (разом з __draft/__loose) вирішує кадр, не файл");
  assert.ok(b.indexOf("cardsOfPin(") < b.indexOf("flowsShowing("), "спершу відкрите полотно");
  assert.match(b, /hits\.find\(\(h\) => h\.flowId === flowId\)/, "хіт у ПОТОЧНОМУ флоу (живий `flowId`) не тікає");
  assert.match(b, /flowCmtPending = \{ id, flowId: hit\.flowId, ref: hit\.ref, unfolded: false, gen: taskSwitchGen, timer: setTimeout\(flowCmtDrop, 6000\) \};/);
  assert.match(b, /if \(other\) openFlow\(other\.flowId\); else flowCmtApply\(\);/);
  assert.match(b, /goToComment\(id, tg\)/, "поза будь-яким флоу — «Макет»");
  const ap = fn("flowCmtApply");
  assert.match(ap, /flowId !== p\.flowId \|\| !flowRendered\(\)\) return;/, "проміжна перемальовка чужого флоу показ не з'їдає");
  assert.match(ap, /p\.gen !== taskSwitchGen \|\| cmtSurface\(\) !== 'flow'\) \{ flowCmtDrop\(\)/);
  assert.match(ap, /flowView\.unfold\(p\.ref, true\)/, "кадра нема — розгортаємо вузол");
  assert.match(ap, /L\.focus\(p\.id\) === false\) return;/, "шар ще не готовий — показ не втрачається");
  assert.match(fn("applyMode"), /flc\?\.leave\(\);\s*flowCmtDrop\(\);/, "вийшли з «Флоу» — відкладений показ скинуто");
  assert.match(fn("flowRendered"), /flowView\.kit\(\)\.flow\(\)\?\.id === flowId/);
});

test("кластер «Флоу» (DВ9): у «хоч один командний» рахуються лише піни, які шар малює — відкриті й поточної ітерації (`pinOnLayer`); живий A", () => {
  const pinOnLayer = new Function(`${line1(/^const pinOnLayer = .*$/m, "pinOnLayer")}\nreturn pinOnLayer;`)();
  assert.equal(pinOnLayer({ status: "open", scope: "current" }), true);
  assert.equal(pinOnLayer({ status: "resolved", scope: "current" }), false, "вирішений на полотні не стоїть");
  assert.equal(pinOnLayer({ status: "open", scope: "earlier" }), false, "пін ранньої ітерації поза скоупом шару");
  assert.equal(pinOnLayer({ status: "open", scope: "other" }), false);
  assert.equal(pinOnLayer(null), false);
  assert.match(src, /filter\(\(x\) => pinOnLayer\(x\) && cardsOfPin\(x, \[card\]\)\.length\)/, "onCluster фільтрує за тим, що малює шар");
});

test("дія вузла «Коментар»: onComment кличе flowComment → кадр у центр, flc.composeAt (0.42: без панелі); тости nogeo/nocard/noelement", () => {
  assert.match(src, /onOpenFlow: \(id\) => openFlow\(id\),\s*onComment: \(ref\) => flowComment\(ref\),/);
  const b = fn("flowComment");
  assert.ok(b.indexOf("flowView?.focus(ref)") > 0 && b.indexOf("flowView?.focus(ref)") < b.indexOf("flc?.composeAt(ref)"), "кадр → форма");
  assert.doesNotMatch(b, /setCommentsOpen|armAsk|toggleAim|gArmed/, "0.42: дія вузла панелей не відкриває й прицілу не вмикає — адресат у полі");
  assert.match(b, /r === 'nogeo' \|\| r === 'nocard'\) toast\(t\('fpnNoGeo'\)\); else if \(r === 'noelement'\) toast\(t\('fpnNoElement'\)\)/);
});

test("flow-edit: дія comment — лише екрани й рядки станів з кадром, лише з onComment, після «Макет»; note лишається", () => {
  const fe = readFileSync(new URL("../app/flow-edit.js", import.meta.url), "utf8");
  assert.match(fe, /comment: \{ group: "nav", icon: "comment", key: "fpnComment" \}/);
  assert.match(fe, /note: \{ group: "text", icon: "cmt", key: "fxActNote" \}/, "нотатка ребра для агента — окрема дія");
  assert.match(fe, /d\.openable && d\.framed && \(d\.type === "state" \|\| d\.kind === "screen"\) && typeof dep\("onComment"\) === "function"/);
  assert.match(fe, /framed: n\.key != null/, "екран: кадр = ключ знімка (правило `hasFrame`)");
  assert.match(fe, /framed: st\.key != null/, "стан: кадр = ключ знімка");
  assert.match(fe, /acts\.splice\(at \+ 1, 0, "comment"\)/);
  assert.match(fe, /case "comment": dep\("onComment"\)\?\.\(sel\.id\); break;/);
});

test("i18n: fpnComment/fpnNoGeo/fpnNoElement — у UK і EN", () => {
  const i18n = readFileSync(new URL("../app/i18n.js", import.meta.url), "utf8");
  for (const k of ["fpnComment", "fpnNoGeo", "fpnNoElement"]) assert.equal((i18n.match(new RegExp(`^  ${k}: '`, "gm")) || []).length, 2, `${k}: UK + EN`);
});

test("0.42: підписи форми піна — один набір `cmtLabelsPins(t)`; адресат у полі, а не `pinAud`; «Надіслати» для обох (fgSendAgent не потрібен)", async () => {
  assert.match(src, /window\.__dcCmtLabels = \(\) => cmtLabelsPins\(t\);/);
  assert.doesNotMatch(src, /pinAud|fgSendAgent/, "підміни підпису за адресатом у застосунку нема: плейсхолдер за адресатом обирає коментатор");
  const { DICT } = await import("../app/i18n.js");
  assert.equal(DICT.uk.cmtFormSend, "Надіслати");
  assert.equal(DICT.en.cmtFormSend, "Post");
  assert.equal(DICT.uk.fgSendAgent, "Надіслати агенту", "ключ лишається в словнику (не використовується застосунком)");
  assert.equal(DICT.en.fgSendAgent, "Send to agent");
});

test("aria панелі історії: ставиться на старті й перевстановлюється при зміні мови (UI-06)", () => {
  const call = "histEl.setAttribute('aria-label', t('iterHistoryPal'))";
  assert.equal(src.split(call).length - 1, 2, "рівно два виклики: старт і switchLang");
  assert.ok(src.indexOf(call) > src.indexOf("const histEl = document.getElementById('hist-panel')"), "стартовий виклик — після оголошення histEl");
  assert.ok(fn("switchLang").includes(call), "switchLang не перекладає aria історії");
});
