// flow-2c: Т-В19 — рядковий вигляд панелі «Коментарі» (v6): `commentsPanelHTML(st)` з `st.rows === true`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { commentsPanelHTML } from "../app/comments-view.js";
import { teamSections } from "../app/comments-model.js";
import { commentItems, panelForPin } from "../app/agent-sources.js";
import { setLang, t } from "../app/i18n.js";

setLang("uk");
const C = (o) => ({ id: o.id, n: o.n, text: o.text || "т", author: o.author || "Анна", ts: "28.11.2026 10:00", status: o.status || "open", scope: o.scope || "current",
  where: o.where || "here", iter: "3", meta: o.meta || { version: "3/welcome" }, replies: o.replies || [], _aud: o._aud });
const COMMENTS = [
  C({ id: "loc", n: 6, text: "локальний пін" }),
  C({ id: "tm", n: 5, _aud: "project", text: "командний" }),
  C({ id: "hand", n: 4, _aud: "project", text: "доручений", meta: { version: "3/welcome", assignee: "claude" } }),
  C({ id: "old", n: 3, scope: "earlier", text: "старий локальний" }),
  C({ id: "oldt", n: 7, scope: "earlier", _aud: "project", text: "старий командний" }),
  C({ id: "done", n: 2, _aud: "project", status: "resolved", text: "закритий" }),
];
const snapshot = { version: "3", iteration: "3", comments: COMMENTS };
const st = (o = {}) => ({ rows: true, snapshot, query: "", selectedId: null, editingId: null, delAsk: null, expanded: { earlier: true, closed: true }, dual: true,
  fresh: null, teamDown: null, down: null, pageTitle: () => "Екран", markHTML: (s, z, k) => `<i class="m" data-s="${s}" data-z="${z}" data-k="${k}"></i>`, agentState: () => "idle", ...o });
const ids = (html) => [...html.matchAll(/class="ag-it[^"]*" data-cid="([^"]+)"/g)].map((m) => m[1]);
const row = (html, id) => html.split('<div class="ag-it').find((x) => x.includes(`data-cid="${id}"`)) ?? "";
const FOLDED = { expanded: { earlier: false, closed: false } };

test("rows: у тілі лише командні відкриті; попередні (обох адресатів) і закриті — у згорнутих розділах", () => {
  assert.deepEqual(ids(commentsPanelHTML(st(FOLDED))), ["tm", "hand"]);
  assert.deepEqual(ids(commentsPanelHTML(st())).sort(), ["done", "hand", "old", "oldt", "tm"]);
});

test("rows: розділи — нові (без заголовка), відкриті, згорнутий «З попередніх ітерацій N», згорнутий «Закриті N»", () => {
  const h = commentsPanelHTML(st({ fresh: new Set(["hand"]) }));
  assert.deepEqual(ids(h), ["hand", "tm", "oldt", "old", "done"], "порядок розділів");
  assert.match(h, new RegExp(`<button[^>]*data-act="cmtsec" data-val="earlier"[^>]*>[\\s\\S]*?${t("cmtEarlier")}[\\s\\S]*?<b>2</b>`));
  assert.match(h, new RegExp(`data-val="closed"[^>]*>[\\s\\S]*?${t("cmtClosed")}[\\s\\S]*?<b>1</b>`));
  assert.match(row(h, "hand"), /<i class="ag-dot"/, "новий — амбер-крапка на плитці");
  assert.doesNotMatch(row(h, "tm"), /ag-dot/);
  const f = commentsPanelHTML(st(FOLDED));
  assert.match(f, /data-val="earlier"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(f, /data-cid="old"|data-cid="done"/);
  assert.doesNotMatch(h, /<h3/, "заголовків розділів нема");
});

test("rows: інваріант видимості — кожен відкритий поточний коментар є хоча б в одній панелі (через panelForPin)", () => {
  const items = commentItems(snapshot, { t, lookup: null, me: "Я" });
  const inAgent = new Set([...items.pin, ...items.team].map((x) => x.id));
  const sec = teamSections(snapshot, {});
  const inComments = new Set([...sec.fresh, ...sec.open].map((c) => c.id));
  const html = commentsPanelHTML(st(FOLDED));
  const open = COMMENTS.filter((x) => x.status === "open" && x.scope === "current");
  for (const c of open) {
    assert.ok(inAgent.has(c.id) || inComments.has(c.id), `«${c.id}» не видно ніде`);
    // куди веде клік по піну — там він і мусить бути
    if (panelForPin(c) === "comments") assert.ok(ids(html).includes(c.id), `«${c.id}»: клік веде в «Коментарі», а рядка нема`);
    else assert.ok(inAgent.has(c.id), `«${c.id}»: клік веде в «Агент», а елемента нема`);
  }
  assert.deepEqual([...inAgent].sort(), ["hand", "loc"]);
  assert.ok(ids(html).includes("hand") && inAgent.has("hand"), "доручений — в обох панелях");
  assert.ok(!ids(html).includes("loc"), "пін агента в «Коментарях» не дублюється");
});

test("rows: шапка — назва, око, лупа, ×; фільтра й вкладок нема; з searching — поле #cmt-q замість назви", () => {
  const h = commentsPanelHTML(st());
  assert.match(h, /^<div class="ag-top cmt-top">/);
  assert.match(h, new RegExp(`class="ag-title"[^>]*>${t("cmtTitle")}<`));
  for (const a of ["cmtpins", "cmtsearch", "comments"]) assert.match(h, new RegExp(`data-act="${a}"`));
  assert.doesNotMatch(h, /cmt-filter|cmtfilter|cmt-aud|cmt-badge|cmt-search"|<input/);
  const s = commentsPanelHTML(st({ searching: true, query: "аб" }));
  assert.match(s, /<input[^>]*id="cmt-q"[^>]*value="аб"/);
  assert.doesNotMatch(s, /class="ag-title"/);
});

test("rows: рядок — плитка з літерою автора, текст, «автор · сторінка», дані для делегації", () => {
  const r = row(commentsPanelHTML(st(FOLDED)), "tm");
  assert.match(r, /^ ?[^"]*cmt-row s-open[^"]*" data-cid="tm" data-act="cmtrow" data-val="tm" tabindex="0"/);
  assert.match(r, /<div class="ag-ic av">А/);
  assert.match(r, /<div class="ag-t">командний<\/div>/);
  assert.match(r, /<div class="ag-w">Анна · Екран/);
  assert.match(row(commentsPanelHTML(st()), "done"), /cmt-row s-done/);
  assert.match(commentsPanelHTML(st({ pageTitle: undefined, ...FOLDED })), /<div class="ag-w">Анна<\/div>/, "без pageTitle — лише автор");
});

test("rows: дії за станом; доручений має чип «в агента» й «Забрати»; закритий — «Відкрити знову»; попередній — перенести й видалити", () => {
  const open = commentsPanelHTML(st(FOLDED));
  assert.match(row(open, "tm"), /data-act="cmtres"[\s\S]*data-act="cmtassign"[\s\S]*data-act="cmtedit"[\s\S]*data-act="cmtdel"/);
  assert.doesNotMatch(row(open, "tm"), /cmtunassign|ag-with/);
  assert.match(row(open, "hand"), /data-act="cmtunassign"/);
  assert.doesNotMatch(row(open, "hand"), /data-act="cmtassign"/);
  assert.match(row(open, "hand"), /class="ag-with"[^>]*>.*data-k="cmw:hand"[\s\S]*в агента/);
  assert.match(row(open, "hand"), /data-s="idle"/, "стан марки — з agentState");
  const all = commentsPanelHTML(st({ agentState: (c) => (c.id === "hand" ? "ask" : "idle") }));
  assert.match(row(all, "hand"), /data-s="ask"/);
  const done = row(all, "done");
  assert.match(done, /data-act="cmtreopen"[\s\S]*data-act="cmtdel"/);
  assert.doesNotMatch(done, /cmtres"|cmtassign|cmtedit/);
  for (const id of ["old", "oldt"]) {
    assert.match(row(all, id), /data-act="cmtcarry"[\s\S]*data-act="cmtdel"/);
    assert.doesNotMatch(row(all, id), /cmtres"|cmtassign|cmtedit|ag-with/);
  }
});

test("rows: права превʼю (`actions`) у рядковому режимі не застосовуються", () => {
  const h = commentsPanelHTML(st({ ...FOLDED, actions: { any: [], own: [], closed: [] }, isOwn: () => false }));
  assert.match(row(h, "tm"), /data-act="cmtres"/);
});

test("rows: порожньо й пошук без збігів — один рядок; текст людини екранований", () => {
  const none = commentsPanelHTML(st({ snapshot: { ...snapshot, comments: [] } }));
  assert.match(none, new RegExp(t("cmxEmptyOpen")));
  assert.deepEqual(ids(none), []);
  assert.match(commentsPanelHTML(st({ query: "якийсь-нема" })), new RegExp(t("cmtNoMatch")));
  assert.doesNotMatch(commentsPanelHTML(st({ query: "якийсь-нема" })), new RegExp(t("cmxEmptyOpen")));
  const onlyLocal = commentsPanelHTML(st({ snapshot: { ...snapshot, comments: [COMMENTS[0]] } }));
  assert.match(onlyLocal, new RegExp(t("cmxEmptyOpen")), "лише піни агента — тут «відкритих немає»");
  assert.match(commentsPanelHTML(st({ snapshot: { ...snapshot, comments: [COMMENTS[5]] }, expanded: { closed: false } })), new RegExp(`${t("cmxEmptyOpen")}[\\s\\S]*data-val="closed"`), "лише закриті: рядок і розділ");
  const evil = commentsPanelHTML(st({ snapshot: { ...snapshot, comments: [C({ id: "x", n: 9, _aud: "project", text: "<img src=x onerror=1>", author: '"><b>q' })] },
    pageTitle: () => "<s>стр</s>" }));
  assert.doesNotMatch(evil, /<img src=x|<b>q|<s>/);
  assert.match(evil, /&lt;img src=x onerror=1&gt;/);
});

test("rows: згорнутий — «N відповідей» без списку; розгорнутий — нитка з редагуванням відповідей, поле, мініатюра, нотатки", () => {
  const reps = [{ id: "r1", author: "Колега", text: "перша", ts: "28.11.2026 10:01" }, { id: "r2", author: "Анна", text: "друга", ts: "28.11.2026 10:02", agent: false }];
  const meta = { version: "3/welcome", shot: "data:image/png;base64,AAAA", viewport: { w: 1200, h: 800 }, ctx: { active: ["Крок 2"], heading: "Розділ" } };
  const snap = { ...snapshot, comments: [C({ id: "tm", n: 5, _aud: "project", text: "командний", replies: reps, meta, where: "offscreen" })] };
  const collapsed = commentsPanelHTML(st({ snapshot: snap }));
  assert.match(collapsed, new RegExp(t("cmtReplies", 2)));
  assert.doesNotMatch(collapsed, /cmt-reply|cmt-rta|cmt-shot|cmt-vp|cmt-note/);
  const ex = commentsPanelHTML(st({ snapshot: snap, selectedId: "tm", repliesOff: () => null, isOwnReply: () => true, canDeleteReply: () => true }));
  assert.match(row(ex, "tm"), /^ cmt-row[^"]* on[ "]/);
  assert.match(ex, /<ol class="cmt-replies">/);
  assert.match(ex, /data-act="cmtredit"/); assert.match(ex, /data-act="cmtrdel"/);
  assert.match(ex, /<textarea class="cmt-rta"/);
  assert.match(ex, /data-act="cmtshot"[^>]*><img src="data:image\/png/);
  assert.match(ex, /class="cmt-note"/); assert.match(ex, /cmt-vp/); assert.match(ex, /cmt-ctx/);
  assert.doesNotMatch(ex, /data-act="cmtthread"/, "перемикача нитки в рядковому вигляді нема — список завжди розгорнутий");
});

test("rows: клік у розгорнутому вмісті (поле, нитка, мініатюра) не вибирається як клік по рядку", () => {
  const reps = [{ id: "r1", author: "Колега", text: "перша", ts: "28.11.2026 10:01" }];
  const snap = { ...snapshot, comments: [C({ id: "tm", n: 5, _aud: "project", replies: reps })] };
  const ex = commentsPanelHTML(st({ snapshot: snap, selectedId: "tm", repliesOff: () => null }));
  const inner = ex.slice(ex.indexOf('<div class="cmt-rx"'));
  assert.match(inner, /^<div class="cmt-rx" data-act="cmtkeep"/);
  assert.ok(inner.indexOf("cmt-rta") > 0 && inner.indexOf("cmt-rta") < inner.indexOf("</div></div></div>"));
});

test("rows: редагування й питання «Видалити назавжди?» — на місці в рядку", () => {
  const ed = commentsPanelHTML(st({ ...FOLDED, editingId: "tm" }));
  assert.match(row(ed, "tm"), /<textarea class="cmt-edit" data-val="tm"/);
  assert.match(row(ed, "tm"), /data-act="cmteditsave"[\s\S]*data-act="cmteditcancel"/);
  assert.doesNotMatch(row(ed, "tm"), /data-act="cmtres"/);
  const dl = commentsPanelHTML(st({ ...FOLDED, delAsk: "tm" }));
  assert.match(row(dl, "tm"), /data-act="cmtdelno"[\s\S]*data-act="cmtdelyes" data-val="tm"/);
  assert.match(row(dl, "tm"), /^ cmt-row[^"]* on/);
  assert.match(row(commentsPanelHTML(st({ ...FOLDED, delAsk: "hand" })), "tm"), /data-act="cmtres"/, "інший рядок не зачеплено");
});

test("rows: знімок відсутній — завантаження/помилка як у типовій панелі; teamDown — смуга", () => {
  assert.match(commentsPanelHTML(st({ snapshot: null })), new RegExp(t("cmtLoading")));
  assert.match(commentsPanelHTML(st({ snapshot: null, down: "x" })), /role="alert"/);
  assert.match(commentsPanelHTML(st({ teamDown: "мережа" })), /cmt-teamdown/);
});

test("rows: без markHTML рядок і дії не падають (марки нема, кнопки лишаються)", () => {
  const h = commentsPanelHTML(st({ markHTML: undefined, agentState: undefined }));
  assert.match(row(h, "hand"), /data-act="cmtunassign"/);
  assert.match(row(h, "tm"), /data-act="cmtassign"/);
});

test("типова розмітка без rows не має ag-it; comments-view не імпортує agent-mark/agent-sources (їде в превʼю)", () => {
  for (const r of [undefined, false, "yes", 1]) assert.doesNotMatch(commentsPanelHTML({ ...st(), rows: r }), /class="ag-it/);
  assert.doesNotMatch(readFileSync(new URL("../app/comments-view.js", import.meta.url), "utf8"), /agent-mark|agent-sources|ds-[a-z]+\.js/);
});

// flow-2c: ревʼю Т-В19 — екранування плитки й data-cid, aria-pressed, порожній стан при пошуку
test("rows: автор `<x` і id з `\"` та `&` — літера плитки, data-cid і data-val екрановані", () => {
  const evilId = 'a"b&c';
  const h = commentsPanelHTML(st({ snapshot: { ...snapshot, comments: [C({ id: evilId, n: 9, _aud: "project", author: "<x" })] } }));
  assert.match(h, /<div class="ag-ic av">&lt;/, "літера плитки екранована");
  assert.doesNotMatch(h, /<div class="ag-ic av"><x|<x/);
  assert.match(h, /data-cid="a&quot;b&amp;c" data-act="cmtrow" data-val="a&quot;b&amp;c"/);
  assert.doesNotMatch(h, /data-cid="a"b/);
  assert.doesNotMatch(h, /data-val="a"b/);
});

test("rows: око `cmtpins` — aria-pressed відбиває pinsHidden", () => {
  const eye = (h) => h.match(/<button[^>]*data-act="cmtpins"[^>]*>/)[0];
  assert.match(eye(commentsPanelHTML(st())), /aria-pressed="false"/);
  assert.match(eye(commentsPanelHTML(st({ snapshot: { ...snapshot, pinsHidden: true } }))), /aria-pressed="true"/);
});

test("rows: пошук, що знаходить лише попередні/закриті — ні «Відкритих немає», ні «Немає збігів»", () => {
  for (const q of ["старий", "закритий"]) {
    const h = commentsPanelHTML(st({ query: q, ...FOLDED }));
    assert.doesNotMatch(h, new RegExp(t("cmxEmptyOpen")), `«${q}»: порожній стан не показується`);
    assert.doesNotMatch(h, new RegExp(t("cmtNoMatch")), `«${q}»: збіги є`);
    assert.match(h, /data-act="cmtsec"/, `«${q}»: розділ видно`);
  }
});

// flow-2g Г1 поправка 2: «+» у шапці «Коментарів» прибрано (без дії: C озброєно весь час, поки панель відкрита).
test("поправка 2: rows — шапка без «+» (cmtnew), навіть з add:true", () => {
  assert.ok(!commentsPanelHTML(st()).includes('data-act="cmtnew"'));
  assert.ok(!commentsPanelHTML(st({ add: true })).includes('data-act="cmtnew"'));
  assert.match(commentsPanelHTML(st()), /data-act="cmtpins"/);
});

test("піни (спека пінів 4): pinHTML(c, fresh) — іконка рядка замість плитки, без крапки; порожньо чи без хука — плитка з літерою", () => {
  const calls = [];
  const pinHTML = (c, fresh) => { calls.push([c.id, fresh]); return c.id === "tm" ? "" : `<b class="pn">${c.n}</b>`; };
  const h = commentsPanelHTML(st({ fresh: new Set(["hand"]), pinHTML }));
  assert.match(row(h, "hand"), /^[^>]*>\s*<div class="ag-ic ag-ic--bubble"><b class="pn">4<\/b><\/div>/, "номер замість літери; «нове» каже тон і розділ «Нове» (М11)");
  assert.doesNotMatch(row(h, "hand"), /ag-dot|ag-ic av/);
  assert.match(row(h, "tm"), /<div class="ag-ic av">А<\/div>/, "порожній рядок від хука — плитка як була");
  assert.deepEqual(calls.filter(([id]) => id === "hand" || id === "tm"), [["hand", true], ["tm", false]], "fresh — чи рядок у розділі «Нове»");
  assert.match(row(commentsPanelHTML(st({ fresh: new Set(["hand"]) })), "hand"), /<div class="ag-ic av">А<i class="ag-dot"/, "без хука — як було");
});
