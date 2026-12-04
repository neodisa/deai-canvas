/* Поле відповіді (спека пінів 3.3): коробка 32 px, на фокусі — три рядки, росте до восьми; «Скасувати» й «Надіслати» —
   28 px у підвалі поля. Тут — будівник (розмітка, стани, помилки, жодного власного тексту) і клавіші (`replyKey`, чиста
   функція); решта контролера — наживо у вітрині: `tests/live/ds-gallery.test.mjs` і `ds-motion.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { replyFieldHTML, replyKey, attachReplyField, growReply } from "../app/ds-reply.js";
import { textOf } from "./_ds-html.mjs";

const F = { id: "c1", placeholder: "Reply…", sendLabel: "Send", cancelLabel: "Cancel" };

test("закрите поле: коробка з адресою, textarea з підписом, підвал inert, «Надіслати» вимкнена; attrs — на корені", () => {
  assert.equal(replyFieldHTML({ ...F, attrs: 'data-x="1"' }),
    '<div class="ds-reply" data-reply-for="c1" data-x="1"><textarea class="ds-reply__ta" rows="1" placeholder="Reply…" aria-label="Reply…"></textarea>'
    + '<div class="ds-reply__foot" inert><div class="ds-reply__clip"><div class="ds-reply__bar">'
    + '<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm" data-reply-act="cancel"><span class="ds-btn__label">Cancel</span></button>'
    + '<button type="button" class="ds-btn ds-btn--primary ds-btn--sm" disabled data-reply-act="send"><span class="ds-btn__label">Send</span></button>'
    + "</div></div></div></div>");
});

test("чернетка або `open` — поле відкрите, підвал живий; з текстом «Надіслати» ввімкнена; підказки під полем нема", () => {
  const html = replyFieldHTML({ ...F, value: "Only <b>desktop</b>?", keys: "⌘↵", hint: "to send" });
  assert.match(html, /^<div class="ds-reply" data-reply-for="c1" data-open>/);
  assert.match(html, />Only &lt;b&gt;desktop&lt;\/b&gt;\?<\/textarea><div class="ds-reply__foot"><div class="ds-reply__clip">/);
  assert.match(html, /<div class="ds-reply__bar"><button type="button" class="ds-btn ds-btn--ghost ds-btn--sm" data-reply-act="cancel">/,
    "підвал — одразу «Скасувати» й «Надіслати»: підказки «⌘↵» нема (рішення власника 04.12.2026), старі `keys` / `hint` нічого не малюють");
  assert.doesNotMatch(html, /ds-reply__hint|ds-kbd|to send/);
  assert.doesNotMatch(html, / disabled/);
  assert.match(replyFieldHTML({ ...F, open: true }), /^<div class="ds-reply" data-reply-for="c1" data-open>[\s\S]*<div class="ds-reply__foot"><div/);
  assert.match(replyFieldHTML({ ...F, value: "   " }), /^<div class="ds-reply" data-reply-for="c1"><textarea[^>]*>   <\/textarea><div class="ds-reply__foot" inert>/,
    "самі пробіли — не чернетка");
});

test("без адреси чи підписів — помилка; жодного власного тексту, усе екрановане", () => {
  assert.throws(() => replyFieldHTML({ ...F, id: "" }), /id/);
  for (const k of ["placeholder", "sendLabel", "cancelLabel"]) assert.throws(() => replyFieldHTML({ ...F, [k]: "" }), new RegExp(k));
  assert.equal(textOf(replyFieldHTML({ ...F, value: "<v>" })), "&lt;v&gt;CancelSend");
});

test("клавіші: ⌘↵ і Ctrl+↵ надсилають завжди; Enter — лише з enterSends, без Shift і Alt, не під час IME; Esc — esc", () => {
  const k = (e, o) => replyKey({ key: "Enter", ...e }, o);
  assert.equal(k({ metaKey: true }), "send");
  assert.equal(k({ ctrlKey: true }), "send");
  assert.equal(k({}), null, "Enter без enterSends — новий рядок");
  assert.equal(k({}, { enterSends: true }), "send");
  assert.equal(k({ shiftKey: true }, { enterSends: true }), null, "Shift+Enter — новий рядок");
  assert.equal(k({ altKey: true }, { enterSends: true }), null);
  assert.equal(k({ isComposing: true }, { enterSends: true }), null, "IME складає символ");
  assert.equal(k({ keyCode: 229, metaKey: true }), null, "IME — і з ⌘");
  assert.equal(replyKey({ key: "Escape" }), "esc");
  assert.equal(replyKey({ key: "a" }), null);
});

test("IME раніше за Esc: Escape під час складання символу — не esc", () => {
  assert.equal(replyKey({ key: "Escape", isComposing: true }), null);
  assert.equal(replyKey({ key: "Escape", keyCode: 229 }), null);
  assert.equal(replyKey({ key: "Escape" }), "esc");
});

test("mousedown на кнопках підвалу гасить втрату фокусу (Safari/Firefox-mac); лише на root, destroy знімає", () => {
  const map = new Map();
  const root = { addEventListener: (t, f) => map.set(t, f), removeEventListener: (t, f) => { if (map.get(t) === f) map.delete(t); }, contains: () => false };
  const h = attachReplyField(root);
  const ev = (hit) => { const e = { target: { closest: (s) => (hit && s === ".ds-reply__foot button" ? {} : null) }, prevented: 0, preventDefault() { this.prevented++; } }; return e; };
  const onButton = ev(true), elsewhere = ev(false);
  map.get("mousedown")(onButton);
  map.get("mousedown")(elsewhere);
  assert.equal(onButton.prevented, 1);
  assert.equal(elsewhere.prevented, 0);
  h.destroy();
  assert.equal(map.has("mousedown"), false);
  assert.equal(map.size, 0);
});

test("чернетка з провідним переводом рядка: парсер з'їдає один LF, тож додаємо його лише тоді", () => {
  assert.match(replyFieldHTML({ ...F, value: "\nрядок" }), />\n\nрядок<\/textarea>/);
  assert.match(replyFieldHTML({ ...F, value: "\r\nрядок" }), />\n\r\nрядок<\/textarea>/);
  assert.match(replyFieldHTML({ ...F, value: "x" }), />x<\/textarea>/);
});

test("не рядкове value не кидає: null — порожнє закрите, 5 — чернетка «5»", () => {
  assert.doesNotThrow(() => replyFieldHTML({ ...F, value: null }));
  assert.equal(replyFieldHTML({ ...F, value: null }), replyFieldHTML(F));
  const five = replyFieldHTML({ ...F, value: 5 });
  assert.match(five, /data-open>/);
  assert.match(five, />5<\/textarea>/);
  assert.doesNotMatch(five, / disabled/);
});

test("growReply: max-height: none — без NaN у style.height, ріст без стелі", () => {
  const mk = (maxHeight, scrollHeight) => {
    const attrs = new Set();
    return { style: {}, scrollHeight, attrs, toggleAttribute: (n, on) => (on ? attrs.add(n) : attrs.delete(n)),
      ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight }) } } };
  };
  const none = mk("none", 400);
  growReply(none);
  assert.equal(none.style.height, "400px");
  assert.equal(none.attrs.has("data-scroll"), false);
  const capped = mk("158px", 400);
  growReply(capped);
  assert.equal(capped.style.height, "158px");
  assert.equal(capped.attrs.has("data-scroll"), true);
});

test("ДС не тримає підказки поля: ні правила `.ds-reply__hint`, ні клавіші у вітрині (рішення власника 04.12.2026)", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("ds.css"), /ds-reply__hint/);
  assert.doesNotMatch(read("ds-reply.js"), /hint|kbdHTML/);
  assert.doesNotMatch(read("ds-gallery.js"), /keys: "(?:⌘↵|↵)"|hint: "to send"/);
});
