# Visual v2 — піни коментарів, план A: бульбашка номера й поле відповіді (дизайн-система)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** дизайн-системна частина рішення власника 01.12.2026 про піни (спека `docs/superpowers/specs/2026-12-01-comment-pins-design.md`, розділ 3): номер картки коментаря стає бульбашкою тієї ж форми, що пін коментатора, і з'являється поле відповіді — 32 px, на фокусі три рядки, кнопки 28 px у полі. План B (вигляд піна в коментаторі, панелі застосунку) бере ці будівники; тут — жодного файлу застосунку.

**Архітектура:** два нові будівники за звичаєм ДС — чисті функції HTML без власного тексту й контролер делегацією: `ds-bubble.js` (`bubbleHTML`, тони `paper` / `ink` / `ask` / `done`, марка агента) і `ds-reply.js` (`replyFieldHTML`, `attachReplyField`, `growReply`, `clearReply`, `replyKey`). Колір піна не залежить від теми й простору — два нові сталі токени `--ds-pin-paper`, `--ds-pin-ink`; бурштин «чекає відповіді» — наявний `--ds-warn`. Рух — у правилах М: чорнило бульбашки лежить окремим шаром і гасне `opacity` разом із шаром «нове» картки (картка `comment-new`); відкриття поля — `min-height` і `grid-template-rows` за крок 2 × `--ds-move`, названим винятком М5 (картка `reply-open`).

**Стек:** ES-модулі без збирача, CSS (`oklch`, `color-mix`, `calc`), `node --test`, Playwright (chromium).

**Передумова:** нова гілка від `feat/visual-v2-int` з уже влитою палітрою (`feat/visual-v2-palette`, `17714a8`). Перевірка: `git diff --stat 17714a8 HEAD -- app/tokens.css app/ds.css app/ds.html app/ds-gallery.js app/ds-comment.js tests/_ds-css.mjs tests/ds-css.test.mjs tests/ds-gallery.test.mjs tests/ds-comment.test.mjs tests/ds-tokens.test.mjs tests/live/ds-gallery.test.mjs tests/live/ds-motion.test.mjs tests/live/ds-ref.test.mjs` порожній. Якщо ні — блоки «Знайти» все одно мусять знайтися рівно раз (правило нижче), а числа тестів можуть відрізнятися: звіряйте «падінь немає». На `17714a8`: `node --test tests/ds-*.test.mjs` → `# pass 109`, `# fail 0`.

---

## Спільні правила

- **Гілка** — нова гілка від `feat/visual-v2-int` (передумова вище). План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  У `feat/visual-v2-int` гілку вливає сесія-контролер Флоу.
- **Чиї файли.** Усі файли плану — дизайн-системи (сесія Visual v2): `app/tokens.css`, `app/ds.css`, `app/ds.html`, `app/ds-*.js`, тести ДС. Правити лише файли з карти нижче; жодної правки `app/app.js`, `app/styles.css`, `app/index.html`, `app/i18n.js`, `app/island.js`, `app/shell-palette.js`, `app/comments-view.js`, `app/flow-edits-view.js`, `app/agent-mark.js` (лише його API), коментатора, `app/serve.py`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз. «Створити» — новий файл рівно з блоку.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Порядок живих:** `ds-ref` — лише в завданні 5: після завдання 2 еталон червоний за задумом (у вітрині нові розділи, знімки ще старі).
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською, тексти вітрини англійською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Що міняється

### Токени (`app/tokens.css`)

| Токен | Значення | Навіщо |
|---|---|---|
| `--ds-pin-paper` (новий) | `oklch(.995 0 0)` | папір піна й бульбашки; сталий — пін лежить на чужій сторінці |
| `--ds-pin-ink` (новий) | `oklch(.21 0 0)` | чорнило: номер на папері, тло нового й агентського |
| `--ds-warn` | без змін | бурштин «агент чекає відповіді» |
| `--ds-pin` | без змін, новий коментар | фіолетовий лишається в даних адресата «AI»; пін і номер картки його більше не беруть (спека пінів, «Поза межами») |

### Бульбашка (`app/ds-bubble.js`, `ds.css`)

`bubbleHTML({ n = null, tone = "paper", markHTML = "", attrs = "" })` → `<span class="ds-bubble[ ds-bubble--ink|--ask|--done]">[<span class="ds-bubble__mark" aria-hidden="true">марка</span>][<span class="ds-bubble__n">n</span>]</span>`. Номер — ціле ≥ 1; без номера й без марки — помилка; тон — лише з `BUBBLE_TONES`.

| Тон | Тло | Текст | Ореол |
|---|---|---|---|
| `paper` | `--ds-pin-paper` | `--ds-pin-ink` | внутрішня межа: чорнило 10 % |
| `ink` | шар `::before` `--ds-pin-ink` (`opacity` 1) | `--ds-pin-paper` | кільце 1,5 px паперу на шарі |
| `ask` | `--ds-warn` | `--ds-pin-ink` | кільце 1,5 px паперу |
| `done` | немає | `--ds-fg-3` | внутрішня межа `--ds-line-2` |

Форма: 20 × ≥20, `border-radius: full full full 2px` (гострий нижній лівий кут, як у піна), поля 3 px, марка 14 px через 2 px від номера, шрифт `fs-1` / `fw-3`, табличні цифри. Знято `ds-bubble--ink` — шар чорнила гасне `opacity` за крок 4 `ease-out` (поставлено — одразу), а колір цифр міняється одразу: ті самі правила, що в шару «нове» картки.

### Картка коментаря (`app/ds-comment.js`, `ds.css`)

| Було | Стало |
|---|---|
| `<span class="ds-cmt__n">3</span>` — фіолетовий кружок `--ds-pin`, вирішена — `--ds-fg-4` | `bubbleHTML`: вирішена — `done`; агент чекає (`ask` + `askLabel`) — `ask` і бейдж `warn` `data-ds-ask` (гучніший за «нове»); нова або агентська (`markHTML`) — `ink`; інакше `paper` |
| `markCommentSeen` знімає бейдж і `data-new` | ще й знімає `ds-bubble--ink` з номера — якщо в бульбашці нема марки (номер агентської картки лишається чорнилом, як її пін) |
| `.ds-cmt{--_n:20px}`, `.ds-cmt__n{…}`, `.ds-cmt--resolved .ds-cmt__n{…}` | прибрано |

### Поле відповіді (`app/ds-reply.js`, `ds.css`)

- `replyFieldHTML({ id, value, placeholder, sendLabel, cancelLabel, keys, hint, open, attrs })` — коробка `.ds-reply[data-reply-for]` (`bg-sunken`, межа `line-1`; ховер — `line-2`; фокус — кільце `--ds-focus`, як у поля), `textarea.ds-reply__ta` (`aria-label` = `placeholder`), підвал `.ds-reply__foot > .ds-reply__clip > .ds-reply__bar`: підказка (`kbdHTML(keys)` + `hint`), «Скасувати» (`ghost`, `sm`), «Надіслати» (`primary`, `sm`, вимкнена без тексту). Чернетка (`value` не з самих пробілів) або `open` — `data-open`, інакше підвал `inert`.
- Розміри — від токенів: поле `--_pad-y = (--ds-ctl − --ds-lh-3) / 2` (7), спокій — рядок + 2 поля (32), відкрите — 3 рядки (68), межа — 8 рядків (158), далі `data-scroll` і прокрутка.
- `attachReplyField(root, { onSend, onCancel, onDraft, enterSends })` — делегація на `root`: фокус відкриває; набір — `growReply`, «Надіслати» вмикається, `onDraft(id, text)`; ⌘↵ / Ctrl+↵ (з `enterSends` — і Enter без Shift та Alt; під час IME — нічого) — `onSend(id, обрізаний текст, field)`, поле очищає викликач (`clearReply`); «Скасувати» — очищає, закриває, `onCancel(id, field)`; Esc у порожньому полі — те саме, з текстом — лише знімає фокус (чернетка лишається), далі Esc не йде; фокус пішов із порожнього — закривається. Повертає `{ destroy() }`.
- `replyKey(e, { enterSends })` — чиста функція клавіш (`"send"`, `"esc"`, `null`): її стереже юніт.
- Рух: `min-height` поля й `grid-template-rows` підвалу (`0fr` → `1fr` через `--_rows`) за `calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)`; під «менше руху» `--ds-move` = 0 — стрибок. Обидві властивості — названі винятки М5 у `tests/_ds-css.mjs` (`.ds-reply__ta`, `.ds-reply__foot`).

### Вітрина (`app/ds-gallery.js`, `app/ds.html`)

| Розділ | Випадки |
|---|---|
| Bubble | `tone` × 4, `mark` (`ink`, `ask`), `mark-only`, `wide` (12) — марка статична (`agentMark("idle", 14)`) |
| Comment | ще `agent` (`open` — чорнило з маркою; `ask` — бурштин і бейдж «Needs your answer») |
| Reply | `field` (`rest`, `hover`, `focus`), `draft`, `long` (10 рядків → вісім і прокрутка), `enter` (агентові: клавіша ↵) |
| Motion | `comment-new` — нова примітка (гасне й чорнило номера); нова картка `reply-open` з живим екземпляром: команді (⌘↵) і агентові (`enterSends`), журнал — `data-g-log` |

## Карта файлів

| Файл | Завдання |
|---|---|
| `app/tokens.css`, `tests/ds-tokens.test.mjs` | 1 (і коментар `--ds-pin` у 3) |
| `app/ds-bubble.js` (новий), `tests/ds-bubble.test.mjs` (новий), `app/ds.css`, `app/ds-gallery.js`, `tests/ds-gallery.test.mjs` | 2 |
| `app/ds-comment.js`, `tests/ds-comment.test.mjs`, `tests/live/ds-motion.test.mjs`, `app/ds.css`, `app/ds-gallery.js`, `tests/ds-gallery.test.mjs` | 3 |
| `app/ds-reply.js` (новий), `tests/ds-reply.test.mjs` (новий), `tests/_ds-css.mjs`, `tests/ds-css.test.mjs`, `app/ds.css`, `app/ds.html`, `app/ds-gallery.js`, `tests/ds-gallery.test.mjs`, `tests/live/ds-motion.test.mjs`, `tests/live/ds-gallery.test.mjs` | 4 |
| `tests/_ds-ref/*` | 5 |

Нових живих файлів нема — нових портів теж.

---

## Завдання 1: токени паперу й чорнила піна

**Файли:**
- Змінити: `tests/ds-tokens.test.mjs`, `app/tokens.css`

- [ ] **Крок 0: передумова.** `node --test tests/ds-tokens.test.mjs` → `# pass 17`.

- [ ] **Крок 1: тест токенів.** У `tests/ds-tokens.test.mjs`:

<!-- replace: tests/ds-tokens.test.mjs -->
Знайти:
```js

test("шрифт: @font-face веде на локальний InterVariable.woff2 (woff2), поруч — ліцензія OFL", () => {
```
Замінити на:
```js

test("папір і чорнило піна (спека пінів 2.2): сталі, ахроматичні; чорнило читається на папері й на бурштині «чекає відповіді»", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  assert.equal(root.get("--ds-pin-paper"), "oklch(.995 0 0)");
  assert.equal(root.get("--ds-pin-ink"), "oklch(.21 0 0)");
  for (const space of SPACES) {
    const t = dsTheme(TOKENS, { space, contrast: 1 });
    assert.deepEqual(pairs(t, ["--ds-pin-ink"], ["--ds-pin-paper"], 15), [], `простір ${space}`);
    assert.deepEqual(pairs(t, ["--ds-pin-ink"], ["--ds-warn"], 7), [], `простір ${space}`);
  }
});

test("шрифт: @font-face веде на локальний InterVariable.woff2 (woff2), поруч — ліцензія OFL", () => {
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-tokens.test.mjs` → `# fail 1`: «папір і чорнило піна (спека пінів 2.2): …» — токенів ще нема (`undefined`).

- [ ] **Крок 3: токени.** У `app/tokens.css`:

<!-- replace: app/tokens.css -->
Знайти:
```css
  --ds-pin:#7c6cf0;   /* лише піни коментарів; дорівнює LOCAL_PIN_COLOR з app.js (спека 4.5, охоронець) */
  --ds-pick:oklch(.64 .17 255);  /* лише виділення елемента на полотні */
```
Замінити на:
```css
  --ds-pin:#7c6cf0;   /* лише піни коментарів; дорівнює LOCAL_PIN_COLOR з app.js (спека 4.5, охоронець) */
  --ds-pin-paper:oklch(.995 0 0);--ds-pin-ink:oklch(.21 0 0);   /* пін коментаря й бульбашка номера: колір не від теми — пін лежить на чужій сторінці (спека пінів 2.2) */
  --ds-pick:oklch(.64 .17 255);  /* лише виділення елемента на полотні */
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-tokens.test.mjs` → `# pass 18`; `node --test tests/ds-*.test.mjs` → `# pass 110`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add app/tokens.css tests/ds-tokens.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): папір і чорнило піна — --ds-pin-paper, --ds-pin-ink: сталі, ахроматичні; чорнило на папері ≥ 15:1, на бурштині «чекає відповіді» ≥ 7:1 (спека пінів 2.2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/tokens.css tests/ds-tokens.test.mjs
  ```

- [ ] **Крок 6: свідок.** Чорнило світлішає:
  ```bash
  sed -i '' 's/--ds-pin-ink:oklch(.21 0 0)/--ds-pin-ink:oklch(.5 0 0)/' app/tokens.css && node --test tests/ds-tokens.test.mjs; git checkout -- app/tokens.css
  ```
  → `# fail 1` — той самий тест «папір і чорнило піна…»: чорнило на бурштині нижче 7:1. Після `checkout` → `# pass 18`.

---

## Завдання 2: бульбашка

**Файли:**
- Створити: `tests/ds-bubble.test.mjs`, `app/ds-bubble.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds.css`, `app/ds-gallery.js`

- [ ] **Крок 1: тест бульбашки.** Створити `tests/ds-bubble.test.mjs`:

<!-- file: tests/ds-bubble.test.mjs -->
```js
/* Бульбашка (спека пінів 3.1): форма піна коментатора, 20 px — номер картки й іконка рядка агента. Тон — лише з
   `BUBBLE_TONES`; номер — ціле ≥ 1; марка — довірена розмітка викликача, для читача екрана схована; без номера й без
   марки бульбашки нема. Клас — `ds-bubble`, не `pin`: пінів дизайн-система не малює (принцип 6). */
import assert from "node:assert/strict";
import test from "node:test";
import { bubbleHTML, BUBBLE_TONES } from "../app/ds-bubble.js";
import { textOf } from "./_ds-html.mjs";

test("тони — папір, чорнило, бурштин «чекає відповіді», готово; папір — без модифікатора", () => {
  assert.deepEqual(BUBBLE_TONES, ["paper", "ink", "ask", "done"]);
  assert.equal(bubbleHTML({ n: 3 }), '<span class="ds-bubble"><span class="ds-bubble__n">3</span></span>');
  for (const tone of ["ink", "ask", "done"]) {
    assert.equal(bubbleHTML({ n: 12, tone }), `<span class="ds-bubble ds-bubble--${tone}"><span class="ds-bubble__n">12</span></span>`);
  }
  assert.throws(() => bubbleHTML({ n: 1, tone: "violet" }), /tone/);
});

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
});
```

- [ ] **Крок 2: повнота вітрини.** У `tests/ds-gallery.test.mjs`:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
import { TONES } from "../app/ds-tag.js";
```
Замінити на:
```js
import { TONES } from "../app/ds-tag.js";
import { BUBBLE_TONES } from "../app/ds-bubble.js";
```

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
};
```
Замінити на:
```js
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
  bubbleHTML: "bubble",
};
```

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js

test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями", () => {
```
Замінити на:
```js

test("бульбашка (спека пінів 3.1): кожен тон, марка з номером і без, дві цифри", () => {
  for (const tone of BUBBLE_TONES) assert.ok(has("bubble", "tone", tone), `bubble ${tone}`);
  for (const s of ["ink", "ask"]) assert.ok(has("bubble", "mark", s), `bubble mark ${s}`);
  for (const v of ["mark-only", "wide"]) assert.ok(has("bubble", v), `bubble ${v}`);
});

test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями", () => {
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-bubble.test.mjs tests/ds-gallery.test.mjs` → `# fail 2`: обидва файли не вантажаться — `Cannot find module '…/app/ds-bubble.js'`.

- [ ] **Крок 4: будівник.** Створити `app/ds-bubble.js`:

<!-- file: app/ds-bubble.js -->
```js
/**
 * Бульбашка дизайн-системи Visual v2 (спека пінів, 3.1): та сама форма, що пін коментатора, — гострий нижній лівий кут,
 * 20 px. Це номер у картці коментаря й іконка рядка агента, а не пін на сторінці: пінів дизайн-система не малює
 * (принцип 6), тому й клас — `ds-bubble`. Тон каже, скільки уваги просить коментар: `paper` — прочитано, `ink` — нове
 * або агент у роботі, `ask` — агент чекає твоєї відповіді, `done` — готово або вирішено. Тон завжди дублюється текстом
 * поруч (М11): бейджем «нове», міткою «вирішено», бейджем «потрібна відповідь».
 *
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
    + "</span>";
}
```

- [ ] **Крок 5: будівник зелений, вітрина ще ні.** `node --test tests/ds-bubble.test.mjs` → `# pass 3`; `node --test tests/ds-gallery.test.mjs` → `# pass 16`, `# fail 2`: «кожен будівник з app/ds-*.js має компонент у вітрині» і «бульбашка (спека пінів 3.1): …».

- [ ] **Крок 6: стилі.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css

/* ───── Картка коментаря (5.4: шар «нове» гасне повільно; вирішити — flipKeyed; відповідь — rise) ───── */
```
Замінити на:
```css

/* ───── Бульбашка: номер картки й іконка рядка — форма піна коментатора (спека пінів 3.1; чорнило гасне повільно) ───── */
.ds-bubble{--_s:20px;--_pad:3px;--_halo:1.5px;--_edge:10%;position:relative;box-sizing:border-box;display:inline-flex;align-items:center;
  justify-content:center;gap:var(--ds-g-1);flex:none;min-width:var(--_s);height:var(--_s);padding:0 var(--_pad);
  border-radius:var(--ds-r-full) var(--ds-r-full) var(--ds-r-full) 2px;background:var(--ds-pin-paper);color:var(--ds-pin-ink);
  box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-pin-ink) var(--_edge),transparent);
  font-family:var(--ds-font);font-size:var(--ds-fs-1);line-height:var(--ds-lh-1);font-weight:var(--ds-fw-3);font-variant-numeric:tabular-nums}
.ds-bubble::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--ds-pin-ink);box-shadow:0 0 0 var(--_halo) var(--ds-pin-paper);
  opacity:0;pointer-events:none;transition:opacity var(--ds-d-4) var(--ds-ease-out)}
.ds-bubble__n{position:relative}
.ds-bubble__mark{position:relative;display:inline-flex}
.ds-bubble__mark .am{display:block}
.ds-bubble--ink{color:var(--ds-pin-paper)}
.ds-bubble--ink::before{opacity:1;transition:none}
.ds-bubble--ask{background:var(--ds-warn);box-shadow:0 0 0 var(--_halo) var(--ds-pin-paper)}
.ds-bubble--done{background:none;color:var(--ds-fg-3);box-shadow:inset 0 0 0 1px var(--ds-line-2)}

/* ───── Картка коментаря (5.4: шар «нове» гасне повільно; вирішити — flipKeyed; відповідь — rise) ───── */
```

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { mountMarks } from "./agent-mark.js";
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
```
Замінити на:
```js
import { agentMark, mountMarks } from "./agent-mark.js";
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
import { bubbleHTML, BUBBLE_TONES } from "./ds-bubble.js";
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js

const CMT = { id: "g1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky on scroll." };
```
Замінити на:
```js

/** Марка агента в бульбашці — статична поза спокою: на сторінці пін агента не «працює» (спека пінів 1, п. 3). */
const MARK = () => agentMark("idle", 14);
function bubbleCases() {
  return [
    ...BUBBLE_TONES.map((tone) => ({ component: "bubble", variant: "tone", state: tone, html: bubbleHTML({ n: 3, tone }) })),
    ...["ink", "ask"].map((tone) => ({ component: "bubble", variant: "mark", state: tone, html: bubbleHTML({ n: 4, tone, markHTML: MARK() }) })),
    { component: "bubble", variant: "mark-only", state: "ink", html: bubbleHTML({ tone: "ink", markHTML: MARK() }) },
    { component: "bubble", variant: "wide", state: "paper", html: bubbleHTML({ n: 12 }) },
  ];
}

const CMT = { id: "g1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky on scroll." };
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...commentCases()]);
```
Замінити на:
```js
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...commentCases()]);
```

- [ ] **Крок 8: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 114`, `# fail 0`.

- [ ] **Крок 9: коміт.**
  ```bash
  git add app/ds-bubble.js tests/ds-bubble.test.mjs app/ds.css app/ds-gallery.js tests/ds-gallery.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): бульбашка — форма піна коментатора, 20 px: тони папір, чорнило, бурштин «чекає відповіді», готово; марка агента перед номером; чорнило — шаром, гасне повільно (спека пінів 3.1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-bubble.js tests/ds-bubble.test.mjs app/ds.css app/ds-gallery.js tests/ds-gallery.test.mjs
  ```

- [ ] **Крок 10: свідок.** Номер без правила:
  ```bash
  sed -i '' '/^\.ds-bubble__n{position:relative}$/d' app/ds.css && node --test tests/ds-vocab.test.mjs; git checkout -- app/ds.css
  ```
  → `# fail 1`: «кожен клас, який малюють будівники, має правило в ds.css» (`ds-bubble__n`). Після `checkout` → `node --test tests/ds-vocab.test.mjs` без падінь.

---

## Завдання 3: номер картки — бульбашка

**Файли:**
- Змінити: `tests/ds-comment.test.mjs`, `tests/ds-gallery.test.mjs`, `app/ds-comment.js`, `app/ds.css`, `app/tokens.css`, `app/ds-gallery.js`, `tests/live/ds-motion.test.mjs`

- [ ] **Крок 1: тест картки.** У `tests/ds-comment.test.mjs`:

<!-- replace: tests/ds-comment.test.mjs -->
Знайти:
```js
/* Картка коментаря (спека компонентів, 3.2): номер, автор, час, текст — від викликача й екрановані; нова й вирішена —
   ще й бейджем і міткою з підписом (М11); ключ FLIP для «вирішити» (5.5); відповіді — список; дії — довірена розмітка. */
```
Замінити на:
```js
/* Картка коментаря (спека компонентів, 3.2; спека пінів 3.2): номер — бульбашка піна, автор, час, текст — від викликача й
   екрановані; нова, вирішена й «агент чекає» — ще й бейджем або міткою з підписом (М11); ключ FLIP для «вирішити» (5.5);
   відповіді — список; дії — довірена розмітка. */
```

<!-- replace: tests/ds-comment.test.mjs -->
Знайти:
```js
    '<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-act="cmt"><header class="ds-cmt__head"><span class="ds-cmt__n">3</span>'
    + '<span class="ds-cmt__who">Anna</span><span class="ds-cmt__when">12:04</span></header><p class="ds-cmt__text">Make the header sticky.</p></article>');
```
Замінити на:
```js
    '<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-act="cmt"><header class="ds-cmt__head">'
    + '<span class="ds-bubble"><span class="ds-bubble__n">3</span></span><span class="ds-cmt__who">Anna</span><span class="ds-cmt__when">12:04</span></header><p class="ds-cmt__text">Make the header sticky.</p></article>');
```

<!-- replace: tests/ds-comment.test.mjs -->
Знайти:
```js
  assert.throws(() => commentHTML({ ...C, resolved: true }), /resolvedLabel/);
});
```
Замінити на:
```js
  assert.throws(() => commentHTML({ ...C, resolved: true }), /resolvedLabel/);
});

test("номер — бульбашка: нова — чорнило, вирішена — «готово», агент — чорнило з маркою, агент чекає — бурштин і бейдж (М11)", () => {
  const bubble = (html) => html.match(/<span class="ds-bubble[^"]*"[^>]*>[\s\S]*?<\/span><\/span>/)[0];
  assert.match(bubble(commentHTML({ ...C, isNew: true, newLabel: "New" })), /^<span class="ds-bubble ds-bubble--ink">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" })), /^<span class="ds-bubble ds-bubble--done">/);
  assert.equal(bubble(commentHTML({ ...C, markHTML: "<svg></svg>" })),
    '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__mark" aria-hidden="true"><svg></svg></span><span class="ds-bubble__n">3</span></span>');
  const ask = commentHTML({ ...C, markHTML: "<svg></svg>", isNew: true, newLabel: "New", ask: true, askLabel: "Needs your answer" });
  assert.match(bubble(ask), /^<span class="ds-bubble ds-bubble--ask">/, "бурштин гучніший за «нове»");
  assert.match(ask, /<span class="ds-badge ds-badge--warn ds-badge--sm" data-ds-ask>Needs your answer<\/span><span class="ds-cmt__when">/);
  assert.match(bubble(commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved", ask: true, askLabel: "x" })), /ds-bubble--done/, "вирішена — «готово»");
  assert.throws(() => commentHTML({ ...C, ask: true }), /askLabel/);
});
```

- [ ] **Крок 2: повнота вітрини.** У `tests/ds-gallery.test.mjs`:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями", () => {
  for (const s of ["rest", "hover"]) assert.ok(has("comment", "card", s), `comment ${s}`);
  for (const v of ["new", "resolved", "replies"]) assert.ok(has("comment", v), `comment ${v}`);
```
Замінити на:
```js
test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями, агентська й «агент чекає»", () => {
  for (const s of ["rest", "hover"]) assert.ok(has("comment", "card", s), `comment ${s}`);
  for (const v of ["new", "resolved", "replies"]) assert.ok(has("comment", v), `comment ${v}`);
  for (const s of ["open", "ask"]) assert.ok(has("comment", "agent", s), `comment agent ${s}`);
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-comment.test.mjs tests/ds-gallery.test.mjs` → `# fail 3`: у `ds-comment` — «картка: article з ключем FLIP, …» (номер ще кружок) і «номер — бульбашка: …»; у `ds-gallery` — «картка коментаря: …, агентська й «агент чекає»».

- [ ] **Крок 4: картка.** У `app/ds-comment.js`:

<!-- replace: app/ds-comment.js -->
Знайти:
```js
 * Картка коментаря дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): номер 20 (той самий, що на піні —
 * піни малює comment-layer), автор, час, текст 13; стани — нова, звичайна, вирішена. Нова й вирішена читаються не лише
 * кольором (М11): бейдж «нове» і мітка «вирішено» з іконкою.
 *
 * Рух: шар акценту нової картки гасне до звичайного тла, коли позначку знято на місці (`markCommentSeen`) — `opacity`
 * шару, крок 4 `ease-out`, єдине повільне згасання; вирішити й відкрити знову — FLIP за ключем `data-flip`
```
Замінити на:
```js
 * Картка коментаря дизайн-системи Visual v2 (спека компонентів, 3.2; спека пінів, 3.2; рух — 5.4): номер — бульбашка
 * піна (`ds-bubble.js`; піни малює comment-layer), автор, час, текст 13; стани — нова, звичайна, вирішена, агентська
 * (марка в бульбашці) і «агент чекає відповіді». Стани читаються не лише кольором (М11): бейдж «нове», мітка «вирішено» з
 * іконкою, бейдж «потрібна відповідь».
 *
 * Рух: шар акценту нової картки й чорнило її номера гаснуть до звичайних, коли позначку знято на місці
 * (`markCommentSeen`) — `opacity` шарів, крок 4 `ease-out`, єдине повільне згасання; вирішити й відкрити знову — FLIP за ключем `data-flip`
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
import { badgeHTML } from "./ds-tag.js";
import { rise } from "./motion.js";
```
Замінити на:
```js
import { badgeHTML } from "./ds-tag.js";
import { bubbleHTML } from "./ds-bubble.js";
import { rise } from "./motion.js";
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `isNew` + `newLabel`, `resolved` + `resolvedLabel`
 * — стани з підписами; `repliesHTML` — відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
  repliesHTML = "", actionsHTML = "", attrs = "" } = {}) {
```
Замінити на:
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
  ask = false, askLabel = "", repliesHTML = "", actionsHTML = "", attrs = "" } = {}) {
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
  const head = `<header class="ds-cmt__head"><span class="ds-cmt__n">${n}</span><span class="ds-cmt__who">${esc(author)}</span>`
    + (isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm", attrs: "data-ds-new" }) : "")
```
Замінити на:
```js
  if (ask && !askLabel) throw new Error(`comment ${id} ask needs an askLabel`);
  const head = `<header class="ds-cmt__head">${bubbleHTML({ n, tone: toneOf({ resolved, ask, isNew, markHTML }), markHTML })}`
    + `<span class="ds-cmt__who">${esc(author)}</span>`
    + (isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm", attrs: "data-ds-new" }) : "")
    + (ask && !resolved ? badgeHTML({ text: askLabel, tone: "warn", size: "sm", attrs: "data-ds-ask" }) : "")
```

<!-- replace: app/ds-comment.js -->
Знайти:
```js
/** Зняти позначку «нове» на місці: бейдж зникає одразу, шар акценту гасне (крок 4, `ease-out` — переходом у ds.css). */
export function markCommentSeen(card) {
  if (!card.hasAttribute("data-new")) return;
  card.querySelector(":scope > .ds-cmt__head > [data-ds-new]")?.remove();
```
Замінити на:
```js
/**
 * Зняти позначку «нове» на місці: бейдж зникає одразу, шар акценту й чорнило номера гаснуть (крок 4, `ease-out` —
 * переходами в ds.css). Номер агентської картки (з маркою) лишається чорнилом — як її пін.
 */
export function markCommentSeen(card) {
  if (!card.hasAttribute("data-new")) return;
  const head = card.querySelector(":scope > .ds-cmt__head");
  head.querySelector(":scope > [data-ds-new]")?.remove();
  const bubble = head.querySelector(":scope > .ds-bubble");
  if (bubble && !bubble.querySelector(".ds-bubble__mark")) bubble.classList.remove("ds-bubble--ink");
```

- [ ] **Крок 5: стилі — старий кружок геть.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
/* ───── Картка коментаря (5.4: шар «нове» гасне повільно; вирішити — flipKeyed; відповідь — rise) ───── */
.ds-cmt{--_n:20px;position:relative;box-sizing:border-box;display:grid;gap:var(--ds-g-2);padding:var(--ds-g-5) var(--ds-g-4);border-radius:var(--ds-r-2);
```
Замінити на:
```css
/* ───── Картка коментаря (5.4: шар «нове» й чорнило номера гаснуть повільно; вирішити — flipKeyed; відповідь — rise) ───── */
.ds-cmt{position:relative;box-sizing:border-box;display:grid;gap:var(--ds-g-2);padding:var(--ds-g-5) var(--ds-g-4);border-radius:var(--ds-r-2);
```

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-cmt__head{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0}
.ds-cmt__n{display:inline-grid;place-items:center;flex:none;width:var(--_n);height:var(--_n);border-radius:var(--ds-r-full);background:var(--ds-pin);
  color:var(--ds-on-accent);font-size:var(--ds-fs-1);line-height:var(--ds-lh-1);font-weight:var(--ds-fw-3);font-variant-numeric:tabular-nums}
.ds-cmt__who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--ds-fw-2)}
```
Замінити на:
```css
.ds-cmt__head{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0}
.ds-cmt__who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--ds-fw-2)}
```

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-cmt__text{margin:0;overflow-wrap:anywhere}
.ds-cmt--resolved .ds-cmt__n{background:var(--ds-fg-4)}
.ds-cmt--resolved .ds-cmt__text{color:var(--ds-fg-3)}
```
Замінити на:
```css
.ds-cmt__text{margin:0;overflow-wrap:anywhere}
.ds-cmt--resolved .ds-cmt__text{color:var(--ds-fg-3)}
```

- [ ] **Крок 6: коментар `--ds-pin`.** У `app/tokens.css`:

<!-- replace: app/tokens.css -->
Знайти:
```css
  --ds-pin:#7c6cf0;   /* лише піни коментарів; дорівнює LOCAL_PIN_COLOR з app.js (спека 4.5, охоронець) */
```
Замінити на:
```css
  --ds-pin:#7c6cf0;   /* колір адресата «AI» в даних коментатора — пін і номер картки його не беруть (спека пінів 2.2); дорівнює LOCAL_PIN_COLOR з app.js (спека 4.5, охоронець) */
```

- [ ] **Крок 7: вітрина — агентські картки й примітка руху.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
        + replyHTML({ id: "r2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px.", isNew: true, newLabel: "New" }) }) },
  ];
```
Замінити на:
```js
        + replyHTML({ id: "r2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px.", isNew: true, newLabel: "New" }) }) },
    { component: "comment", variant: "agent", state: "open", html: commentHTML({ ...CMT, id: "g5", n: 6, author: "AI", markHTML: MARK(),
      text: "Add a skip link before the header?" }) },
    { component: "comment", variant: "agent", state: "ask", html: commentHTML({ ...CMT, id: "g6", n: 7, author: "AI", markHTML: MARK(),
      text: "Which breakpoint: 1024 or 1280?", ask: true, askLabel: "Needs your answer" }) },
  ];
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    note: "The accent layer fades to the plain card once the new mark goes: the only slow fade, because it tells you something." },
```
Замінити на:
```js
    note: "The accent layer and the ink of the number fade to the plain card once the new mark goes: the only slow fade, because it tells you something." },
```

- [ ] **Крок 8: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 115`, `# fail 0`.

- [ ] **Крок 9: живий рух «нове».** У `tests/live/ds-motion.test.mjs`:

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
    const card = at("comment-new", ".ds-cmt");
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 1, "нова — ще й бейджем (М11)");
    await page.click(`${card} .ds-cmt__text`);
    expectPhase(await anims(page, card), m, "exit");
```
Замінити на:
```js
    const card = at("comment-new", ".ds-cmt"), ink = () => page.$eval(`${card} .ds-bubble`, (b) => b.classList.contains("ds-bubble--ink"));
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 1, "нова — ще й бейджем (М11)");
    assert.equal(await ink(), true, "номер нової — чорнилом");
    await page.click(`${card} .ds-cmt__text`);
    const list = await anims(page, card);
    expectPhase(list, m, "exit");
    assert.equal(list.length, 2, "гаснуть двоє: шар «нове» і чорнило номера");
    assert.equal(await ink(), false, "номер переходить у папір");
```

- [ ] **Крок 10: живий зелений.** Живий `ds-motion` → `# pass 33`, `# fail 0`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add app/ds-comment.js app/ds.css app/tokens.css app/ds-gallery.js tests/ds-comment.test.mjs tests/ds-gallery.test.mjs tests/live/ds-motion.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): номер картки коментаря — бульбашка піна: нова й агентська — чорнило, вирішена — «готово», агент чекає — бурштин із бейджем; markCommentSeen гасить і чорнило номера (спека пінів 3.2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-comment.js app/ds.css app/tokens.css app/ds-gallery.js tests/ds-comment.test.mjs tests/ds-gallery.test.mjs tests/live/ds-motion.test.mjs
  ```

- [ ] **Крок 12: свідок.** Агентська картка без чорнила:
  ```bash
  sed -i '' 's/isNew || markHTML ? "ink"/isNew ? "ink"/' app/ds-comment.js && node --test tests/ds-comment.test.mjs; git checkout -- app/ds-comment.js
  ```
  → `# fail 1`: «номер — бульбашка: …» (агентська без марки-чорнила). Після `checkout` → без падінь.

---

## Завдання 4: поле відповіді

**Файли:**
- Створити: `tests/ds-reply.test.mjs`, `app/ds-reply.js`
- Змінити: `tests/ds-css.test.mjs`, `tests/ds-gallery.test.mjs`, `tests/_ds-css.mjs`, `app/ds.css`, `app/ds.html`, `app/ds-gallery.js`, `tests/live/ds-motion.test.mjs`, `tests/live/ds-gallery.test.mjs`

- [ ] **Крок 1: тест поля.** Створити `tests/ds-reply.test.mjs`:

<!-- file: tests/ds-reply.test.mjs -->
```js
/* Поле відповіді (спека пінів 3.3): коробка 32 px, на фокусі — три рядки, росте до восьми; «Скасувати» й «Надіслати» —
   28 px у підвалі поля. Тут — будівник (розмітка, стани, помилки, жодного власного тексту) і клавіші (`replyKey`, чиста
   функція); решта контролера — наживо у вітрині: `tests/live/ds-gallery.test.mjs` і `ds-motion.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { replyFieldHTML, replyKey } from "../app/ds-reply.js";
import { textOf } from "./_ds-html.mjs";

const F = { id: "c1", placeholder: "Reply…", sendLabel: "Send", cancelLabel: "Cancel" };

test("закрите поле: коробка з адресою, textarea з підписом, підвал inert, «Надіслати» вимкнена; attrs — на корені", () => {
  assert.equal(replyFieldHTML({ ...F, attrs: 'data-x="1"' }),
    '<div class="ds-reply" data-reply-for="c1" data-x="1"><textarea class="ds-reply__ta" rows="1" placeholder="Reply…" aria-label="Reply…"></textarea>'
    + '<div class="ds-reply__foot" inert><div class="ds-reply__clip"><div class="ds-reply__bar">'
    + '<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm" data-reply-act="cancel"><span class="ds-btn__label">Cancel</span></button>'
    + '<button type="button" class="ds-btn ds-btn--primary ds-btn--sm" disabled data-reply-act="send"><span class="ds-btn__label">Send</span></button>'
    + "</div></div></div></div>");
});

test("чернетка або `open` — поле відкрите, підвал живий; з текстом «Надіслати» ввімкнена; підказка — клавіша й слово", () => {
  const html = replyFieldHTML({ ...F, value: "Only <b>desktop</b>?", keys: "⌘↵", hint: "to send" });
  assert.match(html, /^<div class="ds-reply" data-reply-for="c1" data-open>/);
  assert.match(html, />Only &lt;b&gt;desktop&lt;\/b&gt;\?<\/textarea><div class="ds-reply__foot"><div class="ds-reply__clip">/);
  assert.match(html, /<div class="ds-reply__bar"><span class="ds-reply__hint"><kbd class="ds-kbd">⌘↵<\/kbd><span>to send<\/span><\/span><button/);
  assert.doesNotMatch(html, / disabled/);
  assert.match(replyFieldHTML({ ...F, open: true }), /^<div class="ds-reply" data-reply-for="c1" data-open>[\s\S]*<div class="ds-reply__foot"><div/);
  assert.match(replyFieldHTML({ ...F, value: "   " }), /^<div class="ds-reply" data-reply-for="c1"><textarea[^>]*>   <\/textarea><div class="ds-reply__foot" inert>/,
    "самі пробіли — не чернетка");
});

test("без адреси чи підписів — помилка; жодного власного тексту, усе екрановане", () => {
  assert.throws(() => replyFieldHTML({ ...F, id: "" }), /id/);
  for (const k of ["placeholder", "sendLabel", "cancelLabel"]) assert.throws(() => replyFieldHTML({ ...F, [k]: "" }), new RegExp(k));
  assert.equal(textOf(replyFieldHTML({ ...F, keys: "<k>", hint: "<h>", value: "<v>" })), "&lt;v&gt;&lt;k&gt;&lt;h&gt;CancelSend");
});

test("клавіші: ⌘↵ і Ctrl+↵ надсилають завжди; Enter — лише з enterSends, без Shift і Alt, не під час IME; Esc — esc", () => {
  const k = (e, o) => replyKey({ key: "Enter", ...e }, o);
  assert.equal(k({ metaKey: true }), "send");
  assert.equal(k({ ctrlKey: true }), "send");
  assert.equal(k({}), null, "Enter без enterSends — новий рядок");
  assert.equal(k({}, { enterSends: true }), "send");
  assert.equal(k({ shiftKey: true }, { enterSends: true }), null, "Shift+Enter — новий рядок");
  assert.equal(k({ altKey: true }, { enterSends: true }), null);
  assert.equal(k({ isComposing: true }, { enterSends: true }), null, "IME складає символ");
  assert.equal(k({ keyCode: 229, metaKey: true }), null, "IME — і з ⌘");
  assert.equal(replyKey({ key: "Escape" }), "esc");
  assert.equal(replyKey({ key: "a" }), null);
});
```

- [ ] **Крок 2: винятки М5 — зразки й назви.** У `tests/ds-css.test.mjs`:

<!-- replace: tests/ds-css.test.mjs -->
Знайти:
```js
});

test("винятки М5 названо поіменно й лише для класів компонентів", () => {
  assert.deepEqual(Object.keys(TRANSITION_EXCEPTIONS), [".ds-seg__thumb"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-seg__thumb"], ["width"]);
```
Замінити на:
```js
  assert.deepEqual(kinds(".ds-reply__ta{transition:min-height calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)}"), []);
  assert.deepEqual(kinds(".ds-reply{transition:min-height var(--ds-d-2) var(--ds-ease-out)}"), ["transition"], "виняток — лише для свого селектора");
});

test("винятки М5 названо поіменно й лише для класів компонентів", () => {
  assert.deepEqual(Object.keys(TRANSITION_EXCEPTIONS), [".ds-seg__thumb", ".ds-reply__ta", ".ds-reply__foot"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-seg__thumb"], ["width"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-reply__ta"], ["min-height"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-reply__foot"], ["grid-template-rows"]);
```

- [ ] **Крок 3: повнота вітрини й рядок руху.** У `tests/ds-gallery.test.mjs`:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  bubbleHTML: "bubble",
```
Замінити на:
```js
  bubbleHTML: "bubble", replyFieldHTML: "reply",
```

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
/** Рядки таблиці 5.4: партія 2a і партія 2b. Марка агента острівця — анімація Флоу (`agent-mark.js`), картки нема. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip",
  "island-status", "island-chips", "number-scrub", "number-changed", "comment-new", "comment-resolve", "comment-reply"];
```
Замінити на:
```js
/** Рядки таблиці 5.4: партія 2a, партія 2b і піни (поле відповіді). Марка агента острівця — анімація Флоу (`agent-mark.js`), картки нема. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip",
  "island-status", "island-chips", "number-scrub", "number-changed", "comment-new", "comment-resolve", "comment-reply",
  "reply-open"];
```

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js

test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями, агентська й «агент чекає»", () => {
```
Замінити на:
```js

test("поле відповіді (спека пінів 3.3): у станах, відкрите, з чернеткою, вісім рядків, Enter для агента", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("reply", "field", s), `reply ${s}`);
  for (const v of ["draft", "long", "enter"]) assert.ok(has("reply", v), `reply ${v}`);
});

test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями, агентська й «агент чекає»", () => {
```

- [ ] **Крок 4: червоний.** `node --test tests/ds-reply.test.mjs tests/ds-css.test.mjs tests/ds-gallery.test.mjs` → `# fail 5`: `ds-reply` не вантажиться (`Cannot find module '…/app/ds-reply.js'`); у `ds-css` — «зразки: transition — лише …» і «винятки М5 названо поіменно …»; у `ds-gallery` — «MOTION: по запису на кожен рядок таблиць 5.3 і 5.4 …» і «поле відповіді (спека пінів 3.3): …».

- [ ] **Крок 5: будівник і контролер.** Створити `app/ds-reply.js`:

<!-- file: app/ds-reply.js -->
```js
/**
 * Поле відповіді дизайн-системи Visual v2 (спека пінів, 3.3): коробка `bg-sunken` заввишки з контрол (32: рядок 13/18 і
 * поля по 7), на фокусі — три рядки, далі росте з текстом до восьми й прокручується; «Скасувати» (`ghost`) і «Надіслати»
 * (`primary`) — 28 px у підвалі поля, який розгортається з відкриттям. Жодного власного тексту: підписи поля й кнопок,
 * клавішу й слово підказки дає викликач.
 *
 * Рух (5.4, картка `reply-open`): відкриття й закриття — `min-height` поля й рядок підвалу за крок 2 `ease-out` ×
 * `--ds-move` (названий виняток М5: одне поле, висота штовхає лише вміст картки); «менше руху» — стрибок. Ріст із
 * текстом — одразу.
 */
import { esc } from "./esc.js";
import { kbdHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";

/**
 * `id` — адреса (коментар, правка): її отримують обробники; `value` — чернетка (поле з нею відкрите й після
 * перемальовки); `open` — відкрите й порожнє; `keys` і `hint` — підказка відправлення («⌘↵ to send»).
 */
export function replyFieldHTML({ id, value = "", placeholder = "", sendLabel = "", cancelLabel = "", keys = "", hint = "", open = false, attrs = "" } = {}) {
  if (!id) throw new Error("reply field needs an id");
  for (const [k, v] of Object.entries({ placeholder, sendLabel, cancelLabel })) if (!v) throw new Error(`reply field ${id} needs a ${k}`);
  const draft = value.trim() !== "";
  const shown = open || draft;
  const hintHTML = keys || hint ? `<span class="ds-reply__hint">${keys ? kbdHTML(keys) : ""}${hint ? `<span>${esc(hint)}</span>` : ""}</span>` : "";
  return `<div class="ds-reply" data-reply-for="${esc(id)}"${shown ? " data-open" : ""}${attrs ? ` ${attrs}` : ""}>`
    + `<textarea class="ds-reply__ta" rows="1" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">${esc(value)}</textarea>`
    + `<div class="ds-reply__foot"${shown ? "" : " inert"}><div class="ds-reply__clip"><div class="ds-reply__bar">${hintHTML}`
    + buttonHTML({ label: cancelLabel, kind: "ghost", size: "sm", attrs: 'data-reply-act="cancel"' })
    + buttonHTML({ label: sendLabel, kind: "primary", size: "sm", disabled: !draft, attrs: 'data-reply-act="send"' })
    + "</div></div></div></div>";
}

/**
 * Що робить клавіша в полі: `"send"`, `"esc"` або `null` (звичайний набір). ⌘↵ і Ctrl+↵ надсилають завжди; з
 * `enterSends` — і Enter без Shift та Alt (панель агента); поки IME складає символ — нічого.
 */
export function replyKey(e, { enterSends = false } = {}) {
  if (e.key === "Escape") return "esc";
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return null;
  if (e.metaKey || e.ctrlKey) return "send";
  return enterSends && !e.shiftKey && !e.altKey ? "send" : null;
}

const parts = (field) => ({ ta: field.querySelector(".ds-reply__ta"), foot: field.querySelector(".ds-reply__foot"),
  send: field.querySelector('[data-reply-act="send"]') });

/** Висота під текст: від відкритої (три рядки) до восьми рядків, далі — прокрутка (`data-scroll`). */
export function growReply(ta) {
  ta.style.height = "auto";
  const max = parseFloat(ta.ownerDocument.defaultView.getComputedStyle(ta).maxHeight);
  ta.style.height = `${Math.min(ta.scrollHeight, max)}px`;
  ta.toggleAttribute("data-scroll", ta.scrollHeight > max);
}

function openReply(field) {
  field.setAttribute("data-open", "");
  parts(field).foot.inert = false;
}

/** Закрити, якщо порожнє: чернетка тримає поле відкритим. */
function closeReply(field) {
  const { ta, foot } = parts(field);
  if (ta.value.trim()) return;
  field.removeAttribute("data-open");
  foot.inert = true;
  ta.style.height = "";
  ta.removeAttribute("data-scroll");
}

/** Очистити й закрити — після прийнятої відповіді, «Скасувати», Esc у порожньому полі; фокус іде з поля. */
export function clearReply(field) {
  const { ta, send } = parts(field);
  ta.value = "";
  send.disabled = true;
  closeReply(field);
  const active = field.ownerDocument.activeElement;
  if (field.contains(active)) active.blur();
}

/**
 * Оживити поля в `root` делегацією. Фокус — поле відкривається; набір — росте, `onDraft(id, text)`; ⌘↵ / Ctrl+↵ (з
 * `enterSends` — і Enter) — `onSend(id, text, field)` з обрізаним непорожнім текстом (поле очищає викликач —
 * `clearReply`, коли відповідь прийнято); «Скасувати» — очищає, закриває, `onCancel(id, field)`; Esc у порожньому полі —
 * те саме, з текстом — лише знімає фокус (чернетка лишається). Esc поле забирає собі: далі подія не йде. Фокус пішов із
 * порожнього поля — закривається. Повертає `{ destroy() }`.
 */
export function attachReplyField(root, { onSend = () => {}, onCancel = () => {}, onDraft = () => {}, enterSends = false } = {}) {
  const fieldOf = (t) => t?.closest?.(".ds-reply");
  const taOf = (t) => t?.closest?.(".ds-reply__ta");
  const send = (field) => {
    const text = parts(field).ta.value.trim();
    if (text) onSend(field.dataset.replyFor, text, field);
  };
  const cancel = (field) => {
    clearReply(field);
    onCancel(field.dataset.replyFor, field);
  };
  const click = (e) => {
    const field = fieldOf(e.target);
    if (!field) return;
    const act = e.target.closest("[data-reply-act]")?.dataset.replyAct;
    if (act === "send") send(field);
    else if (act === "cancel") cancel(field);
    else if (!e.target.closest("textarea, button")) parts(field).ta.focus();
  };
  const key = (e) => {
    const ta = taOf(e.target);
    const what = ta && replyKey(e, { enterSends });
    if (!what) return;
    e.preventDefault();
    if (what === "send") { send(fieldOf(ta)); return; }
    e.stopPropagation();
    if (ta.value.trim()) ta.blur();
    else cancel(fieldOf(ta));
  };
  const input = (e) => {
    const ta = taOf(e.target);
    if (!ta) return;
    const field = fieldOf(ta);
    parts(field).send.disabled = !ta.value.trim();
    growReply(ta);
    onDraft(field.dataset.replyFor, ta.value);
  };
  const focusin = (e) => {
    const ta = taOf(e.target);
    if (!ta) return;
    openReply(fieldOf(ta));
    growReply(ta);
  };
  const focusout = (e) => {
    const field = fieldOf(e.target);
    if (field && !field.contains(e.relatedTarget)) closeReply(field);
  };
  const on = [["click", click], ["keydown", key], ["input", input], ["focusin", focusin], ["focusout", focusout]];
  for (const [type, fn] of on) root.addEventListener(type, fn);
  return { destroy() { for (const [type, fn] of on) root.removeEventListener(type, fn); } };
}
```

- [ ] **Крок 6: названі винятки.** У `tests/_ds-css.mjs`:

<!-- replace: tests/_ds-css.mjs -->
Знайти:
```js
  ".ds-seg__thumb": Object.freeze(["width"]),
});
```
Замінити на:
```js
  ".ds-seg__thumb": Object.freeze(["width"]),
  /* поле відповіді: одне поле відкривається до трьох рядків і розгортає рядок кнопок — висота штовхає лише вміст картки
     (спека пінів 3.3) */
  ".ds-reply__ta": Object.freeze(["min-height"]),
  ".ds-reply__foot": Object.freeze(["grid-template-rows"]),
});
```

- [ ] **Крок 7: поле й охоронець зелені, вітрина ще ні.** `node --test tests/ds-reply.test.mjs tests/ds-css.test.mjs` → `# pass 11`, `# fail 0`; `node --test tests/ds-gallery.test.mjs` → `# fail 3`: «кожен будівник з app/ds-*.js має компонент у вітрині», «MOTION: по запису на кожен рядок …», «поле відповіді (спека пінів 3.3): …».

- [ ] **Крок 8: стилі.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-cmt__acts{display:flex;gap:var(--ds-g-1);margin-top:var(--ds-g-2)}
```
Замінити на:
```css
.ds-cmt__acts{display:flex;gap:var(--ds-g-1);margin-top:var(--ds-g-2)}

/* ───── Поле відповіді (спека пінів 3.3; 5.4: відкриття — висота поля й рядок кнопок, крок 2 × move, названий виняток М5) ───── */
.ds-reply{--_pad-y:calc((var(--ds-ctl) - var(--ds-lh-3))/2);--_pad-x:10px;--_ring:30%;--_rest:calc(var(--ds-lh-3) + 2*var(--_pad-y));
  --_open:calc(3*var(--ds-lh-3) + 2*var(--_pad-y));--_max:calc(8*var(--ds-lh-3) + 2*var(--_pad-y));
  border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);box-shadow:inset 0 0 0 1px var(--ds-line-1);cursor:text}
.ds-reply:is(:hover,[data-ds-force~="hover"]){box-shadow:inset 0 0 0 1px var(--ds-line-2)}
.ds-reply:is(:focus-within,[data-ds-force~="focus"]){box-shadow:inset 0 0 0 1px var(--ds-focus),0 0 0 2px color-mix(in oklch,var(--ds-focus) var(--_ring),transparent)}
.ds-reply__ta{display:block;box-sizing:border-box;width:100%;height:var(--_rest);min-height:var(--_rest);max-height:var(--_max);
  padding:var(--_pad-y) var(--_pad-x);border:0;outline:0;resize:none;overflow:hidden;background:none;color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3);
  transition:min-height calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)}
.ds-reply__ta::placeholder{color:var(--ds-fg-3)}
.ds-reply[data-open] .ds-reply__ta{min-height:var(--_open)}
.ds-reply__ta[data-scroll]{overflow-y:auto}
.ds-reply__foot{--_rows:0fr;display:grid;grid-template-rows:var(--_rows);
  transition:grid-template-rows calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)}
.ds-reply[data-open] .ds-reply__foot{--_rows:1fr}
.ds-reply__clip{min-height:0;overflow:hidden}
.ds-reply__bar{display:flex;align-items:center;justify-content:flex-end;gap:var(--ds-g-2);padding:0 var(--ds-g-2) var(--ds-g-2) var(--_pad-x)}
.ds-reply__hint{display:inline-flex;align-items:center;gap:var(--ds-g-2);margin-right:auto;color:var(--ds-fg-3);font-size:var(--ds-fs-2);
  line-height:var(--ds-lh-2);white-space:nowrap}
```

- [ ] **Крок 9: сторінка вітрини.** У `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-cmts{display:grid}
  .g-group{margin:var(--ds-g-4) 0 var(--ds-g-1);color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-weight:var(--ds-fw-2)}
```
Замінити на:
```html
  .g-cmts{display:grid}
  .g-cell>.ds-reply{width:300px}
  .g-replies{display:grid;gap:var(--ds-g-4);width:100%}
  .g-group{margin:var(--ds-g-4) 0 var(--ds-g-1);color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-weight:var(--ds-fw-2)}
```

- [ ] **Крок 10: випадки, картка руху, живий екземпляр.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
import { DURATIONS, flipKeyed } from "./motion.js";
```
Замінити на:
```js
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
import { replyFieldHTML, attachReplyField, growReply, clearReply } from "./ds-reply.js";
import { DURATIONS, flipKeyed } from "./motion.js";
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...commentCases()]);
```
Замінити на:
```js
/** Поле відповіді: команді — ⌘↵, агентові — Enter (`enterSends` у контролері, `keys` — лише підказка). */
const RF = { placeholder: "Reply…", sendLabel: "Send", cancelLabel: "Cancel", keys: "⌘↵", hint: "to send" };
const RF_AGENT = { ...RF, placeholder: "Answer the agent…", keys: "↵" };
const LONG = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}: the answer goes on.`).join("\n");
function replyCases() {
  const rest = replyFieldHTML({ ...RF, id: "gr1" });
  return [
    ...["rest", "hover"].map((state) => ({ component: "reply", variant: "field", state, html: at(rest, state) })),
    { component: "reply", variant: "field", state: "focus", html: force(replyFieldHTML({ ...RF, id: "gr2", open: true }), "focus") },
    { component: "reply", variant: "draft", state: "rest", html: replyFieldHTML({ ...RF, id: "gr3", value: "Only on desktop, from 1024 px." }) },
    { component: "reply", variant: "long", state: "rest", html: replyFieldHTML({ ...RF, id: "gr4", value: LONG }) },
    { component: "reply", variant: "enter", state: "rest", html: replyFieldHTML({ ...RF_AGENT, id: "gr5", open: true }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...commentCases(), ...replyCases()]);
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    note: "The reply rises 4px into place." },
].map(Object.freeze));
```
Замінити на:
```js
    note: "The reply rises 4px into place." },
  { id: "reply-open", component: "reply", name: "Open and close", trigger: "Focus the field; Esc, Cancel or focus leaving an empty one",
    animates: ["min-height", "grid-template-rows"], enter: { d: 2, ease: "out" }, exit: { d: 2, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "jump",
    note: "The field opens to three lines and the button row unfolds; closing folds both back. Height is the named exception (M5): one field, it pushes only the card's own content. Growing with the text is at once; a draft keeps the field open." },
].map(Object.freeze));
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    actionsHTML: buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs", attrs: 'data-g-act="reply"' }) }),
};
```
Замінити на:
```js
    actionsHTML: buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs", attrs: 'data-g-act="reply"' }) }),
  "reply-open": () => `<div class="g-replies">${replyFieldHTML({ ...RF, id: "team" })}${replyFieldHTML({ ...RF_AGENT, id: "agent" })}</div>`,
};
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js

/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
```
Замінити на:
```js

/** Живий екземпляр і «Replay» поля відповіді (спека пінів 3.3). Що надіслано чи скасовано — у `data-g-log` екземпляра
    (його читає живий тест); надіслане приймається одразу — поле очищається. */
function motionPins(doc, env, { stage, wait }) {
  const s = stage("reply-open");
  const opts = {
    onSend: (id, text, field) => { s.dataset.gLog = `send:${id}:${text}`; clearReply(field); },
    onCancel: (id) => { s.dataset.gLog = `cancel:${id}`; },
  };
  attachReplyField(s.querySelector('[data-reply-for="team"]'), opts);
  attachReplyField(s.querySelector('[data-reply-for="agent"]'), { ...opts, enterSends: true });
  return {
    "reply-open": async () => {
      const ta = s.querySelector('[data-reply-for="team"] .ds-reply__ta');
      ta.focus();
      await wait(1000);
      ta.blur();
    },
  };
}

/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    ...motion2b(doc, env, { stage, wait }),
  };
```
Замінити на:
```js
    ...motion2b(doc, env, { stage, wait }),
    ...motionPins(doc, env, { stage, wait }),
  };
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  for (const seg of root.querySelectorAll(".g-main [data-case] .ds-seg")) attachSegment(seg);
  attachLive(doc, env);
```
Замінити на:
```js
  for (const seg of root.querySelectorAll(".g-main [data-case] .ds-seg")) attachSegment(seg);
  for (const ta of root.querySelectorAll(".g-main [data-case] .ds-reply__ta")) if (ta.value) growReply(ta);
  attachLive(doc, env);
```

- [ ] **Крок 11: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 120`, `# fail 0`.

- [ ] **Крок 12: живі перевірки.** У `tests/live/ds-motion.test.mjs`:

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
  },
};
```
Замінити на:
```js
  },
  async "reply-open"(page, m) {
    const field = at("reply-open", '[data-reply-for="team"]'), ta = `${field} .ds-reply__ta`;
    const open = () => page.$eval(field, (f) => f.hasAttribute("data-open"));
    const height = () => page.$eval(ta, (t) => t.getBoundingClientRect().height);
    const h0 = await height();
    await page.click(ta);
    expectPhase(await anims(page, field), m, "enter");
    assert.equal(await open(), true);
    await settle(page, field);
    assert.ok(await height() - h0 >= 30, `відкрите — три рядки: ${h0} → ${await height()}`);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, field), m, "exit");
    assert.equal(await open(), false, "порожнє поле Esc закриває");
    await settle(page, field);
    await page.focus(ta);
    expectPhase(await anims(page, field), m, "enter");
  },
};
```

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
  assert.ok(moved.length >= 2 && moved.every((a) => a.props.every((p) => p === "opacity") && a.duration === DURATIONS[1] * SLOW), "стрибок і згасання кроку 1 (fadeMoved)");
  assert.deepEqual(errors, []);
  await page.close();
});
```
Замінити на:
```js
  assert.ok(moved.length >= 2 && moved.every((a) => a.props.every((p) => p === "opacity") && a.duration === DURATIONS[1] * SLOW), "стрибок і згасання кроку 1 (fadeMoved)");
  assert.deepEqual(errors, []);
  await page.close();
});

test("менше руху (М10), піни: поле відповіді відкривається й закривається стрибком", async () => {
  const { page, errors } = await open({ reduced: true });
  const field = at("reply-open", '[data-reply-for="team"]');
  await page.click(`${field} .ds-reply__ta`);
  assert.equal(await page.$eval(field, (f) => f.hasAttribute("data-open")), true);
  assert.deepEqual(await anims(page, field), [], "відкриття — стрибок");
  await page.keyboard.press("Escape");
  assert.deepEqual(await anims(page, field), [], "закриття — стрибок");
  assert.deepEqual(errors, []);
  await page.close();
});
```

  У `tests/live/ds-gallery.test.mjs`:

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
  assert.deepEqual((await shifts({ reducedMotion: "reduce" })).filter((x) => !/^translateY\(0px\)$/.test(x)), [], "менше руху: зсуву немає");
});
```
Замінити на:
```js
  assert.deepEqual((await shifts({ reducedMotion: "reduce" })).filter((x) => !/^translateY\(0px\)$/.test(x)), [], "менше руху: зсуву немає");
});

test("поле відповіді (спека пінів 3.3): Ctrl+↵ надсилає й очищає; Esc із чернеткою лише знімає фокус, порожнє закриває; «Скасувати»; росте до 8 рядків; агентові — Enter", async () => {
  const { page, errors } = await open();
  const team = '#m-reply-open [data-reply-for="team"]', agent = '#m-reply-open [data-reply-for="agent"]';
  const ta = (f) => `${f} .ds-reply__ta`, sendBtn = (f) => `${f} [data-reply-act="send"]`;
  const log = () => page.getAttribute("#m-reply-open", "data-g-log");
  const forget = () => page.$eval("#m-reply-open", (s) => { delete s.dataset.gLog; });
  const isOpen = (f) => page.$eval(f, (x) => x.hasAttribute("data-open"));
  const focused = () => page.evaluate(() => document.activeElement.classList.contains("ds-reply__ta"));
  const height = (f) => page.$eval(ta(f), (t) => t.getBoundingClientRect().height);

  await page.click(ta(team));
  assert.equal(await isOpen(team), true, "фокус відкриває");
  assert.equal(await page.isDisabled(sendBtn(team)), true, "порожнє — «Надіслати» вимкнена");
  await page.keyboard.type("Sticky only on desktop");
  assert.equal(await page.isDisabled(sendBtn(team)), false);
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue(ta(team)), "Sticky only on desktop\n", "Enter у полі команди — новий рядок");
  await page.keyboard.press("Control+Enter");
  assert.equal(await log(), "send:team:Sticky only on desktop", "надіслано обрізаний текст");
  assert.equal(await page.inputValue(ta(team)), "");
  assert.equal(await isOpen(team), false, "прийняте — поле очищене й закрите");

  await page.click(ta(team));
  await page.keyboard.type("Draft");
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue(ta(team)), "Draft", "Esc із текстом — чернетка лишається");
  assert.equal(await isOpen(team), true, "чернетка тримає поле відкритим");
  assert.equal(await focused(), false, "фокус знято");
  await forget();
  await page.click(`${team} [data-reply-act="cancel"]`);
  assert.equal(await log(), "cancel:team");
  assert.equal(await page.inputValue(ta(team)), "");
  assert.equal(await isOpen(team), false, "«Скасувати» очищає й закриває");
  await forget();
  await page.click(ta(team));
  await page.keyboard.press("Escape");
  assert.equal(await log(), "cancel:team", "Esc у порожньому — як «Скасувати»");
  assert.equal(await isOpen(team), false);

  await page.click(ta(team));
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Enter");
  assert.ok(Math.abs(await height(team) - (6 * 18 + 14)) <= 1, `шість рядків: ${await height(team)}`);
  for (let i = 0; i < 5; i += 1) await page.keyboard.press("Enter");
  assert.ok(Math.abs(await height(team) - (8 * 18 + 14)) <= 1, `не вище восьми: ${await height(team)}`);
  assert.equal(await page.$eval(ta(team), (t) => t.hasAttribute("data-scroll")), true, "далі — прокрутка");
  assert.equal(await page.isDisabled(sendBtn(team)), true, "самі переноси — не текст");
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(team), false);

  await page.click(ta(agent));
  await page.keyboard.type("1024");
  await page.keyboard.press("Shift+Enter");
  assert.equal(await page.inputValue(ta(agent)), "1024\n", "Shift+Enter — новий рядок");
  await page.keyboard.press("Enter");
  assert.equal(await log(), "send:agent:1024", "агентові — Enter");
  assert.deepEqual(errors, []);
  await page.close();
});
```

- [ ] **Крок 13: живі зелені.** Живий `ds-motion` → `# pass 35`, `# fail 0`; живий `ds-gallery` → `# pass 15`, `# fail 0`.

- [ ] **Крок 14: коміт.**
  ```bash
  git add app/ds-reply.js tests/ds-reply.test.mjs tests/_ds-css.mjs tests/ds-css.test.mjs app/ds.css app/ds.html app/ds-gallery.js tests/ds-gallery.test.mjs tests/live/ds-motion.test.mjs tests/live/ds-gallery.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): поле відповіді — 32 px, на фокусі три рядки, росте до восьми; «Скасувати» й «Надіслати» 28 px у полі; ⌘↵ або Enter (enterSends), Esc із чернеткою лише знімає фокус; відкриття — висота поля й рядок кнопок, названі винятки М5 (спека пінів 3.3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-reply.js tests/ds-reply.test.mjs tests/_ds-css.mjs tests/ds-css.test.mjs app/ds.css app/ds.html app/ds-gallery.js tests/ds-gallery.test.mjs tests/live/ds-motion.test.mjs tests/live/ds-gallery.test.mjs
  ```

- [ ] **Крок 15: свідки.** Enter надсилає й команді:
  ```bash
  sed -i '' 's/return enterSends \&\& !e.shiftKey/return !e.shiftKey/' app/ds-reply.js && node --test tests/ds-reply.test.mjs; git checkout -- app/ds-reply.js
  ```
  → `# fail 1`: «клавіші: ⌘↵ і Ctrl+↵ надсилають завжди; Enter — лише з enterSends, …». Виняток підвалу забрано:
  ```bash
  sed -i '' '/"\.ds-reply__foot": Object.freeze/d' tests/_ds-css.mjs && node --test tests/ds-css.test.mjs; git checkout -- tests/_ds-css.mjs
  ```
  → `# fail 2`: «app/ds.css дотримується правил» (перехід `grid-template-rows` без винятку) і «винятки М5 названо поіменно …». Після `checkout` → обидва без падінь.

---

## Завдання 5: еталон вигляду — перезняти окремим комітом

**Файли:**
- Перезняти: `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`, `tests/_ds-ref/space-1/*.png`, `tests/_ds-ref/space-4/*.png`

- [ ] **Крок 1: червоний.** Живий `ds-ref` (без `UPDATE_DS_REF`) → червоний: обидва тести «еталон space-N: …» — нових випадків і розділів (`bubble`, `reply`) в еталоні нема, `comment` інший.

- [ ] **Крок 2: перезняти.** Як звичайний живий тест, але з `UPDATE_DS_REF=1` перед `node`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" UPDATE_DS_REF=1 node --import ./tests/live/_env.mjs --test tests/live/ds-ref.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  → `# pass 4`.

- [ ] **Крок 3: зелений без перезняття.** Живий `ds-ref` → `# pass 4`. `git status --short tests/_ds-ref` → 8 рядків: нові `space-1/bubble.png`, `space-1/reply.png`, `space-4/bubble.png`, `space-4/reply.png`; змінені `space-1.json`, `space-4.json`, `space-1/comment.png`, `space-4/comment.png`.

- [ ] **Крок 4: подивитися очима.** `tests/_ds-ref/space-1/bubble.png`: чотири тони — папір, чорнило з паперовим кільцем, бурштин, пласка «готово»; гострий кут унизу ліворуч. `comment.png`: номер — бульбашка, агентська картка — з маркою, «чекає» — бурштин і бейдж. `reply.png`: закрите поле 32 px, відкрите — три рядки й кнопки в полі, довге — вісім рядків.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/_ds-ref && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон перезнято — розділи Bubble і Reply, номер картки коментаря бульбашкою піна" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ref
  ```

---

## Завдання 6: повна перевірка і звіт

- [ ] **Крок 1: юніт.** `node --test tests/*.test.mjs` → `# fail 0`

- [ ] **Крок 2: Python.** Модулі, що читають змінені файли (`tokens.css` їде в `publish/shell/` переліком `SHELL_MODULES`):
  ```bash
  HOME="$(mktemp -d)" python3 -m unittest tests.test_serve tests.test_publish_module tests.test_comments_role tests.test_pwa
  ```
  → `OK`

- [ ] **Крок 3: живі** (під замком, по одному): `ds-gallery` → `# pass 15`; `ds-motion` → `# pass 35`; `ds-ref` → `# pass 4`; `palette-neutral` (застосунок вантажить `tokens.css`) → без падінь.

- [ ] **Крок 4: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері, ширина 1280: розділи Bubble, Comment, Reply; у Motion — «Reply · Open and close»: фокус відкриває поле, ⌘↵ надсилає (рядок журналу — у `data-g-log` екземпляра), Esc із чернеткою лишає її. Сервер зупинити (Ctrl+C у його вікні).

- [ ] **Крок 5: дерево чисте.** `git status --short` → порожньо; п'ять комітів завдань 1–5 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 6: звіт.** Сесії Visual v2 і контролеру Флоу: гілка й SHA (HEAD == гілка), число юніт-тестів, модулі Python, живі файли з числами, еталон — окремим комітом (SHA), свідки, знімки `bubble.png`, `comment.png`, `reply.png` для власника; «слот вільний».

---

## Поза планом

- **План B** (продукт, файли контролера): вигляд і стани піна в коментаторі (`setPinState`, марка адресата, власна копія паперу й чорнила), `paintPinStates()` у `app/app.js`, номер і поле в `app/comments-view.js`, іконка рядка й поле в `app/flow-edits-view.js`, прибрати замінене в `app/styles.css`. Окремий план, окреме погодження контролера.
- **Превʼю (зовнішня оболонка).** `comments-view.js` їде в `publish/shell/` переліком `SHELL_MODULES` у `app/serve.py`, а `ds.css` і `ds-*.js` — ні. План B подає `bubbleHTML` і `replyFieldHTML` у вид хуками (`pinHTML`, `replyFieldHTML`), тож модуль виду ДС не імпортує, а панель превʼю лишається на старому вигляді; піни превʼю міняються разом зі спільним бандлом коментатора — відомий розрив, наступний крок — у плані `2026-12-01-comment-pins-b-product.md`.
- **Фіолетовий** у даних адресатів (`LOCAL_PIN_COLOR`, `--ds-pin`, `--local-pin`) лишається: прибрати — окремим рішенням.

## Самоперевірка плану (01.12)

**Покриття спеки пінів (розділ 3) і запиту контролера («Plan A (DS): card number as the pin, the reply-field builder/controller, gallery cases, live checks»).**

| Вимога | Де |
|---|---|
| `--ds-pin-paper`, `--ds-pin-ink`: сталі, ахроматичні (7) | завдання 1 |
| бульбашка: тони, номер, марка, помилки, жодного власного тексту (3.1) | завдання 2 |
| номер картки — бульбашка; `markHTML`, `ask`; `markCommentSeen` гасить чорнило (3.2) | завдання 3 |
| поле відповіді: розмітка, клавіші, Esc, «Скасувати», ріст до 8 рядків, `enterSends` (3.3) | завдання 4 (юніт — будівник і `replyKey`, наживо — `ds-gallery`) |
| вітрина: Bubble, Reply, агентські картки; рух `comment-new` і `reply-open` (3.4) | завдання 2–4 |
| живі перевірки: `ds-gallery`, `ds-motion`, `ds-ref` (7) | завдання 3–5 |
| охоронці `ds-vocab`, `ds-css`, принцип 6 (класи `ds-bubble`, `ds-reply` його не чіпають) | кроки «зелений» завдань 2–4 (`tests/ds-*.test.mjs`), завдання 6 (`tests/*.test.mjs`) |

**Перевірка плану.** Витяг усього плану (46 блоків) на чисту копію бази (`20fadca` і коміти палітри; файли плану побайтно однакові з `17714a8`) дає всі 16 файлів побайтно однаковими з перевіреною реалізацією. Юніт-кроки завдань 1–4 — червоні, зелені, свідки — пройдено по черзі на чистій копії; числа вище — з того прогону. Вітрину перевірено очима у вбудованому браузері: бульбашки чотирьох тонів і з маркою, агентські картки, поле (фокус відкриває, Esc із чернеткою лише знімає фокус, Ctrl+↵ надсилає й закриває). **Ще не запускались:** живі кроки 3.10, 4.13, 5.1–5.3, 6.3 і повні прогони 6.1–6.2 — живий слот зараз у палітри, далі острівець і кадри; числа живих тут — підрахунок тестів у файлах. Сесія Visual v2 прожене їх на своїй збірці, щойно черга дійде до пінів A, і до виконавця; що розійдеться — правкою цього плану.
