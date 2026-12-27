// CSS режиму агента: кожен клас розмітки має правило, і в правилах лише токени ДС (жодних літералів кольору, кегля, радіуса, тіні, тривалості).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const css = read("app/agent-mode.css");
const used = new Set();
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/turn-card.js", "app/agent-team-cards.js"]) {
  for (const m of read(f).matchAll(/class="([^"$]*)/g)) for (const c of m[1].split(/\s+/)) if (c.startsWith("agc-")) used.add(c);
}
for (const r of ["done", "question", "back", "deleted"]) used.add("agc-res--" + r);          // `agc-res--${r}` збирається в рантаймі

test("кожен клас agc-* з розмітки має правило в agent-mode.css", () => {
  const missing = [...used].filter((c) => !new RegExp("\\." + c + "(?![\\w-])").test(css));       // точний клас, а не префікс іншого (`.agc-queue` ≠ `.agc-queue__n`)
  assert.deepEqual(missing, []);
});

test("кожне правило .agc-* має розмітку, що видає його клас (мертві правила не лишаються)", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/turn-card.js", "app/agent-team-cards.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
  const dead = [...new Set([...body.matchAll(/\.(agc-[\w-]+)/g)].map((m) => m[1]))].filter((c) => !used.has(c) && !new RegExp("(?<![\\w-])" + c + "(?![\\w-])").test(markup));
  assert.deepEqual(dead, []);
});

test("правила не вживають літералів: лише var(--ds-*), 0, 1px і 2px", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, "hex-колір");
  assert.doesNotMatch(body, /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/, "кольорова функція");
  assert.doesNotMatch(body, /[^\w-](?:[3-9]|\d{2,})\.?\d*px\b/, "піксельний літерал, крім 1px і 2px");
  assert.doesNotMatch(body, /\d\.?\d*m?s\b(?![\w-])/, "тривалість");
  assert.doesNotMatch(body, /box-shadow|z-index/, "тіні й z-index не потрібні цій розмітці");
  for (const m of body.matchAll(/(?:animation|transition)\s*:([^;}]*)/g)) if (m[1].trim() !== "none") assert.match(m[1], /var\(--ds-d-\d\)/, "рух лише через токен тривалості: " + m[1]);
});

test("радіо й галочки картки питання темні: порожні не виглядають обраними", () => {
  const rule = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/(?:^|})\s*\.agc-opt input\s*\{([^}]*)\}/);
  assert.ok(rule, "правило є");
  assert.match(rule[1], /(?:^|;)\s*color-scheme\s*:\s*dark\s*(?:;|$)/);
  assert.match(rule[1], /(?:^|;)\s*accent-color\s*:\s*var\(--ds-fg-1\)\s*(?:;|$)/);
});

test("жоден клас agc-* не містить слова pin (запобіжник principle6)", () => {
  assert.deepEqual([...used].filter((c) => /pin/i.test(c)), []);
});

test("чипи пачки мають стелю висоти з прокруткою: пачка без ліміту не виштовхує чат (M4); правило тепер у ДС (`.ds-composer__chips`)", () => {
  const ds = read("app/ds.css");
  assert.match(ds, /\.ds-composer__chips\{--_rows:3\.5;--_gaps:3;[^}]*max-height:calc\(var\(--ds-h-1\)\*var\(--_rows\) \+ var\(--ds-g-2\)\*var\(--_gaps\)\)[^}]*overflow:auto/);
  assert.doesNotMatch(css, /\.agc-chips|\.agc-composer|\.agc-bar/, "старі правила композера з панелі прибрано");
});

test("«Авто» лишає на кнопці режиму постійну тиху позначку: крапка з токенів (спека A3)", () => {
  assert.match(css, /\[data-agm-mode="auto"\]::after\{[^}]*background:var\(--ds-warn\)/);
  assert.match(read("app/agent-views.js"), /data-agm-mode=/);
});

test("оболонка підключає файл", () => {
  assert.match(read("app/index.html"), /<link rel="stylesheet" href="agent-mode\.css">/);
});

// Огляд C1 очима (Task 8): три речі, які видно лише на екрані.
test("шлях файла в картці дозволу читається: колір названо, а не успадковано від тега `code`", () => {
  assert.match(css, /\.agc-card__target\{[^}]*color:var\(--ds-fg-1\)/);
});
test("запитання не прилипає до першого варіанта: `gap` на `legend` не діє, відступ свій", () => {
  assert.match(css, /\.agc-q legend\{padding:0 0 var\(--ds-g-3\);/);
});
test("кнопки картки середовища переносяться, а не вилазять за край вузької панелі", () => {
  assert.match(css, /\.agc-rt__acts\{[^}]*flex-wrap:wrap/);
});
test("підказка в полі своєї відповіді — кольором ДС, як у полях ДС, а не сірим браузера", () => {
  assert.match(css, /\.agc-custom::placeholder\{color:var\(--ds-fg-3\)\}/);
});

test("картка ходу сама задає колір тексту: успадкований від панелі — темний на темній картці", () => {
  assert.match(css, /\n\.agc-shot\{(?:[^}]*;)?color:var\(--ds-fg-1\)/);
});
