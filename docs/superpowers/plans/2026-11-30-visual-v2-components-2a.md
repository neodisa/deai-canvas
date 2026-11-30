# Visual v2 — компоненти, план 2a: рядок дерева, вкладки, панель — з картками руху 5.4

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** перша половина партії 2 (спека, 3.2) — рядок дерева з деревом, привидом і лінією вставки, смуга вкладок, панель із ручкою ширини — одразу з мікровзаємодіями таблиці 5.4: одинадцять карток `MOTION`, живі екземпляри й «Replay» у вітрині, живі перевірки кожної картки, еталон вигляду.

**Архітектура:** як у партії 1 — чисті будівники `xxxHTML` (рядок HTML, без власного тексту) і контролери `attachX` / `setX`, стилі лише на токенах у `app/ds.css`, вітрина з `CASES` і `MOTION`. Рух веде CSS (переходи на токенах, переміщення × `--ds-move`); JS лише там, де CSS не впорається: FLIP списку за ключем (`flipKeyed` у `motion.js`, спека 5.5) і прокрутка смуги твіном на годиннику. Жест перетягування рядка лишається в `app.js` — шар дає його вигляд (привид, лінія, «всередину»), а вітрина — демо-жест для картки.

**Стек:** ES-модулі без збирача, CSS на `--ds-*`, `node --test`, Playwright (chromium), Web Animations API.

**Спека:** `docs/superpowers/specs/2026-11-30-visual-v2-components-design.md` (далі — «спека»): 3.2 (партія 2, частина 2a), 5.1 (М1–М12), 5.2 (картка; поля `loop` і `scroll`), 5.4 (рядки рядка дерева, вкладок і панелі), 5.5 (`flipKeyed`), 6, 7.

**Передумова:** партії 1a, 1b, 1c і правку шрифту виконано — останній коміт гілки кроку 0 `4f0be25` («Deai Inter»). `node --test tests/ds-*.test.mjs` → `# pass 70`, `node --test tests/motion.test.mjs` → `# pass 14`; живі `ds-gallery` → 14, `ds-motion` → 13, `ds-ref` → 4.

---

## Спільні правила

Ті самі, що в 1a–1c, — коротко:

- **Гілка** — гілка кроку 0 з `4f0be25`. План 2a лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  Злиття в `main` — лише після злиття всього Флоу (рішення власника 29.11); у `feat/visual-v2-int` гілку вливає сесія-контролер Флоу.
- **Правки лише файлів шару `ds-*`** з карти нижче, `app/motion.js` і `app/tokens.css` кроку 0. Жодної правки `app/styles.css`, `app/app.js`, `app/index.html`, `app/shell-palette.js`, i18n, `serve.py`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. «Дописати в кінець» — додати порожній рядок і блок у кінець файлу. «Створити» — новий файл рівно з блоку.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Порядок живих:** `ds-motion` — не раніше завдання 8 (після завдання 7 нові картки ще без перевірок — червоний за задумом); `ds-ref` — лише в завданні 9: нових випадків ще немає в еталоні, а нескінченне дихання вкладки без правки завдання 9 вішає його очікування анімацій.
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** будівники без власного тексту; вітрина англійською (у `app/*.js` кирилиці в літералах немає); коментарі українською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Що міняється

| Що | Будівники й контролери | Рух (5.4) |
|---|---|---|
| Рядок дерева | `rowHTML`, `treeHTML`, `rowGhostHTML`, `rowLineHTML`, `setExpanded`, `MAX_INDENT` (`app/ds-row.js`) | наведення й вибір миттєво (М1, М11); шеврон повертається переходом `d-1`, від клавіш — стрибком (М3); діти зʼявляються одразу, висота не анімується (М5); привид іде за вказівником 1:1, лінія вставки проявляється й перескакує, кидок і скасування гасять привид (М9) |
| Вкладки | `tabsHTML`, `tabListHTML`, `attachTabs`, `TAB_STATES` (`app/ds-tabs.js`) | наведення й перемикання миттєво, сусіди не зсуваються (М7); нова проявляється, сусіди й «+» доїжджають (`flipKeyed`); закриття — спершу гасне, потім доїжджають; точка «працює» дихає, «менше руху» її зупиняє; прокрутка до активної — твін, колесо його зупиняє, від клавіш — одразу |
| Панель | `panelHTML`, `gripHTML`, `setPanelOpen` (`app/ds-panel.js`) | місце в сітці — одразу (М5); вміст: поява `opacity` + зсув 8 px × `--ds-move` за `d-2`, зникнення — згасання `d-1`; поява грає лише на справжнє відкриття (`setPanelOpen`), не на першому кадрі сторінки й не на перемальовці застосунку (М8); ручка проявляється після 60 мс спокою на межі (М8) |
| `motion.js` | `flipKeyed(root, attr, mutate, env, { step, ease, fadeMoved })` | FLIP за ключем: переміщені доїжджають зі старого місця, нові проявляються; перерваний — знімається й веде з видимого місця (М4); «менше руху» — стрибок (М10) |
| `tokens.css` | маркер простору на окремому елементі: `[data-space-color]:not(:root)` | крапка вкладки задачі з іншого простору має свій колір; таблиця дорівнює таблиці вікна (охоронець) |
| Охоронець `ds.css` | кроки `@keyframes` (`from`, `to`, `N%`) — без перевірки простору й примусу; назва анімації — лише `ds-*` | дихання вкладки — `@keyframes ds-breathe`, тривалість × `--ds-move` |
| `MOTION` | поле `loop` (подих циклічної анімації — стільки кроків `enter`), значення `animates: ["scroll"]` (твін прокрутки, не перехід CSS); «нічого не рухається ⇔ немає ні появи, ні зникнення» | 11 карток: `row-select`, `row-expand`, `row-drag`, `row-drag-cancel`, `tabs-switch`, `tabs-new`, `tabs-close`, `tabs-working`, `tabs-scroll`, `panel-open`, `panel-grip` |
| Еталон `ds-ref` | нескінченні анімації стають на кадр 0 перед знімком | 5 нових розділів × 2 простори; старі ключі й знімки — без змін |

Знахідки живих перевірок під час складання плану (вже враховано в блоках): `@starting-style` панелі грав і на першому кадрі сторінки (звідси `setPanelOpen`); згаслий привид лишався невидимим фіксованим шаром над сторінкою й змінював растр тіні тоста (звідси `display: none` з `allow-discrete` після згасання); п'ять станів рядка в один рядок таблиці розпирали вітрину до 1611 px (звідси варіант `row/selected`).

## Карта файлів

| Файл | Що | Завдання |
|---|---|---|
| `app/motion.js`, `tests/motion.test.mjs` | `flipKeyed` | 1 |
| `app/tokens.css`, `tests/ds-tokens.test.mjs` | маркер простору на елементі | 2 |
| `tests/_ds-css.mjs`, `tests/ds-css.test.mjs` | кроки `@keyframes` в охоронці | 3 |
| `app/ds-row.js`, `tests/ds-row.test.mjs` (нові); `app/ds.css`, `app/ds-gallery.js`, `app/ds.html`, `tests/ds-gallery.test.mjs` | рядок дерева, дерево, привид, лінія | 4 |
| `app/ds-tabs.js`, `tests/ds-tabs.test.mjs` (нові); ті самі чотири | вкладки | 5 |
| `app/ds-panel.js`, `tests/ds-panel.test.mjs` (нові); ті самі чотири | панель і ручка ширини | 6 |
| `app/ds-gallery.js`, `app/ds.html`, `tests/ds-gallery.test.mjs` | 11 карток `MOTION`, живі екземпляри, демо, «Replay» | 7 |
| `tests/live/ds-motion.test.mjs` | живі перевірки 11 карток і «менше руху» 2a | 8 |
| `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/*` | нескінченні анімації на кадр 0; еталон нових розділів | 9 |

Порти — ті самі смуги: вітрина `55100`, еталон `55200`, рух `55300`; нових живих файлів немає.

---

## Завдання 1: `flipKeyed` — FLIP списку за ключем (5.5)

**Файли:**
- Змінити: `tests/motion.test.mjs` (дописати), `app/motion.js`

- [ ] **Крок 0: передумова.** `node --test tests/motion.test.mjs` → `# pass 14`; `node --test tests/ds-*.test.mjs` → `# pass 70`.

- [ ] **Крок 1: тест.** Дописати в кінець `tests/motion.test.mjs`:

<!-- append: tests/motion.test.mjs -->
```js
/* ───── 2a: FLIP за ключем (спека компонентів, 5.5) ───── */
import { flipKeyed } from "../app/motion.js";

/** Підроблений контейнер: елементи з ключем `data-k`, рамки до і після `mutate`, записані виклики `animate`. */
function fakeList(before, after) {
  const make = (key, box) => {
    const el = {
      box, calls: [], anims: [],
      getAttribute: (name) => (name === "data-k" ? key : null),
      getBoundingClientRect: () => el.box,
      getAnimations: () => el.anims,
      animate(frames, opts) { const a = { frames, opts, id: opts.id, cancelled: false, cancel() { a.cancelled = true; } }; el.calls.push(a); return a; },
    };
    return el;
  };
  let els = Object.entries(before).map(([k, box]) => make(k, box));
  const root = { querySelectorAll: (sel) => { assert.equal(sel, "[data-k]"); return els; } };
  const mutate = () => {
    els = Object.entries(after).map(([k, box]) => els.find((e) => e.getAttribute("data-k") === k) ?? make(k, box));
    for (const e of els) e.box = after[e.getAttribute("data-k")];
  };
  return { root, mutate, get: (k) => els.find((e) => e.getAttribute("data-k") === k) };
}

test("flipKeyed: переміщені доїжджають зі старого місця, нові проявляються; крок і крива з опцій", () => {
  const l = fakeList({ a: { left: 0, top: 0 }, b: { left: 100, top: 0 } }, { a: { left: 0, top: 0 }, b: { left: 140, top: 0 }, c: { left: 100, top: 0 } });
  const out = flipKeyed(l.root, "data-k", l.mutate, { scale: 2 });
  assert.equal(out.length, 2);
  assert.equal(l.get("a").calls.length, 0, "на місці — без анімації");
  assert.deepEqual(l.get("b").calls[0].frames, [{ transform: "translate(-40px,0px)" }, { transform: "none" }]);
  assert.deepEqual(l.get("c").calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  for (const k of ["b", "c"]) {
    assert.equal(l.get(k).calls[0].opts.duration, 320, "крок 2 × scale 2");
    assert.equal(l.get(k).calls[0].opts.easing, "cubic-bezier(0.2,0.8,0.2,1)");
    assert.equal(l.get(k).calls[0].opts.id, "ds-flip");
  }
  const m = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 0, top: 60 } });
  flipKeyed(m.root, "data-k", m.mutate, {}, { step: 3, ease: "inOut" });
  assert.equal(m.get("a").calls[0].opts.duration, 240);
  assert.equal(m.get("a").calls[0].opts.easing, "cubic-bezier(0.6,0,0.2,1)");
});

test("flipKeyed: перерваний FLIP знято до зміни — новий веде з видимого місця (М4); чужі анімації не чіпає", () => {
  const l = fakeList({ a: { left: 30, top: 0 } }, { a: { left: 0, top: 0 } });
  const old = { id: "ds-flip", cancelled: false, cancel() { this.cancelled = true; } };
  const other = { id: "x", cancelled: false, cancel() { this.cancelled = true; } };
  l.get("a").anims.push(old, other);
  flipKeyed(l.root, "data-k", l.mutate, {});
  assert.equal(old.cancelled, true);
  assert.equal(other.cancelled, false);
  assert.deepEqual(l.get("a").calls[0].frames[0], { transform: "translate(30px,0px)" });
});

test("flipKeyed: менше руху (М10) — нові лише проявляються, переміщені стрибають; з fadeMoved — стрибок і згасання кроку 1", () => {
  const still = { move: 0 };
  const l = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 50, top: 0 }, b: { left: 0, top: 0 } });
  const out = flipKeyed(l.root, "data-k", l.mutate, still);
  assert.equal(l.get("a").calls.length, 0);
  assert.deepEqual(out.map((a) => a.frames), [[{ opacity: 0 }, { opacity: 1 }]]);
  const f = fakeList({ a: { left: 0, top: 0 } }, { a: { left: 50, top: 0 } });
  flipKeyed(f.root, "data-k", f.mutate, still, { fadeMoved: true });
  assert.deepEqual(f.get("a").calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(f.get("a").calls[0].opts.duration, 100);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/motion.test.mjs` → FAIL: `SyntaxError: The requested module '../app/motion.js' does not provide an export named 'flipKeyed'`.

- [ ] **Крок 3: помічник.** У `app/motion.js` — шапка:

<!-- replace: app/motion.js -->
Знайти:
```js
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й три помічники — `swap` (зміна DOM у View Transition),
 * `tween` (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове).
```
Замінити на:
```js
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й чотири помічники — `swap` (зміна DOM у View Transition),
 * `tween` (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове), `flipKeyed` (FLIP списку за
 * ключем: нові проявляються, решта доїжджає — вкладки, коментарі).
```

і дописати в кінець:

<!-- append: app/motion.js -->
```js
/** Позначка анімацій `flipKeyed`: наступний FLIP знімає саме їх (і нічиїх інших), щоб вести з поточного місця. */
const FLIP_ID = "ds-flip";

/**
 * FLIP за ключем (спека компонентів, 5.5): замір кожного елемента з атрибутом `attr` у `root` → `mutate()` (зазвичай
 * перемальовка `innerHTML`) → кожен, кого знайдено за тим самим значенням ключа, доїжджає `transform` зі свого старого
 * місця; новий ключ проявляється (`opacity`). Перерване веде з того місця, де елемент зараз (М4): замір бере видиме
 * положення разом із поточною анімацією FLIP, а саму її знято до зміни. Під «менше руху» переміщень нема (М10): нові
 * лише проявляються, а з `fadeMoved` — і переміщені (стрибок + згасання кроку 1). `step` / `ease` — крок тривалості й
 * крива токена (5.4: вкладки — 2 / `out`, картки коментарів — 3 / `out`). Повертає масив анімацій.
 */
export function flipKeyed(root, attr, mutate, env, { step = 2, ease = "out", fadeMoved = false } = {}) {
  const keyed = () => [...root.querySelectorAll(`[${attr}]`)];
  const before = new Map();
  for (const el of keyed()) {
    before.set(el.getAttribute(attr), el.getBoundingClientRect());
    for (const a of el.getAnimations?.() ?? []) if (a.id === FLIP_ID) a.cancel();
  }
  mutate();
  const move = canMove(env), scale = env.scale ?? 1, out = [];
  const run = (el, frames, ms) => out.push(el.animate(frames, { duration: ms, easing: cssCurve(ease), id: FLIP_ID }));
  for (const el of keyed()) {
    if (typeof el.animate !== "function") continue;
    const a = before.get(el.getAttribute(attr));
    if (!a) { run(el, [{ opacity: 0 }, { opacity: 1 }], duration(step, scale)); continue; }
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (move) run(el, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], duration(step, scale));
    else if (fadeMoved) run(el, [{ opacity: 0 }, { opacity: 1 }], duration(1, scale));
  }
  return out;
}
```

- [ ] **Крок 4: зелений.** `node --test tests/motion.test.mjs` → `# pass 17`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/motion.test.mjs app/motion.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): flipKeyed — FLIP списку за ключем: нові проявляються, решта доїжджає; перерваний веде з видимого місця, менше руху — стрибок (5.5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/motion.test.mjs app/motion.js
  ```

- [ ] **Крок 6: свідок** (не знімати перерваний FLIP):
  ```bash
  perl -pi -e 's/if \(a\.id === FLIP_ID\) a\.cancel\(\);/if (a.id === FLIP_ID) void a;/' app/motion.js && node --test tests/motion.test.mjs; git checkout -- app/motion.js
  ```
  Очікувано: `not ok … flipKeyed: перерваний FLIP знято до зміни — новий веде з видимого місця (М4)…`, `# fail 1`.

---

## Завдання 2: маркер простору на окремому елементі

Крапка вкладки задачі з іншого простору мусить мати колір свого простору, а не вікна. `--ds-marker` рахується з `--ds-space-h` / `--ds-space-c`, а ті задано лише на `:root[data-space-color]`. Ще одна таблиця на `[data-space-color]:not(:root)` дає елементу свої відтінок і хрому; формула маркера та сама. Наявні правила `:root[…]` лишаються як є — їх читає `tests/_ds-eval.mjs`.

**Файли:**
- Змінити: `tests/ds-tokens.test.mjs` (дописати), `app/tokens.css`

- [ ] **Крок 1: тест.** Дописати в кінець `tests/ds-tokens.test.mjs`:

<!-- append: tests/ds-tokens.test.mjs -->
```js
/* ───── Компоненти, партія 2a: маркер простору на елементі ───── */
test("маркер на елементі: таблиця `[data-space-color]:not(:root)` дорівнює таблиці вікна, формула `--ds-marker` — та сама", () => {
  const rule = (sel) => {
    const i = TOKENS.indexOf(`${sel}{`);
    assert.ok(i >= 0, `немає правила ${sel}`);
    return TOKENS.slice(i + sel.length + 1, TOKENS.indexOf("}", i));
  };
  for (const n of SPACES) {
    const root = rule(`:root[data-space-color="space-${n}"]`);
    assert.equal(rule(`[data-space-color="space-${n}"]:not(:root)`), root, `простір ${n}`);
  }
  const formula = (TOKENS.match(/^\s*--ds-marker:([^;]+);/m) || [])[1];
  assert.ok(formula, "немає --ds-marker вікна");
  assert.equal(rule("[data-space-color]:not(:root)"), `--ds-marker:${formula}`);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-tokens.test.mjs` → `# pass 15`, `# fail 1`: `маркер на елементі…` — `немає правила [data-space-color="space-1"]:not(:root)`.

- [ ] **Крок 3: таблиця.** У `app/tokens.css`:

<!-- replace: app/tokens.css -->
Знайти:
```css
/* reduced motion: час лишається (згасання й далі кажуть «стан змінився»), відстань — нуль */
```
Замінити на:
```css
/* Маркер простору на окремому елементі — крапка вкладки задачі з іншого простору (компоненти, партія 2): атрибут
   `data-space-color` на самому елементі дає його відтінок і хрому, а `--ds-marker` рахується тією ж формулою, що й у
   вікна. Решта токенів успадковується з вікна. Таблиця дорівнює `:root[data-space-color]` вище — охоронець звіряє. */
[data-space-color]:not(:root){--ds-marker:oklch(.76 calc(var(--ds-space-c)*1.25) var(--ds-space-h))}
[data-space-color="space-1"]:not(:root){--ds-space-h:162;--ds-space-c:.05}
[data-space-color="space-2"]:not(:root){--ds-space-h:240;--ds-space-c:.07}
[data-space-color="space-3"]:not(:root){--ds-space-h:80;--ds-space-c:.08}
[data-space-color="space-4"]:not(:root){--ds-space-h:30;--ds-space-c:.08}
[data-space-color="space-5"]:not(:root){--ds-space-h:300;--ds-space-c:.07}
[data-space-color="space-6"]:not(:root){--ds-space-h:200;--ds-space-c:.06}

/* reduced motion: час лишається (згасання й далі кажуть «стан змінився»), відстань — нуль */
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-tokens.test.mjs` → `# pass 16`; `node --test tests/ds-*.test.mjs` → `# pass 71`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-tokens.test.mjs app/tokens.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): маркер простору на окремому елементі — [data-space-color]:not(:root) з тією самою таблицею й формулою, що у вікна" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-tokens.test.mjs app/tokens.css
  ```

- [ ] **Крок 6: свідок** (розійшлася таблиця простору 4):
  ```bash
  perl -pi -e 's/(\[data-space-color="space-4"\]:not\(:root\)\{--ds-space-h:)30/${1}31/' app/tokens.css && node --test tests/ds-tokens.test.mjs; git checkout -- app/tokens.css
  ```
  Очікувано: `not ok … маркер на елементі: таблиця … дорівнює таблиці вікна…`, `# fail 1`.

---

## Завдання 3: охоронець `ds.css` — кроки `@keyframes`

Дихання точки «працює» — анімація CSS. Кроки `from` / `to` / `N%` — не селектори: правило простору (`.ds-*`) і пари примусу до них не застосовні. Значення в кроках перевіряються, як усі інші. Назва анімації — лише `ds-*`, щоб не зіткнутися з анімаціями застосунку.

**Файли:**
- Змінити: `tests/ds-css.test.mjs` (дописати), `tests/_ds-css.mjs`

- [ ] **Крок 1: тест.** Дописати в кінець `tests/ds-css.test.mjs`:

<!-- append: tests/ds-css.test.mjs -->
```js
/* ───── 2a: кроки @keyframes (дихання стану агента на вкладці) ───── */
test("зразки: кроки @keyframes — значення перевіряються, простір і примус ні; назва анімації — лише ds-*", () => {
  assert.deepEqual(kinds("@keyframes ds-a{to{opacity:var(--_low)}}"), []);
  assert.deepEqual(kinds("@keyframes ds-a{from,50%{opacity:1}to{opacity:.4}}"), ["literal"]);
  assert.deepEqual(kinds("@keyframes ds-a{to{transform:translateX(var(--_x))}}"), ["move"]);
  assert.deepEqual(kinds("@keyframes spin{to{opacity:0}}"), ["keyframes"]);
  assert.deepEqual(kinds("from{color:var(--ds-fg-1)}.x{color:var(--ds-fg-1)}"), ["scope"], "поза @keyframes крок не рятує сусіда");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-css.test.mjs` → `# pass 6`, `# fail 1`: `зразки: кроки @keyframes…` — охоронець бачить у кроках порушення простору (`[ 'scope' ]` замість `[]`).

- [ ] **Крок 3: охоронець.** У `tests/_ds-css.mjs`:

<!-- replace: tests/_ds-css.mjs -->
Знайти:
```js
export function cssViolations(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue;
    for (const part of splitSelectors(selector)) {
```
Замінити на:
```js
/** Крок `@keyframes`: `from`, `to`, `40%` або їх перелік через кому. */
const KEYFRAME_STEP = /^(?:from|to|\d+(?:\.\d+)?%)(?:\s*,\s*(?:from|to|\d+(?:\.\d+)?%))*$/;

export function cssViolations(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const k of clean.matchAll(/@keyframes\s+([\w-]+)/g)) if (!k[1].startsWith("ds-")) out.push(`keyframes: ${k[1]}`);
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue;
    /* Крок `@keyframes` — не селектор: простір і примус до нього не стосуються, значення перевіряються так само. */
    for (const part of KEYFRAME_STEP.test(selector) ? [] : splitSelectors(selector)) {
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-css.test.mjs` → `# pass 7`; `node --test tests/ds-*.test.mjs` → `# pass 72`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-css.test.mjs tests/_ds-css.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): охоронець ds.css знає кроки @keyframes — значення перевіряє, простір і примус ні; назва анімації лише ds-*" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-css.test.mjs tests/_ds-css.mjs
  ```

- [ ] **Крок 6: свідок** (кроки знову як селектори):
  ```bash
  perl -pi -e 's/KEYFRAME_STEP\.test\(selector\) \? \[\] : //' tests/_ds-css.mjs && node --test tests/ds-css.test.mjs; git checkout -- tests/_ds-css.mjs
  ```
  Очікувано: `not ok … зразки: кроки @keyframes…`, `# fail 1`.

---

## Завдання 4: рядок дерева, дерево, привид, лінія вставки

Рядок — 32 заввишки, відступ 16 на рівень (глибше за `MAX_INDENT` = 7 не росте, як `shell-panel.js`), шеврон лише з дітьми (без дітей — місце лишається, назви не стрибають), назва з трикрапкою й тултіпом лише коли обрізана, бейджі, лічильник, дії під курсором і з фокусом. `role="treeitem"` з `aria-level`, `aria-selected`, `aria-expanded` (лише з дітьми), roving `tabindex`; відкрита сторінка — ще й `aria-current="page"`. Клавіатуру дерева й жест перетягування веде застосунок; шар дає `setExpanded` (від клавіш — стрибок, М3), привид (іде за вказівником 1:1, зʼявляється одразу, гасне й виходить із розкладки) і лінію вставки (перескакує, проявляється).

**Файли:**
- Створити: `tests/ds-row.test.mjs`, `app/ds-row.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати), `app/ds.html`

- [ ] **Крок 1: тест.** Створити `tests/ds-row.test.mjs`:

<!-- file: tests/ds-row.test.mjs -->
```js
/* Рядок дерева (спека компонентів, 3.2): treeitem з рівнем, вибором і розгорнутістю лише коли є діти; відступ не глибше
   MAX_INDENT; дії — кнопки лише з іконкою; екранування; жодного власного тексту. Дерево, привид і лінія вставки;
   `setExpanded` — стрибок від клавіш (5.4, М3). */
import assert from "node:assert/strict";
import test from "node:test";
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded, MAX_INDENT } from "../app/ds-row.js";
import { textOf } from "./_ds-html.mjs";

test("рядок: treeitem, рівень з 1, вибір, відкрита сторінка, шеврон лише з дітьми, attrs на корені", () => {
  const html = rowHTML({ name: "Budgets", depth: 2, chevron: "open", chevronLabel: "Collapse", selected: true, attrs: 'data-page="p1"' });
  assert.match(html, /^<div class="ds-row" role="treeitem" aria-level="3" aria-selected="true" aria-current="page" aria-expanded="true" tabindex="-1" style="--_d:2" data-page="p1">/);
  assert.match(html, /<button type="button" class="ds-row__chev" tabindex="-1" aria-label="Collapse" data-tip="Collapse">/);
  const leaf = rowHTML({ name: "Leaf" });
  assert.doesNotMatch(leaf, /aria-expanded/);
  assert.match(leaf, /<span class="ds-row__chev ds-row__chev--none" aria-hidden="true"><\/span>/);
  assert.match(rowHTML({ name: "A", tabbable: true }), /tabindex="0"/);
  assert.throws(() => rowHTML({ name: "A", chevron: "closed" }), /chevronLabel/);
  assert.throws(() => rowHTML({ name: "A", chevron: "half", chevronLabel: "x" }));
});

test("рядок: вибраний серед кількох — модифікатор і aria-selected; відступ не глибше MAX_INDENT", () => {
  assert.match(rowHTML({ name: "A", multi: true }), /^<div class="ds-row ds-row--multi" role="treeitem" aria-level="1" aria-selected="true" tabindex/);
  assert.match(rowHTML({ name: "A", multi: true, selected: true }), /^<div class="ds-row" /);
  assert.match(rowHTML({ name: "A", depth: 12 }), new RegExp(`aria-level="13"[^>]*style="--_d:${MAX_INDENT}"`));
  assert.match(rowHTML({ name: "A", depth: "x" }), /aria-level="1"/);
});

test("рядок: назва екранується, тултіп лише коли обрізана; бейджі вкладені; лічильник; дії під курсором", () => {
  const html = rowHTML({ name: "<b>", badges: [{ text: "3", tone: "warn" }], count: 12,
    actions: [{ label: "Page actions", icon: "dots", attrs: 'data-act="pagemenu"' }] });
  assert.match(html, /<span class="ds-row__name" data-tip-overflow>&lt;b&gt;<\/span>/);
  assert.match(html, /class="ds-badge ds-badge--warn ds-badge--sm"/);
  assert.match(html, /<span class="ds-row__count">12<\/span>/);
  assert.match(html, /<span class="ds-row__acts"><button type="button" class="ds-btn ds-btn--ghost ds-btn--xs ds-btn--icon" aria-label="Page actions" data-tip="Page actions" data-act="pagemenu">/);
  assert.equal(textOf(rowHTML({ name: "Budgets", count: 2 })), "Budgets2", "жодного власного тексту");
});

test("дерево, привид і лінія: підпис дерева обовʼязковий; привид і лінія — aria-hidden", () => {
  assert.equal(treeHTML({ label: "Pages", rowsHTML: "<i></i>" }), '<div class="ds-tree" role="tree" aria-label="Pages"><i></i></div>');
  assert.throws(() => treeHTML({}));
  assert.match(rowGhostHTML({ name: "A & B", count: 3 }), /^<div class="ds-row-ghost" aria-hidden="true">.*A &amp; B.*ds-badge--accent/);
  assert.equal(rowLineHTML(), '<div class="ds-row-line" aria-hidden="true"></div>');
});

test("setExpanded: від клавіш — стрибок (перехід шеврона вимкнено на одну зміну стилю), від миші — перехід; рядок без дітей не змінюється", () => {
  const log = [];
  const icon = { style: { set transition(v) { log.push(`transition=${v}`); } }, getBoundingClientRect() { log.push("flush"); } };
  const attrs = { "aria-expanded": "false" };
  const chev = { querySelector: () => icon, setAttribute: (k, v) => log.push(`${k}=${v}`) };
  const row = { hasAttribute: (k) => k in attrs, setAttribute: (k, v) => { attrs[k] = v; log.push(`row ${k}=${v}`); }, querySelector: () => chev };
  setExpanded(row, true, { how: "key", label: "Collapse" });
  assert.deepEqual(log, ["transition=none", "row aria-expanded=true", "aria-label=Collapse", "data-tip=Collapse", "flush", "transition="]);
  log.length = 0;
  setExpanded(row, false);
  assert.deepEqual(log, ["row aria-expanded=false"]);
  setExpanded({ hasAttribute: () => false, setAttribute: () => { throw new Error("leaf changed"); } }, true);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-row.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-row.js'`.

- [ ] **Крок 3: будівники.** Створити `app/ds-row.js`:

<!-- file: app/ds-row.js -->
```js
/**
 * Рядок дерева дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): 32 заввишки, відступ 16 на рівень (глибше
 * за `MAX_INDENT` не росте), шеврон, іконка, назва з трикрапкою й тултіпом лише коли її обрізано, бейджі, лічильник, дії
 * під курсором. `role="treeitem"` з `aria-level`, `aria-selected`, `aria-expanded` (лише коли є діти) і roving
 * `tabindex`; відкрита сторінка — ще й `aria-current="page"`. Клавіатуру дерева й жест перетягування веде застосунок
 * (`app.js`); тут — вигляд привида й лінії вставки, а розгортання з клавіатури — стрибком (М3): `setExpanded`.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";

/** Глибше за цей рівень відступ не росте: у вузькій панелі назва інакше зникла б (як `shell-panel.js`). */
export const MAX_INDENT = 7;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/**
 * `chevron`: `"open"`, `"closed"` або `null` (немає дітей — місце лишається, назви не стрибають); `chevronLabel` —
 * підпис шеврона («Розгорнути» / «Згорнути»). `selected` — відкрита сторінка, `multi` — у вибраних. `badges` — опції
 * `badgeHTML` (розмір — вкладений), `actions` — `[{ label, icon, attrs }]`: кнопки лише з іконкою, видимі під курсором
 * і з фокусом у рядку.
 */
export function rowHTML({
  name = "", icon = "page", depth = 0, chevron = null, chevronLabel = "", selected = false, multi = false,
  badges = [], count = null, actions = [], tabbable = false, attrs = "",
} = {}) {
  if (chevron != null && chevron !== "open" && chevron !== "closed") throw new RangeError(`row chevron: ${chevron}`);
  if (chevron && !chevronLabel) throw new Error("row chevron needs a chevronLabel");
  const d = Math.max(0, Math.trunc(Number(depth) || 0));
  const chev = chevron
    ? `<button type="button" class="ds-row__chev" tabindex="-1" aria-label="${esc(chevronLabel)}" data-tip="${esc(chevronLabel)}">${ico("chevright", 14)}</button>`
    : '<span class="ds-row__chev ds-row__chev--none" aria-hidden="true"></span>';
  const tail = badges.map((b) => badgeHTML({ ...b, size: "sm" })).join("")
    + (count != null && count !== "" ? `<span class="ds-row__count">${esc(count)}</span>` : "")
    + (actions.length ? `<span class="ds-row__acts">${actions.map((a) => buttonHTML({ label: a.label, icon: a.icon,
      iconOnly: true, kind: "ghost", size: "xs", attrs: a.attrs ?? "" })).join("")}</span>` : "");
  const aria = `role="treeitem" aria-level="${d + 1}" aria-selected="${!!(selected || multi)}"`
    + (selected ? ' aria-current="page"' : "") + (chevron ? ` aria-expanded="${chevron === "open"}"` : "");
  return `<div class="ds-row${multi && !selected ? " ds-row--multi" : ""}" ${aria} tabindex="${tabbable ? 0 : -1}"`
    + ` style="--_d:${Math.min(d, MAX_INDENT)}"${extra(attrs)}>${chev}${ico(icon, 16)}`
    + `<span class="ds-row__name" data-tip-overflow>${esc(name)}</span>${tail}</div>`;
}

/** Дерево — `role="tree"` з підписом; у ньому ж стоїть лінія вставки (`rowLineHTML`), тому воно — точка відліку. */
export function treeHTML({ label = "", rowsHTML = "", attrs = "" } = {}) {
  if (!label) throw new Error("tree needs a label (aria-label)");
  return `<div class="ds-tree" role="tree" aria-label="${esc(label)}"${extra(attrs)}>${rowsHTML}</div>`;
}

/**
 * Привид рядка, що його тягнуть: іде за вказівником 1:1 (`transform` ставить жест), зʼявляється одразу, гасне класом
 * `ds-row-ghost--gone` і після згасання виходить із розкладки — інакше невидимий фіксований шар лишався б над сторінкою.
 */
export function rowGhostHTML({ name = "", icon = "page", count = null, attrs = "" } = {}) {
  return `<div class="ds-row-ghost" aria-hidden="true"${extra(attrs)}>${ico(icon, 16)}<span class="ds-row-ghost__name">${esc(name)}</span>`
    + `${count != null && count !== "" ? badgeHTML({ text: String(count), tone: "accent", size: "sm" }) : ""}</div>`;
}

/** Лінія вставки: стоїть у дереві, місце (`top`) ставить жест — перескакує за вказівником; проявляється класом `ds-row-line--on`. */
export function rowLineHTML({ attrs = "" } = {}) {
  return `<div class="ds-row-line" aria-hidden="true"${extra(attrs)}></div>`;
}

/**
 * Розгорнути чи згорнути рядок: `aria-expanded`, поворот шеврона і, коли дано, новий підпис шеврона. Від клавіш
 * (`how: "key"`) — стрибком (М3): перехід шеврона вимкнено на одну зміну стилю. Дітей показує застосунок — одразу, без
 * анімації висоти (5.4). Рядок без дітей (`aria-expanded` немає) не змінюється.
 */
export function setExpanded(row, open, { how = "pointer", label = null } = {}) {
  if (!row.hasAttribute("aria-expanded")) return;
  const chev = row.querySelector(".ds-row__chev");
  const icon = chev?.querySelector(".ico");
  if (how === "key" && icon) icon.style.transition = "none";
  row.setAttribute("aria-expanded", String(!!open));
  if (label && chev) { chev.setAttribute("aria-label", label); chev.setAttribute("data-tip", label); }
  if (how === "key" && icon) {
    void icon.getBoundingClientRect();   // застосувати поворот без переходу, перш ніж повернути перехід
    icon.style.transition = "";
  }
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-row.test.mjs` → `# pass 5`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  paletteHTML: "palette", paletteListHTML: "palette",
};
```
Замінити на:
```js
  paletteHTML: "palette", paletteListHTML: "palette",
  rowHTML: "row", treeHTML: "tree", rowGhostHTML: "tree", rowLineHTML: "tree",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
/* ───── 2a: складені — рядок дерева, вкладки, панель ───── */
test("рядок дерева й дерево: стани зі спеки, тека, листок, бейджі, глибина, «всередину», перетягування", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("row", "page", s), `row page ${s}`);
  for (const s of ["current", "multi"]) assert.ok(has("row", "selected", s), `row selected ${s}`);
  for (const v of ["folder", "leaf", "badges", "deep", "drop"]) assert.ok(has("row", v), `row ${v}`);
  assert.ok(has("tree", "pages"));
  for (const s of ["line", "ghost", "gone"]) assert.ok(has("tree", "drag", s), `tree drag ${s}`);
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 10`, `# fail 2`: `кожен будівник з app/ds-*.js має компонент у вітрині` (будівник без випадку: `rowGhostHTML`, `rowHTML`, `rowLineHTML`, `treeHTML`) і `рядок дерева й дерево…` (`row page rest`).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { paletteHTML, attachPalette } from "./ds-palette.js";
```
Замінити на:
```js
import { paletteHTML, attachPalette } from "./ds-palette.js";
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded } from "./ds-row.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases()]);
```
Замінити на:
```js
/* ───── Складені (партія 2a): рядок дерева, вкладки, панель ───── */
const ROW = { name: "Budgets", icon: "page", chevron: "closed", chevronLabel: "Expand", count: 3, actions: [{ label: "Page actions", icon: "dots" }] };
const lineOn = (html) => html.replace('class="ds-row-line"', 'class="ds-row-line ds-row-line--on"');
const ghostGone = (html) => html.replace('class="ds-row-ghost"', 'class="ds-row-ghost ds-row-ghost--gone"');
const PAGE_ROWS = () => rowHTML({ name: "Overview", selected: true }) + rowHTML({ name: "Budgets" })
  + rowHTML({ name: "Archive", icon: "folder", chevron: "closed", chevronLabel: "Expand" });

function rowCases() {
  const row = rowHTML(ROW);
  return [
    ...["rest", "hover", "focus"].map((state) => ({ component: "row", variant: "page", state, html: at(row, state) })),
    { component: "row", variant: "selected", state: "current", html: rowHTML({ ...ROW, selected: true }) },
    { component: "row", variant: "selected", state: "multi", html: rowHTML({ ...ROW, multi: true }) },
    { component: "row", variant: "folder", state: "open", html: rowHTML({ name: "Reports", icon: "folder", chevron: "open", chevronLabel: "Collapse", count: 12 }) },
    { component: "row", variant: "leaf", state: "rest", html: rowHTML({ name: "Quarterly budget review — final numbers for the board", depth: 1 }) },
    { component: "row", variant: "badges", state: "rest", html: rowHTML({ name: "Taxes", depth: 2,
      badges: [{ text: "2", tone: "warn", attrs: 'role="img" aria-label="2 new comments"' }, { text: "Edited" }] }) },
    { component: "row", variant: "deep", state: "rest", html: rowHTML({ name: "Level nine", depth: 8 }) },
    { component: "row", variant: "drop", state: "inside", html: rowHTML({ ...ROW, name: "Archive", icon: "folder", attrs: 'data-drop="inside"' }) },
    { component: "tree", variant: "pages", state: "rest", html: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() }) },
    { component: "tree", variant: "drag", state: "line", html: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() + lineOn(rowLineHTML({ attrs: 'style="top:32px"' })) }) },
    { component: "tree", variant: "drag", state: "ghost", html: rowGhostHTML({ name: "Budgets", count: 2 }) },
    { component: "tree", variant: "drag", state: "gone", html: ghostGone(rowGhostHTML({ name: "Budgets" })) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 77`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-row`, `ds-row--multi`, `ds-row-ghost`, `ds-row-line`, `ds-row__chev`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Рядок дерева ───── */
.ds-tree{position:relative;display:grid;gap:1px}
.ds-row{--_h:var(--ds-ctl);--_step:16px;--_chev:20px;--_mix:8%;--_ring:35%;box-sizing:border-box;display:flex;align-items:center;gap:var(--ds-g-3);
  height:var(--_h);padding:0 var(--ds-g-3) 0 calc(var(--ds-g-2) + var(--_d,0)*var(--_step));border-radius:var(--ds-r-2);outline:0;
  color:var(--ds-fg-2);font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3);
  cursor:pointer;user-select:none}
.ds-row>.ico{flex:none;color:var(--ds-fg-3)}
.ds-row>.ds-badge{flex:none}
.ds-row:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover);color:var(--ds-fg-1)}
.ds-row:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-row[aria-selected="true"]{background:var(--ds-selected);color:var(--ds-fg-1)}
.ds-row--multi[aria-selected="true"]{background:color-mix(in oklch,var(--ds-accent) var(--_mix),transparent);
  box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--ds-accent) var(--_ring),transparent)}
.ds-row[aria-current="page"]>.ds-row__name{font-weight:var(--ds-fw-2)}
.ds-row[data-drop="inside"]{background:var(--ds-selected);box-shadow:inset 0 0 0 1px var(--ds-accent)}
.ds-row__chev{--_turn:90deg;display:inline-grid;place-items:center;flex:none;width:var(--_chev);height:var(--_chev);padding:0;border:0;
  border-radius:var(--ds-r-1);background:none;color:var(--ds-fg-3);cursor:pointer}
.ds-row__chev:is(:hover,[data-ds-force~="hover"]){background:var(--ds-press);color:var(--ds-fg-1)}
.ds-row__chev>.ico{transition:transform calc(var(--ds-d-1)*var(--ds-move)) var(--ds-ease-out)}
.ds-row[aria-expanded="true"]>.ds-row__chev>.ico{transform:rotate(var(--_turn))}
.ds-row__chev--none{cursor:inherit}
.ds-row__name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-row__count{flex:none;color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-variant-numeric:tabular-nums}
.ds-row__acts{display:inline-flex;flex:none;opacity:0}
.ds-row:is(:hover,[data-ds-force~="hover"])>.ds-row__acts,.ds-row:is(:focus-within,[data-ds-force~="focus"])>.ds-row__acts{opacity:1}
.ds-row-ghost{--_max:240px;box-sizing:border-box;position:fixed;z-index:var(--ds-z-pop);top:0;left:0;display:inline-flex;align-items:center;
  gap:var(--ds-g-3);max-width:var(--_max);height:var(--ds-h-2);padding:0 var(--ds-g-4);border-radius:var(--ds-r-2);background:var(--ds-bg-overlay);
  box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);
  line-height:var(--ds-lh-3);pointer-events:none}
.ds-row-ghost>.ico{flex:none;color:var(--ds-fg-3)}
.ds-row-ghost__name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-row-ghost--gone{display:none;opacity:0;transition:opacity var(--ds-d-1) var(--ds-ease-in),display var(--ds-d-1) allow-discrete}
.ds-row-line{position:absolute;top:0;right:0;left:0;height:2px;border-radius:var(--ds-r-full);background:var(--ds-accent);pointer-events:none;
  opacity:0;transition:opacity var(--ds-d-1) var(--ds-ease-in)}
.ds-row-line--on{opacity:1;transition-timing-function:var(--ds-ease-out)}
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-dl dd{margin:0}
```
Замінити на:
```html
  .g-dl dd{margin:0}
  .g-cell>.ds-row,.g-cell>.ds-tree{width:280px}
  .g-cell>.ds-row-ghost{position:static}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 78`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-row.test.mjs app/ds-row.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): рядок дерева — treeitem із рівнем, вибором і шевроном, дерево, привид і лінія вставки, setExpanded (від клавіш стрибком); випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-row.test.mjs app/ds-row.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html
  ```

- [ ] **Крок 12: свідок** (шеврон від клавіш крутиться переходом):
  ```bash
  perl -pi -e 's/if \(how === "key" && icon\) icon\.style\.transition = "none";/if (false) icon.style.transition = "none";/' app/ds-row.js && node --test tests/ds-row.test.mjs; git checkout -- app/ds-row.js
  ```
  Очікувано: `not ok … setExpanded: від клавіш — стрибок…`, `# fail 1`.

---

## Завдання 5: вкладки

Смуга 40, вкладка 32 завширшки до 220, крапка-маркер простору задачі (завдання 2), стан агента іконкою з підписом (ті самі стани, що в острівці: `working`, `waiting`, `blocked`, `done`; «працює» ще й дихає, М11), нові коментарі — бурштиновий бейдж (99+), хрестик 24 із ціллю 28. Вкладка веде на іншу задачу (навігація, як `tabs-view.js`), тож це `nav` з `aria-current="page"`, а не `tablist`. Прихований хрестик тримає місце — наведення не зсуває сусідів (М7). `attachTabs` перемальовує список через `flipKeyed` і прокручує смугу до активної твіном.

**Файли:**
- Створити: `tests/ds-tabs.test.mjs`, `app/ds-tabs.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати)

- [ ] **Крок 1: тест.** Створити `tests/ds-tabs.test.mjs`:

<!-- file: tests/ds-tabs.test.mjs -->
```js
/* Вкладки (спека компонентів, 3.2): навігація, а не tablist — активна несе aria-current; маркер простору, стан агента
   іконкою з підписом (М11), нові — бейдж; хрестик і «+» з підписами; ключі FLIP (5.5); жодного власного тексту. */
import assert from "node:assert/strict";
import test from "node:test";
import { tabsHTML, tabListHTML, TAB_STATES } from "../app/ds-tabs.js";
import { textOf } from "./_ds-html.mjs";

test("вкладки: навігація з підписом, не tablist; активна — aria-current; «+» — кнопка з підписом і ключем FLIP", () => {
  const html = tabsHTML({ label: "Tasks", addLabel: "Open task", tabs: [
    { id: "t1", name: "Budgets", active: true, closeLabel: "Close Budgets" }, { id: "t2", name: "Taxes", closeLabel: "Close Taxes" }] });
  assert.match(html, /^<nav class="ds-tabs" aria-label="Tasks"><div class="ds-tabs__list">/);
  assert.doesNotMatch(html, /role="tab/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /<div class="ds-tab" data-flip="tab:t1" data-tab="t1"><button type="button" class="ds-tab__main" aria-current="page">/);
  assert.match(html, /aria-label="Open task" data-tip="Open task" data-flip="add">/);
  assert.match(html, /<button type="button" class="ds-tab__close" aria-label="Close Taxes" data-tip="Close Taxes">/);
  assert.throws(() => tabsHTML({ addLabel: "x" }));
  assert.throws(() => tabsHTML({ label: "x" }));
  assert.throws(() => tabListHTML([{ id: "a", name: "A" }]), /closeLabel/);
  assert.throws(() => tabListHTML([{ name: "A", closeLabel: "x" }]), /id/);
});

test("вкладка: маркер простору, стан агента іконкою з підписом, нові — бурштиновий бейдж із підписом і 99+", () => {
  const one = (t) => tabListHTML([{ id: "a", name: "A", closeLabel: "Close", ...t }]);
  assert.match(one({ space: "space-4" }), /<span class="ds-tab__marker" data-space-color="space-4" aria-hidden="true"><\/span>/);
  assert.match(one({}), /<span class="ds-tab__marker" aria-hidden="true"><\/span>/);
  for (const state of TAB_STATES) {
    assert.match(one({ state, stateLabel: `Agent ${state}` }), new RegExp(`<span class="ds-tab__state ds-tab__state--${state}" role="img" aria-label="Agent ${state}"><svg`));
  }
  assert.match(one({ news: 120, newsLabel: "120 new" }), /class="ds-badge ds-badge--warn ds-badge--sm" role="img" aria-label="120 new">99\+<\/span>/);
  assert.doesNotMatch(one({ news: 0 }), /ds-badge/);
  assert.throws(() => one({ space: "space-9" }));
  assert.throws(() => one({ state: "sleeping", stateLabel: "x" }));
  assert.throws(() => one({ state: "working" }), /stateLabel/);
  assert.throws(() => one({ news: 2 }), /newsLabel/);
});

test("вкладка: назва екранується, тултіп лише коли обрізана; attrs — на кнопці вкладки, closeAttrs — на хрестику; без власного тексту", () => {
  const html = tabListHTML([{ id: 'a"b', name: "<i>", closeLabel: "Close", attrs: 'data-act="tab"', closeAttrs: 'data-act="tabclose"' }]);
  assert.match(html, /data-tab="a&quot;b"/);
  assert.match(html, /<span class="ds-tab__name" data-tip-overflow>&lt;i&gt;<\/span>/);
  assert.match(html, /class="ds-tab__main" data-act="tab">/);
  assert.match(html, /data-tip="Close" data-act="tabclose">/);
  assert.equal(textOf(tabListHTML([{ id: "a", name: "Budgets", closeLabel: "Close" }])), "Budgets");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-tabs.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-tabs.js'`.

- [ ] **Крок 3: будівники й контролер.** Створити `app/ds-tabs.js`:

<!-- file: app/ds-tabs.js -->
```js
/**
 * Вкладки дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): смуга 40, вкладка 32 завширшки до 220, маркер
 * простору задачі, стан агента іконкою (працює — ще й дихає, М11), лічильник нових, хрестик 24 із ціллю 28. Вкладка веде
 * на іншу задачу (навігація), а не перемикає панель на сторінці, тож це не `tablist`: активна несе
 * `aria-current="page"` (як `tabs-view.js`). Перемальовка (`render`) — FLIP за ключем `data-flip`: нова проявляється,
 * сусіди й «+» доїжджають; закриття спершу гасить вкладку, потім сусіди доїжджають. Наведення й перемикання — миттєві.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { buttonHTML } from "./ds-button.js";
import { flipKeyed, tween, duration, cssCurve, canMove, EASE } from "./motion.js";

/** Стан агента на вкладці — ті самі, що в острівці (`claude-status.js`). */
export const TAB_STATES = Object.freeze(["working", "waiting", "blocked", "done"]);
const STATE_ICON = Object.freeze({ working: "dot", waiting: "help", blocked: "warn", done: "check" });
const SPACES = ["space-1", "space-2", "space-3", "space-4", "space-5", "space-6"];

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/**
 * Одна вкладка. `space` — простір задачі (`space-1…6`, крапка-маркер його кольору); `state` — з `TAB_STATES` разом зі
 * `stateLabel`; `news` — нові коментарі разом із `newsLabel`. `attrs` — на кнопку вкладки, `closeAttrs` — на хрестик.
 */
function tabHTML({ id, name = "", space = null, state = null, stateLabel = "", news = 0, newsLabel = "", active = false,
  closeLabel = "", attrs = "", closeAttrs = "" }) {
  if (!id) throw new Error("tab needs an id");
  if (!closeLabel) throw new Error(`tab ${id} needs a closeLabel`);
  if (space != null && !SPACES.includes(space)) throw new RangeError(`tab space: ${space}`);
  if (state != null && !TAB_STATES.includes(state)) throw new RangeError(`tab state: ${state}`);
  if (state && !stateLabel) throw new Error(`tab ${id} state needs a stateLabel`);
  if (news > 0 && !newsLabel) throw new Error(`tab ${id} news needs a newsLabel`);
  const marker = `<span class="ds-tab__marker"${space ? ` data-space-color="${space}"` : ""} aria-hidden="true"></span>`;
  const st = state
    ? `<span class="ds-tab__state ds-tab__state--${state}" role="img" aria-label="${esc(stateLabel)}">${ico(STATE_ICON[state], 14)}</span>` : "";
  const nw = news > 0
    ? badgeHTML({ text: news > 99 ? "99+" : String(news), tone: "warn", size: "sm", attrs: `role="img" aria-label="${esc(newsLabel)}"` }) : "";
  return `<div class="ds-tab" data-flip="tab:${esc(id)}" data-tab="${esc(id)}">`
    + `<button type="button" class="ds-tab__main"${active ? ' aria-current="page"' : ""}${extra(attrs)}>`
    + `${marker}<span class="ds-tab__name" data-tip-overflow>${esc(name)}</span>${st}${nw}</button>`
    + `<button type="button" class="ds-tab__close" aria-label="${esc(closeLabel)}" data-tip="${esc(closeLabel)}"${extra(closeAttrs)}>`
    + `${ico("x", 14)}</button></div>`;
}

/** Лише вкладки — для перемальовки списку (`render`) без смуги й «+». */
export function tabListHTML(tabs = []) {
  return tabs.map(tabHTML).join("");
}

/** Смуга вкладок: `label` — підпис навігації, `addLabel` — підпис «+» (тултіп і `aria-label`). */
export function tabsHTML({ label = "", tabs = [], addLabel = "", addAttrs = "", attrs = "" } = {}) {
  if (!label) throw new Error("tabs need a label (aria-label)");
  if (!addLabel) throw new Error("tabs need an addLabel");
  return `<nav class="ds-tabs" aria-label="${esc(label)}"${extra(attrs)}><div class="ds-tabs__list">${tabListHTML(tabs)}</div>`
    + buttonHTML({ label: addLabel, icon: "plus", iconOnly: true, kind: "ghost", size: "sm", attrs: `data-flip="add"${extra(addAttrs)}` })
    + "</nav>";
}

/**
 * Оживити смугу. Клік по вкладці — `onSelect(id, how)` (миттєво; `how` — `"key"`, коли клік дала клавіша, інакше
 * `"pointer"`); хрестик або середня кнопка — вкладка гасне (`opacity` кроку 1, `ease-in`), потім `onClose(id)`; «+» —
 * `onAdd()`. Повертає:
 * - `render(tabs, { how })` — перемалювати список із FLIP (5.4: нова проявляється, сусіди й «+» доїжджають кроком 2) і
 *   показати активну;
 * - `reveal(id, how)` — прокрутити смугу до вкладки: твін кроку 2 на годиннику; колесо, дотик чи натиск його зупиняють;
 *   від клавіш (`how: "key"`) і під «менше руху» — одразу;
 * - `close(id)` — те саме, що хрестик.
 */
export function attachTabs(root, { onSelect = () => {}, onClose = () => {}, onAdd = () => {} } = {}, env) {
  const list = root.querySelector(".ds-tabs__list");
  let scroll = null;
  const stop = () => { scroll?.stop(); scroll = null; };
  const tabOf = (el) => el?.closest?.(".ds-tab");
  const close = (tab) => {
    if (!tab || tab.dataset.closing) return;
    tab.dataset.closing = "1";
    const id = tab.dataset.tab;
    const fade = typeof tab.animate === "function"
      ? tab.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(1, env.scale ?? 1), easing: cssCurve("in"), fill: "forwards" })
      : null;
    (fade ? fade.finished : Promise.resolve()).then(() => onClose(id), () => onClose(id));
  };
  const onClick = (e) => {
    if (e.target.closest?.(".ds-tab__close")) { close(tabOf(e.target)); return; }
    const main = e.target.closest?.(".ds-tab__main");
    if (main) { onSelect(tabOf(main).dataset.tab, e.detail === 0 ? "key" : "pointer"); return; }   // клік від клавіші — detail 0
    if (e.target.closest?.('[data-flip="add"]')) onAdd();
  };
  const onAux = (e) => { if (e.button === 1 && tabOf(e.target)) { e.preventDefault(); close(tabOf(e.target)); } };
  root.addEventListener("click", onClick);
  root.addEventListener("auxclick", onAux);
  for (const type of ["wheel", "touchstart", "pointerdown"]) list.addEventListener(type, stop, { passive: true });
  const reveal = (id, how = "pointer") => {
    const tab = [...list.querySelectorAll(".ds-tab")].find((t) => t.dataset.tab === id);
    if (!tab) return;
    const from = list.scrollLeft;
    const left = tab.offsetLeft;   // список — точка відліку (`position: relative` у ds.css)
    const to = left < from ? left : left + tab.offsetWidth > from + list.clientWidth ? left + tab.offsetWidth - list.clientWidth : from;
    stop();
    if (to === from) return;
    if (how === "key" || !canMove(env)) { list.scrollLeft = to; return; }
    scroll = tween(duration(2, env.scale ?? 1), (p) => { list.scrollLeft = from + (to - from) * p; }, env, EASE.out);
  };
  return {
    render(tabs, { how = "pointer" } = {}) {
      flipKeyed(root, "data-flip", () => { list.innerHTML = tabListHTML(tabs); }, env, { step: 2, ease: "out" });
      const active = tabs.find((t) => t.active);
      if (active) reveal(active.id, how);
    },
    reveal,
    close: (id) => close([...list.querySelectorAll(".ds-tab")].find((t) => t.dataset.tab === id)),
    destroy() {
      stop();
      root.removeEventListener("click", onClick);
      root.removeEventListener("auxclick", onAux);
      for (const type of ["wheel", "touchstart", "pointerdown"]) list.removeEventListener(type, stop);
    },
  };
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-tabs.test.mjs` → `# pass 3`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  rowHTML: "row", treeHTML: "tree", rowGhostHTML: "tree", rowLineHTML: "tree",
};
```
Замінити на:
```js
  rowHTML: "row", treeHTML: "tree", rowGhostHTML: "tree", rowLineHTML: "tree",
  tabsHTML: "tabs", tabListHTML: "tabs",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
test("вкладки: смуга з усіма станами агента, вкладка в станах, заблокований агент", () => {
  const strip = CASES.find((c) => c.component === "tabs" && c.variant === "strip").html;
  for (const s of ["working", "waiting", "done"]) assert.match(strip, new RegExp(`ds-tab__state--${s}`), `strip ${s}`);
  assert.ok(has("tabs", "state", "blocked"));
  for (const s of ["hover", "focus"]) assert.ok(has("tabs", "tab", s), `tab ${s}`);
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 11`, `# fail 2`: `кожен будівник…` (`tabListHTML`, `tabsHTML`) і `вкладки: …` (`Cannot read properties of undefined (reading 'html')` — випадку смуги ще немає).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded } from "./ds-row.js";
```
Замінити на:
```js
import { rowHTML, treeHTML, rowGhostHTML, rowLineHTML, setExpanded } from "./ds-row.js";
import { tabsHTML, attachTabs } from "./ds-tabs.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases()]);
```
Замінити на:
```js
const TABS = [
  { id: "t1", name: "Budgets", space: "space-1", active: true, closeLabel: "Close Budgets" },
  { id: "t2", name: "Quarterly tax return", space: "space-4", state: "working", stateLabel: "Agent is working", closeLabel: "Close Quarterly tax return" },
  { id: "t3", name: "Landing", space: "space-2", state: "waiting", stateLabel: "Agent is waiting for you", news: 3, newsLabel: "3 new comments", closeLabel: "Close Landing" },
  { id: "t4", name: "Onboarding flow — second iteration with the new copy", space: "space-6", state: "done", stateLabel: "Agent is done", closeLabel: "Close Onboarding flow" },
];
const strip = (tabs, attrs = "") => tabsHTML({ label: "Tasks", addLabel: "Open task", tabs, attrs });

function tabsCases() {
  const one = strip([{ ...TABS[1] }]);
  return [
    { component: "tabs", variant: "strip", state: "rest", html: strip(TABS) },
    { component: "tabs", variant: "tab", state: "hover", html: one.replace('<div class="ds-tab" ', '<div class="ds-tab" data-ds-force="hover" ') },
    { component: "tabs", variant: "tab", state: "focus", html: one.replace('class="ds-tab__main"', 'class="ds-tab__main" data-ds-force="focus"') },
    { component: "tabs", variant: "state", state: "blocked", html: strip([{ id: "b", name: "Payments", space: "space-3", state: "blocked",
      stateLabel: "Agent is blocked", closeLabel: "Close Payments" }]) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 81`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-tab`, `ds-tabs`, `ds-tabs__list`, `ds-tab__state--working`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Вкладки ───── */
.ds-tabs{box-sizing:border-box;display:flex;align-items:center;gap:var(--ds-g-2);min-width:0;height:var(--ds-h-tabs);padding:0 var(--ds-g-3);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-tabs__list{position:relative;display:flex;align-items:center;gap:var(--ds-g-1);min-width:0;overflow-x:auto;scrollbar-width:none}
.ds-tab{--_max:220px;--_h:var(--ds-ctl);box-sizing:border-box;display:flex;align-items:center;flex:none;max-width:var(--_max);height:var(--_h);
  border-radius:var(--ds-r-2);color:var(--ds-fg-3)}
.ds-tab:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover);color:var(--ds-fg-1)}
.ds-tab:has(>.ds-tab__main[aria-current="page"]){background:var(--ds-bg-raised);box-shadow:var(--ds-e-1),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1)}
.ds-tab__main{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0;height:100%;padding:0 var(--ds-g-2) 0 var(--ds-g-4);border:0;
  border-radius:inherit;background:none;color:inherit;font:inherit;font-weight:var(--ds-fw-2);cursor:pointer}
.ds-tab__main:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-tab__marker{--_m:8px;flex:none;width:var(--_m);height:var(--_m);border-radius:var(--ds-r-full);background:var(--ds-marker)}
.ds-tab__name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-tab__state{display:inline-flex;flex:none;color:var(--ds-fg-3)}
.ds-tab__state--working{--_low:.45;--_beats:5;color:var(--ds-ok);
  animation:ds-breathe calc(var(--ds-d-4)*var(--_beats)*var(--ds-move)) var(--ds-ease-in-out) infinite alternate}
.ds-tab__state--waiting{color:var(--ds-warn)}
.ds-tab__state--blocked{color:var(--ds-danger)}
.ds-tab__state--done{color:var(--ds-ok)}
@keyframes ds-breathe{to{opacity:var(--_low)}}
.ds-tab__close{--_s:var(--ds-h-1);--_hit:-2px;position:relative;display:inline-grid;place-items:center;flex:none;width:var(--_s);height:var(--_s);
  margin-right:var(--ds-g-2);padding:0;border:0;border-radius:var(--ds-r-1);background:none;color:var(--ds-fg-3);opacity:0;cursor:pointer}
.ds-tab__close::after{content:"";position:absolute;inset:var(--_hit)}
.ds-tab__close:is(:hover,[data-ds-force~="hover"]){background:var(--ds-press);color:var(--ds-fg-1)}
.ds-tab__close:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-tab:is(:hover,[data-ds-force~="hover"])>.ds-tab__close,.ds-tab:has(>.ds-tab__main[aria-current="page"])>.ds-tab__close,
.ds-tab__close:is(:focus-visible,[data-ds-force~="focus"]){opacity:1}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 82`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-tabs.test.mjs app/ds-tabs.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): вкладки — навігація з маркером простору, станом агента й новими, хрестик тримає місце; attachTabs: FLIP, закриття згасанням, прокрутка твіном; випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-tabs.test.mjs app/ds-tabs.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css
  ```

- [ ] **Крок 12: свідок** (лічильник без межі 99+):
  ```bash
  perl -pi -e 's/news > 99 \? "99\+" : String\(news\)/String(news)/' app/ds-tabs.js && node --test tests/ds-tabs.test.mjs; git checkout -- app/ds-tabs.js
  ```
  Очікувано: `not ok … вкладка: маркер простору, стан агента іконкою з підписом, нові — бурштиновий бейдж із підписом і 99+`, `# fail 1`.

---

## Завдання 6: панель і ручка ширини

Панель — `aside` з підписом-заголовком, заголовок 52, тіло прокручується. Відкрита чи закрита — атрибут `hidden`: місце в сітці зʼявляється й зникає одразу (М5 — поруч iframe превʼю), рухається лише вміст. Поява чекає атрибута `data-ds-enter`, який `setPanelOpen` ставить на одну зміну стилю: інакше `@starting-style` грав би й на першому кадрі сторінки, і на кожній перемальовці застосунку (М8). Ручка ширини — окремий вузол, як `#panel-resize` застосунку (панель перемальовується, тягнення не сміє обірватися): `role="separator"` зі значенням, проявляється після 60 мс спокою на межі; саме тягнення, Esc і подвійний клік веде `panel-resize.js`.

**Файли:**
- Створити: `tests/ds-panel.test.mjs`, `app/ds-panel.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати), `app/ds.html`

- [ ] **Крок 1: тест.** Створити `tests/ds-panel.test.mjs`:

<!-- file: tests/ds-panel.test.mjs -->
```js
/* Панель і ручка ширини (спека компонентів, 3.2): aside з підписом-заголовком, `hidden` — закрита, хрестик лише з
   підписом; ручка — фокусований separator зі значенням (ARIA). */
import assert from "node:assert/strict";
import test from "node:test";
import { panelHTML, gripHTML, setPanelOpen } from "../app/ds-panel.js";
import { textOf } from "./_ds-html.mjs";

test("панель: aside з підписом-заголовком, hidden коли закрита, хрестик лише з підписом, attrs на корені, лівий бік", () => {
  const html = panelHTML({ title: "Comments", bodyHTML: "<p>x</p>", closeLabel: "Close panel", attrs: 'id="p"' });
  assert.match(html, /^<aside class="ds-panel" aria-label="Comments" id="p"><div class="ds-panel__inner"><div class="ds-panel__head"><h2 class="ds-panel__title">Comments<\/h2>/);
  assert.match(html, /aria-label="Close panel" data-tip="Close panel" data-ds-panel="close">/);
  assert.match(html, /<div class="ds-panel__body"><p>x<\/p><\/div>/);
  assert.match(panelHTML({ title: "A", open: false }), /^<aside class="ds-panel" aria-label="A" hidden>/);
  assert.match(panelHTML({ title: "A", side: "left" }), /^<aside class="ds-panel ds-panel--left"/);
  assert.doesNotMatch(panelHTML({ title: "A" }), /ds-btn/);
  assert.throws(() => panelHTML({}));
  assert.throws(() => panelHTML({ title: "A", side: "top" }));
  assert.equal(textOf(panelHTML({ title: "<A>" })), "&lt;A&gt;", "лише текст викликача, екранований");
});

test("ручка ширини: separator зі значенням, фокусована; без підпису чи числа — помилка", () => {
  assert.equal(gripHTML({ label: "Panel width", now: 246, min: 200, max: 480 }),
    '<div class="ds-grip" role="separator" aria-orientation="vertical" aria-label="Panel width" tabindex="0" aria-valuenow="246" aria-valuemin="200" aria-valuemax="480"></div>');
  assert.throws(() => gripHTML({ now: 1, min: 0, max: 2 }));
  assert.throws(() => gripHTML({ label: "x", now: 1, min: 0 }));
});

test("setPanelOpen: відкриття — з появою (data-ds-enter лише на мить зміни стилю), закриття — лише hidden, той самий стан — нічого", () => {
  const log = [];
  const panel = { hidden: true, attrs: new Set(),
    setAttribute(k) { this.attrs.add(k); }, removeAttribute(k) { this.attrs.delete(k); },
    querySelector: (s) => (s === ".ds-panel__inner" ? inner : null) };
  const inner = { getBoundingClientRect: () => { log.push(`flush enter=${panel.attrs.has("data-ds-enter")} hidden=${panel.hidden}`); return {}; } };
  setPanelOpen(panel, true);
  assert.deepEqual(log, ["flush enter=true hidden=false"], "стиль береться з атрибутом і вже без hidden");
  assert.deepEqual([panel.hidden, [...panel.attrs]], [false, []], "атрибут знято одразу");
  setPanelOpen(panel, true);
  assert.equal(log.length, 1, "уже відкрита — нічого");
  setPanelOpen(panel, false);
  assert.deepEqual([panel.hidden, log.length], [true, 1], "закриття — без примусового стилю");
  setPanelOpen(panel, false);
  assert.equal(panel.hidden, true);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-panel.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-panel.js'`.

- [ ] **Крок 3: будівники й `setPanelOpen`.** Створити `app/ds-panel.js`:

<!-- file: app/ds-panel.js -->
```js
/**
 * Панель дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): заголовок 52, тіло прокручується, межа `line-1`.
 * Відкрита чи закрита — атрибут `hidden`: місце в сітці зʼявляється одразу й зникає одразу, щойно згасне вміст — доріжки
 * грида не анімуються, поруч iframe превʼю (М5); рухається лише вміст: `opacity` + зсув 8 px (поява кроку 2 `ease-out`,
 * зникнення — лише згасання кроку 1 `ease-in`). Відкривати й закривати — `setPanelOpen`: поява грає лише на справжнє
 * відкриття, а панель, відкрита з першої появи сторінки чи перемальована застосунком, стоїть (М8).
 *
 * Ручка ширини (`gripHTML`) — окремий вузол, як `#panel-resize` застосунку: панель перемальовується, а тягнення не сміє
 * обірватися. Ручка проявляється після 60 мс спокою курсора на межі (М8); саме тягнення, Esc і подвійний клік веде
 * `panel-resize.js`.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** `title` — заголовок і підпис панелі; `headHTML` — дії в заголовку (довірена розмітка); `closeLabel` — хрестик. */
export function panelHTML({ title = "", headHTML = "", bodyHTML = "", closeLabel = "", open = true, side = "right", attrs = "" } = {}) {
  if (!title) throw new Error("panel needs a title");
  if (side !== "right" && side !== "left") throw new RangeError(`panel side: ${side}`);
  const close = closeLabel
    ? buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-ds-panel="close"' }) : "";
  return `<aside class="ds-panel${side === "left" ? " ds-panel--left" : ""}" aria-label="${esc(title)}"${open ? "" : " hidden"}${extra(attrs)}>`
    + `<div class="ds-panel__inner"><div class="ds-panel__head"><h2 class="ds-panel__title">${esc(title)}</h2>${headHTML}${close}</div>`
    + `<div class="ds-panel__body">${bodyHTML}</div></div></aside>`;
}

/** Ручка ширини: `role="separator"` зі значенням (ARIA вимагає його у фокусованого роздільника); ← → — крок. */
export function gripHTML({ label = "", now, min, max, attrs = "" } = {}) {
  if (!label) throw new Error("grip needs a label (aria-label)");
  for (const [k, v] of Object.entries({ now, min, max })) if (!Number.isFinite(v)) throw new Error(`grip needs a numeric ${k}`);
  return `<div class="ds-grip" role="separator" aria-orientation="vertical" aria-label="${esc(label)}" tabindex="0"`
    + ` aria-valuenow="${now}" aria-valuemin="${min}" aria-valuemax="${max}"${extra(attrs)}></div>`;
}

/**
 * Відкрити чи закрити панель. Поява (`@starting-style` у ds.css) чекає на атрибут `data-ds-enter`, а він живе лише одну
 * зміну стилю: інакше поява грала б і на першому кадрі сторінки, і на кожній перемальовці застосунку. Закриття — лише
 * `hidden`: вміст гасне, місце зникає разом із ним (`display` з `allow-discrete`).
 */
export function setPanelOpen(panel, open) {
  if (!!open === !panel.hidden) return;
  if (!open) { panel.hidden = true; return; }
  panel.setAttribute("data-ds-enter", "");
  panel.hidden = false;
  void (panel.querySelector(".ds-panel__inner") ?? panel).getBoundingClientRect();   // поява бере початковий стиль саме тут
  panel.removeAttribute("data-ds-enter");
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-panel.test.mjs` → `# pass 3`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  tabsHTML: "tabs", tabListHTML: "tabs",
};
```
Замінити на:
```js
  tabsHTML: "tabs", tabListHTML: "tabs", panelHTML: "panel", gripHTML: "grip",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
test("панель з обох боків і ручка ширини в станах", () => {
  for (const v of ["right", "left"]) assert.ok(has("panel", v), `panel ${v}`);
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("grip", "width", s), `grip ${s}`);
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 12`, `# fail 2`: `кожен будівник…` (`gripHTML`, `panelHTML`) і `панель з обох боків…` (`panel right`).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { tabsHTML, attachTabs } from "./ds-tabs.js";
```
Замінити на:
```js
import { tabsHTML, attachTabs } from "./ds-tabs.js";
import { panelHTML, gripHTML, setPanelOpen } from "./ds-panel.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases()]);
```
Замінити на:
```js
function panelCases() {
  const grip = gripHTML({ label: "Panel width", now: 246, min: 200, max: 480 });
  return [
    { component: "panel", variant: "right", state: "open", html: panelHTML({ title: "Comments", closeLabel: "Close panel",
      headHTML: buttonHTML({ label: "Filter", icon: "sliders", iconOnly: true, kind: "ghost", size: "sm" }),
      bodyHTML: '<p class="g-note">Comments on this page appear here.</p>' }) },
    { component: "panel", variant: "left", state: "open", html: panelHTML({ title: "Pages", side: "left", bodyHTML: treeHTML({ label: "Pages", rowsHTML: PAGE_ROWS() }) }) },
    ...["rest", "hover", "focus"].map((state) => ({ component: "grip", variant: "width", state, html: at(grip, state) })),
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 85`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-grip`, `ds-panel`, `ds-panel--left`, `ds-panel__inner`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Панель ───── */
.ds-panel{--_shift:8px;box-sizing:border-box;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--ds-bg-panel);
  box-shadow:inset 1px 0 0 var(--ds-line-1);color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);
  letter-spacing:var(--ds-tr-3);transition:display var(--ds-d-1) allow-discrete}
.ds-panel--left{--_shift:-8px;box-shadow:inset -1px 0 0 var(--ds-line-1)}
.ds-panel[hidden]{display:none}
.ds-panel__inner{display:flex;flex-direction:column;flex:1;min-height:0;
  transition:opacity var(--ds-d-1) var(--ds-ease-in),transform var(--ds-d-1) var(--ds-ease-in)}
.ds-panel[hidden]>.ds-panel__inner{opacity:0}
.ds-panel:not([hidden])>.ds-panel__inner{transition-duration:var(--ds-d-2);transition-timing-function:var(--ds-ease-out)}
@starting-style{.ds-panel[data-ds-enter]:not([hidden])>.ds-panel__inner{opacity:0;transform:translateX(calc(var(--_shift)*var(--ds-move)))}}
.ds-panel__head{display:flex;align-items:center;gap:var(--ds-g-3);flex:none;height:var(--ds-h-head);padding:0 var(--ds-g-3) 0 var(--ds-g-6);
  box-shadow:inset 0 -1px 0 var(--ds-line-1)}
.ds-panel__title{flex:1;min-width:0;margin:0;overflow:hidden;font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);font-weight:var(--ds-fw-3);
  text-overflow:ellipsis;white-space:nowrap}
.ds-panel__body{flex:1;min-height:0;overflow:auto;padding:var(--ds-g-4)}

/* ───── Ручка ширини ───── */
.ds-grip{--_hit:8px;--_wait:.6;position:relative;width:var(--_hit);height:100%;outline:0;cursor:col-resize;touch-action:none}
.ds-grip::after{content:"";position:absolute;top:0;bottom:0;left:calc(50% - 1px);width:2px;background:var(--ds-accent);opacity:0;
  transition:opacity var(--ds-d-1) var(--ds-ease-out)}
.ds-grip:is(:hover,[data-ds-force~="hover"])::after{opacity:1;transition-delay:calc(var(--ds-d-1)*var(--_wait))}
.ds-grip:is(:focus-visible,[data-ds-force~="focus"])::after,.ds-grip:is(:active,[data-ds-force~="active"])::after{opacity:1}
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-cell>.ds-row-ghost{position:static}
```
Замінити на:
```html
  .g-cell>.ds-row-ghost{position:static}
  .g-cell>.ds-panel{width:320px;height:220px;border-radius:var(--ds-r-3);overflow:hidden}
  .g-cell>.ds-grip{height:64px;background:var(--ds-bg-sunken)}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 86`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-panel.test.mjs app/ds-panel.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): панель — aside із заголовком, місце в сітці без анімації, вміст проявляється лише на справжнє відкриття (setPanelOpen); ручка ширини окремим вузлом; випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-panel.test.mjs app/ds-panel.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html
  ```

- [ ] **Крок 12: свідок** (атрибут появи лишається після відкриття):
  ```bash
  perl -ni -e 'print unless /^  panel\.removeAttribute\("data-ds-enter"\);$/' app/ds-panel.js && node --test tests/ds-panel.test.mjs; git checkout -- app/ds-panel.js
  ```
  Очікувано: `not ok … setPanelOpen: відкриття — з появою…`, `# fail 1`.

---

## Завдання 7: картки `MOTION` партії 2a — живі екземпляри, демо, «Replay»

Одинадцять записів `MOTION` — рядки таблиці 5.4 для рядка дерева, вкладок і панелі. Вітрина малює з них картки з живим екземпляром і «Replay». Демо в вітрині — лише для карток (вибір і розгортання рядків, жест перетягування з порогом 4 px і скасуванням, модель вкладок, перемикач панелі); у застосунку жести й моделі лишаються свої.

**Файли:**
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.html`

- [ ] **Крок 1: тест.** У `tests/ds-gallery.test.mjs` — рядки 5.4:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
test("MOTION: по запису на кожен рядок таблиці 5.3 — без зайвих і без повторів", () => {
  assert.deepEqual(MOTION.map((m) => m.id), ROWS_5_3);
});
```
Замінити на:
```js
/** Рядки таблиці 5.4, що їх уже покрито (партія 2a); решту додають плани 2b разом зі своїми компонентами. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip"];

test("MOTION: по запису на кожен рядок таблиць 5.3 і 5.4 — без зайвих і без повторів", () => {
  assert.deepEqual(MOTION.map((m) => m.id), [...ROWS_5_3, ...ROWS_5_4]);
});
```

поле `loop` і правило «нічого не рухається»:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
    assert.equal(m.animates.length === 0, m.enter == null, `${m.id}: нічого не рухається ⇔ немає часу появи`);
```
Замінити на:
```js
    assert.equal(m.animates.length === 0, m.enter == null && m.exit == null, `${m.id}: нічого не рухається ⇔ немає ні появи, ні зникнення`);
    assert.ok(m.loop === undefined || (Number.isInteger(m.loop) && m.loop >= 2 && m.enter), `${m.id}: loop — ціле ≥ 2 разом із появою`);
```

і `scroll` серед дозволеного:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  const allowed = [...TRANSITION_PROPS, ...Object.values(TRANSITION_EXCEPTIONS).flat()];
```
Замінити на:
```js
  /* `scroll` — прокрутку веде твін на годиннику (вкладки), а не перехід CSS: охоронець ds.css її не бачить. */
  const allowed = [...TRANSITION_PROPS, ...Object.values(TRANSITION_EXCEPTIONS).flat(), "scroll"];
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 13`, `# fail 1`: `MOTION: по запису на кожен рядок таблиць 5.3 і 5.4…` — записів 5.4 ще немає.

- [ ] **Крок 3: картки.** У `app/ds-gallery.js` — записи `MOTION`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  { id: "palette-highlight", component: "palette", name: "Row highlight", trigger: "Pointer; ↑ ↓",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The selected row's background changes at once (M1, M3)." },
].map(Object.freeze));
```
Замінити на:
```js
  { id: "palette-highlight", component: "palette", name: "Row highlight", trigger: "Pointer; ↑ ↓",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The selected row's background changes at once (M1, M3)." },
  /* Партія 2a — рядки таблиці 5.4. `loop` — скільки кроків `enter` триває один подих циклічної анімації; `scroll` —
     прокрутка, яку веде твін на годиннику (не перехід CSS). */
  { id: "row-select", component: "row", name: "Hover and select", trigger: "Pointer; click, Shift- or ⌘-click",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "Background and the selection mark change at once (M1). The open page also gets weight, not only colour (M11)." },
  { id: "row-expand", component: "row", name: "Expand", trigger: "Chevron; → ← on the row",
    animates: ["transform"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "jump", interrupt: "retarget", reduced: "jump",
    note: "Only the chevron turns 90°. Children appear at once: trees get long, and height never animates (M5). Keys jump (M3)." },
  { id: "row-drag", component: "row", name: "Drag", trigger: "Press and move more than 4 px (the gesture lives in app.js)",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "jump", interrupt: "none", reduced: "fade",
    note: "The ghost follows the pointer 1:1; the insertion line and the inside highlight jump with it. Only the line's appearance and the ghost's fade on drop animate." },
  { id: "row-drag-cancel", component: "row", name: "Cancel a drag", trigger: "Esc, blur, pointercancel",
    animates: ["opacity"], enter: null, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "none", reduced: "fade",
    note: "The ghost fades and the line goes; nothing is changed or saved (M9)." },
  { id: "tabs-switch", component: "tabs", name: "Hover and switch", trigger: "Pointer; click",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "Background, close button and marker change at once; the label keeps its weight, so nothing shifts (M1, M7)." },
  { id: "tabs-new", component: "tabs", name: "New tab", trigger: "+, opening a task",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The new tab fades in; + and everything to its right slide over by FLIP." },
  { id: "tabs-close", component: "tabs", name: "Close", trigger: "Close button, middle click",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The tab fades first (exit), then its neighbours slide in by FLIP (enter)." },
  { id: "tabs-working", component: "tabs", name: "Agent working", trigger: "Task state",
    animates: ["opacity"], enter: { d: 4, ease: "inOut" }, loop: 5, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The dot breathes 1 → 0.45 and back. Reduced motion stops it; the state icon stays (M11)." },
  { id: "tabs-scroll", component: "tabs", name: "Scroll to the active tab", trigger: "Choosing a tab cut off by the edge",
    animates: ["scroll"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "jump", interrupt: "replace", reduced: "jump",
    note: "A tween on the clock; the wheel, a touch or a press stops it. From the keyboard — at once." },
  { id: "panel-open", component: "panel", name: "Open and close", trigger: "Island and panel buttons",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The grid track appears and goes at once: the preview iframe sits next to it (M5). Only the content fades and shifts 8px." },
  { id: "panel-grip", component: "panel", name: "Width handle", trigger: "Pointer resting on the edge for 60 ms; press",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "jump", interrupt: "retarget", reduced: "fade",
    note: "Appears after a 60 ms rest on the edge (M8). Dragging, Esc and double-click live in panel-resize.js; ← → step at once." },
].map(Object.freeze));
```

живі екземпляри:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  "palette-highlight": () => paletteHTML({ id: "m-pal", label: "Commands", placeholder: "Type a command…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }),
};

const CURVE = { out: "ease-out", inOut: "ease-in-out", in: "ease-in" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const timing = (t) => (t ? `--ds-d-${t.d} · ${DURATIONS[t.d]} ms · ${CURVE[t.ease]}` : "—");
```
Замінити на:
```js
  "palette-highlight": () => paletteHTML({ id: "m-pal", label: "Commands", placeholder: "Type a command…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }),
  "row-select": () => treeHTML({ label: "Pages", rowsHTML: rowHTML({ name: "Overview", selected: true, tabbable: true })
    + rowHTML({ name: "Budgets" }) + rowHTML({ name: "Taxes", multi: true }) }),
  "row-expand": () => treeHTML({ label: "Pages", rowsHTML: rowHTML({ name: "Reports", icon: "folder", chevron: "closed", chevronLabel: "Expand", tabbable: true }) }),
  "row-drag": () => dragStage(),
  "row-drag-cancel": () => dragStage(),
  "tabs-switch": () => strip(M_TABS.slice(0, 3)),
  "tabs-new": () => strip(M_TABS.slice(0, 2)),
  "tabs-close": () => strip(M_TABS.slice(0, 4)),
  "tabs-working": () => strip([{ ...TABS[1], active: true }]),
  "tabs-scroll": () => strip(M_TABS),
  "panel-open": () => buttonHTML({ label: "Toggle panel", kind: "line" }) + `<div class="g-split">${panelHTML({ title: "Comments",
    closeLabel: "Close panel", bodyHTML: '<p class="g-note">Two comments on this page.</p>' })}</div>`,
  "panel-grip": () => `<div class="g-split">${panelHTML({ title: "Pages", side: "left", bodyHTML: '<p class="g-note">Rest the pointer on the edge.</p>' })}`
    + `${gripHTML({ label: "Panel width", now: 200, min: 160, max: 320 })}</div>`,
};

/** Вкладки живих екземплярів: короткі назви, кожна — свій простір; перша активна. */
const M_TABS = ["Budgets", "Taxes", "Landing", "Onboarding", "Payments", "Reports", "Pricing", "Support"]
  .map((name, i) => ({ id: `m${i}`, name, space: `space-${(i % 6) + 1}`, active: i === 0, closeLabel: `Close ${name}` }));
/** Дерево для перетягування: `data-name` — щоб тест читав порядок, `data-kind` — тека приймає «всередину». */
function dragStage() {
  const rows = ["Overview", "Budgets", "Taxes", "Reports"].map((name, i) => rowHTML({ name, icon: i === 3 ? "folder" : "page",
    attrs: `data-name="${name}"${i === 3 ? ' data-kind="folder"' : ""}` })).join("");
  return treeHTML({ label: "Pages", rowsHTML: rows + rowLineHTML() }) + ghostGone(rowGhostHTML({ name: "Budgets" }));
}

const CURVE = { out: "ease-out", inOut: "ease-in-out", in: "ease-in" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** Час фази картки; `loop` — один подих циклічної анімації триває стільки кроків. */
const timing = (t, loop = 1) => (t ? `${loop > 1 ? `${loop} × ` : ""}--ds-d-${t.d} · ${DURATIONS[t.d] * loop} ms · ${CURVE[t.ease]}` : "—");
```

час подиху в картці:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
      + [["Trigger", m.trigger], ["Moves", m.animates.join(", ") || "Nothing: changes at once"], ["Enter", timing(m.enter)], ["Exit", timing(m.exit)],
```
Замінити на:
```js
      + [["Trigger", m.trigger], ["Moves", m.animates.join(", ") || "Nothing: changes at once"], ["Enter", timing(m.enter, m.loop)], ["Exit", timing(m.exit)],
```

демо партії 2a:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
```
Замінити на:
```js
/* ───── Демо партії 2a: вибір і розгортання рядків, перетягування, вкладки, панель ───── */

/** Вибір у дереві: клік — відкрита сторінка, Shift / ⌘ — додати до вибраних. Усе миттєво (М1). */
function selectDemo(tree) {
  tree.addEventListener("click", (e) => {
    const row = e.target.closest(".ds-row");
    if (!row) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      if (row.hasAttribute("aria-current")) return;
      const on = row.getAttribute("aria-selected") !== "true";
      row.setAttribute("aria-selected", String(on));
      row.classList.toggle("ds-row--multi", on);
      return;
    }
    for (const r of tree.querySelectorAll(".ds-row")) {
      const me = r === row;
      r.setAttribute("aria-selected", String(me));
      r.classList.remove("ds-row--multi");
      if (me) r.setAttribute("aria-current", "page"); else r.removeAttribute("aria-current");
      r.tabIndex = me ? 0 : -1;
    }
  });
}

/** Розгортання: шеврон — поворот переходом, → ← на рядку — стрибком (М3); дитина зʼявляється й зникає одразу. */
function expandDemo(tree) {
  const toggle = (row, how) => {
    const open = row.getAttribute("aria-expanded") !== "true";
    setExpanded(row, open, { how, label: open ? "Collapse" : "Expand" });
    if (open) row.insertAdjacentHTML("afterend", rowHTML({ name: "Q1 report", depth: 1 }));
    else row.nextElementSibling?.remove();
  };
  tree.addEventListener("click", (e) => { const c = e.target.closest(".ds-row__chev"); if (c) toggle(c.closest(".ds-row"), "pointer"); });
  tree.addEventListener("keydown", (e) => {
    const row = e.target.closest?.(".ds-row[aria-expanded]");
    const open = row?.getAttribute("aria-expanded") === "true";
    if (row && ((e.key === "ArrowRight" && !open) || (e.key === "ArrowLeft" && open))) { e.preventDefault(); toggle(row, "key"); }
  });
  return { toggle };
}

/**
 * Перетягування рядка — демо для карток (у застосунку жест живе в `app.js`): поріг 4 px (М9), привид іде за вказівником
 * 1:1, лінія вставки й «всередину» перескакують за ним; кидок — привид гасне; Esc, `pointercancel` і `blur` скасовують і
 * нічого не змінюють. `play` — той самий жест сценарієм для «Replay».
 */
function dragDemo(stage) {
  const tree = stage.querySelector(".ds-tree");
  const line = tree.querySelector(".ds-row-line");
  const ghost = stage.querySelector(".ds-row-ghost");
  const doc = stage.ownerDocument;
  const rows = () => [...tree.querySelectorAll(".ds-row")];
  let press = null, drag = null;
  const move = (x, y) => {
    if (!drag) {
      if (Math.hypot(x - press.x, y - press.y) <= 4) return;
      drag = { row: press.row, target: null };
      ghost.querySelector(".ds-row-ghost__name").textContent = press.row.querySelector(".ds-row__name").textContent;
      ghost.classList.remove("ds-row-ghost--gone");   // зʼявляється одразу: перехід стоїть лише на згасанні
    }
    ghost.style.transform = `translate(${x + 12}px,${y + 8}px)`;
    for (const r of rows()) r.removeAttribute("data-drop");
    drag.target = null;
    const r = rows().find((el) => { const b = el.getBoundingClientRect(); return y >= b.top && y < b.bottom; });
    if (!r || r === drag.row) { line.classList.remove("ds-row-line--on"); return; }
    const b = r.getBoundingClientRect();
    const k = (y - b.top) / b.height;
    if (r.dataset.kind === "folder" && k > 0.25 && k < 0.75) {
      r.setAttribute("data-drop", "inside");
      line.classList.remove("ds-row-line--on");
      drag.target = { row: r, where: "inside" };
      return;
    }
    const after = k >= 0.5;
    line.style.top = `${r.offsetTop + (after ? r.offsetHeight : 0) - 1}px`;
    line.classList.add("ds-row-line--on");
    drag.target = { row: r, where: after ? "after" : "before" };
  };
  const end = (drop) => {
    press = null;
    if (!drag) return;
    const { row, target } = drag;
    drag = null;
    ghost.classList.add("ds-row-ghost--gone");
    line.classList.remove("ds-row-line--on");
    for (const r of rows()) r.removeAttribute("data-drop");
    if (!drop || !target) return;
    if (target.where === "inside") { row.style.setProperty("--_d", "1"); target.row.after(row); return; }
    row.style.setProperty("--_d", "0");
    target.row.insertAdjacentElement(target.where === "after" ? "afterend" : "beforebegin", row);
  };
  tree.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(".ds-row");
    if (!row || e.button !== 0) return;
    press = { row, x: e.clientX, y: e.clientY };
    tree.setPointerCapture(e.pointerId);
  });
  tree.addEventListener("pointermove", (e) => { if (press) move(e.clientX, e.clientY); });
  tree.addEventListener("pointerup", () => end(true));
  tree.addEventListener("pointercancel", () => end(false));
  tree.addEventListener("lostpointercapture", () => end(false));
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape" && drag) { e.preventDefault(); end(false); } });
  doc.defaultView.addEventListener("blur", () => end(false));
  return {
    async play(wait, { cancel = false } = {}) {
      const r = rows();
      const at = (el, k) => { const b = el.getBoundingClientRect(); return [b.left + 40, b.top + b.height * k]; };
      const [x, y] = at(r[1], 0.5);
      press = { row: r[1], x, y };
      for (const [el, k] of [[r[1], 0.7], [r[2], 0.3], [r[2], 0.8], [r[3], 0.5]]) { move(...at(el, k)); await wait(260); }
      end(!cancel);
    },
  };
}

/** Вкладки живого екземпляра з власною моделлю: вибір, закриття, «+». */
function tabsDemo(root, env, tabs) {
  let model = tabs.map((t) => ({ ...t }));
  let n = 0;
  const ctl = attachTabs(root, {
    onSelect: (id, how) => { model = model.map((t) => ({ ...t, active: t.id === id })); ctl.render(model, { how }); },
    onClose: (id) => { model = model.filter((t) => t.id !== id); ctl.render(model); },
    onAdd: () => {
      n += 1;
      model = [...model.map((t) => ({ ...t, active: false })),
        { id: `new${n}`, name: `Untitled ${n}`, space: "space-1", active: true, closeLabel: `Close Untitled ${n}` }];
      ctl.render(model);
    },
  }, env);
  return {
    get model() { return model; },
    select: (id) => { model = model.map((t) => ({ ...t, active: t.id === id })); ctl.render(model); },
    close: (id) => ctl.close(id),
    add: () => root.querySelector('[data-flip="add"]').click(),
    reset: () => { model = tabs.map((t) => ({ ...t })); ctl.render(model); },
  };
}

/** Живі екземпляри й «Replay» карток партії 2a. */
function motion2a(doc, env, { stage, wait, flash }) {
  selectDemo(stage("row-select").querySelector(".ds-tree"));
  const expand = expandDemo(stage("row-expand").querySelector(".ds-tree"));
  const drags = Object.fromEntries(["row-drag", "row-drag-cancel"].map((id) => [id, dragDemo(stage(id))]));
  const tabs = Object.fromEntries(["tabs-switch", "tabs-new", "tabs-close", "tabs-working", "tabs-scroll"].map((id) =>
    [id, tabsDemo(stage(id).querySelector(".ds-tabs"), env, id === "tabs-working" ? [{ ...TABS[1], active: true }]
      : M_TABS.slice(0, { "tabs-switch": 3, "tabs-new": 2, "tabs-close": 4, "tabs-scroll": 8 }[id]))]));
  const panel = stage("panel-open").querySelector(".ds-panel");
  stage("panel-open").querySelector(":scope > .ds-btn").addEventListener("click", () => setPanelOpen(panel, panel.hidden));
  panel.querySelector('[data-ds-panel="close"]').addEventListener("click", () => setPanelOpen(panel, false));
  return {
    "row-select": async () => { for (const r of stage("row-select").querySelectorAll(".ds-row")) await flash(r, "hover", 300); },
    "row-expand": async () => { const r = stage("row-expand").querySelector(".ds-row"); expand.toggle(r, "pointer"); await wait(800); expand.toggle(r, "pointer"); },
    "row-drag": () => drags["row-drag"].play(wait),
    "row-drag-cancel": () => drags["row-drag-cancel"].play(wait, { cancel: true }),
    "tabs-switch": () => {
      const t = tabs["tabs-switch"];
      const i = t.model.findIndex((x) => x.active);
      t.select(t.model[(i + 1) % t.model.length].id);
    },
    "tabs-new": () => (tabs["tabs-new"].model.length >= 4 ? tabs["tabs-new"].reset() : tabs["tabs-new"].add()),
    "tabs-close": () => {
      const t = tabs["tabs-close"];
      if (t.model.length <= 1) { t.reset(); return; }
      t.close(t.model[t.model.length > 2 ? 1 : 0].id);
    },
    "tabs-working": () => tabs["tabs-working"].reset(),
    "tabs-scroll": async () => {
      const t = tabs["tabs-scroll"];
      t.select(t.model[t.model.length - 1].id);
      await wait(900);
      t.select(t.model[0].id);
    },
    "panel-open": async () => { setPanelOpen(panel, panel.hidden); await wait(900); setPanelOpen(panel, panel.hidden); },
    "panel-grip": () => flash(stage("panel-grip").querySelector(".ds-grip"), "hover", 900),
  };
}

/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
```

«Replay» нових карток:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  };
  for (const b of doc.querySelectorAll("[data-replay]")) b.addEventListener("click", () => REPLAY[b.dataset.replay]());
```
Замінити на:
```js
    ...motion2a(doc, env, { stage, wait, flash }),
  };
  for (const b of doc.querySelectorAll("[data-replay]")) b.addEventListener("click", () => REPLAY[b.dataset.replay]());
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-cell>.ds-grip{height:64px;background:var(--ds-bg-sunken)}
```
Замінити на:
```html
  .g-cell>.ds-grip{height:64px;background:var(--ds-bg-sunken)}
  .g-stage>.ds-tree,.g-stage>.ds-tabs{width:100%}
  .g-stage>.ds-tabs{padding:0}
  .g-split{display:flex;width:100%;height:160px;border-radius:var(--ds-r-2);background:var(--ds-bg-base);box-shadow:inset 0 0 0 1px var(--ds-line-1);overflow:hidden}
  .g-split>.ds-panel{width:220px;margin-left:auto}
  .g-split>.ds-panel--left{width:180px;margin-left:0}
  .g-card{grid-template-columns:minmax(0,1fr)}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 86`, `# fail 0`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): картки руху 5.4 для рядка дерева, вкладок і панелі — живі екземпляри, демо жестів і «Replay»; поле loop і scroll у MOTION" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html
  ```

- [ ] **Крок 6: свідок** (подих «працює» — один крок):
  ```bash
  perl -pi -e 's/loop: 5,/loop: 1,/' app/ds-gallery.js && node --test tests/ds-gallery.test.mjs; git checkout -- app/ds-gallery.js
  ```
  Очікувано: `not ok … MOTION: поля картки за 5.2…` — `tabs-working: loop — ціле ≥ 2 разом із появою`, `# fail 1`.

---

## Завдання 8: живі перевірки карток 2a

`tests/live/ds-motion.test.mjs` проходить кожен запис `MOTION`. Нові перевірки міряють те, що обіцяє картка: властивості, тривалість і криву токена (× 4 — вітрина на «Slow»), стрибок від клавіш, поріг жесту, скасування, подих дихання, кадри прокрутки, мовчання на першому кадрі сторінки, вихід привида з розкладки, затримку ручки.

**Файли:**
- Змінити: `tests/live/ds-motion.test.mjs`

- [ ] **Крок 1: червоний.** Живий `ds-motion` → `# pass 12`, `# fail 12`: `кожен запис MOTION має перевірку тут, і навпаки` і одинадцять нових карток (`row-select` … `panel-grip`: перевірки ще немає).

- [ ] **Крок 2: перевірки.** У `tests/live/ds-motion.test.mjs`:

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
    await page.hover(`${pal} [role="option"] >> nth=4`);
    assert.deepEqual(await anims(page, pal), [], "за курсором — миттєво (М1)");
  },
};
```
Замінити на:
```js
    await page.hover(`${pal} [role="option"] >> nth=4`);
    assert.deepEqual(await anims(page, pal), [], "за курсором — миттєво (М1)");
  },
  /* ───── Партія 2a ───── */
  async "row-select"(page) {
    const s = at("row-select"), row = (n) => `${s} .ds-row >> nth=${n}`;
    await page.hover(row(1));
    assert.deepEqual(await anims(page, s), [], "наведення — миттєво (М1)");
    await page.click(row(1));
    assert.equal(await page.getAttribute(row(1), "aria-current"), "page");
    await page.click(row(0), { modifiers: ["Shift"] });
    assert.equal(await page.getAttribute(row(0), "aria-selected"), "true");
    assert.deepEqual(await anims(page, s), [], "вибір — миттєво");
  },
  async "row-expand"(page, m) {
    const row = at("row-expand", ".ds-row"), chev = `${row} .ds-row__chev`;
    await page.click(chev);
    assert.equal(await page.getAttribute(row, "aria-expanded"), "true");
    assert.equal(await page.locator(at("row-expand", ".ds-row")).count(), 2, "дитина зʼявляється одразу, висота не анімується (М5)");
    expectPhase(await anims(page, chev), m, "enter");
    await settle(page, chev);
    await page.click(chev);
    expectPhase(await anims(page, chev), m, "exit");
    await settle(page, chev);
    await page.focus(row);
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute(row, "aria-expanded"), "true");
    assert.deepEqual(await anims(page, chev), [], "від клавіші — стрибок (М3)");
  },
  async "row-drag"(page, m) {
    const s = at("row-drag"), ghost = at("row-drag", ".ds-row-ghost"), line = at("row-drag", ".ds-row-line");
    await page.mouse.move(...await rowPoint(page, s, "Budgets", 0.5));
    await page.mouse.down();
    const [x, y] = await rowPoint(page, s, "Budgets", 0.5);
    await page.mouse.move(x + 3, y + 2);
    assert.equal(await gone(page, ghost), true, "до порогу 4 px — ще не жест (М9)");
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    assert.equal(await gone(page, ghost), false);
    assert.deepEqual(await anims(page, ghost), [], "привид іде за вказівником 1:1, без переходу");
    expectPhase(await anims(page, line), m, "enter");
    await settle(page, line);
    await page.mouse.move(...await rowPoint(page, s, "Overview", 0.2));
    assert.deepEqual(await anims(page, line), [], "лінія перескакує, а не їде");
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    await page.mouse.up();
    expectPhase(await anims(page, ghost), m, "exit");
    assert.deepEqual(await names(page, s), ["Overview", "Taxes", "Budgets", "Reports"]);
    await settle(page, ghost);
    assert.equal(await page.$eval(ghost, (g) => getComputedStyle(g).display), "none",
      "згаслий привид виходить із розкладки — не висить невидимим фіксованим шаром над сторінкою");
  },
  async "row-drag-cancel"(page, m) {
    const s = at("row-drag-cancel"), ghost = at("row-drag-cancel", ".ds-row-ghost"), line = at("row-drag-cancel", ".ds-row-line");
    const before = await names(page, s);
    await page.mouse.move(...await rowPoint(page, s, "Budgets", 0.5));
    await page.mouse.down();
    await page.mouse.move(...await rowPoint(page, s, "Taxes", 0.8));
    await settle(page, line);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, ghost), m, "exit");
    assert.equal(await page.$eval(line, (l) => l.classList.contains("ds-row-line--on")), false, "лінія зникає");
    await page.mouse.up();
    assert.deepEqual(await names(page, s), before, "нічого не змінено (М9)");
  },
  async "tabs-switch"(page) {
    const s = at("tabs-switch");
    const widths = () => page.$$eval(`${s} .ds-tab`, (ts) => ts.map((t) => t.getBoundingClientRect().width));
    const w = await widths();
    await page.hover(`${s} [data-tab="m1"]`);
    assert.deepEqual(await anims(page, s), [], "наведення — миттєво (М1)");
    await page.click(`${s} [data-tab="m1"] .ds-tab__main`);
    assert.equal(await page.getAttribute(`${s} [data-tab="m1"] .ds-tab__main`, "aria-current"), "page");
    assert.deepEqual(await anims(page, s), [], "перемикання — миттєво");
    assert.deepEqual(await widths(), w, "вкладки не міняють ширини — сусіди не зсуваються (М7)");
  },
  async "tabs-new"(page, m) {
    const s = at("tabs-new");
    /* З клавіатури (картка: так само): клік мишею дав би ще й стиск кнопки «+» — свій перехід, не цієї картки. */
    await page.focus(`${s} [data-flip="add"]`);
    await page.keyboard.press("Enter");
    const list = await anims(page, s);
    expectPhase(list, m, "enter");
    assert.ok(list.some((a) => a.props.includes("opacity")) && list.some((a) => a.props.includes("transform")), "нова проявляється, «+» доїжджає");
  },
  async "tabs-close"(page, m) {
    const s = at("tabs-close"), tab = (id) => `${s} [data-tab="${id}"]`;
    await page.hover(tab("m1"));
    await page.click(`${tab("m1")} .ds-tab__close`);
    expectPhase(await anims(page, tab("m1")), m, "exit");
    await page.waitForFunction((sel) => !document.querySelector(sel), tab("m1"));
    const slide = await anims(page, s);
    expectPhase(slide, m, "enter");
    assert.ok(slide.length >= 3 && slide.every((a) => a.props.includes("transform")), "сусіди праворуч і «+» доїжджають");
    await settle(page, s);
    const b = await page.locator(tab("m2")).boundingBox();
    await page.mouse.click(b.x + 24, b.y + b.height / 2, { button: "middle" });
    await page.waitForFunction((sel) => !document.querySelector(sel), tab("m2"));
  },
  async "tabs-working"(page, m) {
    const dot = at("tabs-working", ".ds-tab__state--working");
    const list = await page.$eval(dot, (el) => el.getAnimations().map((a) => ({ t: a.effect.getTiming(),
      props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)),
      easing: [...new Set(a.effect.getKeyframes().map((k) => k.easing.replace(/\s/g, "")))] })));
    assert.equal(list.length, 1);
    const [a] = list;
    assert.deepEqual(a.props, m.animates);
    assert.deepEqual({ duration: a.t.duration, iterations: a.t.iterations, direction: a.t.direction },
      { duration: DURATIONS[m.enter.d] * m.loop * SLOW, iterations: Infinity, direction: "alternate" });
    assert.deepEqual(a.easing, [cssCurve(m.enter.ease).replace(/\s/g, "")]);
    assert.equal(await page.getAttribute(dot, "role"), "img", "стан — ще й іконка з підписом (М11)");
  },
  async "tabs-scroll"(page) {
    const list = at("tabs-scroll", ".ds-tabs__list");
    const cut = await page.$eval(list, (l) => {
      const r = l.getBoundingClientRect();
      const t = [...l.querySelectorAll(".ds-tab")].find((x) => { const b = x.getBoundingClientRect(); return b.left < r.right - 16 && b.right > r.right; });
      const b = t.getBoundingClientRect();
      return { x: b.left + 8, y: b.top + b.height / 2 };
    });
    await page.mouse.click(cut.x, cut.y);
    const xs = await page.evaluate(async (sel) => {
      const l = document.querySelector(sel), out = [];
      for (let i = 0; i < 6; i += 1) { await new Promise((r) => requestAnimationFrame(r)); out.push(l.scrollLeft); }
      return out;
    }, list);
    assert.ok(xs[0] > 0 && xs[0] < xs[5], `прокрутка йде кадрами, а не стрибком: ${xs}`);
    const [a, b] = await page.evaluate(async (sel) => {
      const l = document.querySelector(sel);
      l.dispatchEvent(new WheelEvent("wheel"));
      const x = l.scrollLeft;
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      return [x, l.scrollLeft];
    }, list);
    assert.equal(a, b, "колесо зупиняє твін");
    /* Від клавіш — одразу: перша вкладка у фокусі, смугу відкручено в кінець, Enter. */
    await page.focus(`${list} [data-tab="m0"] .ds-tab__main`);
    await page.$eval(list, (l) => { l.scrollLeft = l.scrollWidth; });
    await page.keyboard.press("Enter");
    assert.equal(await page.$eval(list, (l) => l.scrollLeft), 0, "від клавіші — одразу (М3)");
  },
  async "panel-open"(page, m) {
    const s = at("panel-open"), panel = `${s} .ds-panel`, inner = `${panel} > .ds-panel__inner`;
    const width = () => page.$eval(panel, (p) => p.getBoundingClientRect().width);
    assert.deepEqual(await anims(page, panel), [], "відкрита з першої появи сторінки — стоїть, не вʼїжджає (М8)");
    const w = await width();
    await page.click(`${s} > .ds-btn`);
    expectPhase(await anims(page, inner), m, "exit");
    assert.equal(await width(), w, "місце лишається, поки гасне вміст");
    await settle(page, panel);
    assert.equal(await page.$eval(panel, (p) => getComputedStyle(p).display), "none", "потім місце зникає одразу");
    await page.click(`${s} > .ds-btn`);
    assert.equal(await width(), w, "місце зʼявляється одразу — доріжка не анімується (М5)");
    expectPhase(await anims(page, inner), m, "enter");
    await settle(page, panel);
    await page.focus(`${panel} [data-ds-panel="close"]`);
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, inner), m, "exit");
  },
  async "panel-grip"(page, m) {
    const grip = at("panel-grip", ".ds-grip");
    const timing = () => page.$eval(grip, (g) => g.getAnimations({ subtree: true }).map((a) => ({ prop: a.transitionProperty,
      duration: a.effect.getTiming().duration, delay: a.effect.getTiming().delay, easing: a.effect.getTiming().easing.replace(/\s/g, "") })));
    await page.hover(grip);
    assert.deepEqual(await timing(), [{ prop: "opacity", duration: DURATIONS[m.enter.d] * SLOW, delay: (DURATIONS[1] * SLOW * 3) / 5,
      easing: cssCurve(m.enter.ease).replace(/\s/g, "") }], "проявляється після 60 мс спокою (М8)");
    await settle(page, grip);
    await page.mouse.move(4, 4);
    assert.deepEqual(await timing(), [{ prop: "opacity", duration: DURATIONS[m.exit.d] * SLOW, delay: 0,
      easing: cssCurve(m.exit.ease).replace(/\s/g, "") }]);
  },
};

/** Точка всередині рядка `name` живого дерева: `k` — частка висоти рядка. */
const rowPoint = async (page, scope, name, k) => {
  const b = await page.locator(`${scope} [data-name="${name}"]`).boundingBox();
  return [b.x + 40, b.y + b.height * k];
};
const names = (page, scope) => page.$$eval(`${scope} .ds-row`, (rs) => rs.map((r) => r.dataset.name));
const gone = (page, sel) => page.$eval(sel, (g) => g.classList.contains("ds-row-ghost--gone"));
```

і дописати в кінець:

<!-- append: tests/live/ds-motion.test.mjs -->
```js
/* ───── 2a: менше руху ───── */
test("менше руху (М10), партія 2a: шеврон стрибає, нова вкладка й панель лише згасають, дихання стоїть, прокрутка — одразу", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still);
  await page.click(at("row-expand", ".ds-row__chev"));
  assert.deepEqual(await anims(page, at("row-expand", ".ds-row__chev")), [], "шеврон повертається одразу");
  const breathe = await page.$eval(at("tabs-working", ".ds-tab__state--working"), (el) => el.getAnimations().map((a) => a.effect.getComputedTiming().activeDuration));
  assert.ok(breathe.every((d) => d === 0), `дихання стоїть: ${breathe}`);
  await page.focus(at("tabs-new", '[data-flip="add"]'));
  await page.keyboard.press("Enter");
  const added = await anims(page, at("tabs-new"));
  assert.ok(added.some((a) => a.props.includes("opacity")) && flat(added), "нова вкладка лише проявляється, «+» стрибає");
  await page.click(at("panel-open", "> .ds-btn"));
  await settle(page, at("panel-open", ".ds-panel"));
  await page.click(at("panel-open", "> .ds-btn"));
  const opened = await anims(page, at("panel-open", ".ds-panel__inner"));
  assert.ok(opened.some((a) => a.props.includes("opacity")) && flat(opened), "панель лише проявляється");
  const list = at("tabs-scroll", ".ds-tabs__list");
  await page.locator(`[data-motion="tabs-scroll"]`).scrollIntoViewIfNeeded();
  const cut = await page.$eval(list, (l) => {
    const r = l.getBoundingClientRect();
    const t = [...l.querySelectorAll(".ds-tab")].find((x) => { const b = x.getBoundingClientRect(); return b.left < r.right - 16 && b.right > r.right; });
    const b = t.getBoundingClientRect();
    return { x: b.left + 8, y: b.top + b.height / 2 };
  });
  await page.mouse.click(cut.x, cut.y);
  const xs = await page.evaluate(async (sel) => {
    const l = document.querySelector(sel), out = [l.scrollLeft];
    for (let i = 0; i < 3; i += 1) { await new Promise((r) => requestAnimationFrame(r)); out.push(l.scrollLeft); }
    return out;
  }, list);
  assert.ok(xs[0] > 0 && xs.every((x) => x === xs[0]), `прокрутка — одразу: ${xs}`);
  assert.deepEqual(errors, []);
  await page.close();
});
```

- [ ] **Крок 3: зелений.** Живий `ds-motion` → `# pass 25`, `# fail 0`.

- [ ] **Крок 4: коміт.**
  ```bash
  git add tests/live/ds-motion.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): живі перевірки 11 карток руху 2a і «менше руху» — час і крива токенів, стрибки від клавіш, поріг і скасування жесту, подих, прокрутка" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-motion.test.mjs
  ```

- [ ] **Крок 5: свідок** (поява панелі на першому кадрі й привид, що лишається в розкладці — дві поломки, один прогін):
  ```bash
  perl -pi -e 's/\.ds-panel\[data-ds-enter\]:not/.ds-panel:not/; s/\.ds-row-ghost--gone\{display:none;/.ds-row-ghost--gone{/' app/ds.css
  ```
  Живий `ds-motion` → `# pass 23`, `# fail 2`: `row-drag` (`згаслий привид виходить із розкладки — не висить невидимим фіксованим шаром над сторінкою`) і `panel-open` (`відкрита з першої появи сторінки — стоїть, не вʼїжджає (М8)`). Потім `git checkout -- app/ds.css`.

---

## Завдання 9: еталон вигляду — нові розділи

**Файли:**
- Змінити: `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`
- Створити: `tests/_ds-ref/space-{1,4}/{row,tree,tabs,panel,grip}.png`

- [ ] **Крок 1: нескінченні анімації на кадр 0.** Еталон чекає кінця всіх анімацій, а дихання «працює» не скінчиться ніколи. У `tests/live/ds-ref.test.mjs`:

<!-- replace: tests/live/ds-ref.test.mjs -->
Знайти:
```js
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
```
Замінити на:
```js
    await document.fonts.ready;
    /* Нескінченні (дихання стану «працює») не скінчаться ніколи: стоп на першому кадрі — і знімок той самий щоразу. */
    for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = 0; }
    await Promise.all(document.getAnimations().filter((a) => a.playState !== "paused").map((a) => a.finished.catch(() => {})));
```

- [ ] **Крок 2: перезняти.** Живий `ds-ref` з `UPDATE_DS_REF=1` перед `node` → `# pass 4`.

- [ ] **Крок 3: змінилось лише нове.**
  ```bash
  git status --short tests/_ds-ref
  ```
  Очікувано: `M` лише `space-1.json` і `space-4.json`, `??` — десять нових знімків (`row`, `tree`, `tabs`, `panel`, `grip` у кожному просторі); старі знімки не змінились жодним байтом. Старі ключі JSON — без змін:
  ```bash
  node -e 'const {execSync}=require("node:child_process"),fs=require("node:fs");for(const s of ["space-1","space-4"]){const o=JSON.parse(execSync(`git show HEAD:tests/_ds-ref/${s}.json`)),n=JSON.parse(fs.readFileSync(`tests/_ds-ref/${s}.json`));console.log(s,"changed",Object.keys(o).filter(k=>JSON.stringify(o[k])!==JSON.stringify(n[k])).length,"added",Object.keys(n).filter(k=>!(k in o)).length)}'
  ```
  Очікувано: `space-1 changed 0 added 23`, `space-4 changed 0 added 23`.

- [ ] **Крок 4: зелений.** Живий `ds-ref` без `UPDATE_DS_REF` → `# pass 4`.

- [ ] **Крок 5: подивитися знімки.** `tests/_ds-ref/space-1/{row,tree,tabs,panel,grip}.png` і ті самі в `space-4` (акцент — найтепліший відтінок): рядки в станах, «selected» — окремим рядком таблиці; дерево з лінією вставки й привидом (клітинка «gone» порожня — згаслий привид не малюється); смуга з чотирма станами агента й бейджем нових; панелі з обох боків; ручка в станах. Ширина кожного знімка — 1248 px (ширша — щось розпирає вітрину).

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/live/ds-ref.test.mjs tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json tests/_ds-ref/space-1/{row,tree,tabs,panel,grip}.png tests/_ds-ref/space-4/{row,tree,tabs,panel,grip}.png && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон нових розділів — рядок, дерево, вкладки, панель, ручка; нескінченні анімації стають на кадр 0 перед знімком" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-ref.test.mjs tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json tests/_ds-ref/space-1/{row,tree,tabs,panel,grip}.png tests/_ds-ref/space-4/{row,tree,tabs,panel,grip}.png
  ```

---

## Завдання 10: повна перевірка і звіт

- [ ] **Крок 1: юніт.** `node --test tests/ds-*.test.mjs` → `# pass 86`; `node --test tests/motion.test.mjs` → `# pass 17`.

- [ ] **Крок 2: живі.** Під замком, по одному: `ds-gallery` → `# pass 14`, `ds-motion` → `# pass 25`, `ds-ref` → `# pass 4` (без `UPDATE_DS_REF`).

- [ ] **Крок 3: увесь набір.** `npm test` (python-частина довга — у фоні) → без падінь. 30.11 на копії гілки кроку 0 з усіма блоками плану: node — 3014 / 3014 (2995 + 19 нових); python-охоронці, що читають `app/` (`test_css_tokens`, `test_no_integrations_flag`, `test_agent_guide_coverage`, `test_agents_md`, `test_claude_md`), — 255 / 255. Повний python-набір іноді падає на охоронці справжнього реєстру просторів, коли хтось пише в `~/.deai` посеред прогону: упалі модулі перезапустіть окремо — цей план python-файлів не чіпає.

- [ ] **Крок 4: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері, ширина 1280. Перевірте:
  - сторінка без горизонтальної прокрутки;
  - розділи Row, Tree, Tabs, Panel, Grip — як у знімках еталону;
  - Motion: двадцять одна картка; «Replay» кожної нової показує своє: рядок — наведення по черзі, шеврон туди й назад, перетягування Budgets під Taxes (і те саме зі скасуванням — порядок не змінюється), вкладки — перемикання, нова, закриття, дихання, прокрутка до останньої й назад, панель — закриття й відкриття, ручка — проявлення;
  - Live у картках: клік по шеврону — поворот, → ← на рядку — стрибок; тягнення рядка мишею менше ніж на 4 px — нічого, далі — привид і лінія, Esc — скасування; середня кнопка на вкладці закриває її; колесо над смугою зупиняє прокрутку; курсор на межі панелі — ручка проявляється із затримкою;
  - «No movement» — шеврон стрибає, нова вкладка й панель лише згасають, точка «працює» стоїть;
  - консоль чиста.

- [ ] **Крок 5: дерево чисте.** `git status --short` → порожньо; дев'ять комітів завдань 1–9 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 6: звіт.** Сесії Visual v2 і контролеру Флоу: SHA останнього коміту, числа тестів, знімки нових розділів і кількох карток Motion — для власника.

---

## Поза планом

- **План 2b:** острівець (`swapText` у `motion.js`; стани Флоу `working`, `waiting`, `blocked`, `done`; чипи змінених сторінок), поля інспектора (`numFieldHTML` + `attachScrub` — Esc і `pointercancel` повертають значення; `tokenFieldHTML`), картка коментаря (`commentHTML`; шар «нове» гасне `d-4`; вирішити / відкрити — `flipKeyed` кроку 3 з `fadeMoved`) — разом зі своїми рядками 5.4.
- **Перехід** після Флоу (спека, 8): `app.js` бере `rowGhostHTML` / `rowLineHTML` для свого жесту перетягування, `tabs-view.js` — `tabsHTML` / `attachTabs`, праві панелі — `panelHTML` / `setPanelOpen`, `panel-resize.js` — `gripHTML`. Цей план чіпає лише шар `ds-*`, `motion.js` і `tokens.css`.

## Самоперевірка плану (30.11)

**Покриття спеки.**

| Спека | Де |
|---|---|
| 3.2 рядок дерева (32, відступ, шеврон, назва з тултіпом, бейджі, лічильник, дії; hover, selected, multi) | завдання 4 |
| 3.2 вкладки (смуга 40, вкладка 32 до 220, маркер, стан агента, хрестик 24 / 28) | завдання 2, 3, 5 |
| 3.2 панель (заголовок 52, тіло прокручується, межа) і ручка | завдання 6 |
| 5.2 картка — `loop`, `scroll` | завдання 7 |
| 5.4 рядок дерева: наведення й вибір, розгорнути, перетягнути, скасувати | завдання 4, 7, 8 (`row-select`, `row-expand`, `row-drag`, `row-drag-cancel`) |
| 5.4 вкладки: перемкнути, нова, закрити, агент працює, прокрутка | завдання 5, 7, 8 (`tabs-*`) |
| 5.4 панель: відкрити / закрити, ручка | завдання 6, 7, 8 (`panel-open`, `panel-grip`) |
| 5.5 `flipKeyed` | завдання 1 |
| 6 вітрина: розділи й картки | завдання 4–7, 10 |
| 7 охоронці: `ds-css` (кроки `@keyframes`), `ds-vocab`, `ds-gallery`, `ds-motion`, `ds-ref` | завдання 3–9 |

**Перевірка плану.** Кожен блок «Створити», «Дописати» і «Знайти / Замінити на» витягнуто з цього файлу скриптом на чисту копію гілки кроку 0 (`4f0be25`): після завдання 9 дерево збіглося побайтно з перевіреною реалізацією, включно з еталоном (два JSON і десять нових знімків; старі знімки — без жодного зміненого байта). На витягнутих станах прогнано всі «червоні» кроки (повідомлення й числа в плані — з цих прогонів), «зелені» кроки (юніт після кожного завдання; живий `ds-gallery` після завдань 4–7; `ds-motion` до й після завдання 8; `ds-ref` із `UPDATE_DS_REF` і без у завданні 9), вісьмох свідків (сім юніт і один живий) і повний набір завдання 10.
