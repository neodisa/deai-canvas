# Visual v2 — піни коментарів, план B: пін на сторінці й панелі застосунку (продукт)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** продуктова частина рішення власника 01.12.2026 про піни (спека `docs/superpowers/specs/2026-12-01-comment-pins-design.md`, розділи 2 і 4): пін коментатора стає бульбашкою з гострим кутом у точці коментаря — папір, чорнило, бурштин лише «агент чекає твоєї відповіді»; застосунок передає шару стан пінів; номер рядка в панелях «Коментарі» й «Агент» — бульбашка ДС того ж тону; обидва поля відповіді — поле ДС.

**Архітектура:** коментатор (`commenter/src/comment-layer.js`, тіньовий DOM) малює пін сам, своєю копією паперу, чорнила й бурштину (принцип 6 — без `tokens.css`; тест звіряє копію з токенами ДС), і отримує новий метод `setPinState({ fresh, ask, selected })` — повний стан, який шар лише застосовує класами. Застосунок рахує цей стан в одній функції `paintPinStates()` (`app/app.js`). `comments-view.js` їде в превʼю й ДС не імпортує: бульбашку й поле йому подає викликач хуками `pinHTML` і `replyFieldHTML` (так само, як сьогодні `markHTML`); без хуків розмітка байт у байт та сама. Превʼю хуків не передає: нові піни воно отримує спільним бандлом коментатора, а рядки й поле його панелі лишаються старими — відомий розрив (див. «Поза планом»). Панель «Агент» (`flow-edits-view.js`, лише застосунок) бере `bubbleHTML` і `attachReplyField` напряму.

**Стек:** ES-модулі без збирача, `esbuild` 0.25.12 (бандл коментатора), CSS, `node --test`, Playwright (chromium).

**Передумови:**
- **База** — `feat/visual-v2-int` після хвилі 4 (острівець), кадрів і плану A (`ds-bubble.js`, `ds-reply.js`, `--ds-pin-paper`, `--ds-pin-ink`). Блоки цієї версії зібрано над справжнім int `dcecf07` (хвиля 4 і `fix/shell-small` уже влиті) + план A; кадрів у цій базі ще нема. Кадри правлять `app/app.js`, `app/styles.css` і `tests/_ds-ratchet.json`: коли їх і план A влито, сесія Visual v2 наново генерує й звіряє кожен блок «Знайти» та числа на тій базі — **виконувати лише версію плану, яку контролер переслав разом зі слотом**.
- **`ds.css` уже в застосунку** — його ставить хвиля 4 (завдання 4: `app/index.html`, тест `ds-wiring` «інструмент: index.html вантажить ds.css після tokens.css і перед styles.css (острівець хвилі 4)»). Цей план посилання не додає й `app/index.html` не править; перевірка — крок 1.0.
- **Бандл коментатора** — лише з джерел цього дерева, на поточній базі (крок 1.4). Готового бандла план не везе. `fix/shell-small` уже в базі (⌘/Ctrl+Enter у композиторі макета, `065bf8a`, `commenter/src/comment-layer.js`): блоки «Знайти» завдання 1 зібрано поверх його правки, а бандл містить обидві.

---

## Спільні правила

- **Гілка** — нова гілка від `feat/visual-v2-int` з уже влитим планом A. План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
- **Чиї файли.** Це файли контролера Флоу. Правити лише файли з карти нижче і лише ті правки, що є в таблиці погодження з позначкою «погоджено». Жодної правки `app/i18n.js`, `app/island.js`, `app/shell-palette.js`, `app/index.html` (посилання на `ds.css` — хвиля 4), `app/serve.py`, `app/ext-comments.js`, `app/agent-mark.js` (лише його API), файлів ДС (`app/ds*.js`, `app/ds.css`, `app/tokens.css`), готового бандла з іншої гілки.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. Кілька блоків поспіль для одного файлу — по черзі, згори вниз. «Створити» — новий файл рівно з блоку.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Юніт-прогін** у кожному кроці «червоний» / «зелений» — увесь набір node (сім секунд):
  ```bash
  node --test tests/*.test.mjs commenter/test/*.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'
  ```
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською. Нових ключів `i18n.js` план не додає (поле бере наявні `cmtReplyPh`, `cmtReplySend`, `cmtCancel`, `cmtReplyHint`, `agReply`, `agSend`). Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Погодження контролера

Запит контролера: «Plan B (product): the pin look and states in `commenter/src/comment-layer.js`, `ICON_OF.pin` in `app/flow-edits-view.js`, wiring the reply field into the app panel, if needed». Рядки 1–2 погоджено наперед; рядки 3, 4, 6–11 контролер погодив 02.12.2026 з умовами, що вже внесені в цю версію: посилання на `ds.css` ставить хвиля 4 (рядок 5 знято, лишилась перевірка передумови); бандл коментатора — з джерел на поточній базі, поверх `fix/shell-small`; поле «Коментарів» тримає рівно ⌘↵ — надіслати, Esc — вийти, а форма «Агента» — звичайний Enter (`enterSends`); `.ag-rep` / `.ag-send` прибираються, лише якщо `grep` не знаходить інших користувачів (крок 5.4); розрив превʼю записано з наступним кроком («Поза планом»).

| # | Файл | Правка | Завдання | Погодження |
|---|---|---|---|---|
| 1 | `commenter/src/comment-layer.js`, бандл `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | вигляд і стани піна: бульбашка з гострим кутом у точці, власна палітра `--pp` / `--pi` / `--pa`, марка адресата (`mark`), `setPinState`; кластер — один пін із гліфом; прибрано `_audColor` (інлайн-фон за `audiences[i].color`) і фіолетовий `.root.local .pin`; бандл — лише збірка з джерел | 1 | погоджено (запит) |
| 2 | `app/flow-edits-view.js` | `ICON_OF.pin` → міні-пін: `pinIcon`, `PIN_TONE`, імпорт `ds-bubble.js` | 3 | погоджено (запит) |
| 3 | `app/app.js` | `pinNews` у `cmtNewsUpdate`, функція `paintPinStates()`, виклик у кінці `paintComments()` і в гілці `select` `onCommentsEvent` | 2 | погоджено 02.12 |
| 4 | `app/app.js` | `cmtRowPin` + опція `pinHTML` у `paintComments`, імпорт `ds-bubble.js` | 3 | погоджено 02.12 |
| 5 | `app/index.html` | ~~посилання на `ds.css`~~ — **знято**: його ставить хвиля 4; тут лише перевірка передумови (крок 1.0) | — | знято 02.12 |
| 6 | `app/styles.css` | `.ag-ic--bubble{background:none}` | 3 | погоджено 02.12 |
| 7 | `app/comments-view.js` | хуки `pinHTML(c, fresh)` (іконка рядка) і `replyFieldHTML(c, open)` (поле); без хуків розмітка та сама (панель превʼю хуків не передає); юніт-страж: модуль не імпортує жодного `ds-*.js` | 3, 4 | погоджено 02.12 |
| 8 | `app/app.js` | поле відповіді «Коментарів»: `cmtReplyField`, опція `replyFieldHTML`, `attachReplyField(cmtEl, …)` без `enterSends` — рівно ⌘↵ / Ctrl+↵ надсилає, Esc виходить, Enter — новий рядок; `armReply`, слухач `focusout`; прибрано `armReplyBox` і обробники `.cmt-rta` (превʼю тримає свої в `ext-comments.js`) | 4 | погоджено 02.12 |
| 9 | `app/styles.css` | `.cmt-thread>.ds-reply{margin-top:6px}` | 4 | погоджено 02.12 |
| 10 | `app/flow-edits-view.js` | поле відповіді «Агента» (форма Флоу) — поле ДС з `enterSends`: звичайний Enter надсилає, Shift+Enter — рядок; `bindAgentPanel` через `attachReplyField`; прибрано `autosize` і `.ag-send` | 5 | погоджено 02.12 |
| 11 | `app/styles.css`, `tests/_ds-ratchet.json` | прибрати `.ag-rep*`, `.ag-send*` (6 правил) і `.ag-rep textarea::placeholder` — **лише якщо** `git grep` у кроці 5.4 не знаходить інших користувачів; додати `.ag-m>.ds-reply{margin-top:9px}`; храповик `font-size` опускається | 5 | погоджено 02.12 (з умовою `grep`) |
| — | `app/serve.py` (`SHELL_MODULES`, `PAGES_PREVIEW_PAGE`), `app/ext-comments.js` | **нічого**. Піни превʼю міняються разом зі спільним бандлом коментатора; рядки й поле панелі превʼю лишаються старими — відомий розрив («Поза планом») | — | — |

## Що міняється

### Пін коментатора (`commenter/src/comment-layer.js`)

- Форма: 24 px заввишки, `border-radius:12px 12px 12px 2px` — гострий нижній лівий кут стоїть на точці коментаря (`transform:translate(0,-100%)`, `transform-origin:0 100%`); номер `600 12/1`, цифри табличні; на мобільному — 30 px.
- Палітра — у `.root`: `--pp:#FDFDFD`, `--pi:#181818`, `--pa:#EFBA64` (hex-копії `--ds-pin-paper`, `--ds-pin-ink`, `--ds-warn`; тест `commenter-pin-palette` звіряє). Тони класами: `.pin` — папір; `.fresh`, `.agent` — чорнило; `.ask` — бурштин, чорнило текстом; `.sel` — `scale(1.17)` і кільце 2 px папір + 1,5 px тон; ховер — `scale(1.08)`. Перехід тону — 320 мс, масштабу — 160 мс; «менше руху» — без масштабу.
- Вміст — `_paintPin(p, { label, mark, glyph, ids, off, inkIds })`: марка адресата 14 px (`audiences[i].mark`, ім'я значка з `ICONS`; канал без команди — `agent` завжди), номер; кластер — гліф коментаря 12 px і кількість. Тон — `_tonePin(p)` за `this._pinState`: «чекає» > «нове» / агент > папір; позаекранна плашка — без тону.
- `setPinState({ fresh = [], ask = [], selected = null } = {})` — зберігає множини й перефарбовує наявні піни (`_domPins`, `_pinEls`) без перебудови.

### Застосунок

- `paintPinStates()` — нові: `pinNews` (з `cmtNewsUpdate`: нові без позначених «баченими» при відкритій панелі; відповідь — за батьком) і `cmtFresh` (рядки «Нове» відкритої панелі); «агент чекає» — відкриті, остання відповідь яких від агента; вибраний — `cmtSel`. Повний стан щоразу.
- Рядок «Коментарів»: `cmtRowPin(c, fresh)` — номер бульбашкою (`done` вирішений, `ask` агент чекає, `ink` нове чи «AI», інакше `paper`; «AI» — з маркою); номера нема — плитка з літерою, як було. Крапки `ag-dot` у рядку більше нема: «нове» каже чорнило й розділ «Нове» (М11).
- Рядок «Агента» для піна — міні-пін із маркою (`ask` / `ink` / `done`); командні рядки — як були (значок і крапка).
- Поля відповіді — `replyFieldHTML` + `attachReplyField`. «Коментарі» тримають рівно те, що було: ⌘↵ / Ctrl+↵ надсилає, Esc виходить із поля, Enter — новий рядок (без `enterSends`; тест `comment-pins-wiring` звіряє опції дослівно); дії `cmtreplysend` / `cmtreplycancel` ті самі. «Агент» (форма Флоу) — звичайний Enter надсилає (`enterSends`), Shift+Enter — рядок; події `fe-reply` / `fe-why` ті самі. Вихід за Esc — спека 3.3: із чернеткою лише знімає фокус (чернетка лишається), у порожньому — закриває.

## Карта файлів

| Файл | Завдання |
|---|---|
| `commenter/src/comment-layer.js`, `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | 1 |
| `commenter/test/host-wiring.test.mjs`, `tests/commenter-pin-palette.test.mjs` (новий) | 1 |
| `app/app.js` | 2, 3, 4 |
| `tests/comment-pins-wiring.test.mjs` (новий) | 2, 3, 4 |
| `app/comments-view.js` | 3, 4 |
| `app/flow-edits-view.js` | 3, 5 |
| `app/styles.css` | 3, 4, 5 |
| `tests/comments-view-rows.test.mjs` | 3 |
| `tests/flow-edits-view.test.mjs` | 3, 5 |
| `tests/comments-view-replies.test.mjs`, `tests/comments-wiring.test.mjs` | 4 |
| `tests/_ds-ratchet.json` | 5 |
| `tests/live/*` (сім файлів), `tests/live/fixtures/agent-panel.html` | 6 |
| `tests/fixtures/commenter-golden/*.html` (перезняти) | 6 |

---

## Завдання 1: пін у коментаторі — вигляд, палітра, `setPinState`

**Файли:**
- Створити: `tests/commenter-pin-palette.test.mjs`
- Змінити: `commenter/test/host-wiring.test.mjs`, `commenter/src/comment-layer.js`
- Перезібрати: `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`

- [ ] **Крок 0: передумови.** `ds.css` уже підключено — хвилею 4, у такому порядку:
  ```bash
  grep -n 'rel="stylesheet"' app/index.html
  ```
  → три рядки поспіль: `tokens.css`, `ds.css`, `styles.css` (на базі збірки — рядки 9–11). Інакше — зупиніться й повідомте контролера: посилання цей план не додає. Юніт-прогін → `# pass 4159`, `# fail 0` (на базі збірки плану; на іншій — інше число, але `# fail 0`); серед зелених — тест хвилі 4 «інструмент: index.html вантажить ds.css після tokens.css і перед styles.css (острівець хвилі 4)».

- [ ] **Крок 1: тести.** Створити `tests/commenter-pin-palette.test.mjs`:

<!-- file: tests/commenter-pin-palette.test.mjs -->
```js
/* Пін коментатора (спека пінів 2.2): своя палітра — принцип 6, коментатор не імпортує tokens.css, — але значення ті самі, що в
   дизайн-системі: папір `--ds-pin-paper`, чорнило `--ds-pin-ink`, бурштин «агент чекає» `--ds-warn`. Коментатор живе на чужих
   сторінках, тож копія — у hex (oklch є не в кожному браузері рецензента); тут вона звіряється з токенами. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SRC = read("commenter/src/comment-layer.js");
const TOKENS = declarations(stripMedia(stripComments(read("app/tokens.css"))), [":root"]);
const ROOT = SRC.match(/\n\s*\.root\{position:fixed;inset:0;[^}]*\}/)[0];
const own = (name) => (ROOT.match(new RegExp(`--${name}:(#[0-9A-Fa-f]{6})`)) || [])[1]?.toLowerCase();
const hexOf = (token) => toHex(oklchToRgb(...oklchArgs(TOKENS.get(token))));

test("копія кольорів піна в .root коментатора дорівнює токенам ДС (папір, чорнило, бурштин)", () => {
  assert.deepEqual({ pp: own("pp"), pi: own("pi"), pa: own("pa") },
    { pp: hexOf("--ds-pin-paper"), pi: hexOf("--ds-pin-ink"), pa: hexOf("--ds-warn") });
});

test("пін стоїть гострим кутом у точці; колір адресата пін більше не фарбує (фіолетового нема)", () => {
  assert.match(SRC, /\.pin\{--pt:var\(--pi\);position:fixed;transform:translate\(0,-100%\);transform-origin:0 100%;/);
  assert.doesNotMatch(SRC, /_audColor|#7C6CF0/i);
});
```

У `commenter/test/host-wiring.test.mjs`:

<!-- replace: commenter/test/host-wiring.test.mjs -->
Знайти:
```js
// Пін полотна без кольору не отримує запису фону (без хоста — жодних змін DOM).
assert.doesNotMatch(src, /style\.background = col \|\| ''/, "фон піна полотна пишеться безумовно");
assert.match(src, /if \(col\) w\.firstChild\.style\.background = col; else if \(w\.firstChild\.style\.background\) w\.firstChild\.style\.background = '';/,
  "фон піна полотна: пишемо лише коли є колір або є що скинути");
```
Замінити на:
```js
// Пін не отримує інлайн-фону (спека пінів 2.2): тон — класами стану (`fresh`, `agent`, `ask`, `sel`), колір адресата пін не бере.
assert.doesNotMatch(src, /\.style\.background\s*=/, "пін фарбується інлайн");
assert.match(src, /p\.classList\.toggle\('ask', ask\);/, "тон піна — класом");
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 3`: `commenter/test/host-wiring.test.mjs` (пін ще фарбується інлайн, класу `ask` нема) і два тести `commenter-pin-palette` — «копія кольорів піна в .root коментатора дорівнює токенам ДС…», «пін стоїть гострим кутом у точці; колір адресата пін більше не фарбує…».

- [ ] **Крок 3: пін.** У `commenter/src/comment-layer.js` (блоки зібрано поверх `fix/shell-small` — він уже в базі; блок не знайшовся — зупиніться, не підганяйте):

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      --bad:#F37373;--badbg:rgba(243,115,115,.13);--r:12px;--rsm:8px;color:var(--hi)}
    .root svg{display:block}
    .pin{position:fixed;transform:translate(-50%,-50%);min-width:26px;height:26px;padding:0 6px;border-radius:9px;
      background:var(--onwhite);color:var(--white);font-weight:800;font-size:11.5px;font-variant-numeric:tabular-nums;
      display:grid;place-items:center;box-shadow:0 4px 14px rgba(0,0,0,.5),0 0 0 2px rgba(244,246,249,.92);
      pointer-events:auto;cursor:pointer;transition:transform .14s ease}
    .pin:hover{transform:translate(-50%,-50%) scale(1.12)}
```
Замінити на:
```js
      --bad:#F37373;--badbg:rgba(243,115,115,.13);--r:12px;--rsm:8px;color:var(--hi);
      --pp:#FDFDFD;--pi:#181818;--pa:#EFBA64}
    .root svg{display:block}
    /* Пін (спека пінів, 2): бульбашка, гострий нижній лівий кут якої стоїть у точці коментаря. Тон — скільки пін просить
       уваги: папір — прочитано; чорнило — нове для тебе (fresh) або агентський (agent, з маркою адресата); бурштин — агент
       чекає відповіді (ask). --pp, --pi, --pa — копія токенів ДС --ds-pin-paper, --ds-pin-ink, --ds-warn у hex (принцип 6:
       своя палітра; копію звіряє tests/commenter-pin-palette.test.mjs). Стан дає хост (setPinState); без нього — папір. */
    .pin{--pt:var(--pi);position:fixed;transform:translate(0,-100%);transform-origin:0 100%;display:flex;align-items:center;
      justify-content:center;gap:2px;min-width:24px;height:24px;padding:0 5px;border-radius:12px 12px 12px 2px;
      background:var(--pp);color:var(--pi);font-weight:600;font-size:12px;line-height:1;font-variant-numeric:tabular-nums;
      box-shadow:0 0 0 1px rgba(0,0,0,.1),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3);
      pointer-events:auto;cursor:pointer;transition:transform .16s ease-out,background-color .32s ease-out,color .32s ease-out}
    .pin:hover{transform:translate(0,-100%) scale(1.08)}
    .pin .ic{flex:none;width:14px;height:14px}
    .pin.fresh,.pin.agent{background:var(--pi);color:var(--pp);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.ask{--pt:var(--pa);background:var(--pa);color:var(--pi);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.sel,.pin.sel:hover{transform:translate(0,-100%) scale(1.17);box-shadow:0 0 0 2px var(--pp),0 0 0 3.5px var(--pt),0 6px 16px -4px rgba(0,0,0,.3)}
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    .root.canvas .pin.off{min-width:0;height:20px;padding:0 8px;border-radius:10px;font-size:11px;font-weight:700;
      background:var(--s1);color:var(--hi);box-shadow:0 0 0 1px var(--line2);transform:translate(0,-130%);white-space:nowrap}
    .root.canvas .pin.off:hover{transform:translate(0,-130%) scale(1.06)}
    .root.canvas .pin.cluster{min-width:30px;height:26px;padding:0 9px;border-radius:13px;
      background:var(--open);color:var(--onwhite);box-shadow:0 4px 14px rgba(0,0,0,.35),0 0 0 2px rgba(20,23,28,.85)}
    .clhov{position:fixed;left:0;top:0;display:none;pointer-events:none;border:2px solid #FBBC55;border-radius:3px;
      box-shadow:0 0 0 3px rgba(251,188,85,.22);box-sizing:border-box}
```
Замінити на:
```js
    .root.canvas .pin.off{min-width:0;height:20px;padding:0 8px;border-radius:10px;font-size:11px;
      box-shadow:0 0 0 1px rgba(0,0,0,.12),0 1px 2px rgba(0,0,0,.18);transform:translate(0,-130%);transform-origin:50% 50%;white-space:nowrap}
    .root.canvas .pin.off:hover{transform:translate(0,-130%) scale(1.06)}
    /* Кластер — один пін: гліф коментаря й кількість; тон — найгучніший серед учасників. */
    .root.canvas .pin.cluster .ic{width:12px;height:12px}
    .clhov{position:fixed;left:0;top:0;display:none;pointer-events:none;border:2px solid #181818;border-radius:3px;
      box-shadow:0 0 0 3px rgba(253,253,253,.55);box-sizing:border-box}
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    .root.canvas .panel,.root.canvas .compose{cursor:auto;user-select:text;-webkit-user-select:text}
    .root.local .pin{min-width:18px;height:18px;padding:0;background:#7C6CF0;box-shadow:0 4px 14px rgba(0,0,0,.5),0 0 0 2px rgba(124,108,240,.55)}
    .root.local .seq{display:none}
```
Замінити на:
```js
    .root.canvas .panel,.root.canvas .compose{cursor:auto;user-select:text;-webkit-user-select:text}
    .root.local .seq{display:none}
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      .pin{min-width:30px;height:30px}                  /* larger tap target */
```
Замінити на:
```js
      .pin{min-width:30px;height:30px;border-radius:15px 15px 15px 2px}   /* larger tap target */
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        const label = this.appLocal ? '' : String(this._seqOf(c));
        if (p.textContent !== label) p.textContent = label;
        const col = this._audColor(c);
        if (col) p.style.background = col; else if (p.style.background) p.style.background = '';
```
Замінити на:
```js
        this._paintPin(p, { label: this.appLocal ? '' : String(this._seqOf(c)), mark: this._markOf(c), ids: [c.id] });
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        if (w.firstChild.textContent !== label) w.firstChild.textContent = label;
        const col = c ? this._audColor(c) : null;
        if (col) w.firstChild.style.background = col; else if (w.firstChild.style.background) w.firstChild.style.background = '';
```
Замінити на:
```js
        /* Кластер — гліф коментаря й кількість; тон — найгучніший серед учасників (агентські — як «нові»). */
        const agents = it.cluster ? it.ids.filter((id) => this._markOf(byId.get(id))) : [];
        this._paintPin(w.firstChild, { label, mark: c ? this._markOf(c) : null, glyph: !!it.cluster, ids: it.ids, off: !!it.off, inkIds: agents });
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    /** Колір піна за адресатом: `audiences[i].color` лише `#rgb`…`#rrggbbaa`, інакше `null` (колір за замовчуванням). */
    _audColor(c) {
      const list = c && c._aud && this.opts && Array.isArray(this.opts.audiences) ? this.opts.audiences : null;
      const a = list && list.find((x) => x && x.id === c._aud);
      return a && typeof a.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(a.color) ? a.color : null;
```
Замінити на:
```js
    /** Марка піна (спека пінів 2.4): канал без команди (`local`) — `agent`; інакше — поле `mark` аудиторії адресата (імʼя значка
     *  з ICONS), або `null`. Колір адресата (`audiences[i].color`) пін більше не бере: тон дає стан, агента видно з марки. */
    _markOf(c) {
      if (!c) return null;
      if (this.appLocal) return 'agent';
      const list = c._aud && this.opts && Array.isArray(this.opts.audiences) ? this.opts.audiences : null;
      const a = list && list.find((x) => x && x.id === c._aud);
      return a && typeof a.mark === 'string' && Object.prototype.hasOwnProperty.call(ICONS, a.mark) ? a.mark : null;
    },
    /** Вміст піна (марка або гліф кластера, номер) — перемальовується лише коли змінився; далі тон за станом хоста. */
    _paintPin(p, { label, mark = null, glyph = false, ids, off = false, inkIds = [] }) {
      const key = (glyph ? '#' : '') + (mark || '') + '|' + label;
      if (p._key !== key) {
        p._key = key;
        p.textContent = '';
        if (glyph || mark) p.insertAdjacentHTML('beforeend', icon(glyph ? 'comment' : mark, glyph ? 12 : 14));
        if (label) { const s = document.createElement('span'); s.textContent = label; p.appendChild(s); }
      }
      p._ids = ids; p._off = off; p._agent = !!mark; p._ink = inkIds;
      this._tonePin(p);
    },
    /** Тон піна за станом хоста: бурштин (агент чекає) > чорнило (нове для тебе; агентський) > папір. Плашка «поза кадром» — завжди папір. */
    _tonePin(p) {
      const st = this._pinState, ids = p._ids || [];
      const has = (set) => !!st && ids.some((id) => set.has(id));
      const ask = !p._off && has(st ? st.ask : null);
      const fresh = !p._off && !ask && (has(st ? st.fresh : null) || p._ink.length > 0);
      p.classList.toggle('agent', !p._off && !ask && p._agent);
      p.classList.toggle('fresh', fresh);
      p.classList.toggle('ask', ask);
      p.classList.toggle('sel', !p._off && !!st && st.selected != null && ids.includes(st.selected));
    },
    /**
     * Стан пінів від хоста (спека пінів 2.4): ПОВНИЙ, не різниця — id коментарів, нових для тебе (`fresh`), id тих, де агент
     * чекає відповіді (`ask`), id вибраного або `null`. Невідомі id ігноруються; без виклику всі піни прочитані й нічого не
     * вибрано. Міняє лише класи наявних пінів — не перебудовує їх і не ховає підказку під курсором.
     */
    setPinState({ fresh = [], ask = [], selected = null } = {}) {
      if (!this._inited) return false;
      this._pinState = { fresh: new Set(fresh), ask: new Set(ask), selected: selected == null ? null : selected };
      for (const p of (this._domPins || new Map()).values()) this._tonePin(p);
      for (const w of (this._pinEls || new Map()).values()) this._tonePin(w.firstChild);
      return true;
```

- [ ] **Крок 4: бандл.** Юніт-прогін → `# fail 1`: «штамп збірки відповідає поточному commenter/src» — бандл ще старий. Перезібрати з джерел цього дерева — завжди, на поточній базі; не копіювати бандл з іншої гілки чи коміту (`commenter/node_modules` нема — спершу `npm ci` у `commenter/`; це завантаження — спитайте контролера):
  ```bash
  (cd commenter && npm run build)
  ```
  `git status --short` → рівно ` M app/vendor/comment-layer.min.js`, ` M commenter/build-stamp.json`, ` M commenter/src/comment-layer.js`, ` M commenter/test/host-wiring.test.mjs`, `?? tests/commenter-pin-palette.test.mjs`. На базі збірки цього плану `shasum -a 256 app/vendor/comment-layer.min.js` → `db7569b1ce215d5a…` (на іншій базі — інший; звіряє тест `commenter-stamp`).

- [ ] **Крок 5: зелений.** Юніт-прогін → `# pass 4161`, `# fail 0`.

- [ ] **Крок 6: коміт.**
  ```bash
  git add commenter/src/comment-layer.js commenter/test/host-wiring.test.mjs tests/commenter-pin-palette.test.mjs app/vendor/comment-layer.min.js commenter/build-stamp.json && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(commenter): пін — бульбашка з гострим кутом у точці коментаря; папір, чорнило, бурштин лише «агент чекає» — своя копія токенів ДС (принцип 6); марка адресата; кластер — один пін; setPinState({ fresh, ask, selected }) (спека пінів 2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- commenter/src/comment-layer.js commenter/test/host-wiring.test.mjs tests/commenter-pin-palette.test.mjs app/vendor/comment-layer.min.js commenter/build-stamp.json
  ```

- [ ] **Крок 7: свідок.** Бурштин піна відходить від `--ds-warn`:
  ```bash
  sed -i '' 's/--pa:#EFBA64/--pa:#EFBA65/' commenter/src/comment-layer.js && node --test tests/commenter-pin-palette.test.mjs; git checkout -- commenter/src/comment-layer.js
  ```
  → `# fail 1` — «копія кольорів піна в .root коментатора дорівнює токенам ДС…». Після `checkout` → `# pass 2`.

---

## Завдання 2: стан пінів із застосунку — `paintPinStates()`

**Файли:**
- Створити: `tests/comment-pins-wiring.test.mjs`
- Змінити: `app/app.js`

- [ ] **Крок 1: тест.** Створити `tests/comment-pins-wiring.test.mjs`:

<!-- file: tests/comment-pins-wiring.test.mjs -->
```js
/**
 * Піни коментарів, план B (спека пінів 2.5): `app.js` передає шару ПОВНИЙ стан пінів — нові, «агент чекає», вибраний — тим самим
 * `setPinState`, що його покриває `commenter/test`. `app.js` не імпортується в Node, тож функцію беремо з тексту й ганяємо на
 * заглушках, як `comments-wiring.test.mjs`. Вигляд пінів наживо — `tests/live/commenter-host.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { repliesOf } from "../app/comments-model.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

/** `paintPinStates` на заглушках: шар, знімок, `pinNews`, `cmtFresh`, `cmtSel`. Повертає всі виклики `setPinState`. */
function run({ layer = "ok", comments = [], pinNews = [], fresh = [], sel = null } = {}) {
  const calls = [];
  const L = layer === "ok" ? { setPinState: (s) => calls.push(s) }
    : layer === "throws" ? { setPinState: () => { throw new Error("рамка зникла"); } }
      : layer === "old" ? {} : null;
  // eslint-disable-next-line no-new-func
  const paint = new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf",
    `return function paintPinStates() ${fn("paintPinStates")};`)(
    () => L, { comments }, new Set(pinNews), new Set(fresh), sel, repliesOf);
  paint();
  return calls;
}

const agentAsks = { id: "c1", status: "open", replies: [{ id: "r1", agent: false }, { id: "r2", agent: true }] };
const humanLast = { id: "c2", status: "open", replies: [{ id: "r3", agent: true }, { id: "r4", agent: false }] };
const resolved = { id: "c3", status: "resolved", replies: [{ id: "r5", agent: true }] };
const bare = { id: "c4", status: "open" };

test("paintPinStates: «агент чекає» — відкриті, остання відповідь яких від агента; вирішені й людські — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, resolved, bare] });
  assert.deepEqual(s.ask, ["c1"]);
  assert.deepEqual(s.fresh, []);
  assert.equal(s.selected, null);
});

test("paintPinStates: нові — pinNews і cmtFresh; відповідь із cmtFresh світить пін свого коментаря; чужі id — ні", () => {
  const [s] = run({ comments: [agentAsks, humanLast, bare], pinNews: ["c4"], fresh: ["r4", "c-gone", "r-gone"], sel: "c2" });
  assert.deepEqual(s.fresh.sort(), ["c2", "c4"]);
  assert.equal(s.selected, "c2");
});

test("paintPinStates: шару нема, старий бандл без setPinState чи шар кидає — тиша, без винятку", () => {
  assert.deepEqual(run({ layer: null }), []);
  assert.deepEqual(run({ layer: "old" }), []);
  assert.doesNotThrow(() => run({ layer: "throws", comments: [agentAsks] }));
});

test("paintPinStates: зламаний знімок (null у списку, comments не масив) — порожній стан, без винятку", () => {
  const [s] = run({ comments: [null, bare] });
  assert.deepEqual(s, { fresh: [], ask: [], selected: null });
  const calls = [];
  // eslint-disable-next-line no-new-func
  new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", `return function p() ${fn("paintPinStates")};`)(
    () => ({ setPinState: (x) => calls.push(x) }), { comments: "nope" }, new Set(), new Set(), null, repliesOf)();
  assert.deepEqual(calls, [{ fresh: [], ask: [], selected: null }]);
});

test("pinNews: cmtNewsUpdate бере нові без позначених «баченими» при відкритій панелі, відповідь — за батьком; без задачі — порожньо", () => {
  const body = fn("cmtNewsUpdate");
  assert.match(body, /if \(!all \|\| !currentTaskId\) \{ pinNews = new Set\(\); /);
  assert.match(body, /const marked = new Set\(cmtOpen \? freshTeam\.map\(\(c\) => c\.id\) : \[\]\);\n\s+pinNews = new Set\(fresh\.filter\(\(c\) => !marked\.has\(c\.id\)\)\.map\(\(c\) => c\.parent \|\| c\.id\)\);/);
  assert.ok(body.indexOf("pinNews = new Set(fresh") < body.indexOf("if (cmtOpen) {"), "до гілки відкритої панелі, яка виходить раніше");
});

test("виклики: paintComments малює піни перед agentRefresh; вибір із шару (select) — одразу", () => {
  assert.match(fn("paintComments"), /paintPinStates\(\);[^\n]*\n\s+agentRefresh\(\);[^\n]*\n\}$/, "наприкінці — і при закритій панелі (тоді html порожній, а піни лишаються)");
  const ev = fn("onCommentsEvent");
  assert.match(ev, /cmtSel = typeof m\.id === 'string' \? m\.id : null;\n\s+paintPinStates\(\);/);
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 6` — усі шість тестів `comment-pins-wiring`: у `app.js` ще нема `paintPinStates` і `pinNews`.

- [ ] **Крок 3: проводка.** У `app/app.js`:

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtSel) cmtEl.querySelector(`[data-cid="${CSS.escape(cmtSel)}"]`)?.scrollIntoView({ block: 'nearest' });
  agentRefresh();   // Т-В20 (правило 5): знімок коментарів змінився — пігулка, панель «Агент» і бейджі беруть свіже (мемоїзація за `cmtSnap`)
```
Замінити на:
```js
  if (cmtSel) cmtEl.querySelector(`[data-cid="${CSS.escape(cmtSel)}"]`)?.scrollIntoView({ block: 'nearest' });
  paintPinStates();   // піни сторінки — той самий стан, що панель: нові, «агент чекає», вибраний
  agentRefresh();   // Т-В20 (правило 5): знімок коментарів змінився — пігулка, панель «Агент» і бейджі беруть свіже (мемоїзація за `cmtSnap`)
```

<!-- replace: app/app.js -->
Знайти:
```js
let cmtNewsPagesKey = '{}';
/** flow-2c: Т-В21-fix (I-2) — «нове» для бейджа C і маркера «Коментарів»: командні коментарі й відповіді на КОМАНДНІ. Відповіді на піни агента — справа пігулки «Агент» (гасить їх розгортання картки). */
```
Замінити на:
```js
let cmtNewsPagesKey = '{}';
/** Піни (спека пінів 2.5): «нові» для тону піна з останнього `cmtNewsUpdate` — коментарі, які самі чи відповідь на які нові для тебе.
 *  Позначене «баченим» при відкритій панелі сюди не йде — воно лишається новим через `cmtFresh`, поки панель відкрита (рядки «Нове»). */
let pinNews = new Set();
/** flow-2c: Т-В21-fix (I-2) — «нове» для бейджа C і маркера «Коментарів»: командні коментарі й відповіді на КОМАНДНІ. Відповіді на піни агента — справа пігулки «Агент» (гасить їх розгортання картки). */
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (!all || !currentTaskId) { cmtNewsN = 0; cmtNewsPages = {}; cmtNewsTree(); return; }
```
Замінити на:
```js
  if (!all || !currentTaskId) { pinNews = new Set(); cmtNewsN = 0; cmtNewsPages = {}; cmtNewsTree(); return; }
```

<!-- replace: app/app.js -->
Знайти:
```js
  const freshTeam = cmtTeamNews(fresh, all);
  if (cmtOpen) {
```
Замінити на:
```js
  const freshTeam = cmtTeamNews(fresh, all);
  const marked = new Set(cmtOpen ? freshTeam.map((c) => c.id) : []);
  pinNews = new Set(fresh.filter((c) => !marked.has(c.id)).map((c) => c.parent || c.id));
  if (cmtOpen) {
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (came.length) newsToast(came);
}
```
Замінити на:
```js
  if (came.length) newsToast(came);
}
/**
 * Стан пінів шару поточного виду (спека пінів 2.5): нові — `pinNews` і `cmtFresh` (рядки «Нове» відкритої панелі; відповідь — за
 * її піном), агент чекає — відкриті, остання відповідь яких від агента, вибраний — `cmtSel`. Щоразу ПОВНИЙ стан: шар сам міняє лише
 * класи наявних пінів. Шар без `setPinState` (старий бандл) — тиша.
 */
function paintPinStates() {
  const L = cmtLayer();
  if (!L || typeof L.setPinState !== 'function') return;
  const all = cmtSnap && Array.isArray(cmtSnap.comments) ? cmtSnap.comments.filter(Boolean) : [];
  const pinOf = new Map();
  for (const c of all) { pinOf.set(c.id, c.id); for (const r of repliesOf(c)) if (typeof r.id === 'string') pinOf.set(r.id, c.id); }
  const fresh = new Set(pinNews);
  for (const id of cmtFresh) if (pinOf.has(id)) fresh.add(pinOf.get(id));
  const ask = all.filter((c) => c.status === 'open' && repliesOf(c).at(-1)?.agent === true).map((c) => c.id);
  try { L.setPinState({ fresh: [...fresh], ask, selected: cmtSel }); } catch (e) { /* шар рамки зник між перевіркою й викликом */ }
}
```

<!-- replace: app/app.js -->
Знайти:
```js
    cmtSel = typeof m.id === 'string' ? m.id : null;
    /* DВ9 (усі поверхні — «Макет», «Огляд», «Флоу», і при відкритих «Коментарях»): пін агента відкриває панель «Агент» з розгорнутою карткою
```
Замінити на:
```js
    cmtSel = typeof m.id === 'string' ? m.id : null;
    paintPinStates();   // пін агента відкриває «Агента», не панель — вибір на піні ставимо тут
    /* DВ9 (усі поверхні — «Макет», «Огляд», «Флоу», і при відкритих «Коментарях»): пін агента відкриває панель «Агент» з розгорнутою карткою
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4167`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add app/app.js tests/comment-pins-wiring.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(comments): paintPinStates — шарові повний стан пінів: нові (pinNews і рядки «Нове»), «агент чекає», вибраний; після кожної перемальовки панелі й вибору з піна (спека пінів 2.5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/comment-pins-wiring.test.mjs
  ```

- [ ] **Крок 6: свідок.** Панель перестає малювати піни:
  ```bash
  sed -i '' '/^  paintPinStates();   \/\/ піни сторінки/d' app/app.js && node --test tests/comment-pins-wiring.test.mjs; git checkout -- app/app.js
  ```
  → `# fail 1` — «виклики: paintComments малює піни перед agentRefresh…». Після `checkout` → `# pass 6`.

---

## Завдання 3: номер рядка — бульбашка

**Файли:**
- Змінити: `tests/comments-view-rows.test.mjs`, `tests/flow-edits-view.test.mjs`, `tests/comment-pins-wiring.test.mjs`, `app/comments-view.js`, `app/flow-edits-view.js`, `app/app.js`, `app/styles.css`

Бульбашка в рядках бере правила `ds.css`, який уже підключено хвилею 4 (крок 1.0).

- [ ] **Крок 1: тести.** У `tests/comments-view-rows.test.mjs`:

<!-- replace: tests/comments-view-rows.test.mjs -->
Знайти:
```js
  assert.doesNotMatch(readFileSync(new URL("../app/comments-view.js", import.meta.url), "utf8"), /agent-mark|agent-sources/);
```
Замінити на:
```js
  assert.doesNotMatch(readFileSync(new URL("../app/comments-view.js", import.meta.url), "utf8"), /agent-mark|agent-sources|ds-[a-z]+\.js/);
```

<!-- replace: tests/comments-view-rows.test.mjs -->
Знайти:
```js
  assert.match(commentsPanelHTML(st()), /data-act="cmtpins"/);
});
```
Замінити на:
```js
  assert.match(commentsPanelHTML(st()), /data-act="cmtpins"/);
});

test("піни (спека пінів 4): pinHTML(c, fresh) — іконка рядка замість плитки, без крапки; порожньо чи без хука — плитка з літерою", () => {
  const calls = [];
  const pinHTML = (c, fresh) => { calls.push([c.id, fresh]); return c.id === "tm" ? "" : `<b class="pn">${c.n}</b>`; };
  const h = commentsPanelHTML(st({ fresh: new Set(["hand"]), pinHTML }));
  assert.match(row(h, "hand"), /^[^>]*>\s*<div class="ag-ic ag-ic--bubble"><b class="pn">4<\/b><\/div>/, "номер замість літери; «нове» каже тон і розділ «Нове» (М11)");
  assert.doesNotMatch(row(h, "hand"), /ag-dot|ag-ic av/);
  assert.match(row(h, "tm"), /<div class="ag-ic av">А<\/div>/, "порожній рядок від хука — плитка як була");
  assert.deepEqual(calls.filter(([id]) => id === "hand" || id === "tm"), [["hand", true], ["tm", false]], "fresh — чи рядок у розділі «Нове»");
  assert.match(row(commentsPanelHTML(st({ fresh: new Set(["hand"]) })), "hand"), /<div class="ag-ic av">А<i class="ag-dot"/, "без хука — як було");
});
```

У `tests/flow-edits-view.test.mjs`:

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
  assert.ok(card("pin:p1").includes(ico("pin", 14)));
```
Замінити на:
```js
  assert.match(card("pin:p1"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true">/, "пін — міні-пін із маркою (спека пінів 4)");
  assert.ok(!card("pin:p1").includes(ico("pin", 14)), "значка «маркер на мапі» більше нема");
```

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
  assert.match(card("pin:p1"), /data-src="pin"/);
});
```
Замінити на:
```js
  assert.match(card("pin:p1"), /data-src="pin"/);
});

test("render: міні-пін — тон за станом, як пін на сторінці: чекає — ask без крапки, нове — ink, готово — done; командний рядок — значок і крапка", () => {
  const ui = Object.assign(newUiState(), { doneOpen: true });
  const tone = (state) => /class="ds-bubble(?: ds-bubble--(\w+))?"/.exec(HT(MP([PIN({ state })]), ui))?.[1];
  assert.deepEqual(["awaiting", "new", "done"].map(tone), ["ask", "ink", "done"]);
  const html = HT(MP([PIN({ state: "awaiting" }), PIN({ key: "team:b", source: "team", id: "b", type: "team", state: "awaiting" })]));
  const card = (key) => html.split('<div class="ag-it').find((c) => c.includes(`data-key="${key}"`));
  assert.doesNotMatch(card("pin:p1"), /ag-dot/, "бурштин каже «чекає» сам; текстом — розділ «Чекає вашої відповіді»");
  assert.match(card("pin:p1"), /data-am-state="idle" data-am-size="14" data-am-key="mp:pin:p1"/, "марка статична: пін агента на сторінці не «працює»");
  assert.match(card("team:b"), new RegExp(`${ico("comment", 14).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<i class="ag-dot"`), "командний — як був");
  assert.doesNotMatch(card("team:b"), /ds-bubble/);
});
```

У `tests/comment-pins-wiring.test.mjs`:

<!-- replace: tests/comment-pins-wiring.test.mjs -->
Знайти:
```js
  assert.match(ev, /cmtSel = typeof m\.id === 'string' \? m\.id : null;\n\s+paintPinStates\(\);/);
});
```
Замінити на:
```js
  assert.match(ev, /cmtSel = typeof m\.id === 'string' \? m\.id : null;\n\s+paintPinStates\(\);/);
});

test("cmtRowPin: номер рядка — тон як у піна: вирішений done, агент чекає ask, нове чи «AI» ink, інакше paper; «AI» — з маркою; без номера — ''", async () => {
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { audOf } = await import("../app/comments-model.js");
  // eslint-disable-next-line no-new-func
  const pin = new Function("bubbleHTML", "audOf", "repliesOf", "agentMarkSlot", `return function cmtRowPin(c, fresh) ${fn("cmtRowPin")};`)(
    bubbleHTML, audOf, repliesOf, (s, z, k) => `<i data-k="${k}"></i>`);
  const tone = (html) => /class="ds-bubble(?: ds-bubble--(\w+))?"/.exec(html)?.[1] ?? "paper";
  const team = (o) => ({ id: "c", n: 5, status: "open", _aud: "project", replies: [], ...o });
  assert.equal(tone(pin(team({}), false)), "paper");
  assert.equal(tone(pin(team({}), true)), "ink");
  assert.equal(tone(pin(team({ replies: [{ id: "r", agent: true }] }), true)), "ask", "бурштин гучніший за «нове»");
  assert.equal(tone(pin(team({ status: "resolved", replies: [{ id: "r", agent: true }] }), false)), "done");
  const ai = pin(team({ _aud: undefined }), false);
  assert.equal(tone(ai), "ink");
  assert.match(ai, /<i data-k="cmp:c"><\/i><\/span><span class="ds-bubble__n">5</);
  for (const n of [undefined, 0, "5", 1.5]) assert.equal(pin(team({ n }), false), "", String(n));
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 4`: «cmtRowPin: …» (`comment-pins-wiring`), «піни (спека пінів 4): pinHTML(c, fresh) …» (`comments-view-rows`), «render: тип-іконки pin/team/tuner …» і «render: міні-пін — тон за станом …» (`flow-edits-view`).

- [ ] **Крок 3: вид рядків.** У `app/comments-view.js` (рядок табл. погодження 7):

<!-- replace: app/comments-view.js -->
Знайти:
```js
 *  `markHTML(state, size, key)` → рядок (марку агента ПОДАЄ викликач: цей модуль їде в превʼю й модуль марки не імпортує), `agentState(c)`.
```
Замінити на:
```js
 *  `markHTML(state, size, key)` → рядок (марку агента ПОДАЄ викликач: цей модуль їде в превʼю й модуль марки не імпортує), `agentState(c)`,
 *  `pinHTML(c, fresh)` → рядок: іконка рядка — номер піна (спека пінів 4; бульбашку ДС подає викликач з тієї ж причини); порожньо — плитка з літерою.
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
  const tile = `<div class="ag-ic av">${esc(letter ? letter.toUpperCase() : "•")}${fresh ? '<i class="ag-dot" aria-hidden="true"></i>' : ""}</div>`;
```
Замінити на:
```js
  const pin = typeof st.pinHTML === "function" ? String(st.pinHTML(c, fresh) || "") : "";
  const tile = pin ? `<div class="ag-ic ag-ic--bubble">${pin}</div>`   // тон піна каже «нове» сам; текстом — заголовок розділу «Нове» (М11)
    : `<div class="ag-ic av">${esc(letter ? letter.toUpperCase() : "•")}${fresh ? '<i class="ag-dot" aria-hidden="true"></i>' : ""}</div>`;
```

У `app/flow-edits-view.js` (рядок 2):

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
import { agentMarkSlot, mountMarks, disposeAgentMarks } from "./agent-mark.js";
import { awaiting, isTaken, isV3, visibleChecks } from "./flow-edits-model.js";
```
Замінити на:
```js
import { agentMarkSlot, mountMarks, disposeAgentMarks } from "./agent-mark.js";
import { bubbleHTML } from "./ds-bubble.js";
import { awaiting, isTaken, isV3, visibleChecks } from "./flow-edits-model.js";
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
const ICON_OF = { edit: "flowedit", revert: "revert", check: "warn", pin: "pin", team: "comment", tuner: "sliders" };
```
Замінити на:
```js
const ICON_OF = { edit: "flowedit", revert: "revert", check: "warn", team: "comment", tuner: "sliders" };
/** Іконка рядка піна агента (спека пінів 1.7, 4) — міні-пін із маркою того ж тону, що пін на сторінці: «чекає» — бурштин (крапка
 *  `ag-dot` зайва), у роботі — чорнило й марка рухається, нове — чорнило, готово — пласка. */
const PIN_TONE = { awaiting: "ask", working: "ink", new: "ink", done: "done", withdrawn: "done" };
const pinIcon = (it) => `<div class="ag-ic ag-ic--bubble">${bubbleHTML({ tone: PIN_TONE[it.state] ?? "ink",
  markHTML: agentMarkSlot(it.state === "working" ? "work" : "idle", 14, "mp:" + it.key) })}</div>`;
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
  const icon = it.state === "working" ? `<div class="ag-ic work">${agentMarkSlot("work", 18, "card:" + it.key)}</div>`
```
Замінити на:
```js
  const icon = it.type === "pin" ? pinIcon(it)
    : it.state === "working" ? `<div class="ag-ic work">${agentMarkSlot("work", 18, "card:" + it.key)}</div>`
```

- [ ] **Крок 4: застосунок.** У `app/app.js` (рядок 4):

<!-- replace: app/app.js -->
Знайти:
```js
import { agentMarkSlot, disposeAgentMarks, mountMarks } from './agent-mark.js';
import { cleanTitle, readHomeUi, relTime, retitle, taskKey } from './tasks-model.js';
```
Замінити на:
```js
import { agentMarkSlot, disposeAgentMarks, mountMarks } from './agent-mark.js';
import { bubbleHTML } from './ds-bubble.js';
import { cleanTitle, readHomeUi, relTime, retitle, taskKey } from './tasks-model.js';
```

<!-- replace: app/app.js -->
Знайти:
```js
    fresh: cmtFresh, down: cmtSnap ? null : cmtDown(),
    threads: cmtThreads, replying: cmtReplying, replyEdit: cmtReplyEdit, replyDelAsk: cmtReplyDelAsk,
```
Замінити на:
```js
    fresh: cmtFresh, down: cmtSnap ? null : cmtDown(),
    pinHTML: cmtRowPin,   // спека пінів 4: номер рядка — бульбашка ДС (модуль виду їде в превʼю й ДС не імпортує)
    threads: cmtThreads, replying: cmtReplying, replyEdit: cmtReplyEdit, replyDelAsk: cmtReplyDelAsk,
```

<!-- replace: app/app.js -->
Знайти:
```js
  agentRefresh();   // Т-В20 (правило 5): знімок коментарів змінився — пігулка, панель «Агент» і бейджі беруть свіже (мемоїзація за `cmtSnap`)
}
```
Замінити на:
```js
  agentRefresh();   // Т-В20 (правило 5): знімок коментарів змінився — пігулка, панель «Агент» і бейджі беруть свіже (мемоїзація за `cmtSnap`)
}
/**
 * Іконка рядка «Коментарів» — номер піна бульбашкою ДС (спека пінів 4), тон як у піна на сторінці: вирішений — `done`, агент чекає
 * відповіді — `ask`, новий (розділ «Нове») чи «AI» — `ink`, інакше `paper`; «AI» — ще й марка. Номера нема — плитка з літерою, як було.
 */
function cmtRowPin(c, fresh) {
  if (!c || !Number.isInteger(c.n) || c.n < 1) return '';
  const agent = audOf(c) === 'local';
  const tone = c.status === 'resolved' ? 'done' : c.status === 'open' && repliesOf(c).at(-1)?.agent === true ? 'ask' : fresh || agent ? 'ink' : 'paper';
  return bubbleHTML({ n: c.n, tone, markHTML: agent ? agentMarkSlot('idle', 14, `cmp:${c.id}`) : '' });
}
```

У `app/styles.css` (рядок 6):

<!-- replace: app/styles.css -->
Знайти:
```css
.ag-ic.work{background:none;color:var(--hi)}
.ag-dot{position:absolute;right:-3px;top:-3px;width:9px;height:9px;border-radius:50%;background:var(--open);box-shadow:0 0 0 2px var(--s2)}
```
Замінити на:
```css
.ag-ic.work{background:none;color:var(--hi)}
.ag-ic--bubble{background:none}   /* піни: бульбашка ДС (ds.css) сама собі тло */
.ag-dot{position:absolute;right:-3px;top:-3px;width:9px;height:9px;border-radius:50%;background:var(--open);box-shadow:0 0 0 2px var(--s2)}
```

- [ ] **Крок 5: зелений.** Юніт-прогін → `# pass 4170`, `# fail 0`.

- [ ] **Крок 6: коміт.**
  ```bash
  git add app/comments-view.js app/flow-edits-view.js app/app.js app/styles.css tests/comments-view-rows.test.mjs tests/flow-edits-view.test.mjs tests/comment-pins-wiring.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(comments, agent): номер рядка — бульбашка ДС того ж тону, що пін (хук pinHTML: модуль виду їде в превʼю й ДС не імпортує); рядок піна в «Агенті» — міні-пін із маркою (спека пінів 4)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/comments-view.js app/flow-edits-view.js app/app.js app/styles.css tests/comments-view-rows.test.mjs tests/flow-edits-view.test.mjs tests/comment-pins-wiring.test.mjs
  ```

- [ ] **Крок 7: свідок.** «AI» перестає бути чорнилом у рядку:
  ```bash
  sed -i '' "s/ : fresh || agent ? 'ink' : 'paper';/ : fresh ? 'ink' : 'paper';/" app/app.js && node --test tests/comment-pins-wiring.test.mjs; git checkout -- app/app.js
  ```
  → `# fail 1` — «cmtRowPin: …». Після `checkout` → `# pass 7`.

---

## Завдання 4: поле відповіді «Коментарів» — поле ДС

**Файли:**
- Змінити: `tests/comments-view-replies.test.mjs`, `tests/comment-pins-wiring.test.mjs`, `tests/comments-wiring.test.mjs`, `app/comments-view.js`, `app/app.js`, `app/styles.css`

- [ ] **Крок 1: тести.** У `tests/comments-view-replies.test.mjs`:

<!-- replace: tests/comments-view-replies.test.mjs -->
Знайти:
```js
  assert.ok(html.indexOf("cmt-shotmiss") < html.indexOf('class="cmt-acts"'));
});
```
Замінити на:
```js
  assert.ok(html.indexOf("cmt-shotmiss") < html.indexOf('class="cmt-acts"'));
});

test("піни (спека пінів 4): replyFieldHTML(c, open) — поле викликача замість .cmt-rbox там само, де було б старе; порожньо — старе", () => {
  const calls = [];
  const replyFieldHTML = (c, open) => { calls.push([c.id, open]); return c.id === "b" ? "" : `<div class="F" data-for="${c.id}" data-open="${open}"></div>`; };
  const a = C({ id: "a", n: 1, replies: REPLIES }), b = C({ id: "b", n: 2, replies: REPLIES }), d = C({ id: "d", n: 4 });
  const html = view([a, b, d], th(["a", "b"], { replyFieldHTML }));
  assert.match(html, /<\/ol><div class="F" data-for="a" data-open="false"><\/div><\/div>/, "розгорнута гілка — поле під списком, закрите");
  assert.match(html, /<textarea class="cmt-rta" data-val="b"/, "порожній рядок від викликача — старе поле");
  assert.equal(html.includes('data-for="d"'), false, "без відповідей і без «відповідаю» поля нема — лише «Відповісти»");
  assert.deepEqual(calls.sort(), [["a", false], ["b", false]], "кличеться лише там, де поле стоїть");
  const on = view([d], th([], { replying: "d", replyFieldHTML }));
  assert.match(on, /<div class="F" data-for="d" data-open="true">/);
  assert.equal(on.includes("cmt-rbox"), false);
  assert.equal(view([C({ id: "x", n: 5, status: "resolved", replies: REPLIES })], th(["x"], { replyFieldHTML })).includes('class="F"'), false, "закритий — без поля");
});
```

У `tests/comment-pins-wiring.test.mjs`:

<!-- replace: tests/comment-pins-wiring.test.mjs -->
Знайти:
```js
  for (const n of [undefined, 0, "5", 1.5]) assert.equal(pin(team({ n }), false), "", String(n));
});
```
Замінити на:
```js
  for (const n of [undefined, 0, "5", 1.5]) assert.equal(pin(team({ n }), false), "", String(n));
});

test("поле відповіді «Коментарів» — поле ДС: чернетка з cmtReplyDraft, відкрите за open, тексти старого поля (поведінка cmtReplyField)", async () => {
  const { replyFieldHTML } = await import("../app/ds-reply.js");
  const { t, setLang } = await import("../app/i18n.js");
  const { keyHint } = await import("../app/nav.js");
  setLang("uk");
  const drafts = new Map([["c1", "Чернетка <b>"]]);
  // eslint-disable-next-line no-new-func
  const field = new Function("replyFieldHTML", "cmtReplyDraft", "t", "keyHint", "isMacPlatform", `return function cmtReplyField(c, open) ${fn("cmtReplyField")};`)(
    replyFieldHTML, drafts, t, keyHint, () => false);
  const withDraft = field({ id: "c1" }, false);
  assert.match(withDraft, /^<div class="ds-reply" data-reply-for="c1" data-open>/, "чернетка тримає поле відкритим і після перемальовки");
  assert.match(withDraft, /<textarea class="ds-reply__ta" rows="1" placeholder="Відповісти…" aria-label="Відповісти…">Чернетка &lt;b&gt;<\/textarea>/);
  assert.match(withDraft, /<span>Ctrl\+↵ — надіслати<\/span>/, "підказка — cmtReplyHint, на не-Mac через keyHint");
  assert.match(withDraft, /Скасувати[\s\S]*Надіслати/);
  assert.match(field({ id: "c2" }, false), /^<div class="ds-reply" data-reply-for="c2"><textarea/, "порожнє й не «відповідаю» — закрите");
  assert.match(field({ id: "c2" }, true), /^<div class="ds-reply" data-reply-for="c2" data-open>/);
});

test("проводка поля відповіді: attachReplyField на cmtEl кличе ті самі дії; текст — з чернетки; старих .cmt-rta-обробників нема", () => {
  assert.match(src, /attachReplyField\(cmtEl, \{\n\s+onSend: \(id\) => BAR_ACTIONS\.cmtreplysend\(id\),\n\s+onCancel: \(id\) => BAR_ACTIONS\.cmtreplycancel\(id\),\n\s+onDraft: \(id, text\) => \{ cmtReplyDraft\.set\(id, text\); armReply\(id\); \},\n\}\);/);
  assert.match(fn("paintComments"), /pinHTML: cmtRowPin,[^\n]*\n\s+replyFieldHTML: cmtReplyField,/);
  assert.match(src, /cmtreplysend: \(id\) => \{\n[^\n]*\n\s+const text = String\(cmtReplyDraft\.get\(id\) \?\? ''\)\.trim\(\);/);
  assert.match(src, /cmtreply: \(id\) => \{[\s\S]*?\.ds-reply\[data-reply-for="\$\{CSS\.escape\(id\)\}"\] \.ds-reply__ta`\)\?\.focus\(\);/);
  assert.match(fn("paintComments"), /act\.classList\.contains\('ds-reply__ta'\) \? `\.ds-reply\[data-reply-for=/, "фокус і каретка поля переживають перемальовку");
  const fo = /\/\* Порожнє поле відповіді втратило фокус[\s\S]*?\n\}\);/.exec(src)?.[0] ?? "";
  assert.match(fo, /cmtPainting \? null/, "перемальовка — не втрата фокусу");
  assert.match(fo, /if \(!String\(cmtReplyDraft\.get\(cmtReplying\) \?\? ''\)\.trim\(\)\) cmtReplying = null;/);
});
```

У `tests/comments-wiring.test.mjs`:

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  const arm = /function armReplyBox\(ta\) \{[\s\S]*?\n\}/.exec(src)[0];
  assert.match(arm, /classList\.add\('cmt-rbox--on'\);/, "armReplyBox ставить клас без перемальовки");
  assert.doesNotMatch(arm, /paintComments/, "перемальовка в armReplyBox губить каретку");
  const fi = /cmtEl\.addEventListener\('focusin'[\s\S]*?\n\}\);/.exec(src)[0];
  assert.match(fi, /armReplyBox\(ta\)/);
  assert.match(src, /cmtReplyDraft\.set\(ev\.target\.dataset\.val, ev\.target\.value\); armReplyBox\(ev\.target\);/, "набір після Esc знову розгортає поле (N1)");
  assert.match(fi, /if \(cmtRestoringFocus\) return;/, "фокус, повернутий перемальовкою, не мусить знову розгортати поле (Esc)");
  assert.match(src, /cmtRestoringFocus = true;[^\n]*\n\s*try \{ el\?\.focus\(\); \} finally \{ cmtRestoringFocus = false; \}/, "прапор довкола focus() у paintComments");
  assert.match(arm, /for \(const b of cmtEl\.querySelectorAll\('\.cmt-rbox--on'\)\) if \(b !== box\) b\.classList\.remove\('cmt-rbox--on'\);/, "розгорнутий рядок — один");
```
Замінити на:
```js
  /* Поле відповіді — поле ДС (спека пінів 4); його проводку тримає `tests/comment-pins-wiring.test.mjs`. Тут — що лишилось від 0.35. */
  const arm = fn("armReply");
  assert.doesNotMatch(arm, /paintComments/, "перемальовка в armReply губить каретку");
  const fi = /cmtEl\.addEventListener\('focusin'[\s\S]*?\n\}\);/.exec(src)[0];
  assert.match(fi, /armReply\(f\.dataset\.replyFor\)/);
  assert.match(fi, /if \(cmtRestoringFocus\) return;/, "фокус, повернутий перемальовкою, не мусить знову розгортати поле (Esc)");
  assert.match(src, /cmtRestoringFocus = true;[^\n]*\n\s*try \{ el\?\.focus\(\); \} finally \{ cmtRestoringFocus = false; \}/, "прапор довкола focus() у paintComments");
  assert.doesNotMatch(src, /cmt-rta|cmt-rbox|armReplyBox/, "старе поле відповіді лишилось лише в превʼю (ext-comments.js)");
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 4`: «поле відповіді «Коментарів» — поле ДС …» і «проводка поля відповіді …» (`comment-pins-wiring`), «піни (спека пінів 4): replyFieldHTML(c, open) …» (`comments-view-replies`), «новини з відповідями …» (`comments-wiring`: ще нема `armReply`).

- [ ] **Крок 3: вид.** У `app/comments-view.js` (рядок 7):

<!-- replace: app/comments-view.js -->
Знайти:
```js
  const box = canReply && (replying || (n && expanded))
    ? `<div class="cmt-rbox${replying ? " cmt-rbox--on" : ""}"><textarea class="cmt-rta" data-val="${esc(c.id)}"`
```
Замінити на:
```js
  const showBox = canReply && (replying || (n && expanded));
  const field = showBox && typeof st.replyFieldHTML === "function" ? String(st.replyFieldHTML(c, replying) || "") : "";   // спека пінів 4: поле ДС від викликача
  const box = showBox
    ? field || `<div class="cmt-rbox${replying ? " cmt-rbox--on" : ""}"><textarea class="cmt-rta" data-val="${esc(c.id)}"`
```

<!-- replace: app/comments-view.js -->
Знайти:
```js
 *  Гілка відповідей (0.35; без `threads` картка як була): `threads: Set` (розгорнуті id коментарів), `replying: id`, `replyEdit: "cid|rid"`,
 *  `replyDelAsk: "cid|rid"`, `repliesDown: рядок причини` (смуга «відповіді команди недоступні», коли команда жива), `isOwnReply(r)`, `canDeleteReply(r)`, `repliesOff(c) → рядок причини|null`, `repliesNote: false` (превʼю: «відповіді вимкнені» — тихо, без рядка-примітки під карткою); `fresh` — id коментарів І відповідей.
```
Замінити на:
```js
 *  Гілка відповідей (0.35; без `threads` картка як була): `threads: Set` (розгорнуті id коментарів), `replying: id`, `replyEdit: "cid|rid"`,
 *  `replyFieldHTML(c, open)` → рядок (поле відповіді ДС подає викликач — модуль їде в превʼю й ДС не імпортує; порожньо — `.cmt-rbox`, як було),
 *  `replyDelAsk: "cid|rid"`, `repliesDown: рядок причини` (смуга «відповіді команди недоступні», коли команда жива), `isOwnReply(r)`, `canDeleteReply(r)`, `repliesOff(c) → рядок причини|null`, `repliesNote: false` (превʼю: «відповіді вимкнені» — тихо, без рядка-примітки під карткою); `fresh` — id коментарів І відповідей.
```

- [ ] **Крок 4: застосунок.** У `app/app.js` (рядок 8):

<!-- replace: app/app.js -->
Знайти:
```js
import { bubbleHTML } from './ds-bubble.js';
import { cleanTitle, readHomeUi, relTime, retitle, taskKey } from './tasks-model.js';
```
Замінити на:
```js
import { bubbleHTML } from './ds-bubble.js';
import { attachReplyField, replyFieldHTML } from './ds-reply.js';
import { cleanTitle, readHomeUi, relTime, retitle, taskKey } from './tasks-model.js';
```

<!-- replace: app/app.js -->
Знайти:
```js
    pinHTML: cmtRowPin,   // спека пінів 4: номер рядка — бульбашка ДС (модуль виду їде в превʼю й ДС не імпортує)
    threads: cmtThreads, replying: cmtReplying, replyEdit: cmtReplyEdit, replyDelAsk: cmtReplyDelAsk,
```
Замінити на:
```js
    pinHTML: cmtRowPin,   // спека пінів 4: номер рядка — бульбашка ДС (модуль виду їде в превʼю й ДС не імпортує)
    replyFieldHTML: cmtReplyField,
    threads: cmtThreads, replying: cmtReplying, replyEdit: cmtReplyEdit, replyDelAsk: cmtReplyDelAsk,
```

<!-- replace: app/app.js -->
Знайти:
```js
  /* Поле відповіді / правки відповіді: їх кілька на панелі — шукаємо за `data-val` (id коментаря чи `cid|rid`). */
  const rKind = act && cmtEl.contains(act) ? ['cmt-rta', 'cmt-redit'].find((k) => act.classList.contains(k)) : null;
  const keep = act && cmtEl.contains(act) && (act.id === 'cmt-q' || act.classList.contains('cmt-edit') || rKind)
    ? { sel: rKind ? `.${rKind}[data-val="${CSS.escape(act.dataset.val || '')}"]` : (act.id === 'cmt-q' ? '#cmt-q' : '.cmt-edit'), range: [act.selectionStart, act.selectionEnd] }
```
Замінити на:
```js
  /* Поле відповіді (ДС, за `data-reply-for`) / правки відповіді (за `data-val` = `cid|rid`): їх кілька на панелі. */
  const rSel = !act || !cmtEl.contains(act) ? null
    : act.classList.contains('ds-reply__ta') ? `.ds-reply[data-reply-for="${CSS.escape(act.closest('.ds-reply')?.dataset.replyFor || '')}"] .ds-reply__ta`
      : act.classList.contains('cmt-redit') ? `.cmt-redit[data-val="${CSS.escape(act.dataset.val || '')}"]` : null;
  const keep = act && cmtEl.contains(act) && (act.id === 'cmt-q' || act.classList.contains('cmt-edit') || rSel)
    ? { sel: rSel || (act.id === 'cmt-q' ? '#cmt-q' : '.cmt-edit'), range: [act.selectionStart, act.selectionEnd] }
```

<!-- replace: app/app.js -->
Знайти:
```js
  /* Те саме для відповідей: набране в полі відповіді (по коментарю) і в правці відповіді переживає перемальовування. */
  for (const ta of cmtEl.querySelectorAll('.cmt-rta')) { const d = cmtReplyDraft.get(ta.dataset.val); if (d != null) ta.value = d; }
```
Замінити на:
```js
  /* Те саме для правки відповіді (чернетку поля відповіді малює сам `cmtReplyField`). */
```

<!-- replace: app/app.js -->
Знайти:
```js
  return bubbleHTML({ n: c.n, tone, markHTML: agent ? agentMarkSlot('idle', 14, `cmp:${c.id}`) : '' });
}
```
Замінити на:
```js
  return bubbleHTML({ n: c.n, tone, markHTML: agent ? agentMarkSlot('idle', 14, `cmp:${c.id}`) : '' });
}
/** Поле відповіді «Коментарів» — поле ДС (спека пінів 4): чернетка з `cmtReplyDraft`, відкрите, поки `cmtReplying`; клавіші й кнопки —
 *  `attachReplyField` на `cmtEl` (⌘↵ / Ctrl+↵, як було). Підказка — та сама, що в старому полі. */
function cmtReplyField(c, open) {
  return replyFieldHTML({ id: c.id, value: cmtReplyDraft.get(c.id) || '', open, placeholder: t('cmtReplyPh'), sendLabel: t('cmtReplySend'),
    cancelLabel: t('cmtCancel'), hint: keyHint(t('cmtReplyHint'), isMacPlatform()) });
}
```

<!-- replace: app/app.js -->
Знайти:
```js
    cmtReplying = id; paintComments(); cmtEl.querySelector(`.cmt-rta[data-val="${CSS.escape(id)}"]`)?.focus();
  },
  cmtreplysend: (id) => {
    const c = cmtSnap?.comments?.find((x) => x && x.id === id);
    const text = String(cmtEl.querySelector(`.cmt-rta[data-val="${CSS.escape(id)}"]`)?.value ?? cmtReplyDraft.get(id) ?? '').trim();
```
Замінити на:
```js
    cmtReplying = id; paintComments(); cmtEl.querySelector(`.ds-reply[data-reply-for="${CSS.escape(id)}"] .ds-reply__ta`)?.focus();
  },
  cmtreplysend: (id) => {
    const c = cmtSnap?.comments?.find((x) => x && x.id === id);
    const text = String(cmtReplyDraft.get(id) ?? '').trim();   // чернетку веде onDraft поля на кожен набір
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (ev.target.classList?.contains('cmt-edit')) { cmtDraft = ev.target.value; return; }
  if (ev.target.classList?.contains('cmt-rta')) { cmtReplyDraft.set(ev.target.dataset.val, ev.target.value); armReplyBox(ev.target); return; }   // після Esc фокус у полі лишається, а focusin вдруге не спрацює
  if (ev.target.classList?.contains('cmt-redit')) { cmtReplyEditDraft = ev.target.value; return; }
```
Замінити на:
```js
  if (ev.target.classList?.contains('cmt-edit')) { cmtDraft = ev.target.value; return; }
  if (ev.target.classList?.contains('cmt-redit')) { cmtReplyEditDraft = ev.target.value; return; }
```

<!-- replace: app/app.js -->
Знайти:
```js
/* Фокус у полі відповіді відкриває рядок «Надіслати / Скасувати» (у розгорнутій гілці з відповідями поле стоїть без нього): `replying` = цей
   коментар, `cmt-rbox--on` ставимо прямо, БЕЗ перемальовки — вона замінила б textarea посеред mousedown і згубила б каретку та виділення.
   Наступна звичайна перемальовка дає той самий стан із `cmtReplying`. */
function armReplyBox(ta) {
  const id = ta.dataset.val;
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  if (!c || c.status !== 'open' || repliesOff(c) != null || cmtReplying === id) return;
  cmtReplying = id;
  const box = ta.closest('.cmt-rbox');
  for (const b of cmtEl.querySelectorAll('.cmt-rbox--on')) if (b !== box) b.classList.remove('cmt-rbox--on');   // розгорнутий рядок — один
  box?.classList.add('cmt-rbox--on');
```
Замінити на:
```js
/* Фокус або набір у полі відповіді — `replying` = цей коментар БЕЗ перемальовки (вона замінила б textarea посеред mousedown і згубила б
   каретку); поле ДС розгортається саме. Наступна звичайна перемальовка дає той самий стан із `cmtReplying`. */
function armReply(id) {
  const c = cmtSnap?.comments?.find((x) => x && x.id === id);
  if (!c || c.status !== 'open' || repliesOff(c) != null) return;
  cmtReplying = id;
```

<!-- replace: app/app.js -->
Знайти:
```js
  const ta = ev.target.closest?.('.cmt-rta');
  if (ta) armReplyBox(ta);
```
Замінити на:
```js
  const f = ev.target.closest?.('.ds-reply');
  if (f) armReply(f.dataset.replyFor);
});
/* Порожнє поле відповіді втратило фокус — закривається (ДС), і `replying` знімаємо, щоб перемальовка не розгорнула його знову. */
cmtEl.addEventListener('focusout', (ev) => {
  const f = cmtPainting ? null : ev.target.closest?.('.ds-reply');
  if (!f || f.contains(ev.relatedTarget) || cmtReplying !== f.dataset.replyFor) return;
  if (!String(cmtReplyDraft.get(cmtReplying) ?? '').trim()) cmtReplying = null;
```

<!-- replace: app/app.js -->
Знайти:
```js
  const ta = ev.target.closest?.('.cmt-edit, .cmt-rta, .cmt-redit');
  if (!ta) return;
  const [save, cancel] = ta.classList.contains('cmt-rta') ? ['cmtreplysend', 'cmtreplycancel']
    : ta.classList.contains('cmt-redit') ? ['cmtreditsave', 'cmtreditcancel'] : ['cmteditsave', 'cmteditcancel'];
  if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); BAR_ACTIONS[save](ta.dataset.val); }
  else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS[cancel](ta.dataset.val); }
```
Замінити на:
```js
  const ta = ev.target.closest?.('.cmt-edit, .cmt-redit');   // поле відповіді — своя проводка (`attachReplyField` нижче)
  if (!ta) return;
  const [save, cancel] = ta.classList.contains('cmt-redit') ? ['cmtreditsave', 'cmtreditcancel'] : ['cmteditsave', 'cmteditcancel'];
  if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); BAR_ACTIONS[save](ta.dataset.val); }
  else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS[cancel](ta.dataset.val); }
});
/* Поле відповіді ДС (спека пінів 4): ⌘↵ / Ctrl+↵ — `cmtreplysend`; «Скасувати» й Esc у порожньому — `cmtreplycancel`; Esc із чернеткою лише
   знімає фокус. Esc поле забирає собі — глобальний Esc панель не закриває. Кнопки поля — `data-reply-act`, не `data-act`: делегація вище їх оминає. */
attachReplyField(cmtEl, {
  onSend: (id) => BAR_ACTIONS.cmtreplysend(id),
  onCancel: (id) => BAR_ACTIONS.cmtreplycancel(id),
  onDraft: (id, text) => { cmtReplyDraft.set(id, text); armReply(id); },
```

У `app/styles.css` (рядок 9):

<!-- replace: app/styles.css -->
Знайти:
```css
.cmt-rbox{margin-top:6px}
.cmt-rta{width:100%;box-sizing:border-box;height:30px;background:var(--s1);color:var(--hi);border:1px solid var(--line);border-radius:var(--r-sm);padding:6px 8px;font:inherit;font-size:12px;resize:none;display:block}
```
Замінити на:
```css
.cmt-rbox{margin-top:6px}
.cmt-thread>.ds-reply{margin-top:6px}   /* поле відповіді ДС (спека пінів 4) — той самий відступ, що в старого */
.cmt-rta{width:100%;box-sizing:border-box;height:30px;background:var(--s1);color:var(--hi);border:1px solid var(--line);border-radius:var(--r-sm);padding:6px 8px;font:inherit;font-size:12px;resize:none;display:block}
```

- [ ] **Крок 5: зелений.** Юніт-прогін → `# pass 4173`, `# fail 0`.

- [ ] **Крок 6: коміт.**
  ```bash
  git add app/comments-view.js app/app.js app/styles.css tests/comments-view-replies.test.mjs tests/comment-pins-wiring.test.mjs tests/comments-wiring.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(comments): поле відповіді — поле ДС (хук replyFieldHTML, attachReplyField на панелі): 32 px, на фокусі три рядки, кнопки в полі; ⌘↵ надсилає, Esc виходить, дії cmtreplysend/cmtreplycancel — як були; панель превʼю — стара, відомий розрив (спека пінів 4)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/comments-view.js app/app.js app/styles.css tests/comments-view-replies.test.mjs tests/comment-pins-wiring.test.mjs tests/comments-wiring.test.mjs
  ```

- [ ] **Крок 7: свідок.** Вид забуває поле викликача:
  ```bash
  sed -i '' 's/    ? field || `<div class="cmt-rbox/    ? `<div class="cmt-rbox/' app/comments-view.js && node --test tests/comments-view-replies.test.mjs; git checkout -- app/comments-view.js
  ```
  → `# fail 1` — «піни (спека пінів 4): replyFieldHTML(c, open) …». Після `checkout` → `# pass 19`.

---

## Завдання 5: поле відповіді «Агента» — поле ДС, Enter надсилає

**Файли:**
- Змінити: `tests/flow-edits-view.test.mjs`, `app/flow-edits-view.js`, `app/styles.css`, `tests/_ds-ratchet.json`

- [ ] **Крок 1: тести.** У `tests/flow-edits-view.test.mjs`:

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
    assert.ok(h.includes('data-ag="search"') && h.includes('data-ag="close"'));
  }
});
```
Замінити на:
```js
    assert.ok(h.includes('data-ag="search"') && h.includes('data-ag="close"'));
  }
});

/* Піни, план B (спека пінів 4): поле відповіді панелі «Агент» — поле ДС; Enter надсилає (`enterSends`). */
test("render: поле відповіді — поле ДС за ключем картки, data-rep лишається; чернетка відкриває; старих .ag-rep/.ag-send нема", () => {
  const ui = newUiState(); ui.drafts["pin:p1"] = "Майже <b>";
  const html = HT(MP([PIN({ state: "awaiting" }), PIN({ key: "pin:p2", id: "p2", state: "awaiting" })]), ui);
  assert.match(html, /<div class="ds-reply" data-reply-for="pin:p1" data-open data-rep="p1"><textarea class="ds-reply__ta" rows="1" placeholder="Відповісти" aria-label="Відповісти">Майже &lt;b&gt;<\/textarea>/);
  assert.match(html, /<div class="ds-reply" data-reply-for="pin:p2" data-rep="p2"><textarea/, "без чернетки — поле в спокої (32 px)");
  assert.match(html, /data-reply-act="cancel"><span class="ds-btn__label">Скасувати<\/span>[\s\S]*?data-reply-act="send"><span class="ds-btn__label">Надіслати</);
  assert.doesNotMatch(html, /ag-rep|ag-send/);
});

test("bind: Enter у полі — fe-reply/fe-why з обрізаним текстом, чернетка порожніє, поле очищене; набір веде ui.drafts; клік у полі не згортає картку", () => {
  const on = {};
  const el = { addEventListener: (type, f) => { (on[type] ??= []).push(f); }, removeEventListener() {}, contains: () => true };
  const ui = newUiState();
  ui.model = MP([PIN({ state: "awaiting" })]);
  const events = [];
  let renders = 0;
  const dispose = bindAgentPanel(el, { ui, onEvent: (ev) => events.push(ev), rerender: () => { renders += 1; } });
  const send = { disabled: false }, foot = { inert: false };
  const field = { dataset: { replyFor: "pin:p1" }, removeAttribute() {}, setAttribute() {}, contains: () => false, ownerDocument: { activeElement: null },
    querySelector: (s) => (s === ".ds-reply__ta" ? ta : s === ".ds-reply__foot" ? foot : send) };
  const ta = { value: "", style: {}, scrollHeight: 18, ownerDocument: { defaultView: { getComputedStyle: () => ({ maxHeight: "158px" }) } },
    removeAttribute() {}, toggleAttribute() {}, focus() { this.focused = true; }, matches: (s) => s === ".ds-reply__ta",
    closest: (s) => (s === ".ds-reply" || s === ".ds-reply__ta" ? (s === ".ds-reply" ? field : ta) : null), blur() {} };
  const fire = (type, ev) => { for (const f of on[type] ?? []) f(ev); };
  ta.value = "  Так, роби  ";
  fire("input", { target: ta });
  assert.equal(ui.drafts["pin:p1"], "  Так, роби  ");
  let stopped = false;
  const key = { key: "Enter", target: ta, preventDefault() {}, stopPropagation() { stopped = true; } };
  fire("keydown", key);
  assert.deepEqual(events.map((e) => [e.type, e.text, e.awaiting]), [["fe-reply", "Так, роби", true]]);
  assert.equal(ui.drafts["pin:p1"], "");
  assert.equal(ta.value, "", "прийняте — поле очищене");
  assert.ok(stopped, "набір у полі не доходить до клавіш оболонки");
  ta.value = "рядок";
  fire("keydown", { key: "Enter", shiftKey: true, target: ta, preventDefault() { throw new Error("Shift+Enter — новий рядок"); }, stopPropagation() {} });
  assert.equal(events.length, 1);
  fire("click", { target: { closest: (s) => (s === ".ds-reply" ? field : null) } });
  assert.equal(renders, 0, "клік у полі не відкриває й не згортає картку");
  assert.equal(ta.focused, true, "клік повз текст поля — фокус у поле (ДС)");
  assert.equal(typeof dispose, "function");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# fail 2`: «render: поле відповіді — поле ДС за ключем картки …», «bind: Enter у полі …».

- [ ] **Крок 3: панель.** У `app/flow-edits-view.js` (рядок 10):

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
import { bubbleHTML } from "./ds-bubble.js";
import { awaiting, isTaken, isV3, visibleChecks } from "./flow-edits-model.js";
```
Замінити на:
```js
import { bubbleHTML } from "./ds-bubble.js";
import { attachReplyField, clearReply, growReply, replyFieldHTML } from "./ds-reply.js";
import { awaiting, isTaken, isV3, visibleChecks } from "./flow-edits-model.js";
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    ? `<div class="ag-rep"><textarea data-rep="${esc(it.id)}" rows="1" placeholder="${esc(t("agReply"))}" aria-label="${esc(t("agReply"))}">${esc(draft)}</textarea><button class="ag-send" type="button"${draft.trim() === "" ? " hidden" : ""}>${esc(t("agSend"))}</button></div>` : "";
```
Замінити на:
```js
    ? replyFieldHTML({ id: it.key, value: draft, placeholder: t("agReply"), sendLabel: t("agSend"), cancelLabel: t("cmtCancel"), attrs: `data-rep="${esc(it.id)}"` })   // спека пінів 4: поле ДС, Enter надсилає
    : "";
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js

const autosize = (ta) => { ta.style.height = "auto"; ta.style.height = Math.min(120, ta.scrollHeight) + "px"; };

/** Перемальовує панель в `el`. Чернетки, фокус із кареткою, прокрутка й годинники марок переживають перемальовування. */
```
Замінити на:
```js

/** Перемальовує панель в `el`. Чернетки, фокус із кареткою, прокрутка й годинники марок переживають перемальовування. */
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    q: act.classList.contains("ag-q"), rep: act.matches("[data-rep]") ? act.closest(".ag-it")?.dataset.key : null,
```
Замінити на:
```js
    q: act.classList.contains("ag-q"), rep: act.matches(".ds-reply__ta") ? act.closest(".ag-it")?.dataset.key : null,
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    for (const ta of el.querySelectorAll("[data-rep]")) autosize(ta);
```
Замінити на:
```js
    for (const ta of el.querySelectorAll(".ds-reply[data-open] .ds-reply__ta")) growReply(ta);   // чернетка довша за три рядки — висота під неї
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    else if (want?.startsWith("rep:")) target = [...el.querySelectorAll(".ag-it")].find((c) => c.dataset.key === want.slice(4))?.querySelector("[data-rep]") ?? null;
    else if (want?.startsWith("card:")) target = [...el.querySelectorAll(".ag-it")].find((c) => (c.dataset.key ?? c.dataset.ck) === want.slice(5)) ?? null;
    if (target) {
      target.focus({ preventScroll: true });
      if (keep && typeof target.setSelectionRange === "function" && keep.start !== null && (target.matches("[data-rep]") || target.matches(".ag-q"))) {
```
Замінити на:
```js
    else if (want?.startsWith("rep:")) target = [...el.querySelectorAll(".ag-it")].find((c) => c.dataset.key === want.slice(4))?.querySelector(".ds-reply__ta") ?? null;
    else if (want?.startsWith("card:")) target = [...el.querySelectorAll(".ag-it")].find((c) => (c.dataset.key ?? c.dataset.ck) === want.slice(5)) ?? null;
    if (target) {
      target.focus({ preventScroll: true });
      if (keep && typeof target.setSelectionRange === "function" && keep.start !== null && (target.matches(".ds-reply__ta") || target.matches(".ag-q"))) {
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
  const send = (card) => {
    const ta = card?.querySelector("[data-rep]");
    if (!ta) return;
    const text = ta.value.trim(), item = find(card.dataset.key);
    if (text === "" || !item) { ta.focus(); return; }
    ui.drafts[item.key] = "";
    emit(replyEventFor(item, text));
    ta.value = "";
    autosize(ta);
    const b = card.querySelector(".ag-send"); if (b) b.hidden = true;
  };
```
Замінити на:
```js
  /* Поле відповіді — поле ДС (спека пінів 4): Enter надсилає (Shift+Enter — рядок), «Скасувати» й Esc у порожньому — очищають, Esc із
     чернеткою — лише знімає фокус. Чернетка — `ui.drafts[key]` на кожен набір. */
  const reply = attachReplyField(el, {
    enterSends: true,
    onSend: (key, text, field) => {
      const item = find(key);
      if (!item) return;
      ui.drafts[key] = "";
      emit(replyEventFor(item, text));
      clearReply(field);
    },
    onCancel: (key) => { ui.drafts[key] = ""; },
    onDraft: (key, text) => { ui.drafts[key] = text; },
  });
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    if (tg.closest("[data-rep]")) return;
    const sendBtn = tg.closest(".ag-send");
    if (sendBtn) { send(sendBtn.closest(".ag-it")); return; }
```
Замінити на:
```js
    if (tg.closest(".ds-reply")) return;   // поле й його кнопки — своя проводка; рядок не згортається
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    if (tg.matches?.("[data-rep]")) {
      const card = tg.closest(".ag-it"), b = card.querySelector(".ag-send");
      ui.drafts[card.dataset.key] = tg.value;
      if (b) b.hidden = tg.value.trim() === "";
      autosize(tg);
    } else if (tg.matches?.(".ag-q")) {
```
Замінити на:
```js
    if (tg.matches?.(".ag-q")) {
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    if (tg.matches?.("[data-rep]")) {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(tg.closest(".ag-it")); }
      else if (e.key === "Escape") tg.blur();
      return;
    }
```
Замінити на:
```js
    if (tg.matches?.(".ds-reply__ta")) { e.stopPropagation(); return; }   // набір у полі не доходить до гарячих клавіш оболонки; Enter і Esc — поле
```

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
    el.removeEventListener("keydown", onKey); el.removeEventListener("focusout", onFocusOut);
  };
```
Замінити на:
```js
    el.removeEventListener("keydown", onKey); el.removeEventListener("focusout", onFocusOut);
    reply.destroy();
  };
```

- [ ] **Крок 4: стилі — спершу `grep`.** Після кроку 3 класів `.ag-rep` / `.ag-send` у коді більше ніхто не малює:
  ```bash
  git grep -n -E 'ag-rep|ag-send' -- app commenter/src ':!app/styles.css'; echo "rc=$?"
  ```
  → лише `rc=1` (нічого не знайдено). Згадки в `tests/` — не користувачі: юніт `flow-edits-view` перевіряє, що класів нема, а живі тести переписує завдання 6. Знайшовся хоч один рядок — **не прибирайте** правила, зупиніться й надішліть контролерові вивід. Порожньо — у `app/styles.css` (рядок 11):

<!-- replace: app/styles.css -->
Знайти:
```css
.ag-q::placeholder,.ag-rep textarea::placeholder{color:var(--dim)}
```
Замінити на:
```css
.ag-q::placeholder{color:var(--dim)}
```

<!-- replace: app/styles.css -->
Знайти:
```css
.ag-rep{display:flex;align-items:flex-end;gap:6px;margin-top:9px}
.ag-rep textarea{flex:1;min-width:0;height:32px;min-height:32px;max-height:120px;padding:7px 9px;resize:none;border:1px solid var(--line2);border-radius:var(--r-sm);background:var(--s0);color:var(--hi);font:inherit;font-size:12.5px;line-height:1.35;outline:none}
.ag-rep textarea:focus{border-color:var(--pick)}
.ag-send{flex:none;height:32px;padding:0 12px;border:0;border-radius:var(--r-sm);background:var(--hi);color:var(--s0);font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.ag-send:hover{opacity:.9}
.ag-send[hidden]{display:none}
```
Замінити на:
```css
.ag-m>.ds-reply{margin-top:9px}   /* поле відповіді ДС (спека пінів 4) — той самий відступ, що в старого .ag-rep */
```

- [ ] **Крок 5: храповик.** Юніт-прогін → `# fail 1` — «храповик: знімок не відстає …»: літералів `font-size` у `styles.css` поменшало. Опустити знімок:
  ```bash
  UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs >/dev/null; git diff tests/_ds-ratchet.json | grep '^[-+] '
  ```
  → `-    "font-size": 316,` / `+    "font-size": 314,` (на іншій базі числа інші, різниця — 2).

- [ ] **Крок 6: зелений.** Юніт-прогін → `# pass 4175`, `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add app/flow-edits-view.js app/styles.css tests/_ds-ratchet.json tests/flow-edits-view.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): поле відповіді — поле ДС з enterSends (Enter надсилає, Shift+Enter — рядок, Esc із чернеткою знімає фокус); старі .ag-rep/.ag-send прибрано, храповик опущено (спека пінів 4)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/flow-edits-view.js app/styles.css tests/_ds-ratchet.json tests/flow-edits-view.test.mjs
  ```

- [ ] **Крок 8: свідок.** Enter перестає надсилати:
  ```bash
  sed -i '' 's/^    enterSends: true,$/    enterSends: false,/' app/flow-edits-view.js && node --test tests/flow-edits-view.test.mjs; git checkout -- app/flow-edits-view.js
  ```
  → `# fail 1` — «bind: Enter у полі …». Після `checkout` → `# pass 58`.

---

## Завдання 6: живі тести й еталон коментатора

**Файли:**
- Змінити: `tests/live/fixtures/agent-panel.html`, `tests/live/agent-sources.test.mjs`, `tests/live/commenter-host.test.mjs`, `tests/live/comments-panel.test.mjs`, `tests/live/comments-team.test.mjs`, `tests/live/flow-edits-view.test.mjs`, `tests/live/flow-edits.test.mjs`, `tests/live/overview-comments.test.mjs`
- Перезняти: `tests/fixtures/commenter-golden/*.html`

Живі тести, що звіряли старий вигляд: фіолетовий пін (`rgb(124, 108, 240)`), інлайн-фон за `audiences[i].color`, крапку `ag-dot` у рядку «Коментарів», поля `textarea.cmt-rta` / `[data-rep]` і кнопку `.ag-send`. `preview-comments` не змінюється: панель превʼю тримає старе поле `textarea.cmt-rta`, а кольорів піна цей тест не звіряє (піни превʼю нові — спільний бандл). Фікстура панелі «Агент» вантажить тепер `tokens.css` і `ds.css` — без них поле ДС не має розмірів.

- [ ] **Крок 1: фікстура.** У `tests/live/fixtures/agent-panel.html`:

<!-- replace: tests/live/fixtures/agent-panel.html -->
Знайти:
```html
<title>Панель «Агент» (фікстура живих тестів)</title>
<link rel="stylesheet" href="../../../app/styles.css">
```
Замінити на:
```html
<title>Панель «Агент» (фікстура живих тестів)</title>
<link rel="stylesheet" href="../../../app/tokens.css">
<link rel="stylesheet" href="../../../app/ds.css">
<link rel="stylesheet" href="../../../app/styles.css">
```

- [ ] **Крок 2: панель «Агент».** У `tests/live/flow-edits-view.test.mjs`:

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
  const page = await open();
  try {
    const ta = page.locator(`${card("e1")} [data-rep]`);
    await ta.click();
    await page.keyboard.type("Так");
```
Замінити на:
```js
  const page = await open();
  try {
    const ta = page.locator(`${card("e1")} [data-rep] .ds-reply__ta`);
    await ta.click();
    await page.keyboard.type("Так");
```

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
    await page.locator(`${card("e3")} [data-rep]`).click();
```
Замінити на:
```js
    await page.locator(`${card("e3")} [data-rep] .ds-reply__ta`).click();
```

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
test("«Надіслати» невидима до введення; видима при непорожньому тексті; клік надсилає", async () => {
  const page = await open();
  try {
    const btn = page.locator(`${card("e1")} .ag-send`);
    assert.equal(await btn.isVisible(), false);
    await page.locator(`${card("e1")} [data-rep]`).click();
    await page.keyboard.type("  ");
    assert.equal(await btn.isVisible(), false, "пробіли не відкривають кнопку");
    await page.keyboard.type("ок");
    assert.equal(await btn.isVisible(), true);
```
Замінити на:
```js
test("поле ДС (спека пінів 4): у спокої закрите; фокус відкриває; «Надіслати» вимкнена до тексту (пробіли — теж); клік надсилає", async () => {
  const page = await open();
  try {
    const field = page.locator(`${card("e1")} .ds-reply`);
    const btn = page.locator(`${card("e1")} [data-reply-act="send"]`);
    assert.equal(await field.getAttribute("data-open"), null, "у спокої — рядок 32 px без підвалу");
    await page.locator(`${card("e1")} [data-rep] .ds-reply__ta`).click();
    assert.equal(await field.getAttribute("data-open"), "", "фокус відкриває поле");
    await page.keyboard.type("  ");
    assert.equal(await btn.isDisabled(), true, "пробіли не вмикають кнопку");
    await page.keyboard.type("ок");
    assert.equal(await btn.isDisabled(), false);
```

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
    const ta = page.locator(`${card("e1")} [data-rep]`);
```
Замінити на:
```js
    const ta = page.locator(`${card("e1")} [data-rep] .ds-reply__ta`);
```

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
    const r = await page.evaluate(() => { const t = document.querySelector('.ag-it[data-it="e1"] [data-rep]'); return { v: t.value, focus: document.activeElement === t, s: t.selectionStart, e: t.selectionEnd }; });
    assert.deepEqual(r, { v: "абвгд", focus: true, s: 3, e: 3 });
    await page.keyboard.type("Ж");
    assert.equal(await page.locator(`${card("e1")} [data-rep]`).inputValue(), "абвЖгд");
```
Замінити на:
```js
    const r = await page.evaluate(() => { const t = document.querySelector('.ag-it[data-it="e1"] [data-rep] .ds-reply__ta'); return { v: t.value, focus: document.activeElement === t, s: t.selectionStart, e: t.selectionEnd }; });
    assert.deepEqual(r, { v: "абвгд", focus: true, s: 3, e: 3 });
    await page.keyboard.type("Ж");
    assert.equal(await page.locator(`${card("e1")} [data-rep] .ds-reply__ta`).inputValue(), "абвЖгд");
```

<!-- replace: tests/live/flow-edits-view.test.mjs -->
Знайти:
```js
    const ta = page.locator(`${card("p1")} [data-rep]`);
    await ta.click();
    await page.keyboard.type("так");
    await page.evaluate(() => window.render());
    assert.equal(await page.locator(`${card("p1")} [data-rep]`).inputValue(), "так");
```
Замінити на:
```js
    const ta = page.locator(`${card("p1")} [data-rep] .ds-reply__ta`);
    await ta.click();
    await page.keyboard.type("так");
    await page.evaluate(() => window.render());
    assert.equal(await page.locator(`${card("p1")} [data-rep] .ds-reply__ta`).inputValue(), "так");
```

У `tests/live/flow-edits.test.mjs`:

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
test("Б17b-11b. відповідь мишею й клавіатурою: картка → textarea → Enter; і кнопка `.ag-send`; Shift+Enter не надсилає", async () => {
```
Замінити на:
```js
test("Б17b-11b. відповідь мишею й клавіатурою: картка → поле ДС → Enter; і кнопка «Надіслати»; Shift+Enter не надсилає", async () => {
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    const ta = page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep]');
```
Замінити на:
```js
    const ta = page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta');
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep]').fill("Друга");
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] .ag-send').click();
```
Замінити на:
```js
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').fill("Друга");
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-reply-act="send"]').click();
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep]').fill(long);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrBadReply");
    assert.equal(await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep]').inputValue(), long, "текст не пропав");
```
Замінити на:
```js
    await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').fill(long);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__dcLastToast() === "agErrBadReply");
    assert.equal(await page.locator('#agent-panel [data-it="fe_aaaaaa"] [data-rep] .ds-reply__ta').inputValue(), long, "текст не пропав");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      await card(L).locator("[data-rep]").fill("Лишити «Далі»");
```
Замінити на:
```js
      await card(L).locator("[data-rep] .ds-reply__ta").fill("Лишити «Далі»");
```

У `tests/live/agent-sources.test.mjs`:

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  await card.locator("[data-rep]").fill("Чернетка відповіді");
  await page.evaluate(() => window.__dcPollNow());                         // перемальовка (опитування журналу) не губить поле
  assert.equal(await card.locator("[data-rep]").inputValue(), "Чернетка відповіді", "чернетка пережила перемальовку");
  assert.equal(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).count(), 1, "картка лишилась розгорнутою");
  await card.locator(".ag-send").click();
```
Замінити на:
```js
  await card.locator("[data-rep] .ds-reply__ta").fill("Чернетка відповіді");
  await page.evaluate(() => window.__dcPollNow());                         // перемальовка (опитування журналу) не губить поле
  assert.equal(await card.locator("[data-rep] .ds-reply__ta").inputValue(), "Чернетка відповіді", "чернетка пережила перемальовку");
  assert.equal(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).count(), 1, "картка лишилась розгорнутою");
  await card.locator('[data-reply-act="send"]').click();
```

- [ ] **Крок 3: пін.** У `tests/live/commenter-host.test.mjs`:

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
test("B: колір піна — з audiences[i].color, нешкідливий; без color інлайн-фону нема; data-aud", async () => {
```
Замінити на:
```js
test("B (піни v2): колір піна — власна палітра, не audiences[i].color; адресат з mark — чорнило й марка, без mark — папір; data-aud", async () => {
```

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
  const pins = (page) => page.evaluate(`[...${SH}.querySelectorAll('.pin')].map((p) => [p.dataset.aud, p.style.background])`);
```
Замінити на:
```js
  const pins = (page) => page.evaluate(`[...${SH}.querySelectorAll('.pin')].map((p) => [p.dataset.aud, p.style.background, p.classList.contains('agent'), !!p.querySelector('svg')])`);
```

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
  const got = await run(AUDS);
  assert.deepEqual(got.map((x) => x[0]), ["local", "project"]);
  assert.match(got[0][1], /rgb\(124, 108, 240\)/);
  assert.equal(got[1][1], "");
  // Не-hex колір ігнорується. `red` браузер би прийняв як фон — це ловить відсутність регекспа; `red;x` сам би відкинув
  // присвоєнням у style, тож його перевіряємо на самій функції.
  const bad = await run([{ id: "local", label: "L", color: "red" }, { id: "project", label: "P" }]);
  assert.deepEqual(bad.map((x) => x[1]), ["", ""]);
  const inj = await bootAud({ audiences: [{ id: "local", label: "L", color: "red;x" }, { id: "project", label: "P" }] });
  assert.equal(await inj.evaluate(() => window.CommentLayer._audColor({ _aud: "local" })), null);
  await inj.close();
```
Замінити на:
```js
  assert.deepEqual(await run(AUDS), [["local", "", false, false], ["project", "", false, false]], "color адресата пін більше не фарбує");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "agent" }, AUDS[1]]), [["local", "", true, true], ["project", "", false, false]],
    "адресат з mark — клас agent (чорнило) і марка");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "nope" }, AUDS[1]]), [["local", "", false, false], ["project", "", false, false]], "невідома марка — ігнор");
  const page = await bootAud();
  assert.equal(await page.evaluate(() => typeof window.CommentLayer._audColor), "undefined", "фарбування за адресатом прибрано");
  await page.close();
```

У `tests/live/overview-comments.test.mjs`:

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
test("V1: «Огляд» у просторі з командним каналом — локальні піни фіолетові з data-aud=local", async () => {
  const page = await overview();
  const pins = await shadow(page, `return [...root.querySelectorAll('.cp .pin')].map((p) => ({ aud: p.dataset.aud ?? null, bg: getComputedStyle(p).backgroundColor }));`);
  assert.ok(pins.length >= 3, `піни полотна: ${JSON.stringify(pins)}`);
  const single = pins.filter((p) => p.aud !== null);
  assert.ok(single.length >= 3, "жоден пін полотна не несе data-aud");
  for (const p of single) assert.deepEqual(p, { aud: "local", bg: "rgb(124, 108, 240)" });
```
Замінити на:
```js
test("V1 (піни v2): «Огляд» у просторі з командним каналом — локальні піни агента: чорнило з data-aud=local", async () => {
  const page = await overview();
  const read = () => shadow(page, `return [...root.querySelectorAll('.cp .pin')].map((p) => ({ aud: p.dataset.aud ?? null, bg: getComputedStyle(p).backgroundColor }));`);
  let pins = await read();
  for (let i = 0; i < 20 && pins.some((p) => p.aud !== null && p.bg !== "rgb(24, 24, 24)"); i += 1) { await page.waitForTimeout(100); pins = await read(); }   // тон гасне за 320 мс
  assert.ok(pins.length >= 3, `піни полотна: ${JSON.stringify(pins)}`);
  const single = pins.filter((p) => p.aud !== null);
  assert.ok(single.length >= 3, "жоден пін полотна не несе data-aud");
  for (const p of single) assert.deepEqual(p, { aud: "local", bg: "rgb(24, 24, 24)" });   // --pi = --ds-pin-ink
```

- [ ] **Крок 4: «Коментарі».** У `tests/live/comments-team.test.mjs`:

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
const LOCAL_RGB = "rgb(124, 108, 240)";
```
Замінити на:
```js
const INK_RGB = "rgb(24, 24, 24)", PAPER_RGB = "rgb(253, 253, 253)";   // --ds-pin-ink / --ds-pin-paper (піни v2)
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
test("2: локальний пін фіолетовий з data-aud=local, командний — іншого кольору", async (t) => {
```
Замінити на:
```js
test("2 (піни v2): локальний пін агента — чорнило з data-aud=local, прочитаний командний — папір", async (t) => {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
    return r.length >= 2 ? r : null;
  }, "два піни в рамці");
  const byAud = Object.fromEntries(pins.map((p) => [p.aud, p]));
  assert.equal(byAud.local?.bg, LOCAL_RGB, `локальний пін: ${JSON.stringify(pins)}`);
  assert.ok(byAud.project, `командний пін без data-aud=project: ${JSON.stringify(pins)}`);
  assert.notEqual(byAud.project.bg, LOCAL_RGB, "командний пін теж фіолетовий");
```
Замінити на:
```js
    return r.length >= 2 && r.every((p) => p.bg === INK_RGB || p.bg === PAPER_RGB) ? r : null;   // тон гасне за 320 мс
  }, "два піни в рамці");
  const byAud = Object.fromEntries(pins.map((p) => [p.aud, p]));
  assert.equal(byAud.local?.bg, INK_RGB, `локальний пін: ${JSON.stringify(pins)}`);
  assert.ok(byAud.project, `командний пін без data-aud=project: ${JSON.stringify(pins)}`);
  assert.equal(byAud.project.bg, PAPER_RGB, "прочитаний командний пін — не папір");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("#cmt-panel .cmt-row .ag-dot").count(), 1, "свіжий рядок без крапки «нове»");
```
Замінити на:
```js
  assert.equal(await page.locator("#cmt-panel .cmt-row .ds-bubble--ink").count(), 1, "свіжий рядок без чорнила «нове» в номері");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await page.waitForSelector("#cmt-panel:not([hidden]) .cmt-row .ag-dot", { timeout: 8000 });   // свіжий рядок — з крапкою «нове»
```
Замінити на:
```js
  await page.waitForSelector("#cmt-panel:not([hidden]) .cmt-row .ds-bubble--ink", { timeout: 8000 });   // свіжий рядок — номер чорнилом («нове»)
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await page.fill(`${card} textarea.cmt-rta`, "Відповідь команді");
  await page.click(`${card} [data-act="cmtreplysend"]`);
```
Замінити на:
```js
  await page.fill(`${card} .ds-reply__ta`, "Відповідь команді");
  await page.click(`${card} [data-reply-act="send"]`);
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator(`${card} .ag-dot`).count(), 1, "рядок з новою відповіддю без крапки «нове»");
```
Замінити на:
```js
  assert.equal(await page.locator(`${card} .ds-bubble--ink`).count(), 1, "рядок з новою відповіддю без чорнила «нове» в номері");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  assert.match(await page.textContent(`${team} .cmt-rnote`), /Відповіді команди недоступні/);
  for (const sel of ["textarea.cmt-rta", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
    assert.equal(await page.locator(`${team} ${sel}`).count(), 0, `у командному рядку без відповідей є ${sel}`);
```
Замінити на:
```js
  assert.match(await page.textContent(`${team} .cmt-rnote`), /Відповіді команди недоступні/);
  for (const sel of [".ds-reply", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
    assert.equal(await page.locator(`${team} ${sel}`).count(), 0, `у командному рядку без відповідей є ${sel}`);
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await page.waitForSelector("#cmt-panel textarea.cmt-rta");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cmt-rta")), true, "поле відповіді не отримало фокус");
  await page.fill("#cmt-panel textarea.cmt-rta", "Перша відповідь");
  await page.click(`${row} [data-act="cmtreplysend"]`);
```
Замінити на:
```js
  await page.waitForSelector("#cmt-panel .ds-reply__ta");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), true, "поле відповіді не отримало фокус");
  await page.fill("#cmt-panel .ds-reply__ta", "Перша відповідь");
  await page.click(`${row} [data-reply-act="send"]`);
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await page.click("#cmt-panel textarea.cmt-rta");
```
Замінити на:
```js
  await page.click("#cmt-panel .ds-reply__ta");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  for (const sel of ["textarea.cmt-rta", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
```
Замінити на:
```js
  for (const sel of [".ds-reply", '[data-act="cmtreply"]', '[data-act="cmtredit"]', '[data-act="cmtrdel"]']) {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
test("28: поле відповіді — фокус відкриває «Надіслати»/«Скасувати», каретка від кліку переживає це; Esc згортає рядок кнопок і він лишається згорнутим", async (t) => {
```
Замінити на:
```js
test("28 (піни v2): поле відповіді ДС — у спокої закрите; фокус відкриває, каретка від кліку переживає це; Esc із чернеткою лише знімає фокус, у порожньому — закриває; «Надіслати» шле", async (t) => {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await page.waitForSelector("#cmt-panel textarea.cmt-rta");
  const send = '#cmt-panel [data-act="cmtreplysend"]';
  assert.equal(await page.isVisible(send), false, "кнопка видна ще до фокуса");
  await page.evaluate(() => { const ta = document.querySelector("#cmt-panel textarea.cmt-rta"); ta.value = "Дякую за"; ta.dispatchEvent(new Event("input", { bubbles: true })); });
  const box = await page.locator("#cmt-panel textarea.cmt-rta").boundingBox();
  await page.click("#cmt-panel textarea.cmt-rta", { position: { x: box.width - 3, y: box.height - 3 } });
  await page.waitForSelector(send, { state: "visible" });
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cmt-rta")), true, "фокус втрачено");
  await page.keyboard.type(" все");
  assert.equal(await page.inputValue("#cmt-panel textarea.cmt-rta"), "Дякую за все", "каретка від кліку не пережила відкриття рядка кнопок");
  await page.fill("#cmt-panel textarea.cmt-rta", "Чернетка");
  await page.press("#cmt-panel textarea.cmt-rta", "Escape");
  assert.equal(await page.locator("#cmt-panel .cmt-rbox--on").count(), 0, "Esc не згорнув поле");
  assert.equal(await page.isVisible(send), false);
  assert.equal(await page.inputValue("#cmt-panel textarea.cmt-rta"), "", "Esc не скинув чернетку");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cmt-rta")), true, "фокус не лишився в полі");
  await page.keyboard.type("Знову");
  assert.equal(await page.isVisible(send), true, "набір після Esc не повернув «Надіслати»");
```
Замінити на:
```js
  const field = `${row} .ds-reply`, ta = `${field} .ds-reply__ta`, send = `${field} [data-reply-act="send"]`;
  await page.waitForSelector(ta);
  assert.equal(await page.getAttribute(field, "data-open"), null, "поле відкрите ще до фокуса");
  await page.evaluate((s) => { const el = document.querySelector(s); el.value = "Дякую за"; el.dispatchEvent(new Event("input", { bubbles: true })); }, ta);
  const box = await page.locator(ta).boundingBox();
  await page.click(ta, { position: { x: box.width - 3, y: box.height - 3 } });
  assert.equal(await page.getAttribute(field, "data-open"), "", "фокус не відкрив поле");
  assert.equal(await page.isDisabled(send), false, "з чернеткою «Надіслати» вимкнена");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), true, "фокус втрачено");
  await page.keyboard.type(" все");
  assert.equal(await page.inputValue(ta), "Дякую за все", "каретка від кліку не пережила відкриття поля");
  await page.press(ta, "Escape");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("ds-reply__ta")), false, "Esc із чернеткою не зняв фокус");
  assert.equal(await page.inputValue(ta), "Дякую за все", "Esc із чернеткою стер її");
  assert.equal(await page.getAttribute(field, "data-open"), "", "чернетка тримає поле відкритим");
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc у полі закрив панель");
  await page.fill(ta, "");
  await page.press(ta, "Escape");
  assert.equal(await page.getAttribute(field, "data-open"), null, "Esc у порожньому не закрив поле");
  await page.click(ta);
  await page.keyboard.type("Знову");
```

У `tests/live/comments-panel.test.mjs`:

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator('#cmt-panel [data-act="cmtreply"], #cmt-panel textarea.cmt-rta').count(), 0, "у «Коментарях» є поле відповіді на пін агента");
```
Замінити на:
```js
  assert.equal(await page.locator('#cmt-panel [data-act="cmtreply"], #cmt-panel .ds-reply').count(), 0, "у «Коментарях» є поле відповіді на пін агента");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("#cmt-panel .ag-dot").count(), 0, "стара відповідь із позначкою «нова»");
```
Замінити на:
```js
  assert.equal(await page.locator("#cmt-panel .ag-dot, #cmt-panel .ds-bubble--ink").count(), 0, "стара відповідь із позначкою «нова»");
```

- [ ] **Крок 5: живі прогони** (під замком, по одному): `flow-edits-view`, `agent-sources`, `flow-edits`, `commenter-host`, `overview-comments`, `comments-team`, `comments-panel`, `pin-click-scroll`, `preview-comments` → кожен без падінь. Упав — зупиніться й надішліть сесії Visual v2 назву тесту й повідомлення: ці кроки зібрано без живого прогону (див. «Перевірка плану»).

- [ ] **Крок 6: еталон коментатора — червоний.** Живий `commenter-golden` → `# fail 4`: «тіньовий DOM … змінився» для `1-init`, `2-panel`, `3-element-compose`, `4-multi` — змінився `STYLE` піна.

- [ ] **Крок 7: перезняти.** Як звичайний живий тест, але з `DC_GOLDEN_WRITE=1` перед `node`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" DC_GOLDEN_WRITE=1 node --import ./tests/live/_env.mjs --test tests/live/commenter-golden.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  `git status --short tests/fixtures/commenter-golden` → рівно чотири ` M`. `git diff tests/fixtures/commenter-golden | grep '^[-+]' | grep -v '^[-+][-+]'` — лише рядки `<style>` (правила `.pin`, `.root`) і розмітка пінів (`span` номера, класи); інше — зупиніться. Живий `commenter-golden` без змінної → `# pass 4`.

- [ ] **Крок 8: коміт.**
  ```bash
  git add tests/live tests/fixtures/commenter-golden && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): піни v2 — чорнило й папір замість фіолетового, міні-пін і бульбашка рядка замість крапки, поле ДС замість cmt-rta/ag-rep; еталон коментатора перезнято" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live tests/fixtures/commenter-golden
  ```

---

## Завдання 7: повна перевірка і звіт

- [ ] **Крок 1: юніт.** Юніт-прогін → `# fail 0` (на базі збірки плану — `# pass 4175`).

- [ ] **Крок 2: Python.**
  ```bash
  HOME="$(mktemp -d)" python3 -m unittest tests.test_serve tests.test_comments_role tests.test_comments_agent tests.test_supabase_comments
  ```
  → `OK`

- [ ] **Крок 3: живі** (під замком, по одному): ті, що з кроку 6.5, і `commenter-golden`, `commenter-theme`, `panel-tree`, `shell` → без падінь.

- [ ] **Крок 4: подивитися очима.** Тимчасовий `HOME` і власний порт (не 8765), простір із командним каналом і пінами обох адресатів: пін стоїть гострим кутом на точці; прочитаний — папір, новий — чорнило, агентський — чорнило з маркою, агент чекає — бурштин; вибір у панелі збільшує пін і дає кільце; кластер — один пін із гліфом. «Коментарі»: номер рядка — бульбашка, нове — чорнилом; поле — 32 px, фокус відкриває три рядки й кнопки, ⌘↵ надсилає. «Агент»: рядок піна — міні-пін, поле — Enter надсилає. Знімки — для власника.

- [ ] **Крок 5: дерево чисте.** `git status --short` → порожньо; шість комітів завдань 1–6 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 6: звіт.** Контролеру Флоу й сесії Visual v2: гілка й SHA, юніт і Python, живі файли з числами, еталон коментатора, свідки, знімки; «слот вільний».

---

## Поза планом

- **Превʼю — відомий розрив.** Піни превʼю міняються разом зі спільним бандлом коментатора (`app/vendor/comment-layer.min.js` їде в publish), а панель превʼю тримає старий вигляд номера рядка й поля відповіді (`ext-comments.js`, `.cmt-*` у `styles.css` лишаються): на сторінці — нові піни, у панелі — старі рядки. Наступний крок: **панель превʼю переходить на ДС, коли `SHELL_MODULES` повезе будівники ДС** (`ds.css`, `ds-bubble.js`, `ds-reply.js` у `publish/shell/`) — окремим рішенням контролера.
- **Фіолетовий у даних адресатів** (`LOCAL_PIN_COLOR`, `color` у `DUAL_AUDIENCES_JS`, `--ds-pin`, `--local-pin`) лишається: пін його більше не бере. Прибрати — окремим рішенням.
- **Підпис піна зі станом** (`aria-label` «нове» / «чекає відповіді», `aria-pressed` вибраного) — не в цьому плані: стан читається в панелях бейджами й виділеним рядком.

## Самоперевірка плану (02.12)

**Покриття спеки пінів (розділи 2, 4) і запиту контролера.**

| Вимога | Де |
|---|---|
| форма, розмір, кут у точці (2.1) | завдання 1 |
| палітра коментатора — копія токенів ДС, без `tokens.css` (2.2, принцип 6) | завдання 1 (`commenter-pin-palette`) |
| стани: прочитаний, новий, агентський, чекає, вибраний, ховер, кластер, плашка; рух і «менше руху» (2.3) | завдання 1; живі — 6 |
| `setPinState` (2.4) | завдання 1 (`host-wiring`), 2 |
| `paintPinStates` у хості (2.5) | завдання 2 |
| номер рядка «Коментарів» — бульбашка (4) | завдання 3 |
| іконка рядка піна «Агента» — міні-пін (1.7, 4) | завдання 3 |
| поле відповіді «Коментарів» і «Агента» — поле ДС (4) | завдання 4, 5 |
| «Коментарі»: рівно ⌘↵ надсилає, Esc виходить; «Агент»: Enter (умова 5 контролера) | завдання 4 (`comment-pins-wiring` звіряє опції без `enterSends`), 5 (свідок `enterSends`); живі `comments-team`, `flow-edits` |
| прибрати замінене в `styles.css` (5) | завдання 5, лише після `grep` кроку 5.4 (`.cmt-*` лишаються — превʼю) |
| `ds.css` у застосунку (умова 1) | передумова — хвиля 4; перевірка — крок 1.0 |
| база після хвилі 4, кадрів і плану A; блоки звірено наново (умова 2) | «Передумови»; зібрано на int `dcecf07` + план A; після кадрів — звірка наново перед слотом |
| бандл з джерел на поточній базі, поверх `fix/shell-small` (умова 3) | крок 1.3–1.4 |
| превʼю й `serve.py` (5; умова 4) | `serve.py` не чіпаємо; піни — спільним бандлом; панель — відомий розрив із наступним кроком («Поза планом») |
| еталон коментатора (7) | завдання 6 |

**Перевірка плану.** Блоки зібрано генератором з комітів перевіреної збірки над станом «int `dcecf07` (хвиля 4, `fix/shell-small`) + план A». План A на `dcecf07` лягає чисто: витяг усіх його 46 блоків дає 16 файлів побайтно однаковими з комітами плану A. Витяг усього плану B (92 блоки) на свіжу копію цього стану дає всі 23 змінені файли побайтно однаковими з перевіреною збіркою; бандл коментатора зібрано з джерел на тій копії — той самий `sha256` (`db7569b1…`). Юніт-кроки завдань 1–5 — передумова `ds.css`, червоні, зелені, `grep` кроку 5.4 (`rc=1`), храповик і свідки — пройдено по черзі на тій копії; числа вище — з того прогону. Весь набір node після завдань 1–5 — `# pass 4175`, `# fail 0`. Проти версії `43e4d95` (база «`20fadca` + палітра + план A + змодельоване посилання хвилі 4») жоден блок не змінився: змінились лише числа (у базі на 47 тестів більше), `sha256` бандла й числа храповика. **Ще не запускались:** живі кроки 6.5–6.7 і 7.3, перезняття еталона коментатора, Python 7.2 і огляд очима 7.4 — живий слот у контролера (кадри, далі піни A); живі правки завдання 6 написано за кодом і перевірено лише на синтаксис (`node --check`), на новій базі вони лягли без конфліктів. **Кадри.** У базі цієї версії їх ще нема, а вони правлять `app/app.js`, `app/styles.css` і `tests/_ds-ratchet.json`. Коли кадри й план A влито, сесія Visual v2 повторює генерацію й цей прогін на тій базі й надсилає контролеру SHA версії для виконання (або підтверджує, що блоки не змінились).
