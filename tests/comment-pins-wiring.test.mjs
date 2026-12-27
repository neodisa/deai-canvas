/**
 * Піни коментарів, план B (спека пінів 2.5): `app.js` передає шару ПОВНИЙ стан пінів — нові, «агент чекає», вибраний — тим самим
 * `setPinState`, що його покриває живий тест `tests/live/commenter-host.test.mjs`. `app.js` не імпортується в Node, тож функцію беремо з тексту й ганяємо на
 * заглушках, як `comments-wiring.test.mjs`. Вигляд пінів наживо — `tests/live/commenter-host.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { repliesOf } from "../app/comments-model.js";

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

/** `paintPinStates` на заглушках: шар, знімок, `pinNews`, `cmtFresh`, `cmtSel`. Повертає всі виклики `setPinState`. */
function run({ layer = "ok", comments = [], pinNews = [], fresh = [], sel = null, agm = null, pinTones = () => ({ batch: [], work: [], done: [] }) } = {}) {
  const calls = [];
  const L = layer === "ok" ? { setPinState: (s) => calls.push(s) }
    : layer === "throws" ? { setPinState: () => { throw new Error("рамка зникла"); } }
      : layer === "old" ? {} : null;
  // eslint-disable-next-line no-new-func
  const paint = new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", "agm", "pinTones", "audOf",
    `return function paintPinStates() ${fn("paintPinStates")};`)(
    () => L, { comments }, new Set(pinNews), new Set(fresh), sel, repliesOf, agm, pinTones, (c) => (c._aud === "project" ? "project" : "local"));
  paint();
  return calls;
}

const agentAsks = { id: "c1", status: "open", replies: [{ id: "r1", agent: false }, { id: "r2", agent: true }] };
const humanLast = { id: "c2", status: "open", replies: [{ id: "r3", agent: true }, { id: "r4", agent: false }] };
const resolved = { id: "c3", status: "resolved", replies: [{ id: "r5", agent: true }] };
const bare = { id: "c4", status: "open" };

test("paintPinStates: «агент чекає» — відкриті, остання відповідь яких від агента; вирішені й людські — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, resolved, bare] });
  assert.deepEqual(s.ask, ["c1"]);
  assert.deepEqual(s.fresh, []);
  assert.equal(s.selected, null);
});

test("paintPinStates: нові — pinNews і cmtFresh; відповідь із cmtFresh світить пін свого коментаря; чужі id — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, bare], pinNews: ["c4"], fresh: ["r4", "c-gone", "r-gone"], sel: "c2" });
  assert.deepEqual(s.fresh.sort(), ["c2", "c4"]);
  assert.equal(s.selected, "c2");
});

test("paintPinStates: шару нема, старий бандл без setPinState чи шар кидає — тиша, без винятку", () => {
  assert.deepEqual(run({ layer: null }), []);
  assert.deepEqual(run({ layer: "old" }), []);
  assert.doesNotThrow(() => run({ layer: "throws", comments: [agentAsks] }));
});

test("paintPinStates: зламаний знімок (null у списку, comments не масив) — порожній стан, без винятку", () => {
  const [s] = run({ comments: [null, bare] });
  assert.deepEqual(s, { fresh: [], ask: [], selected: null, batch: [], work: [], done: [] });
  const calls = [];
  // eslint-disable-next-line no-new-func
  new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", "agm", "pinTones", `return function p() ${fn("paintPinStates")};`)(
    () => ({ setPinState: (x) => calls.push(x) }), { comments: "nope" }, new Set(), new Set(), null, repliesOf, null, null)();
  assert.deepEqual(calls, [{ fresh: [], ask: [], selected: null, batch: [], work: [], done: [] }]);
});

/** `cmtPinNewsRefresh` на заглушках; `S` — змінний стан (`cmtOpen`, `cmtSnap`, `seen`): `with` дає тілам читати його наживо. */
function pinNewsHarness(S) {
  // eslint-disable-next-line no-new-func
  return new Function("S", `with (S) {
    const newsItems = (all) => all; const isNew = (c, seen) => !seen.has(c.id); const myName = () => "я";
    const cmtSeenSet = () => seen; const cmtTeamNews = (list) => list.filter((c) => !c.parent);
    const cmtPinNewsOf = function (fresh, all) ${fn("cmtPinNewsOf")};
    return function cmtPinNewsRefresh() ${fn("cmtPinNewsRefresh")};
  }`)(S);
}

test("pinNews: відкриття панелі (маркер «бачив» посунувся) знімає прочитане з pinNews; закрита панель — лишає; без задачі/знімка — порожньо", () => {
  const team = { id: "t1", author: "Хтось", text: "x", status: "open" };
  const S = { cmtOpen: false, currentTaskId: "T", cmtSnap: { comments: [team, { id: "r1", parent: "t1" }] }, seen: new Set() };
  const refresh = pinNewsHarness(S);
  assert.deepEqual([...refresh()].sort(), ["t1"], "закрита панель: нове світить пін (відповідь — за батьком)");
  S.cmtOpen = true; S.seen.add("t1"); S.seen.add("r1");   // setCommentsOpen(true): cmtMarkSeen(freshTeam)
  assert.deepEqual([...refresh()], [], "після відкриття прочитане більше не «нове»: його тримає cmtFresh");
  S.cmtOpen = false;
  assert.deepEqual([...refresh()], [], "закриття не повертає прочитане");
  S.seen.clear(); S.currentTaskId = null;
  assert.deepEqual([...refresh()], [], "без задачі — порожньо");
  S.currentTaskId = "T"; S.cmtSnap = null;
  assert.deepEqual([...refresh()], [], "без знімка — порожньо");
});

test("setCommentsOpen перераховує pinNews після обох гілок (до малювання); перемикач виду й скидання рамки скидають pinNews", () => {
  const b = fn("setCommentsOpen");
  const at = b.indexOf("pinNews = cmtPinNewsRefresh();");
  assert.ok(at > b.indexOf("cmtRefreshLocal();") && at > b.indexOf("if (!on) { cmtSel = null"), "після ОБОХ гілок on/off");
  assert.ok(at < b.indexOf("paintComments();"), "до paintComments (воно кличе paintPinStates)");
  assert.match(fn("cmtViewSwitch"), /cmtFresh\.clear\(\); cmtPrevIds = null; pinNews = new Set\(\);/);
  assert.match(fn("dropFrameCmt"), /if \(sel\) \{[^}]*pinNews = new Set\(\);/);
});

test("paintPinStates: pinNews перетинається з id наявних коментарів — чужий вид і видалені не світять (як cmtFresh)", () => {
  const [s] = run({ comments: [bare], pinNews: ["c4", "ghost", "other-view"] });
  assert.deepEqual(s.fresh, ["c4"]);
});

test("paintComments: після запису innerHTML підганяє висоту відкритих полів відповіді (довга чернетка в нефокусованому полі)", () => {
  assert.match(src, /import \{ attachReplyField, growReply, replyFieldHTML \} from '\.\/ds-reply\.js';/);
  const b = fn("paintComments");
  const loop = b.indexOf("cmtEl.querySelectorAll('.ds-reply[data-open] .ds-reply__ta')");
  assert.ok(loop > b.indexOf("cmtEl.innerHTML = html;"), "після innerHTML");
  assert.match(b.slice(loop, loop + 120), /growReply\(ta\)/);
});

test("pinNews: cmtNewsUpdate бере нові через cmtPinNewsOf (без позначених «баченими» при відкритій панелі, відповідь — за батьком); без задачі — порожньо", () => {
  const body = fn("cmtNewsUpdate");
  assert.match(body, /if \(!all \|\| !currentTaskId\) \{ pinNews = new Set\(\); /);
  assert.match(body, /pinNews = cmtPinNewsOf\(fresh, all\);/);
  assert.ok(body.indexOf("pinNews = cmtPinNewsOf(") < body.indexOf("if (cmtOpen) {"), "до гілки відкритої панелі, яка виходить раніше");
  assert.match(fn("cmtPinNewsOf"), /const marked = new Set\(cmtOpen \? cmtTeamNews\(fresh, all\)\.map\(\(c\) => c\.id\) : \[\]\);\n\s+return new Set\(fresh\.filter\(\(c\) => !marked\.has\(c\.id\)\)\.map\(\(c\) => c\.parent \|\| c\.id\)\);/);
});

test("виклики: paintComments малює піни перед agentRefresh; вибір із шару (select) — одразу", () => {
  assert.match(fn("paintComments"), /paintPinStates\(\);[^\n]*\n\s+agentRefresh\(\);[^\n]*\n\}$/, "наприкінці — і при закритій панелі (тоді html порожній, а піни лишаються)");
  const ev = fn("onCommentsEvent");
  assert.match(ev, /cmtSel = typeof m\.id === 'string' \? m\.id : null;\n\s+paintPinStates\(\);/);
});

test("cmtRowPin: номер рядка — тон як у піна: вирішений done, агент чекає ask, нове чи «AI» ink, інакше paper; «AI» — силует логотипа; без номера — ''", async () => {
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { audOf } = await import("../app/comments-model.js");
  // eslint-disable-next-line no-new-func
  const pin = new Function("bubbleHTML", "audOf", "repliesOf", `return function cmtRowPin(c, fresh) ${fn("cmtRowPin")};`)(bubbleHTML, audOf, repliesOf);
  const tone = (html) => /class="ds-bubble(?: ds-bubble--(ink|ask|done))?(?: ds-bubble--agent)?"/.exec(html)?.[1] ?? "paper";
  const team = (o) => ({ id: "c", n: 5, status: "open", _aud: "project", replies: [], ...o });
  assert.equal(tone(pin(team({}), false)), "paper");
  assert.equal(tone(pin(team({}), true)), "ink");
  assert.equal(tone(pin(team({ replies: [{ id: "r", agent: true }] }), true)), "ask", "бурштин гучніший за «нове»");
  assert.equal(tone(pin(team({ status: "resolved", replies: [{ id: "r", agent: true }] }), false)), "done");
  const ai = pin(team({ _aud: undefined }), false);
  assert.equal(tone(ai), "ink");
  assert.equal(ai, bubbleHTML({ n: 5, tone: "ink", agent: true }), "«AI» — силует логотипа з номером, без марки");
  assert.doesNotMatch(pin(team({}), true), /ds-bubble--agent/, "командний — кругла бульбашка");
  for (const n of [undefined, 0, "5", 1.5]) assert.equal(pin(team({ n }), false), "", String(n));
});

test("поле відповіді «Коментарів» — поле ДС: чернетка з cmtReplyDraft, відкрите за open, тексти старого поля (поведінка cmtReplyField)", async () => {
  const { replyFieldHTML } = await import("../app/ds-reply.js");
  const { t, setLang } = await import("../app/i18n.js");
  const { keyHint } = await import("../app/nav.js");
  setLang("uk");
  const drafts = new Map([["c1", "Чернетка <b>"]]);
  // eslint-disable-next-line no-new-func
  const field = new Function("replyFieldHTML", "cmtReplyDraft", "t", "keyHint", "isMacPlatform", `return function cmtReplyField(c, open) ${fn("cmtReplyField")};`)(
    replyFieldHTML, drafts, t, keyHint, () => false);
  const withDraft = field({ id: "c1" }, false);
  assert.match(withDraft, /^<div class="ds-reply" data-reply-for="c1" data-open>/, "чернетка тримає поле відкритим і після перемальовки");
  assert.match(withDraft, /<textarea class="ds-reply__ta" rows="1" placeholder="Відповісти…" aria-label="Відповісти…">Чернетка &lt;b&gt;<\/textarea>/);
  assert.doesNotMatch(withDraft, /ds-reply__hint|надіслати<\/span>|↵/, "підказки «⌘↵» під полем нема (рішення власника 04.12.2026): ⌘↵ / Ctrl+↵ шлють, як були");
  assert.match(withDraft, /Скасувати[\s\S]*Надіслати/);
  assert.match(field({ id: "c2" }, false), /^<div class="ds-reply" data-reply-for="c2"><textarea/, "порожнє й не «відповідаю» — закрите");
  assert.match(field({ id: "c2" }, true), /^<div class="ds-reply" data-reply-for="c2" data-open>/);
});

test("проводка поля відповіді: attachReplyField на cmtEl кличе ті самі дії; текст — з чернетки; старих .cmt-rta-обробників нема", () => {
  assert.match(src, /attachReplyField\(cmtEl, \{\n\s+onSend: \(id\) => BAR_ACTIONS\.cmtreplysend\(id\),\n\s+onCancel: \(id\) => BAR_ACTIONS\.cmtreplycancel\(id\),\n\s+onDraft: \(id, text\) => \{ cmtReplyDraft\.set\(id, text\); armReply\(id\); \},\n\}\);/);
  assert.match(fn("paintComments"), /pinHTML: cmtRowPin,[^\n]*\n\s+replyFieldHTML: cmtReplyField,/);
  assert.match(src, /cmtreplysend: \(id\) => \{\n[^\n]*\n\s+const text = String\(cmtReplyDraft\.get\(id\) \?\? ''\)\.trim\(\);/);
  assert.match(src, /cmtreply: \(id\) => \{[\s\S]*?\.ds-reply\[data-reply-for="\$\{CSS\.escape\(id\)\}"\] \.ds-reply__ta`\)\?\.focus\(\);/);
  assert.match(fn("paintComments"), /act\.classList\.contains\('ds-reply__ta'\) \? `\.ds-reply\[data-reply-for=/, "фокус і каретка поля переживають перемальовку");
  const fo = /\/\* Порожнє поле відповіді втратило фокус[\s\S]*?\n\}\);/.exec(src)?.[0] ?? "";
  assert.match(fo, /cmtPainting \? null/, "перемальовка — не втрата фокусу");
  assert.match(fo, /if \(!String\(cmtReplyDraft\.get\(cmtReplying\) \?\? ''\)\.trim\(\)\) cmtReplying = null;/);
});

/* ✎ піна агента в панелі «Агент»: `pinEdit` з app.js на заглушках. */
function pinEditRun({ status = "open", layer = true, known = true, edited = true } = {}) {
  const calls = [];
  const cmtSnap = { comments: known ? [{ id: "p1", status }] : [] };
  const cmtLayer = () => (layer ? { editComment: (id, text) => { calls.push([id, text]); return edited; } } : null);
  const cmtAct = (id, f) => {
    const L = cmtLayer();
    if (!L) return { ok: false, code: "unavailable" };
    if (!cmtSnap.comments.some((x) => x && x.id === id)) return { ok: false, code: "gone" };
    try { return f(L) ? { ok: true } : { ok: false, code: "unavailable" }; } catch { return { ok: false, code: "unavailable" }; }
  };
  const pinEdit = new Function("cmtSnap", "cmtAct", `return function pinEdit(id, text) ${fn("pinEdit")};`)(cmtSnap, cmtAct);
  return { res: pinEdit("p1", "нове"), calls };
}

test("pinEdit: відкритий пін — editComment; закритий (взятий) — taken без виклику; невідомий — gone; відмова шару — unavailable", () => {
  assert.deepEqual(pinEditRun(), { res: { ok: true }, calls: [["p1", "нове"]] });
  assert.deepEqual(pinEditRun({ status: "resolved" }), { res: { ok: false, code: "taken" }, calls: [] });
  assert.deepEqual(pinEditRun({ known: false }).res, { ok: false, code: "gone" });
  assert.deepEqual(pinEditRun({ edited: false }).res, { ok: false, code: "unavailable" });
});

test("cmtHandlers: edit лише в обробнику піна, командний його не має", () => {
  assert.match(src, /\.\.\.\(take \? \{ takeback:[^\n]*\} : \{ edit: pinEdit \}\)/);
});

test("поле відповіді «Коментарів» без підказки: рядок підвалу — лише «Скасувати» й «Надіслати», окремого рядка під підказку нема (рішення власника 04.12.2026)", () => {
  assert.doesNotMatch(fn("cmtReplyField"), /hint|keyHint|cmtReplyHint/, "поле не передає підказку");
  const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /ds-reply__hint|\.cmt-row\.on \.ds-reply__bar\{flex-wrap/, "розкладку під підказку (dbc7a5b) прибрано");
});

test("paintPinStates (B2b): тони «Тут» — з пачки агента лише коли він «Тут»; інакше порожні списки, старі поля не міняються", () => {
  const agm = { way: () => "inside", state: { batch: { pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }], last: { state: "done", pins: ["p0"] } } } };
  const seen = [];
  const pinTones = (x) => { seen.push(x); return { batch: ["p1"], work: ["p2"], done: [] }; };
  const [s] = run({ comments: [agentAsks], agm, pinTones });
  assert.deepEqual([s.batch, s.work, s.done], [["p1"], ["p2"], []]);
  assert.deepEqual(seen, [{ pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }], last: { state: "done", pins: ["p0"] }, local: ["c1"] }], "пачка, живі ходи й останній завершений (`last`)");
  assert.deepEqual(s.ask, ["c1"]);
  const [out] = run({ comments: [agentAsks], agm: { ...agm, way: () => "outside" }, pinTones });
  assert.deepEqual([out.batch, out.work, out.done], [[], [], []], "«Зовні» чи без агента — тонів нема");
  assert.equal(seen.length, 1, "для «Зовні» `pinTones` не кличеться");
});
