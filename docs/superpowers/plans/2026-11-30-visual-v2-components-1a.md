# Visual v2 — компоненти, партія 1a: охоронці, бейдж / клавіша / чип, кнопка, поле, сегмент, вітрина — план виконання

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** перші справжні компоненти дизайн-системи `ds-*` поверх фундаменту кроку 0 — кнопка (і кнопка з меню), бейдж, клавіша, чип, поле, сегмент — з охоронцями правил і вітриною `app/ds.html`, на якій кожен компонент видно в кожному стані.

**Архітектура:** варіант А спеки компонентів. Кожен компонент — чистий будівник HTML-рядка `xxxHTML(opts)` (без власного тексту, текст екранується, `attrs` доходить до кореня) і, де є поведінка, контролер `attachX(el, opts, env)`. Стилі — один файл `app/ds.css`, лише на токенах `--ds-*` з `app/tokens.css`; стан — атрибутами ARIA; примусові стани вітрини — `data-ds-force`. Вітрина малюється тими самими будівниками з опису `CASES`, який читають і охоронці.

**Стек:** ES-модулі без збирача, CSS на `--ds-*`, `node --test`, Playwright (chromium) для живого тесту.

**Спека:** `docs/superpowers/specs/2026-11-30-visual-v2-components-design.md` (далі — «спека»). База — спека Visual v2 і крок 0 (`app/tokens.css`, `app/motion.js`, `app/fonts/`).

**Партія 1b** (окремий план, пишеться паралельно з виконанням цього): `ds-place.js`, меню, тултіп, тост, діалог, палітра ⌘K, `tests/ds-behaviour.test.mjs`, живий еталон `tests/live/ds-ref.test.mjs`.

---

## Спільні правила

- **Гілка.** Крок 0 і шар компонентів живуть на одній гілці й ідуть у `main` одним злиттям — лише після злиття всього Флоу (А, Б, В), рішення власника 29.11. Працюйте на гілці кроку 0, спершу підтягнувши її до гілки зі спекою й цим планом:
  ```bash
  git merge --ff-only docs/visual-v2-components
  ```
  Якщо `--ff-only` відмовляє — зупиніться й напишіть контролеру, не зливайте вручну.
- **Лише нові файли** з карти нижче. Жодної правки `app/styles.css`, `app/app.js`, `app/index.html`, `app/i18n*.js`, `serve.py`, наявних тестів — їх щодня міняє Флоу.
- **Коміт** — тільки так (нові файли спершу `git add`, бо `commit -- <шлях>` не бачить невідстежених):
  ```bash
  git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>
  ```
  Ніколи `git add -A`, ніколи `git push`. Після коміту `git status --short` порожній: скрипт релізу робить `git add -A`, тож сміття в дереві потрапить у реліз.
- **Юніт-тест одного файла:** `node --test tests/<файл>`.
- **Живий тест** — під спільним замком, по одному файлу, з тимчасовим `HOME` і `--import ./tests/live/_env.mjs` (без нього Playwright шукає браузери в тимчасовому домі й падає «Executable doesn't exist»):
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/ds-gallery.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Не чіпати:** живе полотно на порту 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`. Ніяких `pkill` / `killall` за шаблоном.
- **Свідок після кожного коміту.** Зелений тест чогось вартий, лише якщо він червоніє на зламаному коді. Кожне завдання закінчується свідком: зламати рівно одне місце готовою командою, побачити червоний, повернути `git checkout -- <файл>`, побачити зелений. Свідок нічого не комітить.
- **Тексти.** Будівники не мають власного тексту — усе передає викликач (у застосунку — через `t()`). Тексти вітрини — англійською (спека, 6): кирилиця в рядках `app/*.js` заборонена охоронцем `i18n-literals`; коментарі — українською, як у всьому репозиторії.
- **Публічний репозиторій:** жодних справжніх імен, внутрішніх хостів, абсолютних локальних шляхів у файлах.
- **Принцип 6:** компонента «пін» немає й не буде (`tests/principle6.test.mjs`).

## Межа з Флоу

- План додає лише нові файли, тож текстових конфліктів з гілками Флоу немає. Класи `ds-*` у застосунку не вживаються до «переходу» (спека, 8) — він після Флоу.
- Живий тест бере смугу портів `55100…55199`. Перевірено 30.11: Флоу займає `56100` і `56500`, `main` і крок 0 — до `54000`. Якщо після злиття з Флоу `tests/live-ports.test.mjs` покаже збіг — перенесіть `PORT_BASE` на першу вільну сотню.
- `ds.css` не входить у храповик (`tests/ds-ratchet.test.mjs` рахує лише `app/styles.css`): тут правило суворіше — охоронець завдання 1.

## Карта файлів

| Файл | Відповідальність | Завдання |
|---|---|---|
| `tests/_ds-css.mjs` | правила `ds.css` як чиста функція `cssViolations(css)` | 1 |
| `tests/ds-css.test.mjs` | кожне правило на зразку + справжній `ds.css` | 1 |
| `app/ds.css` | стилі всіх компонентів, по розділу на компонент | 1–5 |
| `tests/_ds-html.mjs` | помічники тестів будівників: `textOf`, `classOf` | 2 |
| `app/ds-tag.js`, `tests/ds-tag.test.mjs` | бейдж, клавіша, чип | 2 |
| `app/ds-button.js`, `tests/ds-button.test.mjs` | кнопка, кнопка з меню | 3 |
| `app/ds-field.js`, `tests/ds-field.test.mjs` | поле вводу | 4 |
| `app/ds-segment.js`, `tests/ds-segment.test.mjs` | сегмент: будівник, клавіші `segKey`, контролер `attachSegment` | 5 |
| `app/ds-gallery.js` | `CASES` + `renderGallery(doc, env)` | 6 |
| `app/ds.html` | сторінка вітрини | 6 |
| `tests/ds-gallery.test.mjs`, `tests/ds-vocab.test.mjs` | повнота вітрини; словник класів і межа `data-ds-force` | 6 |
| `tests/live/ds-gallery.test.mjs` | вітрина в браузері | 7 |

Спека (7) називає охоронця будівників `ds-builders`; тут він розкладений на чотири файли за компонентами, щоб кожне завдання мало свій червоний тест. Поведінку сегмента (`attachSegment`) перевіряє живий тест завдання 7; node-тести контролерів з підробленим DOM (`ds-behaviour`) з'являться в 1b разом із меню й палітрою.

---

## Завдання 1: охоронець `ds.css` і каркас файла

**Файли:**
- Створити: `tests/ds-css.test.mjs`, `tests/_ds-css.mjs`, `app/ds.css`

- [ ] **Крок 1: тест.** Створіть `tests/ds-css.test.mjs`:

<!-- file: tests/ds-css.test.mjs -->
```js
/* Правила `app/ds.css` (спека компонентів, 2.4–2.5): лише токени, простір `.ds-*`, стани парою з примусом вітрини,
   переміщення множаться на `--ds-move`. Кожне правило спершу ловиться на зразку — щоб зелений результат на справжньому
   файлі щось означав. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { cssViolations, literals } from "./_ds-css.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
const kinds = (css) => cssViolations(css).map((v) => v.split(":")[0].split(" ")[0]);

test("зразки: кожне правило ловить своє порушення", () => {
  assert.deepEqual(kinds(".x{color:var(--ds-fg-1)}"), ["scope"]);
  assert.deepEqual(kinds(".ds-a{color:#fff}"), ["color"]);
  assert.deepEqual(kinds(".ds-a{color:oklch(.5 .1 30)}"), ["color", "literal", "literal", "literal"]);
  assert.deepEqual(kinds(".ds-a{height:30px}"), ["literal"]);
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) ease}"), ["easing"]);
  assert.deepEqual(kinds(".ds-a{transition:opacity .2s var(--ds-ease-out)}"), ["literal"]);
  assert.deepEqual(kinds(".ds-a:hover{color:var(--ds-fg-1)}"), ["force"]);
  assert.deepEqual(kinds(".ds-a:focus-within{color:var(--ds-fg-1)}"), ["force"]);
  assert.deepEqual(kinds(".ds-a{transform:translateY(var(--_lift))}"), ["move"]);
  assert.deepEqual(kinds(".ds-a{--ds-fg-1:red}"), ["token-def"]);
  assert.deepEqual(kinds(".ds-a{--_c:#fff}"), ["private-type"]);
  assert.deepEqual(kinds(".ds-a{--_t:120ms}"), ["private-type"]);
});

test("зразки: дозволене не ловиться", () => {
  assert.deepEqual(cssViolations(
    ".ds-a{--_h:220px;--_mix:40%;height:var(--_h);padding:0 var(--ds-g-4);box-shadow:inset 0 0 0 1px var(--ds-line-1);"
    + "outline:2px solid var(--ds-focus);outline-offset:-1px;width:100%;"
    + "background:color-mix(in oklch,var(--ds-accent) var(--_mix),transparent);transform:scale(calc(1 - var(--_p)*var(--ds-move)))}"
    + '.ds-a:is(:hover,[data-ds-force~="hover"]){color:var(--ds-fg-1)}'
    + '.ds-a:is(:focus-within,[data-ds-force~="focus"]){color:var(--ds-fg-1)}'), []);
  assert.deepEqual(literals("calc(var(--ds-r-2) + var(--_pad))"), []);
});

test("app/ds.css дотримується правил", () => {
  assert.match(CSS, /\.ds-[a-z][^{]*\{/, "у ds.css немає жодного правила `.ds-*` — охоронцю нічого стерегти");
  assert.deepEqual(cssViolations(CSS), []);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-css.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `tests/_ds-css.mjs` ще немає.

- [ ] **Крок 3: правила.** Створіть `tests/_ds-css.mjs`:

<!-- file: tests/_ds-css.mjs -->
```js
/* Правила `app/ds.css` (спека компонентів, 2.4–2.5) як чиста функція — щоб кожне правило мало свій зразок у тесті.
   Повертає перелік порушень рядками «правило: селектор { властивість }». */

export const ALLOWED_LITERALS = Object.freeze(["0", "1", "1px", "2px", "-1px", "50%", "100%"]);

const EASE_WORD = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)(?![\w-])/;
const COLOR = /#[0-9a-fA-F]{3,8}(?![\w-])|(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/;
const TIME = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)m?s(?![\w-])/;
const FORCE = { hover: "hover", "focus-visible": "focus", "focus-within": "focus", active: "active" };

/** Прибирає `var(...)` з урахуванням вкладених дужок. */
export function dropVars(value) {
  let out = "", i = 0;
  while (i < value.length) {
    if (value.startsWith("var(", i)) {
      let depth = 0, j = i;
      for (; j < value.length; j++) {
        if (value[j] === "(") depth++;
        else if (value[j] === ")") { depth--; if (depth === 0) break; }
      }
      i = j + 1;
      out += " ";
    } else out += value[i++];
  }
  return out;
}

/** Розбити список селекторів за комами верхнього рівня (кома всередині `:is(...)` — не роздільник). */
export function splitSelectors(selector) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of selector) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Числові літерали значення поза `var()` (без чисел у назвах на кшталт `translateY`). */
export function literals(value) {
  return [...dropVars(value).matchAll(/(?<![\w#-])-?(?:\d+\.?\d*|\.\d+)(?:[a-z%]+)?/gi)].map((m) => m[0]);
}

export function cssViolations(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue;
    for (const part of splitSelectors(selector)) {
      if (!/\.ds-[a-z]/.test(part)) out.push(`scope: ${part}`);
      for (const [pseudo, force] of Object.entries(FORCE)) {
        const re = new RegExp(`:${pseudo}(?![\\w-])`);
        if (re.test(part) && !new RegExp(`:is\\(:${pseudo},\\s*\\[data-ds-force~="${force}"\\]\\)`).test(part)) {
          out.push(`force: ${part} (:${pseudo} без [data-ds-force~="${force}"])`);
        }
      }
    }
    for (const d of m[2].split(";").map((s) => s.trim()).filter(Boolean)) {
      const k = d.indexOf(":");
      const prop = d.slice(0, k).trim();
      const value = d.slice(k + 1).trim();
      const at = `${selector} { ${prop} }`;
      if (prop.startsWith("--ds-")) { out.push(`token-def: ${at}`); continue; }
      if (prop.startsWith("--_")) {
        if (COLOR.test(value) || TIME.test(value) || EASE_WORD.test(value) || value.includes("cubic-bezier(")) out.push(`private-type: ${at}`);
        continue;
      }
      if (COLOR.test(dropVars(value))) out.push(`color: ${at}`);
      if (EASE_WORD.test(dropVars(value)) || dropVars(value).includes("cubic-bezier(")) out.push(`easing: ${at}`);
      for (const lit of literals(value)) if (!ALLOWED_LITERALS.includes(lit)) out.push(`literal ${lit}: ${at}`);
      if (/\b(?:translate[XYZ3d]*|scale[XYZ3d]*)\(/.test(value) && !value.includes("var(--ds-move)")) out.push(`move: ${at}`);
    }
  }
  return out;
}
```

- [ ] **Крок 4: червоний.** `node --test tests/ds-css.test.mjs` → FAIL: `ENOENT … app/ds.css` (тест читає файл під час завантаження).

- [ ] **Крок 5: каркас.** Створіть `app/ds.css` — шапка з правилами файла й спільний розділ (решта розділів допишеться в завданнях 2–5):

<!-- file: app/ds.css -->
```css
/* Deai — компоненти дизайн-системи Visual v2 (спека docs/superpowers/specs/2026-11-30-visual-v2-components-design.md).
   Правила файла (охоронець tests/ds-css.test.mjs):
   - кожен селектор — у просторі `.ds-*`; глобальних правил тут немає;
   - значення — лише `var(--ds-*)`, `var(--_*)`, `calc()` / `color-mix()` з них, ключові слова і `0`, `1`, `1px`, `2px`,
     `-1px`, `50%`, `100%`; інші числа — тільки у визначеннях приватних змінних `--_*` (геометрія компонента в одному
     місці), і навіть там — без кольорів, тривалостей і кривих;
   - `:hover`, `:focus-visible`, `:focus-within`, `:active` записано парою з примусом вітрини
     `[data-ds-force~="hover|focus|active"]`;
   - переміщення (`translate*`, `scale*`) множаться на `var(--ds-move)`. */

/* ───── Спільне ───── */
.ds-btn,.ds-field,.ds-seg,.ds-seg__item,.ds-badge,.ds-kbd,.ds-chip{box-sizing:border-box}
.ds-btn,.ds-field,.ds-seg,.ds-chip{font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
```

- [ ] **Крок 6: зелений.** `node --test tests/ds-css.test.mjs` → `# pass 3`, `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-css.test.mjs tests/_ds-css.mjs app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): охоронець ds.css — лише токени, простір .ds-*, стани парою з примусом вітрини, рух через --ds-move; каркас файла" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-css.test.mjs tests/_ds-css.mjs app/ds.css
  ```

- [ ] **Крок 8: свідок.**
  ```bash
  printf '.x{color:#f00}\n' >> app/ds.css && node --test tests/ds-css.test.mjs; git checkout -- app/ds.css && node --test tests/ds-css.test.mjs
  ```
  Перший прогін → FAIL у «app/ds.css дотримується правил» з порушеннями `scope: .x` і `color: .x { color }`; другий → `# fail 0`.

---

## Завдання 2: бейдж, клавіша, чип

**Файли:**
- Створити: `tests/_ds-html.mjs`, `tests/ds-tag.test.mjs`, `app/ds-tag.js`
- Дописати: `app/ds.css` (розділ «Бейдж, клавіша, чип»)

- [ ] **Крок 1: помічники тестів.** Створіть `tests/_ds-html.mjs`:

<!-- file: tests/_ds-html.mjs -->
```js
/* Спільні помічники тестів будівників дизайн-системи (спека компонентів, 7). */

/** Видимий текст фрагмента: без тегів і без вмісту `<svg>` (іконки тексту не мають). */
export const textOf = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, "");

/** Атрибут `class` першого елемента фрагмента. */
export const classOf = (html) => (html.match(/class="([^"]*)"/) || [])[1];
```

- [ ] **Крок 2: тест.** Створіть `tests/ds-tag.test.mjs`:

<!-- file: tests/ds-tag.test.mjs -->
```js
/* Бейдж, клавіша, чип (спека компонентів, 3.1): тон і розмір — модифікатори, текст екранується, `attrs` — на корінь. */
import assert from "node:assert/strict";
import test from "node:test";
import { badgeHTML, kbdHTML, chipHTML, TONES } from "../app/ds-tag.js";
import { textOf } from "./_ds-html.mjs";

test("бейдж, клавіша, чип", () => {
  for (const tone of TONES) assert.match(badgeHTML({ text: "x", tone }), tone === "neutral" ? /class="ds-badge"/ : new RegExp(`ds-badge--${tone}`));
  assert.match(badgeHTML({ text: "3", size: "sm" }), /ds-badge--sm/);
  assert.throws(() => badgeHTML({ text: "x", tone: "pink" }), RangeError);
  assert.equal(textOf(badgeHTML({ text: "<i>" })), "&lt;i&gt;");
  assert.equal(kbdHTML("<⌘>"), '<kbd class="ds-kbd">&lt;⌘&gt;</kbd>');
  const chip = chipHTML({ label: "Budgets", icon: "page", attrs: 'data-page="b"' });
  assert.match(chip, /^<button type="button" class="ds-chip" data-page="b">/);
  assert.equal(textOf(chip), "Budgets");
});
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-tag.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-tag.js`.

- [ ] **Крок 4: будівники.** Створіть `app/ds-tag.js`:

<!-- file: app/ds-tag.js -->
```js
/**
 * Бейдж, клавіша, чип — дрібні частини дизайн-системи Visual v2 (спека компонентів, 3.1). Чисті будівники HTML:
 * жодного власного тексту (усе передає викликач через `t()`), текст екранується, `attrs` доходить до кореня.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";

export const TONES = Object.freeze(["neutral", "accent", "ok", "warn", "danger"]);

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** Бейдж: 20 px (18 — `size: "sm"`, вкладений у рядок). Тон — лише з `TONES`. */
export function badgeHTML({ text = "", tone = "neutral", size = "ctl", attrs = "" } = {}) {
  if (!TONES.includes(tone)) throw new RangeError(`badge tone: ${tone}`);
  if (size !== "ctl" && size !== "sm") throw new RangeError(`badge size: ${size}`);
  const cls = `ds-badge${tone === "neutral" ? "" : ` ds-badge--${tone}`}${size === "sm" ? " ds-badge--sm" : ""}`;
  return `<span class="${cls}"${extra(attrs)}>${esc(text)}</span>`;
}

/** Клавіша або сполучення одним рядком: `kbdHTML("⌘K")`. */
export function kbdHTML(keys) {
  return `<kbd class="ds-kbd">${esc(keys)}</kbd>`;
}

/** Чип — пігулка-кнопка 28 px (сторінки в острівці, фільтри). */
export function chipHTML({ label = "", icon = null, attrs = "" } = {}) {
  return `<button type="button" class="ds-chip"${extra(attrs)}>${icon ? ico(icon, 14) : ""}`
    + `<span class="ds-chip__label">${esc(label)}</span></button>`;
}
```

- [ ] **Крок 5: зелений.** `node --test tests/ds-tag.test.mjs` → `# pass 1`.

- [ ] **Крок 6: стилі.** Допишіть у кінець `app/ds.css` (через порожній рядок):

<!-- append: app/ds.css -->
```css
/* ───── Бейдж, клавіша, чип ───── */
.ds-badge{--_h:20px;--_mix:40%;display:inline-flex;align-items:center;height:var(--_h);padding:0 var(--ds-g-3);
  border-radius:var(--ds-r-full);box-shadow:inset 0 0 0 1px var(--ds-line-2);color:var(--ds-fg-2);
  font-family:var(--ds-font);font-size:var(--ds-fs-1);line-height:var(--ds-lh-1);font-weight:var(--ds-fw-2);white-space:nowrap}
.ds-badge--sm{--_h:18px}
.ds-badge--accent{box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-accent) var(--_mix),transparent);color:var(--ds-accent-text)}
.ds-badge--ok{box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-ok) var(--_mix),transparent);color:var(--ds-ok)}
.ds-badge--warn{box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-warn) var(--_mix),transparent);color:var(--ds-warn)}
.ds-badge--danger{box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-danger) var(--_mix),transparent);color:var(--ds-danger)}
.ds-kbd{--_h:20px;display:inline-grid;place-items:center;min-width:var(--_h);height:var(--_h);padding:0 var(--ds-g-2);
  border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);box-shadow:inset 0 -1px 0 var(--ds-line-2);color:var(--ds-fg-3);
  font-family:var(--ds-font);font-size:var(--ds-fs-1);line-height:var(--ds-lh-1)}
.ds-chip{--_h:var(--ds-h-2);display:inline-flex;align-items:center;gap:var(--ds-g-3);max-width:100%;height:var(--_h);padding:0 var(--ds-g-5);
  border:0;border-radius:var(--ds-r-full);background-color:transparent;box-shadow:inset 0 0 0 1px var(--ds-line-2);
  color:var(--ds-fg-1);font-weight:var(--ds-fw-2);cursor:pointer;transition:background-color var(--ds-d-1) var(--ds-ease-out)}
.ds-chip>.ico{flex:none}
.ds-chip__label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-chip:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-hover)}
.ds-chip:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:1px}
```

`20px` / `18px` і `40%` — у визначеннях приватних `--_h` / `--_mix`: так охоронець дозволяє геометрію компонента, зібрану в одному місці. Тони — `color-mix` від сталих токенів, без власних кольорів.

- [ ] **Крок 7: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-tag.test.mjs` → `# fail 0`.

- [ ] **Крок 8: коміт.**
  ```bash
  git add tests/_ds-html.mjs tests/ds-tag.test.mjs app/ds-tag.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): бейдж, клавіша, чип — будівники й стилі на токенах" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-html.mjs tests/ds-tag.test.mjs app/ds-tag.js app/ds.css
  ```

- [ ] **Крок 9: свідок** (клавіша без екранування):
  ```bash
  perl -pi -e 's/\$\{esc\(keys\)\}/\${keys}/' app/ds-tag.js && node --test tests/ds-tag.test.mjs; git checkout -- app/ds-tag.js && node --test tests/ds-tag.test.mjs
  ```
  Перший прогін → FAIL «бейдж, клавіша, чип» (очікувано `&lt;⌘&gt;`); другий → `# fail 0`.

---

## Завдання 3: кнопка і кнопка з меню

**Файли:**
- Створити: `tests/ds-button.test.mjs`, `app/ds-button.js`
- Дописати: `app/ds.css` (розділ «Кнопка»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-button.test.mjs`:

<!-- file: tests/ds-button.test.mjs -->
```js
/* Кнопка і кнопка з меню (спека компонентів, 3.1): вид і розмір — модифікатори, стан — ARIA, жодного власного тексту. */
import assert from "node:assert/strict";
import test from "node:test";
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "../app/ds-button.js";
import { textOf, classOf } from "./_ds-html.mjs";

test("кнопка: вид і розмір — модифікатори; типова — без модифікатора; невідоме — помилка", () => {
  assert.equal(classOf(buttonHTML({ label: "A" })), "ds-btn");
  for (const kind of BUTTON_KINDS.filter((k) => k !== "default")) assert.equal(classOf(buttonHTML({ label: "A", kind })), `ds-btn ds-btn--${kind}`);
  assert.equal(classOf(buttonHTML({ label: "A", size: "xs" })), "ds-btn ds-btn--xs");
  assert.throws(() => buttonHTML({ label: "A", kind: "huge" }), RangeError);
  assert.throws(() => buttonHTML({ label: "A", size: "lg" }), RangeError);
  assert.match(buttonHTML({ label: "A" }), /^<button type="button" /);
});
test("кнопка: текст лише від викликача і екранований", () => {
  const html = buttonHTML({ label: "<b>Publish</b>", kbd: "⌘P" });
  assert.equal(textOf(html), "&lt;b&gt;Publish&lt;/b&gt;⌘P");
  assert.equal(textOf(buttonHTML({})), "");
});
test("кнопка лише з іконкою: потрібні іконка і label; label стає aria-label і тултіпом", () => {
  assert.throws(() => buttonHTML({ label: "Search", iconOnly: true }));
  assert.throws(() => buttonHTML({ icon: "search", iconOnly: true }));
  const html = buttonHTML({ label: "Search", icon: "search", iconOnly: true, kbd: "⌘K" });
  assert.match(html, /aria-label="Search" data-tip="Search" data-tip-kbd="⌘K"/);
  assert.equal(textOf(html), "");
  assert.match(classOf(html), /ds-btn--icon/);
});
test("кнопка: pressed / expanded — ARIA, disabled — атрибут, attrs — на кнопку", () => {
  assert.match(buttonHTML({ label: "A", pressed: true }), /aria-pressed="true"/);
  assert.match(buttonHTML({ label: "A", pressed: false }), /aria-pressed="false"/);
  assert.doesNotMatch(buttonHTML({ label: "A" }), /aria-pressed|aria-expanded/);
  assert.match(buttonHTML({ label: "A", expanded: true }), /aria-expanded="true"/);
  assert.match(buttonHTML({ label: "A", disabled: true }), / disabled>/);
  assert.match(buttonHTML({ label: "A", attrs: 'id="pub" data-act="publish"' }), /^<button [^>]*id="pub" data-act="publish">/);
});
test("кнопка з меню: обгортка, кнопка меню з aria-haspopup / aria-expanded і підписом", () => {
  const html = splitButtonHTML({ main: { label: "Publish", kind: "primary", attrs: 'id="pub"' }, menuLabel: "Publish options", attrs: 'data-x="1"' });
  assert.match(html, /^<span class="ds-split" data-x="1">/);
  assert.match(html, /id="pub"/);
  assert.match(html, /aria-label="Publish options"[^>]*aria-expanded="false"[^>]*aria-haspopup="menu"/);
  assert.equal((html.match(/ds-btn--primary/g) || []).length, 2);
  assert.throws(() => splitButtonHTML({ main: { label: "A" } }));
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-button.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-button.js`.

- [ ] **Крок 3: будівники.** Створіть `app/ds-button.js`:

<!-- file: app/ds-button.js -->
```js
/**
 * Кнопка дизайн-системи Visual v2 (спека компонентів, 3.1). Висота — `--ds-ctl` (32); `size: "sm"` (28) і `"xs"` (24) —
 * лише для кнопки, вкладеної в інший контрол. Кнопка лише з іконкою мусить мати `label`: він стає `aria-label` і
 * `data-tip` (тултіп). Стан — атрибутами ARIA (`aria-pressed`, `aria-expanded`), не класами.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";

export const BUTTON_KINDS = Object.freeze(["default", "primary", "ghost", "line", "danger"]);
export const BUTTON_SIZES = Object.freeze(["ctl", "sm", "xs"]);

const bool = (name, v) => (v == null ? "" : ` ${name}="${v ? "true" : "false"}"`);

export function buttonHTML({
  label = "", icon = null, kind = "default", size = "ctl", iconOnly = false, kbd = null,
  pressed = null, expanded = null, disabled = false, attrs = "",
} = {}) {
  if (!BUTTON_KINDS.includes(kind)) throw new RangeError(`button kind: ${kind}`);
  if (!BUTTON_SIZES.includes(size)) throw new RangeError(`button size: ${size}`);
  if (iconOnly && !icon) throw new Error("icon-only button needs an icon");
  if (iconOnly && !label) throw new Error("icon-only button needs a label (aria-label and tooltip)");
  const cls = "ds-btn"
    + (kind === "default" ? "" : ` ds-btn--${kind}`)
    + (size === "ctl" ? "" : ` ds-btn--${size}`)
    + (iconOnly ? " ds-btn--icon" : "");
  const a11y = (iconOnly ? ` aria-label="${esc(label)}" data-tip="${esc(label)}"` : "")
    + (iconOnly && kbd ? ` data-tip-kbd="${esc(kbd)}"` : "")
    + bool("aria-pressed", pressed) + bool("aria-expanded", expanded);
  const body = (icon ? ico(icon, size === "xs" ? 14 : 16) : "")
    + (iconOnly ? "" : `<span class="ds-btn__label">${esc(label)}</span>`)
    + (kbd && !iconOnly ? kbdHTML(kbd) : "");
  return `<button type="button" class="${cls}"${a11y}${disabled ? " disabled" : ""}${attrs ? ` ${attrs}` : ""}>${body}</button>`;
}

/** Основна дія + кнопка меню поруч («Опублікувати ▾»). `attrs` — на обгортку; `main.attrs` — на основну кнопку. */
export function splitButtonHTML({ main, menuLabel, expanded = false, attrs = "" } = {}) {
  if (!main || !menuLabel) throw new Error("split button needs main and menuLabel");
  const kind = main.kind ?? "default";
  return `<span class="ds-split"${attrs ? ` ${attrs}` : ""}>${buttonHTML({ ...main, kind })}`
    + buttonHTML({ label: menuLabel, icon: "chevdown", iconOnly: true, kind, expanded, attrs: 'aria-haspopup="menu"' })
    + "</span>";
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-button.test.mjs` → `# pass 5`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Кнопка ───── */
.ds-btn{--_h:var(--ds-ctl);--_press:.02;display:inline-flex;align-items:center;justify-content:center;gap:var(--ds-g-3);
  height:var(--_h);padding:0 var(--ds-g-4);border:0;border-radius:var(--ds-r-2);
  background-color:var(--ds-bg-raised);background-image:none;box-shadow:var(--ds-e-1),inset 0 0 0 1px var(--ds-line-1);
  color:var(--ds-fg-1);font-weight:var(--ds-fw-2);white-space:nowrap;cursor:pointer;
  transition:background-color var(--ds-d-1) var(--ds-ease-out),color var(--ds-d-1) var(--ds-ease-out),transform var(--ds-d-1) var(--ds-ease-out)}
.ds-btn>.ico{flex:none}
.ds-btn__label{overflow:hidden;text-overflow:ellipsis}
.ds-btn>.ds-kbd{margin-left:var(--ds-g-2)}
.ds-btn:is(:hover,[data-ds-force~="hover"]){background-image:linear-gradient(var(--ds-hover),var(--ds-hover));color:var(--ds-fg-1)}
.ds-btn:is(:active,[data-ds-force~="active"]){background-image:linear-gradient(var(--ds-press),var(--ds-press));transform:scale(calc(1 - var(--_press)*var(--ds-move)))}
.ds-btn:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:1px}
.ds-btn[aria-pressed="true"],.ds-btn[aria-expanded="true"]{background-image:linear-gradient(var(--ds-press),var(--ds-press))}
.ds-btn--primary{background-color:var(--ds-accent);box-shadow:var(--ds-e-1);color:var(--ds-on-accent)}
.ds-btn--primary:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-accent-hover);background-image:none;color:var(--ds-on-accent)}
.ds-btn--ghost{background-color:transparent;box-shadow:none;color:var(--ds-fg-2)}
.ds-btn--line{background-color:transparent;box-shadow:inset 0 0 0 1px var(--ds-line-2)}
.ds-btn--danger{--_mix:14%;background-color:color-mix(in oklch,var(--ds-danger) var(--_mix),transparent);box-shadow:none;color:var(--ds-danger)}
.ds-btn--danger:is(:hover,[data-ds-force~="hover"]){color:var(--ds-danger)}
.ds-btn--sm{--_h:var(--ds-h-2)}
.ds-btn--xs{--_h:var(--ds-h-1);padding:0 var(--ds-g-3);font-size:var(--ds-fs-2)}
.ds-btn--icon{width:var(--_h);padding:0}
.ds-btn:disabled{background-image:none;color:var(--ds-fg-4);cursor:default;transform:none}
.ds-btn--primary:disabled{background-color:var(--ds-bg-raised);box-shadow:var(--ds-e-1),inset 0 0 0 1px var(--ds-line-1)}
.ds-split{display:inline-flex;gap:1px}
.ds-split>.ds-btn:first-child{border-radius:var(--ds-r-2) 0 0 var(--ds-r-2)}
.ds-split>.ds-btn:last-child{border-radius:0 var(--ds-r-2) var(--ds-r-2) 0}
```

Нотатки до розділу: стиск при натисканні — `scale(1 - .02 × --ds-move)`, тож за «менше руху» кнопка не стискається; hover і натиск — накладки `--ds-hover` / `--ds-press` через `background-image`, щоб не губити власний фон виду; вимкнена основна кнопка втрачає акцент (нейтральна поверхня), інакше блідий акцент із сірим текстом читається як поломка.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-button.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-button.test.mjs app/ds-button.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): кнопка (5 видів, 3 розміри, лише іконка, клавіша, pressed / expanded) і кнопка з меню" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-button.test.mjs app/ds-button.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (кнопка без `type="button"` відправила б форму, в якій стоїть):
  ```bash
  perl -pi -e 's/<button type="button" class=/<button class=/' app/ds-button.js && node --test tests/ds-button.test.mjs; git checkout -- app/ds-button.js && node --test tests/ds-button.test.mjs
  ```
  Перший прогін → FAIL «кнопка: вид і розмір…»; другий → `# fail 0`.

---

## Завдання 4: поле вводу

**Файли:**
- Створити: `tests/ds-field.test.mjs`, `app/ds-field.js`
- Дописати: `app/ds.css` (розділ «Поле»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-field.test.mjs`:

<!-- file: tests/ds-field.test.mjs -->
```js
/* Поле вводу (спека компонентів, 3.1): `aria-label` обовʼязковий, стани invalid / disabled, `attrs` — на `<input>`. */
import assert from "node:assert/strict";
import test from "node:test";
import { fieldHTML } from "../app/ds-field.js";

test("поле: aria-label обовʼязковий; invalid / disabled; attrs — на input; тип — з переліку", () => {
  assert.throws(() => fieldHTML({ placeholder: "Filter" }));
  assert.throws(() => fieldHTML({ label: "A", type: "date" }), RangeError);
  const html = fieldHTML({ label: "Filter pages", value: '"x"', placeholder: "<p>", attrs: 'id="flt"' });
  assert.match(html, /<input class="ds-field__input" type="text" value="&quot;x&quot;" placeholder="&lt;p&gt;" aria-label="Filter pages" id="flt">/);
  const bad = fieldHTML({ label: "Name", invalid: true });
  assert.match(bad, /class="ds-field ds-field--invalid"/);
  assert.match(bad, /aria-invalid="true"/);
  const off = fieldHTML({ label: "Name", disabled: true });
  assert.match(off, /^<label class="ds-field" aria-disabled="true">/);
  assert.match(off, / disabled>/);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-field.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-field.js`.

- [ ] **Крок 3: будівник.** Створіть `app/ds-field.js`:

<!-- file: app/ds-field.js -->
```js
/**
 * Поле вводу дизайн-системи Visual v2 (спека компонентів, 3.1): 32 px, поверхня `sunken`, кільце фокуса — `--ds-focus`.
 * `label` обовʼязковий (стає `aria-label`): видимого підпису поле не малює. `attrs` — на сам `<input>` (id, data-*).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";

export const FIELD_TYPES = Object.freeze(["text", "search", "number"]);

export function fieldHTML({
  value = "", placeholder = "", icon = null, kbd = null, type = "text", label = "",
  invalid = false, disabled = false, attrs = "",
} = {}) {
  if (!label) throw new Error("field needs a label (aria-label)");
  if (!FIELD_TYPES.includes(type)) throw new RangeError(`field type: ${type}`);
  return `<label class="ds-field${invalid ? " ds-field--invalid" : ""}"${disabled ? ' aria-disabled="true"' : ""}>`
    + (icon ? ico(icon, 16) : "")
    + `<input class="ds-field__input" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}"`
    + ` aria-label="${esc(label)}"${invalid ? ' aria-invalid="true"' : ""}${disabled ? " disabled" : ""}${attrs ? ` ${attrs}` : ""}>`
    + (kbd ? kbdHTML(kbd) : "")
    + "</label>";
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-field.test.mjs` → `# pass 1`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Поле ───── */
.ds-field{--_h:var(--ds-ctl);--_ring:30%;display:flex;align-items:center;gap:var(--ds-g-3);height:var(--_h);padding:0 var(--ds-g-4);
  border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);box-shadow:inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-3);
  cursor:text;transition:box-shadow var(--ds-d-1) var(--ds-ease-out)}
.ds-field>.ico{flex:none}
.ds-field:is(:hover,[data-ds-force~="hover"]){box-shadow:inset 0 0 0 1px var(--ds-line-2)}
.ds-field:is(:focus-within,[data-ds-force~="focus"]){box-shadow:inset 0 0 0 1px var(--ds-focus),0 0 0 2px color-mix(in oklch,var(--ds-focus) var(--_ring),transparent)}
.ds-field--invalid{box-shadow:inset 0 0 0 1px var(--ds-danger)}
.ds-field[aria-disabled="true"]{color:var(--ds-fg-4);cursor:default}
.ds-field__input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:none;color:var(--ds-fg-1);font:inherit}
.ds-field__input::placeholder{color:var(--ds-fg-3)}
.ds-field__input:disabled{color:var(--ds-fg-4)}
```

Кільце фокуса — на обгортці `.ds-field` через `:focus-within` (сам `<input>` без обводки), тож кліком по іконці теж потрапляєш у поле: обгортка — `<label>`.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-field.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-field.test.mjs app/ds-field.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): поле вводу — aria-label обовʼязковий, invalid / disabled, кільце фокуса на обгортці" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-field.test.mjs app/ds-field.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (невалідне поле без `aria-invalid` — екранний читач не дізнається про помилку):
  ```bash
  perl -pi -e 's/ aria-invalid="true"//' app/ds-field.js && node --test tests/ds-field.test.mjs; git checkout -- app/ds-field.js && node --test tests/ds-field.test.mjs
  ```
  Перший прогін → FAIL «поле: …»; другий → `# fail 0`.

---

## Завдання 5: сегмент

**Файли:**
- Створити: `tests/ds-segment.test.mjs`, `app/ds-segment.js`
- Дописати: `app/ds.css` (розділ «Сегмент»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-segment.test.mjs`:

<!-- file: tests/ds-segment.test.mjs -->
```js
/* Сегмент (спека компонентів, 3.1 і 4): radiogroup, один обраний, видима причина вимкненого; клавіші APG — `segKey`. */
import assert from "node:assert/strict";
import test from "node:test";
import { segmentHTML, segKey } from "../app/ds-segment.js";
import { textOf } from "./_ds-html.mjs";

test("сегмент: radiogroup з підписом, рівно один обраний із tabindex 0, причина вимкненого видима", () => {
  const html = segmentHTML({ label: "Mode", items: [{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C", disabled: true, why: "one page" }], value: "b", attrs: 'id="mode"' });
  assert.match(html, /^<div class="ds-seg" role="radiogroup" aria-label="Mode" id="mode">/);
  assert.equal((html.match(/aria-checked="true"/g) || []).length, 1);
  assert.match(html, /aria-checked="true" tabindex="0" data-value="b"/);
  assert.equal((html.match(/tabindex="-1"/g) || []).length, 2);
  assert.match(html, /data-value="c" disabled>/);
  assert.equal(textOf(html), "ABCone page");
  assert.throws(() => segmentHTML({ items: [] }));
  assert.throws(() => segmentHTML({ label: "D", items: [{ value: "x", icon: "desktop" }] }));
  assert.match(segmentHTML({ label: "D", items: [{ value: "x", icon: "desktop", tip: "Desktop" }] }), /ds-seg__item--icon"[^>]*aria-label="Desktop" data-tip="Desktop"/);
});
test("segKey: стрілки по колу, повз вимкнені, Home / End, інші клавіші — null", () => {
  const items = [{ value: "a" }, { value: "b", disabled: true }, { value: "c" }];
  assert.equal(segKey(items, "a", "ArrowRight"), "c");
  assert.equal(segKey(items, "c", "ArrowRight"), "a");
  assert.equal(segKey(items, "a", "ArrowLeft"), "c");
  assert.equal(segKey(items, "c", "ArrowUp"), "a");
  assert.equal(segKey(items, "c", "Home"), "a");
  assert.equal(segKey(items, "a", "End"), "c");
  assert.equal(segKey(items, null, "ArrowRight"), "a");
  assert.equal(segKey(items, null, "ArrowLeft"), "c");
  assert.equal(segKey(items, "a", "Enter"), null);
  assert.equal(segKey([{ value: "a", disabled: true }], "a", "ArrowRight"), null);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-segment.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-segment.js`.

- [ ] **Крок 3: будівник, клавіші, контролер.** Створіть `app/ds-segment.js`:

<!-- file: app/ds-segment.js -->
```js
/**
 * Сегмент дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `role="radiogroup"`, пункти 28 у рамці 32, бігунок
 * переїжджає (`flip` з `motion.js`). Вимкнений пункт показує видиму причину (`why`). Пункт без тексту мусить мати `tip`:
 * він стає `aria-label` і тултіпом. Клавіші — чиста функція `segKey` (APG radiogroup).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { flip } from "./motion.js";

export function segmentHTML({ label = "", items = [], value = null, size = "ctl", attrs = "" } = {}) {
  if (!label) throw new Error("segment needs a label (aria-label)");
  if (size !== "ctl" && size !== "sm") throw new RangeError(`segment size: ${size}`);
  const opts = items.map((it) => {
    if (!it.label && !it.tip) throw new Error(`segment item ${it.value} needs a label or a tip`);
    const on = it.value === value;
    return `<button type="button" role="radio" class="ds-seg__item${it.label ? "" : " ds-seg__item--icon"}"`
      + ` aria-checked="${on}" tabindex="${on ? 0 : -1}" data-value="${esc(it.value)}"${it.disabled ? " disabled" : ""}`
      + (it.label ? "" : ` aria-label="${esc(it.tip)}" data-tip="${esc(it.tip)}"`) + ">"
      + (it.icon ? ico(it.icon, 16) : "")
      + (it.label ? `<span>${esc(it.label)}</span>` : "")
      + (it.why ? `<span class="ds-seg__why">${esc(it.why)}</span>` : "")
      + "</button>";
  }).join("");
  return `<div class="ds-seg${size === "sm" ? " ds-seg--sm" : ""}" role="radiogroup" aria-label="${esc(label)}"`
    + `${attrs ? ` ${attrs}` : ""}><span class="ds-seg__thumb" aria-hidden="true"></span>${opts}</div>`;
}

/** Наступне значення за клавішею (APG radiogroup): → ↓ — наступне, ← ↑ — попереднє, по колу, повз вимкнені; Home / End.
 *  Інша клавіша — `null`. `items` — `[{ value, disabled }]`. */
export function segKey(items, value, key) {
  const live = items.filter((x) => !x.disabled);
  const n = live.length;
  if (!n) return null;
  const i = live.findIndex((x) => x.value === value);
  switch (key) {
    case "ArrowRight": case "ArrowDown": return live[(i + 1) % n].value;
    case "ArrowLeft": case "ArrowUp": return live[i < 0 ? n - 1 : (i - 1 + n) % n].value;
    case "Home": return live[0].value;
    case "End": return live[n - 1].value;
    default: return null;
  }
}

/** Оживити сегмент: клік і клавіші міняють вибір, бігунок переїжджає. `onChange(value)` — лише коли вибір змінився.
 *  Бігунок також іде за розміром пунктів (пізній шрифт, інша мова підписів) — через `ResizeObserver`, де він є. */
export function attachSegment(root, { onChange = () => {} } = {}, env = {}) {
  const thumb = root.querySelector(".ds-seg__thumb");
  const items = () => [...root.querySelectorAll(".ds-seg__item")];
  const current = () => items().find((b) => b.getAttribute("aria-checked") === "true") ?? null;
  const place = () => {
    const b = current();
    thumb.style.left = b ? `${b.offsetLeft}px` : "0px";
    thumb.style.width = b ? `${b.offsetWidth}px` : "0px";
  };
  const select = (value, focus) => {
    const b = items().find((x) => x.dataset.value === value);
    if (!b || b.disabled || b === current()) return;
    flip(thumb, () => {
      for (const x of items()) {
        const on = x === b;
        x.setAttribute("aria-checked", String(on));
        x.tabIndex = on ? 0 : -1;
      }
      place();
    }, env);
    if (focus) b.focus();
    onChange(value);
  };
  const onClick = (e) => {
    const b = e.target.closest?.(".ds-seg__item");
    if (b && root.contains(b)) select(b.dataset.value, false);
  };
  const onKey = (e) => {
    const model = items().map((b) => ({ value: b.dataset.value, disabled: b.disabled }));
    const next = segKey(model, current()?.dataset.value, e.key);
    if (next == null) return;
    e.preventDefault();
    select(next, true);
  };
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  const RO = root.ownerDocument?.defaultView?.ResizeObserver;
  const ro = RO ? new RO(() => place()) : null;
  if (ro) for (const el of [root, ...items()]) ro.observe(el);
  place();
  return {
    select: (value) => select(value, false),
    destroy() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
      ro?.disconnect();
    },
  };
}
```

Чому так: клавіші — чиста `segKey` (APG radiogroup: стрілки по колу повз вимкнені, Home / End, фокус іде за вибором — «roving tabindex»); бігунок переїжджає через `flip` з `motion.js` (поважає «менше руху» й шкалу часу); `ResizeObserver` тримає бігунок під обраним пунктом, коли пункти міняють розмір після підключення — пізній шрифт, підписи іншою мовою. Без нього бігунок лишається під старою шириною (знайдено живим тестом, завдання 7).

- [ ] **Крок 4: зелений.** `node --test tests/ds-segment.test.mjs` → `# pass 2`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Сегмент ───── */
.ds-seg{--_h:var(--ds-ctl);--_pad:2px;--_in:calc(var(--_h) - var(--_pad) - var(--_pad));position:relative;display:inline-flex;align-items:center;
  height:var(--_h);padding:var(--_pad);border-radius:calc(var(--ds-r-2) + var(--_pad));background:var(--ds-bg-sunken);
  box-shadow:inset 0 0 0 1px var(--ds-line-1)}
.ds-seg--sm{--_h:var(--ds-h-2)}
.ds-seg__thumb{position:absolute;z-index:0;top:var(--_pad);left:0;width:0;height:var(--_in);border-radius:var(--ds-r-2);
  background:var(--ds-bg-raised);box-shadow:var(--ds-e-1),inset 0 0 0 1px var(--ds-line-1);
  transition:width var(--ds-d-2) var(--ds-ease-in-out)}
.ds-seg__item{position:relative;z-index:1;display:inline-flex;align-items:center;gap:var(--ds-g-3);height:var(--_in);padding:0 var(--ds-g-5);
  border:0;border-radius:var(--ds-r-2);background:transparent;color:var(--ds-fg-3);font:inherit;font-weight:var(--ds-fw-2);
  white-space:nowrap;cursor:pointer;transition:color var(--ds-d-1) var(--ds-ease-out)}
.ds-seg__item>.ico{flex:none}
.ds-seg__item--icon{width:var(--_in);padding:0;justify-content:center}
.ds-seg__item:is(:hover,[data-ds-force~="hover"]){color:var(--ds-fg-1)}
.ds-seg__item[aria-checked="true"]{color:var(--ds-fg-1)}
.ds-seg__item:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-seg__item:disabled{color:var(--ds-fg-4);cursor:default}
.ds-seg__why{margin-left:var(--ds-g-2);color:var(--ds-fg-3);font-weight:var(--ds-fw-1)}
```

Розміри: рамка `--ds-ctl` (32), пункти — `--_in` = 32 − 2 × 2 = 28 (спека, 3.1). `transition: width` бігунка — свідомо: він абсолютний і ізольований, лейаут не зачіпає; переїзд по горизонталі робить `flip`.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-segment.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-segment.test.mjs app/ds-segment.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): сегмент — radiogroup, клавіші APG (segKey), бігунок через flip і ResizeObserver, видима причина вимкненого" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-segment.test.mjs app/ds-segment.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (стрілки, що не обходять вимкнений пункт):
  ```bash
  perl -pi -e 's/items\.filter\(\(x\) => !x\.disabled\)/items/' app/ds-segment.js && node --test tests/ds-segment.test.mjs; git checkout -- app/ds-segment.js && node --test tests/ds-segment.test.mjs
  ```
  Перший прогін → FAIL «segKey: …»; другий → `# fail 0`.

---

## Завдання 6: вітрина `app/ds.html`

**Файли:**
- Створити: `tests/ds-gallery.test.mjs`, `tests/ds-vocab.test.mjs`, `app/ds-gallery.js`, `app/ds.html`

- [ ] **Крок 1: тест повноти.** Створіть `tests/ds-gallery.test.mjs`:

<!-- file: tests/ds-gallery.test.mjs -->
```js
/* Повнота вітрини: кожен будівник `*HTML` з `app/ds-*.js` і кожен варіант зі спеки (3.1) є серед `CASES`. Новий будівник
   без випадку у вітрині — червоний тест: компонент, якого не видно, ніхто не перевірить очима. */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { CASES } from "../app/ds-gallery.js";
import { BUTTON_KINDS } from "../app/ds-button.js";
import { TONES } from "../app/ds-tag.js";

const APP = new URL("../app/", import.meta.url);
/** Будівник → компонент у `CASES`. Новий будівник додається сюди разом зі своїми випадками. */
const BUILDER_OF = {
  buttonHTML: "button", splitButtonHTML: "split", badgeHTML: "badge", kbdHTML: "kbd", chipHTML: "chip",
  fieldHTML: "field", segmentHTML: "segment",
};
const has = (component, variant, state) => CASES.some((c) => c.component === component
  && (variant == null || c.variant === variant) && (state == null || c.state === state));

test("кожен будівник з app/ds-*.js має компонент у вітрині", async () => {
  const files = readdirSync(APP).filter((f) => /^ds-.+\.js$/.test(f) && f !== "ds-gallery.js");
  const builders = [];
  for (const f of files) builders.push(...Object.keys(await import(new URL(f, APP))).filter((k) => k.endsWith("HTML")));
  assert.deepEqual(builders.filter((b) => !BUILDER_OF[b]).sort(), [], "будівник без запису в BUILDER_OF");
  assert.deepEqual(builders.filter((b) => !has(BUILDER_OF[b])).sort(), [], "будівник без випадку у вітрині");
});

test("кнопка: кожен вид у кожному стані, розміри, лише іконка, клавіша, pressed, expanded", () => {
  for (const kind of BUTTON_KINDS) for (const state of ["rest", "hover", "active", "focus", "disabled"]) {
    assert.ok(has("button", kind, state), `button ${kind} ${state}`);
  }
  for (const v of ["sm", "xs", "icon", "kbd", "pressed", "expanded"]) assert.ok(has("button", v), `button ${v}`);
  assert.ok(has("split", "primary"));
});

test("бейдж — кожен тон у двох розмірах; клавіша; чип у станах", () => {
  for (const tone of TONES) { assert.ok(has("badge", tone, "rest")); assert.ok(has("badge", tone, "sm")); }
  assert.ok(has("kbd"));
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("chip", null, s), `chip ${s}`);
});

test("поле і сегмент — усі стани зі спеки", () => {
  for (const [v, s] of [["empty", "rest"], ["empty", "hover"], ["empty", "focus"], ["filled", "rest"], ["kbd", "rest"], ["invalid", "rest"], ["disabled", "rest"]]) {
    assert.ok(has("field", v, s), `field ${v} ${s}`);
  }
  for (const v of ["text", "why", "icons", "sm"]) assert.ok(has("segment", v), `segment ${v}`);
  assert.ok(has("segment", "text", "focus"));
});
```

- [ ] **Крок 2: тест словника.** Створіть `tests/ds-vocab.test.mjs`:

<!-- file: tests/ds-vocab.test.mjs -->
```js
/* Словник компонентів: кожен клас `ds-*` у `app/ds.css` малює хоч один будівник (за випадками вітрини), кожен клас,
   який малюють будівники, має правило; примус станів `data-ds-force` живе лише у вітрині. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { CASES } from "../app/ds-gallery.js";

const APP = new URL("../app/", import.meta.url);
const CSS = readFileSync(new URL("ds.css", APP), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const cssClasses = new Set([...CSS.matchAll(/\.(ds-[a-z0-9_-]+)/g)].map((m) => m[1]));
const htmlClasses = new Set(CASES.flatMap((c) => [...c.html.matchAll(/class="([^"]*)"/g)]
  .flatMap((m) => m[1].split(/\s+/)).filter((x) => x.startsWith("ds-"))));

test("словник не порожній (інакше рівність нижче нічого не каже)", () => {
  assert.ok(cssClasses.size > 20, `у ds.css лише ${cssClasses.size} класів`);
  assert.ok(htmlClasses.size > 20, `будівники малюють лише ${htmlClasses.size} класів`);
});

test("кожен клас ds.css хтось малює", () => {
  assert.deepEqual([...cssClasses].filter((c) => !htmlClasses.has(c)).sort(), []);
});

test("кожен клас, який малюють будівники, має правило в ds.css", () => {
  assert.deepEqual([...htmlClasses].filter((c) => !cssClasses.has(c)).sort(), []);
});

test("`data-ds-force` — лише у вітрині, не в будівниках і не в застосунку", () => {
  const files = readdirSync(APP).filter((f) => f.endsWith(".js") && f !== "ds-gallery.js");
  const bad = files.filter((f) => readFileSync(new URL(f, APP), "utf8").includes("data-ds-force"));
  assert.deepEqual(bad, []);
});
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-gallery.test.mjs tests/ds-vocab.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-gallery.js`.

- [ ] **Крок 4: вітрина.** Створіть `app/ds-gallery.js`:

<!-- file: app/ds-gallery.js -->
```js
/**
 * Вітрина дизайн-системи Visual v2 (спека компонентів, розділ 6): токени й кожен компонент у кожному стані, намальовані
 * справжніми будівниками. `CASES` — опис випадків без побічних ефектів (його читають охоронці в node); сторінку малює
 * `renderGallery(doc, env)`, яку викликає `app/ds.html`. Тексти — англійською: це інструмент розробки, не інтерфейс.
 * Стани показуються примусом `data-ds-force` — він дозволений лише тут (охоронець `tests/ds-vocab.test.mjs`).
 */
import { SPRITE } from "./icons.js";
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "./ds-button.js";
import { badgeHTML, kbdHTML, chipHTML, TONES } from "./ds-tag.js";
import { fieldHTML } from "./ds-field.js";
import { segmentHTML, attachSegment } from "./ds-segment.js";

/** Вставити примус стану в перший тег фрагмента. */
export const force = (html, state) => html.replace(/^<([a-z]+)/, `<$1 data-ds-force="${state}"`);

const STATES = ["rest", "hover", "active", "focus"];
const at = (html, state) => (state === "rest" ? html : force(html, state));

const MODES = [
  { value: "flow", label: "Flow", icon: "flow" },
  { value: "layout", label: "Layout", icon: "layout" },
  { value: "overview", label: "Overview", icon: "overview" },
];
const DEVICES = [
  { value: "desktop", icon: "desktop", tip: "Desktop" },
  { value: "tablet", icon: "tablet", tip: "Tablet" },
  { value: "mobile", icon: "mobile", tip: "Mobile" },
];

function buttonCases() {
  const out = [];
  for (const kind of BUTTON_KINDS) {
    const opts = { label: kind === "primary" ? "Publish" : "Button", icon: kind === "primary" ? "up" : null, kind };
    const html = buttonHTML(opts);
    for (const state of STATES) out.push({ component: "button", variant: kind, state, html: at(html, state) });
    out.push({ component: "button", variant: kind, state: "disabled", html: buttonHTML({ ...opts, disabled: true }) });
  }
  out.push({ component: "button", variant: "sm", state: "rest", html: buttonHTML({ label: "Small", size: "sm" }) });
  out.push({ component: "button", variant: "xs", state: "rest", html: buttonHTML({ label: "Tiny", size: "xs", kind: "ghost" }) });
  out.push({ component: "button", variant: "icon", state: "rest", html: buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost", kbd: "⌘K" }) });
  out.push({ component: "button", variant: "icon", state: "hover", html: force(buttonHTML({ label: "Search", icon: "search", iconOnly: true, kind: "ghost" }), "hover") });
  out.push({ component: "button", variant: "kbd", state: "rest", html: buttonHTML({ label: "Comment", icon: "comment", kbd: "C", kind: "ghost" }) });
  out.push({ component: "button", variant: "pressed", state: "rest", html: buttonHTML({ label: "Inspect", icon: "inspect", kind: "ghost", pressed: true }) });
  out.push({ component: "button", variant: "expanded", state: "rest", html: buttonHTML({ label: "More", icon: "dots", iconOnly: true, kind: "ghost", expanded: true }) });
  out.push({ component: "split", variant: "primary", state: "rest", html: splitButtonHTML({ main: { label: "Publish", icon: "up", kind: "primary" }, menuLabel: "Publish options" }) });
  out.push({ component: "split", variant: "default", state: "rest", html: splitButtonHTML({ main: { label: "Export" }, menuLabel: "Export options" }) });
  return out;
}

function tagCases() {
  const out = [];
  for (const tone of TONES) {
    out.push({ component: "badge", variant: tone, state: "rest", html: badgeHTML({ text: tone === "neutral" ? "Edited" : tone, tone }) });
    out.push({ component: "badge", variant: tone, state: "sm", html: badgeHTML({ text: "3", tone, size: "sm" }) });
  }
  out.push({ component: "kbd", variant: "single", state: "rest", html: kbdHTML("C") });
  out.push({ component: "kbd", variant: "combo", state: "rest", html: kbdHTML("⌘K") });
  const chip = chipHTML({ label: "Budgets", icon: "page" });
  for (const state of ["rest", "hover", "focus"]) out.push({ component: "chip", variant: "page", state, html: at(chip, state) });
  return out;
}

function fieldCases() {
  const base = { label: "Filter pages", placeholder: "Filter pages", icon: "search" };
  return [
    { component: "field", variant: "empty", state: "rest", html: fieldHTML(base) },
    { component: "field", variant: "empty", state: "hover", html: force(fieldHTML(base), "hover") },
    { component: "field", variant: "empty", state: "focus", html: force(fieldHTML(base), "focus") },
    { component: "field", variant: "filled", state: "rest", html: fieldHTML({ ...base, value: "Budgets" }) },
    { component: "field", variant: "kbd", state: "rest", html: fieldHTML({ ...base, kbd: "⌘F" }) },
    { component: "field", variant: "plain", state: "rest", html: fieldHTML({ label: "Width", value: "1280", type: "number" }) },
    { component: "field", variant: "invalid", state: "rest", html: fieldHTML({ label: "Name", value: "?", invalid: true }) },
    { component: "field", variant: "disabled", state: "rest", html: fieldHTML({ ...base, disabled: true }) },
  ];
}

function segmentCases() {
  return [
    { component: "segment", variant: "text", state: "rest", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }) },
    { component: "segment", variant: "text", state: "focus", html: segmentHTML({ label: "Mode", items: MODES, value: "layout" }).replace('aria-checked="true"', 'aria-checked="true" data-ds-force="focus"') },
    { component: "segment", variant: "why", state: "rest", html: segmentHTML({ label: "Mode", items: [MODES[0], MODES[1], { ...MODES[2], disabled: true, why: "one page" }], value: "layout" }) },
    { component: "segment", variant: "icons", state: "rest", html: segmentHTML({ label: "Device", items: DEVICES, value: "desktop" }) },
    { component: "segment", variant: "sm", state: "rest", html: segmentHTML({ label: "Panel", size: "sm", items: [{ value: "c", label: "Comments" }, { value: "i", label: "Inspect" }], value: "c" }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases()]);

/* ───── Токени ───── */
const COLORS = {
  Surfaces: ["bg-base", "bg-panel", "bg-raised", "bg-overlay", "bg-sunken"],
  Text: ["fg-1", "fg-2", "fg-3", "fg-4"],
  "Lines & states": ["line-1", "line-2", "hover", "press", "selected", "focus"],
  Accent: ["accent", "accent-hover", "on-accent", "accent-text", "marker"],
  Fixed: ["ok", "warn", "danger", "pin", "pick"],
  Stage: ["stage", "stage-dot", "stage-fg-1", "stage-fg-2", "stage-raised", "stage-line"],
};
const TEXT_ON_PANEL = ["fg-1", "fg-2", "fg-3", "fg-4", "accent-text"];

function tokensHTML() {
  const swatches = Object.entries(COLORS).map(([group, names]) => `<h3>${group}</h3><div class="g-swatches">${names.map((n) =>
    `<div class="g-sw"><span class="g-chip" style="background:var(--ds-${n})" data-token="${n}"></span><code>--ds-${n}</code>`
    + `${TEXT_ON_PANEL.includes(n) ? `<span class="g-ratio" data-ratio="${n}"></span>` : ""}</div>`).join("")}</div>`).join("");
  const type = [1, 2, 3, 4, 5].map((i) => `<p style="font-size:var(--ds-fs-${i});line-height:var(--ds-lh-${i});letter-spacing:var(--ds-tr-${i});margin:0">`
    + `<code>fs-${i}</code> Sphinx of black quartz, judge my vow 0123</p>`).join("");
  const boxes = (prefix, names, style) => names.map((n) => `<div class="g-box"><span style="${style(`var(--ds-${prefix}${n})`)}"></span><code>${prefix}${n}</code></div>`).join("");
  return `<section id="tokens"><h2>Tokens</h2>${swatches}<h3>Type</h3>${type}`
    + `<h3>Radius</h3><div class="g-row">${boxes("r-", ["1", "2", "3", "full"], (v) => `display:block;width:48px;height:32px;border-radius:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Spacing</h3><div class="g-row">${boxes("g-", ["1", "2", "3", "4", "5", "6", "7", "8"], (v) => `display:block;width:${v};height:16px;background:var(--ds-accent)`)}</div>`
    + `<h3>Heights</h3><div class="g-row">${boxes("h-", ["1", "2", "3", "4", "tabs", "head"], (v) => `display:block;width:48px;height:${v};background:var(--ds-bg-raised);box-shadow:inset 0 0 0 1px var(--ds-line-2)`)}</div>`
    + `<h3>Elevation</h3><div class="g-row">${boxes("e-", ["1", "2", "3"], (v) => `display:block;width:96px;height:56px;border-radius:var(--ds-r-3);background:var(--ds-bg-raised);box-shadow:${v}`)}</div>`
    + `<h3>Motion</h3><div class="g-motion">${["out", "in-out", "in"].map((c) => `<div class="g-track"><span class="g-dot" style="transition:transform var(--ds-d-4) var(--ds-ease-${c})"></span><code>ease-${c}</code></div>`).join("")}`
    + `${buttonHTML({ label: "Play", kind: "line", attrs: 'id="g-play"' })}</div></section>`;
}

function componentsHTML() {
  const groups = [...new Set(CASES.map((c) => c.component))];
  return groups.map((g) => {
    const rows = [...new Set(CASES.filter((c) => c.component === g).map((c) => c.variant))];
    return `<section id="c-${g}"><h2>${g}</h2><table class="g-grid"><tbody>${rows.map((v) => `<tr><th>${v}</th>${CASES
      .map((c, i) => [c, i]).filter(([c]) => c.component === g && c.variant === v)
      .map(([c, i]) => `<td><div class="g-cell" data-case="${i}">${c.html}</div><small>${c.state}</small></td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
  }).join("");
}

function toolbarHTML() {
  return `<header class="g-bar"><strong>Deai DS</strong>`
    + segmentHTML({ label: "Space", items: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `space-${n}`, label: String(n) })), value: "space-1", size: "sm", attrs: 'id="g-space"' })
    + segmentHTML({ label: "Scene", items: [{ value: "light", label: "Light scene" }, { value: "dark", label: "Dark scene" }], value: "light", size: "sm", attrs: 'id="g-scene"' })
    + `<label class="g-range">Contrast <input type="range" id="g-contrast" min="0" max="1" step="0.1" value="0.5"></label>`
    + segmentHTML({ label: "Motion", items: [{ value: "normal", label: "Normal" }, { value: "slow", label: "Slow ×4" }, { value: "still", label: "No movement" }], value: "normal", size: "sm", attrs: 'id="g-motion"' })
    + `</header>`;
}

/** Контраст двох кольорів CSS через піксель полотна (браузер сам переводить oklch у sRGB). */
function ratio(doc, fg, bg) {
  const c = doc.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (col) => { c.clearRect(0, 0, 1, 1); c.fillStyle = col; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [lum(rgb(fg)), lum(rgb(bg))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`), його `scale` міняє панель. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  const state = { still: false };
  const genv = { ...env, matchMedia: (q) => (state.still && q.includes("reduced-motion") ? { matches: true } : env.matchMedia?.(q)) };
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}</main>`;
  const ratios = () => {
    const panel = doc.querySelector('[data-token="bg-panel"]');
    for (const el of doc.querySelectorAll("[data-ratio]")) {
      const fg = doc.querySelector(`[data-token="${el.dataset.ratio}"]`);
      el.textContent = `${ratio(doc, getComputedStyle(fg).backgroundColor, getComputedStyle(panel).backgroundColor).toFixed(1)}:1 on panel`;
    }
  };
  attachSegment(doc.getElementById("g-space"), { onChange: (v) => { html.dataset.spaceColor = v; ratios(); } }, genv);
  attachSegment(doc.getElementById("g-scene"), { onChange: (v) => { if (v === "dark") html.dataset.scene = "dark"; else delete html.dataset.scene; } }, genv);
  attachSegment(doc.getElementById("g-motion"), { onChange: (v) => {
    state.still = v === "still";
    genv.scale = v === "slow" ? 4 : 1;
    /* Знімаємо, а не ставимо 1: інакше вбудований стиль перебив би системне «менше руху» з tokens.css. */
    if (genv.scale === 4) html.style.setProperty("--ds-motion", "4"); else html.style.removeProperty("--ds-motion");
    if (state.still) html.style.setProperty("--ds-move", "0"); else html.style.removeProperty("--ds-move");
  } }, genv);
  doc.getElementById("g-contrast").addEventListener("input", (e) => { html.style.setProperty("--ds-contrast", e.target.value); ratios(); });
  doc.getElementById("g-play").addEventListener("click", () => { for (const d of doc.querySelectorAll(".g-dot")) d.classList.toggle("g-dot--end"); });
  for (const seg of root.querySelectorAll(".g-main .ds-seg")) attachSegment(seg, {}, genv);
  ratios();
  return { cases: root.querySelectorAll("[data-case]").length };
}
```

Нотатки: `CASES` будується без DOM — його імпортують node-тести; `renderGallery` малює все й оживляє панель. Перемикач руху «Normal» знімає вбудовані `--ds-motion` / `--ds-move`, а не ставить `1`: інакше вбудований стиль перебив би системне «менше руху» з `tokens.css` (живий тест 8, завдання 7).

- [ ] **Крок 5: зелений.** `node --test tests/ds-gallery.test.mjs tests/ds-vocab.test.mjs` → `# pass 8`.

- [ ] **Крок 6: сторінка.** Створіть `app/ds.html`:

<!-- file: app/ds.html -->
```html
<!doctype html>
<html lang="en" data-space-color="space-1">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deai DS</title>
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="ds.css">
<style>
  /* Оболонка вітрини (не компоненти): класи `g-*`, лише токени. */
  body{margin:0;background:var(--ds-bg-base);color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3)}
  .g-bar{position:sticky;top:0;z-index:var(--ds-z-bar);display:flex;flex-wrap:wrap;align-items:center;gap:var(--ds-g-5);padding:var(--ds-g-4) var(--ds-g-6);
    background:var(--ds-bg-base);box-shadow:inset 0 -1px 0 var(--ds-line-1)}
  .g-range{display:inline-flex;align-items:center;gap:var(--ds-g-3);color:var(--ds-fg-2)}
  .g-range input{accent-color:var(--ds-accent)}
  .g-main{display:grid;gap:var(--ds-g-7);padding:var(--ds-g-7) var(--ds-g-6);max-width:1280px}
  .g-main section{padding:var(--ds-g-6);border-radius:var(--ds-r-3);background:var(--ds-bg-panel);box-shadow:inset 0 0 0 1px var(--ds-line-1)}
  .g-main h2{margin:0 0 var(--ds-g-5);font-size:var(--ds-fs-5);line-height:var(--ds-lh-5);letter-spacing:var(--ds-tr-5);text-transform:capitalize}
  .g-main h3{margin:var(--ds-g-6) 0 var(--ds-g-4);font-size:var(--ds-fs-2);color:var(--ds-fg-3);font-weight:var(--ds-fw-2)}
  code{font-family:var(--ds-mono);font-size:var(--ds-fs-1);color:var(--ds-fg-3)}
  .g-swatches,.g-row{display:flex;flex-wrap:wrap;gap:var(--ds-g-5)}
  .g-sw,.g-box{display:grid;gap:var(--ds-g-2);justify-items:start;min-width:120px}
  .g-chip{display:block;width:120px;height:40px;border-radius:var(--ds-r-2);box-shadow:inset 0 0 0 1px var(--ds-line-1)}
  .g-ratio{font-size:var(--ds-fs-1);color:var(--ds-fg-2)}
  .g-motion{display:grid;gap:var(--ds-g-4);justify-items:start}
  .g-track{position:relative;width:360px;height:24px;border-radius:var(--ds-r-full);background:var(--ds-bg-sunken)}
  .g-track code{position:absolute;left:calc(100% + 12px);top:4px}
  .g-dot{position:absolute;top:4px;left:4px;width:16px;height:16px;border-radius:50%;background:var(--ds-accent)}
  .g-dot--end{transform:translateX(calc(336px * var(--ds-move)))}
  .g-grid{border-collapse:collapse}
  .g-grid th{padding:var(--ds-g-4) var(--ds-g-5) var(--ds-g-4) 0;text-align:left;font-weight:var(--ds-fw-2);color:var(--ds-fg-3);white-space:nowrap}
  .g-grid td{padding:var(--ds-g-4) var(--ds-g-5);vertical-align:top}
  .g-grid small{display:block;margin-top:var(--ds-g-2);font-size:var(--ds-fs-1);color:var(--ds-fg-4)}
  .g-cell{display:flex;align-items:center;min-height:var(--ds-h-4)}
  .g-cell .ds-field{width:220px}
</style>
</head>
<body>
<div id="ds-gallery"></div>
<script type="module">
  import { renderGallery } from "./ds-gallery.js";
  import { browserEnv } from "./motion.js";
  renderGallery(document, browserEnv());
</script>
</body>
</html>
```

- [ ] **Крок 7: подивитися очима.** Підніміть статичний сервер з теки `app/` (будь-який вільний порт, крім 8765 і 4317) і відкрийте вітрину у вбудованому браузері:
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  Адреса: `http://127.0.0.1:8790/ds.html`. Перевірте:
  - шрифт — Inter; консоль без помилок;
  - кожна таблиця «варіант × стан» показує всі стани; focus — кільце `--ds-focus` з відступом 1px; вимкнена основна кнопка — нейтральна, не бліда акцентна;
  - простір 1 → 4: акцент основної кнопки, повзунок «Contrast», бейдж `accent`, кільце фокуса міняють колір;
  - «Dark scene» міняє лише зразки групи Stage (світла тема інтерфейсу — крок 10 базової спеки);
  - сегменти живі: клік і стрілки переводять бігунок, вимкнений «Overview» пропускається, причина «one page» видна;
  - «Slow ×4» і «Play» — криві руху повільно; «No movement» — крапки не їдуть.

  Зупиніть сервер (Ctrl+C у його терміналі; не `pkill`).

- [ ] **Крок 8: усі охоронці шару.** `node --test tests/ds-*.test.mjs tests/i18n-literals.test.mjs tests/icons.test.mjs tests/principle6.test.mjs` → `# fail 0`.

- [ ] **Крок 9: коміт.**
  ```bash
  git add tests/ds-gallery.test.mjs tests/ds-vocab.test.mjs app/ds-gallery.js app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): вітрина app/ds.html — токени й кожен компонент у кожному стані; охоронці повноти й словника" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-gallery.test.mjs tests/ds-vocab.test.mjs app/ds-gallery.js app/ds.html
  ```

- [ ] **Крок 10: свідки.**
  Клас без правила:
  ```bash
  perl -ni -e 'print unless /^\.ds-seg__why\{/' app/ds.css && node --test tests/ds-vocab.test.mjs; git checkout -- app/ds.css && node --test tests/ds-vocab.test.mjs
  ```
  Перший прогін → FAIL «кожен клас, який малюють будівники, має правило в ds.css» з `ds-seg__why`; другий → `# fail 0`.

  Компонент без випадків у вітрині:
  ```bash
  perl -pi -e 's/, \.\.\.segmentCases\(\)//' app/ds-gallery.js && node --test tests/ds-gallery.test.mjs; git checkout -- app/ds-gallery.js && node --test tests/ds-gallery.test.mjs
  ```
  Перший прогін → FAIL у двох тестах: «кожен будівник з app/ds-*.js має компонент у вітрині» (`segmentHTML` без випадку) і «поле і сегмент — усі стани зі спеки»; другий → `# fail 0`.

---

## Завдання 7: живий тест вітрини

**Файли:**
- Створити: `tests/live/ds-gallery.test.mjs`

Тест пишеться після коду, тож червоним його роблять свідки (крок 4). Сторінку піднімає власний мінімальний статичний сервер тесту — без `serve.py` і без `~/.deai`.

- [ ] **Крок 1: тест.** Створіть `tests/live/ds-gallery.test.mjs`:

<!-- file: tests/live/ds-gallery.test.mjs -->
```js
/**
 * Вітрина дизайн-системи Visual v2 у браузері (спека компонентів, 6–7): сторінка `app/ds.html` піднімається будь-яким
 * статичним сервером — тут власним мінімальним, без `serve.py` і без `~/.deai`. Перевіряє: усі випадки намальовано, без
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє акцент;
 * примус стану змінює вигляд; «менше руху» (системне і перемикач вітрини) обнуляє `--ds-move`.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55100;
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "app");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

let server, browser, base;
test.before(async () => {
  const port = await freePort(PORT_BASE);
  server = createServer(async (req, res) => {
    const file = path.normalize(path.join(APP, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!file.startsWith(APP + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await new Promise((r) => server?.close(r)); });

async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}/ds.html`);
  await page.waitForFunction((n) => document.querySelectorAll("[data-case]").length === n, CASES.length);
  return { page, errors };
}

test("усі випадки намальовано, у консолі чисто", async () => {
  const { page, errors } = await open();
  assert.equal(await page.locator("[data-case]").count(), CASES.length);
  assert.equal(await page.locator("[data-case] .ds-btn").first().isVisible(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("шрифт: Inter завантажено з app/fonts, компоненти ним пишуть", async () => {
  const { page } = await open();
  assert.equal(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('13px "Inter"'); }), true);
  assert.match(await page.locator("[data-case] .ds-btn").first().evaluate((el) => getComputedStyle(el).fontFamily), /^"?Inter"?/);
  await page.close();
});

test("сегмент: → обирає наступний, повз вимкнений; бігунок переїжджає; фокус іде за вибором", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  const thumbLeft = () => seg.locator(".ds-seg__thumb").evaluate((el) => el.style.left);
  const before = await thumbLeft();
  await seg.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await seg.locator('[aria-checked="true"]').getAttribute("data-value"), "overview");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), "overview");
  assert.notEqual(await thumbLeft(), before);
  const why = page.locator('[data-case] .ds-seg:has(.ds-seg__why)').first();
  await why.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await why.locator('[aria-checked="true"]').getAttribute("data-value"), "flow", "вимкнений «overview» пропущено");
  await page.close();
});

test("бігунок іде за розміром пунктів: пізній шрифт, інша мова", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  await seg.evaluate((el) => {
    el.querySelector('[data-value="flow"] span').textContent = "Потік даних сторінки";
    el.querySelector('[aria-checked="true"] span').textContent = "Розкладка";
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const [left, width, wantLeft, wantWidth] = await seg.evaluate((el) => {
    const t = el.querySelector(".ds-seg__thumb");
    const b = el.querySelector('[aria-checked="true"]');
    return [t.style.left, t.style.width, `${b.offsetLeft}px`, `${b.offsetWidth}px`];
  });
  assert.deepEqual([left, width], [wantLeft, wantWidth]);
  await page.close();
});

test("простір 4 міняє акцент основної кнопки", async () => {
  const { page } = await open();
  const primary = page.locator("[data-case] .ds-btn--primary").first();
  const bg = () => primary.evaluate((el) => getComputedStyle(el).backgroundColor);
  const first = await bg();
  await page.locator('#g-space [data-value="space-4"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-4");
  assert.notEqual(await bg(), first);
  await page.close();
});

test("примус стану змінює вигляд (hover ≠ спокій)", async () => {
  const { page } = await open();
  const look = (i) => page.locator(`[data-case="${i}"] .ds-btn, [data-case="${i}"] > .ds-btn`).first()
    .evaluate((el) => getComputedStyle(el).backgroundImage);
  const rest = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "rest");
  const hover = CASES.findIndex((c) => c.component === "button" && c.variant === "default" && c.state === "hover");
  assert.notEqual(await look(hover), await look(rest));
  await page.close();
});

const move = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ds-move").trim());
const motion = (page, value) => page.locator(`#g-motion [data-value="${value}"]`).click();

test("рух: «No movement» обнуляє `--ds-move`, «Normal» повертає токен", async () => {
  const { page } = await open();
  assert.equal(await move(page), "1");
  await motion(page, "still");
  assert.equal(await move(page), "0");
  await motion(page, "normal");
  assert.equal(await move(page), "1");
  await page.close();
});

test("системне «менше руху»: `--ds-move` = 0, і перемикач вітрини його не перебиває", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  assert.equal(await move(page), "0");
  await motion(page, "slow");
  await motion(page, "normal");
  assert.equal(await move(page), "0");
  await page.close();
});
```

- [ ] **Крок 2: прогін** (під замком, див. «Спільні правила») → `# pass 8`, `rc=0`. Далі `node --test tests/live-ports.test.mjs` → `# fail 0` (смуга 55100 ні з ким не перетинається).

- [ ] **Крок 3: коміт.**
  ```bash
  git add tests/live/ds-gallery.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): живий тест вітрини — випадки, Inter, клавіші й бігунок сегмента, простір, примус стану, менше руху" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-gallery.test.mjs
  ```

- [ ] **Крок 4: свідки** (кожен — під замком, як у кроці 2; після кожного `git checkout` прогін знову зелений).
  «Normal» перебиває системне «менше руху»:
  ```bash
  perl -pi -e 's/else html\.style\.removeProperty\("--ds-move"\);/else html.style.setProperty("--ds-move", "1");/' app/ds-gallery.js
  ```
  → прогін: FAIL лише тест 8 («системне «менше руху»…»); `git checkout -- app/ds-gallery.js`.

  Бігунок не стежить за розміром пунктів:
  ```bash
  perl -pi -e 's/if \(ro\) for/if (false) for/' app/ds-segment.js
  ```
  → прогін: FAIL лише тест 4 («бігунок іде за розміром пунктів…», фактично `77px / 88px` замість нових координат); `git checkout -- app/ds-segment.js`.

---

## Завдання 8: повна перевірка і звіт

- [ ] **Крок 1: увесь набір.** `npm test` → без падінь (python-частина довга — запускайте у фоні й чекайте завершення). 30.11 на копії гілки кроку 0 з цими файлами: node — 2960 / 2960, commenter — 34 / 34, python-охоронці, що читають `app/` (`test_css_tokens`, `test_no_integrations_flag`, `test_agent_guide_coverage`, `test_agents_md`, `test_claude_md`), — 255 / 255.
- [ ] **Крок 2: живий тест ще раз** (під замком) → `# pass 8`.
- [ ] **Крок 3: дерево чисте.** `git status --short` → порожньо; `git log --oneline docs/visual-v2-components..HEAD` → сім комітів завдань 1–7.
- [ ] **Крок 4: звіт контролеру:** список комітів, числа тестів, два знімки вітрини (простір 1 і простір 4, ширина 1280) — для власника.

---

## Поза планом

- **Партія 1b:** `ds-place.js` (розміщення поповерів), меню, тултіп (затримка 500 мс, «тепла» група 300 мс), тост (`role="status"`, 4 с), діалог (`showModal`), палітра ⌘K; `tests/ds-behaviour.test.mjs`; живий еталон `tests/live/ds-ref.test.mjs` (обчислені стилі + знімки в просторах 1 і 4, `UPDATE_DS_REF=1`); живі перевірки меню, палітри, тултіпа, діалогу й тоста в `tests/live/ds-gallery.test.mjs`.
- **Партія 2:** складені компоненти (рядок дерева, панель, острівець, вкладки).
- **Перехід екранів** — після злиття всього Флоу (спека, 8): підключення `ds.css` у застосунок, хвилі міграції окремими PR.

## Самоперевірка плану (30.11)

**Покриття спеки.**

| Спека | Де в плані |
|---|---|
| 2.2 анатомія: `xxxHTML` + `attachX`, класи `ds-<name>` / `--mod` / `__part`, стан — ARIA, без власного тексту, `attrs` | завдання 2–5 (тести будівників) |
| 2.3 розміри: 32 / 28 / 24, пункти сегмента 28 | розділи `ds.css` завдань 3–5, `--ds-ctl` / `--ds-h-*` |
| 2.4 лише токени; літерали — у `--_*`, без кольорів, часу й кривих; рух × `--ds-move` | завдання 1 (охоронець) — кожен розділ `ds.css` проходить через нього |
| 2.5 примусові стани `data-ds-force` лише у вітрині | охоронець завдання 1 (пара в селекторі) + `ds-vocab` (межа файлів) |
| 3.1 кнопка, кнопка з меню, бейдж, клавіша, чип, поле, сегмент | завдання 2–5 |
| 3.1 меню, тултіп, тост, діалог, палітра | 1b |
| 4 поведінка сегмента (APG radiogroup), фокус-кільце 2px / 1px | завдання 5, 7 |
| 5 рух: стиск кнопки, переїзд бігунка, «менше руху» | `ds.css` завдань 3, 5; живі тести 7–8 |
| 6 вітрина: токени, «варіант × стан», живі екземпляри, панель (простір, сцена, контраст, рух) | завдання 6 |
| 7 `ds-css`, `ds-vocab`, `ds-gallery`, будівники | завдання 1, 2–5, 6 |
| 7 `ds-behaviour`, живий `ds-ref`, живі меню / палітра / тултіп / діалог / тост | 1b |
| 7 живий `ds-gallery` (частина 1a) | завдання 7 |
| 9 лише нові файли, гілка поверх фундаменту, злиття після Флоу | «Спільні правила», «Межа з Флоу» |

**Свідомі відхилення від спеки:** `ds-builders` розкладено на чотири файли; поведінку `attachSegment` у 1a тримає живий тест, а не `ds-behaviour`; «акцент у кожному з 6 просторів» вітрина показує перемикачем простору (токени простору визначені лише на `:root`), а «криві руху з повзунком часу» — перемикачем «Slow ×4» і кнопкою «Play».

**Знайдено під час перевірки коду плану** (і вже враховано в коді вище): бігунок сегмента не йшов за зміною розміру пунктів — додано `ResizeObserver` і живий тест 4; «Normal» перебивав системне «менше руху» — тепер знімає властивість, живий тест 8; вимкнена основна кнопка лишалася блідо-акцентною — окреме правило в розділі «Кнопка».

**Як перевірено:** код кожного блоку цього плану зібрано з плану в чисту теку і прогнано: юніт-тести шару — 20 / 20, живий тест — 8 / 8 під замком, повний node-набір на копії гілки кроку 0 — 2960 / 2960; кожен свідок дає саме той червоний, що описаний.
