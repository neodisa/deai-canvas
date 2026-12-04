# Visual v2 — пін агента: силует логотипа (план)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.


**Мета:** пін агента на сторінці — силует логотипа Deai з номером усередині (рішення власника 03.12.2026); номер є й у каналі без команди — той самий, що в рядку «Агента» (рішення контролера 03.12). Агентська бульбашка ДС (номер картки, іконка рядка) — та сама форма на 20 px. Марка агента в коментаторі стає самим логотипом. Командні піни лишаються круглою бульбашкою.

**Архітектура:**
- **Геометрія — `app/logo.js`.** Контур і вікно логотипа стають сталими (`LOGO_OUTLINE`, `LOGO_WINDOW`), `LOGO_SVG` лишається байт у байт. Поруч — кінчик хвоста `LOGO_TIP_X`, низ тіла `LOGO_BODY_Y` і дві функції:
  - `logoPinPath(w, h, d)` — контур на висоту `h` і ширину `w`; ширшає лише права половина;
  - `logoPinWidth(label, h)` — ширина під номер.
- **ДС.**
  - `bubbleHTML({ n, tone, agent })` малює силует 20 px; `markHTML` прибрано.
  - Картка коментаря бере `agent`.
  - Застосунок кличе бульбашку так само: номер рядка «Коментарів» (`cmtRowPin`) і міні-пін рядка «Агента» (`pinIcon`).
- **Коментатор.**
  - Геометрія — копія в `commenter/src/logo-pin.js` (принцип 6).
  - Пін із маркою `agent` — `.pin.lg`: SVG з двох шарів контуру (кільце вибору, заливка з кільцем паперу) і номер. Стоїть кінчиком хвоста в точці коментаря.
  - Номер піна агента є завжди: у каналі без команди (`local: true`) коментатор його більше не ховає — ні на піні, ні в картці.
  - Марка `agent` у шапці форми — сам логотип.
  - Бандл перезібрано.
- **Тести, що читають пін агента.** Живі тести, які беруть точку чи тон піна агента, знають кінчик хвоста й `fill`. Еталони коментатора й вітрини перезнято.

**Стек:** ES-модулі без збирача (застосунок), esbuild (бандл коментатора), CSS, SVG, `node --test`, Playwright (chromium).

**Джерела рішення:**
- Спека пінів: розділ 2.6 і переписані під нього рядки розділів 1, 2.3, 2.4, 3.1–3.4, 4, 6, 7 (`docs/superpowers/specs/2026-12-01-comment-pins-design.md`).
- Прототип власника `deai-agent-pin-logo-2026-12-03` лежить поза репозиторієм.
- Кадри «до / після» лежать у рефах сесії Visual v2: вітрина, полотно, DOM-режим, телефон.

**Передумови:**
- **База** — `feat/visual-v2-int` = `4357e4b`: пакет 2c, пункт 11 острівця, `fix/agent-task-edit`, `fix/iter-publish-dot`, `fix/small-0.41`.
- **Звідки блоки.** Блоки зібрано генератором із комітів перевіреної збірки над справжнім int `4357e4b`, кожен крок плану пройдено на чистій копії `4357e4b` (юніт і живі). **Виконувати лише версію плану, яку контролер переслав разом зі слотом.**

---

## Спільні правила

- **Робоче дерево — поза `/tmp`** (поруч з основним клоном): живий `dashboard-role` пропускає перевірки в `/tmp`, а цей план має проганяти живі файли там, де їх ганяє контролер.
- **Гілка** — `feat/agent-pin-logo` від `feat/visual-v2-int` (`4357e4b`). План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
- **Чиї файли.**
  - Правити лише файли з карти нижче і лише ті правки, що є в таблиці погодження.
  - У `app/app.js` змінюється лише `cmtRowPin`, у `app/flow-edits-view.js` — лише `pinIcon` і коментар над ним.
  - Не чіпати: `app/i18n.js`, `app/index.html`, `app/styles.css`, `app/shell-palette.js`, `app/island.js`, `app/agent-mark.js`, `app/tokens.css`, `app/serve.py`.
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
- **Живий тест** — під спільним замком з охороною власника, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done && L=1; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock; echo "rc=$rc"
  ```
  Замок знімає лише той, хто його взяв (`L`): перерваний `until` чужого замка не знімає. Змінні середовища (`UPDATE_DS_REF=1`, `DC_GOLDEN_WRITE=1`) ставляться перед `HOME=…` у тому ж рядку.
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською, `ICONS.md` — англійською. Ключів `i18n.js` план не додає. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Погодження

Рядки 1 і 3–10 погоджує контролер, коли пересилає SHA цього плану разом зі слотом. Без його відповіді не виконуйте.

| # | Файл | Правка | Завдання | Погодження |
|---|---|---|---|---|
| 1 | `app/logo.js` | сталі `LOGO_OUTLINE`, `LOGO_WINDOW`, `LOGO_TIP_X`, `LOGO_BODY_Y`; `logoPinPath`, `logoPinWidth`; `LOGO_SVG` збирається з контуру й вікна і лишається байт у байт (кнопка «Задачі») | 1 | контролер |
| 2 | `app/ds-bubble.js`, `app/ds.css`, `app/ds-comment.js`, `app/ds-gallery.js` | `bubbleHTML({ agent })` замість `markHTML`, `BUBBLE_H`; CSS силуету; картка — `agent`, `markCommentSeen` за класом `ds-bubble--agent`; вітрина — агентські випадки замість марки | 2 | файли ДС |
| 3 | `app/app.js` | `cmtRowPin`: `bubbleHTML({ n: c.n, tone, agent })` і рядок коментаря над функцією | 2 | контролер |
| 4 | `app/flow-edits-view.js` | `pinIcon`: силует з номером піна (`it.n`), без номера — логотип; коментар над ним | 2 | контролер |
| 5 | `commenter/src/logo-pin.js` (новий), `commenter/src/comment-layer.js`, `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | копія геометрії; `MARKS.agent` — логотип; `logoPinSVG`; CSS `.pin.lg` (і на телефоні); `_paintPin` ставить `lg`, зміна форми — без переходу; бандл і штамп — лише збіркою | 3 | контролер |
| 6 | юніт: `tests/logo-pin.test.mjs` (новий), `tests/ds-bubble.test.mjs`, `tests/ds-comment.test.mjs`, `tests/ds-gallery.test.mjs`, `tests/comment-pins-wiring.test.mjs`, `tests/flow-edits-view.test.mjs`, `tests/commenter-pin-palette.test.mjs` | очікування марки замінено силуетом; нові перевірки геометрії, копії й прив'язки; жоден тест не послаблено | 1–3 | контролер |
| 7 | живі: `tests/live/_flow-fixture.mjs` (`pinPoint`), `overview-comments` (`pinsOf`, V1), `comments-team` (2), `commenter-host` (B і новий тест кінчика: спокій, ховер, вибір, зміна форми без руху, телефон), `flow-comments` і `flow-2c-e2e` (лише коментарі) | точка піна агента — кінчик хвоста; тон — `fill` силуету; командні піни — як були | 3 | контролер |
| 8 | еталони: `tests/_ds-ref/*`, `tests/fixtures/commenter-golden/*.html` | лише перезйомкою (`UPDATE_DS_REF=1`, `DC_GOLDEN_WRITE=1`), руками не правити | 2, 3, 4 | контролер |
| 9 | `commenter/src/comment-layer.js` (і бандл зі штампом), `tests/logo-pin.test.mjs`, `tests/commenter-pin-palette.test.mjs`, `tests/live/flow-comments.test.mjs` (новий тест 10c) | номер піна агента й у каналі без команди (`_placePins`, `_placeCanvasPins`); номер картки й поповера теж (правило `.root.local .seq` прибрано); вікна `.lgw` у піні більше нема | 4 | контролер |
| 10 | `ICONS.md`, `bin/icons-set.mjs` (лише коментар) | рішення про пін агента; марка агента — логотип | 5 | контролер |
| — | `app/i18n.js`, `app/index.html`, `app/styles.css`, `app/shell-palette.js`, `app/island.js`, `app/agent-mark.js`, `app/tokens.css`, `app/serve.py` | **нічого** | — | — |

## Що міняється

- **Силует.**
  - Контур — зовнішній підшлях логотипа на сітці 283.
  - Висота 24 на сторінці (30 на телефоні, `max-width:640px`) і 20 у ДС.
  - Ширина — квадрат на одну цифру чи без номера; кожна наступна цифра додає чверть висоти: 24 → 30 → 36, у ДС 20 → 25 → 30.
  - Ширшає лише права половина: точки з x > 141.5 зсуваються на (w − h). Хвіст і зріз ліворуч лишаються на місці, тож кінчик хвоста той самий за будь-якої ширини.
- **Прив'язка.**
  - Кінчик хвоста — (76.98 / 283 висоти, низ) — стоїть у точці коментаря: `translate(calc(0px - var(--tip)),-100%)`, `transform-origin: var(--tip) 100%`.
  - `--tip`: 6.53 на 24 px і 8.16 на 30 px.
  - Ховер (+8 %) і вибір (+17 %) ростуть довкола кінчика, тож точка не зсувається.
  - Пін, що вже стоїть, може змінити форму (адресат прийшов після першого малювання — так буває з новим піном; елемент полотна взято з пулу). Точка прив'язки тоді інша, і `transform` за `.16s` повіз би пін убік на `--tip`. Тому `_paintPin` міняє клас `lg` без переходу (`transition: none`, перерахунок стилю, перехід назад) — пін стає на кінчик одразу.
  - Сама точка та сама, що в круглого піна (DOM: кут елемента + 10, полотно: точка постачальника). `app/overview-pins.js` і постачальник не змінюються.
- **Тон і кільця.**
  - Заливка `.lgf`: чорнило (агентський, нове), бурштин (агент чекає).
  - Номер у тілі: папером на чорнилі, чорнилом на бурштині.
  - Кільце паперу 1.5 px — це обвідка 3 px під заливкою (`paint-order: stroke`). Вибраний — папір 2 px і кільце тону: друга обвідка `.lgr`, 7 px.
  - Тінь — `drop-shadow`, бо тінь бокса лягла б прямокутником.
- **Номер є завжди.**
  - У каналі без команди (`local: true`, «Макет» і «Огляд» без командного каналу) коментатор досі ховав номер — і на піні, і в картці (`.root.local .seq`). Тепер номер є: той самий `_seqOf`, що йде в знімок як `n` і в рядок «Агента» (`#n` і міні-пін).
  - Завдання 3 ще малює для піна без номера логотип із вікном `.lgw` (папір поверх силуету); завдання 4 вмикає номер, і це вікно в піні стає недосяжним — його прибрано. Вікно лишається в бульбашці ДС: рядок «Агента» без номера піна.
- **Що не змінюється.**
  - Кластер і позаекранна плашка — як були: марки в них нема.
  - Командний пін — кругла бульбашка, байт у байт.
  - Шапка форми з маркою `agent` показує логотип 16 px кольором шапки замість рамки з оком і рукою.
- **Бульбашка ДС.**
  - Тони агентської такі самі, плюс `done` — без заливки, обвідка `line-2`.
  - Без номера — логотип з вікном `ds-bubble__win`.
  - Номер агентської картки лишається чорнилом після `markCommentSeen`, як і раніше.
  - Міні-пін рядка «Агента» бере номер піна (`it.n`); стан «у роботі» — чорнило, силует не рухається.

## Карта файлів

| Файл | Завдання |
|---|---|
| `tests/logo-pin.test.mjs` (новий) | 1, 3, 4 |
| `app/logo.js` | 1 |
| `tests/ds-bubble.test.mjs`, `tests/ds-comment.test.mjs`, `tests/ds-gallery.test.mjs`, `tests/comment-pins-wiring.test.mjs`, `tests/flow-edits-view.test.mjs` | 2 |
| `app/ds-bubble.js`, `app/ds.css`, `app/ds-comment.js`, `app/ds-gallery.js`, `app/app.js`, `app/flow-edits-view.js`, `tests/_ds-ref/*` | 2 |
| `tests/commenter-pin-palette.test.mjs`, `tests/live/_flow-fixture.mjs`, `tests/live/flow-comments.test.mjs`, `tests/live/flow-2c-e2e.test.mjs`, `tests/live/overview-comments.test.mjs`, `tests/live/comments-team.test.mjs`, `tests/live/commenter-host.test.mjs` | 3 |
| `commenter/src/logo-pin.js` (новий), `commenter/src/comment-layer.js`, `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`, `tests/fixtures/commenter-golden/*.html` | 3, 4 |
| `tests/logo-pin.test.mjs`, `tests/commenter-pin-palette.test.mjs`, `tests/live/flow-comments.test.mjs` | 4 (ще раз) |
| `ICONS.md`, `bin/icons-set.mjs` | 5 |

---

## Завдання 1: геометрія силуету — `app/logo.js`

**Файли:**
- Створити: `tests/logo-pin.test.mjs`
- Змінити: `app/logo.js`

- [ ] **Крок 0: передумови.**
  ```bash
  git merge-base --is-ancestor 4357e4b HEAD && echo base-ok; git grep -c 'export const LOGO_SVG' -- app/logo.js; git grep -n -E 'markHTML: agent \? agentMarkSlot|markHTML: agentMarkSlot\(it\.state' -- app
  ```
  → `base-ok`, `app/logo.js:1` і два рядки: `app/app.js:2525:` (`cmtRowPin`) і `app/flow-edits-view.js:260:` (`pinIcon`). Юніт-прогін → `# pass 4278`, `# fail 0`.

- [ ] **Крок 1: тест.** Створити `tests/logo-pin.test.mjs`:

<!-- file: tests/logo-pin.test.mjs -->
```js
/* Пін агента — силует логотипа (спека пінів 2.1). Контур і вікно логотипа живуть в `app/logo.js` (кнопка «Задачі» малює їх
   байт у байт як досі); з них — силует піна будь-якої ширини (`logoPinPath`) і ширина під номер (`logoPinWidth`). Коментатор
   нічого не імпортує із застосунку (принцип 6), тож тримає копію — `commenter/src/logo-pin.js`; тут вона звіряється з оригіналом,
   а шапка форми й пін коментатора — з контуром. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import * as APP from "../app/logo.js";

const { LOGO_SVG, LOGO_OUTLINE, LOGO_WINDOW, LOGO_TIP_X, LOGO_BODY_Y, logoPinPath, logoPinWidth } = APP;
/** Пари координат шляху (у силуеті немає відносних команд: усе — M, C, L, H, V, Z). */
function points(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, cmd, args] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = args.trim() ? args.trim().split(/\s+/).map(Number) : [];
    if (cmd === "H") for (const v of n) out.push([(x = v), y]);
    else if (cmd === "V") for (const v of n) out.push([x, (y = v)]);
    else for (let i = 0; i < n.length; i += 2) out.push([(x = n[i]), (y = n[i + 1])]);
  }
  return out;
}

test("кнопка «Задачі»: LOGO_SVG байт у байт як до піна — контур і вікно лише винесено в сталі", () => {
  assert.equal(createHash("sha256").update(LOGO_SVG).digest("hex"), "c3a9ffc63db15b333725c0c7a1d108a7e8a4c4481954b9fdffcbee77a6b53ee7");
  assert.ok(LOGO_SVG.includes(`d="${LOGO_OUTLINE}${LOGO_WINDOW}"`));
  assert.match(LOGO_OUTLINE, /^M[^M]*Z$/, "контур — один замкнений підшлях");
  assert.match(LOGO_WINDOW, /^M[^M]*Z$/);
  assert.ok(LOGO_OUTLINE.includes(`H${LOGO_TIP_X}C`), "кінчик хвоста — початок плаского низу хвоста");
  assert.ok(LOGO_OUTLINE.includes(` ${LOGO_BODY_Y}H`), "низ тіла — у контурі");
});

test("силует: у рамці w × h і торкається всіх країв; кінчик і низ тіла на місці за будь-якої ширини; ширшає лише права половина", () => {
  for (const [w, h] of [[24, 24], [30, 24], [36, 24], [20, 20], [25, 20], [30, 30]]) {
    const p = points(logoPinPath(w, h));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [0, w, 0, h], `${w}×${h}`);
    const r = (v) => Math.round(v * 100) / 100;
    assert.ok(p.some(([x, y]) => x === r(LOGO_TIP_X * h / 283) && y === h), `${w}×${h}: кінчик`);
    assert.ok(p.some(([, y]) => y === r(LOGO_BODY_Y * h / 283)), `${w}×${h}: низ тіла`);
  }
  const square = points(logoPinPath(24, 24)), wide = points(logoPinPath(30, 24));
  assert.equal(square.length, wide.length);
  square.forEach(([x, y], i) => {
    assert.equal(wide[i][1], y);
    assert.ok(Math.abs(wide[i][0] - x - (x > 12 ? 6 : 0)) < 0.011, `точка ${i}: лівий край стоїть, правий — +6`);
  });
  assert.deepEqual(points(logoPinPath(20, 20, LOGO_WINDOW)).every(([x, y]) => x > 3 && x < 17 && y > 3 && y < 15), true, "вікно — у тілі");
});

test("ширина під номер: квадрат на одну цифру чи без номера, кожна наступна — ще h/4", () => {
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 24)), [24, 24, 30, 36]);
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 20)), [20, 20, 25, 30]);
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4278`, `# fail 3` — усі три тести нового файла (сталих і функцій ще нема; файл імпортує модуль цілком, тож падає кожен тест окремо):
  - `кнопка «Задачі»: LOGO_SVG байт у байт…` — `assert.ok(LOGO_SVG.includes(…))`;
  - `силует: у рамці w × h…` — `TypeError: logoPinPath is not a function`;
  - `ширина під номер…` — `TypeError: logoPinWidth is not a function`.

- [ ] **Крок 3: код.** У `app/logo.js`:

<!-- replace: app/logo.js -->
Знайти:
```js
export const LOGO_SVG = `<svg class="logo" width="20" height="20" viewBox="0 0 283 283" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M223.395 0C232.28 0 239.552 6.84629 245.835 13.1289L274.506 41.8C279.945 47.2386 283 54.6149 283 62.3061V226.607C283 242.624 270.016 255.607 254 255.607H138.696C131.132 255.607 125 261.739 125 269.304C125 276.868 118.868 283 111.304 283H76.98C69.2887 283 61.9124 279.945 56.4739 274.506L8.49389 226.526C3.05534 221.088 0 213.711 0 206.02V59.7876C0 52.0963 3.05535 44.72 8.4939 39.2815L39.2815 8.4939C44.72 3.05535 52.0963 0 59.7876 0H223.395ZM71.0156 58C63.8359 58 58.0156 63.8203 58.0156 71V185C58.0156 192.18 63.8359 198 71.0156 198H212.108C219.288 198 225.108 192.18 225.108 185V71C225.108 63.8203 219.288 58 212.108 58H71.0156Z" fill="currentColor"/><path d="M114.988 110.201C114.988 107.959 116.806 106.142 119.048 106.142H163.106C165.348 106.142 167.166 107.959 167.166 110.201V145.799C167.166 148.041 165.348 149.859 163.106 149.859H119.048C116.806 149.859 114.988 148.041 114.988 145.799V110.201Z" fill="var(--logo-in)"/></svg>`;
```
Замінити на:
```js
/** Зовнішній контур логотипа на сітці 283 (без вікна рамки) — силует піна агента (спека пінів 2.1). Копія для коментатора —
 *  `commenter/src/logo-pin.js` (принцип 6: коментатор нічого не імпортує із застосунку); `tests/logo-pin.test.mjs` звіряє копію. */
export const LOGO_OUTLINE = "M223.395 0C232.28 0 239.552 6.84629 245.835 13.1289L274.506 41.8C279.945 47.2386 283 54.6149 283 62.3061V226.607C283 242.624 270.016 255.607 254 255.607H138.696C131.132 255.607 125 261.739 125 269.304C125 276.868 118.868 283 111.304 283H76.98C69.2887 283 61.9124 279.945 56.4739 274.506L8.49389 226.526C3.05534 221.088 0 213.711 0 206.02V59.7876C0 52.0963 3.05535 44.72 8.4939 39.2815L39.2815 8.4939C44.72 3.05535 52.0963 0 59.7876 0H223.395Z";
/** Вікно рамки логотипа — пін агента без номера малює його папером поверх силуету: тоді це сам логотип. */
export const LOGO_WINDOW = "M71.0156 58C63.8359 58 58.0156 63.8203 58.0156 71V185C58.0156 192.18 63.8359 198 71.0156 198H212.108C219.288 198 225.108 192.18 225.108 185V71C225.108 63.8203 219.288 58 212.108 58H71.0156Z";
/** Кінчик хвоста — точка коментаря: x на сітці 283; y — низ контуру (283). Пін агента стоїть цією точкою там, де коментар. */
export const LOGO_TIP_X = 76.98;
/** Низ тіла піна на сітці 283 — номер стоїть посередині тіла (0…255.607), нижче — лише хвіст. */
export const LOGO_BODY_Y = 255.607;
const HALF = 283 / 2;

/**
 * Контур логотипа `d` (сітка 283; типово — силует) для піна агента висотою `h` і шириною `w` ≥ `h`, у пікселях (спека пінів 2.1).
 * Ширшає лише права половина: кожна точка з x > 141.5 зсувається на (w − h), тож хвіст, зріз ліворуч і кінчик лишаються на
 * місці. Вікно рамки — `logoPinPath(h, h, LOGO_WINDOW)` (пін без номера квадратний). Координати округлено до сотих.
 */
export function logoPinPath(w, h, d = LOGO_OUTLINE) {
  const s = h / 283, dx = (w - h) / s;
  const r = (v) => String(Math.round(v * s * 100) / 100);
  const x = (v) => r(v > HALF ? v + dx : v);
  let out = "", cmd = "";
  const tok = d.match(/[A-Z]|\d*\.?\d+/g);
  for (let i = 0; i < tok.length;) {
    if (/[A-Z]/.test(tok[i])) { cmd = tok[i++]; out = out.trimEnd() + cmd; continue; }
    if (cmd === "H") out += x(+tok[i++]) + " ";
    else if (cmd === "V") out += r(+tok[i++]) + " ";
    else { out += x(+tok[i]) + " " + r(+tok[i + 1]) + " "; i += 2; }
  }
  return out.trimEnd();
}

/** Ширина піна агента під номер `label` (рядок): квадрат на одну цифру або без номера, кожна наступна цифра — ще h/4 (24 → 30 → 36). */
export const logoPinWidth = (label, h) => h + (h / 4) * Math.max(0, String(label).length - 1);

export const LOGO_SVG = `<svg class="logo" width="20" height="20" viewBox="0 0 283 283" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="${LOGO_OUTLINE}${LOGO_WINDOW}" fill="currentColor"/><path d="M114.988 110.201C114.988 107.959 116.806 106.142 119.048 106.142H163.106C165.348 106.142 167.166 107.959 167.166 110.201V145.799C167.166 148.041 165.348 149.859 163.106 149.859H119.048C116.806 149.859 114.988 148.041 114.988 145.799V110.201Z" fill="var(--logo-in)"/></svg>`;
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4281`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/logo-pin.test.mjs app/logo.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(logo): силует піна агента — контур і вікно логотипа сталими, кінчик хвоста, logoPinPath і logoPinWidth (LOGO_SVG байт у байт)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/logo-pin.test.mjs app/logo.js
  ```

- [ ] **Крок 6: свідок.** Розтягувати весь контур, а не праву половину:
  ```bash
  perl -pi -e 's|^const HALF = 283 / 2;|const HALF = -1;|' app/logo.js && node --test tests/logo-pin.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … силует: у рамці w × h і торкається всіх країв…`. Потім `git checkout -- app/logo.js` → той самий файл зелений.

---

## Завдання 2: ДС — агентська бульбашка-силует; номер рядка й міні-пін «Агента»

**Файли:**
- Змінити: `tests/ds-bubble.test.mjs`, `tests/ds-comment.test.mjs`, `tests/ds-gallery.test.mjs`, `tests/comment-pins-wiring.test.mjs`, `tests/flow-edits-view.test.mjs`, `app/ds-bubble.js`, `app/ds.css`, `app/ds-comment.js`, `app/ds-gallery.js`, `app/app.js`, `app/flow-edits-view.js`
- Перезняти: `tests/_ds-ref/*`

- [ ] **Крок 1: тести.** У `tests/ds-bubble.test.mjs`:

<!-- replace: tests/ds-bubble.test.mjs -->
Знайти:
```js
   `BUBBLE_TONES`; номер — ціле ≥ 1; марка — довірена розмітка викликача, для читача екрана схована; без номера й без
   марки бульбашки нема. Клас — `ds-bubble`, не `pin`: пінів дизайн-система не малює (принцип 6). */
import assert from "node:assert/strict";
import test from "node:test";
import { bubbleHTML, BUBBLE_TONES } from "../app/ds-bubble.js";
```
Замінити на:
```js
   `BUBBLE_TONES`; номер — ціле ≥ 1; агентська — силует логотипа (спека пінів 2.1), для читача екрана схований; без номера —
   лише агентська (логотип із вікном). Клас — `ds-bubble`, не `pin`: пінів дизайн-система не малює (принцип 6). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bubbleHTML, BUBBLE_H, BUBBLE_TONES } from "../app/ds-bubble.js";
import { LOGO_BODY_Y, LOGO_WINDOW, logoPinPath } from "../app/logo.js";
```

<!-- replace: tests/ds-bubble.test.mjs -->
Знайти:
```js
test("марка перед номером, схована від читача екрана; сама марка — без номера; attrs — на корені", () => {
  assert.equal(bubbleHTML({ n: 4, tone: "ask", markHTML: "<svg></svg>", attrs: 'data-ref="c4"' }),
    '<span class="ds-bubble ds-bubble--ask" data-ref="c4"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span>'
    + '<span class="ds-bubble__n">4</span></span>');
  assert.equal(bubbleHTML({ markHTML: "<svg></svg>", tone: "ink" }),
    '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span></span>');
});

test("номер — ціле ≥ 1; без номера й без марки — помилка; власного тексту нема", () => {
  for (const n of [0, -1, 1.5, "3"]) assert.throws(() => bubbleHTML({ n }), /number/, String(n));
  assert.throws(() => bubbleHTML({}), /number or a mark/);
  assert.equal(textOf(bubbleHTML({ n: 7, markHTML: "<svg><text>x</text></svg>" })), "7");
```
Замінити на:
```js
test("агентська — силует логотипа (спека пінів 2.1): номер у тілі, дві цифри — ширше праворуч, attrs — на корені", () => {
  assert.equal(bubbleHTML({ n: 4, tone: "ask", agent: true, attrs: 'data-ref="c4"' }),
    '<span class="ds-bubble ds-bubble--ask ds-bubble--agent" data-ref="c4"><svg class="ds-bubble__shape" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">'
    + `<path d="${logoPinPath(20, 20)}"/></svg><span class="ds-bubble__n">4</span></span>`);
  assert.match(bubbleHTML({ n: 12, tone: "ink", agent: true }), /^<span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape" width="25" height="20" viewBox="0 0 25 20"/);
  assert.match(bubbleHTML({ n: 123, agent: true }), /^<span class="ds-bubble ds-bubble--agent"><svg class="ds-bubble__shape" width="30" height="20"/);
  assert.ok(bubbleHTML({ n: 12, tone: "ink", agent: true }).includes(`<path d="${logoPinPath(25, 20)}"/>`));
});

test("агентська без номера — логотип: силует і вікно рамки папером; номера нема", () => {
  assert.equal(bubbleHTML({ tone: "ink", agent: true }),
    '<span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">'
    + `<path d="${logoPinPath(20, 20)}"/><path class="ds-bubble__win" d="${logoPinPath(20, 20, LOGO_WINDOW)}"/></svg></span>`);
});

test("висота силуету — та сама, що --_s бульбашки в ds.css; тіло з номером — частка контуру логотипа", () => {
  const css = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  assert.equal(`${BUBBLE_H}px`, /\.ds-bubble\{--_s:(\d+px);/.exec(css)?.[1]);
  assert.equal(Number(/--_body:calc\(var\(--_s\) \* (\.\d+)\)/.exec(css)?.[1]), Math.round(LOGO_BODY_Y / 283 * 1e4) / 1e4);
});

test("номер — ціле ≥ 1; без номера — лише агентська; власного тексту нема", () => {
  for (const n of [0, -1, 1.5, "3"]) assert.throws(() => bubbleHTML({ n }), /number/, String(n));
  assert.throws(() => bubbleHTML({}), /number or the agent shape/);
  assert.equal(textOf(bubbleHTML({ n: 7, agent: true })), "7");
  assert.equal(textOf(bubbleHTML({ agent: true, tone: "ask" })), "");
```

У `tests/ds-comment.test.mjs`:

<!-- replace: tests/ds-comment.test.mjs -->
Знайти:
```js
import test from "node:test";
import { commentHTML, replyHTML } from "../app/ds-comment.js";
```
Замінити на:
```js
import test from "node:test";
import { bubbleHTML } from "../app/ds-bubble.js";
import { commentHTML, replyHTML } from "../app/ds-comment.js";
```

<!-- replace: tests/ds-comment.test.mjs -->
Знайти:
```js
test("номер — бульбашка: нова — чорнило, вирішена — «готово», агент — чорнило з маркою, агент чекає — бурштин і бейдж (М11)", () => {
  const bubble = (html) => html.match(/<span class="ds-bubble[^"]*"[^>]*>[\s\S]*?<\/span><\/span>/)[0];
  assert.match(bubble(commentHTML({ ...C, isNew: true, newLabel: "New" })), /^<span class="ds-bubble ds-bubble--ink">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" })), /^<span class="ds-bubble ds-bubble--done">/);
  assert.equal(bubble(commentHTML({ ...C, markHTML: "<svg></svg>" })),
    '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span><span class="ds-bubble__n">3</span></span>');
  const ask = commentHTML({ ...C, markHTML: "<svg></svg>", isNew: true, newLabel: "New", ask: true, askLabel: "Needs your answer" });
  assert.match(bubble(ask), /^<span class="ds-bubble ds-bubble--ask">/, "бурштин гучніший за «нове»");
```
Замінити на:
```js
test("номер — бульбашка: нова — чорнило, вирішена — «готово», агент — чорнило в силуеті логотипа, агент чекає — бурштин і бейдж (М11)", () => {
  const bubble = (html) => html.match(/<span class="ds-bubble[^"]*"[^>]*>[\s\S]*?<\/span><\/span>/)[0];
  assert.match(bubble(commentHTML({ ...C, isNew: true, newLabel: "New" })), /^<span class="ds-bubble ds-bubble--ink">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" })), /^<span class="ds-bubble ds-bubble--done">/);
  assert.equal(bubble(commentHTML({ ...C, agent: true })), bubbleHTML({ n: 3, tone: "ink", agent: true }));
  const ask = commentHTML({ ...C, agent: true, isNew: true, newLabel: "New", ask: true, askLabel: "Needs your answer" });
  assert.match(bubble(ask), /^<span class="ds-bubble ds-bubble--ask ds-bubble--agent">/, "бурштин гучніший за «нове»");
```

У `tests/ds-gallery.test.mjs`:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
test("бульбашка (спека пінів 3.1): кожен тон, марка з номером і без, дві цифри", () => {
  for (const tone of BUBBLE_TONES) assert.ok(has("bubble", "tone", tone), `bubble ${tone}`);
  for (const s of ["ink", "ask"]) assert.ok(has("bubble", "mark", s), `bubble mark ${s}`);
  for (const v of ["mark-only", "wide"]) assert.ok(has("bubble", v), `bubble ${v}`);
```
Замінити на:
```js
test("бульбашка (спека пінів 3.1, 2.1): кожен тон, дві цифри; агентська — силует логотипа в трьох тонах, дві цифри, без номера", () => {
  for (const tone of BUBBLE_TONES) assert.ok(has("bubble", "tone", tone), `bubble ${tone}`);
  for (const s of ["ink", "ask", "done"]) assert.ok(has("bubble", "agent", s), `bubble agent ${s}`);
  for (const v of ["agent-wide", "agent-logo", "wide"]) assert.ok(has("bubble", v), `bubble ${v}`);
  assert.ok(!has("bubble", "mark") && !has("bubble", "mark-only"), "марки в бульбашці більше нема");
```

У `tests/comment-pins-wiring.test.mjs`:

<!-- replace: tests/comment-pins-wiring.test.mjs -->
Знайти:
```js
test("cmtRowPin: номер рядка — тон як у піна: вирішений done, агент чекає ask, нове чи «AI» ink, інакше paper; «AI» — з маркою; без номера — ''", async () => {
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { audOf } = await import("../app/comments-model.js");
  // eslint-disable-next-line no-new-func
  const pin = new Function("bubbleHTML", "audOf", "repliesOf", "agentMarkSlot", `return function cmtRowPin(c, fresh) ${fn("cmtRowPin")};`)(
    bubbleHTML, audOf, repliesOf, (s, z, k) => `<i data-k="${k}"></i>`);
  const tone = (html) => /class="ds-bubble(?: ds-bubble--(\w+))?"/.exec(html)?.[1] ?? "paper";
```
Замінити на:
```js
test("cmtRowPin: номер рядка — тон як у піна: вирішений done, агент чекає ask, нове чи «AI» ink, інакше paper; «AI» — силует логотипа; без номера — ''", async () => {
  const { bubbleHTML } = await import("../app/ds-bubble.js");
  const { audOf } = await import("../app/comments-model.js");
  // eslint-disable-next-line no-new-func
  const pin = new Function("bubbleHTML", "audOf", "repliesOf", `return function cmtRowPin(c, fresh) ${fn("cmtRowPin")};`)(bubbleHTML, audOf, repliesOf);
  const tone = (html) => /class="ds-bubble(?: ds-bubble--(ink|ask|done))?(?: ds-bubble--agent)?"/.exec(html)?.[1] ?? "paper";
```

<!-- replace: tests/comment-pins-wiring.test.mjs -->
Знайти:
```js
  assert.match(ai, /<i data-k="cmp:c"><\/i><\/span><span class="ds-bubble__n">5</);
```
Замінити на:
```js
  assert.equal(ai, bubbleHTML({ n: 5, tone: "ink", agent: true }), "«AI» — силует логотипа з номером, без марки");
  assert.doesNotMatch(pin(team({}), true), /ds-bubble--agent/, "командний — кругла бульбашка");
```

У `tests/flow-edits-view.test.mjs`:

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
  assert.match(card("pin:p1"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true">/, "пін — міні-пін із маркою (спека пінів 4)");
```
Замінити на:
```js
  assert.match(card("pin:p1"), /<div class="ag-ic ag-ic--bubble"><span class="ds-bubble ds-bubble--ink ds-bubble--agent"><svg class="ds-bubble__shape"/, "пін — міні-пін, силует логотипа (спека пінів 2.1, 4)");
  assert.doesNotMatch(card("pin:p1"), /ds-bubble__mark|data-am-key/, "марки в міні-піні нема");
```

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
  const tone = (state) => /class="ds-bubble(?: ds-bubble--(\w+))?"/.exec(HT(MP([PIN({ state })]), ui))?.[1];
```
Замінити на:
```js
  const tone = (state) => /class="ds-bubble(?: ds-bubble--(ink|ask|done))? ds-bubble--agent"/.exec(HT(MP([PIN({ state })]), ui))?.[1];
```

<!-- replace: tests/flow-edits-view.test.mjs -->
Знайти:
```js
  assert.match(card("pin:p1"), /data-am-state="idle" data-am-size="14" data-am-key="mp:pin:p1"/, "марка статична: пін агента на сторінці не «працює»");
  assert.match(card("team:b"), new RegExp(`${ico("comment", 14).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<i class="ag-dot"`), "командний — як був");
  assert.doesNotMatch(card("team:b"), /ds-bubble/);
```
Замінити на:
```js
  assert.deepEqual(["working", "withdrawn"].map(tone), ["ink", "done"], "у роботі — чорнило (силует не рухається), відкликаний — «готово»");
  assert.match(card("team:b"), new RegExp(`${ico("comment", 14).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<i class="ag-dot"`), "командний — як був");
  assert.doesNotMatch(card("team:b"), /ds-bubble/);
});

test("render: міні-пін несе номер піна, як пін на сторінці; номера нема — логотип із вікном (спека пінів 2.1)", () => {
  const icon = (o) => HT(MP([PIN(o)])).split('<div class="ag-it').find((c) => c.includes('data-key="pin:p1"')).match(/<div class="ag-ic ag-ic--bubble">[\s\S]*?<\/div>/)[0];
  assert.match(icon({}), /<span class="ds-bubble__n">3<\/span><\/span><\/div>$/);
  for (const n of [null, undefined, 0]) {
    assert.match(icon({ n }), /<path class="ds-bubble__win" d="[^"]+"\/><\/svg><\/span><\/div>$/, String(n));
    assert.doesNotMatch(icon({ n }), /ds-bubble__n/, String(n));
  }
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4273`, `# fail 7`:
  - файл `tests/ds-bubble.test.mjs` падає цілком: `SyntaxError: The requested module '../app/ds-bubble.js' does not provide an export named 'BUBBLE_H'`;
  - `номер — бульбашка: … агент — чорнило в силуеті логотипа…` (`ds-comment`);
  - `бульбашка (спека пінів 3.1, 2.1): …` (`ds-gallery`: агентських випадків ще нема);
  - `cmtRowPin: номер рядка — …` (`comment-pins-wiring`);
  - у `flow-edits-view` — три: `render: тип-іконки pin/team/tuner…`, `render: міні-пін — тон за станом…`, `render: міні-пін несе номер піна…`.

- [ ] **Крок 3: код.** У `app/ds-bubble.js`:

<!-- replace: app/ds-bubble.js -->
Знайти:
```js
 * Рух: чорнило лежить окремим шаром і, коли `ds-bubble--ink` знято, гасне повільно (`opacity`, крок 4 `ease-out`) —
 * разом із шаром «нове» картки (`markCommentSeen`).
 */

export const BUBBLE_TONES = Object.freeze(["paper", "ink", "ask", "done"]);

/** `n` — номер (ціле ≥ 1); `markHTML` — марка агента (довірена розмітка викликача: `agentMark`, `agentMarkSlot`). */
export function bubbleHTML({ n = null, tone = "paper", markHTML = "", attrs = "" } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !markHTML) throw new Error("bubble needs a number or a mark");
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}"${attrs ? ` ${attrs}` : ""}>`
    + (markHTML ? `<span class="ds-bubble__mark" aria-hidden="true">${markHTML}</span>` : "")
    + (n == null ? "" : `<span class="ds-bubble__n">${n}</span>`)
```
Замінити на:
```js
 * Агентська бульбашка (`agent`) — силует логотипа Deai, як пін агента на сторінці (спека пінів 2.1): номер у тілі, а без
 * номера — сам логотип із вікном рамки. Марки в бульбашці нема.
 *
 * Рух: чорнило лежить окремим шаром і, коли `ds-bubble--ink` знято, гасне повільно (`opacity`, крок 4 `ease-out`) —
 * разом із шаром «нове» картки (`markCommentSeen`). Агентська лишається чорнилом, тож шару їй не треба.
 */
import { LOGO_WINDOW, logoPinPath, logoPinWidth } from "./logo.js";

export const BUBBLE_TONES = Object.freeze(["paper", "ink", "ask", "done"]);

/** Висота бульбашки в пікселях — `--_s` у ds.css: силует агента малюється в пікселях, тож число одне на двох. */
export const BUBBLE_H = 20;

/** `n` — номер (ціле ≥ 1); `agent` — силует логотипа замість кола. Без номера — лише агентська (логотип із вікном). */
export function bubbleHTML({ n = null, tone = "paper", agent = false, attrs = "" } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !agent) throw new Error("bubble needs a number or the agent shape");
  const label = n == null ? "" : String(n);
  const w = logoPinWidth(label, BUBBLE_H);
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}${agent ? " ds-bubble--agent" : ""}"${attrs ? ` ${attrs}` : ""}>`
    + (agent ? `<svg class="ds-bubble__shape" width="${w}" height="${BUBBLE_H}" viewBox="0 0 ${w} ${BUBBLE_H}" aria-hidden="true">`
      + `<path d="${logoPinPath(w, BUBBLE_H)}"/>${label ? "" : `<path class="ds-bubble__win" d="${logoPinPath(w, BUBBLE_H, LOGO_WINDOW)}"/>`}</svg>` : "")
    + (label ? `<span class="ds-bubble__n">${label}</span>` : "")
```

У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
/* ───── Бульбашка: номер картки й іконка рядка — форма піна коментатора (спека пінів 3.1; чорнило гасне повільно) ───── */
```
Замінити на:
```css
/* ───── Бульбашка: номер картки й іконка рядка — форма піна коментатора, агентська — силует логотипа (спека пінів 3.1; чорнило гасне повільно) ───── */
```

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-bubble__mark{position:relative;display:inline-flex}
.ds-bubble__mark .am{display:block}
```
Замінити на:
```css
/* Агентська — силует логотипа (спека пінів 2.1): номер у тілі (верхні 255.6 з 283 сітки), кільце паперу — обвідка під заливкою */
.ds-bubble.ds-bubble--agent{--_body:calc(var(--_s) * .9032);--_ring:calc(var(--_halo) + var(--_halo));display:inline-grid;min-width:0;padding:0;
  border-radius:0;background:none;box-shadow:none}
.ds-bubble--agent::before{content:none}
.ds-bubble__shape{grid-area:1/1;display:block;overflow:visible;fill:var(--ds-pin-paper);stroke:color-mix(in oklch,var(--ds-pin-ink) var(--_edge),transparent);
  stroke-width:1px;stroke-linejoin:round;paint-order:stroke}
.ds-bubble--agent>.ds-bubble__n{grid-area:1/1;align-self:start;display:flex;align-items:center;justify-content:center;height:var(--_body)}
.ds-bubble--agent.ds-bubble--ink>.ds-bubble__shape{fill:var(--ds-pin-ink);stroke:var(--ds-pin-paper);stroke-width:var(--_ring)}
.ds-bubble--agent.ds-bubble--ask>.ds-bubble__shape{fill:var(--ds-warn);stroke:var(--ds-pin-paper);stroke-width:var(--_ring)}
.ds-bubble--agent.ds-bubble--done>.ds-bubble__shape{fill:none;stroke:var(--ds-line-2)}
.ds-bubble__win{fill:var(--ds-pin-paper)}
.ds-bubble--ink .ds-bubble__win,.ds-bubble--ask .ds-bubble__win{stroke:none}
.ds-bubble--done .ds-bubble__win{fill:none}
```

У `app/ds-comment.js`:

<!-- replace: app/ds-comment.js -->
Знайти:
```js
 * (марка в бульбашці) і «агент чекає відповіді». Стани читаються не лише кольором (М11): бейдж «нове», мітка «вирішено» з
```
Замінити на:
```js
 * (бульбашка — силует логотипа) і «агент чекає відповіді». Стани читаються не лише кольором (М11): бейдж «нове», мітка «вирішено» з
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
 * Тон номера — як у піна на сторінці: вирішена — `done`; агент чекає — `ask` (гучніший за «нове»); нова або агентська
 * (з маркою) — `ink`; інакше — `paper`.
 */
const toneOf = ({ resolved, ask, isNew, markHTML }) => (resolved ? "done" : ask ? "ask" : isNew || markHTML ? "ink" : "paper");

/**
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `markHTML` — марка агента в бульбашці (довірена
 * розмітка); `isNew` + `newLabel`, `resolved` + `resolvedLabel`, `ask` + `askLabel` — стани з підписами; `repliesHTML` —
 * відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", markHTML = "", isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
```
Замінити на:
```js
 * Тон номера — як у піна на сторінці: вирішена — `done`; агент чекає — `ask` (гучніший за «нове»); нова або агентська —
 * `ink`; інакше — `paper`.
 */
const toneOf = ({ resolved, ask, isNew, agent }) => (resolved ? "done" : ask ? "ask" : isNew || agent ? "ink" : "paper");

/**
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `agent` — коментар агенту (бульбашка — силует
 * логотипа); `isNew` + `newLabel`, `resolved` + `resolvedLabel`, `ask` + `askLabel` — стани з підписами; `repliesHTML` —
 * відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", agent = false, isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
  const head = `<header class="ds-cmt__head">${bubbleHTML({ n, tone: toneOf({ resolved, ask, isNew, markHTML }), markHTML })}`
```
Замінити на:
```js
  const head = `<header class="ds-cmt__head">${bubbleHTML({ n, tone: toneOf({ resolved, ask, isNew, agent }), agent })}`
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
 * переходами в ds.css). Номер агентської картки (з маркою) лишається чорнилом — як її пін.
```
Замінити на:
```js
 * переходами в ds.css). Номер агентської картки лишається чорнилом — як її пін.
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
  if (bubble && !bubble.querySelector(".ds-bubble__mark")) bubble.classList.remove("ds-bubble--ink");
```
Замінити на:
```js
  if (bubble && !bubble.classList.contains("ds-bubble--agent")) bubble.classList.remove("ds-bubble--ink");
```

У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { agentMark, mountMarks } from "./agent-mark.js";
```
Замінити на:
```js
import { mountMarks } from "./agent-mark.js";
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
/** Марка агента в бульбашці — статична поза спокою: на сторінці пін агента не «працює» (спека пінів 1, п. 3). */
const MARK = () => agentMark("idle", 14);
function bubbleCases() {
  return [
    ...BUBBLE_TONES.map((tone) => ({ component: "bubble", variant: "tone", state: tone, html: bubbleHTML({ n: 3, tone }) })),
    ...["ink", "ask"].map((tone) => ({ component: "bubble", variant: "mark", state: tone, html: bubbleHTML({ n: 4, tone, markHTML: MARK() }) })),
    { component: "bubble", variant: "mark-only", state: "ink", html: bubbleHTML({ tone: "ink", markHTML: MARK() }) },
```
Замінити на:
```js
/** Агентська бульбашка — силует логотипа (спека пінів 2.1): номер у тілі, дві цифри — ширше праворуч, без номера — логотип із вікном. */
function bubbleCases() {
  return [
    ...BUBBLE_TONES.map((tone) => ({ component: "bubble", variant: "tone", state: tone, html: bubbleHTML({ n: 3, tone }) })),
    ...["ink", "ask", "done"].map((tone) => ({ component: "bubble", variant: "agent", state: tone, html: bubbleHTML({ n: 4, tone, agent: true }) })),
    { component: "bubble", variant: "agent-wide", state: "ink", html: bubbleHTML({ n: 12, tone: "ink", agent: true }) },
    { component: "bubble", variant: "agent-logo", state: "ink", html: bubbleHTML({ tone: "ink", agent: true }) },
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    { component: "comment", variant: "agent", state: "open", html: commentHTML({ ...CMT, id: "g5", n: 6, author: "AI", markHTML: MARK(),
      text: "Add a skip link before the header?" }) },
    { component: "comment", variant: "agent", state: "ask", html: commentHTML({ ...CMT, id: "g6", n: 7, author: "AI", markHTML: MARK(),
```
Замінити на:
```js
    { component: "comment", variant: "agent", state: "open", html: commentHTML({ ...CMT, id: "g5", n: 6, author: "AI", agent: true,
      text: "Add a skip link before the header?" }) },
    { component: "comment", variant: "agent", state: "ask", html: commentHTML({ ...CMT, id: "g6", n: 7, author: "AI", agent: true,
```

У `app/app.js` (лише `cmtRowPin`):

<!-- replace: app/app.js -->
Знайти:
```js
 * відповіді — `ask`, новий (розділ «Нове») чи «AI» — `ink`, інакше `paper`; «AI» — ще й марка. Номера нема — плитка з літерою, як було.
```
Замінити на:
```js
 * відповіді — `ask`, новий (розділ «Нове») чи «AI» — `ink`, інакше `paper`; «AI» — силует логотипа, як його пін. Номера нема — плитка з літерою, як було.
```

<!-- replace: app/app.js -->
Знайти:
```js
  return bubbleHTML({ n: c.n, tone, markHTML: agent ? agentMarkSlot('idle', 14, `cmp:${c.id}`) : '' });
```
Замінити на:
```js
  return bubbleHTML({ n: c.n, tone, agent });
```

У `app/flow-edits-view.js` (лише `pinIcon`):

<!-- replace: app/flow-edits-view.js -->
Знайти:
```js
/** Іконка рядка піна агента (спека пінів 1.7, 4) — міні-пін із маркою того ж тону, що пін на сторінці: «чекає» — бурштин (крапка
 *  `ag-dot` зайва), у роботі — чорнило й марка рухається, нове — чорнило, готово — пласка. */
const PIN_TONE = { awaiting: "ask", working: "ink", new: "ink", done: "done", withdrawn: "done" };
const pinIcon = (it) => `<div class="ag-ic ag-ic--bubble">${bubbleHTML({ tone: PIN_TONE[it.state] ?? "ink",
  markHTML: agentMarkSlot(it.state === "working" ? "work" : "idle", 14, "mp:" + it.key) })}</div>`;
```
Замінити на:
```js
/** Іконка рядка піна агента (спека пінів 2.1, 4) — міні-пін: силует логотипа з номером піна, того ж тону, що пін на сторінці:
 *  «чекає» — бурштин (крапка `ag-dot` зайва), у роботі й нове — чорнило, готово — пласка. Номера нема — логотип із вікном. */
const PIN_TONE = { awaiting: "ask", working: "ink", new: "ink", done: "done", withdrawn: "done" };
const pinIcon = (it) => `<div class="ag-ic ag-ic--bubble">${bubbleHTML({ n: Number.isInteger(it.n) && it.n >= 1 ? it.n : null,
  tone: PIN_TONE[it.state] ?? "ink", agent: true })}</div>`;
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `# pass 4284`, `# fail 0`. Марки в бульбашці більше ніде нема:
  ```bash
  git grep -n -E 'ds-bubble__mark|markHTML: (MARK|agent \?|agentMarkSlot\(it)' -- app
  ```
  → порожньо (хук `markHTML: agentMarkSlot` у `app.js` — для марок стану в рядках «Коментарів», не бульбашка; він лишається).

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-bubble.test.mjs tests/ds-comment.test.mjs tests/ds-gallery.test.mjs tests/comment-pins-wiring.test.mjs tests/flow-edits-view.test.mjs app/ds-bubble.js app/ds.css app/ds-comment.js app/ds-gallery.js app/app.js app/flow-edits-view.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): агентська бульбашка — силует логотипа з номером (марку прибрано); номер рядка «Коментарів» і міні-пін «Агента» беруть її" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-bubble.test.mjs tests/ds-comment.test.mjs tests/ds-gallery.test.mjs tests/comment-pins-wiring.test.mjs tests/flow-edits-view.test.mjs app/ds-bubble.js app/ds.css app/ds-comment.js app/ds-gallery.js app/app.js app/flow-edits-view.js
  ```

- [ ] **Крок 6: свідок.** Рядок «AI» без силуету:
  ```bash
  perl -pi -e 's/  return bubbleHTML\(\{ n: c\.n, tone, agent \}\);/  return bubbleHTML({ n: c.n, tone });/' app/app.js && node --test tests/comment-pins-wiring.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … cmtRowPin: номер рядка — тон як у піна…`. Потім `git checkout -- app/app.js` → той самий файл зелений.

- [ ] **Крок 7: еталон вітрини.** Перезняти `ds-ref` (живий рядок із `UPDATE_DS_REF=1`), потім:
  ```bash
  git status --short tests/_ds-ref
  ```
  → ` M` у `space-1.json`, `space-4.json`, `space-1/bubble.png`, `space-4/bubble.png`, `space-1/comment.png`, `space-4/comment.png`. Якщо змінився ще якийсь PNG — це шум згладжування (у пробному прогоні `space-1/reply.png` і `space-4/reply.png`: 7 пікселів, різниця ≤ 4 з 255); поверніть його, наприклад `git checkout -- tests/_ds-ref/space-1/reply.png tests/_ds-ref/space-4/reply.png`. У JSON змінились лише ключі `bubble/*`:
  ```bash
  node -e 'const {execSync: x} = require("child_process"), fs = require("fs"); for (const f of ["space-1", "space-4"]) { const p = `tests/_ds-ref/${f}.json`, a = JSON.parse(x(`git show HEAD:${p}`)), b = JSON.parse(fs.readFileSync(p)); const k = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])); console.log(f, k.filter((k) => !k.startsWith("bubble/")).length, k.filter((k) => !(k in b)).join(" "), "|", k.filter((k) => !(k in a)).join(" ")); }'
  ```
  → два рядки `space-1 0 bubble/mark/ink bubble/mark/ask bubble/mark-only/ink | bubble/agent/ink bubble/agent/ask bubble/agent/done bubble/agent-wide/ink bubble/agent-logo/ink` і такий самий для `space-4`: інших змінених ключів нуль, зникли ключі марки, додались агентські. Потім `ds-ref` без змінної → без падінь. Коміт:
  ```bash
  git add tests/_ds-ref && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds-ref): еталон вітрини — агентська бульбашка й картка агента силуетом логотипа" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ref
  ```

- [ ] **Крок 8: живі.** По одному: `ds-gallery`, `ds-motion`, `comments-panel`, `comments-team`, `flow-edits-view`, `agent-sources`, `agent-task-edit` → без падінь.

---

## Завдання 3: коментатор — пін агента силуетом логотипа

**Файли:**
- Створити: `commenter/src/logo-pin.js`
- Змінити: `tests/logo-pin.test.mjs`, `tests/commenter-pin-palette.test.mjs`, `commenter/src/comment-layer.js`, `tests/live/_flow-fixture.mjs`, `tests/live/flow-comments.test.mjs`, `tests/live/flow-2c-e2e.test.mjs`, `tests/live/overview-comments.test.mjs`, `tests/live/comments-team.test.mjs`, `tests/live/commenter-host.test.mjs`
- Перезібрати: `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`
- Перезняти: `tests/fixtures/commenter-golden/*.html`

- [ ] **Крок 1: юніт-тести.** У `tests/logo-pin.test.mjs`:

<!-- replace: tests/logo-pin.test.mjs -->
Знайти:
```js
import test from "node:test";
import * as APP from "../app/logo.js";

const { LOGO_SVG, LOGO_OUTLINE, LOGO_WINDOW, LOGO_TIP_X, LOGO_BODY_Y, logoPinPath, logoPinWidth } = APP;
```
Замінити на:
```js
import { readFileSync } from "node:fs";
import test from "node:test";
import * as APP from "../app/logo.js";
import * as COPY from "../commenter/src/logo-pin.js";

const { LOGO_SVG, LOGO_OUTLINE, LOGO_WINDOW, LOGO_TIP_X, LOGO_BODY_Y, logoPinPath, logoPinWidth } = APP;
const SRC = readFileSync(new URL("../commenter/src/comment-layer.js", import.meta.url), "utf8");
```

<!-- replace: tests/logo-pin.test.mjs -->
Знайти:
```js
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 20)), [20, 20, 25, 30]);
});
```
Замінити на:
```js
  assert.deepEqual(["", "7", "12", "123"].map((l) => logoPinWidth(l, 20)), [20, 20, 25, 30]);
});

test("копія коментатора дорівнює оригіналу: сталі й обидві функції", () => {
  for (const k of Object.keys(COPY)) {
    if (typeof COPY[k] !== "function") assert.equal(COPY[k], APP[k], k);
  }
  assert.deepEqual(Object.keys(COPY).sort(), ["LOGO_OUTLINE", "LOGO_TIP_X", "LOGO_WINDOW", "logoPinPath", "logoPinWidth"]);
  for (const [w, h] of [[24, 24], [30, 24], [36, 24], [42, 24], [20, 20], [25, 20], [30, 30]]) {
    assert.equal(COPY.logoPinPath(w, h), logoPinPath(w, h), `${w}×${h}`);
    assert.equal(COPY.logoPinPath(h, h, COPY.LOGO_WINDOW), logoPinPath(h, h, LOGO_WINDOW), `${h}: вікно`);
  }
  for (const l of ["", "1", "12", "123", "1234"]) assert.equal(COPY.logoPinWidth(l, 24), logoPinWidth(l, 24), l);
});

test("коментатор: копію імпортує; марка агента — сам логотип (контур і вікно, заливка на сітці 283)", () => {
  assert.match(SRC, /^import \{ LOGO_OUTLINE, LOGO_WINDOW, logoPinPath, logoPinWidth \} from '\.\/logo-pin\.js';$/m);
  assert.match(SRC, /^ {4}agent: '<path fill-rule="evenodd" d="' \+ LOGO_OUTLINE \+ LOGO_WINDOW \+ '"\/>',$/m);
  assert.match(SRC, /^ {2}const MARK_ATTRS = 'viewBox="0 0 283 283" fill="currentColor"';$/m);
});

test("коментатор: пін агента — два шари силуету (кільце вибору, заливка); вікно папером — лише без номера", () => {
  const m = SRC.match(/ {2}function logoPinSVG\(label\) \{[\s\S]*?\n {2}\}/);
  assert.ok(m, "у comment-layer.js немає logoPinSVG");
  // eslint-disable-next-line no-new-func
  const logoPinSVG = new Function("logoPinPath", "logoPinWidth", "LOGO_WINDOW", `${m[0]}\nreturn logoPinSVG;`)(logoPinPath, logoPinWidth, LOGO_WINDOW);
  const d30 = logoPinPath(30, 24);
  assert.equal(logoPinSVG("12"), `<svg class="lgs" width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><path class="lgr" d="${d30}"/>`
    + `<path class="lgf" d="${d30}"/></svg>`);
  const d24 = logoPinPath(24, 24);
  assert.equal(logoPinSVG(""), `<svg class="lgs" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path class="lgr" d="${d24}"/>`
    + `<path class="lgf" d="${d24}"/><path class="lgw" d="${logoPinPath(24, 24, LOGO_WINDOW)}"/></svg>`);
  assert.match(SRC, /const logo = !glyph && mark === 'agent';[^\n]*\n\s+if \(p\.classList\.contains\('lg'\) !== logo\) \{[\s\S]{0,400}?\n\s+p\.style\.transition = 'none'; p\.classList\.toggle\('lg', logo\); void p\.offsetWidth; p\.style\.transition = '';\n\s+\}\n\s+if \(logo\) p\.insertAdjacentHTML\('beforeend', logoPinSVG\(label\)\);/,
    "силует — лише в пін із маркою агента, не в кластер; клас lg знімається, коли марки нема; зміна форми — без ковзання (transform не анімується)");
});
```

У `tests/commenter-pin-palette.test.mjs`:

<!-- replace: tests/commenter-pin-palette.test.mjs -->
Знайти:
```js
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";
```
Замінити на:
```js
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";
import { LOGO_BODY_Y, LOGO_TIP_X } from "../app/logo.js";
```

<!-- replace: tests/commenter-pin-palette.test.mjs -->
Знайти:
```js
  assert.doesNotMatch(SRC, /_audColor|#7C6CF0/i);
});
```
Замінити на:
```js
  assert.doesNotMatch(SRC, /_audColor|#7C6CF0/i);
});

test("пін агента (спека пінів 2.1) стоїть кінчиком хвоста в точці: --tip і тіло --lb — частки контуру логотипа, на телефоні — від 30 px", () => {
  const r = (v) => String(Math.round(v * 100) / 100);
  assert.ok(SRC.includes(`.pin.lg{--tip:${r(LOGO_TIP_X * 24 / 283)}px;--lh:24px;--lb:${r(LOGO_BODY_Y * 24 / 283)}px;`), "24 px");
  assert.ok(SRC.includes(`.pin.lg{--tip:${r(LOGO_TIP_X * 30 / 283)}px;--lh:30px;--lb:${r(LOGO_BODY_Y * 30 / 283)}px}`), "телефон, 30 px");
  assert.match(SRC, /transform:translate\(calc\(0px - var\(--tip\)\),-100%\);transform-origin:var\(--tip\) 100%;/);
  assert.equal((SRC.match(/transform:translate\(calc\(0px - var\(--tip\)\),-100%\)/g) || []).length, 3, "спокій, ховер і вибір — довкола кінчика");
  assert.match(SRC, /\.pin\.lg \.lgf\{fill:var\(--pi\);stroke:var\(--pp\);/, "чорнило з кільцем паперу");
  assert.match(SRC, /\.pin\.lg\.ask \.lgf\{fill:var\(--pa\)\}/, "бурштин, коли агент чекає");
  assert.match(SRC, /\.pin\.lg \.lgw\{fill:var\(--pp\)\}/, "вікно логотипа — папір");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4281`, `# fail 2`:
  - файл `tests/logo-pin.test.mjs` падає цілком: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/commenter/src/logo-pin.js'`;
  - `пін агента (спека пінів 2.1) стоїть кінчиком хвоста в точці…` (`commenter-pin-palette`).

- [ ] **Крок 3: живі тести.** У `tests/live/_flow-fixture.mjs`:

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
import { shotKey } from "../../app/flow-model.js";
import { startServer, taskFixture } from "./fixture.mjs";
```
Замінити на:
```js
import { shotKey } from "../../app/flow-model.js";
import { LOGO_TIP_X } from "../../app/logo.js";
import { startServer, taskFixture } from "./fixture.mjs";
```

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
/** Точка коментаря першого піна (піни v2: гострий нижній лівий кут бульбашки, як `px/py` в overview-comments), `{x, y}` у координатах вікна.
 *  Порівнювати з точкою кліку — її; `pinCenter` — щоб клікнути по самому піну. */
export async function pinPoint(page) {
  const box = await page.locator("[data-comment-layer] .pin:not(.cluster):not(.off)").first().boundingBox();
  if (!box) throw new Error("pinPoint: піна на екрані нема");
  return { x: box.x, y: box.y + box.height };
```
Замінити на:
```js
/** Точка коментаря першого піна, `{x, y}` у координатах вікна (як `px/py` в overview-comments): у круглого — гострий нижній лівий
 *  кут бульбашки; у піна агента (силует логотипа, `.lg`, спека пінів 2.1) — кінчик хвоста, частка висоти `LOGO_TIP_X / 283` від
 *  лівого краю (ховер і вибір масштабують довкола кінчика, тож частка та сама). Порівнювати з точкою кліку — її; `pinCenter` — щоб
 *  клікнути по самому піну. */
export async function pinPoint(page) {
  const pin = page.locator("[data-comment-layer] .pin:not(.cluster):not(.off)").first();
  const box = await pin.boundingBox();
  if (!box) throw new Error("pinPoint: піна на екрані нема");
  const tip = await pin.evaluate((el) => el.classList.contains("lg")) ? box.height * LOGO_TIP_X / 283 : 0;
  return { x: box.x + tip, y: box.y + box.height };
```

У `tests/live/flow-comments.test.mjs`:

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const pin = await pinPoint(page);   // піни v2: точка коментаря — гострий кут, не центр бульбашки
```
Замінити на:
```js
  const pin = await pinPoint(page);   // точка коментаря — кінчик хвоста піна агента (спека пінів 2.1), не центр
```

У `tests/live/flow-2c-e2e.test.mjs`:

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  const after = await pinPoint(page);   // піни v2: точка коментаря — гострий кут, не центр бульбашки
```
Замінити на:
```js
  const after = await pinPoint(page);   // точка коментаря — кінчик хвоста піна агента (спека пінів 2.1), не центр
```

У `tests/live/overview-comments.test.mjs`:

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js

import { CLUSTER_W } from "../../app/overview-pins.js";
```
Замінити на:
```js

import { LOGO_TIP_X } from "../../app/logo.js";
import { CLUSTER_W } from "../../app/overview-pins.js";
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
/** Піни полотна з shadow root: ключ, ідентифікатори, кластер, центр кружка. */
const pinsOf = (page) => page.evaluate(() => {
```
Замінити на:
```js
/** Піни полотна з shadow root: ключ, ідентифікатори, кластер, центр піна, точка коментаря (`px/py`): у круглого — гострий нижній
 *  лівий кут, у піна агента (силует логотипа, `.lg`, спека пінів 2.1) — кінчик хвоста, частка висоти `LOGO_TIP_X / 283` від лівого краю. */
const pinsOf = (page) => page.evaluate((tip) => {
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
             px: r.left, py: r.bottom };   // гострий нижній лівий кут піна — точка коментаря (піни v2)
  });
});
```
Замінити на:
```js
             px: r.left + (w.firstChild.classList.contains("lg") ? r.height * tip / 283 : 0), py: r.bottom };
  });
}, LOGO_TIP_X);
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  /* Точка в тілі кадру, не накрита піном: гострий кут піна (піни v2) стоїть у точці коментаря, а бульбашка йде вгору-праворуч,
     тож стара точка «лівий верх + 40» може потрапити під пін. */
```
Замінити на:
```js
  /* Точка в тілі кадру, не накрита піном: пін стоїть у точці коментаря гострим кутом (круглий) чи кінчиком хвоста (агента — ще
     6.5 px ліворуч) і йде вгору-праворуч, тож стара точка «лівий верх + 40» може потрапити під пін. */
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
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
Замінити на:
```js
test("V1 (піни v2, спека пінів 2.1): «Огляд» у просторі з командним каналом — локальні піни агента: силует логотипа чорнилом з data-aud=local", async () => {
  const page = await overview();
  const read = () => shadow(page, `return [...root.querySelectorAll('.cp .pin')].map((p) => ({ aud: p.dataset.aud ?? null, lg: p.classList.contains('lg'),
    fill: p.querySelector('.lgf') ? getComputedStyle(p.querySelector('.lgf')).fill : getComputedStyle(p).backgroundColor }));`);
  let pins = await read();
  for (let i = 0; i < 20 && pins.some((p) => p.aud !== null && p.fill !== "rgb(24, 24, 24)"); i += 1) { await page.waitForTimeout(100); pins = await read(); }   // тон гасне за 320 мс
  assert.ok(pins.length >= 3, `піни полотна: ${JSON.stringify(pins)}`);
  const single = pins.filter((p) => p.aud !== null);
  assert.ok(single.length >= 3, "жоден пін полотна не несе data-aud");
  for (const p of single) assert.deepEqual(p, { aud: "local", lg: true, fill: "rgb(24, 24, 24)" });   // --pi = --ds-pin-ink
```

У `tests/live/comments-team.test.mjs`:

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
test("2 (піни v2): локальний пін агента — чорнило з data-aud=local, прочитаний командний — папір", async (t) => {
```
Замінити на:
```js
test("2 (піни v2, спека пінів 2.1): локальний пін агента — силует логотипа чорнилом з data-aud=local, прочитаний командний — круглий папір", async (t) => {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
      .map((p) => ({ aud: p.dataset.aud ?? null, bg: getComputedStyle(p).backgroundColor, text: p.textContent.trim() })));
    return r.length >= 2 && r.every((p) => p.bg === INK_RGB || p.bg === PAPER_RGB) ? r : null;   // тон гасне за 320 мс
  }, "два піни в рамці");
  const byAud = Object.fromEntries(pins.map((p) => [p.aud, p]));
  assert.equal(byAud.local?.bg, INK_RGB, `локальний пін: ${JSON.stringify(pins)}`);
  assert.ok(byAud.project, `командний пін без data-aud=project: ${JSON.stringify(pins)}`);
  assert.equal(byAud.project.bg, PAPER_RGB, "прочитаний командний пін — не папір");
```
Замінити на:
```js
      .map((p) => ({ aud: p.dataset.aud ?? null, lg: p.classList.contains("lg"), text: p.textContent.trim(),
        tone: p.querySelector(".lgf") ? getComputedStyle(p.querySelector(".lgf")).fill : getComputedStyle(p).backgroundColor })));
    return r.length >= 2 && r.every((p) => p.tone === INK_RGB || p.tone === PAPER_RGB) ? r : null;   // тон гасне за 320 мс
  }, "два піни в рамці");
  const byAud = Object.fromEntries(pins.map((p) => [p.aud, p]));
  assert.equal(byAud.local?.tone, INK_RGB, `локальний пін: ${JSON.stringify(pins)}`);
  assert.equal(byAud.local.lg, true, "пін агента — силует логотипа");
  assert.ok(byAud.project, `командний пін без data-aud=project: ${JSON.stringify(pins)}`);
  assert.equal(byAud.project.tone, PAPER_RGB, "прочитаний командний пін — не папір");
  assert.equal(byAud.project.lg, false, "командний пін — кругла бульбашка");
```

У `tests/live/commenter-host.test.mjs`:

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
import { chromium } from "playwright";
```
Замінити на:
```js
import { chromium } from "playwright";

import { LOGO_TIP_X } from "../../app/logo.js";
```

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
  const pins = (page) => page.evaluate(`[...${SH}.querySelectorAll('.pin')].map((p) => [p.dataset.aud, p.style.background, p.classList.contains('agent'), !!p.querySelector('svg')])`);
```
Замінити на:
```js
  const pins = (page) => page.evaluate(`[...${SH}.querySelectorAll('.pin')].map((p) => [p.dataset.aud, p.style.background, p.classList.contains('agent'), p.classList.contains('lg'), !!p.querySelector('svg.ic')])`);
```

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js
  assert.deepEqual(await run(AUDS), [["local", "", false, false], ["project", "", false, false]], "color адресата пін більше не фарбує");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "agent" }, AUDS[1]]), [["local", "", true, true], ["project", "", false, false]],
    "адресат з mark — клас agent (чорнило) і марка");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "nope" }, AUDS[1]]), [["local", "", false, false], ["project", "", false, false]], "невідома марка — ігнор");
```
Замінити на:
```js
  assert.deepEqual(await run(AUDS), [["local", "", false, false, false], ["project", "", false, false, false]], "color адресата пін більше не фарбує");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "agent" }, AUDS[1]]), [["local", "", true, true, false], ["project", "", false, false, false]],
    "адресат з mark agent — клас agent (чорнило) і силует логотипа замість марки (спека пінів 2.1)");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "bot" }, AUDS[1]]), [["local", "", true, false, true], ["project", "", false, false, false]],
    "інша марка з набору — значок у круглій бульбашці, як було");
  assert.deepEqual(await run([{ ...AUDS[0], mark: "nope" }, AUDS[1]]), [["local", "", false, false, false], ["project", "", false, false, false]], "невідома марка — ігнор");
```

<!-- replace: tests/live/commenter-host.test.mjs -->
Знайти:
```js

test("setPinState: не-списки у fresh/ask не кидають із публічного API; стан порожній", async () => {
```
Замінити на:
```js

test("пін агента — силует логотипа (спека пінів 2.1): кінчик хвоста в точці коментаря — у спокої, під курсором, вибраний; командний — кутом, як був; DOM-режим на телефоні — так само", async () => {
  const MARKED = [{ id: "local", label: "L", mark: "agent" }, { id: "project", label: "P" }];
  const geo = (page, sel) => page.evaluate(`[...${SH}.querySelectorAll('${sel}')].map((p) => { const b = p.getBoundingClientRect();
    return { lg: p.classList.contains('lg'), x: b.x, y: b.y, w: b.width, h: b.height, text: p.textContent }; })`);
  const tip = (b) => ({ x: Math.round((b.x + (b.lg ? b.h * LOGO_TIP_X / 283 : 0)) * 10) / 10, y: Math.round((b.y + b.h) * 10) / 10 });
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate((audiences) => {
    const mk = (id, n, aud) => ({ id, author: "Т", text: id, status: "open", fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "03.12.2026 10:00", _aud: aud });
    const mem = [mk("a", 1, "local"), mk("b", 12, "local"), mk("c", 3, "project")];
    const anchors = { place: () => [{ key: "a", ids: ["a"], x: 100, y: 100, vis: true }, { key: "b", ids: ["b"], x: 200, y: 100, vis: true },
      { key: "c", ids: ["c"], x: 300, y: 100, vis: true }], subscribe: (fn) => { window.__replace = fn; }, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Т" }, anchors, host: {}, audiences });
  }, MARKED);
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  const rest = await geo(page, ".cp .pin");
  assert.deepEqual(rest.map((b) => [b.lg, b.w, b.h, b.text]), [[true, 24, 24, "1"], [true, 30, 24, "12"], [false, 24, 24, "3"]], "агента — силует 24 і 30 (дві цифри), командний — кругла бульбашка");
  assert.deepEqual(rest.map(tip), [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 300, y: 100 }], "у спокої точка — кінчик хвоста (агент) і гострий кут (команда)");
  const first = rest[0];
  await page.mouse.move(first.x + first.w / 2, first.y + first.h / 2);
  await page.waitForTimeout(300);   // ховер — transform .16s
  const hov = (await geo(page, ".cp .pin"))[0];
  assert.ok(hov.h > 25.5, `ховер збільшує пін: ${JSON.stringify(hov)}`);
  assert.deepEqual(tip(hov), { x: 100, y: 100 }, "під курсором пін росте довкола кінчика");
  await page.mouse.move(5, 790);
  await page.evaluate(() => window.CommentLayer.setPinState({ selected: "b", ask: ["b"] }));
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin')[1].getAnimations({ subtree: true }).length === 0`);   // transform .16s, fill .32s
  const sel = (await geo(page, ".cp .pin"))[1];
  assert.ok(sel.h > 27.5, `вибраний пін більший: ${JSON.stringify(sel)}`);
  assert.deepEqual(tip(sel), { x: 200, y: 100 }, "вибраний — теж довкола кінчика");
  assert.equal(await page.evaluate(`getComputedStyle(${SH}.querySelectorAll('.cp .pin')[1].querySelector('.lgf')).fill`), "rgb(239, 186, 100)", "агент чекає — бурштин");
  /* Пін, що вже стоїть, міняє форму (адресат прийшов пізніше — так буває з новим піном): точка прив'язки інша, і пін стає на
     кінчик одразу, без ковзання transform (інакше .16s їхав би вбік на --tip). Читаємо в тому самому кадрі, що й перемальовка. */
  const flip = await page.evaluate(`(() => { window.CommentLayer.comments.find((c) => c.id === "c")._aud = "local"; window.__replace();
    const p = ${SH}.querySelectorAll('.cp .pin')[2], b = p.getBoundingClientRect();
    return { lg: p.classList.contains('lg'), x: b.x, y: b.y, w: b.width, h: b.height, text: p.textContent,
      moving: p.getAnimations().some((a) => a.transitionProperty === 'transform') }; })()`);
  assert.deepEqual([flip.lg, flip.text, flip.moving], [true, "3", false], `пін змінив форму без руху transform: ${JSON.stringify(flip)}`);
  assert.deepEqual(tip(flip), { x: 300, y: 100 }, "кінчик — у точці одразу після зміни форми");
  await page.close();

  const phone = await bootAud({ audiences: MARKED });
  await phone.setViewportSize({ width: 600, height: 800 });   // ≤ 640 — пін 30 px
  await phone.evaluate(() => window.CommentLayer.setCommentMode(true));
  await phone.click("#t");
  await phone.waitForFunction(`!!${SH}.querySelector('.compose textarea')`);
  await phone.evaluate(`(() => { ${SH}.querySelector('.compose .caud-b[data-pick="local"]').click();
    ${SH}.querySelector('.compose textarea').value = 'l'; ${SH}.querySelector('.compose .save').click(); })()`);
  await phone.waitForFunction(`${SH}.querySelectorAll('.pin').length === 1`);
  await phone.evaluate(() => window.CommentLayer.setCommentMode(false));
  const [dom] = await geo(phone, ".pin");
  const el = await phone.evaluate(() => { const r = document.getElementById("t").getBoundingClientRect(); return { x: r.left + 10, y: r.top + 10 }; });
  assert.deepEqual([dom.lg, dom.h], [true, 30], `DOM-пін агента на телефоні: ${JSON.stringify(dom)}`);
  assert.deepEqual(tip(dom), { x: Math.round(el.x * 10) / 10, y: Math.round(el.y * 10) / 10 }, "DOM-режим: кінчик — у куті елемента + 10");
  await phone.close();
});

test("setPinState: не-списки у fresh/ask не кидають із публічного API; стан порожній", async () => {
```

- [ ] **Крок 4: червоний живий.** `commenter-host` (голий бандл, без сервера; бандл ще старий) → `# fail 2`:
  - `B (піни v2): колір піна — власна палітра…` — у піна з маркою `agent` нема класу `lg`, а всередині — значок `svg.ic`;
  - `пін агента — силует логотипа (спека пінів 2.1): кінчик хвоста в точці коментаря…` — пін ще круглий.

- [ ] **Крок 5: код.** Створити `commenter/src/logo-pin.js`:

<!-- file: commenter/src/logo-pin.js -->
```js
/* Силует піна агента — копія з app/logo.js (принцип 6: коментатор нічого не імпортує із застосунку; спека пінів 2.1).
   Правити там і тут однаково: tests/logo-pin.test.mjs звіряє контур, вікно, кінчик і обидві функції з оригіналом. */
export const LOGO_OUTLINE = "M223.395 0C232.28 0 239.552 6.84629 245.835 13.1289L274.506 41.8C279.945 47.2386 283 54.6149 283 62.3061V226.607C283 242.624 270.016 255.607 254 255.607H138.696C131.132 255.607 125 261.739 125 269.304C125 276.868 118.868 283 111.304 283H76.98C69.2887 283 61.9124 279.945 56.4739 274.506L8.49389 226.526C3.05534 221.088 0 213.711 0 206.02V59.7876C0 52.0963 3.05535 44.72 8.4939 39.2815L39.2815 8.4939C44.72 3.05535 52.0963 0 59.7876 0H223.395Z";
/** Вікно рамки логотипа — пін агента без номера малює його папером поверх силуету: тоді це сам логотип. */
export const LOGO_WINDOW = "M71.0156 58C63.8359 58 58.0156 63.8203 58.0156 71V185C58.0156 192.18 63.8359 198 71.0156 198H212.108C219.288 198 225.108 192.18 225.108 185V71C225.108 63.8203 219.288 58 212.108 58H71.0156Z";
/** Кінчик хвоста — точка коментаря: x на сітці 283; y — низ контуру (283). Пін агента стоїть цією точкою там, де коментар. */
export const LOGO_TIP_X = 76.98;
const HALF = 283 / 2;

/**
 * Контур логотипа `d` (сітка 283; типово — силует) для піна агента висотою `h` і шириною `w` ≥ `h`, у пікселях (спека пінів 2.1).
 * Ширшає лише права половина: кожна точка з x > 141.5 зсувається на (w − h), тож хвіст, зріз ліворуч і кінчик лишаються на
 * місці. Вікно рамки — `logoPinPath(h, h, LOGO_WINDOW)` (пін без номера квадратний). Координати округлено до сотих.
 */
export function logoPinPath(w, h, d = LOGO_OUTLINE) {
  const s = h / 283, dx = (w - h) / s;
  const r = (v) => String(Math.round(v * s * 100) / 100);
  const x = (v) => r(v > HALF ? v + dx : v);
  let out = "", cmd = "";
  const tok = d.match(/[A-Z]|\d*\.?\d+/g);
  for (let i = 0; i < tok.length;) {
    if (/[A-Z]/.test(tok[i])) { cmd = tok[i++]; out = out.trimEnd() + cmd; continue; }
    if (cmd === "H") out += x(+tok[i++]) + " ";
    else if (cmd === "V") out += r(+tok[i++]) + " ";
    else { out += x(+tok[i]) + " " + r(+tok[i + 1]) + " "; i += 2; }
  }
  return out.trimEnd();
}

/** Ширина піна агента під номер `label` (рядок): квадрат на одну цифру або без номера, кожна наступна цифра — ще h/4 (24 → 30 → 36). */
export const logoPinWidth = (label, h) => h + (h / 4) * Math.max(0, String(label).length - 1);
```

У `commenter/src/comment-layer.js`:

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
import { ICONS as SET_ICONS, ICON_ATTRS } from './icons.js';
import { audiencesHTML, notifyAudience } from './audiences.js';
```
Замінити на:
```js
import { ICONS as SET_ICONS, ICON_ATTRS } from './icons.js';
import { LOGO_OUTLINE, LOGO_WINDOW, logoPinPath, logoPinWidth } from './logo-pin.js';
import { audiencesHTML, notifyAudience } from './audiences.js';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
  // Марка агента — не іконка набору: свій малюнок на сітці 24 (MARK_ATTRS).
  const MARKS = {
    // Марка агента (рамка, око, «рука» під рамкою) — лише в шапці форми піна, коли хост задав адресата `local`.
    agent: '<rect x="3.5" y="3.5" width="17" height="13" rx="3.5"/><rect x="9" y="8" width="6" height="3.5" rx="1.75" fill="currentColor" stroke="none"/><path d="M6.5 20.5h5"/>'
      + '<path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
  };
  const ICONS = { ...SET_ICONS, ...MARKS };
  const MARK_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';
```
Замінити на:
```js
  // Марка агента — не іконка набору: це сам логотип Deai (контур і вікно рамки з ./logo-pin.js, копія app/logo.js), сітка 283, заливка.
  const MARKS = {
    // У шапці форми піна, коли хост задав адресата з маркою `agent`, — логотип 16 px; на сторінці пін із цією маркою сам стає
    // силуетом логотипа з номером усередині (_paintPin, logoPinSVG; спека пінів 2.1).
    agent: '<path fill-rule="evenodd" d="' + LOGO_OUTLINE + LOGO_WINDOW + '"/>',
  };
  const ICONS = { ...SET_ICONS, ...MARKS };
  const MARK_ATTRS = 'viewBox="0 0 283 283" fill="currentColor"';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js

  const STYLE = `
```
Замінити на:
```js

  /* Пін агента — силует логотипа (спека пінів 2.1): номер у тілі, ширина під номер (logoPinWidth: 24, 30, 36), без номера — логотип
     із вікном рамки (.lgw, папір поверх силуету: крізь діру світила б тінь). Під ним два шари одного контуру: кільце вибору (.lgr,
     видно лише в .sel) і заливка (.lgf) з кільцем паперу знизу (paint-order) — тон і стани дає CSS (.pin.lg). Висота 24 — як у
     бульбашки; на телефоні CSS масштабує висоту, ширина йде за нею. */
  function logoPinSVG(label) {
    const w = logoPinWidth(label, 24), d = logoPinPath(w, 24);
    return '<svg class="lgs" width="' + w + '" height="24" viewBox="0 0 ' + w + ' 24" aria-hidden="true">'
      + '<path class="lgr" d="' + d + '"/><path class="lgf" d="' + d + '"/>'
      + (label ? '' : '<path class="lgw" d="' + logoPinPath(24, 24, LOGO_WINDOW) + '"/>') + '</svg>';
  }

  const STYLE = `
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
       уваги: папір — прочитано; чорнило — нове для тебе (fresh) або агентський (agent, з маркою адресата); бурштин — агент
```
Замінити на:
```js
       уваги: папір — прочитано; чорнило — нове для тебе (fresh) або агентський (agent — силует логотипа, .lg); бурштин — агент
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    .pin.sel,.pin.sel:hover{transform:translate(0,-100%) scale(1.17);box-shadow:0 0 0 2px var(--pp),0 0 0 3.5px var(--pt),0 6px 16px -4px rgba(0,0,0,.3)}
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
```
Замінити на:
```js
    .pin.sel,.pin.sel:hover{transform:translate(0,-100%) scale(1.17);box-shadow:0 0 0 2px var(--pp),0 0 0 3.5px var(--pt),0 6px 16px -4px rgba(0,0,0,.3)}
    /* Пін агента — силует логотипа з номером у тілі (спека пінів 2.1). У точці коментаря — кінчик хвоста: --tip від лівого краю
       (76.98 з 283 висоти), низ; тут і центр ховеру й вибору. Висота --lh, тіло з номером --lb (255.6 з 283). Тон — заливка .lgf
       (чорнило; бурштин, коли агент чекає), кільце паперу 1.5 px — її обвідка під заливкою; вибір — папір 2 px і кільце тону .lgr. */
    .pin.lg{--tip:6.53px;--lh:24px;--lb:21.68px;display:grid;min-width:0;height:auto;padding:0;border-radius:0;background:none;
      box-shadow:none;transform:translate(calc(0px - var(--tip)),-100%);transform-origin:var(--tip) 100%;
      filter:drop-shadow(0 1px 1px rgba(0,0,0,.2)) drop-shadow(0 4px 5px rgba(0,0,0,.22))}
    .pin.lg:hover{transform:translate(calc(0px - var(--tip)),-100%) scale(1.08)}
    .pin.lg.sel,.pin.lg.sel:hover{transform:translate(calc(0px - var(--tip)),-100%) scale(1.17);box-shadow:none}
    .pin.lg>*{grid-area:1/1}
    .pin.lg .lgs{width:auto;height:var(--lh);overflow:visible}
    .pin.lg .lgf{fill:var(--pi);stroke:var(--pp);stroke-width:3px;stroke-linejoin:round;paint-order:stroke;transition:fill .32s ease-out}
    .pin.lg.ask .lgf{fill:var(--pa)}
    .pin.lg .lgr{display:none;fill:none;stroke:var(--pt);stroke-width:7px;stroke-linejoin:round}
    .pin.lg.sel .lgr{display:inline}
    .pin.lg.sel .lgf{stroke-width:4px}
    .pin.lg .lgw{fill:var(--pp)}
    .pin.lg>span{align-self:start;display:flex;align-items:center;justify-content:center;height:var(--lb)}
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      .pin{min-width:30px;height:30px;border-radius:15px 15px 15px 2px}   /* larger tap target */
    }
```
Замінити на:
```js
      .pin{min-width:30px;height:30px;border-radius:15px 15px 15px 2px}   /* larger tap target */
      .pin.lg{--tip:8.16px;--lh:30px;--lb:27.1px}                         /* those 30 px for the logo: tip and body scale with it */
    }
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        if (glyph || mark) p.insertAdjacentHTML('beforeend', icon(glyph ? 'comment' : mark, glyph ? 12 : 14));
```
Замінити на:
```js
        const logo = !glyph && mark === 'agent';   // пін агента — силует логотипа з номером усередині (спека пінів 2.1)
        if (p.classList.contains('lg') !== logo) {
          /* Форма змінилась на піні, що вже стоїть (адресат прийшов пізніше, елемент узято з пулу): точка прив'язки інша —
             пін стає на неї одразу, без ковзання transform і без згасання фону бульбашки. */
          p.style.transition = 'none'; p.classList.toggle('lg', logo); void p.offsetWidth; p.style.transition = '';
        }
        if (logo) p.insertAdjacentHTML('beforeend', logoPinSVG(label));
        else if (glyph || mark) p.insertAdjacentHTML('beforeend', icon(glyph ? 'comment' : mark, glyph ? 12 : 14));
```

- [ ] **Крок 6: збірка.** Перезібрати з джерел цього дерева — не копіювати бандл з іншої гілки чи коміту. Потрібен `esbuild` 0.25.12 у `commenter/node_modules`; якщо його нема, `npm ci` у `commenter/` — це завантаження, спершу спитайте контролера.
  ```bash
  (cd commenter && npm run build) && git status --short && shasum -a 256 app/vendor/comment-layer.min.js
  ```
  → `app/vendor зібрано, штамп записано`; серед змін — ` M app/vendor/comment-layer.min.js` і ` M commenter/build-stamp.json` (поряд зі змінами кроків 1–5 і `?? commenter/src/logo-pin.js`); `shasum` → `f5fca87bf6260d43…`.

- [ ] **Крок 7: зелений.** Юніт-прогін → `# pass 4288`, `# fail 0` (разом із `commenter/test`: штамп бандла дорівнює джерелам).

- [ ] **Крок 8: коміт.**
  ```bash
  git add commenter/src/logo-pin.js commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/logo-pin.test.mjs tests/commenter-pin-palette.test.mjs tests/live/_flow-fixture.mjs tests/live/flow-comments.test.mjs tests/live/flow-2c-e2e.test.mjs tests/live/overview-comments.test.mjs tests/live/comments-team.test.mjs tests/live/commenter-host.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(commenter): пін агента — силует логотипа з номером, кінчик хвоста в точці коментаря; марка агента — логотип; живі тести знають кінчик" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- commenter/src/logo-pin.js commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/logo-pin.test.mjs tests/commenter-pin-palette.test.mjs tests/live/_flow-fixture.mjs tests/live/flow-comments.test.mjs tests/live/flow-2c-e2e.test.mjs tests/live/overview-comments.test.mjs tests/live/comments-team.test.mjs tests/live/commenter-host.test.mjs
  ```

- [ ] **Крок 9: свідок.** Повернути прив'язку кутом:
  ```bash
  perl -pi -e 's/transform-origin:var\(--tip\) 100%;/transform-origin:0 100%;/' commenter/src/comment-layer.js && node --test tests/commenter-pin-palette.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … пін агента (спека пінів 2.1) стоїть кінчиком хвоста в точці…`. Потім `git checkout -- commenter/src/comment-layer.js` → той самий файл зелений (бандл не перезбирати: його не чіпали).

  Другий свідок — зміна форми знову з переходом (пін їхав би до нової точки):
  ```bash
  perl -0pi -e "s/        if \(p\.classList\.contains\('lg'\) !== logo\) \{\n.*?\n.*?\n.*?\n        \}\n/        p.classList.toggle('lg', logo);\n/s" commenter/src/comment-layer.js && node --test tests/logo-pin.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … коментатор: пін агента — два шари силуету (кільце вибору, заливка); вікно папером — лише без номера`. Потім `git checkout -- commenter/src/comment-layer.js` → той самий файл зелений.

- [ ] **Крок 10: еталон коментатора.** `commenter-golden` з `DC_GOLDEN_WRITE=1`, потім:
  ```bash
  git status --short tests/fixtures/commenter-golden
  ```
  → рівно ` M` чотирьох файлів `1-init.html`, `2-panel.html`, `3-element-compose.html`, `4-multi.html`. Змінився лише `STYLE` піна (у еталонах пінів нема):
  ```bash
  git diff --numstat tests/fixtures/commenter-golden
  ```
  → чотири рядки `19	1	tests/fixtures/commenter-golden/<файл>.html`: додано коментар і правила `.pin.lg` та рядок телефона, змінено рядок коментаря піна («агентський (agent — силует логотипа, .lg)»). Потім `commenter-golden` без змінної → без падінь. Коміт:
  ```bash
  git add tests/fixtures/commenter-golden && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(commenter-golden): еталон — правила піна агента в STYLE" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/commenter-golden
  ```

- [ ] **Крок 11: живі завдання 3.** По одному: `commenter-host`, `overview-comments`, `comments-team`, `flow-comments`, `flow-2c-e2e` → без падінь. Повний перелік — у кроці 4.12, коли номер уже на місці.

---

## Завдання 4: номер піна агента й у каналі без команди

Рішення контролера 03.12 (варіант b): у каналі без команди (`local: true` — «Макет» і «Огляд» без командного каналу) пін агента теж несе номер, той самий, що його рядок в «Агенті» (`n` знімка = `_seqOf`, звідти `#n` і міні-пін рядка). Номер прив'язує пін до рядка. Досі коментатор у цьому каналі номер ховав: дві умови `this.appLocal ? '' :` і правило `.root.local .seq{display:none}` (картка й поповер). Після цього кроку пін агента без номера не буває, тож вікно `.lgw` у `logoPinSVG` і його правило недосяжні — їх прибрано.

**Файли:**
- Змінити: `tests/logo-pin.test.mjs`, `tests/commenter-pin-palette.test.mjs`, `tests/live/flow-comments.test.mjs`, `commenter/src/comment-layer.js`
- Перезібрати: `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`
- Перезняти: `tests/fixtures/commenter-golden/*.html`

- [ ] **Крок 1: юніт-тести.** У `tests/logo-pin.test.mjs`:

<!-- replace: tests/logo-pin.test.mjs -->
Знайти:
```js
test("коментатор: пін агента — два шари силуету (кільце вибору, заливка); вікно папером — лише без номера", () => {
```
Замінити на:
```js
test("коментатор: пін агента — два шари силуету (кільце вибору, заливка) і номер; вікна в піні нема", () => {
```

<!-- replace: tests/logo-pin.test.mjs -->
Знайти:
```js
  assert.equal(logoPinSVG(""), `<svg class="lgs" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path class="lgr" d="${d24}"/>`
    + `<path class="lgf" d="${d24}"/><path class="lgw" d="${logoPinPath(24, 24, LOGO_WINDOW)}"/></svg>`);
  assert.match(SRC, /const logo = !glyph && mark === 'agent';[^\n]*\n\s+if \(p\.classList\.contains\('lg'\) !== logo\) \{[\s\S]{0,400}?\n\s+p\.style\.transition = 'none'; p\.classList\.toggle\('lg', logo\); void p\.offsetWidth; p\.style\.transition = '';\n\s+\}\n\s+if \(logo\) p\.insertAdjacentHTML\('beforeend', logoPinSVG\(label\)\);/,
    "силует — лише в пін із маркою агента, не в кластер; клас lg знімається, коли марки нема; зміна форми — без ковзання (transform не анімується)");
});
```
Замінити на:
```js
  assert.equal(logoPinSVG("7"), `<svg class="lgs" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path class="lgr" d="${d24}"/>`
    + `<path class="lgf" d="${d24}"/></svg>`);
  assert.doesNotMatch(SRC, /lgw/, "номер у піна агента є завжди (і без команди), тож вікна логотипа в піні нема");
  assert.match(SRC, /const logo = !glyph && mark === 'agent';[^\n]*\n\s+if \(p\.classList\.contains\('lg'\) !== logo\) \{[\s\S]{0,400}?\n\s+p\.style\.transition = 'none'; p\.classList\.toggle\('lg', logo\); void p\.offsetWidth; p\.style\.transition = '';\n\s+\}\n\s+if \(logo\) p\.insertAdjacentHTML\('beforeend', logoPinSVG\(label\)\);/,
    "силует — лише в пін із маркою агента, не в кластер; клас lg знімається, коли марки нема; зміна форми — без ковзання (transform не анімується)");
});

test("коментатор: у каналі без команди пін агента теж з номером — тим самим, що й рядок «Агента» (рішення 03.12.2026)", () => {
  assert.doesNotMatch(SRC, /this\.appLocal \? '' :|this\.appLocal \|\| !c \? ''/, "номер не ховається в каналі без команди");
  assert.match(SRC, /this\._paintPin\(p, \{ label: String\(this\._seqOf\(c\)\), mark: this\._markOf\(c\), ids: \[c\.id\] \}\);/, "DOM-пін");
  assert.match(SRC, /: it\.cluster \? String\(it\.ids\.length\) : \(c \? String\(this\._seqOf\(c\)\) : ''\);/, "пін полотна");
  assert.match(SRC, /\{ n: this\._seqOf\(c\), scope: scope\(c\)/, "рядок «Агента» бере той самий номер зі знімка");
  assert.doesNotMatch(SRC, /\.root\.local \.seq\{display:none\}/, "номер картки й поповера коментатора теж видно");
});
```

У `tests/commenter-pin-palette.test.mjs` (вікна більше нема — перевірку перенесено в `logo-pin`):

<!-- replace: tests/commenter-pin-palette.test.mjs -->
Знайти:
```js
  assert.match(SRC, /\.pin\.lg\.ask \.lgf\{fill:var\(--pa\)\}/, "бурштин, коли агент чекає");
  assert.match(SRC, /\.pin\.lg \.lgw\{fill:var\(--pp\)\}/, "вікно логотипа — папір");
});
```
Замінити на:
```js
  assert.match(SRC, /\.pin\.lg\.ask \.lgf\{fill:var\(--pa\)\}/, "бурштин, коли агент чекає");
});
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `# pass 4287`, `# fail 2`:
  - `коментатор: пін агента — два шари силуету (кільце вибору, заливка) і номер; вікна в піні нема`;
  - `коментатор: у каналі без команди пін агента теж з номером — тим самим, що й рядок «Агента» (рішення 03.12.2026)`.

- [ ] **Крок 3: живий тест.** У `tests/live/flow-comments.test.mjs` — тест `10c` перед тестом `11`:

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  assert.match(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).innerText(), /Підписка/);
  assert.deepEqual(page.__errors, []);
```
Замінити на:
```js
  assert.match(await page.locator(`#agent-panel .ag-it.on[data-key="pin:${id}"]`).innerText(), /Підписка/);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* Рішення 03.12.2026 (спека пінів 2.6): у каналі без команди пін агента теж несе номер — той самий, що рядок «Агента» (`n` знімка
   коментатора = `_seqOf`). Дві поверхні: «Макет» (DOM-пін сторінки з `local: true` — тут номер досі ховався) і полотно «Флоу»
   (там номер уже був; перевірка тримає збіг). */
const LOCAL_PINS = `[...root.querySelectorAll(".pin.lg:not(.cluster):not(.off)")].map((p) => [String(p._ids), p.textContent, p.querySelectorAll(".lgw").length]).sort()`;

test("10c: канал без команди — пін агента з номером рядка «Агента»: на полотні «Флоу» і в «Макеті», вікна логотипа нема", async () => {
  resetComments();
  const page = await openFlow(FLOW, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат" }] });
  const ids = readLocalComments(page).map((c) => c.id).sort();
  await page.locator('[data-layer-ref="b"]').first().click();
  await settleFlow(page);
  await zoomTo(page, 1);
  await settleFlow(page);
  await page.waitForFunction(() => document.querySelector("#flow-root [data-comment-layer]")?.shadowRoot?.querySelectorAll(".pin.lg:not(.cluster):not(.off)").length === 2);
  const flowPins = await page.evaluate(`(() => { const root = document.querySelector("#flow-root [data-comment-layer]").shadowRoot; return ${LOCAL_PINS}; })()`);
  await page.locator(PIN).first().click();
  await agentOpen(page);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"] .ds-bubble__n').length === 2);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]')]
    .map((r) => [r.dataset.key.replace(/^pin:/, ""), r.querySelector(".ds-bubble__n").textContent]).sort());
  assert.deepEqual(rows.map(([id]) => id), ids, "у «Агенті» — обидва піни");
  assert.deepEqual(rows.map(([, n]) => n).sort(), ["1", "2"]);
  assert.deepEqual(flowPins, rows.map(([id, n]) => [id, n, 0]), "«Флоу»: номер піна = номер рядка «Агента»");
  await page.locator(MODE("layout")).click();
  await page.goto(`${page.url().split("#")[0]}#it=it1&p=poshuk`);
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("[data-comment-layer]")?.shadowRoot
    ?.querySelectorAll(".pin.lg:not(.cluster):not(.off)").length === 2, null, { timeout: 20000 });
  const layoutPins = await page.evaluate(`(() => { const root = document.getElementById("frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot; return ${LOCAL_PINS}; })()`);
  assert.deepEqual(layoutPins, rows.map(([id, n]) => [id, n, 0]), "«Макет»: номер піна = номер рядка «Агента»");
  assert.deepEqual(page.__errors, []);
```

- [ ] **Крок 4: червоний живий** (бандл ще старий; лише новий тест, під замком, як у «Спільних правилах»):
  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done && L=1; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test --test-name-pattern "10c" tests/live/flow-comments.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock; echo "rc=$rc"
  ```
  → `# fail 1`, повідомлення `«Макет»: номер піна = номер рядка «Агента»`: у DOM-піна «Макета» підпис порожній і є вікно (`'', 1` замість `'1', 0`). Перевірка «Флоу» проходить — шар полотна «Флоу» не в режимі `local`, номер там уже був.

- [ ] **Крок 5: код.** У `commenter/src/comment-layer.js`:

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
  /* Пін агента — силует логотипа (спека пінів 2.1): номер у тілі, ширина під номер (logoPinWidth: 24, 30, 36), без номера — логотип
     із вікном рамки (.lgw, папір поверх силуету: крізь діру світила б тінь). Під ним два шари одного контуру: кільце вибору (.lgr,
     видно лише в .sel) і заливка (.lgf) з кільцем паперу знизу (paint-order) — тон і стани дає CSS (.pin.lg). Висота 24 — як у
     бульбашки; на телефоні CSS масштабує висоту, ширина йде за нею. */
  function logoPinSVG(label) {
    const w = logoPinWidth(label, 24), d = logoPinPath(w, 24);
    return '<svg class="lgs" width="' + w + '" height="24" viewBox="0 0 ' + w + ' 24" aria-hidden="true">'
      + '<path class="lgr" d="' + d + '"/><path class="lgf" d="' + d + '"/>'
      + (label ? '' : '<path class="lgw" d="' + logoPinPath(24, 24, LOGO_WINDOW) + '"/>') + '</svg>';
```
Замінити на:
```js
  /* Пін агента — силует логотипа (спека пінів 2.1): номер у тілі (є завжди, і в каналі без команди), ширина під номер
     (logoPinWidth: 24, 30, 36). Під ним два шари одного контуру: кільце вибору (.lgr, видно лише в .sel) і заливка (.lgf) з кільцем
     паперу знизу (paint-order) — тон і стани дає CSS (.pin.lg). Висота 24 — як у бульбашки; на телефоні CSS масштабує висоту,
     ширина йде за нею. */
  function logoPinSVG(label) {
    const w = logoPinWidth(label, 24), d = logoPinPath(w, 24);
    return '<svg class="lgs" width="' + w + '" height="24" viewBox="0 0 ' + w + ' 24" aria-hidden="true">'
      + '<path class="lgr" d="' + d + '"/><path class="lgf" d="' + d + '"/></svg>';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    .pin.lg.sel .lgf{stroke-width:4px}
    .pin.lg .lgw{fill:var(--pp)}
    .pin.lg>span{align-self:start;display:flex;align-items:center;justify-content:center;height:var(--lb)}
```
Замінити на:
```js
    .pin.lg.sel .lgf{stroke-width:4px}
    .pin.lg>span{align-self:start;display:flex;align-items:center;justify-content:center;height:var(--lb)}
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    .root.canvas .panel,.root.canvas .compose{cursor:auto;user-select:text;-webkit-user-select:text}
    .root.local .seq{display:none}
    .modes{position:fixed;left:50%;bottom:4px;transform:translateX(-50%);opacity:0;pointer-events:none;
```
Замінити на:
```js
    .root.canvas .panel,.root.canvas .compose{cursor:auto;user-select:text;-webkit-user-select:text}
    .modes{position:fixed;left:50%;bottom:4px;transform:translateX(-50%);opacity:0;pointer-events:none;
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      this.appLocal = !!opts.local;   // «Локальні · мені» — інший колір піна, без номера
```
Замінити на:
```js
      this.appLocal = !!opts.local;   // «Локальні · мені»: канал без команди — усі піни агента (силует логотипа з номером)
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        this._paintPin(p, { label: this.appLocal ? '' : String(this._seqOf(c)), mark: this._markOf(c), ids: [c.id] });
```
Замінити на:
```js
        this._paintPin(p, { label: String(this._seqOf(c)), mark: this._markOf(c), ids: [c.id] });
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
          : it.cluster ? String(it.ids.length) : (this.appLocal || !c ? '' : String(this._seqOf(c)));
```
Замінити на:
```js
          : it.cluster ? String(it.ids.length) : (c ? String(this._seqOf(c)) : '');
```

- [ ] **Крок 6: збірка.**
  ```bash
  (cd commenter && npm run build) && git status --short && shasum -a 256 app/vendor/comment-layer.min.js
  ```
  → `app/vendor зібрано, штамп записано`; серед змін — ` M app/vendor/comment-layer.min.js`, ` M commenter/build-stamp.json`, ` M commenter/src/comment-layer.js` і три тестові файли кроків 1 і 3; `shasum` → `195514511a0e5c27…`.

- [ ] **Крок 7: зелений.** Юніт-прогін → `# pass 4289`, `# fail 0`.

- [ ] **Крок 8: зелений живий.** `flow-comments` цілком (живий рядок «Спільних правил») → без падінь.

- [ ] **Крок 9: коміт.**
  ```bash
  git add commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/logo-pin.test.mjs tests/commenter-pin-palette.test.mjs tests/live/flow-comments.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(commenter): номер піна агента й у каналі без команди — той самий, що в рядку «Агента»; вікно логотипа в піні прибрано (рішення контролера 03.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json tests/logo-pin.test.mjs tests/commenter-pin-palette.test.mjs tests/live/flow-comments.test.mjs
  ```

- [ ] **Крок 10: свідок.** Сховати номер у DOM-піні знову:
  ```bash
  perl -pi -e "s/\{ label: String\(this\._seqOf\(c\)\), mark/{ label: this.appLocal ? '' : String(this._seqOf(c)), mark/" commenter/src/comment-layer.js && node --test tests/logo-pin.test.mjs 2>&1 | grep -E '^# fail|^not ok'
  ```
  → `# fail 1`, `not ok … коментатор: у каналі без команди пін агента теж з номером…`. Потім `git checkout -- commenter/src/comment-layer.js` → той самий файл зелений (бандл не перезбирати).

- [ ] **Крок 11: еталон коментатора.** `commenter-golden` з `DC_GOLDEN_WRITE=1`, потім:
  ```bash
  git diff --numstat tests/fixtures/commenter-golden
  ```
  → чотири рядки `0	2	tests/fixtures/commenter-golden/<файл>.html`: зі `STYLE` зникли два правила — `.pin.lg .lgw{fill:var(--pp)}` і `.root.local .seq{display:none}`. Потім `commenter-golden` без змінної → без падінь. Коміт:
  ```bash
  git add tests/fixtures/commenter-golden && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(commenter-golden): еталон — без вікна піна й без сховку номера в каналі без команди" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/commenter-golden
  ```

- [ ] **Крок 12: живі — повний перелік.** `grep` по всіх `tests/live` за селекторами піна, помічниками точки, рядками панелей і бандлом коментатора (32 файли):
  ```bash
  grep -lE '\.pin\b|pinPoint|pinCenter|pinsOf|cagent|\.lgf|\.lg\b|ds-bubble|ag-ic--bubble|comment-layer\.min|commenter-golden|_ds-ref|bubbleHTML|commentHTML|ag-ic|ag-it|cmt-row|CASES|ds\.html' tests/live/*.test.mjs
  ```
  По одному кожен файл зі списку → без падінь. `ds-ref`, `commenter-golden` і `flow-comments` уже пройдені в кроках 2.7, 4.11 і 4.8 — їх можна пропустити.

---

## Завдання 5: `ICONS.md` — пін агента й марка-логотип

**Файли:**
- Змінити: `ICONS.md`, `bin/icons-set.mjs` (лише коментар)

- [ ] **Крок 1: текст.** У `ICONS.md`:

<!-- replace: ICONS.md -->
Знайти:
```
- **Signature.** The comment is the pin's bubble: round, with the bottom-left corner sharp (radius 0.75 there, 5 elsewhere). The glyph and the pin on the page are one shape.
```
Замінити на:
```
- **Signature.** The comment is the pin's bubble: round, with the bottom-left corner sharp (radius 0.75 there, 5 elsewhere). The glyph and the team pin on the page are one shape. The agent's pin is not this bubble: it is the Deai logo's silhouette (see Decisions).
```

<!-- replace: ICONS.md -->
Знайти:
```
- **Marks are not icons.** The Figma logo keeps its official drawing. The commenter's agent mark (frame, eye, hand) keeps its own drawing on a grid of 24. The set's `agent` is the shell's icon for the agent panel.
```
Замінити на:
```
- **Marks are not icons.** The Figma logo keeps its official drawing. The commenter's agent mark is the Deai logo itself: the outline and the frame's window from `app/logo.js`, filled, on its grid of 283. The commenter keeps a copy in `commenter/src/logo-pin.js`, and `tests/logo-pin.test.mjs` checks the copy against `app/logo.js`. The set's `agent` is the shell's icon for the agent panel.
- **The agent's pin is the logo's silhouette, not an icon in a bubble (owner, 03.12.2026).** Every "icon inside a round pin" option was rejected, the earlier frame-eye-hand mark included.
  - Shape: the number sits inside the logo outline. Every agent pin on the page has a number, in channels with no team too, and it matches the pin's row in the Agent panel. The logo with its window filled in paper is only for a DS bubble with no number (an Agent row without a pin number).
  - Size: height 24 (30 on a phone). Width 24, plus a quarter of the height for each extra digit; only the right half stretches.
  - Anchor: the tail tip (76.98 of 283 from the left, at the bottom) stands on the comment point.
  - Rings: paper 1.5 outside the fill. When selected, paper 2 plus a ring in the pin's tone.
  - Elsewhere: the DS bubble draws the same shape at 20 (`bubbleHTML({ agent: true })`). In the pin form's header, the mark is the logo at 16.
  - Team pins keep the round bubble.
```

У `bin/icons-set.mjs`:

<!-- replace: bin/icons-set.mjs -->
Знайти:
```js
/** Імена коментатора → обʼєкт набору. Марка агента (`agent`) — не іконка: лишається в `comment-layer.js`. */
```
Замінити на:
```js
/** Імена коментатора → обʼєкт набору. Марка агента (`agent`) — не іконка: це логотип Deai (`comment-layer.js`, копія контуру — `logo-pin.js`). */
```

- [ ] **Крок 2: зелений.** Юніт-прогін → `# pass 4289`, `# fail 0` (`icons-set` звіряє генератор із файлами: коментар генератора в них не потрапляє).

- [ ] **Крок 3: коміт.**
  ```bash
  git add ICONS.md bin/icons-set.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs(icons): пін агента — силует логотипа; марка агента — сам логотип (рішення власника 03.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ICONS.md bin/icons-set.mjs
  ```

---

## Звіт виконавця

- SHA кожного коміту; числа юніт-прогону кожного кроку «червоний» / «зелений» і свідків.
- Перелік живих файлів кроків 2.8, 3.11, 4.8 і 4.12 з результатом кожного.
- `git diff --stat 4357e4b..HEAD` — лише файли з карти й таблиці погодження.

## Поза планом

- **Рух у рядку «Агента».** Марка в міні-піні «у роботі» рухалась; силует не рухається, і заміни (пульсу тощо) не буде — рішення контролера 03.12. Острівець лишає живу марку, стан каже текст рядка.
- Підпис піна зі станом (`aria-label`) і `aria-pressed` — як і в спеці пінів, окремим кроком.
