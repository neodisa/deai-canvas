# Visual v2 — панель коментарів превʼю: рядки оболонки (варіант A) (план)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.


**Мета:** панель «Коментарі» опублікованого превʼю — ті самі рядки, що в «Коментарях» оболонки, «щоб працювало однаково всюди» (рішення власника 04.12.2026, варіант A). Права глядача — правило власника 20.11.2026 без змін. Клік по «Коментарях» одразу вмикає додавання (рішення власника 04.12.2026, завдання 5).

**Архітектура:**
- **Що їде в превʼю.** `SHELL_MODULES` везе `ds.css`, будівники ДС `ds-bubble.js` і `ds-reply.js` (з листами `ds-button.js`, `ds-tag.js`, `logo.js`) і новий спільний модуль `comments-rows.js`; обгортка превʼю вантажить `ds.css` між `tokens.css` і `styles.css`. Острівця ДС у превʼю нема.
- **Спільна поведінка рядків** — новий модуль `app/comments-rows.js` (`attachCommentRows`): Enter / Пробіл і ↑ / ↓ на рядку, Esc у пошуку, порожній пошук закривається, коли з нього йде фокус. Оболонка (`app.js`) переносить туди свої слухачі байт у байт за поведінкою; дії `cmtrow` і `cmtsearch` лишаються в кожного хоста свої.
- **Вигляд.** `commentsPanelHTML({ rows: true, preview: true, … })`: лише з `preview: true` рядки читають опції превʼю — усі коментарі (не лише командні), той самий фільтр прав, що в картках (`allowed`), «+» у шапці, `emptyKey`. Без `preview: true` вивід оболонки байт у байт той самий.
- **Панель превʼю** (`ext-comments.js`): рядки з номером-бульбашкою ДС (`rowPin`: `done` / `paper`), поле відповіді ДС під вибраним рядком, `cmtrow` (вибрати й показати пін; повторний — згорнути), `cmtsearch`, спільний модуль рядків.
- **Права.** Свій відкритий — «Змінити» й «Видалити»; свій ранньої ітерації — «Видалити»; чужий — без кнопок; «Закриті» — лише читати. Закрити, відкрити знову, доручити агенту, перенести — лише в Deai.
- **Відкриття панелі** (завдання 5). Клік по «Коментарях» чи C одразу вмикає додавання, «+» натиснутий; ще раз «+» — вимикає. Імені нема — діалог імені на першому відкритті: «Зберегти» вмикає додавання; «Скасувати» — панель лише читає, і до перезавантаження відкриття більше не питає. Замінює правило 20.11.2026 «імʼя — не на відкритті панелі».

**Стек:** ES-модулі без збирача, Python (`serve.py`), CSS, `node --test`, `unittest`, Playwright (chromium).

**Джерела рішення:**
- Спека пінів: розділи 5 і 5.1 (новий), 7, «Поза межами» (`docs/superpowers/specs/2026-12-01-comment-pins-design.md`).
- Кадри «до / після» панелі превʼю (справжнє превʼю, живий тест) лежать у рефах сесії Visual v2.

**Передумови:**
- **База** — `feat/visual-v2-int` = `f0d33c9`.
- **Звідки блоки.** Блоки зібрано генератором із комітів перевіреної збірки над справжнім int `f0d33c9`; кожен крок плану пройдено на чистій копії `f0d33c9`, результат побайтно дорівнює збірці.

---

## Спільні правила

- **Робоче дерево — поза `/tmp`** (поруч з основним клоном): живий `dashboard-role` пропускає перевірки в `/tmp`.
- **Гілка** — `feat/preview-panel-ds` від `feat/visual-v2-int` (`f0d33c9`). План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
- **Чиї файли.**
  - Правити лише файли з карти нижче і лише ті правки, що є в таблиці погодження.
  - Не чіпати: `app/styles.css`, `app/i18n.js`, `app/index.html`, `app/shell-palette.js`, `app/island.js`, `app/agent-mark.js`, `app/tokens.css`, `app/ds*.js`, `app/ds.css`.
  - Тести рядків оболонки не змінюються: `tests/comments-view-rows.test.mjs`, `tests/comments-view-default.test.mjs` (і `_comments-view-golden.json`), `tests/comments-wiring.test.mjs`, `tests/comment-pins-wiring.test.mjs`, живі `comments-team`, `comments-panel`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на».
  - Текст «Знайти» трапляється у файлі рівно один раз; замініть його дослівно.
  - Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте.
  - Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз.
- **Новий файл** — блоком «Створити» дослівно.
- **Коміт:**
  ```bash
  git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>
  ```
  Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Юніт-прогін** у кожному кроці «червоний» / «зелений» — увесь набір node:
  ```bash
  node --test tests/*.test.mjs commenter/test/*.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'
  ```
- **Python** (перелік `SHELL_MODULES` замкнений щодо імпортів, обгортка превʼю):
  ```bash
  HOME="$(mktemp -d)" python3 -m unittest tests.test_serve.ShellModulesList tests.test_serve.PreviewWrapper tests.test_serve.PreviewHostArg 2>&1 | tail -3
  ```
  → `Ran 25 tests`, `OK`.
- **Живий тест** — під спільним замком з охороною власника, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done && L=1; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock; echo "rc=$rc"
  ```
  Замок знімає лише той, хто його взяв (`L`): перерваний `until` чужого замка не знімає.
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською. Ключів `i18n.js` план не додає й не прибирає: «+», порожні тексти й підписи — наявні ключі. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Погодження

Рядки 1–4 погоджує контролер, коли пересилає SHA цього плану разом зі слотом. Без його відповіді не виконуйте.

| # | Файл | Правка | Завдання | Погодження |
|---|---|---|---|---|
| 1 | `app/serve.py` | `SHELL_MODULES` + `ds.css`, `ds-bubble.js`, `ds-reply.js`, `ds-button.js`, `ds-tag.js`, `logo.js` (завдання 1) і `comments-rows.js` (завдання 2); обгортка превʼю — `<link>` на `shell/ds.css` між `tokens.css` і `styles.css`; коментар над переліком | 1, 2 | контролер |
| 2 | `app/app.js` | імпорт `attachCommentRows`; слухачі `pointerdown` / `focusout` пошуку й рядкова частина `keydown` панелі «Коментарі» — виклик `attachCommentRows(cmtEl, …)`; `BAR_ACTIONS.cmtrow`, `cmtsearch` і решта `keydown` (правка, Esc) — без змін | 2 | контролер |
| 3 | `app/comments-view.js` | помічник `allowed` (фільтр прав карток — та сама логіка, винесена); рядки з `preview: true`: `commentSections`, `allowed`, «+», `emptyKey`; коментар над рядковим виглядом | 3 | контролер |
| 4 | `app/ext-comments.js` | панель превʼю — рядки (`rows: true, preview: true`), поле ДС, `rowPin`, `cmtrow` замість `cmtshow`, `cmtsearch`, `attachCommentRows`; `PREVIEW_ACTIONS.any` = `["cmtshot"]`; `CMT_ACTS` без `cmtshow`, з `cmtrow` і `cmtsearch` (завдання 4); діалог імені на першому відкритті панелі — `armAfterName`, стан `nameNo` (завдання 5) | 4, 5 | контролер |
| 5 | новий `app/comments-rows.js` | спільна поведінка рядків | 2 | файл плану |
| 6 | юніт: `tests/ds-wiring.test.mjs`, `tests/island-v2-wiring.test.mjs`, `tests/ext-comments.test.mjs`; нові `tests/comments-rows.test.mjs`, `tests/comments-view-rows-preview.test.mjs` | охоронці превʼю | 1–5 | контролер |
| 7 | живі: `tests/live/preview-comments.test.mjs`; `tests/live/preview-follow.test.mjs`, `tests/live/preview-inspector.test.mjs` (завдання 5) | картки → рядки; тести 25, 27, 28 — поле ДС; новий 29 (клавіші й пошук) (завдання 4); помічник `openPanel`, тести 2, 11, 13 — діалог імені на відкритті, інші відкриття без імені скасовують діалог; `preview-follow` 5, `preview-inspector` 6 — те саме (завдання 5) | 4, 5 | контролер |
| — | `app/styles.css`, `app/i18n.js`, `app/index.html`, `app/shell-palette.js`, `app/island.js`, `app/agent-mark.js`, `app/tokens.css`, `app/ds*.js`, `app/ds.css`, тести рядків оболонки | **нічого** | — | — |

## Карта файлів

| Файл | Завдання |
|---|---|
| `tests/ds-wiring.test.mjs`, `tests/island-v2-wiring.test.mjs`, `app/serve.py` | 1 |
| `tests/comments-rows.test.mjs` (новий), `app/comments-rows.js` (новий), `app/app.js`, `app/serve.py` | 2 |
| `tests/comments-view-rows-preview.test.mjs` (новий), `app/comments-view.js` | 3 |
| `tests/ext-comments.test.mjs`, `tests/comments-rows.test.mjs`, `tests/live/preview-comments.test.mjs`, `app/ext-comments.js` | 4 |
| `tests/ext-comments.test.mjs`, `tests/live/preview-comments.test.mjs`, `tests/live/preview-follow.test.mjs`, `tests/live/preview-inspector.test.mjs`, `app/ext-comments.js` | 5 |

---

## Завдання 1: превʼю везе ДС панелі коментарів

**Файли:**
- Змінити: `tests/ds-wiring.test.mjs`, `tests/island-v2-wiring.test.mjs`, `app/serve.py`

- [ ] **Крок 0: передумови.**
  ```bash
  git merge-base --is-ancestor f0d33c9 HEAD && echo base-ok; git grep -c -E "'ds-bubble\.js'|'comments-rows\.js'|shell/ds\.css" -- app/serve.py; git grep -n 'cmtshow' -- app/ext-comments.js | wc -l
  ```
  → `base-ok`; `git grep -c` нічого не друкує (жодного збігу); `3`. Юніт-прогін → `# pass 4295`, `# fail 0`.

- [ ] **Крок 1: тести.** У `tests/ds-wiring.test.mjs` (тест 4):

<!-- replace: tests/ds-wiring.test.mjs -->
Знайти:
```js
test("превʼю: ds.css і ds-*.js не їдуть у publish/shell/, обгортка превʼю не має острівця (інструменти — у смузі)", () => {
  const src = read("serve.py");
  const m = src.match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/);
  assert.ok(m);
  assert.doesNotMatch(m[1], /'ds[-.]/);
  const page = src.match(/PAGES_PREVIEW_PAGE = """([\s\S]*?)"""/)[1];
  assert.doesNotMatch(page, /ds\.css|id="hud"|class="island"/);
```
Замінити на:
```js
test("превʼю: ds.css і будівники ДС панелі коментарів їдуть у publish/shell/, обгортка вантажить ds.css між tokens.css і styles.css; острівця в превʼю нема (інструменти — у смузі)", () => {
  const src = read("serve.py");
  const m = src.match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/);
  assert.ok(m);
  for (const f of ["ds.css", "ds-bubble.js", "ds-reply.js"]) assert.ok(m[1].includes(`'${f}'`), `${f} не їде в publish/shell/`);
  assert.doesNotMatch(m[1], /'ds-island|island-host|island-agent/);
  const page = src.match(/PAGES_PREVIEW_PAGE = """([\s\S]*?)"""/)[1];
  before(page, '<link rel="stylesheet" href="shell/tokens.css">', '<link rel="stylesheet" href="shell/ds.css">', "PAGES_PREVIEW_PAGE");
  before(page, '<link rel="stylesheet" href="shell/ds.css">', '<link rel="stylesheet" href="shell/styles.css">', "PAGES_PREVIEW_PAGE");
  assert.doesNotMatch(page, /id="hud"|class="island"/);
```

У `tests/island-v2-wiring.test.mjs`:

<!-- replace: tests/island-v2-wiring.test.mjs -->
Знайти:
```js
test("превʼю не отримує острівця: ds.css, ds-*.js і island-host.js не їдуть у publish/shell/", () => {
  const m = read("serve.py").match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/)[1];
  assert.doesNotMatch(m, /'ds[-.]|island-host|island-agent/);
```
Замінити на:
```js
test("превʼю не отримує острівця: ds-island.js, island-host.js і island-agent.js не їдуть у publish/shell/", () => {
  const m = read("serve.py").match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/)[1];
  assert.doesNotMatch(m, /'ds-island|island-host|island-agent/);
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4294`, `# fail 1`:
  - `превʼю: ds.css і будівники ДС панелі коментарів їдуть у publish/shell/…` — у переліку ще нема `ds.css` і будівників, в обгортці — посилання.

- [ ] **Крок 3: код.** У `app/serve.py`:

<!-- replace: app/serve.py -->
Знайти:
```
<link rel="stylesheet" href="shell/tokens.css">
<link rel="stylesheet" href="shell/styles.css">
```
Замінити на:
```
<link rel="stylesheet" href="shell/tokens.css">
<link rel="stylesheet" href="shell/ds.css">
<link rel="stylesheet" href="shell/styles.css">
```

<!-- replace: app/serve.py -->
Знайти:
```
#: інструмент.
SHELL_MODULES = ('i18n.js', 'icons.js', 'shell-panel.js', 'viewport.js',
```
Замінити на:
```
#: інструмент.
#: `ds.css` і будівники ДС панелі коментарів — `ds-bubble.js` (номер), `ds-reply.js` (поле відповіді) з листами `ds-button.js`,
#: `ds-tag.js`, `logo.js` (рішення власника 04.12.2026: панель превʼю — ті самі компоненти, що в оболонці). Острівця ДС у превʼю
#: нема: `ds-island.js`, `island-host.js`, `island-agent.js` сюди не їдуть.
SHELL_MODULES = ('i18n.js', 'icons.js', 'shell-panel.js', 'viewport.js',
```

<!-- replace: app/serve.py -->
Знайти:
```
                 'setup-model.js', 'key-hint.js')
```
Замінити на:
```
                 'setup-model.js', 'key-hint.js',
                 'ds.css', 'ds-bubble.js', 'ds-reply.js', 'ds-button.js', 'ds-tag.js', 'logo.js')
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4295`, `# fail 0`. Python → `OK`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-wiring.test.mjs tests/island-v2-wiring.test.mjs app/serve.py && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(preview): превʼю везе ДС панелі коментарів — ds.css і будівники ds-bubble/ds-reply з листами в SHELL_MODULES, ds.css в обгортці між tokens.css і styles.css; острівця в превʼю нема" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-wiring.test.mjs tests/island-v2-wiring.test.mjs app/serve.py
  ```

- [ ] **Крок 6: свідок.** Прибрати `ds.css` з обгортки:
  ```bash
  perl -0pi -e 's/<link rel="stylesheet" href="shell\/ds\.css">\n//' app/serve.py && node --test tests/ds-wiring.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … превʼю: ds.css і будівники ДС панелі коментарів…`. Потім `git checkout -- app/serve.py` → той самий файл зелений.

---

## Завдання 2: спільна поведінка рядків — `comments-rows.js`

**Файли:**
- Створити: `tests/comments-rows.test.mjs`, `app/comments-rows.js`
- Змінити: `app/app.js`, `app/serve.py`

- [ ] **Крок 1: тест.** Створити `tests/comments-rows.test.mjs`:

<!-- file: tests/comments-rows.test.mjs -->
```js
// Спільна поведінка рядків панелі «Коментарі» (`app/comments-rows.js`): оболонка й превʼю — той самий модуль (рішення власника 04.12.2026).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { attachCommentRows } from "../app/comments-rows.js";

/** Корінь панелі з рядками `ids` і, за потреби, полем пошуку; події — `fire(type, ev)`. */
function rig({ ids = ["a", "b", "c"], q = null, searching = true } = {}) {
  const on = {}, winOn = {}, log = [];
  const state = { searching, painting: false };
  const win = { addEventListener: (k, f) => { (winOn[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { winOn[k]?.delete(f); } };
  const doc = { activeElement: null, defaultView: win };
  const rows = ids.map((id) => ({ dataset: { val: id }, classList: { contains: (k) => k === "cmt-row" }, focus() { doc.activeElement = this; } }));
  const input = q == null ? null : { id: "cmt-q", value: q, classList: { contains: () => false } };
  const root = {
    ownerDocument: doc,
    addEventListener: (k, f) => { on[k] = f; },
    querySelector: (sel) => (sel === "#cmt-q" ? input : null),
    querySelectorAll: (sel) => (sel === ".cmt-row" ? rows : []),
  };
  attachCommentRows(root, {
    searching: () => state.searching, painting: () => state.painting,
    closeSearch: () => { log.push("close"); state.searching = false; },
    clearSearch: () => { log.push("clear"); state.searching = false; },
    onRow: (id) => log.push(`row:${id}`),
  });
  const key = (target, key, mods = {}) => {
    const ev = { key, target, ...mods, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    on.keydown(ev);
    return ev;
  };
  const up = () => { for (const f of [...(winOn.pointerup || [])]) f(); };
  return { on, winOn, log, state, doc, rows, input, key, up };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("Enter і Пробіл на самому рядку — `onRow(id)` з `preventDefault`; з модифікатором чи під час набору (IME) — ні", () => {
  const r = rig();
  assert.equal(r.key(r.rows[1], "Enter").prevented, true);
  r.key(r.rows[2], " ");
  for (const m of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) r.key(r.rows[0], "Enter", m);
  assert.deepEqual(r.log, ["row:b", "row:c"]);
});

test("кнопка чи поле всередині рядка — не рядок: Enter лишається їхнім", () => {
  const r = rig();
  const btn = { classList: { contains: () => false }, id: "" };
  assert.equal(r.key(btn, "Enter").prevented, false);
  assert.deepEqual(r.log, []);
});

test("↑/↓ ходять між рядками; на краях фокус лишається", () => {
  const r = rig();
  r.key(r.rows[0], "ArrowDown");
  assert.equal(r.doc.activeElement, r.rows[1]);
  r.key(r.rows[1], "ArrowUp");
  assert.equal(r.doc.activeElement, r.rows[0]);
  r.doc.activeElement = null;
  assert.equal(r.key(r.rows[0], "ArrowUp").prevented, true);
  r.key(r.rows[2], "ArrowDown");
  assert.equal(r.doc.activeElement, null);
});

test("Esc у пошуку — `clearSearch` з `preventDefault` і `stopPropagation` (панель лишається); Esc на рядку — не пошук", () => {
  const r = rig({ q: "x" });
  const ev = r.key(r.input, "Escape");
  assert.deepEqual([ev.prevented, ev.stopped, r.log], [true, true, ["clear"]]);
  const r2 = rig();
  assert.equal(r2.key(r2.rows[0], "Escape").stopped, false);
  assert.deepEqual(r2.log, []);
});

test("фокус пішов із порожнього пошуку — `closeSearch`; ні з текстом, ні під час перемальовки, ні коли пошук закритий, ні на лупу", () => {
  const out = (r, rel = null) => r.on.focusout({ target: r.input, relatedTarget: rel });
  let r = rig({ q: "" });
  out(r);
  assert.deepEqual(r.log, ["close"]);
  r = rig({ q: "ціна" }); out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "" }); r.state.painting = true; out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "", searching: false }); out(r); assert.deepEqual(r.log, []);
  r = rig({ q: "" }); out(r, { closest: (s) => (s === '[data-act="cmtsearch"]' ? {} : null) }); assert.deepEqual(r.log, [], "лупа сама закриє");
  r = rig({ q: "" }); r.on.focusout({ target: { id: "other", value: "" }, relatedTarget: null }); assert.deepEqual(r.log, []);
});

test("натискання (pointerdown) тримає пошук до відпускання; після кліку порожній пошук без фокуса закривається, з фокусом чи текстом — ні", async () => {
  const r = rig({ q: "" });
  r.on.pointerdown();
  r.on.focusout({ target: r.input, relatedTarget: null });
  assert.deepEqual(r.log, [], "під натисканням вузол не перемальовуємо");
  r.up();
  assert.equal(r.winOn.pointerup.size + r.winOn.pointercancel.size, 0, "слухачі вікна знято");
  await tick();
  assert.deepEqual(r.log, ["close"]);
  const f = rig({ q: "" });
  f.on.pointerdown(); f.doc.activeElement = f.input; f.up(); await tick();
  assert.deepEqual(f.log, [], "фокус лишився в полі");
  const txt = rig({ q: "а" });
  txt.on.pointerdown(); txt.up(); await tick();
  assert.deepEqual(txt.log, []);
});

test("оболонка бере модуль: `attachCommentRows(cmtEl, …)`, власних слухачів рядків і пошуку в `app.js` не лишилось; модуль їде в превʼю (`SHELL_MODULES`)", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const serve = readFileSync(new URL("../app/serve.py", import.meta.url), "utf8");
  assert.match(app, /^import \{ attachCommentRows \} from '\.\/comments-rows\.js';$/m);
  assert.match(app, /attachCommentRows\(cmtEl, \{[\s\S]*?onRow: \(id\) => BAR_ACTIONS\.cmtrow\(id\),\n\}\);/);
  assert.doesNotMatch(app, /cmtPtrDown|cmtEl\.addEventListener\('pointerdown'|querySelectorAll\('\.cmt-row'\)/);
  assert.match(serve, /'comments-model\.js', 'comments-rows\.js',/);
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4295`, `# fail 1`: `tests/comments-rows.test.mjs` — модуля `app/comments-rows.js` ще нема (`ERR_MODULE_NOT_FOUND`).

- [ ] **Крок 3: модуль.** Створити `app/comments-rows.js`:

<!-- file: app/comments-rows.js -->
```js
/**
 * Поведінка рядків панелі «Коментарі» — спільна для оболонки (`app.js`) і превʼю (`ext-comments.js`): панель працює однаково всюди
 * (рішення власника 04.12.2026, варіант A). Розмітку малює `comments-view.js` (`rows: true`), дії рядка (`cmtrow`, `cmtsearch`) —
 * у кожного хоста свої; тут лише слухачі на корені панелі:
 *  · рядок (`.cmt-row`, `tabindex=0`) — Enter/Пробіл вибирає (`onRow`), ↑/↓ ходять між рядками. Лише коли фокус на САМОМУ рядку:
 *    кнопки, поля й пошук усередині лишаються своїми;
 *  · поле пошуку `#cmt-q` — Esc закриває й очищає (`clearSearch`; `stopPropagation`: панель лишається); порожнє поле, з якого пішов
 *    фокус, закривається (`closeSearch`), непорожній запит тримає його відкритим.
 * Стану модуль не тримає: чи відкритий пошук і чи йде перемальовка, питає в хоста (`searching()`, `painting()`).
 */
export function attachCommentRows(root, { searching, painting = () => false, closeSearch, clearSearch, onRow }) {
  const doc = () => root.ownerDocument || document;
  /* Фокус іде з порожнього пошуку на `pointerdown` по рядку чи кнопці: перемальовка саме тоді замінила б вузол під натисканням, і клік
     пропав би. Тримаємо прапорець, поки натиснуто; після відпускання (клік уже відпрацював) порожній пошук без фокуса закриваємо. */
  let ptrDown = false;
  root.addEventListener("pointerdown", () => {
    ptrDown = true;
    const win = doc().defaultView || window;
    const up = () => {
      ptrDown = false;
      win.removeEventListener("pointerup", up, true); win.removeEventListener("pointercancel", up, true);
      setTimeout(() => {
        const q = searching() && !painting() ? root.querySelector("#cmt-q") : null;
        if (q && q.value === "" && doc().activeElement !== q) closeSearch();
      }, 0);
    };
    win.addEventListener("pointerup", up, true); win.addEventListener("pointercancel", up, true);
  }, true);
  root.addEventListener("focusout", (ev) => {
    if (painting() || ev.target.id !== "cmt-q" || ev.target.value !== "" || !searching()) return;
    if (ev.relatedTarget?.closest?.('[data-act="cmtsearch"]') || ptrDown) return;
    closeSearch();
  });
  root.addEventListener("keydown", (ev) => {
    const row = ev.target.classList?.contains("cmt-row") ? ev.target : null;
    if (row && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.isComposing) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onRow(row.dataset.val); return; }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        const rows = [...root.querySelectorAll(".cmt-row")];
        rows[rows.indexOf(row) + (ev.key === "ArrowDown" ? 1 : -1)]?.focus();
        return;
      }
    }
    if (ev.target.id === "cmt-q" && ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); clearSearch(); }
  });
}
```

- [ ] **Крок 4: оболонка.** У `app/app.js` — імпорт і перенесення слухачів у модуль (дії `cmtrow`, `cmtsearch` і решта `keydown` — без змін):

<!-- replace: app/app.js -->
Знайти:
```js
import { commentsPanelHTML } from './comments-view.js';
import { audOf, repliesOf, teamOpenCount } from './comments-model.js';
```
Замінити на:
```js
import { commentsPanelHTML } from './comments-view.js';
import { attachCommentRows } from './comments-rows.js';
import { audOf, repliesOf, teamOpenCount } from './comments-model.js';
```

<!-- replace: app/app.js -->
Знайти:
```js
/* Т-В20b: поле пошуку без запиту, з якого пішов фокус, закривається; непорожній запит тримає його відкритим. Заміну вузла перемальовкою й клік по лупі (її `cmtsearch` сам перемикає) не рахуємо. */
let cmtPtrDown = false;
/* flow-2c: Т-В21-fix (M-2) — фокус іде з порожнього пошуку на `pointerdown` по рядку/кнопці: перемальовка саме тоді замінила б вузол під натисканням, і клік пропав би.
   Тримаємо прапорець, поки натиснуто; після відпускання (клік уже відпрацював) порожній пошук без фокуса закриваємо. */
cmtEl.addEventListener('pointerdown', () => {
  cmtPtrDown = true;
  const up = () => {
    cmtPtrDown = false;
    window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
    setTimeout(() => {
      const q = cmtSearching && !cmtPainting ? cmtEl.querySelector('#cmt-q') : null;
      if (q && q.value === '' && document.activeElement !== q) { cmtSearching = false; paintComments(); }
    }, 0);
  };
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
}, true);
cmtEl.addEventListener('focusout', (ev) => {
  if (cmtPainting || ev.target.id !== 'cmt-q' || ev.target.value !== '' || !cmtSearching) return;
  if (ev.relatedTarget?.closest?.('[data-act="cmtsearch"]') || cmtPtrDown) return;
  cmtSearching = false; paintComments();
```
Замінити на:
```js
/* Т-В20b: рядки й пошук панелі — спільний модуль `comments-rows.js` (його ж бере превʼю, рішення власника 04.12.2026): Enter/Пробіл
   і ↑/↓ на рядку, Esc у пошуку, порожній пошук без фокуса закривається. Дії `cmtrow` і `cmtsearch` — тут, у `BAR_ACTIONS`. */
attachCommentRows(cmtEl, {
  searching: () => cmtSearching,
  painting: () => cmtPainting,
  closeSearch: () => { cmtSearching = false; paintComments(); },
  clearSearch: () => { cmtSearching = false; cmtQuery = ''; paintComments(); },
  onRow: (id) => BAR_ACTIONS.cmtrow(id),
```

<!-- replace: app/app.js -->
Знайти:
```js
cmtEl.addEventListener('keydown', (ev) => {
  /* Т-В20b: рядок (`tabindex=0`) — Enter/Пробіл вибирає, ↑/↓ ходять між рядками. Лише коли фокус на САМОМУ рядку: кнопки, поля й пошук усередині лишаються собі. */
  const row = ev.target.classList?.contains('cmt-row') ? ev.target : null;
  if (row && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.isComposing) {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); BAR_ACTIONS.cmtrow(row.dataset.val); return; }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const rows = [...cmtEl.querySelectorAll('.cmt-row')];
      rows[rows.indexOf(row) + (ev.key === 'ArrowDown' ? 1 : -1)]?.focus();
      return;
    }
  }
  if (ev.target.id === 'cmt-q' && ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cmtSearching = false; cmtQuery = ''; paintComments(); return; }   // Esc закриває й очищає пошук, панель лишається
  const ta = ev.target.closest?.('.cmt-edit, .cmt-redit');   // поле відповіді — своя проводка (`attachReplyField` нижче)
```
Замінити на:
```js
cmtEl.addEventListener('keydown', (ev) => {
  const ta = ev.target.closest?.('.cmt-edit, .cmt-redit');   // поле відповіді — своя проводка (`attachReplyField` нижче)
```

У `app/serve.py` — модуль їде в превʼю:

<!-- replace: app/serve.py -->
Знайти:
```
                 'ext-comments.js', 'comments-view.js', 'comments-model.js', 'inline-confirm.js', 'cmt-form.js',
```
Замінити на:
```
                 'ext-comments.js', 'comments-view.js', 'comments-model.js', 'comments-rows.js', 'inline-confirm.js', 'cmt-form.js',
```

- [ ] **Крок 5: зелений.** Юніт-прогін → `# pass 4302`, `# fail 0`. Python → `OK`.

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/comments-rows.test.mjs app/comments-rows.js app/app.js app/serve.py && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "refactor(comments): поведінка рядків панелі — спільний модуль comments-rows.js (Enter/Пробіл і ↑/↓ на рядку, Esc у пошуку, порожній пошук без фокуса закривається); оболонка бере його, поведінка та сама; модуль їде в превʼю" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/comments-rows.test.mjs app/comments-rows.js app/app.js app/serve.py
  ```

- [ ] **Крок 7: свідок.** Пробіл на рядку більше не вибирає:
  ```bash
  perl -pi -e 's/ev\.key === "Enter" \|\| ev\.key === " "/ev.key === "Enter"/' app/comments-rows.js && node --test tests/comments-rows.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … Enter і Пробіл на самому рядку…`. Потім `git checkout -- app/comments-rows.js` → той самий файл зелений.

- [ ] **Крок 8: живі оболонки** (поведінка та сама, тести не змінювались). По одному: `comments-team`, `comments-panel`, `comment-goto`, `flow-comments`, `overview-comments`, `pin-tools` → без падінь.

---

## Завдання 3: рядки читають опції превʼю лише з `preview: true`

**Файли:**
- Створити: `tests/comments-view-rows-preview.test.mjs`
- Змінити: `app/comments-view.js`

- [ ] **Крок 1: тест.** Створити `tests/comments-view-rows-preview.test.mjs`:

<!-- file: tests/comments-view-rows-preview.test.mjs -->
```js
// Рядки панелі «Коментарі» у превʼю (рішення власника 04.12.2026, варіант A): `commentsPanelHTML(st)` з `rows: true, preview: true`.
// Без `preview: true` рядки — як у Deai, байт у байт (`tests/comments-view-rows.test.mjs`).
import assert from "node:assert/strict";
import test from "node:test";
import { commentsPanelHTML } from "../app/comments-view.js";
import { setLang, t } from "../app/i18n.js";

setLang("uk");
const C = (o) => ({ id: o.id, n: o.n, text: o.text || "т", author: "Анна", ts: "04.12.2026 10:00", status: o.status || "open", scope: o.scope || "current",
  where: "here", iter: "3", meta: {}, replies: [] });
const COMMENTS = [C({ id: "mine", n: 4 }), C({ id: "other", n: 3 }), C({ id: "old", n: 2, scope: "earlier" }), C({ id: "done", n: 1, status: "resolved" })];
const ACTIONS = { any: ["cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] };
const st = (o = {}) => ({ rows: true, preview: true, snapshot: { iteration: "3", comments: COMMENTS }, query: "", selectedId: null, editingId: null, delAsk: null,
  expanded: { earlier: true, closed: true }, fresh: null, teamDown: null, down: null, isOwn: (c) => c.id === "mine" || c.id === "old" || c.id === "done",
  actions: ACTIONS, adding: false, emptyKey: "cmtEmptyPlus", ...o });
const ids = (html) => [...html.matchAll(/class="ag-it[^"]*" data-cid="([^"]+)"/g)].map((m) => m[1]);
const row = (html, id) => html.split('<div class="ag-it').find((x) => x.includes(`data-cid="${id}"`)) ?? "";
const acts = (html, id) => [...(/<div class="ag-act">([\s\S]*?)<\/div>/.exec(row(html, id))?.[1] ?? "").matchAll(/data-act="(cmt[a-z]+)"/g)].map((m) => m[1]);

test("preview: усі коментарі, не лише командні (`_aud` у превʼю нема); без `preview` — як у Deai: лише ранні (обох адресатів)", () => {
  assert.deepEqual(ids(commentsPanelHTML(st())), ["mine", "other", "old", "done"]);
  assert.deepEqual(ids(commentsPanelHTML(st({ preview: undefined }))), ["old"]);
});

test("preview: дії рядка — фільтр прав, як у картках: свій відкритий — змінити й видалити; чужий — нічого; закриті — нічого; ранній свій — лише видалити", () => {
  const h = commentsPanelHTML(st());
  assert.deepEqual(acts(h, "mine"), ["cmtedit", "cmtdel"]);
  assert.deepEqual(acts(h, "other"), []);
  assert.deepEqual(acts(h, "done"), []);
  assert.deepEqual(acts(h, "old"), ["cmtdel"]);
  assert.doesNotMatch(row(h, "other"), /class="ag-act"/, "порожньої смуги дій нема");
  for (const bad of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(h.includes(`data-act="${bad}"`), false, bad);
});

test("preview: «+» у шапці перед оком, `aria-pressed` за `adding`; без булевого `adding` чи без `preview` — нема", () => {
  assert.match(commentsPanelHTML(st({ adding: true })), new RegExp(`<span class="ag-title">${t("cmtTitle")}</span><button type="button" class="ag-ib" data-act="cmtadd" aria-label="${t("prevAddCmt")}" title="${t("prevAddCmt")}" aria-pressed="true">`));
  assert.match(commentsPanelHTML(st()), /data-act="cmtadd"[^>]*aria-pressed="false"[\s\S]*?data-act="cmtpins"/);
  assert.doesNotMatch(commentsPanelHTML(st({ adding: undefined })), /cmtadd/);
  assert.doesNotMatch(commentsPanelHTML(st({ preview: undefined, adding: true })), /cmtadd/);
});

test("preview: порожньо зовсім — текст `emptyKey`; є лише закриті — «Відкритих немає», як у Deai; запит без збігів — «Нічого не знайдено»", () => {
  const none = commentsPanelHTML(st({ snapshot: { iteration: "3", comments: [] } }));
  assert.match(none, new RegExp(`<div class="ag-empty"><span>${t("cmtEmptyPlus").replace(/[+.]/g, "\\$&")}</span></div>`));
  const closedOnly = commentsPanelHTML(st({ snapshot: { iteration: "3", comments: [COMMENTS[3]] } }));
  assert.match(closedOnly, new RegExp(t("cmxEmptyOpen")));
  assert.doesNotMatch(closedOnly, new RegExp(t("cmtEmptyPlus").replace(/[+.]/g, "\\$&")));
  assert.match(commentsPanelHTML(st({ query: "якийсь-нема" })), new RegExp(t("cmtNoMatch")));
});

test("без `preview: true` опції превʼю рядки не читають — вивід Deai той самий байт у байт", () => {
  const deai = { snapshot: { iteration: "3", comments: COMMENTS.map((c) => ({ ...c, _aud: "project" })) } };
  const plain = commentsPanelHTML(st({ preview: undefined, isOwn: undefined, actions: undefined, adding: undefined, emptyKey: undefined, ...deai }));
  assert.equal(commentsPanelHTML(st({ preview: undefined, ...deai })), plain);
  assert.equal(commentsPanelHTML(st({ preview: false, ...deai })), plain);
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4303`, `# fail 4`:
  - `preview: усі коментарі, не лише командні…` — рядки ще беруть лише командні;
  - `preview: дії рядка — фільтр прав, як у картках…` — у рядках ще «Закрити», «Змінити» й кошик для всіх;
  - `preview: «+» у шапці перед оком…` — «+» у рядках ще нема;
  - `preview: порожньо зовсім — текст emptyKey…` — `emptyKey` рядки ще не читають.

- [ ] **Крок 3: код.** У `app/comments-view.js`:

<!-- replace: app/comments-view.js -->
Знайти:
```js
const MANUAL_REASON = "resolved manually";
```
Замінити на:
```js
const MANUAL_REASON = "resolved manually";

/* Права (зовнішнє превʼю, 0.32.0): `st.actions` — `{any, own, closed}` — дозволені дії; решта з типового набору (`[act, розмітка]`)
   відпадає. Закриті — лише `closed` (у превʼю порожньо: закривати й відкривати знову — тільки в Deai). Без `st.actions` — усе як було.
   Те саме правило для карток і рядків. */
function allowed(list, c, st, kind) {
  if (!st.actions) return list;
  const own = typeof st.isOwn === "function" && !!st.isOwn(c);
  const ok = kind === "closed" ? st.actions.closed || [] : [...(st.actions.any || []), ...(own ? st.actions.own || [] : [])];
  return list.filter(([act]) => ok.includes(act));
}
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
    /* Права (зовнішнє превʼю, 0.32.0): `st.actions` — `{any, own, closed}` — дозволені дії; решта з типового набору відпадає.
       Закриті — лише `closed` (у превʼю порожньо: закривати й відкривати знову — тільки в Deai). Без `st.actions` — усе як було. */
    if (st.actions) {
      const own = typeof st.isOwn === "function" && !!st.isOwn(c);
      const ok = kind === "closed" ? st.actions.closed || [] : [...(st.actions.any || []), ...(own ? st.actions.own || [] : [])];
      list = list.filter(([act]) => ok.includes(act));
    }
    acts = list.map(([, markup]) => markup).join("");
```
Замінити на:
```js
    acts = allowed(list, c, st, kind).map(([, markup]) => markup).join("");
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
 *  `pinHTML(c, fresh)` → рядок: іконка рядка — номер піна (спека пінів 4; бульбашку ДС подає викликач з тієї ж причини); порожньо — плитка з літерою.
 *  Дії — ті самі `data-act` (`BAR_ACTIONS`); `cmtrow` (клік по рядку) обробляє оболонка; вміст, у якому людина пише чи клацає (нитка, поле,
```
Замінити на:
```js
 *  `pinHTML(c, fresh)` → рядок: іконка рядка — номер піна (спека пінів 4; бульбашку ДС подає викликач з тієї ж причини); порожньо — плитка з літерою.
 *  Превʼю (рішення власника 04.12.2026, варіант A — рядки й там): `preview: true` — усі коментарі, а не лише командні (`commentSections`),
 *  `isOwn`/`actions` — той самий фільтр дій, що в картках (`allowed`), `adding: boolean` — «+» у шапці, `emptyKey` — текст, коли коментарів
 *  нема зовсім. Без `preview: true` (Deai) ці опції рядки не читають.
 *  Дії — ті самі `data-act` (`BAR_ACTIONS`); `cmtrow` (клік по рядку) обробляє оболонка; вміст, у якому людина пише чи клацає (нитка, поле,
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
    if (kind === "closed") acts = rowBtn("cmtreopen", c.id, t("agxReopen"), ico("refresh", 14)) + del;
    else if (kind === "earlier") acts = btn("cmtcarry", c.id, t("cmtCarry", st.snapshot.iteration)) + del;
    else {
      const assign = !team ? "" : handed ? rowBtn("cmtunassign", c.id, t("agxTakeBack"), mark("idle", 16, `cma:${c.id}`) || ico("comment", 14))
        : rowBtn("cmtassign", c.id, t("agDelegate"), mark("idle", 16, `cma:${c.id}`) || ico("comment", 14));
      acts = rowBtn("cmtres", c.id, t("cmtResolve"), ico("check", 14)) + assign + rowBtn("cmtedit", c.id, t("cmtEdit"), ico("pencil", 14)) + del;
    }
```
Замінити на:
```js
    let list;
    if (kind === "closed") list = [["cmtreopen", rowBtn("cmtreopen", c.id, t("agxReopen"), ico("refresh", 14))], ["cmtdel", del]];
    else if (kind === "earlier") list = [["cmtcarry", btn("cmtcarry", c.id, t("cmtCarry", st.snapshot.iteration))], ["cmtdel", del]];
    else {
      const assign = !team ? [] : handed ? [["cmtunassign", rowBtn("cmtunassign", c.id, t("agxTakeBack"), mark("idle", 16, `cma:${c.id}`) || ico("comment", 14))]]
        : [["cmtassign", rowBtn("cmtassign", c.id, t("agDelegate"), mark("idle", 16, `cma:${c.id}`) || ico("comment", 14))]];
      list = [["cmtres", rowBtn("cmtres", c.id, t("cmtResolve"), ico("check", 14))], ...assign, ["cmtedit", rowBtn("cmtedit", c.id, t("cmtEdit"), ico("pencil", 14))], ["cmtdel", del]];
    }
    acts = (st.preview === true ? allowed(list, c, st, kind) : list).map(([, markup]) => markup).join("");
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
  const top = `<div class="ag-top cmt-top">${head}${ib("cmtpins", t("cmtPins"), ico("eye", 16), ` aria-pressed="${hidden}"`)}`
```
Замінити на:
```js
  /* «Додати коментар» (превʼю): там панель відкривається для читання, а режим додавання вмикає ця кнопка — перед оком, як у картках. */
  const add = st.preview === true && typeof st.adding === "boolean" ? ib("cmtadd", t("prevAddCmt"), ico("plus", 16), ` aria-pressed="${st.adding}"`) : "";
  const top = `<div class="ag-top cmt-top">${head}${add}${ib("cmtpins", t("cmtPins"), ico("eye", 16), ` aria-pressed="${hidden}"`)}`
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
    const s = teamSections(st.snapshot, { query: st.query, fresh: st.fresh });
    const none = !s.fresh.length && !s.open.length && !s.earlier.length && !s.closed.length;
    const mk = (state, key) => (typeof st.markHTML === "function" ? st.markHTML(state, 26, key) : "");
    const empty = none && st.query ? `<div class="ag-empty">${mk("idle", "cmx:empty")}<span>${esc(t("cmtNoMatch"))}</span></div>`
```
Замінити на:
```js
    const s = st.preview === true ? commentSections(st.snapshot, { query: st.query, filter: "all", fresh: st.fresh })
      : teamSections(st.snapshot, { query: st.query, fresh: st.fresh });
    const none = !s.fresh.length && !s.open.length && !s.earlier.length && !s.closed.length;
    const mk = (state, key) => (typeof st.markHTML === "function" ? st.markHTML(state, 26, key) : "");
    const hasAny = Array.isArray(st.snapshot.comments) && st.snapshot.comments.length > 0;
    const empty = none && st.query ? `<div class="ag-empty">${mk("idle", "cmx:empty")}<span>${esc(t("cmtNoMatch"))}</span></div>`
      : st.preview === true && st.emptyKey && !hasAny ? `<div class="ag-empty">${mk("idle", "cmx:empty")}<span>${esc(t(st.emptyKey))}</span></div>`   // превʼю: як залишити перший
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4307`, `# fail 0` (`comments-view-default` і `comments-view-rows` — без змін і зелені: картки й рядки оболонки ті самі).

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/comments-view-rows-preview.test.mjs app/comments-view.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(comments-view): рядки з preview: true — усі коментарі, той самий фільтр прав, що в картках (allowed), «+» у шапці, emptyKey; без preview: true вивід оболонки той самий" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/comments-view-rows-preview.test.mjs app/comments-view.js
  ```

- [ ] **Крок 6: свідок.** Рядки превʼю без фільтра прав:
  ```bash
  perl -pi -e 's/\(st\.preview === true \? allowed\(list, c, st, kind\) : list\)/list/' app/comments-view.js && node --test tests/comments-view-rows-preview.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … preview: дії рядка — фільтр прав…`. Потім `git checkout -- app/comments-view.js` → той самий файл зелений.

---

## Завдання 4: панель превʼю — рядки з полем ДС

**Файли:**
- Змінити: `tests/ext-comments.test.mjs`, `tests/comments-rows.test.mjs`, `tests/live/preview-comments.test.mjs`, `app/ext-comments.js`

- [ ] **Крок 1: юніт-тести.** У `tests/ext-comments.test.mjs`:

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
 * (відкриття панелі, додавання, `cmtshot`) стереже `tests/live/preview-comments.test.mjs`.
```
Замінити на:
```js
 * (відкриття панелі, додавання, `cmtshot`) стереже `tests/live/preview-comments.test.mjs`. Панель — рядки, як у «Коментарях» оболонки
 * (рішення власника 04.12.2026, варіант A): гілка відповідей і поле — під ВИБРАНИМ рядком (`cmtrow`).
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
  readNameFrom, storeRepliesOn } from "../app/ext-comments.js";
```
Замінити на:
```js
  readNameFrom, rowPin, storeRepliesOn } from "../app/ext-comments.js";
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
test("cmtshot: дія в реєстрі оболонки й дозволена всім; картка зі знімком малює кнопку", () => {
```
Замінити на:
```js
test("cmtshot: дія в реєстрі оболонки й дозволена всім; вибраний рядок зі знімком малює кнопку", () => {
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
  const html = commentsPanelHTML({ snapshot: { iteration: "1", comments: [c] }, query: "", selectedId: null, editingId: null,
    delAsk: null, expanded: {}, filter: "all", dual: false, isOwn: () => false, actions: PREVIEW_ACTIONS, adding: false });
```
Замінити на:
```js
  const html = commentsPanelHTML({ snapshot: { iteration: "1", comments: [c] }, query: "", selectedId: "x", editingId: null,
    delAsk: null, expanded: {}, rows: true, preview: true, isOwn: () => false, actions: PREVIEW_ACTIONS, adding: false });
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    expanded: {}, filter: "all", dual: false };
  assert.match(commentsPanelHTML({ ...base, emptyKey: "cmtEmptyPlus" }), /Натисніть «\+», щоб залишити коментар\./);
  assert.match(commentsPanelHTML(base), /Натисніть на макет, щоб залишити\./);
```
Замінити на:
```js
    expanded: {}, rows: true, preview: true };
  assert.match(commentsPanelHTML({ ...base, emptyKey: "cmtEmptyPlus" }), /Натисніть «\+», щоб залишити коментар\./);
  assert.match(commentsPanelHTML({ ...base, emptyKey: "cmtEmpty" }), /Натисніть на макет, щоб залишити\./);
  assert.match(commentsPanelHTML(base), new RegExp(t("cmxEmptyOpen")), "без `emptyKey` — як у Deai");
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
  for (const a of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(CMT_ACTS.includes(a), false, a);
});
```
Замінити на:
```js
  for (const a of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(CMT_ACTS.includes(a), false, a);
});

test("рядки, як в оболонці: `cmtrow` і `cmtsearch` — у реєстрі; `cmtkeep` — навмисно ні (найближчий [data-act] лишає рядок як є); «Показати» — сам рядок", () => {
  for (const a of ["cmtrow", "cmtsearch", "cmtsec", "cmtpins", "cmtadd", "comments"]) assert.ok(CMT_ACTS.includes(a), a);
  for (const a of ["cmtkeep", "cmtshow"]) assert.equal(CMT_ACTS.includes(a), false, a);
  assert.deepEqual(PREVIEW_ACTIONS, { any: ["cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] });
});
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
  const calls = { reply: [], editReply: [], removeReply: [] };
  const mount = { innerHTML: "", hidden: true, setAttribute() {}, contains: () => false, querySelector: () => null,
    querySelectorAll: (sel) => (sel === ".cmt-rta" ? mount.rtas : sel === ".cmt-rbox--on" ? mount.onBoxes : []), rtas: [], onBoxes: [],
    addEventListener: (k, f) => { handlers[k] = f; } };
```
Замінити на:
```js
  const calls = { reply: [], editReply: [], removeReply: [], focus: [], shot: [] };
  const mount = { innerHTML: "", hidden: true, setAttribute() {}, contains: () => false, querySelector: () => null,
    querySelectorAll: (sel) => (sel === ".cmt-rta" ? mount.rtas : sel === ".cmt-rbox--on" ? mount.onBoxes : []), rtas: [], onBoxes: [],
    addEventListener: (k, f) => { const prev = handlers[k]; handlers[k] = prev ? (ev) => { prev(ev); f(ev); } : f; } };   // свої й поля ДС — по черзі
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    snapshot: () => snap, setCommentMode() {}, focus() {}, store: store ?? { supportsReplies: replies, repliesDown: null },
```
Замінити на:
```js
    snapshot: () => snap, setCommentMode() {}, focus: (id) => { calls.focus.push(id); }, openShot: (id) => { calls.shot.push(id); }, store: store ?? { supportsReplies: replies, repliesDown: null },
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
/** Панель відкрито, рамка «ready», відповіді розгорнуті — повертає `html` після перемальовування. */
function boot2(opts) {
  const h = harness(opts);
  h.post({ ev: "ready" });
  h.ctl.setOpen(true);
  h.ctl.actions.cmtthread("o");
```
Замінити на:
```js
/** Панель відкрито, рамка «ready», рядок `sel` вибрано (гілка й поле — під ним). */
function boot2(opts, sel = "o") {
  const h = harness(opts);
  h.post({ ev: "ready" });
  h.ctl.setOpen(true);
  h.ctl.actions.cmtrow(sel);
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    assert.match(h.mount.innerHTML, /data-act="cmtreply"|class="cmt-rbox/);       // поле відповіді є
```
Замінити на:
```js
    assert.match(h.mount.innerHTML, /data-act="cmtreply"|class="ds-reply/);       // поле відповіді є
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    h.ctl.actions.cmtthread("x");
```
Замінити на:
```js
    h.ctl.actions.cmtrow("x");
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    assert.equal(/<textarea class="cmt-rta" data-val="x"/.test(h.mount.innerHTML), false);
    // відкритий: поле з'являється, текст беремо з чернетки (поле в тестовому DOM не живе)
    h.ctl.actions.cmtreply("o");
    assert.match(h.mount.innerHTML, /<textarea class="cmt-rta" data-val="o"/);
    await h.ctl.actions.cmtreplysend("o");              // порожньо — нічого
    assert.deepEqual(h.calls.reply, []);
    h.handlers.input({ target: { classList: { contains: (k) => k === "cmt-rta" }, dataset: { val: "o" }, value: "  Привіт  " } });
```
Замінити на:
```js
    assert.equal(/data-reply-for="x"/.test(h.mount.innerHTML), false);
    // відкритий: поле ДС з'являється, текст беремо з чернетки (поле в тестовому DOM не живе — набір іде через `attachReplyField`)
    h.ctl.actions.cmtrow("o");
    h.ctl.actions.cmtreply("o");
    assert.match(h.mount.innerHTML, /class="ds-reply[^"]*" data-reply-for="o"/);
    await h.ctl.actions.cmtreplysend("o");              // порожньо — нічого
    assert.deepEqual(h.calls.reply, []);
    typeIn(h, fakeField("o"), "  Привіт  ");
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
      h.ctl.actions.cmtthread("e");
      const html = h.mount.innerHTML;
      assert.match(html, /текст r-mine/, `${name}: наявна відповідь має читатись`);
      for (const bad of ["cmt-rta", "cmt-rbox", 'data-act="cmtreply"', 'data-act="cmtreplysend"', 'data-act="cmtredit"', 'data-act="cmtrdel"',
        "cmt-rnote", "cmt-teamdown"]) assert.equal(html.includes(bad), false, `${name}: «${bad}» у превʼю без відповідей`);
      assert.equal(html.includes("Відповіді команди недоступні"), false, `${name}: примітка`);
      h.ctl.actions.cmtredit("o|r-mine"); h.ctl.actions.cmtrdel("o|r-mine"); h.ctl.actions.cmtreply("o");
      assert.equal(/cmt-redit|class="cfm|cmt-rta/.test(h.mount.innerHTML), false, `${name}: дії обійшли розмітку`);
```
Замінити на:
```js
      const bads = ["ds-reply", "cmt-rta", "cmt-rbox", 'data-act="cmtreply"', 'data-act="cmtreplysend"', 'data-act="cmtredit"', 'data-act="cmtrdel"',
        "cmt-rnote", "cmt-teamdown"];
      let html = h.mount.innerHTML;
      assert.match(html, /текст r-mine/, `${name}: наявна відповідь має читатись`);
      for (const bad of bads) assert.equal(html.includes(bad), false, `${name}: «${bad}» у превʼю без відповідей`);
      h.ctl.actions.cmtrow("e");                       // рядок без відповідей: «Відповісти» теж нема
      html = h.mount.innerHTML;
      for (const bad of bads) assert.equal(html.includes(bad), false, `${name}: «${bad}» під рядком без відповідей`);
      h.ctl.actions.cmtrow("o");
      assert.equal(html.includes("Відповіді команди недоступні"), false, `${name}: примітка`);
      h.ctl.actions.cmtredit("o|r-mine"); h.ctl.actions.cmtrdel("o|r-mine"); h.ctl.actions.cmtreply("o");
      assert.equal(/cmt-redit|class="cfm|ds-reply/.test(h.mount.innerHTML), false, `${name}: дії обійшли розмітку`);
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
  const h = boot2({ snap: { iteration: "1", comments: [rc("e", "open", [], 1)] } });
  try { assert.match(h.mount.innerHTML, /data-act="cmtreply" data-val="e"/); } finally { h.done(); }
});

const fakeTa = (cid, box = { classList: { added: [], add(c) { this.added.push(c); } } }) =>
  ({ classList: { contains: (k) => k === "cmt-rta" }, dataset: { val: cid }, value: "", box, closest: (sel) => (sel === ".cmt-rbox" ? box : sel === ".cmt-rta" ? null : null) });
const focusTarget = (ta) => ({ target: { closest: (sel) => (sel === ".cmt-rta" ? ta : null) } });

test("focusin на полі відповіді: рядок «Надіслати» вмикається БЕЗ перемальовки (клас на боксі + `replying`); закритий коментар чи вимкнені відповіді — нічого", () => {
```
Замінити на:
```js
  const h = boot2({ snap: { iteration: "1", comments: [rc("e", "open", [], 1)] } }, "e");
  try { assert.match(h.mount.innerHTML, /data-act="cmtreply" data-val="e"/); } finally { h.done(); }
});

/** Поле відповіді ДС у тестовому «DOM»: рівно те, чого торкаються `attachReplyField` і його помічники (`growReply`, `clearReply`). */
function fakeField(id) {
  const attrs = new Set(), send = { disabled: true }, foot = { inert: true };
  const field = { dataset: { replyFor: id }, setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), attrs,
    contains: () => false, ownerDocument: { activeElement: null },
    querySelector: (sel) => (sel === ".ds-reply__ta" ? ta : sel === ".ds-reply__foot" ? foot : send) };
  const ta = { value: "", style: {}, scrollHeight: 32, toggleAttribute() {}, removeAttribute() {}, blur() {},
    ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight: "158px" }) } },
    closest: (sel) => (sel === ".ds-reply__ta" ? ta : sel === ".ds-reply" ? field : null) };
  return { field, ta, send, foot };
}
/** Набір у полі ДС: значення й подія `input` на панелі (до неї доходять і обробник поля, і обробник панелі). */
const typeIn = (h, f, text) => { f.ta.value = text; h.handlers.input({ target: f.ta }); };

test("поле відповіді — поле ДС (рішення власника 04.12.2026): закрите з адресою, підписами оболонки й без підказки клавіш; старої скриньки нема", () => {
  setLang("uk");
  const h = boot2({ snap: { iteration: "1", comments: [rc("o", "open", [rp("r1")])] } });
  try {
    const html = h.mount.innerHTML;
    assert.match(html, /<div class="ds-reply" data-reply-for="o"/);
    assert.match(html, new RegExp(`placeholder="${t("cmtReplyPh")}"`));
    assert.ok(html.includes(`>${t("cmtReplySend")}<`) && html.includes(`>${t("cmtCancel")}<`), "підписи кнопок — з оболонки");
    assert.doesNotMatch(html, /cmt-rta|cmt-rbox|cmt-rhint|ds-reply__hint/);
    assert.equal(html.includes(t("cmtReplyHint")), false, "підказка ⌘↵");
  } finally { h.done(); }
});

test("набір у полі ДС веде чернетку й тримає поле відкритим після перемальовки; під закритим коментарем чи з вимкненими відповідями — ні", () => {
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    const before = h.mount.innerHTML;
    const ta = fakeTa("o");
    h.handlers.focusin(focusTarget(ta));
    assert.deepEqual(ta.box.classList.added, ["cmt-rbox--on"], "клас не поставлено");
    assert.equal(h.mount.innerHTML, before, "focusin перемалював панель (згубить каретку)");
    h.handlers.focusin(focusTarget(ta));
    assert.equal(ta.box.classList.added.length, 1, "повторний фокус знову ставить клас");
    h.post({ ev: "change", snapshot: snap });                 // наступна звичайна перемальовка дає той самий стан із `replying`
    assert.match(h.mount.innerHTML, /cmt-rbox cmt-rbox--on/);
    const closed = fakeTa("x");
    h.handlers.focusin(focusTarget(closed));
    assert.deepEqual(closed.box.classList.added, [], "закритий коментар");
    h.handlers.focusin({ target: { closest: () => null } });   // не наше поле — тихо
  } finally { h.done(); }
  const off = boot2({ snap, store: {} });
  try {
    const ta = fakeTa("o");
    off.handlers.focusin(focusTarget(ta));
    assert.deepEqual(ta.box.classList.added, [], "вимкнені відповіді");
  } finally { off.done(); }
});

test("утримане ⌘↵ (`ev.repeat`) відповідь не шле; звичайне — шле один раз", async () => {
```
Замінити на:
```js
    const f = fakeField("o");
    typeIn(h, f, "Чернетка");
    assert.equal(f.send.disabled, false, "«Надіслати» не ввімкнулась");
    h.post({ ev: "change", snapshot: snap });                 // знімки приходять самі: поле лишається відкритим із набраним
    assert.match(h.mount.innerHTML, /<div class="ds-reply" data-reply-for="o" data-open[^>]*>[\s\S]*?>Чернетка<\/textarea>/);
    h.ctl.actions.cmtrow("x");
    typeIn(h, fakeField("x"), "ні");
    h.post({ ev: "change", snapshot: snap });
    assert.equal(/data-reply-for="x"/.test(h.mount.innerHTML), false, "поле під закритим коментарем");
  } finally { h.done(); }
  const off = boot2({ snap, store: {} });
  try {
    typeIn(off, fakeField("o"), "ні");
    off.post({ ev: "change", snapshot: snap });
    assert.equal(/ds-reply/.test(off.mount.innerHTML), false, "вимкнені відповіді");
  } finally { off.done(); }
});

test("утримане ⌘↵ (два «Надіслати» поспіль, поки триває перше) шле відповідь один раз", async () => {
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    h.handlers.input({ target: { classList: { contains: (k) => k === "cmt-rta" }, dataset: { val: "o" }, value: "Привіт" } });
    const key = (repeat) => h.handlers.keydown({ key: "Enter", ctrlKey: true, repeat, preventDefault() {}, stopPropagation() {},
      target: { closest: (sel) => (/cmt-rta/.test(sel) ? fakeTa("o") : null) } });
    key(true);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(h.calls.reply, [], "повтор клавіші надіслав відповідь");
    key(false);
```
Замінити на:
```js
    const f = fakeField("o");
    typeIn(h, f, "Привіт");
    const press = (repeat) => h.handlers.keydown({ key: "Enter", metaKey: true, repeat, preventDefault() {}, stopPropagation() {}, target: f.ta });
    press(false); press(true);                                 // друге — поки перше чекає імені й коментатора (`sending`)
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    const ta = fakeTa("o");
    h.mount.rtas = [ta];
    h.handlers.input({ target: { classList: { contains: (k) => k === "cmt-rta" }, dataset: { val: "o" }, value: "Недописана" } });
    h.ctl.dropFrame();
    ta.value = "";
    h.post({ ev: "ready" });
    assert.equal(ta.value, "Недописана", "чернетку скинуто разом із рамкою");
  } finally { h.done(); }
});

test("focusin: другий бокс забирає рядок «Надіслати» в першого (розгорнутий лише один)", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")]), rc("e", "open", [rp("r2")], 2)] };
  const h = boot2({ snap });
  try {
    const mk = () => ({ cls: new Set(), classList: null });
    const b1 = mk(), b2 = mk();
    for (const b of [b1, b2]) b.classList = { add: (c) => b.cls.add(c), remove: (c) => b.cls.delete(c) };
    h.mount.onBoxes = [b1, b2];
    h.handlers.focusin(focusTarget(fakeTa("o", b1)));
    h.handlers.focusin(focusTarget(fakeTa("e", b2)));
    assert.deepEqual([b1.cls.has("cmt-rbox--on"), b2.cls.has("cmt-rbox--on")], [false, true]);
  } finally { h.done(); }
});

test("Esc у полі відповіді згортає рядок і він лишається згорнутим: фокус, повернутий перемальовкою, `focusin` не вмикає знову", () => {
```
Замінити на:
```js
    typeIn(h, fakeField("o"), "Недописана");
    h.ctl.dropFrame();
    h.post({ ev: "ready" });
    h.ctl.actions.cmtrow("o");
    assert.match(h.mount.innerHTML, /data-reply-for="o"[\s\S]*?>Недописана<\/textarea>/, "чернетку скинуто разом із рамкою");
  } finally { h.done(); }
});

test("Esc у порожньому полі ДС — те саме, що «Скасувати»: чернетки й `replying` нема, після перемальовки поле закрите; подія далі не йде", () => {
```

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    const box = { classList: { added: [], add(c) { this.added.push(c); }, remove() {} } };
    const ta = fakeTa("o", box);
    // перемальовка повертає фокус: `focus()` синхронно кидає focusin (як у браузері) — поки `paint` відновлює фокус
    h.mount.querySelector = (sel) => (/cmt-rta\[/.test(sel) ? Object.assign(ta, { focus: () => h.handlers.focusin(focusTarget(ta)), setSelectionRange() {} }) : null);
    globalThis.document.activeElement = Object.assign(ta, { id: "", selectionStart: 0, selectionEnd: 0 });
    h.mount.contains = () => true;
    h.handlers.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {}, target: { closest: (sel) => (/cmt-rta/.test(sel) ? ta : null) } });
    assert.deepEqual(box.classList.added, [], "Esc → перемальовка → повернутий фокус знову розгорнув поле");
    assert.doesNotMatch(h.mount.innerHTML, /cmt-rbox--on/);
  } finally { h.done(); }
});

test("набір у полі відповіді розгортає рядок, коли він згорнутий (після Esc фокус лишається, а `focusin` не повториться); закритий — ні", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [rp("r1")]), rc("x", "resolved", [rp("r2")], 2)] };
  const h = boot2({ snap });
  try {
    const ta = fakeTa("o");
    h.handlers.input({ target: ta });
    assert.deepEqual(ta.box.classList.added, ["cmt-rbox--on"], "набір не розгорнув рядок");
    const closed = fakeTa("x");
    h.handlers.input({ target: closed });
    assert.deepEqual(closed.box.classList.added, []);
  } finally { h.done(); }
});
```
Замінити на:
```js
    const f = fakeField("o");
    typeIn(h, f, "x");
    f.ta.value = "";                                           // стерли набране
    let stopped = false;
    h.handlers.keydown({ key: "Escape", preventDefault() {}, stopPropagation() { stopped = true; }, target: f.ta });
    assert.equal(stopped, true, "Esc пішов далі в оболонку");
    assert.doesNotMatch(h.mount.innerHTML, /data-reply-for="o" data-open/);
  } finally { h.done(); }
});

/* ── Рядки, як у «Коментарях» оболонки (рішення власника 04.12.2026, варіант A) ─────────────────────────────────────────── */

const row = (html, id) => new RegExp(`<div class="ag-it cmt-row[^"]*" data-cid="${id}"[\\s\\S]*?(?=<div class="ag-it cmt-row|<button type="button" class="ag-fold|$)`).exec(html)?.[0] ?? "";
const rowActs = (html, id) => [...(/<div class="ag-act">([\s\S]*?)<\/div><\/div>/.exec(row(html, id))?.[1] ?? "").matchAll(/data-act="(cmt[a-z]+)"/g)].map((m) => m[1]);

test("панель превʼю — рядки оболонки: усі коментарі (без `_aud`), «+» у шапці перед оком, лупа; кнопки рядка — лише «змінити»/«видалити» своїх відкритих", () => {
  setLang("uk");
  const earlier = { ...rc("e", "open", [], 4), scope: "earlier" };
  const snap = { iteration: "2", comments: [rc("o", "open", [], 3), rc("p", "open", [], 2), rc("x", "resolved", [], 1), earlier] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    for (const id of ["o", "x", "e"]) h.post({ ev: "add", id });
    h.ctl.actions.cmtsec("closed"); h.ctl.actions.cmtsec("earlier");
    const html = h.mount.innerHTML;
    assert.match(html, /^<div class="ag-top cmt-top"><span class="ag-title">[^<]*<\/span><button type="button" class="ag-ib" data-act="cmtadd" aria-label="[^"]+" title="[^"]+" aria-pressed="(true|false)">/);
    assert.match(html, /data-act="cmtadd"[\s\S]*?data-act="cmtpins"[\s\S]*?data-act="cmtsearch"[\s\S]*?data-act="comments"/, "порядок шапки: +, око, лупа, ×");
    assert.doesNotMatch(html, /cmt-card|cmt-filter|class="cmt-search"/, "карток, фільтра й поля пошуку під шапкою нема");
    assert.deepEqual(rowActs(html, "o"), ["cmtedit", "cmtdel"], "свій відкритий");
    assert.deepEqual(rowActs(html, "p"), [], "чужий відкритий");
    assert.deepEqual(rowActs(html, "x"), [], "закриті — лише читати");
    assert.deepEqual(rowActs(html, "e"), ["cmtdel"], "свій ранньої ітерації: перенести — лише в Deai");
    for (const bad of ["cmtres", "cmtreopen", "cmtassign", "cmtunassign", "cmtcarry"]) assert.equal(html.includes(`data-act="${bad}"`), false, bad);
    assert.match(row(html, "o"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble"><span class="ds-bubble__n">3<\/span><\/span><\/div>/);
    assert.match(row(html, "x"), /ds-bubble--done/);
  } finally { h.done(); }
});

test("cmtrow: вибирає рядок і показує пін (focus); повторний — згортає; пін не на цій сторінці — знімок", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [], 2), rc("p", "open", [], 1)] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    h.ctl.actions.cmtrow("o");
    assert.deepEqual(h.calls.focus, ["o"]);
    assert.match(h.mount.innerHTML, /class="ag-it cmt-row s-open on" data-cid="o"/);
    h.ctl.actions.cmtrow("o");
    assert.doesNotMatch(h.mount.innerHTML, /cmt-row[^"]* on"/, "повторний клік не згорнув");
    assert.deepEqual(h.calls.focus, ["o"], "згортання не літає до піна");
    h.layer.focus = (id) => { h.calls.focus.push(id); return false; };
    h.ctl.actions.cmtrow("p");
    assert.deepEqual(h.calls.shot, ["p"]);
  } finally { h.done(); }
});

test("пошук — лупа: відкриває поле #cmt-q замість назви, повторна закриває й очищає запит; набір фільтрує рядки", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [{ ...rc("o", "open", [], 2), text: "кнопка" }, { ...rc("p", "open", [], 1), text: "ціна" }] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    h.ctl.actions.cmtsearch();
    assert.match(h.mount.innerHTML, /<input class="ag-q" id="cmt-q"/);
    h.handlers.input({ target: { id: "cmt-q", value: "ціна", classList: { contains: () => false } } });
    assert.equal(row(h.mount.innerHTML, "o"), "");
    assert.notEqual(row(h.mount.innerHTML, "p"), "");
    h.ctl.actions.cmtsearch();
    assert.doesNotMatch(h.mount.innerHTML, /id="cmt-q"/);
    assert.notEqual(row(h.mount.innerHTML, "o"), "", "запит лишився після закриття");
  } finally { h.done(); }
});

test("клавіші рядка — спільний модуль `comments-rows.js`: Enter на рядку вибирає його, Esc у пошуку закриває пошук і не йде далі", () => {
  setLang("uk");
  const snap = { iteration: "1", comments: [rc("o", "open", [], 1)] };
  const h = harness({ snap });
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    const target = { classList: { contains: (k) => k === "cmt-row" }, dataset: { val: "o" }, closest: () => null };
    h.handlers.keydown({ key: "Enter", target, preventDefault() {}, stopPropagation() {} });
    assert.match(h.mount.innerHTML, /cmt-row s-open on" data-cid="o"/);
    h.ctl.actions.cmtsearch();
    let stopped = false;
    h.handlers.keydown({ key: "Escape", target: { id: "cmt-q", classList: { contains: () => false }, closest: () => null }, preventDefault() {}, stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    assert.doesNotMatch(h.mount.innerHTML, /id="cmt-q"/);
  } finally { h.done(); }
});

test("rowPin — те саме правило, що `cmtRowPin` оболонки для командних коментарів (тон «агент чекає» й «нове» превʼю не веде)", async () => {
  const { readFileSync } = await import("node:fs");
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { repliesOf } = await import("../app/comments-model.js");
  const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const i = src.indexOf("function cmtRowPin(c, fresh) ");
  const open = src.indexOf("{", i);
  let depth = 0, end = open;
  for (; end < src.length; end += 1) { if (src[end] === "{") depth += 1; else if (src[end] === "}" && --depth === 0) break; }
  const shell = new Function("bubbleHTML", "audOf", "repliesOf", `return function (c, fresh) ${src.slice(open, end + 1)};`)(bubbleHTML, () => "project", repliesOf);
  for (const c of [rc("a", "open", [], 7), rc("b", "resolved", [], 12), rc("c", "open", [rp("r")], 3), { ...rc("d", "open", []), n: null }, null]) {
    assert.equal(rowPin(c), shell(c, false), JSON.stringify(c));
  }
});
```

У `tests/comments-rows.test.mjs` — превʼю бере той самий модуль:

<!-- replace: tests/comments-rows.test.mjs -->
Знайти:
```js
  assert.match(serve, /'comments-model\.js', 'comments-rows\.js',/);
});
```
Замінити на:
```js
  assert.match(serve, /'comments-model\.js', 'comments-rows\.js',/);
});

test("превʼю бере той самий модуль: `attachCommentRows(mount, …)` з дією `cmtrow` панелі превʼю", () => {
  const ext = readFileSync(new URL("../app/ext-comments.js", import.meta.url), "utf8");
  assert.match(ext, /^import \{ attachCommentRows \} from "\.\/comments-rows\.js";$/m);
  assert.match(ext, /attachCommentRows\(mount, \{[\s\S]*?onRow: \(id\) => actions\.cmtrow\(id\),\n {2}\}\);/);
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4287`, `# fail 2`:
  - `tests/ext-comments.test.mjs` — файл не вантажиться: `rowPin` з `app/ext-comments.js` ще не експортовано;
  - `превʼю бере той самий модуль…` — `ext-comments.js` ще не імпортує `comments-rows.js`.

- [ ] **Крок 3: живий тест.** У `tests/live/preview-comments.test.mjs`:

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
 *                            `wire()`. Закриті — без дій: `PREVIEW_ACTIONS.closed = []` у `ext-comments.js`.
```
Замінити на:
```js
 *                            `wire()`. Панель — рядки оболонки (`rows: true, preview: true`, рішення власника 04.12.2026, варіант A).
 *                            Закриті — без дій: `PREVIEW_ACTIONS.closed = []` у `ext-comments.js`.
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
 *   8 збірка без коментарів — `man.comments` у `open()`.
 */
```
Замінити на:
```js
 *   8 збірка без коментарів — `man.comments` у `open()`.
 *  29 рядки, як в оболонці  — `attachCommentRows` (`comments-rows.js`) у `createExtComments`, дії `cmtrow`/`cmtsearch`.
 */
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
const cards = (page) => page.evaluate(() => [...document.querySelectorAll("#cmt-panel .cmt-card")].map((c) => ({
  id: c.dataset.cid, who: c.querySelector(".cmt-who")?.textContent, text: c.querySelector(".cmt-text")?.textContent,
  acts: [...c.querySelectorAll("[data-act]")].map((b) => b.dataset.act), done: c.querySelector(".cmt-done")?.textContent ?? null,
  reason: c.querySelector(".cmt-reason")?.textContent ?? null, closed: c.classList.contains("cmt-card--closed"),
})));
```
Замінити на:
```js
/** Рядки панелі (як у «Коментарях» оболонки): `acts` — кнопки смуги дій рядка (не відповідей), `tone` — клас бульбашки номера. */
const rows = (page) => page.evaluate(() => [...document.querySelectorAll("#cmt-panel .cmt-row")].map((r) => ({
  id: r.dataset.cid, who: r.querySelector(".ag-w")?.textContent, text: r.querySelector(".ag-t")?.textContent,
  acts: [...r.querySelectorAll(":scope > .ag-act [data-act]")].map((b) => b.dataset.act), on: r.classList.contains("on"),
  closed: r.classList.contains("s-done"), tone: r.querySelector(".ag-ic .ds-bubble")?.className ?? null,
})));
const rowSel = (cid) => `#cmt-panel .cmt-row[data-cid="${cid}"]`;
/** Кнопка смуги дій рядка: смуга видна над рядком (`:hover`), як в оболонці. */
const rclick = async (page, cid, act) => { await page.hover(rowSel(cid)); await page.click(`${rowSel(cid)} > .ag-act [data-act="${act}"]`); };
/** Вибрати рядок (клік по тексту, як в оболонці); вибраний не чіпаємо — повторний клік згорнув би. Повертає локатор рядка. */
const openRow = async (page, cid) => {
  if (!(await panelOpen(page))) await page.keyboard.press("c");
  const row = page.locator(rowSel(cid));
  await row.waitFor();
  if (!(await row.evaluate((r) => r.classList.contains("on")))) await row.locator(".ag-t").click();
  await page.locator(`${rowSel(cid)}.on`).waitFor();
  return row;
};
const dsFocused = (page, cid) => page.evaluate((id) => document.activeElement?.matches(`.ds-reply[data-reply-for="${id}"] .ds-reply__ta`) ?? false, cid);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("1: після входу в смузі «Коментарі» з числом відкритих; C відкриває панель; закриті — згорнуті, «Зроблено · Іт.N», без дій", async (t) => {
```
Замінити на:
```js
test("1: після входу в смузі «Коментарі» з числом відкритих; C відкриває панель рядків; закриті — згорнуті, бульбашка «done», без дій", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const open = await until(async () => { const c = await cards(page); return c.length === 2 ? c : null; }, "дві відкриті картки");
  assert.deepEqual(open.map((c) => c.id).sort(), ["seed-open", "seed-open-2"]);

  // закриті — у згорнутому розділі «Закриті»
  const fold = page.locator('#cmt-panel [data-act="cmtsec"][data-val="closed"]');
  assert.match(await fold.textContent(), /Закриті \(1\)/);
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert.equal((await cards(page)).length, 2, "закриті видно до розгортання");
  await fold.click();
  const all = await cards(page);
  const closed = all.find((c) => c.id === "seed-closed");
  assert.ok(closed, "закрита картка не розгорнулась");
  assert.equal(closed.done, "Зроблено · Іт.2");
  assert.equal(closed.reason, "Кнопку збільшено");
  assert.deepEqual(closed.acts, [], "закрита картка має дії");
  assert.equal(await page.locator('#cmt-panel .cmt-card--closed .cmt-acts').count(), 0, "порожній рядок дій у закритій");
```
Замінити на:
```js
  const open = await until(async () => { const c = await rows(page); return c.length === 2 ? c : null; }, "два відкриті рядки");
  assert.deepEqual(open.map((c) => c.id).sort(), ["seed-open", "seed-open-2"]);
  assert.ok(open.every((r) => /^ds-bubble$/.test(r.tone)), "номер відкритого — бульбашка ДС «paper»");
  assert.equal(await page.locator("#cmt-panel .cmt-card, #cmt-panel .cmt-filter, #cmt-panel .cmt-search").count(), 0, "карток і поля пошуку під шапкою нема");

  // закриті — у згорнутому розділі «Закриті»
  const fold = page.locator('#cmt-panel [data-act="cmtsec"][data-val="closed"]');
  assert.match(await fold.textContent(), /^Закриті1$/);
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert.equal((await rows(page)).length, 2, "закриті видно до розгортання");
  await fold.click();
  const closed = (await rows(page)).find((c) => c.id === "seed-closed");
  assert.ok(closed, "закритий рядок не розгорнувся");
  assert.equal(closed.closed, true);
  assert.match(closed.tone, /ds-bubble--done/);
  assert.deepEqual(closed.acts, [], "закритий рядок має дії");
  assert.equal(await page.locator(`${rowSel("seed-closed")} > .ag-act`).count(), 0, "порожня смуга дій у закритому");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("2: імʼя питаємо один раз — лише перед першим додаванням; «Скасувати» не вмикає додавання; потім свій коментар із «Змінити»/«Видалити»", async (t) => {
```
Замінити на:
```js
test("2: імʼя питаємо один раз — лише перед першим додаванням; «Скасувати» не вмикає додавання; потім свій рядок із «Змінити»/«Видалити»", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const mine = await until(async () => (await cards(page)).find((c) => c.id === row.id) ?? null, "своя картка в панелі");
  assert.deepEqual(mine.acts, ["cmtreply", "cmtshow", "cmtedit", "cmtdel"], "своя картка: Відповісти/Показати/Змінити/Видалити, без «Закрити»");
```
Замінити на:
```js
  const mine = await until(async () => (await rows(page)).find((c) => c.id === row.id) ?? null, "свій рядок у панелі");
  assert.deepEqual(mine.acts, ["cmtedit", "cmtdel"], "свій рядок: Змінити/Видалити, без «Закрити»");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("3: чужий коментар (посіяний, інший браузер) — лише «Показати»: ні змінити, ні видалити, ні закрити, ні повернути, ні доручити", async (t) => {
```
Замінити на:
```js
test("3: чужий коментар (посіяний, інший браузер) — рядок без кнопок: ні змінити, ні видалити, ні закрити, ні повернути, ні доручити; клік показує", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const all = await until(async () => { const c = await cards(page); return c.length === 4 ? c : null; }, "усі картки (3 відкриті + 1 закрита)");
  for (const c of all) {
    const allowed = c.closed ? [] : ["cmtreply", "cmtshow"];   // відповісти може будь-хто (0.35)
    assert.deepEqual(c.acts, allowed, `картка ${c.id}: дозволено лише ${JSON.stringify(allowed)}`);
  }
```
Замінити на:
```js
  const all = await until(async () => { const c = await rows(page); return c.length === 4 ? c : null; }, "усі рядки (3 відкриті + 1 закритий)");
  for (const c of all) assert.deepEqual(c.acts, [], `рядок ${c.id}: кнопок нема (відповісти — у вибраному рядку)`);
  assert.equal(await page.locator("#cmt-panel .ag-act").count(), 0, "порожня смуга дій");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  // «Показати» працює
  await page.locator('#cmt-panel [data-act="cmtshow"][data-val="seed-open"]').click();
  assert.equal(await page.locator('#cmt-panel .cmt-card--sel').count(), 1);
```
Замінити на:
```js
  // «Показати» — клік по рядку; повторний згортає (як в оболонці)
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();
  assert.deepEqual((await rows(page)).filter((r) => r.on).map((r) => r.id), ["seed-open"]);
  assert.match(await page.locator(rowSel("seed-open")).innerText(), /Чужа|Відповісти/, "вибраний рядок розгорнувся");
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();
  assert.equal((await rows(page)).filter((r) => r.on).length, 0, "повторний клік не згорнув рядок");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = page.locator(`#cmt-panel .cmt-card[data-cid="${row.id}"]`);
  await card.waitFor();

  // зміна
  await card.locator('[data-act="cmtedit"]').click();
```
Замінити на:
```js
  const card = page.locator(rowSel(row.id));
  await card.waitFor();

  // зміна
  await rclick(page, row.id, "cmtedit");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await card.locator(".cmt-text").textContent(), "Потім інакше");

  // скасувати питання «Видалити» — нічого не видаляє
  await card.locator('[data-act="cmtdel"]').click();
```
Замінити на:
```js
  await until(async () => (await card.locator(".ag-t").textContent()) === "Потім інакше", "текст рядка");

  // скасувати питання «Видалити» — нічого не видаляє
  await rclick(page, row.id, "cmtdel");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await card.locator('[data-act="cmtdel"]').click();
  await card.locator('[data-act="cmtdelyes"]').click();
  await until(() => !(env.memo.store.get(CHANNEL) ?? []).some((c) => c.id === row.id), "видалення в сервісі");
  await until(async () => (await page.locator(`#cmt-panel .cmt-card[data-cid="${row.id}"]`).count()) === 0, "картка зникла");
```
Замінити на:
```js
  await rclick(page, row.id, "cmtdel");
  await card.locator('[data-act="cmtdelyes"]').click();
  await until(() => !(env.memo.store.get(CHANNEL) ?? []).some((c) => c.id === row.id), "видалення в сервісі");
  await until(async () => (await page.locator(rowSel(row.id)).count()) === 0, "рядок зник");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("6: перехід рамки на іншу сторінку скидає старі картки, доки нова сторінка не надішле свій список", async (t) => {
```
Замінити на:
```js
test("6: перехід рамки на іншу сторінку скидає старі рядки, доки нова сторінка не надішле свій список", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await until(async () => (await cards(page)).length === 2, "картки першої сторінки");
```
Замінити на:
```js
  await until(async () => (await rows(page)).length === 2, "рядки першої сторінки");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await until(async () => (await cards(page)).length === 0, "картки старої сторінки скинуто на початку переходу");
  assert.match(await page.locator("#cmt-panel .cmt-body").innerText(), /завантажується/);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtdel"], #cmt-panel [data-act="cmtedit"]').count(), 0);
  release();
  await until(async () => (await cards(page)).length === 2, "картки нової сторінки після її ready");
```
Замінити на:
```js
  await until(async () => (await rows(page)).length === 0, "рядки старої сторінки скинуто на початку переходу");
  assert.match(await page.locator("#cmt-panel .cmt-body").innerText(), /завантажується/);
  assert.equal(await page.locator('#cmt-panel [data-act="cmtdel"], #cmt-panel [data-act="cmtedit"]').count(), 0);
  release();
  await until(async () => (await rows(page)).length === 2, "рядки нової сторінки після її ready");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await until(async () => (await cards(page)).length === 0, "картки скинуто, коли рамка пішла на документ без коментатора");
```
Замінити на:
```js
  await until(async () => (await rows(page)).length === 0, "рядки скинуто, коли рамка пішла на документ без коментатора");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("#cmt-panel .cmt-card, #cmt-panel .cmt-top").count(), 0);
```
Замінити на:
```js
  assert.equal(await page.locator("#cmt-panel .cmt-row, #cmt-panel .cmt-top").count(), 0);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("15б: «Показати» на картці іншої сторінки зі знімком у превʼю відкриває знімок (превʼю не веде на сторінку)", async (t) => {
```
Замінити на:
```js
test("15б: клік по рядку коментаря іншої сторінки зі знімком у превʼю відкриває знімок (превʼю не веде на сторінку)", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const show = page.locator('#cmt-panel [data-act="cmtshow"][data-val="seed-open"]');
```
Замінити на:
```js
  const show = page.locator(`${rowSel("seed-open")} .ag-t`);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("15: картка зі знімком — кнопка «cmtshot» відкриває знімок у коментаторі; зміна «свого» бере id зі стану, а не з кнопки", async (t) => {
```
Замінити на:
```js
test("15: вибраний рядок зі знімком — мініатюра «cmtshot» відкриває знімок у коментаторі; зміна «свого» бере id зі стану, а не з кнопки", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page, frame } = o;
  await page.keyboard.press("c");
  const shot = page.locator('#cmt-panel [data-act="cmtshot"][data-val="seed-open"]');
```
Замінити на:
```js
  const { page, frame } = o;
  await openRow(page, "seed-open");
  const shot = page.locator('#cmt-panel [data-act="cmtshot"][data-val="seed-open"]');
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = page.locator(`#cmt-panel .cmt-card[data-cid="${row.id}"]`);
  await card.waitFor();
  await card.locator('[data-act="cmtedit"]').click();
```
Замінити на:
```js
  const card = page.locator(rowSel(row.id));
  await card.waitFor();
  await rclick(page, row.id, "cmtedit");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
const reps = (page, cid) => page.evaluate((id) => [...document.querySelectorAll(`#cmt-panel .cmt-card[data-cid="${id}"] .cmt-reply`)].map((li) => ({
```
Замінити на:
```js
const reps = (page, cid) => page.evaluate((id) => [...document.querySelectorAll(`#cmt-panel .cmt-row[data-cid="${id}"] .cmt-reply`)].map((li) => ({
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
}, [act, val]);
const openCard = async (page, cid) => {
  if (!(await panelOpen(page))) await page.keyboard.press("c");
  const card = page.locator(`#cmt-panel .cmt-card[data-cid="${cid}"]`);
  await card.waitFor();
  return card;
};
const expand = async (card) => {
  const sum = card.locator('[data-act="cmtthread"]');
  if (await sum.count() && (await sum.getAttribute("aria-expanded")) === "false") await sum.click();
};
```
Замінити на:
```js
}, [act, val]);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page } = o;
  const card = await openCard(page, "seed-open");
  await expand(card);
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.who, r.acts]), [["Хтось", []]], "чужа відповідь має кнопки");
```
Замінити на:
```js
  const { page } = o;
  const card = await openRow(page, "seed-open");
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.who, r.acts]), [["Хтось", []]], "чужа відповідь має кнопки");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  // перша відповідь: ⌘/Ctrl+Enter; імʼя питається тут і лише тут
  const ta = card.locator("textarea.cmt-rta");
  await ta.fill("Моя перша відповідь");
```
Замінити на:
```js
  // перша відповідь: ⌘/Ctrl+Enter; імʼя питається тут і лише тут
  const ta = card.locator(".ds-reply__ta");
  await ta.fill("Моя перша відповідь");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await card.locator("textarea.cmt-rta").inputValue(), "", "поле не очищено після відправки");

  // друга — без діалогу (у згорнутій гілці рядок кнопок схований, як у Deai: шлемо з клавіатури)
  await card.locator("textarea.cmt-rta").fill("Друга відповідь");
  await card.locator("textarea.cmt-rta").press("ControlOrMeta+Enter");
```
Замінити на:
```js
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "", "поле не очищено після відправки");

  // друга — без діалогу, з клавіатури
  await card.locator(".ds-reply__ta").fill("Друга відповідь");
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await until(async () => (await reps(page, "seed-open")).length === 3, "три відповіді в картці");
```
Замінити на:
```js
  await until(async () => (await reps(page, "seed-open")).length === 3, "три відповіді в рядку");
  if (shots) await page.screenshot({ path: path.join(shots, "reply.png") });
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = page.locator(`#cmt-panel .cmt-card[data-cid="${row.id}"]`);
  await card.waitFor();
  await card.locator('[data-act="cmtreply"]').click();
  await card.locator("textarea.cmt-rta").fill("Відповідь самому собі");
  await card.locator('[data-act="cmtreplysend"]').click();
```
Замінити на:
```js
  const card = await openRow(page, row.id);
  await card.locator('[data-act="cmtreply"]').click();
  assert.equal(await dsFocused(page, row.id), true, "«Відповісти» не віддала фокус полю ДС");
  await card.locator(".ds-reply__ta").fill("Відповідь самому собі");
  await card.locator('[data-reply-act="send"]').click();
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = await openCard(page, "seed-open");
  await expand(card);
  await card.locator("textarea.cmt-rta").fill("Чернетка");
  await card.locator("textarea.cmt-rta").press("ControlOrMeta+Enter");
```
Замінити на:
```js
  const card = await openRow(page, "seed-open");
  await card.locator(".ds-reply__ta").fill("Чернетка");
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await card.locator("textarea.cmt-rta").inputValue(), "Чернетка", "чернетку втрачено");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cmt-rta")), true, "після діалогу фокус не повернувся в поле відповіді");
```
Замінити на:
```js
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "Чернетка", "чернетку втрачено");
  assert.equal(await dsFocused(page, "seed-open"), true, "після діалогу фокус не повернувся в поле відповіді");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await card.locator("textarea.cmt-rta").press("ControlOrMeta+Enter");
```
Замінити на:
```js
  await card.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = page.locator('#cmt-panel .cmt-card[data-cid="seed-closed"]');
  await card.waitFor();
  await expand(card);
  assert.deepEqual((await reps(page, "seed-closed")).map((r) => [r.text, r.acts]), [["Стара відповідь", []]]);
  assert.equal(await card.locator("textarea, .cmt-rbox, .cmt-rnote").count(), 0, "у закритому є поле чи примітка");
```
Замінити на:
```js
  const card = await openRow(page, "seed-closed");
  assert.deepEqual((await reps(page, "seed-closed")).map((r) => [r.text, r.acts]), [["Стара відповідь", []]]);
  assert.equal(await card.locator("textarea, .ds-reply, .cmt-rnote").count(), 0, "у закритому є поле чи примітка");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("#cmt-panel textarea.cmt-rta, #cmt-panel textarea.cmt-redit, #cmt-panel .cmt-reply .cfm").count(), 0);
  // бар'єр: законна відповідь під ВІДКРИТИМ після підроблених; її запис у сервісі означає, що попередні вже оброблено
  const open = await openCard(page, "seed-open");
  await expand(open);
  await open.locator("textarea.cmt-rta").fill("Бар'єр");
  await open.locator("textarea.cmt-rta").press("ControlOrMeta+Enter");
```
Замінити на:
```js
  assert.equal(await page.locator("#cmt-panel .ds-reply, #cmt-panel textarea.cmt-redit, #cmt-panel .cmt-reply .cfm").count(), 0);
  // бар'єр: законна відповідь під ВІДКРИТИМ після підроблених; її запис у сервісі означає, що попередні вже оброблено
  const open = await openRow(page, "seed-open");
  await open.locator(".ds-reply__ta").fill("Бар'єр");
  await open.locator(".ds-reply__ta").press("ControlOrMeta+Enter");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = await openCard(page, "seed-open");
  await expand(card);
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.text, r.acts]), [["Чужа відповідь", []], ["Моя стара відповідь", []]],
    "відповіді мають читатись без кнопок, навіть своя");
  for (const sel of ["textarea", ".cmt-rbox", ".cmt-rnote", ".cmt-teamdown", '[data-act="cmtreply"]', '[data-act="cmtreplysend"]', ".cmt-rhint"]) {
```
Замінити на:
```js
  const card = await openRow(page, "seed-open");
  assert.deepEqual((await reps(page, "seed-open")).map((r) => [r.text, r.acts]), [["Чужа відповідь", []], ["Моя стара відповідь", []]],
    "відповіді мають читатись без кнопок, навіть своя");
  for (const sel of ["textarea", ".ds-reply", ".cmt-rnote", ".cmt-teamdown", '[data-act="cmtreply"]', '[data-act="cmtreplysend"]']) {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const repaint = async () => { await page.keyboard.press("c"); await page.keyboard.press("c"); const c = await openCard(page, "seed-open"); await expand(c); return c; };
  await setStore({ supportsReplies: true });
  let c2 = await repaint();
  assert.equal(await c2.locator("textarea.cmt-rta").count(), 1, "контроль: з відповідями поле є");
```
Замінити на:
```js
  const repaint = async () => { await page.keyboard.press("c"); await page.keyboard.press("c"); return openRow(page, "seed-open"); };
  await setStore({ supportsReplies: true });
  let c2 = await repaint();
  assert.equal(await c2.locator(".ds-reply__ta").count(), 1, "контроль: з відповідями поле є");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("24: картки, створені в Deai (маршрут /commented), у превʼю без «На іншій сторінці» — і самі, і з відповідями", async (t) => {
```
Замінити на:
```js
test("24: рядки коментарів, створених у Deai (маршрут /commented), у превʼю без «На іншій сторінці» — і згорнуті, і вибрані з відповідями", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = page.locator('#cmt-panel .cmt-card[data-cid="seed-open"]');
  await card.waitFor();
  await until(async () => (await frame0(o)).pinned, "пін поставлено на сторінці");
  assert.equal(await page.locator("#cmt-panel .cmt-note").count(), 0, "є примітка «На іншій сторінці»/«Поза екраном»");
  assert.doesNotMatch(await page.locator("#cmt-panel").innerText(), /На іншій сторінці/);
  await expand(card);
```
Замінити на:
```js
  await page.locator(rowSel("seed-open")).waitFor();
  await until(async () => (await frame0(o)).pinned, "пін поставлено на сторінці");
  assert.equal(await page.locator("#cmt-panel .cmt-note").count(), 0, "є примітка «На іншій сторінці»/«Поза екраном»");
  assert.doesNotMatch(await page.locator("#cmt-panel").innerText(), /На іншій сторінці/);
  const card = await openRow(page, "seed-open");
  assert.equal(await card.locator(".cmt-reply").count(), 1, "свідок: рядок розгорнуто з відповіддю");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("25: фокус у полі відповіді розгорнутої гілки показує «Надіслати» БЕЗ перемальовки; клік на початок чернетки лишає каретку там; відправка КНОПКОЮ", async (t) => {
```
Замінити на:
```js
test("25: поле відповіді ДС під вибраним рядком: закрите до фокуса; чернетка тримає його відкритим без фокуса; клік на початок чернетки відкриває БЕЗ перемальовки й лишає каретку там; відправка КНОПКОЮ", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const c1 = await openCard(page, "seed-open");
  const card = await openCard(page, "seed-open-2");
  await expand(c1); await expand(card);
  const ta = card.locator("textarea.cmt-rta");
  const send = card.locator('[data-act="cmtreplysend"]');
  assert.equal(await send.isVisible(), false, "до фокуса рядок кнопок видно");
  await ta.fill("Початок");
  await c1.locator("textarea.cmt-rta").click();                  // фокус і `replying` — на першому боксі: клік у другий знову проходить через focusin
  assert.equal(await send.isVisible(), false, "перший бокс не забрав рядок");
  const box = await ta.boundingBox();
  await page.evaluate(() => { window.__rta = document.querySelector('#cmt-panel .cmt-rta[data-val="seed-open-2"]'); });
  await page.mouse.click(box.x + 9, box.y + 14);   // клік на початок першого рядка → каретка на початку (кінець — те, куди її повернула б перемальовка)
  assert.equal(await send.isVisible(), true, "фокус не показав «Надіслати»");
  assert.equal(await page.evaluate(() => document.querySelector('#cmt-panel .cmt-rta[data-val="seed-open-2"]') === window.__rta), true,
    "focusin перемалював панель: поле замінено посеред mousedown");
  assert.equal(await page.evaluate(() => { const e = document.activeElement; return e.classList.contains("cmt-rta") && e.selectionStart === 0 && e.selectionEnd === 0; }), true,
    "каретка від кліку втрачена");
  await page.keyboard.type("Х");
  assert.equal(await ta.inputValue(), "ХПочаток");
```
Замінити на:
```js
  const card = await openRow(page, "seed-open-2");
  const field = card.locator(".ds-reply"), ta = field.locator(".ds-reply__ta"), send = field.locator('[data-reply-act="send"]');
  assert.equal(await field.getAttribute("data-open"), null, "поле відкрите до фокуса");
  await ta.fill("Початок");
  await page.locator("#cmt-panel .ag-title").click();              // фокус пішов: чернетка тримає поле відкритим
  assert.equal(await dsFocused(page, "seed-open-2"), false);
  assert.equal(await field.getAttribute("data-open"), "", "чернетка без фокуса закрила поле");
  await page.evaluate(() => { window.__ta = document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta'); });
  const box = await ta.boundingBox();
  await page.mouse.click(box.x + 4, box.y + 14);                  // клік на початок ПЕРШОГО рядка (поле з чернеткою вище за рядок) → каретка на початку
  assert.equal(await page.evaluate(() => document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta') === window.__ta), true,
    "фокус перемалював панель: поле замінено посеред mousedown");
  assert.equal(await page.evaluate(() => { const e = document.activeElement; return e.classList.contains("ds-reply__ta") && e.selectionStart === 0 && e.selectionEnd === 0; }), true,
    "каретка від кліку втрачена");
  await page.keyboard.type("Х");
  assert.equal(await ta.inputValue(), "ХПочаток");
  assert.equal(await send.isDisabled(), false, "з чернеткою «Надіслати» вимкнена");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const card = await openCard(page, "seed-open");
  await expand(card);
```
Замінити на:
```js
  const card = await openRow(page, "seed-open");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
    await page.locator(`#cmt-panel .cmt-card[data-cid="seed-extra-${n}"]`).waitFor();
  };

  const ta = card.locator("textarea.cmt-rta");
  await ta.click();
  await page.keyboard.type("abcdef");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await state(".cmt-rta"), { v: "abcdef", a: 4, b: 4 });
  await repaint();
  assert.deepEqual(await state(".cmt-rta"), { v: "abcdef", a: 4, b: 4 }, "поле відповіді: чернетка/фокус/каретка не пережили перемальовування");
```
Замінити на:
```js
    await page.locator(rowSel(`seed-extra-${n}`)).waitFor();
  };

  const ta = card.locator(".ds-reply__ta");
  await ta.click();
  await page.keyboard.type("abcdef");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await state(".ds-reply__ta"), { v: "abcdef", a: 4, b: 4 });
  await repaint();
  assert.deepEqual(await state(".ds-reply__ta"), { v: "abcdef", a: 4, b: 4 }, "поле відповіді: чернетка/фокус/каретка не пережили перемальовування");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await card.locator("textarea.cmt-rta").inputValue(), "abcdef", "чернетка поля відповіді зникла");
  assert.deepEqual(o.errors, []);
});

test("27: два діалоги імені не складаються (відповіді під двома коментарями одночасно); повторне ⌘↵ під тим самим не дублює; «Скасувати» вертає фокус у поле", async (t) => {
```
Замінити на:
```js
  assert.equal(await card.locator(".ds-reply__ta").inputValue(), "abcdef", "чернетка поля відповіді зникла");
  assert.deepEqual(o.errors, []);
});

test("27: два діалоги імені не складаються (відповіді під двома коментарями одночасно); утримане ⌘↵ під тим самим не дублює; «Скасувати» вертає фокус у поле того коментаря", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const c1 = await openCard(page, "seed-open");
  const c2 = await openCard(page, "seed-open-2");
  await expand(c1); await expand(c2);
  await c1.locator("textarea.cmt-rta").fill("Перша");
  await c2.locator("textarea.cmt-rta").fill("Друга");
  const burst = () => page.evaluate(() => {
    for (const id of ["seed-open", "seed-open", "seed-open-2"]) {
      const ta = document.querySelector(`#cmt-panel .cmt-rta[data-val="${id}"]`);
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
    }
  });
```
Замінити на:
```js
  const c1 = await openRow(page, "seed-open");
  await c1.locator(".ds-reply__ta").fill("Перша");                // чернетка під першим переживає вибір іншого рядка
  const c2 = await openRow(page, "seed-open-2");
  await c2.locator(".ds-reply__ta").fill("Друга");
  /* Одночасно: утримане ⌘↵ у полі другого (два keydown) і «Надіслати» під першим (його поля в DOM нема — дія з реєстру бере чернетку). */
  const burst = async () => {
    await page.evaluate(() => {
      const ta = document.querySelector('#cmt-panel .ds-reply[data-reply-for="seed-open-2"] .ds-reply__ta');
      for (const repeat of [false, true]) ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, repeat, bubbles: true }));
    });
    await fakeAct(page, "cmtreplysend", "seed-open");
  };
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await page.locator('#cmt-panel .cmt-card[data-cid="seed-extra"]').waitFor();
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.cmt-rta[data-val="seed-open"]')), true, "фокус не повернувся в поле відповіді");
```
Замінити на:
```js
  await page.locator(rowSel("seed-extra")).waitFor();
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  assert.equal(await dsFocused(page, "seed-open-2"), true, "фокус не повернувся в поле відповіді");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await o.frame.evaluate(() => window.CommentLayer.snapshot().comments.find((c) => c.id === "seed-open").replies.filter((r) => r.text === "Перша").length), 1,
    "відповідь задубльовано (знімок коментатора)");
  assert.equal(memoReplies(env, "seed-open").filter((r) => r.text === "Перша").length, 1, "відповідь задубльовано");
  assert.equal(memoReplies(env, "seed-open-2").filter((r) => r.text === "Друга").length, 1);
  assert.deepEqual(o.errors, []);
});

test("28: розгорнуте поле відповіді — одне (друге забирає рядок «Надіслати»); Esc згортає рядок і він лишається згорнутим, навіть після перемальовування", async (t) => {
```
Замінити на:
```js
  assert.equal(await o.frame.evaluate(() => window.CommentLayer.snapshot().comments.find((c) => c.id === "seed-open-2").replies.filter((r) => r.text === "Друга").length), 1,
    "відповідь задубльовано (знімок коментатора)");
  assert.equal(memoReplies(env, "seed-open-2").filter((r) => r.text === "Друга").length, 1, "відповідь задубльовано");
  assert.equal(memoReplies(env, "seed-open").filter((r) => r.text === "Перша").length, 1);
  assert.deepEqual(o.errors, []);
});

test("28: поле ДС і Esc, як в оболонці: Esc із чернеткою лише знімає фокус (чернетка й поле лишаються, панель теж); Esc у порожньому закриває поле, і перемальовка не відкриває його знову; набір — відкриває", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const c1 = await openCard(page, "seed-open");
  const c2 = await openCard(page, "seed-open-2");
  await expand(c1); await expand(c2);
  const s1 = c1.locator('[data-act="cmtreplysend"]'), s2 = c2.locator('[data-act="cmtreplysend"]');
  await c1.locator("textarea.cmt-rta").click();
  assert.deepEqual([await s1.isVisible(), await s2.isVisible()], [true, false]);
  await c2.locator("textarea.cmt-rta").click();
  assert.deepEqual([await s1.isVisible(), await s2.isVisible()], [false, true], "перший бокс лишився розгорнутим");
  await c2.locator("textarea.cmt-rta").fill("Чернетка");
  await c2.locator("textarea.cmt-rta").press("Escape");
  assert.equal(await page.locator("#cmt-panel .cmt-rbox--on").count(), 0, "Esc не згорнув поле");
  assert.equal(await s2.isVisible(), false);
  assert.equal(await c2.locator("textarea.cmt-rta").inputValue(), "", "Esc не скинув чернетку (поле мало очиститись)");
  // перемальовка після Esc (фокус лишився в полі): рядок так і лишається згорнутим
  env.memo.store.get(CHANNEL).push({ ...env.memo.store.get(CHANNEL)[0], id: "seed-extra", text: "Додатковий", replies: [] });
  await page.locator('#cmt-panel .cmt-card[data-cid="seed-extra"]').waitFor();
  assert.equal(await page.locator("#cmt-panel .cmt-rbox--on").count(), 0, "перемальовка знову розгорнула поле");
  assert.equal(await page.evaluate(() => document.activeElement?.matches(".cmt-rta")), true, "фокус не лишився в полі");
  // N1: фокус лишився в полі, а `focusin` вдруге не спрацює — набір знову розгортає рядок
  await page.keyboard.type("Знову");
  assert.equal(await s2.isVisible(), true, "набір після Esc не повернув «Надіслати»");
  assert.deepEqual(o.errors, []);
```
Замінити на:
```js
  const card = await openRow(page, "seed-open-2");
  const field = card.locator(".ds-reply"), ta = field.locator(".ds-reply__ta"), send = field.locator('[data-reply-act="send"]');
  await ta.click();
  assert.equal(await field.getAttribute("data-open"), "", "фокус не відкрив поле");
  await ta.fill("Чернетка");
  await ta.press("Escape");
  assert.equal(await dsFocused(page, "seed-open-2"), false, "Esc із чернеткою не зняв фокус");
  assert.equal(await ta.inputValue(), "Чернетка", "Esc із чернеткою стер її");
  assert.equal(await field.getAttribute("data-open"), "", "чернетка тримає поле відкритим");
  assert.equal(await panelOpen(page), true, "Esc у полі закрив панель");
  await ta.fill("");
  await ta.press("Escape");
  assert.equal(await field.getAttribute("data-open"), null, "Esc у порожньому не закрив поле");
  assert.equal(await panelOpen(page), true, "Esc у порожньому полі закрив панель");
  // перемальовка після Esc: поле так і лишається закритим
  env.memo.store.get(CHANNEL).push({ ...env.memo.store.get(CHANNEL)[0], id: "seed-extra", text: "Додатковий", replies: [] });
  await page.locator(rowSel("seed-extra")).waitFor();
  assert.equal(await field.getAttribute("data-open"), null, "перемальовка знову відкрила поле");
  await ta.click();
  await page.keyboard.type("Знову");
  assert.equal(await field.getAttribute("data-open"), "", "набір не відкрив поле");
  assert.equal(await send.isDisabled(), false, "з чернеткою «Надіслати» вимкнена");
  assert.deepEqual(o.errors, []);
});

test("29: рядки, як в оболонці: ↓/↑ ходять між рядками, Enter вибирає й показує пін, Пробіл згортає; лупа відкриває пошук, набір фільтрує, Esc закриває й очищає; порожній пошук закривається, коли фокус іде", async (t) => {
  const env = await boot(t, { port: 27000 });
  await seed(env, SEED);
  const o = await openPreview(env, t);
  const { page, frame } = o;
  await page.keyboard.press("c");
  await page.locator(rowSel("seed-open")).waitFor();
  const onIds = async () => (await rows(page)).filter((r) => r.on).map((r) => r.id);
  const focusedRow = () => page.evaluate(() => (document.activeElement?.classList.contains("cmt-row") ? document.activeElement.dataset.cid : null));
  const order = (await rows(page)).map((r) => r.id);
  await page.locator(rowSel(order[0])).focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await focusedRow(), order[1], "↓ не перейшла на наступний рядок");
  await page.keyboard.press("ArrowUp");
  assert.equal(await focusedRow(), order[0], "↑ не повернулась");
  await page.keyboard.press("Enter");
  assert.deepEqual(await onIds(), [order[0]], "Enter не вибрав рядок");
  assert.equal(await focusedRow(), order[0], "фокус на рядку не пережив перемальовку");
  await until(() => frame.evaluate((id) => window.CommentLayer.snapshot().comments.some((c) => c.id === id && c.where === "here"), order[0]), "пін на сторінці");
  await page.keyboard.press(" ");
  assert.deepEqual(await onIds(), [], "Пробіл на вибраному рядку не згорнув його");

  const search = page.locator('#cmt-panel [data-act="cmtsearch"]');
  await search.click();
  const q = page.locator("#cmt-panel #cmt-q");
  await q.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "cmt-q", "лупа не віддала фокус полю");
  assert.equal(await page.locator("#cmt-panel .ag-title").count(), 0, "поле пошуку — замість назви");
  await page.keyboard.type("задовгий");
  await until(async () => (await rows(page)).map((r) => r.id).join() === "seed-open-2", "набір не відфільтрував рядки");
  if (shots) await page.screenshot({ path: path.join(shots, "search.png") });
  await page.keyboard.press("Escape");
  await q.waitFor({ state: "detached" });
  assert.equal(await panelOpen(page), true, "Esc у пошуку закрив панель");
  assert.equal((await rows(page)).length, 2, "Esc не очистив запит");
  await search.click();
  await q.waitFor();
  await page.locator(`${rowSel("seed-open")} .ag-t`).click();     // фокус пішов із порожнього пошуку на рядок: клік спрацював, пошук закрився
  await q.waitFor({ state: "detached" });
  assert.deepEqual(await onIds(), ["seed-open"], "клік по рядку з порожнього пошуку загубився");
  assert.deepEqual(o.errors, []);
  assert.deepEqual(o.outside, []);
```

- [ ] **Крок 4: червоний живий.** `preview-comments` → `# pass 13`, `# fail 18`: панель ще з картками — рядків `.cmt-row`, вибору рядка й поля ДС під ним ще нема.

- [ ] **Крок 5: код.** У `app/ext-comments.js`:

<!-- replace: app/ext-comments.js -->
Знайти:
```js
 * (`commentsPanelHTML`), але з правами глядача з посиланням.
```
Замінити на:
```js
 * (`commentsPanelHTML`, рядки — рішення власника 04.12.2026, варіант A), але з правами глядача з посиланням (`preview: true`).
 * Рядки поводяться так само, як у «Коментарях» оболонки: клік чи Enter по рядку вибирає й показує пін (повторний — згортає),
 * ↑/↓ ходять між рядками, лупа відкриває пошук (спільний модуль `comments-rows.js`).
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
import { commentsPanelHTML } from "./comments-view.js";
```
Замінити на:
```js
import { attachCommentRows } from "./comments-rows.js";
import { commentsPanelHTML } from "./comments-view.js";
import { bubbleHTML } from "./ds-bubble.js";
import { attachReplyField, replyFieldHTML } from "./ds-reply.js";
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
/** Що можна глядачеві: «Показати» всім; змінити/видалити — своїм; закритим — нічого. Закрити/відкрити/доручити тут немає зовсім. */
export const PREVIEW_ACTIONS = { any: ["cmtshow", "cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] };
```
Замінити на:
```js
/** Що можна глядачеві (кнопки рядка): змінити/видалити — своїм; закритим — нічого; показати пін — клік по рядку (`cmtrow`), мініатюра — `cmtshot`. Закрити/відкрити/доручити тут немає зовсім. */
export const PREVIEW_ACTIONS = { any: ["cmtshot"], own: ["cmtedit", "cmtdel"], closed: [] };
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
export const CMT_ACTS = ["comments", "cmtadd", "cmtshow", "cmtshot", "cmtedit", "cmteditsave", "cmteditcancel", "cmtdel", "cmtdelyes",
  "cmtdelno", "cmtsec", "cmtpins", ...REPLY_ACTS];
```
Замінити на:
```js
export const CMT_ACTS = ["comments", "cmtadd", "cmtrow", "cmtsearch", "cmtshot", "cmtedit", "cmteditsave", "cmteditcancel", "cmtdel", "cmtdelyes",
  "cmtdelno", "cmtsec", "cmtpins", ...REPLY_ACTS];

/** Номер рядка — бульбашка ДС, як у «Коментарях» оболонки (`cmtRowPin` в `app.js`): вирішений — `done`, інакше `paper`. Тонів «агент
 *  чекає» й «нове» превʼю не веде (піни сторінки їх тут теж не мають: `setPinState` викликає лише Deai), силуету агента нема — піни
 *  превʼю людські. Номера нема — порожньо (плитка з літерою автора). */
export function rowPin(c) {
  if (!c || !Number.isInteger(c.n) || c.n < 1) return "";
  return bubbleHTML({ n: c.n, tone: c.status === "resolved" ? "done" : "paper" });
}
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    open: false, active: true, adding: false, ready: false, readyDoc: null, snap: null, sel: null, query: "",
```
Замінити на:
```js
    open: false, active: true, adding: false, ready: false, readyDoc: null, snap: null, sel: null, query: "", searching: false, painting: false,
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js

  let restoring = false;
  function paint() {
```
Замінити на:
```js

  function paint() {
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
      expanded: st.expanded, filter: "all", dual: false, teamDown: null, fresh: null, down: null,
```
Замінити на:
```js
      expanded: st.expanded, teamDown: null, fresh: null, down: null,
      rows: true, preview: true, searching: st.searching || st.query !== "", pinHTML: rowPin,
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
      repliesOff: () => (repliesOn ? null : "off"),
    }) : "";
```
Замінити на:
```js
      repliesOff: () => (repliesOn ? null : "off"),
      /* Поле відповіді — поле ДС, як у «Коментарях» оболонки (рішення власника 04.12.2026): чернетка з `rdraft`, відкрите, поки
         `replying`; клавіші й кнопки — `attachReplyField` на `mount` (⌘↵ / Ctrl+↵, Esc). */
      replyFieldHTML: (c, open) => replyFieldHTML({ id: c.id, value: st.rdraft.get(c.id) || "", open, placeholder: t("cmtReplyPh"),
        sendLabel: t("cmtReplySend"), cancelLabel: t("cmtCancel") }),
    }) : "";
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    const rKind = inPanel ? ["cmt-rta", "cmt-redit"].find((k) => act.classList.contains(k)) : null;   // полів відповіді кілька — за `data-val`
    const keep = inPanel && (act.id === "cmt-q" || act.classList.contains("cmt-edit") || rKind)
      ? { sel: rKind ? `.${rKind}[data-val="${CSS.escape(act.dataset.val || "")}"]` : (act.id === "cmt-q" ? "#cmt-q" : ".cmt-edit"),
        range: [act.selectionStart, act.selectionEnd] }
      : (cfmSel ? { sel: cfmSel, range: [0, 0] } : null);
    const top = mount.querySelector(".cmt-body")?.scrollTop || 0;
    mount.hidden = !html;
    document.body.classList.toggle("with-cmt", !!html);
    mount.innerHTML = html;
    const body = mount.querySelector(".cmt-body");
    if (body && top) body.scrollTop = top;
    if (st.editing && st.draft != null) { const ed = mount.querySelector(".cmt-edit"); if (ed) ed.value = st.draft; }
    /* Те саме для відповідей: набране в полі відповіді й у правці відповіді переживає перемальовування (знімки приходять самі). */
    for (const ta of mount.querySelectorAll(".cmt-rta")) { const d = st.rdraft.get(ta.dataset.val); if (d != null) ta.value = d; }
    if (st.replyEdit && st.replyEditDraft != null) { const ed = mount.querySelector(".cmt-redit"); if (ed) ed.value = st.replyEditDraft; }
    if (keep) {
      const el = mount.querySelector(keep.sel);
      restoring = true;                // фокус, повернутий перемальовкою, — не «вхід у поле»: `focusin` його ігнорує (Esc не мусить знову розгортати поле)
      try { el?.focus(); } finally { restoring = false; }
```
Замінити на:
```js
    /* Полів відповіді кілька: поле ДС — за `data-reply-for`, правка відповіді — за `data-val` (`cid|rid`). */
    const rSel = !inPanel ? null
      : act.classList.contains("ds-reply__ta") ? `.ds-reply[data-reply-for="${CSS.escape(act.closest(".ds-reply")?.dataset.replyFor || "")}"] .ds-reply__ta`
        : act.classList.contains("cmt-redit") ? `.cmt-redit[data-val="${CSS.escape(act.dataset.val || "")}"]` : null;
    const keep = inPanel && (act.id === "cmt-q" || act.classList.contains("cmt-edit") || rSel)
      ? { sel: rSel || (act.id === "cmt-q" ? "#cmt-q" : ".cmt-edit"), range: [act.selectionStart, act.selectionEnd] }
      : (cfmSel ? { sel: cfmSel, range: [0, 0] }
        : (inPanel && act.classList.contains("cmt-row") ? { sel: `.cmt-row[data-cid="${CSS.escape(act.dataset.cid || "")}"]`, range: [0, 0] } : null));   // фокус на самому рядку (Enter/↑/↓) переживає перемальовку
    const top = mount.querySelector(".cmt-body")?.scrollTop || 0;
    mount.hidden = !html;
    document.body.classList.toggle("with-cmt", !!html);
    st.painting = true;                 // заміна вузлів — не втрата фокусу пошуку (`comments-rows.js`)
    try { mount.innerHTML = html; } finally { st.painting = false; }
    const body = mount.querySelector(".cmt-body");
    if (body && top) body.scrollTop = top;
    if (st.editing && st.draft != null) { const ed = mount.querySelector(".cmt-edit"); if (ed) ed.value = st.draft; }
    /* Те саме для правки відповіді (чернетку поля відповіді несе сама розмітка — `value` з `rdraft`): переживає перемальовування. */
    if (st.replyEdit && st.replyEditDraft != null) { const ed = mount.querySelector(".cmt-redit"); if (ed) ed.value = st.replyEditDraft; }
    if (keep) {
      const el = mount.querySelector(keep.sel);
      el?.focus();
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
      reset();
      if (st.adding) { try { layer()?.setCommentMode(false); } catch (e) { /* рамка пішла */ } }
```
Замінити на:
```js
      reset();
      st.searching = false;
      if (st.adding) { try { layer()?.setCommentMode(false); } catch (e) { /* рамка пішла */ } }
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    /* Пін іншої сторінки: превʼю не веде туди, тож лишається знімок (якщо він є; `openShot` без нього мовчить). */
    cmtshow: (id) => { st.sel = id; try { if (layer()?.focus(id) === false) layer()?.openShot(id); } catch (e) { /* рамка пішла */ } paint(); },
```
Замінити на:
```js
    /* Клік чи Enter по рядку: вибрати й показати пін; повторний — згорнути (як `cmtrow` оболонки). Пін іншої сторінки: превʼю не веде
       туди, тож лишається знімок (якщо він є; `openShot` без нього мовчить). Вміст рядка (`cmtkeep`) обробника НЕ має. */
    cmtrow: (id) => {
      if (st.sel === id) { st.sel = null; paint(); return; }
      st.sel = id; try { if (layer()?.focus(id) === false) layer()?.openShot(id); } catch (e) { /* рамка пішла */ } paint();
    },
    cmtsearch: () => {
      if (st.searching || st.query !== "") { st.searching = false; st.query = ""; paint(); return; }
      st.searching = true; paint(); mount.querySelector("#cmt-q")?.focus();
    },
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
      st.replying = id; paint(); mount.querySelector(`.cmt-rta[data-val="${CSS.escape(id)}"]`)?.focus();
    },
    cmtreplysend: async (id) => {
      const text = String(mount.querySelector(`.cmt-rta[data-val="${CSS.escape(id)}"]`)?.value ?? st.rdraft.get(id) ?? "").trim();
```
Замінити на:
```js
      st.replying = id; paint(); replyTa(id)?.focus();
    },
    cmtreplysend: async (id) => {
      const text = String(replyTa(id)?.value ?? st.rdraft.get(id) ?? "").trim();
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
        if (!(await ensureName({ focusBack: () => mount.querySelector(`.cmt-rta[data-val="${CSS.escape(id)}"]`) }))) return;
```
Замінити на:
```js
        if (!(await ensureName({ focusBack: () => replyTa(id) }))) return;
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
  /** Можна відповісти під `id`: коментар відкритий у знімку й відповіді ввімкнені. */
  function replyOpenOk(id) {
```
Замінити на:
```js
  /** Можна відповісти під `id`: коментар відкритий у знімку й відповіді ввімкнені. */
  /** Поле набору відповіді під коментарем `id` (поле ДС) або `null`. */
  const replyTa = (id) => mount.querySelector(`.ds-reply[data-reply-for="${CSS.escape(id)}"] .ds-reply__ta`);
  function replyOpenOk(id) {
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    if (ev.target.classList?.contains("cmt-edit")) { st.draft = ev.target.value; return; }
    /* Набір у полі знову розгортає рядок: після Esc фокус лишається в полі, а `focusin` вдруге не спрацює. */
    if (ev.target.classList?.contains("cmt-rta")) { st.rdraft.set(ev.target.dataset.val, ev.target.value); armReplyBox(ev.target); return; }
    if (ev.target.classList?.contains("cmt-redit")) { st.replyEditDraft = ev.target.value; return; }
```
Замінити на:
```js
    if (ev.target.classList?.contains("cmt-edit")) { st.draft = ev.target.value; return; }
    if (ev.target.classList?.contains("cmt-redit")) { st.replyEditDraft = ev.target.value; return; }
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
  /* Фокус у полі відповіді відкриває рядок «Надіслати / Скасувати» (у розгорнутій гілці з відповідями поле стоїть без нього): `replying` = цей
     коментар, `cmt-rbox--on` ставимо прямо, БЕЗ перемальовки — вона замінила б textarea посеред mousedown і згубила б каретку. */
  function armReplyBox(ta) {
    const id = ta.dataset.val;
    if (!replyOpenOk(id) || st.replying === id) return;
    st.replying = id;
    const box = ta.closest?.(".cmt-rbox");
    for (const b of mount.querySelectorAll(".cmt-rbox--on")) if (b !== box) b.classList.remove("cmt-rbox--on");   // розгорнутий рядок — один
    box?.classList.add("cmt-rbox--on");
  }
  mount.addEventListener("focusin", (ev) => {
    if (restoring) return;
    const ta = ev.target.closest?.(".cmt-rta");
    if (ta) armReplyBox(ta);
```
Замінити на:
```js
  /* Рядки й пошук — спільний модуль з «Коментарями» оболонки: Enter/Пробіл і ↑/↓ на рядку, Esc у пошуку, порожній пошук без фокуса закривається. */
  attachCommentRows(mount, {
    searching: () => st.searching,
    painting: () => st.painting,
    closeSearch: () => { st.searching = false; paint(); },
    clearSearch: () => { st.searching = false; st.query = ""; paint(); },
    onRow: (id) => actions.cmtrow(id),
  });
  /* Поле відповіді ДС (як у «Коментарях» оболонки): відкриття на фокусі, ріст, ⌘↵ / Ctrl+↵ і Esc — у самому полі. Набір веде чернетку
     й тримає поле відкритим після перемальовки (`replying`); «Надіслати» й «Скасувати» — ті самі дії, що й раніше. */
  attachReplyField(mount, {
    onSend: (id) => actions.cmtreplysend(id),
    onCancel: (id) => actions.cmtreplycancel(id),
    onDraft: (id, text) => { st.rdraft.set(id, text); if (replyOpenOk(id)) st.replying = id; },
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    const ta = ev.target.closest?.(".cmt-edit, .cmt-rta, .cmt-redit");
    if (!ta) return;
    const [save, cancel] = ta.classList.contains("cmt-rta") ? ["cmtreplysend", "cmtreplycancel"]
      : ta.classList.contains("cmt-redit") ? ["cmtreditsave", "cmtreditcancel"] : ["cmteditsave", "cmteditcancel"];
```
Замінити на:
```js
    const ta = ev.target.closest?.(".cmt-edit, .cmt-redit");
    if (!ta) return;
    const [save, cancel] = ta.classList.contains("cmt-redit") ? ["cmtreditsave", "cmtreditcancel"] : ["cmteditsave", "cmteditcancel"];
```

- [ ] **Крок 6: зелений.** Юніт-прогін → `# pass 4313`, `# fail 0`. Python → `OK`. Більше ніде старого поля й `cmtshow` у превʼю:
  ```bash
  git grep -n -E 'cmtshow|cmt-rta|armReplyBox' -- app/ext-comments.js app/ext-shell.js
  ```
  → порожньо.

- [ ] **Крок 7: зелений живий.** По одному: `preview-comments` (31 тест), `preview-follow`, `preview-inspector` → без падінь.

- [ ] **Крок 8: коміт.**
  ```bash
  git add tests/ext-comments.test.mjs tests/comments-rows.test.mjs tests/live/preview-comments.test.mjs app/ext-comments.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(preview): панель коментарів превʼю — рядки оболонки (рішення власника 04.12.2026, варіант A): номер-бульбашка ДС, поле відповіді ДС під вибраним рядком, клік по рядку показує пін, пошук і клавіші — спільний модуль; права глядача ті самі" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ext-comments.test.mjs tests/comments-rows.test.mjs tests/live/preview-comments.test.mjs app/ext-comments.js
  ```

- [ ] **Крок 9: свідок.** Повторний клік по рядку більше не згортає:
  ```bash
  perl -pi -e 's/      if \(st\.sel === id\) \{ st\.sel = null; paint\(\); return; \}\n//' app/ext-comments.js && node --test tests/ext-comments.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … cmtrow: вибирає рядок і показує пін…`. Потім `git checkout -- app/ext-comments.js` → той самий файл зелений.

---

## Завдання 5: клік по «Коментарях» одразу вмикає додавання

Власник 04.12.2026: у превʼю важко почати коментувати — «+» треба шукати вгорі панелі. Тепер відкриття панелі (кнопка «Коментарі» чи C) одразу вмикає додавання, «+» натиснутий; ще раз «+» — вимикає. З відомим імʼям так було й до плану (`armOpen`). Імені нема — діалог імені оболонки одразу на першому відкритті; «Скасувати» — лише читання, і до перезавантаження відкриття більше не питає («+» і відповідь питають, як і раніше). Панель, яку відкрив вибір піна в макеті, як і раніше, імені не питає.

**Файли:**
- Змінити: `tests/ext-comments.test.mjs`, `tests/live/preview-comments.test.mjs`, `tests/live/preview-follow.test.mjs`, `tests/live/preview-inspector.test.mjs`, `app/ext-comments.js`

- [ ] **Крок 1: юніт-тест.** У `tests/ext-comments.test.mjs` — свідок перемикача «+» з відомим імʼям:

<!-- replace: tests/ext-comments.test.mjs -->
Знайти:
```js
    assert.equal(rowPin(c), shell(c, false), JSON.stringify(c));
  }
});
```
Замінити на:
```js
    assert.equal(rowPin(c), shell(c, false), JSON.stringify(c));
  }
});

test("відкриття панелі з відомим імʼям вмикає додавання, «+» натиснутий; «+» — перемикач; вимкнене «+» нова сторінка не вмикає; нове відкриття — знову ввімкнене (рішення власника 04.12.2026)", async () => {
  setLang("uk");
  const h = harness({ snap: { iteration: "1", comments: [] } });
  const modes = [];
  h.layer.setCommentMode = (on) => { modes.push(on); };
  const pressed = () => /<button[^>]*data-act="cmtadd"[^>]*aria-pressed="(true|false)"/.exec(h.mount.innerHTML)?.[1];
  try {
    h.post({ ev: "ready" });
    h.ctl.setOpen(true);
    assert.deepEqual([modes, pressed()], [[true], "true"], "відкриття не ввімкнуло додавання");
    await h.ctl.actions.cmtadd();
    assert.deepEqual([modes, pressed()], [[true, false], "false"], "«+» не вимкнув");
    h.post({ ev: "ready" });                                 // нова сторінка: вимкнене глядачем лишається вимкненим
    assert.deepEqual([modes, pressed()], [[true, false], "false"], "нова сторінка ввімкнула додавання попри «+»");
    await h.ctl.actions.cmtadd();
    assert.deepEqual([modes, pressed()], [[true, false, true], "true"], "другий «+» не ввімкнув");
    h.ctl.setOpen(false);
    h.ctl.setOpen(true);
    assert.deepEqual([modes, pressed()], [[true, false, true, false, true], "true"], "закрити й відкрити — додавання не ввімкнулось знову");
  } finally { h.done(); }
});
```

- [ ] **Крок 2: юніт-прогін** → `# pass 4314`, `# fail 0`. Новий тест зелений і до коду: з відомим імʼям відкриття вмикало додавання й до плану. Діалог на відкритті перевіряють живі тести (крок 4).

- [ ] **Крок 3: живі тести.** У `tests/live/preview-comments.test.mjs` — помічник `openPanel` (відкрити C; без імені — ввести імʼя чи «Скасувати»), тести 2, 11, 13:

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
/** Вибрати рядок (клік по тексту, як в оболонці); вибраний не чіпаємо — повторний клік згорнув би. Повертає локатор рядка. */
const openRow = async (page, cid) => {
  if (!(await panelOpen(page))) await page.keyboard.press("c");
```
Замінити на:
```js
/** Відкрити панель клавішею C. Без імені перше відкриття саме питає його (рішення власника 04.12.2026): `name` — ввести й «Зберегти»
 *  (додавання вмикається); без `name` — «Скасувати» (панель лише читає; до перезавантаження відкриття більше не питає). Повертає, чи питали. */
async function openPanel(page, { name } = {}) {
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true, "C не відкрила панель");
  const dlg = page.locator(".cv-ask--form");
  if (!(await dlg.count())) return false;
  if (name) await page.fill('.cv-ask--form input[name="name"]', name);
  await page.click(`.cv-ask--form button[data-a="${name ? "ok" : "cancel"}"]`);
  await dlg.waitFor({ state: "detached" });
  return true;
}
/** Вибрати рядок (клік по тексту, як в оболонці); вибраний не чіпаємо — повторний клік згорнув би. Повертає локатор рядка. */
const openRow = async (page, cid) => {
  if (!(await panelOpen(page))) await openPanel(page);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
/** Додати коментар: «+» → (ім'я) → клік по заголовку в рамці → текст → «Comment». Повертає рядок memo. */
async function addComment(o, env, text, { name = "Тест", expectDialog = true } = {}) {
  const { page, frame } = o;
  if (!(await panelOpen(page))) await page.keyboard.press("c");
  await page.locator('#cmt-panel [data-act="cmtadd"]').click();
  if (expectDialog) {
    await page.locator(".cv-ask--form").waitFor();
    await page.fill('.cv-ask--form input[name="name"]', name);
    await page.click('.cv-ask--form button[data-a="ok"]');
    await page.locator(".cv-ask--form").waitFor({ state: "detached" });
```
Замінити на:
```js
/** Додати коментар: панель (без імені відкриття саме питає його й вмикає додавання) або «+» → (ім'я) → клік по заголовку в рамці →
 *  текст → «Comment». Повертає рядок memo. */
async function addComment(o, env, text, { name = "Тест", expectDialog = true } = {}) {
  const { page, frame } = o;
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  if (!(await panelOpen(page))) await openPanel(page, { name });
  if ((await add.getAttribute("aria-pressed")) !== "true") {
    await add.click();
    if (expectDialog) {
      await page.locator(".cv-ask--form").waitFor();
      await page.fill('.cv-ask--form input[name="name"]', name);
      await page.click('.cv-ask--form button[data-a="ok"]');
      await page.locator(".cv-ask--form").waitFor({ state: "detached" });
    }
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), false, "панель відкрита до натискання");
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true, "C не відкрила панель");
  assert.equal(await btn.getAttribute("aria-pressed"), "true");
```
Замінити на:
```js
  assert.equal(await panelOpen(page), false, "панель відкрита до натискання");
  await openPanel(page);
  assert.equal(await btn.getAttribute("aria-pressed"), "true");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("2: імʼя питаємо один раз — лише перед першим додаванням; «Скасувати» не вмикає додавання; потім свій рядок із «Змінити»/«Видалити»", async (t) => {
```
Замінити на:
```js
test("2: імені нема — перше відкриття панелі одразу питає імʼя (рішення власника 04.12.2026); «Скасувати» — лише читання, відкриття більше не питає, «+» питає; порожнє не приймає; «Зберегти» — свій рядок із «Змінити»/«Видалити»", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  // відкриття панелі імені НЕ питає
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "імʼя питали на відкритті панелі");
  assert.equal(await ls(page, USER_KEY), null);

  // «Скасувати»: додавання не вмикається, імʼя не записано
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  await add.click();
  const dlg = page.locator(".cv-ask--form");
  await dlg.waitFor();
```
Замінити на:
```js
  // відкриття панелі без імені одразу питає його
  await page.keyboard.press("c");
  const dlg = page.locator(".cv-ask--form");
  await dlg.waitFor();
  assert.equal(await panelOpen(page), true, "діалог імені без панелі");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await dlg.waitFor({ state: "detached" });
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), false, "скасування увімкнуло додавання");
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  assert.equal(await ls(page, USER_KEY), null, "скасування записало імʼя");

  // порожнє імʼя діалог не приймає
```
Замінити на:
```js

  // «Скасувати»: панель лишається й лише читає, імʼя не записано
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await dlg.waitFor({ state: "detached" });
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  assert.equal(await panelOpen(page), true, "«Скасувати» закрило панель");
  assert.equal(await frame.evaluate(() => !!window.CommentLayer.commentMode), false, "скасування увімкнуло додавання");
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  assert.equal(await ls(page, USER_KEY), null, "скасування записало імʼя");
  // закрити й відкрити: після «Скасувати» відкриття вже не питає (до перезавантаження сторінки)
  await page.keyboard.press("c");
  await page.keyboard.press("c");
  assert.equal(await panelOpen(page), true);
  await sleep(300);
  assert.equal(await dlg.count(), 0, "відкриття спитало імʼя вдруге після «Скасувати»");
  assert.equal(await add.getAttribute("aria-pressed"), "false");

  // «+» питає; порожнє імʼя діалог не приймає
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page } = o;
  await page.keyboard.press("c");
  await until(async () => (await rows(page)).length === 2, "рядки першої сторінки");
```
Замінити на:
```js
  const { page } = o;
  await openPanel(page);
  await until(async () => (await rows(page)).length === 2, "рядки першої сторінки");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("11: імені нема — панель лише читає; «+» питає імʼя ОДИН раз; далі відкриття панелі вмикає додавання одразу", async (t) => {
```
Замінити на:
```js
test("11: імені нема — перше відкриття панелі питає імʼя; «Зберегти» вмикає додавання й натискає «+»; «+» вимикає, ще раз — вмикає без діалогу; закрити й відкрити — додавання одразу", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  await add.waitFor();
  assert.equal(await mode(frame), false, "без імені панель увімкнула додавання");
  assert.equal(await add.getAttribute("aria-pressed"), "false");
  /* Підказка — після «Коментатор завантажується…»: коментатор у фреймі готовий трохи пізніше за «+» (0.33.0: оболонка вантажить
     на модуль більше), тож чекаємо її, а не читаємо миттєво. */
  await until(async () => /Натисніть «\+», щоб залишити коментар\./.test(await page.locator("#cmt-panel .cmt-body").innerText()),
    "панель без імені не показала підказку «+»");
  await add.click();
  await page.locator(".cv-ask--form").waitFor();
  await page.fill('.cv-ask--form input[name="name"]', "Нова Людина");
  await page.click('.cv-ask--form button[data-a="ok"]');
  await until(() => mode(frame), "після імені додавання не ввімкнулось");
  assert.match(await page.locator("#cmt-panel .cmt-body").innerText(), /Натисніть на макет, щоб залишити\./);
```
Замінити на:
```js
  const add = page.locator('#cmt-panel [data-act="cmtadd"]');
  const hint = (re, what) => until(async () => re.test(await page.locator("#cmt-panel .cmt-body").innerText()), what);
  assert.equal(await openPanel(page, { name: "Нова Людина" }), true, "перше відкриття без імені не спитало його");
  assert.equal(await ls(page, USER_KEY), "Нова Людина");
  await until(() => mode(frame), "після імені додавання не ввімкнулось");
  assert.equal(await add.getAttribute("aria-pressed"), "true");
  /* Підказки — після «Коментатор завантажується…»: коментатор у фреймі готовий трохи пізніше за «+» (0.33.0: оболонка вантажить
     на модуль більше), тож чекаємо їх, а не читаємо миттєво. */
  await hint(/Натисніть на макет, щоб залишити\./, "ввімкнене додавання без підказки «на макет»");
  // «+» — перемикач: вимикає, ще раз — вмикає, діалогу нема
  await add.click();
  await until(async () => !(await mode(frame)) && (await add.getAttribute("aria-pressed")) === "false", "«+» не вимкнув додавання");
  await hint(/Натисніть «\+», щоб залишити коментар\./, "вимкнене додавання без підказки «+»");
  await add.click();
  await until(async () => (await mode(frame)) && (await add.getAttribute("aria-pressed")) === "true", "другий «+» не ввімкнув додавання");
  assert.equal(await page.locator(".cv-ask--form").count(), 0, "«+» спитав імʼя, хоч воно є");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
test("13: старе «Anonymous» у сховищі — не імʼя: панель не армиться, «+» питає, діалог без передзаповнення", async (t) => {
```
Замінити на:
```js
test("13: старе «Anonymous» у сховищі — не імʼя: відкриття панелі питає, діалог без передзаповнення, додавання не ввімкнене", async (t) => {
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  await sleep(500);
  assert.equal(await mode(frame), false, "«Anonymous» прийняли за імʼя");
  await page.locator('#cmt-panel [data-act="cmtadd"]').click();
  await page.locator(".cv-ask--form").waitFor();
  assert.equal(await page.inputValue('.cv-ask--form input[name="name"]'), "");
```
Замінити на:
```js
  await page.locator(".cv-ask--form").waitFor();
  assert.equal(await page.inputValue('.cv-ask--form input[name="name"]'), "");
  assert.equal(await mode(frame), false, "«Anonymous» прийняли за імʼя");
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page, frame } = o;
  await page.keyboard.press("c");
  const show = page.locator(`${rowSel("seed-open")} .ag-t`);
```
Замінити на:
```js
  const { page, frame } = o;
  await openPanel(page);
  const show = page.locator(`${rowSel("seed-open")} .ag-t`);
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page } = o;
  await page.keyboard.press("c");
  await page.locator(rowSel("seed-open")).waitFor();
```
Замінити на:
```js
  const { page } = o;
  await openPanel(page);
  await page.locator(rowSel("seed-open")).waitFor();
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
  const { page, frame } = o;
  await page.keyboard.press("c");
  await page.locator(rowSel("seed-open")).waitFor();
```
Замінити на:
```js
  const { page, frame } = o;
  await openPanel(page);
  await page.locator(rowSel("seed-open")).waitFor();
```

У `tests/live/preview-follow.test.mjs` (тест 5):

<!-- replace: tests/live/preview-follow.test.mjs -->
Знайти:
```js
test("5: імені нема — перехід за посиланням додавання не вмикає і імені не питає", async (t) => {
```
Замінити на:
```js
test("5: імені нема, діалог відкриття скасовано — перехід за посиланням додавання не вмикає і імені не питає", async (t) => {
```

<!-- replace: tests/live/preview-follow.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  await frame.locator("#to-poshuk").click();
```
Замінити на:
```js
  await page.keyboard.press("c");
  await page.locator(".cv-ask--form").waitFor();             // перше відкриття без імені питає його (рішення власника 04.12.2026)
  await page.click('.cv-ask--form button[data-a="cancel"]');
  await page.locator(".cv-ask--form").waitFor({ state: "detached" });
  await frame.locator("#to-poshuk").click();
```

У `tests/live/preview-inspector.test.mjs` (тест 6):

<!-- replace: tests/live/preview-inspector.test.mjs -->
Знайти:
```js
    // і коментарі: відкриті + акорд → закриті
    await focusShell(page);
    await page.keyboard.press("c");
    await until(() => cmtShown(page), "коментарі");
```
Замінити на:
```js
    // і коментарі: відкриті + акорд → закриті (імені нема: діалог відкриття скасовуємо, рішення власника 04.12.2026)
    await focusShell(page);
    await page.keyboard.press("c");
    await until(() => cmtShown(page), "коментарі");
    await page.locator(".cv-ask--form").waitFor();
    await page.click('.cv-ask--form button[data-a="cancel"]');
    await page.locator(".cv-ask--form").waitFor({ state: "detached" });
```

- [ ] **Крок 4: червоний живий.** По одному; усі падіння — `waiting for locator('.cv-ask--form')`: відкриття без імені ще не питає.
  - `preview-comments` → `# pass 28`, `# fail 3`: 2, 11, 13;
  - `preview-follow` → `# pass 7`, `# fail 1`: 5;
  - `preview-inspector` → `# pass 8`, `# fail 1`: 6.

- [ ] **Крок 5: код.** У `app/ext-comments.js`:

<!-- replace: app/ext-comments.js -->
Знайти:
```js
    userOff: false,
  };
```
Замінити на:
```js
    userOff: false,
    /* «Скасувати» в діалозі імені, що його спитало ВІДКРИТТЯ панелі: до перезавантаження сторінки відкриття більше не питає
       (лише читання); «+» і відповідь питають, як і раніше. */
    nameNo: false,
  };
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
      armOpen();
    }
```
Замінити на:
```js
      armOpen();
    } else if (st.active && !st.nameNo) {
      armAfterName();
    }
```

<!-- replace: app/ext-comments.js -->
Знайти:
```js
  /** Як у Deai: відкрита панель = режим додавання, але лише коли імʼя вже відоме (без нього — тільки читання, «+» спитає). */
```
Замінити на:
```js
  /** Перше відкриття панелі без імені (рішення власника 04.12.2026, замість правила 20.11 «не на відкритті»): одразу діалог імені.
   *  «Зберегти» — додавання ввімкнене, «+» натиснутий; «Скасувати» — панель лише читає (`nameNo`). Діалог — оболонки, як у «+». */
  async function armAfterName() {
    if (!(await ensureName())) { st.nameNo = true; return; }
    if (visible() && !st.adding && !st.userOff) { armOpen(); paint(); }   // за діалог панель могли закрити
  }

  /** Як у Deai: відкрита панель = режим додавання; імені нема — спершу діалог (`armAfterName`), без нього — тільки читання. */
```

- [ ] **Крок 6: зелений.** Юніт-прогін → `# pass 4314`, `# fail 0`. Живі по одному: `preview-comments` (31 тест), `preview-follow` (8), `preview-inspector` (9) → без падінь.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ext-comments.test.mjs tests/live/preview-comments.test.mjs tests/live/preview-follow.test.mjs tests/live/preview-inspector.test.mjs app/ext-comments.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(preview): клік по «Коментарях» одразу вмикає додавання, «+» натиснутий (рішення власника 04.12.2026); імені нема — діалог імені на першому відкритті, «Скасувати» — лише читання до перезавантаження" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ext-comments.test.mjs tests/live/preview-comments.test.mjs tests/live/preview-follow.test.mjs tests/live/preview-inspector.test.mjs app/ext-comments.js
  ```

- [ ] **Крок 8: свідки.**
  - Юніт: «+» вимкнув, а нова сторінка вмикає знову:
    ```bash
    perl -ni -e 'print unless /^    st\.userOff = !on;$/' app/ext-comments.js && node --test tests/ext-comments.test.mjs 2>&1 | grep -E '^# fail|^not ok'
    ```
    → `# fail 1`, `not ok … відкриття панелі з відомим імʼям вмикає додавання…`. Потім `git checkout -- app/ext-comments.js` → той самий файл зелений.
  - Живий: відкриття без імені знову не питає (лише тест 11):
    ```bash
    perl -0pi -e 's/    \} else if \(st\.active && !st\.nameNo\) \{\n      armAfterName\(\);\n//' app/ext-comments.js && git diff --stat
    L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done && L=1; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test --test-name-pattern="^11: " tests/live/preview-comments.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'; [ -n "$L" ] && rmdir /tmp/deai-live.lock
    ```
    → `app/ext-comments.js | 2 --`; `# pass 0`, `# fail 1`, `not ok … 11: імені нема — перше відкриття панелі питає імʼя…`. Потім `git checkout -- app/ext-comments.js`; той самий тест → `# pass 1`, `# fail 0`.

---

## Звіт виконавця

- SHA кожного коміту; числа юніт-прогону кожного кроку «червоний» / «зелений» і свідків; Python кроків 1.4, 2.5, 4.6.
- Перелік живих файлів кроків 2.8, 4.4, 4.7, 5.4, 5.6 і живого свідка 5.8 з результатом кожного.
- `git diff --stat f0d33c9..HEAD` — лише файли з карти й таблиці погодження.

## Поза планом

- **Картки панелі «Коментарі»** (`commentsPanelHTML` без `rows`: `cardHTML`, `foldHTML`, фільтр адресатів) і стара скринька відповіді (`.cmt-rbox`, `.cmt-rta`, `.cmt-rhint`, ключ `cmtReplyHint`) після цього плану викликачів не мають і на екрані ніде не зʼявляються. Прибрати їх — окремим кроком після 0.41: це `app/styles.css`, `app/i18n.js` і еталон `_comments-view-golden.json`.
- **Esc на питанні «Видалити коментар?» у превʼю** питання не знімає (знімає клік повз нього), як і до плану; в оболонці Esc його знімає. Рядків це не стосується — окремим рішенням.
- **Тони «агент чекає» й «нове» в рядках превʼю** — нема: піни сторінки превʼю їх теж не мають (`setPinState` викликає лише Deai).
