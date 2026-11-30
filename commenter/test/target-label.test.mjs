/**
 * Ціль у формі піна (flow-2g1u, UI-13): коли хост дав `labels().tagNames`, відома роль показується назвою («посилання»), а не сирим тегом.
 * Без `tagNames` (превʼю, інші хости) і без `themed` розмітка байт у байт як досі. Чисті функції дістаємо з джерела без DOM.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const grab = (re, what) => { const m = src.match(re); assert.ok(m, `у comment-layer.js немає ${what}`); return m[0]; };
const fillLabelSrc = grab(/ {2}function fillLabel\([\s\S]*?\n {2}\}/, "fillLabel");
const escSrc = grab(/ {2}function esc\(s\) \{[^\n]*\}/, "esc");
const keysSrc = grab(/ {2}const LABEL_KEYS = \[[^\]]*\];/, "LABEL_KEYS");
const thSrc = grab(/ {4}_targetHTML\(L, tag, text\) \{[\s\S]*?\n {4}\},/, "_targetHTML");
const lbSrc = grab(/ {4}_labels\(\) \{[\s\S]*?\n {4}\},/, "_labels");
// eslint-disable-next-line no-new-func
const mk = new Function(`${escSrc}\n${fillLabelSrc}\n${keysSrc}\nreturn { ${thSrc.replace(/,\s*$/, "")}, ${lbSrc.replace(/,\s*$/, "")} };`)();

const NAMES = { a: "посилання", button: "кнопка" };
const T = "{tag} «{text}»";
const ctx = (themed) => ({ _sh: { classList: { contains: (c) => c === "themed" && themed } } });
const html = (themed, L, tag, text) => mk._targetHTML.call(ctx(themed), L, tag, text);

assert.equal(html(true, { target: T, tagNames: NAMES }, "a", "liga360"), "посилання «liga360»", "1: відома роль — назва");
assert.ok(!html(true, { target: T, tagNames: NAMES }, "a", "liga360").includes("<code>"));
assert.equal(html(true, { target: T, tagNames: NAMES }, "span", "liga360"), "«liga360»", "2: невідомий тег з текстом — лише текст");
assert.equal(html(true, { target: T, tagNames: NAMES }, "span", ""), "<code>span</code>", "3: невідомий тег без тексту — сам тег, ціль не порожня");
assert.equal(html(true, { target: T }, "a", "liga360"), "<code>a</code> «liga360»", "4: без tagNames — як було");
assert.equal(html(false, { target: T }, "a", "liga360"), "&lt;a&gt; «liga360»", "5: без themed — як було");
assert.equal(html(false, { target: T, tagNames: NAMES }, "a", "liga360"), "&lt;a&gt; «liga360»", "5б: tagNames без themed ігнорується");
assert.equal(html(true, { target: "{tag}{text}", tagNames: NAMES }, "span", "x"), "x", "7: пробіл на початку не лишається, коли tagNames задано");
assert.equal(html(true, { target: " {tag} ", tagNames: NAMES }, "span", "x"), "", "7б: trim лише з tagNames");
assert.equal(html(true, { target: " {text}", tagNames: NAMES }, "span", "x"), "x");
assert.equal(html(true, { target: " {text}" }, "span", "x"), " x", "7в: без tagNames trim не застосовується");
assert.equal(html(true, { tagNames: NAMES }, "a", "q"), "<code>a</code> · “q”", "без шаблону target — як було");
assert.equal(html(true, { target: T, tagNames: NAMES }, "toString", "q"), "«q»", "прототипні імена не проходять");

const labels = (o) => mk._labels.call({ _hostOpts: { labels: () => o } });
assert.deepEqual(labels({ tagNames: { a: "x", b: 5, c: "" } }).tagNames, { a: "x" }, "6: лише непорожні рядки");
assert.ok(!("tagNames" in labels({ tagNames: "nope" })), "6: не об'єкт — ключа нема");
assert.ok(!("tagNames" in labels({ tagNames: null })));
assert.ok(!("tagNames" in labels({ target: T })));
assert.equal(labels({ target: T, tagNames: { a: "x" } }).target, T);
