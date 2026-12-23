import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { setLang } from "../app/i18n.js";
import { applyEvent, newChat, partsFor } from "../app/agent-chat-model.js";
import { chatHTML } from "../app/agent-views.js";
import { attachPictures, markPictures, pictureUrl } from "../app/turn-card.js";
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
  assert.match(html, /data-agm-act="shot-zoom" data-turn="t-000000000001" aria-label="What changed"/);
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
