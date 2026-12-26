import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { setLang } from "../app/i18n.js";
import { applyEvent, newChat, partsFor } from "../app/agent-chat-model.js";
import { chatHTML } from "../app/agent-views.js";
import { attachPictures, findAndFlash, flashElement, markPictures, pictureUrl } from "../app/turn-card.js";
import { createClient } from "../app/agent-client.js";

setLang("en");

const T = "t-000000000001", U = "t-000000000002";
const picture = (turn = T, n = 0, more = {}) => ({ type: "picture", task: "a b", turn, total: 1, before: `chg-${turn}-b.jpg`, after: `chg-${turn}-a${n}.jpg`, pins: 1, it: "v1", page: "main", box: { x: 0, y: 0, w: 320, h: 180 }, selector: "body > p:nth-of-type(1)", ...more });
function chat(...events) { const c = newChat(); for (const ev of events) applyEvent(c, ev); return c; }
const turn = (id) => [{ type: "user", text: "go", turn: id }, { type: "turn", phase: "start", id }, { type: "turn", phase: "end", id, results: {} }];
const kinds = (c) => c.rows.map((r) => r.kind);

test("картка стає під підсумком СВОГО ходу, хоч приходить після наступних", () => {
  const c = chat(...turn(T), ...turn(U), picture(T));
  assert.deepEqual(kinds(c), ["user", "turnEnd", "picture", "user", "turnEnd"]);
});

test("новіша картинка того ж ходу замінює попередню; без підсумку ходу картки нема", () => {
  const c = chat(...turn(T), picture(T, 0), picture(T, 1));
  assert.deepEqual(c.rows.filter((r) => r.kind === "picture").map((r) => r.after), [`chg-${T}-a1.jpg`]);
  assert.deepEqual(kinds(chat(...turn(T), picture(U))), ["user", "turnEnd"]);
  assert.ok(partsFor("picture").includes("chat"));
});

test("розмітка: назва, «Було / Стало» зі «Стало» першим, дві картинки, «Показати на макеті»", () => {
  const html = chatHTML(chat(...turn(T), picture()));
  assert.match(html, /class="agc-shot" data-turn="t-000000000001" data-it="v1" data-page="main" data-v="after" aria-label="What changed"/);
  assert.match(html, /data-agm-act="shot-zoom" data-turn="t-000000000001" aria-label="What changed: After · v1 \/ main"/);
  assert.match(html, /<span class="ds-badge ds-badge--sm" data-shot-off hidden>Not open<\/span>/);
  assert.match(html, /aria-checked="false"[^>]*data-value="before"[\s\S]*aria-checked="true"[^>]*data-value="after"/);
  assert.ok(html.includes(`src="/t/a%20b/api/local-shots/chg-${T}-b.jpg"`) && html.includes(`src="/t/a%20b/api/local-shots/chg-${T}-a0.jpg"`));
  assert.match(html, /data-agm-act="shot-zoom"/);
  assert.match(html, /data-agm-act="shot-show"[^>]*>[\s\S]*Show on the mockup/);
  assert.match(chatHTML(chat(...turn(T), picture(T, 0, { pins: 3, total: 3 }))), /What changed: all edits of the batch/);
  assert.doesNotMatch(chatHTML(chat(...turn(T), picture(T, 0, { pins: 2, total: 3 }))), /all edits of the batch/, "один пін поза кадром — не «усі»");
  setLang("uk");
  assert.match(chatHTML(chat(...turn(T), picture())), /Що змінилось[\s\S]*Було[\s\S]*Стало[\s\S]*Показати на макеті/);
  setLang("en");
});

test("чужа назва файла в журналі не стає адресою", () => {
  assert.equal(pictureUrl("a", "../x.jpg"), "");
  assert.equal(pictureUrl("a", "c-1.jpg"), "");
  assert.equal(pictureUrl("", `chg-${T}-b.jpg`), "");
  assert.doesNotMatch(chatHTML(chat(...turn(T), picture(T, 0, { before: "x\" onerror=\"1" }))), /agc-shot/);
});

test("після малювання: вибрана сторона переживає перемальовку; картинки без файла ховають картку", async () => {
  const handlers = [], picked = [];
  const img = { addEventListener: (_t, fn) => handlers.push(fn), getAttribute: () => "/t/a/api/local-shots/x.jpg" };
  const asked = [];
  const absent = async (url) => { asked.push(url); return true; };
  const card = { dataset: { turn: "t-00000000000f", v: "after" }, hidden: false, querySelector: () => ({}), querySelectorAll: () => [img, img] };
  const root = { querySelectorAll: () => [card] };
  const sides = new Map();
  let change;
  const attach = (_seg, { onChange }) => { change = onChange; return { select: (v) => { picked.push(v); onChange(v); } }; };
  attachPictures(root, sides, {}, attach, absent);
  assert.deepEqual([picked, card.dataset.v], [[], "after"]);
  change("before");
  assert.deepEqual([sides.get("t-00000000000f"), card.dataset.v], ["before", "before"]);
  card.dataset.v = "after";
  attachPictures(root, sides, {}, attach, absent);
  assert.deepEqual([picked, card.dataset.v], [["before"], "before"]);
  handlers[0]();
  assert.equal(card.hidden, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asked, ["/t/a/api/local-shots/x.jpg"]);
  assert.doesNotMatch(chatHTML(chat(...turn("t-00000000000f"), picture("t-00000000000f"))), /agc-shot/, "картку без файла більше не малюють");
});

test("кадр `picture` доходить до картки через СПРАВЖНІЙ клієнт: без імені в EVENT_TYPES браузер мовчки губить його", () => {
  const handlers = {};
  class ES { constructor() { this.readyState = 1; } addEventListener(type, fn) { handlers[type] = fn; } close() {} }
  const client = createClient({ fetchFn: async () => ({}), EventSourceCtor: ES, readToken: () => "t", doc: null });
  const c = chat(...turn(T));
  client.stream("a", "c1", (ev) => applyEvent(c, ev));
  assert.ok(handlers.picture, "слухача типу picture нема");
  handlers.picture({ data: JSON.stringify(picture()) });
  assert.deepEqual(kinds(c), ["user", "turnEnd", "picture"]);
});

test("«Показати на макеті» з іншої сторінки чи з «Огляду»: спершу перехід, тоді обведення; перегляд бере картинку задачі картки", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const fn = app.slice(app.indexOf("async function agmShot(el)"), app.indexOf("const CARD_ACTS"));
  const go = fn.indexOf("await navigating(() => goTo("), show = fn.indexOf("flashSelector(");
  assert.ok(go > 0 && go < show);
  assert.match(fn, /if \(mode === 'canvas' \|\| picked !== row\.it \|\| pickedPage !== row\.page \|\| stateToHash\(pickedState\) !== stateToHash\(state\)\) \{/);
  assert.match(fn, /const state = stateFromHash\(row\.state\);/);
  assert.match(fn, /st: stateToHash\(state\)/);
  assert.match(fn, /pictureUrl\(row\.task, side\)/);
  assert.match(fn, /if \(row\.selector\) flashSelector\(row\.selector, row\.it, row\.page, region\);\s*else region\(\);/);
  assert.match(fn, /const region = \(\) => \{ try \{ frame\.contentWindow\.scrollTo\(\{ top: Math\.max\(0, row\.box\.y - 24\), behavior: 'smooth' \}\);/, "ділянка: трохи вище за її верх, не на початок сторінки");
  const flash = app.slice(app.indexOf("function flashSelector("), app.indexOf("setInterval(pollAgentShow"));
  assert.match(flash, /findAndFlash\(sel, \{ doc: \(\) => frame\.contentDocument, here: \(\) => picked === it && pickedPage === page, flash: \(el\) => flashElement\(el, SHOW_OUTLINE\), missed \}\)/);
});

test("бейдж «Не відкрита» — коли на екрані інша сторінка; без кому показати картинку вона не кнопка", () => {
  const off = {}, pic = {};
  const card = { dataset: { it: "v1", page: "main" }, querySelector: (q) => (q === "[data-shot-off]" ? off : pic) };
  const root = { querySelectorAll: () => [card] };
  markPictures(root, { open: { it: "v1", page: "main" }, zoom: true });
  assert.deepEqual([off.hidden, pic.disabled], [true, false]);
  markPictures(root, { open: { it: "v1", page: "other" }, zoom: false });
  assert.deepEqual([off.hidden, pic.disabled], [false, true]);
  markPictures(root, {});
  assert.equal(off.hidden, false);
});

test("фокус на картці переживає перемальовку: ключ несе хід, і для «Було / Стало» теж; перегляд веде поверхня на екрані", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const key = app.slice(app.indexOf("function agmFocusKey()"), app.indexOf("function agmRefocus("));
  assert.match(key, /const shot = a\.closest\?\.\('\.agc-shot'\);/);
  assert.match(key, /\.agc-shot\[data-turn="\$\{q\(shot\.dataset\.turn\)\}"\]/);
  assert.match(app, /cmtLayer\(\)\?\._openLightbox\(pictureUrl\(row\.task, side\)\)/);
  assert.match(app, /setInterval\(agmShotMarks, STAMP_EVERY_MS\);/);
});

test("картинку забуто лише на 404: інший збій ховає картку до наступного малювання", async () => {
  const real = globalThis.fetch;
  const turnId = "t-00000000000a";
  const drawn = () => chatHTML(chat(...turn(turnId), picture(turnId))).includes("agc-shot");
  const fail = async (answer) => {
    const handlers = [], card = { dataset: { turn: turnId }, hidden: false, querySelector: () => ({}),
      querySelectorAll: () => [{ addEventListener: (_t, fn) => handlers.push(fn), getAttribute: () => "/x.jpg" }] };
    globalThis.fetch = answer;
    attachPictures({ querySelectorAll: () => [card] }, new Map(), {}, () => ({ select() {} }));
    handlers[0]();
    await new Promise((r) => setTimeout(r, 0));
    return [card.hidden, drawn()];
  };
  try {
    for (const answer of [async () => ({ status: 500, ok: false }), async () => ({ status: 200, ok: true }), async () => { throw new Error("net"); }]) {
      assert.deepEqual(await fail(answer), [true, true]);
    }
    assert.deepEqual(await fail(async () => ({ status: 404, ok: false })), [true, false]);
  } finally { globalThis.fetch = real; }
});

test("стилі картки: сховане лишається схованим, а вузька панель нічого не випускає за край", () => {
  const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8");
  assert.ok(css.includes(".agc-shot[hidden],.agc-shot [hidden]{display:none}"), "клас бейджа перебиває атрибут `hidden`");
  assert.match(css, /\.agc-shot\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.agc-shot__h\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.agc-shot__h>span:first-child\{flex:1 1 9em;min-width:0;overflow-wrap:anywhere\}/);
});

test("рамка картинки має пропорцію самої картинки, у межах 1.6–4.5; без придатного `box` — 2; обидві сторони в одній рамці", () => {
  const frame = (box) => chatHTML(chat(...turn(T), picture(T, 0, { box }))).match(/<button type="button" class="agc-shot__pic"[^>]*style="aspect-ratio:([^"]*)"[^>]*>(.*?)<\/button>/);
  for (const [box, want] of [[{ w: 1000, h: 100 }, "4.5"], [{ w: 100, h: 400 }, "1.6"], [{ w: 320, h: 180 }, "1.778"], [{ w: 600, h: 200 }, "3"],
    [undefined, "2"], [{}, "2"], [{ w: "320", h: 180 }, "2"], [{ w: 320, h: "180" }, "2"], [{ w: 0, h: 10 }, "2"], [{ w: 10, h: 0 }, "2"],
    [{ w: -10, h: 10 }, "2"], [{ w: 10, h: -10 }, "2"], [{ w: Infinity, h: 10 }, "2"], [{ w: 10, h: Infinity }, "2"], [{ w: '1" onclick="x', h: 1 }, "2"]]) {
    const got = frame(box);
    assert.equal(got?.[1], want, JSON.stringify(box) ?? "без box");
    assert.equal((got[2].match(/<img data-side=/g) || []).length, 2);
  }
});

/** Елемент макета й годинник, яким керує тест. */
function outlined() {
  const timers = new Map();
  let id = 0;
  const win = { setTimeout: (f) => { timers.set(++id, f); return id; }, clearTimeout: (t) => timers.delete(t) };
  const el = { style: { outline: "1px dotted red", outlineOffset: "0px" }, seen: 0, scrollIntoView() { this.seen += 1; } };
  return { el, win, fire: () => { for (const [k, f] of [...timers]) { timers.delete(k); f(); } }, pending: () => timers.size };
}

test("«Показати на макеті» двічі поспіль: одне відновлення на елемент, і повертається те, що було ДО першого обведення", () => {
  const x = outlined();
  flashElement(x.el, "3px solid gold", 2000, x.win);
  flashElement(x.el, "3px solid gold", 2000, x.win);
  assert.deepEqual([x.pending(), x.el.style.outline, x.el.style.outlineOffset, x.el.seen], [1, "3px solid gold", "2px", 2]);
  x.fire();
  assert.deepEqual([x.el.style.outline, x.el.style.outlineOffset], ["1px dotted red", "0px"]);
  x.el.style.outline = "none";                                 // сторінка змінила своє: наступне обведення памʼятає вже це
  flashElement(x.el, "3px solid gold", 2000, x.win);
  x.fire();
  assert.equal(x.el.style.outline, "none");
});

test("елемента піна вже нема — кажуть про це (картка прокрутить до ділянки): за секунду на завантаженій сторінці, за 5 с на тій, що вантажиться", async () => {
  const run = async ({ found = -1, readyState = "complete", missed = true, leave = 99, bad = false }) => {
    const out = { tries: 0, flashed: 0, missed: 0 };
    const doc = { readyState, querySelector: () => { if (bad) throw new Error("bad selector"); return out.tries - 1 === found ? { id: "el" } : null; } };
    await findAndFlash("#x", { doc: () => doc, here: () => out.tries < leave, flash: () => { out.flashed += 1; }, sleep: async () => { out.tries += 1; },
      ...(missed ? { missed: () => { out.missed += 1; } } : {}) });
    return [out.tries, out.flashed, out.missed];
  };
  assert.deepEqual(await run({}), [4, 0, 1]);
  assert.deepEqual(await run({ found: 2 }), [3, 1, 0]);
  assert.deepEqual(await run({ readyState: "loading" }), [20, 0, 1]);
  assert.deepEqual(await run({ readyState: "loading", found: 10 }), [11, 1, 0]);
  assert.deepEqual(await run({ missed: false }), [20, 0, 0], "показ від агента чекає всі 5 с і мовчить");
  assert.deepEqual(await run({ leave: 3 }), [3, 0, 0], "пішли з цієї сторінки — нічого не робити");
  assert.deepEqual(await run({ bad: true }), [1, 0, 1]);
});

test("зчитувач екрана: кожна кнопка картки каже, яку картинку й якої картки; видимого тексту не додано", () => {
  setLang("uk");
  const html = chatHTML(chat(...turn(T), picture()));
  assert.match(html, /data-agm-act="shot-zoom" data-turn="t-000000000001" aria-label="Що змінилось: Стало · v1 \/ main" data-label-before="Що змінилось: Було · v1 \/ main" data-label-after="Що змінилось: Стало · v1 \/ main"/);
  assert.match(html, /aria-label="Показати на макеті · v1 \/ main" data-agm-act="shot-show"|data-agm-act="shot-show"[^>]*aria-label="Показати на макеті · v1 \/ main"/);
  setLang("en");
});

test("перемикач «Було / Стало» міняє й назву кнопки-картинки", () => {
  const pic = { dataset: { labelBefore: "b", labelAfter: "a" }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const card = { dataset: { turn: "t-00000000000c", v: "after" }, querySelector: (q) => (q === ".agc-shot__pic" ? pic : {}), querySelectorAll: () => [] };
  let change;
  attachPictures({ querySelectorAll: () => [card] }, new Map(), {}, (_s, { onChange }) => { change = onChange; return { select() {} }; });
  change("before");
  assert.equal(pic.attrs["aria-label"], "b");
  change("after");
  assert.equal(pic.attrs["aria-label"], "a");
  /* Перемальовка: вибране «Було» повертається разом із назвою кнопки. */
  delete pic.attrs["aria-label"];
  attachPictures({ querySelectorAll: () => [card] }, new Map([["t-00000000000c", "before"]]), {}, () => ({ select() {} }));
  assert.deepEqual([card.dataset.v, pic.attrs["aria-label"]], ["before", "b"]);
});

test("обведення без заданої тривалості стоїть 2 с", () => {
  const asked = [];
  const el = { style: { outline: "", outlineOffset: "" }, scrollIntoView() {} };
  flashElement(el, "3px solid gold", undefined, { setTimeout: (_f, ms) => { asked.push(ms); return 1; }, clearTimeout() {} });
  assert.deepEqual(asked, [2000]);
});

test("ітерація й сторінка в назвах кнопок — текст, а не розмітка", () => {
  const html = chatHTML(chat(...turn(T), picture(T, 0, { it: 'v"1', page: 'a"><b x="' })));
  assert.ok(!html.includes('"><b x="'), html);
  assert.match(html, /data-agm-act="shot-zoom"[^>]*aria-label="What changed: After · v&quot;1 \/ a&quot;/);
  assert.match(html, /data-agm-act="shot-show"[^>]*aria-label="Show on the mockup · v&quot;1 \/ a&quot;/);
});

test("мініатюра картки: картинка «стало» лінивим завантаженням; чуже імʼя файла — нічого", async () => {
  const { pictureThumbHTML } = await import("../app/turn-card.js");
  const pic = { turn: "t-000000000002", before: "chg-t-000000000002-b.jpg", after: "chg-t-000000000002-a0.jpg" };
  const html = pictureThumbHTML(pic, "a b", 3, (k, n) => `${k}:${n}`);
  assert.match(html, /^<button type="button" class="ag-mini" data-fk="mini:t-000000000002" aria-label="agkMini:3"[^>]*><img src="\/t\/a%20b\/api\/local-shots\/chg-t-000000000002-a0\.jpg" alt="" loading="lazy"><\/button>$/);
  assert.equal(pictureThumbHTML({ ...pic, after: "../x.jpg" }, "a", 3, () => ""), "");
  assert.equal(pictureThumbHTML(null, "a", 3, () => ""), "");
});

test("мініатюра, що не завантажилась, ховається; 404 запамʼятано й удруге її нема; інший збій — лише сховано", async () => {
  const { pictureThumbHTML, watchThumbs } = await import("../app/turn-card.js");
  for (const [turn, is404] of [["t-0000000000a1", true], ["t-0000000000a2", false]]) {
    const pic = { turn, before: `chg-${turn}-b.jpg`, after: `chg-${turn}-a0.jpg` };
    let on = null;
    const asked = [];
    watchThumbs({ addEventListener: (type, f, capture) => { on = { type, f, capture }; } }, async (src) => { asked.push(src); return is404; });
    assert.deepEqual([on.type, on.capture], ["error", true]);
    const button = { hidden: false, dataset: { fk: `mini:${turn}` } };
    on.f({ target: { closest: (s) => (s === ".ag-mini" ? button : null), getAttribute: () => "src" } });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual([button.hidden, asked, pictureThumbHTML(pic, "a", 1, () => "x") === ""], [true, ["src"], is404], turn);
    on.f({ target: { closest: () => null } });
    assert.equal(asked.length, 1, "чужі картинки не питаємо");
  }
});
