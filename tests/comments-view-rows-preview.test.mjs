// Рядки панелі «Коментарі» у превʼю (рішення власника 04.12.2026, варіант A): `commentsPanelHTML(st)` з `rows: true, preview: true`.
// Без `preview: true` рядки — як у Deai, байт у байт (`tests/comments-view-rows.test.mjs`).
import assert from "node:assert/strict";
import test from "node:test";
import { commentsPanelHTML } from "../app/comments-view.js";
import { setLang, t } from "../app/i18n.js";

setLang("uk");
const C = (o) => ({ id: o.id, n: o.n, text: o.text || "т", author: "Анна", ts: "04.12.2026 10:00", status: o.status || "open", scope: o.scope || "current",
  where: "here", iter: "3", meta: {}, replies: [] });
const COMMENTS = [C({ id: "mine", n: 4 }), C({ id: "other", n: 3 }), C({ id: "old", n: 2, scope: "earlier" }), C({ id: "done", n: 1, status: "resolved" })];
const ACTIONS = { any: ["cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] };
const st = (o = {}) => ({ rows: true, preview: true, snapshot: { iteration: "3", comments: COMMENTS }, query: "", selectedId: null, editingId: null, delAsk: null,
  expanded: { earlier: true, closed: true }, fresh: null, teamDown: null, down: null, isOwn: (c) => c.id === "mine" || c.id === "old" || c.id === "done",
  actions: ACTIONS, adding: false, emptyKey: "cmtEmptyPlus", ...o });
const ids = (html) => [...html.matchAll(/class="ag-it[^"]*" data-cid="([^"]+)"/g)].map((m) => m[1]);
const row = (html, id) => html.split('<div class="ag-it').find((x) => x.includes(`data-cid="${id}"`)) ?? "";
const acts = (html, id) => [...(/<div class="ag-act">([\s\S]*?)<\/div>/.exec(row(html, id))?.[1] ?? "").matchAll(/data-act="(cmt[a-z]+)"/g)].map((m) => m[1]);

test("preview: усі коментарі, не лише командні (`_aud` у превʼю нема); без `preview` — як у Deai: лише ранні (обох адресатів)", () => {
  assert.deepEqual(ids(commentsPanelHTML(st())), ["mine", "other", "old", "done"]);
  assert.deepEqual(ids(commentsPanelHTML(st({ preview: undefined }))), ["old"]);
});

test("preview: дії рядка — фільтр прав, як у картках: свій відкритий — змінити й видалити; чужий — нічого; закриті — нічого; ранній свій — лише видалити", () => {
  const h = commentsPanelHTML(st());
  assert.deepEqual(acts(h, "mine"), ["cmtedit", "cmtdel"]);
  assert.deepEqual(acts(h, "other"), []);
  assert.deepEqual(acts(h, "done"), []);
  assert.deepEqual(acts(h, "old"), ["cmtdel"]);
  assert.doesNotMatch(row(h, "other"), /class="ag-act"/, "порожньої смуги дій нема");
  for (const bad of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(h.includes(`data-act="${bad}"`), false, bad);
});

test("preview: «+» у шапці перед оком, `aria-pressed` за `adding`; без булевого `adding` — нема", () => {
  assert.match(commentsPanelHTML(st({ adding: true })), new RegExp(`<span class="ag-title">${t("cmtTitle")}</span><button type="button" class="ag-ib" data-act="cmtadd" aria-label="${t("prevAddCmt")}" title="${t("prevAddCmt")}" aria-pressed="true">`));
  assert.match(commentsPanelHTML(st()), /data-act="cmtadd"[^>]*aria-pressed="false"[\s\S]*?data-act="cmtpins"/);
  assert.doesNotMatch(commentsPanelHTML(st({ adding: undefined })), /cmtadd/);
  /* 0.42 (доводка): оболонка теж малює «+» (приціл команди) — умова лише булевий `adding`, не `preview`. */
  assert.match(commentsPanelHTML(st({ preview: undefined, adding: true })), /data-act="cmtadd"[^>]*aria-pressed="true"/);
  assert.match(commentsPanelHTML(st({ preview: undefined, adding: false })), /<span class="ag-title">[^<]*<\/span><button type="button" class="ag-ib" data-act="cmtadd"[\s\S]*?data-act="cmtpins"[\s\S]*?data-act="cmtsearch"[\s\S]*?data-act="comments"/);
});

test("preview: порожньо зовсім — текст `emptyKey`; є лише закриті — «Відкритих немає», як у Deai; запит без збігів — «Нічого не знайдено»", () => {
  const none = commentsPanelHTML(st({ snapshot: { iteration: "3", comments: [] } }));
  assert.match(none, new RegExp(`<div class="ag-empty"><span>${t("cmtEmptyPlus").replace(/[+.]/g, "\\$&")}</span></div>`));
  const closedOnly = commentsPanelHTML(st({ snapshot: { iteration: "3", comments: [COMMENTS[3]] } }));
  assert.match(closedOnly, new RegExp(t("cmxEmptyOpen")));
  assert.doesNotMatch(closedOnly, new RegExp(t("cmtEmptyPlus").replace(/[+.]/g, "\\$&")));
  assert.match(commentsPanelHTML(st({ query: "якийсь-нема" })), new RegExp(t("cmtNoMatch")));
});

test("без `preview: true` опції превʼю рядки не читають — вивід Deai той самий байт у байт", () => {
  const deai = { snapshot: { iteration: "3", comments: COMMENTS.map((c) => ({ ...c, _aud: "project" })) } };
  const plain = commentsPanelHTML(st({ preview: undefined, isOwn: undefined, actions: undefined, adding: undefined, emptyKey: undefined, ...deai }));
  assert.equal(commentsPanelHTML(st({ preview: undefined, adding: undefined, ...deai })), plain);
  assert.equal(commentsPanelHTML(st({ preview: false, adding: undefined, ...deai })), plain);
});
