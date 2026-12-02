# Visual v2 — набір іконок B · Fine: план встановлення (оболонка, інспектор, дерево флоу, коментатор, ДС)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** поставити в продукт набір іконок, який власник прийняв 02.12.2026 (стиль B · Fine: сітка 16, лінія 1.25, круглі закінчення, одне тіло-контур, що його тонує вибраний стан). Набір — 84 обʼєкти, 91 малюнок. Він замінює чотири набори, які досі жили окремо: `app/icons.js` (80 імен), власні SVG інспектора (11), дерева флоу (3) і коментатора (21).

**Архітектура:**
- **Джерело набору** — геометрія в `bin/icons-set.mjs`. Модуль чистий, без залежностей. Генератор `bin/icons.mjs` пише з неї два файли: блок `ICONS` в `app/icons.js` і копію коментатора `commenter/src/icons.js` (принцип 6: коментатор нічого не імпортує із застосунку). Тест `tests/icons-set.test.mjs` звіряє обидва файли з генератором і перевіряє правила малюнка.
- **Імена — API.** Їх кличуть код (`ico('…')`, `KIND_ICON`, `ROLE_ICONS`) і маніфести модулів (`docs/modules/authoring.md`). Тому всі 80 імен лишаються, і кожне веде до обʼєкта набору (`APP_NAMES`). Інспектор отримує 9 нових імен.
- **Заливка.** Symbol не несе `fill`. «Без заливки» стоїть атрибутом на зовнішньому `<svg>`, який пишуть `ico` та `icoInline`, а атрибут поступається CSS. Тому правило вибраного стану в `ds.css` тонує тіло, а лінії й суцільні крапки лишаються як є.
- **Інспектор і дерево флоу** беруть іконки з набору ядра (`ico` / `icoInline`). Коментатор бере їх зі своєї згенерованої копії; марка агента лишається його власним малюнком.

**Стек:** ES-модулі без збирача, `esbuild` 0.25.12 (бандл коментатора), CSS, `node --test`, Playwright (chromium).

**Джерела рішення:** набір і перевірка на 1× і 2× лежать поза репозиторієм у теці рефів сесії Visual v2 (`deai-icons-2026-12-02/family`: `set.html`, `set-sheet.html`, `ICONS.md`, `list.html`). Генератор у репозиторії малює всі 91 файл побайтно так само, як прийнятий набір. Правила й рішення переїжджають у `ICONS.md` у корені (завдання 6).

**Передумови:**
- **База** — `feat/visual-v2-int` після хвилі 4, кадрів, плану A і плану B пінів (`2026-12-01-comment-pins-b-product.md`: він правив `commenter/src/comment-layer.js` і прибрав `ICON_OF.pin`).
- **Звідки блоки.** Блоки цієї версії зібрано над справжнім int `dcecf07` (хвиля 4, `fix/shell-small`) + план A + план B (його версія на тій самій базі); кадрів у базі ще нема. Кадри перезнімають еталони `tests/fixtures/legacy-golden/bar-*.html` і правлять `tests/_ds-ratchet.json` — коли кадри, план A і план B влито, сесія Visual v2 наново генерує й звіряє кожен блок «Знайти» та числа на тій базі. **Виконувати лише версію плану, яку контролер переслав разом зі слотом.**
- **Хеші еталонів** (`comments-view-default`, `insp-panel-default`, `trust-view`) залежать від бази: перезбирання оновлює і їх.
- **Бандл коментатора** — лише з джерел цього дерева (крок 4.5). Готового бандла план не везе.

---

## Спільні правила

- **Гілка** — нова гілка від `feat/visual-v2-int` з уже влитим планом B. План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
- **Чиї файли.** Правити лише файли з карти нижче і лише ті правки, що є в таблиці погодження з позначкою «погоджено». Жодної правки `app/app.js`, `app/styles.css`, `app/i18n.js`, `app/index.html`, `app/shell-palette.js`, `app/island.js`, `app/serve.py`, `app/agent-mark.js`, `app/tokens.css`. Готовий бандл з іншої гілки не брати.
- **Генеровані файли** (блок `ICONS` в `app/icons.js`, `commenter/src/icons.js`) руками не правити, лише `node bin/icons.mjs`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на».
  - Текст «Знайти» трапляється у файлі рівно один раз; замініть його дослівно.
  - Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте.
  - Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз.
  - «Створити» — новий файл рівно з блоку.
- **Коміт:**
  ```bash
  git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>
  ```
  Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Юніт-прогін** у кожному кроці «червоний» / «зелений» — увесь набір node:
  ```bash
  node --test tests/*.test.mjs commenter/test/*.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'
  ```
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською, `ICONS.md` — англійською, як інші кореневі документи для людей ззовні (README, SETUP, гайд модулів). Ключів `i18n.js` план не додає. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Погодження

Контролер погодив рядки 1–8 (02.12) з умовою: усі 80 імен ядра лишаються — це стереже тест «жодне імʼя ядра на 02.12.2026 не зникло…» (завдання 1). Рішення з позначкою «власник» власник погодив того ж дня.

| # | Файл | Правка | Завдання | Погодження |
|---|---|---|---|---|
| 1 | `bin/icons-set.mjs`, `bin/icons.mjs` (нові) | геометрія набору, імена `APP_NAMES` / `COMMENTER_NAMES`, генератор із `--check` | 1, 2, 4 | контролер |
| 2 | `app/icons.js` | блок `ICONS` згенеровано: усі 80 імен лишились, ще 9 для інспектора; марка Figma — дослівно стара. `ico` / `icoInline` пишуть `fill="none"` на зовнішньому `<svg>`. Шапка файлу — про генератор | 2 | контролер |
| 3 | еталони розмітки в `tests/` | `island`, `task-menu`, `_comments-view-golden.json`, `fixtures/legacy-golden/bar-*.html` — лише додано `fill="none"` в `ico()`. Хеші `comments-view-default`, `insp-panel-default`, `trust-view` — лише іконки (доведено, крок 2.8). Регексп `flow-tree` P8 (сітка 16) | 2, 3 | контролер |
| 4 | `app/insp-panel.js` | власні `SVG(…)` полів → `ico(…, 13)` з набору ядра | 3 | контролер |
| 5 | `app/flow-tree.js` | `CHEV` / `DOTS` / `PLUS` → `icoInline` з набору; шеврон 10 → 14 px, як у рядку ДС у тій самій коробці 14 px | 3 | контролер; розмір — власник (погоджено 02.12) |
| 6 | `commenter/src/comment-layer.js`, `commenter/src/icons.js` (згенерований), бандл `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | іконки — з копії набору; марка агента лишається своїм малюнком (`MARKS`, сітка 24) | 4 | контролер |
| 7 | `app/ds.css` | тон вибраного стану: рядок поточної сторінки, вибраний сегмент, натиснута кнопка | 5 | файл ДС |
| 8 | `ICONS.md` (новий, корінь), еталони `tests/_ds-ref`, `tests/fixtures/commenter-golden` | правила набору; перезняті живі еталони | 6, 7 | контролер |
| — | `app/app.js`, `app/styles.css`, `app/index.html`, `app/serve.py` | **нічого.** Спрайт вставляється як був; старі правила `styles.css` іконок не фарбують | — | — |

**Рішення власника** (погоджено 02.12; усі — наслідок прийнятого набору, а не нові обʼєкти «на смак»):

- **Жодне імʼя не зникає** (API модулів): `globe` малює глобус мови, `pin` — бульбашку коментаря, `redo` — дзеркальний undo.
- **`grid` намальовано (2 × 2).** Аудит його пропустив: він кличеться не через `ico('grid')`, а через роль «dashboard» (`ROLE_ICONS` у `connections-model.js`).
- **`ruler` намальовано,** бо його імʼя — API.
- **Марка агента в коментаторі лишається маркою** (рамка, око, рука), а не іконкою `agent` набору.
- **Шеврон дерева флоу — 14 px,** як у рядку ДС (був свій, 10 px).

## Що міняється

- **`ico(name, size)`** → `<svg class="ico" width height fill="none" aria-hidden="true"><use href="#i-name"/></svg>`.
  - Різниця з тим, що було, — лише `fill="none"`.
  - Symbol: `<symbol id="i-name" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">`, без `fill`.
  - Тіло — `<path>` без `fill`, лінії — `fill="none"`, крапки — `fill="currentColor" stroke="none"`.
- **`icoInline`** переносить кореневі атрибути символу й додає `fill="none"`, якщо symbol свого не несе (несе лише марка Figma).
- **Вибраний стан** (`ds.css`): `.ds-row[aria-current="page"]>.ico`, `.ds-seg__item[aria-checked="true"]>.ico` і `.ds-btn[aria-pressed="true"]>.ico` отримують `fill: color-mix(in oklch, currentColor 22%, transparent)`.
  - Чому не `fill-opacity`: вона успадковується й пригасила б суцільні крапки.
- **Інспектор** — `padx`, `pady`, `marx`, `mary`, `radius`, `strokew`, `lineh`, `letters`, `sides`, а напрямки — наявні `ango` (→) і `down` (↓). Усе 13 px, як було.
- **Дерево флоу** — `icoInline("chevright", 14)`, `icoInline("dots", 14)` (як було), `icoInline("plus", 12)` (як було).
- **Коментатор:**
  - `icon(n, s)` бере атрибути копії (`ICON_ATTRS`: сітка 16, лінія 1.25), а для марок — `MARK_ATTRS` (сітка 24, лінія 1.75, лише `agent`).
  - `ICONS = { ...SET_ICONS, ...MARKS }`: імена, які хост задає аудиторіям (`bot`, `team`, `agent`), лишаються.

## Карта файлів

| Файл | Завдання |
|---|---|
| `bin/icons-set.mjs` (новий) | 1 |
| `tests/icons-set.test.mjs` (новий) | 1, 2, 4, 5 |
| `bin/icons.mjs` (новий) | 2, 4 |
| `app/icons.js` | 2 |
| `tests/icons.test.mjs`, `tests/icons-kinds.test.mjs` | 2 |
| `tests/island.test.mjs`, `tests/task-menu.test.mjs`, `tests/_comments-view-golden.json`, `tests/fixtures/legacy-golden/bar-*.html` (5) | 2 |
| `tests/comments-view-default.test.mjs`, `tests/trust-view.test.mjs` | 2 |
| `tests/insp-panel-default.test.mjs`, `tests/flow-tree.test.mjs` | 2, 3 |
| `app/insp-panel.js`, `app/flow-tree.js`, `tests/insp-panel.test.mjs` | 3 |
| `commenter/src/comment-layer.js`, `commenter/src/icons.js` (згенерований), `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | 4 |
| `app/ds.css` | 5 |
| `ICONS.md` (новий) | 6 |
| `tests/_ds-ref/*`, `tests/fixtures/commenter-golden/*.html` (перезняти) | 7 |

---

## Завдання 1: геометрія набору

**Файли:**
- Створити: `tests/icons-set.test.mjs`, `bin/icons-set.mjs`

- [ ] **Крок 0: передумови.** План B уже на базі — `ICON_OF.pin` прибрано:
  ```bash
  git grep -n 'pin: "pin"\|ico("pin"' -- app; echo "rc=$?"
  ```
  → `rc=1` (нічого). Юніт-прогін → `# pass 4175`, `# fail 0` (на базі збірки плану; на іншій — інше число, але `# fail 0`).

- [ ] **Крок 1: тест.** Створити `tests/icons-set.test.mjs`:

<!-- file: tests/icons-set.test.mjs -->
```js
// Набір іконок Deai (ICONS.md, bin/icons-set.mjs): правила малюнка, імена-API і звірка згенерованих файлів.
import assert from "node:assert/strict";
import test from "node:test";

import { APP_MARKS, APP_NAMES, COMMENTER_NAMES, ROOT, SET, SW, appBlock } from "../bin/icons-set.mjs";

/* Імена ядра на 02.12.2026 — до набору B. Це API (маніфести модулів, docs/modules/authoring.md): жодне не зникає. */
const NAMES_0212 = ["task", "iter", "page", "folder", "folderplus", "state", "layout", "overview", "grid", "flow", "desktop", "tablet",
  "mobile", "inspect", "clean", "ruler", "sliders", "pin", "ask", "comment", "cloud", "up", "down", "download", "ext", "link", "plus",
  "dots", "chevdown", "chevright", "chevleft", "camera", "refresh", "stop", "lock", "warn", "check", "x", "bug", "gear", "search",
  "help", "panel", "pencil", "copy", "trash", "eye", "dot", "globe", "figma", "element", "text", "layers", "area", "freeze", "lang",
  "palette", "keyboard", "puzzle", "code", "doc", "agent", "undo", "redo", "clock", "flowedit", "revert", "fxselect", "fxscreen",
  "fxdecision", "fxtransition", "hand", "kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"];

/* Один елемент малюнка: тіло (без fill), лінія (fill="none") або суцільне (fill="currentColor" stroke="none"); отвори — evenodd. */
const PART = /<path d="([^"]+)"(?: fill-rule="evenodd")?(?: fill="none"| fill="currentColor" stroke="none")?\/>/g;

test("кожен обʼєкт набору — лише <path> трьох видів, без власної товщини й кольору", () => {
  assert.ok(Object.keys(SET).length >= 80, `обʼєктів лише ${Object.keys(SET).length}`);
  for (const [name, inner] of Object.entries(SET)) {
    assert.equal(inner.replace(PART, ""), "", `${name}: є щось, крім дозволених <path>`);
    assert.ok(!/stroke-width|#[0-9a-f]{3}|rgb/i.test(inner), `${name}: власна товщина чи колір`);
  }
});

test("усі точки в полотні 16 × 16", () => {
  for (const [name, inner] of Object.entries(SET)) {
    for (const [, d] of inner.matchAll(PART)) {
      for (const v of d.match(/-?\d+(?:\.\d+)?/g)) assert.ok(+v >= 0 && +v <= 16, `${name}: ${v} поза полотном`);
    }
  }
});

test("жодне імʼя ядра на 02.12.2026 не зникло, і кожне веде до обʼєкта набору чи марки", () => {
  for (const name of NAMES_0212) assert.ok(name in APP_NAMES, `зникло імʼя «${name}»`);
  for (const [name, obj] of Object.entries(APP_NAMES)) {
    assert.match(name, /^[a-z][a-zA-Z0-9]*$/, `«${name}» не пройде core_icons у deai_modules.py`);
    assert.ok(obj === null ? name in APP_MARKS : obj in SET, `«${name}» → «${obj}»: немає в наборі`);
  }
});

test("імена коментатора ведуть до обʼєктів набору; кожен обʼєкт хтось кличе", () => {
  for (const [name, obj] of Object.entries(COMMENTER_NAMES)) assert.ok(obj in SET, `коментатор «${name}» → «${obj}»`);
  const named = new Set([...Object.values(APP_NAMES), ...Object.values(COMMENTER_NAMES)]);
  for (const obj of Object.keys(SET)) assert.ok(named.has(obj), `обʼєкт «${obj}» ніхто не кличе`);
});

test("блок ICONS: рядок на імʼя, сітка 16, лінія набору, symbol без fill (крім марок)", () => {
  assert.equal(SW, 1.25);
  assert.match(ROOT, /^viewBox="0 0 16 16" stroke="currentColor" stroke-width="1\.25" stroke-linecap="round" stroke-linejoin="round"$/);
  const block = appBlock();
  const names = [...block.matchAll(/^ {2}([a-z][a-zA-Z0-9]*): `/gm)].map((m) => m[1]);
  assert.deepEqual(names, Object.keys(APP_NAMES));
  for (const m of block.matchAll(/^ {2}([a-z][a-zA-Z0-9]*): `(<symbol[^>]*>)/gm)) {
    if (m[1] in APP_MARKS) continue;
    assert.ok(!/ fill=/.test(m[2]), `«${m[1]}»: fill на symbol не дасть CSS-заливці дійти до тіла`);
    assert.ok(m[2].includes(`id="i-${m[1]}"`), m[1]);
  }
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 1`: `tests/icons-set.test.mjs` не завантажується (`Cannot find module … bin/icons-set.mjs`).

- [ ] **Крок 3: набір.** Створити `bin/icons-set.mjs`:

<!-- file: bin/icons-set.mjs -->
```js
/**
 * Набір іконок Deai (стиль B · Fine; правила й рішення — `ICONS.md` у корені): кожна іконка — геометрія, з якої
 * виходить її SVG. Звідси пишуться `app/icons.js` (блок `ICONS`) і копія коментатора `commenter/src/icons.js`
 * (`node bin/icons.mjs`); `tests/icons-set.test.mjs` звіряє обидва файли з цим модулем і перевіряє правила.
 *
 * Без залежностей: контури — з відрізків, дуг навколо центру й кривих; модифікатори (коса риска, плюс, крапка)
 * вирізають свій проміжок з основи вибіркою: основа розбивається на точки, точки в проміжку відкидаються, решта
 * стає лініями. Модуль чистий — нічого не пише, лише віддає рядки.
 */

/* ───── Правила (ICONS.md) ───── */
export const SW = 1.25;
const e = SW / 2, R = 2, RS = 0.75, GAP = 1.25;
const C0 = 7 + e; // осі, що стоять самі (стрижні, хрест плюса): одна кромка лінії — на цілому пікселі

/* ───── Модель контуру: сегменти → `d` SVG і → точки для вирізання ───── */
const n = (v) => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };
const P = (x, y) => [x, y];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, v, k = 1) => [a[0] + v[0] * k, a[1] + v[1] * k];
const len = (v) => Math.hypot(v[0], v[1]);
const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l]; };
const ang = (c, p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
const onCircle = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];

class Path {
  constructor() { this.s = []; }
  M(p) { this.s.push({ t: "M", p }); return this; }
  L(p) { this.s.push({ t: "L", p }); return this; }
  /** Дуга навколо центру `c` радіусом `r` від поточної точки до кута `a1` (радіани); `cw` — за годинниковою на екрані. */
  A(c, r, a1, cw) { this.s.push({ t: "A", c, r, a1, cw, p: onCircle(c, r, a1) }); return this; }
  C(c1, c2, p) { this.s.push({ t: "C", c1, c2, p }); return this; }
  Q(c1, p) { this.s.push({ t: "Q", c1, p }); return this; }
  Z() { this.s.push({ t: "Z" }); return this; }
  d() {
    let out = "", cur = null, start = null;
    for (const g of this.s) {
      if (g.t === "M") { out += `M${n(g.p[0])} ${n(g.p[1])}`; cur = start = g.p; }
      else if (g.t === "L") { out += `L${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "A") {
        const a0 = ang(g.c, cur); let d = g.a1 - a0;
        if (g.cw) { while (d <= 1e-9) d += 2 * Math.PI; } else { while (d >= -1e-9) d -= 2 * Math.PI; }
        const sweepAbs = Math.abs(d);
        if (sweepAbs > 2 * Math.PI - 1e-6) { // повне коло — двома половинами
          const mid = onCircle(g.c, g.r, a0 + d / 2);
          out += `A${n(g.r)} ${n(g.r)} 0 0 ${g.cw ? 1 : 0} ${n(mid[0])} ${n(mid[1])}A${n(g.r)} ${n(g.r)} 0 0 ${g.cw ? 1 : 0} ${n(g.p[0])} ${n(g.p[1])}`;
        } else out += `A${n(g.r)} ${n(g.r)} 0 ${sweepAbs > Math.PI ? 1 : 0} ${g.cw ? 1 : 0} ${n(g.p[0])} ${n(g.p[1])}`;
        cur = g.p;
      } else if (g.t === "C") { out += `C${n(g.c1[0])} ${n(g.c1[1])} ${n(g.c2[0])} ${n(g.c2[1])} ${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "Q") { out += `Q${n(g.c1[0])} ${n(g.c1[1])} ${n(g.p[0])} ${n(g.p[1])}`; cur = g.p; }
      else if (g.t === "Z") { out += "Z"; cur = start; }
    }
    return out;
  }
  /** Ламані, по одній на підконтур, з кроком `step` одиниць. */
  sample(step = 0.04) {
    const lines = []; let cur = null, start = null, pl = null;
    const push = (p) => pl.push(p);
    for (const g of this.s) {
      if (g.t === "M") { pl = [g.p]; lines.push(pl); cur = start = g.p; continue; }
      if (g.t === "L" || g.t === "Z") {
        const to = g.t === "Z" ? start : g.p, k = Math.max(1, Math.ceil(len(sub(to, cur)) / step));
        for (let i = 1; i <= k; i += 1) push(add(cur, sub(to, cur), i / k));
        cur = to; continue;
      }
      if (g.t === "A") {
        const a0 = ang(g.c, cur); let d = g.a1 - a0;
        if (g.cw) { while (d <= 1e-9) d += 2 * Math.PI; } else { while (d >= -1e-9) d -= 2 * Math.PI; }
        const k = Math.max(2, Math.ceil(Math.abs(d) * g.r / step));
        for (let i = 1; i <= k; i += 1) push(onCircle(g.c, g.r, a0 + d * i / k));
        cur = g.p; continue;
      }
      const c1 = g.c1, c2 = g.c2 ?? null, p0 = cur, p3 = g.p, k = 60;
      for (let i = 1; i <= k; i += 1) {
        const t = i / k, u = 1 - t;
        push(c2 ? [u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p3[0], u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p3[1]]
          : [u * u * p0[0] + 2 * u * t * c1[0] + t * t * p3[0], u * u * p0[1] + 2 * u * t * c1[1] + t * t * p3[1]]);
      }
      cur = p3;
    }
    return lines;
  }
  /** Перетворити кожну точку (поворот, дзеркало); дуги лишають радіус, кути йдуть за перетвореними точками. */
  map(f) {
    const q = new Path();
    for (const g of this.s) {
      if (g.t === "Z") { q.s.push({ t: "Z" }); continue; }
      const h = { ...g, p: g.p && f(g.p) };
      if (g.c1) h.c1 = f(g.c1);
      if (g.c2) h.c2 = f(g.c2);
      if (g.t === "A") { h.c = f(g.c); h.a1 = ang(h.c, h.p); h.cw = f.mirror ? !g.cw : g.cw; }
      q.s.push(h);
    }
    return q;
  }
}
const rot = (deg, c = [8, 8]) => { const a = deg * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  return (p) => [c[0] + (p[0] - c[0]) * co - (p[1] - c[1]) * si, c[1] + (p[0] - c[0]) * si + (p[1] - c[1]) * co]; };
const mirrorX = (() => { const f = (p) => [16 - p[0], p[1]]; f.mirror = true; return f; })();

/** Багатокутник чи ламана з круглими кутами (радіус на вершину; не більше половини коротшої сторони). */
function poly(pts, radii = [], closed = true) {
  const N = pts.length, path = new Path();
  const corner = (i) => {
    const p1 = pts[i], r = typeof radii === "number" ? radii : (radii[i] ?? 0);
    if (!r || (!closed && (i === 0 || i === N - 1))) return { a: p1, b: p1 };
    const p0 = pts[(i - 1 + N) % N], p2 = pts[(i + 1) % N];
    const v1 = unit(sub(p0, p1)), v2 = unit(sub(p2, p1));
    const th = Math.acos(Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1])));
    let t = r / Math.tan(th / 2), rr = r;
    const tMax = Math.min(len(sub(p0, p1)), len(sub(p2, p1))) / 2;
    if (t > tMax) { t = tMax; rr = t * Math.tan(th / 2); }
    const bis = unit(add(v1, v2)), c = add(p1, bis, rr / Math.sin(th / 2));
    const d1 = sub(p1, p0), d2 = sub(p2, p1);
    return { a: add(p1, v1, t), b: add(p1, v2, t), c, r: rr, cw: d1[0] * d2[1] - d1[1] * d2[0] > 0 };
  };
  pts.map((_, i) => corner(i)).forEach((k, i) => {
    if (i === 0) path.M(k.a); else path.L(k.a);
    if (k.r) path.A(k.c, k.r, ang(k.c, k.b), k.cw);
  });
  return closed ? path.Z() : path;
}
/** Заокруглений прямокутник за ЗОВНІШНІМИ кромками (лінія — всередині), радіус — на осі лінії. */
const box = (x0, y0, x1, y1, r = R) => poly([P(x0 + e, y0 + e), P(x1 - e, y0 + e), P(x1 - e, y1 - e), P(x0 + e, y1 - e)], r);
/** Суцільний заокруглений прямокутник за точними кромками (заливка без обведення). */
const fillBox = (x0, y0, x1, y1, r) => poly([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], r);
/** Коло за центром і ЗОВНІШНІМ радіусом. */
const ring = (cx, cy, ro) => { const r = ro - e; return new Path().M([cx + r, cy]).A([cx, cy], r, Math.PI, true).A([cx, cy], r, 0, true).Z(); };
/** Коло за центром і радіусом осі. */
const circ = (cx, cy, r) => new Path().M([cx + r, cy]).A([cx, cy], r, Math.PI, true).A([cx, cy], r, 0, true).Z();
const line = (...pts) => { const p = new Path().M(pts[0]); pts.slice(1).forEach((q) => p.L(q)); return p; };
/** Відкрита голівка стрілки у `tip` за напрямком `dir` (одиничний), плечі `a` під ±45°. */
const head = (tip, dir, a = 3) => { const back = [-dir[0], -dir[1]], l = rot(45, [0, 0])(back), r = rot(-45, [0, 0])(back);
  return line(add(tip, l, a), tip, add(tip, r, a)); };

/* ───── Вирізання: відкинути точки основи, ближчі за `d` до перешкоди (функція відстані) ───── */
const segDist = (p, a, b) => { const ab = sub(b, a), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2)));
  return len(sub(p, add(a, ab, t))); };
function cut(paths, dist, d) {
  const out = [];
  for (const pth of paths) for (const pl of pth.sample()) {
    let run = [];
    const flush = () => { if (run.length > 2) { let L = 0; for (let i = 1; i < run.length; i += 1) L += len(sub(run[i], run[i - 1])); if (L > 0.3) out.push(simplify(run)); } run = []; };
    for (const p of pl) { if (dist(p) >= d) run.push(p); else flush(); }
    flush();
  }
  return out;
}
/** Рамер — Дуглас — Пекер, далі — відкрита ламана. */
function simplify(pts, eps = 0.012) {
  const keep = (a, b) => { let m = -1, mi = -1; for (let i = a + 1; i < b; i += 1) { const dd = segDist(pts[i], pts[a], pts[b]); if (dd > m) { m = dd; mi = i; } }
    return m > eps ? [...keep(a, mi).slice(0, -1), ...keep(mi, b)] : [a, b]; };
  const idx = keep(0, pts.length - 1);
  return line(...idx.map((i) => pts[i]));
}

/* ───── Іконка = { body: [Path] (замкнені, заливні), parts: [Path] (відкриті лінії), solid: [Path] (заливка без обведення), holes } ───── */
const I = {};
const def = (name, f) => { I[name] = f; };

/* спільні частини */
const PAGE = { x0: 3 + e, x1: 13 - e, y0: 2 + e, y1: 14 - e, f: 3.5 };
const pageBody = () => poly([P(PAGE.x0, PAGE.y1), P(PAGE.x0, PAGE.y0), P(PAGE.x1 - PAGE.f, PAGE.y0), P(PAGE.x1, PAGE.y0 + PAGE.f), P(PAGE.x1, PAGE.y1)], [R, R, RS, RS, R]);
const pageFold = () => poly([P(PAGE.x1 - PAGE.f, PAGE.y0), P(PAGE.x1 - PAGE.f, PAGE.y0 + PAGE.f), P(PAGE.x1, PAGE.y0 + PAGE.f)], [0, RS, 0], false);
const folderPts = () => [P(2 + e, 13 - e), P(2 + e, 3 + e), P(6.25, 3 + e), P(7.75, 5 + e), P(14 - e, 5 + e), P(14 - e, 13 - e)];
const folderRadii = [R, R, RS, RS, R, R];
const bubble = () => poly([P(2 + e, 2 + e), P(14 - e, 2 + e), P(14 - e, 14 - e), P(2 + e, 14 - e)], [5, 5, 5, RS]);
const eyeBody = () => new Path().M(P(1 + e, 8)).Q(P(8, 1.25), P(15 - e, 8)).Q(P(8, 14.75), P(1 + e, 8)).Z();

/* ── Робочий простір ── */
def("task", () => ({ body: [box(2, 5, 14, 14)], parts: [poly([P(6 + e, 5 + e), P(6 + e, 3 + e), P(10 - e, 3 + e), P(10 - e, 5 + e)], [0, RS, RS, 0], false), line(P(2 + e, 9 + e), P(14 - e, 9 + e))] }));
def("iteration", () => ({ body: [box(2, 7, 14, 14)], parts: [line(P(4, 4.5 + e), P(12, 4.5 + e)), line(P(6, 2 + e), P(10, 2 + e))] }));
def("page", () => ({ body: [pageBody()], parts: [pageFold()] }));
def("doc", () => ({ body: [pageBody()], parts: [pageFold(), line(P(PAGE.x0 + 2.25, 8 + e), P(PAGE.x1 - 2.25, 8 + e)), line(P(PAGE.x0 + 2.25, 10.5 + e), P(PAGE.x1 - 3.5, 10.5 + e))] }));
def("folder", () => ({ body: [poly(folderPts(), folderRadii)] }));
def("folder-plus", () => {
  const c = 11 + e, h = 2.5, pl = [line(P(c, c - h), P(c, c + h)), line(P(c - h, c), P(c + h, c))];
  const dist = (p) => Math.min(segDist(p, P(c, c - h), P(c, c + h)), segDist(p, P(c - h, c), P(c + h, c)));
  return { parts: [...cut([poly(folderPts(), folderRadii)], dist, GAP + SW), ...pl] };
});
def("layout", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(2 + e, 6 + e), P(14 - e, 6 + e))] }));
def("overview", () => ({ body: [box(2, 2, 7, 7, 1), box(9, 2, 14, 7, 1), box(2, 9, 7, 14, 1), box(9, 9, 14, 14, 1)] }));
def("grid", () => ({ // 2 × 2 (таблиця 3 × 3 на 1× злипалась у пляму): роль «dashboard» у зʼєднаннях
  body: [box(2, 2, 14, 14)], parts: [line(P(8, 2 + e), P(8, 14 - e)), line(P(2 + e, 8), P(14 - e, 8))] }));
def("flow", () => {
  const L = P(4.25, 8), A = P(11.75, 4), B = P(11.75, 12), r = 2.25 - e;
  const edge = (from, to) => { const u = unit(sub(to, from)); return line(add(from, u, r), add(to, u, -r)); };
  return { body: [circ(...L, r), circ(...A, r), circ(...B, r)], parts: [edge(L, A), edge(L, B)] };
});
def("panel", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(6 + e, 3 + e), P(6 + e, 13 - e))] }));
def("layers", () => ({ body: [poly([P(8, 3), P(14 - e, 6), P(8, 9), P(2 + e, 6)], RS)], parts: [poly([P(2 + e, 9.25), P(8, 12.25), P(14 - e, 9.25)], [0, RS, 0], false)] }));

/* ── Ширина перегляду ── */
def("desktop", () => ({ body: [box(2, 2, 14, 11)], parts: [line(P(C0, 11 - e), P(C0, 14 - e)), line(P(5.125, 14 - e), P(10.125, 14 - e))] }));
def("tablet", () => ({ body: [box(3, 2, 13, 14)], parts: [line(P(7.25, 10 + e), P(8.75, 10 + e))] }));
def("mobile", () => ({ body: [box(4, 2, 12, 14, 2.5)], parts: [line(P(7.5, 10 + e), P(8.5, 10 + e))] }));

/* ── Коментарі й агент ── */
def("comment", () => ({ body: [bubble()] }));
def("ask", () => ({ body: [bubble()], solid: [circ(8, 8, 1.75)] }));
def("agent", () => ({ body: [box(2, 2, 14, 14, 4.5)], solid: [circ(8, 8, 1.6)] }));
def("bot", () => ({ body: [box(2, 5, 14, 14)], parts: [line(P(8, 5 + e), P(8, 2 + e))], solid: [circ(5.75, 9.5, 1), circ(10.25, 9.5, 1)] }));
def("team", () => ({
  body: [ring(6, 5, 2.5)],
  parts: [new Path().M(P(2 + e, 14 - e)).L(P(2 + e, 12.25)).A(P(5.25, 12.25), 2.625, -Math.PI / 2, true).L(P(6.75, 9.625)).A(P(6.75, 12.25), 2.625, 0, true).L(P(9.375, 14 - e)),
    new Path().M(P(10.25, 2.95)).A(P(11, 5), 2.18, Math.PI * 0.62, true),
    new Path().M(P(11.75, 9.625)).A(P(11.75, 12.25), 1.625, 0, true).L(P(13.375, 14 - e))],
}));
def("element", () => ({ body: [box(2, 2, 14, 14, 2.5)] }));
def("text", () => ({ parts: [line(P(3.25, 3 + e), P(12, 3 + e)), line(P(C0, 3 + e), P(C0, 13 - e)), line(P(5.625, 13 - e), P(9.625, 13 - e))] }));
def("area", () => {
  const a = 3.5, lo = 2 + e, hi = 14 - e;
  return { parts: [line(P(lo, lo + a), P(lo, lo), P(lo + a, lo)), line(P(hi - a, lo), P(hi, lo), P(hi, lo + a)), line(P(hi, hi - a), P(hi, hi), P(hi - a, hi)), line(P(lo + a, hi), P(lo, hi), P(lo, hi - a))] };
});
def("freeze", () => {
  const parts = [], c = P(8, 8), r = 6 - e;
  for (const deg of [-90, -30, 30]) {
    const u = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
    for (const s of [1, -1]) parts.push(line(add(c, u, s * 1.75), add(c, u, s * r))); // шість променів, центр відкритий
    for (const s of [1, -1]) { const tip = add(c, u, s * (r - 1.1)); const back = [-u[0] * s, -u[1] * s];
      parts.push(line(add(tip, rot(-55, [0, 0])(back), 1.3), tip, add(tip, rot(55, [0, 0])(back), 1.3))); }
  }
  return { parts };
});
def("hand", () => {
  // три пальці й великий: проміжки 1.75 тримаються на 12 px (чотири пальці лишали 1.0 і злипались на 1×)
  const xs = [6 + e, 9 + e, 12 + e], tops = [3.25, 2 + e, 3.75];
  const fingers = xs.map((x, i) => line(P(x, tops[i]), P(x, 8.5)));
  const palm = new Path().M(P(12 + e, 8.5)).L(P(12 + e, 10.5)).A(P(9.75, 10.5), 2.875, Math.PI / 2, true).L(P(8.25, 14 - e))
    .A(P(8.25, 10.875), 2.5, Math.PI * 0.75, true).L(P(2 + e + 0.25, 9));
  return { parts: [...fingers, palm] };
});
def("inspect", () => ({ body: [circ(8, 8, 2.5)], parts: [line(P(8, 1 + e), P(8, 3)), line(P(8, 13), P(8, 15 - e)), line(P(1 + e, 8), P(3, 8)), line(P(13, 8), P(15 - e, 8))] }));
def("eye", () => ({ body: [eyeBody()], parts: [circ(8, 8, 1.875)] }));
def("eye-off", () => {
  const a = P(2.5, 2.5), b = P(13.5, 13.5);
  return { parts: [...cut([eyeBody(), circ(8, 8, 1.875)], (p) => segDist(p, a, b), GAP + SW), line(a, b)] };
});
def("sort", () => ({ parts: [line(P(4 + e, 2 + e), P(4 + e, 14 - e)), head(P(4 + e, 14 - e), [0, 1], 2.75), line(P(11 + e, 14 - e), P(11 + e, 2 + e)), head(P(11 + e, 2 + e), [0, -1], 2.75)] }));
def("clock", () => ({ body: [ring(8, 8, 6.5)], parts: [line(P(8, 4.5), P(8, 8), P(10.5, 9.5))] }));

/* ── Дії ── */
def("plus", () => ({ parts: [line(P(C0, C0 - 4.5), P(C0, C0 + 4.5)), line(P(C0 - 4.5, C0), P(C0 + 4.5, C0))] }));
def("x", () => ({ parts: [line(P(4.25, 4.25), P(11.75, 11.75)), line(P(11.75, 4.25), P(4.25, 11.75))] }));
def("check", () => ({ parts: [line(P(2.75, 8.5), P(6.25, 12), P(13.25, 4.5))] }));
def("pencil", () => {
  const f = rot(-45, [0, 0]), at = (x, y) => add(P(3.6, 12.4), f([x, y])); // вісь від вістря (0,0) вгору-вправо
  const w = 1.75;
  return { body: [poly([at(0, 0), at(3, -w), at(12.2, -w), at(12.2, w), at(3, w)], [0.25, RS, RS, RS, RS])], parts: [line(at(9.4, -w), at(9.4, w))] };
});
def("copy", () => ({ body: [box(5, 5, 14, 14)], parts: [poly([P(11 - e, 5 + e), P(11 - e, 2 + e), P(2 + e, 2 + e), P(2 + e, 11 - e), P(5 + e, 11 - e)], [0, R, R, R, 0], false)] }));
def("trash", () => ({
  body: [poly([P(4, 4 + e), P(4.75, 14 - e), P(11.25, 14 - e), P(12, 4 + e)], [0, RS, RS, 0])],
  parts: [line(P(2 + e, 4 + e), P(14 - e, 4 + e)), poly([P(6, 4 + e), P(6, 2 + e), P(10, 2 + e), P(10, 4 + e)], [0, RS, RS, 0], false)],
}));
const circArrow = () => { // дуга майже по колу за годинниковою, голівка в кінці
  const c = P(8, 8), r = 6 - e, endA = -Math.PI * 0.52;
  const arc = new Path().M(onCircle(c, r, -Math.PI * 0.28)).A(c, r, endA + 2 * Math.PI, true);
  return { parts: [arc, head(onCircle(c, r, endA), unit([-Math.sin(endA), Math.cos(endA)]), 2.75)] };
};
def("refresh", () => circArrow());
def("revert", () => ({ parts: circArrow().parts.map((p) => p.map(mirrorX)) }));
def("undo", () => ({ parts: [new Path().M(P(3.25, 5 + e)).L(P(10, 5 + e)).A(P(10, 9.25), 3.625, Math.PI / 2, true).L(P(7, 12 + e + 0.25)), head(P(3.25, 5 + e), [-1, 0], 2.75)] }));
def("redo", () => ({ parts: I.undo().parts.map((p) => p.map(mirrorX)) }));
def("download", () => ({ parts: [line(P(C0, 2 + e), P(C0, 10)), head(P(C0, 10), [0, 1], 3.25), poly([P(2 + e, 10.5), P(2 + e, 14 - e), P(14 - e, 14 - e), P(14 - e, 10.5)], [0, R, R, 0], false)] }));
def("external", () => ({ parts: [poly([P(6.5, 4 + e), P(2 + e, 4 + e), P(2 + e, 14 - e), P(12 - e, 14 - e), P(12 - e, 9.5)], [0, R, R, R, 0], false), line(P(7.25, 8.75), P(14 - e, 2 + e)), line(P(9, 2 + e), P(14 - e, 2 + e), P(14 - e, 7))] }));
def("link", () => ({ parts: [
  new Path().M(P(6.75, 4.75)).L(P(5, 4.75)).A(P(5, 8), 3.25, Math.PI / 2, false).L(P(6.75, 11.25)),
  new Path().M(P(9.25, 4.75)).L(P(11, 4.75)).A(P(11, 8), 3.25, Math.PI / 2, true).L(P(9.25, 11.25)),
  line(P(5.75, 8), P(10.25, 8))] }));
def("search", () => { const R0 = 5 - e, c = 7, q = Math.SQRT1_2, end = 14 - e * q; return { body: [circ(c, c, R0)], parts: [line(P(c + R0 * q, c + R0 * q), P(end, end))] }; });
def("camera", () => ({
  body: [poly([P(2 + e, 13 + e), P(2 + e, 4.375), P(5, 4.375), P(6, 2.625), P(10, 2.625), P(11, 4.375), P(14 - e, 4.375), P(14 - e, 13 + e)], [R, R, RS, RS, RS, RS, R, R])],
  parts: [circ(8, 8.875, 2.5 - e)],
}));
def("stop", () => ({ solid: [fillBox(5, 5, 11, 11, 1.5)] }));
def("lock", () => ({ body: [box(3, 7, 13, 14)], parts: [new Path().M(P(5.375, 7 + e)).L(P(5.375, 5.25)).A(P(8, 5.25), 2.625, 0, true).L(P(10.625, 7 + e))] }));
def("clean", () => {
  const lo = 2 + e, hi = 14 - e, a = 3.75;
  return { parts: [poly([P(lo, lo + a), P(lo, lo), P(lo + a, lo)], [0, R, 0], false), poly([P(hi - a, lo), P(hi, lo), P(hi, lo + a)], [0, R, 0], false),
    poly([P(hi, hi - a), P(hi, hi), P(hi - a, hi)], [0, R, 0], false), poly([P(lo + a, hi), P(lo, hi), P(lo, hi - a)], [0, R, 0], false)] };
});
def("sliders", () => {
  const k = 1.5, y1 = 4.5, y2 = 11.5;
  return { body: [circ(10, y1, k), circ(6, y2, k)], parts: [line(P(2 + e, y1), P(10 - k, y1)), line(P(10 + k, y1), P(14 - e, y1)), line(P(2 + e, y2), P(6 - k, y2)), line(P(6 + k, y2), P(14 - e, y2))] };
});
def("gear", () => { // шість зубців: вісім на 1× зливались
  const Ro = 6.5 - e, Ri = Ro - 1.75, N = 6, wo = 0.85, wi = 1.25, pts = [];
  for (let i = 0; i < N; i += 1) {
    const a = (i / N) * 2 * Math.PI - Math.PI / 2, ao = wo / Ro, ai = wi / Ri;
    for (const [rad, an] of [[Ri, a - ai], [Ro, a - ao], [Ro, a + ao], [Ri, a + ai]]) pts.push([8 + rad * Math.cos(an), 8 + rad * Math.sin(an)]);
  }
  return { body: [poly(pts, RS)], holes: [circ(8, 8, 2)] };
});
def("flow-edit", () => ({ body: [box(2, 2, 8, 6, 1), box(8, 10, 14, 14, 1)], parts: [poly([P(5, 6 - e), P(5, 12), P(8 + e, 12)], [0, R, 0], false)] }));

/* ── Сигнали й налаштування ── */
def("warn", () => ({ body: [poly([P(8, 2.25), P(14.25, 13 + e), P(1.75, 13 + e)], 1.25)], parts: [line(P(8, 6.5), P(8, 9.25))], solid: [circ(8, 11.4, 0.8)] }));
def("help", () => ({ body: [ring(8, 8, 6.5)], parts: [new Path().M(P(6.1, 6.4)).C(P(6.1, 4.1), P(9.9, 4.1), P(9.9, 6.4)).C(P(9.9, 7.7), P(8, 7.75), P(8, 9.1))], solid: [circ(8, 11.1, 0.8)] }));
def("bug", () => ({
  body: [box(4, 5, 12, 14, 4 - e)],
  parts: [new Path().M(P(5.75, 5 + e)).A(P(8, 5 + e), 2.25, 0, true), line(P(8, 8.25), P(8, 14 - e)),
    line(P(4 + e, 9), P(2 + e, 9)), line(P(12 - e, 9), P(14 - e, 9)), line(P(4.35, 12), P(2 + e, 13.25)), line(P(11.65, 12), P(14 - e, 13.25))],
}));
def("code", () => ({ parts: [line(P(5.25, 4.5), P(2 + e, 8), P(5.25, 11.5)), line(P(10.75, 4.5), P(14 - e, 8), P(10.75, 11.5)), line(P(9.25, 3.25), P(6.75, 12.75))] }));
def("palette", () => ({
  body: [new Path().M(P(8, 1.875)).C(P(4.6, 1.875), P(1.875, 4.6), P(1.875, 8)).C(P(1.875, 11.4), P(4.6, 14.125), P(8, 14.125))
    .C(P(8.9, 14.125), P(9.5, 13.5), P(9.5, 12.7)).C(P(9.5, 11.9), P(8.9, 11.6), P(8.9, 10.9)).C(P(8.9, 10.1), P(9.6, 9.5), P(10.4, 9.5))
    .L(P(11.6, 9.5)).C(P(13, 9.5), P(14.125, 8.4), P(14.125, 7)).C(P(14.125, 4.1), P(11.4, 1.875), P(8, 1.875)).Z()],
  solid: [circ(5, 8.25, 0.9), circ(6.25, 5.25, 0.9), circ(9.5, 4.75, 0.9)],
}));
def("keyboard", () => ({ body: [box(2, 4, 14, 12)], solid: [4.75, 6.92, 9.08, 11.25].map((x) => circ(x, 6.75, 0.7)), parts: [line(P(5.5, 9.4), P(10.5, 9.4))] }));
def("language", () => ({ body: [ring(8, 8, 6.5)], parts: [ // глобус, не літера: літера не перекладається
  new Path().M(P(8, 2.125)).C(P(4.6, 4.6), P(4.6, 11.4), P(8, 13.875)), new Path().M(P(8, 2.125)).C(P(11.4, 4.6), P(11.4, 11.4), P(8, 13.875)),
  line(P(2.125, 8), P(13.875, 8))] }));
def("puzzle", () => ({ body: [new Path().M(P(2 + e, 11.375)).L(P(2 + e, 6.625)).A(P(4.625, 6.625), 2, -Math.PI / 2, true).L(P(5.5, 4 + e))
  .A(P(7, 4 + e), 1.5, 0, true).L(P(9.375, 4 + e)).A(P(9.375, 6.625), 2, 0, true).L(P(12 - e, 7.5)).A(P(12 - e, 9), 1.5, Math.PI / 2, true)
  .L(P(12 - e, 11.375)).A(P(9.375, 11.375), 2, Math.PI / 2, true).L(P(4.625, 14 - e)).A(P(4.625, 11.375), 2, Math.PI, true).Z()] }));
def("cloud", () => ({ body: [new Path().M(P(4.75, 12.375)).C(P(3.1, 12.375), P(1.875, 11.1), P(1.875, 9.6)).C(P(1.875, 8.1), P(3, 6.95), P(4.45, 6.85))
  .C(P(5, 4.8), P(6.7, 3.5), P(8.7, 3.5)).C(P(11.1, 3.5), P(13, 5.3), P(13.15, 7.6)).C(P(13.95, 8.1), P(14.125, 8.9), P(14.125, 9.75))
  .C(P(14.125, 11.2), P(13, 12.375), P(11.5, 12.375)).Z()] }));
def("dot", () => ({ solid: [circ(8, 8, 3)] }));

/* ── Стрілки ── */
const chevron = (deg) => ({ parts: [line(P(6.25, 4), P(10.25, 8), P(6.25, 12)).map(rot(deg))] });
def("chevron-right", () => chevron(0)); def("chevron-down", () => chevron(90)); def("chevron-left", () => chevron(180));
const arrow = (deg) => ({ parts: [line(P(2 + e, C0), P(14 - e, C0)).map(rot(deg, [C0, C0])), head(P(14 - e, C0), [1, 0], 4.25).map(rot(deg, [C0, C0]))] });
def("arrow-right", () => arrow(0)); def("arrow-down", () => arrow(90)); def("arrow-up", () => arrow(-90));
def("arrow-diagonal", () => ({ parts: [line(P(3.5, 12.5), P(12.5, 3.5)), line(P(6.25, 3.5), P(12.5, 3.5), P(12.5, 9.75))] }));
def("dots", () => ({ solid: [circ(3.5, 8, 1.25), circ(8, 8, 1.25), circ(12.5, 8, 1.25)] }));

/* ── Типи вузлів флоу й анатомія ── */
def("select", () => ({ body: [poly([P(3.5, 2.25), P(12.5, 8.6), P(8.6, 9.4), P(10.9, 13.25), P(9.25, 14.15), P(7, 10.25), P(4, 12.9)], [0.6, 0.75, RS, RS, RS, RS, 0.75])] }));
def("screen", () => ({ body: [box(2, 3, 14, 13)], parts: [line(P(2 + e, 6 + e), P(14 - e, 6 + e)), line(P(5, 9.5), P(9, 9.5))] }));
def("decision", () => ({ body: [poly([P(8, 1.75), P(14.25, 8), P(8, 14.25), P(1.75, 8)], 1.25)] }));
def("transition", () => ({ parts: [poly([P(2 + e, 12 + e), P(6 + e, 12 + e), P(6 + e, 4 + e), P(13 - e, 4 + e)], [0, RS, RS, 0], false), head(P(13 - e, 4 + e), [1, 0], 2.75)] }));
def("state", () => {
  const dc = P(12, 4), dr = 2; // модифікатор-крапка вгорі праворуч
  return { parts: cut([box(2, 3, 14, 13)], (p) => len(sub(p, dc)) - dr, GAP + e), solid: [circ(...dc, dr)] };
});
def("start", () => ({ solid: [circ(8, 8, 4.25)] }));
def("end", () => ({ body: [ring(8, 8, 6.25)], solid: [circ(8, 8, 2.5)] }));
def("subflow", () => ({ body: [box(1, 4, 15, 12)], parts: [line(P(4.5, 4 + e), P(4.5, 12 - e)), line(P(11.5, 4 + e), P(11.5, 12 - e))] }));
def("loose", () => {
  const o = box(1, 4, 15, 12), cx = 15 - e, cy = 4 + e; // рамка розірвана у верхньому правому куті
  return { parts: cut([o], (p) => Math.max(Math.abs(p[0] - cx), Math.abs(p[1] - cy)), 2.75) };
});
def("data", () => {
  const rx = 6 - e, ry = 2, cx = 8, top = 3.75, bot = 12.25;
  const ell = new Path().M(P(cx + rx, top)).C(P(cx + rx, top - ry * 1.33), P(cx - rx, top - ry * 1.33), P(cx - rx, top)).C(P(cx - rx, top + ry * 1.33), P(cx + rx, top + ry * 1.33), P(cx + rx, top)).Z();
  const side = new Path().M(P(cx - rx, top)).L(P(cx - rx, bot)).C(P(cx - rx, bot + ry * 1.33), P(cx + rx, bot + ry * 1.33), P(cx + rx, bot)).L(P(cx + rx, top));
  const mid = new Path().M(P(cx - rx, 8)).C(P(cx - rx, 8 + ry * 1.33), P(cx + rx, 8 + ry * 1.33), P(cx + rx, 8));
  return { body: [ell], parts: [side, mid] };
});
def("input", () => ({ body: [box(1, 4.5, 15, 11.5)], parts: [line(P(4.5, 6.75), P(4.5, 9.25))] }));
def("exit", () => ({ parts: [poly([P(6.5, 2 + e), P(2 + e, 2 + e), P(2 + e, 14 - e), P(6.5, 14 - e)], [0, R, R, 0], false), line(P(6.5, C0), P(14 - e, C0)), head(P(14 - e, C0), [1, 0], 2.75)] }));

/* ── Інспектор ── */
const padding = (deg) => ({ body: [box(2, 3, 14, 13).map(rot(deg))], parts: [line(P(5.25, 6), P(5.25, 10)).map(rot(deg)), line(P(10.75, 6), P(10.75, 10)).map(rot(deg))] });
def("padding-x", () => padding(0)); def("padding-y", () => padding(90));
const margin = (deg) => ({ body: [box(5, 4, 11, 12, 1).map(rot(deg))], parts: [line(P(2 + e, 2 + e), P(2 + e, 14 - e)).map(rot(deg)), line(P(14 - e, 2 + e), P(14 - e, 14 - e)).map(rot(deg))] });
def("margin-x", () => margin(0)); def("margin-y", () => margin(90));
def("radius", () => ({ parts: [new Path().M(P(3 + e, 14 - e)).L(P(3 + e, 9)).A(P(9, 9), 9 - 3 - e, -Math.PI / 2, true).L(P(14 - e, 3 + e))] }));
def("stroke-width", () => ({ parts: [line(P(2 + e, 4.5), P(14 - e, 4.5))], solid: [fillBox(2, 8.75, 14, 12.25, 1.75)] }));
def("line-height", () => ({ parts: [line(P(2 + e, 2 + e), P(14 - e, 2 + e)), line(P(2 + e, 14 - e), P(14 - e, 14 - e)), line(P(C0, 5.25), P(C0, 10.75)), head(P(C0, 5.25), [0, -1], 2), head(P(C0, 10.75), [0, 1], 2)] }));
def("letter-spacing", () => ({ parts: [line(P(2 + e, 2 + e), P(2 + e, 14 - e)), line(P(14 - e, 2 + e), P(14 - e, 14 - e)), line(P(5.25, C0), P(10.75, C0)), head(P(5.25, C0), [-1, 0], 2), head(P(10.75, C0), [1, 0], 2)] }));
def("ruler", () => ({ body: [box(1, 4, 15, 12)], parts: [line(P(4.5, 4 + e), P(4.5, 6.75)), line(P(8, 4 + e), P(8, 8.25)), line(P(11.5, 4 + e), P(11.5, 6.75))] }));
def("sides", () => { const lo = 2 + e, hi = 14 - e, s = 4.5, t = 11.5; return { parts: [line(P(s, lo), P(t, lo)), line(P(hi, s), P(hi, t)), line(P(t, hi), P(s, hi)), line(P(lo, t), P(lo, s))] }; });

/* ───── Вихід ───── */
/** Вміст однієї іконки: тіло (без `fill` — його фарбує CSS-заливка вибраного стану), лінії (`fill="none"`), суцільне (без обведення). */
const toInner = (g) => {
  const body = (g.body ?? []).map((p, i) => `<path d="${p.d()}${i === 0 && g.holes ? g.holes.map((h) => h.d()).join("") : ""}"${g.holes && i === 0 ? ' fill-rule="evenodd"' : ""}/>`).join("");
  const parts = (g.parts ?? []).map((p) => `<path d="${p.d()}" fill="none"/>`).join("");
  const solid = (g.solid ?? []).map((p) => `<path d="${p.d()}" fill="currentColor" stroke="none"/>`).join("");
  return body + parts + solid;
};
/** Обʼєкт набору → вміст його SVG (сітка 16, лінія SW). */
export const SET = Object.fromEntries(Object.keys(I).map((name) => [name, toInner(I[name]())]));
/** Кореневі атрибути кожної іконки набору (без `fill`: «без заливки» дає зовнішній `<svg>`). */
export const ROOT = `viewBox="0 0 16 16" stroke="currentColor" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round"`;

/**
 * Імена ядра → обʼєкт набору. Імʼя — API: його кличе код (`ico('…')`, `KIND_ICON`, `ROLE_ICONS`…) і маніфести модулів
 * (`docs/modules/authoring.md`: «назва з набору ядра, невідома відхиляється») — тому жодне з імен до 02.12.2026 не зникає,
 * навіть без виклику в коді: `globe` малює глобус мови, `pin` — бульбашку коментаря (наш пін), `ruler` — лінійку.
 * Порядок — порядок блоку `ICONS` у `app/icons.js`.
 */
export const APP_NAMES = {
  task: "task", iter: "iteration", page: "page", folder: "folder", folderplus: "folder-plus", state: "state", layout: "layout",
  overview: "overview", grid: "grid", flow: "flow", desktop: "desktop", tablet: "tablet", mobile: "mobile", inspect: "inspect",
  clean: "clean", ruler: "ruler", sliders: "sliders", pin: "comment", ask: "ask", comment: "comment", cloud: "cloud", up: "arrow-up",
  down: "arrow-down", download: "download", ext: "external", link: "link", plus: "plus", dots: "dots", chevdown: "chevron-down",
  chevright: "chevron-right", chevleft: "chevron-left", camera: "camera", refresh: "refresh", stop: "stop", lock: "lock", warn: "warn",
  check: "check", x: "x", bug: "bug", gear: "gear", search: "search", help: "help", panel: "panel", pencil: "pencil", copy: "copy",
  trash: "trash", eye: "eye", dot: "dot", globe: "language", figma: null, element: "element", text: "text", layers: "layers",
  area: "area", freeze: "freeze", lang: "language", palette: "palette", keyboard: "keyboard", puzzle: "puzzle", code: "code",
  doc: "doc", agent: "agent", undo: "undo", redo: "redo", clock: "clock", flowedit: "flow-edit", revert: "revert", fxselect: "select",
  fxscreen: "screen", fxdecision: "decision", fxtransition: "transition", hand: "hand", kstart: "start", kend: "end", ksub: "subflow",
  kloose: "loose", andata: "data", aninput: "input", ango: "arrow-right", anexit: "exit",
  padx: "padding-x", pady: "padding-y", marx: "margin-x", mary: "margin-y", radius: "radius", strokew: "stroke-width",
  lineh: "line-height", letters: "letter-spacing", sides: "sides",
};
/** Марки — не іконки набору: лишаються своїм малюнком дослівно (офіційне лого не перемальовуємо). */
export const APP_MARKS = {
  figma: `<symbol id="i-figma" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 3H9a3 3 0 0 0 0 6h3zM12 3h3a3 3 0 0 1 0 6h-3zM12 9H9a3 3 0 0 0 0 6h3z"/>
  <circle cx="15" cy="12" r="3"/><path d="M12 15H9a3 3 0 1 0 3 3z"/></symbol>`,
};
/** Імена коментатора → обʼєкт набору. Марка агента (`agent`) — не іконка: лишається в `comment-layer.js`. */
export const COMMENTER_NAMES = {
  search: "search", x: "x", eye: "eye", eyeOff: "eye-off", sort: "sort", clock: "clock", edit: "pencil", check: "check", trash: "trash",
  reopen: "revert", plus: "plus", comment: "comment", element: "element", text: "text", multi: "layers", area: "area",
  arrow: "arrow-diagonal", freeze: "freeze", bot: "bot", team: "team",
};

/** Блок `export const ICONS = { … };` для `app/icons.js`: одне імʼя — один рядок (на нього дивиться `core_icons` у deai_modules.py). */
export function appBlock() {
  const rows = Object.entries(APP_NAMES).map(([name, obj]) => (obj === null
    ? `  ${name}: \`${APP_MARKS[name]}\`,`
    : `  ${name}: \`<symbol id="i-${name}" ${ROOT}>${SET[obj]}</symbol>\`,`));
  return `export const ICONS = {\n${rows.join("\n")}\n};\n`;
}
/** `app/icons.js` з блоком `ICONS`, замінений на згенерований (решта файлу — рукописна). */
export function spliceApp(text) {
  const a = text.indexOf("export const ICONS = {\n"), b = text.indexOf("\n};\n", a);
  if (a < 0 || b < 0) throw new Error("icons: в app/icons.js немає блоку `export const ICONS = { … };`");
  return text.slice(0, a) + appBlock() + text.slice(b + 4);
}
/** Увесь `commenter/src/icons.js`. */
export function commenterModule() {
  const rows = Object.entries(COMMENTER_NAMES).map(([name, obj]) => `  ${name}: '${SET[obj]}',`);
  return "// Згенеровано `node bin/icons.mjs` з набору іконок Deai (ICONS.md, bin/icons-set.mjs) — руками не правити:\n"
    + "// tests/icons-set.test.mjs звіряє файл із генератором.\n"
    + `export const ICON_ATTRS = '${ROOT} fill="none"';\n`
    + `export const ICONS = {\n${rows.join("\n")}\n};\n`;
}
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4180`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add bin/icons-set.mjs tests/icons-set.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(icons): набір B · Fine — геометрія 84 обʼєктів і імена ядра й коментатора (bin/icons-set.mjs)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- bin/icons-set.mjs tests/icons-set.test.mjs
  ```

- [ ] **Крок 6: свідок.**
  ```bash
  sed -i '' 's/^export const SW = 1.25;$/export const SW = 1.5;/' bin/icons-set.mjs && node --test tests/icons-set.test.mjs 2>&1 | grep -E '^# fail'; git checkout -- bin/icons-set.mjs && node --test tests/icons-set.test.mjs 2>&1 | grep -E '^# fail'
  ```
  → `# fail 1`, потім `# fail 0`.

## Завдання 2: `app/icons.js` на наборі

**Файли:**
- Створити: `bin/icons.mjs`
- Змінити: `app/icons.js` (шапка, `ico`, `icoInline`; блок `ICONS` — генератором), `tests/icons-set.test.mjs`, `tests/icons.test.mjs`, `tests/icons-kinds.test.mjs`
- Еталони: `tests/island.test.mjs`, `tests/task-menu.test.mjs`, `tests/_comments-view-golden.json`, `tests/fixtures/legacy-golden/bar-*.html`, `tests/comments-view-default.test.mjs`, `tests/insp-panel-default.test.mjs`, `tests/trust-view.test.mjs`, `tests/flow-tree.test.mjs`

- [ ] **Крок 1: тести.** У `tests/icons-set.test.mjs` (звірка файлу з генератором):

<!-- replace: tests/icons-set.test.mjs -->
Знайти:
```js
    assert.ok(m[2].includes(`id="i-${m[1]}"`), m[1]);
  }
});
```
Замінити на:
```js
    assert.ok(m[2].includes(`id="i-${m[1]}"`), m[1]);
  }
});

test("app/icons.js: блок ICONS — рівно те, що малює генератор (node bin/icons.mjs)", async () => {
  const { readFileSync } = await import("node:fs");
  const { spliceApp } = await import("../bin/icons-set.mjs");
  const text = readFileSync(new URL("../app/icons.js", import.meta.url), "utf8");
  assert.equal(spliceApp(text), text, "розійшовся з набором — node bin/icons.mjs");
});
```

У `tests/icons.test.mjs`:

<!-- replace: tests/icons.test.mjs -->
Знайти:
```js

test("ico() з невідомим імʼям кидає, а не малює порожнечу", () => {
```
Замінити на:
```js

test("ico(): «без заливки» — атрибутом на зовнішньому <svg>, symbol заливки не несе", () => {
  assert.match(ico("page"), /^<svg [^>]*fill="none"/);
  assert.ok(!/<symbol[^>]* fill=/.test(ICONS.page), "fill на symbol не дасть CSS-заливці вибраного стану дійти до тіла");
});

test("ico() з невідомим імʼям кидає, а не малює порожнечу", () => {
```

У `tests/icons-kinds.test.mjs` (старі перевірки сітки 24 і форм «Старт» / «Фініш» — на правила набору):

<!-- replace: tests/icons-kinds.test.mjs -->
Знайти:
```js
import { ICONS, KIND_ICON, ico, icoInline } from "../app/icons.js";
```
Замінити на:
```js
import { ICONS, KIND_ICON, ico, icoInline } from "../app/icons.js";
import { SET } from "../bin/icons-set.mjs";
```

<!-- replace: tests/icons-kinds.test.mjs -->
Знайти:
```js
test("нові символи — сітка 24, stroke 1.7, round", () => {
  for (const n of ["kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"]) {
    assert.match(ICONS[n], /viewBox="0 0 24 24"/, n);
    assert.match(ICONS[n], /stroke-width="1.7"/, n);
```
Замінити на:
```js
test("символи типів і анатомії — набір B: сітка 16, лінія 1.25, round", () => {
  for (const n of ["kstart", "kend", "ksub", "kloose", "andata", "aninput", "ango", "anexit"]) {
    assert.match(ICONS[n], /viewBox="0 0 16 16"/, n);
    assert.match(ICONS[n], /stroke-width="1\.25"/, n);
```

<!-- replace: tests/icons-kinds.test.mjs -->
Знайти:
```js
  assert.match(s, /^<svg [^>]*viewBox="0 0 24 24"/);
  assert.ok(!s.includes("<use") && !s.includes("symbol") && !s.includes('id="'));
  assert.match(s, /M6\.5 5\.5v13/);
  assert.throws(() => icoInline("нема"), /icons/);
});
test("icoInline переносить кореневі атрибути символу (заливка «⋯» не губиться)", () => {
  assert.match(icoInline("dots", 15), /<svg [^>]*fill="currentColor"[^>]*stroke="none"/);
  assert.match(icoInline("ksub"), /fill="none"[^>]*stroke="currentColor"[^>]*stroke-width="1.7"/);
});
test("ico() лишається <use>", () => assert.match(ico("ksub"), /<use href="#i-ksub"\/>/));

test("UI-icons 1B: Старт — заливна крапка, Фініш — «бичаче око»; різні на 14 px", () => {
  assert.match(ICONS.kstart, /<circle [^>]*r="6\.5"[^>]*fill="currentColor"/);
  assert.ok(!/<rect/.test(ICONS.kstart), "Старт без капсули");
  assert.equal((ICONS.kend.match(/<circle/g) || []).length, 2, "Фініш: кільце + крапка");
  assert.match(ICONS.kend, /<circle [^>]*r="4"[^>]*fill="currentColor"/);
  assert.ok(!/<rect/.test(ICONS.kend), "Фініш без капсули");
```
Замінити на:
```js
  assert.match(s, /^<svg [^>]*viewBox="0 0 16 16"/);
  assert.ok(!s.includes("<use") && !s.includes("symbol") && !s.includes('id="'));
  assert.ok(s.includes(SET.subflow), "вміст — обʼєкт набору subflow");
  assert.throws(() => icoInline("нема"), /icons/);
});
test("icoInline переносить кореневі атрибути символу і сам ставить «без заливки» (крапки «⋯» лишаються суцільними)", () => {
  assert.match(icoInline("dots", 15), /<path [^>]*fill="currentColor" stroke="none"/);
  assert.match(icoInline("ksub"), /^<svg [^>]*stroke="currentColor"[^>]*stroke-width="1\.25"[^>]*fill="none"/);
  assert.match(icoInline("figma"), /^<svg [^>]*fill="none"[^>]*stroke-width="1\.7"/, "марка несе свій fill — другого не додаємо");
  assert.equal((icoInline("figma").match(/ fill="none"/g) || []).length, 1);
});
test("ico() лишається <use>", () => assert.match(ico("ksub"), /<use href="#i-ksub"\/>/));

test("UI-icons 1B: Старт — суцільний диск, Фініш — «бичаче око»; різні на 14 px", () => {
  const solid = (s) => (s.match(/fill="currentColor" stroke="none"/g) || []).length;
  assert.equal((ICONS.kstart.match(/<path/g) || []).length, 1, "Старт — одна форма");
  assert.equal(solid(ICONS.kstart), 1, "Старт — суцільний");
  assert.equal((ICONS.kend.match(/<path/g) || []).length, 2, "Фініш: кільце + крапка");
  assert.equal(solid(ICONS.kend), 1, "Фініш: крапка суцільна, кільце — тіло");
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 6`:
  - `icons-kinds`: «символи типів і анатомії — набір B…», «icoInline вставляє вміст символу…», «icoInline переносить кореневі атрибути символу…», «UI-icons 1B…»;
  - `icons-set`: «app/icons.js: блок ICONS — рівно те, що малює генератор…»;
  - `icons`: «ico(): «без заливки» — атрибутом на зовнішньому <svg>…».

- [ ] **Крок 3: генератор.** Створити `bin/icons.mjs`:

<!-- file: bin/icons.mjs -->
```js
#!/usr/bin/env node
/**
 * Генератор іконок: набір із `bin/icons-set.mjs` → блок `ICONS` в `app/icons.js`.
 *
 *   node bin/icons.mjs           переписати файл
 *   node bin/icons.mjs --check   лише звірити: код 1 і перелік файлів, що розійшлися з набором
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { spliceApp } from "./icons-set.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const APP = path.join(ROOT, "app", "icons.js");
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };

const want = [[APP, spliceApp(read(APP))]];
const stale = want.filter(([f, text]) => read(f) !== text).map(([f]) => path.relative(ROOT, f));
if (process.argv.includes("--check")) {
  if (stale.length) { console.log(`розійшлися з набором: ${stale.join(", ")} — node bin/icons.mjs`); process.exit(1); }
  console.log("іконки збігаються з набором");
} else {
  for (const [f, text] of want) writeFileSync(f, text);
  console.log(stale.length ? `переписано: ${stale.join(", ")}` : "без змін");
}
```

- [ ] **Крок 4: рукописна частина `app/icons.js`** — шапка, `ico`, `icoInline`:

<!-- replace: app/icons.js -->
Знайти:
```js
 * Один SVG-набір іконок замість того, що досі жило в смузі інструмента:
 * `＋ ⊞ ▢ ◎ ⇢ ▦ ⋯ 🔗 📄 📁 ☁ ● ↑ ⚠ ‹ ›` — емодзі, геометричні гліфи,
 * типографські стрілки й юнікод-каретки впереміш. Кожен новий контрол
 * приносив свій знак, бо однаковий вибір ніхто не фіксував — тепер це
 * фіксовано тут: 16px, stroke-width 1.7, currentColor, круглі закінчення.
 * Форми не намальовані наново — витягнуті скриптом (Task 6 Step 3) із
 * затвердженого прототипу `docs/proto/shell.html`, секція «ОДИН НАБІР ІКОН».
 *
 * `ICONS` — мапа імʼя → розмітка `<symbol>`, зібрані разом у рядок `SPRITE`
 * (один `<svg><defs>` на всю сторінку, Task 7 вставляє його в `index.html`).
 * `ico(name)` малює `<use>` на потрібний symbol.
```
Замінити на:
```js
 * Один SVG-набір іконок оболонки — стиль B · Fine: сітка 16, лінія 1.25, круглі закінчення, currentColor (правила й
 * рішення — `ICONS.md` у корені). Блок `ICONS` нижче ЗГЕНЕРОВАНО з геометрії `bin/icons-set.mjs` командою
 * `node bin/icons.mjs` — руками не правити: `tests/icons-set.test.mjs` звіряє файл із генератором. Нова іконка —
 * обʼєкт у `bin/icons-set.mjs` і імʼя в `APP_NAMES`, далі генератор.
 *
 * `ICONS` — мапа імʼя → розмітка `<symbol>`, зібрані разом у рядок `SPRITE`
 * (один `<svg><defs>` на всю сторінку; `app.js` вставляє його в `#sprite`).
 * `ico(name)` малює `<use>` на потрібний symbol. Імена — API: їх кличуть код і маніфести модулів
 * (`docs/modules/authoring.md`), тому імена до набору B лишились — `APP_NAMES` веде кожне до обʼєкта набору.
 *
 * Symbol не несе `fill`: «без заливки» стоїть атрибутом на зовнішньому `<svg>` (`ico`, `icoInline`), а атрибут
 * поступається CSS — правило вибраного стану в `ds.css` фарбує тіло іконки, лінії й суцільні крапки лишаються як є.
```

<!-- replace: app/icons.js -->
Знайти:
```js
  return `<svg class="${cls}" width="${size}" height="${size}" aria-hidden="true"`
```
Замінити на:
```js
  return `<svg class="${cls}" width="${size}" height="${size}" fill="none" aria-hidden="true"`
```

<!-- replace: app/icons.js -->
Знайти:
```js
 *  Кореневі атрибути символу (`fill`, `stroke…`) переносяться як є — у «⋯» (`dots`) заливка `currentColor`, і без цього він зник би. */
```
Замінити на:
```js
 *  Кореневі атрибути символу (`stroke…`) переносяться як є; «без заливки» додається, якщо symbol не несе свого `fill` (несе лише марка). */
```

<!-- replace: app/icons.js -->
Знайти:
```js
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="${vb}"${rest} aria-hidden="true">${m[2]}</svg>`;
```
Замінити на:
```js
  const fill = / fill="/.test(rest) ? "" : ' fill="none"';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="${vb}"${rest}${fill} aria-hidden="true">${m[2]}</svg>`;
```

- [ ] **Крок 5: блок `ICONS`.**
  ```bash
  node bin/icons.mjs && node bin/icons.mjs --check
  ```
  → `переписано: app/icons.js`, потім `іконки збігаються з набором`. Тести іконок:
  ```bash
  node --test tests/icons-set.test.mjs tests/icons.test.mjs tests/icons-kinds.test.mjs tests/icons-parity.test.mjs 2>&1 | grep -E '^# (pass|fail)'
  ```
  → `# fail 0`.

- [ ] **Крок 6: еталони червоні — за задумом.** Юніт-прогін → `# fail 24`. Розмітка змінилась лише в іконках:
  - `comments-view-default` — 6 тестів «типова розмітка не змінилась…»;
  - `comments-view-replies` — «ЕТАЛОН: без нових полів st…»;
  - `flow-tree` — «P8: роздільник крихт…»;
  - `insp-panel-default` — 5 тестів «типова панель / оболонка панелі не змінилась…»;
  - `island` — 4 тести (типова розмітка без `tools` і три превʼю з `tools`);
  - `legacy-golden` — 5 тестів «ЛІГА: розмітка смуги…»;
  - `task-menu` — «золотий: без дій модулів…»;
  - `trust-view` — «без tools/actions розмітка побайтово та сама…».

  Інших падінь нема.

- [ ] **Крок 7: еталони-рядки.** У дослівних еталонах розмітка `ico()` лише отримує `fill="none"`:
  ```bash
  sed -i '' -e 's/ aria-hidden="true"><use / fill="none" aria-hidden="true"><use /g' -e 's/ aria-hidden=\\"true\\"><use / fill=\\"none\\" aria-hidden=\\"true\\"><use /g' tests/island.test.mjs tests/task-menu.test.mjs tests/_comments-view-golden.json
  UPDATE_GOLDEN=1 node --test tests/legacy-golden.test.mjs > /dev/null
  ```
  Перевірка, що різниця — лише цей атрибут:
  ```bash
  python3 - <<'EOF'
  import collections, subprocess
  d = subprocess.run(["git", "diff", "-U0", "--", "tests/island.test.mjs", "tests/task-menu.test.mjs", "tests/_comments-view-golden.json", "tests/fixtures/legacy-golden"], capture_output=True, text=True, check=True).stdout
  was, now = collections.Counter(), collections.Counter()
  for l in d.splitlines():
      if l[:3] in ("---", "+++"): continue
      if l[:1] == "-": was[l[1:]] += 1
      elif l[:1] == "+": now[l[1:].replace(' fill="none" aria-hidden="true"><use ', ' aria-hidden="true"><use ').replace(' fill=\\"none\\" aria-hidden=\\"true\\"><use ', ' aria-hidden=\\"true\\"><use ')] += 1
  print(sum(was.values()), "рядків; різниця лише fill=none:", was == now)
  EOF
  ```
  → `104 рядків; різниця лише fill=none: True`.

- [ ] **Крок 8: хеші й регексп.** Хеші трьох еталонів міняються лише через іконки. Це доведено під час збирання плану: розмітку всіх входів кожного еталона знято до і після змін і порівняно, звівши кожен `<svg class="ico" …>…</svg>` до `<svg/>`. Іконок до і після однаково (`comments-view-default` 75, `insp-panel-default` 92, `trust-view` 4), решта байт у байт.

  У `tests/comments-view-default.test.mjs`:

<!-- replace: tests/comments-view-default.test.mjs -->
Знайти:
```js
  "dual:false, усе розгорнуто": "1d1a6f7eb1386d7c2cc40cae575359ec29a1ac281fafddc7e04f1aebc47d131a",
  "dual:true, усе розгорнуто": "54f871f257b7db2922511431121f5002d8c81630f722f4c7de57f2ddd8b44232",
  "dual:true, фільтр project": "14188b21ecd5a9c50c952f42d90d03d2e109f4db2281825c2387295c4f4f7487",
  "питання «Видалити» на відкритому": "87a72f7a77df8056e54759626b37f2a42ddce0fe5e3fb02f45428b41418eed36",
  "редагування відкритого": "8c31efedac5f2b5027d9424300a381ae73583e0caa1754257f0e26f3ab4701b8",
  "згорнуті розділи": "d53d7bf1f0953f5c0b8ede34fcadabe1f9173ef24f6cc6be8ab7eba5e260e4a6",
```
Замінити на:
```js
  "dual:false, усе розгорнуто": "4443ed66b5243595d50477977c36c022a73eef4116f5609e120da8c0f836af93",
  "dual:true, усе розгорнуто": "364703fba32e1cbc0b9dbd1ce03907d37e6116c08cabc8cb0945a04487a38ce6",
  "dual:true, фільтр project": "ba48cd5c75830b77a20781d2a64a16948fa1d3b2bb2d092838d54c80810c402f",
  "питання «Видалити» на відкритому": "7fe73cdc45040abc66c643414a9579d5d29c53269498217a767d7a684a9c8c36",
  "редагування відкритого": "4f58890c03ecd25eae9a4fcf2b889404dce0a247103831811339e2fff065bbf1",
  "згорнуті розділи": "94dd71341ce4aa88113b13eab8379b73b0c8e911786306aa040e01fd20327d50",
```

У `tests/insp-panel-default.test.mjs`:

<!-- replace: tests/insp-panel-default.test.mjs -->
Знайти:
```js
  "panel:min": "8bfffd587b6e93482d319651138b76699610486807e6e27d1fcbae2d550d8a8b",
  "panel:grid": "9549821faa560af7bcdde31fbb94b180fab79a0a38bca6e5f1a8b1eddf3336cb",
  "panel:sides": "f55871367eed1289b123a6ddfde5564ad55e0d534d12cb9c96d52b2b8d3c2f4f",
  "panel:nofill": "77ab0e3ebc654b13e199e374305249ef594bdcb15dd99dfa997f44c570e4f8e5",
  "panel:mixed": "4cebb1ba4b84e3308a153bb7f0b37a3a6da21ad6935e8a9e04903e4693e56375",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "f2e99419709205bb93e2133154d7b3dae2f6ba9fe6fb8f977958711c4bb88590",
  "inspect:nomodel": "66410e0a0640e42f48b58df6dfaf58552273c8a51d80d727c30e65dd324f7281",
```
Замінити на:
```js
  "panel:min": "1eb998600ab9081c9eeabc91704c71959b3fb5b6f5cb8b1ec8fb79ae53d26474",
  "panel:grid": "9549821faa560af7bcdde31fbb94b180fab79a0a38bca6e5f1a8b1eddf3336cb",
  "panel:sides": "f55871367eed1289b123a6ddfde5564ad55e0d534d12cb9c96d52b2b8d3c2f4f",
  "panel:nofill": "f08bc5397f694525322cb5d882e5657df9c73929a06528ba70b1acfe2f6b3661",
  "panel:mixed": "0755d06e5ff027e7fa24eec38a2c1b934c548c78dc9d8a4ee74f69b702857557",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "ae9b07a3de5c33a6586a8faad01e5398e9e2ecb6608a7de2b049b9d0a3eb20ae",
  "inspect:nomodel": "5a1efc55f005f8fcd5adc7d990e617616b3783d5508708a68017470d88860d6c",
```

У `tests/trust-view.test.mjs`:

<!-- replace: tests/trust-view.test.mjs -->
Знайти:
```js
  assert.equal(sha(trustDialogHTML(base())), "0e2daee73bb94252449c3430f194b391a6a32bd617e5791ad20c4b030a83480b");
  assert.equal(sha(trustDialogHTML(base({ state: "changed", record: true }))), "f68f403e42d6cdb133a0df8c40afab098b5255bd35a05987b9c3a56a67bd1a5b");
  assert.equal(sha(trustDialogHTML(base({ state: "refused", refused: { code: "x", detail: "d" } }))), "fcc9a5c9996bee509bdd9d181327f983772edaf22460a637e8f3fde92ce6d81d");
  const empty = trustDialogHTML(base({ tools: [], actions: [] }));
  assert.equal(sha(empty), "0e2daee73bb94252449c3430f194b391a6a32bd617e5791ad20c4b030a83480b");
```
Замінити на:
```js
  assert.equal(sha(trustDialogHTML(base())), "4f45177a96d8797f554bb6175a7fb3c57bd7102398608eb67ff0815f068cd328");
  assert.equal(sha(trustDialogHTML(base({ state: "changed", record: true }))), "49f46dd3d1ceabb1d24caf5b40c652c53429145ff755a409d05ca5859c143491");
  assert.equal(sha(trustDialogHTML(base({ state: "refused", refused: { code: "x", detail: "d" } }))), "cf5a4d628a0bdb22f0eb703f8df5cfbcc47ffd8331796121fea6ae322756080b");
  const empty = trustDialogHTML(base({ tools: [], actions: [] }));
  assert.equal(sha(empty), "4f45177a96d8797f554bb6175a7fb3c57bd7102398608eb67ff0815f068cd328");
```

У `tests/flow-tree.test.mjs` (роздільник крихт — шеврон набору, сітка 16):

<!-- replace: tests/flow-tree.test.mjs -->
Знайти:
```js
  assert.match(h, /<span class="ft-sep" aria-hidden="true"><svg [^>]*viewBox="0 0 24 24"/);
```
Замінити на:
```js
  assert.match(h, /<span class="ft-sep" aria-hidden="true"><svg [^>]*viewBox="0 0 16 16"/);
```

- [ ] **Крок 9: зелений.** Юніт-прогін → `# pass 4182`, `# fail 0`.

- [ ] **Крок 10: коміт.**
  ```bash
  git add bin/icons.mjs app/icons.js tests/icons-set.test.mjs tests/icons.test.mjs tests/icons-kinds.test.mjs tests/island.test.mjs tests/task-menu.test.mjs tests/_comments-view-golden.json tests/fixtures/legacy-golden tests/comments-view-default.test.mjs tests/insp-panel-default.test.mjs tests/trust-view.test.mjs tests/flow-tree.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(icons): app/icons.js на наборі B — блок ICONS з генератора, усі імена лишились; ico/icoInline пишуть fill=none на зовнішньому svg; еталони розмітки — лише іконки" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- bin/icons.mjs app/icons.js tests/icons-set.test.mjs tests/icons.test.mjs tests/icons-kinds.test.mjs tests/island.test.mjs tests/task-menu.test.mjs tests/_comments-view-golden.json tests/fixtures/legacy-golden tests/comments-view-default.test.mjs tests/insp-panel-default.test.mjs tests/trust-view.test.mjs tests/flow-tree.test.mjs
  ```

- [ ] **Крок 11: свідок.**
  ```bash
  sed -i '' 's/<symbol id="i-task" viewBox="0 0 16 16"/<symbol id="i-task" viewBox="0 0 24 24"/' app/icons.js && node bin/icons.mjs --check; git checkout -- app/icons.js && node bin/icons.mjs --check
  ```
  → `розійшлися з набором: app/icons.js — node bin/icons.mjs`, потім `іконки збігаються з набором`.

## Завдання 3: інспектор і дерево флоу — з набору ядра

**Файли:**
- Змінити: `app/insp-panel.js`, `app/flow-tree.js`, `tests/insp-panel.test.mjs`, `tests/flow-tree.test.mjs`, `tests/insp-panel-default.test.mjs`

- [ ] **Крок 1: тести.** У `tests/insp-panel.test.mjs`:

<!-- replace: tests/insp-panel.test.mjs -->
Знайти:
```js
import { panelHTML } from "../app/insp-panel.js";
import { COLOR, F, FULL_MODEL, MIN_MODEL } from "./_insp-fixtures.mjs";
```
Замінити на:
```js
import { panelHTML } from "../app/insp-panel.js";
import { ico } from "../app/icons.js";
import { COLOR, F, FULL_MODEL, MIN_MODEL } from "./_insp-fixtures.mjs";
```

<!-- replace: tests/insp-panel.test.mjs -->
Знайти:
```js
  assert.doesNotMatch(fieldOf(W({ delta: 0 })), /data-delta/);
});
```
Замінити на:
```js
  assert.doesNotMatch(fieldOf(W({ delta: 0 })), /data-delta/);
});

test("підписи-іконки полів — набір ядра (ico, 13 px), без власних SVG на сітці 24", () => {
  const h = panelHTML(FULL_MODEL());
  for (const n of ["padx", "pady", "marx", "mary", "radius", "strokew", "lineh", "letters", "sides", "ango", "down"]) {
    assert.ok(h.includes(ico(n, 13)), `немає ${n}`);
  }
  assert.doesNotMatch(h, /viewBox="0 0 24 24"/);
});
```

У `tests/flow-tree.test.mjs`:

<!-- replace: tests/flow-tree.test.mjs -->
Знайти:
```js
import test from "node:test";
import { readFlows, LOOSE_ID } from "../app/flow-model.js";
```
Замінити на:
```js
import test from "node:test";
import { readFileSync } from "node:fs";
import { readFlows, LOOSE_ID } from "../app/flow-model.js";
```

<!-- replace: tests/flow-tree.test.mjs -->
Знайти:
```js
  assert.ok(rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false }).includes(icoInline(KIND_ICON.flow, 14)));
});
```
Замінити на:
```js
  assert.ok(rowHTML({ id: "a", title: "A", depth: 0, hasKids: false, open: true, steps: 1 }, { sel: false, hover: false }).includes(icoInline(KIND_ICON.flow, 14)));
});

test("шеврон, «⋯» і «+» дерева — набір ядра (icoInline): шеврон 14, як у рядку ДС; «⋯» 14; «+» 12", () => {
  const h = rowHTML({ id: "a", title: "A", depth: 0, hasKids: true, open: true, steps: 1 }, { sel: false, hover: false, more: true });
  assert.ok(h.includes(icoInline("chevright", 14)), "шеврон");
  assert.ok(h.includes(icoInline("dots", 14)), "«⋯»");
  const src = readFileSync(new URL("../app/flow-tree.js", import.meta.url), "utf8");
  assert.match(src, /^const PLUS = icoInline\("plus", 12\);$/m, "«+» нового флоу");
  assert.doesNotMatch(src, /viewBox="0 0 1[024] 1[024]"/, "власних SVG у дереві не лишилось");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 2`: «підписи-іконки полів — набір ядра…» (`insp-panel`) і «шеврон, «⋯» і «+» дерева — набір ядра…» (`flow-tree`).

- [ ] **Крок 3: інспектор.** У `app/insp-panel.js`:

<!-- replace: app/insp-panel.js -->
Знайти:
```js
const SVG = (d) => `<svg class="ico" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"`
  + ` stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/* Підписи полів-іконок (з затвердженого прототипу). */
const GLYPH = {
  padX: SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7.5 8.5v7M16.5 8.5v7"/>'),
  padY: SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8.5 8h7M8.5 16h7"/>'),
  marX: SVG('<rect x="7.5" y="6" width="9" height="12" rx="1.5"/><path d="M3 4v16M21 4v16"/>'),
  marY: SVG('<rect x="6" y="7.5" width="12" height="9" rx="1.5"/><path d="M4 3h16M4 21h16"/>'),
  radius: SVG('<path d="M5 20V11a6 6 0 0 1 6-6h8"/>'),
  strokeW: SVG('<path d="M4 7h16"/><path d="M4 15h16" stroke-width="3.5"/>'),
  lh: SVG('<path d="M4 4h16M4 20h16M12 8v8M9.5 10.5 12 8l2.5 2.5M9.5 13.5 12 16l2.5-2.5"/>'),
  ls: SVG('<path d="M5 5v14M19 5v14M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5"/>'),
  sides: SVG('<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3"/>'),
};
const ARROW = {
  row: SVG('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  column: SVG('<path d="M12 4v15M6 13l6 6 6-6"/>'),
};
```
Замінити на:
```js
/* Підписи полів-іконки — набір ядра (`icons.js`, ICONS.md), 13 px. */
const GLYPH = {
  padX: ico("padx", 13), padY: ico("pady", 13), marX: ico("marx", 13), marY: ico("mary", 13), radius: ico("radius", 13),
  strokeW: ico("strokew", 13), lh: ico("lineh", 13), ls: ico("letters", 13), sides: ico("sides", 13),
};
const ARROW = { row: ico("ango", 13), column: ico("down", 13) };
```

- [ ] **Крок 4: дерево.** У `app/flow-tree.js`:

<!-- replace: app/flow-tree.js -->
Знайти:
```js
const CHEV = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3.5 2l3 3-3 3"/></svg>';
const DOTS = '<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="11" cy="7" r="1.2"/></svg>';
const PLUS = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 2v8M2 6h8"/></svg>';
```
Замінити на:
```js
const CHEV = icoInline("chevright", 14);   // як у рядку ДС (ds-row)
const DOTS = icoInline("dots", 14);
const PLUS = icoInline("plus", 12);
```

- [ ] **Крок 5: еталон інспектора.** Юніт-прогін → `# fail 8`, усі — «типова панель / оболонка панелі не змінилась…» в `insp-panel-default` (хешів сім). Знову лише іконки: доведено так само, як у кроці 2.8, — 92 іконки, решта байт у байт. Нові хеші:

<!-- replace: tests/insp-panel-default.test.mjs -->
Знайти:
```js
  "panel:full": "5adabbea13470ea2c9dfe966bfcee9cc401db0899395353a9b97b0ba2dfd22eb",
  "panel:min": "1eb998600ab9081c9eeabc91704c71959b3fb5b6f5cb8b1ec8fb79ae53d26474",
  "panel:grid": "9549821faa560af7bcdde31fbb94b180fab79a0a38bca6e5f1a8b1eddf3336cb",
  "panel:sides": "f55871367eed1289b123a6ddfde5564ad55e0d534d12cb9c96d52b2b8d3c2f4f",
  "panel:nofill": "f08bc5397f694525322cb5d882e5657df9c73929a06528ba70b1acfe2f6b3661",
  "panel:mixed": "0755d06e5ff027e7fa24eec38a2c1b934c548c78dc9d8a4ee74f69b702857557",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "ae9b07a3de5c33a6586a8faad01e5398e9e2ecb6608a7de2b049b9d0a3eb20ae",
```
Замінити на:
```js
  "panel:full": "39bc5242ec805d1a6caf6cea25741acf81f33a5e25a2c4a9df1dd8db092ab6b2",
  "panel:min": "9c2cf82840513db7208e84001dd77f5d0a1c7769a07822fe3297000f3087b594",
  "panel:grid": "386e0678fbcee672fd56ce713af987b27bbc587593f69e536ee038bd3ceda702",
  "panel:sides": "151f458ba318012ed7734d6240d2bbfee58f7d0b66e35f1a8f0a7934c68fd5f7",
  "panel:nofill": "3f378b1e4b7b28482f3e781a78fe3ec1d0a616e4a38d9e2636d3a2965f5f4177",
  "panel:mixed": "8d760b2aa0bc5234a8071ce40f69aae91eeb68e15c3ba390f4f96efcc0210c04",
  "panel:null": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "inspect:full": "d9bfd6669419038362050b21eaf8183d90608c387baa5bc561db3b034a022b85",
```

- [ ] **Крок 6: зелений.** Юніт-прогін → `# pass 4184`, `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add app/insp-panel.js app/flow-tree.js tests/insp-panel.test.mjs tests/flow-tree.test.mjs tests/insp-panel-default.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(icons): інспектор і дерево флоу — іконки набору ядра (ico 13, icoInline); шеврон дерева 14, як у рядку ДС" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/insp-panel.js app/flow-tree.js tests/insp-panel.test.mjs tests/flow-tree.test.mjs tests/insp-panel-default.test.mjs
  ```

- [ ] **Крок 8: свідок.**
  ```bash
  sed -i '' 's/^const CHEV = icoInline("chevright", 14);/const CHEV = icoInline("chevright", 10);/' app/flow-tree.js && node --test tests/flow-tree.test.mjs 2>&1 | grep -E '^# fail'; git checkout -- app/flow-tree.js && node --test tests/flow-tree.test.mjs 2>&1 | grep -E '^# fail'
  ```
  → `# fail 1`, потім `# fail 0`.

## Завдання 4: коментатор — копія набору

**Файли:**
- Змінити: `bin/icons.mjs`, `commenter/src/comment-layer.js`, `tests/icons-set.test.mjs`
- Згенерувати: `commenter/src/icons.js`
- Перезібрати: `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`

- [ ] **Крок 1: тест.** У `tests/icons-set.test.mjs`:

<!-- replace: tests/icons-set.test.mjs -->
Знайти:
```js
  assert.equal(spliceApp(text), text, "розійшовся з набором — node bin/icons.mjs");
});
```
Замінити на:
```js
  assert.equal(spliceApp(text), text, "розійшовся з набором — node bin/icons.mjs");
});

test("коментатор: commenter/src/icons.js — рівно те, що малює генератор; свій малюнок у comment-layer — лише марка агента", async () => {
  const { readFileSync } = await import("node:fs");
  const { commenterModule } = await import("../bin/icons-set.mjs");
  const read = (f) => readFileSync(new URL(`../commenter/src/${f}`, import.meta.url), "utf8");
  assert.equal(read("icons.js"), commenterModule(), "розійшовся з набором — node bin/icons.mjs");
  const src = read("comment-layer.js");
  assert.match(src, /^import \{ ICONS as SET_ICONS, ICON_ATTRS \} from '\.\/icons\.js';$/m);
  assert.match(src, /^ {2}const ICONS = \{ \.\.\.SET_ICONS, \.\.\.MARKS \};$/m);
  const marks = /^ {2}const MARKS = \{\n([\s\S]*?)\n {2}\};$/m.exec(src);
  assert.ok(marks, "блок MARKS");
  assert.deepEqual([...marks[1].matchAll(/^ {4}(\w+): '/gm)].map((m) => m[1]), ["agent"], "свій малюнок — лише марка агента");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 1`: «коментатор: commenter/src/icons.js — рівно те, що малює генератор…» (файлу ще нема).

- [ ] **Крок 3: генератор пише й копію коментатора.** У `bin/icons.mjs`:

<!-- replace: bin/icons.mjs -->
Знайти:
```js
 * Генератор іконок: набір із `bin/icons-set.mjs` → блок `ICONS` в `app/icons.js`.
 *
 *   node bin/icons.mjs           переписати файл
 *   node bin/icons.mjs --check   лише звірити: код 1 і перелік файлів, що розійшлися з набором
```
Замінити на:
```js
 * Генератор іконок: набір із `bin/icons-set.mjs` → блок `ICONS` в `app/icons.js` і копія коментатора `commenter/src/icons.js`.
 *
 *   node bin/icons.mjs           переписати обидва файли
 *   node bin/icons.mjs --check   лише звірити: код 1 і перелік файлів, що розійшлися з набором
 *
 * Після зміни копії коментатора — `npm --prefix commenter run build` (бандл і штамп; охоронець `tests/commenter-stamp.test.mjs`).
```

<!-- replace: bin/icons.mjs -->
Знайти:
```js
import { spliceApp } from "./icons-set.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const APP = path.join(ROOT, "app", "icons.js");
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };

const want = [[APP, spliceApp(read(APP))]];
```
Замінити на:
```js
import { commenterModule, spliceApp } from "./icons-set.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const APP = path.join(ROOT, "app", "icons.js"), COM = path.join(ROOT, "commenter", "src", "icons.js");
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };

const want = [[APP, spliceApp(read(APP))], [COM, commenterModule()]];
```

  ```bash
  node bin/icons.mjs
  ```
  → `переписано: commenter/src/icons.js`.

- [ ] **Крок 4: `comment-layer.js` бере іконки з копії.** У `commenter/src/comment-layer.js`:

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
import { buildContextBundle, iterationOf } from './context-bundle.js';
import { audiencesHTML, notifyAudience } from './audiences.js';
```
Замінити на:
```js
import { buildContextBundle, iterationOf } from './context-bundle.js';
import { ICONS as SET_ICONS, ICON_ATTRS } from './icons.js';
import { audiencesHTML, notifyAudience } from './audiences.js';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
  // Thin-line inline SVG icons (no external font/CDN). icon(name, size) → markup string.
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.15A10.8 10.8 0 0112 6c6.4 0 10 6 10 6a17.6 17.6 0 01-3.4 3.95M6.5 6.55A17.4 17.4 0 002 12s3.6 6.5 10 6.5a10.7 10.7 0 004.2-.85"/>',
    sort: '<path d="M7 4v14M4 15l3 3 3-3M17 20V6M14 9l3-3 3 3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 5l4 4"/>',
    check: '<path d="M4 12.5l5 5L20 6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    reopen: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6.6 3.5M4 4v3.5h3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    comment: '<path d="M21 12a8 8 0 01-11.5 7.2L4 20l1.2-4.3A8 8 0 1121 12z"/>',
    element: '<rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/>',
    text: '<path d="M5 6h14M12 6v12M9 19h6"/>',
    multi: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    area: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/>',
    arrow: '<path d="M7 17L17 7M17 7H9M17 7v8"/>',
    freeze: '<path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11"/><path d="M12 6.5l2.5-2M12 6.5L9.5 4.5M12 17.5l2.5 2M12 17.5l-2.5 2"/>',
    // For audience rows. Generic on purpose — a host picks one of these by
    // NAME; this widget must not learn what its channels mean.
    bot: '<path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2"/>',
    // Марка агента (рамка, око, «рука» під рамкою) — лише в шапці форми піна, коли хост задав адресата `local`.
    agent: '<rect x="3.5" y="3.5" width="17" height="13" rx="3.5"/><rect x="9" y="8" width="6" height="3.5" rx="1.75" fill="currentColor" stroke="none"/><path d="M6.5 20.5h5"/>'
      + '<path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    team: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/>'
      + '<path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>',
  };
```
Замінити на:
```js
  // Іконки — набір Deai: копія, згенерована з набору ядра (`./icons.js`, ICONS.md; сітка 16, лінія 1.25). Хост обирає
  // значок аудиторії (bot, team…) за ІМЕНЕМ — віджет не знає, що означають його канали. icon(name, size) → розмітка.
  // Марка агента — не іконка набору: свій малюнок на сітці 24 (MARK_ATTRS).
  const MARKS = {
    // Марка агента (рамка, око, «рука» під рамкою) — лише в шапці форми піна, коли хост задав адресата `local`.
    agent: '<rect x="3.5" y="3.5" width="17" height="13" rx="3.5"/><rect x="9" y="8" width="6" height="3.5" rx="1.75" fill="currentColor" stroke="none"/><path d="M6.5 20.5h5"/>'
      + '<path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
  };
  const ICONS = { ...SET_ICONS, ...MARKS };
  const MARK_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    return '<svg class="ic" width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[n] || '') + '</svg>';
```
Замінити на:
```js
    const attrs = Object.prototype.hasOwnProperty.call(MARKS, n) ? MARK_ATTRS : ICON_ATTRS;
    return '<svg class="ic" width="' + (s || 16) + '" height="' + (s || 16) + '" ' + attrs + '>' + (ICONS[n] || '') + '</svg>';
```

- [ ] **Крок 5: бандл** — лише з джерел цього дерева:
  ```bash
  (cd commenter && npm run build) && git status --short
  ```
  → `app/vendor зібрано, штамп записано`; змінені рівно `app/vendor/comment-layer.min.js`, `bin/icons.mjs`, `commenter/build-stamp.json`, `commenter/src/comment-layer.js`, `tests/icons-set.test.mjs`, новий `commenter/src/icons.js`.

  На базі збірки плану `shasum -a 256 app/vendor/comment-layer.min.js` починається з `cc006f63ff08e9fd`; на іншій базі — інше, і це нормально.

- [ ] **Крок 6: зелений.** Юніт-прогін → `# pass 4185`, `# fail 0`; серед зелених — `commenter-stamp`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add bin/icons.mjs commenter/src/icons.js commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/icons-set.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(icons): коментатор — іконки з копії набору (commenter/src/icons.js з генератора); марка агента лишається своїм малюнком" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- bin/icons.mjs commenter/src/icons.js commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/icons-set.test.mjs
  ```

- [ ] **Крок 8: свідок.**
  ```bash
  echo "// зайве" >> commenter/src/icons.js && node bin/icons.mjs --check; git checkout -- commenter/src/icons.js && node bin/icons.mjs --check
  ```
  → `розійшлися з набором: commenter/src/icons.js — node bin/icons.mjs`, потім `іконки збігаються з набором`.

## Завдання 5: вибраний стан іконки в ДС

**Файли:**
- Змінити: `app/ds.css`, `tests/icons-set.test.mjs`

- [ ] **Крок 1: тест.** У `tests/icons-set.test.mjs`:

<!-- replace: tests/icons-set.test.mjs -->
Знайти:
```js
  assert.deepEqual([...marks[1].matchAll(/^ {4}(\w+): '/gm)].map((m) => m[1]), ["agent"], "свій малюнок — лише марка агента");
});
```
Замінити на:
```js
  assert.deepEqual([...marks[1].matchAll(/^ {4}(\w+): '/gm)].map((m) => m[1]), ["agent"], "свій малюнок — лише марка агента");
});

test("ds.css: вибраний стан фарбує тіло іконки — рядок поточної сторінки, вибраний сегмент, натиснута кнопка", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  const rule = /^\.ds-row\[aria-current="page"\]>\.ico,\.ds-seg__item\[aria-checked="true"\]>\.ico,\.ds-btn\[aria-pressed="true"\]>\.ico\{(.*)\}$/m.exec(css);
  assert.ok(rule, "немає правила вибраного стану іконки");
  assert.equal(rule[1], "--_tint:22%;fill:color-mix(in oklch,currentColor var(--_tint),transparent)");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 1`: «ds.css: вибраний стан фарбує тіло іконки…».

- [ ] **Крок 3: правило.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-btn,.ds-field,.ds-seg,.ds-seg__item,.ds-badge,.ds-kbd,.ds-chip{box-sizing:border-box}
.ds-btn,.ds-field,.ds-seg,.ds-chip{font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
```
Замінити на:
```css
.ds-btn,.ds-field,.ds-seg,.ds-seg__item,.ds-badge,.ds-kbd,.ds-chip{box-sizing:border-box}
/* Вибраний стан іконки (ICONS.md): тіло тоне на --_tint кольору лінії; лінії й суцільні крапки — як були. Symbol набору
   не несе fill, а «без заливки» на зовнішньому <svg> — атрибут, тож це правило його перекриває. */
.ds-row[aria-current="page"]>.ico,.ds-seg__item[aria-checked="true"]>.ico,.ds-btn[aria-pressed="true"]>.ico{--_tint:22%;fill:color-mix(in oklch,currentColor var(--_tint),transparent)}
.ds-btn,.ds-field,.ds-seg,.ds-chip{font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4186`, `# fail 0`; серед зелених — охоронець `ds-css` («app/ds.css дотримується правил»: 22 % — лише у визначенні приватної `--_tint`).

- [ ] **Крок 5: коміт.**
  ```bash
  git add app/ds.css tests/icons-set.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): вибраний стан іконки — тіло тоне на 22 % кольору лінії (рядок поточної сторінки, вибраний сегмент, натиснута кнопка)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds.css tests/icons-set.test.mjs
  ```

- [ ] **Крок 6: свідок.**
  ```bash
  sed -i '' 's/--_tint:22%;/--_tint:30%;/' app/ds.css && node --test tests/icons-set.test.mjs 2>&1 | grep -E '^# fail'; git checkout -- app/ds.css && node --test tests/icons-set.test.mjs 2>&1 | grep -E '^# fail'
  ```
  → `# fail 1`, потім `# fail 0`.

## Завдання 6: `ICONS.md`

**Файли:**
- Створити: `ICONS.md`

- [ ] **Крок 1: файл.** Створити `ICONS.md`:

<!-- file: ICONS.md -->
```
# ICONS.md — the Deai Canvas icon set

The rules every icon in Deai Canvas follows: the shell, the design system, the inspector, the flow tree and the commenter. A new icon is drawn by these rules. It is added as an object in `bin/icons-set.mjs` and given a name in `APP_NAMES` (or `COMMENTER_NAMES`). Then `node bin/icons.mjs` writes `app/icons.js` and `commenter/src/icons.js`, and `tests/icons-set.test.mjs` checks both files. The set has 84 objects and 91 drawings (8 of them rotated or mirrored from another).

## Origin

The owner asked on 25.11.2026 for one premium, consistent set in place of the four the app had grown. On 02.12.2026 they picked style **B · Fine** from three candidates drawn in a real piece of the shell. Each candidate value comes from the product:

- **Line:** the 400-weight stem of 13 px Deai Inter (1.14 px), the weight of tree labels.
- **Corners:** from the 32 px controls (6 px, 19 %).
- **Tone:** one tone, because the UI is flat with one tone and one accent.

## Rules (viewBox units; one unit = one display px at 16)

- **Canvas.** `0 0 16 16`.
  - Outer edges of keyshapes sit on whole pixels, so a line's centreline sits at edge + 0.625.
  - Straight lines that stand alone (shafts, stems, bars) sit on k + 0.625, so one edge lands on a whole pixel at 1×. `C0 = 7.625` is their centre line.
- **Live area.**
  - Squares are 12 (outer 2…14).
  - Wide shapes are 12 × 10 (folder: 2…14 × 3…13).
  - Tall shapes are 10 × 12 (page: 3…13 × 2…14).
  - Wide flat objects (flow frames, ruler) are 14 × 8 (1…15 × 4…12).
  - Circles are optically larger. A ring has an outer diameter of 13. The search ring is 10, plus the handle to the corner.
- **Weight.** 1.25, the same on every icon.
- **Ends and corners.**
  - Caps and joins are round.
  - Corner radius on the centreline is 2 on containers and 0.75 on small turns (tab steps, folds, teeth).
  - A corner never takes more than half its shorter side.
- **Line quality.** Exact geometry, with no wobble.
- **Tone.** One tone, `currentColor` only.
- **Body.**
  - The object's outline is one closed path with no `fill` attribute, so a CSS `fill` on the icon tints it.
  - Open lines set `fill="none"`.
  - Holes in a body are a second subpath with `fill-rule="evenodd"`.
- **Solid parts.** Dots, the stop square and the start disc set `fill="currentColor" stroke="none"`. They are drawn by their exact edges, not by a centreline.
- **Selected state.** `fill: color-mix(in oklch, currentColor 22%, transparent)` on the icon, so the body tints and lines and dots stay as they are. In `app/ds.css` the share is `--_tint`.
- **Negative space.** A gap is at least 1.33 (1 display px at 12 px), and 1.75 where there is room.
- **Detail.** At most three parts besides the body. No letters, except `text`, where the T is the convention.
- **Modifiers.** A modifier cuts a gap of 1.25 out of the base around it.
  - Plus: a 6 × 6 box in the bottom-right corner (9…15).
  - Slash: runs from top-left to bottom-right.
  - Dot: solid, radius 2, at (12, 4).
- **Overlap.** When one object sits behind another (copy, layers, iteration), the back object's lines stop short of the front one by the gap.
- **Signature.** The comment is the pin's bubble: round, with the bottom-left corner sharp (radius 0.75 there, 5 elsewhere). The glyph and the pin on the page are one shape.

## Pipeline

`bin/icons-set.mjs` is the source. It takes points, lines, arcs by centre and angle, and curves, and builds every icon from three kinds of path:

- `body`: closed and fillable;
- `parts`: open lines;
- `solid`: filled, with no stroke.

Modifier gaps come from `cut`: the base is sampled, points within the gap are dropped, and the rest are simplified back into lines (Ramer–Douglas–Peucker, ε 0.012). The module has no dependencies and writes nothing. `bin/icons.mjs` writes the files, and `bin/icons.mjs --check` only compares them.

## Sizes

Icons are shown at 16 (most), 14, 13 (inspector), 12, 15 (flow edit), 18 and 20. All are within 1.5× of 16, so one drawing at 16 serves every size and nothing has a second drawing. Gaps are tested at 12.

Changed with the set: the flow tree's chevron went from its own 10 px drawing to the set's chevron at 14. That is the size the design-system tree row uses, in the same 14 px box.

## Shared parts (centreline coordinates, e = 0.625)

- **Page.** `[[3+e,14−e],[3+e,2+e],[13−e−3.5,2+e],[13−e,2+e+3.5],[13−e,14−e]]`, radii `[R,R,RS,RS,R]`. The fold is `[[13−e−3.5,2+e],[13−e−3.5,2+e+3.5],[13−e,2+e+3.5]]`, open, with radius RS at the bend.
- **Folder.** `[[2+e,13−e],[2+e,3+e],[6.25,3+e],[7.75,5+e],[14−e,5+e],[14−e,13−e]]`, radii `[R,R,RS,RS,R,R]`.
- **Bubble.** A square 2…14 outer, radii `[5,5,5,0.75]` (top-left, top-right, bottom-right, bottom-left).
- **Eye.** Two quadratic curves from 1.625 to 14.375 on y 8, with control points at y 1.25 and 14.75. The pupil's centreline radius is 1.875.
- **Plus.** The crossing is on C0 and the arms are 4.5 long.
- **Arrow.** The shaft runs on C0 from 2 + e to 14 − e, with a head of 4.25 at ±45°. The other directions rotate it about `[C0, C0]`.

## Decisions

- **B over A and C (owner, 02.12.2026).** Known cost: on a 1× screen, a 1.25 line in `--ds-fg-3` on the dark panel goes soft. Keep 1.25 for every icon and don't thicken single icons. A heavier set is a rule change for the whole set.
- **Names are an API, so none of them disappears.**
  - Who uses them: code calls icons by name (`ico('…')`, `KIND_ICON`, `ROLE_ICONS`), and so do module manifests (`docs/modules/authoring.md`: an unknown name is refused).
  - Every name from before the set stays and points to an object: `iter` → iteration, `ango` → arrow-right, `globe` → language, `pin` → comment (our pin is the bubble), `redo` → undo mirrored.
  - New names follow the validator's pattern `[a-z][a-zA-Z0-9]*`.
- **Marks are not icons.** The Figma logo keeps its official drawing. The commenter's agent mark (frame, eye, hand) keeps its own drawing on a grid of 24. The set's `agent` is the shell's icon for the agent panel.
- **Grid is drawn as 2 × 2.** It is the connections' "dashboard" role. A 3 × 3 table was a blot at 1×.
- **Ruler is drawn even with no caller in the app,** because the name is API.
- **Symbols carry no `fill`.** "No fill" is an attribute on the outer `<svg>` that `ico()` and `icoInline()` write.
  - Why: a `fill` on the symbol would stop the selected-state CSS from reaching the body. A presentation attribute on the outer `<svg>` gives way to that CSS.
  - Why not one CSS rule: it would miss pages without `ds.css`, such as the preview shell and SVG exports of flows.
- **The tint uses `color-mix`, not `fill-opacity`.** `fill-opacity` is inherited, so it would fade the solid dots too (ask, agent, bot, warn, help, keyboard, end, dot, stroke-width).
- **Fixes after the first full sheet.**
  - Gear has 6 teeth (8 turned to mush at 1×).
  - Hand has three fingers and a thumb (four left gaps of 1.0).
  - Freeze has an open centre and short ticks.
  - Stop is a 6 × 6 solid.
  - Iteration is a stack of versions (two equal cards read as copy).
  - Language is a globe (a letter doesn't translate).
- **Flow kinds.**
  - `screen`: a frame with a header and one content line.
  - `state`: a frame with the dot modifier.
  - `loose`: a frame broken at its top-right corner.
  - `data`: a cylinder.
  - `start`: a solid disc.
  - `end`: a ring with a dot.
  - Dashes were dropped: they break up at 16 px. Because the cut opens the outline, `state` and `loose` have no body and don't tint.
- **One set everywhere.** The inspector's and the flow tree's own drawings went into the set. The commenter keeps its own copy (it imports nothing from the app), generated from the set and checked by a test.

## Neighbors

Render a new icon beside `folder`, `search` and `comment`.
```

- [ ] **Крок 2: коміт.**
  ```bash
  git add ICONS.md && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs(icons): ICONS.md — правила набору B · Fine, генератор, рішення" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ICONS.md
  ```

## Завдання 7: живі тести й еталони вигляду

Усе тут — у слот, під замком, по одному файлу.

- [ ] **Крок 1: вітрина ДС — червоний.** Живий `ds-ref` (без `UPDATE_DS_REF`) → червоні «еталон space-1: …» і «еталон space-4: …» (знімки розділів з іконками змінились). Інших падінь нема.

- [ ] **Крок 2: перезняти еталон вітрини.** Як звичайний живий тест, але з `UPDATE_DS_REF=1` перед `node`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" UPDATE_DS_REF=1 node --import ./tests/live/_env.mjs --test tests/live/ds-ref.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  Потім той самий тест без `UPDATE_DS_REF` → зелений. Відкрийте змінені знімки `tests/_ds-ref/*.png` і подивіться очима: змінились лише іконки; тіло тоноване лише в рядку поточної сторінки, вибраному сегменті й натиснутій кнопці.
  ```bash
  git add tests/_ds-ref && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон вітрини перезнято — набір іконок B і тон вибраного стану" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ref
  ```

- [ ] **Крок 3: еталон коментатора — червоний.** Живий `commenter-golden` → червоні чотири «золотий еталон: …» з повідомленням «тіньовий DOM «…» змінився» (`1-init`, `2-panel`, `3-element-compose`, `4-multi`).

- [ ] **Крок 4: перезняти.** Як звичайний живий тест, але з `DC_GOLDEN_WRITE=1` перед `node`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" DC_GOLDEN_WRITE=1 node --import ./tests/live/_env.mjs --test tests/live/commenter-golden.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  Потім `git status --short tests/fixtures/commenter-golden` → рівно чотири ` M`. Змінені рядки — лише іконки:
  ```bash
  git diff tests/fixtures/commenter-golden | grep '^[-+]' | grep -v '^[-+][-+]' | grep -v '<svg class="ic"'; echo "rc=$?"
  ```
  → `rc=1`. Той самий тест без `DC_GOLDEN_WRITE` → зелений.
  ```bash
  git add tests/fixtures/commenter-golden && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): еталон коментатора перезнято — іконки з копії набору B" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/commenter-golden
  ```

- [ ] **Крок 5: живі, що бачать іконки** (по одному) → без падінь:
  - оболонка: `shell`, `shell-bar`, `shell-palette`, `shell-panel`, `bar-narrow`, `bar-centre`;
  - дерево й флоу: `panel-tree`, `flow-2g1`;
  - превʼю: `ext-shell`;
  - інспектор: `inspector-panel`, `inspector-ds`, `shell-inspect`, `preview-inspector`;
  - вітрина: `ds-gallery`.

- [ ] **Крок 6: увесь набір.** `npm test` → без падінь. Python-набори — з тимчасовим `HOME`. Серед них `tests/test_modules.py`: валидатор маніфестів модулів читає імена з `app/icons.js` (`core_icons`).

- [ ] **Крок 7: звіт.** Контролеру Флоу й сесії Visual v2:
  - гілка й SHA (`HEAD` == гілка);
  - юніт і Python;
  - живі файли з числами;
  - два перезняті еталони (`_ds-ref`, `commenter-golden`) з SHA комітів;
  - SHA бандла коментатора.

---

## Поза планом

- **Перейменування викликів на імена обʼєктів** (`iter` → `iteration`…) — ні: імена — API модулів. Нові імена додаються, старі лишаються.
- **Тон вибраного стану в старій оболонці** (`styles.css`) — ні. Тонують лише компоненти ДС. Стара оболонка отримає його, коли перейде на ДС (міграція Visual v2).
- **Розділ «Іконки» у вітрині ДС** — ні. Набір перевіряють `tests/icons-set.test.mjs` і `node bin/icons.mjs --check`; вигляд стереже `ds-ref` через розділи, де іконки вже є.
- **Світла тема, другий малюнок для 12 px** — ні: усі розміри в межах 1.5× від 16. Відома ціна набору B: на 1× лінія 1.25 у `--ds-fg-3` мʼякша (`ICONS.md`, Decisions).
- **Анімована марка агента** (`agent-mark.js`) — не набір і не чіпається.

## Самоперевірка

- **Покриття рішення:**
  - набір і правила — завдання 1;
  - імена й заливка — 2;
  - інспектор і дерево — 3;
  - коментатор — 4;
  - вибраний стан — 5;
  - `ICONS.md` — 6;
  - живі еталони — 7.
- **Заглушок нема.** Кожен крок коду — блоком, кожна команда — з очікуваним виходом.
- **Імена й сигнатури звірено:**
  - `SET`, `ROOT`, `SW`, `APP_NAMES`, `APP_MARKS`, `COMMENTER_NAMES`, `appBlock`, `spliceApp`, `commenterModule` — визначено в завданні 1 і вжито в 2 і 4;
  - `ICONS`, `ICON_ATTRS` копії — в `comment-layer.js` (завдання 4);
  - `--_tint` — у тесті й правилі (завдання 5).

**Перевірка плану.**
- **Звідки блоки.** Блоки зібрано генератором із комітів перевіреної збірки над станом «int `dcecf07` + план A + план B». Проти версії `b15760c` (база «`20fadca` + палітра + план A + змодельоване посилання хвилі 4 + план B») жоден блок не змінився: змінились лише числа (у базі на 47 тестів більше), червоних еталонів на один менше (хвиля 4 прибрала тест старої пігулки «Агент» UI-07), рядків у доказі кроку 2.7 — 104 замість 105, і `sha256` бандла.
- **Побайтна звірка.** Витяг плану на чисту копію цієї бази звірено побайтно з перевіреною збіркою: 27 файлів, бандл `cc006f63ff08e9fd`.
- **Хеші.** Доказ кроку 2.8 повторено на цій базі: іконок до і після — 75, 92 і 4, решта байт у байт; нові хеші ті самі, що й у версії `b15760c`.
- **Набір.** `bin/icons-set.mjs` малює всі 91 файл побайтно так само, як прийнятий власником набір (рефи сесії, `set.json`).
- **Кроки.** Юніт-кроки пройдено по черзі, з числами вище. Живі (завдання 7) — у слот.
