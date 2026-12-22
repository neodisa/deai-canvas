// Рендерер тексту агента: абзаци, списки, код, посилання текстом — і жодного HTML з вхідного тексту.
import assert from "node:assert/strict";
import test from "node:test";
import { renderText, plainText } from "../app/agent-render.js";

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

const P = (h) => `<p class="agc-p">${h}</p>`, UL = (...li) => `<ul class="agc-list">${li.map((x) => `<li>${x}</li>`).join("")}</ul>`;

test("список одразу після рядка тексту — список, а текст після порожнього рядка — новий абзац (так пише справжній claude)", () => {
  assert.equal(renderText("**Що змінилось:**\n- один\n- два\n\nДалі"), P("<strong>Що змінилось:</strong>") + UL("один", "два") + P("Далі"));
  assert.equal(renderText("- one\ntwo"), UL("one<br>two"), "рядок без маркера продовжує пункт");
  assert.equal(renderText("- one\n\n  same\n\nother"), UL("one<br>same") + P("other"), "з відступом — той самий пункт, без нього — абзац");
  assert.equal(renderText("a\n-b\n*c"), P("a<br>-b<br>*c"), "без пробілу це не маркер");
});

test("вкладені списки й порожні рядки між пунктами", () => {
  assert.equal(renderText("- a\n  - b\n  - c\n- d"), `<ul class="agc-list"><li>a${UL("b", "c")}</li><li>d</li></ul>`);
  assert.equal(renderText("1. a\n   - b\n\n2. c"), `<ol class="agc-list"><li>a${UL("b")}</li><li>c</li></ol>`, "номери не починаються знову з 1");
  assert.equal(renderText("- a\n    - b\n  - c"), `<ul class="agc-list"><li>a${UL("b", "c")}</li></ul>`, "менший відступ, але глибше за батька — той самий рівень");
  const deep = renderText(Array.from({ length: 12 }, (_, i) => "  ".repeat(i) + "- a").join("\n"));
  assert.equal(deep.split("<ul").length - 1, 6, "далі шостого рівня не заглиблюємось"); assert.equal(deep.split("<li>").length - 1, 12);
  assert.equal(renderText("- a\n1. b"), UL("a") + '<ol class="agc-list"><li>b</li></ol>', "інший вид — інший список");
});

test("нумерований список зберігає свій початок, а рік чи версія на початку рядка списку не робить", () => {
  assert.equal(renderText("3. a\n4. b"), '<ol class="agc-list" start="3"><li>a</li><li>b</li></ol>');
  assert.equal(renderText("Готово в\n2026. Далі"), P("Готово в<br>2026. Далі"), "абзац перериває лише «1.»");
  assert.equal(renderText("Кроки:\n1. a\n2. b"), P("Кроки:") + '<ol class="agc-list"><li>a</li><li>b</li></ol>');
  assert.equal(renderText("1234567890. a"), P("1234567890. a"), "число не з десяти цифр");
});

test("жирне й курсив: слова, а не зірочки; множення, шляхи й __init__ лишаються як є", () => {
  assert.equal(renderText("**a b** і *c*"), P("<strong>a b</strong> і <em>c</em>"));
  assert.equal(renderText("**`app.css`**: нове"), P('<strong><code class="agc-code">app.css</code></strong>: нове'), "код усередині жирного");
  assert.equal(renderText("***a***"), P("<strong><em>a</em></strong>"));
  for (const raw of ["2 * 3 * 4", "a ** b ** c", "snake_case_name і __init__", "*.css і *.js", "**не закрите", "* ", "****", "*****", "*a*b", "src/*.js, lib/*", "src/*-a.js, b-*", "*.js, b-*", "src/**/a.js, lib/**", "*.js, lib/*", "src/**/*.js, lib/**", "**/*.ts і lib/**", "(*a, lib/*)"]) assert.equal(renderText(raw), P(raw.trim()), raw);
  assert.equal(renderText("`**a**`"), P('<code class="agc-code">**a**</code>'), "у коді розмітки нема");
  assert.equal(renderText("**/api/agent** (*нове*) і **.env**"), P("<strong>/api/agent</strong> (<em>нове</em>) і <strong>.env</strong>"), "шлях чи файл жирним — жирне");
  assert.equal(renderText("- **app/** — код, lib/** і **далі**"), UL("<strong>app/</strong> — код, lib/** і <strong>далі</strong>"), "тека жирним — теж жирне");
});

test("заголовок — жирний рядок без решіток, а не <h1>: структура сторінки не наша", () => {
  assert.equal(renderText("## Що **далі** ##\nтекст"), '<p class="agc-p agc-h">Що <strong>далі</strong></p>' + P("текст"));
  assert.equal(renderText("#тег і #1"), P("#тег і #1"));
  assert.equal(renderText("a\n### B"), P("a") + '<p class="agc-p agc-h">B</p>');
});

test("блок коду: закриває й довша огорожа; у пункті списку код без чужого відступу, а нумерація йде далі", () => {
  assert.equal(renderText("```\na\n````\nb"), '<pre class="agc-pre"><code>a</code></pre>' + P("b"));
  assert.equal(renderText("````\n```\n````"), '<pre class="agc-pre"><code>```</code></pre>', "коротша — це вміст");
  assert.equal(renderText("1. a\n   ```css\n   .b{\n     c:d\n x\n   }\n   ```\n2. e"),
    '<ol class="agc-list"><li>a</li></ol><pre class="agc-pre"><code>.b{\n  c:d\nx\n}</code></pre><ol class="agc-list" start="2"><li>e</li></ol>');
});

test("риска, таблиця", () => {
  assert.equal(renderText("a\n\n---\n\nb"), P("a") + '<hr class="agc-hr">' + P("b"));
  assert.equal(renderText("| Де | Що |\n|---|:-:|\n| `a|b` | **x** |\n| c |"),
    '<div class="agc-tbl"><table><thead><tr><th>Де</th><th>Що</th></tr></thead><tbody><tr><td><code class="agc-code">a|b</code></td><td><strong>x</strong></td></tr><tr><td>c</td><td></td></tr></tbody></table></div>');
  assert.equal(renderText("a | b\nc | d"), P("a | b<br>c | d"), "без рядка-роздільника це не таблиця");
  assert.match(renderText("a | b\n  |---|---|  \nc | d"), /<tbody><tr><td>c<\/td>/, "відступи довкола роздільника");
  assert.equal(renderText("a | b\n|---|"), P("a | b<br>|---|"), "стовпців у роздільнику інакше");
  assert.match(renderText("|a|b|\n|-|-|\n|1|2|3|"), /<td>1<\/td><td>2 \| 3<\/td><\/tr>/, "зайва клітинка не губиться");
});

test("службові знаки рендерера у вхідному тексті не підміняють код", () => {
  assert.equal(renderText("\uE0000\uE001 `a`"), P('0 <code class="agc-code">a</code>'));
});

test("будь-який текст: лише наші теги, парні, і жодного втраченого слова", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const bits = ["слово", "x1", "**", "*", "`", "```", "\n", "\n\n", "- ", "  - ", "1. ", "7) ", "# ", "|", "|---|", "---", "<b>", "&", "[a](b)", " ", "__", '"', "\t"];
  const open = /<(\/?)(p|ul|ol|li|strong|em|code|pre|div|table|thead|tbody|tr|th|td|br|hr)(?: class="[\w -]+")?(?: start="\d+")?>/g;
  for (let k = 0; k < 4000; k++) {
    const src = Array.from({ length: 1 + rnd(24) }, () => bits[rnd(bits.length)]).join("");
    const out = renderText(src), stack = [];
    for (const m of out.matchAll(open)) {
      if (m[2] === "br" || m[2] === "hr") continue;
      if (m[1]) assert.equal(stack.pop(), m[2], JSON.stringify(src)); else stack.push(m[2]);
    }
    assert.deepEqual(stack, [], JSON.stringify(src));
    const text = out.replace(open, "");
    assert.doesNotMatch(text, /<|[\uE000\uE001]/, JSON.stringify(src));
    if (!src.includes("```")) for (const w of ["слово", "x1"]) assert.equal(text.split(w).length, src.split(w).length, `${w}: ${JSON.stringify(src)}`);
  }
});

test("довгий текст без закритих пар не вішає сторінку", () => {
  for (const bad of ["**a ".repeat(20000), "*a ".repeat(20000), "`".repeat(20001), "- ".repeat(20000), "|".repeat(20000) + "\n|---|", "a|b\n" + " ".repeat(60000) + "|x", "a|b\n|" + " ".repeat(60000) + "x", "a|b\n" + "-".repeat(60000) + "x|", "a|b\n" + "| ".repeat(30000) + "x", "  ".repeat(5000) + "- a", Array.from({ length: 3000 }, (_, i) => " ".repeat(i % 400) + "- a").join("\n")]) {
    const t = performance.now(); renderText(bad); assert.ok(performance.now() - t < 700, `${bad.slice(0, 8)}: ${Math.round(performance.now() - t)} мс`);
  }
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

test("H-5: `plainText` — той самий розбір, що й на екрані, без розмітки", () => {
  assert.equal(plainText("Сделал новую версию входа в **it2**"), "Сделал новую версию входа в it2");
  assert.equal(plainText("## Готово\n- **перше**\n  - вкладене `a*b`\n1. друге"), "Готово перше вкладене a*b друге");
  assert.equal(plainText("| Що | Де |\n|---|---|\n| кнопка | шапка |\n\n```\nx < y && z\n```\nдив. [опис](https://example.test/a)"), "Що Де кнопка шапка x < y && z див. опис (https://example.test/a)");
  assert.equal(plainText('2 < 3, "лапки" & <b>не тег</b>'), '2 < 3, "лапки" & <b>не тег</b>');
  assert.equal(plainText(""), "");
  assert.equal(plainText(null), "");
});
