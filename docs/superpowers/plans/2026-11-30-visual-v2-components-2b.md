# Visual v2 — компоненти, план 2b: острівець, поля інспектора, картка коментаря — з картками руху 5.4

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** друга половина партії 2 (спека, 3.2) — острівець зі статусом агента й чипами змінених сторінок, поля інспектора (число зі скрабом, токен), картка коментаря з відповідями — одразу з мікровзаємодіями таблиці 5.4: сім карток `MOTION`, живі екземпляри й «Replay» у вітрині, живі перевірки кожної картки, еталон вигляду. Заодно — дві дрібниці демо 2a, які знайшла сесія кроку 0.

**Архітектура:** як у 1a–2a — чисті будівники `xxxHTML` (рядок HTML, без власного тексту) і контролери `attachX` / `setX`, стилі лише на токенах у `app/ds.css`, вітрина з `CASES` і `MOTION`. Рух — на токенах: два нові спільні помічники в `motion.js` (спека 5.5) — `swapText` (заміна тексту в одній клітинці грида: старий іде вниз, новий приходить згори) і `rise` (поява знизу: чипи острівця по черзі, нова відповідь); шар «нове» картки гасне переходом CSS; «вирішити» — `flipKeyed` з 2a. Скраб числа — делегація на контейнері з порогом і скасуванням (М9) і чиста функція значення.

**Стек:** ES-модулі без збирача, CSS на `--ds-*`, `node --test`, Playwright (chromium), Web Animations API.

**Спека:** `docs/superpowers/specs/2026-11-30-visual-v2-components-design.md` (далі — «спека»): 3.2 (партія 2, частина 2b), 5.1 (М1–М12), 5.4 (рядки острівця, поля інспектора й картки коментаря), 5.5 (`swapText`, `rise`), 6, 7.

**Передумова:** план 2a виконано — останній коміт гілки кроку 0 `8d5cff5` («еталон нових розділів»). `node --test tests/ds-*.test.mjs` → `# pass 86`, `node --test tests/motion.test.mjs` → `# pass 17`; живі `ds-gallery` → 14, `ds-motion` → 25, `ds-ref` → 4.

---

## Спільні правила

Ті самі, що в 1a–2a, — коротко:

- **Гілка** — гілка кроку 0 з `8d5cff5`. План 2b лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  Злиття в `main` — лише після злиття всього Флоу (рішення власника 29.11); у `feat/visual-v2-int` гілку вливає сесія-контролер Флоу.
- **Правки лише файлів шару `ds-*`** з карти нижче і `app/motion.js`. Жодної правки `app/styles.css`, `app/app.js`, `app/index.html`, `app/island.js`, `app/insp-panel.js`, `app/comments-view.js`, `app/shell-palette.js`, i18n, `serve.py`, `app/tokens.css`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз. «Дописати в кінець» — додати порожній рядок і блок у кінець файлу. «Створити» — новий файл рівно з блоку.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Порядок живих:** `ds-motion` — не раніше завдання 6 (після завдання 5 нові картки ще без перевірок — червоний за задумом); `ds-ref` — лише в завданні 7: нових випадків ще немає в еталоні.
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** будівники без власного тексту; вітрина англійською (у `app/*.js` кирилиці в літералах немає); коментарі українською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Що міняється

| Що | Будівники й контролери | Рух (5.4) |
|---|---|---|
| `motion.js` | `swapText(box, text, env, { px })`, `rise(el, env, { px, step, delay })` | заміна тексту: старий вниз і гасне (`d-1` `ease-in`), новий згори (`d-2` `ease-out`), зсув × `--ds-move`; перерване веде з видимого кадру (М4); «менше руху» — перехресне згасання (М10). Поява знизу: підйом на 4 px і проявлення, затримка — для черги |
| Острівець | `islandHTML`, `setIslandStatus`, `ISLAND_STATES`, `CHIP_STAGGER` (`app/ds-island.js`) | статус — `swapText` в одній клітинці з прихованою шириною інших варіантів (М7); чипи змінених сторінок у `done` підіймаються по черзі (24 мс), виходячи з `done` — гаснуть разом; марка агента — анімація Флоу, острівець дає їй місце (`markHTML`) |
| Поля інспектора | `numFieldHTML`, `tokenFieldHTML`, `attachScrub`, `scrubValue`, `SCRUB_PX`, `SCRUB_THRESHOLD` (`app/ds-inspect.js`) | скраб: значення за вказівником 1:1 після порогу 4 px, Shift × 10; Esc, `pointercancel`, втрата захоплення й `blur` повертають початкове й нічого не пишуть (М9); ↑ ↓ — крок стрибком (М3); «змінено» й токен — одразу |
| Картка коментаря | `commentHTML`, `replyHTML`, `markCommentSeen`, `appendReply` (`app/ds-comment.js`) | шар «нове» гасне `d-4` `ease-out`, коли позначку знято (єдине повільне згасання); вирішити / відкрити — `flipKeyed` кроку 3 з `fadeMoved` у викликача; нова відповідь — `rise` |
| `MOTION` | сім карток: `island-status`, `island-chips`, `number-scrub`, `number-changed`, `comment-new`, `comment-resolve`, `comment-reply` | марка агента — без картки (анімація живе у Флоу) |
| Демо 2a | «Replay» перетягування щоразу з початкового порядку й кидає Budgets під Taxes (раніше — всередину теки Reports, і порядок не вертався); у картці «Tabs · Close» три вкладки замість чотирьох (смуга не вилазить за картку) | живу перевірку `tabs-close` узгоджено: праворуч доїжджають щонайменше двоє (сусід і «+») |
| Еталон `ds-ref` | нові розділи `island`, `number`, `token`, `comment` | 8 нових знімків; старі ключі й знімки — без змін |

Знахідки живих перевірок під час складання плану (вже враховано в блоках): «Replay» скрабу сценарієм з `pointerId: 1` змішувався зі справжньою мишею (захоплення пересилало її рухи на літеру осі) — сценарій бере власний `pointerId`, а `attachScrub` переживає захоплення, якого браузер не дав; клітинка вітрини з фоном панелі перебивала hover картки коментаря.

## Карта файлів

| Файл | Що | Завдання |
|---|---|---|
| `app/motion.js`, `tests/motion.test.mjs` | `swapText`, `rise` | 1 |
| `app/ds-island.js`, `tests/ds-island.test.mjs` (нові); `app/ds.css`, `app/ds-gallery.js`, `tests/ds-gallery.test.mjs` | острівець | 2 |
| `app/ds-inspect.js`, `tests/ds-inspect.test.mjs` (нові); ті самі три і `app/ds.html` | поля інспектора | 3 |
| `app/ds-comment.js`, `tests/ds-comment.test.mjs` (нові); ті самі чотири | картка коментаря | 4 |
| `app/ds-gallery.js`, `app/ds.html`, `tests/ds-gallery.test.mjs` | 7 карток `MOTION`, живі екземпляри, демо, «Replay»; дві правки демо 2a | 5 |
| `tests/live/ds-motion.test.mjs` | живі перевірки 7 карток і «менше руху» 2b; узгоджено `tabs-close` | 6 |
| `tests/_ds-ref/*` | еталон нових розділів | 7 |

Порти — ті самі смуги: вітрина `55100`, еталон `55200`, рух `55300`; нових живих файлів немає.

---

## Завдання 1: `swapText` і `rise` — спільні помічники руху (5.5)

**Файли:**
- Змінити: `tests/motion.test.mjs` (дописати), `app/motion.js`

- [ ] **Крок 0: передумова.** `node --test tests/motion.test.mjs` → `# pass 17`; `node --test tests/ds-*.test.mjs` → `# pass 86`.

- [ ] **Крок 1: тест.** Дописати в кінець `tests/motion.test.mjs`:

<!-- append: tests/motion.test.mjs -->
```js
/* ───── 2b: заміна тексту й поява знизу (спека компонентів, 5.4–5.5) ───── */
import { swapText, rise } from "../app/motion.js";

/** Підроблена клітинка: діти-`span` з атрибутами, записаними `animate`, і видимим кадром, який віддає `getComputedStyle`. */
function fakeBox(texts, { reserve = [] } = {}) {
  const box = { children: [] };
  const doc = {
    defaultView: { getComputedStyle: (el) => el.seen },
    createElement: () => make(""),
  };
  box.ownerDocument = doc;
  box.append = (el) => { box.children.push(el); };
  function make(text, attrs = {}) {
    const el = {
      textContent: text, className: "", attrs: { ...attrs }, calls: [], anims: [], ownerDocument: doc,
      seen: { opacity: "1", transform: "none" }, removed: false,
      hasAttribute: (k) => k in el.attrs, setAttribute: (k, v) => { el.attrs[k] = v; },
      getAnimations: () => el.anims,
      remove() { el.removed = true; box.children = box.children.filter((x) => x !== el); },
      animate(frames, opts) {
        let done;
        const a = { frames, opts, finished: new Promise((r) => { done = r; }), cancelled: false, cancel() { a.cancelled = true; } };
        a.finish = () => done(a);
        el.calls.push(a);
        el.anims.push(a);
        return a;
      },
    };
    return el;
  }
  for (const t of reserve) box.children.push(Object.assign(make(t, { "data-reserve": "" }), { className: "t" }));
  for (const t of texts) box.children.push(Object.assign(make(t), { className: "t" }));
  return { box, live: () => box.children.filter((el) => !("data-reserve" in el.attrs) && !("data-leaving" in el.attrs)) };
}

test("swapText: старий іде вниз кроком 1 ease-in і зникає, новий приходить згори кроком 2 ease-out; клас поточного; reserve не чіпає", async () => {
  const { box, live } = fakeBox(["Working"], { reserve: ["Waiting for you"] });
  const [old] = live();
  const out = swapText(box, "Done", { scale: 2 });
  assert.equal(out.length, 2);
  assert.deepEqual(old.calls[0].frames, [{ opacity: "1", transform: "none" }, { opacity: 0, transform: "translateY(6px)" }]);
  assert.deepEqual([old.calls[0].opts.duration, old.calls[0].opts.easing, old.calls[0].opts.fill], [200, "cubic-bezier(0.4,0,1,1)", "forwards"]);
  assert.deepEqual([old.attrs["data-leaving"], old.attrs["aria-hidden"]], ["", "true"], "той, що йде, — поза доступом");
  const [neu] = live();
  assert.deepEqual([neu.textContent, neu.className], ["Done", "t"]);
  assert.deepEqual(neu.calls[0].frames, [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }]);
  assert.deepEqual([neu.calls[0].opts.duration, neu.calls[0].opts.easing], [320, "cubic-bezier(0.2,0.8,0.2,1)"]);
  assert.equal(box.children[0].calls.length, 0, "прихована ширина варіанту лишається");
  old.calls[0].finish();
  await old.calls[0].finished;
  await Promise.resolve();
  assert.equal(old.removed, true, "той, що пішов, прибрано");
  assert.deepEqual(swapText(box, "Done", {}), [], "той самий текст — нічого");
});

test("swapText: перерване веде з видимого кадру (М4); менше руху — перехресне згасання без зсуву (М10)", () => {
  const { box, live } = fakeBox(["Working"]);
  swapText(box, "Waiting", {});
  const [mid] = live();
  mid.seen = { opacity: "0.4", transform: "matrix(1, 0, 0, 1, 0, -3)" };
  swapText(box, "Done", {});
  assert.equal(mid.calls[0].cancelled, true, "поява знята");
  assert.deepEqual(mid.calls[1].frames[0], { opacity: "0.4", transform: "matrix(1, 0, 0, 1, 0, -3)" });
  assert.equal(box.children.filter((el) => "data-leaving" in el.attrs).length, 2, "уже пішлий не чіпається вдруге");
  const still = fakeBox(["Working"]);
  const [o] = still.live();
  swapText(still.box, "Done", { move: 0 });
  const [n] = still.live();
  assert.deepEqual(o.calls[0].frames, [{ opacity: "1" }, { opacity: 0 }]);
  assert.deepEqual(n.calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
});

test("rise: підйом на px × move і згасання, крок і затримка × scale, до затримки невидимий; менше руху — лише згасання", () => {
  const { box } = fakeBox(["x"]);
  const el = box.children[0];
  rise(el, { scale: 2, move: 1 }, { delay: 24 });
  assert.deepEqual(el.calls[0].frames, [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }]);
  assert.deepEqual([el.calls[0].opts.duration, el.calls[0].opts.delay, el.calls[0].opts.fill], [320, 48, "backwards"]);
  rise(el, { move: 0 }, { step: 1 });
  assert.deepEqual([el.calls[1].frames, el.calls[1].opts.duration], [[{ opacity: 0 }, { opacity: 1 }], 100]);
  assert.equal(rise({}, {}), null, "без animate — нічого");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/motion.test.mjs` → FAIL: `SyntaxError: The requested module '../app/motion.js' does not provide an export named 'rise'`.

- [ ] **Крок 3: помічники.** У `app/motion.js` — шапка:

<!-- replace: app/motion.js -->
Знайти:
```js
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й чотири помічники — `swap` (зміна DOM у View Transition),
 * `tween` (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове), `flipKeyed` (FLIP списку за
 * ключем: нові проявляються, решта доїжджає — вкладки, коментарі).
```
Замінити на:
```js
 * Рух оболонки (Visual v2, крок 0): тривалості, криві й помічники — `swap` (зміна DOM у View Transition), `tween`
 * (число від 0 до 1 кадрами rAF), `flip` (рамка переїжджає зі старого місця в нове), `flipKeyed` (FLIP списку за ключем:
 * нові проявляються, решта доїжджає — вкладки, коментарі), `swapText` (заміна тексту в одній клітинці — острівець),
 * `rise` (поява знизу — чипи острівця, нова відповідь).
```

і дописати в кінець:

<!-- append: app/motion.js -->
```js
/** Кадр, з якого вести елемент далі: видимі зараз `opacity` і `transform` (разом із поточною анімацією). */
const shown = (el) => {
  const cs = el.ownerDocument?.defaultView?.getComputedStyle?.(el);
  return { opacity: cs?.opacity ?? "1", transform: cs?.transform && cs.transform !== "none" ? cs.transform : "none" };
};

/**
 * Заміна тексту (спека компонентів, 5.4–5.5; острівець): усі варіанти стоять в одній клітинці грида `box` (М7) — старий
 * іде вниз і гасне (крок 1, `ease-in`), новий приходить згори (крок 2, `ease-out`), зсув `px` × `--ds-move`. Текст —
 * лише `textContent`, ніколи розмітка. Перерване веде з видимого місця (М4): те, що ще приходило, іде геть із того
 * кадру, на якому його застали. Діти з `data-reserve` (прихована ширина інших варіантів) і ті, що вже йдуть
 * (`data-leaving`), не чіпаються. Під «менше руху» — перехресне згасання без зсуву (М10). Новий текст бере клас
 * поточного. Повертає масив анімацій.
 */
export function swapText(box, text, env, { px = 6 } = {}) {
  const live = [...box.children].filter((el) => !el.hasAttribute("data-reserve") && !el.hasAttribute("data-leaving"));
  const cur = live[live.length - 1];
  if (cur && cur.textContent === text) return [];
  const shift = canMove(env) ? px * (env.move ?? 1) : 0;
  const scale = env.scale ?? 1, out = [];
  const at = (y) => (shift ? { transform: `translateY(${y}px)` } : {});
  for (const old of live) {
    const from = shown(old);
    for (const a of old.getAnimations?.() ?? []) a.cancel();
    old.setAttribute("data-leaving", "");
    old.setAttribute("aria-hidden", "true");
    if (typeof old.animate !== "function") { old.remove(); continue; }
    const a = old.animate([{ opacity: from.opacity, ...(shift ? { transform: from.transform } : {}) }, { opacity: 0, ...at(shift) }],
      { duration: duration(1, scale), easing: cssCurve("in"), fill: "forwards" });
    a.finished.then(() => old.remove(), () => {});
    out.push(a);
  }
  const el = box.ownerDocument.createElement("span");
  if (cur?.className) el.className = cur.className;
  el.textContent = text;
  box.append(el);
  if (typeof el.animate === "function") {
    out.push(el.animate([{ opacity: 0, ...at(-shift) }, { opacity: 1, ...(shift ? { transform: "none" } : {}) }],
      { duration: duration(2, scale), easing: cssCurve("out") }));
  }
  return out;
}

/**
 * Поява знизу (5.4: чипи острівця, нова відповідь): `opacity` 0 → 1 і підйом на `px` × `--ds-move`, крок `step`,
 * `ease-out`; `delay` — затримка в мс (черга чипів), до неї елемент невидимий. Під «менше руху» — лише згасання (М10).
 */
export function rise(el, env, { px = 4, step = 2, delay = 0 } = {}) {
  if (typeof el.animate !== "function") return null;
  const shift = canMove(env) ? px * (env.move ?? 1) : 0;
  const scale = env.scale ?? 1;
  return el.animate([{ opacity: 0, ...(shift ? { transform: `translateY(${shift}px)` } : {}) }, { opacity: 1, ...(shift ? { transform: "none" } : {}) }],
    { duration: duration(step, scale), delay: delay * scale, easing: cssCurve("out"), fill: "backwards" });
}
```

- [ ] **Крок 4: зелений.** `node --test tests/motion.test.mjs` → `# pass 20`, `# fail 0`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/motion.test.mjs app/motion.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): swapText і rise — заміна тексту в одній клітинці (старий вниз, новий згори, перерване з видимого кадру) і поява знизу з чергою; менше руху — лише згасання (5.5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/motion.test.mjs app/motion.js
  ```

- [ ] **Крок 6: свідок** (перерваний текст не знімається з поточної появи):
  ```bash
  perl -pi -e 's/for \(const a of old\.getAnimations\?\.\(\) \?\? \[\]\) a\.cancel\(\);/for (const a of old.getAnimations?.() ?? []) void a;/' app/motion.js && node --test tests/motion.test.mjs; git checkout -- app/motion.js
  ```
  Очікувано: `not ok … swapText: перерване веде з видимого кадру (М4)…`, `# fail 1`.

---

## Завдання 2: острівець

Пігулка 36 на `raised` з тінню `e-2`: ліворуч статус агента (стани Флоу з `claude-status.js`), праворуч інструменти (`toolsHTML` — вміст лишається за `island.js`), у `done` під ними — чипи змінених сторінок окремим рядком із видимим підписом. Статус — жива область `role="status"`, тому кнопок у ній немає. Текст статусу й прихована ширина інших варіантів (`reserve`) стоять в одній клітинці грида — ширина не скаче (М7). Марка агента — місце `.ds-island__mark` (`markHTML`; у Флоу її малює `agent-mark.js`), без неї — крапка кольору стану; стан читається ще й текстом (М11). `setIslandStatus` міняє статус на місці: жива область не перестворюється, текст — `swapText`, чипи — `rise` по черзі або згасання разом.

**Файли:**
- Створити: `tests/ds-island.test.mjs`, `app/ds-island.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати)

- [ ] **Крок 1: тест.** Створити `tests/ds-island.test.mjs`:

<!-- file: tests/ds-island.test.mjs -->
```js
/* Острівець (спека компонентів, 3.2): статус — жива область без кнопок, текст в одній клітинці з прихованою шириною
   інших варіантів (М7), місце для марки агента, стани Флоу; чипи змінених сторінок — лише в `done`, з видимим підписом. */
import assert from "node:assert/strict";
import test from "node:test";
import { islandHTML, ISLAND_STATES } from "../app/ds-island.js";
import { textOf } from "./_ds-html.mjs";

test("острівець без статусу: лише інструменти, статус схований, але жива область уже стоїть", () => {
  const html = islandHTML({ toolsHTML: "<b>T</b>", attrs: 'id="hud"' });
  assert.match(html, /^<div class="ds-island" id="hud"><div class="ds-island__row"><div class="ds-island__status" role="status" hidden>/);
  assert.match(html, /<span class="ds-island__t"><\/span><\/span><\/div><div class="ds-island__tools"><b>T<\/b><\/div><\/div><\/div>$/);
  assert.doesNotMatch(html, /ds-island__chips/);
});

test("статус: стан Флоу атрибутом, текст і прихована ширина інших варіантів в одній клітинці (М7), марка агента — на місці крапки", () => {
  for (const state of ISLAND_STATES) {
    assert.match(islandHTML({ status: { text: "x", state } }), new RegExp(`^<div class="ds-island" data-state="${state}">`));
  }
  const html = islandHTML({ status: { text: "Working", state: "working", reserve: ["Working", "Waiting for you", "Done"] } });
  assert.match(html, /<span class="ds-island__text"><span class="ds-island__t" data-reserve aria-hidden="true">Waiting for you<\/span><span class="ds-island__t" data-reserve aria-hidden="true">Done<\/span><span class="ds-island__t">Working<\/span><\/span>/);
  assert.match(html, /<span class="ds-island__mark" aria-hidden="true"><span class="ds-island__dot"><\/span><\/span>/);
  assert.match(islandHTML({ status: { text: "x", state: "working" }, markHTML: '<svg class="mark"></svg>' }),
    /<span class="ds-island__mark" aria-hidden="true"><svg class="mark"><\/svg><\/span>/);
  assert.throws(() => islandHTML({ status: { text: "x", state: "idle" } }), /state/);
  assert.throws(() => islandHTML({ status: { state: "working" } }), /text/);
});

test("чипи змінених сторінок — лише в done, окремим рядком поза живою областю, з видимим підписом", () => {
  const html = islandHTML({ status: { text: "Done", state: "done" }, chipsLabel: "Changed 2 pages",
    chips: [{ label: "Home" }, { label: "Budgets", icon: "folder", attrs: 'data-go="b"' }] });
  assert.match(html, /<\/div><\/div><div class="ds-island__chips"><span class="ds-island__chips-label">Changed 2 pages<\/span><button type="button" class="ds-chip">/);
  assert.match(html, /<button type="button" class="ds-chip" data-go="b"><svg[^>]*><use href="#i-folder"/);
  const status = html.match(/<div class="ds-island__status"[\s\S]*?<\/div>/)[0];
  assert.doesNotMatch(status, /<button/, "жива область не містить кнопок");
  assert.throws(() => islandHTML({ status: { text: "x", state: "working" }, chips: [{ label: "A" }], chipsLabel: "C" }), /done/);
  assert.throws(() => islandHTML({ status: { text: "x", state: "done" }, chips: [{ label: "A" }] }), /chipsLabel/);
});

test("острівець не має власного тексту: усе від викликача, екрановане", () => {
  const html = islandHTML({ status: { text: "<b>", state: "done", reserve: ["<i>"] }, chips: [{ label: "<u>" }], chipsLabel: "<s>" });
  assert.equal(textOf(html), "&lt;i&gt;&lt;b&gt;&lt;s&gt;&lt;u&gt;");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-island.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-island.js'`.

- [ ] **Крок 3: будівник і контролер.** Створити `app/ds-island.js`:

<!-- file: app/ds-island.js -->
```js
/**
 * Острівець дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): пігулка висотою 36 на `raised` з тінню `e-2`
 * внизу робочої зони. Ліворуч — статус агента (стани Флоу з `claude-status.js`: `working`, `waiting`, `blocked`,
 * `done`), праворуч — інструменти (`toolsHTML`, вміст лишається за `island.js`); у `done` під ними — чипи змінених
 * сторінок. Без статусу острівець — лише інструменти.
 *
 * Статус — жива область `role="status"`, тож у ній немає кнопок (чипи — окремий рядок). Текст статусу й прихована
 * ширина інших варіантів (`reserve`) стоять в одній клітинці грида: ширина не скаче, коли текст міняється (М7). Місце
 * для марки агента (`markHTML`: у Флоу її малює й анімує `agent-mark.js`) — без неї крапка кольору стану; стан
 * читається ще й текстом (М11). Зміни — лише через `setIslandStatus`: текст міняє `swapText`, чипи проявляються по
 * черзі (`rise`, крок 24 мс) і йдуть разом.
 */
import { esc } from "./esc.js";
import { chipHTML } from "./ds-tag.js";
import { swapText, rise, duration, cssCurve } from "./motion.js";

/** Стани агента — ті самі, що в `claude-status.js` і на вкладках. */
export const ISLAND_STATES = Object.freeze(["working", "waiting", "blocked", "done"]);
/** Крок черги чипів, мс (× `--ds-motion`). */
export const CHIP_STAGGER = 24;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

function checkStatus(status) {
  if (!status) return;
  if (!ISLAND_STATES.includes(status.state)) throw new RangeError(`island state: ${status.state}`);
  if (!status.text) throw new Error("island status needs a text");
}

function chipsHTML(chips, chipsLabel) {
  if (!chipsLabel) throw new Error("island chips need a chipsLabel");
  return `<div class="ds-island__chips"><span class="ds-island__chips-label">${esc(chipsLabel)}</span>`
    + chips.map((c) => chipHTML({ label: c.label, icon: c.icon ?? "page", attrs: c.attrs ?? "" })).join("") + "</div>";
}

/**
 * Острівець. `status` — `{ text, state, reserve }` або `null` (лише інструменти); `reserve` — тексти інших варіантів,
 * під які тримати ширину. `chips` (`[{ label, icon, attrs }]`) — лише в `done`, з видимим підписом `chipsLabel`.
 */
export function islandHTML({ status = null, markHTML = "", toolsHTML = "", chips = [], chipsLabel = "", attrs = "" } = {}) {
  checkStatus(status);
  if (chips.length && status?.state !== "done") throw new Error("island chips belong to the done state");
  const reserve = (status?.reserve ?? []).filter((t) => t !== status.text)
    .map((t) => `<span class="ds-island__t" data-reserve aria-hidden="true">${esc(t)}</span>`).join("");
  const mark = markHTML || '<span class="ds-island__dot"></span>';
  const st = `<div class="ds-island__status" role="status"${status ? "" : " hidden"}>`
    + `<span class="ds-island__mark" aria-hidden="true">${mark}</span>`
    + `<span class="ds-island__text">${reserve}<span class="ds-island__t">${esc(status?.text ?? "")}</span></span></div>`;
  return `<div class="ds-island"${status ? ` data-state="${status.state}"` : ""}${extra(attrs)}><div class="ds-island__row">${st}`
    + `<div class="ds-island__tools">${toolsHTML}</div></div>${chips.length ? chipsHTML(chips, chipsLabel) : ""}</div>`;
}

/**
 * Змінити статус острівця на місці (жива область не перестворюється — інакше оголошувалась би щоразу). `status` — як
 * в `islandHTML` (`reserve` тут не потрібен: прихована ширина вже стоїть), разом із `chips` і `chipsLabel`, або `null`.
 * Текст — `swapText` (М4, М7); статус зʼявляється й ховається одразу. Чипи: прихід `done` — кожен підіймається по
 * черзі (`rise`, крок 2, затримка `CHIP_STAGGER` × номер); вихід із `done` — гаснуть разом (крок 1, `ease-in`) і
 * зникають; `done` → `done` — заміна одразу. Повертає масив анімацій.
 */
export function setIslandStatus(island, status, env) {
  checkStatus(status);
  const chips = status?.chips ?? [];
  if (chips.length && status.state !== "done") throw new Error("island chips belong to the done state");
  if (chips.length && !status.chipsLabel) throw new Error("island chips need a chipsLabel");
  const st = island.querySelector(".ds-island__status");
  const box = st.querySelector(".ds-island__text");
  const out = [];
  if (!status) {
    st.hidden = true;
    island.removeAttribute("data-state");
    for (const el of box.querySelectorAll(":scope > :not([data-reserve])")) el.remove();
    box.insertAdjacentHTML("beforeend", '<span class="ds-island__t"></span>');
  } else {
    st.hidden = false;
    island.setAttribute("data-state", status.state);
    out.push(...swapText(box, status.text, env));
  }
  const old = island.querySelector(":scope > .ds-island__chips:not([data-leaving])");
  if (old && chips.length) { old.outerHTML = chipsHTML(chips, status.chipsLabel); return out; }
  if (old) {
    old.setAttribute("data-leaving", "");
    const fade = typeof old.animate === "function"
      ? old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(1, env.scale ?? 1), easing: cssCurve("in"), fill: "forwards" }) : null;
    if (fade) { fade.finished.then(() => old.remove(), () => {}); out.push(fade); } else old.remove();
  }
  if (chips.length) {
    island.insertAdjacentHTML("beforeend", chipsHTML(chips, status.chipsLabel));
    const row = island.querySelector(":scope > .ds-island__chips:not([data-leaving])");
    [...row.querySelectorAll(".ds-chip")].forEach((chip, i) => { const a = rise(chip, env, { delay: i * CHIP_STAGGER }); if (a) out.push(a); });
  }
  return out;
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-island.test.mjs` → `# pass 4`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  tabsHTML: "tabs", tabListHTML: "tabs", panelHTML: "panel", gripHTML: "grip",
};
```
Замінити на:
```js
  tabsHTML: "tabs", tabListHTML: "tabs", panelHTML: "panel", gripHTML: "grip",
  islandHTML: "island",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
/* ───── 2b: острівець, поля інспектора, картка коментаря ───── */
test("острівець: лише інструменти, кожен стан Флоу, done — з чипами змінених сторінок", () => {
  assert.ok(has("island", "tools", "rest"));
  for (const s of ["working", "waiting", "blocked"]) assert.ok(has("island", "status", s), `island ${s}`);
  assert.match(CASES.find((c) => c.component === "island" && c.variant === "done").html, /ds-island__chips/);
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 13`, `# fail 2`: `кожен будівник з app/ds-*.js має компонент у вітрині` (будівник без випадку: `islandHTML`) і `острівець: лише інструменти…` (випадків острівця ще немає).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { panelHTML, gripHTML, setPanelOpen } from "./ds-panel.js";
```
Замінити на:
```js
import { panelHTML, gripHTML, setPanelOpen } from "./ds-panel.js";
import { islandHTML, setIslandStatus } from "./ds-island.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases()]);
```
Замінити на:
```js
/* ───── Партія 2b: острівець, поля інспектора, картка коментаря ───── */
const ISLAND_TEXT = { working: "Working", waiting: "Waiting for you", blocked: "Blocked", done: "Done" };
const ISLAND_RESERVE = Object.values(ISLAND_TEXT);
const islandTools = () => buttonHTML({ label: "Comments", icon: "comment", iconOnly: true, kind: "ghost", size: "sm" })
  + buttonHTML({ label: "Inspector", icon: "inspect", iconOnly: true, kind: "ghost", size: "sm" });
const islandStatus = (state) => ({ text: ISLAND_TEXT[state], state, reserve: ISLAND_RESERVE });
const ISLAND_CHIPS = { chips: [{ label: "Home" }, { label: "Budgets" }], chipsLabel: "Changed 2 pages" };

function islandCases() {
  return [
    { component: "island", variant: "tools", state: "rest", html: islandHTML({ toolsHTML: islandTools() }) },
    ...["working", "waiting", "blocked"].map((state) => ({ component: "island", variant: "status", state,
      html: islandHTML({ status: islandStatus(state), toolsHTML: islandTools() }) })),
    { component: "island", variant: "done", state: "chips", html: islandHTML({ status: islandStatus("done"), toolsHTML: islandTools(), ...ISLAND_CHIPS }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 90`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-island`, `ds-island__chips`, `ds-island__chips-label`, `ds-island__dot`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Острівець (5.4: текст статусу міняє swapText, чипи підіймає rise — обидва в motion.js) ───── */
.ds-island{--_h:var(--ds-h-4);--_r:18px;box-sizing:border-box;display:inline-flex;flex-direction:column;max-width:100%;
  border-radius:var(--_r);background:var(--ds-bg-raised);box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-island__row{display:flex;align-items:center;gap:var(--ds-g-1);min-width:0;height:var(--_h);padding:0 var(--ds-g-2)}
.ds-island__status{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0;height:var(--ds-h-2);padding:0 var(--ds-g-4) 0 var(--ds-g-3);
  font-weight:var(--ds-fw-2)}
.ds-island__status[hidden]{display:none}
.ds-island__mark{--_m:16px;display:inline-grid;place-items:center;flex:none;width:var(--_m);height:var(--_m)}
.ds-island__dot{--_d:8px;width:var(--_d);height:var(--_d);border-radius:var(--ds-r-full);background:var(--ds-fg-4)}
.ds-island[data-state="working"] .ds-island__dot{background:var(--ds-ok)}
.ds-island[data-state="waiting"] .ds-island__dot{background:var(--ds-warn)}
.ds-island[data-state="blocked"] .ds-island__dot{background:var(--ds-danger)}
.ds-island[data-state="done"] .ds-island__dot{background:var(--ds-accent)}
.ds-island__text{display:grid;min-width:0}
.ds-island__t{grid-area:1/1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-island__t[data-reserve]{visibility:hidden}
.ds-island__tools{display:flex;align-items:center;gap:var(--ds-g-1);flex:none}
.ds-island__status:not([hidden])+.ds-island__tools{padding-left:var(--ds-g-2);box-shadow:inset 1px 0 0 var(--ds-line-1)}
.ds-island__chips{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ds-g-3);padding:0 var(--ds-g-5) var(--ds-g-4)}
.ds-island__chips-label{margin-right:var(--ds-g-2);color:var(--ds-fg-2);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2)}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 91`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-island.test.mjs app/ds-island.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): острівець — статус агента живою областю з прихованою шириною варіантів, місце марки, інструменти, чипи змінених сторінок у done; setIslandStatus на місці; випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-island.test.mjs app/ds-island.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css
  ```

- [ ] **Крок 12: свідок** (прихована ширина варіантів читається вголос):
  ```bash
  perl -pi -e 's/ data-reserve aria-hidden="true">/ data-reserve>/' app/ds-island.js && node --test tests/ds-island.test.mjs; git checkout -- app/ds-island.js
  ```
  Очікувано: `not ok … статус: стан Флоу атрибутом, текст і прихована ширина інших варіантів в одній клітинці (М7)…`, `# fail 1`.

---

## Завдання 3: поля інспектора

Числове поле 32 на `sunken`: літера осі (для читача екрана — підпис `label` на самому полі), значення, одиниця. «Змінено» — тло й мітка з підписом (М11). Скраб — `attachScrub`: делегація на контейнері; натиск на літеру осі й рух понад 4 px (М9) ведуть значення 1:1 — крок на кожні 3 px, Shift × 10, не нижче `min`; відпускання пише один раз; Esc, `pointercancel`, втрата захоплення й `blur` вікна повертають початкове й нічого не пишуть (сьогодні `app.js` на `pointercancel` зберігає — свідома зміна, спека 5.4); натиск без руху ставить фокус у поле; ↑ ↓ — крок стрибком. Значення — чиста функція `scrubValue`. Поле токена: зразок (лише безпечний колір — його значення йде в `style`), імʼя моноширинним, бейдж «не токен» / «перевизначено».

**Файли:**
- Створити: `tests/ds-inspect.test.mjs`, `app/ds-inspect.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати), `app/ds.html`

- [ ] **Крок 1: тест.** Створити `tests/ds-inspect.test.mjs`:

<!-- file: tests/ds-inspect.test.mjs -->
```js
/* Поля інспектора (спека компонентів, 3.2): числове поле з літерою осі — підпис для читача екрана, крок і межа для
   скрабу, «змінено» — ще й міткою з підписом (М11); поле токена — зразок лише з безпечного кольору, бейдж «не токен».
   Значення скрабу — чиста функція: поріг 4 px (М9), 3 px на крок, Shift × 10, нижня межа. */
import assert from "node:assert/strict";
import test from "node:test";
import { numFieldHTML, tokenFieldHTML, scrubValue, SCRUB_PX, SCRUB_THRESHOLD } from "../app/ds-inspect.js";
import { textOf } from "./_ds-html.mjs";

test("числове поле: літера осі (не для читача), input з підписом, кроком і межею, одиниця; attrs — на input", () => {
  assert.equal(numFieldHTML({ axis: "W", value: "120", unit: "px", label: "Width", min: 0, attrs: 'data-prop="width"' }),
    '<label class="ds-num"><span class="ds-num__axis" aria-hidden="true">W</span><input class="ds-num__input" type="text" inputmode="decimal"'
    + ' value="120" aria-label="Width" data-step="1" data-min="0" autocomplete="off" spellcheck="false" data-prop="width">'
    + '<span class="ds-num__unit" aria-hidden="true">px</span></label>');
  assert.doesNotMatch(numFieldHTML({ axis: "X", label: "X", step: 0.5 }), /data-min|ds-num__unit/);
  assert.match(numFieldHTML({ axis: "X", label: "X", step: 0.5 }), /data-step="0.5"/);
  assert.throws(() => numFieldHTML({ label: "Width" }), /axis/);
  assert.throws(() => numFieldHTML({ axis: "W" }), /label/);
  assert.throws(() => numFieldHTML({ axis: "W", label: "W", step: 0 }), /step/);
});

test("числове поле: «змінено» — тло й мітка з підписом (М11); без підпису — помилка", () => {
  const html = numFieldHTML({ axis: "H", value: "48", label: "Height", changed: true, changedLabel: "Changed here" });
  assert.match(html, /^<label class="ds-num ds-num--changed">/);
  assert.match(html, /<span class="ds-num__mark" role="img" aria-label="Changed here"><\/span><\/label>$/);
  assert.throws(() => numFieldHTML({ axis: "H", label: "H", changed: true }), /changedLabel/);
});

test("поле токена: зразок лише з безпечного кольору, імʼя, бейдж «не токен»; без зразка — без зразка", () => {
  assert.equal(tokenFieldHTML({ swatch: "#7c6cf0", name: "--ds-pin" }),
    '<div class="ds-tokf"><span class="ds-tokf__sw" style="background:#7c6cf0" aria-hidden="true"></span><span class="ds-tokf__name" data-tip-overflow>--ds-pin</span></div>');
  for (const ok of ["oklch(0.62 0.19 280)", "rgb(12, 34, 56)", "var(--ds-accent)"]) assert.match(tokenFieldHTML({ swatch: ok, name: "x" }), /ds-tokf__sw/);
  assert.match(tokenFieldHTML({ name: "13px", badge: { text: "Not a token" } }), /^<div class="ds-tokf"><span class="ds-tokf__name" data-tip-overflow>13px<\/span><span class="ds-badge ds-badge--warn ds-badge--sm">Not a token<\/span><\/div>$/);
  for (const bad of ["red;color:blue", "url(x)", "#12345g", "expression(1)"]) assert.throws(() => tokenFieldHTML({ swatch: bad, name: "x" }), /swatch/);
  assert.throws(() => tokenFieldHTML({}), /name/);
  assert.equal(textOf(tokenFieldHTML({ name: "<b>" })), "&lt;b&gt;");
});

test("scrubValue: до порогу — як було; далі крок на кожні 3 px, Shift × 10, нижня межа, соті", () => {
  assert.deepEqual([SCRUB_PX, SCRUB_THRESHOLD], [3, 4]);
  assert.equal(scrubValue({ v0: 10, dx: 4 }), 10, "4 px — ще не жест (М9)");
  assert.equal(scrubValue({ v0: 10, dx: -4 }), 10);
  assert.equal(scrubValue({ v0: 10, dx: 6 }), 12);
  assert.equal(scrubValue({ v0: 10, dx: 30, step: 0.5 }), 15);
  assert.equal(scrubValue({ v0: 10, dx: 6, shift: true }), 30);
  assert.equal(scrubValue({ v0: 10, dx: -60, min: 0 }), 0);
  assert.equal(scrubValue({ v0: 0.1, dx: 6, step: 0.1 }), 0.3, "без хвоста плаваючої коми");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-inspect.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-inspect.js'`.

- [ ] **Крок 3: будівники, скраб.** Створити `app/ds-inspect.js`:

<!-- file: app/ds-inspect.js -->
```js
/**
 * Поля інспектора дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): числове поле 32 з літерою осі, яка тягне
 * значення («скраб»), і поле токена — зразок, імʼя, бейдж (не токен, перевизначено). «Змінено» — тло й мітка з
 * підписом (М11): нічого не анімується.
 *
 * Скраб (`attachScrub`) — делегація на контейнері: натиск на літеру осі й рух понад 4 px (М9) ведуть значення за
 * вказівником 1:1 — 3 px на крок, Shift × 10 (як `app.js` сьогодні). Відпускання пише значення один раз; Esc,
 * `pointercancel`, втрата захоплення й `blur` вікна повертають початкове й нічого не пишуть (сьогодні `pointercancel`
 * зберігає — свідома зміна, М9). Натиск без руху — фокус у поле. ↑ ↓ у полі — ± крок (Shift × 10), стрибком.
 * Під час жесту поле не перемальовувати: захоплення живе на літері осі.
 */
import { esc } from "./esc.js";
import { badgeHTML } from "./ds-tag.js";

/** Скільки пікселів руху — один крок; поріг жесту в пікселях (М9). */
export const SCRUB_PX = 3;
export const SCRUB_THRESHOLD = 4;

const extra = (attrs) => (attrs ? ` ${attrs}` : "");
const SWATCH = [/^#[0-9a-f]{3,8}$/i, /^(?:oklch|rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i, /^var\(--[a-z0-9-]+\)$/i];

/**
 * Числове поле. `axis` — літера осі (W, H, X, Y…); `label` — підпис для читача екрана; `changed` разом із `changedLabel`
 * — значення змінено тут, а не в коді. `step` і `min` читає скраб. `attrs` — на `<input>`.
 */
export function numFieldHTML({ axis = "", value = "", unit = "", label = "", changed = false, changedLabel = "", step = 1, min = null, attrs = "" } = {}) {
  if (!axis) throw new Error("number field needs an axis letter");
  if (!label) throw new Error("number field needs a label (aria-label)");
  if (changed && !changedLabel) throw new Error("changed number field needs a changedLabel");
  if (!(Number(step) > 0)) throw new RangeError(`number field step: ${step}`);
  if (min != null && !Number.isFinite(Number(min))) throw new RangeError(`number field min: ${min}`);
  return `<label class="ds-num${changed ? " ds-num--changed" : ""}">`
    + `<span class="ds-num__axis" aria-hidden="true">${esc(axis)}</span>`
    + `<input class="ds-num__input" type="text" inputmode="decimal" value="${esc(value)}" aria-label="${esc(label)}"`
    + ` data-step="${Number(step)}"${min != null ? ` data-min="${Number(min)}"` : ""} autocomplete="off" spellcheck="false"${extra(attrs)}>`
    + (unit ? `<span class="ds-num__unit" aria-hidden="true">${esc(unit)}</span>` : "")
    + (changed ? `<span class="ds-num__mark" role="img" aria-label="${esc(changedLabel)}"></span>` : "")
    + "</label>";
}

/**
 * Поле токена: `swatch` — колір зразка (hex, `oklch()` / `rgb()` / `hsl()` або `var(--…)`; без нього — без зразка),
 * `name` — токен або сире значення, `badge` — `{ text, tone }` для «не токен» чи «перевизначено» (без нього — токен).
 */
export function tokenFieldHTML({ swatch = null, name = "", badge = null, attrs = "" } = {}) {
  if (!name) throw new Error("token field needs a name");
  if (swatch != null && !SWATCH.some((re) => re.test(swatch))) throw new RangeError(`token field swatch: ${swatch}`);
  return `<div class="ds-tokf"${extra(attrs)}>`
    + (swatch != null ? `<span class="ds-tokf__sw" style="background:${swatch}" aria-hidden="true"></span>` : "")
    + `<span class="ds-tokf__name" data-tip-overflow>${esc(name)}</span>`
    + (badge ? badgeHTML({ text: badge.text, tone: badge.tone ?? "warn", size: "sm" }) : "")
    + "</div>";
}

/**
 * Значення скрабу (чиста функція): початкове `v0`, зсув `dx` у пікселях, крок, нижня межа, Shift. До порогу — `v0`;
 * далі — `v0` плюс крок на кожні `SCRUB_PX` пікселів (Shift × 10), не нижче `min`, з точністю до сотих.
 */
export function scrubValue({ v0, dx, step = 1, min = null, shift = false }) {
  if (Math.abs(dx) <= SCRUB_THRESHOLD) return v0;
  const v = Math.round((v0 + Math.round(dx / SCRUB_PX) * step * (shift ? 10 : 1)) * 100) / 100;
  return min == null ? v : Math.max(min, v);
}

const num = (inp) => { const v = parseFloat(String(inp.value).replace(",", ".")); return Number.isFinite(v) ? v : 0; };
const meta = (inp) => ({ step: Number(inp.dataset.step) || 1, min: inp.dataset.min === undefined ? null : Number(inp.dataset.min) });

/**
 * Оживити поля в `root`: `onInput(input, value)` — кожна нова величина під час скрабу (превʼю), `onCommit(input, value)`
 * — запис (відпускання після руху, ↑ ↓), `onCancel(input, value)` — скасовано, поле вже повернуто до `value`.
 * Повертає `{ destroy() }`.
 */
export function attachScrub(root, { onInput = () => {}, onCommit = () => {}, onCancel = () => {} } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  let s = null;
  const end = (commit) => {
    if (!s) return;
    const t = s;
    s = null;
    t.axis.removeEventListener("lostpointercapture", lost);
    if (t.axis.hasPointerCapture?.(t.id)) t.axis.releasePointerCapture(t.id);
    if (!t.moved) { if (commit) t.inp.focus(); return; }
    if (commit) { onCommit(t.inp, num(t.inp)); return; }
    t.inp.value = t.text;
    onCancel(t.inp, t.v0);
  };
  const lost = () => end(false);
  const down = (e) => {
    const axis = e.target.closest?.(".ds-num__axis");
    const inp = axis?.parentElement.querySelector(".ds-num__input");
    if (!inp || inp.disabled || e.button !== 0 || s) return;
    e.preventDefault();
    try { axis.setPointerCapture(e.pointerId); axis.addEventListener("lostpointercapture", lost); } catch { /* вказівник уже не активний (подія зі сценарію) — жест іде й без захоплення */ }
    s = { axis, inp, id: e.pointerId, x0: e.clientX, v0: num(inp), text: inp.value, moved: false, ...meta(inp) };
  };
  const move = (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    if (!s.moved && Math.abs(dx) <= SCRUB_THRESHOLD) return;
    s.moved = true;
    const v = scrubValue({ v0: s.v0, dx, step: s.step, min: s.min, shift: e.shiftKey });
    if (String(v) === s.inp.value) return;
    s.inp.value = String(v);
    onInput(s.inp, v);
  };
  const up = (e) => { if (s && e.pointerId === s.id) end(true); };
  const cancel = (e) => { if (s && e.pointerId === s.id) end(false); };
  const onEsc = (e) => { if (s && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(false); } };
  const step = (e) => {
    const inp = e.target.closest?.(".ds-num__input");
    const dir = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!inp || !dir || s) return;
    e.preventDefault();
    const { step: k, min } = meta(inp);
    const raw = Math.round((num(inp) + dir * k * (e.shiftKey ? 10 : 1)) * 100) / 100;
    const v = min == null ? raw : Math.max(min, raw);
    inp.value = String(v);
    onCommit(inp, v);
  };
  const blur = () => end(false);
  root.addEventListener("pointerdown", down);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", cancel);
  root.addEventListener("keydown", step);
  doc.addEventListener("keydown", onEsc, true);
  win.addEventListener("blur", blur);
  return {
    destroy() {
      end(false);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", cancel);
      root.removeEventListener("keydown", step);
      doc.removeEventListener("keydown", onEsc, true);
      win.removeEventListener("blur", blur);
    },
  };
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-inspect.test.mjs` → `# pass 4`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  islandHTML: "island",
};
```
Замінити на:
```js
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
test("поля інспектора: число в станах, змінене, без одиниці; токен і «не токен», без зразка", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("number", "axis", s), `number ${s}`);
  for (const v of ["changed", "plain"]) assert.ok(has("number", v), `number ${v}`);
  for (const s of ["token", "off"]) assert.ok(has("token", "colour", s), `token ${s}`);
  assert.ok(has("token", "spacing"));
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 14`, `# fail 2`: `кожен будівник…` (`numFieldHTML`, `tokenFieldHTML`) і `поля інспектора: …` (`number rest`).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { islandHTML, setIslandStatus } from "./ds-island.js";
```
Замінити на:
```js
import { islandHTML, setIslandStatus } from "./ds-island.js";
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases()]);
```
Замінити на:
```js
const NUM = { axis: "W", value: "120", unit: "px", label: "Width", min: 0 };
function inspectCases() {
  const num = numFieldHTML(NUM);
  return [
    ...["rest", "hover", "focus"].map((state) => ({ component: "number", variant: "axis", state, html: at(num, state) })),
    { component: "number", variant: "changed", state: "rest", html: numFieldHTML({ ...NUM, axis: "H", value: "48", label: "Height", changed: true, changedLabel: "Changed here" }) },
    { component: "number", variant: "plain", state: "rest", html: numFieldHTML({ axis: "X", value: "-12.5", label: "X", step: 0.5 }) },
    { component: "token", variant: "colour", state: "token", html: tokenFieldHTML({ swatch: "var(--ds-accent)", name: "--ds-accent" }) },
    { component: "token", variant: "colour", state: "off", html: tokenFieldHTML({ swatch: "#7c6cf0", name: "#7c6cf0", badge: { text: "Not a token" } }) },
    { component: "token", variant: "spacing", state: "token", html: tokenFieldHTML({ name: "--ds-g-4" }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 95`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-num`, `ds-num--changed`, `ds-num__axis`, `ds-num__input`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Поля інспектора (скраб і ↑ ↓ — attachScrub у ds-inspect.js) ───── */
.ds-num,.ds-tokf{--_h:var(--ds-ctl);box-sizing:border-box;display:flex;align-items:center;gap:var(--ds-g-3);min-width:0;height:var(--_h);
  padding:0 var(--ds-g-3);border-radius:var(--ds-r-2);color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);
  line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-num{--_axis:14px;--_mix:14%;--_ring:30%;background:var(--ds-bg-sunken)}
.ds-num:is(:hover,[data-ds-force~="hover"]){box-shadow:inset 0 0 0 1px var(--ds-line-2)}
.ds-num:is(:focus-within,[data-ds-force~="focus"]){box-shadow:inset 0 0 0 1px var(--ds-focus),0 0 0 2px color-mix(in oklch,var(--ds-focus) var(--_ring),transparent)}
.ds-num--changed{background:color-mix(in oklch,var(--ds-pick) var(--_mix),var(--ds-bg-sunken))}
.ds-num__axis{flex:none;width:var(--_axis);color:var(--ds-fg-3);font-size:var(--ds-fs-2);text-align:center;cursor:ew-resize;user-select:none;touch-action:none}
.ds-num__input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:none;color:var(--ds-fg-1);font:inherit;font-variant-numeric:tabular-nums}
.ds-num__unit{flex:none;color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.ds-num__mark{--_d:6px;flex:none;width:var(--_d);height:var(--_d);border-radius:var(--ds-r-full);background:var(--ds-pick)}
.ds-tokf__sw{--_s:16px;flex:none;width:var(--_s);height:var(--_s);border-radius:var(--ds-r-1);box-shadow:inset 0 0 0 1px var(--ds-line-2)}
.ds-tokf__name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--ds-mono);font-size:var(--ds-fs-2)}
.ds-tokf>.ds-badge{flex:none}
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-card{grid-template-columns:minmax(0,1fr)}
```
Замінити на:
```html
  .g-card{grid-template-columns:minmax(0,1fr)}
  .g-cell>.ds-num,.g-cell>.ds-tokf{width:180px}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 96`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-inspect.test.mjs app/ds-inspect.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): поля інспектора — число з літерою осі й міткою «змінено», поле токена з безпечним зразком; attachScrub з порогом 4 px і скасуванням без запису (Esc, pointercancel), scrubValue; випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-inspect.test.mjs app/ds-inspect.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html
  ```

- [ ] **Крок 12: свідок** (скраб без порогу):
  ```bash
  perl -pi -e 's/if \(Math\.abs\(dx\) <= SCRUB_THRESHOLD\) return v0;/if (dx === 0) return v0;/' app/ds-inspect.js && node --test tests/ds-inspect.test.mjs; git checkout -- app/ds-inspect.js
  ```
  Очікувано: `not ok … scrubValue: до порогу — як було…`, `# fail 1`.

---

## Завдання 4: картка коментаря

Номер 20 (той самий, що на піні — піни малює comment-layer), автор, час, текст 13; відповіді — список під текстом, дії — рядок після. Нова — шар акценту під вмістом і бейдж із підписом; вирішена — мітка з іконкою й підписом, номер і текст тьмяніють (М11). Ключ FLIP `data-flip="cmt:<id>"` — для «вирішити / відкрити» через `flipKeyed` у викликача (5.5). `markCommentSeen` знімає позначку на місці: бейдж — одразу, шар гасне переходом CSS `d-4` `ease-out` (поява шару — без переходу: перехід стоїть лише на стані без `data-new`). `appendReply` додає відповідь і підіймає її (`rise`).

**Файли:**
- Створити: `tests/ds-comment.test.mjs`, `app/ds-comment.js`
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.css` (дописати), `app/ds.html`

- [ ] **Крок 1: тест.** Створити `tests/ds-comment.test.mjs`:

<!-- file: tests/ds-comment.test.mjs -->
```js
/* Картка коментаря (спека компонентів, 3.2): номер, автор, час, текст — від викликача й екрановані; нова й вирішена —
   ще й бейджем і міткою з підписом (М11); ключ FLIP для «вирішити» (5.5); відповіді — список; дії — довірена розмітка. */
import assert from "node:assert/strict";
import test from "node:test";
import { commentHTML, replyHTML } from "../app/ds-comment.js";
import { textOf } from "./_ds-html.mjs";

const C = { id: "c1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky." };

test("картка: article з ключем FLIP, номер, автор, час, текст; attrs на корені", () => {
  assert.equal(commentHTML({ ...C, attrs: 'data-act="cmt"' }),
    '<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-act="cmt"><header class="ds-cmt__head"><span class="ds-cmt__n">3</span>'
    + '<span class="ds-cmt__who">Anna</span><span class="ds-cmt__when">12:04</span></header><p class="ds-cmt__text">Make the header sticky.</p></article>');
  assert.throws(() => commentHTML({ ...C, id: "" }), /id/);
  assert.throws(() => commentHTML({ ...C, n: 0 }), /number/);
});

test("нова — data-new і бейдж із підписом; вирішена — клас і мітка з іконкою й підписом (М11); без підписів — помилка", () => {
  const fresh = commentHTML({ ...C, isNew: true, newLabel: "New" });
  assert.match(fresh, /^<article class="ds-cmt" data-flip="cmt:c1" data-cmt="c1" data-new>/);
  assert.match(fresh, /<span class="ds-badge ds-badge--accent ds-badge--sm" data-ds-new>New<\/span><span class="ds-cmt__when">/);
  const done = commentHTML({ ...C, resolved: true, resolvedLabel: "Resolved" });
  assert.match(done, /^<article class="ds-cmt ds-cmt--resolved"/);
  assert.match(done, /<span class="ds-cmt__done"><svg[^>]*><use href="#i-check"[\s\S]*?<\/svg>Resolved<\/span>/);
  assert.throws(() => commentHTML({ ...C, isNew: true }), /newLabel/);
  assert.throws(() => commentHTML({ ...C, resolved: true }), /resolvedLabel/);
});

test("відповіді — список під текстом, дії — рядок після; відповідь — ключ, автор, нова з бейджем", () => {
  const r = replyHTML({ id: "r1", author: "AI", time: "12:10", text: "Done.", isNew: true, newLabel: "New" });
  assert.equal(r, '<li class="ds-cmt__reply" data-reply="r1"><div class="ds-cmt__rhead"><span class="ds-cmt__who">AI</span>'
    + '<span class="ds-badge ds-badge--accent ds-badge--sm">New</span><span class="ds-cmt__when">12:10</span></div><p class="ds-cmt__text">Done.</p></li>');
  const html = commentHTML({ ...C, repliesHTML: r, actionsHTML: "<button>Resolve</button>" });
  assert.match(html, /<p class="ds-cmt__text">Make the header sticky\.<\/p><ol class="ds-cmt__replies"><li class="ds-cmt__reply"[\s\S]*<\/ol><div class="ds-cmt__acts"><button>Resolve<\/button><\/div><\/article>$/);
  assert.throws(() => replyHTML({ author: "x" }), /id/);
  assert.throws(() => replyHTML({ id: "r", isNew: true }), /newLabel/);
});

test("жодного власного тексту: усе від викликача, екрановане", () => {
  assert.equal(textOf(commentHTML({ id: "x", n: 1, author: "<a>", time: "<t>", text: "<p>" })), "1&lt;a&gt;&lt;t&gt;&lt;p&gt;");
  assert.equal(textOf(replyHTML({ id: "r", author: "<a>", text: "<p>" })), "&lt;a&gt;&lt;p&gt;");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-comment.test.mjs` → FAIL: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/app/ds-comment.js'`.

- [ ] **Крок 3: будівники й контролери.** Створити `app/ds-comment.js`:

<!-- file: app/ds-comment.js -->
```js
/**
 * Картка коментаря дизайн-системи Visual v2 (спека компонентів, 3.2; рух — 5.4): номер 20 (той самий, що на піні —
 * піни малює comment-layer), автор, час, текст 13; стани — нова, звичайна, вирішена. Нова й вирішена читаються не лише
 * кольором (М11): бейдж «нове» і мітка «вирішено» з іконкою.
 *
 * Рух: шар акценту нової картки гасне до звичайного тла, коли позначку знято на місці (`markCommentSeen`) — `opacity`
 * шару, крок 4 `ease-out`, єдине повільне згасання; вирішити й відкрити знову — FLIP за ключем `data-flip`
 * (`flipKeyed(root, "data-flip", mutate, env, { step: 3, ease: "out", fadeMoved: true })` у викликача); нова відповідь
 * підіймається (`appendReply`).
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
import { rise } from "./motion.js";

const extra = (attrs) => (attrs ? ` ${attrs}` : "");

/** Одна відповідь: `isNew` разом із `newLabel` — бейдж «нова» (М11). */
export function replyHTML({ id, author = "", time = "", text = "", isNew = false, newLabel = "", attrs = "" } = {}) {
  if (!id) throw new Error("reply needs an id");
  if (isNew && !newLabel) throw new Error(`reply ${id} isNew needs a newLabel`);
  return `<li class="ds-cmt__reply" data-reply="${esc(id)}"${extra(attrs)}><div class="ds-cmt__rhead">`
    + `<span class="ds-cmt__who">${esc(author)}</span>${isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm" }) : ""}`
    + `<span class="ds-cmt__when">${esc(time)}</span></div><p class="ds-cmt__text">${esc(text)}</p></li>`;
}

/**
 * Картка. `id` — ключ FLIP і адреса для викликача; `n` — номер піна; `isNew` + `newLabel`, `resolved` + `resolvedLabel`
 * — стани з підписами; `repliesHTML` — відповіді (`replyHTML`); `actionsHTML` — дії картки (довірена розмітка).
 */
export function commentHTML({ id, n, author = "", time = "", text = "", isNew = false, newLabel = "", resolved = false, resolvedLabel = "",
  repliesHTML = "", actionsHTML = "", attrs = "" } = {}) {
  if (!id) throw new Error("comment needs an id");
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`comment number: ${n}`);
  if (isNew && !newLabel) throw new Error(`comment ${id} isNew needs a newLabel`);
  if (resolved && !resolvedLabel) throw new Error(`comment ${id} resolved needs a resolvedLabel`);
  const head = `<header class="ds-cmt__head"><span class="ds-cmt__n">${n}</span><span class="ds-cmt__who">${esc(author)}</span>`
    + (isNew ? badgeHTML({ text: newLabel, tone: "accent", size: "sm", attrs: "data-ds-new" }) : "")
    + (resolved ? `<span class="ds-cmt__done">${ico("check", 14)}${esc(resolvedLabel)}</span>` : "")
    + `<span class="ds-cmt__when">${esc(time)}</span></header>`;
  return `<article class="ds-cmt${resolved ? " ds-cmt--resolved" : ""}" data-flip="cmt:${esc(id)}" data-cmt="${esc(id)}"${isNew ? " data-new" : ""}${extra(attrs)}>`
    + `${head}<p class="ds-cmt__text">${esc(text)}</p>`
    + (repliesHTML ? `<ol class="ds-cmt__replies">${repliesHTML}</ol>` : "")
    + (actionsHTML ? `<div class="ds-cmt__acts">${actionsHTML}</div>` : "")
    + "</article>";
}

/** Зняти позначку «нове» на місці: бейдж зникає одразу, шар акценту гасне (крок 4, `ease-out` — переходом у ds.css). */
export function markCommentSeen(card) {
  if (!card.hasAttribute("data-new")) return;
  card.querySelector(":scope > .ds-cmt__head > [data-ds-new]")?.remove();
  card.removeAttribute("data-new");
}

/** Додати відповідь у картку (список створюється, якщо його ще нема) і підняти її (`rise`, крок 2). Повертає Animation або null. */
export function appendReply(card, html, env) {
  let list = card.querySelector(":scope > .ds-cmt__replies");
  if (!list) {
    card.querySelector(":scope > .ds-cmt__text").insertAdjacentHTML("afterend", '<ol class="ds-cmt__replies"></ol>');
    list = card.querySelector(":scope > .ds-cmt__replies");
  }
  list.insertAdjacentHTML("beforeend", html);
  return rise(list.lastElementChild, env);
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-comment.test.mjs` → `# pass 4`.

- [ ] **Крок 5: вітрина в тесті.** У `tests/ds-gallery.test.mjs` — будівники:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token",
};
```
Замінити на:
```js
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
};
```

і дописати в кінець:

<!-- append: tests/ds-gallery.test.mjs -->
```js
test("картка коментаря: звичайна в станах, нова, вирішена, з відповідями й діями", () => {
  for (const s of ["rest", "hover"]) assert.ok(has("comment", "card", s), `comment ${s}`);
  for (const v of ["new", "resolved", "replies"]) assert.ok(has("comment", v), `comment ${v}`);
});
```

- [ ] **Крок 6: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 15`, `# fail 2`: `кожен будівник…` (`commentHTML`, `replyHTML`) і `картка коментаря: …` (`comment rest`).

- [ ] **Крок 7: випадки вітрини.** У `app/ds-gallery.js` — імпорт:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
```
Замінити на:
```js
import { numFieldHTML, tokenFieldHTML, attachScrub } from "./ds-inspect.js";
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
```

і випадки:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases()]);
```
Замінити на:
```js
const CMT = { id: "g1", n: 3, author: "Anna", time: "12:04", text: "Make the header sticky on scroll." };
const cmtActions = () => buttonHTML({ label: "Resolve", icon: "check", kind: "ghost", size: "xs" })
  + buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs" });
function commentCases() {
  const card = commentHTML(CMT);
  return [
    ...["rest", "hover"].map((state) => ({ component: "comment", variant: "card", state, html: at(card, state) })),
    { component: "comment", variant: "new", state: "rest", html: commentHTML({ ...CMT, id: "g2", n: 4, isNew: true, newLabel: "New" }) },
    { component: "comment", variant: "resolved", state: "rest", html: commentHTML({ ...CMT, id: "g3", n: 1, resolved: true, resolvedLabel: "Resolved" }) },
    { component: "comment", variant: "replies", state: "rest", html: commentHTML({ ...CMT, id: "g4", n: 5, actionsHTML: cmtActions(),
      repliesHTML: replyHTML({ id: "r1", author: "Max", time: "12:20", text: "Only on desktop?" })
        + replyHTML({ id: "r2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px.", isNew: true, newLabel: "New" }) }) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...commentCases()]);
```

- [ ] **Крок 8: червоний.** `node --test tests/ds-*.test.mjs` → `# pass 100`, `# fail 1`: `кожен клас, який малюють будівники, має правило в ds.css` — `ds-cmt`, `ds-cmt--resolved`, `ds-cmt__acts`, `ds-cmt__done`… ще без правил.

- [ ] **Крок 9: стилі.** Дописати в кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Картка коментаря (5.4: шар «нове» гасне повільно; вирішити — flipKeyed; відповідь — rise) ───── */
.ds-cmt{--_n:20px;position:relative;box-sizing:border-box;display:grid;gap:var(--ds-g-2);padding:var(--ds-g-5) var(--ds-g-4);border-radius:var(--ds-r-2);
  color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-cmt::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--ds-selected);opacity:0;pointer-events:none;
  transition:opacity var(--ds-d-4) var(--ds-ease-out)}
.ds-cmt[data-new]::before{opacity:1;transition:none}
.ds-cmt:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover)}
.ds-cmt>*{position:relative}
.ds-cmt__head{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0}
.ds-cmt__n{display:inline-grid;place-items:center;flex:none;width:var(--_n);height:var(--_n);border-radius:var(--ds-r-full);background:var(--ds-pin);
  color:var(--ds-on-accent);font-size:var(--ds-fs-1);line-height:var(--ds-lh-1);font-weight:var(--ds-fw-3);font-variant-numeric:tabular-nums}
.ds-cmt__who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--ds-fw-2)}
.ds-cmt__done{display:inline-flex;align-items:center;gap:var(--ds-g-1);flex:none;color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.ds-cmt__when{flex:none;margin-left:auto;color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-variant-numeric:tabular-nums}
.ds-cmt__text{margin:0;overflow-wrap:anywhere}
.ds-cmt--resolved .ds-cmt__n{background:var(--ds-fg-4)}
.ds-cmt--resolved .ds-cmt__text{color:var(--ds-fg-3)}
.ds-cmt__replies{display:grid;gap:var(--ds-g-3);margin:var(--ds-g-2) 0 0;padding:0 0 0 var(--ds-g-5);list-style:none;box-shadow:inset 1px 0 0 var(--ds-line-1)}
.ds-cmt__reply{display:grid;gap:var(--ds-g-1)}
.ds-cmt__rhead{display:flex;align-items:center;gap:var(--ds-g-3);min-width:0;font-size:var(--ds-fs-2);line-height:var(--ds-lh-2)}
.ds-cmt__acts{display:flex;gap:var(--ds-g-1);margin-top:var(--ds-g-2)}
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-cell>.ds-num,.g-cell>.ds-tokf{width:180px}
```
Замінити на:
```html
  .g-cell>.ds-num,.g-cell>.ds-tokf{width:180px}
  .g-cell>.ds-cmt{width:300px}
```

- [ ] **Крок 10: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 101`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 11: коміт.**
  ```bash
  git add tests/ds-comment.test.mjs app/ds-comment.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): картка коментаря — номер, автор, час, текст, відповіді й дії; нова — шар акценту й бейдж, вирішена — мітка; ключ FLIP; markCommentSeen (шар гасне d-4), appendReply (rise); випадки вітрини" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-comment.test.mjs app/ds-comment.js tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.css app/ds.html
  ```

- [ ] **Крок 12: свідок** (нова картка без підпису бейджа):
  ```bash
  perl -ni -e 'print unless /^  if \(isNew && !newLabel\) throw new Error\(`comment/' app/ds-comment.js && node --test tests/ds-comment.test.mjs; git checkout -- app/ds-comment.js
  ```
  Очікувано: `not ok … нова — data-new і бейдж із підписом…` — `Missing expected exception.`, `# fail 1`.

---

## Завдання 5: картки `MOTION` партії 2b — живі екземпляри, демо, «Replay»; дві правки демо 2a

Сім записів `MOTION` — решта рядків таблиці 5.4 (марка агента — анімація Флоу, тож без картки). Живі екземпляри: острівець у стані «працює» (обидві картки острівця), два числові поля зі скрабом (що записано, а що скасовано — атрибут `data-g-log` екземпляра, його читає живий тест), поле зі змінами й поле токена, нова картка (клік знімає позначку), список «Open / Resolved» із діями (FLIP за ключем), картка з відповіддю й кнопкою «Reply». «Replay» скрабу — ті самі події вказівника, що від миші, але з власним `pointerId`: справжня миша в жест не вплітається.

Правки демо 2a (знахідки сесії кроку 0): «Replay» перетягування щоразу ставить рядки в початковий порядок і кидає Budgets під Taxes (раніше кидав усередину теки Reports, а порядок не вертався — наступний «Replay» тягнув уже Taxes); у картці «Tabs · Close» — три вкладки: чотири не влазили в картку, і остання обрізалась впритул до «+».

**Файли:**
- Змінити: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.html`

- [ ] **Крок 1: тест.** У `tests/ds-gallery.test.mjs` — рядки 5.4:

<!-- replace: tests/ds-gallery.test.mjs -->
Знайти:
```js

/** Рядки таблиці 5.4, що їх уже покрито (партія 2a); решту додають плани 2b разом зі своїми компонентами. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip"];

```
Замінити на:
```js

/** Рядки таблиці 5.4: партія 2a і партія 2b. Марка агента острівця — анімація Флоу (`agent-mark.js`), картки нема. */
const ROWS_5_4 = ["row-select", "row-expand", "row-drag", "row-drag-cancel", "tabs-switch", "tabs-new", "tabs-close",
  "tabs-working", "tabs-scroll", "panel-open", "panel-grip",
  "island-status", "island-chips", "number-scrub", "number-changed", "comment-new", "comment-resolve", "comment-reply"];

```

- [ ] **Крок 2: червоний.** `node --test tests/ds-gallery.test.mjs` → `# pass 16`, `# fail 1`: `MOTION: по запису на кожен рядок таблиць 5.3 і 5.4…` — записів 2b ще немає.

- [ ] **Крок 3: картки.** У `app/ds-gallery.js` — по черзі, згори вниз:

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
import { DURATIONS } from "./motion.js";

```
Замінити на:
```js
import { commentHTML, replyHTML, markCommentSeen, appendReply } from "./ds-comment.js";
import { DURATIONS, flipKeyed } from "./motion.js";

```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    note: "Appears after a 60 ms rest on the edge (M8). Dragging, Esc and double-click live in panel-resize.js; ← → step at once." },
].map(Object.freeze));
```
Замінити на:
```js
    note: "Appears after a 60 ms rest on the edge (M8). Dragging, Esc and double-click live in panel-resize.js; ← → step at once." },
  /* Партія 2b — решта рядків таблиці 5.4. Марка агента — анімація Флоу (`agent-mark.js`): острівець лише дає їй місце,
     тож картки тут нема. */
  { id: "island-status", component: "island", name: "Status", trigger: "Agent state: idle → working → done",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "none", interrupt: "retarget", reduced: "fade",
    note: "The old text drops 6px and fades; the new one comes from above. Every variant shares one grid cell, so the width holds (M7)." },
  { id: "island-chips", component: "island", name: "Changed pages", trigger: "The agent is done",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: { d: 1, ease: "in" }, keyboard: "none", interrupt: "replace", reduced: "fade",
    note: "Each chip rises 4px in turn, 24 ms apart; leaving done, they fade out together." },
  { id: "number-scrub", component: "number", name: "Scrub", trigger: "Press the axis letter and move more than 4 px",
    animates: [], enter: null, exit: null, keyboard: "jump", interrupt: "none", reduced: "none",
    note: "The value follows the pointer 1:1: a step per 3px, Shift ×10. Esc and pointercancel put the old value back and write nothing (M9). ↑ ↓ step at once." },
  { id: "number-changed", component: "number", name: "Changed, token", trigger: "A value changes",
    animates: [], enter: null, exit: null, keyboard: "none", interrupt: "none", reduced: "none",
    note: "The changed mark and the token badge switch at once." },
  { id: "comment-new", component: "comment", name: "New", trigger: "A new comment is seen (here: click it)",
    animates: ["opacity"], enter: null, exit: { d: 4, ease: "out" }, keyboard: "none", interrupt: "retarget", reduced: "fade",
    note: "The accent layer fades to the plain card once the new mark goes: the only slow fade, because it tells you something." },
  { id: "comment-resolve", component: "comment", name: "Resolve and reopen", trigger: "Resolve or Reopen on the card",
    animates: ["transform", "opacity"], enter: { d: 3, ease: "out" }, exit: null, keyboard: "same", interrupt: "retarget", reduced: "fade",
    note: "The card travels to its group by FLIP. With reduced motion it jumps and fades in over 100 ms." },
  { id: "comment-reply", component: "comment", name: "New reply", trigger: "A reply is added",
    animates: ["opacity", "transform"], enter: { d: 2, ease: "out" }, exit: null, keyboard: "none", interrupt: "none", reduced: "fade",
    note: "The reply rises 4px into place." },
].map(Object.freeze));
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  "tabs-new": () => strip(M_TABS.slice(0, 2)),
  "tabs-close": () => strip(M_TABS.slice(0, 4)),
  "tabs-working": () => strip([{ ...TABS[1], active: true }]),
```
Замінити на:
```js
  "tabs-new": () => strip(M_TABS.slice(0, 2)),
  "tabs-close": () => strip(M_TABS.slice(0, 3)),
  "tabs-working": () => strip([{ ...TABS[1], active: true }]),
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    + `${gripHTML({ label: "Panel width", now: 200, min: 160, max: 320 })}</div>`,
};

```
Замінити на:
```js
    + `${gripHTML({ label: "Panel width", now: 200, min: 160, max: 320 })}</div>`,
  "island-status": () => islandHTML({ status: islandStatus("working"), toolsHTML: islandTools() }),
  "island-chips": () => islandHTML({ status: islandStatus("working"), toolsHTML: islandTools() }),
  "number-scrub": () => numFieldHTML(NUM) + numFieldHTML({ axis: "H", value: "48", unit: "px", label: "Height", min: 0 }),
  "number-changed": () => numFieldHTML(NUM) + tokenFieldHTML({ swatch: "var(--ds-accent)", name: "--ds-accent" }),
  "comment-new": () => commentHTML({ ...CMT, id: "mn", isNew: true, newLabel: "New" }),
  "comment-resolve": () => `<div class="g-cmts">${resolveListHTML(M_CMTS)}</div>`,
  "comment-reply": () => commentHTML({ ...CMT, id: "mr", repliesHTML: replyHTML(M_REPLIES[0]),
    actionsHTML: buttonHTML({ label: "Reply", icon: "comment", kind: "ghost", size: "xs", attrs: 'data-g-act="reply"' }) }),
};

/** Коментарі живого екземпляра «вирішити»: дві відкриті, одна вирішена; групи — заголовком. */
const M_CMTS = [
  { id: "mc1", n: 1, author: "Anna", time: "12:04", text: "Make the header sticky.", resolved: false },
  { id: "mc2", n: 2, author: "Max", time: "12:10", text: "The logo is blurry on retina.", resolved: false },
  { id: "mc3", n: 3, author: "Anna", time: "11:52", text: "Use the new copy in the hero.", resolved: true },
];
function resolveListHTML(list) {
  const card = (c) => commentHTML({ ...c, resolvedLabel: "Resolved",
    actionsHTML: buttonHTML({ label: c.resolved ? "Reopen" : "Resolve", icon: c.resolved ? "refresh" : "check", kind: "ghost", size: "xs",
      attrs: `data-g-act="toggle" data-g-id="${c.id}"` }) });
  return `<h4 class="g-group">Open</h4>${list.filter((c) => !c.resolved).map(card).join("")}`
    + `<h4 class="g-group">Resolved</h4>${list.filter((c) => c.resolved).map(card).join("")}`;
}
const M_REPLIES = [
  { id: "mr1", author: "Max", time: "12:20", text: "Only on desktop?" },
  { id: "mr2", author: "AI", time: "12:31", text: "Done: sticky from 1024 px." },
  { id: "mr3", author: "Anna", time: "12:40", text: "Thanks, looks right." },
];

```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  const rows = () => [...tree.querySelectorAll(".ds-row")];
  let press = null, drag = null;
```
Замінити на:
```js
  const rows = () => [...tree.querySelectorAll(".ds-row")];
  const initial = rows();
  let press = null, drag = null;
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
  return {
    async play(wait, { cancel = false } = {}) {
      const r = rows();
```
Замінити на:
```js
  return {
    /* Щоразу з початкового порядку: Budgets — під Taxes (повз «всередину» теки Reports). */
    async play(wait, { cancel = false } = {}) {
      for (const r of initial) { r.style.removeProperty("--_d"); line.before(r); }
      const r = rows();
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
      press = { row: r[1], x, y };
      for (const [el, k] of [[r[1], 0.7], [r[2], 0.3], [r[2], 0.8], [r[3], 0.5]]) { move(...at(el, k)); await wait(260); }
      end(!cancel);
```
Замінити на:
```js
      press = { row: r[1], x, y };
      for (const [el, k] of [[r[1], 0.7], [r[3], 0.5], [r[2], 0.3], [r[2], 0.8]]) { move(...at(el, k)); await wait(260); }
      end(!cancel);
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    [id, tabsDemo(stage(id).querySelector(".ds-tabs"), env, id === "tabs-working" ? [{ ...TABS[1], active: true }]
      : M_TABS.slice(0, { "tabs-switch": 3, "tabs-new": 2, "tabs-close": 4, "tabs-scroll": 8 }[id]))]));
  const panel = stage("panel-open").querySelector(".ds-panel");
```
Замінити на:
```js
    [id, tabsDemo(stage(id).querySelector(".ds-tabs"), env, id === "tabs-working" ? [{ ...TABS[1], active: true }]
      : M_TABS.slice(0, { "tabs-switch": 3, "tabs-new": 2, "tabs-close": 3, "tabs-scroll": 8 }[id]))]));
  const panel = stage("panel-open").querySelector(".ds-panel");
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    "panel-grip": () => flash(stage("panel-grip").querySelector(".ds-grip"), "hover", 900),
  };
```
Замінити на:
```js
    "panel-grip": () => flash(stage("panel-grip").querySelector(".ds-grip"), "hover", 900),
  };
}

/** Скраб сценарієм для «Replay»: натиск на літеру осі, рух праворуч і назад, відпускання — ті самі події, що від миші.
    Власний `pointerId`: справжня миша (id 1) не вплітається в жест, а захоплення такого вказівника браузер не дає. */
async function scrubPlay(field, wait) {
  const axis = field.querySelector(".ds-num__axis");
  const input = field.querySelector(".ds-num__input");
  input.value = input.defaultValue;
  const b = axis.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const fire = (type, dx) => axis.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 99, isPrimary: true, button: 0, clientX: x + dx, clientY: y }));
  fire("pointerdown", 0);
  for (const dx of [6, 12, 18, 24, 30, 24, 18]) { fire("pointermove", dx); await wait(90); }
  fire("pointerup", 18);
}

/** Живі екземпляри й «Replay» карток партії 2b. */
function motion2b(doc, env, { stage, wait }) {
  const isl = (id) => stage(id).querySelector(".ds-island");
  const chips = { state: "done", text: ISLAND_TEXT.done, ...ISLAND_CHIPS };
  /* Що записано, а що скасовано — у `data-g-log` екземпляра (його читає живий тест: М9 — «нічого не пише»). */
  const scrubStage = stage("number-scrub");
  const log = (what) => (_, v) => { scrubStage.dataset.gLog = `${what}:${v}`; };
  attachScrub(scrubStage, { onCommit: log("commit"), onCancel: log("cancel") });
  const changed = stage("number-changed");
  const cmtNew = stage("comment-new");
  cmtNew.addEventListener("click", (e) => { const c = e.target.closest(".ds-cmt"); if (c) markCommentSeen(c); });
  let cmts = M_CMTS.map((c) => ({ ...c }));
  const list = stage("comment-resolve").querySelector(".g-cmts");
  const toggle = (id) => {
    cmts = cmts.map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c));
    flipKeyed(list, "data-flip", () => { list.innerHTML = resolveListHTML(cmts); }, env, { step: 3, ease: "out", fadeMoved: true });
  };
  list.addEventListener("click", (e) => { const b = e.target.closest('[data-g-act="toggle"]'); if (b) toggle(b.dataset.gId); });
  /* Відповіді по колу: третя — і картка знову з однією. */
  const replyStage = stage("comment-reply");
  let replies = 1;
  const reply = () => {
    if (replies >= M_REPLIES.length) { replyStage.innerHTML = STAGES["comment-reply"](); replies = 1; return; }
    appendReply(replyStage.querySelector(".ds-cmt"), replyHTML(M_REPLIES[replies]), env);
    replies += 1;
  };
  replyStage.addEventListener("click", (e) => { if (e.target.closest('[data-g-act="reply"]')) reply(); });
  return {
    "island-status": async () => {
      setIslandStatus(isl("island-status"), null, env);
      await wait(300);
      setIslandStatus(isl("island-status"), { state: "working", text: ISLAND_TEXT.working }, env);
      await wait(900);
      setIslandStatus(isl("island-status"), { state: "done", text: ISLAND_TEXT.done }, env);
    },
    "island-chips": async () => {
      setIslandStatus(isl("island-chips"), chips, env);
      await wait(1400);
      setIslandStatus(isl("island-chips"), { state: "working", text: ISLAND_TEXT.working }, env);
    },
    "number-scrub": () => scrubPlay(stage("number-scrub").querySelector(".ds-num"), wait),
    "number-changed": async () => {
      changed.innerHTML = numFieldHTML({ ...NUM, value: "128", changed: true, changedLabel: "Changed here" })
        + tokenFieldHTML({ swatch: "#7c6cf0", name: "#7c6cf0", badge: { text: "Not a token" } });
      await wait(1200);
      changed.innerHTML = STAGES["number-changed"]();
    },
    "comment-new": async () => {
      cmtNew.innerHTML = STAGES["comment-new"]();
      await wait(600);
      markCommentSeen(cmtNew.querySelector(".ds-cmt"));
    },
    "comment-resolve": () => toggle(cmts.find((c) => !c.resolved)?.id ?? cmts[0].id),
    "comment-reply": reply,
  };
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    ...motion2a(doc, env, { stage, wait, flash }),
  };
```
Замінити на:
```js
    ...motion2a(doc, env, { stage, wait, flash }),
    ...motion2b(doc, env, { stage, wait }),
  };
```

і в `app/ds.html`:

<!-- replace: app/ds.html -->
Знайти:
```html
  .g-cell>.ds-cmt{width:300px}
</style>
```
Замінити на:
```html
  .g-cell>.ds-cmt{width:300px}
  .g-stage>.ds-cmt,.g-cmts{width:100%}
  .g-stage>.ds-num{width:160px}
  .g-stage>.ds-tokf{width:220px}
  .g-cmts{display:grid}
  .g-group{margin:var(--ds-g-4) 0 var(--ds-g-1);color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-weight:var(--ds-fw-2)}
  .g-group:first-child{margin-top:0}
</style>
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-*.test.mjs` → `# pass 101`, `# fail 0`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): картки руху 5.4 для острівця, полів інспектора й картки коментаря — живі екземпляри, демо й «Replay»; демо 2a: перетягування з початкового порядку під Taxes, у «Tabs · Close» три вкладки" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-gallery.test.mjs app/ds-gallery.js app/ds.html
  ```

- [ ] **Крок 6: свідок** (картка без живого екземпляра):
  ```bash
  perl -pi -e 's/^  "comment-new": \(\) => /  "comment-old": () => /' app/ds-gallery.js && node --test tests/ds-gallery.test.mjs; git checkout -- app/ds-gallery.js
  ```
  Очікувано: `not ok … розділ Motion: картка, живий екземпляр і «Replay» на кожен запис…` — `TypeError: STAGES[m.id] is not a function`, `# fail 1`.

---

## Завдання 6: живі перевірки карток 2b

`tests/live/ds-motion.test.mjs` проходить кожен запис `MOTION`. Нові перевірки міряють те, що обіцяє картка: властивості, тривалість і криву токена (× 4 — вітрина на «Slow»), незмінну ширину острівця (М7), перерване з видимого кадру (М4), чергу чипів, поріг, Shift, Esc і `pointercancel` скрабу без запису (М9), стрибок від клавіш (М3), позначки з підписами (М11), повільне згасання шару «нове», FLIP «вирішити» й підйом відповіді; плюс «менше руху» 2b. Статус острівця тест міняє тим самим контролером, що й застосунок (`setIslandStatus` через `import()` у сторінці). Перевірку `tabs-close` узгоджено з трьома вкладками завдання 5: праворуч доїжджають щонайменше двоє — сусід і «+».

**Файли:**
- Змінити: `tests/live/ds-motion.test.mjs`

- [ ] **Крок 1: червоний.** Живий `ds-motion` → `# pass 23`, `# fail 9`: `кожен запис MOTION має перевірку тут, і навпаки`, сім нових карток (`island-status` … `comment-reply`: `CHECKS[m.id] is not a function` — перевірки ще немає) і `tabs-close` (`сусіди праворуч і «+» доїжджають`: після завдання 5 вкладок три, праворуч від закритої лише сусід і «+», а стара перевірка чекає трьох).

- [ ] **Крок 2: перевірки.** У `tests/live/ds-motion.test.mjs`:

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
    expectPhase(slide, m, "enter");
    assert.ok(slide.length >= 3 && slide.every((a) => a.props.includes("transform")), "сусіди праворуч і «+» доїжджають");
    await settle(page, s);
```
Замінити на:
```js
    expectPhase(slide, m, "enter");
    assert.ok(slide.length >= 2 && slide.every((a) => a.props.includes("transform")), "сусіди праворуч і «+» доїжджають");
    await settle(page, s);
```

<!-- replace: tests/live/ds-motion.test.mjs -->
Знайти:
```js
  },
};

```
Замінити на:
```js
  },
  /* ───── Партія 2b ───── */
  async "island-status"(page, m) {
    const isl = at("island-status", ".ds-island"), box = `${isl} .ds-island__text`;
    const live = `${box} > .ds-island__t:not([data-reserve]):not([data-leaving])`, leaving = `${box} > [data-leaving]`;
    const width = () => page.$eval(isl, (el) => el.getBoundingClientRect().width);
    const w = await width();
    await setIsland(page, isl, { state: "done", text: "Done" });
    expectPhase(await anims(page, live), m, "enter");
    expectPhase(await anims(page, leaving), m, "exit");
    assert.equal(await width(), w, "усі варіанти в одній клітинці — ширина не скаче (М7)");
    await settle(page, isl);
    assert.equal(await page.locator(leaving).count(), 0, "старий текст прибрано");
    assert.equal(await page.getAttribute(`${isl} .ds-island__status`, "role"), "status");
    /* М4: перерваний веде з того кадру, де текст зараз. */
    const [y1, y2] = await page.evaluate(async (sel) => {
      const { setIslandStatus } = await import("./ds-island.js");
      const { browserEnv } = await import("./motion.js");
      const el = document.querySelector(sel);
      setIslandStatus(el, { state: "waiting", text: "Waiting for you" }, browserEnv());
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const t = el.querySelector(".ds-island__t:not([data-reserve]):not([data-leaving])");
      const y = t.getBoundingClientRect().top;
      setIslandStatus(el, { state: "blocked", text: "Blocked" }, browserEnv());
      return [y, t.getBoundingClientRect().top];
    }, isl);
    assert.ok(Math.abs(y2 - y1) <= 1, `новий рух веде з поміряного місця: ${y1} → ${y2}`);
  },
  async "island-chips"(page, m) {
    const isl = at("island-chips", ".ds-island");
    await setIsland(page, isl, { state: "done", text: "Done", chips: [{ label: "Home" }, { label: "Budgets" }, { label: "Taxes" }], chipsLabel: "Changed 3 pages" });
    const chips = await page.$$eval(`${isl} .ds-chip`, (els) => els.map((el) => el.getAnimations().map((a) => ({
      props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)).sort(),
      duration: a.effect.getTiming().duration, delay: a.effect.getTiming().delay, easing: a.effect.getTiming().easing.replace(/\s/g, "") }))));
    assert.deepEqual(chips, [0, 1, 2].map((i) => [{ props: ["opacity", "transform"], duration: DURATIONS[m.enter.d] * SLOW,
      delay: i * 24 * SLOW, easing: cssCurve(m.enter.ease).replace(/\s/g, "") }]), "кожен чип підіймається по черзі, крок 24 мс");
    await settle(page, isl);
    await setIsland(page, isl, { state: "done", text: "Done", chips: [{ label: "Home" }], chipsLabel: "Changed 1 page" });
    assert.deepEqual(await anims(page, isl), [], "done → done: заміна одразу");
    await setIsland(page, isl, { state: "working", text: "Working" });
    expectPhase(await anims(page, `${isl} > .ds-island__chips[data-leaving]`), m, "exit");
    await settle(page, isl);
    assert.equal(await page.locator(`${isl} .ds-island__chips`).count(), 0, "чипи пішли разом і зникли");
  },
  async "number-scrub"(page) {
    const s = at("number-scrub"), axis = `${s} .ds-num__axis >> nth=0`, input = `${s} .ds-num__input >> nth=0`;
    const value = () => page.inputValue(input);
    const logged = () => page.getAttribute(s, "data-g-log");
    const b = await page.locator(axis).boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 4, y);
    assert.equal(await value(), "120", "до порогу 4 px — ще не жест (М9)");
    await page.mouse.move(x + 9, y);
    assert.equal(await value(), "123", "3 px — крок, значення за вказівником 1:1");
    assert.deepEqual(await anims(page, s), [], "нічого не анімується");
    await page.keyboard.down("Shift");
    await page.mouse.move(x + 12, y);
    assert.equal(await value(), "160", "Shift — × 10");
    await page.keyboard.up("Shift");
    await page.keyboard.press("Escape");
    assert.equal(await value(), "120", "Esc повертає початкове");
    await page.mouse.up();
    assert.equal(await logged(), "cancel:120", "і нічого не пише (М9)");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 30, y);
    await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })), `${s} .ds-num__axis`);
    assert.equal(await value(), "120", "pointercancel повертає початкове (сьогодні застосунок зберігає — свідома зміна)");
    assert.equal(await logged(), "cancel:120");
    await page.mouse.up();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 18, y);
    await page.mouse.up();
    assert.deepEqual([await value(), await logged()], ["126", "commit:126"], "відпускання пише один раз");
    await page.focus(input);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Shift+ArrowDown");
    assert.deepEqual([await value(), await logged()], ["117", "commit:117"], "↑ ↓ — крок, Shift × 10");
    assert.deepEqual(await anims(page, s), [], "від клавіш — стрибком (М3)");
    await page.mouse.click(x, y);
    assert.equal(await page.evaluate(() => document.activeElement.className), "ds-num__input", "натиск без руху — фокус у поле");
  },
  async "number-changed"(page) {
    const s = at("number-changed");
    await page.click('[data-replay="number-changed"]');
    assert.equal(await page.locator(`${s} .ds-num--changed .ds-num__mark[role="img"]`).count(), 1, "змінено — ще й міткою з підписом (М11)");
    assert.equal(await page.locator(`${s} .ds-tokf .ds-badge`).count(), 1);
    assert.deepEqual(await anims(page, s), [], "мітка й бейдж — одразу");
  },
  async "comment-new"(page, m) {
    const card = at("comment-new", ".ds-cmt");
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 1, "нова — ще й бейджем (М11)");
    await page.click(`${card} .ds-cmt__text`);
    expectPhase(await anims(page, card), m, "exit");
    assert.equal(await page.locator(`${card} [data-ds-new]`).count(), 0, "бейдж знято одразу");
    assert.equal(await page.$eval(card, (c) => c.hasAttribute("data-new")), false);
  },
  async "comment-resolve"(page, m) {
    const s = at("comment-resolve"), btn = (id) => `${s} [data-g-id="${id}"]`, card = (id) => `${s} [data-cmt="${id}"]`;
    await page.click(btn("mc1"));
    const moved = await anims(page, s);
    expectPhase(moved, m, "enter");
    assert.ok(moved.length >= 2 && moved.every((a) => a.props.includes("transform")), "картка й сусіди переїжджають FLIP");
    assert.equal(await page.$eval(card("mc1"), (c) => c.classList.contains("ds-cmt--resolved")), true);
    await settle(page, s);
    await page.focus(btn("mc1"));
    await page.keyboard.press("Enter");
    expectPhase(await anims(page, s), m, "enter");
    await settle(page, s);
    /* М4: перерваний FLIP веде з видимого місця. */
    const [y1, y2] = await page.evaluate(async ([b, c]) => {
      document.querySelector(b).click();
      for (let i = 0; i < 4; i += 1) await new Promise((r) => requestAnimationFrame(r));
      const y = document.querySelector(c).getBoundingClientRect().top;
      document.querySelector(b).click();
      return [y, document.querySelector(c).getBoundingClientRect().top];
    }, [btn("mc2"), card("mc2")]);
    assert.ok(Math.abs(y2 - y1) <= 1, `новий FLIP веде з поміряного місця: ${y1} → ${y2}`);
  },
  async "comment-reply"(page, m) {
    const s = at("comment-reply");
    await page.click(`${s} [data-g-act="reply"]`);
    const last = `${s} .ds-cmt__reply:last-child`;
    assert.equal(await page.getAttribute(last, "data-reply"), "mr2");
    const list = await anims(page, last);
    expectPhase(list, m, "enter");
    assert.ok(list.some((a) => a.props.includes("transform")) && list.some((a) => a.props.includes("opacity")), "відповідь підіймається й проявляється");
  },
};

/** Змінити статус острівця в сторінці тим самим контролером, що й застосунок. */
const setIsland = (page, sel, status) => page.evaluate(async ([s, st]) => {
  const { setIslandStatus } = await import("./ds-island.js");
  const { browserEnv } = await import("./motion.js");
  setIslandStatus(document.querySelector(s), st, browserEnv());
}, [sel, status]);

```

і дописати в кінець:

<!-- append: tests/live/ds-motion.test.mjs -->
```js
/* ───── 2b: менше руху ───── */
test("менше руху (М10), партія 2b: текст острівця й чипи, нова відповідь — лише згасання; вирішена картка стрибає й проявляється кроком 1", async () => {
  const { page, errors } = await open({ reduced: true });
  const flat = (list) => list.every((a) => a.still);
  const isl = at("island-status", ".ds-island");
  await setIsland(page, isl, { state: "done", text: "Done", chips: [{ label: "Home" }], chipsLabel: "Changed 1 page" });
  const swap = await anims(page, isl);
  assert.ok(swap.length >= 3 && swap.every((a) => a.props.every((p) => p === "opacity")) && flat(swap), "острівець: перехресне згасання й чипи без підйому");
  await page.click(at("comment-reply", '[data-g-act="reply"]'));
  const reply = await anims(page, at("comment-reply", ".ds-cmt__reply:last-child"));
  assert.ok(reply.length === 1 && reply[0].props.every((p) => p === "opacity"), "відповідь лише проявляється");
  await page.click(at("comment-resolve", '[data-g-id="mc1"]'));
  const moved = await anims(page, at("comment-resolve"));
  assert.ok(moved.length >= 2 && moved.every((a) => a.props.every((p) => p === "opacity") && a.duration === DURATIONS[1] * SLOW), "стрибок і згасання кроку 1 (fadeMoved)");
  assert.deepEqual(errors, []);
  await page.close();
});
```

- [ ] **Крок 3: зелений.** Живий `ds-motion` → `# pass 33`, `# fail 0`.

- [ ] **Крок 4: коміт.**
  ```bash
  git add tests/live/ds-motion.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): живі перевірки 7 карток руху 2b і «менше руху» — час і крива токенів, ширина острівця, перерване з видимого кадру, черга чипів, скраб без запису при скасуванні, FLIP «вирішити»; tabs-close з трьома вкладками" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-motion.test.mjs
  ```

- [ ] **Крок 5: свідок** (старий текст острівця гасне на кривій появи, а скасований скраб записує — дві поломки, один прогін):
  ```bash
  perl -0pi -e 's/\{ duration: duration\(1, scale\), easing: cssCurve\("in"\), fill: "forwards" \}/{ duration: duration(1, scale), easing: cssCurve("out"), fill: "forwards" }/' app/motion.js && perl -pi -e 's/onCancel\(t\.inp, t\.v0\);/onCommit(t.inp, t.v0);/' app/ds-inspect.js
  ```
  Живий `ds-motion` → `# pass 31`, `# fail 2`: `island-status` (`island-status exit: transform,opacity` — крива `out` замість `in`) і `number-scrub` (`і нічого не пише (М9)` — `commit:120` замість `cancel:120`). Потім `git checkout -- app/motion.js app/ds-inspect.js`.

---

## Завдання 7: еталон вигляду — нові розділи

**Файли:**
- Змінити: `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`
- Створити: `tests/_ds-ref/space-{1,4}/{island,number,token,comment}.png`

- [ ] **Крок 1: червоний.** Живий `ds-ref` без `UPDATE_DS_REF` → `# pass 2`, `# fail 2`: обидва еталони (`space-1`, `space-4`) — `стилі розійшлися з еталоном`, 18 нових випадків, у кожного розходяться всі властивості — в еталоні їх ще немає (острівець 5, число 5, токен 3, коментар 5); до знімків перевірка ще не доходить.

- [ ] **Крок 2: перезняти.** Живий `ds-ref` з `UPDATE_DS_REF=1` перед `node` → `# pass 4`.

- [ ] **Крок 3: змінилось лише нове.**
  ```bash
  git status --short tests/_ds-ref
  ```
  Очікувано: `M` лише `space-1.json` і `space-4.json`, `??` — вісім нових знімків (`island`, `number`, `token`, `comment` у кожному просторі); старі знімки не змінились жодним байтом. Старі ключі JSON — без змін:
  ```bash
  node -e 'const {execSync}=require("node:child_process"),fs=require("node:fs");for(const s of ["space-1","space-4"]){const o=JSON.parse(execSync(`git show HEAD:tests/_ds-ref/${s}.json`)),n=JSON.parse(fs.readFileSync(`tests/_ds-ref/${s}.json`));console.log(s,"changed",Object.keys(o).filter(k=>JSON.stringify(o[k])!==JSON.stringify(n[k])).length,"added",Object.keys(n).filter(k=>!(k in o)).length)}'
  ```
  Очікувано: `space-1 changed 0 added 18`, `space-4 changed 0 added 18`.

- [ ] **Крок 4: зелений.** Живий `ds-ref` без `UPDATE_DS_REF` → `# pass 4`.

- [ ] **Крок 5: подивитися знімки.** `tests/_ds-ref/space-1/{island,number,token,comment}.png` і ті самі в `space-4` (акцент — найтепліший відтінок): острівець без статусу, у трьох станах (ширина пігулки однакова — під найдовший варіант) і в `done` з рядком чипів; число в станах, змінене (тло й мітка), без одиниці; токен зі зразком, «Not a token», без зразка; картка звичайна й під курсором (тло видно), нова (шар акценту й бейдж), вирішена (мітка, тьмяний номер), з відповідями й діями. Ширина кожного знімка — 1248 px.

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json tests/_ds-ref/space-1/{island,number,token,comment}.png tests/_ds-ref/space-4/{island,number,token,comment}.png && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон нових розділів — острівець, число, токен, картка коментаря" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json tests/_ds-ref/space-1/{island,number,token,comment}.png tests/_ds-ref/space-4/{island,number,token,comment}.png
  ```

---

## Завдання 8: повна перевірка і звіт

- [ ] **Крок 1: юніт.** `node --test tests/ds-*.test.mjs` → `# pass 101`; `node --test tests/motion.test.mjs` → `# pass 20`.

- [ ] **Крок 2: живі.** Під замком, по одному: `ds-gallery` → `# pass 14`, `ds-motion` → `# pass 33`, `ds-ref` → `# pass 4` (без `UPDATE_DS_REF`).

- [ ] **Крок 3: увесь набір.** `npm test` (python-частина довга — у фоні) → без падінь. 01.12 на копії гілки кроку 0 з усіма блоками плану: node — 3032 / 3032 (3014 + 18 нових); python-охоронці, що читають `app/` (`test_css_tokens`, `test_no_integrations_flag`, `test_agent_guide_coverage`, `test_agents_md`, `test_claude_md`), — 255 / 255. Повний python-набір іноді падає на охоронці справжнього реєстру просторів, коли хтось пише в `~/.deai` посеред прогону: упалі модулі перезапустіть окремо — цей план python-файлів не чіпає.

- [ ] **Крок 4: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері, ширина 1280. Перевірте:
  - сторінка без горизонтальної прокрутки;
  - розділи Island, Number, Token, Comment — як у знімках еталону;
  - Motion: двадцять вісім карток; «Replay» кожної нової показує своє: острівець — статус ховається, «Working» приходить згори, потім «Done»; чипи «Home», «Budgets» підіймаються по черзі й гаснуть разом; скраб — W біжить 120 → 130 і назад до 126; змінене поле й «Not a token» на мить; нова картка — шар гасне повільно; «вирішити» — картка їде в групу Resolved; «Reply» — відповідь підіймається (третя — і картка знову з однією);
  - «Replay» перетягування (2a) — Budgets під Taxes, і щоразу з початкового порядку; «Tabs · Close» — смуга вміщується в картку;
  - Live у картках: тягнення літери W мишею менше ніж на 4 px — нічого, далі — значення за вказівником, Shift — × 10, Esc — назад до початкового; клік по літері без руху — фокус у полі; ↑ ↓ у полі — крок;
  - «No movement» — текст острівця й чипи лише гаснуть, «вирішена» картка стрибає й проявляється, відповідь лише проявляється;
  - консоль чиста.

- [ ] **Крок 5: дерево чисте.** `git status --short` → порожньо; сім комітів завдань 1–7 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 6: звіт.** Сесії Visual v2 і контролеру Флоу: SHA останнього коміту, числа тестів, знімки нових розділів і кількох карток Motion — для власника.

---

## Поза планом

- **Перехід** після Флоу (спека, 8): `island.js` загортається в `islandHTML` / `setIslandStatus` (місце марки — для `agent-mark.js` Флоу), `insp-panel.js` бере `numFieldHTML` / `tokenFieldHTML`, а скраб у `app.js` — `attachScrub` (і разом із ним — свідома зміна: `pointercancel` більше не зберігає); `comments-view.js` — `commentHTML` / `replyHTML`, «вирішити» — `flipKeyed` з `fadeMoved`, позначка «нове» — `markCommentSeen`. Цей план чіпає лише шар `ds-*` і `motion.js`.
- **Хвилі міграції** (зауваги ревʼюера контролера до шрифту): коли хвиля вперше застосує `var(--ds-font)` в обгортці превʼю — скопіювати `app/fonts/InterVariable.woff2` у `publish/shell/fonts/` з тестом замикання; за бажанням — явний `'.woff2': 'font/woff2'` у `Handler.extensions_map`.
- **Повзунок покадрового перегляду під модальним діалогом** (знахідка 1c): інертний, поки діалог відкритий, — окремо, не в цьому плані.

## Самоперевірка плану (01.12)

**Покриття спеки.**

| Спека | Де |
|---|---|
| 3.2 острівець (36, пігулка, статус — жива область без кнопок, стани Флоу, місце марки, чипи в `done`) | завдання 2 |
| 3.2 поля інспектора (32, літера осі, змінене, токен / не токен) і скраб | завдання 3 |
| 3.2 картка коментаря (номер 20, текст 13; нова, звичайна, вирішена; відповіді, дії) | завдання 4 |
| 5.4 острівець: статус, чипи; марка агента — місце без картки | завдання 1, 2, 5, 6 (`island-status`, `island-chips`) |
| 5.4 поле інспектора: скраб, «змінено» й токен | завдання 3, 5, 6 (`number-scrub`, `number-changed`) |
| 5.4 картка коментаря: нова, вирішити / відкрити, нова відповідь | завдання 4, 5, 6 (`comment-new`, `comment-resolve`, `comment-reply`) |
| 5.5 `swapText`, `rise` (`flipKeyed` — з 2a) | завдання 1 |
| 6 вітрина: розділи й картки | завдання 2–5, 8 |
| 7 охоронці: `ds-css`, `ds-vocab`, `ds-gallery`, `ds-motion`, `ds-ref` | завдання 2–7 |

**Перевірка плану.** Кожен блок «Створити», «Дописати» і «Знайти / Замінити на» витягнуто з цього файлу скриптом на чисту копію гілки кроку 0 (`8d5cff5`): після завдання 7 дерево збіглося побайтно з перевіреною реалізацією, включно з еталоном (два JSON і вісім нових знімків; старі знімки — без жодного зміненого байта). На витягнутих станах прогнано всі «червоні» кроки (повідомлення й числа в плані — з цих прогонів), «зелені» кроки (юніт після кожного завдання; живий `ds-gallery` після завдань 2–5; `ds-motion` до й після завдання 6; `ds-ref` із `UPDATE_DS_REF` і без у завданні 7), шістьох свідків (п'ять юніт і один живий) і повний набір завдання 8.
