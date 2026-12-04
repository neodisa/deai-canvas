/**
 * Чисті шматки панелі коментарів превʼю (`app/ext-comments.js`): імʼя автора й «чи можна чіпати». DOM-проводку
 * (відкриття панелі, додавання, `cmtshot`) стереже `tests/live/preview-comments.test.mjs`. Панель — рядки, як у «Коментарях» оболонки
 * (рішення власника 04.12.2026, варіант A): гілка відповідей і поле — під ВИБРАНИМ рядком (`cmtrow`).
 */
import assert from "node:assert/strict";
import test from "node:test";

import { CMT_ACTS, CMT_EVENTS, PREVIEW_ACTIONS, REPLY_ACTS, USER_KEY, canTouch, canTouchReply, cleanName, createExtComments, ownStore, parentOfReply,
  readNameFrom, rowPin, storeRepliesOn } from "../app/ext-comments.js";
import { commentsPanelHTML } from "../app/comments-view.js";
import { setLang, t } from "../app/i18n.js";

const mem = (obj) => () => ({ getItem: (k) => (k in obj ? obj[k] : null) });
const throwing = () => { throw new Error("blocked"); };

test("імʼя: «Anonymous» зі старої рамки — не імʼя; порожнє — теж; решта обрізається", () => {
  assert.equal(cleanName("Anonymous"), "");
  assert.equal(cleanName("  Anonymous "), "");
  assert.equal(cleanName(null), "");
  assert.equal(cleanName("  Олена "), "Олена");
  assert.equal(cleanName("Anonymous Smith"), "Anonymous Smith");
  assert.equal(readNameFrom(mem({ [USER_KEY]: "Anonymous" }), () => ""), "", "старе «Anonymous» прийняли за імʼя");
});

test("імʼя: сховище недоступне — імʼя з памʼяті оболонки; сховище має перевагу", () => {
  assert.equal(readNameFrom(throwing, () => "Марко"), "Марко");
  assert.equal(readNameFrom(mem({ [USER_KEY]: "Олена" }), () => "Марко"), "Олена");
  assert.equal(readNameFrom(mem({ [USER_KEY]: "Anonymous" }), () => "Марко"), "Марко");
  assert.equal(readNameFrom(throwing, () => undefined), "");
});

test("canTouch: лише СВІЙ і ВІДКРИТИЙ у знімку; закритий, чужий, відсутній — ні", () => {
  const store = (ids) => ({ has: (id) => ids.includes(id) });
  const snap = { comments: [{ id: "a", status: "open" }, { id: "b", status: "resolved" }, { id: "c", status: "open" }] };
  const own = store(["a", "b", "ghost"]);
  assert.equal(canTouch(own, snap, "a"), true);
  assert.equal(canTouch(own, snap, "b"), false, "закритий свій");
  assert.equal(canTouch(own, snap, "c"), false, "чужий");
  assert.equal(canTouch(own, snap, "ghost"), false, "свій, якого нема в знімку");
  assert.equal(canTouch(own, null, "a"), false);
});

test("cmtshot: дія в реєстрі оболонки й дозволена всім; вибраний рядок зі знімком малює кнопку", () => {
  setLang("uk");
  assert.ok(CMT_ACTS.includes("cmtshot"));
  assert.ok(PREVIEW_ACTIONS.any.includes("cmtshot"));
  const c = { id: "x", n: 1, text: "т", author: "А", ts: "1", status: "open", scope: "current", where: "here", iter: "1",
    meta: { shotUrl: "https://example.test/s.png" } };
  const html = commentsPanelHTML({ snapshot: { iteration: "1", comments: [c] }, query: "", selectedId: "x", editingId: null,
    delAsk: null, expanded: {}, rows: true, preview: true, isOwn: () => false, actions: PREVIEW_ACTIONS, adding: false });
  assert.match(html, /data-act="cmtshot" data-val="x"/);
});

test("порожня панель превʼю: підказка за `emptyKey`; без нього — як у Deai", () => {
  setLang("uk");
  const base = { snapshot: { iteration: "1", comments: [] }, query: "", selectedId: null, editingId: null, delAsk: null,
    expanded: {}, rows: true, preview: true };
  assert.match(commentsPanelHTML({ ...base, emptyKey: "cmtEmptyPlus" }), /Натисніть «\+», щоб залишити коментар\./);
  assert.match(commentsPanelHTML({ ...base, emptyKey: "cmtEmpty" }), /Натисніть на макет, щоб залишити\./);
  assert.match(commentsPanelHTML(base), new RegExp(t("cmxEmptyOpen")), "без `emptyKey` — як у Deai");
  setLang("en");
  assert.equal(t("cmtEmptyPlus"), "Press “+” to leave a comment.");
  setLang("uk");
});

test("ownStore лишається працездатним без сховища", () => {
  const s = ownStore(throwing, "k");
  s.add("a");
  assert.equal(s.has("a"), true);
});

/* ── Відповіді (0.35): права в превʼю ─────────────────────────────────────────────────────────────────────────────────── */

test("CMT_EVENTS: `reply` — посилка рамки (`onReply`); усі 10 дій відповідей — у реєстрі й не серед «чужих» дій", () => {
  assert.ok(CMT_EVENTS.has("reply"));
  assert.ok(CMT_EVENTS.has("add"));
  assert.equal(REPLY_ACTS.length, 10);
  for (const a of REPLY_ACTS) assert.ok(CMT_ACTS.includes(a), a);
  for (const a of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(CMT_ACTS.includes(a), false, a);
});

test("рядки, як в оболонці: `cmtrow` і `cmtsearch` — у реєстрі; `cmtkeep` — навмисно ні (найближчий [data-act] лишає рядок як є); «Показати» — сам рядок", () => {
  for (const a of ["cmtrow", "cmtsearch", "cmtsec", "cmtpins", "cmtadd", "comments"]) assert.ok(CMT_ACTS.includes(a), a);
  for (const a of ["cmtkeep", "cmtshow"]) assert.equal(CMT_ACTS.includes(a), false, a);
  assert.deepEqual(PREVIEW_ACTIONS, { any: ["cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] });
});

test("storeRepliesOn: булеве сховище модуля, функція комбінованого, без геттерів — ні; `repliesDown` вимикає", () => {
  assert.equal(storeRepliesOn({ supportsReplies: true, repliesDown: null }), true, "булеве true");
  assert.equal(storeRepliesOn({ supportsReplies: false, repliesDown: "no-replies-schema" }), false, "булеве false");
  assert.equal(storeRepliesOn({ supportsReplies: true, repliesDown: "timeout" }), false, "збій");
  assert.equal(storeRepliesOn({ supportsReplies: (ch) => ch === "project" }), true, "функція");
  assert.equal(storeRepliesOn({ supportsReplies: () => false }), false);
  assert.equal(storeRepliesOn({}), false, "старий модуль без геттерів");
  assert.equal(storeRepliesOn({ supportsReplies: "yes" }), false, "не булеве й не функція");
  assert.equal(storeRepliesOn(null), false);
  assert.equal(storeRepliesOn({ get supportsReplies() { throw new Error("boom"); } }), false);
});

const snapR = () => ({ iteration: "1", comments: [
  { id: "o", status: "open", replies: [{ id: "r-mine" }, { id: "r-other" }] },
  { id: "x", status: "resolved", replies: [{ id: "r-closed" }] },
  { id: "e", status: "open" },
] });

test("canTouchReply: лише СВОЯ відповідь під ВІДКРИТИМ коментарем, що її містить, за ввімкнених відповідей", () => {
  const own = { has: (id) => ["r-mine", "r-closed", "ghost"].includes(id) };
  const s = snapR();
  assert.equal(canTouchReply(own, s, "o", "r-mine", true), true);
  assert.equal(canTouchReply(own, s, "o", "r-other", true), false, "чужа");
  assert.equal(canTouchReply(own, s, "x", "r-closed", true), false, "під закритим");
  assert.equal(canTouchReply(own, s, "o", "r-mine", false), false, "відповіді вимкнені");
  assert.equal(canTouchReply(own, s, "e", "r-mine", true), false, "не під своїм коментарем");
  assert.equal(canTouchReply(own, s, "o", "ghost", true), false, "свій id, якого нема");
  assert.equal(canTouchReply(own, null, "o", "r-mine", true), false);
  assert.equal(parentOfReply(s, "r-closed").id, "x");
  assert.equal(parentOfReply(s, "nope"), null);
});

/** Найменший «DOM» для `createExtComments`: лише те, до чого доходить `paint` і делегація; без браузера. */
function harness({ store, name = "Гість", snap, replies = true } = {}) {
  const handlers = {};
  const calls = { reply: [], editReply: [], removeReply: [], focus: [], shot: [] };
  const mount = { innerHTML: "", hidden: true, setAttribute() {}, contains: () => false, querySelector: () => null,
    querySelectorAll: (sel) => (sel === ".cmt-rta" ? mount.rtas : sel === ".cmt-rbox--on" ? mount.onBoxes : []), rtas: [], onBoxes: [],
    addEventListener: (k, f) => { const prev = handlers[k]; handlers[k] = prev ? (ev) => { prev(ev); f(ev); } : f; } };   // свої й поля ДС — по черзі
  const g = globalThis;
  const saved = { document: g.document, window: g.window, location: g.location, CSS: g.CSS };
  g.document = { activeElement: null, body: { classList: { toggle() {} } }, addEventListener() {}, querySelector: () => null };
  g.window = { addEventListener() {}, __dcPreviewUser: "" };
  g.location = { origin: "http://x.test", pathname: "/p" };
  g.CSS = { escape: (v) => String(v) };
  const layer = {
    snapshot: () => snap, setCommentMode() {}, focus: (id) => { calls.focus.push(id); }, openShot: (id) => { calls.shot.push(id); }, store: store ?? { supportsReplies: replies, repliesDown: null },
    reply: (id, text) => { calls.reply.push([id, text]); return "new-r"; },
    editReply: (...a) => { calls.editReply.push(a); return true; }, removeReply: (...a) => { calls.removeReply.push(a); return true; },
  };
  const frame = { contentWindow: { CommentLayer: layer, addEventListener() {} }, contentDocument: {} };
  const ctl = createExtComments({ frame, mount, channel: "c", storage: () => ({ getItem: (k) => (k === USER_KEY ? name : null), setItem() {} }) });
  const post = (m) => ctl.onMessage({ source: frame.contentWindow, origin: "http://x.test", data: { type: "dc-comments", ...m } });
  const done = () => Object.assign(g, saved);
  return { ctl, calls, mount, layer, post, done, handlers };
}
const rc = (id, status, replies, n = 1) => ({ id, n, text: "т", author: "А", ts: "20.11.2026 10:00", status, scope: "current", where: "here", iter: "1", meta: {}, replies });
const rp = (id, author = "Б") => ({ id, author, text: `текст ${id}`, ts: "20.11.2026 11:00" });
const actsIn = (html, id) => [...(new RegExp(`<li class="cmt-reply[^>]*>(?:(?!</li>)[\\s\\S])*?${id}[\\s\\S]*?</li>`).exec(html)?.[0] ?? "").matchAll(/data-act="(cmt[a-z]+)"/g)].map((m) => m[1]);

/** Панель відкрито, рамка «ready», рядок `sel` вибрано (гілка й поле — під ним). */
function boot2(opts, sel = "o") {
  const h = harness(opts);
  h.post({ ev: "ready" });
  h.ctl.setOpen(true);
  h.ctl.actions.cmtrow(sel);
  return h;
}

test("paint: права відповіді — своя (і лише своя) з «змінити»/«видалити», чужа лише читається; «reply» робить відповідь своєю ДО першого change", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r-mine"), rp("r-other")])] };
  const h = boot2({ snap });
  try {
    assert.deepEqual(actsIn(h.mount.innerHTML, "r-mine"), [], "до події `reply` відповідь ще не своя");
    h.post({ ev: "reply", id: "r-mine" });
    assert.deepEqual(actsIn(h.mount.innerHTML, "r-mine"), ["cmtredit", "cmtrdel"]);
    assert.deepEqual(actsIn(h.mount.innerHTML, "r-other"), []);
    assert.match(h.mount.innerHTML, /data-act="cmtreply"|class="ds-reply/);       // поле відповіді є
  } finally { h.done(); }
});

test("охоронець своєї відповіді: чужу змінити/видалити напряму — ніщо; свою — так; під закритим — ні", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r-mine"), rp("r-other")]), rc("x", "resolved", [rp("r-closed")], 2)] };
  const h = boot2({ snap });
  try {
    h.post({ ev: "reply", id: "r-mine" });
    h.post({ ev: "reply", id: "r-closed" });
    const a = h.ctl.actions;
    a.cmtredit("o|r-other"); a.cmtreditsave("o|r-other");
    a.cmtrdel("o|r-other"); a.cmtrdelyes("o|r-other");
    a.cmtredit("x|r-closed"); a.cmtrdel("x|r-closed"); a.cmtrdelyes("x|r-closed");
    a.cmtredit("o|r-mine-x"); a.cmtredit("x|r-mine");      // не та пара коментар|відповідь
    assert.deepEqual([h.calls.editReply, h.calls.removeReply], [[], []], "чужа/закрита/підроблена пара дійшла до коментатора");
    assert.equal(h.mount.innerHTML.includes("cmt-redit"), false, "чужа перейшла в редагування");
    assert.equal(h.mount.innerHTML.includes("cfm"), false, "для чужої показано питання «Видалити»");
    // своя
    a.cmtredit("o|r-mine");
    assert.match(h.mount.innerHTML, /<textarea class="cmt-redit"/);
    a.cmtreditsave();
    assert.equal(h.calls.editReply.length, 1);
    assert.deepEqual(h.calls.editReply[0].slice(0, 2), ["o", "r-mine"]);
    a.cmtrdelyes("o|r-mine");                               // без питання — нічого
    assert.equal(h.calls.removeReply.length, 0);
    a.cmtrdel("o|r-mine");
    a.cmtrdelyes("o|r-mine");
    assert.deepEqual(h.calls.removeReply, [["o", "r-mine"]]);
  } finally { h.done(); }
});

test("відповідь на ЗАКРИТИЙ коментар неможлива: ні поля, ні дії; на відкритий — так (імʼя відоме)", async () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", []), rc("x", "resolved", [rp("r-old")], 2)] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    h.ctl.actions.cmtrow("x");
    h.ctl.actions.cmtreply("x");
    await h.ctl.actions.cmtreplysend("x");
    assert.deepEqual(h.calls.reply, [], "відповідь на закритий дійшла до коментатора");
    assert.equal(/data-act="cmtreply(send)?" data-val="x"/.test(h.mount.innerHTML), false);
    assert.equal(/data-reply-for="x"/.test(h.mount.innerHTML), false);
    // відкритий: поле ДС з'являється, текст беремо з чернетки (поле в тестовому DOM не живе — набір іде через `attachReplyField`)
    h.ctl.actions.cmtrow("o");
    h.ctl.actions.cmtreply("o");
    assert.match(h.mount.innerHTML, /class="ds-reply[^"]*" data-reply-for="o"/);
    await h.ctl.actions.cmtreplysend("o");              // порожньо — нічого
    assert.deepEqual(h.calls.reply, []);
    typeIn(h, fakeField("o"), "  Привіт  ");
    await h.ctl.actions.cmtreplysend("o");
    assert.deepEqual(h.calls.reply, [["o", "Привіт"]], "текст відповіді (з чернетки) не дійшов до коментатора");
  } finally { h.done(); }
});

test("відповіді вимкнені (булеве false, `repliesDown`, функція false, без геттерів): ні поля, ні примітки, ні кнопок змінити/видалити; наявні — читаються", () => {
  setLang("uk");
  const shapes = {
    "булеве": { supportsReplies: false, repliesDown: "no-replies-schema" },
    "збій": { supportsReplies: true, repliesDown: "boom" },
    "функція": { supportsReplies: () => false },
    "без геттерів": {},
  };
  for (const [name, store] of Object.entries(shapes)) {
    const snap = { iteration: "1", comments: [rc("o", "open", [rp("r-mine")]), rc("e", "open", [], 2)] };
    const h = boot2({ snap, store });
    try {
      h.post({ ev: "reply", id: "r-mine" });
      const bads = ["ds-reply", "cmt-rta", "cmt-rbox", 'data-act="cmtreply"', 'data-act="cmtreplysend"', 'data-act="cmtredit"', 'data-act="cmtrdel"',
        "cmt-rnote", "cmt-teamdown"];
      let html = h.mount.innerHTML;
      assert.match(html, /текст r-mine/, `${name}: наявна відповідь має читатись`);
      for (const bad of bads) assert.equal(html.includes(bad), false, `${name}: «${bad}» у превʼю без відповідей`);
      h.ctl.actions.cmtrow("e");                       // рядок без відповідей: «Відповісти» теж нема
      html = h.mount.innerHTML;
      for (const bad of bads) assert.equal(html.includes(bad), false, `${name}: «${bad}» під рядком без відповідей`);
      h.ctl.actions.cmtrow("o");
      assert.equal(html.includes("Відповіді команди недоступні"), false, `${name}: примітка`);
      h.ctl.actions.cmtredit("o|r-mine"); h.ctl.actions.cmtrdel("o|r-mine"); h.ctl.actions.cmtreply("o");
      assert.equal(/cmt-redit|class="cfm|ds-reply/.test(h.mount.innerHTML), false, `${name}: дії обійшли розмітку`);
    } finally { h.done(); }
  }
});

test("відповіді ввімкнені, але відповідей ще нема: кнопка «Відповісти» є (контроль до «вимкнено»)", () => {
  setLang("uk");
  const h = boot2({ snap: { iteration: "1", comments: [rc("e", "open", [], 1)] } }, "e");
  try { assert.match(h.mount.innerHTML, /data-act="cmtreply" data-val="e"/); } finally { h.done(); }
});

/** Поле відповіді ДС у тестовому «DOM»: рівно те, чого торкаються `attachReplyField` і його помічники (`growReply`, `clearReply`). */
function fakeField(id) {
  const attrs = new Set(), send = { disabled: true }, foot = { inert: true };
  const field = { dataset: { replyFor: id }, setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), attrs,
    contains: () => false, ownerDocument: { activeElement: null },
    querySelector: (sel) => (sel === ".ds-reply__ta" ? ta : sel === ".ds-reply__foot" ? foot : send) };
  const ta = { value: "", style: {}, scrollHeight: 32, toggleAttribute() {}, removeAttribute() {}, blur() {},
    ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight: "158px" }) } },
    closest: (sel) => (sel === ".ds-reply__ta" ? ta : sel === ".ds-reply" ? field : null) };
  return { field, ta, send, foot };
}
/** Набір у полі ДС: значення й подія `input` на панелі (до неї доходять і обробник поля, і обробник панелі). */
const typeIn = (h, f, text) => { f.ta.value = text; h.handlers.input({ target: f.ta }); };

test("поле відповіді — поле ДС (рішення власника 04.12.2026): закрите з адресою, підписами оболонки й без підказки клавіш; старої скриньки нема", () => {
  setLang("uk");
  const h = boot2({ snap: { iteration: "1", comments: [rc("o", "open", [rp("r1")])] } });
  try {
    const html = h.mount.innerHTML;
    assert.match(html, /<div class="ds-reply" data-reply-for="o"/);
    assert.match(html, new RegExp(`placeholder="${t("cmtReplyPh")}"`));
    assert.ok(html.includes(`>${t("cmtReplySend")}<`) && html.includes(`>${t("cmtCancel")}<`), "підписи кнопок — з оболонки");
    assert.doesNotMatch(html, /cmt-rta|cmt-rbox|cmt-rhint|ds-reply__hint/);
    assert.equal(html.includes(t("cmtReplyHint")), false, "підказка ⌘↵");
  } finally { h.done(); }
});

test("набір у полі ДС веде чернетку й тримає поле відкритим після перемальовки; під закритим коментарем чи з вимкненими відповідями — ні", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")]), rc("x", "resolved", [rp("r2")], 2)] };
  const h = boot2({ snap });
  try {
    const f = fakeField("o");
    typeIn(h, f, "Чернетка");
    assert.equal(f.send.disabled, false, "«Надіслати» не ввімкнулась");
    h.post({ ev: "change", snapshot: snap });                 // знімки приходять самі: поле лишається відкритим із набраним
    assert.match(h.mount.innerHTML, /<div class="ds-reply" data-reply-for="o" data-open[^>]*>[\s\S]*?>Чернетка<\/textarea>/);
    h.ctl.actions.cmtrow("x");
    typeIn(h, fakeField("x"), "ні");
    h.post({ ev: "change", snapshot: snap });
    assert.equal(/data-reply-for="x"/.test(h.mount.innerHTML), false, "поле під закритим коментарем");
  } finally { h.done(); }
  const off = boot2({ snap, store: {} });
  try {
    typeIn(off, fakeField("o"), "ні");
    off.post({ ev: "change", snapshot: snap });
    assert.equal(/ds-reply/.test(off.mount.innerHTML), false, "вимкнені відповіді");
  } finally { off.done(); }
});

test("утримане ⌘↵ (два «Надіслати» поспіль, поки триває перше) шле відповідь один раз", async () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")])] };
  const h = boot2({ snap });
  try {
    const f = fakeField("o");
    typeIn(h, f, "Привіт");
    const press = (repeat) => h.handlers.keydown({ key: "Enter", metaKey: true, repeat, preventDefault() {}, stopPropagation() {}, target: f.ta });
    press(false); press(true);                                 // друге — поки перше чекає імені й коментатора (`sending`)
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(h.calls.reply, [["o", "Привіт"]]);
  } finally { h.done(); }
});

test("чернетка відповіді переживає перехід рамки (`dropFrame`) і повертається в поле після `ready`", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")])] };
  const h = boot2({ snap });
  try {
    typeIn(h, fakeField("o"), "Недописана");
    h.ctl.dropFrame();
    h.post({ ev: "ready" });
    h.ctl.actions.cmtrow("o");
    assert.match(h.mount.innerHTML, /data-reply-for="o"[\s\S]*?>Недописана<\/textarea>/, "чернетку скинуто разом із рамкою");
  } finally { h.done(); }
});

test("Esc у порожньому полі ДС — те саме, що «Скасувати»: чернетки й `replying` нема, після перемальовки поле закрите; подія далі не йде", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")])] };
  const h = boot2({ snap });
  try {
    const f = fakeField("o");
    typeIn(h, f, "x");
    f.ta.value = "";                                           // стерли набране
    let stopped = false;
    h.handlers.keydown({ key: "Escape", preventDefault() {}, stopPropagation() { stopped = true; }, target: f.ta });
    assert.equal(stopped, true, "Esc пішов далі в оболонку");
    assert.doesNotMatch(h.mount.innerHTML, /data-reply-for="o" data-open/);
  } finally { h.done(); }
});

/* ── Рядки, як у «Коментарях» оболонки (рішення власника 04.12.2026, варіант A) ─────────────────────────────────────────── */

const row = (html, id) => new RegExp(`<div class="ag-it cmt-row[^"]*" data-cid="${id}"[\\s\\S]*?(?=<div class="ag-it cmt-row|<button type="button" class="ag-fold|$)`).exec(html)?.[0] ?? "";
const rowActs = (html, id) => [...(/<div class="ag-act">([\s\S]*?)<\/div><\/div>/.exec(row(html, id))?.[1] ?? "").matchAll(/data-act="(cmt[a-z]+)"/g)].map((m) => m[1]);

test("панель превʼю — рядки оболонки: усі коментарі (без `_aud`), «+» у шапці перед оком, лупа; кнопки рядка — лише «змінити»/«видалити» своїх відкритих", () => {
  setLang("uk");
  const earlier = { ...rc("e", "open", [], 4), scope: "earlier" };
  const snap = { iteration: "2", comments: [rc("o", "open", [], 3), rc("p", "open", [], 2), rc("x", "resolved", [], 1), earlier] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    for (const id of ["o", "x", "e"]) h.post({ ev: "add", id });
    h.ctl.actions.cmtsec("closed"); h.ctl.actions.cmtsec("earlier");
    const html = h.mount.innerHTML;
    assert.match(html, /^<div class="ag-top cmt-top"><span class="ag-title">[^<]*<\/span><button type="button" class="ag-ib" data-act="cmtadd" aria-label="[^"]+" title="[^"]+" aria-pressed="(true|false)">/);
    assert.match(html, /data-act="cmtadd"[\s\S]*?data-act="cmtpins"[\s\S]*?data-act="cmtsearch"[\s\S]*?data-act="comments"/, "порядок шапки: +, око, лупа, ×");
    assert.doesNotMatch(html, /cmt-card|cmt-filter|class="cmt-search"/, "карток, фільтра й поля пошуку під шапкою нема");
    assert.deepEqual(rowActs(html, "o"), ["cmtedit", "cmtdel"], "свій відкритий");
    assert.deepEqual(rowActs(html, "p"), [], "чужий відкритий");
    assert.deepEqual(rowActs(html, "x"), [], "закриті — лише читати");
    assert.deepEqual(rowActs(html, "e"), ["cmtdel"], "свій ранньої ітерації: перенести — лише в Deai");
    for (const bad of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(html.includes(`data-act="${bad}"`), false, bad);
    assert.match(row(html, "o"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble"><span class="ds-bubble__n">3<\/span><\/span><\/div>/);
    assert.match(row(html, "x"), /ds-bubble--done/);
  } finally { h.done(); }
});

test("cmtrow: вибирає рядок і показує пін (focus); повторний — згортає; пін не на цій сторінці — знімок", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [], 2), rc("p", "open", [], 1)] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    h.ctl.actions.cmtrow("o");
    assert.deepEqual(h.calls.focus, ["o"]);
    assert.match(h.mount.innerHTML, /class="ag-it cmt-row s-open on" data-cid="o"/);
    h.ctl.actions.cmtrow("o");
    assert.doesNotMatch(h.mount.innerHTML, /cmt-row[^"]* on"/, "повторний клік не згорнув");
    assert.deepEqual(h.calls.focus, ["o"], "згортання не літає до піна");
    h.layer.focus = (id) => { h.calls.focus.push(id); return false; };
    h.ctl.actions.cmtrow("p");
    assert.deepEqual(h.calls.shot, ["p"]);
  } finally { h.done(); }
});

test("пошук — лупа: відкриває поле #cmt-q замість назви, повторна закриває й очищає запит; набір фільтрує рядки", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [{ ...rc("o", "open", [], 2), text: "кнопка" }, { ...rc("p", "open", [], 1), text: "ціна" }] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    h.ctl.actions.cmtsearch();
    assert.match(h.mount.innerHTML, /<input class="ag-q" id="cmt-q"/);
    h.handlers.input({ target: { id: "cmt-q", value: "ціна", classList: { contains: () => false } } });
    assert.equal(row(h.mount.innerHTML, "o"), "");
    assert.notEqual(row(h.mount.innerHTML, "p"), "");
    h.ctl.actions.cmtsearch();
    assert.doesNotMatch(h.mount.innerHTML, /id="cmt-q"/);
    assert.notEqual(row(h.mount.innerHTML, "o"), "", "запит лишився після закриття");
  } finally { h.done(); }
});

test("клавіші рядка — спільний модуль `comments-rows.js`: Enter на рядку вибирає його, Esc у пошуку закриває пошук і не йде далі", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [], 1)] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    const target = { classList: { contains: (k) => k === "cmt-row" }, dataset: { val: "o" }, closest: () => null };
    h.handlers.keydown({ key: "Enter", target, preventDefault() {}, stopPropagation() {} });
    assert.match(h.mount.innerHTML, /cmt-row s-open on" data-cid="o"/);
    h.ctl.actions.cmtsearch();
    let stopped = false;
    h.handlers.keydown({ key: "Escape", target: { id: "cmt-q", classList: { contains: () => false }, closest: () => null }, preventDefault() {}, stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    assert.doesNotMatch(h.mount.innerHTML, /id="cmt-q"/);
  } finally { h.done(); }
});

test("rowPin — те саме правило, що `cmtRowPin` оболонки для командних коментарів (тон «агент чекає» й «нове» превʼю не веде)", async () => {
  const { readFileSync } = await import("node:fs");
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { repliesOf } = await import("../app/comments-model.js");
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const i = src.indexOf("function cmtRowPin(c, fresh) ");
  const open = src.indexOf("{", i);
  let depth = 0, end = open;
  for (; end < src.length; end += 1) { if (src[end] === "{") depth += 1; else if (src[end] === "}" && --depth === 0) break; }
  const shell = new Function("bubbleHTML", "audOf", "repliesOf", `return function (c, fresh) ${src.slice(open, end + 1)};`)(bubbleHTML, () => "project", repliesOf);
  for (const c of [rc("a", "open", [], 7), rc("b", "resolved", [], 12), rc("c", "open", [rp("r")], 3), { ...rc("d", "open", []), n: null }, null]) {
    assert.equal(rowPin(c), shell(c, false), JSON.stringify(c));
  }
});

test("відкриття панелі з відомим імʼям вмикає додавання, «+» натиснутий; «+» — перемикач; вимкнене «+» нова сторінка не вмикає; нове відкриття — знову ввімкнене (рішення власника 04.12.2026)", async () => {
  setLang("uk");
  const h = harness({ snap: { iteration: "1", comments: [] } });
  const modes = [];
  h.layer.setCommentMode = (on) => { modes.push(on); };
  const pressed = () => /<button[^>]*data-act="cmtadd"[^>]*aria-pressed="(true|false)"/.exec(h.mount.innerHTML)?.[1];
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    assert.deepEqual([modes, pressed()], [[true], "true"], "відкриття не ввімкнуло додавання");
    await h.ctl.actions.cmtadd();
    assert.deepEqual([modes, pressed()], [[true, false], "false"], "«+» не вимкнув");
    h.post({ ev: "ready" });                                 // нова сторінка: вимкнене глядачем лишається вимкненим
    assert.deepEqual([modes, pressed()], [[true, false], "false"], "нова сторінка ввімкнула додавання попри «+»");
    await h.ctl.actions.cmtadd();
    assert.deepEqual([modes, pressed()], [[true, false, true], "true"], "другий «+» не ввімкнув");
    h.ctl.setOpen(false);
    h.ctl.setOpen(true);
    assert.deepEqual([modes, pressed()], [[true, false, true, false, true], "true"], "закрити й відкрити — додавання не ввімкнулось знову");
  } finally { h.done(); }
});
