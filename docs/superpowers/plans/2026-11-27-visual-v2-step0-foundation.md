# Visual v2, крок 0 «Фундамент дизайн-системи»: план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** покласти в застосунок фундамент нової дизайн-системи: токени `--ds-*` з генератором кольору (`app/tokens.css`), модуль руху (`app/motion.js`), локальний Inter і охоронці (контраст і гамут генератора, храповик літералів) — так, щоб жоден піксель оболонки не змінився.

**Architecture:** усе адитивне. `app/tokens.css` оголошує лише власні властивості `--ds-*` і `@font-face` — нічого не фарбує, доки правило не візьме `var(--ds-*)` (це стереже тест). Генератор — чистий CSS (`oklch()` + `calc()` + `color-mix()`); колір простору — акцент, через той самий атрибут `data-space-color` на `<html>`, що вже веде `--sp-h`/`--sp-k`. `app/motion.js` — без глобалів, середовище передається явно, тому тестується в node. Охоронці рахують генератор із самого `tokens.css` (`tests/_ds-eval.mjs`), а не з копії формул. Підключення (`<link>` в `index.html` і в обгортці превʼю) — остання задача, лише після злиття всього Флоу (А, Б, В) у `main` (рішення власника 29.11.2026).

**Tech Stack:** CSS Custom Properties, OKLCH, View Transitions API, Web Animations API, vanilla JS ES modules, `node --test`.

**Спека:** `docs/superpowers/specs/2026-11-27-visual-v2-design.md` — розділи 4 (токени), 5 (рух), 6.1 (храповик), 8 (крок 0), 9 (співіснування з Флоу 2), 10 (рішення власника 27.11.2026: колір простору — акцент; світла тема — пізніше; сцена — світла; шрифт — Inter; 29.11.2026: крок 0 — після злиття всього Флоу). Прототип поза репо: `refs/deai-visual-v3-2026-11-27/` — `tokens.css` і утиліта руху на початку `proto.js`. Код цього плану перевірено на копії `app/styles.css` з v0.40.0 (усі тести зелені, мутації ловляться).

**База:** гілка `docs/visual-v2` (main a961c12 / v0.40.0 + спека й цей план). Гілка реалізації `feat/ds-foundation`, окремий worktree (не worktree Флоу).

**Межа з Флоу 2:** задачі 1–5 створюють лише НОВІ файли (`app/tokens.css`, `app/motion.js`, `app/fonts/`, `tests/ds-*.test.mjs`, `tests/_ds-*.mjs`, `tests/_ds-ratchet.json`) — їх можна робити зараз, паралельно з Флоу. Задача 6 правиться в `app/index.html` і `app/serve.py` — лише після злиття ВСЬОГО Флоу (А, Б, В) у `main` (рішення власника 29.11.2026: UI Б і В збудовано на старих літералах, тож раніше злитий храповик червонів би на кожному їхньому злитті), і після повідомлення сесії-контролеру Флоу. Не торкатися worktree `deai-canvas-flow`, `deai-canvas-flow-b`, `deai-canvas-flow-c`, `deai-canvas-flow-plan`, гілок `feat/flow-2a*`, `docs/flow-2b-plan`.

**Рівень строгості:** середній — один ревʼюер на задачу, фінальний ревʼю контролера. Ризикованіша — задача 6 (обгортка превʼю, перелік `SHELL_MODULES`). Один виконавець за раз.

**Спільні правила для кожної задачі:**
- `python3 -B` для Python; жодного `git add -A`; нові файли спершу `git add -- <шлях>`; коміти лише так:
  `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`
- Нічого не пушити. Злиття в `main` — лише за словом власника.
- Жива перевірка (лише задача 6) — по одному файлу, під спільним замком (кожна команда в один рядок):
  `until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --test --import ./tests/live/_env.mjs tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"`
- Ніколи не чіпати порти 8765 і 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; не вбивати процеси за шаблоном (`pkill`/`killall`).
- Публічний репозиторій: у коді, тестах і документах — жодних справжніх імен, внутрішніх хостів, ключів, абсолютних локальних шляхів.
- Кирилиця в рядкових літералах `app/**/*.js` поза `i18n.js` заборонена — повідомлення помилок у `motion.js` англійською; коментарі українською, як у решті коду.
- Нових підписів в інтерфейсі немає: крок 0 нічого не показує.
- **Кожен новий тест мусить падати без своєї реалізації.** Мутації-свідки перелічено в кожній задачі; кожну мутацію повертають і лише тоді комітять.
- Скрипт релізу робить `git add -A`: не лишати в worktree невідстежених файлів (scratch — поза репо).

---

## Карта файлів

| Файл | Задача | Відповідальність |
|---|---|---|
| `app/tokens.css` (новий) | 1, 2 | шари токенів `--ds-*`: примітиви, входи генератора, правила просторів, семантичні ролі темної теми, сцена (світла типово / темна), reduced motion, `@font-face` |
| `tests/_ds-eval.mjs` (новий) | 1 | обчислювач генератора для охоронців: `:root` + правила атрибутів, `var()`, `calc()`, `oklch → sRGB`, WCAG-контраст |
| `tests/ds-tokens.test.mjs` (новий) | 1, 2 | простір імен, шкали, звʼязок із `--space-N`, контраст, гамут, шрифт, reduced motion |
| `app/fonts/InterVariable.woff2`, `app/fonts/LICENSE-Inter.txt` (нові) | 2 | Inter (OFL 1.1) локально, без Google Fonts |
| `app/motion.js` (новий) | 3 | тривалості, криві, `swap` / `tween` / `flip`, `browserEnv` |
| `tests/motion.test.mjs` (новий) | 3 | таблиці = `tokens.css`, криві як у CSS, reduced motion, помилки не губляться |
| `tests/_ds-ratchet.mjs`, `tests/ds-ratchet.test.mjs`, `tests/_ds-ratchet.json` (нові) | 4, 6 | храповик літералів `app/styles.css` і його знімок |
| `tests/ds-wiring.test.mjs` (новий) | 6 | `tokens.css` перед `styles.css` в інструменті й у превʼю |
| `app/index.html`, `app/serve.py` (зміна) | 6 | `<link>` на `tokens.css`; `tokens.css` у `SHELL_MODULES` і в обгортці `PAGES_PREVIEW_PAGE` |

Храповик — окремим файлом, а не всередині `tests/css-guards.test.mjs` (як написано в спеці, 6.1): той файл на 1000 рядків правлять і інші треки, окремий файл не дає конфліктів, а суть та сама.

---

### Task 1: Генератор токенів і його охоронці

**Files:**
- Create: `tests/_ds-eval.mjs`
- Create: `tests/ds-tokens.test.mjs`
- Create: `app/tokens.css`

- [ ] **Step 1: Створити обчислювач `tests/_ds-eval.mjs`** (помічник, не тест: `npm test` бере лише `*.test.mjs`)

```js
/* Обчислювач генератора `app/tokens.css` для охоронців: збирає оголошення `:root`, накладає правила атрибутів
   (простір, сцена), підставляє `var()`, рахує `calc()` (лише числа: + − × ÷ і дужки) і переводить `oklch(L C H)` у sRGB.
   Без `eval` і без залежностей. Специфічність не моделюється повністю: спершу всі `:root`, потім правила атрибутів —
   так само, як у браузері, бо `:root[атрибут]` специфічніший за `:root`.
   `color-mix()` і кольори з альфою не рахує (повертає null): вони для меж і станів, а не для тексту. */
import { oklchToRgb, oklchToRgbRaw } from "./_oklch.mjs";

export const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
/** Прибирає блоки `@media … { … { … } }` (один рівень вкладення — інших у tokens.css немає). */
export const stripMedia = (css) => css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");

/** Власні властивості з усіх блоків, у чиєму списку селекторів є хоч один із `selectors` (точний збіг). */
export function declarations(css, selectors) {
  const out = new Map();
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!sels.some((s) => selectors.includes(s))) continue;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) out.set(d[1], d[2].trim());
  }
  return out;
}

function resolve(vars, value, depth = 0) {
  if (depth > 12) throw new Error(`цикл var(): ${value}`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    const v = vars.get(name);
    if (v == null) throw new Error(`немає токена ${name}`);
    return resolve(vars, v, depth + 1);
  });
}

/** `calc(...)` з числами → число. expr = term (± term)*; term = factor (×÷ factor)*; factor = число | (expr) | −factor. */
export function calcNumber(src) {
  const s = src.replace(/calc\(/g, "(").replace(/\s+/g, "");
  let i = 0;
  function factor() {
    if (s[i] === "-") { i++; return -factor(); }
    if (s[i] === "(") {
      i++;
      const v = expr();
      if (s[i++] !== ")") throw new Error(`немає ")" у ${src}`);
      return v;
    }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) throw new Error(`не число в позиції ${i}: ${src}`);
    i += m[0].length;
    return Number(m[0]);
  }
  function term() {
    let v = factor();
    while (s[i] === "*" || s[i] === "/") { const op = s[i++]; const r = factor(); v = op === "*" ? v * r : v / r; }
    return v;
  }
  function expr() {
    let v = term();
    while (s[i] === "+" || s[i] === "-") { const op = s[i++]; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  const v = expr();
  if (i !== s.length) throw new Error(`зайве після позиції ${i}: ${src}`);
  return v;
}

function splitTop(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) { if (cur) { out.push(cur); cur = ""; } } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** `oklch(L C H)` (уже без var) → [L, C, H] або null (не oklch, альфа, color-mix). */
export function oklchArgs(value) {
  const m = /^oklch\((.*)\)$/.exec(value.trim());
  if (!m || m[1].includes("/")) return null;
  const args = splitTop(m[1]);
  return args.length === 3 ? args.map(calcNumber) : null;
}

/** Тема генератора для простору 1…6, контрасту 0…1 і сцени "light" (типово) або "dark". */
export function dsTheme(css, { space = 1, contrast = 0.5, scene = "light" } = {}) {
  const clean = stripMedia(stripComments(css));
  const vars = declarations(clean, [":root"]);
  const attrs = [`:root[data-space-color="space-${space}"]`];
  if (scene === "dark") attrs.push(`:root[data-scene="dark"]`);
  for (const [k, v] of declarations(clean, attrs)) vars.set(k, v);
  vars.set("--ds-contrast", String(contrast));
  const value = (name) => {
    const v = vars.get(name);
    if (v == null) throw new Error(`немає токена ${name}`);
    return resolve(vars, v);
  };
  const lch = (name) => oklchArgs(value(name));
  return {
    value,
    lch,
    rgb: (name) => { const a = lch(name); return a && oklchToRgb(...a); },
    rgbRaw: (name) => { const a = lch(name); return a && oklchToRgbRaw(...a); },
  };
}

const lum = ([r, g, b]) => {
  const f = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
/** WCAG-контраст двох [r,g,b]. */
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
```

- [ ] **Step 2: Написати тест `tests/ds-tokens.test.mjs`**

```js
/* Охоронці `app/tokens.css` (Visual v2, крок 0): простір імен, шкали, звʼязок із кольорами просторів, контраст
   генератора на 6 просторах × 3 рівнях контрасту, гамут, шрифт, reduced motion. Обчислення — `tests/_ds-eval.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { dsTheme, contrast, calcNumber, declarations, stripComments, stripMedia } from "./_ds-eval.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const TOKENS = readFileSync(path.join(APP, "tokens.css"), "utf8");
const STYLES = readFileSync(path.join(APP, "styles.css"), "utf8");
const SPACES = [1, 2, 3, 4, 5, 6];
const LEVELS = [0, 0.5, 1];

test("обчислювач: calc рахує дужки, пріоритет і унарний мінус", () => {
  assert.equal(calcNumber("calc(.162 - .02*.5)"), 0.152);
  assert.equal(calcNumber("calc((1 + 2)*3)"), 9);
  assert.equal(calcNumber("calc(.05*1.4 + .02)").toFixed(3), "0.090");
  assert.equal(calcNumber("-calc(2/4)"), -0.5);
  assert.throws(() => calcNumber("calc(1 +)"));
});

test("простір імен: tokens.css оголошує лише `--ds-*` і нічого не фарбує сам", () => {
  const clean = stripMedia(stripComments(TOKENS)).replace(/@font-face\s*\{[^}]*\}/g, "");
  const decls = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) =>
    m[2].split(";").map((d) => d.trim()).filter(Boolean).map((d) => d.split(":")[0].trim()));
  assert.ok(decls.length > 80, `знайдено лише ${decls.length} оголошень — парсер сліпий`);
  const foreign = decls.filter((p) => !p.startsWith("--ds-"));
  assert.deepEqual(foreign, [], "у tokens.css лише власні властивості `--ds-*` (без color-scheme, font, background…)");
});

test("простір імен: styles.css не оголошує `--ds-*` (лише читає)", () => {
  const own = [...stripComments(STYLES).matchAll(/(?<![\w-])(--ds-[\w-]+)\s*:/g)].map((m) => m[1]);
  assert.deepEqual(own, []);
});

test("шкали — ті, що в спеці (зміна шкали — рішення, а не дрейф)", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  const want = {
    "--ds-fs-1": "11px", "--ds-fs-2": "12px", "--ds-fs-3": "13px", "--ds-fs-4": "15px", "--ds-fs-5": "20px",
    "--ds-fw-1": "400", "--ds-fw-2": "500", "--ds-fw-3": "600",
    "--ds-r-1": "4px", "--ds-r-2": "6px", "--ds-r-3": "10px", "--ds-r-full": "999px",
    "--ds-h-1": "24px", "--ds-h-2": "28px", "--ds-h-3": "32px", "--ds-h-4": "36px",
    "--ds-h-tabs": "40px", "--ds-h-head": "52px", "--ds-ctl": "var(--ds-h-3)",
    "--ds-d-1": "calc(100ms*var(--ds-motion))", "--ds-d-2": "calc(160ms*var(--ds-motion))",
    "--ds-d-3": "calc(240ms*var(--ds-motion))", "--ds-d-4": "calc(320ms*var(--ds-motion))",
    "--ds-ease-out": "cubic-bezier(.2,.8,.2,1)", "--ds-ease-in-out": "cubic-bezier(.6,0,.2,1)",
    "--ds-ease-in": "cubic-bezier(.4,0,1,1)", "--ds-motion": "1", "--ds-move": "1",
    "--ds-acc-h": "var(--ds-space-h)", "--ds-acc-c": "var(--ds-space-c)",
  };
  for (const [k, v] of Object.entries(want)) assert.equal(root.get(k), v, k);
});

test("простори: відтінок і хрома `data-space-color` дорівнюють `--space-N` зі styles.css", () => {
  for (const n of SPACES) {
    const m = STYLES.match(new RegExp(`--space-${n}:oklch\\(\\s*[\\d.]+\\s+([\\d.]+)\\s+([\\d.]+)\\s*\\)`));
    assert.ok(m, `у styles.css немає --space-${n}:oklch(L C H)`);
    const t = dsTheme(TOKENS, { space: n });
    assert.equal(Number(t.value("--ds-space-c")), Number(m[1]), `хрома простору ${n}`);
    assert.equal(Number(t.value("--ds-space-h")), Number(m[2]), `відтінок простору ${n}`);
  }
});

test("генератор справді залежить від простору й контрасту (інакше охоронці нижче нічого не стережуть)", () => {
  assert.notDeepEqual(dsTheme(TOKENS, { space: 1 }).rgb("--ds-accent"), dsTheme(TOKENS, { space: 2 }).rgb("--ds-accent"));
  assert.notDeepEqual(dsTheme(TOKENS, { contrast: 0 }).rgb("--ds-fg-3"), dsTheme(TOKENS, { contrast: 1 }).rgb("--ds-fg-3"));
  assert.notDeepEqual(dsTheme(TOKENS).rgb("--ds-stage"), dsTheme(TOKENS, { scene: "dark" }).rgb("--ds-stage"));
});

function pairs(t, fgs, bgs, min) {
  const bad = [];
  for (const fg of fgs) for (const bg of bgs) {
    const r = contrast(t.rgb(fg), t.rgb(bg));
    if (r < min) bad.push(`${fg} на ${bg}: ${r.toFixed(2)}`);
  }
  return bad;
}

test("текст ≥ 4,5:1 на кожній поверхні — 6 просторів × контраст 0 / 0,5 / 1", () => {
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    bad.push(...pairs(t, ["--ds-fg-1", "--ds-fg-2", "--ds-fg-3"],
      ["--ds-bg-base", "--ds-bg-panel", "--ds-bg-raised", "--ds-bg-overlay", "--ds-bg-sunken"], 4.5)
      .map((s) => `простір ${space}, контраст ${c}: ${s}`));
  }
  assert.deepEqual(bad, []);
});

test("акцент: текст на кнопці і текст акцентом ≥ 4,5:1; фокус і маркер ≥ 3:1", () => {
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    const at = `простір ${space}, контраст ${c}: `;
    bad.push(...pairs(t, ["--ds-on-accent"], ["--ds-accent", "--ds-accent-hover"], 4.5).map((s) => at + s));
    bad.push(...pairs(t, ["--ds-accent-text"], ["--ds-bg-panel", "--ds-bg-raised"], 4.5).map((s) => at + s));
    bad.push(...pairs(t, ["--ds-focus", "--ds-marker"], ["--ds-bg-base", "--ds-bg-panel"], 3).map((s) => at + s));
  }
  assert.deepEqual(bad, []);
});

test("сцена: підписи ≥ 4,5:1 на сцені й на плашках сцени — світла (типово) і темна", () => {
  const bad = [];
  for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { scene });
    bad.push(...pairs(t, ["--ds-stage-fg-1", "--ds-stage-fg-2"], ["--ds-stage", "--ds-stage-raised"], 4.5)
      .map((s) => `${scene}: ${s}`));
  }
  assert.deepEqual(bad, []);
});

test("гамут: акцент, фокус і маркер кожного простору лишаються в sRGB (канал −1…256 до обрізання)", () => {
  const out = [];
  for (const space of SPACES) {
    const t = dsTheme(TOKENS, { space, contrast: 1 });
    for (const name of ["--ds-accent", "--ds-accent-hover", "--ds-accent-text", "--ds-on-accent", "--ds-focus", "--ds-marker"]) {
      const raw = t.rgbRaw(name);
      if (raw.some((v) => v < -1 || v > 256)) out.push(`простір ${space} ${name}: ${raw.map((v) => v.toFixed(0)).join(",")}`);
    }
  }
  assert.deepEqual(out, []);
});

test("reduced motion: `--ds-move` стає 0 під prefers-reduced-motion", () => {
  assert.match(stripComments(TOKENS), /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*:root\s*\{\s*--ds-move:\s*0\s*\}\s*\}/);
});
```

- [ ] **Step 3: Переконатися, що тест падає**

Run: `node --test tests/ds-tokens.test.mjs`
Expected: FAIL — `ENOENT: no such file or directory, open '…/app/tokens.css'`.

- [ ] **Step 4: Створити `app/tokens.css`**

```css
/* Deai — дизайн-система v2: шари токенів (Visual v2, крок 0; спека docs/superpowers/specs/2026-11-27-visual-v2-design.md).
   Шар 1 — примітиви (шкали й входи генератора). Шар 2 — семантичні ролі, обчислені в OKLCH із входів чистим CSS
   (`oklch()` + `calc()` + `color-mix()`), як за рецептом Linear: база, акцент, контраст. Шар 3 — приватні змінні
   компонентів `--_*` — живе на селекторах компонентів у styles.css, не тут.
   Усе тут — під префіксом `--ds-*`: файл стоїть поруч зі styles.css і не перекриває жодного наявного імені. Сам він
   нічого не фарбує (лише власні властивості й @font-face; охоронець `tests/ds-tokens.test.mjs`), доки правило не
   візьме `var(--ds-*)`. Рішення власника 27.11.2026: колір простору — акцент; світла тема інтерфейсу — пізніше
   (крок 10); сцена за замовчуванням — світла; шрифт — Inter. */

/* ───── Шар 1 · примітиви ───── */
:root{
  --ds-font:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;
  --ds-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  /* тип: п'ять кеглів, три ваги; Inter з віссю `opsz` сам переходить у Display-накреслення на 20 px */
  --ds-fs-1:11px;--ds-lh-1:14px;--ds-tr-1:.01em;
  --ds-fs-2:12px;--ds-lh-2:16px;--ds-tr-2:.005em;
  --ds-fs-3:13px;--ds-lh-3:18px;--ds-tr-3:0em;
  --ds-fs-4:15px;--ds-lh-4:20px;--ds-tr-4:-.006em;
  --ds-fs-5:20px;--ds-lh-5:26px;--ds-tr-5:-.016em;
  --ds-fw-1:400;--ds-fw-2:500;--ds-fw-3:600;
  /* радіуси: три + пігулка; вкладене — на крок менше (меню 10 з падінгом 4 → пункт 6) */
  --ds-r-1:4px;--ds-r-2:6px;--ds-r-3:10px;--ds-r-full:999px;
  /* відступи: сітка 4 px із півкроками 2 і 6 для щільних рядків */
  --ds-g-1:2px;--ds-g-2:4px;--ds-g-3:6px;--ds-g-4:8px;--ds-g-5:12px;--ds-g-6:16px;--ds-g-7:24px;--ds-g-8:32px;
  /* висоти: контрол завбільшки з поле вводу — `--ds-ctl` (32, як у Figma UI3); 24/28 — лише вкладене в інший
     контрол; 36 — острівець і рядки ⌘K; смуга вкладок 40; заголовок контентної панелі 52 */
  --ds-h-1:24px;--ds-h-2:28px;--ds-h-3:32px;--ds-h-4:36px;--ds-h-tabs:40px;--ds-h-head:52px;
  --ds-ctl:var(--ds-h-3);
  /* рух: чотири тривалості × множник часу; три криві; множник відстані (0 при reduced motion) */
  --ds-motion:1;--ds-move:1;
  --ds-d-1:calc(100ms*var(--ds-motion));--ds-d-2:calc(160ms*var(--ds-motion));
  --ds-d-3:calc(240ms*var(--ds-motion));--ds-d-4:calc(320ms*var(--ds-motion));
  --ds-ease-out:cubic-bezier(.2,.8,.2,1);--ds-ease-in-out:cubic-bezier(.6,0,.2,1);--ds-ease-in:cubic-bezier(.4,0,1,1);
  /* z: імена, а не числа */
  --ds-z-canvas:1;--ds-z-panel:20;--ds-z-island:60;--ds-z-bar:100;--ds-z-pop:200;--ds-z-overlay:300;--ds-z-toast:400;--ds-z-tip:500;
  /* входи генератора: нейтраль із шепотом шавлії логотипа; контраст 0…1 (1 — висококонтрастна, налаштування пізніше) */
  --ds-base-h:162;--ds-base-c:.005;
  --ds-contrast:.5;
  /* колір простору — лише відтінок і хрома; світлоту дає генератор. Акцент = колір простору (рішення 27.11.2026) */
  --ds-space-h:162;--ds-space-c:.05;
  --ds-acc-h:var(--ds-space-h);--ds-acc-c:var(--ds-space-c);
}
/* `data-space-color` на <html> ставить app.js (той самий атрибут, що веде `--sp-h`/`--sp-k` у styles.css);
   відтінок і хрома дорівнюють `--space-N` зі styles.css — охоронець звіряє. */
:root[data-space-color="space-1"]{--ds-space-h:162;--ds-space-c:.05}
:root[data-space-color="space-2"]{--ds-space-h:240;--ds-space-c:.07}
:root[data-space-color="space-3"]{--ds-space-h:80;--ds-space-c:.08}
:root[data-space-color="space-4"]{--ds-space-h:30;--ds-space-c:.08}
:root[data-space-color="space-5"]{--ds-space-h:300;--ds-space-c:.07}
:root[data-space-color="space-6"]{--ds-space-h:200;--ds-space-c:.06}

/* ───── Шар 2 · семантичні ролі (темна тема інтерфейсу; світла — крок 10) ───── */
:root{
  /* поверхні: одна драбина піднесення; навігація (base) найнижче й «відступає» */
  --ds-bg-base:oklch(calc(.162 - .02*var(--ds-contrast)) var(--ds-base-c) var(--ds-base-h));
  --ds-bg-panel:oklch(calc(.198 - .01*var(--ds-contrast)) var(--ds-base-c) var(--ds-base-h));
  --ds-bg-raised:oklch(.236 var(--ds-base-c) var(--ds-base-h));
  --ds-bg-overlay:oklch(.252 var(--ds-base-c) var(--ds-base-h));
  --ds-bg-sunken:oklch(calc(.178 - .015*var(--ds-contrast)) var(--ds-base-c) var(--ds-base-h));
  /* текст та іконки: чотири сходинки; 4 — лише вимкнене й декор, не текст, який треба прочитати */
  --ds-fg-1:oklch(calc(.945 + .04*var(--ds-contrast)) calc(var(--ds-base-c)*.6) var(--ds-base-h));
  --ds-fg-2:oklch(calc(.78 + .08*var(--ds-contrast)) calc(var(--ds-base-c)*.8) var(--ds-base-h));
  --ds-fg-3:oklch(calc(.645 + .08*var(--ds-contrast)) var(--ds-base-c) var(--ds-base-h));
  --ds-fg-4:oklch(calc(.50 + .06*var(--ds-contrast)) var(--ds-base-c) var(--ds-base-h));
  /* межі й стани — напівпрозорі «чорнила»: працюють на будь-якій поверхні */
  --ds-line-1:color-mix(in oklch,var(--ds-fg-1) calc(7% + 6%*var(--ds-contrast)),transparent);
  --ds-line-2:color-mix(in oklch,var(--ds-fg-1) calc(13% + 8%*var(--ds-contrast)),transparent);
  --ds-hover:color-mix(in oklch,var(--ds-fg-1) 6%,transparent);
  --ds-press:color-mix(in oklch,var(--ds-fg-1) 10%,transparent);
  /* акцент: основна дія, виділення, фокус — і більше нічого */
  --ds-accent:oklch(.82 var(--ds-acc-c) var(--ds-acc-h));
  --ds-accent-hover:oklch(.865 calc(var(--ds-acc-c)*.9) var(--ds-acc-h));
  --ds-on-accent:oklch(.17 calc(var(--ds-acc-c)*.4) var(--ds-acc-h));
  --ds-accent-text:oklch(.84 calc(var(--ds-acc-c)*1.05) var(--ds-acc-h));
  --ds-selected:color-mix(in oklch,var(--ds-accent) 15%,transparent);
  --ds-focus:oklch(.80 calc(var(--ds-acc-c)*1.2 + .02) var(--ds-acc-h));
  /* маркер простору: чип простору, внутрішній квадрат логотипа, крапка вкладки */
  --ds-marker:oklch(.76 calc(var(--ds-space-c)*1.25) var(--ds-space-h));
  /* сталі значення — не залежать від простору */
  --ds-ok:oklch(.78 .13 155);--ds-warn:oklch(.82 .12 78);--ds-danger:oklch(.70 .15 25);
  --ds-pin:oklch(.62 .19 285);   /* лише піни коментарів */
  --ds-pick:oklch(.64 .17 255);  /* лише виділення елемента на полотні */
  /* глибина: блік зверху + м'яка тінь; межі окремо (`--ds-line-*`) */
  --ds-e-1:inset 0 1px 0 0 oklch(1 0 0/.045),0 1px 2px oklch(0 0 0/.28);
  --ds-e-2:inset 0 1px 0 0 oklch(1 0 0/.06),0 10px 28px -6px oklch(0 0 0/.55),0 2px 6px -2px oklch(0 0 0/.35);
  --ds-e-3:inset 0 1px 0 0 oklch(1 0 0/.07),0 28px 70px -14px oklch(0 0 0/.7),0 4px 12px -4px oklch(0 0 0/.4);
  /* сцена під макетами: світла за замовчуванням (рішення 27.11.2026), темна — `data-scene="dark"` */
  --ds-stage:oklch(.955 .003 var(--ds-base-h));--ds-stage-dot:oklch(.86 .004 var(--ds-base-h));
  --ds-stage-fg-1:oklch(.27 .006 var(--ds-base-h));--ds-stage-fg-2:oklch(.47 .006 var(--ds-base-h));
  --ds-stage-raised:oklch(1 0 0);--ds-stage-line:oklch(0 0 0/.13);
}
:root[data-scene="dark"]{
  --ds-stage:oklch(.172 .002 var(--ds-base-h));--ds-stage-dot:color-mix(in oklch,var(--ds-fg-1) 9%,transparent);
  --ds-stage-fg-1:oklch(.93 .003 var(--ds-base-h));--ds-stage-fg-2:oklch(.70 .004 var(--ds-base-h));
  --ds-stage-raised:oklch(.27 .004 var(--ds-base-h));--ds-stage-line:oklch(1 0 0/.14);
}

/* reduced motion: час лишається (згасання й далі кажуть «стан змінився»), відстань — нуль */
@media (prefers-reduced-motion:reduce){:root{--ds-move:0}}
```

- [ ] **Step 5: Прогнати тест**

Run: `node --test tests/ds-tokens.test.mjs`
Expected: `# pass 11`, `# fail 0`.

- [ ] **Step 6: Мутації-свідки** (кожну — окремо, побачити червоне, повернути)
  - `--ds-fg-3:oklch(calc(.645` → `calc(.56` → червоний «текст ≥ 4,5:1…»;
  - у правилі `space-4` `--ds-space-h:30` → `31` → червоний «простори: відтінок і хрома…»;
  - у `--ds-focus` `*1.2 + .02` → `*1.4 + .02` → червоний «гамут…» (простори 2 і 4 виходять за sRGB);
  - у перший блок `:root` дописати `color-scheme:dark;` → червоний «простір імен: tokens.css оголошує лише `--ds-*`…».

- [ ] **Step 7: Коміт**

```bash
git add -- app/tokens.css tests/_ds-eval.mjs tests/ds-tokens.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): токени --ds-* з OKLCH-генератором (колір простору — акцент) + охоронці контрасту й гамуту" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/tokens.css tests/_ds-eval.mjs tests/ds-tokens.test.mjs
```

---

### Task 2: Inter локально

**Files:**
- Create: `app/fonts/InterVariable.woff2`, `app/fonts/LICENSE-Inter.txt`
- Modify: `app/tokens.css` (рядок `@font-face` одразу після шапки-коментаря)
- Modify: `tests/ds-tokens.test.mjs` (новий тест перед тестом «reduced motion»)

- [ ] **Step 1: Додати тест шрифта** в `tests/ds-tokens.test.mjs` перед `test("reduced motion…`

```js
test("шрифт: @font-face веде на локальний InterVariable.woff2 (woff2), поруч — ліцензія OFL", () => {
  const url = TOKENS.match(/@font-face\s*\{[^}]*src:\s*url\("([^"]+)"\)\s*format\("woff2"\)/);
  assert.ok(url, "немає @font-face з url(...) format(\"woff2\")");
  const file = path.join(APP, url[1]);
  assert.ok(existsSync(file), `немає файла ${url[1]}`);
  assert.equal(readFileSync(file).subarray(0, 4).toString("latin1"), "wOF2", "файл не woff2");
  const lic = readFileSync(path.join(path.dirname(file), "LICENSE-Inter.txt"), "utf8");
  assert.match(lic, /SIL Open Font License/);
});
```

- [ ] **Step 2: Переконатися, що тест падає**

Run: `node --test --test-name-pattern="шрифт" tests/ds-tokens.test.mjs`
Expected: FAIL — `немає @font-face з url(...) format("woff2")`.

- [ ] **Step 3: Попросити дозвіл власника на завантаження.** Джерело — офіційні релізи Inter (OFL 1.1): https://github.com/rsms/inter/releases. Взяти останній реліз 4.x (на момент плану — v4.1; перевірити на сторінці). Назвати власнику файл, джерело й розмір:

```bash
curl -sIL "https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip" | grep -i '^content-length' | tail -1
```

- [ ] **Step 4: Завантажити в окрему порожню теку поза репо й подивитися вміст**

```bash
D="$(mktemp -d)" && curl -fL -o "$D/inter.zip" "https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip" && unzip -l "$D/inter.zip" | grep -E "InterVariable\.woff2|LICENSE" && echo "$D"
```

Expected: у списку `web/InterVariable.woff2` (прямий, не Italic) і `LICENSE.txt`. Якщо шляхи в архіві інші — взяти змінний woff2 прямого накреслення і файл ліцензії з того ж архіву.

- [ ] **Step 5: Покласти шрифт і ліцензію в `app/fonts/`** (`$D` — тека з кроку 4)

```bash
mkdir -p app/fonts && unzip -j "$D/inter.zip" "web/InterVariable.woff2" -d app/fonts/ && unzip -p "$D/inter.zip" "LICENSE.txt" > app/fonts/LICENSE-Inter.txt && head -c 4 app/fonts/InterVariable.woff2 && echo && grep -c "SIL Open Font License" app/fonts/LICENSE-Inter.txt
```

Expected: `wOF2` і число ≥ 1.

- [ ] **Step 6: Додати `@font-face` у `app/tokens.css`** — одразу після шапки-коментаря, перед `/* ───── Шар 1 · примітиви ───── */`:

```css
@font-face{font-family:"Inter";src:url("fonts/InterVariable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
```

Шрифт не вантажиться, доки якесь правило не візьме `var(--ds-font)` — тож видимих змін немає.

- [ ] **Step 7: Прогнати тести токенів**

Run: `node --test tests/ds-tokens.test.mjs`
Expected: `# pass 12`, `# fail 0`.

- [ ] **Step 8: Мутація-свідок:** `url("fonts/InterVariable.woff2")` → `url("fonts/Inter.woff2")` → червоний «шрифт…»; повернути.

- [ ] **Step 9: Коміт**

```bash
git add -- app/fonts/InterVariable.woff2 app/fonts/LICENSE-Inter.txt
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): Inter (OFL 1.1) локально + @font-face у tokens.css" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/fonts/InterVariable.woff2 app/fonts/LICENSE-Inter.txt app/tokens.css tests/ds-tokens.test.mjs
```

---

### Task 3: Модуль руху

**Files:**
- Create: `tests/motion.test.mjs`
- Create: `app/motion.js`

- [ ] **Step 1: Написати тест `tests/motion.test.mjs`**

```js
/* `app/motion.js` (Visual v2, крок 0): таблиці збігаються з `tokens.css`, криві рахуються як у CSS, помічники
   поважають reduced motion і не гублять помилок. Середовище — підробки, без браузера. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DURATIONS, CURVES, duration, bezier, EASE, cssCurve, canMove, swap, tween, flip } from "../app/motion.js";

const TOKENS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app", "tokens.css"), "utf8");

const reduced = (on) => ({ matchMedia: (q) => ({ matches: on && q === "(prefers-reduced-motion: reduce)" }) });

function fakeFrames() {
  const queue = [];
  return {
    raf: (cb) => { queue.push(cb); return queue.length; },
    caf: (id) => { queue[id - 1] = null; },
    run(now) { const cbs = queue.splice(0); for (const cb of cbs) cb?.(now); },
    get pending() { return queue.filter(Boolean).length; },
  };
}

test("тривалості збігаються з `--ds-d-1…4` у tokens.css", () => {
  for (const n of [1, 2, 3, 4]) {
    const m = TOKENS.match(new RegExp(`--ds-d-${n}:calc\\((\\d+)ms\\*var\\(--ds-motion\\)\\)`));
    assert.ok(m, `немає --ds-d-${n}`);
    assert.equal(DURATIONS[n], Number(m[1]), `--ds-d-${n}`);
  }
});

test("криві збігаються з `--ds-ease-*` у tokens.css", () => {
  const css = { out: "--ds-ease-out", inOut: "--ds-ease-in-out", in: "--ds-ease-in" };
  for (const [k, name] of Object.entries(css)) {
    const m = TOKENS.match(new RegExp(`${name}:cubic-bezier\\(([^)]+)\\)`));
    assert.ok(m, `немає ${name}`);
    assert.deepEqual(m[1].split(",").map(Number), [...CURVES[k]], name);
    assert.equal(cssCurve(k), `cubic-bezier(${CURVES[k].join(",")})`);
  }
});

test("duration: множник часу і межі кроків", () => {
  assert.equal(duration(2), 160);
  assert.equal(duration(3, 4), 960);
  assert.throws(() => duration(0), RangeError);
  assert.throws(() => duration(5), RangeError);
  assert.throws(() => duration(1.5), RangeError);
});

test("bezier рахує як CSS: кінці, лінійна, стандартна `ease`, характер наших кривих", () => {
  const lin = bezier([0, 0, 1, 1]);
  for (const t of [0, 0.25, 0.5, 0.9, 1]) assert.ok(Math.abs(lin(t) - t) < 1e-6, `linear(${t})`);
  assert.ok(Math.abs(bezier([0.25, 0.1, 0.25, 1])(0.5) - 0.8024) < 1e-3, "CSS ease(0.5) ≈ 0.8024");
  assert.equal(EASE.out(0), 0);
  assert.equal(EASE.out(1), 1);
  assert.ok(EASE.out(0.5) > 0.5, "out — швидкий початок");
  assert.ok(EASE.in(0.5) < 0.5, "in — повільний початок");
  let prev = 0;
  for (let t = 0.05; t <= 1; t += 0.05) { const v = EASE.inOut(t); assert.ok(v >= prev - 1e-9, "монотонна"); prev = v; }
});

test("canMove: reduced motion вимикає переміщення; без matchMedia — рух дозволено", () => {
  assert.equal(canMove(reduced(true)), false);
  assert.equal(canMove(reduced(false)), true);
  assert.equal(canMove({}), true);
});

test("swap без View Transitions: зміна одразу, Promise виконаний; помилка зміни — відхилений Promise", async () => {
  let done = false;
  await swap(() => { done = true; }, { document: {} });
  assert.equal(done, true);
  await assert.rejects(swap(() => { throw new Error("boom"); }, { document: {} }), /boom/);
});

test("swap з View Transitions: передає зміну браузеру й чекає саме на оновлення DOM", async () => {
  let got = null;
  const doc = {
    startViewTransition(cb) {
      got = cb;
      cb();
      return { updateCallbackDone: Promise.resolve("updated"), finished: Promise.reject(new Error("skipped")) };
    },
  };
  const fn = () => {};
  assert.equal(await swap(fn, { document: doc }), "updated");
  assert.equal(got, fn);
});

test("tween: кадри до кінця, останній — рівно 1; stop зупиняє", () => {
  const f = fakeFrames();
  const seen = [];
  tween(100, (p) => seen.push(p), { ...f, now: () => 0 });
  f.run(50);
  f.run(100);
  assert.equal(seen.length, 2);
  assert.ok(seen[0] > 0.5 && seen[0] < 1, "середина кривою out — більше половини");
  assert.equal(seen[1], 1);
  assert.equal(f.pending, 0);

  const g = fakeFrames();
  const seen2 = [];
  const h = tween(100, (p) => seen2.push(p), { ...g, now: () => 0 });
  g.run(30);
  h.stop();
  g.run(60);
  assert.equal(seen2.length, 1);
});

test("tween без руху: один кадр рівно 1 і жодного rAF", () => {
  const f = fakeFrames();
  const seen = [];
  tween(240, (p) => seen.push(p), { ...f, ...reduced(true), now: () => 0 });
  assert.deepEqual(seen, [1]);
  assert.equal(f.pending, 0);
  tween(0, (p) => seen.push(p), { ...f, now: () => 0 });
  assert.deepEqual(seen, [1, 1]);
});

function fakeEl(boxes) {
  const calls = [];
  let i = 0;
  return {
    calls,
    getBoundingClientRect: () => boxes[Math.min(i++, boxes.length - 1)],
    animate: (frames, opts) => { calls.push({ frames, opts }); return { frames, opts }; },
  };
}

test("flip: анімує зсув від старої рамки, тривалість кроку 2 і крива inOut", () => {
  const el = fakeEl([{ left: 10, top: 20 }, { left: 110, top: 20 }]);
  let mutated = false;
  const a = flip(el, () => { mutated = true; }, { scale: 1 });
  assert.equal(mutated, true);
  assert.ok(a);
  assert.deepEqual(el.calls[0].frames, [{ transform: "translate(-100px,0px)" }, { transform: "none" }]);
  assert.equal(el.calls[0].opts.duration, 160);
  assert.equal(el.calls[0].opts.easing, "cubic-bezier(0.6,0,0.2,1)");
});

test("flip: без руху або без зсуву — лише зміна, без анімації", () => {
  const still = fakeEl([{ left: 5, top: 5 }, { left: 5, top: 5 }]);
  assert.equal(flip(still, () => {}, {}), null);
  assert.equal(still.calls.length, 0);
  const rm = fakeEl([{ left: 0, top: 0 }, { left: 40, top: 0 }]);
  assert.equal(flip(rm, () => {}, reduced(true)), null);
  assert.equal(rm.calls.length, 0);
});
```

- [ ] **Step 2: Переконатися, що тест падає**

Run: `node --test tests/motion.test.mjs`
Expected: FAIL — `ERR_MODULE_NOT_FOUND` для `app/motion.js`.

- [ ] **Step 3: Створити `app/motion.js`**

```js
/**
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й три помічники — `swap` (зміна DOM у View Transition),
 * `tween` (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове).
 *
 * Значення ті самі, що в `tokens.css` (`--ds-d-*`, `--ds-ease-*`) — охоронець `tests/motion.test.mjs` звіряє обидва
 * джерела. Середовище (документ, rAF, matchMedia, годинник, множник часу) передається явно — модуль без глобалів,
 * тому тестується в node; у браузері його дає `browserEnv()`.
 *
 * Правило руху (спека, розділ 5): анімуємо лише `transform`, `opacity`, `clip-path`, тінь. Під
 * `prefers-reduced-motion` нічого не переїжджає (`tween` одразу ставить кінець, `flip` не анімує); згасання лишаються —
 * вони теж кажуть «стан змінився». Камера сюди не переїжджає: у неї своя математика й своя стала (`camera.js`).
 */

/** Тривалості кроків 1…4 у мс (індекс 0 — «без руху»). */
export const DURATIONS = Object.freeze([0, 100, 160, 240, 320]);

/** Криві: `out` — поява, `inOut` — переміщення того, що вже на екрані, `in` — зникнення (завжди коротше). */
export const CURVES = Object.freeze({
  out: Object.freeze([0.2, 0.8, 0.2, 1]),
  inOut: Object.freeze([0.6, 0, 0.2, 1]),
  in: Object.freeze([0.4, 0, 1, 1]),
});

/** Тривалість кроку `n` (1…4) у мс із множником часу `scale` (`--ds-motion`). */
export function duration(n, scale = 1) {
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new RangeError(`duration step must be 1..4, got ${n}`);
  return DURATIONS[n] * scale;
}

/** `cubic-bezier(x1,y1,x2,y2)` як функція t∈[0,1] → прогрес — так само, як рахує CSS (Ньютон, потім бісекція). */
export function bezier([x1, y1, x2, y2]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (u) => ((ax * u + bx) * u + cx) * u;
  const sy = (u) => ((ay * u + by) * u + cy) * u;
  const dx = (u) => (3 * ax * u + 2 * bx) * u + cx;
  const solve = (x) => {
    let u = x;
    for (let k = 0; k < 8; k++) {
      const e = sx(u) - x;
      if (Math.abs(e) < 1e-7) return u;
      const d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    let lo = 0, hi = 1;
    u = x;
    while (hi - lo > 1e-7) {
      if (sx(u) < x) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    return u;
  };
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : sy(solve(t)));
}

/** Готові функції кривих для `tween`. */
export const EASE = Object.freeze({ out: bezier(CURVES.out), inOut: bezier(CURVES.inOut), in: bezier(CURVES.in) });

/** Крива як рядок CSS — для `el.animate()`. */
export const cssCurve = (name) => `cubic-bezier(${CURVES[name].join(",")})`;

/** Чи можна переміщати. Під `prefers-reduced-motion: reduce` — ні. */
export function canMove(env) {
  return !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

/**
 * Змінити DOM усередині View Transition, коли браузер уміє; інакше — одразу. Повертає Promise, що виконується, коли DOM
 * уже змінено, і відхиляється, якщо `mutate` кинув — помилка зміни не губиться в жодній гілці. Під reduced motion
 * перехід лишається: стилі `::view-transition-*` там — лише згасання.
 */
export function swap(mutate, env) {
  const doc = env.document;
  if (!doc?.startViewTransition) {
    try { mutate(); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
  }
  const vt = doc.startViewTransition(mutate);
  vt.finished.catch(() => {});
  return vt.updateCallbackDone;
}

/**
 * Прогрес 0→1 за `ms` мілісекунд кривою `ease`, кадрами `env.raf`; `onFrame(p)` отримує вже згладжений прогрес.
 * Без руху (`ms` ≤ 0 або reduced motion) — один виклик `onFrame(1)`. Повертає `{ stop() }`.
 */
export function tween(ms, onFrame, env, ease = EASE.out) {
  if (ms <= 0 || !canMove(env)) { onFrame(1); return { stop() {} }; }
  const t0 = env.now();
  let id = 0, live = true;
  const step = (now) => {
    if (!live) return;
    const t = Math.min(1, (now - t0) / ms);
    onFrame(ease(t));
    if (t < 1) id = env.raf(step);
  };
  id = env.raf(step);
  return { stop() { live = false; env.caf?.(id); } };
}

/**
 * FLIP: замір → `mutate()` → анімація `transform` від старої рамки до нової. Лише зсув: ширину й висоту веде CSS
 * (масштаб спотворив би радіуси). Без руху або без зсуву — лише зміна. Повертає Animation або null.
 */
export function flip(el, mutate, env, opts = {}) {
  const a = el.getBoundingClientRect();
  mutate();
  const b = el.getBoundingClientRect();
  const dx = a.left - b.left, dy = a.top - b.top;
  if ((dx === 0 && dy === 0) || !canMove(env) || typeof el.animate !== "function") return null;
  const ms = opts.ms ?? duration(2, env.scale ?? 1);
  return el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }],
    { duration: ms, easing: opts.easing ?? cssCurve("inOut") });
}

/** Середовище браузера для помічників вище. */
export function browserEnv(win = globalThis) {
  return {
    document: win.document,
    matchMedia: win.matchMedia?.bind(win),
    raf: win.requestAnimationFrame?.bind(win),
    caf: win.cancelAnimationFrame?.bind(win),
    now: () => win.performance.now(),
    scale: 1,
  };
}
```

- [ ] **Step 4: Прогнати тести**

Run: `node --test tests/motion.test.mjs && node --test tests/i18n*.test.mjs`
Expected: `motion.test.mjs` — `# pass 11`, `# fail 0`; тести i18n зелені (у `motion.js` немає кириличних рядкових літералів).

- [ ] **Step 5: Мутації-свідки** (кожну — окремо, побачити червоне, повернути)
  - `DURATIONS` `160` → `150` → червоний «тривалості збігаються…»;
  - у `tween` прибрати `|| !canMove(env)` → червоний «tween без руху…»;
  - у `swap` `return vt.updateCallbackDone` → `return vt.finished` → червоний «swap з View Transitions…»;
  - у `flip` прибрати `!canMove(env) ||` → червоний «flip: без руху…».

- [ ] **Step 6: Коміт**

```bash
git add -- app/motion.js tests/motion.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): motion.js — тривалості й криві з tokens.css, swap/tween/flip з reduced motion" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/motion.js tests/motion.test.mjs
```

---

### Task 4: Храповик літералів

**Files:**
- Create: `tests/_ds-ratchet.mjs`
- Create: `tests/ds-ratchet.test.mjs`
- Create: `tests/_ds-ratchet.json` (генерується тестом)

- [ ] **Step 1: Створити лічильник `tests/_ds-ratchet.mjs`**

```js
/* Лічильник літералів для храповика Visual v2 (`tests/ds-ratchet.test.mjs`). Рахує ОГОЛОШЕННЯ (не значення): одне
   `transition:opacity .16s ease,transform .16s ease` — це один літерал тривалості й один літерал кривої. Власні
   властивості (`--x:…`) не рахуються: це визначення токенів, а не їх обхід. Коментарі вирізаються першими. */

export const CLASSES = ["font-size", "radius", "shadow", "duration", "easing", "z-index", "color", "uppercase"];

const TIME = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)m?s(?![\w-])/;
const EASE_WORD = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|linear)(?![\w-])/;
const COLOR = /#[0-9a-fA-F]{3,8}(?![\w-])|(?<![\w-])(?:rgba?|hsla?)\(/;

/** Скільки оголошень кожного класу пише значення літералом, а не `var(--…)`. */
export function countLiterals(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const counts = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  for (const m of clean.matchAll(/(?<=[{;])\s*([a-z-]+)\s*:\s*([^;{}]+)/g)) {
    const prop = m[1];
    if (prop.startsWith("--")) continue;
    const value = m[2].trim();
    if (prop === "font-size" && /\d+(\.\d+)?px/.test(value)) counts["font-size"]++;
    if (/^border(-[a-z]+)*-radius$/.test(prop) && /(?<![\w-])(\.\d+|[1-9]\d*\.?\d*)(px|em|%)/.test(value)) counts.radius++;
    if (prop === "box-shadow" && value !== "none" && /\d/.test(value.replace(/var\([^)]*\)/g, ""))) counts.shadow++;
    if (/^(transition|animation)(-duration|-delay)?$/.test(prop) && TIME.test(value)) counts.duration++;
    if (/^(transition|animation)(-timing-function)?$/.test(prop) && (EASE_WORD.test(value) || value.includes("cubic-bezier("))) counts.easing++;
    if (prop === "z-index" && /^-?\d+$/.test(value)) counts["z-index"]++;
    if (COLOR.test(value)) counts.color++;
    if (prop === "text-transform" && value === "uppercase") counts.uppercase++;
  }
  return counts;
}
```

- [ ] **Step 2: Написати тест `tests/ds-ratchet.test.mjs`**

```js
/* Храповик Visual v2 (спека, 6.1): скільки літералів кожного класу живе в `app/styles.css` — кеглі, радіуси, тіні,
   тривалості, криві, z-index, кольори, `uppercase`. Число не сміє зрости (нова частина бере `--ds-*`), а коли зона
   мігрувала й літералів поменшало — знімок опускають у тому самому PR (інакше храповик провисає і наступна правка
   тихо поверне літерал). Оновити знімок: `UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CLASSES, countLiterals } from "./_ds-ratchet.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STYLES = path.join(HERE, "..", "app", "styles.css");
const SNAP = path.join(HERE, "_ds-ratchet.json");
const UPDATE = process.env.UPDATE_DS_RATCHET === "1";

const actual = countLiterals(readFileSync(STYLES, "utf8"));
if (UPDATE) {
  const snap = { source: "app/styles.css", note: "tests/ds-ratchet.test.mjs; only ever lower these numbers", counts: actual };
  writeFileSync(SNAP, JSON.stringify(snap, null, 2) + "\n");
}
const base = JSON.parse(readFileSync(SNAP, "utf8")).counts;

test("лічильник не сліпий: на зразку рахує кожен клас рівно раз, токени й визначення токенів — ні", () => {
  const sample = ".a{font-size:12px;border-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:opacity .16s ease;"
    + "z-index:90;color:#fff;text-transform:uppercase}"
    + ".b{font-size:var(--ds-fs-2);border-radius:var(--ds-r-1);box-shadow:var(--ds-e-1);"
    + "transition:opacity var(--ds-d-1) var(--ds-ease-out);z-index:var(--ds-z-pop);color:var(--ds-fg-1);--x:#fff;border-radius:0}"
    + "/* .c{font-size:99px} */";
  assert.deepEqual(countLiterals(sample),
    { "font-size": 1, radius: 1, shadow: 1, duration: 1, easing: 1, "z-index": 1, color: 2, uppercase: 1 });
});

test("знімок покриває всі класи і styles.css справді має літерали (інакше храповик нічого не тримає)", () => {
  assert.deepEqual(Object.keys(base).sort(), [...CLASSES].sort());
  assert.ok(actual["font-size"] > 50, `font-size: ${actual["font-size"]} — лічильник не бачить styles.css`);
});

test("храповик: літералів не більше, ніж у знімку (нове — лише через `--ds-*`)", () => {
  const grew = CLASSES.filter((c) => actual[c] > base[c]).map((c) => `${c}: було ${base[c]}, стало ${actual[c]}`);
  assert.deepEqual(grew, [], "додано літерал — візьміть токен `--ds-*` з app/tokens.css");
});

test("храповик: знімок не відстає — літералів поменшало, тож опустіть знімок у цьому ж PR", () => {
  const fell = CLASSES.filter((c) => actual[c] < base[c]).map((c) => `${c}: у знімку ${base[c]}, насправді ${actual[c]}`);
  assert.deepEqual(fell, [], "UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs і закомітьте tests/_ds-ratchet.json");
});
```

- [ ] **Step 3: Переконатися, що без знімка тест падає**

Run: `node --test tests/ds-ratchet.test.mjs`
Expected: FAIL — `ENOENT … tests/_ds-ratchet.json`.

- [ ] **Step 4: Зняти знімок і подивитися на нього**

Run: `UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs && cat tests/_ds-ratchet.json`
Expected на v0.40.0 (a961c12): `font-size 221, radius 107, shadow 33, duration 10, easing 7, z-index 14, color 69, uppercase 12`. Якщо `main` уже пішов далі — числа інші, і це нормально; перевірити лише, що `font-size` > 50.

- [ ] **Step 5: Прогнати без оновлення**

Run: `node --test tests/ds-ratchet.test.mjs`
Expected: `# pass 4`, `# fail 0`.

- [ ] **Step 6: Мутації-свідки** (кожну — окремо, побачити червоне, повернути `git checkout -- app/styles.css`)
  - дописати в кінець `app/styles.css` рядок `.zz{font-size:10.5px}` → червоний «храповик: літералів не більше…»;
  - перший `font-size:11px` у `app/styles.css` замінити на `font-size:var(--ds-fs-1)` → червоний «храповик: знімок не відстає…».

- [ ] **Step 7: Коміт**

```bash
git add -- tests/_ds-ratchet.mjs tests/ds-ratchet.test.mjs tests/_ds-ratchet.json
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): храповик літералів styles.css (кеглі, радіуси, тіні, рух, z, кольори, uppercase) зі знімком" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ratchet.mjs tests/ds-ratchet.test.mjs tests/_ds-ratchet.json
```

---

### Task 5: Повний прогін і ревʼю гілки

**Files:** без змін (лише перевірка).

- [ ] **Step 1: Усі юніт-тести**

Run: `npm test`
Expected: усе зелене. Якщо якийсь наявний тест вимагає, щоб кожен `app/*.js` був десь підключений або занесений у перелік, — прочитати його правило й виконати його (наприклад, внести `motion.js` до переліку з коментарем «крок 0 Visual v2: підключає крок 1»), а не обходити.

- [ ] **Step 2: Гілка містить лише нові файли**

Run: `git diff --stat docs/visual-v2...HEAD && git status --short`
Expected: лише `app/tokens.css`, `app/motion.js`, `app/fonts/InterVariable.woff2`, `app/fonts/LICENSE-Inter.txt`, `tests/_ds-eval.mjs`, `tests/_ds-ratchet.mjs`, `tests/_ds-ratchet.json`, `tests/ds-tokens.test.mjs`, `tests/motion.test.mjs`, `tests/ds-ratchet.test.mjs`; `git status` порожній.

- [ ] **Step 3: Ревʼю** — `superpowers:requesting-code-review` по всій гілці проти спеки (розділи 4–6, 8 крок 0, 10).

- [ ] **Step 4: Зупинитися.** Не зливати й не пушити: гілка чекає на злиття всього Флоу (А, Б, В) у `main` (задача 6). Коротко доповісти власнику: що готово, що задача 6 чекає злиття всього Флоу.

---

### Task 6: Підключення (лише після злиття ВСЬОГО Флоу (А, Б, В) у `main`)

**Передумова:** увесь Флоу (А, Б, В) уже в `main` (рішення власника 29.11.2026); сесії-контролеру Флоу написано, що крок 0 Visual v2 підключає `tokens.css` в `app/index.html` і `app/serve.py` (два рядки), і вона не заперечує.

**Files:**
- Create: `tests/ds-wiring.test.mjs`
- Modify: `app/index.html` (рядок `<link rel="stylesheet" href="styles.css">`)
- Modify: `app/serve.py` (кортеж `SHELL_MODULES`; рядок `PAGES_PREVIEW_PAGE` з `shell/styles.css`) — шукати за якорем-текстом, не за номером рядка
- Modify: `tests/_ds-ratchet.json` (один новий знімок після всього Флоу)

- [ ] **Step 1: Перебазуватися на `main` з усім Флоу (А, Б, В)**

Run: `git rebase main`
Expected: без конфліктів (гілка має лише нові файли).

- [ ] **Step 2: Перезняти знімок храповика й перевірити охоронці токенів**

Run: `UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs && node --test tests/ds-ratchet.test.mjs tests/ds-tokens.test.mjs tests/motion.test.mjs && git diff tests/_ds-ratchet.json`
Expected: усе зелене; у диффі — числа зросли рівно на літерали, які приніс увесь Флоу (А, Б, В): одне перезняття вбирає їх усі разом, а не по одному на кожне злиття Флоу. Орієнтир — пробне злиття з `feat/flow-2c-p` (А+Б+В) 29.11: font-size 230→309, radius 107→166, shadow 33→71, z-index 14→32, uppercase 12→18, duration 10→15, easing 7→10, color 69→69. Якщо `ds-tokens` червоний на «styles.css не оголошує `--ds-*`» або на «простори…» — зупинитися й з'ясувати з контролером Флоу, а не правити тест.

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): знімок храповика після злиття всього Флоу (А, Б, В)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ratchet.json
```

- [ ] **Step 3: Написати тест `tests/ds-wiring.test.mjs`**

```js
/* Підключення фундаменту Visual v2 (крок 0, задача 6): `tokens.css` вантажиться ПЕРЕД `styles.css` і в інструменті, і в
   превʼю (обгортка + перелік `SHELL_MODULES`, що їде в publish/shell/). Порядок важливий: styles.css читає `--ds-*`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const read = (f) => readFileSync(path.join(APP, f), "utf8");

function before(src, a, b, where) {
  const i = src.indexOf(a), j = src.indexOf(b);
  assert.ok(i >= 0, `${where}: немає ${a}`);
  assert.ok(j >= 0, `${where}: немає ${b}`);
  assert.ok(i < j, `${where}: ${a} мусить стояти перед ${b}`);
}

test("інструмент: index.html вантажить tokens.css перед styles.css", () => {
  before(read("index.html"), '<link rel="stylesheet" href="tokens.css">', '<link rel="stylesheet" href="styles.css">', "app/index.html");
});

test("превʼю: tokens.css їде в publish/shell/ і обгортка вантажить його перед styles.css", () => {
  const src = read("serve.py");
  const m = src.match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/);
  assert.ok(m, "у serve.py немає SHELL_MODULES");
  assert.match(m[1], /'tokens\.css'/);
  const page = src.match(/PAGES_PREVIEW_PAGE = """([\s\S]*?)"""/);
  assert.ok(page, "у serve.py немає PAGES_PREVIEW_PAGE");
  before(page[1], '<link rel="stylesheet" href="shell/tokens.css">', '<link rel="stylesheet" href="shell/styles.css">', "PAGES_PREVIEW_PAGE");
});
```

- [ ] **Step 4: Переконатися, що тест падає**

Run: `node --test tests/ds-wiring.test.mjs`
Expected: FAIL обидва — `немає <link rel="stylesheet" href="tokens.css">` і `'tokens.css'` не в `SHELL_MODULES`.

- [ ] **Step 5: Підключити в інструменті** — `app/index.html`, рядок перед `<link rel="stylesheet" href="styles.css">`:

```html
<link rel="stylesheet" href="tokens.css">
```

- [ ] **Step 6: Підключити в превʼю** — `app/serve.py`:
  - у кортежі `SHELL_MODULES` одразу після `'styles.css',` дописати `'tokens.css',` (шукати за якорем: поруч Флоу дописав `'agent-mark.js'`, `'key-hint.js'`; файл їде в `publish/shell/` байт у байт, як і решта);
  - у `PAGES_PREVIEW_PAGE` рядок перед `<link rel="stylesheet" href="shell/styles.css">`:

```html
<link rel="stylesheet" href="shell/tokens.css">
```

- [ ] **Step 7: Прогнати тести**

Run: `node --test tests/ds-wiring.test.mjs && npm test`
Expected: `ds-wiring` — `# pass 2`; `npm test` зелений (у т. ч. `tests/test_serve.py`: кожен файл `SHELL_MODULES` існує; `tests/pwa.test.mjs`: PWA-файли не в `SHELL_MODULES`).

- [ ] **Step 8: Жива перевірка** — два файли, кожен під замком (команда — у «Спільних правилах»): `tests/live/canvas.test.mjs` і `tests/live/ext-shell.test.mjs`.
Expected: `rc=0` обидва.

- [ ] **Step 9: Мутація-свідок:** переставити `<link … tokens.css>` після `styles.css` в `app/index.html` → червоний «інструмент: index.html вантажить tokens.css перед styles.css»; повернути.

- [ ] **Step 10: Коміт**

```bash
git add -- tests/ds-wiring.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): підключити tokens.css перед styles.css в інструменті й у превʼю (видимих змін немає)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/index.html app/serve.py tests/ds-wiring.test.mjs
```

- [ ] **Step 11: Доповісти власнику й контролеру Флоу:** крок 0 готовий до злиття; видимих змін немає; номер версії призначає контролер Флоу; нові екрани Флоу (агентська панель, журнал правок, піни на полотні флоу, діалог експорту) мігрують на `--ds-*`, `popover` і `motion.js` хвилями кроків 1–7.

---

## Поза цим планом (наступні кроки — окремими планами)

- Рестайл зон, кроки 1–9 спеки (меню й поповери → тултіпи й тост → ⌘K → острівець → праві панелі → дерево → вкладки → `#bar` → головна, налаштування, діалоги). Кожен PR опускає знімок храповика і додає зону до «мігрованих» (там — лише `var(--ds-*)` / `var(--_*)`).
- Сітка висот у `tests/css-guards.test.mjs` (24/28/32/46 → 24/28/32/36/40/52 + `--ds-ctl`) — у кроці 1, коли перша зона візьме `--ds-ctl`.
- Застосування `--ds-font`: тоді ж — `fonts/` у публікацію превʼю, `'.woff2': 'font/woff2'` у `Handler.extensions_map` (`app/serve.py`), `color-scheme` для оболонки.
- Правило «`translate`/`scale` у переходах множиться на `var(--ds-move)`» — з першою зоною, що анімує переміщення.
- Мініатюри просторів у «Налаштуваннях» (`.sw[data-val]`) на генераторі — крок 9; `app/module-kit/kit-vars.js` — звірити, коли зміняться токени оболонки, від яких він залежить.
- Світла тема інтерфейсу, «перевернута L» за `:root[data-ui="2"]`, тест-еталон оболонки — крок 10. Контраст як налаштування користувача — пізніше.

## Самоперевірка плану

- **Покриття спеки, крок 0:** `app/tokens.css` — задачі 1–2; `app/motion.js` + юніт-тести — задача 3; тест контрасту генератора (6 просторів × контраст 0/0,5/1) — задача 1; храповик зі знімком — задача 4; Inter локально — задача 2. Рішення власника: акцент = колір простору (`--ds-acc-h:var(--ds-space-h)`), світла сцена типово, Inter, світла тема відкладена — задача 1.
- **Без заглушок:** увесь код — повністю; єдине, що виконавець уточнює сам, — номер останнього релізу Inter 4.x і розмір архіву (крок 2.3), бо їх показує лише сторінка релізів у день виконання.
- **Узгодженість імен:** `dsTheme`/`contrast`/`calcNumber`/`declarations`/`stripComments`/`stripMedia` (задача 1) — ті самі в тестах; `DURATIONS`/`CURVES`/`duration`/`bezier`/`EASE`/`cssCurve`/`canMove`/`swap`/`tween`/`flip`/`browserEnv` (задача 3); `CLASSES`/`countLiterals` (задача 4); атрибути `data-space-color="space-N"` і `data-scene="dark"` — у `tokens.css` і в `_ds-eval.mjs` однакові.

## Поправки після ревʼю (27.11)

Фінальний ревʼю задач 1–4 знайшов чотири діри в коді самого плану; виправлено окремими комітами з мутаціями-свідками, тож код у задачах вище — вихідна версія, а чинна — у гілці.

- **I1, храповик** (`tests/_ds-ratchet.mjs`): колір літералом — також `oklch/oklab/lab/lch/hwb/color(…)` без `var(` в аргументах (`oklch(… var(--sp-h))` — не літерал); кегль рахується й у шорткаті `font` (px до `/`). Знімок: `font-size` 221 → 230, решта без змін.
- **I2, обчислювач** (`tests/_ds-eval.mjs`): `calcNumber` спершу розбиває на токени за правилами CSS, бінарні `+`/`-` — лише з пробілами з обох боків; `calc(.162-.02*x)` тепер кидає, а не проходить охоронці контрасту.
- **I3, простір імен** (`tests/ds-tokens.test.mjs`): охоронець «tokens.css оголошує лише `--ds-*`» бачить і вміст `@media`; at-правил рівно два (`@font-face` і reduced motion) — нове спершу вчать обчислювач.
- **M1, пін** (`app/tokens.css`): `--ds-pin:#7c6cf0` = `LOCAL_PIN_COLOR` з `app/app.js` (спека 4.5) + охоронець рівності. Тепер у `ds-tokens.test.mjs` 14 тестів (було 12).
