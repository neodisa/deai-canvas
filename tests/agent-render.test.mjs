// Рендерер тексту агента: абзаци, списки, код, посилання текстом — і жодного HTML з вхідного тексту.
import assert from "node:assert/strict";
import test from "node:test";
import { renderText } from "../app/agent-render.js";

test("порожній і пробільний текст — нічого", () => {
  assert.equal(renderText(""), "");
  assert.equal(renderText("  \n "), "");
  assert.equal(renderText(null), "");
});

test("абзаци розділені порожнім рядком, переноси всередині — <br>", () => {
  assert.equal(renderText("a\nb\n\nc"), '<p class="agc-p">a<br>b</p><p class="agc-p">c</p>');
});

test("маркований і нумерований списки", () => {
  assert.equal(renderText("- one\n- two"), '<ul class="agc-list"><li>one</li><li>two</li></ul>');
  assert.equal(renderText("1. one\n2) two"), '<ol class="agc-list"><li>one</li><li>two</li></ol>');
});

test("змішаний блок із дефісами й рядком без дефіса — абзац, не список", () => {
  assert.match(renderText("- one\ntwo"), /^<p class="agc-p">/);
});

test("рядковий код екранується і не розбирається далі", () => {
  assert.equal(renderText("use `<b>x</b>` now"), '<p class="agc-p">use <code class="agc-code">&lt;b&gt;x&lt;/b&gt;</code> now</p>');
});

test("блок коду зберігає вміст і не розбирає розмітку всередині", () => {
  assert.equal(renderText("```js\nlet a = '<i>';\n```"), `<pre class="agc-pre"><code>let a = '&lt;i&gt;';</code></pre>`);
});

test("посилання — лише текстом: ні <a>, ні href", () => {
  const out = renderText("see [docs](https://example.com/x?a=1&b=2) now");
  assert.equal(out, '<p class="agc-p">see docs (https://example.com/x?a=1&amp;b=2) now</p>');
  assert.doesNotMatch(out, /<a[\s>]|href=/i);
});

test("javascript: і data: адреси теж лише текст", () => {
  const out = renderText("[x](javascript:alert(1)) [y](data:text/html;base64,AAAA)");
  assert.doesNotMatch(out, /<a[\s>]|href=|<script/i);
});

test("XSS: теги, атрибути, SVG, обробники — усе екрановано", () => {
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script><svg onload=alert(3)> "quoted" \'single\'';
  const out = renderText(evil);
  assert.doesNotMatch(out, /<img|<script|<svg/i);
  assert.match(out, /&lt;img/);
  for (const bad of ["- " + evil, "1. " + evil, "`" + evil + "`", "```\n" + evil + "\n```", "[" + evil + "](http://x)"]) {
    assert.doesNotMatch(renderText(bad), /<(img|script|svg)/i, bad);
  }
});

test("незакритий блок коду й незакритий бектік не падають і не гублять текст", () => {
  assert.match(renderText("```\nopen"), /open/);
  assert.match(renderText("a `open"), /a `open/);
});

test("текст до й після блоку коду зберігається", () => {
  const out = renderText("before\n\n```\ncode\n```\n\nafter");
  assert.match(out, /^<p class="agc-p">before<\/p><pre/);
  assert.match(out, /<\/pre><p class="agc-p">after<\/p>$/);
});
