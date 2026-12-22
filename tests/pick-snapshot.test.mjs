/* Елемент макета → селектор, назва, знімок; перелік вибраного на задачу (B3b). Вузли тут — прості обʼєкти з тими самими полями, що читає модуль. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LIMITS, addContext, attrValue, bytesOf, contextItem, labelOf, selectorOf, snapshotOf } from "../app/pick-snapshot.js";
import { CONTEXT_PREFIX, createContextStore } from "../app/context-store.js";

const text = (s) => ({ nodeType: 3, textContent: s, parentElement: null });
function el(localName, attrs = {}, ...kids) {
  const node = { nodeType: 1, localName, parentElement: null, childNodes: [], attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })) };
  node.hasAttribute = (n) => Object.hasOwn(attrs, n);
  for (const k of kids) { const c = typeof k === "string" ? text(k) : k; c.parentElement = node; node.childNodes.push(c); }
  node.children = node.childNodes.filter((c) => c.nodeType === 1);
  Object.defineProperty(node, "textContent", { get: () => node.childNodes.map((c) => c.textContent).join("") });
  return node;
}

test("селектор: від простого id; однакові брати — з номером; дивний id не береться", () => {
  const b = el("button", {}, "Два");
  el("body", {}, el("div", { id: "hero" }, el("button", {}, "Раз"), b));
  assert.equal(selectorOf(b), "#hero > button:nth-of-type(2)");
  const p = el("p");
  el("body", {}, el("section", { id: "1 bad\"" }, p));
  assert.equal(selectorOf(p), "body > section > p");
});

test("задовгий селектор втрачає верхні ланки, ціль лишається", () => {
  const leaf = el("span");
  let n = leaf;
  for (let i = 0; i < 60; i++) n = el("article", {}, n);
  const s = selectorOf(leaf);
  assert.ok(s.length <= LIMITS.selector);
  assert.ok(s.endsWith("> article > span"));
});

test("назва: aria-label, alt, title, власний текст; один рядок, обрізана з трикрапкою", () => {
  assert.equal(labelOf(el("button", { "aria-label": "Закрити" }, "×")), "button «Закрити»");
  assert.equal(labelOf(el("img", { alt: "Лого" })), "img «Лого»");
  assert.equal(labelOf(el("p", {}, "  a \n b\u2028c\u200b ")), "p «a b c»");
  assert.equal(labelOf(el("div")), "div");
  assert.ok(labelOf(el("p", {}, "x".repeat(500))).length <= LIMITS.label);
});

test("знімок: без коду, обробників, набраного, прихованих і вбудованих даних", () => {
  const h = snapshotOf(el("form", { onsubmit: "x()", action: "javascript:1" },
    el("script", {}, "SECRET1"), el("style", {}, "SECRET2"), el("input", { type: "hidden", value: "SECRET3" }), el("div", { hidden: "" }, "SECRET4"),
    el("input", { value: "SECRET5", checked: "" }), el("textarea", {}, "SECRET6"), el("img", { src: "data:image/png;base64,SECRET7", alt: "a\"'<" }),
    el("div", { "data-deai-marks": "" }, "SECRET8"), "Купити <тут> & там")).html;
  assert.doesNotMatch(h, /SECRET|onsubmit|javascript|value=|checked/);
  assert.match(h, /src="data:\(removed\)"/);
  assert.match(h, /alt="a&quot;&#x27;&lt;"/);
  assert.match(h, /Купити &lt;тут&gt; &amp; там<\/form>$/);
  assert.equal(snapshotOf(el("p", {}, `"a" 'b' &quot;`)).html, `<p>"a" 'b' &amp;quot;</p>`, "у тексті лапки лишаються як є — так міряє сервер");
});

test("великий елемент обрізається: межа тримається, теги закриті, позначка є", () => {
  const big = el("ul", {}, ...Array.from({ length: 200 }, (_, i) => el("li", { class: "row" }, `пункт ${i} & ще`)));
  const { html, trimmed } = snapshotOf(big);
  assert.equal(trimmed, true);
  assert.ok(html.length <= LIMITS.html, String(html.length));
  assert.match(html, /<\/li><\/ul>$/);
  assert.equal((html.match(/<li/g) || []).length, (html.match(/<\/li>/g) || []).length);
  assert.doesNotMatch(html, /&[a-z]*…/);
  assert.equal(snapshotOf(el("ul", {}, ...Array.from({ length: 400 }, () => el("li", { class: "row" })))).trimmed, true, "обрізано на тезі, без жодного тексту");
  assert.equal(snapshotOf(el("p", {}, "ok")).trimmed, false);
  assert.ok(snapshotOf(el("p", {}, "я".repeat(9000))).html.length <= LIMITS.html);
});

test("перелік: пʼять влазять, шостий і завеликий разом — названа відмова без зміни; той самий елемент замінюється", () => {
  const item = (n, html = "<p>x</p>") => ({ selector: `#a${n}`, label: "p", page: "it1", html });
  let list = [];
  for (let i = 0; i < 5; i++) list = addContext(list, item(i)).list;
  assert.equal(list.length, 5);
  assert.deepEqual(addContext(list, item(9)), { list, error: "context-count" });
  const again = addContext(list, item(2, "<p>new</p>"));
  assert.equal(again.list[2].html, "<p>new</p>");
  assert.equal(again.list.length, 5);
  const big = [0, 1, 2].map((i) => item(i, "ї".repeat(LIMITS.html)));
  assert.equal(addContext(big, item(3, "ї".repeat(LIMITS.html))).error, "context-total");
  assert.ok(bytesOf(big) <= LIMITS.total);
  assert.equal(contextItem(el("p", {}, "t"), { page: "it2\n" }).page, "it2");
});

test("числа ті самі, що на сервері", () => {
  const py = readFileSync(new URL("../app/agent_context.py", import.meta.url), "utf8");
  const num = (name) => Function(`return ${new RegExp(`^${name} = ([0-9 *]+)`, "m").exec(py)[1]}`)();
  assert.deepEqual([num("MAX_ELEMENTS"), num("HTML_MAX"), num("SELECTOR_MAX"), num("LABEL_MAX"), num("PAGE_MAX"), num("TOTAL_MAX")],
    [LIMITS.elements, LIMITS.html, LIMITS.selector, LIMITS.label, LIMITS.page, LIMITS.total]);
});

test("сховище: на задачу, переживає новий обʼєкт, прийняте зникає, вибране за час запиту лишається", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const a = createContextStore({ storage });
  const item = (n) => ({ selector: `#a${n}`, label: "p", page: "it1", html: "<p></p>" });
  assert.equal(a.add("s|t", item(1)), null);
  assert.equal(a.get("s|other").length, 0);
  const b = createContextStore({ storage });
  assert.equal(b.get("s|t").length, 1);
  const going = b.get("s|t").slice();
  b.add("s|t", item(2));
  b.sent("s|t", going);
  assert.deepEqual(b.get("s|t").map((x) => x.selector), ["#a2"]);
  b.restore("s|t", [item(1), { selector: 5 }]);
  assert.deepEqual(b.get("s|t").map((x) => x.selector), ["#a1", "#a2"]);
  b.remove("s|t", 0);
  b.remove("s|t", 0);
  assert.equal(map.has(`${CONTEXT_PREFIX}s|t`), false, "порожній перелік не лишає ключа");
  map.set(`${CONTEXT_PREFIX}s|x`, "{broken");
  assert.deepEqual(createContextStore({ storage }).get("s|x"), []);
  assert.doesNotThrow(() => createContextStore({ storage: { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } } }).add("k", item(1)));
});

/* Назва чипа й знімок ідуть одним обходом: сервер не знає, що сховане чи набране, тож це єдиний вартовий. */
const SECRET = "SECRET";
const leaky = () => [el("script", {}, SECRET), el("style", {}, SECRET), el("template", {}, SECRET), el("div", { hidden: "" }, SECRET), el("input", { type: "hidden", value: SECRET }),
  el("textarea", {}, SECRET), el("div", { contenteditable: "" }, el("b", {}, SECRET)), el("div", { "data-deai-marks": "" }, SECRET), el("div", { "data-comment-layer": "" }, SECRET),
  el("div", { "data-canvas-inspector": "" }, SECRET), el("div", { id: "cl-down" }, SECRET), el("section", {}, el("div", {}, el("script", {}, SECRET)))];
const both = (node) => `${labelOf(node)}\n${snapshotOf(node).html}`;

test("код, стиль, приховане, набране, редаговане, наші шари — ні в назві, ні в знімку, на будь-якій глибині", () => {
  for (const node of leaky()) {
    assert.doesNotMatch(both(el("div", {}, node)), /SECRET/, node.localName);
    assert.doesNotMatch(both(node), /SECRET/, `вибраний сам: ${node.localName}`);
  }
  assert.equal(labelOf(el("div", {}, el("script", {}, SECRET), el("p", {}, "Видно"))), "div «Видно»");
});

test("вибране всередині редагованого блоку набрала людина: ні назви з тексту, ні вмісту; `contenteditable=false` — звичайна сторінка", () => {
  const p = el("p", { title: "Абзац" }, SECRET);
  el("div", { contenteditable: "true" }, p);
  assert.equal(labelOf(p), "p «Абзац»");
  assert.doesNotMatch(snapshotOf(p).html, /SECRET/);
  const bare = el("span", {}, SECRET);
  el("div", { contenteditable: "plaintext-only" }, el("p", {}, bare));
  assert.equal(labelOf(bare), "span");
  const fixed = el("p", {}, "видно");
  el("div", { contenteditable: "false" }, fixed);
  assert.equal(labelOf(fixed), "p «видно»");
  assert.equal(labelOf(el("textarea", {}, SECRET)), "textarea");
});

test("`display:none` — не в назві, але в знімку: це будова сторінки", () => {
  const gone = el("p", {}, "сховане стилем");
  const box = el("div", {}, gone, el("p", {}, "видно"));
  const doc = { defaultView: { getComputedStyle: (n) => ({ display: n === gone ? "none" : "block" }) } };
  for (const n of [box, gone]) n.ownerDocument = doc;
  assert.equal(labelOf(box), "div «видно»");
  assert.match(snapshotOf(box).html, /сховане стилем/);
});

test("одне правило для атрибута на обох боках: спільна фікстура", () => {
  for (const [name, value, want] of JSON.parse(readFileSync(new URL("./fixtures/pick-attr-cases.json", import.meta.url), "utf8"))) {
    assert.equal(attrValue(name, value), want, `${name}=${value}`);
  }
  assert.equal(snapshotOf(el("a", { href: "/x?t=SECRET", "data-k": "a b", class: "cl-hl" }, "go")).html, '<a href="/x" data-k="">go</a>');
  assert.doesNotMatch(both(el("img", { alt: "data:text/plain,SECRET" })), /SECRET/);
});

test("половинки емодзі не буває: ріжемо по знаках, чужу одиночну прибираємо; U+2028 — пропуск", () => {
  const whole = (s) => !/\p{Cs}/u.test(s);
  for (let pad = 40; pad < 52; pad++) assert.ok(whole(labelOf(el("button", {}, `${"a".repeat(pad)}😀 tail`))), `назва ${pad}`);
  for (let pad = 0; pad < 4; pad++) assert.ok(whole(snapshotOf(el("p", {}, `${"x".repeat(pad)}${"😀".repeat(2000)}`)).html), `знімок ${pad}`);
  for (let pad = 8; pad < 20; pad++) assert.ok(whole(labelOf(el(`x-${"t".repeat(58)}`, {}, `${"a".repeat(pad)}😀😀 tail`))), `довгий тег ${pad}`);
  assert.ok(whole(labelOf(el("p", {}, "a\ud83d"))));
  assert.ok(whole(snapshotOf(el("p", { title: "b\udc00" }, "a\ud83d")).html));
  let leaf = el("x-я😀");
  for (let i = 0; i < 80; i++) leaf = el("x-😀😀😀", {}, leaf);
  assert.ok(whole(selectorOf(leaf.childNodes[0], 7)));
  assert.equal(snapshotOf(el("p", {}, "a\u2028b")).html, "<p>a b</p>");
});

test("повернуте з черги стає поруч із вибраним без стелі: відмову назве відправка; вибране тепер перемагає", () => {
  const store = createContextStore();
  const item = (n, label = "p") => ({ selector: `#a${n}`, label, page: "it1", html: "<p></p>" });
  for (const n of [1, 2, 3]) store.add("k", item(n, "new"));
  store.restore("k", [3, 4, 5, 6, 7].map((n) => item(n, "old")));
  assert.deepEqual(store.get("k").map((x) => [x.selector, x.label]), [["#a4", "old"], ["#a5", "old"], ["#a6", "old"], ["#a7", "old"], ["#a1", "new"], ["#a2", "new"], ["#a3", "new"]]);
});
