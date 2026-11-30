# Visual v2 — компоненти, план 1c: мікровзаємодії партії 1 — план виконання

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** привести рух партії 1 до правил М1–М12 розділу 5 спеки й зробити кожну мікровзаємодію видимою й перевірною: множники руху з CSS, охоронець `transition`, сегмент і палітра без анімацій від клавіш і курсора, картки `MOTION` і розділ Motion у вітрині з покадровим переглядом, живий тест кожної картки.

**Архітектура:** рух веде CSS — переходи на токенах; там, де «менше руху» має давати стрибок, тривалість множиться на `--ds-move`. JS бере множники часу й відстані з обчислених стилів (`cssMotion`, геттери `browserEnv`), а не зі своєї копії чи `matchMedia`. Кожна мікровзаємодія — запис `MOTION` у `app/ds-gallery.js`: з нього вітрина малює картку з живим екземпляром і кнопкою «Replay», і його ж проходить живий `tests/live/ds-motion.test.mjs`.

**Стек:** ES-модулі без збирача, CSS на `--ds-*`, `node --test`, Playwright (chromium), Web Animations API (`getAnimations`) для вимірювання переходів.

**Спека:** `docs/superpowers/specs/2026-11-30-visual-v2-components-design.md` (далі — «спека»), розділ 5 (5.1 правила М1–М12, 5.2 картка, 5.3 партія 1, 5.6 перевірка), розділи 6 і 7.

**Передумова:** партії 1a і 1b виконано (останній коміт гілки кроку 0 — `7c9cdb0`): `node --test tests/ds-*.test.mjs` → `# pass 63`, `node --test tests/motion.test.mjs` → `# pass 11`, живі `ds-gallery` → 14, `ds-ref` → 4.

---

## Спільні правила

Ті самі, що в 1a і 1b, — коротко:

- **Гілка** — гілка кроку 0 з виконаними 1a і 1b. План 1c лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  Злиття в `main` — лише після злиття всього Флоу (рішення власника 29.11).
- **Правки лише файлів шару `ds-*`** з карти нижче (і `app/motion.js` кроку 0). Жодної правки `app/styles.css`, `app/app.js`, `app/index.html`, i18n, `serve.py`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. «Дописати в кінець» — додати порожній рядок і блок у кінець файлу.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після кожного коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** будівники без власного тексту; вітрина англійською (у `app/*.js` кирилиці в літералах немає); коментарі українською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Що міняється

Розбіжності партії 1 з правилами спеки (5.3, останній абзац) і що з ними робить цей план:

| Було в 1a / 1b | Правило | Стає |
|---|---|---|
| плавне тло кнопки й чипа, колір пункту сегмента (`transition` 100 мс) | М1 | миттєво; охоронець `ds.css` пропускає в `transition` лише `transform`, `opacity`, `display`, `overlay` і названі винятки |
| плавне кільце поля (`box-shadow`) | М2 | миттєво |
| бігунок сегмента їде від стрілок (`flip` + `width`) | М3, М4 | переїзд — перехід CSS `transform` + `width` від кліку (з поточного місця), стрибок від клавіш, першого показу й зміни розміру |
| підсвітка палітри — окремий шар, що їде `flip`-ом і за курсором, і від стрілок | М1, М3 | тло обраного рядка, без руху; шар `ds-pal__hl` прибрано |
| `motion.js` бере «менше руху» з `matchMedia`, а час — із `env.scale`, який вітрина виставляла вручну | М12 | `cssMotion` читає `--ds-motion` і `--ds-move` з обчислених стилів; `browserEnv` віддає їх геттерами; хак `genv` у вітрині прибрано |
| підкладка діалогу з'являється на кривій зникнення (`ease-in`) — знайшов новий живий тест | 5.3, діалог | `ease-out`, як у самого діалогу |

`attachSegment` і `attachPalette` більше не беруть `env`: їхній рух веде лише CSS (як `attachMenu` і `openDialog` у 1b). Зайвий третій аргумент у викликах нічого не ламає.

## Карта файлів

| Файл | Що | Завдання |
|---|---|---|
| `app/motion.js`, `tests/motion.test.mjs` | `cssMotion`, `canMove` з `env.move`, геттери `browserEnv` | 1 |
| `tests/_ds-css.mjs`, `tests/ds-css.test.mjs`, `app/ds.css` | правило `transition` (М1, М2, М5) і правки чотирьох правил | 2 |
| `app/ds-segment.js`, `app/ds.css`, `tests/live/ds-gallery.test.mjs` | бігунок: перехід від кліку, стрибок від клавіш | 3 |
| `app/ds-palette.js`, `app/ds.css`, `tests/ds-palette.test.mjs`, `tests/live/ds-gallery.test.mjs` | підсвітка — тло обраного рядка | 4 |
| `app/ds-gallery.js`, `app/ds.html`, `tests/ds-gallery.test.mjs` | `MOTION`, розділ Motion, «Replay», покадровий перегляд | 5 |
| `tests/live/ds-motion.test.mjs`, `app/ds.css` | живий тест кожної картки; крива підкладки діалогу | 6 |

Смуга портів нового живого тесту — `55300` (вітрина — `55100`, еталон — `55200`; Флоу — `56100`, `56500`; перевірено 30.11).

---

## Завдання 1: множники руху з CSS (М12)

**Файли:**
- Змінити: `tests/motion.test.mjs` (дописати), `app/motion.js`

- [ ] **Крок 0: передумова.** `node --test tests/motion.test.mjs` → `# pass 11`; `node --test tests/ds-*.test.mjs` → `# pass 63`.

- [ ] **Крок 1: тест.** Дописати в кінець `tests/motion.test.mjs`:

<!-- append: tests/motion.test.mjs -->
```js
/* ───── 1c: множники руху з CSS (спека компонентів, 5.1 М12) ───── */
import { cssMotion, browserEnv } from "../app/motion.js";

/** Вікно-підробка: `getComputedStyle(<html>)` віддає `vars` (як браузер — рядком, інколи з пробілом попереду). */
function fakeWin(vars) {
  const root = {};
  const doc = { documentElement: root };
  root.ownerDocument = doc;
  const win = {
    document: doc,
    performance: { now: () => 0 },
    getComputedStyle: (el) => ({ getPropertyValue: (name) => (el === root ? String(vars[name] ?? "") : "") }),
  };
  doc.defaultView = win;
  return win;
}

test("cssMotion: `--ds-motion` і `--ds-move` з обчислених стилів; нема значення чи елемента — 1", () => {
  assert.deepEqual(cssMotion(fakeWin({ "--ds-motion": " 4", "--ds-move": " 0" }).document.documentElement), { scale: 4, move: 0 });
  assert.deepEqual(cssMotion(fakeWin({}).document.documentElement), { scale: 1, move: 1 });
  assert.deepEqual(cssMotion(null), { scale: 1, move: 1 });
});

test("browserEnv: scale і move читаються з CSS щоразу — «×4» і «без переміщень» вітрини діють і на JS", () => {
  const vars = { "--ds-motion": "1", "--ds-move": "1" };
  const env = browserEnv(fakeWin(vars));
  assert.equal(env.scale, 1);
  assert.equal(canMove(env), true);
  vars["--ds-motion"] = "4";
  vars["--ds-move"] = "0";
  assert.equal(env.scale, 4);
  assert.equal(env.move, 0);
  assert.equal(canMove(env), false, "--ds-move: 0 вимикає переміщення й без matchMedia");
});

test("canMove: `move: 0` у середовищі вимикає рух; matchMedia лишається запасним шляхом", () => {
  assert.equal(canMove({ move: 0 }), false);
  assert.equal(canMove({ move: 1 }), true);
  assert.equal(canMove({ move: 1, ...reduced(true) }), false);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/motion.test.mjs` → FAIL: `SyntaxError: The requested module '../app/motion.js' does not provide an export named 'cssMotion'`.

- [ ] **Крок 3: `cssMotion` і `canMove`.** У `app/motion.js`:

<!-- replace: app/motion.js -->
Знайти:
```js
/** Чи можна переміщати. Під `prefers-reduced-motion: reduce` — ні. */
export function canMove(env) {
  return !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}
```
Замінити на:
```js
/**
 * Множники руху з CSS (спека компонентів, 5.1 М12): `--ds-motion` — час (×4 у вітрині), `--ds-move` — відстань (0 під
 * reduced motion і «без переміщень»). Одне джерело — `tokens.css` і вбудований стиль `<html>`; нема значення — 1.
 */
export function cssMotion(el) {
  const cs = el?.ownerDocument?.defaultView?.getComputedStyle?.(el);
  const num = (name) => { const v = parseFloat(cs?.getPropertyValue(name)); return Number.isFinite(v) ? v : 1; };
  return { scale: num("--ds-motion"), move: num("--ds-move") };
}

/** Чи можна переміщати: ні, коли `env.move` = 0 (`--ds-move` з CSS) або під `prefers-reduced-motion: reduce`. */
export function canMove(env) {
  if (env.move === 0) return false;
  return !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}
```

- [ ] **Крок 4: `browserEnv` з геттерами.** У `app/motion.js`:

<!-- replace: app/motion.js -->
Знайти:
```js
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
Замінити на:
```js
/**
 * Середовище браузера для помічників вище. `scale` і `move` — геттери: читаються з CSS щоразу (М12), тож панель вітрини
 * й системне «менше руху» міняють лише CSS. Не розгортати обʼєкт (`{ ...env }`): розгортання заморозить їхні значення.
 */
export function browserEnv(win = globalThis) {
  const root = win.document?.documentElement;
  return {
    document: win.document,
    matchMedia: win.matchMedia?.bind(win),
    raf: win.requestAnimationFrame?.bind(win),
    caf: win.cancelAnimationFrame?.bind(win),
    now: () => win.performance.now(),
    get scale() { return cssMotion(root).scale; },
    get move() { return cssMotion(root).move; },
  };
}
```

- [ ] **Крок 5: зелений.** `node --test tests/motion.test.mjs` → `# pass 14`, `# fail 0`.

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/motion.test.mjs app/motion.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): motion.js бере множники руху з CSS — cssMotion, геттери scale і move у browserEnv (М12)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/motion.test.mjs app/motion.js
  ```

- [ ] **Крок 7: свідок** (заморозити множник часу):
  ```bash
  perl -0pi -e 's/get scale\(\) \{ return cssMotion\(root\)\.scale; \},/scale: 1,/' app/motion.js && node --test tests/motion.test.mjs; git checkout -- app/motion.js
  ```
  Очікувано: `not ok … browserEnv: scale і move читаються з CSS щоразу…`, `# fail 1`.

---

## Завдання 2: що можна переводити (М1, М2, М5)

**Файли:**
- Змінити: `tests/ds-css.test.mjs` (дописати), `tests/_ds-css.mjs`, `app/ds.css`

- [ ] **Крок 1: тест.** Дописати в кінець `tests/ds-css.test.mjs`:

<!-- append: tests/ds-css.test.mjs -->
```js
/* ───── 1c: що можна переводити (спека компонентів, 5.1 М1, М2, М5) ───── */
import { TRANSITION_EXCEPTIONS } from "./_ds-css.mjs";

test("зразки: transition — лише transform, opacity, display, overlay; інше — лише названим винятком", () => {
  assert.deepEqual(kinds(".ds-a{transition:background-color var(--ds-d-1) var(--ds-ease-out)}"), ["transition"], "плавне наведення (М1)");
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) var(--ds-ease-out),box-shadow var(--ds-d-1) var(--ds-ease-out)}"), ["transition"], "плавне кільце (М2)");
  assert.deepEqual(kinds(".ds-a{transition-property:color}"), ["transition"]);
  assert.deepEqual(kinds(".ds-a{transition:all var(--ds-d-1) var(--ds-ease-out)}"), ["transition"]);
  assert.deepEqual(kinds(".ds-a{transition:width var(--ds-d-2) var(--ds-ease-out)}"), ["transition"], "ширина — лише як названий виняток (М5)");
  assert.deepEqual(kinds(".ds-a{transition:opacity var(--ds-d-1) var(--ds-ease-in),transform var(--ds-d-1) var(--ds-ease-in),"
    + "display var(--ds-d-1) allow-discrete,overlay var(--ds-d-1) allow-discrete}"), []);
  assert.deepEqual(kinds(".ds-a{transition:none}"), []);
  assert.deepEqual(kinds(".ds-seg__thumb{transition:transform var(--ds-d-2) var(--ds-ease-out),width var(--ds-d-2) var(--ds-ease-out)}"), []);
});

test("винятки М5 названо поіменно й лише для класів компонентів", () => {
  assert.deepEqual(Object.keys(TRANSITION_EXCEPTIONS), [".ds-seg__thumb"]);
  assert.deepEqual(TRANSITION_EXCEPTIONS[".ds-seg__thumb"], ["width"]);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-css.test.mjs` → FAIL: `SyntaxError: … does not provide an export named 'TRANSITION_EXCEPTIONS'`.

- [ ] **Крок 3: дозволені властивості й винятки.** У `tests/_ds-css.mjs`:

<!-- replace: tests/_ds-css.mjs -->
Знайти:
```js
const FORCE = { hover: "hover", "focus-visible": "focus", "focus-within": "focus", active: "active" };
```
Замінити на:
```js
const FORCE = { hover: "hover", "focus-visible": "focus", "focus-within": "focus", active: "active" };

/** Що можна переводити (спека компонентів, 5.1 М1, М2, М5): рух — `transform`, згасання — `opacity`, поява верхнього шару —
    `display` і `overlay`. Колір, тло, кільце й розміри змінюються миттєво. */
export const TRANSITION_PROPS = Object.freeze(["transform", "opacity", "display", "overlay"]);

/** Винятки М5 — селектор правила → властивості; причину кожного називає картка `MOTION` у вітрині. */
export const TRANSITION_EXCEPTIONS = Object.freeze({
  /* бігунок сегмента: абсолютний і заокруглений (масштаб спотворив би радіус і тінь), сусідів не штовхає */
  ".ds-seg__thumb": Object.freeze(["width"]),
});
```

- [ ] **Крок 4: розбір `transition`.** У `tests/_ds-css.mjs`:

<!-- replace: tests/_ds-css.mjs -->
Знайти:
```js
export function cssViolations(css) {
```
Замінити на:
```js
/** Властивості, які переводить оголошення: перше слово кожного пункту `transition`, або список `transition-property`. */
export function transitionProps(prop, value) {
  if (prop === "transition-property") return value.split(",").map((s) => s.trim());
  if (prop !== "transition") return [];
  return splitSelectors(value).map((s) => s.trim().split(/\s+/)[0]);
}

export function cssViolations(css) {
```

- [ ] **Крок 5: правило.** У `tests/_ds-css.mjs`:

<!-- replace: tests/_ds-css.mjs -->
Знайти:
```js
      if (/\b(?:translate[XYZ3d]*|scale[XYZ3d]*)\(/.test(value) && !value.includes("var(--ds-move)")) out.push(`move: ${at}`);
```
Замінити на:
```js
      if (/\b(?:translate[XYZ3d]*|scale[XYZ3d]*)\(/.test(value) && !value.includes("var(--ds-move)")) out.push(`move: ${at}`);
      for (const name of transitionProps(prop, value)) {
        if (name === "none" || TRANSITION_PROPS.includes(name)) continue;
        if (splitSelectors(selector).every((sel) => (TRANSITION_EXCEPTIONS[sel] ?? []).includes(name))) continue;
        out.push(`transition ${name}: ${at}`);
      }
```

- [ ] **Крок 6: червоний на справжньому файлі.** `node --test tests/ds-css.test.mjs` → `not ok … app/ds.css дотримується правил` рівно з п'ятьма порушеннями — саме тими, що назвала спека (5.3):
  ```text
  transition background-color: .ds-chip { transition }
  transition background-color: .ds-btn { transition }
  transition color: .ds-btn { transition }
  transition box-shadow: .ds-field { transition }
  transition color: .ds-seg__item { transition }
  ```

- [ ] **Крок 7: чип — наведення миттєве.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
color:var(--ds-fg-1);font-weight:var(--ds-fw-2);cursor:pointer;transition:background-color var(--ds-d-1) var(--ds-ease-out)}
```
Замінити на:
```css
color:var(--ds-fg-1);font-weight:var(--ds-fw-2);cursor:pointer}
```

- [ ] **Крок 8: кнопка — лише натиск.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
  transition:background-color var(--ds-d-1) var(--ds-ease-out),color var(--ds-d-1) var(--ds-ease-out),transform var(--ds-d-1) var(--ds-ease-out)}
```
Замінити на:
```css
  transition:transform var(--ds-d-1) var(--ds-ease-out)}
```

- [ ] **Крок 9: поле — кільце миттєве.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
  cursor:text;transition:box-shadow var(--ds-d-1) var(--ds-ease-out)}
```
Замінити на:
```css
  cursor:text}
```

- [ ] **Крок 10: пункт сегмента — колір миттєво.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
  white-space:nowrap;cursor:pointer;transition:color var(--ds-d-1) var(--ds-ease-out)}
```
Замінити на:
```css
  white-space:nowrap;cursor:pointer}
```

- [ ] **Крок 11: зелений.** `node --test tests/ds-css.test.mjs` → `# pass 6`; `node --test tests/ds-*.test.mjs` → `# pass 65`.

- [ ] **Крок 12: коміт.**
  ```bash
  git add tests/ds-css.test.mjs tests/_ds-css.mjs app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): охоронець transition — лише transform, opacity, display, overlay і названі винятки; наведення й кільце миттєві (М1, М2, М5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-css.test.mjs tests/_ds-css.mjs app/ds.css
  ```

- [ ] **Крок 13: свідок** (повернути плавне кільце поля):
  ```bash
  perl -pi -e 's/^  cursor:text\}/  cursor:text;transition:box-shadow var(--ds-d-1) var(--ds-ease-out)}/' app/ds.css && node --test tests/ds-css.test.mjs; git checkout -- app/ds.css
  ```
  Очікувано: `not ok … app/ds.css дотримується правил` з `transition box-shadow: .ds-field { transition }`.

---

## Завдання 3: бігунок сегмента — переїзд від кліку, стрибок від клавіш (М3, М4)

**Файли:**
- Змінити: `tests/live/ds-gallery.test.mjs`, `app/ds-segment.js`, `app/ds.css`

Бігунок тепер стоїть під обраним пунктом через `transform: translateX(…)` і `width` (обидва вбудованим стилем). Переїзд від кліку веде перехід CSS — він сам розвертається з поточного місця (М4). Клавіші, перший показ і зміна розміру ставлять бігунок без переходу: `transition: none` на одну зміну стилю. Тривалість переходу множиться на `--ds-move`, тож під «менше руху» бігунок стрибає (М10).

- [ ] **Крок 1: тест — клавіша.** У `tests/live/ds-gallery.test.mjs`:

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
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
```
Замінити на:
```js
test("сегмент: → обирає наступний, повз вимкнений; бігунок стрибає (клавіші — М3); фокус іде за вибором", async () => {
  const { page } = await open();
  const seg = page.locator('[data-case] .ds-seg[aria-label="Mode"]').first();
  await seg.locator('[aria-checked="true"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await seg.locator('[aria-checked="true"]').getAttribute("data-value"), "overview");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), "overview");
  const [moving, transform, want] = await seg.evaluate((el) => {
    const t = el.querySelector(".ds-seg__thumb");
    return [t.getAnimations().length, t.style.transform, `translateX(${el.querySelector('[aria-checked="true"]').offsetLeft}px)`];
  });
  assert.equal(moving, 0, "від клавіші бігунок не анімується");
  assert.equal(transform, want, "і одразу стоїть під обраним пунктом");
```

- [ ] **Крок 2: тест — розмір.** У `tests/live/ds-gallery.test.mjs`:

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
    return [t.style.left, t.style.width, `${b.offsetLeft}px`, `${b.offsetWidth}px`];
```
Замінити на:
```js
    return [t.style.transform, t.style.width, `translateX(${b.offsetLeft}px)`, `${b.offsetWidth}px`];
```

- [ ] **Крок 3: червоний.** Живий тест `ds-gallery` → `# fail 2`: «сегмент: → обирає наступний… — від клавіші бігунок не анімується» (`expected: 0`, `actual: 2`) і «бігунок іде за розміром пунктів» (`style.transform` порожній).

- [ ] **Крок 4: опис модуля.** У `app/ds-segment.js`:

<!-- replace: app/ds-segment.js -->
Знайти:
```js
 * Сегмент дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `role="radiogroup"`, пункти 28 у рамці 32, бігунок
 * переїжджає (`flip` з `motion.js`). Вимкнений пункт показує видиму причину (`why`). Пункт без тексту мусить мати `tip`:
 * він стає `aria-label` і тултіпом. Клавіші — чиста функція `segKey` (APG radiogroup).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { flip } from "./motion.js";
```
Замінити на:
```js
 * Сегмент дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `role="radiogroup"`, пункти 28 у рамці 32. Бігунок
 * переїжджає переходом CSS від кліку і стрибає від клавіш (спека, 5.3: М3, М4). Вимкнений пункт показує видиму причину
 * (`why`). Пункт без тексту мусить мати `tip`: він стає `aria-label` і тултіпом. Клавіші — чиста функція `segKey`.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
```

- [ ] **Крок 5: підпис контролера.** У `app/ds-segment.js`:

<!-- replace: app/ds-segment.js -->
Знайти:
```js
/** Оживити сегмент: клік і клавіші міняють вибір, бігунок переїжджає. `onChange(value)` — лише коли вибір змінився.
 *  Бігунок також іде за розміром пунктів (пізній шрифт, інша мова підписів) — через `ResizeObserver`, де він є. */
export function attachSegment(root, { onChange = () => {} } = {}, env = {}) {
```
Замінити на:
```js
/** Оживити сегмент: клік і клавіші міняють вибір, бігунок переїжджає. `onChange(value)` — лише коли вибір змінився.
 *  Бігунок також іде за розміром пунктів (пізній шрифт, інша мова підписів) — через `ResizeObserver`, де він є. Рух —
 *  лише перехід CSS (тривалість × `--ds-move`, спека 5.1 М10, М12), тож середовища `motion.js` сегменту не треба. */
export function attachSegment(root, { onChange = () => {} } = {}) {
```

- [ ] **Крок 6: бігунок.** У `app/ds-segment.js`:

<!-- replace: app/ds-segment.js -->
Знайти:
```js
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
```
Замінити на:
```js
  /* Бігунок стоїть під обраним пунктом: `transform` (зсув) + `width` (виняток М5). `animate` — віддати зміну переходу
     CSS, що веде з того місця, де бігунок зараз (М4); інакше — стрибок: перехід вимкнено на одну зміну стилю (М3). */
  const place = (animate) => {
    const b = current();
    const set = () => {
      thumb.style.transform = `translateX(${b ? b.offsetLeft : 0}px)`;
      thumb.style.width = `${b ? b.offsetWidth : 0}px`;
    };
    if (animate) { set(); return; }
    thumb.style.transition = "none";
    set();
    void thumb.offsetWidth;   // застосувати нове місце без переходу, перш ніж повернути перехід
    thumb.style.transition = "";
  };
  /** `how`: `click` і `api` — переїзд, `key` — стрибок і фокус на обраний. */
  const select = (value, how) => {
    const b = items().find((x) => x.dataset.value === value);
    if (!b || b.disabled || b === current()) return;
    for (const x of items()) {
      const on = x === b;
      x.setAttribute("aria-checked", String(on));
      x.tabIndex = on ? 0 : -1;
    }
    place(how !== "key");
    if (how === "key") b.focus();
    onChange(value);
  };
  const onClick = (e) => {
    const b = e.target.closest?.(".ds-seg__item");
    if (b && root.contains(b)) select(b.dataset.value, "click");
  };
  const onKey = (e) => {
    const model = items().map((b) => ({ value: b.dataset.value, disabled: b.disabled }));
    const next = segKey(model, current()?.dataset.value, e.key);
    if (next == null) return;
    e.preventDefault();
    select(next, "key");
  };
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  /* Зміна розміру (пізній шрифт, інша мова): бігунок у русі — нове місце підхопить перехід; у спокої — стрибок. */
  const RO = root.ownerDocument?.defaultView?.ResizeObserver;
  const ro = RO ? new RO(() => place(thumb.getAnimations?.().length > 0)) : null;
  if (ro) for (const el of [root, ...items()]) ro.observe(el);
  place(false);
  return {
    select: (value) => select(value, "api"),
```

- [ ] **Крок 7: перехід бігунка.** У `app/ds.css` (правило `.ds-seg__thumb`; `width` — названий виняток охоронця):

<!-- replace: app/ds.css -->
Знайти:
```css
  transition:width var(--ds-d-2) var(--ds-ease-in-out)}
```
Замінити на:
```css
  transition:transform calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out),width calc(var(--ds-d-2)*var(--ds-move)) var(--ds-ease-out)}
```

- [ ] **Крок 8: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 65`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 9: коміт.**
  ```bash
  git add tests/live/ds-gallery.test.mjs app/ds-segment.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): сегмент — бігунок переїжджає переходом CSS від кліку з поточного місця, стрибає від клавіш (М3, М4)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-gallery.test.mjs app/ds-segment.js app/ds.css
  ```

- [ ] **Крок 10: свідок** (клавіші знову анімують):
  ```bash
  perl -pi -e 's/place\(how !== "key"\);/place(true);/' app/ds-segment.js
  ```
  Живий `ds-gallery` → `not ok … сегмент: → обирає наступний…`, «від клавіші бігунок не анімується». Потім `git checkout -- app/ds-segment.js`.

---

## Завдання 4: підсвітка палітри — тло обраного рядка (М1, М3)

**Файли:**
- Змінити: `tests/ds-palette.test.mjs`, `tests/live/ds-gallery.test.mjs`, `app/ds-palette.js`, `app/ds.css`

- [ ] **Крок 1: тест будівника.** У `tests/ds-palette.test.mjs`:

<!-- replace: tests/ds-palette.test.mjs -->
Знайти:
```js
test("список: групи з заголовками (порожні пропущено), рядки з наскрізними id, один обраний, підсвітка", () => {
  const html = paletteListHTML({ id: "p", groups: GROUPS, cursor: 1 });
  assert.match(html, /^<span class="ds-pal__hl" aria-hidden="true"><\/span>/);
```
Замінити на:
```js
test("список: групи з заголовками (порожні пропущено), рядки з наскрізними id, один обраний; окремого шару підсвітки нема", () => {
  const html = paletteListHTML({ id: "p", groups: GROUPS, cursor: 1 });
  assert.match(html, /^<div class="ds-pal__group"/, "підсвітка — тло обраного рядка, без руху (спека 5.3)");
```

- [ ] **Крок 2: живий тест.** У `tests/live/ds-gallery.test.mjs`:

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
test("палітра: ⌘K — фокус у полі; ↓ ↑ ведуть activedescendant і підсвітку по колу; фільтр; Enter запускає; Esc — фокус назад", async () => {
  const { page, errors } = await open();
  const modal = () => page.waitForFunction(() => document.getElementById("g-pal-dialog").matches(":modal"));
  const state = () => page.evaluate(() => {
    const input = document.querySelector("#g-pal-dialog .ds-pal__input");
    const o = document.getElementById(input.getAttribute("aria-activedescendant"));
    const hl = document.querySelector("#g-pal-dialog .ds-pal__hl");
    return { label: o.querySelector(".ds-pal__label").textContent, selected: o.getAttribute("aria-selected"), hl: hl.style.top, top: `${o.offsetTop}px` };
  });
  await page.keyboard.press("ControlOrMeta+k");
  await modal();
  await page.waitForFunction(() => document.querySelector("#g-pal-dialog .ds-pal__hl").offsetHeight > 0);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("ds-pal__input")), true);
  let s = await state();
  assert.deepEqual([s.label, s.selected, s.hl], ["Flow", "true", s.top]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  s = await state();
  assert.deepEqual([s.label, s.selected, s.hl], ["Overview", "true", s.top], "підсвітка стоїть під обраним рядком");
```
Замінити на:
```js
test("палітра: ⌘K — фокус у полі; ↓ ↑ ведуть activedescendant і підсвітку по колу, стрибком; фільтр; Enter запускає; Esc — фокус назад", async () => {
  const { page, errors } = await open();
  const modal = () => page.waitForFunction(() => document.getElementById("g-pal-dialog").matches(":modal"));
  const state = () => page.evaluate(() => {
    const input = document.querySelector("#g-pal-dialog .ds-pal__input");
    const o = document.getElementById(input.getAttribute("aria-activedescendant"));
    const other = document.querySelector('#g-pal-dialog [role="option"][aria-selected="false"]');
    return { label: o.querySelector(".ds-pal__label").textContent, selected: o.getAttribute("aria-selected"),
      lit: getComputedStyle(o).backgroundColor !== getComputedStyle(other).backgroundColor,
      moving: document.querySelector("#g-pal-dialog .ds-pal__list").getAnimations({ subtree: true }).length };
  });
  await page.keyboard.press("ControlOrMeta+k");
  await modal();
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("ds-pal__input")), true);
  let s = await state();
  assert.deepEqual([s.label, s.selected, s.lit], ["Flow", "true", true]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  s = await state();
  assert.deepEqual([s.label, s.selected, s.lit, s.moving], ["Overview", "true", true, 0], "підсвічено обраний рядок, нічого не їде (М3)");
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-palette.test.mjs` → `# fail 1` («список: … окремого шару підсвітки нема»); живий `ds-gallery` → `# fail 1` (палітра: `actual: false`, `expected: true` — обраний рядок без власного тла).

- [ ] **Крок 4: опис модуля.** У `app/ds-palette.js`:

<!-- replace: app/ds-palette.js -->
Знайти:
```js
 * Палітра ⌘K дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): поле — `role="combobox"`, список — `listbox`,
 * обраний рядок — `aria-activedescendant` (фокус лишається в полі). Підсвітка — окремий шар, що переїжджає `flip`-ом.
```
Замінити на:
```js
 * Палітра ⌘K дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): поле — `role="combobox"`, список — `listbox`,
 * обраний рядок — `aria-activedescendant` (фокус лишається в полі). Підсвітка — тло обраного рядка, без руху: за курсором
 * і від стрілок вона стрибає (спека, 5.3: М1, М3).
```

- [ ] **Крок 5: без `flip`.** У `app/ds-palette.js`:

<!-- replace: app/ds-palette.js -->
Знайти:
```js
import { kbdHTML } from "./ds-tag.js";
import { flip } from "./motion.js";
```
Замінити на:
```js
import { kbdHTML } from "./ds-tag.js";
```

- [ ] **Крок 6: список без шару підсвітки.** У `app/ds-palette.js`:

<!-- replace: app/ds-palette.js -->
Знайти:
```js
  return n ? `<span class="ds-pal__hl" aria-hidden="true"></span>${body}` : `<div class="ds-pal__empty">${esc(emptyText)}</div>`;
```
Замінити на:
```js
  return n ? body : `<div class="ds-pal__empty">${esc(emptyText)}</div>`;
```

- [ ] **Крок 7: курсор без анімації.** У `app/ds-palette.js`:

<!-- replace: app/ds-palette.js -->
Знайти:
```js
export function attachPalette(root, { groups = [], filter = (q, gs) => gs, emptyText = "", onRun = () => {} } = {}, env = {}) {
  const input = root.querySelector(".ds-pal__input");
  const list = root.querySelector(".ds-pal__list");
  const id = list.id.replace(/-list$/, "");
  const opts = () => [...list.querySelectorAll('[role="option"]')];
  let cursor = Math.max(0, opts().findIndex((o) => o.getAttribute("aria-selected") === "true"));
  const placeHl = () => {
    const hl = list.querySelector(".ds-pal__hl");
    const o = opts()[cursor];
    if (!hl || !o) return;
    hl.style.top = `${o.offsetTop}px`;
    hl.style.height = `${o.offsetHeight}px`;
  };
  const setCursor = (i, animate) => {
    const all = opts();
    const hl = list.querySelector(".ds-pal__hl");
    if (!all[i]) return;
    const apply = () => {
      all.forEach((o, k) => o.setAttribute("aria-selected", String(k === i)));
      cursor = i;
      placeHl();
    };
    if (animate && hl) flip(hl, apply, env);
    else apply();
    input.setAttribute("aria-activedescendant", all[i].id);
    all[i].scrollIntoView?.({ block: "nearest" });
  };
  const refresh = () => {
    cursor = 0;
    list.innerHTML = paletteListHTML({ id, groups: filter(input.value, groups), cursor, emptyText });
    const first = opts()[0];
    if (first) input.setAttribute("aria-activedescendant", first.id);
    else input.removeAttribute("aria-activedescendant");
    placeHl();
  };
```
Замінити на:
```js
export function attachPalette(root, { groups = [], filter = (q, gs) => gs, emptyText = "", onRun = () => {} } = {}) {
  const input = root.querySelector(".ds-pal__input");
  const list = root.querySelector(".ds-pal__list");
  const id = list.id.replace(/-list$/, "");
  const opts = () => [...list.querySelectorAll('[role="option"]')];
  let cursor = Math.max(0, opts().findIndex((o) => o.getAttribute("aria-selected") === "true"));
  const setCursor = (i) => {
    const all = opts();
    if (!all[i]) return;
    all.forEach((o, k) => o.setAttribute("aria-selected", String(k === i)));
    cursor = i;
    input.setAttribute("aria-activedescendant", all[i].id);
    all[i].scrollIntoView?.({ block: "nearest" });
  };
  const refresh = () => {
    cursor = 0;
    list.innerHTML = paletteListHTML({ id, groups: filter(input.value, groups), cursor, emptyText });
    const first = opts()[0];
    if (first) input.setAttribute("aria-activedescendant", first.id);
    else input.removeAttribute("aria-activedescendant");
  };
```

- [ ] **Крок 8: події без заміру шару.** У `app/ds-palette.js`:

<!-- replace: app/ds-palette.js -->
Знайти:
```js
    e.preventDefault();
    setCursor(next, true);
  };
  const onMove = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i >= 0 && i !== cursor) setCursor(i, true);
  };
  const onClick = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i < 0) return;
    setCursor(i, false);
    run();
  };
  input.addEventListener("input", refresh);
  input.addEventListener("keydown", onKey);
  list.addEventListener("pointermove", onMove);
  list.addEventListener("click", onClick);
  /* Палітра часто малюється схованою (у закритому діалозі): поки її не видно, заміри — нулі. */
  const RO = root.ownerDocument?.defaultView?.ResizeObserver;
  const ro = RO ? new RO(() => placeHl()) : null;
  ro?.observe(list);
  placeHl();
  return {
    refresh,
    destroy() {
      input.removeEventListener("input", refresh);
      input.removeEventListener("keydown", onKey);
      list.removeEventListener("pointermove", onMove);
      list.removeEventListener("click", onClick);
      ro?.disconnect();
    },
  };
```
Замінити на:
```js
    e.preventDefault();
    setCursor(next);
  };
  const onMove = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i >= 0 && i !== cursor) setCursor(i);
  };
  const onClick = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i < 0) return;
    setCursor(i);
    run();
  };
  input.addEventListener("input", refresh);
  input.addEventListener("keydown", onKey);
  list.addEventListener("pointermove", onMove);
  list.addEventListener("click", onClick);
  return {
    refresh,
    destroy() {
      input.removeEventListener("input", refresh);
      input.removeEventListener("keydown", onKey);
      list.removeEventListener("pointermove", onMove);
      list.removeEventListener("click", onClick);
    },
  };
```

- [ ] **Крок 9: стилі — список.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-pal__list{position:relative;max-height:var(--_max);overflow:auto;padding:var(--ds-g-2)}
.ds-pal__hl{position:absolute;z-index:0;left:var(--ds-g-2);right:var(--ds-g-2);top:0;height:0;border-radius:var(--ds-r-2);background:var(--ds-hover)}
```
Замінити на:
```css
.ds-pal__list{max-height:var(--_max);overflow:auto;padding:var(--ds-g-2)}
```

- [ ] **Крок 10: стилі — рядок.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-pal__item{position:relative;z-index:1;display:flex;align-items:center;gap:var(--ds-g-4);height:var(--ds-h-4);padding:0 var(--ds-g-4);
```
Замінити на:
```css
.ds-pal__item{display:flex;align-items:center;gap:var(--ds-g-4);height:var(--ds-h-4);padding:0 var(--ds-g-4);
```

- [ ] **Крок 11: стилі — обраний рядок.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-pal__item[aria-selected="true"]{color:var(--ds-fg-1)}
```
Замінити на:
```css
.ds-pal__item[aria-selected="true"]{background:var(--ds-hover);color:var(--ds-fg-1)}
```

- [ ] **Крок 12: зелений.** `grep -c "ds-pal__hl" app/ds-palette.js app/ds.css` → обидва `0`; `node --test tests/ds-*.test.mjs` → `# pass 65`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 13: коміт.**
  ```bash
  git add tests/ds-palette.test.mjs tests/live/ds-gallery.test.mjs app/ds-palette.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): палітра — підсвітка є тлом обраного рядка, без шару й без руху за курсором і від стрілок (М1, М3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-palette.test.mjs tests/live/ds-gallery.test.mjs app/ds-palette.js app/ds.css
  ```

- [ ] **Крок 14: свідок** (обраний рядок без тла):
  ```bash
  perl -pi -e 's/\.ds-pal__item\[aria-selected="true"\]\{background:var\(--ds-hover\);/.ds-pal__item[aria-selected="true"]{/' app/ds.css
  ```
  Живий `ds-gallery` → `not ok … палітра: ⌘K…`. Потім `git checkout -- app/ds.css`.

---

## Завдання 5: картки `MOTION` і розділ Motion у вітрині

**Файли:**
- Змінити: `tests/ds-gallery.test.mjs` (дописати), `app/ds-gallery.js`, `app/ds.html`

Розділ Motion — між компонентами й живим розділом: картка на кожен запис `MOTION` із живим екземпляром (`id="m-<id>"`), кнопкою «Replay» і полями картки (5.2). У панелі вітрини — «Pause» і повзунок часу: пауза зупиняє всі анімації сторінки (`document.getAnimations()`), повзунок ставить їм `currentTime` кроком 16 мс. Розділ не має `id="c-…"`, тож еталон `ds-ref` його не знімає. Вітрина більше не розгортає `env` у свій `genv`: множники руху тепер у CSS (М12), і розгортання заморозило б геттери.

- [ ] **Крок 1: тест.** Дописати в кінець `tests/ds-gallery.test.mjs`:

<!-- append: tests/ds-gallery.test.mjs -->
```js
/* ───── 1c: мікровзаємодії (спека компонентів, 5.2–5.3) ───── */
import { MOTION, motionHTML } from "../app/ds-gallery.js";
import { TRANSITION_PROPS, TRANSITION_EXCEPTIONS } from "./_ds-css.mjs";

/** Рядки таблиці 5.3 спеки — по запису `MOTION` на кожен. Новий рядок спеки додається сюди й у `MOTION` разом. */
const ROWS_5_3 = ["button-hover", "button-press", "field-focus", "segment-select", "menu-open", "menu-highlight",
  "tooltip-show", "toast", "dialog", "palette-highlight"];

test("MOTION: по запису на кожен рядок таблиці 5.3 — без зайвих і без повторів", () => {
  assert.deepEqual(MOTION.map((m) => m.id), ROWS_5_3);
});

test("MOTION: поля картки за 5.2 — кроки 1…4, криві токенів, словники keyboard / interrupt / reduced", () => {
  for (const m of MOTION) {
    for (const t of [m.enter, m.exit].filter(Boolean)) {
      assert.ok(Number.isInteger(t.d) && t.d >= 1 && t.d <= 4, `${m.id}: крок ${t.d}`);
      assert.ok(["out", "inOut", "in"].includes(t.ease), `${m.id}: крива ${t.ease}`);
    }
    assert.ok(["jump", "same", "none"].includes(m.keyboard), `${m.id}: keyboard ${m.keyboard}`);
    assert.ok(["retarget", "replace", "none"].includes(m.interrupt), `${m.id}: interrupt ${m.interrupt}`);
    assert.ok(["fade", "jump", "none"].includes(m.reduced), `${m.id}: reduced ${m.reduced}`);
    assert.equal(m.animates.length === 0, m.enter == null, `${m.id}: нічого не рухається ⇔ немає часу появи`);
    assert.ok(m.component && m.name && m.trigger && m.note, `${m.id}: тексти картки`);
  }
});

test("MOTION називає лише те, що пропускає охоронець ds.css (М5)", () => {
  const allowed = [...TRANSITION_PROPS, ...Object.values(TRANSITION_EXCEPTIONS).flat()];
  assert.deepEqual(MOTION.flatMap((m) => m.animates.filter((p) => !allowed.includes(p)).map((p) => `${m.id}: ${p}`)), []);
});

test("розділ Motion: картка, живий екземпляр і «Replay» на кожен запис; id унікальні разом із випадками", () => {
  const html = motionHTML();
  for (const m of MOTION) {
    for (const attr of [`data-motion="${m.id}"`, `id="m-${m.id}"`, `data-replay="${m.id}"`]) assert.ok(html.includes(attr), `${m.id}: ${attr}`);
  }
  const ids = [...CASES, { html }].flatMap((c) => [...c.html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-gallery.test.mjs` → FAIL: `SyntaxError: … does not provide an export named 'MOTION'`.

- [ ] **Крок 3: імпорт тривалостей.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { paletteHTML, attachPalette } from "./ds-palette.js";
```
Замінити на:
```js
import { paletteHTML, attachPalette } from "./ds-palette.js";
import { DURATIONS } from "./motion.js";
```

- [ ] **Крок 4: `MOTION`, екземпляри й картки.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases()]);
```
Замінити на:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases()]);

/* ───── Мікровзаємодії (спека компонентів, 5.2–5.3) ───── */

/**
 * Мікровзаємодії партії 1 — по рядку таблиці 5.3 спеки. З цих записів вітрина малює картки розділу Motion, і їх же
 * проходить живий `tests/live/ds-motion.test.mjs`. `enter` / `exit` — крок тривалості (`--ds-d-N`) і крива токена
 * (`out`, `inOut`, `in`); `keyboard`: `jump` (М3), `same` (одиночна дія), `none`; `interrupt`: `retarget` (М4), `replace`,
 * `none`; `reduced` — що лишається під «менше руху»: `fade`, `jump`, `none` (нічого не рухається).
 */
export const MOTION = Object.freeze([
  { id: "button-hover", component: "button", name: "Hover", trigger: "Pointer over a button or a chip",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The background changes at once: a fading hover trails the pointer by one control (M1)." },
  { id: "button-press", component: "button", name: "Press", trigger: ":active from the pointer, Space or Enter",
    animates: ["transform"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "none",
    note: "Shrinks by 2% while held; a release turns it back from where it is." },
  { id: "field-focus", component: "field", name: "Focus ring", trigger: "Focus",
    animates: [], enter: null, exit: null, keyboard: "same", interrupt: "none", reduced: "none",
    note: "The ring appears at once (M2)." },
  { id: "segment-select", component: "segment", name: "Select", trigger: "Click; ← → Home End",
    animates: ["transform", "width"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "jump", interrupt: "retarget", reduced: "jump",
    note: "The thumb slides from where it is. Width is the named exception (M5): the thumb is absolute and rounded, so scaling would bend its radius, and it pushes nothing. Keys jump (M3)." },
  { id: "menu-open", component: "menu", name: "Open and close", trigger: "Click; Enter, Space, ↓ ↑ on the button; Esc",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Drops 4px into place; closing only fades, a step faster (M6)." },
  { id: "menu-highlight", component: "menu", name: "Item highlight", trigger: "Pointer; ↑ ↓ Home End, first letter",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "Focus and background move to the item at once (M1, M3)." },
  { id: "tooltip-show", component: "tooltip", name: "Show and hide", trigger: "Hover or keyboard focus: 500 ms, warm group 300 ms",
    animates: ["opacity"], enter: { d: 1, ease: "out" }, exit: { d: 1, ease: "out" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Only fades, on the shortest step both ways. The wait is for the resting pointer only (M8)." },
  { id: "toast", component: "toast", name: "Appear and leave", trigger: "showToast; after 4 s, the action, Dismiss",
    animates: ["opacity", "transform"], enter: { d: 3, ease: "out" }, exit: { d: 2, ease: "in" }, keyboard: "same", interrupt: "replace", reduced: "fade",
    note: "Rises 8px into place and leaves by fading. A new toast replaces the old one." },
  { id: "dialog", component: "dialog", name: "Open and close", trigger: "openDialog; Esc or an action",
    animates: ["opacity", "transform"], enter: { d: 3, ease: "out" }, exit: { d: 2, ease: "in" }, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "Grows from 98% and shrinks back on close; the backdrop only fades." },
  { id: "palette-highlight", component: "palette", name: "Row highlight", trigger: "Pointer; ↑ ↓",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The selected row's background changes at once (M1, M3)." },
].map(Object.freeze));

const M_MENU = [{ label: "Rename", kbd: "F2" }, { label: "Duplicate" }, { label: "Move to…" }, { type: "sep" }, { label: "Delete", danger: true }];
const menuStage = (id) => buttonHTML({ label: "Page actions", icon: "dots", kind: "line", attrs: `id="m-${id}-btn"` })
  + menuHTML({ id: `m-${id}-menu`, label: "Page actions", items: M_MENU });

/** Живий екземпляр кожної картки; картку й екземпляр знаходять за `id="m-<id>"` (так і живий тест). */
const STAGES = {
  "button-hover": () => buttonHTML({ label: "Hover me" }) + chipHTML({ label: "Budgets", icon: "page" }),
  "button-press": () => buttonHTML({ label: "Press me", kind: "primary" }),
  "field-focus": () => fieldHTML({ label: "Search pages", placeholder: "Search pages…", icon: "search" }),
  "segment-select": () => segmentHTML({ label: "Mode", items: MODES, value: "layout" }),
  "menu-open": () => menuStage("menu-open"),
  "menu-highlight": () => menuStage("menu-highlight"),
  "tooltip-show": () => buttonHTML({ label: "Inspect", icon: "inspect", iconOnly: true, kind: "ghost", kbd: "I" }),
  toast: () => buttonHTML({ label: "Show toast", kind: "line" }) + toastHostHTML(),
  dialog: () => buttonHTML({ label: "Open dialog", kind: "line" })
    + dialogHTML({ id: "m-dialog-dlg", title: "Rename page", closeLabel: "Close", bodyHTML: "<p>The page keeps its iterations and comments.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Rename", kind: "primary", value: "rename" }] }),
  "palette-highlight": () => paletteHTML({ id: "m-pal", label: "Commands", placeholder: "Type a command…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }),
};

const CURVE = { out: "ease-out", inOut: "ease-in-out", in: "ease-in" };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const timing = (t) => (t ? `--ds-d-${t.d} · ${DURATIONS[t.d]} ms · ${CURVE[t.ease]}` : "—");
const WORDS = {
  keyboard: { jump: "Jumps, no animation (M3)", same: "Same as the pointer", none: "—" },
  interrupt: { retarget: "Turns from where it is (M4)", replace: "The new one replaces the old", none: "—" },
  reduced: { fade: "Fades only", jump: "Jumps", none: "Nothing moves" },
};

/** Розділ Motion: картка на кожен запис `MOTION` — живий екземпляр, «Replay», тригер, що рухається, час, клавіші. */
export function motionHTML() {
  return `<section id="motion"><h2>Motion</h2><p class="g-note">Every micro-interaction in the components (spec, section 5). `
    + "Replay runs it on the instance in the card. Pause in the bar stops every animation on the page; the time slider then scrubs them frame by frame.</p>"
    + `<div class="g-cards">${MOTION.map((m) => `<article class="g-card" data-motion="${m.id}"><div class="g-card__head"><h3>${cap(m.component)} · ${m.name}</h3>`
      + buttonHTML({ label: "Replay", icon: "refresh", kind: "ghost", size: "sm", attrs: `data-replay="${m.id}"` }) + "</div>"
      + `<div class="g-stage" id="m-${m.id}">${STAGES[m.id]()}</div><dl class="g-dl">`
      + [["Trigger", m.trigger], ["Moves", m.animates.join(", ") || "Nothing: changes at once"], ["Enter", timing(m.enter)], ["Exit", timing(m.exit)],
        ["Keys", WORDS.keyboard[m.keyboard]], ["Interrupted", WORDS.interrupt[m.interrupt]], ["Reduced motion", WORDS.reduced[m.reduced]]]
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")
      + `</dl><p class="g-note">${m.note}</p></article>`).join("")}</div></section>`;
}
```

- [ ] **Крок 5: панель — «Pause» і час.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    + segmentHTML({ label: "Motion", items: [{ value: "normal", label: "Normal" }, { value: "slow", label: "Slow ×4" }, { value: "still", label: "No movement" }], value: "normal", size: "sm", attrs: 'id="g-motion"' })
    + `</header>`;
```
Замінити на:
```js
    + segmentHTML({ label: "Motion", items: [{ value: "normal", label: "Normal" }, { value: "slow", label: "Slow ×4" }, { value: "still", label: "No movement" }], value: "normal", size: "sm", attrs: 'id="g-motion"' })
    + buttonHTML({ label: "Pause", kind: "line", size: "sm", pressed: false, attrs: 'id="g-pause"' })
    + `<label class="g-range">Time <input type="range" id="g-time" min="0" max="320" step="16" value="0" disabled></label>`
    + `<output class="g-time" id="g-time-out" for="g-time">0 ms · frame 0</output>`
    + `</header>`;
```

- [ ] **Крок 6: живий розділ без `genv`.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
function attachLive(doc, genv) {
  const out = doc.getElementById("g-out");
  const say = (text) => { out.textContent = text; };
  attachMenu(doc.getElementById("g-menu-btn"), doc.getElementById("g-menu"), {
    onSelect: ({ value, checked }) => say(`Menu: ${value}${checked == null ? "" : ` ${checked}`}`),
  });
  const host = doc.getElementById("g-toasts");
  doc.getElementById("g-toast-btn").addEventListener("click", () => showToast(host, { text: "Page published", closeLabel: "Dismiss" }, genv));
  doc.getElementById("g-toast-act").addEventListener("click", () => showToast(host,
    { text: "Page deleted", action: "Undo", closeLabel: "Dismiss", onAction: () => say("Toast: undo") }, genv));
  const dialog = doc.getElementById("g-dialog");
  doc.getElementById("g-dialog-btn").addEventListener("click", async () => say(`Dialog: ${await openDialog(dialog)}`));
  const palDialog = doc.getElementById("g-pal-dialog");
  const pal = attachPalette(palDialog.querySelector(".ds-pal"),
    { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY, onRun: (id) => palDialog.close(id) }, genv);
  const openPal = async () => {
    if (palDialog.open) return;
    palDialog.querySelector(".ds-pal__input").value = "";
    pal.refresh();
    const id = await openDialog(palDialog);
    if (id) say(`Palette: ${id}`);
  };
  doc.getElementById("g-pal-btn").addEventListener("click", openPal);
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); }
  });
  for (const p of doc.querySelectorAll(".g-main [data-case] .ds-pal")) {
    attachPalette(p, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY }, genv);
  }
  mountTooltips(doc, genv);
}
```
Замінити на:
```js
function attachLive(doc, env) {
  const out = doc.getElementById("g-out");
  const say = (text) => { out.textContent = text; };
  attachMenu(doc.getElementById("g-menu-btn"), doc.getElementById("g-menu"), {
    onSelect: ({ value, checked }) => say(`Menu: ${value}${checked == null ? "" : ` ${checked}`}`),
  });
  const host = doc.getElementById("g-toasts");
  doc.getElementById("g-toast-btn").addEventListener("click", () => showToast(host, { text: "Page published", closeLabel: "Dismiss" }, env));
  doc.getElementById("g-toast-act").addEventListener("click", () => showToast(host,
    { text: "Page deleted", action: "Undo", closeLabel: "Dismiss", onAction: () => say("Toast: undo") }, env));
  const dialog = doc.getElementById("g-dialog");
  doc.getElementById("g-dialog-btn").addEventListener("click", async () => say(`Dialog: ${await openDialog(dialog)}`));
  const palDialog = doc.getElementById("g-pal-dialog");
  const pal = attachPalette(palDialog.querySelector(".ds-pal"),
    { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY, onRun: (id) => palDialog.close(id) });
  const openPal = async () => {
    if (palDialog.open) return;
    palDialog.querySelector(".ds-pal__input").value = "";
    pal.refresh();
    const id = await openDialog(palDialog);
    if (id) say(`Palette: ${id}`);
  };
  doc.getElementById("g-pal-btn").addEventListener("click", openPal);
  doc.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPal(); }
  });
  for (const p of doc.querySelectorAll(".g-main [data-case] .ds-pal")) {
    attachPalette(p, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY });
  }
  mountTooltips(doc, env);
}
```

- [ ] **Крок 7: «Replay», покадровий перегляд, початок `renderGallery`.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`), його `scale` міняє панель. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  const state = { still: false };
  const genv = { ...env, matchMedia: (q) => (state.still && q.includes("reduced-motion") ? { matches: true } : env.matchMedia?.(q)) };
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}${liveHTML()}</main>`;
```
Замінити на:
```js
/** «Replay» кожної картки Motion: запустити мікровзаємодію на її екземплярі. Паузи сценарію × `--ds-motion`: «×4» сповільнює й їх. */
function attachMotion(doc, env) {
  const stage = (id) => doc.getElementById(`m-${id}`);
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms * (env.scale ?? 1)); });
  const flash = async (el, state, ms) => { el.setAttribute("data-ds-force", state); await wait(ms); el.removeAttribute("data-ds-force"); };
  const seg = attachSegment(stage("segment-select").querySelector(".ds-seg"));
  const menus = Object.fromEntries(["menu-open", "menu-highlight"].map((id) => [id, attachMenu(stage(id).querySelector(".ds-btn"), stage(id).querySelector(".ds-menu"))]));
  const toastHost = stage("toast").querySelector(".ds-toasts");
  stage("toast").querySelector(".ds-btn").addEventListener("click", () => showToast(toastHost, { text: "Page saved", closeLabel: "Dismiss" }, env));
  const dialog = stage("dialog").querySelector("dialog");
  stage("dialog").querySelector(".ds-btn").addEventListener("click", () => openDialog(dialog));
  const pal = stage("palette-highlight").querySelector(".ds-pal");
  attachPalette(pal, { groups: PAL_GROUPS, filter: palFilter, emptyText: PAL_EMPTY });
  const tipBtn = stage("tooltip-show").querySelector(".ds-btn");
  const REPLAY = {
    "button-hover": () => { for (const el of stage("button-hover").children) flash(el, "hover", 600); },
    "button-press": () => flash(stage("button-press").querySelector(".ds-btn"), "active", 300),
    "field-focus": () => flash(stage("field-focus").querySelector(".ds-field"), "focus", 800),
    "segment-select": () => {
      const items = [...stage("segment-select").querySelectorAll(".ds-seg__item")];
      const i = items.findIndex((b) => b.getAttribute("aria-checked") === "true");
      seg.select(items[(i + 1) % items.length].dataset.value);
    },
    "menu-open": async () => { menus["menu-open"].open(0); await wait(900); menus["menu-open"].close(); },
    /* Фокус зі сценарію після кліку миші — не `:focus-visible`, тож підсвітку показує примус вітрини, пункт за пунктом. */
    "menu-highlight": async () => {
      const m = menus["menu-highlight"];
      m.open(0);
      for (const el of stage("menu-highlight").querySelectorAll(".ds-menu__item")) {
        el.setAttribute("data-ds-force", "hover");
        await wait(250);
        el.removeAttribute("data-ds-force");
      }
      m.close();
    },
    "tooltip-show": async () => {
      tipBtn.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      await wait(1400);
      tipBtn.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
    },
    toast: () => stage("toast").querySelector(".ds-btn").click(),
    dialog: async () => { const done = openDialog(dialog); await wait(900); dialog.close("replay"); await done; },
    "palette-highlight": async () => {
      const input = pal.querySelector(".ds-pal__input");
      for (let i = 0; i < 3; i += 1) { input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); await wait(250); }
    },
  };
  for (const b of doc.querySelectorAll("[data-replay]")) b.addEventListener("click", () => REPLAY[b.dataset.replay]());
}

/**
 * Покадровий перегляд (спека, 5.6): «Pause» зупиняє всі анімації сторінки — і CSS-переходи, і WAAPI; повзунок ставить їм
 * `currentTime` (крок 16 мс — стрілками). Поки на паузі, нові анімації (Replay) теж стають на час повзунка.
 */
function attachFrames(doc) {
  const btn = doc.getElementById("g-pause");
  const range = doc.getElementById("g-time");
  const out = doc.getElementById("g-time-out");
  const win = doc.defaultView;
  const end = (a) => a.effect?.getComputedTiming().endTime ?? 0;
  let paused = false, raf = 0;
  const seek = () => {
    const t = Number(range.value);
    for (const a of doc.getAnimations()) { a.pause(); a.currentTime = Math.min(t, end(a)); }
    out.textContent = `${t} ms · frame ${Math.round(t / 16)}`;
  };
  const hold = () => {
    const all = doc.getAnimations();
    const longest = Math.max(320, ...all.map(end).filter(Number.isFinite));
    range.max = String(Math.ceil(longest / 16) * 16);
    if (all.some((a) => a.playState === "running")) seek();
    raf = win.requestAnimationFrame(hold);
  };
  btn.addEventListener("click", () => {
    paused = !paused;
    btn.setAttribute("aria-pressed", String(paused));
    range.disabled = !paused;
    if (paused) { range.value = "0"; seek(); hold(); return; }
    win.cancelAnimationFrame(raf);
    for (const a of doc.getAnimations()) a.play();
  });
  range.addEventListener("input", seek);
}

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`): множники руху воно читає з CSS
    (М12), тож панель вітрини міняє лише CSS. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}${motionHTML()}${liveHTML()}</main>`;
```

- [ ] **Крок 8: кінець `renderGallery`.** У `app/ds-gallery.js`:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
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
  attachLive(doc, genv);
```
Замінити на:
```js
  attachSegment(doc.getElementById("g-space"), { onChange: (v) => { html.dataset.spaceColor = v; ratios(); } });
  attachSegment(doc.getElementById("g-scene"), { onChange: (v) => { if (v === "dark") html.dataset.scene = "dark"; else delete html.dataset.scene; } });
  attachSegment(doc.getElementById("g-motion"), { onChange: (v) => {
    /* Знімаємо, а не ставимо 1: інакше вбудований стиль перебив би системне «менше руху» з tokens.css. JS читає обидва
       множники з CSS (М12), тож іншого перемикача не треба. */
    if (v === "slow") html.style.setProperty("--ds-motion", "4"); else html.style.removeProperty("--ds-motion");
    if (v === "still") html.style.setProperty("--ds-move", "0"); else html.style.removeProperty("--ds-move");
  } });
  doc.getElementById("g-contrast").addEventListener("input", (e) => { html.style.setProperty("--ds-contrast", e.target.value); ratios(); });
  doc.getElementById("g-play").addEventListener("click", () => { for (const d of doc.querySelectorAll(".g-dot")) d.classList.toggle("g-dot--end"); });
  for (const seg of root.querySelectorAll(".g-main [data-case] .ds-seg")) attachSegment(seg);
  attachLive(doc, env);
  attachMotion(doc, env);
  attachFrames(doc);
```

- [ ] **Крок 9: стилі розділу.** У `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```css
  .g-out{min-height:var(--ds-lh-3);margin:var(--ds-g-5) 0 0;color:var(--ds-fg-3)}
```
Замінити на:
```css
  .g-out{min-height:var(--ds-lh-3);margin:var(--ds-g-5) 0 0;color:var(--ds-fg-3)}
  .g-range input[type="range"]{width:96px}
  .g-time{min-width:112px;color:var(--ds-fg-2);font-variant-numeric:tabular-nums}
  .g-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:var(--ds-g-5)}
  .g-card{display:grid;align-content:start;gap:var(--ds-g-4);padding:var(--ds-g-5);border-radius:var(--ds-r-3);background:var(--ds-bg-base);box-shadow:inset 0 0 0 1px var(--ds-line-1)}
  .g-card__head{display:flex;align-items:center;justify-content:space-between;gap:var(--ds-g-4)}
  .g-card h3{margin:0;font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);font-weight:var(--ds-fw-2)}
  .g-card .g-note{margin:0}
  .g-stage{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ds-g-4);min-height:var(--ds-h-head);padding:var(--ds-g-4);border-radius:var(--ds-r-2);background:var(--ds-bg-panel)}
  .g-stage>.ds-field{width:220px}
  .g-stage>.ds-toasts{position:static}
  .g-stage>.ds-pal{width:100%;border-radius:var(--ds-r-3);background:var(--ds-bg-overlay);box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1)}
  .g-dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--ds-g-2) var(--ds-g-5);margin:0;font-size:var(--ds-fs-2);line-height:var(--ds-lh-2)}
  .g-dl dt{color:var(--ds-fg-3)}
  .g-dl dd{margin:0}
```

- [ ] **Крок 10: зелений.** `grep -c genv app/ds-gallery.js` → `0`; `node --test tests/ds-gallery.test.mjs` → `# pass 11`; `node --test tests/ds-*.test.mjs` → `# pass 69`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): вітрина — картки мікровзаємодій MOTION з живими екземплярами й Replay, покадровий перегляд; множники руху лише з CSS" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html
  ```

- [ ] **Крок 12: свідок** (запис `MOTION` розійшовся з рядком спеки):
  ```bash
  perl -pi -e 's/id: "field-focus"/id: "field-ring"/' app/ds-gallery.js && node --test tests/ds-gallery.test.mjs; git checkout -- app/ds-gallery.js
  ```
  Очікувано: `# fail 2` — `not ok … MOTION: по запису на кожен рядок таблиці 5.3…` і `not ok … розділ Motion: картка, живий екземпляр і «Replay» на кожен запис…`.

---

## Завдання 6: живий тест мікровзаємодій

**Файли:**
- Створити: `tests/live/ds-motion.test.mjs`
- Змінити: `app/ds.css`

Тест іде по `MOTION`: для кожної картки — справжня миша й клавіатура на її екземплярі; анімації міряє `getAnimations({ subtree: true })` (з псевдоелементами, без дискретних `display` / `overlay`). Тривалості — з `--ds-motion: 4`, тож очікування — `DURATIONS[d] × 4`; зникнення тоста (WAAPI) заодно доводить М12. Окремо — reduced motion (`reducedMotion: "reduce"` сторінки) і покадровий перегляд.

- [ ] **Крок 1: тест.** Створіть `tests/live/ds-motion.test.mjs`:

<!-- file: tests/live/ds-motion.test.mjs -->
```js
/**
 * Мікровзаємодії компонентів у браузері (спека компонентів, 5.6): кожен запис `MOTION` вітрини перевіряється на живому
 * екземплярі зі своєї картки — що рухається, з якою тривалістю й кривою токена; клавіші — стрибком (М3); перерване —
 * з поточного місця (М4); наведення — без анімацій (М1); під reduced motion — без переміщень (М10). Плюс покадровий
 * перегляд вітрини. Тривалості міряються з `--ds-motion: 4`: короткі переходи не встигають скінчитися між кроками
 * тесту, а JS-анімації (зникнення тоста) заодно доводять, що беруть множник із CSS (М12).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { MOTION } from "../../app/ds-gallery.js";
import { DURATIONS, cssCurve } from "../../app/motion.js";

const PORT_BASE = 55300;
const SLOW = 4;
let server, browser;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

/** Вітрина з `--ds-motion: 4`; `reduced` — системне «менше руху». */
async function open({ reduced = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${server.base}/ds.html`);
  await page.waitForSelector("[data-motion]");
  await page.evaluate(async (slow) => {
    document.documentElement.style.setProperty("--ds-motion", String(slow));
    document.querySelector(".g-bar").style.position = "static";
    await document.fonts.ready;
  }, SLOW);
  return { page, errors };
}

/**
 * Анімації елемента разом із нащадками й псевдоелементами: властивості, тривалість, крива, і чи стоїть `transform`
 * на місці в усіх ключових кадрах (`still`). `display` і `overlay` — дискретні кроки появи, не рух: їх не беремо.
 */
const anims = (page, selector) => page.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).map((a) => {
  const frames = a.effect.getKeyframes();
  const props = a.transitionProperty ? [a.transitionProperty]
    : [...new Set(frames.flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k));
  const still = frames.every((k) => !k.transform || new DOMMatrixReadOnly(k.transform).isIdentity);
  return { props, duration: a.effect.getTiming().duration, easing: a.effect.getTiming().easing.replace(/\s/g, ""), still };
}).filter((a) => !a.props.every((p) => p === "display" || p === "overlay")), selector);

/** Анімації `list` — саме те, що обіцяє картка `m` для фази `phase` (`enter` / `exit`). */
function expectPhase(list, m, phase) {
  assert.ok(list.length > 0, `${m.id} ${phase}: жодної анімації`);
  const want = { duration: DURATIONS[m[phase].d] * SLOW, easing: cssCurve(m[phase].ease).replace(/\s/g, "") };
  for (const a of list) {
    assert.ok(a.props.every((p) => m.animates.includes(p)), `${m.id} ${phase}: рухає ${a.props}, у картці — ${m.animates}`);
    assert.deepEqual({ duration: a.duration, easing: a.easing }, want, `${m.id} ${phase}: ${a.props}`);
  }
}

const card = (id) => MOTION.find((m) => m.id === id);
/** Елемент усередині живого екземпляра картки. */
const at = (id, sel = "") => `#m-${id}${sel ? ` ${sel}` : ""}`;
const settle = (page, sel) => page.waitForFunction((s) => document.querySelector(s).getAnimations({ subtree: true }).length === 0, sel);

/** Перевірка кожного запису `MOTION`; новий запис без перевірки тут — червоний тест нижче. */
const CHECKS = {
  async "button-hover"(page) {
    for (const sel of [at("button-hover", ".ds-btn"), at("button-hover", ".ds-chip")]) {
      await page.hover(sel);
      assert.deepEqual(await anims(page, sel), [], `${sel}: наведення без переходу (М1)`);
    }
  },
  async "button-press"(page, m) {
    const sel = at("button-press", ".ds-btn");
    await page.hover(sel);
    await page.mouse.down();
    expectPhase(await anims(page, sel), m, "enter");
    await settle(page, sel);   // відпущене посередині вертається коротше (М4) — міряємо повне зникнення
    await page.mouse.up();
    expectPhase(await anims(page, sel), m, "exit");
    await settle(page, sel);
    await page.focus(sel);
    await page.keyboard.down(" ");
    expectPhase(await anims(page, sel), m, "enter");
    await page.keyboard.up(" ");
  },
  async "field-focus"(page) {
    await page.click(at("field-focus", "input"));
    assert.deepEqual(await anims(page, at("field-focus")), [], "кільце фокуса — миттєво (М2)");
  },
  async "segment-select"(page, m) {
    const sel = at("segment-select", ".ds-seg__thumb");
    await page.click(at("segment-select", '[data-value="overview"]'));
    expectPhase(await anims(page, sel), m, "enter");
    await settle(page, sel);
    /* М4: перерваний переїзд розвертається з того місця, де бігунок зараз. */
    const [from, x1, x2] = await page.evaluate(async (s) => {
      const thumb = document.querySelector(s);
      const item = (v) => thumb.parentElement.querySelector(`[data-value="${v}"]`);
      const x = () => thumb.getBoundingClientRect().left;
      const start = x();
      item("flow").click();
      for (let i = 0; i < 3; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const mid = x();
      item("overview").click();
      return [start, mid, x()];
    }, sel);
    assert.ok(x1 < from - 1, `бігунок рушив до «flow»: ${from} → ${x1}`);
    assert.ok(Math.abs(x2 - x1) <= 1, `новий вибір веде з поточного місця, без стрибка: ${x1} → ${x2}`);
    await settle(page, sel);
    await page.focus(at("segment-select", '[aria-checked="true"]'));
    await page.keyboard.press("ArrowLeft");
    assert.deepEqual(await anims(page, sel), [], "від клавіші — стрибок (М3)");
  },
  async "menu-open"(page, m) {
    const menu = "#m-menu-open-menu";
    await page.click("#m-menu-open-btn");
    expectPhase(await anims(page, menu), m, "enter");
    await settle(page, menu);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, menu), m, "exit");
    await settle(page, menu);
    await page.focus("#m-menu-open-btn");
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, menu), m, "enter");
    await page.keyboard.press("Escape");
    await settle(page, menu);
  },
  async "menu-highlight"(page) {
    const menu = "#m-menu-highlight-menu";
    await page.focus("#m-menu-highlight-btn");
    await page.keyboard.press("Enter");
    await settle(page, menu);
    for (const key of ["ArrowDown", "ArrowDown", "End", "Home"]) {
      await page.keyboard.press(key);
      assert.deepEqual(await anims(page, menu), [], `${key}: підсвітка стрибає (М3)`);
    }
    await page.hover(`${menu} .ds-menu__item >> nth=2`);
    assert.deepEqual(await anims(page, menu), [], "за курсором — миттєво (М1)");
    await page.keyboard.press("Escape");
    await settle(page, menu);
  },
  async "tooltip-show"(page, m) {
    const btn = at("tooltip-show", ".ds-btn");
    const tip = "body > .ds-tip[popover]";   // живий тултіп; `.ds-tip` у клітинках випадків — статичні
    await page.hover(btn);
    await page.waitForFunction((s) => document.querySelector(s).matches(":popover-open"), tip);
    expectPhase(await anims(page, tip), m, "enter");
    await settle(page, tip);
    await page.mouse.move(4, 4);
    expectPhase(await anims(page, tip), m, "exit");
    await settle(page, tip);
  },
  async toast(page, m) {
    const host = at("toast", ".ds-toasts");
    await page.click(at("toast", "> .ds-btn"));
    expectPhase(await anims(page, host), m, "enter");
    await page.click(at("toast", "> .ds-btn"));
    assert.equal(await page.locator(`${host} .ds-toast`).count(), 1, "новий тост замінює старий");
    await settle(page, host);
    await page.click(`${host} [data-ds-toast="close"]`);
    expectPhase(await anims(page, host), m, "exit");
    await settle(page, host);
  },
  async dialog(page, m) {
    const dlg = "#m-dialog-dlg";
    await page.click(at("dialog", "> .ds-btn"));
    expectPhase(await anims(page, dlg), m, "enter");
    await settle(page, dlg);
    await page.keyboard.press("Escape");
    expectPhase(await anims(page, dlg), m, "exit");
    await settle(page, dlg);
  },
  async "palette-highlight"(page) {
    const pal = at("palette-highlight");
    await page.focus(at("palette-highlight", ".ds-pal__input"));
    for (const key of ["ArrowDown", "ArrowDown", "ArrowUp"]) {
      await page.keyboard.press(key);
      assert.deepEqual(await anims(page, pal), [], `${key}: підсвітка стрибає (М3)`);
    }
    await page.hover(`${pal} [role="option"] >> nth=4`);
    assert.deepEqual(await anims(page, pal), [], "за курсором — миттєво (М1)");
  },
};

test("кожен запис MOTION має перевірку тут, і навпаки", () => {
  assert.deepEqual(Object.keys(CHECKS), MOTION.map((m) => m.id));
});

for (const m of MOTION) {
  test(`${m.id}: ${m.name} — як у картці`, async () => {
    const { page, errors } = await open();
    await page.locator(`[data-motion="${m.id}"]`).scrollIntoViewIfNeeded();
    await CHECKS[m.id](page, m);
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test("менше руху (М10): переїзди стають стрибками, зсуви й масштаб — на місці, згасання лишаються", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still && !a.props.includes("width"));
  await page.click(at("segment-select", '[data-value="overview"]'));
  assert.deepEqual(await anims(page, at("segment-select", ".ds-seg__thumb")), [], "бігунок стрибає");
  await page.hover(at("button-press", ".ds-btn"));
  await page.mouse.down();
  assert.ok(flat(await anims(page, at("button-press", ".ds-btn"))), "кнопка не стискається");
  await page.mouse.up();
  await page.click("#m-menu-open-btn");
  const menu = await anims(page, "#m-menu-open-menu");
  assert.ok(menu.some((a) => a.props.includes("opacity")) && flat(menu), "меню лише згасає");
  await page.keyboard.press("Escape");
  await page.click(at("toast", "> .ds-btn"));
  assert.ok(flat(await anims(page, at("toast", ".ds-toasts"))), "тост не підіймається");
  await page.click(at("dialog", "> .ds-btn"));
  const dialog = await anims(page, "#m-dialog-dlg");
  assert.ok(dialog.some((a) => a.props.includes("opacity")) && flat(dialog), "діалог лише згасає");
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await page.close();
});

test("покадровий перегляд: Pause зупиняє анімації, повзунок ставить їм час, повторний Pause відпускає", async () => {
  const { page, errors } = await open();
  await page.click("#g-pause");
  assert.equal(await page.getAttribute("#g-pause", "aria-pressed"), "true");
  assert.equal(await page.isEnabled("#g-time"), true);
  await page.click('[data-replay="dialog"]');
  await page.waitForFunction(() => document.getElementById("m-dialog-dlg").getAnimations().length > 0);
  const at128 = await page.evaluate(() => {
    const range = document.getElementById("g-time");
    range.value = "128";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    return { list: document.getElementById("m-dialog-dlg").getAnimations().map((a) => [a.playState, Math.round(a.currentTime)]),
      out: document.getElementById("g-time-out").textContent, max: Number(range.max) };
  });
  assert.ok(at128.list.length > 0 && at128.list.every(([s, t]) => s === "paused" && t === 128), JSON.stringify(at128.list));
  assert.equal(at128.out, "128 ms · frame 8");
  assert.ok(at128.max >= DURATIONS[3] * SLOW, `повзунок сягає кінця найдовшої анімації: ${at128.max}`);
  await page.click("#g-pause");
  assert.equal(await page.getAttribute("#g-pause", "aria-pressed"), "false");
  await page.waitForFunction(() => document.getElementById("m-dialog-dlg").getAnimations().every((a) => a.playState !== "paused"));
  assert.deepEqual(errors, []);
  await page.close();
});
```

- [ ] **Крок 2: червоний.** Живий `ds-motion` → `# pass 12`, `# fail 1`: `dialog: Open and close — як у картці` з `easing: 'cubic-bezier(0.4,0,1,1)'` замість `'cubic-bezier(0.2,0.8,0.2,1)'`. Це справжня розбіжність 1b: підкладка `::backdrop` бере тривалість появи з `[open]`, а криву — зникнення.

- [ ] **Крок 3: крива підкладки.** У `app/ds.css`:

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-dialog[open]::backdrop{opacity:1;transition-duration:var(--ds-d-3)}
```
Замінити на:
```css
.ds-dialog[open]::backdrop{opacity:1;transition-duration:var(--ds-d-3);transition-timing-function:var(--ds-ease-out)}
```

- [ ] **Крок 4: зелений.** Живий `ds-motion` → `# pass 13`, `# fail 0` — і ще раз (тест залежить від часу; два зелені прогони поспіль); `node --test tests/ds-css.test.mjs` → `# pass 6`; `node --test tests/live-ports.test.mjs` → `# pass 2` (нова смуга `55300` не перетинається).

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/live/ds-motion.test.mjs app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): живі мікровзаємодії за MOTION — що рухається, час і крива, клавіші, перерване, менше руху, покадровий перегляд; крива появи підкладки діалогу" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-motion.test.mjs app/ds.css
  ```

- [ ] **Крок 6: свідки.**
  - М12 — вітрина заморожує множники:
    ```bash
    perl -0pi -e 's/attachMotion\(doc, env\);/attachMotion(doc, { ...env });/' app/ds-gallery.js
    ```
    Живий `ds-motion` → `not ok … toast: Appear and leave` з `duration: 160` замість `640`. Потім `git checkout -- app/ds-gallery.js`.
  - М3 — клавіші анімують бігунок:
    ```bash
    perl -pi -e 's/place\(how !== "key"\);/place(true);/' app/ds-segment.js
    ```
    Живий `ds-motion` → `not ok … segment-select: Select` з «від клавіші — стрибок (М3)». Потім `git checkout -- app/ds-segment.js`.

---

## Завдання 7: повна перевірка і звіт

- [ ] **Крок 1: юніт.** `node --test tests/ds-*.test.mjs` → `# pass 69`; `node --test tests/motion.test.mjs` → `# pass 14`.

- [ ] **Крок 2: живі.** Під замком, по одному: `ds-gallery` → `# pass 14`, `ds-motion` → `# pass 13`, `ds-ref` → `# pass 4` **без** `UPDATE_DS_REF`: вигляд компонентів у спокої не змінився (підсвітка палітри — те саме тло й радіус, що давав шар), а розділ Motion в еталон не входить.

- [ ] **Крок 3: увесь набір.** `npm test` (python-частина довга — у фоні) → без падінь. 30.11 на копії гілки кроку 0 з файлами 1a, 1b і 1c: node — 2994 / 2994 (2985 + 9 нових); python-охоронці, що читають `app/` (`test_css_tokens`, `test_no_integrations_flag`, `test_agent_guide_coverage`, `test_agents_md`, `test_claude_md`), — 255 / 255. Повний python-набір іноді падає на охоронці справжнього реєстру просторів, коли хтось пише в `~/.deai` посеред прогону: упалі модулі перезапустіть окремо — цей план python-файлів не чіпає.

- [ ] **Крок 4: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері, ширина 1280. Перевірте:
  - панель вітрини в один рядок: простір, Motion (Normal / Slow ×4 / No movement), «Pause», повзунок Time (вимкнений, поки немає паузи), `0 ms · frame 0`;
  - розділ Motion: десять карток, у кожній — назва, «Replay», живий екземпляр і поля картки (тригер, що рухається, поява / зникнення, клавіатура, перерване, менше руху); «Replay» на кожній картці показує свою мікровзаємодію;
  - «Pause», потім «Replay» діалогу, повзунок на 128 → діалог стоїть напівпроявлений, підпис `128 ms · frame 8`; ← → крокують на 16 мс; повторний «Pause» відпускає анімації;
  - «Slow ×4» — «Replay» тоста й діалогу вчетверо повільніші; «No movement» — бігунок сегмента стрибає, тост і діалог лише згасають;
  - Live: стрілки в сегменті — бігунок стрибає, клік — переїжджає; ⌘K, ↓ ↑ — тло рядка стрибає без руху;
  - консоль чиста.

- [ ] **Крок 5: дерево чисте.** `git status --short` → порожньо; шість комітів завдань 1–6 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 6: звіт контролеру:** коміти, числа тестів, знімки розділу Motion (картки; діалог на паузі на 128 мс; панель вітрини) — для власника.

---

## Поза планом

- **Партія 2** (плани 2a / 2b): рядок дерева, вкладки, панель, острівець, поля інспектора, картка коментаря — разом зі своїми картками `MOTION` (спека, 5.4) і спільними помічниками `swapText` / `flipKeyed` (5.5).
- **Перехід** після Флоу (спека, 8): екрани застосунку беруть компоненти й правила руху разом; цей план чіпає лише шар `ds-*` і `motion.js`.

## Самоперевірка плану (30.11)

**Покриття спеки.**

| Спека | Де |
|---|---|
| 5.1 М1 наведення миттєво, М2 кільце миттєво | завдання 2 (охоронець, чип, кнопка, поле), 6 (`button-hover`, `field-focus`; наведення без анімацій у кожній картці) |
| 5.1 М3 клавіші — стрибок, М4 перерване — з поточного місця | завдання 3 (бігунок), 4 (палітра), 6 (`segment-select`, `menu-highlight`, `palette-highlight`) |
| 5.1 М5 лише `transform` / `opacity` і названі винятки | завдання 2 (`TRANSITION_PROPS`, `TRANSITION_EXCEPTIONS`), 5 (тест: `animates` проходить охоронця) |
| 5.1 М6 зникнення швидше, М10 менше руху | завдання 5 (поля `exit`, `reduced`), 6 (часи й криві кожної картки, тест reduced motion) |
| 5.1 М12 одне джерело часу | завдання 1 (`cssMotion`, геттери), 5 (без `genv`), 6 (свідок `{ ...env }`) |
| 5.2 картка `MOTION` | завдання 5 (`MOTION`, словники полів, рядки 5.3) |
| 5.3 партія 1, розбіжності | завдання 2–4, 6 (крива підкладки) |
| 5.6 вітрина, покадровий перегляд, охоронець, живий тест | завдання 5, 2, 6 |
| 6 розділ Motion, «Pause» і повзунок | завдання 5, 7 (очима) |
| 7 охоронець `transition`, `ds-motion` | завдання 2, 6 |

**Перевірка плану.** Кожен блок «Знайти / Замінити на», «Дописати» і «Створити» витягнуто з цього файлу скриптом на чисту копію гілки кроку 0 (`7c9cdb0`) — після кожного завдання дерево збіглося побайтно з перевіреною реалізацією. На витягнутих станах прогнано всі «червоні» кроки (повідомлення й числа в плані — з цих прогонів), «зелені» кроки і всіх свідків.
