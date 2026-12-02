/* Картка коментаря (спека компонентів, 3.2; спека пінів 3.2): номер — бульбашка піна, автор, час, текст — від викликача й
   екрановані; нова, вирішена й «агент чекає» — ще й бейджем або міткою з підписом (М11); ключ FLIP для «вирішити» (5.5);
   відповіді — список; дії — довірена розмітка. */
import assert from "node:assert/strict";
import test from "node:test";
import { commentHTML, replyHTML } from "../app/ds-comment.js";
import { textOf } from "./_ds-html.mjs";

const C = { id: "c1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky." };

test("картка: article з ключем FLIP, номер, автор, час, текст; attrs на корені", () => {
  assert.equal(commentHTML({ ...C, attrs: 'data-act="cmt"' }),
    '<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-act="cmt"><header class="ds-cmt__head">'
    + '<span class="ds-bubble"><span class="ds-bubble__n">3</span></span><span class="ds-cmt__who">Anna</span><span class="ds-cmt__when">12:04</span></header><p class="ds-cmt__text">Make the header sticky.</p></article>');
  assert.throws(() => commentHTML({ ...C, id: "" }), /id/);
  assert.throws(() => commentHTML({ ...C, n: 0 }), /number/);
});

test("нова — data-new і бейдж із підписом; вирішена — клас і мітка з іконкою й підписом (М11); без підписів — помилка", () => {
  const fresh = commentHTML({ ...C, isNew: true, newLabel: "New" });
  assert.match(fresh, /^<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-new>/);
  assert.match(fresh, /<span class="ds-badge ds-badge--accent ds-badge--sm" data-ds-new>New<\/span><span class="ds-cmt__when">/);
  const done = commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" });
  assert.match(done, /^<article class="ds-cmt ds-cmt--resolved"/);
  assert.match(done, /<span class="ds-cmt__done"><svg[^>]*><use href="#i-check"[\s\S]*?<\/svg>Resolved<\/span>/);
  assert.throws(() => commentHTML({ ...C, isNew: true }), /newLabel/);
  assert.throws(() => commentHTML({ ...C, resolved: true }), /resolvedLabel/);
});

test("номер — бульбашка: нова — чорнило, вирішена — «готово», агент — чорнило з маркою, агент чекає — бурштин і бейдж (М11)", () => {
  const bubble = (html) => html.match(/<span class="ds-bubble[^"]*"[^>]*>[\s\S]*?<\/span><\/span>/)[0];
  assert.match(bubble(commentHTML({ ...C, isNew: true, newLabel: "New" })), /^<span class="ds-bubble ds-bubble--ink">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" })), /^<span class="ds-bubble ds-bubble--done">/);
  assert.equal(bubble(commentHTML({ ...C, markHTML: "<svg></svg>" })),
    '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span><span class="ds-bubble__n">3</span></span>');
  const ask = commentHTML({ ...C, markHTML: "<svg></svg>", isNew: true, newLabel: "New", ask: true, askLabel: "Needs your answer" });
  assert.match(bubble(ask), /^<span class="ds-bubble ds-bubble--ask">/, "бурштин гучніший за «нове»");
  assert.match(ask, /<span class="ds-badge ds-badge--warn ds-badge--sm" data-ds-ask>Needs your answer<\/span><span class="ds-cmt__when">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved", ask: true, askLabel: "x" })), /ds-bubble--done/, "вирішена — «готово»");
  assert.throws(() => commentHTML({ ...C, ask: true }), /askLabel/);
});

test("відповіді — список під текстом, дії — рядок після; відповідь — ключ, автор, нова з бейджем", () => {
  const r = replyHTML({ id: "r1", author: "AI", time: "12:10", text: "Done.", isNew: true, newLabel: "New" });
  assert.equal(r, '<li class="ds-cmt__reply" data-reply="r1"><div class="ds-cmt__rhead"><span class="ds-cmt__who">AI</span>'
    + '<span class="ds-badge ds-badge--accent ds-badge--sm">New</span><span class="ds-cmt__when">12:10</span></div><p class="ds-cmt__text">Done.</p></li>');
  const html = commentHTML({ ...C, repliesHTML: r, actionsHTML: "<button>Resolve</button>" });
  assert.match(html, /<p class="ds-cmt__text">Make the header sticky\.<\/p><ol class="ds-cmt__replies"><li class="ds-cmt__reply"[\s\S]*<\/ol><div class="ds-cmt__acts"><button>Resolve<\/button><\/div><\/article>$/);
  assert.throws(() => replyHTML({ author: "x" }), /id/);
  assert.throws(() => replyHTML({ id: "r", isNew: true }), /newLabel/);
});

test("жодного власного тексту: усе від викликача, екрановане", () => {
  assert.equal(textOf(commentHTML({ id: "x", n: 1, author: "<a>", time: "<t>", text: "<p>" })), "1&lt;a&gt;&lt;t&gt;&lt;p&gt;");
  assert.equal(textOf(replyHTML({ id: "r", author: "<a>", text: "<p>" })), "&lt;a&gt;&lt;p&gt;");
});
